"""熵增猫 (Entropy Cats): a 2-4 player tile-laying puzzle game.

Cats keep multiplying on a shared table. Every turn you roll cat dice, take
kitten cards of the rolled colours into a three-slot reserve, and lay them next
to the cats already on the table. Goal cards are 1x2 dominoes: half of the card
shows the cats it needs, the other half is a trail of paw prints. Covering two
cat cells whose kittens add up to the printed count and colours is called an
entropy increase. The first goal card sets the direction every later goal card
must follow, and no goal card may be laid while a paw print is still uncovered.

Rules source, card data provenance and the confidence table: designs/task216.md
"""
import copy
import json
import os
import random
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


ASSET_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "entropy_cats", "cards.json")
with open(ASSET_PATH, encoding="utf-8") as handle:
    DATA = json.load(handle)

ORANGE = "orange"
BLACK = "black"
COLORS = (ORANGE, BLACK)

MODE_STANDARD = "standard"
MODE_NO_ITEMS = "no_items"
MODE_DUEL = "duel"
MODES = (MODE_STANDARD, MODE_NO_ITEMS, MODE_DUEL)
ITEMS_ENABLED = {MODE_STANDARD: True, MODE_NO_ITEMS: False, MODE_DUEL: False}

STAGE_PREP = "prep"
STAGE_ACTION = "action"
STAGE_CLEANUP = "cleanup"
STAGE_RESULT = "result"
STAGE_GAME_OVER = "game_over"

LEVELS = (2, 3, 4)
RESERVE_MAX = int(DATA["rules"]["reserve_max"])
RESERVE_MAX_DUEL = int(DATA["rules"]["reserve_max_duel"])
PAW_LIMIT = int(DATA["rules"]["paw_limit"])
INITIAL_ITEMS = int(DATA["rules"]["initial_items"])
DICE_FACES = tuple(DATA["dice"]["faces"])
DICE_COUNT = int(DATA["dice"]["count"])

# Paw-half offsets from the cat half after rotation, in board coordinates.
PAW_OFFSET: Dict[int, Tuple[int, int]] = {0: (0, 1), 1: (-1, 0), 2: (0, -1), 3: (1, 0)}
DIR_NAMES = {0: "up", 1: "right", 2: "down", 3: "left"}
NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1))

MAX_LOG_ENTRIES = 80


ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "roll"},
                "turn": {"type": "integer", "minimum": 1},
                "bonus_color": {"enum": list(COLORS)},
            },
            "required": ["type", "turn"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_bonus"},
                "turn": {"type": "integer", "minimum": 1},
                "color": {"enum": list(COLORS)},
            },
            "required": ["type", "turn", "color"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_kitten"},
                "turn": {"type": "integer", "minimum": 1},
                "card": {"type": "string", "minLength": 1, "maxLength": 40},
                "cell": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": -40, "maximum": 40},
                    "minItems": 2,
                    "maxItems": 2,
                },
            },
            "required": ["type", "turn", "card", "cell"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_goal"},
                "turn": {"type": "integer", "minimum": 1},
                "card": {"type": "string", "minLength": 1, "maxLength": 40},
                "cell": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": -40, "maximum": 40},
                    "minItems": 2,
                    "maxItems": 2,
                },
                "dir": {"type": "integer", "minimum": 0, "maximum": 3},
            },
            "required": ["type", "turn", "card", "cell", "dir"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "swap_goal"},
                "turn": {"type": "integer", "minimum": 1},
                "card": {"type": "string", "minLength": 1, "maxLength": 40},
                "mode": {"enum": ["same", "down"]},
            },
            "required": ["type", "turn", "card", "mode"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "play_item"},
                "turn": {"type": "integer", "minimum": 1},
                "card": {"type": "string", "minLength": 1, "maxLength": 40},
                "target_player": {"type": "string", "minLength": 1, "maxLength": 80},
                "target_card": {"type": "string", "minLength": 1, "maxLength": 40},
                "own_card": {"type": "string", "minLength": 1, "maxLength": 40},
                "dir": {"type": "integer", "minimum": 0, "maximum": 3},
                "target_cell": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": -40, "maximum": 40},
                    "minItems": 2,
                    "maxItems": 2,
                },
                "color": {"enum": list(COLORS)},
            },
            "required": ["type", "turn", "card"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "cover_paw"},
                "turn": {"type": "integer", "minimum": 1},
                "cell": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": -40, "maximum": 40},
                    "minItems": 2,
                    "maxItems": 2,
                },
            },
            "required": ["type", "turn", "cell"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "end_turn"}, "turn": {"type": "integer", "minimum": 1}},
            "required": ["type", "turn"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "continue"}, "turn": {"type": "integer", "minimum": 1}},
            "required": ["type", "turn"],
            "additionalProperties": False,
        },
        {"type": "object", "properties": {"type": {"const": "play_again"}}, "required": ["type"], "additionalProperties": False},
    ],
}

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"oneOf": [{"type": "integer"}, {"type": "string", "minLength": 1, "maxLength": 80}]},
        "mode": {"enum": list(MODES)},
        "bidirectional": {"type": "boolean"},
    },
    "additionalProperties": False,
}

ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


# --- Card catalogue ------------------------------------------------------

def _pattern_code(colors: List[str]) -> str:
    return "".join("K" if color == BLACK else "O" for color in sorted(colors, key=lambda c: 0 if c == BLACK else 1))


def build_goal_cards() -> List[str]:
    cards: List[str] = []
    for level in LEVELS:
        for pattern in DATA["goal"]["patterns"][str(level)]:
            code = _pattern_code(pattern)
            for direction in DATA["goal"]["directions"]:
                cards.append(f"g{level}-{code}-{direction}")
    return cards


def build_kitten_cards() -> List[str]:
    cards: List[str] = []
    for color in COLORS:
        for index in range(int(DATA["kitten"][color])):
            cards.append(f"k-{color}-{index}")
    return cards


def build_item_cards() -> List[str]:
    cards: List[str] = []
    for item in DATA["items"]:
        for index in range(int(item["copies"])):
            cards.append(f"i-{item['id']}-{index}")
    return cards


GOAL_CARDS = tuple(build_goal_cards())
KITTEN_CARDS = tuple(build_kitten_cards())
ITEM_CARDS = tuple(build_item_cards())
ALL_CARDS = frozenset(GOAL_CARDS + KITTEN_CARDS + ITEM_CARDS)

ITEM_BY_ID: Dict[str, Dict] = {item["id"]: item for item in DATA["items"]}


def goal_level(card_id: str) -> int:
    return int(str(card_id)[1:].split("-", 1)[0])


def goal_pattern(card_id: str) -> Tuple[str, ...]:
    code = str(card_id).split("-")[1]
    return tuple(BLACK if letter == "K" else ORANGE for letter in code)


def goal_dir(card_id: str) -> int:
    return int(str(card_id).split("-")[2])


def goal_code(card_id: str) -> str:
    return str(card_id).split("-")[1]


def kitten_color(card_id: str) -> str:
    return str(card_id).split("-")[1]


def item_type(card_id: str) -> str:
    return "-".join(str(card_id).split("-")[1:-1])


def card_catalog() -> Dict:
    """Everything the browser needs to draw a card, so the data lives in one place."""
    goals = {}
    for card_id in GOAL_CARDS:
        goals[card_id] = {
            "level": goal_level(card_id),
            "cats": list(goal_pattern(card_id)),
            "dir": goal_dir(card_id),
        }
    items = {}
    for card_id in ITEM_CARDS:
        spec = ITEM_BY_ID[item_type(card_id)]
        items[card_id] = {
            "type": spec["id"],
            "name_zh": spec["name_zh"],
            "name_en": spec["name_en"],
            "kind": spec["kind"],
            "text_zh": spec["text_zh"],
            "text_en": spec["text_en"],
        }
    return {"goals": goals, "items": items, "colors": list(COLORS)}


CATALOG = card_catalog()


# --- Small helpers -------------------------------------------------------

def _as_tuple(value):
    return tuple(_as_tuple(item) for item in value) if isinstance(value, (list, tuple)) else value


def _json_random_state(rng: random.Random) -> List:
    version, numbers, gaussian = rng.getstate()
    return [version, list(numbers), gaussian]


def _rng(state: Dict) -> random.Random:
    rng = random.Random()
    rng.setstate(_as_tuple(state["rng_state"]))
    return rng


def _store_rng(state: Dict, rng: random.Random) -> None:
    state["rng_state"] = _json_random_state(rng)


def _shuffle(state: Dict, items: List) -> None:
    rng = _rng(state)
    rng.shuffle(items)
    _store_rng(state, rng)


def _randint(state: Dict, upper: int) -> int:
    rng = _rng(state)
    value = rng.randrange(upper)
    _store_rng(state, rng)
    return value


def _log(state: Dict, message: str) -> None:
    state["log"].append(message)
    if len(state["log"]) > MAX_LOG_ENTRIES:
        del state["log"][: len(state["log"]) - MAX_LOG_ENTRIES]


def _log_item(state: Dict, message: str) -> None:
    state["turn_flags"]["item_message"] = message
    _log(state, message)


def _name(state: Dict, player_id: str) -> str:
    return state["player_meta"].get(player_id, {}).get("name", player_id)


def _key(x: int, y: int) -> str:
    return f"{x},{y}"


def _coords(key: str) -> Tuple[int, int]:
    left, right = key.split(",", 1)
    return int(left), int(right)


def _current_player(state: Dict) -> Optional[str]:
    if state["stage"] in (STAGE_RESULT, STAGE_GAME_OVER):
        return None
    return state["turn_order"][state["turn_index"]]


def _reserve_cap(state: Dict) -> int:
    return RESERVE_MAX_DUEL if state["config"]["mode"] == MODE_DUEL else RESERVE_MAX


def _new_turn_flags() -> Dict:
    return {
        "rolled": False,
        "swapped": False,
        "bonus_pending": False,
        "no_paw_rule": False,
        "four_cat_empty": False,
        "free_item": None,
        "produced": False,
    }


# --- Board ---------------------------------------------------------------

def cell_face(state: Dict, key: str) -> Dict:
    """What the top card of a cell shows: cats, a paw print, a nest, or nothing."""
    entries = state["board"].get(key)
    if not entries:
        return {"kind": "empty", "cats": [], "card": None, "half": None}
    top = entries[-1]
    half = top["half"]
    card_id = top["card"]
    if half == "paws":
        return {"kind": "paw", "cats": [], "card": card_id, "half": half}
    if half == "nest":
        return {"kind": "nest", "cats": [], "card": card_id, "half": half}
    if half == "cats":
        return {"kind": "cat", "cats": list(goal_pattern(card_id)), "card": card_id, "half": half}
    tint = top.get("tint")
    color = tint or kitten_color(card_id)
    return {"kind": "cat", "cats": [color], "card": card_id, "half": half}


def _board_bounds(state: Dict) -> Tuple[int, int, int, int]:
    if not state["board"]:
        return 0, 0, 0, 0
    xs = [_coords(key)[0] for key in state["board"]]
    ys = [_coords(key)[1] for key in state["board"]]
    return min(xs), max(xs), min(ys), max(ys)


def _candidate_cells(state: Dict) -> List[str]:
    min_x, max_x, min_y, max_y = _board_bounds(state)
    keys = set(state["board"])
    for x in range(min_x - 1, max_x + 2):
        for y in range(min_y - 1, max_y + 2):
            keys.add(_key(x, y))
    return sorted(keys, key=lambda key: (_coords(key)[1], _coords(key)[0]))


def _has_cat_neighbour(state: Dict, key: str) -> bool:
    x, y = _coords(key)
    for dx, dy in NEIGHBOURS:
        if cell_face(state, _key(x + dx, y + dy))["kind"] == "cat":
            return True
    return False


def _paw_cells(state: Dict) -> List[str]:
    return [key for key in state["board"] if cell_face(state, key)["kind"] == "paw"]


def legal_kitten_cells(state: Dict, player_id: Optional[str] = None) -> List[str]:
    """Cells next to a cat, plus either exposed half of a four-cat goal under the coil."""
    flags = state["turn_flags"]
    cells: List[str] = []
    for key in _candidate_cells(state):
        face = cell_face(state, key)
        if flags["four_cat_empty"] and face["card"] in GOAL_CARDS and goal_level(face["card"]) == 4:
            cells.append(key)
        elif face["kind"] in ("empty", "paw", "nest") and _has_cat_neighbour(state, key):
            cells.append(key)
    nest = state.get("nest")
    if nest and (player_id or _current_player(state)) == nest["player"] and nest["cell"] in cells:
        return [nest["cell"]]
    return cells


def direction_axis(direction: Optional[int]) -> Optional[str]:
    """Up and down are the vertical axis, left and right the horizontal one."""
    if direction is None:
        return None
    return "vertical" if direction % 2 == 0 else "horizontal"


def _must_cover_nest(state: Dict, player_id: str) -> bool:
    nest = state.get("nest")
    return bool(
        nest and nest["player"] == player_id
        and state["players"][player_id]["reserve"]
        and nest["cell"] in legal_kitten_cells(state, player_id)
    )


def _allowed_goal_dirs(state: Dict) -> Tuple[int, ...]:
    """Rotation is free, but the first placement fixes the table's axis."""
    current = state["direction"]
    if current is None or state["config"]["bidirectional"]:
        return tuple(PAW_OFFSET)
    axis = current % 2
    return axis, axis + 2


def legal_goal_placements(state: Dict, player_id: Optional[str] = None, for_item: bool = False) -> List[Dict]:
    """Every (card, direction, anchor cell) the owner could lay right now."""
    stages = (STAGE_ACTION, STAGE_PREP, STAGE_CLEANUP) if for_item else (STAGE_ACTION,)
    if state["stage"] not in stages:
        return []
    flags = state["turn_flags"]
    if not flags["no_paw_rule"] and _paw_cells(state):
        return []
    owner = player_id or _current_player(state)
    if owner is None:
        return []
    if _must_cover_nest(state, owner):
        return []
    hand = state["players"][owner]["goals"]
    directions = _allowed_goal_dirs(state)
    cats = {
        key: face["cats"] for key in sorted(state["board"], key=lambda key: (_coords(key)[1], _coords(key)[0]))
        if (face := cell_face(state, key))["kind"] == "cat"
    }
    placements: List[Dict] = []
    for card_id in hand:
        wanted = sorted(goal_pattern(card_id))
        for direction in directions:
            dx, dy = PAW_OFFSET[direction]
            for key, first in cats.items():
                x, y = _coords(key)
                second = cats.get(_key(x + dx, y + dy))
                if second is None or sorted(first + second) != wanted:
                    continue
                placements.append({
                    "card": card_id,
                    "dir": direction,
                    "cells": [[x, y], [x + dx, y + dy]],
                })
    return placements


def legal_swaps(state: Dict, player_id: Optional[str] = None) -> List[Dict]:
    if state["stage"] != STAGE_ACTION or state["turn_flags"]["swapped"]:
        return []
    owner = player_id or _current_player(state)
    if owner is None:
        return []
    if _must_cover_nest(state, owner):
        return []
    swaps: List[Dict] = []
    for card_id in state["players"][owner]["goals"]:
        level = goal_level(card_id)
        if state["goal_piles"][str(level)]:
            swaps.append({"card": card_id, "mode": "same"})
        if level >= 3 and len(state["goal_piles"][str(level - 1)]) >= 2:
            swaps.append({"card": card_id, "mode": "down"})
    return swaps


def legal_cover_cells(state: Dict) -> List[str]:
    """Cleanup can cover any paw print, even one isolated by a covering item."""
    cells = _paw_cells(state)
    if len(cells) <= PAW_LIMIT:
        return []
    return sorted(cells, key=lambda key: (_coords(key)[1], _coords(key)[0]))


def _item_needs(item_id: str) -> Dict:
    """Which optional fields an item action must carry."""
    return {
        "matthew_nest": {"cell": True},
        "murphy_litter": {},
        "tesla_collar": {"goal": True},
        "galileo_disc": {"player": True, "card": True, "own": True},
        "oppenheimer_coil": {},
        "faraday_cage": {"player": True},
        "archimedes_crowbar": {"player": True, "card": True},
        "hawking_hole": {"player": True},
        "occam_razor": {"cell": True},
        "newton_wand": {},
        "skinner_bowl": {},
        "mendel_can": {"cell": True, "color": True},
        "lomonosov_pad": {"cell": True},
    }.get(item_id, {})


def legal_items(state: Dict, player_id: str) -> List[Dict]:
    """Item cards this player may play right now, with their target lists."""
    if player_id not in state["players"]:
        return []
    if state["stage"] not in (STAGE_ACTION, STAGE_PREP, STAGE_CLEANUP):
        return []
    if not ITEMS_ENABLED[state["config"]["mode"]]:
        return []
    player = state["players"][player_id]
    flags = state["turn_flags"]
    current = _current_player(state)
    own_turn = player_id == current
    if own_turn and state["stage"] == STAGE_ACTION and _must_cover_nest(state, player_id):
        return []
    used = state["item_used"].get(player_id) == state["turn"]
    options: List[Dict] = []
    for card_id in player["items"]:
        item_id = item_type(card_id)
        kind = ITEM_BY_ID[item_id]["kind"]
        free = flags["free_item"] == card_id and own_turn
        if kind != "instant" and (not own_turn or state["stage"] != STAGE_ACTION):
            continue
        if item_id == "tesla_collar" and own_turn:
            continue
        if used and not free:
            continue
        entry = {"card": card_id, "type": item_id, "kind": kind, "targets": {}}
        needs = _item_needs(item_id)
        if needs.get("cell"):
            if item_id == "matthew_nest":
                entry["targets"]["cells"] = [list(_coords(key)) for key in legal_kitten_cells(state, player_id)]
            elif item_id == "occam_razor":
                entry["targets"]["cells"] = [
                    list(_coords(key)) for key in sorted(state["board"])
                    if cell_face(state, key)["kind"] == "cat"
                ]
            elif item_id == "lomonosov_pad":
                entry["targets"]["cells"] = [list(_coords(key)) for key in sorted(state["board"])]
            elif item_id == "mendel_can":
                cells_by_color = {color: [] for color in COLORS}
                for key in sorted(state["board"]):
                    face = cell_face(state, key)
                    if face["half"] == "kitten":
                        other_color = BLACK if face["cats"] == [ORANGE] else ORANGE
                        cells_by_color[other_color].append(list(_coords(key)))
                entry["targets"]["cells_by_color"] = {color: cells for color, cells in cells_by_color.items() if cells}
        if needs.get("player"):
            entry["targets"]["players"] = [
                pid for pid in state["turn_order"]
                if not state["players"][pid]["finished"]
                and (pid != player_id or item_id in ("faraday_cage", "hawking_hole"))
                and (item_id != "hawking_hole" or state["players"][pid]["reserve"])
            ]
        if needs.get("card"):
            zone = "goals" if item_id == "galileo_disc" else "items"
            entry["targets"]["cards"] = {
                pid: [f"{zone}-{seat}-{index}" for index in range(len(state["players"][pid][zone]))]
                for seat, pid in enumerate(state["turn_order"])
                if pid in entry["targets"]["players"] and state["players"][pid][zone]
            }
            entry["targets"]["players"] = list(entry["targets"]["cards"])
            if not entry["targets"]["players"]:
                continue
        if needs.get("own"):
            entry["targets"]["mine"] = list(player["goals"])
            if not player["goals"]:
                continue
        if needs.get("goal"):
            entry["targets"]["goals"] = legal_goal_placements(state, player_id, for_item=True)
            if not entry["targets"]["goals"]:
                continue
        if needs.get("cell") and not (entry["targets"].get("cells") or entry["targets"].get("cells_by_color")):
            continue
        if needs.get("player") and not entry["targets"]["players"]:
            continue
        options.append(entry)
    return options


# --- Dice and the reserve ------------------------------------------------

def dice_count(state: Dict, player_id: str) -> int:
    return dice_breakdown(state, player_id)["count"]


def dice_breakdown(state: Dict, player_id: str) -> Dict:
    """Why the next roll is the size it is, so the table can say it out loud."""
    player = state["players"][player_id]
    cap = _reserve_cap(state)
    slots = max(0, cap - len(player["reserve"]))
    goal_cap = len(player["goals"])
    first_turn = state["turn"] == 1
    die_cap = 1 if first_turn else DICE_COUNT
    before_penalty = min(slots, goal_cap, die_cap)
    penalty = int(player.get("dice_penalty", 0))
    return {
        "slots": slots,
        "cap": cap,
        "goal_cap": goal_cap,
        "first_turn": first_turn,
        "die_cap": die_cap,
        "before_penalty": before_penalty,
        "penalty": penalty,
        "count": max(0, before_penalty - penalty),
    }


def _draw_kitten(state: Dict, color: str) -> Optional[str]:
    pile = state["kitten_piles"][color]
    if not pile:
        state["deck_out"] = color
        return None
    card_id = pile.pop(0)
    if not pile:
        state["deck_out"] = color
    return card_id


def _refill_reserve(state: Dict, player_id: str, faces: List[str], source: str) -> List[str]:
    reserve = state["players"][player_id]["reserve"]
    drawn: List[str] = []
    for color in faces:
        card_id = _draw_kitten(state, color)
        if card_id is not None:
            reserve.append(card_id)
            drawn.append(color)
        if state["deck_out"] is not None:
            break
    state["turn_flags"]["reserve_draw"] = {
        "player": player_id, "source": source, "requested": len(faces), "drawn": len(drawn),
    }
    return drawn


def _check_deck_out(state: Dict) -> bool:
    color = state["deck_out"]
    if color is None:
        return False
    _log(state, f"{'橘猫' if color == ORANGE else '黑猫'}牌堆已经摸空，游戏立刻结束。")
    _finalize(state)
    return True


def _draw_item(state: Dict) -> Optional[str]:
    if not state["item_pile"]:
        return None
    return state["item_pile"].pop(0)


def _roll_dice(state: Dict, count: int) -> List[str]:
    return [DICE_FACES[_randint(state, len(DICE_FACES))] for _ in range(count)]


def _triple_color(reserve: List[str]) -> Optional[str]:
    for color in COLORS:
        if sum(1 for card in reserve if kitten_color(card) == color) >= 3:
            return color
    return None


# --- Turn flow -----------------------------------------------------------

def _reset_turn(state: Dict) -> None:
    state["turn_flags"] = _new_turn_flags()
    state["last_roll"] = []


def _next_turn_index(state: Dict, *, include_current: bool = True) -> Optional[int]:
    order = state["turn_order"]
    for offset in range(1, len(order) + int(include_current)):
        index = (state["turn_index"] + offset) % len(order)
        candidate = order[index]
        if state["players"][candidate]["finished"]:
            continue
        if state["final_round"] and candidate not in state["final_pending"]:
            continue
        return index
    return None


def _start_turn(state: Dict) -> None:
    index = _next_turn_index(state)
    if index is None:
        _finalize(state)
        return
    state["turn_index"] = index
    state["turn"] += 1
    _reset_turn(state)
    state["stage"] = STAGE_PREP
    state["continue_ready"] = []


def _finish_turn(state: Dict, player_id: str) -> None:
    flags = state["turn_flags"]
    state["last_result"] = {
        "player": player_id,
        "turn": state["turn"],
        "seq": state["seq"],
        "rolled": list(state["last_roll"]),
        "placed_kittens": int(flags.get("placed_kittens", 0)),
        "placed_goals": [entry["card"] for entry in state["placed"] if entry["turn"] == state["turn"]],
        "swapped": bool(flags["swapped"]),
        "direction": state["direction"],
        "paws": len(_paw_cells(state)),
    }
    state["seq"] += 1
    nest = state.get("nest")
    if nest and nest["player"] == player_id:
        state["nest"] = None
    state["idle_turns"] = 0 if flags["produced"] else state["idle_turns"] + 1
    if state["idle_turns"] >= state["player_count"]:
        _log(state, "一整轮没有任何人改变场上的局面，游戏结束。")
        _finalize(state)
        return
    if state["final_round"]:
        pending = state["final_pending"]
        triggered_here = any(
            entry["turn"] == state["turn"] and state["players"][entry["owner"]]["finish_order"] == 1
            for entry in state["placed"]
        )
        if player_id in pending and not triggered_here:
            pending.remove(player_id)
        if not pending:
            _finalize(state)
            return
    state["stage"] = STAGE_RESULT
    state["continue_ready"] = []


def _remaining_cats(state: Dict, player_id: str) -> int:
    return sum(goal_level(card) for card in state["players"][player_id]["goals"])


def _finalize(state: Dict) -> None:
    order = state["turn_order"]
    finished = [pid for pid in order if state["players"][pid]["finished"]]
    finished.sort(key=lambda pid: state["players"][pid]["finish_order"])
    rest = [pid for pid in order if pid not in finished]
    rest.sort(key=lambda pid: (_remaining_cats(state, pid), order.index(pid)))
    ranking = finished + rest
    state["ranking"] = ranking
    state["winner"] = ranking[0] if ranking else None
    state["stage"] = STAGE_GAME_OVER
    state["game_over"] = True
    state["rematch_ready"] = []
    state["continue_ready"] = []
    if state["winner"]:
        _log(state, f"{_name(state, state['winner'])} 赢得这一局。")
    state["last_result"] = state.get("last_result")


def _check_finish(state: Dict, player_id: str) -> None:
    player = state["players"][player_id]
    if player["goals"] or player["finished"]:
        return
    player["finished"] = True
    player["finish_order"] = len([pid for pid in state["turn_order"] if state["players"][pid]["finished"]])
    _log(state, f"{_name(state, player_id)} 打完了全部目标牌！")
    if not state["final_round"]:
        state["final_round"] = True
        state["final_pending"] = [
            pid for pid in state["turn_order"]
            if pid != player_id and not state["players"][pid]["finished"]
        ]
        _log(state, "其余玩家各获得最后一个补偿回合。")
    elif player_id in state["final_pending"]:
        state["final_pending"].remove(player_id)


# --- Action application --------------------------------------------------

def _place_on_board(state: Dict, key: str, card_id: str, half: str) -> None:
    nest = state.get("nest")
    if nest and nest["cell"] == key:
        state["nest"] = None
    state["board"].setdefault(key, []).append({"card": card_id, "half": half})


def _apply_roll(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    flags = state["turn_flags"]
    if flags["rolled"]:
        return "you already rolled this turn"
    dice = dice_breakdown(state, player_id)
    faces = _roll_dice(state, dice["count"])
    flags["rolled"] = True
    if dice["before_penalty"]:
        player["dice_penalty"] = 0
    drawn = _refill_reserve(state, player_id, faces, "roll")
    flags["reserve_draw"]["dice"] = dice
    state["last_roll"] = drawn
    _log(state, f"{_name(state, player_id)} 计划补 {len(faces)} 张储备小猫，实际补了 {len(drawn)} 张。")
    if _check_deck_out(state):
        return None
    triple = _triple_color(player["reserve"]) if drawn else None
    if triple:
        flags["triple"] = True
        if ITEMS_ENABLED[state["config"]["mode"]]:
            card_id = _draw_item(state)
            if card_id:
                player["items"].append(card_id)
                _log(state, f"{_name(state, player_id)} 凑成同色三连，奖励一张道具牌。")
        else:
            flags["bonus_pending"] = True
            _log(state, f"{_name(state, player_id)} 凑成同色三连，可以再拿一张任意颜色的小猫牌。")
            return None
    state["stage"] = STAGE_ACTION
    return None


def _apply_take_bonus(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    if not state["turn_flags"]["bonus_pending"]:
        return "no bonus is waiting"
    state["turn_flags"]["bonus_pending"] = False
    _refill_reserve(state, player_id, [action["color"]], "take_bonus")
    if _check_deck_out(state):
        return None
    _log(state, f"{_name(state, player_id)} 用同色三连的奖励多拿了一张{'橘猫' if action['color'] == ORANGE else '黑猫'}。")
    state["stage"] = STAGE_ACTION
    return None


def _apply_place_kitten(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    card_id = action["card"]
    if card_id not in player["reserve"]:
        return "that kitten card is not in your reserve"
    key = _key(action["cell"][0], action["cell"][1])
    if key not in legal_kitten_cells(state, player_id):
        return "that cell cannot take a kitten card"
    player["reserve"].remove(card_id)
    _place_on_board(state, key, card_id, "kitten")
    state["turn_flags"]["produced"] = True
    state["turn_flags"]["placed_kittens"] = int(state["turn_flags"].get("placed_kittens", 0)) + 1
    _log(state, f"{_name(state, player_id)} 在 {key} 放下一张{'橘猫' if kitten_color(card_id) == ORANGE else '黑猫'}。")
    return None


def _apply_place_goal(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    card_id = action["card"]
    direction = action["dir"]
    if card_id not in player["goals"]:
        return "that goal card is not in your hand"
    if direction not in _allowed_goal_dirs(state):
        return "that placement does not match the table axis"
    anchor = _key(action["cell"][0], action["cell"][1])
    matches = [
        entry for entry in legal_goal_placements(state, player_id)
        if entry["card"] == card_id and entry["dir"] == direction
        and _key(entry["cells"][0][0], entry["cells"][0][1]) == anchor
    ]
    if not matches:
        return "those two cells do not match this goal card"
    dx, dy = PAW_OFFSET[direction]
    x, y = _coords(anchor)
    paw_key = _key(x + dx, y + dy)
    player["goals"].remove(card_id)
    _place_on_board(state, anchor, card_id, "cats")
    _place_on_board(state, paw_key, card_id, "paws")
    state["placed"].append({
        "card": card_id,
        "owner": player_id,
        "turn": state["turn"],
        "dir": direction,
        "cells": [[x, y], [x + dx, y + dy]],
    })
    if state["direction"] is None:
        state["direction"] = direction
        _log(state, f"第一张目标牌定下了方向：{DIR_NAMES[direction]}。")
    state["turn_flags"]["produced"] = True
    _log(state, f"{_name(state, player_id)} 打出目标牌 {card_id}。")
    _check_finish(state, player_id)
    return None


def _apply_swap(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    card_id = action["card"]
    if card_id not in player["goals"]:
        return "that goal card is not in your hand"
    options = [entry for entry in legal_swaps(state, player_id) if entry["card"] == card_id and entry["mode"] == action["mode"]]
    if not options:
        return "that swap is not available"
    level = goal_level(card_id)
    player["goals"].remove(card_id)
    state["goal_piles"][str(level)].append(card_id)
    gained: List[str] = []
    if action["mode"] == "same":
        gained.append(state["goal_piles"][str(level)].pop(0))
    else:
        lower = state["goal_piles"][str(level - 1)]
        gained.extend([lower.pop(0), lower.pop(0)])
    player["goals"].extend(gained)
    state["turn_flags"]["swapped"] = True
    _log(state, f"{_name(state, player_id)} 更换了 {len(gained)} 张目标牌。")
    return None


def _shielded(state: Dict, player_id: str, target_id: str) -> bool:
    if target_id == player_id:
        return False
    player = state["players"][target_id]
    if player.get("shield", 0) > 0:
        player["shield"] -= 1
        return True
    return False


def _apply_item(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    card_id = action["card"]
    if card_id not in player["items"]:
        return "that item card is not in your hand"
    options = [entry for entry in legal_items(state, player_id) if entry["card"] == card_id]
    if not options:
        return "that item card cannot be played right now"
    entry = options[0]
    kind = item_type(card_id)
    needs = _item_needs(kind)
    target_player = action.get("target_player")
    target_card = action.get("target_card")
    target_cell = action.get("target_cell")
    own_card = action.get("own_card")
    color = action.get("color")
    if needs.get("player"):
        if target_player not in entry["targets"].get("players", []):
            return "that player cannot be targeted"
    if needs.get("card"):
        choices = entry["targets"]["cards"].get(target_player, [])
        if target_card not in choices:
            return "that card cannot be targeted"
        zone = "goals" if kind == "galileo_disc" else "items"
        target_card = state["players"][target_player][zone][choices.index(target_card)]
    if needs.get("own") and own_card not in entry["targets"].get("mine", []):
        return "you do not hold that goal card"
    if needs.get("color") and color not in entry["targets"]["cells_by_color"]:
        return "that colour is not available"
    if needs.get("cell"):
        cells = entry["targets"]["cells_by_color"][color] if needs.get("color") else entry["targets"]["cells"]
        if target_cell not in cells:
            return "that cell cannot be targeted"
    if needs.get("goal"):
        placements = entry["targets"].get("goals", [])
        match = [
            item for item in placements
            if item["card"] == target_card
            and target_cell
            and item["cells"][0] == [target_cell[0], target_cell[1]]
            and ("dir" not in action or item["dir"] == action["dir"])
        ]
        if not match:
            return "that goal card cannot be forced out there"
        placement = match[0]

    player["items"].remove(card_id)
    if state["turn_flags"]["free_item"] == card_id:
        state["turn_flags"]["free_item"] = None
    else:
        state["item_used"][player_id] = state["turn"]
    if kind == "matthew_nest":
        key = _key(target_cell[0], target_cell[1])
        _place_on_board(state, key, card_id, "nest")
        index = _next_turn_index(state, include_current=False)
        following = state["turn_order"][index] if index is not None else None
        state["nest"] = {"cell": key, "player": following} if following else None
        state["turn_flags"]["produced"] = True
        _log_item(state, f"{_name(state, player_id)} 放下了马太的猫窝，下一名玩家必须先在这里放小猫。")
        return None
    if kind == "murphy_litter":
        player["shield"] = int(player.get("shield", 0)) + 1
        _log_item(state, f"{_name(state, player_id)} 摆好了墨菲的猫砂盆，挡住别人下一张针对自己的道具牌。")
        return None
    if kind == "newton_wand":
        state["turn_flags"]["no_paw_rule"] = True
        _log_item(state, f"{_name(state, player_id)} 挥动牛顿的逗猫棒，本回合放置目标牌不用先盖脚印。")
        return None
    if kind == "oppenheimer_coil":
        state["turn_flags"]["four_cat_empty"] = True
        _log_item(state, f"{_name(state, player_id)} 启动奥本海默的线圈，本回合可以把小猫放到四猫牌的两半上。")
        return None
    if kind == "skinner_bowl":
        faces = _roll_dice(state, 1)
        drawn = _refill_reserve(state, player_id, faces, kind)
        state["last_roll"].extend(drawn)
        _log_item(state, f"{_name(state, player_id)} 用斯金纳的猫碗补了 {len(drawn)} 张储备小猫。")
        _check_deck_out(state)
        return None
    if kind == "faraday_cage":
        if _shielded(state, player_id, target_player):
            _log_item(state, f"{_name(state, target_player)} 的墨菲的猫砂盆挡下了法拉第的猫笼。")
            return None
        state["players"][target_player]["dice_penalty"] = int(state["players"][target_player].get("dice_penalty", 0)) + 1
        _log_item(state, f"{_name(state, player_id)} 用法拉第的猫笼让 {_name(state, target_player)} 下次补储备时少投一颗骰子。")
        return None
    if kind == "hawking_hole":
        if _shielded(state, player_id, target_player):
            _log_item(state, f"{_name(state, target_player)} 的墨菲的猫砂盆挡下了霍金的老鼠洞。")
            return None
        victim = state["players"][target_player]
        faces = _roll_dice(state, len(victim["reserve"]))
        victim["reserve"].clear()
        drawn = _refill_reserve(state, target_player, faces, kind)
        _log_item(state, f"{_name(state, player_id)} 用霍金的老鼠洞替 {_name(state, target_player)} 重抽了 {len(drawn)}/{len(faces)} 张储备小猫。")
        _check_deck_out(state)
        return None
    if kind == "occam_razor":
        key = _key(target_cell[0], target_cell[1])
        _place_on_board(state, key, card_id, "paws")
        state["turn_flags"]["produced"] = True
        _log_item(state, f"{_name(state, player_id)} 用奥卡姆的剃毛刀把 {key} 变成了脚印。")
        return None
    if kind == "lomonosov_pad":
        key = _key(target_cell[0], target_cell[1])
        already_paw = cell_face(state, key)["kind"] == "paw"
        if not already_paw:
            state["turn_flags"]["produced"] = True
        _place_on_board(state, key, card_id, "paws")
        result = "脚印数不变" if already_paw else "那里变成脚印"
        _log_item(state, f"{_name(state, player_id)} 用罗蒙诺索夫的抓板盖住了 {key}，{result}。")
        return None
    if kind == "mendel_can":
        key = _key(target_cell[0], target_cell[1])
        state["turn_flags"]["produced"] = True
        state["board"][key][-1]["tint"] = color
        _log_item(state, f"{_name(state, player_id)} 用孟德尔的猫罐头把 {key} 的猫改成了{'橘猫' if color == ORANGE else '黑猫'}。")
        return None
    if kind == "galileo_disc":
        if _shielded(state, player_id, target_player):
            _log_item(state, f"{_name(state, target_player)} 的墨菲的猫砂盆挡下了伽利略的逗猫盘。")
            return None
        other = state["players"][target_player]
        player["goals"].remove(own_card)
        other["goals"].remove(target_card)
        other["goals"].append(own_card)
        player["goals"].append(target_card)
        _log_item(state, f"{_name(state, player_id)} 用伽利略的逗猫盘和 {_name(state, target_player)} 互换了一张目标牌。")
        return None
    if kind == "archimedes_crowbar":
        if _shielded(state, player_id, target_player):
            _log_item(state, f"{_name(state, target_player)} 的墨菲的猫砂盆挡下了阿基米德的撬棍。")
            return None
        other = state["players"][target_player]
        other["items"].remove(target_card)
        player["items"].append(target_card)
        state["turn_flags"]["free_item"] = target_card
        _log_item(state, f"{_name(state, player_id)} 用阿基米德的撬棍拿走了 {_name(state, target_player)} 的一张道具牌。")
        return None
    if kind == "tesla_collar":
        direction = placement["dir"]
        dx, dy = PAW_OFFSET[direction]
        x, y = placement["cells"][0]
        player["goals"].remove(target_card)
        _place_on_board(state, _key(x, y), target_card, "cats")
        _place_on_board(state, _key(x + dx, y + dy), target_card, "paws")
        state["placed"].append({
            "card": target_card,
            "owner": player_id,
            "turn": state["turn"],
            "dir": direction,
            "cells": [[x, y], [x + dx, y + dy]],
        })
        if state["direction"] is None:
            state["direction"] = direction
        state["turn_flags"]["produced"] = True
        _log_item(state, f"{_name(state, player_id)} 用特斯拉的项圈在别人的回合强行打出了一张目标牌。")
        _check_finish(state, player_id)
        return None
    return "that item card is not implemented"


def _apply_cover_paw(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    key = _key(action["cell"][0], action["cell"][1])
    if key not in legal_cover_cells(state):
        return "that paw print cannot be covered"
    faces = _roll_dice(state, 1)
    state["last_roll"] = list(state["last_roll"]) + faces
    card_id = _draw_kitten(state, faces[0])
    if card_id is not None:
        _place_on_board(state, key, card_id, "kitten")
    if _check_deck_out(state):
        return None
    state["turn_flags"]["produced"] = True
    _log(state, f"{_name(state, player_id)} 投骰子拿了一张{'橘猫' if faces[0] == ORANGE else '黑猫'}，盖住了 {key} 的脚印。")
    return None


def _apply_end_turn(state: Dict, player_id: str) -> Optional[str]:
    if _must_cover_nest(state, player_id):
        return "place a kitten on the nest first"
    if state["stage"] == STAGE_ACTION and legal_cover_cells(state):
        state["stage"] = STAGE_CLEANUP
        _log(state, f"场上脚印超过 {PAW_LIMIT} 个，必须先投骰子盖掉多出来的脚印。")
        return None
    if state["stage"] not in (STAGE_ACTION, STAGE_CLEANUP):
        return "you cannot end the turn right now"
    if state["stage"] == STAGE_CLEANUP and legal_cover_cells(state):
        return "cover the excess paw prints first"
    _finish_turn(state, player_id)
    return None


# --- Setup ---------------------------------------------------------------

def _deal(state: Dict) -> None:
    count = state["player_count"]
    plan = DATA["deal"][str(count)]
    for index, pid in enumerate(state["turn_order"]):
        hand: List[str] = []
        for level in (4, 3, 2):
            for _ in range(int(plan[str(level)])):
                hand.append(state["goal_piles"][str(level)].pop(0))
        if index == 0:
            for _ in range(int(plan["start_bonus"])):
                hand.append(state["goal_piles"]["2"].pop(0))
        state["players"][pid]["goals"] = hand
        if ITEMS_ENABLED[state["config"]["mode"]]:
            for _ in range(INITIAL_ITEMS):
                card_id = _draw_item(state)
                if card_id:
                    state["players"][pid]["items"].append(card_id)
    faces = _roll_dice(state, 1)
    first = _draw_kitten(state, faces[0])
    if first is not None:
        _place_on_board(state, _key(0, 0), first, "kitten")
    _log(state, f"发牌完成：每人 {len(state['players'][state['turn_order'][0]]['goals'])} 张目标牌，场上先放一只{'橘猫' if faces[0] == ORANGE else '黑猫'}。")


def _fresh_state(config: Dict, players: List[Dict]) -> Dict:
    cfg = {} if config is None else copy.deepcopy(config)
    if not CONFIG_VALIDATOR.is_valid(cfg):
        raise ValueError("invalid Entropy Cats configuration")
    if len(players) not in (2, 3, 4):
        raise ValueError("Entropy Cats requires 2-4 players")
    ordered = sorted(players, key=lambda player: player.get("seat", 0))
    ids = [player["player_id"] for player in ordered]
    if len(set(ids)) != len(ids) or any(not isinstance(pid, str) or not pid for pid in ids):
        raise ValueError("player IDs must be unique nonempty strings")
    rng = random.Random(cfg.get("seed"))
    mode = cfg.get("mode", MODE_STANDARD)
    state = {
        "game_id": EntropyCatsGame.game_id,
        "version": 1,
        "config": {"mode": mode, "bidirectional": bool(cfg.get("bidirectional", False))},
        "rng_state": _json_random_state(rng),
        "turn_order": ids,
        "player_count": len(ids),
        "player_meta": {player["player_id"]: copy.deepcopy(player) for player in ordered},
        "players": {
            pid: {
                "goals": [],
                "reserve": [],
                "items": [],
                "shield": 0,
                "dice_penalty": 0,
                "finished": False,
                "finish_order": 0,
            }
            for pid in ids
        },
        "kitten_piles": {color: [] for color in COLORS},
        "goal_piles": {str(level): [] for level in LEVELS},
        "item_pile": [],
        "board": {},
        "placed": [],
        "direction": None,
        "nest": None,
        "turn": 1,
        "turn_index": 0,
        "stage": STAGE_PREP,
        "turn_flags": _new_turn_flags(),
        "last_roll": [],
        "last_result": None,
        "continue_ready": [],
        "rematch_ready": [],
        "item_used": {},
        "idle_turns": 0,
        "final_round": False,
        "final_pending": [],
        "deck_out": None,
        "game_over": False,
        "winner": None,
        "ranking": [],
        "seq": 0,
        "log": [],
    }
    for color in COLORS:
        state["kitten_piles"][color] = [card for card in KITTEN_CARDS if kitten_color(card) == color]
        _shuffle(state, state["kitten_piles"][color])
    for level in LEVELS:
        state["goal_piles"][str(level)] = [card for card in GOAL_CARDS if goal_level(card) == level]
        _shuffle(state, state["goal_piles"][str(level)])
    state["item_pile"] = list(ITEM_CARDS)
    _shuffle(state, state["item_pile"])
    _deal(state)
    return state


def _reset_for_rematch(state: Dict) -> None:
    keep = {
        "game_id": state["game_id"],
        "version": state["version"],
        "config": state["config"],
        "rng_state": state["rng_state"],
        "turn_order": state["turn_order"],
        "player_count": state["player_count"],
        "player_meta": state["player_meta"],
    }
    fresh = _fresh_state(state["config"], [state["player_meta"][pid] for pid in state["turn_order"]])
    state.clear()
    state.update(fresh)
    for key in keep:
        state[key] = keep[key]
    _log(state, "重新洗牌开局。")


# --- Bot -----------------------------------------------------------------
# A placement planner rather than a random mover: it lays goal cards the moment
# the board allows it and seeds the board with kittens that complete a card it holds.

def _bot_best_kitten(state: Dict, bot_id: str) -> Optional[Tuple[str, str]]:
    """The reserve card and cell that best set up a goal card the bot holds."""
    player = state["players"][bot_id]
    cells = legal_kitten_cells(state)
    if not player["reserve"] or not cells:
        return None
    offsets = [PAW_OFFSET[direction] for direction in _allowed_goal_dirs(state)]
    best: Optional[Tuple[int, str, str]] = None
    for card_id in player["reserve"]:
        for key in cells:
            score = 0
            x, y = _coords(key)
            for dx, dy in offsets:
                face = cell_face(state, _key(x + dx, y + dy))
                if face["kind"] != "cat":
                    continue
                for goal_id in player["goals"]:
                    wanted = sorted(goal_pattern(goal_id))
                    if sorted(face["cats"] + [kitten_color(card_id)]) == wanted:
                        score += 10
                    elif kitten_color(card_id) in face["cats"]:
                        score += 2
            if best is None or score > best[0]:
                best = (score, card_id, key)
    if best is None:
        return None
    return best[1], best[2]


def _bot_choose_action(state: Dict, bot_id: str) -> Optional[Dict]:
    player = state["players"][bot_id]
    stage = state["stage"]
    turn = state["turn"]
    if stage == STAGE_PREP:
        if state["turn_flags"]["bonus_pending"]:
            counts = {color: sum(1 for card in player["reserve"] if kitten_color(card) == color) for color in COLORS}
            color = max(COLORS, key=lambda item: counts[item])
            return {"type": "take_bonus", "turn": turn, "color": color}
        return {"type": "roll", "turn": turn}
    if stage == STAGE_CLEANUP:
        cells = legal_cover_cells(state)
        if cells:
            x, y = _coords(cells[0])
            return {"type": "cover_paw", "turn": turn, "cell": [x, y]}
        return {"type": "end_turn", "turn": turn}
    if stage != STAGE_ACTION:
        return None
    placements = legal_goal_placements(state, bot_id)
    if placements:
        best = max(placements, key=lambda entry: goal_level(entry["card"]))
        return {
            "type": "place_goal",
            "turn": turn,
            "card": best["card"],
            "cell": best["cells"][0],
            "dir": best["dir"],
        }
    pick = _bot_best_kitten(state, bot_id)
    if pick:
        x, y = _coords(pick[1])
        return {"type": "place_kitten", "turn": turn, "card": pick[0], "cell": [x, y]}
    swaps = legal_swaps(state, bot_id)
    if swaps:
        return {"type": "swap_goal", "turn": turn, "card": swaps[0]["card"], "mode": swaps[0]["mode"]}
    for entry in legal_items(state, bot_id):
        kind = entry["type"]
        targets = entry["targets"]
        if kind in ("newton_wand", "oppenheimer_coil", "murphy_litter", "skinner_bowl"):
            return {"type": "play_item", "turn": turn, "card": entry["card"]}
        if kind == "mendel_can":
            color, cells = next(iter(targets["cells_by_color"].items()))
            return {
                "type": "play_item",
                "turn": turn,
                "card": entry["card"],
                "target_cell": cells[0],
                "color": color,
            }
        if kind in ("occam_razor", "lomonosov_pad") and targets.get("cells"):
            return {"type": "play_item", "turn": turn, "card": entry["card"], "target_cell": targets["cells"][0]}
        if kind == "faraday_cage":
            target = next((pid for pid in targets["players"] if pid != bot_id), None)
            if target:
                return {"type": "play_item", "turn": turn, "card": entry["card"], "target_player": target}
    return {"type": "end_turn", "turn": turn}


# --- Saved state ---------------------------------------------------------

def _validate_saved_state(state: Dict) -> None:
    def require(condition: bool) -> None:
        if not condition:
            raise ValueError("invalid Entropy Cats saved state")

    try:
        require(isinstance(state, dict) and state["game_id"] == "entropy_cats" and state["version"] == 1)
        order = state["turn_order"]
        require(isinstance(order, list) and len(order) in (2, 3, 4))
        require(len(set(order)) == len(order) and all(isinstance(pid, str) and pid for pid in order))
        require(set(state["players"]) == set(order) and set(state["player_meta"]) == set(order))
        require(state["player_count"] == len(order))
        require(CONFIG_VALIDATOR.is_valid(state["config"]))
        require(state["config"]["mode"] in MODES and type(state["config"]["bidirectional"]) is bool)
        require(state["stage"] in (STAGE_PREP, STAGE_ACTION, STAGE_CLEANUP, STAGE_RESULT, STAGE_GAME_OVER))
        require(type(state["game_over"]) is bool and state["game_over"] == (state["stage"] == STAGE_GAME_OVER))
        require(type(state["turn"]) is int and state["turn"] >= 1)
        require(type(state["turn_index"]) is int and 0 <= state["turn_index"] < len(order))
        require(state["winner"] is None or state["winner"] in order)
        require(isinstance(state["log"], list) and all(isinstance(line, str) for line in state["log"]))
        require(state["direction"] is None or state["direction"] in (0, 1, 2, 3))
        require(type(state["seq"]) is int and state["seq"] >= 0)
        require(type(state["idle_turns"]) is int and state["idle_turns"] >= 0)
        flags = state["turn_flags"]
        require(isinstance(flags, dict))
        for field in ("rolled", "swapped", "bonus_pending", "no_paw_rule", "four_cat_empty", "produced"):
            require(type(flags[field]) is bool)
        require(flags["free_item"] is None or flags["free_item"] in ITEM_CARDS)
        require(state["deck_out"] is None or state["deck_out"] in COLORS)
        require(type(state["final_round"]) is bool)
        require(isinstance(state["placed"], list))
        for placement in state["placed"]:
            require(placement["card"] in GOAL_CARDS and placement["owner"] in order)
            require(type(placement["turn"]) is int and placement["turn"] >= 1)
            require(type(placement["dir"]) is int and placement["dir"] in PAW_OFFSET)
            require(isinstance(placement["cells"], list) and len(placement["cells"]) == 2)
            for cell in placement["cells"]:
                require(isinstance(cell, list) and len(cell) == 2 and all(type(value) is int for value in cell))
        require(isinstance(state["last_roll"], list) and all(color in COLORS for color in state["last_roll"]))
        require(state["last_result"] is None or isinstance(state["last_result"], dict))
        require(isinstance(state["item_used"], dict))
        require(all(pid in order and type(turn) is int for pid, turn in state["item_used"].items()))
        require(isinstance(state["board"], dict))
        for key, entries in state["board"].items():
            require(isinstance(key, str) and "," in key)
            require(_key(*_coords(key)) == key)
            require(isinstance(entries, list) and entries)
            for entry in entries:
                card_id, half = entry["card"], entry["half"]
                require(half in ("kitten", "cats", "paws", "nest"))
                if half == "kitten":
                    require(card_id in KITTEN_CARDS)
                elif half == "cats":
                    require(card_id in GOAL_CARDS)
                elif half == "nest":
                    require(card_id in ITEM_CARDS and item_type(card_id) == "matthew_nest")
                else:
                    require(card_id in GOAL_CARDS or card_id in ITEM_CARDS)
                require("tint" not in entry or (half == "kitten" and entry["tint"] in COLORS))
        nest = state.get("nest")
        require(nest is None or (
            isinstance(nest, dict) and nest["player"] in order
            and nest["cell"] in state["board"] and cell_face(state, nest["cell"])["kind"] == "nest"
        ))
        for color in COLORS:
            pile = state["kitten_piles"][color]
            require(isinstance(pile, list) and all(card in KITTEN_CARDS and kitten_color(card) == color for card in pile))
        for level in LEVELS:
            pile = state["goal_piles"][str(level)]
            require(isinstance(pile, list) and all(card in GOAL_CARDS and goal_level(card) == level for card in pile))
        require(isinstance(state["item_pile"], list) and all(card in ITEM_CARDS for card in state["item_pile"]))
        for pid in order:
            player = state["players"][pid]
            require(isinstance(state["player_meta"][pid], dict))
            require(isinstance(player["goals"], list) and all(card in GOAL_CARDS for card in player["goals"]))
            require(isinstance(player["reserve"], list) and all(card in KITTEN_CARDS for card in player["reserve"]))
            require(isinstance(player["items"], list) and all(card in ITEM_CARDS for card in player["items"]))
            require(type(player["finished"]) is bool)
            for field in ("shield", "dice_penalty", "finish_order"):
                require(type(player[field]) is int and player[field] >= 0)
        for field in ("continue_ready", "rematch_ready", "final_pending", "ranking"):
            require(isinstance(state[field], list) and set(state[field]) <= set(order))
            require(len(set(state[field])) == len(state[field]))
        _rng(state)
    except (KeyError, TypeError, IndexError, AttributeError, OverflowError, ValueError) as error:
        if isinstance(error, ValueError) and str(error).startswith("invalid Entropy Cats"):
            raise
        raise ValueError("invalid Entropy Cats saved state") from error


# --- Game module ---------------------------------------------------------

class EntropyCatsGame:
    game_id = "entropy_cats"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
    )
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        return _fresh_state(config, players)

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["stage"] == STAGE_GAME_OVER:
            if player_id in state["rematch_ready"]:
                return []
            return [] if state["player_meta"].get(player_id, {}).get("is_bot", False) else ["play_again"]
        if state["stage"] == STAGE_RESULT:
            return [] if player_id in state["continue_ready"] else ["continue"]
        actions: List[str] = []
        current = _current_player(state)
        if legal_items(state, player_id):
            actions.append("play_item")
        if state["stage"] == STAGE_PREP and current == player_id:
            if state["turn_flags"]["bonus_pending"]:
                actions.append("take_bonus")
            elif not state["turn_flags"]["rolled"]:
                actions.append("roll")
            return actions
        if state["stage"] == STAGE_CLEANUP and current == player_id:
            if legal_cover_cells(state):
                actions.append("cover_paw")
            else:
                actions.append("end_turn")
            return actions
        if state["stage"] == STAGE_ACTION:
            if current == player_id:
                if state["players"][player_id]["reserve"] and legal_kitten_cells(state):
                    actions.append("place_kitten")
                if legal_goal_placements(state, player_id):
                    actions.append("place_goal")
                if legal_swaps(state, player_id):
                    actions.append("swap_goal")
                if not _must_cover_nest(state, player_id):
                    actions.append("end_turn")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not ACTION_VALIDATOR.is_valid(action):
            return [], "invalid action schema"
        if player_id not in state["players"]:
            return [], "player not found"
        action_type = action["type"]
        if action_type != "play_again" and action.get("turn") != state["turn"]:
            return [], "stale turn"
        if action_type not in EntropyCatsGame.get_legal_actions(state, player_id):
            return [], "action unavailable in this stage"

        if action_type == "play_again":
            state["rematch_ready"].append(player_id)
            if len(state["rematch_ready"]) >= _rematch_target(state):
                _reset_for_rematch(state)
            return [], None
        if action_type == "continue":
            state["continue_ready"].append(player_id)
            if len(state["continue_ready"]) == len(state["turn_order"]):
                _start_turn(state)
            return [], None

        if action_type == "roll":
            return [], _apply_roll(state, player_id, action)
        if action_type == "take_bonus":
            return [], _apply_take_bonus(state, player_id, action)
        if action_type == "place_kitten":
            return [], _apply_place_kitten(state, player_id, action)
        if action_type == "place_goal":
            return [], _apply_place_goal(state, player_id, action)
        if action_type == "swap_goal":
            return [], _apply_swap(state, player_id, action)
        if action_type == "play_item":
            return [], _apply_item(state, player_id, action)
        if action_type == "cover_paw":
            return [], _apply_cover_paw(state, player_id, action)
        if action_type == "end_turn":
            return [], _apply_end_turn(state, player_id)
        return [], "unknown action"

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        reveal_all = state["stage"] == STAGE_GAME_OVER
        board_view = []
        for key in sorted(state["board"], key=lambda item: (_coords(item)[1], _coords(item)[0])):
            face = cell_face(state, key)
            x, y = _coords(key)
            board_view.append({
                "x": x,
                "y": y,
                "kind": face["kind"],
                "cats": list(face["cats"]),
                "card": face["card"],
                "half": face["half"],
                "stack": len(state["board"][key]),
            })
        players_view = []
        for index, pid in enumerate(state["turn_order"]):
            player = state["players"][pid]
            meta = state["player_meta"][pid]
            mine = pid == viewer_id
            players_view.append({
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", index),
                "is_bot": bool(meta.get("is_bot", False)),
                "is_you": mine,
                "goal_count": len(player["goals"]),
                "goal_cats": sum(goal_level(card) for card in player["goals"]),
                "goals": list(player["goals"]) if (mine or reveal_all) else None,
                "reserve": list(player["reserve"]),
                "item_count": len(player["items"]),
                "items": list(player["items"]) if mine else None,
                "shield": int(player.get("shield", 0)),
                "finished": bool(player["finished"]),
                "is_current": pid == _current_player(state),
                "ready": pid in state["continue_ready"] or pid in state["rematch_ready"],
            })
        piles = {}
        for level in LEVELS:
            pile = state["goal_piles"][str(level)]
            piles[str(level)] = {"count": len(pile), "top": pile[0] if pile else None}
        kittens = {}
        for color in COLORS:
            pile = state["kitten_piles"][color]
            kittens[color] = {"count": len(pile), "top": pile[0] if pile else None}
        return copy.deepcopy({
            "game_id": EntropyCatsGame.game_id,
            "stage": state["stage"],
            "turn": state["turn"],
            "mode": state["config"]["mode"],
            "bidirectional": state["config"]["bidirectional"],
            "you": viewer_id,
            "current_player": _current_player(state),
            "direction": state["direction"],
            "direction_name": DIR_NAMES[state["direction"]] if state["direction"] is not None else None,
            "direction_axis": direction_axis(state["direction"]),
            "players": players_view,
            "board": board_view,
            "goal_piles": piles,
            "kitten_piles": kittens,
            "item_pile_count": len(state["item_pile"]),
            "placed": [
                {
                    "card": entry["card"],
                    "owner": entry["owner"],
                    "turn": entry["turn"],
                    "dir": entry["dir"],
                    "cells": [list(cell) for cell in entry["cells"]],
                }
                for entry in state["placed"]
            ],
            "last_roll": list(state["last_roll"]),
            "last_result": state["last_result"],
            "turn_flags": {
                **state["turn_flags"],
                "free_item": state["turn_flags"]["free_item"] if viewer_id == _current_player(state) else None,
            },
            "dice_count": dice_count(state, _current_player(state)) if _current_player(state) else 0,
            "dice_breakdown": dice_breakdown(state, _current_player(state)) if _current_player(state) else None,
            "paw_count": len(_paw_cells(state)),
            "paw_limit": PAW_LIMIT,
            "reserve_cap": _reserve_cap(state),
            "final_round": state["final_round"],
            "final_pending": list(state["final_pending"]),
            "deck_out": state["deck_out"],
            "continue_ready": list(state["continue_ready"]),
            "rematch_ready": list(state["rematch_ready"]),
            "game_over": state["game_over"],
            "winner": state["winner"],
            "ranking": list(state["ranking"]),
            "legal_actions": EntropyCatsGame.get_legal_actions(state, viewer_id),
            "legal_kitten_cells": [list(_coords(key)) for key in legal_kitten_cells(state, viewer_id)]
            if state["stage"] == STAGE_ACTION and _current_player(state) == viewer_id else [],
            "nest": dict(state["nest"]) if state.get("nest") else None,
            "legal_goal_placements": legal_goal_placements(state, viewer_id)
            if _current_player(state) == viewer_id else [],
            "legal_swaps": legal_swaps(state, viewer_id) if _current_player(state) == viewer_id else [],
            "legal_cover_cells": [list(_coords(key)) for key in legal_cover_cells(state)]
            if state["stage"] == STAGE_CLEANUP and _current_player(state) == viewer_id else [],
            "legal_items": legal_items(state, viewer_id),
            "catalog": CATALOG,
            "log": list(state["log"]),
        })

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        if state["stage"] == STAGE_GAME_OVER:
            return None
        if state["stage"] == STAGE_RESULT:
            return None if bot_id in state["continue_ready"] else {"type": "continue", "turn": state["turn"]}
        if _current_player(state) != bot_id:
            # Off turn a bot only reaches for an instant item it can play blind.
            for entry in legal_items(state, bot_id):
                if entry["type"] == "murphy_litter":
                    return {"type": "play_item", "turn": state["turn"], "card": entry["card"]}
            return None
        return _bot_choose_action(state, bot_id)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        restored = copy.deepcopy(payload)
        _validate_saved_state(restored)
        return restored


def _rematch_target(state: Dict) -> int:
    humans = [
        pid for pid in state["turn_order"]
        if not state["player_meta"].get(pid, {}).get("is_bot", False)
    ]
    return max(1, len(humans))


__all__ = [
    "ACTION_SCHEMA",
    "BLACK",
    "COLORS",
    "CONFIG_SCHEMA",
    "DIR_NAMES",
    "GOAL_CARDS",
    "ITEM_CARDS",
    "KITTEN_CARDS",
    "MODE_DUEL",
    "MODE_NO_ITEMS",
    "MODE_STANDARD",
    "MODES",
    "ORANGE",
    "PAW_LIMIT",
    "PAW_OFFSET",
    "STAGE_ACTION",
    "STAGE_CLEANUP",
    "STAGE_GAME_OVER",
    "STAGE_PREP",
    "STAGE_RESULT",
    "EntropyCatsGame",
    "build_goal_cards",
    "build_item_cards",
    "build_kitten_cards",
    "cell_face",
    "dice_breakdown",
    "dice_count",
    "direction_axis",
    "goal_dir",
    "goal_level",
    "goal_pattern",
    "kitten_color",
    "legal_cover_cells",
    "legal_goal_placements",
    "legal_items",
    "legal_kitten_cells",
    "legal_swaps",
]
