import asyncio
import copy
import json
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi import HTTPException

import app
from game.registry import get_game
from tests.test_room_session import DummySio


class ShortGamesIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.previous_sio, self.previous_data = app.sio, app.DATA_DIR
        self.previous_rooms, self.previous_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        app.sio, app.DATA_DIR = self.previous_sio, self.previous_data
        app.ROOMS.clear()
        app.ROOMS.update(self.previous_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.previous_sessions)
        self.temp.cleanup()

    async def create(self, game_id):
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_create("alice", {"name": "Alice", "game_type": game_id})
        room = app.ROOMS[app.SESSIONS["alice"]["room_id"]]
        await app.on_room_join("bob", {"room_id": room.room_id, "name": "Bob"})
        for player in room.players:
            player.ready = True
        await app.on_room_start("alice", {"config": {"seed": 17}})
        return room

    async def test_private_save_download_clone_and_authenticated_cold_reconnect(self):
        for game_id in ("sea_salt_paper", "coup", "faraway", "kingdomino"):
            with self.subTest(game=game_id):
                room = await self.create(game_id)
                room.auto_save = True
                app._save_room_state(room)
                with self.assertRaises(HTTPException) as caught:
                    await app.download_room_save(room.room_id)
                self.assertEqual(caught.exception.status_code, 403)
                player = room.players[1]
                saved = json.dumps(room.game_state, sort_keys=True)
                app.ROOMS.clear()
                app.SESSIONS.clear()
                with self.assertRaises(HTTPException):
                    await app.download_room_save(room.room_id)
                await app.on_room_load("outsider", {"source_room_id": room.room_id})
                self.assertFalse(app.ROOMS)
                with patch.object(app, "_maybe_run_bots", return_value=None):
                    await app.on_room_reconnect("wrong", {"room_id": room.room_id, "player_id": player.player_id, "reconnect_token": "wrong"})
                    self.assertFalse(app.ROOMS)
                    await app.on_room_reconnect("back", {"room_id": room.room_id, "player_id": player.player_id, "reconnect_token": player.reconnect_token})
                self.assertEqual(app.SESSIONS["back"]["player_id"], player.player_id)
                self.assertEqual(json.dumps(app.ROOMS[room.room_id].game_state, sort_keys=True), saved)

    async def test_catalog_redacted_views_events_and_stale_request(self):
        catalog = {row["game_id"]: row for row in await app.api_list_games()}
        for game_id in ("sea_salt_paper", "coup", "faraway", "kingdomino"):
            with self.subTest(game=game_id):
                room = await self.create(game_id)
                self.assertTrue(catalog[game_id]["has_strategic_ai"])
                app.sio.emits.clear()
                await app._emit_game_state(room)
                messages = [entry for entry in app.sio.emits if entry["event"] == "game:state"]
                self.assertEqual(len(messages), 2)
                for message in messages:
                    self.assertNotIn("deck", message["payload"]["view"])
                    for player in message["payload"]["view"]["players"]:
                        if "hand" in player and player["player_id"] != message["payload"]["view"]["you"]:
                            self.assertFalse(player["hand"])
                self.assertEqual(app._public_bot_action(game_id, {"type": "keep", "cards": [1, 2]}), {"type": "keep"})
                app.sio.emits.clear()
                await app._emit_room_state(room)
                self.assertNotIn("seed", app.sio.emits[-1]["payload"]["game_config"])
                module = get_game(game_id).module
                actor = next(player for player in room.players if module.bot_move(room.game_state, player.player_id))
                action = module.bot_move(room.game_state, actor.player_id)
                await app.on_game_action(actor.socket_id, {"action": action})
                before = copy.deepcopy(room.game_state)
                await app.on_game_action(actor.socket_id, {"action": action})
                self.assertEqual(before, room.game_state)

    async def test_last_bot_final_confirmation_updates_room(self):
        for game_id in ("sea_salt_paper", "coup", "faraway", "kingdomino"):
            with self.subTest(game=game_id):
                room = await self.create(game_id)
                first, bot = room.players
                bot.is_bot, bot.socket_id = True, None
                room.game_state.update(stage="final_review", ready=[first.player_id], winners=[first.player_id])
                app.sio.emits.clear()
                await app._maybe_run_bots(room)
                for unused in range(200):
                    if not room.bot_running:
                        break
                    await asyncio.sleep(0.01)
                self.assertFalse(room.bot_running)
                self.assertTrue(room.game_state["game_over"])
                self.assertEqual(room.status, "game_over")
                self.assertTrue(any(entry["payload"]["status"] == "game_over" for entry in app.sio.emits if entry["event"] == "room:state"))

    async def test_reopen_is_blocked_until_every_final_confirmation(self):
        for game_id in ("sea_salt_paper", "coup", "faraway", "kingdomino"):
            with self.subTest(game=game_id):
                room = await self.create(game_id)
                before = copy.deepcopy(room.game_state)
                await app.on_room_reopen("alice", {})
                self.assertEqual(before, room.game_state)
                room.game_state.update(stage="final_review", ready=[], winners=[room.players[0].player_id])
                module = get_game(game_id).module
                first, second = room.players
                self.assertIsNone(module.apply_action(room.game_state, first.player_id, {"type": "confirm_end", "step": room.game_state["step"]})[1])
                before = copy.deepcopy(room.game_state)
                await app.on_room_reopen("alice", {})
                self.assertEqual(before, room.game_state)
                self.assertIsNone(module.apply_action(room.game_state, second.player_id, {"type": "confirm_end", "step": room.game_state["step"]})[1])
                room.status = "game_over"
                await app.on_room_reopen("alice", {})
                reopened = app.ROOMS[app.SESSIONS["alice"]["room_id"]]
                self.assertNotEqual(reopened.room_id, room.room_id)
                self.assertFalse(reopened.game_state["game_over"])
                self.assertEqual(reopened.status, "in_game")
