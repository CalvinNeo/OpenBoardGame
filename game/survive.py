"""Survive: Escape from Atlantis! (逃离亚特兰蒂斯) — the island sinks while you escape.

Implemented from the 30th Anniversary rulebook:

Setup
- 40 terrain tiles (16 beach, 16 forest, 8 mountain) form the island with five
  inner lagoons that hold the five sea serpents.
- Starting with the first player, everyone takes turns placing one explorer on
  a tile that holds no explorer, until all ten explorers are placed. Then
  everyone places two boats on sea spaces next to a tile (no boat, no serpent).

Turn
1. Optionally play one "start of turn" tile from your hand.
2. Spend 3 movement points on explorers and boats in any mix.
3. Remove one tile (beach before forest before mountain). Its explorer(s)
   become swimmers and the effect on the back is resolved.
4. Roll the creature die and move one creature of that type.

End
- The volcano tile ends the game at once and destroys every explorer that has
  not reached a safe island. Survivors are revealed and summed; highest wins.

Documented rule choices live in designs/task257.md (tile-effect mix, die faces,
defensive tiles, early end when no explorer is left on the board).
"""

import copy
import random
import secrets
from collections import Counter, deque
from typing import Any, Dict, List, Optional, Tuple

from game.server_hooks import GameServerHooks

# --------------------------------------------------------------------------- #
# Constants
# --------------------------------------------------------------------------- #

SEA = "sea"
BEACH = "beach"
FOREST = "forest"
MOUNTAIN = "mountain"
SAFE = "safe"
TILE_TERRAINS = (BEACH, FOREST, MOUNTAIN)
TERRAIN_LEVEL = {BEACH: 0, FOREST: 1, MOUNTAIN: 2}

SERPENT = "serpent"
SHARK = "shark"
WHALE = "whale"
MONSTER_TYPES = (SERPENT, SHARK, WHALE)
# The rulebook does not print the die faces. Two of each creature is the mix
# used here (see designs/task257.md).
DIE_FACES = (SERPENT, SHARK, WHALE, SERPENT, SHARK, WHALE)
MONSTER_SPEED = {SERPENT: 1, SHARK: 2, WHALE: 3}
MONSTER_LABEL = {SERPENT: "sea serpent", SHARK: "shark", WHALE: "whale"}
SERPENT_COUNT = 5
SHARK_SUPPLY = 6
WHALE_SUPPLY = 5
GREY_BOATS = 4

BOAT_CAPACITY = 3
BOATS_PER_PLAYER = 2
MOVES_PER_TURN = 3
# Explorers are placed highest value first, so the value being placed is known.
EXPLORER_VALUES = (6, 5, 4, 3, 3, 2, 2, 1, 1, 1)

ROW_COUNT = 11
ISLAND_SPANS = {2: (4, 7), 3: (3, 8), 4: (3, 10), 5: (2, 10), 6: (3, 10), 7: (3, 8), 8: (5, 8)}
LAGOON_COORDS = frozenset({(4, 4), (4, 8), (5, 6), (6, 4), (6, 8)})
SAFE_COORDS = frozenset({(0, 0), (0, 12), (10, 0), (10, 12)})

# Tile-back effects. "immediate" resolves as soon as the tile is removed,
# "start" goes to the hand and is playable at the start of your own turn,
# "defense" goes to the hand and answers another player's creature move.
EFFECT_INFO: Dict[str, Dict[str, str]] = {
    "shark": {"kind": "immediate", "emoji": "🦈", "en": "Shark", "zh": "鲨鱼"},
    "whale": {"kind": "immediate", "emoji": "🐋", "en": "Whale", "zh": "鲸鱼"},
    "boat": {"kind": "immediate", "emoji": "⛵", "en": "Boat", "zh": "船"},
    "vortex": {"kind": "immediate", "emoji": "🌀", "en": "Whirlpool", "zh": "漩涡"},
    "volcano": {"kind": "immediate", "emoji": "🌋", "en": "Volcano", "zh": "火山"},
    "dolphin": {"kind": "start", "emoji": "🐬", "en": "Dolphin", "zh": "海豚"},
    "wind": {"kind": "start", "emoji": "🌬️", "en": "Favorable wind", "zh": "顺风"},
    "move_serpent": {"kind": "start", "emoji": "🐉", "en": "Move sea serpent", "zh": "移动海怪"},
    "move_shark": {"kind": "start", "emoji": "🦈", "en": "Move shark", "zh": "移动鲨鱼"},
    "move_whale": {"kind": "start", "emoji": "🐋", "en": "Move whale", "zh": "移动鲸鱼"},
    "shark_defense": {"kind": "defense", "emoji": "🛡️", "en": "Shark defense", "zh": "防鲨鱼"},
    "whale_defense": {"kind": "defense", "emoji": "🛡️", "en": "Whale defense", "zh": "防鲸鱼"},
}

EFFECT_DECK: Tuple[str, ...] = (
    ("shark",) * 6
    + ("whale",) * 5
    + ("boat",) * GREY_BOATS
    + ("vortex",) * 3
    + ("volcano",)
    + ("dolphin",) * 3
    + ("wind",) * 3
    + ("move_serpent",) * 3
    + ("move_shark",) * 3
    + ("move_whale",) * 3
    + ("shark_defense",) * 3
    + ("whale_defense",) * 3
)

MOVE_KINDS = ("walk", "board", "transfer", "swim", "save", "sail")

ACTION_TYPES = (
    "place_explorer",
    "place_boat",
    "auto_setup",
    "play_tile",
    "skip_tile",
    "move_explorer",
    "move_boat",
    "end_move",
    "remove_tile",
    "move_monster",
    "board_select",
    "defend",
    "confirm_end",
    "play_again",
)

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "cell": {"type": "integer", "minimum": 0},
        "to": {"type": "integer", "minimum": 0},
        "kind": {"enum": list(MOVE_KINDS)},
        "explorer_id": {"type": "string"},
        "boat_id": {"type": "string"},
        "monster_id": {"type": "string"},
        "tile": {"type": "string"},
        "explorer_ids": {"type": "array", "items": {"type": "string"}},
        "use": {"type": "boolean"},
    },
    "required": ["type"],
    "additionalProperties": False,
}

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "memory_aid": {"type": "boolean", "default": True},
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        },
    },
    "additionalProperties": False,
}


# --------------------------------------------------------------------------- #
# Board geometry (pointy-top hexes, odd-r offset)
# --------------------------------------------------------------------------- #

def _offset_deltas(row: int) -> Tuple[Tuple[int, int], ...]:
    if row % 2 == 0:
        return ((0, -1), (0, 1), (-1, -1), (-1, 0), (1, -1), (1, 0))
    return ((0, -1), (0, 1), (-1, 0), (-1, 1), (1, 0), (1, 1))


def _build_board() -> Tuple[
    List[Dict[str, Any]], Dict[int, List[int]], List[int], List[int], List[int], List[int]
]:
    cells: List[Dict[str, Any]] = []
    index: Dict[Tuple[int, int], int] = {}
    for row in range(ROW_COUNT):
        width = 13 if row % 2 == 0 else 12
        for col in range(width):
            index[(row, col)] = len(cells)
            cells.append({"id": len(cells), "row": row, "col": col, "terrain": SEA, "lagoon": False})
    neighbors: Dict[int, List[int]] = {cell["id"]: [] for cell in cells}
    for (row, col), cid in index.items():
        for dr, dc in _offset_deltas(row):
            other = index.get((row + dr, col + dc))
            if other is not None:
                neighbors[cid].append(other)

    island = set()
    for row, (lo, hi) in ISLAND_SPANS.items():
        for col in range(lo, hi + 1):
            if (row, col) not in LAGOON_COORDS:
                island.add(index[(row, col)])
    lagoon = {index[coord] for coord in LAGOON_COORDS}
    safe = {index[coord] for coord in SAFE_COORDS}
    for cid in lagoon:
        cells[cid]["lagoon"] = True
    for cid in safe:
        cells[cid]["terrain"] = SAFE

    outer_sea = [
        cell["id"] for cell in cells
        if cell["id"] not in island and cell["id"] not in safe and cell["id"] not in lagoon
    ]

    def sea_neighbors(cid: int) -> int:
        return sum(1 for n in neighbors[cid] if n in outer_sea)

    # Ring 1 touches the open sea, ring 2 sits behind it, ring 3 is the core.
    ring: Dict[int, int] = {}
    queue = deque()
    for cid in outer_sea:
        for n in neighbors[cid]:
            if n in island and n not in ring:
                ring[n] = 1
                queue.append(n)
    while queue:
        cur = queue.popleft()
        for n in neighbors[cur]:
            if n in island and n not in ring:
                ring[n] = ring[cur] + 1
                queue.append(n)

    core = sorted(cid for cid in island if ring.get(cid) == 3)
    middle = sorted(cid for cid in island if ring.get(cid) == 2)
    coast = sorted(cid for cid in island if ring.get(cid) == 1)
    center_row = sum(cells[cid]["row"] for cid in core) / len(core)
    center_col = sum(cells[cid]["col"] for cid in core) / len(core)

    def center_distance(cid: int) -> float:
        return abs(cells[cid]["row"] - center_row) + abs(cells[cid]["col"] - center_col)

    # 7 core tiles plus the most enclosed middle tile are mountains; the 6
    # least sea-facing coast tiles join the middle ring as forest; the remaining
    # 16 coast tiles are beach.
    mountains = list(core)
    if middle:
        deepest = max(middle, key=lambda cid: (sum(1 for n in neighbors[cid] if ring.get(n) == 3), -cid))
        mountains.append(deepest)
    forest_middle = [cid for cid in middle if cid not in mountains]
    coast.sort(key=lambda cid: (-sea_neighbors(cid), -center_distance(cid), cid))
    beach = coast[:16]
    forest = coast[16:] + forest_middle
    if len(beach) != 16 or len(forest) != 16 or len(mountains) != 8:
        raise RuntimeError("survive board must hold 16 beach, 16 forest and 8 mountain tiles")
    for cid in beach:
        cells[cid]["terrain"] = BEACH
    for cid in forest:
        cells[cid]["terrain"] = FOREST
    for cid in mountains:
        cells[cid]["terrain"] = MOUNTAIN

    landing = sorted({n for cid in safe for n in neighbors[cid]})
    tiles = sorted(island)
    return cells, neighbors, tiles, sorted(lagoon), sorted(safe), landing


CELLS, NEIGHBORS, TILE_CELLS, LAGOON_CELLS, SAFE_CELLS, LANDING_CELLS = _build_board()
CELL_BY_COORD: Dict[Tuple[int, int], int] = {(cell["row"], cell["col"]): cell["id"] for cell in CELLS}


def _cube(row: int, col: int) -> Tuple[int, int, int]:
    x = col - (row - (row & 1)) // 2
    return x, -x - row, row


def _hex_distance(a: int, b: int) -> int:
    ax, ay, az = _cube(CELLS[a]["row"], CELLS[a]["col"])
    bx, by, bz = _cube(CELLS[b]["row"], CELLS[b]["col"])
    return max(abs(ax - bx), abs(ay - by), abs(az - bz))


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #

def _config(config: Optional[Dict]) -> Dict[str, Any]:
    config = {} if config is None else config
    if not isinstance(config, dict) or set(config) - {"memory_aid", "seed"}:
        raise ValueError("invalid Survive configuration")
    memory_aid = config.get("memory_aid", True)
    if type(memory_aid) is not bool:
        raise ValueError("memory_aid must be a boolean")
    result: Dict[str, Any] = {"memory_aid": memory_aid}
    if "seed" in config:
        seed = config["seed"]
        if type(seed) is not int and not (isinstance(seed, str) and 1 <= len(seed) <= 80):
            raise ValueError("invalid seed")
        result["seed"] = seed
    return result


def _rng(state: Dict) -> random.Random:
    state["rng_counter"] = int(state.get("rng_counter", 0)) + 1
    return random.Random("{}:{}".format(state["base_seed"], state["rng_counter"]))


def _log(state: Dict, entry_kind: str, text: str, **data: Any) -> None:
    entry: Dict[str, Any] = {"kind": entry_kind, "text": text, "turn": state.get("turn_number", 0)}
    entry.update(data)
    state["log"].append(entry)
    if len(state["log"]) > 200:
        state["log"] = state["log"][-200:]


def _emit(events: List[Dict], kind: str, payload: Dict) -> None:
    events.append({"type": "survive:" + kind, "payload": dict(payload)})


def _name(state: Dict, pid: str) -> str:
    return state["player_meta"].get(pid, {}).get("name", pid)


def _human_ids(state: Dict) -> List[str]:
    return [pid for pid in state["turn_order"] if not state["player_meta"][pid].get("is_bot")]


def _terrain(state: Dict, cell: int) -> str:
    return state["terrain"][str(cell)]


def _is_sea(state: Dict, cell: int) -> bool:
    return state["terrain"][str(cell)] == SEA


def _is_tile(state: Dict, cell: int) -> bool:
    return state["terrain"][str(cell)] in TILE_TERRAINS


def _boat_at(state: Dict, cell: int) -> Optional[Dict]:
    for boat in state["boats"].values():
        if boat["cell"] == cell:
            return boat
    return None


def _monsters_at(state: Dict, cell: int) -> List[Dict]:
    return [m for m in state["monsters"].values() if m["cell"] == cell]


def _has_monster(state: Dict, cell: int, kinds: Tuple[str, ...]) -> bool:
    return any(m["type"] in kinds for m in state["monsters"].values() if m["cell"] == cell)


def _swimmers_at(state: Dict, cell: int) -> List[Dict]:
    return [e for e in state["explorers"].values() if e["location"] == "sea" and e["cell"] == cell]


def _land_explorers_at(state: Dict, cell: int) -> List[Dict]:
    return [e for e in state["explorers"].values() if e["location"] == "land" and e["cell"] == cell]


def _explorer_cell(state: Dict, explorer: Dict) -> Optional[int]:
    if explorer["location"] in ("land", "sea"):
        return explorer["cell"]
    if explorer["location"] == "boat":
        boat = state["boats"].get(explorer.get("boat"))
        return boat["cell"] if boat else None
    return None


def _board_explorers(state: Dict) -> List[Dict]:
    return [e for e in state["explorers"].values() if e["location"] in ("land", "sea", "boat")]


def _boat_controllers(state: Dict, boat: Dict) -> Optional[List[str]]:
    """Players who may move a boat. ``None`` means anyone may move it."""
    if not boat["explorers"]:
        return None
    counts = Counter(state["explorers"][eid]["owner"] for eid in boat["explorers"] if eid in state["explorers"])
    if not counts:
        return None
    top = max(counts.values())
    return [pid for pid, count in counts.items() if count == top]


def _can_control_boat(state: Dict, pid: str, boat: Dict) -> bool:
    controllers = _boat_controllers(state, boat)
    return controllers is None or pid in controllers


def _dangerous(state: Dict, cell: int) -> bool:
    """True when a swimmer entering ``cell`` would be eaten at once."""
    return _has_monster(state, cell, (SERPENT, SHARK))


# --------------------------------------------------------------------------- #
# Explorer bookkeeping
# --------------------------------------------------------------------------- #

def _detach_from_boat(state: Dict, explorer: Dict) -> None:
    boat = state["boats"].get(explorer.get("boat")) if explorer.get("boat") else None
    if boat and explorer["id"] in boat["explorers"]:
        boat["explorers"].remove(explorer["id"])
    explorer["boat"] = None


def _lose_explorer(state: Dict, explorer: Dict) -> None:
    _detach_from_boat(state, explorer)
    explorer["location"] = "lost"
    explorer["cell"] = None
    state["players"][explorer["owner"]]["lost"].append(explorer["id"])


def _save_explorer(state: Dict, explorer: Dict) -> None:
    _detach_from_boat(state, explorer)
    explorer["location"] = "safe"
    explorer["cell"] = None
    state["players"][explorer["owner"]]["saved"].append(explorer["id"])


def _kill_swimmers(state: Dict, cell: int) -> List[str]:
    victims = [e["id"] for e in _swimmers_at(state, cell)]
    for explorer in _swimmers_at(state, cell):
        _lose_explorer(state, explorer)
    return victims


def _swimmer_danger(state: Dict, cell: int) -> List[str]:
    if _dangerous(state, cell):
        return _kill_swimmers(state, cell)
    return []


def _remove_boat(state: Dict, boat: Dict, passengers_survive: bool) -> List[str]:
    """Remove a boat; return the explorer ids that were aboard."""
    state["boats"].pop(boat["id"], None)
    aboard = list(boat["explorers"])
    for eid in aboard:
        explorer = state["explorers"][eid]
        explorer["boat"] = None
        if passengers_survive:
            explorer["location"] = "sea"
            explorer["cell"] = boat["cell"]
        else:
            explorer["location"] = "lost"
            explorer["cell"] = None
            state["players"][explorer["owner"]]["lost"].append(eid)
    boat["explorers"] = []
    return aboard


def _sink_loaded_boat(state: Dict, boat: Dict) -> Tuple[List[str], List[str]]:
    """Sink a loaded boat; passengers become swimmers and may be eaten."""
    cell = boat["cell"]
    aboard = _remove_boat(state, boat, passengers_survive=True)
    eaten = _swimmer_danger(state, cell)
    return aboard, eaten


# --------------------------------------------------------------------------- #
# Legal moves
# --------------------------------------------------------------------------- #

def _explorer_targets(state: Dict, explorer: Dict) -> List[Dict[str, Any]]:
    if state["moves_left"] <= 0:
        return []
    eid = explorer["id"]
    swum = eid in state["swum"]
    out: List[Dict[str, Any]] = []
    location = explorer["location"]
    if location == "land":
        for n in NEIGHBORS[explorer["cell"]]:
            if _is_tile(state, n):
                out.append({"to": n, "kind": "walk"})
            elif _is_sea(state, n):
                boat = _boat_at(state, n)
                if boat is not None and len(boat["explorers"]) < BOAT_CAPACITY:
                    out.append({"to": n, "kind": "board"})
                elif not swum:
                    out.append({"to": n, "kind": "swim"})
    elif location == "boat":
        boat = state["boats"].get(explorer.get("boat"))
        if boat is None:
            return []
        for n in NEIGHBORS[boat["cell"]]:
            terrain = _terrain(state, n)
            if terrain == SAFE:
                out.append({"to": n, "kind": "save"})
            elif terrain == SEA:
                other = _boat_at(state, n)
                if other is not None and len(other["explorers"]) < BOAT_CAPACITY:
                    out.append({"to": n, "kind": "transfer"})
                elif not swum:
                    out.append({"to": n, "kind": "swim"})
    elif location == "sea":
        cell = explorer["cell"]
        boat = _boat_at(state, cell)
        if boat is not None and len(boat["explorers"]) < BOAT_CAPACITY:
            out.append({"to": cell, "kind": "board"})
        if not swum:
            for n in NEIGHBORS[cell]:
                terrain = _terrain(state, n)
                if terrain == SAFE:
                    out.append({"to": n, "kind": "save"})
                elif terrain == SEA:
                    out.append({"to": n, "kind": "swim"})
    return out


def _boat_targets(state: Dict, boat: Dict) -> List[Dict[str, Any]]:
    if state["moves_left"] <= 0:
        return []
    out = []
    for n in NEIGHBORS[boat["cell"]]:
        if _is_sea(state, n) and _boat_at(state, n) is None:
            out.append({"to": n, "kind": "sail"})
    return out


def _player_move_options(state: Dict, pid: str) -> Tuple[Dict[str, List[Dict]], Dict[str, List[Dict]]]:
    explorers: Dict[str, List[Dict]] = {}
    boats: Dict[str, List[Dict]] = {}
    if state["moves_left"] <= 0:
        return explorers, boats
    for eid, explorer in state["explorers"].items():
        if explorer["owner"] != pid:
            continue
        targets = _explorer_targets(state, explorer)
        if targets:
            explorers[eid] = targets
    for bid, boat in state["boats"].items():
        if not _can_control_boat(state, pid, boat):
            continue
        targets = _boat_targets(state, boat)
        if targets:
            boats[bid] = targets
    return explorers, boats


def _removable_tiles(state: Dict) -> List[int]:
    tiles = state["tiles"]
    if not tiles:
        return []

    def sea_adjacent(cell: int) -> bool:
        return any(_is_sea(state, n) for n in NEIGHBORS[cell])

    by_level: Dict[int, List[int]] = {0: [], 1: [], 2: []}
    for key, tile in tiles.items():
        by_level[TERRAIN_LEVEL[tile["terrain"]]].append(int(key))
    for level in (0, 1, 2):
        cells = sorted(cid for cid in by_level[level] if sea_adjacent(cid))
        if cells:
            extra: List[int] = []
            for lower in range(level):
                if by_level[lower] and not any(sea_adjacent(cid) for cid in by_level[lower]):
                    extra.extend(by_level[lower])
            return sorted(set(cells) | set(extra))
    return sorted(int(key) for key in tiles)


def _monster_move_targets(state: Dict, monster: Dict) -> List[int]:
    """Sea spaces a creature can reach with the die roll (serpent 1, shark 2, whale 3)."""
    speed = MONSTER_SPEED[monster["type"]]
    kind = monster["type"]

    def prey(cell: int) -> bool:
        if kind == SHARK:
            return bool(_swimmers_at(state, cell))
        boat = _boat_at(state, cell)
        loaded = bool(boat and boat["explorers"])
        if kind == WHALE:
            return loaded
        return loaded or bool(_swimmers_at(state, cell))

    seen = {monster["cell"]}
    frontier = [monster["cell"]]
    targets: List[int] = []
    for _ in range(speed):
        nxt: List[int] = []
        for cid in frontier:
            for n in NEIGHBORS[cid]:
                if n in seen or not _is_sea(state, n):
                    continue
                seen.add(n)
                targets.append(n)
                if not prey(n):
                    nxt.append(n)
        frontier = nxt
    return targets


def _dolphin_targets(state: Dict, explorer: Dict) -> List[int]:
    if explorer["location"] != "sea":
        return []
    seen = {explorer["cell"]}
    frontier = [explorer["cell"]]
    targets: List[int] = []
    for _ in range(3):
        nxt: List[int] = []
        for cid in frontier:
            for n in NEIGHBORS[cid]:
                if n in seen:
                    continue
                terrain = _terrain(state, n)
                if terrain == SAFE:
                    seen.add(n)
                    targets.append(n)
                elif terrain == SEA and not _dangerous(state, n):
                    seen.add(n)
                    targets.append(n)
                    nxt.append(n)
        frontier = nxt
    return targets


def _wind_targets(state: Dict, boat: Dict) -> List[int]:
    loaded = bool(boat["explorers"])
    seen = {boat["cell"]}
    frontier = [boat["cell"]]
    targets: List[int] = []
    for _ in range(3):
        nxt: List[int] = []
        for cid in frontier:
            for n in NEIGHBORS[cid]:
                if n in seen or not _is_sea(state, n) or _boat_at(state, n) is not None:
                    continue
                if loaded and _has_monster(state, n, (SERPENT, WHALE)):
                    continue
                seen.add(n)
                targets.append(n)
                nxt.append(n)
        frontier = nxt
    return targets


def _monster_teleport_targets(state: Dict, monster: Dict) -> List[int]:
    return [cid for cid in range(len(CELLS)) if _is_sea(state, cid) and cid != monster["cell"]]


# --------------------------------------------------------------------------- #
# Setup phase
# --------------------------------------------------------------------------- #

def _setup_explorer_cells(state: Dict) -> List[int]:
    occupied = {e["cell"] for e in state["explorers"].values() if e["location"] == "land"}
    return [cid for cid in TILE_CELLS if str(cid) in state["tiles"] and cid not in occupied]


def _setup_boat_cells(state: Dict) -> List[int]:
    out = []
    for cid in range(len(CELLS)):
        if not _is_sea(state, cid) or _boat_at(state, cid) is not None:
            continue
        if _has_monster(state, cid, (SERPENT,)):
            continue
        if any(_is_tile(state, n) for n in NEIGHBORS[cid]):
            out.append(cid)
    return out


def _place_explorer(state: Dict, pid: str, cell: int) -> Dict:
    player = state["players"][pid]
    index = player["placed_explorers"]
    eid = "{}#{}".format(pid, index)
    explorer = {
        "id": eid,
        "owner": pid,
        "value": EXPLORER_VALUES[index],
        "location": "land",
        "cell": cell,
        "boat": None,
    }
    state["explorers"][eid] = explorer
    player["placed_explorers"] = index + 1
    return explorer


def _place_boat(state: Dict, pid: Optional[str], cell: int) -> Dict:
    state["boat_seq"] = int(state.get("boat_seq", 0)) + 1
    bid = "boat-{}".format(state["boat_seq"])
    boat = {"id": bid, "owner": pid, "cell": cell, "explorers": []}
    state["boats"][bid] = boat
    return boat


def _add_monster(state: Dict, kind: str, cell: int) -> Dict:
    state["monster_seq"] = int(state.get("monster_seq", 0)) + 1
    mid = "{}-{}".format(kind, state["monster_seq"])
    monster = {"id": mid, "type": kind, "cell": cell}
    state["monsters"][mid] = monster
    return monster


def _remove_monster(state: Dict, monster: Dict, to_supply: bool = False) -> None:
    state["monsters"].pop(monster["id"], None)
    if to_supply and monster["type"] in (SHARK, WHALE):
        state["supply"][monster["type"]] = int(state["supply"].get(monster["type"], 0)) + 1


def _board(state: Dict, explorer: Dict, boat: Dict) -> None:
    _detach_from_boat(state, explorer)
    explorer["location"] = "boat"
    explorer["boat"] = boat["id"]
    explorer["cell"] = None
    if explorer["id"] not in boat["explorers"]:
        boat["explorers"].append(explorer["id"])


def _next_setup_player(state: Dict, events: List[Dict]) -> None:
    phase = state["phase"]
    order = state["turn_order"]
    if phase == "setup_explorers":
        key, limit = "placed_explorers", len(EXPLORER_VALUES)
    else:
        key, limit = "placed_boats", BOATS_PER_PLAYER
    start = order.index(state["current_turn"])
    for offset in range(1, len(order) + 1):
        pid = order[(start + offset) % len(order)]
        if state["players"][pid][key] < limit:
            state["current_turn"] = pid
            return
    if phase == "setup_explorers":
        state["phase"] = "setup_boats"
        state["turn_step"] = "place_boat"
        for pid in order:
            if state["players"][pid]["placed_boats"] < BOATS_PER_PLAYER:
                state["current_turn"] = pid
                _log(state, "phase", "All explorers are placed. Place the boats.")
                _emit(events, "phase", {"phase": "setup_boats", "player_id": pid})
                return
    _start_play(state, events)


def _act_place_explorer(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    cell = action.get("cell")
    if type(cell) is not int or cell not in _setup_explorer_cells(state):
        return "Choose a tile without an explorer."
    explorer = _place_explorer(state, pid, cell)
    _log(state, "place_explorer", "{} placed an explorer.".format(_name(state, pid)), player_id=pid, cell=cell)
    _emit(events, "place_explorer", {"player_id": pid, "cell": cell, "explorer_id": explorer["id"]})
    _next_setup_player(state, events)
    return None


def _act_place_boat(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    cell = action.get("cell")
    if type(cell) is not int or cell not in _setup_boat_cells(state):
        return "Choose a sea space next to a tile, with no boat and no sea serpent."
    boat = _place_boat(state, pid, cell)
    state["players"][pid]["placed_boats"] += 1
    _log(state, "place_boat", "{} placed a boat.".format(_name(state, pid)), player_id=pid, cell=cell)
    _emit(events, "place_boat", {"player_id": pid, "cell": cell, "boat_id": boat["id"]})
    _next_setup_player(state, events)
    return None


def _act_auto_setup(state: Dict, pid: str, events: List[Dict]) -> Optional[str]:
    rng = _rng(state)
    if state["phase"] == "setup_explorers":
        while state["players"][pid]["placed_explorers"] < len(EXPLORER_VALUES):
            cells = _setup_explorer_cells(state)
            if not cells:
                break
            _place_explorer(state, pid, rng.choice(cells))
        _log(state, "auto_setup", "{} placed all remaining explorers at random.".format(_name(state, pid)), player_id=pid)
    elif state["phase"] == "setup_boats":
        while state["players"][pid]["placed_boats"] < BOATS_PER_PLAYER:
            cells = _setup_boat_cells(state)
            if not cells:
                break
            _place_boat(state, pid, rng.choice(cells))
            state["players"][pid]["placed_boats"] += 1
        _log(state, "auto_setup", "{} placed all remaining boats at random.".format(_name(state, pid)), player_id=pid)
    else:
        return "Setup is already finished."
    _emit(events, "auto_setup", {"player_id": pid, "phase": state["phase"]})
    _next_setup_player(state, events)
    return None


# --------------------------------------------------------------------------- #
# Turn flow
# --------------------------------------------------------------------------- #

def _start_play(state: Dict, events: List[Dict]) -> None:
    state["phase"] = "playing"
    state["turn_number"] = 1
    state["current_turn"] = state["turn_order"][0]
    _log(state, "phase", "Setup is complete. {} starts.".format(_name(state, state["current_turn"])))
    _begin_turn(state, events)


def _tile_options(state: Dict, pid: str, tile: Dict) -> Dict[str, Any]:
    effect = tile["effect"]
    if effect == "dolphin":
        swimmers = {
            eid: _dolphin_targets(state, explorer)
            for eid, explorer in state["explorers"].items()
            if explorer["owner"] == pid and explorer["location"] == "sea"
        }
        return {"effect": effect, "explorers": {eid: t for eid, t in swimmers.items() if t}}
    if effect == "wind":
        boats = {
            bid: _wind_targets(state, boat)
            for bid, boat in state["boats"].items()
            if _can_control_boat(state, pid, boat)
        }
        return {"effect": effect, "boats": {bid: t for bid, t in boats.items() if t}}
    kind = effect.split("_", 1)[1]
    monsters = {
        mid: _monster_teleport_targets(state, monster)
        for mid, monster in state["monsters"].items()
        if monster["type"] == kind
    }
    return {"effect": effect, "monsters": {mid: t for mid, t in monsters.items() if t}}


def _playable_start_tiles(state: Dict, pid: str) -> Dict[str, Dict]:
    out: Dict[str, Dict] = {}
    for tile in state["players"][pid]["hand"]:
        if EFFECT_INFO[tile["effect"]]["kind"] != "start":
            continue
        options = _tile_options(state, pid, tile)
        if any(options.get(key) for key in ("explorers", "boats", "monsters")):
            out[tile["id"]] = options
    return out


def _begin_turn(state: Dict, events: List[Dict]) -> None:
    pid = state["current_turn"]
    state["turn_step"] = "start_tile"
    state["moves_left"] = 0
    state["swum"] = []
    state["die_result"] = None
    state["pending"] = None
    _emit(events, "turn", {"player_id": pid, "turn_number": state["turn_number"]})
    if not _playable_start_tiles(state, pid):
        _enter_move(state, events)


def _enter_move(state: Dict, events: List[Dict]) -> None:
    state["turn_step"] = "move"
    state["moves_left"] = MOVES_PER_TURN
    state["swum"] = []
    explorers, boats = _player_move_options(state, state["current_turn"])
    if not explorers and not boats:
        _enter_remove(state, events)


def _enter_remove(state: Dict, events: List[Dict]) -> None:
    state["moves_left"] = 0
    if _check_game_end(state, events):
        return
    state["turn_step"] = "remove_tile"
    if not _removable_tiles(state):
        _finish_game(state, "island_sunk", events)


def _enter_roll(state: Dict, events: List[Dict]) -> None:
    face = DIE_FACES[_rng(state).randrange(len(DIE_FACES))]
    pid = state["current_turn"]
    state["die_result"] = face
    state["turn_step"] = "monster"
    _log(state, "die", "{} rolled {}.".format(_name(state, pid), MONSTER_LABEL[face]), player_id=pid, face=face)
    _emit(events, "die", {"player_id": pid, "face": face})
    movable = any(
        _monster_move_targets(state, monster)
        for monster in state["monsters"].values()
        if monster["type"] == face
    )
    if not movable:
        _end_turn(state, events)


def _end_turn(state: Dict, events: List[Dict]) -> None:
    if state["phase"] == "game_over":
        return
    if _check_game_end(state, events):
        return
    order = state["turn_order"]
    state["current_turn"] = order[(order.index(state["current_turn"]) + 1) % len(order)]
    state["turn_number"] += 1
    _begin_turn(state, events)


def _check_game_end(state: Dict, events: List[Dict]) -> bool:
    if state["phase"] == "game_over":
        return True
    if not _board_explorers(state):
        _finish_game(state, "all_resolved", events)
        return True
    if not state["tiles"]:
        _finish_game(state, "island_sunk", events)
        return True
    return False


def _finish_game(state: Dict, reason: str, events: List[Dict]) -> None:
    if reason == "volcano":
        for key in list(state["tiles"]):
            state["terrain"][key] = SEA
        state["tiles"] = {}
        for explorer in list(state["explorers"].values()):
            if explorer["location"] != "safe":
                _lose_explorer(state, explorer)
    state["phase"] = "game_over"
    state["game_over"] = True
    state["turn_step"] = "game_over"
    state["pending"] = None
    state["moves_left"] = 0
    scores = {
        pid: sum(state["explorers"][eid]["value"] for eid in state["players"][pid]["saved"])
        for pid in state["turn_order"]
    }
    state["scores"] = scores
    best = max(scores.values()) if scores else 0
    state["winner_ids"] = [pid for pid in state["turn_order"] if scores[pid] == best]
    state["end_reason"] = reason
    state["ready"] = []
    winners = ", ".join(_name(state, pid) for pid in state["winner_ids"])
    _log(state, "game_over", "Game over ({}). {} wins with {}.".format(reason, winners, best),
         winner_ids=list(state["winner_ids"]), scores=dict(scores), reason=reason)
    _emit(events, "game_over", {
        "reason": reason,
        "winner_ids": list(state["winner_ids"]),
        "scores": dict(scores),
    })


def _after_tile_effect(state: Dict, events: List[Dict]) -> None:
    if not _check_game_end(state, events):
        _enter_roll(state, events)


# --------------------------------------------------------------------------- #
# Tile removal and effects
# --------------------------------------------------------------------------- #

def _resolve_immediate(state: Dict, pid: str, cell: int, effect: str, events: List[Dict]) -> None:
    if effect == "volcano":
        _log(state, "volcano", "The volcano erupts! The island sinks.", player_id=pid, cell=cell)
        _finish_game(state, "volcano", events)
        return
    if effect == "shark":
        if state["supply"][SHARK] > 0:
            state["supply"][SHARK] -= 1
            monster = _add_monster(state, SHARK, cell)
            _emit(events, "monster_spawn", {"monster_id": monster["id"], "type": SHARK, "cell": cell})
            _swimmer_danger(state, cell)
        _after_tile_effect(state, events)
        return
    if effect == "whale":
        if state["supply"][WHALE] > 0:
            state["supply"][WHALE] -= 1
            monster = _add_monster(state, WHALE, cell)
            _emit(events, "monster_spawn", {"monster_id": monster["id"], "type": WHALE, "cell": cell})
        _after_tile_effect(state, events)
        return
    if effect == "boat":
        if state["supply"]["boat"] > 0 and _boat_at(state, cell) is None:
            state["supply"]["boat"] -= 1
            boat = _place_boat(state, None, cell)
            swimmers = _swimmers_at(state, cell)
            if len(swimmers) <= BOAT_CAPACITY:
                for explorer in swimmers:
                    _board(state, explorer, boat)
                _after_tile_effect(state, events)
            else:
                state["pending"] = {
                    "type": "board_select",
                    "player": pid,
                    "cell": cell,
                    "boat": boat["id"],
                    "candidates": [explorer["id"] for explorer in swimmers],
                }
                state["turn_step"] = "board_select"
                _emit(events, "board_select", {
                    "player_id": pid,
                    "cell": cell,
                    "boat_id": boat["id"],
                    "candidates": list(state["pending"]["candidates"]),
                })
            return
        _after_tile_effect(state, events)
        return
    if effect == "vortex":
        swept: List[str] = []
        for cid in [cell] + NEIGHBORS[cell]:
            for explorer in _land_explorers_at(state, cid) + _swimmers_at(state, cid):
                swept.append(explorer["id"])
                _lose_explorer(state, explorer)
            boat = _boat_at(state, cid)
            if boat is not None:
                swept.extend(_remove_boat(state, boat, passengers_survive=False))
            for monster in _monsters_at(state, cid):
                _remove_monster(state, monster, to_supply=True)
        _log(state, "vortex", "A whirlpool swept {} explorer(s) away.".format(len(set(swept))), player_id=pid, cell=cell)
        _emit(events, "vortex", {"player_id": pid, "cell": cell, "lost": len(set(swept))})
        _after_tile_effect(state, events)


def _act_remove_tile(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    cell = action.get("cell")
    if type(cell) is not int or cell not in _removable_tiles(state):
        return "Choose a tile that may be removed now."
    tile = state["tiles"].pop(str(cell))
    state["terrain"][str(cell)] = SEA
    state["revealed"].append({
        "cell": cell,
        "terrain": tile["terrain"],
        "effect": tile["effect"],
        "player_id": pid,
    })
    for explorer in _land_explorers_at(state, cell):
        explorer["location"] = "sea"
    effect = tile["effect"]
    info = EFFECT_INFO[effect]
    _log(state, "tile", "{} removed a {} tile and revealed {} {}.".format(
        _name(state, pid), tile["terrain"], info["emoji"], info["en"],
    ), player_id=pid, cell=cell, effect=effect)
    _emit(events, "tile_removed", {
        "player_id": pid,
        "cell": cell,
        "terrain": tile["terrain"],
        "effect": effect,
        "kind": info["kind"],
    })
    if info["kind"] == "immediate":
        _resolve_immediate(state, pid, cell, effect, events)
    else:
        state["players"][pid]["hand"].append({"id": tile["id"], "effect": effect})
        _emit(events, "tile_to_hand", {"player_id": pid, "tile": tile["id"], "effect": effect})
        _after_tile_effect(state, events)
    return None


def _act_board_select(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    pending = state.get("pending") or {}
    if pending.get("type") != "board_select" or pending.get("player") != pid:
        return "No boarding choice is waiting for you."
    ids = action.get("explorer_ids")
    if (
        not isinstance(ids, list)
        or len(ids) > BOAT_CAPACITY
        or len(set(ids)) != len(ids)
        or any(eid not in pending["candidates"] for eid in ids)
    ):
        return "Choose up to three swimmers from that space."
    boat = state["boats"].get(pending["boat"])
    state["pending"] = None
    if boat is not None:
        for eid in ids:
            _board(state, state["explorers"][eid], boat)
    _log(state, "board_select", "{} chose who boards the new boat.".format(_name(state, pid)),
         player_id=pid, explorer_ids=list(ids))
    _emit(events, "boarded", {"player_id": pid, "boat_id": pending["boat"], "explorer_ids": list(ids)})
    _after_tile_effect(state, events)
    return None


# --------------------------------------------------------------------------- #
# Movement
# --------------------------------------------------------------------------- #

def _after_move(state: Dict, events: List[Dict]) -> None:
    if _check_game_end(state, events):
        return
    if state["turn_step"] != "move":
        return
    explorers, boats = _player_move_options(state, state["current_turn"])
    if not explorers and not boats:
        _enter_remove(state, events)


def _act_move_explorer(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    eid = action.get("explorer_id")
    to = action.get("to")
    kind = action.get("kind")
    explorer = state["explorers"].get(eid)
    if explorer is None or explorer["owner"] != pid:
        return "Choose one of your explorers."
    if not any(t["to"] == to and t["kind"] == kind for t in _explorer_targets(state, explorer)):
        return "That explorer cannot move there."
    lost: List[str] = []
    if kind == "walk":
        explorer["cell"] = to
    elif kind in ("board", "transfer"):
        boat = _boat_at(state, to)
        if boat is None:
            return "There is no boat there."
        _board(state, explorer, boat)
    elif kind == "swim":
        _detach_from_boat(state, explorer)
        explorer["location"] = "sea"
        explorer["cell"] = to
        if eid not in state["swum"]:
            state["swum"].append(eid)
        lost = _swimmer_danger(state, to)
    elif kind == "save":
        _save_explorer(state, explorer)
    else:
        return "Unknown move."
    state["moves_left"] -= 1
    _log(state, "move", "{} moved an explorer ({}).".format(_name(state, pid), kind),
         player_id=pid, explorer_id=eid, to=to, kind=kind)
    _emit(events, "move", {
        "player_id": pid,
        "explorer_id": eid,
        "to": to,
        "kind": kind,
        "lost": lost,
        "moves_left": state["moves_left"],
    })
    _after_move(state, events)
    return None


def _act_move_boat(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    bid = action.get("boat_id")
    to = action.get("to")
    boat = state["boats"].get(bid)
    if boat is None or not _can_control_boat(state, pid, boat):
        return "You cannot move that boat."
    if not any(t["to"] == to for t in _boat_targets(state, boat)):
        return "The boat cannot sail there."
    boat["cell"] = to
    state["moves_left"] -= 1
    sunk = False
    if boat["explorers"] and _has_monster(state, to, (SERPENT, WHALE)):
        _sink_loaded_boat(state, boat)
        sunk = True
        _log(state, "sink", "{} sailed into a creature and the boat was lost.".format(_name(state, pid)),
             player_id=pid, boat_id=bid, cell=to)
    _log(state, "move_boat", "{} sailed a boat{}.".format(_name(state, pid), " (sunk)" if sunk else ""),
         player_id=pid, boat_id=bid, to=to)
    _emit(events, "move_boat", {
        "player_id": pid,
        "boat_id": bid,
        "to": to,
        "sunk": sunk,
        "moves_left": state["moves_left"],
    })
    _after_move(state, events)
    return None


# --------------------------------------------------------------------------- #
# Creature attacks and defensive tiles
# --------------------------------------------------------------------------- #

def _resolve_attack(state: Dict, monster: Dict, events: List[Dict]) -> None:
    cell = monster["cell"]
    kind = monster["type"]
    victims: List[str] = []
    note = ""
    if kind in (SERPENT, SHARK):
        victims.extend(_kill_swimmers(state, cell))
    if kind == SERPENT:
        boat = _boat_at(state, cell)
        if boat is not None and boat["explorers"]:
            victims.extend(_remove_boat(state, boat, passengers_survive=False))
            note = " and destroyed a boat"
    elif kind == WHALE:
        boat = _boat_at(state, cell)
        if boat is not None and boat["explorers"]:
            aboard, eaten = _sink_loaded_boat(state, boat)
            victims.extend(eaten)
            note = " and capsized a boat ({} aboard)".format(len(aboard))
    if victims or note:
        _log(state, "attack", "The {} struck{}{}.".format(
            MONSTER_LABEL[kind],
            " {} explorer(s)".format(len(set(victims))) if victims else "",
            note,
        ), cell=cell, monster=kind, lost=len(set(victims)))
        _emit(events, "attack", {"monster": kind, "cell": cell, "lost": len(set(victims))})


def _eligible_defenders(state: Dict, monster: Dict, mover: str) -> List[str]:
    cell = monster["cell"]
    out: List[str] = []
    for pid in state["turn_order"]:
        if pid == mover:
            continue
        effects = {tile["effect"] for tile in state["players"][pid]["hand"]}
        if monster["type"] == SHARK:
            if "shark_defense" in effects and any(e["owner"] == pid for e in _swimmers_at(state, cell)):
                out.append(pid)
        elif monster["type"] == WHALE:
            boat = _boat_at(state, cell)
            if "whale_defense" in effects and boat is not None and boat["explorers"]:
                if pid in (_boat_controllers(state, boat) or []):
                    out.append(pid)
    return out


def _continue_after_monster(state: Dict, context: str, events: List[Dict]) -> None:
    state["pending"] = None
    if _check_game_end(state, events):
        return
    if context == "die":
        _end_turn(state, events)
    else:
        _enter_move(state, events)


def _monster_arrival(state: Dict, monster_id: str, mover: str, context: str, events: List[Dict]) -> None:
    monster = state["monsters"].get(monster_id)
    if monster is None:
        _continue_after_monster(state, context, events)
        return
    defenders = _eligible_defenders(state, monster, mover)
    if defenders:
        state["pending"] = {
            "type": "defense",
            "monster": monster_id,
            "kind": monster["type"],
            "cell": monster["cell"],
            "mover": mover,
            "queue": defenders,
            "context": context,
        }
        state["turn_step"] = "defense"
        _emit(events, "defense_prompt", {
            "monster": monster_id,
            "kind": monster["type"],
            "cell": monster["cell"],
            "defender": defenders[0],
        })
        return
    _resolve_attack(state, monster, events)
    _continue_after_monster(state, context, events)


def _act_defend(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    pending = state.get("pending") or {}
    queue = pending.get("queue") or []
    if pending.get("type") != "defense" or not queue or queue[0] != pid:
        return "No defense is waiting for you."
    use = bool(action.get("use", False))
    monster = state["monsters"].get(pending["monster"])
    if use:
        if monster is None:
            state["pending"] = None
            return None
        key = "shark_defense" if pending["kind"] == SHARK else "whale_defense"
        hand = state["players"][pid]["hand"]
        tile = next((t for t in hand if t["effect"] == key), None)
        if tile is None:
            return "You do not hold that defense tile."
        hand.remove(tile)
        _remove_monster(state, monster, to_supply=True)
        _log(state, "defense", "{} played {} and removed the {}.".format(
            _name(state, pid), EFFECT_INFO[key]["en"], MONSTER_LABEL[pending["kind"]],
        ), player_id=pid, cell=pending["cell"], kind=pending["kind"])
        _emit(events, "defense", {"player_id": pid, "cell": pending["cell"], "kind": pending["kind"]})
        pending["queue"] = []
        _continue_after_monster(state, pending["context"], events)
        return None
    queue.pop(0)
    if queue:
        _emit(events, "defense_prompt", {
            "monster": pending["monster"],
            "kind": pending["kind"],
            "cell": pending["cell"],
            "defender": queue[0],
        })
        return None
    if monster is not None:
        _resolve_attack(state, monster, events)
    _continue_after_monster(state, pending["context"], events)
    return None


def _act_move_monster(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    mid = action.get("monster_id")
    to = action.get("to")
    monster = state["monsters"].get(mid)
    if monster is None or monster["type"] != state.get("die_result"):
        return "Move a creature that matches the die."
    if to not in _monster_move_targets(state, monster):
        return "That creature cannot reach that space."
    monster["cell"] = to
    _log(state, "monster_move", "{} moved a {}.".format(_name(state, pid), MONSTER_LABEL[monster["type"]]),
         player_id=pid, monster_id=mid, cell=to)
    _emit(events, "monster_move", {"player_id": pid, "monster_id": mid, "type": monster["type"], "cell": to})
    _monster_arrival(state, mid, pid, "die", events)
    return None


# --------------------------------------------------------------------------- #
# Start-of-turn tiles
# --------------------------------------------------------------------------- #

def _act_play_tile(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    tile_id = action.get("tile")
    hand = state["players"][pid]["hand"]
    tile = next((t for t in hand if t["id"] == tile_id), None)
    if tile is None or EFFECT_INFO[tile["effect"]]["kind"] != "start":
        return "Choose a start-of-turn tile from your hand."
    effect = tile["effect"]
    to = action.get("to")
    monster_id: Optional[str] = None
    if effect == "dolphin":
        explorer = state["explorers"].get(action.get("explorer_id"))
        if explorer is None or explorer["owner"] != pid or explorer["location"] != "sea":
            return "Choose one of your swimmers."
        if to not in _dolphin_targets(state, explorer):
            return "That swimmer cannot reach that space."
        if _terrain(state, to) == SAFE:
            _save_explorer(state, explorer)
        else:
            explorer["cell"] = to
    elif effect == "wind":
        boat = state["boats"].get(action.get("boat_id"))
        if boat is None or not _can_control_boat(state, pid, boat):
            return "Choose a boat you control."
        if to not in _wind_targets(state, boat):
            return "That boat cannot sail there."
        boat["cell"] = to
    else:
        monster_id = action.get("monster_id")
        monster = state["monsters"].get(monster_id)
        if monster is None or monster["type"] != effect.split("_", 1)[1]:
            return "Choose a matching creature."
        if to not in _monster_teleport_targets(state, monster):
            return "Choose a sea space."
        monster["cell"] = to
    hand.remove(tile)
    _log(state, "play_tile", "{} played {}.".format(_name(state, pid), EFFECT_INFO[effect]["en"]),
         player_id=pid, effect=effect, to=to)
    _emit(events, "play_tile", {"player_id": pid, "tile": tile_id, "effect": effect, "to": to})
    if monster_id is not None:
        _monster_arrival(state, monster_id, pid, "tile", events)
    elif not _check_game_end(state, events):
        _enter_move(state, events)
    return None


# --------------------------------------------------------------------------- #
# End of game
# --------------------------------------------------------------------------- #

def _handle_end_action(state: Dict, pid: str, kind: str, events: List[Dict]) -> Optional[str]:
    humans = _human_ids(state)
    if kind == "confirm_end":
        if pid not in state["ready"]:
            state["ready"].append(pid)
        _emit(events, "confirm_end", {"player_id": pid, "ready": list(state["ready"])})
        return None
    if kind == "play_again":
        if humans and not set(humans) <= set(state["ready"]):
            return "All players must confirm the final results first."
        games_played = int(state.get("games_played", 0)) + 1
        fresh = SurviveGame.init_game(
            {"memory_aid": state["config"]["memory_aid"]},
            [dict(meta) for meta in state["player_meta"].values()],
        )
        state.clear()
        state.update(fresh)
        state["games_played"] = games_played
        _emit(events, "play_again", {"games_played": games_played})
        return None
    return "The game is over."


# --------------------------------------------------------------------------- #
# Options and public view
# --------------------------------------------------------------------------- #

def _options(state: Dict, pid: str) -> Dict[str, Any]:
    opts: Dict[str, Any] = {"phase": state["phase"], "step": state["turn_step"]}
    phase = state["phase"]
    if phase == "setup_explorers":
        cells = _setup_explorer_cells(state) if state["current_turn"] == pid else []
        opts["place_explorer"] = cells
        opts["auto_setup"] = bool(cells)
    elif phase == "setup_boats":
        cells = _setup_boat_cells(state) if state["current_turn"] == pid else []
        opts["place_boat"] = cells
        opts["auto_setup"] = bool(cells)
    elif phase == "playing":
        pending = state.get("pending") or {}
        if pending.get("type") == "defense":
            if (pending.get("queue") or [None])[0] == pid:
                opts["defense"] = {
                    "kind": pending["kind"],
                    "cell": pending["cell"],
                    "mover": pending["mover"],
                    "monster": pending["monster"],
                }
        elif pending.get("type") == "board_select":
            if pending.get("player") == pid:
                opts["board_select"] = {
                    "cell": pending["cell"],
                    "boat": pending["boat"],
                    "candidates": list(pending["candidates"]),
                }
        elif state["current_turn"] == pid:
            step = state["turn_step"]
            if step == "start_tile":
                opts["tiles"] = _playable_start_tiles(state, pid)
            elif step == "move":
                explorers, boats = _player_move_options(state, pid)
                opts["moves"] = explorers
                opts["boat_moves"] = boats
            elif step == "remove_tile":
                opts["removable"] = _removable_tiles(state)
            elif step == "monster":
                moves = {}
                for mid, monster in state["monsters"].items():
                    if monster["type"] != state.get("die_result"):
                        continue
                    targets = _monster_move_targets(state, monster)
                    if targets:
                        moves[mid] = targets
                opts["monster_moves"] = moves
    return opts


def _public_explorer(state: Dict, explorer: Dict, viewer: str, reveal: bool) -> Dict[str, Any]:
    visible = reveal or (state["config"]["memory_aid"] and explorer["owner"] == viewer)
    return {
        "id": explorer["id"],
        "owner": explorer["owner"],
        "location": explorer["location"],
        "cell": explorer["cell"],
        "boat": explorer["boat"],
        "value": explorer["value"] if visible else None,
    }


def _summary(state: Dict) -> Optional[Dict[str, Any]]:
    if state["phase"] != "game_over":
        return None
    rows = []
    for pid in state["turn_order"]:
        player = state["players"][pid]
        values = sorted((state["explorers"][eid]["value"] for eid in player["saved"]), reverse=True)
        rows.append({
            "player_id": pid,
            "name": _name(state, pid),
            "is_winner": pid in state["winner_ids"],
            "saved_values": values,
            "saved_count": len(values),
            "lost_count": len(player["lost"]),
            "total": int(state["scores"].get(pid, 0)),
        })
    rows.sort(key=lambda row: (-row["total"], state["turn_order"].index(row["player_id"])))
    return {"reason": state.get("end_reason"), "rows": rows}


# --------------------------------------------------------------------------- #
# Bot
# --------------------------------------------------------------------------- #

def _bot_terrain(view: Dict) -> Dict[int, str]:
    return {cell["id"]: cell["terrain"] for cell in view["board"]["cells"]}


def _sea_distances(terrain: Dict[int, str]) -> Dict[int, int]:
    """Steps from each sea space to the nearest safe-island landing space."""
    dist: Dict[int, int] = {}
    queue = deque()
    for cid in LANDING_CELLS:
        if terrain.get(cid) == SEA:
            dist[cid] = 0
            queue.append(cid)
    while queue:
        cur = queue.popleft()
        for n in NEIGHBORS[cur]:
            if n not in dist and terrain.get(n) == SEA:
                dist[n] = dist[cur] + 1
                queue.append(n)
    return dist


def _land_escape_cost(terrain: Dict[int, str], cell: int, sea_dist: Dict[int, int]) -> int:
    """Rough number of steps an explorer on ``cell`` needs to reach safety."""
    seen = {cell}
    queue = deque([(cell, 0)])
    best = 60
    while queue:
        cur, depth = queue.popleft()
        if depth >= best:
            continue
        for n in NEIGHBORS[cur]:
            if n in seen:
                continue
            kind = terrain.get(n)
            if kind == SEA:
                if n in sea_dist:
                    best = min(best, depth + 1 + sea_dist[n] + 1)
            elif kind in TILE_TERRAINS:
                seen.add(n)
                queue.append((n, depth + 1))
    return best


def _bot_place_explorer(view: Dict, rng: random.Random) -> Optional[int]:
    cells = view["options"].get("place_explorer") or []
    if not cells:
        return None
    terrain = _bot_terrain(view)
    sea = _sea_distances(terrain)
    best: Optional[Tuple[float, int]] = None
    for cid in cells:
        score = -_land_escape_cost(terrain, cid, sea) + rng.random() * 1.5
        if best is None or score > best[0]:
            best = (score, cid)
    return best[1] if best else None


def _bot_place_boat(view: Dict, bot_id: str, rng: random.Random) -> Optional[int]:
    cells = view["options"].get("place_boat") or []
    if not cells:
        return None
    terrain = _bot_terrain(view)
    sea = _sea_distances(terrain)
    own_land = [
        e["cell"] for e in view["board"]["explorers"]
        if e["owner"] == bot_id and e["location"] == "land"
    ]
    best: Optional[Tuple[float, int]] = None
    for cid in cells:
        near = min((_hex_distance(cid, cell) for cell in own_land), default=5)
        score = -1.0 * near - 0.25 * sea.get(cid, 40) + rng.random() * 1.5
        if best is None or score > best[0]:
            best = (score, cid)
    return best[1] if best else None


def _bot_best_monster(
    view: Dict,
    bot_id: str,
    own_values: Dict[str, int],
    targets: Dict[str, List[int]],
    rng: random.Random,
    chase: bool,
) -> Optional[Tuple[str, int, float]]:
    explorers = view["board"]["explorers"]
    by_id = {e["id"]: e for e in explorers}
    boats = {b["cell"]: b for b in view["board"]["boats"]}
    monsters = {m["id"]: m for m in view["board"]["monsters"]}
    prey_cells = set()
    for e in explorers:
        if e["owner"] != bot_id and e["location"] == "sea":
            prey_cells.add(e["cell"])
    for boat in view["board"]["boats"]:
        if any(by_id[eid]["owner"] != bot_id for eid in boat["explorers"] if eid in by_id):
            prey_cells.add(boat["cell"])
    best: Optional[Tuple[str, int, float]] = None
    for mid, cells in targets.items():
        kind = monsters[mid]["type"]
        for to in cells:
            score = 0.0
            for e in explorers:
                if e["location"] == "sea" and e["cell"] == to and kind in (SHARK, SERPENT):
                    score += -4.0 * own_values.get(e["id"], 3) / 3.0 if e["owner"] == bot_id else 3.0
            boat = boats.get(to)
            if boat and boat["explorers"] and kind in (WHALE, SERPENT):
                for eid in boat["explorers"]:
                    owner = by_id[eid]["owner"]
                    score += -5.0 if owner == bot_id else 4.0
            if chase and prey_cells:
                score -= 0.4 * min(_hex_distance(to, cell) for cell in prey_cells)
            score += rng.random() * 0.5
            if best is None or score > best[2]:
                best = (mid, to, score)
    return best


def _bot_start_tile(
    view: Dict, bot_id: str, own_values: Dict[str, int], rng: random.Random
) -> Dict[str, Any]:
    tiles = view["options"].get("tiles") or {}
    if not tiles:
        return {"type": "skip_tile"}
    terrain = _bot_terrain(view)
    sea = _sea_distances(terrain)
    by_id = {e["id"]: e for e in view["board"]["explorers"]}
    boats = {b["id"]: b for b in view["board"]["boats"]}
    boat_cells = {b["cell"]: b for b in view["board"]["boats"]}
    best: Optional[Tuple[float, Dict[str, Any]]] = None

    def consider(score: float, action: Dict[str, Any]) -> None:
        nonlocal best
        if score > 0 and (best is None or score > best[0]):
            best = (score, action)

    for tile_id, opts in tiles.items():
        effect = opts["effect"]
        if effect.startswith("move_"):
            pick = _bot_best_monster(view, bot_id, own_values, opts.get("monsters") or {}, rng, chase=False)
            if pick and pick[2] > 0:
                consider(5.0 + pick[2], {
                    "type": "play_tile", "tile": tile_id, "monster_id": pick[0], "to": pick[1],
                })
        elif effect == "dolphin":
            for eid, cells in (opts.get("explorers") or {}).items():
                explorer = by_id.get(eid)
                if not explorer:
                    continue
                value = own_values.get(eid, 2.5)
                before = sea.get(explorer["cell"], 50) + 1
                for to in cells:
                    if terrain.get(to) == SAFE:
                        gain = value * 10.0
                    else:
                        gain = value * 1.5 * (before - (sea.get(to, 50) + 1))
                        boat = boat_cells.get(to)
                        if boat and len(boat["explorers"]) < BOAT_CAPACITY:
                            gain += value * 1.5
                    consider(3.0 + gain, {"type": "play_tile", "tile": tile_id, "explorer_id": eid, "to": to})
        elif effect == "wind":
            for bid, cells in (opts.get("boats") or {}).items():
                boat = boats.get(bid)
                if not boat:
                    continue
                weight = sum(own_values.get(eid, 0) for eid in boat["explorers"] if by_id.get(eid, {}).get("owner") == bot_id) or 1.0
                before = sea.get(boat["cell"], 50)
                for to in cells:
                    gain = weight * 2.0 * (before - sea.get(to, 50))
                    consider(2.0 + gain, {"type": "play_tile", "tile": tile_id, "boat_id": bid, "to": to})
    return best[1] if best else {"type": "skip_tile"}


def _bot_move(view: Dict, bot_id: str, own_values: Dict[str, int], rng: random.Random) -> Dict[str, Any]:
    options = view["options"]
    terrain = _bot_terrain(view)
    sea = _sea_distances(terrain)
    by_id = {e["id"]: e for e in view["board"]["explorers"]}
    boats = {b["id"]: b for b in view["board"]["boats"]}
    danger = {m["cell"] for m in view["board"]["monsters"] if m["type"] in (SERPENT, SHARK)}
    sink = {m["cell"] for m in view["board"]["monsters"] if m["type"] in (SERPENT, WHALE)}
    land_cache: Dict[int, int] = {}

    def land_cost(cid: int) -> int:
        if cid not in land_cache:
            land_cache[cid] = _land_escape_cost(terrain, cid, sea)
        return land_cache[cid]

    def unit_cost(explorer: Dict) -> int:
        if explorer["location"] == "land":
            return land_cost(explorer["cell"])
        boat = boats.get(explorer.get("boat"))
        cell = boat["cell"] if boat else explorer["cell"]
        return sea.get(cell, 50) + 1

    best: Optional[Tuple[float, Dict[str, Any]]] = None
    for eid, targets in (options.get("moves") or {}).items():
        explorer = by_id.get(eid)
        if not explorer:
            continue
        value = own_values.get(eid, 2.5)
        before = unit_cost(explorer)
        for target in targets:
            to, kind = target["to"], target["kind"]
            gain = 0.0
            if kind == "save":
                gain = value * 12.0
            elif kind in ("board", "transfer"):
                gain = value * 2.5 * max(0, before - (sea.get(to, 50) + 1)) + value * 1.5
            elif kind == "walk":
                gain = value * 1.2 * (before - land_cost(to))
            elif kind == "swim":
                if to in danger:
                    continue
                gain = value * 1.5 * (before - (sea.get(to, 50) + 1))
            gain += rng.random() * 0.3
            if gain > 0.2 and (best is None or gain > best[0]):
                best = (gain, {"type": "move_explorer", "explorer_id": eid, "to": to, "kind": kind})
    for bid, targets in (options.get("boat_moves") or {}).items():
        boat = boats.get(bid)
        if not boat:
            continue
        weight = sum(
            own_values.get(eid, 0) for eid in boat["explorers"]
            if by_id.get(eid, {}).get("owner") == bot_id
        ) or 1.0
        before = sea.get(boat["cell"], 50)
        for target in targets:
            to = target["to"]
            if boat["explorers"] and to in sink:
                continue
            gain = weight * 2.0 * (before - sea.get(to, 50)) + rng.random() * 0.3
            if gain > 0.2 and (best is None or gain > best[0]):
                best = (gain, {"type": "move_boat", "boat_id": bid, "to": to})
    return best[1] if best else {"type": "end_move"}


def _bot_remove_tile(view: Dict, bot_id: str, rng: random.Random) -> Optional[int]:
    cells = view["options"].get("removable") or []
    if not cells:
        return None
    terrain = _bot_terrain(view)
    own = Counter(e["cell"] for e in view["board"]["explorers"] if e["owner"] == bot_id and e["location"] == "land")
    rivals = Counter(e["cell"] for e in view["board"]["explorers"] if e["owner"] != bot_id and e["location"] == "land")
    best: Optional[Tuple[float, int]] = None
    for cid in cells:
        score = 3.0 * rivals.get(cid, 0) - 6.0 * own.get(cid, 0)
        score += 0.4 * sum(1 for n in NEIGHBORS[cid] if terrain.get(n) == SEA)
        score += rng.random() * 2.0
        if best is None or score > best[0]:
            best = (score, cid)
    return best[1] if best else None


def _bot_board_select(view: Dict, bot_id: str, own_values: Dict[str, int]) -> List[str]:
    candidates = (view["options"].get("board_select") or {}).get("candidates") or []
    by_id = {e["id"]: e for e in view["board"]["explorers"]}
    own = sorted(
        [eid for eid in candidates if by_id.get(eid, {}).get("owner") == bot_id],
        key=lambda eid: -own_values.get(eid, 0),
    )
    others = [eid for eid in candidates if by_id.get(eid, {}).get("owner") != bot_id]
    return (own + others)[:BOAT_CAPACITY]


def _bot_choose(state: Dict, bot_id: str) -> Optional[Dict[str, Any]]:
    if state["phase"] == "game_over" or bot_id not in state["players"]:
        return None
    view = SurviveGame.get_public_view(state, bot_id)
    own_values = {eid: e["value"] for eid, e in state["explorers"].items() if e["owner"] == bot_id}
    rng = _rng(state)
    options = view["options"]
    phase = view["phase"]
    if phase == "setup_explorers":
        cell = _bot_place_explorer(view, rng)
        return {"type": "place_explorer", "cell": cell, "delay_ms": 200} if cell is not None else None
    if phase == "setup_boats":
        cell = _bot_place_boat(view, bot_id, rng)
        return {"type": "place_boat", "cell": cell, "delay_ms": 200} if cell is not None else None
    if phase != "playing":
        return None
    pending = state.get("pending") or {}
    if pending.get("type") == "defense":
        if (pending.get("queue") or [None])[0] != bot_id:
            return None
        return {"type": "defend", "use": True, "delay_ms": 400}
    if pending.get("type") == "board_select":
        if pending.get("player") != bot_id:
            return None
        return {"type": "board_select", "explorer_ids": _bot_board_select(view, bot_id, own_values), "delay_ms": 400}
    if view["current_turn"] != bot_id:
        return None
    step = view["turn_step"]
    if step == "start_tile":
        return {**_bot_start_tile(view, bot_id, own_values, rng), "delay_ms": 500}
    if step == "move":
        return {**_bot_move(view, bot_id, own_values, rng), "delay_ms": 450}
    if step == "remove_tile":
        cell = _bot_remove_tile(view, bot_id, rng)
        return {"type": "remove_tile", "cell": cell, "delay_ms": 500} if cell is not None else None
    if step == "monster":
        pick = _bot_best_monster(view, bot_id, own_values, options.get("monster_moves") or {}, rng, chase=True)
        if pick is None:
            return None
        return {"type": "move_monster", "monster_id": pick[0], "to": pick[1], "delay_ms": 500}
    return None


# --------------------------------------------------------------------------- #
# Game module
# --------------------------------------------------------------------------- #

class SurviveGame:
    game_id = "survive"
    min_players = 2
    max_players = 4
    supported_player_counts = (2, 3, 4)
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Survive game is still active. Reconnect to the existing room.",
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        notify_confirmed_end=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not SurviveGame.min_players <= len(players) <= SurviveGame.max_players:
            raise ValueError("Survive requires 2 to 4 players")
        meta: Dict[str, Dict] = {}
        for player in players:
            pid = player["player_id"]
            if pid in meta:
                raise ValueError("player IDs must be unique")
            meta[pid] = {
                "player_id": pid,
                "name": player.get("name", pid),
                "seat": player.get("seat", 0),
                "is_bot": bool(player.get("is_bot")),
            }
        order = sorted(meta, key=lambda pid: (meta[pid]["seat"], pid))
        cfg = _config(config)
        base_seed = str(cfg.get("seed", secrets.token_hex(16)))
        state: Dict[str, Any] = {
            "version": 1,
            "config": cfg,
            "base_seed": base_seed,
            "rng_counter": 0,
            "player_meta": meta,
            "turn_order": order,
            "players": {
                pid: {
                    "placed_explorers": 0,
                    "placed_boats": 0,
                    "hand": [],
                    "saved": [],
                    "lost": [],
                }
                for pid in order
            },
            "terrain": {str(cell["id"]): cell["terrain"] for cell in CELLS},
            "tiles": {},
            "explorers": {},
            "boats": {},
            "monsters": {},
            "supply": {SHARK: SHARK_SUPPLY, WHALE: WHALE_SUPPLY, "boat": GREY_BOATS},
            "boat_seq": 0,
            "monster_seq": 0,
            "revealed": [],
            "phase": "setup_explorers",
            "turn_step": "place_explorer",
            "current_turn": order[0],
            "turn_number": 0,
            "moves_left": 0,
            "swum": [],
            "die_result": None,
            "pending": None,
            "ready": [],
            "winner_ids": [],
            "scores": {pid: 0 for pid in order},
            "end_reason": None,
            "game_over": False,
            "log": [],
            "games_played": 0,
        }
        effects = list(EFFECT_DECK)
        if len(effects) != len(TILE_CELLS):
            raise RuntimeError("tile effect deck must match the number of tiles")
        _rng(state).shuffle(effects)
        # The volcano never sits on a beach tile, so a game cannot end in its
        # first few turns (documented in designs/task257.md).
        deep = [cid for cid in TILE_CELLS if CELLS[cid]["terrain"] in (FOREST, MOUNTAIN)]
        volcano_cell = _rng(state).choice(deep)
        vi = effects.index("volcano")
        vj = TILE_CELLS.index(volcano_cell)
        effects[vi], effects[vj] = effects[vj], effects[vi]
        for cid, effect in zip(TILE_CELLS, effects):
            state["tiles"][str(cid)] = {
                "id": "tile-{}".format(cid),
                "cell": cid,
                "terrain": CELLS[cid]["terrain"],
                "effect": effect,
            }
        for cid in LAGOON_CELLS:
            _add_monster(state, SERPENT, cid)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        is_bot = bool(state["player_meta"][player_id].get("is_bot"))
        if state["phase"] == "game_over":
            if is_bot:
                return []
            actions = []
            if player_id not in state["ready"]:
                actions.append("confirm_end")
            if set(_human_ids(state)) <= set(state["ready"]):
                actions.append("play_again")
            return actions
        if state["phase"] in ("setup_explorers", "setup_boats"):
            if state["current_turn"] != player_id:
                return []
            return ["place_explorer", "auto_setup"] if state["phase"] == "setup_explorers" else ["place_boat", "auto_setup"]
        pending = state.get("pending") or {}
        if pending.get("type") == "defense":
            return ["defend"] if (pending.get("queue") or [None])[0] == player_id else []
        if pending.get("type") == "board_select":
            return ["board_select"] if pending.get("player") == player_id else []
        if state["current_turn"] != player_id:
            return []
        step = state["turn_step"]
        if step == "start_tile":
            actions = []
            if _playable_start_tiles(state, player_id):
                actions.append("play_tile")
            actions.append("skip_tile")
            return actions
        if step == "move":
            explorers, boats = _player_move_options(state, player_id)
            actions = []
            if explorers:
                actions.append("move_explorer")
            if boats:
                actions.append("move_boat")
            actions.append("end_move")
            return actions
        if step == "remove_tile":
            return ["remove_tile"] if _removable_tiles(state) else []
        if step == "monster":
            return ["move_monster"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "unknown player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        events: List[Dict] = []
        if state["phase"] == "game_over":
            error = _handle_end_action(state, player_id, kind, events)
            return ([] if error else events), error
        if state["phase"] in ("setup_explorers", "setup_boats"):
            if state["current_turn"] != player_id:
                return [], "It is not your turn to place."
            if state["phase"] == "setup_explorers":
                if kind == "place_explorer":
                    error = _act_place_explorer(state, player_id, action, events)
                elif kind == "auto_setup":
                    error = _act_auto_setup(state, player_id, events)
                else:
                    error = "Place an explorer on a free tile."
            else:
                if kind == "place_boat":
                    error = _act_place_boat(state, player_id, action, events)
                elif kind == "auto_setup":
                    error = _act_auto_setup(state, player_id, events)
                else:
                    error = "Place a boat next to the island."
            return ([] if error else events), error
        pending = state.get("pending") or {}
        if pending.get("type") == "defense":
            if kind != "defend":
                return [], "Answer the defense prompt first."
            error = _act_defend(state, player_id, action, events)
            return ([] if error else events), error
        if pending.get("type") == "board_select":
            if kind != "board_select":
                return [], "Choose who boards the new boat first."
            error = _act_board_select(state, player_id, action, events)
            return ([] if error else events), error
        if state["current_turn"] != player_id:
            return [], "It is not your turn."
        step = state["turn_step"]
        if step == "start_tile":
            if kind == "play_tile":
                error = _act_play_tile(state, player_id, action, events)
            elif kind == "skip_tile":
                _enter_move(state, events)
                error = None
            else:
                error = "Play a start-of-turn tile or skip."
        elif step == "move":
            if kind == "move_explorer":
                error = _act_move_explorer(state, player_id, action, events)
            elif kind == "move_boat":
                error = _act_move_boat(state, player_id, action, events)
            elif kind == "end_move":
                _enter_remove(state, events)
                error = None
            else:
                error = "Move an explorer or a boat, or end your movement."
        elif step == "remove_tile":
            if kind != "remove_tile":
                error = "Remove a tile."
            else:
                error = _act_remove_tile(state, player_id, action, events)
        elif step == "monster":
            if kind != "move_monster":
                error = "Move the creature shown on the die."
            else:
                error = _act_move_monster(state, player_id, action, events)
        else:
            error = "Nothing to do right now."
        return ([] if error else events), error

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        over = state["phase"] == "game_over"
        order = state["turn_order"]
        players = []
        for pid in order:
            player = state["players"][pid]
            meta = state["player_meta"][pid]
            saved_values = [state["explorers"][eid]["value"] for eid in player["saved"]]
            next_value = None
            if pid == viewer_id and player["placed_explorers"] < len(EXPLORER_VALUES):
                next_value = EXPLORER_VALUES[player["placed_explorers"]]
            players.append({
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "color": order.index(pid),
                "hand_count": len(player["hand"]),
                "hand": [
                    {"id": tile["id"], "effect": tile["effect"]}
                    for tile in player["hand"]
                ] if pid == viewer_id else None,
                "saved_count": len(player["saved"]),
                "saved_values": saved_values if over else None,
                "saved_score": sum(saved_values) if over else None,
                "lost_count": len(player["lost"]),
                "board_count": sum(
                    1 for e in state["explorers"].values()
                    if e["owner"] == pid and e["location"] in ("land", "sea", "boat")
                ),
                "placed_explorers": player["placed_explorers"],
                "placed_boats": player["placed_boats"],
                "next_value": next_value,
            })
        cells = [
            {
                "id": cell["id"],
                "row": cell["row"],
                "col": cell["col"],
                "terrain": state["terrain"][str(cell["id"])],
                "lagoon": cell["lagoon"],
                "tile": str(cell["id"]) in state["tiles"],
            }
            for cell in CELLS
        ]
        explorers = [
            _public_explorer(state, explorer, viewer_id, over)
            for explorer in state["explorers"].values()
            if explorer["location"] in ("land", "sea", "boat")
        ]
        boats = [
            {
                "id": boat["id"],
                "owner": boat["owner"],
                "cell": boat["cell"],
                "explorers": list(boat["explorers"]),
                "controllers": _boat_controllers(state, boat),
            }
            for boat in state["boats"].values()
        ]
        monsters = [
            {"id": monster["id"], "type": monster["type"], "cell": monster["cell"]}
            for monster in state["monsters"].values()
        ]
        pending = state.get("pending") or {}
        pending_public = None
        if pending.get("type") == "defense":
            pending_public = {
                "type": "defense",
                "kind": pending["kind"],
                "cell": pending["cell"],
                "mover": pending["mover"],
                "monster": pending["monster"],
                "defender": (pending.get("queue") or [None])[0],
            }
        elif pending.get("type") == "board_select":
            pending_public = {
                "type": "board_select",
                "cell": pending["cell"],
                "player": pending["player"],
                "boat": pending["boat"],
                "candidates": list(pending["candidates"]) if pending.get("player") == viewer_id else [],
            }
        own = state["players"].get(viewer_id)
        return {
            "game_id": SurviveGame.game_id,
            "you": viewer_id,
            "config": {"memory_aid": state["config"]["memory_aid"]},
            "phase": state["phase"],
            "turn_step": state["turn_step"],
            "game_over": state["game_over"],
            "current_turn": state["current_turn"],
            "turn_number": state["turn_number"],
            "moves_left": state["moves_left"],
            "die_result": state.get("die_result"),
            "tiles_left": len(state["tiles"]),
            "players": players,
            "board": {
                "cells": cells,
                "explorers": explorers,
                "boats": boats,
                "monsters": monsters,
                "safe_cells": list(SAFE_CELLS),
                "landing_cells": list(LANDING_CELLS),
            },
            "supply": dict(state["supply"]),
            "your_hand": [
                {"id": tile["id"], "effect": tile["effect"]}
                for tile in (own["hand"] if own else [])
            ],
            "revealed": copy.deepcopy(state["revealed"][-8:]),
            "pending": pending_public,
            "legal_actions": SurviveGame.get_legal_actions(state, viewer_id),
            "options": _options(state, viewer_id),
            "ready": list(state["ready"]),
            "winner_ids": list(state["winner_ids"]),
            "scores": dict(state["scores"]) if over else None,
            "summary": _summary(state),
            "log": copy.deepcopy(state["log"]),
            "games_played": state.get("games_played", 0),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        return _bot_choose(state, bot_id)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)


SERVER_HOOKS = SurviveGame.SERVER_HOOKS
supported_player_counts = SurviveGame.supported_player_counts
