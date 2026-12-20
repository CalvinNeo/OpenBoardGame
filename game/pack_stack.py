"""Pack & Stack (搬家达人) — a 3D cargo-packing game by Bernd Eisenstein.

Each round every player rolls five colour-coded dice to receive wooden cargo
bars (size 1-5), drafts one truck from another player's revealed offer (or the
face-down deck), then packs the bars into the truck's loading volume.  Empty
truck space costs 1 point per unit cube, cargo left outside costs 2 points per
unit cube, and the lowest penalty of the round earns 10 bonus points.  The game
ends after a round in which somebody has no points left.

Digital adaptation: the real-time truck grab becomes a rotating turn order, and
the draw pile stays hidden.  Everything else follows the printed rules.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks


ASSETS = Path(__file__).resolve().parent / "assets" / "pack_stack"
_PIECES = json.loads((ASSETS / "pieces.json").read_text(encoding="utf-8"))
_TRUCKS = json.loads((ASSETS / "trucks.json").read_text(encoding="utf-8"))

ROWS = int(_TRUCKS["rows"])
COLS = int(_TRUCKS["cols"])

TRUCKS: Dict[str, Dict] = {}
TRUCK_IDS: List[str] = []
for _raw in _TRUCKS["trucks"]:
    _cells = sum(row.count("#") for row in _raw["mask"])
    TRUCKS[_raw["id"]] = {
        "id": _raw["id"],
        "height": int(_raw["height"]),
        "mask": list(_raw["mask"]),
        "cells": _cells,
        "capacity": _cells * int(_raw["height"]),
    }
    TRUCK_IDS.append(_raw["id"])

SIZES: List[int] = [int(entry["size"]) for entry in _PIECES["sizes"]]
DICE_FACES: Dict[int, List[int]] = {int(entry["size"]): [int(value) for value in entry["faces"]] for entry in _PIECES["sizes"]}
PIECE_COLORS: Dict[int, str] = {int(entry["size"]): entry["color"] for entry in _PIECES["sizes"]}
PIECE_SUPPLY: Dict[int, int] = {int(entry["size"]): int(entry["supply"]) for entry in _PIECES["sizes"]}
STARTING_POINTS = int(_PIECES["starting_points"])
ROUND_BONUS = int(_PIECES["round_bonus"])

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"type": "integer"},
        "starting_points": {"type": "integer", "enum": [40, 75, 100]},
    },
    "additionalProperties": False,
}

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["pick_truck", "place", "move", "remove", "undo", "clear", "done_loading", "next_round", "confirm_end"]},
        "step": {"type": "integer"},
        "id": {"type": "integer", "minimum": 1},
        "source": {"enum": ["offer", "deck"]},
        "owner": {"type": "string"},
        "truck": {"type": "string"},
        "size": {"type": "integer", "minimum": 1, "maximum": 5},
        "row": {"type": "integer", "minimum": 0, "maximum": ROWS - 1},
        "col": {"type": "integer", "minimum": 0, "maximum": COLS - 1},
        "axis": {"enum": ["x", "y", "z"]},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}

_AXES = ("x", "y", "z")


# ---------------------------------------------------------------- truck geometry


def truck_view(truck_id: str) -> Dict:
    truck = TRUCKS[truck_id]
    return {"id": truck_id, "height": truck["height"], "mask": list(truck["mask"]), "capacity": truck["capacity"]}


def piece_cells(piece: Dict) -> List[Tuple[int, int, int]]:
    """Unit cubes (row, col, level) occupied by a placed piece."""
    size, row, col, axis, level = piece["size"], piece["row"], piece["col"], piece["axis"], piece["level"]
    if axis == "x":
        return [(row, col + offset, level) for offset in range(size)]
    if axis == "y":
        return [(row + offset, col, level) for offset in range(size)]
    return [(row, col, level + offset) for offset in range(size)]


def column_heights(truck_id: str, placements: List[Dict]) -> List[List[int]]:
    """Filled height of every column; blocked cells report -1."""
    mask = TRUCKS[truck_id]["mask"]
    heights = [[-1 if mask[row][col] != "#" else 0 for col in range(COLS)] for row in range(ROWS)]
    for piece in placements:
        for row, col, level in piece_cells(piece):
            heights[row][col] = max(heights[row][col], level + 1)
    return heights


def find_level(truck_id: str, placements: List[Dict], size: int, row: int, col: int, axis: str) -> Optional[int]:
    """Level a piece would rest on, or None when the placement is illegal.

    Columns are filled from the floor up, so a horizontal bar needs every cell
    underneath it at the same height and an upright bar needs a single column
    with enough headroom.
    """
    truck = TRUCKS[truck_id]
    mask = truck["mask"]
    heights = column_heights(truck_id, placements)
    if axis == "z":
        if not (0 <= row < ROWS and 0 <= col < COLS) or mask[row][col] != "#":
            return None
        level = heights[row][col]
        return level if level + size <= truck["height"] else None
    cells = []
    for offset in range(size):
        r = row + (offset if axis == "y" else 0)
        c = col + (offset if axis == "x" else 0)
        if not (0 <= r < ROWS and 0 <= c < COLS) or mask[r][c] != "#":
            return None
        cells.append((r, c))
    level = heights[cells[0][0]][cells[0][1]]
    if any(heights[r][c] != level for r, c in cells):
        return None
    return level if level + 1 <= truck["height"] else None


def legal_placements(truck_id: str, placements: List[Dict], size: int) -> List[Dict]:
    found = []
    for row in range(ROWS):
        for col in range(COLS):
            for axis in _AXES:
                level = find_level(truck_id, placements, size, row, col, axis)
                if level is not None:
                    found.append({"size": size, "row": row, "col": col, "axis": axis, "level": level})
    return found


def remaining_counts(cargo: List[int], placements: List[Dict]) -> List[int]:
    left = list(cargo)
    for piece in placements:
        left[piece["size"] - 1] -= 1
    return left


def score_load(truck_id: str, cargo: List[int], placements: List[Dict]) -> Dict:
    capacity = TRUCKS[truck_id]["capacity"]
    loaded = sum(piece["size"] for piece in placements)
    left = remaining_counts(cargo, placements)
    leftover_volume = sum(size * count for size, count in zip(SIZES, left))
    empty = capacity - loaded
    return {
        "truck": truck_id,
        "capacity": capacity,
        "loaded": loaded,
        "empty": empty,
        "leftover_pieces": sum(left),
        "leftover_volume": leftover_volume,
        "leftover": list(left),
        "penalty": empty + 2 * leftover_volume,
    }


# ---------------------------------------------------------------- round flow


def _round_rng(state: Dict, salt: str = "") -> random.Random:
    seed = state["config"].get("seed")
    if seed is None:
        return random.Random()
    return random.Random(f"{seed}:{state['round']}:{salt}")


def _bot_rng(state: Dict, bot_id: str, salt: str) -> random.Random:
    # bot_seed keeps a bot's packing plan stable between its own moves without
    # exposing anything to the public view.
    seed = state["config"].get("seed", state.get("bot_seed", 0))
    return random.Random(f"{seed}:{state['round']}:{bot_id}:{salt}")


def _draw_cards(state: Dict, count: int, rng: random.Random) -> List[str]:
    drawn = []
    for _ in range(count):
        if not state["deck"]:
            if not state["discard"]:
                break
            state["deck"].extend(state["discard"])
            state["discard"].clear()
            rng.shuffle(state["deck"])
        drawn.append(state["deck"].pop())
    return drawn


def _begin_round(state: Dict, rng: random.Random) -> None:
    order = state["turn_order"]
    cards_each = 2 if len(order) <= 4 else 1
    state["offers"] = {}
    for player_id in order:
        rolls = [rng.choice(DICE_FACES[size]) for size in SIZES]
        state["dice"][player_id] = rolls
        state["cargo"][player_id] = list(rolls)
        state["offers"][player_id] = _draw_cards(state, cards_each, rng)
    start = state["start_index"] % len(order)
    state["pick_order"] = order[start:] + order[:start]
    state["pick_turn"] = 0
    state["trucks"] = {player_id: None for player_id in order}
    state["placements"] = {player_id: [] for player_id in order}
    state["done"] = []
    state["ready"] = []
    state["round_result"] = None
    state["phase"] = "pick"


def pick_options(state: Dict, player_id: str) -> List[Dict]:
    """Legal truck choices for the current picker."""
    last = state["pick_turn"] >= len(state["pick_order"]) - 1
    offers = []
    for owner in state["turn_order"]:
        if owner == player_id:
            continue
        for truck_id in state["offers"].get(owner, []):
            offers.append({"source": "offer", "owner": owner, "truck": truck_id})
    deck_ready = bool(state["deck"] or state["discard"])
    if last:
        if deck_ready:
            return [{"source": "deck", "owner": None, "truck": None}]
        if offers:
            return offers
        return [{"source": "offer", "owner": player_id, "truck": truck_id} for truck_id in state["offers"].get(player_id, [])]
    options = list(offers)
    if deck_ready:
        options.append({"source": "deck", "owner": None, "truck": None})
    return options


def _apply_pick(state: Dict, player_id: str, action: Dict, rng: random.Random) -> Optional[str]:
    options = pick_options(state, player_id)
    source = action.get("source")
    if source == "deck":
        if not any(option["source"] == "deck" for option in options):
            return "You cannot draw from the deck now"
        if not state["deck"]:
            state["deck"].extend(state["discard"])
            state["discard"].clear()
            rng.shuffle(state["deck"])
        truck_id = state["deck"].pop()
    elif source == "offer":
        owner = action.get("owner")
        truck_id = action.get("truck")
        if not any(option["source"] == "offer" and option["owner"] == owner and option["truck"] == truck_id for option in options):
            return "That truck is not available"
        state["offers"][owner].remove(truck_id)
    else:
        return "Choose a truck"
    state["trucks"][player_id] = truck_id
    state["pick_turn"] += 1
    if state["pick_turn"] >= len(state["pick_order"]):
        for owner, remaining in state["offers"].items():
            state["discard"].extend(remaining)
            remaining.clear()
        state["phase"] = "load"
    return None


def columns_supported(truck_id: str, placements: List[Dict]) -> bool:
    """True when every column is filled from the floor up without gaps or overlaps."""
    mask = TRUCKS[truck_id]["mask"]
    levels: Dict[Tuple[int, int], List[int]] = {}
    for piece in placements:
        for row, col, level in piece_cells(piece):
            levels.setdefault((row, col), []).append(level)
    for row in range(ROWS):
        for col in range(COLS):
            if mask[row][col] != "#":
                continue
            found = sorted(levels.get((row, col), []))
            if found != list(range(len(found))):
                return False
    return True


def _apply_move(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    placements = state["placements"][player_id]
    truck_id = state["trucks"].get(player_id)
    index = next((i for i, piece in enumerate(placements) if piece["id"] == action.get("id")), None)
    if index is None or not truck_id:
        return "That bar is no longer on the truck"
    piece = placements[index]
    row, col, axis = action.get("row"), action.get("col"), action.get("axis")
    if axis not in _AXES or not isinstance(row, int) or not isinstance(col, int):
        return "Invalid placement"
    others = placements[:index] + placements[index + 1:]
    if not columns_supported(truck_id, others):
        return "Another bar is resting on that one"
    level = find_level(truck_id, others, piece["size"], row, col, axis)
    if level is None:
        return "That bar does not fit there"
    placements[index] = {"id": piece["id"], "size": piece["size"], "row": row, "col": col, "axis": axis, "level": level}
    return None


def _apply_remove(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    placements = state["placements"][player_id]
    truck_id = state["trucks"].get(player_id)
    index = next((i for i, piece in enumerate(placements) if piece["id"] == action.get("id")), None)
    if index is None or not truck_id:
        return "That bar is no longer on the truck"
    others = placements[:index] + placements[index + 1:]
    if not columns_supported(truck_id, others):
        return "Another bar is resting on that one"
    placements.pop(index)
    return None


def _apply_place(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    truck_id = state["trucks"].get(player_id)
    if not truck_id:
        return "You do not have a truck yet"
    size, row, col, axis = action.get("size"), action.get("row"), action.get("col"), action.get("axis")
    if size not in SIZES or axis not in _AXES or not isinstance(row, int) or not isinstance(col, int):
        return "Invalid placement"
    if remaining_counts(state["cargo"][player_id], state["placements"][player_id])[size - 1] <= 0:
        return "No piece of that size left"
    level = find_level(truck_id, state["placements"][player_id], size, row, col, axis)
    if level is None:
        return "That piece does not fit there"
    state["piece_seq"] += 1
    state["placements"][player_id].append({
        "id": state["piece_seq"], "size": size, "row": row, "col": col, "axis": axis, "level": level,
    })
    return None


def _score_round(state: Dict) -> None:
    result = {}
    for player_id in state["turn_order"]:
        detail = score_load(state["trucks"][player_id], state["cargo"][player_id], state["placements"][player_id])
        result[player_id] = detail
    best = min(entry["penalty"] for entry in result.values())
    for player_id in state["turn_order"]:
        entry = result[player_id]
        entry["bonus"] = ROUND_BONUS if entry["penalty"] == best else 0
        entry["delta"] = entry["bonus"] - entry["penalty"]
        before = state["points"][player_id]
        state["points"][player_id] = max(0, before + entry["delta"])
        entry["points_before"] = before
        entry["points_after"] = state["points"][player_id]
    state["round_result"] = result
    state["round_history"].append({"round": state["round"], "players": copy.deepcopy(result)})
    state["ready"] = []
    if any(points <= 0 for points in state["points"].values()):
        top = max(state["points"].values())
        state["winners"] = [player_id for player_id in state["turn_order"] if state["points"][player_id] == top]
        state["phase"] = "final_review"
    else:
        state["phase"] = "round_end"


# ---------------------------------------------------------------- packing AI


def _placement_cost(truck_id: str, placements: List[Dict], option: Dict) -> float:
    """Lower is better: keep the loading surface flat and low."""
    mask = TRUCKS[truck_id]["mask"]
    heights = column_heights(truck_id, placements + [option])
    rough = 0
    wells = 0
    for row in range(ROWS):
        for col in range(COLS):
            if mask[row][col] != "#":
                continue
            height = heights[row][col]
            neighbours = []
            for d_row, d_col in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                next_row, next_col = row + d_row, col + d_col
                if 0 <= next_row < ROWS and 0 <= next_col < COLS and mask[next_row][next_col] == "#":
                    neighbours.append(heights[next_row][next_col])
                    if (d_row, d_col) in ((0, 1), (1, 0)):
                        rough += abs(height - heights[next_row][next_col])
            if neighbours and height + 1 < min(neighbours):
                wells += min(neighbours) - height - 1
    return rough * 3 + wells * 2 + option["level"] * 2


def _greedy_pack(truck_id: str, order: List[int], rng: random.Random) -> List[Dict]:
    placements: List[Dict] = []
    for size in order:
        options = legal_placements(truck_id, placements, size)
        if not options:
            continue
        chosen = min(options, key=lambda option: (_placement_cost(truck_id, placements, option), rng.random()))
        placements.append(chosen)
    return placements


def pack_truck(truck_id: str, cargo: List[int], rng: random.Random, tries: int = 24) -> List[Dict]:
    """Best-effort packing: greedy placement over several piece orders."""
    sizes: List[int] = []
    for index, count in enumerate(cargo):
        sizes.extend([index + 1] * int(count))
    if not sizes:
        return []
    best: List[Dict] = []
    best_volume = -1
    for attempt in range(max(1, tries)):
        order = sorted(sizes, reverse=True)
        if attempt:
            for _ in range(rng.randint(1, 3)):
                left = rng.randrange(len(order))
                right = min(len(order) - 1, max(0, left + rng.choice([-2, -1, 1, 2])))
                order[left], order[right] = order[right], order[left]
        plan = _greedy_pack(truck_id, order, rng)
        volume = sum(piece["size"] for piece in plan)
        if volume > best_volume:
            best_volume = volume
            best = plan
    return best


def _estimated_penalty(truck_id: str, cargo: List[int], rng: random.Random, tries: int) -> int:
    return score_load(truck_id, cargo, pack_truck(truck_id, cargo, rng, tries=tries))["penalty"]


def _choose_truck(state: Dict, bot_id: str) -> Dict:
    options = pick_options(state, bot_id)
    rng = _bot_rng(state, bot_id, "pick")
    cargo = state["cargo"][bot_id]
    best_key = None
    best_option = options[0]
    for option in options:
        if option["source"] == "offer":
            penalty = _estimated_penalty(option["truck"], cargo, rng, tries=4)
            key = (penalty, 0)
        else:
            sample = rng.sample(TRUCK_IDS, min(5, len(TRUCK_IDS)))
            penalties = [_estimated_penalty(truck_id, cargo, rng, tries=3) for truck_id in sample]
            key = (sum(penalties) / len(penalties), 1)
        if best_key is None or key < best_key:
            best_key = key
            best_option = option
    return best_option


_PLAN_CACHE: Dict[Tuple, List[Dict]] = {}


def _bot_plan(state: Dict, bot_id: str, truck_id: str, cargo: List[int]) -> List[Dict]:
    key = (state["config"].get("seed", state.get("bot_seed", 0)), state["round"], bot_id, truck_id, tuple(cargo))
    plan = _PLAN_CACHE.get(key)
    if plan is None:
        if len(_PLAN_CACHE) >= 512:
            _PLAN_CACHE.clear()
        plan = pack_truck(truck_id, cargo, _bot_rng(state, bot_id, "load"), tries=16)
        _PLAN_CACHE[key] = plan
    return plan


def _next_placement(state: Dict, bot_id: str) -> Optional[Dict]:
    truck_id = state["trucks"][bot_id]
    cargo = state["cargo"][bot_id]
    placed = state["placements"][bot_id]
    plan = _bot_plan(state, bot_id, truck_id, cargo)
    index = len(placed)
    if index < len(plan):
        candidate = plan[index]
        if find_level(truck_id, placed, candidate["size"], candidate["row"], candidate["col"], candidate["axis"]) is not None:
            return candidate
    left = remaining_counts(cargo, placed)
    for size in sorted(SIZES, reverse=True):
        if left[size - 1] <= 0:
            continue
        options = legal_placements(truck_id, placed, size)
        if options:
            return options[0]
    return None


# ---------------------------------------------------------------- game module


def _prepare_reopen_config(config: Dict) -> Dict:
    # Play Again must deal fresh trucks and cargo instead of replaying the seed.
    config.pop("seed", None)
    return config


class PackStackGame:
    game_id = "pack_stack"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        prepare_reopen_config=_prepare_reopen_config,
        notify_confirmed_end=True,
    )
    min_players = 3
    max_players = 6
    supported_player_counts = (3, 4, 5, 6)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Pack & Stack needs a valid configuration")
        if not PackStackGame.min_players <= len(players) <= PackStackGame.max_players:
            raise ValueError("Pack & Stack needs 3-6 players")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        rng = random.Random(config.get("seed"))
        deck = list(TRUCK_IDS)
        rng.shuffle(deck)
        bot_seed = rng.getrandbits(32)
        order = [player["player_id"] for player in players]
        state = {
            "game_id": PackStackGame.game_id,
            "config": config,
            "player_meta": copy.deepcopy(players),
            "turn_order": order,
            "round": 1,
            "phase": "pick",
            "step": 0,
            "start_index": 0,
            "bot_seed": bot_seed,
            "pick_order": [],
            "pick_turn": 0,
            "deck": deck,
            "discard": [],
            "offers": {},
            "trucks": {},
            "cargo": {},
            "dice": {},
            "placements": {},
            "piece_seq": 0,
            "done": [],
            "ready": [],
            "points": {player_id: int(config.get("starting_points", STARTING_POINTS)) for player_id in order},
            "round_result": None,
            "round_history": [],
            "winners": [],
            "game_over": False,
        }
        _begin_round(state, rng)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["points"]:
            return []
        phase = state["phase"]
        if phase == "pick":
            return ["pick_truck"] if state["pick_order"][state["pick_turn"]] == player_id else []
        if phase == "load":
            if player_id in state["done"]:
                return []
            actions = ["place"]
            if state["placements"][player_id]:
                actions.extend(["move", "remove", "undo", "clear"])
            actions.append("done_loading")
            return actions
        if phase in ("round_end", "final_review"):
            if player_id in state["ready"]:
                return []
            return ["next_round" if phase == "round_end" else "confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if action["step"] != state["step"] or action["type"] not in PackStackGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        kind = action["type"]
        error = None
        if kind == "pick_truck":
            error = _apply_pick(state, player_id, action, rng or _round_rng(state, "pick"))
        elif kind == "place":
            error = _apply_place(state, player_id, action)
        elif kind == "move":
            error = _apply_move(state, player_id, action)
        elif kind == "remove":
            error = _apply_remove(state, player_id, action)
        elif kind == "undo":
            state["placements"][player_id].pop()
        elif kind == "clear":
            state["placements"][player_id] = []
        elif kind == "done_loading":
            state["done"].append(player_id)
            if len(state["done"]) == len(state["turn_order"]):
                _score_round(state)
        elif kind == "next_round":
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["turn_order"]):
                state["round"] += 1
                state["start_index"] = (state["start_index"] + 1) % len(state["turn_order"])
                _begin_round(state, rng or _round_rng(state, "round"))
        elif kind == "confirm_end":
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["turn_order"]):
                state["phase"] = "game_over"
                state["game_over"] = True
        if error:
            return [], error
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        picker = None
        if state["phase"] == "pick":
            picker = state["pick_order"][state["pick_turn"]]
        players = []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            players.append({
                **copy.deepcopy(meta),
                "points": state["points"][player_id],
                "dice": list(state["dice"][player_id]),
                "cargo": list(state["cargo"][player_id]),
                "offers": list(state["offers"].get(player_id, [])),
                "truck": state["trucks"].get(player_id),
                "placements": copy.deepcopy(state["placements"].get(player_id, [])),
                "done": player_id in state["done"],
                "ready": player_id in state["ready"],
            })
        return {
            "game_id": PackStackGame.game_id,
            "config": {"starting_points": int(state["config"].get("starting_points", STARTING_POINTS)), "bonus": ROUND_BONUS},
            "round": state["round"],
            "phase": state["phase"],
            "step": state["step"],
            "you": viewer_id,
            "legal_actions": PackStackGame.get_legal_actions(state, viewer_id),
            "current_picker": picker,
            "pick_order": list(state["pick_order"]),
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "cards_per_player": 2 if len(state["turn_order"]) <= 4 else 1,
            "trucks": {truck_id: truck_view(truck_id) for truck_id in TRUCK_IDS},
            "pieces": [{"size": size, "color": PIECE_COLORS[size], "faces": list(DICE_FACES[size])} for size in SIZES],
            "players": players,
            "round_result": copy.deepcopy(state["round_result"]),
            "round_history": copy.deepcopy(state["round_history"]),
            "winners": list(state["winners"]),
            "game_over": state["game_over"],
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = PackStackGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        step = state["step"]
        phase = state["phase"]
        if phase == "pick":
            choice = _choose_truck(state, bot_id)
            action = {"type": "pick_truck", "step": step, "source": choice["source"]}
            if choice["source"] == "offer":
                action["owner"] = choice["owner"]
                action["truck"] = choice["truck"]
            return action
        if phase == "load":
            candidate = _next_placement(state, bot_id)
            if candidate is None:
                return {"type": "done_loading", "step": step}
            return {
                "type": "place", "step": step, "size": candidate["size"],
                "row": candidate["row"], "col": candidate["col"], "axis": candidate["axis"],
            }
        if phase == "round_end":
            return {"type": "next_round", "step": step}
        if phase == "final_review":
            return {"type": "confirm_end", "step": step}
        return None

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)


__all__ = [
    "ACTION_SCHEMA", "COLS", "CONFIG_SCHEMA", "DICE_FACES", "PIECE_COLORS", "PIECE_SUPPLY",
    "ROUND_BONUS", "ROWS", "SIZES", "STARTING_POINTS", "TRUCKS", "TRUCK_IDS", "PackStackGame",
    "column_heights", "columns_supported", "find_level", "legal_placements", "pack_truck", "pick_options",
    "piece_cells", "remaining_counts", "score_load", "truck_view",
]
