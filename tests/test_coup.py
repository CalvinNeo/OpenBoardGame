import copy
import json
import unittest
from collections import Counter

from jsonschema import Draft7Validator
from game.registry import get_game
from game.coup import CoupGame as Game, ACTION_SCHEMA
from game.coup import CARDS


def players(count=3):
    return [{"player_id": f"player-{index}", "name": ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye"][index], "seat": index} for index in range(count)]


def move(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(error)
    return events


class CoupGameTests(unittest.TestCase):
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

    def test_privacy_and_two_player_initial_coins(self):
        state = Game.init_game({"seed": 17}, players(2))
        self.assertEqual([player["coins"] for player in state["players"].values()], [1, 2])
        public = Game.get_public_view(state, "player-0")
        self.assertEqual(public["players"][1]["hand"], [])
        self.assertEqual(len(public["players"][0]["hand"]), 2)
        self.assertEqual(Counter(CARDS.values()), {role: 3 for role in set(CARDS.values())})

    def test_forced_coup_and_unblockable_loss(self):
        state = Game.init_game({}, players())
        state["players"]["player-0"]["coins"] = 10
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["coup"])
        move(state, "player-0", "coup", target="player-1")
        self.assertEqual(state["stage"], "lose")
        move(state, "player-1", "lose", card=state["players"]["player-1"]["hand"][0])
        self.assertEqual(state["players"]["player-0"]["coins"], 3)
        self.assertEqual(state["active_player"], "player-1")

    def fixture(self, actor_roles):
        state = Game.init_game({"seed": 1}, players())
        available = list(CARDS)
        actor = []
        for role in actor_roles:
            card = next(card for card in available if CARDS[card] == role)
            actor.append(card)
            available.remove(card)
        state["players"]["player-0"]["hand"] = actor
        for player_id in ("player-1", "player-2"):
            state["players"][player_id]["hand"] = [available.pop(), available.pop()]
        state["deck"] = available
        return state

    def test_false_tax_and_truthful_tax_challenges(self):
        for truthful in (False, True):
            state = self.fixture(["duke" if truthful else "captain", "assassin"])
            move(state, "player-0", "tax")
            move(state, "player-1", "challenge")
            loser = "player-1" if truthful else "player-0"
            self.assertEqual(state["loss_player"], loser)
            move(state, loser, "lose", card=state["players"][loser]["hand"][0])
            self.assertEqual(state["players"]["player-0"]["coins"], 5 if truthful else 2)
            self.assertEqual(len(state["players"][loser]["hand"]), 1)

    def test_assassination_failed_challenge_can_cost_two(self):
        state = self.fixture(["assassin", "duke"])
        state["players"]["player-0"]["coins"] = 3
        move(state, "player-0", "assassinate", target="player-1")
        move(state, "player-1", "challenge")
        move(state, "player-1", "lose", card=state["players"]["player-1"]["hand"][0])
        self.assertEqual(state["stage"], "block_window")
        move(state, "player-1", "accept")
        move(state, "player-1", "lose", card=state["players"]["player-1"]["hand"][0])
        self.assertFalse(state["players"]["player-1"]["hand"])
        self.assertEqual(state["players"]["player-0"]["coins"], 0)

    def test_exchange_private_choices_and_block_window(self):
        state = self.fixture(["ambassador", "duke"])
        move(state, "player-0", "exchange")
        for player_id in ("player-1", "player-2"):
            move(state, player_id, "accept")
        self.assertEqual(len(state["exchange"]), 4)
        self.assertEqual(Game.get_public_view(state, "player-1")["exchange"], [])
        keep = state["exchange"][-2:]
        move(state, "player-0", "keep", cards=keep)
        self.assertEqual(state["players"]["player-0"]["hand"], keep)
        move(state, "player-1", "aid")
        move(state, "player-2", "block", role="duke")
        self.assertEqual(state["stage"], "challenge_block")

