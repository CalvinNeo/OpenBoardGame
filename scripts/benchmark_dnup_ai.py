"""Seat-rotated dnup games: the current bot against the earlier one-ply bot.

The current bot samples opponent hands and plays each round out with a greedy
policy, so it is far too slow to compare with a single-process loop; the games
run in a process pool.  Example:

    python scripts/benchmark_dnup_ai.py --seeds 20 --players 2 3 4 5
"""
import argparse
import copy
import json
import os
import random
import statistics
import sys
import time
from collections import Counter
from multiprocessing import Pool
from pathlib import Path
from typing import Dict, List, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import game.dnup as dnup
from game.dnup import (
    DnupGame,
    _available_actions,
    _legal_adds,
    _legal_plays,
    _legal_takes,
)


def legacy_action(state: Dict, player_id: str) -> Optional[Dict]:
    """The first bot: apply every legal move once and score the result by hand."""
    legal = _available_actions(state, player_id)
    if not legal:
        return None
    for kind in ("next_round", "confirm_results", "play_again"):
        if kind in legal:
            return {"type": kind}
    candidates: List[Dict] = []
    for play in _legal_plays(state, player_id):
        for size in play["sizes"]:
            candidates.append({"type": "play", "cards": play["card_ids"][:size]})
    for add in _legal_adds(state, player_id):
        candidates.append({"type": "add", "card": add["card"],
                           "target_player": add["target_player"], "area": add["area"]})
    for take in _legal_takes(state, player_id):
        candidates.append({"type": "take", "target_player": take["target_player"], "area": take["area"]})
    if "rotate" in legal:
        candidates.append({"type": "rotate"})
    rng = random.Random("{}:{}:{}".format(state["base_seed"], state["turn_number"], player_id))
    best_action, best_score = None, None
    for candidate in candidates:
        trial = copy.deepcopy(state)
        _, error = DnupGame.apply_action(trial, player_id, candidate)
        if error:
            continue
        score = _legacy_score(trial, player_id)
        score += rng.random() * 0.5
        if best_score is None or score > best_score:
            best_score, best_action = score, candidate
    return best_action


def _legacy_score(state: Dict, player_id: str) -> float:
    player = state["players"][player_id]
    hand = player["hand"]
    if not hand:
        return 1000.0
    groups = Counter(card["value"] for card in hand)
    score = -12.0 * len(hand) + 4.0 * sum(size * size for size in groups.values()) + 3.0 * max(groups.values())
    for pid, other in state["players"].items():
        if pid != player_id:
            score += 1.0 * len(other["hand"])
    for entry in state["table"].values():
        if entry["owner"] == player_id:
            score -= 0.4 * (10 - entry["cards"][0]["value"]) * len(entry["cards"])
    if state["game_over"] and player_id in state["winner_ids"]:
        score += 5000.0
    elif state["phase"] in ("round_summary", "game_over"):
        awards = {entry["player_id"]: entry["tokens"] for entry in state["round_awards_log"]}
        score += 400.0 * awards.get(player_id, 0)
    return score


def play_game(seed: str, count: int, candidate: str) -> Dict:
    """One game with the current bot in the candidate seat and the legacy bot elsewhere."""
    players = [{"player_id": "p{}".format(seat), "name": "Bot {}".format(seat),
                "seat": seat, "is_bot": True} for seat in range(count)]
    state = DnupGame.init_game({"seed": seed}, players)
    dnup._BOT_TIME_BUDGET = 10.0  # many games run at once, so always use the full sample count
    timings: List[float] = []
    steps = 0
    while not state["game_over"] and steps < 8000:
        player_id = state["current_turn"]
        if player_id is None:
            for pid in state["turn_order"]:
                DnupGame.apply_action(state, pid, {"type": "next_round"})
            continue
        started = time.perf_counter()
        action = (DnupGame.bot_move(state, player_id) if player_id == candidate
                  else legacy_action(state, player_id))
        if player_id == candidate:
            timings.append((time.perf_counter() - started) * 1000)
        _, error = DnupGame.apply_action(state, player_id, action)
        if error:
            raise AssertionError((player_id, action, error))
        steps += 1
    if not state["game_over"]:
        # The old bot can go round in circles with other old bots; such a game is skipped.
        return {"candidate": candidate, "winner": None, "tokens": {}, "rounds": state["round_number"],
                "timings": timings}
    return {
        "candidate": candidate,
        "winner": state["winner_ids"][0],
        "tokens": {pid: player["tokens"] for pid, player in state["players"].items()},
        "rounds": state["round_number"],
        "timings": timings,
    }


def benchmark(count: int, seeds: int, seed: int, procs: int) -> Dict:
    jobs = [("{}-{}".format(seed, offset), count, "p{}".format(seat))
            for offset in range(seeds) for seat in range(count)]
    with Pool(procs) as pool:
        results = list(pool.starmap(play_game, jobs))
    timings = sorted(ms for result in results for ms in result["timings"])
    finished = [result for result in results if result["winner"] is not None]
    if not finished:
        raise AssertionError("no dnup game finished")
    own = [result["tokens"][result["candidate"]] for result in finished]
    others = [tokens for result in finished for pid, tokens in result["tokens"].items()
              if pid != result["candidate"]]
    return {
        "players": count,
        "games": len(finished),
        "unfinished_games": len(results) - len(finished),
        "win_share": round(sum(result["winner"] == result["candidate"] for result in finished) / len(finished), 3),
        "fair_share": round(1.0 / count, 3),
        "tokens_per_game": round(statistics.mean(own), 3),
        "legacy_tokens_per_seat": round(statistics.mean(others), 3),
        "rounds_per_game": round(statistics.mean(result["rounds"] for result in finished), 3),
        "decision_ms_mean": round(statistics.mean(timings), 1),
        "decision_ms_p95": round(timings[int(0.95 * (len(timings) - 1))], 1),
        "decision_ms_max": round(timings[-1], 1),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Seat-rotated dnup games against the first one-ply bot.")
    parser.add_argument("--seeds", type=int, default=10)
    parser.add_argument("--seed", type=int, default=20261119)
    parser.add_argument("--players", type=int, nargs="+", default=[2, 3, 4, 5], choices=[2, 3, 4, 5])
    parser.add_argument("--procs", type=int, default=0, help="worker processes; 0 uses all but one core")
    args = parser.parse_args()
    if args.seeds < 1:
        parser.error("--seeds must be positive")
    procs = args.procs or max(1, (os.cpu_count() or 2) - 1)
    for count in args.players:
        print(json.dumps(benchmark(count, args.seeds, args.seed, procs)), flush=True)


if __name__ == "__main__":
    main()
