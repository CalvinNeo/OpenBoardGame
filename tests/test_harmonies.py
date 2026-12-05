import asyncio
import copy
import json
import tempfile
import unittest
from collections import Counter
from unittest.mock import AsyncMock, patch

from jsonschema import Draft7Validator

from game import get_game
from game.harmonies import (
    ACTION_SCHEMA, CARDS, CATALOG, CONFIG_SCHEMA, HarmoniesGame,
    board_coordinates, board_neighbors, can_place_token, habitat_patterns,
    legal_habitats, river_length, score_landscape, score_player, stack_kind,
)


def make_game(count=2, side="A", spirits=False, seed=17):
    return HarmoniesGame.init_game({"seed": seed, "side": side, "nature_spirits": spirits}, [
        {"player_id": f"user{index}", "name": ["Alice", "Bob", "Carol", "Daria"][index], "seat": index}
        for index in range(count)
    ])


def empty_board(side="A"):
    return [{"stack": [], "animal": None} for unused in board_coordinates(side)]


def put(board, side, coordinate, stack):
    index = board_coordinates(side).index(tuple(coordinate))
    board[index]["stack"] = list(stack)
    return index


def apply(state, player="user0", kind="end_turn", **fields):
    return HarmoniesGame.apply_action(state, player, {"type": kind, "step": state["step"], **fields})


def finish_tokens(state, player="user0"):
    if not state["turn"]["tokens_taken"]:
        events, error = apply(state, player, "take_tokens", slot=next(index for index, group in enumerate(state["market"]) if len(group) == 3))
        assert error is None, error
    while state["turn"]["hand"]:
        token = state["turn"]["hand"][0]
        cell = next(index for index in range(len(state["players"][player]["board"])) if can_place_token(state["players"][player]["board"], index, token))
        events, error = apply(state, player, "place_token", token=token, cell=cell)
        assert error is None, error


class HarmoniesSetupTests(unittest.TestCase):
    def test_registered_base_game(self):
        definition = get_game("harmonies")
        self.assertEqual((definition.min_players, definition.max_players, definition.name_zh), (1, 4, "自然和弦"))
        self.assertIs(definition.module, HarmoniesGame)

    def test_physical_token_counts_and_unique_cards(self):
        state = make_game()
        supply = Counter(state["bag"])
        for group in state["market"]:
            supply.update(group)
        self.assertEqual(supply, Counter({token: entry["count"] for token, entry in CATALOG["tokens"].items()}))
        self.assertEqual(sum(supply.values()), 120)
        self.assertEqual(len(CATALOG["animals"]), 32)
        self.assertEqual(len(CATALOG["spirits"]), 10)
        self.assertEqual(len(CARDS), 42)
        self.assertEqual(len(set(state["deck"] + state["card_market"])), 32)

    def test_board_geometry_and_bidirectional_edges(self):
        for side, size in (("A", 23), ("B", 25)):
            self.assertEqual(len(board_coordinates(side)), size)
            self.assertEqual(len(set(board_coordinates(side))), size)
            neighbors = board_neighbors(side)
            for cell, adjacent in enumerate(neighbors):
                self.assertLessEqual(len(adjacent), 6)
                for other in adjacent:
                    self.assertIn(cell, neighbors[other])

    def test_solo_and_multiplayer_markets(self):
        for count in (1, 2, 3, 4):
            state = make_game(count)
            self.assertEqual(len(state["market"]), 3 if count == 1 else 5)
            self.assertEqual(len(state["card_market"]), len(state["market"]))
            self.assertTrue(all(len(group) == 3 for group in state["market"]))

    def test_seed_and_seat_order(self):
        self.assertEqual(make_game(), make_game())
        state = HarmoniesGame.init_game({}, [{"player_id": "later", "seat": 5}, {"player_id": "first", "seat": 2}])
        self.assertEqual(state["turn_order"], ["first", "later"])

    def test_invalid_configs_and_player_counts(self):
        for config in ([], {"side": "C"}, {"nature_spirits": 1}, {"dlc": True}, {"seed": True}, {"seed": 1.0}):
            with self.subTest(config=config), self.assertRaises(ValueError):
                HarmoniesGame.init_game(config, [{"player_id": "owner"}])
        for members in ([], [{"player_id": "duplicate"}] * 2, [{"player_id": str(index)} for index in range(5)]):
            with self.assertRaises(ValueError):
                HarmoniesGame.init_game({}, members)

    def test_no_dlc_or_extra_mechanical_catalog(self):
        self.assertEqual(set(CATALOG["boards"]), {"A", "B"})
        self.assertTrue(all(len(card["scores"]) in (2, 3, 4, 5) for card in CATALOG["animals"]))
        self.assertEqual(CARDS["fennec"]["scores"], [4, 9, 16])
        self.assertEqual(CARDS["ladybug"]["scores"], [2, 5, 8, 12, 17])
        self.assertEqual(CARDS["bee"]["scores"], [8, 18])
        self.assertTrue(Draft7Validator(CONFIG_SCHEMA).is_valid({}))


class HarmoniesStackTests(unittest.TestCase):
    def test_empty_space_accepts_all_colors(self):
        board = empty_board()
        for token in CATALOG["tokens"]:
            self.assertTrue(can_place_token(board, 0, token))

    def test_every_legal_stack_and_no_extra_layer(self):
        cases = [
            (["gray"], {"gray", "red"}), (["gray", "gray"], {"gray"}), (["gray"] * 3, set()),
            (["brown"], {"brown", "green", "red"}), (["brown", "brown"], {"green"}),
            (["green"], set()), (["brown", "green"], set()), (["brown", "brown", "green"], set()),
            (["red"], {"red"}), (["red", "red"], set()), (["gray", "red"], set()),
            (["brown", "red"], set()), (["blue"], set()), (["yellow"], set()),
        ]
        for stack, allowed in cases:
            board = empty_board()
            board[0]["stack"] = stack
            self.assertEqual({token for token in CATALOG["tokens"] if can_place_token(board, 0, token)}, allowed, stack)

    def test_cube_blocks_every_token(self):
        board = empty_board()
        board[0] = {"stack": ["gray"], "animal": "meerkat"}
        self.assertFalse(any(can_place_token(board, 0, token) for token in CATALOG["tokens"]))

    def test_profiles_distinguish_incomplete_buildings_and_trunks(self):
        self.assertEqual(stack_kind(["red"]), "R")
        self.assertEqual(stack_kind(["brown", "brown"]), "L2")
        self.assertEqual(stack_kind(["brown", "red"]), "B")
        self.assertEqual(stack_kind(["gray", "gray", "red"]), "")


class HarmoniesScoreTests(unittest.TestCase):
    def test_tree_heights_and_bare_wood(self):
        board = empty_board()
        for index, stack in enumerate((["green"], ["brown", "green"], ["brown", "brown", "green"], ["brown"], ["brown", "brown"])):
            board[index]["stack"] = stack
        self.assertEqual(score_landscape(board, "A")["trees"], 11)

    def test_isolated_mountain_zero_and_connected_heights(self):
        board = empty_board()
        put(board, "A", (0, 0), ["gray"] * 3)
        self.assertEqual(score_landscape(board, "A")["mountains"], 0)
        put(board, "A", (0, 1), ["gray"])
        put(board, "A", (0, 2), ["gray"] * 2)
        self.assertEqual(score_landscape(board, "A")["mountains"], 11)

    def test_fields_score_per_group_not_size(self):
        board = empty_board()
        for coordinate in ((0, 0), (0, 1), (0, 2), (0, 3), (4, -2), (4, -1), (4, 2)):
            put(board, "A", coordinate, ["yellow"])
        self.assertEqual(score_landscape(board, "A")["fields"], 10)

    def test_building_uses_three_distinct_top_colors(self):
        board = empty_board()
        anchor = put(board, "A", (2, 1), ["gray", "red"])
        for neighbor, stack in zip(board_neighbors("A")[anchor], (["brown", "green"], ["blue"], ["red"])):
            board[neighbor]["stack"] = stack
        self.assertEqual(score_landscape(board, "A")["buildings"], 5)
        board[board_neighbors("A")[anchor][2]]["stack"] = ["blue"]
        self.assertEqual(score_landscape(board, "A")["buildings"], 0)

    def test_river_official_track_and_extra_tokens(self):
        for length, points in enumerate((0, 0, 2, 5, 8, 11, 15, 19, 23)):
            neighbors = tuple(tuple(other for other in (index - 1, index + 1) if 0 <= other < length) for index in range(length))
            self.assertEqual(river_length(list(range(length)), neighbors), length)
            track = CATALOG["landscape_points"]["river"]
            self.assertEqual(track[length] if length <= 6 else 15 + 4 * (length - 6), points)

    def test_river_branches_use_diameter_not_all_tokens(self):
        board = empty_board()
        origin = board_coordinates("A").index((2, 1))
        for index in [origin, *board_neighbors("A")[origin]]:
            board[index]["stack"] = ["blue"]
        score = score_landscape(board, "A")
        self.assertEqual((score["river_length"], score["water"]), (3, 5))

    def test_river_cycle_takes_shortest_path(self):
        board = empty_board()
        origin = board_coordinates("A").index((2, 1))
        for index in board_neighbors("A")[origin]:
            board[index]["stack"] = ["blue"]
        self.assertEqual(score_landscape(board, "A")["river_length"], 4)

    def test_only_best_river_scores(self):
        board = empty_board()
        for coordinate in ((0, 0), (0, 1), (0, 2), (4, -2), (4, -1)):
            put(board, "A", coordinate, ["blue"])
        self.assertEqual(score_landscape(board, "A")["water"], 5)

    def test_islands_include_empty_spaces(self):
        board = empty_board("B")
        self.assertEqual(score_landscape(board, "B")["water"], 5)
        for index, coordinate in enumerate(board_coordinates("B")):
            if coordinate[0] == 3:
                board[index]["stack"] = ["blue"]
        self.assertEqual((score_landscape(board, "B")["islands"], score_landscape(board, "B")["water"]), (2, 10))

    def test_animal_scores_are_cumulative(self):
        state = make_game()
        player = state["players"]["user0"]
        for count, expected in enumerate((0, 2, 5, 9, 14)):
            player["cards"] = [{"id": "meerkat", "placed": count}]
            score = score_player(player, "A")
            self.assertEqual((score["animals"], score["animal_count"]), (expected, count))


class HarmoniesHabitatTests(unittest.TestCase):
    @staticmethod
    def stack_for(kind):
        return {"W": ["blue"], "F": ["yellow"], "M1": ["gray"], "M2": ["gray"] * 2,
                "M3": ["gray"] * 3, "T1": ["green"], "T2": ["brown", "green"],
                "T3": ["brown", "brown", "green"], "B": ["gray", "red"]}[kind]

    def test_every_card_matches_exact_patterns_on_both_maps(self):
        for side in ("A", "B"):
            for card_id, card in CARDS.items():
                patterns = habitat_patterns(side, card_id)
                self.assertTrue(patterns, card_id)
                for rotation in range(6):
                    selected = next((entry for entry in patterns if entry[1] == rotation), None)
                    if selected is None:
                        continue
                    anchor, facing, cells = selected
                    board = empty_board(side)
                    for cell, entry in zip(cells, card["pattern"]):
                        board[cell]["stack"] = self.stack_for(entry[2])
                    self.assertIn({"cell": anchor, "rotation": facing, "cells": list(cells)}, legal_habitats(board, side, card_id), (side, card_id, rotation))

    def test_tree_height_is_exact(self):
        board = empty_board()
        anchor = put(board, "A", (2, 1), ["gray"])
        put(board, "A", (1, 1), ["brown", "green"])
        self.assertFalse(legal_habitats(board, "A", "bat"))
        put(board, "A", (1, 1), ["brown", "brown", "green"])
        self.assertTrue(any(move["cell"] == anchor for move in legal_habitats(board, "A", "bat")))

    def test_buildings_accept_all_legal_bases(self):
        for base in ("gray", "brown", "red"):
            board = empty_board()
            anchor = put(board, "A", (2, 1), ["blue"])
            put(board, "A", (1, 1), [base, "red"])
            self.assertTrue(any(move["cell"] == anchor for move in legal_habitats(board, "A", "duck")))

    def test_shared_support_can_have_cube_but_anchor_cannot(self):
        board = empty_board()
        anchor = put(board, "A", (2, 1), ["gray"])
        support = put(board, "A", (1, 1), ["yellow"])
        board[support]["animal"] = "ladybug"
        self.assertTrue(legal_habitats(board, "A", "meerkat"))
        board[anchor]["animal"] = "fennec"
        self.assertFalse(legal_habitats(board, "A", "meerkat"))

    def test_animal_remains_when_support_changes(self):
        state = make_game()
        player = state["players"]["user0"]
        anchor = put(player["board"], "A", (2, 1), ["gray"])
        support = put(player["board"], "A", (1, 1), ["gray"])
        put(player["board"], "A", (0, 1), ["yellow"])
        player["cards"] = [{"id": "fennec", "placed": 0}]
        self.assertIsNone(apply(state, kind="place_animal", card="fennec", cell=anchor, rotation=0)[1])
        state["turn"]["hand"] = ["red"]
        self.assertIsNone(apply(state, kind="place_token", token="red", cell=support)[1])
        self.assertEqual(state["players"]["user0"]["board"][anchor]["animal"], "fennec")
        self.assertEqual(score_player(state["players"]["user0"], "A")["animals"], 4)


class HarmoniesActionTests(unittest.TestCase):
    def test_take_group_place_in_any_order_and_no_second_group(self):
        state = make_game()
        group = list(state["market"][0])
        self.assertIsNone(apply(state, kind="take_tokens", slot=0)[1])
        self.assertEqual(state["turn"]["hand"], group)
        self.assertEqual(state["market"][0], [])
        self.assertIsNotNone(apply(state, kind="take_tokens", slot=1)[1])
        self.assertIsNotNone(apply(state)[1])
        finish_tokens(state)
        self.assertIsNone(apply(state)[1])
        self.assertEqual(state["current_turn"], "user1")
        self.assertEqual(len(state["market"][0]), 3)

    def test_card_can_be_taken_before_tokens_and_only_once(self):
        state = make_game()
        selected = state["card_market"][0]
        self.assertIsNone(apply(state, kind="take_card", slot=0)[1])
        self.assertEqual(state["players"]["user0"]["cards"], [{"id": selected, "placed": 0}])
        self.assertIsNone(state["card_market"][0])
        self.assertIsNotNone(apply(state, kind="take_card", slot=1)[1])
        finish_tokens(state)
        self.assertIsNone(apply(state)[1])
        self.assertIsNotNone(state["card_market"][0])

    def test_four_card_limit_and_completed_card_releases_slot(self):
        state = make_game()
        state["players"]["user0"]["cards"] = [{"id": card_id, "placed": 0} for card_id in ("meerkat", "bat", "fennec", "duck")]
        self.assertNotIn("take_card", HarmoniesGame.get_legal_actions(state, "user0"))
        self.assertIsNotNone(apply(state, kind="take_card", slot=0)[1])
        state["players"]["user0"]["cards"][0]["placed"] = 4
        self.assertIn("take_card", HarmoniesGame.get_legal_actions(state, "user0"))

    def test_animal_actions_interleave_with_tokens(self):
        state = make_game()
        player = state["players"]["user0"]
        anchor = put(player["board"], "A", (2, 1), ["gray"])
        support = put(player["board"], "A", (1, 1), ["yellow"])
        player["cards"] = [{"id": "meerkat", "placed": 3}]
        state["turn"].update({"tokens_taken": True, "hand": ["brown", "green", "yellow"]})
        self.assertIsNone(apply(state, kind="place_animal", card="meerkat", cell=anchor, rotation=0)[1])
        self.assertEqual(len(state["turn"]["hand"]), 3)
        self.assertEqual(state["players"]["user0"]["cards"][0]["placed"], 4)
        self.assertEqual(state["players"]["user0"]["board"][support]["stack"], ["yellow"])

    def test_invalid_actions_are_atomic_including_types_and_stale_steps(self):
        state = make_game()
        invalid = [None, [], {}, {"type": "end_turn"}, {"type": "take_tokens", "step": 0, "slot": True},
                   {"type": "take_tokens", "step": 0, "slot": 0.0}, {"type": "take_card", "step": 0, "slot": 0.0},
                   {"type": "take_tokens", "step": 0.0, "slot": 0},
                   {"type": "place_token", "step": 0, "token": "blue", "cell": 0.0},
                   {"type": "place_animal", "step": 0, "card": "bat", "cell": 0, "rotation": 0.0},
                   {"type": "take_tokens", "step": 0, "slot": -1}, {"type": "take_tokens", "step": 999, "slot": 0},
                   {"type": "end_turn", "step": 0, "extra": 1}, {"type": "place_token", "step": 0, "token": "blue", "cell": 25},
                   {"type": "place_animal", "step": 0, "card": "bat", "cell": 0, "rotation": 6}]
        for action in invalid:
            before = copy.deepcopy(state)
            self.assertIsNotNone(HarmoniesGame.apply_action(state, "user0", action)[1], action)
            self.assertEqual(state, before)

    def test_wrong_player_and_spectator_cannot_act(self):
        state = make_game()
        for player in ("user1", "stranger"):
            before = copy.deepcopy(state)
            self.assertFalse(HarmoniesGame.get_legal_actions(state, player))
            self.assertIsNotNone(apply(state, player, "take_tokens", slot=0)[1])
            self.assertEqual(state, before)

    def test_each_round_waits_for_every_player(self):
        state = make_game()
        for player in state["turn_order"]:
            finish_tokens(state, player)
            self.assertIsNone(apply(state, player)[1])
        self.assertEqual(state["stage"], "round_review")
        self.assertIsNone(apply(state, "user0", "next_round")[1])
        self.assertEqual(state["stage"], "round_review")
        self.assertIsNotNone(apply(state, "user0", "next_round")[1])
        self.assertIsNone(apply(state, "user1", "next_round")[1])
        self.assertEqual((state["stage"], state["round"], state["current_turn"]), ("playing", 2, "user0"))

    def test_simultaneous_review_confirmations_share_a_revision(self):
        for stage, kind in (("round_review", "next_round"), ("final_review", "confirm_end")):
            state = make_game(4)
            state.update({"stage": stage, "current_turn": None})
            step = state["step"]
            for player in state["turn_order"]:
                events, error = HarmoniesGame.apply_action(state, player, {"type": kind, "step": step})
                self.assertIsNone(error, (stage, player))
                self.assertTrue(events)
            self.assertEqual(state["step"], step + 1)
            self.assertNotEqual(state["stage"], stage)
            before = copy.deepcopy(state)
            self.assertIsNotNone(HarmoniesGame.apply_action(state, "user0", {"type": kind, "step": step})[1])
            self.assertEqual(state, before)

    def test_end_trigger_preserves_equal_turns_and_final_acknowledgements(self):
        state = make_game()
        for index in range(20):
            state["players"]["user0"]["board"][index]["stack"] = ["yellow"]
        state["market"][0] = ["blue", "blue", "blue"]
        finish_tokens(state)
        self.assertIsNone(apply(state)[1])
        self.assertIsNotNone(state["end_trigger"])
        self.assertEqual(state["stage"], "playing")
        finish_tokens(state, "user1")
        self.assertIsNone(apply(state, "user1")[1])
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual({player["turns"] for player in state["players"].values()}, {1})
        self.assertFalse(state["game_over"])
        self.assertIsNone(apply(state, "user0", "confirm_end")[1])
        self.assertFalse(state["game_over"])
        self.assertIsNone(apply(state, "user1", "confirm_end")[1])
        self.assertTrue(state["game_over"])

    def test_bag_exhaustion_completes_current_round(self):
        state = make_game(4)
        state["bag"] = []
        for player in state["turn_order"]:
            finish_tokens(state, player)
            self.assertIsNone(apply(state, player)[1])
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["end_trigger"]["reason"], "bag_empty")
        self.assertEqual({player["turns"] for player in state["players"].values()}, {1})

    def test_exact_last_three_tokens_refill_without_premature_end(self):
        state = make_game()
        state["bag"] = ["blue"] * 3
        finish_tokens(state)
        apply(state)
        self.assertIsNone(state["end_trigger"])
        self.assertFalse(state["bag"])
        finish_tokens(state, "user1")
        apply(state, "user1")
        self.assertEqual(state["stage"], "final_review")

    def test_deck_exhaustion_does_not_end_game(self):
        state = make_game()
        state["deck"] = []
        apply(state, kind="take_card", slot=0)
        finish_tokens(state)
        apply(state)
        self.assertIsNone(state["end_trigger"])
        self.assertIsNone(state["card_market"][0])

    def test_tie_break_uses_animals_not_spirit_cubes(self):
        state = make_game()
        state["players"]["user0"]["cards"] = [{"id": "meerkat", "placed": 2}]
        state["players"]["user1"]["cards"] = [{"id": "bateleur", "placed": 1}]
        state["bag"] = []
        for player in state["turn_order"]:
            state["market"][0] = []
            state["turn"].update({"tokens_taken": True, "hand": []})
            apply(state, player)
        self.assertEqual(state["winner"], ["user0"])
        self.assertEqual(state["scores"]["user0"]["total"], state["scores"]["user1"]["total"])


class HarmoniesSpiritAndSoloTests(unittest.TestCase):
    def test_spirits_private_until_chosen_and_choose_before_actions(self):
        state = make_game(4, spirits=True)
        choices = state["players"]["user0"]["spirit_choices"]
        self.assertEqual(len(choices), 2)
        self.assertEqual(HarmoniesGame.get_legal_actions(state, "user0"), ["choose_spirit"])
        for viewer in ("user1", "stranger"):
            view = HarmoniesGame.get_public_view(state, viewer)
            self.assertNotIn("spirit_choices", view["players"][0])
            if viewer == "stranger":
                self.assertEqual(view["spirit_choices"], [])
        self.assertIsNotNone(apply(state, kind="take_tokens", slot=0)[1])
        self.assertIsNone(apply(state, kind="choose_spirit", card=choices[0])[1])
        self.assertFalse(state["turn"]["card_taken"])
        self.assertEqual(state["players"]["user0"]["cards"], [{"id": choices[0], "placed": 0}])

    def test_unactivated_spirit_scores_nothing(self):
        player = {"board": empty_board(), "cards": [{"id": "spirit_ram", "placed": 0}]}
        player["board"][0]["stack"] = ["gray"] * 3
        self.assertEqual(score_player(player, "A")["spirits"], 0)
        player["cards"][0]["placed"] = 1
        self.assertEqual(score_player(player, "A")["spirits"], 4)

    def test_all_height_spirit_bonuses(self):
        for spirit_id, terrain, expected in (("spirit_elk", "T", 8), ("spirit_owl", "T", 7),
                                              ("spirit_ram", "M", 8), ("spirit_beaver", "M", 7)):
            player = {"board": empty_board(), "cards": [{"id": spirit_id, "placed": 1}]}
            for index in range(3):
                player["board"][index]["stack"] = HarmoniesHabitatTests.stack_for(terrain + str(index + 1))
            self.assertEqual(score_player(player, "A")["spirits"], expected, spirit_id)

    def test_all_group_spirit_bonuses(self):
        for spirit_id, kind, expected in (("spirit_lion", "F", 14), ("spirit_butterfly", "F", 15),
                                           ("spirit_cat", "B", 12), ("spirit_stork", "B", 12),
                                           ("spirit_dragonfly", "W", 14), ("spirit_tortoise", "W", 12)):
            player = {"board": empty_board(), "cards": [{"id": spirit_id, "placed": 1}]}
            for coordinate in ((0, 0), (0, 1), (0, 2), (4, -2), (4, -1), (4, 2)):
                put(player["board"], "A", coordinate, HarmoniesHabitatTests.stack_for(kind))
            self.assertEqual(score_player(player, "A")["spirits"], expected, spirit_id)

    def test_spirit_activation_and_card_limit(self):
        state = make_game(spirits=True)
        player = state["players"]["user0"]
        player["spirit_choices"] = []
        player["cards"] = [{"id": "spirit_ram", "placed": 0}]
        anchor = put(player["board"], "A", (2, 1), ["gray"] * 3)
        put(player["board"], "A", (1, 1), ["gray"] * 2)
        self.assertIsNone(apply(state, kind="place_animal", card="spirit_ram", cell=anchor, rotation=0)[1])
        view = HarmoniesGame.get_public_view(state, "user0")
        self.assertEqual(view["players"][0]["active_cards"], 0)
        self.assertEqual(view["players"][0]["score"]["spirits"], 8)
        self.assertEqual(view["players"][0]["score"]["animal_count"], 0)

    def test_solo_discards_six_and_draws_nine(self):
        state = make_game(1)
        before = len(state["bag"])
        unchosen = Counter(state["market"][1] + state["market"][2])
        finish_tokens(state)
        self.assertIsNone(apply(state)[1])
        self.assertEqual(Counter(state["discarded_tokens"]), unchosen)
        self.assertEqual(len(state["bag"]), before - 9)
        self.assertEqual(state["stage"], "round_review")

    def test_solo_card_cycle_is_once_and_blocks_card_take(self):
        state = make_game(1)
        self.assertIsNotNone(apply(state, kind="cycle_card", slot=0)[1])
        finish_tokens(state)
        previous = state["card_market"][0]
        self.assertIsNone(apply(state, kind="cycle_card", slot=0)[1])
        self.assertIn(previous, state["discarded_cards"])
        self.assertNotEqual(state["card_market"][0], previous)
        self.assertIsNotNone(apply(state, kind="cycle_card", slot=1)[1])
        self.assertIsNotNone(apply(state, kind="take_card", slot=0)[1])

    def test_multiplayer_cannot_cycle_and_solo_cannot_cycle_after_taking(self):
        for count in (1, 2):
            state = make_game(count)
            apply(state, kind="take_card", slot=0)
            finish_tokens(state)
            self.assertIsNotNone(apply(state, kind="cycle_card", slot=1)[1])

    def test_solo_sun_modifiers(self):
        for side, spirit_id, expected in (("A", None, 3), ("B", None, 2), ("A", "spirit_lion", 2), ("B", "spirit_ram", 0)):
            state = make_game(1, side, bool(spirit_id))
            if spirit_id:
                state["players"]["user0"]["spirit_choices"] = []
                state["players"]["user0"]["cards"] = [{"id": spirit_id, "placed": 0}]
            self.assertEqual(HarmoniesGame.get_public_view(state, "user0")["solo"]["modifier"], expected)


class HarmoniesPersistenceAndBotTests(unittest.TestCase):
    def test_json_roundtrip_and_public_copy_privacy(self):
        state = make_game(spirits=True)
        restored = HarmoniesGame.deserialize(json.loads(json.dumps(HarmoniesGame.serialize(state))))
        self.assertEqual(restored, state)
        view = HarmoniesGame.get_public_view(state, "stranger")
        self.assertNotIn("bag", view)
        self.assertNotIn("deck", view)
        self.assertNotIn("seed", view["config"])
        self.assertFalse(view["legal_actions"])
        view["players"][0]["board"][0]["stack"].append("blue")
        self.assertFalse(state["players"]["user0"]["board"][0]["stack"])
        restored["bag"].clear()
        self.assertTrue(state["bag"])

    def test_save_validates_game_and_schema(self):
        for payload in ({}, {"game_id": "coup", "schema_version": 1}, {"game_id": "harmonies", "schema_version": 2}, []):
            with self.assertRaises(ValueError):
                HarmoniesGame.deserialize(payload)

    def test_bot_does_not_read_future_deck_or_bag(self):
        state = make_game()
        apply(state, kind="take_card", slot=0)
        reordered = copy.deepcopy(state)
        reordered["deck"].reverse()
        reordered["bag"].reverse()
        before = copy.deepcopy(state)
        self.assertEqual(HarmoniesGame.bot_move(state, "user0"), HarmoniesGame.bot_move(reordered, "user0"))
        self.assertEqual(state, before)

    def test_bot_completes_all_player_counts_and_modes(self):
        validator = Draft7Validator(ACTION_SCHEMA)
        for count, side, spirits in ((1, "A", False), (1, "B", True), (2, "A", True), (3, "B", True), (4, "A", False)):
            state = make_game(count, side, spirits, seed=23)
            for unused in range(1100):
                if state["game_over"]:
                    break
                actor = next((player for player in state["players"] if HarmoniesGame.get_legal_actions(state, player)), None)
                self.assertIsNotNone(actor, (count, side, state["stage"]))
                action = HarmoniesGame.bot_move(state, actor)
                self.assertTrue(validator.is_valid(action), action)
                self.assertIsNone(HarmoniesGame.apply_action(state, actor, action)[1], action)
            self.assertTrue(state["game_over"], (count, side))
            self.assertEqual(len({player["turns"] for player in state["players"].values()}), 1)
            self.assertTrue(state["scores"])


class HarmoniesRoomTests(unittest.IsolatedAsyncioTestCase):
    def make_room(self, count=2, *, bots=False):
        import app

        state = make_game(count, spirits=True)
        return app.Room(room_id="harmonies-private-room", game_type="harmonies", status="in_game", auto_save=True,
                        game_config=copy.deepcopy(state["config"]), game_state=state, players=[
                            app.Player(player_id=f"user{index}", name=["Alice", "Bob"][index], seat=index,
                                       socket_id=f"harmonies-socket-{index}", reconnect_token=f"private-token-{index}",
                                       is_bot=bots and index == 1)
                            for index in range(count)
                        ])

    async def test_unfinished_save_is_not_downloadable_or_loadable(self):
        import app

        room = self.make_room()
        with tempfile.TemporaryDirectory() as directory, patch.object(app, "DATA_DIR", directory), \
                patch.dict(app.ROOMS, {room.room_id: room}, clear=True), \
                patch.object(app.sio, "emit", new_callable=AsyncMock) as emit:
            app._save_room_state(room)
            for in_memory in (True, False):
                if not in_memory:
                    app.ROOMS.clear()
                with self.assertRaises(app.HTTPException) as caught:
                    await app.download_room_save(room.room_id)
                self.assertEqual(caught.exception.status_code, 403)
                await app.on_room_load("stranger-socket", {"source_room_id": room.room_id})
                response = next(call.args[1] for call in reversed(emit.await_args_list) if call.args[0] == "room:load_result")
                self.assertFalse(response["ok"])
                self.assertIn("Reconnect", response["message"])
                self.assertEqual(bool(app.ROOMS), in_memory)

    async def test_reconnect_restores_only_original_authenticated_seat(self):
        import app

        room = self.make_room()
        original = copy.deepcopy(room.game_state)
        with tempfile.TemporaryDirectory() as directory, patch.object(app, "DATA_DIR", directory), \
                patch.dict(app.ROOMS, {}, clear=True), patch.dict(app.SESSIONS, {}, clear=True), \
                patch.object(app.sio, "emit", new_callable=AsyncMock), \
                patch.object(app.sio, "enter_room", new_callable=AsyncMock), \
                patch.object(app.sio, "get_environ", return_value={}), \
                patch.object(app, "_emit_room_list_update", new_callable=AsyncMock), \
                patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
                patch.object(app, "_maybe_run_bots", new_callable=AsyncMock) as bots, \
                patch.object(app, "_send_error", new_callable=AsyncMock) as send_error:
            app._save_room_state(room)
            await app.on_room_reconnect("intruder", {"room_id": room.room_id, "player_id": "user0", "reconnect_token": "wrong"})
            send_error.assert_awaited()
            self.assertFalse(app.ROOMS)
            self.assertFalse(app.SESSIONS)
            await app.on_room_reconnect("restored-socket", {"room_id": room.room_id, "player_id": "user0", "reconnect_token": "private-token-0"})
            restored = app.ROOMS[room.room_id]
            self.assertEqual(restored.game_state, original)
            self.assertEqual(restored.players[0].socket_id, "restored-socket")
            self.assertEqual(app.SESSIONS["restored-socket"]["player_id"], "user0")
            bots.assert_awaited_once_with(restored)

    async def test_public_room_config_hides_seed_and_credentials(self):
        import app

        room = self.make_room()
        with patch.object(app.sio, "emit", new_callable=AsyncMock) as emit:
            await app._emit_room_state(room)
        payload = emit.await_args.args[1]
        self.assertNotIn("seed", payload["game_config"])
        self.assertNotIn("private-token", json.dumps(payload))
        self.assertNotIn("spirit_choices", json.dumps(payload))
        self.assertIn("seed", room.game_config)

    async def test_room_finishes_only_after_every_final_confirmation(self):
        import app

        room = self.make_room()
        room.game_state.update({"stage": "final_review", "current_turn": None})
        sessions = {player.socket_id: {"room_id": room.room_id, "player_id": player.player_id} for player in room.players}
        with patch.dict(app.ROOMS, {room.room_id: room}), patch.dict(app.SESSIONS, sessions), \
                patch.object(app, "_emit_room_state", new_callable=AsyncMock) as emit_room, \
                patch.object(app, "_emit_room_list_update", new_callable=AsyncMock), \
                patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
                patch.object(app, "_save_room_state"), patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            for index, player in enumerate(room.players):
                await app.on_game_action(player.socket_id, {"action": {"type": "confirm_end", "step": room.game_state["step"]}})
                self.assertEqual(room.status, "game_over" if index == 1 else "in_game")
            emit_room.assert_awaited_once_with(room)

    async def test_bot_last_confirmation_notifies_room_status(self):
        import app

        room = self.make_room(bots=True)
        room.game_state.update({"stage": "final_review", "current_turn": None, "review_ready": ["user0"]})
        with patch.object(app, "_emit_room_state", new_callable=AsyncMock) as emit_room, \
                patch.object(app, "_emit_room_list_update", new_callable=AsyncMock), \
                patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
                patch.object(app, "_emit_bot_progress", new_callable=AsyncMock), \
                patch.object(app, "_save_room_state"):
            await app._maybe_run_bots(room)
            for unused in range(200):
                if not room.bot_running:
                    break
                await asyncio.sleep(0.01)
            self.assertFalse(room.bot_running)
            self.assertEqual(room.status, "game_over")
            self.assertTrue(room.game_state["game_over"])
            emit_room.assert_awaited_once_with(room)

    async def test_room_start_actions_reopen_guard_and_save_load(self):
        import app

        room_id, socket_id = "harmonies-test-room", "harmonies-test-socket"
        room = app.Room(room_id=room_id, game_type="harmonies", status="lobby", players=[
            app.Player(player_id="user0", name="Alice", seat=0, ready=True, socket_id=socket_id),
        ])
        with tempfile.TemporaryDirectory() as directory, patch.object(app, "DATA_DIR", directory), \
                patch.dict(app.ROOMS, {room_id: room}), patch.dict(app.SESSIONS, {socket_id: {"room_id": room_id, "player_id": "user0"}}), \
                patch.object(app.sio, "emit", new_callable=AsyncMock), \
                patch.object(app, "_emit_room_state", new_callable=AsyncMock), \
                patch.object(app, "_emit_room_list_update", new_callable=AsyncMock), \
                patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
                patch.object(app, "_maybe_run_bots", new_callable=AsyncMock), \
                patch.object(app, "_send_error", new_callable=AsyncMock) as send_error:
            await app.on_room_start(socket_id, {"config": {"side": "B", "nature_spirits": True, "seed": 4}})
            self.assertEqual(room.game_state["config"]["side"], "B")
            self.assertEqual(room.status, "in_game")
            before = copy.deepcopy(room.game_state)
            await app.on_room_reopen(socket_id, {})
            send_error.assert_awaited()
            self.assertEqual(room.game_state, before)
            choice = room.game_state["players"]["user0"]["spirit_choices"][0]
            await app.on_game_action(socket_id, {"action": {"type": "choose_spirit", "card": choice, "step": 0}})
            self.assertEqual(room.game_state["step"], 1)
            room.auto_save = True
            app._save_room_state(room)
            payload = app._load_latest_save(room_id)
            self.assertEqual(get_game("harmonies").deserialize(payload["game_state"]), room.game_state)

    async def test_catalog_metadata_and_bot_marker(self):
        import app

        catalog = await app.api_list_games()
        entry = next(row for row in catalog if row["game_id"] == "harmonies")
        self.assertEqual(entry["name_zh"], "自然和弦")
        self.assertTrue(entry["has_strategic_ai"])
        self.assertTrue(entry["tags"])


if __name__ == "__main__":
    unittest.main()
