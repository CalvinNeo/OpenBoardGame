import copy
import json
import random
import unittest
from pathlib import Path
from unittest.mock import patch

from jsonschema import validate

from game.kumata import (
    ACTION_SCHEMA, CLANS, CONFIG_SCHEMA, DOMINOES, GRID, STACKS_PER_PLAYER, TILES, TOTEMS,
    KumataGame as Game, _winners, can_create_stack, legal_moves, placement_error, reserve_dominoes,
)


def make_players(count, bots=True):
    return [
        {"player_id": f"p{index}", "name": f"Player {index + 1}", "seat": index, "is_bot": bots}
        for index in range(count)
    ]


def make_state(count=2, seed=11):
    random.seed(seed)
    return Game.init_game({}, make_players(count))


def flat_board(values, clan="monkey"):
    """A board where every square belongs to one clan, from a 6x6 list of values."""
    return [[{"value": value, "clan": clan} for value in row] for row in values]


def position(stacks, board=None, current="p0", turn_order=("p0", "p1"), totems=None):
    state = make_state(len(turn_order))
    state["board"] = board or flat_board([[1] * GRID for _ in range(GRID)])
    state["stacks"] = [[[] for _ in range(GRID)] for _ in range(GRID)]
    state["dominoes"] = []
    state["last_move"] = None
    state["history"] = []
    state["turn_order"] = list(turn_order)
    state["current_turn"] = current
    for player_id in turn_order:
        state["players"][player_id]["stacks"] = copy.deepcopy(stacks[player_id])
        state["players"][player_id]["placed"] = 0
        state["players"][player_id]["totems"] = (totems or {}).get(player_id, TOTEMS[state["mode"]])
    return state


def place(state, player_id, **action):
    return Game.apply_action(state, player_id, {"type": "place", **action})


class DataTests(unittest.TestCase):
    def test_board_tiles_match_the_published_components(self):
        self.assertEqual(len(TILES["multi"]), 9)
        self.assertEqual(len(TILES["duel"]), 9)
        for tile in TILES["multi"]:
            self.assertEqual(len(tile), 4)
            for value, clan in tile:
                self.assertIn(clan, ("monkey", "snake", "toucan", "tiger"))
                self.assertIn(value, (None, 1, 2, 3))
        for tile in TILES["duel"]:
            self.assertEqual(len(tile), 4)
            for value, clan in tile:
                self.assertIn(clan, ("hippo", "crocodile"))
                self.assertIn(value, (None, 1, 2, 3, 4))
        self.assertEqual(sum(1 for tile in TILES["multi"] for value, _ in tile if value is None), 8)
        self.assertEqual(sum(1 for tile in TILES["duel"] for value, _ in tile if value is None), 8)

    def test_domino_sets_are_symmetric_and_complete(self):
        multi = DOMINOES["multi"]
        duel = DOMINOES["duel"]
        self.assertEqual(len(multi), 10)
        self.assertEqual(len(duel), 15)
        self.assertEqual({tuple(sorted(pair, key=lambda value: (value is None, value))) for pair in multi},
                         {(1, 1), (1, 2), (1, 3), (2, 2), (2, 3), (3, 3), (1, None), (2, None), (3, None), (None, None)})
        self.assertEqual({tuple(sorted(pair, key=lambda value: (value is None, value))) for pair in duel},
                         {(1, 1), (1, 2), (1, 3), (1, 4), (2, 2), (2, 3), (2, 4), (3, 3), (3, 4), (4, 4),
                          (1, None), (2, None), (3, None), (4, None), (None, None)})
        for value in (1, 2, 3):
            self.assertEqual(sum(1 for pair in multi for half in pair if half == value), 5)
        for value in (1, 2, 3, 4):
            self.assertEqual(sum(1 for pair in duel for half in pair if half == value), 6)

    def test_asset_file_is_the_only_data_source(self):
        path = Path(__file__).resolve().parents[1] / "game" / "assets" / "kumata.json"
        payload = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(payload["tiles"]["multi"], TILES["multi"])
        self.assertEqual(set(payload["clans"]["multi"][0]), {"id", "name", "color", "symbol"})
        self.assertEqual(set(CLANS), {"monkey", "snake", "toucan", "tiger", "hippo", "crocodile"})


class SetupTests(unittest.TestCase):
    def test_two_players_use_the_duel_side(self):
        state = make_state(2)
        self.assertEqual(state["mode"], "duel")
        self.assertEqual({player["clan"] for player in state["players"].values()}, {"hippo", "crocodile"})
        for player in state["players"].values():
            self.assertEqual(len(player["stacks"]), STACKS_PER_PLAYER["duel"])
            self.assertEqual([len(stack) for stack in player["stacks"]], [5, 5, 5])
            self.assertEqual(player["totems"], 2)

    def test_three_and_four_players_use_the_multiplayer_side(self):
        for count, clans in ((3, 3), (4, 4)):
            with self.subTest(count=count):
                state = make_state(count)
                self.assertEqual(state["mode"], "multi")
                self.assertEqual(len({player["clan"] for player in state["players"].values()}), clans)
                for player in state["players"].values():
                    self.assertEqual([len(stack) for stack in player["stacks"]], [5, 5])
                    self.assertEqual(player["totems"], 1)

    def test_board_is_a_permutation_of_the_nine_tiles(self):
        for count in (2, 3, 4):
            with self.subTest(count=count):
                state = make_state(count)
                self.assertEqual(sorted(state["tiles"]), list(range(9)))
                self.assertEqual(len(state["board"]), GRID)
                self.assertTrue(all(len(row) == GRID for row in state["board"]))
                seen = []
                for tile_row in range(3):
                    for tile_col in range(3):
                        tile = state["tiles"][tile_row * 3 + tile_col]
                        seen.append([
                            (state["board"][tile_row * 2][tile_col * 2]["value"],
                             state["board"][tile_row * 2][tile_col * 2]["clan"]),
                            (state["board"][tile_row * 2][tile_col * 2 + 1]["value"],
                             state["board"][tile_row * 2][tile_col * 2 + 1]["clan"]),
                            (state["board"][tile_row * 2 + 1][tile_col * 2]["value"],
                             state["board"][tile_row * 2 + 1][tile_col * 2]["clan"]),
                            (state["board"][tile_row * 2 + 1][tile_col * 2 + 1]["value"],
                             state["board"][tile_row * 2 + 1][tile_col * 2 + 1]["clan"]),
                        ])
                expected = [[(value, clan) for value, clan in tile] for tile in TILES[state["mode"]]]
                self.assertCountEqual(seen, expected)

    def test_first_player_has_the_highest_total_on_top_of_the_stacks(self):
        captured = {}

        def choose(options):
            captured["options"] = list(options)
            return options[0]

        with patch("game.kumata.random.choice", side_effect=choose):
            state = make_state(4, seed=3)
        totals = {
            player_id: sum(value or 0 for pair in reserve_dominoes(state, player_id) for value in pair)
            for player_id in state["turn_order"]
        }
        best = max(totals.values())
        self.assertEqual(set(captured["options"]), {player_id for player_id, total in totals.items() if total == best})
        self.assertEqual(totals[state["current_turn"]], best)
        self.assertEqual(state["turn_order"][0], state["current_turn"])
        self.assertEqual(len(state["turn_order"]), 4)

    def test_player_count_is_validated(self):
        for count in (1, 5):
            with self.subTest(count=count):
                with self.assertRaises(ValueError):
                    Game.init_game({}, make_players(count))
        with self.assertRaises(ValueError):
            Game.init_game({"seed": 1}, make_players(2))


class PlacementTests(unittest.TestCase):
    def setUp(self):
        self.board = flat_board([
            [1, 2, 3, 1, 2, 3],
            [2, 3, 1, 2, 3, 1],
            [3, 1, 2, 3, 1, 2],
            [1, 2, 3, 1, 2, 3],
            [2, 3, 1, 2, 3, 1],
            [3, 1, 2, 3, 1, 2],
        ])

    def test_level_one_requires_matching_values(self):
        state = position({"p0": [[[1, 2]]], "p1": [[[1, 1]]]}, self.board)
        events, error = place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False)
        self.assertIsNone(error)
        self.assertEqual(len(state["dominoes"]), 1)
        self.assertEqual(state["dominoes"][0]["level"], 1)
        self.assertEqual(state["stacks"][0][0], [0])
        self.assertEqual(state["stacks"][0][1], [0])
        self.assertEqual(state["players"]["p0"]["stacks"], [[]])

        state = position({"p0": [[[1, 2]]], "p1": [[[1, 1]]]}, self.board)
        _, error = place(state, "p0", stack=0, row=0, col=1, orientation="h", flip=False)
        self.assertEqual(error, "Each half must cover a matching value.")
        _, error = place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=True)
        self.assertEqual(error, "Each half must cover a matching value.")

        swapped = flat_board([[2, 1, 1, 1, 1, 1]] + [[1] * GRID for _ in range(GRID - 1)])
        state = position({"p0": [[[1, 2]]], "p1": [[[1, 1]]]}, swapped)
        _, error = place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=True)
        self.assertIsNone(error)
        self.assertEqual(state["dominoes"][0]["values"], [2, 1])

    def test_blank_halves_are_wild_in_both_directions(self):
        state = position({"p0": [[[None, 3]]], "p1": [[[1, 1]]]}, self.board)
        _, error = place(state, "p0", stack=0, row=1, col=0, orientation="h", flip=False)
        self.assertIsNone(error)
        self.assertEqual(state["dominoes"][0]["values"], [None, 3])

        blank_square = flat_board([[None] * GRID for _ in range(GRID)])
        state = position({"p0": [[[3, 3]]], "p1": [[[1, 1]]]}, blank_square)
        _, error = place(state, "p0", stack=0, row=2, col=2, orientation="v", flip=False)
        self.assertIsNone(error)

    def test_domino_must_stay_on_the_board(self):
        state = position({"p0": [[[1, 1]]], "p1": [[[1, 1]]]}, self.board)
        for action in ({"row": 0, "col": 5, "orientation": "h"}, {"row": 5, "col": 0, "orientation": "v"}):
            with self.subTest(action=action):
                _, error = place(state, "p0", stack=0, flip=False, **action)
                self.assertEqual(error, "The domino must lie on the board.")

    def test_stacking_needs_two_different_dominoes_at_the_same_height(self):
        state = position({"p0": [[[1, 2]], [[1, 2]]], "p1": [[[2, 3]], [[2, 3]]]}, self.board)
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False)[1])
        self.assertIsNone(place(state, "p1", stack=0, row=1, col=0, orientation="h", flip=False)[1])
        # (0,0)+(0,1) is one domino, so it can never be covered by a single new domino.
        _, error = place(state, "p0", stack=1, row=0, col=0, orientation="h", flip=False)
        self.assertEqual(error, "A domino can never cover a single domino below it.")
        # (0,0) and (1,0) belong to different dominoes at the same height.
        _, error = place(state, "p0", stack=1, row=0, col=0, orientation="v", flip=False)
        self.assertIsNone(error)
        self.assertEqual(state["dominoes"][-1]["level"], 2)

    def test_stacking_rejects_uneven_support(self):
        state = position({"p0": [[[1, 2]], [[1, 2]]], "p1": [[[2, 3]], [[2, 3]], [[2, 3]]]}, self.board)
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False)[1])
        self.assertIsNone(place(state, "p1", stack=0, row=1, col=0, orientation="h", flip=False)[1])
        self.assertIsNone(place(state, "p0", stack=1, row=0, col=0, orientation="v", flip=False)[1])
        # (0,1) rests at level 1 while (0,2) is still a bare square.
        _, error = place(state, "p1", stack=1, row=0, col=1, orientation="h", flip=False)
        self.assertEqual(error, "Both halves must rest at the same height.")

    def test_totem_locks_both_halves(self):
        state = position({"p0": [[[1, 2]], [[1, 2]]], "p1": [[[2, 3]], [[2, 3]]]}, self.board)
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False, totem=True)[1])
        self.assertEqual(state["players"]["p0"]["totems"], TOTEMS[state["mode"]] - 1)
        self.assertIsNone(place(state, "p1", stack=0, row=1, col=0, orientation="h", flip=False)[1])
        _, error = place(state, "p0", stack=1, row=0, col=0, orientation="v", flip=False)
        self.assertEqual(error, "A domino protected by a totem cannot be covered.")
        _, error = place(state, "p0", stack=1, row=0, col=1, orientation="v", flip=False)
        self.assertEqual(error, "A domino protected by a totem cannot be covered.")

    def test_totem_needs_a_totem_in_reserve(self):
        state = position({"p0": [[[1, 2]]], "p1": [[[1, 1]]]}, self.board, totems={"p0": 0})
        _, error = place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False, totem=True)
        self.assertEqual(error, "You have no totem left.")

    def test_rejected_actions_leave_the_state_untouched(self):
        state = position({"p0": [[[1, 2]]], "p1": [[[1, 1]]]}, self.board)
        before = copy.deepcopy(state)
        for action in (
            {"stack": 0, "row": 0, "col": 1, "orientation": "h", "flip": False},
            {"stack": 1, "row": 0, "col": 0, "orientation": "h", "flip": False},
            {"stack": 0, "row": 0, "col": 0, "orientation": "x", "flip": False},
            {"stack": 0, "row": "0", "col": 0, "orientation": "h", "flip": False},
            {"stack": 0, "row": 0, "col": 0, "orientation": "h", "flip": 1},
        ):
            with self.subTest(action=action):
                events, error = Game.apply_action(state, "p0", {"type": "place", **action})
                self.assertIsNotNone(error)
                self.assertEqual(events, [])
                self.assertEqual(state, before)
        _, error = Game.apply_action(state, "p1", {"type": "place", "stack": 0, "row": 0, "col": 0,
                                                   "orientation": "h", "flip": False})
        self.assertEqual(error, "Not your turn.")

    def test_legal_moves_skip_the_redundant_flip(self):
        state = position({"p0": [[[1, 1]]], "p1": [[[1, 1]]]},
                          flat_board([[1] * GRID for _ in range(GRID)]))
        moves = legal_moves(state, "p0")
        self.assertTrue(moves)
        self.assertTrue(all(move["flip"] is False for move in moves))
        self.assertEqual(legal_moves(state, "p1"), [])


class TurnFlowTests(unittest.TestCase):
    def test_player_must_place_when_a_placement_exists(self):
        board = flat_board([[1] * GRID for _ in range(GRID)])
        state = position({"p0": [[[1, 1]], [[1, 1]]], "p1": [[[1, 1], [3, 3]]]}, board)
        self.assertEqual(Game.get_legal_actions(state, "p0"), ["place"])
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False)[1])
        self.assertEqual(Game.get_legal_actions(state, "p1"), ["new_stack"])
        _, error = Game.apply_action(state, "p1", {"type": "new_stack", "stack": 0})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p1"]["stacks"], [[[1, 1]], [[3, 3]]])
        self.assertEqual(state["current_turn"], "p0")

    def test_new_stack_needs_a_domino_underneath(self):
        board = flat_board([[1] * GRID for _ in range(GRID)])
        state = position({"p0": [[[1, 1]]], "p1": [[[3, 3]]]}, board)
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False)[1])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["result_reason"], "blocked")

        state = position({"p0": [[[1, 1]]], "p1": [[[3, 3], [3, 3]]]}, board)
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False)[1])
        self.assertFalse(state["game_over"])
        self.assertTrue(can_create_stack(state, "p1"))
        self.assertEqual(Game.get_legal_actions(state, "p1"), ["new_stack"])
        _, error = Game.apply_action(state, "p1", {"type": "new_stack", "stack": 1})
        self.assertEqual(error, "A new stack needs a domino left underneath.")

    def test_game_ends_when_the_next_player_has_no_reserve(self):
        board = flat_board([[1] * GRID for _ in range(GRID)])
        state = position({"p0": [[[1, 1]]], "p1": [[], []]}, board)
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False)[1])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["result_reason"], "no_reserve")
        self.assertIsNone(state["current_turn"])
        self.assertEqual(state["ended_by"], "p1")
        _, error = Game.apply_action(state, "p0", {"type": "place", "stack": 0, "row": 2, "col": 2,
                                                   "orientation": "h", "flip": False})
        self.assertEqual(error, "Game over.")


class ScoringTests(unittest.TestCase):
    def build(self):
        board = flat_board([
            [1, 2, 3, 1, 2, 3],
            [2, 3, 1, 2, 3, 1],
            [3, 1, 2, 3, 1, 2],
            [1, 2, 3, 1, 2, 3],
            [2, 3, 1, 2, 3, 1],
            [3, 1, 2, 3, 1, 2],
        ])
        state = position({"p0": [[[1, 2]]], "p1": [[[2, 3]]]}, board, totems={"p0": 1, "p1": 1})
        state["players"]["p0"]["clan"] = "monkey"
        state["players"]["p1"]["clan"] = "snake"
        return state

    def test_scores_add_up_every_visible_source(self):
        state = self.build()
        # p0 plays 1|2 on the top row and locks it with the totem.
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False, totem=True)[1])
        # p1 answers on the second row, which empties their reserve and ends the game.
        self.assertIsNone(place(state, "p1", stack=0, row=1, col=0, orientation="h", flip=False)[1])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["result_reason"], "no_reserve")
        scores = state["scores"]
        self.assertEqual(scores["p0"]["play"], 3)
        self.assertEqual(scores["p0"]["totem"], 1)
        self.assertEqual(scores["p0"]["penalty"], 0)
        self.assertEqual(scores["p0"]["reserve"], 0)
        # Monkey squares still visible: (0,2)=3 plus the other uncovered monkey squares.
        visible_monkey = sum(
            square["value"] for row in state["board"] for square in row
            if square["clan"] == "monkey" and square["value"] is not None
        )
        covered = sum(
            state["board"][row][col]["value"]
            for row in range(GRID) for col in range(GRID)
            if state["stacks"][row][col]
            and state["board"][row][col]["clan"] == "monkey"
            and state["board"][row][col]["value"] is not None
        )
        self.assertEqual(scores["p0"]["board"], visible_monkey - covered)
        self.assertEqual(
            scores["p0"]["total"],
            scores["p0"]["board"] + scores["p0"]["play"] + scores["p0"]["reserve"]
            + scores["p0"]["totem"] + scores["p0"]["penalty"],
        )
        self.assertEqual(scores["p1"]["penalty"], -1)
        self.assertEqual(scores["p1"]["play"], 5)
        best = max(entry["total"] for entry in scores.values())
        self.assertEqual([player_id for player_id in state["turn_order"] if scores[player_id]["total"] == best],
                         state["winner"])

    def test_unplaced_totem_costs_a_point(self):
        board = flat_board([[1] * GRID for _ in range(GRID)])
        state = position({"p0": [[[1, 1]]], "p1": [[[3, 3]]]}, board)
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False)[1])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["scores"]["p0"]["penalty"], -TOTEMS[state["mode"]])
        self.assertEqual(state["scores"]["p0"]["totem"], 0)

    def test_tie_is_broken_by_totem_height_then_shared(self):
        board = flat_board([[1] * GRID for _ in range(GRID)])
        state = position({"p0": [[[1, 1]]], "p1": [[[1, 1]]]}, board)
        state["dominoes"] = [
            {"id": 0, "owner": "p0", "values": [1, 1], "cells": [[0, 0], [0, 1]], "level": 2,
             "totem": True, "turn": 1},
            {"id": 1, "owner": "p1", "values": [1, 1], "cells": [[1, 0], [1, 1]], "level": 1,
             "totem": True, "turn": 2},
        ]
        state["scores"] = {
            player_id: {"board": 0, "play": 2, "reserve": 0, "totem": 1, "penalty": 0, "total": 3}
            for player_id in state["turn_order"]
        }
        self.assertEqual(_winners(state), ["p0"])
        state["dominoes"][0]["level"] = 1
        self.assertEqual(_winners(state), ["p0", "p1"])


class ViewTests(unittest.TestCase):
    def test_view_only_exposes_the_visible_top_of_each_stack(self):
        state = make_state(2)
        view = Game.get_public_view(state, state["current_turn"])
        self.assertEqual(view["you"], state["current_turn"])
        self.assertEqual(view["mode"], "duel")
        self.assertEqual(len(view["board"]), GRID)
        for line in view["board"]:
            for cell in line:
                self.assertEqual(len(cell["stack"]), cell["level"])
                for entry in cell["stack"]:
                    self.assertEqual(set(entry), {"value", "clan", "owner", "totem"})
        for player in view["players"]:
            self.assertEqual(len(player["stacks"]), STACKS_PER_PLAYER[state["mode"]])
            for stack in player["stacks"]:
                self.assertEqual(set(stack), {"count", "top"})
                self.assertEqual(len(stack["top"]), 2)
        self.assertEqual(len(view["legal_moves"]), len(legal_moves(state, state["current_turn"])))
        self.assertEqual(view["legal_actions"], ["place"])
        self.assertEqual(Game.get_public_view(state, "p0" if state["current_turn"] != "p0" else "p1")["legal_actions"], [])
        self.assertEqual(sum(stack["count"] for stack in view["players"][0]["stacks"]),
                         len(DOMINOES[state["mode"]]))
        self.assertEqual(view["players"][0]["totems"], TOTEMS[state["mode"]])
        self.assertEqual(view["clans"], CLANS)

    def test_action_schema_accepts_only_the_three_action_shapes(self):
        validate({"type": "place", "stack": 0, "row": 0, "col": 0, "orientation": "h", "flip": False, "totem": True},
                 ACTION_SCHEMA)
        validate({"type": "place", "stack": 0, "row": 5, "col": 5, "orientation": "v", "flip": True}, ACTION_SCHEMA)
        validate({"type": "new_stack", "stack": 1}, ACTION_SCHEMA)
        validate({"type": "play_again"}, ACTION_SCHEMA)
        validate({}, CONFIG_SCHEMA)
        for bad in (
            {"type": "place", "stack": 0, "row": 0, "col": 0, "orientation": "x", "flip": False},
            {"type": "place", "stack": 0, "row": 6, "col": 0, "orientation": "h", "flip": False},
            {"type": "place", "stack": 0, "row": 0, "col": 0, "orientation": "h"},
            {"type": "new_stack"},
            {"type": "pass"},
        ):
            with self.subTest(action=bad):
                with self.assertRaises(Exception):
                    validate(bad, ACTION_SCHEMA)


class RematchTests(unittest.TestCase):
    def test_everyone_confirms_before_a_rematch(self):
        players = make_players(3, bots=False)
        random.seed(5)
        state = Game.init_game({}, players)
        state["game_over"] = True
        state["phase"] = "game_over"
        state["current_turn"] = None
        state["scores"] = {player_id: {"board": 0, "play": 0, "reserve": 0, "totem": 0, "penalty": 0, "total": 0}
                           for player_id in state["turn_order"]}
        state["rematch_ready"] = []
        self.assertEqual(Game.get_legal_actions(state, "p0"), ["play_again"])
        events, error = Game.apply_action(state, "p0", {"type": "play_again"})
        self.assertIsNone(error)
        self.assertEqual(state["rematch_ready"], ["p0"])
        self.assertEqual(Game.get_legal_actions(state, "p0"), [])
        self.assertIsNone(Game.apply_action(state, "p1", {"type": "play_again"})[1])
        self.assertTrue(state["game_over"])
        events, error = Game.apply_action(state, "p2", {"type": "play_again"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(sorted(state["turn_order"]), sorted(state["player_meta"]))
        self.assertTrue(any(event["type"] == "kumata:rematch" for event in events))

    def test_bots_confirm_on_their_own(self):
        random.seed(9)
        state = Game.init_game({}, make_players(2))
        state["game_over"] = True
        state["rematch_ready"] = []
        self.assertEqual(Game.bot_move(state, "p0"), {"type": "play_again"})
        state["rematch_ready"] = ["p0"]
        self.assertIsNone(Game.bot_move(state, "p0"))


class BotTests(unittest.TestCase):
    def play_out(self, count, seed):
        random.seed(seed)
        state = Game.init_game({}, make_players(count))
        guard = 0
        while not state["game_over"]:
            guard += 1
            self.assertLess(guard, 400, "game did not terminate")
            player_id = state["current_turn"]
            action = Game.bot_move(state, player_id)
            self.assertIsNotNone(action)
            self.assertIn(action["type"], Game.get_legal_actions(state, player_id))
            if action["type"] == "place":
                self.assertIn(
                    {key: value for key, value in action.items() if key != "totem"},
                    legal_moves(state, player_id),
                )
            events, error = Game.apply_action(state, player_id, action)
            self.assertIsNone(error)
            self.assertTrue(events)
        return state

    def test_bots_finish_games_for_every_player_count(self):
        for count in (2, 3, 4):
            for seed in (1, 2, 3):
                with self.subTest(count=count, seed=seed):
                    state = self.play_out(count, seed)
                    self.assertTrue(state["winner"])
                    self.assertIn(state["result_reason"], ("blocked", "no_reserve"))
                    totals = {player_id: entry["total"] for player_id, entry in state["scores"].items()}
                    best = max(totals.values())
                    for player_id in state["winner"]:
                        self.assertEqual(totals[player_id], best)
                    for player in state["players"].values():
                        self.assertEqual(sum(len(stack) for stack in player["stacks"]) + player["placed"],
                                         len(DOMINOES[state["mode"]]))

    def test_bot_prefers_covering_an_opponent_over_its_own_square(self):
        board = flat_board([
            [3, 3, 1, 1, 1, 1],
            [1, 1, 1, 1, 1, 1],
            [1, 1, 1, 1, 1, 1],
            [1, 1, 1, 1, 1, 1],
            [1, 1, 1, 1, 1, 1],
            [1, 1, 1, 1, 1, 1],
        ])
        state = position({"p0": [[[3, 3]]], "p1": [[[1, 1]]]}, board)
        state["players"]["p0"]["clan"] = "monkey"
        state["players"]["p1"]["clan"] = "snake"
        board[0][0]["clan"] = "snake"
        action = Game.bot_move(state, "p0")
        self.assertEqual((action["row"], action["col"], action["orientation"]), (0, 0, "h"))

    def test_bot_opens_the_stack_that_reveals_the_most_options(self):
        board = flat_board([[1] * GRID for _ in range(GRID)])
        state = position({"p0": [[[1, 1]]], "p1": [[[1, 1], [3, 3]], [[3, 3], [3, 3]]]}, board)
        self.assertIsNone(place(state, "p0", stack=0, row=0, col=0, orientation="h", flip=False)[1])
        self.assertEqual(Game.get_legal_actions(state, "p1"), ["new_stack"])
        action = Game.bot_move(state, "p1")
        self.assertEqual(action, {"type": "new_stack", "stack": 0})


if __name__ == "__main__":
    unittest.main()
