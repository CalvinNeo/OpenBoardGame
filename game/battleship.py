"""Battleship (海战棋): hide a fleet, then take turns firing one shot.

Design notes: designs/task263.md. Fleet data lives in
game/assets/battleship/fleet.json.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from game.server_hooks import GameServerHooks

_DATA = json.loads((Path(__file__).parent / "assets" / "battleship" / "fleet.json").read_text(encoding="utf-8"))
BOARD_SIZE = int(_DATA["board_size"])
COLUMNS = str(_DATA["columns"])
FLEET: List[Dict] = [dict(item) for item in _DATA["fleet"]]
FLEET_BY_ID: Dict[str, Dict] = {item["id"]: item for item in FLEET}
SHIP_IDS: List[str] = [item["id"] for item in FLEET]
SHIP_SIZE: Dict[str, int] = {item["id"]: int(item["size"]) for item in FLEET}
TOTAL_SHIPS = len(SHIP_IDS)
DIFFICULTIES = ("easy", "normal", "hard")
ORIENTATIONS = ("h", "v")
NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1))
EASY_HIT_CHANCE = 0.45
# (hit bonus, damp placements that ignore open hits, checkerboard tie-break)
DIFFICULTY_SEARCH = {
    "normal": (3.0, True, False),
    "hard": (8.0, True, True),
}

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "ai_difficulty": {"type": "string", "enum": list(DIFFICULTIES), "default": "normal"},
    },
    "additionalProperties": False,
}
_COORD = {"type": "integer", "minimum": 0, "maximum": BOARD_SIZE - 1}
ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "properties": {
                "type": {"const": "place"},
                "ship": {"enum": SHIP_IDS},
                "x": _COORD,
                "y": _COORD,
                "orientation": {"enum": list(ORIENTATIONS)},
            },
            "required": ["type", "ship", "x", "y", "orientation"],
            "additionalProperties": False,
        },
        {"properties": {"type": {"const": "auto_place"}}, "required": ["type"], "additionalProperties": False},
        {"properties": {"type": {"const": "ready"}}, "required": ["type"], "additionalProperties": False},
        {
            "properties": {"type": {"const": "fire"}, "x": _COORD, "y": _COORD},
            "required": ["type", "x", "y"],
            "additionalProperties": False,
        },
        {"properties": {"type": {"const": "confirm_end"}}, "required": ["type"], "additionalProperties": False},
    ],
}


def cell_key(x: int, y: int) -> str:
    return f"{x},{y}"


def parse_key(key: str) -> Tuple[int, int]:
    x, y = key.split(",")
    return int(x), int(y)


def square_label(x: int, y: int) -> str:
    """Human label: columns A-J, rows 1-10."""
    return f"{COLUMNS[x]}{y + 1}"


def cells_for(size: int, x: int, y: int, orientation: str) -> List[Tuple[int, int]]:
    if orientation == "h":
        return [(x + index, y) for index in range(size)]
    return [(x, y + index) for index in range(size)]


def ship_cells(ship_id: str, x: int, y: int, orientation: str) -> List[Tuple[int, int]]:
    return cells_for(SHIP_SIZE[ship_id], x, y, orientation)


def _ship_map(ships: Dict[str, Dict]) -> Dict[str, str]:
    """Map every occupied cell key to its ship id."""
    mapping: Dict[str, str] = {}
    for ship_id, placed in ships.items():
        for cell in ship_cells(ship_id, placed["x"], placed["y"], placed["orientation"]):
            mapping[cell_key(*cell)] = ship_id
    return mapping


def _placed_cells(board: Dict, ship_id: str) -> List[Tuple[int, int]]:
    placed = board["ships"].get(ship_id)
    if not placed:
        return []
    return ship_cells(ship_id, placed["x"], placed["y"], placed["orientation"])


def _is_sunk(board: Dict, ship_id: str) -> bool:
    cells = _placed_cells(board, ship_id)
    if not cells:
        return False
    shots = board["shots"]
    return all(cell_key(*cell) in shots for cell in cells)


def _sunk_ids(board: Dict) -> List[str]:
    return [ship_id for ship_id in SHIP_IDS if _is_sunk(board, ship_id)]


def placement_error(ships: Dict[str, Dict], ship_id: str, x: int, y: int, orientation: str) -> Optional[str]:
    if ship_id not in SHIP_SIZE:
        return "unknown ship"
    if orientation not in ORIENTATIONS:
        return "invalid orientation"
    if type(x) is not int or type(y) is not int:
        return "invalid position"
    cells = ship_cells(ship_id, x, y, orientation)
    if not all(0 <= cx < BOARD_SIZE and 0 <= cy < BOARD_SIZE for cx, cy in cells):
        return "ship does not fit on the board"
    taken = _ship_map({sid: placed for sid, placed in ships.items() if sid != ship_id})
    if any(cell_key(*cell) in taken for cell in cells):
        return "ships cannot overlap"
    return None


def random_fleet() -> Dict[str, Dict]:
    for _attempt in range(50):
        ships: Dict[str, Dict] = {}
        complete = True
        for ship_id in SHIP_IDS:
            size = SHIP_SIZE[ship_id]
            for _try in range(200):
                orientation = random.choice(ORIENTATIONS)
                width = size if orientation == "h" else 1
                height = 1 if orientation == "h" else size
                x = random.randrange(BOARD_SIZE - width + 1)
                y = random.randrange(BOARD_SIZE - height + 1)
                if placement_error(ships, ship_id, x, y, orientation) is None:
                    ships[ship_id] = {"x": x, "y": y, "orientation": orientation}
                    break
            else:
                complete = False
                break
        if complete:
            return ships
    raise RuntimeError("could not place the fleet")


def _opponent(state: Dict, player_id: str) -> str:
    return next(pid for pid in state["order"] if pid != player_id)


def _fleet_complete(board: Dict) -> bool:
    return all(ship_id in board["ships"] for ship_id in SHIP_IDS)


def legal_actions(state: Dict, player_id: Optional[str] = None) -> List[Dict]:
    player_id = player_id or state["current_turn"]
    if player_id not in state["players"]:
        return []
    if state["game_over"]:
        return [] if player_id in state["confirmed"] else [{"type": "confirm_end"}]
    if state["phase"] == "setup":
        if state["players"][player_id]["ready"]:
            return []
        actions = [{"type": "auto_place"}]
        actions.extend({"type": "place", "ship": ship_id} for ship_id in SHIP_IDS)
        if _fleet_complete(state["boards"][player_id]):
            actions.append({"type": "ready"})
        return actions
    if state["phase"] == "battle" and player_id == state["current_turn"]:
        return [{"type": "fire"}]
    return []


def _knowledge(state: Dict, viewer_id: str) -> Dict:
    """What viewer_id may legitimately know about the enemy board."""
    board = state["boards"][_opponent(state, viewer_id)]
    shots = board["shots"]
    sunk_ids = _sunk_ids(board)
    sunk_cells = set()
    for ship_id in sunk_ids:
        for cell in _placed_cells(board, ship_id):
            sunk_cells.add(cell_key(*cell))
    return {
        "shots": set(shots),
        "misses": {key for key, result in shots.items() if result == "miss"},
        "sunk_cells": sunk_cells,
        "open_hits": {key for key, result in shots.items() if result == "hit" and key not in sunk_cells},
        "sunk_ids": sunk_ids,
        "remaining_sizes": [SHIP_SIZE[ship_id] for ship_id in SHIP_IDS if ship_id not in sunk_ids],
    }


def _density(knowledge: Dict, bonus: float, focus_hits: bool) -> Dict[str, float]:
    """Score every unfired square by the placements of remaining ships that cover it."""
    blocked = knowledge["misses"] | knowledge["sunk_cells"]
    fired = knowledge["shots"]
    open_hits = knowledge["open_hits"]
    damp = 0.2 if (focus_hits and open_hits) else 1.0
    scores: Dict[str, float] = {}
    for size in knowledge["remaining_sizes"]:
        for orientation in ORIENTATIONS:
            width = size if orientation == "h" else 1
            height = 1 if orientation == "h" else size
            for x in range(BOARD_SIZE - width + 1):
                for y in range(BOARD_SIZE - height + 1):
                    keys = [cell_key(*cell) for cell in cells_for(size, x, y, orientation)]
                    if any(key in blocked for key in keys):
                        continue
                    covered = sum(1 for key in keys if key in open_hits)
                    weight = 1.0 + bonus * covered if covered else damp
                    for key in keys:
                        if key not in fired:
                            scores[key] = scores.get(key, 0.0) + weight
    return scores


def _easy_fire(unfired: List[Tuple[int, int]], knowledge: Dict) -> Dict:
    open_hits = knowledge["open_hits"]
    if open_hits and random.random() < EASY_HIT_CHANCE:
        neighbours = []
        for key in sorted(open_hits):
            x, y = parse_key(key)
            for dx, dy in NEIGHBOURS:
                nx, ny = x + dx, y + dy
                if 0 <= nx < BOARD_SIZE and 0 <= ny < BOARD_SIZE and cell_key(nx, ny) not in knowledge["shots"]:
                    neighbours.append((nx, ny))
        if neighbours:
            x, y = random.choice(neighbours)
            return {"type": "fire", "x": x, "y": y}
    x, y = random.choice(unfired)
    return {"type": "fire", "x": x, "y": y}


def choose_fire(state: Dict, bot_id: str, difficulty: Optional[str] = None) -> Optional[Dict]:
    """Pick a shot from what bot_id knows about the enemy board."""
    if state.get("phase") != "battle" or state.get("current_turn") != bot_id:
        return None
    knowledge = _knowledge(state, bot_id)
    unfired = [(x, y) for y in range(BOARD_SIZE) for x in range(BOARD_SIZE)
               if cell_key(x, y) not in knowledge["shots"]]
    if not unfired:
        return None
    level = difficulty or state.get("config", {}).get("ai_difficulty", "normal")
    if level == "easy":
        return _easy_fire(unfired, knowledge)
    bonus, focus, parity = DIFFICULTY_SEARCH.get(level, DIFFICULTY_SEARCH["normal"])
    scores = _density(knowledge, bonus, focus)
    if not scores:
        x, y = random.choice(unfired)
        return {"type": "fire", "x": x, "y": y}
    remaining = knowledge["remaining_sizes"]
    if parity and remaining and min(remaining) % 2 == 0:
        for key in list(scores):
            x, y = parse_key(key)
            if (x + y) % 2 == 0:
                scores[key] *= 1.08
    best = max(scores.values())
    tops = [parse_key(key) for key, value in scores.items() if value >= best - 1e-9]
    x, y = random.choice(sorted(tops))
    return {"type": "fire", "x": x, "y": y}


def _reason(knowledge: Dict, x: int, y: int) -> str:
    open_hits = knowledge["open_hits"]
    if not open_hits:
        return "density"
    for dx, dy in ((1, 0), (0, 1)):
        run = 0
        for sign in (1, -1):
            step = 1
            while cell_key(x + dx * step * sign, y + dy * step * sign) in open_hits:
                run += 1
                step += 1
        if run >= 2:
            return "extend_line"
    for dx, dy in NEIGHBOURS:
        if cell_key(x + dx, y + dy) in open_hits:
            return "adjacent_hit"
    return "density"


def _analysis(state: Dict, viewer_id: str) -> Optional[Dict]:
    """Advisory data for the viewer's Hint. Uses only the viewer's own knowledge."""
    if state["phase"] == "setup":
        board = state["boards"][viewer_id]
        missing = [ship_id for ship_id in SHIP_IDS if ship_id not in board["ships"]]
        return {
            "mode": "setup",
            "missing": missing,
            "placed": len(board["ships"]),
            "complete": not missing,
            "ready": state["players"][viewer_id]["ready"],
        }
    if state["phase"] == "battle" and state["current_turn"] == viewer_id:
        knowledge = _knowledge(state, viewer_id)
        scores = _density(knowledge, DIFFICULTY_SEARCH["hard"][0], True)
        ranked = sorted(scores.items(), key=lambda item: (-item[1], item[0]))[:5]
        candidates = []
        for key, score in ranked:
            x, y = parse_key(key)
            candidates.append({
                "x": x, "y": y, "label": square_label(x, y),
                "score": round(score, 1), "reason": _reason(knowledge, x, y),
            })
        unfired = sum(1 for y in range(BOARD_SIZE) for x in range(BOARD_SIZE)
                      if cell_key(x, y) not in knowledge["shots"])
        return {
            "mode": "battle",
            "candidates": candidates,
            "open_hits": [square_label(*parse_key(key)) for key in sorted(knowledge["open_hits"])],
            "enemy_remaining": list(knowledge["remaining_sizes"]),
            "enemy_sunk": list(knowledge["sunk_ids"]),
            "unfired": unfired,
        }
    return None


def _own_view(board: Dict) -> Dict:
    ship_at = _ship_map(board["ships"])
    sunk = set(_sunk_ids(board))
    shots = board["shots"]
    cells = []
    for y in range(BOARD_SIZE):
        row = []
        for x in range(BOARD_SIZE):
            key = cell_key(x, y)
            ship_id = ship_at.get(key)
            row.append({"ship": ship_id, "shot": shots.get(key), "sunk": bool(ship_id and ship_id in sunk)})
        cells.append(row)
    ships = []
    for ship_id in SHIP_IDS:
        placed = board["ships"].get(ship_id)
        hits = sum(1 for cell in _placed_cells(board, ship_id) if cell_key(*cell) in shots)
        ships.append({
            "id": ship_id,
            "size": SHIP_SIZE[ship_id],
            "placed": placed is not None,
            "x": placed["x"] if placed else None,
            "y": placed["y"] if placed else None,
            "orientation": placed["orientation"] if placed else None,
            "hits": hits,
            "sunk": ship_id in sunk,
        })
    return {"cells": cells, "ships": ships}


def _enemy_view(board: Dict, reveal: bool) -> Dict:
    """Sunk ships are always visible. Everything else stays hidden until reveal."""
    shots = board["shots"]
    sunk = set(_sunk_ids(board))
    sunk_cells: Dict[str, str] = {}
    for ship_id in sunk:
        for cell in _placed_cells(board, ship_id):
            sunk_cells[cell_key(*cell)] = ship_id
    ship_at = _ship_map(board["ships"]) if reveal else {}
    cells = []
    for y in range(BOARD_SIZE):
        row = []
        for x in range(BOARD_SIZE):
            key = cell_key(x, y)
            row.append({
                "ship": ship_at.get(key) or sunk_cells.get(key),
                "shot": shots.get(key),
                "sunk": key in sunk_cells,
            })
        cells.append(row)
    ships = [{"id": ship_id, "size": SHIP_SIZE[ship_id], "sunk": ship_id in sunk} for ship_id in SHIP_IDS]
    return {"cells": cells, "ships": ships}


def _result(state: Dict) -> Dict:
    players = {}
    for pid in state["order"]:
        board = state["boards"][pid]
        shots = state["shots_fired"][pid]
        hits = state["hits_scored"][pid]
        lost = len(_sunk_ids(board))
        players[pid] = {
            "shots_fired": shots,
            "hits_scored": hits,
            "accuracy": round(100 * hits / shots) if shots else 0,
            "ships_lost": lost,
            "ships_sunk": len(_sunk_ids(state["boards"][_opponent(state, pid)])),
        }
    return {
        "winner": list(state["winner"]),
        "reason": state["result_reason"],
        "rounds": state["round"],
        "players": players,
    }


def _finish(state: Dict, winner: str) -> None:
    state.update(
        phase="game_over",
        game_over=True,
        winner=[winner],
        result_reason="fleet_sunk",
        current_turn="",
    )
    state["confirmed"] = [pid for pid in state["order"] if state["players"][pid]["is_bot"]]


def _apply_setup(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    if state["phase"] != "setup":
        return [], "fleets are already deployed"
    player = state["players"][player_id]
    if player["ready"]:
        return [], "fleet is already locked"
    board = state["boards"][player_id]
    kind = action["type"]
    if kind == "place":
        error = placement_error(board["ships"], action.get("ship"), action.get("x"), action.get("y"),
                                action.get("orientation"))
        if error:
            return [], error
        board["ships"][action["ship"]] = {
            "x": action["x"], "y": action["y"], "orientation": action["orientation"],
        }
    elif kind == "auto_place":
        board["ships"] = random_fleet()
    elif kind == "ready":
        if not _fleet_complete(board):
            return [], "place every ship before readying"
        player["ready"] = True
    else:
        return [], "unknown action"
    events = [{
        "type": f"battleship:{kind}",
        "payload": {"player_id": player_id, "placed": len(board["ships"]), "ready": player["ready"]},
    }]
    if all(state["players"][pid]["ready"] for pid in state["order"]):
        first = random.choice(state["order"])
        state.update(phase="battle", current_turn=first, first_player=first, round=1)
        events.append({"type": "battleship:battle_start",
                       "payload": {"first_player": first, "round": 1}})
    return events, None


def _apply_fire(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    if state["phase"] != "battle":
        return [], "fleets are still being deployed"
    if player_id != state["current_turn"]:
        return [], "not your turn"
    x, y = action.get("x"), action.get("y")
    if type(x) is not int or type(y) is not int or not (0 <= x < BOARD_SIZE and 0 <= y < BOARD_SIZE):
        return [], "invalid target"
    target_id = _opponent(state, player_id)
    board = state["boards"][target_id]
    key = cell_key(x, y)
    if key in board["shots"]:
        return [], "already fired at this square"
    ship_id = _ship_map(board["ships"]).get(key)
    board["shots"][key] = "hit" if ship_id else "miss"
    state["shots_fired"][player_id] += 1
    sunk_ship = None
    if ship_id:
        state["hits_scored"][player_id] += 1
        if _is_sunk(board, ship_id):
            sunk_ship = ship_id
    shot = {
        "round": state["round"],
        "shooter": player_id,
        "target": target_id,
        "x": x,
        "y": y,
        "label": square_label(x, y),
        "result": "hit" if ship_id else "miss",
        "ship": sunk_ship,
    }
    state["last_shot"] = shot
    state["log"] = (state["log"] + [shot])[-200:]
    events = [{"type": "battleship:fire", "payload": copy.deepcopy(shot)}]
    if len(_sunk_ids(board)) == TOTAL_SHIPS:
        _finish(state, player_id)
        events.append({"type": "battleship:game_over",
                       "payload": {"winner": list(state["winner"]), "reason": state["result_reason"]}})
        return events, None
    state["current_turn"] = target_id
    if target_id == state["first_player"]:
        state["round"] += 1
    return events, None


def _public_bot_action(action: Dict) -> Dict:
    """Placement coordinates are private, so only the action type is broadcast."""
    if action.get("type") in ("place", "auto_place", "ready"):
        return {"type": action.get("type")}
    return dict(action)


class BattleshipGame:
    game_id = "battleship"
    SERVER_HOOKS = GameServerHooks(
        bot_action_visibility=_public_bot_action,
        # Save export and room reload are refused while a game is unfinished,
        # because either one would expose hidden fleets.
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 2
    supported_player_counts = (2,)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if len(players) != 2 or len({player["player_id"] for player in players}) != 2:
            raise ValueError("Battleship requires exactly two different players")
        config = config or {}
        if not isinstance(config, dict) or set(config) - {"ai_difficulty"}:
            raise ValueError("Invalid Battleship configuration")
        difficulty = config.get("ai_difficulty", "normal")
        if difficulty not in DIFFICULTIES:
            raise ValueError("Invalid Battleship configuration")
        ordered = sorted(players, key=lambda player: player.get("seat", 0))
        state = {
            "game_id": "battleship",
            "version": 1,
            "order": [player["player_id"] for player in ordered],
            "players": {},
            "config": {"ai_difficulty": difficulty},
            "phase": "setup",
            "boards": {},
            "current_turn": "",
            "first_player": "",
            "round": 0,
            "shots_fired": {},
            "hits_scored": {},
            "last_shot": None,
            "log": [],
            "game_over": False,
            "winner": [],
            "result_reason": None,
            "confirmed": [],
        }
        for index, meta in enumerate(ordered):
            pid = meta["player_id"]
            state["players"][pid] = {
                "name": meta.get("name", pid),
                "seat": meta.get("seat", index),
                "is_bot": bool(meta.get("is_bot")),
                "ready": False,
            }
            state["boards"][pid] = {"ships": {}, "shots": {}}
            state["shots_fired"][pid] = 0
            state["hits_scored"][pid] = 0
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        return sorted({action["type"] for action in legal_actions(state, player_id)})

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "not a player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        if kind == "confirm_end":
            if not state["game_over"]:
                return [], "game is not over"
            if player_id not in state["confirmed"]:
                state["confirmed"].append(player_id)
            return [{"type": "battleship:confirm_end",
                     "payload": {"player_id": player_id, "confirmed": list(state["confirmed"])}}], None
        if state["game_over"]:
            return [], "game over"
        if kind in ("place", "auto_place", "ready"):
            return _apply_setup(state, player_id, action)
        if kind == "fire":
            return _apply_fire(state, player_id, action)
        return [], "unknown action"

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        me = state["players"].get(viewer_id)
        legal = legal_actions(state, viewer_id) if me else []
        reveal = bool(state["game_over"])
        players = []
        for pid in state["order"]:
            meta = state["players"][pid]
            shots = state["shots_fired"][pid]
            hits = state["hits_scored"][pid]
            players.append({
                "player_id": pid,
                "name": meta["name"],
                "seat": meta["seat"],
                "is_bot": meta["is_bot"],
                "ready": meta["ready"],
                "placed": len(state["boards"][pid]["ships"]),
                "shots_fired": shots,
                "hits_scored": hits,
                "accuracy": round(100 * hits / shots) if shots else 0,
                "ships_lost": len(_sunk_ids(state["boards"][pid])),
                "ships_sunk": len(_sunk_ids(state["boards"][_opponent(state, pid)]))
                if len(state["order"]) > 1 else 0,
            })
        enemy_id = _opponent(state, viewer_id) if me and len(state["order"]) > 1 else None
        return copy.deepcopy({
            "game_id": "battleship",
            "you": viewer_id,
            "phase": state["phase"],
            "round": state["round"],
            "board_size": BOARD_SIZE,
            "columns": COLUMNS,
            "fleet": FLEET,
            "config": state["config"],
            "order": list(state["order"]),
            "current_turn": state["current_turn"],
            "first_player": state["first_player"],
            "players": players,
            "own": _own_view(state["boards"][viewer_id]) if me else None,
            "enemy": _enemy_view(state["boards"][enemy_id], reveal) if enemy_id else None,
            "legal_actions": sorted({action["type"] for action in legal}),
            "legal": legal,
            "analysis": _analysis(state, viewer_id) if me else None,
            "last_shot": state["last_shot"],
            "log": state["log"][-60:],
            "game_over": state["game_over"],
            "winner": list(state["winner"]),
            "result_reason": state["result_reason"],
            "confirmed": list(state["confirmed"]),
            "result": _result(state) if state["game_over"] else None,
        })

    @staticmethod
    def bot_move(state: Dict, bot_id: str, progress_callback=None) -> Optional[Dict]:
        if state.get("game_over") or bot_id not in state.get("players", {}):
            return None
        if state["phase"] == "setup":
            if state["players"][bot_id]["ready"]:
                return None
            if not _fleet_complete(state["boards"][bot_id]):
                return {"type": "auto_place"}
            return {"type": "ready"}
        return choose_fire(state, bot_id)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
