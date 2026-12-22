import asyncio
import json
import re
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import app
from game import ai_dixit as aidixit
from game.agent_runtime import AgentConfig
from game.ai_dixit import AiDixitGame

ROOT = Path(__file__).resolve().parents[1]


class AiDixitTests(unittest.TestCase):
    def _write_cards(self, root: Path, deck_id: str, count: int) -> None:
        deck_path = root / deck_id
        deck_path.mkdir(parents=True, exist_ok=True)
        for idx in range(count):
            (deck_path / f"card_{idx}.jpg").write_bytes(b"")

    def _players(self):
        return [
            {"player_id": "p1", "name": "Alice", "seat": 0, "is_bot": False},
            {"player_id": "p2", "name": "Bob", "seat": 1, "is_bot": False},
            {"player_id": "p3", "name": "Cara", "seat": 2, "is_bot": False},
        ]

    def test_init_game_deals_hands(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            self._write_cards(root, "base", 9)
            state = AiDixitGame.init_game(
                {"deck_root": str(root), "selected_decks": ["base"], "hand_size": 2, "target_score": 10},
                self._players(),
            )
        self.assertEqual(state["phase"], "story")
        self.assertEqual(state["storyteller_index"], 0)
        self.assertEqual(state["turn_order"], ["p1", "p2", "p3"])
        for pid in ("p1", "p2", "p3"):
            self.assertEqual(len(state["players"][pid]["hand"]), 2)
            self.assertEqual(state["players"][pid]["score"], 0)

    def test_init_game_requires_enough_cards(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            self._write_cards(root, "base", 3)
            with self.assertRaises(ValueError):
                AiDixitGame.init_game(
                    {"deck_root": str(root), "selected_decks": ["base"], "hand_size": 2},
                    self._players(),
                )

    def test_submit_story_requires_storyteller(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            self._write_cards(root, "base", 9)
            state = AiDixitGame.init_game(
                {"deck_root": str(root), "selected_decks": ["base"], "hand_size": 2},
                self._players(),
            )
        non_story_card = state["players"]["p2"]["hand"][0]
        _, error = AiDixitGame.apply_action(
            state,
            "p2",
            {"type": "submit_story", "card_id": non_story_card, "clue": "hint"},
        )
        self.assertEqual(error, "not storyteller")

    def _vote_state(self):
        return {
            "players": {
                "p1": {"score": 0, "hand": [], "color": "#f00"},
                "p2": {"score": 0, "hand": [], "color": "#0f0"},
                "p3": {"score": 0, "hand": [], "color": "#00f"},
            },
            "player_meta": {
                "p1": {"name": "Alice", "seat": 0, "is_bot": False},
                "p2": {"name": "Bob", "seat": 1, "is_bot": False},
                "p3": {"name": "Cara", "seat": 2, "is_bot": False},
            },
            "turn_order": ["p1", "p2", "p3"],
            "storyteller_index": 0,
            "round": 1,
            "phase": "vote",
            "clue": "mystery",
            "story_card": "base/story.jpg",
            "submissions": {
                "p1": "base/story.jpg",
                "p2": "base/p2.jpg",
                "p3": "base/p3.jpg",
            },
            "pool_cards": ["base/story.jpg", "base/p2.jpg", "base/p3.jpg"],
            "votes": {},
            "deck": [],
            "discard": [],
            "last_result": None,
            "config": {"hand_size": 6, "target_score": 30, "reshuffle_discard": False},
            "game_over": False,
            "winner": [],
        }

    def test_scoring_all_correct(self):
        state = self._vote_state()
        AiDixitGame.apply_action(state, "p2", {"type": "submit_vote", "card_id": "base/story.jpg"})
        AiDixitGame.apply_action(state, "p3", {"type": "submit_vote", "card_id": "base/story.jpg"})
        self.assertEqual(state["last_result"]["case"], "all")
        self.assertEqual(state["players"]["p1"]["score"], 0)
        self.assertEqual(state["players"]["p2"]["score"], 2)
        self.assertEqual(state["players"]["p3"]["score"], 2)

    def test_scoring_none_correct(self):
        state = self._vote_state()
        AiDixitGame.apply_action(state, "p2", {"type": "submit_vote", "card_id": "base/p3.jpg"})
        AiDixitGame.apply_action(state, "p3", {"type": "submit_vote", "card_id": "base/p2.jpg"})
        self.assertEqual(state["last_result"]["case"], "none")
        self.assertEqual(state["players"]["p1"]["score"], 0)
        self.assertEqual(state["players"]["p2"]["score"], 3)
        self.assertEqual(state["players"]["p3"]["score"], 3)

    def test_scoring_partial(self):
        state = self._vote_state()
        AiDixitGame.apply_action(state, "p2", {"type": "submit_vote", "card_id": "base/story.jpg"})
        AiDixitGame.apply_action(state, "p3", {"type": "submit_vote", "card_id": "base/p2.jpg"})
        self.assertEqual(state["last_result"]["case"], "partial")
        self.assertEqual(state["players"]["p1"]["score"], 3)
        self.assertEqual(state["players"]["p2"]["score"], 4)
        self.assertEqual(state["players"]["p3"]["score"], 0)

    def test_vote_cannot_target_own_card(self):
        state = self._vote_state()
        _, error = AiDixitGame.apply_action(state, "p2", {"type": "submit_vote", "card_id": "base/p2.jpg"})
        self.assertEqual(error, "cannot vote for your card")

    def test_public_view_has_no_votes_before_voting(self):
        state = self._vote_state()
        for viewer_id in (*state["turn_order"], "spectator"):
            with self.subTest(viewer=viewer_id):
                view = AiDixitGame.get_public_view(state, viewer_id)
                self.assertEqual(view["votes_cast"], 0)
                self.assertEqual(view["voted_ids"], [])
                self.assertEqual(view["votes_by_card"], {})
                self.assertFalse(view["voted"])
                self.assertIsNone(view["vote_card_id"])

    def test_public_view_keeps_in_progress_vote_choices_private(self):
        for card_id in ("base/story.jpg", "base/p3.jpg"):
            state = self._vote_state()
            _, error = AiDixitGame.apply_action(
                state, "p2", {"type": "submit_vote", "card_id": card_id}
            )
            self.assertIsNone(error)
            self.assertEqual(state["phase"], "vote")
            for viewer_id in (*state["turn_order"], "spectator"):
                with self.subTest(card=card_id, viewer=viewer_id):
                    view = AiDixitGame.get_public_view(state, viewer_id)
                    self.assertEqual(view["votes_cast"], 1)
                    self.assertEqual(view["votes_by_card"], {})
                    self.assertEqual(view["voted"], viewer_id == "p2")
                    self.assertEqual(view["vote_card_id"], card_id if viewer_id == "p2" else None)
                    self.assertEqual(
                        [card["card_id"] for card in view["pool_cards"]], state["pool_cards"]
                    )
                    self.assertIsNone(view["last_result"])
                    self.assertEqual(view["voted_ids"], ["p2"])
                    for private_field in ("votes", "vote_counts", "story_card", "submissions", "card_owners"):
                        self.assertNotIn(private_field, view)
            self.assertEqual(state["votes"], {"p2": card_id})

    def test_public_view_reveals_votes_only_after_last_vote(self):
        for target_score, expected_phase in ((30, "story"), (1, "game_over")):
            with self.subTest(phase=expected_phase):
                state = self._vote_state()
                state["config"]["target_score"] = target_score
                for player_id, card_id in (("p2", "base/story.jpg"), ("p3", "base/p2.jpg")):
                    _, error = AiDixitGame.apply_action(
                        state, player_id, {"type": "submit_vote", "card_id": card_id}
                    )
                    self.assertIsNone(error)
                self.assertEqual(state["phase"], expected_phase)
                for viewer_id in (*state["turn_order"], "spectator"):
                    view = AiDixitGame.get_public_view(state, viewer_id)
                    result = view["last_result"]
                    self.assertEqual(result["story_card"], "base/story.jpg")
                    self.assertEqual(result["vote_counts"], {"base/story.jpg": 1, "base/p2.jpg": 1})
                    self.assertEqual(result["votes_by_card"], {
                        "base/story.jpg": [{"player_id": "p2", "name": "Bob", "color": "#0f0"}],
                        "base/p2.jpg": [{"player_id": "p3", "name": "Cara", "color": "#00f"}],
                    })
                    self.assertEqual(result["card_owners"], {
                        "base/story.jpg": "p1", "base/p2.jpg": "p2", "base/p3.jpg": "p3",
                    })
                    self.assertEqual(view["votes_cast"], 0)
                    self.assertEqual(view["votes_by_card"], {})

    def test_result_card_owners_survive_save_load_and_new_submissions(self):
        state = self._vote_state()
        expected_owners = {card_id: player_id for player_id, card_id in state["submissions"].items()}
        for player_id in ("p2", "p3"):
            _, error = AiDixitGame.apply_action(
                state, player_id, {"type": "submit_vote", "card_id": "base/story.jpg"}
            )
            self.assertIsNone(error)
        self.assertEqual(state["submissions"], {})
        restored = AiDixitGame.deserialize(json.loads(json.dumps(AiDixitGame.serialize(state))))
        restored["submissions"]["p2"] = "base/new.jpg"
        for viewer_id in (*state["turn_order"], "spectator"):
            with self.subTest(viewer=viewer_id):
                view = AiDixitGame.get_public_view(restored, viewer_id)
                self.assertEqual(view["last_result"]["card_owners"], expected_owners)

    def test_saved_votes_stay_private_after_loading(self):
        state = self._vote_state()
        state["votes"] = {"p2": "base/story.jpg"}
        restored = AiDixitGame.deserialize(json.loads(json.dumps(AiDixitGame.serialize(state))))
        self.assertEqual(restored["votes"], state["votes"])
        for viewer_id in (*state["turn_order"], "spectator"):
            with self.subTest(viewer=viewer_id):
                view = AiDixitGame.get_public_view(restored, viewer_id)
                self.assertEqual(view["votes_cast"], 1)
                self.assertEqual(view["votes_by_card"], {})
                self.assertEqual(view["vote_card_id"], "base/story.jpg" if viewer_id == "p2" else None)

def _write_image_cards(root: Path, deck_id: str, count: int) -> None:
    from PIL import Image

    deck_path = root / deck_id
    deck_path.mkdir(parents=True, exist_ok=True)
    for idx in range(count):
        Image.new("RGB", (64, 48), (idx * 5 % 256, 80, 160)).save(deck_path / f"card_{idx}.jpg")


class AiDixitAgentTests(unittest.TestCase):
    """Bot seats hand their decisions to the room Agent; humans never do."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        _write_image_cards(self.root, "base", 40)
        self.players = [
            {"player_id": "p1", "name": "Bot Story", "seat": 0, "is_bot": True},
            {"player_id": "p2", "name": "Bot Two", "seat": 1, "is_bot": True},
            {"player_id": "p3", "name": "Human", "seat": 2, "is_bot": False},
        ]

    def _state(self, **overrides):
        config = {
            "deck_root": str(self.root),
            "selected_decks": ["base"],
            "hand_size": 3,
            "target_score": 30,
            # Local JPEGs keep these unit tests off the network.
            "agent_image_url_template": "",
        }
        config.update(overrides)
        return AiDixitGame.init_game(config, self.players)

    def test_roles_are_optional_and_fall_back_to_the_builtin_bot(self):
        hooks = AiDixitGame.SERVER_HOOKS
        self.assertEqual(
            [role.name for role in hooks.agent_roles],
            ["storyteller", "card_picker", "voter"],
        )
        for role in hooks.agent_roles:
            with self.subTest(role=role.name):
                self.assertFalse(role.required)
                self.assertTrue(role.removable)
                self.assertEqual(role.output, "structured")
                self.assertIsNotNone(role.fallback)
        self.assertTrue(hooks.agent_keeps_result_on_state_change)
        self.assertTrue(hooks.run_bots_on_reconnect)
        self.assertEqual(hooks.bot_action_visibility, "type")
        self.assertIsNotNone(hooks.start_guard)
        self.assertTrue(hooks.agent_rules)

    def test_story_request_shows_only_the_storytellers_own_hand(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        self.assertEqual(request.role, "storyteller")
        self.assertEqual(request.context["seat"], "p1")
        self.assertEqual(request.key, f"storyteller:{state['game_token']}:1:p1")
        self.assertEqual(
            [image.label for image in request.images],
            ["hand card 1", "hand card 2", "hand card 3"],
        )
        self.assertTrue(
            all(image.data_url.startswith("data:image/jpeg;base64,") for image in request.images)
        )
        self.assertIsNone(request.context["clue"])
        self.assertNotIn("story_card", request.context)
        blob = json.dumps(request.context, ensure_ascii=False) + request.prompt
        for pdata in state["players"].values():
            for card_id in pdata["hand"]:
                self.assertNotIn(card_id, blob)
        # Asking for a decision must not write to the game state.
        self.assertNotIn("agent", state)

    def test_agent_follows_the_phases_and_never_touches_a_human_seat(self):
        state = self._state()
        story = aidixit._agent_request(state, self.players)
        expected_card = aidixit._agent_candidates(state, "storyteller", "p1")[1]
        aidixit._agent_apply(state, story, {"card": 2, "clue": "  雾里的灯  "})
        self.assertEqual(state["phase"], "submit")
        self.assertEqual(state["clue"], "雾里的灯")
        self.assertEqual(state["story_card"], expected_card)
        self.assertEqual(state["agent"]["done"][story.key], "agent")

        pick = aidixit._agent_request(state, self.players)
        self.assertEqual(pick.role, "card_picker")
        self.assertEqual(pick.context["seat"], "p2")
        self.assertEqual(pick.context["clue"], "雾里的灯")
        self.assertNotIn(state["story_card"], json.dumps(pick.context, ensure_ascii=False))
        picked = aidixit._agent_candidates(state, "card_picker", "p2")[0]
        aidixit._agent_apply(state, pick, {"card": 1})
        self.assertEqual(state["submissions"]["p2"], picked)
        # The human seat is still pending, so the Agent has nothing left to do.
        self.assertIsNone(aidixit._agent_request(state, self.players))

        _, error = AiDixitGame.apply_action(
            state, "p3", {"type": "submit_card", "card_id": state["players"]["p3"]["hand"][0]}
        )
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "vote")
        vote = aidixit._agent_request(state, self.players)
        self.assertEqual(vote.role, "voter")
        self.assertEqual(vote.context["seat"], "p2")
        candidates = aidixit._agent_candidates(state, "voter", "p2")
        self.assertEqual(
            candidates, [card for card in state["pool_cards"] if card != picked]
        )
        self.assertEqual(
            [image.label for image in vote.images], ["pool card 1", "pool card 2"]
        )
        aidixit._agent_apply(state, vote, {"card": 1})
        self.assertEqual(state["votes"]["p2"], candidates[0])

    def test_human_storyteller_gets_no_request(self):
        players = [
            {"player_id": "p1", "name": "Human", "seat": 0, "is_bot": False},
            {"player_id": "p2", "name": "Bot A", "seat": 1, "is_bot": True},
            {"player_id": "p3", "name": "Bot B", "seat": 2, "is_bot": True},
        ]
        state = AiDixitGame.init_game(
            {
                "deck_root": str(self.root),
                "selected_decks": ["base"],
                "hand_size": 3,
                "agent_image_url_template": "",
            },
            players,
        )
        self.assertIsNone(aidixit._agent_request(state, players))

    def test_unusable_replies_fall_back_to_the_builtin_bot(self):
        unusable = (
            {"card": 99, "clue": "x"},
            {"card": 0, "clue": "x"},
            {"card": True, "clue": "x"},
            {"card": 1, "clue": "   "},
            {"card": 1},
            {"card": 1, "clue": "抱歉，我无法看到图片"},
            {"card": 1, "clue": "Sorry, I cannot see the pictures"},
        )
        for reply in unusable:
            with self.subTest(reply=reply):
                state = self._state()
                request = aidixit._agent_request(state, self.players)
                aidixit._agent_apply(state, request, reply)
                self.assertEqual(state["agent"]["done"][request.key], "builtin")
                self.assertEqual(state["phase"], "submit")
                self.assertEqual(state["clue"], "mystery")

    def test_long_clue_is_trimmed_not_rejected(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, request, {"card": 1, "clue": "灯" * 120})
        self.assertEqual(state["agent"]["done"][request.key], "agent")
        self.assertEqual(len(state["clue"]), aidixit._AGENT_MAX_CLUE_LENGTH)

    def test_stale_or_repeated_decisions_are_ignored(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        state["round"] += 1
        aidixit._agent_apply(state, request, {"card": 1, "clue": "late"})
        self.assertEqual(state["phase"], "story")
        self.assertIsNone(state["clue"])
        self.assertNotIn(request.key, aidixit._agent_done(state))

        state = self._state()
        request = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, request, {"card": 1, "clue": "first"})
        aidixit._agent_apply(state, request, {"card": 2, "clue": "second"})
        self.assertEqual(state["clue"], "first")
        self.assertEqual(state["agent"]["done"][request.key], "agent")

    def test_a_finished_decision_is_not_requested_again(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        aidixit._agent_mark_done(state, request.key, "agent")
        self.assertIsNone(aidixit._agent_request(state, self.players))

    def test_fallback_reply_runs_the_builtin_bot(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        output = aidixit.STORYTELLER_ROLE.fallback(state, request)
        self.assertEqual(output["note"], aidixit._AGENT_FALLBACK_NOTE)
        aidixit._agent_apply(state, request, output)
        self.assertEqual(state["agent"]["done"][request.key], "builtin")
        self.assertEqual(state["phase"], "submit")
        self.assertEqual(state["clue"], "mystery")

    def test_unreadable_pictures_leave_the_seat_to_the_builtin_bot(self):
        empty_root = self.root / "empty"
        deck = empty_root / "blank"
        deck.mkdir(parents=True)
        for idx in range(20):
            (deck / f"card_{idx}.jpg").write_bytes(b"")
        state = self._state(deck_root=str(empty_root), selected_decks=["blank"])
        self.assertIsNone(aidixit._agent_request(state, self.players))

    def test_published_url_template_replaces_local_encoding(self):
        template = "https://raw.githubusercontent.com/CalvinNeo/aidixitgen/master/{deck}/{file}"
        self.assertEqual(aidixit.DEFAULT_CONFIG["agent_image_url_template"], template)
        state = self._state(agent_image_url_template=template)
        request = aidixit._agent_request(state, self.players)
        self.assertEqual(
            [image.data_url for image in request.images],
            [
                template.format(deck="base", file=Path(card_id).name)
                for card_id in state["players"]["p1"]["hand"]
            ],
        )
        self.assertEqual(
            aidixit._agent_public_image_url(
                "my deck/a b.jpg", {"agent_image_url_template": template}
            ),
            "https://raw.githubusercontent.com/CalvinNeo/aidixitgen/master/my%20deck/a%20b.jpg",
        )
        for bad in ("", "http://x.test/{deck}/{file}", "https://x.test/{deck}"):
            with self.subTest(template=bad):
                self.assertIsNone(
                    aidixit._agent_public_image_url("base/a.jpg", {"agent_image_url_template": bad})
                )

    def test_start_guard_requires_a_configured_agent(self):
        guard = AiDixitGame.SERVER_HOOKS.start_guard
        self.assertIsNotNone(guard(SimpleNamespace(agent_enabled=True, agent_config=None), "p1", {}, None))
        self.assertIsNone(guard(SimpleNamespace(agent_enabled=True, agent_config=object()), "p1", {}, None))
        self.assertIsNone(guard(SimpleNamespace(agent_enabled=False, agent_config=None), "p1", {}, None))

    def test_agent_book_survives_save_load_and_stays_private(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, request, {"card": 1, "clue": "雾"})
        restored = AiDixitGame.deserialize(json.loads(json.dumps(AiDixitGame.serialize(state))))
        self.assertEqual(restored["agent"]["done"], state["agent"]["done"])
        self.assertEqual(restored["game_token"], state["game_token"])
        view = AiDixitGame.get_public_view(restored, "p3")
        for private_field in ("agent", "game_token", "story_card", "submissions"):
            self.assertNotIn(private_field, view)

    def test_rematch_uses_a_fresh_token(self):
        self.assertNotEqual(self._state()["game_token"], self._state()["game_token"])

    def test_lobby_uses_the_shared_bot_agent_switch(self):
        room_js = (ROOT / "static" / "room.js").read_text(encoding="utf-8")
        match = re.search(r"GAMES_WITH_OWN_AGENT_CONTROL = new Set\(\[(.*?)\]\)", room_js, re.S)
        self.assertIsNotNone(match)
        self.assertNotIn('"aidixit"', match.group(1))
        script = (ROOT / "static" / "games" / "aidixit.js").read_text(encoding="utf-8")
        self.assertNotIn("window.obgRoomAgent", script)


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


class AiDixitAgentRoomTests(unittest.IsolatedAsyncioTestCase):
    """End to end: the room driver calls a real chat-completions endpoint."""

    async def asyncSetUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        _write_image_cards(self.root, "base", 40)
        self.server = _FakeChatServer([
            json.dumps({"card": 1, "clue": "雾里的灯"}, ensure_ascii=False),
            json.dumps({"card": 1}, ensure_ascii=False),
        ])
        self.server.start()
        self.old_rooms = dict(app.ROOMS)
        app.ROOMS.clear()
        self.patches = [
            patch.object(app, "sio", MagicMock(emit=AsyncMock())),
            patch.object(app, "_emit_game_state", AsyncMock()),
            patch.object(app, "_emit_room_state", AsyncMock()),
            patch.object(app, "_sync_game_over_status", AsyncMock()),
            patch.object(app, "_save_room_state", MagicMock()),
            patch.object(app, "_maybe_run_bots", AsyncMock()),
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
        self.server.stop()
        self.tmp.cleanup()

    async def test_agent_plays_the_bot_seats_through_a_real_chat_completions_call(self):
        seats = [
            app.Player(player_id="p1", name="Bot Story", seat=0, socket_id=None, is_bot=True),
            app.Player(player_id="p2", name="Bot Two", seat=1, socket_id=None, is_bot=True),
            app.Player(player_id="p3", name="Human", seat=2, socket_id="sid-2",
                       connected=True, seat_claimed=True, reconnect_token="tok-2"),
        ]
        state = AiDixitGame.init_game(
            {"deck_root": str(self.root), "selected_decks": ["base"], "hand_size": 3},
            [{"player_id": seat.player_id, "name": seat.name, "seat": seat.seat,
              "is_bot": seat.is_bot} for seat in seats],
        )
        original_hands = {
            player_id: list(pdata["hand"]) for player_id, pdata in state["players"].items()
        }
        prefix = "https://raw.githubusercontent.com/CalvinNeo/aidixitgen/master/"

        room = app.Room(
            room_id="aidixit-agent-e2e",
            game_type="aidixit",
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
        app.ROOMS[room.room_id] = room

        await app._maybe_run_agents(room)
        for _ in range(8):
            task = room.agent_task
            if task is None:
                break
            await task
            await asyncio.sleep(0)

        self.assertIsNone(room.agent_blocked)
        self.assertEqual(len(self.server.requests), 2)
        # The bot storyteller told the story and the second bot played a card;
        # the round waits for the human seat.
        self.assertEqual(state["phase"], "submit")
        self.assertEqual(state["clue"], "雾里的灯")
        self.assertEqual(set(state["submissions"]), {"p1", "p2"})

        first, second = self.server.requests
        self.assertEqual(first["path"], "/v1/chat/completions")
        self.assertEqual(first["authorization"], "Bearer sk-test-local")
        for request, seat in ((first, "p1"), (second, "p2")):
            self.assertEqual(request["body"]["model"], "fake-model")
            content = request["body"]["messages"][1]["content"]
            self.assertIsInstance(content, list)
            urls = [part["image_url"]["url"] for part in content if part["type"] == "image_url"]
            self.assertEqual(urls, [prefix + card_id for card_id in original_hands[seat]])
            blob = json.dumps(content, ensure_ascii=False)
            for other_seat, cards in original_hands.items():
                if other_seat == seat:
                    continue
                for card_id in cards:
                    self.assertNotIn(card_id, blob)

        first_text = "\n".join(
            part["text"] for part in first["body"]["messages"][1]["content"] if part["type"] == "text"
        )
        self.assertIn("讲述者", first_text)
        self.assertIn("hand card 1", first_text)
        second_text = "\n".join(
            part["text"] for part in second["body"]["messages"][1]["content"] if part["type"] == "text"
        )
        self.assertIn("雾里的灯", second_text)
        self.assertNotIn(state["story_card"], second_text)

        self.assertEqual(state["agent"]["done"], {
            f"storyteller:{state['game_token']}:1:p1": "agent",
            f"card_picker:{state['game_token']}:1:p2": "agent",
        })
        sessions = {name: session.to_payload() for name, session in room.agent_sessions.items()}
        self.assertIn(f"storyteller:{state['game_token']}:1:p1", sessions["storyteller"]["decisions"])
        self.assertNotIn("sk-test-local", json.dumps(sessions))
        self.assertNotIn("data:image", json.dumps(sessions))
