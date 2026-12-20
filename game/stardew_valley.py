"""Stardew Valley: The Board Game — cooperative worker-placement adaptation.

Implements the core loop of the official board game (Cole Medeiros /
ConcernedApe): four seasons of season cards, a shared valley board with seven
locations, two actions per turn with one optional move (foraging along the
path), crops, fishing, the mine, animals and buildings, villagers and hearts,
the museum, Grandpa's Goals and the Community Center bundles.

Deviations from the printed rules are documented in designs/task252.md:
- the planning phase is merged into the turn (start anywhere, two actions, one
  optional move in between);
- gold and hearts are shared, inventories are per player;
- card pools are smaller than the printed game;
- profession upgrades are capped at three with no discard.
"""

from __future__ import annotations

import copy
import json
import os
import random
import secrets
from typing import Any, Dict, List, Optional, Tuple

from game.server_hooks import GameServerHooks

GAME_ID = "stardew_valley"
SEASONS: Tuple[str, ...] = ("spring", "summer", "fall", "winter")
LENGTHS = ("standard", "short")
DIFFICULTIES = ("sprout", "honest", "artisan")
FIELD_SLOTS = 5
RED_SLOTS = (0, 1, 2)
GREEN_SLOTS = (2, 3, 4)
FISH_SLOTS = 5
MINE_BOTTOM = 12
BASE_CAPACITY = 6
MAX_UPGRADES = 3
MUSEUM_COLS = 2
MUSEUM_ROWS = 4
START_GOLD = 3
LOG_LIMIT = 160

_DATA: Optional[Dict[str, Any]] = None
_CATALOG: Optional[Dict[str, Any]] = None


def _data() -> Dict[str, Any]:
    global _DATA
    if _DATA is None:
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                            "assets", "stardew_valley", "data.json")
        with open(path, "r", encoding="utf-8") as handle:
            _DATA = json.load(handle)
    return _DATA


def _catalog() -> Dict[str, Any]:
    global _CATALOG
    if _CATALOG is None:
        data = _data()
        _CATALOG = {
            "locations": data["locations"],
            "edges": data["edges"],
            "actions": data["actions"],
            "tools": data["tools"],
            "professions": data["professions"],
            "resources": data["resources"],
            "items": data["items"],
            "epic_items": data["epic_items"],
            "upgrades": data["upgrades"],
            "villagers": {entry["id"]: entry for entry in data["villagers"]},
            "goals": {entry["id"]: entry for entry in data["goals"]},
            "rooms": {entry["id"]: entry for entry in data["bundle_rooms"]},
            "joja": {entry["id"]: entry for entry in data["joja_tiles"]},
            "animals": data["animals"],
            "buildings": data["buildings"],
            "mine_rewards": data["mine_rewards"],
            "die_faces": data["die_faces"],
            "face_icons": data["face_icons"],
            "animal_faces": data["animal_faces"],
            "seeds": data["seeds"],
            "seasons": list(SEASONS),
            "field_slots": FIELD_SLOTS,
            "red_slots": list(RED_SLOTS),
            "green_slots": list(GREEN_SLOTS),
            "museum_cols": MUSEUM_COLS,
            "museum_rows": MUSEUM_ROWS,
            "mine_bottom": MINE_BOTTOM,
        }
    return _CATALOG


LOCATION_IDS: Tuple[str, ...] = tuple(_data()["locations"].keys())
ACTION_IDS: Tuple[str, ...] = tuple(_data()["actions"].keys())
PROFESSION_IDS: Tuple[str, ...] = tuple(_data()["professions"].keys())
TOOL_IDS: Tuple[str, ...] = tuple(_data()["tools"].keys())
DIE_FACES: Tuple[str, ...] = tuple(_data()["die_faces"])
ANIMAL_FACES: Tuple[str, ...] = tuple(_data()["animal_faces"])
FISH_FACES: Tuple[str, ...] = tuple(_data().get("fish_die_faces") or _data()["die_faces"])
ACTION_TYPES = (
    "choose_role", "resolve", "act", "move", "ship", "gift_friend",
    "end_effect", "end_turn", "overflow", "next_round", "confirm_end", "play_again",
)

ACTION_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "profession": {"enum": list(PROFESSION_IDS)},
        "tool": {"enum": list(TOOL_IDS)},
        "location": {"enum": list(LOCATION_IDS)},
        "act": {"enum": list(ACTION_IDS)},
        "to": {"enum": list(LOCATION_IDS)},
        "forage": {"type": "array", "items": {"type": "string", "maxLength": 8}, "maxItems": 3},
        "items": {"type": "array", "items": {"type": "string", "maxLength": 24}, "maxItems": 16},
        "buy": {"type": "array", "items": {"type": "string", "maxLength": 40}, "maxItems": 6},
        "sell": {"type": "array", "items": {"type": "string", "maxLength": 24}, "maxItems": 16},
        "animals": {"type": "array", "items": {"type": "string", "maxLength": 20}, "maxItems": 6},
        "building": {"type": "string", "maxLength": 30},
        "bug": {"type": "integer", "minimum": 0, "maximum": 3},
        "gift": {"type": ["string", "null"], "maxLength": 24},
        "marry": {"type": "boolean"},
        "friend": {"type": "string", "maxLength": 30},
        "ops": {"type": "array", "items": {"type": "object"}, "maxItems": 16},
        "kind": {"type": "string", "maxLength": 30},
        "animal": {"type": "integer", "minimum": 0},
        "tile": {"type": "string", "maxLength": 30},
        "pay": {"enum": ["heart", "gold"]},
        "keep": {"type": "array", "items": {"type": "string", "maxLength": 24}, "maxItems": 16},
        "slot": {"type": "integer", "minimum": 0},
        "card": {"type": "string", "maxLength": 40},
        "option": {"type": "integer", "minimum": 0},
    },
    "required": ["type"],
    "additionalProperties": False,
}

CONFIG_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "length": {"type": "string", "enum": list(LENGTHS), "default": "standard"},
        "difficulty": {"type": "string", "enum": list(DIFFICULTIES), "default": "sprout"},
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
# Small helpers
# --------------------------------------------------------------------------- #

def _config(config: Optional[Dict]) -> Dict[str, Any]:
    config = {} if config is None else config
    if not isinstance(config, dict) or set(config) - {"length", "difficulty", "seed"}:
        raise ValueError("invalid Stardew Valley configuration")
    length = config.get("length", "standard")
    difficulty = config.get("difficulty", "sprout")
    if length not in LENGTHS or difficulty not in DIFFICULTIES:
        raise ValueError("invalid Stardew Valley configuration")
    result: Dict[str, Any] = {"length": length, "difficulty": difficulty}
    if "seed" in config:
        seed = config["seed"]
        if type(seed) is not int and not (isinstance(seed, str) and 1 <= len(seed) <= 80):
            raise ValueError("invalid seed")
        result["seed"] = seed
    return result


def _rng(state: Dict) -> random.Random:
    state["rng_counter"] = int(state.get("rng_counter", 0)) + 1
    return random.Random("{}:{}".format(state["base_seed"], state["rng_counter"]))


def _shuffled(state: Dict, items: List[Any]) -> List[Any]:
    result = list(items)
    _rng(state).shuffle(result)
    return result


def _log(state: Dict, entry: Dict) -> None:
    item = dict(entry)
    item.setdefault("round", state.get("round", 0))
    state["log"].append(item)
    if len(state["log"]) > LOG_LIMIT:
        state["log"] = state["log"][-LOG_LIMIT:]


def _emit(events: List[Dict], kind: str, payload: Dict) -> None:
    events.append({"type": "stardew_valley:" + kind, "payload": dict(payload)})


def _player_count(state: Dict) -> int:
    return len(state["turn_order"])


def _base(entry: str) -> str:
    return entry[:-1] if entry.endswith("+") else entry


def _quality(entry: str) -> bool:
    return entry.endswith("+")


def _meta(entry: str) -> Dict[str, Any]:
    return _data()["resources"][_base(entry)]


def _is_bot(state: Dict, pid: str) -> bool:
    return bool(state["player_meta"][pid].get("is_bot"))


def _humans(state: Dict) -> List[str]:
    return [pid for pid in state["turn_order"] if not _is_bot(state, pid)]


def _capacity(state: Dict, pid: str) -> int:
    return BASE_CAPACITY + (2 if "backpack" in state["players"][pid]["items"] else 0)


def _gain(state: Dict, pid: str, res: str, quality: bool = False) -> bool:
    entry = res + ("+" if quality else "")
    player = state["players"][pid]
    overflow = state["overflow"].setdefault(pid, [])
    if len(player["inventory"]) + len(overflow) < _capacity(state, pid):
        player["inventory"].append(entry)
        return True
    overflow.append(entry)
    return False


def _count_res(state: Dict, pid: str, res: str) -> int:
    return sum(1 for entry in state["players"][pid]["inventory"] if _base(entry) == res)


def _remove_res(state: Dict, pid: str, res: str, count: int) -> bool:
    inventory = state["players"][pid]["inventory"]
    if _count_res(state, pid, res) < count:
        return False
    removed = 0
    index = len(inventory) - 1
    while index >= 0 and removed < count:
        if _base(inventory[index]) == res:
            inventory.pop(index)
            removed += 1
        index -= 1
    return True


def _add_gold(state: Dict, amount: int, pid: Optional[str] = None) -> None:
    if amount <= 0:
        return
    state["shared"]["gold"] += amount
    if pid:
        state["players"][pid]["stats"]["gold_earned"] += amount


def _entry_cats(entry: str) -> List[str]:
    meta = _meta(entry)
    cat = meta["cat"]
    if cat == "fish":
        cats: List[str] = []
        if meta.get("water") == "crab":
            cats.append("crab")
        if meta.get("legendary"):
            cats.append("legendary")
        cats.append("fish")
        return cats
    return [cat]


def _sale_value(state: Dict, pid: str, entry: str) -> int:
    meta = _meta(entry)
    value = int(meta["value"]) + (2 if _quality(entry) else 0)
    cat = meta["cat"]
    player = state["players"][pid]
    if cat == "crop" and "harvest_moon" in player["upgrades"]:
        value += 1
    if cat == "fish" and "fish_monger" in player["upgrades"]:
        value += 1
    if cat == "animal" and "silo" in state["buildings"]["built"]:
        value += 1
    if cat in ("crop", "fish") and "ancient_fruit" in player["items"]:
        value += 2
    return value


def _ore_for_level(level: int) -> str:
    if level < 5:
        return "copper_ore"
    if level < 9:
        return "iron_ore"
    return "gold_ore"


def _adjacent(location: str) -> List[str]:
    out: List[str] = []
    for edge in _data()["edges"]:
        if edge["a"] == location and edge["b"] not in out:
            out.append(edge["b"])
        elif edge["b"] == location and edge["a"] not in out:
            out.append(edge["a"])
    return out


def _edge_spots(a: str, b: str) -> List[str]:
    spots: List[str] = []
    for edge in _data()["edges"]:
        if {edge["a"], edge["b"]} == {a, b}:
            spots.extend(edge["forage"])
            spots.extend(edge["trees"])
    return spots


def _blocked(state: Dict, location: str, act: str) -> bool:
    for tile_id in state["joja"]:
        tile = _catalog()["joja"][tile_id]
        if tile["location"] == location and tile["blocks"] == act:
            return True
    return False


def _available_actions(state: Dict, location: str) -> List[str]:
    return [act for act in _data()["locations"][location]["actions"]
            if not _blocked(state, location, act)]


def _bundle_card(room: str, card_id: str) -> Dict[str, Any]:
    for card in _data()["bundles"][room]:
        if card["id"] == card_id:
            return card
    raise KeyError(card_id)


def _bundle_remaining(state: Dict, room: str) -> Dict[str, int]:
    bundle = state["bundles"][room]
    card = _bundle_card(room, bundle["card"])
    count = _player_count(state)
    remaining: Dict[str, int] = {}
    for req in card["req"]:
        need = int(req["n"]) * count
        got = int(bundle["donated"].get(req["cat"], 0))
        if need - got > 0:
            remaining[req["cat"]] = need - got
    return remaining


def _pick_req(state: Dict, room: str, entry: str) -> Optional[str]:
    remaining = _bundle_remaining(state, room)
    for cat in _entry_cats(entry):
        if remaining.get(cat, 0) > 0:
            return cat
    return None


def _goal_progress(state: Dict, goal_id: str) -> Tuple[int, int]:
    count = _player_count(state)
    goal = _catalog()["goals"][goal_id]
    target = int(goal.get("fixed") or goal.get("per_player", 1) * count)
    if goal_id == "gold":
        current = int(state["shared"]["gold"])
    elif goal_id == "museum":
        current = int(state["museum"]["donated"])
    elif goal_id == "mine":
        current = int(state["mine"]["level"])
    elif goal_id == "animals":
        current = len(state["animals"])
    elif goal_id == "legendary":
        current = int(state["counts"]["legendary_caught"])
    elif goal_id == "friends":
        current = sum(len(state["players"][pid]["friends"]) for pid in state["turn_order"])
    elif goal_id == "buildings":
        current = len(state["buildings"]["built"])
    elif goal_id == "tools":
        current = int(state["counts"]["tool_upgrades"])
    else:
        current = 0
    return current, target


def _goal_done(state: Dict, goal_id: str) -> bool:
    current, target = _goal_progress(state, goal_id)
    return current >= target


def _all_complete(state: Dict) -> bool:
    if not all(_goal_done(state, goal_id) for goal_id in state["goals"]):
        return False
    difficulty = state["config"]["difficulty"]
    if difficulty in ("honest", "artisan"):
        if not all(bundle["done"] for bundle in state["bundles"].values()):
            return False
    if difficulty == "artisan" and state["joja"]:
        return False
    return True


def _needs_bundles(state: Dict) -> bool:
    return state["config"]["difficulty"] in ("honest", "artisan")


def _unrevealed_rooms(state: Dict) -> List[str]:
    return [room for room, bundle in state["bundles"].items()
            if not bundle["revealed"] and not bundle["done"]]


# --------------------------------------------------------------------------- #
# Setup helpers
# --------------------------------------------------------------------------- #

def _build_season_deck(state: Dict, cards_per_season: int) -> List[Dict[str, Any]]:
    deck: List[Dict[str, Any]] = []
    for season in SEASONS:
        pool = _shuffled(state, [list(card) for card in _data()["season_cards"][season]])
        for icons in pool[:cards_per_season]:
            deck.append({"season": season, "icons": icons})
        deck.append({"season_end": season})
    return deck


def _setup_forage(state: Dict, season: str) -> None:
    pool = _shuffled(state, _data()["forage_pools"][season])
    spots: Dict[str, Dict[str, Any]] = {}
    index = 0
    for edge in _data()["edges"]:
        pair = [edge["a"], edge["b"]]
        for spot_id in edge["forage"]:
            tile = pool[index % len(pool)]
            index += 1
            spots[spot_id] = {"kind": "forage", "edge": pair, "taken": False,
                              "res": tile["res"], "bonus": tile.get("bonus")}
        for spot_id in edge["trees"]:
            spots[spot_id] = {"kind": "tree", "edge": pair, "taken": False,
                              "res": "wood", "bonus": None}
    state["forage"] = spots


def _new_mine_grid(state: Dict, level: int) -> List[List[str]]:
    rng = _rng(state)
    mid = level >= 5
    deep = level >= 9
    weights = [
        ("stone", 18 if not mid else 13),
        ("stone2", 8),
        ("ore", 12 if not mid else 16),
        ("geode", 8),
        ("bug", 9),
        ("gem", 5 if not deep else 9),
        ("chest", 4 if not deep else 7),
        ("stairs", 11),
        ("monster", 11),
        ("event", 8),
    ]
    total = sum(weight for _, weight in weights)
    grid: List[List[str]] = []
    for _ in range(6):
        row: List[str] = []
        for _ in range(6):
            roll = rng.uniform(0, total)
            acc = 0.0
            pick = weights[-1][0]
            for name, weight in weights:
                acc += weight
                if roll <= acc:
                    pick = name
                    break
            row.append(pick)
        grid.append(row)
    return grid


def _refill_fish(state: Dict) -> None:
    bag = state["decks"]["fish"]
    while len(state["fish_track"]) < FISH_SLOTS and bag:
        state["fish_track"].append(bag.pop())


def _seed_options(state: Dict) -> List[str]:
    season = state["season"]
    if season != "winter":
        return list(_data()["seeds"][season])
    if "greenhouse" in state["buildings"]["built"]:
        out: List[str] = []
        for name in ("spring", "summer", "fall"):
            out.extend(_data()["seeds"][name])
        return out
    return []


# --------------------------------------------------------------------------- #
# Shared effects
# --------------------------------------------------------------------------- #

def _draw_artifact(state: Dict, pid: str, events: List[Dict]) -> Optional[str]:
    bag = state["decks"]["artifacts"]
    if not bag:
        _log(state, {"kind": "bag_empty", "bag": "artifacts"})
        return None
    res = bag.pop()
    _gain(state, pid, res)
    _log(state, {"kind": "artifact", "player": pid, "res": res})
    _emit(events, "artifact", {"player": pid, "res": res})
    return res


def _give_item(state: Dict, pid: str, item_id: str, events: List[Dict], epic: bool = False) -> None:
    player = state["players"][pid]
    if item_id == "treasure_chest":
        _add_gold(state, 3, pid)
    elif item_id == "miners_treat":
        _gain(state, pid, "stone")
        _gain(state, pid, "wood")
    elif item_id in player["items"]:
        _add_gold(state, 2, pid)
    else:
        player["items"].append(item_id)
    _log(state, {"kind": "epic_item" if epic else "item", "player": pid, "item": item_id})
    _emit(events, "item", {"player": pid, "item": item_id, "epic": epic})


def _draw_item(state: Dict, pid: str, events: List[Dict]) -> Optional[str]:
    deck = state["decks"]["items"]
    if not deck:
        return None
    item_id = deck.pop()
    _give_item(state, pid, item_id, events)
    return item_id


def _give_epic(state: Dict, pid: str, events: List[Dict], item_id: Optional[str] = None) -> Optional[str]:
    deck = state["decks"]["epic"]
    if item_id is None:
        if not deck:
            return None
        item_id = deck.pop()
    _give_item(state, pid, item_id, events, epic=True)
    return item_id


def _advance_crops(state: Dict, pid: str, steps: int, events: List[Dict]) -> List[str]:
    harvested: List[str] = []
    field = state["field"]
    player = state["players"][pid]
    for _ in range(steps):
        for index in range(FIELD_SLOTS - 1, -1, -1):
            crop = field[index]
            if crop is None:
                continue
            if index == FIELD_SLOTS - 1:
                field[index] = None
                quality = bool(crop.get("quality")) or "golden_scythe" in player["items"]
                entry = crop["res"] + ("+" if quality else "")
                _gain(state, pid, crop["res"], quality=quality)
                harvested.append(entry)
                player["stats"]["crops_harvested"] += 1
            elif field[index + 1] is None:
                field[index + 1] = crop
                field[index] = None
    if harvested:
        _log(state, {"kind": "harvest", "player": pid, "items": list(harvested)})
        _emit(events, "harvest", {"player": pid, "items": list(harvested)})
    return harvested


def _auto_quality(state: Dict, events: List[Dict]) -> bool:
    best = None
    best_value = -1
    for index, crop in enumerate(state["field"]):
        if crop is None or crop.get("quality"):
            continue
        value = int(_meta(crop["res"])["value"])
        if value > best_value:
            best_value = value
            best = index
    if best is None:
        return False
    state["field"][best]["quality"] = True
    _log(state, {"kind": "quality", "slot": best, "res": state["field"][best]["res"]})
    _emit(events, "quality", {"slot": best})
    return True


def _fish_move(state: Dict, events: List[Dict]) -> None:
    track = state["fish_track"]
    for _ in range(2):
        if not track:
            break
        res = track.pop()
        if _meta(res).get("legendary"):
            state["decks"]["fish"].append(res)
    _refill_fish(state)
    _log(state, {"kind": "fish_move"})
    _emit(events, "fish_move", {})


def _descend(state: Dict, pid: Optional[str], events: List[Dict], bonus_stone: bool = False) -> None:
    mine = state["mine"]
    if mine["level"] < MINE_BOTTOM:
        mine["level"] += 1
    mine["grid"] = _new_mine_grid(state, mine["level"])
    if bonus_stone and pid:
        _gain(state, pid, "stone")
    _log(state, {"kind": "descend", "level": mine["level"], "player": pid})
    _emit(events, "descend", {"level": mine["level"]})


def _remove_joja(state: Dict, tile_id: str, events: List[Dict]) -> None:
    if tile_id in state["joja"]:
        state["joja"].remove(tile_id)
        _log(state, {"kind": "joja_removed", "tile": tile_id})
        _emit(events, "joja_removed", {"tile": tile_id})


def _apply_effect(state: Dict, pid: str, effect: str, events: List[Dict]) -> None:
    shared = state["shared"]
    if effect.startswith("gold"):
        _add_gold(state, int(effect[4:] or 1), pid)
    elif effect.startswith("heart"):
        shared["hearts"] += int(effect[5:] or 1)
    elif effect.startswith("wood"):
        for _ in range(int(effect[4:] or 1)):
            _gain(state, pid, "wood")
    elif effect.startswith("stone"):
        for _ in range(int(effect[5:] or 1)):
            _gain(state, pid, "stone")
    elif effect.startswith("bug"):
        for _ in range(int(effect[3:] or 1)):
            _gain(state, pid, "bug_meat")
    elif effect.startswith("geode"):
        for _ in range(int(effect[5:] or 1)):
            _gain(state, pid, "geode")
    elif effect == "ore1":
        _gain(state, pid, _ore_for_level(state["mine"]["level"]))
    elif effect == "gem1":
        _draw_artifact(state, pid, events)
    elif effect == "item":
        _draw_item(state, pid, events)
    elif effect in ("rain", "crop_advance"):
        _advance_crops(state, pid, 1, events)
    elif effect == "quality":
        _auto_quality(state, events)
    elif effect == "fish_refill":
        _fish_move(state, events)
    elif effect == "upgrade_tool":
        player = state["players"][pid]
        if player["tool_level"] < 3:
            player["tool_level"] += 1
            state["counts"]["tool_upgrades"] += 1
            _log(state, {"kind": "tool_upgrade", "player": pid, "level": player["tool_level"]})
    elif effect == "remove_joja":
        if state["joja"]:
            _remove_joja(state, state["joja"][0], events)
    _log(state, {"kind": "effect", "effect": effect, "player": pid})
    _emit(events, "effect", {"effect": effect, "player": pid})


def _draw_event(state: Dict, pid: str, events: List[Dict], mine: bool = False) -> None:
    key = "mine_events" if mine else "events"
    deck = state["decks"][key]
    if not deck:
        return
    card_id = deck.pop()
    card = next(item for item in _data()[key] if item["id"] == card_id)
    _log(state, {"kind": "mine_event" if mine else "event", "card": card_id, "player": pid})
    _apply_effect(state, pid, card["effect"], events)


def _draw_villager(state: Dict) -> Optional[str]:
    decks = state["decks"]
    if not decks["villagers"]:
        decks["villagers"] = _shuffled(state, decks["villager_discard"])
        decks["villager_discard"] = []
    if not decks["villagers"]:
        return None
    return decks["villagers"].pop()


# --------------------------------------------------------------------------- #
# Round flow
# --------------------------------------------------------------------------- #

def _resolve_icon(state: Dict, icon: str, events: List[Dict]) -> None:
    start = state["start_player"]
    state["season_log"].append(icon)
    _log(state, {"kind": "season_icon", "icon": icon})
    _emit(events, "season_icon", {"icon": icon})
    if icon == "quality":
        slots = [index for index, crop in enumerate(state["field"])
                 if crop is not None and not crop.get("quality")]
        if slots:
            state["pending"] = {"kind": "quality", "player": start, "slots": slots}
        return
    if icon == "rain":
        _advance_crops(state, start, 1, events)
        return
    if icon == "fish_move":
        _fish_move(state, events)
        return
    if icon == "gift":
        state["round_flags"]["gift"] = True
        return
    if icon == "shipping":
        state["round_flags"]["shipping"] = True
        return
    if icon == "pet":
        order = state["turn_order"]
        state["start_player"] = order[(order.index(start) + 1) % len(order)]
        _log(state, {"kind": "start_player", "player": state["start_player"]})
        return
    if icon in ("crow_red", "crow_green"):
        allowed = RED_SLOTS if icon == "crow_red" else GREEN_SLOTS
        slots = [index for index in allowed if state["field"][index] is not None]
        if slots:
            state["pending"] = {"kind": "crow", "player": start, "slots": slots, "icon": icon}
        return
    if icon == "event":
        _draw_event(state, start, events)
        return
    if icon == "joja":
        placed = set(state["joja"])
        remaining = [tile["id"] for tile in _data()["joja_tiles"] if tile["id"] not in placed]
        if remaining:
            tile_id = remaining[_rng(state).randrange(len(remaining))]
            state["joja"].append(tile_id)
            _log(state, {"kind": "joja_placed", "tile": tile_id})
            _emit(events, "joja_placed", {"tile": tile_id})
        return


def _resolve_season_end(state: Dict, events: List[Dict]) -> None:
    if state["season_index"] >= len(SEASONS) - 1:
        state["final_round"] = True
        _log(state, {"kind": "final_round"})
        _begin_actions(state, events)
        return
    state["season_index"] += 1
    state["season"] = SEASONS[state["season_index"]]
    _setup_forage(state, state["season"])
    _log(state, {"kind": "season_start", "season": state["season"]})
    _emit(events, "season_start", {"season": state["season"]})
    if "greenhouse" in state["buildings"]["built"]:
        _advance_crops(state, state["start_player"], 1, events)
    queue: List[Dict[str, Any]] = []
    for pid in state["turn_order"]:
        player = state["players"][pid]
        if len(player["upgrades"]) >= MAX_UPGRADES:
            continue
        deck = state["decks"]["upgrades"].get(player["profession"]) or []
        cards: List[str] = []
        for _ in range(2):
            if deck:
                cards.append(deck.pop())
        if cards:
            queue.append({"player": pid, "cards": cards})
        if "treasure_totem" in player["items"]:
            _add_gold(state, 2, pid)
    state["upgrade_queue"] = queue
    state["round_stage"] = "season_end_choices"


def _peek_deck(state: Dict) -> Optional[Dict[str, Any]]:
    index = state["deck_index"]
    deck = state["season_deck"]
    return deck[index] if index < len(deck) else None


def _run_round_start(state: Dict, events: List[Dict]) -> None:
    for _ in range(400):
        if state["game_over"]:
            return
        if state.get("pending") or any(state["overflow"].values()):
            return
        stage = state["round_stage"]
        if stage == "card":
            if not state["card_drawn"]:
                card = state["season_deck"][state["deck_index"]]
                state["deck_index"] += 1
                state["season_card"] = card
                state["season_queue"] = list(card.get("icons") or [])
                state["card_drawn"] = True
                _log(state, {"kind": "season_card", "season": card.get("season"),
                             "icons": list(card.get("icons") or [])})
                _emit(events, "season_card", {"card": copy.deepcopy(card)})
            if state["season_queue"]:
                _resolve_icon(state, state["season_queue"].pop(0), events)
                continue
            state["card_drawn"] = False
            nxt = _peek_deck(state)
            if nxt is not None and nxt.get("season_end"):
                state["round_stage"] = "season_end"
            else:
                _begin_actions(state, events)
                return
        elif stage == "season_end":
            end_card = state["season_deck"][state["deck_index"]]
            state["deck_index"] += 1
            _log(state, {"kind": "season_end", "season": end_card.get("season_end")})
            _resolve_season_end(state, events)
            if state["round_stage"] == "actions":
                return
        elif stage == "season_end_choices":
            if state["upgrade_queue"]:
                item = state["upgrade_queue"].pop(0)
                state["pending"] = {"kind": "upgrade", "player": item["player"],
                                    "cards": item["cards"]}
                return
            _begin_actions(state, events)
            return
        else:
            return


def _begin_actions(state: Dict, events: List[Dict]) -> None:
    state["round_stage"] = "actions"
    state["phase"] = "action"
    order = state["turn_order"]
    index = order.index(state["start_player"])
    state["turn_order_round"] = order[index:] + order[:index]
    state["turn_index"] = 0
    _begin_turn(state, state["turn_order_round"][0], events)


def _begin_turn(state: Dict, pid: str, events: List[Dict]) -> None:
    player = state["players"][pid]
    player["location"] = None
    state["current_turn"] = pid
    state["turn_stage"] = "act"
    state["actions_done"] = 0
    total = 2 + (1 if player.get("spouse") else 0)
    state["actions_total"] = total
    state["actions_left"] = total
    state["moves_left"] = (1 + (1 if "sturdy_boots" in player["items"] else 0)
                           + (1 if "return_scepter" in player["items"] else 0))
    state["turn_flags"] = {"shipped": False, "gifted": False}
    _log(state, {"kind": "turn", "player": pid})
    _emit(events, "turn", {"player": pid})


def _end_turn(state: Dict, pid: str, events: List[Dict]) -> None:
    state["turn_index"] += 1
    order = state["turn_order_round"]
    if state["turn_index"] < len(order):
        _begin_turn(state, order[state["turn_index"]], events)
    else:
        _end_round(state, events)


def _end_round(state: Dict, events: List[Dict]) -> None:
    state["current_turn"] = None
    if state.get("final_round"):
        _finish(state, events, _all_complete(state),
                "goals_complete" if _all_complete(state) else "time_up")
        return
    state["phase"] = "round_end"
    state["round_ready"] = [pid for pid in state["turn_order"] if _is_bot(state, pid)]
    _log(state, {"kind": "round_end", "round": state["round"]})
    _emit(events, "round_end", {"round": state["round"]})
    if set(_humans(state)) <= set(state["round_ready"]):
        _start_round(state, events)


def _start_round(state: Dict, events: List[Dict]) -> None:
    state["round"] += 1
    state["phase"] = "action"
    state["round_stage"] = "card"
    state["card_drawn"] = False
    state["season_queue"] = []
    state["season_log"] = []
    state["round_flags"] = {"shipping": False, "gift": False}
    state["round_ready"] = []
    _log(state, {"kind": "round_start", "round": state["round"]})
    _run_round_start(state, events)


def _finish(state: Dict, events: List[Dict], win: bool, reason: str) -> None:
    state["phase"] = "game_over"
    state["game_over"] = True
    state["current_turn"] = None
    state["winner_ids"] = list(state["turn_order"]) if win else []
    state["end_reason"] = reason
    state["ready"] = [pid for pid in state["turn_order"] if _is_bot(state, pid)]
    _log(state, {"kind": "game_over", "win": win, "reason": reason})
    _emit(events, "game_over", {"win": win, "reason": reason})


def _check_win(state: Dict, events: List[Dict]) -> None:
    if state["game_over"] or state["phase"] == "setup" or state["round"] < 1:
        return
    if _all_complete(state):
        _finish(state, events, True, "goals_complete")


def _pump(state: Dict, events: List[Dict]) -> None:
    if state["game_over"] or state["phase"] != "action":
        return
    if state.get("pending") or any(state["overflow"].values()):
        return
    if state["round_stage"] != "actions":
        _run_round_start(state, events)


def _consume_action(state: Dict, pid: str, events: List[Dict]) -> None:
    state["actions_done"] += 1
    state["actions_left"] -= 1
    state["players"][pid]["stats"]["actions"] += 1
    if state["actions_left"] <= 0:
        state["turn_stage"] = "end"


# --------------------------------------------------------------------------- #
# Turn options
# --------------------------------------------------------------------------- #

def _can_move(state: Dict, pid: str) -> bool:
    player = state["players"][pid]
    return (state["phase"] == "action" and state["current_turn"] == pid
            and state["turn_stage"] == "act" and state["actions_done"] >= 1
            and state["actions_left"] >= 1 and state["moves_left"] >= 1
            and player["location"] is not None)


def _can_ship(state: Dict, pid: str) -> bool:
    return (state["phase"] == "action" and state["current_turn"] == pid
            and state["turn_stage"] == "act" and state["round_flags"].get("shipping")
            and not state["turn_flags"].get("shipped")
            and bool(state["players"][pid]["inventory"]))


def _can_gift_friend(state: Dict, pid: str) -> bool:
    return (state["phase"] == "action" and state["current_turn"] == pid
            and state["turn_stage"] == "act" and state["round_flags"].get("gift")
            and not state["turn_flags"].get("gifted")
            and bool(state["players"][pid]["friends"]))


def _tool_upgrade_cost(state: Dict, pid: str) -> Optional[Dict[str, Any]]:
    level = state["players"][pid]["tool_level"]
    costs = ({"res": "copper_ore", "gold": 2}, {"res": "iron_ore", "gold": 3},
             {"res": "gold_ore", "gold": 4})
    if level >= len(costs):
        return None
    return dict(costs[level])


def _end_effects(state: Dict, pid: str) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    count = _player_count(state)
    shared = state["shared"]
    player = state["players"][pid]
    if state["mine"]["level"] < MINE_BOTTOM and _count_res(state, pid, "stone") >= count:
        out["staircase"] = True
    pets = [index for index, animal in enumerate(state["animals"]) if not animal["happy"]]
    if pets and shared["hearts"] >= 1:
        out["pet"] = pets
    if state["joja"] and (shared["hearts"] >= 1 or shared["gold"] >= 5):
        out["remove_joja"] = list(state["joja"])
    cost = _tool_upgrade_cost(state, pid)
    if cost and shared["gold"] >= cost["gold"] and _count_res(state, pid, cost["res"]) >= 1:
        out["upgrade_tool"] = cost
    return out


def _forage_limit(state: Dict, pid: str) -> int:
    player = state["players"][pid]
    limit = 1
    if player["tool"] == "hoe" and player["tool_level"] >= 1:
        limit += 1
    if "tracker" in player["upgrades"]:
        limit += 1
    if player["profession"] == "forager":
        limit += 1
    return min(3, limit)


def _actor(state: Dict) -> Optional[str]:
    for pid in state["turn_order"]:
        if state["overflow"].get(pid):
            return pid
    pending = state.get("pending")
    if pending:
        return pending["player"]
    if state["phase"] == "setup":
        for pid in state["turn_order"]:
            if not state["players"][pid]["profession"]:
                return pid
        return None
    if state["phase"] == "action":
        return state["current_turn"]
    if state["phase"] == "round_end":
        for pid in state["turn_order"]:
            if not _is_bot(state, pid) and pid not in state["round_ready"]:
                return pid
    return None


def _legal_actions(state: Dict, pid: str) -> List[str]:
    if pid not in state["players"]:
        return []
    if state["game_over"]:
        if _is_bot(state, pid):
            return []
        out: List[str] = []
        if pid not in state["ready"]:
            out.append("confirm_end")
        if set(_humans(state)) <= set(state["ready"]):
            out.append("play_again")
        return out
    if state["overflow"].get(pid):
        return ["overflow"]
    if state["phase"] == "round_end":
        if _is_bot(state, pid) or pid in state["round_ready"]:
            return []
        return ["next_round"]
    if _actor(state) != pid:
        return []
    if state.get("pending"):
        return ["resolve"]
    if state["phase"] == "setup":
        return ["choose_role"]
    if state["current_turn"] != pid:
        return []
    out = (["act", "end_turn"] if state["turn_stage"] == "act" and state["actions_left"] >= 1
           else ["end_turn"])
    if _can_move(state, pid):
        out.append("move")
    if _can_ship(state, pid):
        out.append("ship")
    if _can_gift_friend(state, pid):
        out.append("gift_friend")
    if _end_effects(state, pid):
        out.append("end_effect")
    return out


# --------------------------------------------------------------------------- #
# Actions
# --------------------------------------------------------------------------- #

def _sell_entries(state: Dict, pid: str, entries: List[str]) -> Tuple[int, Optional[str]]:
    inventory = state["players"][pid]["inventory"]
    if not isinstance(entries, list):
        return 0, "Invalid item."
    pool = list(inventory)
    for entry in entries:
        if not isinstance(entry, str) or entry not in pool:
            return 0, "Invalid item."
        pool.remove(entry)
    total = sum(_sale_value(state, pid, entry) for entry in entries)
    for entry in entries:
        inventory.remove(entry)
    _add_gold(state, total, pid)
    if total:
        _log(state, {"kind": "sell", "player": pid, "gold": total, "count": len(entries)})
    return total, None


def _act_choose_role(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    profession = action.get("profession")
    tool = action.get("tool")
    if profession not in PROFESSION_IDS or tool not in TOOL_IDS:
        return "Choose a profession and a starting tool."
    player = state["players"][pid]
    player["profession"] = profession
    player["tool"] = tool
    _log(state, {"kind": "role", "player": pid, "profession": profession, "tool": tool})
    _emit(events, "role", {"player": pid, "profession": profession, "tool": tool})
    if all(state["players"][other]["profession"] for other in state["turn_order"]):
        _start_round(state, events)
    return None


def _act_overflow(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    player = state["players"][pid]
    incoming = state["overflow"].get(pid) or []
    combined = player["inventory"] + incoming
    keep = action.get("keep")
    if not isinstance(keep, list):
        return "Choose which resources to keep."
    if len(keep) > _capacity(state, pid):
        return "You cannot keep that many resources."
    pool = list(combined)
    for entry in keep:
        if not isinstance(entry, str) or entry not in pool:
            return "Invalid selection."
        pool.remove(entry)
    kept = list(keep)
    player["inventory"] = kept
    state["overflow"][pid] = []
    discarded = len(combined) - len(kept)
    _log(state, {"kind": "discard", "player": pid, "count": discarded})
    _emit(events, "discard", {"player": pid, "count": discarded})
    return None


def _act_resolve(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    pending = state["pending"]
    kind = pending["kind"]
    if action.get("kind") not in (None, kind):
        return "That choice does not match the current prompt."
    player = state["players"][pid]
    if kind == "quality":
        slot = action.get("slot")
        if not isinstance(slot, int) or isinstance(slot, bool) or slot not in pending["slots"]:
            return "Choose one of the highlighted crops."
        state["field"][slot]["quality"] = True
        _log(state, {"kind": "quality", "slot": slot, "player": pid,
                     "res": state["field"][slot]["res"]})
        _emit(events, "quality", {"slot": slot, "player": pid})
    elif kind == "crow":
        slot = action.get("slot")
        if not isinstance(slot, int) or isinstance(slot, bool) or slot not in pending["slots"]:
            return "Choose one of the highlighted crops."
        res = state["field"][slot]["res"]
        state["field"][slot] = None
        _log(state, {"kind": "crow", "slot": slot, "player": pid, "res": res})
        _emit(events, "crow", {"slot": slot, "player": pid, "res": res})
    elif kind == "upgrade":
        card = action.get("card")
        if card not in pending["cards"]:
            return "Choose one of the offered upgrades."
        if len(player["upgrades"]) < MAX_UPGRADES:
            player["upgrades"].append(card)
        _log(state, {"kind": "upgrade", "player": pid, "card": card})
        _emit(events, "upgrade", {"player": pid, "card": card})
    elif kind == "mine":
        option_index = action.get("option")
        options = pending["options"]
        if not isinstance(option_index, int) or not 0 <= option_index < len(options):
            return "Choose one of the rolled positions."
        _apply_mine_reward(state, pid, options[option_index]["reward"], events)
        state["pending"] = None
        _consume_action(state, pid, events)
        return None
    elif kind == "friend":
        return _resolve_friend(state, pid, pending, action, events)
    else:
        return "Unknown prompt."
    state["pending"] = None
    return None


def _resolve_friend(state: Dict, pid: str, pending: Dict, action: Dict,
                    events: List[Dict]) -> Optional[str]:
    player = state["players"][pid]
    villager = _catalog()["villagers"][pending["villager"]]
    gift = action.get("gift")
    if gift is None:
        state["decks"]["villager_discard"].append(pending["villager"])
        _log(state, {"kind": "friend_declined", "player": pid, "villager": villager["id"]})
    else:
        if not isinstance(gift, str) or gift not in pending["giftable"] or gift not in player["inventory"]:
            return "That gift is not allowed."
        player["inventory"].remove(gift)
        entry = gift
        hearts = 2 if gift in pending["loved"] else 1
        if villager["birthday"] == state["season"]:
            hearts += 1
        if "iridium_band" in player["items"]:
            hearts += 1
        state["shared"]["hearts"] += hearts
        player["friends"].append(villager["id"])
        married = bool(action.get("marry")) and pending.get("marry_ok")
        if married:
            player["spouse"] = villager["id"]
        _log(state, {"kind": "friend", "player": pid, "villager": villager["id"],
                     "hearts": hearts, "gift": entry, "married": married})
        _emit(events, "friend", {"player": pid, "villager": villager["id"],
                                 "hearts": hearts, "married": married})
    state["pending"] = None
    _consume_action(state, pid, events)
    return None


def _apply_mine_reward(state: Dict, pid: str, reward: str, events: List[Dict]) -> None:
    player = state["players"][pid]
    level = state["mine"]["level"]
    _log(state, {"kind": "mine_reward", "player": pid, "reward": reward, "level": level})
    _emit(events, "mine_reward", {"player": pid, "reward": reward})
    if reward in ("stone", "stone2"):
        for _ in range(1 if reward == "stone" else 2):
            _gain(state, pid, "stone")
    elif reward == "ore":
        amount = 1 + (1 if "prospector" in player["upgrades"] else 0) \
            + (1 if player["profession"] == "miner" else 0) \
            + (1 if "magnet_ring" in player["items"] else 0)
        res = _ore_for_level(level)
        for _ in range(amount):
            _gain(state, pid, res)
    elif reward == "geode":
        _gain(state, pid, "geode")
    elif reward == "bug":
        _gain(state, pid, "bug_meat")
    elif reward == "gem":
        _draw_artifact(state, pid, events)
    elif reward == "chest":
        _draw_item(state, pid, events)
    elif reward == "stairs":
        _descend(state, pid, events, bonus_stone="spelunker" in player["upgrades"])
    elif reward == "monster":
        if "galaxy_sword" in player["items"]:
            _log(state, {"kind": "monster_ignored", "player": pid})
        elif level <= 3:
            _gain(state, pid, "bug_meat")
        else:
            inventory = player["inventory"]
            if inventory:
                worst = min(range(len(inventory)),
                            key=lambda index: _sale_value(state, pid, inventory[index]))
                inventory.pop(worst)
            if level >= 9 and state["shared"]["hearts"] > 0:
                state["shared"]["hearts"] -= 1
    elif reward == "event":
        _draw_event(state, pid, events, mine=True)


def _do_water(state: Dict, pid: str, events: List[Dict]) -> Optional[str]:
    player = state["players"][pid]
    steps = 1
    if player["profession"] == "farmer":
        steps += 1
    if player["tool"] == "watering_can" and player["tool_level"] >= 2:
        steps += 1
    _advance_crops(state, pid, min(3, steps), events)
    flips = 0
    if player["tool"] == "watering_can" and player["tool_level"] >= 1:
        flips += 1
    if "well" in state["buildings"]["built"]:
        flips += 1
    if "green_thumb" in player["upgrades"]:
        flips += 1
    for _ in range(flips):
        if not _auto_quality(state, events):
            break
    return None


def _do_collect_animals(state: Dict, pid: str, events: List[Dict]) -> Optional[str]:
    if not state["animals"]:
        return "The farm has no animals yet."
    player = state["players"][pid]
    dice_count = 3 + (1 if "milk_pail" in player["items"] else 0) \
        + (1 if "rancher" in player["upgrades"] else 0)
    rng = _rng(state)
    faces = [rng.choice(ANIMAL_FACES) for _ in range(dice_count)]
    gained: List[str] = []
    animals = _data()["animals"]
    for face in faces:
        for animal in state["animals"]:
            meta = animals[animal["id"]]
            if meta["face"] == face:
                _gain(state, pid, meta["product"], quality=bool(animal["happy"]))
                gained.append(meta["product"] + ("+" if animal["happy"] else ""))
    _log(state, {"kind": "animals", "player": pid, "faces": faces, "gained": gained})
    _emit(events, "animals", {"player": pid, "faces": faces, "gained": gained})
    return None


def _do_fish(state: Dict, pid: str, action: Dict, events: List[Dict],
             water: str) -> Optional[str]:
    player = state["players"][pid]
    track = state["fish_track"]
    dice_count = 3 + (player["tool_level"] if player["tool"] == "fishing_rod" else 0) \
        + (1 if player["profession"] == "fisher" else 0) \
        + (1 if "angler" in player["upgrades"] else 0)
    rng = _rng(state)
    faces = [rng.choice(FISH_FACES) for _ in range(dice_count)]
    catches: List[str] = []

    def best_index(target_water: str) -> Optional[int]:
        candidates = [index for index, res in enumerate(track)
                      if _meta(res).get("water") == target_water]
        if not candidates:
            return None
        return max(candidates, key=lambda index: (
            1 if _meta(track[index]).get("legendary") else 0,
            int(_meta(track[index])["value"])))

    for face in faces:
        if face != water:
            continue
        pick = best_index(water)
        if pick is not None:
            catches.append(track.pop(pick))
    bug = int(action.get("bug") or 0)
    if bug > 0:
        for _ in range(min(bug, 3)):
            if _count_res(state, pid, "bug_meat") < 1:
                break
            pick = best_index("crab")
            if pick is None:
                break
            catches.append(track.pop(pick))
            _remove_res(state, pid, "bug_meat", 1)
    for res in catches:
        _gain(state, pid, res)
        player["stats"]["fish_caught"] += 1
        if _meta(res).get("legendary"):
            state["counts"]["legendary_caught"] += 1
    bonus_bug = (1 if "crab_pot" in player["items"] else 0) \
        + (1 if "bait_master" in player["upgrades"] else 0)
    for _ in range(bonus_bug):
        _gain(state, pid, "bug_meat")
    _refill_fish(state)
    _log(state, {"kind": "fish", "player": pid, "water": water, "faces": faces,
                 "caught": catches})
    _emit(events, "fish", {"player": pid, "water": water, "faces": faces, "caught": catches})
    return None


def _do_mine(state: Dict, pid: str, events: List[Dict]) -> Optional[str]:
    player = state["players"][pid]
    dice_count = 2 + (player["tool_level"] if player["tool"] == "pickaxe" else 0) \
        + (1 if "dwarven_tech" in player["items"] else 0)
    rng = _rng(state)
    faces = [rng.choice(DIE_FACES) for _ in range(dice_count)]
    grid = state["mine"]["grid"]
    options: List[Dict[str, Any]] = []
    seen = set()
    for row_face in faces:
        for col_face in faces:
            row = DIE_FACES.index(row_face)
            col = DIE_FACES.index(col_face)
            if (row, col) in seen:
                continue
            seen.add((row, col))
            options.append({"row": row, "col": col, "row_face": row_face,
                            "col_face": col_face, "reward": grid[row][col]})
    state["pending"] = {"kind": "mine", "player": pid, "dice": faces, "options": options}
    _log(state, {"kind": "mine_roll", "player": pid, "dice": faces})
    _emit(events, "mine_roll", {"player": pid, "dice": faces})
    return None


def _do_building(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    building_id = action.get("building")
    buildings = _data()["buildings"]
    meta = buildings.get(building_id)
    if meta is None or building_id not in state["buildings"]["available"]:
        return "That building is not available."
    if building_id in state["buildings"]["built"]:
        return "That building is already built."
    cost = meta["cost"]
    if state["shared"]["gold"] < int(cost.get("gold", 0)):
        return "Not enough gold."
    for res in ("wood", "stone"):
        if _count_res(state, pid, res) < int(cost.get(res, 0)):
            return "Not enough " + res + "."
    state["shared"]["gold"] -= int(cost.get("gold", 0))
    for res in ("wood", "stone"):
        _remove_res(state, pid, res, int(cost.get(res, 0)))
    state["buildings"]["built"].append(building_id)
    _log(state, {"kind": "building", "player": pid, "building": building_id})
    _emit(events, "building", {"player": pid, "building": building_id})
    if building_id == "farmhouse":
        _give_epic(state, pid, events, item_id="mermaid_pendant")
    return None


def _do_buy_animals(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    wanted = action.get("animals") or []
    if not wanted:
        return "Choose animals to buy."
    animals = _data()["animals"]
    for animal_id in wanted:
        meta = animals.get(animal_id)
        if meta is None:
            return "Unknown animal."
        if meta["building"] not in state["buildings"]["built"]:
            return "Build the " + meta["building"] + " first."
        if state["shared"]["gold"] < int(meta["cost"]):
            return "Not enough gold."
        state["shared"]["gold"] -= int(meta["cost"])
        state["animals"].append({"id": animal_id, "happy": False})
        _log(state, {"kind": "buy_animal", "player": pid, "animal": animal_id})
    _emit(events, "buy_animal", {"player": pid, "animals": list(wanted)})
    return None


def _do_geode(state: Dict, pid: str, events: List[Dict]) -> Optional[str]:
    player = state["players"][pid]
    count = _count_res(state, pid, "geode")
    if count < 1:
        return "You have no geodes to open."
    rng = _rng(state)
    results: List[Dict[str, Any]] = []
    for _ in range(count):
        _remove_res(state, pid, "geode", 1)
        face = rng.choice(DIE_FACES)
        if face in ("ocean", "lake"):
            res = _draw_artifact(state, pid, events)
            results.append({"face": face, "res": res})
        elif face in ("river", "ore"):
            res = _ore_for_level(state["mine"]["level"])
            _gain(state, pid, res)
            results.append({"face": face, "res": res})
        elif face == "stairs":
            _add_gold(state, 1, pid)
            results.append({"face": face, "res": "gold"})
        else:
            _gain(state, pid, "bug_meat")
            results.append({"face": face, "res": "bug_meat"})
        if "geologist" in player["upgrades"]:
            _add_gold(state, 1, pid)
    _log(state, {"kind": "geode", "player": pid, "results": results})
    _emit(events, "geode", {"player": pid, "results": results})
    return None


def _museum_slot(state: Dict, preferred: Optional[int]) -> Optional[int]:
    slots = state["museum"]["slots"]
    order = [preferred if preferred in (0, 1) else 0, 1 if preferred == 0 else 0]
    for col in order:
        for row in range(MUSEUM_ROWS):
            index = row * MUSEUM_COLS + col
            if slots[index] is None:
                return index
    return None


def _do_museum(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    entries = action.get("items") or []
    if not isinstance(entries, list) or not entries:
        return "Choose artifacts or minerals to donate."
    player = state["players"][pid]
    inventory = player["inventory"]
    museum = state["museum"]
    pool = list(inventory)
    for entry in entries:
        if not isinstance(entry, str) or entry not in pool:
            return "Invalid item."
        if _meta(entry)["cat"] not in ("artifact", "mineral"):
            return "Only artifacts and minerals can be donated."
        pool.remove(entry)
    if sum(1 for slot in museum["slots"] if slot is None) < len(entries):
        return "The museum is full."
    donated = 0
    for entry in entries:
        meta = _meta(entry)
        slot = _museum_slot(state, meta.get("col"))
        if slot is None:
            break
        inventory.remove(entry)
        museum["slots"][slot] = _base(entry)
        museum["donated"] += 1
        state["shared"]["hearts"] += 1
        player["stats"]["donations"] += 1
        donated += 1
        col = slot % MUSEUM_COLS
        if not museum["cols_rewarded"][col] and all(
                museum["slots"][row * MUSEUM_COLS + col] is not None for row in range(MUSEUM_ROWS)):
            museum["cols_rewarded"][col] = True
            _give_epic(state, pid, events)
    _log(state, {"kind": "museum", "player": pid, "count": donated})
    _emit(events, "museum", {"player": pid, "count": donated})
    return None


def _do_shop(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    buy = action.get("buy") or []
    sell = action.get("sell") or []
    if not buy and not sell:
        return "Buy seeds or sell resources."
    player = state["players"][pid]
    total, error = _sell_entries(state, pid, sell)
    if error:
        return error
    options = _seed_options(state)
    free_used = False
    planted: List[str] = []
    for crop in buy:
        if crop not in options:
            return "That seed is not available this season."
        meta = _meta(crop)
        slot = int(meta["field"]) - 1
        if state["field"][slot] is not None:
            return "That field slot is already planted."
        cost = 1
        if "seed_satchel" in player["items"] and not free_used:
            cost = 0
            free_used = True
        if state["shared"]["gold"] < cost:
            return "Not enough gold."
        state["shared"]["gold"] -= cost
        state["field"][slot] = {"res": crop, "quality": False}
        planted.append(crop)
    if planted:
        _log(state, {"kind": "plant", "player": pid, "crops": planted})
        _emit(events, "plant", {"player": pid, "crops": planted})
    if total:
        _emit(events, "sell", {"player": pid, "gold": total})
    return None


def _maybe_complete_bundle(state: Dict, room: str, pid: str, events: List[Dict]) -> None:
    bundle = state["bundles"][room]
    if bundle["done"] or not bundle["revealed"] or _bundle_remaining(state, room):
        return
    bundle["done"] = True
    _log(state, {"kind": "bundle_done", "room": room, "player": pid})
    _emit(events, "bundle_done", {"room": room, "player": pid})
    rewards = state["decks"]["bundle_rewards"]
    if rewards:
        _give_item(state, pid, rewards.pop(), events)
    if all(entry["done"] for entry in state["bundles"].values()):
        _give_epic(state, pid, events)


def _do_community(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    ops = action.get("ops") or []
    if not ops:
        return "Choose something to do at the Community Center."
    count = _player_count(state)
    player = state["players"][pid]
    touched: List[str] = []
    for op in ops:
        if not isinstance(op, dict):
            return "Invalid operation."
        kind = op.get("op")
        room = op.get("room")
        if not isinstance(room, str) or room not in state["bundles"]:
            return "Unknown room."
        bundle = state["bundles"][room]
        if kind == "reveal":
            if bundle["revealed"]:
                return "That room is already revealed."
            if state["shared"]["hearts"] < count:
                return "Not enough hearts."
            state["shared"]["hearts"] -= count
            bundle["revealed"] = True
            _log(state, {"kind": "bundle_reveal", "room": room, "player": pid})
            _emit(events, "bundle_reveal", {"room": room, "player": pid})
        elif kind == "replace":
            if not bundle["revealed"] or bundle["done"]:
                return "That bundle cannot be replaced."
            pool = state["bundle_pool"].get(room) or []
            if not pool:
                return "There is no alternative bundle for that room."
            if state["shared"]["hearts"] < count:
                return "Not enough hearts."
            state["shared"]["hearts"] -= count
            bundle["card"] = pool.pop()
            bundle["donated"] = {}
            _log(state, {"kind": "bundle_replace", "room": room, "player": pid})
            _emit(events, "bundle_replace", {"room": room, "player": pid})
        elif kind == "donate":
            if not bundle["revealed"] or bundle["done"]:
                return "That bundle cannot receive donations."
            amount = op.get("gold") or 0
            if not isinstance(amount, int) or isinstance(amount, bool):
                return "Invalid gold amount."
            if amount:
                remaining = _bundle_remaining(state, room).get("gold", 0)
                if amount <= 0 or amount > remaining or amount > state["shared"]["gold"]:
                    return "Not enough gold for that donation."
                state["shared"]["gold"] -= amount
                bundle["donated"]["gold"] = bundle["donated"].get("gold", 0) + amount
            entries = op.get("items") or []
            if not isinstance(entries, list):
                return "Invalid donation."
            inventory = player["inventory"]
            pool = list(inventory)
            for entry in entries:
                if not isinstance(entry, str) or entry not in pool:
                    return "Invalid item."
                pool.remove(entry)
            for entry in entries:
                cat = _pick_req(state, room, entry)
                if cat is None:
                    return "That item does not fit this bundle."
                inventory.remove(entry)
                bundle["donated"][cat] = bundle["donated"].get(cat, 0) + 1
            _log(state, {"kind": "bundle_donate", "room": room, "player": pid,
                         "count": len(entries), "gold": amount})
            _emit(events, "bundle_donate", {"room": room, "player": pid,
                                            "count": len(entries), "gold": amount})
        else:
            return "Unknown operation."
        if room not in touched:
            touched.append(room)
    for room in touched:
        _maybe_complete_bundle(state, room, pid, events)
    return None


def _do_friend(state: Dict, pid: str, events: List[Dict]) -> Optional[str]:
    villager_id = _draw_villager(state)
    if villager_id is None:
        return "There are no villagers left to meet."
    villager = _catalog()["villagers"][villager_id]
    player = state["players"][pid]
    giftable: List[str] = []
    loved: List[str] = []
    for entry in player["inventory"]:
        meta = _meta(entry)
        if meta.get("gift") is False or meta["cat"] == villager["hates"]:
            continue
        giftable.append(entry)
        if meta["cat"] == villager["loves"]:
            loved.append(entry)
    marry_ok = ("mermaid_pendant" in player["items"] and bool(villager.get("marry"))
                and player.get("spouse") is None)
    state["pending"] = {"kind": "friend", "player": pid, "villager": villager_id,
                        "giftable": giftable, "loved": loved, "marry_ok": marry_ok}
    _log(state, {"kind": "villager", "player": pid, "villager": villager_id})
    _emit(events, "villager", {"player": pid, "villager": villager_id})
    return None


_LOCATION_ACTIONS = {
    "water": lambda state, pid, action, events: _do_water(state, pid, events),
    "collect_animals": lambda state, pid, action, events: _do_collect_animals(state, pid, events),
    "community": _do_community,
    "shop": _do_shop,
    "friend": lambda state, pid, action, events: _do_friend(state, pid, events),
    "mine": lambda state, pid, action, events: _do_mine(state, pid, events),
    "building": _do_building,
    "fish_lake": lambda state, pid, action, events: _do_fish(state, pid, action, events, "lake"),
    "fish_river": lambda state, pid, action, events: _do_fish(state, pid, action, events, "river"),
    "fish_ocean": lambda state, pid, action, events: _do_fish(state, pid, action, events, "ocean"),
    "buy_animals": _do_buy_animals,
    "geode": lambda state, pid, action, events: _do_geode(state, pid, events),
    "museum": _do_museum,
}


def _act_act(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    if state["turn_stage"] != "act" or state["actions_left"] < 1:
        return "You have no actions left this turn."
    act = action.get("act")
    player = state["players"][pid]
    location = player["location"]
    if location is None:
        location = action.get("location")
        if location is None:
            return "Choose a location first."
        player["location"] = location
        _log(state, {"kind": "place", "player": pid, "location": location})
    if act not in _data()["locations"][location]["actions"]:
        return "That action is not available here."
    if _blocked(state, location, act):
        return "A Joja tile blocks that action."
    handler = _LOCATION_ACTIONS.get(act)
    if handler is None:
        return "Unknown action."
    error = handler(state, pid, action, events)
    if error:
        return error
    if not state.get("pending"):
        _consume_action(state, pid, events)
    return None


def _act_move(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    if not _can_move(state, pid):
        return "You can only move between your two actions."
    player = state["players"][pid]
    origin = player["location"]
    dest = action.get("to")
    if dest not in _adjacent(origin):
        return "That location is not connected."
    spots = action.get("forage") or []
    if len(spots) > _forage_limit(state, pid) or len(set(spots)) != len(spots):
        return "You cannot forage that many tiles."
    allowed = _edge_spots(origin, dest)
    for spot_id in spots:
        spot = state["forage"].get(spot_id)
        if spot is None or spot["taken"] or spot_id not in allowed:
            return "That tile is not next to this path."
    player["location"] = dest
    state["moves_left"] -= 1
    _log(state, {"kind": "move", "player": pid, "from": origin, "to": dest})
    _emit(events, "move", {"player": pid, "from": origin, "to": dest})
    for spot_id in spots:
        spot = state["forage"][spot_id]
        spot["taken"] = True
        if spot["kind"] == "tree":
            _gain(state, pid, "wood")
            if "lumberjack" in player["upgrades"]:
                _gain(state, pid, "wood")
        elif spot.get("bonus") == "worm":
            _draw_artifact(state, pid, events)
        else:
            _gain(state, pid, spot["res"])
            bonus = (1 if spot.get("bonus") == "gold" else 0) \
                + (1 if "botanist" in player["upgrades"] else 0)
            _add_gold(state, bonus, pid)
        _log(state, {"kind": "forage", "player": pid, "spot": spot_id,
                     "res": spot["res"], "bonus": spot.get("bonus")})
    return None


def _act_ship(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    if not _can_ship(state, pid):
        return "The shipping bin is not available."
    items = action.get("items") or []
    if not items:
        return "Choose resources to sell."
    total, error = _sell_entries(state, pid, items)
    if error:
        return error
    state["turn_flags"]["shipped"] = True
    _emit(events, "sell", {"player": pid, "gold": total})
    return None


def _act_gift_friend(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    if not _can_gift_friend(state, pid):
        return "No gift is available right now."
    friend = action.get("friend")
    if friend not in state["players"][pid]["friends"]:
        return "Choose one of your friends."
    villager = _catalog()["villagers"][friend]
    state["turn_flags"]["gifted"] = True
    _log(state, {"kind": "gift_friend", "player": pid, "villager": friend})
    _apply_effect(state, pid, villager["gift"], events)
    return None


def _act_end_effect(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    effects = _end_effects(state, pid)
    kind = action.get("kind")
    player = state["players"][pid]
    if kind == "staircase":
        if not effects.get("staircase"):
            return "You cannot build a staircase right now."
        _remove_res(state, pid, "stone", _player_count(state))
        _descend(state, pid, events, bonus_stone="spelunker" in player["upgrades"])
        return None
    if kind == "pet":
        index = action.get("animal")
        if not isinstance(index, int) or isinstance(index, bool) or index not in effects.get("pet", []):
            return "Choose an animal to pet."
        state["shared"]["hearts"] -= 1
        state["animals"][index]["happy"] = True
        _log(state, {"kind": "pet", "player": pid, "animal": state["animals"][index]["id"]})
        _emit(events, "pet", {"player": pid, "animal": state["animals"][index]["id"]})
        return None
    if kind == "remove_joja":
        tile = action.get("tile")
        pay = action.get("pay")
        if tile not in effects.get("remove_joja", []):
            return "Choose a Joja tile to remove."
        if pay == "heart":
            if state["shared"]["hearts"] < 1:
                return "Not enough hearts."
            state["shared"]["hearts"] -= 1
        elif pay == "gold":
            if state["shared"]["gold"] < 5:
                return "Not enough gold."
            state["shared"]["gold"] -= 5
        else:
            return "Choose how to pay."
        _remove_joja(state, tile, events)
        return None
    if kind == "upgrade_tool":
        cost = effects.get("upgrade_tool")
        if not cost:
            return "You cannot upgrade your tool right now."
        _remove_res(state, pid, cost["res"], 1)
        state["shared"]["gold"] -= cost["gold"]
        player["tool_level"] += 1
        state["counts"]["tool_upgrades"] += 1
        _log(state, {"kind": "tool_upgrade", "player": pid, "level": player["tool_level"]})
        _emit(events, "tool_upgrade", {"player": pid, "level": player["tool_level"]})
        return None
    return "Unknown end-of-turn effect."


def _act_end_turn(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    if state["current_turn"] != pid:
        return "It is not your turn."
    _log(state, {"kind": "end_turn", "player": pid})
    _end_turn(state, pid, events)
    return None


def _act_next_round(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    if pid not in state["round_ready"]:
        state["round_ready"].append(pid)
    if set(_humans(state)) <= set(state["round_ready"]):
        _start_round(state, events)
    return None


def _handle_end_action(state: Dict, pid: str, kind: str) -> Tuple[List[Dict], Optional[str]]:
    events: List[Dict] = []
    if kind == "confirm_end":
        if pid not in state["ready"]:
            state["ready"].append(pid)
        return events, None
    if kind == "play_again":
        if not set(_humans(state)) <= set(state["ready"]):
            return [], "All players must confirm the final results first."
        games_played = int(state.get("games_played", 0)) + 1
        fresh = StardewValleyGame.init_game(
            {"length": state["config"]["length"], "difficulty": state["config"]["difficulty"]},
            [dict(meta) for meta in state["player_meta"].values()],
        )
        state.clear()
        state.update(fresh)
        state["games_played"] = games_played
        return events, None
    return [], "The game is over."


_HANDLERS = {
    "choose_role": _act_choose_role,
    "resolve": _act_resolve,
    "act": _act_act,
    "move": _act_move,
    "ship": _act_ship,
    "gift_friend": _act_gift_friend,
    "end_effect": _act_end_effect,
    "end_turn": _act_end_turn,
    "overflow": _act_overflow,
    "next_round": _act_next_round,
}


# --------------------------------------------------------------------------- #
# Public view
# --------------------------------------------------------------------------- #

def _public_pending(state: Dict) -> Optional[Dict[str, Any]]:
    pending = state.get("pending")
    if not pending:
        return None
    out: Dict[str, Any] = {"kind": pending["kind"], "player": pending["player"]}
    for key in ("slots", "cards", "dice", "options", "villager", "giftable", "loved",
                "marry_ok", "icon"):
        if key in pending:
            out[key] = copy.deepcopy(pending[key])
    return out


def _player_view(state: Dict, pid: str) -> Dict[str, Any]:
    player = state["players"][pid]
    meta = state["player_meta"][pid]
    return {
        "player_id": pid,
        "name": meta.get("name", pid),
        "seat": meta.get("seat", 0),
        "is_bot": bool(meta.get("is_bot")),
        "profession": player["profession"],
        "tool": player["tool"],
        "tool_level": player["tool_level"],
        "location": player["location"],
        "inventory": list(player["inventory"]),
        "capacity": _capacity(state, pid),
        "items": list(player["items"]),
        "upgrades": list(player["upgrades"]),
        "friends": list(player["friends"]),
        "spouse": player.get("spouse"),
        "stats": dict(player["stats"]),
    }


def _goals_view(state: Dict) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for goal_id in state["goals"]:
        current, target = _goal_progress(state, goal_id)
        out.append({"id": goal_id, "current": current, "target": target,
                    "done": current >= target})
    return out


def _bundles_view(state: Dict) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for room, bundle in state["bundles"].items():
        entry: Dict[str, Any] = {"room": room, "revealed": bundle["revealed"],
                                 "done": bundle["done"]}
        if bundle["revealed"] or bundle["done"]:
            card = _bundle_card(room, bundle["card"])
            remaining = _bundle_remaining(state, room)
            entry["card"] = {"id": card["id"], "en": card["en"], "zh": card["zh"]}
            entry["req"] = [
                {"cat": req["cat"], "need": int(req["n"]) * _player_count(state),
                 "got": int(bundle["donated"].get(req["cat"], 0)),
                 "remaining": remaining.get(req["cat"], 0)}
                for req in card["req"]
            ]
            entry["alternatives"] = len(state["bundle_pool"].get(room) or [])
        out.append(entry)
    return out


def _forage_view(state: Dict) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for spot_id in sorted(state["forage"], key=lambda name: (name[0], int(name[1:]))):
        spot = state["forage"][spot_id]
        hidden = spot["kind"] == "forage" and not spot["taken"]
        out.append({"id": spot_id, "kind": spot["kind"], "edge": list(spot["edge"]),
                    "taken": spot["taken"],
                    "res": None if hidden else spot["res"],
                    "bonus": None if hidden else spot.get("bonus")})
    return out


def _turn_view(state: Dict) -> Dict[str, Any]:
    pid = state["current_turn"]
    if not pid:
        return {}
    player = state["players"][pid]
    location = player["location"]
    return {
        "player": pid,
        "stage": state["turn_stage"],
        "location": location,
        "actions_left": state["actions_left"],
        "actions_total": state["actions_total"],
        "actions_done": state["actions_done"],
        "moves_left": state["moves_left"],
        "forage_limit": _forage_limit(state, pid),
        "adjacent": _adjacent(location) if location else [],
        "can_move": _can_move(state, pid),
        "can_ship": _can_ship(state, pid),
        "can_gift_friend": _can_gift_friend(state, pid),
        "end_effects": _end_effects(state, pid),
        "flags": dict(state["turn_flags"]),
    }


def _summary(state: Dict) -> Dict[str, Any]:
    return {
        "win": bool(state["winner_ids"]),
        "reason": state.get("end_reason"),
        "goals": _goals_view(state),
        "bundles": _bundles_view(state),
        "players": [
            {"player_id": pid, "name": state["player_meta"][pid].get("name", pid),
             "stats": dict(state["players"][pid]["stats"]),
             "friends": len(state["players"][pid]["friends"]),
             "items": list(state["players"][pid]["items"]),
             "upgrades": list(state["players"][pid]["upgrades"])}
            for pid in state["turn_order"]
        ],
    }


def _build_view(state: Dict, viewer_id: str) -> Dict[str, Any]:
    config = dict(state["config"])
    config.pop("seed", None)
    view: Dict[str, Any] = {
        "game_id": GAME_ID,
        "you": viewer_id,
        "config": config,
        "phase": state["phase"],
        "round": state["round"],
        "total_rounds": state["total_rounds"],
        "cards_per_season": state["cards_per_season"],
        "season": state["season"],
        "season_index": state["season_index"],
        "final_round": bool(state.get("final_round")),
        "round_stage": state["round_stage"],
        "season_card": copy.deepcopy(state.get("season_card")),
        "season_log": list(state.get("season_log") or []),
        "round_flags": dict(state["round_flags"]),
        "round_ready": list(state["round_ready"]),
        "shared": dict(state["shared"]),
        "start_player": state["start_player"],
        "current_turn": state["current_turn"],
        "turn": _turn_view(state),
        "actor": _actor(state),
        "pending": _public_pending(state),
        "overflow": {pid: list(entries) for pid, entries in state["overflow"].items() if entries},
        "setup_waiting": [pid for pid in state["turn_order"]
                          if not state["players"][pid]["profession"]],
        "players": [_player_view(state, pid) for pid in state["turn_order"]],
        "goals": _goals_view(state),
        "bundles": _bundles_view(state),
        "field": copy.deepcopy(state["field"]),
        "fish_track": list(state["fish_track"]),
        "fish_bag_count": len(state["decks"]["fish"]),
        "forage": _forage_view(state),
        "joja": list(state["joja"]),
        "buildings": {"available": list(state["buildings"]["available"]),
                      "built": list(state["buildings"]["built"])},
        "animals": copy.deepcopy(state["animals"]),
        "museum": copy.deepcopy(state["museum"]),
        "mine": {"level": state["mine"]["level"], "grid": copy.deepcopy(state["mine"]["grid"]),
                 "bottom": MINE_BOTTOM},
        "location_actions": {loc: _available_actions(state, loc) for loc in LOCATION_IDS},
        "legal_actions": _legal_actions(state, viewer_id),
        "ready": list(state["ready"]),
        "game_over": state["game_over"],
        "winner_ids": list(state["winner_ids"]),
        "end_reason": state.get("end_reason"),
        "summary": _summary(state) if state["game_over"] else None,
        "log": copy.deepcopy(state["log"]),
        "games_played": state.get("games_played", 0),
        "catalog": _catalog(),
    }
    return view


# --------------------------------------------------------------------------- #
# Bot
# --------------------------------------------------------------------------- #

def _needs(state: Dict) -> Dict[str, int]:
    needs: Dict[str, int] = {}
    for room, bundle in state["bundles"].items():
        if bundle["done"] or not bundle["revealed"]:
            continue
        for cat, count in _bundle_remaining(state, room).items():
            needs[cat] = needs.get(cat, 0) + count
    return needs


def _goals_open(state: Dict) -> List[str]:
    return [goal_id for goal_id in state["goals"] if not _goal_done(state, goal_id)]


def _team_hold(state: Dict) -> Dict[str, int]:
    held: Dict[str, int] = {}
    for pid in state["turn_order"]:
        for entry in state["players"][pid]["inventory"]:
            for cat in _entry_cats(entry):
                held[cat] = held.get(cat, 0) + 1
    return held


def _net_needs(state: Dict) -> Dict[str, int]:
    needs = _needs(state)
    held = _team_hold(state)
    return {cat: max(0, count - held.get(cat, 0)) for cat, count in needs.items()}


def _wants_descent(state: Dict, pid: str) -> bool:
    goals_open = _goals_open(state)
    if "mine" in goals_open and state["mine"]["level"] < MINE_BOTTOM:
        return True
    if "tools" in goals_open:
        cost = _tool_upgrade_cost(state, pid)
        if cost:
            needed = {"copper_ore": 1, "iron_ore": 5, "gold_ore": 9}.get(cost["res"], 1)
            if state["mine"]["level"] < needed:
                return True
    return False


def _animal_need(state: Dict) -> int:
    need = _net_needs(state).get("animal", 0)
    if "animals" in _goals_open(state):
        current, target = _goal_progress(state, "animals")
        need = max(need, target - current)
    return need


def _wood_wanted(state: Dict) -> bool:
    return (_net_needs(state).get("wood", 0) > 0
            or "buildings" in _goals_open(state)
            or _animal_need(state) > 0)


def _stone_demand(state: Dict, pid: str) -> int:
    need = _player_count(state) if _wants_descent(state, pid) else 0
    if "buildings" in _goals_open(state):
        need = max(need, 2)
    return need


def _spot_priority(state: Dict, spot_id: str) -> int:
    spot = state["forage"].get(spot_id)
    if not spot or spot["taken"]:
        return -1
    if spot["kind"] == "tree":
        return 3 if _wood_wanted(state) else 1
    if _net_needs(state).get("forage", 0) > 0:
        return 2
    return 1


def _edge_forage_value(state: Dict, spots: List[str]) -> int:
    net = _net_needs(state)
    goals_open = _goals_open(state)
    wood_want = _wood_wanted(state)
    forage_want = net.get("forage", 0) > 0
    value = 0
    for spot_id in spots:
        spot = state["forage"].get(spot_id)
        if not spot or spot["taken"]:
            continue
        if spot["kind"] == "tree":
            value += 34 if wood_want else 8
        else:
            value += 20 if forage_want else 8
            if "museum" in goals_open:
                value += 4
    return min(value, 44)


def _late_game(state: Dict) -> bool:
    return state["round"] >= state["total_rounds"] - 2


def _donatable_indices(state: Dict, pid: str) -> List[int]:
    remaining: Dict[str, int] = {}
    for room, bundle in state["bundles"].items():
        if bundle["done"] or not bundle["revealed"]:
            continue
        for cat, count in _bundle_remaining(state, room).items():
            remaining[cat] = remaining.get(cat, 0) + count
    out: List[int] = []
    for index, entry in enumerate(state["players"][pid]["inventory"]):
        for cat in _entry_cats(entry):
            if remaining.get(cat, 0) > 0:
                remaining[cat] -= 1
                out.append(index)
                break
    return out


def _bot_surplus(state: Dict, pid: str) -> List[str]:
    player = state["players"][pid]
    needs = _needs(state)
    goals_open = _goals_open(state)
    hearts_needed = bool(_needs_bundles(state) and _unrevealed_rooms(state))
    giftable = sum(1 for entry in player["inventory"] if _meta(entry).get("gift") is not False)
    stone_keep = _stone_demand(state, pid)
    wood_keep = 3 if _wood_wanted(state) else 0
    ore_keep = 2 if "tools" in goals_open else 0
    kept = {"stone": 0, "wood": 0, "ore": 0}
    keep_cap = {"stone": stone_keep, "wood": wood_keep, "ore": ore_keep}
    out: List[str] = []
    crab_on_track = any(_meta(res).get("water") == "crab" for res in state["fish_track"])
    for entry in player["inventory"]:
        meta = _meta(entry)
        cat = meta["cat"]
        cats = _entry_cats(entry)
        if any(needs.get(name, 0) > 0 for name in cats):
            continue
        if cat in ("artifact", "mineral") and ("museum" in goals_open or hearts_needed):
            continue
        if cat == "geode" and ("museum" in goals_open or hearts_needed or needs.get("geode", 0) > 0):
            continue
        if cat == "bug" and (needs.get("bug", 0) > 0 or crab_on_track):
            continue
        if cat in keep_cap and kept[cat] < keep_cap[cat]:
            kept[cat] += 1
            continue
        if hearts_needed and meta.get("gift") is not False and giftable <= 2:
            continue
        out.append(entry)
    return out


def _giftable_entries(state: Dict, pid: str) -> List[str]:
    return [entry for entry in state["players"][pid]["inventory"]
            if _meta(entry).get("gift") is not False]


def _bot_building_choice(state: Dict, pid: str) -> Optional[str]:
    built = set(state["buildings"]["built"])
    buildings = _data()["buildings"]
    animal_need = _animal_need(state) > 0
    best: Optional[Tuple[int, str]] = None
    for building_id in state["buildings"]["available"]:
        if building_id in built:
            continue
        cost = buildings[building_id]["cost"]
        if state["shared"]["gold"] < int(cost.get("gold", 0)):
            continue
        if any(_count_res(state, pid, res) < int(cost.get(res, 0)) for res in ("wood", "stone")):
            continue
        priority = 0
        if building_id in ("coop", "barn") and animal_need:
            priority = 3
        elif "buildings" in _goals_open(state):
            priority = 2
        elif building_id in ("coop", "barn"):
            priority = 1
        total = priority * 100 - int(cost.get("gold", 0))
        if best is None or total > best[0]:
            best = (total, building_id)
    return best[1] if best else None


def _bot_animal_choice(state: Dict) -> List[str]:
    animals = _data()["animals"]
    built = set(state["buildings"]["built"])
    gold = state["shared"]["gold"]
    need = _animal_need(state)
    if need <= 0:
        return []
    options = sorted((int(meta["cost"]), animal_id) for animal_id, meta in animals.items()
                     if meta["building"] in built)
    picks: List[str] = []
    while need > 0 and options and len(picks) < 2:
        cost, animal_id = options[0]
        if gold < cost:
            break
        picks.append(animal_id)
        gold -= cost
        need -= 1
    return picks


def _bot_score(state: Dict, pid: str, location: str, act: str) -> int:
    player = state["players"][pid]
    inventory = player["inventory"]
    net = _net_needs(state)
    goals_open = _goals_open(state)
    shared = state["shared"]
    count = _player_count(state)
    needs_bundles = _needs_bundles(state)
    unrevealed = _unrevealed_rooms(state) if needs_bundles else []
    hearts_short = max(0, len(unrevealed) * count - shared["hearts"]) if unrevealed else 0
    cats = [_meta(entry)["cat"] for entry in inventory]
    built = set(state["buildings"]["built"])
    late = _late_game(state)

    def want(*wanted: str) -> int:
        return sum(net.get(cat, 0) for cat in wanted)

    if act == "community":
        if not needs_bundles:
            return 0
        donations = len(_donatable_indices(state, pid))
        if donations >= 2:
            return 98 + min(donations, 6)
        if unrevealed and shared["hearts"] >= count:
            return 93
        if donations == 1:
            return 96 if late else 84
        for room, bundle in state["bundles"].items():
            if bundle["done"] or not bundle["revealed"]:
                continue
            gold_need = _bundle_remaining(state, room).get("gold", 0)
            if gold_need and shared["gold"] >= gold_need + 3 and "gold" not in goals_open:
                return 84
        return 0
    if act == "friend":
        if not _giftable_entries(state, pid):
            return 0
        score = 34
        if hearts_short > 0:
            score = 80 + min(10, hearts_short)
        if "friends" in goals_open:
            current, target = _goal_progress(state, "friends")
            if current < target:
                score = max(score, 74)
        return score
    if act == "museum":
        items = [cat for cat in cats if cat in ("artifact", "mineral")]
        if not items:
            return 0
        if "museum" in goals_open:
            return 94 + min(len(items), 6)
        if want("mineral", "artifact") > 0:
            return 28
        return 62 + 4 * min(len(items), 5)
    if act == "geode":
        geodes = sum(1 for cat in cats if cat == "geode")
        if not geodes:
            return 0
        score = 58 + 4 * min(geodes, 5)
        if want("ore", "mineral", "artifact", "geode") > 0 or "museum" in goals_open:
            score += 14
        if "tools" in goals_open:
            score += 8
        return score
    if act == "shop":
        score = 0
        surplus = _bot_surplus(state, pid)
        gold_target = 10 * count if "gold" in goals_open else 0
        if surplus and (gold_target > shared["gold"] or shared["gold"] < 4):
            score = max(score, 62)
        empty = any(crop is None for crop in state["field"])
        options = _seed_options(state)
        want_crop = want("crop") > 0 or "gold" in goals_open or "pantry" in unrevealed
        if shared["gold"] >= 1 and empty and options and want_crop and not late:
            score = max(score, 76 if want("crop") > 0 else 50)
        return score
    if act == "water":
        crops = [crop for crop in state["field"] if crop is not None]
        if not crops:
            return 0
        score = 38 + 4 * len(crops)
        if want("crop") > 0:
            score += 26
        if "gold" in goals_open:
            score += 8
        return score
    if act == "collect_animals":
        if not state["animals"]:
            return 0
        score = 30
        if want("animal") > 0:
            score += 36
        if "gold" in goals_open:
            score += 6
        return score
    if act == "buy_animals":
        if _animal_need(state) <= 0:
            return 0
        animals = _data()["animals"]
        affordable = [meta for meta in animals.values()
                      if meta["building"] in built and shared["gold"] >= int(meta["cost"])]
        if not affordable:
            return 0
        if "animals" in goals_open:
            current, target = _goal_progress(state, "animals")
            if current < target:
                return 90
        if late:
            return 20
        return 82
    if act == "building":
        choice = _bot_building_choice(state, pid)
        if choice is None:
            return 0
        if "buildings" in goals_open:
            return 92
        if choice in ("coop", "barn"):
            return 90 if _animal_need(state) > 0 else 40
        return 40
    if act == "mine":
        score = 16
        outputs = want("ore", "geode", "bug", "mineral", "artifact")
        if outputs > 0:
            score += 24 + min(9, 3 * outputs)
        if "mine" in goals_open:
            score += 36
        if "museum" in goals_open:
            score += 12
        if "tools" in goals_open:
            score += 12
        if "buildings" in goals_open:
            score += 6
        if _wants_descent(state, pid) and _count_res(state, pid, "stone") >= count:
            score += 6
        return score
    if act.startswith("fish_"):
        water = act.split("_", 1)[1]
        matching = [res for res in state["fish_track"] if _meta(res).get("water") == water]
        crabs = [res for res in state["fish_track"] if _meta(res).get("water") == "crab"]
        if not matching and not crabs:
            return 6
        score = 34
        if matching and want("fish") > 0:
            score += 34
        if crabs and want("crab") > 0 and _count_res(state, pid, "bug_meat") > 0:
            score += 20
        if "legendary" in goals_open:
            current, target = _goal_progress(state, "legendary")
            if current < target and any(_meta(res).get("legendary") for res in matching):
                score += 44
        if "gold" in goals_open:
            score += 8
        return score
    return 0


def _bot_action_for(state: Dict, pid: str, location: str, act: str) -> Dict[str, Any]:
    player = state["players"][pid]
    inventory = player["inventory"]
    base: Dict[str, Any] = {"type": "act", "act": act}
    if player["location"] is None:
        base["location"] = location
    if act == "museum":
        base["items"] = [entry for entry in inventory
                         if _meta(entry)["cat"] in ("artifact", "mineral")]
    elif act == "shop":
        goals_open = _goals_open(state)
        sell = _bot_surplus(state, pid) if ("gold" in goals_open or state["shared"]["gold"] < 5) else []
        base["sell"] = sell
        gold = state["shared"]["gold"]
        crop_need = _net_needs(state).get("crop", 0) > 0
        limit = 0 if _late_game(state) else (2 if crop_need else 1)
        buy: List[str] = []
        options = sorted(_seed_options(state),
                         key=lambda crop: (-int(_meta(crop)["field"]), -int(_meta(crop)["value"])))
        for crop in options:
            slot = int(_meta(crop)["field"]) - 1
            if state["field"][slot] is None and gold >= 1 and len(buy) < limit:
                buy.append(crop)
                gold -= 1
        base["buy"] = buy
    elif act == "community":
        ops: List[Dict[str, Any]] = []
        count = _player_count(state)
        hearts = state["shared"]["hearts"]
        if _needs_bundles(state):
            for room in _unrevealed_rooms(state):
                if hearts < count:
                    break
                ops.append({"op": "reveal", "room": room})
                hearts -= count
            if not _unrevealed_rooms(state) or hearts >= 2 * count:
                built = set(state["buildings"]["built"])
                bug_ready = any(_count_res(state, pid, "bug_meat") > 0 for pid in state["turn_order"])
                for room, bundle in state["bundles"].items():
                    if hearts < count:
                        break
                    if bundle["done"] or not bundle["revealed"] or bundle["donated"]:
                        continue
                    if not state["bundle_pool"].get(room):
                        continue
                    remaining = _bundle_remaining(state, room)
                    hard = ("animal" in remaining and not ({"coop", "barn"} & built)) \
                        or ("crab" in remaining and not bug_ready)
                    if hard:
                        ops.append({"op": "replace", "room": room})
                        hearts -= count
                        break
        available = list(inventory)
        for room, bundle in state["bundles"].items():
            if bundle["done"] or not bundle["revealed"]:
                continue
            remaining = _bundle_remaining(state, room)
            items: List[str] = []
            taken: List[str] = []
            for entry in available:
                match = None
                for candidate in _entry_cats(entry):
                    if remaining.get(candidate, 0) > 0:
                        match = candidate
                        break
                if match is None:
                    continue
                remaining[match] -= 1
                items.append(entry)
                taken.append(entry)
            for entry in taken:
                available.remove(entry)
            gold_need = remaining.get("gold", 0)
            gold_amount = 0
            if gold_need and "gold" not in _goals_open(state):
                gold_amount = min(gold_need, state["shared"]["gold"] - 2)
            if items or gold_amount > 0:
                op: Dict[str, Any] = {"op": "donate", "room": room, "items": items}
                if gold_amount > 0:
                    op["gold"] = gold_amount
                ops.append(op)
        base["ops"] = ops
    elif act == "building":
        base["building"] = _bot_building_choice(state, pid)
    elif act == "buy_animals":
        base["animals"] = _bot_animal_choice(state)
    elif act.startswith("fish_"):
        crab = any(_meta(res).get("water") == "crab" for res in state["fish_track"])
        if crab and _count_res(state, pid, "bug_meat") >= 1 and not _needs(state).get("bug", 0):
            base["bug"] = 1
    return base


def _best_mine_option(state: Dict, pid: str, options: List[Dict[str, Any]]) -> int:
    goals_open = _goals_open(state)
    needs = _needs(state)
    descend = _wants_descent(state, pid)
    stone_need = _stone_demand(state, pid)

    def score(option: Dict[str, Any]) -> int:
        reward = option["reward"]
        if reward == "stairs":
            return 34 if descend else 10
        if reward == "ore":
            return 24 + (8 if needs.get("ore", 0) or "tools" in goals_open else 0)
        if reward == "gem":
            return 24 + (10 if "museum" in goals_open else 0) \
                + (6 if needs.get("mineral", 0) or needs.get("artifact", 0) else 0)
        if reward == "chest":
            return 20
        if reward == "geode":
            return 17 + (6 if needs.get("geode", 0) else 0)
        if reward == "event":
            return 15
        if reward == "bug":
            return 12 + (8 if needs.get("bug", 0) else 0)
        if reward in ("stone", "stone2"):
            return 10 + (10 if stone_need > 0 else 0)
        return -12

    return max(range(len(options)), key=lambda index: score(options[index]))


_UPGRADE_PRIORITY = (
    "tracker", "angler", "rancher", "prospector", "lumberjack", "green_thumb",
    "spelunker", "bait_master", "botanist", "fish_monger", "geologist", "harvest_moon",
)


def _bot_upgrade(state: Dict, pid: str, cards: List[str]) -> str:
    owned = set(state["players"][pid]["upgrades"])
    for key in _UPGRADE_PRIORITY:
        if key in cards and key not in owned:
            return key
    return cards[0]


def _bot_resolve(state: Dict, pid: str, pending: Dict[str, Any]) -> Dict[str, Any]:
    kind = pending["kind"]
    if kind == "quality":
        slots = pending["slots"]
        best = max(slots, key=lambda slot: int(_meta(state["field"][slot]["res"])["value"]))
        return {"type": "resolve", "kind": "quality", "slot": best}
    if kind == "crow":
        slots = pending["slots"]
        worst = min(slots, key=lambda slot: int(_meta(state["field"][slot]["res"])["value"]))
        return {"type": "resolve", "kind": "crow", "slot": worst}
    if kind == "upgrade":
        return {"type": "resolve", "kind": "upgrade",
                "card": _bot_upgrade(state, pid, pending["cards"])}
    if kind == "mine":
        return {"type": "resolve", "kind": "mine",
                "option": _best_mine_option(state, pid, pending["options"])}
    if kind == "friend":
        player = state["players"][pid]
        needs = _needs(state)
        giftable = pending["giftable"]
        if not giftable:
            return {"type": "resolve", "kind": "friend", "gift": None}

        def worth(entry: str) -> int:
            meta = _meta(entry)
            score = 100 - int(meta["value"])
            if entry in pending["loved"]:
                score += 40
            if needs.get(meta["cat"], 0) > 0:
                score -= 60
            return score

        action: Dict[str, Any] = {"type": "resolve", "kind": "friend",
                                  "gift": max(giftable, key=worth)}
        if pending.get("marry_ok"):
            action["marry"] = True
        return action
    return {"type": "resolve", "kind": kind}


def _bot_overflow(state: Dict, pid: str) -> Dict[str, Any]:
    player = state["players"][pid]
    combined = player["inventory"] + list(state["overflow"].get(pid) or [])
    needs = _needs(state)
    goals_open = _goals_open(state)

    def score(entry: str) -> int:
        meta = _meta(entry)
        value = int(meta["value"]) + (2 if _quality(entry) else 0)
        if any(needs.get(cat, 0) > 0 for cat in _entry_cats(entry)):
            value += 10
        if meta["cat"] in ("artifact", "mineral") and ("museum" in goals_open or "museum" in needs):
            value += 8
        if meta["cat"] == "geode" and ("museum" in goals_open or needs.get("geode", 0) > 0):
            value += 6
        if meta["cat"] in ("wood", "stone") and (_wood_wanted(state) or _stone_demand(state, pid) > 0):
            value += 6
        if meta["cat"] == "ore" and "tools" in goals_open:
            value += 6
        return value

    ranked = sorted(combined, key=score, reverse=True)
    return {"type": "overflow", "keep": ranked[:_capacity(state, pid)]}


def _bot_role(state: Dict, pid: str) -> Dict[str, Any]:
    order = state["turn_order"]
    index = order.index(pid)
    profession = PROFESSION_IDS[index % len(PROFESSION_IDS)]
    tool = {"farmer": "watering_can", "fisher": "fishing_rod",
            "forager": "hoe", "miner": "pickaxe"}[profession]
    return {"type": "choose_role", "profession": profession, "tool": tool}


def _bot_end_effect(state: Dict, pid: str) -> Optional[Dict[str, Any]]:
    effects = _end_effects(state, pid)
    goals_open = _goals_open(state)
    shared = state["shared"]
    if effects.get("staircase") and _wants_descent(state, pid):
        return {"type": "end_effect", "kind": "staircase"}
    if effects.get("upgrade_tool"):
        if "tools" in goals_open or (shared["gold"] >= 6 and "gold" not in goals_open):
            return {"type": "end_effect", "kind": "upgrade_tool"}
    hearts_free = not (_needs_bundles(state) and _unrevealed_rooms(state))
    if effects.get("remove_joja"):
        joja = _catalog()["joja"]
        artisan = state["config"]["difficulty"] == "artisan"
        important = {"mine", "shop", "friend", "community", "museum",
                     "building", "buy_animals", "geode"}
        tiles = [tile for tile in effects["remove_joja"]
                 if artisan or joja[tile]["blocks"] in important]
        if tiles:
            if hearts_free and shared["hearts"] >= 2:
                return {"type": "end_effect", "kind": "remove_joja",
                        "tile": tiles[0], "pay": "heart"}
            if shared["gold"] >= 8 and "gold" not in goals_open:
                return {"type": "end_effect", "kind": "remove_joja",
                        "tile": tiles[0], "pay": "gold"}
    if effects.get("pet") and hearts_free and shared["hearts"] >= 3:
        return {"type": "end_effect", "kind": "pet", "animal": effects["pet"][0]}
    return None


def _best_location_score(state: Dict, pid: str, location: str) -> Tuple[int, Optional[str]]:
    best = 0
    best_act = None
    for act in _available_actions(state, location):
        score = _bot_score(state, pid, location, act)
        if score > best:
            best = score
            best_act = act
    return best, best_act


def _bot_turn(state: Dict, pid: str) -> Dict[str, Any]:
    player = state["players"][pid]
    if _can_ship(state, pid):
        surplus = _bot_surplus(state, pid)
        if surplus:
            return {"type": "ship", "items": surplus}
    if _can_gift_friend(state, pid):
        friends = player["friends"]
        preferred = ("upgrade_tool", "heart1", "heart2", "gold2", "item", "remove_joja")
        chosen = friends[0]
        for friend in friends:
            if _catalog()["villagers"][friend]["gift"] in preferred:
                chosen = friend
                break
        return {"type": "gift_friend", "friend": chosen}
    if state["turn_stage"] == "end":
        effect = _bot_end_effect(state, pid)
        if effect:
            return effect
        return {"type": "end_turn"}
    location = player["location"]
    if location is None:
        best: Optional[Tuple[int, str, str]] = None
        for candidate in LOCATION_IDS:
            score, act = _best_location_score(state, pid, candidate)
            if act is None:
                continue
            follow = score
            for dest in _adjacent(candidate):
                spots = [spot for spot in _edge_spots(candidate, dest)
                         if not state["forage"][spot]["taken"]]
                dest_score, dest_act = _best_location_score(state, pid, dest)
                if dest_act is None:
                    continue
                follow = max(follow, dest_score + _edge_forage_value(state, spots))
            total = score + follow
            if best is None or total > best[0]:
                best = (total, candidate, act)
        if best is None:
            return {"type": "end_turn"}
        return _bot_action_for(state, pid, best[1], best[2])
    current_score, current_act = _best_location_score(state, pid, location)
    if _can_move(state, pid):
        best_move: Optional[Tuple[int, str, List[str]]] = None
        for dest in _adjacent(location):
            dest_score, dest_act = _best_location_score(state, pid, dest)
            spots = [spot for spot in _edge_spots(location, dest)
                     if not state["forage"][spot]["taken"]]
            if dest_act is None and (not spots or current_act is not None):
                continue
            total = (dest_score if dest_act is not None else 0) + _edge_forage_value(state, spots)
            if best_move is None or total > best_move[0]:
                ranked = sorted(spots, key=lambda spot: _spot_priority(state, spot), reverse=True)
                best_move = (total, dest, ranked[:_forage_limit(state, pid)])
        if best_move is not None and best_move[0] >= current_score + 4:
            return {"type": "move", "to": best_move[1], "forage": best_move[2]}
    if current_act is None:
        return {"type": "end_turn"}
    return _bot_action_for(state, pid, location, current_act)


def _bot_choose(state: Dict, pid: str) -> Optional[Dict[str, Any]]:
    if state.get("game_over") or pid not in state["players"]:
        return None
    if state["overflow"].get(pid):
        return _bot_overflow(state, pid)
    pending = state.get("pending")
    if pending and pending.get("player") == pid:
        return _bot_resolve(state, pid, pending)
    if state["phase"] == "setup":
        return _bot_role(state, pid)
    if state["phase"] == "action" and state["current_turn"] == pid:
        return _bot_turn(state, pid)
    return None


def _safe_bot_action(state: Dict, pid: str, action: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not action:
        return None
    probe = copy.deepcopy(state)
    _, error = StardewValleyGame.apply_action(probe, pid, dict(action))
    if error is None:
        return action
    legal = _legal_actions(state, pid)
    if "end_turn" in legal:
        return {"type": "end_turn"}
    if "next_round" in legal:
        return {"type": "next_round"}
    if "overflow" in legal:
        return _bot_overflow(state, pid)
    return None


# --------------------------------------------------------------------------- #
# Game module
# --------------------------------------------------------------------------- #

class StardewValleyGame:
    game_id = GAME_ID
    min_players = 1
    max_players = 4
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        notify_confirmed_end=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not (StardewValleyGame.min_players <= len(players) <= StardewValleyGame.max_players):
            raise ValueError("Stardew Valley supports 1 to 4 players")
        meta: Dict[str, Dict[str, Any]] = {}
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
        cards_per_season = 4 if cfg["length"] == "standard" else 2
        goal_count = 4 if cfg["length"] == "standard" else 2
        state: Dict[str, Any] = {
            "version": 1,
            "config": cfg,
            "base_seed": str(cfg.get("seed", secrets.token_hex(16))),
            "rng_counter": 0,
            "player_meta": meta,
            "turn_order": order,
            "start_player": order[0],
            "players": {
                pid: {
                    "profession": None,
                    "tool": None,
                    "tool_level": 0,
                    "location": None,
                    "inventory": [],
                    "items": [],
                    "upgrades": [],
                    "friends": [],
                    "spouse": None,
                    "stats": {"actions": 0, "gold_earned": 0, "fish_caught": 0,
                              "crops_harvested": 0, "donations": 0},
                }
                for pid in order
            },
            "shared": {"gold": START_GOLD, "hearts": 0},
            "phase": "setup",
            "round": 0,
            "cards_per_season": cards_per_season,
            "total_rounds": cards_per_season * len(SEASONS),
            "season": SEASONS[0],
            "season_index": 0,
            "season_deck": [],
            "deck_index": 0,
            "season_card": None,
            "season_queue": [],
            "season_log": [],
            "card_drawn": False,
            "round_stage": "card",
            "round_flags": {"shipping": False, "gift": False},
            "round_ready": [],
            "final_round": False,
            "turn_order_round": [],
            "turn_index": 0,
            "current_turn": None,
            "turn_stage": "act",
            "actions_done": 0,
            "actions_total": 2,
            "actions_left": 0,
            "moves_left": 0,
            "turn_flags": {"shipped": False, "gifted": False},
            "pending": None,
            "upgrade_queue": [],
            "overflow": {},
            "goals": [],
            "bundles": {},
            "bundle_pool": {},
            "field": [None] * FIELD_SLOTS,
            "fish_track": [],
            "forage": {},
            "joja": [],
            "buildings": {"available": [], "built": []},
            "animals": [],
            "museum": {"slots": [None] * (MUSEUM_COLS * MUSEUM_ROWS), "donated": 0,
                       "cols_rewarded": [False] * MUSEUM_COLS},
            "mine": {"level": 1, "grid": []},
            "decks": {},
            "counts": {"legendary_caught": 0, "tool_upgrades": 0},
            "game_over": False,
            "winner_ids": [],
            "end_reason": None,
            "ready": [],
            "log": [],
            "games_played": 0,
        }
        data = _data()
        state["season_deck"] = _build_season_deck(state, cards_per_season)
        state["goals"] = _shuffled(state, [goal["id"] for goal in data["goals"]])[:goal_count]
        rooms = [room["id"] for room in data["bundle_rooms"]]
        if cfg["length"] == "short":
            rooms = _shuffled(state, rooms)[:3]
        for room in rooms:
            pool = _shuffled(state, [card["id"] for card in data["bundles"][room]])
            state["bundles"][room] = {"card": pool.pop(), "revealed": False,
                                      "done": False, "donated": {}}
            state["bundle_pool"][room] = pool
        state["field"][1] = {"res": "parsnip", "quality": False}
        state["decks"] = {
            "villagers": _shuffled(state, [entry["id"] for entry in data["villagers"]]),
            "villager_discard": [],
            "items": _shuffled(state, list(data["items"].keys())),
            "epic": _shuffled(state, list(data["epic_items"].keys())),
            "events": _shuffled(state, [entry["id"] for entry in data["events"]]),
            "mine_events": _shuffled(state, [entry["id"] for entry in data["mine_events"]]),
            "fish": _shuffled(state, list(data["fish_bag"])),
            "artifacts": _shuffled(state, list(data["artifact_bag"])),
            "upgrades": {name: _shuffled(state, [key for key, entry in data["upgrades"].items()
                                                if entry["profession"] == name])
                         for name in PROFESSION_IDS},
            "bundle_rewards": _shuffled(state, list(data["bundle_rewards"])),
        }
        _refill_fish(state)
        _setup_forage(state, state["season"])
        optional = _shuffled(state, [key for key, entry in data["buildings"].items()
                                     if not entry.get("always")])[:2]
        state["buildings"]["available"] = ["coop", "barn"] + optional
        state["mine"]["grid"] = _new_mine_grid(state, 1)
        _log(state, {"kind": "setup", "goals": list(state["goals"])})
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        return _legal_actions(state, player_id)

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "unknown player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        if state["game_over"]:
            return _handle_end_action(state, player_id, kind)
        if kind not in _legal_actions(state, player_id):
            return [], "That is not something you can do right now."
        handler = _HANDLERS.get(kind)
        if handler is None:
            return [], "unknown action"
        candidate = copy.deepcopy(state)
        events: List[Dict] = []
        error = handler(candidate, player_id, action, events)
        if error:
            return [], error
        _check_win(candidate, events)
        _pump(candidate, events)
        state.clear()
        state.update(candidate)
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        return _build_view(state, viewer_id)

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        action = _safe_bot_action(state, bot_id, _bot_choose(state, bot_id))
        if action is None:
            return None
        return {**action, "delay_ms": 450}

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)


SERVER_HOOKS = StardewValleyGame.SERVER_HOOKS
