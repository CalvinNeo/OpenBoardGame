"""Seat-balanced comparison of the Startups bot strategies.

Every game mixes seats running strategy A with seats running strategy B and
rotates the A seats, so start-player and turn-order advantages cancel out.

    python3 scripts/benchmark_startups_ai.py --a expert --b classic
"""

import argparse
import json
import statistics
import sys
import time
from pathlib import Path
from typing import Callable, Dict, List

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from game.startups import BOT_STRATEGIES, StartupsGame
from game.startups_ai import choose_action as choose_classic
from game.startups_ai_expert import choose_action as choose_expert

MODES: Dict[str, Callable[[Dict], Dict]] = {
    "classic": choose_classic,
    "expert": choose_expert,
}


def play_game(count: int, seed: int, seats_a: List[int], rounds: int, mode_a: str, mode_b: str) -> Dict:
    state = StartupsGame.init_game(
        {"rounds": rounds, "seed": seed},
        [{"player_id": f"p{i}", "name": f"Investor {i}", "seat": i, "is_bot": True} for i in range(count)],
    )
    seats_a = set(seats_a)
    time_a = time_b = 0.0
    moves_a = moves_b = 0
    steps = 0
    while not state["game_over"]:
        steps += 1
        if steps > 6000:
            raise RuntimeError(f"game did not finish (seed={seed}, count={count})")
        if state["phase"] == "round_review":
            pid = next(p for p in state["turn_order"] if p not in state["ready"])
        else:
            pid = state["current_turn"]
        seat = int(pid[1:])
        view = StartupsGame.get_public_view(state, pid)
        chooser = MODES[mode_a] if seat in seats_a else MODES[mode_b]
        started = time.perf_counter()
        action = chooser(view)
        elapsed = time.perf_counter() - started
        if seat in seats_a:
            time_a += elapsed
            moves_a += 1
        else:
            time_b += elapsed
            moves_b += 1
        if action is None:
            raise RuntimeError(f"no action for {pid} in phase {state['phase']}")
        action.pop("delay_ms", None)
        _, error = StartupsGame.apply_action(state, pid, action)
        if error:
            raise RuntimeError(f"illegal {action} by {pid}: {error}")
    rows = {row["player_id"]: row for row in state["score_history"][-1]["players"]}
    return {
        "seats_a": sorted(seats_a),
        "wealth": {pid: rows[pid]["wealth"] for pid in state["turn_order"]},
        "rank": {pid: rows[pid]["rank"] for pid in state["turn_order"]},
        "winner": state["winner_ids"][0],
        "steps": steps,
        "time_a": time_a,
        "time_b": time_b,
        "moves_a": moves_a,
        "moves_b": moves_b,
    }


def summarize(results: List[Dict], count: int, label: str, is_a: bool) -> Dict:
    ranks: List[int] = []
    wealth: List[int] = []
    wins = 0
    for result in results:
        for seat in range(count):
            pid = f"p{seat}"
            if (seat in result["seats_a"]) != is_a:
                continue
            ranks.append(result["rank"][pid])
            wealth.append(result["wealth"][pid])
            wins += result["winner"] == pid
    players = len(ranks)
    return {
        "label": label,
        "players": players,
        "win_rate": round(wins / players, 3) if players else None,
        "mean_rank": round(statistics.mean(ranks), 3) if ranks else None,
        "mean_wealth": round(statistics.mean(wealth), 2) if wealth else None,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--a", choices=sorted(MODES), default="expert")
    parser.add_argument("--b", choices=sorted(MODES), default="classic")
    parser.add_argument("--games", type=int, default=50, help="Games per player count")
    parser.add_argument("--seed", type=int, default=1000)
    parser.add_argument("--players", type=int, nargs="+", default=list(range(3, 8)))
    parser.add_argument("--rounds", type=int, choices=[1, 4], default=1)
    parser.add_argument("--a-seats", type=int, default=None, help="Seats running strategy A (default: half)")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    if args.a not in BOT_STRATEGIES or args.b not in BOT_STRATEGIES:
        parser.error("unknown strategy")

    report: Dict = {"a": args.a, "b": args.b}
    started = time.perf_counter()
    for count in args.players:
        seats = args.a_seats if args.a_seats is not None else max(1, count // 2)
        results = []
        for game in range(args.games):
            seats_a = [(game + offset) % count for offset in range(seats)]
            results.append(play_game(count, args.seed + count * 10000 + game, seats_a, args.rounds, args.a, args.b))
        report[str(count)] = {
            "a": summarize(results, count, args.a, True),
            "b": summarize(results, count, args.b, False),
            "mean_steps": round(statistics.mean(result["steps"] for result in results), 1),
            "ms_per_move_a": round(statistics.mean(
                result["time_a"] / max(1, result["moves_a"]) * 1000 for result in results), 2),
        }
    report["elapsed_s"] = round(time.perf_counter() - started, 1)
    print(json.dumps(report, indent=2) if args.json else json.dumps(report))


if __name__ == "__main__":
    main()
