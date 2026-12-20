"""The Isle of Cats (2019) - standard game.

Five days, five phases each: fishing, explore (draft and buy), read lessons,
rescue cats, rare finds.  Players fill their own 142-square boat with cat and
treasure polyominoes and score cat families, rare treasures and lessons.

State is a plain nested dict.  Randomness uses the module level `random`
generator so tests can seed it from the outside.
"""
import copy
import random
from typing import Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator

from game import isle_of_cats_data as data
from game.server_hooks import GameServerHooks

CONFIG_SCHEMA = {"type": "object", "properties": {}, "additionalProperties": False}

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {
            "enum": [
                "draft_pick", "buy_cards", "choose_public_colour", "declare_rescue",
                "rescue", "pass_rescue", "take_map_treasure", "skip_map_treasure",
                "play_card", "pass_rare_finds", "play_anytime", "place_pending",
                "decline_pending", "next_day", "confirm_end",
            ]
        },
        "step": {"type": "integer"},
        "card": {"type": "integer"},
        "cards": {"type": "array", "items": {"type": "integer"}},
        "colour": {"enum": list(data.COLOURS)},
        "tile": {"type": "string"},
        "shape": {"type": "string"},
        "tiles": {"type": "array", "items": {"type": "string"}},
        "pay": {"type": "integer", "minimum": 0},
        "cells": {
            "type": "array",
            "items": {"type": "array", "items": {"type": "integer"}, "minItems": 2, "maxItems": 2},
        },
        "takes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "source": {"enum": ["rare", "common", "oshax"]},
                    "shape": {"type": "string"},
                    "colour": {"enum": list(data.COLOURS)},
                    "cells": {
                        "type": "array",
                        "items": {"type": "array", "items": {"type": "integer"}, "minItems": 2, "maxItems": 2},
                    },
                },
                "required": ["source", "shape", "cells"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}

ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)

HULL: List[Tuple[int, int]] = [
    (col, row) for row, (first, last) in data.ROW_RANGES.items() for col in range(first, last + 1)
]
HULL_SET = frozenset(HULL)
ROOM_OF: Dict[Tuple[int, int], str] = {
    cell: room for room, cells in data.ROOM_CELLS.items() for cell in cells
}
EDGE_CELLS = frozenset(
    cell for cell in HULL
    if any((cell[0] + dx, cell[1] + dy) not in HULL_SET for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
)
RAT_SET = frozenset(data.RATS)

NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1))


# ---------------------------------------------------------------------------
# Shapes and placement
# ---------------------------------------------------------------------------

def _orientations(cells: Sequence[Sequence[int]]) -> List[List[Tuple[int, int]]]:
    """All distinct rotations/reflections of a shape, normalised to the origin."""
    seen = set()
    result = []
    for flip in (False, True):
        for _ in range(4):
            points = []
            for x, y in cells:
                if flip:
                    x = -x
                points.append((x, y))
            min_x = min(point[0] for point in points)
            min_y = min(point[1] for point in points)
            normalised = tuple(sorted((point[0] - min_x, point[1] - min_y) for point in points))
            if normalised not in seen:
                seen.add(normalised)
                result.append(list(normalised))
            cells = [(-y, x) for x, y in cells]
    return result


_ORIENTATION_CACHE: Dict[str, List[List[Tuple[int, int]]]] = {}


def tile_orientations(tile: Dict) -> List[List[Tuple[int, int]]]:
    key = tuple(tuple(cell) for cell in tile["cells"])
    if key not in _ORIENTATION_CACHE:
        _ORIENTATION_CACHE[key] = _orientations(tile["cells"])
    return _ORIENTATION_CACHE[key]


def _cells_key(cells: Sequence[Sequence[int]]) -> Tuple[Tuple[int, int], ...]:
    points = [(int(cell[0]), int(cell[1])) for cell in cells]
    min_x = min(point[0] for point in points)
    min_y = min(point[1] for point in points)
    return tuple(sorted((point[0] - min_x, point[1] - min_y) for point in points))


def shape_matches(tile: Dict, cells: Sequence[Sequence[int]]) -> bool:
    """True when `cells` is a translate of one orientation of the tile."""
    if len(cells) != len(tile["cells"]):
        return False
    key = _cells_key(cells)
    return any(key == _cells_key(orientation) for orientation in tile_orientations(tile))


def boat_cells(player: Dict) -> Dict[Tuple[int, int], str]:
    return {(int(key.split(",")[0]), int(key.split(",")[1])): tile for key, tile in player["boat"].items()}


def _touches_existing(player: Dict, cells: Sequence[Sequence[int]]) -> bool:
    occupied = boat_cells(player)
    if not occupied:
        return True
    for col, row in cells:
        for dx, dy in NEIGHBOURS:
            if (col + dx, row + dy) in occupied:
                return True
    return False


def placement_error(player: Dict, tile: Dict, cells: Sequence[Sequence[int]], free: bool = False) -> Optional[str]:
    if not cells:
        return "Choose where to place the tile."
    if not shape_matches(tile, cells):
        return "That placement does not match the tile shape."
    points = [(int(cell[0]), int(cell[1])) for cell in cells]
    if len(set(points)) != len(points):
        return "That placement overlaps itself."
    occupied = boat_cells(player)
    for point in points:
        if point not in HULL_SET:
            return "Tiles must stay inside the boat."
        if point in occupied:
            return "Tiles cannot overlap."
    if not free and not _touches_existing(player, points):
        return "Every tile after the first must touch a tile already on your boat."
    return None


def legal_placements(
    player: Dict, tile: Dict, free: bool = False, extra: Sequence[Tuple[int, int]] = ()
) -> List[List[Tuple[int, int]]]:
    """Every legal placement of `tile` on the player's boat.

    `extra` lists cells that are already reserved by other tiles in the same
    action, so several tiles can be placed at once without overlapping.
    """
    occupied = boat_cells(player)
    blocked = set(occupied) | {(int(cell[0]), int(cell[1])) for cell in extra}
    result = []
    for orientation in tile_orientations(tile):
        width = max(point[0] for point in orientation) + 1
        height = max(point[1] for point in orientation) + 1
        for row in range(data.BOARD_ROWS - height + 1):
            for col in range(data.BOARD_COLS - width + 1):
                cells = [(col + x, row + y) for x, y in orientation]
                if any(cell not in HULL_SET or cell in blocked for cell in cells):
                    continue
                if not free and occupied and not _touches_existing(player, cells):
                    continue
                result.append(cells)
    return result


def _place(player: Dict, tile_id: str, cells: Sequence[Sequence[int]]) -> None:
    for col, row in cells:
        player["boat"]["%d,%d" % (int(col), int(row))] = tile_id
    if tile_id not in player["placed"]:
        player["placed"].append(tile_id)


def _remove_tile(player: Dict, tile_id: str) -> None:
    for key, value in list(player["boat"].items()):
        if value == tile_id:
            del player["boat"][key]
    if tile_id in player["placed"]:
        player["placed"].remove(tile_id)


def _tile_at(player: Dict, cell: Tuple[int, int]) -> Optional[str]:
    return player["boat"].get("%d,%d" % cell)


# ---------------------------------------------------------------------------
# Tile registry and setup
# ---------------------------------------------------------------------------

def build_tiles() -> Dict[str, Dict]:
    tiles: Dict[str, Dict] = {}
    for colour in data.COLOURS:
        for shape, cells in data.CAT_SHAPES.items():
            tile_id = "cat_%s_%s" % (colour, shape)
            tiles[tile_id] = {
                "id": tile_id, "kind": "cat", "colour": colour, "shape": shape,
                "cells": [[int(x), int(y)] for x, y in cells],
            }
    for shape, cells in data.OSHAX_SHAPES.items():
        tiles[shape] = {
            "id": shape, "kind": "oshax", "colour": None, "shape": shape,
            "cells": [[int(x), int(y)] for x, y in cells],
        }
    for shape, cells in data.RARE_SHAPES.items():
        for index in range(data.RARE_COPIES_PER_SHAPE):
            tile_id = "%s_%d" % (shape, index)
            tiles[tile_id] = {
                "id": tile_id, "kind": "rare", "colour": None, "shape": shape,
                "cells": [[int(x), int(y)] for x, y in cells],
            }
    return tiles


def _new_common_tile(state: Dict, shape: str) -> str:
    state["common_counter"] += 1
    tile_id = "common_%s_%d" % (shape, state["common_counter"])
    state["tiles"][tile_id] = {
        "id": tile_id, "kind": "common", "colour": None, "shape": shape,
        "cells": [[int(x), int(y)] for x, y in data.COMMON_SHAPES[shape]],
    }
    return tile_id


def _log(state: Dict, message: str) -> None:
    state["log"].append({"day": state["day"], "phase": state["phase"], "text": message})
    if len(state["log"]) > 120:
        del state["log"][:-120]


def _draw_from_bag(state: Dict) -> Optional[str]:
    if not state["bag"]:
        return None
    return state["bag"].pop()


def _fill_fields(state: Dict) -> None:
    per_field = 2 * len(state["players"])
    for side in ("left", "right"):
        while len(state["fields"][side]) < per_field:
            tile_id = _draw_from_bag(state)
            if tile_id is None:
                break
            tile = state["tiles"][tile_id]
            if tile["kind"] == "rare":
                state["rare_pool"].setdefault(tile["shape"], []).append(tile_id)
                continue
            state["fields"][side].append(tile_id)
    state["fields"]["left"].sort(key=lambda tile_id: (state["tiles"][tile_id]["colour"], tile_id))
    state["fields"]["right"].sort(key=lambda tile_id: (state["tiles"][tile_id]["colour"], tile_id))


def _deal_draft(state: Dict) -> None:
    hands: Dict[str, List[int]] = {}
    for player_id in state["order"]:
        hands[player_id] = [state["deck"].pop() for _ in range(7) if state["deck"]]
    state["draft"] = {
        "round": 0,
        "hands": hands,
        "picked": {player_id: [] for player_id in state["order"]},
        "done": {player_id: False for player_id in state["order"]},
        "finished": False,
    }


def _start_day(state: Dict, day: int) -> None:
    state["day"] = day
    state["phase"] = "explore_draft"
    state["fields"] = {"left": [], "right": []}
    _fill_fields(state)
    for player_id, player in state["players"].items():
        player["fish"] += data.FISH_PER_DAY
        player["baskets_used"] = 0
        player["regular_baskets"] = 0
        player["broken_baskets"] = 0
        player["declared"] = []
        player["passed"] = False
        player["free_placement"] = False
        player["double_rescue"] = 0
        player["ready"] = False
    _deal_draft(state)
    _log(state, "Day %d begins. Everyone gains %d fish." % (day, data.FISH_PER_DAY))


def _needs_colour(card: Dict) -> bool:
    return card["effect"].startswith("pub_colour")


def _basket_available(player: Dict) -> bool:
    return (
        player["baskets_used"] < player["permanent_baskets"]
        or player["regular_baskets"] > 0
        or player["broken_baskets"] >= 2
    )


def _use_basket(player: Dict) -> bool:
    if player["baskets_used"] < player["permanent_baskets"]:
        player["baskets_used"] += 1
        return True
    if player["regular_baskets"] > 0:
        player["regular_baskets"] -= 1
        return True
    if player["broken_baskets"] >= 2:
        player["broken_baskets"] -= 2
        return True
    return False


def has_legal_placement(player: Dict, tile: Dict, free: bool = False) -> bool:
    occupied = boat_cells(player)
    for orientation in tile_orientations(tile):
        width = max(point[0] for point in orientation) + 1
        height = max(point[1] for point in orientation) + 1
        for row in range(data.BOARD_ROWS - height + 1):
            for col in range(data.BOARD_COLS - width + 1):
                cells = [(col + x, row + y) for x, y in orientation]
                if any(cell not in HULL_SET or cell in occupied for cell in cells):
                    continue
                if not free and occupied and not _touches_existing(player, cells):
                    continue
                return True
    return False


def _can_rescue_any(state: Dict, player_id: str) -> bool:
    player = state["players"][player_id]
    if not _basket_available(player):
        return False
    for side, cost in (("left", data.LEFT_FIELD_COST), ("right", data.RIGHT_FIELD_COST)):
        if player["fish"] < cost:
            continue
        for tile_id in state["fields"][side]:
            if has_legal_placement(player, state["tiles"][tile_id], player["free_placement"]):
                return True
    return False


def _map_bonuses(player: Dict, tile: Dict, cells: Sequence[Sequence[int]]) -> List[Tuple[int, int]]:
    if tile["kind"] != "cat":
        return []
    triggered = player.setdefault("maps_triggered", [])
    result = []
    for col, row in cells:
        cell = (int(col), int(row))
        colour = data.MAPS.get(cell)
        if colour and colour == tile["colour"] and cell not in triggered:
            result.append(cell)
    return result


# ---------------------------------------------------------------------------
# Phase transitions
# ---------------------------------------------------------------------------

def _pass_draft(state: Dict) -> None:
    draft = state["draft"]
    direction = 1 if state["day"] in (1, 3, 5) else -1
    order = state["order"]
    hands = draft["hands"]
    draft["hands"] = {
        order[(index + direction) % len(order)]: hands[player_id]
        for index, player_id in enumerate(order)
    }
    if draft["round"] >= 2:
        for player_id in order:
            draft["picked"][player_id].extend(draft["hands"][player_id])
        draft["hands"] = {player_id: [] for player_id in order}
        draft["finished"] = True
        state["phase"] = "explore_buy"
        for player_id in order:
            state["players"][player_id]["bought"] = False
        _log(state, "Draft complete. Buy the cards you want to keep.")
        return
    draft["round"] += 1
    draft["done"] = {player_id: False for player_id in order}


def _begin_lessons(state: Dict) -> None:
    state["phase"] = "lessons"
    for player_id, player in state["players"].items():
        keep = []
        for card in player["hand"]:
            info = data.CARDS[card]
            if info["kind"] == "lesson":
                player["lessons"].append(card)
            elif info["kind"] == "public_lesson":
                state["public_lessons"].append({
                    "card": card, "owner": player_id,
                    "needs_colour": _needs_colour(info), "colour": None,
                })
            else:
                keep.append(card)
        player["hand"] = keep
    _log(state, "Lessons are read.")
    if not any(entry["needs_colour"] and entry["colour"] is None for entry in state["public_lessons"]):
        _begin_rescue_declare(state)


def _begin_rescue_declare(state: Dict) -> None:
    state["phase"] = "rescue_declare"
    state["passed"] = []
    for player in state["players"].values():
        player["declared"] = []
        player["declared_done"] = False
        player["passed"] = False
    state["current"] = state["order"][0]
    _log(state, "Rescue phase: declare rescue cards in turn order.")


def _advance_declaration(state: Dict) -> None:
    order = state["order"]
    start = order.index(state["current"]) if state["current"] in order else 0
    for offset in range(1, len(order) + 1):
        candidate = order[(start + offset) % len(order)]
        if not state["players"][candidate]["declared_done"]:
            state["current"] = candidate
            return
    _reveal_rescue(state)


def _reveal_rescue(state: Dict) -> None:
    speeds = {
        player_id: sum(data.CARDS[card]["speed"] for card in player["declared"])
        for player_id, player in state["players"].items()
    }
    order = sorted(state["order"], key=lambda player_id: -speeds[player_id])
    state["order"] = order
    state["phase"] = "rescue"
    state["passed"] = []
    state["current"] = order[0]
    state["turn_rescues"] = 0
    state["turn_allowed"] = 1 + state["players"][order[0]]["double_rescue"]
    _log(state, "Rescue cards revealed. Speeds: %s." % ", ".join(
        "%s %d" % (state["players"][player_id]["name"], speeds[player_id]) for player_id in order))
    if not state["fields"]["left"] and not state["fields"]["right"]:
        _begin_rare_finds(state)


def _next_rescue_player(state: Dict) -> None:
    if not state["fields"]["left"] and not state["fields"]["right"]:
        _begin_rare_finds(state)
        return
    order = state["order"]
    start = order.index(state["current"]) if state["current"] in order else -1
    for offset in range(1, len(order) + 1):
        candidate = order[(start + offset) % len(order)]
        if candidate not in state["passed"]:
            state["current"] = candidate
            state["turn_rescues"] = 0
            state["turn_allowed"] = 1 + state["players"][candidate]["double_rescue"]
            return
    _begin_rare_finds(state)


def _end_rescue_turn(state: Dict) -> None:
    state["players"][state["current"]]["double_rescue"] = 0
    _next_rescue_player(state)


def _after_rescue(state: Dict, player_id: str) -> None:
    state["turn_rescues"] += 1
    if state["turn_rescues"] < state["turn_allowed"] and _can_rescue_any(state, player_id):
        return
    _end_rescue_turn(state)


def _has_rare_card(state: Dict, player_id: str) -> bool:
    return any(
        data.CARDS[card]["kind"] in ("treasure", "oshax")
        for card in state["players"][player_id]["hand"]
    )


def _begin_rare_finds(state: Dict) -> None:
    for player in state["players"].values():
        for card in player["declared"]:
            state["discard"].append(card)
        player["declared"] = []
        player["regular_baskets"] = 0
        player["broken_baskets"] = 0
        player["passed"] = False
    state["passed"] = []
    state["phase"] = "rare_finds"
    if not any(_has_rare_card(state, player_id) for player_id in state["order"]):
        _end_day(state)
        return
    _next_rare_player(state)


def _next_rare_player(state: Dict) -> None:
    order = state["order"]
    start = order.index(state["current"]) if state["current"] in order else -1
    for offset in range(1, len(order) + 1):
        candidate = order[(start + offset) % len(order)]
        if candidate not in state["passed"]:
            state["current"] = candidate
            return
    _end_day(state)


def _end_day(state: Dict) -> None:
    removed = 0
    for side in ("left", "right"):
        removed += len(state["fields"][side])
        state["fields"][side] = []
    state["day_summary"] = {
        "day": state["day"],
        "cats_left": removed,
        "players": {
            player_id: {
                "name": player["name"],
                "rescued": player.get("rescued_today", 0),
                "fish": player["fish"],
                "tiles": len(player["placed"]),
                "hand": len(player["hand"]),
            }
            for player_id, player in state["players"].items()
        },
    }
    for player in state["players"].values():
        player["rescued_today"] = 0
        player["ready"] = False
        player["passed"] = False
    state["passed"] = []
    state["current"] = None
    if state["day"] >= data.DAYS:
        _finish_game(state)
        return
    state["order"] = state["order"][1:] + state["order"][:1]
    state["phase"] = "day_end"
    _log(state, "Day %d ends. Vesh's boat moves one space closer." % state["day"])


def _finish_game(state: Dict) -> None:
    state["scores"] = {player_id: score_player(state, player_id) for player_id in state["players"]}
    best = max(entry["total"] for entry in state["scores"].values())
    leaders = [player_id for player_id, entry in state["scores"].items() if entry["total"] == best]
    fish = max(state["players"][player_id]["fish"] for player_id in leaders)
    state["winners"] = [player_id for player_id in leaders if state["players"][player_id]["fish"] == fish]
    state["phase"] = "final_review"
    state["game_over"] = False
    for player in state["players"].values():
        player["ready"] = False
    _log(state, "Vesh has arrived. Final scoring.")


# ---------------------------------------------------------------------------
# Action handlers
# ---------------------------------------------------------------------------

def _act_draft_pick(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    draft = state["draft"]
    hand = draft["hands"][player_id]
    cards = action.get("cards") or []
    if len(cards) != 2 or len(set(cards)) != 2 or any(card not in hand for card in cards):
        return "Pick exactly two different cards from the cards you were passed."
    for card in cards:
        hand.remove(card)
        draft["picked"][player_id].append(card)
    draft["done"][player_id] = True
    if all(draft["done"].values()):
        _pass_draft(state)
    return None


def _act_buy_cards(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    picks = state["draft"]["picked"][player_id]
    cards = action.get("cards") or []
    if len(set(cards)) != len(cards) or any(card not in picks for card in cards):
        return "Choose cards from the seven cards you drafted."
    cost = sum(data.CARDS[card]["cost"] for card in cards)
    if cost > player["fish"]:
        return "You cannot afford those cards."
    player["fish"] -= cost
    for card in picks:
        if card in cards:
            player["hand"].append(card)
        else:
            state["discard"].append(card)
    player["bought"] = True
    _log(state, "%s bought %d card(s) for %d fish." % (player["name"], len(cards), cost))
    if all(entry["bought"] for entry in state["players"].values()):
        _begin_lessons(state)
    return None


def _act_choose_public_colour(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    card = action.get("card")
    colour = action.get("colour")
    for entry in state["public_lessons"]:
        if entry["card"] == card and entry["owner"] == player_id and entry["needs_colour"] and entry["colour"] is None:
            entry["colour"] = colour
            _log(state, "%s chose %s for public lesson %d." % (
                state["players"][player_id]["name"], colour, card))
            if all(not item["needs_colour"] or item["colour"] is not None for item in state["public_lessons"]):
                _begin_rescue_declare(state)
            return None
    return "That public lesson is not waiting for a colour."


def _act_declare_rescue(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    cards = action.get("cards") or []
    if len(set(cards)) != len(cards):
        return "Choose each rescue card once."
    for card in cards:
        if card not in player["hand"] or data.CARDS[card]["kind"] != "rescue":
            return "You can only declare rescue cards from your hand."
    for card in cards:
        player["hand"].remove(card)
    player["declared"] = list(cards)
    player["declared_done"] = True
    regular = broken = 0
    for card in cards:
        for basket in data.CARDS[card]["baskets"]:
            if basket["type"] == "regular":
                regular += basket["count"]
            else:
                broken += basket["count"]
    player["regular_baskets"] = regular
    player["broken_baskets"] = broken
    _advance_declaration(state)
    return None


def _act_rescue(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    tile_id = action.get("tile")
    side = next((name for name in ("left", "right") if tile_id in state["fields"][name]), None)
    if side is None:
        return "Choose a cat from one of the fields."
    tile = state["tiles"][tile_id]
    cost = data.LEFT_FIELD_COST if side == "left" else data.RIGHT_FIELD_COST
    if player["fish"] < cost:
        return "You do not have enough fish for that cat."
    if not _basket_available(player):
        return "You need a basket to rescue a cat."
    cells = action.get("cells") or []
    error = placement_error(player, tile, cells, player["free_placement"])
    if error:
        return error
    player["fish"] -= cost
    _use_basket(player)
    state["fields"][side].remove(tile_id)
    _place(player, tile_id, cells)
    player["free_placement"] = False
    player["rescued_today"] = player.get("rescued_today", 0) + 1
    _log(state, "%s rescued a %s cat for %d fish." % (player["name"], tile["colour"], cost))
    bonuses = _map_bonuses(player, tile, cells)
    if bonuses:
        state["pending"] = {"kind": "map_bonus", "player": player_id, "maps": bonuses}
        return None
    _after_rescue(state, player_id)
    return None


def _act_pass_rescue(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    if player_id not in state["passed"]:
        state["passed"].append(player_id)
    state["players"][player_id]["passed"] = True
    _log(state, "%s stops rescuing." % state["players"][player_id]["name"])
    _end_rescue_turn(state)
    return None


def _act_take_map_treasure(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    pending = state["pending"]
    shape = action.get("shape")
    if shape not in data.COMMON_SHAPES or state["common_pool"].get(shape, 0) <= 0:
        return "That common treasure is not available."
    cells = action.get("cells") or []
    tile_id = _new_common_tile(state, shape)
    tile = state["tiles"][tile_id]
    error = placement_error(player, tile, cells, player["free_placement"])
    if error:
        del state["tiles"][tile_id]
        return error
    state["common_pool"][shape] -= 1
    _place(player, tile_id, cells)
    player["free_placement"] = False
    player.setdefault("maps_triggered", []).append(pending["maps"].pop(0))
    _log(state, "%s takes a common treasure from the map." % player["name"])
    if not pending["maps"]:
        state["pending"] = None
        _after_rescue(state, player_id)
    return None


def _act_skip_map_treasure(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    pending = state["pending"]
    player.setdefault("maps_triggered", []).extend(pending["maps"])
    state["pending"] = None
    _after_rescue(state, player_id)
    return None


def _treasure_takes_error(state: Dict, player: Dict, card: Dict, takes: List[Dict], pay: int) -> Optional[str]:
    effect = card["effect"]
    sources = [take["source"] for take in takes]
    shapes = [take["shape"] for take in takes]
    small = {"common_1", "common_2"}
    if effect == "take_oshax":
        if len(takes) != 1 or sources[0] != "oshax" or pay:
            return "Play an Oshax card by taking one Oshax."
    elif effect == "take_rare":
        if len(takes) != 1 or sources[0] != "rare" or pay:
            return "Take exactly one rare treasure."
    elif effect == "take_rare_or_2common":
        if pay or not (
            (len(takes) == 1 and sources[0] == "rare")
            or (len(takes) == 2 and all(source == "common" for source in sources))
        ):
            return "Take one rare treasure or two common treasures."
    elif effect == "take_2_common":
        if len(takes) != 2 or any(source != "common" for source in sources) or pay:
            return "Take exactly two common treasures."
    elif effect == "take_2_small_or_pay_2common":
        if len(takes) != 2 or any(source != "common" for source in sources):
            return "Take two common treasures."
        if pay == 0 and not all(shape in small for shape in shapes):
            return "Without paying you may only take the two smallest treasures."
        if pay not in (0, 1):
            return "That payment is not allowed."
    elif effect == "take_3_common":
        if len(takes) != 3 or any(source != "common" for source in sources) or pay:
            return "Take exactly three common treasures."
    elif effect == "take_small":
        if len(takes) != 1 or sources[0] != "common" or shapes[0] not in small or pay:
            return "Take one of the two smallest treasures."
    else:
        return "That card cannot be played here."
    if pay > player["fish"]:
        return "You do not have enough fish."
    used = set()
    for take in takes:
        for cell in take["cells"]:
            point = (int(cell[0]), int(cell[1]))
            if point in used:
                return "Treasures cannot overlap each other."
            used.add(point)
    for take in takes:
        source = take["source"]
        shape = take["shape"]
        if source == "rare":
            if not state["rare_pool"].get(shape):
                return "That rare treasure is not available."
            tile_id = state["rare_pool"][shape][0]
        elif source == "common":
            if shape not in data.COMMON_SHAPES or state["common_pool"].get(shape, 0) <= 0:
                return "That common treasure is not available."
            tile_id = None
        else:
            if shape not in state["oshax_pool"]:
                return "That Oshax is not available."
            if not take.get("colour"):
                return "Choose which cat family the Oshax befriends."
            tile_id = shape
        tile = state["tiles"][tile_id] if tile_id else {
            "id": "preview", "kind": "common", "colour": None,
            "cells": [[int(x), int(y)] for x, y in data.COMMON_SHAPES[shape]],
        }
        error = placement_error(player, tile, take["cells"], player["free_placement"])
        if error:
            return error
    return None


def _act_play_card(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    card_id = action.get("card")
    if card_id not in player["hand"]:
        return "That card is not in your hand."
    card = data.CARDS[card_id]
    if card["kind"] not in ("treasure", "oshax"):
        return "Only treasure and Oshax cards can be played in this phase."
    takes = action.get("takes") or []
    pay = int(action.get("pay") or 0)
    error = _treasure_takes_error(state, player, card, takes, pay)
    if error:
        return error
    player["fish"] -= pay
    for take in takes:
        source, shape = take["source"], take["shape"]
        if source == "rare":
            tile_id = state["rare_pool"][shape].pop(0)
        elif source == "common":
            state["common_pool"][shape] -= 1
            tile_id = _new_common_tile(state, shape)
        else:
            tile_id = shape
            state["oshax_pool"].remove(tile_id)
            state["tiles"][tile_id]["colour"] = take["colour"]
        _place(player, tile_id, take["cells"])
    player["free_placement"] = False
    player["hand"].remove(card_id)
    state["discard"].append(card_id)
    _log(state, "%s plays %s." % (player["name"], card["name"]))
    _next_rare_player(state)
    return None


def _act_pass_rare_finds(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    if player_id not in state["passed"]:
        state["passed"].append(player_id)
    state["players"][player_id]["passed"] = True
    _next_rare_player(state)
    return None


def _act_play_anytime(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    card_id = action.get("card")
    if card_id not in player["hand"]:
        return "That card is not in your hand."
    card = data.CARDS[card_id]
    if card["kind"] != "anytime":
        return "Only anytime cards can be played at any time."
    effect = card["effect"]
    tiles = state["tiles"]
    boat = boat_cells(player)
    placed = [tiles[tile_id] for tile_id in player["placed"]]
    cats = [tile for tile in placed if tile["kind"] in ("cat", "oshax")]
    if effect == "fish_per_oshax":
        player["fish"] += 2 * sum(1 for tile in placed if tile["kind"] == "oshax")
    elif effect == "fish_per_lesson":
        player["fish"] += len(player["lessons"])
    elif effect == "fish_per_rare":
        player["fish"] += 2 * sum(1 for tile in placed if tile["kind"] == "rare")
    elif effect == "fish_per_common":
        player["fish"] += sum(1 for tile in placed if tile["kind"] == "common")
    elif effect == "fish_per_colour":
        player["fish"] += len({tile["colour"] for tile in placed if tile["kind"] == "cat"})
    elif effect == "fish_per_cat_colour":
        colour = action.get("colour")
        if not colour:
            return "Choose a colour."
        player["fish"] += sum(1 for tile in cats if tile["colour"] == colour)
    elif effect == "free_placement":
        player["free_placement"] = True
    elif effect == "draw_cards":
        for _ in range(card.get("count", 2)):
            if state["deck"]:
                player["hand"].append(state["deck"].pop())
    elif effect == "bag_tile_place":
        tile_id = _draw_from_bag(state)
        if tile_id is None:
            return "The bag is empty."
        if tiles[tile_id]["kind"] == "rare":
            state["rare_pool"].setdefault(tiles[tile_id]["shape"], []).append(tile_id)
        else:
            player["hand"].remove(card_id)
            state["discard"].append(card_id)
            state["pending"] = {"kind": "place_tile", "player": player_id, "tile": tile_id}
            _log(state, "%s draws a tile from the bag." % player["name"])
            return None
    elif effect == "bag_fill_fields":
        for _ in range(4):
            tile_id = _draw_from_bag(state)
            if tile_id is None:
                break
            if tiles[tile_id]["kind"] == "rare":
                state["rare_pool"].setdefault(tiles[tile_id]["shape"], []).append(tile_id)
            else:
                side = "left" if len(state["fields"]["left"]) <= len(state["fields"]["right"]) else "right"
                state["fields"][side].append(tile_id)
    elif effect == "sell_basket":
        if player["permanent_baskets"] <= 0:
            return "You have no permanent basket to discard."
        player["permanent_baskets"] -= 1
        player["fish"] += 5
    elif effect == "move_cats":
        moved = action.get("tiles") or []
        if len(moved) > 3 or len(set(moved)) != len(moved):
            return "Move up to three different cats."
        for tile_id in moved:
            side = next((name for name in ("left", "right") if tile_id in state["fields"][name]), None)
            if side is None or tiles[tile_id]["kind"] != "cat":
                return "You can only move cats that are in the fields."
            state["fields"][side].remove(tile_id)
            state["fields"]["right" if side == "left" else "left"].append(tile_id)
    elif effect == "gain_basket":
        if state["basket_supply"] <= 0:
            return "No permanent baskets are left in the supply."
        state["basket_supply"] -= 1
        player["permanent_baskets"] += 1
    elif effect == "lessons_for_basket":
        cards = action.get("cards") or []
        if len(cards) != 2 or len(set(cards)) != 2 or any(card not in player["lessons"] for card in cards):
            return "Discard two of your own lesson cards."
        if state["basket_supply"] <= 0:
            return "No permanent baskets are left in the supply."
        for lesson_card in cards:
            player["lessons"].remove(lesson_card)
            state["discard"].append(lesson_card)
        state["basket_supply"] -= 1
        player["permanent_baskets"] += 1
    elif effect == "treasures_for_basket":
        chosen = action.get("tiles") or []
        if len(chosen) != 2 or len(set(chosen)) != 2:
            return "Discard two treasures from your boat."
        for tile_id in chosen:
            if tile_id not in player["placed"] or tiles[tile_id]["kind"] not in ("rare", "common"):
                return "You can only discard treasures that are on your boat."
        if state["basket_supply"] <= 0:
            return "No permanent baskets are left in the supply."
        for tile_id in chosen:
            _remove_tile(player, tile_id)
        state["basket_supply"] -= 1
        player["permanent_baskets"] += 1
    elif effect == "double_rescue":
        player["double_rescue"] += 1
    else:
        return "That card cannot be played."
    player["hand"].remove(card_id)
    state["discard"].append(card_id)
    _log(state, "%s plays %s." % (player["name"], card["name"]))
    return None


def _act_place_pending(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    pending = state["pending"]
    tile = state["tiles"][pending["tile"]]
    cells = action.get("cells") or []
    error = placement_error(player, tile, cells, player["free_placement"])
    if error:
        return error
    _place(player, pending["tile"], cells)
    player["free_placement"] = False
    state["pending"] = None
    _log(state, "%s places the drawn tile." % player["name"])
    return None


def _act_decline_pending(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    state["pending"] = None
    _log(state, "%s cannot fit the drawn tile and returns it to the box." % state["players"][player_id]["name"])
    return None


def _act_next_day(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    state["players"][player_id]["ready"] = True
    if all(player["ready"] for player in state["players"].values()):
        _start_day(state, state["day"] + 1)
    return None


def _act_confirm_end(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    state["players"][player_id]["ready"] = True
    if all(player["ready"] for player in state["players"].values()):
        state["phase"] = "game_over"
        state["game_over"] = True
    return None


_HANDLERS = {
    "draft_pick": _act_draft_pick,
    "buy_cards": _act_buy_cards,
    "choose_public_colour": _act_choose_public_colour,
    "declare_rescue": _act_declare_rescue,
    "rescue": _act_rescue,
    "pass_rescue": _act_pass_rescue,
    "take_map_treasure": _act_take_map_treasure,
    "skip_map_treasure": _act_skip_map_treasure,
    "play_card": _act_play_card,
    "pass_rare_finds": _act_pass_rare_finds,
    "play_anytime": _act_play_anytime,
    "place_pending": _act_place_pending,
    "decline_pending": _act_decline_pending,
    "next_day": _act_next_day,
    "confirm_end": _act_confirm_end,
}


# ---------------------------------------------------------------------------
# Scoring
# ---------------------------------------------------------------------------

def family_points(size: int) -> int:
    if size < 3:
        return 0
    if size in data.FAMILY_SCORES:
        return data.FAMILY_SCORES[size]
    return 40 + 5 * (size - 10)


def _metrics(state: Dict, player: Dict) -> Dict:
    tiles = state["tiles"]
    occupied = boat_cells(player)
    placed = [tiles[tile_id] for tile_id in player["placed"]]
    cats = [tile for tile in placed if tile["kind"] in ("cat", "oshax")]
    tile_colour = {tile["id"]: tile["colour"] for tile in cats if tile.get("colour")}
    neighbours: Dict[str, set] = {tile["id"]: set() for tile in placed}
    for cell, tile_id in occupied.items():
        for dx, dy in NEIGHBOURS:
            other = occupied.get((cell[0] + dx, cell[1] + dy))
            if other and other != tile_id:
                neighbours[tile_id].add(other)
    groups = []
    seen = set()
    for tile_id, colour in tile_colour.items():
        if tile_id in seen:
            continue
        stack = [tile_id]
        seen.add(tile_id)
        group = []
        while stack:
            current = stack.pop()
            group.append(current)
            for other in neighbours[current]:
                if other not in seen and tile_colour.get(other) == colour:
                    seen.add(other)
                    stack.append(other)
        groups.append({"colour": colour, "tiles": group})
    families = [group for group in groups if len(group["tiles"]) >= 3]
    lonely = [group["tiles"][0] for group in groups if len(group["tiles"]) == 1]
    colour_counts: Dict[str, int] = {}
    for colour in tile_colour.values():
        colour_counts[colour] = colour_counts.get(colour, 0) + 1
    edge_tiles = {tile_id for cell, tile_id in occupied.items() if cell in EDGE_CELLS}
    return {
        "occupied": occupied,
        "placed": placed,
        "cats": cats,
        "oshax": [tile for tile in placed if tile["kind"] == "oshax"],
        "rare": [tile for tile in placed if tile["kind"] == "rare"],
        "common": [tile for tile in placed if tile["kind"] == "common"],
        "treasure_ids": [tile["id"] for tile in placed if tile["kind"] in ("rare", "common")],
        "tile_colour": tile_colour,
        "neighbours": neighbours,
        "groups": groups,
        "families": families,
        "lonely": lonely,
        "colour_counts": colour_counts,
        "cats_on_edge": [tile for tile in cats if tile["id"] in edge_tiles],
        "visible_rats": [cell for cell in data.RATS if cell not in occupied],
        "visible_maps": [cell for cell in data.MAPS if cell not in occupied],
        "unfilled_rooms": [
            room for room in data.ROOM_ORDER
            if any(cell not in occupied for cell in data.ROOM_CELLS[room])
        ],
        "empty_rooms": [
            room for room in data.ROOM_ORDER
            if all(cell not in occupied for cell in data.ROOM_CELLS[room])
        ],
        "full_rooms": [
            room for room in data.ROOM_ORDER
            if all(cell in occupied for cell in data.ROOM_CELLS[room])
        ],
    }


def _lesson_points(state: Dict, player_id: str, card: Dict, metrics: Dict, all_metrics: Dict) -> int:
    player = state["players"][player_id]
    effect = card["effect"]
    points = card.get("points", 0)
    if effect == "edge_full":
        return points if all(cell in metrics["occupied"] for cell in EDGE_CELLS) else 0
    if effect == "exactly_cats":
        return points if len(metrics["cats"]) == card["count"] else 0
    if effect == "three_each_colour":
        return points if all(metrics["colour_counts"].get(colour, 0) >= 3 for colour in data.COLOURS) else 0
    if effect == "each_colour_on_edge":
        return points if all(
            any(tile["colour"] == colour for tile in metrics["cats_on_edge"]) for colour in data.COLOURS
        ) else 0
    if effect == "colour_on_edge":
        return points * max(
            (sum(1 for tile in metrics["cats_on_edge"] if tile["colour"] == colour) for colour in data.COLOURS),
            default=0,
        )
    if effect == "exactly_baskets":
        return points if player["permanent_baskets"] == card["count"] else 0
    if effect == "first_in_order":
        return points if state["order"] and state["order"][0] == player_id else 0
    if effect == "lonely_cats":
        return points * len(metrics["lonely"])
    if effect == "largest_family":
        best = max(
            (max((len(group["tiles"]) for group in entry["families"]), default=0) for entry in all_metrics.values()),
            default=0,
        )
        mine = max((len(group["tiles"]) for group in metrics["families"]), default=0)
        return points if best and mine == best else 0
    if effect == "per_rare":
        return points * len(metrics["rare"])
    if effect == "per_common":
        return points * len(metrics["common"])
    if effect == "no_rats":
        return points if not metrics["visible_rats"] else 0
    if effect == "per_rat":
        return points * len(metrics["visible_rats"])
    if effect == "per_lesson":
        return points * len(player["lessons"])
    if effect == "exactly_colour":
        return points if metrics["colour_counts"].get(card["colour"], 0) == card["count"] else 0
    if effect == "exactly_rats":
        return points if len(metrics["visible_rats"]) == card["count"] else 0
    if effect == "exactly_lessons":
        return points if len(player["lessons"]) == card["count"] else 0
    if effect == "exactly_treasures":
        return points if len(metrics["rare"]) + len(metrics["common"]) == card["count"] else 0
    if effect == "per_two_edge_cats":
        return points * (len(metrics["cats_on_edge"]) // 2)
    if effect == "both_captains_full":
        return points if all(room in metrics["full_rooms"] for room in ("captain_stern", "captain_bow")) else 0
    if effect == "both_bedrooms_empty":
        return points if all(room in metrics["empty_rooms"] for room in ("bedroom_port", "bedroom_starboard")) else 0
    if effect == "per_family_4plus":
        return points * sum(1 for group in metrics["families"] if len(group["tiles"]) >= 4)
    if effect == "per_oshax":
        return points * len(metrics["oshax"])
    if effect == "dining_empty":
        return points if "dining" in metrics["empty_rooms"] else 0
    if effect == "third_family_twice":
        sizes = sorted((len(group["tiles"]) for group in metrics["families"]), reverse=True)
        return family_points(sizes[2]) if len(sizes) >= 3 else 0
    if effect == "at_least_fish":
        return points if player["fish"] >= card["count"] else 0
    return 0


def _public_lesson_points(state: Dict, player_id: str, card: Dict, entry: Dict, metrics: Dict) -> int:
    effect = card["effect"]
    points = card.get("points", 0)
    colour = entry["colour"]
    if effect == "pub_colour_on_edge":
        return points * sum(1 for tile in metrics["cats_on_edge"] if tile["colour"] == colour)
    if effect == "pub_colour_cats":
        return points * metrics["colour_counts"].get(colour, 0)
    if effect == "pub_colour_3plus":
        return points if metrics["colour_counts"].get(colour, 0) >= 3 else 0
    if effect == "pub_colour_lonely":
        return points * sum(1 for tile_id in metrics["lonely"] if metrics["tile_colour"].get(tile_id) == colour)
    if effect == "pub_per_lesson":
        return points * len(state["players"][player_id]["lessons"])
    if effect == "pub_per_common":
        return points * len(metrics["common"])
    if effect == "pub_colour_treasure":
        counted = 0
        for tile_id in metrics["treasure_ids"]:
            if any(metrics["tile_colour"].get(other) == colour for other in metrics["neighbours"].get(tile_id, ())):
                counted += 1
        return points * counted
    if effect == "pub_per_visible_map":
        return points * len(metrics["visible_maps"])
    return 0


def score_player(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    all_metrics = {pid: _metrics(state, entry) for pid, entry in state["players"].items()}
    metrics = all_metrics[player_id]
    families = metrics["families"]
    family_total = sum(family_points(len(group["tiles"])) for group in families)
    rare_points = data.RARE_TREASURE_POINTS * len(metrics["rare"])
    lessons = [
        {"card": card_id, "points": _lesson_points(state, player_id, data.CARDS[card_id], metrics, all_metrics)}
        for card_id in player["lessons"]
    ]
    public = [
        {
            "card": entry["card"], "colour": entry["colour"],
            "points": _public_lesson_points(state, player_id, data.CARDS[entry["card"]], entry, metrics),
        }
        for entry in state["public_lessons"]
    ]
    lesson_points = sum(entry["points"] for entry in lessons)
    public_points = sum(entry["points"] for entry in public)
    rat_penalty = data.RAT_PENALTY * len(metrics["visible_rats"])
    room_penalty = data.ROOM_PENALTY * len(metrics["unfilled_rooms"])
    return {
        "families": [
            {"colour": group["colour"], "size": len(group["tiles"]), "points": family_points(len(group["tiles"]))}
            for group in families
        ],
        "family_points": family_total,
        "rare": len(metrics["rare"]),
        "rare_points": rare_points,
        "lessons": lessons,
        "lesson_points": lesson_points,
        "public_lessons": public,
        "public_points": public_points,
        "visible_rats": len(metrics["visible_rats"]),
        "rat_penalty": rat_penalty,
        "unfilled_rooms": metrics["unfilled_rooms"],
        "room_penalty": room_penalty,
        "cats": len(metrics["cats"]),
        "oshax": len(metrics["oshax"]),
        "common": len(metrics["common"]),
        "fish": player["fish"],
        "total": family_total + rare_points + lesson_points + public_points - rat_penalty - room_penalty,
    }


# ---------------------------------------------------------------------------
# Bot
# ---------------------------------------------------------------------------

def _card_value(card: Dict) -> float:
    kind = card["kind"]
    if kind == "rescue":
        baskets = sum(basket["count"] for basket in card["baskets"])
        return 3.0 * baskets + 0.4 * card["speed"] - 0.3 * card["cost"]
    if kind == "lesson":
        return 3.2 - 0.3 * card["cost"]
    if kind == "public_lesson":
        return 1.6 - 0.3 * card["cost"]
    if kind == "treasure":
        return 2.6 - 0.4 * card["cost"]
    if kind == "oshax":
        return 3.4 - 0.3 * card["cost"]
    if kind == "anytime":
        return 2.0 - 0.3 * card["cost"]
    return 0.0


def _placement_score(player: Dict, tile: Dict, cells: Sequence[Tuple[int, int]]) -> float:
    occupied = boat_cells(player)
    tiles = None
    score = 0.0
    for cell in cells:
        if cell in RAT_SET:
            score += 2.0
        colour = data.MAPS.get(cell)
        if colour and tile["kind"] == "cat" and tile["colour"] == colour:
            score += 3.0
        for dx, dy in NEIGHBOURS:
            other = occupied.get((cell[0] + dx, cell[1] + dy))
            if other:
                score += 1.0
    return score


def _best_placement(
    player: Dict, tile: Dict, tiles: Dict, extra: Sequence[Tuple[int, int]] = ()
) -> Optional[List[Tuple[int, int]]]:
    best = None
    best_score = None
    for cells in legal_placements(player, tile, player["free_placement"], extra):
        score = _placement_score(player, tile, cells)
        if best is None or score > best_score:
            best, best_score = cells, score
    return best


def _bot_draft(state: Dict, bot_id: str) -> Dict:
    hand = state["draft"]["hands"][bot_id]
    ranked = sorted(hand, key=lambda card: -_card_value(data.CARDS[card]))
    return {"type": "draft_pick", "step": state["step"], "cards": ranked[:2]}


def _bot_buy(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    picks = state["draft"]["picked"][bot_id]
    budget = max(0, player["fish"] - 6)
    chosen: List[int] = []
    for card in sorted(picks, key=lambda card: -_card_value(data.CARDS[card])):
        cost = data.CARDS[card]["cost"]
        if cost <= budget and _card_value(data.CARDS[card]) > 0.4:
            chosen.append(card)
            budget -= cost
    return {"type": "buy_cards", "step": state["step"], "cards": chosen}


def _bot_public_colour(state: Dict, bot_id: str) -> Dict:
    entry = next(
        item for item in state["public_lessons"]
        if item["owner"] == bot_id and item["needs_colour"] and item["colour"] is None
    )
    metrics = _metrics(state, state["players"][bot_id])
    colour = max(data.COLOURS, key=lambda name: metrics["colour_counts"].get(name, 0))
    return {"type": "choose_public_colour", "step": state["step"], "card": entry["card"], "colour": colour}


def _bot_declare(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    rescue_cards = [card for card in player["hand"] if data.CARDS[card]["kind"] == "rescue"]
    want = min(player["fish"] // data.LEFT_FIELD_COST, 4)
    have = player["permanent_baskets"] - player["baskets_used"]
    chosen: List[int] = []
    for card in sorted(rescue_cards, key=lambda card: -_card_value(data.CARDS[card])):
        if have >= want:
            break
        baskets = sum(basket["count"] for basket in data.CARDS[card]["baskets"])
        if baskets <= 0:
            continue
        chosen.append(card)
        have += baskets
    return {"type": "declare_rescue", "step": state["step"], "cards": chosen}


def _bot_rescue(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    if not _basket_available(player):
        return {"type": "pass_rescue", "step": state["step"]}
    metrics = _metrics(state, player)
    best = None
    for side, cost in (("left", data.LEFT_FIELD_COST), ("right", data.RIGHT_FIELD_COST)):
        if player["fish"] < cost:
            continue
        for tile_id in state["fields"][side]:
            tile = state["tiles"][tile_id]
            cells = _best_placement(player, tile, state["tiles"])
            if cells is None:
                continue
            score = _placement_score(player, tile, cells)
            score += 2.0 * metrics["colour_counts"].get(tile["colour"], 0)
            score -= 0.2 * cost
            if best is None or score > best[0]:
                best = (score, tile_id, cells)
    if best is None:
        return {"type": "pass_rescue", "step": state["step"]}
    return {"type": "rescue", "step": state["step"], "tile": best[1], "cells": [list(cell) for cell in best[2]]}


def _bot_map_bonus(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    for shape in sorted(data.COMMON_SHAPES, key=lambda name: -len(data.COMMON_SHAPES[name])):
        if state["common_pool"].get(shape, 0) <= 0:
            continue
        tile = {"id": "preview", "kind": "common", "colour": None,
                "cells": [[int(x), int(y)] for x, y in data.COMMON_SHAPES[shape]]}
        cells = _best_placement(player, tile, state["tiles"])
        if cells is not None:
            return {
                "type": "take_map_treasure", "step": state["step"], "shape": shape,
                "cells": [list(cell) for cell in cells],
            }
    return {"type": "skip_map_treasure", "step": state["step"]}


def _bot_place_pending(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    tile = state["tiles"][state["pending"]["tile"]]
    cells = _best_placement(player, tile, state["tiles"])
    if cells is None:
        return {"type": "decline_pending", "step": state["step"]}
    return {"type": "place_pending", "step": state["step"], "cells": [list(cell) for cell in cells]}


def _bot_rare_finds(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    for card_id in list(player["hand"]):
        card = data.CARDS[card_id]
        if card["kind"] not in ("treasure", "oshax"):
            continue
        if card["kind"] == "oshax":
            if not state["oshax_pool"]:
                continue
            tile = state["tiles"][state["oshax_pool"][0]]
            cells = _best_placement(player, tile, state["tiles"])
            if cells is None:
                continue
            metrics = _metrics(state, player)
            colour = max(data.COLOURS, key=lambda name: metrics["colour_counts"].get(name, 0))
            return {
                "type": "play_card", "step": state["step"], "card": card_id,
                "takes": [{"source": "oshax", "shape": tile["id"], "colour": colour,
                           "cells": [list(cell) for cell in cells]}],
            }
        plan = _bot_treasure_plan(state, player, card)
        if plan:
            return {"type": "play_card", "step": state["step"], "card": card_id, **plan}
    return {"type": "pass_rare_finds", "step": state["step"]}


def _bot_treasure_plan(state: Dict, player: Dict, card: Dict) -> Optional[Dict]:
    effect = card["effect"]
    reserved: List[Tuple[int, int]] = []

    def common_take(shape: str) -> Optional[Dict]:
        if state["common_pool"].get(shape, 0) <= 0:
            return None
        tile = {"id": "preview", "kind": "common", "colour": None,
                "cells": [[int(x), int(y)] for x, y in data.COMMON_SHAPES[shape]]}
        cells = _best_placement(player, tile, state["tiles"], reserved)
        if cells is None:
            return None
        reserved.extend(cells)
        return {"source": "common", "shape": shape, "cells": [list(cell) for cell in cells]}

    def rare_take() -> Optional[Dict]:
        for shape, pool in state["rare_pool"].items():
            if not pool:
                continue
            tile = state["tiles"][pool[0]]
            cells = _best_placement(player, tile, state["tiles"], reserved)
            if cells is None:
                continue
            reserved.extend(cells)
            return {"source": "rare", "shape": shape, "cells": [list(cell) for cell in cells]}
        return None

    if effect in ("take_rare", "take_rare_or_2common"):
        take = rare_take()
        if take:
            return {"takes": [take], "pay": 0}
    if effect in ("take_2_common", "take_rare_or_2common", "take_2_small_or_pay_2common", "take_3_common"):
        shapes = ["common_1", "common_2", "common_3", "common_L"]
        if effect == "take_2_small_or_pay_2common":
            shapes = ["common_1", "common_2"]
        wanted = {"take_2_common": 2, "take_rare_or_2common": 2,
                  "take_2_small_or_pay_2common": 2, "take_3_common": 3}[effect]
        takes = []
        used: Dict[str, int] = {}
        for _ in range(wanted):
            for shape in shapes:
                if used.get(shape, 0) >= state["common_pool"].get(shape, 0):
                    continue
                take = common_take(shape)
                if take:
                    takes.append(take)
                    used[shape] = used.get(shape, 0) + 1
                    break
            else:
                return None
        pay = 1 if effect == "take_2_small_or_pay_2common" and any(
            take["shape"] not in ("common_1", "common_2") for take in takes) else 0
        if pay > player["fish"]:
            return None
        return {"takes": takes, "pay": pay}
    if effect == "take_small":
        for shape in ("common_1", "common_2"):
            take = common_take(shape)
            if take:
                return {"takes": [take], "pay": 0}
    return None


def _bot_anytime(state: Dict, bot_id: str) -> Optional[Dict]:
    player = state["players"][bot_id]
    for card_id in list(player["hand"]):
        card = data.CARDS[card_id]
        if card["kind"] != "anytime":
            continue
        effect = card["effect"]
        action = {"type": "play_anytime", "step": state["step"], "card": card_id}
        if effect in ("fish_per_oshax", "fish_per_lesson", "fish_per_rare", "fish_per_common", "fish_per_colour"):
            metrics = _metrics(state, player)
            gains = {
                "fish_per_oshax": 2 * len(metrics["oshax"]),
                "fish_per_lesson": len(player["lessons"]),
                "fish_per_rare": 2 * len(metrics["rare"]),
                "fish_per_common": len(metrics["common"]),
                "fish_per_colour": len({tile["colour"] for tile in metrics["placed"] if tile["kind"] == "cat"}),
            }
            if gains[effect] > 0:
                return action
            continue
        if effect == "fish_per_cat_colour":
            metrics = _metrics(state, player)
            colour = max(data.COLOURS, key=lambda name: metrics["colour_counts"].get(name, 0))
            if metrics["colour_counts"].get(colour, 0) <= 0:
                continue
            action["colour"] = colour
            return action
        if effect == "gain_basket":
            if state["basket_supply"] > 0:
                return action
            continue
        if effect == "sell_basket":
            if player["permanent_baskets"] >= 2:
                return action
            continue
        if effect == "draw_cards":
            if state["deck"]:
                return action
            continue
        if effect == "double_rescue":
            if (state["phase"] == "rescue" and state["current"] == bot_id
                    and player["fish"] >= 2 * data.LEFT_FIELD_COST and _basket_available(player)):
                return action
            continue
        if effect == "lessons_for_basket":
            if len(player["lessons"]) >= 3 and state["basket_supply"] > 0:
                action["cards"] = player["lessons"][:2]
                return action
            continue
        if effect == "treasures_for_basket":
            treasures = [tile for tile in player["placed"] if state["tiles"][tile]["kind"] in ("rare", "common")]
            if len(treasures) >= 3 and state["basket_supply"] > 0:
                action["tiles"] = treasures[:2]
                return action
            continue
        if effect == "bag_tile_place":
            if state["bag"] and len(player["boat"]) <= 60:
                return action
            continue
    return None


# ---------------------------------------------------------------------------
# Game module
# ---------------------------------------------------------------------------

BOARD_VIEW = {
    "cols": data.BOARD_COLS,
    "rows": data.BOARD_ROWS,
    "cells": [[col, row, ROOM_OF[(col, row)]] for col, row in HULL],
    "rooms": data.ROOMS,
    "room_order": data.ROOM_ORDER,
    "rats": [[col, row] for col, row in data.RATS],
    "maps": [[col, row, colour] for (col, row), colour in data.MAPS.items()],
    "edge": [[col, row] for col, row in sorted(EDGE_CELLS)],
    "colours": data.COLOUR_INFO,
    "family_scores": {str(size): points for size, points in data.FAMILY_SCORES.items()},
    "common_shapes": {name: [[int(x), int(y)] for x, y in cells] for name, cells in data.COMMON_SHAPES.items()},
}


class IsleOfCatsGame:
    game_id = "isle_of_cats"
    SERVER_HOOKS = GameServerHooks(
        bot_action_visibility="type",
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not CONFIG_VALIDATOR.is_valid(config):
            raise ValueError("Invalid Isle of Cats configuration.")
        if not 2 <= len(players) <= 4:
            raise ValueError("The Isle of Cats needs 2-4 players.")
        ids = [player["player_id"] for player in players]
        if len(set(ids)) != len(ids):
            raise ValueError("Players must be distinct.")
        tiles = build_tiles()
        bag = [tile_id for tile_id, tile in tiles.items() if tile["kind"] in ("cat", "rare")]
        random.shuffle(bag)
        deck = list(data.DECK_IDS)
        random.shuffle(deck)
        order = list(ids)
        random.shuffle(order)
        state = {
            "game_id": IsleOfCatsGame.game_id,
            "config": config,
            "step": 0,
            "day": 1,
            "phase": "explore_draft",
            "players": {
                player["player_id"]: {
                    "name": player.get("name", "Player"),
                    "fish": 0,
                    "hand": [],
                    "lessons": [],
                    "boat": {},
                    "placed": [],
                    "permanent_baskets": 1,
                    "baskets_used": 0,
                    "regular_baskets": 0,
                    "broken_baskets": 0,
                    "free_placement": False,
                    "double_rescue": 0,
                    "declared": [],
                    "declared_done": False,
                    "bought": False,
                    "passed": False,
                    "ready": False,
                    "rescued_today": 0,
                    "maps_triggered": [],
                }
                for player in players
            },
            "order": order,
            "current": None,
            "turn_rescues": 0,
            "turn_allowed": 1,
            "passed": [],
            "deck": deck,
            "discard": [],
            "bag": bag,
            "tiles": tiles,
            "fields": {"left": [], "right": []},
            "rare_pool": {},
            "common_pool": {
                shape: data.COMMON_TREASURE_STOCK[len(players)] for shape in data.COMMON_SHAPES
            },
            "common_counter": 0,
            "oshax_pool": list(data.OSHAX_SHAPES),
            "basket_supply": 10 - len(players),
            "public_lessons": [],
            "draft": {"round": 0, "hands": {}, "picked": {}, "done": {}, "finished": False},
            "pending": None,
            "day_summary": None,
            "scores": {},
            "winners": [],
            "game_over": False,
            "log": [],
        }
        _start_day(state, 1)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        player = state["players"][player_id]
        pending = state["pending"]
        if pending is not None:
            if pending["player"] != player_id:
                return []
            if pending["kind"] == "map_bonus":
                actions = ["skip_map_treasure"]
                if any(count > 0 for count in state["common_pool"].values()):
                    actions.insert(0, "take_map_treasure")
                return actions
            tile = state["tiles"][pending["tile"]]
            if has_legal_placement(player, tile, player["free_placement"]):
                return ["place_pending"]
            return ["decline_pending"]
        phase = state["phase"]
        actions: List[str] = []
        if phase == "explore_draft":
            draft = state["draft"]
            if not draft["done"].get(player_id) and len(draft["hands"].get(player_id, [])) >= 2:
                actions.append("draft_pick")
        elif phase == "explore_buy":
            if not player["bought"]:
                actions.append("buy_cards")
        elif phase == "lessons":
            if any(
                entry["owner"] == player_id and entry["needs_colour"] and entry["colour"] is None
                for entry in state["public_lessons"]
            ):
                actions.append("choose_public_colour")
        elif phase == "rescue_declare":
            if state["current"] == player_id:
                actions.append("declare_rescue")
        elif phase == "rescue":
            if state["current"] == player_id:
                actions.append("pass_rescue")
                if _can_rescue_any(state, player_id):
                    actions.append("rescue")
        elif phase == "rare_finds":
            if state["current"] == player_id:
                actions.append("pass_rare_finds")
                if _has_rare_card(state, player_id):
                    actions.append("play_card")
        elif phase == "day_end":
            if not player["ready"]:
                actions.append("next_day")
        elif phase == "final_review":
            if not player["ready"]:
                actions.append("confirm_end")
        elif phase == "game_over":
            return []
        if phase not in ("day_end", "final_review", "game_over"):
            if any(data.CARDS[card]["kind"] == "anytime" for card in player["hand"]):
                actions.append("play_anytime")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action."
        if action["step"] != state["step"]:
            return [], "This decision is no longer available."
        kind = action["type"]
        if kind not in IsleOfCatsGame.get_legal_actions(state, player_id):
            return [], "That action is not available now."
        error = _HANDLERS[kind](state, player_id, action)
        if error:
            return [], error
        state["step"] += 1
        return [{"type": "isle_of_cats:%s" % kind}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        visible: Dict[str, Dict] = {}
        for tile_id in state["fields"]["left"] + state["fields"]["right"]:
            visible[tile_id] = state["tiles"][tile_id]
        for pool in state["rare_pool"].values():
            for tile_id in pool:
                visible[tile_id] = state["tiles"][tile_id]
        for tile_id in state["oshax_pool"]:
            visible[tile_id] = state["tiles"][tile_id]
        for player in state["players"].values():
            for tile_id in player["placed"]:
                visible[tile_id] = state["tiles"][tile_id]
        if state["pending"] and state["pending"].get("tile"):
            tile_id = state["pending"]["tile"]
            visible[tile_id] = state["tiles"][tile_id]
        revealed = state["phase"] not in ("explore_draft", "explore_buy", "lessons", "rescue_declare")
        players = {}
        for player_id, player in state["players"].items():
            players[player_id] = {
                "name": player["name"],
                "fish": player["fish"],
                "boat": dict(player["boat"]),
                "placed": list(player["placed"]),
                "hand_count": len(player["hand"]),
                "lesson_count": len(player["lessons"]),
                "permanent_baskets": player["permanent_baskets"],
                "baskets_used": player["baskets_used"],
                "regular_baskets": player["regular_baskets"],
                "broken_baskets": player["broken_baskets"],
                "declared_count": len(player["declared"]),
                "declared": list(player["declared"]) if revealed or player_id == viewer_id else [],
                "passed": player["passed"],
                "ready": player["ready"],
                "bought": player["bought"],
                "free_placement": player["free_placement"],
                "double_rescue": player["double_rescue"],
                "rescued_today": player.get("rescued_today", 0),
            }
        draft = state["draft"]
        mine = viewer_id in state["players"]
        view = {
            "game_id": IsleOfCatsGame.game_id,
            "step": state["step"],
            "day": state["day"],
            "phase": state["phase"],
            "order": list(state["order"]),
            "current": state["current"],
            "passed": list(state["passed"]),
            "turn_rescues": state["turn_rescues"],
            "turn_allowed": state["turn_allowed"],
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "bag_count": len(state["bag"]),
            "fields": copy.deepcopy(state["fields"]),
            "rare_pool": {shape: list(pool) for shape, pool in state["rare_pool"].items()},
            "common_pool": dict(state["common_pool"]),
            "oshax_pool": list(state["oshax_pool"]),
            "basket_supply": state["basket_supply"],
            "public_lessons": copy.deepcopy(state["public_lessons"]),
            "pending": copy.deepcopy(state["pending"]) if state["pending"] else None,
            "day_summary": copy.deepcopy(state["day_summary"]),
            "scores": copy.deepcopy(state["scores"]),
            "winners": list(state["winners"]),
            "game_over": state["game_over"],
            "log": copy.deepcopy(state["log"][-40:]),
            "players": players,
            "tiles": copy.deepcopy(visible),
            "cards": copy.deepcopy(data.CARDS),
            "board": BOARD_VIEW,
            "you": viewer_id,
            "hand": list(state["players"][viewer_id]["hand"]) if mine else [],
            "lessons": list(state["players"][viewer_id]["lessons"]) if mine else [],
            "draft": {
                "round": draft["round"],
                "finished": draft["finished"],
                "my_hand": list(draft["hands"].get(viewer_id, [])) if mine else [],
                "my_picks": list(draft["picked"].get(viewer_id, [])) if mine else [],
                "hand_counts": {pid: len(hand) for pid, hand in draft["hands"].items()},
                "picked_counts": {pid: len(picks) for pid, picks in draft["picked"].items()},
                "done": dict(draft["done"]),
            },
            "legal_actions": IsleOfCatsGame.get_legal_actions(state, viewer_id),
        }
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        actions = IsleOfCatsGame.get_legal_actions(state, bot_id)
        if not actions:
            return None
        pending = state["pending"]
        if pending is not None and pending["player"] == bot_id:
            if pending["kind"] == "map_bonus":
                return _bot_map_bonus(state, bot_id)
            return _bot_place_pending(state, bot_id)
        phase = state["phase"]
        if phase == "explore_draft" and "draft_pick" in actions:
            return _bot_draft(state, bot_id)
        if phase == "explore_buy" and "buy_cards" in actions:
            return _bot_buy(state, bot_id)
        if phase == "lessons" and "choose_public_colour" in actions:
            return _bot_public_colour(state, bot_id)
        if phase == "rescue_declare" and "declare_rescue" in actions:
            return _bot_declare(state, bot_id)
        if phase == "rescue" and state["current"] == bot_id:
            if "rescue" not in actions:
                return {"type": "pass_rescue", "step": state["step"]}
            return _bot_rescue(state, bot_id)
        if phase == "rare_finds" and state["current"] == bot_id:
            return _bot_rare_finds(state, bot_id)
        if phase == "day_end" and "next_day" in actions:
            return {"type": "next_day", "step": state["step"]}
        if phase == "final_review" and "confirm_end" in actions:
            return {"type": "confirm_end", "step": state["step"]}
        if "play_anytime" in actions:
            return _bot_anytime(state, bot_id)
        return None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        state = copy.deepcopy(payload)
        state.setdefault("public_lessons", [])
        state.setdefault("pending", None)
        state.setdefault("day_summary", None)
        state.setdefault("scores", {})
        state.setdefault("winners", [])
        state.setdefault("log", [])
        return state
