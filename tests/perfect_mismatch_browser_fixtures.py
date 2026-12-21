"""Deterministic public views for tests/perfect_mismatch.browser.cjs.

Builds leader, guesser, spectator, round-review and final-score states with
the real rules so the browser acceptance script can render every phase without
playing a live match.

Run: python3 tests/perfect_mismatch_browser_fixtures.py  (prints JSON)
"""
import json
import os
import random
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from game.perfect_mismatch import PerfectMismatchGame as Game

NAMES = [
    "Alexandria the Explorer",
    "Benedict of the Green Valley",
    "Carol 雨林探险家",
    "Daria",
    "Evan",
    "Faye",
    "Gregory 是一位名字很长的玩家",
    "Hana",
]
IDS = ["alice", "bob", "carol", "daria", "evan", "faye", "greg", "hana"]


def members(count):
    return [
        {"player_id": IDS[index], "name": NAMES[index], "seat": index, "is_bot": index == 5}
        for index in range(count)
    ]


def setup(count=3, sliders=3):
    random.seed(3)
    return Game.init_game({"slider_count": sliders}, members(count))


def act(state, player_id, action):
    _, error = Game.apply_action(state, player_id, action)
    assert error is None, error


def set_all(state):
    leader = state["leader_id"]
    for index, slider in enumerate(state["sliders"]):
        if slider.get("value") is None:
            act(state, leader, {"type": "set_slider", "slider_index": index, "value": (index * 3 + 2) % 11})


def play_round(state):
    leader = state["leader_id"]
    target = state["current_card"]["target_index"]
    set_all(state)
    guessers = [pid for pid in state["turn_order"] if pid != leader]
    for position, pid in enumerate(guessers):
        choice = target if position % 2 == 0 else (target + 1) % 5
        act(state, pid, {"type": "submit_guess", "choice_index": choice})
    act(state, leader, {"type": "reveal"})


def confirm_all(state, action_type, skip=()):
    for pid in state["turn_order"]:
        if pid not in skip:
            act(state, pid, {"type": action_type})


def save(result, label, state, viewer):
    result[label] = Game.get_public_view(state, viewer)


def build():
    result = {}

    state = setup(3, 3)
    leader = state["leader_id"]
    save(result, "leader_start", state, leader)
    save(result, "leader_start_guesser", state, "bob")
    save(result, "spectator", state, "spectator")

    act(state, leader, {"type": "set_slider", "slider_index": 0, "value": 8})
    save(result, "guessing_leader", state, leader)
    save(result, "guessing_guesser", state, "carol")
    act(state, "bob", {"type": "submit_guess", "choice_index": 1})
    save(result, "guessing_locked", state, "bob")
    save(result, "guessing_after_lock", state, "carol")

    for index in (1, 2):
        act(state, leader, {"type": "set_slider", "slider_index": index, "value": (index * 3 + 2) % 11})
    save(result, "ready_reveal", state, leader)
    save(result, "ready_reveal_guesser", state, "carol")

    act(state, leader, {"type": "reveal"})
    save(result, "reveal_leader", state, leader)
    save(result, "reveal_guesser", state, "bob")
    save(result, "reveal_spectator", state, "spectator")
    act(state, leader, {"type": "next_round"})
    save(result, "reveal_one_confirmed", state, "bob")
    save(result, "reveal_confirmed", state, leader)
    act(state, "bob", {"type": "next_round"})
    act(state, "carol", {"type": "next_round"})

    for _ in range(2):
        if state["phase"] == "reveal":
            confirm_all(state, "next_round")
        play_round(state)
    assert state["phase"] == "final_review", state["phase"]
    save(result, "final_review_leader", state, "alice")
    save(result, "final_review_guesser", state, "bob")
    act(state, "alice", {"type": "confirm_end"})
    save(result, "final_review_confirmed", state, "alice")
    save(result, "final_review_waiting", state, "bob")
    confirm_all(state, "confirm_end", skip=("alice",))
    assert state["game_over"]
    save(result, "game_over", state, "alice")

    six = setup(6, 5)
    six_leader = six["leader_id"]
    save(result, "six_leader", six, six_leader)
    act(six, six_leader, {"type": "set_slider", "slider_index": 0, "value": 3})
    act(six, six_leader, {"type": "set_slider", "slider_index": 1, "value": 9})
    save(result, "six_guesser", six, "bob")
    for _ in range(6):
        if six["phase"] == "reveal":
            confirm_all(six, "next_round")
        play_round(six)
    assert six["phase"] == "final_review", six["phase"]
    save(result, "six_final", six, "bob")
    return result


if __name__ == "__main__":
    print(json.dumps(build()))
