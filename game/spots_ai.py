"""Bot policy for Spots (斑点狗).

The bot reads the public game state only. It scores every legal decision with
small heuristics: place dice where they complete dogs soonest, bury what cannot
be placed, spend a treat when a roll is likely to bust, and stop repeat-roll
tricks once the yard is close to 7.
"""
from __future__ import annotations

import itertools
from typing import Any, Dict, List, Optional, Sequence, Tuple

from game.spots import BUST_LIMIT, WIN_DOGS, DOGS, TRICKS

State = Dict[str, Any]


def _player(state: State, pid: str) -> Dict[str, Any]:
    return state["players"][pid]


def _unscored(player: Dict[str, Any]) -> List[Dict[str, Any]]:
    return [dog for dog in player["dogs"] if not dog["scored"]]


def _empty_spots(player: Dict[str, Any]) -> List[Tuple[int, int, int, int]]:
    """(dog uid, spot index, value, remaining unfilled spots on that dog)."""
    out = []
    for dog in _unscored(player):
        remaining = sum(1 for spot in dog["spots"] if not spot["filled"])
        for index, spot in enumerate(dog["spots"]):
            if not spot["filled"]:
                out.append((dog["uid"], index, spot["value"], remaining))
    return out


def _filled_spots(player: Dict[str, Any]) -> List[Tuple[int, int, int, int]]:
    """(dog uid, spot index, value, filled spots on that dog)."""
    out = []
    for dog in _unscored(player):
        filled = sum(1 for spot in dog["spots"] if spot["filled"])
        for index, spot in enumerate(dog["spots"]):
            if spot["filled"]:
                out.append((dog["uid"], index, spot["value"], filled))
    return out


def _needed_values(player: Dict[str, Any]) -> set:
    return {value for _, _, value, _ in _empty_spots(player)}


def _yard_total(player: Dict[str, Any]) -> int:
    return sum(player["yard"])


def _paws(state: State, pid: str) -> int:
    return sum(DOGS[dog["card"]]["paws"] for dog in _unscored(_player(state, pid)))


def _placeable_fraction(player: Dict[str, Any]) -> float:
    needed = _needed_values(player)
    return len(needed) / 6.0


def _expected_bury(player: Dict[str, Any], count: int) -> float:
    return count * (1.0 - _placeable_fraction(player)) * 3.5


def _best_spot_for(player: Dict[str, Any], value: int) -> Optional[Tuple[int, int]]:
    matches = [item for item in _empty_spots(player) if item[2] == value]
    if not matches:
        return None
    matches.sort(key=lambda item: (item[3], item[0], item[1]))
    return matches[0][0], matches[0][1]


def _assign_action(state: State, pid: str, prompt: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    player = _player(state, pid)
    dice = list(prompt.get("dice") or [])
    if not dice:
        return None
    allow_discard = bool(prompt.get("allow_discard"))
    discard_below = prompt.get("discard_below") or 0
    yard_total = _yard_total(player)

    placeable = [die for die in dice if _best_spot_for(player, die["value"]) is not None]
    if placeable:
        placeable.sort(key=lambda die: (_best_spot_for(player, die["value"])[0], die["value"]))
        die = placeable[0]
        dog_uid, spot = _best_spot_for(player, die["value"])
        return {"type": "assign_die", "die_id": die["id"], "target": "spot", "dog": dog_uid, "spot": spot}

    rest = [die for die in dice if die["value"] not in _needed_values(player)]
    if allow_discard:
        discardable = [die for die in rest if die["value"] < discard_below]
        if discardable:
            die = max(discardable, key=lambda item: item["value"])
            return {"type": "assign_die", "die_id": die["id"], "target": "discard"}

    if prompt.get("reroll_allowed") and player["treats"] > 0:
        busting = [die for die in rest if yard_total + die["value"] > BUST_LIMIT]
        if busting or len(rest) >= 2:
            ids = [die["id"] for die in rest] if prompt.get("partial_reroll") else None
            action: Dict[str, Any] = {"type": "reroll"}
            if ids:
                action["dice_ids"] = ids
            return action

    # Bury the cheapest die first so a bust, if it happens, costs as little as possible.
    die = min(dice, key=lambda item: (item["value"] in _needed_values(player), item["value"]))
    return {"type": "assign_die", "die_id": die["id"], "target": "yard"}


def _choose_number_action(state: State, pid: str, prompt: Dict[str, Any]) -> Dict[str, Any]:
    player = _player(state, pid)
    needed = _needed_values(player)
    dice = prompt.get("dice") or []
    best_value = None
    best_score = None
    for value in prompt.get("options") or []:
        same = [die for die in dice if die["value"] == value]
        useful = len(same) if value in needed else 0
        risk = 0 if value in needed else value * len(same)
        score = useful * 4 - risk
        if best_score is None or score > best_score:
            best_score, best_value = score, value
    return {"type": "choose_number", "value": best_value if best_value is not None else (prompt["options"][0])}


def _keep_dice_action(state: State, pid: str, prompt: Dict[str, Any]) -> Dict[str, Any]:
    player = _player(state, pid)
    needed = _needed_values(player)
    dice = list(prompt.get("dice") or [])
    keep_n = prompt.get("keep")
    target = prompt.get("sum_target")
    yard_total = _yard_total(player)

    def score(subset: Sequence[Dict[str, Any]]) -> Tuple[int, int, int]:
        useful = sum(1 for die in subset if die["value"] in needed)
        bury = sum(die["value"] for die in subset if die["value"] not in needed)
        busts = 1 if yard_total + bury > BUST_LIMIT else 0
        return (useful, -busts, -bury)

    best: Optional[List[Dict[str, Any]]] = None
    if target is not None:
        for size in range(1, len(dice) + 1):
            for combo in itertools.combinations(dice, size):
                if sum(die["value"] for die in combo) == target:
                    if best is None or score(combo) > score(best):
                        best = list(combo)
    else:
        count = min(int(keep_n or 0), len(dice))
        for combo in itertools.combinations(dice, count):
            if best is None or score(combo) > score(best):
                best = list(combo)
    if best is None:
        best = dice[: max(1, int(keep_n or 1))]
    return {"type": "keep_dice", "dice_ids": [die["id"] for die in best]}


def _roll_or_stop_action(state: State, pid: str, prompt: Dict[str, Any]) -> Dict[str, Any]:
    player = _player(state, pid)
    if not prompt.get("stop_allowed", True):
        return {"type": "roll"}
    yard_total = _yard_total(player)
    count = max(1, int(prompt.get("next_count") or 1))
    expected = _expected_bury(player, count)
    margin = BUST_LIMIT - yard_total
    if margin <= 0:
        return {"type": "stop"}
    if yard_total + expected >= BUST_LIMIT - 0.5 and margin <= 4:
        return {"type": "stop"}
    if not _empty_spots(player):
        return {"type": "stop"}
    if prompt.get("op") in ("chase", "bolt") and margin <= 2:
        return {"type": "stop"}
    return {"type": "roll"}


def _dig_action(state: State, pid: str, prompt: Dict[str, Any]) -> Dict[str, Any]:
    targets = list(prompt.get("targets") or [])
    if prompt.get("remaining", 0) <= 0 or not targets:
        return {"type": "dig_done"}
    # 1. Bust an opponent by raising one of their buried dice.
    for target in targets:
        if target["player_id"] == pid or target["value"] >= 6:
            continue
        owner = _player(state, target["player_id"])
        if _yard_total(owner) + 1 > BUST_LIMIT:
            return {"type": "dig_adjust", "player_id": target["player_id"],
                    "index": target["index"], "delta": 1}
    # 2. Lower our own highest buried die.
    own = [target for target in targets if target["player_id"] == pid]
    if own:
        own.sort(key=lambda item: (-item["value"], item["index"]))
        return {"type": "dig_adjust", "player_id": pid, "index": own[0]["index"], "delta": -1}
    targets.sort(key=lambda item: (item["player_id"] == pid, -item["value"]))
    return {"type": "dig_adjust", "player_id": targets[0]["player_id"],
            "index": targets[0]["index"], "delta": -1}


def _trot_action(state: State, pid: str) -> Dict[str, Any]:
    player = _player(state, pid)
    filled = _filled_spots(player)
    empty = _empty_spots(player)
    best: Optional[Tuple[Tuple[int, int], Tuple[int, int]]] = None
    for src in filled:
        src_dog, src_index, _, src_filled = src
        for dst in empty:
            dst_dog, dst_index, _, dst_remaining = dst
            if src_dog == dst_dog and src_index == dst_index:
                continue
            if dst_remaining != 1:
                continue
            if src_filled <= 1:
                continue
            if src_dog == dst_dog and src_filled <= 2:
                continue
            candidate = ((src_dog, src_index), (dst_dog, dst_index))
            if best is None:
                best = candidate
    if best is None:
        return {"type": "trot_skip"}
    return {
        "type": "trot_move",
        "from_dog": best[0][0], "from_spot": best[0][1],
        "to_dog": best[1][0], "to_spot": best[1][1],
    }


def _dogpile_pick_action(state: State, pid: str, prompt: Dict[str, Any]) -> Dict[str, Any]:
    options = list(prompt.get("options") or [])
    dog_options = [item for item in options if item["location"] == "dog"]
    yard_options = [item for item in options if item["location"] == "yard"]
    if dog_options:
        dog_options.sort(key=lambda item: item["value"])
        chosen = dog_options[0]
        return {"type": "dogpile_pick", "location": "dog", "dog": chosen["dog"], "spot": chosen["spot"]}
    yard_options.sort(key=lambda item: -item["value"])
    return {"type": "dogpile_pick", "location": "yard", "index": yard_options[0]["index"]}


def _trick_score(state: State, pid: str, tile: Dict[str, Any]) -> float:
    player = _player(state, pid)
    yard_total = _yard_total(player)
    treats = player["treats"]
    paws = _paws(state, pid)
    unfilled_dogs = sum(1 for dog in _unscored(player)
                        if any(not spot["filled"] for spot in dog["spots"]))
    face_down = sum(1 for item in state["tricks"] if not item["face_up"])
    scores = {
        "howl": 3.4 if len(player["dogs"]) < 6 else 1.0,
        "roll_over": 2.0 + 0.7 * len(player["yard"]),
        "walk": 3.2,
        "dig": 2.0 + 0.6 * paws,
        "retrieve": 3.6,
        "track": 3.2,
        "trot": 2.6,
        "guard": 3.3,
        "scavenge": 3.3,
        "search": 3.0,
        "hunt": 2.6 + 0.4 * paws,
        "fetch": 3.6,
        "run": 3.6,
        "bolt": 2.2 + 0.5 * paws,
        "dogpile": 2.4,
        "chase": 2.8,
        "sprint": 2.4 + 0.4 * unfilled_dogs,
        "beg": 1.6 + 0.6 * paws + (1.2 if treats == 0 else 0),
        "stay": 1.0 + 0.8 * face_down,
        "gobble": 1.8 + (1.2 if treats == 0 else 0),
        "play_dead": 2.0,
        "chew": 1.2 + 0.8 * treats,
    }
    score = scores.get(tile["id"], 2.5)
    if yard_total >= 6 and tile["id"] not in ("roll_over", "stay", "beg", "chew", "gobble"):
        score -= 1.5
    score += 0.8 * tile.get("treats", 0)
    return score


def _choose_action(state: State, pid: str) -> Dict[str, Any]:
    player = _player(state, pid)
    completed = sum(1 for dog in _unscored(player)
                    if all(spot["filled"] for spot in dog["spots"]))
    tiles = [tile for tile in state["tricks"] if tile["face_up"]]
    tiles.sort(key=lambda tile: -_trick_score(state, pid, tile))
    best = tiles[0] if tiles else None
    if completed:
        if player["scored"] + completed >= WIN_DOGS:
            return {"type": "score_dogs"}
        risk = _expected_bury(player, 2) + _yard_total(player)
        if completed >= 2 or risk >= BUST_LIMIT - 1 or _yard_total(player) >= 5:
            return {"type": "score_dogs"}
        if best is None or _trick_score(state, pid, best) < 3.0:
            return {"type": "score_dogs"}
    if best is None:
        return {"type": "score_dogs"}
    return {"type": "choose_trick", "trick": best["id"]}


def choose_move(state: State, bot_id: str) -> Optional[Dict[str, Any]]:
    """Return the bot's next action, or None when it has nothing to do."""
    if bot_id not in state.get("players", {}):
        return None
    if state.get("game_over"):
        return None
    if state.get("current_turn") != bot_id:
        return None
    if state.get("phase") == "choose_action":
        return _choose_action(state, bot_id)
    prompt = state.get("prompt") or {}
    kind = prompt.get("kind")
    player = _player(state, bot_id)
    if kind == "assign":
        return _assign_action(state, bot_id, prompt)
    if kind == "choose_number":
        return _choose_number_action(state, bot_id, prompt)
    if kind == "keep_dice":
        return _keep_dice_action(state, bot_id, prompt)
    if kind == "roll_or_stop":
        return _roll_or_stop_action(state, bot_id, prompt)
    if kind == "name_number":
        needed = _needed_values(player)
        return {"type": "name_number", "value": max(needed) if needed else 1}
    if kind == "dig":
        return _dig_action(state, bot_id, prompt)
    if kind == "retrieve":
        needed = _needed_values(player)
        options = list(prompt.get("options") or [1])
        wanted = [value for value in options if value in needed]
        return {"type": "retrieve_choose", "value": max(wanted) if wanted else min(options)}
    if kind == "trot":
        return _trot_action(state, bot_id)
    if kind == "bolt_setup":
        paws = _paws(state, bot_id)
        count = 3 + paws if _yard_total(player) < 5 else 3
        count = max(prompt["min"], min(prompt["max"], count))
        return {"type": "bolt_setup", "count": count}
    if kind == "dogpile_pick":
        return _dogpile_pick_action(state, bot_id, prompt)
    return None
