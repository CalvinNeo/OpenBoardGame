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
from game.agent_runtime import AgentConfig, AgentError, parse_output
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
            {"deck_root": str(self.root), "selected_decks": ["base"], "hand_size": 3},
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

    def test_default_inlines_local_jpegs_and_a_url_template_replaces_them(self):
        # Default: the model endpoint never has to download anything.
        self.assertEqual(aidixit.DEFAULT_CONFIG["agent_image_url_template"], "")
        self.assertEqual(aidixit._load_base_config()["agent_image_url_template"], "")
        template = "https://raw.githubusercontent.com/CalvinNeo/aidixitgen/master/{deck}/{file}"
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

    def test_storyteller_prompt_pushes_for_ambiguity(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        guessers = len(state["turn_order"]) - 1
        self.assertEqual(request.context["guessers"], guessers)
        self.assertNotIn("last_round", request.context)
        self.assertIn(f"{guessers} 人要猜", request.prompt)
        self.assertIn("全员猜中你得 0 分", request.prompt)
        self.assertIn("不许出现画面上看得见的具体东西", request.prompt)
        self.assertIn("自检", request.prompt)
        self.assertIn("reason", request.prompt)
        self.assertIn("线索写法", aidixit.AGENT_RULES)
        self.assertIn("含糊", aidixit.STORYTELLER_ROLE.responsibility)

    def test_storyteller_picks_the_candidate_that_splits_the_guessers(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        hand = aidixit._agent_candidates(state, "storyteller", "p1")
        aidixit._agent_apply(state, request, {"cards": [
            {"card": 1, "clue": "一眼就懂", "ambiguity": 9, "reason": "太直白"},
            {"card": 2, "clue": "刚好的一半", "ambiguity": 5, "reason": "绕了一个弯"},
            {"card": 3, "clue": "没人看得懂", "ambiguity": 0, "reason": "太晦涩"},
        ]})
        self.assertEqual(state["agent"]["done"][request.key], "agent")
        self.assertEqual(state["story_card"], hand[1])
        self.assertEqual(state["clue"], "刚好的一半")
        self.assertEqual(aidixit._agent_reasons(state)[request.key], "绕了一个弯")

    def test_storyteller_prefers_the_subtler_candidate_on_a_tie(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        hand = aidixit._agent_candidates(state, "storyteller", "p1")
        aidixit._agent_apply(state, request, {"cards": [
            {"card": 1, "clue": "偏直白", "ambiguity": 6, "reason": "多数人会对上"},
            {"card": 2, "clue": "偏含蓄", "ambiguity": 3, "reason": "只有细心的能对上"},
        ]})
        self.assertEqual(state["story_card"], hand[1])
        self.assertEqual(state["clue"], "偏含蓄")

    def test_storyteller_skips_unusable_candidates(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        hand = aidixit._agent_candidates(state, "storyteller", "p1")
        aidixit._agent_apply(state, request, {"cards": [
            {"card": 99, "clue": "越界", "ambiguity": 5, "reason": "x"},
            {"card": 1, "clue": "   ", "ambiguity": 5, "reason": "x"},
            {"card": 1, "clue": "抱歉，我无法看到图片", "ambiguity": 5, "reason": "x"},
            {"card": 1, "clue": "分数越界", "ambiguity": 11, "reason": "x"},
            {"card": 1, "clue": "布尔分数", "ambiguity": True, "reason": "x"},
            "not a card",
            {"card": 3, "clue": "能用的那条", "ambiguity": 4, "reason": "ok"},
        ]})
        self.assertEqual(state["agent"]["done"][request.key], "agent")
        self.assertEqual(state["story_card"], hand[2])
        self.assertEqual(state["clue"], "能用的那条")
        self.assertEqual(aidixit._agent_reasons(state)[request.key], "ok")

    def test_storyteller_falls_back_when_no_candidate_is_usable(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, request, {"cards": [
            {"card": 0, "clue": "越界", "ambiguity": 5, "reason": "不该留下"},
            {"card": 1, "clue": "", "ambiguity": 5, "reason": "不该留下"},
        ]})
        self.assertEqual(state["agent"]["done"][request.key], "builtin")
        self.assertEqual(state["clue"], "mystery")
        self.assertEqual(aidixit._agent_reasons(state), {})

    def test_single_card_reply_still_works_when_the_schema_is_ignored(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        hand = aidixit._agent_candidates(state, "storyteller", "p1")
        aidixit._agent_apply(state, request, {"card": 3, "clue": "旧格式", "reason": "ok"})
        self.assertEqual(state["story_card"], hand[2])
        self.assertEqual(state["clue"], "旧格式")
        self.assertEqual(aidixit._agent_reasons(state)[request.key], "ok")

    def test_storyteller_prompt_asks_for_angle_and_style_diversity(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        self.assertEqual(request.context["story_rotation"], {"angle": "detail", "style": "word"})
        self.assertNotIn("recent_story_mix", request.context)
        self.assertNotIn("recent_clues", request.context)
        self.assertIn("多样性要求", request.prompt)
        self.assertIn("至少覆盖 3 种不同 angle 和 3 种不同 style", request.prompt)
        self.assertIn("本轮指定：至少 1 条候选的 angle 用 detail", request.prompt)
        self.assertIn("至少 1 条候选的 style 用 word", request.prompt)
        self.assertIn("不要每张牌都写成一句完整的抒情句", request.prompt)
        self.assertIn("局部只是选词的出发点", request.prompt)
        self.assertIn("angle、style", request.prompt)
        self.assertIn("线索要多样", aidixit.AGENT_RULES)
        self.assertIn("angle", aidixit.STORYTELLER_ROLE.responsibility)
        self.assertIn("style", aidixit.STORYTELLER_ROLE.responsibility)

    def test_rules_list_the_angles_styles_and_real_examples(self):
        rules = aidixit.AGENT_RULES
        for angle in aidixit.AGENT_ANGLES:
            self.assertIn(angle, rules)
        for style in aidixit.AGENT_STYLES:
            self.assertIn(style, rules)
        for clue in ("+1", "错位", "知道的多就会快乐吗", "冬天", "逃离", "特洛伊", "周杰伦", "巴黎圣母院"):
            self.assertIn(f"「{clue}」", rules)
        self.assertIn("多样不等于直白", rules)
        self.assertIn("局部只是选词的出发点", rules)

    def test_angle_and_style_tags_are_normalized(self):
        angles, styles = aidixit.AGENT_ANGLES, aidixit.AGENT_STYLES
        self.assertEqual(aidixit._agent_tag("detail", angles, aidixit.AGENT_ANGLE_LABELS), "detail")
        self.assertEqual(aidixit._agent_tag("局部物件", angles, aidixit.AGENT_ANGLE_LABELS), "detail")
        self.assertEqual(aidixit._agent_tag("detail 局部物件", angles, aidixit.AGENT_ANGLE_LABELS), "detail")
        self.assertEqual(aidixit._agent_tag("Word（一个词）", styles, aidixit.AGENT_STYLE_LABELS), "word")
        self.assertEqual(aidixit._agent_tag("随便什么", angles, aidixit.AGENT_ANGLE_LABELS), "")
        self.assertEqual(aidixit._agent_tag(None, angles, aidixit.AGENT_ANGLE_LABELS), "")

    def test_storyteller_prefers_a_fresh_angle_and_style_inside_the_band(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        hand = aidixit._agent_candidates(state, "storyteller", "p1")
        # Card 1 is closer to the ideal ambiguity but keeps the whole-picture
        # poetic voice; card 2 is one step off and takes the pushed angle.
        aidixit._agent_apply(state, request, {"cards": [
            {"card": 1, "clue": "离开时的天气", "ambiguity": 4, "angle": "whole", "style": "line", "reason": "整体气氛"},
            {"card": 2, "clue": "第七个", "ambiguity": 6, "angle": "detail", "style": "word", "reason": "从局部出发"},
        ]})
        self.assertEqual(state["story_card"], hand[1])
        self.assertEqual(state["clue"], "第七个")
        self.assertEqual(state["agent"]["story_log"][-1]["angle"], "detail")
        self.assertEqual(state["agent"]["story_log"][-1]["style"], "word")
        self.assertEqual(state["agent"]["story_log"][-1]["clue"], "第七个")

    def test_storyteller_keeps_the_closest_ambiguity_outside_the_band(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        hand = aidixit._agent_candidates(state, "storyteller", "p1")
        aidixit._agent_apply(state, request, {"cards": [
            {"card": 1, "clue": "一眼看穿", "ambiguity": 9, "angle": "detail", "style": "word", "reason": "太直白"},
            {"card": 2, "clue": "没人懂", "ambiguity": 1, "angle": "whole", "style": "line", "reason": "太晦涩"},
        ]})
        # Neither candidate is usable, so the plain ambiguity ranking applies.
        self.assertEqual(state["story_card"], hand[1])
        self.assertEqual(state["clue"], "没人懂")

    def test_storyteller_accepts_chinese_angle_labels(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        hand = aidixit._agent_candidates(state, "storyteller", "p1")
        aidixit._agent_apply(state, request, {"cards": [
            {"card": 1, "clue": "第七个", "ambiguity": 5, "angle": "局部物件", "style": "一个词", "reason": "ok"},
        ]})
        self.assertEqual(state["story_card"], hand[0])
        self.assertEqual(state["agent"]["story_log"][-1]["angle"], "detail")
        self.assertEqual(state["agent"]["story_log"][-1]["style"], "word")

    def test_rotation_offers_the_least_recently_used_angle_and_style(self):
        self.assertEqual(aidixit._agent_story_rotation([]), {"angle": "detail", "style": "word"})
        history = [
            {"angle": "detail", "style": "word"},
            {"angle": "contrast", "style": "name"},
            {"angle": "culture", "style": "question"},
        ]
        self.assertEqual(
            aidixit._agent_story_rotation(history),
            {"angle": "before_after", "style": "sign"},
        )
        # Once every value has been used, the oldest one comes back first.
        full = [
            {"angle": angle, "style": style}
            for angle, style in zip(aidixit._AGENT_ANGLE_ORDER, aidixit._AGENT_STYLE_ORDER)
        ]
        self.assertEqual(
            aidixit._agent_story_rotation(full),
            {"angle": aidixit._AGENT_ANGLE_ORDER[0], "style": aidixit._AGENT_STYLE_ORDER[0]},
        )

    def test_history_rotates_the_pick_away_from_the_last_combo(self):
        payload = {"cards": [
            {"card": 1, "clue": "旧句式", "ambiguity": 4, "angle": "detail", "style": "word", "reason": "重复"},
            {"card": 2, "clue": "反问", "ambiguity": 6, "angle": "contrast", "style": "question", "reason": "新组合"},
        ]}
        # A fresh seat is pushed to a local detail and a single word, so the
        # closer ambiguity on card 1 also happens to be the wanted voice.
        self.assertEqual(aidixit._agent_story_choice(payload, 3)["card"], 1)
        # Once that voice has been used, the same reply is read differently.
        pick = aidixit._agent_story_choice(payload, 3, [{"angle": "detail", "style": "word"}])
        self.assertEqual(pick["card"], 2)
        self.assertEqual(pick["angle"], "contrast")
        self.assertEqual(pick["style"], "question")

    def test_second_storyteller_turn_rotates_away_from_the_first(self):
        state = self._state()
        first = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, first, {"cards": [
            {"card": 1, "clue": "第七个", "ambiguity": 5, "angle": "detail", "style": "word", "reason": "从局部出发"},
        ]})
        # Jump to this seat's next turn as storyteller.
        state.update(
            phase="story", clue=None, story_card=None, submissions={},
            round=2, storyteller_index=0,
        )
        second = aidixit._agent_request(state, self.players)
        self.assertEqual(second.role, "storyteller")
        self.assertEqual(second.context["story_rotation"], {"angle": "contrast", "style": "name"})
        self.assertEqual(
            second.context["recent_story_mix"],
            [{"angle": "detail", "style": "word", "clue": "第七个"}],
        )
        self.assertEqual(second.context["recent_clues"], ["第七个"])
        self.assertIn("你最近几轮用过的 angle/style：detail/word", second.prompt)
        self.assertIn("本房间最近几轮公开过的线索：「第七个」", second.prompt)
        hand = aidixit._agent_candidates(state, "storyteller", "p1")
        aidixit._agent_apply(state, second, {"cards": [
            {"card": 1, "clue": "还是老样子", "ambiguity": 4, "angle": "detail", "style": "word", "reason": "重复"},
            {"card": 2, "clue": "谁先眨眼", "ambiguity": 6, "angle": "contrast", "style": "name", "reason": "新组合"},
        ]})
        self.assertEqual(state["story_card"], hand[1])
        self.assertEqual(state["clue"], "谁先眨眼")
        self.assertEqual([entry["angle"] for entry in state["agent"]["story_log"]], ["detail", "contrast"])
        self.assertEqual([entry["style"] for entry in state["agent"]["story_log"]], ["word", "name"])

    def test_story_log_and_clue_log_stay_private_and_survive_save_load(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, request, {"cards": [
            {"card": 1, "clue": "第七个", "ambiguity": 5, "angle": "detail", "style": "word", "reason": "从局部出发"},
        ]})
        self.assertEqual(state["agent"]["clue_log"], [{"round": 1, "clue": "第七个"}])
        restored = AiDixitGame.deserialize(json.loads(json.dumps(AiDixitGame.serialize(state))))
        self.assertEqual(restored["agent"]["story_log"], state["agent"]["story_log"])
        self.assertEqual(restored["agent"]["clue_log"], state["agent"]["clue_log"])
        for viewer in ("p1", "p2", "p3"):
            view = AiDixitGame.get_public_view(restored, viewer)
            self.assertNotIn("agent", view)
            self.assertNotIn("story_log", json.dumps(view, ensure_ascii=False))
            self.assertNotIn("clue_log", json.dumps(view, ensure_ascii=False))

    def test_storyteller_prompt_bans_direct_adjectives_and_asks_per_card(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        count = len(aidixit._agent_candidates(state, "storyteller", "p1"))
        self.assertIn(f"全部 {count} 张手牌各写一个候选线索", request.prompt)
        self.assertIn("不许用形容词或动词直接点破画面最显眼的特征", request.prompt)
        self.assertIn("ambiguity", request.prompt)
        self.assertIn("形容词", aidixit.AGENT_RULES)
        self.assertIn("走在路上才知道什么最重", aidixit.AGENT_RULES)
        self.assertIn("ambiguity", aidixit.STORYTELLER_ROLE.responsibility)

    def test_last_round_feedback_reaches_the_storyteller_without_card_ids(self):
        state = self._state()
        story_card = state["players"]["p1"]["hand"][0]
        state["last_result"] = {
            "case": "all",
            "clue": "一个女孩在月光下放风筝",
            "story_card": story_card,
            "correct_voters": ["p2", "p3"],
            "vote_counts": {story_card: 2},
            "scores_delta": {"p1": 0, "p2": 2, "p3": 2},
        }
        request = aidixit._agent_request(state, self.players)
        self.assertEqual(request.role, "storyteller")
        self.assertEqual(request.context["last_round"], {
            "clue": "一个女孩在月光下放风筝",
            "case": "all",
            "correct_guesses": 2,
            "guessers": 2,
        })
        self.assertIn("全员猜中", request.prompt)
        self.assertIn("更含蓄", request.prompt)
        blob = json.dumps(request.context, ensure_ascii=False) + request.prompt
        for pdata in state["players"].values():
            for card_id in pdata["hand"]:
                self.assertNotIn(card_id, blob)

    def test_story_feedback_covers_every_round_case(self):
        self.assertEqual(aidixit._agent_story_feedback(None), "")
        direct = aidixit._agent_story_feedback(
            {"case": "all", "clue": "月亮", "guessers": 3, "correct_guesses": 3}
        )
        self.assertIn("全员猜中", direct)
        self.assertIn("更含蓄", direct)
        obscure = aidixit._agent_story_feedback(
            {"case": "none", "clue": "七", "guessers": 3, "correct_guesses": 0}
        )
        self.assertIn("无人猜中", obscure)
        self.assertIn("更贴近画面", obscure)
        balanced = aidixit._agent_story_feedback(
            {"case": "partial", "clue": "够不着的梦", "guessers": 3, "correct_guesses": 1}
        )
        self.assertIn("3 人里 1 人猜中", balanced)
        self.assertIn("保持", balanced)

    def test_schemas_require_a_reason_and_tolerate_long_text(self):
        payload = parse_output(
            aidixit.STORYTELLER_ROLE,
            json.dumps(
                {
                    "cards": [{
                        "card": 1,
                        "clue": "雾" * 120,
                        "ambiguity": 5,
                        "angle": "detail",
                        "style": "word",
                        "reason": "理" * 200,
                    }],
                },
                ensure_ascii=False,
            ),
        )
        entry = payload["cards"][0]
        self.assertEqual(entry["card"], 1)
        self.assertEqual(entry["angle"], "detail")
        self.assertEqual(entry["style"], "word")
        # Validation is looser than the trim, so a chatty model does not fall
        # back to the built-in bot.
        self.assertEqual(len(aidixit._clean_clue(entry["clue"])), aidixit._AGENT_MAX_CLUE_LENGTH)
        trimmed = aidixit._clean_reason(entry["reason"])
        self.assertEqual(len(trimmed), aidixit._AGENT_MAX_REASON_LENGTH + 1)
        self.assertTrue(trimmed.endswith("…"))
        for role, reply in (
            (aidixit.STORYTELLER_ROLE, {"cards": [{"card": 1, "clue": "x"}]}),
            (aidixit.STORYTELLER_ROLE, {"cards": [{"card": 1, "clue": "x", "reason": "y"}]}),
            (aidixit.STORYTELLER_ROLE, {"cards": [{"card": 1, "clue": "x", "angle": "detail", "style": "word"}]}),
            (aidixit.STORYTELLER_ROLE, {
                "cards": [{"card": 1, "clue": "x", "ambiguity": 5, "style": "word", "reason": "y"}],
            }),
            (aidixit.STORYTELLER_ROLE, {
                "cards": [{"card": 1, "clue": "x", "ambiguity": 5, "angle": "detail", "reason": "y"}],
            }),
            (aidixit.STORYTELLER_ROLE, {"card": 1, "clue": "x", "reason": "y"}),
            (aidixit.VOTER_ROLE, {"card": 1}),
            (aidixit.CARD_PICKER_ROLE, {"card": 1}),
        ):
            with self.subTest(role=role.name, reply=reply):
                with self.assertRaises(AgentError):
                    parse_output(role, json.dumps(reply, ensure_ascii=False))

    def test_reasons_stay_private_until_the_round_is_revealed(self):
        state = self._state()
        story = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, story, {"card": 1, "clue": "够不着的梦", "reason": "选了意象最多的那张"})
        pick = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, pick, {"card": 1, "reason": "这张也像在等谁"})
        _, error = AiDixitGame.apply_action(
            state, "p3", {"type": "submit_card", "card_id": state["players"]["p3"]["hand"][0]}
        )
        self.assertIsNone(error)
        vote = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, vote, {"card": 1, "reason": "线索和这张最贴"})
        # Still hidden while the round is open.
        for viewer in ("p1", "p2", "p3"):
            view = AiDixitGame.get_public_view(state, viewer)
            self.assertNotIn("agent", view)
            self.assertFalse(view.get("last_result"))
        own = state["submissions"]["p3"]
        _, error = AiDixitGame.apply_action(
            state, "p3",
            {"type": "submit_vote", "card_id": next(card for card in state["pool_cards"] if card != own)},
        )
        self.assertIsNone(error)
        reasons = state["last_result"]["agent_reasons"]
        self.assertEqual(reasons, {
            "p1": {"card": "选了意象最多的那张"},
            "p2": {"card": "这张也像在等谁", "vote": "线索和这张最贴"},
        })
        self.assertNotIn("p3", reasons)
        for viewer in ("p1", "p2", "p3"):
            view = AiDixitGame.get_public_view(state, viewer)
            self.assertEqual(view["last_result"]["agent_reasons"], reasons)
        restored = AiDixitGame.deserialize(json.loads(json.dumps(AiDixitGame.serialize(state))))
        self.assertEqual(restored["last_result"]["agent_reasons"], reasons)

    def test_builtin_fallback_leaves_no_reason(self):
        state = self._state()
        request = aidixit._agent_request(state, self.players)
        aidixit._agent_apply(state, request, {"card": 1, "clue": "   ", "reason": "不该留下"})
        self.assertEqual(state["agent"]["done"][request.key], "builtin")
        self.assertEqual(aidixit._agent_reasons(state), {})

    def test_reason_and_clue_text_is_plain_and_bounded(self):
        self.assertEqual(aidixit._clean_reason("抱歉，我无法看到图片"), "")
        self.assertEqual(aidixit._clean_reason("  第一行\n第二行\t  "), "第一行 第二行")
        self.assertEqual(aidixit._clean_clue("“雾里的灯”"), "雾里的灯")
        self.assertEqual(aidixit._clean_clue("a\x00b"), "a b")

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
            json.dumps(
                {
                    "cards": [{
                        "card": 1, "clue": "雾里的灯", "ambiguity": 5,
                        "angle": "detail", "style": "word", "reason": "选了意象最多的那张",
                    }],
                },
                ensure_ascii=False,
            ),
            json.dumps({"card": 1, "reason": "这张也像在等一盏灯"}, ensure_ascii=False),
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
            self.assertEqual(len(urls), len(original_hands[seat]))
            self.assertTrue(all(url.startswith("data:image/jpeg;base64,") for url in urls))
            # Inline pictures carry no file names, and no card id of any seat
            # may appear in the prompt text either.
            blob = json.dumps(content, ensure_ascii=False)
            for cards in original_hands.values():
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

    async def _drain_agent_tasks(self, room) -> None:
        for _ in range(8):
            task = room.agent_task
            if task is None:
                break
            await task
            await asyncio.sleep(0)

    async def test_a_full_round_reveals_the_agent_reasons(self):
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
        self.server.replies = [
            json.dumps(
                {
                    "cards": [{
                        "card": 1, "clue": "够不着的梦", "ambiguity": 5,
                        "angle": "detail", "style": "word", "reason": "选了意象最多的那张",
                    }],
                },
                ensure_ascii=False,
            ),
            json.dumps({"card": 1, "reason": "这张也像在等谁"}, ensure_ascii=False),
            json.dumps({"card": 1, "reason": "线索和这张最贴"}, ensure_ascii=False),
        ]
        room = app.Room(
            room_id="aidixit-agent-round",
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
        await self._drain_agent_tasks(room)
        self.assertEqual(state["phase"], "submit")
        self.assertEqual(state["clue"], "够不着的梦")

        _, error = AiDixitGame.apply_action(
            state, "p3", {"type": "submit_card", "card_id": state["players"]["p3"]["hand"][0]}
        )
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "vote")

        await app._maybe_run_agents(room)
        await self._drain_agent_tasks(room)
        self.assertIn("p2", state["votes"])

        own = state["submissions"]["p3"]
        _, error = AiDixitGame.apply_action(
            state, "p3",
            {"type": "submit_vote", "card_id": next(card for card in state["pool_cards"] if card != own)},
        )
        self.assertIsNone(error)
        self.assertIsNone(room.agent_blocked)
        self.assertEqual(len(self.server.requests), 3)
        self.assertEqual(state["last_result"]["agent_reasons"], {
            "p1": {"card": "选了意象最多的那张"},
            "p2": {"card": "这张也像在等谁", "vote": "线索和这张最贴"},
        })
