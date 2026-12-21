"""Agent roles for Decrypto: sponsor-scoped visibility and rule-based fallback."""

import asyncio
import contextlib
import io
import json
import unittest
from unittest.mock import AsyncMock, patch

import app
from game import decrypto
from game.agent_runtime import AgentConfig, AgentError


def _players(white_bots=(), black_bots=()):
    bots = set(white_bots) | set(black_bots)
    seats = [("w1", 0), ("w2", 1), ("b1", 2), ("b2", 3)]
    return [
        {"player_id": pid, "seat": seat, "name": pid.upper(), "is_bot": pid in bots}
        for pid, seat in seats
    ]


def _guessing_state(round_no=1, white_bots=(), black_bots=()):
    """A round that is ready for guesses; clue words can never be keywords."""
    state = decrypto.DecryptoGame.init_game(None, _players(white_bots, black_bots))
    state["round"] = round_no
    state["phase"] = "guessing"
    for team_id, prefix in (("white", "clue-w"), ("black", "clue-b")):
        # Sentinels make any keyword leak in a prompt obvious.
        state["teams"][team_id]["keywords"] = [f"kw-{team_id}-{index}" for index in range(1, 5)]
        data = state["round_data"][team_id]
        data["code"] = [1, 2, 3]
        data["clues"] = [f"{prefix}-{index}" for index in (1, 2, 3)]
        data["clues_by"] = decrypto._current_encryptor(state, team_id)
    return state


def _request(state, sponsor_id):
    return decrypto.DecryptoGame.SERVER_HOOKS.agent_request(state, [], sponsor_id=sponsor_id)


def _strings(value):
    """Every string in a JSON-like value, keys included."""
    if isinstance(value, str):
        return {value}
    if isinstance(value, dict):
        found = set(value)
        for item in value.values():
            found |= _strings(item)
        return found
    if isinstance(value, (list, tuple)):
        found = set()
        for item in value:
            found |= _strings(item)
        return found
    return set()


async def _wait_until(predicate, timeout: float = 10.0) -> bool:
    loop = asyncio.get_running_loop()
    deadline = loop.time() + timeout
    while not predicate():
        if loop.time() > deadline:
            return False
        await asyncio.sleep(0.02)
    return True


class DecryptoAgentHookTests(unittest.TestCase):
    def test_roles_are_optional_and_removable(self):
        roles = decrypto.DecryptoGame.SERVER_HOOKS.agent_roles
        self.assertEqual([role.name for role in roles], ["decrypt", "intercept"])
        for role in roles:
            self.assertFalse(role.required)
            self.assertTrue(role.removable)
            self.assertEqual(role.output, "structured")
            self.assertIsNotNone(role.fallback)

    def test_no_agent_turn_outside_guessing(self):
        state = decrypto.DecryptoGame.init_game(None, _players(white_bots=("w2",)))
        self.assertEqual(state["phase"], "encryption")
        self.assertIsNone(_request(state, "w1"))
        state["phase"] = "round_end"
        self.assertIsNone(_request(state, "w1"))
        state = _guessing_state(white_bots=("w2",))
        state["game_over"] = True
        self.assertIsNone(_request(state, "w1"))

    def test_decrypt_is_offered_only_when_the_sponsor_shares_the_team(self):
        state = _guessing_state(round_no=1, white_bots=("w2",))
        request = _request(state, "w1")
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "decrypt")
        self.assertEqual(request.context["team"], "white")
        self.assertEqual(request.context["clues"], ["clue-w-1", "clue-w-2", "clue-w-3"])
        self.assertEqual(
            request.context["keywords"],
            {str(index + 1): word
             for index, word in enumerate(state["teams"]["white"]["keywords"])},
        )
        # The same bots offer no decrypt turn to a sponsor on the other team,
        # and round 1 has no interception to fall back on.
        self.assertIsNone(_request(state, "b1"))
        self.assertIsNone(_request(state, None))

    def test_decrypt_context_hides_opponent_keywords_and_the_code(self):
        state = _guessing_state(round_no=2, white_bots=("w2",))
        request = _request(state, "w1")
        self.assertEqual(request.role, "decrypt")
        strings = _strings(request.context)
        self.assertEqual(request.context["keywords"],
                         {"1": "kw-white-1", "2": "kw-white-2", "3": "kw-white-3", "4": "kw-white-4"})
        self.assertFalse(any("kw-black" in text for text in strings))
        self.assertNotIn("code", request.context)
        self.assertNotIn("current_code", request.context)

    def test_intercept_uses_public_information_only(self):
        state = _guessing_state(round_no=2, white_bots=("w2",))
        state["teams"]["black"]["history"].append(
            {"round": 1, "clues_by": "b1", "code": [4, 3, 2],
             "clues": ["past-1", "past-2", "past-3"]}
        )
        # Sponsor sits on black; the acting bot sits on white and intercepts black.
        request = _request(state, "b1")
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "intercept")
        self.assertEqual(request.context["team"], "white")
        self.assertEqual(request.context["target_team"], "black")
        self.assertEqual(request.context["clues"], ["clue-b-1", "clue-b-2", "clue-b-3"])
        self.assertEqual(request.context["past_rounds"][0]["code"], [4, 3, 2])
        blob = json.dumps(request.context, ensure_ascii=False)
        self.assertNotIn("kw-", blob)
        self.assertNotIn("code", request.context)

    def test_apply_records_the_bot_guess_and_resolves_the_round(self):
        state = _guessing_state(round_no=2, white_bots=("w2",), black_bots=("b1", "b2"))
        request = _request(state, "w1")
        self.assertEqual(request.role, "decrypt")
        events = decrypto._agent_apply(state, request, {"guess": [3, 2, 1], "reason": "ok"})
        self.assertEqual(events[0]["type"], "decrypto:decrypt_submitted")
        self.assertEqual(state["round_data"]["white"]["decrypt_guess"], [3, 2, 1])
        self.assertEqual(state["round_data"]["white"]["decrypt_by"], "w2")
        self.assertEqual(state["round_data"]["white"]["decrypt_source"], "agent")
        self.assertEqual(state["phase"], "guessing")

        request = _request(state, "w1")
        self.assertEqual(request.role, "intercept")
        events = decrypto._agent_apply(state, request, {"guess": [1, 2, 4], "reason": "ok"})
        self.assertEqual(events[0]["type"], "decrypto:intercept_submitted")
        self.assertEqual(state["round_data"]["black"]["intercept_guess"], [1, 2, 4])
        self.assertEqual(state["round_data"]["black"]["intercept_by"], "w2")
        self.assertEqual(state["round_data"]["black"]["intercept_source"], "agent")

        # Black's interception is public, so it stays an agent turn. Black's
        # decrypt needs black's keywords, so the built-in bot keeps it.
        request = _request(state, "w1")
        self.assertEqual(request.role, "intercept")
        self.assertEqual(request.context["team"], "black")
        decrypto._agent_apply(state, request, {"guess": [2, 1, 4], "reason": "ok"})
        self.assertEqual(state["round_data"]["white"]["intercept_guess"], [2, 1, 4])
        self.assertEqual(state["round_data"]["white"]["intercept_by"], "b1")
        self.assertEqual(state["round_data"]["white"]["intercept_source"], "agent")
        self.assertIsNone(_request(state, "w1"))
        self.assertIsNone(state["round_data"]["black"]["decrypt_guess"])

        _, error = decrypto.DecryptoGame.apply_action(
            state, "b2", {"type": "submit_decrypt", "guess": [1, 2, 3]})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_end")

    def test_fallback_uses_the_built_in_bot_strategy(self):
        state = _guessing_state(round_no=2, white_bots=("w2",))
        roles = {role.name: role for role in decrypto.DecryptoGame.SERVER_HOOKS.agent_roles}
        with patch.object(decrypto, "pick_decrypt_guess", return_value=[4, 3, 2]) as pick:
            output = roles["decrypt"].fallback(state, _request(state, "w1"))
        self.assertEqual(output["guess"], [4, 3, 2])
        self.assertTrue(output["reason"])
        pick.assert_called_once()

        with patch.object(decrypto, "pick_intercept_guess", return_value=[2, 4, 1]) as pick:
            output = roles["intercept"].fallback(state, _request(state, "b1"))
        self.assertEqual(output["guess"], [2, 4, 1])
        self.assertTrue(output["reason"])
        pick.assert_called_once()

    def test_unusable_agent_reply_falls_back_instead_of_stalling(self):
        state = _guessing_state(round_no=1, white_bots=("w2",))
        request = _request(state, "w1")
        with patch.object(decrypto, "pick_decrypt_guess", return_value=None):
            events = decrypto._agent_apply(state, request, {"guess": [1, 1, 1], "reason": "bad"})
        self.assertTrue(events)
        self.assertEqual(state["round_data"]["white"]["decrypt_guess"], [1, 2, 3])
        self.assertEqual(state["round_data"]["white"]["decrypt_by"], "w2")

    def test_builtin_fallback_is_not_reported_as_an_agent_decision(self):
        state = _guessing_state(round_no=1, white_bots=("w2",))
        roles = {role.name: role for role in decrypto.DecryptoGame.SERVER_HOOKS.agent_roles}
        request = _request(state, "w1")
        self.assertEqual(request.role, "decrypt")
        with patch.object(decrypto, "pick_decrypt_guess", return_value=[4, 3, 2]):
            output = roles["decrypt"].fallback(state, request)
            decrypto._agent_apply(state, request, output)
        self.assertEqual(state["round_data"]["white"]["decrypt_guess"], [4, 3, 2])
        self.assertEqual(state["round_data"]["white"]["decrypt_source"], "builtin")

    def test_diagnostics_label_agent_guesses_as_agent(self):
        state = _guessing_state(round_no=2, white_bots=("w2",))
        white = state["round_data"]["white"]
        white["decrypt_guess"] = [4, 3, 2]
        white["decrypt_by"] = "w2"
        white["decrypt_source"] = "agent"
        white["intercept_guess"] = [4, 3, 2]
        white["intercept_by"] = "w2"
        white["intercept_source"] = "agent"

        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            decrypto._apply_round_results(state)
        printed = buffer.getvalue()
        self.assertEqual(printed.count("(模式=Agent)"), 2)

        state = _guessing_state(round_no=2, white_bots=("w2",))
        white = state["round_data"]["white"]
        white["decrypt_guess"] = [4, 3, 2]
        white["decrypt_by"] = "w2"
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            decrypto._apply_round_results(state)
        self.assertNotIn("(模式=Agent)", buffer.getvalue())

    def test_decision_keys_change_with_round_and_game(self):
        state = _guessing_state(round_no=2, white_bots=("w2",))
        first = _request(state, "w1")
        state["round"] = 3
        self.assertNotEqual(first.key, _request(state, "w1").key)
        fresh = _guessing_state(round_no=2, white_bots=("w2",))
        self.assertNotEqual(first.key, _request(fresh, "w1").key)

    def test_apply_ignores_a_stale_decision(self):
        state = _guessing_state(round_no=2, white_bots=("w2",))
        request = _request(state, "w1")
        state["round"] = 3
        self.assertEqual(decrypto._agent_apply(state, request, {"guess": [1, 2, 3], "reason": "x"}), [])
        self.assertIsNone(state["round_data"]["white"]["decrypt_guess"])

    def test_reconnect_resumes_pending_bot_moves(self):
        self.assertTrue(decrypto.DecryptoGame.SERVER_HOOKS.run_bots_on_reconnect)

    def test_start_guard_blocks_an_unconfigured_room_agent(self):
        class FakeRoom:
            agent_enabled = True
            agent_config = None

        guard = decrypto.DecryptoGame.SERVER_HOOKS.start_guard
        self.assertIsNotNone(guard(FakeRoom(), "w1", {}, None))
        FakeRoom.agent_config = object()
        self.assertIsNone(guard(FakeRoom(), "w1", {}, None))
        FakeRoom.agent_enabled = False
        FakeRoom.agent_config = None
        self.assertIsNone(guard(FakeRoom(), "w1", {}, None))


class DecryptoAgentRoomTests(unittest.IsolatedAsyncioTestCase):
    def _room(self):
        players = _players(white_bots=("w2",), black_bots=("b1", "b2"))
        state = _guessing_state(round_no=2, white_bots=("w2",), black_bots=("b1", "b2"))
        room = app.Room(
            room_id="decrypto-agent-room",
            game_type="decrypto",
            status="in_game",
            state_version=1,
            game_state=state,
            players=[
                app.Player(
                    player_id=player["player_id"],
                    name=player["name"],
                    seat=player["seat"],
                    socket_id=None if player["is_bot"] else "sid-human",
                    connected=not player["is_bot"],
                    is_bot=player["is_bot"],
                )
                for player in players
            ],
            agent_enabled=True,
            agent_config=AgentConfig.from_payload(
                {"url": "https://api.example.com/v1", "api_key": "sk-test", "model": "demo"}),
            agent_sponsor_id="w1",
        )
        # The runner drops its result unless the room is still registered.
        app.ROOMS[room.room_id] = room
        self.addCleanup(app.ROOMS.pop, room.room_id, None)
        return room, state

    async def test_games_api_marks_decrypto_as_agent_capable(self):
        games = await app.api_list_games(compact=True)
        by_id = {item["game_id"]: item for item in games["games"]}
        self.assertTrue(by_id["decrypto"]["supports_agent"])

    async def test_room_agent_runs_bot_guesses_before_the_builtin_bot(self):
        room, state = self._room()
        calls = []

        def fake_run_agent(_config, role, _rules, request, **_kwargs):
            calls.append((role.name, request.key))
            return {"guess": [1, 2, 3], "reason": "test"}

        hooks = decrypto.DecryptoGame.SERVER_HOOKS
        with patch.object(app, "run_agent", side_effect=fake_run_agent), \
             patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_maybe_run_automata", new_callable=AsyncMock), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"):
            for _ in range(4):
                if app._room_agent_request(room, hooks) is None:
                    break
                await app._maybe_run_agents(room)
                await room.agent_task

        self.assertEqual([name for name, _ in calls], ["decrypt", "intercept", "intercept"])
        self.assertEqual(state["round_data"]["white"]["decrypt_guess"], [1, 2, 3])
        self.assertEqual(state["round_data"]["white"]["decrypt_by"], "w2")
        self.assertEqual(state["round_data"]["black"]["intercept_guess"], [1, 2, 3])
        self.assertEqual(state["round_data"]["white"]["intercept_guess"], [1, 2, 3])
        # Black's decrypt is not the sponsor's to see, so it stays with the bot.
        self.assertIsNone(state["round_data"]["black"]["decrypt_guess"])
        self.assertEqual(sorted(room.agent_sessions["decrypt"].decisions), [calls[0][1]])
        self.assertEqual(sorted(room.agent_sessions["intercept"].decisions),
                         sorted([calls[1][1], calls[2][1]]))

        with patch.object(decrypto, "pick_decrypt_guess", return_value=[1, 2, 3]), \
             patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_bot_progress", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"):
            await app._maybe_run_bots(room)
            while room.bot_running:
                await asyncio.sleep(0.01)

        self.assertEqual(state["round_data"]["black"]["decrypt_guess"], [1, 2, 3])
        self.assertEqual(state["phase"], "round_end")

    def _race_room(self):
        """Round 3 where only black's interception and black's decrypt are open."""
        players = _players(white_bots=("w2",), black_bots=("b2",))
        state = _guessing_state(round_no=3, white_bots=("w2",), black_bots=("b2",))
        white = state["round_data"]["white"]
        black = state["round_data"]["black"]
        white["decrypt_guess"] = [1, 2, 3]
        white["decrypt_by"] = "w2"
        white["decrypt_source"] = "agent"
        # White already intercepted black; black still owes an interception.
        black["intercept_guess"] = [4, 1, 3]
        black["intercept_by"] = "w2"
        black["intercept_source"] = "agent"
        room = app.Room(
            room_id="decrypto-agent-race",
            game_type="decrypto",
            status="in_game",
            state_version=1,
            game_state=state,
            players=[
                app.Player(
                    player_id=player["player_id"],
                    name=player["name"],
                    seat=player["seat"],
                    socket_id=None if player["is_bot"] else f"sid-{player['player_id']}",
                    connected=not player["is_bot"],
                    is_bot=player["is_bot"],
                )
                for player in players
            ],
            agent_enabled=True,
            agent_config=AgentConfig.from_payload(
                {"url": "https://api.example.com/v1", "api_key": "sk-test", "model": "demo"}),
            agent_sponsor_id="w1",
        )
        app.ROOMS[room.room_id] = room
        self.addCleanup(app.ROOMS.pop, room.room_id, None)
        return room, state

    async def test_discarded_agent_reply_hands_the_turn_back_to_bots(self):
        """A human may answer while the model is thinking.

        The late reply is dropped, and the built-in bot must still make the
        move the room is waiting for instead of leaving the round frozen.
        """
        room, state = self._race_room()
        white = state["round_data"]["white"]
        black = state["round_data"]["black"]
        hooks = decrypto.DecryptoGame.SERVER_HOOKS
        request = app._room_agent_request(room, hooks)
        self.assertIsNotNone(request)
        self.assertEqual((request.role, request.context["team"]), ("intercept", "black"))

        started = asyncio.Event()
        release = asyncio.Event()

        async def slow_model(_function, *_args, **_kwargs):
            started.set()
            await release.wait()
            return {"guess": [2, 4, 1], "reason": "late"}

        with patch.object(app, "run_in_threadpool", side_effect=slow_model), \
             patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_room_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_bot_progress", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"), \
             patch.object(decrypto, "pick_decrypt_guess", return_value=[2, 1, 3]):
            await app._maybe_run_agents(room)
            await asyncio.wait_for(started.wait(), 2)
            self.assertTrue(app._room_agent_busy(room))

            _, error = decrypto.DecryptoGame.apply_action(
                state, "b1", {"type": "submit_intercept", "guess": [4, 2, 1]})
            self.assertIsNone(error)
            room.state_version += 1
            # game:action ends with this call; the running Agent keeps bots out.
            await app._maybe_run_automata(room)
            self.assertIsNone(black["decrypt_guess"])

            release.set()
            await asyncio.wait_for(room.agent_task, 5)
            self.assertTrue(await _wait_until(lambda: not room.bot_running))

        self.assertEqual(white["intercept_guess"], [4, 2, 1])
        self.assertEqual(white["intercept_by"], "b1")
        self.assertEqual(black["decrypt_guess"], [2, 1, 3])
        self.assertEqual(black["decrypt_by"], "b2")
        self.assertEqual(state["phase"], "round_end")
        # The late reply must not be recorded as this round's decision.
        self.assertNotIn(request.key, room.agent_sessions["intercept"].decisions)

    async def test_error_on_a_stale_agent_request_does_not_block_the_room(self):
        """A model failure for a turn nobody waits on must not park the room."""
        room, state = self._race_room()
        black = state["round_data"]["black"]
        started = asyncio.Event()
        release = asyncio.Event()

        async def failing_model(_function, *_args, **_kwargs):
            started.set()
            await release.wait()
            raise AgentError("timeout", "model timed out", retryable=True)

        with patch.object(app, "run_in_threadpool", side_effect=failing_model), \
             patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_room_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_bot_progress", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"), \
             patch.object(decrypto, "pick_decrypt_guess", return_value=[2, 1, 3]):
            await app._maybe_run_agents(room)
            await asyncio.wait_for(started.wait(), 2)
            _, error = decrypto.DecryptoGame.apply_action(
                state, "b1", {"type": "submit_intercept", "guess": [4, 2, 1]})
            self.assertIsNone(error)
            room.state_version += 1
            await app._maybe_run_automata(room)

            release.set()
            await asyncio.wait_for(room.agent_task, 5)
            self.assertTrue(await _wait_until(lambda: not room.bot_running))

        self.assertIsNone(room.agent_blocked)
        self.assertEqual(black["decrypt_guess"], [2, 1, 3])

    async def test_reconnect_wakeup_runs_the_pending_bot_decrypt(self):
        """The frozen-room shape: only black's decrypt is open, no Agent turn is due."""
        room, state = self._race_room()
        black = state["round_data"]["black"]
        hooks = decrypto.DecryptoGame.SERVER_HOOKS
        _, error = decrypto.DecryptoGame.apply_action(
            state, "b1", {"type": "submit_intercept", "guess": [4, 2, 1]})
        self.assertIsNone(error)
        self.assertIsNone(app._room_agent_request(room, hooks))
        self.assertFalse(app._room_agent_busy(room))

        with patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_room_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_bot_progress", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"), \
             patch.object(decrypto, "pick_decrypt_guess", return_value=[2, 1, 3]):
            # What room:reconnect runs once the room is back in memory.
            await app._maybe_run_agents(room)
            if hooks.run_bots_on_reconnect:
                await app._maybe_run_bots(room)
            self.assertTrue(await _wait_until(lambda: not room.bot_running))

        self.assertEqual(black["decrypt_guess"], [2, 1, 3])
        self.assertEqual(black["decrypt_by"], "b2")


if __name__ == "__main__":
    unittest.main()
