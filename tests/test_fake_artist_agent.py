"""Fake Artist agent tests: the room Agent plays the bot seats.

The module tests cover how a request is built, who may fund it, and how a
reply is applied. The room test drives one decision through a real
chat-completions endpoint.
"""

import asyncio
import base64
import inspect
import io
import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from jsonschema import Draft7Validator, ValidationError

import app
from game import fake_artist
from game.agent_runtime import AgentConfig, AgentError
from game.fake_artist import FakeArtistGame

ROOT = Path(__file__).resolve().parents[1]

WORD = "长颈鹿"
CATEGORY = "动物"


class FakeArtistAgentTests(unittest.TestCase):
    """Bot seats hand their decisions to the room Agent; humans never do."""

    def setUp(self) -> None:
        self.players = [
            {"player_id": "p1", "name": "Bot One", "seat": 0, "is_bot": True},
            {"player_id": "p2", "name": "Bot Two", "seat": 1, "is_bot": True},
            {"player_id": "p3", "name": "Human", "seat": 2, "is_bot": False},
            {"player_id": "p4", "name": "Bot Four", "seat": 3, "is_bot": True},
        ]

    def _start(self, fake_id="p2", rounds=1, players=None):
        players = players or self.players
        with patch("game.fake_artist._pick_fake_id", return_value=fake_id):
            state = FakeArtistGame.init_game({"rounds": rounds}, players)
        if state["phase"] == "color_select":
            used = {pdata.get("color") for pdata in state["players"].values() if pdata.get("color")}
            free = next(color for color in fake_artist.DEFAULT_COLORS if color not in used)
            _events, error = FakeArtistGame.apply_action(
                state, "p3", {"type": "choose_color", "color": free}
            )
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "draw")
        state["category"] = CATEGORY
        state["word"] = WORD
        return state

    def _draw(self, seat, fake_id="p2"):
        state = self._start(fake_id=fake_id)
        state["current_turn"] = seat
        fake_artist._set_turn_deadline(state)
        return state

    def _vote(self, fake_id="p2"):
        state = self._start(fake_id=fake_id)
        for seat in list(state["turn_order"]):
            _events, error = FakeArtistGame.apply_action(
                state, seat, {"type": "submit_stroke", "points": [[10, 10], [50, 50]]}
            )
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "vote")
        return state

    def _last_guess(self, fake_id="p2"):
        state = self._vote(fake_id=fake_id)
        for seat in list(state["turn_order"]):
            _events, error = FakeArtistGame.apply_action(
                state, seat, {"type": "submit_vote", "target_id": fake_id}
            )
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "last_guess")
        return state

    def test_roles_are_required_and_never_fall_back(self):
        hooks = FakeArtistGame.SERVER_HOOKS
        self.assertEqual([role.name for role in hooks.agent_roles], ["artist", "voter", "guesser"])
        for role in hooks.agent_roles:
            with self.subTest(role=role.name):
                self.assertTrue(role.required)
                self.assertFalse(role.removable)
                self.assertIsNone(role.fallback)
                self.assertEqual(role.output, "structured")
                self.assertIsInstance(role.schema, dict)
        self.assertTrue(hooks.agent_keeps_result_on_state_change)
        self.assertTrue(hooks.run_bots_on_reconnect)
        self.assertEqual(
            hooks.bot_action_visibility, frozenset({"submit_vote", "submit_final_guess"})
        )
        self.assertIs(hooks.start_guard, fake_artist._agent_start_guard)
        self.assertTrue(hooks.agent_rules)
        self.assertIs(hooks.agent_request, fake_artist._agent_request)
        self.assertIs(hooks.agent_apply, fake_artist._agent_apply)
        self.assertIs(app._server_hooks("fake_artist"), hooks)
        self.assertIn("sponsor_id", inspect.signature(hooks.agent_request).parameters)

    def test_role_schemas_are_valid_and_accept_plausible_replies(self):
        by_name = {role.name: role for role in FakeArtistGame.SERVER_HOOKS.agent_roles}
        for role in by_name.values():
            with self.subTest(role=role.name):
                Draft7Validator.check_schema(role.schema)
        stroke = Draft7Validator(by_name["artist"].schema)
        stroke.validate({"points": [[10, 10], [200, 120]], "reason": "outline"})
        for bad in (
            {"points": [[10, 10]], "reason": "one point"},
            {"points": [[10, 10], [20, 20]]},
            {"points": [[10, 10], [20, 20]], "reason": "x", "extra": 1},
        ):
            with self.subTest(bad=bad), self.assertRaises(ValidationError):
                stroke.validate(bad)
        vote = Draft7Validator(by_name["voter"].schema)
        vote.validate({"suspect": 2, "reason": "odd line"})
        for bad in ({"suspect": 0, "reason": "x"}, {"suspect": "2", "reason": "x"}):
            with self.subTest(bad=bad), self.assertRaises(ValidationError):
                vote.validate(bad)
        guess = Draft7Validator(by_name["guesser"].schema)
        guess.validate({"guess": WORD, "reason": "long neck"})
        with self.assertRaises(ValidationError):
            guess.validate({"guess": "", "reason": "empty"})

    def test_artist_request_tells_a_real_artist_seat_the_word_and_pauses_the_turn(self):
        state = self._draw("p1", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "artist")
        self.assertEqual(request.context["seat"], "p1")
        self.assertEqual(request.context["your_role"], "real")
        self.assertEqual(request.context["word"], WORD)
        self.assertEqual(request.context["category"], CATEGORY)
        self.assertIn(WORD, request.prompt)
        self.assertEqual(
            request.context["canvas"],
            {"width": fake_artist.CANVAS_WIDTH, "height": fake_artist.CANVAS_HEIGHT},
        )
        self.assertEqual(request.key, f"artist:{state['game_token']}:1:s0:p1")
        self.assertEqual([image.label for image in request.images], ["drawing"])
        self.assertTrue(request.images[0].data_url.startswith("data:image/jpeg;base64,"))
        # The turn clock is held while the model draws.
        self.assertIsNone(state["pending_timeout"])
        self.assertIsNone(state["turn_deadline_ms"])
        view = FakeArtistGame.get_public_view(state, "p3")
        self.assertEqual(
            view["agent_pending"], {"player_id": "p1", "name": "Bot One", "role": "artist"}
        )
        self.assertIsNone(view["agent_notes"])
        self.assertNotIn("agent", view)

    def test_fake_artist_prompt_never_carries_the_word(self):
        state = self._draw("p2", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertIsNotNone(request)
        self.assertEqual(request.context["seat"], "p2")
        self.assertEqual(request.context["your_role"], "fake")
        self.assertIsNone(request.context["word"])
        blob = json.dumps(request.context, ensure_ascii=False) + request.prompt
        self.assertNotIn(WORD, blob)
        self.assertIn(CATEGORY, request.prompt)
        # The fake artist is told to blend in, not to scribble, and to answer
        # in short Chinese like everyone else.
        self.assertIn("乱线", request.prompt)
        self.assertIn("不超过 12 个字的中文", request.prompt)

    def test_real_artist_prompt_draws_the_object_itself_not_detached_marks(self):
        state = self._draw("p1", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        prompt = request.prompt
        color = state["players"]["p1"]["color"]
        self.assertTrue(color)
        # The model sees colours in the picture, so it is told which strokes
        # are its own instead of redrawing them.
        self.assertEqual(request.context["your_color"], color)
        self.assertIn(color, prompt)
        # Real rooms showed two failure modes: detached wisps that contribute
        # nothing, and strokes so obvious they turn the word into another
        # object. The prompt now rules both out by name and anchors on the
        # word's own shape.
        for phrase in (
            "贴着已有轮廓",
            "孤立小线",
            "锯齿",
            "不要一笔画出完整外形",
            "画成别的东西",
            "4 到 16 个点",
        ):
            with self.subTest(phrase=phrase):
                self.assertIn(phrase, prompt)
        self.assertNotIn("找一块空白处", prompt)
        self.assertIn("不超过 12 个字的中文", prompt)

    def test_the_current_canvas_svg_is_sent_as_text_next_to_the_picture(self):
        state = self._draw("p1", fake_id="p2")
        state["strokes"] = [
            {"player_id": "p3", "color": "#f97316", "points": [[100, 120], [200, 120], [200, 260]]},
        ]
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        # The vector copy uses the same pixel coordinates the model answers in.
        self.assertIn("<svg", request.prompt)
        self.assertIn('id="stroke-1"', request.prompt)
        self.assertIn('stroke="#f97316"', request.prompt)
        self.assertIn("M 100.00 120.00 L 200.00 120.00 L 200.00 260.00", request.prompt)
        # The picture is still attached: a vision endpoint cannot read SVG.
        self.assertEqual([image.label for image in request.images], ["drawing"])
        # An empty canvas says so instead of sending an empty <svg>.
        empty = fake_artist._agent_request(self._draw("p1", fake_id="p2"), self.players, sponsor_id="p3")
        self.assertNotIn("<svg", empty.prompt)
        self.assertIn("还没有任何笔画", empty.prompt)
        # The fake artist sees the same strokes but never the word.
        fake_state = self._draw("p2", fake_id="p2")
        fake_state["strokes"] = state["strokes"]
        fake_request = fake_artist._agent_request(fake_state, self.players, sponsor_id="p3")
        self.assertIn("<svg", fake_request.prompt)
        self.assertNotIn(WORD, fake_request.prompt)

    def test_only_a_sponsor_who_knows_the_word_may_fund_a_real_artist_seat(self):
        # The human sponsor is the fake artist here, so the word must not
        # reach it through a real artist bot seat. That seat is not handed to
        # the built-in bot either: it comes back blocked before any prompt.
        state = self._draw("p1", fake_id="p3")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertIsNotNone(request)
        self.assertEqual(request.blocked["kind"], "sponsor_gate")
        self.assertEqual(request.context["seat"], "p1")
        self.assertEqual(request.images, ())
        blob = json.dumps(request.context, ensure_ascii=False) + request.prompt
        self.assertNotIn(WORD, blob)
        with self.assertRaises(AgentError) as caught:
            fake_artist._agent_apply(
                state, request, {"points": [[1, 1], [2, 2]], "reason": "x"}
            )
        self.assertEqual(caught.exception.kind, "sponsor_gate")
        self.assertFalse(caught.exception.retryable)
        self.assertEqual(state["strokes"], [])
        self.assertEqual(state["current_turn"], "p1")
        # No sponsor at all is gated the same way.
        self.assertEqual(
            fake_artist._agent_request(state, self.players, sponsor_id=None).blocked["kind"],
            "sponsor_gate",
        )
        # A fake artist seat never sees the word, so any sponsor may fund it.
        state = self._draw("p2", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertIsNone(request.blocked)
        self.assertEqual(request.context["seat"], "p2")
        # A sponsor who is a real artist may fund a real artist seat.
        state = self._draw("p1", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertIsNotNone(request)
        self.assertIsNone(request.blocked)
        self.assertIn(WORD, request.prompt)
        # A human seat is never handed to the Agent.
        state = self._draw("p3", fake_id="p2")
        self.assertIsNone(fake_artist._agent_request(state, self.players, sponsor_id="p1"))

    def test_apply_draws_one_stroke_and_re_arms_the_turn_clock(self):
        state = self._draw("p1", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        events = fake_artist._agent_apply(
            state, request, {"points": [[120, 80], [300, 260]], "reason": "a first outline"}
        )
        self.assertEqual([event["type"] for event in events], ["fake_artist:stroke"])
        self.assertEqual(len(state["strokes"]), 1)
        stroke = state["strokes"][0]
        self.assertEqual(stroke["player_id"], "p1")
        self.assertEqual(stroke["color"], state["players"]["p1"]["color"])
        self.assertEqual(stroke["points"], [[120.0, 80.0], [300.0, 260.0]])
        self.assertEqual(state["agent"]["done"][request.key], "agent")
        self.assertEqual(state["current_turn"], "p2")
        self.assertIsNotNone(state["pending_timeout"])
        self.assertIsNotNone(state["turn_deadline_ms"])
        self.assertIsNone(FakeArtistGame.get_public_view(state, "p3")["agent_pending"])

    def test_points_are_clamped_to_the_canvas(self):
        state = self._draw("p1", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        fake_artist._agent_apply(
            state, request, {"points": [[-40, 5000], [700, -10], [100, 100]], "reason": ""}
        )
        self.assertEqual(
            state["strokes"][0]["points"], [[0.0, 480.0], [640.0, 0.0], [100.0, 100.0]]
        )

    def test_a_stale_reply_is_dropped_and_the_turn_stays_playable(self):
        state = self._draw("p1", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        # The seat moved on through another path while the model was thinking.
        _events, error = FakeArtistGame.apply_action(
            state, "p1", {"type": "submit_stroke", "points": [[5, 5], [6, 6]]}
        )
        self.assertIsNone(error)
        self.assertEqual(state["current_turn"], "p2")
        self.assertEqual(
            fake_artist._agent_apply(
                state, request, {"points": [[1, 1], [2, 2]], "reason": "late"}
            ),
            [],
        )
        self.assertEqual(len(state["strokes"]), 1)
        self.assertNotIn(request.key, fake_artist._agent_done(state))
        # The next seat gets a fresh key of its own.
        following = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertEqual(following.context["seat"], "p2")
        self.assertNotEqual(following.key, request.key)

    def test_a_reply_is_applied_only_once(self):
        state = self._draw("p1", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        reply = {"points": [[20, 20], [80, 90]], "reason": "once"}
        self.assertTrue(fake_artist._agent_apply(state, request, reply))
        self.assertEqual(fake_artist._agent_apply(state, request, reply), [])
        self.assertEqual(len(state["strokes"]), 1)

    def test_an_unusable_reply_parks_the_room_instead_of_using_the_bot(self):
        state = self._draw("p1", fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        with self.assertRaises(AgentError) as caught:
            fake_artist._agent_apply(state, request, {"points": [[10, 10]], "reason": "a dot"})
        self.assertEqual(caught.exception.kind, "invalid_output")
        # No stroke, no built-in bot move, and the turn clock stays paused
        # while the room is parked on the Agent move.
        self.assertEqual(state["strokes"], [])
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(fake_artist._agent_done(state), {})
        self.assertEqual(fake_artist._agent_attempts(state)[request.key], 1)
        self.assertIsNone(state["pending_timeout"])
        self.assertIsNone(state["turn_deadline_ms"])

    def test_reasons_are_trimmed_and_refusals_are_dropped(self):
        self.assertEqual(fake_artist._clean_reason("  `looks fine`  "), "looks fine")
        self.assertEqual(fake_artist._clean_reason("抱歉，我无法看到图片"), "")
        self.assertEqual(
            fake_artist._clean_reason("x" * 200),
            "x" * fake_artist._AGENT_MAX_REASON + "…",
        )
        self.assertEqual(fake_artist._clean_reason(None), "")

    def test_public_reasons_stay_short_and_prefer_a_clause_boundary(self):
        # A chatty reply is cut to one short line for the result screen.
        long_zh = "蓝色那笔是杯把手，不像巧克力，而且位置也偏"
        self.assertEqual(fake_artist._clean_reason(long_zh), "蓝色那笔是杯把手")
        no_break = "这根线完全没有办法看出是巧克力"
        self.assertEqual(
            fake_artist._clean_reason(no_break),
            no_break[:fake_artist._AGENT_MAX_REASON] + "…",
        )
        self.assertEqual(fake_artist._clean_reason("把手太像杯子"), "把手太像杯子")
        short = fake_artist._clean_reason("y" * 200)
        self.assertLessEqual(len(short), fake_artist._AGENT_MAX_REASON + 1)
        self.assertTrue(short.endswith("…"))

    def test_retry_after_a_rejected_reply_asks_the_model_again(self):
        state = self._draw("p1", fake_id="p2")
        first = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        bad = {"points": [[10, 10]], "reason": "a dot"}
        with self.assertRaises(AgentError):
            fake_artist._agent_apply(state, first, bad)
        # The decision keeps its key, so the room stays parked on this move
        # and Retry lands on the same request. The framework forgets the
        # rejected reply, so the model is asked again.
        again = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertEqual(again.key, first.key)
        events = fake_artist._agent_apply(
            state, again, {"points": [[20, 20], [80, 90]], "reason": "ok"}
        )
        self.assertEqual(len(events), 1)
        self.assertEqual(len(state["strokes"]), 1)
        self.assertEqual(state["agent"]["done"][again.key], "agent")

    def test_repeated_unusable_replies_ask_the_player_to_check_the_setup(self):
        state = self._draw("p1", fake_id="p2")
        bad = {"points": [[10, 10]], "reason": "a dot"}
        replies = []
        for _ in range(fake_artist._AGENT_MAX_ATTEMPTS):
            request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
            with self.assertRaises(AgentError) as caught:
                fake_artist._agent_apply(state, request, bad)
            replies.append((request.key, caught.exception.retryable, caught.exception.message))
        # One key throughout: the room never moves off this decision.
        self.assertEqual(len({entry[0] for entry in replies}), 1)
        self.assertTrue(replies[0][1])
        self.assertEqual(replies[0][2], fake_artist._AGENT_REPLY_MESSAGE)
        self.assertFalse(replies[-1][1])
        self.assertEqual(replies[-1][2], fake_artist._AGENT_REPEATED_MESSAGE)
        # Retry stays available for an external fix.
        last = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertEqual(last.key, replies[-1][0])
        events = fake_artist._agent_apply(
            state, last, {"points": [[20, 20], [80, 90]], "reason": "ok"}
        )
        self.assertEqual(len(events), 1)

    def test_voter_numbers_map_to_other_seats_and_never_to_the_voter(self):
        state = self._vote(fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertEqual(request.role, "voter")
        seat = request.context["seat"]
        self.assertEqual(seat, "p1")
        suspects = request.context["suspects"]
        self.assertEqual([entry["number"] for entry in suspects], [1, 2, 3])
        self.assertEqual([entry["name"] for entry in suspects], ["Bot Two", "Human", "Bot Four"])
        self.assertNotIn("Bot One", [entry["name"] for entry in suspects])
        self.assertIn(WORD, request.prompt)
        fake_artist._agent_apply(
            state, request, {"suspect": 2, "reason": "  棕色那笔没接上形状 "}
        )
        self.assertEqual(state["votes"]["p1"], "p3")
        self.assertNotEqual(state["votes"]["p1"], seat)
        self.assertEqual(state["agent"]["notes"]["p1"], "棕色那笔没接上形状")
        # A chatty reply is already cut to one short line when it is stored.
        chatty = self._vote(fake_id="p2")
        chatty_request = fake_artist._agent_request(chatty, self.players, sponsor_id="p3")
        fake_artist._agent_apply(
            chatty,
            chatty_request,
            {"suspect": 2, "reason": "The brown line ignores the shape and floats far away"},
        )
        self.assertEqual(chatty["agent"]["notes"]["p1"], "The brown line…")
        self.assertLessEqual(
            len(chatty["agent"]["notes"]["p1"]), fake_artist._AGENT_MAX_REASON + 1
        )

    def test_an_out_of_range_suspect_parks_the_room(self):
        for bad in (0, 4, "2", True):
            with self.subTest(bad=bad):
                fresh = self._vote(fake_id="p2")
                request = fake_artist._agent_request(fresh, self.players, sponsor_id="p3")
                with self.assertRaises(AgentError) as caught:
                    fake_artist._agent_apply(fresh, request, {"suspect": bad, "reason": "x"})
                self.assertEqual(caught.exception.kind, "invalid_output")
                self.assertEqual(fresh["votes"], {})
                self.assertEqual(fake_artist._agent_done(fresh), {})

    def test_a_fake_sponsor_parks_voters_that_know_the_word(self):
        state = self._vote(fake_id="p3")  # the human sponsor is the fake artist
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "voter")
        self.assertEqual(request.blocked["kind"], "sponsor_gate")
        blob = json.dumps(request.context, ensure_ascii=False) + request.prompt
        self.assertNotIn(WORD, blob)
        with self.assertRaises(AgentError) as caught:
            fake_artist._agent_apply(state, request, {"suspect": 1, "reason": "x"})
        self.assertEqual(caught.exception.kind, "sponsor_gate")
        self.assertEqual(state["votes"], {})
        state = self._vote(fake_id="p1")  # a bot is the fake artist
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertIsNone(request.blocked)
        self.assertEqual(request.context["seat"], "p1")
        self.assertIsNone(request.context["word"])

    def test_vote_reasons_stay_private_until_the_game_ends(self):
        state = self._vote(fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        fake_artist._agent_apply(state, request, {"suspect": 1, "reason": "wrong angle"})
        for viewer in state["turn_order"]:
            with self.subTest(viewer=viewer):
                self.assertIsNone(FakeArtistGame.get_public_view(state, viewer)["agent_notes"])
        for seat in ("p2", "p3", "p4"):
            _events, error = FakeArtistGame.apply_action(
                state, seat, {"type": "submit_vote", "target_id": "p1"}
            )
            self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        for viewer in state["turn_order"]:
            with self.subTest(viewer=viewer):
                notes = FakeArtistGame.get_public_view(state, viewer)["agent_notes"]
                self.assertEqual(notes, {"p1": "wrong angle"})

    def test_public_vote_reasons_are_cut_again_for_restored_rooms(self):
        state = self._vote(fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        fake_artist._agent_apply(state, request, {"suspect": 1, "reason": "blue handle"})
        # A room restored from an older save can still hold a long note.
        state["agent"]["notes"]["p1"] = (
            "The blue strokes read as liquid and a mug handle, not a clear chocolate detail."
        )
        for seat in ("p2", "p3", "p4"):
            _events, error = FakeArtistGame.apply_action(
                state, seat, {"type": "submit_vote", "target_id": "p1"}
            )
            self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        notes = FakeArtistGame.get_public_view(state, "p3")["agent_notes"]
        self.assertEqual(len(notes["p1"]), fake_artist._AGENT_MAX_REASON + 1)
        self.assertTrue(notes["p1"].endswith("…"))

    def test_guesser_gets_same_category_candidates_and_no_word_field(self):
        state = self._last_guess(fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertEqual(request.role, "guesser")
        self.assertEqual(request.context["seat"], "p2")
        self.assertEqual(request.context["your_role"], "fake")
        self.assertIsNone(request.context["word"])
        self.assertNotIn(WORD, request.prompt)
        expected = {
            entry["word"] for entry in state["prompt_pool"] if entry["category"] == CATEGORY
        }
        candidates = request.context["candidates"]
        self.assertGreater(len(candidates), 1)
        self.assertTrue(set(candidates) <= expected)
        # The true word is one candidate among many, never singled out.
        self.assertIn(WORD, candidates)
        pick = next(word for word in candidates if word != WORD)
        fake_artist._agent_apply(state, request, {"guess": pick, "reason": "the long neck"})
        self.assertEqual(state["last_guess"], pick)
        self.assertTrue(state["game_over"])
        self.assertFalse(state["last_guess_correct"])

    def test_a_free_text_guess_is_applied_as_written(self):
        state = self._last_guess(fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertNotIn("外星飞船", request.context["candidates"])
        fake_artist._agent_apply(state, request, {"guess": "  外星飞船  ", "reason": "not an animal"})
        self.assertEqual(state["last_guess"], "外星飞船")
        self.assertTrue(state["game_over"])
        self.assertFalse(state["last_guess_correct"])

    def test_an_empty_or_refusing_guess_parks_the_room(self):
        for bad in (" ", "抱歉，我无法看到图片"):
            with self.subTest(bad=bad):
                fresh = self._last_guess(fake_id="p2")
                request = fake_artist._agent_request(fresh, self.players, sponsor_id="p3")
                with self.assertRaises(AgentError) as caught:
                    fake_artist._agent_apply(fresh, request, {"guess": bad, "reason": "x"})
                self.assertEqual(caught.exception.kind, "invalid_output")
                self.assertFalse(fresh["game_over"])
                self.assertIsNone(fresh["last_guess"])

    def test_start_guard_refuses_an_enabled_agent_without_settings(self):
        guard = FakeArtistGame.SERVER_HOOKS.start_guard
        message = guard(SimpleNamespace(agent_enabled=True, agent_config=None), "p3", {}, None)
        self.assertIsInstance(message, str)
        self.assertIn("Agent", message)
        self.assertIsNone(
            guard(SimpleNamespace(agent_enabled=True, agent_config=object()), "p3", {}, None)
        )
        self.assertIsNone(
            guard(SimpleNamespace(agent_enabled=False, agent_config=None), "p3", {}, None)
        )

    def test_a_missing_picture_parks_the_room_instead_of_using_the_bot(self):
        state = self._draw("p1", fake_id="p2")
        with patch("game.fake_artist._agent_render_strokes", return_value=None):
            request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertIsNotNone(request)
        self.assertEqual(request.images, ())
        self.assertEqual(request.blocked["kind"], "picture_unavailable")
        self.assertNotIn("agent_error", request.context)
        with self.assertRaises(AgentError) as caught:
            fake_artist._agent_apply(state, request, {"points": [[1, 1], [2, 2]], "reason": "x"})
        self.assertEqual(caught.exception.kind, "picture_unavailable")
        self.assertEqual(state["strokes"], [])
        self.assertEqual(fake_artist._agent_done(state), {})
        self.assertEqual(fake_artist._agent_attempts(state)[request.key], 1)

    def test_canvas_snapshot_is_a_small_decodable_jpeg(self):
        from PIL import Image

        strokes = [
            {"player_id": "p1", "color": "#ef4444", "points": [[10, 10], [200, 150], [400, 60]]},
            {"player_id": "p2", "color": "#3b82f6", "points": [[50, 400], [600, 420]]},
        ]
        for sample in (strokes, []):
            with self.subTest(strokes=len(sample)):
                url = fake_artist._agent_render_strokes(sample)
                self.assertTrue(url.startswith("data:image/jpeg;base64,"))
                raw = base64.b64decode(url.split(",", 1)[1])
                with Image.open(io.BytesIO(raw)) as image:
                    self.assertEqual(image.format, "JPEG")
                    self.assertLessEqual(image.width, fake_artist._AGENT_IMAGE_EDGE)
                    self.assertLessEqual(image.height, fake_artist._AGENT_IMAGE_EDGE)
                    colors = image.convert("RGB").getcolors(maxcolors=512 * 512)
                    self.assertEqual(len(colors) > 1, bool(sample))

    def test_bot_action_visibility_hides_votes_and_the_final_guess(self):
        self.assertEqual(
            app._public_bot_action("fake_artist", {"type": "submit_vote", "target_id": "p2"}),
            {"type": "submit_vote"},
        )
        self.assertEqual(
            app._public_bot_action("fake_artist", {"type": "submit_final_guess", "text": WORD}),
            {"type": "submit_final_guess"},
        )
        stroke = {"type": "submit_stroke", "points": [[1, 1], [2, 2]]}
        self.assertEqual(app._public_bot_action("fake_artist", stroke), stroke)

    def test_play_again_clears_the_agent_ledger(self):
        state = self._vote(fake_id="p2")
        request = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        fake_artist._agent_apply(state, request, {"suspect": 1, "reason": "wrong angle"})
        for seat in ("p2", "p3", "p4"):
            FakeArtistGame.apply_action(state, seat, {"type": "submit_vote", "target_id": "p1"})
        self.assertTrue(state["game_over"])
        with patch("game.fake_artist._pick_fake_id", return_value="p2"):
            _events, error = FakeArtistGame.apply_action(state, "p3", {"type": "play_again"})
        self.assertIsNone(error)
        self.assertEqual(state["agent"], {})
        self.assertEqual(state["game_index"], 2)
        self.assertEqual(state["phase"], "draw")
        self.assertIsNone(FakeArtistGame.get_public_view(state, "p3")["agent_notes"])
        fresh = fake_artist._agent_request(state, self.players, sponsor_id="p3")
        self.assertIn(":2:s0:", fresh.key)

    def test_the_agent_can_play_every_bot_seat_of_a_whole_game(self):
        players = [
            {"player_id": "b1", "name": "Bot One", "seat": 0, "is_bot": True},
            {"player_id": "b2", "name": "Bot Two", "seat": 1, "is_bot": True},
            {"player_id": "b3", "name": "Bot Three", "seat": 2, "is_bot": True},
            {"player_id": "b4", "name": "Bot Four", "seat": 3, "is_bot": True},
        ]
        state = self._start(fake_id="b2", players=players)
        sponsor = "b1"  # a real artist seat funds the real artist bots
        seen = []
        for step in range(60):
            if state.get("game_over"):
                break
            request = fake_artist._agent_request(state, players, sponsor_id=sponsor)
            self.assertIsNotNone(request, f"the agent stalled in {state['phase']}")
            seen.append(request.role)
            if request.role == "artist":
                output = {
                    "points": [[40 + step, 60], [200, 240 + step % 50]],
                    "reason": "outline",
                }
            elif request.role == "voter":
                seat = request.context["seat"]
                others = [pid for pid in state["turn_order"] if pid != seat]
                fake = state["fake_player_id"]
                # The real artists point at the fake artist, so the game
                # reaches the final guess.
                number = others.index(fake) + 1 if fake in others else 1
                output = {"suspect": number, "reason": "odd stroke"}
            else:
                output = {"guess": request.context["candidates"][0], "reason": "best fit"}
            fake_artist._agent_apply(state, request, output)
            if state["phase"] == "draw":
                self.assertIsNotNone(state["pending_timeout"])
        self.assertTrue(state["game_over"])
        self.assertEqual(seen.count("artist"), 4)
        self.assertEqual(seen.count("voter"), 4)
        self.assertEqual(seen.count("guesser"), 1)
        self.assertEqual(set(fake_artist._agent_done(state).values()), {"agent"})


class FakeArtistAgentFrontendTests(unittest.TestCase):
    """Static contract: the script shows the Agent and escapes what it prints."""

    def test_script_renders_the_agent_hint_and_escapes_text(self):
        script = (ROOT / "static/games/fake_artist.js").read_text(encoding="utf-8")
        self.assertIn("agent_pending", script)
        self.assertIn("agent_notes", script)
        self.assertIn("fakeArtistAgentHint", script)
        self.assertIn("escapeFakeArtistHtml", script)
        # The game uses the shared room Agent switch, not its own controls.
        self.assertNotIn("window.obgRoomAgent", script)

    def test_manifest_points_at_the_current_script_version(self):
        manifest = (ROOT / "static/game_assets.js").read_text(encoding="utf-8")
        self.assertIn("/static/games/fake_artist.js?v=app_v6", manifest)


class _FakeChatServer:
    """Minimal OpenAI-compatible endpoint that records what the harness sends."""

    def __init__(self, replies) -> None:
        self.requests = []
        self.replies = list(replies)
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):  # noqa: N802 - BaseHTTPRequestHandler API
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length)
                outer.requests.append({
                    "path": self.path,
                    "body": json.loads(raw.decode("utf-8")),
                    "authorization": self.headers.get("Authorization"),
                })
                reply = outer.replies.pop(0) if outer.replies else "{}"
                payload = {"choices": [{"message": {"role": "assistant", "content": reply}}]}
                data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *_args):
                return

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.httpd.daemon_threads = True
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

    def start(self) -> None:
        self.thread.start()

    def stop(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=5)


class FakeArtistAgentRoomTests(unittest.IsolatedAsyncioTestCase):
    """End to end: the room driver calls a real chat-completions endpoint."""

    async def asyncSetUp(self) -> None:
        self.server = _FakeChatServer([
            json.dumps({"points": [[120, 80], [300, 260]], "reason": "a first outline"}),
            json.dumps({"points": [[320, 90], [330, 300]], "reason": "blend in"}),
        ])
        self.server.start()
        self.old_rooms = dict(app.ROOMS)
        app.ROOMS.clear()
        self.old_sessions = dict(app.SESSIONS)
        app.SESSIONS.clear()
        self.patches = [
            patch.object(app, "sio", MagicMock(emit=AsyncMock())),
            patch.object(app, "_emit_game_state", AsyncMock()),
            patch.object(app, "_emit_room_state", AsyncMock()),
            patch.object(app, "_sync_game_over_status", AsyncMock()),
            patch.object(app, "_save_room_state", MagicMock()),
            patch.object(app, "_schedule_game_timers", MagicMock()),
            patch.object(app, "_maybe_run_automata", AsyncMock()),
        ]
        for item in self.patches:
            item.start()

    async def asyncTearDown(self) -> None:
        for room in list(app.ROOMS.values()):
            app._destroy_room_agents(room)
        await asyncio.sleep(0)
        for item in reversed(self.patches):
            item.stop()
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.server.stop()

    async def _run_agent_once(self, room) -> None:
        await app._maybe_run_agents(room)
        task = room.agent_task
        self.assertIsNotNone(task)
        await task
        await asyncio.sleep(0)

    async def test_the_agent_draws_for_bot_seats_through_chat_completions(self):
        seats = [
            app.Player(player_id="p1", name="Bot One", seat=0, socket_id=None, is_bot=True),
            app.Player(player_id="p2", name="Bot Two", seat=1, socket_id=None, is_bot=True),
            app.Player(
                player_id="p3", name="Human", seat=2, socket_id="sid-3",
                connected=True, seat_claimed=True, reconnect_token="tok-3",
            ),
            app.Player(player_id="p4", name="Bot Four", seat=3, socket_id=None, is_bot=True),
        ]
        with patch("game.fake_artist._pick_fake_id", return_value="p2"):
            state = FakeArtistGame.init_game(
                {"rounds": 1},
                [
                    {
                        "player_id": seat.player_id,
                        "name": seat.name,
                        "seat": seat.seat,
                        "is_bot": seat.is_bot,
                    }
                    for seat in seats
                ],
            )
        used = {pdata.get("color") for pdata in state["players"].values() if pdata.get("color")}
        free = next(color for color in fake_artist.DEFAULT_COLORS if color not in used)
        _events, error = FakeArtistGame.apply_action(
            state, "p3", {"type": "choose_color", "color": free}
        )
        self.assertIsNone(error)
        state["category"] = CATEGORY
        state["word"] = WORD
        self.assertEqual(state["current_turn"], "p1")

        room = app.Room(
            room_id="fake-artist-agent-e2e",
            game_type="fake_artist",
            status="in_game",
            state_version=1,
            game_state=state,
            players=seats,
            agent_enabled=True,
        )
        room.agent_config = AgentConfig.from_payload({
            "url": f"http://127.0.0.1:{self.server.port}/v1",
            "api_key": "sk-test-local",
            "model": "fake-model",
        })
        room.agent_sponsor_id = "p3"  # a real artist funds the room Agent
        app.ROOMS[room.room_id] = room

        # Turn one: a real artist bot seat is told the word.
        await self._run_agent_once(room)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(len(self.server.requests), 1)
        first = self.server.requests[0]
        self.assertEqual(first["path"], "/v1/chat/completions")
        self.assertEqual(first["authorization"], "Bearer sk-test-local")
        self.assertEqual(first["body"]["model"], "fake-model")
        content = first["body"]["messages"][1]["content"]
        self.assertIsInstance(content, list)
        urls = [part["image_url"]["url"] for part in content if part["type"] == "image_url"]
        self.assertEqual(len(urls), 1)
        self.assertTrue(urls[0].startswith("data:image/jpeg;base64,"))
        text = "".join(part.get("text", "") for part in content if part["type"] == "text")
        self.assertIn(WORD, text)
        self.assertEqual(len(state["strokes"]), 1)
        self.assertEqual(state["strokes"][0]["player_id"], "p1")
        self.assertEqual(state["strokes"][0]["points"], [[120.0, 80.0], [300.0, 260.0]])
        self.assertEqual(state["current_turn"], "p2")

        # Turn two: the fake artist bot seat must not be told the word.
        await self._run_agent_once(room)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(len(self.server.requests), 2)
        content = self.server.requests[1]["body"]["messages"][1]["content"]
        text = "".join(part.get("text", "") for part in content if part["type"] == "text")
        self.assertNotIn(WORD, text)
        self.assertEqual(len(state["strokes"]), 2)
        self.assertEqual(state["strokes"][1]["player_id"], "p2")
        self.assertEqual(set(fake_artist._agent_done(state).values()), {"agent"})


    def _make_room(self, fake_id="p2"):
        seats = [
            app.Player(player_id="p1", name="Bot One", seat=0, socket_id=None, is_bot=True),
            app.Player(player_id="p2", name="Bot Two", seat=1, socket_id=None, is_bot=True),
            app.Player(
                player_id="p3", name="Human", seat=2, socket_id="sid-3",
                connected=True, seat_claimed=True, reconnect_token="tok-3",
            ),
            app.Player(player_id="p4", name="Bot Four", seat=3, socket_id=None, is_bot=True),
        ]
        with patch("game.fake_artist._pick_fake_id", return_value=fake_id):
            state = FakeArtistGame.init_game(
                {"rounds": 1},
                [
                    {
                        "player_id": seat.player_id,
                        "name": seat.name,
                        "seat": seat.seat,
                        "is_bot": seat.is_bot,
                    }
                    for seat in seats
                ],
            )
        used = {pdata.get("color") for pdata in state["players"].values() if pdata.get("color")}
        free = next(color for color in fake_artist.DEFAULT_COLORS if color not in used)
        _events, error = FakeArtistGame.apply_action(
            state, "p3", {"type": "choose_color", "color": free}
        )
        self.assertIsNone(error)
        state["category"] = CATEGORY
        state["word"] = WORD
        self.assertEqual(state["current_turn"], "p1")
        room = app.Room(
            room_id="fake-artist-agent-e2e",
            game_type="fake_artist",
            status="in_game",
            state_version=1,
            game_state=state,
            players=seats,
            agent_enabled=True,
        )
        room.agent_config = AgentConfig.from_payload({
            "url": f"http://127.0.0.1:{self.server.port}/v1",
            "api_key": "sk-test-local",
            "model": "fake-model",
        })
        room.agent_sponsor_id = "p3"  # a real artist funds the room Agent
        app.ROOMS[room.room_id] = room
        app.SESSIONS["sid-3"] = {"room_id": room.room_id, "player_id": "p3"}
        return room, state

    def _agent_error_emits(self):
        return [
            call for call in app.sio.emit.await_args_list
            if call.args and call.args[0] == "agent:error"
        ]

    async def test_a_failed_call_parks_the_room_once_and_retry_resumes(self):
        room, state = self._make_room()
        # Not JSON: the runtime retries, then the room must park on the move.
        self.server.replies = ["not json at all"] * 3
        await self._run_agent_once(room)
        self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.agent_blocked["kind"], "invalid_output")
        self.assertEqual(len(self._agent_error_emits()), 1)
        self.assertEqual(state["strokes"], [])
        self.assertTrue(app._room_agent_busy(room))
        self.assertEqual(len(self.server.requests), 3)

        self.server.replies = [
            json.dumps({"points": [[120, 80], [300, 260]], "reason": "a real stroke"})
        ]
        self.assertTrue((await app.on_agent_retry("sid-3"))["ok"])
        await self._run_agent_once(room)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(len(self.server.requests), 4)
        self.assertEqual(len(state["strokes"]), 1)
        self.assertEqual(state["strokes"][0]["points"], [[120.0, 80.0], [300.0, 260.0]])
        # One popup for the whole episode, even though the retry ran too.
        self.assertEqual(len(self._agent_error_emits()), 1)

    async def test_an_unusable_reply_parks_the_room_and_retry_asks_the_model_again(self):
        room, state = self._make_room()
        # Schema-valid, but every point is the same: the game cannot use it.
        self.server.replies = [
            json.dumps({"points": [[100, 100], [100, 100]], "reason": "a dot"}),
            json.dumps({"points": [[120, 80], [300, 260]], "reason": "a real stroke"}),
        ]
        await self._run_agent_once(room)
        self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.agent_blocked["kind"], "invalid_output")
        self.assertEqual(len(self._agent_error_emits()), 1)
        self.assertEqual(state["strokes"], [])
        self.assertEqual(len(self.server.requests), 1)
        # The rejected reply is forgotten, so one Retry asks the model again.
        self.assertEqual(room.agent_sessions["artist"].decisions, {})

        self.assertTrue((await app.on_agent_retry("sid-3"))["ok"])
        await self._run_agent_once(room)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(len(self.server.requests), 2)
        self.assertEqual(len(state["strokes"]), 1)
        self.assertEqual(state["strokes"][0]["points"], [[120.0, 80.0], [300.0, 260.0]])
        # One popup for the whole episode, even though the retry ran too.
        self.assertEqual(len(self._agent_error_emits()), 1)

    async def test_repeated_unusable_replies_park_again_without_a_second_popup(self):
        room, state = self._make_room()
        self.server.replies = [
            json.dumps({"points": [[100, 100], [100, 100]], "reason": "a dot"})
        ] * fake_artist._AGENT_MAX_ATTEMPTS
        await self._run_agent_once(room)
        self.assertEqual(room.agent_blocked["message"], fake_artist._AGENT_REPLY_MESSAGE)
        for _ in range(fake_artist._AGENT_MAX_ATTEMPTS - 1):
            self.assertTrue((await app.on_agent_retry("sid-3"))["ok"])
            await self._run_agent_once(room)
            self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.agent_blocked["message"], fake_artist._AGENT_REPEATED_MESSAGE)
        self.assertEqual(len(self._agent_error_emits()), 1)
        self.assertEqual(state["strokes"], [])
        self.assertEqual(len(self.server.requests), fake_artist._AGENT_MAX_ATTEMPTS)

    async def test_the_room_agent_is_required_and_cannot_be_removed(self):
        room, _state = self._make_room()
        status = app._agent_status_payload(room)
        self.assertFalse(status["removable"])
        self.assertTrue(all(not role["removable"] and role["required"] for role in status["roles"]))
        result = await app.on_agent_remove("sid-3")
        self.assertFalse(result["ok"])
        self.assertTrue(room.agent_enabled)
        self.assertIsNotNone(room.agent_config)

    async def test_a_seat_the_sponsor_may_not_fund_parks_without_calling_the_model(self):
        # The sponsor is the fake artist, so the real artist bot seat on turn
        # must not put the word into a prompt: the room parks before any
        # model call, and the built-in bot does not draw for that seat.
        room, state = self._make_room(fake_id="p3")
        self.server.replies = [
            json.dumps({"points": [[120, 80], [300, 260]], "reason": "a real stroke"})
        ]
        await self._run_agent_once(room)
        self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.agent_blocked["kind"], "sponsor_gate")
        self.assertIn("secret word", room.agent_blocked["message"])
        self.assertEqual(len(self._agent_error_emits()), 1)
        self.assertEqual(len(self.server.requests), 0)
        self.assertEqual(state["strokes"], [])
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(room.agent_sessions["artist"].decisions, {})

        # Retry cannot clear a sponsor gate, and pops no second dialog.
        self.assertTrue((await app.on_agent_retry("sid-3"))["ok"])
        await self._run_agent_once(room)
        self.assertIsNotNone(room.agent_blocked)
        self.assertEqual(room.agent_blocked["kind"], "sponsor_gate")
        self.assertEqual(len(self.server.requests), 0)
        self.assertEqual(len(self._agent_error_emits()), 1)
        self.assertEqual(state["strokes"], [])


if __name__ == "__main__":
    unittest.main()
