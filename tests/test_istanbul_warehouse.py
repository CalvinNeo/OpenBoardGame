import random
import unittest
from unittest.mock import patch

from game.istanbul import GOODS, IstanbulGame, WAREHOUSE_GOODS


class IstanbulWarehouseTests(unittest.TestCase):
    def make_state(self, layout, place_id, explicit_good):
        players = [
            {"player_id": "p1", "name": "Merchant", "seat": 0},
            {"player_id": "p2", "name": "Opponent", "seat": 1},
        ]
        with patch("game.istanbul.random", random.Random(0)):
            state = IstanbulGame.init_game({"layout": layout}, players)
        tiles = {tile["place_id"]: tile for tile in state["board"]}
        warehouse = tiles[place_id]
        if explicit_good:
            warehouse["good"] = WAREHOUSE_GOODS[place_id]
        else:
            # Rooms created before this fix have no good field on warehouse tiles.
            warehouse.pop("good", None)
        player = state["players"]["p1"]
        player["capacity"] = 4
        player["goods"] = {color: 1 for color in GOODS}
        fountain_pos = tiles[7]["pos"]
        state["npc"] = {"governor": fountain_pos, "smuggler": fountain_pos}
        state["players"]["p2"]["family_pos"] = fountain_pos
        return state, tiles

    def apply(self, state, action):
        _, error = IstanbulGame.apply_action(state, "p1", action)
        self.assertIsNone(error)

    def move_and_activate(self, state, destination):
        state["players"]["p1"]["merchant_pos"] = state["neighbors"][destination][0]
        self.apply(state, {"type": "move", "path": [destination]})
        self.assertEqual(state["phase"], "assistant")
        self.apply(state, {"type": "assistant", "mode": "drop"})
        self.assertEqual(state["phase"], "action")

    def assert_warehouse_filled(self, state, good):
        expected = {color: 4 if color == good else 1 for color in GOODS}
        self.assertEqual(state["players"]["p1"]["goods"], expected)
        view = IstanbulGame.get_public_view(state, "p1")
        self.assertEqual(view["players"][0]["goods"], expected)
        self.assertEqual(state["current_player"], "p2")
        self.assertEqual(state["phase"], "movement")

    def test_merchant_fills_only_matching_goods_to_capacity(self):
        for layout in ("standard", "random"):
            for place_id, good in WAREHOUSE_GOODS.items():
                for explicit_good in (False, True):
                    with self.subTest(layout=layout, place_id=place_id, explicit_good=explicit_good):
                        state, tiles = self.make_state(layout, place_id, explicit_good)
                        self.move_and_activate(state, tiles[place_id]["pos"])
                        self.apply(state, {"type": "location_action"})
                        self.assert_warehouse_filled(state, good)

    def test_family_fills_only_matching_goods_to_capacity(self):
        for layout in ("standard", "random"):
            for place_id, good in WAREHOUSE_GOODS.items():
                for explicit_good in (False, True):
                    with self.subTest(layout=layout, place_id=place_id, explicit_good=explicit_good):
                        state, tiles = self.make_state(layout, place_id, explicit_good)
                        police_pos = tiles[12]["pos"]
                        warehouse_pos = tiles[place_id]["pos"]
                        self.move_and_activate(state, police_pos)
                        self.apply(state, {"type": "location_action", "destination": warehouse_pos})
                        self.assertEqual(state["players"]["p1"]["merchant_pos"], police_pos)
                        self.assertEqual(state["players"]["p1"]["family_pos"], warehouse_pos)
                        self.assert_warehouse_filled(state, good)


class IstanbulMosqueTests(unittest.TestCase):
    def make_state(self, count=2):
        players = [{"player_id": f"p{seat + 1}", "seat": seat} for seat in range(count)]
        with patch("game.istanbul.random", random.Random(0)):
            state = IstanbulGame.init_game({"layout": "standard"}, players)
        tiles = {tile["place_id"]: tile["pos"] for tile in state["board"]}
        state["npc"] = {"governor": tiles[7], "smuggler": tiles[7]}
        for player_id in state["turn_order"][1:]:
            state["players"][player_id]["family_pos"] = tiles[7]
        return state, tiles

    def action_at(self, state, tiles, place, *, family=False, **choices):
        player = state["players"]["p1"]
        state.update(current_player="p1", phase="action")
        player["merchant_pos"] = tiles[12 if family else place]
        if family:
            player["family_pos"] = tiles[12]
            choices["destination"] = tiles[place]
        return IstanbulGame.apply_action(state, "p1", {"type": "location_action", **choices})[1]

    def apply(self, state, **action):
        _, error = IstanbulGame.apply_action(state, "p1", action)
        self.assertIsNone(error)

    def test_stacks_and_legacy_migration(self):
        for count, thresholds in ((2, [2, 4]), (3, [2, 3, 4]), (4, [2, 3, 4, 5]), (5, [2, 3, 4, 5])):
            with self.subTest(count=count):
                state, _ = self.make_state(count)
                for mosque in state["mosques"].values():
                    for color in GOODS:
                        if color in mosque:
                            self.assertEqual(mosque[color], thresholds)
                state["players"]["p1"]["mosque_tiles"]["red"] = True
                state["mosques"]["small"].update(red=False, green=True)
                state.pop("mosque_recall_used")
                restored = IstanbulGame.deserialize(state)
                self.assertEqual(restored["mosques"]["small"]["red"], thresholds[1:])
                self.assertEqual(restored["mosques"]["small"]["green"], thresholds)
                self.assertFalse(restored["mosque_recall_used"])

    def test_threshold_one_good_cost_and_no_duplicate_for_merchant_or_family(self):
        for family in (False, True):
            with self.subTest(family=family):
                state, tiles = self.make_state(3)
                player = state["players"]["p1"]
                player["goods"]["red"] = 1
                self.assertIsNotNone(self.action_at(state, tiles, 15, family=family, color="red"))
                self.assertEqual(state["mosques"]["small"]["red"], [2, 3, 4])
                player["goods"]["red"] = 2
                self.assertIsNone(self.action_at(state, tiles, 15, family=family, color="red"))
                self.assertEqual(player["goods"]["red"], 1)
                self.assertTrue(player["mosque_tiles"]["red"])
                self.assertEqual(state["mosques"]["small"]["red"], [3, 4])
                player["goods"]["red"] = 4
                self.assertIsNotNone(self.action_at(state, tiles, 15, family=family, color="red"))
                self.assertEqual(player["goods"]["red"], 4)
                player["goods"]["green"] = 2
                self.assertIsNone(self.action_at(state, tiles, 15, family=family, color="green"))
                self.assertEqual(player["rubies"], 1)
                self.assertEqual(state["mosques"]["small"]["rubies"], 2)

    def test_red_tile_sets_one_die_to_four_and_rerolls_both_only_once(self):
        for family in (False, True):
            with self.subTest(family=family):
                state, tiles = self.make_state()
                player = state["players"]["p1"]
                player["mosque_tiles"]["red"] = True
                player["lira"] = 0
                player["goods"]["blue"] = 0
                with patch("game.istanbul._roll_dice", return_value=[2, 5]) as roll:
                    self.assertIsNone(self.action_at(state, tiles, 8, family=family, good="green"))
                    self.assertEqual(state["pending"]["dice"], [2, 5])
                    self.assertEqual(IstanbulGame.get_legal_actions(state, "p2"), [])
                    self.apply(state, type="dice_modify", choice="set_four", die=0)
                    roll.assert_called_once()
                self.assertEqual(player["goods"]["blue"], 2)
                self.assertEqual(player["lira"], 0)
                with patch("game.istanbul._roll_dice", side_effect=[[1, 2], [5, 5]]) as roll:
                    self.assertIsNone(self.action_at(state, tiles, 9, family=family, target=10))
                    self.apply(state, type="dice_modify", choice="reroll")
                    self.assertEqual(roll.call_count, 2)
                self.assertIsNone(state["pending"])
                self.assertEqual(player["lira"], 10)

    def test_red_tile_does_not_modify_npc_or_legacy_summed_roll(self):
        state, tiles = self.make_state()
        player = state["players"]["p1"]
        player["mosque_tiles"]["red"] = True
        player["lira"] = 5
        state["npc"]["governor"] = tiles[2]
        self.assertIsNone(self.action_at(state, tiles, 2))
        self.assertEqual(state["pending"]["type"], "governor")
        with patch("game.istanbul._roll_2d6", return_value=7) as roll:
            self.apply(state, type="governor_choice", take=True, payment="lira")
            roll.assert_called_once()
        self.assertIsNone(state["pending"])
        state.update(current_player="p1", pending={"type": "dice", "roll": 9,
                                                   "context": {"type": "tea_house", "target": 9}})
        _, error = IstanbulGame.apply_action(state, "p1", {"type": "dice_modify", "choice": "reroll"})
        self.assertIsNotNone(error)
        self.apply(state, type="dice_modify", choice="accept")
        self.assertEqual(player["lira"], 12)

    def test_green_tile_bonus_respects_capacity_and_can_be_skipped(self):
        for family, good in ((False, "blue"), (True, None)):
            with self.subTest(family=family):
                state, tiles = self.make_state()
                player = state["players"]["p1"]
                player["mosque_tiles"]["green"] = True
                player["lira"] = 2
                player["goods"]["blue"] = 0
                self.assertIsNone(self.action_at(state, tiles, 3, family=family))
                self.assertEqual(state["pending"]["type"], "warehouse_bonus")
                self.assertEqual(player["goods"]["green"], player["capacity"])
                _, error = IstanbulGame.apply_action(state, "p1", {"type": "warehouse_bonus", "good": "green"})
                self.assertIsNotNone(error)
                self.apply(state, type="warehouse_bonus", good=good)
                self.assertEqual(player["lira"], 0 if good else 2)
                self.assertEqual(player["goods"]["blue"], 1 if good else 0)
                self.assertEqual(state["current_player"], "p2")

    def test_yellow_recall_is_active_player_only_away_from_merchant_and_resets(self):
        state, tiles = self.make_state()
        player = state["players"]["p1"]
        player["mosque_tiles"]["yellow"] = True
        player["lira"] = 6
        player["assistants_on_board"] = [tiles[2], tiles[3], tiles[7]]
        player["assistants_in_stack"] = 1
        self.assertEqual(IstanbulGame.get_public_view(state, "p1")["mosque_recall_choices"], [tiles[2], tiles[3]])
        self.assertEqual(IstanbulGame.get_public_view(state, "p2")["mosque_recall_choices"], [])
        self.apply(state, type="mosque_return_assistant", assistant_pos=tiles[2])
        self.assertEqual(player["lira"], 4)
        self.assertEqual(player["assistants_in_stack"], 2)
        self.assertNotIn("mosque_return_assistant", IstanbulGame.get_legal_actions(state, "p1"))
        _, error = IstanbulGame.apply_action(state, "p1", {"type": "mosque_return_assistant", "assistant_pos": tiles[3]})
        self.assertIsNotNone(error)
        self.assertIsNone(self.action_at(state, tiles, 4))
        self.assertEqual(state["current_player"], "p2")
        self.assertFalse(state["mosque_recall_used"])


if __name__ == "__main__":
    unittest.main()
