import copy
import json
import unittest
from collections import Counter

from jsonschema import Draft7Validator
from game.registry import get_game
from game.kingdomino import KingdominoGame as Game, ACTION_SCHEMA
from game.kingdomino import DOMINOES, can_place, legal_placements, score_board


def players(count=3):
    return [{"player_id": f"player-{index}", "name": ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye"][index], "seat": index} for index in range(count)]


def move(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(error)
    return events


class KingdominoGameTests(unittest.TestCase):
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

    def test_catalog_and_setup_tile_counts(self):
        self.assertEqual(set(DOMINOES), set(range(1, 49)))
        self.assertTrue(all(len(tile["cells"]) == 2 for tile in DOMINOES.values()))
        for count, expected in ((2, 24), (3, 36), (4, 48)):
            state = Game.init_game({}, players(count))
            self.assertEqual(len(state["market"]) + len(state["deck"]), expected)
            self.assertEqual(len(state["tokens"]), 4 if count == 2 else count)

    def test_placement_connections_bounds_and_overlap(self):
        board = {"0,0": {"terrain": "castle", "crowns": 0}}
        self.assertTrue(can_place(board, 1, 1, 0, 0))
        self.assertFalse(can_place(board, 1, 0, 0, 0))
        self.assertFalse(can_place(board, 1, 3, 3, 0))
        board["-4,0"] = {"terrain": "field", "crowns": 0}
        self.assertFalse(can_place(board, 1, 1, 0, 0))
        self.assertTrue(legal_placements({"0,0": {"terrain": "castle", "crowns": 0}}, 48))

    def test_connected_terrain_scoring_and_castle_separates(self):
        board = {"0,0": {"terrain": "castle", "crowns": 0}, "1,0": {"terrain": "forest", "crowns": 1}, "2,0": {"terrain": "forest", "crowns": 2}, "-1,0": {"terrain": "forest", "crowns": 1}, "0,1": {"terrain": "field", "crowns": 0}}
        result = score_board(board)
        self.assertEqual(result["total"], 7)
        self.assertEqual(result["largest"], 2)
        self.assertEqual(result["crowns"], 4)

    def test_claim_order_place_and_no_voluntary_discard(self):
        state = Game.init_game({"seed": 3}, players())
        for unused in range(3):
            actor = Game.active_player(state)
            move(state, actor, "claim", domino=state["market"][0 if unused == 0 else unused]["domino"])
        self.assertEqual(state["stage"], "place")
        actor = Game.active_player(state)
        self.assertEqual(actor, state["current"][0]["owner"])
        before = copy.deepcopy(state)
        self.assertIsNotNone(Game.apply_action(state, actor, {"type": "discard", "step": state["step"]})[1])
        self.assertEqual(before, state)
        placement = legal_placements(state["players"][actor]["board"], state["current"][0]["domino"])[0]
        move(state, actor, "place", **placement)
        self.assertEqual(state["stage"], "claim")
        self.assertEqual(len(state["players"][actor]["board"]), 3)

