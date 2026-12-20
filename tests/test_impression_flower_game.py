import unittest

from game.impression_flower import ImpressionFlowerGame


def _players(count):
    return [
        {
            "player_id": f"p{idx}",
            "name": f"P{idx}",
            "seat": idx,
            "is_bot": False,
        }
        for idx in range(count)
    ]


def _submit_drawings(state):
    for setter_id in list(state["assignments"].keys()):
        events, error = ImpressionFlowerGame.apply_action(
            state,
            setter_id,
            {"type": "submit_drawing", "image_data": f"img-{setter_id}"},
        )
        if error:
            raise AssertionError(error)


class ImpressionFlowerGameTests(unittest.TestCase):
    def test_init_assignments(self):
        players = _players(3)
        state = ImpressionFlowerGame.init_game({}, players)
        self.assertEqual(state["phase"], "draw")
        self.assertEqual(state["round"], 1)
        self.assertEqual(state["guesser_id"], "p0")
        self.assertEqual(len(state["assignments"]), 2)
        self.assertEqual(len(state["decoys"]), 2)
        self.assertNotIn("p0", state["assignments"])

    def test_draw_to_guess_transition(self):
        state = ImpressionFlowerGame.init_game({}, _players(3))
        _submit_drawings(state)
        self.assertEqual(state["phase"], "guess")
        self.assertEqual(len(state["drawing_order"]), 2)
        self.assertEqual(len(state["word_bank"]), 4)

    def test_guess_scoring(self):
        state = ImpressionFlowerGame.init_game({}, _players(3))
        _submit_drawings(state)
        matches = [
            {"drawing_id": setter_id, "word": word}
            for setter_id, word in state["assignments"].items()
        ]
        events, error = ImpressionFlowerGame.apply_action(
            state,
            state["guesser_id"],
            {"type": "submit_matches", "matches": matches},
        )
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["players"]["p0"]["score"], 2)
        self.assertEqual(state["players"]["p1"]["score"], 1)
        self.assertEqual(state["players"]["p2"]["score"], 1)

    def test_review_view_contains_words(self):
        state = ImpressionFlowerGame.init_game({}, _players(3))
        _submit_drawings(state)
        matches = [
            {"drawing_id": setter_id, "word": word}
            for setter_id, word in state["assignments"].items()
        ]
        ImpressionFlowerGame.apply_action(
            state,
            state["guesser_id"],
            {"type": "submit_matches", "matches": matches},
        )
        setter_id = next(iter(state["assignments"].keys()))
        view = ImpressionFlowerGame.get_public_view(state, setter_id)
        review = view.get("review_drawings") or []
        entry = next(item for item in review if item["drawing_id"] == setter_id)
        self.assertEqual(entry["actual_word"], state["assignments"][setter_id])
        self.assertEqual(entry["guessed_word"], state["last_result"]["matches"][setter_id])

    def test_review_vote_scoring(self):
        state = ImpressionFlowerGame.init_game({"allow_review_votes": True}, _players(3))
        _submit_drawings(state)
        matches = [
            {"drawing_id": setter_id, "word": word}
            for setter_id, word in state["assignments"].items()
        ]
        ImpressionFlowerGame.apply_action(
            state,
            state["guesser_id"],
            {"type": "submit_matches", "matches": matches},
        )
        setter_id = next(iter(state["assignments"].keys()))
        voter_id = state["guesser_id"]
        base_score = state["players"][setter_id]["score"]
        events, error = ImpressionFlowerGame.apply_action(
            state,
            voter_id,
            {"type": "review_vote", "drawing_id": setter_id, "vote": 1},
        )
        self.assertIsNone(error)
        self.assertEqual(state["players"][setter_id]["score"], base_score + 1)
        ImpressionFlowerGame.apply_action(
            state,
            voter_id,
            {"type": "review_vote", "drawing_id": setter_id, "vote": 1},
        )
        self.assertEqual(state["players"][setter_id]["score"], base_score)
        ImpressionFlowerGame.apply_action(
            state,
            voter_id,
            {"type": "review_vote", "drawing_id": setter_id, "vote": -1},
        )
        self.assertEqual(state["players"][setter_id]["score"], base_score - 1)

    def test_word_bank_visible_to_setters_during_guess(self):
        state = ImpressionFlowerGame.init_game({}, _players(3))
        _submit_drawings(state)
        setter_id = next(iter(state["assignments"].keys()))
        view = ImpressionFlowerGame.get_public_view(state, setter_id)
        self.assertEqual(view["phase"], "guess")
        self.assertEqual(view["word_bank"], state["word_bank"])

    def _reach_round_end(self, config=None, count=3):
        state = ImpressionFlowerGame.init_game(config or {}, _players(count))
        _submit_drawings(state)
        matches = [
            {"drawing_id": setter_id, "word": word}
            for setter_id, word in state["assignments"].items()
        ]
        events, error = ImpressionFlowerGame.apply_action(
            state,
            state["guesser_id"],
            {"type": "submit_matches", "matches": matches},
        )
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_end")
        return state

    def test_continue_needs_every_player(self):
        state = self._reach_round_end({"rounds_per_guesser": 1})
        events, error = ImpressionFlowerGame.apply_action(state, "p0", {"type": "continue_game"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["round_ready"], ["p0"])
        self.assertEqual(ImpressionFlowerGame.get_legal_actions(state, "p0"), [])
        events, error = ImpressionFlowerGame.apply_action(state, "p0", {"type": "continue_game"})
        self.assertEqual(error, "already ready")

        view = ImpressionFlowerGame.get_public_view(state, "p1")
        ready = {player["player_id"]: player["ready"] for player in view["players"]}
        self.assertEqual(ready, {"p0": True, "p1": False, "p2": False})
        self.assertEqual(view["round_ready"], ["p0"])

        for pid in ("p1", "p2"):
            events, error = ImpressionFlowerGame.apply_action(state, pid, {"type": "continue_game"})
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "draw")
        self.assertEqual(state["round"], 1)
        self.assertEqual(state["guesser_id"], "p1")
        self.assertEqual(state["round_ready"], [])

    def test_end_game_opens_final_review_then_game_over(self):
        state = self._reach_round_end()
        events, error = ImpressionFlowerGame.apply_action(state, "p1", {"type": "end_game"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])
        self.assertEqual(ImpressionFlowerGame.get_legal_actions(state, "p1"), ["confirm_end"])

        events, error = ImpressionFlowerGame.apply_action(state, "p1", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(ImpressionFlowerGame.get_legal_actions(state, "p1"), [])
        for pid in ("p0", "p2"):
            events, error = ImpressionFlowerGame.apply_action(state, pid, {"type": "confirm_end"})
            self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(ImpressionFlowerGame.get_legal_actions(state, "p0"), [])

    def test_last_guesser_finishes_in_final_review(self):
        state = self._reach_round_end({"rounds_per_guesser": 1}, count=3)
        for pid in ("p0", "p1", "p2"):
            ImpressionFlowerGame.apply_action(state, pid, {"type": "continue_game"})
        for expected_guesser in ("p1", "p2"):
            self.assertEqual(state["guesser_id"], expected_guesser)
            self.assertEqual(state["phase"], "draw")
            _submit_drawings(state)
            matches = [
                {"drawing_id": setter_id, "word": word}
                for setter_id, word in state["assignments"].items()
            ]
            ImpressionFlowerGame.apply_action(
                state, state["guesser_id"], {"type": "submit_matches", "matches": matches}
            )
            self.assertEqual(state["phase"], "round_end")
            for pid in ("p0", "p1", "p2"):
                ImpressionFlowerGame.apply_action(state, pid, {"type": "continue_game"})
        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])

    def test_final_breakdown_lists_score_sources(self):
        state = self._reach_round_end({"rounds_per_guesser": 1, "allow_review_votes": True})
        setter_id = next(iter(state["assignments"].keys()))
        events, error = ImpressionFlowerGame.apply_action(
            state, "p0", {"type": "review_vote", "drawing_id": setter_id, "vote": 1}
        )
        self.assertIsNone(error)
        ImpressionFlowerGame.apply_action(state, "p2", {"type": "end_game"})
        view = ImpressionFlowerGame.get_public_view(state, "p0")
        breakdown = {row["player_id"]: row for row in view["score_breakdown"]}
        self.assertEqual(breakdown["p0"]["guesser_points"], 2)
        self.assertEqual(breakdown["p0"]["setter_points"], 0)
        self.assertEqual(breakdown["p0"]["correct_guesses"], 2)
        self.assertEqual(breakdown["p0"]["pairs_total"], 2)
        self.assertEqual(breakdown[setter_id]["setter_points"], 1)
        self.assertEqual(breakdown[setter_id]["correct_as_setter"], 1)
        self.assertEqual(breakdown[setter_id]["drawings_total"], 1)
        self.assertEqual(breakdown[setter_id]["vote_points"], 1)
        self.assertEqual(breakdown[setter_id]["total"], state["players"][setter_id]["score"])
        self.assertEqual(len(view["final_rounds"]), 1)
        self.assertEqual(view["final_rounds"][0]["correct"], 2)
        self.assertEqual(view["final_rounds"][0]["total"], 2)

    def test_bots_confirm_round_end_and_final_review(self):
        state = self._reach_round_end()
        self.assertEqual(ImpressionFlowerGame.bot_move(state, "p1"), {"type": "continue_game"})
        ImpressionFlowerGame.apply_action(state, "p1", {"type": "continue_game"})
        self.assertIsNone(ImpressionFlowerGame.bot_move(state, "p1"))
        ImpressionFlowerGame.apply_action(state, "p2", {"type": "end_game"})
        self.assertEqual(ImpressionFlowerGame.bot_move(state, "p1"), {"type": "confirm_end"})
        ImpressionFlowerGame.apply_action(state, "p1", {"type": "confirm_end"})
        self.assertIsNone(ImpressionFlowerGame.bot_move(state, "p1"))

    def test_word_pool_refill(self):
        config = {"word_pool": ["only"], "rounds_per_guesser": 1}
        state = ImpressionFlowerGame.init_game(config, _players(4))
        words = list(state["assignments"].values()) + list(state["decoys"])
        self.assertEqual(len(state["assignments"]), 3)
        self.assertEqual(len(state["decoys"]), 2)
        self.assertTrue(all(word == "only" for word in words))


if __name__ == "__main__":
    unittest.main()
