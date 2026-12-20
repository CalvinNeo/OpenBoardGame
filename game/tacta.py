"""TACTA — card geometry, legal placements, scoring, public view, and bot.

Rules implemented (official rulebook, The Op Games):

* Every player holds an 18-card deck in their own colour and may only play
  one of the two outermost cards (top or bottom of the stack).
* A played card is flipped/rotated freely and must cover one matching edge
  shape on the board completely, so the outline of the card underneath keeps
  going.  Only one card is connected per turn; card edges may touch slightly
  but must not overlap other shapes or dots.
* If no legal connection exists, the player places the card away from every
  other card.
* When all decks are empty the game ends; every player scores the dots of
  their own colour that are still visible.
* Variants: Quick Round (one or two suits), Limited Space (three rounds, one
  suit each, scores add up) and Sabotage (two suits; pass one suit to the
  left and score only your own printed colour).

The card geometry lives in ``game/assets/tacta_cards.json``.
"""

import copy
import itertools
import json
import math
import random
from collections import OrderedDict
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from game.server_hooks import GameServerHooks


Point = Tuple[float, float]
Matrix = Tuple[float, float, float, float, float, float]

CATALOG_VERSION = 2
COLORS = ["blue", "green", "orange", "pink", "purple", "red"]
COLOR_SYMBOLS = {
    "blue": "◆",
    "green": "✚",
    "orange": "║",
    "pink": "●",
    "purple": "▲",
    "red": "×",
}
SUITS = ["circle", "square", "triangle"]
FACES = ["front", "back"]
MODES = ("standard", "quick", "limited_space", "sabotage")
AREA_EPSILON = 0.08
POINT_EPSILON = 0.02
WORLD_LIMIT = 20000.0
ISOLATED_GAP = 55.0


def _load_catalog() -> Dict:
    path = Path(__file__).with_name("assets") / "tacta_cards.json"
    with path.open("r", encoding="utf-8") as handle:
        catalog = json.load(handle)
    _validate_catalog(catalog)
    return catalog


def _validate_catalog(catalog: Dict) -> None:
    if int(catalog.get("catalog_version", 0)) != CATALOG_VERSION:
        raise ValueError(f"TACTA catalog must be version {CATALOG_VERSION}")
    templates = catalog.get("templates", [])
    slots = catalog.get("slots", {})
    shapes = catalog.get("shapes", {})
    if len(templates) != 18:
        raise ValueError("TACTA catalog must contain exactly 18 card templates")
    ids = [item.get("template_id") for item in templates]
    if len(set(ids)) != len(ids):
        raise ValueError("TACTA template ids must be unique")
    expected = {(suit, value) for suit in SUITS for value in range(1, 7)}
    actual = {(item.get("suit"), item.get("value")) for item in templates}
    if actual != expected:
        raise ValueError("TACTA catalog must contain values 1-6 in all three suits")
    for slot_id, slot in slots.items():
        if slot.get("shape_id") not in shapes:
            raise ValueError(f"TACTA slot references an unknown shape: {slot_id}")
        if len(slot.get("polygon", [])) < 3:
            raise ValueError(f"TACTA slot has no polygon: {slot_id}")
    for template in templates + [catalog.get("starting_card", {})]:
        connectors = template.get("connectors", [])
        if not connectors:
            raise ValueError(f"TACTA template has no connectors: {template.get('template_id')}")
        total = 0
        for connector in connectors:
            slot = slots.get(connector.get("slot"))
            if not slot:
                raise ValueError(f"TACTA template references an unknown slot: {connector.get('slot')}")
            dots = connector.get("dots")
            if not isinstance(dots, int) or dots < 0 or dots > len(slot.get("dot_positions", [])):
                raise ValueError("TACTA connector dot count is outside its slot capacity")
            total += dots
        if template.get("template_id") != "start" and total != template.get("value"):
            raise ValueError(f"TACTA printed value does not match dots: {template.get('template_id')}")


CATALOG = _load_catalog()
CARD_WIDTH = float(CATALOG["card_size"]["width"])
CARD_HEIGHT = float(CATALOG["card_size"]["height"])
TEMPLATES: Dict[str, Dict] = {item["template_id"]: item for item in CATALOG["templates"]}
TEMPLATES["start"] = CATALOG["starting_card"]


# ---------------------------------------------------------------- geometry


def _round_number(value: float) -> float:
    rounded = round(float(value), 6)
    return 0.0 if abs(rounded) < 0.0000005 else rounded


def _matrix_list(matrix: Sequence[float]) -> List[float]:
    return [_round_number(value) for value in matrix]


def _apply_matrix(matrix: Sequence[float], point: Sequence[float]) -> Point:
    a, b, c, d, tx, ty = matrix
    x, y = point
    return (a * x + c * y + tx, b * x + d * y + ty)


def _face_point(point: Sequence[float], face: str) -> Point:
    x, y = point
    return (CARD_WIDTH - float(x), float(y)) if face == "back" else (float(x), float(y))


def _signed_area(polygon: Sequence[Point]) -> float:
    return 0.5 * sum(
        polygon[index][0] * polygon[(index + 1) % len(polygon)][1]
        - polygon[(index + 1) % len(polygon)][0] * polygon[index][1]
        for index in range(len(polygon))
    )


def _polygon_area(polygon: Sequence[Point]) -> float:
    return abs(_signed_area(polygon))


def _line_intersection(start: Point, end: Point, clip_start: Point, clip_end: Point) -> Point:
    sx, sy = start
    ex, ey = end
    ax, ay = clip_start
    bx, by = clip_end
    dx1, dy1 = ex - sx, ey - sy
    dx2, dy2 = bx - ax, by - ay
    denominator = dx1 * dy2 - dy1 * dx2
    if abs(denominator) < 1e-12:
        return end
    t = ((ax - sx) * dy2 - (ay - sy) * dx2) / denominator
    return (sx + t * dx1, sy + t * dy1)


def _intersection_polygon(subject: Sequence[Point], clip: Sequence[Point]) -> List[Point]:
    output = list(subject)
    clip_points = list(clip)
    if len(output) < 3 or len(clip_points) < 3:
        return []
    if _signed_area(clip_points) < 0:
        clip_points.reverse()
    for index, clip_start in enumerate(clip_points):
        clip_end = clip_points[(index + 1) % len(clip_points)]
        source = output
        output = []
        if not source:
            break

        def inside(point: Point) -> bool:
            return (
                (clip_end[0] - clip_start[0]) * (point[1] - clip_start[1])
                - (clip_end[1] - clip_start[1]) * (point[0] - clip_start[0])
            ) >= -1e-7

        previous = source[-1]
        previous_inside = inside(previous)
        for current in source:
            current_inside = inside(current)
            if current_inside:
                if not previous_inside:
                    output.append(_line_intersection(previous, current, clip_start, clip_end))
                output.append(current)
            elif previous_inside:
                output.append(_line_intersection(previous, current, clip_start, clip_end))
            previous = current
            previous_inside = current_inside
    return output


def _intersection_area(first: Sequence[Point], second: Sequence[Point]) -> float:
    return _polygon_area(_intersection_polygon(first, second))


def _bbox(points: Sequence[Point]) -> Tuple[float, float, float, float]:
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    return (min(xs), min(ys), max(xs), max(ys))


def _bbox_overlap(first: Tuple[float, float, float, float], second: Tuple[float, float, float, float]) -> bool:
    return (
        first[0] < second[2] - 1e-9
        and second[0] < first[2] - 1e-9
        and first[1] < second[3] - 1e-9
        and second[1] < first[3] - 1e-9
    )


def _point_in_convex_polygon(point: Point, polygon: Sequence[Point]) -> bool:
    sign = 0
    count = len(polygon)
    for index in range(count):
        ax, ay = polygon[index]
        bx, by = polygon[(index + 1) % count]
        cross = (bx - ax) * (point[1] - ay) - (by - ay) * (point[0] - ax)
        if abs(cross) <= 1e-6:
            continue
        current = 1 if cross > 0 else -1
        if sign == 0:
            sign = current
        elif current != sign:
            return False
    return True


def _card_polygon(matrix: Sequence[float]) -> List[Point]:
    return [
        _apply_matrix(matrix, point)
        for point in [(0.0, 0.0), (CARD_WIDTH, 0.0), (CARD_WIDTH, CARD_HEIGHT), (0.0, CARD_HEIGHT)]
    ]


@lru_cache(maxsize=None)
def _template_connectors(template_id: str, face: str = "front") -> Tuple[Dict, ...]:
    """Return the card-local connectors of ``template_id``.

    The returned tuple is cached and shared; callers must not mutate it.
    """

    template = TEMPLATES[template_id]
    connectors = []
    for index, spec in enumerate(template["connectors"]):
        slot = CATALOG["slots"][spec["slot"]]
        connectors.append(
            {
                "connector_id": f"c{index}",
                "slot": spec["slot"],
                "shape_id": slot["shape_id"],
                "dots": int(spec["dots"]),
                "polygon": [_face_point(point, face) for point in slot["polygon"]],
                "dot_positions": [
                    _face_point(point, face) for point in slot["dot_positions"][: int(spec["dots"])]
                ],
            }
        )
    return tuple(connectors)


def _point_distance(first: Point, second: Point) -> float:
    return math.hypot(first[0] - second[0], first[1] - second[1])


def _matching_matrices(source_polygon: Sequence[Point], target_polygon: Sequence[Point]) -> List[Matrix]:
    """Every rotation that maps ``source_polygon`` onto ``target_polygon``."""

    if len(source_polygon) != len(target_polygon) or len(source_polygon) < 2:
        return []
    source = list(source_polygon)
    target = list(target_polygon)
    source_edge = (source[1][0] - source[0][0], source[1][1] - source[0][1])
    source_length = math.hypot(*source_edge)
    if source_length < POINT_EPSILON:
        return []
    results: Dict[Tuple[float, ...], Matrix] = {}
    for permutation in itertools.permutations(target):
        target_edge = (permutation[1][0] - permutation[0][0], permutation[1][1] - permutation[0][1])
        target_length = math.hypot(*target_edge)
        if abs(source_length - target_length) > POINT_EPSILON:
            continue
        dot = source_edge[0] * target_edge[0] + source_edge[1] * target_edge[1]
        cross = source_edge[0] * target_edge[1] - source_edge[1] * target_edge[0]
        cosine = dot / (source_length * target_length)
        sine = cross / (source_length * target_length)
        matrix: Matrix = (
            cosine,
            sine,
            -sine,
            cosine,
            permutation[0][0] - cosine * source[0][0] + sine * source[0][1],
            permutation[0][1] - sine * source[0][0] - cosine * source[0][1],
        )
        if all(
            _point_distance(_apply_matrix(matrix, source[index]), permutation[index]) <= POINT_EPSILON
            for index in range(len(source))
        ):
            key = tuple(_round_number(value) for value in matrix)
            results[key] = matrix
    return [results[key] for key in sorted(results)]


# ------------------------------------------------------------- board index


def _build_index(placed_cards: Sequence[Dict]) -> Dict:
    items: List[Dict] = []
    by_id: Dict[str, Dict] = {}
    for card in placed_cards:
        matrix = tuple(card["matrix"])
        face = card.get("face", "front")
        polygon = _card_polygon(matrix)
        covered = card.get("covered_connectors", {})
        connectors = []
        for connector in _template_connectors(card["template_id"], face):
            world_polygon = [_apply_matrix(matrix, point) for point in connector["polygon"]]
            connectors.append(
                {
                    "connector_id": connector["connector_id"],
                    "slot": connector["slot"],
                    "shape_id": connector["shape_id"],
                    "dots": connector["dots"],
                    "polygon": world_polygon,
                    "bbox": _bbox(world_polygon),
                    "area": _polygon_area(world_polygon),
                    "dot_positions": [_apply_matrix(matrix, point) for point in connector["dot_positions"]],
                    "covered": connector["connector_id"] in covered,
                    "covered_by": covered.get(connector["connector_id"]),
                }
            )
        item = {
            "id": card["card_id"],
            "card": card,
            "matrix": matrix,
            "poly": polygon,
            "bbox": _bbox(polygon),
            "conns": connectors,
        }
        items.append(item)
        by_id[card["card_id"]] = item
    return {"items": items, "by_id": by_id}


# The index is derived data and must never live inside the game state, because
# app.py saves the state with a plain json.dump.  Entries keep a reference to
# the placed-card list so its id cannot be reused while the entry is cached.
_INDEX_CACHE: "OrderedDict[int, Tuple[List[Dict], int, int, Dict]]" = OrderedDict()
_INDEX_CACHE_LIMIT = 64


def _board_index(state: Dict) -> Dict:
    placed = state.get("placed_cards", [])
    revision = int(state.get("board_revision", 0))
    key = id(placed)
    entry = _INDEX_CACHE.get(key)
    if entry is not None and entry[0] is placed and entry[1] == revision and entry[2] == len(placed):
        _INDEX_CACHE.move_to_end(key)
        return entry[3]
    index = _build_index(placed)
    _INDEX_CACHE[key] = (placed, revision, len(placed), index)
    _INDEX_CACHE.move_to_end(key)
    while len(_INDEX_CACHE) > _INDEX_CACHE_LIMIT:
        _INDEX_CACHE.popitem(last=False)
    return index


def _ancestor_ids(index: Dict, target_item: Dict, target_connector_id: str) -> set:
    """Cards underneath the target whose body a new card may overlap.

    When the covered shape is the one the target card itself used to attach,
    the new card necessarily lies over the target's parents as well.
    """

    allowed = set()
    card = target_item["card"]
    if target_connector_id == card.get("source_connector_id"):
        ancestor_id = card.get("parent_card_id")
        while ancestor_id and ancestor_id not in allowed:
            allowed.add(ancestor_id)
            ancestor = index["by_id"].get(ancestor_id)
            ancestor_id = ancestor["card"].get("parent_card_id") if ancestor else None
    return allowed


def _placement_is_valid(
    index: Dict,
    matrix: Sequence[float],
    target_item: Dict,
    target_conn: Dict,
    allowed_ancestors: set,
) -> bool:
    candidate = _card_polygon(matrix)
    if any(abs(coordinate) > WORLD_LIMIT for point in candidate for coordinate in point):
        return False
    candidate_box = _bbox(candidate)
    full_area = CARD_WIDTH * CARD_HEIGHT
    target_found = False
    for item in index["items"]:
        if not _bbox_overlap(candidate_box, item["bbox"]):
            continue
        overlap = _intersection_area(candidate, item["poly"])
        if item["id"] == target_item["id"]:
            target_found = True
            # The printed shape must be covered completely, and a card may
            # never lie completely on top of another card.
            if overlap < target_conn["area"] - AREA_EPSILON or overlap >= full_area - AREA_EPSILON:
                return False
        elif overlap > AREA_EPSILON and item["id"] not in allowed_ancestors:
            return False
        if overlap <= AREA_EPSILON:
            continue
        for connector in item["conns"]:
            if connector["covered"]:
                continue
            if item["id"] == target_item["id"] and connector["connector_id"] == target_conn["connector_id"]:
                continue
            if _bbox_overlap(candidate_box, connector["bbox"]) and (
                _intersection_area(candidate, connector["polygon"]) > AREA_EPSILON
            ):
                return False
    return target_found


def _placed_lookup(state: Dict) -> Dict[str, Dict]:
    return {card["card_id"]: card for card in state.get("placed_cards", [])}


def _outer_cards(state: Dict, player_id: str) -> List[Tuple[str, Dict]]:
    deck = state.get("players", {}).get(player_id, {}).get("deck", [])
    if not deck:
        return []
    cards = [("top", deck[0])]
    if len(deck) > 1:
        cards.append(("bottom", deck[-1]))
    return cards


def _candidate_key(candidate: Dict) -> Tuple:
    return (
        candidate["deck_end"],
        candidate["face"],
        candidate["source_connector_id"],
        candidate["target_card_id"],
        candidate["target_connector_id"],
        candidate["symmetry_index"],
    )


# Enumeration results are cached too: bot_move, apply_action and the public
# view all ask for the same list within one turn.  Entries keep a reference to
# the state so its id cannot be reused while the entry is cached.
_ENUM_CACHE: "OrderedDict[Tuple, Tuple[Dict, List[Dict]]]" = OrderedDict()
_ENUM_CACHE_LIMIT = 32


def enumerate_legal_placements(state: Dict, player_id: str) -> List[Dict]:
    """All legal connected placements for ``player_id`` on the current board."""

    if state.get("phase") != "playing" or state.get("current_turn") != player_id:
        return []
    outer = _outer_cards(state, player_id)
    cache_key = (
        id(state),
        int(state.get("board_revision", 0)),
        player_id,
        tuple(card["card_id"] for _, card in outer),
    )
    cached = _ENUM_CACHE.get(cache_key)
    if cached is not None and cached[0] is state:
        _ENUM_CACHE.move_to_end(cache_key)
        return [dict(candidate) for candidate in cached[1]]
    index = _board_index(state)
    by_shape: Dict[str, List[Tuple[Dict, Dict]]] = {}
    for item in index["items"]:
        for connector in item["conns"]:
            if not connector["covered"]:
                by_shape.setdefault(connector["shape_id"], []).append((item, connector))
    candidates: List[Dict] = []
    seen = set()
    for deck_end, card in outer:
        for face in FACES:
            for source in _template_connectors(card["template_id"], face):
                for item, target in by_shape.get(source["shape_id"], []):
                    matrices = _matching_matrices(source["polygon"], target["polygon"])
                    if not matrices:
                        continue
                    allowed = _ancestor_ids(index, item, target["connector_id"])
                    for symmetry_index, matrix in enumerate(matrices):
                        if not _placement_is_valid(index, matrix, item, target, allowed):
                            continue
                        matrix_key = tuple(_round_number(value) for value in matrix)
                        unique = (
                            card["card_id"],
                            face,
                            source["connector_id"],
                            item["id"],
                            target["connector_id"],
                            matrix_key,
                        )
                        if unique in seen:
                            continue
                        seen.add(unique)
                        candidates.append(
                            {
                                "candidate_id": f"p{len(candidates)}",
                                "deck_end": deck_end,
                                "card_id": card["card_id"],
                                "template_id": card["template_id"],
                                "owner_color": card.get("owner_color"),
                                "face": face,
                                "source_connector_id": source["connector_id"],
                                "source_slot": source["slot"],
                                "source_dots": int(source["dots"]),
                                "target_card_id": item["id"],
                                "target_connector_id": target["connector_id"],
                                "target_slot": target["slot"],
                                "target_owner_color": item["card"].get("owner_color"),
                                "symmetry_index": symmetry_index,
                                "matrix": _matrix_list(matrix),
                                "covered_dots": int(target["dots"]),
                            }
                        )
    candidates.sort(key=_candidate_key)
    for index_number, candidate in enumerate(candidates):
        candidate["candidate_id"] = f"p{index_number}"
    _ENUM_CACHE[cache_key] = (state, candidates)
    _ENUM_CACHE.move_to_end(cache_key)
    while len(_ENUM_CACHE) > _ENUM_CACHE_LIMIT:
        _ENUM_CACHE.popitem(last=False)
    return [dict(candidate) for candidate in candidates]


def _board_bounds(state: Dict) -> Tuple[float, float, float, float]:
    points = [point for card in state.get("placed_cards", []) for point in _card_polygon(card["matrix"])]
    if not points:
        return (-CARD_WIDTH / 2, -CARD_HEIGHT / 2, CARD_WIDTH / 2, CARD_HEIGHT / 2)
    return (
        min(point[0] for point in points),
        min(point[1] for point in points),
        max(point[0] for point in points),
        max(point[1] for point in points),
    )


def isolated_slots(state: Dict) -> List[Dict]:
    """Upright spots around the board that touch no other card."""

    minimum_x, minimum_y, maximum_x, maximum_y = _board_bounds(state)
    gap = ISOLATED_GAP
    positions = [
        (minimum_x, minimum_y - CARD_HEIGHT - gap),
        (maximum_x - CARD_WIDTH, minimum_y - CARD_HEIGHT - gap),
        (maximum_x + gap, minimum_y),
        (maximum_x + gap, maximum_y - CARD_HEIGHT),
        (maximum_x - CARD_WIDTH, maximum_y + gap),
        (minimum_x, maximum_y + gap),
        (minimum_x - CARD_WIDTH - gap, maximum_y - CARD_HEIGHT),
        (minimum_x - CARD_WIDTH - gap, minimum_y),
    ]
    revision = int(state.get("board_revision", 0))
    return [
        {
            "isolated_slot_id": f"iso_{revision}_{index}",
            "matrix": [1.0, 0.0, 0.0, 1.0, _round_number(x), _round_number(y)],
        }
        for index, (x, y) in enumerate(positions)
    ]


# ----------------------------------------------------------------- scoring


def _dot_is_covered(point: Point, later_items: Sequence[Dict]) -> bool:
    for item in later_items:
        box = item["bbox"]
        if point[0] < box[0] or point[0] > box[2] or point[1] < box[1] or point[1] > box[3]:
            continue
        if _point_in_convex_polygon(point, item["poly"]):
            return True
    return False


def _dot_visibility(index: Dict) -> Dict[str, Dict]:
    """Per placed card: how many of its printed dots are still visible."""

    cached = index.get("visibility")
    if cached is not None:
        return cached
    items = index["items"]
    visibility: Dict[str, Dict] = {}
    for position, item in enumerate(items):
        later = items[position + 1:]
        connectors = []
        visible_total = 0
        total = 0
        for connector in item["conns"]:
            visible = sum(1 for point in connector["dot_positions"] if not _dot_is_covered(point, later))
            total += connector["dots"]
            visible_total += visible
            connectors.append(
                {
                    "connector_id": connector["connector_id"],
                    "slot": connector["slot"],
                    "shape_id": connector["shape_id"],
                    "dots": connector["dots"],
                    "visible": visible,
                    "covered_by": connector["covered_by"],
                }
            )
        visibility[item["id"]] = {"visible": visible_total, "total": total, "connectors": connectors}
    index["visibility"] = visibility
    return visibility


def _score_by_color(state: Dict) -> Dict[str, int]:
    index = _board_index(state)
    visibility = _dot_visibility(index)
    by_color = {color: 0 for color in COLORS}
    for item in index["items"]:
        card = item["card"]
        color = card.get("owner_color")
        if card["template_id"] == "start" or color not in by_color:
            continue
        by_color[color] += visibility[item["id"]]["visible"]
    return by_color


def calculate_scores(state: Dict) -> Dict[str, int]:
    """Visible dots per player (dots printed in the player's own colour)."""

    by_color = _score_by_color(state)
    return {
        player_id: by_color.get(player.get("color"), 0)
        for player_id, player in state.get("players", {}).items()
    }


def _round_card_report(state: Dict) -> Dict[str, List[Dict]]:
    """Per player, the cards they own with visible/hidden dot counts."""

    index = _board_index(state)
    visibility = _dot_visibility(index)
    color_to_player = {pdata["color"]: player_id for player_id, pdata in state.get("players", {}).items()}
    report: Dict[str, List[Dict]] = {player_id: [] for player_id in state.get("turn_order", [])}
    for item in index["items"]:
        card = item["card"]
        player_id = color_to_player.get(card.get("owner_color"))
        if card["template_id"] == "start" or player_id is None:
            continue
        template = TEMPLATES[card["template_id"]]
        info = visibility[item["id"]]
        report[player_id].append(
            {
                "card_id": card["card_id"],
                "template_id": card["template_id"],
                "suit": template["suit"],
                "value": int(template["value"]),
                "visible": info["visible"],
                "total": info["total"],
                "connectors": info["connectors"],
            }
        )
    return report


# ------------------------------------------------------------ round set-up


def _seeded_rng(state_or_seed: Any, suffix: str) -> random.Random:
    seed = state_or_seed.get("seed") if isinstance(state_or_seed, dict) else state_or_seed
    return random.Random(f"tacta:{seed}:{suffix}")


def _build_deck(owner_color: str, controller_id: str, suits: Sequence[str], round_index: int) -> List[Dict]:
    return [
        {
            "card_id": f"{owner_color}_r{round_index}_{template['template_id']}",
            "template_id": template["template_id"],
            "owner_color": owner_color,
            "controller_id": controller_id,
        }
        for template in CATALOG["templates"]
        if template["suit"] in suits
    ]


def _choose_start_player(state: Dict) -> Optional[str]:
    """Lowest value on either outer card starts; ties use the combined value."""

    choices = []
    for player_id in state.get("turn_order", []):
        outer = _outer_cards(state, player_id)
        values = [int(TEMPLATES[card["template_id"]]["value"]) for _, card in outer]
        if values:
            choices.append((min(values), sum(values), player_id))
    if not choices:
        return None
    best_pair = min((minimum, total) for minimum, total, _ in choices)
    tied = [player_id for minimum, total, player_id in choices if (minimum, total) == best_pair]
    return _seeded_rng(state, f"start:{state.get('round_index', 0)}").choice(tied)


def _start_card(round_index: int) -> Dict:
    return {
        "card_id": f"start_r{round_index}",
        "template_id": "start",
        "owner_color": None,
        "played_by": None,
        "face": "front",
        "matrix": [1.0, 0.0, 0.0, 1.0, -CARD_WIDTH / 2, -CARD_HEIGHT / 2],
        "z_index": 0,
        "parent_card_id": None,
        "parent_connector_id": None,
        "source_connector_id": None,
        "covered_connectors": {},
    }


def _round_suits(state: Dict) -> List[str]:
    mode = state["mode"]
    if mode == "limited_space":
        return [state["suit_schedule"][state["round_index"]]]
    if mode in ("quick", "sabotage"):
        return list(state["active_suits"])
    return list(SUITS)


def _start_round(state: Dict) -> None:
    suits = _round_suits(state)
    round_index = int(state["round_index"])
    for player_id in state.get("turn_order", []):
        color = state["players"][player_id]["color"]
        deck = _build_deck(color, player_id, suits, round_index)
        _seeded_rng(state, f"deck:{round_index}:{player_id}").shuffle(deck)
        state["players"][player_id]["deck"] = deck
        state["players"][player_id]["pass_suit"] = None
    state["placed_cards"] = [_start_card(round_index)]
    state["board_revision"] = int(state.get("board_revision", 0)) + 1
    state["live_scores"] = {player_id: 0 for player_id in state.get("turn_order", [])}
    state["next_ready"] = []
    state["last_round_summary"] = None
    state["start_player"] = _choose_start_player(state)
    state["current_turn"] = state["start_player"]
    state["phase"] = "playing"


def _finalize_sabotage_setup(state: Dict) -> None:
    order = state.get("turn_order", [])
    outgoing: Dict[str, List[Dict]] = {}
    retained: Dict[str, List[Dict]] = {}
    for player_id in order:
        chosen = state["players"][player_id]["pass_suit"]
        deck = state["players"][player_id]["deck"]
        outgoing[player_id] = [card for card in deck if TEMPLATES[card["template_id"]]["suit"] == chosen]
        retained[player_id] = [card for card in deck if TEMPLATES[card["template_id"]]["suit"] != chosen]
    for index, player_id in enumerate(order):
        incoming_from = order[(index - 1) % len(order)]
        deck = retained[player_id] + outgoing[incoming_from]
        for card in deck:
            card["controller_id"] = player_id
        _seeded_rng(state, f"sabotage:{player_id}").shuffle(deck)
        state["players"][player_id]["deck"] = deck
    state["start_player"] = _choose_start_player(state)
    state["current_turn"] = state["start_player"]
    state["phase"] = "playing"


def _player_names(state: Dict) -> Dict[str, str]:
    return {
        player_id: state.get("player_meta", {}).get(player_id, {}).get("name", player_id)
        for player_id in state.get("turn_order", [])
    }


def _enter_final_review(state: Dict) -> None:
    scores = state.get("cumulative_scores", {})
    names = _player_names(state)
    maximum = max(scores.values(), default=0)
    winners = [player_id for player_id in state.get("turn_order", []) if scores.get(player_id, 0) == maximum]
    cards_by_round = [entry.get("cards", {}) for entry in state.get("round_scores", [])]
    standings = []
    for player_id in state.get("turn_order", []):
        cards: List[Dict] = []
        for round_number, round_cards in enumerate(cards_by_round, start=1):
            for card in round_cards.get(player_id, []):
                cards.append(dict(card, round=round_number))
        standings.append(
            {
                "player_id": player_id,
                "name": names.get(player_id, player_id),
                "color": state["players"][player_id]["color"],
                "symbol": state["players"][player_id]["symbol"],
                "score": int(scores.get(player_id, 0)),
                "round_scores": [
                    int(entry["scores"].get(player_id, 0)) for entry in state.get("round_scores", [])
                ],
                "cards": cards,
            }
        )
    standings.sort(
        key=lambda item: (
            -item["score"],
            state.get("player_meta", {}).get(item["player_id"], {}).get("seat", 0),
        )
    )
    for rank, item in enumerate(standings, start=1):
        item["rank"] = rank
    state["phase"] = "final_review"
    state["current_turn"] = None
    state["end_ready"] = []
    state["winner"] = winners
    state["final_results"] = {
        "rounds": [
            {
                "round": entry["round"],
                "suit": entry.get("suit"),
                "scores": dict(entry["scores"]),
            }
            for entry in state.get("round_scores", [])
        ],
        "standings": standings,
        "winner": list(winners),
    }


def _finish_round(state: Dict) -> None:
    scores = calculate_scores(state)
    state["live_scores"] = scores
    for player_id, score in scores.items():
        state["cumulative_scores"][player_id] = int(state["cumulative_scores"].get(player_id, 0)) + int(score)
    suits = _round_suits(state)
    summary = {
        "round": int(state["round_index"]) + 1,
        "suit": suits[0] if state["mode"] == "limited_space" else None,
        "scores": dict(scores),
        "cumulative_scores": dict(state["cumulative_scores"]),
        "cards": _round_card_report(state),
    }
    state["round_scores"].append(summary)
    state["last_round_summary"] = summary
    if state["mode"] == "limited_space" and int(state["round_index"]) + 1 < len(state["suit_schedule"]):
        state["phase"] = "round_summary"
        state["current_turn"] = None
        state["next_ready"] = []
    else:
        _enter_final_review(state)


def _next_player_with_cards(state: Dict, player_id: str) -> Optional[str]:
    order = state.get("turn_order", [])
    if player_id not in order:
        return None
    index = order.index(player_id)
    for offset in range(1, len(order) + 1):
        candidate = order[(index + offset) % len(order)]
        if state["players"][candidate].get("deck"):
            return candidate
    return None


# ------------------------------------------------------------ public views


def _public_template(template: Dict) -> Dict:
    return {
        "template_id": template["template_id"],
        "suit": template["suit"],
        "value": int(template["value"]),
        "connectors": [
            {
                "connector_id": f"c{index}",
                "slot": connector["slot"],
                "shape_id": CATALOG["slots"][connector["slot"]]["shape_id"],
                "dots": int(connector["dots"]),
            }
            for index, connector in enumerate(template["connectors"])
        ],
    }


def _public_card(card: Dict) -> Dict:
    template = TEMPLATES[card["template_id"]]
    return {
        "card_id": card["card_id"],
        "template_id": card["template_id"],
        "suit": template["suit"],
        "value": int(template["value"]),
        "owner_color": card.get("owner_color"),
        "controller_id": card.get("controller_id"),
    }


def _public_placed_cards(state: Dict) -> List[Dict]:
    index = _board_index(state)
    visibility = _dot_visibility(index)
    cards = []
    for card in state.get("placed_cards", []):
        entry = copy.deepcopy(card)
        template = TEMPLATES.get(card["template_id"], {})
        entry["suit"] = template.get("suit")
        entry["value"] = int(template.get("value", 0))
        info = visibility.get(card["card_id"], {"visible": 0, "total": 0, "connectors": []})
        entry["visible_dots"] = info["visible"]
        entry["total_dots"] = info["total"]
        entry["connector_visibility"] = {item["connector_id"]: item["visible"] for item in info["connectors"]}
        cards.append(entry)
    return cards


def _action_from_candidate(candidate: Dict, board_revision: int) -> Dict:
    return {
        "type": "place_card",
        "deck_end": candidate["deck_end"],
        "face": candidate["face"],
        "source_connector_id": candidate["source_connector_id"],
        "target_card_id": candidate["target_card_id"],
        "target_connector_id": candidate["target_connector_id"],
        "symmetry_index": candidate["symmetry_index"],
        "board_revision": board_revision,
    }


def _prepare_reopen_config(config: Dict) -> Dict:
    # Play Again must deal fresh decks instead of replaying the previous seed.
    prepared = dict(config or {})
    prepared.pop("seed", None)
    return prepared


class TactaGame:
    game_id = "tacta"
    min_players = 2
    max_players = 6
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
        prepare_reopen_config=_prepare_reopen_config,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not TactaGame.min_players <= len(players) <= TactaGame.max_players:
            raise ValueError("TACTA requires 2-6 players")
        config = dict(config or {})
        mode = config.get("mode", "standard")
        if mode not in MODES:
            raise ValueError("invalid TACTA mode")
        requested_suits = config.get("active_suits")
        if mode == "standard" or mode == "limited_space":
            active_suits = list(SUITS)
        elif requested_suits:
            active_suits = list(dict.fromkeys(requested_suits))
        else:
            active_suits = list(SUITS[:2])
        if any(suit not in SUITS for suit in active_suits):
            raise ValueError("invalid TACTA suit")
        if mode == "quick" and len(active_suits) not in (1, 2):
            raise ValueError("Quick Round requires one or two suits")
        if mode == "sabotage" and len(active_suits) != 2:
            raise ValueError("Sabotage requires exactly two suits")
        ordered_players = sorted(players, key=lambda item: item.get("seat", 0))
        player_ids = [item["player_id"] for item in ordered_players]
        seed = config.get("seed", random.SystemRandom().randrange(1, 2**63))
        schedule = list(SUITS)
        _seeded_rng(seed, "limited_schedule").shuffle(schedule)
        state: Dict[str, Any] = {
            "catalog_version": CATALOG_VERSION,
            "seed": seed,
            "config": {"mode": mode, "active_suits": list(active_suits)},
            "mode": mode,
            "active_suits": active_suits,
            "suit_schedule": schedule if mode == "limited_space" else [],
            "round_index": 0,
            "players": {
                player_id: {
                    "color": COLORS[index],
                    "symbol": COLOR_SYMBOLS[COLORS[index]],
                    "deck": [],
                    "pass_suit": None,
                }
                for index, player_id in enumerate(player_ids)
            },
            "player_meta": {item["player_id"]: dict(item) for item in ordered_players},
            "turn_order": player_ids,
            "start_player": None,
            "current_turn": None,
            "phase": "setup",
            "placed_cards": [],
            "board_revision": -1,
            "live_scores": {player_id: 0 for player_id in player_ids},
            "round_scores": [],
            "cumulative_scores": {player_id: 0 for player_id in player_ids},
            "next_ready": [],
            "end_ready": [],
            "last_round_summary": None,
            "log": [],
            "winner": [],
            "final_results": None,
            "game_over": False,
        }
        if mode == "sabotage":
            for player_id in player_ids:
                color = state["players"][player_id]["color"]
                deck = _build_deck(color, player_id, active_suits, 0)
                _seeded_rng(state, f"sabotage_deal:{player_id}").shuffle(deck)
                state["players"][player_id]["deck"] = deck
            state["placed_cards"] = [_start_card(0)]
            state["board_revision"] = 0
            state["phase"] = "sabotage_choose"
        else:
            _start_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if state.get("game_over") or player_id not in state.get("players", {}):
            return []
        phase = state.get("phase")
        if phase == "sabotage_choose" and not state["players"][player_id].get("pass_suit"):
            return ["choose_pass_suit"]
        if phase == "round_summary" and player_id not in state.get("next_ready", []):
            return ["next_round"]
        if phase == "final_review" and player_id not in state.get("end_ready", []):
            return ["confirm_end"]
        if phase == "playing" and player_id == state.get("current_turn"):
            return ["place_card"] if enumerate_legal_placements(state, player_id) else ["place_isolated"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if state.get("game_over"):
            return [], "game over"
        if player_id not in state.get("players", {}):
            return [], "unknown player"
        phase = state.get("phase")
        action_type = action.get("type")
        events: List[Dict] = []

        if phase == "sabotage_choose":
            if action_type != "choose_pass_suit":
                return [], "invalid action"
            if state["players"][player_id].get("pass_suit"):
                return [], "choice already locked"
            suit = action.get("suit")
            if suit not in state.get("active_suits", []):
                return [], "invalid suit"
            state["players"][player_id]["pass_suit"] = suit
            events.append({"type": "tacta:sabotage_ready", "payload": {"player_id": player_id}})
            if all(state["players"][pid].get("pass_suit") for pid in state.get("turn_order", [])):
                _finalize_sabotage_setup(state)
                events.append({"type": "tacta:sabotage_started", "payload": {}})
            return events, None

        if phase == "round_summary":
            if action_type != "next_round":
                return [], "invalid action"
            if player_id not in state["next_ready"]:
                state["next_ready"].append(player_id)
            events.append({"type": "tacta:next_round", "payload": {"player_id": player_id}})
            if set(state["next_ready"]) >= set(state.get("turn_order", [])):
                state["round_index"] = int(state["round_index"]) + 1
                _start_round(state)
                events.append({"type": "tacta:round_started", "payload": {"round": int(state["round_index"]) + 1}})
            return events, None

        if phase == "final_review":
            if action_type != "confirm_end":
                return [], "invalid action"
            if player_id not in state["end_ready"]:
                state["end_ready"].append(player_id)
            events.append({"type": "tacta:final_ready", "payload": {"player_id": player_id}})
            if set(state["end_ready"]) >= set(state.get("turn_order", [])):
                state["phase"] = "game_over"
                state["game_over"] = True
                events.append({"type": "tacta:game_over", "payload": {"winner": list(state.get("winner", []))}})
            return events, None

        if phase != "playing":
            return [], "invalid phase"
        if player_id != state.get("current_turn"):
            return [], "not your turn"
        if int(action.get("board_revision", -1)) != int(state.get("board_revision", 0)):
            return [], "board changed; choose a placement again"

        candidates = enumerate_legal_placements(state, player_id)
        placement: Optional[Dict] = None
        deck_end = action.get("deck_end")
        face = action.get("face")
        if action_type == "place_card":
            for candidate in candidates:
                if all(
                    candidate.get(key) == action.get(key)
                    for key in (
                        "deck_end",
                        "face",
                        "source_connector_id",
                        "target_card_id",
                        "target_connector_id",
                        "symmetry_index",
                    )
                ):
                    placement = candidate
                    break
            if not placement:
                return [], "illegal placement"
        elif action_type == "place_isolated":
            if candidates:
                return [], "a connected placement is available"
            if deck_end not in {item[0] for item in _outer_cards(state, player_id)}:
                return [], "card is not on a deck end"
            if face not in FACES:
                return [], "invalid face"
            slot = next(
                (item for item in isolated_slots(state) if item["isolated_slot_id"] == action.get("isolated_slot_id")),
                None,
            )
            if not slot:
                return [], "invalid isolated slot"
            placement = {
                "deck_end": deck_end,
                "card_id": _outer_cards(state, player_id)[0][1]["card_id"]
                if deck_end == "top"
                else _outer_cards(state, player_id)[-1][1]["card_id"],
                "face": face,
                "matrix": slot["matrix"],
                "target_card_id": None,
                "target_connector_id": None,
                "target_owner_color": None,
                "source_connector_id": None,
                "source_dots": 0,
                "covered_dots": 0,
            }
        else:
            return [], "invalid action"

        deck = state["players"][player_id]["deck"]
        card = deck.pop(0 if deck_end == "top" else -1)
        if card["card_id"] != placement["card_id"]:
            return [], "deck changed"
        template = TEMPLATES[card["template_id"]]
        placed = {
            "card_id": card["card_id"],
            "template_id": card["template_id"],
            "owner_color": card["owner_color"],
            "controller_id": player_id,
            "played_by": player_id,
            "face": face,
            "matrix": list(placement["matrix"]),
            "z_index": len(state["placed_cards"]),
            "parent_card_id": placement.get("target_card_id"),
            "parent_connector_id": placement.get("target_connector_id"),
            "source_connector_id": placement.get("source_connector_id"),
            "covered_connectors": {},
        }
        if placement.get("target_card_id"):
            target = _placed_lookup(state)[placement["target_card_id"]]
            target.setdefault("covered_connectors", {})[placement["target_connector_id"]] = card["card_id"]
        state["placed_cards"].append(placed)
        state["board_revision"] = int(state.get("board_revision", 0)) + 1
        state["live_scores"] = calculate_scores(state)
        covered_dots = int(placement.get("covered_dots", 0))
        state["log"].append(
            {
                "seq": len(state["log"]) + 1,
                "round": int(state["round_index"]) + 1,
                "player_id": player_id,
                "card_id": card["card_id"],
                "template_id": card["template_id"],
                "owner_color": card["owner_color"],
                "suit": template["suit"],
                "value": int(template["value"]),
                "deck_end": deck_end,
                "face": face,
                "isolated": placement.get("target_card_id") is None,
                "target_card_id": placement.get("target_card_id"),
                "target_connector_id": placement.get("target_connector_id"),
                "target_owner_color": placement.get("target_owner_color"),
                "covered_dots": covered_dots,
            }
        )
        events.append(
            {
                "type": "tacta:card_placed",
                "payload": {
                    "player_id": player_id,
                    "card_id": card["card_id"],
                    "owner_color": card["owner_color"],
                    "suit": template["suit"],
                    "value": int(template["value"]),
                    "covered_dots": covered_dots,
                    "isolated": placement.get("target_card_id") is None,
                },
            }
        )
        next_player = _next_player_with_cards(state, player_id)
        if next_player is None:
            _finish_round(state)
            events.append({"type": "tacta:round_finished", "payload": {"scores": dict(state["live_scores"])}})
        else:
            state["current_turn"] = next_player
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        legal_placements = enumerate_legal_placements(state, viewer_id)
        no_connection = (
            state.get("phase") == "playing"
            and state.get("current_turn") == viewer_id
            and not legal_placements
        )
        viewer = state.get("players", {}).get(viewer_id)
        legal_actions = TactaGame.get_legal_actions(state, viewer_id) if viewer else []
        players = []
        sabotage_revealed = state.get("mode") == "sabotage" and state.get("phase") != "sabotage_choose"
        for player_id in state.get("turn_order", []):
            pdata = state["players"][player_id]
            meta = state["player_meta"].get(player_id, {})
            controlled: Dict[str, int] = {}
            if sabotage_revealed:
                for card in pdata.get("deck", []):
                    key = f"{card['owner_color']}:{TEMPLATES[card['template_id']]['suit']}"
                    controlled[key] = controlled.get(key, 0) + 1
            players.append(
                {
                    "player_id": player_id,
                    "name": meta.get("name", player_id),
                    "seat": meta.get("seat"),
                    "is_bot": bool(meta.get("is_bot")),
                    "color": pdata["color"],
                    "symbol": pdata["symbol"],
                    "deck_count": len(pdata.get("deck", [])),
                    "score": int(state.get("live_scores", {}).get(player_id, 0)),
                    "cumulative_score": int(state.get("cumulative_scores", {}).get(player_id, 0)),
                    "sabotage_ready": bool(pdata.get("pass_suit")),
                    "controlled_cards": controlled,
                }
            )
        outer_cards = [_public_card(card) | {"deck_end": deck_end} for deck_end, card in _outer_cards(state, viewer_id)]
        return {
            "game_id": TactaGame.game_id,
            "you": viewer_id,
            "mode": state.get("mode"),
            "phase": state.get("phase"),
            "round": int(state.get("round_index", 0)) + 1,
            "active_suits": list(state.get("active_suits", [])),
            "suit_schedule": list(state.get("suit_schedule", [])),
            "current_suit": _round_suits(state)[0] if state.get("mode") == "limited_space" else None,
            "current_turn": state.get("current_turn"),
            "turn_order": list(state.get("turn_order", [])),
            "start_player": state.get("start_player"),
            "board_revision": int(state.get("board_revision", 0)),
            "card_size": dict(CATALOG["card_size"]),
            "slots": copy.deepcopy(CATALOG["slots"]),
            "shapes": copy.deepcopy(CATALOG["shapes"]),
            "templates": [_public_template(item) for item in CATALOG["templates"]] + [_public_template(CATALOG["starting_card"])],
            "players": players,
            "placed_cards": _public_placed_cards(state),
            "outer_cards": outer_cards,
            "legal_actions": legal_actions,
            "legal_placements": legal_placements,
            "isolated_slots": isolated_slots(state) if no_connection else [],
            "your_pass_suit": viewer.get("pass_suit") if viewer else None,
            "next_ready": list(state.get("next_ready", [])),
            "end_ready": list(state.get("end_ready", [])),
            "round_scores": [
                {
                    "round": entry["round"],
                    "suit": entry.get("suit"),
                    "scores": dict(entry["scores"]),
                    "cumulative_scores": dict(entry.get("cumulative_scores", {})),
                }
                for entry in state.get("round_scores", [])
            ],
            "last_round_summary": copy.deepcopy(state.get("last_round_summary")),
            "log": copy.deepcopy(state.get("log", [])),
            "winner": list(state.get("winner", [])),
            "final_results": copy.deepcopy(state.get("final_results")),
            "game_over": bool(state.get("game_over")),
            "catalog_status": CATALOG.get("catalog_status"),
            "catalog_version": CATALOG_VERSION,
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        if state.get("game_over") or bot_id not in state.get("players", {}):
            return None
        phase = state.get("phase")
        if phase == "sabotage_choose":
            if state["players"][bot_id].get("pass_suit"):
                return None
            deck = state["players"][bot_id].get("deck", [])
            totals = {
                suit: sum(
                    int(TEMPLATES[card["template_id"]]["value"])
                    for card in deck
                    if TEMPLATES[card["template_id"]]["suit"] == suit
                )
                for suit in state.get("active_suits", [])
            }
            if not totals:
                return None
            lowest = min(totals.values())
            tied = sorted(suit for suit, total in totals.items() if total == lowest)
            suit = _seeded_rng(state, f"pass:{bot_id}").choice(tied)
            return {"type": "choose_pass_suit", "suit": suit}
        if phase == "round_summary":
            return None if bot_id in state.get("next_ready", []) else {"type": "next_round"}
        if phase == "final_review":
            return None if bot_id in state.get("end_ready", []) else {"type": "confirm_end"}
        if phase != "playing" or state.get("current_turn") != bot_id:
            return None
        candidates = enumerate_legal_placements(state, bot_id)
        own_color = state["players"][bot_id]["color"]
        if candidates:
            def utility(candidate: Dict) -> Tuple[float, Tuple]:
                covered = int(candidate["covered_dots"])
                attack = covered if candidate.get("target_owner_color") != own_color else 0
                self_loss = covered if candidate.get("target_owner_color") == own_color else 0
                value = int(TEMPLATES[candidate["template_id"]]["value"])
                card_gain = value if candidate.get("owner_color") == own_color else -value
                score = 4.0 * attack - 4.0 * self_loss + card_gain + 0.1 * int(candidate.get("source_dots", 0))
                return (-score, _candidate_key(candidate))

            best = min(candidates, key=utility)
            return _action_from_candidate(best, int(state["board_revision"]))
        outer = _outer_cards(state, bot_id)
        slots = isolated_slots(state)
        if outer and slots:
            return {
                "type": "place_isolated",
                "deck_end": outer[0][0],
                "face": "front",
                "isolated_slot_id": slots[0]["isolated_slot_id"],
                "board_revision": int(state["board_revision"]),
            }
        return None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        state = copy.deepcopy(payload)
        if int(state.get("catalog_version", 0)) != CATALOG_VERSION:
            raise ValueError("saved TACTA game uses an incompatible card catalog")
        return state
