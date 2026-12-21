import asyncio
import copy
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import AsyncMock, patch

import app
from game.avalon import AvalonGame as Game
from game.avalon import OPTIONAL_ROLES, QUEST_SIZES, ROLE_INFO, recommended_options
from tests.test_avalon import action
from tests.test_room_session import DummySio


class AvalonIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        for room in app.ROOMS.values():
            room.status = "game_over"
        for _ in range(200):
            if not any(room.bot_running for room in app.ROOMS.values()):
                break
            await asyncio.sleep(.01)
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def make_room(self, bots=False, count=5, lady=True):
        await app.on_room_create("s0", {"name": "Alice", "game_type": "avalon", "auto_save": True})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        for index in range(1, count):
            if bots:
                await app.on_room_add_bot("s0", {})
            else:
                await app.on_room_join(f"s{index}", {"room_id": room.room_id, "name": f"Player {index}"})
        for player in room.players:
            player.ready = True
        with patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            await app.on_room_start("s0", {})
        self.assertEqual(room.status, "in_game")
        dealer = next(player for player in room.players if player.player_id == room.game_state["dealer"])
        roles = {role: recommended_options(count)[role] for role in OPTIONAL_ROLES}
        with patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            await app.on_game_action(dealer.socket_id,
                                     {"action": action(room.game_state, "deal", roles=roles, lady=lady)})
        self.assertEqual(room.game_state["phase"], "night")
        room.auto_save = True
        app._save_room_state(room)
        return room

    async def wait_for_bots(self, room):
        await app._maybe_run_bots(room)
        for _ in range(1000):
            if not room.bot_running:
                break
            await asyncio.sleep(.01)
        self.assertFalse(room.bot_running)

    def drive_three_fails(self, room):
        state = room.game_state
        ids = state["turn_order"]
        evil = [player_id for player_id in ids
                if ROLE_INFO[state["players"][player_id]["role"]]["team"] == "evil"]
        for player_id in ids:
            self.assertIsNone(Game.apply_action(state, player_id, action(state, "ready"))[1])
        while state["fails"] < 3:
            size = QUEST_SIZES[len(ids)][state["quest_index"]]
            team = (evil + [player_id for player_id in ids if player_id not in evil])[:size]
            state["leader"] = ids[0]
            state["leader_index"] = 0
            self.assertIsNone(Game.apply_action(state, ids[0], action(state, "propose", team=team))[1])
            for player_id in ids:
                self.assertIsNone(Game.apply_action(state, player_id, action(state, "vote", choice="approve"))[1])
            self.assertEqual(state["phase"], "team_vote_review")
            for player_id in ids:
                self.assertIsNone(Game.apply_action(state, player_id, action(state, "next_round"))[1])
            self.assertEqual(state["phase"], "quest")
            for player_id in state["proposal"]:
                choice = "fail" if player_id in evil else "success"
                self.assertIsNone(Game.apply_action(state, player_id, action(state, "quest", choice=choice))[1])
            self.assertEqual(state["phase"], "quest_review")
            for player_id in ids:
                self.assertIsNone(Game.apply_action(state, player_id, action(state, "next_round"))[1])

    async def test_catalog_lists_avalon(self):
        catalog = next(row for row in await app.api_list_games() if row["game_id"] == "avalon")
        self.assertEqual((catalog["name_zh"], catalog["min_players"], catalog["max_players"]), ("阿瓦隆", 5, 10))
        self.assertFalse(catalog["has_strategic_ai"])

    async def test_per_viewer_private_broadcast(self):
        room = await self.make_room()
        actor = room.players[0]
        app.sio.emits.clear()
        await app.on_game_action(actor.socket_id, {"action": action(room.game_state, "ready")})
        updates = {message["to"]: message["payload"]["view"]
                   for message in app.sio.emits if message["event"] == "game:state"}
        self.assertEqual(len(updates), 5)
        for player in room.players:
            view = updates[player.socket_id]
            self.assertEqual(view["you"], player.player_id)
            self.assertEqual(view["own"]["role"], room.game_state["players"][player.player_id]["role"])
            self.assertTrue(all(entry["role"] is None for entry in view["players"]))
            self.assertNotIn("percival_candidates", view)
            self.assertNotIn("ballots", view)

    async def test_invalid_actions_stay_rejected_with_schema_bypass(self):
        room = await self.make_room()
        for bypass in (False, True):
            for fields in ({"game_token": "old"}, {"window_id": True}, {"type": "vote", "choice": "approve"}):
                previous = copy.deepcopy(room.game_state)
                payload = {**action(room.game_state, "ready"), **fields}
                await app.on_game_action("s0", {"action": payload, "skip_validation": bypass})
                self.assertEqual(previous, room.game_state)
                self.assertEqual(app.sio.emits[-1]["event"], "system:error")

    async def test_save_download_and_room_load_are_blocked(self):
        room = await self.make_room()
        for cold in (False, True):
            if cold:
                app.ROOMS.clear()
                app.SESSIONS.clear()
            with self.assertRaises(app.HTTPException) as caught:
                await app.download_room_save(room.room_id)
            self.assertEqual(caught.exception.status_code, 403)
            await app.on_room_load("outsider", {"source_room_id": room.room_id})
            self.assertFalse(app.sio.emits[-1]["payload"]["ok"])

    async def test_cold_reconnect_restores_private_identity(self):
        room = await self.make_room()
        player = room.players[0]
        expected = Game.get_public_view(room.game_state, player.player_id)
        app.ROOMS.clear()
        app.SESSIONS.clear()
        credentials = {"room_id": room.room_id, "player_id": player.player_id,
                       "reconnect_token": player.reconnect_token}
        await app.on_room_reconnect("wrong", {**credentials, "reconnect_token": "wrong"})
        self.assertEqual(app.ROOMS, {})
        await app.on_room_reconnect("restored", credentials)
        restored = app.ROOMS[room.room_id]
        self.assertEqual(expected, Game.get_public_view(restored.game_state, player.player_id))

    async def test_hot_reconnect_revokes_previous_socket(self):
        room = await self.make_room()
        player = room.players[0]
        expected = Game.get_public_view(room.game_state, player.player_id)
        await app.on_room_reconnect("replacement", {"room_id": room.room_id, "player_id": player.player_id,
                                                    "reconnect_token": player.reconnect_token})
        self.assertNotIn("s0", app.SESSIONS)
        self.assertEqual(player.socket_id, "replacement")
        self.assertEqual(expected, Game.get_public_view(room.game_state, player.player_id))

    async def test_bots_progress_without_revealing_hidden_roles(self):
        room = await self.make_room(bots=True)
        bots = {player.player_id for player in room.players if player.is_bot}
        self.assertEqual(len(bots), 4)
        app.sio.emits.clear()
        await self.wait_for_bots(room)
        self.assertEqual(room.game_state["phase"], "night")
        self.assertEqual(set(room.game_state["ready"]), bots)
        human = room.players[0]
        await app.on_game_action(human.socket_id, {"action": action(room.game_state, "ready")})
        await self.wait_for_bots(room)
        self.assertIn(room.game_state["phase"], ("propose", "team_vote"))
        updates = [message for message in app.sio.emits if message["event"] == "game:state"]
        self.assertTrue(updates)
        for message in updates:
            payload = message["payload"]
            self.assertIsNone(payload["bot_status"]["player_id"])
            self.assertFalse(payload["bot_status"]["running"])
            view = payload["view"]
            self.assertTrue(all(entry["role"] is None for entry in view["players"]))
            self.assertEqual(view["own"]["role"], room.game_state["players"][view["you"]]["role"])

    async def test_bot_activity_and_actions_are_redacted(self):
        room = await self.make_room()
        room.bot_running = True
        room.bot_player_id = room.players[1].player_id
        room.bot_started_at_ms = 100
        try:
            self.assertEqual(app._bot_status_payload(room),
                             {"running": False, "player_id": None, "started_at_ms": None})
            self.assertEqual(app._public_bot_action("avalon", {"type": "vote", "choice": "approve",
                                                               "game_token": "token", "window_id": 1}),
                             {"type": "vote"})
        finally:
            room.bot_running = False

    async def test_room_reopen_requires_everyone_to_confirm(self):
        room = await self.make_room(lady=False)
        self.drive_three_fails(room)
        self.assertEqual(room.game_state["phase"], "final_review")
        self.assertEqual((room.game_state["winning_team"], room.game_state["win_reason"]),
                         ("evil", "three_fails"))
        self.assertFalse(room.game_state["game_over"])
        app.sio.emits.clear()
        await app.on_room_reopen("s0", {})
        self.assertTrue(any(message["event"] == "system:error" for message in app.sio.emits))
        for player in room.players:
            await app.on_game_action(player.socket_id,
                                     {"action": action(room.game_state, "confirm_end")})
        self.assertTrue(room.game_state["game_over"])
        app.sio.emits.clear()
        await app.on_room_reopen("s0", {})
        self.assertFalse(any(message["event"] == "system:error" for message in app.sio.emits))


if __name__ == "__main__":
    unittest.main()
