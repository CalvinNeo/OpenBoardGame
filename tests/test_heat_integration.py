"""Room integration for HEAT: catalog entry, privacy, stale replay and bots."""
import asyncio
import copy
import unittest
from tempfile import TemporaryDirectory

import app
from game.heat import HeatGame as Game
from tests.test_heat import basic, heat, prepare, quiet
from tests.test_room_session import DummySio


class HeatIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.saved = app.sio, app.DATA_DIR, dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        app.sio, app.DATA_DIR, rooms, sessions = self.saved
        app.ROOMS.clear()
        app.ROOMS.update(rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(sessions)
        self.temp.cleanup()

    async def room(self, with_bot=False):
        await app.on_room_create("s0", {"name": "Driver", "game_type": "heat",
                                        "config": {"track": "italy", "laps": 1, "seed": 11}})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        await app.on_room_join("s1", {"name": "Rival", "room_id": room.room_id})
        if with_bot:
            await app.on_room_add_bot("s0", {"room_id": room.room_id, "name": "Bot"})
        for player in room.players:
            player.ready = True
        await app.on_room_start("s0", {"room_id": room.room_id, "config": {"track": "italy", "laps": 1}})
        return room

    @staticmethod
    def sid_for(room, player_id):
        return next(player.socket_id for player in room.players if player.player_id == player_id)

    async def test_catalog_actions_privacy_and_stale_replay(self):
        catalog = await app.api_list_games()
        entry = next(game for game in catalog if game["game_id"] == Game.game_id)
        self.assertEqual((entry["name_zh"], entry["min_players"], entry["max_players"]), ("热力狂飙", 1, 6))
        room = await self.room()
        self.assertEqual(room.status, "in_game")
        self.assertEqual((room.game_state["track"]["id"], room.game_state["track"]["laps"]), ("italy", 1))
        for emit in app.sio.emits:
            if emit["event"] == "room:state":
                self.assertNotIn("seed", emit["payload"]["game_config"])
        actor = room.game_state["order"][0]
        sid = self.sid_for(room, actor)
        move = Game.bot_move(room.game_state, actor)
        app.sio.emits.clear()
        await app.on_game_action(sid, {"action": move})
        updates = [emit for emit in app.sio.emits if emit["event"] == "game:state"]
        self.assertEqual(len(updates), 2)
        for emit in updates:
            view = emit["payload"]["view"]
            for key in ("seed", "_rng", "deck", "discard"):
                self.assertNotIn(key, view)
            for player in view["players"]:
                self.assertEqual("hand" in player, player["player_id"] == view["you"])
        before = copy.deepcopy(room.game_state)
        await app.on_game_action(sid, {"action": move})
        self.assertEqual(room.game_state, before)
        self.assertTrue(any(emit["event"] == "system:error" for emit in app.sio.emits))

    async def test_bot_finishes_a_race_against_two_humans(self):
        room = await self.room(with_bot=True)
        humans = [player for player in room.players if not player.is_bot]
        self.assertEqual(len(humans), 2)
        loop = asyncio.get_running_loop()
        deadline = loop.time() + 30
        while room.status == "in_game" and loop.time() < deadline:
            for player in humans:
                action = Game.bot_move(room.game_state, player.player_id)
                if action is None:
                    continue
                await app.on_game_action(player.socket_id, {"action": action})
            await asyncio.sleep(0.05)
        self.assertEqual(room.status, "game_over")
        self.assertEqual(len(room.game_state["standings"]), 3)
        self.assertEqual([row["place"] for row in room.game_state["standings"]], [1, 2, 3])

    async def test_react_effects_and_discard_are_separate_room_decisions(self):
        room = await self.room()
        state = room.game_state
        actor, rival = state["order"]
        quiet(state, rival, space=40, to_go=98)
        driver = prepare(state, actor, space=13, spot=0, to_go=56, gear=1, engine=0)
        driver["hand"] = [basic(1), heat()] + [basic(2) for _ in range(5)]
        driver["deck"] = [basic(3), basic(4), basic(2)]

        async def submit(player_id, **action):
            await app.on_game_action(self.sid_for(room, player_id),
                                     {"action": {**action, "step": state["step"]}})

        for player_id in state["order"]:
            await submit(player_id, type="plan", gear=1, cards=[state["players"][player_id]["hand"][0]["id"]])
        self.assertEqual((state["phase"], state["pending"]), ("react", actor))
        before = copy.deepcopy(state)
        await submit(actor, type="react", effect="boost")
        self.assertEqual(state, before)
        await submit(actor, type="react", effect="cooldown", cooldown=1)
        self.assertEqual((state["phase"], driver["engine"]), ("react", 1))
        self.assertTrue(Game.get_public_view(state, actor)["react_options"]["boost"])
        await submit(actor, type="react", effect="boost")
        self.assertEqual((state["phase"], state["pending"]), ("discard", actor))
        self.assertEqual((len(driver["hand"]), len(driver["deck"])), (5, 2))
        await submit(actor, type="discard", cards=[])
        self.assertEqual(len(driver["hand"]), 7)
        self.assertNotEqual(state["pending"], actor)
        self.assertEqual(state["round_entries"][0]["boost"]["value"], 2)


if __name__ == "__main__":
    unittest.main()
