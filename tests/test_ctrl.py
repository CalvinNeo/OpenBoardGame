import unittest

from game.ctrl import (
    ACTION_SCHEMA, BLOCKS_PER_COLOR, COLORS, CONFIG_SCHEMA, CtrlGame, DIRS, DOWN, PATH_LENGTH,
    TURNS_PER_COLOR, UP, VIEWS, legal_flags, legal_paths, visible_faces,
)


def players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index, "is_bot": False}
            for index in range(count)]


def fresh(count=4):
    return CtrlGame.init_game({}, players(count))


def put(state, color, *cells):
    for cell in cells:
        state["blocks"][f"{cell[0]},{cell[1]},{cell[2]}"] = color


def strip(state):
    """Remove the starting blocks so a test can build its own battlefield."""
    state["blocks"] = {}
    for color in state["turn_order"]:
        state["flags"][color] = None
        state["start_blocks"][color] = [-9, -9, -9]
        state["opened"][color] = True
    return state


def path_set(state, color):
    return set(legal_paths(state, color))


def _add(first, second):
    return (first[0] + second[0], first[1] + second[1], first[2] + second[2])


def _is_core(cell):
    return all(0 <= value < 3 for value in cell)


class SetupTests(unittest.TestCase):
    def test_four_players_start_bottom_centre_of_each_side(self):
        state = fresh(4)
        self.assertEqual(state["turn_order"], ["yellow", "green", "blue", "pink"])
        self.assertEqual(state["start_blocks"], {"yellow": [1, 0, 3], "green": [3, 0, 1], "blue": [1, 0, -1], "pink": [-1, 0, 1]})
        self.assertEqual(state["current"], "yellow")
        self.assertEqual(state["phase"], "place")
        self.assertEqual(state["remaining"]["yellow"], BLOCKS_PER_COLOR - 1)
        # The first player takes its flag off as step one of its turn.
        self.assertIsNone(state["flags"]["yellow"])
        self.assertEqual(state["flags"]["green"], {"cell": [3, 0, 1], "dir": UP})

    def test_three_players_leave_the_back_face_empty(self):
        state = fresh(3)
        self.assertEqual(state["turn_order"], ["yellow", "green", "pink"])
        self.assertEqual(state["start_blocks"], {"yellow": [1, 0, 3], "green": [3, 0, 0], "pink": [-1, 0, 0]})
        self.assertEqual(set(state["blocks"].values()), {"yellow", "green", "pink"})

    def test_two_players_control_two_colours_each_and_choose_in_secret(self):
        state = fresh(2)
        self.assertEqual(state["owners"], {"yellow": "p0", "green": "p1", "blue": "p0", "pink": "p1"})
        self.assertEqual(state["phase"], "choose_color")
        self.assertIsNone(state["current"])
        self.assertEqual(CtrlGame.get_legal_actions(state, "p0"), ["choose_color"])
        self.assertEqual(CtrlGame.get_legal_actions(state, "nobody"), [])

    def test_player_count_and_config_are_validated(self):
        with self.assertRaises(ValueError):
            CtrlGame.init_game({}, players(1))
        with self.assertRaises(ValueError):
            CtrlGame.init_game({}, players(5))
        with self.assertRaises(ValueError):
            CtrlGame.init_game({"seed": 1}, players(3))
        self.assertEqual(CONFIG_SCHEMA["additionalProperties"], False)
        self.assertIn("place", ACTION_SCHEMA["properties"]["type"]["enum"])


class PathTests(unittest.TestCase):
    def test_first_block_touches_your_own_block_and_avoids_starting_blocks(self):
        state = fresh(4)
        paths = legal_paths(state, "yellow")
        self.assertTrue(paths)
        starts = {_add((1, 0, 3), side) for side in DIRS}
        for path in paths:
            self.assertIn(path[0], starts)
            self.assertEqual(len(set(path)), PATH_LENGTH)
            for cell in path:
                for side in DIRS:
                    self.assertNotIn(_add(cell, side), {(3, 0, 1), (1, 0, -1), (-1, 0, 1)})

    def test_opening_paths_follow_the_rulebook_illustrations(self):
        paths = path_set(fresh(4), "yellow")
        # Up the front face, then roll over the top edge onto the top face.
        self.assertIn(((1, 1, 3), (1, 2, 3), (1, 3, 2)), paths)
        # Continuing straight past the edge would leave the battlefield.
        self.assertNotIn(((1, 1, 3), (1, 2, 3), (1, 3, 3)), paths)
        self.assertIn(((0, 0, 3), (0, 1, 3), (0, 2, 3)), paths)
        self.assertIn(((2, 0, 3), (2, 1, 3), (2, 2, 3)), paths)
        # Around the starting block and over the top of it.
        self.assertIn(((0, 0, 3), (1, 1, 3), (2, 0, 3)), paths)
        for path in paths:
            for cell in path:
                self.assertGreaterEqual(cell[1], 0)

    def test_first_turn_rule_keeps_paths_off_the_opponents_starting_blocks(self):
        # Round the front-right corner of the cube ends next to green's block in a
        # four-player game, so the first turn may not take it.
        corner = ((1, 0, 4), (2, 0, 3), (3, 0, 2))
        self.assertNotIn(corner, path_set(fresh(4), "yellow"))
        # With three players green starts on the back column of the right face.
        self.assertIn(corner, path_set(fresh(3), "yellow"))

    def test_roll_over_an_edge_turns_the_path_down_the_next_face(self):
        state = strip(fresh(4))
        put(state, "yellow", (1, 3, 0))
        paths = path_set(state, "yellow")
        self.assertIn(((2, 3, 0), (3, 2, 0), (3, 1, 0)), paths)
        self.assertIn(((0, 3, 0), (1, 4, 0), (2, 3, 0)), paths)

    def test_one_block_edge_is_a_step_down_that_keeps_its_heading(self):
        # A floor at y = 2 ends at x = 4 and a lower floor at y = 0 starts at x = 5.
        state = strip(fresh(4))
        put(state, "yellow", (3, 2, 0), (4, 1, 0), (5, 0, 0), (6, 0, 0))
        paths = path_set(state, "yellow")
        self.assertIn(((4, 2, 0), (5, 1, 0), (6, 1, 0)), paths)
        # Without the block under the lower step it is an edge, so the path rolls down.
        state = strip(fresh(4))
        put(state, "yellow", (3, 2, 0), (4, 1, 0), (6, 0, 0))
        paths = path_set(state, "yellow")
        self.assertIn(((4, 2, 0), (5, 1, 0), (4, 0, 0)), paths)
        self.assertNotIn(((4, 2, 0), (5, 1, 0), (6, 1, 0)), paths)

    def test_one_block_wall_is_a_step_up(self):
        state = strip(fresh(4))
        put(state, "yellow", (3, 2, 0), (4, 1, 0), (5, 1, 0))
        put(state, "green", (6, 2, 0))
        self.assertIn(((4, 2, 0), (5, 2, 0), (6, 3, 0)), path_set(state, "yellow"))

    def test_taller_wall_is_climbed_then_rolled_over(self):
        state = strip(fresh(4))
        put(state, "yellow", (4, 2, 0), (5, 1, 0))
        put(state, "green", (6, 2, 0), (6, 3, 0))
        paths = path_set(state, "yellow")
        self.assertIn(((5, 2, 0), (5, 3, 0), (6, 4, 0)), paths)
        # A two-high wall is not a step up.
        self.assertNotIn(((5, 2, 0), (6, 3, 0), (7, 2, 0)), paths)

    def test_table_stops_a_path_but_the_last_block_may_rest_on_it(self):
        state = strip(fresh(4))
        put(state, "yellow", (3, 2, 1))
        paths = path_set(state, "yellow")
        self.assertIn(((4, 2, 1), (3, 1, 1), (3, 0, 1)), paths)
        self.assertIn(((3, 2, 2), (3, 1, 2), (3, 0, 2)), paths)
        self.assertFalse([path for path in paths if any(cell[1] < 0 for cell in path)])
        self.assertFalse([path for path in paths if path[1][1] == 0])

    def test_first_block_may_hang_in_the_air_but_the_path_may_not_leave_the_surface(self):
        state = strip(fresh(4))
        put(state, "yellow", (3, 2, 1))
        paths = path_set(state, "yellow")
        self.assertIn(((4, 2, 1), (3, 1, 1), (3, 0, 1)), paths)
        self.assertIn(((4, 2, 1), (3, 2, 2), (2, 2, 3)), paths)
        self.assertNotIn(((4, 2, 1), (5, 2, 1), (6, 2, 1)), paths)

    def test_first_turn_rule_only_applies_to_the_first_turn(self):
        state = fresh(4)
        guarded = any(_add(cell, side) in {(3, 0, 1), (1, 0, -1), (-1, 0, 1)}
                      for path in legal_paths(state, "yellow") for cell in path for side in DIRS)
        self.assertFalse(guarded)
        state["opened"]["yellow"] = True
        relaxed = legal_paths(state, "yellow")
        self.assertTrue(any(_add(cell, side) in {(3, 0, 1), (1, 0, -1), (-1, 0, 1)}
                            for path in relaxed for cell in path for side in DIRS))


class FlagTests(unittest.TestCase):
    def test_flag_needs_an_exposed_face_and_never_points_down(self):
        state = fresh(4)
        options = legal_flags(state, "yellow")
        self.assertIn(((1, 0, 3), UP), options)
        self.assertIn(((1, 0, 3), 0), options)
        self.assertFalse([option for option in options if option[1] == DOWN])
        put(state, "green", (2, 0, 3))
        self.assertNotIn(((1, 0, 3), 0), legal_flags(state, "yellow"))
        state["flags"]["green"] = {"cell": [1, 0, 4], "dir": 4}
        self.assertNotIn(((1, 0, 3), 4), legal_flags(state, "yellow"))

    def test_opponent_flag_blocks_its_space(self):
        state = strip(fresh(4))
        put(state, "yellow", (0, 3, 0))
        put(state, "green", (2, 3, 0))
        state["flags"]["green"] = {"cell": [1, 3, 0], "dir": 0}
        self.assertFalse([path for path in legal_paths(state, "yellow") if (1, 3, 0) in path])
        state["flags"]["green"] = None
        self.assertIn(((1, 3, 0), (1, 3, 1), (1, 3, 2)), path_set(state, "yellow"))

    def test_two_player_flags_of_the_same_player_do_not_block_each_other(self):
        state = strip(fresh(2))
        state["secret"] = {"p0": "yellow", "p1": "green"}
        put(state, "yellow", (0, 3, 0))
        put(state, "blue", (2, 3, 0))
        state["flags"]["blue"] = {"cell": [1, 3, 0], "dir": 0}
        self.assertIn(((1, 3, 0), (1, 3, 1), (1, 3, 2)), path_set(state, "yellow"))
        state["flags"]["blue"] = None
        put(state, "green", (2, 3, 0))
        state["flags"]["green"] = {"cell": [1, 3, 0], "dir": 0}
        self.assertFalse([path for path in legal_paths(state, "yellow") if (1, 3, 0) in path])


class ScoringTests(unittest.TestCase):
    def test_faces_count_once_per_view_and_never_from_below(self):
        state = strip(fresh(4))
        put(state, "yellow", (3, 3, 1))
        board = visible_faces(state)
        self.assertEqual(board["totals"]["yellow"], 5)
        self.assertEqual({view: len(faces) for view, faces in board["faces"].items() if faces},
                         {"top": 1, "front": 1, "right": 1, "back": 1, "left": 1})

    def test_covering_a_block_hides_the_faces_behind_it(self):
        state = strip(fresh(4))
        put(state, "yellow", (3, 0, 1))
        self.assertEqual(visible_faces(state)["totals"]["yellow"], 4)  # the core hides its left face
        put(state, "green", (4, 0, 1))
        board = visible_faces(state)
        self.assertEqual(board["views"]["right"], {"yellow": 0, "green": 1, "blue": 0, "pink": 0})
        self.assertEqual(board["totals"]["yellow"], 3)
        self.assertEqual(board["totals"]["green"], 4)

    def test_flag_hides_the_face_behind_it(self):
        state = strip(fresh(4))
        put(state, "yellow", (3, 0, 1), (3, 0, 2))
        put(state, "green", (4, 0, 3))
        self.assertEqual(visible_faces(state)["views"]["right"]["yellow"], 2)
        state["flags"]["green"] = {"cell": [4, 0, 2], "dir": 5}
        board = visible_faces(state)
        self.assertEqual(board["views"]["right"]["yellow"], 1)
        self.assertEqual(board["hidden"]["right"], [[3, 0, 2]])
        self.assertEqual(board["totals"]["yellow"], 5)

    def test_flag_hides_faces_from_other_views_too(self):
        state = strip(fresh(4))
        put(state, "yellow", (4, 0, 1))
        put(state, "green", (3, 1, 1))
        self.assertEqual(visible_faces(state)["views"]["top"]["yellow"], 1)
        state["flags"]["green"] = {"cell": [4, 1, 1], "dir": 0}
        board = visible_faces(state)
        self.assertEqual(board["views"]["top"]["yellow"], 0)
        self.assertEqual(board["hidden"]["top"], [[4, 0, 1]])
        self.assertEqual(board["totals"]["yellow"], 3)


class TurnTests(unittest.TestCase):
    def test_place_then_flag_then_next_colour(self):
        state = fresh(4)
        self.assertEqual(CtrlGame.get_legal_actions(state, "p0"), ["place"])
        self.assertEqual(CtrlGame.get_legal_actions(state, "p1"), [])
        events, error = CtrlGame.apply_action(state, "p0", {"type": "place", "step": 0, "cells": [[1, 1, 3], [1, 2, 3], [1, 3, 2]]})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "flag")
        self.assertIsNone(state["flags"]["yellow"])
        self.assertEqual(state["remaining"]["yellow"], BLOCKS_PER_COLOR - 1 - PATH_LENGTH)
        self.assertEqual(CtrlGame.get_legal_actions(state, "p0"), ["flag"])
        events, error = CtrlGame.apply_action(state, "p0", {"type": "flag", "step": 1, "cell": [1, 3, 2], "dir": 0})
        self.assertIsNone(error)
        self.assertEqual(state["current"], "green")
        self.assertEqual(state["phase"], "place")
        self.assertIsNone(state["flags"]["green"])
        self.assertEqual(state["turns_taken"]["yellow"], 1)
        self.assertEqual(state["round"], 1)
        self.assertEqual(state["step"], 2)
        self.assertEqual(state["flags"]["yellow"], {"cell": [1, 3, 2], "dir": 0})

    def test_rejects_illegal_paths_stale_steps_and_wrong_players(self):
        state = fresh(4)
        self.assertEqual(CtrlGame.apply_action(state, "p0", {"type": "place", "step": 0, "cells": [[0, 0, 3], [0, 1, 3], [0, 2, 4]]})[1],
                         "That path is not legal")
        self.assertEqual(CtrlGame.apply_action(state, "p0", {"type": "place", "step": 3, "cells": [[0, 0, 3], [0, 1, 3], [0, 2, 3]]})[1],
                         "This decision is no longer available")
        self.assertEqual(CtrlGame.apply_action(state, "p1", {"type": "place", "step": 0, "cells": [[0, 0, 3], [0, 1, 3], [0, 2, 3]]})[1],
                         "This decision is no longer available")
        self.assertEqual(CtrlGame.apply_action(state, "p0", {"type": "flag", "step": 0, "cell": [1, 0, 3], "dir": 0})[1],
                         "This decision is no longer available")
        self.assertEqual(CtrlGame.apply_action(state, "p0", {"type": "place", "step": 0, "cells": [[0, 0, 3], [0, 1, 3]]})[1], "Invalid action")
        self.assertEqual(CtrlGame.apply_action(state, "p0", {"type": "place", "step": 0, "cells": [[0, 0, 3], [0, 1, 3], [0, 2, 3]], "dir": 0})[1],
                         "Invalid action fields")
        self.assertEqual(state["step"], 0)
        self.assertEqual(len(state["blocks"]), 4)

    def test_pass_is_only_offered_when_no_path_exists(self):
        state = strip(fresh(4))
        put(state, "yellow", (0, 3, 0))
        for side in DIRS:
            neighbour = _add((0, 3, 0), side)
            if not _is_core(neighbour):
                put(state, "green", neighbour)
        self.assertEqual(CtrlGame.get_legal_actions(state, "p0"), ["pass"])
        self.assertEqual(CtrlGame.apply_action(state, "p0", {"type": "place", "step": 0, "cells": [[1, 3, 0], [1, 3, 1], [1, 3, 2]]})[1],
                         "This decision is no longer available")
        events, error = CtrlGame.apply_action(state, "p0", {"type": "pass", "step": 0})
        self.assertIsNone(error)
        # Every face of the block is covered, so there is nowhere for the flag either.
        self.assertEqual(state["current"], "green")
        self.assertEqual(state["phase"], "place")
        self.assertEqual(state["turns_taken"]["yellow"], 1)
        self.assertEqual(state["remaining"]["yellow"], BLOCKS_PER_COLOR - 1)

    def test_view_only_exposes_paths_and_flag_options_to_the_active_player(self):
        state = fresh(4)
        mine = CtrlGame.get_public_view(state, "p0")
        theirs = CtrlGame.get_public_view(state, "p1")
        self.assertEqual(len(mine["paths"]), len(legal_paths(state, "yellow")) * 9)
        self.assertEqual(theirs["paths"], [])
        self.assertEqual(theirs["flag_options"], [])
        self.assertEqual(mine["you"], "p0")
        self.assertEqual(mine["current_player"], "p0")
        self.assertTrue(mine["first_turn"])
        self.assertEqual([entry["color"] for entry in mine["colors"]], ["yellow", "green", "blue", "pink"])
        self.assertEqual(mine["players"][1]["colors"], ["green"])
        self.assertEqual(set(mine["live"]), set(COLORS))

    def test_two_player_secret_stays_hidden_until_the_final_review(self):
        state = fresh(2)
        self.assertEqual(CtrlGame.apply_action(state, "p0", {"type": "choose_color", "step": 0, "color": "blue"}), ([], None))
        self.assertEqual(CtrlGame.apply_action(state, "p1", {"type": "choose_color", "step": 1, "color": "green"}), ([], None))
        self.assertEqual(CtrlGame.apply_action(state, "p0", {"type": "choose_color", "step": 2, "color": "yellow"})[1],
                         "This decision is no longer available")
        self.assertEqual(CtrlGame.apply_action(fresh(2), "p0", {"type": "choose_color", "step": 0, "color": "pink"})[1],
                         "Choose one of your own colours")
        self.assertEqual(state["phase"], "place")
        self.assertEqual(state["current"], "yellow")
        self.assertEqual(CtrlGame.get_public_view(state, "p0")["secret"], "blue")
        self.assertEqual(CtrlGame.get_public_view(state, "p1")["secret"], "green")
        self.assertEqual(CtrlGame.get_public_view(state, "p1")["secret_chosen"], ["p0", "p1"])
        self.assertIsNone(CtrlGame.get_public_view(state, "p0")["scores"])
        # Fast-forward to the last flag of the game.
        for color in state["turn_order"]:
            state["turns_taken"][color] = TURNS_PER_COLOR
        state["remaining"] = {color: 0 for color in state["turn_order"]}
        state["current"] = "pink"
        state["phase"] = "flag"
        state["flags"]["pink"] = {"cell": [-1, 0, 1], "dir": UP}
        events, error = CtrlGame.apply_action(state, "p1", {"type": "flag", "step": state["step"], "cell": [-1, 0, 1], "dir": UP})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["scores"]["players"]["p0"]["color"], "blue")
        self.assertEqual(state["scores"]["players"]["p1"]["color"], "green")
        self.assertEqual(set(state["scores"]["views"]), set(VIEWS))
        self.assertEqual(CtrlGame.get_legal_actions(state, "p0"), ["confirm_end"])
        CtrlGame.apply_action(state, "p0", {"type": "confirm_end", "step": state["step"]})
        self.assertFalse(state["game_over"])
        self.assertEqual(CtrlGame.get_legal_actions(state, "p0"), [])
        CtrlGame.apply_action(state, "p1", {"type": "confirm_end", "step": state["step"]})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")


class BotTests(unittest.TestCase):
    def _play(self, count):
        state = CtrlGame.init_game({}, [{"player_id": f"p{index}", "name": f"Bot {index}", "seat": index, "is_bot": True}
                                        for index in range(count)])
        guard = 0
        while not state["game_over"] and guard < 500:
            guard += 1
            moved = False
            for index in range(count):
                player_id = f"p{index}"
                action = CtrlGame.bot_move(state, player_id)
                if not action:
                    continue
                events, error = CtrlGame.apply_action(state, player_id, action)
                self.assertIsNone(error, action)
                moved = True
            self.assertTrue(moved)
        return state

    def test_bots_finish_a_four_player_game(self):
        state = self._play(4)
        self.assertTrue(state["game_over"])
        for color in state["turn_order"]:
            placed = sum(1 for value in state["blocks"].values() if value == color)
            self.assertEqual(placed, BLOCKS_PER_COLOR)
            self.assertEqual(state["turns_taken"][color], TURNS_PER_COLOR)
            self.assertIsNotNone(state["flags"][color])
        self.assertEqual(len(state["scores"]["winners"]), 1)
        self.assertGreater(max(player["total"] for player in state["scores"]["players"].values()), 0)

    def test_bots_finish_a_two_player_game_with_both_colours(self):
        state = self._play(2)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["secret"], {"p0": state["scores"]["players"]["p0"]["color"], "p1": state["scores"]["players"]["p1"]["color"]})
        self.assertIn(state["secret"]["p0"], ("yellow", "blue"))
        self.assertIn(state["secret"]["p1"], ("green", "pink"))
        for color in state["turn_order"]:
            self.assertEqual(sum(1 for value in state["blocks"].values() if value == color), BLOCKS_PER_COLOR)

    def test_state_survives_a_save_round_trip(self):
        state = fresh(4)
        CtrlGame.apply_action(state, "p0", {"type": "place", "step": 0, "cells": [[1, 1, 3], [1, 2, 3], [1, 3, 2]]})
        restored = CtrlGame.deserialize(CtrlGame.serialize(state))
        self.assertEqual(restored, state)
        self.assertIsNot(restored, state)


if __name__ == "__main__":
    unittest.main()
