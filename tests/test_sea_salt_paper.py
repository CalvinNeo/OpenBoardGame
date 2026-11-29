import copy
import json
import unittest
from collections import Counter

from jsonschema import Draft7Validator
from game.registry import get_game
from game.sea_salt_paper import SeaSaltPaperGame as Game, ACTION_SCHEMA
from game.sea_salt_paper import CARDS, score_cards, _settle


def players(count=3):
    return [{"player_id": f"player-{index}", "name": ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye"][index], "seat": index} for index in range(count)]


def move(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(error)
    return events


class SeaSaltPaperGameTests(unittest.TestCase):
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

    def test_catalog_and_scoring(self):
        self.assertEqual(len(CARDS), 58)
        self.assertEqual(Counter(card["kind"] for card in CARDS.values())["mermaid"], 4)
        for kind, values in {"shell": [0, 2, 4, 6, 8, 10], "octopus": [0, 3, 6, 9, 12], "penguin": [1, 3, 5], "sailor": [0, 5]}.items():
            cards = [card_id for card_id, card in CARDS.items() if card["kind"] == kind]
            for count, expected in enumerate(values, 1):
                self.assertEqual(score_cards(cards[:count], [])["collections"][kind], expected)
        fish = [card_id for card_id, card in CARDS.items() if card["kind"] == "fish"][:2]
        self.assertEqual(score_cards(fish, [])["total"], 1)
        self.assertEqual(score_cards([], [fish])["total"], 1)
        self.assertTrue(score_cards([1, 2, 3, 4], [])["four_mermaids"])

    def test_draw_discard_privacy_and_pair_effect(self):
        state = Game.init_game({"seed": 13}, players())
        move(state, "player-0", "draw")
        offered = state["offered"][:]
        self.assertEqual(Game.get_public_view(state, "player-1")["offered"], [])
        move(state, "player-0", "keep", card=offered[0], pile=0)
        self.assertIn(offered[0], state["players"]["player-0"]["hand"])
        self.assertEqual(state["piles"][0][-1], offered[1])
        self.assertEqual(Game.get_public_view(state, "player-1")["players"][0]["hand"], [])
        fish = [card_id for card_id, card in CARDS.items() if card["kind"] == "fish"][:2]
        state["players"]["player-0"]["hand"] = fish[:]
        count = len(state["deck"])
        move(state, "player-0", "duo", cards=fish)
        self.assertEqual(len(state["deck"]), count - 1)
        self.assertEqual(len(state["players"]["player-0"]["played"]), 1)

    def test_calling_and_round_pause(self):
        state = Game.init_game({"seed": 1}, players())
        state["stage"] = "play"
        state["players"]["player-0"]["hand"] = [card_id for card_id, card in CARDS.items() if card["kind"] == "shell"]
        self.assertIn("last_chance", Game.get_legal_actions(state, "player-0"))
        move(state, "player-0", "last_chance")
        self.assertEqual(state["active_player"], "player-1")
        self.assertEqual(len(Game.get_public_view(state, "player-1")["players"][0]["hand"]), 6)
        for player_id in ("player-1", "player-2"):
            state["stage"] = "play"
            move(state, player_id, "end_turn")
        self.assertEqual(state["stage"], "round_over")
        self.assertTrue(state["summary"]["success"])
        move(state, "player-0", "next_round")
        self.assertEqual(state["stage"], "round_over")
        for player_id in ("player-1", "player-2"):
            move(state, player_id, "next_round")
        self.assertEqual(state["round"], 2)

    def test_empty_deck_cancels_points(self):
        state = Game.init_game({}, players())
        state.update(stage="play", deck=[])
        move(state, "player-0", "end_turn")
        self.assertTrue(all(row["awarded"] == 0 for row in state["summary"]["rows"]))

