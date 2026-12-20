"""Catan (卡坦岛): the classic 3–4 player trading and building game.

Rules follow the official base-game rulebook. The interpretive decisions, the
round-review pause and the bot design are documented in designs/task230.md.
"""
import copy
import json
import math
import random
from collections import deque
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from game.server_hooks import GameServerHooks

RULES = json.loads((Path(__file__).parent / "assets/catan/rules.json").read_text(encoding="utf-8"))

RESOURCES: Tuple[str, ...] = tuple(RULES["resources"])
TERRAIN_RESOURCE: Dict[str, Optional[str]] = dict(RULES["terrain_resources"])
PIPS: Dict[str, int] = dict(RULES["pips"])
BUILD_COSTS: Dict[str, Dict[str, int]] = RULES["build_costs"]
DEV_DECK_COUNTS: Dict[str, int] = RULES["dev_deck"]
PIECE_LIMITS: Dict[str, int] = RULES["piece_limits"]
PORT_TYPES: Tuple[str, ...] = tuple(RULES["port_types"])
BANK_SUPPLY = int(RULES["bank_supply"])
HAND_LIMIT = int(RULES["hand_limit"])
WINNING_VP = int(RULES["winning_vp"])
LONGEST_ROAD_MIN = int(RULES["longest_road_min"])
LARGEST_ARMY_MIN = int(RULES["largest_army_min"])
PLAYABLE_DEV_KINDS = ("knight", "road_building", "year_of_plenty", "monopoly")

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "layout": {"type": "string", "enum": ["random", "beginner"]},
        "language": {"type": "string", "enum": ["en", "zh"]},
    },
    "additionalProperties": False,
}

_BUNDLE_SCHEMA = {
    "type": "object",
    "properties": {res: {"type": "integer", "minimum": 0, "maximum": 19} for res in RESOURCES},
    "additionalProperties": False,
}

ACTION_SCHEMA = {
    "type": "object",
    "required": ["type"],
    "properties": {
        "type": {
            "enum": [
                "place_setup_settlement",
                "place_setup_road",
                "roll_dice",
                "discard",
                "move_robber",
                "choose_steal_target",
                "build_road",
                "build_settlement",
                "build_city",
                "buy_dev_card",
                "play_dev_card",
                "place_free_road",
                "skip_free_road",
                "choose_year_of_plenty",
                "choose_monopoly",
                "bank_trade",
                "propose_trade",
                "respond_trade",
                "confirm_trade",
                "cancel_trade",
                "end_turn",
                "confirm_review",
                "confirm_end",
                "play_again",
            ]
        },
        "vertex_id": {"type": "string", "maxLength": 8},
        "edge_id": {"type": "string", "maxLength": 8},
        "hex_id": {"type": "string", "maxLength": 8},
        "target_player_id": {"type": "string", "maxLength": 64},
        "kind": {"enum": list(PLAYABLE_DEV_KINDS)},
        "resource": {"enum": list(RESOURCES)},
        "give_resource": {"enum": list(RESOURCES)},
        "get_resource": {"enum": list(RESOURCES)},
        "resources": {
            "type": "array",
            "items": {"enum": list(RESOURCES)},
            "minItems": 2,
            "maxItems": 2,
        },
        "bundle": _BUNDLE_SCHEMA,
        "give_bundle": _BUNDLE_SCHEMA,
        "want_bundle": _BUNDLE_SCHEMA,
        "response": {"enum": ["accept", "decline"]},
    },
    "additionalProperties": False,
}


# --------------------------------------------------------------------------- #
# Board topology
# --------------------------------------------------------------------------- #

def _hex_coords() -> List[Tuple[int, int]]:
    return [(q, r) for r in range(-2, 3) for q in range(-2, 3) if abs(q + r) <= 2]


def _hex_center(q: int, r: int) -> Tuple[float, float]:
    return (math.sqrt(3) * (q + r / 2.0), 1.5 * r)


def _build_topology(tiles: List[Dict]) -> Tuple[Dict[str, Dict], Dict[str, Dict]]:
    """Derive the 54 intersections and 72 edges from the 19 hex centres."""
    vertices: Dict[str, Dict] = {}
    edges: Dict[str, Dict] = {}
    vertex_by_key: Dict[Tuple[int, int], str] = {}
    edge_by_key: Dict[Tuple[str, str], str] = {}
    for tile in tiles:
        cx, cy = _hex_center(tile["q"], tile["r"])
        corners: List[str] = []
        for corner in range(6):
            angle = math.radians(60 * corner - 30)
            px, py = cx + math.cos(angle), cy + math.sin(angle)
            key = (round(px * 1000), round(py * 1000))
            vertex_id = vertex_by_key.get(key)
            if vertex_id is None:
                vertex_id = f"v{len(vertex_by_key)}"
                vertex_by_key[key] = vertex_id
                vertices[vertex_id] = {
                    "id": vertex_id,
                    "x": round(px, 4),
                    "y": round(py, 4),
                    "hexes": [],
                    "adjacent": [],
                    "edges": [],
                }
            corners.append(vertex_id)
            if tile["id"] not in vertices[vertex_id]["hexes"]:
                vertices[vertex_id]["hexes"].append(tile["id"])
        tile["vertices"] = corners
        tile_edges: List[str] = []
        for corner in range(6):
            first, second = corners[corner], corners[(corner + 1) % 6]
            key = (first, second) if first < second else (second, first)
            edge_id = edge_by_key.get(key)
            if edge_id is None:
                edge_id = f"e{len(edge_by_key)}"
                edge_by_key[key] = edge_id
                edges[edge_id] = {
                    "id": edge_id,
                    "a": key[0],
                    "b": key[1],
                    "x": round((vertices[key[0]]["x"] + vertices[key[1]]["x"]) / 2, 4),
                    "y": round((vertices[key[0]]["y"] + vertices[key[1]]["y"]) / 2, 4),
                    "hexes": [],
                }
                vertices[key[0]]["adjacent"].append(key[1])
                vertices[key[1]]["adjacent"].append(key[0])
                vertices[key[0]]["edges"].append(edge_id)
                vertices[key[1]]["edges"].append(edge_id)
            if tile["id"] not in edges[edge_id]["hexes"]:
                edges[edge_id]["hexes"].append(tile["id"])
            tile_edges.append(edge_id)
        tile["edges"] = tile_edges
    return vertices, edges


def _place_ports(
    vertices: Dict[str, Dict],
    edges: Dict[str, Dict],
    kinds: Optional[List[str]] = None,
) -> Dict[str, Dict]:
    """Put nine evenly spaced ports on the coast, each on one coastal edge."""
    coastal = sorted(
        (edge for edge in edges.values() if len(edge["hexes"]) == 1),
        key=lambda edge: math.atan2(edge["y"], edge["x"]),
    )
    count = len(PORT_TYPES)
    chosen = [
        coastal[int(round(index * len(coastal) / count + 1)) % len(coastal)]
        for index in range(count)
    ]
    port_kinds = list(kinds or PORT_TYPES)
    ports: Dict[str, Dict] = {}
    for index, (edge, kind) in enumerate(zip(chosen, port_kinds)):
        resource = kind.split(":")[-1] if kind.startswith("2:1") else None
        distance = math.hypot(edge["x"], edge["y"]) or 1.0
        port_id = f"p{index}"
        ports[port_id] = {
            "id": port_id,
            "edge": edge["id"],
            "vertices": [edge["a"], edge["b"]],
            "kind": "2:1" if resource else "3:1",
            "resource": resource,
            "x": round(edge["x"] / distance * (distance + 0.66), 4),
            "y": round(edge["y"] / distance * (distance + 0.66), 4),
        }
        for vertex_id in (edge["a"], edge["b"]):
            vertices[vertex_id]["port"] = port_id
    return ports


def _new_board(layout: str) -> Dict:
    tiles: List[Dict] = []
    for index, (q, r) in enumerate(_hex_coords()):
        cx, cy = _hex_center(q, r)
        tiles.append({
            "id": f"h{index}",
            "q": q,
            "r": r,
            "x": round(cx, 4),
            "y": round(cy, 4),
            "terrain": None,
            "resource": None,
            "number": None,
        })
    if layout == "beginner":
        rows: Dict[int, List[Dict]] = {}
        for tile in tiles:
            rows.setdefault(tile["r"], []).append(tile)
        for row_index, row in enumerate(sorted(rows)):
            for tile, spec in zip(sorted(rows[row], key=lambda item: item["q"]), RULES["beginner_layout"][row_index]):
                tile["terrain"] = spec["terrain"]
                tile["number"] = spec["number"]
    else:
        terrains = [terrain for terrain, count in RULES["terrain_counts"].items() for _ in range(count)]
        numbers = list(RULES["number_tokens"])
        random.shuffle(terrains)
        random.shuffle(numbers)
        for tile, terrain in zip(tiles, terrains):
            tile["terrain"] = terrain
            if terrain != "desert":
                tile["number"] = numbers.pop()
    for tile in tiles:
        tile["resource"] = TERRAIN_RESOURCE[tile["terrain"]]
    vertices, edges = _build_topology(tiles)
    port_kinds = list(PORT_TYPES)
    if layout != "beginner":
        random.shuffle(port_kinds)
    ports = _place_ports(vertices, edges, port_kinds)
    robber = next(tile["id"] for tile in tiles if tile["terrain"] == "desert")
    return {
        "hexes": {tile["id"]: tile for tile in tiles},
        "hex_order": [tile["id"] for tile in tiles],
        "vertices": vertices,
        "edges": edges,
        "ports": ports,
        "port_order": sorted(ports),
        "buildings": {},
        "roads": {},
        "robber": robber,
    }


def _rebuild_topology(board: Dict) -> None:
    """Recompute the static geometry of a saved board and keep its port types."""
    tiles = [board["hexes"][hex_id] for hex_id in board["hex_order"]]
    stored = sorted(board.get("ports", {}).values(), key=lambda port: port["id"])
    kinds = [
        "2:1:" + port["resource"] if port["kind"] == "2:1" else "3:1"
        for port in stored
    ] or None
    vertices, edges = _build_topology(tiles)
    board["vertices"] = vertices
    board["edges"] = edges
    board["ports"] = _place_ports(vertices, edges, kinds)
    board["port_order"] = sorted(board["ports"])


# --------------------------------------------------------------------------- #
# State
# --------------------------------------------------------------------------- #

def _empty_hand() -> Dict[str, int]:
    return {resource: 0 for resource in RESOURCES}


def _new_dev_deck() -> List[str]:
    deck = [kind for kind, count in DEV_DECK_COUNTS.items() for _ in range(count)]
    random.shuffle(deck)
    return deck


def _initial_state(config: Optional[Dict], players: List[Dict]) -> Dict:
    raw = dict(config or {})
    layout = raw.get("layout") if raw.get("layout") in ("random", "beginner") else "random"
    ordered = sorted(players, key=lambda player: (player.get("seat", 0), str(player.get("player_id", ""))))
    turn_order = [player["player_id"] for player in ordered]
    if not 3 <= len(turn_order) <= 4:
        raise ValueError("Catan needs 3 or 4 players")
    board = _new_board(layout)
    state: Dict = {
        "schema_version": 1,
        "game_id": "catan",
        "config": {"layout": layout},
        "turn_order": turn_order,
        "player_meta": {
            player["player_id"]: {
                "player_id": player["player_id"],
                "name": player.get("name") or player["player_id"],
                "seat": player.get("seat", index),
                "is_bot": bool(player.get("is_bot")),
            }
            for index, player in enumerate(ordered)
        },
        "players": {
            player_id: {
                "hand": _empty_hand(),
                "dev_cards": [],
                "knights_played": 0,
                "roads_left": PIECE_LIMITS["road"],
                "settlements_left": PIECE_LIMITS["settlement"],
                "cities_left": PIECE_LIMITS["city"],
                "dev_played_this_turn": False,
            }
            for player_id in turn_order
        },
        "board": board,
        "bank": {resource: BANK_SUPPLY for resource in RESOURCES},
        "dev_deck": _new_dev_deck(),
        "dev_next_id": 1,
        "phase": "setup_settlement",
        "turn_no": 0,
        "round_no": 0,
        "active_player_id": turn_order[0],
        "setup": {
            "order": turn_order + turn_order[::-1],
            "index": 0,
            "last_vertex": None,
        },
        "dice": None,
        "last_production": None,
        "pending_discards": {},
        "pending_steal": [],
        "pending_dev": None,
        "robber_return_phase": None,
        "trade": {"offer": None, "responses": {}, "next_id": 1},
        "road_lengths": {player_id: 0 for player_id in turn_order},
        "longest_road_holder": None,
        "largest_army_holder": None,
        "activity": [],
        "turn_summary": [],
        "round_summary": [],
        "last_round_summary": [],
        "review_ready": [],
        "end_ready": [],
        "game_over": False,
        "winner_ids": [],
        "final_scores": None,
        "revision": 0,
        "next_entry_id": 1,
    }
    return state


def _name(state: Dict, player_id: str) -> str:
    return state["player_meta"].get(player_id, {}).get("name", player_id)


def _record(state: Dict, events: List[Dict], kind: str, en: str, zh: str, **extra) -> Dict:
    entry = {
        "id": state.get("next_entry_id", 1),
        "turn": state.get("turn_no", 0),
        "round": state.get("round_no", 0),
        "kind": kind,
        "en": en,
        "zh": zh,
        **extra,
    }
    state["next_entry_id"] = entry["id"] + 1
    state["activity"].append(entry)
    state["activity"] = state["activity"][-80:]
    state["turn_summary"].append(entry)
    state["round_summary"].append(entry)
    events.append({"type": "catan:activity", "payload": entry})
    return entry


# --------------------------------------------------------------------------- #
# Resources, pieces and victory points
# --------------------------------------------------------------------------- #

def _hand_total(player: Dict) -> int:
    return sum(player["hand"].values())


def _can_afford(player: Dict, cost: Dict[str, int]) -> bool:
    return all(player["hand"].get(resource, 0) >= amount for resource, amount in cost.items())


def _pay(state: Dict, player_id: str, cost: Dict[str, int]) -> None:
    player = state["players"][player_id]
    for resource, amount in cost.items():
        player["hand"][resource] -= amount
        state["bank"][resource] += amount


def _gain(state: Dict, player_id: str, bundle: Dict[str, int]) -> Dict[str, int]:
    gained: Dict[str, int] = {}
    for resource, amount in bundle.items():
        amount = min(amount, state["bank"][resource])
        if amount > 0:
            state["players"][player_id]["hand"][resource] += amount
            state["bank"][resource] -= amount
            gained[resource] = amount
    return gained


def _normalize_bundle(raw: object) -> Optional[Dict[str, int]]:
    if not isinstance(raw, dict):
        return None
    bundle: Dict[str, int] = {}
    for resource, amount in raw.items():
        if resource not in RESOURCES or not isinstance(amount, int) or isinstance(amount, bool) or amount < 0:
            return None
        if amount:
            bundle[resource] = amount
    return bundle


def _building_counts(state: Dict, player_id: str) -> Tuple[int, int]:
    settlements = cities = 0
    for building in state["board"]["buildings"].values():
        if building["owner"] != player_id:
            continue
        if building["kind"] == "city":
            cities += 1
        else:
            settlements += 1
    return settlements, cities


def _vp_cards(state: Dict, player_id: str) -> int:
    return sum(1 for card in state["players"][player_id]["dev_cards"] if card["kind"] == "victory_point")


def compute_vp(state: Dict, player_id: str, include_hidden: bool = True) -> int:
    """Victory points. Hidden VP development cards are excluded when asked."""
    settlements, cities = _building_counts(state, player_id)
    total = settlements + 2 * cities
    if state.get("longest_road_holder") == player_id:
        total += 2
    if state.get("largest_army_holder") == player_id:
        total += 2
    if include_hidden:
        total += _vp_cards(state, player_id)
    return total


def _final_scores(state: Dict) -> Dict[str, Dict]:
    scores: Dict[str, Dict] = {}
    for player_id in state["turn_order"]:
        settlements, cities = _building_counts(state, player_id)
        longest = 2 if state.get("longest_road_holder") == player_id else 0
        army = 2 if state.get("largest_army_holder") == player_id else 0
        vp_cards = _vp_cards(state, player_id)
        scores[player_id] = {
            "settlements": settlements,
            "cities": cities,
            "vp_cards": vp_cards,
            "longest_road": longest,
            "largest_army": army,
            "road_length": state["road_lengths"].get(player_id, 0),
            "knights": state["players"][player_id]["knights_played"],
            "total": settlements + 2 * cities + vp_cards + longest + army,
        }
    return scores


def _port_rates(state: Dict, player_id: str) -> Dict[str, int]:
    rates = {resource: 4 for resource in RESOURCES}
    board = state["board"]
    for vertex_id, building in board["buildings"].items():
        if building["owner"] != player_id:
            continue
        port_id = board["vertices"][vertex_id].get("port")
        if not port_id:
            continue
        port = board["ports"][port_id]
        if port["kind"] == "3:1":
            for resource in RESOURCES:
                rates[resource] = min(rates[resource], 3)
        elif port["resource"] in rates:
            rates[port["resource"]] = min(rates[port["resource"]], 2)
    return rates


# --------------------------------------------------------------------------- #
# Placement legality
# --------------------------------------------------------------------------- #

def _distance_ok(board: Dict, vertex_id: str) -> bool:
    """The vertex is empty and none of its neighbours holds a building."""
    if vertex_id in board["buildings"]:
        return False
    return all(neighbor not in board["buildings"] for neighbor in board["vertices"][vertex_id]["adjacent"])


def _legal_setup_vertices(state: Dict) -> List[str]:
    board = state["board"]
    return [vertex_id for vertex_id in sorted(board["vertices"]) if _distance_ok(board, vertex_id)]


def _legal_setup_roads(state: Dict) -> List[str]:
    last = state["setup"]["last_vertex"]
    board = state["board"]
    if not last:
        return []
    return [
        edge_id for edge_id in sorted(board["vertices"][last]["edges"])
        if edge_id not in board["roads"]
    ]


def _legal_settlement_vertices(state: Dict, player_id: str) -> List[str]:
    board = state["board"]
    result = []
    for vertex_id in sorted(board["vertices"]):
        if not _distance_ok(board, vertex_id):
            continue
        if any(board["roads"].get(edge_id) == player_id for edge_id in board["vertices"][vertex_id]["edges"]):
            result.append(vertex_id)
    return result


def _road_connects(state: Dict, player_id: str, edge_id: str) -> bool:
    board = state["board"]
    edge = board["edges"][edge_id]
    for vertex_id in (edge["a"], edge["b"]):
        building = board["buildings"].get(vertex_id)
        if building and building["owner"] == player_id:
            return True
        if building:
            # An opponent's building blocks a road from continuing through it.
            continue
        if any(
            board["roads"].get(other) == player_id
            for other in board["vertices"][vertex_id]["edges"]
            if other != edge_id
        ):
            return True
    return False


def _legal_road_edges(state: Dict, player_id: str) -> List[str]:
    board = state["board"]
    return [
        edge_id for edge_id in sorted(board["edges"])
        if edge_id not in board["roads"] and _road_connects(state, player_id, edge_id)
    ]


def _legal_city_vertices(state: Dict, player_id: str) -> List[str]:
    return [
        vertex_id for vertex_id, building in sorted(state["board"]["buildings"].items())
        if building["owner"] == player_id and building["kind"] == "settlement"
    ]


def _longest_road(state: Dict, player_id: str) -> int:
    """Longest trail of the player's roads; opponent buildings break the trail."""
    board = state["board"]
    roads = {edge_id for edge_id, owner in board["roads"].items() if owner == player_id}
    if not roads:
        return 0
    best = 0

    def walk(vertex_id: str, used: set) -> None:
        nonlocal best
        best = max(best, len(used))
        building = board["buildings"].get(vertex_id)
        if building and building["owner"] != player_id:
            return
        for edge_id in board["vertices"][vertex_id]["edges"]:
            if edge_id not in roads or edge_id in used:
                continue
            edge = board["edges"][edge_id]
            used.add(edge_id)
            walk(edge["b"] if edge["a"] == vertex_id else edge["a"], used)
            used.remove(edge_id)

    starts = set()
    for edge_id in roads:
        starts.add(board["edges"][edge_id]["a"])
        starts.add(board["edges"][edge_id]["b"])
    for vertex_id in starts:
        walk(vertex_id, set())
    return best


def _update_longest_road(state: Dict, events: List[Dict]) -> None:
    lengths = {player_id: _longest_road(state, player_id) for player_id in state["turn_order"]}
    state["road_lengths"] = lengths
    holder = state.get("longest_road_holder")
    best = max(lengths.values(), default=0)
    if best < LONGEST_ROAD_MIN:
        new_holder = None
    else:
        leaders = [player_id for player_id, length in lengths.items() if length == best]
        new_holder = holder if holder in leaders else (leaders[0] if len(leaders) == 1 else None)
    if new_holder != holder:
        state["longest_road_holder"] = new_holder
        if new_holder:
            _record(
                state, events, "longest_road",
                f"{_name(state, new_holder)} takes Longest Road with {best} roads (+2 VP).",
                f"{_name(state, new_holder)} 以 {best} 段道路拿下最长道路（+2 分）。",
                player_id=new_holder, length=best,
            )
        else:
            _record(
                state, events, "longest_road_lost",
                "Longest Road is no longer held by anyone.",
                "最长道路现在无人持有。",
            )


def _update_largest_army(state: Dict, events: List[Dict]) -> None:
    holder = state.get("largest_army_holder")
    counts = {player_id: state["players"][player_id]["knights_played"] for player_id in state["turn_order"]}
    best = max(counts.values(), default=0)
    if best < LARGEST_ARMY_MIN:
        new_holder = None
    else:
        leaders = [player_id for player_id, count in counts.items() if count == best]
        new_holder = holder if holder in leaders else (leaders[0] if len(leaders) == 1 else None)
    if new_holder != holder:
        state["largest_army_holder"] = new_holder
        if new_holder:
            _record(
                state, events, "largest_army",
                f"{_name(state, new_holder)} takes Largest Army with {best} knights (+2 VP).",
                f"{_name(state, new_holder)} 以 {best} 名骑士拿下最大骑士团（+2 分）。",
                player_id=new_holder, knights=best,
            )


# --------------------------------------------------------------------------- #
# Dice, production and the robber
# --------------------------------------------------------------------------- #

def _turn_ring(state: Dict) -> List[str]:
    order = state["turn_order"]
    active = state["active_player_id"]
    start = order.index(active) if active in order else 0
    return order[start:] + order[:start]


def _produce(state: Dict, roll: int) -> Tuple[List[Dict], Dict[str, Dict[str, int]]]:
    board = state["board"]
    ring = _turn_ring(state)
    entries: List[Dict] = []
    for hex_id in board["hex_order"]:
        tile = board["hexes"][hex_id]
        if tile["number"] != roll or hex_id == board["robber"] or not tile["resource"]:
            continue
        gains: Dict[str, int] = {}
        for vertex_id in tile["vertices"]:
            building = board["buildings"].get(vertex_id)
            if not building:
                continue
            amount = 2 if building["kind"] == "city" else 1
            gains[building["owner"]] = gains.get(building["owner"], 0) + amount
        if gains:
            entries.append({"hex_id": hex_id, "resource": tile["resource"], "gains": gains})
    granted: Dict[str, Dict[str, int]] = {player_id: _empty_hand() for player_id in state["turn_order"]}
    for resource in RESOURCES:
        claimants: List[str] = []
        for entry in entries:
            if entry["resource"] != resource:
                continue
            for player_id in ring:
                claimants.extend([player_id] * entry["gains"].get(player_id, 0))
        for player_id in claimants[: state["bank"][resource]]:
            state["players"][player_id]["hand"][resource] += 1
            granted[player_id][resource] += 1
            state["bank"][resource] -= 1
    return entries, granted


def _robber_victims(state: Dict, player_id: str, hex_id: str) -> List[str]:
    board = state["board"]
    owners = {
        board["buildings"][vertex_id]["owner"]
        for vertex_id in board["hexes"][hex_id]["vertices"]
        if vertex_id in board["buildings"]
    }
    return [
        candidate for candidate in state["turn_order"]
        if candidate != player_id and candidate in owners and _hand_total(state["players"][candidate]) > 0
    ]


def _do_steal(state: Dict, thief: str, victim: str, events: List[Dict]) -> Optional[str]:
    hand = state["players"][victim]["hand"]
    pool = [resource for resource in RESOURCES for _ in range(hand[resource])]
    if not pool:
        return None
    resource = random.choice(pool)
    hand[resource] -= 1
    state["players"][thief]["hand"][resource] += 1
    _record(
        state, events, "steal",
        f"{_name(state, thief)} steals 1 resource from {_name(state, victim)}.",
        f"{_name(state, thief)} 从 {_name(state, victim)} 那里偷走了 1 张资源。",
        player_id=thief, target_player_id=victim,
    )
    return resource


def _finish_robber(state: Dict) -> None:
    state["pending_steal"] = []
    state["phase"] = state.pop("robber_return_phase", None) or "main"
    state["robber_return_phase"] = None


# --------------------------------------------------------------------------- #
# Turn flow
# --------------------------------------------------------------------------- #

def _clear_offer(state: Dict) -> None:
    state["trade"]["offer"] = None
    state["trade"]["responses"] = {}


def _start_turn(state: Dict, player_id: str) -> None:
    state["active_player_id"] = player_id
    state["turn_no"] += 1
    state["round_no"] = (state["turn_no"] - 1) // len(state["turn_order"]) + 1
    state["phase"] = "roll"
    state["dice"] = None
    state["pending_dev"] = None
    state["robber_return_phase"] = None
    state["review_ready"] = []
    state["players"][player_id]["dev_played_this_turn"] = False
    _clear_offer(state)


def _playable_card(state: Dict, player_id: str, kind: Optional[str] = None) -> Optional[Dict]:
    player = state["players"][player_id]
    if player["dev_played_this_turn"]:
        return None
    for card in player["dev_cards"]:
        if card["played"] or card["kind"] == "victory_point" or card["bought_turn"] >= state["turn_no"]:
            continue
        if kind is None or card["kind"] == kind:
            return card
    return None


def _check_win(state: Dict, events: List[Dict]) -> None:
    if state.get("game_over") or state["phase"] in (
        "setup_settlement", "setup_road", "final_review", "game_over",
    ):
        return
    active = state["active_player_id"]
    total = compute_vp(state, active)
    if total < WINNING_VP:
        return
    # Everyone reviews the score sheet first. The game is only marked over
    # once every player has confirmed, because the room stops running bots as
    # soon as game_over is true.
    state["phase"] = "final_review"
    state["winner_ids"] = [active]
    state["end_ready"] = []
    state["pending_dev"] = None
    state["pending_steal"] = []
    _clear_offer(state)
    state["final_scores"] = _final_scores(state)
    _record(
        state, events, "game_over",
        f"{_name(state, active)} reaches {total} victory points and wins!",
        f"{_name(state, active)} 达到 {total} 分，赢得胜利！",
        player_id=active, vp=total,
    )


def _legal_actions(state: Dict, player_id: str) -> List[str]:
    phase = state["phase"]
    if state.get("game_over"):
        if len(set(state.get("end_ready", []))) >= len(state["turn_order"]):
            return ["play_again"]
        return []
    if phase == "final_review":
        return [] if player_id in state.get("end_ready", []) else ["confirm_end"]
    active = state["active_player_id"]
    player = state["players"][player_id]
    actions: List[str] = []
    if phase == "setup_settlement":
        if player_id == active:
            actions.append("place_setup_settlement")
    elif phase == "setup_road":
        if player_id == active:
            actions.append("place_setup_road")
    elif phase == "roll":
        if player_id == active:
            actions.append("roll_dice")
            if _playable_card(state, player_id, "knight"):
                actions.append("play_dev_card")
    elif phase == "discard":
        if player_id in state["pending_discards"]:
            actions.append("discard")
    elif phase == "robber_move":
        if player_id == active:
            actions.append("move_robber")
    elif phase == "robber_steal":
        if player_id == active:
            actions.append("choose_steal_target")
    elif phase == "road_building":
        if player_id == active:
            actions.append("place_free_road")
            actions.append("skip_free_road")
    elif phase == "year_of_plenty":
        if player_id == active:
            actions.append("choose_year_of_plenty")
    elif phase == "monopoly":
        if player_id == active:
            actions.append("choose_monopoly")
    elif phase == "main":
        if player_id == active:
            if player["roads_left"] > 0 and _can_afford(player, BUILD_COSTS["road"]) and _legal_road_edges(state, player_id):
                actions.append("build_road")
            if player["settlements_left"] > 0 and _can_afford(player, BUILD_COSTS["settlement"]) and _legal_settlement_vertices(state, player_id):
                actions.append("build_settlement")
            if player["cities_left"] > 0 and _can_afford(player, BUILD_COSTS["city"]) and _legal_city_vertices(state, player_id):
                actions.append("build_city")
            if state["dev_deck"] and _can_afford(player, BUILD_COSTS["dev_card"]):
                actions.append("buy_dev_card")
            if _playable_card(state, player_id):
                actions.append("play_dev_card")
            rates = _port_rates(state, player_id)
            if any(
                player["hand"][resource] >= rates[resource]
                and any(other != resource and state["bank"][other] > 0 for other in RESOURCES)
                for resource in RESOURCES
            ):
                actions.append("bank_trade")
            offer = state["trade"]["offer"]
            if offer:
                actions.append("cancel_trade")
                if any(response == "accept" for response in state["trade"]["responses"].values()):
                    actions.append("confirm_trade")
            else:
                actions.append("propose_trade")
            actions.append("end_turn")
        else:
            offer = state["trade"]["offer"]
            if offer and offer["from"] != player_id and player_id not in state["trade"]["responses"]:
                actions.append("respond_trade")
    elif phase == "round_review":
        if player_id not in state["review_ready"]:
            actions.append("confirm_review")
    return actions


def _apply_action(state: Dict, player_id: str, action: Dict, events: List[Dict]) -> Optional[str]:
    action_type = action["type"]
    board = state["board"]
    phase = state["phase"]
    active = state["active_player_id"]
    player = state["players"][player_id]

    if action_type == "place_setup_settlement":
        if phase != "setup_settlement" or player_id != active:
            return "not your setup turn"
        vertex_id = action.get("vertex_id")
        if vertex_id not in _legal_setup_vertices(state):
            return "illegal settlement spot"
        board["buildings"][vertex_id] = {"owner": player_id, "kind": "settlement"}
        player["settlements_left"] -= 1
        state["setup"]["last_vertex"] = vertex_id
        gained: Dict[str, int] = {}
        if state["setup"]["index"] >= len(state["turn_order"]):
            bundle = {}
            for hex_id in board["vertices"][vertex_id]["hexes"]:
                resource = board["hexes"][hex_id]["resource"]
                if resource:
                    bundle[resource] = bundle.get(resource, 0) + 1
            gained = _gain(state, player_id, bundle)
        _record(
            state, events, "setup_settlement",
            f"{_name(state, player_id)} places a starting settlement.",
            f"{_name(state, player_id)} 放下了一座开局村庄。",
            player_id=player_id, vertex_id=vertex_id,
        )
        state["phase"] = "setup_road"
        return None

    if action_type == "place_setup_road":
        if phase != "setup_road" or player_id != active:
            return "not your setup turn"
        edge_id = action.get("edge_id")
        if edge_id not in _legal_setup_roads(state):
            return "the road must touch the settlement you just placed"
        board["roads"][edge_id] = player_id
        player["roads_left"] -= 1
        _record(
            state, events, "setup_road",
            f"{_name(state, player_id)} places a starting road.",
            f"{_name(state, player_id)} 修了一段开局道路。",
            player_id=player_id, edge_id=edge_id,
        )
        setup = state["setup"]
        setup["index"] += 1
        setup["last_vertex"] = None
        _update_longest_road(state, events)
        if setup["index"] >= len(setup["order"]):
            _start_turn(state, state["turn_order"][0])
        else:
            state["active_player_id"] = setup["order"][setup["index"]]
            state["phase"] = "setup_settlement"
        return None

    if action_type == "roll_dice":
        if phase != "roll" or player_id != active:
            return "not your turn to roll"
        first, second = random.randint(1, 6), random.randint(1, 6)
        total = first + second
        state["dice"] = {"values": [first, second], "total": total}
        state["last_production"] = None
        if total == 7:
            state["pending_discards"] = {
                candidate: _hand_total(other) // 2
                for candidate, other in state["players"].items()
                if _hand_total(other) > HAND_LIMIT
            }
            state["robber_return_phase"] = "main"
            state["phase"] = "discard" if state["pending_discards"] else "robber_move"
            _record(
                state, events, "dice",
                f"{_name(state, player_id)} rolls 7. The robber moves.",
                f"{_name(state, player_id)} 掷出了 7，强盗要移动了。",
                player_id=player_id, total=total,
            )
        else:
            entries, granted = _produce(state, total)
            state["last_production"] = {"roll": total, "entries": entries, "granted": granted}
            state["phase"] = "main"
            _record(
                state, events, "dice",
                f"{_name(state, player_id)} rolls {total}.",
                f"{_name(state, player_id)} 掷出了 {total}。",
                player_id=player_id, total=total, hex_ids=[entry["hex_id"] for entry in entries],
            )
        return None

    if action_type == "discard":
        if phase != "discard" or player_id not in state["pending_discards"]:
            return "nothing to discard"
        required = state["pending_discards"][player_id]
        bundle = _normalize_bundle(action.get("bundle"))
        if bundle is None or sum(bundle.values()) != required or not _can_afford(player, bundle):
            return f"discard exactly {required} cards"
        _pay(state, player_id, bundle)
        del state["pending_discards"][player_id]
        _record(
            state, events, "discard",
            f"{_name(state, player_id)} discards {required} cards.",
            f"{_name(state, player_id)} 弃掉了 {required} 张资源。",
            player_id=player_id, count=required,
        )
        if not state["pending_discards"]:
            state["phase"] = "robber_move"
        return None

    if action_type == "move_robber":
        if phase != "robber_move" or player_id != active:
            return "not your turn to move the robber"
        hex_id = action.get("hex_id")
        if hex_id not in board["hexes"] or hex_id == board["robber"]:
            return "choose a different hex"
        board["robber"] = hex_id
        tile = board["hexes"][hex_id]
        _record(
            state, events, "robber",
            f"{_name(state, player_id)} moves the robber to {tile['terrain']} {tile['number'] or ''}.".replace("  ", " "),
            f"{_name(state, player_id)} 把强盗移到了 {tile['terrain']} {tile['number'] or ''}。".replace("  ", " "),
            player_id=player_id, hex_id=hex_id,
        )
        victims = _robber_victims(state, player_id, hex_id)
        if len(victims) >= 2:
            state["pending_steal"] = victims
            state["phase"] = "robber_steal"
        else:
            if victims:
                _do_steal(state, player_id, victims[0], events)
            _finish_robber(state)
        return None

    if action_type == "choose_steal_target":
        if phase != "robber_steal" or player_id != active:
            return "not your turn to steal"
        target = action.get("target_player_id")
        if target not in state["pending_steal"]:
            return "invalid steal target"
        _do_steal(state, player_id, target, events)
        _finish_robber(state)
        return None

    if action_type == "build_road":
        if phase != "main" or player_id != active:
            return "not your turn"
        edge_id = action.get("edge_id")
        if player["roads_left"] <= 0 or edge_id not in _legal_road_edges(state, player_id):
            return "illegal road spot"
        if not _can_afford(player, BUILD_COSTS["road"]):
            return "not enough resources"
        _clear_offer(state)
        _pay(state, player_id, BUILD_COSTS["road"])
        board["roads"][edge_id] = player_id
        player["roads_left"] -= 1
        _record(
            state, events, "build_road",
            f"{_name(state, player_id)} builds a road.",
            f"{_name(state, player_id)} 修了一段道路。",
            player_id=player_id, edge_id=edge_id,
        )
        _update_longest_road(state, events)
        return None

    if action_type == "build_settlement":
        if phase != "main" or player_id != active:
            return "not your turn"
        vertex_id = action.get("vertex_id")
        if player["settlements_left"] <= 0 or vertex_id not in _legal_settlement_vertices(state, player_id):
            return "illegal settlement spot"
        if not _can_afford(player, BUILD_COSTS["settlement"]):
            return "not enough resources"
        _clear_offer(state)
        _pay(state, player_id, BUILD_COSTS["settlement"])
        board["buildings"][vertex_id] = {"owner": player_id, "kind": "settlement"}
        player["settlements_left"] -= 1
        _record(
            state, events, "build_settlement",
            f"{_name(state, player_id)} builds a settlement.",
            f"{_name(state, player_id)} 建了一座村庄。",
            player_id=player_id, vertex_id=vertex_id,
        )
        _update_longest_road(state, events)
        return None

    if action_type == "build_city":
        if phase != "main" or player_id != active:
            return "not your turn"
        vertex_id = action.get("vertex_id")
        if player["cities_left"] <= 0 or vertex_id not in _legal_city_vertices(state, player_id):
            return "illegal city upgrade"
        if not _can_afford(player, BUILD_COSTS["city"]):
            return "not enough resources"
        _clear_offer(state)
        _pay(state, player_id, BUILD_COSTS["city"])
        board["buildings"][vertex_id] = {"owner": player_id, "kind": "city"}
        player["settlements_left"] += 1
        player["cities_left"] -= 1
        _record(
            state, events, "build_city",
            f"{_name(state, player_id)} upgrades a settlement to a city.",
            f"{_name(state, player_id)} 把一座村庄升级成了城市。",
            player_id=player_id, vertex_id=vertex_id,
        )
        return None

    if action_type == "buy_dev_card":
        if phase != "main" or player_id != active:
            return "not your turn"
        if not state["dev_deck"] or not _can_afford(player, BUILD_COSTS["dev_card"]):
            return "cannot buy a development card"
        _clear_offer(state)
        _pay(state, player_id, BUILD_COSTS["dev_card"])
        kind = state["dev_deck"].pop()
        card = {"id": f"d{state['dev_next_id']}", "kind": kind, "bought_turn": state["turn_no"], "played": False}
        state["dev_next_id"] += 1
        player["dev_cards"].append(card)
        _record(
            state, events, "buy_dev_card",
            f"{_name(state, player_id)} buys a development card.",
            f"{_name(state, player_id)} 买了一张发展卡。",
            player_id=player_id,
        )
        return None

    if action_type == "play_dev_card":
        if phase not in ("main", "roll") or player_id != active:
            return "not your turn"
        kind = action.get("kind")
        if kind not in PLAYABLE_DEV_KINDS:
            return "unknown development card"
        card = _playable_card(state, player_id, kind)
        if not card:
            return "that development card cannot be played now"
        card["played"] = True
        player["dev_played_this_turn"] = True
        _clear_offer(state)
        if kind == "knight":
            player["knights_played"] += 1
            _record(
                state, events, "play_knight",
                f"{_name(state, player_id)} plays a Knight.",
                f"{_name(state, player_id)} 打出了一张骑士卡。",
                player_id=player_id,
            )
            _update_largest_army(state, events)
            state["robber_return_phase"] = phase
            state["phase"] = "robber_move"
        elif kind == "road_building":
            _record(
                state, events, "play_road_building",
                f"{_name(state, player_id)} plays Road Building.",
                f"{_name(state, player_id)} 打出了道路建设卡。",
                player_id=player_id,
            )
            if player["roads_left"] > 0 and _legal_road_edges(state, player_id):
                state["pending_dev"] = {"kind": kind, "left": min(2, player["roads_left"])}
                state["phase"] = "road_building"
            else:
                state["pending_dev"] = None
                state["phase"] = "main"
        elif kind == "year_of_plenty":
            _record(
                state, events, "play_year_of_plenty",
                f"{_name(state, player_id)} plays Year of Plenty.",
                f"{_name(state, player_id)} 打出了丰收之年卡。",
                player_id=player_id,
            )
            state["pending_dev"] = {"kind": kind, "left": 2}
            state["phase"] = "year_of_plenty"
        else:
            _record(
                state, events, "play_monopoly",
                f"{_name(state, player_id)} plays Monopoly.",
                f"{_name(state, player_id)} 打出了垄断卡。",
                player_id=player_id,
            )
            state["pending_dev"] = {"kind": kind}
            state["phase"] = "monopoly"
        return None

    if action_type == "place_free_road":
        if phase != "road_building" or player_id != active:
            return "not placing free roads"
        edge_id = action.get("edge_id")
        if player["roads_left"] <= 0 or edge_id not in _legal_road_edges(state, player_id):
            return "illegal road spot"
        board["roads"][edge_id] = player_id
        player["roads_left"] -= 1
        pending = state["pending_dev"]
        pending["left"] -= 1
        _record(
            state, events, "build_road",
            f"{_name(state, player_id)} builds a free road.",
            f"{_name(state, player_id)} 免费修了一段道路。",
            player_id=player_id, edge_id=edge_id,
        )
        _update_longest_road(state, events)
        if pending["left"] <= 0 or player["roads_left"] <= 0 or not _legal_road_edges(state, player_id):
            state["pending_dev"] = None
            state["phase"] = "main"
        return None

    if action_type == "skip_free_road":
        if phase != "road_building" or player_id != active:
            return "not placing free roads"
        state["pending_dev"] = None
        state["phase"] = "main"
        return None

    if action_type == "choose_year_of_plenty":
        if phase != "year_of_plenty" or player_id != active:
            return "not resolving Year of Plenty"
        picks = action.get("resources")
        if not isinstance(picks, list) or len(picks) != 2 or any(pick not in RESOURCES for pick in picks):
            return "pick exactly two resources"
        bundle: Dict[str, int] = {}
        for pick in picks:
            bundle[pick] = bundle.get(pick, 0) + 1
        if any(state["bank"][resource] < amount for resource, amount in bundle.items()):
            return "the bank does not have those resources"
        _gain(state, player_id, bundle)
        _record(
            state, events, "year_of_plenty",
            f"{_name(state, player_id)} takes 2 resources from the bank.",
            f"{_name(state, player_id)} 从银行拿走了 2 张资源。",
            player_id=player_id,
        )
        state["pending_dev"] = None
        state["phase"] = "main"
        return None

    if action_type == "choose_monopoly":
        if phase != "monopoly" or player_id != active:
            return "not resolving Monopoly"
        resource = action.get("resource")
        if resource not in RESOURCES:
            return "unknown resource"
        taken = 0
        for candidate in state["turn_order"]:
            if candidate == player_id:
                continue
            amount = state["players"][candidate]["hand"][resource]
            state["players"][candidate]["hand"][resource] = 0
            player["hand"][resource] += amount
            taken += amount
        _record(
            state, events, "monopoly",
            f"{_name(state, player_id)} names {resource} in Monopoly and collects {taken}.",
            f"{_name(state, player_id)} 在垄断卡中指定了 {resource}，共收走 {taken} 张。",
            player_id=player_id, resource=resource, count=taken,
        )
        state["pending_dev"] = None
        state["phase"] = "main"
        return None

    if action_type == "bank_trade":
        if phase != "main" or player_id != active:
            return "not your turn"
        give = action.get("give_resource")
        get = action.get("get_resource")
        if give not in RESOURCES or get not in RESOURCES or give == get:
            return "choose two different resources"
        rate = _port_rates(state, player_id)[give]
        if player["hand"][give] < rate:
            return f"you need {rate} {give} for this trade"
        if state["bank"][get] < 1:
            return "the bank has none of that resource left"
        _clear_offer(state)
        player["hand"][give] -= rate
        state["bank"][give] += rate
        player["hand"][get] += 1
        state["bank"][get] -= 1
        _record(
            state, events, "bank_trade",
            f"{_name(state, player_id)} trades {rate} {give} for 1 {get} with the bank.",
            f"{_name(state, player_id)} 用 {rate} 张 {give} 向银行换了 1 张 {get}。",
            player_id=player_id, give=give, get=get, rate=rate,
        )
        return None

    if action_type == "propose_trade":
        if phase != "main" or player_id != active:
            return "not your turn"
        give_bundle = _normalize_bundle(action.get("give_bundle"))
        want_bundle = _normalize_bundle(action.get("want_bundle"))
        if not give_bundle or not want_bundle:
            return "offer and request at least one resource"
        if set(give_bundle) & set(want_bundle):
            return "a resource cannot be both offered and requested"
        if not _can_afford(player, give_bundle):
            return "you do not have the resources you offered"
        state["trade"] = {
            "offer": {"id": state["trade"]["next_id"], "from": player_id, "give": give_bundle, "want": want_bundle},
            "responses": {},
            "next_id": state["trade"]["next_id"] + 1,
        }
        _record(
            state, events, "propose_trade",
            f"{_name(state, player_id)} offers a trade.",
            f"{_name(state, player_id)} 发出了一个交易提议。",
            player_id=player_id,
        )
        return None

    if action_type == "respond_trade":
        offer = state["trade"]["offer"]
        if not offer or offer["from"] == player_id or phase != "main":
            return "no trade to answer"
        response = action.get("response")
        if response not in ("accept", "decline"):
            return "unknown trade response"
        if response == "accept" and not _can_afford(player, offer["want"]):
            return "you do not have the requested resources"
        state["trade"]["responses"][player_id] = response
        _record(
            state, events, "respond_trade",
            f"{_name(state, player_id)} {'accepts' if response == 'accept' else 'declines'} the trade.",
            f"{_name(state, player_id)} {'接受' if response == 'accept' else '拒绝'}了交易。",
            player_id=player_id, response=response,
        )
        return None

    if action_type == "confirm_trade":
        offer = state["trade"]["offer"]
        if phase != "main" or player_id != active or not offer:
            return "no trade to confirm"
        target = action.get("target_player_id")
        if state["trade"]["responses"].get(target) != "accept":
            return "that player has not accepted"
        partner = state["players"].get(target)
        if partner is None:
            return "unknown trade partner"
        if not _can_afford(player, offer["give"]) or not _can_afford(partner, offer["want"]):
            return "one side no longer has the traded resources"
        for resource, amount in offer["give"].items():
            player["hand"][resource] -= amount
            partner["hand"][resource] += amount
        for resource, amount in offer["want"].items():
            partner["hand"][resource] -= amount
            player["hand"][resource] += amount
        _record(
            state, events, "confirm_trade",
            f"{_name(state, player_id)} trades with {_name(state, target)}.",
            f"{_name(state, player_id)} 和 {_name(state, target)} 完成了交易。",
            player_id=player_id, target_player_id=target,
        )
        _clear_offer(state)
        return None

    if action_type == "cancel_trade":
        if phase != "main" or player_id != active or not state["trade"]["offer"]:
            return "no trade to cancel"
        _clear_offer(state)
        _record(
            state, events, "cancel_trade",
            f"{_name(state, player_id)} withdraws the trade offer.",
            f"{_name(state, player_id)} 撤回了交易提议。",
            player_id=player_id,
        )
        return None

    if action_type == "end_turn":
        if phase != "main" or player_id != active:
            return "not your turn"
        _clear_offer(state)
        order = state["turn_order"]
        position = order.index(player_id)
        _record(
            state, events, "end_turn",
            f"{_name(state, player_id)} ends the turn.",
            f"{_name(state, player_id)} 结束了回合。",
            player_id=player_id,
        )
        if position == len(order) - 1:
            state["phase"] = "round_review"
            state["review_ready"] = []
            state["last_round_summary"] = state["round_summary"]
            state["round_summary"] = []
        else:
            _start_turn(state, order[position + 1])
        return None

    if action_type == "confirm_review":
        if phase != "round_review":
            return "nothing to confirm"
        if player_id not in state["review_ready"]:
            state["review_ready"].append(player_id)
        if set(state["review_ready"]) >= set(state["turn_order"]):
            _start_turn(state, state["turn_order"][0])
        return None

    if action_type == "confirm_end":
        if phase != "final_review" or state.get("game_over"):
            return "the game is not over"
        if player_id not in state["end_ready"]:
            state["end_ready"].append(player_id)
        if set(state["end_ready"]) >= set(state["turn_order"]):
            state["game_over"] = True
            state["phase"] = "game_over"
        return None

    if action_type == "play_again":
        if not state.get("game_over") or len(set(state.get("end_ready", []))) < len(state["turn_order"]):
            return "everyone must confirm the result first"
        fresh = _initial_state(state["config"], list(state["player_meta"].values()))
        state.clear()
        state.update(fresh)
        return None

    return "unknown action"


# --------------------------------------------------------------------------- #
# Public view
# --------------------------------------------------------------------------- #

def _viewer_targets(state: Dict, player_id: str) -> Dict[str, List[str]]:
    board = state["board"]
    phase = state["phase"]
    player = state["players"][player_id]
    targets: Dict[str, List[str]] = {
        "setup_settlement": [],
        "setup_road": [],
        "settlement": [],
        "road": [],
        "city": [],
        "free_road": [],
        "robber_hexes": [],
        "steal_targets": [],
    }
    if state.get("game_over") or player_id != state["active_player_id"]:
        return targets
    if phase == "setup_settlement":
        targets["setup_settlement"] = _legal_setup_vertices(state)
    elif phase == "setup_road":
        targets["setup_road"] = _legal_setup_roads(state)
    elif phase == "robber_move":
        targets["robber_hexes"] = [hex_id for hex_id in board["hex_order"] if hex_id != board["robber"]]
    elif phase == "robber_steal":
        targets["steal_targets"] = list(state["pending_steal"])
    elif phase == "road_building":
        if player["roads_left"] > 0:
            targets["free_road"] = _legal_road_edges(state, player_id)
    elif phase == "main":
        if player["settlements_left"] > 0:
            targets["settlement"] = _legal_settlement_vertices(state, player_id)
        if player["roads_left"] > 0:
            targets["road"] = _legal_road_edges(state, player_id)
        if player["cities_left"] > 0:
            targets["city"] = _legal_city_vertices(state, player_id)
    return targets


def _public_view(state: Dict, viewer_id: str) -> Dict:
    board = state["board"]
    own = state["players"].get(viewer_id)
    reveal_all = bool(state.get("game_over")) or state["phase"] == "final_review"
    players = []
    for index, player_id in enumerate(state["turn_order"]):
        player = state["players"][player_id]
        meta = state["player_meta"][player_id]
        settlements, cities = _building_counts(state, player_id)
        mine = player_id == viewer_id or reveal_all
        players.append({
            "player_id": player_id,
            "name": meta["name"],
            "seat": meta["seat"],
            "is_bot": meta["is_bot"],
            "color_index": index,
            "hand_count": _hand_total(player),
            "dev_card_count": len(player["dev_cards"]),
            "knights_played": player["knights_played"],
            "settlements": settlements,
            "cities": cities,
            "roads": sum(1 for owner in board["roads"].values() if owner == player_id),
            "roads_left": player["roads_left"],
            "settlements_left": player["settlements_left"],
            "cities_left": player["cities_left"],
            "road_length": state["road_lengths"].get(player_id, 0),
            "has_longest_road": state.get("longest_road_holder") == player_id,
            "has_largest_army": state.get("largest_army_holder") == player_id,
            "vp": compute_vp(state, player_id, include_hidden=mine),
            "public_vp": compute_vp(state, player_id, include_hidden=False),
            "vp_cards": _vp_cards(state, player_id) if mine else None,
            "reviewed": player_id in state.get("review_ready", []),
            "confirmed_end": player_id in state.get("end_ready", []),
        })
    buildings = board["buildings"]
    roads = board["roads"]
    view = {
        "game_id": "catan",
        "you": viewer_id,
        "revision": int(state.get("revision", 0)),
        "layout": state["config"]["layout"],
        "phase": state["phase"],
        "turn_no": state["turn_no"],
        "round_no": state["round_no"],
        "active_player_id": state["active_player_id"],
        "turn_order": list(state["turn_order"]),
        "players": players,
        "board": {
            "hexes": [
                {
                    "id": hex_id,
                    "x": board["hexes"][hex_id]["x"],
                    "y": board["hexes"][hex_id]["y"],
                    "terrain": board["hexes"][hex_id]["terrain"],
                    "resource": board["hexes"][hex_id]["resource"],
                    "number": board["hexes"][hex_id]["number"],
                    "vertices": list(board["hexes"][hex_id]["vertices"]),
                    "edges": list(board["hexes"][hex_id]["edges"]),
                    "robber": hex_id == board["robber"],
                }
                for hex_id in board["hex_order"]
            ],
            "vertices": [
                {
                    "id": vertex["id"],
                    "x": vertex["x"],
                    "y": vertex["y"],
                    "hexes": list(vertex["hexes"]),
                    "port": vertex.get("port"),
                    "building": buildings.get(vertex["id"]),
                }
                for vertex in board["vertices"].values()
            ],
            "edges": [
                {
                    "id": edge["id"],
                    "a": edge["a"],
                    "b": edge["b"],
                    "x": edge["x"],
                    "y": edge["y"],
                    "owner": roads.get(edge["id"]),
                }
                for edge in board["edges"].values()
            ],
            "ports": [board["ports"][port_id] for port_id in board["port_order"]],
            "robber": board["robber"],
        },
        "bank": dict(state["bank"]),
        "dev_deck_count": len(state["dev_deck"]),
        "dice": state["dice"],
        "last_production": state["last_production"],
        "pending_discards": dict(state["pending_discards"]),
        "pending_dev": state["pending_dev"] if state["active_player_id"] == viewer_id else None,
        "trade": state["trade"],
        "longest_road_holder": state.get("longest_road_holder"),
        "largest_army_holder": state.get("largest_army_holder"),
        "road_lengths": dict(state["road_lengths"]),
        "your_hand": dict(own["hand"]) if own else _empty_hand(),
        "your_dev_cards": [
            {
                "id": card["id"],
                "kind": card["kind"],
                "bought_turn": card["bought_turn"],
                "played": card["played"],
                "playable": not card["played"] and card["kind"] != "victory_point"
                and card["bought_turn"] < state["turn_no"]
                and not own["dev_played_this_turn"]
                and state["phase"] in ("main", "roll") and state["active_player_id"] == viewer_id,
            }
            for card in own["dev_cards"]
        ] if own else [],
        "your_rates": _port_rates(state, viewer_id) if own else {resource: 4 for resource in RESOURCES},
        "afford": {
            key: bool(own and _can_afford(own, BUILD_COSTS[key]))
            for key in ("road", "settlement", "city", "dev_card")
        },
        "targets": _viewer_targets(state, viewer_id) if own else {},
        "legal_actions": _legal_actions(state, viewer_id) if own else [],
        "activity": state["activity"][-40:],
        "turn_summary": state["turn_summary"],
        "round_summary": state["round_summary"],
        "last_round_summary": state["last_round_summary"],
        "review_ready": list(state["review_ready"]),
        "end_ready": list(state["end_ready"]),
        "setup": (
            {"index": state["setup"]["index"], "total": len(state["setup"]["order"]),
             "last_vertex": state["setup"]["last_vertex"]}
            if state.get("setup") else None
        ),
        "game_over": bool(state.get("game_over")),
        "winner_ids": list(state.get("winner_ids", [])),
        "final_scores": state.get("final_scores"),
        "winning_vp": WINNING_VP,
        "costs": BUILD_COSTS,
        "piece_limits": PIECE_LIMITS,
        "hand_limit": HAND_LIMIT,
    }
    return view


# --------------------------------------------------------------------------- #
# Bot
# --------------------------------------------------------------------------- #

def _pip_value(state: Dict, vertex_id: str) -> float:
    board = state["board"]
    total = 0.0
    for hex_id in board["vertices"][vertex_id]["hexes"]:
        number = board["hexes"][hex_id]["number"]
        if number:
            total += PIPS[str(number)]
    return total


def _bot_vertex_score(state: Dict, vertex_id: str) -> float:
    board = state["board"]
    score = _pip_value(state, vertex_id)
    produced = {board["hexes"][hex_id]["resource"] for hex_id in board["vertices"][vertex_id]["hexes"]}
    score += 0.6 * len({resource for resource in produced if resource})
    port_id = board["vertices"][vertex_id].get("port")
    if port_id:
        port = board["ports"][port_id]
        if port["kind"] == "3:1":
            score += 1.2
        elif port["resource"] in produced:
            score += 2.0
        else:
            score += 0.8
    return score


def _bot_goal(state: Dict, player_id: str) -> Optional[Tuple[str, Dict[str, int]]]:
    """The build the bot wants next: city, settlement, road, then a dev card."""
    player = state["players"][player_id]
    settlements, cities = _building_counts(state, player_id)
    can_expand = (
        player["settlements_left"] > 0
        and player["roads_left"] > 0
        and _bot_next_road(state, player_id) is not None
    )
    has_city_spot = player["cities_left"] > 0 and bool(_legal_city_vertices(state, player_id))
    has_settlement_spot = player["settlements_left"] > 0 and bool(_legal_settlement_vertices(state, player_id))
    # Early on, road access to a new spot beats saving for a city.
    expand_first = can_expand and settlements + cities < 3 and not has_settlement_spot
    if has_city_spot and not expand_first:
        return ("city", BUILD_COSTS["city"])
    if has_settlement_spot:
        return ("settlement", BUILD_COSTS["settlement"])
    if can_expand:
        return ("road", BUILD_COSTS["road"])
    if has_city_spot:
        return ("city", BUILD_COSTS["city"])
    if state["dev_deck"]:
        return ("dev_card", BUILD_COSTS["dev_card"])
    return None


def _missing(player: Dict, cost: Dict[str, int]) -> Dict[str, int]:
    return {
        resource: amount - player["hand"].get(resource, 0)
        for resource, amount in cost.items()
        if player["hand"].get(resource, 0) < amount
    }


def _bot_next_road(state: Dict, player_id: str) -> Optional[str]:
    """First free edge on the shortest path to a good empty intersection."""
    board = state["board"]
    targets = {vertex_id for vertex_id in board["vertices"] if _distance_ok(board, vertex_id)}
    if not targets:
        return None
    starts = {
        vertex_id for vertex_id, building in board["buildings"].items()
        if building["owner"] == player_id
    }
    for edge_id, owner in board["roads"].items():
        if owner == player_id:
            starts.add(board["edges"][edge_id]["a"])
            starts.add(board["edges"][edge_id]["b"])

    def search(min_score: float) -> Optional[str]:
        queue = deque((vertex_id, None) for vertex_id in starts)
        seen = set(starts)
        while queue:
            vertex_id, first_edge = queue.popleft()
            if first_edge and vertex_id in targets and _bot_vertex_score(state, vertex_id) >= min_score:
                return first_edge
            building = board["buildings"].get(vertex_id)
            if building and building["owner"] != player_id:
                continue
            for edge_id in board["vertices"][vertex_id]["edges"]:
                if edge_id in board["roads"]:
                    continue
                edge = board["edges"][edge_id]
                neighbor = edge["b"] if edge["a"] == vertex_id else edge["a"]
                if neighbor in seen:
                    continue
                seen.add(neighbor)
                queue.append((neighbor, first_edge or edge_id))
        return None

    return search(6.0) or search(0.0)


def _bot_robber_hex(state: Dict, player_id: str) -> str:
    board = state["board"]
    leader_vp = max(compute_vp(state, candidate, include_hidden=False) for candidate in state["turn_order"])
    best: Optional[Tuple[float, str]] = None
    for hex_id in board["hex_order"]:
        if hex_id == board["robber"]:
            continue
        tile = board["hexes"][hex_id]
        weight = PIPS[str(tile["number"])] if tile["number"] else 0.2
        score = 0.0
        for vertex_id in tile["vertices"]:
            building = board["buildings"].get(vertex_id)
            if not building:
                continue
            size = 2 if building["kind"] == "city" else 1
            if building["owner"] == player_id:
                score -= weight * size * 1.6
            else:
                score += weight * size
                if compute_vp(state, building["owner"], include_hidden=False) == leader_vp:
                    score += 1.5 * size
        if best is None or score > best[0]:
            best = (score, hex_id)
    return best[1] if best else board["hex_order"][0]


def _bot_trade_response(state: Dict, player_id: str) -> str:
    offer = state["trade"]["offer"]
    player = state["players"][player_id]
    if not _can_afford(player, offer["want"]):
        return "decline"
    if compute_vp(state, offer["from"], include_hidden=False) >= WINNING_VP - 2:
        return "decline"
    goal = _bot_goal(state, player_id)
    need = _missing(player, goal[1]) if goal else {}
    useful = sum(min(amount, need.get(resource, 0)) for resource, amount in offer["give"].items())
    surplus_only = all(
        player["hand"][resource] - amount >= need.get(resource, 0)
        for resource, amount in offer["want"].items()
    )
    return "accept" if useful >= 1 and surplus_only else "decline"


def _bot_discard(state: Dict, player_id: str) -> Dict[str, int]:
    player = state["players"][player_id]
    required = state["pending_discards"][player_id]
    goal = _bot_goal(state, player_id)
    keep = goal[1] if goal else {}
    spare = {resource: max(0, player["hand"][resource] - keep.get(resource, 0)) for resource in RESOURCES}
    bundle = {resource: 0 for resource in RESOURCES}
    for resource in sorted(RESOURCES, key=lambda item: (-spare[item], item)):
        take = min(required, spare[resource])
        bundle[resource] += take
        required -= take
    for resource in sorted(RESOURCES, key=lambda item: (-player["hand"][item] + bundle[item], item)):
        if required <= 0:
            break
        take = min(required, player["hand"][resource] - bundle[resource])
        bundle[resource] += take
        required -= take
    return bundle


def _bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
    legal = _legal_actions(state, bot_id)
    if not legal or "play_again" in legal:
        return None
    board = state["board"]
    player = state["players"][bot_id]
    phase = state["phase"]

    if "confirm_end" in legal:
        return {"type": "confirm_end", "delay_ms": 200}
    if "confirm_review" in legal:
        return {"type": "confirm_review", "delay_ms": 200}
    if "place_setup_settlement" in legal:
        choices = _legal_setup_vertices(state)
        best = max(choices, key=lambda vertex_id: (_bot_vertex_score(state, vertex_id), vertex_id))
        return {"type": "place_setup_settlement", "vertex_id": best, "delay_ms": 350}
    if "place_setup_road" in legal:
        last = state["setup"]["last_vertex"]
        choices = _legal_setup_roads(state)
        best = max(
            choices,
            key=lambda edge_id: _bot_vertex_score(
                state, board["edges"][edge_id]["b"] if board["edges"][edge_id]["a"] == last else board["edges"][edge_id]["a"]
            ),
        )
        return {"type": "place_setup_road", "edge_id": best, "delay_ms": 300}
    if "roll_dice" in legal:
        robber_hex = board["robber"]
        hurts = any(
            board["buildings"].get(vertex_id, {}).get("owner") == bot_id
            for vertex_id in board["hexes"][robber_hex]["vertices"]
        )
        if hurts and "play_dev_card" in legal and _playable_card(state, bot_id, "knight"):
            return {"type": "play_dev_card", "kind": "knight", "delay_ms": 300}
        return {"type": "roll_dice", "delay_ms": 350}
    if "discard" in legal:
        return {"type": "discard", "bundle": _bot_discard(state, bot_id), "delay_ms": 300}
    if "move_robber" in legal:
        return {"type": "move_robber", "hex_id": _bot_robber_hex(state, bot_id), "delay_ms": 350}
    if "choose_steal_target" in legal:
        targets = state["pending_steal"]
        best = max(targets, key=lambda pid: (compute_vp(state, pid, include_hidden=False), _hand_total(state["players"][pid])))
        return {"type": "choose_steal_target", "target_player_id": best, "delay_ms": 300}
    if "place_free_road" in legal:
        edge_id = _bot_next_road(state, bot_id) or _legal_road_edges(state, bot_id)[0]
        return {"type": "place_free_road", "edge_id": edge_id, "delay_ms": 250}
    if "skip_free_road" in legal:
        return {"type": "skip_free_road", "delay_ms": 150}
    if "choose_year_of_plenty" in legal:
        goal = _bot_goal(state, bot_id)
        available = [resource for resource in RESOURCES if state["bank"][resource] > 0]
        need = list(_missing(player, goal[1])) if goal else []
        picks = [resource for resource in need if state["bank"][resource] > 0]
        picks += [resource for resource in available if resource not in picks]
        return {"type": "choose_year_of_plenty", "resources": picks[:2], "delay_ms": 300}
    if "choose_monopoly" in legal:
        resource = max(RESOURCES, key=lambda item: (player["hand"][item], item))
        return {"type": "choose_monopoly", "resource": resource, "delay_ms": 300}
    if "respond_trade" in legal:
        return {"type": "respond_trade", "response": _bot_trade_response(state, bot_id), "delay_ms": 250}
    if "cancel_trade" in legal:
        return {"type": "cancel_trade", "delay_ms": 150}
    if phase != "main" or bot_id != state["active_player_id"]:
        return None

    goal = _bot_goal(state, bot_id)
    if goal:
        kind, cost = goal
        if _can_afford(player, cost):
            if kind == "city" and "build_city" in legal:
                best = max(_legal_city_vertices(state, bot_id), key=lambda vertex_id: (_pip_value(state, vertex_id), vertex_id))
                return {"type": "build_city", "vertex_id": best, "delay_ms": 300}
            if kind == "settlement" and "build_settlement" in legal:
                best = max(_legal_settlement_vertices(state, bot_id), key=lambda vertex_id: (_bot_vertex_score(state, vertex_id), vertex_id))
                return {"type": "build_settlement", "vertex_id": best, "delay_ms": 300}
            if kind == "road" and "build_road" in legal:
                edge_id = _bot_next_road(state, bot_id)
                if edge_id:
                    return {"type": "build_road", "edge_id": edge_id, "delay_ms": 250}
            if kind == "dev_card" and "buy_dev_card" in legal:
                return {"type": "buy_dev_card", "delay_ms": 300}
        missing = _missing(player, cost)
        rates = _port_rates(state, bot_id)
        if missing and "bank_trade" in legal:
            for needed in missing:
                if state["bank"][needed] <= 0:
                    continue
                for surplus in sorted(RESOURCES, key=lambda item: -player["hand"][item]):
                    if surplus != needed and player["hand"][surplus] - cost.get(surplus, 0) >= rates[surplus]:
                        return {
                            "type": "bank_trade", "give_resource": surplus, "get_resource": needed, "delay_ms": 250,
                        }
    if "play_dev_card" in legal:
        robber_hex = board["robber"]
        hurts = any(
            board["buildings"].get(vertex_id, {}).get("owner") == bot_id
            for vertex_id in board["hexes"][robber_hex]["vertices"]
        )
        army_race = player["knights_played"] >= 1 and state.get("largest_army_holder") not in (None, bot_id)
        if _playable_card(state, bot_id, "knight") and (hurts or player["knights_played"] >= 2 or army_race):
            return {"type": "play_dev_card", "kind": "knight", "delay_ms": 300}
        if _playable_card(state, bot_id, "road_building") and player["roads_left"] > 1 and _bot_next_road(state, bot_id):
            return {"type": "play_dev_card", "kind": "road_building", "delay_ms": 300}
        for kind in ("year_of_plenty", "monopoly"):
            if _playable_card(state, bot_id, kind):
                return {"type": "play_dev_card", "kind": kind, "delay_ms": 300}
    if "end_turn" in legal:
        return {"type": "end_turn", "delay_ms": 200}
    return None


# --------------------------------------------------------------------------- #
# Game module
# --------------------------------------------------------------------------- #

class CatanGame:
    game_id = "catan"
    SERVER_HOOKS = GameServerHooks(
        bot_action_visibility="type",
        notify_confirmed_end=True,
    )
    min_players = 3
    max_players = 4
    supported_player_counts = (3, 4)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        return _initial_state(config, players)

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state.get("players", {}):
            return []
        return _legal_actions(state, player_id)

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state.get("players", {}):
            return [], "unknown player"
        if not isinstance(action, dict) or action.get("type") not in ACTION_SCHEMA["properties"]["type"]["enum"]:
            return [], "invalid action"
        if action["type"] not in _legal_actions(state, player_id):
            return [], "action is not legal now"
        candidate = copy.deepcopy(state)
        events: List[Dict] = []
        try:
            error = _apply_action(candidate, player_id, action, events)
            if error:
                return [], error
            _check_win(candidate, events)
            candidate["revision"] = int(candidate.get("revision", 0)) + 1
        except (KeyError, TypeError, ValueError) as exc:
            return [], str(exc) or "invalid action"
        state.clear()
        state.update(candidate)
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        return _public_view(state, viewer_id)

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        if bot_id not in state.get("players", {}):
            return None
        return _bot_move(state, bot_id)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        if not isinstance(payload, dict) or payload.get("game_id") != "catan":
            raise ValueError("invalid Catan save payload")
        state = copy.deepcopy(payload)
        try:
            board = state["board"]
            _rebuild_topology(board)
            for vertex_id, building in board["buildings"].items():
                if vertex_id not in board["vertices"] or building["owner"] not in state["players"]:
                    raise ValueError("invalid building")
            for edge_id, owner in board["roads"].items():
                if edge_id not in board["edges"] or owner not in state["players"]:
                    raise ValueError("invalid road")
            if board["robber"] not in board["hexes"]:
                raise ValueError("invalid robber position")
            for player_id in state["turn_order"]:
                state["players"][player_id]
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"invalid Catan save payload: {exc}") from exc
        return state


__all__ = ["CatanGame", "compute_vp", "ACTION_SCHEMA", "CONFIG_SCHEMA"]
