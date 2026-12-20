"""Skyscraper (GoTown, Helvetiq 2017) — race to stack floors of two cards that sum to 9.

Rules implemented from the official Chinese rule sheet (54 cards):
- 32 floor cards (1-8, four each), 4 wild "?" cards, 18 special cards.
- A floor is two floor cards side by side that add up to 9.
- On your turn: draw 1 (unless you already hold 8 cards), play any number of
  cards in any order, then refill your hand to 3 cards if it is smaller.
- First player to finish the target number of floors (5, or 4 for the short
  game) wins immediately.

Rule clarifications that the sheet leaves open are documented in
``designs/task250.md``.
"""

import copy
import random
import secrets
from typing import Any, Dict, List, Optional, Tuple

from game.server_hooks import GameServerHooks

TARGET_CHOICES = (4, 5)
DEFAULT_TARGET = 5
FLOOR_SUM = 9
STARTING_HAND = 5
HAND_LIMIT = 8
HAND_REFILL = 3
FLOOR_VALUES = tuple(range(1, 9))
FLOOR_COPIES = 4
WILD_COUNT = 4
SPECIAL_COUNTS = (
    ("watchdog", 4),
    ("bone", 2),
    ("jackhammer", 3),
    ("wrecking_ball", 1),
    ("milkshake", 3),
    ("donut", 1),
    ("thief", 3),
    ("master_thief", 1),
)
DEMOLISH_TOOLS = ("jackhammer", "wrecking_ball")
THIEF_TOOLS = ("thief", "master_thief")

ACTION_TYPES = (
    "build",
    "steal_build",
    "watchdog",
    "bone",
    "demolish",
    "thief",
    "milkshake",
    "donut",
    "end_turn",
    "confirm_end",
    "play_again",
)

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "cards": {
            "type": "array",
            "items": {"type": "integer", "minimum": 0},
            "minItems": 2,
            "maxItems": 2,
            "uniqueItems": True,
        },
        "card_id": {"type": "integer", "minimum": 0},
        "target_player": {"type": "string", "minLength": 1, "maxLength": 80},
        "target_card_id": {"type": "integer", "minimum": 0},
        "floor_index": {"type": "integer", "minimum": 0},
    },
    "required": ["type"],
    "additionalProperties": False,
}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "target_floors": {"type": "integer", "enum": list(TARGET_CHOICES), "default": DEFAULT_TARGET},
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
# Cards
# --------------------------------------------------------------------------- #

def build_deck() -> List[Dict[str, Any]]:
    """Return the full 54-card deck in a fixed, reproducible order."""
    cards: List[Dict[str, Any]] = []
    for value in FLOOR_VALUES:
        for _ in range(FLOOR_COPIES):
            cards.append({"id": len(cards), "kind": "floor", "value": value, "wild": False})
    for _ in range(WILD_COUNT):
        cards.append({"id": len(cards), "kind": "wild", "value": None, "wild": True})
    for kind, count in SPECIAL_COUNTS:
        for _ in range(count):
            cards.append({"id": len(cards), "kind": kind, "value": None, "wild": False})
    return cards


def _as_floor_card(card: Dict[str, Any], value: Optional[int] = None) -> Dict[str, Any]:
    return {
        "id": card["id"],
        "kind": card["kind"],
        "value": card["value"] if value is None else value,
        "wild": bool(card.get("wild")),
    }


def _public_card(card: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": card["id"],
        "kind": card["kind"],
        "value": card.get("value"),
        "wild": bool(card.get("wild")),
    }


# --------------------------------------------------------------------------- #
# Config and state
# --------------------------------------------------------------------------- #

def _config(config: Optional[Dict]) -> Dict:
    config = {} if config is None else config
    if not isinstance(config, dict) or set(config) - {"target_floors", "seed"}:
        raise ValueError("invalid Skyscraper configuration")
    target = config.get("target_floors", DEFAULT_TARGET)
    if type(target) is not int or target not in TARGET_CHOICES:
        raise ValueError("target_floors must be 4 or 5")
    result: Dict[str, Any] = {"target_floors": target}
    if "seed" in config:
        seed = config["seed"]
        if type(seed) is not int and not (isinstance(seed, str) and 1 <= len(seed) <= 80):
            raise ValueError("invalid seed")
        result["seed"] = seed
    return result


def _empty_stats() -> Dict[str, int]:
    return {
        "built": 0,
        "lost_demolished": 0,
        "lost_stolen": 0,
        "cards_played": 0,
        "cards_stolen": 0,
        "skips_caused": 0,
        "skipped": 0,
        "watchdogs": 0,
    }


def _rng(state: Dict) -> random.Random:
    """Deterministic generator that survives serialization."""
    state["rng_counter"] = int(state.get("rng_counter", 0)) + 1
    return random.Random("{}:{}".format(state["base_seed"], state["rng_counter"]))


def _draw(state: Dict, count: int) -> List[Dict[str, Any]]:
    drawn: List[Dict[str, Any]] = []
    for _ in range(count):
        if not state["deck"] and state["discard"]:
            state["deck"] = list(state["discard"])
            state["discard"] = []
            _rng(state).shuffle(state["deck"])
            _log(state, {"kind": "reshuffle", "count": len(state["deck"])})
        if not state["deck"]:
            break
        drawn.append(state["deck"].pop())
    return drawn


def _log(state: Dict, entry: Dict) -> None:
    entry = dict(entry)
    entry.setdefault("turn", state.get("turn_number", 0))
    state["log"].append(entry)
    if len(state["log"]) > 80:
        state["log"] = state["log"][-80:]


def _emit(events: List[Dict], kind: str, payload: Dict) -> None:
    events.append({"type": "skyscraper:" + kind, "payload": dict(payload)})


def _next_player(state: Dict, pid: str) -> str:
    order = state["turn_order"]
    return order[(order.index(pid) + 1) % len(order)]


def _take_from_hand(player: Dict, card_id: Any) -> Optional[Dict[str, Any]]:
    for index, card in enumerate(player["hand"]):
        if card["id"] == card_id:
            return player["hand"].pop(index)
    return None


# --------------------------------------------------------------------------- #
# Legal options
# --------------------------------------------------------------------------- #

def _options(state: Dict, pid: str, *, ignore_turn: bool = False) -> Optional[Dict[str, List]]:
    """Every action ``pid`` could legally take right now, with concrete targets.

    Reads only the player's own hand plus public table information, so the same
    function serves the UI, the bot and the server-side validator.
    """
    if state["phase"] != "playing" or pid not in state["players"]:
        return None
    if not ignore_turn and state["current_turn"] != pid:
        return None
    player = state["players"][pid]
    hand = player["hand"]
    numbers = [card for card in hand if card["kind"] == "floor"]
    wilds = [card for card in hand if card["kind"] == "wild"]
    rivals = [other for other in state["turn_order"] if other != pid]

    build_pairs: List[List[int]] = []
    seen = set()
    for index, first in enumerate(numbers):
        for second in numbers[index + 1:]:
            if first["value"] + second["value"] == FLOOR_SUM:
                key = tuple(sorted((first["id"], second["id"])))
                if key not in seen:
                    seen.add(key)
                    build_pairs.append(list(key))
    # A wild pairs with any single number card, but never with another wild.
    for wild in wilds:
        for number in numbers:
            key = tuple(sorted((wild["id"], number["id"])))
            if key not in seen:
                seen.add(key)
                build_pairs.append(list(key))

    steal_builds: List[Dict] = []
    for opponent in rivals:
        floors = state["players"][opponent]["floors"]
        if not floors or floors[-1]["watchdog"]:
            continue
        top_cards = floors[-1]["cards"]
        for number in numbers:
            for target in top_cards:
                if number["value"] + target["value"] == FLOOR_SUM:
                    steal_builds.append({
                        "card_id": number["id"],
                        "target_player": opponent,
                        "target_card_id": target["id"],
                    })

    watchdog: List[Dict] = []
    watchdog_cards = [card for card in hand if card["kind"] == "watchdog"]
    if watchdog_cards:
        for index, floor in enumerate(player["floors"]):
            if not floor["watchdog"]:
                for card in watchdog_cards:
                    watchdog.append({"card_id": card["id"], "floor_index": index})

    bones: List[Dict] = []
    bone_cards = [card for card in hand if card["kind"] == "bone"]
    if bone_cards:
        for owner in state["turn_order"]:
            for index, floor in enumerate(state["players"][owner]["floors"]):
                if floor["watchdog"]:
                    for card in bone_cards:
                        bones.append({
                            "card_id": card["id"],
                            "target_player": owner,
                            "floor_index": index,
                        })

    demolish: List[Dict] = []
    for card in hand:
        if card["kind"] not in DEMOLISH_TOOLS:
            continue
        for opponent in rivals:
            floors = state["players"][opponent]["floors"]
            if not floors:
                continue
            if card["kind"] == "jackhammer" and floors[-1]["watchdog"]:
                continue
            demolish.append({
                "card_id": card["id"],
                "tool": card["kind"],
                "target_player": opponent,
            })

    thief: List[Dict] = []
    for card in hand:
        if card["kind"] == "master_thief":
            if any(state["players"][other]["hand"] for other in rivals):
                thief.append({"card_id": card["id"], "tool": "master_thief", "target_player": None})
        elif card["kind"] == "thief":
            for opponent in rivals:
                if state["players"][opponent]["hand"]:
                    thief.append({"card_id": card["id"], "tool": "thief", "target_player": opponent})

    milkshake: List[Dict] = []
    for card in hand:
        if card["kind"] == "milkshake":
            for opponent in rivals:
                milkshake.append({"card_id": card["id"], "target_player": opponent})

    donut = [{"card_id": card["id"]} for card in hand if card["kind"] == "donut"]

    return {
        "build_pairs": build_pairs,
        "steal_builds": steal_builds,
        "watchdog": watchdog,
        "bones": bones,
        "demolish": demolish,
        "thief": thief,
        "milkshake": milkshake,
        "donut": donut,
    }


def _option_names(options: Dict[str, List]) -> List[str]:
    names = []
    for key, name in (
        ("build_pairs", "build"),
        ("steal_builds", "steal_build"),
        ("watchdog", "watchdog"),
        ("bones", "bone"),
        ("demolish", "demolish"),
        ("thief", "thief"),
        ("milkshake", "milkshake"),
        ("donut", "donut"),
    ):
        if options[key]:
            names.append(name)
    names.append("end_turn")
    return names


def _match(options: List[Dict], action: Dict, keys: Tuple[str, ...]) -> Optional[Dict]:
    for option in options:
        if all(action.get(key) == option.get(key) for key in keys):
            return option
    return None


# --------------------------------------------------------------------------- #
# Turn flow
# --------------------------------------------------------------------------- #

def _finish(state: Dict, winner_ids: List[str], events: List[Dict], reason: str) -> None:
    state["phase"] = "game_over"
    state["game_over"] = True
    state["current_turn"] = None
    state["extra_turns"] = 0
    state["winner_ids"] = list(winner_ids)
    state["end_reason"] = reason
    state["ready"] = [
        pid for pid in state["turn_order"] if state["player_meta"][pid].get("is_bot")
    ]
    _log(state, {"kind": "game_over", "winner_ids": list(winner_ids), "reason": reason})
    _emit(events, "game_over", {"winner_ids": list(winner_ids), "reason": reason})


def _check_win(state: Dict, pid: str, events: List[Dict]) -> bool:
    if state["phase"] != "playing":
        return True
    if len(state["players"][pid]["floors"]) >= state["config"]["target_floors"]:
        _finish(state, [pid], events, "target")
        return True
    return False


def _maybe_finish_stalled(state: Dict, events: List[Dict]) -> None:
    """End the game when nobody can ever build again (cards ran out, or all hands are stuck)."""
    if state["phase"] != "playing":
        return
    stalled = False
    if not state["deck"] and not state["discard"]:
        productive = False
        for pid in state["turn_order"]:
            options = _options(state, pid, ignore_turn=True)
            if options and any(
                options[key] for key in ("build_pairs", "steal_builds", "demolish", "thief", "bones")
            ):
                productive = True
                break
        stalled = not productive
    if not stalled and state["idle_turns"] >= max(2, len(state["turn_order"])) * 2:
        stalled = True
    if stalled:
        best = max(len(state["players"][pid]["floors"]) for pid in state["turn_order"])
        winners = [
            pid for pid in state["turn_order"]
            if len(state["players"][pid]["floors"]) == best
        ]
        _finish(state, winners, events, "stalled")


def _begin_turn(state: Dict, pid: str, events: List[Dict]) -> None:
    for _ in range(len(state["turn_order"]) * 2 + 2):
        player = state["players"][pid]
        if not player["pending_milkshakes"] and not player["skip_turns"]:
            break
        donut_skip = player["skip_turns"] > 0
        milkshakes = list(player["pending_milkshakes"])
        state["discard"].extend(milkshakes)
        player["pending_milkshakes"] = []
        player["skip_turns"] = 0
        player["stats"]["skipped"] += 1
        state["turn_number"] += 1
        payload = {
            "player_id": pid,
            "turn_number": state["turn_number"],
            "milkshakes": len(milkshakes),
            "donut": donut_skip,
        }
        _log(state, {"kind": "skip", **payload})
        _emit(events, "turn_skipped", payload)
        pid = _next_player(state, pid)
    state["current_turn"] = pid
    state["turn_number"] += 1
    state["played_this_turn"] = 0
    player = state["players"][pid]
    drew = 0
    if len(player["hand"]) < HAND_LIMIT:
        drawn = _draw(state, 1)
        player["hand"].extend(drawn)
        drew = len(drawn)
    if drew:
        state["idle_turns"] = 0
    payload = {"player_id": pid, "turn_number": state["turn_number"], "drew": bool(drew)}
    _log(state, {"kind": "turn", **payload})
    _emit(events, "turn_started", payload)


def _end_turn(state: Dict, pid: str, events: List[Dict]) -> None:
    player = state["players"][pid]
    if state["played_this_turn"]:
        state["idle_turns"] = 0
    else:
        state["idle_turns"] += 1
    refilled = 0
    if len(player["hand"]) < HAND_REFILL:
        drawn = _draw(state, HAND_REFILL - len(player["hand"]))
        player["hand"].extend(drawn)
        refilled = len(drawn)
        if refilled:
            state["idle_turns"] = 0
    _emit(events, "turn_ended", {"player_id": pid, "refilled": refilled})
    if state["extra_turns"] > 0:
        state["extra_turns"] -= 1
        nxt = pid
    else:
        nxt = _next_player(state, pid)
    _begin_turn(state, nxt, events)
    _maybe_finish_stalled(state, events)


# --------------------------------------------------------------------------- #
# Action effects
# --------------------------------------------------------------------------- #

def _discard_floor(state: Dict, floor: Dict) -> None:
    state["discard"].extend(floor["cards"])
    if floor.get("watchdog"):
        state["discard"].append(floor["watchdog"])


def _act_build(state: Dict, pid: str, action: Dict, options: Dict, events: List[Dict]) -> Optional[str]:
    cards = action.get("cards")
    if (
        not isinstance(cards, list)
        or len(cards) != 2
        or not all(type(card) is int for card in cards)
    ):
        return "Choose two cards that add up to 9."
    pair = sorted(cards)
    if pair not in options["build_pairs"]:
        return "Those two cards cannot build a floor."
    player = state["players"][pid]
    first = _take_from_hand(player, pair[0])
    second = _take_from_hand(player, pair[1])
    floor_cards = []
    for own, other in ((first, second), (second, first)):
        if own["wild"]:
            floor_cards.append(_as_floor_card(own, FLOOR_SUM - other["value"]))
        else:
            floor_cards.append(_as_floor_card(own))
    player["floors"].append({"cards": floor_cards, "watchdog": None})
    player["stats"]["built"] += 1
    player["stats"]["cards_played"] += 2
    state["played_this_turn"] += 1
    payload = {
        "player_id": pid,
        "cards": [_public_card(card) for card in floor_cards],
        "floor_index": len(player["floors"]) - 1,
    }
    _log(state, {"kind": "build", **payload})
    _emit(events, "build", payload)
    return None


def _act_steal_build(state: Dict, pid: str, action: Dict, options: Dict, events: List[Dict]) -> Optional[str]:
    option = _match(options["steal_builds"], action, ("card_id", "target_player", "target_card_id"))
    if option is None:
        return "That card cannot be stolen."
    player = state["players"][pid]
    victim = state["players"][option["target_player"]]
    own = _take_from_hand(player, option["card_id"])
    top = victim["floors"].pop()
    stolen = next(card for card in top["cards"] if card["id"] == option["target_card_id"])
    for card in top["cards"]:
        if card is not stolen:
            state["discard"].append(card)
    floor_cards = [_as_floor_card(own), _as_floor_card(stolen)]
    player["floors"].append({"cards": floor_cards, "watchdog": None})
    player["stats"]["built"] += 1
    player["stats"]["cards_played"] += 1
    victim["stats"]["lost_stolen"] += 1
    state["played_this_turn"] += 1
    payload = {
        "player_id": pid,
        "target_player": option["target_player"],
        "cards": [_public_card(card) for card in floor_cards],
        "stolen_card_id": stolen["id"],
        "floor_index": len(player["floors"]) - 1,
    }
    _log(state, {"kind": "steal_build", **payload})
    _emit(events, "steal_build", payload)
    return None


def _act_watchdog(state: Dict, pid: str, action: Dict, options: Dict, events: List[Dict]) -> Optional[str]:
    option = _match(options["watchdog"], action, ("card_id", "floor_index"))
    if option is None:
        return "A watchdog needs an unprotected floor of your own."
    player = state["players"][pid]
    card = _take_from_hand(player, option["card_id"])
    player["floors"][option["floor_index"]]["watchdog"] = card
    player["stats"]["watchdogs"] += 1
    player["stats"]["cards_played"] += 1
    state["played_this_turn"] += 1
    payload = {"player_id": pid, "floor_index": option["floor_index"]}
    _log(state, {"kind": "watchdog", **payload})
    _emit(events, "watchdog", payload)
    return None


def _act_bone(state: Dict, pid: str, action: Dict, options: Dict, events: List[Dict]) -> Optional[str]:
    option = _match(options["bones"], action, ("card_id", "target_player", "floor_index"))
    if option is None:
        return "There is no watchdog there."
    player = state["players"][pid]
    bone = _take_from_hand(player, option["card_id"])
    floor = state["players"][option["target_player"]]["floors"][option["floor_index"]]
    state["discard"].append(bone)
    state["discard"].append(floor["watchdog"])
    floor["watchdog"] = None
    player["stats"]["cards_played"] += 1
    state["played_this_turn"] += 1
    payload = {
        "player_id": pid,
        "target_player": option["target_player"],
        "floor_index": option["floor_index"],
    }
    _log(state, {"kind": "bone", **payload})
    _emit(events, "bone", payload)
    return None


def _act_demolish(state: Dict, pid: str, action: Dict, options: Dict, events: List[Dict]) -> Optional[str]:
    option = _match(options["demolish"], action, ("card_id", "target_player"))
    if option is None:
        return "That floor cannot be demolished."
    player = state["players"][pid]
    victim = state["players"][option["target_player"]]
    tool = _take_from_hand(player, option["card_id"])
    state["discard"].append(tool)
    floor = victim["floors"].pop()
    _discard_floor(state, floor)
    player["stats"]["cards_played"] += 1
    victim["stats"]["lost_demolished"] += 1
    state["played_this_turn"] += 1
    payload = {
        "player_id": pid,
        "target_player": option["target_player"],
        "tool": option["tool"],
        "floor_index": len(victim["floors"]),
        "cards": [_public_card(card) for card in floor["cards"]],
        "watchdog": bool(floor.get("watchdog")),
    }
    _log(state, {"kind": "demolish", **payload})
    _emit(events, "demolish", payload)
    return None


def _act_thief(state: Dict, pid: str, action: Dict, options: Dict, events: List[Dict]) -> Optional[str]:
    card_id = action.get("card_id")
    option = next(
        (item for item in options["thief"]
         if item["card_id"] == card_id and item["target_player"] == action.get("target_player")),
        None,
    )
    if option is None:
        return "There is nothing to steal from that player."
    player = state["players"][pid]
    tool = _take_from_hand(player, option["card_id"])
    state["discard"].append(tool)
    targets = (
        [other for other in state["turn_order"] if other != pid]
        if option["tool"] == "master_thief"
        else [option["target_player"]]
    )
    taken = []
    for target in targets:
        victim = state["players"][target]
        if not victim["hand"]:
            continue
        index = _rng(state).randrange(len(victim["hand"]))
        card = victim["hand"].pop(index)
        player["hand"].append(card)
        player["stats"]["cards_stolen"] += 1
        taken.append(target)
    player["stats"]["cards_played"] += 1
    state["played_this_turn"] += 1
    # Never reveal which card was taken: only who lost one.
    payload = {"player_id": pid, "tool": option["tool"], "targets": taken}
    _log(state, {"kind": "thief", **payload})
    _emit(events, "thief", payload)
    return None


def _act_milkshake(state: Dict, pid: str, action: Dict, options: Dict, events: List[Dict]) -> Optional[str]:
    option = _match(options["milkshake"], action, ("card_id", "target_player"))
    if option is None:
        return "Choose an opponent for the milkshake."
    player = state["players"][pid]
    card = _take_from_hand(player, option["card_id"])
    state["players"][option["target_player"]]["pending_milkshakes"].append(card)
    player["stats"]["cards_played"] += 1
    player["stats"]["skips_caused"] += 1
    state["played_this_turn"] += 1
    payload = {"player_id": pid, "target_player": option["target_player"]}
    _log(state, {"kind": "milkshake", **payload})
    _emit(events, "milkshake", payload)
    return None


def _act_donut(state: Dict, pid: str, action: Dict, options: Dict, events: List[Dict]) -> Optional[str]:
    card_id = action.get("card_id")
    if not any(item["card_id"] == card_id for item in options["donut"]):
        return "You have no donut truck to play."
    player = state["players"][pid]
    card = _take_from_hand(player, card_id)
    state["discard"].append(card)
    for other in state["turn_order"]:
        if other != pid:
            state["players"][other]["skip_turns"] += 1
    state["extra_turns"] += 1
    player["stats"]["cards_played"] += 1
    player["stats"]["skips_caused"] += max(0, len(state["turn_order"]) - 1)
    state["played_this_turn"] += 1
    payload = {
        "player_id": pid,
        "skipped": [other for other in state["turn_order"] if other != pid],
    }
    _log(state, {"kind": "donut", **payload})
    _emit(events, "donut", payload)
    return None


_ACTION_HANDLERS = {
    "build": _act_build,
    "steal_build": _act_steal_build,
    "watchdog": _act_watchdog,
    "bone": _act_bone,
    "demolish": _act_demolish,
    "thief": _act_thief,
    "milkshake": _act_milkshake,
    "donut": _act_donut,
}


def _handle_end_action(state: Dict, pid: str, kind: str) -> Tuple[List[Dict], Optional[str]]:
    humans = [
        other for other in state["turn_order"]
        if not state["player_meta"][other].get("is_bot")
    ]
    if kind == "confirm_end":
        if pid not in state["ready"]:
            state["ready"].append(pid)
        return [{"type": "skyscraper:confirm_end", "payload": {"player_id": pid, "ready": list(state["ready"])}}], None
    if kind == "play_again":
        if not set(humans) <= set(state["ready"]):
            return [], "All players must confirm the final results first."
        games_played = int(state.get("games_played", 0)) + 1
        fresh = SkyscraperGame.init_game(
            {"target_floors": state["config"]["target_floors"]},
            [dict(meta) for meta in state["player_meta"].values()],
        )
        state.clear()
        state.update(fresh)
        state["games_played"] = games_played
        return [{"type": "skyscraper:play_again", "payload": {"games_played": games_played}}], None
    return [], "The game is over."


# --------------------------------------------------------------------------- #
# Bot
# --------------------------------------------------------------------------- #

def _bot_choose(state: Dict, bot_id: str) -> Optional[Dict]:
    """Heuristic bot. Reads only its own hand and public table information."""
    options = _options(state, bot_id)
    if options is None:
        return None
    players = state["players"]
    target = state["config"]["target_floors"]
    counts = {pid: len(players[pid]["floors"]) for pid in state["turn_order"]}
    rivals = [pid for pid in state["turn_order"] if pid != bot_id]
    danger = {pid for pid in rivals if counts[pid] >= target - 1}
    hand = players[bot_id]["hand"]
    wild_ids = {card["id"] for card in hand if card["wild"]}
    number_values = {card["value"] for card in hand if card["kind"] == "floor"}
    has_tool = any(card["kind"] in DEMOLISH_TOOLS for card in hand)
    most_rival_floors = max((counts[pid] for pid in rivals), default=0)

    candidates: List[Tuple[int, Dict]] = []

    def add(score: int, action: Dict) -> None:
        candidates.append((score, action))

    for pair in options["build_pairs"]:
        uses_wild = any(card_id in wild_ids for card_id in pair)
        add(100 - (12 if uses_wild else 0), {"type": "build", "cards": list(pair)})

    for option in options["steal_builds"]:
        victim = option["target_player"]
        score = 92 + 3 * counts[victim] + (8 if victim in danger else 0)
        add(score, {"type": "steal_build", "card_id": option["card_id"],
                    "target_player": victim, "target_card_id": option["target_card_id"]})

    for option in options["demolish"]:
        victim = option["target_player"]
        score = 58 + 10 * counts[victim] + (30 if victim in danger else 0)
        score += 4 if option["tool"] == "jackhammer" else 0
        add(score, {"type": "demolish", "card_id": option["card_id"], "target_player": victim})

    for option in options["donut"]:
        score = 52 + (36 if danger else 0) + 4 * most_rival_floors
        add(score, {"type": "donut", "card_id": option["card_id"]})

    for option in options["milkshake"]:
        victim = option["target_player"]
        if players[victim]["pending_milkshakes"]:
            continue
        score = 46 + 8 * counts[victim] + (32 if victim in danger else 0)
        add(score, {"type": "milkshake", "card_id": option["card_id"], "target_player": victim})

    for option in options["thief"]:
        low_hand = 25 if len(hand) < HAND_REFILL else 0
        if option["tool"] == "master_thief":
            add(42 + low_hand, {"type": "thief", "card_id": option["card_id"]})
            continue
        victim = option["target_player"]
        score = 34 + low_hand + 6 * counts[victim] + (10 if victim in danger else 0)
        add(score, {"type": "thief", "card_id": option["card_id"], "target_player": victim})

    for option in options["bones"]:
        victim = option["target_player"]
        if victim == bot_id:
            continue
        floors = players[victim]["floors"]
        if option["floor_index"] != len(floors) - 1:
            continue
        top_values = {card["value"] for card in floors[-1]["cards"]}
        can_steal = any(FLOOR_SUM - value in number_values for value in top_values)
        if not (has_tool or can_steal):
            continue
        score = 44 + 8 * counts[victim] + (28 if victim in danger else 0)
        add(score, {"type": "bone", "card_id": option["card_id"],
                    "target_player": victim, "floor_index": option["floor_index"]})

    own_floors = players[bot_id]["floors"]
    for option in options["watchdog"]:
        if option["floor_index"] != len(own_floors) - 1:
            continue
        score = 30 + (12 if counts[bot_id] >= target - 1 else 0)
        add(score, {"type": "watchdog", "card_id": option["card_id"], "floor_index": option["floor_index"]})

    if not candidates:
        return {"type": "end_turn"}
    score, action = max(candidates, key=lambda item: item[0])
    if score < 30:
        return {"type": "end_turn"}
    return action


def _public_bot_action(action: Dict) -> Dict:
    """Bot moves must not expose hand card ids before the move resolves."""
    public: Dict[str, Any] = {"type": action.get("type")}
    for key in ("target_player", "floor_index"):
        if key in action:
            public[key] = action[key]
    return public


# --------------------------------------------------------------------------- #
# Game module
# --------------------------------------------------------------------------- #

class SkyscraperGame:
    game_id = "skyscraper"
    min_players = 2
    max_players = 4
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility=_public_bot_action,
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Skyscraper game is still active. Reconnect to the existing room.",
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        notify_confirmed_end=True,
        requires_confirmed_end_to_reopen=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not SkyscraperGame.min_players <= len(players) <= SkyscraperGame.max_players:
            raise ValueError("Skyscraper requires 2 to 4 players")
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
                    "hand": [],
                    "floors": [],
                    "pending_milkshakes": [],
                    "skip_turns": 0,
                    "stats": _empty_stats(),
                }
                for pid in order
            },
            "deck": [],
            "discard": [],
            "current_turn": None,
            "turn_number": 0,
            "extra_turns": 0,
            "played_this_turn": 0,
            "idle_turns": 0,
            "phase": "playing",
            "game_over": False,
            "winner_ids": [],
            "ready": [],
            "end_reason": None,
            "log": [],
            "games_played": 0,
        }
        deck = build_deck()
        _rng(state).shuffle(deck)
        state["deck"] = deck
        for _ in range(STARTING_HAND):
            for pid in order:
                state["players"][pid]["hand"].append(state["deck"].pop())
        start = order[_rng(state).randrange(len(order))]
        _begin_turn(state, start, [])
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["phase"] == "game_over":
            if state["player_meta"][player_id].get("is_bot"):
                return []
            humans = [
                pid for pid in state["turn_order"]
                if not state["player_meta"][pid].get("is_bot")
            ]
            actions = []
            if player_id not in state["ready"]:
                actions.append("confirm_end")
            if set(humans) <= set(state["ready"]):
                actions.append("play_again")
            return actions
        options = _options(state, player_id)
        return [] if options is None else _option_names(options)

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "unknown player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        if state["phase"] == "game_over":
            return _handle_end_action(state, player_id, kind)
        if state["current_turn"] != player_id:
            return [], "It is not your turn."
        options = _options(state, player_id)
        if options is None:
            return [], "It is not your turn."
        events: List[Dict] = []
        if kind == "end_turn":
            _end_turn(state, player_id, events)
            return events, None
        handler = _ACTION_HANDLERS.get(kind)
        if handler is None:
            return [], "unknown action"
        error = handler(state, player_id, action, options, events)
        if error:
            return [], error
        if not _check_win(state, player_id, events):
            _maybe_finish_stalled(state, events)
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        target = state["config"]["target_floors"]
        reveal = state["phase"] == "game_over"
        players = []
        for pid in state["turn_order"]:
            player = state["players"][pid]
            meta = state["player_meta"][pid]
            players.append({
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "hand_count": len(player["hand"]),
                "floors": [
                    {
                        "cards": [_public_card(card) for card in floor["cards"]],
                        "watchdog": bool(floor.get("watchdog")),
                    }
                    for floor in player["floors"]
                ],
                "floor_count": len(player["floors"]),
                "milkshakes": len(player["pending_milkshakes"]),
                "skip_turns": player["skip_turns"],
                "stats": dict(player["stats"]) if reveal else None,
            })
        own = state["players"].get(viewer_id)
        summary = None
        if reveal:
            rows = sorted(
                players,
                key=lambda row: (-row["floor_count"], state["turn_order"].index(row["player_id"])),
            )
            summary = {
                "target_floors": target,
                "reason": state.get("end_reason"),
                "rows": [
                    {
                        "player_id": row["player_id"],
                        "name": row["name"],
                        "floor_count": row["floor_count"],
                        "is_winner": row["player_id"] in state["winner_ids"],
                        "floors": row["floors"],
                        "stats": row["stats"],
                    }
                    for row in rows
                ],
            }
        return {
            "game_id": SkyscraperGame.game_id,
            "you": viewer_id,
            "config": {"target_floors": target},
            "phase": state["phase"],
            "game_over": state["game_over"],
            "current_turn": state["current_turn"],
            "turn_number": state["turn_number"],
            "extra_turns": state["extra_turns"],
            "players": players,
            "your_hand": [_public_card(card) for card in own["hand"]] if own else [],
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "legal_actions": SkyscraperGame.get_legal_actions(state, viewer_id),
            "options": _options(state, viewer_id) if state["phase"] == "playing" else None,
            "ready": list(state["ready"]),
            "winner_ids": list(state["winner_ids"]),
            "end_reason": state.get("end_reason"),
            "summary": summary,
            "log": copy.deepcopy(state["log"]),
            "games_played": state.get("games_played", 0),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        action = _bot_choose(state, bot_id)
        return {**action, "delay_ms": 550} if action else None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)


SERVER_HOOKS = SkyscraperGame.SERVER_HOOKS
