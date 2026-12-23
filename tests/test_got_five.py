"""Rules, privacy, solver and bot tests for Got Five! (五猜缤纷)."""

import copy
import random
import unittest

from game.got_five import (
    ACTION_SCHEMA,
    ALL_NUMBERS,
    COLORS,
    CONFIG_SCHEMA,
    GotFiveGame,
    NUMBERS_BY_COLOR,
    TILE_COLOR,
    TILE_DOTS,
    _neighbors,
    _solve,
)


PLAYERS = [
    {"player_id": "p1", "name": "Ann"},
    {"player_id": "p2", "name": "Ben"},
    {"player_id": "p3", "name": "Cy"},
]


def _players(count):
    return [
        {"player_id": f"p{index + 1}", "name": f"P{index + 1}"}
        for index in range(count)
    ]


def _state(count=3, seed=7):
    return GotFiveGame.init_game({"seed": seed}, _players(count))


def _sort_clues_for_every_other_tile(stand, neighbor):
    return [
        {"kind": "sort", "tile": n, "notch": sum(1 for value in stand if value < n), "neighbor": neighbor, "turn": 1}
        for n in ALL_NUMBERS
        if n not in stand
    ]


def _apply(state, player_id, action):
    payload = dict(action, step=state["step"])
    events, error = GotFiveGame.apply_action(state, player_id, payload)
    return events, error


class CatalogTests(unittest.TestCase):
    def test_catalog_matches_the_rulebook_board(self):
        self.assertEqual(len(ALL_NUMBERS), 60)
        self.assertEqual(list(ALL_NUMBERS), list(range(1, 61)))
        for color in COLORS:
            self.assertEqual(len(NUMBERS_BY_COLOR[color]), 12)
        for number in ALL_NUMBERS:
            self.assertEqual(TILE_COLOR[number], COLORS[(number - 1) % 5])
            self.assertEqual(TILE_DOTS[number], ((number - 1) // 5) % 3 + 1)

    def test_photographed_tiles_match(self):
        photographed = {
            23: ("blue", 2), 29: ("red", 3), 35: ("orange", 1), 46: ("green", 1),
            17: ("pink", 1), 45: ("orange", 3), 43: ("blue", 3), 31: ("green", 1),
            14: ("red", 3), 57: ("pink", 3), 28: ("blue", 3), 37: ("pink", 2),
            50: ("orange", 1), 21: ("green", 2), 19: ("red", 1),
        }
        for number, (color, dots) in photographed.items():
            self.assertEqual((TILE_COLOR[number], TILE_DOTS[number]), (color, dots), number)


class SetupTests(unittest.TestCase):
    def test_setup_deals_one_of_each_colour_sorted_ascending(self):
        for count in (2, 3, 4):
            state = _state(count)
            self.assertEqual(len(state["pool"]), 5)
            self.assertEqual(sorted(TILE_COLOR[n] for n in state["pool"]), sorted(COLORS))
            self.assertEqual(len(state["supply"]), 60 - 5 * count - 5)
            seen = set(state["pool"]) | set(state["supply"])
            for player_id in state["turn_order"]:
                stand = state["players"][player_id]["stand"]
                self.assertEqual(stand, sorted(stand))
                self.assertEqual(sorted(TILE_COLOR[n] for n in stand), sorted(COLORS))
                self.assertEqual(state["players"][player_id]["colors"], [TILE_COLOR[n] for n in stand])
                self.assertFalse(seen & set(stand))
                seen |= set(stand)
            self.assertEqual(len(seen), 60)

    def test_rejects_invalid_player_counts(self):
        with self.assertRaises(ValueError):
            GotFiveGame.init_game({}, _players(1))
        with self.assertRaises(ValueError):
            GotFiveGame.init_game({}, _players(5))


class TurnTests(unittest.TestCase):
    def test_legal_actions_follow_the_two_step_turn(self):
        state = _state(3)
        self.assertEqual(GotFiveGame.get_legal_actions(state, "p1"), ["guess", "reveal"])
        self.assertEqual(GotFiveGame.get_legal_actions(state, "p2"), ["guess"])
        _, error = _apply(state, "p2", {"type": "reveal", "color": "green"})
        self.assertIsNotNone(error)
        _, error = _apply(state, "p1", {"type": "reveal", "color": "green"})
        self.assertIsNone(error)
        self.assertEqual(state["stage"], "clue")
        self.assertEqual(len(state["pool"]), 6)
        self.assertEqual(GotFiveGame.get_legal_actions(state, "p1"), ["guess", "ask"])
        _, error = _apply(state, "p1", {"type": "reveal", "color": "blue"})
        self.assertIsNotNone(error)

    def test_reveal_draws_the_chosen_colour(self):
        state = _state(3)
        before = len(state["supply"])
        _, error = _apply(state, "p1", {"type": "reveal", "color": "red"})
        self.assertIsNone(error)
        self.assertEqual(len(state["supply"]), before - 1)
        self.assertEqual(TILE_COLOR[state["pool"][-1]], "red")
        self.assertEqual(state["last_reveal"]["player"], "p1")

    def test_sort_clue_reports_the_right_notch(self):
        state = _state(3)
        stand = state["players"]["p1"]["stand"]
        state["pool"] = [n for n in ALL_NUMBERS if n not in stand][:6]
        probe = state["pool"][0]
        expected = sum(1 for number in stand if number < probe)
        _apply(state, "p1", {"type": "reveal", "color": "green"})
        _, error = _apply(state, "p1", {"type": "ask", "tile": probe, "clue": "sort", "neighbor": "p2"})
        self.assertIsNone(error)
        clue = state["players"]["p1"]["clues"][-1]
        self.assertEqual(clue["notch"], expected)
        self.assertNotIn(probe, state["pool"])
        self.assertEqual(state["active_player"], "p2")
        self.assertEqual(state["stage"], "reveal")

    def test_compare_clue_reports_dot_equality(self):
        for want_same in (True, False):
            state = _state(3)
            stand = state["players"]["p1"]["stand"]
            slot = 2
            probe = next(
                n for n in ALL_NUMBERS
                if n not in stand and (TILE_DOTS[n] == TILE_DOTS[stand[slot]]) == want_same
            )
            _apply(state, "p1", {"type": "reveal", "color": "green"})
            state["pool"].append(probe)
            _, error = _apply(state, "p1", {"type": "ask", "tile": probe, "clue": "compare", "slot": slot, "neighbor": "p2"})
            self.assertIsNone(error)
            self.assertEqual(state["players"]["p1"]["clues"][-1]["same"], want_same)

    def test_ask_rejects_bad_targets(self):
        state = _state(3)
        _apply(state, "p1", {"type": "reveal", "color": "green"})
        tile = state["pool"][0]
        _, error = _apply(state, "p1", {"type": "ask", "tile": 59, "clue": "sort", "neighbor": "p2"})
        self.assertIsNotNone(error)
        self.assertIn(tile, state["pool"])
        _, error = _apply(state, "p1", {"type": "ask", "tile": tile, "clue": "sort", "neighbor": "p1"})
        self.assertIsNotNone(error)
        _, error = _apply(state, "p1", {"type": "ask", "tile": tile, "clue": "compare", "neighbor": "p2"})
        self.assertIsNotNone(error)

    def test_neighbours_are_seat_adjacent_and_roll_past_eliminated_players(self):
        state = _state(4)
        self.assertEqual(_neighbors(state, "p1"), ["p2", "p4"])
        state["players"]["p2"]["alive"] = False
        self.assertEqual(_neighbors(state, "p1"), ["p3", "p4"])
        state["players"]["p4"]["alive"] = False
        self.assertEqual(_neighbors(state, "p1"), ["p3"])
        state["players"]["p3"]["alive"] = False
        self.assertEqual(_neighbors(state, "p1"), [])


class GuessTests(unittest.TestCase):
    def test_correct_guess_wins_immediately(self):
        state = _state(3)
        stand = state["players"]["p2"]["stand"]
        _, error = _apply(state, "p2", {"type": "guess", "numbers": stand})
        self.assertIsNone(error)
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["winners"], ["p2"])
        self.assertEqual(state["end_reason"], "solved")
        self.assertFalse(state["game_over"])

    def test_wrong_guess_eliminates_and_last_player_wins(self):
        state = _state(3)
        stand = state["players"]["p2"]["stand"]
        wrong = sorted(stand)
        wrong[0] = next(n for n in ALL_NUMBERS if n not in stand)
        wrong.sort()
        _, error = _apply(state, "p2", {"type": "guess", "numbers": wrong})
        self.assertIsNone(error)
        self.assertFalse(state["players"]["p2"]["alive"])
        self.assertEqual(state["stage"], "reveal")
        self.assertEqual(GotFiveGame.get_legal_actions(state, "p2"), [])
        _, error = _apply(state, "p3", {"type": "guess", "numbers": wrong})
        self.assertIsNone(error)
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["winners"], ["p1"])
        self.assertEqual(state["end_reason"], "last_standing")

    def test_guess_must_be_ascending(self):
        state = _state(3)
        stand = state["players"]["p1"]["stand"]
        _, error = _apply(state, "p1", {"type": "guess", "numbers": list(reversed(stand))})
        self.assertIsNotNone(error)
        self.assertTrue(state["players"]["p1"]["alive"])

    def test_active_player_who_guesses_wrong_passes_the_turn(self):
        state = _state(3)
        stand = state["players"]["p1"]["stand"]
        wrong = sorted(stand)
        wrong[4] = next(n for n in ALL_NUMBERS if n not in stand and n > wrong[3])
        _, error = _apply(state, "p1", {"type": "guess", "numbers": wrong})
        self.assertIsNone(error)
        self.assertEqual(state["active_player"], "p2")
        self.assertEqual(state["stage"], "reveal")

    def test_confirm_end_needs_every_player(self):
        state = _state(3)
        _apply(state, "p1", {"type": "guess", "numbers": state["players"]["p1"]["stand"]})
        for player_id in ("p1", "p2"):
            _, error = _apply(state, player_id, {"type": "confirm_end"})
            self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        _, error = _apply(state, "p3", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["stage"], "game_over")

    def test_running_out_of_tiles_ends_in_a_draw(self):
        state = _state(2)
        stand = state["players"]["p1"]["stand"]
        probe = next(n for n in ALL_NUMBERS if n not in stand)
        state["supply"] = []
        state["pool"] = [probe]
        state["stage"] = "clue"
        _, error = _apply(state, "p1", {"type": "ask", "tile": probe, "clue": "sort", "neighbor": "p2"})
        self.assertIsNone(error)
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["end_reason"], "no_tiles")
        self.assertEqual(state["winners"], ["p1", "p2"])


class PrivacyTests(unittest.TestCase):
    def test_own_stand_is_hidden_until_revealed(self):
        state = _state(3)
        view = GotFiveGame.get_public_view(state, "p1")
        me = next(p for p in view["players"] if p["player_id"] == "p1")
        other = next(p for p in view["players"] if p["player_id"] == "p2")
        self.assertTrue(me["stand_hidden"])
        self.assertEqual([slot["number"] for slot in me["stand"]], [None] * 5)
        self.assertEqual([slot["color"] for slot in me["stand"]], state["players"]["p1"]["colors"])
        self.assertFalse(other["stand_hidden"])
        self.assertEqual([slot["number"] for slot in other["stand"]], state["players"]["p2"]["stand"])
        self.assertNotIn("supply", view)
        self.assertEqual(sum(view["supply_by_color"].values()), len(state["supply"]))

    def test_stand_is_revealed_after_elimination_and_at_the_end(self):
        state = _state(3)
        stand = state["players"]["p2"]["stand"]
        wrong = sorted(stand)
        wrong[0] = next(n for n in ALL_NUMBERS if n not in stand)
        wrong.sort()
        _apply(state, "p2", {"type": "guess", "numbers": wrong})
        view = GotFiveGame.get_public_view(state, "p2")
        me = next(p for p in view["players"] if p["player_id"] == "p2")
        self.assertEqual([slot["number"] for slot in me["stand"]], stand)
        _apply(state, "p1", {"type": "guess", "numbers": state["players"]["p1"]["stand"]})
        view = GotFiveGame.get_public_view(state, "p1")
        me = next(p for p in view["players"] if p["player_id"] == "p1")
        self.assertEqual([slot["number"] for slot in me["stand"]], stand[:0] + state["players"]["p1"]["stand"])


class SolverTests(unittest.TestCase):
    def test_real_stand_is_always_a_solution(self):
        for seed in range(12):
            state = _state(4, seed=seed)
            for player_id in state["turn_order"]:
                solution = _solve(state, player_id)
                self.assertGreaterEqual(solution["total"], 1)
                real = tuple(state["players"][player_id]["stand"])
                if solution["total"] <= len(solution["samples"]):
                    self.assertIn(real, solution["samples"])
                for slot, number in enumerate(state["players"][player_id]["stand"]):
                    self.assertIn(number, solution["slots"][slot])

    def test_sort_and_compare_clues_narrow_the_solution(self):
        state = _state(3, seed=11)
        stand = state["players"]["p1"]["stand"]
        probe = min((n for n in ALL_NUMBERS if n not in stand), key=lambda n: abs(n - 30))
        state["pool"] = [probe] + [n for n in ALL_NUMBERS if n not in stand and n != probe][:5]
        before = _solve(state, "p1")["total"]
        state["stage"] = "clue"
        _, error = _apply(state, "p1", {"type": "ask", "tile": probe, "clue": "sort", "neighbor": "p2"})
        self.assertIsNone(error)
        after_sort = _solve(state, "p1")["total"]
        self.assertLess(after_sort, before)
        notch = state["players"]["p1"]["clues"][-1]["notch"]
        for sample in _solve(state, "p1")["samples"]:
            self.assertEqual(sum(1 for value in sample if value < probe), notch)
        state["stage"] = "clue"
        state["active_player"] = "p1"
        second = state["pool"][0]
        _, error = _apply(state, "p1", {"type": "ask", "tile": second, "clue": "compare", "slot": 1, "neighbor": "p2"})
        self.assertIsNone(error)
        after_compare = _solve(state, "p1")["total"]
        self.assertLessEqual(after_compare, after_sort)
        same = state["players"]["p1"]["clues"][-1]["same"]
        for sample in _solve(state, "p1")["samples"]:
            self.assertEqual(TILE_DOTS[sample[1]] == TILE_DOTS[second], same)

    def test_solver_reaches_a_unique_answer_from_enough_clues(self):
        state = _state(2, seed=5)
        stand = state["players"]["p1"]["stand"]
        state["pool"] = []
        state["players"]["p1"]["clues"] = _sort_clues_for_every_other_tile(stand, "p2")
        solution = _solve(state, "p1")
        self.assertFalse(solution["truncated"])
        self.assertEqual(solution["total"], 1)
        self.assertEqual(list(solution["samples"][0]), stand)


class BotTests(unittest.TestCase):
    def test_bot_waits_when_it_is_not_its_turn(self):
        state = _state(3)
        self.assertIsNone(GotFiveGame.bot_move(state, "p2"))

    def test_bot_plays_its_turn(self):
        state = _state(3)
        action = GotFiveGame.bot_move(state, "p1")
        self.assertEqual(action["type"], "reveal")
        self.assertIn(action["color"], COLORS)
        _, error = _apply(state, "p1", action)
        self.assertIsNone(error)
        action = GotFiveGame.bot_move(state, "p1")
        self.assertEqual(action["type"], "ask")
        _, error = _apply(state, "p1", action)
        self.assertIsNone(error)

    def test_bot_guesses_when_the_answer_is_unique(self):
        state = _state(2, seed=5)
        stand = state["players"]["p2"]["stand"]
        state["players"]["p2"]["clues"] = _sort_clues_for_every_other_tile(stand, "p1")
        action = GotFiveGame.bot_move(state, "p2")
        self.assertEqual(action["type"], "guess")
        self.assertEqual(action["numbers"], stand)

    def test_full_bot_game_finishes(self):
        for count in (2, 3, 4):
            state = _state(count, seed=100 + count)
            guard = 0
            while state["stage"] not in ("final_review", "game_over") and guard < 600:
                guard += 1
                acted = False
                for player_id in state["turn_order"]:
                    action = GotFiveGame.bot_move(state, player_id)
                    if action is None:
                        continue
                    _, error = _apply(state, player_id, action)
                    self.assertIsNone(error, (count, action))
                    acted = True
                    break
                self.assertTrue(acted, f"bots stalled in a {count}-player game at step {state['step']}")
            self.assertIn(state["stage"], ("final_review", "game_over"))
            self.assertTrue(state["winners"])
            for player_id in state["turn_order"]:
                _, error = _apply(state, player_id, {"type": "confirm_end"})
                self.assertIsNone(error)
            self.assertTrue(state["game_over"])

    def test_serialisation_round_trip(self):
        state = _state(3)
        restored = GotFiveGame.deserialize(GotFiveGame.serialize(state))
        self.assertEqual(restored, state)


class SchemaTests(unittest.TestCase):
    def test_schemas_are_valid_json_schema(self):
        from jsonschema import Draft7Validator

        Draft7Validator.check_schema(ACTION_SCHEMA)
        Draft7Validator.check_schema(CONFIG_SCHEMA)


if __name__ == "__main__":
    unittest.main()
