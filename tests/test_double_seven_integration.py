"""Room integration tests for 七开得胜 (Double Seven).

Run: python -m unittest tests.test_double_seven_integration
"""
import asyncio
import dataclasses
import unittest
from tempfile import TemporaryDirectory

import app
from game.double_seven import TILE_COUNT
from game.double_seven import DoubleSevenGame as Game
from tests.test_double_seven import client_action
from tests.test_room_session import DummySio


class DoubleSevenIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.old_hooks = Game.SERVER_HOOKS
        Game.SERVER_HOOKS = dataclasses.replace(Game.SERVER_HOOKS, bot_delay_ms=0)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        for room in app.ROOMS.values():
            room.status = "game_over"
        for _ in range(400):
            if not any(room.bot_running for room in app.ROOMS.values()):
                break
            await asyncio.sleep(0.01)
        Game.SERVER_HOOKS = self.old_hooks
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def make_room(self, humans=2, bots=0):
        await app.on_room_create("s0", {"name": "Alice", "game_type": "double_seven"})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        for index in range(1, humans):
            await app.on_room_join("s%d" % index, {"room_id": room.room_id, "name": "Guest %d" % index})
        for _ in range(bots):
            await app.on_room_add_bot("s0", {})
        for player in room.players:
            player.ready = True
        await app.on_room_start("s0", {})
        return room

    @staticmethod
    def sid_for(room, player_id):
        for sid, session in app.SESSIONS.items():
            if session.get("room_id") == room.room_id and session.get("player_id") == player_id:
                return sid
        raise AssertionError("no session for %s" % player_id)

    @staticmethod
    def all_tiles(state):
        tiles = list(state["pool"]) + list(state["removed"])
        for player in state["players"].values():
            tiles += player["rack"]
        for group in state["groups"].values():
            tiles += group["tiles"]
        return sorted(tiles)

    async def test_catalog_entry(self):
        entry = next(item for item in await app.api_list_games() if item["game_id"] == "double_seven")
        self.assertEqual((entry["name"], entry["name_zh"]), ("Double Seven", "七开得胜"))
        self.assertEqual((entry["min_players"], entry["max_players"]), (2, 4))
        self.assertEqual([tag["id"] for tag in entry["tags"]], ["filler", "abstract"])
        self.assertTrue(entry["has_strategic_ai"])
        self.assertEqual(
            app._public_bot_action("double_seven", {"type": "draw", "tiles": [3, 7]}),
            {"type": "draw"},
        )

    async def test_emitted_states_keep_racks_and_face_down_tiles_private(self):
        room = await self.make_room(humans=2)
        self.assertEqual(room.status, "in_game")
        state = room.game_state
        self.assertEqual((state["phase"], state["draw_need"]), ("draw", 2))
        self.assertEqual(len(state["pool"]), TILE_COUNT - 6)
        self.assertEqual(len(state["face_up"]), 1)
        self.assertEqual(self.all_tiles(state), list(range(TILE_COUNT)))
        hidden_ids = set(state["pool"]) - set(state["face_up"])
        app.sio.emits.clear()
        await app._emit_game_state(room)
        states = [emit for emit in app.sio.emits if emit["event"] == "game:state"]
        self.assertEqual(len(states), 2)
        for emit in states:
            view = emit["payload"]["view"]
            self.assertEqual(len(view["your_rack"]), 3)
            for row in view["players"]:
                self.assertEqual(row["rack_count"], 3)
                if row["player_id"] != view["you"]:
                    self.assertNotIn("rack", row)
            self.assertEqual(len(view["pool"]["hidden"]), len(hidden_ids))
            self.assertFalse(hidden_ids & set(view["pool"]["hidden"]))
            self.assertTrue(all(isinstance(token, str) and token.startswith("h_")
                                for token in view["pool"]["hidden"]))

    async def test_draw_action_through_room(self):
        room = await self.make_room(humans=2)
        state = room.game_state
        actor = state["current_turn"]
        other = next(pid for pid in state["turn_order"] if pid != actor)
        actor_sid = self.sid_for(room, actor)
        other_sid = self.sid_for(room, other)
        view = Game.get_public_view(state, actor)
        face_id = view["pool"]["face_up"][0]["id"]
        refs = [face_id, view["pool"]["hidden"][0]]
        before = len(state["pool"])
        hidden_id = next(tile for tile in state["pool"] if tile not in state["face_up"])

        app.sio.emits.clear()
        await app.on_game_action(other_sid, {"action": {"type": "draw", "tiles": refs}})
        self.assertTrue(any(emit["event"] == "system:error" and emit["to"] == other_sid
                            for emit in app.sio.emits))
        self.assertEqual(room.game_state["phase"], "draw")

        # A raw id for a face-down tile would reveal the animal, so it is refused.
        app.sio.emits.clear()
        await app.on_game_action(actor_sid, {"action": {"type": "draw", "tiles": [face_id, hidden_id]}})
        self.assertTrue(any(emit["event"] == "system:error" and emit["to"] == actor_sid
                            for emit in app.sio.emits))
        self.assertEqual(room.game_state["phase"], "draw")

        app.sio.emits.clear()
        await app.on_game_action(actor_sid, {"action": {"type": "draw", "tiles": refs}})
        self.assertEqual(room.game_state["phase"], "actions")
        self.assertEqual(len(room.game_state["players"][actor]["rack"]), 5)
        self.assertEqual(len(room.game_state["pool"]), before - 2)
        self.assertIn(hidden_id, room.game_state["players"][actor]["rack"])

        # The public draw event shows the face-up tile and a blind count only.
        states = [emit for emit in app.sio.emits
                  if emit["event"] == "game:state" and emit["to"] == other_sid]
        self.assertTrue(states)
        events = states[-1]["payload"]["events"]
        draw = next(event for event in events if event["type"] == "draw")
        self.assertEqual(set(draw["payload"]), {"pid", "face_up", "hidden", "count"})
        self.assertEqual([tile["id"] for tile in draw["payload"]["face_up"]], [face_id])
        self.assertEqual(draw["payload"]["hidden"], 1)

    async def test_bot_room_plays_to_the_end_and_gates_play_again(self):
        room = await self.make_room(humans=1, bots=1)
        human = next(player for player in room.players if not player.is_bot)
        human_sid = self.sid_for(room, human.player_id)
        app.sio.emits.clear()
        steps = 0
        while not room.game_state["game_over"] and steps < 4000:
            steps += 1
            if room.bot_running:
                await asyncio.sleep(0.005)
                continue
            state = room.game_state
            current = state["current_turn"]
            if current == human.player_id:
                action = Game.bot_move(state, current)
                self.assertIsNotNone(action)
                await app.on_game_action(
                    human_sid, {"action": client_action(state, current, action)})
            else:
                await app._maybe_run_bots(room)
                await asyncio.sleep(0)
        for _ in range(400):
            if not room.bot_running:
                break
            await asyncio.sleep(0.01)
        self.assertTrue(room.game_state["game_over"])
        self.assertEqual(room.status, "game_over")
        self.assertEqual(self.all_tiles(room.game_state), list(range(TILE_COUNT)))

        # Rival racks stayed private for the whole game.
        for emit in app.sio.emits:
            if emit["event"] != "game:state" or emit["to"] != human_sid:
                continue
            view = emit["payload"]["view"]
            if view["game_over"]:
                continue
            for row in view["players"]:
                if row["player_id"] != view["you"]:
                    self.assertNotIn("rack", row)

        # Play Again stays locked until every human confirms the final results.
        app.sio.emits.clear()
        await app.on_game_action(human_sid, {"action": {"type": "play_again"}})
        self.assertTrue(any(emit["event"] == "system:error" and emit["to"] == human_sid
                            for emit in app.sio.emits))
        self.assertTrue(room.game_state["game_over"])
        await app.on_game_action(human_sid, {"action": {"type": "confirm_end"}})
        self.assertIn(human.player_id, room.game_state["ready"])
        await app.on_game_action(human_sid, {"action": {"type": "play_again"}})
        self.assertFalse(room.game_state["game_over"])
        self.assertEqual(room.game_state["games_played"], 1)
        self.assertEqual(self.all_tiles(room.game_state), list(range(TILE_COUNT)))


if __name__ == "__main__":
    unittest.main()
