import copy
import json
import unittest
from collections import Counter

from jsonschema import Draft7Validator
from game.registry import get_game
from game.faraway import FarawayGame as Game, ACTION_SCHEMA
from game.faraway import REGIONS, SANCTUARIES, card_score, score_journey


def players(count=3):
    return [{"player_id": f"player-{index}", "name": ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye"][index], "seat": index} for index in range(count)]


def move(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(error)
    return events


class FarawayGameTests(unittest.TestCase):
    def test_registered_and_seeded_setup(self):
        self.assertIs(get_game(Game.game_id).module, Game)
        for count in range(Game.min_players, Game.max_players + 1):
            state = Game.init_game({"seed": 17}, players(count))
            self.assertEqual(state, Game.init_game({"seed": 17}, players(count)))
            self.assertEqual(len(state["players"]), count)
        for config in ({"seed": True}, {"unknown": 1}, {"seed": "x"}):
            with self.assertRaises(ValueError):
                Game.init_game(config, players())
        with self.assertRaises(ValueError):
            Game.init_game({}, players(2)[:1] * 2)

    def test_rejections_are_atomic_and_stale(self):
        state = Game.init_game({"seed": 7}, players())
        actor = next(player_id for player_id in state["players"] if Game.bot_move(state, player_id))
        valid = Game.bot_move(state, actor)
        for action in ({}, {"type": "no", "step": 0}, dict(valid, step=-1), dict(valid, unexpected=True), dict(valid, step=True)):
            before = copy.deepcopy(state)
            self.assertIsNotNone(Game.apply_action(state, actor, action)[1])
            self.assertEqual(before, state)
        self.assertIsNotNone(Game.apply_action(state, "outsider", valid)[1])
        self.assertIsNone(Game.apply_action(state, actor, valid)[1])
        before = copy.deepcopy(state)
        self.assertIsNotNone(Game.apply_action(state, actor, valid)[1])
        self.assertEqual(before, state)

    def test_save_round_trip_and_detached_views(self):
        state = Game.init_game({"seed": 9}, players())
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(json.dumps(restored, sort_keys=True), json.dumps(state, sort_keys=True))
        before = copy.deepcopy(state)
        public = Game.get_public_view(state, "player-0")
        public["players"][0]["name"] = "changed"
        self.assertEqual(before, state)
        actor = next(player_id for player_id in state["players"] if Game.bot_move(state, player_id))
        action = Game.bot_move(state, actor)
        self.assertIsNone(Game.apply_action(state, actor, action)[1])
        self.assertIsNone(Game.apply_action(restored, actor, action)[1])
        self.assertEqual(json.dumps(restored, sort_keys=True), json.dumps(state, sort_keys=True))

    def test_bots_complete_all_counts_and_review_gates(self):
        for count in range(Game.min_players, Game.max_players + 1):
            for seed in (3, 19):
                with self.subTest(count=count, seed=seed):
                    state = Game.init_game({"seed": seed}, players(count))
                    reviews = 0
                    for unused in range(5000):
                        if state["game_over"]:
                            break
                        progressed = False
                        for player_id in state["players"]:
                            action = Game.bot_move(state, player_id)
                            if action:
                                self.assertTrue(Draft7Validator(ACTION_SCHEMA).is_valid(action), action)
                                if state["stage"] in ("round_over", "final_review"):
                                    reviews += 1
                                    self.assertFalse(state["game_over"])
                                self.assertIsNone(Game.apply_action(state, player_id, action)[1], action)
                                progressed = True
                                break
                        self.assertTrue(progressed, state["stage"])
                    self.assertTrue(state["game_over"])
                    self.assertTrue(state["winners"])
                    self.assertGreater(reviews, 0)
                    self.assertEqual(set(state["ready"]), set(state["players"]))

    def test_catalog_and_card_scoring(self):
        self.assertEqual(set(REGIONS), set(range(1, 69)))
        self.assertEqual(set(SANCTUARIES), set(range(1, 46)))
        card = {"biome": "red", "quest": {"stone": 2}, "fame": {"per": "blue", "score": 3}}
        visible = [{"biome": "blue", "wonders": {"stone": 2}}, {"biome": "blue"}]
        self.assertEqual(card_score(card, visible)["points"], 6)
        self.assertFalse(card_score(card, visible[1:])["met"])
        self.assertEqual(card_score({"biome": "red", "fame": {"per": "colorSet", "score": 7}}, [{"biome": biome} for biome in ("red", "blue", "yellow", "green")])["points"], 7)

    def test_simultaneous_secrecy_and_draft_priority(self):
        state = Game.init_game({"seed": 9}, players())
        card = state["players"]["player-0"]["hand"][0]
        move(state, "player-0", "explore", card=card)
        public = Game.get_public_view(state, "player-1")
        self.assertEqual(public["players"][0]["journey"], [])
        self.assertEqual(public["players"][0]["hand_count"], 3)
        self.assertEqual(public["players"][0]["hand"], [])
        for player_id in ("player-1", "player-2"):
            move(state, player_id, "explore", card=state["players"][player_id]["hand"][0])
        expected = min(state["players"], key=lambda player_id: state["players"][player_id]["journey"][-1])
        self.assertEqual(Game.get_public_view(state, "player-0")["active_player"], expected)
        self.assertEqual(state["stage"], "recruit")
        for player_id in state["draft_order"]:
            move(state, player_id, "recruit", card=state["market"][0])
        self.assertEqual(state["stage"], "round_over")
        move(state, "player-0", "next_round")
        self.assertEqual(state["round"], 1)

    def test_scoring_is_right_to_left_and_sanctuaries_always_visible(self):
        card_id = next(number for number, card in REGIONS.items() if isinstance(card.get("fame"), int) and card.get("quest"))
        target = REGIONS[card_id]
        resource, amount = next(iter(target["quest"].items()))
        providers = [number for number, card in REGIONS.items() if card.get("wonders", {}).get(resource) and number != card_id][:amount + 1]
        left = score_journey({"journey": [card_id] + providers, "sanctuaries": []})
        right = score_journey({"journey": providers + [card_id], "sanctuaries": []})
        self.assertGreaterEqual(next(row["points"] for row in left["regions"] if row["card"]["number"] == card_id), next(row["points"] for row in right["regions"] if row["card"]["number"] == card_id))
        shrine = next(tile for tile, card in SANCTUARIES.items() if card.get("wonders", {}).get(resource))
        result = score_journey({"journey": [card_id], "sanctuaries": [shrine]})
        self.assertGreaterEqual(result["regions"][0]["available"].get(resource, 0), SANCTUARIES[shrine]["wonders"][resource])

