import asyncio
import copy
import json
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch

from jsonschema import Draft7Validator

import app
from game.definitions import DRAW_GUESS_ACTION_SCHEMA
from game.draw_guess import DrawGuessGame, _answer_length_hint
from tests.test_room_session import DummySio


DRAWING = "data:image/png;base64,dGVzdC1kcmF3aW5n"


def make_state(count=4, show_answer_length=True):
    return DrawGuessGame.init_game(
        {
            "language": "zh",
            "show_answer_length": show_answer_length,
            "prompt_pool": ["长颈鹿", "热气球", "红色自行车", "猫"],
        },
        [
            {"player_id": f"player-{index}", "name": f"Artist {index + 1}", "seat": index, "is_bot": False}
            for index in range(count)
        ],
    )


def submit_round(state, guess="大象"):
    for player_id in state["turn_order"]:
        action = {"type": "submit_drawing", "image_data": DRAWING} if state["phase"] == "draw" else {
            "type": "submit_guess", "text": guess,
        }
        events, error = DrawGuessGame.apply_action(state, player_id, action)
        if error:
            raise AssertionError((events, error))


def confirm_all(state, action_type="next_round"):
    for player_id in state["turn_order"]:
        events, error = DrawGuessGame.apply_action(state, player_id, {"type": action_type})
        if error:
            raise AssertionError((events, error))


class DrawGuessTests(unittest.TestCase):
    def test_answer_length_counts_non_space_characters(self):
        for text, expected in [(" 长 颈 鹿 ", 3), ("hot air balloon", 13), ("\t\n", None), (None, None)]:
            with self.subTest(text=text):
                self.assertEqual(_answer_length_hint(text), expected)

    def test_answer_length_survives_every_guess_round_and_save_load(self):
        for count in (3, 4, 5, 6, 7, 8):
            with self.subTest(count=count):
                state = make_state(count)
                for round_number in range(1, state["total_rounds"] + 1):
                    for player_id in state["turn_order"]:
                        view = DrawGuessGame.get_public_view(state, player_id)
                        self.assertTrue(view["config"]["show_answer_length"])
                        self.assertNotIn("prompt_pool", view["config"])
                        self.assertIsNone(view["review"])
                        if round_number % 2:
                            self.assertIsNone(view["answer_length"])
                            self.assertIsNotNone(view["current_prompt"])
                        else:
                            owner_index = (state["turn_order"].index(player_id) - round_number + 1) % count
                            owner_id = state["turn_order"][owner_index]
                            drawing = state["books"][owner_id]["entries"][-1]
                            self.assertEqual(view["answer_length"], _answer_length_hint(drawing["hint"]))
                            self.assertEqual(view["current_drawing"], DRAWING)
                            self.assertIsNone(view["current_prompt"])
                            self.assertNotIn("hint", json.dumps(view))
                    submit_round(state, "热气球")
                    state = DrawGuessGame.deserialize(json.loads(json.dumps(DrawGuessGame.serialize(state))))
                    self.assertFalse(state["game_over"])
                    if round_number < state["total_rounds"]:
                        self.assertEqual(state["phase"], "round_over")
                        confirm_all(state)
                self.assertEqual(state["phase"], "review")
                confirm_all(state, "confirm_end")
                self.assertTrue(state["game_over"])

    def test_disabled_answer_length_and_spectator_privacy(self):
        state = make_state(show_answer_length=False)
        submit_round(state)
        confirm_all(state)
        for player_id in [*state["turn_order"], "spectator"]:
            view = DrawGuessGame.get_public_view(state, player_id)
            self.assertIsNone(view["answer_length"])
        state["config"]["show_answer_length"] = True
        view = DrawGuessGame.get_public_view(state, "spectator")
        self.assertIsNone(view["current_drawing"])
        self.assertIsNone(view["your_submission"])
        self.assertIsNone(view["answer_length"])
        self.assertEqual(view["legal_actions"], [])

    def test_old_drawings_without_hint_use_their_actual_source_word(self):
        state = make_state()
        submit_round(state)
        confirm_all(state)
        for book in state["books"].values():
            book["entries"][-1].pop("hint", None)
        for player_id in state["turn_order"]:
            self.assertGreater(DrawGuessGame.get_public_view(state, player_id)["answer_length"], 0)
        submit_round(state, "小 火 车")
        confirm_all(state)
        submit_round(state)
        confirm_all(state)
        for book in state["books"].values():
            book["entries"][-1].pop("hint", None)
        for player_id in state["turn_order"]:
            self.assertEqual(DrawGuessGame.get_public_view(state, player_id)["answer_length"], 3)

    def test_round_pause_waits_for_every_player_and_keeps_submissions_private(self):
        state = make_state()
        submit_round(state)
        first_player = state["turn_order"][0]
        view = DrawGuessGame.get_public_view(state, first_player)
        self.assertEqual(view["phase"], "round_over")
        self.assertEqual(view["round"], 1)
        self.assertEqual(view["legal_actions"], ["next_round"])
        self.assertEqual(view["your_submission"]["image_data"], DRAWING)
        self.assertEqual(set(view["your_submission"]), {"type", "text", "image_data"})
        self.assertIsNone(view["current_prompt"])
        self.assertIsNone(view["review"])
        for player_id in state["turn_order"][:-1]:
            DrawGuessGame.apply_action(state, player_id, {"type": "next_round"})
            self.assertEqual(state["phase"], "round_over")
        before = copy.deepcopy(state)
        self.assertTrue(DrawGuessGame.apply_action(state, first_player, {"type": "next_round"})[1])
        self.assertTrue(DrawGuessGame.apply_action(state, first_player, {"type": "submit_guess", "text": "leak"})[1])
        self.assertEqual(state, before)
        self.assertEqual(DrawGuessGame.get_legal_actions(state, first_player), [])
        DrawGuessGame.apply_action(state, state["turn_order"][-1], {"type": "next_round"})
        self.assertEqual((state["phase"], state["round"], state["ready"]), ("guess", 2, []))

    def test_submitted_view_restores_only_the_viewers_own_work(self):
        state = make_state()
        first_player, other_player = state["turn_order"][:2]
        DrawGuessGame.apply_action(state, first_player, {"type": "submit_drawing", "image_data": DRAWING})
        self.assertEqual(DrawGuessGame.get_public_view(state, first_player)["your_submission"]["image_data"], DRAWING)
        self.assertIsNone(DrawGuessGame.get_public_view(state, other_player)["your_submission"])
        self.assertEqual(DrawGuessGame.get_legal_actions(state, first_player), [])

    def test_review_requires_every_player_and_memories_preserve_complete_books(self):
        state = make_state(3)
        submit_round(state)
        confirm_all(state)
        submit_round(state, "长颈鹿")
        view = DrawGuessGame.get_public_view(state, state["turn_order"][0])
        self.assertEqual(len(view["review"]["books"]), 3)
        self.assertEqual(view["legal_actions"], ["confirm_end"])
        for player_id in state["turn_order"][:-1]:
            DrawGuessGame.apply_action(state, player_id, {"type": "confirm_end"})
            self.assertFalse(state["game_over"])
        DrawGuessGame.apply_action(state, state["turn_order"][-1], {"type": "confirm_end"})
        self.assertTrue(state["game_over"])
        self.assertEqual(DrawGuessGame.get_legal_actions(state, state["turn_order"][0]), [])
        memories = DrawGuessGame.download_memories(state, "test-room")
        for text in ("Download Memories", "test-room", "Show Answer Length", "长颈鹿", DRAWING, "Final Guess"):
            self.assertIn(text, memories)

    def test_bots_confirm_pauses_and_legacy_finished_saves_still_work(self):
        state = make_state(3)
        submit_round(state)
        player_id = state["turn_order"][0]
        self.assertEqual(DrawGuessGame.bot_move(state, player_id), {"type": "next_round"})
        DrawGuessGame.apply_action(state, player_id, {"type": "next_round"})
        self.assertIsNone(DrawGuessGame.bot_move(state, player_id))
        for other_player in state["turn_order"][1:]:
            DrawGuessGame.apply_action(state, other_player, {"type": "next_round"})
        submit_round(state)
        self.assertEqual(DrawGuessGame.bot_move(state, player_id), {"type": "confirm_end"})
        state.pop("ready")
        state["game_over"] = True
        view = DrawGuessGame.get_public_view(DrawGuessGame.deserialize(state), player_id)
        self.assertTrue(view["game_over"])
        self.assertEqual(view["legal_actions"], [])

    def test_new_confirmation_actions_pass_the_registered_schema(self):
        validator = Draft7Validator(DRAW_GUESS_ACTION_SCHEMA)
        for action_type in ("next_round", "confirm_end"):
            self.assertTrue(validator.is_valid({"type": action_type}))
            self.assertFalse(validator.is_valid({"type": action_type, "unexpected": True}))


class DrawGuessRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.storage = TemporaryDirectory()
        self.patches = [patch.object(app, "sio", DummySio()), patch.object(app, "DATA_DIR", self.storage.name)]
        for active_patch in self.patches:
            active_patch.start()
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_create("artist-0", {"name": "Alice", "game_type": "draw_guess"})
        self.room = app.ROOMS[app.SESSIONS["artist-0"]["room_id"]]
        for index, name in enumerate(("Bob", "Charlie"), 1):
            await app.on_room_join(f"artist-{index}", {"room_id": self.room.room_id, "name": name})
        for player in self.room.players:
            player.ready = True

    async def asyncTearDown(self):
        app.ROOMS.clear()
        app.SESSIONS.clear()
        for active_patch in reversed(self.patches):
            active_patch.stop()
        self.storage.cleanup()

    async def test_config_survives_a_different_player_starting_the_next_game(self):
        await app.on_room_start("artist-0", {"config": {"show_answer_length": True, "language": "en"}})
        self.assertTrue(self.room.game_config["show_answer_length"])
        self.assertNotIn("prompt_pool", self.room.game_config)
        while not self.room.game_state["game_over"]:
            state = self.room.game_state
            action_type = {
                "round_over": "next_round",
                "review": "confirm_end",
                "draw": "submit_drawing",
                "guess": "submit_guess",
            }[state["phase"]]
            for index in range(3):
                action = {"type": action_type}
                if action_type == "submit_drawing":
                    action["image_data"] = DRAWING
                elif action_type == "submit_guess":
                    action["text"] = "giraffe"
                await app.on_game_action(f"artist-{index}", {"action": action})
        self.assertEqual(self.room.status, "game_over")
        await app.on_room_start("artist-1", {})
        self.assertEqual(self.room.status, "in_game")
        self.assertTrue(self.room.game_state["config"]["show_answer_length"])
        self.assertEqual(self.room.game_state["language"], "en")
        self.assertFalse([entry for entry in app.sio.emits if entry["event"] == "system:error"])

    async def test_room_cannot_restart_or_reopen_before_everyone_reviews(self):
        await app.on_room_start("artist-0", {})
        submit_round(self.room.game_state)
        confirm_all(self.room.game_state)
        submit_round(self.room.game_state)
        previous_state = copy.deepcopy(self.room.game_state)
        await app.on_room_start("artist-0", {})
        await app.on_room_reopen("artist-0", {})
        self.assertEqual(self.room.game_state, previous_state)
        self.assertEqual(self.room.status, "in_game")
        self.assertEqual(len([entry for entry in app.sio.emits if entry["event"] == "system:error"]), 2)

    async def test_last_bot_confirmation_notifies_the_room_that_the_game_is_over(self):
        await app.on_room_start("artist-0", {})
        submit_round(self.room.game_state)
        confirm_all(self.room.game_state)
        submit_round(self.room.game_state)
        last_player = self.room.players[-1]
        last_player.is_bot = True
        for player in self.room.players[:-1]:
            DrawGuessGame.apply_action(self.room.game_state, player.player_id, {"type": "confirm_end"})
        app.sio.emits.clear()
        await app._maybe_run_bots(self.room)
        for attempt in range(100):
            if not self.room.bot_running:
                break
            await asyncio.sleep(.01)
        self.assertFalse(self.room.bot_running)
        self.assertEqual(self.room.status, "game_over")
        self.assertTrue(self.room.game_state["game_over"])
        room_states = [entry["payload"] for entry in app.sio.emits if entry["event"] == "room:state"]
        self.assertEqual(room_states[-1]["status"], "game_over")


if __name__ == "__main__":
    unittest.main()
