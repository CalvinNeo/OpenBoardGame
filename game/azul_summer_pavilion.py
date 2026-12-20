"""Azul: Summer Pavilion (花砖物语：夏日行宫).

The rules follow the official rulebook.  Component data (space numbers,
pillars, statues, windows, wild order and end-game bonuses) lives in
``game/assets/azul_summer_pavilion/board.json``; see ``designs/task241.md``
for the sources and for the rule interpretations this implementation uses.

Only the standard (coloured stars) side of the player board is implemented.
The monochrome variant side uses a different set of space numbers that could
not be verified from an authoritative source, so it is left out.
"""
import copy
import json
import math
import os
import random
from typing import Dict, List, Optional, Tuple
from game.server_hooks import GameServerHooks

_DATA_PATH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    "assets",
    "azul_summer_pavilion",
    "board.json",
)
with open(_DATA_PATH, encoding="utf-8") as _handle:
    DATA = json.load(_handle)

COLORS: List[str] = list(DATA["colors"])
TILES_PER_COLOR = int(DATA["tiles_per_color"])
FACTORY_COUNT_BY_PLAYERS: Dict[int, int] = {
    int(key): int(value) for key, value in DATA["factory_count"].items()
}
FACTORY_TILES = int(DATA["factory_tiles"])
SUPPLY_SPACES = int(DATA["supply_spaces"])
ROUNDS = int(DATA["rounds"])
WILD_ORDER: List[str] = list(DATA["wild_order"])
START_SCORE = int(DATA["start_score"])
MIN_SCORE = int(DATA["min_score"])
CORNER_SLOTS = int(DATA["corner_slots"])
NUMBER_BONUS: Dict[int, int] = {int(key): int(value) for key, value in DATA["number_bonus"].items()}
STARS: List[Dict] = list(DATA["stars"])
CELLS_PER_STAR = 6
SPACE_COUNT = len(STARS) * CELLS_PER_STAR
STAR_INDEX: Dict[str, int] = {star["id"]: index for index, star in enumerate(STARS)}
CENTER_STAR = STAR_INDEX["center"]
CELL_DIRECTIONS: List[str] = list(DATA["cell_directions"])
LOG_LIMIT = 80

SPACE_STAR: List[int] = []
SPACE_NUMBER: List[int] = []
for _star_index, _star in enumerate(STARS):
    for _cell in range(CELLS_PER_STAR):
        SPACE_STAR.append(_star_index)
        SPACE_NUMBER.append(int(_star["numbers"][_cell]))

NUMBER_SPACES: Dict[int, List[int]] = {
    number: [space for space, value in enumerate(SPACE_NUMBER) if value == number]
    for number in range(1, CELLS_PER_STAR + 1)
}


def _space_of(star_id: str, cell_index: int) -> int:
    return STAR_INDEX[star_id] * CELLS_PER_STAR + cell_index


FEATURES: List[Dict] = [
    {
        "id": feature["id"],
        "kind": feature["kind"],
        "tiles": int(feature["tiles"]),
        "angle": int(feature["angle"]),
        "cells": [_space_of(star_id, cell) for star_id, cell in feature["cells"]],
    }
    for feature in DATA["features"]
]
FEATURES_BY_SPACE: Dict[int, List[Dict]] = {space: [] for space in range(SPACE_COUNT)}
for _feature in FEATURES:
    for _space in _feature["cells"]:
        FEATURES_BY_SPACE[_space].append(_feature)

# Clockwise from the upper right, in maths degrees (y pointing up).
_CELL_ANGLES = [30, 330, 270, 210, 150, 90]


def _polar(radius: float, degrees: float) -> Tuple[float, float]:
    radians = math.radians(degrees)
    return (round(radius * math.cos(radians), 4), round(radius * math.sin(radians), 4))


def _add(first: Tuple[float, float], second: Tuple[float, float]) -> Tuple[float, float]:
    return (round(first[0] + second[0], 4), round(first[1] + second[1], 4))


def _build_geometry() -> Dict:
    """Positions in board units, where one cell edge is 1 and y points up."""
    stars = []
    for star_index, star in enumerate(STARS):
        center = (0.0, 0.0) if star["id"] == "center" else _polar(3.0, float(star["beta"]))
        cells = []
        for cell in range(CELLS_PER_STAR):
            angle = _CELL_ANGLES[cell]
            points = [
                center,
                _add(center, _polar(1.0, angle - 30)),
                _add(center, _polar(math.sqrt(3.0), angle)),
                _add(center, _polar(1.0, angle + 30)),
            ]
            cells.append(
                {
                    "index": cell,
                    "space": star_index * CELLS_PER_STAR + cell,
                    "number": SPACE_NUMBER[star_index * CELLS_PER_STAR + cell],
                    "angle": angle,
                    "direction": CELL_DIRECTIONS[cell],
                    "points": points,
                    "center": _add(center, _polar(math.sqrt(3.0) / 2.0, angle)),
                    "label": _add(center, _polar(math.sqrt(3.0) - 0.46, angle)),
                }
            )
        stars.append(
            {
                "id": star["id"],
                "index": star_index,
                "color": star["color"],
                "beta": star["beta"],
                "end_bonus": star["end_bonus"],
                "center": center,
                "cells": cells,
            }
        )
    features = []
    for feature in FEATURES:
        if feature["kind"] == "pillar":
            position = _polar(1.5, feature["angle"])
        elif feature["kind"] == "statue":
            position = _polar(1.5 * math.sqrt(3.0), feature["angle"])
        else:
            position = _polar(4.5, feature["angle"])
        entry = dict(feature)
        entry["position"] = position
        features.append(entry)
    return {
        "stars": stars,
        "features": features,
        "numbers": {str(key): value for key, value in sorted(NUMBER_BONUS.items())},
        "corner_slots": CORNER_SLOTS,
        "colors": COLORS,
    }


BOARD_GEOMETRY = _build_geometry()


def _new_hand() -> Dict[str, int]:
    return {color: 0 for color in COLORS}


def _hand_total(hand: Dict[str, int]) -> int:
    return sum(hand.values())


def _new_breakdown() -> Dict[str, int]:
    return {
        "placement": 0,
        "penalties": 0,
        "star_bonus": 0,
        "number_bonus": 0,
        "corner_penalty": 0,
        "total": START_SCORE,
    }


def _new_round_stats() -> Dict:
    return {
        "placed": 0,
        "discarded": 0,
        "bonus_tiles": 0,
        "penalty": 0,
        "passed": False,
        "token": False,
    }


def _wild_color(state: Dict) -> str:
    return WILD_ORDER[(int(state.get("round", 1)) - 1) % len(WILD_ORDER)]


def _build_bag() -> List[str]:
    bag: List[str] = []
    for color in COLORS:
        bag.extend([color] * TILES_PER_COLOR)
    random.shuffle(bag)
    return bag


def _draw(state: Dict, count: int) -> List[str]:
    drawn: List[str] = []
    for _ in range(count):
        if not state["bag"]:
            if state["tower"]:
                state["bag"] = list(state["tower"])
                state["tower"] = []
                random.shuffle(state["bag"])
            else:
                break
        drawn.append(state["bag"].pop())
    return drawn


def _fill_factories(state: Dict) -> List[List[str]]:
    count = FACTORY_COUNT_BY_PLAYERS[len(state["turn_order"])]
    return [_draw(state, FACTORY_TILES) for _ in range(count)]


def _refill_supply(state: Dict) -> None:
    supply = state["supply"]
    for index in range(len(supply)):
        if supply[index] is None:
            drawn = _draw(state, 1)
            supply[index] = drawn[0] if drawn else None


def _lose_points(pdata: Dict, amount: int) -> int:
    """Move the score marker back, never past the first space of the track."""
    if amount <= 0:
        return 0
    lost = max(0, min(int(amount), pdata["score"] - MIN_SCORE))
    if lost:
        pdata["score"] -= lost
        pdata["score_breakdown"]["penalties"] += lost
        pdata["round_stats"]["penalty"] += lost
    return lost


def _log(state: Dict, entry: Dict) -> None:
    entry = dict(entry)
    entry["round"] = state.get("round", 1)
    state.setdefault("log", []).append(entry)
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


def _neighbour_points(board: List[Optional[str]], space: int) -> int:
    """1 point for the tile plus 1 for each filled neighbour on the same star."""
    cell = space % CELLS_PER_STAR
    base = space - cell
    left = base + (cell + 1) % CELLS_PER_STAR
    right = base + (cell - 1) % CELLS_PER_STAR
    return 1 + int(board[left] is not None) + int(board[right] is not None)


def _center_colors(board: List[Optional[str]]) -> set:
    base = CENTER_STAR * CELLS_PER_STAR
    return {board[base + cell] for cell in range(CELLS_PER_STAR) if board[base + cell] is not None}


def _payment_options(
    hand: Dict[str, int], color: str, wild: str, need: int
) -> Optional[Tuple[int, int]]:
    """Return (min_wild, max_wild) that can pay for a space, or None.

    A space numbered N consumes N tiles: one tile of the space colour goes on
    the board and the other N-1 tiles of that colour and/or of this round's
    wild colour go into the tower.
    """
    if hand.get(color, 0) < 1:
        return None
    extra = need - 1
    available_color = hand[color] - 1
    available_wild = hand.get(wild, 0) if wild != color else 0
    if available_color + available_wild < extra:
        return None
    return max(0, extra - available_color), min(extra, available_wild)


def _legal_placements(state: Dict, player_id: str) -> List[Tuple[int, str]]:
    pdata = state["players"][player_id]
    board = pdata["board"]
    hand = pdata["hand"]
    wild = _wild_color(state)
    center = _center_colors(board)
    options: List[Tuple[int, str]] = []
    for space in range(SPACE_COUNT):
        if board[space] is not None:
            continue
        star_color = STARS[SPACE_STAR[space]]["color"]
        colors = [star_color] if star_color else [c for c in COLORS if c not in center]
        for color in colors:
            if _payment_options(hand, color, wild, SPACE_NUMBER[space]) is not None:
                options.append((space, color))
    return options


def _source_tiles(state: Dict, source: object, source_index: object) -> Optional[List[str]]:
    if source == "factory":
        if (
            not isinstance(source_index, int)
            or isinstance(source_index, bool)
            or source_index < 0
            or source_index >= len(state["factories"])
        ):
            return None
        return state["factories"][source_index]
    if source == "center":
        return state["center"]
    return None


def _legal_take_colors(state: Dict, tiles: List[str]) -> List[str]:
    wild = _wild_color(state)
    only_wild = all(tile == wild for tile in tiles)
    return [
        color
        for color in COLORS
        if color in tiles and not (color == wild and not only_wild)
    ]


def _market_empty(state: Dict) -> bool:
    return not any(state["factories"]) and not state["center"]


def _apply_take(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    pdata = state["players"][player_id]
    source = action.get("source")
    source_index = action.get("source_index")
    color = action.get("color")
    tiles = _source_tiles(state, source, source_index)
    if tiles is None:
        return [], "invalid source"
    if color not in COLORS or color not in tiles:
        return [], "colour not available"
    if color not in _legal_take_colors(state, tiles):
        return [], "wild tiles can only be taken one at a time"

    wild = _wild_color(state)
    if color == wild:
        taken = [wild]
    else:
        taken = [color] * tiles.count(color)
        if wild in tiles:
            taken.append(wild)
    pool = list(tiles)
    for tile in taken:
        pool.remove(tile)

    token = False
    if source == "factory":
        state["factories"][source_index] = []
        state["center"].extend(pool)
    else:
        state["center"] = pool
        if state.get("start_token_in_center"):
            token = True
            state["start_token_in_center"] = False
            state["next_start_player"] = player_id
            for pid, other in state["players"].items():
                other["has_start_token"] = pid == player_id
            pdata["round_stats"]["token"] = True

    for tile in taken:
        pdata["hand"][tile] = pdata["hand"].get(tile, 0) + 1
    penalty = _lose_points(pdata, len(taken)) if token else 0
    _log(
        state,
        {
            "kind": "take",
            "player_id": player_id,
            "source": source,
            "source_index": source_index if source == "factory" else None,
            "color": color,
            "count": len(taken),
            "wild": bool(color != wild and wild in taken),
            "token": token,
            "penalty": penalty,
        },
    )
    _end_draft_turn(state)
    return [], None


def _begin_placing(state: Dict) -> None:
    start = state.get("next_start_player") or state.get("start_player") or state["turn_order"][0]
    order = state["turn_order"]
    index = order.index(start)
    state["placing_order"] = order[index:] + order[:index]
    for pid in order:
        state["players"][pid]["passed"] = False
    state["phase"] = "placing"
    state["pending"] = None
    state["current_turn"] = None
    _log(state, {"kind": "placing", "player_id": start})
    _advance_placing_turn(state)


def _end_draft_turn(state: Dict) -> None:
    if _market_empty(state):
        _begin_placing(state)
        return
    order = state["turn_order"]
    index = order.index(state["current_turn"])
    state["current_turn"] = order[(index + 1) % len(order)]


def _advance_placing_turn(state: Dict) -> None:
    order = state.get("placing_order") or state["turn_order"]
    current = state.get("current_turn")
    index = order.index(current) if current in order else -1
    total = len(order)
    for step in range(1, total + 1):
        candidate = order[(index + step) % total]
        pdata = state["players"][candidate]
        # A player who passed, or who has nothing left to play, is skipped.
        if not pdata["passed"] and _hand_total(pdata["hand"]) > 0:
            state["current_turn"] = candidate
            return
    _end_round(state)


def _apply_place(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    pdata = state["players"][player_id]
    space = action.get("space")
    color = action.get("color")
    if (
        not isinstance(space, int)
        or isinstance(space, bool)
        or space < 0
        or space >= SPACE_COUNT
    ):
        return [], "invalid space"
    if color not in COLORS:
        return [], "invalid colour"
    if pdata["board"][space] is not None:
        return [], "space is already filled"
    star_color = STARS[SPACE_STAR[space]]["color"]
    if star_color is None:
        if color in _center_colors(pdata["board"]):
            return [], "that colour is already on the centre star"
    elif color != star_color:
        return [], "wrong colour for this star"

    need = SPACE_NUMBER[space]
    wild = _wild_color(state)
    options = _payment_options(pdata["hand"], color, wild, need)
    if options is None:
        return [], "not enough tiles"
    min_wild, max_wild = options
    wild_used = action.get("wild")
    if wild_used is None:
        wild_used = min_wild
    if (
        not isinstance(wild_used, int)
        or isinstance(wild_used, bool)
        or wild_used < min_wild
        or wild_used > max_wild
    ):
        return [], "invalid wild tile count"
    colour_pay = need - 1 - wild_used

    hand = pdata["hand"]
    hand[color] -= 1 + colour_pay
    if wild != color:
        hand[wild] -= wild_used
    discarded = [color] * colour_pay + [wild] * wild_used
    state["tower"].extend(discarded)

    board = pdata["board"]
    points = _neighbour_points(board, space)
    board[space] = color
    pdata["score"] += points
    pdata["score_breakdown"]["placement"] += points
    pdata["round_stats"]["placed"] += 1
    pdata["round_stats"]["discarded"] += len(discarded)

    completed = []
    bonus_tiles = 0
    for feature in FEATURES_BY_SPACE[space]:
        if feature["id"] in pdata["features_taken"]:
            continue
        if all(board[cell] is not None for cell in feature["cells"]):
            pdata["features_taken"].append(feature["id"])
            completed.append(feature["id"])
            bonus_tiles += feature["tiles"]

    available = [index for index, tile in enumerate(state["supply"]) if tile is not None]
    granted = min(bonus_tiles, len(available))
    _log(
        state,
        {
            "kind": "place",
            "player_id": player_id,
            "space": space,
            "color": color,
            "number": need,
            "wild_used": wild_used,
            "points": points,
            "features": completed,
            "bonus_tiles": granted,
        },
    )
    if granted > 0:
        state["phase"] = "bonus_pick"
        state["pending"] = {
            "player_id": player_id,
            "count": granted,
            "features": completed,
        }
        return [], None
    if bonus_tiles and not available:
        _log(state, {"kind": "bonus_empty", "player_id": player_id, "features": completed})
    _advance_placing_turn(state)
    return [], None


def _apply_pick_bonus(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    pending = state.get("pending") or {}
    if pending.get("player_id") != player_id:
        return [], "no bonus tiles to pick"
    indices = action.get("indices")
    count = int(pending.get("count", 0))
    supply = state["supply"]
    if (
        not isinstance(indices, list)
        or len(indices) != count
        or len(set(indices)) != len(indices)
    ):
        return [], "pick exactly %d supply tiles" % count
    for index in indices:
        if (
            not isinstance(index, int)
            or isinstance(index, bool)
            or index < 0
            or index >= len(supply)
            or supply[index] is None
        ):
            return [], "invalid supply space"
    pdata = state["players"][player_id]
    taken = []
    for index in indices:
        tile = supply[index]
        taken.append(tile)
        pdata["hand"][tile] = pdata["hand"].get(tile, 0) + 1
        supply[index] = None
    pdata["round_stats"]["bonus_tiles"] += len(taken)
    _log(state, {"kind": "bonus", "player_id": player_id, "tiles": taken, "features": pending.get("features", [])})
    state["pending"] = None
    state["phase"] = "placing"
    # The supply is refilled before the next player's turn.
    _refill_supply(state)
    _advance_placing_turn(state)
    return [], None


def _apply_pass(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    pdata = state["players"][player_id]
    keep = action.get("keep")
    if keep is None:
        keep = []
    if not isinstance(keep, list) or len(keep) > CORNER_SLOTS:
        return [], "you may keep at most %d tiles" % CORNER_SLOTS
    hand = dict(pdata["hand"])
    for color in keep:
        if color not in COLORS or hand.get(color, 0) < 1:
            return [], "tile is not in your hand"
        hand[color] -= 1

    discarded = _hand_total(hand)
    for color, count in hand.items():
        if count:
            state["tower"].extend([color] * count)
    penalty = _lose_points(pdata, discarded)
    pdata["hand"] = _new_hand()
    pdata["corners"] = list(keep)
    pdata["passed"] = True
    pdata["round_stats"]["passed"] = True
    pdata["round_stats"]["discarded"] += discarded
    _log(
        state,
        {
            "kind": "pass",
            "player_id": player_id,
            "kept": list(keep),
            "discarded": discarded,
            "penalty": penalty,
        },
    )
    _advance_placing_turn(state)
    return [], None


def _stars_summary(board: List[Optional[str]]) -> List[str]:
    done = []
    for star_index, star in enumerate(STARS):
        base = star_index * CELLS_PER_STAR
        if all(board[base + cell] is not None for cell in range(CELLS_PER_STAR)):
            done.append(star["id"])
    return done


def _numbers_summary(board: List[Optional[str]]) -> List[int]:
    return [
        number
        for number in sorted(NUMBER_BONUS)
        if all(board[space] is not None for space in NUMBER_SPACES[number])
    ]


def _end_round(state: Dict) -> None:
    finished = int(state.get("round", 1))
    players = []
    for pid in state["turn_order"]:
        pdata = state["players"][pid]
        stats = pdata["round_stats"]
        players.append(
            {
                "player_id": pid,
                "score": pdata["score"],
                "placed": stats["placed"],
                "discarded": stats["discarded"],
                "bonus_tiles": stats["bonus_tiles"],
                "penalty": stats["penalty"],
                "passed": stats["passed"],
                "token": stats["token"],
            }
        )
    state["round_summary"] = {
        "round": finished,
        "players": players,
        "next_start_player": state.get("next_start_player") or state.get("start_player"),
        "next_wild": WILD_ORDER[finished] if finished < len(WILD_ORDER) else None,
    }
    state["pending"] = None
    state["current_turn"] = None
    state["ready"] = []
    if finished >= ROUNDS:
        _final_scoring(state)
        state["phase"] = "final_review"
    else:
        state["phase"] = "round_end"


def _start_next_round(state: Dict) -> None:
    state["round"] = int(state.get("round", 1)) + 1
    state["ready"] = []
    state["center"] = []
    state["start_token_in_center"] = True
    state["round_summary"] = None
    start_player = (
        state.get("next_start_player")
        or state.get("start_player")
        or state["turn_order"][0]
    )
    state["next_start_player"] = None
    state["start_player"] = start_player
    state["current_turn"] = start_player
    for pid in state["turn_order"]:
        pdata = state["players"][pid]
        for color in pdata["corners"]:
            pdata["hand"][color] = pdata["hand"].get(color, 0) + 1
        pdata["corners"] = []
        pdata["passed"] = False
        pdata["has_start_token"] = False
        pdata["round_stats"] = _new_round_stats()
    state["factories"] = _fill_factories(state)
    state["phase"] = "drafting"
    _log(state, {"kind": "round_start", "player_id": start_player})
    if _market_empty(state):
        # No tiles left at all: there is nothing to draft, so play moves on.
        _begin_placing(state)


def _final_scoring(state: Dict) -> None:
    final: Dict[str, Dict] = {}
    for pid in state["turn_order"]:
        pdata = state["players"][pid]
        board = pdata["board"]
        stars = _stars_summary(board)
        numbers = _numbers_summary(board)
        star_bonus = sum(int(STARS[STAR_INDEX[star]]["end_bonus"]) for star in stars)
        number_bonus = sum(NUMBER_BONUS[number] for number in numbers)
        pdata["score"] += star_bonus + number_bonus
        pdata["score_breakdown"]["star_bonus"] = star_bonus
        pdata["score_breakdown"]["number_bonus"] = number_bonus
        corner_tiles = len(pdata["corners"])
        corner_penalty = max(0, min(corner_tiles, pdata["score"] - MIN_SCORE))
        pdata["score"] -= corner_penalty
        pdata["score_breakdown"]["corner_penalty"] = corner_penalty
        pdata["score_breakdown"]["total"] = pdata["score"]
        final[pid] = {
            "player_id": pid,
            "placement": pdata["score_breakdown"]["placement"],
            "penalties": pdata["score_breakdown"]["penalties"],
            "star_bonus": star_bonus,
            "stars": stars,
            "number_bonus": number_bonus,
            "numbers": numbers,
            "corner_tiles": corner_tiles,
            "corner_penalty": corner_penalty,
            "total": pdata["score"],
        }
    state["final"] = final
    scores = {pid: pdata["score"] for pid, pdata in state["players"].items()}
    if scores:
        best = max(scores.values())
        state["winner"] = [pid for pid in state["turn_order"] if scores.get(pid) == best]
    else:
        state["winner"] = []


def _confirm(state: Dict, player_id: str, kind: str) -> Tuple[List[Dict], Optional[str]]:
    ready = state.setdefault("ready", [])
    if player_id not in ready:
        ready.append(player_id)
    if set(ready) >= set(state["turn_order"]):
        if kind == "next_round":
            _start_next_round(state)
        else:
            state["phase"] = "game_over"
            state["game_over"] = True
    return [], None


# --------------------------------------------------------------------------- bot


def _bot_colour_need(board: List[Optional[str]], color: str) -> int:
    """Tiles of this colour still worth holding for the board as it stands."""
    need = 0
    base = STAR_INDEX[color] * CELLS_PER_STAR
    for cell in range(CELLS_PER_STAR):
        if board[base + cell] is None:
            need += SPACE_NUMBER[base + cell]
    center_base = CENTER_STAR * CELLS_PER_STAR
    if color not in _center_colors(board):
        free = [
            SPACE_NUMBER[center_base + cell]
            for cell in range(CELLS_PER_STAR)
            if board[center_base + cell] is None
        ]
        if free:
            need += min(free)
    return need


def _bot_hand_value(board: List[Optional[str]], hand: Dict[str, int], wild: Optional[str]) -> float:
    value = 0.0
    for color in COLORS:
        count = hand.get(color, 0)
        if count <= 0:
            continue
        useful = min(count, _bot_colour_need(board, color))
        value += useful * 0.55 + (count - useful) * 0.05
    if wild:
        value += hand.get(wild, 0) * 0.4
    return value


def _bot_board_value(board: List[Optional[str]]) -> float:
    value = 0.0
    for star_index, star in enumerate(STARS):
        base = star_index * CELLS_PER_STAR
        filled = sum(1 for cell in range(CELLS_PER_STAR) if board[base + cell] is not None)
        if filled:
            value += int(star["end_bonus"]) * 0.8 * (filled / float(CELLS_PER_STAR)) ** 2
    for number, bonus in NUMBER_BONUS.items():
        filled = sum(1 for space in NUMBER_SPACES[number] if board[space] is not None)
        if filled >= 2:
            value += bonus * 0.45 * (filled / 7.0) ** 3
    return value


def _bot_focus_star(
    board: List[Optional[str]], hand: Dict[str, int], wild: str
) -> Optional[int]:
    """The star the player is closest to finishing; placements there get a push."""
    best = None
    best_score = None
    center = _center_colors(board)
    for star_index, star in enumerate(STARS):
        base = star_index * CELLS_PER_STAR
        filled = sum(1 for cell in range(CELLS_PER_STAR) if board[base + cell] is not None)
        if filled >= CELLS_PER_STAR:
            continue
        remaining = sum(
            SPACE_NUMBER[base + cell]
            for cell in range(CELLS_PER_STAR)
            if board[base + cell] is None
        )
        if star["color"] is None:
            available = sum(hand.get(color, 0) for color in COLORS if color not in center)
        else:
            available = hand.get(star["color"], 0)
        score = filled * 3.0 + available - 0.25 * remaining
        if best_score is None or score > best_score:
            best, best_score = star_index, score
    return best


def _bot_step_value(
    board: List[Optional[str]], space: int, focus: Optional[int] = None
) -> float:
    """What one placement is worth right now: points, bonuses and progress."""
    star_index = SPACE_STAR[space]
    base = star_index * CELLS_PER_STAR
    value = float(_neighbour_points(board, space))
    for feature in FEATURES_BY_SPACE[space]:
        if all(cell == space or board[cell] is not None for cell in feature["cells"]):
            value += feature["tiles"] * 2.2
    filled = sum(1 for cell in range(CELLS_PER_STAR) if board[base + cell] is not None)
    bonus = int(STARS[star_index]["end_bonus"])
    value += bonus * 0.8 * (((filled + 1) / 6.0) ** 2 - (filled / 6.0) ** 2)
    number = SPACE_NUMBER[space]
    done = sum(1 for cell in NUMBER_SPACES[number] if board[cell] is not None)
    value += NUMBER_BONUS.get(number, 0) * 0.45 * (((done + 1) / 7.0) ** 3 - (done / 7.0) ** 3)
    if focus is not None and star_index == focus:
        value += 2.0
    return value - 0.05 * SPACE_NUMBER[space]


def _bot_apply_placement(
    board: List[Optional[str]],
    hand: Dict[str, int],
    score: int,
    wild: str,
    space: int,
    color: str,
    wild_used: Optional[int] = None,
) -> int:
    """Place a tile on a copy of the position and return the points scored."""
    need = SPACE_NUMBER[space]
    min_wild, max_wild = _payment_options(hand, color, wild, need)
    if wild_used is None:
        wild_used = max_wild
    points = _neighbour_points(board, space)
    colour_pay = need - 1 - wild_used
    hand[color] -= 1 + colour_pay
    if wild != color:
        hand[wild] -= wild_used
    board[space] = color
    return score + points


def _bot_greedy_finish(
    board: List[Optional[str]], hand: Dict[str, int], score: int, wild: str
) -> int:
    """Place everything that can be placed, best looking space first."""
    focus = _bot_focus_star(board, hand, wild)
    while True:
        center = _center_colors(board)
        best = None
        for space in range(SPACE_COUNT):
            if board[space] is not None:
                continue
            star_color = STARS[SPACE_STAR[space]]["color"]
            colors = [star_color] if star_color else [c for c in COLORS if c not in center]
            for color in colors:
                if _payment_options(hand, color, wild, SPACE_NUMBER[space]) is None:
                    continue
                value = _bot_step_value(board, space, focus)
                if best is None or value > best[0]:
                    best = (value, space, color)
        if best is None:
            return score
        _, space, color = best
        score = _bot_apply_placement(board, hand, score, wild, space, color)


def _bot_keep(hand: Dict[str, int], board: List[Optional[str]], wild: str) -> List[str]:
    tiles = []
    for color in COLORS:
        tiles.extend([color] * hand.get(color, 0))
    tiles.sort(key=lambda color: (-_bot_colour_need(board, color), COLORS.index(color)))
    return tiles[:CORNER_SLOTS]


def _bot_plan_value(
    board: List[Optional[str]],
    hand: Dict[str, int],
    score: int,
    wild: str,
    has_token: bool,
    last_round: bool,
) -> float:
    """Value of a position after the player places what they can and passes."""
    board = list(board)
    hand = dict(hand)
    score = _bot_greedy_finish(board, hand, score, wild)
    leftover = _hand_total(hand)
    keep = _bot_keep(hand, board, wild)
    discarded = leftover - len(keep)
    lost = discarded + (len(keep) if last_round else 0)
    score = max(MIN_SCORE, score - lost)
    kept = _new_hand()
    for color in keep:
        kept[color] += 1
    value = float(score) + _bot_board_value(board) + 0.6 * _bot_hand_value(board, kept, None)
    if has_token:
        value += 0.8
    return value


def _bot_take_value(state: Dict, player_id: str, action: Dict) -> Optional[float]:
    pdata = state["players"][player_id]
    wild = _wild_color(state)
    tiles = _source_tiles(state, action["source"], action.get("source_index"))
    if tiles is None:
        return None
    color = action["color"]
    if color == wild:
        taken = [wild]
    else:
        taken = [color] * tiles.count(color)
        if wild in tiles:
            taken.append(wild)
    hand = dict(pdata["hand"])
    for tile in taken:
        hand[tile] = hand.get(tile, 0) + 1
    token = action["source"] == "center" and bool(state.get("start_token_in_center"))
    score = pdata["score"]
    if token:
        score = max(MIN_SCORE, score - len(taken))
    return _bot_plan_value(
        pdata["board"], hand, score, wild, token or bool(pdata["has_start_token"]),
        int(state["round"]) >= ROUNDS,
    )


def _bot_place_candidates(state: Dict, player_id: str) -> List[Dict]:
    pdata = state["players"][player_id]
    wild = _wild_color(state)
    actions: List[Dict] = []
    for space, color in _legal_placements(state, player_id):
        options = _payment_options(pdata["hand"], color, wild, SPACE_NUMBER[space])
        if options is None:
            continue
        for wild_used in sorted(set(options)):
            actions.append(
                {"type": "place_tile", "space": space, "color": color, "wild": wild_used}
            )
    return actions


def _bot_place_value(state: Dict, player_id: str, action: Dict) -> Optional[float]:
    pdata = state["players"][player_id]
    wild = _wild_color(state)
    board = list(pdata["board"])
    hand = dict(pdata["hand"])
    options = _payment_options(hand, action["color"], wild, SPACE_NUMBER[action["space"]])
    if options is None:
        return None
    score = _bot_apply_placement(
        board, hand, pdata["score"], wild, action["space"], action["color"], action["wild"]
    )
    value = _bot_plan_value(
        board, hand, score, wild, bool(pdata["has_start_token"]), int(state["round"]) >= ROUNDS
    )
    return value + 0.2


def _bot_pass_action(state: Dict, player_id: str) -> Dict:
    pdata = state["players"][player_id]
    keep = _bot_keep(pdata["hand"], pdata["board"], _wild_color(state))
    return {"type": "pass_turn", "keep": keep}


def _bot_pass_value(state: Dict, player_id: str) -> float:
    pdata = state["players"][player_id]
    wild = _wild_color(state)
    keep = _bot_keep(pdata["hand"], pdata["board"], wild)
    leftover = _hand_total(pdata["hand"])
    lost = leftover - len(keep)
    if int(state["round"]) >= ROUNDS:
        lost += len(keep)
    score = max(MIN_SCORE, pdata["score"] - lost)
    kept = _new_hand()
    for color in keep:
        kept[color] += 1
    value = float(score) + _bot_board_value(pdata["board"]) + 0.6 * _bot_hand_value(pdata["board"], kept, None)
    if pdata.get("has_start_token"):
        value += 0.8
    return value


def _bot_pick_bonus(state: Dict, player_id: str) -> Dict:
    pending = state.get("pending") or {}
    count = int(pending.get("count", 0))
    pdata = state["players"][player_id]
    wild = _wild_color(state)
    base = _bot_hand_value(pdata["board"], pdata["hand"], wild)
    scored = []
    for index, tile in enumerate(state["supply"]):
        if tile is None:
            continue
        hand = dict(pdata["hand"])
        hand[tile] = hand.get(tile, 0) + 1
        gain = _bot_hand_value(pdata["board"], hand, wild) - base
        scored.append((gain, -index, index))
    scored.sort(reverse=True)
    indices = sorted(entry[2] for entry in scored[:count])
    return {"type": "pick_bonus", "indices": indices}


class AzulSummerPavilionGame:
    game_id = "azul_summer_pavilion"
    SERVER_HOOKS = GameServerHooks(notify_confirmed_end=True)
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not players:
            raise ValueError("no players")
        count = len(players)
        if count < AzulSummerPavilionGame.min_players or count > AzulSummerPavilionGame.max_players:
            raise ValueError("invalid player count")
        turn_order = [player["player_id"] for player in players]
        state: Dict = {
            "bag": _build_bag(),
            "tower": [],
            "factories": [],
            "center": [],
            "supply": [None] * SUPPLY_SPACES,
            "start_token_in_center": True,
            "round": 1,
            "phase": "drafting",
            "current_turn": turn_order[0],
            "start_player": turn_order[0],
            "next_start_player": None,
            "placing_order": [],
            "turn_order": turn_order,
            "config": {},
            "player_meta": {player["player_id"]: player for player in players},
            "players": {},
            "pending": None,
            "ready": [],
            "round_summary": None,
            "final": None,
            "winner": [],
            "game_over": False,
            "log": [],
        }
        for player in players:
            pid = player["player_id"]
            state["players"][pid] = {
                "player_id": pid,
                "score": START_SCORE,
                "score_breakdown": _new_breakdown(),
                "board": [None] * SPACE_COUNT,
                "hand": _new_hand(),
                "corners": [],
                "passed": False,
                "has_start_token": False,
                "features_taken": [],
                "round_stats": _new_round_stats(),
            }
        state["supply"] = _draw(state, SUPPLY_SPACES)
        state["factories"] = _fill_factories(state)
        _log(state, {"kind": "round_start", "player_id": turn_order[0]})
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state.get("players", {}):
            return []
        phase = state.get("phase")
        if phase == "round_end":
            return [] if player_id in state.get("ready", []) else ["next_round"]
        if phase == "final_review":
            return [] if player_id in state.get("ready", []) else ["confirm_end"]
        if state.get("game_over"):
            return []
        if phase == "bonus_pick":
            pending = state.get("pending") or {}
            return ["pick_bonus"] if pending.get("player_id") == player_id else []
        if phase == "drafting":
            return ["take_tiles"] if player_id == state.get("current_turn") else []
        if phase == "placing":
            if player_id != state.get("current_turn"):
                return []
            if _legal_placements(state, player_id):
                return ["place_tile", "pass_turn"]
            return ["pass_turn"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict):
            return [], "invalid action"
        if player_id not in state.get("players", {}):
            return [], "unknown player"
        kind = action.get("type")
        phase = state.get("phase")
        if phase == "round_end":
            if kind != "next_round":
                return [], "invalid action"
            return _confirm(state, player_id, "next_round")
        if phase == "final_review":
            if kind != "confirm_end":
                return [], "invalid action"
            return _confirm(state, player_id, "confirm_end")
        if state.get("game_over") or phase not in ("drafting", "placing", "bonus_pick"):
            return [], "game over"
        if phase == "bonus_pick":
            if kind != "pick_bonus":
                return [], "invalid action"
            return _apply_pick_bonus(state, player_id, action)
        if player_id != state.get("current_turn"):
            return [], "not your turn"
        if phase == "drafting":
            if kind != "take_tiles":
                return [], "invalid action"
            return _apply_take(state, player_id, action)
        if kind == "place_tile":
            return _apply_place(state, player_id, action)
        if kind == "pass_turn":
            return _apply_pass(state, player_id, action)
        return [], "invalid action"

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        players_view = []
        for pid in state["turn_order"]:
            pdata = state["players"][pid]
            meta = state["player_meta"].get(pid, {})
            board = list(pdata["board"])
            breakdown = copy.deepcopy(pdata["score_breakdown"])
            breakdown["total"] = pdata["score"]
            players_view.append(
                {
                    "player_id": pid,
                    "name": meta.get("name"),
                    "seat": meta.get("seat"),
                    "is_bot": meta.get("is_bot"),
                    "score": pdata["score"],
                    "score_breakdown": breakdown,
                    "board": board,
                    "hand": dict(pdata["hand"]),
                    "hand_total": _hand_total(pdata["hand"]),
                    "corners": list(pdata["corners"]),
                    "passed": bool(pdata["passed"]),
                    "has_start_token": bool(pdata.get("has_start_token")),
                    "stars_done": _stars_summary(board),
                    "numbers_done": _numbers_summary(board),
                    "filled": sum(1 for tile in board if tile is not None),
                    "round_stats": copy.deepcopy(pdata["round_stats"]),
                    "ready": pid in state.get("ready", []),
                }
            )
        pending = state.get("pending")
        return {
            "you": viewer_id,
            "phase": state.get("phase"),
            "round": state.get("round"),
            "rounds": ROUNDS,
            "colors": COLORS,
            "wild_color": _wild_color(state),
            "wild_order": list(WILD_ORDER),
            "current_turn": state.get("current_turn"),
            "start_player": state.get("start_player"),
            "next_start_player": state.get("next_start_player"),
            "factories": copy.deepcopy(state.get("factories", [])),
            "center": list(state.get("center", [])),
            "center_token": bool(state.get("start_token_in_center")),
            "supply": list(state.get("supply", [])),
            "bag_count": len(state.get("bag", [])),
            "tower_count": len(state.get("tower", [])),
            "board": copy.deepcopy(BOARD_GEOMETRY),
            "players": players_view,
            "pending": copy.deepcopy(pending) if pending else None,
            "ready": list(state.get("ready", [])),
            "round_summary": copy.deepcopy(state.get("round_summary")),
            "final": copy.deepcopy(state.get("final")),
            "log": copy.deepcopy(state.get("log", [])[-40:]),
            "legal_actions": AzulSummerPavilionGame.get_legal_actions(state, viewer_id),
            "game_over": bool(state.get("game_over")),
            "winner": list(state.get("winner", [])),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = AzulSummerPavilionGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        if "next_round" in legal:
            return {"type": "next_round"}
        if "confirm_end" in legal:
            return {"type": "confirm_end"}
        if "pick_bonus" in legal:
            return _bot_pick_bonus(state, bot_id)
        if "take_tiles" in legal:
            best_action = None
            best_value = None
            wild = _wild_color(state)
            sources: List[Tuple[str, Optional[int], List[str]]] = [
                ("factory", index, factory)
                for index, factory in enumerate(state["factories"])
                if factory
            ]
            if state["center"]:
                sources.append(("center", None, state["center"]))
            for source, index, tiles in sources:
                for color in _legal_take_colors(state, tiles):
                    action = {"type": "take_tiles", "source": source, "color": color}
                    if index is not None:
                        action["source_index"] = index
                    value = _bot_take_value(state, bot_id, action)
                    if value is None:
                        continue
                    if best_value is None or value > best_value:
                        best_action, best_value = action, value
            return best_action
        if "place_tile" in legal:
            best_action = None
            best_value = None
            for action in _bot_place_candidates(state, bot_id):
                value = _bot_place_value(state, bot_id, action)
                if value is None:
                    continue
                if best_value is None or value > best_value:
                    best_action, best_value = action, value
            pass_value = _bot_pass_value(state, bot_id)
            if best_action is None or pass_value > best_value:
                return _bot_pass_action(state, bot_id)
            return best_action
        return _bot_pass_action(state, bot_id)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return state

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return payload


ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_tiles"},
                "source": {"enum": ["factory", "center"]},
                "source_index": {"type": "integer", "minimum": 0},
                "color": {"enum": COLORS},
            },
            "required": ["type", "source", "color"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "place_tile"},
                "space": {"type": "integer", "minimum": 0, "maximum": SPACE_COUNT - 1},
                "color": {"enum": COLORS},
                "wild": {"type": "integer", "minimum": 0, "maximum": CELLS_PER_STAR - 1},
            },
            "required": ["type", "space", "color"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "pass_turn"},
                "keep": {
                    "type": "array",
                    "items": {"enum": COLORS},
                    "maxItems": CORNER_SLOTS,
                },
            },
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "pick_bonus"},
                "indices": {
                    "type": "array",
                    "items": {"type": "integer", "minimum": 0, "maximum": SUPPLY_SPACES - 1},
                    "minItems": 1,
                    "maxItems": 3,
                },
            },
            "required": ["type", "indices"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "confirm_end"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
}
