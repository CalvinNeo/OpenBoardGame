"""Onitama AI: iterative-deepening alpha-beta over the rules engine.

Every candidate comes from game.onitama.legal_actions, so the bot can never
play an illegal move. Difficulty is read from state["config"]["ai_difficulty"].
The jitter seed is derived from the position, so a given position always yields
the same choice (tests stay deterministic).
"""
import random
import time
import zlib
from typing import Callable, Dict, List, Optional, Tuple

from game.onitama import (
    TEMPLE,
    _moves_for,
    cell_key,
    legal_actions,
    other_color,
    parse_key,
    position_key,
    simulate_action,
    win_reason,
)

LEVELS = {
    "easy": {"depth": 1, "budget": 0.12, "nodes": 250, "jitter": 35.0},
    "normal": {"depth": 3, "budget": 0.8, "nodes": 6000, "jitter": 5.0},
    "hard": {"depth": 5, "budget": 2.2, "nodes": 40000, "jitter": 0.0},
}
WIN = 100000.0


def _notify(callback: Optional[Callable], stage: str, progress: float, detail: str) -> None:
    if callable(callback):
        callback(stage, max(0.0, min(0.99, float(progress))), detail)


def _manhattan(a: Tuple[int, int], b: Tuple[int, int]) -> int:
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def _terminal(state: Dict, me: str, ply: int) -> float:
    winners = state.get("winner") or []
    if not winners:
        return 0.0
    return (WIN - ply) if me in winners else -(WIN - ply)


def _reach(state: Dict, pid: str) -> float:
    """Value of the enemy pieces pid could capture with its current hand."""
    board = state["board"]
    seen: Dict[str, float] = {}
    for action in _moves_for(state, pid):
        if action["type"] != "move":
            continue
        key = cell_key(*action["to"])
        target = board.get(key)
        if target and target["owner"] != pid:
            seen[key] = 90.0 if target["kind"] == "master" else 40.0
    return sum(seen.values())


def _leaf(state: Dict, me: str) -> float:
    """Static evaluation from me's point of view, plus one-move win detection."""
    mover = state["current_turn"]
    for action in _moves_for(state, mover):
        if win_reason(state, mover, action):
            return (WIN * 0.5) if mover == me else -(WIN * 0.5)
    opp = next(pid for pid in state["order"] if pid != me)
    board = state["board"]
    my_color = state["players"][me]["color"]
    enemy_temple = TEMPLE[other_color(my_color)]
    my_temple = TEMPLE[my_color]
    score = 0.0
    my_master = opp_master = None
    my_students = opp_students = 0
    for key, piece in board.items():
        square = parse_key(key)
        if piece["owner"] == me:
            if piece["kind"] == "master":
                my_master = square
            else:
                my_students += 1
                score -= _manhattan(square, enemy_temple) * 3
        else:
            if piece["kind"] == "master":
                opp_master = square
            else:
                opp_students += 1
                score += _manhattan(square, my_temple) * 3
    score += (my_students - opp_students) * 120
    if my_master:
        score += (6 - _manhattan(my_master, enemy_temple)) * 26
    if opp_master:
        score -= (6 - _manhattan(opp_master, my_temple)) * 26
    score += _reach(state, me) - _reach(state, opp)
    return score


def _order(state: Dict, mover: str, actions: List[Dict]) -> List[Dict]:
    """Cheap move ordering: wins, then captures, then master advances."""
    board = state["board"]
    goal = TEMPLE[other_color(state["players"][mover]["color"])]

    def priority(action: Dict) -> int:
        if action["type"] != "move":
            return -1
        if win_reason(state, mover, action):
            return 100
        target = board.get(cell_key(*action["to"]))
        if target:
            return 60 if target["kind"] == "master" else 30
        piece = board[cell_key(*action["from"])]
        if piece["kind"] == "master":
            gain = _manhattan(tuple(action["from"]), goal) - _manhattan(tuple(action["to"]), goal)
            return 10 + gain
        return 0

    return sorted(actions, key=priority, reverse=True)


class _Budget:
    def __init__(self, deadline: float, node_limit: int) -> None:
        self.deadline = deadline
        self.node_limit = node_limit
        self.nodes = 0
        self.aborted = False

    def exhausted(self) -> bool:
        if self.nodes >= self.node_limit:
            self.aborted = True
        elif self.nodes % 32 == 0 and time.monotonic() >= self.deadline:
            self.aborted = True
        return self.aborted


def _value(state: Dict, depth: int, alpha: float, beta: float, me: str, budget: _Budget, ply: int) -> float:
    budget.nodes += 1
    if state["game_over"]:
        return _terminal(state, me, ply)
    if depth <= 0:
        return _leaf(state, me)
    if budget.exhausted():
        return _leaf(state, me)
    mover = state["current_turn"]
    maximizing = mover == me
    best = float("-inf") if maximizing else float("inf")
    for action in _order(state, mover, _moves_for(state, mover)):
        if win_reason(state, mover, action):
            return (WIN - ply) if maximizing else -(WIN - ply)
        value = _value(simulate_action(state, action), depth - 1, alpha, beta, me, budget, ply + 1)
        if budget.aborted:
            return value
        if maximizing:
            best = max(best, value)
            alpha = max(alpha, best)
        else:
            best = min(best, value)
            beta = min(beta, best)
        if alpha >= beta:
            break
    return best


def choose_move(state: Dict, bot_id: str, progress_callback: Optional[Callable] = None) -> Optional[Dict]:
    """Pick a legal action for bot_id, or None when it has nothing to do."""
    actions = legal_actions(state, bot_id)
    if not actions:
        return None
    for action in actions:
        if win_reason(state, bot_id, action):
            _notify(progress_callback, "ready", 0.99, "Immediate win")
            return dict(action)
    if len(actions) == 1:
        _notify(progress_callback, "ready", 0.99, "Only legal move")
        return dict(actions[0])

    config = state.get("config") or {}
    level = LEVELS.get(config.get("ai_difficulty", "normal"), LEVELS["normal"])
    max_depth = level["depth"]
    seed = zlib.crc32(position_key(state).encode("utf-8"))
    rng = random.Random(seed)
    rng.shuffle(actions)
    ordered = _order(state, bot_id, actions)
    budget = _Budget(time.monotonic() + level["budget"], level["nodes"])

    best_action = ordered[0]
    best_scores: Optional[List[Tuple[float, Dict]]] = None
    for depth in range(1, max_depth + 1):
        scores: List[Tuple[float, Dict]] = []
        alpha = float("-inf")
        for action in ordered:
            value = _value(simulate_action(state, action), depth - 1, alpha, float("inf"), bot_id, budget, 1)
            if budget.aborted:
                break
            scores.append((value, action))
            alpha = max(alpha, value)
        if budget.aborted or not scores:
            break
        scores.sort(key=lambda item: item[0], reverse=True)
        ordered = [action for _, action in scores]
        best_action = ordered[0]
        best_scores = scores
        _notify(progress_callback, "searching", depth / max_depth, f"Depth {depth}")
        if scores[0][0] >= WIN * 0.5 or budget.exhausted():
            break

    if best_scores and level["jitter"]:
        jitter = level["jitter"]
        noisy = [(value + rng.uniform(-jitter, jitter), action) for value, action in best_scores]
        noisy.sort(key=lambda item: item[0], reverse=True)
        best_action = noisy[0][1]
    _notify(progress_callback, "ready", 0.99, f"Selected {best_action.get('card', 'move')}")
    return dict(best_action)
