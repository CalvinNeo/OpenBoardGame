"""New York Zoo (纽约动物园) — rules, data loader, public view and bot.

Design notes live in designs/task235.md. Everything in the state is public
information: there are no hidden hands or face-down tiles.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


DATA = json.loads((Path(__file__).parent / "assets/new_york_zoo/data.json").read_text(encoding="utf-8"))

SPECIES: List[str] = [entry["id"] for entry in DATA["species"]]
SPECIES_INFO: Dict[str, Dict] = {entry["id"]: entry for entry in DATA["species"]}
ZONES: Dict[int, Dict] = {entry["zone"]: entry for entry in DATA["strip"]["zones"]}
ZONE_COUNT = len(ZONES)
START_ZONE = int(DATA["strip"]["start_zone"])
BIRTH_LINES: Dict[int, str] = {entry["zone"]: entry["animal"] for entry in DATA["strip"]["birth_lines"]}
PATCH_ZONES = sorted(zone for zone, info in ZONES.items() if info["type"] == "patch")
END_SLOTS = [zone for zone in PATCH_ZONES if ZONES[zone].get("slot") == "end"]
MID_SLOTS = [zone for zone in PATCH_ZONES if ZONES[zone].get("slot") == "mid"]
ENCLOSURES: Dict[str, Dict] = {entry["id"]: entry for entry in DATA["enclosures"]}
ATTRACTIONS: Dict[str, Dict] = {entry["id"]: entry for entry in DATA["attractions"]}
BOARDS: Dict[int, Dict[int, Dict]] = {
    int(count): {entry["seat"]: entry for entry in entries}
    for count, entries in DATA["boards"].items()
}
RULES = DATA["rules"]
MOVE_MAX: Dict[int, int] = {int(count): int(value) for count, value in RULES["move_max"].items()}
BONUS_BREEDING_PLAYERS = {int(value) for value in RULES["bonus_breeding_players"]}
MAX_ANIMALS_PER_ENCLOSURE = int(RULES["max_animals_per_enclosure"])
BREED_ENCLOSURES = int(RULES["breed_enclosures"])
LOG_LIMIT = 60

ACTION_TYPES = [
    "move", "pass", "place_enclosure", "populate", "acquire", "acquire_any",
    "keep_animal", "place_attraction", "breed", "bonus_breed",
    "setup_place", "setup_reset", "setup_done", "confirm_end",
]

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "variant": {"enum": ["standard", "fast"]},
        "seed": {"type": ["integer", "null"]},
    },
    "additionalProperties": False,
}

_SOURCE_SCHEMA = {
    "type": "object",
    "properties": {
        "kind": {"enum": ["house", "enclosure"]},
        "index": {"type": "integer", "minimum": 0},
        "uid": {"type": "string"},
    },
    "required": ["kind"],
    "additionalProperties": False,
}

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ACTION_TYPES},
        "step": {"type": "integer"},
        "zone": {"type": "integer", "minimum": 1, "maximum": ZONE_COUNT},
        "row": {"type": "integer", "minimum": 0, "maximum": 20},
        "col": {"type": "integer", "minimum": 0, "maximum": 20},
        "rotation": {"type": "integer", "minimum": 0, "maximum": 3},
        "flip": {"type": "boolean"},
        "patch": {"type": "string"},
        "attraction": {"type": "string"},
        "animal": {"enum": SPECIES},
        "target": _SOURCE_SCHEMA,
        "house": {"type": ["integer", "null"]},
        "uid": {"type": ["string", "null"]},
        "sources": {"type": "array", "items": _SOURCE_SCHEMA},
        "picks": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "uid": {"type": "string"},
                    "house": {"type": ["integer", "null"]},
                },
                "required": ["uid"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


# ---------------------------------------------------------------- shapes

def mask_cells(mask: str) -> List[Tuple[int, int]]:
    """Parse a ``:010:111`` mask into row/column cells."""
    cells = []
    for row, line in enumerate(mask.strip(":").split(":")):
        for col, char in enumerate(line):
            if char == "1":
                cells.append((row, col))
    return cells


def _normalize(cells):
    min_row = min(row for row, _ in cells)
    min_col = min(col for _, col in cells)
    return tuple(sorted((row - min_row, col - min_col) for row, col in cells))


def _transform(cells, rotation: int = 0, flip: bool = False):
    result = [(row, -col) for row, col in cells] if flip else list(cells)
    for _ in range(rotation % 4):
        result = [(col, -row) for row, col in result]
    return _normalize(result)


def shape_cells(mask: str, rotation: int = 0, flip: bool = False):
    return _transform(mask_cells(mask), rotation, flip)


def all_orientations(mask: str):
    seen, out = set(), []
    for flip in (False, True):
        for rotation in range(4):
            cells = shape_cells(mask, rotation, flip)
            if cells not in seen:
                seen.add(cells)
                out.append((rotation, flip, cells))
    return out


def placement_cells(mask: str, row: int, col: int, rotation: int = 0, flip: bool = False):
    return [(row + dr, col + dc) for dr, dc in shape_cells(mask, rotation, flip)]


# ---------------------------------------------------------------- boards

def _construction_cells(board: Dict) -> List[Tuple[int, int]]:
    filler = board["filler"]
    cells = []
    for row in range(board["rows"]):
        skip = filler[row] if row < len(filler) else 0
        for col in range(skip, board["cols"]):
            cells.append((row, col))
    return cells


def _cell_free(player: Dict, cell) -> bool:
    row, col = cell
    if not (0 <= row < player["rows"] and 0 <= col < player["cols"]):
        return False
    if row < len(player["filler"]) and col < player["filler"][row]:
        return False
    return f"{row},{col}" not in player["grid"]


def _free_cells(player: Dict) -> set:
    grid = player["grid"]
    return {cell for cell in _construction_cells(player) if f"{cell[0]},{cell[1]}" not in grid}


def can_place_tile(player: Dict, mask: str, row: int, col: int, rotation: int = 0, flip: bool = False) -> bool:
    cells = placement_cells(mask, row, col, rotation, flip)
    return bool(cells) and all(_cell_free(player, cell) for cell in cells)


def legal_placements(player: Dict, mask: str) -> List[Dict]:
    out = []
    for rotation, flip, shape in all_orientations(mask):
        height = max(row for row, _ in shape) + 1
        width = max(col for _, col in shape) + 1
        for row in range(player["rows"] - height + 1):
            for col in range(player["cols"] - width + 1):
                cells = [(row + dr, col + dc) for dr, dc in shape]
                if all(_cell_free(player, cell) for cell in cells):
                    out.append({"row": row, "col": col, "rotation": rotation, "flip": flip, "cells": cells})
    return out


def _rebuild_grid(player: Dict) -> None:
    grid = {}
    for uid, record in player["enclosures"].items():
        for row, col in record["cells"]:
            grid[f"{row},{col}"] = uid
    player["grid"] = grid
    player["empty"] = len(_construction_cells(player)) - len(grid)


def _add_tile(player: Dict, kind: str, tile_id: str, cells, origin: str) -> Dict:
    prefix = "enc" if kind == "enclosure" else "att"
    uid = f"{prefix}-{player['next_uid']}"
    player["next_uid"] += 1
    for row, col in cells:
        player["grid"][f"{row},{col}"] = uid
    player["empty"] -= len(cells)
    record = {
        "uid": uid,
        "kind": kind,
        "tile": tile_id,
        "size": len(cells),
        "cells": [[row, col] for row, col in cells],
        "animal": None,
        "count": 0,
        "origin": origin,
    }
    player["enclosures"][uid] = record
    return record


# ---------------------------------------------------------------- animals

def _free_houses(player: Dict) -> List[int]:
    return [index for index, animal in enumerate(player["houses"]) if animal is None]


def _accepts(player: Dict, record: Dict, species: str, added: Dict) -> bool:
    if record["kind"] != "enclosure" or record["count"] >= record["size"]:
        return False
    if record["animal"] not in (None, species):
        return False
    return added.get(record["uid"], 0) < MAX_ANIMALS_PER_ENCLOSURE


def animal_targets(player: Dict, species: str, added: Optional[Dict] = None) -> List[Dict]:
    added = added or {}
    targets = [{"kind": "house", "index": index} for index in _free_houses(player)]
    for record in player["enclosures"].values():
        if _accepts(player, record, species, added):
            targets.append({"kind": "enclosure", "uid": record["uid"]})
    return targets


def _target_ok(player: Dict, species: str, target, added: Dict) -> bool:
    if not isinstance(target, dict):
        return False
    for legal in animal_targets(player, species, added):
        if legal["kind"] != target.get("kind"):
            continue
        if legal["kind"] == "house" and legal["index"] == target.get("index"):
            return True
        if legal["kind"] == "enclosure" and legal["uid"] == target.get("uid"):
            return True
    return False


def populate_sources(player: Dict) -> List[Dict]:
    sources = []
    for index, animal in enumerate(player["houses"]):
        if animal:
            sources.append({"kind": "house", "index": index, "animal": animal})
    for record in player["enclosures"].values():
        if record["kind"] == "enclosure" and record["count"] >= 2:
            sources.append({"kind": "enclosure", "uid": record["uid"], "animal": record["animal"]})
    return sources


def breed_targets(player: Dict, species: Optional[str]) -> List[str]:
    return [
        record["uid"] for record in player["enclosures"].values()
        if record["kind"] == "enclosure" and record["animal"] == species
        and record["count"] >= 2 and record["count"] < record["size"]
    ]


def bonus_targets(player: Dict, exclude: List[str]) -> List[str]:
    return [
        record["uid"] for record in player["enclosures"].values()
        if record["kind"] == "enclosure" and record["animal"]
        and record["count"] >= 2 and record["count"] < record["size"]
        and record["uid"] not in exclude
    ]


def _animal_total(player: Dict) -> int:
    in_enclosures = sum(record["count"] for record in player["enclosures"].values() if record["kind"] == "enclosure")
    return in_enclosures + sum(1 for animal in player["houses"] if animal)


# ---------------------------------------------------------------- setup

def _build_strip(rng) -> Dict[str, List[str]]:
    tiers = {
        tier: [entry["id"] for entry in DATA["enclosures"] if entry["tier"] == tier]
        for tier in ("lightest", "light", "dark", "darkest")
    }
    for ids in tiers.values():
        rng.shuffle(ids)
    if (len(tiers["lightest"]) != len(MID_SLOTS) or len(tiers["light"]) != len(PATCH_ZONES)
            or len(tiers["dark"]) != len(PATCH_ZONES) or len(tiers["darkest"]) != len(END_SLOTS)):
        raise ValueError("New York Zoo enclosure counts do not match the action strip")
    layers = {zone: [] for zone in PATCH_ZONES}
    for zone, tile in zip(MID_SLOTS, tiers["lightest"]):
        layers[zone].append(tile)
    for zone, tile in zip(PATCH_ZONES, tiers["light"]):
        layers[zone].append(tile)
    for zone, tile in zip(PATCH_ZONES, tiers["dark"]):
        layers[zone].append(tile)
    for zone, tile in zip(END_SLOTS, tiers["darkest"]):
        layers[zone].append(tile)
    return {str(zone): list(reversed(layers[zone])) for zone in PATCH_ZONES}


def _new_player(seat: int, count: int, variant: str) -> Dict:
    board = BOARDS[count][seat]
    houses = list(board["animals"]) + [None] * (board["houses"] - len(board["animals"]))
    return {
        "seat": seat,
        "cols": board["cols"],
        "rows": board["rows"],
        "filler": list(board["filler"]),
        "houses_total": board["houses"],
        "houses": houses,
        "grid": {},
        "enclosures": {},
        "next_uid": 1,
        "empty": len(_construction_cells(board)),
        "start_animals": list(board["animals"]),
        "setup_hand": [],
        "setup_placed": [],
        "setup_done": variant != "fast",
        "attractions": 0,
        "enclosures_scored": 0,
    }


def _deal_fast_setup(state: Dict, rng) -> None:
    removed = []
    for zone in PATCH_ZONES:
        stack = state["strip"][str(zone)]
        if stack:
            removed.append(stack.pop(0))
    darkest = [tile for tile in removed if ENCLOSURES[tile]["tier"] == "darkest"]
    dark = [tile for tile in removed if ENCLOSURES[tile]["tier"] == "dark"]
    rng.shuffle(darkest)
    rng.shuffle(dark)
    for index, player_id in enumerate(state["order"]):
        state["players"][player_id]["setup_hand"] = (
            darkest[index * 3:(index + 1) * 3] + dark[index * 3:(index + 1) * 3]
        )


def _fresh_turn(player_id: Optional[str]) -> Dict:
    return {
        "player": player_id,
        "stage": "move",
        "zone": None,
        "patch": None,
        "new_uid": None,
        "pending": [],
        "acquired": 0,
        "any": False,
        "added": {},
        "births": [],
        "breed_species": None,
        "breeders": [],
        "breeder": None,
        "bred": [],
        "offspring": 0,
        "completers": [],
    }


def _log(state: Dict, player_id: Optional[str], kind: str, text: str) -> None:
    state["log"].append({"player_id": player_id, "kind": kind, "text": text, "step": state["step"]})
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


# ---------------------------------------------------------------- strip

def _crossed_zones(old: int, new: int) -> List[int]:
    zones = []
    zone = old
    for _ in range(ZONE_COUNT):
        zone = zone % ZONE_COUNT + 1
        zones.append(zone)
        if zone == new:
            break
    return zones


def _zone_legal(state: Dict, player_id: str, zone: int) -> bool:
    player = state["players"][player_id]
    info = ZONES[zone]
    if info["type"] == "patch":
        stack = state["strip"][str(zone)]
        if not stack:
            return False
        if not legal_placements(player, ENCLOSURES[stack[0]]["mask"]):
            return False
        return bool(populate_sources(player))
    return any(animal_targets(player, species) for species in SPECIES)


def reachable_zones(state: Dict, player_id: str) -> List[Dict]:
    """Zones the elephant can reach, with step counts and crossed breeding lines."""
    move_max = MOVE_MAX[len(state["order"])]
    current = state["elephant"]
    out = []
    steps = 0
    scanned = 0
    zone = current
    while steps < move_max and scanned < ZONE_COUNT:
        zone = zone % ZONE_COUNT + 1
        scanned += 1
        info = ZONES[zone]
        if info["type"] == "patch" and not state["strip"][str(zone)]:
            continue
        steps += 1
        crossed = _crossed_zones(current, zone)
        out.append({
            "zone": zone,
            "steps": steps,
            "births": [BIRTH_LINES[item] for item in crossed if item in BIRTH_LINES],
            "legal": _zone_legal(state, player_id, zone),
        })
    return out


# ---------------------------------------------------------------- flow

def _order_from(state: Dict, start: str) -> List[str]:
    order = state["order"]
    index = order.index(start)
    return order[index:] + order[:index]


def _collect_full(state: Dict, player_id: str) -> List[Dict]:
    player = state["players"][player_id]
    out = []
    for record in player["enclosures"].values():
        if record["kind"] == "enclosure" and record["animal"] and record["count"] >= record["size"]:
            out.append({"player": player_id, "uid": record["uid"], "species": record["animal"]})
    return out


def _begin_resolution(state: Dict, item: Dict) -> None:
    player = state["players"][item["player"]]
    record = player["enclosures"][item["uid"]]
    record["animal"] = None
    record["count"] = 0
    state["turn"]["added"].pop(item["uid"], None)
    player["enclosures_scored"] += 1
    _log(state, item["player"], "full", f"a {record['size']}-cell enclosure is full and scored")
    if player["empty"] <= 0:
        _next(state)
        return
    state["resolution"] = item
    state["active"] = item["player"]
    state["phase"] = "keep_animal" if _free_houses(player) else "place_attraction"


def _next(state: Dict) -> None:
    """Drive the state machine to the next decision after an action."""
    if state["phase"] in ("final_review", "game_over"):
        return
    turn = state["turn"]
    if state["pending_full"]:
        _begin_resolution(state, state["pending_full"].pop(0))
        return
    state["resolution"] = None
    if turn["stage"] == "main":
        player = state["players"][turn["player"]]
        pending_ok = any(animal_targets(player, species, turn["added"]) for species in turn["pending"])
        any_ok = _any_option_open(state, turn["player"])
        if pending_ok or any_ok:
            state["phase"] = "acquire"
            state["active"] = turn["player"]
            return
        turn["pending"] = []
        turn["stage"] = "main_done"
    if turn["stage"] == "main_done":
        if turn["births"]:
            turn["breed_species"] = turn["births"].pop(0)
            turn["breeders"] = _order_from(state, turn["player"])
            turn["stage"] = "breed"
        else:
            _end_turn(state)
            return
    while True:
        if turn["stage"] == "bonus":
            player_id = turn["breeder"]
            if (len(state["order"]) in BONUS_BREEDING_PLAYERS and turn["offspring"] > 0
                    and bonus_targets(state["players"][player_id], turn["bred"])):
                state["phase"] = "bonus_breed"
                state["active"] = player_id
                return
            turn["stage"] = "breed"
        if turn["stage"] == "breed":
            while turn["breeders"]:
                player_id = turn["breeders"].pop(0)
                turn["breeder"] = player_id
                turn["bred"] = []
                turn["offspring"] = 0
                if breed_targets(state["players"][player_id], turn["breed_species"]):
                    state["phase"] = "breed"
                    state["active"] = player_id
                    return
            turn["breed_species"] = None
            turn["stage"] = "main_done"
            if turn["births"]:
                _next(state)
                return
            _end_turn(state)
            return
        return


def _any_option_open(state: Dict, player_id: str) -> bool:
    turn = state["turn"]
    if turn["acquired"] > 0 or turn["any"]:
        return False
    player = state["players"][player_id]
    return any(animal_targets(player, species, turn["added"]) for species in SPECIES)


def _begin_turn(state: Dict) -> None:
    player_id = state["order"][state["turn_index"]]
    state["turn"] = _fresh_turn(player_id)
    state["phase"] = "move"
    state["active"] = player_id
    state["resolution"] = None
    state["pending_full"] = []


def _end_turn(state: Dict) -> None:
    turn = state["turn"]
    if turn["completers"]:
        completers = list(turn["completers"])
        best = max(_animal_total(state["players"][pid]) for pid in completers)
        winners = [pid for pid in completers if _animal_total(state["players"][pid]) == best]
        _end_game(state, "breeding", winners)
        return
    count = len(state["order"])
    state["turn_index"] = (state["turn_index"] + 1) % count
    if state["turn_index"] == 0:
        state["round"] += 1
    _begin_turn(state)


def _advance_setup(state: Dict) -> None:
    pending = [pid for pid in state["order"] if not state["players"][pid]["setup_done"]]
    if not pending:
        recap = {}
        for pid in state["order"]:
            player = state["players"][pid]
            records = [player["enclosures"][uid] for uid in player["setup_placed"] if uid in player["enclosures"]]
            recap[pid] = {
                "enclosures": len(records),
                "cells": sum(record["size"] for record in records),
                "left": len(player["setup_hand"]),
            }
        state["setup_recap"] = recap
        for pid in state["order"]:
            item = recap[pid]
            _log(state, pid, "setup_done",
                 f"finished the starting layout: {item['enclosures']} enclosures covering {item['cells']} cells")
        state["turn_index"] = 0
        _begin_turn(state)
    else:
        state["active"] = pending[0]


def _summary(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    total_cells = len(_construction_cells(player))
    enclosure_animals = sum(
        record["count"] for record in player["enclosures"].values() if record["kind"] == "enclosure"
    )
    house_animals = sum(1 for animal in player["houses"] if animal)
    return {
        "empty": player["empty"],
        "penalty": -player["empty"],
        "covered": total_cells - player["empty"],
        "total_cells": total_cells,
        "animals": enclosure_animals + house_animals,
        "enclosure_animals": enclosure_animals,
        "house_animals": house_animals,
        "attractions": player["attractions"],
        "enclosures_scored": player["enclosures_scored"],
        "rank": 0,
    }


def _ranking(state: Dict) -> Dict[str, int]:
    rows = sorted(
        state["order"],
        key=lambda pid: (state["players"][pid]["empty"], -_animal_total(state["players"][pid])),
    )
    ranks: Dict[str, int] = {}
    previous = None
    rank = 0
    for index, player_id in enumerate(rows):
        key = (state["players"][player_id]["empty"], _animal_total(state["players"][player_id]))
        if key != previous:
            rank = index + 1
            previous = key
        ranks[player_id] = rank
    return ranks


def _end_game(state: Dict, reason: str, winners: Optional[List[str]]) -> None:
    state["phase"] = "final_review"
    state["active"] = None
    state["ready"] = []
    state["end_reason"] = reason
    state["summary"] = {pid: _summary(state, pid) for pid in state["order"]}
    ranks = _ranking(state)
    for player_id, rank in ranks.items():
        state["summary"][player_id]["rank"] = rank
    if not winners:
        top = min(ranks.values())
        winners = [pid for pid, rank in ranks.items() if rank == top]
    state["winners"] = list(winners)
    _log(state, None, "end", f"game over ({reason})")


# ---------------------------------------------------------------- actions

def _fields(action: Dict, required, optional=()) -> bool:
    keys = set(action) - {"type", "step"}
    return set(required) <= keys and keys <= set(required) | set(optional)


def _source_key(source: Dict):
    if source.get("kind") == "house":
        return ("house", source.get("index"))
    return ("enclosure", source.get("uid"))


def _handle_move(state: Dict, pid: str, action: Dict):
    if not _fields(action, {"zone"}):
        return "Invalid action fields"
    zone = action["zone"]
    option = next((item for item in reachable_zones(state, pid) if item["zone"] == zone), None)
    if option is None:
        return "The elephant cannot reach that space"
    if not option["legal"]:
        return "You cannot use that space right now"
    turn = _fresh_turn(pid)
    turn.update({"stage": "main", "zone": zone, "births": list(option["births"])})
    state["turn"] = turn
    state["elephant"] = zone
    state["passes"] = 0
    state["resolution"] = None
    state["pending_full"] = []
    state["active"] = pid
    info = ZONES[zone]
    if info["type"] == "patch":
        turn["patch"] = state["strip"][str(zone)].pop(0)
        state["phase"] = "place_enclosure"
        _log(state, pid, "move", f"moved to zone {zone} and took a {ENCLOSURES[turn['patch']]['size']}-cell enclosure")
    else:
        turn["pending"] = list(info["animals"])
        state["phase"] = "acquire"
        _log(state, pid, "move", f"moved to zone {zone} for animals")
    return None


def _handle_pass(state: Dict, pid: str, action: Dict):
    if not _fields(action, set()):
        return "Invalid action fields"
    _log(state, pid, "pass", "no legal move, passing the turn")
    state["passes"] = state.get("passes", 0) + 1
    if state["passes"] >= len(state["order"]):
        _end_game(state, "stalled", None)
    else:
        _end_turn(state)
    return None


def _handle_place_enclosure(state: Dict, pid: str, action: Dict):
    if not _fields(action, {"row", "col", "rotation", "flip"}):
        return "Invalid action fields"
    turn = state["turn"]
    player = state["players"][pid]
    tile = turn["patch"]
    if not tile or tile not in ENCLOSURES:
        return "No enclosure tile to place"
    mask = ENCLOSURES[tile]["mask"]
    row, col, rotation, flip = action["row"], action["col"], action["rotation"], action["flip"]
    if not can_place_tile(player, mask, row, col, rotation, flip):
        return "That tile does not fit there"
    record = _add_tile(player, "enclosure", tile, placement_cells(mask, row, col, rotation, flip), "main")
    turn["new_uid"] = record["uid"]
    turn["patch"] = None
    _log(state, pid, "place", f"placed a {record['size']}-cell enclosure")
    if player["empty"] == 0:
        _end_game(state, "main_action", [pid])
        return None
    state["phase"] = "populate"
    state["active"] = pid
    return None


def _handle_populate(state: Dict, pid: str, action: Dict):
    if not _fields(action, {"sources"}):
        return "Invalid action fields"
    turn = state["turn"]
    player = state["players"][pid]
    sources = action["sources"]
    if not isinstance(sources, list) or not 1 <= len(sources) <= MAX_ANIMALS_PER_ENCLOSURE:
        return "Place 1 or 2 animals in the new enclosure"
    if not turn["new_uid"] or turn["new_uid"] not in player["enclosures"]:
        return "No new enclosure to fill"
    available = {_source_key(source): source for source in populate_sources(player)}
    species = None
    seen = set()
    resolved = []
    for source in sources:
        if not isinstance(source, dict):
            return "Invalid animal source"
        key = _source_key(source)
        if key in seen:
            return "Choose each animal only once"
        seen.add(key)
        entry = available.get(key)
        if entry is None:
            return "That animal cannot be moved"
        if species is None:
            species = entry["animal"]
        elif entry["animal"] != species:
            return "Both animals must be the same species"
        resolved.append(source)
    record = player["enclosures"][turn["new_uid"]]
    for source in resolved:
        if source["kind"] == "house":
            player["houses"][source["index"]] = None
        else:
            player["enclosures"][source["uid"]]["count"] -= 1
    record["animal"] = species
    record["count"] = len(resolved)
    turn["added"][record["uid"]] = len(resolved)
    turn["new_uid"] = None
    turn["stage"] = "main_done"
    _log(state, pid, "populate", f"put {len(resolved)} {species} into the new enclosure")
    state["pending_full"] = _collect_full(state, pid)
    _next(state)
    return None


def _acquire_plan(state: Dict, pid: str, action: Dict, any_mode: bool):
    turn = state["turn"]
    player = state["players"][pid]
    species = action.get("animal")
    if species not in SPECIES:
        return None, "Unknown animal"
    if any_mode:
        if turn["acquired"] > 0 or turn["any"]:
            return None, "The single-animal option is no longer available"
    elif species not in turn["pending"]:
        return None, "That animal is not shown on this space"
    target = action.get("target")
    if not _target_ok(player, species, target, turn["added"]):
        return None, "That target is not legal"
    house = action.get("house")
    if house is not None:
        if target["kind"] != "enclosure":
            return None, "A house animal can only follow into an enclosure"
        record = player["enclosures"][target["uid"]]
        if (type(house) is not int or not 0 <= house < len(player["houses"])
                or player["houses"][house] != species):
            return None, "That house does not hold this animal"
        if turn["added"].get(record["uid"], 0) > 0 or record["count"] + 2 > record["size"]:
            return None, "No room for a second animal from a house"
    return {"species": species, "target": target, "house": house}, None


def _handle_acquire(state: Dict, pid: str, action: Dict, any_mode: bool = False):
    if not _fields(action, {"animal", "target"}, {"house"}):
        return "Invalid action fields"
    turn = state["turn"]
    player = state["players"][pid]
    plan, error = _acquire_plan(state, pid, action, any_mode)
    if error:
        return error
    species, target, house = plan["species"], plan["target"], plan["house"]
    if any_mode:
        turn["any"] = True
        turn["pending"] = []
    else:
        turn["pending"].remove(species)
        turn["acquired"] += 1
    if target["kind"] == "house":
        player["houses"][target["index"]] = species
    else:
        record = player["enclosures"][target["uid"]]
        if record["animal"] is None:
            record["animal"] = species
        record["count"] += 1
        turn["added"][record["uid"]] = turn["added"].get(record["uid"], 0) + 1
        if house is not None:
            player["houses"][house] = None
            record["count"] += 1
            turn["added"][record["uid"]] += 1
    _log(state, pid, "acquire", f"placed {species}" + (" with a house animal" if house is not None else ""))
    state["pending_full"] = _collect_full(state, pid)
    _next(state)
    return None


def _handle_keep_animal(state: Dict, pid: str, action: Dict):
    if not _fields(action, {"house"}):
        return "Invalid action fields"
    item = state["resolution"]
    if not item:
        return "Nothing to keep"
    player = state["players"][pid]
    house = action["house"]
    if house is not None:
        if type(house) is not int or not 0 <= house < len(player["houses"]) or player["houses"][house] is not None:
            return "Choose an empty house"
        player["houses"][house] = item["species"]
        _log(state, pid, "keep", f"kept 1 {item['species']} in a house")
    state["phase"] = "place_attraction"
    state["active"] = pid
    return None


def _handle_place_attraction(state: Dict, pid: str, action: Dict):
    if not _fields(action, {"attraction", "row", "col", "rotation", "flip"}):
        return "Invalid action fields"
    item = state["resolution"]
    if not item:
        return "No attraction to place"
    player = state["players"][pid]
    attraction_id = action["attraction"]
    attraction = ATTRACTIONS.get(attraction_id)
    if not attraction:
        return "Unknown attraction"
    left = state["market"].get(attraction_id)
    if left is not None and left <= 0:
        return "That attraction is already taken"
    row, col, rotation, flip = action["row"], action["col"], action["rotation"], action["flip"]
    if not can_place_tile(player, attraction["mask"], row, col, rotation, flip):
        return "That attraction does not fit there"
    _add_tile(player, "attraction", attraction_id,
              placement_cells(attraction["mask"], row, col, rotation, flip), "attraction")
    if left is not None:
        state["market"][attraction_id] = left - 1
    player["attractions"] += 1
    state["resolution"] = None
    _log(state, pid, "attraction", f"placed a {attraction['size']}-cell attraction")
    turn = state["turn"]
    if player["empty"] == 0:
        if turn["stage"] in ("main", "main_done") and pid == turn["player"]:
            _end_game(state, "main_action", [pid])
            return None
        if pid not in turn["completers"]:
            turn["completers"].append(pid)
    _next(state)
    return None


def _handle_breed(state: Dict, pid: str, action: Dict):
    if not _fields(action, {"picks"}):
        return "Invalid action fields"
    turn = state["turn"]
    player = state["players"][pid]
    picks = action["picks"]
    if not isinstance(picks, list) or len(picks) > BREED_ENCLOSURES:
        return "Choose at most 2 enclosures"
    species = turn["breed_species"]
    eligible = set(breed_targets(player, species))
    seen = set()
    used_houses = set()
    plan = []
    for pick in picks:
        if not isinstance(pick, dict):
            return "Invalid breeding choice"
        uid = pick.get("uid")
        if uid not in eligible or uid in seen:
            return "That enclosure cannot breed"
        seen.add(uid)
        record = player["enclosures"][uid]
        house = pick.get("house")
        if house is not None:
            if (type(house) is not int or not 0 <= house < len(player["houses"])
                    or player["houses"][house] != species):
                return "That house does not hold this animal"
            if record["count"] + 2 > record["size"]:
                return "No room for a house animal"
            if house in used_houses:
                return "Each house animal can be used once"
            used_houses.add(house)
        plan.append((uid, house))
    for uid, house in plan:
        record = player["enclosures"][uid]
        record["count"] += 1
        if house is not None:
            player["houses"][house] = None
            record["count"] += 1
    turn["bred"] = [uid for uid, _ in plan]
    turn["offspring"] = len(plan)
    turn["stage"] = "bonus" if plan and len(state["order"]) in BONUS_BREEDING_PLAYERS else "breed"
    _log(state, pid, "breed", f"bred {species} in {len(plan)} enclosure(s)")
    state["pending_full"] = _collect_full(state, pid)
    _next(state)
    return None


def _handle_bonus_breed(state: Dict, pid: str, action: Dict):
    if not _fields(action, {"uid"}, {"house"}):
        return "Invalid action fields"
    turn = state["turn"]
    player = state["players"][pid]
    uid = action["uid"]
    if uid is None:
        turn["stage"] = "breed"
        _log(state, pid, "bonus", "skipped the bonus breeding")
        _next(state)
        return None
    if uid not in bonus_targets(player, turn["bred"]):
        return "That enclosure cannot breed"
    record = player["enclosures"][uid]
    species = record["animal"]
    house = action.get("house")
    if house is not None:
        if (type(house) is not int or not 0 <= house < len(player["houses"])
                or player["houses"][house] != species):
            return "That house does not hold this animal"
        if record["count"] + 2 > record["size"]:
            return "No room for a house animal"
    record["count"] += 1
    if house is not None:
        player["houses"][house] = None
        record["count"] += 1
    turn["stage"] = "breed"
    _log(state, pid, "bonus", "bonus breeding in one more enclosure")
    state["pending_full"] = _collect_full(state, pid)
    _next(state)
    return None


def _handle_setup_place(state: Dict, pid: str, action: Dict):
    if not _fields(action, {"patch", "row", "col", "rotation", "flip"}):
        return "Invalid action fields"
    player = state["players"][pid]
    tile = action["patch"]
    if tile not in player["setup_hand"]:
        return "That enclosure is not in your hand"
    mask = ENCLOSURES[tile]["mask"]
    row, col, rotation, flip = action["row"], action["col"], action["rotation"], action["flip"]
    if not can_place_tile(player, mask, row, col, rotation, flip):
        return "That tile does not fit there"
    record = _add_tile(player, "enclosure", tile, placement_cells(mask, row, col, rotation, flip), "setup")
    player["setup_hand"].remove(tile)
    player["setup_placed"].append(record["uid"])
    if not player["setup_hand"]:
        player["setup_done"] = True
    _log(state, pid, "setup", f"placed a {ENCLOSURES[tile]['size']}-cell starting enclosure")
    _advance_setup(state)
    return None


def _handle_setup_reset(state: Dict, pid: str, action: Dict):
    if not _fields(action, set()):
        return "Invalid action fields"
    player = state["players"][pid]
    for uid in player["setup_placed"]:
        record = player["enclosures"].pop(uid, None)
        if record:
            player["setup_hand"].append(record["tile"])
    player["setup_placed"] = []
    _rebuild_grid(player)
    state["active"] = pid
    return None


def _handle_setup_done(state: Dict, pid: str, action: Dict):
    if not _fields(action, set()):
        return "Invalid action fields"
    player = state["players"][pid]
    if any(legal_placements(player, ENCLOSURES[tile]["mask"]) for tile in player["setup_hand"]):
        return "Place the remaining enclosures first"
    player["setup_done"] = True
    _advance_setup(state)
    return None


def _handle_confirm_end(state: Dict, pid: str, action: Dict):
    if not _fields(action, set()):
        return "Invalid action fields"
    if pid not in state["ready"]:
        state["ready"].append(pid)
    if len(state["ready"]) >= len(state["order"]):
        state["phase"] = "game_over"
        state["game_over"] = True
    return None


HANDLERS = {
    "move": _handle_move,
    "pass": _handle_pass,
    "place_enclosure": _handle_place_enclosure,
    "populate": _handle_populate,
    "acquire": lambda state, pid, action: _handle_acquire(state, pid, action, False),
    "acquire_any": lambda state, pid, action: _handle_acquire(state, pid, action, True),
    "keep_animal": _handle_keep_animal,
    "place_attraction": _handle_place_attraction,
    "breed": _handle_breed,
    "bonus_breed": _handle_bonus_breed,
    "setup_place": _handle_setup_place,
    "setup_reset": _handle_setup_reset,
    "setup_done": _handle_setup_done,
    "confirm_end": _handle_confirm_end,
}


# ---------------------------------------------------------------- views

def _cells_list(mask: str) -> List[List[int]]:
    return [[row, col] for row, col in mask_cells(mask)]


def _static_view() -> Dict:
    return {
        "species": copy.deepcopy(DATA["species"]),
        "zones": copy.deepcopy(DATA["strip"]["zones"]),
        "birth_lines": copy.deepcopy(DATA["strip"]["birth_lines"]),
        "start_zone": START_ZONE,
        "strip_columns": DATA["strip"]["columns"],
        "strip_rows": DATA["strip"]["rows"],
        "enclosures": {
            entry["id"]: {"size": entry["size"], "tier": entry["tier"], "cells": _cells_list(entry["mask"])}
            for entry in DATA["enclosures"]
        },
        "attractions": {
            entry["id"]: {
                "size": entry["size"], "cells": _cells_list(entry["mask"]),
                "name_en": entry["name_en"], "name_zh": entry["name_zh"],
            }
            for entry in DATA["attractions"]
        },
        "rules": {
            "move_max": {str(count): value for count, value in MOVE_MAX.items()},
            "bonus_breeding_players": sorted(BONUS_BREEDING_PLAYERS),
            "max_animals_per_enclosure": MAX_ANIMALS_PER_ENCLOSURE,
            "breed_enclosures": BREED_ENCLOSURES,
        },
    }


def _market_view(state: Dict) -> List[Dict]:
    out = []
    for entry in DATA["attractions"]:
        out.append({
            "id": entry["id"],
            "size": entry["size"],
            "left": state["market"].get(entry["id"]),
            "cells": _cells_list(entry["mask"]),
            "name_en": entry["name_en"],
            "name_zh": entry["name_zh"],
        })
    return out


def _options(state: Dict, viewer_id: str) -> Dict:
    phase = state["phase"]
    if phase in ("final_review", "game_over") or viewer_id not in state["players"]:
        return {}
    player = state["players"][viewer_id]
    turn = state["turn"]
    if phase == "setup":
        if player["setup_done"]:
            return {}
        return {
            "hand": [
                {"id": tile, "size": ENCLOSURES[tile]["size"], "cells": _cells_list(ENCLOSURES[tile]["mask"])}
                for tile in player["setup_hand"]
            ],
            "placed": len(player["setup_placed"]),
        }
    if state["active"] != viewer_id:
        return {}
    if phase == "move":
        return {"zones": reachable_zones(state, viewer_id)}
    if phase == "place_enclosure":
        tile = turn["patch"]
        if not tile:
            return {}
        return {"tile": {"id": tile, "size": ENCLOSURES[tile]["size"], "cells": _cells_list(ENCLOSURES[tile]["mask"])}}
    if phase == "populate":
        return {"sources": populate_sources(player), "new_uid": turn["new_uid"]}
    if phase == "acquire":
        return {
            "pending": list(turn["pending"]),
            "acquired": turn["acquired"],
            "any_open": _any_option_open(state, viewer_id),
            "targets": {species: animal_targets(player, species, turn["added"]) for species in SPECIES},
            "house_supplement": {
                species: [index for index, animal in enumerate(player["houses"]) if animal == species]
                for species in SPECIES
            },
        }
    if phase == "keep_animal":
        item = state["resolution"] or {}
        return {"houses": _free_houses(player), "species": item.get("species")}
    if phase == "place_attraction":
        return {"market": _market_view(state)}
    if phase == "breed":
        species = turn["breed_species"]
        return {
            "species": species,
            "targets": breed_targets(player, species),
            "houses": [index for index, animal in enumerate(player["houses"]) if animal == species],
        }
    if phase == "bonus_breed":
        return {"targets": bonus_targets(player, turn["bred"])}
    return {}


# ---------------------------------------------------------------- bot

_PENALTY = {1: 34, 2: 20, 3: 12, 4: 7, 5: 4, 6: 2}
_NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1))


def _component_penalty(free: set, placed) -> int:
    remaining = free - set(placed)
    penalty = 0
    while remaining:
        stack = [remaining.pop()]
        size = 0
        while stack:
            row, col = stack.pop()
            size += 1
            for dr, dc in _NEIGHBOURS:
                cell = (row + dr, col + dc)
                if cell in remaining:
                    remaining.discard(cell)
                    stack.append(cell)
        penalty += _PENALTY.get(size, 1)
    return penalty


def _best_placement(player: Dict, mask: str, top_k: int = 10):
    """Best (score, placement) for a tile, favouring big, tight, hole-free fits."""
    free = _free_cells(player)
    candidates = []
    for rotation, flip, shape in all_orientations(mask):
        height = max(row for row, _ in shape) + 1
        width = max(col for _, col in shape) + 1
        size = len(shape)
        for row in range(player["rows"] - height + 1):
            for col in range(player["cols"] - width + 1):
                cells = [(row + dr, col + dc) for dr, dc in shape]
                if not all(cell in free for cell in cells):
                    continue
                contact = 0
                for cell_row, cell_col in cells:
                    for dr, dc in _NEIGHBOURS:
                        if (cell_row + dr, cell_col + dc) not in free:
                            contact += 1
                candidates.append((14 * size + 4 * contact, row, col, rotation, flip, cells))
    candidates.sort(key=lambda item: item[0], reverse=True)
    best = None
    for score, row, col, rotation, flip, cells in candidates[:top_k]:
        total = score - _component_penalty(free, cells)
        if best is None or total > best[0]:
            best = (total, {"row": row, "col": col, "rotation": rotation, "flip": flip})
    return best


def _best_target(player: Dict, species: str, added: Dict):
    best = None
    for target in animal_targets(player, species, added):
        house = None
        amount = 1
        if target["kind"] == "house":
            value = 16.0
        else:
            record = player["enclosures"][target["uid"]]
            if record["count"] == 0:
                value = 24.0 + max(0, 6 - record["size"])
            else:
                value = 30.0 + 20.0 * record["count"] / record["size"]
            if added.get(record["uid"], 0) == 0 and record["count"] + 2 <= record["size"]:
                for index, animal in enumerate(player["houses"]):
                    if animal == species:
                        house = index
                        value += 12.0
                        amount = 2
                        break
        if best is None or value > best["value"]:
            best = {"value": value, "target": target, "house": house, "amount": amount, "species": species}
    return best


def _breed_value(player: Dict, species: str) -> float:
    targets = breed_targets(player, species)
    if not targets:
        return 0.0
    value = 18.0 * min(2, len(targets))
    if species in player["houses"]:
        value += 8.0
    return value


def _bot_zone(state: Dict, pid: str):
    player = state["players"][pid]
    best = None
    for option in reachable_zones(state, pid):
        if not option["legal"]:
            continue
        zone = option["zone"]
        info = ZONES[zone]
        if info["type"] == "patch":
            tile = state["strip"][str(zone)][0]
            candidate = _best_placement(player, ENCLOSURES[tile]["mask"])
            if candidate is None:
                continue
            value = 40.0 + candidate[0]
            if player["empty"] - ENCLOSURES[tile]["size"] <= 0:
                value += 500.0
        else:
            added: Dict[str, int] = {}
            pair = 0.0
            for species in info["animals"]:
                choice = _best_target(player, species, added)
                if choice is None:
                    pair -= 20.0
                else:
                    pair += choice["value"]
                    if choice["target"]["kind"] == "enclosure":
                        uid = choice["target"]["uid"]
                        added[uid] = added.get(uid, 0) + choice["amount"]
            single = max(
                (_best_target(player, species, {}) for species in SPECIES),
                key=lambda item: item["value"] if item else -999.0,
                default=None,
            )
            value = 30.0 + max(pair, single["value"] if single else -50.0)
        for species in option["births"]:
            value += _breed_value(player, species)
        value += random.random() * 0.5
        if best is None or value > best[0]:
            best = (value, zone)
    return best[1] if best else None


def _bot_populate(player: Dict):
    grouped: Dict[str, List[Dict]] = {}
    for source in populate_sources(player):
        grouped.setdefault(source["animal"], []).append(source)
    best = None
    for species, sources in grouped.items():
        houses = [source for source in sources if source["kind"] == "house"]
        fences = sorted(
            [source for source in sources if source["kind"] == "enclosure"],
            key=lambda source: -player["enclosures"][source["uid"]]["count"],
        )
        chosen = (houses + fences)[:MAX_ANIMALS_PER_ENCLOSURE]
        value = 10 * len(chosen) + 4 * len(houses) + 2 * len(sources)
        if best is None or value > best[0]:
            payload = [
                {"kind": "house", "index": source["index"]} if source["kind"] == "house"
                else {"kind": "enclosure", "uid": source["uid"]}
                for source in chosen
            ]
            best = (value, payload)
    return best[1] if best else None


def _bot_pick_enclosures(player: Dict, targets: List[str], species: str, limit: int) -> List[Dict]:
    ranked = sorted(
        targets,
        key=lambda uid: -(player["enclosures"][uid]["count"] / max(1, player["enclosures"][uid]["size"])),
    )
    picks = []
    used = set()
    for uid in ranked[:limit]:
        record = player["enclosures"][uid]
        house = None
        if record["count"] + 2 <= record["size"]:
            for index, animal in enumerate(player["houses"]):
                if animal == species and index not in used:
                    house = index
                    used.add(index)
                    break
        picks.append({"uid": uid, "house": house})
    return picks


def _bot_attraction(state: Dict, player: Dict):
    best = None
    for entry in _market_view(state):
        left = entry["left"]
        if left is not None and left <= 0:
            continue
        attraction = ATTRACTIONS[entry["id"]]
        candidate = _best_placement(player, attraction["mask"])
        if candidate is None:
            continue
        value = candidate[0] + 6 * attraction["size"]
        if best is None or value > best[0]:
            best = (value, {"attraction": entry["id"], **candidate[1]})
    return best[1] if best else None


def _bot_acquire(state: Dict, pid: str):
    turn = state["turn"]
    player = state["players"][pid]
    added = dict(turn["added"])
    pair_value = 0.0
    first = None
    for species in turn["pending"]:
        choice = _best_target(player, species, added)
        if choice is None:
            pair_value -= 20.0
            continue
        pair_value += choice["value"]
        if choice["target"]["kind"] == "enclosure":
            uid = choice["target"]["uid"]
            added[uid] = added.get(uid, 0) + choice["amount"]
        if first is None:
            first = {"type": "acquire", "animal": species, "target": choice["target"], "house": choice["house"]}
    if turn["acquired"] == 0 and not turn["any"]:
        single = max(
            (_best_target(player, species, turn["added"]) for species in SPECIES),
            key=lambda item: item["value"] if item else -999.0,
            default=None,
        )
        if single and single["value"] > pair_value:
            return {
                "type": "acquire_any", "animal": single["species"],
                "target": single["target"], "house": single["house"],
            }
    return first


class NewYorkZooGame:
    game_id = "new_york_zoo"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 5
    supported_player_counts = [2, 3, 4, 5]

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Invalid New York Zoo configuration")
        count = len(players)
        if not 2 <= count <= 5:
            raise ValueError("New York Zoo needs 2–5 players")
        player_ids = [player["player_id"] for player in players]
        if len(set(player_ids)) != count:
            raise ValueError("Players must be distinct")
        variant = config.get("variant", "standard")
        if variant == "fast" and count != 2:
            variant = "standard"
        seed = config.get("seed")
        rng = random.Random(seed) if seed is not None else random.Random()
        state = {
            "game_id": "new_york_zoo",
            "config": {"variant": variant},
            "variant": variant,
            "seed": seed,
            "step": 0,
            "phase": "setup" if variant == "fast" else "move",
            "order": list(player_ids),
            "player_meta": copy.deepcopy(players),
            "players": {pid: _new_player(index + 1, count, variant) for index, pid in enumerate(player_ids)},
            "turn_index": 0,
            "round": 1,
            "active": player_ids[0],
            "elephant": START_ZONE,
            "strip": _build_strip(rng),
            "market": {entry["id"]: entry["count"] for entry in DATA["attractions"]},
            "turn": _fresh_turn(player_ids[0]),
            "pending_full": [],
            "resolution": None,
            "passes": 0,
            "setup_recap": {},
            "log": [],
            "ready": [],
            "summary": None,
            "winners": [],
            "end_reason": None,
            "game_over": False,
        }
        if variant == "fast":
            _deal_fast_setup(state, rng)
            _advance_setup(state)
        return state

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        return state.get("active")

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        phase = state["phase"]
        player = state["players"][player_id]
        if phase == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if phase == "game_over":
            return []
        if phase == "setup":
            if player["setup_done"]:
                return []
            actions = []
            if any(legal_placements(player, ENCLOSURES[tile]["mask"]) for tile in player["setup_hand"]):
                actions.append("setup_place")
            if player["setup_placed"]:
                actions.append("setup_reset")
            actions.append("setup_done")
            return actions
        if state["active"] != player_id:
            return []
        if phase == "move":
            return ["move"] if any(option["legal"] for option in reachable_zones(state, player_id)) else ["pass"]
        if phase == "acquire":
            actions = []
            if any(animal_targets(player, species, state["turn"]["added"]) for species in state["turn"]["pending"]):
                actions.append("acquire")
            if _any_option_open(state, player_id):
                actions.append("acquire_any")
            return actions
        if phase in ("place_enclosure", "populate", "keep_animal", "place_attraction", "breed", "bonus_breed"):
            return [phase]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng=None):
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        # Setup is simultaneous: another player's action may advance the shared
        # step while this player is still deciding, so only the legality check
        # applies there. Every other phase keeps the strict step guard.
        simultaneous = state.get("phase") == "setup"
        stale = not simultaneous and action["step"] != state["step"]
        if stale or kind not in NewYorkZooGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        error = HANDLERS[kind](state, player_id, action)
        if error:
            return [], error
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        active = state.get("active")
        phase = state["phase"]
        order = state["order"]
        rows = []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            row = {**copy.deepcopy(meta)}
            row.update({
                "seat": player["seat"],
                "cols": player["cols"],
                "rows": player["rows"],
                "filler": list(player["filler"]),
                "houses": list(player["houses"]),
                "houses_total": player["houses_total"],
                "grid": dict(player["grid"]),
                "enclosures": copy.deepcopy(player["enclosures"]),
                "empty": player["empty"],
                "total_cells": len(_construction_cells(player)),
                "attractions": player["attractions"],
                "enclosures_scored": player["enclosures_scored"],
                "animals": _animal_total(player),
                "setup_hand": list(player["setup_hand"]),
                "setup_done": player["setup_done"],
                "ready": player_id in state["ready"],
                "active": player_id == active,
            })
            rows.append(row)
        return {
            "game_id": state["game_id"],
            "variant": state["variant"],
            "phase": phase,
            "step": state["step"],
            "you": viewer_id,
            "active": active,
            "order": list(order),
            "turn_index": state["turn_index"],
            "round": state["round"],
            "legal_actions": NewYorkZooGame.get_legal_actions(state, viewer_id),
            "elephant": state["elephant"],
            "move_max": MOVE_MAX[len(order)],
            "strip": {
                zone: {"tiles": list(stack), "count": len(stack), "top": stack[0] if stack else None}
                for zone, stack in state["strip"].items()
            },
            "market": _market_view(state),
            "turn": copy.deepcopy(state["turn"]),
            "resolution": copy.deepcopy(state["resolution"]),
            "reach": reachable_zones(state, active) if phase == "move" and active else [],
            "options": _options(state, viewer_id),
            "ready": list(state["ready"]),
            "summary": copy.deepcopy(state["summary"]),
            "setup_recap": copy.deepcopy(state.get("setup_recap", {})),
            "winners": list(state["winners"]),
            "end_reason": state["end_reason"],
            "game_over": state["game_over"],
            "log": copy.deepcopy(state["log"]),
            "players": rows,
            "static": _static_view(),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = NewYorkZooGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        step = state["step"]
        if "confirm_end" in legal:
            return {"type": "confirm_end", "step": step}
        player = state["players"][bot_id]
        phase = state["phase"]
        turn = state["turn"]
        if phase == "setup":
            best = None
            for tile in player["setup_hand"]:
                candidate = _best_placement(player, ENCLOSURES[tile]["mask"])
                if candidate and (best is None or candidate[0] > best[0]):
                    best = (candidate[0], tile, candidate[1])
            if best and "setup_place" in legal:
                return {"type": "setup_place", "step": step, "patch": best[1], **best[2]}
            return {"type": "setup_done", "step": step}
        if "move" in legal:
            zone = _bot_zone(state, bot_id)
            if zone is not None:
                return {"type": "move", "step": step, "zone": zone}
        if "pass" in legal:
            return {"type": "pass", "step": step}
        if phase == "place_enclosure" and turn["patch"]:
            candidate = _best_placement(player, ENCLOSURES[turn["patch"]]["mask"])
            if candidate:
                return {"type": "place_enclosure", "step": step, **candidate[1]}
        if phase == "populate":
            sources = _bot_populate(player)
            if sources:
                return {"type": "populate", "step": step, "sources": sources}
        if phase == "acquire":
            action = _bot_acquire(state, bot_id)
            if action:
                return {**action, "step": step}
        if phase == "keep_animal":
            houses = _free_houses(player)
            return {"type": "keep_animal", "step": step, "house": houses[0] if houses else None}
        if phase == "place_attraction":
            choice = _bot_attraction(state, player)
            if choice:
                return {"type": "place_attraction", "step": step, **choice}
        if phase == "breed":
            species = turn["breed_species"]
            picks = _bot_pick_enclosures(player, breed_targets(player, species), species, BREED_ENCLOSURES)
            return {"type": "breed", "step": step, "picks": picks}
        if phase == "bonus_breed":
            targets = bonus_targets(player, turn["bred"])
            if not targets:
                return {"type": "bonus_breed", "step": step, "uid": None}
            ranked = sorted(
                targets,
                key=lambda uid: -(player["enclosures"][uid]["count"] / max(1, player["enclosures"][uid]["size"])),
            )
            uid = ranked[0]
            record = player["enclosures"][uid]
            house = None
            if record["count"] + 2 <= record["size"]:
                for index, animal in enumerate(player["houses"]):
                    if animal == record["animal"]:
                        house = index
                        break
            return {"type": "bonus_breed", "step": step, "uid": uid, "house": house}
        return None

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
