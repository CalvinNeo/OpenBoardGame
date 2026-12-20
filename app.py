import asyncio
import copy
import contextvars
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
from typing import Dict, List, Optional

import socketio
from fastapi import FastAPI, HTTPException
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from jsonschema import Draft7Validator, ValidationError

from game import GameDefinition, get_game, list_games
from game.ai_dixit import list_decks as list_aidixit_decks
from game.ai_dixit import resolve_card_path as resolve_aidixit_card_path
from game.ai_metadata import STRATEGIC_AI_GAME_IDS
from game.ark_nova_events import filter_ark_nova_events
from game.bomb_busters_help import get_mission_catalog, get_mission_help
from game.carcassonne import get_carcassonne_template_payload
from game.decrypto import get_decrypto_word_packs
from game.decrypto_ai import get_bot_strategies
from game.tags import serialize_game_tags

logger = logging.getLogger("openboardgame")
sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")
fastapi_app = FastAPI()
# Compress the large shared client before it crosses a mobile connection.
# Socket.IO wraps this app, so polling and WebSocket traffic are unaffected.
fastapi_app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)
DEV_ORDER_PATH = Path(__file__).resolve().parent / "game" / "dev_order.json"
UPDATED_AT_PATH = Path(__file__).resolve().parent / "game" / "updated_at.json"
CYBER_PICTURES_DIR = ".cyber_pictures"
FIND_DIFF_DIR = ".find_diff"
GUANDAN_CHECKPOINT_DIR = Path(__file__).resolve().parent / "assets" / "guandan" / "checkpoints"
GUANDAN_CHECKPOINT_SUFFIXES = {".pt", ".pth", ".ckpt", ".bin"}
os.makedirs(CYBER_PICTURES_DIR, exist_ok=True)
os.makedirs(FIND_DIFF_DIR, exist_ok=True)
os.makedirs(GUANDAN_CHECKPOINT_DIR, exist_ok=True)
fastapi_app.mount("/static/cards", StaticFiles(directory=CYBER_PICTURES_DIR), name="cyber_pictures")
fastapi_app.mount("/static/find_diff", StaticFiles(directory=FIND_DIFF_DIR), name="find_diff_assets")
fastapi_app.mount(
    "/static/carcassonne",
    StaticFiles(directory="assets/task36_tiles_svg"),
    name="carcassonne_tiles",
)
fastapi_app.mount(
    "/static/isle_of_skye",
    StaticFiles(directory="assets/skye/svg_tiles"),
    name="isle_of_skye_tiles",
)
fastapi_app.mount("/static/project_l", StaticFiles(directory="assets/project_l"), name="project_l_assets")
fastapi_app.mount(
    "/static/patchwork",
    StaticFiles(directory=Path(__file__).resolve().parent / "game" / "assets" / "patchwork"),
    name="patchwork_assets",
)
fastapi_app.mount(
    "/static/codenames/pictures",
    StaticFiles(directory=Path(__file__).resolve().parent / "game" / "assets" / "codenames" / "pictures", check_dir=False),
    name="codenames_pictures",
)
fastapi_app.mount(
    "/static/heat",
    StaticFiles(directory=Path(__file__).resolve().parent / "game" / "assets" / "heat"),
    name="heat_assets",
)
fastapi_app.mount("/static", StaticFiles(directory="static"), name="static")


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


@fastapi_app.get("/api/carcassonne/templates")
async def carcassonne_templates():
    return get_carcassonne_template_payload()


@fastapi_app.get("/api/bomb_busters/missions")
async def bomb_busters_mission_catalog(player_count: int = 3) -> Dict:
    try:
        return get_mission_catalog(player_count)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@fastapi_app.get("/api/bomb_busters/missions/{mission_number}/help")
async def bomb_busters_mission_help(mission_number: int, player_count: int = 3) -> Dict:
    try:
        return get_mission_help(mission_number, player_count)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@fastapi_app.get("/api/sky_team/scenarios")
async def sky_team_scenarios() -> Dict:
    from game.sky_team import scenario_catalog
    return scenario_catalog()


@fastapi_app.get("/api/decrypto/word_packs")
async def decrypto_word_packs():
    return {"packs": get_decrypto_word_packs()}


@fastapi_app.get("/api/decrypto/bot_strategies")
async def decrypto_bot_strategies():
    return {"strategies": get_bot_strategies()}


@fastapi_app.get("/api/guandan/checkpoints")
async def guandan_checkpoints():
    root = Path(__file__).resolve().parent
    checkpoints = []
    for path in sorted(GUANDAN_CHECKPOINT_DIR.iterdir(), key=lambda item: item.name.lower()):
        if not path.is_file() or path.name.startswith("."):
            continue
        if path.suffix.lower() not in GUANDAN_CHECKPOINT_SUFFIXES:
            continue
        try:
            relative = path.relative_to(root).as_posix()
        except ValueError:
            relative = path.name
        checkpoints.append(
            {
                "label": path.name,
                "path": relative,
            }
        )
    return {"checkpoints": checkpoints}


@fastapi_app.get("/api/aidixit/decks")
async def aidixit_decks():
    return {"decks": list_aidixit_decks()}


@fastapi_app.get("/api/aidixit/card")
async def aidixit_card(deck: str, file: str):
    card_path = resolve_aidixit_card_path(deck, file)
    if not card_path:
        raise HTTPException(status_code=404, detail="card not found")
    return FileResponse(card_path)


@fastapi_app.get("/api/room/save")
async def download_room_save(source_room_id: str):
    if not _is_safe_room_id(source_room_id):
        raise HTTPException(status_code=400, detail="invalid source_room_id")
    if _has_unfinished_private_save(source_room_id, "harmonies"):
        raise HTTPException(status_code=403, detail="This Harmonies game is still active. Reconnect to the existing room.")
    if any(_has_unfinished_private_save(source_room_id, game_id) for game_id in ("sea_salt_paper", "coup", "faraway", "kingdomino", "flower_fields")):
        raise HTTPException(status_code=403, detail="This game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "town77"):
        raise HTTPException(status_code=403, detail="This Town 77 game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "codenames"):
        raise HTTPException(status_code=403, detail="This Codenames game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "bag_of_chips"):
        raise HTTPException(status_code=403, detail="This Bag of Chips game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "bohnanza"):
        raise HTTPException(status_code=403, detail="This Bohnanza game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "modern_art"):
        raise HTTPException(status_code=403, detail="This Modern Art game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "werewolf"):
        raise HTTPException(status_code=403, detail="This Werewolf game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "for_northwood"):
        raise HTTPException(status_code=403, detail="This For Northwood! game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "colt_express"):
        raise HTTPException(status_code=403, detail="This game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "dnd_starter_set"):
        raise HTTPException(status_code=403, detail="This game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "moshimo_yusha"):
        raise HTTPException(status_code=403, detail="This game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "the_mind"):
        raise HTTPException(status_code=403, detail="This The Mind game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "night_of_the_ninja"):
        raise HTTPException(status_code=403, detail="This Ninja game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "natsumemo"):
        raise HTTPException(status_code=403, detail="This Natsumemo game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "exploding_kittens"):
        raise HTTPException(status_code=403, detail="This Exploding Kittens game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "gloomhaven"):
        raise HTTPException(status_code=403, detail="This Gloomhaven encounter is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "mall_of_horror"):
        raise HTTPException(status_code=403, detail="This Mall of Horror game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "the_crew"):
        raise HTTPException(status_code=403, detail="This The Crew mission is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "maskmen"):
        raise HTTPException(status_code=403, detail="This Maskmen game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "startups"):
        raise HTTPException(status_code=403, detail="This Startups game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "sagrada"):
        raise HTTPException(status_code=403, detail="This Sagrada game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "dice_throne"):
        raise HTTPException(status_code=403, detail="This Dice Throne game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "semantic_guess"):
        raise HTTPException(status_code=403, detail="This Semantic Guess game is still active. Reconnect to the existing room.")
    if _has_unfinished_private_save(source_room_id, "word_sync"):
        raise HTTPException(status_code=403, detail="This Word Sync game is still active. Reconnect to the existing room.")
    if _has_unfinished_skull_king_save(source_room_id):
        raise HTTPException(status_code=403, detail="This Skull King game is still active. Reconnect to the existing room.")
    if _has_unfinished_deception_save(source_room_id):
        raise HTTPException(status_code=403, detail="This Deception case is still active. Reconnect to the existing room.")
    if _has_live_private_save(source_room_id, "power_grid"):
        raise HTTPException(status_code=403, detail="This Power Grid game is still active. Reconnect to the existing room.")
    if _has_live_private_save(source_room_id, "mind_the_lines"):
        raise HTTPException(status_code=403, detail="This Mind the Lines game is still active. Reconnect to the existing room.")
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
    html = builder(room.game_state, room.room_id)
    filename = _format_memories_filename(game_def.game_id, room.room_id, room.game_state.get("game_start_time"))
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
    game_type: str = "cabo"
    game_config: Dict = field(default_factory=dict)
    status: str = "lobby"
    players: List[Player] = field(default_factory=list)
    state_version: int = 0
    game_state: Optional[Dict] = None
    halli_flip_wait_at_ms: Optional[int] = None
    six_nimmt_timeout_at_ms: Optional[int] = None
    find_diff_timeout_at_ms: Optional[int] = None
    fake_artist_timeout_at_ms: Optional[int] = None
    word_decode_timeout_at_ms: Optional[int] = None
    mind_the_lines_timeout_key: Optional[tuple] = None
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


ROOMS: Dict[str, Room] = {}
SESSIONS: Dict[str, Dict] = {}
DATA_DIR = ".data"
ROOM_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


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


def _has_live_boomerang_save(source_room_id: str) -> bool:
    return _has_live_private_save(source_room_id, "boomerang_australia")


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


def _has_unfinished_skull_king_save(source_room_id: str) -> bool:
    return _has_unfinished_private_save(source_room_id, "skull_king")


def _has_unfinished_private_save(source_room_id: str, game_type: str) -> bool:
    if _has_live_private_save(source_room_id, game_type):
        return True
    payload = _load_latest_save(source_room_id)
    return bool(payload and payload.get("game_type") == game_type
                and isinstance(payload.get("game_state"), dict)
                and not payload["game_state"].get("game_over"))


def _restore_skull_king_for_reconnect(room_id: str, player_id: str, token: str) -> Optional[Room]:
    return _restore_private_card_game_for_reconnect(room_id, player_id, token, "skull_king")


def _restore_private_card_game_for_reconnect(room_id: str, player_id: str, token: str, game_type: str) -> Optional[Room]:
    """Recover private hands from disk only for an authenticated original seat."""
    if not all(isinstance(value, str) for value in (room_id, player_id, token)) or not _is_safe_room_id(room_id):
        return None
    payload = _load_latest_save(room_id)
    if not payload or payload.get("game_type") != game_type:
        return None
    saved_players, saved_state = payload.get("players"), payload.get("game_state")
    if not isinstance(saved_players, list) or not isinstance(saved_state, dict):
        return None
    if not any(isinstance(raw, dict) and raw.get("player_id") == player_id
               and not raw.get("is_bot") and raw.get("reconnect_token") == token and token
               for raw in saved_players):
        return None
    try:
        definition = _get_game_definition(game_type)
        state = definition.deserialize(saved_state)
        players = [Player(
            player_id=raw["player_id"], name=raw["name"], seat=raw["seat"], socket_id=None,
            ready=bool(raw.get("ready")), connected=bool(raw.get("is_bot")),
            seat_claimed=True, is_bot=bool(raw.get("is_bot")),
            reconnect_token=raw["reconnect_token"], last_seen=time.time(),
        ) for raw in saved_players]
        if (len({player.player_id for player in players}) != len(players)
                or {player.player_id for player in players} != set(state["players"])):
            return None
        definition.module.get_public_view(state, player_id)
        room = Room(
            room_id=room_id, game_type=game_type, game_config=dict(state["config"]),
            status="game_over" if state["game_over"] else "in_game", players=players,
            state_version=int(payload.get("state_version", 0)), game_state=state, auto_save=True,
            host_player_id=payload.get("host_player_id"),
            source_room_ids=[value for value in payload.get("source_room_ids", [])
                             if isinstance(value, str) and _is_safe_room_id(value)],
        )
    except (KeyError, TypeError, ValueError, AttributeError):
        return None
    ROOMS[room_id] = room
    return room


def _has_unfinished_deception_save(source_room_id: str) -> bool:
    if _has_live_private_save(source_room_id, "deception"):
        return True
    payload = _load_latest_save(source_room_id)
    return bool(payload and payload.get("game_type") == "deception"
                and isinstance(payload.get("game_state"), dict)
                and not payload["game_state"].get("game_over"))


def _restore_deception_for_reconnect(room_id: str, player_id: str, token: str) -> Optional[Room]:
    """Restore an autosaved private case only for a holder of an original seat token."""
    if not all(isinstance(value, str) for value in (room_id, player_id, token)) or not _is_safe_room_id(room_id):
        return None
    payload = _load_latest_save(room_id)
    if not payload or payload.get("game_type") != "deception":
        return None
    saved_players, saved_state = payload.get("players"), payload.get("game_state")
    if not isinstance(saved_players, list) or not isinstance(saved_state, dict):
        return None
    if not any(isinstance(raw, dict) and raw.get("player_id") == player_id
               and not raw.get("is_bot") and raw.get("reconnect_token") == token and token
               for raw in saved_players):
        return None
    try:
        state = _get_game_definition("deception").deserialize(saved_state)
        players = [Player(
            player_id=raw["player_id"], name=raw["name"], seat=raw["seat"], socket_id=None,
            ready=bool(raw.get("ready")), connected=bool(raw.get("is_bot")),
            seat_claimed=True, is_bot=bool(raw.get("is_bot")),
            reconnect_token=raw["reconnect_token"], last_seen=time.time(),
        ) for raw in saved_players]
        if len({player.player_id for player in players}) != len(players):
            return None
        if {player.player_id for player in players} != set(state["roles"]):
            return None
        # Check the serialized shape before making the restored room visible.
        _get_game_definition("deception").module.get_public_view(state, player_id)
        room = Room(
            room_id=room_id, game_type="deception", game_config=dict(state["config"]),
            status="game_over" if state["game_over"] else "in_game", players=players,
            state_version=int(payload.get("state_version", 0)), game_state=state, auto_save=True,
            source_room_ids=[value for value in payload.get("source_room_ids", [])
                             if isinstance(value, str) and _is_safe_room_id(value)],
        )
    except (KeyError, TypeError, ValueError, AttributeError):
        return None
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
            "host_player_id": _room_host_player_id(room) if room.game_type in ("the_crew", "bomb_busters") else room.host_player_id,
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
            "game_state": room.game_state,
        }
        tmp_path = os.path.join(room_dir, f".{room.state_version}.tmp")
        final_path = os.path.join(room_dir, f"{room.state_version}.save")
        with open(tmp_path, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=True)
        os.replace(tmp_path, final_path)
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


async def _emit_room_state(room: Room) -> None:
    game_def = _get_game_definition(room.game_type)
    payload = {
        "room_id": room.room_id,
        "status": room.status,
        "game_type": room.game_type,
        "min_players": game_def.min_players if game_def else 1,
        "host_player_id": _room_host_player_id(room) if room.game_type in ("the_crew", "bomb_busters") else None,
        "max_players": game_def.max_players if game_def else len(room.players),
        "player_counts": getattr(game_def.module, "supported_player_counts", None) if game_def else None,
        "supports_memories": _game_supports_memories(game_def),
        "game_config": {key: value for key, value in room.game_config.items()
                        if room.game_type not in ("sea_salt_paper", "coup", "faraway", "kingdomino", "town77", "bag_of_chips", "bohnanza", "colt_express", "dnd_starter_set", "moshimo_yusha", "the_mind", "night_of_the_ninja", "exploding_kittens", "mall_of_horror", "gloomhaven", "the_crew", "maskmen", "startups", "sagrada", "dice_throne", "natsumemo", "skull_king", "deception", "mind_the_lines", "power_grid", "take_time", "eternal_decks", "ponzi_scheme", "cryptid", "red_doors", "spirit_island", "boomerang_australia", "terra_nova", "grand_austria_hotel", "dune_imperium", "challengers", "orloj", "a_feast_for_odin", "ticket_to_ride", "witch_cauldron", "bubble_shooter", "machi_koro", "entropy_cats", "heat", "turn_the_tide", "dead_mans_draw", "cat_palette", "camel_up", "evergreen", "cascadia", "bluff_in_zoo", "new_york_zoo", "seti", "cat_sunday", "r_eco", "pergola") or key != "seed"},
        "auto_save": room.auto_save,
        "initialization": dict(room.initialization) if room.initialization else None,
        "source_room_id": room.source_room_id,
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
    if room.game_type == "harmonies":
        payload["game_config"].pop("seed", None)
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


async def _emit_room_list_update() -> None:
    await sio.emit("room:list_update", {"rooms": _room_list_payload()})


async def _emit_game_state(room: Room, events: Optional[List[Dict]] = None) -> None:
    if not room.game_state:
        return
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        return
    _schedule_six_nimmt_timeout(room)
    _schedule_find_diff_timeout(room)
    _schedule_fake_artist_timeout(room)
    _schedule_word_decode_timeout(room)
    _schedule_mind_the_lines_timeout(room)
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
            "events": (
                filter_ark_nova_events(events or [], player.player_id)
                if room.game_type == "ark_nova" else
                [event for event in (events or []) if event.get("type") != "bot:action"]
                if room.game_type in ("deception", "werewolf") else events or []
            ),
            "bot_status": bot_status,
        }
        await sio.emit("game:state", payload, to=player.socket_id)


def _bot_status_payload(room: Room) -> Dict:
    # A named bot thinking during secret crime selection would reveal the murderer.
    if room.game_type in ("deception", "werewolf"):
        return {"running": False, "player_id": None, "started_at_ms": None}
    bot_status = {
        "running": bool(room.bot_running and room.bot_player_id),
        "player_id": room.bot_player_id,
        "started_at_ms": room.bot_started_at_ms,
    }
    if room.game_type == "guandan" and room.game_state:
        config = room.game_state.get("config", {}) if isinstance(room.game_state, dict) else {}
        try:
            think_budget_ms = int(config.get("bot_think_time_ms", 6000))
        except (TypeError, ValueError):
            think_budget_ms = 6000
        think_budget_ms = max(40, think_budget_ms)
        try:
            overrun_ratio = float(config.get("bot_think_overrun_ratio", 0.0))
        except (TypeError, ValueError):
            overrun_ratio = 0.0
        overrun_ratio = max(0.0, min(1.0, overrun_ratio))
        bot_status["think_budget_ms"] = think_budget_ms
        bot_status["think_hard_budget_ms"] = round(think_budget_ms * (1.0 + overrun_ratio), 3)
    if bot_status["running"]:
        bot_status["progress"] = max(0.0, min(0.99, float(room.bot_progress or 0.0)))
        bot_status["stage"] = room.bot_stage
        bot_status["detail"] = room.bot_detail
    return bot_status


def _public_bot_action(game_type: str, action: Dict) -> Dict:
    if game_type == "duanzhang_quyi":
        # A bot proposal or guess names a table word and would expose the secret word.
        return {"type": action.get("type")}
    if game_type == "bluff_in_zoo":
        # Bot actions name hand cards and the card drawn from the deck; other
        # players must only learn which kind of action happened.
        return {"type": action.get("type")}
    if game_type in ("sea_salt_paper", "coup", "faraway", "kingdomino", "castle_combo", "cv_life", "turn_the_tide", "isle_of_cats", "dead_mans_draw", "cat_palette", "camel_up", "evergreen", "new_york_zoo"):
        return {"type": action.get("type")}
    if game_type == "cat_sunday":
        # The roll and the naughty die stay hidden until they are revealed, so a
        # bot's broadcast only names the action type.
        return {"type": action.get("type")}
    if game_type == "war_chest":
        # Coin ids carry the coin type, which would expose face-down plays.
        return {"type": action.get("type")}
    if game_type == "town77":
        return {"type": action.get("type")}
    if game_type == "bag_of_chips":
        return {"type": action.get("type")}
    if game_type == "bohnanza":
        return {"type": action.get("type")}
    if game_type == "modern_art":
        return {"type": action.get("type")}
    if game_type == "cockroach_poker":
        return {"type": action.get("type")}
    if game_type == "hanamikoji":
        # Card ids in a bot action would expose its hand, secret and trade-off cards.
        return {"type": action.get("type")}
    if game_type == "catan":
        # A bot's discard, free picks and trade answers would expose its hand.
        return {"type": action.get("type")}
    if game_type == "criminal_dance":
        return {"type": action.get("type")}
    if game_type == "compress":
        return {"type": action.get("type")}
    if game_type in ("colt_express", "dnd_starter_set", "moshimo_yusha", "the_mind", "werewolf"):
        return {"type": action.get("type")}
    if game_type in ("semantic_guess", "word_sync", "dare_words"):
        return {"type": action.get("type")}
    if game_type == "night_of_the_ninja":
        return {"type": action.get("type")}
    if game_type == "natsumemo":
        return {"type": action.get("type")}
    if game_type == "exploding_kittens":
        return {"type": action.get("type")}
    if game_type == "muffin_time":
        # Card ids, trap slots and private picks in a bot action would expose its hand.
        return {"type": action.get("type")}
    if game_type == "entropy_cats":
        # Card ids in a bot action would expose the bot's private goal hand.
        return {"type": action.get("type")}
    if game_type == "gambler_gamble":
        # A bot's face-down luck card and hand must never be echoed.
        return {"type": action.get("type")}
    if game_type == "mall_of_horror":
        return {"type": action.get("type")}
    if game_type in ("gloomhaven", "the_crew", "incan_gold"):
        return {"type": action.get("type")}
    if game_type in ("startups", "sagrada", "dice_throne", "six_nimmt"):
        return {"type": action.get("type")}
    if game_type in ("rebel_princess", "skull_king"):
        return {"type": action.get("type")}
    if game_type == "skull":
        # Card choices and reveal targets are private bot decisions.  The
        # state update already gives each recipient the appropriate filtered
        # view, so the activity event only needs to identify the action kind.
        return {"type": action.get("type")}
    if game_type == "deception":
        return {"type": action.get("type")}
    if game_type == "mind_the_lines":
        return {"type": action.get("type")}
    if game_type == "power_grid":
        return {"type": action.get("type")}
    if game_type == "ticket_to_ride":
        # Destination tickets are secret, so a bot's picks must never be echoed.
        return {"type": action.get("type")}
    if game_type == "las_vegas" and action.get("type") == "royale_choose":
        return {"type": "royale_choose"}
    if game_type == "cheaty_mages":
        return {"type": action.get("type")}
    if game_type == "for_sale" and action.get("type") == "sell":
        return {"type": "sell"}
    if game_type == "felix" and action.get("type") == "choose_card":
        return {"type": "choose_card"}
    if game_type == "cat_in_box" and action.get("type") == "discard":
        return {"type": "discard"}
    if game_type == "red_doors":
        return {"type": "resolve"}
    if game_type in ("subtext", "bomb_busters", "kronologic", "nine_upper", "wriggle_roulette", "take_time", "eternal_decks", "ponzi_scheme", "ark_nova", "cryptid", "spirit_island", "boomerang_australia", "grand_austria_hotel", "dune_imperium", "challengers", "orloj", "a_feast_for_odin"):
        return {"type": action.get("type")}
    if game_type == "catan_starfarers" and action.get("type") in {
        "discard_resources",
        "choose_encounter",
    }:
        return {"type": action.get("type")}
    return action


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


def _schedule_halli_flip_reveal(room: Room) -> None:
    if room.game_type != "halli_galli" or room.status != "in_game" or not room.game_state:
        return
    pending = room.game_state.get("pending_flip")
    if not pending:
        return
    reveal_at_ms = pending.get("reveal_at_ms")
    if reveal_at_ms is None:
        return
    try:
        reveal_at_ms = int(reveal_at_ms)
    except (TypeError, ValueError):
        return
    delay_s = max(0.0, (reveal_at_ms - int(time.time() * 1000)) / 1000.0)

    async def _reveal(expected_reveal_at: int) -> None:
        await asyncio.sleep(delay_s)
        if room.game_type != "halli_galli" or room.status != "in_game" or not room.game_state:
            return
        state = room.game_state
        pending_now = state.get("pending_flip")
        if not pending_now or pending_now.get("reveal_at_ms") != expected_reveal_at:
            return
        from game.halli_galli import HalliGalliGame

        changed = HalliGalliGame.resolve_pending_flip(state, int(time.time() * 1000))
        if not changed:
            return
        room.state_version += 1
        if state.get("game_over"):
            room.status = "game_over"
            await _emit_room_state(room)
            await _emit_room_list_update()
        _save_room_state(room)
        await _emit_game_state(room)
        _schedule_halli_flip_wait(room)
        await _maybe_run_bots(room)

    asyncio.create_task(_reveal(reveal_at_ms))


def _schedule_halli_flip_wait(room: Room) -> None:
    if room.game_type != "halli_galli" or room.status != "in_game" or not room.game_state:
        room.halli_flip_wait_at_ms = None
        return
    ready_at_ms = room.game_state.get("flip_ready_at_ms")
    try:
        ready_at_ms = int(ready_at_ms)
    except (TypeError, ValueError):
        room.halli_flip_wait_at_ms = None
        return
    if ready_at_ms <= 0:
        room.halli_flip_wait_at_ms = None
        return
    now_ms = int(time.time() * 1000)
    delay_s = (ready_at_ms - now_ms) / 1000.0
    if delay_s <= 0:
        room.halli_flip_wait_at_ms = None
        return
    if room.halli_flip_wait_at_ms == ready_at_ms:
        return
    room.halli_flip_wait_at_ms = ready_at_ms

    async def _notify(expected_ready_at: int) -> None:
        await asyncio.sleep(delay_s)
        if room.game_type != "halli_galli" or room.status != "in_game" or not room.game_state:
            return
        state = room.game_state
        current_ready = state.get("flip_ready_at_ms")
        try:
            current_ready = int(current_ready)
        except (TypeError, ValueError):
            return
        if current_ready != expected_ready_at:
            return
        if int(time.time() * 1000) < expected_ready_at:
            return
        room.halli_flip_wait_at_ms = None
        await _emit_game_state(room)
        await _maybe_run_bots(room)

    asyncio.create_task(_notify(ready_at_ms))


def _schedule_six_nimmt_timeout(room: Room) -> None:
    if room.game_type != "six_nimmt" or room.status != "in_game" or not room.game_state:
        room.six_nimmt_timeout_at_ms = None
        return
    state = room.game_state
    pending = state.get("pending_timeout")
    if not isinstance(pending, dict):
        room.six_nimmt_timeout_at_ms = None
        return
    try:
        at_ms = int(pending.get("at_ms", 0))
    except (TypeError, ValueError):
        room.six_nimmt_timeout_at_ms = None
        return
    if at_ms <= 0:
        room.six_nimmt_timeout_at_ms = None
        return
    if room.six_nimmt_timeout_at_ms == at_ms:
        return
    room.six_nimmt_timeout_at_ms = at_ms
    delay_s = max(0.0, (at_ms - int(time.time() * 1000)) / 1000.0)

    async def _resolve(expected_at: int) -> None:
        await asyncio.sleep(delay_s)
        if room.game_type != "six_nimmt" or room.status != "in_game" or not room.game_state:
            return
        state_now = room.game_state
        pending_now = state_now.get("pending_timeout")
        if not isinstance(pending_now, dict):
            return
        try:
            current_at = int(pending_now.get("at_ms", 0))
        except (TypeError, ValueError):
            return
        if current_at != expected_at:
            return
        from game.six_nimmt import SixNimmtGame

        events = SixNimmtGame.resolve_timeout(state_now, int(time.time() * 1000))
        if not events:
            return
        room.state_version += 1
        if state_now.get("game_over"):
            if room.status != "game_over":
                room.status = "game_over"
                await _emit_room_state(room)
                await _emit_room_list_update()
        elif room.status == "game_over":
            room.status = "in_game"
            await _emit_room_state(room)
            await _emit_room_list_update()
        _save_room_state(room)
        await _emit_game_state(room, events)
        await _maybe_run_bots(room)

    asyncio.create_task(_resolve(at_ms))


def _schedule_find_diff_timeout(room: Room) -> None:
    if room.game_type != "find_diff" or room.status != "in_game" or not room.game_state:
        room.find_diff_timeout_at_ms = None
        return
    state = room.game_state
    pending = state.get("pending_timeout")
    if not isinstance(pending, dict):
        room.find_diff_timeout_at_ms = None
        return
    try:
        at_ms = int(pending.get("at_ms", 0))
    except (TypeError, ValueError):
        room.find_diff_timeout_at_ms = None
        return
    if at_ms <= 0:
        room.find_diff_timeout_at_ms = None
        return
    if room.find_diff_timeout_at_ms == at_ms:
        return
    room.find_diff_timeout_at_ms = at_ms
    delay_s = max(0.0, (at_ms - int(time.time() * 1000)) / 1000.0)

    async def _resolve(expected_at: int) -> None:
        await asyncio.sleep(delay_s)
        if room.game_type != "find_diff" or room.status != "in_game" or not room.game_state:
            return
        state_now = room.game_state
        pending_now = state_now.get("pending_timeout")
        if not isinstance(pending_now, dict):
            return
        try:
            current_at = int(pending_now.get("at_ms", 0))
        except (TypeError, ValueError):
            return
        if current_at != expected_at:
            return
        from game.find_diff import FindDiffGame

        events = FindDiffGame.resolve_timeout(state_now, int(time.time() * 1000))
        if not events:
            return
        room.state_version += 1
        if state_now.get("game_over"):
            if room.status != "game_over":
                room.status = "game_over"
                await _emit_room_state(room)
                await _emit_room_list_update()
        elif room.status == "game_over":
            room.status = "in_game"
            await _emit_room_state(room)
            await _emit_room_list_update()
        _save_room_state(room)
        await _emit_game_state(room, events)
        await _maybe_run_bots(room)

    asyncio.create_task(_resolve(at_ms))


def _schedule_fake_artist_timeout(room: Room) -> None:
    if room.game_type != "fake_artist" or room.status != "in_game" or not room.game_state:
        room.fake_artist_timeout_at_ms = None
        return
    state = room.game_state
    pending = state.get("pending_timeout")
    if not isinstance(pending, dict):
        room.fake_artist_timeout_at_ms = None
        return
    try:
        at_ms = int(pending.get("at_ms", 0))
    except (TypeError, ValueError):
        room.fake_artist_timeout_at_ms = None
        return
    if at_ms <= 0:
        room.fake_artist_timeout_at_ms = None
        return
    if room.fake_artist_timeout_at_ms == at_ms:
        return
    room.fake_artist_timeout_at_ms = at_ms
    delay_s = max(0.0, (at_ms - int(time.time() * 1000)) / 1000.0)

    async def _resolve(expected_at: int) -> None:
        await asyncio.sleep(delay_s)
        if room.game_type != "fake_artist" or room.status != "in_game" or not room.game_state:
            return
        state_now = room.game_state
        pending_now = state_now.get("pending_timeout")
        if not isinstance(pending_now, dict):
            return
        try:
            current_at = int(pending_now.get("at_ms", 0))
        except (TypeError, ValueError):
            return
        if current_at != expected_at:
            return
        from game.fake_artist import FakeArtistGame

        events = FakeArtistGame.resolve_timeout(state_now, int(time.time() * 1000))
        if not events:
            return
        room.state_version += 1
        if state_now.get("game_over"):
            if room.status != "game_over":
                room.status = "game_over"
                await _emit_room_state(room)
                await _emit_room_list_update()
        elif room.status == "game_over":
            room.status = "in_game"
            await _emit_room_state(room)
            await _emit_room_list_update()
        _save_room_state(room)
        await _emit_game_state(room, events)
        await _maybe_run_bots(room)

    asyncio.create_task(_resolve(at_ms))


def _schedule_word_decode_timeout(room: Room) -> None:
    if room.game_type != "word_decode" or room.status != "in_game" or not room.game_state:
        room.word_decode_timeout_at_ms = None
        return
    state = room.game_state
    pending = state.get("pending_timeout")
    if not isinstance(pending, dict):
        room.word_decode_timeout_at_ms = None
        return
    if pending.get("type") != "guess":
        room.word_decode_timeout_at_ms = None
        return
    try:
        at_ms = int(pending.get("at_ms", 0))
    except (TypeError, ValueError):
        room.word_decode_timeout_at_ms = None
        return
    if at_ms <= 0:
        room.word_decode_timeout_at_ms = None
        return
    if room.word_decode_timeout_at_ms == at_ms:
        return
    room.word_decode_timeout_at_ms = at_ms
    delay_s = max(0.0, (at_ms - int(time.time() * 1000)) / 1000.0)

    async def _resolve(expected_at: int) -> None:
        await asyncio.sleep(delay_s)
        if room.game_type != "word_decode" or room.status != "in_game" or not room.game_state:
            return
        state_now = room.game_state
        pending_now = state_now.get("pending_timeout")
        if not isinstance(pending_now, dict):
            return
        if pending_now.get("type") != "guess":
            return
        try:
            current_at = int(pending_now.get("at_ms", 0))
        except (TypeError, ValueError):
            return
        if current_at != expected_at:
            return

        from game.word_decode import WordDecodeGame

        events = WordDecodeGame.resolve_guess_timeout(state_now, int(time.time() * 1000))
        if not events:
            return
        room.state_version += 1
        if state_now.get("game_over"):
            if room.status != "game_over":
                room.status = "game_over"
                await _emit_room_state(room)
                await _emit_room_list_update()
        elif room.status == "game_over":
            room.status = "in_game"
            await _emit_room_state(room)
            await _emit_room_list_update()
        _save_room_state(room)
        await _emit_game_state(room, events)
        await _maybe_run_bots(room)

    asyncio.create_task(_resolve(at_ms))


def _schedule_mind_the_lines_timeout(room: Room) -> None:
    """Lock saved drawings at the deadline even when players disconnect."""
    state = room.game_state or {}
    deadline = state.get("deadline_ms")
    if (room.game_type != "mind_the_lines" or room.status != "in_game"
            or state.get("phase") != "drawing" or not isinstance(deadline, int)):
        room.mind_the_lines_timeout_key = None
        return
    key = (state.get("round_token"), deadline)
    if room.mind_the_lines_timeout_key == key:
        return
    room.mind_the_lines_timeout_key = key

    async def resolve() -> None:
        while deadline > int(time.time() * 1000):
            await asyncio.sleep(max(.001, (deadline - int(time.time() * 1000)) / 1000))
        if (ROOMS.get(room.room_id) is not room or room.status != "in_game"
                or room.mind_the_lines_timeout_key != key):
            return
        current = room.game_state or {}
        if (current.get("phase") != "drawing"
                or (current.get("round_token"), current.get("deadline_ms")) != key):
            return
        from game.mind_the_lines import MindTheLinesGame

        events = MindTheLinesGame.resolve_timeout(current, int(time.time() * 1000))
        if not events:
            return
        room.mind_the_lines_timeout_key = None
        room.state_version += 1
        _save_room_state(room)
        await _emit_game_state(room, events)
        await _maybe_run_bots(room)

    asyncio.create_task(resolve())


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
            ROOMS.pop(room.room_id, None)
    if not preserve_seat and room.game_type in ("the_crew", "bomb_busters") and room.host_player_id == player.player_id:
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
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        return
    game_module = game_def.module
    room.bot_running = True

    async def _runner():
        try:
            loop = asyncio.get_running_loop()
            while room.status == "in_game":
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
                    room.bot_player_id = None if room.game_type == "the_mind" else candidate.player_id
                    room.bot_started_at_ms = int(time.time() * 1000)
                    room.bot_progress = 0.02
                    room.bot_stage = "starting"
                    room.bot_detail = "Preparing bot search"
                    if room.game_type != "the_mind":
                        await _emit_bot_progress(room)

                    def progress_callback(stage: str, progress: float, detail: Optional[str] = None) -> None:
                        room.bot_progress = max(0.0, min(0.99, float(progress or 0.0)))
                        room.bot_stage = stage or "thinking"
                        room.bot_detail = detail or None
                        loop.call_soon_threadsafe(_schedule_bot_progress_emit, room, loop, False)

                    candidate_state_version = room.state_version
                    try:
                        if room.game_type == "guandan":
                            action = await _run_bot_search(
                                game_module.bot_move,
                                state,
                                candidate.player_id,
                                progress_callback=progress_callback,
                            )
                        else:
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
                    if (room.game_type == "the_mind" and state.get("phase") == "playing"
                            and any(p.is_bot and state["players"][p.player_id]["hand"] for p in room.players)):
                        await asyncio.sleep(0.1)
                        continue
                    break
                room.bot_player_id = None
                room.bot_started_at_ms = None
                room.bot_progress = 0.0
                room.bot_stage = None
                room.bot_detail = None
                action_payload = bot_action
                delay_ms = 500 if room.game_type == "colt_express" else 0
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
                # Other artists save drafts continuously. Their updates do not
                # invalidate this bot's independent drawing in the same round;
                # the game still validates its own sequence, phase and deadline.
                independent_drawing = (
                    room.game_type == "mind_the_lines"
                    and action_payload.get("type") == "submit_drawing"
                    and state.get("phase") == "drawing"
                    and action_payload.get("round_token") == state.get("round_token")
                )
                if room.state_version != bot_action_state_version and not independent_drawing:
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
                        # Ark Nova keeps owner details until its per-recipient
                        # event filter runs in _emit_game_state.
                        "action": (
                            action_payload if room.game_type == "ark_nova"
                            else _public_bot_action(room.game_type, action_payload)
                        ),
                    },
                }
                events = [bot_event] + events
                room.state_version += 1
                if state.get("game_over"):
                    notify_confirmed_end = room.game_type in ("sea_salt_paper", "coup", "faraway", "kingdomino", "castle_combo", "flower_fields", "harmonies", "cockroach_poker", "bohnanza", "bag_of_chips", "codenames", "town77", "turn_the_tide", "isle_of_cats", "draw_guess", "dead_mans_draw", "hanamikoji", "azul_sintra", "azul_summer_pavilion", "forest_shuffle", "catan", "top_ten", "cat_palette", "camel_up", "evergreen", "war_chest", "cascadia", "bluff_in_zoo", "new_york_zoo", "seti", "onitama", "r_eco", "duanzhang_quyi", "cat_sunday", "muffin_time", "pergola") and room.status != "game_over"
                    room.status = "game_over"
                    if notify_confirmed_end:
                        await _emit_room_state(room)
                        await _emit_room_list_update()
                _schedule_halli_flip_reveal(room)
                _schedule_halli_flip_wait(room)
                _save_room_state(room)
                await _emit_game_state(room, events)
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
    game_type = (data or {}).get("game_type", "cabo")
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
        host_player_id=player_id if game_def.game_id in ("the_crew", "bomb_busters") else None,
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
    room = _get_room(room_id)
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "modern_art")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "bohnanza")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "werewolf")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "colt_express")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "dnd_starter_set")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "moshimo_yusha")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "the_mind")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "night_of_the_ninja")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "mall_of_horror")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "exploding_kittens")
    if not room:
        room = _restore_deception_for_reconnect(room_id, player_id, reconnect_token)
    if not room:
        room = _restore_skull_king_for_reconnect(room_id, player_id, reconnect_token)
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "startups")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "sagrada")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "dice_throne")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "natsumemo")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "maskmen")
    if room is None:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "gloomhaven")
    if room is None:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "the_crew")
    if room is None:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "bomb_busters")
    if room is None:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "semantic_guess")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "word_sync")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "for_northwood")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "harmonies")
    for game_id in ("sea_salt_paper", "coup", "faraway", "kingdomino", "flower_fields"):
        if not room:
            room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, game_id)
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "town77")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "bag_of_chips")
    if not room:
        room = _restore_private_card_game_for_reconnect(room_id, player_id, reconnect_token, "codenames")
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
    if room.game_type == "harmonies":
        await _maybe_run_bots(room)
    if room.game_type in ("sea_salt_paper", "coup", "faraway", "kingdomino", "flower_fields", "town77", "bag_of_chips", "codenames", "colt_express", "dnd_starter_set", "moshimo_yusha", "mall_of_horror", "deception", "skull_king", "startups", "sagrada", "dice_throne", "natsumemo", "maskmen", "the_crew", "gloomhaven", "semantic_guess", "word_sync", "dare_words", "dead_mans_draw"):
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
    if room.game_type in ("subtext", "abraca_what") and room.status == "game_over":
        await on_game_action(sid, {"action": {"type": "play_again"}})
        return
    if room.game_type == "the_crew":
        if session.get("player_id") != _room_host_player_id(room):
            await _send_error(sid, "Only the host can choose and start a mission.")
            return
        if room.status != "lobby":
            await _send_error(sid, "Use Restart to choose another mission.")
            return
        if (data or {}).get("room_id", room.room_id) != room.room_id:
            await _send_error(sid, "Room changed. Choose the mission again.")
            return
    if len(room.players) < game_def.min_players:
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
    raw_config = (data or {}).get("config")
    submitted_config = raw_config if isinstance(raw_config, dict) else {}
    config = dict(room.game_config)
    config.update(submitted_config)
    if room.game_type == "the_crew":
        config["edition"] = room.game_config.get("edition", 1)
    if room.status == "game_over" and not submitted_config and isinstance(room.game_state, dict):
        previous_config = room.game_state.get("config")
        if isinstance(previous_config, dict):
            config = dict(previous_config)
    if room.game_type == "forest_shuffle" and "language" in room.game_config:
        config["language"] = room.game_config["language"]
    if room.game_type == "catan_starfarers":
        for key in ("setup_mode", "language"):
            if key in room.game_config:
                config[key] = room.game_config[key]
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
    room.state_version = room.state_version + 1 if room.game_type == "the_crew" else 1
    if room.game_type in ("the_crew", "blokus", "word_sync", "dare_words", "ticket_to_ride", "cat_sunday"):
        room.game_config = dict(room.game_state["config"])
    if room.game_type == "draw_guess":
        room.game_config.update({
            key: room.game_state["config"][key]
            for key in ("language", "guess_method", "show_answer_length")
        })
    _save_room_state(room)
    await _emit_room_state(room)
    await _emit_game_state(room, [])
    await _emit_room_list_update()
    await _maybe_run_bots(room)


@sio.on("bomb_busters:select_mission")
async def on_bomb_busters_select_mission(sid, data):
    session = SESSIONS.get(sid)
    room = _get_room(session.get("room_id")) if session else None
    try:
        if not room or room.game_type != "bomb_busters":
            raise ValueError("Bomb Busters room not found.")
        if session.get("player_id") != _room_host_player_id(room):
            raise ValueError("Only the host can choose and start a mission.")
        if room.status not in ("lobby", "in_game", "game_over") or room.game_initializing:
            raise ValueError("The room is not ready to choose a mission.")
        if not isinstance(data, dict) or data.get("room_id") != room.room_id or data.get("status") != room.status:
            raise ValueError("Room changed. Choose the mission again.")
        if room.status != "lobby" and (type(data.get("state_version")) is not int or data["state_version"] != room.state_version):
            raise ValueError("Game changed. Choose the mission again.")
        if not 2 <= len(room.players) <= 5:
            raise ValueError("Bomb Busters requires 2 to 5 players.")
        if room.status == "lobby" and not all(player.ready or player.is_bot for player in room.players):
            raise ValueError("All players must be ready before starting.")
        config = {"mission_id": data.get("mission_id")}
        definition = _get_game_definition("bomb_busters")
        error = _validate_schema_payload(config, definition.config_schema, "config")
        if error:
            raise ValueError(error)
        players = [{"player_id": player.player_id, "name": player.name, "seat": player.seat, "is_bot": player.is_bot}
                   for player in room.players]
        fresh_state = definition.module.init_game(config, players)
    except (ValueError, TypeError) as error:
        await _send_error(sid, str(error))
        return {"ok": False, "message": str(error)}
    room.game_state = fresh_state
    room.game_config = dict(fresh_state["config"])
    room.status = "in_game"
    room.state_version += 1
    _save_room_state(room)
    await _emit_room_state(room)
    await _emit_game_state(room, [])
    await _emit_room_list_update()
    await _maybe_run_bots(room)
    return {"ok": True}


@sio.on("the_crew:restart")
async def on_the_crew_restart(sid, data):
    session = SESSIONS.get(sid)
    room = _get_room(session.get("room_id")) if session else None
    if not room or room.game_type != "the_crew":
        await _send_error(sid, "The Crew room not found.")
        return
    if session.get("player_id") != _room_host_player_id(room):
        await _send_error(sid, "Only the host can restart and choose a mission.")
        return
    if room.status not in ("in_game", "game_over") or not room.game_state:
        await _send_error(sid, "Game not active.")
        return
    if (not isinstance(data, dict) or data.get("room_id") != room.room_id
            or data.get("game_token") != room.game_state.get("game_token")):
        await _send_error(sid, "Game changed. Choose the mission again.")
        return
    selected = data.get("config")
    if not isinstance(selected, dict) or "mission" not in selected:
        await _send_error(sid, "Choose a mission before restarting.")
        return
    config = {**room.game_state["config"], **selected}
    config["edition"] = room.game_state["config"]["edition"]
    config.pop("seed", None)
    definition = _get_game_definition("the_crew")
    players = [{"player_id": p.player_id, "name": p.name, "seat": p.seat, "is_bot": p.is_bot}
               for p in room.players]
    try:
        fresh_state = definition.module.init_game(config, players)
    except (ValueError, TypeError) as exc:
        await _send_error(sid, str(exc))
        return
    # Replacement is atomic and invalidates delayed actions/bot results from the
    # previous game. Keep versions increasing so cold reconnect uses this save.
    room.game_state = fresh_state
    room.game_config = dict(fresh_state["config"])
    room.status = "in_game"
    room.state_version += 1
    _save_room_state(room)
    await _emit_room_state(room)
    await _emit_game_state(room, [])
    await _emit_room_list_update()
    await _maybe_run_bots(room)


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
    if room.game_type == "the_crew":
        await on_the_crew_restart(sid, data)
        return
    if room.status not in ("in_game", "game_over") or not room.game_state:
        await _send_error(sid, "game not active")
        return
    if room.game_type in ("sea_salt_paper", "coup", "faraway", "kingdomino", "castle_combo", "flower_fields", "harmonies", "turn_the_tide", "draw_guess", "dead_mans_draw", "cat_palette", "camel_up", "evergreen", "cascadia", "new_york_zoo", "onitama", "r_eco", "duanzhang_quyi", "cat_sunday", "muffin_time", "pergola") and not room.game_state.get("game_over"):
        await _send_error(sid, "All players must confirm the final results before reopening.")
        return
    game_def = _get_game_definition(room.game_type)
    if not game_def:
        await _send_error(sid, "room game not found")
        return
    raw_config = room.game_state.get("config") if isinstance(room.game_state, dict) else None
    config = dict(raw_config) if isinstance(raw_config, dict) else {}
    if room.game_type == "turing_machine" and config.get("scenario_source") == "random":
        config["seed"] = ""
    if room.game_type == "cat_sunday":
        # Play Again must roll fresh signboards and dice instead of replaying the seed.
        config.pop("seed", None)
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
    )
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
    await _maybe_run_bots(new_room)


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
    if isinstance(source_room_id, str) and _has_unfinished_private_save(source_room_id, "harmonies"):
        await sio.emit("room:load_result", {"ok": False, "message": "This Harmonies game is still active. Reconnect to the existing room."}, to=sid)
        return
    if isinstance(source_room_id, str) and (
        _has_live_boomerang_save(source_room_id)
        or any(_has_unfinished_private_save(source_room_id, game_id) for game_id in ("sea_salt_paper", "coup", "faraway", "kingdomino", "flower_fields"))
        or _has_unfinished_private_save(source_room_id, "town77")
        or _has_unfinished_private_save(source_room_id, "codenames")
        or _has_unfinished_private_save(source_room_id, "bag_of_chips")
        or _has_unfinished_private_save(source_room_id, "werewolf")
        or _has_unfinished_private_save(source_room_id, "for_northwood")
        or _has_unfinished_private_save(source_room_id, "colt_express")
        or _has_unfinished_private_save(source_room_id, "dnd_starter_set")
        or _has_unfinished_private_save(source_room_id, "moshimo_yusha")
        or _has_unfinished_private_save(source_room_id, "the_mind")
        or _has_unfinished_private_save(source_room_id, "night_of_the_ninja")
        or _has_unfinished_private_save(source_room_id, "mall_of_horror")
        or _has_unfinished_private_save(source_room_id, "gloomhaven")
        or _has_unfinished_private_save(source_room_id, "exploding_kittens")
        or _has_unfinished_private_save(source_room_id, "the_crew")
        or _has_unfinished_private_save(source_room_id, "maskmen")
        or _has_unfinished_private_save(source_room_id, "startups")
        or _has_unfinished_private_save(source_room_id, "sagrada")
        or _has_unfinished_private_save(source_room_id, "dice_throne")
        or _has_unfinished_private_save(source_room_id, "semantic_guess")
        or _has_unfinished_private_save(source_room_id, "word_sync")
        or _has_unfinished_private_save(source_room_id, "natsumemo")
        or _has_unfinished_skull_king_save(source_room_id)
        or _has_unfinished_deception_save(source_room_id)
        or _has_live_private_save(source_room_id, "challengers")
        or _has_live_private_save(source_room_id, "love_letter")
        or _has_live_private_save(source_room_id, "for_sale")
        or _has_unfinished_private_save(source_room_id, "modern_art")
        or _has_unfinished_private_save(source_room_id, "bohnanza")
        or _has_live_private_save(source_room_id, "cheaty_mages")
        or _has_live_private_save(source_room_id, "power_grid")
        or _has_live_private_save(source_room_id, "mind_the_lines")
        or _has_live_private_save(source_room_id, "las_vegas")
    ):
        await sio.emit("room:load_result", {"ok": False, "message": "This game is still active. Reconnect to the existing room."}, to=sid)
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
    if game_type in ("boomerang_australia", "challengers", "dnd_starter_set", "colt_express", "werewolf", "codenames"):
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
    # Resuming an old Challengers bot effect can also settle the final match.
    if game_type == "challengers" and game_state.get("game_over"):
        status = "game_over"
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
    )
    ROOMS[room_id] = room
    _schedule_mind_the_lines_timeout(room)
    await sio.emit(
        "room:load_result",
        {
            "ok": True,
            "room_id": room_id,
            "source_room_id": room.source_room_id,
        },
        to=sid,
    )
    await _emit_room_list_update()
    await _maybe_run_bots(room)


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
    ROOMS.pop(room_id, None)
    await sio.emit("room:delete_result", {"room_id": room_id, "ok": True}, to=sid)
    await _emit_room_list_update()


@sio.on("room:cleanup_empty")
async def on_room_cleanup_empty(sid, data=None):
    room_ids = sorted(room.room_id for room in ROOMS.values() if not _room_blocking_players(room))
    for room_id in room_ids:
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
    if room.game_type == "splendor":
        player = _find_player(room, player_id)
        payload = {
            "player_id": player_id,
            "name": player.name if player else None,
            "action": action,
        }
        events = [{"type": "player:action", "payload": payload}] + (events or [])
    room.state_version += 1
    if room.game_state.get("game_over"):
        if room.status != "game_over":
            room.status = "game_over"
            await _emit_room_state(room)
            await _emit_room_list_update()
    elif room.status == "game_over":
        room.status = "in_game"
        await _emit_room_state(room)
        await _emit_room_list_update()
    _schedule_halli_flip_reveal(room)
    _schedule_halli_flip_wait(room)
    _save_room_state(room)
    await _emit_game_state(room, events)
    await _maybe_run_bots(room)
