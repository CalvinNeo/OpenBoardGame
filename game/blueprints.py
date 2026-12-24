"""Blueprints (Yves Tourigny, Z-Man Games, 2013).

Three rounds of hidden dice drafting. Every player builds a six-dice building
on a private 3x3 blueprint behind a screen. When the round ends all buildings
are revealed, the four materials score in their own way, the blueprint bonus
is checked, and award and prize cards are handed out. Only award and prize
cards are victory points.

Rule sources: the official rulebook text (Z-Man Games, 2013) and the published
designer / player clarifications. Choices the rulebook leaves open are listed
in ``designs/task275.md``.
"""

from __future__ import annotations

import copy
import json
import random
from collections import Counter
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks


GAME_ID = "blueprints"
CATALOG = json.loads(
    (Path(__file__).parent / "assets" / GAME_ID / "blueprints.json").read_text(encoding="utf-8")
)

GRID_SIZE = 3
MATERIALS: Tuple[str, ...] = tuple(item["id"] for item in CATALOG["materials"])
MATERIAL_INFO = {item["id"]: item for item in CATALOG["materials"]}
DICE_PER_MATERIAL = int(CATALOG["dice_per_material"])
POOL_BY_PLAYERS = {int(key): int(value) for key, value in CATALOG["pool_by_players"].items()}
PICKS_PER_ROUND = int(CATALOG["picks_per_round"])
ROUNDS = int(CATALOG["rounds"])
BLUEPRINT_BONUS = int(CATALOG["blueprint_bonus"])
WOOD_PER_ADJACENT = int(CATALOG["wood_per_adjacent"])
RECYCLED_SCORES = [int(value) for value in CATALOG["recycled_scores"]]
STONE_SCORES = [int(value) for value in CATALOG["stone_scores"]]
AWARD_POINTS = {key: int(value) for key, value in CATALOG["awards"].items()}
AWARD_RANKS = {int(key): list(value) for key, value in CATALOG["award_ranks"].items()}
PRIZES = [item["id"] for item in CATALOG["prizes"]]
PRIZE_POINTS = {item["id"]: int(item["points"]) for item in CATALOG["prizes"]}
BLUEPRINTS = {item["id"]: item for item in CATALOG["blueprints"]}
BLUEPRINT_IDS = [item["id"] for item in CATALOG["blueprints"]]
AWARD_ORDER = ("gold", "silver", "bronze")

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"seed": {"type": "integer"}},
    "additionalProperties": False,
}

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["draft", "discard", "next_round", "confirm_end"]},
        "step": {"type": "integer"},
        "die": {"type": "integer", "minimum": 0},
        "cell": {"type": ["string", "null"]},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


def _public_bot_action(action: Dict) -> Dict:
    """Buildings are hidden, so a bot's placement never leaves the server."""
    public = {"type": action.get("type")}
    if "die" in action:
        public["die"] = action["die"]
    return public


def parse_cell(key: object) -> Optional[Tuple[int, int]]:
    if not isinstance(key, str):
        return None
    parts = key.split(",")
    if len(parts) != 2:
        return None
    try:
        row, col = int(parts[0]), int(parts[1])
    except ValueError:
        return None
    if 0 <= row < GRID_SIZE and 0 <= col < GRID_SIZE:
        return row, col
    return None


def empty_building() -> List[List[List[Dict]]]:
    return [[[] for _ in range(GRID_SIZE)] for _ in range(GRID_SIZE)]


def blueprint_grid(blueprint_id: str) -> List[List[int]]:
    return BLUEPRINTS[blueprint_id]["grid"]


def all_dice(building: List[List[List[Dict]]]) -> Iterator[Tuple[int, int, int, Dict]]:
    """Yield ``(row, col, level, die)`` with ``level`` starting at 1."""
    for row in range(GRID_SIZE):
        for col in range(GRID_SIZE):
            for level, die in enumerate(building[row][col], start=1):
                yield row, col, level, die


def legal_cells(grid: List[List[int]], building: List[List[List[Dict]]], value: int) -> List[str]:
    """Spaces a die of this value may go on: an empty open space or a stack
    whose top die shows an equal or lower value. Hatched spaces stay closed."""
    cells = []
    for row in range(GRID_SIZE):
        for col in range(GRID_SIZE):
            if grid[row][col] <= 0:
                continue
            stack = building[row][col]
            if not stack or stack[-1]["value"] <= value:
                cells.append(f"{row},{col}")
    return cells


def adjacent_count(building: List[List[List[Dict]]], row: int, col: int, level: int) -> int:
    """Dice that share a face with the die at ``(row, col, level)``."""
    stack = building[row][col]
    count = 0
    if level > 1:
        count += 1
    if level < len(stack):
        count += 1
    for row_step, col_step in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        next_row, next_col = row + row_step, col + col_step
        if 0 <= next_row < GRID_SIZE and 0 <= next_col < GRID_SIZE:
            if len(building[next_row][next_col]) >= level:
                count += 1
    return count


def building_height(building: List[List[List[Dict]]]) -> int:
    return max((len(stack) for row in building for stack in row), default=0)


def prize_flags(building: List[List[List[Dict]]]) -> Dict[str, bool]:
    dice = [die for _row, _col, _level, die in all_dice(building)]
    values = [die["value"] for die in dice]
    value_counts = Counter(values)
    material_counts = Counter(die["material"] for die in dice)
    return {
        "skyscraper": building_height(building) >= 5,
        "integrity": bool(value_counts) and max(value_counts.values()) >= 4,
        "geometer": set(values) >= {1, 2, 3, 4, 5, 6},
        "materials": bool(material_counts) and max(material_counts.values()) >= 5,
    }


def blueprint_status(grid: List[List[int]], building: List[List[List[Dict]]]) -> Dict:
    """How close a building is to its blueprint, and whether it is still reachable.

    A stack that already passed its target height can never match again, and a
    stack that stopped short under a 6 can never grow, because nothing may be
    stacked on a 6.
    """
    active = [(row, col) for row in range(GRID_SIZE) for col in range(GRID_SIZE) if grid[row][col] > 0]
    matches = 0
    possible = True
    for row, col in active:
        target = grid[row][col]
        height = len(building[row][col])
        if height == target:
            matches += 1
        elif height > target:
            possible = False
        elif height and building[row][col][-1]["value"] >= 6:
            possible = False
    return {
        "exact": matches == len(active),
        "possible": possible,
        "matches": matches,
        "cells": len(active),
    }


def score_building(grid: List[List[int]], building: List[List[List[Dict]]]) -> Dict:
    """Score one revealed building: blueprint bonus plus the four materials."""
    counts = Counter(die["material"] for _row, _col, _level, die in all_dice(building))
    wood = stone = glass = 0
    details = []
    for row, col, level, die in all_dice(building):
        material = die["material"]
        if material == "wood":
            adjacent = adjacent_count(building, row, col, level)
            points = WOOD_PER_ADJACENT * adjacent
            wood += points
        elif material == "stone":
            adjacent = None
            points = STONE_SCORES[min(level, len(STONE_SCORES)) - 1]
            stone += points
        elif material == "glass":
            adjacent = None
            points = int(die["value"])
            glass += points
        else:
            continue
        details.append({
            "material": material,
            "cell": f"{row},{col}",
            "level": level,
            "value": die["value"],
            "adjacent": adjacent,
            "points": points,
        })
    recycled_count = counts.get("recycled", 0)
    recycled = RECYCLED_SCORES[min(recycled_count, len(RECYCLED_SCORES) - 1)]
    status = blueprint_status(grid, building)
    bonus = BLUEPRINT_BONUS if status["exact"] else 0
    return {
        "blueprint_bonus": bonus,
        "blueprint_match": status["exact"],
        "wood": wood,
        "recycled": recycled,
        "stone": stone,
        "glass": glass,
        "counts": {material: counts.get(material, 0) for material in MATERIALS},
        "details": details,
        "dice": sum(counts.values()),
        "height": building_height(building),
        "prize_flags": prize_flags(building),
        "total": bonus + wood + recycled + stone + glass,
    }


def _progress(grid: List[List[int]], building: List[List[List[Dict]]]) -> Dict:
    status = blueprint_status(grid, building)
    dice = [die for _row, _col, _level, die in all_dice(building)]
    value_counts = Counter(die["value"] for die in dice)
    material_counts = Counter(die["material"] for die in dice)
    same_value = max(value_counts.values()) if value_counts else 0
    same_material = max(material_counts.values()) if material_counts else 0
    return {
        "blueprint_possible": status["possible"],
        "blueprint_matches": status["matches"],
        "blueprint_cells": status["cells"],
        "height": building_height(building),
        "same_value": same_value,
        "distinct_values": len(value_counts),
        "same_material": same_material,
    }


def _heuristic(grid: List[List[int]], building: List[List[List[Dict]]], picks_left: int) -> float:
    """One-ply value of a building: today's score plus room still to grow."""
    score = score_building(grid, building)
    progress = _progress(grid, building)
    blueprint_term = 0.0
    if progress["blueprint_possible"] and progress["blueprint_cells"]:
        blueprint_term = 2.4 * progress["blueprint_matches"] / progress["blueprint_cells"]
    long_term = (
        blueprint_term
        + 1.3 * min(1.0, progress["height"] / 5.0)
        + 1.3 * min(1.0, progress["same_value"] / 4.0)
        + 1.3 * min(1.0, progress["distinct_values"] / 6.0)
        + 1.3 * min(1.0, progress["same_material"] / 5.0)
    )
    return score["total"] + (1.0 + 0.25 * max(0, picks_left)) * long_term


def _place_copy(building: List[List[List[Dict]]], cell: str, die: Dict) -> List[List[List[Dict]]]:
    trial = copy.deepcopy(building)
    row, col = parse_cell(cell)
    trial[row][col].append({"material": die["material"], "value": die["value"]})
    return trial


def _rng(state: Dict, salt: str = "") -> random.Random:
    seed = state.get("config", {}).get("seed")
    if seed is None:
        return random.Random()
    return random.Random(f"{GAME_ID}|{seed}|{state.get('round', 0)}|{state.get('step', 0)}|{salt}")


def _refill(state: Dict, rng: random.Random, count: int) -> None:
    for _unused in range(count):
        if not state["bag"]:
            return
        die = {
            "id": state["next_die_id"],
            "material": state["bag"].pop(),
            "value": rng.randint(1, 6),
        }
        state["next_die_id"] += 1
        state["pool"].append(die)


def _begin_round(state: Dict, rng: random.Random) -> None:
    order = state["round_order"]
    bag = [material for material in MATERIALS for _unused in range(DICE_PER_MATERIAL)]
    rng.shuffle(bag)
    first = bag.pop()
    second_index = next(index for index, material in enumerate(bag) if material != first)
    second = bag.pop(second_index)
    state["bag"] = bag
    state["in_demand"] = [first, second]
    state["next_die_id"] = 0
    state["pool"] = []
    _refill(state, rng, POOL_BY_PLAYERS[len(order)])
    for player_id in order:
        player = state["players"][player_id]
        player["blueprint"] = state["blueprint_deck"].pop()
        player["building"] = empty_building()
        player["drafted"] = 0
        player["last_draft"] = None
    state["turn_index"] = 0
    state["current"] = order[0]
    state["pending_discard"] = False
    state["log"] = []
    state["stage"] = "building"
    state["ready"] = []


def _next_round_order(state: Dict) -> List[str]:
    """The lowest-scoring building of the previous round builds first. When
    that score is tied, the tied player who acted last goes first."""
    seats = state["turn_order"]
    result = state["round_result"]
    scores = result["scores"]
    previous = result["round_order"]
    first = min(seats, key=lambda player_id: (scores[player_id]["total"], -previous.index(player_id)))
    start = seats.index(first)
    return seats[start:] + seats[:start]


def _winners(state: Dict) -> List[str]:
    def key(player_id: str) -> Tuple[int, int, int, int, int]:
        player = state["players"][player_id]
        medals = Counter(item["medal"] for item in player["awards"])
        return (
            player["vp"],
            len(player["prizes"]),
            medals["gold"],
            medals["silver"],
            medals["bronze"],
        )

    best = max(key(player_id) for player_id in state["turn_order"])
    return [player_id for player_id in state["turn_order"] if key(player_id) == best]


def _finish_round(state: Dict) -> Dict:
    seats = state["turn_order"]
    order = state["round_order"]
    in_demand = state["in_demand"]
    scores: Dict[str, Dict] = {}
    buildings: Dict[str, List] = {}
    blueprints: Dict[str, str] = {}
    for player_id in seats:
        player = state["players"][player_id]
        grid = blueprint_grid(player["blueprint"])
        scores[player_id] = score_building(grid, player["building"])
        scores[player_id]["awards"] = []
        scores[player_id]["prizes"] = []
        buildings[player_id] = copy.deepcopy(player["building"])
        blueprints[player_id] = player["blueprint"]
    position = {player_id: order.index(player_id) for player_id in seats}

    def award_key(player_id: str) -> Tuple[int, int, int, int]:
        score = scores[player_id]
        return (
            score["total"],
            score["counts"][in_demand[0]],
            score["counts"][in_demand[1]],
            position[player_id],
        )

    def prize_key(player_id: str) -> Tuple[int, int, int]:
        score = scores[player_id]
        return (
            score["counts"][in_demand[0]],
            score["counts"][in_demand[1]],
            position[player_id],
        )

    ranked = sorted(seats, key=award_key, reverse=True)
    for rank, medal in enumerate(AWARD_RANKS[len(seats)]):
        winner = ranked[rank]
        scores[winner]["awards"].append(medal)
        state["players"][winner]["awards"].append({"round": state["round"], "medal": medal})
    for prize in PRIZES:
        qualifying = [player_id for player_id in seats if scores[player_id]["prize_flags"][prize]]
        if not qualifying:
            continue
        winner = max(qualifying, key=prize_key)
        scores[winner]["prizes"].append(prize)
        state["players"][winner]["prizes"].append({"round": state["round"], "prize": prize})
    for player_id in seats:
        score = scores[player_id]
        gained = (
            sum(AWARD_POINTS[medal] for medal in score["awards"])
            + sum(PRIZE_POINTS[prize] for prize in score["prizes"])
        )
        score["vp_gained"] = gained
        player = state["players"][player_id]
        player["vp"] += gained
        player["round_scores"].append(score["total"])

    result = {
        "round": state["round"],
        "in_demand": list(in_demand),
        "round_order": list(order),
        "ranking": ranked,
        "scores": scores,
        "buildings": buildings,
        "blueprints": blueprints,
    }
    state["round_result"] = result
    state["round_results"].append(result)
    state["ready"] = []
    state["current"] = None
    state["pending_discard"] = False
    if state["round"] >= ROUNDS:
        state["winners"] = _winners(state)
        state["stage"] = "final_review"
    else:
        state["stage"] = "round_over"
    return result


def _advance_turn(state: Dict, events: List[Dict]) -> None:
    order = state["round_order"]
    state["turn_index"] += 1
    if state["turn_index"] >= PICKS_PER_ROUND * len(order):
        result = _finish_round(state)
        events.append({"type": "round_scored", "round": result["round"], "ranking": result["ranking"]})
    else:
        state["current"] = order[state["turn_index"] % len(order)]


def _find_pool_die(state: Dict, die_id: object) -> Optional[Dict]:
    for die in state["pool"]:
        if die["id"] == die_id:
            return die
    return None


def _apply_draft(state: Dict, player_id: str, action: Dict, rng: random.Random) -> Tuple[List[Dict], Optional[str]]:
    die = _find_pool_die(state, action.get("die"))
    if die is None:
        return [], "Choose a die from the pool"
    player = state["players"][player_id]
    grid = blueprint_grid(player["blueprint"])
    cells = legal_cells(grid, player["building"], die["value"])
    cell_key = action.get("cell")
    if cells:
        if cell_key not in cells:
            return [], "Choose an open space or a stack with an equal or lower value"
        row, col = parse_cell(cell_key)
        player["building"][row][col].append({"material": die["material"], "value": die["value"]})
        placed = True
    else:
        if cell_key is not None:
            return [], "That die has no legal space and must be removed from play"
        placed = False
    state["pool"].remove(die)
    player["drafted"] += 1
    entry = {
        "type": "draft",
        "player_id": player_id,
        "material": die["material"],
        "value": die["value"],
        "placed": placed,
    }
    player["last_draft"] = entry
    state["log"].append(entry)
    events = [entry]
    if len(state["round_order"]) == 2:
        # Two players also discard one pool die and draw two replacements.
        if state["pool"]:
            state["pending_discard"] = True
            return events, None
        _refill(state, rng, 2)
    else:
        _refill(state, rng, 1)
    _advance_turn(state, events)
    return events, None


def _apply_discard(state: Dict, player_id: str, action: Dict, rng: random.Random) -> Tuple[List[Dict], Optional[str]]:
    die = _find_pool_die(state, action.get("die"))
    if die is None:
        return [], "Choose a die from the pool to discard"
    state["pool"].remove(die)
    entry = {"type": "discard", "player_id": player_id, "material": die["material"], "value": die["value"]}
    state["log"].append(entry)
    state["pending_discard"] = False
    _refill(state, rng, 2)
    events = [entry]
    _advance_turn(state, events)
    return events, None


def _apply_confirm(state: Dict, player_id: str, kind: str, rng: random.Random) -> Tuple[List[Dict], Optional[str]]:
    if player_id not in state["ready"]:
        state["ready"].append(player_id)
    events: List[Dict] = [{"type": kind, "player_id": player_id}]
    if len(state["ready"]) < len(state["turn_order"]):
        return events, None
    if kind == "confirm_end":
        state["stage"] = "game_over"
        state["game_over"] = True
        events.append({"type": "game_over", "winners": list(state["winners"])})
        return events, None
    state["round"] += 1
    state["round_order"] = _next_round_order(state)
    _begin_round(state, rng)
    events.append({"type": "round_start", "round": state["round"], "order": list(state["round_order"])})
    return events, None


def _option_tags(before_score: Dict, before_progress: Dict, trial: List[List[List[Dict]]],
                 grid: List[List[int]], placed: bool) -> List[str]:
    if not placed:
        return ["waste"]
    after_score = score_building(grid, trial)
    after_progress = _progress(grid, trial)
    tags = []
    if (after_progress["blueprint_possible"] and before_progress["blueprint_possible"]
            and after_progress["blueprint_matches"] > before_progress["blueprint_matches"]):
        tags.append("blueprint")
    for material in MATERIALS:
        if after_score[material] > before_score[material]:
            tags.append(material)
    for prize, key in (
        ("skyscraper", "height"),
        ("integrity", "same_value"),
        ("geometer", "distinct_values"),
        ("materials", "same_material"),
    ):
        if after_progress[key] > before_progress[key]:
            tags.append(prize)
    return tags


def _draft_options(state: Dict, player_id: str) -> List[Dict]:
    """Every legal (die, space) pair for this player, best first."""
    player = state["players"][player_id]
    grid = blueprint_grid(player["blueprint"])
    building = player["building"]
    picks_left = PICKS_PER_ROUND - player["drafted"]
    before_score = score_building(grid, building)
    before_progress = _progress(grid, building)
    options = []
    for die in state["pool"]:
        cells = legal_cells(grid, building, die["value"])
        for cell in cells or [None]:
            trial = _place_copy(building, cell, die) if cell else copy.deepcopy(building)
            value = _heuristic(grid, trial, picks_left - 1) - (1.0 if cell is None else 0.0)
            options.append({
                "die": die["id"],
                "material": die["material"],
                "value": die["value"],
                "cell": cell,
                "score": round(value, 3),
                "projected_total": score_building(grid, trial)["total"],
                "tags": _option_tags(before_score, before_progress, trial, grid, cell is not None),
            })
    options.sort(key=lambda item: (-item["score"], item["die"], item["cell"] or ""))
    return options


def _discard_options(state: Dict, player_id: str) -> List[Dict]:
    """Pool dice ordered from least to most useful to this player."""
    player = state["players"][player_id]
    grid = blueprint_grid(player["blueprint"])
    building = player["building"]
    picks_left = PICKS_PER_ROUND - player["drafted"]
    options = []
    for die in state["pool"]:
        keep_value = -1.0
        for cell in legal_cells(grid, building, die["value"]):
            keep_value = max(keep_value, _heuristic(grid, _place_copy(building, cell, die), picks_left - 1))
        options.append({
            "die": die["id"],
            "material": die["material"],
            "value": die["value"],
            "keep_value": round(keep_value, 3),
        })
    options.sort(key=lambda item: (item["keep_value"], -item["value"], item["die"]))
    return options


def _advice(state: Dict, player_id: str) -> Optional[Dict]:
    if state["stage"] != "building" or state["current"] != player_id:
        return None
    player = state["players"][player_id]
    grid = blueprint_grid(player["blueprint"])
    building = player["building"]
    advice = {
        "mode": "discard" if state["pending_discard"] else "draft",
        "picks_left": PICKS_PER_ROUND - player["drafted"],
        "current": score_building(grid, building),
        "progress": _progress(grid, building),
    }
    if state["pending_discard"]:
        advice["options"] = _discard_options(state, player_id)[:3]
    else:
        advice["options"] = _draft_options(state, player_id)[:4]
    return advice


class BlueprintsGame:
    game_id = GAME_ID
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility=_public_bot_action,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 4
    supported_player_counts = (2, 3, 4)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Blueprints needs a valid configuration")
        count = len(players)
        if count not in POOL_BY_PLAYERS:
            raise ValueError("Blueprints needs 2-4 players")
        if len({player["player_id"] for player in players}) != count:
            raise ValueError("Players must be distinct")
        seed = config.get("seed")
        rng = random.Random(seed) if seed is not None else random.Random()
        deck = list(BLUEPRINT_IDS)
        rng.shuffle(deck)
        seats = [player["player_id"] for player in players]
        start = rng.randrange(count)
        state = {
            "game_id": GAME_ID,
            "config": copy.deepcopy(config),
            "player_meta": copy.deepcopy(players),
            "turn_order": seats,
            "round_order": seats[start:] + seats[:start],
            "round": 1,
            "stage": "building",
            "step": 0,
            "bag": [],
            "pool": [],
            "next_die_id": 0,
            "in_demand": [],
            "blueprint_deck": deck,
            "turn_index": 0,
            "current": None,
            "pending_discard": False,
            "ready": [],
            "log": [],
            "round_result": None,
            "round_results": [],
            "winners": [],
            "game_over": False,
            "players": {},
        }
        for meta in players:
            state["players"][meta["player_id"]] = {
                "blueprint": None,
                "building": empty_building(),
                "drafted": 0,
                "last_draft": None,
                "awards": [],
                "prizes": [],
                "vp": 0,
                "round_scores": [],
            }
        _begin_round(state, rng)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        stage = state["stage"]
        if stage == "building":
            if state["current"] != player_id:
                return []
            return ["discard"] if state["pending_discard"] else ["draft"]
        if stage in ("round_over", "final_review"):
            if player_id in state["ready"]:
                return []
            return ["next_round"] if stage == "round_over" else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict,
                     rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if action.get("step") != state["step"]:
            return [], "This decision is no longer available"
        kind = action["type"]
        if kind not in BlueprintsGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        generator = rng if rng is not None else _rng(state, kind)
        if kind == "draft":
            events, error = _apply_draft(state, player_id, action, generator)
        elif kind == "discard":
            events, error = _apply_discard(state, player_id, action, generator)
        else:
            events, error = _apply_confirm(state, player_id, kind, generator)
        if error:
            return [], error
        state["step"] += 1
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        stage = state["stage"]
        reveal = stage != "building"
        players = []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            mine = player_id == viewer_id
            visible = mine or reveal
            entry = {
                **copy.deepcopy(meta),
                "vp": player["vp"],
                "drafted": player["drafted"],
                "awards": copy.deepcopy(player["awards"]),
                "prizes": copy.deepcopy(player["prizes"]),
                "last_draft": copy.deepcopy(player["last_draft"]),
                "building": copy.deepcopy(player["building"]) if visible else None,
                "blueprint": player["blueprint"] if visible else None,
                "preview": None,
                "blueprint_status": None,
                "legal": None,
            }
            if mine:
                grid = blueprint_grid(player["blueprint"])
                entry["preview"] = score_building(grid, player["building"])
                entry["blueprint_status"] = blueprint_status(grid, player["building"])
                if stage == "building" and state["current"] == viewer_id and not state["pending_discard"]:
                    entry["legal"] = {
                        str(die["id"]): legal_cells(grid, player["building"], die["value"])
                        for die in state["pool"]
                    }
            players.append(entry)
        return {
            "game_id": GAME_ID,
            "round": state["round"],
            "rounds": ROUNDS,
            "stage": stage,
            "step": state["step"],
            "you": viewer_id,
            "legal_actions": BlueprintsGame.get_legal_actions(state, viewer_id),
            "current": state["current"],
            "pending_discard": state["pending_discard"],
            "picks_total": PICKS_PER_ROUND,
            "pool": copy.deepcopy(state["pool"]),
            "bag_count": len(state["bag"]),
            "in_demand": list(state["in_demand"]),
            "round_order": list(state["round_order"]),
            "ready": list(state["ready"]),
            "winners": list(state["winners"]),
            "round_result": copy.deepcopy(state["round_result"]),
            "round_results": copy.deepcopy(state["round_results"]),
            "log": copy.deepcopy(state["log"]),
            "game_over": state["game_over"],
            "players": players,
            "advice": _advice(state, viewer_id),
            "catalog": {
                "materials": [MATERIAL_INFO[material] for material in MATERIALS],
                "awards": dict(AWARD_POINTS),
                "award_ranks": {str(count): medals for count, medals in AWARD_RANKS.items()},
                "prizes": [{"id": prize, "points": PRIZE_POINTS[prize]} for prize in PRIZES],
                "blueprints": {blueprint_id: BLUEPRINTS[blueprint_id]["grid"] for blueprint_id in BLUEPRINT_IDS},
                "blueprint_bonus": BLUEPRINT_BONUS,
                "picks_per_round": PICKS_PER_ROUND,
                "rounds": ROUNDS,
            },
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = BlueprintsGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]
        action: Dict = {"type": kind, "step": state["step"]}
        if kind == "draft":
            options = _draft_options(state, bot_id)
            if not options:
                return None
            rng = _rng(state, f"bot:{bot_id}")
            best_score = options[0]["score"]
            shortlist = [option for option in options if option["score"] >= best_score - 0.35]
            chosen = shortlist[rng.randrange(len(shortlist))]
            action["die"] = chosen["die"]
            if chosen["cell"] is not None:
                action["cell"] = chosen["cell"]
        elif kind == "discard":
            options = _discard_options(state, bot_id)
            if not options:
                return None
            action["die"] = options[0]["die"]
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
