import json
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch

import app
import game.just_one as jo
from game.agent_runtime import AgentError
from tests.test_room_session import DummySio


_AGENT_PAYLOAD = {
    "url": "https://api.example.com/v1",
    "api_key": "sk-just-one-secret",
    "model": "demo-model",
}


def action(state, kind, **fields):
    return {"type": kind, "step": state["step"], **fields}


class JustOneAgentRoomTests(unittest.IsolatedAsyncioTestCase):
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
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def make_room(self, count=3, start=True, config=None):
        await app.on_room_create("s0", {"name": "Alice", "game_type": "just_one", "config": {}})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        for index in range(1, count):
            await app.on_room_join(f"s{index}", {"room_id": room.room_id, "name": f"Player {index + 1}"})
        for player in room.players:
            player.ready = True
        if start:
            await app.on_room_start("s0", {"config": config or {}})
            self.assertEqual(room.status, "in_game")
        return room

    def sid_of(self, room, player_id):
        return next(sid for sid, info in app.SESSIONS.items()
                    if info.get("room_id") == room.room_id and info.get("player_id") == player_id)

    async def play(self, room, player_id, kind, **fields):
        await app.on_game_action(self.sid_of(room, player_id),
                                 {"action": action(room.game_state, kind, **fields)})

    async def write_clues(self, room, text="线索"):
        state = room.game_state
        for index, player_id in enumerate(jo._clue_givers(state)):
            for slot in range(state["clues_per_player"]):
                await self.play(room, player_id, "clue", clue=f"{text}{index}{slot}")

    async def settle_agent(self, room):
        task = room.agent_task
        self.assertIsNotNone(task)
        await task

    async def start_agent_room(self, count=3):
        room = await self.make_room(count=count, start=False)
        enabled = await app.on_agent_enable("s0", {"room_id": room.room_id, "enabled": True})
        self.assertTrue(enabled["ok"], enabled)
        configured = await app.on_agent_configure("s0", {"config": dict(_AGENT_PAYLOAD)})
        self.assertTrue(configured["ok"], configured)
        await app.on_room_start("s0", {"config": {"judge_mode": "agent"}})
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["config"]["judge_mode"], "agent")
        self.assertEqual(room.game_config["judge_mode"], "agent")
        return room

    async def test_catalog_flags_agent_support(self):
        row = next(row for row in await app.api_list_games() if row["game_id"] == "just_one")
        self.assertTrue(row["supports_agent"])

    async def test_room_state_lists_both_roles_without_credentials(self):
        room = await self.start_agent_room()
        await app._emit_room_state(room)
        payload = app.sio.emits[-1]["payload"]
        self.assertEqual([role["name"] for role in payload["agent"]["roles"]],
                         ["clue_judge", "answer_judge"])
        self.assertTrue(payload["agent"]["supported"] and payload["agent"]["enabled"])
        self.assertNotIn(_AGENT_PAYLOAD["api_key"], json.dumps(payload, default=str))

    async def test_agent_mode_start_requires_a_configured_agent(self):
        room = await self.make_room(count=3, start=False)
        await app.on_room_start("s0", {"config": {"judge_mode": "agent"}})
        self.assertEqual(room.status, "lobby")
        self.assertIsNone(room.game_state)
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")

        # Turning the Agent on without credentials is still not enough.
        self.assertTrue((await app.on_agent_enable("s0", {"room_id": room.room_id, "enabled": True}))["ok"])
        await app.on_room_start("s0", {"config": {"judge_mode": "agent"}})
        self.assertEqual(room.status, "lobby")

        # Vote mode never needs the Agent.
        await app.on_room_start("s0", {"config": {"judge_mode": "vote"}})
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["config"]["judge_mode"], "vote")

    async def test_agent_compares_clues_without_a_vote(self):
        room = await self.start_agent_room()
        guesser = room.game_state["current"]["guesser"]
        await self.play(room, guesser, "pick", number=1)
        with patch.object(app, "run_agent",
                          return_value={"cancel": [0], "reason": "同一个词。"}) as run:
            await self.write_clues(room)
            await self.settle_agent(room)
        self.assertEqual(run.call_count, 1)
        state = room.game_state
        self.assertEqual(state["stage"], "guess")
        self.assertEqual(state["agent_compare"], {"cancelled": [0], "reason": "同一个词。"})
        self.assertEqual(state["votes"], {})
        for player in room.players:
            self.assertNotIn("vote", jo.JustOneGame.get_legal_actions(state, player.player_id))
        self.assertEqual(len(room.agent_sessions["clue_judge"].decisions), 1)
        self.assertNotIn(_AGENT_PAYLOAD["api_key"], json.dumps(app.sio.emits, default=str))

    async def test_agent_judges_a_close_answer(self):
        room = await self.start_agent_room()
        guesser = room.game_state["current"]["guesser"]
        await self.play(room, guesser, "pick", number=1)
        with patch.object(app, "run_agent", return_value={"cancel": [], "reason": "没有相同的词。"}):
            await self.write_clues(room)
            await self.settle_agent(room)
        with patch.object(app, "run_agent",
                          return_value={"accept": True, "reason": "只是错别字。"}) as run:
            await self.play(room, guesser, "guess", text="完全不相干的答案")
            await self.settle_agent(room)
        self.assertEqual(run.call_count, 1)
        state = room.game_state
        self.assertEqual(state["stage"], "round_end")
        self.assertEqual(state["round_result"]["outcome"], "correct")
        self.assertEqual(state["round_result"]["agent_judge"],
                         {"accept": True, "reason": "只是错别字。"})
        self.assertEqual(state["judge_votes"], {})
        self.assertEqual(len(room.agent_sessions["answer_judge"].decisions), 1)

    async def test_agent_failure_blocks_the_room_and_retry_recovers(self):
        room = await self.start_agent_room()
        guesser = room.game_state["current"]["guesser"]
        await self.play(room, guesser, "pick", number=1)
        failure = AgentError("server", "Model request failed.", retryable=False)
        with patch.object(app, "run_agent", side_effect=failure):
            await self.write_clues(room)
            await self.settle_agent(room)
        self.assertEqual(room.game_state["stage"], "compare")
        self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.agent_blocked["role"], "clue_judge")
        self.assertEqual(len([emit for emit in app.sio.emits if emit["event"] == "agent:error"]), 1)

        # Human actions are refused while the Agent owns the turn.
        writer = jo._clue_givers(room.game_state)[0]
        await self.play(room, writer, "vote", cancels=[])
        self.assertEqual(room.game_state["stage"], "compare")
        self.assertEqual(room.game_state["votes"], {})

        with patch.object(app, "run_agent",
                          return_value={"cancel": [], "reason": "没有相同的词。"}) as run:
            retried = await app.on_agent_retry("s0", {"room_id": room.room_id})
            self.assertTrue(retried["ok"])
            await self.settle_agent(room)
        self.assertEqual(run.call_count, 1)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(room.game_state["stage"], "guess")


if __name__ == "__main__":
    unittest.main()
