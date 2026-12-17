"""New York Zoo rules, public view, bot and room integration tests."""
import asyncio
import copy
import json
import random
import unittest
from tempfile import TemporaryDirectory

import app
from tests.test_room_session import DummySio
from game.new_york_zoo import (
    ACTION_SCHEMA,
    ATTRACTIONS,
    CONFIG_SCHEMA,
    DATA,
    ENCLOSURES,
    PATCH_ZONES,
    START_ZONE,
    ZONES,
    NewYorkZooGame,
    _add_tile,
    _construction_cells,
    legal_placements,
    reachable_zones,
)
from jsonschema import Draft7Validator


def make_players(count):
    return [{"player_id": f"p{index + 1}", "name": f"P{index + 1}", "seat": index + 1} for index in range(count)]


def new_game(count=2, variant="standard", seed=1):
    return NewYorkZooGame.init_game({"variant": variant, "seed": seed}, make_players(count))


def act(state, player_id, action):
    return NewYorkZooGame.apply_action(state, player_id, {**action, "step": state["step"]})


def fill_except(player, keep):
    for cell in _construction_cells(player):
        if cell not in keep:
            _add_tile(player, "attraction", "att_1", [cell], "attraction")


def place_enclosure(player, cells, species=None, count=0):
    record = _add_tile(player, "enclosure", "patch_18", cells, "main")
    record["animal"] = species
    record["count"] = count
    return record


def first_placement(player, mask):
    return legal_placements(player, mask)[0]


class DataAndSetupTest(unittest.TestCase):
    def test_material_matches_the_rulebook(self):
        tiers = {}
        for entry in DATA["enclosures"]:
            tiers[entry["tier"]] = tiers.get(entry["tier"], 0) + 1
        self.assertEqual(tiers, {"lightest": 8, "light": 15, "dark": 15, "darkest": 7})
        self.assertEqual(len(DATA["enclosures"]), 45)
        counts = {}
        for entry in DATA["attractions"]:
            counts[entry["size"]] = counts.get(entry["size"], 0) + (entry["count"] or 0)
        self.assertEqual(counts, {1: 0, 2: 6, 3: 6, 4: 2, 6: 1, 8: 1})
        self.assertEqual(len(ZONES), 25)
        self.assertEqual(len(PATCH_ZONES), 15)
        animal_zones = [zone for zone, info in ZONES.items() if info["type"] == "animal"]
        self.assertEqual(len(animal_zones), 10)
        self.assertTrue(all(len(ZONES[zone]["animals"]) == 2 for zone in animal_zones))
        self.assertEqual(len(DATA["strip"]["birth_lines"]), 5)
        self.assertEqual(START_ZONE, 10)

    def test_initial_state(self):
        for count, move_max in ((2, 4), (3, 3), (4, 4), (5, 3)):
            state = new_game(count, seed=7)
            self.assertEqual(state["phase"], "move")
            self.assertEqual(state["active"], "p1")
            self.assertEqual(state["elephant"], START_ZONE)
            self.assertEqual(NewYorkZooGame.active_player(state), "p1")
            self.assertEqual(state["move_max"] if "move_max" in state else move_max, move_max)
            self.assertEqual(NewYorkZooGame.get_public_view(state, "p1")["move_max"], move_max)
            for zone in PATCH_ZONES:
                stack = state["strip"][str(zone)]
                self.assertEqual(len(stack), 3)
                tiers = [ENCLOSURES[tile]["tier"] for tile in stack]
                if ZONES[zone]["slot"] == "end":
                    self.assertEqual(tiers, ["darkest", "dark", "light"])
                else:
                    self.assertEqual(tiers, ["dark", "light", "lightest"])
            used = [tile for stack in state["strip"].values() for tile in stack]
            self.assertEqual(len(set(used)), 45)
        state = new_game(3, seed=7)
        board = DATA["boards"]["3"][0]
        player = state["players"]["p1"]
        self.assertEqual(player["empty"], len(_construction_cells(board)))
        self.assertEqual(player["houses"][:2], board["animals"])
        self.assertEqual(len(player["houses"]), board["houses"])

    def test_config_validation(self):
        self.assertTrue(Draft7Validator(CONFIG_SCHEMA).is_valid({"variant": "fast", "seed": 3}))
        self.assertFalse(Draft7Validator(CONFIG_SCHEMA).is_valid({"variant": "solo"}))
        with self.assertRaises(ValueError):
            NewYorkZooGame.init_game({"variant": "nope"}, make_players(2))
        with self.assertRaises(ValueError):
            NewYorkZooGame.init_game({}, make_players(1))
        state = new_game(3, variant="fast", seed=2)
        self.assertEqual(state["variant"], "standard")
        self.assertEqual(state["phase"], "move")

    def test_reach_counts_steps_and_birth_lines(self):
        state = new_game(2, seed=1)
        reach = reachable_zones(state, "p1")
        self.assertEqual([item["zone"] for item in reach], [11, 12, 13, 14])
        self.assertEqual([item["steps"] for item in reach], [1, 2, 3, 4])
        self.assertEqual(reach[-1]["births"], ["fox"])
        self.assertTrue(all(item["legal"] for item in reach))
        state = new_game(3, seed=1)
        self.assertEqual([item["zone"] for item in reachable_zones(state, "p1")], [11, 12, 13])

    def test_empty_slots_are_skipped(self):
        state = new_game(2, seed=1)
        state["strip"]["11"] = []
        reach = reachable_zones(state, "p1")
        self.assertEqual([item["zone"] for item in reach], [12, 13, 14, 15])
        self.assertEqual([item["steps"] for item in reach], [1, 2, 3, 4])
        _, error = act(state, "p1", {"type": "move", "zone": 11})
        self.assertIsNotNone(error)

    def test_tiles_cannot_enter_the_barn_or_overlap(self):
        state = new_game(2, seed=1)
        player = state["players"]["p1"]
        state["turn"]["patch"] = "patch_18"
        state["phase"] = "place_enclosure"
        _, error = act(state, "p1", {"type": "place_enclosure", "row": 0, "col": 0, "rotation": 0, "flip": False})
        self.assertIsNotNone(error)
        place_enclosure(player, [(8, 0), (8, 1), (8, 2), (8, 3)])
        _, error = act(state, "p1", {"type": "place_enclosure", "row": 8, "col": 2, "rotation": 0, "flip": False})
        self.assertIsNotNone(error)


class MainActionTest(unittest.TestCase):
    def test_place_enclosure_then_populate(self):
        state = new_game(2, seed=3)
        player = state["players"]["p1"]
        top = state["strip"]["11"][0]
        _, error = act(state, "p1", {"type": "move", "zone": 11})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "place_enclosure")
        self.assertEqual(state["turn"]["patch"], top)
        self.assertEqual(len(state["strip"]["11"]), 2)
        spot = first_placement(player, ENCLOSURES[top]["mask"])
        _, error = act(state, "p1", {"type": "place_enclosure", "row": spot["row"], "col": spot["col"],
                                     "rotation": spot["rotation"], "flip": spot["flip"]})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "populate")
        uid = state["turn"]["new_uid"]
        _, error = act(state, "p1", {"type": "populate", "sources": [{"kind": "house", "index": 0}]})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "move")
        self.assertEqual(state["active"], "p2")
        record = player["enclosures"][uid]
        self.assertEqual((record["animal"], record["count"]), ("meerkat", 1))
        self.assertIsNone(player["houses"][0])

    def test_populate_requires_same_species_and_distinct_sources(self):
        state = new_game(2, seed=3)
        player = state["players"]["p1"]
        record = place_enclosure(player, [(8, 0), (8, 1), (8, 2), (8, 3)])
        state["phase"] = "populate"
        state["turn"]["new_uid"] = record["uid"]
        _, error = act(state, "p1", {"type": "populate", "sources": [{"kind": "house", "index": 0},
                                                                     {"kind": "house", "index": 1}]})
        self.assertIsNotNone(error)
        self.assertEqual(record["count"], 0)
        _, error = act(state, "p1", {"type": "populate", "sources": [{"kind": "house", "index": 0},
                                                                     {"kind": "house", "index": 0}]})
        self.assertIsNotNone(error)
        _, error = act(state, "p1", {"type": "populate", "sources": []})
        self.assertIsNotNone(error)

    def test_populate_leaves_one_animal_behind(self):
        state = new_game(2, seed=3)
        player = state["players"]["p1"]
        source = place_enclosure(player, [(8, 0), (8, 1), (8, 2), (8, 3)], "fox", 2)
        target = place_enclosure(player, [(7, 0), (7, 1), (7, 2), (7, 3)])
        state["phase"] = "populate"
        state["turn"]["new_uid"] = target["uid"]
        player["houses"] = ["fox", None, None]
        _, error = act(state, "p1", {"type": "populate", "sources": [{"kind": "house", "index": 0},
                                                                     {"kind": "enclosure", "uid": source["uid"]}]})
        self.assertIsNone(error)
        self.assertEqual((target["animal"], target["count"]), ("fox", 2))
        self.assertEqual(source["count"], 1)
        single = place_enclosure(player, [(6, 0), (6, 1), (6, 2), (6, 3)], "fox", 1)
        other = place_enclosure(player, [(5, 5), (5, 6), (5, 7), (5, 8)])
        state["phase"] = "populate"
        state["turn"]["new_uid"] = other["uid"]
        state["turn"]["stage"] = "main"
        _, error = act(state, "p1", {"type": "populate", "sources": [{"kind": "enclosure", "uid": single["uid"]}]})
        self.assertIsNotNone(error)

    def test_acquire_pair_with_house_supplement(self):
        state = new_game(2, seed=4)
        player = state["players"]["p1"]
        record = place_enclosure(player, [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4)], "fox", 1)
        player["houses"] = ["fox", None, None]
        state["elephant"] = 1
        _, error = act(state, "p1", {"type": "move", "zone": 2})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "acquire")
        self.assertEqual(state["turn"]["pending"], ["fox", "kangaroo"])
        _, error = act(state, "p1", {"type": "acquire", "animal": "fox",
                                     "target": {"kind": "enclosure", "uid": record["uid"]}, "house": 0})
        self.assertIsNone(error)
        self.assertEqual(record["count"], 3)
        self.assertIsNone(player["houses"][0])
        self.assertEqual(state["turn"]["added"][record["uid"]], 2)
        self.assertEqual(state["phase"], "acquire")
        _, error = act(state, "p1", {"type": "acquire", "animal": "kangaroo", "target": {"kind": "house", "index": 1}})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "move")
        self.assertEqual(state["active"], "p2")
        self.assertEqual(player["houses"][1], "kangaroo")

    def test_two_animals_per_enclosure_per_action(self):
        state = new_game(2, seed=4)
        player = state["players"]["p1"]
        record = place_enclosure(player, [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5)], "fox", 0)
        player["houses"] = ["fox", "fox", None]
        state["elephant"] = 1
        act(state, "p1", {"type": "move", "zone": 2})
        state["turn"]["pending"] = ["fox", "fox", "fox"]
        _, error = act(state, "p1", {"type": "acquire", "animal": "fox",
                                     "target": {"kind": "enclosure", "uid": record["uid"]}})
        self.assertIsNone(error)
        _, error = act(state, "p1", {"type": "acquire", "animal": "fox",
                                     "target": {"kind": "enclosure", "uid": record["uid"]}, "house": 0})
        self.assertIsNotNone(error)
        _, error = act(state, "p1", {"type": "acquire", "animal": "fox",
                                     "target": {"kind": "enclosure", "uid": record["uid"]}})
        self.assertIsNone(error)
        self.assertEqual(record["count"], 2)
        _, error = act(state, "p1", {"type": "acquire", "animal": "fox",
                                     "target": {"kind": "enclosure", "uid": record["uid"]}})
        self.assertIsNotNone(error)
        self.assertEqual(record["count"], 2)

    def test_acquire_any_single_animal(self):
        state = new_game(2, seed=4)
        player = state["players"]["p1"]
        player["houses"] = [None, None, None]
        state["elephant"] = 1
        act(state, "p1", {"type": "move", "zone": 2})
        _, error = act(state, "p1", {"type": "acquire_any", "animal": "penguin",
                                     "target": {"kind": "house", "index": 0}})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "move")
        self.assertEqual(player["houses"][0], "penguin")
        state["elephant"] = 1
        state["turn_index"] = 0
        state["phase"] = "move"
        state["active"] = "p1"
        act(state, "p1", {"type": "move", "zone": 2})
        _, error = act(state, "p1", {"type": "acquire", "animal": "fox", "target": {"kind": "house", "index": 1}})
        self.assertIsNone(error)
        _, error = act(state, "p1", {"type": "acquire_any", "animal": "penguin",
                                     "target": {"kind": "house", "index": 2}})
        self.assertIsNotNone(error)

    def test_full_enclosure_scores_and_takes_an_attraction(self):
        state = new_game(2, seed=9)
        player = state["players"]["p1"]
        record = place_enclosure(player, [(8, 0), (8, 1), (8, 2), (8, 3)], "fox", 3)
        player["houses"] = [None, "fox", None]
        state["elephant"] = 1
        act(state, "p1", {"type": "move", "zone": 2})
        _, error = act(state, "p1", {"type": "acquire", "animal": "fox",
                                     "target": {"kind": "enclosure", "uid": record["uid"]}, "house": 1})
        self.assertIsNotNone(error)
        _, error = act(state, "p1", {"type": "acquire", "animal": "fox",
                                     "target": {"kind": "enclosure", "uid": record["uid"]}})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "keep_animal")
        self.assertEqual(state["active"], "p1")
        self.assertEqual(record["count"], 0)
        self.assertIsNone(record["animal"])
        _, error = act(state, "p1", {"type": "keep_animal", "house": 0})
        self.assertIsNone(error)
        self.assertEqual(player["houses"][0], "fox")
        self.assertEqual(state["phase"], "place_attraction")
        before = state["market"]["att_8"]
        _, error = act(state, "p1", {"type": "place_attraction", "attraction": "att_8", "row": 6, "col": 6,
                                     "rotation": 0, "flip": False})
        self.assertIsNone(error)
        self.assertEqual(state["market"]["att_8"], before - 1)
        self.assertIsNone(state["market"]["att_1"])
        self.assertEqual(state["phase"], "acquire")
        self.assertEqual(state["turn"]["pending"], ["kangaroo"])
        _, error = act(state, "p1", {"type": "place_attraction", "attraction": "att_8", "row": 6, "col": 6,
                                     "rotation": 0, "flip": False})
        self.assertIsNotNone(error)


class BreedingTest(unittest.TestCase):
    def _fox_breeding_state(self, count=2, seed=5):
        state = new_game(count, seed=seed)
        p1 = state["players"]["p1"]
        first = place_enclosure(p1, [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4)], "fox", 2)
        second = place_enclosure(p1, [(8, 6), (8, 7), (8, 8), (7, 6), (7, 7)], "fox", 2)
        bonus = place_enclosure(p1, [(6, 0), (6, 1), (6, 2), (6, 3), (6, 4)], "flamingo", 2)
        p1["houses"] = ["fox"] + [None] * (p1["houses_total"] - 1)
        spare = None
        if sum(1 for animal in p1["houses"] if animal is None) < 2:
            spare = place_enclosure(p1, [(5, 0), (5, 1), (5, 2), (5, 3)], None, 0)
        state["elephant"] = 11
        _, error = act(state, "p1", {"type": "move", "zone": 15})
        self.assertIsNone(error)
        self.assertEqual(state["turn"]["births"], ["fox"])
        houses = [index for index, animal in enumerate(p1["houses"]) if animal is None]
        _, error = act(state, "p1", {"type": "acquire", "animal": "kangaroo",
                                     "target": {"kind": "house", "index": houses[0]}})
        self.assertIsNone(error)
        second_target = ({"kind": "house", "index": houses[1]} if len(houses) > 1
                         else {"kind": "enclosure", "uid": spare["uid"]})
        _, error = act(state, "p1", {"type": "acquire", "animal": "meerkat", "target": second_target})
        self.assertIsNone(error)
        return state, first, second, bonus

    def test_breeding_with_house_supplement_and_bonus(self):
        state, first, second, bonus = self._fox_breeding_state(2)
        player = state["players"]["p1"]
        self.assertEqual(state["phase"], "breed")
        self.assertEqual(state["active"], "p1")
        self.assertEqual(state["turn"]["breed_species"], "fox")
        _, error = act(state, "p1", {"type": "breed", "picks": [
            {"uid": first["uid"], "house": 0}, {"uid": second["uid"], "house": 0}]})
        self.assertIsNotNone(error)
        _, error = act(state, "p1", {"type": "breed", "picks": [
            {"uid": first["uid"], "house": 0}, {"uid": second["uid"]}]})
        self.assertIsNone(error)
        self.assertEqual((first["count"], second["count"]), (4, 3))
        self.assertIsNone(player["houses"][0])
        self.assertEqual(state["phase"], "bonus_breed")
        self.assertEqual(state["active"], "p1")
        _, error = act(state, "p1", {"type": "bonus_breed", "uid": bonus["uid"]})
        self.assertIsNone(error)
        self.assertEqual(bonus["count"], 3)
        self.assertEqual(state["phase"], "move")
        self.assertEqual(state["active"], "p2")

    def test_bonus_breeding_can_be_skipped_and_is_absent_for_four_players(self):
        state, first, second, bonus = self._fox_breeding_state(2, seed=6)
        act(state, "p1", {"type": "breed", "picks": [{"uid": first["uid"]}]})
        self.assertEqual(state["phase"], "bonus_breed")
        _, error = act(state, "p1", {"type": "bonus_breed", "uid": None})
        self.assertIsNone(error)
        self.assertEqual(bonus["count"], 2)
        self.assertEqual(state["active"], "p2")
        self.assertEqual(state["phase"], "move")

        state, first, second, bonus = self._fox_breeding_state(4, seed=6)
        act(state, "p1", {"type": "breed", "picks": [{"uid": first["uid"]}]})
        # No bonus breeding for four players, and nobody else has foxes to breed.
        self.assertEqual(bonus["count"], 2)
        self.assertEqual(state["phase"], "move")
        self.assertEqual(state["active"], "p2")

    def test_breeding_order_starts_with_the_triggering_player(self):
        state, first, second, bonus = self._fox_breeding_state(2, seed=8)
        p2 = state["players"]["p2"]
        fox = place_enclosure(p2, [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4)], "fox", 2)
        p2["houses"] = [None, None, None]
        act(state, "p1", {"type": "breed", "picks": [{"uid": first["uid"]}]})
        act(state, "p1", {"type": "bonus_breed", "uid": None})
        self.assertEqual(state["phase"], "breed")
        self.assertEqual(state["active"], "p2")
        act(state, "p2", {"type": "breed", "picks": [{"uid": fox["uid"]}]})
        self.assertEqual(fox["count"], 3)
        self.assertEqual(state["phase"], "move")
        self.assertEqual(state["active"], "p2")

    def test_breeding_can_fill_an_enclosure_and_complete_the_zoo(self):
        state = new_game(2, seed=13)
        for player_id, houses in (("p1", ["kangaroo", None, None]), ("p2", [None, None, None])):
            player = state["players"][player_id]
            cols = player["cols"]
            keep = {(8, cols - 1)}
            cells = [(8, cols - 2), (8, cols - 3), (8, cols - 4), (7, cols - 2)]
            fill_except(player, keep | set(cells))
            place_enclosure(player, cells, "fox", 3)
            player["houses"] = list(houses)
            self.assertEqual(player["empty"], 1)
        state["elephant"] = 11
        act(state, "p1", {"type": "move", "zone": 15})
        p1 = state["players"]["p1"]
        p2 = state["players"]["p2"]
        act(state, "p1", {"type": "acquire", "animal": "kangaroo", "target": {"kind": "house", "index": 1}})
        act(state, "p1", {"type": "acquire", "animal": "meerkat", "target": {"kind": "house", "index": 2}})
        self.assertEqual(state["phase"], "breed")
        fox1 = [uid for uid, record in p1["enclosures"].items() if record["kind"] == "enclosure"][0]
        fox2 = [uid for uid, record in p2["enclosures"].items() if record["kind"] == "enclosure"][0]
        act(state, "p1", {"type": "breed", "picks": [{"uid": fox1}]})
        self.assertEqual(state["phase"], "place_attraction")
        _, error = act(state, "p1", {"type": "place_attraction", "attraction": "att_1",
                                     "row": 8, "col": p1["cols"] - 1, "rotation": 0, "flip": False})
        self.assertIsNone(error)
        self.assertEqual(p1["empty"], 0)
        self.assertEqual(state["phase"], "breed")
        self.assertEqual(state["active"], "p2")
        act(state, "p2", {"type": "breed", "picks": [{"uid": fox2}]})
        self.assertEqual(state["phase"], "keep_animal")
        act(state, "p2", {"type": "keep_animal", "house": None})
        self.assertEqual(state["phase"], "place_attraction")
        act(state, "p2", {"type": "place_attraction", "attraction": "att_1",
                          "row": 8, "col": p2["cols"] - 1, "rotation": 0, "flip": False})
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["end_reason"], "breeding")
        self.assertEqual(state["winners"], ["p1"])
        self.assertEqual(state["summary"]["p1"]["rank"], 1)
        self.assertEqual(state["summary"]["p2"]["rank"], 2)
        self.assertEqual(state["summary"]["p1"]["penalty"], 0)


class EndGameTest(unittest.TestCase):
    def test_main_action_completion_wins_immediately(self):
        state = new_game(2, seed=3)
        player = state["players"]["p1"]
        keep = {(8, 0), (8, 1), (8, 2), (8, 3)}
        fill_except(player, keep)
        self.assertEqual(player["empty"], 4)
        state["strip"]["11"] = ["patch_18", "patch_1", "patch_3"]
        _, error = act(state, "p1", {"type": "move", "zone": 11})
        self.assertIsNone(error)
        _, error = act(state, "p1", {"type": "place_enclosure", "row": 8, "col": 0, "rotation": 0, "flip": False})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["end_reason"], "main_action")
        self.assertEqual(state["winners"], ["p1"])
        self.assertEqual(player["empty"], 0)
        self.assertFalse(state["game_over"])

    def test_everyone_must_confirm_before_play_again(self):
        state = new_game(2, seed=3)
        player = state["players"]["p1"]
        fill_except(player, {(8, 0), (8, 1), (8, 2), (8, 3)})
        state["strip"]["11"] = ["patch_18", "patch_1", "patch_3"]
        act(state, "p1", {"type": "move", "zone": 11})
        act(state, "p1", {"type": "place_enclosure", "row": 8, "col": 0, "rotation": 0, "flip": False})
        self.assertEqual(NewYorkZooGame.get_legal_actions(state, "p1"), ["confirm_end"])
        self.assertEqual(NewYorkZooGame.get_legal_actions(state, "p2"), ["confirm_end"])
        _, error = act(state, "p1", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertEqual(NewYorkZooGame.get_legal_actions(state, "p1"), [])
        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])
        act(state, "p2", {"type": "confirm_end"})
        self.assertEqual(state["phase"], "game_over")
        self.assertTrue(state["game_over"])
        view = NewYorkZooGame.get_public_view(state, "p2")
        self.assertEqual(view["ready"], ["p1", "p2"])
        self.assertEqual(view["winners"], ["p1"])


class FastVariantTest(unittest.TestCase):
    def test_simultaneous_setup_without_animals(self):
        state = new_game(2, variant="fast", seed=4)
        self.assertEqual(state["phase"], "setup")
        self.assertTrue(all(len(stack) == 2 for stack in state["strip"].values()))
        for player_id in ("p1", "p2"):
            hand = state["players"][player_id]["setup_hand"]
            self.assertEqual(len(hand), 6)
            tiers = sorted(ENCLOSURES[tile]["tier"] for tile in hand)
            self.assertEqual(tiers, ["dark"] * 3 + ["darkest"] * 3)
            self.assertIn("setup_place", NewYorkZooGame.get_legal_actions(state, player_id))
        self.assertEqual(NewYorkZooGame.get_legal_actions(state, "p1"), ["setup_place", "setup_done"])
        player = state["players"]["p1"]
        tile = player["setup_hand"][0]
        spot = first_placement(player, ENCLOSURES[tile]["mask"])
        _, error = act(state, "p1", {"type": "setup_place", "patch": tile, "row": spot["row"], "col": spot["col"],
                                     "rotation": spot["rotation"], "flip": spot["flip"]})
        self.assertIsNone(error)
        self.assertEqual(len(player["setup_hand"]), 5)
        self.assertIn("setup_reset", NewYorkZooGame.get_legal_actions(state, "p1"))
        _, error = act(state, "p1", {"type": "setup_reset"})
        self.assertIsNone(error)
        self.assertEqual(len(player["setup_hand"]), 6)
        self.assertEqual(player["empty"], len(_construction_cells(player)))
        self.assertEqual(len(player["enclosures"]), 0)
        for player_id in ("p1", "p2"):
            player = state["players"][player_id]
            for tile in list(player["setup_hand"]):
                spot = first_placement(player, ENCLOSURES[tile]["mask"])
                _, error = act(state, player_id, {"type": "setup_place", "patch": tile, "row": spot["row"],
                                                 "col": spot["col"], "rotation": spot["rotation"],
                                                 "flip": spot["flip"]})
                self.assertIsNone(error)
            self.assertTrue(player["setup_done"])
            self.assertTrue(all(record["count"] == 0 for record in player["enclosures"].values()))
        self.assertEqual(state["phase"], "move")
        self.assertEqual(state["active"], "p1")

    def test_setup_done_requires_placing_what_fits(self):
        state = new_game(2, variant="fast", seed=4)
        _, error = act(state, "p1", {"type": "setup_done"})
        self.assertIsNotNone(error)
        self.assertEqual(state["phase"], "setup")

    def test_setup_recap_is_published_when_both_players_finish(self):
        state = new_game(2, variant="fast", seed=4)
        self.assertEqual(state["setup_recap"], {})
        for player_id in ("p1", "p2"):
            player = state["players"][player_id]
            for tile in list(player["setup_hand"]):
                spot = first_placement(player, ENCLOSURES[tile]["mask"])
                _, error = act(state, player_id, {"type": "setup_place", "patch": tile, "row": spot["row"],
                                                 "col": spot["col"], "rotation": spot["rotation"],
                                                 "flip": spot["flip"]})
                self.assertIsNone(error)
        recap = state["setup_recap"]
        self.assertEqual(set(recap), {"p1", "p2"})
        for player_id in ("p1", "p2"):
            player = state["players"][player_id]
            self.assertEqual(recap[player_id]["enclosures"], len(player["setup_placed"]))
            self.assertEqual(recap[player_id]["cells"],
                             sum(player["enclosures"][uid]["size"] for uid in player["setup_placed"]))
            self.assertEqual(recap[player_id]["left"], 0)
        view = NewYorkZooGame.get_public_view(state, "p1")
        self.assertEqual(view["setup_recap"], recap)
        texts = [entry["text"] for entry in view["log"]]
        self.assertEqual(sum("finished the starting layout" in text for text in texts), 2)
        self.assertFalse(any("patch_" in text for text in texts))

    def test_setup_accepts_a_step_advanced_by_the_other_player(self):
        state = new_game(2, variant="fast", seed=4)
        p1, p2 = state["players"]["p1"], state["players"]["p2"]
        tile1 = p1["setup_hand"][0]
        spot1 = first_placement(p1, ENCLOSURES[tile1]["mask"])
        _, error = act(state, "p1", {"type": "setup_place", "patch": tile1, "row": spot1["row"], "col": spot1["col"],
                                     "rotation": spot1["rotation"], "flip": spot1["flip"]})
        self.assertIsNone(error)
        stale_step = state["step"] - 1
        tile2 = p2["setup_hand"][0]
        spot2 = first_placement(p2, ENCLOSURES[tile2]["mask"])
        _, error = NewYorkZooGame.apply_action(state, "p2", {
            "type": "setup_place", "step": stale_step, "patch": tile2, "row": spot2["row"], "col": spot2["col"],
            "rotation": spot2["rotation"], "flip": spot2["flip"]})
        self.assertIsNone(error)
        self.assertEqual(len(p2["setup_hand"]), 5)
        _, error = NewYorkZooGame.apply_action(state, "p2", {
            "type": "setup_place", "step": stale_step, "patch": tile1, "row": spot1["row"], "col": spot1["col"],
            "rotation": spot1["rotation"], "flip": spot1["flip"]})
        self.assertIsNotNone(error)
        self.assertEqual(len(p2["setup_hand"]), 5)


class ViewAndBotTest(unittest.TestCase):
    def test_public_view_shape(self):
        state = new_game(3, seed=5)
        view = NewYorkZooGame.get_public_view(state, "p2")
        for key in ("phase", "step", "you", "active", "order", "legal_actions", "elephant", "strip", "market",
                    "turn", "reach", "options", "players", "static", "log"):
            self.assertIn(key, view)
        self.assertEqual(view["you"], "p2")
        self.assertEqual(view["legal_actions"], [])
        self.assertEqual(view["options"], {})
        self.assertEqual(len(view["players"]), 3)
        self.assertEqual(len(view["reach"]), 3)
        self.assertEqual(len(view["static"]["species"]), 5)
        self.assertEqual(len(view["static"]["zones"]), 25)
        own = NewYorkZooGame.get_public_view(state, "p1")
        self.assertEqual(own["legal_actions"], ["move"])
        self.assertIn("zones", own["options"])
        self.assertTrue(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "move", "step": 1, "zone": 11}))

    def test_invalid_actions_do_not_change_state(self):
        state = new_game(2, seed=5)
        before = copy.deepcopy(state)
        _, error = act(state, "p1", {"type": "move", "zone": 11, "extra": 1})
        self.assertIsNotNone(error)
        _, error = NewYorkZooGame.apply_action(state, "p1", {"type": "move", "zone": 11, "step": 99})
        self.assertIsNotNone(error)
        _, error = act(state, "p2", {"type": "move", "zone": 11})
        self.assertIsNotNone(error)
        _, error = NewYorkZooGame.apply_action(state, "p1", {"type": "nope", "step": 0})
        self.assertIsNotNone(error)
        self.assertEqual(state, before)


    def test_log_texts_stay_readable(self):
        random.seed(7)
        state = new_game(2, seed=3)
        steps = 0
        while not state["game_over"] and steps < 4000:
            for player_id in state["order"]:
                if NewYorkZooGame.get_legal_actions(state, player_id):
                    action = NewYorkZooGame.bot_move(state, player_id)
                    self.assertIsNotNone(action)
                    NewYorkZooGame.apply_action(state, player_id, action)
                    break
            steps += 1
        self.assertTrue(state["game_over"])
        self.assertTrue(state["log"])
        for entry in state["log"]:
            for marker in ("patch_", "att_", "enc-", "att-"):
                self.assertNotIn(marker, entry["text"], entry["text"])

    def test_serialization_roundtrip(self):
        state = new_game(2, seed=5)
        act(state, "p1", {"type": "move", "zone": 12})
        restored = NewYorkZooGame.deserialize(NewYorkZooGame.serialize(state))
        self.assertEqual(restored, state)
        view = NewYorkZooGame.get_public_view(restored, "p1")
        self.assertEqual(view["phase"], "acquire")

    def test_bot_finishes_every_player_count_and_variant(self):
        for count, variant in ((2, "standard"), (3, "standard"), (4, "standard"), (5, "standard"), (2, "fast")):
            with self.subTest(count=count, variant=variant):
                random.seed(100 + count)
                state = new_game(count, variant=variant, seed=count)
                steps = 0
                while not state["game_over"] and steps < 4000:
                    acted = False
                    for player_id in state["order"]:
                        legal = NewYorkZooGame.get_legal_actions(state, player_id)
                        if not legal:
                            continue
                        action = NewYorkZooGame.bot_move(state, player_id)
                        self.assertIsNotNone(action, f"bot has no move in {state['phase']} legal={legal}")
                        self.assertIn(action["type"], legal)
                        _, error = act(state, player_id, action)
                        self.assertIsNone(error, f"{action} rejected in {state['phase']}: {error}")
                        steps += 1
                        acted = True
                        break
                    self.assertTrue(acted, f"nobody can act in phase {state['phase']}")
                self.assertTrue(state["game_over"])
                self.assertTrue(state["winners"])
                for player_id in state["order"]:
                    player = state["players"][player_id]
                    covered = sum(len(record["cells"]) for record in player["enclosures"].values())
                    self.assertEqual(player["empty"], len(_construction_cells(player)) - covered)
                    self.assertGreaterEqual(state["summary"][player_id]["rank"], 1)


SEED = 918273


class NewYorkZooRoomTests(unittest.IsolatedAsyncioTestCase):
    """Room wiring: server-side seed, rejected actions, end confirmation, reopen guard."""

    async def asyncSetUp(self):
        self.original_sio = app.sio
        self.original_data = app.DATA_DIR
        self.original_rooms = dict(app.ROOMS)
        self.original_sessions = dict(app.SESSIONS)
        self.directory = TemporaryDirectory()
        app.sio = DummySio()
        app.DATA_DIR = self.directory.name
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_create("alice", {
            "name": "Alice",
            "game_type": "new_york_zoo",
            "config": {"variant": "standard", "seed": SEED},
        })
        self.room_id = app.SESSIONS["alice"]["room_id"]
        self.room = app.ROOMS[self.room_id]
        await app.on_room_join("bob", {"room_id": self.room_id, "name": "Bob"})
        for socket_id in ("alice", "bob"):
            await app.on_room_ready(socket_id, {"ready": True})
        await app.on_room_start("alice", {"config": {}})
        self.sockets = {app.SESSIONS[socket_id]["player_id"]: socket_id for socket_id in ("alice", "bob")}
        self.assertEqual(self.room.status, "in_game")
        self.assertEqual(len(self.sockets), 2)

    async def asyncTearDown(self):
        await asyncio.sleep(0)
        app.sio = self.original_sio
        app.DATA_DIR = self.original_data
        app.ROOMS.clear()
        app.ROOMS.update(self.original_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.original_sessions)
        self.directory.cleanup()

    def errors(self, socket_id):
        return [
            entry["payload"]["message"]
            for entry in app.sio.emits
            if entry["event"] == "system:error" and entry["to"] == socket_id
        ]

    async def test_seed_is_applied_on_the_server_but_never_broadcast(self):
        self.assertEqual(self.room.game_state["seed"], SEED)
        self.assertEqual(self.room.game_state["variant"], "standard")
        game_blobs = []
        for entry in app.sio.emits:
            payload = entry["payload"]
            if entry["event"] == "room:state":
                self.assertNotIn("seed", payload.get("game_config") or {})
            if entry["event"] == "game:state":
                view = payload.get("view") or {}
                self.assertNotIn("seed", view)
                self.assertNotIn("config", view)
                game_blobs.append(json.dumps(payload))
        self.assertTrue(game_blobs)
        for blob in game_blobs:
            self.assertNotIn(str(SEED), blob)
        views = [entry["payload"]["view"] for entry in app.sio.emits if entry["event"] == "game:state"]
        self.assertEqual({view["you"] for view in views}, set(self.sockets))
        for view in views:
            self.assertEqual(view["game_id"], "new_york_zoo")
            self.assertEqual(len(view["players"]), 2)

    async def test_stale_action_is_rejected_without_touching_the_state(self):
        before = copy.deepcopy(self.room.game_state)
        version = self.room.state_version
        actor = self.room.game_state["active"]
        await app.on_game_action(self.sockets[actor], {
            "action": {"type": "move", "step": self.room.game_state["step"] + 1, "zone": START_ZONE + 1},
        })
        self.assertIn("This decision is no longer available", self.errors(self.sockets[actor]))
        self.assertEqual(self.room.game_state, before)
        self.assertEqual(self.room.state_version, version)

    async def test_game_ends_after_everyone_confirms_and_only_then_reopens(self):
        steps = 0
        while self.room.game_state["phase"] != "final_review" and steps < 4000:
            for player_id in self.room.game_state["order"]:
                if not NewYorkZooGame.get_legal_actions(self.room.game_state, player_id):
                    continue
                action = NewYorkZooGame.bot_move(self.room.game_state, player_id)
                self.assertIsNotNone(action, f"bot has no move in {self.room.game_state['phase']}")
                await app.on_game_action(self.sockets[player_id], {"action": action})
                steps += 1
                break
            else:
                self.fail(f"nobody can act in phase {self.room.game_state['phase']}")
        self.assertEqual(self.room.game_state["phase"], "final_review")
        self.assertFalse(self.room.game_state["game_over"])
        self.assertEqual(self.room.status, "in_game")

        await app.on_room_reopen("alice", {})
        self.assertIn(
            "All players must confirm the final results before reopening.",
            self.errors("alice"),
        )
        self.assertEqual(app.SESSIONS["alice"]["room_id"], self.room_id)

        for player_id in self.room.game_state["order"]:
            await app.on_game_action(self.sockets[player_id], {
                "action": {"type": "confirm_end", "step": self.room.game_state["step"]},
            })
        self.assertTrue(self.room.game_state["game_over"])
        self.assertTrue(self.room.game_state["winners"])
        self.assertEqual(self.room.status, "game_over")
        room_states = [entry["payload"] for entry in app.sio.emits if entry["event"] == "room:state"]
        self.assertEqual(room_states[-1]["status"], "game_over")

        await app.on_room_reopen("alice", {})
        new_room_id = app.SESSIONS["alice"]["room_id"]
        self.assertNotEqual(new_room_id, self.room_id)
        new_room = app.ROOMS[new_room_id]
        self.assertEqual(new_room.status, "in_game")
        self.assertEqual(new_room.game_state["variant"], "standard")
        self.assertFalse(new_room.game_state["game_over"])


if __name__ == "__main__":
    unittest.main()
