"""Rules tests for Evergreen (苍翠之星). Run: python -m unittest tests.test_evergreen"""
import copy
import random
import unittest

from game import evergreen as ev


def _players(count):
    return [{"player_id": f"p{index + 1}", "name": f"P{index + 1}", "seat": index, "is_bot": False}
            for index in range(count)]


def _play(state, player_id, action, rng=None):
    payload = dict(action)
    payload.setdefault("step", state["step"])
    events, error = ev.EvergreenGame.apply_action(state, player_id, payload, rng=rng)
    return error


class EvergreenSetupTests(unittest.TestCase):
    def test_setup_builds_deck_market_and_fertility(self):
        state = ev.EvergreenGame.init_game({"seed": 7, "sun": "N"}, _players(3))
        self.assertEqual(state["phase"], "draft")
        self.assertEqual(len(state["market"]), 4)
        self.assertEqual(len(state["market"]) + len(state["deck"]) + len(state["discard"])
                         + sum(len(stack) for stack in state["fertility"].values())
                         + sum(len(p["season_cards"]) for p in state["players"].values()), 42)
        icons = sum(card["icons"].get("count", 0) for stack in state["fertility"].values() for card in stack)
        self.assertGreaterEqual(icons, 5)
        self.assertEqual(state["sun"], 0)
        order = ev._turn_order(state, state["first_player"])
        self.assertEqual([state["players"][pid]["score"] for pid in order], [0, 1, 2])

    def test_board_geometry_counts_are_stable(self):
        self.assertEqual(len(ev.PLACEABLE), 61)
        self.assertEqual(sum(1 for biome in ev.CELL_BIOME.values() if biome is None), 4)
        counts = {biome: sum(1 for value in ev.CELL_BIOME.values() if value == biome) for biome in ev.BIOMES}
        self.assertEqual(counts, {"swamp": 10, "grassland": 10, "flowers": 11, "wheat": 10, "rock": 9, "snow": 11})

    def test_rejects_invalid_player_count(self):
        with self.assertRaises(ValueError):
            ev.EvergreenGame.init_game({}, _players(5))


class EvergreenDraftTests(unittest.TestCase):
    def _start(self, players=3, seed=11):
        state = ev.EvergreenGame.init_game({"seed": seed}, _players(players))
        return state

    def test_draft_is_turn_based_and_places_first_player_token(self):
        state = self._start()
        order = ev._draft_order(state)
        self.assertEqual(ev.EvergreenGame.active_player(state), order[0])
        first_card = state["market"][0]
        self.assertIsNotNone(_play(state, order[1], {"type": "draft", "card": first_card["uid"]}))
        self.assertIsNone(_play(state, order[0], {"type": "draft", "card": first_card["uid"]}))
        remaining = [card for card in state["market"] if not card["taken_by"]]
        self.assertTrue(remaining[0]["token"])
        self.assertEqual(state["next_first"], state["first_player"])
        taken = next(card for card in state["market"] if card["token"])
        self.assertIsNone(_play(state, order[1], {"type": "draft", "card": taken["uid"]}))
        self.assertEqual(state["next_first"], order[1])
        self.assertIsNone(_play(state, order[2], {"type": "draft", "card": remaining[-1]["uid"]}))
        self.assertEqual(state["phase"], "action")
        self.assertEqual(len([card for card in state["market"] if not card["taken_by"]]), 0)

    def test_token_returns_when_nobody_takes_it(self):
        state = self._start(players=3, seed=3)
        order = ev._draft_order(state)
        _play(state, order[0], {"type": "draft", "card": state["market"][-1]["uid"]})
        self.assertEqual(state["next_first"], state["first_player"])
        _play(state, order[1], {"type": "draft", "card": state["market"][-2]["uid"]})
        _play(state, order[2], {"type": "draft", "card": state["market"][-3]["uid"]})
        self.assertEqual(state["next_first"], state["first_player"])

    def test_leftover_fertility_aridity_and_discard(self):
        state = self._start(players=2, seed=5)
        state["market"] = [
            {"uid": "a", "biome": "snow", "power": "sprout", "icons": {"type": "fertility", "count": 2}, "taken_by": None, "token": False},
            {"uid": "b", "biome": "rock", "power": "small", "icons": {"type": "none"}, "taken_by": None, "token": False},
            {"uid": "c", "biome": "snow", "power": "bud", "icons": {"type": "aridity"}, "taken_by": None, "token": False},
        ]
        state["fertility"]["snow"] = [{"uid": "old", "biome": "snow", "power": "lake", "icons": {"type": "fertility", "count": 3}, "active": True}]
        order = ev._draft_order(state)
        _play(state, order[0], {"type": "draft", "card": "a"})
        _play(state, order[1], {"type": "draft", "card": "b"})
        stack = state["fertility"]["snow"]
        self.assertEqual(len(stack), 2)
        self.assertFalse(stack[0]["active"])
        self.assertEqual(stack[1]["uid"], "c")
        self.assertEqual(ev._fertility_value(state, "snow"), 0)
        self.assertFalse(stack[1]["active"])
        self.assertNotIn("c", [card["uid"] for card in state["discard"]])
        self.assertEqual(state["leftover"][0]["flipped"], "old")

    def test_leftover_without_icon_goes_to_discard_and_aridity_without_stack(self):
        state = self._start(players=2, seed=5)
        state["market"] = [
            {"uid": "a", "biome": "rock", "power": "small", "icons": {"type": "none"}, "taken_by": None, "token": False},
            {"uid": "b", "biome": "rock", "power": "small", "icons": {"type": "none"}, "taken_by": None, "token": False},
            {"uid": "c", "biome": "rock", "power": "bud", "icons": {"type": "aridity"}, "taken_by": None, "token": False},
            {"uid": "d", "biome": "wheat", "power": "bush", "icons": {"type": "none"}, "taken_by": None, "token": False},
        ]
        state["fertility"]["rock"] = []
        order = ev._draft_order(state)
        _play(state, order[0], {"type": "draft", "card": "a"})
        _play(state, order[1], {"type": "draft", "card": "b"})
        self.assertEqual([card["uid"] for card in state["fertility"]["rock"]], ["c"])
        self.assertIn("d", [card["uid"] for card in state["discard"]])
        self.assertEqual(ev._fertility_value(state, "rock"), 0)

    def test_empty_deck_reshuffles_discard_only(self):
        state = self._start(players=2, seed=9)
        state["discard"] = state["deck"][:3]
        state["deck"] = []
        drawn = ev._draw(state, random.Random(1), 3)
        self.assertEqual(len(drawn), 3)
        self.assertEqual(len(state["deck"]), 0)


class EvergreenActionTests(unittest.TestCase):
    def _action_state(self, biome="flowers", power="sprout", wild=False):
        state = ev.EvergreenGame.init_game({"seed": 2}, _players(2))
        for index, pid in enumerate(state["order"]):
            state["players"][pid]["card"] = {"uid": f"c{index}", "biome": "wild" if wild else biome,
                                            "power": power, "icons": {"type": "none"}}
            state["players"][pid]["season_cards"] = [copy.deepcopy(state["players"][pid]["card"])]
        state["phase"] = "action"
        return state

    def test_action_respects_biome_and_counts(self):
        state = self._action_state()
        pid = state["order"][0]
        outside = next(cell for cell in ev._sorted_cells(ev.PLACEABLE) if ev.CELL_BIOME[cell] != "flowers")
        self.assertIsNotNone(_play(state, pid, {"type": "act", "action": "A", "sprouts": [list(outside)]}))
        rift = next(cell for cell, biome in ev.CELL_BIOME.items() if biome is None)
        self.assertIsNotNone(_play(state, pid, {"type": "act", "action": "A", "sprouts": [list(rift)]}))
        flowers = ev._sorted_cells(cell for cell in ev.PLACEABLE if ev.CELL_BIOME[cell] == "flowers")
        self.assertIsNotNone(_play(state, pid, {"type": "act", "action": "A", "sprouts": [list(c) for c in flowers[:4]]}))
        self.assertIsNone(_play(state, pid, {"type": "act", "action": "A", "sprouts": [list(c) for c in flowers[:3]]}))
        self.assertTrue(state["players"][pid]["action_done"])

    def test_growth_needs_different_spaces_and_correct_pieces(self):
        state = self._action_state()
        pid = state["order"][0]
        flowers = ev._sorted_cells(cell for cell in ev.PLACEABLE if ev.CELL_BIOME[cell] == "flowers")
        board = state["players"][pid]["board"]
        board[ev._key(flowers[0])] = "sprout"
        board[ev._key(flowers[1])] = "small"
        board[ev._key(flowers[2])] = "bush"
        self.assertIsNotNone(_play(state, pid, {"type": "act", "action": "B", "grows": [list(flowers[0]), list(flowers[0])]}))
        self.assertIsNotNone(_play(state, pid, {"type": "act", "action": "B", "grows": [list(flowers[2])]}))
        self.assertIsNone(_play(state, pid, {"type": "act", "action": "B", "grows": [list(flowers[0]), list(flowers[1])]}))
        board = state["players"][pid]["board"]
        self.assertEqual(board[ev._key(flowers[0])], "small")
        self.assertEqual(board[ev._key(flowers[1])], "big")
        self.assertEqual(board[ev._key(flowers[2])], "bush")

    def test_action_c_and_d_and_wild(self):
        state = self._action_state()
        pid = state["order"][0]
        flowers = ev._sorted_cells(cell for cell in ev.PLACEABLE if ev.CELL_BIOME[cell] == "flowers")
        cell = flowers[0]
        self.assertIsNotNone(_play(state, pid, {"type": "act", "action": "C", "sprouts": [list(cell)], "grows": [list(cell)]}))
        outside = next(c for c in ev._sorted_cells(ev.PLACEABLE) if ev.CELL_BIOME[c] != "flowers" and c != cell)
        self.assertIsNone(_play(state, pid, {"type": "act", "action": "D", "sprouts": [list(outside)]}))
        self.assertIsNotNone(_play(state, pid, {"type": "act", "action": "D", "sprouts": [list(outside), list(cell)]}))
        state = self._action_state(wild=True)
        pid = state["order"][0]
        cells = ev._sorted_cells(ev.PLACEABLE)[:3]
        self.assertIsNone(_play(state, pid, {"type": "act", "action": "A", "sprouts": [list(c) for c in cells]}))

    def test_power_upgrades_track_and_uses_value(self):
        state = self._action_state(power="sprout")
        pid = state["order"][0]
        cells = ev._sorted_cells(ev.PLACEABLE)[:4]
        self.assertIsNotNone(_play(state, pid, {"type": "power", "cells": [list(c) for c in cells[:3]]}))
        self.assertIsNone(_play(state, pid, {"type": "power", "cells": [list(c) for c in cells[:2]]}))
        self.assertEqual(state["players"][pid]["powers"]["sprout"], 1)
        self.assertEqual(state["players"][pid]["power_state"], "used")

    def test_power_may_reuse_action_space_but_not_interleave(self):
        state = self._action_state(power="small")
        pid = state["order"][0]
        flowers = ev._sorted_cells(cell for cell in ev.PLACEABLE if ev.CELL_BIOME[cell] == "flowers")
        self.assertIsNone(_play(state, pid, {"type": "act", "action": "A", "sprouts": [list(flowers[0])]}))
        self.assertIsNone(_play(state, pid, {"type": "power", "cells": [list(flowers[0])]}))
        self.assertEqual(state["players"][pid]["board"][ev._key(flowers[0])], "small")
        self.assertTrue(state["players"][pid]["done"])
        self.assertIsNotNone(_play(state, pid, {"type": "power", "cells": []}))

    def test_lake_grows_adjacent_spaces_only(self):
        state = self._action_state(power="lake")
        pid = state["order"][0]
        board = state["players"][pid]["board"]
        lake = (4, 4)
        board[ev._key((4, 3))] = "sprout"
        board[ev._key((3, 4))] = "small"
        board[ev._key((0, 2))] = "sprout"
        self.assertIsNotNone(_play(state, pid, {"type": "power", "lakes": [{"cell": [4, 4], "grows": [[4, 3], [0, 2]]}]}))
        self.assertIsNone(_play(state, pid, {"type": "power", "lakes": [{"cell": list(lake), "grows": [[4, 3], [3, 4]]}]}))
        board = state["players"][pid]["board"]
        self.assertEqual(board[ev._key((4, 3))], "small")
        self.assertEqual(board[ev._key((3, 4))], "big")
        self.assertEqual(board[ev._key(lake)], "lake")

    def test_bud_scores_track_value_once(self):
        state = self._action_state(power="bud")
        pid = state["order"][0]
        before = state["players"][pid]["score"]
        self.assertIsNotNone(_play(state, pid, {"type": "power", "cells": [[0, 2]]}))
        self.assertIsNone(_play(state, pid, {"type": "power"}))
        self.assertEqual(state["players"][pid]["score"], before + 1)
        self.assertIsNotNone(_play(state, pid, {"type": "power"}))
        self.assertIsNotNone(_play(state, pid, {"type": "skip_power"}))
        flowers = ev._sorted_cells(cell for cell in ev.PLACEABLE if ev.CELL_BIOME[cell] == "flowers")
        self.assertIsNone(_play(state, pid, {"type": "act", "action": "A", "sprouts": [list(flowers[0])]}))
        self.assertTrue(state["players"][pid]["done"])
        self.assertEqual(state["players"][pid]["powers"]["bud"], 1)

    def test_skip_power_after_action_completes_turn(self):
        state = self._action_state(power="small")
        pid = state["order"][0]
        flowers = ev._sorted_cells(cell for cell in ev.PLACEABLE if ev.CELL_BIOME[cell] == "flowers")
        self.assertIsNone(_play(state, pid, {"type": "act", "action": "A", "sprouts": [list(flowers[0])]}))
        self.assertIsNone(_play(state, pid, {"type": "skip_power"}))
        self.assertTrue(state["players"][pid]["done"])
        self.assertEqual(state["players"][pid]["powers"]["small"], 0)

    def test_power_without_targets_must_be_skipped(self):
        state = self._action_state(power="big")
        pid = state["order"][0]
        flowers = ev._sorted_cells(cell for cell in ev.PLACEABLE if ev.CELL_BIOME[cell] == "flowers")
        # No Small Tree on the planet, so Big Tree Growth has no legal target.
        self.assertIsNotNone(_play(state, pid, {"type": "power", "cells": []}))
        self.assertEqual(state["players"][pid]["powers"]["big"], 0)
        self.assertEqual(state["players"][pid]["power_state"], "pending")
        self.assertIsNone(_play(state, pid, {"type": "act", "action": "A", "sprouts": [list(flowers[0])]}))
        self.assertIsNotNone(_play(state, pid, {"type": "power", "cells": []}))
        self.assertIsNone(_play(state, pid, {"type": "skip_power"}))
        self.assertTrue(state["players"][pid]["done"])
        self.assertEqual(state["players"][pid]["powers"]["big"], 0)
        # A full planet leaves the Lake power no empty space either.
        state = self._action_state(power="lake")
        pid = state["order"][0]
        state["players"][pid]["board"] = {ev._key(cell): "sprout" for cell in ev.PLACEABLE}
        self.assertIsNotNone(_play(state, pid, {"type": "power", "lakes": []}))
        self.assertEqual(state["players"][pid]["power_state"], "pending")


class EvergreenScoringTests(unittest.TestCase):
    def test_rulebook_light_examples(self):
        def column(cells, start_row=0, col=2):
            board = {}
            for offset, piece in enumerate(cells):
                if piece:
                    board[ev._key((start_row + offset, col))] = piece
            return board

        a = column(["small", "big", "small", "small", "big"])
        self.assertEqual([item["points"] for item in ev._light_details(a, 0)], [1, 2, 0, 0, 2])
        b = column(["small", "small", "bush", "small"])
        self.assertEqual([item["points"] for item in ev._light_details(b, 0)], [1, 0, 1])
        c = column(["big", "big", "small", "small"])
        self.assertEqual([item["points"] for item in ev._light_details(c, 0)], [2, 0, 0, 0])
        e = column(["lake", "small", "sprout", "small", "small", "small"])
        self.assertEqual([item["points"] for item in ev._light_details(e, 0)], [1, 1, 0, 0])
        d = {}
        for offset, piece in enumerate(["small", None, "small", "big", "small"]):
            if piece:
                d[ev._key((3, 1 + offset))] = piece
        self.assertEqual([item["points"] for item in ev._light_details(d, 3)], [1, 1, 2, 0])

    def test_shadow_direction_rotates_with_sun(self):
        board = {ev._key((4, 4)): "big", ev._key((4, 6)): "small", ev._key((6, 4)): "small", ev._key((2, 4)): "small"}
        self.assertEqual(sum(item["points"] for item in ev._light_details(board, 0)), 4)
        self.assertEqual(sum(item["points"] for item in ev._light_details(board, 1)), 5)
        self.assertEqual(sum(item["points"] for item in ev._light_details(board, 2)), 4)
        self.assertEqual(sum(item["points"] for item in ev._light_details(board, 3)), 4)

    def test_biggest_forest_counts_trees_and_bushes(self):
        board = {
            ev._key((4, 4)): "small", ev._key((4, 5)): "bush", ev._key((5, 5)): "big",
            ev._key((0, 2)): "small", ev._key((5, 0)): "sprout", ev._key((4, 3)): "lake",
        }
        forest = ev._biggest_forest(board)
        self.assertEqual(forest, [ev._key((4, 4)), ev._key((4, 5)), ev._key((5, 5))])

    def test_final_score_multiplies_fertility_by_big_trees(self):
        state = ev.EvergreenGame.init_game({"seed": 4}, _players(2))
        state["fertility"]["flowers"] = [
            {"uid": "f1", "biome": "flowers", "power": "sprout", "icons": {"type": "fertility", "count": 3}, "active": True},
            {"uid": "f2", "biome": "flowers", "power": "lake", "icons": {"type": "fertility", "count": 2}, "active": True},
        ]
        pid = state["order"][0]
        state["players"][pid]["board"] = {ev._key((2, 4)): "big", ev._key((2, 6)): "big", ev._key((3, 4)): "small"}
        report = ev._score_final(state) if False else None
        self.assertEqual(ev._fertility_value(state, "flowers"), 5)
        report = ev._score_final(state)
        flowers = next(item for item in report[pid]["biomes"] if item["biome"] == "flowers")
        self.assertEqual((flowers["fertility"], flowers["big_trees"], flowers["points"]), (5, 2, 10))


class EvergreenFlowTests(unittest.TestCase):
    def test_round_end_pauses_and_all_must_confirm(self):
        state = ev.EvergreenGame.init_game({"seed": 8}, _players(2))
        rng = random.Random(8)
        while state["phase"] != "round_end":
            for pid in state["order"]:
                action = ev.EvergreenGame.bot_move(state, pid)
                if action:
                    self.assertIsNone(_play(state, pid, action, rng=rng))
        self.assertEqual(state["ready"], [])
        self.assertTrue(state["summary"]["players"])
        pid = state["order"][0]
        self.assertIsNone(_play(state, pid, {"type": "next_round"}))
        self.assertEqual(state["phase"], "round_end")
        self.assertIsNotNone(_play(state, pid, {"type": "next_round"}))
        self.assertIsNone(_play(state, state["order"][1], {"type": "next_round"}))
        self.assertEqual(state["phase"], "draft")
        self.assertEqual(state["round"], 2)

    def test_full_bot_game_reaches_final_review(self):
        for seed in (1, 2, 3):
            state = ev.EvergreenGame.init_game({"seed": seed}, _players(4))
            rng = random.Random(seed)
            guard = 0
            while not state["game_over"] and guard < 2000:
                guard += 1
                progressed = False
                for pid in state["order"]:
                    action = ev.EvergreenGame.bot_move(state, pid)
                    if action:
                        self.assertIsNone(_play(state, pid, action, rng=rng))
                        progressed = True
                if not progressed:
                    self.fail(f"stalled in phase {state['phase']} at step {state['step']}")
            self.assertTrue(state["game_over"])
            self.assertEqual(state["round_number"], 14)
            self.assertEqual(len(state["winners"]), 1)
            for pid in ev._real_ids(state):
                report = state["final_report"][pid]
                history = sum(item["light"] + item["forest"] + item["bud"] for item in report["history"])
                self.assertEqual(report["total"], report["start_points"] + history + report["fertility_points"])
                self.assertGreater(report["total"], 20)

    def test_serialization_roundtrip(self):
        state = ev.EvergreenGame.init_game({"seed": 6}, _players(3))
        restored = ev.EvergreenGame.deserialize(ev.EvergreenGame.serialize(state))
        self.assertEqual(restored, state)


class EvergreenSoloTests(unittest.TestCase):
    def test_solo_uses_three_cards_and_ai_priority(self):
        state = ev.EvergreenGame.init_game({"seed": 12}, _players(1))
        self.assertTrue(state["solo"])
        self.assertEqual(len(state["market"]), 3)
        self.assertIn(ev.SOLO_AI_ID, state["order"])
        state = ev.EvergreenGame.init_game({"seed": 1}, _players(1))
        state["market"] = [
            {"uid": "fert", "biome": "snow", "power": "lake", "icons": {"type": "fertility", "count": 2}, "taken_by": None, "token": False},
            {"uid": "wild", "biome": "wild", "power": "big", "icons": {"type": "none"}, "taken_by": None, "token": False},
            {"uid": "arid", "biome": "rock", "power": "bud", "icons": {"type": "aridity"}, "taken_by": None, "token": False},
        ]
        state["draft_index"] = 0
        state["first_player"] = ev.SOLO_AI_ID
        state["phase"] = "draft"
        self.assertEqual(ev._solo_ai_pick(state), "wild")
        state["market"][1]["taken_by"] = "x"
        self.assertEqual(ev._solo_ai_pick(state), "fert")
        state["market"][0]["taken_by"] = "x"
        self.assertEqual(ev._solo_ai_pick(state), "arid")

    def test_solo_ai_only_drafts_and_rank_is_reported(self):
        state = ev.EvergreenGame.init_game({"seed": 21}, _players(1))
        rng = random.Random(21)
        human = next(pid for pid in state["order"] if pid != ev.SOLO_AI_ID)
        guard = 0
        while not state["game_over"] and guard < 2000:
            guard += 1
            action = ev.EvergreenGame.bot_move(state, human)
            if action is None:
                self.fail("human has no legal action")
            self.assertIsNone(_play(state, human, action, rng=rng))
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winners"], [human])
        self.assertIsNotNone(state["final_report"][human]["rank"])


if __name__ == "__main__":
    unittest.main()
