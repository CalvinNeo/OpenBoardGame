"""Kariba (卡里巴湖, Reiner Knizia / Helvetiq) — animals jostle at the watering hole.

Rules implemented from the Helvetiq rulebook (64 cards, 2-4 players):
- Eight animals numbered 1 (mouse) to 8 (elephant), eight cards of each.
- Everyone starts with 5 cards. The rest forms the draw deck.
- On your turn play one or more cards of a single animal onto its numbered spot.
- If that spot then holds 3 or more cards, the herd chases away the nearest
  weaker animal (the highest occupied spot below it) and you take all of those
  cards as points. The mouse (1) can only chase the elephant (8).
- Refill your hand to 5 cards. Once the deck is empty, keep playing without
  drawing.
- The round ends when a player plays their last card and finishes the turn.
  Whoever collected the most cards wins.

Room options: ``rounds`` (1 or 3, scores add up) and ``open_draw`` (the
"experienced players" variant: three face-up cards you may draw from).
"""

import copy
import random
import secrets
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

from game.server_hooks import GameServerHooks

ANIMAL_VALUES = tuple(range(1, 9))
MOUSE = 1
ELEPHANT = 8
CARDS_PER_ANIMAL = 8
HAND_SIZE = 5
CHASE_THRESHOLD = 3
OPEN_DRAW_SLOTS = 3
ROUND_CHOICES = (1, 3)
DEFAULT_ROUNDS = 1

ANIMALS: Dict[int, Dict[str, str]] = {
    1: {"id": "mouse", "zh": "老鼠", "en": "Mouse"},
    2: {"id": "meerkat", "zh": "狐獴", "en": "Meerkat"},
    3: {"id": "zebra", "zh": "斑马", "en": "Zebra"},
    4: {"id": "giraffe", "zh": "长颈鹿", "en": "Giraffe"},
    5: {"id": "ostrich", "zh": "鸵鸟", "en": "Ostrich"},
    6: {"id": "cheetah", "zh": "猎豹", "en": "Cheetah"},
    7: {"id": "rhino", "zh": "犀牛", "en": "Rhino"},
    8: {"id": "elephant", "zh": "大象", "en": "Elephant"},
}

ACTION_TYPES = (
    "play",
    "draw_deck",
    "draw_open",
    "next_round",
    "confirm_end",
    "play_again",
)

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "animal": {"type": "integer", "minimum": MOUSE, "maximum": ELEPHANT},
        "count": {"type": "integer", "minimum": 1, "maximum": CARDS_PER_ANIMAL},
        "slot": {"type": "integer", "minimum": 0, "maximum": OPEN_DRAW_SLOTS - 1},
    },
    "required": ["type"],
    "additionalProperties": False,
}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "rounds": {"type": "integer", "enum": list(ROUND_CHOICES), "default": DEFAULT_ROUNDS},
        "open_draw": {"type": "boolean", "default": False},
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
# Deck and small helpers
# --------------------------------------------------------------------------- #

def build_deck() -> List[Dict[str, Any]]:
    """Return the full 64-card deck in a fixed, reproducible order."""
    cards: List[Dict[str, Any]] = []
    for animal in ANIMAL_VALUES:
        for _ in range(CARDS_PER_ANIMAL):
            cards.append({"id": len(cards), "animal": animal})
    return cards


def _public_card(card: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if card is None:
        return None
    return {"id": card["id"], "animal": card["animal"]}


def _chase_target(stacks: Dict[str, List[Dict]], animal: int) -> Optional[int]:
    """Spot that a herd at ``animal`` chases away once it reaches three cards.

    A herd chases the nearest weaker animal, which may sit several spots away
    when the spots in between are empty. The mouse is the exception: it chases
    the elephant and nothing else.
    """
    if animal == MOUSE:
        return ELEPHANT if stacks.get(str(ELEPHANT)) else None
    for value in range(animal - 1, 0, -1):
        if stacks.get(str(value)):
            return value
    return None


def _config(config: Optional[Dict]) -> Dict[str, Any]:
    config = {} if config is None else config
    if not isinstance(config, dict) or set(config) - {"rounds", "open_draw", "seed"}:
        raise ValueError("invalid Kariba configuration")
    rounds = config.get("rounds", DEFAULT_ROUNDS)
    if type(rounds) is not int or rounds not in ROUND_CHOICES:
        raise ValueError("rounds must be 1 or 3")
    open_draw = config.get("open_draw", False)
    if type(open_draw) is not bool:
        raise ValueError("open_draw must be a boolean")
    result: Dict[str, Any] = {"rounds": rounds, "open_draw": open_draw}
    if "seed" in config:
        seed = config["seed"]
        if type(seed) is not int and not (isinstance(seed, str) and 1 <= len(seed) <= 80):
            raise ValueError("invalid seed")
        result["seed"] = seed
    return result


def _empty_stats() -> Dict[str, int]:
    return {
        "cards_played": 0,
        "cards_taken": 0,
        "captures": 0,
        "biggest_capture": 0,
    }


def _rng(state: Dict) -> random.Random:
    """Deterministic generator that survives serialization."""
    state["rng_counter"] = int(state.get("rng_counter", 0)) + 1
    return random.Random("{}:{}".format(state["base_seed"], state["rng_counter"]))


def _log(state: Dict, entry: Dict) -> None:
    entry = dict(entry)
    entry.setdefault("turn", state.get("turn_number", 0))
    entry.setdefault("round", state.get("round", 1))
    state["log"].append(entry)
    if len(state["log"]) > 120:
        state["log"] = state["log"][-120:]


def _emit(events: List[Dict], kind: str, payload: Dict) -> None:
    events.append({"type": "kariba:" + kind, "payload": dict(payload)})


def _human_ids(state: Dict) -> List[str]:
    return [
        pid for pid in state["turn_order"]
        if not state["player_meta"][pid].get("is_bot")
    ]


def _pile_breakdown(pile: List[Dict[str, Any]]) -> Dict[str, int]:
    counts = Counter(card["animal"] for card in pile)
    return {str(animal): counts[animal] for animal in ANIMAL_VALUES if counts[animal]}


def _refill_open_cards(state: Dict) -> None:
    """Reveal replacement cards for the open slots taken this turn."""
    slots = state["open_cards"]
    for index, card in enumerate(slots):
        if card is None and state["deck"]:
            slots[index] = state["deck"].pop()


def _deal_round(state: Dict, starter_index: int) -> None:
    order = state["turn_order"]
    deck = build_deck()
    _rng(state).shuffle(deck)
    state["deck"] = deck
    state["stacks"] = {str(animal): [] for animal in ANIMAL_VALUES}
    if state["config"]["open_draw"]:
        state["open_cards"] = [None] * OPEN_DRAW_SLOTS
        _refill_open_cards(state)
    else:
        state["open_cards"] = []
    for pid in order:
        player = state["players"][pid]
        player["hand"] = []
        player["pile"] = []
        player["stats"] = _empty_stats()
        for _ in range(HAND_SIZE):
            player["hand"].append(state["deck"].pop())
    state["current_turn"] = order[starter_index % len(order)]
    state["turn_step"] = "play"
    state["ready"] = []


def _draw_sources_available(state: Dict) -> bool:
    return bool(state["deck"]) or any(card is not None for card in state["open_cards"])


# --------------------------------------------------------------------------- #
# Turn flow
# --------------------------------------------------------------------------- #

def _end_round(state: Dict, ended_by: Optional[str], events: List[Dict]) -> None:
    order = state["turn_order"]
    scores = {pid: len(state["players"][pid]["pile"]) for pid in order}
    piles = {pid: _pile_breakdown(state["players"][pid]["pile"]) for pid in order}
    state["round_history"].append({
        "round": state["round"],
        "scores": scores,
        "piles": piles,
        "ended_by": ended_by,
    })
    for pid in order:
        state["totals"][pid] = int(state["totals"].get(pid, 0)) + scores[pid]
    state["ready"] = []
    state["current_turn"] = None
    state["turn_step"] = "play"
    _log(state, {"kind": "round_over", "round": state["round"], "scores": scores})
    if state["round"] < state["config"]["rounds"]:
        state["phase"] = "round_over"
        _emit(events, "round_over", {"round": state["round"], "scores": scores})
        if not _human_ids(state):
            _start_next_round(state, events)
        return
    best = max(state["totals"].values())
    state["phase"] = "game_over"
    state["game_over"] = True
    state["winner_ids"] = [pid for pid in order if state["totals"][pid] == best]
    state["end_reason"] = "last_card"
    _log(state, {"kind": "game_over", "winner_ids": list(state["winner_ids"]), "totals": dict(state["totals"])})
    _emit(events, "game_over", {
        "round": state["round"],
        "scores": scores,
        "winner_ids": list(state["winner_ids"]),
        "totals": dict(state["totals"]),
    })


def _start_next_round(state: Dict, events: List[Dict]) -> None:
    state["round"] = int(state["round"]) + 1
    state["phase"] = "playing"
    _deal_round(state, state["round"] - 1)
    _log(state, {"kind": "next_round", "round": state["round"], "starter": state["current_turn"]})
    _emit(events, "next_round", {
        "round": state["round"],
        "starter": state["current_turn"],
    })


def _finish_turn(state: Dict, pid: str, events: List[Dict]) -> None:
    if state["config"]["open_draw"]:
        _refill_open_cards(state)
    state["turn_number"] = int(state.get("turn_number", 0)) + 1
    player = state["players"][pid]
    if not player["hand"]:
        _end_round(state, pid, events)
        return
    order = state["turn_order"]
    state["current_turn"] = order[(order.index(pid) + 1) % len(order)]
    state["turn_step"] = "play"
    _emit(events, "turn", {"player_id": state["current_turn"], "turn_number": state["turn_number"]})


def _maybe_end_draw(state: Dict, pid: str, events: List[Dict]) -> None:
    player = state["players"][pid]
    if len(player["hand"]) >= HAND_SIZE or not _draw_sources_available(state):
        _finish_turn(state, pid, events)


def _act_play(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    animal = action.get("animal")
    count = action.get("count", 1)
    if type(animal) is not int or animal not in ANIMAL_VALUES:
        return "Choose an animal to play."
    if type(count) is not int or count < 1:
        return "Choose how many cards to play."
    player = state["players"][pid]
    matching = [card for card in player["hand"] if card["animal"] == animal]
    if count > len(matching):
        return "You do not hold that many cards of this animal."

    played = matching[:count]
    player["hand"] = [card for card in player["hand"] if card not in played]
    stack = state["stacks"][str(animal)]
    stack.extend(played)
    player["stats"]["cards_played"] += count

    scare: Optional[Dict[str, int]] = None
    if len(stack) >= CHASE_THRESHOLD:
        target = _chase_target(state["stacks"], animal)
        if target is not None:
            taken = state["stacks"][str(target)]
            state["stacks"][str(target)] = []
            player["pile"].extend(taken)
            stats = player["stats"]
            stats["cards_taken"] += len(taken)
            stats["captures"] += 1
            stats["biggest_capture"] = max(stats["biggest_capture"], len(taken))
            scare = {"target": target, "taken": len(taken)}

    payload = {
        "player_id": pid,
        "animal": animal,
        "count": count,
        "stack": len(stack),
        "scare": scare,
    }
    _log(state, {"kind": "play", **payload})
    _emit(events, "play", payload)

    if len(player["hand"]) < HAND_SIZE:
        if state["config"]["open_draw"] and _draw_sources_available(state):
            state["turn_step"] = "draw"
            _emit(events, "draw_phase", {"player_id": pid, "need": HAND_SIZE - len(player["hand"])})
            return None
        need = HAND_SIZE - len(player["hand"])
        drawn = [state["deck"].pop() for _ in range(min(need, len(state["deck"])))]
        player["hand"].extend(drawn)
    _finish_turn(state, pid, events)
    return None


def _act_draw_deck(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    player = state["players"][pid]
    need = HAND_SIZE - len(player["hand"])
    if need <= 0:
        return "Your hand is already full."
    if not state["deck"]:
        return "The deck is empty."
    count = action.get("count", need)
    if type(count) is not int or count < 1:
        return "Choose how many cards to draw."
    count = min(count, need, len(state["deck"]))
    drawn = [state["deck"].pop() for _ in range(count)]
    player["hand"].extend(drawn)
    payload = {"player_id": pid, "count": len(drawn), "source": "deck"}
    _log(state, {"kind": "draw", **payload})
    _emit(events, "draw", payload)
    _maybe_end_draw(state, pid, events)
    return None


def _act_draw_open(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    slot = action.get("slot")
    slots = state["open_cards"]
    if type(slot) is not int or not 0 <= slot < len(slots):
        return "Choose an open card."
    card = slots[slot]
    if card is None:
        return "That open card has already been taken."
    player = state["players"][pid]
    if len(player["hand"]) >= HAND_SIZE:
        return "Your hand is already full."
    slots[slot] = None
    player["hand"].append(card)
    payload = {"player_id": pid, "count": 1, "source": "open", "slot": slot, "animal": card["animal"]}
    _log(state, {"kind": "draw", **payload})
    _emit(events, "draw", payload)
    _maybe_end_draw(state, pid, events)
    return None


def _handle_round_over(state: Dict, pid: str, action: Dict, events: List[Dict]) -> Optional[str]:
    if action.get("type") != "next_round":
        return "The round is over."
    if pid not in state["ready"]:
        state["ready"].append(pid)
    _emit(events, "ready", {"player_id": pid, "ready": list(state["ready"])})
    if set(_human_ids(state)) <= set(state["ready"]):
        _start_next_round(state, events)
    return None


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
        fresh = KaribaGame.init_game(
            {"rounds": state["config"]["rounds"], "open_draw": state["config"]["open_draw"]},
            [dict(meta) for meta in state["player_meta"].values()],
        )
        state.clear()
        state.update(fresh)
        state["games_played"] = games_played
        _emit(events, "play_again", {"games_played": games_played})
        return None
    return "The game is over."


# --------------------------------------------------------------------------- #
# Options (shared by the UI, the bot and the validator)
# --------------------------------------------------------------------------- #

def _play_options(state: Dict, pid: str) -> List[Dict[str, Any]]:
    """Every play ``pid`` could make, with what each card count would do.

    Reads only the player's own hand plus public table information.
    """
    player = state["players"][pid]
    held = Counter(card["animal"] for card in player["hand"])
    options: List[Dict[str, Any]] = []
    for animal in sorted(held):
        stack = state["stacks"][str(animal)]
        previews: List[Dict[str, Any]] = []
        for count in range(1, held[animal] + 1):
            after = len(stack) + count
            target = _chase_target(state["stacks"], animal) if after >= CHASE_THRESHOLD else None
            previews.append({
                "count": count,
                "stack_after": after,
                "triggers": after >= CHASE_THRESHOLD,
                "target": target,
                "gain": len(state["stacks"][str(target)]) if target is not None else 0,
            })
        options.append({
            "animal": animal,
            "held": held[animal],
            "stack": len(stack),
            "target": _chase_target(state["stacks"], animal),
            "previews": previews,
        })
    return options


def _options(state: Dict, pid: str) -> Optional[Dict[str, Any]]:
    if state["phase"] != "playing" or pid not in state["players"]:
        return None
    if state["current_turn"] != pid:
        return None
    if state["turn_step"] == "play":
        return {"step": "play", "plays": _play_options(state, pid)}
    player = state["players"][pid]
    return {
        "step": "draw",
        "need": max(0, HAND_SIZE - len(player["hand"])),
        "deck_count": len(state["deck"]),
        "open_slots": [
            index for index, card in enumerate(state["open_cards"]) if card is not None
        ],
    }


# --------------------------------------------------------------------------- #
# Bot
# --------------------------------------------------------------------------- #

def _bot_play(state: Dict, bot_id: str) -> Optional[Dict[str, Any]]:
    """Score every legal play from public information plus the bot's own hand.

    The score rewards cards captured now and next-turn captures the bot can
    still set up, and it penalises leaving a herd one card away from chasing
    when the cards it would take are valuable to whoever holds the last card.
    """
    player = state["players"][bot_id]
    hand = Counter(card["animal"] for card in player["hand"])
    if not hand:
        return None
    stacks = {animal: len(state["stacks"][str(animal)]) for animal in ANIMAL_VALUES}
    gone = Counter()
    for other in state["players"].values():
        gone.update(card["animal"] for card in other["pile"])
    rival_cards = sum(
        len(other["hand"]) for pid, other in state["players"].items() if pid != bot_id
    )
    unseen = {
        animal: max(0, CARDS_PER_ANIMAL - stacks[animal] - hand.get(animal, 0) - gone[animal])
        for animal in ANIMAL_VALUES
    }
    unseen_total = sum(unseen.values())
    deck_left = len(state["deck"])

    def rival_odds(animal: int) -> float:
        """Chance that some opponent holds at least one card of ``animal``."""
        if rival_cards <= 0 or unseen_total <= 0 or unseen[animal] <= 0:
            return 0.0
        miss = 1.0 - unseen[animal] / unseen_total
        return 1.0 - (miss ** min(rival_cards, unseen_total))

    def table_after(animal: int, count: int) -> Tuple[Dict[int, int], Optional[int], int]:
        after = dict(stacks)
        after[animal] += count
        target: Optional[int] = None
        gain = 0
        if after[animal] >= CHASE_THRESHOLD:
            below = [
                value for value in range(animal - 1, 0, -1) if after[value] > 0
            ]
            if animal == MOUSE:
                target = ELEPHANT if after[ELEPHANT] > 0 else None
            else:
                target = below[0] if below else None
            if target is not None:
                gain = after[target]
                after[target] = 0
        return after, target, gain

    def nearest_weaker(after: Dict[int, int], animal: int) -> Optional[int]:
        if animal == MOUSE:
            return ELEPHANT if after[ELEPHANT] > 0 else None
        for value in range(animal - 1, 0, -1):
            if after[value] > 0:
                return value
        return None

    rng = _rng(state)
    best: Optional[Tuple[float, Dict[str, Any]]] = None
    for animal in sorted(hand):
        for count in range(1, hand[animal] + 1):
            after, target, gain = table_after(animal, count)
            triggered = after[animal] >= CHASE_THRESHOLD and stacks[animal] + count >= CHASE_THRESHOLD
            risk = 0.0
            for other in ANIMAL_VALUES:
                if after[other] < CHASE_THRESHOLD - 1:
                    continue
                victim = nearest_weaker(after, other)
                if victim is not None:
                    risk += rival_odds(other) * after[victim]
            own = 0.0
            for other, held in hand.items():
                left = held - (count if other == animal else 0)
                if left <= 0:
                    continue
                victim = nearest_weaker(after, other)
                if victim is None:
                    continue
                if after[other] + left >= CHASE_THRESHOLD:
                    own += after[victim]
                elif after[other] + left >= CHASE_THRESHOLD - 1 and deck_left > 0:
                    own += 0.35 * after[victim]
            waste = 0
            if triggered and gain == 0:
                waste = count
            score = 10.0 * gain + 2.2 * own - 3.2 * risk - 0.5 * count - 2.5 * waste
            if triggered and gain == 0:
                score -= 3.0
            if animal == MOUSE and target != ELEPHANT:
                score -= 4.0
            score += rng.random() * 0.6
            candidate = {"type": "play", "animal": animal, "count": count}
            if best is None or score > best[0]:
                best = (score, candidate)
    return best[1] if best else None


def _bot_draw(state: Dict, bot_id: str) -> Optional[Dict[str, Any]]:
    player = state["players"][bot_id]
    need = HAND_SIZE - len(player["hand"])
    if need <= 0:
        return None
    hand = Counter(card["animal"] for card in player["hand"])
    rng = _rng(state)
    best_slot: Optional[int] = None
    best_score = -1.0
    for index, card in enumerate(state["open_cards"]):
        if card is None:
            continue
        animal = card["animal"]
        score = 1.0 + 0.4 * rng.random()
        if hand.get(animal):
            score += 1.2
        if len(state["stacks"][str(animal)]) + hand.get(animal, 0) + 1 >= CHASE_THRESHOLD:
            target = _chase_target(state["stacks"], animal)
            if target is not None:
                score += 2.5 + 0.5 * len(state["stacks"][str(target)])
        if animal == MOUSE and state["stacks"][str(ELEPHANT)]:
            score += 1.5
        if score > best_score:
            best_slot, best_score = index, score
    if best_slot is not None and (best_score > 2.0 or not state["deck"]):
        return {"type": "draw_open", "slot": best_slot, "delay_ms": 400}
    if state["deck"]:
        return {"type": "draw_deck", "count": min(need, len(state["deck"])), "delay_ms": 400}
    return None


def _bot_choose(state: Dict, bot_id: str) -> Optional[Dict[str, Any]]:
    if state["phase"] != "playing" or state["current_turn"] != bot_id:
        return None
    if state["turn_step"] == "draw":
        return _bot_draw(state, bot_id)
    action = _bot_play(state, bot_id)
    return {**action, "delay_ms": 650} if action else None


# --------------------------------------------------------------------------- #
# Game module
# --------------------------------------------------------------------------- #

class KaribaGame:
    game_id = "kariba"
    min_players = 2
    max_players = 4
    supported_player_counts = (2, 3, 4)
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Kariba game is still active. Reconnect to the existing room.",
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        notify_confirmed_end=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not KaribaGame.min_players <= len(players) <= KaribaGame.max_players:
            raise ValueError("Kariba requires 2 to 4 players")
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
                pid: {"hand": [], "pile": [], "stats": _empty_stats()}
                for pid in order
            },
            "stacks": {str(animal): [] for animal in ANIMAL_VALUES},
            "deck": [],
            "open_cards": [],
            "current_turn": None,
            "turn_step": "play",
            "turn_number": 0,
            "round": 1,
            "round_history": [],
            "totals": {pid: 0 for pid in order},
            "phase": "playing",
            "game_over": False,
            "winner_ids": [],
            "ready": [],
            "end_reason": None,
            "log": [],
            "games_played": 0,
        }
        _deal_round(state, 0)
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
        if state["phase"] == "round_over":
            if is_bot or player_id in state["ready"]:
                return []
            return ["next_round"]
        if state["current_turn"] != player_id:
            return []
        player = state["players"][player_id]
        if state["turn_step"] == "play":
            return ["play"] if player["hand"] else []
        if len(player["hand"]) >= HAND_SIZE:
            return []
        actions = []
        if state["deck"]:
            actions.append("draw_deck")
        if any(card is not None for card in state["open_cards"]):
            actions.append("draw_open")
        return actions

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
        if state["phase"] == "round_over":
            error = _handle_round_over(state, player_id, action, events)
            return ([] if error else events), error
        if state["current_turn"] != player_id:
            return [], "It is not your turn."
        if state["turn_step"] == "play":
            if kind != "play":
                return [], "Play a set of matching animal cards first."
            error = _act_play(state, player_id, action, events)
        else:
            if kind == "draw_deck":
                error = _act_draw_deck(state, player_id, action, events)
            elif kind == "draw_open":
                error = _act_draw_open(state, player_id, action, events)
            else:
                return [], "Finish drawing your cards first."
        return ([] if error else events), error

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        order = state["turn_order"]
        reveal = state["phase"] in ("round_over", "game_over")
        players = []
        for pid in order:
            player = state["players"][pid]
            meta = state["player_meta"][pid]
            players.append({
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "hand_count": len(player["hand"]),
                "pile_count": len(player["pile"]),
                "total_score": int(state["totals"].get(pid, 0)),
                "round_scores": [int(entry["scores"].get(pid, 0)) for entry in state["round_history"]],
                "stats": dict(player["stats"]) if reveal else None,
            })
        stacks = []
        for animal in ANIMAL_VALUES:
            stacks.append({
                "animal": animal,
                "count": len(state["stacks"][str(animal)]),
                "target": _chase_target(state["stacks"], animal),
            })
        own = state["players"].get(viewer_id)
        summary = None
        if reveal and state["round_history"]:
            latest = state["round_history"][-1]
            rows = sorted(
                players,
                key=lambda row: (-row["total_score"], -latest["scores"].get(row["player_id"], 0), order.index(row["player_id"])),
            )
            summary = {
                "phase": state["phase"],
                "round": state["round"],
                "rounds": state["config"]["rounds"],
                "reason": state.get("end_reason"),
                "ended_by": latest.get("ended_by"),
                "rows": [
                    {
                        "player_id": row["player_id"],
                        "name": row["name"],
                        "is_winner": row["player_id"] in state["winner_ids"],
                        "pile_count": int(latest["scores"].get(row["player_id"], 0)),
                        "pile": dict(latest["piles"].get(row["player_id"], {})),
                        "round_scores": row["round_scores"],
                        "total": row["total_score"],
                        "stats": row["stats"] or {},
                    }
                    for row in rows
                ],
            }
        return {
            "game_id": KaribaGame.game_id,
            "you": viewer_id,
            "config": {
                "rounds": state["config"]["rounds"],
                "open_draw": state["config"]["open_draw"],
            },
            "phase": state["phase"],
            "turn_step": state["turn_step"],
            "game_over": state["game_over"],
            "current_turn": state["current_turn"],
            "turn_number": state["turn_number"],
            "round": state["round"],
            "players": players,
            "stacks": stacks,
            "deck_count": len(state["deck"]),
            "open_cards": [_public_card(card) for card in state["open_cards"]],
            "your_hand": [_public_card(card) for card in own["hand"]] if own else [],
            "legal_actions": KaribaGame.get_legal_actions(state, viewer_id),
            "options": _options(state, viewer_id),
            "ready": list(state["ready"]),
            "winner_ids": list(state["winner_ids"]),
            "summary": summary,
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


SERVER_HOOKS = KaribaGame.SERVER_HOOKS
supported_player_counts = KaribaGame.supported_player_counts
