import json
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch

import app
from game.agent_runtime import AgentError
from game.dare_words import BLOCKED_CHARACTERS, DECK_SIZES, EXTRA_DECK_CHARACTERS, DareWordsGame as Game
from tests.test_room_session import DummySio


_AGENT_PAYLOAD = {
    "url": "https://api.example.com/v1",
    "api_key": "sk-dare-words-secret",
    "model": "demo-model",
}


def action(room, kind, **fields):
    state = room.game_state
    return {"type": kind, "game_token": state["game_token"], "window_id": state["window_id"], **fields}


class DareWordsRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def make_room(self, count=3, start=True, config=None):
        await app.on_room_create("s0", {"name": "Alice", "game_type": "dare_words", "config": {}})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        for index in range(1, count):
            await app.on_room_join(f"s{index}", {"room_id": room.room_id, "name": f"Player {index + 1}"})
        for player in room.players:
            player.ready = True
        if start:
            await app.on_room_start("s0", {"config": config or {}})
            self.assertEqual(room.status, "in_game")
        return room

    def views(self, event="game:state"):
        return [emit["payload"]["view"] for emit in app.sio.emits if emit["event"] == event]

    async def test_catalog_entry(self):
        row = next(row for row in await app.api_list_games() if row["game_id"] == "dare_words")
        self.assertEqual(row["name_zh"], "胆敢造词")
        self.assertEqual(row["name"], "Dare to Make Words")
        self.assertEqual(row["player_counts"], list(range(2, 9)))
        self.assertEqual((row["min_players"], row["max_players"]), (2, 8))
        self.assertEqual({tag["id"] for tag in row["tags"]}, {"filler", "creative", "language"})

    async def test_start_applies_deck_config(self):
        room = await self.make_room(config={"deck_size": "short"})
        self.assertEqual(room.game_state["config"],
                         {"deck_size": "short", "min_chars": 3, "judge_mode": "vote"})
        self.assertEqual(len(room.game_state["deck"]), 60)
        await app._emit_room_state(room)
        payload = app.sio.emits[-1]["payload"]
        self.assertEqual(payload["game_config"],
                         {"deck_size": "short", "min_chars": 3, "judge_mode": "vote"})
        self.assertEqual(list(payload["player_counts"]), list(range(2, 9)))

        room = await self.make_room(start=False, config=None)
        await app.on_room_start("s0", {"config": {"deck_size": "huge"}})
        self.assertEqual(room.status, "lobby")
        self.assertIsNone(room.game_state)
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")

    async def test_start_draws_expansion_characters_without_exposing_the_deck(self):
        for deck_size in DECK_SIZES:
            with self.subTest(deck_size=deck_size):
                with patch("game.dare_words.random.shuffle", new=lambda sequence: sequence.reverse()):
                    room = await self.make_room(config={"deck_size": deck_size})
                self.assertEqual(len(room.game_state["deck"]), DECK_SIZES[deck_size])
                self.assertTrue(set(room.game_state["deck"]).isdisjoint(BLOCKED_CHARACTERS))
                self.assertIn(room.game_state["deck"][0], EXTRA_DECK_CHARACTERS)
                app.sio.emits.clear()
                await app.on_game_action("s0", {"action": action(room, "flip")})
                views = self.views()
                self.assertEqual(len(views), len(room.players))
                for view in views:
                    self.assertIn(view["row"][0]["char"], EXTRA_DECK_CHARACTERS)
                    self.assertEqual(view["deck_total"], None if deck_size == "endless" else DECK_SIZES[deck_size])
                    self.assertEqual(view["deck_remaining"], DECK_SIZES[deck_size] - 1)
                    self.assertNotIn("deck", view)
                    self.assertNotIn("initial_deck", view)

    async def test_endless_refill_reconnect_finish_and_replay(self):
        room = await self.make_room(config={"deck_size": "endless"})
        for _ in range(101):
            seat = next(index for index, player in enumerate(room.players)
                        if player.player_id == room.game_state["flipper"])
            await app.on_game_action(f"s{seat}", {"action": action(room, "flip")})
        self.assertEqual(room.game_state["flips"], 101)
        self.assertEqual(len(room.game_state["deck"]), 99)
        room.game_state = Game.deserialize(Game.serialize(room.game_state))
        app.sio.emits.clear()
        await app.on_room_reconnect("s1", {
            "room_id": room.room_id,
            "player_id": room.players[1].player_id,
            "reconnect_token": room.players[1].reconnect_token,
        })
        view = self.views()[-1]
        self.assertEqual(view["deck_size"], "endless")
        self.assertIsNone(view["deck_total"])
        self.assertEqual(view["flips"], 101)
        self.assertIn("finish_game", view["legal_actions"])
        await app.on_game_action("s1", {"action": action(room, "finish_game")})
        self.assertTrue(room.game_state["game_over"])
        await app.on_game_action("s1", {"action": action(room, "play_again")})
        self.assertFalse(room.game_state["game_over"])
        self.assertEqual(room.game_state["deck_size"], "endless")
        self.assertEqual(room.game_state["flips"], 0)

    async def test_start_applies_the_phrase_minimum(self):
        room = await self.make_room(config={"min_chars": 5})
        self.assertEqual(room.game_state["min_chars"], 5)
        self.assertEqual(room.game_state["config"],
                         {"deck_size": "full", "min_chars": 5, "judge_mode": "vote"})

        def flipper_session():
            seat = next(index for index, player in enumerate(room.players)
                        if player.player_id == room.game_state["flipper"])
            return f"s{seat}"

        for _ in range(4):
            await app.on_game_action(flipper_session(), {"action": action(room, "flip")})
        self.assertEqual(len(room.game_state["row"]), 4)
        for view in self.views()[-3:]:
            self.assertEqual(view["min_chars"], 5)
            self.assertNotIn("claim", view["legal_actions"])

        await app.on_game_action(flipper_session(), {"action": action(room, "flip")})
        self.assertEqual(len(room.game_state["row"]), 5)
        for view in self.views()[-3:]:
            self.assertIn("claim", view["legal_actions"])

        short_phrase = "".join(card["char"] for card in room.game_state["row"][:4])
        app.sio.emits.clear()
        await app.on_game_action("s0", {"action": action(room, "claim", phrase=short_phrase)})
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")
        self.assertEqual(room.game_state["phase"], "flipping")

        phrase = "".join(card["char"] for card in room.game_state["row"])
        await app.on_game_action("s0", {"action": action(room, "claim", phrase=phrase)})
        self.assertEqual(room.game_state["phase"], "voting")
        self.assertEqual(len(room.game_state["claim"]["card_ids"]), 5)

        room = await self.make_room(start=False, config=None)
        await app.on_room_start("s0", {"config": {"min_chars": 6}})
        self.assertEqual(room.status, "lobby")
        self.assertIsNone(room.game_state)
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")

    async def test_table_flow_broadcasts_per_player_views(self):
        room = await self.make_room()
        app.sio.emits.clear()
        await app.on_game_action("s0", {"action": action(room, "flip")})
        self.assertEqual(len(room.game_state["row"]), 1)
        views = self.views()
        self.assertEqual(len(views), 3)
        self.assertEqual({view["you"] for view in views}, {player.player_id for player in room.players})
        for view in views:
            self.assertEqual(view["row"], room.game_state["row"])
            self.assertEqual(view["phase"], "flipping")

        await app.on_game_action("s1", {"action": action(room, "flip")})
        await app.on_game_action("s2", {"action": action(room, "flip")})
        row = [card["char"] for card in room.game_state["row"]]
        phrase = "".join(row[:3])
        app.sio.emits.clear()
        await app.on_game_action("s0", {"action": action(room, "claim", phrase=phrase)})
        self.assertEqual(room.game_state["phase"], "voting")
        for view in self.views():
            self.assertEqual(view["claim"]["phrase"], phrase)
            self.assertEqual(view["claim"]["votes_cast"], 0)
            self.assertNotIn("votes", view["claim"])

        await app.on_game_action("s1", {"action": action(room, "vote", accept=True)})
        await app.on_game_action("s2", {"action": action(room, "vote", accept=True)})
        self.assertEqual(room.game_state["phase"], "reveal")
        claimer = room.players[0].player_id
        self.assertEqual(room.game_state["players"][claimer]["score"], 3)
        self.assertEqual(room.game_state["row"], [])
        for view in self.views()[-3:]:
            self.assertIsNone(view["claim"])
            self.assertEqual(sorted(view["last_result"]["votes"].values()), [True, True])
            self.assertTrue(view["last_result"]["accepted"])

    async def test_illegal_actions_are_reported_without_state_change(self):
        room = await self.make_room()
        before = len(room.game_state["row"])
        app.sio.emits.clear()
        await app.on_game_action("s1", {"action": action(room, "flip")})
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")
        self.assertEqual(len(room.game_state["row"]), before)
        await app.on_game_action("s0", {"action": action(room, "claim", phrase="的的的")})
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")
        self.assertEqual(room.game_state["phase"], "flipping")

    async def test_bot_takes_the_next_flip(self):
        room = await self.make_room(count=2, start=False)
        await app.on_room_add_bot("s0", {"room_id": room.room_id})
        self.assertEqual(len(room.players), 3)
        self.assertTrue(room.players[-1].is_bot)
        for player in room.players:
            player.ready = True
        runners = []
        with patch.object(app.asyncio, "create_task", side_effect=runners.append):
            await app.on_room_start("s0", {"config": {}})
            self.assertEqual(room.status, "in_game")
            await app.on_game_action("s0", {"action": action(room, "flip")})
            self.assertEqual(room.game_state["flipper"], room.players[1].player_id)
            await app.on_game_action("s1", {"action": action(room, "flip")})
            self.assertEqual(room.game_state["flipper"], room.players[2].player_id)
            self.assertEqual(len(room.game_state["row"]), 2)
        self.assertTrue(runners, "bot runner was not scheduled")
        for runner in runners:
            await runner
        self.assertGreaterEqual(len(room.game_state["row"]), 3)
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["flipper"], room.players[0].player_id)

    async def test_reconnect_replays_the_current_view(self):
        room = await self.make_room()
        await app.on_game_action("s0", {"action": action(room, "flip")})
        app.sio.emits.clear()
        await app.on_room_reconnect("s1", {
            "room_id": room.room_id,
            "player_id": room.players[1].player_id,
            "reconnect_token": room.players[1].reconnect_token,
        })
        states = [emit for emit in app.sio.emits
                  if emit["event"] == "game:state" and emit["to"] == "s1"]
        self.assertTrue(states)
        self.assertEqual(states[-1]["payload"]["view"]["row"], room.game_state["row"])
        self.assertEqual(states[-1]["payload"]["view"]["you"], room.players[1].player_id)

    # --- Agent judge --------------------------------------------------------

    async def start_agent_room(self, count=3):
        room = await self.make_room(count=count, start=False)
        enabled = await app.on_agent_enable("s0", {"room_id": room.room_id, "enabled": True})
        self.assertTrue(enabled["ok"], enabled)
        configured = await app.on_agent_configure("s0", {"config": dict(_AGENT_PAYLOAD)})
        self.assertTrue(configured["ok"], configured)
        await app.on_room_start("s0", {"config": {"judge_mode": "agent"}})
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["judge_mode"], "agent")
        return room

    async def flip_until_claimable(self, room, minimum=3):
        while len(room.game_state["row"]) < minimum:
            seat = next(index for index, player in enumerate(room.players)
                        if player.player_id == room.game_state["flipper"])
            await app.on_game_action(f"s{seat}", {"action": action(room, "flip")})

    async def test_catalog_flags_agent_support(self):
        row = next(row for row in await app.api_list_games() if row["game_id"] == "dare_words")
        self.assertTrue(row["supports_agent"])

    async def test_agent_can_be_turned_on_and_off_in_the_lobby(self):
        room = await self.make_room(count=2, start=False)
        self.assertFalse(room.agent_enabled)
        enabled = await app.on_agent_enable("s0", {"room_id": room.room_id, "enabled": True})
        self.assertTrue(enabled["ok"])
        self.assertTrue(room.agent_enabled)
        configured = await app.on_agent_configure("s0", {"config": dict(_AGENT_PAYLOAD)})
        self.assertTrue(configured["ok"])
        self.assertIsNotNone(room.agent_config)

        disabled = await app.on_agent_enable("s0", {"room_id": room.room_id, "enabled": False})
        self.assertTrue(disabled["ok"])
        self.assertFalse(room.agent_enabled)
        self.assertIsNone(room.agent_config)

        started = await self.make_room(count=2, start=True)
        late = await app.on_agent_enable("s0", {"room_id": started.room_id, "enabled": True})
        self.assertFalse(late["ok"])
        self.assertFalse(started.agent_enabled)

    async def test_agent_mode_start_requires_a_configured_agent(self):
        room = await self.make_room(count=2, start=False)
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

    async def test_agent_judges_a_claim_without_leaking_credentials(self):
        room = await self.start_agent_room()
        await self.flip_until_claimable(room)
        phrase = "".join(card["char"] for card in room.game_state["row"][:3])
        with patch.object(app, "run_agent",
                          return_value={"valid": True, "reason": "读得通的短语。"}) as run:
            await app.on_game_action("s1", {"action": action(room, "claim", phrase=phrase)})
            self.assertEqual(room.game_state["phase"], "judging")
            self.assertIsNotNone(room.agent_task)
            await room.agent_task
        self.assertEqual(run.call_count, 1)
        self.assertEqual(room.game_state["phase"], "reveal")
        claimer = room.players[1].player_id
        self.assertEqual(room.game_state["players"][claimer]["score"], 3)
        result = room.game_state["last_result"]
        self.assertEqual((result["judge"], result["accepted"], result["reason"]),
                         ("agent", True, "读得通的短语。"))
        self.assertNotIn(_AGENT_PAYLOAD["api_key"], json.dumps(app.sio.emits, default=str))
        self.assertEqual(len(room.agent_sessions["judge"].decisions), 1)

    async def test_agent_failure_blocks_the_room_and_retry_recovers(self):
        room = await self.start_agent_room()
        await self.flip_until_claimable(room)
        phrase = "".join(card["char"] for card in room.game_state["row"][:3])
        failure = AgentError("server", "Model request failed.", retryable=False)
        with patch.object(app, "run_agent", side_effect=failure):
            await app.on_game_action("s1", {"action": action(room, "claim", phrase=phrase)})
            self.assertIsNotNone(room.agent_task)
            await room.agent_task
        self.assertEqual(room.game_state["phase"], "judging")
        self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.agent_blocked["role"], "judge")
        self.assertEqual(len([emit for emit in app.sio.emits if emit["event"] == "agent:error"]), 1)

        # Human actions are refused while the Agent owns the turn.
        await app.on_game_action("s0", {"action": action(room, "flip")})
        self.assertEqual(len(room.game_state["row"]), 3)

        with patch.object(app, "run_agent",
                          return_value={"valid": False, "reason": "只是把字凑在一起。"}) as run:
            retried = await app.on_agent_retry("s0", {"room_id": room.room_id})
            self.assertTrue(retried["ok"])
            self.assertIsNotNone(room.agent_task)
            await room.agent_task
        self.assertEqual(run.call_count, 1)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(room.game_state["phase"], "reveal")
        self.assertFalse(room.game_state["last_result"]["accepted"])
        self.assertEqual(room.game_state["last_result"]["reason"], "只是把字凑在一起。")


if __name__ == "__main__":
    unittest.main()
