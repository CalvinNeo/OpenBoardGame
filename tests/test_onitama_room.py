"""Room integration tests for Onitama (形意棋).

Covers what the game module alone cannot: per-socket views, rejected actions,
schema validation, the end-of-game confirmation before Play Again, and the
shared bot runner.
"""
import asyncio
import copy
import unittest
from tempfile import TemporaryDirectory

import app
from game.onitama import legal_actions
from tests.test_room_session import DummySio


CONFIG = {"ai_difficulty": "easy", "repetition_draw": True}


class OnitamaRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.original_sio = app.sio
        self.original_data = app.DATA_DIR
        self.original_rooms = dict(app.ROOMS)
        self.original_sessions = dict(app.SESSIONS)
        self.directory = TemporaryDirectory()
        app.sio = DummySio()
        app.DATA_DIR = self.directory.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        await asyncio.sleep(0)
        app.sio = self.original_sio
        app.DATA_DIR = self.original_data
        app.ROOMS.clear()
        app.ROOMS.update(self.original_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.original_sessions)
        self.directory.cleanup()

    async def make_room(self, guest=True, bot=False, config=None):
        config = config or CONFIG
        await app.on_room_create("alice", {"name": "Alice", "game_type": "onitama", "config": config})
        room_id = app.SESSIONS["alice"]["room_id"]
        room = app.ROOMS[room_id]
        sids = ["alice"]
        if guest:
            await app.on_room_join("bob", {"room_id": room_id, "name": "Bob"})
            sids.append("bob")
        if bot:
            await app.on_room_add_bot("alice", {})
        for sid in sids:
            await app.on_room_ready(sid, {"ready": True})
        await app.on_room_start("alice", {"config": config})
        return room, sids

    def pid(self, sid):
        return app.SESSIONS[sid]["player_id"]

    def socket_of(self, room, player_id):
        return next(sid for sid, session in app.SESSIONS.items()
                    if session.get("room_id") == room.room_id and session.get("player_id") == player_id)

    def latest_view(self, sid):
        views = [entry["payload"]["view"] for entry in app.sio.emits
                 if entry["event"] == "game:state" and entry["to"] == sid]
        return views[-1]

    def errors(self, sid):
        return [entry["payload"]["message"] for entry in app.sio.emits
                if entry["event"] == "system:error" and entry["to"] == sid]

    async def wait_until(self, predicate, timeout=8.0):
        loop = asyncio.get_event_loop()
        deadline = loop.time() + timeout
        while loop.time() < deadline:
            if predicate():
                return True
            await asyncio.sleep(0.05)
        return predicate()

    async def test_start_sends_each_player_their_own_view(self):
        room, sids = await self.make_room()
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["config"], CONFIG)
        state = room.game_state
        mover = state["current_turn"]
        self.assertEqual(len(state["board"]), 10)
        for sid in sids:
            view = self.latest_view(sid)
            self.assertEqual(view["you"], self.pid(sid))
            self.assertEqual(view["game_id"], "onitama")
            self.assertEqual(len(view["board"]), 10)
            self.assertEqual(view["hands"], state["hands"])
            self.assertEqual(view["spare"], state["spare"])
            if self.pid(sid) == mover:
                self.assertTrue(view["legal"])
                self.assertIsNotNone(view["analysis"])
            else:
                self.assertEqual(view["legal"], [])
                self.assertIsNone(view["analysis"])

    async def test_move_passes_the_turn_and_reaches_both_sockets(self):
        room, sids = await self.make_room()
        state = room.game_state
        mover_sid = self.socket_of(room, state["current_turn"])
        other_sid = next(sid for sid in sids if sid != mover_sid)
        action = self.latest_view(mover_sid)["legal"][0]
        app.sio.emits.clear()
        await app.on_game_action(mover_sid, {"action": action})
        self.assertEqual(state["ply"], 1)
        self.assertEqual(state["current_turn"], self.pid(other_sid))
        self.assertEqual(state["spare"], action["card"])
        self.assertEqual(self.errors(mover_sid), [])
        mine = self.latest_view(mover_sid)
        theirs = self.latest_view(other_sid)
        self.assertEqual(mine["legal"], [])
        self.assertTrue(theirs["legal"])
        self.assertEqual(theirs["last_move"]["card"], action["card"])
        self.assertEqual(theirs["last_move"]["ply"], 1)

    async def test_off_turn_and_illegal_actions_are_rejected(self):
        room, sids = await self.make_room()
        state = room.game_state
        mover_sid = self.socket_of(room, state["current_turn"])
        other_sid = next(sid for sid in sids if sid != mover_sid)
        before = copy.deepcopy(state)
        card = state["hands"][self.pid(other_sid)][0]
        await app.on_game_action(other_sid, {
            "action": {"type": "move", "card": card, "from": [0, 4], "to": [0, 3]},
        })
        self.assertEqual(self.errors(other_sid), ["not your turn"])
        own_card = state["hands"][self.pid(mover_sid)][0]
        await app.on_game_action(mover_sid, {
            "action": {"type": "move", "card": own_card, "from": [0, 0], "to": [4, 4]},
        })
        self.assertEqual(self.errors(mover_sid), ["illegal Onitama action"])
        self.assertEqual(state, before)

    async def test_action_schema_rejects_unknown_fields(self):
        room, _ = await self.make_room()
        state = room.game_state
        mover_sid = self.socket_of(room, state["current_turn"])
        action = dict(self.latest_view(mover_sid)["legal"][0], note="extra")
        app.sio.emits.clear()
        await app.on_game_action(mover_sid, {"action": action})
        self.assertEqual(len(self.errors(mover_sid)), 1)
        self.assertEqual(state["ply"], 0)

    async def test_config_schema_rejects_unknown_keys(self):
        await app.on_room_create("carol", {"name": "Carol", "game_type": "onitama"})
        room_id = app.SESSIONS["carol"]["room_id"]
        await app.on_room_join("dave", {"room_id": room_id, "name": "Dave"})
        await app.on_room_ready("carol", {"ready": True})
        await app.on_room_ready("dave", {"ready": True})
        app.sio.emits.clear()
        await app.on_room_start("carol", {"config": {"ai_difficulty": "easy", "board_size": 7}})
        self.assertEqual(len(self.errors("carol")), 1)
        self.assertEqual(app.ROOMS[room_id].status, "lobby")

    async def test_end_of_game_confirmation_then_play_again(self):
        room, sids = await self.make_room()
        state = room.game_state
        alice, bob = self.pid("alice"), self.pid("bob")
        state["board"] = {
            "2,3": {"owner": alice, "kind": "student", "color": "red"},
            "2,4": {"owner": bob, "kind": "master", "color": "blue"},
            "4,0": {"owner": alice, "kind": "master", "color": "red"},
            "0,4": {"owner": bob, "kind": "student", "color": "blue"},
        }
        state["hands"] = {alice: ["crab", "tiger"], bob: ["crab", "tiger"]}
        state["spare"] = "frog"
        state["current_turn"] = alice
        action = {"type": "move", "card": "crab", "from": [2, 3], "to": [2, 4]}
        self.assertIn(action, legal_actions(state, alice))
        await app.on_game_action("alice", {"action": action})
        self.assertEqual(room.status, "game_over")
        for sid in sids:
            view = self.latest_view(sid)
            self.assertTrue(view["game_over"])
            self.assertEqual(view["winner"], [alice])
            self.assertEqual(view["result_reason"], "stone")
            self.assertEqual(view["confirmed"], [])
            self.assertEqual(view["legal_actions"], ["confirm_end"])
            self.assertEqual(view["result"]["players"][alice]["captures"], 1)
        await app.on_game_action("alice", {"action": {"type": "confirm_end"}})
        self.assertEqual(self.latest_view("alice")["confirmed"], [alice])
        self.assertEqual(self.latest_view("bob")["confirmed"], [alice])
        self.assertEqual(self.latest_view("bob")["legal_actions"], ["confirm_end"])
        await app.on_game_action("bob", {"action": {"type": "confirm_end"}})
        self.assertEqual(sorted(self.latest_view("alice")["confirmed"]), sorted([alice, bob]))
        self.assertEqual(self.latest_view("alice")["legal_actions"], [])
        await app.on_room_start("alice", {})
        self.assertEqual(room.status, "in_game")
        self.assertFalse(room.game_state["game_over"])
        self.assertEqual(len(room.game_state["board"]), 10)

    async def test_bot_plays_its_turn(self):
        room, _ = await self.make_room(guest=False, bot=True)
        state = room.game_state
        bot = next(player for player in room.players if player.is_bot)
        self.assertEqual(room.status, "in_game")
        if state["current_turn"] == bot.player_id:
            self.assertTrue(await self.wait_until(
                lambda: state["ply"] >= 1 or state["game_over"]))
        if not state["game_over"] and state["current_turn"] != bot.player_id:
            before = state["ply"]
            action = self.latest_view("alice")["legal"][0]
            await app.on_game_action("alice", {"action": action})
            self.assertTrue(await self.wait_until(
                lambda: state["ply"] >= before + 2 or state["game_over"]))
        self.assertGreaterEqual(state["ply"], 1)
        bot_events = [event for entry in app.sio.emits if entry["event"] == "game:state"
                      for event in entry["payload"].get("events", [])
                      if event.get("type") == "bot:action"]
        self.assertTrue(bot_events)


if __name__ == "__main__":
    unittest.main()
