import json
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch

import app
import game.things_in_rings as tir
from game.agent_runtime import AgentError
from tests.test_room_session import DummySio


_AGENT_PAYLOAD = {
    "url": "https://api.example.com/v1",
    "api_key": "sk-things-in-rings-secret",
    "model": "demo-model",
}

_CONFIG = {
    "ring_count": 2,
    "ring_types": ["word", "attribute"],
    "judge_mode": "agent",
}


def _needed(request):
    return [ring["ring_index"] for ring in request.context["rings"] if ring["needs_judgement"]]


def fake_agent(config, role, rules, request, restore_note=""):
    needed = _needed(request)
    if role == tir.SEED_CLUE_PICKER_ROLE.name:
        return {
            "clues": [
                {"id": card["id"], "memberships": [{"ring_index": index, "inside": True} for index in needed]}
                for card in request.context["candidates"][:3]
            ],
            "reason": "开场线索理由。",
        }
    return {
        "memberships": [{"ring_index": index, "inside": True} for index in needed],
        "reason": "裁决理由。",
    }


class ThingsInRingsAgentRoomTests(unittest.IsolatedAsyncioTestCase):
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
        await app.on_room_create("s0", {"name": "Alice", "game_type": "things_in_rings", "config": {}})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        for index in range(1, count):
            await app.on_room_join(f"s{index}", {"room_id": room.room_id, "name": f"Player {index + 1}"})
        for player in room.players:
            player.ready = True
        if start:
            await app.on_room_start("s0", {"config": config or {}})
        return room

    async def prepare_agent_room(self):
        room = await self.make_room(start=False)
        enabled = await app.on_agent_enable("s0", {"room_id": room.room_id, "enabled": True})
        self.assertTrue(enabled["ok"], enabled)
        configured = await app.on_agent_configure("s0", {"config": dict(_AGENT_PAYLOAD)})
        self.assertTrue(configured["ok"], configured)
        return room

    async def start_agent_room(self):
        room = await self.prepare_agent_room()
        with patch.object(app, "run_agent", side_effect=fake_agent):
            await app.on_room_start("s0", {"config": dict(_CONFIG)})
            self.assertEqual(room.status, "in_game")
            self.assertEqual(room.game_state["config"]["judge_mode"], "agent")
            self.assertEqual(room.game_config["judge_mode"], "agent")
            self.assertEqual(room.game_state["phase"], "agent_seed")
            await self.settle_agent(room)
        return room

    def sid_of(self, room, player_id):
        return next(sid for sid, info in app.SESSIONS.items()
                    if info.get("room_id") == room.room_id and info.get("player_id") == player_id)

    async def play(self, room, player_id, action):
        await app.on_game_action(self.sid_of(room, player_id), {"action": action})

    async def settle_agent(self, room):
        task = room.agent_task
        self.assertIsNotNone(task)
        await task

    async def test_catalog_flags_agent_support(self):
        row = next(row for row in await app.api_list_games() if row["game_id"] == "things_in_rings")
        self.assertTrue(row["supports_agent"])
        self.assertEqual(row["min_players"], 2)

    async def test_room_state_lists_both_roles_without_credentials(self):
        room = await self.start_agent_room()
        await app._emit_room_state(room)
        payload = app.sio.emits[-1]["payload"]
        self.assertEqual([role["name"] for role in payload["agent"]["roles"]],
                         ["seed_clue_picker", "ring_judge"])
        self.assertTrue(payload["agent"]["supported"] and payload["agent"]["enabled"])
        self.assertNotIn(_AGENT_PAYLOAD["api_key"], json.dumps(payload, default=str))

    async def test_agent_mode_start_requires_a_configured_agent(self):
        room = await self.make_room(start=False)
        await app.on_room_start("s0", {"config": dict(_CONFIG)})
        self.assertEqual(room.status, "lobby")
        self.assertIsNone(room.game_state)
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")

        # Turning the Agent on without credentials is still not enough.
        self.assertTrue((await app.on_agent_enable("s0", {"room_id": room.room_id, "enabled": True}))["ok"])
        await app.on_room_start("s0", {"config": dict(_CONFIG)})
        self.assertEqual(room.status, "lobby")

        # Knower mode never needs the Agent.
        await app.on_room_start("s0", {"config": {"ring_count": 2, "ring_types": ["word", "attribute"]}})
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["config"]["judge_mode"], "knower")
        self.assertEqual(room.game_state["phase"], "seed_clues")
        self.assertIsNotNone(room.game_state["knower_id"])
        self.assertIsNone(room.agent_task)

    async def test_agent_seeds_clues_and_judges_a_play(self):
        room = await self.start_agent_room()
        state = room.game_state
        self.assertEqual(state["phase"], "play")
        self.assertIsNone(state["knower_id"])
        self.assertEqual(len(state["board_cards"]), 3)
        self.assertEqual(len(room.agent_sessions["seed_clue_picker"].decisions), 1)

        turn = state["current_turn"]
        ring_count = len(state["rings"])
        with patch.object(app, "run_agent", side_effect=fake_agent) as run:
            await self.play(room, turn, {
                "type": "submit_play",
                "hand_index": 0,
                "zone_id": "0" * ring_count,
            })
            self.assertEqual(state["phase"], "judge")
            await self.settle_agent(room)
        self.assertEqual(run.call_count, 1)
        self.assertEqual(state["phase"], "play")
        self.assertEqual(state["last_resolution"]["judge_source"], "agent")
        self.assertEqual(state["last_resolution"]["agent_reason"], "裁决理由。")
        self.assertEqual(len(room.agent_sessions["ring_judge"].decisions), 1)

        # Events and views are broadcast to every player, so they must never
        # carry the Agent's reasons before the round is over.
        dumped = json.dumps(app.sio.emits, default=str)
        self.assertNotIn(_AGENT_PAYLOAD["api_key"], dumped)
        self.assertNotIn("裁决理由。", dumped)
        self.assertNotIn("开场线索理由。", dumped)

    async def test_hidden_rules_are_not_broadcast_before_game_over(self):
        room = await self.start_agent_room()
        rule_texts = [ring["text"] for ring in room.game_state["rings"]]
        game_states = [emit["payload"] for emit in app.sio.emits if emit["event"] == "game:state"]
        self.assertTrue(game_states)
        dumped = json.dumps(game_states, default=str)
        for text in rule_texts:
            self.assertNotIn(text, dumped)
        for payload in game_states:
            for ring in payload["view"]["rings"]:
                self.assertEqual(ring["rule_text"], "Hidden Rule")

    async def test_agent_failure_blocks_the_room_and_retry_recovers(self):
        room = await self.prepare_agent_room()
        failure = AgentError("server", "Model request failed.", retryable=False)
        with patch.object(app, "run_agent", side_effect=failure):
            await app.on_room_start("s0", {"config": dict(_CONFIG)})
            await self.settle_agent(room)
        self.assertEqual(room.game_state["phase"], "agent_seed")
        self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.agent_blocked["role"], "seed_clue_picker")
        self.assertEqual(len([emit for emit in app.sio.emits if emit["event"] == "agent:error"]), 1)

        # Nobody can act while the Agent owns the turn.
        await self.play(room, room.players[0].player_id,
                        {"type": "submit_play", "hand_index": 0, "zone_id": "00"})
        self.assertEqual(room.game_state["phase"], "agent_seed")

        with patch.object(app, "run_agent", side_effect=fake_agent) as run:
            retried = await app.on_agent_retry("s0", {"room_id": room.room_id})
            self.assertTrue(retried["ok"])
            await self.settle_agent(room)
        self.assertEqual(run.call_count, 1)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(room.game_state["phase"], "play")

    async def test_judge_failure_blocks_and_retry_resolves(self):
        room = await self.start_agent_room()
        state = room.game_state
        turn = state["current_turn"]
        failure = AgentError("server", "Model request failed.", retryable=False)
        with patch.object(app, "run_agent", side_effect=failure):
            await self.play(room, turn, {
                "type": "submit_play",
                "hand_index": 0,
                "zone_id": "0" * len(state["rings"]),
            })
            await self.settle_agent(room)
        self.assertEqual(state["phase"], "judge")
        self.assertEqual(room.agent_blocked["role"], "ring_judge")

        with patch.object(app, "run_agent", side_effect=fake_agent) as run:
            self.assertTrue((await app.on_agent_retry("s0", {"room_id": room.room_id}))["ok"])
            await self.settle_agent(room)
        self.assertEqual(run.call_count, 1)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(state["phase"], "play")
        self.assertEqual(state["last_resolution"]["judge_source"], "agent")

    async def test_incomplete_agent_output_does_not_park_the_room(self):
        room = await self.prepare_agent_room()
        with patch.object(app, "run_agent", return_value={"clues": [], "reason": "忘了选。"}):
            await app.on_room_start("s0", {"config": dict(_CONFIG)})
            await self.settle_agent(room)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(room.game_state["phase"], "play")
        self.assertEqual(len(room.game_state["board_cards"]), 3)

    async def test_play_again_asks_the_agent_for_a_fresh_round(self):
        room = await self.start_agent_room()
        state = room.game_state
        state["game_over"] = True
        state["phase"] = "game_over"
        room.status = "game_over"
        with patch.object(app, "run_agent", side_effect=fake_agent) as run:
            await self.play(room, room.players[0].player_id, {"type": "play_again"})
            await self.settle_agent(room)
        self.assertEqual(run.call_count, 1)
        self.assertEqual(state["game_index"], 2)
        self.assertEqual(state["phase"], "play")
        self.assertIsNone(state["knower_id"])
        self.assertEqual(len(room.agent_sessions["seed_clue_picker"].decisions), 2)

    async def test_agent_mode_allows_a_two_player_table(self):
        room = await self.make_room(count=2, start=False)
        await app._emit_room_state(room)
        self.assertEqual(app.sio.emits[-1]["payload"]["min_players"], 3)

        # Knower mode still needs a Knower plus two Finders.
        await app.on_room_start("s0", {"config": {"ring_count": 2, "ring_types": ["word", "attribute"]}})
        self.assertEqual(room.status, "lobby")
        self.assertIsNone(room.game_state)
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")

        # The lobby gate drops to two only once the Agent is ready to judge.
        self.assertTrue((await app.on_agent_enable("s0", {"room_id": room.room_id, "enabled": True}))["ok"])
        await app._emit_room_state(room)
        self.assertEqual(app.sio.emits[-1]["payload"]["min_players"], 3)
        self.assertTrue((await app.on_agent_configure("s0", {"config": dict(_AGENT_PAYLOAD)}))["ok"])
        await app._emit_room_state(room)
        self.assertEqual(app.sio.emits[-1]["payload"]["min_players"], 2)

        # The start config decides, so a Knower start is still refused at two.
        await app.on_room_start("s0", {"config": {"ring_count": 2, "ring_types": ["word", "attribute"]}})
        self.assertEqual(room.status, "lobby")
        self.assertIsNone(room.game_state)

        with patch.object(app, "run_agent", side_effect=fake_agent):
            await app.on_room_start("s0", {"config": dict(_CONFIG)})
            self.assertEqual(room.status, "in_game")
            state = room.game_state
            self.assertEqual(len(state["players"]), 2)
            self.assertIsNone(state["knower_id"])
            await self.settle_agent(room)
        self.assertEqual(state["phase"], "play")
        self.assertEqual(len(state["board_cards"]), 3)

    async def test_a_finder_can_give_up_and_the_last_one_standing_wins(self):
        room = await self.start_agent_room()
        state = room.game_state
        order = list(state["turn_order"])
        self.assertEqual(len(order), 3)

        # One Finder gives up: they lose the round and the others keep playing.
        await self.play(room, order[1], {"type": "give_up"})
        self.assertTrue(state["players"][order[1]]["gave_up"])
        self.assertEqual(state["players"][order[1]]["hand"], [])
        self.assertFalse(state["game_over"])
        self.assertEqual(state["last_give_up"]["player_id"], order[1])

        # A second give-up leaves one Finder, who wins without playing on.
        await self.play(room, order[2], {"type": "give_up"})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner_player_id"], order[0])
        self.assertEqual(state["winner_reason"], "last_finder_standing")

        views = [emit["payload"]["view"] for emit in app.sio.emits if emit["event"] == "game:state"]
        self.assertTrue(views)
        latest = views[-1]
        self.assertTrue(latest["game_over"])
        self.assertEqual(
            {player["player_id"]: player["gave_up"] for player in latest["players"]},
            {order[0]: False, order[1]: True, order[2]: True},
        )


if __name__ == "__main__":
    unittest.main()
