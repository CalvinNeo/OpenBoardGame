import copy
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import AsyncMock, patch

import app
from game.startups import StartupsGame as Game
from tests.test_room_session import DummySio
from tests.test_startups import action


class StartupsIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear(); app.SESSIONS.clear()

    async def asyncTearDown(self):
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear(); app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear(); app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def make_room(self):
        await app.on_room_create("s0", {"name": "Alice", "game_type": "startups", "config": {"seed": 136}})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        for i in range(1, 3):
            await app.on_room_join(f"s{i}", {"room_id": room.room_id, "name": f"Investor {i}"})
        for player in room.players:
            player.ready = True
        await app.on_room_start("s0", {})
        self.assertEqual(room.status, "in_game")
        room.auto_save = True
        app._save_room_state(room)
        return room

    async def test_catalog_private_broadcast_and_seed_redaction(self):
        row = next(row for row in await app.api_list_games() if row["game_id"] == "startups")
        self.assertEqual((row["name_zh"], row["min_players"], row["max_players"]), ("初创公司", 3, 7))
        self.assertIn("filler", {tag["id"] for tag in row["tags"]})
        room = await self.make_room()
        pid = room.game_state["current_turn"]
        player = next(player for player in room.players if player.player_id == pid)
        app.sio.emits.clear()
        await app.on_game_action(player.socket_id, {"action": action(room.game_state, "draw")})
        messages = [event for event in app.sio.emits if event["event"] == "game:state"]
        self.assertEqual(len(messages), 3)
        for message in messages:
            view = message["payload"]["view"]
            self.assertEqual(len(view["hand"]), 4 if message["to"] == player.socket_id else 3)
            self.assertTrue(all(p["hand"] is None for p in view["players"]))
            self.assertNotIn("seed", view["config"])
            for event in message["payload"]["events"]:
                self.assertNotIn("card", event.get("payload", {}))
        await app._emit_room_state(room)
        self.assertNotIn("seed", app.sio.emits[-1]["payload"]["game_config"])
        self.assertEqual(app._public_bot_action("startups", action(room.game_state, "invest", card_id="secret")), {"type": "invest"})

    async def test_validation_bypass_still_rejects_bad_requests(self):
        room = await self.make_room()
        player = next(p for p in room.players if p.player_id == room.game_state["current_turn"])
        for skip in (False, True):
            before = copy.deepcopy(room.game_state)
            bad = {**action(room.game_state, "draw"), "turn_number": True}
            await app.on_game_action(player.socket_id, {"skip_validation": skip, "action": bad})
            self.assertEqual(room.game_state, before)
            self.assertEqual(app.sio.emits[-1]["event"], "system:error")

    async def test_live_and_cold_saves_are_private_and_token_restores_seat(self):
        room = await self.make_room()
        player = next(p for p in room.players if p.player_id == room.game_state["current_turn"])
        await app.on_game_action(player.socket_id, {"action": action(room.game_state, "draw")})
        expected = Game.get_public_view(room.game_state, player.player_id)
        for cold in (False, True):
            if cold:
                app.ROOMS.clear(); app.SESSIONS.clear()
            with self.assertRaises(app.HTTPException) as caught:
                await app.download_room_save(room.room_id)
            self.assertEqual(caught.exception.status_code, 403)
            await app.on_room_load("outsider", {"source_room_id": room.room_id})
            self.assertFalse(app.sio.emits[-1]["payload"]["ok"])
        credentials = {"room_id": room.room_id, "player_id": player.player_id, "reconnect_token": player.reconnect_token}
        await app.on_room_reconnect("bad", {**credentials, "reconnect_token": "wrong"})
        self.assertEqual(app.ROOMS, {})
        with patch.object(app, "_maybe_run_bots", new_callable=AsyncMock) as resume:
            await app.on_room_reconnect("new", credentials)
            resume.assert_awaited_once()
        restored = app.ROOMS[room.room_id]
        self.assertEqual(Game.get_public_view(restored.game_state, player.player_id), expected)
        self.assertEqual([p.socket_id for p in restored.players if p.connected], ["new"])

    async def test_finished_save_is_downloadable(self):
        room = await self.make_room()
        while not room.game_state["game_over"]:
            state = room.game_state
            pid = state["current_turn"]
            payload = Game.bot_move(state, pid); payload.pop("delay_ms")
            self.assertIsNone(Game.apply_action(state, pid, payload)[1])
        app._save_room_state(room)
        response = await app.download_room_save(room.room_id)
        self.assertTrue(str(response.path).endswith(".save"))

    async def test_hot_reconnect_transfers_current_seat_and_preserves_hand(self):
        room = await self.make_room(); player = room.players[0]
        before = Game.get_public_view(room.game_state, player.player_id)
        with patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            await app.on_room_reconnect("replacement", {"room_id": room.room_id,
                "player_id": player.player_id, "reconnect_token": player.reconnect_token})
        self.assertNotIn("s0", app.SESSIONS)
        self.assertEqual(player.socket_id, "replacement")
        self.assertEqual(Game.get_public_view(room.game_state, player.player_id), before)

    async def test_offline_player_can_choose_each_existing_room_after_reopen(self):
        old_room = await self.make_room()
        old_room.status = "game_over"
        old_room.game_state["game_over"] = True
        old_room.game_state["phase"] = "game_over"
        app._save_room_state(old_room)
        player = old_room.players[1]
        credentials = {old_room.room_id: {"player_id": player.player_id,
                                         "reconnect_token": player.reconnect_token}}
        await app.disconnect("s1")
        await app.on_room_reopen("s0", {})
        new_room_id = app.SESSIONS["s0"]["room_id"]
        new_room = app.ROOMS[new_room_id]
        new_state = copy.deepcopy(new_room.game_state)
        new_player = next(seat for seat in new_room.players if seat.player_id == player.player_id)
        self.assertNotIn(old_room.room_id, app.ROOMS)

        await app.on_room_list("returning", {"credentials": credentials})
        recovered = app.sio.emits[-1]["payload"]["room_auth"]
        self.assertIn(new_room_id, recovered)
        self.assertNotIn("returning", app.SESSIONS)
        self.assertFalse(new_player.connected)

        await app.on_room_reconnect("returning", {"room_id": old_room.room_id, **credentials[old_room.room_id]})
        self.assertEqual(app.SESSIONS["returning"]["room_id"], old_room.room_id)
        self.assertEqual(app.ROOMS[old_room.room_id].status, "game_over")
        await app.on_room_list("returning", {"credentials": credentials})
        recovered = app.sio.emits[-1]["payload"]["room_auth"]
        self.assertEqual(set(recovered), {old_room.room_id, new_room_id})

        for target_room in (new_room_id, old_room.room_id, new_room_id):
            await app.on_room_reconnect("returning", {"room_id": target_room, **recovered[target_room]})
            self.assertEqual(app.SESSIONS["returning"]["room_id"], target_room)
            self.assertEqual(new_player.connected, target_room == new_room_id)
            self.assertEqual(new_room.game_state, new_state)
        self.assertEqual(new_player.seat, player.seat)
        self.assertEqual(new_player.player_id, player.player_id)

    async def test_room_create_accepts_bot_strategy_and_rejects_unknown(self):
        await app.on_room_create("host", {"name": "Host", "game_type": "startups",
                                          "config": {"rounds": 1, "bot_strategy": "classic"}})
        room = app.ROOMS[app.SESSIONS["host"]["room_id"]]
        self.assertEqual(room.game_config["bot_strategy"], "classic")
        lobby = next(event["payload"] for event in reversed(app.sio.emits) if event["event"] == "room:state")
        self.assertEqual(lobby["game_config"]["bot_strategy"], "classic")
        await self._fill_and_start(room, "host", "guest")
        self.assertEqual(room.game_state["config"]["bot_strategy"], "classic")
        pid = room.players[0].player_id
        self.assertEqual(Game.get_public_view(room.game_state, pid)["config"], {"rounds": 1, "bot_strategy": "classic"})

        app.sio.emits.clear()
        await app.on_room_create("bad", {"name": "Host", "game_type": "startups", "config": {"bot_strategy": "strong"}})
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")
        self.assertNotIn("bad", app.SESSIONS)

        await app.on_room_create("default", {"name": "Host", "game_type": "startups"})
        default_room = app.ROOMS[app.SESSIONS["default"]["room_id"]]
        await self._fill_and_start(default_room, "default", "default_guest")
        self.assertEqual(default_room.game_state["config"]["bot_strategy"], "expert")

    async def _fill_and_start(self, room, host_sid, guest_prefix):
        for i in range(2):
            await app.on_room_join(f"{guest_prefix}{i}", {"room_id": room.room_id, "name": f"Investor {i}"})
        for player in room.players:
            player.ready = True
        await app.on_room_start(host_sid, {})
        self.assertEqual(room.status, "in_game")


if __name__ == "__main__":
    unittest.main()
