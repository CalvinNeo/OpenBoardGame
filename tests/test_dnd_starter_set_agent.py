"""Agent DM tests for the D&D Starter Set (边陲英雄).

Module-level: role wiring, request timing, action application, privacy and
save/load. Room-level: the start guard and one end-to-end pass through app.py.
"""

import asyncio
import copy
import inspect
import json
import unittest
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import app
from game import dnd_starter_set as dnd
from game.agent_runtime import AgentConfig
from game.dnd_starter_set import AGENT_DM_ID, AGENT_DM_NAME, DM_ROLE, DndStarterSetGame as Game
from tests.test_dnd_starter_set import act, action, force_turn, make_state
from tests.test_room_session import DummySio


def agent_state(classes=("fighter", "wizard"), start=True):
    players = [{"player_id": f"p{i}", "name": f"冒险者 {i}", "seat": i} for i in range(len(classes))]
    state = Game.init_game({"seed": 3, "dm_mode": "agent"}, players)
    if start:
        for i, cls in enumerate(classes):
            act(state, f"p{i}", "choose", class_id=cls, species="human", background="sage")
            act(state, f"p{i}", "ready")
    return state


def apply_dm(state, payload):
    request = dnd._agent_request(state, [])
    assert request is not None, "the Agent DM has no turn right now"
    return dnd._agent_apply(state, request, payload)


class AgentDmModuleTests(unittest.TestCase):
    def test_role_is_required_and_has_no_fallback(self):
        hooks = Game.SERVER_HOOKS
        self.assertEqual(hooks.agent_roles, (DM_ROLE,))
        self.assertTrue(DM_ROLE.required)
        self.assertIsNone(DM_ROLE.fallback)
        self.assertEqual(DM_ROLE.schema["required"], ["narration", "actions"])
        self.assertTrue(hooks.agent_rules)
        self.assertIs(hooks.agent_request, dnd._agent_request)
        self.assertIs(hooks.agent_apply, dnd._agent_apply)
        # The DM seat reads the whole table, so the hook does not ask for a
        # sponsor-scoped view.
        self.assertNotIn("sponsor_id", inspect.signature(hooks.agent_request).parameters)

    def test_agent_mode_seats_and_player_bounds(self):
        state = agent_state(start=False)
        self.assertEqual(state["dm"], AGENT_DM_ID)
        self.assertNotIn(AGENT_DM_ID, state["players"])
        self.assertEqual(list(state["players"]), ["p0", "p1"])
        self.assertEqual(state["dm_mode"], "agent")
        # The virtual seat never readies up; its turn comes from the runner.
        self.assertEqual(Game.get_legal_actions(state, AGENT_DM_ID), [])
        for count in (0, 1, 5):
            players = [{"player_id": f"p{i}", "seat": i} for i in range(count)]
            with self.subTest(count=count), self.assertRaises(ValueError):
                Game.init_game({"dm_mode": "agent"}, players)
        with self.assertRaises(ValueError):
            Game.init_game({"dm_mode": "agent"},
                           [{"player_id": AGENT_DM_ID, "seat": 0}, {"player_id": "p1", "seat": 1}])
        with self.assertRaises(ValueError):
            Game.init_game({"dm_mode": "agent"},
                           [{"player_id": "p0", "seat": 0}, {"player_id": "p1", "seat": 1}, {"player_id": "p2", "seat": 2},
                            {"player_id": "p3", "seat": 3}, {"player_id": "p4", "seat": 4}])

    def test_human_dm_mode_is_unchanged(self):
        state = make_state()
        self.assertEqual(state["dm_mode"], "human")
        self.assertFalse(dnd._agent_dm(state))
        self.assertFalse(state["dm_pending"])
        self.assertIsNone(dnd._agent_request(state, []))
        legal = Game.get_legal_actions(state, "p0")
        self.assertNotIn("travel", legal)
        # Heroes may still talk to a human DM; it just queues no Agent turn.
        self.assertIn("say", legal)
        act(state, "p0", "say", text="你好")
        self.assertFalse(state["dm_pending"])
        self.assertIsNone(dnd._agent_request(state, []))
        for kind, fields in (("travel", {"scene": "tavern"}),):
            before = copy.deepcopy(state)
            events, error = Game.apply_action(state, "p0", action(state, kind, **fields))
            self.assertTrue(error)
            self.assertEqual(events, [])
            self.assertEqual(state, before)
        view = Game.get_public_view(state, "p0")
        self.assertEqual(view["dm_mode"], "human")
        self.assertFalse(view["agent_dm"])

    def test_no_request_until_every_hero_is_ready(self):
        state = agent_state(start=False)
        act(state, "p0", "choose", class_id="fighter", species="human", background="sage")
        act(state, "p0", "ready")
        self.assertIsNone(dnd._agent_request(state, []))
        act(state, "p1", "choose", class_id="wizard", species="elf", background="sage")
        self.assertIsNone(dnd._agent_request(state, []))
        act(state, "p1", "ready")
        self.assertEqual(state["phase"], "exploration")
        request = dnd._agent_request(state, [])
        self.assertIsNotNone(request)
        self.assertEqual(request.role, DM_ROLE.name)
        self.assertEqual(request.round["scope"], "ruling")

    def test_apply_narrates_and_runs_actions_through_the_engine(self):
        state = agent_state()
        events = apply_dm(state, {
            "narration": "要塞大门紧闭，门卫打量着你们。",
            "note": "ONLY_DM_NOTE",
            "actions": [{"type": "adjust_hp", "target": "p0", "delta": -2, "reason": "被门槛绊了一下"}],
        })
        self.assertTrue(events)
        self.assertFalse(state["dm_pending"])
        self.assertEqual(state["dm_seq"], 1)
        self.assertEqual(state["dm_note"], "ONLY_DM_NOTE")
        self.assertEqual(state["heroes"]["p0"]["hp"], state["heroes"]["p0"]["max_hp"] - 2)
        self.assertTrue(any(row["kind"] == "narration" for row in state["history"]))
        self.assertIsNone(dnd._agent_request(state, []))
        # A second application of the same decision must not replay it.
        stale = dnd.AgentRequest(role=DM_ROLE.name, key=dnd._dm_request_key(state, "ruling")[:-1] + "0",
                                 round={}, prompt="", context={})
        before = copy.deepcopy(state)
        self.assertEqual(dnd._agent_apply(state, stale, {"narration": "重放", "actions": []}), [])
        self.assertEqual(state, before)

    def test_say_and_travel_queue_the_dm(self):
        state = agent_state()
        apply_dm(state, {"narration": "冒险开始。", "actions": []})
        self.assertNotIn("say", Game.get_legal_actions(state, AGENT_DM_ID))
        act(state, "p0", "say", text="我想去酒馆打听消息")
        self.assertTrue(state["dm_pending"])
        request = dnd._agent_request(state, [])
        self.assertEqual(request.round["scope"], "ruling")
        self.assertTrue(any("我想去酒馆打听消息" in line for line in request.context["party_messages"]))
        # With an Agent DM the party picks the route itself.
        self.assertIn("travel", Game.get_legal_actions(state, "p1"))
        act(state, "p1", "travel", scene="tavern")
        self.assertEqual(state["scene"], "tavern")
        self.assertTrue(state["dm_pending"])
        apply_dm(state, {"narration": "酒馆里炉火正旺。", "actions": []})
        self.assertFalse(state["dm_pending"])
        self.assertTrue(any(row["kind"] == "chat" for row in state["history"]))

    def test_check_pauses_the_dm_until_the_roll(self):
        state = agent_state()
        apply_dm(state, {"narration": "", "actions": [
            {"type": "request_check", "target": "p0", "ability": "perception", "kind": "check", "dc": 12, "mode": 0},
        ]})
        self.assertIsNotNone(state["pending_check"])
        self.assertIsNone(dnd._agent_request(state, []))
        self.assertEqual(Game.get_legal_actions(state, "p0"), ["roll_check"])
        act(state, "p0", "roll_check")
        self.assertIsNone(state["pending_check"])
        request = dnd._agent_request(state, [])
        self.assertIsNotNone(request)
        self.assertEqual(request.round["scope"], "ruling")

    def test_illegal_actions_are_skipped_and_a_phase_change_stops_the_batch(self):
        state = agent_state()
        apply_dm(state, {"narration": "旁白", "actions": [
            {"type": "bogus"},
            "not-an-object",
            {"type": "travel", "scene": "not_a_scene"},
            {"type": "attack", "target": "p1", "weapon": "longsword"},
            {"type": "adjust_hp", "target": "p1", "delta": -1, "reason": "擦伤"},
        ]})
        self.assertEqual(state["scene"], "keep")
        self.assertEqual(state["phase"], "exploration")
        self.assertEqual(state["heroes"]["p1"]["hp"], state["heroes"]["p1"]["max_hp"] - 1)

        act(state, "p1", "travel", scene="trail")
        apply_dm(state, {"narration": "", "actions": [{"type": "encounter"}, {"type": "level_up"}]})
        self.assertEqual(state["phase"], "combat")
        self.assertTrue(all(hero["level"] == 1 for hero in state["heroes"].values()))

    def test_stale_request_key_is_ignored(self):
        state = agent_state()
        stale = dnd._agent_request(state, [])
        act(state, "p0", "say", text="等一下")
        current = dnd._agent_request(state, [])
        self.assertNotEqual(current.key, stale.key)
        before = copy.deepcopy(state)
        self.assertEqual(dnd._agent_apply(state, stale, {"narration": "过期旁白", "actions": []}), [])
        self.assertEqual(state, before)

    def test_monster_turn_always_advances(self):
        state = agent_state()
        act(state, "p0", "travel", scene="trail")
        apply_dm(state, {"narration": "", "actions": [{"type": "encounter"}]})
        force_turn(state, "m1")
        self.assertEqual(state["current_turn"], AGENT_DM_ID)
        request = dnd._agent_request(state, [])
        self.assertEqual(request.round["scope"], "monster_turn")
        self.assertIn("monster_moves", request.context["combat"])
        self.assertIn("monster_targets", request.context["combat"])
        turn_index, seq = state["turn_index"], state["dm_seq"]
        # No end_turn from the model: the server must still hand the turn on.
        dnd._agent_apply(state, request, {"narration": "怪物低吼着逼近。", "actions": []})
        self.assertEqual(state["dm_seq"], seq + 1)
        self.assertTrue(state["turn_index"] > turn_index or state["phase"] != "combat")
        self.assertTrue(any(row["kind"] == "narration" for row in state["history"]))

    def test_dm_context_sees_what_adventurers_cannot(self):
        state = agent_state()
        act(state, "p0", "travel", scene="trail")
        request = dnd._agent_request(state, [])
        self.assertTrue(request.context["scene"]["dm_notes"])
        self.assertIn("legal_actions", request.context)
        apply_dm(state, {"narration": "", "note": "ONLY_DM_NOTE", "actions": [{"type": "encounter"}]})
        force_turn(state, "m1")
        request = dnd._agent_request(state, [])
        monster = request.context["combat"]["monsters"][0]
        for key in ("hp", "ac", "damage_dice", "attack_bonus"):
            self.assertIn(key, monster)
        for viewer in ("p0", "p1", "outsider"):
            view = Game.get_public_view(state, viewer)
            raw = json.dumps(view, ensure_ascii=False)
            self.assertNotIn("ONLY_DM_NOTE", raw)
            self.assertNotIn("dm_scene", view)
            self.assertNotIn("dm_note", view)
            self.assertNotIn("dm_notes", raw)
            self.assertFalse(view["is_dm"])
            self.assertTrue(view["agent_dm"])
            self.assertEqual(view["dm_name"], AGENT_DM_NAME)
            for public_monster in view["monsters"]:
                # The table shares combat numbers; DM bookkeeping stays private.
                for key in ("hp", "max_hp", "ac", "attack", "damage", "range", "speed"):
                    self.assertIn(key, public_monster)
                for key in ("dex", "move_left", "action_left", "reaction"):
                    self.assertNotIn(key, public_monster)

    def test_serialize_round_trip_and_tampered_saves_are_rejected(self):
        state = agent_state()
        payload = Game.serialize(state)
        self.assertEqual(Game.deserialize(payload), state)

        def mutate(change):
            bad = copy.deepcopy(payload)
            change(bad)
            return bad

        cases = {
            "mode": lambda s: s.update(dm_mode="human"),
            "seat": lambda s: s.update(dm="p0"),
            "pending": lambda s: s.update(dm_pending="yes"),
            "extra_dm": lambda s: s["players"].update({AGENT_DM_ID: {"name": "x", "seat": 9, "is_bot": False}}),
        }
        for name, change in cases.items():
            with self.subTest(case=name), self.assertRaises(ValueError):
                Game.deserialize(mutate(change))

    def test_start_guard_requires_a_ready_room_agent(self):
        guard = Game.SERVER_HOOKS.start_guard

        def room(count=2, enabled=False, config=None, game_config=None):
            players = [SimpleNamespace(is_bot=False) for _ in range(count)]
            return SimpleNamespace(players=players, game_config=game_config or {},
                                   agent_enabled=enabled, agent_config=config)

        agent = {"config": {"dm_mode": "agent"}}
        self.assertIsNone(guard(room(), "p0", {}, None))
        self.assertIsNone(guard(room(), "p0", {"config": {"dm_mode": "human"}}, None))
        self.assertIsNotNone(guard(room(), "p0", agent, None))
        self.assertIsNotNone(guard(room(enabled=True), "p0", agent, None))
        self.assertIsNone(guard(room(enabled=True, config=object()), "p0", agent, None))
        self.assertIsNotNone(guard(room(game_config={"dm_mode": "agent"}), "p0", {}, None))
        self.assertIsNotNone(guard(room(1, True, object()), "p0", agent, None))
        self.assertIsNotNone(guard(room(5, True, object()), "p0", agent, None))


class AgentDmRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        for room in list(app.ROOMS.values()):
            app._destroy_room_agents(room)
            room.status = "game_over"
        await asyncio.sleep(0)
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def make_room(self, agent=False):
        await app.on_room_create("s0", {"name": "Alice", "game_type": Game.game_id, "auto_save": True})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        await app.on_room_join("s1", {"room_id": room.room_id, "name": "Bob"})
        for player in room.players:
            player.ready = True
        if agent:
            room.agent_enabled = True
            room.agent_config = AgentConfig(url="https://api.example.com/v1", api_key="sk-test", model="demo")
        return room

    async def drain_agent(self, room):
        for _ in range(20):
            task = room.agent_task
            if task is None or task.done():
                break
            await task

    async def test_unconfigured_room_agent_blocks_the_agent_dm(self):
        room = await self.make_room()
        with patch.object(app, "_send_error", new_callable=AsyncMock) as send_error:
            await app.on_room_start("s0", {"config": {"dm_mode": "agent", "seed": 7}})
        self.assertEqual(room.status, "lobby")
        self.assertTrue(send_error.await_count)
        self.assertIn("Agent DM", send_error.await_args.args[1])

    async def test_two_adventurers_play_with_an_agent_dm(self):
        room = await self.make_room(agent=True)
        calls = []

        def fake_run_agent(config, role, rules, request, restore_note=""):
            calls.append((role, request.key, request.round["scope"]))
            return {"narration": f"旁白 {len(calls)}", "note": "", "actions": []}

        with patch.object(app, "run_agent", side_effect=fake_run_agent), \
                patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            await app.on_room_start("s0", {"config": {"dm_mode": "agent", "seed": 7}})
            self.assertEqual(room.status, "in_game")
            state = room.game_state
            self.assertEqual(state["dm_mode"], "agent")
            self.assertEqual(len(state["players"]), 2)
            self.assertNotIn(AGENT_DM_ID, state["players"])

            await app.on_game_action("s0", {"action": action(state, "choose", class_id="fighter",
                                                             species="human", background="sage")})
            await app.on_game_action("s1", {"action": action(state, "choose", class_id="wizard",
                                                             species="elf", background="sage")})
            await app.on_game_action("s0", {"action": action(state, "ready")})
            await app.on_game_action("s1", {"action": action(state, "ready")})
            await self.drain_agent(room)

            state = room.game_state
            self.assertEqual(state["phase"], "exploration")
            self.assertEqual(len(calls), 1)
            self.assertEqual(calls[0][0].name, DM_ROLE.name)
            self.assertFalse(state["dm_pending"])
            self.assertTrue(any(row["kind"] == "narration" for row in state["history"]))

            await app.on_game_action("s0", {"action": action(state, "say", text="我们想四处看看")})
            await self.drain_agent(room)
            state = room.game_state
            self.assertEqual(len(calls), 2)
            self.assertTrue(any(row["kind"] == "chat" for row in state["history"]))
            self.assertIsNone(room.agent_blocked)

        updates = [message for message in app.sio.emits if message["event"] == "game:state"]
        self.assertTrue(updates)
        for message in updates:
            self.assertNotIn("seed", json.dumps(message["payload"], ensure_ascii=False))


class SayIntentTests(unittest.TestCase):
    """Quick buttons fill the message; the rules engine runs the tapped intent."""

    def started_agent_state(self):
        state = agent_state()
        apply_dm(state, {"narration": "冒险开始。", "actions": []})
        return state

    def test_quick_travel_intent_moves_the_party_and_tells_the_dm(self):
        state = self.started_agent_state()
        before_window = state["window_id"]
        act(state, "p0", "say", text="我们前往【酒馆里的委托】。", intent="travel", scene="tavern")
        self.assertEqual(state["scene"], "tavern")
        self.assertTrue(state["dm_pending"])
        self.assertEqual(state["dm_intent"], {"type": "travel", "player": "p0", "scene": "tavern"})
        self.assertGreater(state["window_id"], before_window)
        request = dnd._agent_request(state, [])
        self.assertIsNotNone(request)
        self.assertEqual(request.context["applied_intent"], {"type": "travel", "player": "p0", "scene": "tavern"})
        self.assertIn("applied_intent", request.prompt)
        self.assertTrue(any(row["kind"] == "chat" and "我们前往" in row["text"] for row in state["history"]))
        self.assertTrue(any("队伍抵达" in row["text"] for row in state["history"]))
        apply_dm(state, {"narration": "酒馆里炉火正旺。", "actions": []})
        self.assertIsNone(state["dm_intent"])
        self.assertFalse(state["dm_pending"])

    def test_agent_cannot_double_travel_after_a_quick_intent(self):
        state = self.started_agent_state()
        act(state, "p0", "say", text="我们前往【酒馆里的委托】。", intent="travel", scene="tavern")
        apply_dm(state, {"narration": "酒馆里炉火正旺。", "actions": [
            {"type": "travel", "scene": "trail"},
        ]})
        self.assertEqual(state["scene"], "tavern")

    def test_quick_travel_intent_is_only_a_request_with_a_human_dm(self):
        state = make_state()
        self.assertEqual(state["scene"], "keep")
        act(state, "p0", "say", text="我们前往【酒馆里的委托】。", intent="travel", scene="tavern")
        self.assertEqual(state["scene"], "keep")
        self.assertFalse(state["dm_pending"])
        self.assertIsNone(state["dm_intent"])
        self.assertTrue(any(row["kind"] == "chat" for row in state["history"]))

    def test_self_care_intent_runs_through_the_rules_engine(self):
        state = self.started_agent_state()
        state["heroes"]["p0"]["hp"] = 1
        dice = state["heroes"]["p0"]["hit_dice"]
        act(state, "p0", "say", text="我想短休，恢复一下。", intent="rest")
        hero = state["heroes"]["p0"]
        self.assertEqual(hero["hit_dice"], dice - 1)
        self.assertGreater(hero["hp"], 1)
        self.assertEqual(state["dm_intent"]["type"], "rest")

    def test_illegal_intent_keeps_the_message_and_explains(self):
        state = self.started_agent_state()
        state["heroes"]["p0"]["potions"] = 0
        act(state, "p0", "say", text="我喝一瓶治疗药水。", intent="potion", target="p0")
        self.assertTrue(any(row["kind"] == "chat" for row in state["history"]))
        self.assertTrue(any("快捷动作未生效" in row["text"] for row in state["history"]))
        self.assertIsNone(state["dm_intent"])
        self.assertTrue(state["dm_pending"])

    def test_say_schema_rejects_unknown_intents(self):
        state = self.started_agent_state()
        before = copy.deepcopy(state)
        for fields in ({"intent": "attack"}, {"intent": "travel", "scene": "not_a_scene"},
                       {"intent": "travel", "scene": "tavern", "extra": 1}):
            with self.subTest(fields=fields):
                events, error = Game.apply_action(state, "p0", action(state, "say", text="冲过去", **fields))
                self.assertEqual(error, "Invalid action")
                self.assertEqual(events, [])
        self.assertEqual(state, before)
        # A plain message without an intent still works.
        act(state, "p0", "say", text="我们四处看看")
        self.assertIsNone(state["dm_intent"])

    def test_save_roundtrip_keeps_the_pending_intent(self):
        state = self.started_agent_state()
        act(state, "p0", "say", text="我们前往【酒馆里的委托】。", intent="travel", scene="tavern")
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(restored["scene"], "tavern")
        self.assertEqual(restored["dm_intent"], {"type": "travel", "player": "p0", "scene": "tavern"})
        tampered = copy.deepcopy(state)
        tampered["dm_intent"] = {"type": "nope"}
        with self.assertRaises(ValueError):
            Game.deserialize(tampered)


class AgentItemTests(unittest.TestCase):
    """Plot items the DM hands over land in the shared inventory."""

    def test_items_are_sanitised_and_published_to_every_adventurer(self):
        state = agent_state()
        apply_dm(state, {"narration": "望风者画了一张地窖简图。", "actions": [], "items": [
            {"name": "  地窖简图 ", "text": "第三排空酒桶后有包铁暗门。"},
            {"name": "", "text": "没有名字"},
            {"name": "只有名字", "text": "   "},
            "不是对象",
            {"name": "账簿", "text": "红帮的销赃记录。"},
        ]})
        self.assertEqual([(row["name"], row["text"]) for row in state["items"]],
                         [("地窖简图", "第三排空酒桶后有包铁暗门。"), ("账簿", "红帮的销赃记录。")])
        self.assertEqual([row["id"] for row in state["items"]], [1, 2])
        self.assertEqual(state["item_seq"], 2)
        for pid in ("p0", "p1"):
            view = Game.get_public_view(state, pid)
            self.assertEqual([row["name"] for row in view["items"]], ["地窖简图", "账簿"])
            self.assertEqual(view["history_total"], state["log_seq"])
            self.assertEqual(view["history_dropped"], 0)
            self.assertEqual(len(view["history"]), len(state["history"]))

    def test_item_text_is_capped_and_only_four_items_per_turn(self):
        state = agent_state()
        apply_dm(state, {"narration": "x", "actions": [], "items": [
            {"name": "名" * 60, "text": "说" * 900},
            {"name": "第二件", "text": "二"},
            {"name": "第三件", "text": "三"},
            {"name": "第四件", "text": "四"},
            {"name": "第五件", "text": "五"},
        ]})
        self.assertEqual(len(state["items"]), 4)
        self.assertEqual(state["items"][0]["name"], "名" * 40)
        self.assertEqual(state["items"][0]["text"], "说" * 600)

    def test_role_schema_takes_items_and_options(self):
        schema = DM_ROLE.schema
        self.assertIn("items", schema["properties"])
        self.assertIn("options", schema["properties"])
        self.assertNotIn("items", schema["required"])
        self.assertNotIn("options", schema["required"])
        validator = dnd.Draft7Validator(schema)
        self.assertTrue(validator.is_valid({"narration": "x", "actions": [], "items": [{"name": "地图", "text": "路线"}]}))
        self.assertTrue(validator.is_valid({"narration": "x", "actions": []}))
        for bad in ("不是数组", [1], [{"name": "地图"}], [{"name": "", "text": "x"}], [{"name": "x" * 41, "text": "x"}],
                    [{"name": "x", "text": "y"}] * 5):
            with self.subTest(bad=bad):
                self.assertFalse(validator.is_valid({"narration": "x", "actions": [], "items": bad}))

    def test_items_survive_a_save_and_tampering_is_rejected(self):
        state = agent_state()
        apply_dm(state, {"narration": "地图。", "actions": [], "items": [{"name": "地窖简图", "text": "暗门在第三排酒桶后。"}]})
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual([row["name"] for row in restored["items"]], ["地窖简图"])
        legacy = copy.deepcopy(state)
        del legacy["items"]
        del legacy["item_seq"]
        self.assertEqual(Game.deserialize(legacy)["items"], [])
        for bad in ("不是数组", [{"id": 0, "name": "x", "text": "y"}], [{"id": 1, "name": "", "text": "y"}],
                    [{"id": 1, "name": "x", "text": "y"}] * 41):
            with self.subTest(bad=bad):
                tampered = copy.deepcopy(state)
                tampered["items"] = bad
                with self.assertRaises(ValueError):
                    Game.deserialize(tampered)
        tampered = copy.deepcopy(state)
        tampered["item_seq"] = 0
        with self.assertRaises(ValueError):
            Game.deserialize(tampered)

    def test_a_human_dm_may_add_and_remove_items_but_adventurers_cannot(self):
        state = make_state()
        with self.assertRaises(AssertionError):
            act(state, "p1", "item_add", name="钥匙", text="一把铜钥匙")
        act(state, "dm", "item_add", name="地窖简图", text="暗门在第三排酒桶后。")
        self.assertEqual([row["name"] for row in state["items"]], ["地窖简图"])
        self.assertEqual(state["items"][0]["scene"], state["scene"])
        self.assertTrue(any(row["kind"] == "item" for row in state["history"]))
        item_id = state["items"][0]["id"]
        act(state, "dm", "item_remove", id=item_id)
        self.assertEqual(state["items"], [])
        with self.assertRaises(AssertionError):
            act(state, "dm", "item_remove", id=item_id)

    def test_the_adventure_log_is_not_cut_at_fifty_or_a_hundred_entries(self):
        state = agent_state()
        for i in range(130):
            dnd._log(state, f"第 {i} 条")
        view = Game.get_public_view(state, "p0")
        self.assertEqual(len(view["history"]), len(state["history"]))
        self.assertGreater(len(view["history"]), 100)
        self.assertEqual(view["history_total"], state["log_seq"])
        self.assertEqual(view["history_dropped"], 0)
        self.assertEqual(view["history"][-1]["text"], "第 129 条")
        for i in range(dnd._HISTORY_LIMIT + 20):
            dnd._log(state, "y")
        self.assertEqual(len(state["history"]), dnd._HISTORY_LIMIT)
        # The cap is honest: the view says how many older rows are not kept.
        capped = Game.get_public_view(state, "p0")
        self.assertEqual(len(capped["history"]), dnd._HISTORY_LIMIT)
        self.assertEqual(capped["history_total"], state["log_seq"])
        self.assertEqual(capped["history_dropped"], state["log_seq"] - dnd._HISTORY_LIMIT)




class AgentOptionTests(unittest.TestCase):
    """DM suggestions become tappable buttons and never outlive their scene."""

    OPTIONS = ["悄悄观察草丛", "与埋伏者交涉", "检查货车上的货物", "直接现身喝问"]

    def started_agent_state(self):
        state = agent_state()
        apply_dm(state, {"narration": "你们沿着车辙来到荒野道路。", "actions": [],
                         "options": list(self.OPTIONS)})
        return state

    def test_options_are_sanitised_and_published_to_every_adventurer(self):
        state = agent_state()
        apply_dm(state, {"narration": "路旁草丛里有动静。", "actions": [], "options": [
            " 悄悄观察草丛 ", "与埋伏者交涉", "悄悄观察草丛", "", 42,
            "检查货车上的货物", "直接现身喝问", "绕到货车后面", "多出来的一条",
        ]})
        self.assertEqual(state["dm_options"], self.OPTIONS)
        for pid in ("p0", "p1"):
            self.assertEqual(Game.get_public_view(state, pid)["dm_options"], self.OPTIONS)

    def test_long_missing_and_malformed_options(self):
        state = agent_state()
        apply_dm(state, {"narration": "x", "actions": [], "options": ["观" * 120]})
        self.assertEqual(state["dm_options"], ["观" * 80])
        act(state, "p0", "say", text="继续")
        apply_dm(state, {"narration": "y", "actions": []})
        self.assertEqual(state["dm_options"], [])
        act(state, "p1", "say", text="再看看")
        apply_dm(state, {"narration": "z", "actions": [], "options": "不是数组"})
        self.assertEqual(state["dm_options"], [])

    def test_a_new_message_or_travel_drops_the_suggestions(self):
        state = self.started_agent_state()
        act(state, "p0", "say", text="我先看看四周")
        self.assertEqual(state["dm_options"], [])
        apply_dm(state, {"narration": "草丛里有两个地精。", "actions": [], "options": list(self.OPTIONS)})
        self.assertEqual(state["dm_options"], self.OPTIONS)
        act(state, "p0", "say", text="我们前往【酒馆里的委托】。", intent="travel", scene="tavern")
        self.assertEqual(state["dm_options"], [])

    def test_suggestions_are_not_kept_once_combat_starts(self):
        state = agent_state()
        apply_dm(state, {"narration": "荒野道路。", "actions": [{"type": "travel", "scene": "trail"}],
                         "options": list(self.OPTIONS)})
        self.assertEqual(state["scene"], "trail")
        self.assertEqual(state["dm_options"], self.OPTIONS)
        act(state, "p0", "say", text="拔剑！")
        apply_dm(state, {"narration": "地精扑了上来。", "actions": [{"type": "encounter"}],
                         "options": list(self.OPTIONS)})
        self.assertEqual(state["phase"], "combat")
        self.assertEqual(state["dm_options"], [])

    def test_role_schema_accepts_options_but_keeps_them_optional(self):
        schema = DM_ROLE.schema
        self.assertIn("options", schema["properties"])
        self.assertNotIn("options", schema["required"])
        validator = dnd.Draft7Validator(schema)
        self.assertTrue(validator.is_valid({"narration": "x", "actions": [], "options": ["观察草丛"]}))
        self.assertTrue(validator.is_valid({"narration": "x", "actions": []}))
        for bad in ("不是数组", [1], [""], ["x" * 81], ["a", "b", "c", "d", "e"]):
            with self.subTest(bad=bad):
                self.assertFalse(validator.is_valid({"narration": "x", "actions": [], "options": bad}))

    def test_options_survive_a_save_and_tampering_is_rejected(self):
        state = self.started_agent_state()
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(restored["dm_options"], self.OPTIONS)
        legacy = copy.deepcopy(state)
        del legacy["dm_options"]
        self.assertEqual(Game.deserialize(legacy)["dm_options"], [])
        for bad in ("不是数组", ["x" * 81], ["a"] * 5, [1], [""]):
            with self.subTest(bad=bad):
                tampered = copy.deepcopy(state)
                tampered["dm_options"] = bad
                with self.assertRaises(ValueError):
                    Game.deserialize(tampered)

    def test_a_human_dm_table_has_no_suggestions(self):
        state = make_state()
        act(state, "p0", "say", text="我们去酒馆看看")
        self.assertEqual(state["dm_options"], [])
        self.assertEqual(Game.get_public_view(state, "p1")["dm_options"], [])




class ItemMentionTests(unittest.TestCase):
    """Things the text names show up in the bag or say how to get them."""

    LETTER = {"name": "贡德伦的家书",
              "text": "贡德伦·石寻者写给弟弟南德罗的短信：矿洞的图在我身上。背面画着从崔博尔小径到范达林镇的粗略路线，镇东矿洞口处打了一个叉。"}
    BACK = "你把信纸凑到晨光下翻过去。背面是炭笔画的粗线：从**崔博尔小径**到**范达林镇**，矿洞口打了一个**叉**，旁边写着“**回声矿洞**”。"

    def phandelver_state(self):
        players = [{"player_id": f"p{i}", "name": f"冒险者 {i}", "seat": i} for i in range(2)]
        state = Game.init_game({"seed": 5, "dm_mode": "agent", "adventure": "phandelver"}, players)
        for i, cls in enumerate(("fighter", "wizard")):
            act(state, f"p{i}", "choose", class_id=cls, species="human", background="sage")
            act(state, f"p{i}", "ready")
        return state

    def test_a_letter_with_a_map_on_its_back_becomes_a_bag_item(self):
        state = self.phandelver_state()
        apply_dm(state, {"narration": self.BACK, "actions": [], "items": [self.LETTER]})
        names = [row["name"] for row in state["items"]]
        self.assertEqual(names, ["贡德伦的家书", "家书背面的地图"])
        back = state["items"][1]
        self.assertEqual(back["derived_from"], state["items"][0]["id"])
        self.assertIn("回声矿洞", back["text"])
        self.assertNotIn("**", back["text"])
        # Asking for the letter again must not create a second copy.
        act(state, "p0", "say", text="再看看那封信")
        apply_dm(state, {"narration": "还是那封信。", "actions": [], "items": [self.LETTER]})
        self.assertEqual([row["name"] for row in state["items"] if row.get("derived_from")], ["家书背面的地图"])

    def test_old_saves_get_the_backfilled_item_on_load(self):
        state = self.phandelver_state()
        state["items"] = [{"id": 1, "name": "贡德伦的家书", "text": self.LETTER["text"], "scene": state["scene"]}]
        state["item_seq"] = 1
        state["history"] = [{"seq": 1, "text": self.BACK, "actors": [], "kind": "narration"}]
        state["log_seq"] = 1
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual([row["name"] for row in restored["items"]], ["贡德伦的家书", "家书背面的地图"])
        self.assertIn("回声矿洞", restored["items"][1]["text"])
        again = Game.deserialize(json.loads(json.dumps(Game.serialize(restored))))
        self.assertEqual(len(again["items"]), 2)

    def test_links_report_owned_and_how_to_get(self):
        state = self.phandelver_state()
        apply_dm(state, {"narration": self.BACK, "actions": [], "items": [self.LETTER]})
        links = {row["key"]: row for row in Game.get_public_view(state, "p0")["item_links"]}
        self.assertTrue(links["family_letter"]["owned"])
        self.assertTrue(links["letter_back_map"]["owned"])
        self.assertIn("回声矿洞", links["letter_back_map"]["text"])
        self.assertFalse(links["mine_map"]["owned"])
        self.assertIn("克拉格茅城堡", links["mine_map"]["hint"])
        self.assertFalse(links["cargo_manifest"]["owned"])
        self.assertIn("伏击现场", links["cargo_manifest"]["hint"])
        nouns = {row["term"] for row in Game.get_public_view(state, "p0")["item_nouns"]}
        self.assertIn("地图", nouns)
        self.assertIn("铜钥匙", nouns)
        # The other module keeps only the shared entries.
        border = {row["key"] for row in Game.get_public_view(agent_state(), "p0")["item_links"]}
        self.assertNotIn("mine_map", border)
        self.assertIn("potion", border)

    def test_maps_carry_a_drawn_picture_and_other_items_do_not(self):
        from pathlib import Path
        lair = {"name": "炭笔巢穴地图", "text": "沿崔博尔小径向北，过溪涧后沿河岸东行，岩壁下的藤蔓后有洞口，写着「克拉格茅」。背面另有一行歪斜的通用语。"}
        self.assertEqual(dnd._item_art(lair), ("/static/assets/dnd_starter_set/items/dnd_map_lair_map.jpg?v=1", False))
        back = {"name": "家书背面的地图", "text": "背面是炭笔画的粗线。", "derived_from": 2}
        entry = dnd._catalog_entry(back, "phandelver")
        self.assertEqual(dnd._item_art(back, entry), ("/static/assets/dnd_starter_set/items/dnd_map_letter_back_map.jpg?v=1", False))
        self.assertEqual(dnd._item_art({"name": "某张陌生地图"}), ("/static/assets/dnd_starter_set/items/dnd_map_generic_map.jpg?v=1", True))
        self.assertEqual(dnd._item_art({"name": "铜钥匙"}), ("", False))
        for key in ("lair_map", "letter_back_map", "mine_map", "cellar_map", "generic_map"):
            path = Path(__file__).resolve().parents[1] / "static/assets/dnd_starter_set/items" / f"dnd_map_{key}.jpg"
            with self.subTest(key=key):
                self.assertTrue(path.is_file(), path)
        state = self.phandelver_state()
        apply_dm(state, {"narration": "地精怀里有一张炭笔地图。", "actions": [],
                         "items": [{"name": "炭笔巢穴地图", "text": lair["text"]}]})
        items = Game.get_public_view(state, "p0")["items"]
        self.assertEqual([row["name"] for row in items], ["炭笔巢穴地图"])
        self.assertEqual(items[0]["art"], "/static/assets/dnd_starter_set/items/dnd_map_lair_map.jpg?v=1")
        self.assertFalse(items[0]["art_sketch"])

    def test_catalog_items_carry_their_pictures_and_the_files_exist(self):
        from pathlib import Path
        root = Path(__file__).resolve().parents[1]
        with_art = [entry for entry in dnd.ITEM_CATALOG if entry.get("art")]
        self.assertGreaterEqual(len(with_art), 15)
        for entry in with_art:
            with self.subTest(entry=entry["id"]):
                art, sketch = dnd._item_art({"name": entry["name"]}, entry)
                self.assertEqual(art, entry["art"] + "?v=1")
                self.assertFalse(sketch)
                self.assertTrue((root / entry["art"].lstrip("/")).is_file(), entry["art"])

    def test_a_sketch_drawn_in_the_narration_ends_up_in_the_bag(self):
        state = self.phandelver_state()
        state["history"] = [
            {"seq": 1, "text": "望风者从怀里摸出一截木炭，蹲在泥地上**画出一幅简图**：崔森德庄园正屋后有一道塌了半边的石阶，通往旧酒窖。",
             "actors": [], "kind": "narration"},
            {"seq": 2, "text": "他放下木炭：“**地图你们带走**，只求别说是谁画的。”", "actors": [], "kind": "narration"},
        ]
        state["log_seq"] = 2
        dnd._derive_items(state, log=False)
        dnd._derive_items(state, log=False)
        self.assertEqual([row["name"] for row in state["items"]], ["望风者的木炭简图"])
        row = state["items"][0]
        self.assertEqual(row["derived_from"], "narration")
        self.assertIn("崔森德庄园", row["text"])
        self.assertNotIn("**", row["text"])
        entry = dnd._catalog_entry(row, "phandelver")
        self.assertEqual(entry["id"], "manor_sketch")
        self.assertEqual(dnd._item_art(row, entry)[0], "/static/assets/dnd_starter_set/items/dnd_map_manor_sketch.jpg?v=1")

    def test_marks_show_their_picture_without_being_owned(self):
        state = self.phandelver_state()
        links = {row["key"]: row for row in Game.get_public_view(state, "p0")["item_links"]}
        emblem = links["black_spider_emblem"]
        self.assertTrue(emblem["showcase"])
        self.assertFalse(emblem["owned"])
        self.assertEqual(emblem["art"], "/static/assets/dnd_starter_set/items/dnd_item_black_spider_emblem.jpg?v=1")
        self.assertIn("黑蜘蛛", emblem["note"])
        # A plain item nobody holds shows no picture, only where to get it.
        self.assertFalse(links["cargo_manifest"]["owned"])
        self.assertEqual(links["cargo_manifest"]["art"], "")


if __name__ == "__main__":
    unittest.main()
