import copy
import unittest

from game.pandemic import (
    CITIES,
    CITY_IDS,
    COLORS,
    CUBE_SUPPLY,
    EPIDEMIC_CARD,
    HAND_LIMIT,
    INFECTION_RATE,
    MAX_OUTBREAKS,
    MAX_STATIONS,
    NEIGHBORS,
    START_CARDS,
    START_CITY,
    START_STATIONS,
    PandemicGame,
)


def make_players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index} for index in range(count)]


class PandemicTestCase(unittest.TestCase):
    def setUp(self):
        self.state = PandemicGame.init_game({"seed": 11, "epidemics": 4}, make_players(2))
        self.first, self.second = self.state["turn_order"]
        for city_id in CITY_IDS:
            self.state["cubes"][city_id] = {}
        self.state["supply"] = {color: CUBE_SUPPLY for color in COLORS}
        self.state["infection_discard"] = []
        self.state["infection_deck"] = list(CITY_IDS)
        self.state["player_deck"] = ["lima", "santiago", "tokyo", "osaka", "manila", "sydney"]
        self.state["player_discard"] = []
        self.state["quiet_night"] = True  # skip the infection step unless a test asks for it
        self.state["log"] = []
        self.state["stations"] = [START_CITY]
        for player_id in (self.first, self.second):
            self.set_role(player_id, "contingency_planner")
            self.give(player_id)

    def act(self, player_id, **action):
        events, error = PandemicGame.apply_action(self.state, player_id, {**action, "step": self.state["step"]})
        self.assertIsNone(error, action)
        return events

    def reject(self, player_id, **action):
        _, error = PandemicGame.apply_action(self.state, player_id, {**action, "step": self.state["step"]})
        self.assertIsNotNone(error, action)

    def give(self, player_id, *cards):
        self.state["players"][player_id]["hand"] = list(cards)

    def set_role(self, player_id, role):
        self.state["players"][player_id]["role"] = role

    def place(self, player_id, city_id):
        self.state["players"][player_id]["location"] = city_id


class BoardDataTests(unittest.TestCase):
    def test_network_matches_the_published_board(self):
        self.assertEqual(len(CITY_IDS), 48)
        self.assertEqual(len(set(CITY_IDS)), 48)
        for color in COLORS:
            self.assertEqual(sum(1 for city_id in CITY_IDS if CITIES[city_id]["color"] == color), 12)
        links = {(a, b) for a in NEIGHBORS for b in NEIGHBORS[a]}
        self.assertEqual(len(links), 186)
        self.assertEqual({tuple(sorted(link)) for link in links}, {tuple(sorted(link)) for link in links if link[0] != link[1]})
        self.assertEqual(NEIGHBORS["santiago"], ("lima",))
        self.assertEqual(len(NEIGHBORS["istanbul"]), 6)
        self.assertEqual(len(NEIGHBORS["hong_kong"]), 6)
        self.assertNotIn("st_petersburg", NEIGHBORS["milan"])
        self.assertIn("sydney", NEIGHBORS["jakarta"])
        self.assertIn("ho_chi_minh_city", NEIGHBORS["manila"])


class SetupTests(unittest.TestCase):
    def test_starting_hands_stations_and_roles(self):
        for count in (2, 3, 4):
            state = PandemicGame.init_game({"seed": 3}, make_players(count))
            self.assertEqual(len(state["players"]), count)
            self.assertEqual(len({player["role"] for player in state["players"].values()}), count)
            dealt = []
            for player in state["players"].values():
                self.assertEqual(player["location"], START_CITY)
                city_cards = [card for card in player["hand"] if card in CITIES]
                self.assertEqual(len(city_cards), START_CARDS[count])
                dealt.extend(city_cards)
            self.assertEqual(len(set(dealt)), len(dealt))
            extra = [city_id for city_id in state["stations"] if city_id != START_CITY]
            self.assertEqual(len(extra), START_STATIONS[count])
            self.assertTrue(set(extra) <= set(dealt))
            self.assertEqual(len(state["stations"]), len(set(state["stations"])))

    def test_initial_infection_and_supply(self):
        state = PandemicGame.init_game({"seed": 5}, make_players(3))
        self.assertEqual(sorted(sum(cubes.values()) for cubes in state["cubes"].values()),
                         [0] * 39 + [1, 1, 1, 2, 2, 2, 3, 3, 3])
        self.assertEqual(len(state["infection_discard"]), 9)
        self.assertEqual(len(state["infection_deck"]), 39)
        for color in COLORS:
            on_board = sum(cubes.get(color, 0) for cubes in state["cubes"].values())
            self.assertEqual(state["supply"][color] + on_board, CUBE_SUPPLY)

    def test_epidemic_piles_are_even_and_the_smallest_is_on_top(self):
        for epidemics in (4, 5, 6):
            state = PandemicGame.init_game({"seed": 9, "epidemics": epidemics}, make_players(2))
            deck = state["player_deck"]
            self.assertEqual(deck.count(EPIDEMIC_CARD), epidemics)
            city_cards = len(deck) - epidemics
            base, extra = divmod(city_cards, epidemics)
            sizes = sorted([base + 1] * (epidemics - extra) + [base + 2] * extra)
            # Each pile holds one epidemic at a random spot, and the smallest pile is on top.
            above, seen = [], 0
            for card in reversed(deck):
                if card == EPIDEMIC_CARD:
                    above.append(seen)
                else:
                    seen += 1
            self.assertEqual(len(above), epidemics)
            for index, count in enumerate(above):
                self.assertGreaterEqual(count, sum(size - 1 for size in sizes[:index]))
                self.assertLessEqual(count, sum(size - 1 for size in sizes[:index + 1]))

    def test_invalid_setup_is_rejected(self):
        with self.assertRaises(ValueError):
            PandemicGame.init_game({"epidemics": 7}, make_players(2))
        with self.assertRaises(ValueError):
            PandemicGame.init_game({}, make_players(1))
        with self.assertRaises(ValueError):
            PandemicGame.init_game({}, make_players(5))
        with self.assertRaises(ValueError):
            PandemicGame.init_game({"seed": "x"}, make_players(2))
        with self.assertRaises(ValueError):
            PandemicGame.init_game({}, [{"player_id": "p0", "name": "A", "seat": 0}, {"player_id": "p0", "name": "B", "seat": 1}])

    def test_same_seed_reproduces_the_same_game(self):
        first = PandemicGame.init_game({"seed": 42, "epidemics": 5}, make_players(4))
        second = PandemicGame.init_game({"seed": 42, "epidemics": 5}, make_players(4))
        self.assertEqual(first, second)
        other = PandemicGame.init_game({"seed": 43, "epidemics": 5}, make_players(4))
        self.assertNotEqual(first["player_deck"], other["player_deck"])

    def test_save_and_restore_round_trip(self):
        state = PandemicGame.init_game({"seed": 8}, make_players(2))
        restored = PandemicGame.deserialize(PandemicGame.serialize(state))
        self.assertEqual(state, restored)
        player_id = state["turn_order"][0]
        action = {"type": "move", "step": state["step"], "pawn": player_id, "mode": "drive", "city": "chicago"}
        PandemicGame.apply_action(state, player_id, action)
        PandemicGame.apply_action(restored, player_id, action)
        self.assertEqual(state, restored)

    def test_legacy_city_totals_restore_as_native_color(self):
        state = PandemicGame.init_game({"seed": 8}, make_players(2))
        legacy = PandemicGame.serialize(state)
        legacy["cubes"] = {city_id: sum(cubes.values()) for city_id, cubes in state["cubes"].items()}
        self.assertEqual(PandemicGame.deserialize(legacy), state)
        state["cubes"]["miami"] = {"blue": 2, "yellow": 1}
        self.assertEqual(PandemicGame.deserialize(PandemicGame.serialize(state)), state)


class MovementTests(PandemicTestCase):
    def test_drive_ferry_moves_along_a_connection(self):
        self.act(self.first, type="move", pawn=self.first, mode="drive", city="chicago")
        self.assertEqual(self.state["players"][self.first]["location"], "chicago")
        self.assertEqual(self.state["actions_left"], 3)
        self.reject(self.first, type="move", pawn=self.first, mode="drive", city="tokyo")
        self.reject(self.first, type="move", pawn=self.first, mode="drive", city="chicago")

    def test_direct_flight_discards_the_destination_card(self):
        self.give(self.first, "tokyo")
        self.reject(self.first, type="move", pawn=self.first, mode="direct", city="tokyo", card="osaka")
        self.act(self.first, type="move", pawn=self.first, mode="direct", city="tokyo", card="tokyo")
        self.assertEqual(self.state["players"][self.first]["location"], "tokyo")
        self.assertEqual(self.state["players"][self.first]["hand"], [])
        self.assertEqual(self.state["player_discard"], ["tokyo"])
        self.reject(self.first, type="move", pawn=self.first, mode="direct", city="osaka", card="osaka")

    def test_charter_flight_discards_the_card_of_the_origin(self):
        self.place(self.first, "chicago")
        self.give(self.first, "chicago", "tokyo")
        self.reject(self.first, type="move", pawn=self.first, mode="charter", city="sydney", card="tokyo")
        self.act(self.first, type="move", pawn=self.first, mode="charter", city="sydney", card="chicago")
        self.assertEqual(self.state["players"][self.first]["location"], "sydney")
        self.assertEqual(self.state["players"][self.first]["hand"], ["tokyo"])

    def test_shuttle_flight_needs_stations_on_both_ends(self):
        self.state["stations"] = [START_CITY, "tokyo"]
        self.reject(self.first, type="move", pawn=self.first, mode="shuttle", city="chicago")
        self.act(self.first, type="move", pawn=self.first, mode="shuttle", city="tokyo")
        self.assertEqual(self.state["players"][self.first]["location"], "tokyo")

    def test_four_actions_draw_two_cards_and_pause_for_review(self):
        self.give(self.first, "paris")
        for city_id in ("chicago", "atlanta", "chicago", "atlanta"):
            self.act(self.first, type="move", pawn=self.first, mode="drive", city=city_id)
        self.assertEqual(self.state["phase"], "review")
        self.assertEqual(self.state["players"][self.first]["hand"], ["paris", "sydney", "manila"])
        self.assertEqual(self.state["player_deck"], ["lima", "santiago", "tokyo", "osaka"])
        self.assertEqual(self.state["review"]["player"], self.first)
        self.assertEqual(self.state["review"]["events"][0], {"type": "draw", "cards": ["sydney", "manila"]})
        self.assertIsNone(PandemicGame.active_player(self.state))
        self.assertEqual(PandemicGame.get_legal_actions(self.state, self.first), ["next_round"])
        self.act(self.first, type="next_round")
        self.assertEqual(self.state["phase"], "review")
        self.act(self.second, type="next_round")
        self.assertEqual(self.state["phase"], "actions")
        self.assertEqual(self.state["turn_order"][self.state["turn"]], self.second)
        self.assertEqual(self.state["actions_left"], 4)
        self.assertEqual(self.state["turn_number"], 2)

    def test_ending_the_turn_early_draws_and_pauses(self):
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["phase"], "review")
        self.assertEqual(len(self.state["players"][self.first]["hand"]), 2)

    def test_stale_or_unknown_actions_are_rejected(self):
        _, error = PandemicGame.apply_action(self.state, self.first, {"type": "move", "step": 99, "pawn": self.first, "mode": "drive", "city": "chicago"})
        self.assertIsNotNone(error)
        self.reject(self.second, type="move", pawn=self.second, mode="drive", city="chicago")
        self.reject(self.first, type="move", pawn=self.first, mode="drive", city="chicago", extra=1)
        self.reject("ghost", type="move", pawn=self.first, mode="drive", city="chicago")
        self.reject(self.first, type="fly", pawn=self.first, mode="drive", city="chicago")


class ActionTests(PandemicTestCase):
    def test_treat_removes_one_cube_or_all_when_cured(self):
        self.state["cubes"][START_CITY] = {"blue": 2}
        self.act(self.first, type="treat", color="blue")
        self.assertEqual(self.state["cubes"][START_CITY], {"blue": 1})
        self.assertEqual(self.state["supply"]["blue"], CUBE_SUPPLY + 1)
        self.state["cures"]["blue"] = True
        self.act(self.first, type="treat", color="blue")
        self.assertEqual(self.state["cubes"][START_CITY], {})
        self.assertTrue(self.state["eradicated"]["blue"])
        self.reject(self.first, type="treat", color="blue")
        self.reject(self.first, type="treat", color="red")

    def test_medic_removes_all_cubes_of_a_color(self):
        self.set_role(self.first, "medic")
        self.state["cubes"][START_CITY] = {"blue": 3, "yellow": 1}
        self.act(self.first, type="treat", color="blue")
        self.assertEqual(self.state["cubes"][START_CITY], {"yellow": 1})
        self.assertEqual(self.state["players"][self.first]["stats"]["treated"], 3)

    def test_eradication_requires_removing_that_color_even_in_other_regions(self):
        self.state["cubes"][START_CITY] = {"blue": 1}
        self.state["cubes"]["miami"] = {"blue": 2, "yellow": 1}
        self.state["cures"]["blue"] = True
        self.act(self.first, type="treat", color="blue")
        self.assertFalse(self.state["eradicated"]["blue"])
        self.act(self.first, type="move", pawn=self.first, mode="drive", city="miami")
        self.act(self.first, type="treat", color="blue")
        self.assertTrue(self.state["eradicated"]["blue"])
        self.assertEqual(self.state["cubes"]["miami"], {"yellow": 1})

    def test_build_station_discards_the_city_card(self):
        self.place(self.first, "chicago")
        self.reject(self.first, type="build", city="chicago")
        self.give(self.first, "chicago")
        self.act(self.first, type="build", city="chicago")
        self.assertEqual(self.state["stations"], [START_CITY, "chicago"])
        self.assertEqual(self.state["players"][self.first]["hand"], [])
        self.assertEqual(self.state["player_discard"], ["chicago"])
        self.give(self.first, "chicago")
        self.reject(self.first, type="build", city="chicago")

    def test_operations_expert_builds_without_a_card_and_relocates_when_all_stations_are_placed(self):
        self.set_role(self.first, "operations_expert")
        self.place(self.first, "chicago")
        self.act(self.first, type="build", city="chicago")
        self.assertIn("chicago", self.state["stations"])
        self.place(self.first, "tokyo")
        self.state["stations"] = ["atlanta", "chicago", "london", "cairo", "delhi", "sydney"]
        self.reject(self.first, type="build", city="tokyo")
        self.reject(self.first, type="build", city="tokyo", source="atlanta", extra=1)
        self.act(self.first, type="build", city="tokyo", source="sydney")
        self.assertEqual(sorted(self.state["stations"]), ["atlanta", "cairo", "chicago", "delhi", "london", "tokyo"])
        self.assertEqual(MAX_STATIONS - len(self.state["stations"]), 0)

    def test_share_knowledge_gives_and_takes_the_matching_city_card(self):
        self.give(self.first, START_CITY, "tokyo")
        self.give(self.second, "osaka")
        self.reject(self.first, type="share", **{"from": self.first, "to": self.second, "card": "tokyo"})
        self.act(self.first, type="share", **{"from": self.first, "to": self.second, "card": START_CITY})
        self.assertEqual(self.state["players"][self.second]["hand"], ["osaka", START_CITY])
        self.give(self.second, "osaka", START_CITY)
        self.act(self.first, type="share", **{"from": self.second, "to": self.first, "card": START_CITY})
        self.assertEqual(self.state["players"][self.first]["hand"], ["tokyo", START_CITY])

    def test_share_knowledge_needs_both_players_in_the_same_city(self):
        self.place(self.second, "chicago")
        self.give(self.first, START_CITY)
        self.reject(self.first, type="share", **{"from": self.first, "to": self.second, "card": START_CITY})

    def test_researcher_gives_and_hands_over_any_city_card(self):
        self.set_role(self.first, "researcher")
        self.give(self.first, "tokyo")
        self.give(self.second, "osaka")
        self.act(self.first, type="share", **{"from": self.first, "to": self.second, "card": "tokyo"})
        self.assertEqual(self.state["players"][self.second]["hand"], ["osaka", "tokyo"])

    def test_receiving_a_card_over_the_limit_forces_an_immediate_discard(self):
        self.give(self.first, START_CITY)
        self.give(self.second, *CITY_IDS[:HAND_LIMIT])
        self.act(self.first, type="share", **{"from": self.first, "to": self.second, "card": START_CITY})
        self.assertEqual(self.state["phase"], "discard")
        self.assertEqual(self.state["pending"]["player"], self.second)
        self.assertEqual(PandemicGame.active_player(self.state), self.second)
        self.assertEqual(PandemicGame.get_legal_actions(self.state, self.second), ["discard"])
        self.reject(self.second, type="discard", cards=[CITY_IDS[0], CITY_IDS[1]])
        self.reject(self.first, type="discard", cards=[START_CITY])
        self.act(self.second, type="discard", cards=[CITY_IDS[0]])
        self.assertEqual(self.state["phase"], "actions")
        self.assertEqual(self.state["actions_left"], 3)
        self.assertEqual(len(self.state["players"][self.second]["hand"]), HAND_LIMIT)

    def test_discover_a_cure_needs_five_cards_at_a_station(self):
        blue = [city_id for city_id in CITY_IDS if CITIES[city_id]["color"] == "blue"]
        self.give(self.first, *blue[:4])
        self.reject(self.first, type="cure", cards=blue[:4])
        self.give(self.first, *blue[:5])
        self.place(self.first, "chicago")
        self.reject(self.first, type="cure", cards=blue[:5])
        self.place(self.first, START_CITY)
        self.reject(self.first, type="cure", cards=blue[:4] + [blue[5]])
        self.act(self.first, type="cure", cards=blue[:5])
        self.assertTrue(self.state["cures"]["blue"])
        self.assertEqual(self.state["players"][self.first]["hand"], [])
        self.assertEqual(self.state["player_discard"], blue[:5])
        self.assertEqual(self.state["players"][self.first]["stats"]["cures"], 1)

    def test_scientist_needs_only_four_cards(self):
        self.set_role(self.first, "scientist")
        red = [city_id for city_id in CITY_IDS if CITIES[city_id]["color"] == "red"]
        self.give(self.first, *red[:4])
        self.act(self.first, type="cure", cards=red[:4])
        self.assertTrue(self.state["cures"]["red"])

    def test_fourth_cure_wins_immediately_and_waits_for_confirmation(self):
        for color in ("blue", "yellow", "black"):
            self.state["cures"][color] = True
        red = [city_id for city_id in CITY_IDS if CITIES[city_id]["color"] == "red"]
        self.give(self.first, *red[:5])
        self.act(self.first, type="cure", cards=red[:5])
        self.assertEqual(self.state["phase"], "final")
        self.assertEqual(self.state["result"], {"won": True, "reason": "cures"})
        self.assertEqual(PandemicGame.get_legal_actions(self.state, self.first), ["confirm_end"])
        self.act(self.first, type="confirm_end")
        self.assertFalse(self.state["game_over"])
        self.act(self.second, type="confirm_end")
        self.assertTrue(self.state["game_over"])
        self.assertEqual(self.state["phase"], "game_over")
        self.assertEqual(PandemicGame.get_legal_actions(self.state, self.first), [])

    def test_medic_clears_cured_cubes_by_entering_a_city(self):
        self.set_role(self.first, "medic")
        self.state["cures"]["blue"] = True
        self.state["cubes"]["miami"] = {"blue": 2, "yellow": 1}
        self.act(self.first, type="move", pawn=self.first, mode="drive", city="miami")
        self.assertEqual(self.state["cubes"]["miami"], {"yellow": 1})
        self.assertTrue(self.state["eradicated"]["blue"])

    def test_dispatcher_moves_other_pawns_and_joins_the_team(self):
        self.set_role(self.first, "dispatcher")
        self.act(self.first, type="move", pawn=self.second, mode="drive", city="chicago")
        self.assertEqual(self.state["players"][self.second]["location"], "chicago")
        self.assertEqual(self.state["players"][self.first]["location"], START_CITY)
        self.place(self.second, "tokyo")
        self.act(self.first, type="move", pawn=self.first, mode="join", city="tokyo")
        self.assertEqual(self.state["players"][self.first]["location"], "tokyo")
        self.reject(self.first, type="move", pawn=self.first, mode="join", city="chicago")
        self.set_role(self.first, "medic")
        self.reject(self.first, type="move", pawn=self.second, mode="drive", city="miami")

    def test_operations_expert_flies_from_a_station_once_per_turn(self):
        self.set_role(self.first, "operations_expert")
        self.give(self.first, "osaka", "manila")
        self.place(self.first, "chicago")
        self.reject(self.first, type="move", pawn=self.first, mode="ops", city="sydney", card="osaka")
        self.act(self.first, type="move", pawn=self.first, mode="drive", city=START_CITY)
        self.act(self.first, type="move", pawn=self.first, mode="ops", city="sydney", card="osaka")
        self.assertEqual(self.state["players"][self.first]["location"], "sydney")
        self.assertTrue(self.state["ops_flight_used"])
        self.reject(self.first, type="move", pawn=self.first, mode="ops", city="lima", card="manila")
        self.assertEqual(self.state["actions_left"], 2)

    def test_contingency_planner_stores_and_plays_an_event_from_the_discard_pile(self):
        self.set_role(self.first, "contingency_planner")
        self.state["player_discard"] = ["airlift", "lima"]
        self.act(self.first, type="contingency", card="airlift")
        self.assertEqual(self.state["players"][self.first]["stored"], "airlift")
        self.assertEqual(self.state["player_discard"], ["lima"])
        self.act(self.first, type="event", card="airlift", pawn=self.second, city="tokyo")
        self.assertEqual(self.state["players"][self.second]["location"], "tokyo")
        self.assertIsNone(self.state["players"][self.first]["stored"])
        self.assertEqual(self.state["player_discard"], ["lima"])
        self.assertEqual(self.state["actions_left"], 3)


class InfectionTests(PandemicTestCase):
    def test_infection_step_draws_the_rate_from_the_top(self):
        self.state["quiet_night"] = False
        self.state["infection_deck"] = ["lima", "santiago", "tokyo"]
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["cubes"]["tokyo"], {"red": 1})
        self.assertEqual(self.state["cubes"]["santiago"], {"yellow": 1})
        self.assertEqual(self.state["cubes"]["lima"], {})
        self.assertEqual(self.state["infection_discard"], ["tokyo", "santiago"])
        self.assertEqual(self.state["review"]["events"][-1], {"type": "infect", "city": "santiago", "outbreaks": 0})

    def test_one_quiet_night_skips_the_next_infection_step(self):
        self.state["quiet_night"] = False
        self.give(self.second, "one_quiet_night")
        self.act(self.second, type="event", card="one_quiet_night")
        self.assertTrue(self.state["quiet_night"])
        self.act(self.first, type="end_turn")
        self.assertFalse(any(self.state["cubes"].values()))
        self.assertFalse(self.state["quiet_night"])
        self.assertEqual(self.state["review"]["events"][-1], {"type": "quiet_night"})

    def test_outbreak_spreads_to_connected_cities(self):
        self.state["cubes"]["chicago"] = {"blue": 3}
        self.state["infection_deck"] = ["lima", "santiago", "chicago"]
        self.state["quiet_night"] = False
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["outbreaks"], 1)
        self.assertEqual(self.state["cubes"]["chicago"], {"blue": 3})
        for city_id in NEIGHBORS["chicago"]:
            self.assertEqual(self.state["cubes"][city_id], {"blue": 1}, city_id)
        self.assertEqual(self.state["phase"], "review")

    def test_outbreak_chain_reaction_counts_each_city_once(self):
        self.state["cubes"]["chicago"] = {"blue": 3}
        self.state["cubes"]["atlanta"] = {"blue": 3}
        self.state["cubes"]["miami"] = {"yellow": 3}
        self.state["infection_deck"] = ["lima", "santiago", "chicago"]
        self.state["quiet_night"] = False
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["outbreaks"], 2)
        self.assertEqual(self.state["cubes"]["washington"], {"blue": 1})
        self.assertEqual(self.state["cubes"]["miami"], {"yellow": 3, "blue": 1})
        self.assertEqual(self.state["cubes"]["chicago"], {"blue": 3})
        self.assertEqual(self.state["supply"]["yellow"], CUBE_SUPPLY - 1)

    def test_medic_blocks_a_cured_foreign_color_but_not_the_uncured_local_color(self):
        self.set_role(self.second, "medic")
        self.place(self.second, "miami")
        self.state["cures"]["blue"] = True
        self.state["cubes"]["atlanta"] = {"blue": 3}
        self.state["quiet_night"] = False
        self.state["infection_deck"] = ["miami", "atlanta"]
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["cubes"]["miami"], {"yellow": 1})

    def test_eighth_outbreak_loses_the_game(self):
        self.state["outbreaks"] = MAX_OUTBREAKS - 1
        self.state["cubes"]["chicago"] = {"blue": 3}
        self.state["infection_deck"] = ["lima", "santiago", "chicago"]
        self.state["quiet_night"] = False
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["phase"], "final")
        self.assertEqual(self.state["result"], {"won": False, "reason": "outbreaks"})

    def test_running_out_of_cubes_loses_the_game(self):
        self.state["supply"]["blue"] = 0
        self.state["infection_deck"] = ["lima", "santiago", "chicago"]
        self.state["quiet_night"] = False
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["result"], {"won": False, "reason": "cubes"})

    def test_empty_player_deck_loses_the_game(self):
        self.state["player_deck"] = ["lima"]
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["result"], {"won": False, "reason": "time"})

    def test_epidemic_increases_the_rate_infects_the_bottom_card_and_intensifies(self):
        self.state["player_deck"] = ["lima", EPIDEMIC_CARD]
        self.state["infection_deck"] = ["tokyo", "osaka", "manila", "sydney"]
        self.state["infection_discard"] = ["paris", "london"]
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["epidemics"], 1)
        self.assertEqual(INFECTION_RATE[self.state["epidemics"]], INFECTION_RATE[1])
        self.assertEqual(self.state["cubes"]["tokyo"], {"red": 3})
        self.assertEqual(self.state["cubes"]["osaka"], {})
        self.assertEqual(self.state["infection_discard"], [])
        self.assertEqual(self.state["infection_deck"][:3], ["osaka", "manila", "sydney"])
        self.assertCountEqual(self.state["infection_deck"][3:], ["paris", "london", "tokyo"])
        self.assertEqual(self.state["players"][self.first]["hand"], ["lima"])
        self.assertEqual([event["type"] for event in self.state["review"]["events"]],
                         ["epidemic", "draw", "quiet_night"])

    def test_intensify_does_not_trigger_a_false_eighth_outbreak(self):
        self.state["outbreaks"] = 7
        self.state["cubes"]["osaka"] = {"red": 3}
        self.state["player_deck"] = ["lima", EPIDEMIC_CARD]
        self.state["infection_deck"] = ["tokyo", "osaka"]
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["phase"], "review")
        self.assertEqual(self.state["outbreaks"], 7)

    def test_epidemic_on_an_infected_city_tops_up_and_outbreaks(self):
        self.state["player_deck"] = ["lima", EPIDEMIC_CARD]
        self.state["infection_deck"] = ["tokyo", "osaka", "manila", "sydney"]
        self.state["cubes"]["tokyo"] = {"red": 1, "black": 2}
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["cubes"]["tokyo"], {"red": 3, "black": 2})
        self.assertEqual(self.state["outbreaks"], 1)
        self.assertEqual(self.state["cubes"]["osaka"], {"red": 1})

    def test_eradicated_disease_ignores_infection_cards(self):
        self.state["cures"]["blue"] = self.state["eradicated"]["blue"] = True
        self.state["infection_deck"] = ["lima", "santiago", "chicago"]
        self.state["quiet_night"] = False
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["cubes"]["chicago"], {})
        self.assertEqual(self.state["infection_discard"], ["chicago", "santiago"])

    def test_quarantine_specialist_protects_her_city_and_its_neighbours(self):
        self.set_role(self.second, "quarantine_specialist")
        self.state["infection_deck"] = ["lima", "atlanta", "chicago", "tokyo"]
        self.state["quiet_night"] = False
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["cubes"]["atlanta"], {})
        self.assertEqual(self.state["cubes"]["chicago"], {})
        self.assertEqual(self.state["cubes"]["tokyo"], {"red": 1})

    def test_hand_limit_after_drawing(self):
        self.give(self.first, *CITY_IDS[:HAND_LIMIT])
        self.state["player_deck"] = ["lima", "santiago", "tokyo"]
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["phase"], "discard")
        self.assertEqual(self.state["pending"], {"type": "discard", "player": self.first, "resume": "infect"})
        self.act(self.first, type="discard", cards=[CITY_IDS[0], CITY_IDS[1]])
        self.assertEqual(self.state["phase"], "review")
        self.assertEqual(len(self.state["players"][self.first]["hand"]), HAND_LIMIT)


class EventTests(PandemicTestCase):
    def test_airlift_moves_any_pawn(self):
        self.give(self.second, "airlift")
        self.assertIn("event", PandemicGame.get_legal_actions(self.state, self.second))
        self.act(self.second, type="event", card="airlift", pawn=self.first, city="tokyo")
        self.assertEqual(self.state["players"][self.first]["location"], "tokyo")
        self.assertEqual(self.state["player_discard"], ["airlift"])
        self.assertEqual(self.state["players"][self.second]["stats"]["events"], 1)
        self.assertEqual(self.state["actions_left"], 4)

    def test_government_grant_builds_a_free_station(self):
        self.give(self.first, "government_grant")
        self.act(self.first, type="event", card="government_grant", city="tokyo")
        self.assertEqual(self.state["stations"], [START_CITY, "tokyo"])
        self.assertEqual(self.state["players"][self.first]["hand"], [])
        self.reject(self.first, type="event", card="government_grant", city="tokyo")

    def test_resilient_population_removes_an_infection_card_from_the_game(self):
        self.state["infection_discard"] = ["tokyo", "osaka"]
        self.give(self.first, "resilient_population")
        self.reject(self.first, type="event", card="resilient_population", infection_card="lima")
        self.act(self.first, type="event", card="resilient_population", infection_card="tokyo")
        self.assertEqual(self.state["infection_discard"], ["osaka"])
        self.assertEqual(self.state["removed_infection"], ["tokyo"])

    def test_forecast_rearranges_the_top_six_infection_cards(self):
        self.state["infection_deck"] = ["lima", "santiago", "tokyo", "osaka", "manila", "sydney", "cairo", "delhi"]
        self.give(self.first, "forecast")
        self.act(self.first, type="event", card="forecast")
        top = ["tokyo", "osaka", "manila", "sydney", "cairo", "delhi"]
        self.assertEqual(self.state["pending"], {"type": "forecast", "player": self.first, "cards": top})
        self.assertEqual(PandemicGame.get_legal_actions(self.state, self.first), ["event", "cancel_forecast"])
        self.assertEqual(PandemicGame.get_legal_actions(self.state, self.second), [])
        self.reject(self.first, type="event", card="forecast", order=["sydney", "manila", "osaka", "tokyo", "santiago", "cairo"])
        order = ["delhi", "cairo", "sydney", "manila", "osaka", "tokyo"]
        self.act(self.first, type="event", card="forecast", order=order)
        self.assertEqual(self.state["infection_deck"][-6:], list(reversed(order)))
        self.assertIsNone(self.state["pending"])
        self.assertEqual(self.state["player_discard"], ["forecast"])

    def test_forecast_can_be_cancelled(self):
        self.give(self.first, "forecast")
        self.act(self.first, type="event", card="forecast")
        self.act(self.first, type="cancel_forecast")
        self.assertIsNone(self.state["pending"])
        self.assertEqual(self.state["players"][self.first]["hand"], ["forecast"])

    def test_events_are_not_playable_outside_a_turn(self):
        self.give(self.first, "one_quiet_night")
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["phase"], "review")
        self.reject(self.first, type="event", card="one_quiet_night")

    def test_event_reduces_a_pending_discard(self):
        self.state["player_deck"] = ["lima", "santiago", "tokyo"]
        self.give(self.first, "one_quiet_night", *CITY_IDS[:HAND_LIMIT - 2])
        self.act(self.first, type="end_turn")
        self.assertEqual(self.state["phase"], "discard")
        self.act(self.first, type="event", card="one_quiet_night")
        self.assertEqual(self.state["phase"], "review")


class PublicViewTests(PandemicTestCase):
    def test_view_exposes_open_hands_and_hides_the_deck_order(self):
        self.give(self.first, "tokyo", "airlift")
        view = PandemicGame.get_public_view(self.state, self.second)
        self.assertEqual(view["you"], self.second)
        self.assertEqual(view["active_player"], self.first)
        self.assertEqual(view["legal_actions"], [])
        self.assertEqual(view["players"][0]["hand"], ["tokyo", "airlift"])
        self.assertEqual(view["player_deck_count"], 6)
        self.assertNotIn("player_deck", view)
        self.assertNotIn("infection_deck", view)
        self.assertNotIn("shuffle_seed", view)
        self.assertEqual(view["legal"]["moves"], {})
        self.assertEqual(view["legal"]["events"], {})
        own = PandemicGame.get_public_view(self.state, self.first)
        self.assertEqual(own["legal"]["moves"][self.first]["chicago"], ["drive"])
        self.assertEqual(own["legal"]["moves"][self.first]["tokyo"], ["direct"])
        self.assertEqual(own["legal"]["events"], {"airlift": "hand"})

    def test_spectator_view_has_no_legal_actions(self):
        view = PandemicGame.get_public_view(self.state, "spectator")
        self.assertEqual(view["legal_actions"], [])
        self.assertEqual(view["legal"]["moves"], {})

    def test_view_reports_legal_details_for_the_active_player(self):
        self.place(self.first, "chicago")
        self.state["cubes"]["chicago"] = {"blue": 2, "yellow": 1}
        self.give(self.first, "chicago", "tokyo")
        self.state["stations"] = [START_CITY, "london"]
        view = PandemicGame.get_public_view(self.state, self.first)
        self.assertEqual(view["legal"]["treat"], {"blue": 1, "yellow": 1})
        self.assertEqual(view["cubes_by_color"]["chicago"], {"blue": 2, "yellow": 1})
        view["cubes_by_color"]["chicago"].clear()
        self.assertEqual(self.state["cubes"]["chicago"], {"blue": 2, "yellow": 1})
        self.assertEqual(view["legal"]["build"], {"city": "chicago", "free": False, "card": "chicago",
                                                  "needs_from": False, "sources": []})
        self.assertEqual(view["legal"]["moves"][self.first]["tokyo"], ["direct", "charter"])
        self.assertEqual(view["legal"]["moves"][self.first]["atlanta"], ["drive", "charter"])
        self.assertNotIn("shuttle", view["legal"]["moves"][self.first]["london"])
        self.assertIn("end_turn", view["legal_actions"])
        self.assertIn("treat", view["legal_actions"])
        self.assertIn("build", view["legal_actions"])


class HintTests(PandemicTestCase):
    def test_active_player_gets_ranked_suggestions_with_reasons(self):
        self.state["cubes"][START_CITY] = {"blue": 3}
        hint = PandemicGame.get_hint(self.state, self.first)
        self.assertEqual(hint["kind"], "actions")
        self.assertIn("轮到你", hint["headline"]["zh"])
        self.assertIn("your turn", hint["headline"]["en"])
        top = hint["items"][0]
        self.assertEqual((top["rank"], top["level"], top["action"]["type"]), (1, "high", "treat"))
        self.assertIn("爆发", top["reason"]["zh"])
        self.assertIn("outbreak", top["reason"]["en"])
        self.assertEqual([item["rank"] for item in hint["items"]], list(range(1, len(hint["items"]) + 1)))
        scores = [item["score"] for item in hint["items"]]
        self.assertEqual(scores, sorted(scores, reverse=True))
        for item in hint["items"]:
            self.assertTrue(item["title"]["zh"] and item["title"]["en"] and item["reason"]["zh"] and item["reason"]["en"])
            self.assertIn(item["level"], ("high", "medium", "low"))
        self.assertTrue(hint["notes"])

    def test_every_suggested_action_is_legal(self):
        self.state["cubes"][START_CITY] = {"blue": 3}
        self.state["cubes"]["chicago"] = {"blue": 2}
        self.state["infection_discard"] = ["chicago"]
        self.give(self.first, START_CITY, "tokyo")
        self.give(self.second, START_CITY)
        hint = PandemicGame.get_hint(self.state, self.first)
        suggested = [item for item in hint["items"] if item["action"] and item["action"]["type"] != "end_turn"]
        self.assertTrue(suggested)
        for item in suggested:
            trial = copy.deepcopy(self.state)
            _, error = PandemicGame.apply_action(trial, self.first, {**item["action"], "step": trial["step"]})
            self.assertIsNone(error, item["title"]["en"])

    def test_cure_outranks_everything_else(self):
        blue = [city_id for city_id in CITY_IDS if CITIES[city_id]["color"] == "blue"]
        self.give(self.first, *blue[:5])
        self.state["cubes"][START_CITY] = {"blue": 3}
        hint = PandemicGame.get_hint(self.state, self.first)
        self.assertEqual(hint["items"][0]["action"], {"type": "cure", "cards": blue[:5]})
        self.assertIn("解药", hint["items"][0]["title"]["zh"])

    def test_meeting_suggestion_when_a_teammate_holds_the_missing_card(self):
        red = [city_id for city_id in CITY_IDS if CITIES[city_id]["color"] == "red"]
        self.give(self.first, *red[:3])
        self.give(self.second, red[3])
        hint = PandemicGame.get_hint(self.state, self.first)
        titles = [item["title"]["en"] for item in hint["items"]]
        self.assertTrue(any(title.startswith("Meet ") for title in titles), titles)

    def test_waiting_player_sees_the_turn_owner_suggestions(self):
        hint = PandemicGame.get_hint(self.state, self.second)
        self.assertEqual(hint["kind"], "waiting")
        self.assertIn("Player 0", hint["headline"]["en"])
        self.assertEqual(hint["team"][0]["rank"], 1)

    def test_event_advice_for_the_holder(self):
        self.state["outbreaks"] = 5
        self.state["quiet_night"] = False
        self.give(self.second, "one_quiet_night")
        hint = PandemicGame.get_hint(self.state, self.second)
        self.assertEqual(hint["items"][0]["action"], {"type": "event", "card": "one_quiet_night"})
        self.assertIn("感染", hint["items"][0]["reason"]["zh"])

    def test_review_final_and_pending_hints(self):
        self.act(self.first, type="end_turn")
        hint = PandemicGame.get_hint(self.state, self.second)
        self.assertEqual(hint["kind"], "review")
        self.assertEqual(hint["items"][0]["target"], "review")
        self.act(self.second, type="next_round")
        self.state["phase"] = "discard"
        self.state["pending"] = {"type": "discard", "player": self.first, "resume": "infect"}
        self.give(self.first, *CITY_IDS[:HAND_LIMIT + 2])
        discard_hint = PandemicGame.get_hint(self.state, self.first)
        self.assertEqual(discard_hint["kind"], "pending")
        self.assertEqual(len(discard_hint["items"]), 2)
        self.assertEqual(PandemicGame.get_hint(self.state, self.second)["kind"], "waiting")
        self.state.update(phase="final", pending=None, result={"won": True, "reason": "cures"})
        self.assertEqual(PandemicGame.get_hint(self.state, self.first)["kind"], "over")
        self.assertEqual(PandemicGame.get_hint(self.state, "spectator")["kind"], "spectator")

    def test_hint_uses_public_information_only(self):
        self.state["cubes"][START_CITY] = {"blue": 3}
        first = PandemicGame.get_hint(self.state, self.first)
        self.state["player_deck"] = list(reversed(self.state["player_deck"]))
        self.state["infection_deck"] = list(reversed(self.state["infection_deck"]))
        self.assertEqual(PandemicGame.get_hint(self.state, self.first), first)
        view = PandemicGame.get_public_view(self.state, self.first)
        self.assertEqual(view["hint"], first)
        self.assertLessEqual(set(view["hint"]), {"kind", "headline", "items", "team", "notes"})


class BotTests(unittest.TestCase):
    def play(self, seed, count, epidemics=4, limit=4000):
        state = PandemicGame.init_game({"seed": seed, "epidemics": epidemics}, make_players(count))
        steps = 0
        while not state["game_over"] and steps < limit:
            progressed = False
            for player_id in state["turn_order"]:
                action = PandemicGame.bot_move(state, player_id)
                if not action:
                    continue
                _, error = PandemicGame.apply_action(state, player_id, action)
                self.assertIsNone(error, (seed, player_id, action))
                progressed = True
                steps += 1
                if state["game_over"]:
                    break
            self.assertTrue(progressed, (seed, state["phase"], state["pending"]))
        return state

    def test_bots_finish_complete_games(self):
        for seed in range(6):
            for count in (2, 4):
                state = self.play(seed, count)
                self.assertTrue(state["game_over"])
                self.assertIn(state["result"]["reason"], ("cures", "outbreaks", "cubes", "time"))

    def test_bots_wait_outside_their_turn_and_confirm_reviews(self):
        state = PandemicGame.init_game({"seed": 2}, make_players(2))
        first, second = state["turn_order"]
        self.assertIsNone(PandemicGame.bot_move(state, second))
        state["phase"] = "review"
        self.assertEqual(PandemicGame.bot_move(state, first), {"type": "next_round", "step": state["step"]})
        state["phase"] = "final"
        self.assertEqual(PandemicGame.bot_move(state, second), {"type": "confirm_end", "step": state["step"]})

    def test_bot_treats_a_dangerous_city_it_stands_in(self):
        state = PandemicGame.init_game({"seed": 4}, make_players(2))
        first = state["turn_order"][0]
        for city_id in CITY_IDS:
            state["cubes"][city_id] = {}
        state["cubes"][START_CITY] = {"blue": 1, "yellow": 3}
        self.assertEqual(PandemicGame.bot_move(state, first)["type"], "treat")
        self.assertEqual(PandemicGame.bot_move(state, first)["color"], "yellow")

    def test_bot_discards_down_to_the_hand_limit(self):
        state = PandemicGame.init_game({"seed": 6}, make_players(2))
        first = state["turn_order"][0]
        state["players"][first]["hand"] = list(CITY_IDS[:HAND_LIMIT + 1])
        state["phase"] = "discard"
        state["pending"] = {"type": "discard", "player": first, "resume": "infect"}
        action = PandemicGame.bot_move(state, first)
        self.assertEqual(action["type"], "discard")
        self.assertEqual(len(action["cards"]), 1)


if __name__ == "__main__":
    unittest.main()
