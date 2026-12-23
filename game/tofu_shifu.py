"""Tofu Shifu / 豆腐大师 — worker placement + hand building for 2-4 players.

Rules come from the official printed rulebook (Ayi Boardgame Craft, 2024/2025)
and the designer's answers on BoardGameGeek. See designs/task273.md for the
full rule notes, the recorded interpretations, and the reconstructed card data.

Turn shape (state machine in ``state["stage"]``):

  move -> (upgrade | produce | seat_draw -> seat_place | serve | checkout |
           hire | set_objective | copy -> <copied action> | rest_buy -> rest_discard)
       -> after_action -> end_turn

Objectives can be completed as a free action at any point of a turn (at most one
Town Objective per turn). The game ends before the first player's next turn
once any player has completed the configured number of Objectives.
"""
from __future__ import annotations

import copy
import json
import os
import random
import secrets
from collections import Counter
from typing import Any, Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks

_DATA_PATH = os.path.join(os.path.dirname(__file__), "assets", "tofu_shifu", "cards.json")
with open(_DATA_PATH, encoding="utf-8") as _handle:
    DATA: Dict[str, Any] = json.load(_handle)

CARDS: List[Dict[str, Any]] = DATA["production_cards"]
CARD_BY_ID: Dict[int, Dict[str, Any]] = {card["id"]: card for card in CARDS}
TOWN: Dict[str, Dict[str, Any]] = {item["id"]: item for item in DATA["town_objectives"]}
PLAYER_OBJECTIVES: Dict[str, Dict[str, Any]] = {item["id"]: item for item in DATA["player_objectives"]}
CUSTOMERS: Dict[int, Dict[str, Any]] = {item["id"]: item for item in DATA["customer_tiles"]}
DISH_PRICE: Dict[str, int] = {key: value["price"] for key, value in DATA["dishes"].items()}

GAME_ID = "tofu_shifu"
DISHES: Tuple[str, ...] = ("soymilk", "silken", "tofu", "dried")
HATS: Tuple[str, ...] = ("chef", "waiter", "cashier", "master")

DEFAULT_TARGET = 8
HAND_LIMIT = 6
START_HAND = 4
MARKET_SIZE = 5
MARKET_PRICES: Tuple[int, ...] = (5, 4, 3, 2, 1)
TABLE_COUNT = 4
SEATS_PER_TABLE = 2
MAX_LANTERNS = 3
SEAT_BASE_DRAW = 2
SEAT_EXTRA_MAX = 3
START_COINS: Tuple[int, ...] = (1, 2, 2, 3)
LOG_LIMIT = 120

TOWN_SPACES: Tuple[str, ...] = (
    "upgrade", "produce", "seat", "serve", "checkout", "hire", "set_objective", "copy",
)
SPACES: Tuple[str, ...] = TOWN_SPACES + ("rest",)
SPACE_CAPACITY: Dict[str, int] = {
    "upgrade": 2, "produce": 2, "seat": 2, "serve": 2, "checkout": 2,
    "hire": 2, "set_objective": 2, "copy": 1,
}
SPACE_BASE_COST: Dict[str, Dict[str, int]] = {
    "upgrade": {"chef": 1},
    "produce": {"chef": 1},
    "seat": {"waiter": 1},
    "serve": {"waiter": 1},
    "checkout": {"cashier": 1},
    "hire": {"cashier": 1},
    "set_objective": {"master": 1},
    "copy": {"apprentice": 2},
}
STAGE_FOR_SPACE: Dict[str, str] = {
    "upgrade": "upgrade",
    "produce": "produce",
    "seat": "seat_draw",
    "serve": "serve",
    "checkout": "checkout",
    "hire": "hire",
    "set_objective": "set_objective",
    "copy": "copy",
    "rest": "rest_buy",
}
STAGE_ACTION: Dict[str, str] = {
    "move": "move",
    "upgrade": "upgrade",
    "produce": "produce",
    "seat_draw": "seat_draw",
    "seat_place": "seat_place",
    "serve": "serve",
    "checkout": "checkout",
    "hire": "hire",
    "set_objective": "set_objective",
    "copy": "copy",
    "rest_buy": "rest_buy",
    "rest_discard": "rest_discard",
    "after_action": "end_turn",
}
ACTION_TYPES: Tuple[str, ...] = tuple(dict.fromkeys(STAGE_ACTION.values())) + (
    "complete_objective", "skip_action", "confirm_end", "play_again",
)

_HAT_COUNTS = {
    "type": "object",
    "properties": {hat: {"type": "integer", "minimum": 0, "maximum": 20} for hat in HATS},
    "additionalProperties": False,
}
_DISH_COUNTS = {
    "type": "object",
    "properties": {dish: {"type": "integer", "minimum": 0, "maximum": 20} for dish in DISHES},
    "additionalProperties": False,
}
PAYMENT_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "tokens": _HAT_COUNTS,
        "bonus": _HAT_COUNTS,
        "cards": {"type": "array", "items": {"type": "integer", "minimum": 0}, "uniqueItems": True},
        "dishes": _DISH_COUNTS,
        "coins": {"type": "integer", "minimum": 0, "maximum": 99},
    },
    "additionalProperties": False,
}
ACTION_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "space": {"enum": list(SPACES)},
        "card": {"type": "integer", "minimum": 0, "maximum": len(CARDS) - 1},
        "index": {"type": "integer", "minimum": 0, "maximum": MARKET_SIZE - 1},
        "pay": PAYMENT_SCHEMA,
        "extra": {"type": "integer", "minimum": 0, "maximum": SEAT_EXTRA_MAX},
        "placements": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "tile": {"type": "integer", "minimum": 0},
                    "table": {"type": "integer", "minimum": 0, "maximum": TABLE_COUNT - 1},
                    "seat": {"type": "integer", "minimum": 0, "maximum": SEATS_PER_TABLE - 1},
                },
                "required": ["tile", "table", "seat"],
                "additionalProperties": False,
            },
        },
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "table": {"type": "integer", "minimum": 0, "maximum": TABLE_COUNT - 1},
                    "seat": {"type": "integer", "minimum": 0, "maximum": SEATS_PER_TABLE - 1},
                    "dish": {"enum": list(DISHES)},
                },
                "required": ["table", "seat", "dish"],
                "additionalProperties": False,
            },
        },
        "market": {"enum": list(DISHES) + [None]},
        "extra_silken": {
            "type": "array",
            "items": {"type": "integer", "minimum": 0, "maximum": TABLE_COUNT - 1},
            "uniqueItems": True,
        },
        "tables": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "index": {"type": "integer", "minimum": 0, "maximum": TABLE_COUNT - 1},
                    "objective": {"type": ["integer", "null"], "minimum": 0},
                },
                "required": ["index"],
                "additionalProperties": False,
            },
        },
        "buy": {
            "type": "array",
            "items": {"type": "integer", "minimum": 0, "maximum": MARKET_SIZE - 1},
            "uniqueItems": True,
        },
        "discard": {
            "type": "array",
            "items": {"type": "integer", "minimum": 0},
            "uniqueItems": True,
        },
        "kind": {"enum": ["player", "town"]},
        "id": {"type": "string", "maxLength": 60},
        "silken_as_tofu": {"type": "boolean"},
        "extra_dish": {"enum": ["tofu", "silken", None]},
    },
    "required": ["type"],
    "additionalProperties": False,
}
CONFIG_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        },
        "objectives_to_win": {"type": "integer", "minimum": 5, "maximum": 12, "default": DEFAULT_TARGET},
    },
    "additionalProperties": False,
}
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #

def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _rng(state: Dict[str, Any]) -> random.Random:
    state["rng_counter"] = int(state.get("rng_counter", 0)) + 1
    return random.Random("%s:%d" % (state.get("seed", ""), state["rng_counter"]))


def _emit(events: List[Dict[str, Any]], kind: str, payload: Dict[str, Any]) -> None:
    events.append({"type": "%s:%s" % (GAME_ID, kind), "payload": dict(payload)})


def _log(state: Dict[str, Any], kind: str, payload: Dict[str, Any]) -> None:
    entry: Dict[str, Any] = {"kind": kind, "turn": state.get("turn_number", 0), "round": state.get("round", 0)}
    entry.update(payload)
    state["log"].append(entry)
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][: len(state["log"]) - LOG_LIMIT]


def _card_public(card_id: int) -> Dict[str, Any]:
    card = CARD_BY_ID[card_id]
    return {
        "id": card["id"],
        "hat": card["hat"],
        "upgrade": copy.deepcopy(card["upgrade"]),
        "objective": list(card["objective"]),
    }


def _tile_public(tile_id: int, served: Optional[Sequence[str]] = None) -> Dict[str, Any]:
    tile = CUSTOMERS[tile_id]
    return {"id": tile_id, "order": list(tile["order"]), "tip": bool(tile["tip"]),
            "served": list(served or [])}


def _unlocked_tables(player: Dict[str, Any]) -> int:
    return min(TABLE_COUNT, 1 + int(player.get("lanterns", 0)))


def _score(player: Dict[str, Any]) -> int:
    return (len(player["town_done"])
            + sum(1 for item in player["player_objectives"] if item["done"])
            + sum(1 for item in player["objectives"] if item["done"]))


def _token_total(player: Dict[str, Any]) -> int:
    dishes = sum(1 for flag in player["dish_flags"] if flag.get("token"))
    hats = sum(int(value) for value in player["hats"].values())
    bonus = sum(int(value) for value in player.get("bonus_hats", {}).values())
    return dishes + hats + bonus


def _dish_tokens(player: Dict[str, Any]) -> Dict[str, int]:
    counts = {dish: 0 for dish in DISHES}
    for flag in player["dish_flags"]:
        token = flag.get("token")
        if token in counts:
            counts[token] += 1
    return counts


def _take_dish(player: Dict[str, Any], dish: str, count: int = 1) -> None:
    remaining = count
    for flag in reversed(player["dish_flags"]):
        if remaining <= 0:
            break
        if flag.get("token") == dish:
            flag["token"] = None
            remaining -= 1
    if remaining:
        raise ValueError("not enough %s tokens" % dish)


def _upgrade_counts(player: Dict[str, Any]) -> Tuple[Dict[str, int], Dict[str, int], int]:
    dish = {dish: 0 for dish in DISHES}
    hat = {hat: 0 for hat in HATS}
    lanterns = 0
    for card_id in player["upgrades"]:
        upgrade = CARD_BY_ID[card_id]["upgrade"]
        if upgrade["kind"] == "dish":
            dish[upgrade["effect"]] += 1
        elif upgrade["kind"] == "hat":
            hat[upgrade["effect"]] += 1
        elif upgrade["kind"] == "lantern":
            lanterns += 1
    return dish, hat, lanterns


def _meets(player: Dict[str, Any], requires: Dict[str, Any], coins: int) -> bool:
    dish, hat, lanterns = _upgrade_counts(player)
    for key, need in (requires.get("dish_upgrades") or {}).items():
        if dish.get(key, 0) < need:
            return False
    for key, need in (requires.get("hat_upgrades") or {}).items():
        if hat.get(key, 0) < need:
            return False
    if requires.get("lantern_upgrades") and lanterns < int(requires["lantern_upgrades"]):
        return False
    if requires.get("same_hat_pair") and max(hat.values()) < int(requires["same_hat_pair"]):
        return False
    if player["coins"] < coins:
        return False
    return True


# --------------------------------------------------------------------------- #
# Hats
# --------------------------------------------------------------------------- #

def _hat_sources(player: Dict[str, Any], exclude_cards: Sequence[int] = ()) -> List[Tuple[str, str, Any]]:
    """Every hat the player can spend as (kind, hat type, reference)."""
    sources: List[Tuple[str, str, Any]] = []
    for hat in HATS:
        sources.extend(("token", hat, hat) for _ in range(int(player["hats"].get(hat, 0))))
    for hat in HATS:
        sources.extend(("bonus", hat, hat) for _ in range(int(player.get("bonus_hats", {}).get(hat, 0))))
    excluded = set(exclude_cards)
    for card_id in player["hand"]:
        if card_id in excluded:
            continue
        sources.append(("card", CARD_BY_ID[card_id]["hat"], card_id))
    return sources


def _hat_accepts(required: str, offered: str) -> bool:
    if required == "apprentice":
        return offered in HATS
    if required == "master":
        return offered == "master"
    return offered in (required, "master")


def _match(requirements: Sequence[str], sources: Sequence[Tuple[str, str, Any]]) -> Optional[List[int]]:
    """Assign one source to each required hat. Returns source indices or None."""
    reqs = list(requirements)
    srcs = list(sources)
    if len(srcs) < len(reqs):
        return None
    priority = {"master": 0, "chef": 1, "waiter": 1, "cashier": 1, "apprentice": 2}
    order = sorted(range(len(reqs)), key=lambda index: priority.get(reqs[index], 1))
    used = [False] * len(srcs)
    assigned: List[Optional[int]] = [None] * len(reqs)

    def backtrack(position: int) -> bool:
        if position == len(order):
            return True
        req_index = order[position]
        for src_index, source in enumerate(srcs):
            if used[src_index] or not _hat_accepts(reqs[req_index], source[1]):
                continue
            used[src_index] = True
            assigned[req_index] = src_index
            if backtrack(position + 1):
                return True
            used[src_index] = False
            assigned[req_index] = None
        return False

    return [index for index in assigned] if backtrack(0) else None  # type: ignore[misc]


def _expand(cost: Dict[str, int]) -> List[str]:
    return [hat for hat, count in cost.items() for _ in range(int(count))]


def _can_pay_hats(player: Dict[str, Any], requirements: Sequence[str],
                  exclude_cards: Sequence[int] = ()) -> bool:
    return _match(requirements, _hat_sources(player, exclude_cards)) is not None


def _auto_hat_payment(player: Dict[str, Any], requirements: Sequence[str],
                      exclude_cards: Sequence[int] = ()) -> Optional[Dict[str, Any]]:
    """Prefer board tokens, then bonus tokens, then cards."""
    sources = _hat_sources(player, exclude_cards)
    assigned = _match(requirements, sources)
    if assigned is None:
        return None
    tokens: Dict[str, int] = {}
    bonus: Dict[str, int] = {}
    cards: List[int] = []
    for src_index in assigned:
        kind, hat, ref = sources[src_index]
        if kind == "token":
            tokens[hat] = tokens.get(hat, 0) + 1
        elif kind == "bonus":
            bonus[hat] = bonus.get(hat, 0) + 1
        else:
            cards.append(ref)
    return {"tokens": tokens, "bonus": bonus, "cards": cards}


def _apply_hat_payment(player: Dict[str, Any], requirements: Sequence[str],
                       pay: Dict[str, Any]) -> Optional[str]:
    tokens = pay.get("tokens") or {}
    bonus = pay.get("bonus") or {}
    cards = pay.get("cards") or []
    paid: List[Tuple[str, str, Any]] = []
    for hat in HATS:
        count = int(tokens.get(hat, 0) or 0)
        if count < 0 or count > int(player["hats"].get(hat, 0)):
            return "You do not have that many %s tokens." % hat
        paid.extend(("token", hat, hat) for _ in range(count))
    for hat in HATS:
        count = int(bonus.get(hat, 0) or 0)
        if count < 0 or count > int(player.get("bonus_hats", {}).get(hat, 0)):
            return "You do not have that many bonus %s hats." % hat
        paid.extend(("bonus", hat, hat) for _ in range(count))
    seen = set()
    for card_id in cards:
        if card_id in seen or card_id not in player["hand"]:
            return "Choose payment cards from your own hand."
        seen.add(card_id)
        paid.append(("card", CARD_BY_ID[card_id]["hat"], card_id))
    if len(paid) != len(requirements):
        return "Pay exactly the hats this action costs."
    if _match(requirements, paid) is None:
        return "Those hats cannot pay this cost."
    for hat in HATS:
        player["hats"][hat] = int(player["hats"].get(hat, 0)) - int(tokens.get(hat, 0) or 0)
        if hat in player.get("bonus_hats", {}):
            player["bonus_hats"][hat] = max(
                0, int(player["bonus_hats"][hat]) - int(bonus.get(hat, 0) or 0))
    for card_id in cards:
        player["hand"].remove(card_id)
        player["rest"].append(card_id)
    return None


# --------------------------------------------------------------------------- #
# Board spaces
# --------------------------------------------------------------------------- #

def _occupants(state: Dict[str, Any], space: str, exclude: Optional[str] = None) -> List[str]:
    return [pid for pid in state["spaces"].get(space, []) if pid != exclude]


def _space_cost(state: Dict[str, Any], pid: str, space: str) -> Dict[str, int]:
    if space == "rest":
        return {}
    cost = dict(SPACE_BASE_COST[space])
    if _occupants(state, space, exclude=pid):
        cost["apprentice"] = cost.get("apprentice", 0) + 1
    if state["players"][pid]["bonuses"].get("apprentice_discount"):
        for hat in ("apprentice", "chef", "waiter", "cashier", "master"):
            if cost.get(hat, 0) > 0:
                cost[hat] -= 1
                if cost[hat] <= 0:
                    del cost[hat]
                break
    return cost


def _can_afford_upgrade(player: Dict[str, Any], card_id: int) -> bool:
    upgrade = CARD_BY_ID[card_id]["upgrade"]
    cost = upgrade["cost"]
    if player["coins"] < int(cost.get("coins", 0)):
        return False
    tokens = _dish_tokens(player)
    for dish, need in (cost.get("dishes") or {}).items():
        if tokens.get(dish, 0) < int(need):
            return False
    requirements = _expand(cost.get("hats") or {})
    return _can_pay_hats(player, requirements, exclude_cards=[card_id])


def _player_has_affordable_upgrade(player: Dict[str, Any]) -> bool:
    return any(_can_afford_upgrade(player, card_id) for card_id in player["hand"])


def _action_possible(state: Dict[str, Any], pid: str, space: str) -> bool:
    """Can this player resolve the action of ``space`` once they are there?"""
    player = state["players"][pid]
    if space == "upgrade":
        return _player_has_affordable_upgrade(player)
    if space == "set_objective":
        return bool(player["hand"])
    if space == "hire":
        return bool(state["market"])
    if space == "seat":
        return _free_seat_exists(player)
    return True


def _copy_targets(state: Dict[str, Any], pid: str) -> List[str]:
    return [space for space in TOWN_SPACES
            if space != "copy" and _occupants(state, space, exclude=pid)
            and _action_possible(state, pid, space)]


def _skip_available(state: Dict[str, Any], pid: str) -> bool:
    """True when a mandatory action has no valid option and may be skipped."""
    stage = state["stage"]
    if stage in ("upgrade", "set_objective", "hire"):
        return not _action_possible(state, pid, stage)
    if stage == "copy":
        return not _copy_targets(state, pid)
    return False


def _free_seat_exists(player: Dict[str, Any]) -> bool:
    for index in range(_unlocked_tables(player)):
        if any(seat is None for seat in player["tables"][index]["seats"]):
            return True
    return False


def _space_blocked(state: Dict[str, Any], pid: str, space: str) -> Optional[str]:
    """Why this player cannot move to ``space`` right now (None = allowed)."""
    player = state["players"][pid]
    if space == "rest":
        return None
    if len(_occupants(state, space, exclude=pid)) >= SPACE_CAPACITY[space]:
        return "That action space is full."
    if space == "copy" and not _copy_targets(state, pid):
        return "Copy needs an action space occupied by another Shifu."
    if space == "upgrade" and not _player_has_affordable_upgrade(player):
        return "You cannot afford any upgrade in your hand."
    if space == "set_objective" and not player["hand"]:
        return "You have no Production card to set as an Objective."
    if space == "hire" and not state["market"]:
        return "The market is empty."
    if space == "seat" and not _free_seat_exists(player):
        return "You have no free table seat."
    if not _can_pay_hats(player, _expand(_space_cost(state, pid, space))):
        return "You cannot pay this space's hat cost."
    return None


def _move_options(state: Dict[str, Any], pid: str) -> List[Dict[str, Any]]:
    player = state["players"][pid]
    options = []
    for space in SPACES:
        cost = _space_cost(state, pid, space)
        reason = _space_blocked(state, pid, space)
        same = player["shifu"] == space
        if reason is None and same:
            reason = "Your Shifu is already here."
        options.append({
            "space": space,
            "cost": cost,
            "occupants": _occupants(state, space, exclude=pid),
            "capacity": SPACE_CAPACITY.get(space, 1),
            "legal": reason is None,
            "reason": reason,
        })
    # Safety valve: a player who cannot afford any other space may always rest.
    if not any(option["legal"] for option in options):
        for option in options:
            if option["space"] == "rest":
                option["legal"] = True
                option["reason"] = None
    return options


# --------------------------------------------------------------------------- #
# Setup and turn flow
# --------------------------------------------------------------------------- #

def _new_player() -> Dict[str, Any]:
    return {
        "hand": [],
        "rest": [],
        "coins": 0,
        "hats": {"chef": 0, "waiter": 0, "cashier": 0, "master": 1},
        "bonus_hats": {"master": 0},
        "hat_flags": ["master"],
        "dish_flags": [
            {"dish": "soymilk", "token": "soymilk", "source": None},
            {"dish": "silken", "token": "silken", "source": None},
        ],
        "lanterns": 0,
        "upgrades": [],
        "objectives": [],
        "player_objectives": [{"id": item["id"], "done": False} for item in DATA["player_objectives"]],
        "town_done": [],
        "bonuses": {},
        "tables": [{"seats": [None, None], "extra": []} for _ in range(TABLE_COUNT)],
        "shifu": "rest",
    }


def _refill_market(state: Dict[str, Any]) -> None:
    while len(state["market"]) < MARKET_SIZE and state["deck"]:
        state["market"].insert(0, state["deck"].pop())


def _start_turn(state: Dict[str, Any], pid: str, events: List[Dict[str, Any]]) -> None:
    state["current_turn"] = pid
    state["stage"] = "move"
    state["turn"] = {
        "space": None,
        "copied": False,
        "extra_turns": int(state.get("turn", {}).get("extra_turns", 0)),
        "town_claimed": False,
        "pending_tiles": [],
    }
    payload = {"pid": pid, "round": state["round"], "turn": state["turn_number"]}
    _log(state, "turn_start", payload)
    _emit(events, "turn_start", payload)


def _finish_game(state: Dict[str, Any], events: List[Dict[str, Any]]) -> None:
    rows = []
    for pid in state["turn_order"]:
        player = state["players"][pid]
        meta = state["player_meta"][pid]
        rows.append({
            "player_id": pid,
            "name": meta.get("name", pid),
            "is_bot": bool(meta.get("is_bot")),
            "objectives": _score(player),
            "town_objectives": len(player["town_done"]),
            "player_objectives": sum(1 for item in player["player_objectives"] if item["done"]),
            "restaurant_objectives": sum(1 for item in player["objectives"] if item["done"]),
            "coins": player["coins"],
            "tokens": _token_total(player),
        })
    rows.sort(key=lambda row: (-row["objectives"], -row["coins"], -row["tokens"]))
    best = (rows[0]["objectives"], rows[0]["coins"], rows[0]["tokens"])
    winners = [row["player_id"] for row in rows
               if (row["objectives"], row["coins"], row["tokens"]) == best]
    for row in rows:
        row["is_winner"] = row["player_id"] in winners
    state["result"] = {"rows": rows, "winners": winners, "rounds": state["round"]}
    state["winner_ids"] = winners
    state["game_over"] = True
    state["stage"] = "game_over"
    state["current_turn"] = None
    payload = {"winners": winners, "rounds": state["round"]}
    _log(state, "game_over", payload)
    _emit(events, "game_over", payload)


def _end_turn(state: Dict[str, Any], pid: str, events: List[Dict[str, Any]]) -> None:
    turn = state.get("turn", {})
    if int(turn.get("extra_turns", 0)) > 0:
        turn["extra_turns"] = int(turn["extra_turns"]) - 1
        state["turn_number"] += 1
        _start_turn(state, pid, events)
        return
    order = state["turn_order"]
    nxt = order[(order.index(pid) + 1) % len(order)]
    state["turn_number"] += 1
    if nxt == state["first_player"]:
        state["round"] += 1
        target = int(state["config"]["objectives_to_win"])
        if any(_score(player) >= target for player in state["players"].values()):
            _finish_game(state, events)
            return
    _start_turn(state, nxt, events)


def _complete_action(state: Dict[str, Any]) -> None:
    state["stage"] = "after_action"
    state["turn"]["pending_tiles"] = []


# --------------------------------------------------------------------------- #
# Action handlers
# --------------------------------------------------------------------------- #

def _refill_hats_now(state: Dict[str, Any], pid: str, events: List[Dict[str, Any]]) -> None:
    player = state["players"][pid]
    wanted = Counter(player["hat_flags"])
    for hat in HATS:
        player["hats"][hat] = int(wanted.get(hat, 0))
    payload = {"pid": pid, "hats": dict(player["hats"])}
    _log(state, "refill_hats", payload)
    _emit(events, "refill_hats", payload)


def _act_move(state: Dict[str, Any], pid: str, action: Dict[str, Any],
              events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "move":
        return "You have already moved your Shifu this turn."
    space = action.get("space")
    if space not in SPACES:
        return "Choose a board space."
    player = state["players"][pid]
    option = next(item for item in _move_options(state, pid) if item["space"] == space)
    if not option["legal"]:
        return option["reason"] or "You cannot move there."
    # Check the payment and the action that follows before touching the state.
    probe = copy.deepcopy(player)
    error = _apply_hat_payment(probe, _expand(option["cost"]), action.get("pay") or {})
    if error:
        return error
    if space == "upgrade" and not _player_has_affordable_upgrade(probe):
        return "After paying the hat cost you cannot afford any upgrade in your hand."
    error = _apply_hat_payment(player, _expand(option["cost"]), action.get("pay") or {})
    if error:
        return error
    old_space = player["shifu"]
    if old_space in state["spaces"]:
        state["spaces"][old_space] = [item for item in state["spaces"][old_space] if item != pid]
    player["shifu"] = space
    if space in state["spaces"]:
        state["spaces"][space].append(pid)
    state["turn"]["space"] = space
    state["turn"]["copied"] = False
    payload = {"pid": pid, "space": space, "cost": option["cost"], "from": old_space}
    _log(state, "move", payload)
    _emit(events, "move", payload)
    if space == "rest":
        _refill_hats_now(state, pid, events)
    state["stage"] = STAGE_FOR_SPACE[space]
    return None


def _act_upgrade(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                 events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "upgrade":
        return "You are not resolving the Upgrade action."
    player = state["players"][pid]
    card_id = action.get("card")
    if not _is_int(card_id) or card_id not in player["hand"]:
        return "Choose a Production card from your hand."
    pay = action.get("pay") or {}
    if not _can_afford_upgrade(player, card_id):
        return "You cannot afford this upgrade."
    upgrade = CARD_BY_ID[card_id]["upgrade"]
    cost = upgrade["cost"]
    if int(pay.get("coins", 0) or 0) != int(cost.get("coins", 0)):
        return "Pay exactly the coin cost of this upgrade."
    dishes = pay.get("dishes") or {}
    for dish, need in (cost.get("dishes") or {}).items():
        if int(dishes.get(dish, 0) or 0) != int(need):
            return "Pay exactly the dish tokens this upgrade costs."
    for dish in DISHES:
        if dish not in (cost.get("dishes") or {}) and int(dishes.get(dish, 0) or 0):
            return "That dish is not part of the cost."
    error = _apply_hat_payment(player, _expand(cost.get("hats") or {}), pay)
    if error:
        return error
    player["coins"] -= int(cost.get("coins", 0))
    for dish, need in (cost.get("dishes") or {}).items():
        _take_dish(player, dish, int(need))
    player["hand"].remove(card_id)
    player["upgrades"].append(card_id)
    if upgrade["kind"] == "dish":
        player["dish_flags"].append({"dish": upgrade["effect"], "token": None, "source": card_id})
    elif upgrade["kind"] == "hat":
        player["hat_flags"].append(upgrade["effect"])
    elif upgrade["kind"] == "lantern":
        player["lanterns"] = min(MAX_LANTERNS, int(player["lanterns"]) + 1)
    payload = {"pid": pid, "card": card_id, "kind": upgrade["kind"], "effect": upgrade["effect"]}
    _log(state, "upgrade", payload)
    _emit(events, "upgrade", payload)
    _complete_action(state)
    return None


def _act_produce(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                 events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "produce":
        return "You are not resolving the Produce action."
    player = state["players"][pid]
    produced: List[str] = []
    swap = bool(action.get("silken_as_tofu")) and bool(player["bonuses"].get("silken_as_tofu"))
    for flag in player["dish_flags"]:
        if flag.get("token") is None:
            token = flag["dish"]
            if swap and token == "silken":
                token = "tofu"
            flag["token"] = token
            produced.append(token)
    extra = action.get("extra_dish")
    if extra:
        if extra not in ("tofu", "silken") or not player["bonuses"].get("produce_extra"):
            return "You cannot produce that extra dish."
        player["dish_flags"].append({"dish": extra, "token": extra, "source": "bonus"})
        produced.append(extra)
    payload = {"pid": pid, "produced": produced}
    _log(state, "produce", payload)
    _emit(events, "produce", payload)
    _complete_action(state)
    return None


def _act_seat_draw(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                   events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "seat_draw":
        return "You are not resolving the Seat action."
    extra = int(action.get("extra", 0) or 0)
    if not 0 <= extra <= SEAT_EXTRA_MAX:
        return "You may pay for at most 3 extra draws."
    player = state["players"][pid]
    error = _apply_hat_payment(player, ["waiter"] * extra, action.get("pay") or {})
    if error:
        return error
    rng = _rng(state)
    drawn: List[int] = []
    for _ in range(SEAT_BASE_DRAW + 2 * extra):
        if not state["bag"]:
            break
        drawn.append(state["bag"].pop(rng.randrange(len(state["bag"]))))
    state["turn"]["pending_tiles"] = drawn
    state["stage"] = "seat_place"
    payload = {"pid": pid, "drawn": len(drawn), "extra": extra}
    _log(state, "seat_draw", payload)
    _emit(events, "seat_draw", payload)
    return None


def _act_seat_place(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                    events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "seat_place":
        return "You are not placing customers."
    player = state["players"][pid]
    pending = list(state["turn"].get("pending_tiles") or [])
    placements = action.get("placements") or []
    seen_tiles = set()
    seen_seats = set()
    unlocked = _unlocked_tables(player)
    for item in placements:
        tile_id = item.get("tile")
        table = item.get("table")
        seat = item.get("seat")
        if tile_id not in pending or tile_id in seen_tiles:
            return "Place only customers you just drew."
        if not _is_int(table) or not 0 <= table < unlocked:
            return "Choose an unlocked table."
        if not _is_int(seat) or not 0 <= seat < SEATS_PER_TABLE:
            return "Choose a seat."
        if player["tables"][table]["seats"][seat] is not None or (table, seat) in seen_seats:
            return "That seat is already taken."
        seen_tiles.add(tile_id)
        seen_seats.add((table, seat))
    for item in placements:
        player["tables"][item["table"]]["seats"][item["seat"]] = {
            "tile": item["tile"], "served": []}
    returned = [tile_id for tile_id in pending if tile_id not in seen_tiles]
    if returned:
        state["bag"].extend(returned)
        _rng(state).shuffle(state["bag"])
    payload = {"pid": pid, "placed": len(placements), "returned": len(returned),
               "tables": [{"table": item["table"], "seat": item["seat"], "tile": item["tile"]}
                          for item in placements]}
    _log(state, "seat_place", payload)
    _emit(events, "seat_place", payload)
    _complete_action(state)
    return None


def _act_serve(state: Dict[str, Any], pid: str, action: Dict[str, Any],
               events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "serve":
        return "You are not resolving the Serve action."
    player = state["players"][pid]
    unlocked = _unlocked_tables(player)
    tokens = _dish_tokens(player)
    sold: Counter = Counter()
    tables_with_sales = set()
    items = action.get("items") or []
    seen = set()
    for item in items:
        table, seat, dish = item.get("table"), item.get("seat"), item.get("dish")
        if not _is_int(table) or not 0 <= table < unlocked or not _is_int(seat):
            return "Choose a seated customer."
        occupant = player["tables"][table]["seats"][seat] if 0 <= seat < SEATS_PER_TABLE else None
        if occupant is None:
            return "There is no customer in that seat."
        if dish not in CUSTOMERS[occupant["tile"]]["order"] or dish in occupant["served"]:
            return "That customer does not want another %s." % dish
        if (table, seat, dish) in seen:
            return "Duplicate serving."
        seen.add((table, seat, dish))
        sold[dish] += 1
        tables_with_sales.add(table)
    extra_silken = list(action.get("extra_silken") or [])
    if extra_silken:
        if not player["bonuses"].get("extra_silken"):
            return "You cannot serve extra Silken tofu."
        if len(set(extra_silken)) != len(extra_silken):
            return "Only one extra Silken tofu per table."
        for table in extra_silken:
            if not _is_int(table) or not 0 <= table < unlocked:
                return "Choose an unlocked table."
            if all(seat is None for seat in player["tables"][table]["seats"]):
                return "That table has no customers."
            sold["silken"] += 1
            tables_with_sales.add(table)
    market = action.get("market")
    if market is not None:
        if market not in DISHES:
            return "Choose a dish to sell to the market."
        sold[market] += 1
    for dish, count in sold.items():
        if tokens.get(dish, 0) < count:
            return "You do not have enough %s tokens." % dish
    coins = 0
    for dish, count in sold.items():
        _take_dish(player, dish, count)
        coins += DISH_PRICE[dish] * count
    for item in items:
        player["tables"][item["table"]]["seats"][item["seat"]]["served"].append(item["dish"])
    for table in extra_silken:
        player["tables"][table]["extra"].append("silken")
    if player["bonuses"].get("table_bonus_coin"):
        coins += len(tables_with_sales)
    player["coins"] += coins
    payload = {"pid": pid, "sold": dict(sold), "coins": coins, "market": market,
               "items": [dict(item) for item in items], "extra_silken": extra_silken}
    _log(state, "serve", payload)
    _emit(events, "serve", payload)
    _complete_action(state)
    return None


def _table_served(table: Dict[str, Any]) -> set:
    served = set(table.get("extra") or [])
    for occupant in table["seats"]:
        if occupant:
            served.update(occupant["served"])
    return served


def _act_checkout(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                  events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "checkout":
        return "You are not resolving the Checkout action."
    player = state["players"][pid]
    unlocked = _unlocked_tables(player)
    entries = action.get("tables") or []
    seen = set()
    plan = []
    for entry in entries:
        index = entry.get("index")
        if not _is_int(index) or not 0 <= index < unlocked or index in seen:
            return "Choose each table at most once."
        seen.add(index)
        objective = entry.get("objective")
        if objective is not None:
            target = next((item for item in player["objectives"]
                           if item["card"] == objective and not item["done"]), None)
            if target is None:
                return "That Restaurant Objective is not available."
            needed = set(CARD_BY_ID[objective]["objective"])
            if not needed <= _table_served(player["tables"][index]):
                return "That table was not served the dishes this Objective needs."
        plan.append((index, objective))
    coins = 0
    completed = []
    for index, objective in plan:
        table = player["tables"][index]
        guests = [occupant for occupant in table["seats"] if occupant]
        for occupant in guests:
            if CUSTOMERS[occupant["tile"]]["tip"]:
                coins += 1
        if player["bonuses"].get("pair_tip") and len(guests) >= 2:
            coins += 1
        for occupant in guests:
            state["bag"].append(occupant["tile"])
        table["seats"] = [None, None]
        table["extra"] = []
        if objective is not None:
            target = next(item for item in player["objectives"] if item["card"] == objective)
            target["done"] = True
            completed.append(objective)
    if plan:
        _rng(state).shuffle(state["bag"])
    player["coins"] += coins
    payload = {"pid": pid, "tables": [index for index, _ in plan], "coins": coins,
               "objectives": completed}
    _log(state, "checkout", payload)
    _emit(events, "checkout", payload)
    _complete_action(state)
    return None


def _act_hire(state: Dict[str, Any], pid: str, action: Dict[str, Any],
              events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "hire":
        return "You are not resolving the Hire action."
    player = state["players"][pid]
    index = action.get("index")
    if not _is_int(index) or not 0 <= index < len(state["market"]):
        return "Choose a Production card from the market."
    card_id = state["market"].pop(index)
    player["rest"].append(card_id)
    _refill_market(state)
    if player["bonuses"].get("hire_coin"):
        player["coins"] += 1
    payload = {"pid": pid, "card": card_id, "index": index}
    _log(state, "hire", payload)
    _emit(events, "hire", payload)
    _complete_action(state)
    return None


def _act_set_objective(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                       events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "set_objective":
        return "You are not resolving the Set Objective action."
    player = state["players"][pid]
    card_id = action.get("card")
    if not _is_int(card_id) or card_id not in player["hand"]:
        return "Choose a Production card from your hand."
    player["hand"].remove(card_id)
    player["objectives"].append({"card": card_id, "done": False})
    payload = {"pid": pid, "card": card_id}
    _log(state, "set_objective", payload)
    _emit(events, "set_objective", payload)
    _complete_action(state)
    return None


def _act_copy(state: Dict[str, Any], pid: str, action: Dict[str, Any],
              events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "copy":
        return "You are not resolving the Copy action."
    space = action.get("space")
    if space not in TOWN_SPACES or space == "copy":
        return "Copy an action space on the Town map."
    if space not in _copy_targets(state, pid):
        return "Copy needs an action space occupied by another Shifu that you can resolve."
    state["turn"]["copied"] = True
    state["turn"]["space"] = "copy:%s" % space
    state["stage"] = STAGE_FOR_SPACE[space]
    payload = {"pid": pid, "space": space}
    _log(state, "copy", payload)
    _emit(events, "copy", payload)
    return None


def _act_rest_buy(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                  events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "rest_buy":
        return "You are not resolving the Rest action."
    player = state["players"][pid]
    buy = sorted(set(action.get("buy") or []))
    cost = 0
    for index in buy:
        if not _is_int(index) or not 0 <= index < len(state["market"]):
            return "Choose Production cards from the market."
        cost += MARKET_PRICES[index]
    if cost > player["coins"]:
        return "You cannot afford those cards."
    player["coins"] -= cost
    bought = []
    for index in reversed(buy):
        card_id = state["market"].pop(index)
        player["rest"].append(card_id)
        bought.append(card_id)
    _refill_market(state)
    payload = {"pid": pid, "bought": list(reversed(bought)), "coins": cost}
    _log(state, "rest_buy", payload)
    _emit(events, "rest_buy", payload)
    player["hand"].extend(player["rest"])
    player["rest"] = []
    if len(player["hand"]) > HAND_LIMIT:
        state["stage"] = "rest_discard"
        return None
    _complete_action(state)
    return None


def _act_rest_discard(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                      events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "rest_discard":
        return "You are not discarding down to your hand limit."
    player = state["players"][pid]
    discard = list(action.get("discard") or [])
    excess = len(player["hand"]) - HAND_LIMIT
    if len(discard) != excess or len(set(discard)) != len(discard):
        return "Discard exactly %d card(s)." % excess
    for card_id in discard:
        if card_id not in player["hand"]:
            return "Discard cards from your own hand."
    for card_id in discard:
        player["hand"].remove(card_id)
        player["rest"].append(card_id)
    payload = {"pid": pid, "discarded": discard}
    _log(state, "rest_discard", payload)
    _emit(events, "rest_discard", payload)
    _complete_action(state)
    return None


def _act_complete_objective(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                            events: List[Dict[str, Any]]) -> Optional[str]:
    if state["game_over"]:
        return "The game is over."
    player = state["players"][pid]
    kind = action.get("kind")
    target_id = action.get("id")
    if kind == "player":
        target = next((item for item in player["player_objectives"]
                       if item["id"] == target_id and not item["done"]), None)
        if target is None:
            return "That Player Objective is not available."
        spec = PLAYER_OBJECTIVES[target_id]
        if not _meets(player, spec.get("requires") or {}, int(spec.get("coins", 0))):
            return "You do not meet this Objective's requirement yet."
        player["coins"] -= int(spec.get("coins", 0))
        target["done"] = True
        payload = {"pid": pid, "kind": "player", "id": target_id}
    elif kind == "town":
        if state["turn"].get("town_claimed"):
            return "You may complete only one Town Objective per turn."
        if target_id not in state["town_face_up"]:
            return "That Town Objective is not face up."
        spec = TOWN[target_id]
        if not _meets(player, spec.get("requires") or {}, int(spec.get("coins", 0))):
            return "You do not meet this Objective's requirement yet."
        player["coins"] -= int(spec.get("coins", 0))
        player["town_done"].append(target_id)
        bonus = spec.get("bonus") or {}
        bonus_type = bonus.get("type")
        if bonus_type == "gain_master_hats":
            player["bonus_hats"]["master"] = int(player["bonus_hats"].get("master", 0)) + int(bonus.get("count", 2))
        elif bonus_type == "gain_coins":
            player["coins"] += int(bonus.get("count", 2))
        elif bonus_type == "extra_turn":
            state["turn"]["extra_turns"] = int(state["turn"].get("extra_turns", 0)) + 1
        if bonus_type:
            player["bonuses"][bonus_type] = True
        state["town_face_up"].remove(target_id)
        state["turn"]["town_claimed"] = True
        replaced = None
        if state["town_stack"]:
            replaced = state["town_stack"].pop(0)
            state["town_face_up"].append(replaced)
        payload = {"pid": pid, "kind": "town", "id": target_id, "bonus": bonus_type,
                   "replaced": replaced}
    else:
        return "Choose a Player or Town Objective."
    _log(state, "objective", payload)
    _emit(events, "objective", payload)
    return None


def _act_skip(state: Dict[str, Any], pid: str, action: Dict[str, Any],
              events: List[Dict[str, Any]]) -> Optional[str]:
    if not _skip_available(state, pid):
        return "You still have a valid option for this action."
    payload = {"pid": pid, "stage": state["stage"]}
    _log(state, "skip_action", payload)
    _emit(events, "skip_action", payload)
    _complete_action(state)
    return None


def _act_end_turn(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                 events: List[Dict[str, Any]]) -> Optional[str]:
    if state["stage"] != "after_action":
        return "Finish your Shifu action first."
    payload = {"pid": pid}
    _log(state, "end_turn", payload)
    _emit(events, "end_turn", payload)
    _end_turn(state, pid, events)
    return None


def _handle_end_action(state: Dict[str, Any], pid: str, kind: str,
                       events: List[Dict[str, Any]]) -> Optional[str]:
    humans = [player for player in state["turn_order"]
              if not state["player_meta"][player].get("is_bot")]
    if kind == "confirm_end":
        if pid not in state["ready"]:
            state["ready"].append(pid)
        _emit(events, "confirm_end", {"player_id": pid, "ready": list(state["ready"])})
        return None
    if kind == "play_again":
        if humans and not set(humans) <= set(state["ready"]):
            return "All players must confirm the final results first."
        games_played = int(state.get("games_played", 0)) + 1
        config = dict(state.get("config") or {})
        config.pop("seed", None)
        fresh = TofuShifuGame.init_game(config, [dict(meta) for meta in state["player_meta"].values()])
        state.clear()
        state.update(fresh)
        state["games_played"] = games_played
        _emit(events, "play_again", {"games_played": games_played})
        return None
    return "The game is over."


_HANDLERS = {
    "move": _act_move,
    "upgrade": _act_upgrade,
    "produce": _act_produce,
    "seat_draw": _act_seat_draw,
    "seat_place": _act_seat_place,
    "serve": _act_serve,
    "checkout": _act_checkout,
    "hire": _act_hire,
    "set_objective": _act_set_objective,
    "copy": _act_copy,
    "rest_buy": _act_rest_buy,
    "rest_discard": _act_rest_discard,
    "complete_objective": _act_complete_objective,
    "skip_action": _act_skip,
    "end_turn": _act_end_turn,
}


def _available_objectives(state: Dict[str, Any], pid: str) -> List[Dict[str, Any]]:
    player = state["players"][pid]
    out = []
    for item in player["player_objectives"]:
        if item["done"]:
            continue
        spec = PLAYER_OBJECTIVES[item["id"]]
        if _meets(player, spec.get("requires") or {}, int(spec.get("coins", 0))):
            out.append({"kind": "player", "id": item["id"]})
    if not state["turn"].get("town_claimed"):
        for target_id in state["town_face_up"]:
            spec = TOWN[target_id]
            if _meets(player, spec.get("requires") or {}, int(spec.get("coins", 0))):
                out.append({"kind": "town", "id": target_id})
    return out


# --------------------------------------------------------------------------- #
# Bot
# --------------------------------------------------------------------------- #

def _producible(player: Dict[str, Any]) -> set:
    dish, _, _ = _upgrade_counts(player)
    out = {"soymilk", "silken"}
    out.update(key for key, value in dish.items() if value > 0)
    if player["bonuses"].get("silken_as_tofu"):
        out.add("tofu")
    return out


def _active_requirements(player: Dict[str, Any]) -> List[Tuple[int, set]]:
    return [(item["card"], set(CARD_BY_ID[item["card"]]["objective"]))
            for item in player["objectives"] if not item["done"]]


def _table_orders(player: Dict[str, Any], index: int) -> Counter:
    orders: Counter = Counter()
    for occupant in player["tables"][index]["seats"]:
        if occupant:
            for dish in CUSTOMERS[occupant["tile"]]["order"]:
                if dish not in occupant["served"]:
                    orders[dish] += 1
    return orders


def _table_reach(player: Dict[str, Any], index: int) -> set:
    """Dishes this table already has or could still be served."""
    reach = set(_table_served(player["tables"][index]))
    reach.update(_table_orders(player, index).keys())
    return reach


def _free_seat_count(player: Dict[str, Any]) -> int:
    return sum(1 for index in range(_unlocked_tables(player))
               for seat in player["tables"][index]["seats"] if seat is None)


def _needed_upgrades(state: Dict[str, Any], pid: str) -> Counter:
    """Upgrade flags that would bring a player or Town Objective closer."""
    player = state["players"][pid]
    dish, hat, lanterns = _upgrade_counts(player)
    wanted: Counter = Counter()
    specs: List[Dict[str, Any]] = []
    for item in player["player_objectives"]:
        if not item["done"]:
            specs.append(PLAYER_OBJECTIVES[item["id"]].get("requires") or {})
    if not state.get("turn", {}).get("town_claimed"):
        specs.extend(TOWN[target_id].get("requires") or {} for target_id in state["town_face_up"])
    for requires in specs:
        for key, need in (requires.get("dish_upgrades") or {}).items():
            for _ in range(max(0, int(need) - dish.get(key, 0))):
                wanted[("dish", key)] += 1
        for key, need in (requires.get("hat_upgrades") or {}).items():
            for _ in range(max(0, int(need) - hat.get(key, 0))):
                wanted[("hat", key)] += 1
        for _ in range(max(0, int(requires.get("lantern_upgrades") or 0) - lanterns)):
            wanted[("lantern", "lantern")] += 1
        pair = int(requires.get("same_hat_pair") or 0)
        if pair:
            best = max(HATS, key=lambda item: hat.get(item, 0))
            for _ in range(max(0, pair - hat.get(best, 0))):
                wanted[("hat", best)] += 1
    return wanted


def _card_value(state: Dict[str, Any], pid: str, card_id: int) -> int:
    player = state["players"][pid]
    card = CARD_BY_ID[card_id]
    upgrade = card["upgrade"]
    kind, effect = upgrade["kind"], upgrade["effect"]
    producible = _producible(player)
    wanted = _needed_upgrades(state, pid)
    value = 2
    if wanted.get((kind, effect), 0) > 0:
        value += 8
    for _, requirement in _active_requirements(player):
        if kind == "dish" and effect in (requirement - producible):
            value += 10
    if kind == "lantern" and player["lanterns"] < MAX_LANTERNS:
        value += 4
    elif kind == "dish":
        value += 2 + DISH_PRICE[effect]
    elif kind == "hat":
        value += 3
    requirement = set(card["objective"])
    if requirement <= producible:
        value += 5 - len(requirement)
    value -= int(upgrade["cost"].get("coins", 0))
    return value


def _choose_objective_card(player: Dict[str, Any]) -> Optional[int]:
    """Hand card to set as an Objective: producible first, then the least bad."""
    producible = _producible(player)
    best = None
    for card_id in player["hand"]:
        requirement = set(CARD_BY_ID[card_id]["objective"])
        key = (len(requirement - producible), len(requirement),
               sum(DISH_PRICE[dish] for dish in requirement), card_id)
        if best is None or key < best[0]:
            best = (key, card_id)
    return best[1] if best else None


def _qualifying_objective_card(player: Dict[str, Any]) -> Optional[int]:
    """A hand card whose Objective requirement the bot can already produce."""
    producible = _producible(player)
    best = None
    for card_id in player["hand"]:
        requirement = set(CARD_BY_ID[card_id]["objective"])
        if not requirement <= producible:
            continue
        key = (len(requirement), sum(DISH_PRICE[dish] for dish in requirement), card_id)
        if best is None or key < best[0]:
            best = (key, card_id)
    return best[1] if best else None


def _objective_ready(player: Dict[str, Any], index: int, used: set) -> Optional[int]:
    served = _table_served(player["tables"][index])
    for item in player["objectives"]:
        if item["done"] or item["card"] in used:
            continue
        if set(CARD_BY_ID[item["card"]]["objective"]) <= served:
            return item["card"]
    return None


def _best_objective_table(player: Dict[str, Any]):
    """Most advanced (table, card, missing dishes, can serve now) tuple."""
    reqs = _active_requirements(player)
    if not reqs:
        return None
    unlocked = _unlocked_tables(player)
    tokens = _dish_tokens(player)
    producible = _producible(player)
    best = None
    for card_id, requirement in reqs:
        if not requirement <= producible:
            continue
        for index in range(unlocked):
            if not requirement <= _table_reach(player, index):
                continue
            missing = requirement - _table_served(player["tables"][index])
            can_serve = all(tokens.get(dish, 0) > 0 for dish in missing)
            guests = sum(1 for occupant in player["tables"][index]["seats"] if occupant)
            key = (len(missing), 0 if can_serve else 1, -guests, index, card_id)
            if best is None or key < best[0]:
                best = (key, index, card_id, missing, can_serve)
    return best


def _bot_pay_upgrade(player: Dict[str, Any], card_id: int) -> Optional[Dict[str, Any]]:
    upgrade = CARD_BY_ID[card_id]["upgrade"]
    cost = upgrade["cost"]
    payment = _auto_hat_payment(player, _expand(cost.get("hats") or {}), exclude_cards=[card_id])
    if payment is None:
        return None
    payment["coins"] = int(cost.get("coins", 0))
    payment["dishes"] = {dish: int(need) for dish, need in (cost.get("dishes") or {}).items()}
    return payment


def _checkout_gain(state: Dict[str, Any], pid: str, index: int) -> int:
    player = state["players"][pid]
    table = player["tables"][index]
    guests = [occupant for occupant in table["seats"] if occupant]
    if not guests:
        return 0
    gain = sum(1 for occupant in guests if CUSTOMERS[occupant["tile"]]["tip"])
    if player["bonuses"].get("pair_tip") and len(guests) >= 2:
        gain += 1
    if _objective_ready(player, index, set()) is not None:
        gain += 8
    return gain


def _market_has_useful(state: Dict[str, Any], pid: str, threshold: int) -> bool:
    return any(_card_value(state, pid, card_id) >= threshold for card_id in state["market"])


def _serve_possible(player: Dict[str, Any]) -> bool:
    tokens = _dish_tokens(player)
    for index in range(_unlocked_tables(player)):
        for dish, count in _table_orders(player, index).items():
            if count and tokens.get(dish, 0):
                return True
    return any(tokens.values())


def _bot_plan(state: Dict[str, Any], pid: str) -> str:
    """The board space that advances the bot's current plan."""
    player = state["players"][pid]
    reqs = _active_requirements(player)
    producible = _producible(player)
    target = _best_objective_table(player)
    if target is not None:
        _, _, _, missing, can_serve = target
        if not missing:
            return "checkout"
        if can_serve:
            return "serve"
        if any(flag.get("token") is None for flag in player["dish_flags"]):
            return "produce"
        return "serve" if _serve_possible(player) else "rest"
    blocked = any(not requirement <= producible for _, requirement in reqs)
    if blocked or (not reqs and _qualifying_objective_card(player) is None):
        if _player_has_affordable_upgrade(player) and any(
                _card_value(state, pid, card_id) >= 10 for card_id in player["hand"]
                if _can_afford_upgrade(player, card_id)):
            return "upgrade"
        if state["market"] and _market_has_useful(state, pid, 9):
            return "hire"
        if player["coins"] >= 3 and state["market"]:
            return "rest"
        return "serve" if _serve_possible(player) else "produce"
    if not reqs:
        return "set_objective"
    if _free_seat_count(player) > 0:
        return "seat"
    return "checkout"


def _fallback_utility(state: Dict[str, Any], pid: str, space: str) -> int:
    player = state["players"][pid]
    hat_total = sum(int(value) for value in player["hats"].values()) \
        + sum(int(value) for value in player.get("bonus_hats", {}).values()) + len(player["hand"])
    if space == "rest":
        value = 6
        if hat_total == 0:
            value += 25
        if len(player["hand"]) <= 1:
            value += 12
        if player["rest"]:
            value += 8
        return value
    if space == "seat":
        return 20 if _free_seat_count(player) > 0 else -1
    if space == "upgrade":
        return 16 if _player_has_affordable_upgrade(player) else -1
    if space == "set_objective":
        return 14 if _qualifying_objective_card(player) is not None else -1
    if space == "hire":
        return 10 if state["market"] else -1
    if space == "produce":
        return 9 if any(flag.get("token") is None for flag in player["dish_flags"]) else 1
    if space == "serve":
        return 7 if _serve_possible(player) else -1
    if space == "checkout":
        return 7 if any(_checkout_gain(state, pid, index) > 0 for index in range(_unlocked_tables(player))) else -1
    if space == "copy":
        targets = _copy_targets(state, pid)
        return (max(_fallback_utility(state, pid, target) for target in targets) - 3) if targets else -1
    return 1


def _bot_move(state: Dict[str, Any], pid: str) -> Optional[Dict[str, Any]]:
    player = state["players"][pid]
    viable = []
    for option in _move_options(state, pid):
        if not option["legal"]:
            continue
        payment = _auto_hat_payment(player, _expand(option["cost"]))
        if payment is None:
            continue
        if option["space"] == "upgrade":
            probe = copy.deepcopy(player)
            if _apply_hat_payment(probe, _expand(option["cost"]), payment) is not None:
                continue
            if not _player_has_affordable_upgrade(probe):
                continue
        viable.append((option, payment))
    if not viable:
        return None
    plan = _bot_plan(state, pid)

    def rank(row: Tuple[Dict[str, Any], Dict[str, Any]]) -> Tuple[int, int, int, str]:
        option = row[0]
        space = option["space"]
        planned = 1 if space == plan else 0
        return (planned, _fallback_utility(state, pid, space), -len(_expand(option["cost"])), space)

    best, payment = max(viable, key=rank)
    return {"type": "move", "space": best["space"], "pay": payment}


def _bot_seat_place(state: Dict[str, Any], pid: str) -> Dict[str, Any]:
    player = state["players"][pid]
    pending = list(state["turn"].get("pending_tiles") or [])
    unlocked = _unlocked_tables(player)
    reqs = _active_requirements(player)
    producible = _producible(player)
    placements = []
    used = set()
    free: Dict[int, List[int]] = {}
    for index in range(unlocked):
        seats = [seat for seat in range(SEATS_PER_TABLE) if player["tables"][index]["seats"][seat] is None]
        if seats:
            free[index] = seats
    for _, requirement in reqs:
        for index, seats in list(free.items()):
            if not seats:
                continue
            covered = set(_table_reach(player, index))
            still = set(requirement) - covered
            if not still:
                continue
            avail = [tile for tile in pending if tile not in used]
            seats_left = list(seats)
            plan = []
            while still and seats_left and avail:
                best = max(avail, key=lambda tile: (len(set(CUSTOMERS[tile]["order"]) & still),
                                                       int(CUSTOMERS[tile]["tip"]), -tile))
                gain = set(CUSTOMERS[best]["order"]) & still
                if not gain:
                    break
                plan.append((best, seats_left.pop(0)))
                avail.remove(best)
                still -= gain
            if not still and plan:
                for tile, seat in plan:
                    placements.append({"tile": tile, "table": index, "seat": seat})
                    used.add(tile)
                free[index] = seats_left
                break
    for index, seats in free.items():
        for seat in seats:
            avail = [tile for tile in pending if tile not in used]
            if not avail:
                break
            best = max(avail, key=lambda tile: (sum(1 for dish in CUSTOMERS[tile]["order"] if dish in producible),
                                              int(CUSTOMERS[tile]["tip"]), -tile))
            placements.append({"tile": best, "table": index, "seat": seat})
            used.add(best)
    return {"type": "seat_place", "placements": placements}


def _bot_serve(state: Dict[str, Any], pid: str) -> Dict[str, Any]:
    player = state["players"][pid]
    unlocked = _unlocked_tables(player)
    tokens = _dish_tokens(player)
    reqs = _active_requirements(player)
    used: Counter = Counter()
    items: List[Dict[str, Any]] = []
    seen = set()

    def try_add(index: int, seat: int, dish: str) -> None:
        key = (index, seat, dish)
        if key in seen or used[dish] >= tokens.get(dish, 0):
            return
        seen.add(key)
        used[dish] += 1
        items.append({"table": index, "seat": seat, "dish": dish})

    for _, requirement in reqs:
        for index in range(unlocked):
            missing = set(requirement) - _table_served(player["tables"][index])
            for seat, occupant in enumerate(player["tables"][index]["seats"]):
                if not occupant:
                    continue
                for dish in CUSTOMERS[occupant["tile"]]["order"]:
                    if dish in missing and dish not in occupant["served"]:
                        try_add(index, seat, dish)
    for index in range(unlocked):
        for seat, occupant in enumerate(player["tables"][index]["seats"]):
            if not occupant:
                continue
            for dish in CUSTOMERS[occupant["tile"]]["order"]:
                if dish not in occupant["served"]:
                    try_add(index, seat, dish)
    extra_silken = []
    if player["bonuses"].get("extra_silken"):
        for index in range(unlocked):
            if any(player["tables"][index]["seats"]) and used["silken"] < tokens.get("silken", 0):
                extra_silken.append(index)
                used["silken"] += 1
    needed = set()
    for _, requirement in reqs:
        needed.update(requirement)
    market = None
    spare = [dish for dish in DISHES if used[dish] < tokens.get(dish, 0) and dish not in needed]
    if spare:
        market = max(spare, key=lambda dish: DISH_PRICE[dish])
    return {"type": "serve", "items": items, "market": market, "extra_silken": extra_silken}


def _bot_checkout(state: Dict[str, Any], pid: str) -> Dict[str, Any]:
    player = state["players"][pid]
    unlocked = _unlocked_tables(player)
    reqs = _active_requirements(player)
    producible = _producible(player)
    free_seats = _free_seat_count(player)
    tables = []
    used_objectives = set()
    for index in range(unlocked):
        guests = [occupant for occupant in player["tables"][index]["seats"] if occupant]
        if not guests:
            continue
        objective = _objective_ready(player, index, used_objectives)
        if objective is not None:
            used_objectives.add(objective)
        reach = _table_reach(player, index)
        helps = any(requirement <= reach and requirement <= producible for _, requirement in reqs)
        fully_served = not _table_orders(player, index)
        if objective is not None or (fully_served and not helps) or (free_seats == 0 and not helps):
            tables.append({"index": index, "objective": objective})
    return {"type": "checkout", "tables": tables}


def _bot_stage_action(state: Dict[str, Any], pid: str) -> Optional[Dict[str, Any]]:
    player = state["players"][pid]
    stage = state["stage"]
    if stage == "upgrade":
        candidates = [card_id for card_id in player["hand"] if _can_afford_upgrade(player, card_id)]
        if not candidates:
            return {"type": "skip_action"}
        card_id = max(candidates, key=lambda item: (_card_value(state, pid, item), -item))
        return {"type": "upgrade", "card": card_id, "pay": _bot_pay_upgrade(player, card_id)}
    if stage == "produce":
        needs = Counter()
        for _, requirement in _active_requirements(player):
            needs.update(requirement)
        swap = bool(player["bonuses"].get("silken_as_tofu")) and needs["tofu"] > 0
        extra = None
        if player["bonuses"].get("produce_extra"):
            extra = "tofu" if needs["tofu"] >= needs["silken"] else "silken"
        return {"type": "produce", "silken_as_tofu": swap, "extra_dish": extra}
    if stage == "seat_draw":
        extra = max(0, min(SEAT_EXTRA_MAX, (_free_seat_count(player) + 1) // 2))
        while extra > 0:
            payment = _auto_hat_payment(player, ["waiter"] * extra)
            if payment is not None:
                return {"type": "seat_draw", "extra": extra, "pay": payment}
            extra -= 1
        return {"type": "seat_draw", "extra": 0, "pay": {}}
    if stage == "seat_place":
        return _bot_seat_place(state, pid)
    if stage == "serve":
        return _bot_serve(state, pid)
    if stage == "checkout":
        return _bot_checkout(state, pid)
    if stage == "hire":
        if not state["market"]:
            return {"type": "skip_action"}
        index = max(range(len(state["market"])),
                    key=lambda i: (_card_value(state, pid, state["market"][i]), -i))
        return {"type": "hire", "index": index}
    if stage == "set_objective":
        card_id = _choose_objective_card(player)
        if card_id is None:
            return {"type": "skip_action"}
        return {"type": "set_objective", "card": card_id}
    if stage == "copy":
        choices = _copy_targets(state, pid)
        if not choices:
            return {"type": "skip_action"}
        plan = _bot_plan(state, pid)
        return {"type": "copy", "space": plan if plan in choices else max(choices, key=lambda space: _fallback_utility(state, pid, space))}
    if stage == "rest_buy":
        buy = []
        coins = player["coins"]
        ranked = sorted(range(len(state["market"])),
                        key=lambda i: (-_card_value(state, pid, state["market"][i]), i))
        for index in ranked:
            if MARKET_PRICES[index] <= coins and _card_value(state, pid, state["market"][index]) >= 7 \
                    and len(buy) < 2:
                buy.append(index)
                coins -= MARKET_PRICES[index]
        return {"type": "rest_buy", "buy": buy}
    if stage == "rest_discard":
        excess = len(player["hand"]) - HAND_LIMIT
        ranked = sorted(player["hand"], key=lambda item: (_card_value(state, pid, item), item))
        return {"type": "rest_discard", "discard": ranked[:excess]}
    if stage == "after_action":
        return {"type": "end_turn"}
    return None


def _bot_choose(state: Dict[str, Any], pid: str) -> Optional[Dict[str, Any]]:
    if state["game_over"] or state["current_turn"] != pid:
        return None
    for option in _available_objectives(state, pid):
        return {"type": "complete_objective", "kind": option["kind"], "id": option["id"]}
    if state["stage"] == "move":
        return _bot_move(state, pid)
    return _bot_stage_action(state, pid)

# --------------------------------------------------------------------------- #
# Public view
# --------------------------------------------------------------------------- #

def _public_player(state: Dict[str, Any], pid: str, viewer_id: str) -> Dict[str, Any]:
    player = state["players"][pid]
    meta = state["player_meta"][pid]
    tables = []
    unlocked = _unlocked_tables(player)
    for index, table in enumerate(player["tables"]):
        tables.append({
            "index": index,
            "unlocked": index < unlocked,
            "seats": [_tile_public(occupant["tile"], occupant["served"]) if occupant else None
                      for occupant in table["seats"]],
            "extra": list(table.get("extra") or []),
        })
    return {
        "player_id": pid,
        "name": meta.get("name", pid),
        "seat": meta.get("seat", 0),
        "is_bot": bool(meta.get("is_bot")),
        "coins": player["coins"],
        "hats": dict(player["hats"]),
        "bonus_hats": dict(player.get("bonus_hats") or {}),
        "hat_flags": list(player["hat_flags"]),
        "dish_flags": [dict(flag) for flag in player["dish_flags"]],
        "lanterns": player["lanterns"],
        "upgrades": [_card_public(card_id) for card_id in player["upgrades"]],
        "objectives": [{"card": item["card"], "done": item["done"],
                        "requirement": list(CARD_BY_ID[item["card"]]["objective"]),
                        "detail": _card_public(item["card"])}
                       for item in player["objectives"]],
        "player_objectives": [dict(item) for item in player["player_objectives"]],
        "town_done": list(player["town_done"]),
        "bonuses": dict(player["bonuses"]),
        "tables": tables,
        "shifu": player["shifu"],
        "hand_count": len(player["hand"]),
        "rest_count": len(player["rest"]),
        "score": _score(player),
        "hand": [_card_public(card_id) for card_id in player["hand"]] if pid == viewer_id else None,
    }


def _public_town(state: Dict[str, Any]) -> List[Dict[str, Any]]:
    rows = []
    for target_id in state["town_face_up"]:
        spec = TOWN[target_id]
        rows.append({
            "id": target_id,
            "name_zh": spec.get("name_zh", ""),
            "name_en": spec.get("name_en", ""),
            "kind": spec["kind"],
            "coins": int(spec.get("coins", 0)),
            "requires": copy.deepcopy(spec.get("requires") or {}),
            "bonus": copy.deepcopy(spec.get("bonus") or {}),
        })
    return rows


# --------------------------------------------------------------------------- #
# Game class
# --------------------------------------------------------------------------- #

class TofuShifuGame:
    game_id = GAME_ID
    min_players = 2
    max_players = 4
    supported_player_counts = (2, 3, 4)
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        bot_delay_ms=600,
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Tofu Shifu game is still active. Reconnect to the existing room.",
        room_load_message="This Tofu Shifu game is still active. Reconnect to the existing room.",
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        notify_confirmed_end=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict[str, Any]:
        cfg = dict(config or {})
        if not CONFIG_VALIDATOR.is_valid(cfg):
            raise ValueError("Invalid Tofu Shifu configuration.")
        if not TofuShifuGame.min_players <= len(players) <= TofuShifuGame.max_players:
            raise ValueError("Tofu Shifu requires 2 to 4 players.")
        meta: Dict[str, Dict[str, Any]] = {}
        for player in players:
            pid = player.get("player_id")
            if not isinstance(pid, str) or not pid or pid in meta:
                raise ValueError("Player IDs must be unique nonempty strings.")
            meta[pid] = {
                "player_id": pid,
                "name": player.get("name", pid),
                "seat": player.get("seat", 0),
                "is_bot": bool(player.get("is_bot")),
            }
        order = sorted(meta, key=lambda pid: (meta[pid]["seat"], pid))
        seed = str(cfg.get("seed", secrets.token_hex(16)))
        target = int(cfg.get("objectives_to_win", DEFAULT_TARGET))
        state: Dict[str, Any] = {
            "game_id": GAME_ID,
            "version": 1,
            "config": {"seed": seed, "objectives_to_win": target},
            "seed": seed,
            "rng_counter": 0,
            "player_meta": meta,
            "turn_order": order,
            "first_player": order[0],
            "players": {pid: _new_player() for pid in order},
            "spaces": {space: [] for space in TOWN_SPACES},
            "market": [],
            "deck": [],
            "bag": [],
            "town_face_up": [],
            "town_stack": [],
            "round": 1,
            "turn_number": 1,
            "current_turn": None,
            "stage": "move",
            "turn": {},
            "game_over": False,
            "winner_ids": [],
            "result": None,
            "ready": [],
            "log": [],
            "games_played": 0,
        }
        rng = _rng(state)
        deck = list(range(len(CARDS)))
        rng.shuffle(deck)
        state["deck"] = deck
        for pid in order:
            state["players"][pid]["hand"] = [state["deck"].pop() for _ in range(START_HAND)]
        state["market"] = [state["deck"].pop() for _ in range(MARKET_SIZE)]
        bag = list(CUSTOMERS.keys())
        rng.shuffle(bag)
        state["bag"] = bag
        coin_cards = sorted((item for item in DATA["town_objectives"] if item["kind"] == "coin"),
                            key=lambda item: item["coins"])
        state["town_stack"] = [item["id"] for item in coin_cards]
        pool = [item["id"] for item in DATA["town_objectives"] if item["kind"] != "coin"]
        rng.shuffle(pool)
        state["town_face_up"] = pool[: len(order)]
        for index, pid in enumerate(order):
            state["players"][pid]["coins"] = START_COINS[min(index, len(START_COINS) - 1)]
        state["first_player"] = order[rng.randrange(len(order))]
        events: List[Dict[str, Any]] = []
        _start_turn(state, state["first_player"], events)
        return state

    @staticmethod
    def get_legal_actions(state: Dict[str, Any], player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["game_over"]:
            actions = []
            if not state["player_meta"][player_id].get("is_bot") and player_id not in state["ready"]:
                actions.append("confirm_end")
            actions.append("play_again")
            return actions
        if state["current_turn"] != player_id:
            return []
        actions = [STAGE_ACTION[state["stage"]]]
        if _skip_available(state, player_id):
            actions.append("skip_action")
        if _available_objectives(state, player_id):
            actions.append("complete_objective")
        return actions

    @staticmethod
    def apply_action(state: Dict[str, Any], player_id: str, action: Dict[str, Any]):
        events: List[Dict[str, Any]] = []
        if player_id not in state["players"]:
            return events, "You are not a player in this game."
        kind = action.get("type")
        if state["game_over"]:
            if kind not in ("confirm_end", "play_again"):
                return events, "The game is over."
            return events, _handle_end_action(state, player_id, kind, events)
        if kind in ("confirm_end", "play_again"):
            return events, "The game is not over yet."
        if state["current_turn"] != player_id:
            return events, "It is not your turn."
        handler = _HANDLERS.get(kind)
        if handler is None:
            return events, "Unknown action."
        error = handler(state, player_id, action, events)
        if error:
            return [], error
        return events, None

    @staticmethod
    def get_public_view(state: Dict[str, Any], viewer_id: str) -> Dict[str, Any]:
        players = [_public_player(state, pid, viewer_id) for pid in state["turn_order"]]
        own = state["players"].get(viewer_id)
        turn = state.get("turn", {})
        return {
            "game_id": GAME_ID,
            "you": viewer_id,
            "config": {"objectives_to_win": state["config"]["objectives_to_win"]},
            "round": state["round"],
            "turn_number": state["turn_number"],
            "first_player": state["first_player"],
            "current_turn": state["current_turn"],
            "stage": state["stage"],
            "turn": {
                "space": turn.get("space"),
                "copied": bool(turn.get("copied")),
                "extra_turns": int(turn.get("extra_turns", 0)),
                "town_claimed": bool(turn.get("town_claimed")),
            },
            "players": players,
            "spaces": {space: list(state["spaces"].get(space, [])) for space in TOWN_SPACES},
            "market": [{"card": _card_public(card_id), "price": MARKET_PRICES[index]}
                       for index, card_id in enumerate(state["market"])],
            "market_prices": list(MARKET_PRICES),
            "deck_count": len(state["deck"]),
            "bag_count": len(state["bag"]),
            "town_face_up": _public_town(state),
            "town_catalog": [
                {"id": item["id"], "name_zh": item.get("name_zh", ""), "name_en": item.get("name_en", ""),
                 "kind": item["kind"], "coins": int(item.get("coins", 0)),
                 "requires": copy.deepcopy(item.get("requires") or {}),
                 "bonus": copy.deepcopy(item.get("bonus") or {})}
                for item in DATA["town_objectives"]],
            "town_stack": [{"id": target_id, "coins": TOWN[target_id]["coins"],
                            "name_zh": TOWN[target_id]["name_zh"], "name_en": TOWN[target_id]["name_en"]}
                           for target_id in state["town_stack"]],
            "player_objectives": [
                {"id": item["id"], "name_zh": item.get("name_zh", ""), "name_en": item.get("name_en", ""),
                 "coins": int(item.get("coins", 0)), "requires": copy.deepcopy(item.get("requires") or {})}
                for item in DATA["player_objectives"]],
            "move_options": _move_options(state, viewer_id) if viewer_id in state["players"] else [],
            "copy_targets": (_copy_targets(state, viewer_id) if viewer_id in state["players"] else []),
            "skip_available": (_skip_available(state, viewer_id)
                               if viewer_id in state["players"] and not state["game_over"] else False),
            "available_objectives": (_available_objectives(state, viewer_id)
                                     if viewer_id in state["players"] and not state["game_over"] else []),
            "pending_tiles": ([_tile_public(tile_id) for tile_id in (turn.get("pending_tiles") or [])]
                              if state["current_turn"] == viewer_id else []),
            "rest_cards": len(own["rest"]) if own else 0,
            "legal_actions": TofuShifuGame.get_legal_actions(state, viewer_id),
            "log": copy.deepcopy(state["log"][-60:]),
            "result": copy.deepcopy(state["result"]),
            "winner_ids": list(state["winner_ids"]),
            "ready": list(state["ready"]),
            "game_over": state["game_over"],
        }

    @staticmethod
    def bot_move(state: Dict[str, Any], bot_id: str) -> Optional[Dict[str, Any]]:
        action = _bot_choose(state, bot_id)
        if action is None:
            return None
        return {**action, "delay_ms": 500}

    @staticmethod
    def serialize(state: Dict[str, Any]) -> Dict[str, Any]:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict[str, Any]) -> Dict[str, Any]:
        return copy.deepcopy(payload)
