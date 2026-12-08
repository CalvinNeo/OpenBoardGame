"""Purpose-built strategy for Dead Man's Draw bots.

Every card outside the Draw Pile is public, so the bot reconstructs the exact
Draw Pile composition. It scores each candidate action with short rollouts that
sample draw order and Discard Pile shuffles, then continues the turn with a
cheap analytic policy. The design is documented in designs/task225.md.
"""

import hashlib
import random
from typing import Dict, List, Optional

from game import dead_mans_draw as dmd


ROLLOUTS = 20
MAX_CANDIDATES = 4
LEADER_WEIGHT = 0.6
OTHER_WEIGHT = 0.25
DRAW_MARGIN = 0.15
HOOK_VALUE = {"anchor": 1.2, "cannon": 1.0, "chest": 0.3, "hook": 0.2, "key": 0.3,
              "kraken": -2.0, "map": 0.3, "mermaid": 0.0, "oracle": 0.8, "sword": 1.5}


def _clone(state: Dict) -> Dict:
    """Cheap copy of the mutable parts of a state, with an empty log."""
    clone = dict(state)
    clone["deck"] = state["deck"][:]
    clone["discard"] = state["discard"][:]
    clone["river"] = [dict(entry) for entry in state["river"]]
    clone["players"] = {
        player_id: {"bank": {suit: stack[:] for suit, stack in player["bank"].items()}}
        for player_id, player in state["players"].items()
    }
    clone["map_options"] = state["map_options"][:]
    clone["ready"] = state["ready"][:]
    clone["log"] = []
    clone["bust_notice"] = None
    return clone


def _gain(bank: Dict[str, List[int]], card_id: int) -> int:
    """Score the bank gains when this card is added."""
    stack = bank.get(dmd._suit(card_id))
    if not stack:
        return dmd._value(card_id)
    return max(0, dmd._value(card_id) - dmd._value(stack[0]))


def _river_gain(state: Dict, bot_id: str, protected_only: bool = False) -> int:
    bank = state["players"][bot_id]["bank"]
    return sum(
        _gain(bank, entry["card"])
        for entry in state["river"]
        if entry["protected"] or not protected_only
    )


def _stack_loss(bank: Dict[str, List[int]], suit: str) -> int:
    stack = bank[suit]
    return dmd._value(stack[0]) - (dmd._value(stack[1]) if len(stack) > 1 else 0)


def _outcome(before: Dict[str, int], after: Dict, bot_id: str) -> float:
    """Own score gain plus weighted damage dealt to opponents."""
    scores = {player_id: dmd._score(player["bank"]) for player_id, player in after["players"].items()}
    value = float(scores[bot_id] - before[bot_id])
    damage = {player_id: before[player_id] - scores[player_id] for player_id in scores if player_id != bot_id}
    if damage:
        leader = max(before[player_id] for player_id in damage)
        for player_id, loss in damage.items():
            value += loss * (LEADER_WEIGHT if before[player_id] == leader else OTHER_WEIGHT)
    return value


def _forced_bust(state: Dict, bot_id: str, card_id: int, suits: set) -> bool:
    """True when this card's ability cannot avoid an immediate Bust."""
    suit = dmd._suit(card_id)
    bank = state["players"][bot_id]["bank"]
    if suit == "hook":
        return not any(stack and dmd._suit(stack[0]) not in suits for stack in bank.values())
    if suit == "sword":
        own = set(bank)
        return not any(
            other_suit not in own and other_suit not in suits and stack
            for player_id, player in state["players"].items() if player_id != bot_id
            for other_suit, stack in player["bank"].items()
        )
    if suit == "map":
        return bool(state["discard"]) and all(dmd._suit(other) in suits for other in state["discard"])
    return False


def _forced_draw_risk(state: Dict) -> float:
    """Approximate chance of busting inside the two draws a Kraken forces."""
    deck = state["deck"]
    if not deck:
        return 0.0
    suits = dmd._river_suits(state)
    bust = sum(1 for card in deck if dmd._suit(card) in suits)
    first = bust / len(deck)
    remaining = len(deck) - 1
    if remaining <= 0:
        return first
    second = min(1.0, (bust + max(1, remaining // len(dmd.SUIT_IDS))) / remaining)
    return 1 - (1 - first) * (1 - second)


def _key_chest_value(state: Dict, bot_id: str) -> float:
    discard = state["discard"]
    if not discard:
        return 0.0
    bank = state["players"][bot_id]["bank"]
    average = sum(_gain(bank, card) for card in discard) / len(discard)
    return average * min(len(state["river"]) + 1, len(discard))


def _ability_bonus(state: Dict, bot_id: str, card_id: int) -> float:
    suit = dmd._suit(card_id)
    suits = dmd._river_suits(state) | {suit}
    if suit in ("key", "chest"):
        bonus = _key_chest_value(state, bot_id)
        return bonus if ("chest" if suit == "key" else "key") in suits else bonus * 0.35
    if suit == "oracle":
        return 0.6
    if suit == "anchor":
        return 0.5 + 0.15 * _river_gain(state, bot_id)
    if suit == "kraken":
        return -_forced_draw_risk(state) * max(1.0, _river_gain(state, bot_id))
    if suit in ("hook", "sword", "map"):
        if _forced_bust(state, bot_id, card_id, suits):
            return -_river_gain(state, bot_id) - 1.0
        return 0.2
    return 0.0


def _should_draw(state: Dict, bot_id: str) -> bool:
    deck = state["deck"]
    if not deck:
        return False
    if state["kraken_needed"] > 0:
        return True
    suits = dmd._river_suits(state)
    bank = state["players"][bot_id]["bank"]
    safe = [card for card in deck if dmd._suit(card) not in suits]
    if not safe:
        return False
    bust = len(deck) - len(safe)
    now = _river_gain(state, bot_id)
    protected = _river_gain(state, bot_id, protected_only=True)
    expected = sum(_gain(bank, card) + _ability_bonus(state, bot_id, card) for card in safe) / len(safe)
    return (1 - bust / len(deck)) * (now + expected) + (bust / len(deck)) * protected > now + DRAW_MARGIN


def _rank_map(state: Dict, bot_id: str) -> List[int]:
    bank = state["players"][bot_id]["bank"]
    suits = dmd._river_suits(state)

    def score(card_id: int) -> float:
        value = dmd._value(card_id)
        if dmd._suit(card_id) in suits:
            return -100 - value * 0.1
        return _gain(bank, card_id) + value * 0.1

    return sorted(state["map_options"], key=lambda card: (-score(card), card))


def _rank_hook(state: Dict, bot_id: str) -> List[str]:
    bank = state["players"][bot_id]["bank"]
    suits = dmd._river_suits(state)

    def score(suit: str) -> float:
        value = dmd._value(bank[suit][0])
        if suit in suits:
            return -100 - value * 0.1
        bonus = HOOK_VALUE[suit]
        if suit in ("key", "chest") and ("chest" if suit == "key" else "key") in suits:
            bonus += _key_chest_value(state, bot_id)
        return bonus + value * 0.05

    return sorted(dmd._hook_targets(state, bot_id), key=lambda suit: (-score(suit), suit))


def _rank_sword(state: Dict, bot_id: str) -> List[Dict]:
    bank = state["players"][bot_id]["bank"]
    suits = dmd._river_suits(state)

    def score(target: Dict) -> float:
        rival = state["players"][target["target"]]["bank"]
        card_id = rival[target["suit"]][0]
        value = dmd._value(card_id)
        if target["suit"] in suits:
            return -100 - value * 0.1
        return _gain(bank, card_id) + 0.5 * _stack_loss(rival, target["suit"])

    return sorted(dmd._sword_targets(state, bot_id),
                  key=lambda target: (-score(target), target["target"], target["suit"]))


def _rank_cannon(state: Dict, bot_id: str) -> List[Dict]:
    scores = {player_id: dmd._score(player["bank"]) for player_id, player in state["players"].items()}
    leader = max(scores[player_id] for player_id in scores if player_id != bot_id)

    def score(target: Dict) -> float:
        loss = _stack_loss(state["players"][target["target"]]["bank"], target["suit"])
        return loss * (LEADER_WEIGHT if scores[target["target"]] == leader else OTHER_WEIGHT)

    return sorted(dmd._cannon_targets(state, bot_id),
                  key=lambda target: (-score(target), target["target"], target["suit"]))


def _policy(state: Dict, bot_id: str) -> Optional[Dict]:
    """Cheap continuation policy used inside rollouts."""
    phase = state["phase"]
    legal = dmd.DeadMansDrawGame.get_legal_actions(state, bot_id)
    if not legal:
        return None
    if phase == "decide":
        return {"type": "draw"} if "draw" in legal and _should_draw(state, bot_id) else {"type": "bank"}
    if phase == "oracle":
        card_id = state["oracle_card"]
        suits = dmd._river_suits(state) | {dmd._suit(card_id)}
        risky = dmd._suit(card_id) in suits or _forced_bust(state, bot_id, card_id, suits)
        return {"type": "oracle_bank"} if risky and "oracle_bank" in legal else {"type": "oracle_play"}
    if phase == "map":
        return {"type": "map_pick", "card": _rank_map(state, bot_id)[0]}
    if phase == "hook":
        return {"type": "hook_pick", "suit": _rank_hook(state, bot_id)[0]}
    if phase == "sword":
        return {"type": "sword_pick", **_rank_sword(state, bot_id)[0]}
    if phase == "cannon":
        return {"type": "cannon_pick", **_rank_cannon(state, bot_id)[0]}
    return {"type": legal[0]}


def _candidates(state: Dict, bot_id: str) -> List[Dict]:
    phase = state["phase"]
    if phase == "draw":
        return [{"type": "draw"}]
    if phase in ("decide", "oracle"):
        legal = dmd.DeadMansDrawGame.get_legal_actions(state, bot_id)
        return [{"type": kind} for kind in ("draw", "bank", "oracle_play", "oracle_bank") if kind in legal]
    if phase == "map":
        return [{"type": "map_pick", "card": card} for card in _rank_map(state, bot_id)[:MAX_CANDIDATES]]
    if phase == "hook":
        return [{"type": "hook_pick", "suit": suit} for suit in _rank_hook(state, bot_id)[:MAX_CANDIDATES]]
    if phase == "sword":
        return [{"type": "sword_pick", **target} for target in _rank_sword(state, bot_id)[:MAX_CANDIDATES]]
    if phase == "cannon":
        return [{"type": "cannon_pick", **target} for target in _rank_cannon(state, bot_id)[:MAX_CANDIDATES]]
    return []


def _estimate(state: Dict, bot_id: str, action: Dict, before: Dict[str, int], index: int) -> float:
    """Average turn outcome over sampled draw orders and discard shuffles."""
    digest = hashlib.sha256(f"{state['step']}:{bot_id}:{index}:{ROLLOUTS}".encode()).hexdigest()
    generator = random.Random(int(digest[:12], 16))
    total = 0.0
    for _ in range(ROLLOUTS):
        clone = _clone(state)
        clone["random_state"] = generator.getstate()
        if action["type"] == "draw":
            generator.shuffle(clone["deck"])
        dmd._apply(clone, bot_id, action)
        generator.shuffle(clone["deck"])
        guard = 0
        while (clone["active_player"] == bot_id
               and clone["phase"] not in ("draw", "final_review", "game_over") and guard < 40):
            move = _policy(clone, bot_id)
            if move is None:
                break
            dmd._apply(clone, bot_id, move)
            guard += 1
        total += _outcome(before, clone, bot_id)
    return total / ROLLOUTS


def choose_action(state: Dict, bot_id: str) -> Optional[Dict]:
    """Pick the action with the best estimated turn outcome."""
    legal = dmd.DeadMansDrawGame.get_legal_actions(state, bot_id)
    if not legal:
        return None
    step = state["step"]
    if legal == ["ack_bust"]:
        return {"type": "ack_bust", "step": step}
    if state["phase"] == "final_review":
        return {"type": "confirm_end", "step": step}
    candidates = _candidates(state, bot_id)
    if not candidates:
        return None
    if len(candidates) == 1:
        return {**candidates[0], "step": step}
    before = {player_id: dmd._score(player["bank"]) for player_id, player in state["players"].items()}
    best_action, best_value = candidates[0], None
    for index, action in enumerate(candidates):
        value = _estimate(state, bot_id, action, before, index)
        if best_value is None or value > best_value + 1e-9:
            best_action, best_value = action, value
    return {**best_action, "step": step}
