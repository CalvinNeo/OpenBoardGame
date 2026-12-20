"""AI benchmark for Bluff in Zoo.

Run from the repository root:

    python3 scripts/benchmark_bluff_in_zoo_ai.py --games 60

Two tables are printed:

1. Self-play of the dedicated bot (every seat uses ``bot_move``): how often a
   call breaks the bluff, how large the pile gets at a reveal, and how many
   rounds a game lasts.
2. One dedicated bot against random-legal bots, counted in wins.

The bot only reads the same public view a human player receives.
"""
import argparse
import os
import random
import sys
from typing import Dict, List, Tuple

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from game.bluff_in_zoo import ANIMAL_IDS, BluffInZooGame  # noqa: E402


def _random_claim(limits: Dict, rng: random.Random) -> Tuple[int, str]:
    quantity = rng.randint(int(limits["min"]), int(limits["max"]))
    animals = list(ANIMAL_IDS)
    if not limits["first"] and quantity == int(limits["previous_quantity"]):
        animals = list(limits["same_quantity_animals"])
    return quantity, rng.choice(animals)


def random_action(view: Dict, rng: random.Random) -> Dict:
    """A legal but uninformed policy used as the opponent baseline."""
    legal = view["legal_actions"]
    base = {"revision": view["revision"]}
    for kind in ("continue", "confirm"):
        if kind in legal:
            return {**base, "type": kind}
    if "play_drawn" in legal:
        quantity, animal = _random_claim(view["claim_limits"]["play"], rng)
        return {**base, "type": "play_drawn", "quantity": quantity, "animal": animal}
    options: List[str] = []
    if "catch" in legal:
        options.append("catch")
    if "draw" in legal:
        options.append("draw")
    if "play" in legal and view["hand"] and view["claim_limits"]["play"]["can_raise"]:
        options.append("play")
    if "bluff" in legal and view["claim_limits"]["bluff"]["can_raise"]:
        options.append("bluff")
    kind = rng.choice(options)
    if kind in ("catch", "draw"):
        return {**base, "type": kind}
    limits = view["claim_limits"]["play" if kind == "play" else "bluff"]
    quantity, animal = _random_claim(limits, rng)
    action = {**base, "type": kind, "quantity": quantity, "animal": animal}
    if kind == "play":
        action["card"] = rng.choice(view["hand"])["id"]
    return action


def play_game(mode: str, penalty_limit: int, seed: int, seats: List[str]) -> Dict:
    players = [
        {"player_id": "p%d" % index, "name": "P%d" % index, "seat": index, "is_bot": True}
        for index in range(len(seats))
    ]
    state = BluffInZooGame.init_game(
        {"mode": mode, "penalty_limit": penalty_limit, "seed": seed}, players
    )
    rng = random.Random(seed * 7919 + 13)
    for _ in range(40000):
        if state["game_over"]:
            break
        if state["phase"] == "playing":
            pid = state["active_player"]
        else:
            pid = next(player for player in state["turn_order"] if player not in state["ready"])
        view = BluffInZooGame.get_public_view(state, pid)
        if not view["legal_actions"]:
            raise RuntimeError("no legal action for %s in phase %s" % (pid, state["phase"]))
        if seats[int(pid[1:])] == "bot":
            action = BluffInZooGame.bot_move(state, pid)
        else:
            action = random_action(view, rng)
        _, error = BluffInZooGame.apply_action(state, pid, action)
        if error:
            raise RuntimeError("illegal action %r for %s: %s" % (action, pid, error))
    else:
        raise RuntimeError("game did not finish for seed %d" % seed)
    return state


def mean(values: List[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--games", type=int, default=60, help="games per configuration")
    parser.add_argument("--penalty-limit", type=int, default=30)
    args = parser.parse_args()

    print("Bluff in Zoo AI benchmark: %d games per row, penalty limit %d" % (args.games, args.penalty_limit))
    print("\nSelf-play (dedicated bot on every seat)")
    print("%-6s %-8s %-14s %-12s %-12s" % ("mode", "players", "bluff broken", "pile size", "rounds"))
    for mode in ("full", "basic"):
        for count in (2, 4):
            broken: List[float] = []
            piles: List[float] = []
            rounds: List[float] = []
            for game in range(args.games):
                state = play_game(mode, args.penalty_limit, 1000 + game, ["bot"] * count)
                log = state["log"]
                rounds.append(float(state["round"]))
                broken.extend(1.0 if entry["bluff_broken"] else 0.0 for entry in log)
                piles.extend(float(entry["taken"]) for entry in log)
            print("%-6s %-8d %-14.2f %-12.1f %-12.1f" % (mode, count, mean(broken), mean(piles), mean(rounds)))

    print("\nDedicated bot vs random-legal bots (full deck)")
    print("%-8s %-14s %-16s" % ("players", "bot wins", "win rate"))
    for count in (2, 3, 4, 6):
        seats = ["bot"] + ["random"] * (count - 1)
        wins = 0
        for game in range(args.games):
            state = play_game("full", args.penalty_limit, 5000 + game, seats)
            if "p0" in state["winners"]:
                wins += 1
        print("%-8d %-14s %5.1f%%" % (count, "%d/%d" % (wins, args.games), 100.0 * wins / args.games))


if __name__ == "__main__":
    main()
