"""Contract tests for the per-game server hook layer.

``app.py`` keeps generic room, session, save/load, and bot scheduling.
Anything that depends on a specific game is declared on that game's class as
``SERVER_HOOKS`` (see ``game/server_hooks.py``). These tests pin that boundary
and the generic machinery that reads the declarations.
"""

import ast
import asyncio
import json
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import AsyncMock, MagicMock, patch

import app
from game import get_game, list_games
from game.agent_runtime import AgentRole
from game.server_hooks import (
    ACTIVE_GAME_GUARDS,
    DEFAULT_ACTIVE_GAME_MESSAGE,
    GameServerHooks,
    GameTimer,
    build_server_hooks,
    get_server_hooks,
    pending_timeout_deadline,
    public_bot_action,
)

REPO_ROOT = Path(__file__).resolve().parents[1]

GAME_API_ROUTES = (
    "/api/aidixit/card",
    "/api/aidixit/decks",
    "/api/bomb_busters/missions",
    "/api/bomb_busters/missions/{mission_number}/help",
    "/api/carcassonne/templates",
    "/api/decrypto/bot_strategies",
    "/api/decrypto/word_packs",
    "/api/guandan/checkpoints",
    "/api/sky_team/scenarios",
)
GAME_STATIC_MOUNTS = (
    "/static/carcassonne",
    "/static/codenames/pictures",
    "/static/cards",
    "/static/find_diff",
    "/static/heat",
    "/static/isle_of_skye",
    "/static/patchwork",
    "/static/project_l",
)
LEGACY_GAME_SPECIFIC_NAMES = (
    "on_bomb_busters_select_mission",
    "on_the_crew_restart",
    "bomb_busters_mission_catalog",
    "bomb_busters_mission_help",
    "guandan_checkpoints",
    "carcassonne_templates",
    "decrypto_bot_strategies",
    "decrypto_word_packs",
    "sky_team_scenarios",
    "aidixit_card",
    "aidixit_decks",
    "_restore_skull_king_for_reconnect",
    "_restore_deception_for_reconnect",
    "_restore_private_card_game_for_reconnect",
    "_has_live_boomerang_save",
    "_has_unfinished_deception_save",
    "_has_unfinished_skull_king_save",
    "_schedule_halli_flip_reveal",
    "_schedule_halli_flip_wait",
    "_schedule_six_nimmt_timeout",
    "_schedule_find_diff_timeout",
    "_schedule_fake_artist_timeout",
    "_schedule_word_decode_timeout",
    "_schedule_mind_the_lines_timeout",
)


class HookDeclarationTests(unittest.TestCase):
    def test_every_game_declares_buildable_hooks(self):
        for game_def in list_games():
            with self.subTest(game=game_def.game_id):
                hooks = get_server_hooks(game_def)
                self.assertIsInstance(hooks, GameServerHooks)
                self.assertIn(hooks.active_game_guard, ACTIVE_GAME_GUARDS)
                names = [timer.name for timer in hooks.timers]
                self.assertEqual(len(names), len(set(names)))

    def test_mapping_declarations_are_normalised(self):
        self.assertIs(build_server_hooks(None), get_server_hooks(None))
        hooks = build_server_hooks({"hide_config_seed": True, "timers": []})
        self.assertTrue(hooks.hide_config_seed)
        self.assertEqual(hooks.timers, ())
        self.assertEqual(
            GameServerHooks(bot_action_visibility=["sell"]).bot_action_visibility,
            frozenset({"sell"}),
        )

    def test_invalid_declarations_are_rejected(self):
        with self.assertRaises(TypeError):
            build_server_hooks({"no_such_hook": True})
        with self.assertRaises(ValueError):
            GameServerHooks(active_game_guard="sometimes")
        with self.assertRaises(ValueError):
            GameServerHooks(bot_action_visibility="maybe")
        with self.assertRaises(ValueError):
            GameServerHooks(bot_delay_ms=-1)
        with self.assertRaises(TypeError):
            GameServerHooks(timers=(object(),))
        with self.assertRaises(TypeError):
            GameServerHooks(bot_action_visibility=b"raw")
        with self.assertRaises(TypeError):
            GameServerHooks(bot_action_visibility={1, 2})
        with self.assertRaises(TypeError):
            GameServerHooks(bot_action_visibility=7)
        with self.assertRaises(TypeError):
            GameServerHooks(room_min_players=3)
        with self.assertRaises(TypeError):
            GameServerHooks(start_min_players=3)

    def test_halli_galli_separates_reveal_from_notification_timer(self):
        timers = {timer.name: timer for timer in get_server_hooks(get_game("halli_galli")).timers}
        self.assertEqual(set(timers), {"flip_reveal", "flip_wait"})
        self.assertTrue(timers["flip_reveal"].emit_when_no_events)
        self.assertTrue(timers["flip_reveal"].bump_state_version)
        self.assertTrue(timers["flip_wait"].emit_when_no_events)
        self.assertFalse(timers["flip_wait"].bump_state_version)
        self.assertFalse(timers["flip_wait"].schedule_when_past)

    def test_load_only_guards_do_not_block_downloads(self):
        load_only = {"boomerang_australia", "challengers", "cheaty_mages", "for_sale", "las_vegas", "love_letter"}
        for game_def in list_games():
            hooks = get_server_hooks(game_def)
            self.assertEqual(
                hooks.blocks_room_load and not hooks.blocks_save_download,
                game_def.game_id in load_only,
                game_def.game_id,
            )


    def test_agent_role_declarations_are_validated(self):
        judge = AgentRole(name="judge", responsibility="Judge the round")
        hooks = GameServerHooks(agent_roles=[judge], agent_rules="rules")
        self.assertEqual(hooks.agent_roles, (judge,))
        with self.assertRaises(TypeError):
            GameServerHooks(agent_roles=("judge",))
        with self.assertRaises(ValueError):
            GameServerHooks(agent_roles=(judge, judge))
        with self.assertRaises(TypeError):
            GameServerHooks(agent_request="not callable")
        with self.assertRaises(TypeError):
            GameServerHooks(agent_apply=7)

    def test_hooks_module_has_no_import_time_agent_runtime_dependency(self):
        # scripts/benchmark_guandan.py loads game/server_hooks.py in an isolated
        # runtime that captures only a fixed set of game modules.
        tree = ast.parse((REPO_ROOT / "game/server_hooks.py").read_text(encoding="utf-8"))
        module_imports = []
        for node in tree.body:
            if isinstance(node, ast.Import):
                module_imports.extend(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom):
                module_imports.append(node.module or "")
        self.assertNotIn("game.agent_runtime", module_imports)


class AppBoundaryTests(unittest.TestCase):
    def test_app_module_contains_no_game_id_literal_except_the_default(self):
        tree = ast.parse((REPO_ROOT / "app.py").read_text(encoding="utf-8"))
        game_ids = {game.game_id for game in list_games()}
        allowed = set()
        for node in tree.body:
            if isinstance(node, ast.Assign) and any(
                isinstance(target, ast.Name) and target.id == "DEFAULT_GAME_TYPE"
                for target in node.targets
            ):
                allowed.add((node.value.lineno, node.value.value))
        offenders = [
            (node.lineno, node.value)
            for node in ast.walk(tree)
            if isinstance(node, ast.Constant) and isinstance(node.value, str) and node.value in game_ids
        ]
        self.assertEqual(offenders, sorted(allowed))

    def test_game_specific_server_functions_left_app(self):
        for name in LEGACY_GAME_SPECIFIC_NAMES:
            with self.subTest(name=name):
                self.assertFalse(hasattr(app, name))

    def test_game_routes_and_mounts_precede_the_shared_static_mount(self):
        paths = [getattr(route, "path", None) for route in app.fastapi_app.routes]
        for path in (*GAME_API_ROUTES, *GAME_STATIC_MOUNTS):
            with self.subTest(path=path):
                self.assertIn(path, paths)
        static_index = paths.index("/static")
        for path in GAME_STATIC_MOUNTS:
            with self.subTest(path=path):
                self.assertLess(paths.index(path), static_index)

    def test_game_socket_events_are_registered_by_name(self):
        self.assertEqual(
            sorted(app.GAME_SOCKET_EVENTS),
            ["bomb_busters:select_mission", "the_crew:restart"],
        )


class PublicBotActionTests(unittest.TestCase):
    def test_visibility_modes(self):
        action = {"type": "play", "card_ids": [1]}
        self.assertEqual(public_bot_action("raw", action), action)
        self.assertEqual(public_bot_action("type", action), {"type": "play"})
        self.assertEqual(public_bot_action({"play", "pass"}, action), {"type": "play"})
        self.assertEqual(public_bot_action({"pass"}, action), action)
        self.assertEqual(public_bot_action(lambda _action: {"type": "resolve"}, action), {"type": "resolve"})

    def test_declared_visibility_keeps_private_bot_actions_private(self):
        secret = {"type": "play", "card_ids": [1, 2], "value": 3}
        self.assertEqual(app._public_bot_action("the_crew", secret), {"type": "play"})
        self.assertEqual(app._public_bot_action("red_doors", {"type": "anything"}), {"type": "resolve"})
        self.assertEqual(app._public_bot_action("for_sale", {"type": "sell", "cards": [1]}), {"type": "sell"})
        self.assertEqual(
            app._public_bot_action("for_sale", {"type": "bid", "amount": 3}),
            {"type": "bid", "amount": 3},
        )
        self.assertEqual(app._public_bot_action("cabo", secret), secret)

    def test_pending_timeout_deadline_shape(self):
        state = {"pending_timeout": {"at_ms": 1234, "type": "guess"}}
        self.assertEqual(pending_timeout_deadline(state), (1234, None))
        self.assertEqual(pending_timeout_deadline(state, pending_type="guess"), (1234, None))
        self.assertIsNone(pending_timeout_deadline(state, pending_type="vote"))
        self.assertIsNone(pending_timeout_deadline({"pending_timeout": {"at_ms": 0}}))
        self.assertIsNone(pending_timeout_deadline({"pending_timeout": {"at_ms": "soon"}}))
        self.assertIsNone(pending_timeout_deadline({}))


class _RoomStateTestCase(unittest.TestCase):
    def setUp(self):
        self.old_rooms, self.old_data = dict(app.ROOMS), app.DATA_DIR
        app.ROOMS.clear()
        self.temp = TemporaryDirectory()
        app.DATA_DIR = self.temp.name

    def tearDown(self):
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.DATA_DIR = self.old_data
        self.temp.cleanup()

    def add_room(self, room_id, game_type, *, game_over=False, status="in_game"):
        room = app.Room(
            room_id=room_id, game_type=game_type, status=status,
            game_state={"game_over": game_over},
        )
        app.ROOMS[room_id] = room
        return room

    def write_save(self, room_id, game_type, *, game_over=False):
        room_dir = os.path.join(self.temp.name, room_id)
        os.makedirs(room_dir, exist_ok=True)
        with open(os.path.join(room_dir, "1.save"), "w", encoding="utf-8") as handle:
            json.dump({
                "room_id": room_id,
                "game_type": game_type,
                "game_state": {"game_over": game_over},
            }, handle)


class ActiveGameGuardTests(_RoomStateTestCase):
    def test_live_room_blocks_download_and_load_with_declared_messages(self):
        self.add_room("crew", "the_crew")
        self.assertEqual(
            app._active_game_block_message("crew", for_load=False),
            "This The Crew mission is still active. Reconnect to the existing room.",
        )
        self.assertEqual(
            app._active_game_block_message("crew", for_load=True),
            DEFAULT_ACTIVE_GAME_MESSAGE,
        )

    def test_load_only_guard_leaves_download_available(self):
        self.add_room("letter", "love_letter")
        self.assertIsNone(app._active_game_block_message("letter", for_load=False))
        self.assertEqual(
            app._active_game_block_message("letter", for_load=True),
            DEFAULT_ACTIVE_GAME_MESSAGE,
        )

    def test_unfinished_save_blocks_without_a_live_room(self):
        self.write_save("case", "deception")
        self.assertEqual(
            app._active_game_block_message("case", for_load=False),
            "This Deception case is still active. Reconnect to the existing room.",
        )
        self.assertEqual(
            app._active_game_block_message("case", for_load=True),
            DEFAULT_ACTIVE_GAME_MESSAGE,
        )

    def test_live_guard_ignores_a_finished_save(self):
        self.write_save("grid", "power_grid", game_over=True)
        self.assertIsNone(app._active_game_block_message("grid", for_load=False))
        self.assertIsNone(app._active_game_block_message("grid", for_load=True))

    def test_finished_room_and_unguarded_games_never_block(self):
        self.add_room("done", "the_crew", game_over=True)
        self.assertIsNone(app._active_game_block_message("done", for_load=False))
        self.add_room("plain", "cabo")
        self.assertIsNone(app._active_game_block_message("plain", for_load=False))
        self.assertIsNone(app._active_game_block_message("plain", for_load=True))
        self.write_save("plain-save", "cabo")
        self.assertIsNone(app._active_game_block_message("plain-save", for_load=True))


class _StubModule:
    @staticmethod
    def get_public_view(state, player_id):
        return {"you": player_id, "players": sorted(state.get("players", {}))}


class _StubDefinition:
    def __init__(self, game_id):
        self.game_id = game_id
        self.module = _StubModule()

    def deserialize(self, state):
        return json.loads(json.dumps(state))


class ReconnectRestoreTests(_RoomStateTestCase):
    def payload(self, game_type, state):
        return {
            "game_type": game_type,
            "state_version": 7,
            "host_player_id": "p0",
            "source_room_ids": [],
            "players": [{
                "player_id": "p0", "name": "P0", "seat": 0, "is_bot": False,
                "ready": True, "reconnect_token": "tok",
            }],
            "game_state": state,
        }

    def restore(self, payload, token="tok", room_id="restored"):
        definition = _StubDefinition(payload["game_type"])
        with patch.object(app, "_load_latest_save", return_value=payload), \
                patch.object(app, "_get_game_definition", return_value=definition):
            return app._restore_room_for_reconnect(room_id, "p0", token)

    def test_deception_restore_forgets_the_creator(self):
        payload = self.payload("deception", {
            "config": {"mode": "case"}, "game_over": False, "roles": {"p0": "investigator"},
        })
        room = self.restore(payload)
        self.assertIsNotNone(room)
        self.assertIsNone(room.host_player_id)
        self.assertEqual(room.state_version, 7)
        self.assertEqual(room.game_config, {"mode": "case"})
        self.assertIs(app.ROOMS["restored"], room)

    def test_private_card_game_restore_keeps_the_creator(self):
        payload = self.payload("the_crew", {
            "config": {"edition": 2}, "game_over": False, "players": {"p0": {}},
        })
        room = self.restore(payload)
        self.assertIsNotNone(room)
        self.assertEqual(room.host_player_id, "p0")

    def test_restore_requires_a_matching_token_and_an_opted_in_game(self):
        payload = self.payload("the_crew", {
            "config": {}, "game_over": False, "players": {"p0": {}},
        })
        self.assertIsNone(self.restore(payload, token="wrong"))
        self.assertIsNone(self.restore(payload, token=[]))
        self.assertIsNone(self.restore(payload, room_id="../outside"))
        self.assertIsNone(self.restore(self.payload("cabo", {
            "config": {}, "game_over": False, "players": {"p0": {}},
        })))
        self.assertEqual(app.ROOMS, {})


class GenericTimerTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_rooms, self.old_data = dict(app.ROOMS), app.DATA_DIR
        app.ROOMS.clear()
        self.temp = TemporaryDirectory()
        app.DATA_DIR = self.temp.name
        self.room = app.Room(
            room_id="timer-room", game_type="cabo", status="in_game",
            state_version=3, auto_save=True,
            game_state={"game_over": False},
        )
        app.ROOMS[self.room.room_id] = self.room
        self.emit_game_state = AsyncMock()
        self.emit_room_state = AsyncMock()
        self.emit_room_list_update = AsyncMock()
        self.save_room_state = MagicMock()
        self.run_bots = AsyncMock()
        self.patches = [
            patch.object(app, "_emit_game_state", self.emit_game_state),
            patch.object(app, "_emit_room_state", self.emit_room_state),
            patch.object(app, "_emit_room_list_update", self.emit_room_list_update),
            patch.object(app, "_save_room_state", self.save_room_state),
            patch.object(app, "_maybe_run_bots", self.run_bots),
        ]
        for item in self.patches:
            item.start()

    async def asyncTearDown(self):
        for item in self.patches:
            item.stop()
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.DATA_DIR = self.old_data
        self.temp.cleanup()

    @staticmethod
    def _count_arms():
        calls = []

        def fake_create_task(coro, *args, **kwargs):
            calls.append(coro)
            coro.close()
            return MagicMock()

        return calls, patch.object(app.asyncio, "create_task", fake_create_task)

    async def test_resolve_timer_bumps_version_saves_and_broadcasts(self):
        timer = GameTimer("resolve", lambda _state: (0, None), lambda _state, _now: [{"type": "tick"}])
        app._schedule_game_timer(self.room, timer)
        await asyncio.sleep(0.01)
        self.assertEqual(self.room.state_version, 4)
        self.save_room_state.assert_called_once_with(self.room)
        self.emit_game_state.assert_awaited_once_with(self.room, [{"type": "tick"}])
        self.run_bots.assert_awaited_once_with(self.room)
        self.assertNotIn("resolve", self.room.timers)

    async def test_notification_timer_does_not_bump_or_save(self):
        timer = GameTimer(
            "notify", lambda _state: (0, None), lambda _state, _now: [],
            emit_when_no_events=True, bump_state_version=False,
        )
        app._schedule_game_timer(self.room, timer)
        await asyncio.sleep(0.01)
        self.assertEqual(self.room.state_version, 3)
        self.save_room_state.assert_not_called()
        self.emit_game_state.assert_awaited_once_with(self.room, None)
        self.run_bots.assert_awaited_once_with(self.room)

    async def test_timer_without_events_keeps_its_key_and_changes_nothing(self):
        timer = GameTimer("idle", lambda _state: (0, None), lambda _state, _now: None)
        app._schedule_game_timer(self.room, timer)
        await asyncio.sleep(0.01)
        self.assertEqual(self.room.state_version, 3)
        self.emit_game_state.assert_not_awaited()
        self.assertEqual(self.room.timers["idle"], (0, None))

    async def test_game_over_after_a_timer_notifies_once(self):
        def resolve(state, _now):
            state["game_over"] = True
            return [{"type": "ended"}]

        timer = GameTimer("finish", lambda _state: (0, None), resolve)
        app._schedule_game_timer(self.room, timer)
        await asyncio.sleep(0.01)
        self.assertEqual(self.room.status, "game_over")
        self.emit_room_state.assert_awaited_once_with(self.room)
        self.emit_room_list_update.assert_awaited_once_with()

    async def test_same_deadline_is_armed_once_and_a_new_deadline_rearms(self):
        calls, patcher = self._count_arms()
        timer = GameTimer("dedupe", lambda state: (state["deadline_ms"], None), lambda _state, _now: [])
        self.room.game_state["deadline_ms"] = app._now_ms() + 60000
        with patcher:
            app._schedule_game_timer(self.room, timer)
            app._schedule_game_timer(self.room, timer)
            self.assertEqual(len(calls), 1)
            self.room.game_state["deadline_ms"] += 1000
            app._schedule_game_timer(self.room, timer)
            self.assertEqual(len(calls), 2)
        self.assertEqual(self.room.timers["dedupe"], (self.room.game_state["deadline_ms"], None))

    async def test_past_deadline_is_not_armed_for_notification_timers(self):
        calls, patcher = self._count_arms()
        timer = GameTimer(
            "past", lambda _state: (app._now_ms() - 1, None), lambda _state, _now: [],
            emit_when_no_events=True, bump_state_version=False, schedule_when_past=False,
        )
        with patcher:
            app._schedule_game_timer(self.room, timer)
        self.assertEqual(calls, [])
        self.assertNotIn("past", self.room.timers)

    async def test_inactive_room_clears_pending_timer_keys(self):
        self.room.timers["stale"] = (1, None)
        self.room.status = "lobby"
        app._schedule_game_timer(self.room, GameTimer("stale", lambda _state: (1, None), lambda _s, _n: []))
        self.assertNotIn("stale", self.room.timers)

    async def test_declared_timers_are_armed_through_hooks(self):
        calls, patcher = self._count_arms()
        self.room.game_type = "six_nimmt"
        self.room.game_state = {"game_over": False, "pending_timeout": {"at_ms": 1}}
        with patcher:
            app._schedule_game_timers(self.room)
        self.assertEqual(len(calls), 1)
        self.assertEqual(self.room.timers["pending_timeout"], (1, None))


if __name__ == "__main__":
    unittest.main()
