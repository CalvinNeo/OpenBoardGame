# ============================================================================
# Cascadia (base game, 1-4 players)
#
# State is a plain nested dict so it can be persisted as JSON. Cascadia has no
# hidden information: every player's environment is public.
#
# Edge model (approximation documented in designs/task238.md): a single-habitat
# tile has that habitat on all six edges; a river tile carries the river on two
# opposite edges; every other two-habitat tile splits three edges / three edges.
# Rotation shifts the base edges clockwise by rot steps.
# ============================================================================
import copy
import json
import random
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/cascadia/catalog.json").read_text(encoding="utf-8"))
HABITATS = CATALOG["habitats"]
WILDLIFE = CATALOG["wildlife"]
CARDS = CATALOG["cards"]
HABITAT_IDS = ("mountain", "forest", "prairie", "wetland", "river")
WILDLIFE_IDS = ("bear", "elk", "salmon", "hawk", "fox")
DIRECTIONS = ((1, 0), (0, 1), (-1, 1), (-1, 0), (0, -1), (1, -1))
TURNS_PER_PLAYER = 20
NATURE_SUPPLY = 25
MARKET_SIZE = 4
EXACT_LIMIT = 12
NATURE_COST = 1.3

_CELL_DATA: Dict[int, Dict] = {}
for _tile in CATALOG["tiles"]:
    _CELL_DATA[_tile["id"]] = {
        "habitats": list(_tile["habitats"]),
        "wildlife": list(_tile["wildlife"]),
        "keystone": bool(_tile["keystone"]),
        "starter": False,
    }
for _starter in CATALOG["starters"]:
    for _cell in _starter["cells"]:
        _CELL_DATA[_cell["id"]] = {
            "habitats": list(_cell["habitats"]),
            "wildlife": list(_cell["wildlife"]),
            "keystone": bool(_cell.get("keystone", False)),
            "starter": True,
        }


def _action_schema(kind: str, properties: Optional[Dict] = None) -> Dict:
    fields = {"type": {"const": kind}, "step": {"type": "integer", "minimum": 0}, **(properties or {})}
    return {"properties": fields, "required": list(fields), "additionalProperties": False}


_COORD = {"type": "integer", "minimum": -40, "maximum": 40}
_SLOT = {"type": "integer", "minimum": 0, "maximum": MARKET_SIZE - 1}
ACTION_SCHEMA = {"type": "object", "oneOf": [
    _action_schema("wipe", {"slots": {"type": "array", "items": _SLOT, "minItems": 1, "maxItems": MARKET_SIZE}}),
    _action_schema("select", {"tile": _SLOT, "wildlife": _SLOT}),
    _action_schema("place_tile", {"q": _COORD, "r": _COORD, "rot": {"type": "integer", "minimum": 0, "maximum": 5}}),
    _action_schema("place_token", {"q": _COORD, "r": _COORD}),
    _action_schema("skip_token"),
    _action_schema("next_round"),
    _action_schema("confirm_end"),
]}
CONFIG_SCHEMA = {"type": "object", "properties": {
    "cards": {"enum": ["A", "random"]}, "seed": {"type": "integer"}}, "additionalProperties": False}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


# ---------------------------------------------------------------- geometry --

def cell_key(q: int, r: int) -> str:
    return f"{q},{r}"


def cell_pos(key: str) -> Tuple[int, int]:
    q, r = key.split(",")
    return int(q), int(r)


def neighbor_keys(key: str) -> List[str]:
    q, r = cell_pos(key)
    return [f"{q + dq},{r + dr}" for dq, dr in DIRECTIONS]


@lru_cache(maxsize=None)
def base_edges(habitats: Tuple[str, ...]) -> Tuple[str, ...]:
    if len(habitats) == 1:
        return habitats * 6
    first, second = habitats
    if "river" in habitats:
        other = second if first == "river" else first
        return ("river", other, other, "river", other, other)
    return (first, first, first, second, second, second)


@lru_cache(maxsize=None)
def rotated_edges(habitats: Tuple[str, ...], rot: int) -> Tuple[str, ...]:
    base = base_edges(habitats)
    return tuple(base[(d - rot) % 6] for d in range(6))


def cell_edges(cell: Dict) -> Tuple[str, ...]:
    return rotated_edges(tuple(cell["habitats"]), cell["rot"] % 6)


def make_cell(tile_id: int, q: int, r: int, rot: int) -> Dict:
    data = _CELL_DATA[tile_id]
    return {
        "id": tile_id, "q": q, "r": r, "rot": rot % 6,
        "habitats": list(data["habitats"]), "wildlife": list(data["wildlife"]),
        "keystone": data["keystone"], "starter": data["starter"], "token": None,
    }


def frontier_cells(cells: Dict[str, Dict]) -> List[Tuple[int, int]]:
    found = set()
    for cell in cells.values():
        for dq, dr in DIRECTIONS:
            pos = (cell["q"] + dq, cell["r"] + dr)
            if cell_key(*pos) not in cells:
                found.add(pos)
    return sorted(found)


def _public_tile(tile_id: Optional[int]) -> Optional[Dict]:
    if tile_id is None:
        return None
    data = _CELL_DATA[tile_id]
    return {"id": tile_id, "habitats": list(data["habitats"]), "wildlife": list(data["wildlife"]),
            "keystone": data["keystone"], "starter": data["starter"],
            "edges": list(base_edges(tuple(data["habitats"])))}


def _public_cell(cell: Dict) -> Dict:
    return {**copy.deepcopy(cell), "edges": list(cell_edges(cell))}


# ----------------------------------------------------------------- scoring --

def _lookup(table: Dict[str, int], value: int, clamp_high: bool = True) -> int:
    if value <= 0 or not table:
        return 0
    keys = sorted(int(key) for key in table)
    if value < keys[0]:
        return 0
    if value > keys[-1]:
        if not clamp_high:
            return 0
        value = keys[-1]
    return int(table[str(value)])


def _components(keys: Sequence[str], cells: Dict[str, Dict]) -> List[List[str]]:
    remaining = set(keys)
    groups = []
    while remaining:
        origin = min(remaining, key=cell_pos)
        remaining.remove(origin)
        group, queue = [origin], [origin]
        while queue:
            current = queue.pop()
            for neighbor in neighbor_keys(current):
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    group.append(neighbor)
                    queue.append(neighbor)
        groups.append(sorted(group, key=cell_pos))
    return groups


def _best_partition_gain(node_count: int, candidates: Sequence[Tuple[int, int]]) -> int:
    """Largest total gain from disjoint candidate masks over node_count nodes."""
    useful = [(mask, gain) for mask, gain in candidates if gain > 0 and mask]
    if not useful or node_count <= 0:
        return 0
    if node_count > EXACT_LIMIT:
        total, used = 0, 0
        for mask, gain in sorted(useful, key=lambda item: (-item[1] / bin(item[0]).count("1"), -item[1])):
            if not (used & mask):
                used |= mask
                total += gain
        return total
    by_bit: Dict[int, List[Tuple[int, int]]] = defaultdict(list)
    for mask, gain in useful:
        by_bit[mask & -mask].append((mask, gain))
    full = (1 << node_count) - 1
    memo: Dict[int, int] = {full: 0}

    def solve(used: int) -> int:
        if used in memo:
            return memo[used]
        low = (full ^ used) & -(full ^ used)
        best = solve(used | low)
        for mask, gain in by_bit.get(low, ()):
            if not (used & mask):
                value = gain + solve(used | mask)
                if value > best:
                    best = value
        memo[used] = best
        return best

    return solve(0)


def _best_matching_gain(node_count: int, edges: Sequence[Tuple[int, int, int]]) -> int:
    """Maximum weight matching over node_count nodes."""
    useful = [(i, j, weight) for i, j, weight in edges if weight > 0 and i != j]
    if not useful or node_count <= 1:
        return 0
    if node_count > EXACT_LIMIT:
        total, used = 0, 0
        for i, j, weight in sorted(useful, key=lambda item: -item[2]):
            if not (used & (1 << i)) and not (used & (1 << j)):
                used |= (1 << i) | (1 << j)
                total += weight
        return total
    adjacency: Dict[int, List[Tuple[int, int]]] = defaultdict(list)
    for i, j, weight in useful:
        adjacency[i].append((j, weight))
        adjacency[j].append((i, weight))
    full = (1 << node_count) - 1
    memo: Dict[int, int] = {full: 0}

    def solve(used: int) -> int:
        if used in memo:
            return memo[used]
        low = (full ^ used) & -(full ^ used)
        index = low.bit_length() - 1
        best = solve(used | low)
        for other, weight in adjacency.get(index, ()):
            if not (used & (1 << other)):
                value = weight + solve(used | (1 << other))
                if value > best:
                    best = value
        memo[used] = best
        return best

    return solve(0)


def _matching_total(node_count: int, edges: Sequence[Tuple[int, int, int]]) -> int:
    useful = [(i, j, weight) for i, j, weight in edges if weight > 0 and i != j]
    if not useful:
        return 0
    parent = list(range(node_count))

    def find(node: int) -> int:
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    for i, j, unused in useful:
        parent[find(i)] = find(j)
    grouped: Dict[int, List[Tuple[int, int, int]]] = defaultdict(list)
    for edge in useful:
        grouped[find(edge[0])].append(edge)
    total = 0
    for group in grouped.values():
        nodes = sorted({node for edge in group for node in edge[:2]})
        local = {node: index for index, node in enumerate(nodes)}
        total += _best_matching_gain(len(nodes), [(local[i], local[j], weight) for i, j, weight in group])
    return total


def _score_bear(cells: Dict[str, Dict], animal_cells: List[str], card: Dict) -> Dict:
    groups = _components(animal_cells, cells)
    mode, details = card["mode"], []
    points = 0
    if mode == "pairs":
        pairs = sum(1 for group in groups if len(group) == 2)
        points = _lookup(card["table"], pairs)
        details.append({"kind": "pairs", "count": pairs, "points": points,
                        "cells": [cell for group in groups if len(group) == 2 for cell in group]})
    elif mode == "exact":
        for group in groups:
            earned = card["points"] if len(group) == card["size"] else 0
            points += earned
            details.append({"kind": "group", "size": len(group), "points": earned, "cells": group})
    else:
        present = set()
        for group in groups:
            earned = int(card["table"].get(str(len(group)), 0))
            points += earned
            if earned:
                present.add(len(group))
            details.append({"kind": "group", "size": len(group), "points": earned, "cells": group})
        if card.get("bonus") and len(present) == len(card["table"]):
            points += card["bonus"]
            details.append({"kind": "bonus", "points": card["bonus"]})
    return {"points": points, "details": details}


def _elk_candidates(cells: Dict[str, Dict], group: List[str], card: Dict) -> Dict[int, int]:
    index = {key: position for position, key in enumerate(group)}
    table = {int(size): int(value) for size, value in card["table"].items()}
    base = table[1]
    candidates: Dict[int, int] = {}

    def offer(mask: int, size: int) -> None:
        gain = table[size] - size * base
        if gain > candidates.get(mask, 0):
            candidates[mask] = gain

    mode = card["mode"]
    if mode == "lines":
        for key in group:
            q, r = cell_pos(key)
            for dq, dr in DIRECTIONS:
                mask, length, cq, cr = 0, 0, q, r
                while length < 4:
                    current = cell_key(cq, cr)
                    if current not in index:
                        break
                    length += 1
                    mask |= 1 << index[current]
                    if length >= 2:
                        offer(mask, length)
                    cq += dq
                    cr += dr
    elif mode == "formations":
        for key in group:
            q, r = cell_pos(key)
            for d in range(6):
                dq1, dr1 = DIRECTIONS[d]
                dq2, dr2 = DIRECTIONS[(d + 1) % 6]
                first, second = cell_key(q + dq1, r + dr1), cell_key(q + dq2, r + dr2)
                if first not in index:
                    continue
                mask = (1 << index[key]) | (1 << index[first])
                offer(mask, 2)
                if second not in index:
                    continue
                mask3 = mask | (1 << index[second])
                offer(mask3, 3)
                fourth = cell_key(q + dq1 + dq2, r + dr1 + dr2)
                if fourth in index:
                    offer(mask3 | (1 << index[fourth]), 4)
    else:  # ring
        for center in cells.values():
            cq, cr = center["q"], center["r"]
            ring = [cell_key(cq + dq, cr + dr) for dq, dr in DIRECTIONS]
            for start in range(6):
                mask, length = 0, 0
                for step in range(6):
                    current = ring[(start + step) % 6]
                    if current not in index:
                        break
                    length += 1
                    mask |= 1 << index[current]
                    if length >= 2:
                        offer(mask, length)
    return candidates


def _score_elk(cells: Dict[str, Dict], animal_cells: List[str], card: Dict) -> Dict:
    groups = _components(animal_cells, cells)
    if card["mode"] == "groups":
        points, details = 0, []
        for group in groups:
            earned = _lookup(card["table"], len(group))
            points += earned
            details.append({"kind": "group", "size": len(group), "points": earned, "cells": group})
        return {"points": points, "details": details}
    base = int(card["table"]["1"])
    gain = sum(_best_partition_gain(len(group), list(_elk_candidates(cells, group, card).items())) for group in groups)
    points = base * len(animal_cells) + gain
    return {"points": points, "details": [{"kind": "formation", "count": len(animal_cells), "points": points}]}


def _score_salmon(cells: Dict[str, Dict], animal_cells: List[str], card: Dict) -> Dict:
    member = set(animal_cells)
    points, details = 0, []
    for group in _components(animal_cells, cells):
        if any(sum(1 for neighbor in neighbor_keys(key) if neighbor in member) > 2 for key in group):
            details.append({"kind": "broken", "size": len(group), "points": 0, "cells": group})
            continue
        if card["mode"] == "runs_adjacent":
            if len(group) < card.get("min", 1):
                details.append({"kind": "short", "size": len(group), "points": 0, "cells": group})
                continue
            around = {neighbor for key in group for neighbor in neighbor_keys(key)} - member
            adjacent = sum(1 for key in around if key in cells and cells[key]["token"])
            earned = len(group) * card["per"] + adjacent * card["adjacent"]
        else:
            earned = _lookup(card["table"], len(group))
        points += earned
        details.append({"kind": "run", "size": len(group), "points": earned, "cells": group})
    return {"points": points, "details": details}


def _hawk_sightlines(animal_cells: List[str]) -> List[Tuple[str, str, List[str]]]:
    member = set(animal_cells)
    ordered = sorted(animal_cells, key=cell_pos)
    pairs = []
    for position, start in enumerate(ordered):
        qa, ra = cell_pos(start)
        for end in ordered[position + 1:]:
            qb, rb = cell_pos(end)
            dq, dr = qb - qa, rb - ra
            for ux, uy in DIRECTIONS:
                if dq * uy != dr * ux or dq * ux + dr * uy <= 0:
                    continue
                distance = max(abs(dq), abs(dr))
                between = [cell_key(qa + ux * step, ra + uy * step) for step in range(1, distance)]
                if not any(key in member for key in between):
                    pairs.append((start, end, between))
                break
    return pairs


def _score_hawk(cells: Dict[str, Dict], animal_cells: List[str], card: Dict) -> Dict:
    member = set(animal_cells)
    isolated = {key for key in animal_cells if not any(n in member for n in neighbor_keys(key))}
    pairs = _hawk_sightlines(animal_cells)
    mode = card["mode"]
    if mode == "isolated":
        points = _lookup(card["table"], len(isolated))
        return {"points": points, "details": [{"kind": "isolated", "count": len(isolated), "points": points,
                                              "cells": sorted(isolated, key=cell_pos)}]}
    if mode == "isolated_sight":
        seeing = sorted({start for start, end, unused in pairs if start in isolated}
                        | {end for start, end, unused in pairs if end in isolated}, key=cell_pos)
        points = _lookup(card["table"], len(seeing))
        return {"points": points, "details": [{"kind": "isolated_sight", "count": len(seeing), "points": points,
                                              "cells": seeing}]}
    if mode == "sightlines":
        points = card["points"] * len(pairs)
        return {"points": points, "details": [{"kind": "sightlines", "count": len(pairs), "points": points,
                                              "cells": [cell for pair in pairs for cell in pair[:2]]}]}
    order = sorted(animal_cells, key=cell_pos)
    index = {key: position for position, key in enumerate(order)}
    edges = []
    for start, end, between in pairs:
        types = {cells[key]["token"] for key in between
                 if key in cells and cells[key]["token"] and cells[key]["token"] != "hawk"}
        edges.append((index[start], index[end], _lookup(card["table"], len(types))))
    points = _matching_total(len(order), edges)
    return {"points": points, "details": [{"kind": "pairs_between", "count": len(pairs), "points": points}]}


def _score_fox(cells: Dict[str, Dict], animal_cells: List[str], card: Dict) -> Dict:
    order = sorted(animal_cells, key=cell_pos)
    mode = card["mode"]
    if mode == "pair_unique_pairs":
        index = {key: position for position, key in enumerate(order)}
        edges = []
        for position, start in enumerate(order):
            start_neighbors = set(neighbor_keys(start))
            for end in order[position + 1:]:
                if end not in start_neighbors:
                    continue
                around = (start_neighbors | set(neighbor_keys(end))) - {start, end}
                counts = Counter(cells[key]["token"] for key in around
                                 if key in cells and cells[key]["token"] and cells[key]["token"] != "fox")
                kinds = sum(1 for count in counts.values() if count >= 2)
                edges.append((index[start], index[end], _lookup(card["table"], kinds)))
        points = _matching_total(len(order), edges)
        return {"points": points, "details": [{"kind": "fox_pairs", "count": len(edges), "points": points}]}
    points, details = 0, []
    for key in order:
        tokens = [cells[neighbor]["token"] for neighbor in neighbor_keys(key)
                  if neighbor in cells and cells[neighbor]["token"]]
        if mode == "unique_types":
            value = len(set(tokens))
        else:
            counts = Counter(token for token in tokens if token != "fox")
            value = sum(1 for count in counts.values() if count >= 2) if mode == "unique_pairs" else max(counts.values(), default=0)
        earned = _lookup(card["table"], value)
        points += earned
        details.append({"kind": "fox", "count": value, "points": earned, "cells": [key]})
    return {"points": points, "details": details}


_WILDLIFE_SCORERS = {"bear": _score_bear, "elk": _score_elk, "salmon": _score_salmon,
                     "hawk": _score_hawk, "fox": _score_fox}


def corridor_report(cells: Dict[str, Dict]) -> Dict[str, Dict]:
    edges = {key: cell_edges(cell) for key, cell in cells.items()}
    report = {}
    for habitat in HABITAT_IDS:
        parent = {key: key for key in cells}

        def find(key: str) -> str:
            while parent[key] != key:
                parent[key] = parent[parent[key]]
                key = parent[key]
            return key

        for key, cell in cells.items():
            own = edges[key]
            if habitat not in own:
                continue
            for d, (dq, dr) in enumerate(DIRECTIONS):
                neighbor = cell_key(cell["q"] + dq, cell["r"] + dr)
                if neighbor in cells and own[d] == habitat and edges[neighbor][(d + 3) % 6] == habitat:
                    parent[find(key)] = find(neighbor)
        groups: Dict[str, List[str]] = defaultdict(list)
        for key in cells:
            if habitat in edges[key]:
                groups[find(key)].append(key)
        ordered = sorted((sorted(group, key=cell_pos) for group in groups.values()),
                         key=lambda group: (-len(group), cell_pos(group[0])))
        report[habitat] = {"largest": len(ordered[0]) if ordered else 0,
                           "cells": ordered[0] if ordered else [],
                           "groups": [len(group) for group in ordered]}
    return report


def score_board(cells: Dict[str, Dict], cards: Dict[str, str]) -> Dict:
    wildlife = {}
    for animal in WILDLIFE_IDS:
        animal_cells = [key for key, cell in cells.items() if cell["token"] == animal]
        entry = _WILDLIFE_SCORERS[animal](cells, animal_cells, CARDS[animal][cards[animal]])
        entry["tokens"] = len(animal_cells)
        entry["variant"] = cards[animal]
        wildlife[animal] = entry
    return {"wildlife": wildlife, "corridors": corridor_report(cells)}


def _board_signature(cells: Dict[str, Dict]) -> Tuple:
    return tuple(sorted((cell["q"], cell["r"], cell["rot"], cell["id"], cell["token"] or "")
                        for cell in cells.values()))


@lru_cache(maxsize=512)
def _cached_board_score(signature: Tuple, cards_tuple: Tuple[str, ...]) -> Dict:
    cells = {}
    for q, r, rot, tile_id, token in signature:
        cells[cell_key(q, r)] = {**_CELL_DATA[tile_id], "id": tile_id, "q": q, "r": r, "rot": rot,
                                 "token": token or None}
    return score_board(cells, dict(zip(WILDLIFE_IDS, cards_tuple)))


def majority_bonus(sizes: Dict[str, int], player_count: int) -> Dict[str, int]:
    result = {player_id: 0 for player_id in sizes}
    values = sorted(set(sizes.values()), reverse=True)
    if not values or values[0] <= 0:
        return result
    leaders = [player_id for player_id, size in sizes.items() if size == values[0]]
    if player_count == 1:
        if values[0] >= 7:
            result[leaders[0]] = 2
        return result
    if player_count == 2:
        for player_id in leaders:
            result[player_id] = 2 if len(leaders) == 1 else 1
        return result
    if len(leaders) == 1:
        result[leaders[0]] = 3
        if len(values) > 1 and values[1] > 0:
            seconds = [player_id for player_id, size in sizes.items() if size == values[1]]
            if len(seconds) == 1:
                result[seconds[0]] = 1
    elif len(leaders) == 2:
        for player_id in leaders:
            result[player_id] = 2
    else:
        for player_id in leaders:
            result[player_id] = 1
    return result


def score_game(state: Dict) -> Dict[str, Dict]:
    cards = state["cards"]
    cards_tuple = tuple(cards[animal] for animal in WILDLIFE_IDS)
    order = state["turn_order"]
    boards = {player_id: _cached_board_score(_board_signature(state["players"][player_id]["cells"]), cards_tuple)
              for player_id in order}
    bonuses = {habitat: majority_bonus({player_id: boards[player_id]["corridors"][habitat]["largest"]
                                        for player_id in order}, len(order)) for habitat in HABITAT_IDS}
    scores = {}
    for player_id in order:
        board = boards[player_id]
        wildlife_points = sum(entry["points"] for entry in board["wildlife"].values())
        corridors = {habitat: {**board["corridors"][habitat], "bonus": bonuses[habitat][player_id]}
                     for habitat in HABITAT_IDS}
        corridor_points = sum(entry["largest"] for entry in corridors.values())
        bonus_points = sum(entry["bonus"] for entry in corridors.values())
        nature = state["players"][player_id]["nature"]
        scores[player_id] = {
            "wildlife": copy.deepcopy(board["wildlife"]), "corridors": corridors,
            "wildlife_points": wildlife_points, "corridor_points": corridor_points,
            "bonus_points": bonus_points, "nature": nature, "nature_points": nature,
            "total": wildlife_points + corridor_points + bonus_points + nature,
        }
    return scores


def _winners(scores: Dict[str, Dict], players: Dict[str, Dict]) -> List[str]:
    best = max((entry["total"], players[player_id]["nature"]) for player_id, entry in scores.items())
    return [player_id for player_id, entry in scores.items()
            if (entry["total"], players[player_id]["nature"]) == best]


def solo_rating(total: int) -> Optional[Dict]:
    best = None
    for entry in CATALOG["solo_labels"]:
        if total >= entry["min"]:
            best = entry
    return best


# ------------------------------------------------------------- turn engine --

def _rng(state: Dict) -> random.Random:
    state["rng"]["counter"] += 1
    return random.Random(f"cascadia:{state['rng']['seed']}:{state['rng']['counter']}")


def _insert_into_bag(state: Dict, items: Sequence[str]) -> None:
    if not items:
        return
    generator = _rng(state)
    bag = state["bag"]
    for item in items:
        bag.insert(generator.randint(0, len(bag)), item)


def _new_turn() -> Dict:
    return {"draft": None, "tile_placed": False, "token_done": False, "wipe_used": False, "nature_spent": 0}


def _refill_wildlife(state: Dict) -> None:
    for slot in state["market"]:
        if slot["wildlife"] is None and state["bag"]:
            slot["wildlife"] = state["bag"].pop()


def _refill_tiles(state: Dict) -> bool:
    complete = True
    for slot in state["market"]:
        if slot["tile"] is None:
            if state["deck"]:
                slot["tile"] = state["deck"].pop()
            else:
                complete = False
    return complete


def _resolve_overpopulation(state: Dict) -> None:
    for unused in range(20):
        kinds = [slot["wildlife"] for slot in state["market"] if slot["wildlife"]]
        if len(kinds) == MARKET_SIZE and len(set(kinds)) == 1:
            state["wiped"].extend(kinds)
            for slot in state["market"]:
                slot["wildlife"] = None
            _refill_wildlife(state)
            continue
        break
    if state["wiped"]:
        _insert_into_bag(state, state["wiped"])
        state["wiped"] = []


def _free_wipe(state: Dict) -> Optional[Dict]:
    if state["turn"]["wipe_used"]:
        return None
    kinds = [slot["wildlife"] for slot in state["market"]]
    present = [kind for kind in kinds if kind]
    if len(present) != MARKET_SIZE:
        return None
    for kind, count in Counter(present).items():
        if count == 3:
            return {"kind": kind, "slots": [index for index, value in enumerate(kinds) if value == kind]}
    return None


def _start_turn(state: Dict) -> None:
    state["phase"] = "select"
    state["turn"] = _new_turn()
    _resolve_overpopulation(state)


def _token_targets(cells: Dict[str, Dict], wildlife: str) -> List[str]:
    return sorted((key for key, cell in cells.items()
                   if cell["token"] is None and wildlife in cell["wildlife"]), key=cell_pos)


def _review(state: Dict, final: bool) -> None:
    state["stage"] = "final_review" if final else "round_review"
    state["current_turn"] = None
    state["phase"] = None
    state["review_ready"] = []
    scores = score_game(state)
    state["scores"] = scores
    state["round_summary"] = [
        {"player_id": player_id, "total": scores[player_id]["total"],
         "delta": scores[player_id]["total"] - state["round_start_scores"].get(player_id, 0)}
        for player_id in state["turn_order"]]
    if final:
        state["winner"] = _winners(scores, state["players"])


def _end_turn(state: Dict, player_id: str) -> None:
    state["players"][player_id]["turns"] += 1
    order = state["turn_order"]
    market = state["market"]
    if len(order) == 1:
        furthest = next((index for index in range(len(market) - 1, -1, -1)
                         if market[index]["tile"] is not None or market[index]["wildlife"] is not None), None)
        if furthest is not None:
            slot = market[furthest]
            if slot["tile"] is not None:
                state["removed_tiles"].append(slot["tile"])
                slot["tile"] = None
            if slot["wildlife"] is not None:
                state["removed_wildlife"].append(slot["wildlife"])
                slot["wildlife"] = None
        remaining = [slot for slot in market if slot["tile"] is not None or slot["wildlife"] is not None]
        while len(remaining) < MARKET_SIZE:
            remaining.append({"tile": None, "wildlife": None})
        market[:] = remaining
    complete = _refill_tiles(state)
    _refill_wildlife(state)
    if not complete:
        state["end_trigger"] = {"reason": "deck_empty", "player_id": player_id}
        _review(state, True)
        return
    state["turn_index"] += 1
    if state["turn_index"] >= len(order):
        _review(state, False)
    else:
        state["current_turn"] = order[state["turn_index"]]
        _start_turn(state)


def _finish_if_complete(state: Dict, player_id: str) -> None:
    if state["turn"]["tile_placed"] and state["turn"]["token_done"]:
        _end_turn(state, player_id)


def _apply(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    kind = action["type"]
    if kind in ("next_round", "confirm_end"):
        stage = "round_review" if kind == "next_round" else "final_review"
        if state["stage"] != stage or player_id in state["review_ready"]:
            return "This review is not awaiting your confirmation."
        state["review_ready"].append(player_id)
        if len(state["review_ready"]) == len(state["turn_order"]):
            if kind == "confirm_end":
                state["stage"], state["game_over"] = "game_over", True
            else:
                state["round"] += 1
                state["turn_index"] = 0
                state["current_turn"] = state["turn_order"][0]
                state["stage"] = "playing"
                state["review_ready"] = []
                state["round_start_scores"] = {member: state["scores"][member]["total"]
                                               for member in state["turn_order"]}
                _start_turn(state)
        return None
    if state["stage"] != "playing" or state["current_turn"] != player_id:
        return "It is not your turn."
    player, turn, market = state["players"][player_id], state["turn"], state["market"]
    if kind == "wipe":
        if state["phase"] != "select":
            return "Resolve overpopulation before you draft."
        slots = sorted(set(action["slots"]))
        if not slots or any(slot >= len(market) or market[slot]["wildlife"] is None for slot in slots):
            return "Choose wildlife tokens from the display to wipe."
        free = _free_wipe(state)
        if free is not None and slots == free["slots"]:
            turn["wipe_used"] = True
        else:
            if player["nature"] < 1:
                return "Spend a Nature Token to wipe wildlife tokens."
            player["nature"] -= 1
            state["nature_supply"] += 1
            turn["nature_spent"] += 1
        state["wiped"].extend(market[slot]["wildlife"] for slot in slots)
        for slot in slots:
            market[slot]["wildlife"] = None
        _refill_wildlife(state)
        _resolve_overpopulation(state)
        return None
    if kind == "select":
        if state["phase"] != "select" or turn["draft"] is not None:
            return "You have already drafted this turn."
        tile_slot, wildlife_slot = action["tile"], action["wildlife"]
        if tile_slot >= len(market) or market[tile_slot]["tile"] is None:
            return "That habitat tile is not available."
        if wildlife_slot >= len(market) or market[wildlife_slot]["wildlife"] is None:
            return "That wildlife token is not available."
        if tile_slot != wildlife_slot:
            if player["nature"] < 1:
                return "Spend a Nature Token to combine different tiles and tokens."
            player["nature"] -= 1
            state["nature_supply"] += 1
            turn["nature_spent"] += 1
        turn["draft"] = {"tile": market[tile_slot]["tile"], "wildlife": market[wildlife_slot]["wildlife"],
                         "tile_slot": tile_slot, "wildlife_slot": wildlife_slot}
        market[tile_slot]["tile"] = None
        market[wildlife_slot]["wildlife"] = None
        state["phase"] = "place"
        return None
    if kind == "place_tile":
        if state["phase"] != "place" or turn["tile_placed"]:
            return "You have already placed your habitat tile."
        key = cell_key(action["q"], action["r"])
        cells = player["cells"]
        if key in cells:
            return "That space is already occupied."
        if cells and not any(neighbor in cells for neighbor in neighbor_keys(key)):
            return "Place the tile next to an existing tile."
        cells[key] = make_cell(turn["draft"]["tile"], action["q"], action["r"], action["rot"] % 6)
        turn["tile_placed"] = True
        _finish_if_complete(state, player_id)
        return None
    if kind == "place_token":
        if state["phase"] != "place" or turn["token_done"]:
            return "You have already resolved your wildlife token."
        cell = player["cells"].get(cell_key(action["q"], action["r"]))
        wildlife = turn["draft"]["wildlife"]
        if cell is None or cell["token"] is not None or wildlife not in cell["wildlife"]:
            return "That tile cannot hold this wildlife token."
        cell["token"] = wildlife
        turn["token_done"] = True
        if cell["keystone"] and state["nature_supply"] > 0:
            state["nature_supply"] -= 1
            player["nature"] += 1
        _finish_if_complete(state, player_id)
        return None
    if kind == "skip_token":
        if state["phase"] != "place" or turn["token_done"]:
            return "You have already resolved your wildlife token."
        _insert_into_bag(state, [turn["draft"]["wildlife"]])
        turn["token_done"] = True
        _finish_if_complete(state, player_id)
        return None
    return "Unknown action."


def _setup(config: Optional[Dict], players: List[Dict]) -> Dict:
    config = {} if config is None else config
    if not CONFIG_VALIDATOR.is_valid(config) or ("seed" in config and type(config["seed"]) is not int):
        raise ValueError("Invalid Cascadia configuration.")
    ordered = sorted(players, key=lambda player: player.get("seat", 0))
    if not 1 <= len(ordered) <= 4 or len({player["player_id"] for player in ordered}) != len(ordered):
        raise ValueError("Cascadia requires 1-4 distinct players.")
    settings = {"cards": config.get("cards", "A")}
    seed = config["seed"] if "seed" in config else random.randrange(1 << 30)
    if "seed" in config:
        settings["seed"] = config["seed"]
    generator = random.Random(seed)
    count = len(ordered)
    # Solo play follows the 2-player setup (43 tiles): the display discards one
    # tile every turn, so it needs two tiles per turn plus the three spare ones.
    deck = [tile["id"] for tile in CATALOG["tiles"]]
    generator.shuffle(deck)
    deck = deck[:TURNS_PER_PLAYER * max(count, 2) + 3]
    starters = list(range(len(CATALOG["starters"])))
    generator.shuffle(starters)
    bag = [animal for animal in WILDLIFE_IDS for unused in range(20)]
    generator.shuffle(bag)
    cards = {animal: "A" if settings["cards"] == "A" else generator.choice("ABCD") for animal in WILDLIFE_IDS}
    market = [{"tile": deck.pop(), "wildlife": bag.pop()} for unused in range(MARKET_SIZE)]
    state_players = {}
    for index, player in enumerate(ordered):
        cells = {}
        for cell in CATALOG["starters"][starters[index]]["cells"]:
            cells[cell_key(cell["q"], cell["r"])] = make_cell(cell["id"], cell["q"], cell["r"], cell["rot"])
        state_players[player["player_id"]] = {"cells": cells, "nature": 0, "turns": 0}
    state = {
        "game_id": "cascadia", "schema_version": 1, "config": settings,
        "rng": {"seed": seed, "counter": 0},
        "players": state_players,
        "player_meta": {player["player_id"]: {"name": player.get("name", "Player"), "seat": player.get("seat", index),
                                              "is_bot": bool(player.get("is_bot"))}
                        for index, player in enumerate(ordered)},
        "turn_order": [player["player_id"] for player in ordered], "turn_index": 0,
        "current_turn": ordered[0]["player_id"], "round": 1, "stage": "playing", "phase": "select",
        "step": 0, "turn": _new_turn(), "market": market, "deck": deck, "bag": bag, "cards": cards,
        "nature_supply": NATURE_SUPPLY, "wiped": [], "removed_tiles": [], "removed_wildlife": [],
        "review_ready": [], "round_start_scores": {}, "round_summary": [], "scores": None,
        "winner": [], "end_trigger": None, "game_over": False, "last_move": None, "history": [],
    }
    _start_turn(state)
    state["round_start_scores"] = {player_id: 0 for player_id in state["turn_order"]}
    return state


# --------------------------------------------------------------------- bot --

def _corridor_total(cells: Dict[str, Dict]) -> int:
    return sum(entry["largest"] for entry in corridor_report(cells).values())


def _tile_placement_value(cells: Dict[str, Dict], edges: Dict[str, Tuple[str, ...]], tile_id: int,
                          q: int, r: int, rot: int, wildlife: Optional[str], base_total: int) -> float:
    cell = make_cell(tile_id, q, r, rot)
    trial = dict(cells)
    trial[cell_key(q, r)] = cell
    gain = _corridor_total(trial) - base_total
    own = cell_edges(cell)
    matches, occupied = 0, 0
    for d, (dq, dr) in enumerate(DIRECTIONS):
        neighbor = cell_key(q + dq, r + dr)
        if neighbor not in edges:
            continue
        occupied += 1
        if edges[neighbor][(d + 3) % 6] == own[d]:
            matches += 1
    value = gain + 0.45 * matches + 0.1 * occupied
    if wildlife and wildlife in cell["wildlife"]:
        value += 0.6 + (0.4 if cell["keystone"] else 0.0)
    return value


def _bot_token_choice(cells: Dict[str, Dict], animal: str, variant: str, base_points: int) -> Optional[Tuple[float, str]]:
    card = CARDS[animal][variant]
    scorer = _WILDLIFE_SCORERS[animal]
    best = None
    for key, cell in cells.items():
        if cell["token"] is not None or animal not in cell["wildlife"]:
            continue
        trial = dict(cells)
        updated = dict(cell)
        updated["token"] = animal
        trial[key] = updated
        animal_cells = [name for name, entry in trial.items() if entry["token"] == animal]
        value = (scorer(trial, animal_cells, card)["points"] - base_points) + (1.2 if cell["keystone"] else 0.0)
        if best is None or value > best[0]:
            best = (value, key)
    return best


def _bot_select(state: Dict, player_id: str) -> Optional[Dict]:
    player, market, cards = state["players"][player_id], state["market"], state["cards"]
    cells = player["cells"]
    base_total = _corridor_total(cells)
    edges = {key: cell_edges(cell) for key, cell in cells.items()}
    front = frontier_cells(cells)
    base_points = {animal: _WILDLIFE_SCORERS[animal](
        cells, [key for key, cell in cells.items() if cell["token"] == animal], CARDS[animal][cards[animal]])["points"]
        for animal in WILDLIFE_IDS}
    kinds = sorted({slot["wildlife"] for slot in market if slot["wildlife"]})
    plans: Dict[Tuple[int, str], Tuple[float, float, int, int, int, Optional[str]]] = {}
    for index, slot in enumerate(market):
        tile_id = slot["tile"]
        if tile_id is None:
            continue
        options = sorted(
            ((_tile_placement_value(cells, edges, tile_id, q, r, rot, slot["wildlife"], base_total), q, r, rot)
             for q, r in front for rot in range(6)),
            key=lambda item: (-item[0], item[1], item[2], item[3]))
        for tile_value, q, r, rot in options[:3]:
            trial = dict(cells)
            trial[cell_key(q, r)] = make_cell(tile_id, q, r, rot)
            for kind in kinds:
                token = _bot_token_choice(trial, kind, cards[kind], base_points[kind])
                total = tile_value + (token[0] if token else -1.0)
                key = (index, kind)
                if key not in plans or total > plans[key][0]:
                    plans[key] = (total, tile_value, q, r, rot, token[1] if token else None)
    best = None
    for index, slot in enumerate(market):
        plan = plans.get((index, slot["wildlife"]))
        if plan is not None and (best is None or plan[0] > best[0]):
            best = (plan[0], index, index)
    if player["nature"] >= 1:
        for (index, kind), plan in plans.items():
            other = next((position for position, slot in enumerate(market)
                          if slot["wildlife"] == kind and position != index), None)
            if other is None:
                continue
            value = plan[0] - NATURE_COST
            if best is None or value > best[0] + 0.3:
                best = (value, index, other)
    if best is None:
        tile_slot = next((index for index, slot in enumerate(market) if slot["tile"] is not None), None)
        wildlife_slot = next((index for index, slot in enumerate(market) if slot["wildlife"] is not None), None)
        if tile_slot is None or wildlife_slot is None:
            return None
        best = (0.0, tile_slot, wildlife_slot)
    free = _free_wipe(state)
    if free is not None and best[0] < 1.5:
        return {"type": "wipe", "slots": free["slots"], "step": state["step"]}
    if free is None and player["nature"] >= 2 and best[0] < 0.5:
        slots = sorted(range(len(market)), key=lambda index: plans.get((index, market[index]["wildlife"]), (0.0,))[0])[:2]
        slots = [slot for slot in slots if market[slot]["wildlife"] is not None]
        if slots:
            return {"type": "wipe", "slots": slots, "step": state["step"]}
    return {"type": "select", "tile": best[1], "wildlife": best[2], "step": state["step"]}


def _bot_place(state: Dict, player_id: str) -> Optional[Dict]:
    player, turn = state["players"][player_id], state["turn"]
    cells, draft = player["cells"], turn["draft"]
    wildlife = draft["wildlife"]
    if not turn["tile_placed"]:
        base_total = _corridor_total(cells)
        edges = {key: cell_edges(cell) for key, cell in cells.items()}
        best = None
        for q, r in frontier_cells(cells):
            for rot in range(6):
                value = _tile_placement_value(cells, edges, draft["tile"], q, r, rot, wildlife, base_total)
                if best is None or value > best[0]:
                    best = (value, q, r, rot)
        return {"type": "place_tile", "q": best[1], "r": best[2], "rot": best[3], "step": state["step"]}
    if not turn["token_done"]:
        card = CARDS[wildlife][state["cards"][wildlife]]
        base = _WILDLIFE_SCORERS[wildlife](cells, [key for key, cell in cells.items() if cell["token"] == wildlife], card)["points"]
        choice = _bot_token_choice(cells, wildlife, state["cards"][wildlife], base)
        if choice is None:
            return {"type": "skip_token", "step": state["step"]}
        q, r = cell_pos(choice[1])
        return {"type": "place_token", "q": q, "r": r, "step": state["step"]}
    return None


class CascadiaGame:
    game_id = "cascadia"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 1
    max_players = 4
    supported_player_counts = [1, 2, 3, 4]

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        return _setup(config, players)

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        if state["stage"] in ("round_review", "final_review"):
            if player_id in state["review_ready"]:
                return []
            return ["next_round" if state["stage"] == "round_review" else "confirm_end"]
        if state["current_turn"] != player_id:
            return []
        player, turn, market = state["players"][player_id], state["turn"], state["market"]
        if state["phase"] == "select":
            actions = []
            has_wildlife = any(slot["wildlife"] is not None for slot in market)
            if any(slot["tile"] is not None for slot in market) and has_wildlife:
                actions.append("select")
            if has_wildlife and (_free_wipe(state) is not None or player["nature"] >= 1):
                actions.append("wipe")
            return actions
        actions = []
        if not turn["tile_placed"]:
            actions.append("place_tile")
        if not turn["token_done"]:
            if _token_targets(player["cells"], turn["draft"]["wildlife"]):
                actions.append("place_token")
            actions.append("skip_token")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "Unknown player."
        if not ACTION_VALIDATOR.is_valid(action) or any(
                key in action and type(action[key]) is not int for key in ("step", "tile", "wildlife", "q", "r", "rot")) or any(
                type(slot) is not int for slot in action.get("slots", [])):
            return [], "Invalid action fields."
        if action["step"] != state["step"]:
            return [], "The board changed. Please select again."
        if state["game_over"]:
            return [], "The game is over."
        candidate = copy.deepcopy(state)
        error = _apply(candidate, player_id, action)
        if error:
            return [], error
        entry = {"player_id": player_id, "round": state["round"], **copy.deepcopy(action)}
        if action["type"] == "select":
            entry["tile_id"] = state["market"][action["tile"]]["tile"]
            entry["wildlife_kind"] = state["market"][action["wildlife"]]["wildlife"]
        if action["type"] == "place_tile":
            entry["tile_id"] = state["turn"]["draft"]["tile"]
        candidate["last_move"] = entry
        candidate["history"] = [*state["history"], entry][-160:]
        candidate["step"] += 1
        state.clear()
        state.update(candidate)
        return [{"type": "cascadia:action", "payload": copy.deepcopy(entry)}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        actions = CascadiaGame.get_legal_actions(state, viewer_id)
        scores = score_game(state)
        order = state["turn_order"]
        players = []
        for index, player_id in enumerate(order):
            player = state["players"][player_id]
            players.append({
                "player_id": player_id, **state["player_meta"][player_id], "marker": index,
                "nature": player["nature"], "turns": player["turns"],
                "cells": [_public_cell(player["cells"][key]) for key in sorted(player["cells"], key=cell_pos)],
                "total": scores[player_id]["total"],
            })
        frontier, token_targets = [], []
        mine = state["players"].get(viewer_id) if viewer_id else None
        if mine is not None and state["stage"] == "playing" and state["current_turn"] == viewer_id and state["phase"] == "place":
            turn = state["turn"]
            if not turn["tile_placed"]:
                frontier = [{"q": q, "r": r} for q, r in frontier_cells(mine["cells"])]
            if not turn["token_done"]:
                token_targets = _token_targets(mine["cells"], turn["draft"]["wildlife"])
        wipe = _free_wipe(state) if state["stage"] == "playing" and state["phase"] == "select" else None
        turn = copy.deepcopy(state["turn"])
        turn["tile_data"] = _public_tile(turn["draft"]["tile"]) if turn["draft"] else None
        result = {
            "game_id": "cascadia", "you": viewer_id if mine is not None else None,
            "config": {key: value for key, value in state["config"].items() if key != "seed"},
            "stage": state["stage"], "phase": state["phase"], "step": state["step"],
            "round": state["round"], "turns_per_player": TURNS_PER_PLAYER,
            "current_turn": state["current_turn"], "turn_order": list(order), "players": players,
            "turn": turn,
            "market": [{"tile": _public_tile(slot["tile"]), "wildlife": slot["wildlife"]} for slot in state["market"]],
            "deck_count": len(state["deck"]), "bag_count": len(state["bag"]),
            "nature_supply": state["nature_supply"], "free_wipe": copy.deepcopy(wipe),
            "cards": {animal: {"variant": state["cards"][animal], **copy.deepcopy(CARDS[animal][state["cards"][animal]])}
                      for animal in WILDLIFE_IDS},
            "scores": scores, "legal_actions": actions, "frontier": frontier, "token_targets": token_targets,
            "review_ready": list(state["review_ready"]), "round_summary": copy.deepcopy(state["round_summary"]),
            "winner": list(state["winner"]), "end_trigger": copy.deepcopy(state["end_trigger"]),
            "game_over": state["game_over"], "last_move": copy.deepcopy(state["last_move"]),
            "history": copy.deepcopy(state["history"]),
            "catalog": {"habitats": copy.deepcopy(HABITATS), "wildlife": copy.deepcopy(WILDLIFE),
                        "directions": [list(direction) for direction in DIRECTIONS],
                        "solo_thresholds": list(CATALOG["solo_thresholds"]),
                        "solo_labels": copy.deepcopy(CATALOG["solo_labels"])},
        }
        if len(order) == 1:
            total = scores[order[0]]["total"]
            rating = solo_rating(total)
            result["solo"] = {"total": total, "thresholds": list(CATALOG["solo_thresholds"]),
                              "rating": copy.deepcopy(rating),
                              "next": next((entry["min"] for entry in CATALOG["solo_labels"] if total < entry["min"]), None)}
        return result

    @staticmethod
    def bot_move(state: Dict, player_id: str) -> Optional[Dict]:
        actions = CascadiaGame.get_legal_actions(state, player_id)
        if not actions:
            return None
        if actions[0] in ("next_round", "confirm_end"):
            return {"type": actions[0], "step": state["step"]}
        if state["phase"] == "select":
            return _bot_select(state, player_id)
        return _bot_place(state, player_id)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        if not isinstance(payload, dict) or payload.get("game_id") != "cascadia" or payload.get("schema_version") != 1:
            raise ValueError("Unsupported Cascadia save.")
        return copy.deepcopy(payload)
