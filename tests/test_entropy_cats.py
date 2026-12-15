"""熵增猫 (Entropy Cats) rules tests. Run: python -m unittest tests.test_entropy_cats"""
import copy
import json
import unittest
from tempfile import TemporaryDirectory
from unittest import mock

from game.entropy_cats import (
    BLACK,
    COLORS,
    ITEM_CARDS,
    KITTEN_CARDS,
    MODE_DUEL,
    MODE_NO_ITEMS,
    MODE_STANDARD,
    ORANGE,
    PAW_LIMIT,
    PAW_OFFSET,
    STAGE_ACTION,
    STAGE_CLEANUP,
    STAGE_GAME_OVER,
    STAGE_PREP,
    STAGE_RESULT,
    EntropyCatsGame,
    cell_face,
    dice_count,
    goal_dir,
    goal_level,
    goal_pattern,
    kitten_color,
    legal_goal_placements,
    legal_kitten_cells,
)
from game.entropy_cats import _current_player, _finalize



def players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index} for index in range(count)]


def fresh(count=2, **config):
    return EntropyCatsGame.init_game(config or None, players(count))


def board(state, entries):
    """entries: list of (x, y, card, half)."""
    state["board"] = {}
    for x, y, card, half in entries:
        state["board"].setdefault(f"{x},{y}", []).append({"card": card, "half": half})
    return state


def give(state, pid, goals=(), reserve=(), items=()):
    player = state["players"][pid]
    player["goals"] = list(goals)
    player["reserve"] = list(reserve)
    player["items"] = list(items)
    return state


def to_action(state):
    state["stage"] = STAGE_ACTION
    state["turn_flags"]["rolled"] = True
    return state


def card_with(level, code, direction):
    return f"g{level}-{code}-{direction}"


class DeckTest(unittest.TestCase):
    def test_component_counts(self):
        self.assertEqual(len(KITTEN_CARDS), 50)
        self.assertEqual(len(ITEM_CARDS), 27)
        self.assertEqual(len(EntropyCatsGame.init_game(None, players(2))["item_pile"]), 27 - 4)

    def test_goal_deck_is_twelve_patterns_times_four_directions(self):
        from game.entropy_cats import GOAL_CARDS
        self.assertEqual(len(GOAL_CARDS), 48)
        self.assertEqual(len(set(GOAL_CARDS)), 48)
        by_level = {2: 12, 3: 16, 4: 20}
        for level, expected in by_level.items():
            self.assertEqual(sum(1 for card in GOAL_CARDS if goal_level(card) == level), expected)
        for card in GOAL_CARDS:
            self.assertEqual(len(goal_pattern(card)), goal_level(card))
            self.assertIn(goal_dir(card), (0, 1, 2, 3))

    def test_kitten_colours_split_evenly(self):
        for color in COLORS:
            self.assertEqual(sum(1 for card in KITTEN_CARDS if kitten_color(card) == color), 25)


class SetupTest(unittest.TestCase):
    def test_two_and_three_player_deal(self):
        for count in (2, 3):
            state = fresh(count)
            for pid in state["turn_order"]:
                hand = state["players"][pid]["goals"]
                levels = sorted(goal_level(card) for card in hand)
                self.assertEqual(levels, [2, 2, 2, 3, 3, 4, 4])
                self.assertEqual(len(state["players"][pid]["items"]), 2)
            self.assertEqual(len(state["board"]), 1)
            self.assertEqual(state["stage"], STAGE_PREP)

    def test_four_player_deal_gives_the_start_player_an_extra_two_cat_card(self):
        state = fresh(4)
        first = state["turn_order"][0]
        self.assertEqual(len(state["players"][first]["goals"]), 7)
        for pid in state["turn_order"][1:]:
            self.assertEqual(len(state["players"][pid]["goals"]), 6)

    def test_piles_keep_the_remaining_goal_cards(self):
        state = fresh(3)
        self.assertEqual(len(state["goal_piles"]["2"]), 12 - 9)
        self.assertEqual(len(state["goal_piles"]["3"]), 16 - 6)
        self.assertEqual(len(state["goal_piles"]["4"]), 20 - 6)

    def test_no_item_mode_deals_no_items(self):
        state = fresh(2, mode=MODE_NO_ITEMS)
        for pid in state["turn_order"]:
            self.assertEqual(state["players"][pid]["items"], [])

    def test_rejects_unsupported_player_counts(self):
        with self.assertRaises(ValueError):
            EntropyCatsGame.init_game(None, players(5))


class PrepTest(unittest.TestCase):
    def test_first_turn_rolls_one_die(self):
        state = fresh(2)
        self.assertEqual(dice_count(state, "p0"), 1)
        error = EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": 1})[1]
        self.assertIsNone(error)
        self.assertEqual(state["stage"], STAGE_ACTION)
        self.assertEqual(len(state["players"]["p0"]["reserve"]), 1)

    def test_dice_count_never_exceeds_the_goal_hand(self):
        state = to_action(fresh(2))
        state["turn"] = 2
        give(state, "p0", goals=[card_with(2, "KO", 0)])
        self.assertEqual(dice_count(state, "p0"), 1)
        give(state, "p0", goals=[card_with(2, "KO", 0), card_with(2, "KO", 1)])
        self.assertEqual(dice_count(state, "p0"), 2)
        give(state, "p0", goals=[card_with(2, "KO", i) for i in range(3)])
        self.assertEqual(dice_count(state, "p0"), 3)

    def test_dice_count_fills_empty_reserve_slots(self):
        state = to_action(fresh(2))
        give(state, "p0", goals=[card_with(2, "KO", i) for i in range(3)], reserve=["k-orange-0", "k-black-0"])
        self.assertEqual(dice_count(state, "p0"), 1)

    def test_dice_breakdown_explains_every_cap(self):
        from game.entropy_cats import dice_breakdown
        state = fresh(2)
        first = dice_breakdown(state, "p0")
        self.assertEqual(first["count"], 1)
        self.assertTrue(first["first_turn"])
        state["turn"] = 2
        self.assertEqual(dice_breakdown(state, "p0")["count"], 3)
        state["players"]["p0"]["reserve"] = ["k-orange-0", "k-black-0"]
        kept = dice_breakdown(state, "p0")
        self.assertEqual(kept["slots"], 1)
        self.assertEqual(kept["count"], 1)
        state["players"]["p0"]["goals"] = state["players"]["p0"]["goals"][:1]
        self.assertEqual(dice_breakdown(state, "p0")["goal_cap"], 1)
        state["players"]["p0"]["dice_penalty"] = 1
        self.assertEqual(dice_breakdown(state, "p0")["count"], 0)

    def test_reserve_draw_matches_the_dice_count_up_to_each_limit(self):
        for mode, turn, slots, goal_count, expected in (
            (MODE_STANDARD, 1, 3, 7, 1),
            (MODE_STANDARD, 2, 3, 7, 3),
            (MODE_STANDARD, 2, 3, 2, 2),
            (MODE_STANDARD, 2, 1, 7, 1),
            (MODE_DUEL, 2, 4, 7, 3),
        ):
            with self.subTest(mode=mode, turn=turn, slots=slots, goal_count=goal_count):
                state = fresh(2, mode=mode, seed=216)
                state["turn"] = turn
                player = state["players"]["p0"]
                player["goals"] = player["goals"][:goal_count]
                if slots == 1:
                    player["reserve"] = [state["kitten_piles"][color].pop() for color in COLORS]
                before = len(player["reserve"])
                faces = [ORANGE, BLACK, ORANGE][:expected]
                with mock.patch("game.entropy_cats._roll_dice", return_value=faces) as roll:
                    self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": turn})[1])
                roll.assert_called_once_with(state, expected)
                self.assertEqual(len(player["reserve"]), before + expected)
                view = EntropyCatsGame.get_public_view(state, "p0")
                self.assertEqual(view["last_roll"], faces)
                draw = view["turn_flags"]["reserve_draw"]
                self.assertEqual((draw["player"], draw["source"]), ("p0", "roll"))
                self.assertEqual((draw["requested"], draw["drawn"]), (expected, expected))
                self.assertEqual(draw["dice"]["slots"], slots)

    def test_roll_is_refused_twice(self):
        state = fresh(2)
        EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": 1})
        self.assertNotIn("roll", EntropyCatsGame.get_legal_actions(state, "p0"))
        error = EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": 1})[1]
        self.assertIsNotNone(error)

    def test_triple_in_standard_mode_awards_an_item(self):
        state = fresh(2)
        give(state, "p0", reserve=["k-orange-0", "k-orange-1"], goals=[card_with(2, "KO", i) for i in range(3)])
        state["turn"] = 2
        state["kitten_piles"][ORANGE] = ["k-orange-2", "k-orange-3"]
        before = len(state["players"]["p0"]["items"])
        with mock.patch("game.entropy_cats._roll_dice", return_value=[ORANGE]):
            EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": 2})
        self.assertEqual(len(state["players"]["p0"]["items"]), before + 1)
        self.assertEqual(state["stage"], STAGE_ACTION)

    def test_triple_in_no_item_mode_asks_for_a_colour(self):
        state = fresh(2, mode=MODE_NO_ITEMS)
        give(state, "p0", reserve=["k-black-0", "k-black-1"], goals=[card_with(2, "KO", i) for i in range(3)])
        state["turn"] = 2
        state["kitten_piles"][BLACK] = ["k-black-2", "k-black-3"]
        state["kitten_piles"][ORANGE] = ["k-orange-2", "k-orange-3"]
        with mock.patch("game.entropy_cats._roll_dice", return_value=[BLACK]):
            EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": 2})
        self.assertIn("take_bonus", EntropyCatsGame.get_legal_actions(state, "p0"))
        EntropyCatsGame.apply_action(state, "p0", {"type": "take_bonus", "turn": 2, "color": ORANGE})
        self.assertEqual(state["stage"], STAGE_ACTION)
        self.assertEqual(len(state["players"]["p0"]["reserve"]), 4)


class KittenPlacementTest(unittest.TestCase):
    def test_must_be_adjacent_to_a_cat(self):
        state = to_action(fresh(2))
        board(state, [(0, 0, "k-orange-0", "kitten")])
        give(state, "p0", reserve=["k-black-0"])
        cells = legal_kitten_cells(state)
        self.assertEqual(sorted(cells), ["-1,0", "0,-1", "0,1", "1,0"])
        error = EntropyCatsGame.apply_action(
            state, "p0", {"type": "place_kitten", "turn": 1, "card": "k-black-0", "cell": [3, 3]}
        )[1]
        self.assertIsNotNone(error)

    def test_cannot_cover_a_cat_but_can_cover_a_paw(self):
        state = to_action(fresh(2))
        board(state, [
            (0, 0, "k-orange-0", "kitten"),
            (1, 0, card_with(2, "KO", 3), "paws"),
            (2, 0, "k-black-1", "kitten"),
        ])
        give(state, "p0", reserve=["k-black-0"])
        self.assertIn("1,0", legal_kitten_cells(state))
        self.assertNotIn("0,0", legal_kitten_cells(state))
        self.assertIsNone(EntropyCatsGame.apply_action(
            state, "p0", {"type": "place_kitten", "turn": 1, "card": "k-black-0", "cell": [1, 0]}
        )[1])
        self.assertEqual(cell_face(state, "1,0")["kind"], "cat")

    def test_covering_a_paw_removes_it_from_the_paw_count(self):
        state = to_action(fresh(2))
        board(state, [
            (0, 0, "k-orange-0", "kitten"),
            (1, 0, card_with(2, "KO", 3), "paws"),
        ])
        give(state, "p0", reserve=["k-black-0"])
        EntropyCatsGame.apply_action(state, "p0", {"type": "place_kitten", "turn": 1, "card": "k-black-0", "cell": [1, 0]})
        self.assertEqual(state["board"]["1,0"][-1]["half"], "kitten")
        self.assertEqual(len(state["board"]["1,0"]), 2)


class GoalPlacementTest(unittest.TestCase):
    def test_same_count_and_colour(self):
        state = to_action(fresh(2))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "k-black-0", "kitten")])
        give(state, "p0", goals=[card_with(2, "KO", 3)])
        placements = legal_goal_placements(state, "p0")
        # A horizontal card may face either way, so both facings are offered.
        self.assertEqual(sorted(entry["dir"] for entry in placements), [1, 3])
        left = next(entry for entry in placements if entry["dir"] == 3)
        self.assertEqual(left["cells"], [[0, 0], [1, 0]])
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "place_goal", "turn": 1, "card": card_with(2, "KO", 3), "cell": [0, 0], "dir": 3,
        })
        self.assertEqual(cell_face(state, "0,0")["kind"], "cat")
        self.assertEqual(cell_face(state, "1,0")["kind"], "paw")
        self.assertEqual(state["direction"], 3)

    def test_either_facing_along_the_axis_works(self):
        state = to_action(fresh(2))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "k-black-0", "kitten")])
        give(state, "p0", goals=[card_with(2, "KO", 3)])
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "place_goal", "turn": 1, "card": card_with(2, "KO", 3), "cell": [1, 0], "dir": 1,
        })
        self.assertEqual(cell_face(state, "1,0")["kind"], "cat")
        self.assertEqual(cell_face(state, "0,0")["kind"], "paw")

    def test_wrong_colours_are_refused(self):
        state = to_action(fresh(2))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "k-orange-1", "kitten")])
        give(state, "p0", goals=[card_with(2, "KO", 3)])
        self.assertEqual(legal_goal_placements(state, "p0"), [])

    def test_wrong_count_is_refused(self):
        state = to_action(fresh(2))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "k-black-0", "kitten")])
        give(state, "p0", goals=[card_with(3, "KKO", 3)])
        self.assertEqual(legal_goal_placements(state, "p0"), [])

    def test_no_paw_prints_on_the_board(self):
        state = to_action(fresh(2))
        board(state, [
            (0, 0, "k-orange-0", "kitten"),
            (1, 0, "k-black-0", "kitten"),
            (2, 0, card_with(2, "KO", 3), "paws"),
            (3, 0, "k-orange-1", "kitten"),
        ])
        give(state, "p0", goals=[card_with(2, "KO", 3)])
        self.assertEqual(legal_goal_placements(state, "p0"), [])

    def test_goal_can_rotate_to_the_table_axis_but_cannot_change_it(self):
        for table_dir, printed_dir, allowed in ((0, 3, [0, 2]), (1, 0, [1, 3])):
            with self.subTest(table_dir=table_dir):
                state = to_action(fresh(2))
                state["direction"] = table_dir
                board(state, [
                    (0, 0, "k-orange-0", "kitten"), (1, 0, "k-black-0", "kitten"),
                    (0, 1, "k-black-1", "kitten"),
                ])
                card = card_with(2, "KO", printed_dir)
                give(state, "p0", goals=[card])
                placements = legal_goal_placements(state, "p0")
                self.assertEqual(sorted(entry["dir"] for entry in placements), allowed)
                _, error = EntropyCatsGame.apply_action(state, "p0", {
                    "type": "place_goal", "turn": 1, "card": card, "cell": [0, 0], "dir": (table_dir + 3) % 4,
                })
                self.assertIsNotNone(error)
                self.assertIn(card, state["players"]["p0"]["goals"])
                chosen = next(entry for entry in placements if entry["cells"][0] == [0, 0])
                _, error = EntropyCatsGame.apply_action(state, "p0", {
                    "type": "place_goal", "turn": 1, "card": card, "cell": chosen["cells"][0], "dir": chosen["dir"],
                })
                self.assertIsNone(error)
                self.assertEqual(state["direction"], table_dir)
                self.assertEqual(state["placed"][-1]["cells"], chosen["cells"])
                self.assertEqual(cell_face(state, ",".join(map(str, chosen["cells"][1])))["kind"], "paw")

    def test_first_goal_can_rotate_and_its_placed_axis_sets_the_table(self):
        state = to_action(fresh(2))
        board(state, [(0, 0, "k-orange-0", "kitten"), (0, 1, "k-black-0", "kitten")])
        card = card_with(2, "KO", 3)
        give(state, "p0", goals=[card])
        _, error = EntropyCatsGame.apply_action(state, "p0", {
            "type": "place_goal", "turn": 1, "card": card, "cell": [0, 0], "dir": 0,
        })
        self.assertIsNone(error)
        self.assertEqual(state["direction"], 0)

    def test_bidirectional_variant_allows_both_axes(self):
        state = to_action(fresh(2, bidirectional=True))
        state["direction"] = 1
        board(state, [
            (0, 0, "k-orange-0", "kitten"),
            (1, 0, "k-black-0", "kitten"),
            (0, 1, "k-black-1", "kitten"),
        ])
        give(state, "p0", goals=[card_with(2, "KO", 3)])
        directions = sorted(entry["dir"] for entry in legal_goal_placements(state, "p0"))
        self.assertEqual(directions, [0, 1, 2, 3])

    def test_paw_half_sits_in_the_printed_direction(self):
        for direction, offset in PAW_OFFSET.items():
            state = to_action(fresh(2))
            x, y = offset
            board(state, [(0, 0, "k-orange-0", "kitten"), (x, y, "k-black-0", "kitten")])
            give(state, "p0", goals=[card_with(2, "KO", direction)])
            placements = legal_goal_placements(state, "p0")
            own = [entry for entry in placements if entry["dir"] == direction]
            self.assertEqual(len(own), 1, direction)
            self.assertEqual(own[0]["cells"], [[0, 0], [x, y]], direction)


class SwapTest(unittest.TestCase):
    def test_same_level_swap_goes_to_the_bottom_of_the_pile(self):
        state = to_action(fresh(2))
        give(state, "p0", goals=[card_with(2, "KO", 0)])
        state["goal_piles"]["2"] = [card_with(2, "KK", 1), card_with(2, "OO", 2)]
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "swap_goal", "turn": 1, "card": card_with(2, "KO", 0), "mode": "same",
        })
        self.assertEqual(state["players"]["p0"]["goals"], [card_with(2, "KK", 1)])
        self.assertEqual(state["goal_piles"]["2"][-1], card_with(2, "KO", 0))
        self.assertTrue(state["turn_flags"]["swapped"])

    def test_downgrade_takes_two_lower_cards(self):
        state = to_action(fresh(2))
        give(state, "p0", goals=[card_with(3, "KKO", 0)])
        state["goal_piles"]["2"] = [card_with(2, "KK", 1), card_with(2, "OO", 2), card_with(2, "KO", 3)]
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "swap_goal", "turn": 1, "card": card_with(3, "KKO", 0), "mode": "down",
        })
        self.assertEqual(state["players"]["p0"]["goals"], [card_with(2, "KK", 1), card_with(2, "OO", 2)])
        self.assertEqual(state["goal_piles"]["3"][-1], card_with(3, "KKO", 0))

    def test_a_downgrade_only_reaches_the_next_level_down(self):
        state = to_action(fresh(2))
        give(state, "p0", goals=[card_with(4, "KKOO", 0)])
        state["goal_piles"]["3"] = [card_with(3, "KKO", 1), card_with(3, "KOO", 2)]
        state["goal_piles"]["2"] = [card_with(2, "KK", 3), card_with(2, "OO", 0)]
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "swap_goal", "turn": 1, "card": card_with(4, "KKOO", 0), "mode": "down",
        })
        self.assertEqual(state["players"]["p0"]["goals"], [card_with(3, "KKO", 1), card_with(3, "KOO", 2)])
        self.assertEqual(len(state["goal_piles"]["2"]), 2)

    def test_only_one_swap_per_turn(self):
        state = to_action(fresh(2))
        give(state, "p0", goals=[card_with(2, "KO", 0), card_with(2, "KK", 1)])
        state["goal_piles"]["2"] = [card_with(2, "OO", 2), card_with(2, "OO", 3)]
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "swap_goal", "turn": 1, "card": card_with(2, "KO", 0), "mode": "same",
        })
        self.assertNotIn("swap_goal", EntropyCatsGame.get_legal_actions(state, "p0"))


class EndOfTurnTest(unittest.TestCase):
    def test_paw_prints_over_the_limit_force_a_cleanup(self):
        state = to_action(fresh(2))
        board(state, [
            (0, 0, "k-orange-0", "kitten"),
            (1, 0, card_with(2, "KO", 3), "paws"),
            (2, 0, "k-orange-1", "kitten"),
            (3, 0, card_with(2, "KO", 3), "paws"),
            (4, 0, "k-orange-2", "kitten"),
            (5, 0, card_with(2, "KO", 3), "paws"),
        ])
        give(state, "p0", goals=[card_with(2, "KO", 0)])
        EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})
        self.assertEqual(state["stage"], STAGE_CLEANUP)
        self.assertEqual(len(state["board"]), 6)
        EntropyCatsGame.apply_action(state, "p0", {"type": "cover_paw", "turn": 1, "cell": [1, 0]})
        self.assertEqual(state["stage"], STAGE_CLEANUP)
        EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})
        self.assertEqual(state["stage"], STAGE_RESULT)

    def test_two_paw_prints_do_not_force_a_cleanup(self):
        state = to_action(fresh(2))
        board(state, [
            (0, 0, "k-orange-0", "kitten"),
            (1, 0, card_with(2, "KO", 3), "paws"),
            (2, 0, "k-orange-1", "kitten"),
            (3, 0, card_with(2, "KO", 3), "paws"),
        ])
        give(state, "p0", goals=[card_with(2, "KO", 0)])
        EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})
        self.assertEqual(state["stage"], STAGE_RESULT)
        self.assertEqual(PAW_LIMIT, 2)


class GameEndTest(unittest.TestCase):
    def test_emptying_the_kitten_pile_ends_the_game(self):
        state = fresh(2)
        state["kitten_piles"][ORANGE] = []
        give(state, "p0", goals=[card_with(2, "KO", 0), card_with(2, "KK", 1)])
        state["kitten_piles"][BLACK] = ["k-black-0"]
        state["board"] = {}
        state["board"]["0,0"] = [{"card": "k-black-1", "half": "kitten"}]
        state["kitten_piles"][ORANGE] = []
        state["turn_flags"]["rolled"] = False
        state["stage"] = STAGE_PREP
        state["turn"] = 2
        state["players"]["p0"]["reserve"] = []
        for _ in range(20):
            if state["stage"] == STAGE_GAME_OVER:
                break
            if state["stage"] == STAGE_PREP:
                EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": state["turn"]})
            elif state["stage"] == STAGE_ACTION:
                EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": state["turn"]})
            elif state["stage"] == STAGE_RESULT:
                for pid in state["turn_order"]:
                    EntropyCatsGame.apply_action(state, pid, {"type": "continue", "turn": state["turn"]})
                if state["current_player"] if False else True:
                    pass
        self.assertEqual(state["stage"], STAGE_GAME_OVER)
        self.assertTrue(state["game_over"])
        self.assertIsNotNone(state["winner"])

    def test_finishing_the_hand_starts_a_compensation_round(self):
        state = to_action(fresh(3))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "k-black-0", "kitten")])
        give(state, "p0", goals=[card_with(2, "KO", 3)])
        give(state, "p1", goals=[card_with(2, "KO", 0), card_with(2, "KK", 1)])
        give(state, "p2", goals=[card_with(2, "KO", 0), card_with(2, "KK", 1)])
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "place_goal", "turn": 1, "card": card_with(2, "KO", 3), "cell": [0, 0], "dir": 3,
        })
        self.assertTrue(state["players"]["p0"]["finished"])
        self.assertTrue(state["final_round"])
        self.assertEqual(state["final_pending"], ["p1", "p2"])
        EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})
        self.assertEqual(state["stage"], STAGE_RESULT)
        for pid in state["turn_order"]:
            EntropyCatsGame.apply_action(state, pid, {"type": "continue", "turn": 1})
        self.assertEqual(_current_player(state), "p1")
        EntropyCatsGame.apply_action(state, "p1", {"type": "roll", "turn": state["turn"]})
        EntropyCatsGame.apply_action(state, "p1", {"type": "end_turn", "turn": state["turn"]})
        for pid in state["turn_order"]:
            EntropyCatsGame.apply_action(state, pid, {"type": "continue", "turn": state["turn"]})
        self.assertEqual(_current_player(state), "p2")
        EntropyCatsGame.apply_action(state, "p2", {"type": "roll", "turn": state["turn"]})
        EntropyCatsGame.apply_action(state, "p2", {"type": "end_turn", "turn": state["turn"]})
        self.assertEqual(state["stage"], STAGE_GAME_OVER)
        self.assertEqual(state["winner"], "p0")
        self.assertEqual(state["ranking"][0], "p0")

    def test_ranking_uses_remaining_cats_then_seat_order(self):
        state = to_action(fresh(3))
        give(state, "p0", goals=[card_with(4, "KKKK", 0)])
        give(state, "p1", goals=[card_with(2, "KO", 0)])
        give(state, "p2", goals=[card_with(2, "KO", 0)])
        state["stage"] = STAGE_ACTION
        EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})
        from game.entropy_cats import _finalize
        _finalize(state)
        self.assertEqual(state["ranking"], ["p1", "p2", "p0"])


class ItemTest(unittest.TestCase):
    def test_newton_wand_lifts_the_paw_rule_for_one_turn(self):
        state = to_action(fresh(2))
        board(state, [
            (0, 0, "k-orange-0", "kitten"),
            (1, 0, "k-black-0", "kitten"),
            (2, 0, card_with(2, "KO", 3), "paws"),
            (3, 0, "k-orange-1", "kitten"),
        ])
        give(state, "p0", goals=[card_with(2, "KO", 3)], items=["i-newton_wand-0"])
        self.assertEqual(legal_goal_placements(state, "p0"), [])
        EntropyCatsGame.apply_action(state, "p0", {"type": "play_item", "turn": 1, "card": "i-newton_wand-0"})
        self.assertGreaterEqual(len(legal_goal_placements(state, "p0")), 1)

    def test_oppenheimer_coil_opens_four_cat_cells(self):
        state = to_action(fresh(2))
        board(state, [
            (0, 0, card_with(4, "KKOO", 3), "cats"),
            (1, 0, card_with(4, "KKOO", 3), "paws"),
            (4, 0, card_with(4, "KKKK", 3), "cats"),
            (4, 0, "i-occam_razor-0", "paws"),
            (5, 0, card_with(4, "KKKK", 3), "paws"),
        ])
        give(state, "p0", reserve=["k-black-0"], items=["i-oppenheimer_coil-0"])
        self.assertNotIn("0,0", legal_kitten_cells(state))
        self.assertNotIn("5,0", legal_kitten_cells(state))
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-oppenheimer_coil-0",
        })[1])
        legal = legal_kitten_cells(state)
        self.assertTrue({"0,0", "1,0", "5,0"}.issubset(legal))
        self.assertNotIn("4,0", legal)
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "place_kitten", "turn": 1, "card": "k-black-0", "cell": [0, 0],
        })[1])
        self.assertEqual(cell_face(state, "0,0")["cats"], [BLACK])

    def test_murphy_litter_negates_the_next_targeted_item(self):
        state = to_action(fresh(2))
        give(state, "p0", items=["i-faraday_cage-0"])
        give(state, "p1", items=["i-murphy_litter-0"], goals=[card_with(2, "KO", 0)])
        EntropyCatsGame.apply_action(state, "p1", {"type": "play_item", "turn": 1, "card": "i-murphy_litter-0"})
        self.assertEqual(state["players"]["p1"]["shield"], 1)
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-faraday_cage-0", "target_player": "p1",
        })
        self.assertEqual(state["players"]["p1"]["shield"], 0)
        self.assertEqual(state["players"]["p1"]["dice_penalty"], 0)
        view = EntropyCatsGame.get_public_view(state, "p1")
        self.assertIn("挡下了法拉第的猫笼", view["turn_flags"]["item_message"])

    def test_occam_razor_turns_a_cat_cell_into_a_paw(self):
        state = to_action(fresh(2))
        board(state, [(0, 0, "k-orange-0", "kitten")])
        give(state, "p0", items=["i-occam_razor-0"])
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-occam_razor-0", "target_cell": [0, 0],
        })
        self.assertEqual(cell_face(state, "0,0")["kind"], "paw")

    def test_mendel_can_recolours_a_kitten(self):
        state = to_action(fresh(2))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "k-black-0", "kitten")])
        give(state, "p0", items=["i-mendel_can-0"])
        option = EntropyCatsGame.get_public_view(state, "p0")["legal_items"][0]
        self.assertEqual(option["targets"]["cells_by_color"], {BLACK: [[0, 0]], ORANGE: [[1, 0]]})
        action = {"type": "play_item", "turn": 1, "card": "i-mendel_can-0", "target_cell": [0, 0], "color": ORANGE}
        before = copy.deepcopy(state)
        self.assertIsNotNone(EntropyCatsGame.apply_action(state, "p0", action)[1])
        self.assertEqual(state, before)
        action["color"] = BLACK
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", action)[1])
        self.assertEqual(cell_face(state, "0,0")["cats"], [BLACK])

    def test_matthew_nest_forces_the_next_player_to_cover_it(self):
        state = to_action(fresh(2))
        board(state, [(0, 0, "k-orange-0", "kitten")])
        give(state, "p0", items=["i-matthew_nest-0"], reserve=["k-black-0"])
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-matthew_nest-0", "target_cell": [1, 0],
        })
        self.assertEqual(cell_face(state, "1,0")["kind"], "nest")
        self.assertEqual(state["nest"], {"cell": "1,0", "player": "p1"})
        # Whoever laid the nest is not restricted by it.
        self.assertGreater(len(legal_kitten_cells(state, "p0")), 1)
        EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})
        for pid in state["turn_order"]:
            EntropyCatsGame.apply_action(state, pid, {"type": "continue", "turn": 1})
        self.assertEqual(state["nest"], {"cell": "1,0", "player": "p1"})
        self.assertEqual(legal_kitten_cells(state, "p1"), ["1,0"])
        EntropyCatsGame.apply_action(state, "p1", {"type": "roll", "turn": state["turn"]})
        state["players"]["p1"]["reserve"] = ["k-black-1"]
        EntropyCatsGame.apply_action(state, "p1", {
            "type": "place_kitten", "turn": state["turn"], "card": "k-black-1", "cell": [1, 0],
        })
        self.assertIsNone(state["nest"])
        self.assertEqual(cell_face(state, "1,0")["kind"], "cat")

    def test_galileo_disc_swaps_goal_cards(self):
        state = to_action(fresh(2))
        give(state, "p0", goals=[card_with(2, "KO", 0)], items=["i-galileo_disc-0"])
        give(state, "p1", goals=[card_with(3, "KKO", 1)])
        EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-galileo_disc-0",
            "target_player": "p1", "target_card": "goals-1-0",
            "own_card": card_with(2, "KO", 0),
        })
        self.assertEqual(state["players"]["p0"]["goals"], [card_with(3, "KKO", 1)])
        self.assertEqual(state["players"]["p1"]["goals"], [card_with(2, "KO", 0)])

    def test_only_one_item_per_turn(self):
        state = to_action(fresh(2))
        give(state, "p0", items=["i-newton_wand-0", "i-newton_wand-1"])
        EntropyCatsGame.apply_action(state, "p0", {"type": "play_item", "turn": 1, "card": "i-newton_wand-0"})
        self.assertNotIn("play_item", EntropyCatsGame.get_legal_actions(state, "p0"))

    def test_duel_mode_has_no_items(self):
        state = to_action(fresh(2, mode=MODE_DUEL))
        give(state, "p0", items=["i-newton_wand-0"])
        self.assertNotIn("play_item", EntropyCatsGame.get_legal_actions(state, "p0"))
        self.assertEqual(state["config"]["mode"], MODE_DUEL)


class FlowRegressionTest(unittest.TestCase):
    def cleanup_state(self):
        state = to_action(fresh(2, seed=216))
        board(state, [
            (0, 0, "k-orange-0", "kitten"),
            (1, 0, "g2-KO-3", "paws"),
            (2, 0, "k-orange-1", "kitten"),
            (3, 0, "g2-KO-1", "paws"),
            (4, 0, "k-orange-2", "kitten"),
            (5, 0, "g2-KK-3", "paws"),
        ])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})[1])
        return state

    def test_cleanup_cannot_be_skipped(self):
        state = self.cleanup_state()
        before = copy.deepcopy(state)
        error = EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})[1]
        self.assertIsNotNone(error)
        self.assertEqual(state, before)

    def test_cleanup_covers_isolated_paw_prints_even_after_the_last_cat_is_removed(self):
        state = to_action(fresh(2, seed=216))
        board(state, [
            (-1, 0, "g2-KO-1", "paws"), (0, 0, "k-orange-0", "kitten"), (1, 0, "g2-KO-3", "paws"),
        ])
        state["players"]["p0"]["items"] = ["i-occam_razor-0"]
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-occam_razor-0", "target_cell": [0, 0],
        })[1])
        self.assertEqual(legal_kitten_cells(state, "p0"), [])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})[1])
        self.assertEqual(state["stage"], STAGE_CLEANUP)
        self.assertEqual(EntropyCatsGame.get_public_view(state, "p0")["legal_cover_cells"], [[-1, 0], [0, 0], [1, 0]])
        with mock.patch("game.entropy_cats._roll_dice", return_value=[ORANGE]):
            self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
                "type": "cover_paw", "turn": 1, "cell": [1, 0],
            })[1])
        self.assertEqual(cell_face(state, "1,0")["kind"], "cat")
        self.assertEqual(EntropyCatsGame.get_public_view(state, "p0")["paw_count"], PAW_LIMIT)

    def test_covering_a_paw_with_another_paw_does_not_reset_the_idle_count(self):
        state = to_action(fresh(2, seed=216))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "g2-KO-3", "paws")])
        state["idle_turns"] = 1
        state["players"]["p0"]["items"] = ["i-lomonosov_pad-0"]
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-lomonosov_pad-0", "target_cell": [1, 0],
        })[1])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})[1])
        self.assertEqual(state["stage"], STAGE_GAME_OVER)

    def test_cleanup_stops_at_the_paw_limit(self):
        state = self.cleanup_state()
        with mock.patch("game.entropy_cats._roll_dice", return_value=[ORANGE]):
            error = EntropyCatsGame.apply_action(state, "p0", {"type": "cover_paw", "turn": 1, "cell": [1, 0]})[1]
        self.assertIsNone(error)
        view = EntropyCatsGame.get_public_view(state, "p0")
        self.assertEqual(view["paw_count"], PAW_LIMIT)
        self.assertEqual(view["legal_cover_cells"], [])
        self.assertIn("end_turn", view["legal_actions"])
        self.assertNotIn("cover_paw", view["legal_actions"])
        before = copy.deepcopy(state)
        self.assertIsNotNone(EntropyCatsGame.apply_action(state, "p0", {"type": "cover_paw", "turn": 1, "cell": [3, 0]})[1])
        self.assertEqual(state, before)
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})[1])
        self.assertEqual(state["stage"], STAGE_RESULT)

    def test_last_kitten_ends_every_draw_path_immediately(self):
        for source in ("roll", "take_bonus", "skinner_bowl", "hawking_hole", "cover_paw"):
            with self.subTest(source=source):
                state = fresh(2, seed=216)
                state["kitten_piles"][ORANGE] = ["k-orange-24"]
                player_id = "p0"
                destination = state["players"][player_id]["reserve"]
                action = {"type": source, "turn": 1}
                if source == "take_bonus":
                    state["turn_flags"]["rolled"] = True
                    state["turn_flags"]["bonus_pending"] = True
                    action["color"] = ORANGE
                elif source in ("skinner_bowl", "hawking_hole"):
                    to_action(state)
                    state["players"][player_id]["items"] = [f"i-{source}-0"]
                    action = {"type": "play_item", "turn": 1, "card": f"i-{source}-0"}
                    if source == "hawking_hole":
                        action["target_player"] = "p1"
                        state["players"]["p1"]["reserve"] = ["k-black-24", "k-black-23"]
                elif source == "cover_paw":
                    state = self.cleanup_state()
                    state["kitten_piles"][ORANGE] = ["k-orange-24"]
                    action["cell"] = [1, 0]
                faces = [ORANGE, BLACK] if source == "hawking_hole" else [ORANGE]
                with mock.patch("game.entropy_cats._roll_dice", return_value=faces):
                    self.assertIsNone(EntropyCatsGame.apply_action(state, player_id, action)[1])
                self.assertTrue(state["game_over"])
                self.assertEqual(state["stage"], STAGE_GAME_OVER)
                self.assertEqual(state["deck_out"], ORANGE)
                self.assertEqual(state["kitten_piles"][ORANGE], [])
                if source == "cover_paw":
                    self.assertEqual(cell_face(state, "1,0")["card"], "k-orange-24")
                elif source == "hawking_hole":
                    self.assertEqual(state["players"]["p1"]["reserve"], ["k-orange-24"])
                    self.assertEqual(state["turn_flags"]["reserve_draw"]["requested"], 2)
                    self.assertEqual(state["turn_flags"]["reserve_draw"]["drawn"], 1)
                else:
                    self.assertIn("k-orange-24", destination)

    def test_roll_stops_before_drawing_another_colour_after_deck_out(self):
        state = fresh(2, seed=216)
        state["turn"] = 2
        state["kitten_piles"][ORANGE] = ["k-orange-24"]
        black_pile = list(state["kitten_piles"][BLACK])
        with mock.patch("game.entropy_cats._roll_dice", return_value=[ORANGE, BLACK, BLACK]):
            self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": 2})[1])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["kitten_piles"][BLACK], black_pile)
        self.assertEqual(state["last_roll"], [ORANGE])
        self.assertEqual(state["turn_flags"]["reserve_draw"]["requested"], 3)
        self.assertEqual(state["turn_flags"]["reserve_draw"]["drawn"], 1)

    def test_a_round_without_board_changes_ends_despite_reserve_refills(self):
        state = fresh(2, mode=MODE_NO_ITEMS, seed=216)
        original = copy.deepcopy(state["board"])
        with mock.patch("game.entropy_cats._roll_dice", side_effect=[[ORANGE], [ORANGE, BLACK, ORANGE]]):
            for player_id in state["turn_order"]:
                turn = state["turn"]
                self.assertIsNone(EntropyCatsGame.apply_action(state, player_id, {"type": "roll", "turn": turn})[1])
                self.assertIsNone(EntropyCatsGame.apply_action(state, player_id, {"type": "end_turn", "turn": turn})[1])
                if not state["game_over"]:
                    for waiting_id in state["turn_order"]:
                        self.assertIsNone(EntropyCatsGame.apply_action(state, waiting_id, {"type": "continue", "turn": turn})[1])
        self.assertEqual(state["board"], original)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["idle_turns"], 2)

    def test_board_changes_reset_the_idle_counter(self):
        state = to_action(fresh(2, seed=216))
        state["idle_turns"] = 1
        give(state, "p0", reserve=["k-orange-24"])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "place_kitten", "turn": 1, "card": "k-orange-24", "cell": [1, 0],
        })[1])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})[1])
        self.assertEqual(state["idle_turns"], 0)

    def test_nest_cannot_be_bypassed_when_a_kitten_is_available(self):
        state = to_action(fresh(2, seed=216))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "i-matthew_nest-0", "nest")])
        state["nest"] = {"cell": "1,0", "player": "p0"}
        state["players"]["p0"]["reserve"] = ["k-black-24"]
        state["players"]["p0"]["items"] = ["i-newton_wand-0"]
        self.assertEqual(EntropyCatsGame.get_legal_actions(state, "p0"), ["place_kitten"])
        before = copy.deepcopy(state)
        self.assertIsNotNone(EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})[1])
        self.assertEqual(state, before)
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "place_kitten", "turn": 1, "card": "k-black-24", "cell": [1, 0],
        })[1])
        self.assertIsNone(state["nest"])
        self.assertIn("end_turn", EntropyCatsGame.get_legal_actions(state, "p0"))

    def test_a_covered_nest_does_not_restrict_the_next_player(self):
        state = to_action(fresh(2, seed=216))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "i-matthew_nest-0", "nest")])
        state["nest"] = {"cell": "1,0", "player": "p1"}
        state["players"]["p0"]["reserve"] = ["k-black-24"]
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "place_kitten", "turn": 1, "card": "k-black-24", "cell": [1, 0],
        })[1])
        self.assertIsNone(state["nest"])

    def test_an_isolated_nest_does_not_block_other_kitten_placements(self):
        state = to_action(fresh(2, seed=216))
        board(state, [
            (0, 0, "i-matthew_nest-0", "nest"), (1, 0, "k-orange-0", "kitten"), (2, 0, "k-black-0", "kitten"),
        ])
        state["nest"] = {"cell": "0,0", "player": "p0"}
        state["players"]["p0"]["reserve"] = ["k-orange-1", "k-orange-2"]
        give(state, "p1", goals=["g2-KO-1", "g2-KK-0"], items=["i-tesla_collar-0"])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p1", {
            "type": "play_item", "turn": 1, "card": "i-tesla_collar-0",
            "target_card": "g2-KO-1", "target_cell": [2, 0], "dir": 1,
        })[1])
        self.assertIn("1,0", legal_kitten_cells(state, "p0"))
        self.assertNotIn("0,0", legal_kitten_cells(state, "p0"))
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "place_kitten", "turn": 1, "card": "k-orange-1", "cell": [1, 0],
        })[1])
        self.assertEqual(legal_kitten_cells(state, "p0"), ["0,0"])
        self.assertNotIn("end_turn", EntropyCatsGame.get_legal_actions(state, "p0"))


class ItemRegressionTest(unittest.TestCase):
    def test_instant_items_work_before_a_roll_and_during_cleanup(self):
        for stage in (STAGE_PREP, STAGE_CLEANUP):
            for player_id, target_id in (("p0", "p1"), ("p1", "p0")):
                with self.subTest(stage=stage, player=player_id):
                    state = fresh(2, seed=216)
                    state["stage"] = stage
                    state["players"][player_id]["items"] = ["i-faraday_cage-0"]
                    self.assertIsNone(EntropyCatsGame.apply_action(state, player_id, {
                        "type": "play_item", "turn": 1, "card": "i-faraday_cage-0", "target_player": target_id,
                    })[1])
                    self.assertEqual(state["players"][target_id]["dice_penalty"], 1)
                    self.assertEqual(state["stage"], stage)

    def test_cage_reduces_the_next_preparation_roll(self):
        state = fresh(2, seed=216)
        state["players"]["p1"]["items"] = ["i-faraday_cage-0"]
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p1", {
            "type": "play_item", "turn": 1, "card": "i-faraday_cage-0", "target_player": "p0",
        })[1])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": 1})[1])
        self.assertEqual(state["last_roll"], [])
        self.assertEqual(state["players"]["p0"]["dice_penalty"], 0)
        draw = state["turn_flags"]["reserve_draw"]
        self.assertEqual((draw["requested"], draw["drawn"]), (0, 0))
        self.assertEqual(draw["dice"]["penalty"], 1)

    def test_cage_survives_skipping_a_full_reserve_and_applies_to_the_next_roll(self):
        state = fresh(2, seed=216)
        target = state["players"]["p0"]
        target["reserve"] = [state["kitten_piles"][BLACK].pop() for _ in range(3)]
        state["players"]["p1"]["items"] = ["i-faraday_cage-0"]
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p1", {
            "type": "play_item", "turn": 1, "card": "i-faraday_cage-0", "target_player": "p0",
        })[1])
        self.assertEqual(dice_count(state, "p0"), 0)
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": 1})[1])
        self.assertEqual(target["dice_penalty"], 1)
        target["reserve"].clear()
        state["turn"] = 3
        state["stage"] = STAGE_PREP
        state["turn_flags"]["rolled"] = False
        self.assertEqual(dice_count(state, "p0"), 2)
        with mock.patch("game.entropy_cats._roll_dice", return_value=[ORANGE, BLACK]) as roll:
            self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "roll", "turn": 3})[1])
        roll.assert_called_once_with(state, 2)
        self.assertEqual(target["dice_penalty"], 0)
        self.assertEqual(len(target["reserve"]), 2)

    def test_hawking_refills_the_same_number_and_cannot_target_an_empty_reserve(self):
        state = to_action(fresh(2, seed=216))
        player = state["players"]["p0"]
        player["items"] = ["i-hawking_hole-0"]
        player["goals"] = player["goals"][:1]
        player["reserve"] = [state["kitten_piles"][BLACK].pop() for _ in range(3)]
        player["shield"] = 1
        view = EntropyCatsGame.get_public_view(state, "p0")
        self.assertEqual(view["legal_items"][0]["targets"]["players"], ["p0"])
        action = {"type": "play_item", "turn": 1, "card": "i-hawking_hole-0", "target_player": "p1"}
        before = copy.deepcopy(state)
        self.assertIsNotNone(EntropyCatsGame.apply_action(state, "p0", action)[1])
        self.assertEqual(state, before)
        action["target_player"] = "p0"
        with mock.patch("game.entropy_cats._roll_dice", return_value=[ORANGE, ORANGE, BLACK]) as roll:
            self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", action)[1])
        roll.assert_called_once_with(state, 3)
        self.assertEqual(player["shield"], 1)
        self.assertEqual([kitten_color(card) for card in player["reserve"]], [ORANGE, ORANGE, BLACK])
        observer = EntropyCatsGame.get_public_view(state, "p1")
        self.assertEqual(observer["turn_flags"]["reserve_draw"], {
            "player": "p0", "source": "hawking_hole", "requested": 3, "drawn": 3,
        })
        self.assertIn("重抽了 3/3 张", observer["turn_flags"]["item_message"])

    def test_tesla_is_rejected_on_its_owners_turn_without_changes(self):
        state = to_action(fresh(2, seed=216))
        board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "k-black-0", "kitten")])
        give(state, "p0", goals=["g2-KO-3"], items=["i-tesla_collar-0"])
        before = copy.deepcopy(state)
        error = EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-tesla_collar-0",
            "target_card": "g2-KO-3", "target_cell": [0, 0], "dir": 3,
        })[1]
        self.assertIsNotNone(error)
        self.assertEqual(state, before)

    def test_tesla_preserves_the_chosen_direction_off_turn(self):
        for stage in (STAGE_PREP, STAGE_ACTION, STAGE_CLEANUP):
            with self.subTest(stage=stage):
                state = fresh(2, seed=216)
                state["stage"] = stage
                board(state, [(0, 0, "k-orange-0", "kitten"), (0, 1, "k-black-0", "kitten"), (0, -1, "k-black-1", "kitten")])
                state["direction"] = 0
                give(state, "p1", goals=["g2-KO-3"], items=["i-tesla_collar-0"])
                self.assertIsNone(EntropyCatsGame.apply_action(state, "p1", {
                    "type": "play_item", "turn": 1, "card": "i-tesla_collar-0",
                    "target_card": "g2-KO-3", "target_cell": [0, 0], "dir": 2,
                })[1])
                self.assertEqual(state["placed"][-1]["dir"], 2)
                self.assertEqual(cell_face(state, "0,-1")["kind"], "paw")
                self.assertTrue(state["players"]["p1"]["finished"])

    def test_tesla_winner_does_not_consume_the_already_active_players_compensation_turn(self):
        for count, compensation_order in ((2, ["p0"]), (3, ["p2", "p0"])):
            with self.subTest(count=count):
                state = to_action(fresh(count, seed=216))
                board(state, [(0, 0, "k-orange-0", "kitten"), (1, 0, "k-black-0", "kitten")])
                give(state, "p1", goals=["g2-KO-3"], items=["i-tesla_collar-0"])
                self.assertIsNone(EntropyCatsGame.apply_action(state, "p1", {
                    "type": "play_item", "turn": 1, "card": "i-tesla_collar-0",
                    "target_card": "g2-KO-3", "target_cell": [0, 0], "dir": 3,
                })[1])
                state = EntropyCatsGame.deserialize(EntropyCatsGame.serialize(state))
                self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {"type": "end_turn", "turn": 1})[1])
                for player_id in compensation_order:
                    self.assertEqual(state["stage"], STAGE_RESULT)
                    turn = state["turn"]
                    for pid in state["turn_order"]:
                        self.assertIsNone(EntropyCatsGame.apply_action(state, pid, {"type": "continue", "turn": turn})[1])
                    self.assertEqual(_current_player(state), player_id)
                    self.assertEqual(state["stage"], STAGE_PREP)
                    turn = state["turn"]
                    with mock.patch("game.entropy_cats._roll_dice", return_value=[ORANGE]):
                        self.assertIsNone(EntropyCatsGame.apply_action(state, player_id, {"type": "roll", "turn": turn})[1])
                    self.assertIsNone(EntropyCatsGame.apply_action(state, player_id, {"type": "end_turn", "turn": turn})[1])
                self.assertEqual(state["stage"], STAGE_GAME_OVER)
                self.assertEqual(state["winner"], "p1")

    def test_tesla_finisher_no_longer_waits_for_a_compensation_turn(self):
        state = to_action(fresh(3, seed=216))
        board(state, [
            (0, 0, "k-orange-0", "kitten"), (1, 0, "k-black-0", "kitten"),
            (2, 0, "k-orange-1", "kitten"), (3, 0, "k-black-1", "kitten"),
        ])
        give(state, "p0", goals=["g2-KO-3"], reserve=["k-orange-2"])
        give(state, "p2", goals=["g2-KO-1"], items=["i-tesla_collar-0"])
        for action in (
            {"type": "place_goal", "turn": 1, "card": "g2-KO-3", "cell": [0, 0], "dir": 3},
            {"type": "place_kitten", "turn": 1, "card": "k-orange-2", "cell": [1, 0]},
            {"type": "end_turn", "turn": 1},
        ):
            self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", action)[1])
        for pid in state["turn_order"]:
            self.assertIsNone(EntropyCatsGame.apply_action(state, pid, {"type": "continue", "turn": 1})[1])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p2", {
            "type": "play_item", "turn": state["turn"], "card": "i-tesla_collar-0",
            "target_card": "g2-KO-1", "target_cell": [3, 0], "dir": 1,
        })[1])
        self.assertEqual(state["final_pending"], ["p1"])

    def test_invalid_hidden_card_targets_do_not_consume_cards_or_shields(self):
        for item_id, zone in (("galileo_disc", "goals"), ("archimedes_crowbar", "items")):
            for target in (f"{zone}-2-0", f"{zone}-1-999", "g2-KO-0"):
                with self.subTest(item=item_id, target=target):
                    state = to_action(fresh(3, seed=216))
                    state["players"]["p0"]["items"] = [f"i-{item_id}-0"]
                    state["players"]["p1"]["shield"] = 1
                    action = {
                        "type": "play_item", "turn": 1, "card": f"i-{item_id}-0",
                        "target_player": "p1", "target_card": target,
                    }
                    if item_id == "galileo_disc":
                        action["own_card"] = state["players"]["p0"]["goals"][0]
                    before = copy.deepcopy(state)
                    self.assertIsNotNone(EntropyCatsGame.apply_action(state, "p0", action)[1])
                    self.assertEqual(state, before)

    def test_crowbar_blind_pick_can_be_played_for_free_without_leaking_it(self):
        state = to_action(fresh(2, seed=216))
        give(state, "p0", items=["i-archimedes_crowbar-0"])
        give(state, "p1", items=["i-newton_wand-0"])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-archimedes_crowbar-0",
            "target_player": "p1", "target_card": "items-1-0",
        })[1])
        self.assertIn("i-newton_wand-0", state["players"]["p0"]["items"])
        self.assertIsNone(EntropyCatsGame.get_public_view(state, "p1")["turn_flags"]["free_item"])
        self.assertIsNone(EntropyCatsGame.apply_action(state, "p0", {
            "type": "play_item", "turn": 1, "card": "i-newton_wand-0",
        })[1])
        self.assertTrue(state["turn_flags"]["no_paw_rule"])

    def test_target_options_do_not_reveal_opponents_cards(self):
        for item_id, zone in (("galileo_disc", "goals"), ("archimedes_crowbar", "items")):
            with self.subTest(item=item_id):
                state = to_action(fresh(3, seed=216))
                state["players"]["p0"]["items"] = [f"i-{item_id}-0"]
                view = EntropyCatsGame.get_public_view(state, "p0")
                option = next(entry for entry in view["legal_items"] if entry["type"] == item_id)
                for target_id in ("p1", "p2"):
                    self.assertIsNone(view["players"][state["turn_order"].index(target_id)][zone])
                    self.assertEqual(len(option["targets"]["cards"][target_id]), len(state["players"][target_id][zone]))
                    for card_id in state["players"][target_id][zone]:
                        self.assertNotIn(card_id, json.dumps(option))


class SerializationTest(unittest.TestCase):
    def test_round_trip(self):
        state = fresh(3)
        payload = EntropyCatsGame.serialize(state)
        restored = EntropyCatsGame.deserialize(payload)
        self.assertEqual(restored["turn_order"], state["turn_order"])
        self.assertEqual(restored["board"], state["board"])

    def test_rejects_a_broken_payload(self):
        state = EntropyCatsGame.serialize(fresh(2))
        state["board"]["0,0"][0]["half"] = "nonsense"
        with self.assertRaises(ValueError):
            EntropyCatsGame.deserialize(state)

    def test_rejects_an_unknown_card(self):
        state = EntropyCatsGame.serialize(fresh(2))
        state["players"][state["turn_order"][0]]["goals"].append("g9-ZZZZ-0")
        with self.assertRaises(ValueError):
            EntropyCatsGame.deserialize(state)

    def test_rejects_known_cards_in_the_wrong_zone(self):
        for zone, card_id in (("goals", "i-newton_wand-0"), ("items", "g2-KO-0"), ("reserve", "g2-KO-0")):
            with self.subTest(zone=zone):
                state = fresh(2, seed=216)
                state["players"]["p0"][zone] = [card_id]
                with self.assertRaises(ValueError):
                    EntropyCatsGame.deserialize(state)
        state = fresh(2, seed=216)
        state["item_pile"] = ["g2-KO-0"]
        with self.assertRaises(ValueError):
            EntropyCatsGame.deserialize(state)

    def test_rejects_bad_board_coordinates_and_card_halves(self):
        for key, card_id, half in (("bad,0", "k-orange-0", "kitten"), ("0,0", "i-newton_wand-0", "cats"), ("0,0", "g2-KO-0", "kitten")):
            with self.subTest(key=key, card=card_id, half=half):
                state = fresh(2, seed=216)
                state["board"] = {key: [{"card": card_id, "half": half}]}
                with self.assertRaises(ValueError):
                    EntropyCatsGame.deserialize(state)

    def test_rejects_missing_turn_flags(self):
        state = fresh(2, seed=216)
        del state["turn_flags"]["swapped"]
        with self.assertRaises(ValueError):
            EntropyCatsGame.deserialize(state)

    def test_rejects_a_nest_referencing_a_missing_player(self):
        state = fresh(2, seed=216)
        state["nest"] = {"cell": "0,0", "player": "missing"}
        with self.assertRaises(ValueError):
            EntropyCatsGame.deserialize(state)


class PublicViewTest(unittest.TestCase):
    def test_other_hands_stay_hidden(self):
        state = fresh(3)
        view = EntropyCatsGame.get_public_view(state, "p0")
        me = next(entry for entry in view["players"] if entry["player_id"] == "p0")
        other = next(entry for entry in view["players"] if entry["player_id"] == "p1")
        self.assertIsNotNone(me["goals"])
        self.assertIsNone(other["goals"])
        self.assertIsNone(other["items"])
        self.assertEqual(view["catalog"]["colors"], list(COLORS))

    def test_goal_piles_show_only_the_top_card(self):
        view = EntropyCatsGame.get_public_view(fresh(3), "p0")
        self.assertEqual(view["goal_piles"]["2"]["count"], 3)
        self.assertIsNotNone(view["goal_piles"]["2"]["top"])


class BotTest(unittest.TestCase):
    def test_bots_finish_a_game(self):
        state = fresh(3, seed=7)
        for _ in range(4000):
            if state["stage"] == STAGE_GAME_OVER:
                break
            for pid in state["turn_order"]:
                if state["stage"] == STAGE_GAME_OVER:
                    break
                action = EntropyCatsGame.bot_move(state, pid)
                if action is None:
                    continue
                error = EntropyCatsGame.apply_action(state, pid, action)[1]
                self.assertIsNone(error, f"{pid} {action} -> {error}")
        self.assertEqual(state["stage"], STAGE_GAME_OVER, "bots did not reach the end of the game")
        self.assertIsNotNone(state["winner"])
        self.assertEqual(len(state["ranking"]), 3)


class RoomIntegrationTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import app
        from tests.test_room_session import DummySio

        self.app = app
        self.saved = app.sio, app.DATA_DIR, dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_create("ec-host", {"name": "Alice", "game_type": "entropy_cats"})
        self.room = app.ROOMS[app.SESSIONS["ec-host"]["room_id"]]
        await app.on_room_join("ec-guest", {"name": "Bob", "room_id": self.room.room_id})
        for player in self.room.players:
            player.ready = True
        await app.on_room_start("ec-host", {"room_id": self.room.room_id, "config": {"seed": 216}})
        self.host_id = app.SESSIONS["ec-host"]["player_id"]
        self.guest_id = app.SESSIONS["ec-guest"]["player_id"]

    async def asyncTearDown(self):
        app = self.app
        app.sio, app.DATA_DIR, rooms, sessions = self.saved
        app.ROOMS.clear()
        app.ROOMS.update(rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(sessions)
        self.temp.cleanup()

    async def test_invalid_item_request_does_not_mutate_the_room(self):
        app, room = self.app, self.room
        state = to_action(room.game_state)
        state["players"][self.host_id]["items"] = ["i-galileo_disc-0"]
        before, version = copy.deepcopy(state), room.state_version
        await app.on_game_action("ec-host", {"action": {
            "type": "play_item", "turn": 1, "card": "i-galileo_disc-0",
            "target_player": self.guest_id, "target_card": "goals-1-999",
            "own_card": state["players"][self.host_id]["goals"][0],
        }})
        self.assertEqual(room.game_state, before)
        self.assertEqual(room.state_version, version)
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")
        self.assertEqual(app.sio.emits[-1]["to"], "ec-host")

    async def test_last_card_draw_updates_room_status_and_public_state(self):
        app, room = self.app, self.room
        state = room.game_state
        state["kitten_piles"][ORANGE] = ["k-orange-24"]
        version = room.state_version
        with mock.patch("game.entropy_cats._roll_dice", return_value=[ORANGE]):
            await app.on_game_action("ec-host", {"action": {"type": "roll", "turn": 1}})
        self.assertEqual(room.status, "game_over")
        self.assertEqual(room.state_version, version + 1)
        payloads = [entry["payload"] for entry in app.sio.emits if entry["event"] == "game:state"]
        self.assertTrue(payloads[-1]["view"]["game_over"])
        self.assertEqual(payloads[-1]["view"]["deck_out"], ORANGE)

    async def test_cleanup_and_continue_pause_work_through_room_handlers(self):
        app, room = self.app, self.room
        state = to_action(room.game_state)
        board(state, [
            (0, 0, "k-orange-0", "kitten"), (1, 0, "g2-KO-3", "paws"),
            (2, 0, "k-orange-1", "kitten"), (3, 0, "g2-KO-1", "paws"),
            (4, 0, "k-orange-2", "kitten"), (5, 0, "g2-KK-3", "paws"),
        ])
        await app.on_game_action("ec-host", {"action": {"type": "end_turn", "turn": 1}})
        self.assertEqual(state["stage"], STAGE_CLEANUP)
        version = room.state_version
        await app.on_game_action("ec-host", {"action": {"type": "end_turn", "turn": 1}})
        self.assertEqual(room.state_version, version)
        with mock.patch("game.entropy_cats._roll_dice", return_value=[ORANGE]):
            await app.on_game_action("ec-host", {"action": {"type": "cover_paw", "turn": 1, "cell": [1, 0]}})
        view = EntropyCatsGame.get_public_view(state, self.host_id)
        self.assertEqual(view["legal_cover_cells"], [])
        self.assertIn("end_turn", view["legal_actions"])
        await app.on_game_action("ec-host", {"action": {"type": "end_turn", "turn": 1}})
        self.assertEqual(state["stage"], STAGE_RESULT)
        await app.on_game_action("ec-host", {"action": {"type": "continue", "turn": 1}})
        self.assertEqual(state["stage"], STAGE_RESULT)
        await app.on_game_action("ec-guest", {"action": {"type": "continue", "turn": 1}})
        self.assertEqual(state["stage"], STAGE_PREP)
        self.assertEqual(_current_player(state), self.guest_id)

    async def test_room_payloads_keep_target_hands_and_seed_private(self):
        app, room = self.app, self.room
        state = to_action(room.game_state)
        state["players"][self.host_id]["items"] = ["i-galileo_disc-0"]
        app.sio.emits.clear()
        await app._emit_room_state(room)
        await app._emit_game_state(room, [])
        self.assertEqual(len([entry for entry in app.sio.emits if entry["event"] == "room:state"]), 1)
        self.assertEqual(len([entry for entry in app.sio.emits if entry["event"] == "game:state"]), 2)
        for entry in app.sio.emits:
            if entry["event"] == "room:state":
                self.assertNotIn("seed", entry["payload"].get("game_config", {}))
            if entry["event"] == "game:state" and entry["to"] == "ec-host":
                view = entry["payload"]["view"]
                other = next(player for player in view["players"] if player["player_id"] == self.guest_id)
                self.assertIsNone(other["goals"])
                option = next(item for item in view["legal_items"] if item["type"] == "galileo_disc")
                for card_id in state["players"][self.guest_id]["goals"]:
                    self.assertNotIn(card_id, json.dumps(option))


if __name__ == "__main__":
    unittest.main()
