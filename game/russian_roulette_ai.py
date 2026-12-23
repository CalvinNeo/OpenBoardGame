"""Purpose-built bot policy for World Championship Russian Roulette.

The bot only uses information a human in that seat could see: its own gun deck,
its own pocket card, public bids, public deaths and public challenge results.
Decisions are deterministic for a given state so games replay identically.
"""

import hashlib
import random
from typing import Dict, Optional

from game.russian_roulette import (
    ACTION_CARDS,
    BANG,
    BLANK,
    MAX_BID,
    WIN_POINTS,
    _alive_ids,
    _characters_left,
    _survival_odds,
    playable_action_cards,
)


def _rng(state: Dict, bot_id: str, salt: str) -> random.Random:
    digest = hashlib.sha256(
        f"{state['round']}:{state['step']}:{state['phase']}:{bot_id}:{salt}".encode("utf-8")
    ).hexdigest()
    return random.Random(digest)


def _leader_score(state: Dict, bot_id: str) -> int:
    scores = [state["players"][pid]["score"] for pid in _alive_ids(state) if pid != bot_id]
    return max(scores) if scores else 0


def _best_target(state: Dict, bot_id: str) -> Optional[str]:
    """The living opponent who is furthest ahead (ties broken by seat order)."""
    others = [pid for pid in _alive_ids(state) if pid != bot_id]
    if not others:
        return None
    return max(others, key=lambda pid: (state["players"][pid]["score"], -others.index(pid)))


def _choose_pocket(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    deck = player["deck"]
    if BANG not in deck:
        return {"type": "pocket", "card": BLANK}
    gap = _leader_score(state, bot_id) - player["score"]
    cheat_chance = 0.10
    if gap >= 4:
        cheat_chance += 0.15
    if _characters_left(player) <= 2:
        cheat_chance += 0.10
    if player["score"] >= WIN_POINTS - 3:
        cheat_chance += 0.10
    cheat_chance = min(0.40, cheat_chance)
    card = BANG if _rng(state, bot_id, "pocket").random() < cheat_chance else BLANK
    return {"type": "pocket", "card": card}


def _choose_bid(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    members_left = _characters_left(player) - 1  # captain excluded
    death_cost = 1.7 * (members_left + 1) if members_left > 0 else 1000.0
    behind = max(0, _leader_score(state, bot_id) - player["score"])
    points_weight = 1.0 + 0.06 * behind
    chamber_bangs = (player["chamber"] or []).count(BANG)
    rng = _rng(state, bot_id, "bid")
    best_bid = 0
    best_value = float("-inf")
    for bid in range(0, MAX_BID + 1):
        survival = _survival_odds(player, bid)
        value = points_weight * survival * (bid + 1) - (1.0 - survival) * death_cost
        if chamber_bangs == 0:
            # A chamber with no bullet is suspicious: overbidding invites a challenge.
            value -= 0.5 * max(0, bid - 3)
        if player["score"] + bid + 1 >= WIN_POINTS and survival > 0.5:
            value += 1.5 * survival
        value += rng.uniform(-0.05, 0.05)
        if value > best_value:
            best_value = value
            best_bid = bid
    return {"type": "bid", "amount": best_bid}


def _suspicion(state: Dict, bot_id: str, target_id: str) -> float:
    """Estimated probability that ``target_id`` pocketed a BANG! card."""
    target = state["players"][target_id]
    score = 0.14
    score += 0.10 * target["stats"].get("caught", 0)
    survived_high = 0
    for row in state.get("history", []):
        for entry in row["rows"]:
            if entry["player_id"] != target_id:
                continue
            if entry.get("survived") and (entry.get("bid") or 0) >= 3:
                survived_high += 1
    score += 0.09 * survived_high
    if (target.get("bid") or 0) >= 4:
        score += 0.10
    if target.get("extra_bangs", 0) > 0 and (target.get("bid") or 0) >= 3:
        score += 0.06
    if _characters_left(target) <= 2:
        score += 0.04
    return min(0.75, score)


def _choose_challenge(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    members_left = _characters_left(player) - 1
    if members_left <= 0:
        return {"type": "pass"}
    fail_cost = 1.4 + 0.6 * max(0, 2 - members_left)
    gain = 2.2
    rng = _rng(state, bot_id, "challenge")
    best_target: Optional[str] = None
    best_value = 0.35
    for target_id in _alive_ids(state):
        if target_id == bot_id:
            continue
        chance = _suspicion(state, bot_id, target_id)
        target_gain = gain + 0.08 * state["players"][target_id]["score"]
        value = chance * target_gain - (1.0 - chance) * fail_cost + rng.uniform(-0.03, 0.03)
        if value > best_value:
            best_value = value
            best_target = target_id
    if best_target is None:
        return {"type": "pass"}
    return {"type": "challenge", "target": best_target}


def _choose_aim(state: Dict, bot_id: str) -> Dict:
    target = _best_target(state, bot_id)
    return {"type": "choose_aim", "target": target or bot_id}


def _card_action(state: Dict, bot_id: str, card_id: str) -> Optional[Dict]:
    """Return the play action when the card is worth using now, else ``None``."""
    card = ACTION_CARDS[card_id]
    effect = card["effect"]
    kind = effect["kind"]
    player = state["players"][bot_id]
    action: Dict = {"type": "play_action", "action_card": card_id}
    if kind == "air_gun":
        risk = 1.0 - _survival_odds(player, 1)
        captain_only = _characters_left(player) == 1
        if risk < 0.12 and not captain_only:
            return None
        return action
    if kind == "aim_self":
        target = _best_target(state, bot_id)
        if target is None or _characters_left(player) == 1:
            return None
        action["target"] = target
        return action
    if kind == "aim_all":
        if _best_target(state, bot_id) is None:
            return None
        return action
    if kind == "peek_deck":
        if card.get("target") == "self":
            action["target"] = bot_id
        else:
            target = _best_target(state, bot_id)
            if target is None:
                return None
            action["target"] = target
        return action
    if kind == "raise_bid":
        target = _best_target(state, bot_id)
        if target is None or state["players"][target]["bid"] is None:
            return None
        if state["players"][target]["bid"] >= MAX_BID:
            return None
        action["target"] = target
        return action
    return None


def _choose_action_card(state: Dict, bot_id: str) -> Optional[Dict]:
    playable = playable_action_cards(state, bot_id)
    for card_id in playable:
        action = _card_action(state, bot_id, card_id)
        if action is not None:
            return action
    return None


def choose_action(state: Dict, bot_id: str) -> Optional[Dict]:
    """Return the bot's next action, or ``None`` when it has nothing to do."""
    from game.russian_roulette import RussianRouletteGame

    if bot_id not in state["players"] or state.get("game_over"):
        return None
    legal = RussianRouletteGame.get_legal_actions(state, bot_id)
    if not legal:
        return None
    if "choose_aim" in legal:
        return _choose_aim(state, bot_id)
    if "play_action" in legal:
        card_action = _choose_action_card(state, bot_id)
        if card_action is not None:
            return card_action
    if "pocket" in legal:
        return _choose_pocket(state, bot_id)
    if "bid" in legal:
        return _choose_bid(state, bot_id)
    if "challenge" in legal:
        return _choose_challenge(state, bot_id)
    for kind in ("ready", "continue", "pull", "next_round", "confirm_end"):
        if kind in legal:
            return {"type": kind}
    return None
