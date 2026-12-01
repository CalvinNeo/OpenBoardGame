import argparse
import json
import math
import random
import statistics
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from unittest.mock import patch


sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from game.modern_art import ARTISTS, CARDS, ModernArtGame as Game


def baseline_move(state: Dict, player_id: str) -> Optional[Dict]:
    view = Game.get_public_view(state, player_id)
    legal = view["legal_actions"]
    if not legal:
        return None
    action = {"game_token": view["game_token"], "round": view["round"], "step": view["step"]}
    if "next_round" in legal:
        return {**action, "type": "next_round"}
    auction = view["auction"]
    if "offer" in legal:
        own = next(player for player in view["players"] if player["player_id"] == player_id)
        def sale_value(card_id: str) -> float:
            artist_id = CARDS[card_id]["artist"]
            count = sum(CARDS[card]["artist"] == artist_id for card in own["gallery"])
            return sum(view["values"][artist_id]) + 9 * view["counts"][artist_id] + 12 * count
        card = max(view["hand"], key=sale_value)
        cards = [card]
        if CARDS[card]["kind"] == "double":
            matches = [other for other in view["hand"] if CARDS[other]["artist"] == CARDS[card]["artist"]
                       and CARDS[other]["kind"] != "double"]
            if matches:
                cards.append(matches[0])
        return {**action, "type": "offer", "cards": cards}
    if "add" in legal:
        matches = [card for card in view["hand"] if CARDS[card]["artist"] == CARDS[auction["cards"][0]]["artist"]
                   and CARDS[card]["kind"] != "double"]
        return {**action, "type": "add", "card": matches[0]}
    artist_id = CARDS[auction["cards"][0]]["artist"]
    rank = sorted(ARTISTS, key=lambda artist: (-view["counts"][artist["id"]], ARTISTS.index(artist)))
    position = next(index for index, artist in enumerate(rank) if artist["id"] == artist_id)
    expected = (30, 20, 10, 0, 0)[position] + sum(view["values"][artist_id])
    limit = min(view["cash"], max(0, int(expected * len(auction["cards"]) * 0.72)))
    if "set_price" in legal:
        return {**action, "type": "set_price", "amount": limit}
    if "buy" in legal and auction["price"] <= limit:
        return {**action, "type": "buy"}
    if "bid" in legal:
        if view["phase"] == "sealed":
            return {**action, "type": "bid", "amount": limit}
        if auction["high_bid"] < limit:
            return {**action, "type": "bid", "amount": min(limit, auction["high_bid"] + 2)}
    return {**action, "type": "pass"} if "pass" in legal else None


def play_game(count: int, seed: int, upgraded_seat: int) -> Tuple[Dict, List[float]]:
    players = [{"player_id": f"collector-{seat}", "seat": seat, "is_bot": True}
               for seat in range(count)]
    with patch("game.modern_art.random.shuffle", random.Random(seed).shuffle):
        state = Game.init_game({}, players)
    upgraded = players[upgraded_seat]["player_id"]
    timings = []
    for turn in range(5000):
        if state["game_over"]:
            totals = {player_id: player["cash"] for player_id, player in state["players"].items()}
            return {"players": count, "seed": seed, "seat": upgraded_seat, "turns": turn,
                    "win_credit": 1 / len(state["winner"]) if upgraded in state["winner"] else 0,
                    "cash": totals[upgraded], "margin": totals[upgraded] - max(
                        cash for player_id, cash in totals.items() if player_id != upgraded)}, timings
        moved = False
        for player_id in state["turn_order"]:
            if not Game.get_legal_actions(state, player_id):
                continue
            if player_id == upgraded:
                started = time.perf_counter()
                move = Game.bot_move(state, player_id)
                timings.append((time.perf_counter() - started) * 1000)
            else:
                move = baseline_move(state, player_id)
            if move:
                _, error = Game.apply_action(state, player_id, move)
                if error:
                    raise AssertionError((count, seed, turn, player_id, move, error))
                moved = True
                break
        if not moved:
            raise AssertionError((count, seed, "deadlock", state["phase"]))
    raise AssertionError((count, seed, "turn limit"))


def main() -> None:
    parser = argparse.ArgumentParser(description="Seat-balanced Modern Art strategy versus the original Bot.")
    parser.add_argument("--seeds", type=int, default=8)
    parser.add_argument("--seed-start", type=int, default=0)
    parser.add_argument("--players", type=int, nargs="+", choices=(3, 4, 5), default=[3, 4, 5])
    parser.add_argument("--json", type=Path)
    args = parser.parse_args()
    if args.seeds < 1:
        parser.error("--seeds must be positive")
    rows, timings = [], []
    for count in args.players:
        for seed in range(args.seed_start, args.seed_start + args.seeds):
            for seat in range(count):
                row, elapsed = play_game(count, seed, seat)
                rows.append(row)
                timings.extend(elapsed)
        group = [row for row in rows if row["players"] == count]
        print(json.dumps({"players": count, "games": len(group), "equal_share": round(1 / count, 4),
                          "win_share": round(statistics.mean(row["win_credit"] for row in group), 4),
                          "mean_margin": round(statistics.mean(row["margin"] for row in group), 2)}), flush=True)
    ordered = sorted(timings)
    latency = {"decisions": len(ordered), "mean_ms": round(statistics.mean(ordered), 3),
               "p95_ms": round(ordered[math.ceil(len(ordered) * 0.95) - 1], 3), "max_ms": round(max(ordered), 3)}
    print(json.dumps({"latency": latency}), flush=True)
    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps({"records": rows, "latency": latency}, indent=2) + "\n")


if __name__ == "__main__":
    main()
