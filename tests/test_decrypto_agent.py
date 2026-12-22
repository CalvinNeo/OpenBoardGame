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


def _encryption_state(white_bots=(), black_bots=(), *, white_encryptor=0, black_encryptor=0,
                      code=(1, 3, 2)):
    """An encryption-phase round with controllable encryptor seats."""
    state = decrypto.DecryptoGame.init_game(None, _players(white_bots, black_bots))
    state["teams"]["white"]["encryptor_index"] = white_encryptor
    state["teams"]["black"]["encryptor_index"] = black_encryptor
    for team_id, prefix in (("white", "kw-white"), ("black", "kw-black")):
        state["teams"][team_id]["keywords"] = [f"{prefix}-{index}" for index in range(1, 5)]
        state["round_data"][team_id]["code"] = list(code)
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
        self.assertEqual([role.name for role in roles], ["encrypt", "decrypt", "intercept"])
        for role in roles:
            self.assertFalse(role.required)
            self.assertTrue(role.removable)
            self.assertEqual(role.output, "structured")
            self.assertIsNotNone(role.fallback)

    def test_no_agent_turn_outside_a_bot_decision(self):
        # Encryption only asks the Agent when a bot writes the clues; here the
        # human w1 is white's encryptor, so there is nothing for the Agent.
        state = decrypto.DecryptoGame.init_game(None, _players(white_bots=("w2",)))
        self.assertEqual(state["phase"], "encryption")
        self.assertIsNone(_request(state, "w1"))
        state["phase"] = "round_end"
        self.assertIsNone(_request(state, "w1"))
        state = _guessing_state(white_bots=("w2",))
        state["game_over"] = True
        self.assertIsNone(_request(state, "w1"))

    def test_decrypt_is_offered_for_a_bot_teammate_on_either_team(self):
        state = _guessing_state(round_no=1, white_bots=("w2",), black_bots=("b2",))
        # Round 1 has no interception, so the first open bot decision is white's decode.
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
        # The sponsor only orders the queue; without one, teams go in seat order.
        self.assertEqual(_request(state, None).context["team"], "white")
        self.assertEqual(_request(state, "b1").context["team"], "black")
        # Once white's decode is in, black's bot teammate is the next Agent turn.
        decrypto._agent_apply(state, _request(state, "w1"), {"guess": [1, 2, 3], "reason": "ok"})
        request = _request(state, "w1")
        self.assertEqual((request.role, request.context["team"]), ("decrypt", "black"))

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
        # White's decode is already in, so its bot now intercepts black.
        state["round_data"]["white"]["decrypt_guess"] = [1, 2, 3]
        state["teams"]["black"]["history"].append(
            {"round": 1, "clues_by": "b1", "code": [4, 3, 2],
             "clues": ["past-1", "past-2", "past-3"]}
        )
        request = _request(state, "w1")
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

        # Every bot decision is an Agent turn: black's decode comes before its
        # interception, and the round resolves once both are in.
        request = _request(state, "w1")
        self.assertEqual((request.role, request.context["team"]), ("decrypt", "black"))
        decrypto._agent_apply(state, request, {"guess": [4, 3, 2], "reason": "ok"})
        self.assertEqual(state["round_data"]["black"]["decrypt_guess"], [4, 3, 2])
        self.assertEqual(state["round_data"]["black"]["decrypt_by"], "b2")
        self.assertEqual(state["round_data"]["black"]["decrypt_source"], "agent")

        request = _request(state, "w1")
        self.assertEqual(request.role, "intercept")
        self.assertEqual(request.context["team"], "black")
        decrypto._agent_apply(state, request, {"guess": [2, 1, 4], "reason": "ok"})
        self.assertEqual(state["round_data"]["white"]["intercept_guess"], [2, 1, 4])
        self.assertEqual(state["round_data"]["white"]["intercept_by"], "b1")
        self.assertEqual(state["round_data"]["white"]["intercept_source"], "agent")
        self.assertIsNone(_request(state, "w1"))
        self.assertEqual(state["phase"], "round_end")

    def test_fallback_uses_the_built_in_bot_strategy(self):
        state = _guessing_state(round_no=2, white_bots=("w2",))
        roles = {role.name: role for role in decrypto.DecryptoGame.SERVER_HOOKS.agent_roles}
        with patch.object(decrypto, "pick_decrypt_guess", return_value=[4, 3, 2]) as pick:
            output = roles["decrypt"].fallback(state, _request(state, "w1"))
        self.assertEqual(output["guess"], [4, 3, 2])
        self.assertTrue(output["reason"])
        pick.assert_called_once()

        # With white's decode in, its bot's interception is the next Agent turn.
        state["round_data"]["white"]["decrypt_guess"] = [1, 2, 3]
        request = _request(state, "w1")
        self.assertEqual((request.role, request.context["team"]), ("intercept", "white"))
        with patch.object(decrypto, "pick_intercept_guess", return_value=[2, 4, 1]) as pick:
            output = roles["intercept"].fallback(state, request)
        self.assertEqual(output["guess"], [2, 4, 1])
        self.assertTrue(output["reason"])
        pick.assert_called_once()

    def test_unusable_agent_reply_falls_back_without_the_word_vector_bot(self):
        state = _guessing_state(round_no=1, white_bots=("w2",))
        request = _request(state, "w1")
        with patch.object(decrypto, "pick_decrypt_guess") as builtin:
            events = decrypto._agent_apply(state, request, {"guess": [1, 1, 1], "reason": "bad"})
        builtin.assert_not_called()
        self.assertTrue(events)
        guess = state["round_data"]["white"]["decrypt_guess"]
        self.assertEqual(len(guess), 3)
        self.assertEqual(len(set(guess)), 3)
        self.assertTrue(all(1 <= number <= 4 for number in guess))
        self.assertEqual(state["round_data"]["white"]["decrypt_by"], "w2")
        self.assertEqual(state["round_data"]["white"]["decrypt_source"], "blind")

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

    def test_encrypt_is_offered_for_a_bot_encryptor_on_either_team(self):
        state = _encryption_state(white_bots=("w2",), black_bots=("b1", "b2"),
                                  white_encryptor=1, black_encryptor=0)
        request = _request(state, "w1")
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "encrypt")
        self.assertEqual(request.context["team"], "white")
        self.assertEqual(request.context["code"], [1, 3, 2])
        self.assertEqual(
            request.context["keywords"],
            {str(index + 1): word
             for index, word in enumerate(state["teams"]["white"]["keywords"])},
        )
        self.assertNotIn("kw-black", json.dumps(request.context, ensure_ascii=False))
        # The sponsor only orders the queue: black's bot encryptor is offered
        # too, and a room without a sponsor still gets both turns.
        self.assertEqual(_request(state, "b1").context["team"], "black")
        self.assertEqual(_request(state, None).context["team"], "white")
        decrypto._agent_apply(state, request, {
            "clues": ["alpha", "beta", "gamma"],
            "alternates": ["delta", "epsilon", "zeta"],
            "reason": "ok",
        })
        other = _request(state, "w1")
        self.assertEqual((other.role, other.context["team"]), ("encrypt", "black"))
        self.assertEqual(other.context["code"], [1, 3, 2])
        self.assertNotIn("kw-white", json.dumps(other.context, ensure_ascii=False))

    def test_encrypt_is_not_offered_when_a_human_writes_the_clues(self):
        state = _encryption_state(white_bots=("w2",), white_encryptor=0)
        self.assertIsNone(_request(state, "w1"))
        # A bot encryptor on the other team is still offered.
        state = _encryption_state(white_bots=("w2",), black_bots=("b1", "b2"),
                                  white_encryptor=0, black_encryptor=0)
        request = _request(state, "w1")
        self.assertEqual((request.role, request.context["team"]), ("encrypt", "black"))

    def test_encrypt_prompt_follows_clue_directness(self):
        state = _encryption_state(white_bots=("w2",), white_encryptor=1)
        for value, label in ((0.2, "subtle"), (0.5, "balanced"), (0.8, "obvious")):
            state["config"]["bot_clue_directness"] = value
            request = _request(state, "w1")
            self.assertEqual(request.context["directness_label"], label)
            self.assertEqual(request.context["clue_directness"], value)
            self.assertIn(f"直接度={label}", request.prompt)

    def test_encrypt_apply_records_the_agents_clues(self):
        state = _encryption_state(white_bots=("w2",), black_bots=("b1", "b2"),
                                  white_encryptor=1, black_encryptor=0)
        request = _request(state, "w1")
        events = decrypto._agent_apply(state, request, {
            "clues": ["alpha", "beta", "gamma"],
            "alternates": ["delta", "epsilon", "zeta"],
            "reason": "ok",
        })
        self.assertEqual(events, [{"type": "decrypto:clues_submitted", "payload": {"team": "white"}}])
        data = state["round_data"]["white"]
        self.assertEqual(data["clues"], ["alpha", "beta", "gamma"])
        self.assertEqual(data["clues_by"], "w2")
        self.assertEqual(data["clues_source"], "agent")
        self.assertEqual(state["teams"]["white"]["used_clues"], ["alpha", "beta", "gamma"])
        # Black's bot encryptor is the next Agent turn; the round stays in
        # encryption until it writes too.
        self.assertEqual(state["phase"], "encryption")
        request = _request(state, "w1")
        self.assertEqual((request.role, request.context["team"]), ("encrypt", "black"))
        decrypto._agent_apply(state, request, {
            "clues": ["x", "y", "z"],
            "alternates": ["p", "q", "r"],
            "reason": "ok",
        })
        self.assertEqual(state["round_data"]["black"]["clues"], ["x", "y", "z"])
        self.assertEqual(state["round_data"]["black"]["clues_by"], "b1")
        self.assertEqual(state["round_data"]["black"]["clues_source"], "agent")
        self.assertEqual(state["phase"], "guessing")

    def test_encrypt_prefers_the_alternate_before_a_card_word(self):
        state = _encryption_state(white_bots=("w2",), white_encryptor=1)
        state["teams"]["white"]["keywords"] = ["红酒", "电脑", "饺子", "盐"]
        request = _request(state, "w1")
        with patch.object(decrypto, "pick_encryptor_clues") as builtin:
            decrypto._agent_apply(state, request, {
                "clues": ["葡萄园", "电脑桌", "蒸笼"],
                "alternates": ["橡木桶", "屏幕", "平底锅"],
                "reason": "x",
            })
        builtin.assert_not_called()
        data = state["round_data"]["white"]
        self.assertEqual(data["clues"], ["葡萄园", "屏幕", "蒸笼"])
        self.assertEqual(data["clues_source"], "agent")

    def test_encrypt_repairs_illegal_slots_without_the_word_vector_bot(self):
        state = _encryption_state(white_bots=("w2",), white_encryptor=1)
        keywords = ["红酒", "电脑", "饺子", "盐"]
        state["teams"]["white"]["keywords"] = list(keywords)
        state["teams"]["white"]["used_clues"] = ["蒸笼"]
        request = _request(state, "w1")
        with patch.object(decrypto, "pick_encryptor_clues") as builtin:
            events = decrypto._agent_apply(state, request, {
                "clues": ["葡萄园", "红色", "蒸笼"],
                "alternates": ["橡木桶", "红木", "蒸笼"],
                "reason": "x",
            })
        builtin.assert_not_called()
        self.assertTrue(events)
        data = state["round_data"]["white"]
        self.assertEqual(data["clues_source"], "agent_repaired")
        self.assertEqual(data["clues"][0], "葡萄园")
        self.assertEqual(len(data["clues"]), 3)
        self.assertEqual(len(set(data["clues"])), 3)
        for clue in data["clues"]:
            self.assertTrue(decrypto._agent_clue_is_legal(clue, keywords, {"蒸笼"}, set()))

    def test_public_view_exposes_the_clue_source_only_once_clues_are_public(self):
        state = _encryption_state(white_bots=("w2",), white_encryptor=1)
        request = _request(state, "w1")
        decrypto._agent_apply(state, request, {
            "clues": ["alpha", "beta", "gamma"],
            "alternates": ["delta", "epsilon", "zeta"],
            "reason": "ok",
        })
        # Clues stay hidden while the round is still in encryption.
        view = decrypto.DecryptoGame.get_public_view(state, "w1")
        self.assertIsNone(view["teams"]["white"]["clues_source"])
        state["round_data"]["black"]["clues"] = ["x", "y", "z"]
        state["phase"] = "guessing"
        view = decrypto.DecryptoGame.get_public_view(state, "w1")
        self.assertEqual(view["teams"]["white"]["clues_source"], "agent")

    def test_encrypt_fallback_uses_the_built_in_bot(self):
        state = _encryption_state(white_bots=("w2",), white_encryptor=1)
        roles = {role.name: role for role in decrypto.DecryptoGame.SERVER_HOOKS.agent_roles}
        request = _request(state, "w1")
        with patch.object(decrypto, "pick_encryptor_clues", return_value=["a", "b", "c"]) as pick:
            output = roles["encrypt"].fallback(state, request)
            events = decrypto._agent_apply(state, request, output)
        pick.assert_called_once()
        self.assertTrue(events)
        self.assertEqual(state["round_data"]["white"]["clues"], ["a", "b", "c"])
        self.assertEqual(state["round_data"]["white"]["clues_source"], "builtin")

    def test_encrypt_apply_ignores_a_stale_decision(self):
        state = _encryption_state(white_bots=("w2",), white_encryptor=1)
        request = _request(state, "w1")
        state["round"] = 2
        self.assertEqual(decrypto._agent_apply(state, request, {
            "clues": ["a", "b", "c"], "alternates": ["d", "e", "f"], "reason": "x"}), [])
        self.assertIsNone(state["round_data"]["white"]["clues"])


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

    async def test_room_agent_runs_every_bot_guess_before_the_builtin_bot(self):
        room, state = self._room()
        calls = []

        def fake_run_agent(_config, role, _rules, request, **_kwargs):
            calls.append((role.name, request.key))
            return {"guess": [1, 2, 3], "reason": "test"}

        hooks = decrypto.DecryptoGame.SERVER_HOOKS
        with patch.object(app, "run_agent", side_effect=fake_run_agent), \
             patch.object(decrypto, "pick_decrypt_guess") as builtin_decrypt, \
             patch.object(decrypto, "pick_intercept_guess") as builtin_intercept, \
             patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_maybe_run_automata", new_callable=AsyncMock), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"):
            for _ in range(5):
                if app._room_agent_request(room, hooks) is None:
                    break
                await app._maybe_run_agents(room)
                await room.agent_task
            builtin_decrypt.assert_not_called()
            builtin_intercept.assert_not_called()

        self.assertEqual([name for name, _ in calls],
                         ["decrypt", "intercept", "decrypt", "intercept"])
        self.assertEqual(state["round_data"]["white"]["decrypt_guess"], [1, 2, 3])
        self.assertEqual(state["round_data"]["white"]["decrypt_by"], "w2")
        self.assertEqual(state["round_data"]["white"]["decrypt_source"], "agent")
        self.assertEqual(state["round_data"]["black"]["decrypt_guess"], [1, 2, 3])
        self.assertEqual(state["round_data"]["black"]["decrypt_by"], "b2")
        self.assertEqual(state["round_data"]["black"]["decrypt_source"], "agent")
        self.assertEqual(state["round_data"]["black"]["intercept_guess"], [1, 2, 3])
        self.assertEqual(state["round_data"]["white"]["intercept_guess"], [1, 2, 3])
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(sorted(room.agent_sessions["decrypt"].decisions),
                         sorted([calls[0][1], calls[2][1]]))
        self.assertEqual(sorted(room.agent_sessions["intercept"].decisions),
                         sorted([calls[1][1], calls[3][1]]))

    async def test_room_agent_writes_both_teams_clues_without_the_builtin_bot(self):
        players = _players(white_bots=("w2",), black_bots=("b1", "b2"))
        state = _encryption_state(white_bots=("w2",), black_bots=("b1", "b2"),
                                  white_encryptor=1, black_encryptor=0)
        room = app.Room(
            room_id="decrypto-agent-encrypt",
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
        app.ROOMS[room.room_id] = room
        self.addCleanup(app.ROOMS.pop, room.room_id, None)

        calls = []

        def fake_run_agent(_config, role, _rules, request, **_kwargs):
            team = request.context["team"]
            calls.append((role.name, request.key, team))
            if role.name == "encrypt":
                return {"clues": [f"{team}-clue-{index}" for index in (1, 2, 3)],
                        "alternates": [f"{team}-alt-{index}" for index in (1, 2, 3)],
                        "reason": "test"}
            return {"guess": [1, 2, 3], "reason": "test"}

        hooks = decrypto.DecryptoGame.SERVER_HOOKS
        with patch.object(app, "run_agent", side_effect=fake_run_agent), \
             patch.object(decrypto, "pick_encryptor_clues") as builtin, \
             patch.object(decrypto, "pick_decrypt_guess") as builtin_decrypt, \
             patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_maybe_run_automata", new_callable=AsyncMock), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"):
            self.assertTrue(app._room_agent_busy(room))
            for _ in range(6):
                if app._room_agent_request(room, hooks) is None:
                    break
                await app._maybe_run_agents(room)
                await room.agent_task
        builtin.assert_not_called()
        builtin_decrypt.assert_not_called()
        # Both teams' clues come from the Agent, and the round's next bot
        # decision (black's decode) stays an Agent turn; white's decode is the
        # human seat's, so the round waits in guessing.
        self.assertEqual([(name, team) for name, _, team in calls],
                         [("encrypt", "white"), ("encrypt", "black"), ("decrypt", "black")])
        self.assertEqual(state["round_data"]["white"]["clues"],
                         ["white-clue-1", "white-clue-2", "white-clue-3"])
        self.assertEqual(state["round_data"]["white"]["clues_by"], "w2")
        self.assertEqual(state["round_data"]["white"]["clues_source"], "agent")
        self.assertEqual(state["round_data"]["black"]["clues"],
                         ["black-clue-1", "black-clue-2", "black-clue-3"])
        self.assertEqual(state["round_data"]["black"]["clues_by"], "b1")
        self.assertEqual(state["round_data"]["black"]["clues_source"], "agent")
        self.assertEqual(state["round_data"]["black"]["decrypt_guess"], [1, 2, 3])
        self.assertEqual(state["round_data"]["black"]["decrypt_by"], "b2")
        self.assertEqual(state["round_data"]["black"]["decrypt_source"], "agent")
        self.assertIsNone(state["round_data"]["white"]["decrypt_guess"])
        self.assertEqual(state["phase"], "guessing")
        self.assertEqual(sorted(room.agent_sessions["encrypt"].decisions),
                         sorted(key for name, key, _ in calls if name == "encrypt"))

    def _race_room(self):
        """Round 3 with white's interception and black's decode still open."""
        players = _players(white_bots=("w2",), black_bots=("b2",))
        state = _guessing_state(round_no=3, white_bots=("w2",), black_bots=("b2",))
        white = state["round_data"]["white"]
        black = state["round_data"]["black"]
        white["decrypt_guess"] = [1, 2, 3]
        white["decrypt_by"] = "w2"
        white["decrypt_source"] = "agent"
        # Black already intercepted white; white still owes an interception
        # and black still owes its decode.
        white["intercept_guess"] = [4, 1, 3]
        white["intercept_by"] = "b2"
        white["intercept_source"] = "agent"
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

    async def test_discarded_agent_reply_lets_the_next_agent_turn_run(self):
        """A human may answer while the model is thinking.

        The late reply is dropped, and the next decision the room waits for
        must still be scheduled instead of leaving the round frozen.
        """
        room, state = self._race_room()
        black = state["round_data"]["black"]
        hooks = decrypto.DecryptoGame.SERVER_HOOKS
        request = app._room_agent_request(room, hooks)
        self.assertIsNotNone(request)
        self.assertEqual((request.role, request.context["team"]), ("intercept", "white"))

        started = asyncio.Event()
        release = asyncio.Event()

        async def model(_function, *args, **_kwargs):
            role = args[1]
            if role.name == "intercept":
                started.set()
                await release.wait()
                return {"guess": [2, 4, 1], "reason": "late"}
            return {"guess": [3, 1, 4], "reason": "next"}

        with patch.object(app, "run_in_threadpool", side_effect=model), \
             patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_room_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_bot_progress", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"):
            await app._maybe_run_agents(room)
            await asyncio.wait_for(started.wait(), 2)
            self.assertTrue(app._room_agent_busy(room))

            # The human on white answers the same interception first.
            _, error = decrypto.DecryptoGame.apply_action(
                state, "w1", {"type": "submit_intercept", "guess": [4, 2, 1]})
            self.assertIsNone(error)
            room.state_version += 1
            # game:action ends with this call; the running Agent keeps bots out.
            await app._maybe_run_automata(room)
            self.assertIsNone(black["decrypt_guess"])

            release.set()
            self.assertTrue(await _wait_until(lambda: black["decrypt_guess"] is not None))

        # White's interception is stored in black's round data.
        self.assertEqual(black["intercept_guess"], [4, 2, 1])
        self.assertEqual(black["intercept_by"], "w1")
        self.assertEqual(black["decrypt_guess"], [3, 1, 4])
        self.assertEqual(black["decrypt_by"], "b2")
        self.assertEqual(black["decrypt_source"], "agent")
        self.assertEqual(state["phase"], "round_end")
        # The late reply must not be recorded as this round's decision.
        self.assertNotIn(request.key, room.agent_sessions["intercept"].decisions)

    async def test_error_on_a_stale_agent_request_does_not_block_the_room(self):
        """A model failure for a turn nobody waits on must not park the room."""
        room, state = self._race_room()
        black = state["round_data"]["black"]
        started = asyncio.Event()
        release = asyncio.Event()

        async def model(_function, *args, **_kwargs):
            role = args[1]
            if role.name == "intercept":
                started.set()
                await release.wait()
                raise AgentError("timeout", "model timed out", retryable=True)
            return {"guess": [3, 1, 4], "reason": "next"}

        with patch.object(app, "run_in_threadpool", side_effect=model), \
             patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_room_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_bot_progress", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"):
            await app._maybe_run_agents(room)
            await asyncio.wait_for(started.wait(), 2)
            _, error = decrypto.DecryptoGame.apply_action(
                state, "w1", {"type": "submit_intercept", "guess": [4, 2, 1]})
            self.assertIsNone(error)
            room.state_version += 1
            await app._maybe_run_automata(room)

            release.set()
            self.assertTrue(await _wait_until(lambda: black["decrypt_guess"] is not None))

        self.assertIsNone(room.agent_blocked)
        self.assertEqual(black["decrypt_guess"], [3, 1, 4])
        self.assertEqual(black["decrypt_source"], "agent")

    async def test_reconnect_wakeup_resumes_the_pending_agent_decrypt(self):
        """The frozen-room shape: only black's decode is open, and it is an Agent turn."""
        room, state = self._race_room()
        black = state["round_data"]["black"]
        hooks = decrypto.DecryptoGame.SERVER_HOOKS
        _, error = decrypto.DecryptoGame.apply_action(
            state, "w1", {"type": "submit_intercept", "guess": [4, 2, 1]})
        self.assertIsNone(error)
        request = app._room_agent_request(room, hooks)
        self.assertEqual((request.role, request.context["team"]), ("decrypt", "black"))
        self.assertTrue(app._room_agent_busy(room))

        def fake_run_agent(_config, role, _rules, _request, **_kwargs):
            self.assertEqual(role.name, "decrypt")
            return {"guess": [3, 1, 4], "reason": "resumed"}

        with patch.object(app, "run_agent", side_effect=fake_run_agent), \
             patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_room_state", new_callable=AsyncMock), \
             patch.object(app, "_emit_bot_progress", new_callable=AsyncMock), \
             patch.object(app, "_save_room_state"), \
             patch.object(app, "_sync_game_over_status", new_callable=AsyncMock), \
             patch.object(app, "_schedule_game_timers"):
            # What room:reconnect runs once the room is back in memory.
            await app._maybe_run_agents(room)
            if hooks.run_bots_on_reconnect:
                await app._maybe_run_bots(room)
            self.assertTrue(await _wait_until(lambda: black["decrypt_guess"] is not None))

        self.assertEqual(black["decrypt_guess"], [3, 1, 4])
        self.assertEqual(black["decrypt_by"], "b2")
        self.assertEqual(black["decrypt_source"], "agent")

if __name__ == "__main__":
    unittest.main()
