"""Rules, privacy and bot checks for Sky Team."""

import unittest

from game import sky_team as st


def players():
    return [
        {"player_id": "p1", "name": "Ada", "seat": 0, "is_bot": False},
        {"player_id": "p2", "name": "Bo", "seat": 1, "is_bot": True},
    ]


def fresh(config=None):
    return st.SkyTeamGame.init_game(config or {"scenario": "yul_basic", "seed": 11}, players())


def clear_track(state):
    state["planes"] = [0] * len(state["planes"])
    state["tokens_left"] = st.TOKEN_SUPPLY


def set_dice(state, pilot, copilot):
    state["dice"]["pilot"] = list(pilot)
    state["dice"]["copilot"] = list(copilot)


def place(state, player_id, die, space, coffee=0):
    """Place a die, forcing the turn so a test can drive one seat at a time."""
    state["current"] = st._role_of(state, player_id)
    action = {"type": "place", "die": die, "space": space, "coffee": coffee, "step": state["step"]}
    return st.SkyTeamGame.apply_action(state, player_id, action)


def sequence(state, moves):
    for player_id, die, space, coffee in moves:
        _, error = place(state, player_id, die, space, coffee)
        if error is not None:
            raise AssertionError(f"{player_id} {space}: {error}")


def fill_round(state):
    """Play a whole round with the mandatory dice on the panel and the rest dumped."""
    sequence(state, [
        ("p1", "r0", "axis_pilot", 0), ("p1", "r1", "engine_pilot", 0),
        ("p1", "r2", "conc0", 0), ("p1", "r3", "conc1", 0),
        ("p2", "r0", "axis_copilot", 0), ("p2", "r1", "engine_copilot", 0),
        ("p2", "r2", "conc2", 0), ("p2", "r3", "radio_c0", 0),
    ])


class CatalogTest(unittest.TestCase):
    def test_only_scenarios_with_a_known_altitude_track_are_offered(self):
        ids = {item["id"] for item in st.SCENARIOS}
        self.assertIn("yul_basic", ids)
        self.assertIn("blq_verso", ids)
        for item in st.SCENARIOS:
            self.assertIn(item["altitude_track"], st.ALTITUDE_TRACKS)

    def test_every_scenario_fits_the_token_supply(self):
        for item in st.SCENARIOS:
            printed = sum(space["planes"] for space in item["track"])
            self.assertLessEqual(printed, st.TOKEN_SUPPLY, item["id"])
            self.assertTrue(item["track"][-1].get("airport"), item["id"])

    def test_red_black_side_has_a_single_reroll_icon(self):
        track = st.ALTITUDE_TRACKS["red_black"]
        self.assertEqual([space["first"] for space in track],
                         ["pilot", "copilot", "pilot", "copilot", "pilot", "copilot", "pilot"])
        self.assertEqual([index for index, space in enumerate(track) if space["reroll"]], [0])

    def test_unknown_scenario_is_rejected(self):
        with self.assertRaises(ValueError):
            st.SkyTeamGame.init_game({"scenario": "dus_verso"}, players())

    def test_too_many_ability_cards_are_rejected(self):
        with self.assertRaises(ValueError):
            st.SkyTeamGame.init_game({"scenario": "yul_basic", "abilities": ["control"]}, players())


class SetupTest(unittest.TestCase):
    def test_initial_state(self):
        state = fresh()
        self.assertEqual(state["round"], 1)
        self.assertEqual(state["position"], 0)
        self.assertEqual(state["axis"], 0)
        self.assertEqual(state["planes"], [0, 0, 1, 2, 1, 3, 2])
        self.assertEqual(state["tokens_left"], 3)
        self.assertEqual(state["first_player"], "pilot")
        self.assertEqual(state["current"], "pilot")
        self.assertEqual(len(state["dice"]["pilot"]), 4)
        self.assertEqual(len(state["dice"]["copilot"]), 4)

    def test_seats_follow_the_pilot_seat_option(self):
        state = st.SkyTeamGame.init_game({"scenario": "yul_basic", "pilot_seat": 1}, players())
        self.assertEqual(state["seats"], {"pilot": "p2", "copilot": "p1"})

    def test_bud_verso_starts_at_5000_feet_without_a_reroll_token(self):
        state = st.SkyTeamGame.init_game({"scenario": "bud_verso"}, players())
        self.assertEqual(state["altitude_index"], 1)
        self.assertEqual(state["reroll_supply"], 0)
        self.assertTrue(state["reroll_on_track"][0])

    def test_seed_makes_the_opening_roll_reproducible(self):
        first = st.SkyTeamGame.init_game({"scenario": "yul_basic", "seed": 5}, players())
        second = st.SkyTeamGame.init_game({"scenario": "yul_basic", "seed": 5}, players())
        self.assertEqual(first["dice"], second["dice"])


class PlacementTest(unittest.TestCase):
    def test_axis_resolves_when_the_second_die_lands(self):
        state = fresh()
        set_dice(state, [4, 1, 1, 1], [5, 1, 1, 1])
        self.assertIsNone(place(state, "p1", "r0", "axis_pilot")[1])
        self.assertEqual(state["axis"], 0)
        place(state, "p2", "r0", "axis_copilot")
        self.assertEqual(state["axis"], 1)

    def test_axis_stays_where_it_was_pointing(self):
        state = fresh()
        set_dice(state, [6, 1, 1, 1], [3, 1, 1, 1])
        place(state, "p1", "r0", "axis_pilot")
        place(state, "p2", "r0", "axis_copilot")
        self.assertEqual(state["axis"], -3)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["result"]["reason"], "spin")

    def test_a_missing_mandatory_die_loses_the_round(self):
        state = fresh()
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        sequence(state, [("p1", "r0", "conc0", 0), ("p2", "r0", "conc1", 0),
                         ("p1", "r1", "conc2", 0), ("p2", "r1", "radio_c0", 0),
                         ("p1", "r2", "radio_p0", 0), ("p2", "r2", "radio_c1", 0),
                         ("p1", "r3", "gear0", 0), ("p2", "r3", "flap0", 0)])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["result"]["reason"], "missing_axis")

    def test_gear_has_value_requirements(self):
        state = fresh()
        set_dice(state, [3, 1, 1, 1], [1, 1, 1, 1])
        self.assertIsNotNone(place(state, "p1", "r0", "gear0")[1])
        self.assertIsNone(place(state, "p1", "r0", "gear1")[1])
        self.assertTrue(state["panel"]["gear"][1])

    def test_flaps_must_be_placed_in_order(self):
        state = fresh()
        set_dice(state, [1, 1, 1, 1], [5, 2, 1, 1])
        self.assertIsNotNone(place(state, "p2", "r0", "flap2")[1])
        self.assertIsNone(place(state, "p2", "r1", "flap0")[1])
        self.assertTrue(state["panel"]["flaps"][0])

    def test_brakes_need_two_then_four_then_six(self):
        state = fresh()
        set_dice(state, [2, 4, 6, 1], [1, 1, 1, 1])
        self.assertIsNotNone(place(state, "p1", "r1", "brake0")[1])
        self.assertIsNone(place(state, "p1", "r0", "brake0")[1])
        self.assertEqual(st._brake_value(state), 3)

    def test_concentration_gives_coffee_and_blocks_coffee_use(self):
        state = fresh()
        set_dice(state, [3, 1, 1, 1], [1, 1, 1, 1])
        self.assertIsNotNone(place(state, "p1", "r0", "conc0", coffee=1)[1])
        place(state, "p1", "r0", "conc0")
        self.assertEqual(state["coffee"], 1)

    def test_coffee_shifts_a_die_without_wrapping(self):
        state = fresh()
        state["coffee"] = 2
        set_dice(state, [6, 1, 1, 1], [1, 1, 1, 1])
        self.assertIsNotNone(place(state, "p1", "r0", "gear2", coffee=1)[1])
        self.assertIsNone(place(state, "p1", "r0", "gear2", coffee=-1)[1])
        self.assertEqual(state["coffee"], 1)

    def test_a_space_can_only_take_one_die(self):
        state = fresh()
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        place(state, "p1", "r0", "axis_pilot")
        self.assertIsNotNone(place(state, "p1", "r1", "axis_pilot")[1])

    def test_an_already_green_gear_space_still_takes_a_die(self):
        state = fresh()
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        place(state, "p1", "r0", "gear0")
        self.assertIsNone(place(state, "p1", "r1", "gear0")[1])
        self.assertEqual(st._speed_markers(state)[0], 5.5)

    def test_a_player_cannot_touch_the_partner_colour(self):
        state = fresh()
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        self.assertIsNotNone(place(state, "p1", "r0", "flap0")[1])
        self.assertIsNotNone(place(state, "p1", "r0", "axis_copilot")[1])

    def test_turn_order_alternates(self):
        state = fresh()
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        action = {"type": "place", "die": "r0", "space": "gear0", "coffee": 0, "step": state["step"]}
        self.assertIsNotNone(st.SkyTeamGame.apply_action(state, "p2", action)[1])
        self.assertIsNone(st.SkyTeamGame.apply_action(state, "p1", action)[1])
        self.assertEqual(state["current"], "copilot")


class MovementTest(unittest.TestCase):
    def test_engine_band_moves_zero_one_or_two(self):
        for pilot, copilot, expected in ((1, 3, 0), (3, 4, 1), (5, 6, 2)):
            state = fresh()
            set_dice(state, [pilot, 1, 1, 1], [copilot, 1, 1, 1])
            place(state, "p1", "r0", "engine_pilot")
            place(state, "p2", "r0", "engine_copilot")
            self.assertEqual(state["position"], expected, (pilot, copilot))

    def test_moving_with_planes_on_the_current_position_collides(self):
        state = fresh()
        state["planes"][0] = 1
        set_dice(state, [3, 1, 1, 1], [4, 1, 1, 1])
        place(state, "p1", "r0", "engine_pilot")
        place(state, "p2", "r0", "engine_copilot")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["result"]["reason"], "collision")

    def test_overshooting_the_airport_loses(self):
        state = fresh()
        state["position"] = 6
        clear_track(state)
        set_dice(state, [5, 1, 1, 1], [6, 1, 1, 1])
        place(state, "p1", "r0", "engine_pilot")
        place(state, "p2", "r0", "engine_copilot")
        self.assertEqual(state["result"]["reason"], "overshoot")

    def test_radio_clears_the_counted_space(self):
        state = fresh()
        state["position"] = 2
        state["planes"][2] = 2
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        place(state, "p1", "r0", "radio_p0")
        self.assertEqual(state["planes"][2], 1)
        self.assertEqual(state["tokens_left"], 4)

    def test_turn_icon_is_checked_when_leaving_a_space(self):
        state = st.SkyTeamGame.init_game({"scenario": "blq_recto", "seed": 3}, players())
        clear_track(state)
        state["position"] = 1
        state["axis"] = 2
        set_dice(state, [3, 1, 1, 1], [4, 1, 1, 1])
        place(state, "p1", "r0", "engine_pilot")
        place(state, "p2", "r0", "engine_copilot")
        self.assertEqual(state["result"]["reason"], "turn")

    def test_turn_icon_accepts_an_allowed_axis(self):
        state = st.SkyTeamGame.init_game({"scenario": "blq_recto", "seed": 3}, players())
        clear_track(state)
        state["position"] = 1
        state["axis"] = -1
        set_dice(state, [3, 1, 1, 1], [4, 1, 1, 1])
        place(state, "p1", "r0", "engine_pilot")
        place(state, "p2", "r0", "engine_copilot")
        self.assertEqual(state["position"], 2)
        self.assertFalse(state["game_over"])


class ModuleTest(unittest.TestCase):
    def test_kerosene_drops_by_the_die_value(self):
        state = st.SkyTeamGame.init_game({"scenario": "blq_recto", "seed": 2}, players())
        clear_track(state)
        set_dice(state, [1, 3, 1, 1], [1, 1, 1, 1])
        place(state, "p1", "r1", "kerosene")
        self.assertEqual(state["kerosene"], 17)

    def test_kerosene_drops_by_six_when_nobody_fills_it(self):
        state = st.SkyTeamGame.init_game({"scenario": "blq_recto", "seed": 2}, players())
        clear_track(state)
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        fill_round(state)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["kerosene"], 14)

    def test_kerosene_running_out_loses(self):
        state = st.SkyTeamGame.init_game({"scenario": "blq_recto", "seed": 2}, players())
        clear_track(state)
        state["kerosene"] = 3
        set_dice(state, [1, 5, 1, 1], [1, 1, 1, 1])
        place(state, "p1", "r1", "kerosene")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["result"]["reason"], "kerosene")

    def test_wind_follows_the_axis_and_inverts_when_head_on(self):
        state = st.SkyTeamGame.init_game({"scenario": "bud_recto", "seed": 4}, players())
        state["axis"] = -2
        self.assertEqual(st._wind_value(state), 2)
        head_on = st.SkyTeamGame.init_game({"scenario": "nzir_recto", "seed": 4}, players())
        head_on["axis"] = -2
        self.assertEqual(st._wind_value(head_on), -2)

    def test_intern_takes_the_nearest_token_and_forbids_coffee(self):
        state = st.SkyTeamGame.init_game({"scenario": "cdg_recto", "seed": 6}, players())
        state["intern_board"] = [3, 1, 6, 2, 5, 4]
        clear_track(state)
        set_dice(state, [3, 1, 1, 1], [1, 1, 1, 1])
        self.assertIsNotNone(place(state, "p1", "r0", "intern")[1])
        self.assertIsNone(place(state, "p1", "r1", "intern")[1])
        self.assertEqual(state["intern_board"], [1, 6, 2, 5, 4])
        self.assertEqual(state["extra"]["pilot"][0]["value"], 3)
        token = state["extra"]["pilot"][0]["id"]
        self.assertIsNotNone(place(state, "p1", token, "gear1", coffee=1)[1])
        self.assertIsNotNone(place(state, "p1", token, "conc0")[1])
        self.assertIsNone(place(state, "p1", token, "gear1")[1])

    def test_ice_brakes_need_both_spaces(self):
        state = st.SkyTeamGame.init_game({"scenario": "lga_recto", "seed": 8}, players())
        clear_track(state)
        set_dice(state, [2, 1, 1, 1], [2, 1, 1, 1])
        place(state, "p1", "r0", "ice_top")
        self.assertEqual(state["ice_level"], 0)
        self.assertEqual(st._brake_value(state), 2)
        place(state, "p2", "r0", "ice_bottom")
        self.assertEqual(state["ice_level"], 1)
        self.assertEqual(st._brake_value(state), 3)

    def test_ice_brake_die_is_discarded_when_unmatched(self):
        state = st.SkyTeamGame.init_game({"scenario": "lga_recto", "seed": 8}, players())
        clear_track(state)
        set_dice(state, [2, 1, 1, 1], [1, 1, 1, 1])
        place(state, "p1", "r0", "ice_top")
        sequence(state, [("p1", "r1", "axis_pilot", 0), ("p2", "r0", "axis_copilot", 0),
                         ("p1", "r2", "engine_pilot", 0), ("p2", "r1", "engine_copilot", 0),
                         ("p1", "r3", "conc0", 0), ("p2", "r2", "conc1", 0), ("p2", "r3", "conc2", 0)])
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["ice_level"], 0)
        self.assertIsNone(state["panel"]["ice"]["top"])

    def test_ter_blocks_the_engines_and_advances_on_its_own(self):
        state = st.SkyTeamGame.init_game({"scenario": "ter_recto", "seed": 9}, players())
        clear_track(state)
        state["axis"] = -2
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        self.assertIsNotNone(place(state, "p1", "r0", "engine_pilot")[1])
        sequence(state, [("p1", "r0", "axis_pilot", 0), ("p2", "r0", "axis_copilot", 0),
                         ("p1", "r1", "conc0", 0), ("p2", "r1", "conc1", 0),
                         ("p1", "r2", "conc2", 0), ("p2", "r2", "radio_c0", 0)])
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["position"], 1)
        self.assertEqual(state["altitude_index"], 1)


class AbilityTest(unittest.TestCase):
    def test_working_together_swaps_two_dice(self):
        state = st.SkyTeamGame.init_game(
            {"scenario": "dus_recto", "seed": 1, "abilities": ["working_together"]}, players())
        set_dice(state, [1, 6, 1, 1], [5, 1, 1, 1])
        first = {"type": "ability", "name": "working_together", "die": 0, "step": state["step"]}
        self.assertIsNone(st.SkyTeamGame.apply_action(state, "p1", first)[1])
        self.assertEqual(st.SkyTeamGame.get_legal_actions(state, "p1"), [])
        second = {"type": "ability", "name": "working_together", "die": 0, "step": state["step"]}
        self.assertIsNone(st.SkyTeamGame.apply_action(state, "p2", second)[1])
        self.assertEqual(state["dice"]["pilot"][0], 5)
        self.assertEqual(state["dice"]["copilot"][0], 1)

    def test_adaptation_flips_a_die_once_per_game(self):
        state = st.SkyTeamGame.init_game(
            {"scenario": "dus_recto", "seed": 1, "abilities": ["adaptation"]}, players())
        set_dice(state, [1, 6, 1, 1], [1, 1, 1, 1])
        action = {"type": "ability", "name": "adaptation", "die": 1, "step": state["step"]}
        self.assertIsNone(st.SkyTeamGame.apply_action(state, "p1", action)[1])
        self.assertEqual(state["dice"]["pilot"][1], 1)
        action["step"] = state["step"]
        self.assertIsNotNone(st.SkyTeamGame.apply_action(state, "p1", action)[1])

    def test_anticipation_only_helps_the_first_player_before_their_first_die(self):
        state = st.SkyTeamGame.init_game(
            {"scenario": "dus_recto", "seed": 1, "abilities": ["anticipation"]}, players())
        action = {"type": "ability", "name": "anticipation", "die": 0, "step": state["step"]}
        self.assertIsNotNone(st.SkyTeamGame.apply_action(state, "p2", action)[1])
        self.assertIsNone(st.SkyTeamGame.apply_action(state, "p1", action)[1])

    def test_control_gives_coffee_for_matching_axis_dice(self):
        state = st.SkyTeamGame.init_game(
            {"scenario": "dus_recto", "seed": 1, "abilities": ["control"]}, players())
        set_dice(state, [4, 1, 1, 1], [4, 1, 1, 1])
        place(state, "p1", "r0", "axis_pilot")
        place(state, "p2", "r0", "axis_copilot")
        self.assertEqual(state["coffee"], 1)

    def test_mastery_claims_a_token_still_on_the_track(self):
        state = st.SkyTeamGame.init_game(
            {"scenario": "dus_recto", "seed": 1, "abilities": ["mastery"]}, players())
        state["reroll_supply"] = 0
        clear_track(state)
        set_dice(state, [4, 1, 1, 1], [4, 1, 1, 1])
        place(state, "p1", "r0", "engine_pilot")
        place(state, "p2", "r0", "engine_copilot")
        self.assertEqual(state["reroll_supply"], 1)


class RerollTest(unittest.TestCase):
    def test_both_players_answer_one_token(self):
        state = fresh()
        state["reroll_supply"] = 1
        set_dice(state, [1, 2, 3, 4], [1, 2, 3, 4])
        first = {"type": "reroll", "dice": [0], "step": state["step"]}
        self.assertIsNone(st.SkyTeamGame.apply_action(state, "p1", first)[1])
        self.assertEqual(state["reroll_supply"], 0)
        self.assertEqual(st.SkyTeamGame.get_legal_actions(state, "p1"), [])
        second = {"type": "reroll", "dice": [], "step": state["step"]}
        self.assertIsNone(st.SkyTeamGame.apply_action(state, "p2", second)[1])
        self.assertIsNone(state["reroll_window"])
        self.assertEqual(state["dice"]["copilot"], [1, 2, 3, 4])

    def test_placed_dice_cannot_be_rerolled(self):
        state = fresh()
        state["reroll_supply"] = 1
        set_dice(state, [1, 2, 3, 4], [1, 2, 3, 4])
        place(state, "p1", "r0", "gear0")
        opener = {"type": "reroll", "dice": [], "step": state["step"]}
        self.assertIsNone(st.SkyTeamGame.apply_action(state, "p2", opener)[1])
        answer = {"type": "reroll", "dice": [0], "step": state["step"]}
        self.assertIsNotNone(st.SkyTeamGame.apply_action(state, "p1", answer)[1])


class ViewTest(unittest.TestCase):
    def test_dice_are_hidden_from_the_partner(self):
        state = fresh()
        view = st.SkyTeamGame.get_public_view(state, "p1")
        self.assertEqual([die["value"] for die in view["dice"]["pilot"]], state["dice"]["pilot"])
        self.assertTrue(all("value" not in die for die in view["dice"]["copilot"]))
        self.assertEqual(view["seats"]["copilot"]["dice_left"], 4)

    def test_moves_only_list_the_viewer_dice(self):
        state = fresh()
        view = st.SkyTeamGame.get_public_view(state, "p1")
        self.assertEqual(sorted(view["moves"]), ["r0", "r1", "r2", "r3"])
        spaces = {move["space"] for move in view["moves"]["r0"]}
        self.assertIn("axis_pilot", spaces)
        self.assertNotIn("flap0", spaces)

    def test_serialization_round_trip(self):
        state = fresh()
        restored = st.SkyTeamGame.deserialize(st.SkyTeamGame.serialize(state))
        self.assertEqual(restored["dice"], state["dice"])
        self.assertEqual(st.SkyTeamGame.get_public_view(restored, "p1")["step"], 0)


class RoundFlowTest(unittest.TestCase):
    def test_round_end_waits_for_both_players(self):
        state = fresh()
        clear_track(state)
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        fill_round(state)
        self.assertEqual(state["phase"], "round_end")
        action = {"type": "next_round", "step": state["step"]}
        st.SkyTeamGame.apply_action(state, "p1", action)
        self.assertEqual(state["phase"], "round_end")
        action["step"] = state["step"]
        st.SkyTeamGame.apply_action(state, "p2", action)
        self.assertEqual(state["phase"], "place")
        self.assertEqual(state["round"], 2)

    def test_reaching_the_landing_icon_without_the_airport_loses(self):
        state = fresh()
        state["altitude_index"] = 5
        clear_track(state)
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        fill_round(state)
        self.assertEqual(state["result"]["reason"], "not_at_airport")

    def test_a_full_landing_reports_every_check(self):
        state = fresh()
        state["altitude_index"] = 6
        state["final_round"] = True
        state["position"] = 6
        clear_track(state)
        state["panel"]["gear"] = [True, True, True]
        state["panel"]["flaps"] = [True, True, True, True]
        state["panel"]["brake"] = [True, True, True]
        set_dice(state, [2, 1, 1, 1], [2, 1, 1, 1])
        fill_round(state)
        self.assertEqual(state["phase"], "game_over")
        self.assertTrue(state["result"]["win"])
        self.assertEqual(set(state["result"]["checks"]),
                         {"no_planes", "gear_and_flaps", "axis_level", "speed_below_brakes"})

    def test_a_failed_check_loses_the_landing(self):
        state = fresh()
        state["altitude_index"] = 6
        state["final_round"] = True
        state["position"] = 6
        clear_track(state)
        state["panel"]["gear"] = [True, True, True]
        state["panel"]["flaps"] = [True, True, True, True]
        state["panel"]["brake"] = [True, False, False]
        set_dice(state, [1, 4, 1, 1], [1, 4, 1, 1])
        fill_round(state)
        self.assertFalse(state["result"]["win"])
        self.assertFalse(state["result"]["checks"]["speed_below_brakes"])

    def test_play_again_starts_a_fresh_attempt(self):
        state = fresh()
        clear_track(state)
        set_dice(state, [1, 1, 1, 1], [1, 1, 1, 1])
        fill_round(state)
        state["phase"] = "game_over"
        state["game_over"] = True
        action = {"type": "play_again", "step": state["step"]}
        st.SkyTeamGame.apply_action(state, "p1", action)
        self.assertTrue(state["game_over"])
        action["step"] = state["step"]
        st.SkyTeamGame.apply_action(state, "p2", action)
        self.assertFalse(state["game_over"])
        self.assertEqual(state["round"], 1)
        self.assertEqual(state["position"], 0)


class BotTest(unittest.TestCase):
    def test_self_play_finishes_without_errors(self):
        roster = [
            {"player_id": "p1", "name": "Ada", "seat": 0, "is_bot": True},
            {"player_id": "p2", "name": "Bo", "seat": 1, "is_bot": True},
        ]
        for scenario in ("yul_basic", "ter_recto", "blq_recto", "lga_recto"):
            for seed in range(6):
                state = st.SkyTeamGame.init_game({"scenario": scenario, "seed": seed}, roster)
                guard = 0
                while not state["game_over"] and guard < 400:
                    guard += 1
                    progressed = False
                    for player in roster:
                        action = st.SkyTeamGame.bot_move(state, player["player_id"])
                        if not action:
                            continue
                        action = {key: value for key, value in action.items() if key != "delay_ms"}
                        _, error = st.SkyTeamGame.apply_action(state, player["player_id"], action)
                        self.assertIsNone(error, f"{scenario} seed {seed}: {error}")
                        progressed = True
                        if state["game_over"]:
                            break
                    if not progressed:
                        break
                self.assertTrue(state["game_over"], f"{scenario} seed {seed} did not finish")
                self.assertIsNotNone(state["result"])

    def test_bot_never_sees_the_partner_dice(self):
        state = fresh()
        view = st.SkyTeamGame.get_public_view(state, "p2")
        self.assertTrue(all("value" not in die for die in view["dice"]["pilot"]))


if __name__ == "__main__":
    unittest.main()
