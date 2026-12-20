"""Muffin Time (吸爆松饼) — an online adaptation of the chaotic card game.

Implemented rules
- Everyone starts with 3 cards. A turn is: optionally place 1 Trap face down
  (never more than 3 placed), then either draw 1 card or play 1 Action card.
- Counter cards and triggered Traps are answered in an explicit reaction
  window, so the whole table sees who can still answer before a card resolves.
- Hold exactly the winning number of cards (10 unless a card changes it),
  shout "It's Muffin Time!", and still hold exactly that many when your next
  turn starts to win.
- Every full round ends with a short review all players confirm, and the game
  ends with a final summary every player confirms before Play Again.

The card text lives in ``assets/muffin_time/cards.json``. Card names are the
official English names; the Chinese names and text are an unofficial
translation written for this build.
"""

import copy
import json
import random
import secrets
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from game.server_hooks import GameServerHooks


CATALOG_PATH = Path(__file__).parent / "assets" / "muffin_time" / "cards.json"
CATALOG = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
CARDS: Dict[str, Dict] = {card["key"]: card for card in CATALOG["cards"]}
ALL_KEYS = frozenset(CARDS)

START_HAND = 3
DEFAULT_TARGET = 10
MAX_TRAPS = 3
MIN_PLAYERS = 2
MAX_PLAYERS = 8
MAX_ROUNDS = 60

ACTION_FIELDS = {
    "place_trap": {"card_id", "replace_index"},
    "draw": set(),
    "play": {"card_id", "target_id", "target_ids", "mode", "number"},
    "flip_trap": {"trap_index", "target_id", "target_ids"},
    "counter": {"card_id", "target_id"},
    "pass": set(),
    "shout": set(),
    "choose": {"choice_id", "card_ids", "target_id", "option"},
    "next_round": set(),
    "confirm_end": set(),
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_FIELDS)},
        "game_token": {"type": "string"},
        "window_id": {"type": "integer", "minimum": 0},
        "card_id": {"type": "string"},
        "card_ids": {"type": "array", "items": {"type": "string"}, "uniqueItems": True, "maxItems": 80},
        "target_id": {"type": "string"},
        "target_ids": {
            "type": "array", "items": {"type": "string"},
            "minItems": 1, "maxItems": MAX_PLAYERS, "uniqueItems": True,
        },
        "mode": {"enum": ["target", "deck"]},
        "number": {"type": "integer", "minimum": 0, "maximum": 20},
        "trap_index": {"type": "integer", "minimum": 0, "maximum": MAX_TRAPS - 1},
        "replace_index": {"type": "integer", "minimum": 0, "maximum": MAX_TRAPS - 1},
        "choice_id": {"type": "integer", "minimum": 0},
        "option": {"type": "string"},
    },
    "required": ["type", "game_token", "window_id"],
    "additionalProperties": False,
}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"seed": {"oneOf": [
        {"type": "integer"}, {"type": "string", "minLength": 1, "maxLength": 80},
    ]}},
    "additionalProperties": False,
}

PHASES = ("playing", "reaction", "choice", "round_review", "final_review", "game_over")

# Counter-style effects. They answer the card directly below them on the stack
# instead of acting on their own.
COUNTER_OPS = frozenset({
    "cancel", "cancel_return", "cancel_remove", "cancel_take", "cancel_punish",
    "cancel_draw", "cancel_give_turn", "cancel_skip", "cancel_draw_same",
    "protect", "redirect", "redirect_actor", "share", "mirror_all", "double",
    "reverse_steal",
})
CANCEL_OPS = frozenset({
    "cancel", "cancel_return", "cancel_remove", "cancel_take", "cancel_punish",
    "cancel_draw", "cancel_give_turn", "cancel_skip", "cancel_draw_same",
    "reverse_steal",
})
STEAL_OPS = frozenset({"steal", "steal_all", "steal_each", "steal_same", "peek_take",
                         "give_this", "mg_guess"})
DISCARD_OPS = frozenset({
    "discard", "discard_all", "everyone_discard", "level_down", "discard_kind",
    "discard_self", "discard_choice", "keep_one", "new_you", "mg_loser_discard",
    "mg_report_discard",
})
GAIN_OPS = frozenset({
    "draw", "draw_bottom", "draw_bear", "target_draw", "level_up", "take_discard",
    "look_top", "barbershop", "draw_and_target_draw", "mg_winner_draw",
})
STATS = ("drawn", "played", "traps_placed", "traps_flipped", "counters", "gained",
         "lost", "shouts", "times_targeted")


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def _rng(state: Dict) -> random.Random:
    state["rng_counter"] += 1
    return random.Random("{}:{}".format(state["seed"], state["rng_counter"]))


def _hand(state: Dict, pid: str) -> List[str]:
    return state["players"][pid]["hand"]


def _next_player(state: Dict, pid: str, steps: int = 1) -> str:
    order = state["turn_order"]
    index = order.index(pid)
    return order[(index + steps * state["direction"]) % len(order)]


def _log(state: Dict, kind: str, player_id: Optional[str] = None, **extra) -> None:
    state["log_serial"] += 1
    row = {"number": state["log_serial"], "type": kind}
    if player_id is not None:
        row["player_id"] = player_id
    row.update(extra)
    state["history"].append(row)
    state["history"] = state["history"][-140:]


def _stat(state: Dict, pid: str, name: str, amount: int = 1) -> None:
    state["players"][pid]["stats"][name] = state["players"][pid]["stats"].get(name, 0) + amount


def _set_phase(state: Dict, phase: str, force: bool = False) -> None:
    """Switch phase and bump the action window whenever something new starts."""
    if force or state["phase"] != phase:
        state["phase"] = phase
        state["window_id"] += 1


def _richest(state: Dict) -> Optional[str]:
    best, best_pid = -1, None
    for pid in state["turn_order"]:
        size = len(_hand(state, pid))
        if size > best:
            best, best_pid = size, pid
    return best_pid


def _lemon_holder(state: Dict, actor: str) -> Optional[str]:
    for pid in state["turn_order"]:
        if pid != actor and "my_lemons" in _hand(state, pid):
            return pid
    return None


def _active_trap(state: Dict, pid: str, key: str) -> bool:
    return any(trap["key"] == key for trap in state["players"][pid]["traps"])


def _draw(state: Dict, pid: str, count: int, bottom: bool = False) -> List[str]:
    gained: List[str] = []
    for _ in range(max(0, count)):
        if not state["deck"]:
            if not state["discard"]:
                break
            state["deck"] = state["discard"]
            state["discard"] = []
            _rng(state).shuffle(state["deck"])
            _log(state, "reshuffle")
        gained.append(state["deck"].pop() if bottom else state["deck"].pop(0))
    if gained:
        _hand(state, pid).extend(gained)
        _stat(state, pid, "gained", len(gained))
        _log(state, "gain", pid, count=len(gained))
    return gained


def _discard_random(state: Dict, pid: str, count: int) -> List[str]:
    hand = _hand(state, pid)
    take = min(max(0, count), len(hand))
    picked = _rng(state).sample(hand, take) if take else []
    for card in picked:
        hand.remove(card)
    state["discard"].extend(picked)
    if picked:
        _stat(state, pid, "lost", len(picked))
        _log(state, "lose", pid, count=len(picked), random=True)
    return picked


def _discard_cards(state: Dict, pid: str, cards: List[str]) -> List[str]:
    hand = _hand(state, pid)
    moved = []
    for card in cards:
        if card in hand:
            hand.remove(card)
            moved.append(card)
    state["discard"].extend(moved)
    if moved:
        _stat(state, pid, "lost", len(moved))
        _log(state, "lose", pid, count=len(moved), random=False)
    return moved


def _discard_hand(state: Dict, pid: str) -> int:
    hand = _hand(state, pid)
    count = len(hand)
    state["discard"].extend(hand)
    hand.clear()
    if count:
        _stat(state, pid, "lost", count)
        _log(state, "lose", pid, count=count, random=False, whole=True)
    return count


def _steal_random(state: Dict, src: str, dst: str, count: int) -> List[str]:
    hand = _hand(state, src)
    take = min(max(0, count), len(hand))
    picked = _rng(state).sample(hand, take) if take else []
    for card in picked:
        hand.remove(card)
    _hand(state, dst).extend(picked)
    if picked:
        _stat(state, dst, "gained", len(picked))
        _stat(state, src, "lost", len(picked))
        _stat(state, src, "times_targeted")
        _log(state, "steal", dst, target_id=src, count=len(picked))
    return picked


def _steal_all(state: Dict, src: str, dst: str) -> int:
    hand = _hand(state, src)
    count = len(hand)
    _hand(state, dst).extend(hand)
    hand.clear()
    if count:
        _stat(state, dst, "gained", count)
        _stat(state, src, "lost", count)
        _stat(state, src, "times_targeted")
        _log(state, "steal", dst, target_id=src, count=count, whole=True)
    return count


def _queue_choice(state: Dict, choice: Dict) -> None:
    state["choice_serial"] += 1
    choice["id"] = state["choice_serial"]
    state["choice_queue"].append(choice)


def _queue_discard(state: Dict, pid: str, count: int) -> None:
    amount = min(count, len(_hand(state, pid)))
    if amount <= 0:
        return
    _queue_choice(state, {
        "kind": "discard", "player_id": pid, "count": amount,
        "prompt": {"en": "Choose {} card(s) from your hand to discard.".format(amount),
                   "zh": "从手牌中选择 {} 张弃掉。".format(amount)},
    })


# ---------------------------------------------------------------------------
# Who a card hurts or helps
# ---------------------------------------------------------------------------

def _effect_tags(effect: Dict) -> List[str]:
    op = effect["op"]
    if op in STEAL_OPS:
        return ["steal"]
    if op in DISCARD_OPS:
        return ["discard"]
    if op in GAIN_OPS:
        return ["gain"]
    return ["rule"]


def _victims(state: Dict, entry: Dict) -> List[str]:
    effect = CARDS[entry["key"]]["effect"]
    op = effect["op"]
    actor = entry["actor"]
    order = state["turn_order"]
    others = [pid for pid in order if pid != actor]
    target = entry.get("target_id")
    if op in ("steal", "steal_all", "discard", "discard_all", "discard_kind", "peek_take",
              "give_this", "take_trap", "return_traps", "skip_turn", "mg_loser_discard",
              "mg_report_discard", "mg_guess"):
        return [target] if target else []
    if op == "barbershop":
        return [target] if entry.get("mode") == "target" and target else []
    if op == "steal_each":
        return others
    if op == "steal_same":
        size = len(_hand(state, actor))
        return [pid for pid in others if len(_hand(state, pid)) == size]
    if op == "richest_give":
        richest = _richest(state)
        return [richest] if richest else []
    if op == "prev_all":
        return list(order)
    if op in ("everyone_discard", "keep_one", "level_down", "redistribute"):
        return list(order)
    if op in ("discard_self", "discard_choice", "new_you", "give"):
        return [actor]
    if op == "swap_hands":
        return [actor, target] if target else [actor]
    if op == "lemon_purge":
        holder = _lemon_holder(state, actor)
        return [holder] if holder else []
    return []


def _beneficiaries(state: Dict, entry: Dict) -> List[str]:
    effect = CARDS[entry["key"]]["effect"]
    op = effect["op"]
    actor = entry["actor"]
    order = state["turn_order"]
    target = entry.get("target_id")
    if op in ("draw", "draw_bottom", "draw_bear", "take_discard", "look_top",
              "draw_and_target_draw", "steal", "steal_all", "steal_each", "steal_same",
              "peek_take", "give_this", "take_trap", "mg_guess"):
        return [actor]
    if op == "barbershop":
        return [actor]
    if op in ("target_draw", "mg_winner_draw"):
        return [target] if target else []
    if op in ("level_up", "prev_all", "redistribute"):
        return list(order)
    if op == "richest_give":
        richest = _richest(state)
        return [pid for pid in order if pid != richest]
    return []


def _make_entry(state: Dict, key: str, actor: str, kind: str, **fields) -> Dict:
    card = CARDS[key]
    entry = {
        "key": key,
        "actor": actor,
        "kind": kind,
        "target_id": fields.get("target_id"),
        "target_ids": list(fields.get("target_ids") or []),
        "mode": fields.get("mode"),
        "number": fields.get("number"),
        "cancelled": False,
        "disposition": "discard",
        "disposition_player": None,
        "minigame": bool(card.get("minigame")),
        "tags": _effect_tags(card["effect"]),
    }
    entry["victims"] = _victims(state, entry)
    entry["beneficiaries"] = _beneficiaries(state, entry)
    return entry


def _final_targets(state: Dict, entry: Dict, mods: Dict, role: str) -> List[str]:
    base = _victims(state, entry) if role == "victims" else _beneficiaries(state, entry)
    if mods.get("mirror"):
        base = list(state["turn_order"])
    redirect = mods.get("redirect") or {}
    protected = set(mods.get("protected") or [])
    result: List[str] = []
    for pid in base:
        pid = redirect.get(pid, pid)
        if pid in protected or pid in result:
            continue
        result.append(pid)
    for pid in mods.get("share") or []:
        if pid not in protected and pid not in result:
            result.append(pid)
    return result


def _entry_amount(entry: Dict, role: str) -> int:
    effect = CARDS[entry["key"]]["effect"]
    if role == "discard":
        if effect["op"] in ("discard_all", "discard_self", "keep_one"):
            return 0
        return int(effect.get("n") or effect.get("self_n") or effect.get("others_n") or 1)
    return int(effect.get("n") or effect.get("steal") or 1)


# ---------------------------------------------------------------------------
# Effects
# ---------------------------------------------------------------------------

def _resolve_effect(state: Dict, entry: Dict, mods: Optional[Dict] = None) -> None:
    mods = mods or {}
    card = CARDS[entry["key"]]
    effect = card["effect"]
    op = effect["op"]
    actor = entry["actor"]
    victims = _final_targets(state, entry, mods, "victims")
    bens = _final_targets(state, entry, mods, "beneficiaries")
    doubled = set(mods.get("double") or [])

    def amount(pid: str, base: int) -> int:
        return base * (2 if pid in doubled else 1)

    def first_victim() -> Optional[str]:
        return victims[0] if victims else None

    if op == "draw":
        for pid in bens:
            _draw(state, pid, amount(pid, effect["n"]))
    elif op == "draw_bottom":
        for pid in bens:
            _draw(state, pid, amount(pid, effect["n"]), bottom=True)
    elif op == "draw_bear":
        found = False
        for pid in bens:
            if "desmond" in _draw(state, pid, amount(pid, effect["n"])):
                found = True
        if found and actor in bens:
            _instant_win(state, actor, "draw_a_bear")
    elif op == "target_draw":
        for pid in bens:
            _draw(state, pid, amount(pid, effect["n"]))
    elif op == "level_up":
        if actor in bens:
            _draw(state, actor, effect["self_n"])
        for pid in bens:
            if pid != actor:
                _draw(state, pid, effect["others_n"])
    elif op == "level_down":
        if actor in victims:
            _discard_random(state, actor, amount(actor, effect["self_n"]))
        for pid in victims:
            if pid != actor:
                _discard_random(state, pid, amount(pid, effect["others_n"]))
    elif op == "draw_and_target_draw":
        if actor in bens:
            _draw(state, actor, effect["n"])
        for pid in bens:
            if pid != actor:
                _draw(state, pid, effect["n"])
    elif op == "take_discard":
        for pid in bens:
            take = min(effect["n"], len(state["discard"]))
            cards = [state["discard"].pop() for _ in range(take)]
            if cards:
                _hand(state, pid).extend(cards)
                _stat(state, pid, "gained", len(cards))
                _log(state, "from_discard", pid, count=len(cards), cards=cards)
    elif op == "look_top":
        if actor in bens and state["deck"]:
            top = state["deck"][:effect["n"]]
            _queue_choice(state, {
                "kind": "look_top", "player_id": actor, "count": 1, "cards": list(top),
                "prompt": {"en": "Choose 1 card from the top of the deck.", "zh": "从牌库顶的牌里选 1 张。"},
            })
    elif op == "barbershop":
        if entry.get("mode") == "target":
            victim = first_victim()
            if victim and actor in bens:
                _steal_random(state, victim, actor, amount(actor, effect["n"]))
        elif actor in bens:
            _draw(state, actor, amount(actor, effect["n"]))
    elif op in ("steal", "steal_each", "steal_same"):
        for victim in victims:
            if victim != actor and actor in bens:
                _steal_random(state, victim, actor, amount(actor, effect["n"]))
    elif op == "steal_all":
        victim = first_victim()
        if victim and actor in bens:
            _steal_all(state, victim, actor)
    elif op == "richest_give":
        if victims:
            richest = victims[0]
            for pid in state["turn_order"]:
                if pid != richest and pid in bens:
                    _steal_random(state, richest, pid, amount(pid, effect["n"]))
    elif op == "prev_all":
        # Hands rotate among the players who are actually affected, so no card
        # is created or lost when someone is protected from the card.
        moving = [pid for pid in state["turn_order"] if pid in victims]
        if len(moving) >= 2:
            hands = {pid: list(_hand(state, pid)) for pid in moving}
            for index, pid in enumerate(moving):
                source = moving[index - 1] if state["direction"] > 0 else moving[(index + 1) % len(moving)]
                state["players"][pid]["hand"] = list(hands[source])
            _log(state, "rotate_hands", actor, count=len(moving))
    elif op == "peek_take":
        victim = first_victim()
        if victim and actor in bens and _hand(state, victim):
            _queue_choice(state, {
                "kind": "peek_take", "player_id": actor, "count": 1,
                "cards": list(_hand(state, victim)), "target_id": victim,
                "prompt": {"en": "Choose 1 card to take.", "zh": "选择要拿走的 1 张牌。"},
            })
    elif op == "discard":
        for pid in victims:
            _queue_discard(state, pid, amount(pid, effect["n"]))
    elif op == "discard_all":
        for pid in victims:
            _discard_hand(state, pid)
    elif op == "everyone_discard":
        for pid in victims:
            _discard_random(state, pid, amount(pid, effect["n"]))
    elif op == "discard_kind":
        for pid in victims:
            cards = [key for key in _hand(state, pid) if CARDS[key]["kind"] == effect["kind"]]
            if cards:
                _discard_cards(state, pid, cards)
    elif op == "discard_self":
        if actor in victims:
            _discard_hand(state, actor)
    elif op == "discard_choice":
        if actor in victims:
            if effect.get("n") is None:
                _queue_choice(state, {
                    "kind": "discard_any", "player_id": actor, "min": 0,
                    "max": len(_hand(state, actor)),
                    "prompt": {"en": "Choose any number of cards to discard.", "zh": "选择任意张数的手牌弃掉。"},
                })
            else:
                _queue_discard(state, actor, effect["n"])
    elif op == "new_you":
        if actor in victims:
            count = len(_hand(state, actor))
            _discard_hand(state, actor)
            _draw(state, actor, count)
    elif op == "keep_one":
        for pid in victims:
            if len(_hand(state, pid)) > 1:
                _queue_choice(state, {
                    "kind": "keep_one", "player_id": pid, "count": 1,
                    "prompt": {"en": "Choose the 1 card you keep.", "zh": "选择你要保留的 1 张牌。"},
                })
    elif op == "give":
        target = entry.get("target_id")
        if actor in victims and target and target not in mods.get("protected", []):
            hand = _hand(state, actor)
            if not hand:
                return
            if effect.get("n") is None:
                low, high = 0, len(hand)
                text = {"en": "Choose any number of cards to give away.", "zh": "选择任意张数的手牌交出去。"}
            else:
                low = high = min(effect["n"], len(hand))
                text = {"en": "Choose {} card(s) to give away.".format(low),
                        "zh": "选择要交出的 {} 张牌。".format(low)}
            _queue_choice(state, {
                "kind": "give", "player_id": actor, "min": low, "max": high,
                "count": low, "target_id": target, "prompt": text,
            })
    elif op == "swap_hands":
        target = entry.get("target_id")
        if target and actor in victims and target in victims:
            state["players"][actor]["hand"], state["players"][target]["hand"] = (
                state["players"][target]["hand"], state["players"][actor]["hand"])
            _log(state, "swap", actor, target_id=target)
    elif op == "redistribute":
        pool: List[str] = []
        for pid in state["turn_order"]:
            pool.extend(_hand(state, pid))
            _hand(state, pid).clear()
        _rng(state).shuffle(pool)
        for index, key in enumerate(pool):
            _hand(state, state["turn_order"][index % len(state["turn_order"])]).append(key)
        _log(state, "redistribute", actor, count=len(pool))
    elif op == "skip_turn":
        target = first_victim()
        if target:
            state["players"][target]["skip_turns"] += 1
            _log(state, "skip_next", actor, target_id=target)
    elif op == "reverse":
        state["direction"] *= -1
        _log(state, "reverse", actor)
    elif op == "extra_actions":
        state["turn_state"]["extra_actions"] += effect["n"]
        _log(state, "extra_actions", actor, count=effect["n"])
    elif op == "set_target":
        number = entry.get("number")
        if type(number) is int:
            state["target_number"] = number
            for pid in state["turn_order"]:
                state["players"][pid]["declared"] = False
            _log(state, "target_number", actor, number=number)
    elif op == "no_win":
        state["locks"]["no_win"] = actor
        _log(state, "no_win", actor)
    elif op == "no_counters":
        state["locks"]["no_counters"] = actor
        _log(state, "no_counters", actor)
    elif op == "end_condition":
        state["end_condition"] = {"actor": actor, "mode": effect["mode"]}
        _log(state, "end_condition", actor, mode=effect["mode"])
    elif op == "reset":
        _reset_game(state, actor)
    elif op == "discard_all_traps":
        count = 0
        for pid in state["turn_order"]:
            for trap in state["players"][pid]["traps"]:
                state["discard"].append(trap["key"])
                count += 1
            state["players"][pid]["traps"] = []
        _log(state, "traps_discarded", actor, count=count)
    elif op == "return_traps":
        target = first_victim()
        if target:
            traps = state["players"][target]["traps"]
            for trap in traps:
                _hand(state, target).append(trap["key"])
            state["players"][target]["traps"] = []
            _log(state, "traps_returned", actor, target_id=target, count=len(traps))
    elif op == "take_trap":
        target = entry.get("target_id")
        if target and actor in bens and state["players"][target]["traps"]:
            _queue_choice(state, {
                "kind": "take_trap", "player_id": actor, "count": 1, "target_id": target,
                "cards": [trap["key"] for trap in state["players"][target]["traps"]],
                "prompt": {"en": "Choose a placed trap to take.", "zh": "选择一张要拿走的陷阱牌。"},
            })
    elif op == "lemon_purge":
        for pid in victims:
            _discard_hand(state, pid)
    elif op == "give_this":
        entry["disposition"] = "to_target"
        if effect.get("steal") and entry.get("target_id") and actor in bens:
            _steal_random(state, entry["target_id"], actor, effect["steal"])
    elif op == "nothing":
        _log(state, "nothing", actor)
    elif op == "mg_rps":
        target = entry.get("target_id")
        if target:
            _queue_choice(state, {
                "kind": "rps", "players": [actor, target], "picks": {},
                "options": ["rock", "paper", "scissors"], "n": effect["n"],
                "prompt": {"en": "Rock, paper or scissors?", "zh": "出石头、剪刀还是布？"},
            })
    elif op == "mg_coin":
        heads = _rng(state).random() < 0.5
        _log(state, "minigame", actor, card=entry["key"], result="heads" if heads else "tails")
        if heads:
            _draw(state, actor, effect["n"])
        else:
            _discard_random(state, actor, effect["n"])
    elif op == "mg_guess":
        target = entry.get("target_id")
        guess = entry.get("number")
        if target is not None and type(guess) is int:
            actions = [key for key in _hand(state, target) if CARDS[key]["kind"] == "action"]
            correct = guess == len(actions)
            _log(state, "minigame", actor, card=entry["key"], target_id=target,
                 result="correct" if correct else "wrong")
            if correct and actions:
                for key in actions:
                    _hand(state, target).remove(key)
                _hand(state, actor).extend(actions)
                _stat(state, actor, "gained", len(actions))
                _stat(state, target, "lost", len(actions))
                _log(state, "steal", actor, target_id=target, count=len(actions))
    elif op == "mg_winner_draw":
        for pid in bens:
            _draw(state, pid, effect["n"])
    elif op == "mg_loser_discard":
        for pid in victims:
            _queue_discard(state, pid, effect["n"])
    elif op == "mg_report_discard":
        target = entry.get("target_id")
        if target:
            _queue_choice(state, {
                "kind": "option", "player_id": target, "options": ["success", "fail"],
                "context": "report", "n": effect["n"], "card": entry["key"], "actor": actor,
                "prompt": {"en": "Did you say the alphabet backwards correctly?",
                           "zh": "你把字母表倒背出来了吗？"},
            })


def _reset_game(state: Dict, actor: str) -> None:
    absorbed = list(state.pop("resolving_keys", []) or [])
    pool = list(state["deck"]) + list(state["discard"]) + absorbed
    if isinstance(state.get("absorbed_keys"), list):
        state["absorbed_keys"].extend(absorbed)
    for pid in state["turn_order"]:
        player = state["players"][pid]
        pool.extend(player["hand"])
        pool.extend(trap["key"] for trap in player["traps"])
        player["hand"] = []
        player["traps"] = []
        player["declared"] = False
        player["skip_turns"] = 0
    _rng(state).shuffle(pool)
    state["deck"] = pool
    state["discard"] = []
    state["choice_queue"] = []
    state["choice"] = None
    state["end_condition"] = None
    state["locks"] = {"no_win": None, "no_counters": None}
    state["forced_next"] = None
    for pid in state["turn_order"]:
        for _ in range(START_HAND):
            if state["deck"]:
                _hand(state, pid).append(state["deck"].pop(0))
    state["current_turn"] = actor
    state["round_anchor"] = actor
    # The card that caused the reset still uses up the turn.
    state["turn_state"] = {"trap_placed": True, "action_taken": True, "extra_actions": 0}
    _log(state, "reset", actor)


def _instant_win(state: Dict, pid: str, reason: str) -> None:
    if state["locks"].get("no_win") is not None:
        _log(state, "win_blocked", pid, reason=reason)
        return
    _finish_game(state, pid, reason)


# ---------------------------------------------------------------------------
# Reaction stack
# ---------------------------------------------------------------------------

def _open_window(state: Dict, entry: Dict) -> None:
    state["stack"].append(entry)
    state["pending"] = {"index": len(state["stack"]) - 1, "passed": [entry["actor"]]}
    _set_phase(state, "reaction", force=True)


def _apply_counter_op(state: Dict, entry: Dict, below: Dict, mods: Dict) -> None:
    player = entry["actor"]
    effect = CARDS[entry["key"]]["effect"]
    op = effect["op"]
    if below["actor"] != player and _active_trap(state, below["actor"], "super_guy"):
        entry["cancelled"] = True
        _log(state, "counter_ignored", player, card=entry["key"], target_id=below["actor"])
        return
    if op in CANCEL_OPS:
        if below["cancelled"]:
            _log(state, "counter_fizzle", player, card=entry["key"])
            return
        below["cancelled"] = True
        _log(state, "counter_cancel", player, card=entry["key"],
             against=below["key"], against_actor=below["actor"])
        if op == "cancel_return":
            below["disposition"] = "return"
        elif op == "cancel_remove":
            below["disposition"] = "remove"
        elif op == "cancel_take":
            below["disposition"] = "take"
            below["disposition_player"] = player
        elif op == "cancel_punish":
            _queue_discard(state, below["actor"], effect["n"])
        elif op == "cancel_draw":
            _draw(state, player, effect["n"])
        elif op == "cancel_give_turn":
            state["forced_next"] = below["actor"]
        elif op == "cancel_skip":
            state["players"][player]["skip_turns"] += 1
            _log(state, "skip_next", below["actor"], target_id=player)
        elif op == "cancel_draw_same":
            _draw(state, player, _entry_amount(below, "discard"))
        elif op == "reverse_steal":
            count = _entry_amount(below, "steal")
            if below["actor"] != player:
                _steal_random(state, below["actor"], player, count)
    elif op == "protect":
        if player not in mods["protected"]:
            mods["protected"].append(player)
        _log(state, "counter_mod", player, card=entry["key"], mode="protect")
    elif op == "redirect":
        mods["redirect"][player] = entry["target_id"]
        _log(state, "counter_mod", player, card=entry["key"], mode="redirect", target_id=entry["target_id"])
    elif op == "redirect_actor":
        mods["redirect"][player] = below["actor"]
        _log(state, "counter_mod", player, card=entry["key"], mode="redirect", target_id=below["actor"])
    elif op == "share":
        if entry["target_id"] and entry["target_id"] not in mods["share"]:
            mods["share"].append(entry["target_id"])
        _log(state, "counter_mod", player, card=entry["key"], mode="share", target_id=entry["target_id"])
    elif op == "mirror_all":
        mods["mirror"] = True
        _log(state, "counter_mod", player, card=entry["key"], mode="mirror")
    elif op == "double":
        if player not in mods["double"]:
            mods["double"].append(player)
        _log(state, "counter_mod", player, card=entry["key"], mode="double")


def _dispose_card(state: Dict, entry: Dict) -> None:
    key = entry["key"]
    if entry["disposition"] == "return":
        _hand(state, entry["actor"]).append(key)
    elif entry["disposition"] == "remove":
        state["removed"].append(key)
    elif entry["disposition"] == "take" and entry.get("disposition_player"):
        _hand(state, entry["disposition_player"]).append(key)
    elif entry["disposition"] == "to_target" and entry.get("target_id"):
        _hand(state, entry["target_id"]).append(key)
    else:
        state["discard"].append(key)


def _resolve_stack(state: Dict) -> None:
    stack = state["stack"]
    state["stack"] = []
    state["pending"] = None
    mods = {"protected": [], "redirect": {}, "share": [], "mirror": False, "double": []}
    state["resolving_keys"] = [entry["key"] for entry in stack]
    absorbed: List[str] = []
    state["absorbed_keys"] = absorbed
    try:
        for index in range(len(stack) - 1, 0, -1):
            if absorbed or state["phase"] in ("final_review", "game_over"):
                break
            entry = stack[index]
            if entry["cancelled"]:
                continue
            below = stack[index - 1]
            effect = CARDS[entry["key"]]["effect"]
            if effect["op"] in COUNTER_OPS:
                _apply_counter_op(state, entry, below, mods)
            else:
                # A standalone effect played in response, e.g. Needles.
                if effect.get("cancels_below") and not below["cancelled"]:
                    below["cancelled"] = True
                    _log(state, "counter_cancel", entry["actor"], card=entry["key"],
                         against=below["key"], against_actor=below["actor"])
                _resolve_effect(state, entry, mods)
        root = stack[0]
        if absorbed or state["phase"] in ("final_review", "game_over"):
            pass
        elif root["cancelled"]:
            _log(state, "cancelled", root["actor"], card=root["key"])
        else:
            _log(state, "resolved", root["actor"], card=root["key"])
            _resolve_effect(state, root, mods)
    finally:
        for entry in stack:
            if entry["key"] not in absorbed:
                _dispose_card(state, entry)
        state.pop("resolving_keys", None)
        state.pop("absorbed_keys", None)


def _handle_pass(state: Dict, pid: str) -> None:
    pending = state["pending"]
    if pid not in pending["passed"]:
        pending["passed"].append(pid)
    entry = state["stack"][pending["index"]]
    waiting = [p for p in state["turn_order"] if p != entry["actor"] and p not in pending["passed"]]
    if not waiting:
        _resolve_stack(state)


# ---------------------------------------------------------------------------
# Legality helpers
# ---------------------------------------------------------------------------

def _top_entry(state: Dict) -> Optional[Dict]:
    pending = state.get("pending")
    if not pending:
        return None
    return state["stack"][pending["index"]]


def _trigger_matches(state: Dict, pid: str, trigger: str) -> bool:
    entry = _top_entry(state)
    if entry is None or entry["actor"] == pid:
        return False
    kind, victims, tags = entry["kind"], entry["victims"], entry["tags"]
    if trigger == "any":
        return kind in ("action", "trap", "counter")
    if trigger == "action":
        return kind == "action"
    if trigger == "counter":
        return kind == "counter"
    if trigger == "action_trap":
        return kind in ("action", "trap")
    if trigger == "affects_me":
        return kind in ("action", "trap") and pid in victims
    if trigger == "steal_from_me":
        return kind in ("action", "trap") and pid in victims and "steal" in tags
    if trigger == "discard_me":
        return kind in ("action", "trap") and pid in victims and "discard" in tags
    if trigger.startswith("specific:"):
        return entry["key"] == trigger.split(":", 1)[1]
    return False


def _counter_playable(state: Dict, pid: str, key: str) -> bool:
    if CARDS[key]["kind"] != "counter" or state["locks"].get("no_counters") is not None:
        return False
    return _trigger_matches(state, pid, CARDS[key].get("trigger", "any"))


def _trap_flip_playable(state: Dict, pid: str, index: int) -> bool:
    traps = state["players"][pid]["traps"]
    if not 0 <= index < len(traps):
        return False
    card = CARDS[traps[index]["key"]]
    trigger = card.get("trigger")
    if trigger in (None, "passive"):
        return False
    if trigger in ("manual", "hand_empty"):
        if state["phase"] != "playing":
            return False
        return trigger == "manual" or len(_hand(state, pid)) == 0
    return state["phase"] == "reaction" and _trigger_matches(state, pid, trigger)


def _validate_needs(state: Dict, pid: str, card: Dict, action: Dict, base: set) -> Optional[str]:
    needs = card.get("needs") or {}
    allowed = set(base)
    if needs.get("target"):
        allowed.add("target_id")
    if needs.get("targets"):
        allowed.add("target_ids")
    if needs.get("mode"):
        allowed.add("mode")
    if needs.get("number"):
        allowed.add("number")
    if set(action) - allowed:
        return "invalid action fields"
    need_target = bool(needs.get("target"))
    if needs.get("mode"):
        mode = action.get("mode")
        if mode not in needs["mode"]:
            return "choose a valid option"
        need_target = (needs.get("target_when") or {}).get("mode") == mode
    if need_target:
        target = action.get("target_id")
        if not isinstance(target, str) or target not in state["players"]:
            return "choose a target"
        if needs.get("target") == "other" and target == pid:
            return "choose another player"
    if needs.get("targets"):
        ids = action.get("target_ids")
        limits = needs["targets"]
        if (not isinstance(ids, list) or not limits["min"] <= len(ids) <= limits["max"]
                or len(set(ids)) != len(ids)):
            return "choose a valid number of targets"
        if any(not isinstance(item, str) or item not in state["players"] or item == pid for item in ids):
            return "choose other players"
    if needs.get("number"):
        number = action.get("number")
        if type(number) is not int or not needs["number"]["min"] <= number <= needs["number"]["max"]:
            return "choose a valid number"
    return None


def _action_playable(state: Dict, pid: str, key: str) -> bool:
    turn = state["turn_state"]
    return CARDS[key]["kind"] == "action" and (not turn["action_taken"] or turn["extra_actions"] > 0)


def _trap_placeable(state: Dict, pid: str, key: str) -> bool:
    turn = state["turn_state"]
    return (CARDS[key]["kind"] == "trap" and not turn["trap_placed"] and not turn["action_taken"])


def _playable_map(state: Dict, pid: str) -> Dict:
    if pid not in state["players"]:
        return {"play": [], "place_trap": [], "counter": [], "flip_trap": []}
    hand = _hand(state, pid)
    result = {"play": [], "place_trap": [], "counter": [], "flip_trap": []}
    if state["game_over"] or state["phase"] in ("round_review", "final_review", "game_over"):
        return result
    if state["current_turn"] == pid and state["phase"] == "playing":
        result["play"] = [key for key in hand if _action_playable(state, pid, key)]
        result["place_trap"] = [key for key in hand if _trap_placeable(state, pid, key)]
    if state["phase"] == "reaction":
        result["counter"] = [key for key in hand if _counter_playable(state, pid, key)]
    result["flip_trap"] = [index for index in range(len(state["players"][pid]["traps"]))
                           if _trap_flip_playable(state, pid, index)]
    return result


# ---------------------------------------------------------------------------
# Turn flow
# ---------------------------------------------------------------------------

def _run_passives(state: Dict) -> None:
    if state["game_over"]:
        return
    for pid in state["turn_order"]:
        player = state["players"][pid]
        if _active_trap(state, pid, "card_sick") and len(player["hand"]) > state["target_number"]:
            extra = len(player["hand"]) - state["target_number"]
            _log(state, "card_sick", pid, count=extra)
            _discard_random(state, pid, extra)
        if player["declared"] and len(player["hand"]) != state["target_number"]:
            player["declared"] = False
            _log(state, "declared_lost", pid)


def _extreme_player(state: Dict, mode: str) -> Optional[str]:
    counts = {pid: len(_hand(state, pid)) for pid in state["turn_order"]}
    wanted = min(counts.values()) if mode == "fewest" else max(counts.values())
    winners = [pid for pid, size in counts.items() if size == wanted]
    return winners[0] if len(winners) == 1 else None


def _can_act(state: Dict, pid: str) -> bool:
    """True when pid can still draw or play an Action card on the current turn."""
    if state["current_turn"] != pid:
        return False
    turn = state["turn_state"]
    if not turn["action_taken"] and (state["deck"] or state["discard"]):
        return True
    return any(_action_playable(state, pid, key) for key in _hand(state, pid))


def _finish_game(state: Dict, winners, reason: str) -> None:
    ids = [winners] if isinstance(winners, str) else list(winners)
    state["winner_ids"] = ids
    state["win_reason"] = reason
    state["stack"] = []
    state["pending"] = None
    state["choice_queue"] = []
    state["choice"] = None
    state["current_turn"] = None
    state["ready"] = []
    state["final_summary"] = _build_final_summary(state, ids, reason)
    for pid in ids:
        _log(state, "win", pid, reason=reason)
    _set_phase(state, "final_review", force=True)


def _turn_start_checks(state: Dict, pid: str) -> bool:
    """Apply the start-of-turn win rules. Returns True when the game ended."""
    blocked = state["locks"].get("no_win") is not None
    condition = state.get("end_condition")
    if condition and condition["actor"] == pid:
        state["end_condition"] = None
        winner = _extreme_player(state, condition["mode"])
        if winner is None:
            _log(state, "end_condition_tie", pid, mode=condition["mode"])
        elif blocked:
            _log(state, "win_blocked", pid, reason="end_condition")
        else:
            _finish_game(state, winner, "end_condition:{}".format(condition["mode"]))
            return True
    player = state["players"][pid]
    if player["declared"] and len(player["hand"]) == state["target_number"]:
        if blocked:
            _log(state, "win_blocked", pid, reason="muffin_time")
        else:
            _finish_game(state, pid, "muffin_time")
            return True
    return False


def _begin_turn(state: Dict, pid: str) -> bool:
    """Start pid's turn. Returns True when that turn was skipped."""
    state["current_turn"] = pid
    state["turn_state"] = {"trap_placed": False, "action_taken": False, "extra_actions": 0}
    if _turn_start_checks(state, pid):
        return False
    for name in ("no_win", "no_counters"):
        if state["locks"].get(name) == pid:
            state["locks"][name] = None
    player = state["players"][pid]
    if player["skip_turns"] > 0:
        player["skip_turns"] -= 1
        _log(state, "skip", pid)
        return True
    can_trap = any(_trap_placeable(state, pid, key) for key in _hand(state, pid))
    if not _can_act(state, pid) and not can_trap:
        _log(state, "no_action", pid)
        return True
    _log(state, "turn", pid)
    _set_phase(state, "playing", force=True)
    return False


def _advance_turn(state: Dict, from_pid: Optional[str] = None) -> None:
    from_pid = from_pid or state["current_turn"]
    nxt = state.get("forced_next") or _next_player(state, from_pid)
    state["forced_next"] = None
    for _ in range(4 * len(state["turn_order"]) + 4):
        state["current_turn"] = nxt
        # A declared win is settled before the round-end review so the table
        # does not pause for a summary of a round that is already over.
        if _turn_start_checks(state, nxt):
            return
        if nxt == state["round_anchor"]:
            _log(state, "round_end", None, round=state["round"])
            if state["round"] >= MAX_ROUNDS:
                counts = {pid: len(_hand(state, pid)) for pid in state["turn_order"]}
                best = max(counts.values())
                _finish_game(state, [pid for pid in state["turn_order"] if counts[pid] == best],
                             "round_limit")
                return
            state["round_summary"] = _build_round_summary(state, nxt)
            state["ready"] = []
            _set_phase(state, "round_review")
            return
        if not _begin_turn(state, nxt):
            return
        from_pid = nxt
        nxt = state.get("forced_next") or _next_player(state, from_pid)
        state["forced_next"] = None
    # Nobody could take a turn; the biggest hand wins so the game still ends.
    counts = {pid: len(_hand(state, pid)) for pid in state["turn_order"]}
    best = max(counts.values())
    _finish_game(state, [pid for pid in state["turn_order"] if counts[pid] == best], "no_actions")



def _end_turn(state: Dict) -> None:
    state["turn_number"] += 1
    _advance_turn(state)


def _activate_choice(state: Dict) -> None:
    """Bring the next queued choice into play, skipping ones that no longer apply."""
    while state["choice_queue"]:
        choice = state["choice_queue"].pop(0)
        kind = choice["kind"]
        if kind == "discard":
            choice["count"] = min(choice["count"], len(_hand(state, choice["player_id"])))
            if choice["count"] <= 0:
                continue
        elif kind == "discard_any":
            size = len(_hand(state, choice["player_id"]))
            choice["max"] = min(choice["max"], size)
            choice["min"] = min(choice["min"], choice["max"])
            if choice["max"] <= 0:
                continue
        elif kind == "keep_one":
            if len(_hand(state, choice["player_id"])) <= 1:
                continue
        elif kind == "give":
            size = len(_hand(state, choice["player_id"]))
            choice["max"] = min(choice["max"], size)
            choice["min"] = min(choice["min"], choice["max"])
            choice["count"] = choice["min"]
            if choice["max"] <= 0:
                continue
        elif kind == "look_top":
            choice["cards"] = [card for card in choice.get("cards") or [] if card in state["deck"]]
            if not choice["cards"]:
                continue
        elif kind == "peek_take":
            hand = _hand(state, choice["target_id"])
            choice["cards"] = [card for card in choice.get("cards") or [] if card in hand]
            if not choice["cards"]:
                continue
        elif kind == "take_trap":
            traps = [trap["key"] for trap in state["players"][choice["target_id"]]["traps"]]
            choice["cards"] = [card for card in choice.get("cards") or [] if card in traps]
            if not choice["cards"]:
                continue
        state["choice"] = choice
        return
    state["choice"] = None


def _settle(state: Dict) -> None:
    if state["game_over"] or state["phase"] in ("final_review", "round_review", "game_over"):
        return
    _run_passives(state)
    if state["pending"] is not None:
        _set_phase(state, "reaction")
        return
    if state.get("choice") is None and state["choice_queue"]:
        _activate_choice(state)
    if state.get("choice") is not None:
        _set_phase(state, "choice")
        return
    if _can_act(state, state["current_turn"]):
        _set_phase(state, "playing")
    else:
        _end_turn(state)


def _build_round_summary(state: Dict, next_pid: str) -> Dict:
    rows = [row for row in state["history"] if row["number"] > state["round_log_start"]]
    return {
        "round": state["round"],
        "next_player": next_pid,
        "target_number": state["target_number"],
        "events": copy.deepcopy(rows[-40:]),
        "standings": [{
            "player_id": pid,
            "hand_count": len(_hand(state, pid)),
            "traps": len(state["players"][pid]["traps"]),
            "declared": state["players"][pid]["declared"],
        } for pid in state["turn_order"]],
    }


def _build_final_summary(state: Dict, winners: List[str], reason: str) -> Dict:
    return {
        "winners": list(winners),
        "reason": reason,
        "round": state["round"],
        "turn_number": state["turn_number"],
        "target_number": state["target_number"],
        "players": [{
            "player_id": pid,
            "hand": list(_hand(state, pid)),
            "hand_count": len(_hand(state, pid)),
            "traps": [trap["key"] for trap in state["players"][pid]["traps"]],
            "declared": state["players"][pid]["declared"],
            "stats": dict(state["players"][pid]["stats"]),
        } for pid in state["turn_order"]],
    }


# ---------------------------------------------------------------------------
# Choices
# ---------------------------------------------------------------------------

def _choice_choosers(choice: Dict) -> List[str]:
    if choice["kind"] == "rps":
        return [pid for pid in choice["players"] if pid not in choice["picks"]]
    return [choice["player_id"]]


def _resolve_choice(state: Dict, pid: str, action: Dict) -> Optional[str]:
    choice = state.get("choice")
    if not choice:
        return "nothing to choose"
    if action.get("choice_id") != choice["id"]:
        return "stale choice"
    if pid not in _choice_choosers(choice):
        return "not your choice"
    kind = choice["kind"]
    if kind == "rps":
        option = action.get("option")
        if option not in choice["options"]:
            return "choose rock, paper or scissors"
        if set(action) != {"type", "game_token", "window_id", "choice_id", "option"}:
            return "invalid action fields"
        choice["picks"][pid] = option
        if any(player not in choice["picks"] for player in choice["players"]):
            return None
        first, second = choice["players"]
        beats = {"rock": "scissors", "paper": "rock", "scissors": "paper"}
        a, b = choice["picks"][first], choice["picks"][second]
        winner = None if a == b else (first if beats[a] == b else second)
        _log(state, "minigame", first, card="joust_time", target_id=second,
             picks={first: a, second: b}, result="tie" if winner is None else "winner",
             winner=winner)
        if winner:
            _draw(state, winner, choice["n"])
        state["choice"] = None
        return None
    if kind == "option":
        option = action.get("option")
        if option not in choice["options"]:
            return "choose a valid option"
        if set(action) != {"type", "game_token", "window_id", "choice_id", "option"}:
            return "invalid action fields"
        _log(state, "minigame", choice.get("actor", pid), card=choice.get("card"),
             target_id=pid, result=option)
        if choice.get("context") == "report" and option == "fail":
            _queue_discard(state, pid, choice["n"])
        state["choice"] = None
        return None
    ids = action.get("card_ids")
    if not isinstance(ids, list) or len(set(ids)) != len(ids) or not all(isinstance(item, str) for item in ids):
        return "choose cards"
    if set(action) != {"type", "game_token", "window_id", "choice_id", "card_ids"}:
        return "invalid action fields"
    if kind == "discard":
        if len(ids) != choice["count"] or any(card not in _hand(state, pid) for card in ids):
            return "choose the required cards"
        _discard_cards(state, pid, ids)
    elif kind == "discard_any":
        if not choice["min"] <= len(ids) <= choice["max"] or any(card not in _hand(state, pid) for card in ids):
            return "choose cards from your hand"
        _discard_cards(state, pid, ids)
    elif kind == "keep_one":
        if len(ids) != 1 or ids[0] not in _hand(state, pid):
            return "choose one card to keep"
        rest = [card for card in _hand(state, pid) if card != ids[0]]
        _discard_cards(state, pid, rest)
    elif kind == "give":
        if not choice["min"] <= len(ids) <= choice["max"] or any(card not in _hand(state, pid) for card in ids):
            return "choose cards from your hand"
        target = choice["target_id"]
        for card in ids:
            _hand(state, pid).remove(card)
        _hand(state, target).extend(ids)
        if ids:
            _log(state, "give", pid, target_id=target, count=len(ids))
    elif kind == "look_top":
        candidates = choice.get("cards") or []
        if len(ids) != 1 or ids[0] not in candidates:
            return "choose one of the shown cards"
        state["deck"] = [card for card in state["deck"] if card != ids[0]]
        _hand(state, pid).append(ids[0])
        _stat(state, pid, "gained")
        _log(state, "gain", pid, count=1, private=True)
        _rng(state).shuffle(state["deck"])
    elif kind == "peek_take":
        candidates = choice.get("cards") or []
        target = choice["target_id"]
        if len(ids) != 1 or ids[0] not in candidates or ids[0] not in _hand(state, target):
            return "choose one of the shown cards"
        _hand(state, target).remove(ids[0])
        _hand(state, pid).append(ids[0])
        _stat(state, pid, "gained")
        _stat(state, target, "lost")
        _log(state, "steal", pid, target_id=target, count=1, private=True)
    elif kind == "take_trap":
        target = choice["target_id"]
        traps = state["players"][target]["traps"]
        if len(ids) != 1 or ids[0] not in choice.get("cards", []):
            return "choose one of the shown traps"
        for index, trap in enumerate(traps):
            if trap["key"] == ids[0]:
                traps.pop(index)
                break
        else:
            return "that trap is no longer there"
        _hand(state, pid).append(ids[0])
        _log(state, "trap_taken", pid, target_id=target)
    else:
        return "unknown choice"
    state["choice"] = None
    return None


# ---------------------------------------------------------------------------
# Action handlers
# ---------------------------------------------------------------------------

def _do_place_trap(state: Dict, pid: str, action: Dict) -> Optional[str]:
    key = action.get("card_id")
    if (not isinstance(key, str) or key not in _hand(state, pid)
            or not _trap_placeable(state, pid, key)):
        return "choose a trap card from your hand"
    allowed = {"type", "game_token", "window_id", "card_id"}
    traps = state["players"][pid]["traps"]
    if len(traps) >= MAX_TRAPS:
        allowed.add("replace_index")
    if set(action) - allowed:
        return "invalid action fields"
    if len(traps) >= MAX_TRAPS:
        index = action.get("replace_index")
        if type(index) is not int or not 0 <= index < len(traps):
            return "choose a trap to replace"
        old = traps.pop(index)
        state["discard"].append(old["key"])
    _hand(state, pid).remove(key)
    traps.append({"key": key, "revealed": False})
    state["turn_state"]["trap_placed"] = True
    _stat(state, pid, "traps_placed")
    _log(state, "place_trap", pid)
    return None


def _do_draw(state: Dict, pid: str, action: Dict) -> Optional[str]:
    if set(action) != {"type", "game_token", "window_id"}:
        return "invalid action fields"
    if not state["deck"] and not state["discard"]:
        return "no cards left to draw"
    state["turn_state"]["action_taken"] = True
    gained = _draw(state, pid, 1)
    if not gained:
        state["turn_state"]["action_taken"] = False
        return "no cards left to draw"
    _stat(state, pid, "drawn", 1)
    _log(state, "draw", pid)
    return None


def _do_play(state: Dict, pid: str, action: Dict) -> Optional[str]:
    key = action.get("card_id")
    if (not isinstance(key, str) or key not in _hand(state, pid)
            or not _action_playable(state, pid, key)):
        return "choose an action card from your hand"
    card = CARDS[key]
    error = _validate_needs(state, pid, card, action, {"type", "game_token", "window_id", "card_id"})
    if error:
        return error
    turn = state["turn_state"]
    if turn["action_taken"] and turn["extra_actions"] > 0:
        turn["extra_actions"] -= 1
    turn["action_taken"] = True
    _hand(state, pid).remove(key)
    _stat(state, pid, "played")
    entry = _make_entry(state, key, pid, "action", target_id=action.get("target_id"),
                        target_ids=action.get("target_ids"), mode=action.get("mode"),
                        number=action.get("number"))
    _log(state, "play", pid, card=key, target_id=entry["target_id"], minigame=entry["minigame"])
    if card.get("counterable", True):
        _open_window(state, entry)
    else:
        state["resolving_keys"] = [key]
        try:
            _resolve_effect(state, entry, {})
        finally:
            _dispose_card(state, entry)
            state.pop("resolving_keys", None)
    return None


def _do_flip_trap(state: Dict, pid: str, action: Dict) -> Optional[str]:
    index = action.get("trap_index")
    if type(index) is not int or not _trap_flip_playable(state, pid, index):
        return "that trap cannot be flipped now"
    key = state["players"][pid]["traps"][index]["key"]
    card = CARDS[key]
    error = _validate_needs(state, pid, card, action, {"type", "game_token", "window_id", "trap_index"})
    if error:
        return error
    top = _top_entry(state)
    target_id = action.get("target_id")
    if card["effect"]["op"] in COUNTER_OPS:
        if top is None or top["actor"] == pid:
            return "that trap cannot answer your own card"
    elif card.get("trigger") == "steal_from_me":
        if top is None:
            return "that trap cannot be flipped now"
        target_id = top["actor"]
    state["players"][pid]["traps"].pop(index)
    _stat(state, pid, "traps_flipped")
    entry = _make_entry(state, key, pid, "trap", target_id=target_id,
                        target_ids=action.get("target_ids"))
    _log(state, "flip_trap", pid, card=key, target_id=entry["target_id"])
    _open_window(state, entry)
    return None


def _do_counter(state: Dict, pid: str, action: Dict) -> Optional[str]:
    key = action.get("card_id")
    if not isinstance(key, str) or key not in _hand(state, pid) or not _counter_playable(state, pid, key):
        return "that counter cannot be played now"
    card = CARDS[key]
    error = _validate_needs(state, pid, card, action, {"type", "game_token", "window_id", "card_id"})
    if error:
        return error
    top = _top_entry(state)
    _hand(state, pid).remove(key)
    _stat(state, pid, "counters")
    entry = _make_entry(state, key, pid, "counter", target_id=action.get("target_id"))
    _log(state, "counter", pid, card=key, against=top["key"] if top else None)
    _open_window(state, entry)
    return None


def _do_shout(state: Dict, pid: str, action: Dict) -> Optional[str]:
    if set(action) != {"type", "game_token", "window_id"}:
        return "invalid action fields"
    state["players"][pid]["declared"] = True
    _stat(state, pid, "shouts")
    _log(state, "shout", pid)
    return None


def _do_ready(state: Dict, pid: str, kind: str, action: Dict) -> Optional[str]:
    if set(action) != {"type", "game_token", "window_id"}:
        return "invalid action fields"
    if pid not in state["ready"]:
        state["ready"].append(pid)
    if set(state["ready"]) >= set(state["turn_order"]):
        state["ready"] = []
        if kind == "confirm_end":
            state["game_over"] = True
            _set_phase(state, "game_over")
        else:
            state["round"] += 1
            state["round_log_start"] = state["log_serial"]
            pid = state["round_summary"]["next_player"]
            if _begin_turn(state, pid):
                _advance_turn(state, pid)
    return None


# ---------------------------------------------------------------------------
# Game module
# ---------------------------------------------------------------------------

class MuffinTimeGame:
    game_id = "muffin_time"
    SERVER_HOOKS = GameServerHooks(
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        cfg = {} if config is None else config
        if not isinstance(cfg, dict) or set(cfg) - {"seed"}:
            raise ValueError("invalid Muffin Time configuration")
        seed = cfg.get("seed", secrets.token_hex(20))
        if type(seed) is not int and not (isinstance(seed, str) and 1 <= len(seed) <= 80):
            raise ValueError("invalid seed")
        if not MIN_PLAYERS <= len(players) <= MAX_PLAYERS:
            raise ValueError("Muffin Time requires 2 to 8 players")
        meta = {player["player_id"]: dict(player) for player in players}
        if len(meta) != len(players):
            raise ValueError("player IDs must be unique")
        order = sorted(meta, key=lambda pid: (meta[pid].get("seat", 0), pid))
        state = {
            "version": 1, "config": {}, "seed": seed, "rng_counter": 0,
            "game_token": secrets.token_hex(16), "window_id": 0, "revision": 0,
            "player_meta": meta, "turn_order": order,
            "players": {pid: {
                "hand": [], "traps": [], "declared": False, "skip_turns": 0,
                "stats": {name: 0 for name in STATS},
            } for pid in order},
            "deck": [], "discard": [], "removed": [],
            "direction": 1, "current_turn": None, "turn_number": 1, "round": 1,
            "round_anchor": None, "round_log_start": 0, "target_number": DEFAULT_TARGET,
            "phase": "playing", "turn_state": {"trap_placed": False, "action_taken": False, "extra_actions": 0},
            "stack": [], "pending": None, "choice": None, "choice_queue": [], "choice_serial": 0,
            "forced_next": None, "locks": {"no_win": None, "no_counters": None},
            "end_condition": None,
            "history": [], "log_serial": 0, "ready": [],
            "round_summary": None, "final_summary": None,
            "winner_ids": [], "win_reason": None, "game_over": False,
        }
        deck = sorted(ALL_KEYS)
        _rng(state).shuffle(deck)
        state["deck"] = deck
        for _ in range(START_HAND):
            for pid in order:
                _hand(state, pid).append(state["deck"].pop(0))
        start = _rng(state).choice(order)
        state["current_turn"] = start
        state["round_anchor"] = start
        _log(state, "start", start, target=DEFAULT_TARGET)
        _log(state, "turn", start)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        phase = state["phase"]
        if phase == "game_over":
            return []
        if phase in ("round_review", "final_review"):
            return [] if player_id in state["ready"] else [
                "confirm_end" if phase == "final_review" else "next_round"]
        legal: List[str] = []
        player = state["players"][player_id]
        if (phase in ("playing", "reaction") and state.get("choice") is None
                and not player["declared"] and len(player["hand"]) == state["target_number"]):
            legal.append("shout")
        if phase == "choice":
            choice = state.get("choice")
            if choice and player_id in _choice_choosers(choice):
                legal.append("choose")
            return legal
        playable = _playable_map(state, player_id)
        if phase == "reaction":
            entry = _top_entry(state)
            if entry is not None and entry["actor"] != player_id and player_id not in state["pending"]["passed"]:
                legal.append("pass")
                if playable["counter"]:
                    legal.append("counter")
                if playable["flip_trap"]:
                    legal.append("flip_trap")
            return legal
        if state["current_turn"] == player_id and phase == "playing":
            if playable["place_trap"]:
                legal.append("place_trap")
            turn = state["turn_state"]
            if not turn["action_taken"]:
                legal.append("draw")
            if playable["play"]:
                legal.append("play")
        if playable["flip_trap"] and "flip_trap" not in legal:
            legal.append("flip_trap")
        return legal

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        if (action.get("game_token") != state["game_token"] or type(action.get("window_id")) is not int
                or action["window_id"] != state["window_id"]):
            return [], "stale action; use the current game state"
        if player_id not in state["players"]:
            return [], "unknown player"
        if kind not in MuffinTimeGame.get_legal_actions(state, player_id):
            return [], "action not available"
        first_log = state["log_serial"]
        # Every handler validates completely before it mutates anything.
        if kind == "place_trap":
            error = _do_place_trap(state, player_id, action)
        elif kind == "draw":
            error = _do_draw(state, player_id, action)
        elif kind == "play":
            error = _do_play(state, player_id, action)
        elif kind == "flip_trap":
            error = _do_flip_trap(state, player_id, action)
        elif kind == "counter":
            error = _do_counter(state, player_id, action)
        elif kind == "pass":
            error = None if set(action) == {"type", "game_token", "window_id"} else "invalid action fields"
            if error is None:
                _handle_pass(state, player_id)
        elif kind == "shout":
            error = _do_shout(state, player_id, action)
        elif kind == "choose":
            error = _resolve_choice(state, player_id, action)
        elif kind in ("next_round", "confirm_end"):
            error = _do_ready(state, player_id, kind, action)
        else:
            error = "action not available"
        if error:
            return [], error
        _run_passives(state)
        _settle(state)
        state["revision"] += 1
        logs = [row for row in state["history"] if row["number"] > first_log]
        return [{"type": "muffin_time:update", "payload": {"moves": copy.deepcopy(logs)}}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        own = state["players"].get(viewer_id)
        players = []
        for pid in state["turn_order"]:
            player = state["players"][pid]
            mine = pid == viewer_id
            traps = []
            for index, trap in enumerate(player["traps"]):
                visible = mine or trap.get("revealed")
                traps.append({"index": index, "key": trap["key"] if visible else None})
            players.append({
                "player_id": pid,
                "name": state["player_meta"][pid].get("name", pid),
                "seat": state["player_meta"][pid].get("seat", 0),
                "is_bot": bool(state["player_meta"][pid].get("is_bot")),
                "hand_count": len(player["hand"]),
                "traps": traps,
                "declared": player["declared"],
                "skip_turns": player["skip_turns"],
                "ready": pid in state["ready"],
            })
        return {
            "game_id": MuffinTimeGame.game_id, "you": viewer_id, "config": {},
            "game_token": state["game_token"], "window_id": state["window_id"],
            "revision": state["revision"], "phase": state["phase"],
            "current_turn": state["current_turn"], "turn_number": state["turn_number"],
            "round": state["round"], "direction": state["direction"],
            "target_number": state["target_number"], "locks": dict(state["locks"]),
            "end_condition": copy.deepcopy(state.get("end_condition")),
            "turn_state": dict(state["turn_state"]),
            "players": players,
            "hand": list(own["hand"]) if own else [],
            "playable": _playable_map(state, viewer_id),
            "deck_count": len(state["deck"]), "discard": list(state["discard"]),
            "removed_count": len(state["removed"]),
            "pending": _public_pending(state, viewer_id),
            "choice": _public_choice(state, viewer_id),
            "history": copy.deepcopy(state["history"]),
            "ready": list(state["ready"]),
            "round_summary": copy.deepcopy(state["round_summary"]),
            "final_summary": copy.deepcopy(state["final_summary"]),
            "winner_ids": list(state["winner_ids"]), "win_reason": state["win_reason"],
            "game_over": state["game_over"],
            "legal_actions": MuffinTimeGame.get_legal_actions(state, viewer_id),
            "cards": {key: {
                "kind": card["kind"], "name": card["name"], "name_zh": card["name_zh"],
                "emoji": card["emoji"], "text": card["text"], "minigame": bool(card.get("minigame")),
                "needs": card.get("needs") or {}, "trigger": card.get("trigger"),
                "counterable": card.get("counterable", True), "effect": card["effect"],
            } for key, card in CARDS.items()},
        }

    @staticmethod
    def bot_move(state: Dict, player_id: str) -> Optional[Dict]:
        return MuffinTimeGame.bot_move_from_view(MuffinTimeGame.get_public_view(state, player_id))

    @staticmethod
    def bot_move_from_view(view: Dict) -> Optional[Dict]:
        return _bot_move(view)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(data: Dict) -> Dict:
        state = copy.deepcopy(data)
        if not isinstance(state, dict) or state.get("version") != 1:
            raise ValueError("invalid Muffin Time save")
        try:
            order = state["turn_order"]
            if (not MIN_PLAYERS <= len(order) <= MAX_PLAYERS or set(order) != set(state["players"])
                    or state["phase"] not in PHASES):
                raise ValueError("invalid players or phase")
            seen: List[str] = []
            seen.extend(state["deck"])
            seen.extend(state["discard"])
            seen.extend(state["removed"])
            for player in state["players"].values():
                seen.extend(player["hand"])
                seen.extend(trap["key"] for trap in player["traps"])
            seen.extend(entry["key"] for entry in state["stack"])
            if len(seen) != len(ALL_KEYS) or set(seen) != ALL_KEYS:
                raise ValueError("invalid saved cards")
            MuffinTimeGame.get_public_view(state, order[0])
        except (KeyError, TypeError, AttributeError) as exc:
            raise ValueError("invalid Muffin Time save") from exc
        return state


def _public_entry(entry: Dict, viewer_id: str) -> Dict:
    return {
        "key": entry["key"], "actor": entry["actor"], "kind": entry["kind"],
        "target_id": entry.get("target_id"), "target_ids": list(entry.get("target_ids") or []),
        "mode": entry.get("mode"), "cancelled": entry["cancelled"],
        "victims": list(entry["victims"]), "beneficiaries": list(entry["beneficiaries"]),
        "tags": list(entry["tags"]), "minigame": entry["minigame"],
        "number": entry.get("number") if entry["actor"] == viewer_id else None,
    }


def _public_pending(state: Dict, viewer_id: str) -> Optional[Dict]:
    pending = state.get("pending")
    if not pending:
        return None
    entry = state["stack"][pending["index"]]
    return {
        "index": pending["index"],
        "entry": _public_entry(entry, viewer_id),
        "stack": [_public_entry(item, viewer_id) for item in state["stack"]],
        "passed": list(pending["passed"]),
        "waiting": [pid for pid in state["turn_order"]
                    if pid != entry["actor"] and pid not in pending["passed"]],
    }


def _public_choice(state: Dict, viewer_id: str) -> Optional[Dict]:
    choice = state.get("choice")
    if not choice:
        return None
    choosers = _choice_choosers(choice)
    out = {key: value for key, value in choice.items() if key not in ("cards", "picks", "prompt")}
    out["prompt"] = choice.get("prompt") or {"en": "Make a choice.", "zh": "请做出选择。"}
    out["choosers"] = choosers
    out["your_turn"] = viewer_id in choosers
    out["cards"] = list(choice.get("cards") or []) if viewer_id in choosers else []
    if choice["kind"] == "rps":
        out["submitted"] = sorted(choice["picks"])
    return out


# ---------------------------------------------------------------------------
# Bot
# ---------------------------------------------------------------------------

def _bot_seed(view: Dict, salt: str) -> int:
    return sum(ord(ch) * (index + 1) for index, ch in enumerate(
        "{}:{}:{}:{}".format(view["game_token"], view["window_id"], view["you"], salt)))


def _bot_leader(view: Dict) -> Optional[Dict]:
    others = [p for p in view["players"] if p["player_id"] != view["you"]]
    if not others:
        return None
    return max(others, key=lambda p: (p["declared"], p["hand_count"], -p["seat"]))


def _bot_value(view: Dict, key: str) -> int:
    card = view["cards"][key]
    if card["kind"] == "counter":
        return 100
    if card["kind"] == "trap":
        return 45
    op = card["effect"]["op"]
    return {"draw": 70, "draw_bottom": 60, "draw_bear": 75, "steal": 55, "steal_each": 65,
            "discard": 50, "discard_all": 60, "skip_turn": 40, "no_win": 55}.get(op, 35)


def _bot_delta(view: Dict, key: str, fields: Dict) -> float:
    me = view["you"]
    card = view["cards"][key]
    effect = card["effect"]
    op = effect["op"]
    n = effect.get("n") or 0
    size = len(view["hand"])
    goal = view["target_number"]
    others = [p for p in view["players"] if p["player_id"] != me]
    leader = _bot_leader(view)
    target = fields.get("target_id")
    if op in ("draw", "draw_bottom", "draw_bear", "draw_and_target_draw"):
        return n
    if op == "target_draw":
        return n if target == me else 0
    if op == "level_up":
        return effect.get("self_n", 0)
    if op == "take_discard":
        return min(n, len(view["discard"]))
    if op == "look_top":
        return 1
    if op == "barbershop":
        return n
    if op == "steal":
        return min(n, (leader or {}).get("hand_count", 0)) if fields.get("mode") != "deck" else n
    if op == "steal_each":
        return n * len(others)
    if op == "steal_same":
        return n * sum(1 for p in others if p["hand_count"] == size)
    if op == "peek_take":
        return 1
    if op in ("discard", "discard_all", "discard_kind"):
        return -n if target == me and op == "discard" else 0
    if op == "everyone_discard":
        return -n
    if op == "level_down":
        return -effect.get("self_n", 0)
    if op == "discard_self":
        return -size
    if op == "discard_choice":
        return -(n if n is not None else max(0, size - goal))
    if op == "new_you":
        return 0
    if op == "keep_one":
        return -(size - 1)
    if op == "give":
        return -(n if n is not None else max(0, size - goal))
    if op == "swap_hands":
        other = next((p for p in others if p["player_id"] == target), None)
        return (other["hand_count"] - size) if other else 0
    if op == "reset":
        return START_HAND - size
    if op == "give_this":
        return effect.get("steal", 0)
    if op == "mg_winner_draw":
        return n if target == me else 0
    if op == "mg_rps":
        return 1.5
    return 0


def _bot_candidates(view: Dict, key: str) -> List[Dict]:
    card = view["cards"][key]
    needs = card.get("needs") or {}
    me = view["you"]
    others = [p for p in view["players"] if p["player_id"] != me]
    leader = _bot_leader(view)
    weakest = min(others, key=lambda p: p["hand_count"]) if others else None
    goal = view["target_number"]
    size = len(view["hand"])
    op = card["effect"]["op"]
    results: List[Dict] = []
    if needs.get("targets"):
        ids = [p["player_id"] for p in sorted(others, key=lambda p: -p["hand_count"])][:needs["targets"]["max"]]
        if ids:
            results.append({"target_ids": ids})
        return results
    if needs.get("mode"):
        for mode in needs["mode"]:
            fields = {"mode": mode}
            if (needs.get("target_when") or {}).get("mode") == mode and leader:
                fields["target_id"] = leader["player_id"]
            results.append(fields)
        return results
    if needs.get("target"):
        if needs["target"] == "any":
            picks = []
            if op in ("target_draw", "mg_winner_draw"):
                picks = [me] + ([weakest["player_id"]] if weakest else [])
            elif op == "discard":
                picks = [me] + [p["player_id"] for p in sorted(others, key=lambda p: -p["hand_count"])]
            else:
                picks = [p["player_id"] for p in sorted(others, key=lambda p: -p["hand_count"])]
        elif op in ("give", "swap_hands"):
            picks = [p["player_id"] for p in sorted(others, key=lambda p: abs(p["hand_count"] - goal))]
        elif op in ("target_draw", "mg_winner_draw"):
            picks = [p["player_id"] for p in sorted(others, key=lambda p: p["hand_count"])]
        else:
            picks = [p["player_id"] for p in sorted(others, key=lambda p: (-p["declared"], -p["hand_count"]))]
        for target in dict.fromkeys(picks):
            fields = {"target_id": target}
            if needs.get("number"):
                low, high = needs["number"]["min"], needs["number"]["max"]
                if op == "mg_guess":
                    held = next((p["hand_count"] for p in others if p["player_id"] == target), 0)
                    guess = held // 2
                else:
                    guess = max(1, size - 1) if size >= 4 else goal
                fields["number"] = max(low, min(high, guess))
            results.append(fields)
        return results
    if needs.get("number"):
        low, high = needs["number"]["min"], needs["number"]["max"]
        guess = max(1, size - 1) if size >= 4 else goal
        results.append({"number": max(low, min(high, guess))})
        return results
    return [{}]


def _bot_score(view: Dict, key: str, fields: Dict) -> float:
    me = view["you"]
    card = view["cards"][key]
    effect = card["effect"]
    op = effect["op"]
    size = len(view["hand"])
    goal = view["target_number"]
    mine = next(p for p in view["players"] if p["player_id"] == me)
    others = [p for p in view["players"] if p["player_id"] != me]
    leader = _bot_leader(view)
    new_size = size - 1 + _bot_delta(view, key, fields)
    score = -abs(new_size - goal) * 10.0
    if new_size > goal:
        score -= 15
    if new_size == goal:
        score += 25
    if mine["declared"] and new_size != goal:
        score -= 40
    target = fields.get("target_id")
    leader_id = leader["player_id"] if leader else None
    if op in ("steal", "discard", "discard_all", "discard_kind", "mg_loser_discard", "peek_take", "give_this"):
        if target == leader_id:
            score += 12
        elif target and target != me:
            score += 4
    if op in ("steal_each", "steal_same"):
        score += 10
    if op == "skip_turn" and target == leader_id:
        score += 10
    if op == "no_win":
        score += 30 if mine["declared"] else -25
    if op == "end_condition":
        counts = {p["player_id"]: p["hand_count"] for p in view["players"]}
        wanted = min(counts.values()) if effect["mode"] == "fewest" else max(counts.values())
        ties = [pid for pid, value in counts.items() if value == wanted]
        score += 30 if ties == [me] else -25
    if op == "reset":
        score -= 20
    if op == "set_target":
        number = fields.get("number", goal)
        score += 20 if number == size - 1 and size - 1 >= 2 else -10
    if op in ("target_draw", "mg_winner_draw") and target == me:
        score += 8
    if op == "keep_one" and size <= 1:
        score -= 30
    if op == "nothing":
        score -= 5
    if op == "mg_coin":
        score += 2
    if card["kind"] == "action" and card.get("minigame"):
        score += 3
    return score + _bot_value(view, key) / 20.0


def _bot_reaction(view: Dict, act) -> Optional[Dict]:
    pending = view.get("pending")
    if not pending:
        return None
    me = view["you"]
    entry = pending["entry"]
    size = len(view["hand"])
    goal = view["target_number"]
    cards = view["cards"]
    leader = _bot_leader(view)
    for index in view["playable"]["flip_trap"]:
        key = next((trap["key"] for trap in
                    next(p for p in view["players"] if p["player_id"] == me)["traps"]
                    if trap["index"] == index), None)
        if key and cards[key].get("trigger") in ("steal_from_me", "discard_me", "affects_me", "hand_empty"):
            return act("flip_trap", trap_index=index)
    counters = view["playable"]["counter"]
    if not counters:
        return None
    hurts_me = me in entry["victims"]
    wants_defence = hurts_me and (size >= goal - 2 or "discard" in entry["tags"])
    actor = next((p for p in view["players"] if p["player_id"] == entry["actor"]), None)
    blocks_win = (entry["kind"] == "action" and entry["actor"] in entry["beneficiaries"]
                  and actor is not None and (actor["declared"] or actor["hand_count"] >= goal - 1))
    if not wants_defence and not blocks_win:
        return None
    ranked = sorted(counters, key=lambda key: (
        cards[key]["effect"]["op"] in CANCEL_OPS,
        cards[key]["effect"].get("n", 0),
    ), reverse=True)
    key = ranked[0]
    op = cards[key]["effect"]["op"]
    fields = {"card_id": key}
    if (cards[key].get("needs") or {}).get("target"):
        picks = [p["player_id"] for p in view["players"] if p["player_id"] not in (me, entry["actor"])]
        if not picks:
            return None
        fields["target_id"] = leader["player_id"] if leader and leader["player_id"] in picks else picks[0]
    if op in COUNTER_OPS:
        return act("counter", **fields)
    return None


def _bot_choice(view: Dict, act) -> Optional[Dict]:
    choice = view.get("choice")
    if not choice:
        return None
    kind = choice["kind"]
    if kind in ("option", "rps"):
        options = list(choice.get("options") or [])
        if kind == "option" and choice.get("context") == "report":
            option = "success"
        else:
            option = options[_bot_seed(view, "opt") % len(options)] if options else ""
        return act("choose", choice_id=choice["id"], option=option)
    candidates = list(choice.get("cards") or [])
    if kind in ("discard", "discard_any", "give", "keep_one"):
        pool = list(view["hand"])
        ranked = sorted(pool, key=lambda key: _bot_value(view, key))
        if kind == "keep_one":
            picked = ranked[-1:]
        elif kind == "discard":
            picked = ranked[:choice["count"]]
        else:
            picked = ranked[:choice.get("max", 0)]
            low = choice.get("min", 0)
            if len(picked) < low:
                picked = pool[:low]
        return act("choose", choice_id=choice["id"], card_ids=picked)
    ranked = sorted(candidates, key=lambda key: _bot_value(view, key), reverse=True)
    return act("choose", choice_id=choice["id"], card_ids=ranked[:choice.get("count", 1)])


def _bot_move(view: Dict) -> Optional[Dict]:
    legal = view["legal_actions"]
    if not legal:
        return None

    def act(kind: str, **fields) -> Dict:
        return {"type": kind, "game_token": view["game_token"],
                "window_id": view["window_id"], **fields}

    me = view["you"]
    if "next_round" in legal:
        return act("next_round")
    if "confirm_end" in legal:
        return act("confirm_end")
    if "shout" in legal:
        return act("shout")
    if "choose" in legal:
        return _bot_choice(view, act)
    if view["phase"] == "reaction":
        if "pass" not in legal:
            return None
        decision = _bot_reaction(view, act)
        return decision or act("pass")
    if view["phase"] != "playing":
        return None
    mine = next((p for p in view["players"] if p["player_id"] == me), None)
    if mine is None:
        return None
    goal = view["target_number"]
    size = len(view["hand"])
    cards = view["cards"]
    leader = _bot_leader(view)
    if "flip_trap" in legal:
        for index in view["playable"]["flip_trap"]:
            key = next((trap["key"] for trap in mine["traps"] if trap["index"] == index), None)
            if not key:
                continue
            trigger = cards[key].get("trigger")
            fields = {"trap_index": index}
            needs = cards[key].get("needs") or {}
            if needs.get("target") and leader:
                if needs["target"] == "other":
                    fields["target_id"] = leader["player_id"]
                else:
                    fields["target_id"] = me
            if needs.get("targets") and leader:
                fields["target_ids"] = [p["player_id"] for p in view["players"]
                                        if p["player_id"] != me][:needs["targets"]["max"]]
            if trigger == "hand_empty" or (trigger == "manual" and leader and leader["hand_count"] >= goal - 3):
                return act("flip_trap", **fields)
    if view["current_turn"] != me:
        return None
    if "place_trap" in legal and view["playable"]["place_trap"]:
        fields = {"card_id": view["playable"]["place_trap"][0]}
        if len(mine["traps"]) >= MAX_TRAPS:
            fields["replace_index"] = 0
        return act("place_trap", **fields)
    if "play" in legal:
        best = None
        for key in view["playable"]["play"]:
            for fields in _bot_candidates(view, key):
                score = _bot_score(view, key, fields)
                if best is None or score > best[0]:
                    best = (score, key, fields)
        draw_size = size + 1
        baseline = -abs(draw_size - goal) * 10.0
        if draw_size == goal:
            baseline += 25
        if draw_size > goal:
            baseline -= 15
        if mine["declared"] and draw_size != goal:
            baseline -= 40
        if best and best[0] > baseline:
            return act("play", card_id=best[1], **best[2])
    if "draw" in legal:
        return act("draw")
    if "play" in legal:
        key = view["playable"]["play"][0]
        fields = _bot_candidates(view, key)[0]
        return act("play", card_id=key, **fields)
    return None
