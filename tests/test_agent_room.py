"""Room-level tests for the agent framework in app.py.

These tests exercise the generic room machinery behind any game's agent
roles: credentials, blocking, retry, cleanup, and session restore. They
pretend that ``cabo`` declares a role by patching the hook lookup, so they
stay independent of the games that really declare one.
"""

import asyncio
import json
import os
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import AsyncMock, MagicMock, patch

import app
from game import agent_runtime as runtime
from game.agent_runtime import AgentConfig, AgentError, AgentRequest, AgentRole, AgentSession
from game.server_hooks import GameServerHooks, GameTimer

SECRET = "sk-secret-value"


def _payload(**overrides):
    payload = {"url": "https://api.example.com/v1", "api_key": SECRET, "model": "demo-model"}
    payload.update(overrides)
    return payload


JUDGE = AgentRole(
    name="judge",
    responsibility="Judge the round",
    output="structured",
    schema={"type": "object", "properties": {"winner": {"type": "string"}}, "required": ["winner"]},
)


def _judge_request(state, players):
    if state.get("judged"):
        return None
    return AgentRequest(
        role="judge",
        key=f"judge:{state['turn']}",
        round=state["turn"],
        prompt="Judge the round",
        context={"turn": state["turn"], "public": state.get("public", {})},
    )


def _judge_apply(state, request, output):
    state["judged"] = True
    state["winner"] = output["winner"]
    return [{"type": "judged", "winner": output["winner"]}]


AGENT_HOOKS = GameServerHooks(
    agent_roles=(JUDGE,),
    agent_rules="Demo rules",
    agent_request=_judge_request,
    agent_apply=_judge_apply,
)

OPTIONAL_ROLE = AgentRole(
    name="judge",
    responsibility="Judge the round",
    output="text",
    required=False,
    fallback=lambda state, request: "rule-based verdict",
)


def _optional_apply(state, request, output):
    state["judged"] = True
    state["verdict"] = output
    return [{"type": "judged", "verdict": output}]


OPTIONAL_HOOKS = GameServerHooks(
    agent_roles=(OPTIONAL_ROLE,),
    agent_request=_judge_request,
    agent_apply=_optional_apply,
)


class _AgentRoomTestCase(unittest.IsolatedAsyncioTestCase):
    hooks = AGENT_HOOKS

    async def asyncSetUp(self):
        self.old_rooms = dict(app.ROOMS)
        self.old_sessions = dict(app.SESSIONS)
        self.old_data_dir = app.DATA_DIR
        self.old_workspace_root = runtime.AGENT_WORKSPACE_ROOT
        app.ROOMS.clear()
        app.SESSIONS.clear()
        self.temp = TemporaryDirectory()
        self.data_dir = os.path.join(self.temp.name, "data")
        self.workspace_root = os.path.join(self.temp.name, "workspace")
        os.makedirs(self.data_dir)
        os.makedirs(self.workspace_root)
        app.DATA_DIR = self.data_dir
        runtime.AGENT_WORKSPACE_ROOT = self.workspace_root

        real_get_server_hooks = app.get_server_hooks
        hooks = self.hooks

        def fake_get_server_hooks(game_def):
            if game_def is not None and getattr(game_def, "game_id", None) == "cabo":
                return hooks
            return real_get_server_hooks(game_def)

        self.emit = AsyncMock()
        self.send_error = AsyncMock()
        sio_mock = MagicMock(
            emit=self.emit,
            enter_room=AsyncMock(),
            leave_room=AsyncMock(),
            disconnect=AsyncMock(),
        )
        sio_mock.get_environ.return_value = {}
        self.patches = [
            patch.object(app, "get_server_hooks", fake_get_server_hooks),
            patch.object(app, "sio", sio_mock),
            patch.object(app, "_send_error", self.send_error),
            patch.object(app, "_emit_game_state", AsyncMock()),
            patch.object(app, "_maybe_run_bots", AsyncMock()),
            patch.object(app, "run_agent", MagicMock(return_value={"winner": "p0"})),
        ]
        for item in self.patches:
            item.start()

    async def asyncTearDown(self):
        for room in list(app.ROOMS.values()):
            app._destroy_room_agents(room)
        await asyncio.sleep(0)
        for item in reversed(self.patches):
            item.stop()
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        app.DATA_DIR = self.old_data_dir
        runtime.AGENT_WORKSPACE_ROOT = self.old_workspace_root
        self.temp.cleanup()

    def make_room(self, room_id="room1", *, online=True, agent_enabled=True, status="in_game"):
        player = app.Player(
            player_id="p0", name="Alice", seat=0,
            socket_id="sid-0" if online else None,
            connected=online, seat_claimed=True, reconnect_token="tok-0",
        )
        room = app.Room(
            room_id=room_id,
            game_type="cabo",
            status=status,
            state_version=1,
            game_state={"game_over": False, "turn": 1, "judged": False, "public": {"a": 1}},
            players=[player],
            agent_enabled=agent_enabled,
        )
        if online:
            app.SESSIONS["sid-0"] = {"room_id": room_id, "player_id": "p0"}
        app.ROOMS[room_id] = room
        return room

    def agent_error_emits(self):
        return [call for call in self.emit.await_args_list
                if call.args and call.args[0] == "agent:error"]


class AgentRoomTests(_AgentRoomTestCase):
    async def test_games_api_flags_agent_support(self):
        games = await app.api_list_games(compact=True)
        by_id = {item["game_id"]: item for item in games["games"]}
        self.assertTrue(by_id["cabo"]["supports_agent"])
        self.assertFalse(by_id["gold_rush"]["supports_agent"])

    async def test_room_create_enables_agent_only_for_declared_games(self):
        await app.on_room_create("sid-create", {"name": "Alice", "game_type": "cabo", "agent_enabled": True})
        room = next(iter(app.ROOMS.values()))
        self.assertTrue(room.agent_enabled)
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_create("sid-create-2", {"name": "Bob", "game_type": "gold_rush", "agent_enabled": True})
        self.assertFalse(next(iter(app.ROOMS.values())).agent_enabled)

    async def test_room_state_never_exposes_credentials(self):
        room = self.make_room()
        room.agent_config = AgentConfig.from_payload(_payload())
        room.agent_sponsor_id = "p0"
        await app._emit_room_state(room)
        payload = self.emit.await_args.args[1]
        agent = payload["agent"]
        self.assertTrue(agent["supported"] and agent["enabled"] and agent["configured"])
        self.assertEqual(agent["sponsor_player_id"], "p0")
        self.assertEqual(agent["roles"], [
            {"name": "judge", "output": "structured", "required": True, "removable": False},
        ])
        self.assertNotIn(SECRET, json.dumps(payload))
        for key in ("api_key", "url", "model"):
            self.assertNotIn(key, agent)

    async def test_configure_binds_credentials_to_a_seat_and_refuses_others(self):
        room = self.make_room()
        result = await app.on_agent_configure("sid-0", {"config": _payload()})
        self.assertTrue(result["ok"])
        self.assertEqual(room.agent_sponsor_id, "p0")
        self.assertEqual(room.agent_config.api_key, SECRET)

        app.SESSIONS["sid-1"] = {"room_id": "room1", "player_id": "p1"}
        other = await app.on_agent_configure("sid-1", {"config": _payload(api_key="sk-other")})
        self.assertFalse(other["ok"])
        self.assertEqual(room.agent_config.api_key, SECRET)

        bad = await app.on_agent_configure(
            "sid-0", {"config": _payload(url="http://api.example.com/v1")})
        self.assertFalse(bad["ok"])
        self.assertIn("https", bad["message"])

    async def test_agent_turn_applies_output_and_replays_recorded_decisions(self):
        room = self.make_room()
        room.agent_config = AgentConfig.from_payload(_payload())
        with patch.object(app, "run_agent", return_value={"winner": "p0"}) as run:
            await app._maybe_run_agents(room)
            await room.agent_task
            self.assertTrue(room.game_state["judged"])
            self.assertEqual(room.game_state["winner"], "p0")
            self.assertEqual(run.call_count, 1)
            self.assertIn("judge:1", room.agent_sessions["judge"].decisions)
            self.assertIsNone(room.agent_blocked)

            # The same decision is replayed instead of asking the model again.
            room.game_state["judged"] = False
            await app._maybe_run_agents(room)
            await room.agent_task
            self.assertEqual(run.call_count, 1)
            self.assertEqual(room.game_state["winner"], "p0")

    async def test_stale_agent_output_is_discarded(self):
        room = self.make_room()
        room.agent_config = AgentConfig.from_payload(_payload())

        def slow_agent(*_args, **_kwargs):
            room.state_version += 1  # the game moved on while the model was thinking
            return {"winner": "p0"}

        with patch.object(app, "run_agent", side_effect=slow_agent):
            await app._maybe_run_agents(room)
            await room.agent_task
        self.assertFalse(room.game_state["judged"])
        self.assertEqual(room.agent_sessions["judge"].decisions, {})
        self.assertIsNone(room.agent_blocked)

    async def test_missing_credentials_block_once_and_gate_the_room(self):
        room = self.make_room()
        await app._maybe_run_agents(room)
        await room.agent_task
        self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.agent_blocked["kind"], "missing_config")
        self.assertTrue(room.agent_blocked["needs_config"])
        self.assertEqual(len(self.agent_error_emits()), 1)
        self.assertNotIn(SECRET, json.dumps(room.agent_blocked))

        await app.on_game_action("sid-0", {"action": {"type": "noop"}})
        self.send_error.assert_awaited_with("sid-0", app.AGENT_BLOCKED_MESSAGE)

        self.assertTrue(app._room_agent_busy(room))
        timer = GameTimer("tick", lambda _state: (0, None), lambda _state, _now: [{"type": "tick"}])
        app._schedule_game_timer(room, timer)
        self.assertEqual(room.timers, {})

    async def test_retry_resumes_and_reports_each_episode_once(self):
        room = self.make_room()
        room.agent_config = AgentConfig.from_payload(_payload())
        failure = AgentError("server", "boom", retryable=False)
        with patch.object(app, "run_agent", side_effect=failure):
            await app._maybe_run_agents(room)
            await room.agent_task
            self.assertEqual(room.agent_blocked["kind"], "server")
            self.assertTrue((await app.on_agent_retry("sid-0"))["ok"])
            await room.agent_task
            self.assertIsNotNone(room.agent_blocked)
        # One popup per episode, even though the retry failed too.
        self.assertEqual(len(self.agent_error_emits()), 1)

        with patch.object(app, "run_agent", return_value={"winner": "p1"}):
            await app.on_agent_retry("sid-0")
            await room.agent_task
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(room.game_state["winner"], "p1")

        # A later failure is a new episode and reports again.
        room.game_state.update(judged=False, turn=2)
        with patch.object(app, "run_agent", side_effect=failure):
            await app._maybe_run_agents(room)
            await room.agent_task
        self.assertEqual(len(self.agent_error_emits()), 2)

    async def test_no_agent_work_starts_when_nobody_is_online(self):
        room = self.make_room(online=False)
        room.agent_config = AgentConfig.from_payload(_payload())
        with patch.object(app, "run_agent") as run:
            await app._maybe_run_agents(room)
            self.assertIsNone(room.agent_task)
            run.assert_not_called()

            # A human comes back online, so the pending turn resumes.
            room.players[0].connected = True
            room.players[0].socket_id = "sid-0"
            app.SESSIONS["sid-0"] = {"room_id": "room1", "player_id": "p0"}
            await app._maybe_run_agents(room)
            await room.agent_task
            self.assertTrue(room.game_state["judged"])

    async def test_destroy_wipes_credentials_workspace_and_cancels_work(self):
        room = self.make_room(online=False)
        room.agent_config = AgentConfig.from_payload(_payload())
        room.agent_sponsor_id = "p0"
        room.agent_sessions["judge"] = AgentSession(role="judge")
        runtime.ensure_workspace("room1")
        workspace = os.path.join(self.workspace_root, "room1")
        self.assertTrue(os.path.isdir(workspace))

        async def never_finishes():
            await asyncio.sleep(60)

        room.agent_task = asyncio.create_task(never_finishes())
        await asyncio.sleep(0)
        app._destroy_room_agents(room)
        await asyncio.sleep(0)
        self.assertIsNone(room.agent_task)
        self.assertIsNone(room.agent_config)
        self.assertIsNone(room.agent_sponsor_id)
        self.assertEqual(room.agent_sessions, {})
        self.assertFalse(os.path.exists(workspace))

        await app.on_room_delete("sid-other", {"room_id": "room1"})
        self.assertNotIn("room1", app.ROOMS)

    async def test_cleanup_empty_destroys_agent_state(self):
        room = self.make_room(online=False)
        room.agent_config = AgentConfig.from_payload(_payload())
        await app.on_room_cleanup_empty("sid-other")
        self.assertNotIn("room1", app.ROOMS)
        self.assertIsNone(room.agent_config)

    async def test_save_keeps_credentials_out_and_load_copies_sessions(self):
        room = self.make_room()
        room.auto_save = True
        room.agent_config = AgentConfig.from_payload(_payload())
        session = AgentSession(role="judge")
        session.record("judge:1", 1, {"winner": "p0"})
        room.agent_sessions["judge"] = session
        app._save_room_state(room)

        save_path = app._get_latest_save_path("room1")
        with open(save_path, "r", encoding="utf-8") as handle:
            save_text = handle.read()
        self.assertNotIn(SECRET, save_text)
        self.assertEqual(json.loads(save_text)["agent"], {"enabled": True})

        session_path = os.path.join(self.data_dir, "room1", "agent_sessions", "judge.json")
        self.assertTrue(os.path.isfile(session_path))
        with open(session_path, "r", encoding="utf-8") as handle:
            self.assertNotIn(SECRET, handle.read())

        await app.on_room_load("sid-loader", {"source_room_id": "room1", "auto_save": True})
        new_room = next(item for item in app.ROOMS.values() if item.room_id != "room1")
        self.assertTrue(new_room.agent_enabled)
        self.assertTrue(new_room.agent_restored)
        self.assertIsNone(new_room.agent_config)
        self.assertIn("judge:1", new_room.agent_sessions["judge"].decisions)
        copied = os.path.join(self.data_dir, new_room.room_id, "agent_sessions", "judge.json")
        self.assertTrue(os.path.isfile(copied))

    async def test_restore_locks_credentials_to_the_restorer(self):
        room = self.make_room()
        room.auto_save = True
        room.agent_config = AgentConfig.from_payload(_payload())
        room.players.append(app.Player(
            player_id="p1", name="Bob", seat=1, socket_id=None,
            connected=True, seat_claimed=True, reconnect_token="tok-1",
        ))
        app._save_room_state(room)

        await app.on_room_load("sid-loader", {"source_room_id": "room1", "auto_save": True})
        new_room = next(item for item in app.ROOMS.values() if item.room_id != "room1")
        load_result = next(call.args[1] for call in self.emit.await_args_list
                           if call.args and call.args[0] == "room:load_result")
        token = load_result["agent_restore_token"]
        self.assertTrue(token)
        self.assertEqual(new_room.agent_restore_token, token)

        await app.on_room_claim_seat("sid-other", {"room_id": new_room.room_id, "seat": 1, "name": "Bob"})
        if new_room.agent_task:
            await new_room.agent_task
        refused = await app.on_agent_configure("sid-other", {"config": _payload(api_key="sk-other")})
        self.assertFalse(refused["ok"])
        self.assertIsNone(new_room.agent_config)

        await app.on_room_claim_seat("sid-loader", {"room_id": new_room.room_id, "seat": 0, "name": "Alice"})
        wrong = await app.on_agent_configure("sid-loader", {"config": _payload(), "restore_token": "nope"})
        self.assertFalse(wrong["ok"])
        accepted = await app.on_agent_configure("sid-loader", {"config": _payload(), "restore_token": token})
        self.assertTrue(accepted["ok"])
        self.assertEqual(new_room.agent_config.api_key, SECRET)
        self.assertEqual(new_room.agent_sponsor_id, "p0")

        await app._emit_room_state(new_room)
        state = [call.args[1] for call in self.emit.await_args_list
                 if call.args and call.args[0] == "room:state"][-1]
        self.assertTrue(state["agent"]["restore_locked"])
        self.assertNotIn(token, json.dumps(state))
        self.assertNotIn(SECRET, json.dumps(state))


    async def test_required_agent_cannot_be_removed(self):
        room = self.make_room()
        result = await app.on_agent_remove("sid-0")
        self.assertFalse(result["ok"])
        self.assertTrue(room.agent_enabled)


class OptionalAgentRoomTests(_AgentRoomTestCase):
    hooks = OPTIONAL_HOOKS

    async def test_remove_agent_applies_the_declared_fallback(self):
        room = self.make_room()
        room.agent_pending = AgentRequest(role="judge", key="judge:1", round=1, prompt="Judge")
        room.agent_blocked = {"role": "judge", "key": "judge:1", "kind": "missing_config",
                              "message": "missing", "needs_config": True}
        result = await app.on_agent_remove("sid-0")
        self.assertTrue(result["ok"])
        self.assertFalse(room.agent_enabled)
        self.assertIsNone(room.agent_blocked)
        self.assertIsNone(room.agent_config)
        self.assertEqual(room.game_state["verdict"], "rule-based verdict")


def _guarded_judge_apply(state, request, output):
    """Apply only when the request still matches the current turn."""
    if request.key != f"judge:{state['turn']}":
        return []
    return _judge_apply(state, request, output)


KEEP_RESULT_HOOKS = GameServerHooks(
    agent_roles=(JUDGE,),
    agent_rules="Demo rules",
    agent_request=_judge_request,
    agent_apply=_guarded_judge_apply,
    agent_keeps_result_on_state_change=True,
)


class ConcurrentAgentRoomTests(_AgentRoomTestCase):
    """Games whose humans and agent act at the same time opt into keeping results."""

    hooks = KEEP_RESULT_HOOKS

    async def test_result_survives_a_concurrent_state_change(self):
        room = self.make_room()
        room.agent_config = AgentConfig.from_payload(_payload())
        calls = {"count": 0}

        def slow_agent(*_args, **_kwargs):
            calls["count"] += 1
            if calls["count"] == 1:
                room.state_version += 1  # a human acted while the model was thinking
            return {"winner": "p0"}

        with patch.object(app, "run_agent", side_effect=slow_agent):
            await app._maybe_run_agents(room)
            await room.agent_task
        self.assertTrue(room.game_state["judged"])
        self.assertEqual(room.game_state["winner"], "p0")
        self.assertIn("judge:1", room.agent_sessions["judge"].decisions)
        self.assertIsNone(room.agent_blocked)

    async def test_game_drops_a_stale_result_and_the_driver_rearms(self):
        room = self.make_room()
        room.agent_config = AgentConfig.from_payload(_payload())
        calls = {"count": 0}

        def slow_agent(*_args, **_kwargs):
            calls["count"] += 1
            if calls["count"] == 1:
                room.state_version += 1
                room.game_state["turn"] = 2  # the game moved to another turn
            return {"winner": "p1"}

        with patch.object(app, "run_agent", side_effect=slow_agent) as run:
            await app._maybe_run_agents(room)
            await room.agent_task
            if room.agent_task and not room.agent_task.done():
                await room.agent_task
        self.assertTrue(room.game_state["judged"])
        self.assertEqual(room.game_state["turn"], 2)
        self.assertIn("judge:2", room.agent_sessions["judge"].decisions)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(run.call_count, 2)


def _picky_judge_apply(state, request, output):
    """Refuse a reply the game cannot use, like a strict agent_apply."""
    if not output.get("winner"):
        raise AgentError("invalid_output", "no winner")
    return _judge_apply(state, request, output)


PICKY_HOOKS = GameServerHooks(
    agent_roles=(JUDGE,),
    agent_rules="Demo rules",
    agent_request=_judge_request,
    agent_apply=_picky_judge_apply,
)


class RejectedDecisionTests(_AgentRoomTestCase):
    """A reply the game refuses must not be replayed when the player retries."""

    hooks = PICKY_HOOKS

    async def test_retry_after_a_refused_reply_asks_the_model_again(self):
        room = self.make_room()
        room.agent_config = AgentConfig.from_payload(_payload())
        with patch.object(app, "run_agent", return_value={"winner": ""}) as run:
            await app._maybe_run_agents(room)
            await room.agent_task
            self.assertEqual(run.call_count, 1)
            self.assertEqual(room.agent_blocked["kind"], "invalid_output")
            self.assertFalse(room.game_state["judged"])
            self.assertEqual(room.agent_sessions["judge"].decisions, {})

            # Retry asks the model again; a second bad reply parks the room
            # again but does not pop a second dialog.
            self.assertTrue((await app.on_agent_retry("sid-0"))["ok"])
            await room.agent_task
            self.assertEqual(run.call_count, 2)
            self.assertIsNotNone(room.agent_blocked)
            self.assertEqual(room.agent_sessions["judge"].decisions, {})
            self.assertEqual(len(self.agent_error_emits()), 1)

        with patch.object(app, "run_agent", return_value={"winner": "p1"}) as run:
            self.assertTrue((await app.on_agent_retry("sid-0"))["ok"])
            await room.agent_task
            self.assertEqual(run.call_count, 1)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(room.game_state["winner"], "p1")
        self.assertIn("judge:1", room.agent_sessions["judge"].decisions)
        self.assertEqual(len(self.agent_error_emits()), 1)

        # A later failure is a new episode and reports again.
        room.game_state.update(judged=False, turn=2)
        with patch.object(app, "run_agent", return_value={"winner": ""}):
            await app._maybe_run_agents(room)
            await room.agent_task
        self.assertEqual(room.agent_blocked["kind"], "invalid_output")
        self.assertEqual(len(self.agent_error_emits()), 2)


def _blocked_judge_request(state, players):
    if state.get("judged"):
        return None
    return AgentRequest(
        role="judge",
        key=f"judge:{state['turn']}",
        round=state["turn"],
        prompt="",
        context={"turn": state["turn"]},
        blocked={"kind": "sponsor_gate", "message": "The sponsor may not see this seat."},
    )


BLOCKED_HOOKS = GameServerHooks(
    agent_roles=(JUDGE,),
    agent_rules="Demo rules",
    agent_request=_blocked_judge_request,
    agent_apply=_judge_apply,
)


class BlockedRequestTests(_AgentRoomTestCase):
    """A request the game marks blocked parks the room before the model is called."""

    hooks = BLOCKED_HOOKS

    async def test_a_blocked_request_parks_without_calling_the_model(self):
        room = self.make_room()
        room.agent_config = AgentConfig.from_payload(_payload())
        with patch.object(app, "run_agent") as run:
            await app._maybe_run_agents(room)
            await room.agent_task
            run.assert_not_called()
            self.assertIsNotNone(room.agent_blocked)
            self.assertEqual(room.agent_blocked["kind"], "sponsor_gate")
            self.assertEqual(room.agent_blocked["message"], "The sponsor may not see this seat.")
            self.assertFalse(room.game_state["judged"])
            self.assertEqual(room.agent_sessions["judge"].decisions, {})
            self.assertEqual(len(self.agent_error_emits()), 1)

            # Retry parks again without asking the model or popping again.
            self.assertTrue((await app.on_agent_retry("sid-0"))["ok"])
            await room.agent_task
            run.assert_not_called()
            self.assertEqual(room.agent_blocked["kind"], "sponsor_gate")
            self.assertEqual(len(self.agent_error_emits()), 1)

    async def test_missing_credentials_win_over_a_blocked_request(self):
        room = self.make_room()
        await app._maybe_run_agents(room)
        await room.agent_task
        self.assertEqual(room.agent_blocked["kind"], "missing_config")
        self.assertTrue(room.agent_blocked["needs_config"])


class AgentHookDeclarationTests(unittest.TestCase):
    def test_invalid_agent_declarations_are_rejected(self):
        with self.assertRaises(TypeError):
            GameServerHooks(agent_roles=(object(),))
        with self.assertRaises(ValueError):
            GameServerHooks(agent_roles=(JUDGE, JUDGE))
        with self.assertRaises(TypeError):
            GameServerHooks(agent_request="not callable")
        with self.assertRaises(TypeError):
            GameServerHooks(agent_apply=123)
        hooks = GameServerHooks(agent_roles=[JUDGE], agent_request=lambda _state, _players: None)
        self.assertIsInstance(hooks.agent_roles, tuple)
        self.assertFalse(GameServerHooks().agent_keeps_result_on_state_change)
        self.assertTrue(
            GameServerHooks(agent_keeps_result_on_state_change=True).agent_keeps_result_on_state_change
        )


if __name__ == "__main__":
    unittest.main()
