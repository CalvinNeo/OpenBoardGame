"""Heuristic War Chest bot.

The bot only reads what a human at the table can see: its own hand, the public
board, face-up discards and coin counts. Bag order and opponents' hands are
never inspected. Hard mode adds a second ply built from public information
only: it assumes the opposing side could command any of its units next turn.
"""

import copy
import random
import time
from typing import Callable, Dict, List, Optional, Tuple

from game.war_chest import (
    LOCATION_HEXES, NO_NORMAL_ATTACK, _advance, _apply_maneuver, _attackable,
    _distance, _markers_on_board, attack_targets, can_control, legal_actions,
    move_hexes, simulate_action, tactic_options,
)


WIN = 100000.0
LEVELS = {
    "easy": {"noise": 42.0, "pool": 6, "threat": False, "seconds": 0.25},
    "normal": {"noise": 9.0, "pool": 2, "threat": False, "seconds": 0.6},
    "hard": {"noise": 0.0, "pool": 1, "threat": True, "seconds": 1.8},
}
DRAFT_PRIORITY = {
    "scout": 9.0, "light_cavalry": 8.5, "cavalry": 8.0, "swordsman": 8.0, "marshal": 7.5,
    "lancer": 7.0, "archer": 7.0, "crossbowman": 6.5, "warrior_priest": 6.5, "pikeman": 6.0,
    "knight": 6.0, "footman": 5.5, "ensign": 5.0, "berserker": 5.0, "royal_guard": 4.5,
    "mercenary": 3.5,
}


def _unit_value(state: Dict, unit: Dict) -> float:
    team = unit["team"]
    key = unit["hex"]
    value = 24.0 + 11.0 * len(unit["coins"])
    if state["control"].get(key) == team:
        value += 8.0
    elif key in LOCATION_HEXES:
        value += 22.0
    nearest = min((_distance(key, loc) for loc in LOCATION_HEXES
                   if loc in state["board"] and state["control"].get(loc) != team), default=99)
    if nearest < 99:
        value += max(0, 6 - nearest) * 5.0
    for enemy in state["units"].values():
        if not _attackable(enemy, unit):
            continue
        distance = _distance(key, enemy["hex"])
        if distance == 1 and enemy["type"] not in NO_NORMAL_ATTACK:
            value -= 16.0 if len(unit["coins"]) < 2 else 7.0
        elif distance == 2 and enemy["type"] in ("archer", "crossbowman"):
            if any(option["target"] == unit["id"] for option in tactic_options(state, enemy["owner"], enemy)):
                value -= 8.0 if len(unit["coins"]) < 2 else 3.0
    return value


def evaluate(state: Dict, team: int) -> float:
    if state["game_over"]:
        winner = state.get("winner_team")
        if winner is None:
            return 0.0
        return WIN if winner == team else -WIN
    score = 0.0
    for side in (0, 1):
        sign = 1.0 if side == team else -1.0
        score += sign * _markers_on_board(state, side) * 150.0
        for unit in state["units"].values():
            if unit["team"] == side:
                score += sign * _unit_value(state, unit)
        for pid in state["order"]:
            player = state["players"][pid]
            if player["team"] != side:
                continue
            coins = len(player["bag"]) + len(player["hand"]) + len(player["discard_up"]) + len(player["discard_down"])
            supply = sum(len(ids) for ids in player["supply"].values())
            score += sign * (5.0 * coins + 3.0 * supply)
        holder = state.get("initiative")
        if holder and state["players"][holder]["team"] == side:
            score += sign * 6.0
    return score


def _public_replies(state: Dict, enemy_team: int) -> List[Tuple[str, str, Dict]]:
    """Manoeuvres the opposing side could perform with the units on the board."""
    if state["game_over"]:
        return []
    replies: List[Tuple[str, str, Dict]] = []
    for uid, unit in sorted(state["units"].items()):
        if unit["team"] != enemy_team:
            continue
        pid = unit["owner"]
        if can_control(state, unit):
            replies.append((pid, uid, {"kind": "control"}))
        if unit["type"] not in NO_NORMAL_ATTACK:
            replies.extend((pid, uid, {"kind": "attack", "target": tid}) for tid in attack_targets(state, unit))
        replies.extend((pid, uid, {"kind": "move", "to": key}) for key in move_hexes(state, unit))
        replies.extend((pid, uid, {"kind": "tactic", "params": params})
                       for params in tactic_options(state, pid, unit) if params["kind"] != "mobilize")
    return replies


def _apply_reply(state: Dict, pid: str, uid: str, maneuver: Dict) -> Dict:
    child = copy.deepcopy(state)
    if uid not in child["units"]:
        return child
    try:
        _apply_maneuver(child, pid, uid, maneuver)
        _advance(child)
    except (KeyError, IndexError):
        return state
    return child


def _draft_pick(actions: List[Dict], level: Dict) -> Dict:
    noise = level["noise"] / 6.0
    return max(actions, key=lambda action: DRAFT_PRIORITY.get(action["unit"], 5.0) + random.uniform(-noise, noise))


def choose_action(state: Dict, bot_id: str, progress_callback: Optional[Callable] = None) -> Optional[Dict]:
    actions = legal_actions(state, bot_id)
    if not actions:
        return None
    if len(actions) == 1:
        return actions[0]
    level = LEVELS.get(state["config"].get("ai_difficulty", "normal"), LEVELS["normal"])
    team = state["players"][bot_id]["team"]

    def report(stage: str, progress: float, detail: str) -> None:
        if progress_callback:
            progress_callback(stage, progress, detail)

    if state["phase"] == "draft":
        report("draft", 0.5, "Choosing a unit card")
        return _draft_pick(actions, level)

    report("evaluate", 0.1, f"Scoring {len(actions)} actions")
    scored: List[Tuple[float, Dict, Dict]] = []
    for action in actions:
        child = simulate_action(state, bot_id, action)
        scored.append((evaluate(child, team), action, child))
    scored.sort(key=lambda row: row[0], reverse=True)

    if level["threat"]:
        deadline = time.monotonic() + level["seconds"]
        refined: List[Tuple[float, Dict]] = []
        candidates = scored[:8]
        for index, (value, action, child) in enumerate(candidates):
            if time.monotonic() >= deadline:
                refined.extend((row[0], row[1]) for row in candidates[index:])
                break
            report("search", 0.3 + 0.6 * index / max(1, len(candidates)), "Checking public threats")
            worst = value
            replies = _public_replies(child, 1 - team)[:36]
            for pid, uid, maneuver in replies:
                worst = min(worst, evaluate(_apply_reply(child, pid, uid, maneuver), team))
                if worst <= -WIN / 2:
                    break
            refined.append((0.45 * value + 0.55 * worst, action))
        refined.sort(key=lambda row: row[0], reverse=True)
        report("complete", 0.99, "Threat check complete")
        return refined[0][1] if refined else scored[0][1]

    report("complete", 0.99, "Evaluation complete")
    pool = scored[:max(1, level["pool"])]
    noise = level["noise"]
    return max(pool, key=lambda row: row[0] + random.uniform(-noise, noise))[1]
