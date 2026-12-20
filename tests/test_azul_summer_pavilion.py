import copy
import random
import unittest

from game.azul_summer_pavilion import (
    ACTION_SCHEMA,
    BOARD_GEOMETRY,
    CENTER_STAR,
    COLORS,
    CONFIG_SCHEMA,
    CORNER_SLOTS,
    FEATURES,
    MIN_SCORE,
    NUMBER_BONUS,
    NUMBER_SPACES,
    ROUNDS,
    SPACE_COUNT,
    SPACE_NUMBER,
    SPACE_STAR,
    STAR_INDEX,
    STARS,
    START_SCORE,
    SUPPLY_SPACES,
    WILD_ORDER,
    AzulSummerPavilionGame,
)


def make_players(count):
    return [
        {"player_id": f"p{index}", "name": f"P{index}", "seat": index, "is_bot": False}
        for index in range(count)
    ]


def new_state(count=2, config=None):
    return AzulSummerPavilionGame.init_game(config or {}, make_players(count))


def space_of(star_id, cell):
    return STAR_INDEX[star_id] * 6 + cell


def empty_market(state):
    state["factories"] = [[] for _ in state["factories"]]
    state["center"] = []


def force_placing(state, pid="p0"):
    state["phase"] = "placing"
    state["pending"] = None
    state["placing_order"] = list(state["turn_order"])
    state["current_turn"] = pid
    for pdata in state["players"].values():
        pdata["hand"] = {color: 0 for color in COLORS}
        pdata["passed"] = False


def take(source, color, source_index=None):
    action = {"type": "take_tiles", "source": source, "color": color}
    if source_index is not None:
        action["source_index"] = source_index
    return action


def place(space, color, wild=None):
    action = {"type": "place_tile", "space": space, "color": color}
    if wild is not None:
        action["wild"] = wild
    return action


class ComponentDataTests(unittest.TestCase):
    def test_piece_counts_and_factory_sizes(self):
        for count, factories in ((2, 5), (3, 7), (4, 9)):
            state = new_state(count)
            self.assertEqual(len(state["factories"]), factories)
            self.assertTrue(all(len(factory) == 4 for factory in state["factories"]))
            self.assertEqual(len(state["supply"]), SUPPLY_SPACES)
            self.assertEqual(
                len(state["bag"]) + 4 * factories + SUPPLY_SPACES,
                132,
                "132 tiles in the bag at setup",
            )

    def test_space_numbers_match_the_player_board(self):
        expected = {
            "center": [5, 6, 1, 2, 3, 4],
            "purple": [5, 6, 1, 2, 3, 4],
            "green": [6, 1, 2, 3, 4, 5],
            "yellow": [1, 2, 3, 4, 5, 6],
            "blue": [2, 3, 4, 5, 6, 1],
            "red": [3, 4, 5, 6, 1, 2],
            "orange": [4, 5, 6, 1, 2, 3],
        }
        for star in STARS:
            self.assertEqual(star["numbers"], expected[star["id"]], star["id"])
        self.assertEqual(SPACE_COUNT, 42)
        for number in range(1, 7):
            self.assertEqual(len(NUMBER_SPACES[number]), 7)

    def test_features_match_the_official_layout(self):
        by_id = {feature["id"]: feature for feature in FEATURES}
        pillar_sums = {"purple": 16, "green": 14, "yellow": 12, "blue": 10, "red": 8, "orange": 12}
        for star, total in pillar_sums.items():
            cells = by_id["pillar:" + star]["cells"]
            self.assertEqual(len(cells), 4)
            self.assertEqual(sum(SPACE_NUMBER[cell] for cell in cells), total, star)
            self.assertEqual(by_id["pillar:" + star]["tiles"], 1)
        for feature in FEATURES:
            if feature["kind"] == "statue":
                self.assertEqual(sorted(SPACE_NUMBER[c] for c in feature["cells"]), [1, 2, 3, 4])
                self.assertEqual(feature["tiles"], 2)
            if feature["kind"] == "window":
                self.assertEqual(sorted(SPACE_NUMBER[c] for c in feature["cells"]), [5, 6])
                self.assertEqual(feature["tiles"], 3)
        self.assertEqual(len(FEATURES), 18)
        covered = {cell for feature in FEATURES for cell in feature["cells"]}
        self.assertEqual(covered, set(range(SPACE_COUNT)), "every space touches a feature")

    def test_bonus_tables(self):
        self.assertEqual(
            {star["id"]: star["end_bonus"] for star in STARS},
            {"center": 12, "purple": 20, "green": 18, "yellow": 16, "blue": 15, "red": 14, "orange": 17},
        )
        self.assertEqual(NUMBER_BONUS, {1: 4, 2: 8, 3: 12, 4: 16})
        self.assertEqual(WILD_ORDER, ["purple", "green", "orange", "yellow", "blue", "red"])

    def test_geometry_is_complete(self):
        self.assertEqual(len(BOARD_GEOMETRY["stars"]), 7)
        self.assertEqual(sum(len(star["cells"]) for star in BOARD_GEOMETRY["stars"]), 42)
        self.assertEqual(len(BOARD_GEOMETRY["features"]), 18)
        self.assertEqual(BOARD_GEOMETRY["corner_slots"], CORNER_SLOTS)


class SetupTests(unittest.TestCase):
    def test_initial_state(self):
        state = new_state()
        self.assertEqual(state["phase"], "drafting")
        self.assertEqual(state["round"], 1)
        self.assertEqual(state["current_turn"], "p0")
        self.assertTrue(state["start_token_in_center"])
        for pdata in state["players"].values():
            self.assertEqual(pdata["score"], START_SCORE)
            self.assertEqual(pdata["board"], [None] * SPACE_COUNT)
            self.assertEqual(sum(pdata["hand"].values()), 0)
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(state, "p0"), ["take_tiles"])
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(state, "p1"), [])
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(state, "nobody"), [])

    def test_invalid_player_count(self):
        with self.assertRaises(ValueError):
            AzulSummerPavilionGame.init_game({}, make_players(1))
        with self.assertRaises(ValueError):
            AzulSummerPavilionGame.init_game({}, make_players(5))

    def test_wild_colour_follows_the_round(self):
        state = new_state()
        for index, color in enumerate(WILD_ORDER):
            state["round"] = index + 1
            view = AzulSummerPavilionGame.get_public_view(state, "p0")
            self.assertEqual(view["wild_color"], color)


class TakeTests(unittest.TestCase):
    def setUp(self):
        self.state = new_state()
        self.p0 = self.state["players"]["p0"]

    def test_factory_take_moves_the_rest_to_the_center(self):
        self.state["factories"][0] = ["blue", "blue", "red", "yellow"]
        self.state["center"] = []
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", take("factory", "blue", 0))
        self.assertIsNone(error)
        self.assertEqual(self.state["factories"][0], [])
        self.assertEqual(sorted(self.state["center"]), ["red", "yellow"])
        self.assertEqual(self.p0["hand"]["blue"], 2)
        self.assertEqual(self.p0["hand"]["red"], 0)
        self.assertEqual(self.p0["score"], START_SCORE, "no penalty without the start token")
        self.assertEqual(self.state["current_turn"], "p1")

    def test_wild_tile_is_forced_alongside_another_colour(self):
        self.state["factories"][0] = ["green", "purple", "purple"]
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", take("factory", "green", 0))
        self.assertIsNone(error)
        self.assertEqual(self.p0["hand"]["green"], 1)
        self.assertEqual(self.p0["hand"]["purple"], 1, "exactly one wild tile")
        self.assertEqual(self.state["center"], ["purple"], "the other wild tile stays behind")

    def test_wild_only_source_gives_exactly_one_wild_tile(self):
        self.state["factories"][0] = ["purple", "purple", "purple"]
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", take("factory", "purple", 0))
        self.assertIsNone(error)
        self.assertEqual(self.p0["hand"]["purple"], 1)
        self.assertEqual(self.state["center"], ["purple", "purple"])

    def test_wild_cannot_be_taken_from_a_mixed_source(self):
        self.state["factories"][0] = ["purple", "green", "green", "red"]
        before = copy.deepcopy(self.state)
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", take("factory", "purple", 0))
        self.assertEqual(error, "wild tiles can only be taken one at a time")
        self.assertEqual(self.state, before)

    def test_first_center_take_takes_the_token_and_loses_points(self):
        self.state["center"] = ["red", "red", "red", "purple"]
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", take("center", "red"))
        self.assertIsNone(error)
        self.assertFalse(self.state["start_token_in_center"])
        self.assertEqual(self.state["next_start_player"], "p0")
        self.assertTrue(self.p0["has_start_token"])
        # Three red plus the forced wild tile: four tiles picked, four points lost.
        self.assertEqual(self.p0["hand"]["red"], 3)
        self.assertEqual(self.p0["hand"]["purple"], 1)
        self.assertEqual(self.p0["score"], START_SCORE - 4)
        self.assertEqual(self.p0["score_breakdown"]["penalties"], 4)

    def test_later_center_take_costs_nothing(self):
        self.state["center"] = ["red", "red"]
        self.state["start_token_in_center"] = False
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", take("center", "red"))
        self.assertIsNone(error)
        self.assertEqual(self.p0["score"], START_SCORE)
        self.assertEqual(self.state["next_start_player"], None)

    def test_token_penalty_never_goes_below_the_first_space(self):
        self.state["center"] = ["red"] * 5
        self.p0["score"] = 3
        AzulSummerPavilionGame.apply_action(self.state, "p0", take("center", "red"))
        self.assertEqual(self.p0["score"], MIN_SCORE)
        self.assertEqual(self.p0["score_breakdown"]["penalties"], 2)

    def test_wrong_turn_and_bad_source(self):
        self.state["center"] = ["blue"]
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p1", take("center", "blue"))
        self.assertEqual(error, "not your turn")
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", take("center", "orange"))
        self.assertEqual(error, "colour not available")
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", take("factory", "blue", 99))
        self.assertEqual(error, "invalid source")


class PlaceTests(unittest.TestCase):
    def setUp(self):
        self.state = new_state()
        self.p0 = self.state["players"]["p0"]
        self.p1 = self.state["players"]["p1"]
        force_placing(self.state, "p0")

    def test_space_costs_its_number_of_tiles(self):
        space = space_of("blue", 0)  # number 2
        self.assertEqual(SPACE_NUMBER[space], 2)
        self.p0["hand"]["blue"] = 2
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "blue"))
        self.assertIsNone(error)
        self.assertEqual(self.p0["board"][space], "blue")
        self.assertEqual(self.p0["hand"]["blue"], 0)
        self.assertEqual(self.state["tower"].count("blue"), 1, "the other tile goes into the tower")
        self.assertEqual(self.p0["score"], START_SCORE + 1)

    def test_wild_tiles_help_pay_but_never_replace_the_space_colour(self):
        space = space_of("blue", 2)  # number 4
        self.p0["hand"]["blue"] = 1
        self.p0["hand"]["purple"] = 3  # purple is wild in round 1
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "purple"))
        self.assertEqual(error, "wrong colour for this star")
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "blue", wild=0))
        self.assertEqual(error, "invalid wild tile count")
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "blue", wild=2))
        self.assertEqual(error, "invalid wild tile count")
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "blue"))
        self.assertIsNone(error, "all three wild tiles are needed")
        self.assertEqual(self.p0["board"][space], "blue")
        self.assertEqual(self.p0["hand"]["purple"], 0)
        self.assertEqual(self.state["tower"].count("purple"), 3)

    def test_not_enough_tiles_is_rejected(self):
        space = space_of("red", 2)  # number 5
        for other in range(SPACE_COUNT):
            if other != space:
                self.p0["board"][other] = COLORS[other % len(COLORS)]
        self.p0["hand"]["red"] = 2
        self.p0["hand"]["purple"] = 1  # purple is wild in round 1
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(self.state, "p0"), ["pass_turn"])
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "red"))
        self.assertEqual(error, "not enough tiles")

    def test_wild_tile_may_be_placed_on_its_own_colour_star(self):
        space = space_of("purple", 2)  # number 1
        self.p0["hand"]["purple"] = 1
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "purple"))
        self.assertIsNone(error)
        self.assertEqual(self.p0["board"][space], "purple")

    def test_centre_star_takes_any_colour_once(self):
        space = space_of("center", 2)  # number 1
        self.p0["hand"]["orange"] = 2
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "orange"))
        self.assertIsNone(error)
        self.assertEqual(self.p0["board"][space], "orange")
        self.state["current_turn"] = "p0"
        other = space_of("center", 3)
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(other, "orange"))
        self.assertEqual(error, "that colour is already on the centre star")
        self.p0["hand"]["green"] = 2
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(other, "green"))
        self.assertIsNone(error)

    def test_points_count_filled_neighbours_on_the_same_star(self):
        board = self.p0["board"]
        board[space_of("purple", 1)] = "purple"
        board[space_of("purple", 3)] = "purple"
        space = space_of("purple", 2)  # number 1, between both filled cells
        self.p0["hand"]["purple"] = 1
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "purple"))
        self.assertIsNone(error)
        self.assertEqual(self.p0["score"], START_SCORE + 3)

    def test_filled_space_and_out_of_range_are_rejected(self):
        space = space_of("purple", 2)
        self.p0["board"][space] = "purple"
        self.p0["hand"]["purple"] = 2
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "purple"))
        self.assertEqual(error, "space is already filled")
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(99, "purple"))
        self.assertEqual(error, "invalid space")


class BonusTests(unittest.TestCase):
    def setUp(self):
        self.state = new_state()
        self.p0 = self.state["players"]["p0"]
        force_placing(self.state, "p0")
        self.state["supply"] = ["red", "blue", "blue", "yellow", "orange", "green", "green", "red", "blue", "yellow"]

    def _fill(self, spaces):
        for space in spaces:
            self.p0["board"][space] = "purple"

    def test_window_gives_three_bonus_tiles_and_refills(self):
        cells = next(f["cells"] for f in FEATURES if f["id"] == "window:purple")
        self._fill(cells[:1])
        space = cells[1]
        self.p0["hand"]["purple"] = SPACE_NUMBER[space]
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "purple"))
        self.assertIsNone(error)
        self.assertEqual(self.state["phase"], "bonus_pick")
        self.assertEqual(self.state["pending"], {"player_id": "p0", "count": 3, "features": ["window:purple"]})
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(self.state, "p0"), ["pick_bonus"])
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(self.state, "p1"), [])
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", {"type": "pick_bonus", "indices": [1, 2, 2]})
        self.assertEqual(error, "pick exactly 3 supply tiles")
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", {"type": "pick_bonus", "indices": [1, 2, 3]})
        self.assertIsNone(error)
        self.assertEqual(self.p0["hand"]["blue"], 2)
        self.assertEqual(self.p0["hand"]["yellow"], 1)
        self.assertEqual(self.state["phase"], "placing")
        self.assertIsNone(self.state["pending"])
        self.assertEqual(len(self.state["supply"]), SUPPLY_SPACES)
        self.assertTrue(all(tile is not None for tile in self.state["supply"]))

    def test_pillar_gives_one_bonus_tile(self):
        cells = next(f["cells"] for f in FEATURES if f["id"] == "pillar:purple")
        # Three spaces are already filled; the last one is a centre space that takes any colour.
        for space in cells[1:]:
            self.p0["board"][space] = "purple"
        space = cells[0]
        self.assertEqual(SPACE_STAR[space], CENTER_STAR)
        self.p0["hand"]["orange"] = SPACE_NUMBER[space]
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "orange"))
        self.assertIsNone(error)
        self.assertEqual(self.state["pending"]["count"], 1)

    def test_bonus_is_granted_only_once(self):
        cells = next(f["cells"] for f in FEATURES if f["id"] == "window:purple")
        self._fill(cells)
        self.p0["features_taken"].append("window:purple")
        space = space_of("purple", 2)
        self.p0["hand"]["purple"] = 2
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", place(space, "purple"))
        self.assertIsNone(error)
        self.assertEqual(self.state["phase"], "placing")


class PassAndRoundTests(unittest.TestCase):
    def setUp(self):
        self.state = new_state()
        self.p0 = self.state["players"]["p0"]
        self.p1 = self.state["players"]["p1"]
        force_placing(self.state, "p0")
        self.p0["hand"] = {"red": 3, "blue": 2, "green": 1, "yellow": 0, "orange": 0, "purple": 0}
        self.p1["hand"]["blue"] = 1

    def test_pass_keeps_four_tiles_and_penalises_the_rest(self):
        _, error = AzulSummerPavilionGame.apply_action(
            self.state, "p0", {"type": "pass_turn", "keep": ["red", "red", "blue", "green"]}
        )
        self.assertIsNone(error)
        self.assertEqual(self.p0["corners"], ["red", "red", "blue", "green"])
        self.assertEqual(sum(self.p0["hand"].values()), 0)
        self.assertEqual(self.p0["score"], START_SCORE - 2, "two discarded tiles cost two points")
        self.assertTrue(self.p0["passed"])
        self.assertEqual(self.state["current_turn"], "p1")
        self.assertEqual(self.state["tower"].count("red"), 1)
        self.assertEqual(self.state["tower"].count("blue"), 1)

    def test_pass_rejects_tiles_that_are_not_in_hand(self):
        before = copy.deepcopy(self.state)
        _, error = AzulSummerPavilionGame.apply_action(self.state, "p0", {"type": "pass_turn", "keep": ["orange"]})
        self.assertEqual(error, "tile is not in your hand")
        _, error = AzulSummerPavilionGame.apply_action(
            self.state, "p0", {"type": "pass_turn", "keep": ["red"] * 5}
        )
        self.assertEqual(error, "you may keep at most 4 tiles")
        self.assertEqual(self.state, before)

    def test_round_ends_when_everyone_passed_and_waits_for_confirmation(self):
        AzulSummerPavilionGame.apply_action(self.state, "p0", {"type": "pass_turn", "keep": ["red"]})
        self.p1["hand"]["blue"] = 1
        AzulSummerPavilionGame.apply_action(self.state, "p1", {"type": "pass_turn", "keep": []})
        self.assertEqual(self.state["phase"], "round_end")
        self.assertIsNone(self.state["current_turn"])
        self.assertEqual(self.state["round_summary"]["round"], 1)
        self.assertEqual(len(self.state["round_summary"]["players"]), 2)
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(self.state, "p0"), ["next_round"])
        AzulSummerPavilionGame.apply_action(self.state, "p0", {"type": "next_round"})
        self.assertEqual(self.state["phase"], "round_end")
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(self.state, "p0"), [])
        AzulSummerPavilionGame.apply_action(self.state, "p1", {"type": "next_round"})
        self.assertEqual(self.state["phase"], "drafting")
        self.assertEqual(self.state["round"], 2)
        self.assertTrue(self.state["start_token_in_center"])
        self.assertEqual(self.state["center"], [])
        self.assertEqual(self.p0["hand"]["red"], 1, "corner tiles come back to hand")
        self.assertEqual(self.p0["corners"], [])

    def test_phase_one_hands_over_to_phase_two_when_the_market_empties(self):
        state = new_state()
        for index, factory in enumerate(state["factories"]):
            factory.clear()
        state["center"] = ["red", "blue"]
        AzulSummerPavilionGame.apply_action(state, "p0", take("center", "red"))
        AzulSummerPavilionGame.apply_action(state, "p1", take("center", "blue"))
        self.assertEqual(state["phase"], "placing")
        self.assertEqual(state["current_turn"], "p0", "the token taker places first")

    def test_token_taker_starts_the_next_round(self):
        state = new_state()
        state["center"] = ["red", "blue", "yellow"]
        state["start_token_in_center"] = True
        AzulSummerPavilionGame.apply_action(state, "p0", take("factory", state["factories"][0][0], 0))
        AzulSummerPavilionGame.apply_action(state, "p1", take("center", "red"))
        self.assertEqual(state["next_start_player"], "p1")
        self.assertTrue(state["players"]["p1"]["has_start_token"])


class FinalScoringTests(unittest.TestCase):
    def _finish(self, state, hand=None, keep=None):
        first = state["turn_order"][0]
        force_placing(state, first)
        state["round"] = ROUNDS
        for pid in state["turn_order"]:
            state["players"][pid]["hand"] = {color: 0 for color in COLORS}
            state["players"][pid]["passed"] = pid != first
        state["current_turn"] = first
        for color, count in (hand or {}).items():
            state["players"][first]["hand"][color] = count
        _, error = AzulSummerPavilionGame.apply_action(
            state, first, {"type": "pass_turn", "keep": keep or []}
        )
        self.assertIsNone(error)

    def test_star_number_and_corner_bonuses(self):
        state = new_state()
        p0, p1 = state["players"]["p0"], state["players"]["p1"]
        for cell in range(6):
            p0["board"][space_of("red", cell)] = "red"
        for space in NUMBER_SPACES[1]:
            if p0["board"][space] is None:
                p0["board"][space] = "blue"
        # Passing in the last round keeps two tiles in the corners and discards one.
        self._finish(state, hand={"red": 2, "blue": 1}, keep=["red", "blue"])
        self.assertEqual(state["phase"], "final_review")
        final = state["final"]["p0"]
        self.assertEqual(final["star_bonus"], 14)
        self.assertEqual(final["number_bonus"], 4)
        self.assertEqual(final["corner_penalty"], 2)
        self.assertEqual(final["penalties"], 1)
        self.assertEqual(p0["score"], START_SCORE - 1 + 14 + 4 - 2)
        self.assertEqual(state["winner"], ["p0"])
        self.assertFalse(state["game_over"])

    def test_ties_are_shared(self):
        state = new_state()
        self._finish(state)
        self.assertEqual(sorted(state["winner"]), ["p0", "p1"])

    def test_confirm_end_needs_every_player(self):
        state = new_state()
        self._finish(state)
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(state, "p0"), ["confirm_end"])
        AzulSummerPavilionGame.apply_action(state, "p0", {"type": "confirm_end"})
        self.assertFalse(state["game_over"])
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(state, "p0"), [])
        AzulSummerPavilionGame.apply_action(state, "p1", {"type": "confirm_end"})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")


class BotTests(unittest.TestCase):
    def test_bot_returns_none_when_it_is_not_its_turn(self):
        state = new_state()
        self.assertIsNone(AzulSummerPavilionGame.bot_move(state, "p1"))

    def test_bot_passes_when_nothing_can_be_placed(self):
        state = new_state()
        force_placing(state, "p0")
        p0 = state["players"]["p0"]
        space = space_of("red", 2)  # number 5, the only space left
        for other in range(SPACE_COUNT):
            if other != space:
                p0["board"][other] = COLORS[other % len(COLORS)]
        p0["hand"]["red"] = 1
        self.assertEqual(AzulSummerPavilionGame.get_legal_actions(state, "p0"), ["pass_turn"])
        action = AzulSummerPavilionGame.bot_move(state, "p0")
        self.assertEqual(action["type"], "pass_turn")
        self.assertEqual(action["keep"], ["red"])

    def test_bot_picks_bonus_tiles(self):
        state = new_state()
        force_placing(state, "p0")
        state["phase"] = "bonus_pick"
        state["pending"] = {"player_id": "p0", "count": 2, "features": ["statue:purple-green"]}
        state["supply"] = ["red", "purple", "blue", None, "yellow", "orange", "green", "red", "blue", "yellow"]
        action = AzulSummerPavilionGame.bot_move(state, "p0")
        self.assertEqual(action["type"], "pick_bonus")
        self.assertEqual(len(action["indices"]), 2)
        _, error = AzulSummerPavilionGame.apply_action(state, "p0", action)
        self.assertIsNone(error)

    def test_bots_finish_a_full_game(self):
        random.seed(7)
        state = new_state(3)
        for player in state["player_meta"].values():
            player["is_bot"] = True
        steps = 0
        while not state["game_over"] and steps < 6000:
            for pid in state["turn_order"]:
                action = AzulSummerPavilionGame.bot_move(state, pid)
                if not action:
                    continue
                _, error = AzulSummerPavilionGame.apply_action(state, pid, action)
                self.assertIsNone(error, f"bot action {action} failed")
                steps += 1
                break
        self.assertTrue(state["game_over"])
        self.assertEqual(state["round"], ROUNDS)
        self.assertTrue(state["winner"])
        for pid, final in state["final"].items():
            self.assertEqual(final["total"], state["players"][pid]["score"])
            self.assertGreaterEqual(final["total"], MIN_SCORE)
            self.assertLess(final["total"], 200)


class ViewTests(unittest.TestCase):
    def test_view_contains_every_public_element(self):
        state = new_state()
        view = AzulSummerPavilionGame.get_public_view(state, "p1")
        self.assertEqual(view["you"], "p1")
        self.assertEqual(view["wild_color"], "purple")
        self.assertEqual(len(view["players"]), 2)
        self.assertEqual(len(view["board"]["stars"]), 7)
        self.assertEqual(len(view["supply"]), SUPPLY_SPACES)
        me = view["players"][1]
        self.assertEqual(me["player_id"], "p1")
        self.assertEqual(len(me["board"]), SPACE_COUNT)
        self.assertEqual(view["legal_actions"], [])

    def test_serialize_round_trip(self):
        state = new_state()
        payload = AzulSummerPavilionGame.serialize(state)
        restored = AzulSummerPavilionGame.deserialize(copy.deepcopy(payload))
        self.assertEqual(restored, state)

    def test_schemas(self):
        self.assertEqual(ACTION_SCHEMA["type"], "object")
        self.assertEqual(len(ACTION_SCHEMA["oneOf"]), 6)
        self.assertEqual(CONFIG_SCHEMA, {"type": "object", "additionalProperties": False})


if __name__ == "__main__":
    unittest.main()
