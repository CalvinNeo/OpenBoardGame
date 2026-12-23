"""Fromage (奶酪世家) — rules implementation.

Rule source: R2i Games official rulebook (2023-12-08), the setup-page board art
and the Board Game Arena help pages. Layout approximations (2/3-player blocked
spaces, Villes space L, customer tie values) are documented in
designs/task267.md.
"""
from __future__ import annotations

import copy
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks


DATA: Dict[str, Any] = json.loads(
    (Path(__file__).parent / "assets" / "fromage" / "data.json").read_text(encoding="utf-8")
)
VENUES: List[str] = list(DATA["venues"])
RESOURCES: List[str] = list(DATA["resources"])
TYPES: List[str] = list(DATA["types"])
SPACE: Dict[str, Dict[str, Any]] = {}
SPACE_VENUE: Dict[str, str] = {}
VENUE_SPACES: Dict[str, List[Dict[str, Any]]] = {}
for _venue in VENUES:
    VENUE_SPACES[_venue] = list(DATA[_venue]["spaces"])
    for _space in VENUE_SPACES[_venue]:
        SPACE[_space["id"]] = _space
        SPACE_VENUE[_space["id"]] = _venue
SHELF: Dict[str, Dict[str, Any]] = {shelf["id"]: shelf for shelf in DATA["fromagerie"]["shelves"]}
PLAYER_BOARDS: Dict[str, Dict[str, Any]] = DATA["player_boards"]
BOARD_IDS: List[str] = sorted(PLAYER_BOARDS)
BLOCKED: Dict[int, Dict[str, frozenset]] = {
    int(count): {venue: frozenset(spaces) for venue, spaces in table.items()}
    for count, table in DATA["blocked"].items()
}
FREE_SAMPLES = {tuple(cell) for cell in DATA["festival"]["free_samples"]}
RUBRICS: Dict[str, Any] = DATA["rubrics"]
CUSTOMER_VALUES: Dict[str, Dict[str, int]] = DATA["customers"]["values"]
MAX_CHEESE = 15
LOG_LIMIT = 80
SEAT_SLOTS = {2: (0, 2), 3: (0, 1, 2), 4: (0, 1, 2, 3)}

ACTION_TYPES = (
    "gather", "make_cheese", "milk", "unlock", "barn",
    "end_turn", "resume_turn", "next_round", "confirm_end",
)
DISCARD_KINDS = ("structure", "livestock", "fruit", "order")
ACTION_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "slot": {"type": "integer", "minimum": 1, "maximum": 3},
        "worker": {"enum": TYPES},
        "space": {"type": "string", "minLength": 1, "maxLength": 8},
        "parlour": {"type": "integer", "minimum": 0, "maximum": 3},
        "ability": {"type": "integer", "minimum": 0, "maximum": 3},
        "order": {"type": ["string", "null"], "maxLength": 24},
        "bonus": {"type": "array", "items": {"enum": RESOURCES}, "maxItems": 2},
        "discard": {"type": ["string", "null"], "enum": list(DISCARD_KINDS) + [None]},
    },
    "required": ["type"],
    "additionalProperties": False,
}
CONFIG_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {"seed": {"type": ["integer", "null"]}},
    "additionalProperties": False,
}
ACTION_FIELDS = {
    "gather": {"type", "slot", "worker"},
    "make_cheese": {"type", "space", "order", "bonus", "discard"},
    "milk": {"type", "parlour", "space", "order", "bonus", "discard"},
    "unlock": {"type", "ability"},
    "barn": {"type", "worker"},
    "end_turn": {"type"},
    "resume_turn": {"type"},
    "next_round": {"type"},
    "confirm_end": {"type"},
}


# ---------------------------------------------------------------- helpers ---

def _quadrant(state: Dict, player_id: str) -> int:
    return (state["seat_of"][player_id] + state["rotation"]) % 4


def _current_venue(state: Dict, player_id: str) -> str:
    return state["venues"][_quadrant(state, player_id)]


def _current_resource(state: Dict, player_id: str) -> str:
    return state["resources"][_quadrant(state, player_id)]


def _blocked_ids(state: Dict, venue: str) -> frozenset:
    return BLOCKED[state["player_count"]][venue]


def _worker_available(state: Dict, player: Dict, worker: str) -> bool:
    return player["workers"].get(worker, 0) <= state["round"]


def _available_workers(state: Dict, player: Dict) -> List[str]:
    return [worker for worker in TYPES if _worker_available(state, player, worker)]


def _slot_entry(state: Dict, quadrant: int, slot: int) -> Optional[Dict]:
    return state["resource_slots"][str(quadrant)].get(str(slot))


def _slot_free(state: Dict, quadrant: int, slot: int) -> bool:
    entry = _slot_entry(state, quadrant, slot)
    return entry is None or entry["free_round"] <= state["round"]


def _free_slots(state: Dict, quadrant: int) -> List[int]:
    return [slot for slot in (1, 2, 3) if _slot_free(state, quadrant, slot)]


def _unused_resources(player: Dict) -> int:
    return (player["resources"]["structure"] + player["resources"]["livestock"]
            + player["resources"]["fruit"] + len(player["order_cards"]))


def _log(state: Dict, entry: Dict) -> None:
    entry = dict(entry)
    entry.setdefault("round", state["round"])
    state["log"].append(entry)
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


def _rng_for(state: Dict) -> random.Random:
    """Deterministic generator when the room was started from a seed."""
    counter = state.get("rng_counter", 0)
    state["rng_counter"] = counter + 1
    seed = state.get("seed")
    if isinstance(seed, int) and not isinstance(seed, bool):
        return random.Random(f"{seed}:{counter}")
    return random.Random()


def _build_order_deck(rng: random.Random) -> List[Dict]:
    copies = int(DATA["order_cards"]["copies"])
    deck: List[Dict] = []
    for ctype in TYPES:
        for age in (1, 2, 3):
            for index in range(copies):
                deck.append({"id": f"O-{ctype}-{age}-{index + 1}", "type": ctype, "age": age})
    rng.shuffle(deck)
    return deck


def _draw_order(state: Dict, rng: random.Random) -> Optional[Dict]:
    if not state["order_deck"]:
        if not state["order_discard"]:
            return None
        state["order_deck"] = state["order_discard"]
        state["order_discard"] = []
        rng.shuffle(state["order_deck"])
    return state["order_deck"].pop()


def _gain_one(state: Dict, player_id: str, kind: str, rng: random.Random) -> bool:
    player = state["players"][player_id]
    if kind == "orders":
        card = _draw_order(state, rng)
        if card is None:
            return False
        player["order_cards"].append(card)
        return True
    player["resources"][kind] += 1
    return True


def _gain(state: Dict, player_id: str, kind: str, amount: int, rng: random.Random) -> int:
    """Gain resources and apply the once-per-turn +1 resource ability."""
    player = state["players"][player_id]
    gained = 0
    for _ in range(amount):
        if _gain_one(state, player_id, kind, rng):
            gained += 1
    ability = PLAYER_BOARDS[player["board"]]["abilities"][1]
    if (player["unlocked"][1] and ability["resource"] == kind
            and not player["bonus_used"] and gained > 0):
        player["bonus_used"] = True
        if _gain_one(state, player_id, kind, rng):
            gained += 1
    return gained


def _new_player(board_id: str) -> Dict:
    return {
        "board": board_id,
        "cheese_left": MAX_CHEESE,
        "cheese_made": 0,
        "workers": {worker: 0 for worker in TYPES},
        "resources": {"structure": 0, "livestock": 0, "fruit": 0},
        "order_cards": [],
        "orders_done": 0,
        "unlocked": [False, False, False, False],
        "structures_used": 0,
        "livestock_used": 0,
        "fruit_used_cheese": 0,
        "fruit_used_jam": 0,
        "parlours_used": [False, False, False, False],
        "bonus_used": False,
        "gathered": False,
        "made_cheese": False,
        "done": False,
        "round_log": [],
    }


# ---------------------------------------------------------------- scoring ---

def _festival_score(state: Dict, player_id: str) -> Tuple[int, List[int]]:
    own = {
        (SPACE[sid]["row"], SPACE[sid]["col"])
        for sid, token in state["cheese"]["festival"].items()
        if token["pid"] == player_id
    }
    cells = own | FREE_SAMPLES
    seen = set()
    sizes: List[int] = []
    for cell in sorted(cells):
        if cell in seen:
            continue
        stack = [cell]
        seen.add(cell)
        size = 0
        while stack:
            row, col = stack.pop()
            size += 1
            for neighbour in ((row + 1, col), (row - 1, col), (row, col + 1), (row, col - 1)):
                if neighbour in cells and neighbour not in seen:
                    seen.add(neighbour)
                    stack.append(neighbour)
        sizes.append(size)
    sizes.sort(reverse=True)
    total = 0
    for size in sizes:
        if size <= 1:
            continue
        if size <= 7:
            total += RUBRICS["festival_groups"][str(size)]
        else:
            total += RUBRICS["festival_groups"]["7"] + RUBRICS["festival_extra_per"] * (size - 7)
    return total, sizes


def _fromagerie_score(state: Dict, player_id: str) -> Tuple[int, int, int]:
    shelves = set()
    bonus_points = 0
    for sid, token in state["cheese"]["fromagerie"].items():
        if token["pid"] != player_id:
            continue
        shelf = SPACE[sid]["shelf"]
        shelves.add(shelf)
        bonus = SHELF[shelf]["bonus"]
        if bonus["kind"] == "points":
            bonus_points += bonus["points"]
    covered = len(shelves)
    base = RUBRICS["fromagerie_shelves"].get(str(covered), 0) if covered else 0
    return base + bonus_points, covered, bonus_points


def _bistro_score(state: Dict, player_id: str) -> Tuple[int, int]:
    own = [sid for sid, token in state["cheese"]["bistro"].items() if token["pid"] == player_id]
    tables: Dict[str, int] = {}
    for sid in own:
        tables[SPACE[sid]["table"]] = tables.get(SPACE[sid]["table"], 0) + 1
    pairings = sum(1 for count in tables.values() if count == 2)
    row = RUBRICS["bistro_pairings"][str(min(pairings, 3))]
    points = sum(row[str(SPACE[sid]["age"])] for sid in own)
    return points, pairings


def _villes_influence(state: Dict) -> Dict[str, Dict[str, int]]:
    influence = {region["id"]: {} for region in DATA["villes"]["regions"]}
    for sid, token in state["cheese"]["villes"].items():
        for region in SPACE[sid]["regions"]:
            bucket = influence[region]
            bucket[token["pid"]] = bucket.get(token["pid"], 0) + 1
    return influence


def _villes_score(state: Dict, player_id: str) -> Tuple[int, List[Dict]]:
    values = CUSTOMER_VALUES[str(state["player_count"])]
    influence = _villes_influence(state)
    total = 0
    detail: List[Dict] = []
    for region, counts in influence.items():
        best = max(counts.values(), default=0)
        leaders = sorted(pid for pid, count in counts.items() if count == best) if best > 0 else []
        if not leaders:
            detail.append({"region": region, "outcome": "none", "points": 0, "leaders": []})
            continue
        if len(leaders) == 1:
            points = values["majority"]
            outcome = "majority"
        else:
            points = values["tie"]
            outcome = "tie"
        if player_id in leaders:
            total += points
        detail.append({"region": region, "outcome": outcome, "points": points,
                       "leaders": leaders, "influence": counts})
    return total, detail


def _orders_score(count: int) -> int:
    if count <= 0:
        return 0
    table = RUBRICS["orders_done"]
    if count <= 6:
        return table[str(count)]
    return table["6"] + RUBRICS["orders_extra_per"] * (count - 6)


def _ability_points(player: Dict) -> int:
    if not player["unlocked"][3]:
        return 0
    kind = PLAYER_BOARDS[player["board"]]["abilities"][3]["resource"]
    used = {
        "structure_used": player["structures_used"],
        "orders_done": player["orders_done"],
        "fruit_used": player["fruit_used_cheese"] + player["fruit_used_jam"],
        "livestock_used": player["livestock_used"],
    }[kind]
    return used


def _score_breakdown(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    festival, festival_sizes = _festival_score(state, player_id)
    fromagerie, shelves, shelf_points = _fromagerie_score(state, player_id)
    bistro, pairings = _bistro_score(state, player_id)
    villes, villes_detail = _villes_score(state, player_id)
    orders = _orders_score(player["orders_done"])
    fruit = player["fruit_used_cheese"] * player["fruit_used_jam"]
    ability = _ability_points(player)
    unused_total = _unused_resources(player)
    unused = unused_total // RUBRICS["unused_resources_per_point"]
    total = festival + fromagerie + bistro + villes + orders + fruit + ability + unused
    return {
        "player_id": player_id,
        "festival": festival,
        "festival_groups": festival_sizes,
        "fromagerie": fromagerie,
        "fromagerie_shelves": shelves,
        "fromagerie_bonus": shelf_points,
        "bistro": bistro,
        "bistro_pairings": pairings,
        "villes": villes,
        "villes_detail": villes_detail,
        "orders": orders,
        "fruit": fruit,
        "ability": ability,
        "unused": unused,
        "unused_total": unused_total,
        "cheese_made": player["cheese_made"],
        "total": total,
    }


def _final_report(state: Dict) -> Dict:
    rows = []
    for meta in state["player_meta"]:
        rows.append({**copy.deepcopy(meta), **_score_breakdown(state, meta["player_id"])})
    best_total = max(row["total"] for row in rows)
    finalists = [row for row in rows if row["total"] == best_total]
    best_cheese = max(row["cheese_made"] for row in finalists)
    winners = [row["player_id"] for row in finalists if row["cheese_made"] == best_cheese]
    return {"rows": rows, "winners": winners}


# ------------------------------------------------------------ legal moves ---

def _space_open(state: Dict, player_id: str, space_id: str) -> bool:
    venue = SPACE_VENUE.get(space_id)
    if venue is None or venue != _current_venue(state, player_id):
        return False
    if space_id in _blocked_ids(state, venue):
        return False
    return space_id not in state["cheese"][venue]


def _cheese_spaces(state: Dict, player_id: str) -> List[str]:
    player = state["players"][player_id]
    if player["made_cheese"] or player["cheese_left"] <= 0:
        return []
    venue = _current_venue(state, player_id)
    blocked = _blocked_ids(state, venue)
    spaces: List[str] = []
    for space in VENUE_SPACES[venue]:
        sid = space["id"]
        if sid in blocked or sid in state["cheese"][venue]:
            continue
        if not _worker_available(state, player, space["type"]):
            continue
        if space["fruit"] and player["resources"]["fruit"] < 1:
            continue
        spaces.append(sid)
    return spaces


def _parlour_spaces(state: Dict, player_id: str, index: int) -> List[str]:
    player = state["players"][player_id]
    if index < 0 or index > 3 or player["parlours_used"][index] or player["cheese_left"] <= 0:
        return []
    parlour = PLAYER_BOARDS[player["board"]]["parlours"][index]
    if player["resources"]["livestock"] < parlour["livestock"]:
        return []
    venue = _current_venue(state, player_id)
    blocked = _blocked_ids(state, venue)
    spaces: List[str] = []
    for space in VENUE_SPACES[venue]:
        sid = space["id"]
        if sid in blocked or sid in state["cheese"][venue]:
            continue
        if parlour["type"] != "any" and space["type"] != parlour["type"]:
            continue
        if parlour["age"] != 0 and space["age"] != parlour["age"]:
            continue
        if space["fruit"] and player["resources"]["fruit"] < 1:
            continue
        spaces.append(sid)
    return spaces


def _milk_spaces(state: Dict, player_id: str) -> Dict[str, List[str]]:
    return {
        str(index): spaces
        for index in range(4)
        for spaces in [_parlour_spaces(state, player_id, index)]
        if spaces
    }


def _unlockable(state: Dict, player_id: str) -> List[int]:
    player = state["players"][player_id]
    abilities = PLAYER_BOARDS[player["board"]]["abilities"]
    return [
        index for index, ability in enumerate(abilities)
        if not player["unlocked"][index] and player["resources"]["structure"] >= ability["cost"]
    ]


def _matching_orders(player: Dict, space_id: str) -> List[str]:
    space = SPACE[space_id]
    return [
        card["id"] for card in player["order_cards"]
        if card["type"] == space["type"] and card["age"] == space["age"]
    ]


# --------------------------------------------------------------- mutation ---

def _place_token(state: Dict, player_id: str, space_id: str, via: str) -> None:
    player = state["players"][player_id]
    space = SPACE[space_id]
    venue = SPACE_VENUE[space_id]
    state["cheese"][venue][space_id] = {"pid": player_id, "via": via}
    player["cheese_left"] -= 1
    player["cheese_made"] += 1
    if space["fruit"]:
        player["resources"]["fruit"] -= 1
        if space["fruit"] == "jam":
            player["fruit_used_jam"] += 1
        else:
            player["fruit_used_cheese"] += 1


def _after_cheese(state: Dict, player_id: str, space_id: str, action: Dict,
                  rng: random.Random) -> Optional[str]:
    player = state["players"][player_id]
    space = SPACE[space_id]
    venue = SPACE_VENUE[space_id]
    order_id = action.get("order")
    if order_id is not None:
        card = next((item for item in player["order_cards"] if item["id"] == order_id), None)
        if card is None:
            return "That order card is not in your hand"
        if card["type"] != space["type"] or card["age"] != space["age"]:
            return "That order does not match this cheese"
        player["order_cards"] = [item for item in player["order_cards"] if item["id"] != order_id]
        player["orders_done"] += 1
        state["order_discard"].append(card)

    bonus_choices = list(action.get("bonus") or [])
    discard = action.get("discard")
    if venue == "fromagerie":
        bonus = SHELF[space["shelf"]]["bonus"]
        kind = bonus["kind"]
        if kind == "two_resources":
            if len(bonus_choices) != 2 or bonus_choices[0] == bonus_choices[1]:
                return "Choose two different resources for this shelf"
            for choice in bonus_choices:
                _gain(state, player_id, choice, 1, rng)
        elif kind == "one_resource":
            if len(bonus_choices) != 1:
                return "Choose one resource for this shelf"
            _gain(state, player_id, bonus_choices[0], 1, rng)
        elif kind == "discard_resource":
            if discard is not None:
                if discard == "order":
                    if not player["order_cards"]:
                        return "You have no order card to discard"
                    player["order_cards"].pop()
                else:
                    if player["resources"].get(discard, 0) < 1:
                        return "You have no such resource to discard"
                    player["resources"][discard] -= 1
                if len(bonus_choices) != 1:
                    return "Choose one resource for this shelf"
                _gain(state, player_id, bonus_choices[0], 1, rng)
            elif bonus_choices:
                return "This shelf needs a discarded resource first"

    ability = PLAYER_BOARDS[player["board"]]["abilities"][2]
    if player["unlocked"][2] and ability["venue"] == venue:
        _gain(state, player_id, ability["resource"], 1, rng)

    if player["cheese_left"] <= 0 and not state["end_triggered"]:
        state["end_triggered"] = True
        state["end_trigger_player"] = player_id
    return None


def _apply_gather(state: Dict, player_id: str, action: Dict, rng: random.Random) -> Optional[str]:
    player = state["players"][player_id]
    slot = action.get("slot")
    worker = action.get("worker")
    if player["gathered"]:
        return "You already gathered resources this turn"
    if worker not in TYPES or not _worker_available(state, player, worker):
        return "That worker is not available"
    quadrant = _quadrant(state, player_id)
    if slot not in (1, 2, 3) or not _slot_free(state, quadrant, slot):
        return "That resource space is not free"
    kind = state["resources"][quadrant]
    state["resource_slots"][str(quadrant)][str(slot)] = {
        "pid": player_id, "worker": worker, "free_round": state["round"] + slot,
    }
    player["workers"][worker] = state["round"] + slot
    player["gathered"] = True
    gained = _gain(state, player_id, kind, slot, rng)
    entry = {"kind": "gather", "resource": kind, "amount": gained, "slot": slot, "worker": worker}
    player["round_log"].append(entry)
    _log(state, {"player_id": player_id, **entry})
    return None


def _apply_make_cheese(state: Dict, player_id: str, action: Dict, rng: random.Random) -> Optional[str]:
    player = state["players"][player_id]
    space_id = action.get("space")
    if player["made_cheese"]:
        return "You already made cheese this turn"
    if player["cheese_left"] <= 0:
        return "You have no cheese tokens left"
    if not isinstance(space_id, str) or not _space_open(state, player_id, space_id):
        return "Choose an open space in your current venue"
    space = SPACE[space_id]
    if not _worker_available(state, player, space["type"]):
        return "That worker is not available"
    if space["fruit"] and player["resources"]["fruit"] < 1:
        return "This cheese needs a fruit"
    trial = copy.deepcopy(state)
    trial_player = trial["players"][player_id]
    trial_player["made_cheese"] = True
    trial_player["workers"][space["type"]] = trial["round"] + space["age"]
    _place_token(trial, player_id, space_id, "worker")
    error = _after_cheese(trial, player_id, space_id, action, rng)
    if error:
        return error
    entry = {
        "kind": "cheese", "space": space_id, "venue": SPACE_VENUE[space_id],
        "type": space["type"], "age": space["age"], "fruit": space["fruit"],
        "via": "worker", "order": action.get("order"),
    }
    trial_player["round_log"].append(entry)
    _log(trial, {"player_id": player_id, **entry})
    state.clear()
    state.update(trial)
    return None


def _apply_milk(state: Dict, player_id: str, action: Dict, rng: random.Random) -> Optional[str]:
    player = state["players"][player_id]
    index = action.get("parlour")
    space_id = action.get("space")
    if index not in (0, 1, 2, 3) or player["parlours_used"][index]:
        return "That milking parlour is not available"
    if player["cheese_left"] <= 0:
        return "You have no cheese tokens left"
    parlour = PLAYER_BOARDS[player["board"]]["parlours"][index]
    if player["resources"]["livestock"] < parlour["livestock"]:
        return "You do not have enough livestock"
    if not isinstance(space_id, str) or space_id not in _parlour_spaces(state, player_id, index):
        return "Choose a matching space in your current venue"
    space = SPACE[space_id]
    trial = copy.deepcopy(state)
    trial_player = trial["players"][player_id]
    trial_player["resources"]["livestock"] -= parlour["livestock"]
    trial_player["livestock_used"] += parlour["livestock"]
    trial_player["parlours_used"][index] = True
    _place_token(trial, player_id, space_id, "milk")
    error = _after_cheese(trial, player_id, space_id, action, rng)
    if error:
        return error
    entry = {
        "kind": "milk", "parlour": index, "space": space_id, "venue": SPACE_VENUE[space_id],
        "type": space["type"], "age": space["age"], "fruit": space["fruit"],
        "via": "milk", "order": action.get("order"),
    }
    trial_player["round_log"].append(entry)
    _log(trial, {"player_id": player_id, **entry})
    state.clear()
    state.update(trial)
    return None


def _apply_unlock(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    index = action.get("ability")
    if index not in (0, 1, 2, 3) or player["unlocked"][index]:
        return "That structure is already unlocked"
    ability = PLAYER_BOARDS[player["board"]]["abilities"][index]
    if player["resources"]["structure"] < ability["cost"]:
        return "You do not have enough structures"
    player["resources"]["structure"] -= ability["cost"]
    player["structures_used"] += ability["cost"]
    player["unlocked"][index] = True
    entry = {"kind": "unlock", "ability": index, "ability_id": ability["id"], "cost": ability["cost"]}
    player["round_log"].append(entry)
    _log(state, {"player_id": player_id, **entry})
    return None


def _apply_barn(state: Dict, player_id: str, action: Dict, rng: random.Random) -> Optional[str]:
    player = state["players"][player_id]
    worker = action.get("worker")
    if not player["unlocked"][0]:
        return "That structure is not unlocked"
    if worker not in TYPES or not _worker_available(state, player, worker):
        return "That worker is not available"
    ability = PLAYER_BOARDS[player["board"]]["abilities"][0]
    player["workers"][worker] = state["round"] + 1
    gained = _gain(state, player_id, ability["resource"], 1, rng)
    entry = {"kind": "barn", "resource": ability["resource"], "amount": gained, "worker": worker}
    player["round_log"].append(entry)
    _log(state, {"player_id": player_id, **entry})
    return None


def _resolve_round(state: Dict) -> None:
    state["summary"] = {
        "round": state["round"],
        "rotation": state["rotation"],
        "end_triggered": state["end_triggered"],
        "players": {
            pid: copy.deepcopy(player["round_log"]) for pid, player in state["players"].items()
        },
    }
    state["ready"] = []
    if state["end_triggered"]:
        report = _final_report(state)
        state["final_report"] = report
        state["winners"] = report["winners"]
        state["phase"] = "final_review"
        _log(state, {"kind": "game_end", "winners": report["winners"]})
    else:
        state["phase"] = "round_end"


def _start_round(state: Dict) -> None:
    state["round"] += 1
    state["rotation"] += 1
    retrieved: Dict[str, List[str]] = {pid: [] for pid in state["players"]}
    for quadrant, slots in state["resource_slots"].items():
        for slot, entry in list(slots.items()):
            if entry and entry["free_round"] <= state["round"]:
                retrieved[entry["pid"]].append(entry["worker"])
                del slots[slot]
    for pid, player in state["players"].items():
        player["gathered"] = False
        player["made_cheese"] = False
        player["bonus_used"] = False
        player["done"] = False
        player["round_log"] = [{"kind": "retrieve", "workers": sorted(retrieved[pid])}] if retrieved[pid] else []
    state["phase"] = "action"
    state["ready"] = []


def _apply(state: Dict, player_id: str, action: Dict, rng: random.Random) -> Optional[str]:
    kind = action["type"]
    if kind == "gather":
        return _apply_gather(state, player_id, action, rng)
    if kind == "make_cheese":
        return _apply_make_cheese(state, player_id, action, rng)
    if kind == "milk":
        return _apply_milk(state, player_id, action, rng)
    if kind == "unlock":
        return _apply_unlock(state, player_id, action)
    if kind == "barn":
        return _apply_barn(state, player_id, action, rng)
    if kind == "end_turn":
        state["players"][player_id]["done"] = True
        if all(player["done"] for player in state["players"].values()):
            _resolve_round(state)
        return None
    if kind == "resume_turn":
        state["players"][player_id]["done"] = False
        return None
    if kind == "next_round":
        state["ready"].append(player_id)
        if len(state["ready"]) >= len(state["players"]):
            _start_round(state)
        return None
    if kind == "confirm_end":
        state["ready"].append(player_id)
        if len(state["ready"]) >= len(state["players"]):
            state["phase"] = "game_over"
            state["game_over"] = True
        return None
    return "Unknown action"


# ------------------------------------------------- evaluation for bot/hint ---

def _resource_need(state: Dict, player_id: str) -> Dict[str, float]:
    player = state["players"][player_id]
    board = PLAYER_BOARDS[player["board"]]
    need = {"structure": 0.4, "livestock": 0.4, "fruit": 0.4, "orders": 0.5}
    locked = [ability["cost"] for index, ability in enumerate(board["abilities"])
              if not player["unlocked"][index]]
    if locked:
        cheapest = min(locked)
        need["structure"] += 1.3 if player["resources"]["structure"] < cheapest else 0.5
    unused_parlours = [board["parlours"][index]["livestock"]
                       for index, used in enumerate(player["parlours_used"]) if not used]
    if unused_parlours:
        cheapest = min(unused_parlours)
        need["livestock"] += 1.2 if player["resources"]["livestock"] < cheapest else 0.4
    fruit_spaces = sum(
        1 for venue in VENUES for space in VENUE_SPACES[venue]
        if space["fruit"] and space["id"] not in state["cheese"][venue]
        and space["id"] not in _blocked_ids(state, venue)
    )
    if fruit_spaces:
        need["fruit"] += 0.6
    return need


def _value(state: Dict, player_id: str) -> float:
    player = state["players"][player_id]
    value = float(_score_breakdown(state, player_id)["total"])
    need = _resource_need(state, player_id)
    for kind in ("structure", "livestock", "fruit"):
        value += need[kind] * player["resources"][kind]
    value += 0.45 * len(player["order_cards"])
    value += 0.35 * player["cheese_made"]
    busy = sum(1 for worker in TYPES if not _worker_available(state, player, worker))
    value -= 0.2 * busy
    return value


def _choose_bonus(state: Dict, player_id: str, space_id: str) -> Tuple[List[str], Optional[str], bool]:
    """Pick shelf-bonus resources and an optional discard for the bot/hint.

    Returns (bonus, discard, required) where required tells whether the shelf
    needs a choice at all.
    """
    if SPACE_VENUE[space_id] != "fromagerie":
        return [], None, False
    kind = SHELF[SPACE[space_id]["shelf"]]["bonus"]["kind"]
    if kind == "points":
        return [], None, False
    player = state["players"][player_id]
    need = _resource_need(state, player_id)
    ranking = sorted(RESOURCES, key=lambda item: (-need[item], RESOURCES.index(item)))
    if kind == "two_resources":
        return ranking[:2], None, True
    if kind == "one_resource":
        return ranking[:1], None, True
    # discard_resource: trade the least needed resource we hold, if any.
    holdings = [(need[res], res) for res in ("structure", "livestock", "fruit")
                if player["resources"][res] > 0]
    if player["order_cards"]:
        holdings.append((0.45, "order"))
    if not holdings:
        return [], None, False
    holdings.sort()
    discard = holdings[0][1]
    wanted = next(res for res in ranking if res != discard or discard == "order")
    return [wanted], discard, True


def _best_order(player: Dict, space_id: str) -> Optional[str]:
    matches = _matching_orders(player, space_id)
    return matches[0] if matches else None


def _cheese_action(state: Dict, player_id: str, space_id: str, via: str,
                   parlour: Optional[int] = None) -> Dict:
    player = state["players"][player_id]
    bonus, discard, _required = _choose_bonus(state, player_id, space_id)
    action: Dict[str, Any] = {"type": "milk" if via == "milk" else "make_cheese", "space": space_id}
    if parlour is not None:
        action["parlour"] = parlour
    order = _best_order(player, space_id)
    if order:
        action["order"] = order
    if bonus:
        action["bonus"] = bonus
    if discard:
        action["discard"] = discard
    return action


def _candidates(state: Dict, player_id: str) -> List[Dict]:
    player = state["players"][player_id]
    if player["done"]:
        return []
    workers = _available_workers(state, player)
    actions: List[Dict] = []
    quadrant = _quadrant(state, player_id)
    if not player["gathered"] and workers:
        for slot in _free_slots(state, quadrant):
            for worker in workers:
                actions.append({"type": "gather", "slot": slot, "worker": worker})
    for space_id in _cheese_spaces(state, player_id):
        actions.append(_cheese_action(state, player_id, space_id, "worker"))
    for key, spaces in _milk_spaces(state, player_id).items():
        for space_id in spaces:
            actions.append(_cheese_action(state, player_id, space_id, "milk", int(key)))
    for index in _unlockable(state, player_id):
        actions.append({"type": "unlock", "ability": index})
    if player["unlocked"][0] and workers:
        for worker in workers:
            actions.append({"type": "barn", "worker": worker})
    return actions


def _gain_of(state: Dict, player_id: str, action: Dict) -> Optional[float]:
    trial = copy.deepcopy(state)
    error = _apply(trial, player_id, action, random.Random(0))
    if error:
        return None
    return _value(trial, player_id) - _value(state, player_id)


def _ranked(state: Dict, player_id: str) -> List[Tuple[float, Dict]]:
    ranked = []
    for action in _candidates(state, player_id):
        gain = _gain_of(state, player_id, action)
        if gain is not None and gain > 0.05:
            ranked.append((gain, action))
    ranked.sort(key=lambda item: (-item[0], str(item[1])))
    return ranked


def _hint(state: Dict, player_id: str) -> Dict:
    phase = state["phase"]
    player = state["players"].get(player_id)
    if player is None:
        return {"phase": phase, "items": []}
    if phase == "round_end":
        return {"phase": phase, "items": [{"code": "next_round", "gain": 0}]}
    if phase == "final_review":
        return {"phase": phase, "items": [{"code": "confirm_end", "gain": 0}]}
    if phase == "game_over":
        return {"phase": phase, "items": []}
    if player["done"]:
        return {"phase": phase, "items": [{"code": "resume_turn", "gain": 0}]}
    items: List[Dict] = []
    seen = set()
    for gain, action in _ranked(state, player_id)[:12]:
        kind = action["type"]
        if kind in ("make_cheese", "milk"):
            key = (kind, action["space"])
            params = {
                "space": action["space"], "venue": SPACE_VENUE[action["space"]],
                "type": SPACE[action["space"]]["type"], "age": SPACE[action["space"]]["age"],
                "fruit": SPACE[action["space"]]["fruit"],
                "order": bool(action.get("order")),
                "bonus": bool(action.get("bonus")),
            }
            if kind == "milk":
                key = (kind, action["parlour"])
                params["parlour"] = action["parlour"]
        elif kind == "gather":
            key = (kind, action["slot"])
            params = {"slot": action["slot"], "resource": _current_resource(state, player_id)}
        elif kind == "unlock":
            key = (kind, action["ability"])
            ability = PLAYER_BOARDS[player["board"]]["abilities"][action["ability"]]
            params = {"ability": action["ability"], "ability_id": ability["id"], "cost": ability["cost"]}
        else:
            key = (kind, "barn")
            params = {"resource": PLAYER_BOARDS[player["board"]]["abilities"][0]["resource"]}
        if key in seen:
            continue
        seen.add(key)
        items.append({"code": kind, "params": params, "gain": round(gain, 2)})
        if len(items) >= 4:
            break
    if not items:
        items.append({"code": "end_turn", "gain": 0})
    return {"phase": phase, "items": items}


# ------------------------------------------------------------------- game ---

class FromageGame:
    game_id = "fromage"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 4
    supported_player_counts = (2, 3, 4)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Fromage received an invalid configuration")
        seed = config.get("seed")
        rng = random.Random(seed) if isinstance(seed, int) and not isinstance(seed, bool) else random.Random()
        meta = [dict(player) for player in players]
        player_ids = [player["player_id"] for player in meta]
        if len(set(player_ids)) != len(player_ids):
            raise ValueError("Players must be distinct")
        if not 2 <= len(player_ids) <= 4:
            raise ValueError("Fromage supports 2 to 4 players")
        meta.sort(key=lambda item: item.get("seat", 0))
        order = [player["player_id"] for player in meta]
        slots = SEAT_SLOTS[len(order)]
        seat_of = {pid: slots[index] for index, pid in enumerate(order)}
        venues = list(VENUES)
        rng.shuffle(venues)
        resources = list(RESOURCES)
        rng.shuffle(resources)
        boards = list(BOARD_IDS)
        rng.shuffle(boards)
        faces = list(DATA["customers"]["token_faces"])
        rng.shuffle(faces)
        regions = [region["id"] for region in DATA["villes"]["regions"]]
        customers = [{"region": region, "face": faces[index]} for index, region in enumerate(regions)]
        state: Dict[str, Any] = {
            "game_id": "fromage",
            "config": {"seed": seed},
            "seed": seed,
            "rng_counter": 0,
            "player_meta": meta,
            "order": order,
            "seat_of": seat_of,
            "player_count": len(order),
            "venues": venues,
            "resources": resources,
            "rotation": 0,
            "round": 1,
            "phase": "action",
            "step": 0,
            "cheese": {venue: {} for venue in VENUES},
            "resource_slots": {str(quadrant): {} for quadrant in range(4)},
            "customers": customers,
            "order_deck": _build_order_deck(rng),
            "order_discard": [],
            "players": {pid: _new_player(boards[index]) for index, pid in enumerate(order)},
            "end_triggered": False,
            "end_trigger_player": None,
            "summary": None,
            "final_report": None,
            "ready": [],
            "winners": [],
            "log": [],
            "game_over": False,
        }
        for pid in order:
            seat = seat_of[pid]
            left_resource = resources[(seat + 1) % 4]
            opposite_resource = resources[(seat + 2) % 4]
            _gain(state, pid, left_resource, 2, rng)
            _gain(state, pid, opposite_resource, 1, rng)
            state["players"][pid]["bonus_used"] = False
            state["players"][pid]["round_log"] = []
        state["rng_counter"] = 0
        state["log"] = []
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        player = state["players"].get(player_id)
        if player is None:
            return []
        phase = state["phase"]
        if phase == "action":
            if player["done"]:
                return ["resume_turn"]
            actions: List[str] = []
            if not player["gathered"] and _available_workers(state, player) and _free_slots(state, _quadrant(state, player_id)):
                actions.append("gather")
            if _cheese_spaces(state, player_id):
                actions.append("make_cheese")
            if _milk_spaces(state, player_id):
                actions.append("milk")
            if _unlockable(state, player_id):
                actions.append("unlock")
            if player["unlocked"][0] and _available_workers(state, player):
                actions.append("barn")
            actions.append("end_turn")
            return actions
        if phase == "round_end":
            return [] if player_id in state["ready"] else ["next_round"]
        if phase == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng=None):
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if player_id not in state["players"]:
            return [], "You are not in this game"
        kind = action["type"]
        if kind not in FromageGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        if set(action) - ACTION_FIELDS[kind]:
            return [], "Invalid action fields"
        candidate = copy.deepcopy(state)
        error = _apply(candidate, player_id, action, rng or _rng_for(candidate))
        if error:
            return [], error
        candidate["step"] += 1
        state.clear()
        state.update(candidate)
        return [], None

    @staticmethod
    def _options(state: Dict, player_id: str) -> Dict:
        player = state["players"][player_id]
        quadrant = _quadrant(state, player_id)
        cheese_spaces = _cheese_spaces(state, player_id)
        return {
            "quadrant": quadrant,
            "venue": _current_venue(state, player_id),
            "resource": _current_resource(state, player_id),
            "available_workers": _available_workers(state, player),
            "free_slots": _free_slots(state, quadrant) if not player["gathered"] else [],
            "cheese_spaces": cheese_spaces,
            "milk_spaces": _milk_spaces(state, player_id),
            "unlockable": _unlockable(state, player_id),
            "barn_ready": bool(player["unlocked"][0] and _available_workers(state, player)),
            "matching_orders": {sid: _matching_orders(player, sid) for sid in cheese_spaces},
        }

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        view: Dict[str, Any] = {
            "game_id": state["game_id"],
            "phase": state["phase"],
            "round": state["round"],
            "step": state["step"],
            "rotation": state["rotation"],
            "player_count": state["player_count"],
            "venues": list(state["venues"]),
            "resources": list(state["resources"]),
            "seat_of": dict(state["seat_of"]),
            "cheese": copy.deepcopy(state["cheese"]),
            "resource_slots": copy.deepcopy(state["resource_slots"]),
            "customers": copy.deepcopy(state["customers"]),
            "order_deck_count": len(state["order_deck"]),
            "order_discard_count": len(state["order_discard"]),
            "end_triggered": state["end_triggered"],
            "end_trigger_player": state.get("end_trigger_player"),
            "summary": copy.deepcopy(state["summary"]),
            "final_report": copy.deepcopy(state["final_report"]),
            "ready": list(state["ready"]),
            "winners": list(state["winners"]),
            "game_over": state["game_over"],
            "log": copy.deepcopy(state["log"]),
            "legal_actions": FromageGame.get_legal_actions(state, viewer_id),
            "you": viewer_id,
            "scores": {},
            "players": [],
            "static": {
                "venues": VENUES,
                "venue_names": DATA["venue_names"],
                "resources": RESOURCES,
                "resource_names": DATA["resource_names"],
                "types": TYPES,
                "type_names": DATA["type_names"],
                "age_names": DATA["age_names"],
                "festival": DATA["festival"],
                "fromagerie": DATA["fromagerie"],
                "bistro": DATA["bistro"],
                "villes": DATA["villes"],
                "rubrics": RUBRICS,
                "customers": DATA["customers"],
                "blocked": {venue: sorted(spaces) for venue, spaces in BLOCKED[state["player_count"]].items()},
                "player_boards": PLAYER_BOARDS,
            },
        }
        for meta in state["player_meta"]:
            pid = meta["player_id"]
            player = state["players"][pid]
            row = {
                **copy.deepcopy(meta),
                "board": player["board"],
                "cheese_left": player["cheese_left"],
                "cheese_made": player["cheese_made"],
                "workers": {worker: {"free_round": player["workers"][worker],
                                     "available": _worker_available(state, player, worker)}
                            for worker in TYPES},
                "resources": dict(player["resources"]),
                "order_cards": copy.deepcopy(player["order_cards"]),
                "orders_done": player["orders_done"],
                "unlocked": list(player["unlocked"]),
                "structures_used": player["structures_used"],
                "livestock_used": player["livestock_used"],
                "fruit_used_cheese": player["fruit_used_cheese"],
                "fruit_used_jam": player["fruit_used_jam"],
                "parlours_used": list(player["parlours_used"]),
                "bonus_used": player["bonus_used"],
                "gathered": player["gathered"],
                "made_cheese": player["made_cheese"],
                "done": player["done"],
                "ready": pid in state["ready"],
                "quadrant": _quadrant(state, pid),
                "venue": _current_venue(state, pid),
                "resource": _current_resource(state, pid),
                "round_log": copy.deepcopy(player["round_log"]),
            }
            if pid == viewer_id:
                row["options"] = FromageGame._options(state, pid)
            view["players"].append(row)
            view["scores"][pid] = _score_breakdown(state, pid)
        if viewer_id in state["players"]:
            view["hint"] = _hint(state, viewer_id)
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = FromageGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        player = state["players"][bot_id]
        if "next_round" in legal:
            return {"type": "next_round"}
        if "confirm_end" in legal:
            return {"type": "confirm_end"}
        if player["done"]:
            return None
        ranked = _ranked(state, bot_id)
        if ranked:
            return ranked[0][1]
        return {"type": "end_turn"}

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)


game_id = FromageGame.game_id
min_players = FromageGame.min_players
max_players = FromageGame.max_players
supported_player_counts = FromageGame.supported_player_counts
