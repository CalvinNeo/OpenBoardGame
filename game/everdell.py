"""Everdell (仙境幽谷) — base game rules implementation.

Rule source: Starling Games official Rules of Play (2nd printing). Card, location
and event data live in game/assets/everdell/data.json; this module implements the
turn structure, the card-effect queue, pending choices, scoring and a heuristic
bot. Interpretive defaults are documented in designs/task251.md.
"""
from __future__ import annotations

import copy
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks


DATA = json.loads((Path(__file__).parent / "assets/everdell/data.json").read_text(encoding="utf-8"))
RESOURCES: Tuple[str, ...] = tuple(DATA["resources"])
SEASONS: Tuple[str, ...] = tuple(DATA["seasons"])
SEASON_WORKERS: Dict[str, int] = dict(DATA["season_workers"])
SEASON_BONUS: Dict[str, Dict[str, str]] = dict(DATA["season_bonus"])
HAND_LIMIT = int(DATA["hand_limit"])
CITY_LIMIT = int(DATA["city_limit"])
MEADOW_SIZE = int(DATA["meadow_size"])
START_HANDS: List[int] = list(DATA["start_hands"])
FOREST_BY_PLAYERS: Dict[int, int] = {int(k): v for k, v in DATA["forest_by_players"].items()}
CARDS: Dict[str, Dict] = {card["id"]: card for card in DATA["cards"]}
LOCATIONS: Dict[str, Dict] = {loc["id"]: loc for loc in DATA["locations"]}
EVENTS: Dict[str, Dict] = {event["id"]: event for event in DATA["events"]}
BASIC_LOCATION_IDS: List[str] = [loc["id"] for loc in DATA["locations"] if loc["group"] == "basic"]
FOREST_IDS: List[str] = [loc["id"] for loc in DATA["locations"] if loc["group"] == "forest"]
JOURNEY_VP: Dict[str, int] = {"loc_journey5": 5, "loc_journey4": 4, "loc_journey3": 3, "loc_journey2": 2}
BASIC_EVENT_IDS: List[str] = [e["id"] for e in DATA["events"] if e["kind"] == "basic"]
SPECIAL_EVENT_IDS: List[str] = [e["id"] for e in DATA["events"] if e["kind"] == "special"]
PAIR = {"husband": "wife", "wife": "husband"}
UNLOCK = {"cemetery": "undertaker", "monastery": "monk"}
FREE_VIA: Dict[str, List[str]] = {
    card["id"]: [card["assoc"]]
    for card in DATA["cards"]
    if card["kind"] == "critter" and card["assoc"] in CARDS
}
DISCOUNT_AMOUNT = {"crane": 3, "dungeon": 3, "inn": 3, "forest": 1}
LOG_LIMIT = 120

RES_MAP_SCHEMA = {
    "type": "object",
    "properties": {res: {"type": "integer", "minimum": 0} for res in RESOURCES},
    "additionalProperties": False,
}
TARGET_SCHEMA = {
    "type": "object",
    "properties": {
        "kind": {"enum": ["location", "event", "destination"]},
        "id": {"type": "string", "maxLength": 40},
        "owner": {"type": ["string", "null"]},
    },
    "required": ["kind", "id"],
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["place_worker", "play_card", "prepare", "finish", "choose", "confirm_end"]},
        "step": {"type": "integer", "minimum": 0},
        "target": TARGET_SCHEMA,
        "source": {"enum": ["hand", "meadow", "revealed"]},
        "card": {"type": "string", "maxLength": 40},
        "payment": {
            "type": "object",
            "properties": {
                "resources": RES_MAP_SCHEMA,
                "discount": {"type": ["object", "null"]},
            },
            "required": ["resources"],
            "additionalProperties": False,
        },
        "choice": {
            "enum": ["resources", "cards", "option", "play", "player", "location", "production", "worker", "target", "skip"],
        },
        "resources": RES_MAP_SCHEMA,
        "cards": {"type": "array", "items": {"type": "string", "maxLength": 40}, "maxItems": 40},
        "uids": {"type": "array", "items": {"type": "integer", "minimum": 0}, "maxItems": 40},
        "option": {"type": "string", "maxLength": 40},
        "player": {"type": "string", "maxLength": 80},
        "location": {"type": "string", "maxLength": 40},
        "owner": {"type": "string", "maxLength": 80},
        "worker": {"type": "integer", "minimum": 0},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"seed": {"type": ["integer", "null"]}},
    "additionalProperties": False,
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)


def _title(zh: str, en: str) -> Dict[str, str]:
    return {"zh": zh, "en": en}


def _res() -> Dict[str, int]:
    return {res: 0 for res in RESOURCES}


def _log(state: Dict, pid: Optional[str], zh: str, en: str) -> None:
    state["log"].append({"turn": state["turn"], "player": pid, "zh": zh, "en": en})
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


def _name(state: Dict, pid: Optional[str]) -> str:
    for meta in state["player_meta"]:
        if meta["player_id"] == pid:
            return meta.get("name", pid or "")
    return pid or ""


# ---------------------------------------------------------------------------
# Deck, meadow and hands
# ---------------------------------------------------------------------------

def _draw_one(state: Dict, rng) -> Optional[str]:
    if not state["deck"]:
        if not state["discard"]:
            return None
        state["deck"] = list(state["discard"])
        state["discard"] = []
        rng.shuffle(state["deck"])
    if not state["deck"]:
        return None
    return state["deck"].pop()


def _replenish_meadow(state: Dict, rng) -> None:
    while len(state["meadow"]) < MEADOW_SIZE:
        card_id = _draw_one(state, rng)
        if card_id is None:
            break
        state["meadow"].append(card_id)


def _draw_to_hand(state: Dict, pid: str, count: int, rng) -> int:
    player = state["players"][pid]
    drawn = 0
    while drawn < count and len(player["hand"]) < HAND_LIMIT:
        card_id = _draw_one(state, rng)
        if card_id is None:
            break
        player["hand"].append(card_id)
        drawn += 1
    return drawn


# ---------------------------------------------------------------------------
# City
# ---------------------------------------------------------------------------

def _city_card_ids(player: Dict) -> List[str]:
    return [card_id for slot in player["city"] for card_id in slot["cards"]]


def _city_spaces(player: Dict) -> int:
    return sum(1 for slot in player["city"] if not slot["free"])


def _city_slots_with(player: Dict, card_id: str) -> List[Dict]:
    return [slot for slot in player["city"] if card_id in slot["cards"]]


def _slot_by_uid(player: Dict, uid: int) -> Optional[Dict]:
    for slot in player["city"]:
        if slot["uid"] == uid:
            return slot
    return None


def _has_city(player: Dict, card_id: str) -> bool:
    return any(card_id in slot["cards"] for slot in player["city"])


def _city_type_counts(player: Dict) -> Dict[str, int]:
    counts = {ctype: 0 for ctype in ("traveler", "production", "destination", "governance", "prosperity")}
    for card_id in _city_card_ids(player):
        counts[CARDS[card_id]["type"]] += 1
    return counts


def _pairs_in_city(player: Dict) -> int:
    return sum(1 for slot in player["city"] if "husband" in slot["cards"] and "wife" in slot["cards"])


def _can_place_in_city(player: Dict, card_id: str) -> bool:
    card = CARDS[card_id]
    ids = _city_card_ids(player)
    if card["unique"] and card_id in ids:
        return False
    if card_id == "wanderer":
        return True
    if card_id == "ruins":
        return any(
            len(slot["cards"]) == 1 and CARDS[slot["cards"][0]]["kind"] == "construction"
            for slot in player["city"]
        )
    partner = PAIR.get(card_id)
    if partner:
        for slot in player["city"]:
            if slot["cards"] == [partner]:
                return True
    return _city_spaces(player) < CITY_LIMIT


def _can_add_to_city(state: Dict, pid: str, card_id: str) -> bool:
    if card_id == "fool":
        return any(
            other != pid and _can_place_in_city(state["players"][other], "fool")
            for other in state["order"]
        )
    return _can_place_in_city(state["players"][pid], card_id)


def _add_to_city(state: Dict, pid: str, card_id: str) -> Dict:
    player = state["players"][pid]
    partner = PAIR.get(card_id)
    if partner:
        for slot in player["city"]:
            if slot["cards"] == [partner]:
                slot["cards"].append(card_id)
                return slot
    slot = {
        "uid": state["next_uid"],
        "cards": [card_id],
        "occupied": False,
        "tokens": 0,
        "store": _res(),
        "prisoners": [],
        "free": card_id == "wanderer",
    }
    state["next_uid"] += 1
    player["city"].append(slot)
    return slot


def _purge_workers_for_slot(state: Dict, owner: str, uid: int) -> None:
    for other in state["order"]:
        player = state["players"][other]
        player["deployed"] = [
            entry for entry in player["deployed"]
            if not (entry["kind"] == "destination" and entry["owner"] == owner and entry["id"] == str(uid))
        ]


def _remove_from_city(state: Dict, pid: str, uid: int, card_id: Optional[str] = None,
                      discard: bool = True) -> List[str]:
    player = state["players"][pid]
    for index, slot in enumerate(player["city"]):
        if slot["uid"] != uid:
            continue
        if card_id is None or len(slot["cards"]) == 1:
            removed = list(slot["cards"])
            player["city"].pop(index)
            _purge_workers_for_slot(state, pid, uid)
        else:
            if card_id not in slot["cards"]:
                return []
            slot["cards"].remove(card_id)
            removed = [card_id]
        if discard:
            state["discard"].extend(removed)
        return removed
    return []


# ---------------------------------------------------------------------------
# Workers
# ---------------------------------------------------------------------------

def _workers_available(player: Dict) -> int:
    return player["workers_total"] - len(player["deployed"])


def _location_workers(state: Dict, loc_id: str) -> List[str]:
    out: List[str] = []
    for pid in state["order"]:
        for entry in state["players"][pid]["deployed"]:
            if entry["kind"] in ("location", "journey") and entry["id"] == loc_id:
                out.append(pid)
    return out


def _dest_workers(state: Dict, owner: str, uid: int) -> List[Dict]:
    out: List[Dict] = []
    for pid in state["order"]:
        for entry in state["players"][pid]["deployed"]:
            if entry["kind"] == "destination" and entry["owner"] == owner and entry["id"] == str(uid):
                out.append({"pid": pid, "permanent": bool(entry["permanent"]), "uid": entry["uid"]})
    return out


def _destination_spots(player: Dict, card_id: str) -> int:
    base = int(CARDS[card_id].get("spots") or 1)
    unlock = UNLOCK.get(card_id)
    if unlock and base >= 2:
        return 2 if _has_city(player, unlock) else 1
    return base


def _opponents(state: Dict, pid: str) -> List[str]:
    return [
        other for other in state["order"]
        if other != pid and not state["players"][other]["finished"]
    ]


# ---------------------------------------------------------------------------
# Events and visit targets
# ---------------------------------------------------------------------------

def _event_claimable(state: Dict, pid: str, event_id: str) -> bool:
    player = state["players"][pid]
    event = EVENTS[event_id]
    ids = _city_card_ids(player)
    requires = event["requires"]
    if "cards" in requires and not all(card_id in ids for card_id in requires["cards"]):
        return False
    if "types" in requires:
        counts = _city_type_counts(player)
        for ctype, needed in requires["types"].items():
            if counts.get(ctype, 0) < needed:
                return False
    if event_id == "ev_croak":
        if player["resources"]["berry"] < 2 or len(ids) < 2:
            return False
    return True


def _all_targets(state: Dict, pid: str) -> List[Dict]:
    out: List[Dict] = [{"kind": "location", "id": loc_id} for loc_id in state["locations"]]
    out.extend({"kind": "event", "id": event_id} for event_id in state["events"])
    for owner in state["order"]:
        for slot in state["players"][owner]["city"]:
            if len(slot["cards"]) != 1:
                continue
            card_id = slot["cards"][0]
            if CARDS[card_id]["type"] == "destination" or card_id == "storehouse":
                out.append({"kind": "destination", "id": str(slot["uid"]), "owner": owner})
    return out


def _visit_error(state: Dict, pid: str, target: Dict, ignore_workers: bool = False) -> Optional[str]:
    player = state["players"][pid]
    if not ignore_workers and _workers_available(player) <= 0:
        return "no_workers"
    kind = target.get("kind")
    target_id = target.get("id")
    if kind == "location":
        if target_id not in state["locations"]:
            return "not_in_game"
        loc = LOCATIONS[target_id]
        workers = _location_workers(state, target_id)
        group = loc["group"]
        if group == "journey":
            if player["season"] != "autumn":
                return "autumn_only"
            if not loc["shared"] and workers:
                return "occupied"
            if len(player["hand"]) < JOURNEY_VP[target_id]:
                return "not_enough_cards"
            return None
        if group == "haven" or loc["shared"]:
            # Shared locations accept any number of workers, even from the same player.
            return None
        if group == "forest":
            cap = 2 if len(state["order"]) >= 4 else 1
            if len(workers) >= cap:
                return "occupied"
            if pid in workers:
                return "already_visited"
            return None
        if workers:
            return "occupied"
        return None
    if kind == "event":
        slot = state["events"].get(target_id)
        if slot is None:
            return "not_in_game"
        if slot["owner"] is not None:
            return "already_achieved"
        if not _event_claimable(state, pid, target_id):
            return "requirements_not_met"
        return None
    if kind == "destination":
        owner = target.get("owner") or pid
        owner_player = state["players"].get(owner)
        if owner_player is None or target_id is None or not str(target_id).isdigit():
            return "not_found"
        slot = _slot_by_uid(owner_player, int(target_id))
        if slot is None or len(slot["cards"]) != 1:
            return "not_found"
        card_id = slot["cards"][0]
        card = CARDS[card_id]
        if card["type"] != "destination" and card_id != "storehouse":
            return "not_a_destination"
        if owner != pid and not card["open"]:
            return "not_open"
        if len(_dest_workers(state, owner, slot["uid"])) >= _destination_spots(owner_player, card_id):
            return "occupied"
        if card_id == "post_office" and len(player["hand"]) < 2:
            return "not_enough_cards"
        if card_id == "university" and len(owner_player["city"]) <= 1:
            return "city_empty"
        if card_id == "cemetery" and not state["deck"] and not state["discard"]:
            return "no_cards"
        if card_id == "monastery" and sum(player["resources"].values()) < 2:
            return "not_enough_resources"
        if card_id == "storehouse" and sum(slot["store"].values()) <= 0:
            return "store_empty"
        return None
    return "bad_target"


# ---------------------------------------------------------------------------
# Payment
# ---------------------------------------------------------------------------

def _payment_spec(card: Dict, discount: Optional[Dict]) -> Tuple[str, Dict[str, int], int]:
    cost = {res: int(card["cost"].get(res, 0)) for res in RESOURCES}
    total = sum(cost.values())
    kind = (discount or {}).get("kind")
    if kind in ("chain", "free"):
        return "free", {res: 0 for res in RESOURCES}, 0
    if kind is None:
        return "exact", cost, total
    if kind == "judge":
        return "judge", cost, total
    if kind == "innkeeper":
        caps = dict(cost)
        caps["berry"] = max(0, caps["berry"] - 3)
        return "exact", caps, sum(caps.values())
    amount = DISCOUNT_AMOUNT.get(kind, 0)
    return "discount", cost, max(0, total - amount)


def _can_pay(state: Dict, pid: str, card: Dict, discount: Optional[Dict]) -> bool:
    player = state["players"][pid]
    mode, caps, required = _payment_spec(card, discount)
    if mode == "free":
        return True
    if mode in ("exact", "discount"):
        if mode == "exact":
            return all(player["resources"][res] >= caps[res] for res in RESOURCES)
        return sum(min(player["resources"][res], caps[res]) for res in RESOURCES) >= required
    if all(player["resources"][res] >= caps[res] for res in RESOURCES):
        return True
    for spent in RESOURCES:
        if caps[spent] < 1:
            continue
        for gained in RESOURCES:
            if spent == gained:
                continue
            need = dict(caps)
            need[spent] -= 1
            need[gained] += 1
            if all(player["resources"][res] >= need[res] for res in RESOURCES):
                return True
    return False


def _auto_payment(state: Dict, pid: str, card: Dict, discount: Optional[Dict]) -> Optional[Dict[str, int]]:
    player = state["players"][pid]
    mode, caps, required = _payment_spec(card, discount)
    if mode == "free":
        return _res()
    if mode in ("exact", "judge"):
        if all(player["resources"][res] >= caps[res] for res in RESOURCES):
            return dict(caps)
        if mode == "exact":
            return None
        order = sorted(
            (res for res in RESOURCES if caps[res] > 0),
            key=lambda res: ("pebble", "resin", "berry", "twig").index(res),
            reverse=True,
        )
        for spent in order:
            for gained in sorted(RESOURCES, key=lambda res: player["resources"][res] - caps[res], reverse=True):
                if spent == gained:
                    continue
                need = dict(caps)
                need[spent] -= 1
                need[gained] += 1
                if all(player["resources"][res] >= need[res] for res in RESOURCES):
                    return need
        return None
    paid = {res: min(caps[res], player["resources"][res]) for res in RESOURCES}
    while sum(paid.values()) > required:
        candidates = [res for res in RESOURCES if paid[res] > 0]
        if not candidates:
            return None
        worst = max(candidates, key=lambda res: (player["resources"][res] - paid[res], paid[res]))
        paid[worst] -= 1
    return paid


def _validate_payment(state: Dict, pid: str, card: Dict, discount: Optional[Dict],
                      paid: Dict[str, int]) -> Optional[str]:
    player = state["players"][pid]
    for res in RESOURCES:
        amount = int(paid.get(res, 0))
        if amount < 0 or amount > player["resources"][res]:
            return "not_enough_resources"
    mode, caps, required = _payment_spec(card, discount)
    total = sum(int(paid.get(res, 0)) for res in RESOURCES)
    if mode == "free":
        return None if total == 0 else "no_payment_needed"
    if total != required:
        return "wrong_payment_total"
    if mode == "exact":
        return None if all(int(paid.get(res, 0)) == caps[res] for res in RESOURCES) else "payment_mismatch"
    if mode == "discount":
        return None if all(int(paid.get(res, 0)) <= caps[res] for res in RESOURCES) else "payment_mismatch"
    diffs = [res for res in RESOURCES if int(paid.get(res, 0)) != caps[res]]
    if not diffs:
        return None
    if len(diffs) != 2:
        return "judge_must_replace_one"
    first, second = diffs
    if {int(paid.get(first, 0)) - caps[first], int(paid.get(second, 0)) - caps[second]} == {1, -1}:
        return None
    return "judge_must_replace_one"


def _payment_options(state: Dict, pid: str, card_id: str, source: str) -> List[Optional[Dict]]:
    """Discounts available for a normal Play a Card action (None = pay in full)."""
    player = state["players"][pid]
    card = CARDS[card_id]
    options: List[Optional[Dict]] = [None]
    if card["kind"] == "critter":
        for construction_id in FREE_VIA.get(card_id, []):
            for slot in _city_slots_with(player, construction_id):
                if len(slot["cards"]) == 1 and not slot["occupied"]:
                    options.append({"kind": "chain", "uid": slot["uid"], "via": construction_id})
        for slot in _city_slots_with(player, "ever_tree"):
            if len(slot["cards"]) == 1 and not slot["occupied"]:
                options.append({"kind": "chain", "uid": slot["uid"], "via": "ever_tree"})
        for slot in _city_slots_with(player, "innkeeper"):
            if len(slot["cards"]) == 1:
                options.append({"kind": "innkeeper", "uid": slot["uid"]})
    else:
        for slot in _city_slots_with(player, "crane"):
            if len(slot["cards"]) == 1:
                options.append({"kind": "crane", "uid": slot["uid"]})
    for slot in _city_slots_with(player, "judge"):
        if len(slot["cards"]) == 1:
            options.append({"kind": "judge", "uid": slot["uid"]})
    for slot in _city_slots_with(player, "dungeon"):
        if len(slot["cards"]) != 1:
            continue
        cap = 2 if _has_city(player, "ranger") else 1
        if len(slot["prisoners"]) >= cap:
            continue
        for critter_slot in player["city"]:
            if critter_slot["uid"] == slot["uid"] or len(critter_slot["cards"]) != 1:
                continue
            if CARDS[critter_slot["cards"][0]]["kind"] == "critter":
                options.append({"kind": "dungeon", "uid": slot["uid"], "critter_uid": critter_slot["uid"]})
    return options


def _discount_matches(option: Optional[Dict], discount: Optional[Dict]) -> bool:
    if option is None or discount is None:
        return option is None and discount is None
    if option.get("kind") != discount.get("kind"):
        return False
    for key in ("uid", "critter_uid", "via"):
        if key in option and option.get(key) != discount.get(key):
            return False
    return True


def _apply_payment(state: Dict, pid: str, discount: Optional[Dict], paid: Dict[str, int]) -> None:
    player = state["players"][pid]
    for res in RESOURCES:
        player["resources"][res] -= int(paid.get(res, 0))
    if not discount:
        return
    kind = discount.get("kind")
    if kind == "chain":
        slot = _slot_by_uid(player, int(discount["uid"]))
        if slot is not None:
            slot["occupied"] = True
    elif kind == "crane":
        _remove_from_city(state, pid, int(discount["uid"]), "crane")
    elif kind == "innkeeper":
        _remove_from_city(state, pid, int(discount["uid"]), "innkeeper")
    elif kind == "dungeon":
        critter_slot = _slot_by_uid(player, int(discount["critter_uid"]))
        dungeon_slot = _slot_by_uid(player, int(discount["uid"]))
        if critter_slot is not None and dungeon_slot is not None:
            removed = _remove_from_city(state, pid, critter_slot["uid"], critter_slot["cards"][0])
            dungeon_slot["prisoners"].extend(removed)


def _card_playable(state: Dict, pid: str, card_id: str, source: str) -> bool:
    if not _can_add_to_city(state, pid, card_id):
        return False
    card = CARDS[card_id]
    return any(_can_pay(state, pid, card, option) for option in _payment_options(state, pid, card_id, source))


def _play_options_view(state: Dict, pid: str, card_id: str, source: str) -> Dict:
    info: Dict[str, Any] = {"card": card_id, "source": source, "playable": False, "options": []}
    if not _can_add_to_city(state, pid, card_id):
        info["reason"] = "city"
        return info
    card = CARDS[card_id]
    for option in _payment_options(state, pid, card_id, source):
        if _can_pay(state, pid, card, option):
            info["options"].append({"discount": option, "payment": _auto_payment(state, pid, card, option)})
    info["playable"] = bool(info["options"])
    if not info["playable"]:
        info["reason"] = "cost"
    return info


# ---------------------------------------------------------------------------
# Effect queue
# ---------------------------------------------------------------------------

RES_LABEL = {
    "twig": _title("树枝", "Twig"),
    "resin": _title("树脂", "Resin"),
    "pebble": _title("鹅卵石", "Pebble"),
    "berry": _title("浆果", "Berry"),
}


def _push(state: Dict, *effects: Dict) -> None:
    state["queue"].extend(effects)


def _ask(state: Dict, kind: str, pid: str, title: Dict[str, str], effect: Dict, **fields) -> None:
    pending = {"kind": kind, "player": pid, "title": title, "effect": effect}
    pending.update(fields)
    state["pending"] = pending


def _pump(state: Dict, rng) -> None:
    guard = 0
    while state["pending"] is None and state["queue"] and guard < 400:
        guard += 1
        _run_effect(state, state["queue"].pop(0), rng)
    if state["pending"] is None and not state["queue"] and state.get("advance"):
        state["advance"] = False
        _advance_turn(state, rng)


def _run_effect(state: Dict, eff: Dict, rng) -> None:
    handler = _EFFECT_HANDLERS.get(eff.get("op"))
    if handler is not None:
        handler(state, eff, rng)


def _op_gain(state: Dict, eff: Dict, rng) -> None:
    player = state["players"][eff["pid"]]
    for res, amount in (eff.get("res") or {}).items():
        player["resources"][res] += int(amount)
    if eff.get("points"):
        player["points"] += int(eff["points"])
    if eff.get("cards"):
        _draw_to_hand(state, eff["pid"], int(eff["cards"]), rng)


def _op_pay(state: Dict, eff: Dict, rng) -> None:
    player = state["players"][eff["pid"]]
    for res, amount in (eff.get("res") or {}).items():
        player["resources"][res] = max(0, player["resources"][res] - int(amount))


def _op_draw(state: Dict, eff: Dict, rng) -> None:
    _draw_to_hand(state, eff["pid"], int(eff.get("count", 1)), rng)


def _op_draw_to_limit(state: Dict, eff: Dict, rng) -> None:
    player = state["players"][eff["pid"]]
    _draw_to_hand(state, eff["pid"], HAND_LIMIT - len(player["hand"]), rng)


def _op_gain_any(state: Dict, eff: Dict, rng) -> None:
    count = int(eff.get("count", 0))
    if count <= 0:
        return
    _ask(state, "resources", eff["pid"], eff.get("title") or _title("选择获得的资源", "Choose resources to gain"), eff,
         resources=list(RESOURCES), min=int(eff.get("min", count)), max=count, to_spend=False)


def _op_pay_any(state: Dict, eff: Dict, rng) -> None:
    player = state["players"][eff["pid"]]
    allowed = [eff["only"]] if eff.get("only") else list(RESOURCES)
    maxn = min(int(eff.get("count", 0)), sum(player["resources"][res] for res in allowed))
    minn = min(int(eff.get("min", 0)), maxn)
    if maxn <= 0:
        _resolve_pay_any(state, eff["pid"], eff, {}, rng)
        return
    _ask(state, "resources", eff["pid"],
         eff.get("title") or _title("选择要支付或给出的资源", "Choose resources to pay or give"), eff,
         resources=allowed, min=minn, max=maxn, to_spend=True)


def _resolve_pay_any(state: Dict, pid: str, eff: Dict, paid: Dict[str, int], rng) -> None:
    player = state["players"][pid]
    total = 0
    for res, amount in paid.items():
        amount = int(amount)
        player["resources"][res] = max(0, player["resources"][res] - amount)
        total += amount
    reward = eff.get("reward", "none")
    if reward == "points":
        player["points"] += total * int(eff.get("per", 1))
    elif reward == "give":
        target = eff.get("to")
        if target:
            for res, amount in paid.items():
                state["players"][target]["resources"][res] += int(amount)
        if eff.get("event"):
            stash = state["events"][eff["event"]]["stashed"]["resources"]
            for res, amount in paid.items():
                stash[res] = stash.get(res, 0) + int(amount)
        if eff.get("per"):
            player["points"] += total * int(eff["per"])
    elif reward == "stash":
        stash = state["events"][eff["event"]]["stashed"]["resources"]
        for res, amount in paid.items():
            stash[res] = stash.get(res, 0) + int(amount)
    elif reward == "trade":
        if total > 0:
            _push(state, {"op": "gain_any", "pid": pid, "count": total, "min": total,
                          "title": _title("小贩：选择换来的资源", "Peddler: choose the resources you receive")})


def _op_draw_meadow(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    player = state["players"][pid]
    space = HAND_LIMIT - len(player["hand"])
    maxn = min(int(eff.get("count", 1)), space, len(state["meadow"]))
    if maxn <= 0:
        return
    minn = min(int(eff.get("min", maxn)), maxn)
    items = [{"card": card_id, "index": index} for index, card_id in enumerate(state["meadow"])]
    _ask(state, "cards", pid, eff.get("title") or _title("从草地选择卡牌", "Choose cards from the Meadow"), eff,
         source="meadow", items=items, min=minn, max=maxn)


def _op_discard_meadow(state: Dict, eff: Dict, rng) -> None:
    count = min(int(eff.get("count", 1)), len(state["meadow"]))
    if count <= 0:
        _push(state, *eff.get("then", []))
        return
    items = [{"card": card_id, "index": index} for index, card_id in enumerate(state["meadow"])]
    _ask(state, "cards", eff["pid"], eff.get("title") or _title("选择要弃掉的草地牌", "Choose Meadow cards to discard"),
         eff, source="meadow", items=items, min=count, max=count)


def _op_discard_hand(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    player = state["players"][pid]
    pool = [card_id for card_id in player["hand"]
            if not eff.get("filter") or CARDS[card_id]["kind"] == eff["filter"]]
    maxn = min(int(eff.get("max", len(pool))), len(pool))
    minn = min(int(eff.get("min", 0)), maxn)
    if maxn <= 0:
        _apply_discard_reward(state, pid, eff, 0, rng)
        return
    if minn == maxn == len(player["hand"]) and not eff.get("filter"):
        _resolve_discard_hand(state, pid, eff, list(player["hand"]), rng)
        return
    items = [{"card": card_id, "index": index} for index, card_id in enumerate(pool)]
    _ask(state, "cards", pid, eff.get("title") or _title("选择要弃掉的手牌", "Choose cards from your hand to discard"),
         eff, source="hand", items=items, min=minn, max=maxn)


def _resolve_discard_hand(state: Dict, pid: str, eff: Dict, cards: List[str], rng) -> None:
    player = state["players"][pid]
    for card_id in cards:
        if card_id in player["hand"]:
            player["hand"].remove(card_id)
            if eff.get("event"):
                state["events"][eff["event"]]["stashed"]["cards"].append(card_id)
            else:
                state["discard"].append(card_id)
    _apply_discard_reward(state, pid, eff, len(cards), rng)


def _apply_discard_reward(state: Dict, pid: str, eff: Dict, count: int, rng) -> None:
    player = state["players"][pid]
    reward = eff.get("reward", "none")
    if reward == "points":
        player["points"] += count * int(eff.get("per", 1))
    elif reward == "haven":
        pairs = count // 2
        if pairs > 0:
            _push(state, {"op": "gain_any", "pid": pid, "count": pairs, "min": pairs,
                          "title": _title("避风港：选择获得的资源", "Haven: choose resources to gain")})
    elif reward == "draw2":
        _draw_to_hand(state, pid, 2 * count, rng)
    elif reward == "any_per_card":
        if count > 0:
            _push(state, {"op": "gain_any", "pid": pid, "count": count, "min": count,
                          "title": _title("选择获得的资源", "Choose resources to gain")})
    elif reward == "journey":
        player["journey"] += int(eff.get("points", 0))
    _push(state, *eff.get("then", []))


def _op_choose_opponent(state: Dict, eff: Dict, rng) -> None:
    opponents = _opponents(state, eff["pid"])
    then = dict(eff["then"])
    if not opponents:
        _push(state, {**then, "to": None})
    elif len(opponents) == 1:
        _push(state, {**then, "to": opponents[0]})
    else:
        _ask(state, "player", eff["pid"], eff.get("title") or _title("选择一名对手", "Choose an opponent"), eff,
             options=opponents)


def _op_give_resources(state: Dict, eff: Dict, rng) -> None:
    _push(state, {
        "op": "choose_opponent", "pid": eff["pid"],
        "title": eff.get("title") or _title("选择接收资源的对手", "Choose an opponent to receive resources"),
        "then": {
            "op": "pay_any", "pid": eff["pid"], "count": eff.get("count", 1), "min": eff.get("min", 0),
            "only": eff.get("only"), "reward": "give", "per": eff.get("per", 0), "event": eff.get("event"),
            "title": eff.get("pay_title") or _title("选择要给出的资源", "Choose resources to give"),
        },
    })


def _op_give_cards(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    if eff.get("to") is not None or not _opponents(state, pid):
        _give_cards_now(state, eff, rng)
        return
    _push(state, {"op": "choose_opponent", "pid": pid,
                  "title": _title("选择接收卡牌的对手", "Choose an opponent to receive cards"),
                  "then": {"op": "give_cards", "pid": pid, "count": eff.get("count", 0),
                           "min": eff.get("min", 0), "then": eff.get("then", [])}})


def _give_cards_now(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    player = state["players"][pid]
    count = min(int(eff.get("count", 0)), len(player["hand"]))
    if count <= 0:
        _push(state, *eff.get("then", []))
        return
    target = eff.get("to")
    if target is None:
        _push(state, {"op": "discard_hand", "pid": pid, "min": count, "max": count, "reward": "none",
                      "then": eff.get("then", []),
                      "title": _title("没有可接收卡牌的对手：选择要弃掉的牌", "No opponent can receive cards: choose cards to discard")})
        return
    items = [{"card": card_id, "index": index} for index, card_id in enumerate(player["hand"])]
    _ask(state, "cards", pid, _title("选择要交给对手的手牌", "Choose cards to give to an opponent"), eff,
         source="hand", items=items, min=count, max=count, to=target)


def _give_card_to(state: Dict, card_id: str, target: str) -> None:
    opponent = state["players"][target]
    if len(opponent["hand"]) < HAND_LIMIT:
        opponent["hand"].append(card_id)
    else:
        state["discard"].append(card_id)


def _op_give_one(state: Dict, eff: Dict, rng) -> None:
    opponents = _opponents(state, eff["pid"])
    if not opponents:
        state["discard"].append(eff["card"])
        return
    if len(opponents) == 1:
        _give_card_to(state, eff["card"], opponents[0])
        return
    _ask(state, "player", eff["pid"], _title("选择接收这张牌的对手", "Choose an opponent to receive this card"), eff,
         options=opponents)


def _op_storehouse(state: Dict, eff: Dict, rng) -> None:
    slot = _slot_by_uid(state["players"][eff["pid"]], int(eff["slot"]))
    if slot is None:
        return
    options = [
        {"id": "twig", "label": _title("3 树枝", "3 twigs")},
        {"id": "resin", "label": _title("2 树脂", "2 resin")},
        {"id": "pebble", "label": _title("1 卵石", "1 pebble")},
        {"id": "berry", "label": _title("2 浆果", "2 berries")},
    ]
    _ask(state, "option", eff["pid"], _title("仓库：选择要存放的资源", "Storehouse: choose what to store"), eff,
         options=options)


def _op_option(state: Dict, eff: Dict, rng) -> None:
    _ask(state, "option", eff["pid"], eff["title"], eff, options=eff["options"])


def _op_teacher(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    player = state["players"][pid]
    space = HAND_LIMIT - len(player["hand"])
    drawn: List[str] = []
    while len(drawn) < min(2, space):
        card_id = _draw_one(state, rng)
        if card_id is None:
            break
        drawn.append(card_id)
    if not drawn:
        return
    if len(drawn) == 1 or not _opponents(state, pid):
        player["hand"].extend(drawn)
        return
    items = [{"card": card_id, "index": index} for index, card_id in enumerate(drawn)]
    _ask(state, "cards", pid, _title("老师：选择要保留的牌", "Teacher: choose the card to keep"),
         {**eff, "drawn": drawn}, source="revealed", items=items, min=1, max=1, revealed=drawn)


def _op_scrolls(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    revealed: List[str] = []
    while len(revealed) < int(eff.get("count", 5)):
        card_id = _draw_one(state, rng)
        if card_id is None:
            break
        revealed.append(card_id)
    if not revealed:
        return
    items = [{"card": card_id, "index": index} for index, card_id in enumerate(revealed)]
    _ask(state, "cards", pid,
         _title("古卷重现：选择要压在此事件下的牌（其余加入手牌）",
                "Ancient Scrolls: choose cards to place beneath this Event (the rest go to your hand)"),
         {**eff, "revealed": revealed}, source="revealed", items=items, min=0, max=len(revealed),
         revealed=revealed)


def _op_reveal_play(state: Dict, eff: Dict, rng) -> None:
    revealed: List[str] = []
    count = int(eff.get("count", 2))
    if eff.get("source") == "discard" and state["discard"]:
        while len(revealed) < count and state["discard"]:
            revealed.append(state["discard"].pop())
    else:
        while len(revealed) < count:
            card_id = _draw_one(state, rng)
            if card_id is None:
                break
            revealed.append(card_id)
    if not revealed:
        return
    _push(state, {"op": "play_card", "pid": eff["pid"], "sources": ["revealed"], "revealed": revealed,
                  "max_vp": eff.get("max_vp"), "free": True, "optional": True, "discard_rest": True,
                  "title": eff.get("title")})


def _op_play_card(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    player = state["players"][pid]
    items: List[Dict] = []
    for source in eff.get("sources", []):
        if source == "hand":
            items.extend({"card": card_id, "source": "hand"} for card_id in player["hand"])
        elif source == "meadow":
            items.extend({"card": card_id, "source": "meadow"} for card_id in state["meadow"])
        elif source == "revealed":
            items.extend({"card": card_id, "source": "revealed"} for card_id in eff.get("revealed", []))
    if eff.get("only"):
        items = [item for item in items if item["card"] in eff["only"]]
    usable: List[Dict] = []
    for item in items:
        card = CARDS[item["card"]]
        if eff.get("max_vp") is not None and card["vp"] > int(eff["max_vp"]):
            continue
        if not _can_add_to_city(state, pid, item["card"]):
            continue
        if not eff.get("free"):
            if not (_can_pay(state, pid, card, eff.get("discount")) or _can_pay(state, pid, card, None)):
                continue
        usable.append(item)
    if not usable:
        _after_effect_play(state, eff, None)
        return
    _ask(state, "play", pid, eff.get("title") or _title("选择要打出的牌", "Choose a card to play"), eff,
         items=usable, discount=eff.get("discount"), free=bool(eff.get("free")), optional=True)


def _after_effect_play(state: Dict, eff: Dict, played: Optional[str]) -> None:
    if eff.get("discard_rest") and eff.get("revealed"):
        rest = list(eff["revealed"])
        if played in rest:
            rest.remove(played)
        state["discard"].extend(rest)
        eff["revealed"] = []


def _op_discard_city(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    player = state["players"][pid]
    items: List[Dict] = []
    for slot in player["city"]:
        if slot["uid"] == eff.get("exclude_uid") or len(slot["cards"]) != 1:
            continue
        card_id = slot["cards"][0]
        if eff.get("filter") and CARDS[card_id]["kind"] != eff["filter"]:
            continue
        items.append({"card": card_id, "uid": slot["uid"]})
    maxn = min(int(eff.get("count", 1)), len(items))
    minn = min(int(eff.get("min", maxn)), maxn)
    if maxn <= 0:
        _push(state, *eff.get("then", []))
        return
    _ask(state, "cards", pid, eff.get("title") or _title("选择城市中的卡牌", "Choose cards in your city"), eff,
         source="city", items=items, min=minn, max=maxn)


def _resolve_discard_city(state: Dict, pid: str, eff: Dict, uids: List[int], rng) -> None:
    player = state["players"][pid]
    for uid in uids:
        slot = _slot_by_uid(player, uid)
        if slot is None:
            continue
        card_id = slot["cards"][0]
        if eff.get("reward") == "refund":
            for res, amount in CARDS[card_id]["cost"].items():
                player["resources"][res] += int(amount)
        stationed = _dest_workers(state, pid, uid)
        removed = _remove_from_city(state, pid, uid, card_id, discard=not eff.get("event"))
        if eff.get("event"):
            state["events"][eff["event"]]["stashed"]["cards"].extend(removed)
        mode = eff.get("transfer_workers")
        target_uid = eff.get("exclude_uid")
        if mode and target_uid:
            for entry in stationed:
                keep = (mode == "ruins" and not entry["permanent"]) or (
                    mode == "university" and entry["permanent"])
                if keep:
                    state["players"][entry["pid"]]["deployed"].append({
                        "uid": entry["uid"], "kind": "destination", "id": str(target_uid),
                        "owner": pid, "permanent": entry["permanent"]})
    _push(state, *eff.get("then", []))


def _movable_workers(player: Dict) -> List[Dict]:
    return [entry for entry in player["deployed"] if not entry["permanent"]]


def _op_move_worker(state: Dict, eff: Dict, rng) -> None:
    movable = _movable_workers(state["players"][eff["pid"]])
    if not movable:
        return
    _ask(state, "worker", eff["pid"], _title("游侠：选择要移动的工人", "Ranger: choose a deployed worker to move"), eff,
         items=copy.deepcopy(movable))


def _op_move_worker_to(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    old = next((entry for entry in state["players"][pid]["deployed"] if entry["uid"] == eff["uid"]), None)
    if old is None:
        return
    targets = []
    for target in _all_targets(state, pid):
        if target["kind"] == old["kind"] and target["id"] == old["id"]:
            continue
        if _visit_error(state, pid, target, ignore_workers=True) is None:
            targets.append(target)
    if not targets:
        return
    _ask(state, "target", pid, _title("游侠：选择新的地点", "Ranger: choose the new location"), eff, items=targets)


def _op_return_worker(state: Dict, eff: Dict, rng) -> None:
    movable = _movable_workers(state["players"][eff["pid"]])
    if not movable:
        return
    _ask(state, "worker", eff["pid"], _title("选择要收回的工人", "Choose a deployed worker to bring back"), eff,
         items=copy.deepcopy(movable))


def _clock_tower_locations(state: Dict, pid: str) -> List[str]:
    out: List[str] = []
    for entry in state["players"][pid]["deployed"]:
        if entry["kind"] == "location" and LOCATIONS[entry["id"]]["group"] in ("basic", "forest"):
            if entry["id"] not in out:
                out.append(entry["id"])
    return out


def _op_clock_tower(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    slot = next(iter(_city_slots_with(state["players"][pid], "clock_tower")), None)
    if slot is None or slot["tokens"] <= 0 or not _clock_tower_locations(state, pid):
        return
    options = [
        {"id": "use", "label": _title("移除 1 分，激活一个我派有工人的地点", "Remove 1 token and activate a location where I have a worker")},
        {"id": "skip", "label": _title("不使用", "Do not use")},
    ]
    _ask(state, "option", pid, _title("钟楼：是否在换季前使用？", "Clock Tower: use it before the season changes?"), eff,
         options=options)


def _op_clock_tower_pick(state: Dict, eff: Dict, rng) -> None:
    locations = _clock_tower_locations(state, eff["pid"])
    if not locations:
        return
    _ask(state, "location", eff["pid"], _title("钟楼：选择要激活的地点", "Clock Tower: choose a location to activate"),
         eff, options=locations)


def _op_copy_location(state: Dict, eff: Dict, rng) -> None:
    locations = eff.get("locations") or [
        loc_id for loc_id in state["locations"] if LOCATIONS[loc_id]["group"] in ("basic", "forest")
    ]
    if not locations:
        _push(state, *eff.get("then", []))
        return
    _ask(state, "location", eff["pid"], eff.get("title") or _title("选择要复制的地点", "Choose a location to copy"),
         eff, options=locations)


def _op_place_fool(state: Dict, eff: Dict, rng) -> None:
    targets = [other for other in state["order"] if other in eff.get("options", [])
               and _can_place_in_city(state["players"][other], "fool")]
    if not targets:
        return
    if len(targets) == 1:
        _add_to_city(state, targets[0], "fool")
        return
    _ask(state, "player", eff["pid"], _title("小丑：选择要打入哪名对手的城市", "Fool: choose whose city receives it"), eff,
         options=targets)


def _op_journey(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    player = state["players"][pid]
    need = min(int(eff["points"]), len(player["hand"]))
    items = [{"card": card_id, "index": index} for index, card_id in enumerate(player["hand"])]
    _ask(state, "cards", pid, _title(f"旅程：弃掉 {need} 张手牌", f"Journey: discard {need} cards"), eff,
         source="hand", items=items, min=need, max=need)


def _op_prepare_season(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    player = state["players"][pid]
    player["deployed"] = [entry for entry in player["deployed"] if entry["permanent"]]
    index = SEASONS.index(player["season"]) + 1
    if index >= len(SEASONS):
        return
    season = SEASONS[index]
    player["season"] = season
    player["workers_total"] += SEASON_WORKERS[season]
    if season in ("spring", "autumn"):
        _push(state, {"op": "activate_production", "pid": pid})
    elif season == "summer":
        _push(state, {"op": "draw_meadow", "pid": pid, "count": 2, "min": 0,
                      "title": _title("夏季：可从草地拿最多 2 张牌", "Summer: take up to 2 cards from the Meadow")})


def _op_activate_production(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    ops: List[Dict] = []
    for slot in state["players"][pid]["city"]:
        for card_id in slot["cards"]:
            if CARDS[card_id]["type"] == "production":
                ops.extend(_production_ops(state, pid, card_id, (card_id,), slot["uid"], pid))
    _push(state, *ops)


def _op_production_pick(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    chain = tuple(eff.get("chain") or ())
    owners = [pid] if eff.get("scope") == "own" else [other for other in state["order"] if other != pid]
    options: List[Dict] = []
    for owner in owners:
        for slot in state["players"][owner]["city"]:
            for card_id in slot["cards"]:
                if CARDS[card_id]["type"] != "production" or card_id in chain:
                    continue
                if owner != pid and card_id == "storehouse":
                    # Miner Mole may not copy another city's Storehouse.
                    continue
                options.append({"owner": owner, "card": card_id, "uid": slot["uid"]})
    if not options:
        return
    if len(options) == 1:
        _push(state, {"op": "run_production", "pid": pid, "owner": options[0]["owner"], "card": options[0]["card"],
                      "uid": options[0]["uid"], "chain": list(chain)})
        return
    _ask(state, "production", pid,
         eff.get("title") or _title("选择要激活的收获牌", "Choose a Production card to activate"),
         eff, options=options, chain=list(chain))


def _op_run_production(state: Dict, eff: Dict, rng) -> None:
    pid = eff["pid"]
    card_id = eff["card"]
    chain = tuple(eff.get("chain") or ()) + (card_id,)
    if card_id == "chip_sweep":
        _push(state, {"op": "production_pick", "pid": pid, "scope": "own", "chain": list(chain),
                      "title": _title("扫片工：选择要激活的收获牌", "Chip Sweep: choose a Production card to activate")})
        return
    _push(state, *_production_ops(state, pid, card_id, chain, int(eff.get("uid", 0)), eff.get("owner", pid)))


def _production_ops(state: Dict, pid: str, card_id: str, chain: Tuple[str, ...], uid: int, owner: str) -> List[Dict]:
    player = state["players"][pid]
    if card_id == "farm":
        return [{"op": "gain", "pid": pid, "res": {"berry": 1}}]
    if card_id == "barge_toad":
        twigs = 2 * sum(1 for slot in player["city"] if "farm" in slot["cards"])
        return [{"op": "gain", "pid": pid, "res": {"twig": twigs}}] if twigs else []
    if card_id == "general_store":
        return [{"op": "gain", "pid": pid, "res": {"berry": 2 if _has_city(player, "farm") else 1}}]
    if card_id == "mine":
        return [{"op": "gain", "pid": pid, "res": {"pebble": 1}}]
    if card_id == "resin_refinery":
        return [{"op": "gain", "pid": pid, "res": {"resin": 1}}]
    if card_id == "twig_barge":
        return [{"op": "gain", "pid": pid, "res": {"twig": 2}}]
    if card_id == "fair_grounds":
        return [{"op": "draw", "pid": pid, "count": 2}]
    if card_id == "husband":
        slot = _slot_by_uid(player, uid) if owner == pid else None
        if slot and "wife" in slot["cards"] and _has_city(player, "farm"):
            return [{"op": "gain_any", "pid": pid, "count": 1, "min": 1,
                     "title": _title("丈夫：选择获得的资源", "Husband: choose a resource to gain")}]
        return []
    if card_id == "doctor":
        return [{"op": "pay_any", "pid": pid, "count": 3, "min": 0, "only": "berry", "reward": "points", "per": 1,
                 "title": _title("医生：可支付最多 3 浆果，每支付 1 个得 1 分", "Doctor: pay up to 3 berries for 1 point each")}]
    if card_id == "woodcarver":
        return [{"op": "pay_any", "pid": pid, "count": 3, "min": 0, "only": "twig", "reward": "points", "per": 1,
                 "title": _title("木雕匠：可支付最多 3 树枝，每支付 1 个得 1 分", "Woodcarver: pay up to 3 twigs for 1 point each")}]
    if card_id == "monk":
        return [{"op": "give_resources", "pid": pid, "count": 2, "min": 0, "only": "berry", "per": 2,
                 "title": _title("僧侣：选择接收浆果的对手", "Monk: choose who receives the berries"),
                 "pay_title": _title("僧侣：可给最多 2 浆果，每给 1 个得 2 分", "Monk: give up to 2 berries for 2 points each")}]
    if card_id == "peddler":
        return [{"op": "pay_any", "pid": pid, "count": 2, "min": 0, "reward": "trade",
                 "title": _title("小贩：可换出最多 2 个资源", "Peddler: choose up to 2 resources to trade")}]
    if card_id == "storehouse":
        return [{"op": "storehouse", "pid": pid, "slot": uid}]
    if card_id == "teacher":
        return [{"op": "teacher", "pid": pid}]
    if card_id == "chip_sweep":
        return [{"op": "production_pick", "pid": pid, "scope": "own", "chain": list(chain),
                 "title": _title("扫片工：选择要激活的收获牌", "Chip Sweep: choose a Production card to activate")}]
    if card_id == "miner_mole":
        return [{"op": "production_pick", "pid": pid, "scope": "others", "chain": list(chain),
                 "title": _title("鼹鼠矿工：选择对手城市中要复制的收获牌", "Miner Mole: choose an opponent's Production card to copy")}]
    return []


_EFFECT_HANDLERS = {
    "gain": _op_gain,
    "pay": _op_pay,
    "draw": _op_draw,
    "draw_to_limit": _op_draw_to_limit,
    "gain_any": _op_gain_any,
    "pay_any": _op_pay_any,
    "draw_meadow": _op_draw_meadow,
    "discard_meadow": _op_discard_meadow,
    "discard_hand": _op_discard_hand,
    "choose_opponent": _op_choose_opponent,
    "give_resources": _op_give_resources,
    "give_cards": _op_give_cards,
    "give_one": _op_give_one,
    "storehouse": _op_storehouse,
    "option": _op_option,
    "teacher": _op_teacher,
    "scrolls": _op_scrolls,
    "reveal_play": _op_reveal_play,
    "play_card": _op_play_card,
    "discard_city": _op_discard_city,
    "move_worker": _op_move_worker,
    "move_worker_to": _op_move_worker_to,
    "return_worker": _op_return_worker,
    "clock_tower": _op_clock_tower,
    "clock_tower_pick": _op_clock_tower_pick,
    "copy_location": _op_copy_location,
    "place_fool": _op_place_fool,
    "journey": _op_journey,
    "prepare_season": _op_prepare_season,
    "activate_production": _op_activate_production,
    "production_pick": _op_production_pick,
    "run_production": _op_run_production,
}


# ---------------------------------------------------------------------------
# Card placement, triggers, visits
# ---------------------------------------------------------------------------

def _place_card(state: Dict, pid: str, card_id: str, rng) -> None:
    if card_id == "fool":
        targets = [other for other in state["order"]
                   if other != pid and _can_place_in_city(state["players"][other], "fool")]
        if not targets:
            return
        _push(state, {"op": "place_fool", "pid": pid, "options": targets},
              *_governance_triggers(state, pid, card_id, None))
        return
    slot = _add_to_city(state, pid, card_id)
    if card_id == "clock_tower":
        slot["tokens"] += 3
    _push(state, *_on_play_ops(state, pid, card_id, slot),
          *_governance_triggers(state, pid, card_id, slot["uid"]))


def _on_play_ops(state: Dict, pid: str, card_id: str, slot: Dict) -> List[Dict]:
    card = CARDS[card_id]
    if card["type"] == "production":
        return _production_ops(state, pid, card_id, (card_id,), slot["uid"], pid)
    if card_id == "bard":
        return [{"op": "discard_hand", "pid": pid, "min": 0, "max": 5, "reward": "points", "per": 1,
                 "title": _title("吟游诗人：可弃最多 5 张手牌，每弃 1 张得 1 分", "Bard: discard up to 5 cards for 1 point each")}]
    if card_id == "postal_pigeon":
        return [{"op": "reveal_play", "pid": pid, "count": 2, "source": "deck", "max_vp": 3,
                 "title": _title("信鸽：可免费打出其中 1 张不超过 3 分的牌", "Postal Pigeon: play one of these for free (up to 3 points)")}]
    if card_id == "ranger":
        return [{"op": "move_worker", "pid": pid}]
    if card_id == "ruins":
        return [{"op": "discard_city", "pid": pid, "count": 1, "min": 1, "filter": "construction",
                 "reward": "refund", "exclude_uid": slot["uid"], "transfer_workers": "ruins",
                 "then": [{"op": "draw", "pid": pid, "count": 2}],
                 "title": _title("废墟：选择要替换掉的建筑牌", "Ruins: choose a Construction to replace")}]
    if card_id == "shepherd":
        tokens = sum(item["tokens"] for item in _city_slots_with(state["players"][pid], "chapel"))
        ops = [{"op": "gain", "pid": pid, "res": {"berry": 3}}]
        if tokens:
            ops.append({"op": "gain", "pid": pid, "points": tokens})
        return ops
    if card_id == "undertaker":
        return [{"op": "discard_meadow", "pid": pid, "count": 3,
                 "then": [{"op": "draw_meadow", "pid": pid, "count": 1, "min": 1,
                           "title": _title("掘墓人：从草地选择 1 张牌", "Undertaker: take 1 card from the Meadow")}]}]
    if card_id == "wanderer":
        return [{"op": "draw", "pid": pid, "count": 3}]
    return []


def _governance_triggers(state: Dict, pid: str, card_id: str, exclude_uid: Optional[int]) -> List[Dict]:
    player = state["players"][pid]
    card = CARDS[card_id]
    ops: List[Dict] = []
    for slot in player["city"]:
        if exclude_uid is not None and slot["uid"] == exclude_uid:
            continue
        for existing in slot["cards"]:
            if existing == "historian":
                ops.append({"op": "draw", "pid": pid, "count": 1})
            elif existing == "shopkeeper" and card["kind"] == "critter":
                ops.append({"op": "gain", "pid": pid, "res": {"berry": 1}})
            elif existing == "courthouse" and card["kind"] == "construction":
                res_ids = ("twig", "resin", "pebble")
                ops.append({
                    "op": "option", "pid": pid,
                    "title": _title("法院：选择获得的资源", "Courthouse: choose a resource to gain"),
                    "options": [{"id": res, "label": RES_LABEL[res]} for res in res_ids],
                    "cases": {res: [{"op": "gain", "pid": pid, "res": {res: 1}}] for res in res_ids},
                })
    return ops


def _location_ops(state: Dict, pid: str, loc_id: str) -> List[Dict]:
    loc = LOCATIONS[loc_id]
    if loc_id == "loc_haven":
        return [{"op": "discard_hand", "pid": pid, "min": 0, "max": 99, "reward": "haven",
                 "title": _title("避风港：可弃任意数量的手牌，每 2 张换 1 个任意资源", "Haven: discard any number of cards; 1 of any resource per 2 cards")}]
    if loc_id == "for_discard_draw":
        return [{"op": "discard_hand", "pid": pid, "min": 0, "max": 99, "reward": "draw2",
                 "title": _title("弃牌换抽：可弃任意数量的手牌，每弃 1 张抽 2 张", "Discard any number of cards; draw 2 for each")}]
    if loc_id == "for_discard3_any":
        return [{"op": "discard_hand", "pid": pid, "min": 0, "max": 3, "reward": "any_per_card",
                 "title": _title("弃牌换资源：可弃最多 3 张手牌，每弃 1 张获得 1 个任意资源",
                                 "Discard up to 3 cards; gain 1 of any resource for each")}]
    if loc_id == "for_any2":
        return [{"op": "gain_any", "pid": pid, "count": 2, "min": 2,
                 "title": _title("选择获得的 2 个资源", "Choose 2 resources to gain")}]
    if loc_id == "for_cards2_any":
        return [{"op": "draw", "pid": pid, "count": 2},
                {"op": "gain_any", "pid": pid, "count": 1, "min": 1,
                 "title": _title("选择获得的资源", "Choose a resource to gain")}]
    if loc_id == "for_copy_basic":
        return [{"op": "copy_location", "pid": pid, "locations":list(BASIC_LOCATION_IDS),
                 "then": [{"op": "draw", "pid": pid, "count": 1}],
                 "title": _title("选择要复制的基础地点", "Choose a basic location to copy")}]
    if loc_id == "for_meadow_play":
        return [{"op": "draw_meadow", "pid": pid, "count": 2, "min": 0, "then_play_drawn": True,
                 "title": _title("从草地选择最多 2 张牌", "Take up to 2 cards from the Meadow")}]
    gain = loc.get("gain") or {}
    ops: List[Dict] = []
    res = {key: value for key, value in gain.items() if key in RESOURCES}
    if res:
        ops.append({"op": "gain", "pid": pid, "res": res})
    if gain.get("cards"):
        ops.append({"op": "draw", "pid": pid, "count": int(gain["cards"])})
    if gain.get("points"):
        ops.append({"op": "gain", "pid": pid, "points": int(gain["points"])})
    return ops


def _destination_ops(state: Dict, pid: str, owner: str, slot: Dict) -> List[Dict]:
    card_id = slot["cards"][0]
    if card_id == "chapel":
        slot["tokens"] += 1
        return [{"op": "draw", "pid": pid, "count": 2 * slot["tokens"]}]
    if card_id == "inn":
        return [{"op": "play_card", "pid": pid, "sources": ["meadow"], "discount": {"kind": "inn"}, "optional": True,
                 "title": _title("客栈：可少付 3 个任意资源打出 1 张草地牌", "Inn: play a Meadow card for 3 fewer resources")}]
    if card_id == "post_office":
        return [{"op": "give_cards", "pid": pid, "count": 2, "min": 0, "then": [
            {"op": "discard_hand", "pid": pid, "min": 0, "max": 99, "reward": "none",
             "title": _title("邮局：可弃任意数量的手牌", "Post Office: discard any number of cards"),
             "then": [{"op": "draw_to_limit", "pid": pid}]}]}]
    if card_id == "lookout":
        locations = [loc_id for loc_id in state["locations"] if LOCATIONS[loc_id]["group"] in ("basic", "forest")]
        return [{"op": "copy_location", "pid": pid, "locations": locations,
                 "title": _title("瞭望塔：选择要复制的地点", "Lookout: choose a location to copy")}]
    if card_id == "queen":
        return [{"op": "play_card", "pid": pid, "sources": ["hand", "meadow"], "max_vp": 3, "free": True,
                 "optional": True,
                 "title": _title("皇后：可免费打出 1 张面值不超过 3 分的牌", "Queen: play a card worth up to 3 points for free")}]
    if card_id == "university":
        return [{"op": "discard_city", "pid": pid, "count": 1, "min": 1, "reward": "refund", "exclude_uid": slot["uid"],
                 "transfer_workers": "university",
                 "then": [{"op": "gain_any", "pid": pid, "count": 1, "min": 1,
                           "title": _title("大学：选择获得的资源", "University: choose a resource to gain")},
                          {"op": "gain", "pid": pid, "points": 1}],
                 "title": _title("大学：选择要弃掉的城市卡牌（返还其费用）", "University: choose a card in your city to discard (its cost is refunded)")}]
    if card_id == "cemetery":
        sources = ["deck"] + (["discard"] if state["discard"] else [])
        labels = {"deck": _title("牌库", "Draw pile"), "discard": _title("弃牌堆", "Discard pile")}
        return [{"op": "option", "pid": pid,
                 "title": _title("墓地：选择亮出 4 张牌的来源", "Cemetery: choose where to reveal 4 cards from"),
                 "options": [{"id": source, "label": labels[source]} for source in sources],
                 "cases": {source: [{"op": "reveal_play", "pid": pid, "count": 4, "source": source, "max_vp": None,
                                     "title": _title("墓地：免费打出其中 1 张", "Cemetery: play one of these for free")}]
                           for source in sources}}]
    if card_id == "monastery":
        return [{"op": "give_resources", "pid": pid, "count": 2, "min": 2,
                 "title": _title("修道院：选择接收资源的对手", "Monastery: choose who receives the resources"),
                 "pay_title": _title("修道院：选择要给出的 2 个资源", "Monastery: choose the 2 resources to give")},
                {"op": "gain", "pid": pid, "points": 4}]
    if card_id == "storehouse":
        store = dict(slot["store"])
        for res in RESOURCES:
            slot["store"][res] = 0
        return [{"op": "gain", "pid": pid, "res": store}] if sum(store.values()) else []
    return []


def _event_ops(state: Dict, pid: str, event_id: str) -> List[Dict]:
    if event_id == "ev_marketing":
        return [{"op": "give_resources", "pid": pid, "count": 3, "min": 0, "per": 2, "event": event_id,
                 "title": _title("绝妙营销计划：选择接收资源的对手", "Marketing Plan: choose who receives the resources"),
                 "pay_title": _title("绝妙营销计划：可给最多 3 个资源，每给 1 个得 2 分", "Marketing Plan: give up to 3 resources for 2 points each")}]
    if event_id == "ev_wee_city":
        return [{"op": "return_worker", "pid": pid}]
    if event_id == "ev_fireworks":
        return [{"op": "pay_any", "pid": pid, "count": 3, "min": 0, "only": "twig", "reward": "stash", "event": event_id,
                 "title": _title("烟花之夜：可在此放最多 3 树枝（每个 2 分）", "Fireworks: place up to 3 twigs here (2 points each)")}]
    if event_id == "ev_scrolls":
        return [{"op": "scrolls", "pid": pid, "count": 5, "event": event_id}]
    if event_id == "ev_acorn":
        return [{"op": "discard_city", "pid": pid, "count": 2, "min": 0, "filter": "critter", "event": event_id,
                 "title": _title("擒获橡果盗贼：可把最多 2 张城市中的动物牌压在此事件下（每张 3 分）", "Acorn Thieves: place up to 2 Critters from your city beneath this Event (3 points each)")}]
    if event_id == "ev_croak":
        return [{"op": "pay", "pid": pid, "res": {"berry": 2}},
                {"op": "discard_city", "pid": pid, "count": 2, "min": 2, "reward": "none",
                 "title": _title("蟾蜍疣疗法：选择要弃掉的 2 张城市卡牌", "Croak Wart Cure: choose 2 cards in your city to discard")}]
    if event_id == "ev_scholars":
        return [{"op": "discard_hand", "pid": pid, "min": 0, "max": 3, "filter": "critter", "reward": "none",
                 "event": event_id,
                 "title": _title("学者毕业：可把最多 3 张手牌中的动物牌压在此事件下（每张 2 分）", "Scholars: place up to 3 Critters from your hand beneath this Event (2 points each)")}]
    if event_id == "ev_performer":
        return [{"op": "pay_any", "pid": pid, "count": 3, "min": 0, "only": "berry", "reward": "stash", "event": event_id,
                 "title": _title("驻场艺人：可在此放最多 3 浆果（每个 2 分）", "Performer: place up to 3 berries here (2 points each)")}]
    if event_id == "ev_chapel":
        tokens = sum(item["tokens"] for item in _city_slots_with(state["players"][pid], "chapel"))
        if tokens <= 0:
            return []
        return [{"op": "draw", "pid": pid, "count": tokens},
                {"op": "gain_any", "pid": pid, "count": tokens, "min": tokens,
                 "title": _title("礼拜堂穹顶：选择获得的资源", "Chapel Ceiling: choose resources to gain")}]
    if event_id == "ev_tax":
        return [{"op": "activate_production", "pid": pid}]
    if event_id == "ev_management":
        return [{"op": "pay_any", "pid": pid, "count": 3, "min": 0, "reward": "stash", "event": event_id,
                 "title": _title("改换门庭：可在此放最多 3 个资源（浆果/树枝 1 分，树脂/卵石 2 分）", "Under New Management: place up to 3 resources here (berry/twig 1 point, resin/pebble 2 points)")}]
    return []


def _visit_ops(state: Dict, pid: str, target: Dict) -> List[Dict]:
    kind = target["kind"]
    target_id = target["id"]
    if kind == "location":
        if LOCATIONS[target_id]["group"] == "journey":
            return [{"op": "journey", "pid": pid, "points": JOURNEY_VP[target_id], "reward": "journey"}]
        return _location_ops(state, pid, target_id)
    if kind == "event":
        return _event_ops(state, pid, target_id)
    owner = target.get("owner") or pid
    slot = _slot_by_uid(state["players"][owner], int(target_id))
    if slot is None:
        return []
    ops: List[Dict] = []
    if owner != pid and CARDS[slot["cards"][0]]["open"]:
        ops.append({"op": "gain", "pid": owner, "points": 1})
    ops.extend(_destination_ops(state, pid, owner, slot))
    return ops


def _place_on_target(state: Dict, pid: str, target: Dict, ignore_workers: bool) -> Optional[str]:
    error = _visit_error(state, pid, target, ignore_workers=ignore_workers)
    if error:
        return error
    player = state["players"][pid]
    kind = target["kind"]
    target_id = target["id"]
    owner = target.get("owner") or pid
    entry = {"uid": state["next_uid"], "kind": kind, "id": target_id, "owner": owner, "permanent": False}
    state["next_uid"] += 1
    if kind == "location" and LOCATIONS[target_id]["group"] == "journey":
        entry["kind"] = "journey"
        entry["permanent"] = True
    if kind == "destination":
        slot = _slot_by_uid(state["players"][owner], int(target_id))
        if slot is not None and slot["cards"][0] in ("cemetery", "monastery"):
            entry["permanent"] = True
    if kind == "event":
        state["events"][target_id]["owner"] = pid
        player["events"].append(target_id)
    player["deployed"].append(entry)
    _push(state, *_visit_ops(state, pid, {**target, "owner": owner}))
    return None


# ---------------------------------------------------------------------------
# Choice resolution
# ---------------------------------------------------------------------------

def _resolve_choice(state: Dict, pid: str, action: Dict, rng) -> Optional[str]:
    pending = state["pending"]
    if pending["player"] != pid:
        return "not_your_choice"
    eff = pending["effect"]
    choice = action.get("choice")
    kind = pending["kind"]
    error: Optional[str] = None
    if kind == "resources":
        error = _resolve_resources(state, pid, action, rng)
    elif kind == "cards":
        error = _resolve_cards(state, pid, action, rng)
    elif kind == "play":
        error = _resolve_play(state, pid, action, rng)
    elif kind == "option":
        option = action.get("option")
        if not any(item["id"] == option for item in pending["options"]):
            return "bad_option"
        if eff["op"] == "option":
            _push(state, *eff.get("cases", {}).get(option, []))
        elif eff["op"] == "storehouse":
            amounts = {"twig": 3, "resin": 2, "pebble": 1, "berry": 2}
            slot = _slot_by_uid(state["players"][pid], int(eff["slot"]))
            if slot is not None:
                slot["store"][option] += amounts[option]
        elif eff["op"] == "clock_tower" and option == "use":
            _push(state, {"op": "clock_tower_pick", "pid": pid})
    elif kind == "player":
        chosen = action.get("player")
        if chosen not in pending["options"]:
            return "bad_player"
        if eff["op"] == "choose_opponent":
            _push(state, {**eff["then"], "to": chosen})
        elif eff["op"] == "give_one":
            _give_card_to(state, eff["card"], chosen)
        elif eff["op"] == "place_fool":
            _add_to_city(state, chosen, "fool")
    elif kind == "location":
        loc_id = action.get("location")
        if loc_id not in pending["options"]:
            return "bad_location"
        if eff["op"] == "copy_location":
            _push(state, *_location_ops(state, pid, loc_id), *eff.get("then", []))
        elif eff["op"] == "clock_tower_pick":
            slot = next(iter(_city_slots_with(state["players"][pid], "clock_tower")), None)
            if slot is not None:
                slot["tokens"] = max(0, slot["tokens"] - 1)
            _push(state, *_location_ops(state, pid, loc_id))
    elif kind == "production":
        owner = action.get("owner")
        card_id = action.get("card")
        match = next((item for item in pending["options"]
                      if item["owner"] == owner and item["card"] == card_id), None)
        if match is None:
            return "bad_production"
        _push(state, {"op": "run_production", "pid": pid, "owner": owner, "card": card_id, "uid": match["uid"],
                      "chain": pending.get("chain", [])})
    elif kind == "worker":
        uid = action.get("worker")
        if not any(item["uid"] == uid for item in pending["items"]):
            return "bad_worker"
        if eff["op"] == "move_worker":
            _push(state, {"op": "move_worker_to", "pid": pid, "uid": uid})
        elif eff["op"] == "return_worker":
            player = state["players"][pid]
            player["deployed"] = [entry for entry in player["deployed"] if entry["uid"] != uid]
    elif kind == "target":
        target = action.get("target")
        if not isinstance(target, dict) or not any(
            item["kind"] == target.get("kind") and item["id"] == target.get("id")
            and (item.get("owner") or pid) == (target.get("owner") or pid)
            for item in pending["items"]
        ):
            return "bad_target"
        player = state["players"][pid]
        player["deployed"] = [entry for entry in player["deployed"] if entry["uid"] != eff["uid"]]
        error = _place_on_target(state, pid, target, ignore_workers=True)
        if error:
            return error
    else:
        return "bad_choice"
    if error:
        return error
    state["pending"] = None
    return None


def _resolve_resources(state: Dict, pid: str, action: Dict, rng) -> Optional[str]:
    pending = state["pending"]
    eff = pending["effect"]
    chosen = {res: int((action.get("resources") or {}).get(res, 0)) for res in RESOURCES}
    if any(amount < 0 for amount in chosen.values()):
        return "bad_resources"
    total = sum(chosen.values())
    if total < pending["min"] or total > pending["max"]:
        return "bad_count"
    allowed = pending.get("resources") or list(RESOURCES)
    if any(chosen[res] > 0 and res not in allowed for res in RESOURCES):
        return "bad_resource"
    player = state["players"][pid]
    if pending.get("to_spend"):
        for res, amount in chosen.items():
            if amount > player["resources"][res]:
                return "not_enough_resources"
        _resolve_pay_any(state, pid, eff, chosen, rng)
        return None
    for res, amount in chosen.items():
        player["resources"][res] += amount
    return None


def _resolve_cards(state: Dict, pid: str, action: Dict, rng) -> Optional[str]:
    pending = state["pending"]
    eff = pending["effect"]
    source = pending["source"]
    player = state["players"][pid]
    if source == "city":
        uids = [int(uid) for uid in (action.get("uids") or [])]
        allowed = {item["uid"] for item in pending["items"]}
        if len(uids) != len(set(uids)) or any(uid not in allowed for uid in uids):
            return "bad_cards"
        if len(uids) < pending["min"] or len(uids) > pending["max"]:
            return "bad_count"
        _resolve_discard_city(state, pid, eff, uids, rng)
        return None
    cards = list(action.get("cards") or [])
    remaining = [item["card"] for item in pending["items"]]
    for card_id in cards:
        if card_id not in remaining:
            return "bad_cards"
        remaining.remove(card_id)
    if len(cards) < pending["min"] or len(cards) > pending["max"]:
        return "bad_count"
    op = eff["op"]
    if op == "discard_hand":
        _resolve_discard_hand(state, pid, eff, cards, rng)
    elif op == "give_cards":
        for card_id in cards:
            if card_id in player["hand"]:
                player["hand"].remove(card_id)
                _give_card_to(state, card_id, eff["to"])
        _push(state, *eff.get("then", []))
    elif op == "draw_meadow":
        for card_id in cards:
            if card_id in state["meadow"]:
                state["meadow"].remove(card_id)
                player["hand"].append(card_id)
        _replenish_meadow(state, rng)
        if eff.get("then_play_drawn") and cards:
            _push(state, {"op": "play_card", "pid": pid, "sources": ["hand"], "only": list(cards),
                          "discount": {"kind": "forest"}, "optional": True,
                          "title": _title("可少付 1 个任意资源打出其中 1 张", "You may play one of them for 1 fewer resource")})
        _push(state, *eff.get("then", []))
    elif op == "discard_meadow":
        for card_id in cards:
            if card_id in state["meadow"]:
                state["meadow"].remove(card_id)
                state["discard"].append(card_id)
        _replenish_meadow(state, rng)
        _push(state, *eff.get("then", []))
    elif op == "teacher":
        drawn = list(eff.get("drawn") or [])
        keep = cards[0]
        if keep in drawn:
            drawn.remove(keep)
        player["hand"].append(keep)
        for card_id in drawn:
            _push(state, {"op": "give_one", "pid": pid, "card": card_id})
    elif op == "journey":
        for card_id in cards:
            if card_id in player["hand"]:
                player["hand"].remove(card_id)
                state["discard"].append(card_id)
        player["journey"] += int(eff.get("points", 0))
    elif op == "scrolls":
        revealed = list(eff.get("revealed") or [])
        stash = state["events"][eff["event"]]["stashed"]["cards"]
        for card_id in cards:
            if card_id in revealed:
                revealed.remove(card_id)
                stash.append(card_id)
        for card_id in revealed:
            if len(player["hand"]) < HAND_LIMIT:
                player["hand"].append(card_id)
            else:
                state["discard"].append(card_id)
    return None


def _resolve_play(state: Dict, pid: str, action: Dict, rng) -> Optional[str]:
    pending = state["pending"]
    eff = pending["effect"]
    if action.get("choice") == "skip":
        if not pending.get("optional", True):
            return "cannot_skip"
        _after_effect_play(state, eff, None)
        return None
    card_id = action.get("card")
    source = action.get("source")
    if not any(item["card"] == card_id and item["source"] == source for item in pending["items"]):
        return "bad_card"
    card = CARDS[card_id]
    player = state["players"][pid]
    discount = None
    paid: Dict[str, int] = {}
    if not pending.get("free"):
        payment = action.get("payment") or {}
        paid = payment.get("resources") or {}
        allowed = [pending.get("discount"), None]
        wanted = payment.get("discount", pending.get("discount"))
        if not any(_discount_matches(option, wanted) for option in allowed):
            return "bad_discount"
        discount = wanted
        error = _validate_payment(state, pid, card, discount, paid)
        if error:
            return error
    if source == "hand":
        if card_id not in player["hand"]:
            return "bad_card"
        player["hand"].remove(card_id)
    elif source == "meadow":
        if card_id not in state["meadow"]:
            return "bad_card"
        state["meadow"].remove(card_id)
        _replenish_meadow(state, rng)
    elif source == "revealed":
        if card_id not in (eff.get("revealed") or []):
            return "bad_card"
        eff["revealed"].remove(card_id)
    else:
        return "bad_source"
    if not pending.get("free"):
        _apply_payment(state, pid, discount, paid)
    _place_card(state, pid, card_id, rng)
    _after_effect_play(state, eff, card_id)
    return None


# ---------------------------------------------------------------------------
# Turn flow and main actions
# ---------------------------------------------------------------------------

def _advance_turn(state: Dict, rng) -> None:
    order = state["order"]
    count = len(order)
    index = state["turn_index"]
    for _ in range(count):
        index = (index + 1) % count
        if not state["players"][order[index]]["finished"]:
            state["turn_index"] = index
            state["current"] = order[index]
            state["turn"] += 1
            return
    state["current"] = None
    _finish_game(state)


def _do_place_worker(state: Dict, pid: str, action: Dict) -> Optional[str]:
    target = action.get("target")
    if not isinstance(target, dict):
        return "bad_target"
    error = _place_on_target(state, pid, target, ignore_workers=False)
    if error:
        return error
    zh_name = en_name = target["id"]
    if target["kind"] == "destination":
        owner = target.get("owner") or pid
        slot = _slot_by_uid(state["players"][owner], int(target["id"]))
        if slot:
            zh_name = CARDS[slot["cards"][0]]["name"]["zh"]
            en_name = CARDS[slot["cards"][0]]["name"]["en"]
    elif target["kind"] == "location":
        zh_name = LOCATIONS[zh_name]["name"]["zh"]
        en_name = LOCATIONS[en_name]["name"]["en"]
    elif target["kind"] == "event":
        zh_name = EVENTS[zh_name]["name"]["zh"]
        en_name = EVENTS[en_name]["name"]["en"]
    _log(state, pid, f"派工人前往 {zh_name}", f"placed a worker on {en_name}")
    return None


def _do_play_card(state: Dict, pid: str, action: Dict, rng) -> Optional[str]:
    source = action.get("source")
    card_id = action.get("card")
    player = state["players"][pid]
    if source == "hand":
        if card_id not in player["hand"]:
            return "card_not_in_hand"
    elif source == "meadow":
        if card_id not in state["meadow"]:
            return "card_not_in_meadow"
    else:
        return "bad_source"
    if not _can_add_to_city(state, pid, card_id):
        return "cannot_add_to_city"
    card = CARDS[card_id]
    payment = action.get("payment") or {}
    paid = payment.get("resources") or {}
    discount = payment.get("discount")
    if not any(_discount_matches(option, discount) for option in _payment_options(state, pid, card_id, source)):
        return "bad_discount"
    error = _validate_payment(state, pid, card, discount, paid)
    if error:
        return error
    if source == "hand":
        player["hand"].remove(card_id)
    else:
        state["meadow"].remove(card_id)
        _replenish_meadow(state, rng)
    _apply_payment(state, pid, discount, paid)
    _place_card(state, pid, card_id, rng)
    _log(state, pid, f"打出 {card['name']['zh']}", f"played {card['name']['en']}")
    return None


def _do_prepare(state: Dict, pid: str) -> Optional[str]:
    player = state["players"][pid]
    if _workers_available(player) > 0:
        return "workers_remain"
    if player["season"] == "autumn":
        return "already_autumn"
    if not state["queue"]:
        _push(state, {"op": "prepare_season", "pid": pid})
    slot = next(iter(_city_slots_with(player, "clock_tower")), None)
    if slot is not None and slot["tokens"] > 0 and _clock_tower_locations(state, pid):
        state["queue"].insert(0, {"op": "clock_tower", "pid": pid})
    _log(state, pid, "准备换季", "prepared for the next season")
    return None


def _apply(state: Dict, pid: str, action: Dict, rng) -> Optional[str]:
    kind = action["type"]
    if kind == "confirm_end":
        if state["phase"] != "final_review":
            return "not_available"
        if pid in state["ready"]:
            return "already_confirmed"
        state["ready"].append(pid)
        if all(other in state["ready"] for other in state["order"]):
            state["phase"] = "game_over"
            state["game_over"] = True
        return None
    if state["phase"] != "play":
        return "game_over"
    if state["pending"] is not None:
        if kind != "choose":
            return "pending_choice"
        error = _resolve_choice(state, pid, action, rng)
        if error:
            return error
        _pump(state, rng)
        return None
    if state["current"] != pid:
        return "not_your_turn"
    if kind == "place_worker":
        error = _do_place_worker(state, pid, action)
    elif kind == "play_card":
        error = _do_play_card(state, pid, action, rng)
    elif kind == "prepare":
        error = _do_prepare(state, pid)
    elif kind == "finish":
        if state["players"][pid]["season"] != "autumn":
            return "not_in_autumn"
        state["players"][pid]["finished"] = True
        _log(state, pid, "结束本局", "finished the game")
        error = None
    else:
        return "bad_action"
    if error:
        return error
    state["advance"] = True
    _pump(state, rng)
    return None


# ---------------------------------------------------------------------------
# Scoring
# ---------------------------------------------------------------------------

def _prosperity_bonus(state: Dict, pid: str, card_id: str) -> int:
    player = state["players"][pid]
    ids = _city_card_ids(player)
    if card_id == "architect":
        return min(6, player["resources"]["resin"] + player["resources"]["pebble"])
    if card_id == "castle":
        return sum(1 for cid in ids if CARDS[cid]["kind"] == "construction" and not CARDS[cid]["unique"])
    if card_id == "ever_tree":
        return sum(1 for cid in ids if CARDS[cid]["type"] == "prosperity")
    if card_id == "king":
        basic = sum(1 for event_id in player["events"] if EVENTS[event_id]["kind"] == "basic")
        return basic + 2 * (len(player["events"]) - basic)
    if card_id == "palace":
        return sum(1 for cid in ids if CARDS[cid]["kind"] == "construction" and CARDS[cid]["unique"])
    if card_id == "school":
        return sum(1 for cid in ids if CARDS[cid]["kind"] == "critter" and not CARDS[cid]["unique"])
    if card_id == "theatre":
        return sum(1 for cid in ids if CARDS[cid]["kind"] == "critter" and CARDS[cid]["unique"])
    if card_id == "wife":
        slot = next((item for item in player["city"] if "wife" in item["cards"]), None)
        return 3 if slot and "husband" in slot["cards"] else 0
    return 0


def _workers_on_card(state: Dict, pid: str, card_id: str) -> int:
    player = state["players"][pid]
    total = 0
    for slot in player["city"]:
        if slot["cards"] == [card_id]:
            total += len(_dest_workers(state, pid, slot["uid"]))
    return total


def _event_points(state: Dict, pid: str, event_id: str) -> int:
    base = int(EVENTS[event_id]["vp"])
    stash = state["events"][event_id]["stashed"]
    resources = stash["resources"]
    cards = len(stash["cards"])
    player = state["players"][pid]
    if event_id == "ev_marketing":
        return base + 2 * sum(resources.values())
    if event_id == "ev_fireworks":
        return base + 2 * resources.get("twig", 0)
    if event_id == "ev_scrolls":
        return base + cards
    if event_id == "ev_acorn":
        return base + 3 * cards
    if event_id == "ev_doctor":
        return base + 3 * sum(_pairs_in_city(other) for other in state["players"].values())
    if event_id == "ev_scholars":
        return base + 2 * cards
    if event_id == "ev_miscreants":
        return base + 3 * sum(len(slot["prisoners"]) for slot in player["city"])
    if event_id == "ev_pilgrims":
        return base + 3 * _workers_on_card(state, pid, "monastery")
    if event_id == "ev_performer":
        return base + 2 * resources.get("berry", 0)
    if event_id == "ev_chapel":
        return base + 2 * sum(item["tokens"] for item in _city_slots_with(player, "chapel"))
    if event_id == "ev_fallen":
        return base + 3 * _workers_on_card(state, pid, "cemetery")
    if event_id == "ev_management":
        return base + resources.get("berry", 0) + resources.get("twig", 0) + 2 * (
            resources.get("resin", 0) + resources.get("pebble", 0))
    return base


def _score_player(state: Dict, pid: str) -> Dict:
    player = state["players"][pid]
    base = sum(int(CARDS[card_id]["vp"]) for card_id in _city_card_ids(player))
    tokens = player["points"] + sum(slot["tokens"] for slot in player["city"])
    prosperity = 0
    prosperity_lines: List[Dict] = []
    for slot in player["city"]:
        for card_id in slot["cards"]:
            if CARDS[card_id]["type"] == "prosperity":
                bonus = _prosperity_bonus(state, pid, card_id)
                prosperity_lines.append({"card": card_id, "points": bonus})
                prosperity += bonus
    event_lines = [{"event": event_id, "points": _event_points(state, pid, event_id)} for event_id in player["events"]]
    events = sum(line["points"] for line in event_lines)
    journey = int(player["journey"])
    return {
        "player_id": pid,
        "name": _name(state, pid),
        "base": base,
        "tokens": tokens,
        "prosperity": prosperity,
        "prosperity_lines": prosperity_lines,
        "journey": journey,
        "events": events,
        "event_lines": event_lines,
        "total": base + tokens + prosperity + journey + events,
        "event_count": len(player["events"]),
        "resources_left": sum(player["resources"].values()),
        "cards": len(_city_card_ids(player)),
    }


def _finish_game(state: Dict) -> None:
    if state["phase"] != "play":
        return
    scores = [_score_player(state, pid) for pid in state["order"]]
    scores.sort(key=lambda row: (-row["total"], -row["event_count"], -row["resources_left"], row["player_id"]))
    for rank, row in enumerate(scores, start=1):
        row["rank"] = rank
    best = scores[0]
    winners = [row["player_id"] for row in scores
               if row["total"] == best["total"] and row["event_count"] == best["event_count"]
               and row["resources_left"] == best["resources_left"]]
    state["final"] = {"scores": scores, "winners": winners,
                      "tiebreak": len({row["total"] for row in scores}) < len(scores)}
    state["winners"] = winners
    state["phase"] = "final_review"
    state["ready"] = []
    state["pending"] = None
    state["queue"] = []
    _log(state, None, "所有玩家都已结束，进入终局计分", "Everyone has finished. Final scoring begins.")


# ---------------------------------------------------------------------------
# Game class
# ---------------------------------------------------------------------------

def _new_player() -> Dict:
    return {
        "resources": _res(),
        "points": 0,
        "workers_total": SEASON_WORKERS["winter"],
        "deployed": [],
        "hand": [],
        "city": [],
        "season": "winter",
        "finished": False,
        "events": [],
        "journey": 0,
    }


class EverdellGame:
    game_id = "everdell"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 1
    max_players = 4
    supported_player_counts = (1, 2, 3, 4)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        seed = config.get("seed")
        rng = random.Random(seed) if isinstance(seed, int) and not isinstance(seed, bool) else random
        meta = [dict(player) for player in players]
        order = [player["player_id"] for player in sorted(meta, key=lambda item: item.get("seat", 0))]
        if not 1 <= len(order) <= 4:
            raise ValueError("Everdell supports 1 to 4 players")
        deck: List[str] = []
        for card in DATA["cards"]:
            deck.extend([card["id"]] * int(card["copies"]))
        rng.shuffle(deck)
        forest = rng.sample(FOREST_IDS, FOREST_BY_PLAYERS.get(len(order), 4))
        specials = rng.sample(SPECIAL_EVENT_IDS, 4)
        locations = BASIC_LOCATION_IDS + ["loc_haven"] + list(JOURNEY_VP) + forest
        events = {event_id: {"owner": None, "stashed": {"resources": _res(), "cards": []}}
                  for event_id in BASIC_EVENT_IDS + specials}
        first = rng.choice(order)
        state = {
            "game_id": "everdell",
            "config": {"seed": seed},
            "seed": seed,
            "step": 0,
            "phase": "play",
            "turn": 1,
            "player_meta": meta,
            "order": order,
            "first_player": first,
            "turn_index": order.index(first),
            "current": first,
            "next_uid": 1,
            "deck": deck,
            "discard": [],
            "meadow": [],
            "locations": locations,
            "forest": forest,
            "events": events,
            "players": {pid: _new_player() for pid in order},
            "pending": None,
            "queue": [],
            "advance": False,
            "log": [],
            "final": None,
            "ready": [],
            "winners": [],
            "game_over": False,
        }
        for index, pid in enumerate(order):
            _draw_to_hand(state, pid, START_HANDS[min(index, len(START_HANDS) - 1)], rng)
        _replenish_meadow(state, rng)
        _log(state, None, "新的一局开始了", "A new year begins")
        return state

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        if state["phase"] != "play":
            return None
        if state["pending"] is not None:
            return state["pending"]["player"]
        return state["current"]

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["phase"] == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if state["phase"] == "game_over":
            return []
        if state["pending"] is not None:
            return ["choose"] if state["pending"]["player"] == player_id else []
        if state["current"] != player_id:
            return []
        player = state["players"][player_id]
        actions: List[str] = []
        if _workers_available(player) > 0 and any(
            _visit_error(state, player_id, target) is None for target in _all_targets(state, player_id)
        ):
            actions.append("place_worker")
        if any(_card_playable(state, player_id, card_id, "hand") for card_id in set(player["hand"])) or any(
            _card_playable(state, player_id, card_id, "meadow") for card_id in set(state["meadow"])
        ):
            actions.append("play_card")
        if _workers_available(player) == 0 and player["season"] != "autumn":
            actions.append("prepare")
        if player["season"] == "autumn":
            actions.append("finish")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng=None):
        rng = rng or random
        if not isinstance(action, dict) or not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action"
        if action["step"] != state["step"] or player_id not in state["players"]:
            return [], "This decision is no longer available"
        candidate = copy.deepcopy(state)
        error = _apply(candidate, player_id, action, rng)
        if error:
            return [], error
        candidate["step"] += 1
        state.clear()
        state.update(candidate)
        return [], None

    @staticmethod
    def _pending_view(state: Dict, viewer_id: str) -> Optional[Dict]:
        pending = state["pending"]
        if pending is None:
            return None
        view = {key: copy.deepcopy(value) for key, value in pending.items() if key != "effect"}
        view["for_you"] = pending["player"] == viewer_id
        if pending["kind"] == "play":
            # Tell the client what each card would cost under this effect, so it
            # can show the price and send a matching payment.
            pid = pending["player"]
            free = bool(pending.get("free"))
            base = pending.get("discount")
            for item in view["items"]:
                if free:
                    item["options"] = [{"discount": base, "payment": _res()}]
                    continue
                card = CARDS[item["card"]]
                options: List[Dict] = []
                seen: List[Optional[Dict]] = []
                for discount in (base, None):
                    if any(_discount_matches(discount, other) for other in seen):
                        continue
                    seen.append(discount)
                    if not _can_pay(state, pid, card, discount):
                        continue
                    payment = _auto_payment(state, pid, card, discount)
                    if payment is not None:
                        options.append({"discount": discount, "payment": payment})
                item["options"] = options
        if not view["for_you"]:
            # Others may see that a choice is pending, never the cards it
            # involves (hand cards, revealed cards, payment details).
            if isinstance(view.get("items"), list) and view["items"]:
                view["items_hidden"] = len(view["items"])
            view.pop("items", None)
            view.pop("revealed", None)
        return view

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        player = state["players"].get(viewer_id)
        my_turn = state["phase"] == "play" and state["current"] == viewer_id and state["pending"] is None
        meadow_info = [_play_options_view(state, viewer_id, card_id, "meadow") for card_id in state["meadow"]] \
            if player is not None else []
        hand_info = [_play_options_view(state, viewer_id, card_id, "hand") for card_id in player["hand"]] \
            if player is not None else []
        visits: List[Dict] = []
        if my_turn and player is not None:
            for target in _all_targets(state, viewer_id):
                error = _visit_error(state, viewer_id, target)
                visits.append({"target": target, "ok": error is None, "reason": error})
        players = []
        for meta in state["player_meta"]:
            pid = meta["player_id"]
            if pid not in state["players"]:
                continue
            row = EverdellGame._player_view(state, pid, meta, viewer_id)
            players.append(row)
        return {
            "game_id": state["game_id"],
            "step": state["step"],
            "phase": state["phase"],
            "turn": state["turn"],
            "current": state["current"],
            "order": list(state["order"]),
            "first_player": state["first_player"],
            "you": viewer_id,
            "meadow": list(state["meadow"]),
            "meadow_info": meadow_info,
            "hand_info": hand_info,
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "locations": [
                {"id": loc_id, "workers": _location_workers(state, loc_id),
                 "spots": (2 if len(state["order"]) >= 4 and LOCATIONS[loc_id]["group"] == "forest" else 1)}
                for loc_id in state["locations"]
            ],
            "events": [
                {"id": event_id, "owner": slot["owner"], "stashed": copy.deepcopy(slot["stashed"]),
                 "worker": next((entry["uid"] for other in state["order"]
                                 for entry in state["players"][other]["deployed"]
                                 if entry["kind"] == "event" and entry["id"] == event_id), None)}
                for event_id, slot in state["events"].items()
            ],
            "players": players,
            "pending": EverdellGame._pending_view(state, viewer_id),
            "legal_actions": EverdellGame.get_legal_actions(state, viewer_id),
            "visits": visits,
            "log": copy.deepcopy(state["log"][-80:]),
            "final": copy.deepcopy(state["final"]),
            "ready": list(state["ready"]),
            "winners": list(state["winners"]),
            "game_over": state["game_over"],
            "static": {
                "cards": copy.deepcopy(DATA["cards"]),
                "locations": copy.deepcopy(DATA["locations"]),
                "events": copy.deepcopy(DATA["events"]),
                "resources": list(RESOURCES),
                "res_labels": copy.deepcopy(RES_LABEL),
                "seasons": list(SEASONS),
                "season_workers": dict(SEASON_WORKERS),
                "season_bonus": copy.deepcopy(SEASON_BONUS),
                "hand_limit": HAND_LIMIT,
                "city_limit": CITY_LIMIT,
                "journey_vp": dict(JOURNEY_VP),
                "free_via": copy.deepcopy(FREE_VIA),
                "type_labels": copy.deepcopy(DATA["type_labels"]),
                "kind_labels": copy.deepcopy(DATA["kind_labels"]),
                "resource_labels": copy.deepcopy(DATA["resource_labels"]),
            },
        }

    @staticmethod
    def _player_view(state: Dict, pid: str, meta: Dict, viewer_id: str) -> Dict:
        player = state["players"][pid]
        row = {
            "player_id": pid,
            "name": meta.get("name", pid),
            "seat": meta.get("seat", 0),
            "is_bot": bool(meta.get("is_bot")),
            "season": player["season"],
            "finished": player["finished"],
            "resources": dict(player["resources"]),
            "points": player["points"],
            "card_tokens": sum(slot["tokens"] for slot in player["city"]),
            "workers_total": player["workers_total"],
            "workers_available": _workers_available(player),
            "deployed": copy.deepcopy(player["deployed"]),
            "hand_count": len(player["hand"]),
            "city": copy.deepcopy(player["city"]),
            "spaces": _city_spaces(player),
            "events": list(player["events"]),
            "journey": player["journey"],
            "score_now": _score_player(state, pid)["total"],
        }
        if pid == viewer_id:
            row["hand"] = list(player["hand"])
        return row

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        if bot_id not in state["players"]:
            return None
        if state["phase"] == "final_review":
            return {"type": "confirm_end", "step": state["step"]}
        if state["phase"] != "play":
            return None
        if state["pending"] is not None:
            if state["pending"]["player"] != bot_id:
                return None
            return _bot_answer(state, bot_id)
        if state["current"] != bot_id:
            return None
        return _bot_main(state, bot_id)

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)


# ---------------------------------------------------------------------------
# Heuristic bot
# ---------------------------------------------------------------------------

RES_VALUE = {"twig": 1.0, "resin": 1.6, "pebble": 2.6, "berry": 1.2}
CARD_VALUE = 1.2
POINT_VALUE = 1.6
PLAY_BONUS = 3.5
DESTINATION_VALUE = {
    "queen": 4.0, "inn": 3.5, "university": 3.0, "lookout": 3.0,
    "post_office": 2.5, "chapel": 1.5, "cemetery": 2.5, "monastery": 2.0, "storehouse": 1.0,
}


def _bot_res_weights(state: Dict, pid: str) -> Dict[str, float]:
    """Resource values scaled by what the bot still needs to pay for cheap cards."""
    player = state["players"][pid]
    need = {res: 0 for res in RESOURCES}
    pool = list(dict.fromkeys(list(player["hand"]) + list(state["meadow"])))
    pool.sort(key=lambda card_id: sum(int(CARDS[card_id]["cost"].get(res, 0)) for res in RESOURCES))
    for card_id in pool[:6]:
        if not _can_add_to_city(state, pid, card_id):
            continue
        cost = CARDS[card_id]["cost"]
        for res in RESOURCES:
            need[res] += max(0, int(cost.get(res, 0)) - player["resources"][res])
    return {res: RES_VALUE[res] * (1.0 + 0.3 * min(need[res], 4)) for res in RESOURCES}


def _bot_card_value(state: Dict, pid: str) -> float:
    hand = len(state["players"][pid]["hand"])
    if hand >= HAND_LIMIT:
        return 0.0
    if hand >= HAND_LIMIT - 1:
        return 0.5
    if hand >= HAND_LIMIT - 2:
        return 0.9
    return CARD_VALUE


def _bot_card_score(state: Dict, pid: str, card_id: str, source: str) -> Optional[float]:
    if not _card_playable(state, pid, card_id, source):
        return None
    player = state["players"][pid]
    card = CARDS[card_id]
    season_index = SEASONS.index(player["season"])
    score = float(card["vp"]) + PLAY_BONUS
    ctype = card["type"]
    if ctype == "production":
        score += 3.0 - 0.6 * season_index
    elif ctype == "governance":
        score += 2.5 - 0.7 * season_index
    elif ctype == "destination":
        score += 2.0 - 0.5 * season_index
    elif ctype == "prosperity":
        score += 1.0 + 1.2 * season_index
    else:
        score += 1.2
    for event_id, slot in state["events"].items():
        if slot["owner"] is not None:
            continue
        required = EVENTS[event_id]["requires"].get("cards") or []
        if card_id in required:
            have = sum(1 for other in required if _has_city(player, other))
            score += 1.5 + 3.0 * (have / max(1, len(required)))
    if any(option and option.get("kind") == "chain"
           for option in _payment_options(state, pid, card_id, source)):
        score += 1.0
    if _city_spaces(player) >= CITY_LIMIT - 2 and ctype != "prosperity":
        score -= 2.0
    return score


def _bot_visit_score(state: Dict, pid: str, target: Dict) -> float:
    kind = target["kind"]
    target_id = target["id"]
    if kind == "event":
        event = EVENTS[target_id]
        return 5.0 + float(event["vp"]) + (2.0 if event["vp"] == 0 else 0.0)
    if kind == "destination":
        owner = target.get("owner") or pid
        slot = _slot_by_uid(state["players"][owner], int(target_id))
        if slot is None:
            return 0.0
        card_id = slot["cards"][0]
        value = DESTINATION_VALUE.get(card_id, 2.0)
        if card_id == "storehouse":
            value += 1.2 * sum(slot["store"].values())
        if card_id == "cemetery" and state["players"][pid]["season"] == "autumn":
            value += 1.5
        if owner != pid:
            value -= 0.5
        return value
    loc = LOCATIONS[target_id]
    weights = _bot_res_weights(state, pid)
    card_value = _bot_card_value(state, pid)
    if loc["group"] == "journey":
        return float(JOURNEY_VP[target_id]) * 0.9
    if target_id == "loc_haven":
        return 1.5
    if target_id == "for_any2":
        return 1.8 * max(weights.values())
    if target_id == "for_cards2_any":
        return 2 * card_value + max(weights.values())
    if target_id == "for_discard_draw":
        return 2.0
    if target_id == "for_copy_basic":
        return 3.2 + card_value
    if target_id == "for_meadow_play":
        return 2.0 + 2 * card_value
    gain = loc.get("gain") or {}
    return (sum(weights.get(res, 0.0) * amount for res, amount in gain.items() if res in RES_VALUE)
            + card_value * gain.get("cards", 0) + POINT_VALUE * gain.get("points", 0))


def _bot_play_action(state: Dict, pid: str, source: str, card_id: str) -> Optional[Dict]:
    card = CARDS[card_id]
    options = _payment_options(state, pid, card_id, source)
    chain = [option for option in options if option and option.get("kind") == "chain"]
    ordered = chain + [None]
    ordered += [option for option in options if option and option.get("kind") == "judge"]
    ordered += [option for option in options if option and option.get("kind") in ("crane", "innkeeper")]
    ordered += [option for option in options if option and option.get("kind") == "dungeon"]
    for option in ordered:
        if not _can_pay(state, pid, card, option):
            continue
        paid = _auto_payment(state, pid, card, option)
        if paid is None:
            continue
        return {"type": "play_card", "step": state["step"], "source": source, "card": card_id,
                "payment": {"resources": paid, "discount": option}}
    return None


def _bot_main(state: Dict, pid: str) -> Optional[Dict]:
    player = state["players"][pid]
    best_play = None
    for source, pool in (("hand", player["hand"]), ("meadow", state["meadow"])):
        for card_id in sorted(set(pool)):
            score = _bot_card_score(state, pid, card_id, source)
            if score is None:
                continue
            if best_play is None or score > best_play[0]:
                best_play = (score, source, card_id)
    best_visit = None
    if _workers_available(player) > 0:
        for target in _all_targets(state, pid):
            if _visit_error(state, pid, target) is not None:
                continue
            score = _bot_visit_score(state, pid, target)
            if best_visit is None or score > best_visit[0]:
                best_visit = (score, target)
    if best_play and (not best_visit or best_play[0] >= best_visit[0]):
        action = _bot_play_action(state, pid, best_play[1], best_play[2])
        if action is not None:
            return action
    if best_visit:
        return {"type": "place_worker", "step": state["step"], "target": best_visit[1]}
    if _workers_available(player) == 0 and player["season"] != "autumn":
        return {"type": "prepare", "step": state["step"]}
    return {"type": "finish", "step": state["step"]}


def _bot_card_keep_value(card_id: str) -> float:
    card = CARDS[card_id]
    return float(card["vp"]) + (2.0 if card["type"] == "production" else 1.0)


def _bot_answer(state: Dict, pid: str) -> Optional[Dict]:
    pending = state["pending"]
    kind = pending["kind"]
    base = {"type": "choose", "step": state["step"]}
    player = state["players"][pid]
    if kind == "resources":
        chosen = _res()
        allowed = pending.get("resources") or list(RESOURCES)
        if pending.get("to_spend"):
            eff = pending["effect"]
            reward = eff.get("reward")
            if reward in ("points", "stash") or (reward == "give" and eff.get("per")):
                want = pending["max"]
            elif reward == "trade":
                want = min(pending["max"], 2)
            else:
                want = pending["min"]
            want = max(pending["min"], min(want, pending["max"]))
            remaining = want
            for res in sorted(allowed, key=lambda item: player["resources"][item], reverse=True):
                take = min(remaining, player["resources"][res])
                chosen[res] = take
                remaining -= take
            if remaining > 0:
                chosen = _res()
        else:
            weights = _bot_res_weights(state, pid)
            counts = {res: player["resources"][res] for res in RESOURCES}
            for _ in range(pending["max"]):
                best = min(allowed, key=lambda res: counts[res] / weights[res])
                chosen[best] += 1
                counts[best] += 1
        return {**base, "choice": "resources", "resources": chosen}
    if kind == "cards":
        source = pending["source"]
        eff = pending["effect"]
        items = pending["items"]
        if source == "city":
            ranked = sorted(items, key=lambda item: _bot_card_keep_value(item["card"]))
            count = pending["min"] if eff.get("op") == "discard_city" and eff.get("min") else pending["max"]
            count = max(pending["min"], min(count, pending["max"]))
            return {**base, "choice": "cards", "uids": [item["uid"] for item in ranked[:count]]}
        ranked = sorted(items, key=lambda item: _bot_card_keep_value(item["card"]))
        op = eff["op"]
        if op == "draw_meadow" or (source == "revealed" and op == "teacher"):
            count = pending["max"]
            chosen = [item["card"] for item in reversed(ranked)][:count]
        elif op == "scrolls":
            space = HAND_LIMIT - len(player["hand"])
            chosen = [item["card"] for item in ranked][:max(0, len(items) - space)]
        elif op == "give_cards":
            chosen = [item["card"] for item in ranked][:pending["min"]]
        elif op == "discard_hand" and eff.get("reward") == "haven":
            pairs = min(pending["max"], len(items)) // 2
            chosen = [item["card"] for item in ranked][:pairs * 2]
        elif op == "discard_hand" and eff.get("reward") in ("points", "draw2"):
            chosen = [item["card"] for item in ranked][:pending["max"]]
        elif op == "discard_hand" and eff.get("event"):
            chosen = [item["card"] for item in ranked][:pending["max"]]
        else:
            chosen = [item["card"] for item in ranked][:pending["min"]]
        if len(chosen) < pending["min"]:
            chosen = [item["card"] for item in ranked][:pending["min"]]
        return {**base, "choice": "cards", "cards": chosen}
    if kind == "option":
        eff = pending["effect"]
        ids = [item["id"] for item in pending["options"]]
        if eff["op"] == "storehouse":
            pick = "resin" if "resin" in ids else ids[0]
        elif eff["op"] == "clock_tower":
            pick = "use"
        elif eff["op"] == "option" and "deck" in ids:
            pick = "deck"
        elif eff["op"] == "option" and "pebble" in ids:
            pick = "pebble" if player["resources"]["pebble"] < 2 else "resin"
        else:
            pick = ids[0]
        return {**base, "choice": "option", "option": pick}
    if kind == "play":
        items = pending["items"]
        if pending.get("free"):
            best = max(items, key=lambda item: _bot_card_score(state, pid, item["card"], item["source"]) or 0.0)
            return {**base, "choice": "play", "card": best["card"], "source": best["source"],
                    "payment": {"resources": _res()}}
        ranked = sorted(items, key=lambda item: _bot_card_score(state, pid, item["card"], item["source"]) or 0.0,
                        reverse=True)
        for item in ranked:
            card = CARDS[item["card"]]
            for discount in (pending.get("discount"), None):
                if not _can_pay(state, pid, card, discount):
                    continue
                paid = _auto_payment(state, pid, card, discount)
                if paid is None:
                    continue
                return {**base, "choice": "play", "card": item["card"], "source": item["source"],
                        "payment": {"resources": paid, "discount": discount}}
        return {**base, "choice": "skip"}
    if kind == "player":
        return {**base, "choice": "player", "player": pending["options"][0]}
    if kind == "location":
        best = max(pending["options"], key=lambda loc_id: _bot_visit_score(state, pid, {"kind": "location", "id": loc_id}))
        return {**base, "choice": "location", "location": best}
    if kind == "production":
        best = max(pending["options"], key=lambda item: _bot_card_keep_value(item["card"]))
        return {**base, "choice": "production", "owner": best["owner"], "card": best["card"]}
    if kind == "worker":
        return {**base, "choice": "worker", "worker": pending["items"][0]["uid"]}
    if kind == "target":
        best = max(pending["items"], key=lambda target: _bot_visit_score(state, pid, target))
        return {**base, "choice": "target", "target": best}
    return None


game_id = EverdellGame.game_id
min_players = EverdellGame.min_players
max_players = EverdellGame.max_players
supported_player_counts = EverdellGame.supported_player_counts
