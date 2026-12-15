import copy
import random
import unittest

from game.azul_sintra import (
    ACTION_SCHEMA,
    BROKEN_GLASS_TRACK,
    COLORS,
    CONFIG_SCHEMA,
    JOKER,
    STRIPS,
    WINDOW_VALUES,
    AzulSintraGame,
)


def make_players(count):
    return [
        {"player_id": f"p{index}", "name": f"P{index}", "seat": index, "is_bot": False}
        for index in range(count)
    ]


def new_state(count=2, config=None):
    return AzulSintraGame.init_game(config or {}, make_players(count))


def set_slot(pdata, slot_index, strip_index, side, panes=None):
    pdata["strips"][slot_index] = {
        "strip": strip_index,
        "side": side,
        "panes": list(panes) if panes is not None else [None] * 5,
        "removed": False,
    }


def empty_market(state):
    state["factories"] = [[] for _ in state["factories"]]
    state["center"] = []


def take(player_id, source, color, strip, source_index=None):
    action = {"type": "take_panes", "source": source, "color": color, "strip": strip}
    if source_index is not None:
        action["source_index"] = source_index
    return action


class SetupTests(unittest.TestCase):
    def test_factory_count_and_piece_total(self):
        for count, factories in ((2, 5), (3, 7), (4, 9)):
            state = new_state(count)
            self.assertEqual(len(state["factories"]), factories)
            self.assertTrue(all(len(factory) == 4 for factory in state["factories"]))
            self.assertEqual(len(state["bag"]), 94 - 4 * factories)
            self.assertEqual(len(state["round_colors"]), 6)
            self.assertEqual(sorted(state["round_colors"][1:]), sorted(COLORS))
            self.assertEqual(
                len(state["bag"]) + 4 * factories + 6, 100, "100 pane pieces in total"
            )

    def test_strips_are_shuffled_with_joker_side_down(self):
        state = new_state(4)
        joker_strips = [index for index, sides in enumerate(STRIPS) if JOKER in sides[0] or JOKER in sides[1]]
        self.assertEqual(len(joker_strips), 1)
        for pdata in state["players"].values():
            self.assertEqual(sorted(slot["strip"] for slot in pdata["strips"]), list(range(8)))
            shown = [STRIPS[slot["strip"]][slot["side"]] for slot in pdata["strips"]]
            self.assertFalse(any(JOKER in pattern for pattern in shown))
            self.assertEqual(sum(1 for pattern in shown if pattern == STRIPS[joker_strips[0]][1]), 1)
            self.assertEqual(pdata["glazier"], 0)
            self.assertEqual(pdata["windows"], [[None, None] for _ in range(8)])

    def test_initial_turn_and_legal_actions(self):
        state = new_state()
        self.assertEqual(state["current_turn"], "p0")
        self.assertEqual(state["phase"], "drafting")
        self.assertEqual(AzulSintraGame.get_legal_actions(state, "p0"), ["take_panes"])
        self.assertEqual(AzulSintraGame.get_legal_actions(state, "p1"), [])
        self.assertEqual(AzulSintraGame.get_legal_actions(state, "nobody"), [])

    def test_invalid_player_count(self):
        with self.assertRaises(ValueError):
            AzulSintraGame.init_game({}, make_players(1))
        with self.assertRaises(ValueError):
            AzulSintraGame.init_game({}, make_players(5))

    def test_board_side_config(self):
        self.assertEqual(new_state(config={"board_side": "B"})["board_side"], "B")
        self.assertEqual(new_state(config={"board_side": "A"})["board_side"], "A")
        self.assertEqual(new_state(config={"board_side": "X"})["board_side"], "A")

    def test_component_data(self):
        self.assertEqual(WINDOW_VALUES, [4, 3, 3, 2, 2, 1, 1, 2])
        self.assertEqual(BROKEN_GLASS_TRACK, [0, -1, -2, -4, -5, -8, -10, -12, -15, -18])
        self.assertEqual(len(STRIPS), 8)
        for sides in STRIPS:
            self.assertEqual(len(sides), 2)
            for side in sides:
                self.assertEqual(len(side), 5)


class TakeTests(unittest.TestCase):
    def setUp(self):
        self.state = new_state()
        self.p0 = self.state["players"]["p0"]
        self.p1 = self.state["players"]["p1"]
        # Slot 0: all blue.  Slot 1: white, joker, orange, joker, red.
        set_slot(self.p0, 0, 4, 1)
        set_slot(self.p0, 1, 2, 0)
        for index in range(2, 8):
            set_slot(self.p0, index, 3, 0)
        for index in range(8):
            set_slot(self.p1, index, 3, 0)

    def test_factory_take_moves_rest_to_center(self):
        self.state["factories"][0] = ["blue", "blue", "red", "yellow"]
        self.state["center"] = []
        events, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "factory", "blue", 0, source_index=0)
        )
        self.assertIsNone(error)
        self.assertEqual(events, [])
        self.assertEqual(self.state["factories"][0], [])
        self.assertEqual(sorted(self.state["center"]), ["red", "yellow"])
        self.assertEqual(self.p0["strips"][0]["panes"], ["blue", "blue", None, None, None])
        self.assertEqual(self.p0["glazier"], 0)
        self.assertEqual(self.p0["broken"], 0)
        self.assertEqual(self.state["current_turn"], "p1")

    def test_center_take_gives_start_token_and_broken_step(self):
        self.state["center"] = ["red", "red"]
        self.state["start_token_in_center"] = True
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "red", 1)
        )
        self.assertIsNone(error)
        self.assertFalse(self.state["start_token_in_center"])
        self.assertTrue(self.p0["has_start_token"])
        self.assertEqual(self.state["next_start_player"], "p0")
        self.assertEqual(self.p0["broken"], 1)
        # Two red panes: one on the red space, one on a joker, none broken.
        self.assertEqual(self.p0["strips"][1]["panes"], [None, "red", None, None, "red"])
        self.assertEqual(self.state["center"], [])

    def test_overflow_breaks_and_moves_marker(self):
        self.state["center"] = ["blue"] * 4
        self.state["start_token_in_center"] = False
        # white, blue, blue, blue, blue with two blue spaces left
        set_slot(self.p0, 0, 5, 0, [None, "blue", "blue", None, None])
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "blue", 0)
        )
        self.assertIsNone(error)
        self.assertEqual(self.p0["strips"][0]["panes"], [None, "blue", "blue", "blue", "blue"])
        self.assertEqual(self.p0["broken"], 2)
        self.assertEqual(self.state["tower"].count("blue"), 2)
        self.assertEqual(self.p0["round_stats"]["placed"], 2)
        self.assertEqual(self.p0["round_stats"]["broken"], 2)

    def test_must_place_when_a_reachable_strip_has_space(self):
        self.state["center"] = ["blue", "blue"]
        before = copy.deepcopy(self.state)
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "blue", -1)
        )
        self.assertEqual(error, "must place on a reachable strip")
        self.assertEqual(self.state, before)

    def test_break_all_when_no_space_exists(self):
        self.state["center"] = ["orange"]
        self.state["start_token_in_center"] = False
        set_slot(self.p0, 0, 3, 0)
        set_slot(self.p0, 1, 3, 0)
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "orange", -1)
        )
        self.assertIsNone(error)
        self.assertEqual(self.state["tower"], ["orange"])
        self.assertEqual(self.p0["broken"], 1)
        self.assertEqual(self.p0["glazier"], 0)
        self.assertEqual(self.p0["strips"][1]["panes"], [None] * 5)

    def test_strip_left_of_glazier_is_rejected(self):
        self.state["center"] = ["blue", "blue"]
        self.p0["glazier"] = 2
        before = copy.deepcopy(self.state)
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "blue", 0)
        )
        self.assertEqual(error, "strip out of reach")
        self.assertEqual(self.state, before)

    def test_strip_without_matching_space_is_rejected(self):
        self.state["center"] = ["yellow"]
        before = copy.deepcopy(self.state)
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "yellow", 0)
        )
        self.assertEqual(error, "no matching space on this strip")
        self.assertEqual(self.state, before)

    def test_matching_spaces_are_filled_before_jokers(self):
        self.state["center"] = ["white"]
        self.state["start_token_in_center"] = False
        AzulSintraGame.apply_action(self.state, "p0", take("p0", "center", "white", 1))
        self.assertEqual(self.p0["strips"][1]["panes"], ["white", None, None, None, None])
        self.state["current_turn"] = "p0"
        self.state["center"] = ["yellow"]
        AzulSintraGame.apply_action(self.state, "p0", take("p0", "center", "yellow", 1))
        self.assertEqual(self.p0["strips"][1]["panes"], ["white", "yellow", None, None, None])

    def test_removed_slot_cannot_be_chosen(self):
        self.state["center"] = ["blue"]
        self.p0["strips"][0]["removed"] = True
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "blue", 0)
        )
        self.assertEqual(error, "strip out of reach")

    def test_wrong_turn_and_bad_source(self):
        self.state["center"] = ["blue"]
        _, error = AzulSintraGame.apply_action(
            self.state, "p1", take("p1", "center", "blue", -1)
        )
        self.assertEqual(error, "not your turn")
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "orange", 1)
        )
        self.assertEqual(error, "color not in center")
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "factory", "blue", 0, source_index=99)
        )
        self.assertEqual(error, "factory out of range")


class ResetTests(unittest.TestCase):
    def setUp(self):
        self.state = new_state()
        self.p0 = self.state["players"]["p0"]

    def test_reset_moves_glazier_to_leftmost_strip(self):
        self.p0["glazier"] = 3
        self.assertIn("reset_glazier", AzulSintraGame.get_legal_actions(self.state, "p0"))
        _, error = AzulSintraGame.apply_action(self.state, "p0", {"type": "reset_glazier"})
        self.assertIsNone(error)
        self.assertEqual(self.p0["glazier"], 0)
        self.assertEqual(self.state["current_turn"], "p1")
        self.assertEqual(self.p0["round_stats"]["resets"], 1)

    def test_reset_is_rejected_at_leftmost_strip(self):
        before = copy.deepcopy(self.state)
        self.assertNotIn("reset_glazier", AzulSintraGame.get_legal_actions(self.state, "p0"))
        _, error = AzulSintraGame.apply_action(self.state, "p0", {"type": "reset_glazier"})
        self.assertEqual(error, "glazier already at the leftmost strip")
        self.assertEqual(self.state, before)

    def test_reset_skips_removed_leftmost_slot(self):
        self.p0["strips"][0]["removed"] = True
        self.p0["glazier"] = 4
        _, error = AzulSintraGame.apply_action(self.state, "p0", {"type": "reset_glazier"})
        self.assertIsNone(error)
        self.assertEqual(self.p0["glazier"], 1)


class CompletionTests(unittest.TestCase):
    def setUp(self):
        self.state = new_state()
        self.state["round_colors"] = ["red", "blue", "yellow", "orange", "white", "red"]
        self.p0 = self.state["players"]["p0"]
        self.p1 = self.state["players"]["p1"]
        for index in range(8):
            set_slot(self.p0, index, 3, 0)
            set_slot(self.p1, index, 3, 0)
        # Slot 2 shows blue, blue, red, red, red with one space left.
        set_slot(self.p0, 2, 4, 0, ["blue", "blue", "red", "red", None])
        self.state["factories"] = [[] for _ in self.state["factories"]]
        self.state["center"] = ["red", "yellow"]
        self.state["start_token_in_center"] = False

    def test_completion_scores_window_and_flips_strip(self):
        self.p0["windows"][5] = ["blue", None]
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "red", 2)
        )
        self.assertIsNone(error)
        # Three red panes match the round colour, window 3 is worth 3 and window 6 adds 1.
        self.assertEqual(self.p0["score"], 3 + 3 + 1)
        self.assertEqual(self.p0["windows"][2], ["blue", None])
        self.assertEqual(self.p0["strips"][2]["side"], 1)
        self.assertEqual(self.p0["strips"][2]["panes"], [None] * 5)
        self.assertEqual(self.state["tower"].count("blue"), 1)
        self.assertEqual(self.state["tower"].count("red"), 3)
        self.assertEqual(self.p0["glazier"], 2)
        self.assertEqual(self.p0["score_breakdown"]["color_bonus"], 3)
        self.assertEqual(self.p0["score_breakdown"]["window_points"], 4)
        self.assertEqual(self.state["current_turn"], "p1")

    def test_second_completion_removes_the_strip(self):
        self.p0["windows"][2] = ["red", None]
        set_slot(self.p0, 2, 4, 0, ["blue", "blue", "red", "red", None])
        AzulSintraGame.apply_action(self.state, "p0", take("p0", "center", "red", 2))
        self.assertEqual(self.p0["windows"][2], ["red", "blue"])
        self.assertTrue(self.p0["strips"][2]["removed"])
        self.assertEqual(self.p0["glazier"], 2)
        self.assertEqual(self.p0["score"], 3 + 3)

    def test_side_b_asks_which_pane_to_keep(self):
        self.state["board_side"] = "B"
        _, error = AzulSintraGame.apply_action(
            self.state, "p0", take("p0", "center", "red", 2)
        )
        self.assertIsNone(error)
        self.assertEqual(self.state["phase"], "keep_choice")
        self.assertEqual(self.state["current_turn"], "p0")
        self.assertEqual(self.state["pending"]["options"], ["blue", "red"])
        self.assertEqual(AzulSintraGame.get_legal_actions(self.state, "p0"), ["keep_pane"])
        self.assertEqual(AzulSintraGame.get_legal_actions(self.state, "p1"), [])
        _, error = AzulSintraGame.apply_action(self.state, "p0", {"type": "keep_pane", "color": "yellow"})
        self.assertEqual(error, "invalid pane")
        _, error = AzulSintraGame.apply_action(self.state, "p0", {"type": "keep_pane", "color": "blue"})
        self.assertIsNone(error)
        self.assertEqual(self.state["phase"], "drafting")
        self.assertIsNone(self.state["pending"])
        self.assertEqual(self.p0["windows"][2], ["blue", None])
        self.assertEqual(self.state["current_turn"], "p1")

    def test_side_b_single_colour_strip_needs_no_choice(self):
        self.state["board_side"] = "B"
        self.state["center"] = ["blue", "yellow"]
        set_slot(self.p0, 2, 4, 1, ["blue", "blue", "blue", "blue", None])
        AzulSintraGame.apply_action(self.state, "p0", take("p0", "center", "blue", 2))
        self.assertEqual(self.state["phase"], "drafting")
        self.assertEqual(self.p0["windows"][2], ["blue", None])


class RoundTests(unittest.TestCase):
    def setUp(self):
        self.state = new_state()
        self.p0 = self.state["players"]["p0"]
        self.p1 = self.state["players"]["p1"]
        for index in range(8):
            set_slot(self.p0, index, 3, 0)
            set_slot(self.p1, index, 3, 0)
        empty_market(self.state)
        self.state["center"] = ["white"]

    def test_round_end_waits_for_every_player(self):
        AzulSintraGame.apply_action(self.state, "p0", take("p0", "center", "white", 0))
        self.assertEqual(self.state["phase"], "round_end")
        self.assertIsNone(self.state["current_turn"])
        self.assertEqual(self.state["round_summary"]["round"], 1)
        self.assertEqual(len(self.state["round_summary"]["players"]), 2)
        self.assertEqual(AzulSintraGame.get_legal_actions(self.state, "p0"), ["next_round"])
        self.assertEqual(AzulSintraGame.get_legal_actions(self.state, "p1"), ["next_round"])
        _, error = AzulSintraGame.apply_action(self.state, "p0", {"type": "next_round"})
        self.assertIsNone(error)
        self.assertEqual(self.state["phase"], "round_end")
        self.assertEqual(AzulSintraGame.get_legal_actions(self.state, "p0"), [])
        _, error = AzulSintraGame.apply_action(self.state, "p1", {"type": "next_round"})
        self.assertIsNone(error)
        self.assertEqual(self.state["phase"], "drafting")
        self.assertEqual(self.state["round"], 2)
        self.assertEqual(len(self.state["factories"]), 5)
        self.assertTrue(all(len(factory) == 4 for factory in self.state["factories"]))
        self.assertTrue(self.state["start_token_in_center"])
        self.assertEqual(self.state["center"], [])

    def test_next_round_needs_the_right_action(self):
        AzulSintraGame.apply_action(self.state, "p0", take("p0", "center", "white", 0))
        _, error = AzulSintraGame.apply_action(self.state, "p0", take("p0", "center", "white", 0))
        self.assertEqual(error, "invalid action")

    def test_start_player_follows_the_token(self):
        self.state["current_turn"] = "p1"
        AzulSintraGame.apply_action(self.state, "p1", take("p1", "center", "white", 0))
        self.assertEqual(self.state["next_start_player"], "p1")
        AzulSintraGame.apply_action(self.state, "p0", {"type": "next_round"})
        AzulSintraGame.apply_action(self.state, "p1", {"type": "next_round"})
        self.assertEqual(self.state["current_turn"], "p1")
        self.assertEqual(self.state["start_player"], "p1")
        self.assertTrue(self.p1["has_start_token"])
        self.assertFalse(self.p0["has_start_token"])

    def test_start_player_stays_when_nobody_takes_the_token(self):
        self.state["start_token_in_center"] = False
        self.state["current_turn"] = "p1"
        AzulSintraGame.apply_action(self.state, "p1", take("p1", "center", "white", 0))
        AzulSintraGame.apply_action(self.state, "p0", {"type": "next_round"})
        AzulSintraGame.apply_action(self.state, "p1", {"type": "next_round"})
        self.assertEqual(self.state["current_turn"], "p0")

    def test_round_colour_changes_and_indicator_piece_goes_to_the_tower(self):
        first = self.state["round_colors"][0]
        second = self.state["round_colors"][1]
        AzulSintraGame.apply_action(self.state, "p0", take("p0", "center", "white", 0))
        self.assertIn(first, self.state["tower"])
        AzulSintraGame.apply_action(self.state, "p0", {"type": "next_round"})
        AzulSintraGame.apply_action(self.state, "p1", {"type": "next_round"})
        view = AzulSintraGame.get_public_view(self.state, "p0")
        self.assertEqual(view["round_color"], second)


class BrokenGlassTests(unittest.TestCase):
    def test_bottom_space_loses_18_and_returns_to_the_top(self):
        state = new_state()
        p0 = state["players"]["p0"]
        for index in range(8):
            set_slot(p0, index, 3, 0)
        empty_market(state)
        state["center"] = ["orange", "orange"]
        state["start_token_in_center"] = False
        p0["broken"] = len(BROKEN_GLASS_TRACK) - 2
        AzulSintraGame.apply_action(state, "p0", take("p0", "center", "orange", -1))
        self.assertEqual(p0["broken"], 1)
        self.assertEqual(p0["score"], -18)
        self.assertEqual(p0["broken_lost"], 18)
        self.assertEqual(p0["score_breakdown"]["broken_immediate"], 18)


class FinalScoringTests(unittest.TestCase):
    def _finish(self, state):
        empty_market(state)
        state["center"] = ["white"]
        state["start_token_in_center"] = False
        set_slot(state["players"][state["current_turn"]], 0, 3, 0)
        state["round"] = 6
        AzulSintraGame.apply_action(state, state["current_turn"], take(state["current_turn"], "center", "white", 0))

    def test_side_a_final_scoring(self):
        state = new_state()
        p0, p1 = state["players"]["p0"], state["players"]["p1"]
        p0["windows"][0] = ["blue", None]
        p0["windows"][1] = ["red", None]
        p0["windows"][4] = ["blue", "red"]
        p0["windows"][5] = ["red", "blue"]
        p0["broken"] = 2
        set_slot(p0, 7, 3, 0, ["white", "white", None, None, None])
        self._finish(state)
        self.assertEqual(state["phase"], "final_review")
        final = state["final"]["p0"]
        self.assertEqual(final["palace_bonus"], 3 + 10)
        self.assertEqual(final["broken_final"], -2)
        self.assertEqual(final["leftover_points"], 1)
        self.assertEqual(p0["score"], 3 + 10 - 2 + 1)
        self.assertEqual(state["winner"], ["p0"])
        self.assertFalse(state["game_over"])

    def test_side_b_final_scoring(self):
        state = new_state(config={"board_side": "B"})
        p0 = state["players"]["p0"]
        p0["windows"][0] = ["blue", "blue"]
        p0["windows"][1] = ["blue", "red"]
        p0["windows"][2] = ["red", None]
        self._finish(state)
        final = state["final"]["p0"]
        self.assertEqual(final["palace_detail"]["completed_windows"], 2)
        self.assertEqual(final["palace_detail"]["color"], "blue")
        self.assertEqual(final["palace_bonus"], 2 * 3)

    def test_tie_is_broken_by_broken_glass_then_shared(self):
        state = new_state()
        p0, p1 = state["players"]["p0"], state["players"]["p1"]
        p0["broken"] = 1
        p1["broken"] = 0
        set_slot(p0, 7, 3, 0, ["white", "white", None, None, None])
        self._finish(state)
        self.assertEqual(p0["score"], p1["score"])
        self.assertEqual(state["winner"], ["p1"])

        shared = new_state()
        self._finish(shared)
        self.assertEqual(sorted(shared["winner"]), ["p0", "p1"])

    def test_confirm_end_needs_every_player(self):
        state = new_state()
        self._finish(state)
        self.assertEqual(AzulSintraGame.get_legal_actions(state, "p0"), ["confirm_end"])
        AzulSintraGame.apply_action(state, "p0", {"type": "confirm_end"})
        self.assertFalse(state["game_over"])
        self.assertEqual(AzulSintraGame.get_legal_actions(state, "p0"), [])
        AzulSintraGame.apply_action(state, "p1", {"type": "confirm_end"})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(AzulSintraGame.get_legal_actions(state, "p1"), [])


class BotTests(unittest.TestCase):
    def test_bot_returns_none_when_it_is_not_its_turn(self):
        state = new_state()
        self.assertIsNone(AzulSintraGame.bot_move(state, "p1"))

    def test_bots_finish_a_full_game(self):
        random.seed(11)
        state = new_state(3)
        for player in state["player_meta"].values():
            player["is_bot"] = True
        steps = 0
        while not state["game_over"] and steps < 4000:
            for pid in state["turn_order"]:
                action = AzulSintraGame.bot_move(state, pid)
                if not action:
                    continue
                _, error = AzulSintraGame.apply_action(state, pid, action)
                self.assertIsNone(error, f"bot action {action} failed")
                steps += 1
                break
        self.assertTrue(state["game_over"])
        self.assertEqual(state["round"], 6)
        self.assertTrue(state["winner"])
        for pid, final in state["final"].items():
            self.assertEqual(final["total"], state["players"][pid]["score"])
            self.assertGreater(final["total"], -40)
            self.assertLess(final["total"], 200)

    def test_bot_plays_side_b_keep_choice(self):
        state = new_state(config={"board_side": "B"})
        p0 = state["players"]["p0"]
        for index in range(8):
            set_slot(p0, index, 3, 0)
        set_slot(p0, 0, 4, 0, ["blue", "blue", "red", "red", None])
        empty_market(state)
        state["center"] = ["red", "yellow"]
        state["start_token_in_center"] = False
        AzulSintraGame.apply_action(state, "p0", take("p0", "center", "red", 0))
        self.assertEqual(state["phase"], "keep_choice")
        action = AzulSintraGame.bot_move(state, "p0")
        self.assertEqual(action["type"], "keep_pane")
        self.assertIn(action["color"], ["blue", "red"])
        _, error = AzulSintraGame.apply_action(state, "p0", action)
        self.assertIsNone(error)


class ViewTests(unittest.TestCase):
    def test_view_contains_every_public_element(self):
        state = new_state(2, {"board_side": "B"})
        view = AzulSintraGame.get_public_view(state, "p1")
        self.assertEqual(view["you"], "p1")
        self.assertEqual(view["board_side"], "B")
        self.assertEqual(view["window_values"], WINDOW_VALUES)
        self.assertEqual(view["broken_track"], BROKEN_GLASS_TRACK)
        self.assertEqual(len(view["players"]), 2)
        me = view["players"][1]
        self.assertEqual(me["player_id"], "p1")
        self.assertEqual(len(me["strips"]), 8)
        self.assertEqual(len(me["strips"][0]["pattern"]), 5)
        self.assertEqual(len(me["strips"][0]["reverse"]), 5)
        self.assertEqual(len(me["windows"]), 8)
        self.assertEqual(view["legal_actions"], [])

    def test_serialize_round_trip(self):
        state = new_state()
        payload = AzulSintraGame.serialize(state)
        restored = AzulSintraGame.deserialize(copy.deepcopy(payload))
        self.assertEqual(restored, state)

    def test_schemas(self):
        self.assertEqual(ACTION_SCHEMA["type"], "object")
        self.assertEqual(len(ACTION_SCHEMA["oneOf"]), 5)
        self.assertEqual(CONFIG_SCHEMA["properties"]["board_side"]["enum"], ["A", "B"])


if __name__ == "__main__":
    unittest.main()
