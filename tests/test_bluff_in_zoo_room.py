"""Room integration tests for Bluff in Zoo (动物园吹牛).

Covers what the game module alone cannot: per-socket privacy, seeds staying on
the server, rejected actions, save/reconnect, end-of-game confirmation and the
shared bot runner.
"""
import asyncio
import copy
import json
import unittest
from tempfile import TemporaryDirectory

import app
from game import BluffInZooGame
from tests.test_room_session import DummySio


SEED = 424242


class BluffInZooRoomTests(unittest.IsolatedAsyncioTestCase):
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
        await app.on_room_create("alice", {
            "name": "Alice",
            "game_type": "bluff_in_zoo",
            "config": {"mode": "full", "penalty_limit": 20},
        })
        self.room_id = app.SESSIONS["alice"]["room_id"]
        self.room = app.ROOMS[self.room_id]
        for socket_id, name in (("bob", "Bob"), ("carol", "Carol")):
            await app.on_room_join(socket_id, {"room_id": self.room_id, "name": name})
        self.sockets = {app.SESSIONS[socket_id]["player_id"]: socket_id for socket_id in ("alice", "bob", "carol")}
        for socket_id in self.sockets.values():
            await app.on_room_ready(socket_id, {"ready": True})
        await app.on_room_start("alice", {"config": {"mode": "full", "penalty_limit": 20}})
        self.assertEqual(self.room.status, "in_game")
        self.assertEqual(self.room.game_state["config"], {"mode": "full", "penalty_limit": 20})

    async def asyncTearDown(self):
        await asyncio.sleep(0)
        app.sio = self.original_sio
        app.DATA_DIR = self.original_data
        app.ROOMS.clear()
        app.ROOMS.update(self.original_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.original_sessions)
        self.directory.cleanup()

    async def act(self, actor, action_type, **fields):
        await self.act_raw(actor, {"type": action_type, "revision": self.room.game_state["revision"], **fields})

    async def act_raw(self, actor, action):
        await app.on_game_action(self.sockets[actor], {"action": action})

    async def open_round(self):
        state = self.room.game_state
        opener = state["active_player"]
        card = copy.deepcopy(state["players"][opener]["hand"][0])
        await self.act(opener, "play", card=card["id"], quantity=1, animal="mouse")
        return opener, card

    async def make_lobby(self, host_socket, guest_socket, config=None):
        payload = {"name": host_socket.title(), "game_type": "bluff_in_zoo"}
        if config is not None:
            payload["config"] = config
        await app.on_room_create(host_socket, payload)
        room_id = app.SESSIONS[host_socket]["room_id"]
        room = app.ROOMS[room_id]
        await app.on_room_join(guest_socket, {"room_id": room_id, "name": guest_socket.title()})
        await app.on_room_ready(host_socket, {"ready": True})
        await app.on_room_ready(guest_socket, {"ready": True})
        return room

    def latest_view(self, socket_id):
        return [entry["payload"]["view"] for entry in app.sio.emits
                if entry["event"] == "game:state" and entry["to"] == socket_id][-1]

    def payloads(self, socket_id):
        return [entry["payload"] for entry in app.sio.emits if entry["to"] == socket_id]

    def errors(self, socket_id):
        return [entry["payload"]["message"] for entry in app.sio.emits
                if entry["event"] == "system:error" and entry["to"] == socket_id]

    async def test_each_socket_only_sees_its_own_hand_pile_and_drawn_card(self):
        state = self.room.game_state
        opener, played = await self.open_round()
        drawer = state["active_player"]
        await self.act(drawer, "draw")
        drawn = copy.deepcopy(state["drawn"]["card"])
        penalty_cards = [state["deck"].pop() for _ in range(3)]
        state["players"][opener]["penalties"] = copy.deepcopy(penalty_cards)
        await app._emit_game_state(self.room)
        for actor, socket_id in self.sockets.items():
            view = self.latest_view(socket_id)
            self.assertEqual(view["you"], actor)
            self.assertEqual(view["hand"], state["players"][actor]["hand"])
            self.assertEqual(view["drawn"], drawn if actor == drawer else None)
            self.assertEqual(view["drawn_player"], drawer)
            own = [entry for entry in view["pile"] if entry["player_id"] == actor]
            other = [entry for entry in view["pile"] if entry["player_id"] != actor]
            self.assertTrue(all(entry["card"] is not None for entry in own))
            self.assertTrue(all(entry["card"] is None for entry in other))
            self.assertEqual([entry["card"] for entry in own], [{"id": played["id"], **played}] if actor == opener else [])
            for entry in view["players"]:
                self.assertNotIn("hand", entry)
                self.assertNotIn("penalties", entry)
                if entry["player_id"] == opener:
                    self.assertEqual(entry["penalty_count"], 3)
            self.assertNotIn("seed", view)
            self.assertNotIn("deck", view)
            self.assertNotIn("config", view)
            blob = json.dumps(self.payloads(socket_id))
            for card in penalty_cards:
                self.assertNotIn(card["id"], blob)

    async def test_no_foreign_card_id_reaches_any_socket(self):
        state = self.room.game_state
        await self.open_round()
        drawer = state["active_player"]
        await self.act(drawer, "draw")
        await self.act(drawer, "play_drawn", quantity=2, animal="mouse")
        all_ids = {card["id"] for card in state["deck"]}
        for player in state["players"].values():
            all_ids |= {card["id"] for card in player["hand"]}
        all_ids |= {entry["card"]["id"] for entry in state["pile"]}
        for actor, socket_id in self.sockets.items():
            own = {card["id"] for card in state["players"][actor]["hand"]}
            own |= {entry["card"]["id"] for entry in state["pile"] if entry["player_id"] == actor}
            foreign = all_ids - own
            self.assertGreater(len(foreign), 80)
            blob = json.dumps(self.payloads(socket_id))
            for card_id in foreign:
                self.assertNotIn(card_id, blob, f"{card_id} leaked to {actor}")

    async def test_seed_is_applied_on_the_server_but_never_broadcast(self):
        room = await self.make_lobby("dave", "erin", {"mode": "basic", "penalty_limit": 30, "seed": SEED})
        app.sio.emits.clear()
        await app.on_room_start("dave", {"config": {}})
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["seed"], SEED)
        self.assertEqual(room.game_state["config"], {"mode": "basic", "penalty_limit": 30})
        blob = json.dumps([entry["payload"] for entry in app.sio.emits])
        self.assertNotIn(str(SEED), blob)
        states = [entry["payload"] for entry in app.sio.emits if entry["event"] == "room:state"]
        self.assertTrue(states)
        for payload in states:
            self.assertNotIn("seed", payload["game_config"])
        views = [entry["payload"]["view"] for entry in app.sio.emits if entry["event"] == "game:state"]
        self.assertTrue(views)
        for view in views:
            self.assertNotIn("seed", view)

    async def test_rejected_actions_leave_room_version_and_state_untouched(self):
        state = self.room.game_state
        actor = state["active_player"]
        other = next(pid for pid in state["turn_order"] if pid != actor)
        hand_card = state["players"][actor]["hand"][0]
        other_card = state["players"][other]["hand"][0]
        before = copy.deepcopy(state)
        version = self.room.state_version
        revision = state["revision"]
        await self.act_raw(other, {"type": "play", "revision": revision, "card": other_card["id"], "quantity": 1, "animal": "mouse"})
        await self.act_raw(actor, {"type": "play", "revision": revision, "card": hand_card["id"], "quantity": 3, "animal": "mouse"})
        await self.act_raw(actor, {"type": "play", "revision": revision - 1, "card": hand_card["id"], "quantity": 1, "animal": "mouse"})
        await self.act_raw(actor, {"type": "play", "revision": revision, "card": hand_card["id"], "quantity": 1, "animal": "mouse", "extra": True})
        await self.act_raw(actor, {"type": "play", "revision": revision, "card": "not-a-card", "quantity": 1, "animal": "mouse"})
        self.assertEqual(self.room.state_version, version)
        self.assertEqual(self.room.game_state, before)
        self.assertEqual(len(self.errors(self.sockets[other])), 1)
        self.assertEqual(len(self.errors(self.sockets[actor])), 4)

    async def test_save_and_reconnect_restore_the_private_drawn_card(self):
        self.room.auto_save = True
        state = self.room.game_state
        await self.open_round()
        drawer = state["active_player"]
        await self.act(drawer, "draw")
        drawn = copy.deepcopy(state["drawn"]["card"])
        saved = app._load_latest_save(self.room_id)
        self.assertIsNotNone(saved)
        self.assertEqual(BluffInZooGame.deserialize(saved["game_state"]), self.room.game_state)
        player = next(entry for entry in self.room.players if entry.player_id == drawer)
        await app.on_room_reconnect("new-socket", {
            "room_id": self.room_id,
            "player_id": drawer,
            "reconnect_token": player.reconnect_token,
        })
        view = self.latest_view("new-socket")
        self.assertEqual(view["you"], drawer)
        self.assertEqual(view["drawn"], drawn)
        self.assertEqual(view["legal_actions"], ["play_drawn"])
        self.assertEqual(view["hand"], state["players"][drawer]["hand"])
        bystander = next(pid for pid in state["turn_order"] if pid != drawer)
        self.assertIsNone(self.latest_view(self.sockets[bystander])["drawn"])

    async def test_room_stays_active_until_everyone_confirms_the_final_result(self):
        state = self.room.game_state
        bluffer = state["turn_order"][0]
        catcher = state["turn_order"][1]
        limit = state["config"]["penalty_limit"]
        state["players"][bluffer]["penalties"] = [state["deck"].pop() for _ in range(limit - 1)]
        state["pile"] = [{"card": {"id": "forced-lion", "kind": "animal", "animal": "lion", "quantity": 1},
                          "player_id": bluffer, "source": "hand"}]
        state["claims"] = [{"player_id": bluffer, "quantity": 2, "animal": "mouse", "source": "hand"}]
        state["last_claim"] = {"player_id": bluffer, "quantity": 2, "animal": "mouse"}
        state["first_turn"] = False
        state["active_player"] = catcher
        await self.act(catcher, "catch")
        self.assertEqual(state["phase"], "review")
        self.assertEqual(state["end_reason"], "penalty_limit")
        self.assertEqual(self.room.status, "in_game")
        for actor in state["turn_order"]:
            await self.act(actor, "continue")
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(self.room.status, "in_game")
        for actor in state["turn_order"][:-1]:
            await self.act(actor, "confirm")
            self.assertFalse(state["game_over"])
            self.assertEqual(self.room.status, "in_game")
        await self.act(state["turn_order"][-1], "confirm")
        self.assertTrue(state["game_over"])
        self.assertEqual(self.room.status, "game_over")
        self.assertNotIn(bluffer, state["winners"])
        statuses = [entry["payload"]["status"] for entry in app.sio.emits if entry["event"] == "room:state"]
        self.assertEqual(statuses[-1], "game_over")

    async def test_bot_runner_plays_real_actions_without_leaking_card_ids(self):
        state = self.room.game_state
        await self.open_round()
        bot_id = state["active_player"]
        next(entry for entry in self.room.players if entry.player_id == bot_id).is_bot = True
        app.sio.emits.clear()
        await app._maybe_run_bots(self.room)
        for _ in range(500):
            if not self.room.bot_running:
                break
            await asyncio.sleep(0.01)
        self.assertFalse(self.room.bot_running)
        self.assertGreater(state["revision"], 1)
        bot_events = [
            event
            for entry in app.sio.emits if entry["event"] == "game:state"
            for event in entry["payload"].get("events", [])
            if event.get("type") == "bot:action"
        ]
        self.assertTrue(bot_events)
        for event in bot_events:
            self.assertEqual(event["payload"]["player_id"], bot_id)
            self.assertEqual(set(event["payload"]["action"]), {"type"})

    async def test_bot_activity_only_announces_the_action_type(self):
        secret = {"type": "play", "card": "private-card-id", "quantity": 2, "animal": "mouse", "revision": 4}
        self.assertEqual(app._public_bot_action("bluff_in_zoo", secret), {"type": "play"})
        drawn = {"type": "play_drawn", "quantity": 3, "animal": "fox", "revision": 5}
        self.assertEqual(app._public_bot_action("bluff_in_zoo", drawn), {"type": "play_drawn"})

    async def test_invalid_config_is_rejected_before_the_room_starts(self):
        room = await self.make_lobby("dave", "erin")
        app.sio.emits.clear()
        await app.on_room_start("dave", {"config": {"penalty_limit": 25}})
        self.assertEqual(room.status, "lobby")
        self.assertIsNone(room.game_state)
        self.assertTrue(self.errors("dave"))
        await app.on_room_start("dave", {"config": {"mode": "basic", "penalty_limit": 40}})
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["config"], {"mode": "basic", "penalty_limit": 40})


if __name__ == "__main__":
    unittest.main()
