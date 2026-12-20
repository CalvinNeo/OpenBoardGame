"""A practice policy for Mythical Dice which sees only the player's public view."""

from typing import Dict, List, Optional

from game.mythical_dice import resolve_trick


# Rough chance that a die wins a trick it is rolled into against a typical table.
_BASE_WIN = {"minotaur": 0.78, "griffin": 0.72, "mermaid": 0.70,
             "red": 0.40, "yellow": 0.18, "purple": 0.04, "grey": 0.12}


def _mean_strength(die: Dict) -> float:
    values = []
    for face in die["faces"]:
        if type(face) is int:
            values.append(face)
        elif face in ("minotaur", "griffin", "mermaid"):
            values.append(12)
        else:
            values.append(0)
    return sum(values) / len(values)


def _win_probability(trick: List[Dict], die: Dict, player_id: str) -> float:
    """Share of this die's six faces that would currently take the trick."""
    if not trick:
        return _BASE_WIN.get(die["kind"], 0.1)
    wins = 0
    for face in die["faces"]:
        trial = trick + [{"player_id": player_id, "die": die, "face": face}]
        if resolve_trick(trial)["winner_id"] == player_id:
            wins += 1
    return wins / len(die["faces"])


def estimate_bid(hand: List[Dict], player_count: int) -> float:
    opponents = max(1, player_count - 1)
    scale = 1.0 + 0.08 * (opponents - 2)
    return sum(_BASE_WIN.get(die["kind"], 0.1) for die in hand) / scale


def choose_action(view: Dict) -> Optional[Dict]:
    actions = view["legal_actions"]
    if not actions:
        return None
    context = {key: view[key] for key in ("game_token", "round_number", "trick_number")}
    for kind in ("next_trick", "next_round", "confirm_results"):
        if kind in actions:
            return {**context, "type": kind}
    if "bid" in actions:
        estimate = estimate_bid(view["hand"], len(view["players"]))
        bid = min(view["dice_per_player"], max(0, int(estimate + 0.4)))
        return {**context, "type": "bid", "bid": bid}
    own = next(player for player in view["players"] if player["player_id"] == view["you"])
    need = own["bid"] - own["won"]
    remaining = len(view["hand"])
    legal = set(view["legal_die_ids"])
    options = []
    for die in view["hand"]:
        if die["id"] not in legal:
            continue
        win = _win_probability(view["trick"], die, view["you"])
        strength = _mean_strength(die)
        if need > 0:
            utility = win * 10 + strength * 0.1
            if need >= remaining:
                utility += win * 5
        else:
            utility = (1 - win) * 10 - strength * 0.1
        options.append((utility, die["id"]))
    if not options:
        return None
    return {**context, "type": "roll", "die_id": max(options)[1]}
