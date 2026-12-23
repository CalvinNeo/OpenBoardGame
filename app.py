import asyncio
import contextvars
import copy
import functools
import inspect
import json
import logging
import math
import os
import re
import signal
import sys
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional

import socketio
from fastapi import FastAPI, HTTPException
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from jsonschema import Draft7Validator, ValidationError

from game import GameDefinition, get_game, list_games
from game.ai_metadata import STRATEGIC_AI_GAME_IDS
from game.server_hooks import (
    DEFAULT_ACTIVE_GAME_MESSAGE,
    GameServerHooks,
    GameTimer,
    get_server_hooks,
    public_bot_action,
)
from game.agent_runtime import (
    AgentConfig,
    AgentError,
    AgentRequest,
    AgentRole,
    AgentSession,
    build_restore_note,
    copy_session_dir,
    load_session_files,
    remove_workspace,
    run_agent,
    save_session_files,
)
from game.tags import serialize_game_tags

logger = logging.getLogger("openboardgame")
sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")
fastapi_app = FastAPI()
# Compress the large shared client before it crosses a mobile connection.
# Socket.IO wraps this app, so polling and WebSocket traffic are unaffected.
fastapi_app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)
DEV_ORDER_PATH = Path(__file__).resolve().parent / "game" / "dev_order.json"
UPDATED_AT_PATH = Path(__file__).resolve().parent / "game" / "updated_at.json"
DEFAULT_GAME_TYPE = "cabo"


def _server_hooks(game_type: str) -> GameServerHooks:
    """Room-server behaviour declared by the game itself (see game/server_hooks.py)."""
    return get_server_hooks(get_game(game_type))


def load_game_int_map(path: Path, label: str) -> Dict[str, int]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        logger.warning("failed to load %s from %s: %s", label, path, exc)
        return {}
    if not isinstance(raw, dict):
        logger.warning("invalid %s format at %s: expected object", label, path)
        return {}
    return {
        game_id: value
        for game_id, value in raw.items()
        if isinstance(game_id, str) and isinstance(value, int) and not isinstance(value, bool)
    }


GAME_DEV_ORDER = load_game_int_map(DEV_ORDER_PATH, "game dev order")
GAME_UPDATED_AT = load_game_int_map(UPDATED_AT_PATH, "game updated timestamps")

GAME_SOCKET_EVENTS: Dict[str, Callable] = {}


async def _handle_game_socket_event(event: str, sid: str, data=None):
    handler = GAME_SOCKET_EVENTS.get(event)
    if handler is None:
        return None
    return await handler(SERVER_CONTEXT, sid, data)


def _make_game_socket_handler(event: str) -> Callable:
    async def _handler(sid, data=None):
        return await _handle_game_socket_event(event, sid, data)

    return _handler


def _register_game_extensions() -> None:
    """Let each game contribute its own HTTP routes, mounts and socket events."""
    for game_def in list_games():
        hooks = get_server_hooks(game_def)
        if hooks.register_routes:
            hooks.register_routes(fastapi_app)
        for event, handler in hooks.socket_events.items():
            if event in GAME_SOCKET_EVENTS:
                raise ValueError(f"duplicate game socket event: {event}")
            GAME_SOCKET_EVENTS[event] = handler
            sio.on(event)(_make_game_socket_handler(event))


_register_game_extensions()
# Game mounts are registered before the shared /static mount on purpose.
fastapi_app.mount("/static", StaticFiles(directory="static"), name="static")


@fastapi_app.get("/")
async def index():
    return FileResponse("static/index.html", headers={"Cache-Control": "no-store"})


@fastapi_app.get("/api/games")
async def api_list_games(compact: bool = False, response: Response = None):
    games = [
        {
            "game_id": g.game_id,
            "name": g.name,
            "name_zh": g.name_zh,
            "has_strategic_ai": g.game_id in STRATEGIC_AI_GAME_IDS,
            "supports_agent": bool(get_server_hooks(g).agent_roles),
            "min_players": g.min_players,
            "max_players": g.max_players,
            **({"player_counts": list(g.module.supported_player_counts)}
               if hasattr(g.module, "supported_player_counts") else {}),
            "dev_order": GAME_DEV_ORDER.get(g.game_id),
            "updated_at": GAME_UPDATED_AT.get(g.game_id),
            "tags": serialize_game_tags(g.game_id),
        }
        for g in list_games()
    ]
    if not compact:
        return games
    tags = {tag["id"]: tag for game in games for tag in game["tags"]}
    for game in games:
        game["tags"] = [tag["id"] for tag in game["tags"]]
    if response is not None:
        response.headers["Cache-Control"] = "public, max-age=300"
    return {"games": games, "tags": sorted(tags.values(), key=lambda tag: tag["order"])}


@fastapi_app.get("/api/room/save")
async def download_room_save(source_room_id: str):
    if not _is_safe_room_id(source_room_id):
        raise HTTPException(status_code=400, detail="invalid source_room_id")
    blocked = _active_game_block_message(source_room_id, for_load=False)
    if blocked:
        raise HTTPException(status_code=403, detail=blocked)
    latest_path = _get_latest_save_path(source_room_id)
    if not latest_path:
        raise HTTPException(status_code=404, detail="save not found")
    filename = f"{source_room_id}_{os.path.basename(latest_path)}"
    return FileResponse(latest_path, filename=filename, media_type="application/json")


@fastapi_app.get("/api/room/memories")
async def download_room_memories(room_id: str):
    if not _is_safe_room_id(room_id):
        raise HTTPException(status_code=400, detail="invalid room_id")
    room = _get_room(room_id)
    if not room or not room.game_state:
        raise HTTPException(status_code=404, detail="room not found")
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        raise HTTPException(status_code=404, detail="unknown game_type")
    builder = getattr(game_def.module, "download_memories", None)
    if not callable(builder):
        builder = getattr(game_def.module, "build_memories_html", None)
    if not callable(builder):
        raise HTTPException(status_code=400, detail="not supported")
    # Snapshot before leaving the event loop so a live game cannot mutate the state
    # while the builder reads it, then build off the loop: some exports read and
    # re-encode dozens of photos, which would otherwise freeze every other room.
    try:
        snapshot = copy.deepcopy(room.game_state)
    except Exception:
        snapshot = room.game_state
    html = await run_in_threadpool(builder, snapshot, room.room_id)
    filename = _format_memories_filename(game_def.game_id, room.room_id, snapshot.get("game_start_time"))
    headers = {"Content-Disposition": f"attachment; filename={filename}"}
    return Response(content=html, media_type="text/html; charset=utf-8", headers=headers)


app = socketio.ASGIApp(sio, fastapi_app)


@dataclass
class Player:
    player_id: str
    name: str
    seat: int
    socket_id: Optional[str]
    ready: bool = False
    connected: bool = True
    seat_claimed: bool = False
    is_bot: bool = False
    reconnect_token: str = ""
    last_seen: float = 0.0


@dataclass
class Room:
    room_id: str
    game_type: str = DEFAULT_GAME_TYPE
    game_config: Dict = field(default_factory=dict)
    status: str = "lobby"
    players: List[Player] = field(default_factory=list)
    state_version: int = 0
    game_state: Optional[Dict] = None
    # Pending game timers: GameTimer.name -> (at_ms, token).
    timers: Dict[str, object] = field(default_factory=dict)
    bot_running: bool = False
    auto_save: bool = False
    schema_validation_enabled: bool = True
    source_room_id: Optional[str] = None
    bot_player_id: Optional[str] = None
    bot_started_at_ms: Optional[int] = None
    bot_progress: float = 0.0
    bot_stage: Optional[str] = None
    bot_detail: Optional[str] = None
    bot_progress_emit_scheduled: bool = False
    bot_progress_last_emit_ms: int = 0
    source_room_ids: List[str] = field(default_factory=list)
    host_player_id: Optional[str] = None
    game_initializing: bool = False
    initialization: Optional[Dict] = None
    # Agent integration. Credentials live in memory only and are never saved
    # with the room state or emitted to clients.
    agent_enabled: bool = False
    agent_config: Optional[AgentConfig] = None
    agent_sponsor_id: Optional[str] = None
    agent_sessions: Dict[str, AgentSession] = field(default_factory=dict)
    agent_restored: bool = False
    agent_blocked: Optional[Dict] = None
    agent_pending: Optional[AgentRequest] = None
    agent_running: bool = False
    agent_task: Optional[asyncio.Task] = None
    agent_error_reported: bool = False
    agent_restore_token: Optional[str] = None


ROOMS: Dict[str, Room] = {}
SESSIONS: Dict[str, Dict] = {}
DATA_DIR = ".data"
ROOM_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


class _ServerContext:
    """Runtime services exposed to game server hooks (see game/server_hooks.py)."""

    @property
    def rooms(self) -> Dict[str, "Room"]:
        return ROOMS

    @property
    def sessions(self) -> Dict[str, Dict]:
        return SESSIONS

    def get_room(self, room_id: str) -> Optional[Room]:
        return _get_room(room_id)

    def find_player(self, room: Room, player_id: str) -> Optional[Player]:
        return _find_player(room, player_id)

    def room_host_player_id(self, room: Room) -> Optional[str]:
        return _room_host_player_id(room)

    def get_game_definition(self, game_type: str) -> Optional[GameDefinition]:
        return _get_game_definition(game_type)

    def validate_schema(self, payload: Dict, schema: Dict, label: str) -> Optional[str]:
        return _validate_schema_payload(payload, schema, label)

    def save_room(self, room: Room) -> None:
        _save_room_state(room)

    async def emit_room_state(self, room: Room) -> None:
        await _emit_room_state(room)

    async def emit_game_state(self, room: Room, events: Optional[List[Dict]] = None) -> None:
        await _emit_game_state(room, events)

    async def emit_room_list_update(self) -> None:
        await _emit_room_list_update()

    async def run_bots(self, room: Room) -> None:
        await _maybe_run_automata(room)

    async def send_error(self, sid: str, message: str) -> None:
        await _send_error(sid, message)


SERVER_CONTEXT = _ServerContext()


def _room_host_player_id(room: Room) -> Optional[str]:
    """Keep the creator's identity stable when seats move; support older saves."""
    humans = [p for p in sorted(room.players, key=lambda p: p.seat) if not p.is_bot]
    if not any(p.player_id == room.host_player_id for p in humans):
        room.host_player_id = humans[0].player_id if humans else None
    return room.host_player_id


def _is_safe_room_id(room_id: str) -> bool:
    return bool(ROOM_ID_RE.match(room_id))


def _generate_room_id() -> str:
    while True:
        rid = uuid.uuid4().hex[:6]
        if rid not in ROOMS:
            return rid


def _generate_reconnect_token() -> str:
    return uuid.uuid4().hex


def _get_room(room_id: str) -> Optional[Room]:
    return ROOMS.get(room_id)


def _get_game_definition(game_type: str) -> Optional[GameDefinition]:
    return get_game(game_type)


def _has_live_private_save(source_room_id: str, game_type: str) -> bool:
    """Check whether a save or any related restore belongs to an active game."""
    related_ids = {source_room_id}
    changed = True
    while changed:
        changed = False
        for room in ROOMS.values():
            if room.game_type != game_type:
                continue
            room_ids = {room.room_id, *room.source_room_ids}
            if room.source_room_id:
                room_ids.add(room.source_room_id)
            if room_ids & related_ids:
                for related in room_ids:
                    if related and related not in related_ids:
                        related_ids.add(related)
                        changed = True
    return any(
        room.game_type == game_type and room.room_id in related_ids
        and room.game_state and not room.game_state.get("game_over")
        for room in ROOMS.values()
    )


def _has_unfinished_private_save(source_room_id: str, game_type: str) -> bool:
    if _has_live_private_save(source_room_id, game_type):
        return True
    payload = _load_latest_save(source_room_id)
    return bool(payload and payload.get("game_type") == game_type
                and isinstance(payload.get("game_state"), dict)
                and not payload["game_state"].get("game_over"))


def _active_game_block_message(source_room_id: str, *, for_load: bool) -> Optional[str]:
    """Explain why an unfinished game refuses save export or room reload."""
    field = "blocks_room_load" if for_load else "blocks_save_download"
    payload = _load_latest_save(source_room_id)
    candidates: Dict[str, Optional[Dict]] = {}
    if isinstance(payload, dict) and isinstance(payload.get("game_type"), str):
        candidates[payload["game_type"]] = payload
    for room in ROOMS.values():
        candidates.setdefault(room.game_type, None)
    for game_type, saved in candidates.items():
        hooks = _server_hooks(game_type)
        if not getattr(hooks, field) or hooks.active_game_guard == "none":
            continue
        live = _has_live_private_save(source_room_id, game_type)
        unfinished_save = False
        if hooks.active_game_guard == "unfinished":
            saved_payload = saved if saved is not None else _load_latest_save(source_room_id)
            unfinished_save = bool(
                saved_payload
                and saved_payload.get("game_type") == game_type
                and isinstance(saved_payload.get("game_state"), dict)
                and not saved_payload["game_state"].get("game_over")
            )
        if live or unfinished_save:
            message = hooks.room_load_message if for_load else hooks.save_download_message
            return message or DEFAULT_ACTIVE_GAME_MESSAGE
    return None


def _restore_room_for_reconnect(room_id: str, player_id: str, token: str) -> Optional[Room]:
    """Recover a saved game from disk only for an authenticated original seat."""
    if not all(isinstance(value, str) for value in (room_id, player_id, token)) or not _is_safe_room_id(room_id):
        return None
    payload = _load_latest_save(room_id)
    if not payload:
        return None
    game_type = payload.get("game_type")
    definition = _get_game_definition(game_type) if isinstance(game_type, str) else None
    if not definition:
        return None
    hooks = _server_hooks(game_type)
    if not hooks.restore_for_reconnect:
        return None
    saved_players, saved_state = payload.get("players"), payload.get("game_state")
    if not isinstance(saved_players, list) or not isinstance(saved_state, dict):
        return None
    if not any(isinstance(raw, dict) and raw.get("player_id") == player_id
               and not raw.get("is_bot") and raw.get("reconnect_token") == token and token
               for raw in saved_players):
        return None
    try:
        state = definition.deserialize(saved_state)
        players = [Player(
            player_id=raw["player_id"], name=raw["name"], seat=raw["seat"], socket_id=None,
            ready=bool(raw.get("ready")), connected=bool(raw.get("is_bot")),
            seat_claimed=True, is_bot=bool(raw.get("is_bot")),
            reconnect_token=raw["reconnect_token"], last_seen=time.time(),
        ) for raw in saved_players]
        if len({player.player_id for player in players}) != len(players):
            return None
        expected_ids = hooks.restored_player_ids(state) if hooks.restored_player_ids else state["players"]
        if {player.player_id for player in players} != set(expected_ids):
            return None
        # Check the serialized shape before making the restored room visible.
        definition.module.get_public_view(state, player_id)
        room = Room(
            room_id=room_id, game_type=game_type, game_config=dict(state["config"]),
            status="game_over" if state["game_over"] else "in_game", players=players,
            state_version=int(payload.get("state_version", 0)), game_state=state, auto_save=True,
            host_player_id=(payload.get("host_player_id") if hooks.restore_host_player else None),
            source_room_ids=[value for value in payload.get("source_room_ids", [])
                             if isinstance(value, str) and _is_safe_room_id(value)],
        )
    except (KeyError, TypeError, ValueError, AttributeError):
        return None
    room.agent_enabled = _room_agent_enabled_in_save(payload, game_type)
    if room.agent_enabled:
        room.agent_sessions = load_session_files(DATA_DIR, room_id)
        room.agent_restored = True
    ROOMS[room_id] = room
    return room


def _find_player(room: Room, player_id: str) -> Optional[Player]:
    for player in room.players:
        if player.player_id == player_id:
            return player
    return None


def _get_save_dir(room_id: str) -> str:
    return os.path.join(DATA_DIR, room_id)


def _save_room_state(room: Room) -> None:
    if not room.auto_save or not room.game_state:
        return
    room_dir = _get_save_dir(room.room_id)
    try:
        os.makedirs(room_dir, exist_ok=True)
        payload = {
            "room_id": room.room_id,
            "source_room_ids": list(dict.fromkeys(
                room.source_room_ids + ([room.source_room_id] if room.source_room_id else [])
            )),
            "game_type": room.game_type,
            "room_status": room.status,
            "host_player_id": (
                _room_host_player_id(room)
                if _server_hooks(room.game_type).uses_host_player else room.host_player_id
            ),
            "state_version": room.state_version,
            "saved_at": int(time.time()),
            "players": [
                {
                    "player_id": p.player_id,
                    "name": p.name,
                    "seat": p.seat,
                    "is_bot": p.is_bot,
                    "ready": p.ready,
                    "reconnect_token": p.reconnect_token,
                }
                for p in room.players
            ],
            "agent": {"enabled": bool(room.agent_enabled)},
            "game_state": room.game_state,
        }
        tmp_path = os.path.join(room_dir, f".{room.state_version}.tmp")
        final_path = os.path.join(room_dir, f"{room.state_version}.save")
        with open(tmp_path, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=True)
        os.replace(tmp_path, final_path)
        if room.agent_enabled and room.agent_sessions:
            save_session_files(DATA_DIR, room.room_id, room.agent_sessions)
    except (OSError, TypeError, ValueError) as exc:
        print(f"auto-save failed for room {room.room_id}: {exc}")


def _get_latest_save_path(room_id: str) -> Optional[str]:
    room_dir = _get_save_dir(room_id)
    if not os.path.isdir(room_dir):
        return None
    latest_version = None
    latest_path = None
    for entry in os.scandir(room_dir):
        if not entry.is_file():
            continue
        if not entry.name.endswith(".save"):
            continue
        stem = entry.name[:-5]
        if not stem.isdigit():
            continue
        version = int(stem)
        if latest_version is None or version > latest_version:
            latest_version = version
            latest_path = entry.path
    return latest_path


def _format_memories_filename(game_id: str, room_id: str, start_time: Optional[object]) -> str:
    try:
        ts = float(start_time)
    except (TypeError, ValueError):
        ts = time.time()
    timestamp = time.strftime("%Y%m%d-%H%M%S", time.localtime(ts))
    safe_game = game_id or "game"
    safe_room = room_id or "room"
    return f"{safe_game}-{timestamp}-{safe_room}.html"


def _load_latest_save(room_id: str) -> Optional[Dict]:
    latest_path = _get_latest_save_path(room_id)
    if not latest_path:
        return None
    try:
        with open(latest_path, "r", encoding="utf-8") as handle:
            payload = json.load(handle)
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(payload, dict):
        return None
    return payload


def _list_load_summaries() -> List[Dict]:
    if not os.path.isdir(DATA_DIR):
        return []
    summaries = []
    for entry in os.scandir(DATA_DIR):
        if not entry.is_dir():
            continue
        payload = _load_latest_save(entry.name)
        if not payload:
            continue
        players = payload.get("players")
        summary_players = []
        if isinstance(players, list):
            for player in players:
                if not isinstance(player, dict):
                    continue
                summary_players.append(
                    {"name": player.get("name", "?"), "is_bot": bool(player.get("is_bot"))}
                )
        summaries.append(
            {
                "source_room_id": payload.get("room_id", entry.name),
                "game_type": payload.get("game_type"),
                "players": summary_players,
                "saved_at": payload.get("saved_at"),
                "state_version": payload.get("state_version"),
            }
        )
    return summaries


def _seat_list_payload(room: Room) -> List[Dict]:
    ordered_players = sorted(room.players, key=lambda p: p.seat)
    return [
        {
            "seat": p.seat,
            "name": p.name,
            "is_bot": p.is_bot,
            "connected": p.connected,
            "seat_claimed": p.seat_claimed,
        }
        for p in ordered_players
    ]


def _game_supports_memories(game_def) -> bool:
    return bool(game_def and any(
        callable(getattr(game_def.module, name, None))
        for name in ("download_memories", "build_memories_html")
    ))


def _effective_min_players(hook, game_def, *args) -> int:
    """Resolve a game's effective minimum players, falling back to the catalog value."""
    minimum = hook(*args, SERVER_CONTEXT) if hook is not None else None
    if isinstance(minimum, bool) or not isinstance(minimum, int) or minimum < 1:
        minimum = game_def.min_players if game_def else 1
    return minimum


async def _emit_room_state(room: Room) -> None:
    game_def = _get_game_definition(room.game_type)
    hooks = _server_hooks(room.game_type)
    payload = {
        "room_id": room.room_id,
        "status": room.status,
        "game_type": room.game_type,
        "min_players": _effective_min_players(hooks.room_min_players, game_def, room),
        "host_player_id": _room_host_player_id(room) if hooks.uses_host_player else None,
        "max_players": game_def.max_players if game_def else len(room.players),
        "player_counts": getattr(game_def.module, "supported_player_counts", None) if game_def else None,
        "supports_memories": _game_supports_memories(game_def),
        "game_config": {key: value for key, value in room.game_config.items()
                        if not (hooks.hide_config_seed and key == "seed")},
        "auto_save": room.auto_save,
        "initialization": dict(room.initialization) if room.initialization else None,
        "source_room_id": room.source_room_id,
        "agent": _agent_status_payload(room),
        "players": [
            {
                "player_id": p.player_id,
                "name": p.name,
                "seat": p.seat,
                "ready": p.ready,
                "connected": p.connected,
                "seat_claimed": p.seat_claimed,
                "is_bot": p.is_bot,
            }
            for p in room.players
        ],
    }
    await sio.emit("room:state", payload, to=room.room_id)


def _room_list_payload() -> List[Dict]:
    rooms = []
    for room in ROOMS.values():
        game_def = _get_game_definition(room.game_type)
        max_players = game_def.max_players if game_def else len(room.players)
        rooms.append(
            {
                "room_id": room.room_id,
                "game_type": room.game_type,
                "status": room.status,
                "source_room_id": room.source_room_id,
                "player_count": len(room.players),
                "max_players": max_players,
                "supports_memories": _game_supports_memories(game_def),
                "players": [
                    {
                        "name": p.name,
                        "connected": p.connected,
                        "seat_claimed": p.seat_claimed,
                        "is_bot": p.is_bot,
                    }
                    for p in room.players
                ],
            }
        )
    rooms.sort(key=lambda r: r["room_id"])
    return rooms


def _room_auth_payload(sid: str, credentials: Optional[Dict] = None) -> Dict:
    if not _room_connection_active(sid):
        return {}
    identities = set()
    if isinstance(credentials, dict):
        for auth in credentials.values():
            if not isinstance(auth, dict):
                continue
            player_id = auth.get("player_id")
            reconnect_token = auth.get("reconnect_token")
            if isinstance(player_id, str) and player_id and isinstance(reconnect_token, str) and reconnect_token:
                identities.add((player_id, reconnect_token))
    session = SESSIONS.get(sid)
    if session:
        room = _get_room(session["room_id"])
        player = _find_player(room, session["player_id"]) if room else None
        if player and not player.is_bot and player.connected and player.socket_id == sid and player.reconnect_token:
            identities.add((player.player_id, player.reconnect_token))
    room_auth = {}
    for room in ROOMS.values():
        for player in room.players:
            if not player.is_bot and (player.player_id, player.reconnect_token) in identities:
                room_auth[room.room_id] = {
                    "player_id": player.player_id,
                    "reconnect_token": player.reconnect_token,
                    "name": player.name,
                }
                break
    return room_auth


def _room_blocking_players(room: Room) -> List[Dict]:
    return [{"name": p.name, "connected": p.connected} for p in room.players if not p.is_bot and p.connected]


AGENT_BLOCKED_MESSAGE = "The agent action must finish before the game can continue."
AGENT_MISSING_CONFIG_MESSAGE = "Agent credentials are required for this room."


def _room_agent_blocked(room: Room) -> bool:
    return room.agent_blocked is not None


def _room_agent_request(room: Room, hooks) -> Optional[AgentRequest]:
    """Build the next agent request for a room.

    A game may declare an optional ``sponsor_id`` parameter on its hook to
    learn which player supplied the room's Agent credentials, so it can keep
    anything that seat is not allowed to see out of the prompt.
    """
    hook = hooks.agent_request
    try:
        parameters = inspect.signature(hook).parameters
    except (TypeError, ValueError):
        parameters = {}
    if "sponsor_id" in parameters:
        return hook(room.game_state, room.players, sponsor_id=room.agent_sponsor_id)
    return hook(room.game_state, room.players)


def _room_agent_busy(room: Room) -> bool:
    """True while an agent owns the next move: blocked, running, or pending."""
    if room.agent_blocked is not None or room.agent_running:
        return True
    hooks = _server_hooks(room.game_type)
    if not room.agent_enabled or not hooks.agent_roles or not hooks.agent_request or not room.game_state:
        return False
    try:
        return _room_agent_request(room, hooks) is not None
    except Exception:
        logger.exception("agent_request failed room=%s game=%s", room.room_id, room.game_type)
        return False


def _room_agent_request_is_current(room: Room, hooks, request: AgentRequest) -> bool:
    """True while the room still waits for exactly this agent decision.

    A reply or an error for any other state must not park the room: the game
    moved on while the model was thinking, and the next move belongs to whoever
    the new state asks for.
    """
    if room.status != "in_game" or not room.game_state or room.game_state.get("game_over"):
        return False
    try:
        current = _room_agent_request(room, hooks)
    except Exception:
        logger.exception("agent_request failed room=%s game=%s", room.room_id, room.game_type)
        return True
    return current is not None and current.key == request.key


def _agent_status_payload(room: Room) -> Dict:
    """Room-safe agent status. Never includes credentials, URL or model."""
    roles = _server_hooks(room.game_type).agent_roles
    blocked = room.agent_blocked
    return {
        "supported": bool(roles),
        "enabled": bool(room.agent_enabled and roles),
        "configured": room.agent_config is not None,
        "sponsor_player_id": room.agent_sponsor_id,
        "restored": bool(room.agent_restored),
        "restore_locked": bool(room.agent_restore_token),
        "removable": bool(roles) and all(role.removable for role in roles),
        "roles": [
            {"name": role.name, "output": role.output, "required": role.required,
             "removable": role.removable}
            for role in roles
        ],
        "blocked": dict(blocked) if blocked else None,
    }


def _room_agent_enabled_in_save(payload: Dict, game_type: str) -> bool:
    agent = payload.get("agent")
    return (bool(isinstance(agent, dict) and agent.get("enabled"))
            and bool(_server_hooks(game_type).agent_roles))


def _destroy_room_agents(room: Optional[Room]) -> None:
    """Stop in-flight agent work and erase every trace except saved sessions."""
    if room is None:
        return
    task = room.agent_task
    if task is not None and not task.done():
        task.cancel()
    room.agent_task = None
    room.agent_running = False
    room.agent_config = None
    room.agent_sponsor_id = None
    room.agent_restore_token = None
    room.agent_sessions = {}
    room.agent_restored = False
    room.agent_blocked = None
    room.agent_pending = None
    room.agent_error_reported = False
    remove_workspace(room.room_id)


async def _block_room_for_agent(room: Room, role: AgentRole, request: AgentRequest,
                                error: AgentError) -> None:
    """Park the room on the failed agent turn and report it once."""
    room.agent_blocked = {
        "role": role.name,
        "key": request.key,
        "kind": error.kind,
        "message": error.message,
        "needs_config": error.kind == "missing_config",
        "at": int(time.time()),
    }
    room.agent_pending = request
    if not room.agent_error_reported:
        room.agent_error_reported = True
        await sio.emit("agent:error", {**room.agent_blocked, "room_id": room.room_id},
                       to=room.room_id)
    await _emit_room_state(room)


async def _maybe_run_agents(room: Room) -> None:
    """Run the next pending agent turn, if the room and its humans allow it."""
    hooks = _server_hooks(room.game_type)
    if not room.agent_enabled or not hooks.agent_roles or not hooks.agent_request:
        return
    if room.status != "in_game" or not room.game_state or room.game_state.get("game_over"):
        return
    if room.agent_running or room.agent_blocked is not None:
        return
    if not _room_blocking_players(room):
        # Nobody is online: do not start new agent work.
        return
    try:
        request = _room_agent_request(room, hooks)
    except Exception:
        logger.exception("agent_request failed room=%s game=%s", room.room_id, room.game_type)
        return
    if request is None:
        return
    role = next((item for item in hooks.agent_roles if item.name == request.role), None)
    if role is None:
        logger.warning("agent request for unknown role %s room=%s", request.role, room.room_id)
        return
    session = room.agent_sessions.setdefault(
        role.name, AgentSession(role=role.name, max_decisions=role.max_decisions)
    )
    version = room.state_version
    room.agent_running = True
    room.agent_pending = request

    async def _runner() -> None:
        blocked = False
        discarded = False
        applying = False
        events: List[Dict] = []
        try:
            if request.key in session.decisions:
                output = session.decisions[request.key]
            else:
                if room.agent_config is None:
                    raise AgentError("missing_config", AGENT_MISSING_CONFIG_MESSAGE)
                if request.blocked:
                    # The game could not build a usable request (for example
                    # hidden state the sponsor may not see). Park the room
                    # without calling the model.
                    raise AgentError(request.blocked["kind"], request.blocked["message"],
                                     retryable=False)
                restore_note = (
                    build_restore_note(room.room_id, room.source_room_id, session)
                    if room.agent_restored else ""
                )
                output = await run_in_threadpool(
                    run_agent, room.agent_config, role, hooks.agent_rules, request,
                    restore_note=restore_note,
                )
                if ROOMS.get(room.room_id) is not room:
                    return
                if room.state_version != version and not hooks.agent_keeps_result_on_state_change:
                    # The game moved on while the model was thinking.
                    discarded = True
                else:
                    session.record(request.key, request.round, output)
            if not discarded:
                if hooks.agent_apply:
                    applying = True
                    events = list(hooks.agent_apply(room.game_state, request, output) or [])
                    applying = False
                # The turn is done, so a later failure is a new episode and
                # reports again. A refused reply keeps the episode open and
                # must not pop a second dialog on Retry.
                room.agent_error_reported = False
        except AgentError as exc:
            if applying:
                # The game refused the reply. Forget it so Retry asks the
                # model again instead of replaying the same bad decision.
                session.forget(request.key)
            if _room_agent_request_is_current(room, hooks, request):
                blocked = True
                await _block_room_for_agent(room, role, request, exc)
            else:
                # The turn that failed is no longer the room's next move, so
                # there is nothing to park the room for.
                discarded = True
        except Exception:
            logger.exception("agent turn failed room=%s game=%s role=%s",
                             room.room_id, room.game_type, role.name)
            if _room_agent_request_is_current(room, hooks, request):
                blocked = True
                await _block_room_for_agent(
                    room, role, request, AgentError("server", "Agent turn failed unexpectedly."))
            else:
                discarded = True
        finally:
            room.agent_running = False
            if not blocked:
                room.agent_pending = None
                room.agent_restored = False
        if blocked:
            return
        if discarded:
            # Bots stayed out while the Agent owned the turn. Hand the room
            # back so a waiting bot move is not left unscheduled.
            await _maybe_run_automata(room)
            return
        room.state_version += 1
        await _sync_game_over_status(room)
        _schedule_game_timers(room)
        _save_room_state(room)
        await _emit_game_state(room, events or None)
        await _maybe_run_automata(room)

    room.agent_task = asyncio.create_task(_runner())


async def _maybe_run_automata(room: Room) -> None:
    """Let agent roles act first, then bots."""
    await _maybe_run_agents(room)
    await _maybe_run_bots(room)


async def _emit_room_list_update() -> None:
    await sio.emit("room:list_update", {"rooms": _room_list_payload()})


async def _sync_game_over_status(room: Room, *, notify: bool = True) -> None:
    """Keep the room status and room list in step with game_over."""
    if room.game_state.get("game_over"):
        changed = room.status != "game_over"
        room.status = "game_over"
    elif room.status == "game_over":
        changed = True
        room.status = "in_game"
    else:
        return
    if changed and notify:
        await _emit_room_state(room)
        await _emit_room_list_update()


def _player_events(hooks: GameServerHooks, events: Optional[List[Dict]], player_id: str) -> List[Dict]:
    items = events or []
    if hooks.filter_events:
        return list(hooks.filter_events(items, player_id))
    if hooks.hide_bot_activity:
        return [event for event in items if event.get("type") != "bot:action"]
    return items


async def _emit_game_state(room: Room, events: Optional[List[Dict]] = None) -> None:
    if not room.game_state:
        return
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        return
    hooks = _server_hooks(room.game_type)
    _schedule_game_timers(room)
    game_module = game_def.module
    for player in room.players:
        if player.socket_id is None:
            continue
        view = game_module.get_public_view(room.game_state, player.player_id)
        bot_status = _bot_status_payload(room)
        payload = {
            "room_id": room.room_id,
            "state_version": room.state_version,
            "room_status": room.status,
            "game_type": room.game_type,
            "view": view,
            "events": _player_events(hooks, events, player.player_id),
            "bot_status": bot_status,
        }
        await sio.emit("game:state", payload, to=player.socket_id)


def _bot_status_payload(room: Room) -> Dict:
    hooks = _server_hooks(room.game_type)
    # A named bot thinking during a secret selection would reveal the hidden role.
    if hooks.hide_bot_activity:
        return {"running": False, "player_id": None, "started_at_ms": None}
    bot_status = {
        "running": bool(room.bot_running and room.bot_player_id),
        "player_id": room.bot_player_id,
        "started_at_ms": room.bot_started_at_ms,
    }
    if hooks.bot_status_extra and room.game_state:
        bot_status.update(hooks.bot_status_extra(room.game_state))
    if bot_status["running"]:
        bot_status["progress"] = max(0.0, min(0.99, float(room.bot_progress or 0.0)))
        bot_status["stage"] = room.bot_stage
        bot_status["detail"] = room.bot_detail
    return bot_status


def _public_bot_action(game_type: str, action: Dict) -> Dict:
    """Reduce a bot action to what other players may learn from it."""
    return public_bot_action(_server_hooks(game_type).bot_action_visibility, action)


async def _emit_bot_progress(room: Room) -> None:
    payload = {
        "room_id": room.room_id,
        "state_version": room.state_version,
        "room_status": room.status,
        "game_type": room.game_type,
        "bot_status": _bot_status_payload(room),
    }
    for player in room.players:
        if player.socket_id is None:
            continue
        await sio.emit("game:bot_progress", payload, to=player.socket_id)


def _schedule_bot_progress_emit(room: Room, loop: asyncio.AbstractEventLoop, force: bool = False) -> None:
    now_ms = int(time.time() * 1000)
    if room.bot_progress_emit_scheduled:
        return
    if not force and now_ms - room.bot_progress_last_emit_ms < 90:
        return
    room.bot_progress_emit_scheduled = True

    async def _runner() -> None:
        try:
            await _emit_bot_progress(room)
        finally:
            room.bot_progress_emit_scheduled = False
            room.bot_progress_last_emit_ms = int(time.time() * 1000)

    loop.create_task(_runner())


def _now_ms() -> int:
    return int(time.time() * 1000)


def _schedule_game_timers(room: Room) -> None:
    """Arm every deadline the room's game currently has pending."""
    for timer in _server_hooks(room.game_type).timers:
        _schedule_game_timer(room, timer)


def _schedule_game_timer(room: Room, timer: GameTimer) -> None:
    if room.status != "in_game" or not room.game_state:
        room.timers.pop(timer.name, None)
        return
    if _room_agent_blocked(room):
        # Re-armed when the blocked agent turn is retried.
        room.timers.pop(timer.name, None)
        return
    pending = timer.deadline(room.game_state)
    if pending is None:
        room.timers.pop(timer.name, None)
        return
    at_ms, token = pending
    key = (at_ms, token)
    if room.timers.get(timer.name) == key:
        return
    now_ms = _now_ms()
    if at_ms <= now_ms and not timer.schedule_when_past:
        room.timers.pop(timer.name, None)
        return
    room.timers[timer.name] = key
    delay_s = max(0.0, (at_ms - now_ms) / 1000.0)

    async def _fire() -> None:
        await asyncio.sleep(delay_s)
        if ROOMS.get(room.room_id) is not room or room.status != "in_game" or not room.game_state:
            return
        if _room_agent_blocked(room):
            room.timers.pop(timer.name, None)
            return
        if room.timers.get(timer.name) != key:
            return
        if _now_ms() < at_ms:
            # Woke up early; re-arm instead of resolving ahead of the deadline.
            room.timers.pop(timer.name, None)
            _schedule_game_timer(room, timer)
            return
        if timer.deadline(room.game_state) != pending:
            room.timers.pop(timer.name, None)
            _schedule_game_timers(room)
            return
        state = room.game_state
        events = timer.resolve(state, _now_ms())
        if events is None or (not events and not timer.emit_when_no_events):
            # Nothing happened. Keep the key so the same deadline is not
            # re-armed until the game replaces it.
            if timer.deadline(state) != pending:
                room.timers.pop(timer.name, None)
            return
        room.timers.pop(timer.name, None)
        if timer.bump_state_version:
            room.state_version += 1
            await _sync_game_over_status(room)
            _save_room_state(room)
        await _emit_game_state(room, list(events) or None)
        await _maybe_run_automata(room)

    asyncio.create_task(_fire())


async def _send_error(sid: str, message: str) -> None:
    await sio.emit("system:error", {"message": message}, to=sid)


def _pick_schema_error(errors: List[ValidationError]) -> ValidationError:
    best = errors[0]
    best_depth = len(best.absolute_path)
    for error in errors:
        candidates = error.context or [error]
        for candidate in candidates:
            depth = len(candidate.absolute_path)
            if depth > best_depth:
                best = candidate
                best_depth = depth
    return best


def _schema_location(error: ValidationError, label: str) -> str:
    path = ".".join(str(part) for part in error.absolute_path)
    return f"{label}.{path}" if path else label


def _validate_schema_payload(payload: Dict, schema: Dict, label: str) -> Optional[str]:
    if not schema:
        return None
    validator = Draft7Validator(schema)
    errors = list(validator.iter_errors(payload))
    if not errors:
        return None
    error = _pick_schema_error(errors)
    location = _schema_location(error, label)
    return f"{location} invalid: {error.message}"


_RUNTIME_HOOKS_INSTALLED = False
_EVENT_LOOP_MONITOR: Optional[asyncio.Task] = None


async def _monitor_event_loop() -> None:
    while True:
        started = time.monotonic()
        await asyncio.sleep(1)
        lag = time.monotonic() - started - 1
        if lag >= 2:
            logger.warning(
                "server event loop delayed %.2fs; rooms=%d active_bot_games=%s",
                lag, len(ROOMS), sorted({room.game_type for room in ROOMS.values() if room.bot_running}),
            )


def _install_runtime_hooks() -> None:
    global _RUNTIME_HOOKS_INSTALLED
    if _RUNTIME_HOOKS_INSTALLED:
        return
    _RUNTIME_HOOKS_INSTALLED = True

    def _asyncio_exception_handler(loop, context):
        message = context.get("message", "asyncio exception")
        exc = context.get("exception")
        if exc:
            logger.exception("Asyncio exception: %s", message, exc_info=exc)
        else:
            logger.error("Asyncio exception: %s context=%s", message, context)

    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None
    if loop:
        loop.set_exception_handler(_asyncio_exception_handler)

    def _chain_signal_handler(prev_handler):
        def _signal_handler(signum, frame):
            logger.warning("Received signal %s; shutting down.", signum)
            if callable(prev_handler):
                prev_handler(signum, frame)
                return
            if prev_handler == signal.SIG_DFL:
                # Restore default handler and re-signal to keep default/uvicorn behavior.
                try:
                    signal.signal(signum, signal.SIG_DFL)
                    os.kill(os.getpid(), signum)
                except Exception:
                    raise SystemExit(0)

        return _signal_handler

    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            previous = signal.getsignal(sig)
            if previous == signal.SIG_IGN:
                continue
            signal.signal(sig, _chain_signal_handler(previous))
        except (ValueError, OSError):
            continue

    def _excepthook(exc_type, exc, tb):
        logger.error("Uncaught exception", exc_info=(exc_type, exc, tb))

    sys.excepthook = _excepthook


def _get_header_value(environ: Optional[Dict], header_name: str) -> Optional[str]:
    if not environ:
        return None
    scope = environ.get("asgi.scope")
    if isinstance(scope, dict):
        headers = scope.get("headers") or []
        for key, value in headers:
            if not isinstance(key, (bytes, bytearray)):
                continue
            if key.decode("latin-1").lower() == header_name:
                try:
                    return value.decode("latin-1")
                except (AttributeError, UnicodeDecodeError):
                    return None
    wsgi_key = "HTTP_" + header_name.upper().replace("-", "_")
    value = environ.get(wsgi_key)
    return value if isinstance(value, str) else None


def _get_client_address(environ: Optional[Dict]) -> Optional[str]:
    if not environ:
        return None
    forwarded = _get_header_value(environ, "x-forwarded-for")
    if forwarded:
        ip = forwarded.split(",")[0].strip()
        if ip:
            return ip
    real_ip = _get_header_value(environ, "x-real-ip")
    if real_ip:
        ip = real_ip.strip()
        if ip:
            return ip
    scope = environ.get("asgi.scope")
    if isinstance(scope, dict):
        client = scope.get("client")
        if isinstance(client, (list, tuple)) and client:
            ip = str(client[0]) if client[0] else ""
            port = client[1] if len(client) > 1 else None
            if ip and port is not None:
                return f"{ip}:{port}"
            if ip:
                return ip
    remote = environ.get("REMOTE_ADDR")
    if isinstance(remote, str) and remote.strip():
        return remote.strip()
    return None


@fastapi_app.on_event("startup")
async def _on_startup() -> None:
    global _EVENT_LOOP_MONITOR
    _install_runtime_hooks()
    _EVENT_LOOP_MONITOR = asyncio.create_task(_monitor_event_loop())
    logger.info("Server startup complete.")


@fastapi_app.on_event("shutdown")
async def _on_shutdown() -> None:
    global _EVENT_LOOP_MONITOR
    if _EVENT_LOOP_MONITOR:
        _EVENT_LOOP_MONITOR.cancel()
        try:
            await _EVENT_LOOP_MONITOR
        except asyncio.CancelledError:
            pass
        _EVENT_LOOP_MONITOR = None
    for room in list(ROOMS.values()):
        _destroy_room_agents(room)
    logger.info("Server shutdown complete.")


def _room_connection_active(sid: str) -> bool:
    environ = sio.get_environ(sid)
    return environ is not None and not environ.get("openboardgame.room_closed", False)


def _close_room_connection(sid: str) -> None:
    environ = sio.get_environ(sid)
    if environ is not None:
        environ["openboardgame.room_closed"] = True


def _detach_room_player(room: Room, player: Player, *, preserve_seat: bool = False) -> None:
    player.connected = False
    player.socket_id = None
    player.last_seen = time.time()
    if room.status == "lobby" and not preserve_seat:
        room.players = [p for p in room.players if p.player_id != player.player_id]
        if not room.players:
            _destroy_room_agents(room)
            ROOMS.pop(room.room_id, None)
    if (not preserve_seat and _server_hooks(room.game_type).uses_host_player
            and room.host_player_id == player.player_id):
        room.host_player_id = next((p.player_id for p in sorted(room.players, key=lambda p: p.seat)
                                    if p.player_id != player.player_id and not p.is_bot and p.connected), None)
        room.state_version += 1
        _save_room_state(room)


async def _leave_session(sid: str, *, preserve_seat: bool = False) -> None:
    session = SESSIONS.pop(sid, None)
    if not session:
        return
    room = _get_room(session.get("room_id"))
    if not room:
        return
    player = _find_player(room, session.get("player_id"))
    if not player or player.socket_id != sid:
        await sio.leave_room(sid, room.room_id)
        return
    _detach_room_player(room, player, preserve_seat=preserve_seat)
    await sio.leave_room(sid, room.room_id)
    if ROOMS.get(room.room_id) is room:
        await _emit_room_state(room)
        await _emit_game_state(room)
    await _emit_room_list_update()


async def _run_bot_search(function, *args, **kwargs):
    """Keep bot computation off the event loop, including on Python 3.8."""
    to_thread = getattr(asyncio, "to_thread", None)
    if to_thread is not None:
        return await to_thread(function, *args, **kwargs)
    context = contextvars.copy_context()
    call = functools.partial(context.run, function, *args, **kwargs)
    return await asyncio.get_running_loop().run_in_executor(None, call)


async def _initialize_prepared_game(room: Room, game_def: GameDefinition,
                                    config: Dict, players: List[Dict]) -> Dict:
    """Keep preparation and disk-backed initialization off the Socket.IO loop."""
    prepare = getattr(game_def.module, "prepare_game", None)
    initialize_with_progress = getattr(game_def.module, "initialize_game_with_progress", None)
    if not callable(prepare) and not callable(initialize_with_progress):
        return game_def.module.init_game(config, players)
    if room.game_initializing:
        raise ValueError("Game is being prepared. Please wait.")
    room.game_initializing = True
    original, version, status = room.game_state, room.state_version, room.status
    def roster_snapshot():
        # A reconnect must be able to recover a long-running progress bar.
        # Membership/readiness still invalidate the prepared game.
        return [(p.player_id, p.seat, p.ready,
                 None if callable(initialize_with_progress) else p.connected) for p in room.players]

    roster = roster_snapshot()

    def check_room() -> None:
        if (ROOMS.get(room.room_id) is not room or room.game_state is not original
                or room.state_version != version or room.status != status
                or roster != roster_snapshot()):
            raise ValueError("Room changed while preparing the game. Please try again.")

    try:
        if callable(initialize_with_progress):
            state = await _initialize_game_with_progress(room, initialize_with_progress, config, players, check_room)
            check_room()
            return state
        await _run_bot_search(prepare, config)
        check_room()
        state = await _run_bot_search(game_def.module.init_game, config, players)
        check_room()
        return state
    finally:
        room.game_initializing = False


async def _initialize_game_with_progress(room: Room, initialize, config: Dict,
                                         players: List[Dict], check_room) -> Dict:
    """Publish bounded startup updates while a cooperative worker prepares a game."""
    startup_id = uuid.uuid4().hex
    room.initialization = {"id": startup_id, "stage": "index", "progress": 0.0}
    cancelled = threading.Event()
    progress_lock = threading.Lock()
    latest = dict(room.initialization)
    stages = {"queued", "index", "vocabulary", "hints", "ready"}
    worker = None

    def progress_callback(stage: str, progress: float) -> None:
        if cancelled.is_set():
            raise ValueError("Game preparation cancelled. Please try again.")
        if stage not in stages or not isinstance(progress, (int, float)) or not math.isfinite(progress):
            return
        with progress_lock:
            latest.update(stage=stage, progress=max(latest["progress"], min(1.0, max(0.0, progress))))

    async def emit_progress() -> None:
        await sio.emit("game:initialization", {
            "room_id": room.room_id, "game_type": room.game_type,
            "initialization": dict(room.initialization) if room.initialization else None,
        }, to=room.room_id)

    try:
        await _emit_room_state(room)
        await emit_progress()
        check_room()
        worker = asyncio.create_task(_run_bot_search(
            initialize, config, players, progress_callback=progress_callback))
        last_emit = time.monotonic()
        while True:
            await asyncio.wait({worker}, timeout=0.15)
            check_room()
            with progress_lock:
                update = dict(latest)
            if update != room.initialization or time.monotonic() - last_emit >= 2.0:
                room.initialization = update
                await emit_progress()
                last_emit = time.monotonic()
            if worker.done():
                state = worker.result()
                check_room()
                return state
    finally:
        cancelled.set()
        if worker is not None:
            # A cancelled asyncio wrapper does not stop a thread. Let its next
            # bounded checkpoint release startup/index locks before unlocking.
            await asyncio.shield(asyncio.gather(worker, return_exceptions=True))
        room.initialization = None
        if ROOMS.get(room.room_id) is room:
            await emit_progress()


async def _apply_game_action(room: Room, game_module: object, player_id: str, action: Dict):
    """Run a potentially slow action on an isolated state copy."""
    async_apply = getattr(game_module, "apply_action_async", None)
    if not callable(async_apply):
        return game_module.apply_action(room.game_state, player_id, action)
    original, version, status = room.game_state, room.state_version, room.status
    candidate = copy.deepcopy(original)
    events, error = await async_apply(candidate, player_id, action)
    if error:
        return events, error
    if (ROOMS.get(room.room_id) is not room or room.game_state is not original
            or room.state_version != version or room.status != status):
        return [], "Game state changed. Please try again."
    room.game_state = candidate
    return events, None


async def _maybe_run_bots(room: Room) -> None:
    if room.bot_running or room.status != "in_game" or not room.game_state:
        return
    if _room_agent_busy(room):
        return
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        return
    game_module = game_def.module
    hooks = _server_hooks(room.game_type)
    room.bot_running = True

    async def _runner():
        try:
            loop = asyncio.get_running_loop()
            while room.status == "in_game":
                if _room_agent_busy(room):
                    break
                state = room.game_state
                if state.get("game_over"):
                    break
                bot_action = None
                bot_player = None
                bot_action_state = None
                bot_action_state_version = None
                for candidate in room.players:
                    if not candidate.is_bot:
                        continue
                    get_legal_actions = getattr(game_module, "get_legal_actions", None)
                    if callable(get_legal_actions):
                        try:
                            legal_actions = get_legal_actions(state, candidate.player_id)
                        except Exception:
                            legal_actions = None
                        if not legal_actions:
                            continue
                    # Silent simultaneous play must not reveal who is about to
                    # play or which bot is waiting for its private timing cue.
                    room.bot_player_id = None if hooks.bot_silent else candidate.player_id
                    room.bot_started_at_ms = int(time.time() * 1000)
                    room.bot_progress = 0.02
                    room.bot_stage = "starting"
                    room.bot_detail = "Preparing bot search"
                    if not hooks.bot_silent:
                        await _emit_bot_progress(room)

                    def progress_callback(stage: str, progress: float, detail: Optional[str] = None) -> None:
                        room.bot_progress = max(0.0, min(0.99, float(progress or 0.0)))
                        room.bot_stage = stage or "thinking"
                        room.bot_detail = detail or None
                        loop.call_soon_threadsafe(_schedule_bot_progress_emit, room, loop, False)

                    candidate_state_version = room.state_version
                    try:
                        params = inspect.signature(game_module.bot_move).parameters
                        if "progress_callback" in params:
                            action = await _run_bot_search(
                                game_module.bot_move,
                                state,
                                candidate.player_id,
                                progress_callback=progress_callback,
                            )
                        else:
                            action = await _run_bot_search(game_module.bot_move, state, candidate.player_id)
                    except Exception:
                        logger.exception(
                            "bot_move failed room=%s game=%s player=%s",
                            room.room_id,
                            room.game_type,
                            candidate.player_id,
                        )
                        action = None
                    if action:
                        bot_action = action
                        bot_player = candidate
                        bot_action_state = state
                        bot_action_state_version = candidate_state_version
                        break
                if not bot_action or not bot_player:
                    if hooks.bot_keep_waiting and hooks.bot_keep_waiting(state, room.players):
                        await asyncio.sleep(0.1)
                        continue
                    break
                room.bot_player_id = None
                room.bot_started_at_ms = None
                room.bot_progress = 0.0
                room.bot_stage = None
                room.bot_detail = None
                action_payload = bot_action
                delay_ms = hooks.bot_delay_ms
                if isinstance(bot_action, dict) and "delay_ms" in bot_action:
                    action_payload = dict(bot_action)
                    raw_delay = action_payload.pop("delay_ms", 0)
                    try:
                        delay_ms = int(raw_delay)
                    except (TypeError, ValueError):
                        delay_ms = 0
                    if delay_ms < 0:
                        delay_ms = 0
                if delay_ms:
                    await asyncio.sleep(delay_ms / 1000.0)
                    if room.status != "in_game" or not room.game_state:
                        break
                    state = room.game_state
                    if state.get("game_over"):
                        break
                if bot_action_state is not room.game_state:
                    continue
                if room.state_version != bot_action_state_version and not (
                        hooks.bot_action_still_valid
                        and hooks.bot_action_still_valid(state, action_payload)):
                    continue
                try:
                    events, error = await _apply_game_action(
                        room, game_module, bot_player.player_id, action_payload
                    )
                    state = room.game_state
                except Exception:
                    logger.exception(
                        "bot apply_action failed room=%s game=%s player=%s action=%s",
                        room.room_id,
                        room.game_type,
                        bot_player.player_id,
                        action_payload,
                    )
                    break
                if error:
                    logger.warning(
                        "bot action rejected room=%s game=%s player=%s action=%s error=%s",
                        room.room_id,
                        room.game_type,
                        bot_player.player_id,
                        action_payload,
                        error,
                    )
                    break
                bot_event = {
                    "type": "bot:action",
                    "payload": {
                        "player_id": bot_player.player_id,
                        "name": bot_player.name,
                        # Some games keep owner details until their
                        # per-recipient event filter runs in _emit_game_state.
                        "action": (
                            action_payload if hooks.bot_broadcast_raw_action
                            else _public_bot_action(room.game_type, action_payload)
                        ),
                    },
                }
                events = [bot_event] + events
                room.state_version += 1
                if state.get("game_over"):
                    await _sync_game_over_status(room, notify=hooks.notify_confirmed_end)
                _schedule_game_timers(room)
                _save_room_state(room)
                await _emit_game_state(room, events)
                await _maybe_run_agents(room)
                await asyncio.sleep(0.25)
        finally:
            room.bot_running = False
            room.bot_player_id = None
            room.bot_started_at_ms = None
            room.bot_progress = 0.0
            room.bot_stage = None
            room.bot_detail = None
            await _emit_bot_progress(room)

    asyncio.create_task(_runner())


@sio.event
async def connect(sid, environ):
    client_addr = _get_client_address(environ)
    if client_addr:
        logger.info("socket connect: %s sid=%s", client_addr, sid)
    else:
        logger.info("socket connect: sid=%s", sid)
    await sio.emit("system:info", {"message": "connected"}, to=sid)
    await sio.emit("room:list", {"rooms": _room_list_payload()}, to=sid)


@sio.event
async def disconnect(sid):
    _close_room_connection(sid)
    client_addr = _get_client_address(sio.get_environ(sid))
    session = SESSIONS.pop(sid, None)
    if client_addr:
        details = f"{client_addr} sid={sid}"
    else:
        details = f"sid={sid}"
    if session:
        room_id = session.get("room_id")
        player_id = session.get("player_id")
        if room_id or player_id:
            details += f" room={room_id or '-'} player={player_id or '-'}"
    logger.info("socket disconnect: %s", details)
    if not session:
        return
    room = _get_room(session.get("room_id"))
    if not room:
        return
    player = _find_player(room, session.get("player_id"))
    if not player or player.socket_id != sid:
        return
    player.connected = False
    player.socket_id = None
    player.last_seen = time.time()
    await _emit_room_state(room)
    await _emit_game_state(room)
    await _emit_room_list_update()


@sio.on("room:create")
async def on_room_create(sid, data):
    if not _room_connection_active(sid):
        return
    name = (data or {}).get("name")
    game_type = (data or {}).get("game_type", DEFAULT_GAME_TYPE)
    if not name:
        await _send_error(sid, "name required")
        return
    game_def = _get_game_definition(game_type)
    if not game_def:
        available = ", ".join(g.game_id for g in list_games())
        await _send_error(sid, f"unknown game_type (available: {available})")
        return
    raw_config = (data or {}).get("config")
    game_config = raw_config if raw_config is not None else {}
    config_error = _validate_schema_payload(game_config, game_def.config_schema, "config")
    if config_error:
        await _send_error(sid, config_error)
        return
    await _leave_session(sid)
    if not _room_connection_active(sid):
        return
    room_id = _generate_room_id()
    player_id = uuid.uuid4().hex
    reconnect_token = _generate_reconnect_token()
    player = Player(
        player_id=player_id,
        name=name,
        seat=0,
        socket_id=sid,
        ready=True,
        seat_claimed=True,
        reconnect_token=reconnect_token,
        last_seen=time.time(),
    )
    room = Room(
        room_id=room_id,
        game_type=game_def.game_id,
        game_config=dict(game_config),
        players=[player],
        host_player_id=player_id if get_server_hooks(game_def).uses_host_player else None,
        agent_enabled=bool((data or {}).get("agent_enabled")) and bool(get_server_hooks(game_def).agent_roles),
    )
    ROOMS[room_id] = room
    SESSIONS[sid] = {"room_id": room_id, "player_id": player_id}
    await sio.enter_room(sid, room_id)
    await _emit_room_state(room)
    await sio.emit(
        "system:info",
        {
            "message": f"room created: {room_id}",
            "room_id": room_id,
            "player_id": player_id,
            "reconnect_token": reconnect_token,
            "name": name,
        },
        to=sid,
    )
    await _emit_room_list_update()


@sio.on("room:join")
async def on_room_join(sid, data):
    if not _room_connection_active(sid):
        return
    room_id = (data or {}).get("room_id")
    name = (data or {}).get("name")
    if not room_id or not name:
        await _send_error(sid, "room_id and name required")
        return
    room = _get_room(room_id)
    if not room:
        await _send_error(sid, "room not found")
        return
    if room.source_room_id:
        await sio.emit(
            "room:seat_list",
            {"room_id": room.room_id, "source_room_id": room.source_room_id, "seats": _seat_list_payload(room)},
            to=sid,
        )
        await _send_error(sid, "room loaded (claim a seat)")
        return
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        await _send_error(sid, "room game not found")
        return
    if room.status != "lobby":
        await _send_error(sid, "room already started (use reconnect)")
        return
    for existing in room.players:
        if existing.name == name:
            if existing.connected:
                await _send_error(sid, "name already in use")
            else:
                await _send_error(sid, "player offline (use reconnect)")
            return
    if len(room.players) >= game_def.max_players:
        await _send_error(sid, "room full")
        return
    await _leave_session(sid)
    if not _room_connection_active(sid):
        return
    player_id = uuid.uuid4().hex
    seat = len(room.players)
    reconnect_token = _generate_reconnect_token()
    player = Player(
        player_id=player_id,
        name=name,
        seat=seat,
        socket_id=sid,
        seat_claimed=True,
        reconnect_token=reconnect_token,
        last_seen=time.time(),
    )
    room.players.append(player)
    SESSIONS[sid] = {"room_id": room_id, "player_id": player_id}
    await sio.enter_room(sid, room_id)
    await _emit_room_state(room)
    await sio.emit(
        "system:info",
        {
            "message": f"joined room: {room_id}",
            "room_id": room_id,
            "player_id": player_id,
            "reconnect_token": reconnect_token,
            "name": name,
        },
        to=sid,
    )
    await _emit_room_list_update()
    await _maybe_run_automata(room)


@sio.on("room:reconnect")
async def on_room_reconnect(sid, data):
    if not _room_connection_active(sid):
        return
    room_id = (data or {}).get("room_id")
    player_id = (data or {}).get("player_id")
    reconnect_token = (data or {}).get("reconnect_token")
    if not room_id or not player_id or not reconnect_token:
        await _send_error(sid, "room_id, player_id, reconnect_token required")
        return
    room = _get_room(room_id) or _restore_room_for_reconnect(room_id, player_id, reconnect_token)
    if not room:
        await _send_error(sid, "room not found")
        return
    player = _find_player(room, player_id)
    if not player or player.is_bot:
        await _send_error(sid, "player not found")
        return
    if player.reconnect_token != reconnect_token:
        await _send_error(sid, "invalid reconnect token")
        return
    existing = SESSIONS.get(sid)
    if existing and (existing.get("room_id") != room_id or existing.get("player_id") != player_id):
        await _leave_session(sid, preserve_seat=True)
    if not _room_connection_active(sid):
        return
    # A suspended mobile connection can outlive its replacement until heartbeat
    # expiry. A valid reconnect token transfers the seat immediately.
    previous_sid = player.socket_id
    if previous_sid and previous_sid != sid:
        SESSIONS.pop(previous_sid, None)
    player.seat_claimed = True
    player.connected = True
    player.socket_id = sid
    player.last_seen = time.time()
    session = {"room_id": room_id, "player_id": player_id}
    SESSIONS[sid] = session
    if previous_sid and previous_sid != sid:
        await sio.leave_room(previous_sid, room_id)
        await sio.emit("room:session_replaced", {"room_id": room_id}, to=previous_sid)
    if SESSIONS.get(sid) is not session or player.socket_id != sid:
        return
    await sio.enter_room(sid, room_id)
    if SESSIONS.get(sid) is not session or player.socket_id != sid:
        return
    await _emit_room_state(room)
    await _emit_game_state(room)
    if SESSIONS.get(sid) is not session or player.socket_id != sid:
        return
    await sio.emit(
        "system:info",
        {
            "message": f"reconnected to room: {room_id}",
            "room_id": room_id,
            "player_id": player_id,
            "reconnect_token": reconnect_token,
            "name": player.name,
        },
        to=sid,
    )
    await _emit_room_list_update()
    await _maybe_run_agents(room)
    if _server_hooks(room.game_type).run_bots_on_reconnect:
        await _maybe_run_bots(room)


@sio.on("room:leave")
async def on_room_leave(sid, data):
    await _leave_session(sid)


@sio.on("room:logout")
async def on_room_logout(sid: str, data: Optional[Dict] = None) -> Dict:
    if not isinstance(data, (dict, type(None))):
        return {"ok": False, "message": "invalid logout request"}
    data = data or {}
    credentials = data.get("rooms", {})
    if not isinstance(credentials, dict):
        return {"ok": False, "message": "invalid room credentials"}
    preserve_seat = data.get("preserve_seat") is True
    targets = {sid}
    offline_room = None
    for room_id, auth in credentials.items():
        if not isinstance(auth, dict):
            continue
        room = _get_room(room_id)
        player = _find_player(room, auth.get("player_id")) if room else None
        if (not player or player.is_bot or not player.reconnect_token
                or player.reconnect_token != auth.get("reconnect_token")):
            continue
        if (not preserve_seat and room_id == data.get("room_id") and room.status == "lobby"
                and not player.connected and player.socket_id is None):
            _detach_room_player(room, player)
            offline_room = room
        active_sid = player.socket_id
        session = SESSIONS.get(active_sid)
        if (active_sid and session and session.get("room_id") == room_id
                and session.get("player_id") == player.player_id):
            targets.add(active_sid)
    for target_sid in targets:
        _close_room_connection(target_sid)
    for target_sid in targets:
        await _leave_session(target_sid, preserve_seat=preserve_seat)
        if target_sid != sid:
            await sio.emit("room:logged_out", {}, to=target_sid)
            await sio.disconnect(target_sid)
    if offline_room:
        if ROOMS.get(offline_room.room_id) is offline_room:
            await _emit_room_state(offline_room)
        await _emit_room_list_update()
    return {"ok": True}


@sio.on("room:ready")
async def on_room_ready(sid, data):
    ready = (data or {}).get("ready")
    session = SESSIONS.get(sid)
    if not session:
        await _send_error(sid, "not in room")
        return
    room = _get_room(session.get("room_id"))
    if not room:
        await _send_error(sid, "room not found")
        return
    player = _find_player(room, session.get("player_id"))
    if not player:
        await _send_error(sid, "player not found")
        return
    if room.status != "lobby":
        await _send_error(sid, "game already started")
        return
    player.ready = bool(ready)
    await _emit_room_state(room)


@sio.on("room:auto_save")
async def on_room_auto_save(sid, data):
    auto_save = (data or {}).get("auto_save")
    session = SESSIONS.get(sid)
    if not session:
        await _send_error(sid, "not in room")
        return
    room = _get_room(session.get("room_id"))
    if not room:
        await _send_error(sid, "room not found")
        return
    if room.status not in ("lobby", "in_game", "game_over"):
        await _send_error(sid, "invalid room status")
        return
    requested = bool(auto_save)
    if room.auto_save and not requested:
        await _send_error(sid, "auto-save already enabled")
        await _emit_room_state(room)
        return
    if room.auto_save != requested:
        room.auto_save = requested
        if requested:
            _save_room_state(room)
    await _emit_room_state(room)


@sio.on("room:add_bot")
async def on_room_add_bot(sid, data):
    session = SESSIONS.get(sid)
    if not session:
        await _send_error(sid, "not in room")
        return
    room = _get_room(session.get("room_id"))
    if not room:
        await _send_error(sid, "room not found")
        return
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        await _send_error(sid, "room game not found")
        return
    if room.status != "lobby":
        await _send_error(sid, "game already started")
        return
    if len(room.players) >= game_def.max_players:
        await _send_error(sid, "room full")
        return
    name = (data or {}).get("name") or f"Bot {len(room.players) + 1}"
    player_id = uuid.uuid4().hex
    seat = len(room.players)
    bot = Player(
        player_id=player_id,
        name=name,
        seat=seat,
        socket_id=None,
        ready=True,
        is_bot=True,
        seat_claimed=True,
        reconnect_token=_generate_reconnect_token(),
        last_seen=time.time(),
    )
    room.players.append(bot)
    await _emit_room_state(room)
    await _emit_room_list_update()


@sio.on("room:remove_bot")
async def on_room_remove_bot(sid, data):
    session = SESSIONS.get(sid)
    if not session:
        await _send_error(sid, "not in room")
        return
    room = _get_room(session.get("room_id"))
    if not room:
        await _send_error(sid, "room not found")
        return
    if room.status != "lobby":
        await _send_error(sid, "game already started")
        return
    bot_index = None
    for idx in range(len(room.players) - 1, -1, -1):
        if room.players[idx].is_bot:
            bot_index = idx
            break
    if bot_index is None:
        await _send_error(sid, "no bots to remove")
        return
    room.players.pop(bot_index)
    for idx, player in enumerate(room.players):
        player.seat = idx
    await _emit_room_state(room)
    await _emit_room_list_update()


@sio.on("room:move_seat")
async def on_room_move_seat(sid, data):
    session = SESSIONS.get(sid)
    if not session:
        await _send_error(sid, "not in room")
        return
    room = _get_room(session.get("room_id"))
    if not room:
        await _send_error(sid, "room not found")
        return
    if room.status != "lobby":
        await _send_error(sid, "game already started")
        return
    player = _find_player(room, session.get("player_id"))
    if not player:
        await _send_error(sid, "player not found")
        return

    direction = (data or {}).get("direction")
    if direction not in ("up", "down"):
        await _send_error(sid, "invalid direction")
        return

    ordered_players = sorted(room.players, key=lambda p: p.seat)
    current_index = next(
        (idx for idx, candidate in enumerate(ordered_players) if candidate.player_id == player.player_id),
        None,
    )
    if current_index is None:
        await _send_error(sid, "player not found")
        return

    target_index = current_index - 1 if direction == "up" else current_index + 1
    if target_index < 0 or target_index >= len(ordered_players):
        return

    ordered_players[current_index], ordered_players[target_index] = (
        ordered_players[target_index],
        ordered_players[current_index],
    )
    for idx, candidate in enumerate(ordered_players):
        candidate.seat = idx
    room.players = ordered_players
    await _emit_room_state(room)
    await _emit_room_list_update()


@sio.on("room:start")
async def on_room_start(sid, data):
    session = SESSIONS.get(sid)
    if not session:
        await _send_error(sid, "not in room")
        return
    room = _get_room(session.get("room_id"))
    if not room:
        await _send_error(sid, "room not found")
        return
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        await _send_error(sid, "room game not found")
        return
    if room.status not in ("lobby", "game_over"):
        await _send_error(sid, "game already started")
        return
    hooks = _server_hooks(room.game_type)
    if hooks.play_again_on_start and room.status == "game_over":
        await on_game_action(sid, {"action": {"type": "play_again"}})
        return
    if hooks.start_guard:
        guard_error = hooks.start_guard(room, session.get("player_id"), data or {}, SERVER_CONTEXT)
        if guard_error:
            await _send_error(sid, guard_error)
            return
    raw_config = (data or {}).get("config")
    submitted_config = raw_config if isinstance(raw_config, dict) else {}
    config = dict(room.game_config)
    config.update(submitted_config)
    if len(room.players) < _effective_min_players(hooks.start_min_players, game_def, room, config):
        await _send_error(sid, "not enough players")
        return
    if not all(p.ready or p.is_bot for p in room.players):
        await _send_error(sid, "all players must be ready")
        return
    players_meta = [
        {
            "player_id": p.player_id,
            "name": p.name,
            "seat": p.seat,
            "is_bot": p.is_bot,
        }
        for p in room.players
    ]
    if hooks.prepare_start_config:
        config = hooks.prepare_start_config(config, room.game_config)
    if room.status == "game_over" and not submitted_config and isinstance(room.game_state, dict):
        previous_config = room.game_state.get("config")
        if isinstance(previous_config, dict):
            config = dict(previous_config)
    if hooks.finalize_start_config:
        config = hooks.finalize_start_config(config, room.game_config)
    raw_skip_validation = (data or {}).get("skip_validation")
    skip_validation = raw_skip_validation if isinstance(raw_skip_validation, bool) else False
    room.schema_validation_enabled = not skip_validation
    if room.schema_validation_enabled:
        config_error = _validate_schema_payload(config, game_def.config_schema, "config")
        if config_error:
            await _send_error(sid, config_error)
            return
    try:
        room.game_state = await _initialize_prepared_game(room, game_def, config, players_meta)
    except (ValueError, OSError) as exc:
        await _send_error(sid, str(exc))
        return
    room.status = "in_game"
    room.state_version = room.state_version + 1 if hooks.preserve_state_version_on_start else 1
    if hooks.sync_room_config_after_start:
        synced_config = hooks.sync_room_config_after_start(room.game_config, room.game_state["config"])
        if synced_config is not None:
            room.game_config = synced_config
    _save_room_state(room)
    await _emit_room_state(room)
    await _emit_game_state(room, [])
    await _emit_room_list_update()
    await _maybe_run_automata(room)


@sio.on("room:reopen")
async def on_room_reopen(sid, data=None):
    session = SESSIONS.get(sid)
    if not session:
        await _send_error(sid, "not in room")
        return
    room = _get_room(session.get("room_id"))
    if not room:
        await _send_error(sid, "room not found")
        return
    hooks = _server_hooks(room.game_type)
    if hooks.handle_reopen:
        await hooks.handle_reopen(SERVER_CONTEXT, sid, data)
        return
    if room.status not in ("in_game", "game_over") or not room.game_state:
        await _send_error(sid, "game not active")
        return
    if hooks.requires_confirmed_end_to_reopen and not room.game_state.get("game_over"):
        await _send_error(sid, "All players must confirm the final results before reopening.")
        return
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        await _send_error(sid, "room game not found")
        return
    raw_config = room.game_state.get("config") if isinstance(room.game_state, dict) else None
    config = dict(raw_config) if isinstance(raw_config, dict) else {}
    if hooks.prepare_reopen_config:
        config = hooks.prepare_reopen_config(config)
    ordered_players = sorted(room.players, key=lambda p: p.seat)
    players_meta = [
        {
            "player_id": p.player_id,
            "name": p.name,
            "seat": p.seat,
            "is_bot": p.is_bot,
        }
        for p in ordered_players
    ]
    try:
        game_state = await _initialize_prepared_game(room, game_def, config, players_meta)
    except (ValueError, OSError) as exc:
        await _send_error(sid, str(exc))
        return

    old_room_id = room.room_id
    if room.status != "game_over":
        room.status = "game_over"
    if isinstance(room.game_state, dict):
        room.game_state["game_over"] = True

    room_id = _generate_room_id()
    now = time.time()
    players: List[Player] = []
    for player in ordered_players:
        reconnect_token = player.reconnect_token or _generate_reconnect_token()
        players.append(
            Player(
                player_id=player.player_id,
                name=player.name,
                seat=player.seat,
                socket_id=player.socket_id if player.connected else None,
                ready=player.ready,
                connected=player.connected,
                seat_claimed=player.seat_claimed,
                is_bot=player.is_bot,
                reconnect_token=reconnect_token,
                last_seen=now,
            )
        )
    new_room = Room(
        room_id=room_id,
        game_type=room.game_type,
        game_config=dict(config),
        status="in_game",
        players=players,
        state_version=1,
        game_state=game_state,
        auto_save=room.auto_save,
        schema_validation_enabled=room.schema_validation_enabled,
        agent_enabled=room.agent_enabled,
    )
    _destroy_room_agents(room)
    ROOMS[room_id] = new_room
    ROOMS.pop(old_room_id, None)

    for player in players:
        if not player.socket_id:
            continue
        SESSIONS[player.socket_id] = {"room_id": room_id, "player_id": player.player_id}
        await sio.leave_room(player.socket_id, old_room_id)
        await sio.enter_room(player.socket_id, room_id)
        await sio.emit(
            "system:info",
            {
                "message": f"room reopened: {room_id}",
                "room_id": room_id,
                "player_id": player.player_id,
                "reconnect_token": player.reconnect_token,
                "name": player.name,
            },
            to=player.socket_id,
        )

    _save_room_state(new_room)
    await _emit_room_state(new_room)
    await _emit_game_state(new_room, [])
    await _emit_room_list_update()
    await _maybe_run_automata(new_room)


@sio.on("room:list")
async def on_room_list(sid: str, data: Optional[Dict] = None) -> None:
    request = data if isinstance(data, dict) else {}
    payload = {
        "rooms": _room_list_payload(),
        "room_auth": _room_auth_payload(sid, request.get("credentials")),
        "request_id": request.get("request_id"),
    }
    await sio.emit("room:list", payload, to=sid)


@sio.on("room:load_list")
async def on_room_load_list(sid, data=None):
    await sio.emit("room:load_list", {"saves": _list_load_summaries()}, to=sid)


@sio.on("room:load")
async def on_room_load(sid, data):
    source_room_id = (data or {}).get("source_room_id")
    if not source_room_id:
        await sio.emit("room:load_result", {"ok": False, "message": "source_room_id required"}, to=sid)
        return
    if isinstance(source_room_id, str):
        blocked = _active_game_block_message(source_room_id, for_load=True)
        if blocked:
            await sio.emit("room:load_result", {"ok": False, "message": blocked}, to=sid)
            return
    auto_save = bool((data or {}).get("auto_save"))
    payload = _load_latest_save(source_room_id)
    if not payload:
        await sio.emit("room:load_result", {"ok": False, "message": "save not found"}, to=sid)
        return
    game_type = payload.get("game_type")
    if not game_type or not _get_game_definition(game_type):
        await sio.emit("room:load_result", {"ok": False, "message": "unknown game_type"}, to=sid)
        return
    game_state = payload.get("game_state")
    if not isinstance(game_state, dict):
        await sio.emit("room:load_result", {"ok": False, "message": "invalid game_state"}, to=sid)
        return
    if _server_hooks(game_type).deserialize_on_load:
        try:
            game_state = _get_game_definition(game_type).deserialize(game_state)
        except (ValueError, TypeError, KeyError):
            await sio.emit("room:load_result", {"ok": False, "message": "invalid game_state"}, to=sid)
            return
    saved_players = payload.get("players")
    if not isinstance(saved_players, list):
        await sio.emit("room:load_result", {"ok": False, "message": "invalid players list"}, to=sid)
        return
    room_id = _generate_room_id()
    agent_enabled = _room_agent_enabled_in_save(payload, game_type)
    if agent_enabled:
        for candidate in (source_room_id, payload.get("room_id")):
            if isinstance(candidate, str) and copy_session_dir(DATA_DIR, candidate, room_id):
                break
    players: List[Player] = []
    for idx, raw in enumerate(saved_players):
        if not isinstance(raw, dict):
            continue
        seat = raw.get("seat")
        if not isinstance(seat, int):
            seat = idx
        is_bot = bool(raw.get("is_bot"))
        reconnect_token = raw.get("reconnect_token") or _generate_reconnect_token()
        players.append(
            Player(
                player_id=raw.get("player_id") or uuid.uuid4().hex,
                name=raw.get("name", f"Player {seat + 1}"),
                seat=seat,
                socket_id=None,
                ready=bool(raw.get("ready")),
                connected=is_bot,
                seat_claimed=is_bot,
                is_bot=is_bot,
                reconnect_token=reconnect_token,
                last_seen=time.time(),
            )
        )
    raw_status = payload.get("room_status")
    status = raw_status if isinstance(raw_status, str) and raw_status else "in_game"
    load_status = _server_hooks(game_type).load_room_status
    if load_status:
        status = load_status(game_state, status) or status
    try:
        state_version = int(payload.get("state_version") or 0)
    except (TypeError, ValueError):
        state_version = 0
    saved_config = game_state.get("config")
    saved_source_ids = payload.get("source_room_ids")
    source_ids = saved_source_ids if isinstance(saved_source_ids, list) else []
    # Preserve all ancestors when saves are restored across server restarts.
    source_ids = [source_room_id, payload.get("room_id"), payload.get("source_room_id"), *source_ids]
    source_ids = list(dict.fromkeys(
        value for value in source_ids if isinstance(value, str) and _is_safe_room_id(value)
    ))
    room = Room(
        room_id=room_id,
        game_type=game_type,
        game_config=dict(saved_config) if isinstance(saved_config, dict) else {},
        status=status,
        players=players,
        state_version=state_version,
        game_state=game_state,
        auto_save=auto_save,
        source_room_id=payload.get("room_id", source_room_id),
        source_room_ids=source_ids,
        host_player_id=payload.get("host_player_id"),
        agent_enabled=agent_enabled,
    )
    if agent_enabled:
        room.agent_sessions = load_session_files(DATA_DIR, room_id)
        room.agent_restored = True
        # Only the player who restores the room may supply credentials for the rerun.
        room.agent_restore_token = uuid.uuid4().hex
    ROOMS[room_id] = room
    _schedule_game_timers(room)
    await sio.emit(
        "room:load_result",
        {
            "ok": True,
            "room_id": room_id,
            "source_room_id": room.source_room_id,
            "agent_restore_token": room.agent_restore_token,
        },
        to=sid,
    )
    await _emit_room_list_update()
    await _maybe_run_automata(room)


@sio.on("room:seat_list")
async def on_room_seat_list(sid, data):
    room_id = (data or {}).get("room_id")
    if not room_id:
        await _send_error(sid, "room_id required")
        return
    room = _get_room(room_id)
    if not room:
        await _send_error(sid, "room not found")
        return
    if not room.source_room_id:
        await _send_error(sid, "room not loadable")
        return
    await sio.emit(
        "room:seat_list",
        {"room_id": room.room_id, "source_room_id": room.source_room_id, "seats": _seat_list_payload(room)},
        to=sid,
    )


@sio.on("room:claim_seat")
async def on_room_claim_seat(sid, data):
    if not _room_connection_active(sid):
        return
    room_id = (data or {}).get("room_id")
    seat = (data or {}).get("seat")
    raw_name = (data or {}).get("name")
    name = str(raw_name).strip() if raw_name is not None else ""
    if not room_id or not name:
        await sio.emit(
            "room:claim_result",
            {"ok": False, "message": "room_id and name required"},
            to=sid,
        )
        return
    room = _get_room(room_id)
    if not room:
        await sio.emit("room:claim_result", {"ok": False, "message": "room not found"}, to=sid)
        return
    if not room.source_room_id:
        await sio.emit("room:claim_result", {"ok": False, "message": "room not loadable"}, to=sid)
        return
    try:
        seat = int(seat)
    except (TypeError, ValueError):
        await sio.emit("room:claim_result", {"ok": False, "message": "invalid seat"}, to=sid)
        return
    target = next((p for p in room.players if p.seat == seat), None)
    if not target:
        await sio.emit("room:claim_result", {"ok": False, "message": "seat not found"}, to=sid)
        return
    if target.is_bot:
        await sio.emit("room:claim_result", {"ok": False, "message": "seat is bot"}, to=sid)
        return
    if target.seat_claimed or target.connected:
        await sio.emit("room:claim_result", {"ok": False, "message": "seat already claimed"}, to=sid)
        return
    await _leave_session(sid)
    if not _room_connection_active(sid):
        return
    target.name = name
    target.seat_claimed = True
    target.connected = True
    target.socket_id = sid
    target.last_seen = time.time()
    SESSIONS[sid] = {"room_id": room.room_id, "player_id": target.player_id}
    await sio.enter_room(sid, room.room_id)
    await sio.emit(
        "room:claim_result",
        {
            "ok": True,
            "room_id": room.room_id,
            "player_id": target.player_id,
            "reconnect_token": target.reconnect_token,
            "name": target.name,
        },
        to=sid,
    )
    await sio.emit(
        "system:info",
        {
            "message": f"claimed seat in room: {room.room_id}",
            "room_id": room.room_id,
            "player_id": target.player_id,
            "reconnect_token": target.reconnect_token,
            "name": target.name,
        },
        to=sid,
    )
    await _emit_room_state(room)
    await _emit_game_state(room)
    await _emit_room_list_update()
    await _maybe_run_automata(room)


@sio.on("room:delete")
async def on_room_delete(sid, data):
    room_id = (data or {}).get("room_id")
    if not room_id:
        await _send_error(sid, "room_id required")
        return
    room = _get_room(room_id)
    if not room:
        await sio.emit("room:delete_result", {"room_id": room_id, "ok": False, "message": "room not found"}, to=sid)
        return
    blocking_players = _room_blocking_players(room)
    if blocking_players:
        await sio.emit(
            "room:delete_result",
            {"room_id": room_id, "ok": False, "blocking_players": blocking_players},
            to=sid,
        )
        return
    _destroy_room_agents(room)
    ROOMS.pop(room_id, None)
    await sio.emit("room:delete_result", {"room_id": room_id, "ok": True}, to=sid)
    await _emit_room_list_update()


@sio.on("room:cleanup_empty")
async def on_room_cleanup_empty(sid, data=None):
    room_ids = sorted(room.room_id for room in ROOMS.values() if not _room_blocking_players(room))
    for room_id in room_ids:
        _destroy_room_agents(_get_room(room_id))
        ROOMS.pop(room_id, None)
    await sio.emit(
        "room:cleanup_empty_result",
        {"ok": True, "deleted_count": len(room_ids), "room_ids": room_ids},
        to=sid,
    )
    await _emit_room_list_update()


@sio.on("game:preview")
async def on_game_preview(sid, data):
    # Optional non mutating preview hook implemented by some game modules.
    session = SESSIONS.get(sid)
    if not session:
        return
    room = _get_room(session.get("room_id"))
    if not room or not room.game_state:
        return
    game_def = _get_game_definition(room.game_type)
    preview = getattr(game_def.module, "preview_action", None) if game_def else None
    if not callable(preview):
        return
    action = (data or {}).get("action")
    if not isinstance(action, dict):
        return
    try:
        result = preview(room.game_state, session.get("player_id"), action)
    except Exception:
        logger.exception("preview failed room=%s game=%s", room.room_id, room.game_type)
        return
    await sio.emit(
        "game:preview",
        {"room_id": room.room_id, "request_id": (data or {}).get("request_id"), "preview": result},
        to=sid,
    )


@sio.on("game:action")
async def on_game_action(sid, data):
    session = SESSIONS.get(sid)
    if not session:
        await _send_error(sid, "not in room")
        return
    room = _get_room(session.get("room_id"))
    if not room or not room.game_state:
        await _send_error(sid, "game not found")
        return
    if _room_agent_blocked(room):
        await _send_error(sid, AGENT_BLOCKED_MESSAGE)
        return
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        await _send_error(sid, "room game not found")
        return
    action = (data or {}).get("action")
    if not isinstance(action, dict):
        await _send_error(sid, "invalid action")
        return
    action_type = action.get("type")
    if room.status != "in_game":
        if not (room.status == "game_over" and action_type in ("play_again", "confirm_end")):
            await _send_error(sid, "game not active")
            return
    raw_skip_validation = (data or {}).get("skip_validation")
    skip_validation = not room.schema_validation_enabled
    if isinstance(raw_skip_validation, bool):
        skip_validation = raw_skip_validation
    if not skip_validation:
        action_error = _validate_schema_payload(action, game_def.action_schema, "action")
        if action_error:
            await _send_error(sid, action_error)
            return
    player_id = session.get("player_id")
    events, error = await _apply_game_action(room, game_def.module, player_id, action)
    if error:
        await _send_error(sid, error)
        return
    hooks = _server_hooks(room.game_type)
    if hooks.augment_action_events:
        player = _find_player(room, player_id)
        events = hooks.augment_action_events(
            events, action, room.game_state, player_id, player.name if player else None
        )
    room.state_version += 1
    await _sync_game_over_status(room)
    _schedule_game_timers(room)
    _save_room_state(room)
    await _emit_game_state(room, events)
    await _maybe_run_automata(room)


def _agent_event_room(sid: str):
    """Resolve the room and seat behind an agent socket event."""
    session = SESSIONS.get(sid)
    if not session:
        return None, None
    return _get_room(session.get("room_id")), session.get("player_id")


@sio.on("agent:enable")
async def on_agent_enable(sid, data=None):
    """Turn the room's Agent on or off while the room is still in the lobby.

    Games with an in-room judge option call this from their lobby settings, so
    a room created without an Agent can still opt in before the game starts.
    """
    room, _player_id = _agent_event_room(sid)
    if not room:
        return {"ok": False, "message": "not in room"}
    if not _server_hooks(room.game_type).agent_roles:
        return {"ok": False, "message": "this game does not support agents"}
    if room.status != "lobby":
        return {"ok": False, "message": "agents can only be turned on or off in the lobby"}
    enabled = bool((data or {}).get("enabled"))
    if enabled == room.agent_enabled:
        return {"ok": True}
    if enabled:
        room.agent_enabled = True
    else:
        room.agent_enabled = False
        _destroy_room_agents(room)
    await _emit_room_state(room)
    return {"ok": True}


@sio.on("agent:configure")
async def on_agent_configure(sid, data):
    room, player_id = _agent_event_room(sid)
    if not room:
        return {"ok": False, "message": "not in room"}
    if not room.agent_enabled or not _server_hooks(room.game_type).agent_roles:
        return {"ok": False, "message": "agent is not enabled for this room"}
    if room.agent_restore_token and (data or {}).get("restore_token") != room.agent_restore_token:
        return {"ok": False, "message": "only the player who restored this room can configure its agent"}
    if room.agent_sponsor_id and room.agent_sponsor_id != player_id:
        return {"ok": False, "message": "agent credentials for this room come from another player"}
    try:
        config = AgentConfig.from_payload((data or {}).get("config"))
    except AgentError as exc:
        return {"ok": False, "message": exc.message}
    room.agent_config = config
    room.agent_sponsor_id = player_id
    await _emit_room_state(room)
    await _maybe_run_automata(room)
    return {"ok": True}


@sio.on("agent:retry")
async def on_agent_retry(sid, data=None):
    room, _player_id = _agent_event_room(sid)
    if not room:
        return {"ok": False, "message": "not in room"}
    if room.agent_blocked is None:
        return {"ok": False, "message": "no blocked agent"}
    if room.agent_running:
        return {"ok": False, "message": "agent is already running"}
    room.agent_blocked = None
    await _emit_room_state(room)
    _schedule_game_timers(room)
    await _maybe_run_automata(room)
    return {"ok": True}


@sio.on("agent:remove")
async def on_agent_remove(sid, data=None):
    room, _player_id = _agent_event_room(sid)
    if not room:
        return {"ok": False, "message": "not in room"}
    hooks = _server_hooks(room.game_type)
    roles = hooks.agent_roles
    if not room.agent_enabled or not roles:
        return {"ok": False, "message": "agent is not enabled for this room"}
    if not all(role.removable for role in roles):
        return {"ok": False, "message": "this room requires its agent"}
    events: List[Dict] = []
    request = room.agent_pending
    if request is not None and room.game_state and not room.game_state.get("game_over"):
        role = next((item for item in roles if item.name == request.role), None)
        if role is not None and role.fallback is not None:
            try:
                output = role.fallback(room.game_state, request)
                if hooks.agent_apply:
                    events = list(hooks.agent_apply(room.game_state, request, output) or [])
            except Exception:
                logger.exception("agent fallback failed room=%s game=%s role=%s",
                                 room.room_id, room.game_type, request.role)
                return {"ok": False, "message": "agent fallback failed"}
    room.agent_enabled = False
    _destroy_room_agents(room)
    if events:
        room.state_version += 1
        await _sync_game_over_status(room)
        _schedule_game_timers(room)
        _save_room_state(room)
        await _emit_game_state(room, events)
    await _emit_room_state(room)
    await _maybe_run_automata(room)
    return {"ok": True}
