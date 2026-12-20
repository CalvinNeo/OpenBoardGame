"""Evergreen (苍翠之星) — rules implementation.

Rule source: Horrible Guild rulebook v2.3 (2022). Interpretive defaults
(card faces, single-use Bud, "up to" handling, the solo drafter) are
documented in designs/task237.md.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


DATA = json.loads((Path(__file__).parent / "assets/evergreen/data.json").read_text(encoding="utf-8"))

BOARD: List[List[Optional[str]]] = DATA["board"]
ROWS = len(BOARD)
COLS = len(BOARD[0])
BIOMES: List[str] = [entry["id"] for entry in DATA["biomes"] if entry.get("board", True)]
BIOME_INFO = {entry["id"]: entry for entry in DATA["biomes"]}
CARD_BIOMES: List[str] = [entry["id"] for entry in DATA["biomes"]]
CELL_BIOME: Dict[Tuple[int, int], Optional[str]] = {}
for _row_index, _row in enumerate(BOARD):
    for _col_index, _value in enumerate(_row):
        if _value:
            CELL_BIOME[(_row_index, _col_index)] = None if _value == "rift" else _value
PLACEABLE = frozenset(cell for cell, biome in CELL_BIOME.items() if biome)
NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1))
POWERS = {entry["id"]: entry for entry in DATA["powers"]}
POWER_IDS = list(POWERS)
POWER_LEVELS = len(next(iter(POWERS.values()))["levels"])
PIECES = {entry["id"]: entry for entry in DATA["pieces"]}
ACTIONS = {entry["id"]: entry for entry in DATA["actions"]}
ACTION_IDS = list(ACTIONS)
SEASONS = DATA["seasons"]
SUN_POSITIONS = DATA["sun_positions"]
SUN_IDS = [entry["id"] for entry in SUN_POSITIONS]
TURN_ORDER_POINTS = DATA["turn_order_points"]
SOLO_RANKS = DATA["solo_ranks"]
FERTILITY_SETUP_TARGET = int(DATA["fertility_setup_target"])
SOLO_AI_ID = "__evergreen_ai__"
SOLO_AI_NAME = "A.I."
LOG_LIMIT = 80
GROW_FROM = {"sprout": "small", "small": "big"}
FOREST_PIECES = frozenset({"small", "big", "bush"})
LIGHT_POINTS = {"small": 1, "big": 2}
SHADOW_LENGTH = {"small": 1, "big": 2}

CELL_SCHEMA = {
    "type": "array",
    "items": {"type": "integer", "minimum": 0, "maximum": max(ROWS, COLS) - 1},
    "minItems": 2,
    "maxItems": 2,
}
CELL_LIST_SCHEMA = {"type": "array", "items": CELL_SCHEMA, "maxItems": 4}
LAKE_SCHEMA = {
    "type": "object",
    "properties": {"cell": CELL_SCHEMA, "grows": CELL_LIST_SCHEMA},
    "required": ["cell"],
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["draft", "act", "power", "skip_power", "next_round", "confirm_end"]},
        "step": {"type": "integer", "minimum": 0},
        "card": {"type": "string", "minLength": 1, "maxLength": 40},
        "action": {"enum": ACTION_IDS},
        "sprouts": CELL_LIST_SCHEMA,
        "grows": CELL_LIST_SCHEMA,
        "cells": CELL_LIST_SCHEMA,
        "lakes": {"type": "array", "items": LAKE_SCHEMA, "maxItems": 2},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "sun": {"enum": SUN_IDS + ["random"]},
        "seed": {"type": ["integer", "null"]},
    },
    "additionalProperties": False,
}
ALLOWED_FIELDS = {
    "draft": {"type", "step", "card"},
    "act": {"type", "step", "action", "sprouts", "grows"},
    "power": {"type", "step", "cells", "lakes"},
    "skip_power": {"type", "step"},
    "next_round": {"type", "step"},
    "confirm_end": {"type", "step"},
}
REQUIRED_FIELDS = {"draft": {"card"}, "act": {"action"}}


def _key(cell: Tuple[int, int]) -> str:
    return f"{cell[0]},{cell[1]}"


def _cell(key: str) -> Tuple[int, int]:
    row, col = key.split(",")
    return int(row), int(col)


def _parse_cell(value) -> Optional[Tuple[int, int]]:
    if (isinstance(value, (list, tuple)) and len(value) == 2
            and all(isinstance(item, int) and not isinstance(item, bool) for item in value)):
        return value[0], value[1]
    return None


def _neighbours(cell: Tuple[int, int]) -> List[Tuple[int, int]]:
    row, col = cell
    return [(row + dr, col + dc) for dr, dc in NEIGHBOURS if (row + dr, col + dc) in CELL_BIOME]


def _sorted_cells(cells) -> List[Tuple[int, int]]:
    return sorted(cells)


def _log(state: Dict, entry: Dict) -> None:
    entry = dict(entry)
    entry.setdefault("round", state["round_number"])
    state["log"].append(entry)
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


def _bare_card(card: Dict) -> Dict:
    return {
        "uid": card["uid"],
        "biome": card["biome"],
        "power": card["power"],
        "icons": copy.deepcopy(card["icons"]),
    }


def _build_deck(rng) -> List[Dict]:
    deck = [_bare_card(card) for card in DATA["cards"]]
    rng.shuffle(deck)
    return deck


def _draw(state: Dict, rng, count: int) -> List[Dict]:
    drawn: List[Dict] = []
    while len(drawn) < count:
        if not state["deck"]:
            if not state["discard"]:
                break
            state["deck"] = state["discard"]
            state["discard"] = []
            rng.shuffle(state["deck"])
        drawn.append(state["deck"].pop())
    return drawn


def _light_details(board: Dict[str, str], sun_index: int) -> List[Dict]:
    """Light points for every tree. Crevices and gaps count toward shadow length."""
    dr, dc = SUN_POSITIONS[sun_index]["dr"], SUN_POSITIONS[sun_index]["dc"]
    details: List[Dict] = []
    for key in sorted(board, key=_cell):
        piece = board[key]
        if piece not in LIGHT_POINTS:
            continue
        row, col = _cell(key)
        shaded = False
        for distance in (1, 2):
            source = board.get(_key((row - dr * distance, col - dc * distance)))
            if (source in SHADOW_LENGTH and distance <= SHADOW_LENGTH[source]
                    and SHADOW_LENGTH[source] >= SHADOW_LENGTH[piece]):
                shaded = True
                break
        details.append({
            "cell": [row, col],
            "piece": piece,
            "lit": not shaded,
            "points": 0 if shaded else LIGHT_POINTS[piece],
        })
    return details


def _biggest_forest(board: Dict[str, str]) -> List[str]:
    cells = {key for key, piece in board.items() if piece in FOREST_PIECES}
    seen = set()
    best: List[str] = []
    for start in sorted(cells, key=_cell):
        if start in seen:
            continue
        stack = [start]
        seen.add(start)
        group: List[str] = []
        while stack:
            current = stack.pop()
            group.append(current)
            for neighbour in _neighbours(_cell(current)):
                key = _key(neighbour)
                if key in cells and key not in seen:
                    seen.add(key)
                    stack.append(key)
        if len(group) > len(best):
            best = group
    return sorted(best, key=_cell)


def _fertility_value(state: Dict, biome: str) -> int:
    return sum(card["icons"].get("count", 0) for card in state["fertility"][biome]
               if card.get("active") and card["icons"]["type"] == "fertility")


def _solo_rank(score: int) -> Optional[Dict]:
    for rank in SOLO_RANKS:
        if score >= rank["min"] and (rank["max"] is None or score <= rank["max"]):
            return rank
    return None


def _new_player(virtual: bool) -> Dict:
    return {
        "board": {},
        "powers": {power: 0 for power in POWER_IDS},
        "score": 0,
        "start_points": 0,
        "card": None,
        "season_cards": [],
        "season_bud": 0,
        "action": None,
        "action_done": False,
        "power_state": "pending",
        "power_uses": [],
        "effects": {"sprouts": [], "grows": []},
        "bud_points": 0,
        "done": False,
        "history": [],
        "virtual": virtual,
    }


def _real_ids(state: Dict) -> List[str]:
    return [pid for pid in state["order"] if not state["players"][pid].get("virtual")]


def _turn_order(state: Dict, first: Optional[str]) -> List[str]:
    order = state["order"]
    start = order.index(first) if first in order else 0
    return order[start:] + order[:start]


def _draft_order(state: Dict) -> List[str]:
    return _turn_order(state, state["first_player"])


def _start_round(state: Dict, rng) -> None:
    state["phase"] = "draft"
    state["market"] = []
    state["token_uid"] = None
    state["draft_index"] = 0
    state["next_first"] = state["first_player"]
    state["summary"] = None
    state["ready"] = []
    state["leftover"] = []
    for player in state["players"].values():
        player["card"] = None
        player["action"] = None
        player["action_done"] = False
        player["power_state"] = "pending"
        player["power_uses"] = []
        player["effects"] = {"sprouts": [], "grows": []}
        player["bud_points"] = 0
        player["done"] = False
    for card in _draw(state, rng, len(state["order"]) + 1):
        card["taken_by"] = None
        card["token"] = False
        state["market"].append(card)


def _resolve_leftover(state: Dict, card: Dict) -> None:
    icons = card["icons"]
    biome = card["biome"]
    if icons["type"] == "fertility" and biome in state["fertility"]:
        state["fertility"][biome].append({**_bare_card(card), "active": True})
        state["leftover"].append({"uid": card["uid"], "biome": biome, "icons": copy.deepcopy(icons), "flipped": None})
        _log(state, {"kind": "leftover", "biome": biome, "icons": copy.deepcopy(icons), "card_uid": card["uid"]})
        return
    if icons["type"] == "aridity" and biome in state["fertility"]:
        stack = state["fertility"][biome]
        flipped = None
        if stack and stack[-1]["icons"]["type"] == "fertility" and stack[-1].get("active"):
            stack[-1]["active"] = False
            flipped = stack[-1]["uid"]
        stack.append({**_bare_card(card), "active": False})
        state["leftover"].append({"uid": card["uid"], "biome": biome, "icons": copy.deepcopy(icons), "flipped": flipped})
        _log(state, {"kind": "leftover", "biome": biome, "icons": copy.deepcopy(icons), "card_uid": card["uid"], "flipped": flipped})
        return
    state["discard"].append(_bare_card(card))
    state["leftover"].append({"uid": card["uid"], "biome": biome, "icons": copy.deepcopy(icons), "flipped": None})
    _log(state, {"kind": "leftover", "biome": biome, "icons": copy.deepcopy(icons), "card_uid": card["uid"]})


def _finish_draft(state: Dict) -> None:
    for card in state["market"]:
        if not card.get("taken_by"):
            _resolve_leftover(state, card)
            card["taken_by"] = "__leftover__"
    state["phase"] = "action"


def _draft_card(state: Dict, player_id: str, card_uid: str) -> Optional[str]:
    order = _draft_order(state)
    if (state["phase"] != "draft" or state["draft_index"] >= len(order)
            or order[state["draft_index"]] != player_id):
        return "It is not your turn to draft"
    card = next((item for item in state["market"] if item["uid"] == card_uid), None)
    if card is None or card.get("taken_by"):
        return "That card is not available"
    card["taken_by"] = player_id
    if state["draft_index"] == 0:
        remaining = [item for item in state["market"] if not item.get("taken_by")]
        if remaining:
            remaining[0]["token"] = True
            state["token_uid"] = remaining[0]["uid"]
    if card.get("token"):
        state["next_first"] = player_id
    player = state["players"][player_id]
    player["card"] = _bare_card(card)
    if player.get("virtual"):
        state["discard"].append(_bare_card(card))
    else:
        player["season_cards"].append(_bare_card(card))
    _log(state, {"kind": "draft", "player_id": player_id, "card_uid": card["uid"],
                 "biome": card["biome"], "power": card["power"]})
    state["draft_index"] += 1
    if state["draft_index"] >= len(order):
        _finish_draft(state)
    return None


def _solo_ai_pick(state: Dict) -> str:
    """Rulebook single-player priority list, ties resolved to the leftmost card."""
    available = [card for card in state["market"] if not card.get("taken_by")]
    wild = [card for card in available if card["biome"] == "wild"]
    if wild:
        return wild[0]["uid"]
    fertile = [card for card in available if card["icons"]["type"] == "fertility"]
    if fertile:
        best = max(card["icons"].get("count", 0) for card in fertile)
        return next(card for card in fertile if card["icons"].get("count", 0) == best)["uid"]
    arid = [card for card in available if card["icons"]["type"] == "aridity" and card["biome"] in state["fertility"]]
    if arid:
        return min(arid, key=lambda card: _fertility_value(state, card["biome"]))["uid"]
    return available[0]["uid"]


def _auto_solo(state: Dict) -> None:
    if not state.get("solo"):
        return
    while state["phase"] == "draft":
        order = _draft_order(state)
        if state["draft_index"] >= len(order) or order[state["draft_index"]] != SOLO_AI_ID:
            return
        _draft_card(state, SOLO_AI_ID, _solo_ai_pick(state))


def _allowed_cells(state: Dict, player: Dict, action_id: str) -> Optional[frozenset]:
    """Cells an action may touch; None means anywhere on the planet."""
    if ACTIONS[action_id].get("anywhere") or player["card"]["biome"] == "wild":
        return None
    biome = player["card"]["biome"]
    return frozenset(cell for cell, value in CELL_BIOME.items() if value == biome)


def _validate_act(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    action_id = action["action"]
    spec = ACTIONS[action_id]
    sprouts = [_parse_cell(cell) for cell in action.get("sprouts", [])]
    grows = [_parse_cell(cell) for cell in action.get("grows", [])]
    if any(cell is None for cell in sprouts + grows):
        return "Invalid space"
    if action_id == "D":
        if len(sprouts) + len(grows) > 1:
            return "Action D applies exactly one effect"
    elif len(sprouts) > spec["sprouts"] or len(grows) > spec["grows"]:
        return "Too many effects for this action"
    chosen = sprouts + grows
    if len(set(chosen)) != len(chosen):
        return "Effects must target different spaces"
    allowed = _allowed_cells(state, player, action_id)
    board = player["board"]
    for cell in sprouts:
        if cell not in PLACEABLE:
            return "You cannot plant there"
        if allowed is not None and cell not in allowed:
            return "That space is outside the card's biome"
        if _key(cell) in board:
            return "That space is occupied"
    for cell in grows:
        if cell not in PLACEABLE:
            return "You cannot grow there"
        if allowed is not None and cell not in allowed:
            return "That space is outside the card's biome"
        if board.get(_key(cell)) not in GROW_FROM:
            return "Nothing to grow on that space"
    return None


def _apply_act(player: Dict, action: Dict) -> None:
    for cell in action.get("sprouts", []):
        player["board"][_key(cell)] = "sprout"
    for cell in action.get("grows", []):
        key = _key(cell)
        player["board"][key] = GROW_FROM[player["board"][key]]
    player["action"] = action["action"]
    player["action_done"] = True
    player["effects"] = {
        "sprouts": [list(cell) for cell in action.get("sprouts", [])],
        "grows": [list(cell) for cell in action.get("grows", [])],
    }
    if player["power_state"] != "pending":
        player["done"] = True


def _power_spec(player: Dict) -> Tuple[str, int, int]:
    power = player["card"]["power"]
    level = min(player["powers"][power] + 1, POWER_LEVELS)
    return power, level, POWERS[power]["levels"][level - 1]


def _power_targets(player: Dict, power: str) -> List[List[int]]:
    board = player["board"]
    if power in ("sprout", "bush", "lake"):
        return [list(cell) for cell in _sorted_cells(PLACEABLE) if _key(cell) not in board]
    need = {"small": "sprout", "big": "small"}.get(power)
    if need:
        return [list(cell) for cell in _sorted_cells(PLACEABLE) if board.get(_key(cell)) == need]
    return []


def _validate_power(player: Dict, action: Dict) -> Optional[str]:
    if player["power_state"] != "pending":
        return "The power has already been resolved"
    power, _level, uses = _power_spec(player)
    board = player["board"]
    if power == "bud":
        return "Bud takes no targets" if action.get("cells") or action.get("lakes") else None
    if power == "lake":
        lakes = action.get("lakes", [])
        if len(lakes) > uses:
            return "Too many lakes for this power"
        trial = dict(board)
        for entry in lakes:
            cell = _parse_cell(entry["cell"])
            if cell is None or cell not in PLACEABLE:
                return "Invalid lake space"
            if _key(cell) in trial:
                return "A lake needs an empty space"
            trial[_key(cell)] = "lake"
            grows = [_parse_cell(item) for item in entry.get("grows", [])]
            if any(item is None for item in grows):
                return "Invalid growth space"
            if len(grows) > 2 or len(set(grows)) != len(grows):
                return "A lake grows up to 2 different spaces"
            for item in grows:
                if item not in _neighbours(cell):
                    return "Lake growth must be adjacent to the lake"
                if trial.get(_key(item)) not in GROW_FROM:
                    return "Nothing to grow next to the lake"
                trial[_key(item)] = GROW_FROM[trial[_key(item)]]
        if not lakes:
            return "Use the power at least once or skip it"
        return None
    cells = [_parse_cell(cell) for cell in action.get("cells", [])]
    if any(cell is None for cell in cells):
        return "Invalid space"
    if action.get("lakes"):
        return "This power does not place lakes"
    if len(cells) > uses:
        return "Too many uses for this power"
    if len(set(cells)) != len(cells):
        return "Choose different spaces"
    need = {"sprout": None, "bush": None, "small": "sprout", "big": "small"}[power]
    for cell in cells:
        if cell not in PLACEABLE:
            return "You cannot use the power there"
        if need is None and _key(cell) in board:
            return "That space is occupied"
        if need is not None and board.get(_key(cell)) != need:
            return "Wrong piece for this power"
    if not cells:
        return "Use the power at least once or skip it"
    return None


def _apply_power(state: Dict, player: Dict, action: Dict) -> None:
    power, level, _uses = _power_spec(player)
    player["powers"][power] = level
    record: Dict = {"power": power, "level": level}
    if power == "bud":
        points = POWERS[power]["levels"][level - 1]
        player["score"] += points
        player["bud_points"] += points
        player["season_bud"] += points
        record["points"] = points
        _log(state, {"kind": "bud", "player_id": state.get("actor"), "points": points})
    elif power == "lake":
        lakes = []
        for entry in action.get("lakes", []):
            cell = _parse_cell(entry["cell"])
            player["board"][_key(cell)] = "lake"
            grows = []
            for item in entry.get("grows", []):
                key = _key(_parse_cell(item))
                player["board"][key] = GROW_FROM[player["board"][key]]
                grows.append(list(item))
            lakes.append({"cell": list(cell), "grows": grows})
        record["lakes"] = lakes
    else:
        cells = []
        new_piece = {"sprout": "sprout", "bush": "bush", "small": "small", "big": "big"}[power]
        for cell in action.get("cells", []):
            player["board"][_key(_parse_cell(cell))] = new_piece
            cells.append(list(cell))
        record["cells"] = cells
    player["power_uses"] = [record]
    player["power_state"] = "used"
    if player["action_done"]:
        player["done"] = True
    _log(state, {"kind": "power", "player_id": state.get("actor"), **record})


def _score_season(state: Dict) -> Dict:
    report: Dict = {}
    for pid in _real_ids(state):
        player = state["players"][pid]
        details = _light_details(player["board"], state["sun"])
        light = sum(item["points"] for item in details)
        forest = _biggest_forest(player["board"])
        gain = light + len(forest)
        player["score"] += gain
        player["history"].append({
            "season": state["season"],
            "sun": state["sun"],
            "light": light,
            "forest": len(forest),
            "bud": player["season_bud"],
        })
        report[pid] = {
            "light": details,
            "light_points": light,
            "forest": [list(_cell(key)) for key in forest],
            "forest_points": len(forest),
            "gain": gain,
            "score": player["score"],
        }
    return {"season": state["season"], "sun": state["sun"], "players": report}


def _score_final(state: Dict) -> Dict:
    report: Dict = {}
    for pid in _real_ids(state):
        player = state["players"][pid]
        counts = {biome: 0 for biome in BIOMES}
        for key, piece in player["board"].items():
            if piece == "big":
                counts[CELL_BIOME[_cell(key)]] += 1
        biomes = []
        for biome in BIOMES:
            fertility = _fertility_value(state, biome)
            biomes.append({
                "biome": biome,
                "fertility": fertility,
                "big_trees": counts[biome],
                "points": fertility * counts[biome],
            })
        points = sum(item["points"] for item in biomes)
        player["score"] += points
        report[pid] = {
            "biomes": biomes,
            "fertility_points": points,
            "total": player["score"],
            "start_points": player["start_points"],
            "history": copy.deepcopy(player["history"]),
            "rank": _solo_rank(player["score"]) if state.get("solo") else None,
        }
    return report


def _compute_winners(state: Dict) -> None:
    real = _real_ids(state)
    if not real:
        state["winners"] = []
        return
    best = max(state["players"][pid]["score"] for pid in real)
    order = _turn_order(state, state.get("next_first") or state["first_player"])
    state["winners"] = [pid for pid in order if pid in real and state["players"][pid]["score"] == best][:1]


def _end_round(state: Dict) -> None:
    season_ends = state["round"] >= SEASONS[state["season"]]["rounds"]
    entries = []
    for pid in state["order"]:
        player = state["players"][pid]
        entries.append({
            "player_id": pid,
            "card": copy.deepcopy(player["card"]),
            "action": player["action"],
            "effects": copy.deepcopy(player["effects"]),
            "power": copy.deepcopy(player["power_uses"]),
            "bud_points": player["bud_points"],
        })
    summary = {
        "round": state["round_number"],
        "season": state["season"],
        "sun": state["sun"],
        "first_player": state["first_player"],
        "next_first": state["next_first"],
        "leftover": copy.deepcopy(state["leftover"]),
        "players": entries,
        "season_report": None,
    }
    state["ready"] = []
    if season_ends:
        summary["season_report"] = _score_season(state)
        _log(state, {"kind": "season", "season": state["season"]})
        if state["season"] >= len(SEASONS) - 1:
            state["final_report"] = _score_final(state)
            _compute_winners(state)
            state["phase"] = "final_review"
            state["summary"] = summary
            _log(state, {"kind": "final"})
            return
    state["summary"] = summary
    state["phase"] = "round_end"


def _advance_round(state: Dict, rng) -> None:
    season_ends = state["round"] >= SEASONS[state["season"]]["rounds"]
    if season_ends:
        for player in state["players"].values():
            state["discard"].extend(player["season_cards"])
            player["season_cards"] = []
            player["season_bud"] = 0
        state["season"] += 1
        state["round"] = 1
        state["sun"] = (state["sun"] + 1) % len(SUN_POSITIONS)
    else:
        state["round"] += 1
    state["round_number"] += 1
    state["first_player"] = state["next_first"]
    _start_round(state, rng)
    _auto_solo(state)


def _apply(state: Dict, player_id: str, action: Dict, rng) -> Optional[str]:
    kind = action["type"]
    player = state["players"][player_id]
    state["actor"] = player_id
    try:
        if kind == "draft":
            return _draft_card(state, player_id, action["card"])
        if kind == "act":
            if player.get("card") is None:
                return "Draft a card first"
            error = _validate_act(state, player, action)
            if error:
                return error
            _apply_act(player, action)
            _log(state, {"kind": "act", "player_id": player_id, "action": action["action"],
                         "sprouts": copy.deepcopy(player["effects"]["sprouts"]),
                         "grows": copy.deepcopy(player["effects"]["grows"])})
        elif kind == "power":
            if player.get("card") is None:
                return "Draft a card first"
            error = _validate_power(player, action)
            if error:
                return error
            _apply_power(state, player, action)
        elif kind == "skip_power":
            player["power_state"] = "skipped"
            player["done"] = True
        elif kind == "next_round":
            state["ready"].append(player_id)
            if all(pid in state["ready"] for pid in _real_ids(state)):
                _advance_round(state, rng)
        elif kind == "confirm_end":
            state["ready"].append(player_id)
            if all(pid in state["ready"] for pid in _real_ids(state)):
                state["phase"] = "game_over"
                state["game_over"] = True
        if state["phase"] == "action" and all(state["players"][pid]["done"] for pid in _real_ids(state)):
            _end_round(state)
        return None
    finally:
        state.pop("actor", None)


# --------------------------------------------------------------------------- #
# Evaluation bot
# --------------------------------------------------------------------------- #

def _board_value(state: Dict, board: Dict[str, str]) -> float:
    seasons_left = len(SEASONS) - state["season"]
    total = float(len(_biggest_forest(board))) * seasons_left
    for offset in range(seasons_left):
        sun_index = (state["sun"] + offset) % len(SUN_POSITIONS)
        total += sum(item["points"] for item in _light_details(board, sun_index))
    for key, piece in board.items():
        if piece == "big":
            total += _fertility_value(state, CELL_BIOME[_cell(key)])
        elif piece == "small":
            total += 0.4
        elif piece == "sprout":
            total += 0.2
    return total


def _effect_piece(mode: str, current: Optional[str]) -> Optional[str]:
    if mode in ("sprout", "bush", "lake"):
        return mode if current is None else None
    if mode in ("small", "big"):
        return mode if current == {"small": "sprout", "big": "small"}[mode] else None
    if mode == "grow":
        return GROW_FROM.get(current)
    return None


def _best_single(state: Dict, board: Dict[str, str], cells, modes) -> Optional[Tuple[Tuple[int, int], str, float]]:
    base = _board_value(state, board)
    best = None
    for cell in cells:
        key = _key(cell)
        current = board.get(key)
        for mode in modes:
            new_piece = _effect_piece(mode, current)
            if new_piece is None:
                continue
            trial = dict(board)
            trial[key] = new_piece
            gain = _board_value(state, trial) - base
            if best is None or gain > best[2] + 1e-9:
                best = (cell, new_piece, gain)
    return best


def _plan_action(state: Dict, player: Dict, action_id: str) -> Tuple[Dict, float]:
    spec = ACTIONS[action_id]
    allowed = _allowed_cells(state, player, action_id)
    board = player["board"]
    cells = [cell for cell in _sorted_cells(PLACEABLE) if allowed is None or cell in allowed]
    max_sprouts, max_grows = spec["sprouts"], spec["grows"]
    if action_id == "D":
        max_sprouts = max_grows = 1
    trial = dict(board)
    sprouts: List[List[int]] = []
    grows: List[List[int]] = []
    base = _board_value(state, trial)
    for _ in range(max_sprouts + max_grows):
        if action_id == "D" and (sprouts or grows):
            break
        used = sprouts + grows
        best = None
        if len(sprouts) < max_sprouts:
            candidate = _best_single(state, trial, [cell for cell in cells if list(cell) not in used], ["sprout"])
            if candidate is not None:
                best = (*candidate, "sprout")
        if len(grows) < max_grows:
            candidate = _best_single(state, trial, [cell for cell in cells if list(cell) not in used], ["grow"])
            if candidate is not None and (best is None or candidate[2] > best[2] + 1e-9):
                best = (*candidate, "grow")
        if best is None:
            break
        cell, new_piece, _gain, mode = best
        trial[_key(cell)] = new_piece
        (sprouts if mode == "sprout" else grows).append(list(cell))
    plan = {"type": "act", "action": action_id, "sprouts": sprouts, "grows": grows}
    return plan, _board_value(state, trial) - base


def _plan_power(state: Dict, player: Dict) -> Tuple[Dict, float]:
    power, level, uses = _power_spec(player)
    if power == "bud":
        return {"type": "power"}, float(POWERS[power]["levels"][level - 1])
    trial = dict(player["board"])
    base = _board_value(state, trial)
    if power == "lake":
        lakes = []
        for _ in range(uses):
            best = None
            for cell in _sorted_cells(PLACEABLE):
                if _key(cell) in trial:
                    continue
                after_lake = dict(trial)
                after_lake[_key(cell)] = "lake"
                neighbours = [item for item in _neighbours(cell) if after_lake.get(_key(item)) in GROW_FROM]
                work = dict(after_lake)
                chosen: List[Tuple[int, int]] = []
                for _inner in range(2):
                    candidate = _best_single(state, work, [item for item in neighbours if item not in chosen], ["grow"])
                    if candidate is None:
                        break
                    work[_key(candidate[0])] = candidate[1]
                    chosen.append(candidate[0])
                gain = _board_value(state, work) - base
                if best is None or gain > best[0] + 1e-9:
                    best = (gain, cell, chosen, work)
            if best is None:
                break
            _gain, cell, chosen, trial = best
            lakes.append({"cell": list(cell), "grows": [list(item) for item in chosen]})
        return {"type": "power", "lakes": lakes}, _board_value(state, trial) - base
    cells = []
    for _ in range(uses):
        candidate = _best_single(state, trial, _sorted_cells(PLACEABLE), [power])
        if candidate is None:
            break
        trial[_key(candidate[0])] = candidate[1]
        cells.append(list(candidate[0]))
    return {"type": "power", "cells": cells}, _board_value(state, trial) - base


def _card_value(state: Dict, player_id: str, card: Dict) -> float:
    player = state["players"][player_id]
    saved = player["card"]
    player["card"] = _bare_card(card)
    try:
        action_gain = max(_plan_action(state, player, action_id)[1] for action_id in ACTION_IDS)
        power_gain = _plan_power(state, player)[1]
    finally:
        player["card"] = saved
    return (action_gain + power_gain + (1.0 if card.get("token") else 0.0)
            + (0.5 if card["biome"] == "wild" else 0.0))


class EvergreenGame:
    game_id = "evergreen"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 1
    max_players = 4
    supported_player_counts = (1, 2, 3, 4)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        seed = config.get("seed")
        rng = random.Random(seed) if isinstance(seed, int) and not isinstance(seed, bool) else random
        meta = [dict(player) for player in players]
        player_ids = [player["player_id"] for player in meta]
        if not 1 <= len(player_ids) <= 4:
            raise ValueError("Evergreen supports 1 to 4 players")
        solo = len(player_ids) == 1
        if solo:
            next_seat = max((player.get("seat", index) for index, player in enumerate(meta)), default=-1) + 1
            meta.append({"player_id": SOLO_AI_ID, "name": SOLO_AI_NAME, "seat": next_seat,
                         "is_bot": True, "virtual": True})
            player_ids.append(SOLO_AI_ID)
        order = [player["player_id"] for player in sorted(meta, key=lambda item: item.get("seat", 0))]
        first = rng.choice(order)
        sun_setting = config.get("sun", "N")
        if sun_setting == "random":
            sun_index = rng.randrange(len(SUN_POSITIONS))
        else:
            sun_index = SUN_IDS.index(sun_setting) if sun_setting in SUN_IDS else 0
        state = {
            "game_id": "evergreen",
            "config": {"sun": sun_setting if sun_setting in SUN_IDS + ["random"] else "N", "seed": seed},
            "seed": seed,
            "solo": solo,
            "player_meta": meta,
            "order": order,
            "first_player": first,
            "next_first": first,
            "step": 0,
            "phase": "draft",
            "season": 0,
            "round": 1,
            "round_number": 1,
            "sun": sun_index,
            "deck": _build_deck(rng),
            "discard": [],
            "market": [],
            "token_uid": None,
            "draft_index": 0,
            "fertility": {biome: [] for biome in BIOMES},
            "players": {pid: _new_player(pid == SOLO_AI_ID) for pid in player_ids},
            "leftover": [],
            "summary": None,
            "final_report": None,
            "ready": [],
            "winners": [],
            "log": [],
            "game_over": False,
        }
        for offset, pid in enumerate(_turn_order(state, first)):
            player = state["players"][pid]
            player["score"] = TURN_ORDER_POINTS[offset] if offset < len(TURN_ORDER_POINTS) else 0
            player["start_points"] = player["score"]
        revealed: List[Dict] = []
        icons = 0
        while icons < FERTILITY_SETUP_TARGET and state["deck"]:
            card = state["deck"].pop()
            revealed.append(card)
            if card["icons"]["type"] == "fertility" and card["biome"] in state["fertility"]:
                icons += card["icons"].get("count", 0)
        for card in revealed:
            if card["icons"]["type"] == "fertility" and card["biome"] in state["fertility"]:
                state["fertility"][card["biome"]].append({**card, "active": True})
            else:
                state["deck"].append(card)
        rng.shuffle(state["deck"])
        _start_round(state, rng)
        _auto_solo(state)
        return state

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        if state["phase"] != "draft":
            return None
        order = _draft_order(state)
        if state["draft_index"] >= len(order):
            return None
        return order[state["draft_index"]]

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        player = state["players"].get(player_id)
        if player is None or player.get("virtual"):
            return []
        phase = state["phase"]
        if phase == "draft":
            return ["draft"] if EvergreenGame.active_player(state) == player_id else []
        if phase == "action":
            if player["done"] or player.get("card") is None:
                return []
            actions = []
            if not player["action_done"]:
                actions.append("act")
            if player["power_state"] == "pending":
                actions.append("power")
            if player["action_done"] and player["power_state"] == "pending":
                actions.append("skip_power")
            return actions
        if phase == "round_end":
            return [] if player_id in state["ready"] else ["next_round"]
        if phase == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng=None):
        rng = rng or random
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if action["step"] != state["step"] or player_id not in state["players"]:
            return [], "This decision is no longer available"
        if kind not in EvergreenGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        if not REQUIRED_FIELDS.get(kind, set()).issubset(action) or set(action) - ALLOWED_FIELDS[kind]:
            return [], "Invalid action fields"
        candidate = copy.deepcopy(state)
        error = _apply(candidate, player_id, action, rng)
        if error:
            return [], error
        candidate["step"] += 1
        _auto_solo(candidate)
        state.clear()
        state.update(candidate)
        return [], None

    @staticmethod
    def _options(state: Dict, player_id: str) -> Optional[Dict]:
        player = state["players"][player_id]
        card = player.get("card")
        if card is None:
            return None
        board = player["board"]
        power, level, uses = _power_spec(player)
        return {
            "biome": None if card["biome"] == "wild" else card["biome"],
            "sprout_cells": [list(cell) for cell in _sorted_cells(PLACEABLE) if _key(cell) not in board],
            "grow_cells": [list(cell) for cell in _sorted_cells(PLACEABLE) if board.get(_key(cell)) in GROW_FROM],
            "power": {"id": power, "level": level, "uses": uses},
            "power_targets": _power_targets(player, power),
        }

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        draft_turn = EvergreenGame.active_player(state)
        view = {
            "game_id": state["game_id"],
            "step": state["step"],
            "phase": state["phase"],
            "solo": bool(state.get("solo")),
            "season": state["season"],
            "round": state["round"],
            "round_number": state["round_number"],
            "season_rounds": SEASONS[state["season"]]["rounds"],
            "sun": state["sun"],
            "first_player": state["first_player"],
            "next_first": state["next_first"],
            "draft_turn": draft_turn,
            "market": copy.deepcopy(state["market"]),
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "fertility": {
                biome: {"value": _fertility_value(state, biome), "cards": copy.deepcopy(stack)}
                for biome, stack in state["fertility"].items()
            },
            "legal_actions": EvergreenGame.get_legal_actions(state, viewer_id),
            "summary": copy.deepcopy(state["summary"]),
            "final_report": copy.deepcopy(state["final_report"]),
            "ready": list(state["ready"]),
            "winners": list(state["winners"]),
            "game_over": state["game_over"],
            "log": copy.deepcopy(state["log"]),
            "you": viewer_id,
            "players": [],
            "static": {
                "biomes": copy.deepcopy(DATA["biomes"]),
                "board": copy.deepcopy(BOARD),
                "powers": copy.deepcopy(DATA["powers"]),
                "pieces": copy.deepcopy(DATA["pieces"]),
                "actions": copy.deepcopy(DATA["actions"]),
                "seasons": copy.deepcopy(SEASONS),
                "sun_positions": copy.deepcopy(SUN_POSITIONS),
                "solo_ranks": copy.deepcopy(SOLO_RANKS),
                "turn_order_points": list(TURN_ORDER_POINTS),
            },
        }
        for meta in state["player_meta"]:
            pid = meta["player_id"]
            player = state["players"][pid]
            row = {
                **copy.deepcopy(meta),
                "virtual": bool(player.get("virtual")),
                "score": player["score"],
                "start_points": player["start_points"],
                "board": copy.deepcopy(player["board"]),
                "powers": dict(player["powers"]),
                "card": copy.deepcopy(player["card"]),
                "action": player["action"],
                "action_done": player["action_done"],
                "power_state": player["power_state"],
                "power_uses": copy.deepcopy(player["power_uses"]),
                "effects": copy.deepcopy(player["effects"]),
                "done": player["done"],
                "season_cards": len(player["season_cards"]),
                "history": copy.deepcopy(player["history"]),
                "ready": pid in state["ready"],
                "is_first": pid == state["first_player"],
                "light_now": sum(item["points"] for item in _light_details(player["board"], state["sun"])),
                "forest_now": len(_biggest_forest(player["board"])),
            }
            if pid == viewer_id and not player.get("virtual"):
                row["options"] = EvergreenGame._options(state, pid) if state["phase"] == "action" else None
            view["players"].append(row)
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = EvergreenGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        step = state["step"]
        player = state["players"][bot_id]
        if "draft" in legal:
            available = [card for card in state["market"] if not card.get("taken_by")]
            best = max(available, key=lambda card: (_card_value(state, bot_id, card), -available.index(card)))
            return {"type": "draft", "step": step, "card": best["uid"]}
        power_first = ("power" in legal and "act" in legal
                       and (player["card"]["power"] == "bud" or player["card"]["power"] == "lake"))
        if "power" in legal and power_first:
            plan = _plan_power(state, player)[0]
            if _power_plan_usable(player, plan):
                return {**plan, "step": step}
        if "act" in legal:
            plan = max((_plan_action(state, player, action_id) for action_id in ACTION_IDS), key=lambda item: item[1])[0]
            return {**plan, "step": step}
        if "power" in legal:
            plan = _plan_power(state, player)[0]
            if _power_plan_usable(player, plan):
                return {**plan, "step": step}
        if "skip_power" in legal:
            return {"type": "skip_power", "step": step}
        if "next_round" in legal:
            return {"type": "next_round", "step": step}
        if "confirm_end" in legal:
            return {"type": "confirm_end", "step": step}
        return None

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)


def _power_plan_usable(player: Dict, plan: Dict) -> bool:
    power = player["card"]["power"]
    if power == "bud":
        return True
    uses = len(plan.get("cells", [])) + len(plan.get("lakes", []))
    return uses > 0


game_id = EvergreenGame.game_id
min_players = EvergreenGame.min_players
max_players = EvergreenGame.max_players
supported_player_counts = EvergreenGame.supported_player_counts
