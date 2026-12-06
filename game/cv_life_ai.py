"""Heuristic bot for CV: The Game of Life (人生履历).

The bot only reads the public view a player in that seat would receive.
"""

from collections import Counter
from typing import Dict, List, Optional


SET_SCORE = (0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55)
SYMBOL_VALUE = {"H": 1.0, "K": 1.0, "R": 1.0, "M": 1.15, "L": 0.5, "B": -1.0, "W": 1.2}
STACKS = ("health", "knowledge", "relationship", "work", "possession")
FLEX = ("health", "knowledge", "relationship")


def _me(view: Dict) -> Optional[Dict]:
    for player in view["players"]:
        if player["player_id"] == view["you"]:
            return player
    return None


def _token_value(card: Dict) -> float:
    effect = card.get("effect") or {}
    event = card.get("event") or {}
    tokens = effect.get("tokens") or event.get("tokens") or []
    value = sum(SYMBOL_VALUE.get(symbol, 0) for symbol in tokens)
    value += 0.9 * (effect.get("dice") or 0) + 0.6 * (effect.get("throws") or 0)
    if effect.get("reroll_badluck"):
        value += 0.8
    if effect.get("discount"):
        value += 1.4
    if effect.get("convert"):
        value += 0.9
    if effect.get("neighbor_work"):
        value += 0.7
    if effect.get("double"):
        value += 1.5
    if effect.get("upkeep"):
        value -= 0.8 * len(effect["upkeep"])
    if event.get("insurance"):
        value += 0.6
    if event.get("dice"):
        value += 0.8
    if event.get("discount"):
        value += 0.9
    return value


def _goal_bonus(view: Dict, me: Dict, card: Dict) -> float:
    counts = {kind: len(cards) for kind, cards in me["stacks"].items()}
    types = [kind for kind in card["types"] if kind in STACKS]
    bonus = 0.0
    public_ids = {goal["id"] for goal in view["public_goals"]}
    goals = [view["goals"][goal_id] for goal_id in view["goals"]
             if goal_id in public_ids or goal_id == view.get("goal")]
    for goal in goals:
        kind = goal["kind"]
        if kind == "collector" and "possession" in types:
            bonus += 1.2
        elif kind == "hard_worker" and "work" in types:
            bonus += 2.0
        elif kind == "renaissance_man" and types:
            bonus += 1.5 if min(counts[stack] for stack in STACKS) in [counts[t] for t in types] else 0.4
        elif kind == "sound_mind" and set(types) & {"knowledge", "health"}:
            bonus += 1.0
        elif kind == "activist" and set(types) & {"relationship", "health"}:
            bonus += 1.0
        elif kind == "successful_person" and set(types) & {"possession", "work"}:
            bonus += 1.0
        elif kind == "life_of_the_party" and set(types) & {"relationship", "knowledge"}:
            bonus += 1.0
        elif kind == "jack_of_all_trades":
            bonus += 0.4 * len((card.get("effect") or {}).get("tokens") or [])
    return bonus


def _card_value(view: Dict, me: Dict, card: Dict) -> float:
    if card["types"] == ["event"]:
        return 0.6 * _token_value(card) + 0.3
    counts = {kind: len(cards) for kind, cards in me["stacks"].items()}
    turns = max(1, (sum(view["decks"].values()) + len(view["track"])) // max(1, len(view["players"])))
    value = 0.0
    if "possession" in card["types"]:
        value += card.get("vp", 0) * 1.2
    for kind in FLEX:
        if kind in card["types"]:
            have = counts[kind]
            value += (SET_SCORE[min(have + 1, 10)] - SET_SCORE[min(have, 10)]) * 1.2
    if "work" in card["types"]:
        value += 1.0
    value += _token_value(card) * min(turns, 5) * 0.55
    return value + _goal_bonus(view, me, card)


def _pool_counts(view: Dict) -> Counter:
    return Counter(item["sym"] for item in view["turn"]["pool"])


def _missing(pool: Counter, need: Dict[str, int]) -> int:
    wilds = pool.get("W", 0)
    short = 0
    for symbol, count in need.items():
        gap = count - pool.get(symbol, 0)
        if gap > 0:
            if symbol in ("H", "K", "R", "M"):
                gap = max(0, gap - wilds)
                wilds = max(0, wilds - (count - pool.get(symbol, 0) - gap))
            short += gap
    return short


def _placement(view: Dict, me: Dict, card: Dict, kind: str) -> Optional[int]:
    """Return the card id to place under, or None for the top of the stack."""
    if kind not in FLEX:
        return None
    stack = me["stacks"][kind]
    if not stack:
        return None
    top = view["cards"][stack[-1]]
    top_effect = top.get("effect") or {}
    new_effect = card.get("effect") or {}
    if top_effect.get("double") and not new_effect.get("double"):
        return top["id"]
    if _token_value(top) > _token_value(card) + 0.2:
        return top["id"]
    return None


def _buy_action(view: Dict, me: Dict, slot: Dict) -> Dict:
    card = view["cards"][slot["card"]]
    kind = slot["kinds"][0] if slot["kinds"] else None
    action = {"type": "buy", "step": view["step"], "slot": view["track"].index(slot["card"]), "luck": False}
    if kind is not None:
        action["kind"] = kind
        under = _placement(view, me, card, kind)
        if under is not None:
            action["under"] = under
    return action


def _best_slot(view: Dict, me: Dict, require_affordable: bool = True) -> Optional[Dict]:
    best, best_value = None, 0.0
    for slot in view["turn"]["slots"]:
        if slot["blocked"]:
            continue
        if require_affordable and not (slot["affordable"] or slot["luck"]):
            continue
        card = view["cards"][slot["card"]]
        value = _card_value(view, me, card) - (0.35 * sum(slot["need"].values()) if not slot["luck"] else 0)
        if slot["luck"] and not slot["affordable"]:
            value -= 1.5
        if value > best_value:
            best, best_value = slot, value
    return best


def _convert_action(view: Dict, me: Dict) -> Optional[Dict]:
    """Turn a surplus symbol into one a wanted cost is still missing."""
    turn = view["turn"]
    pool = _pool_counts(view)
    wanted = Counter()
    for slot in turn["slots"]:
        if not slot["blocked"]:
            wanted.update(slot["need"])
    missing = {symbol for symbol, count in wanted.items() if pool.get(symbol, 0) < count}
    if not missing:
        return None
    for ability in turn["abilities"]:
        if ability["kind"] != "convert" or ability["used"]:
            continue
        for option in ability["options"]:
            source, target = option["from"], option["to"]
            if source == target or target == "B" or target not in missing:
                continue
            surplus = pool.get(source, 0) - wanted.get(source, 0)
            if source == "B":
                surplus = pool.get("B", 0) - 2
            if surplus <= 0:
                continue
            return {"type": "convert", "step": view["step"], "card": ability["card"],
                    "from": source, "to": target, "count": 1}
    return None


def _neighbor_action(view: Dict) -> Optional[Dict]:
    turn = view["turn"]
    pool = _pool_counts(view)
    wanted = Counter()
    for slot in turn["slots"]:
        if not slot["blocked"]:
            wanted.update(slot["need"])
    for ability in turn["abilities"]:
        if ability["kind"] != "neighbor":
            continue
        for neighbor in ability["neighbors"]:
            for symbol in neighbor["symbols"]:
                if symbol in ("H", "K", "R", "M") and wanted.get(symbol, 0) > pool.get(symbol, 0):
                    return {"type": "neighbor_symbol", "step": view["step"],
                            "neighbor": neighbor["player_id"], "symbol": symbol}
    return None


def _hand_action(view: Dict, me: Dict) -> Optional[Dict]:
    turn = view["turn"]
    if len(turn["bought"]) >= 2:
        return None
    target = _best_slot(view, me, require_affordable=False)
    if target is None or target["blocked"] or target["luck"]:
        return None
    pool = _pool_counts(view)
    short = _missing(pool, target["need"])
    if short <= 0 or short > 2:
        return None
    best, best_gain = None, 0
    for entry in turn["hand_info"]:
        if not entry["playable"]:
            continue
        card = view["cards"][entry["card"]]
        event = card.get("event") or {}
        gain = 0
        for symbol in event.get("tokens", []):
            if target["need"].get(symbol, 0) > pool.get(symbol, 0):
                gain += 1
        if event.get("discount") and target["need"].get(event["discount"], 0) > 0:
            gain += 1
        if event.get("dice"):
            gain += 1
        if gain > best_gain:
            best, best_gain = entry["card"], gain
    if best is None:
        return None
    return {"type": "play_hand", "step": view["step"], "card": best}


def _reroll_action(view: Dict) -> Optional[Dict]:
    turn = view["turn"]
    if turn["throws_left"] <= 0:
        return None
    pool = Counter(item["sym"] for item in turn["pool"] if item["src"] == "die")
    wanted = Counter()
    for slot in turn["slots"]:
        if not slot["blocked"]:
            wanted.update(slot["need"])
    keep = Counter()
    reroll = []
    for index, die in enumerate(turn["dice"]):
        symbol = die["sym"]
        if symbol == "B" and die["frozen"] and not turn.get("can_reroll_badluck"):
            keep[symbol] += 1
            continue
        if symbol in wanted and wanted[symbol] > keep[symbol]:
            keep[symbol] += 1
            continue
        if symbol == "L" and pool.get("L", 0) >= 2:
            keep[symbol] += 1
            continue
        reroll.append(index)
    if not reroll:
        return None
    return {"type": "reroll", "step": view["step"], "dice": reroll}


def choose_action(view: Dict) -> Optional[Dict]:
    legal = view.get("legal_actions") or []
    if not legal:
        return None
    step = view["step"]
    phase = view["phase"]
    me = _me(view)
    if phase == "draft":
        options = me["draft_options"] if me else []
        if not options:
            return None
        card = max(options, key=lambda card_id: _card_value(view, me, view["cards"][card_id]))
        return {"type": "draft_pick", "step": step, "card": card}
    if phase == "game_over":
        return {"type": "confirm_end", "step": step}
    if phase == "round_end":
        return {"type": "next_round", "step": step}
    if phase == "social":
        slots = view.get("social_slots") or []
        best, best_value = None, 0.0
        for slot in slots:
            if slot["blocked"]:
                continue
            value = _card_value(view, me, view["cards"][slot["card"]])
            if value > best_value:
                best, best_value = slot, value
        if best is None:
            return {"type": "social_skip", "step": step}
        card = view["cards"][best["card"]]
        action = {"type": "social_take", "step": step, "slot": view["track"].index(best["card"])}
        if best["kinds"]:
            kind = best["kinds"][0]
            action["kind"] = kind
            under = _placement(view, me, card, kind)
            if under is not None:
                action["under"] = under
        return action
    turn = view.get("turn")
    if turn is None or me is None:
        return None
    if phase == "roll":
        if "roll" in legal:
            return {"type": "roll", "step": step}
        if "play_hand" in legal:
            zoo = next((entry for entry in turn["hand_info"]
                        if entry["playable"] and (view["cards"][entry["card"]].get("event") or {}).get("dice")), None)
            if zoo is not None and turn["throws_left"] <= 1:
                return {"type": "play_hand", "step": step, "card": zoo["card"]}
        if _best_slot(view, me) is not None and turn["throws_left"] < 2:
            return {"type": "end_roll", "step": step}
        reroll = _reroll_action(view)
        if reroll is not None and "reroll" in legal:
            return reroll
        return {"type": "end_roll", "step": step}
    if phase == "buy":
        if "play_hand" in legal:
            hand = _hand_action(view, me)
            if hand is not None:
                return hand
        if "convert" in legal:
            convert = _convert_action(view, me)
            if convert is not None:
                return convert
        if "neighbor_symbol" in legal:
            neighbor = _neighbor_action(view)
            if neighbor is not None:
                return neighbor
        if "buy" in legal and len(turn["bought"]) < 2:
            slot = _best_slot(view, me)
            if slot is not None:
                action = _buy_action(view, me, slot)
                if slot["luck"] and not slot["affordable"]:
                    action["luck"] = True
                return action
        return {"type": "end_buy", "step": step}
    if phase == "misfortune":
        if "play_hand" in legal:
            insurance = next((entry["card"] for entry in turn["hand_info"]
                              if (view["cards"][entry["card"]].get("event") or {}).get("insurance")), None)
            if insurance is not None:
                return {"type": "play_hand", "step": step, "card": insurance}
        stacks = [kind for kind in STACKS if me["stacks"][kind]]
        if not stacks:
            return None
        kind = min(stacks, key=lambda name: _token_value(view["cards"][me["stacks"][name][-1]])
                   + (1.5 if (view["cards"][me["stacks"][name][-1]].get("effect") or {}).get("double") else 0))
        return {"type": "discard", "step": step, "kind": kind}
    return None
