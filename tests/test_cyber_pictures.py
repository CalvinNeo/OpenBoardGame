import asyncio
import copy
import json
import re
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import AsyncMock, patch

from jsonschema import Draft7Validator

import app
from game import cyber_pictures
from game.cyber_pictures import CyberPicturesGame as Game, TOOL_KEYS
from game.definitions import CYBER_PICTURES_ACTION_SCHEMA
from tests.test_room_session import DummySio


IMAGES = [f"photo-{index:02d}.jpg" for index in range(32)]


def players(count=3):
    names = ["Alice", "Bob", "Carol", "Daria", "Evan"]
    return [
        {
            "player_id": f"player-{index}",
            "name": names[index],
            "seat": index,
            "is_bot": index > 0,
        }
        for index in range(count)
    ]


def new_game(count=3):
    with patch.object(cyber_pictures, "_load_image_files", return_value=list(IMAGES)):
        return Game.init_game({}, players(count))


def act(state, player_id, action):
    events, error = Game.apply_action(state, player_id, action)
    if error:
        raise AssertionError(error)
    return events


def finish_round(state):
    """Drive crafting and guessing to the scoring screen with legal actions."""
    for pid in state["turn_order"]:
        tool_key = TOOL_KEYS[state["players"][pid]["tool_index"]]
        act(state, pid, {"type": "submit_crafting", "submission": cyber_pictures._bot_submission(tool_key)})
    for pid in state["turn_order"]:
        guesses = {
            work_id: "A1"
            for work_id in state["work_order"]
            if state["work_map"][work_id] != pid
        }
        act(state, pid, {"type": "submit_guesses", "guesses": guesses})


class CyberPicturesNextRoundTests(unittest.TestCase):
    def test_next_round_waits_for_every_player(self):
        state = new_game()
        finish_round(state)
        self.assertEqual(state["phase"], "scoring")

        order = state["turn_order"]
        for index, pid in enumerate(order[:-1]):
            self.assertEqual(Game.get_legal_actions(state, pid), ["next_round"])
            act(state, pid, {"type": "next_round"})
            self.assertEqual(state["phase"], "scoring")
            self.assertEqual(state["round"], 1)
            self.assertEqual(state["next_round_ready"], order[: index + 1])
            self.assertEqual(Game.get_legal_actions(state, pid), [])

        _, error = Game.apply_action(state, order[0], {"type": "next_round"})
        self.assertEqual(error, "already ready")

        act(state, order[-1], {"type": "next_round"})
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["phase"], "crafting")
        self.assertEqual(state["next_round_ready"], [])
        self.assertEqual(state["submissions"], {})

    def test_view_reports_ready_state_per_viewer(self):
        state = new_game()
        finish_round(state)
        order = state["turn_order"]

        view = Game.get_public_view(state, order[0])
        self.assertTrue(view["allow_next_round"])
        self.assertFalse(view["you_ready"])
        self.assertEqual(view["next_round_ready"], [])
        self.assertEqual(view["next_round_total"], 3)
        self.assertEqual([player["ready"] for player in view["players"]], [False, False, False])

        act(state, order[0], {"type": "next_round"})

        ready_view = Game.get_public_view(state, order[0])
        self.assertFalse(ready_view["allow_next_round"])
        self.assertTrue(ready_view["you_ready"])
        self.assertEqual(ready_view["next_round_ready"], [order[0]])
        self.assertEqual([player["ready"] for player in ready_view["players"]], [True, False, False])

        other_view = Game.get_public_view(state, order[1])
        self.assertTrue(other_view["allow_next_round"])
        self.assertFalse(other_view["you_ready"])
        self.assertEqual(other_view["next_round_ready"], [order[0]])

        spectator_view = Game.get_public_view(state, "outsider")
        self.assertFalse(spectator_view["allow_next_round"])
        self.assertFalse(spectator_view["you_ready"])
        self.assertEqual(spectator_view["next_round_total"], 3)

    def test_bot_confirms_next_round_immediately(self):
        state = new_game()
        finish_round(state)
        bot_id = state["turn_order"][1]

        action = Game.bot_move(state, bot_id)
        self.assertEqual(action, {"type": "next_round", "delay_ms": 0})
        payload = {key: value for key, value in action.items() if key != "delay_ms"}
        self.assertTrue(Draft7Validator(CYBER_PICTURES_ACTION_SCHEMA).is_valid(payload), payload)

        act(state, bot_id, payload)
        self.assertIsNone(Game.bot_move(state, bot_id))
        self.assertEqual(Game.get_legal_actions(state, bot_id), [])
        self.assertEqual(state["next_round_ready"], [bot_id])
        self.assertEqual(state["round"], 1)

    def test_bots_never_block_the_human(self):
        state = new_game()
        finish_round(state)
        order = state["turn_order"]
        human_id, bots = order[0], order[1:]

        for bot_id in bots:
            action = Game.bot_move(state, bot_id)
            self.assertIsNotNone(action)
            act(state, bot_id, {"type": "next_round"})

        self.assertEqual(state["phase"], "scoring")
        self.assertEqual(state["round"], 1)
        self.assertEqual(state["next_round_ready"], bots)

        act(state, human_id, {"type": "next_round"})
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["phase"], "crafting")
        self.assertEqual(state["next_round_ready"], [])

    def test_ready_state_survives_save_and_load(self):
        state = new_game()
        finish_round(state)
        order = state["turn_order"]
        act(state, order[0], {"type": "next_round"})

        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(restored["next_round_ready"], [order[0]])
        self.assertFalse(Game.get_public_view(restored, order[0])["allow_next_round"])
        self.assertEqual(Game.get_legal_actions(restored, order[0]), [])
        self.assertEqual(Game.get_legal_actions(restored, order[1]), ["next_round"])

        for pid in order[1:]:
            act(restored, pid, {"type": "next_round"})
        self.assertEqual(restored["round"], 2)

    def test_old_saved_state_without_ready_list_still_works(self):
        state = new_game()
        finish_round(state)
        state.pop("next_round_ready", None)
        order = state["turn_order"]

        self.assertEqual(Game.get_legal_actions(state, order[0]), ["next_round"])
        view = Game.get_public_view(state, order[0])
        self.assertTrue(view["allow_next_round"])
        self.assertEqual(view["next_round_ready"], [])

        for pid in order:
            act(state, pid, {"type": "next_round"})
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["next_round_ready"], [])

    def test_next_round_is_rejected_outside_scoring(self):
        state = new_game()
        before = copy.deepcopy(state)
        _, error = Game.apply_action(state, state["turn_order"][0], {"type": "next_round"})
        self.assertEqual(error, "invalid action")
        self.assertEqual(state, before)

    def test_last_round_ends_without_next_round(self):
        state = new_game()
        for _ in range(cyber_pictures.TOTAL_ROUNDS):
            finish_round(state)
            if state["phase"] == "scoring":
                for pid in state["turn_order"]:
                    act(state, pid, {"type": "next_round"})

        self.assertEqual(state["round"], cyber_pictures.TOTAL_ROUNDS)
        self.assertEqual(state["phase"], "ended")
        self.assertTrue(state["game_over"])
        for pid in state["turn_order"]:
            self.assertEqual(Game.get_legal_actions(state, pid), [])
            self.assertIsNone(Game.bot_move(state, pid))
        view = Game.get_public_view(state, state["turn_order"][0])
        self.assertFalse(view["allow_next_round"])

    def test_bots_can_finish_a_full_game(self):
        state = new_game()
        for _ in range(2000):
            if state.get("game_over"):
                break
            progressed = False
            for pid in state["turn_order"]:
                action = Game.bot_move(state, pid)
                if not action:
                    continue
                payload = {key: value for key, value in action.items() if key != "delay_ms"}
                self.assertTrue(Draft7Validator(CYBER_PICTURES_ACTION_SCHEMA).is_valid(payload), payload)
                act(state, pid, payload)
                progressed = True
                break
            self.assertTrue(progressed, state["phase"])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["round"], cyber_pictures.TOTAL_ROUNDS)


class CyberPicturesRoomTests(unittest.IsolatedAsyncioTestCase):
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

    async def _create_room(self):
        with patch.object(cyber_pictures, "_load_image_files", return_value=list(IMAGES)):
            await app.on_room_create("alice", {"name": "Alice", "game_type": "cyber_pictures"})
            room = app.ROOMS[app.SESSIONS["alice"]["room_id"]]
            await app.on_room_add_bot("alice", {})
            await app.on_room_add_bot("alice", {})
            for player in room.players:
                player.ready = True
            await app.on_room_start("alice", {})
        return room

    async def _play_round(self, room):
        for player in room.players:
            state = room.game_state
            tool_key = TOOL_KEYS[state["players"][player.player_id]["tool_index"]]
            action = {"type": "submit_crafting", "submission": cyber_pictures._bot_submission(tool_key)}
            if player.is_bot:
                _, error = await app._apply_game_action(room, Game, player.player_id, action)
                self.assertIsNone(error)
            else:
                await app.on_game_action(player.socket_id, {"action": action})
        self.assertEqual(room.game_state["phase"], "guessing")
        for player in room.players:
            state = room.game_state
            guesses = {
                work_id: "A1"
                for work_id in state["work_order"]
                if state["work_map"][work_id] != player.player_id
            }
            action = {"type": "submit_guesses", "guesses": guesses}
            if player.is_bot:
                _, error = await app._apply_game_action(room, Game, player.player_id, action)
                self.assertIsNone(error)
            else:
                await app.on_game_action(player.socket_id, {"action": action})

    async def test_bots_confirm_next_round_at_once_and_wait_for_human(self):
        with patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            room = await self._create_room()
            await self._play_round(room)
        self.assertEqual(room.game_state["phase"], "scoring")
        bots = {player.player_id for player in room.players if player.is_bot}
        human = next(player for player in room.players if not player.is_bot)

        loop = asyncio.get_running_loop()
        started = loop.time()
        await app._maybe_run_bots(room)
        while len(room.game_state.get("next_round_ready", [])) < len(bots):
            if loop.time() - started > 5:
                self.fail("bots did not confirm Next Round")
            await asyncio.sleep(0.05)
        elapsed = loop.time() - started

        self.assertLess(elapsed, 3.0)
        self.assertEqual(set(room.game_state["next_round_ready"]), bots)
        self.assertEqual(room.game_state["phase"], "scoring")
        self.assertEqual(room.game_state["round"], 1)

        view = Game.get_public_view(room.game_state, human.player_id)
        self.assertTrue(view["allow_next_round"])
        self.assertEqual(view["next_round_total"], len(room.players))

        with patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            app.sio.emits.clear()
            await app.on_game_action(human.socket_id, {"action": {"type": "next_round"}})
        self.assertEqual(room.game_state["round"], 2)
        self.assertEqual(room.game_state["phase"], "crafting")
        self.assertEqual(room.game_state["next_round_ready"], [])


class CyberPicturesShoelaceLengthTests(unittest.TestCase):
    """Shoelaces: both paths share one fixed length and the server enforces it."""

    def _crafting_state(self):
        state = new_game()
        player_id = state["turn_order"][0]
        state["players"][player_id]["tool_index"] = TOOL_KEYS.index("shoelaces")
        return state, player_id

    @staticmethod
    def _path(points):
        return {
            "points": [{"x": x, "y": y} for x, y in points],
            "color": "#111111",
            "width": 4,
        }

    def _submission(self, paths, width=360, height=360):
        return {"tool": "shoelaces", "width": width, "height": height, "paths": paths}

    def _submit(self, submission):
        state, player_id = self._crafting_state()
        return state, Game.apply_action(
            state, player_id, {"type": "submit_crafting", "submission": submission}
        )

    def test_shoelace_within_budget_is_accepted(self):
        submission = self._submission([self._path([(10, 10), (110, 10), (110, 110)])])
        state, (_, error) = self._submit(submission)
        self.assertIsNone(error)
        self.assertEqual(state["submissions"][state["turn_order"][0]], submission)

    def test_shoelace_over_budget_is_rejected(self):
        submission = self._submission(
            [self._path([(10, 10), (350, 10), (10, 20), (350, 20)])]
        )
        state, (_, error) = self._submit(submission)
        self.assertEqual(error, "shoelace too long")
        self.assertEqual(state["submissions"], {})

    def test_budget_is_shared_across_both_paths(self):
        fitting = self._submission(
            [
                self._path([(10, 10), (350, 10)]),
                self._path([(10, 50), (350, 50)]),
            ]
        )
        _, (_, error) = self._submit(fitting)
        self.assertIsNone(error)

        too_long = self._submission(
            [
                self._path([(0, 0), (360, 0), (360, 20)]),
                self._path([(0, 100), (360, 100), (360, 120)]),
            ]
        )
        _, (_, error) = self._submit(too_long)
        self.assertEqual(error, "shoelace too long")

    def test_length_is_normalised_to_the_canvas_size(self):
        small = self._submission(
            [self._path([(10, 10), (350, 10), (10, 20), (350, 20)])]
        )
        large = self._submission(
            [self._path([(20, 20), (700, 20), (20, 40), (700, 40)])],
            width=720,
            height=720,
        )
        self.assertAlmostEqual(
            cyber_pictures._shoelace_length(large), cyber_pictures._shoelace_length(small)
        )
        _, (_, error) = self._submit(large)
        self.assertEqual(error, "shoelace too long")

        stretched = self._submission(
            [self._path([(0, 0), (1000, 0)])], width=1440, height=1440
        )
        _, (_, error) = self._submit(stretched)
        self.assertIsNone(error)

    def test_malformed_shoelace_paths_are_rejected(self):
        cases = [
            self._submission([]),
            self._submission([{"points": [{"x": 10, "y": 10}, {"x": float("nan"), "y": 20}]}]),
            self._submission([{"points": [{"x": 10, "y": 10}, {"y": 20}]}]),
            self._submission([{"points": "nope"}]),
            {"tool": "shoelaces", "paths": [self._path([(10, 10), (20, 20)])]},
        ]
        for submission in cases:
            with self.subTest(submission=submission):
                state, (_, error) = self._submit(submission)
                self.assertEqual(error, "invalid shoelace paths")
                self.assertEqual(state["submissions"], {})

    def test_trim_cuts_at_the_budget(self):
        paths = [
            self._path([(0, 0), (100, 0)]),
            self._path([(0, 50), (100, 50)]),
        ]
        trimmed = cyber_pictures._trim_shoelace_paths(paths, 150)
        self.assertEqual(len(trimmed), 2)
        self.assertAlmostEqual(trimmed[1]["points"][-1]["x"], 50)
        self.assertAlmostEqual(
            cyber_pictures._shoelace_length(self._submission(trimmed)), 150
        )

    def test_bot_shoelace_submissions_fit_the_budget(self):
        for _ in range(200):
            submission = cyber_pictures._bot_submission("shoelaces")
            length = cyber_pictures._shoelace_length(submission)
            self.assertIsNotNone(length)
            self.assertLessEqual(
                length,
                cyber_pictures.SHOELACE_MAX_LENGTH + cyber_pictures.SHOELACE_LENGTH_EPSILON,
            )
            self.assertIsNone(cyber_pictures._validate_shoelace_submission(submission))

    def test_frontend_limit_matches_server_limit(self):
        source = (
            Path(__file__).resolve().parent.parent
            / "static"
            / "games"
            / "cyber_pictures.js"
        ).read_text(encoding="utf-8")
        match = re.search(r"const CYBER_SHOELACE_MAX_LENGTH = ([0-9.]+);", source)
        self.assertIsNotNone(match)
        self.assertEqual(float(match.group(1)), cyber_pictures.SHOELACE_MAX_LENGTH)


class CyberPicturesSubmissionLockTests(unittest.TestCase):
    """A submitted work is final: later crafting actions cannot replace it."""

    def test_second_submission_cannot_replace_the_first(self):
        state = new_game()
        player_id = state["turn_order"][0]
        state["players"][player_id]["tool_index"] = TOOL_KEYS.index("shoelaces")
        first = {
            "tool": "shoelaces",
            "width": 360,
            "height": 360,
            "paths": [
                {
                    "points": [{"x": 10, "y": 10}, {"x": 110, "y": 10}],
                    "color": "#111111",
                    "width": 4,
                }
            ],
        }
        second = {
            "tool": "shoelaces",
            "width": 360,
            "height": 360,
            "paths": [
                {
                    "points": [{"x": 20, "y": 20}, {"x": 220, "y": 20}],
                    "color": "#111111",
                    "width": 4,
                }
            ],
        }
        _, error = Game.apply_action(
            state, player_id, {"type": "submit_crafting", "submission": first}
        )
        self.assertIsNone(error)
        self.assertEqual(Game.get_legal_actions(state, player_id), [])
        _, error = Game.apply_action(
            state, player_id, {"type": "submit_crafting", "submission": second}
        )
        self.assertEqual(error, "already submitted")
        self.assertEqual(state["submissions"][player_id], first)


if __name__ == "__main__":
    unittest.main()
