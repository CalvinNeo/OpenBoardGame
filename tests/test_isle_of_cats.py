"""Rules tests for The Isle of Cats (standard game)."""
import copy
import random
import unittest

from game import isle_of_cats_data as data
from game.isle_of_cats import (
    EDGE_CELLS,
    HULL_SET,
    IsleOfCatsGame,
    family_points,
    legal_placements,
    placement_error,
    score_player,
    shape_matches,
)


def new_game(count=2, seed=11):
    random.seed(seed)
    players = [{"player_id": "p%d" % index, "name": "Bot %d" % index} for index in range(count)]
    return IsleOfCatsGame.init_game({}, players)


def act(state, player_id, action):
    action = dict(action)
    action.setdefault("step", state["step"])
    return IsleOfCatsGame.apply_action(state, player_id, action)


def draft_to_buy(state):
    for _ in range(3):
        for player_id in state["order"]:
            hand = state["draft"]["hands"][player_id]
            events, error = act(state, player_id, {"type": "draft_pick", "cards": hand[:2]})
            assert error is None, error
    return state


class DataTest(unittest.TestCase):
    def test_board_matches_official_room_sizes(self):
        sizes = {room: len(cells) for room, cells in data.ROOM_CELLS.items()}
        self.assertEqual(sizes, {
            "captain_stern": 18, "bedroom_port": 11, "dining": 18,
            "bedroom_starboard": 11, "deck": 60, "storage": 20, "captain_bow": 4,
        })
        self.assertEqual(sum(sizes.values()), 142)

    def test_rooms_partition_the_hull(self):
        cells = [cell for room in data.ROOM_CELLS.values() for cell in room]
        self.assertEqual(len(cells), len(set(cells)))
        self.assertEqual(set(cells), set(HULL_SET))

    def test_rats_and_maps_sit_on_the_hull(self):
        self.assertEqual(len(data.RATS), 19)
        self.assertEqual(len(data.MAPS), 5)
        self.assertTrue(all(cell in HULL_SET for cell in data.RATS))
        self.assertTrue(all(cell in HULL_SET for cell in data.MAPS))
        self.assertEqual(set(data.MAPS.values()), set(data.COLOURS))

    def test_discovery_deck_composition(self):
        kinds = {}
        for card in data.CARDS.values():
            kinds[card["kind"]] = kinds.get(card["kind"], 0) + 1
        self.assertEqual(kinds, {
            "oshax": 6, "rescue": 60, "anytime": 31, "treasure": 15,
            "lesson": 30, "public_lesson": 8,
        })
        self.assertEqual(len(data.CARDS), 150)

    def test_photographed_rescue_cards_keep_their_values(self):
        expected = {
            7: (0, "broken", 1, 0),
            24: (1, "broken", 1, 1),
            42: (2, "regular", 1, 3),
            55: (3, "regular", 1, 3),
            56: (3, "regular", 1, 3),
        }
        for card_id, (cost, basket, count, speed) in expected.items():
            card = data.CARDS[card_id]
            self.assertEqual(card["cost"], cost)
            self.assertEqual(card["baskets"], [{"type": basket, "count": count}])
            self.assertEqual(card["speed"], speed)

    def test_shapes_are_distinct_and_correctly_sized(self):
        def canonical(cells):
            forms = []
            for flip in (False, True):
                points = list(cells)
                for _ in range(4):
                    points = [(-y, x) for x, y in points]
                    shifted = [(x - min(p[0] for p in points), y - min(p[1] for p in points)) for x, y in points]
                    forms.append(tuple(sorted(shifted)))
                    if flip:
                        points = [(-x, y) for x, y in points]
            return min(forms)

        self.assertEqual(len(data.CAT_SHAPES), 17)
        self.assertEqual(len({canonical(cells) for cells in data.CAT_SHAPES.values()}), 17)
        self.assertTrue(all(len(cells) in (4, 5, 6) for cells in data.CAT_SHAPES.values()))
        self.assertEqual(len(data.OSHAX_SHAPES), 6)
        self.assertTrue(all(len(cells) == 6 for cells in data.OSHAX_SHAPES.values()))
        self.assertTrue(all(len(cells) == 4 for cells in data.RARE_SHAPES.values()))
        self.assertEqual(
            sorted(len(cells) for cells in data.COMMON_SHAPES.values()), [1, 2, 3, 3])


class SetupTest(unittest.TestCase):
    def test_player_count_is_validated(self):
        for count in (1, 5):
            players = [{"player_id": "p%d" % index, "name": "P"} for index in range(count)]
            with self.assertRaises(ValueError):
                IsleOfCatsGame.init_game({}, players)

    def test_setup_matches_the_rulebook(self):
        state = new_game(3)
        self.assertEqual(state["day"], 1)
        self.assertEqual(state["phase"], "explore_draft")
        for player in state["players"].values():
            self.assertEqual(player["fish"], data.FISH_PER_DAY)
            self.assertEqual(player["permanent_baskets"], 1)
        self.assertEqual(len(state["fields"]["left"]), 6)
        self.assertEqual(len(state["fields"]["right"]), 6)
        self.assertEqual(state["common_pool"], {shape: 8 for shape in data.COMMON_SHAPES})
        self.assertEqual(state["basket_supply"], 7)
        self.assertEqual(len(state["deck"]), 150 - 21)
        for player_id in state["order"]:
            self.assertEqual(len(state["draft"]["hands"][player_id]), 7)

    def test_rare_treasures_drawn_while_filling_go_below_the_island(self):
        state = new_game(2)
        drawn = [tile for pool in state["rare_pool"].values() for tile in pool]
        self.assertTrue(all(state["tiles"][tile]["kind"] == "rare" for tile in drawn))
        self.assertEqual(len(state["fields"]["left"]) + len(state["fields"]["right"]), 8)


class DraftAndBuyTest(unittest.TestCase):
    def test_draft_passes_cards_until_everyone_has_seven(self):
        state = new_game(2)
        for round_index in range(3):
            for player_id in state["order"]:
                hand = state["draft"]["hands"][player_id]
                self.assertEqual(len(hand), 7 - 2 * round_index)
                events, error = act(state, player_id, {"type": "draft_pick", "cards": hand[:2]})
                self.assertIsNone(error)
        self.assertEqual(state["phase"], "explore_buy")
        for player_id in state["order"]:
            self.assertEqual(len(state["draft"]["picked"][player_id]), 7)

    def test_draft_rejects_wrong_picks(self):
        state = new_game(2)
        player_id = state["order"][0]
        hand = state["draft"]["hands"][player_id]
        events, error = act(state, player_id, {"type": "draft_pick", "cards": [hand[0]]})
        self.assertIsNotNone(error)
        events, error = act(state, player_id, {"type": "draft_pick", "cards": [hand[0], hand[0]]})
        self.assertIsNotNone(error)

    def test_buying_pays_fish_and_discards_the_rest(self):
        state = draft_to_buy(new_game(2))
        player_id = state["order"][0]
        player = state["players"][player_id]
        picks = state["draft"]["picked"][player_id]
        keep = [card for card in picks if data.CARDS[card]["cost"] <= 2][:2]
        cost = sum(data.CARDS[card]["cost"] for card in keep)
        before = player["fish"]
        events, error = act(state, player_id, {"type": "buy_cards", "cards": keep})
        self.assertIsNone(error)
        self.assertEqual(player["fish"], before - cost)
        self.assertTrue(set(keep) <= set(player["hand"]))
        self.assertEqual(len(state["discard"]), 7 - len(keep))

    def test_buying_more_than_you_can_afford_is_rejected(self):
        state = draft_to_buy(new_game(2))
        player_id = state["order"][0]
        player = state["players"][player_id]
        player["fish"] = 1
        picks = state["draft"]["picked"][player_id]
        events, error = act(state, player_id, {"type": "buy_cards", "cards": picks})
        self.assertIsNotNone(error)
        self.assertEqual(player["fish"], 1)

    def test_lessons_are_played_and_public_lessons_need_a_colour(self):
        state = draft_to_buy(new_game(2))
        first, second = state["order"]
        for player_id in state["order"]:
            state["draft"]["picked"][player_id] = []
        state["players"][first]["hand"] = [143]
        state["players"][second]["hand"] = [120]
        for player_id in (first, second):
            events, error = act(state, player_id, {"type": "buy_cards", "cards": []})
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "lessons")
        self.assertEqual(state["players"][second]["lessons"], [120])
        self.assertEqual(state["players"][first]["hand"], [])
        self.assertEqual(IsleOfCatsGame.get_legal_actions(state, first), ["choose_public_colour"])
        self.assertEqual(IsleOfCatsGame.get_legal_actions(state, second), [])
        events, error = act(state, first, {"type": "choose_public_colour", "card": 143, "colour": "blue"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "rescue_declare")
        self.assertEqual(state["public_lessons"][0]["colour"], "blue")


class RescueTest(unittest.TestCase):
    def _rescue_state(self, count=2):
        state = new_game(count)
        player_id = state["order"][0]
        player = state["players"][player_id]
        state["phase"] = "rescue"
        state["current"] = player_id
        state["passed"] = []
        state["turn_rescues"] = 0
        state["turn_allowed"] = 1
        state["fields"] = {"left": ["cat_blue_L4"], "right": []}
        player["fish"] = 20
        player["baskets_used"] = 0
        return state, player_id, player

    def test_first_tile_may_go_anywhere_and_costs_three_fish(self):
        state, player_id, player = self._rescue_state()
        state["fields"]["right"] = ["cat_red_L4"]
        cells = [[1, 3], [1, 4], [0, 5], [1, 5]]
        events, error = act(state, player_id, {"type": "rescue", "tile": "cat_blue_L4", "cells": cells})
        self.assertIsNone(error)
        self.assertEqual(player["fish"], 17)
        self.assertEqual(player["baskets_used"], 1)
        self.assertEqual(state["fields"]["left"], [])
        self.assertEqual(player["placed"], ["cat_blue_L4"])
        self.assertEqual(state["current"], state["order"][1])

    def test_placement_must_match_the_shape_and_stay_on_the_boat(self):
        state, player_id, player = self._rescue_state()
        for cells in ([[0, 0]], [[0, 0], [1, 0]], [[1, 3], [1, 4], [0, 5], [22, 5]]):
            events, error = act(state, player_id, {"type": "rescue", "tile": "cat_blue_L4", "cells": cells})
            self.assertIsNotNone(error)
        self.assertEqual(player["fish"], 20)

    def test_later_tiles_must_touch_an_existing_tile(self):
        state, player_id, player = self._rescue_state()
        player["boat"] = {"1,3": "cat_red_O4", "2,3": "cat_red_O4", "1,4": "cat_red_O4", "2,4": "cat_red_O4"}
        player["placed"] = ["cat_red_O4"]
        state["fields"]["left"] = ["cat_blue_L4"]
        far = [[10, 3], [10, 4], [9, 5], [10, 5]]
        events, error = act(state, player_id, {"type": "rescue", "tile": "cat_blue_L4", "cells": far})
        self.assertIsNotNone(error)
        near = [[3, 3], [3, 4], [2, 5], [3, 5]]
        events, error = act(state, player_id, {"type": "rescue", "tile": "cat_blue_L4", "cells": near})
        self.assertIsNone(error)

    def test_rescue_needs_a_basket_and_enough_fish(self):
        state, player_id, player = self._rescue_state()
        player["permanent_baskets"] = 1
        player["baskets_used"] = 1
        cells = [[1, 3], [1, 4], [0, 5], [1, 5]]
        self.assertNotIn("rescue", IsleOfCatsGame.get_legal_actions(state, player_id))
        events, error = act(state, player_id, {"type": "rescue", "tile": "cat_blue_L4", "cells": cells})
        self.assertIsNotNone(error)
        player["baskets_used"] = 0
        player["fish"] = 2
        self.assertNotIn("rescue", IsleOfCatsGame.get_legal_actions(state, player_id))
        events, error = act(state, player_id, {"type": "rescue", "tile": "cat_blue_L4", "cells": cells})
        self.assertIsNotNone(error)
        self.assertEqual(player["fish"], 2)

    def test_right_field_costs_five_fish(self):
        state, player_id, player = self._rescue_state()
        state["fields"] = {"left": [], "right": ["cat_blue_L4"]}
        cells = [[1, 3], [1, 4], [0, 5], [1, 5]]
        events, error = act(state, player_id, {"type": "rescue", "tile": "cat_blue_L4", "cells": cells})
        self.assertIsNone(error)
        self.assertEqual(player["fish"], 15)

    def test_declaring_rescue_cards_sets_speed_baskets_and_turn_order(self):
        state = new_game(2)
        first, second = state["order"]
        state["phase"] = "rescue_declare"
        state["current"] = first
        state["players"][first]["hand"] = [42]
        state["players"][second]["hand"] = [45, 24]
        events, error = act(state, first, {"type": "declare_rescue", "cards": [42]})
        self.assertIsNone(error)
        self.assertEqual(state["current"], second)
        self.assertEqual(state["players"][first]["regular_baskets"], 1)
        events, error = act(state, second, {"type": "declare_rescue", "cards": [45, 24]})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "rescue")
        self.assertEqual(state["order"][0], first)
        self.assertEqual(state["players"][second]["regular_baskets"], 1)
        self.assertEqual(state["players"][second]["broken_baskets"], 1)

    def test_matching_treasure_map_grants_a_common_treasure(self):
        state, player_id, player = self._rescue_state()
        state["fields"]["left"] = ["cat_blue_L4"]
        cells = [[14, 0], [14, 1], [13, 2], [14, 2]]
        events, error = act(state, player_id, {"type": "rescue", "tile": "cat_blue_L4", "cells": cells})
        self.assertIsNone(error)
        self.assertEqual(state["pending"]["kind"], "map_bonus")
        self.assertEqual(state["pending"]["maps"], [(14, 1)])
        before = state["common_pool"]["common_1"]
        events, error = act(state, player_id, {
            "type": "take_map_treasure", "shape": "common_1", "cells": [[15, 1]],
        })
        self.assertIsNone(error)
        self.assertEqual(state["common_pool"]["common_1"], before - 1)
        self.assertIsNone(state["pending"])
        self.assertEqual(len(player["placed"]), 2)

    def test_wrong_colour_cat_does_not_trigger_a_map(self):
        state, player_id, player = self._rescue_state()
        state["fields"]["left"] = ["cat_red_L4"]
        cells = [[14, 0], [14, 1], [13, 2], [14, 2]]
        events, error = act(state, player_id, {"type": "rescue", "tile": "cat_red_L4", "cells": cells})
        self.assertIsNone(error)
        self.assertIsNone(state["pending"])


class RareFindsTest(unittest.TestCase):
    def _state(self):
        state = new_game(2)
        player_id = state["order"][0]
        state["phase"] = "rare_finds"
        state["current"] = player_id
        state["passed"] = []
        return state, player_id, state["players"][player_id]

    def test_oshax_card_takes_an_oshax_and_chooses_a_colour(self):
        state, player_id, player = self._state()
        player["hand"] = [4]
        cells = [[2, 3], [3, 3], [1, 4], [2, 4], [0, 5], [1, 5]]
        events, error = act(state, player_id, {
            "type": "play_card", "card": 4,
            "takes": [{"source": "oshax", "shape": "oshax1", "colour": "blue", "cells": cells}],
        })
        self.assertIsNone(error)
        self.assertEqual(state["tiles"]["oshax1"]["colour"], "blue")
        self.assertNotIn("oshax1", state["oshax_pool"])
        self.assertIn("oshax1", player["placed"])

    def test_treasure_card_options_are_enforced(self):
        state, player_id, player = self._state()
        player["hand"] = [104]
        state["rare_pool"] = {"rare_L": ["rare_L_0"]}
        events, error = act(state, player_id, {
            "type": "play_card", "card": 104,
            "takes": [{"source": "common", "shape": "common_1", "cells": [[5, 5]]}],
        })
        self.assertIsNotNone(error)
        cells = [[10, 3], [10, 4], [10, 5], [11, 5]]
        events, error = act(state, player_id, {
            "type": "play_card", "card": 104,
            "takes": [{"source": "rare", "shape": "rare_L", "cells": cells}],
        })
        self.assertIsNone(error)
        self.assertEqual(state["rare_pool"]["rare_L"], [])
        self.assertIn("rare_L_0", player["placed"])

    def test_overlapping_takes_are_rejected(self):
        state, player_id, player = self._state()
        player["hand"] = [103]
        events, error = act(state, player_id, {
            "type": "play_card", "card": 103,
            "takes": [
                {"source": "common", "shape": "common_1", "cells": [[5, 5]]},
                {"source": "common", "shape": "common_1", "cells": [[5, 5]]},
            ],
        })
        self.assertIsNotNone(error)


class AnytimeTest(unittest.TestCase):
    def _state(self):
        state = new_game(2)
        player_id = state["order"][0]
        return state, player_id, state["players"][player_id]

    def test_fish_cards_pay_out(self):
        state, player_id, player = self._state()
        player["hand"] = [67, 92]
        player["boat"] = {"5,5": "oshax1", "6,5": "rare_L_0"}
        player["placed"] = ["oshax1", "rare_L_0"]
        state["tiles"]["oshax1"]["colour"] = "blue"
        before = player["fish"]
        events, error = act(state, player_id, {"type": "play_anytime", "card": 67})
        self.assertIsNone(error)
        self.assertEqual(player["fish"], before + 2)
        events, error = act(state, player_id, {"type": "play_anytime", "card": 92})
        self.assertIsNone(error)
        self.assertEqual(player["fish"], before + 4)
        self.assertEqual(player["hand"], [])

    def test_basket_cards(self):
        state, player_id, player = self._state()
        player["hand"] = [84, 76]
        supply = state["basket_supply"]
        events, error = act(state, player_id, {"type": "play_anytime", "card": 84})
        self.assertIsNone(error)
        self.assertEqual(player["permanent_baskets"], 2)
        self.assertEqual(state["basket_supply"], supply - 1)
        before = player["fish"]
        events, error = act(state, player_id, {"type": "play_anytime", "card": 76})
        self.assertIsNone(error)
        self.assertEqual(player["permanent_baskets"], 1)
        self.assertEqual(player["fish"], before + 5)

    def test_free_placement_lets_a_tile_ignore_touching(self):
        state, player_id, player = self._state()
        player["hand"] = [69]
        events, error = act(state, player_id, {"type": "play_anytime", "card": 69})
        self.assertIsNone(error)
        self.assertTrue(player["free_placement"])
        player["boat"] = {"1,3": "cat_red_O4"}
        player["placed"] = ["cat_red_O4"]
        state["phase"] = "rescue"
        state["current"] = player_id
        state["passed"] = []
        state["turn_rescues"] = 0
        state["turn_allowed"] = 1
        state["fields"] = {"left": ["cat_blue_L4"], "right": []}
        far = [[10, 3], [10, 4], [9, 5], [10, 5]]
        events, error = act(state, player_id, {"type": "rescue", "tile": "cat_blue_L4", "cells": far})
        self.assertIsNone(error)
        self.assertFalse(player["free_placement"])

    def test_bag_tile_card_creates_a_pending_placement(self):
        state, player_id, player = self._state()
        player["hand"] = [75]
        state["bag"] = ["cat_blue_L4"]
        events, error = act(state, player_id, {"type": "play_anytime", "card": 75})
        self.assertIsNone(error)
        self.assertEqual(state["pending"]["kind"], "place_tile")
        self.assertEqual(IsleOfCatsGame.get_legal_actions(state, player_id), ["place_pending"])
        events, error = act(state, player_id, {"type": "place_pending", "cells": [[1, 3], [1, 4], [0, 5], [1, 5]]})
        self.assertIsNone(error)
        self.assertIsNone(state["pending"])
        self.assertIn("cat_blue_L4", player["placed"])


class ScoringTest(unittest.TestCase):
    def _state(self):
        state = new_game(2)
        return state, state["order"][0], state["players"][state["order"][0]]

    def test_family_points_follow_the_table(self):
        self.assertEqual([family_points(size) for size in range(2, 12)],
                         [0, 8, 11, 15, 20, 25, 30, 35, 40, 45])

    def test_families_rats_and_rooms(self):
        state, player_id, player = self._state()
        tiles = state["tiles"]
        # three touching blue cats, plus one isolated red cat
        placements = {
            "cat_blue_T5": [[7, 3], [5, 4], [6, 4], [7, 4], [7, 5]],
            "cat_blue_L4": [[9, 3], [9, 4], [8, 5], [9, 5]],
            "cat_blue_O4": [[10, 4], [11, 4], [10, 5], [11, 5]],
            "cat_red_L4": [[15, 3], [15, 4], [14, 5], [15, 5]],
        }
        for tile_id, cells in placements.items():
            for col, row in cells:
                player["boat"]["%d,%d" % (col, row)] = tile_id
            player["placed"].append(tile_id)
            self.assertTrue(shape_matches(tiles[tile_id], cells), tile_id)
        occupied = {(int(key.split(",")[0]), int(key.split(",")[1])) for key in player["boat"]}
        expected_rats = len([cell for cell in data.RATS if cell not in occupied])
        score = score_player(state, player_id)
        self.assertEqual(score["families"], [{"colour": "blue", "size": 3, "points": 8}])
        self.assertEqual(score["family_points"], 8)
        self.assertEqual(score["visible_rats"], expected_rats)
        self.assertEqual(score["rat_penalty"], expected_rats)
        self.assertEqual(score["room_penalty"], 35)
        self.assertEqual(score["total"], 8 - expected_rats - 35)

    def test_covering_rats_and_filling_a_room(self):
        state, player_id, player = self._state()
        cells = data.ROOM_CELLS["captain_bow"]
        for col, row in cells:
            player["boat"]["%d,%d" % (col, row)] = "cat_blue_O4"
        player["placed"] = ["cat_blue_O4"]
        score = score_player(state, player_id)
        self.assertNotIn("captain_bow", score["unfilled_rooms"])
        self.assertEqual(score["room_penalty"], 30)

    def test_rare_treasure_and_lesson_scoring(self):
        state, player_id, player = self._state()
        player["boat"] = {"5,5": "rare_L_0", "6,5": "common_common_1_1"}
        player["placed"] = ["rare_L_0", "common_common_1_1"]
        state["tiles"]["common_common_1_1"] = {
            "id": "common_common_1_1", "kind": "common", "colour": None, "shape": "common_1",
            "cells": [[0, 0]],
        }
        player["lessons"] = [122, 123, 124]
        score = score_player(state, player_id)
        self.assertEqual(score["rare_points"], 3)
        points = {entry["card"]: entry["points"] for entry in score["lessons"]}
        self.assertEqual(points, {122: 2, 123: 1, 124: 0})

    def test_public_lessons_score_for_every_player(self):
        state, player_id, player = self._state()
        state["public_lessons"] = [{"card": 148, "owner": player_id, "needs_colour": False, "colour": None}]
        player["boat"] = {"5,5": "common_common_1_1"}
        player["placed"] = ["common_common_1_1"]
        state["tiles"]["common_common_1_1"] = {
            "id": "common_common_1_1", "kind": "common", "colour": None, "shape": "common_1",
            "cells": [[0, 0]],
        }
        score = score_player(state, player_id)
        self.assertEqual(score["public_points"], 2)


class FlowTest(unittest.TestCase):
    def test_day_end_pauses_and_rotates_the_first_player(self):
        state = new_game(2)
        state["phase"] = "day_end"
        first = state["order"][0]
        for player_id in state["order"]:
            state["players"][player_id]["ready"] = False
        events, error = act(state, first, {"type": "next_day"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "day_end")
        events, error = act(state, state["order"][1], {"type": "next_day"})
        self.assertIsNone(error)
        self.assertEqual(state["day"], 2)
        self.assertEqual(state["phase"], "explore_draft")

    def test_full_bot_game_finishes_and_scores(self):
        for count in (2, 4):
            state = new_game(count, seed=5)
            steps = 0
            while not state["game_over"] and steps < 12000:
                progressed = False
                for player_id in state["order"]:
                    action = IsleOfCatsGame.bot_move(state, player_id)
                    if not action:
                        continue
                    events, error = IsleOfCatsGame.apply_action(state, player_id, action)
                    self.assertIsNone(error)
                    progressed = True
                    steps += 1
                    break
                self.assertTrue(progressed, "bots stalled in %s" % state["phase"])
            self.assertTrue(state["game_over"])
            self.assertEqual(state["day"], data.DAYS)
            self.assertEqual(len(state["scores"]), count)
            self.assertTrue(state["winners"])
            for entry in state["scores"].values():
                self.assertEqual(
                    entry["total"],
                    entry["family_points"] + entry["rare_points"] + entry["lesson_points"]
                    + entry["public_points"] - entry["rat_penalty"] - entry["room_penalty"],
                )

    def test_final_review_needs_every_player(self):
        state = new_game(2)
        state["phase"] = "final_review"
        for player in state["players"].values():
            player["ready"] = False
        for player_id in state["order"]:
            events, error = act(state, player_id, {"type": "confirm_end"})
            self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")

    def test_public_view_hides_other_players_cards(self):
        state = new_game(2)
        mine, other = state["order"]
        state["players"][mine]["hand"] = [42]
        state["players"][other]["hand"] = [45]
        view = IsleOfCatsGame.get_public_view(state, mine)
        self.assertEqual(view["hand"], [42])
        self.assertEqual(view["players"][other]["hand_count"], 1)
        self.assertNotIn("hand", view["players"][other])
        self.assertEqual(view["draft"]["my_hand"], state["draft"]["hands"][mine])
        self.assertEqual(view["draft"]["hand_counts"][other], 7)
        self.assertNotIn(other, view["draft"].get("hands", {}))
        self.assertEqual(view["board"]["cells"].__len__(), 142)

    def test_serialize_round_trip_keeps_the_game_playable(self):
        state = new_game(2)
        payload = IsleOfCatsGame.serialize(state)
        restored = IsleOfCatsGame.deserialize(payload)
        player_id = restored["order"][0]
        hand = restored["draft"]["hands"][player_id]
        events, error = IsleOfCatsGame.apply_action(
            restored, player_id, {"type": "draft_pick", "step": restored["step"], "cards": hand[:2]})
        self.assertIsNone(error)
        self.assertEqual(len(restored["draft"]["picked"][player_id]), 2)

    def test_stale_step_is_rejected(self):
        state = new_game(2)
        player_id = state["order"][0]
        hand = state["draft"]["hands"][player_id]
        events, error = IsleOfCatsGame.apply_action(
            state, player_id, {"type": "draft_pick", "step": 99, "cards": hand[:2]})
        self.assertIsNotNone(error)


if __name__ == "__main__":
    unittest.main()
