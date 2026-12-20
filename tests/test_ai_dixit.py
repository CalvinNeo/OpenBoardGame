import json
import tempfile
import unittest
from pathlib import Path

from game.ai_dixit import AiDixitGame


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
