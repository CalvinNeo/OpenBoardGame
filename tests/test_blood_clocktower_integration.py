"""Room-level tests for Blood on the Clocktower: start guard, Agent Storyteller, privacy."""

import asyncio
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import AsyncMock, patch

import app
from game import blood_clocktower as bc
from game.agent_runtime import AgentConfig
from tests.test_room_session import DummySio


class BloodClocktowerRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        for room in list(app.ROOMS.values()):
            app._destroy_room_agents(room)
            room.status = "game_over"
        await asyncio.sleep(0)
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def make_room(self, bots, agent=False):
        await app.on_room_create("s0", {"name": "Alice", "game_type": "blood_clocktower",
                                        "auto_save": True})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        for _ in range(bots):
            await app.on_room_add_bot("s0", {})
        for player in room.players:
            player.ready = True
        room.players[0].connected = True
        if agent:
            room.agent_enabled = True
            room.agent_config = AgentConfig(url="https://api.example.com/v1",
                                            api_key="sk-test", model="demo")
        return room

    async def start(self, room, storyteller):
        with patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            await app.on_room_start("s0", {"config": {"storyteller": storyteller}})

    async def test_rules_storyteller_start_sets_up_and_hides_roles(self):
        room = await self.make_room(6)
        await self.start(room, "rules")
        self.assertEqual(room.status, "in_game")
        state = room.game_state
        self.assertEqual(state["storyteller_mode"], "rules")
        self.assertEqual(len(state["setup"]["composition"]), 7)
        room_states = [message["payload"] for message in app.sio.emits
                       if message["event"] == "room:state"]
        self.assertTrue(room_states)
        for payload in room_states:
            self.assertNotIn("seed", payload["game_config"])
        game_states = [message["payload"] for message in app.sio.emits
                       if message["event"] == "game:state"]
        self.assertTrue(game_states)
        for payload in game_states:
            view = payload["view"]
            for entry in view["players"]:
                if entry["player_id"] != view["you"]["player_id"]:
                    self.assertIsNone(entry["role"])

    async def test_agent_storyteller_is_refused_without_a_room_agent(self):
        room = await self.make_room(4)
        with patch.object(app, "_send_error", new_callable=AsyncMock) as send_error:
            await app.on_room_start("s0", {"config": {"storyteller": "agent"}})
        self.assertEqual(room.status, "lobby")
        self.assertTrue(send_error.await_count)
        self.assertIn("Agent Storyteller", send_error.await_args.args[1])

    async def test_agent_storyteller_drives_setup(self):
        room = await self.make_room(6, agent=True)
        calls = []

        def fake_run_agent(config, role, rules, request, restore_note=""):
            calls.append(request.key)
            choices = {}
            for decision in request.context["decisions"]:
                truthful = [option for option in decision["options"] if option["truthful"]]
                choices[decision["id"]] = (truthful or decision["options"])[0]["id"]
            return {"choices": choices, "note": "ok"}

        with patch.object(app, "run_agent", side_effect=fake_run_agent),                 patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            await app.on_room_start("s0", {"config": {"storyteller": "agent"}})
            for _ in range(20):
                task = room.agent_task
                if task is None:
                    break
                await task
        self.assertEqual(room.status, "in_game")
        state = room.game_state
        self.assertNotEqual(state["phase"], "storyteller")
        self.assertEqual(len(state["setup"]["composition"]), 7)
        self.assertTrue(calls)
        self.assertTrue(state["storyteller_log"])
        self.assertTrue(all(entry["source"] == "agent" for entry in state["storyteller_log"]))

    async def test_bot_activity_is_hidden_and_bots_advance_the_game(self):
        room = await self.make_room(6)
        await self.start(room, "rules")
        room.bot_running = True
        room.bot_player_id = room.players[1].player_id
        room.bot_started_at_ms = 100
        try:
            self.assertEqual(app._bot_status_payload(room),
                             {"running": False, "player_id": None, "started_at_ms": None})
        finally:
            room.bot_running = False
            room.bot_player_id = None
        self.assertEqual(bc._bot_visibility({"type": "night_action", "targets": ["p1"]}),
                         {"type": "night_action"})
        await app._maybe_run_bots(room)
        for _ in range(2000):
            if not room.bot_running:
                break
            await asyncio.sleep(0.01)
        self.assertFalse(room.bot_running)
        self.assertIn(room.game_state["phase"], ("day", "dawn_review", "dusk_review", "night"))
        self.assertGreaterEqual(room.game_state["day"] + room.game_state["night"], 1)

    async def test_unfinished_game_blocks_save_export_and_reload(self):
        room = await self.make_room(6)
        await self.start(room, "rules")
        room.source_room_id = room.room_id
        app._save_room_state(room)
        self.assertIsNotNone(app._active_game_block_message(room.room_id, for_load=False))
        self.assertIsNotNone(app._active_game_block_message(room.room_id, for_load=True))


if __name__ == "__main__":
    unittest.main()
