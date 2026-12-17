"""Rule and AI tests for Onitama (形意棋).

The server sends the full list of legal actions, so every test drives the game
through those exact action objects.
"""
import copy
import json
import random
import unittest
from pathlib import Path

from game.onitama import (
    CARDS,
    CARD_IDS,
    OnitamaGame,
    _analysis,
    _moves_for,
    cell_key,
    legal_actions,
    position_key,
    simulate_action,
    win_reason,
)
from game.onitama_ai import LEVELS, choose_move


PLAYERS = [
    {"player_id": "red", "name": "Red", "seat": 0, "is_bot": False},
    {"player_id": "blue", "name": "Blue", "seat": 1, "is_bot": False},
]
BOT_PLAYERS = [
    {"player_id": "red", "name": "Red", "seat": 0, "is_bot": True},
    {"player_id": "blue", "name": "Blue", "seat": 1, "is_bot": True},
]


def fresh_state(hands=None, spare=None, seed=1, players=None):
    random.seed(seed)
    state = OnitamaGame.init_game({}, players or PLAYERS)
    if hands:
        for pid, cards in hands.items():
            state["hands"][pid] = list(cards)
    if spare:
        state["spare"] = spare
    state["in_play"] = state["hands"]["red"] + state["hands"]["blue"] + [state["spare"]]
    state["position_counts"] = {position_key(state): 1}
    return state


def put(state, x, y, owner, kind):
    state["board"][cell_key(x, y)] = {"owner": owner, "kind": kind, "color": state["players"][owner]["color"]}


def play(state, action):
    events, error = OnitamaGame.apply_action(state, state["current_turn"], action)
    return events, error


class OnitamaRulesTest(unittest.TestCase):
    def test_setup_board_cards_and_first_player(self):
        for seed in range(12):
            state = fresh_state(seed=seed)
            self.assertEqual(state["order"], ["red", "blue"])
            self.assertEqual(len(state["board"]), 10)
            self.assertEqual(state["board"]["2,0"], {"owner": "red", "kind": "master", "color": "red"})
            self.assertEqual(state["board"]["2,4"], {"owner": "blue", "kind": "master", "color": "blue"})
            for x in (0, 1, 3, 4):
                self.assertEqual(state["board"][cell_key(x, 0)]["kind"], "student")
                self.assertEqual(state["board"][cell_key(x, 4)]["kind"], "student")
            cards = state["hands"]["red"] + state["hands"]["blue"] + [state["spare"]]
            self.assertEqual(len(cards), 5)
            self.assertEqual(len(set(cards)), 5)
            self.assertEqual(len(state["hands"]["red"]), 2)
            self.assertEqual(len(state["hands"]["blue"]), 2)
            expected = "red" if CARDS[state["spare"]]["stamp"] == "red" else "blue"
            self.assertEqual(state["current_turn"], expected)
            self.assertEqual(state["first_player"], expected)

    def test_card_data_is_complete_and_balanced(self):
        self.assertEqual(len(CARD_IDS), 16)
        self.assertEqual(len(set(CARD_IDS)), 16)
        self.assertEqual(sum(1 for card in CARDS.values() if card["stamp"] == "red"), 8)
        self.assertEqual(sum(1 for card in CARDS.values() if card["stamp"] == "blue"), 8)
        for card in CARDS.values():
            moves = [tuple(move) for move in card["moves"]]
            self.assertTrue(moves)
            self.assertEqual(len(moves), len(set(moves)))
            self.assertNotIn((0, 0), moves)
            self.assertTrue(all(abs(dx) <= 2 and abs(dy) <= 2 for dx, dy in moves))

    def test_cards_are_read_from_the_holders_side(self):
        state = fresh_state(hands={"red": ["tiger", "crab"], "blue": ["tiger", "crab"]}, spare="frog")
        state["board"] = {}
        put(state, 0, 2, "red", "student")
        put(state, 4, 2, "blue", "student")
        red = {(a["card"], tuple(a["from"]), tuple(a["to"])) for a in _moves_for(state, "red")}
        blue = {(a["card"], tuple(a["from"]), tuple(a["to"])) for a in _moves_for(state, "blue")}
        self.assertIn(("tiger", (0, 2), (0, 4)), red)
        self.assertIn(("tiger", (0, 2), (0, 1)), red)
        self.assertIn(("tiger", (4, 2), (4, 0)), blue)
        self.assertIn(("tiger", (4, 2), (4, 3)), blue)
        self.assertIn(("crab", (0, 2), (2, 2)), red)
        self.assertIn(("crab", (4, 2), (2, 2)), blue)

    def test_cannot_land_on_own_piece_or_leave_the_board(self):
        state = fresh_state(hands={"red": ["elephant", "tiger"], "blue": ["crab", "ox"]}, spare="frog")
        state["board"] = {}
        put(state, 0, 0, "red", "student")
        put(state, 1, 0, "red", "student")
        moves = {(a["card"], tuple(a["from"]), tuple(a["to"])) for a in _moves_for(state, "red")}
        self.assertEqual(moves, {
            ("elephant", (0, 0), (1, 1)),
            ("elephant", (1, 0), (0, 1)),
            ("elephant", (1, 0), (2, 1)),
            ("elephant", (1, 0), (2, 0)),
            ("tiger", (0, 0), (0, 2)),
            ("tiger", (1, 0), (1, 2)),
        })

    def test_capture_removes_the_piece_and_counts_it(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["board"] = {}
        put(state, 2, 1, "red", "student")
        put(state, 2, 2, "blue", "student")
        put(state, 0, 4, "blue", "master")
        put(state, 4, 0, "red", "master")
        state["current_turn"] = "red"
        _, error = play(state, {"type": "move", "card": "crab", "from": [2, 1], "to": [2, 2]})
        self.assertIsNone(error)
        self.assertNotIn("2,1", state["board"])
        self.assertEqual(state["board"]["2,2"]["owner"], "red")
        self.assertEqual(state["players"]["red"]["captures"], 1)
        self.assertEqual(state["players"]["blue"]["lost"], 1)
        self.assertEqual(state["last_move"]["captured_kind"], "student")
        self.assertEqual(state["current_turn"], "blue")
        self.assertFalse(state["game_over"])

    def test_stone_way_capture_master_wins(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["board"] = {}
        put(state, 2, 3, "red", "student")
        put(state, 2, 4, "blue", "master")
        put(state, 4, 0, "red", "master")
        state["current_turn"] = "red"
        events, error = play(state, {"type": "move", "card": "crab", "from": [2, 3], "to": [2, 4]})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner"], ["red"])
        self.assertEqual(state["result_reason"], "stone")
        self.assertIn("onitama:game_over", [event["type"] for event in events])

    def test_stream_way_master_on_enemy_temple_wins(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["board"] = {}
        put(state, 2, 3, "red", "master")
        put(state, 0, 4, "blue", "master")
        state["current_turn"] = "red"
        _, error = play(state, {"type": "move", "card": "crab", "from": [2, 3], "to": [2, 4]})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner"], ["red"])
        self.assertEqual(state["result_reason"], "stream")

    def test_stone_way_wins_when_both_ways_land_together(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["board"] = {}
        put(state, 2, 3, "red", "master")
        put(state, 2, 4, "blue", "master")
        state["current_turn"] = "red"
        action = {"type": "move", "card": "crab", "from": [2, 3], "to": [2, 4]}
        self.assertEqual(win_reason(state, "red", action), "stone")
        _, error = play(state, action)
        self.assertIsNone(error)
        self.assertEqual(state["result_reason"], "stone")
        self.assertEqual(state["winner"], ["red"])

    def test_used_card_swaps_with_the_spare_card(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["current_turn"] = "red"
        spare = state["spare"]
        _, error = play(state, {"type": "move", "card": "crab", "from": [0, 0], "to": [0, 1]})
        self.assertIsNone(error)
        self.assertEqual(state["spare"], "crab")
        self.assertEqual(sorted(state["hands"]["red"]), sorted(["tiger", spare]))
        self.assertEqual(state["ply"], 1)

    def test_pass_is_only_legal_without_a_move(self):
        # Tiger and Horse only move along the file, so a full column of own
        # pieces leaves Red with no legal move at all.
        state = fresh_state(hands={"red": ["tiger", "horse"], "blue": ["crab", "ox"]}, spare="frog")
        state["board"] = {}
        for y in range(5):
            put(state, 0, y, "red", "master" if y == 2 else "student")
        put(state, 4, 4, "blue", "master")
        put(state, 2, 2, "blue", "student")
        state["current_turn"] = "red"
        self.assertEqual(legal_actions(state, "red"), [
            {"type": "pass", "card": "tiger"},
            {"type": "pass", "card": "horse"},
        ])
        spare = state["spare"]
        _, error = play(state, {"type": "pass", "card": "tiger"})
        self.assertIsNone(error)
        self.assertEqual(state["spare"], "tiger")
        self.assertEqual(state["hands"]["red"], ["horse", spare])
        self.assertEqual(state["current_turn"], "blue")
        self.assertEqual(len(state["board"]), 7)

    def test_pass_is_rejected_when_a_move_exists(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["current_turn"] = "red"
        _, error = play(state, {"type": "pass", "card": "crab"})
        self.assertEqual(error, "illegal Onitama action")
        self.assertEqual(state["ply"], 0)

    def test_threefold_repetition_is_a_draw(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["current_turn"] = "red"
        action = {"type": "move", "card": "crab", "from": [0, 0], "to": [0, 1]}
        child = simulate_action(state, action)
        state["position_counts"][position_key(child)] = 2
        _, error = play(state, action)
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner"], [])
        self.assertEqual(state["result_reason"], "repetition_draw")

    def test_repetition_draw_can_be_switched_off(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["config"]["repetition_draw"] = False
        state["current_turn"] = "red"
        action = {"type": "move", "card": "crab", "from": [0, 0], "to": [0, 1]}
        state["position_counts"][position_key(simulate_action(state, action))] = 5
        _, error = play(state, action)
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])

    def test_illegal_actions_are_rejected(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["current_turn"] = "red"
        cases = [
            ("blue", {"type": "move", "card": "crab", "from": [0, 4], "to": [0, 3]}, "not your turn"),
            ("red", {"type": "move", "card": "crab", "from": [0, 0], "to": [4, 4]}, "illegal Onitama action"),
            ("red", {"type": "move", "card": "monkey", "from": [0, 0], "to": [1, 1]}, "illegal Onitama action"),
            ("red", {"type": "move", "card": "crab", "from": [0, 0], "to": [0, 0]}, "illegal Onitama action"),
            ("red", {"type": "pass", "card": "crab"}, "illegal Onitama action"),
            ("red", "move", "invalid action"),
            ("ghost", {"type": "pass", "card": "crab"}, "not a player"),
        ]
        for actor, action, expected in cases:
            with self.subTest(actor=actor, action=action):
                _, error = OnitamaGame.apply_action(state, actor, action)
                self.assertEqual(error, expected)
        self.assertEqual(state["ply"], 0)
        self.assertEqual(state["current_turn"], "red")

    def test_end_of_game_needs_every_human_to_confirm(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["board"] = {}
        put(state, 2, 3, "red", "student")
        put(state, 2, 4, "blue", "master")
        put(state, 4, 0, "red", "master")
        state["current_turn"] = "red"
        play(state, {"type": "move", "card": "crab", "from": [2, 3], "to": [2, 4]})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["confirmed"], [])
        for pid in ("red", "blue"):
            self.assertEqual(legal_actions(state, pid), [{"type": "confirm_end"}])
        _, error = OnitamaGame.apply_action(state, "red", {"type": "move", "card": "tiger", "from": [4, 0], "to": [4, 2]})
        self.assertEqual(error, "game over")
        _, error = OnitamaGame.apply_action(state, "red", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertEqual(state["confirmed"], ["red"])
        self.assertEqual(legal_actions(state, "red"), [])
        self.assertEqual(legal_actions(state, "blue"), [{"type": "confirm_end"}])
        _, error = OnitamaGame.apply_action(state, "blue", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertEqual(sorted(state["confirmed"]), ["blue", "red"])
        self.assertEqual(legal_actions(state, "blue"), [])

    def test_bots_are_confirmed_automatically(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog", players=BOT_PLAYERS)
        state["board"] = {}
        put(state, 2, 3, "red", "student")
        put(state, 2, 4, "blue", "master")
        put(state, 4, 0, "red", "master")
        state["current_turn"] = "red"
        play(state, {"type": "move", "card": "crab", "from": [2, 3], "to": [2, 4]})
        self.assertEqual(state["confirmed"], ["red", "blue"])

    def test_confirm_end_is_rejected_during_play(self):
        state = fresh_state()
        _, error = OnitamaGame.apply_action(state, state["current_turn"], {"type": "confirm_end"})
        self.assertEqual(error, "game is not over")

    def test_public_view_only_offers_actions_to_the_player_on_turn(self):
        state = fresh_state()
        mover = state["current_turn"]
        other = "blue" if mover == "red" else "red"
        mine = OnitamaGame.get_public_view(state, mover)
        theirs = OnitamaGame.get_public_view(state, other)
        self.assertEqual(mine["you"], mover)
        self.assertEqual(mine["game_id"], "onitama")
        self.assertEqual(len(mine["board"]), 10)
        self.assertEqual(mine["legal_actions"], ["move"])
        self.assertTrue(mine["legal"])
        self.assertEqual(len(mine["analysis"]["flags"]), len(mine["legal"]))
        self.assertEqual(sorted(mine["analysis"]), sorted([
            "wins", "flags", "threats", "handover", "master_distance",
            "enemy_master_distance", "must_pass",
        ]))
        self.assertEqual(theirs["legal"], [])
        self.assertEqual(theirs["legal_actions"], [])
        self.assertIsNone(theirs["analysis"])
        self.assertEqual(mine["hands"], theirs["hands"])
        self.assertEqual(len(mine["card_info"]), 16)
        self.assertFalse(mine["game_over"])
        json.dumps(mine)

    def test_viewer_outside_the_game_sees_no_actions(self):
        state = fresh_state()
        view = OnitamaGame.get_public_view(state, "spectator")
        self.assertEqual(view["legal"], [])
        self.assertIsNone(view["analysis"])
        self.assertEqual(len(view["board"]), 10)

    def test_legal_action_types(self):
        state = fresh_state()
        self.assertEqual(OnitamaGame.get_legal_actions(state, state["current_turn"]), ["move"])
        other = "blue" if state["current_turn"] == "red" else "red"
        self.assertEqual(OnitamaGame.get_legal_actions(state, other), [])
        state["game_over"] = True
        self.assertEqual(OnitamaGame.get_legal_actions(state, "red"), ["confirm_end"])

    def test_serialize_round_trip_keeps_the_position(self):
        state = fresh_state(seed=5)
        first = state["current_turn"]
        play(state, legal_actions(state, first)[0])
        restored = OnitamaGame.deserialize(OnitamaGame.serialize(state))
        self.assertEqual(restored, state)
        self.assertIsNot(restored["hands"], state["hands"])
        self.assertIsNot(restored["hands"]["red"], state["hands"]["red"])
        self.assertIsNot(restored["board"], state["board"])
        mover = restored["current_turn"]
        action = legal_actions(restored, mover)[0]
        _, error = OnitamaGame.apply_action(restored, mover, action)
        self.assertIsNone(error)
        self.assertEqual(restored["ply"], 2)

    def test_config_validation(self):
        for bad in ({"ai_difficulty": "god"}, {"repetition_draw": "yes"}, {"unknown": 1}):
            with self.subTest(config=bad):
                with self.assertRaises(ValueError):
                    OnitamaGame.init_game(bad, PLAYERS)
        with self.assertRaises(ValueError):
            OnitamaGame.init_game({}, PLAYERS[:1])

    def test_analysis_flags_wins_and_risks(self):
        state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
        state["board"] = {}
        put(state, 2, 3, "red", "student")
        put(state, 2, 4, "blue", "master")
        put(state, 4, 0, "red", "master")
        put(state, 4, 1, "blue", "student")
        state["current_turn"] = "red"
        analysis = _analysis(state, "red", legal_actions(state, "red"))
        self.assertEqual(len(analysis["wins"]), 1)
        self.assertEqual(analysis["wins"][0]["to"], [2, 4])
        risky = [flag for flag in analysis["flags"] if flag["master_risk"]]
        self.assertTrue(risky)
        self.assertFalse(analysis["must_pass"])


class OnitamaFrontendDataTest(unittest.TestCase):
    def test_card_gallery_matches_the_server_card_data(self):
        source = (Path(__file__).resolve().parents[1] / "static/games/onitama.js").read_text(encoding="utf-8")
        block = source.split("const CARD_GALLERY = ", 1)[1].split("];", 1)[0].rstrip().rstrip(",") + "]"
        rows = json.loads(block)
        self.assertEqual(len(rows), 16)
        self.assertEqual([row[0] for row in rows], CARD_IDS)
        for card_id, name, name_zh, icon, stamp, moves in rows:
            card = CARDS[card_id]
            self.assertEqual([name, name_zh, icon, stamp, moves],
                             [card["name"], card["name_zh"], card["icon"], card["stamp"], card["moves"]])


class OnitamaAiTest(unittest.TestCase):
    def test_bot_takes_an_immediate_win_at_every_level(self):
        for level in LEVELS:
            with self.subTest(level=level):
                state = fresh_state(hands={"red": ["crab", "tiger"], "blue": ["crab", "tiger"]}, spare="frog")
                state["config"]["ai_difficulty"] = level
                state["board"] = {}
                put(state, 2, 3, "red", "student")
                put(state, 2, 4, "blue", "master")
                put(state, 4, 0, "red", "master")
                put(state, 0, 4, "blue", "student")
                state["current_turn"] = "red"
                action = choose_move(state, "red")
                self.assertEqual(win_reason(state, "red", action), "stone")

    def test_bot_always_returns_a_legal_action(self):
        for seed in range(6):
            for level in ("easy", "normal"):
                with self.subTest(seed=seed, level=level):
                    state = fresh_state(seed=seed, players=BOT_PLAYERS)
                    state["config"]["ai_difficulty"] = level
                    mover = state["current_turn"]
                    action = OnitamaGame.bot_move(state, mover)
                    self.assertIn(action, legal_actions(state, mover))

    def test_bot_has_nothing_to_do_when_it_is_not_on_turn(self):
        state = fresh_state()
        other = "blue" if state["current_turn"] == "red" else "red"
        self.assertIsNone(choose_move(state, other))

    def test_bot_reports_progress(self):
        state = fresh_state(seed=9, players=BOT_PLAYERS)
        state["config"]["ai_difficulty"] = "normal"
        seen = []
        choose_move(state, state["current_turn"], progress_callback=lambda *args: seen.append(args))
        self.assertTrue(seen)
        self.assertTrue(all(len(args) == 3 for args in seen))

    def test_strong_bot_does_not_hand_over_an_immediate_win(self):
        for seed in range(8):
            with self.subTest(seed=seed):
                state = fresh_state(seed=seed, players=BOT_PLAYERS)
                state["config"]["ai_difficulty"] = "hard"
                mover = state["current_turn"]
                legal = legal_actions(state, mover)

                def unsafe(action):
                    child = simulate_action(state, action)
                    opponent = child["current_turn"]
                    return any(win_reason(child, opponent, reply) for reply in _moves_for(child, opponent))

                safe = [action for action in legal if not unsafe(action)]
                if not safe:
                    continue
                self.assertIn(choose_move(state, mover), safe)

    def test_same_position_gives_the_same_choice(self):
        state = fresh_state(seed=11, players=BOT_PLAYERS)
        state["config"]["ai_difficulty"] = "normal"
        mover = state["current_turn"]
        first = choose_move(copy.deepcopy(state), mover)
        second = choose_move(copy.deepcopy(state), mover)
        self.assertEqual(first, second)


if __name__ == "__main__":
    unittest.main()
