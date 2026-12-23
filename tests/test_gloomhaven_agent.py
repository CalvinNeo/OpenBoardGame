"""Gloomhaven Agent mode (the city-lord narrator), built-in hints and lobby wiring.

Agent mode runs next to the classic tactical encounter: the rules are identical
and the Agent only writes narration. Everything the Agent may read is public,
so these tests also pin the privacy boundary of the prompt.
"""

import asyncio
import copy
import dataclasses
import json
import os
import re
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import MagicMock, patch

import app
from game import agent_runtime as runtime
from game.gloomhaven import (AGENT_RULES, CONFIG_SCHEMA, MODE_AGENT, MODE_CLASSIC, MODES, NARRATOR_ROLE,
                             GloomhavenGame as Game, _agent_apply, _agent_request, _agent_state,
                             _builtin_narration, _detect_beats, _narrate_key, _reveal,
                             _start_guard, _sync_room_config, game_mode)
from game.gloomhaven_data import SCENARIOS
from tests.test_gloomhaven import act, action, bot_step, make_state
from tests.test_room_session import DummySio

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def agent_state(count=2, start=True, scenario=1, difficulty=0):
    players = [{"player_id": f"p{i}", "name": f"Mercenary {i}", "seat": i} for i in range(count)]
    state = Game.init_game({"seed": 141, "scenario": scenario, "difficulty": difficulty, "mode": MODE_AGENT}, players)
    if start:
        for pid in state["turn_order"]:
            act(state, pid, "ready")
    return state


def snapshot(state):
    return {"phase": state["phase"], "revealed": set(state.get("revealed") or ()),
            "exhausted": {hid: bool(hero.get("exhausted")) for hid, hero in state["heroes"].items()},
            "has_result": state.get("result") is not None}


class _Room:
    def __init__(self, **fields):
        self.game_config = {}
        self.agent_enabled = False
        self.agent_config = None
        self.__dict__.update(fields)


class GloomhavenAgentModeTests(unittest.TestCase):
    def test_mode_config_is_validated_and_defaults_to_classic(self):
        players = [{"player_id": "p0", "name": "A", "seat": 0}]
        self.assertEqual(Game.init_game({}, players)["mode"], MODE_CLASSIC)
        self.assertEqual(MODES, (MODE_CLASSIC, MODE_AGENT))
        self.assertEqual(CONFIG_SCHEMA["properties"]["mode"], {"enum": list(MODES)})
        for bad in ("narrator", True, None):
            with self.assertRaises(ValueError):
                Game.init_game({"mode": bad}, players)

    def test_hooks_declare_one_optional_removable_narrator(self):
        hooks = Game.SERVER_HOOKS
        self.assertEqual([(role.name, role.output, role.required, role.removable) for role in hooks.agent_roles],
                         [("narrator", "text", False, True)])
        self.assertEqual(hooks.agent_rules, AGENT_RULES)
        self.assertIn("城主", AGENT_RULES)
        self.assertTrue(callable(hooks.agent_request) and callable(hooks.agent_apply))
        self.assertTrue(hooks.agent_keeps_result_on_state_change)

    def test_classic_mode_queues_no_beats_and_asks_for_no_agent(self):
        state = make_state(2)
        while state["phase"] != "round_review":
            bot_step(state)
        self.assertEqual(_agent_state(state)["beats"], [])
        self.assertEqual(state["narration"], [])
        self.assertIsNone(_agent_request(state, state["turn_order"]))
        self.assertEqual(game_mode(state), MODE_CLASSIC)

    def test_agent_mode_queues_intro_and_builds_a_public_request(self):
        state = agent_state(2)
        beats = _agent_state(state)["beats"]
        self.assertEqual([beat["kind"] for beat in beats], ["intro"])
        request = _agent_request(state, state["turn_order"], sponsor_id="p0")
        self.assertEqual(request.role, NARRATOR_ROLE.name)
        self.assertEqual(request.key, _narrate_key(state, beats[0]))
        self.assertEqual(request.round, state["round"])
        self.assertIn("开场", request.prompt)
        context = request.context
        self.assertEqual(set(context), {"beat", "scenario", "party", "enemies", "recent_events"})
        self.assertEqual(context["beat"]["kind"], "intro")
        self.assertEqual(len(context["party"]), len(state["heroes"]))
        # Public information only: no hand cards, no hidden decks, no monster ability cards.
        encoded = json.dumps(context, ensure_ascii=False)
        hidden = {cid for hero in state["heroes"].values() for cid in hero["hand"] + hero.get("played", [])}
        hidden |= set(state.get("monster_cards") or {})
        self.assertTrue(hidden)
        for token in hidden:
            self.assertNotIn(token, encoded)
        for key in ("deck", "modifier", "seed", "api_key"):
            self.assertNotIn(key, encoded)
        for enemy in context["enemies"]:
            self.assertIn(enemy["room"], state["revealed"])
        self.assertIn(SCENARIOS[state["scenario"] - 1]["flavor"]["intro"], encoded)

    def test_apply_appends_agent_narration_and_consumes_the_beat(self):
        state = agent_state(2)
        revision = state["revision"]
        request = _agent_request(state, state["turn_order"])
        events = _agent_apply(state, request, "  你们推开了酒馆的门。  \n")
        self.assertEqual(events, [{"type": "gloomhaven:narration", "payload": {"kind": "intro", "round": state["round"]}}])
        entry = state["narration"][-1]
        self.assertEqual((entry["text"], entry["source"], entry["kind"]), ("你们推开了酒馆的门。", "agent", "intro"))
        self.assertEqual(_agent_state(state)["beats"], [])
        self.assertEqual(state["revision"], revision, "narration must not invalidate a player's prepared action")
        self.assertIsNone(_agent_request(state, state["turn_order"]))

    def test_apply_discards_stale_or_foreign_results_and_falls_back(self):
        state = agent_state(2)
        request = _agent_request(state, state["turn_order"])
        _agent_state(state)["beats"].pop(0)  # the beat was already consumed elsewhere
        self.assertEqual(_agent_apply(state, request, "迟到的旁白"), [])
        self.assertEqual(state["narration"], [])

        state = agent_state(2)
        original = _agent_request(state, state["turn_order"])
        foreign = dataclasses.replace(original, role="judge")
        self.assertEqual(_agent_apply(state, foreign, "别人的台词"), [])

        state = agent_state(2)
        request = _agent_request(state, state["turn_order"])
        state["mode"] = MODE_CLASSIC
        self.assertEqual(_agent_apply(state, request, "不该出现的旁白"), [])
        self.assertEqual(state["narration"], [])

        state = agent_state(2)
        request = _agent_request(state, state["turn_order"])
        beat = _agent_state(state)["beats"][0]
        _agent_apply(state, request, "   ")
        entry = state["narration"][-1]
        self.assertEqual((entry["source"], entry["text"]), ("builtin", _builtin_narration(state, beat)))
        self.assertEqual(NARRATOR_ROLE.fallback(state, request), _builtin_narration(state, beat))

    def test_beats_cover_reveal_exhaust_round_end_and_ending(self):
        state = agent_state(2)
        _agent_state(state)["beats"].clear()
        before = snapshot(state)
        _reveal(state)
        _detect_beats(before, state)
        reveal = [beat for beat in _agent_state(state)["beats"] if beat["kind"] == "reveal"]
        self.assertEqual(len(reveal), 1)
        self.assertTrue(reveal[0]["data"]["enemies"])

        before = snapshot(state)
        state["heroes"]["h1"]["exhausted"] = True
        _detect_beats(before, state)
        exhaust = [beat for beat in _agent_state(state)["beats"] if beat["kind"] == "exhaust"]
        self.assertEqual(len(exhaust), 1)
        self.assertEqual(exhaust[0]["data"]["standing"], len(state["heroes"]) - 1)

        state = agent_state(2)
        while state["phase"] != "round_review":
            bot_step(state)
        kinds = [beat["kind"] for beat in _agent_state(state)["beats"]]
        self.assertIn("round_end", kinds)
        round_end = next(beat for beat in _agent_state(state)["beats"] if beat["kind"] == "round_end")
        self.assertIsInstance(round_end["data"]["enemies_left"], int)

        state = agent_state(2)
        while state.get("result") is None:
            bot_step(state)
        self.assertIn("ending", [beat["kind"] for beat in _agent_state(state)["beats"]])

    def test_game_over_flushes_beats_with_the_builtin_voice(self):
        state = agent_state(1, scenario=3)
        for _ in range(4000):
            if state.get("game_over"):
                break
            bot_step(state)
        self.assertTrue(state["game_over"])
        self.assertEqual(_agent_state(state)["beats"], [])
        self.assertEqual(state["narration"][-1]["kind"], "ending")
        self.assertEqual(state["narration"][-1]["source"], "builtin")
        self.assertIsNone(_agent_request(state, state["turn_order"]))

    def test_start_guard_requires_a_configured_room_agent(self):
        plain = _Room()
        self.assertIsNone(_start_guard(plain, "p0", {}, None))
        self.assertIsNone(_start_guard(plain, "p0", {"config": {"mode": MODE_CLASSIC}}, None))

        error = _start_guard(plain, "p0", {"config": {"mode": MODE_AGENT}}, None)
        self.assertIsInstance(error, str)
        self.assertIn("Agent", error)

        enabled = _Room(agent_enabled=True)
        self.assertIsInstance(_start_guard(enabled, "p0", {"config": {"mode": MODE_AGENT}}, None), str)

        ready = _Room(agent_enabled=True, agent_config=object())
        self.assertIsNone(_start_guard(ready, "p0", {"config": {"mode": MODE_AGENT}}, None))

        from_room = _Room(game_config={"mode": MODE_AGENT})
        self.assertIsInstance(_start_guard(from_room, "p0", {}, None), str)

    def test_sync_room_config_drops_the_seed(self):
        synced = _sync_room_config({"seed": 1, "mode": "agent", "difficulty": 2}, {"seed": 141, "mode": "agent", "difficulty": 0})
        self.assertNotIn("seed", synced)
        self.assertEqual(synced, {"mode": "agent", "difficulty": 0})

    def test_public_view_exposes_mode_narration_and_a_private_hint(self):
        state = agent_state(2)
        state["guide"] = {"player_id": "p0", "key": "guide:1", "headline": {"zh": "建议", "en": "Advice"}}
        view = Game.get_public_view(state, "p0")
        self.assertEqual(view["mode"], MODE_AGENT)
        self.assertEqual(view["narration"], [])
        self.assertEqual(view["guide"], state["guide"])
        self.assertIsNone(Game.get_public_view(state, "p1")["guide"])
        self.assertIsNone(Game.get_public_view(state, "visitor")["guide"])

        hint = view["hint"]
        self.assertTrue(hint["key"].startswith("hint:"))
        for field in ("headline",):
            self.assertTrue(hint[field]["zh"] and hint[field]["en"])
        for step in hint["steps"]:
            self.assertTrue(step["zh"] and step["en"])
        if hint["action"] is not None:
            encoded = json.dumps(hint["action"], sort_keys=True)
            self.assertIn(encoded, [json.dumps(option, sort_keys=True) for option in view["options"]])
        # The hint is built from the viewer's own view, so another seat's hand never reaches it.
        other = next(hero for hero in state["heroes"].values() if hero["owner"] != "p0")
        rendered = json.dumps(hint, ensure_ascii=False)
        for cid in other["hand"]:
            self.assertNotIn(cid, rendered)

        spectator = Game.get_public_view(state, "visitor")
        self.assertIsNone(spectator["hint"]["action"])
        self.assertEqual(spectator["hint"]["headline"]["en"], "Spectating: hands are private.")

    def test_deserialize_keeps_old_saves_working(self):
        legacy = make_state(2)
        for key in ("mode", "narration", "agent"):
            legacy.pop(key, None)
        restored = Game.deserialize(legacy)
        self.assertEqual(game_mode(restored), MODE_CLASSIC)
        self.assertEqual(restored["narration"], [])
        self.assertEqual(_agent_state(restored)["beats"], [])

        live = agent_state(2)
        live["narration"].append({"id": 1, "round": 1, "kind": "intro", "text": "旧旁白", "source": "agent"})
        again = Game.deserialize(live)
        self.assertEqual(game_mode(again), MODE_AGENT)
        self.assertEqual(again["narration"], live["narration"])
        self.assertEqual(len(_agent_state(again)["beats"]), 1)


class GloomhavenAgentFrontendContractTests(unittest.TestCase):
    def read(self, *parts):
        with open(os.path.join(ROOT, *parts), encoding="utf-8") as handle:
            return handle.read()

    def test_lobby_card_and_room_wiring(self):
        html = self.read("static", "games", "gloomhaven.html")
        js = self.read("static", "games", "gloomhaven.js")
        index = self.read("static", "index.html")
        room = self.read("static", "room.js")
        shared = self.read("static", "games", "shared.js")
        self.assertIn('data-game-target="gloomhavenConfigBox"', html)
        for element_id in ("gloomhavenModeSelect", "gloomhavenModeHint", "gloomhavenAgentRow", "gloomhavenAgentSettingsBtn"):
            self.assertIn(f'id="{element_id}"', html)
        self.assertIn('id="gloomhavenConfigBox"', index)
        for snippet in ("window.getGloomhavenConfig", "window.obgRoomAgent", "window.obgOnAgentSettingsChanged",
                        "window.obgCreateHint"):
            self.assertIn(snippet, js)
        self.assertIn("window.getGloomhavenConfig", shared)
        own_control = re.search(r"GAMES_WITH_OWN_AGENT_CONTROL = new Set\(\[(.*?)\]\)", room, re.S)
        self.assertIn('"gloomhaven"', own_control.group(1))

    def test_hint_button_sits_left_of_help_on_the_header_line(self):
        html = self.read("static", "games", "gloomhaven.html")
        header = html.split('data-game-target="gloomhavenHeaderActions"', 1)[1].split("</template>", 1)[0]
        self.assertLess(header.index('id="gloomhavenHintBtn"'), header.index('id="gloomhavenHelpBtn"'))
        self.assertIn("💡", header)

    def test_no_action_panel_or_root_frame(self):
        html = self.read("static", "games", "gloomhaven.html")
        css = self.read("static", "games", "gloomhaven.css")
        self.assertNotIn("gloomhavenSelectedAction", html)
        self.assertIn(".gh-confirm", css)
        self.assertNotIn("Clear Selection", html + css)


class GloomhavenAgentRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.old_workspace = runtime.AGENT_WORKSPACE_ROOT
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        runtime.AGENT_WORKSPACE_ROOT = os.path.join(self.temp.name, "workspace")
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        for room in list(app.ROOMS.values()):
            app._destroy_room_agents(room)
        for _ in range(200):
            if not any(room.agent_task and not room.agent_task.done() for room in app.ROOMS.values()):
                break
            await asyncio.sleep(0.01)
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        runtime.AGENT_WORKSPACE_ROOT = self.old_workspace
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def create_room(self, mode):
        await app.on_room_create("s0", {"name": "Mercenary", "game_type": "gloomhaven",
                                        "config": {"seed": 141, "difficulty": 0, "mode": mode},
                                        "agent_enabled": mode == MODE_AGENT})
        return app.ROOMS[app.SESSIONS["s0"]["room_id"]]

    async def configure_agent(self):
        return await app.on_agent_configure("s0", {"config": {"url": "https://api.example.com/v1",
                                                               "api_key": "sk-test", "model": "demo-model"}})

    async def settle(self, room):
        for _ in range(400):
            task = room.agent_task
            if task is None or task.done():
                await asyncio.sleep(0)
                task = room.agent_task
                if task is None or task.done():
                    return
            await asyncio.sleep(0.01)
        self.fail("agent did not settle")

    def last_view(self):
        states = [emit for emit in app.sio.emits if emit["event"] == "game:state"]
        return states[-1]["payload"]["view"] if states else None

    async def test_start_guard_blocks_agent_mode_without_a_configured_agent(self):
        room = await self.create_room(MODE_AGENT)
        for player in room.players:
            player.ready = True
        app.sio.emits.clear()
        await app.on_room_start("s0", {"config": {"mode": MODE_AGENT}})
        self.assertEqual(room.status, "lobby")
        self.assertIsNone(room.game_state)
        self.assertEqual(app.sio.emits[-1]["event"], "system:error")
        self.assertIn("Agent", app.sio.emits[-1]["payload"]["message"])

        result = await self.configure_agent()
        self.assertTrue(result["ok"])
        await app.on_room_start("s0", {"config": {"mode": MODE_AGENT}})
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["mode"], MODE_AGENT)

    async def test_narrator_runs_after_setup_and_keeps_credentials_private(self):
        room = await self.create_room(MODE_AGENT)
        self.assertTrue((await self.configure_agent())["ok"])
        for player in room.players:
            player.ready = True
        await app.on_room_start("s0", {"config": {"mode": MODE_AGENT}})

        narrator = MagicMock(return_value="酒馆的门在你们身后合上，灰尘在火把光里打转。")
        with patch.object(app, "run_agent", narrator):
            await app.on_game_action("s0", {"action": action(room.game_state, "ready")})
            await self.settle(room)

        self.assertEqual(room.game_state["phase"], "planning")
        self.assertEqual(narrator.call_count, 1)
        role, rules, request = narrator.call_args.args[1], narrator.call_args.args[2], narrator.call_args.args[3]
        self.assertEqual(role.name, "narrator")
        self.assertEqual(rules, AGENT_RULES)
        self.assertEqual(request.role, "narrator")
        self.assertEqual(room.game_state["narration"][-1]["text"], "酒馆的门在你们身后合上，灰尘在火把光里打转。")
        self.assertEqual(room.game_state["narration"][-1]["source"], "agent")
        self.assertIsNone(room.agent_blocked)

        view = self.last_view()
        self.assertEqual(view["mode"], MODE_AGENT)
        self.assertEqual(view["narration"], room.game_state["narration"])
        self.assertNotIn("sk-test", json.dumps(app.sio.emits, default=str))
        self.assertNotIn("sk-test", json.dumps(room.game_state, default=str))

    async def test_removing_the_agent_uses_the_builtin_voice(self):
        room = await self.create_room(MODE_AGENT)
        self.assertTrue((await self.configure_agent())["ok"])
        for player in room.players:
            player.ready = True
        await app.on_room_start("s0", {"config": {"mode": MODE_AGENT}})
        room.agent_config = None  # a restored room whose credentials are gone

        with patch.object(app, "run_agent", side_effect=runtime.AgentError("missing_config", "no config")):
            await app.on_game_action("s0", {"action": action(room.game_state, "ready")})
            await self.settle(room)
        self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.game_state["narration"], [])

        app.sio.emits.clear()
        result = await app.on_agent_remove("s0", {})
        self.assertTrue(result["ok"], result)
        self.assertFalse(room.agent_enabled)
        self.assertEqual(len(room.game_state["narration"]), 1)
        self.assertEqual(room.game_state["narration"][0]["source"], "builtin")
        self.assertEqual(self.last_view()["narration"], room.game_state["narration"])


if __name__ == "__main__":
    unittest.main()
