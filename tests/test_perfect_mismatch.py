import unittest

from game.perfect_mismatch import PerfectMismatchGame


class PerfectMismatchTests(unittest.TestCase):
    def _make_players(self, count=3):
        return [
            {"player_id": f"p{idx}", "name": f"Player {idx}", "seat": idx, "is_bot": False}
            for idx in range(count)
        ]

    def _prepare_state(self, target_index=0):
        players = self._make_players(3)
        state = PerfectMismatchGame.init_game({"slider_count": 1}, players)
        state["current_card"]["words"] = ["A", "B", "C", "D", "E"]
        state["current_card"]["target_index"] = target_index
        leader_id = state["leader_id"]
        events, error = PerfectMismatchGame.apply_action(
            state, leader_id, {"type": "set_slider", "slider_index": 0, "value": 7}
        )
        self.assertIsNone(error)
        self.assertTrue(events)
        return state, players

    def _play_round(self, state, target_index=0, choices=None):
        """Run one full round: leader sets sliders, guessers guess, leader reveals."""
        leader_id = state["leader_id"]
        state["current_card"]["words"] = ["A", "B", "C", "D", "E"]
        state["current_card"]["target_index"] = target_index
        for index in range(len(state["sliders"])):
            _, error = PerfectMismatchGame.apply_action(
                state, leader_id, {"type": "set_slider", "slider_index": index, "value": 5}
            )
            self.assertIsNone(error)
        for pid in state["turn_order"]:
            if pid == leader_id:
                continue
            choice = (choices or {}).get(pid, target_index)
            _, error = PerfectMismatchGame.apply_action(
                state, pid, {"type": "submit_guess", "choice_index": choice}
            )
            self.assertIsNone(error)
        _, error = PerfectMismatchGame.apply_action(state, leader_id, {"type": "reveal"})
        self.assertIsNone(error)

    def _confirm_all(self, state, action_type):
        for pid in state["turn_order"]:
            _, error = PerfectMismatchGame.apply_action(state, pid, {"type": action_type})
            self.assertIsNone(error)

    def test_scoring_respects_order_when_first_guess_wrong(self):
        state, players = self._prepare_state(target_index=1)
        leader_id = state["leader_id"]
        guesser_1 = players[1]["player_id"]
        guesser_2 = players[2]["player_id"]

        _, error = PerfectMismatchGame.apply_action(state, guesser_1, {"type": "submit_guess", "choice_index": 0})
        self.assertIsNone(error)
        _, error = PerfectMismatchGame.apply_action(state, guesser_2, {"type": "submit_guess", "choice_index": 1})
        self.assertIsNone(error)
        _, error = PerfectMismatchGame.apply_action(state, leader_id, {"type": "reveal"})
        self.assertIsNone(error)

        self.assertEqual(state["players"][guesser_1]["score"], 0)
        self.assertEqual(state["players"][guesser_2]["score"], 2)
        self.assertEqual(state["players"][leader_id]["score"], 1)

    def test_leader_bonus_when_all_correct(self):
        state, players = self._prepare_state(target_index=2)
        leader_id = state["leader_id"]
        guesser_1 = players[1]["player_id"]
        guesser_2 = players[2]["player_id"]

        PerfectMismatchGame.apply_action(state, guesser_1, {"type": "submit_guess", "choice_index": 2})
        PerfectMismatchGame.apply_action(state, guesser_2, {"type": "submit_guess", "choice_index": 2})
        _, error = PerfectMismatchGame.apply_action(state, leader_id, {"type": "reveal"})
        self.assertIsNone(error)

        self.assertEqual(state["players"][leader_id]["score"], 3)
        self.assertEqual(state["players"][guesser_1]["score"], 3)
        self.assertEqual(state["players"][guesser_2]["score"], 2)

    def test_leader_penalty_when_none_correct(self):
        state, players = self._prepare_state(target_index=4)
        leader_id = state["leader_id"]
        guesser_1 = players[1]["player_id"]
        guesser_2 = players[2]["player_id"]

        PerfectMismatchGame.apply_action(state, guesser_1, {"type": "submit_guess", "choice_index": 0})
        PerfectMismatchGame.apply_action(state, guesser_2, {"type": "submit_guess", "choice_index": 1})
        _, error = PerfectMismatchGame.apply_action(state, leader_id, {"type": "reveal"})
        self.assertIsNone(error)

        self.assertEqual(state["players"][leader_id]["score"], -1)

    def test_play_again_resets_scores(self):
        state, players = self._prepare_state(target_index=0)
        leader_id = state["leader_id"]
        guesser_1 = players[1]["player_id"]
        guesser_2 = players[2]["player_id"]

        PerfectMismatchGame.apply_action(state, guesser_1, {"type": "submit_guess", "choice_index": 0})
        PerfectMismatchGame.apply_action(state, guesser_2, {"type": "submit_guess", "choice_index": 1})
        PerfectMismatchGame.apply_action(state, leader_id, {"type": "reveal"})
        self.assertTrue(state.get("game_over") or state.get("phase") == "reveal")

        state["game_over"] = True
        events, error = PerfectMismatchGame.apply_action(state, leader_id, {"type": "play_again"})
        self.assertIsNone(error)
        self.assertTrue(events)
        for pid in [leader_id, guesser_1, guesser_2]:
            self.assertEqual(state["players"][pid]["score"], 0)
        self.assertEqual(state["score_history"], [])
        self.assertEqual(state["ready"], [])

    def test_next_round_waits_for_every_player(self):
        players = self._make_players(3)
        state = PerfectMismatchGame.init_game({"slider_count": 2}, players)
        first_leader = state["leader_id"]
        self._play_round(state, target_index=0)

        self.assertEqual(state["phase"], "reveal")
        self.assertFalse(state["game_over"])
        self.assertEqual(state["ready"], [])
        for player in players:
            self.assertEqual(
                PerfectMismatchGame.get_legal_actions(state, player["player_id"]),
                ["next_round"],
            )

        _, error = PerfectMismatchGame.apply_action(state, first_leader, {"type": "next_round"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "reveal")
        self.assertEqual(state["round"], 1)
        self.assertEqual(PerfectMismatchGame.get_legal_actions(state, first_leader), [])
        self.assertEqual(state["ready"], [first_leader])

        _, error = PerfectMismatchGame.apply_action(state, first_leader, {"type": "next_round"})
        self.assertEqual(error, "already confirmed")

        for player in players[1:]:
            _, error = PerfectMismatchGame.apply_action(state, player["player_id"], {"type": "next_round"})
            self.assertIsNone(error)

        self.assertEqual(state["phase"], "leader_set")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["leader_id"], players[1]["player_id"])
        self.assertEqual(state["ready"], [])
        self.assertEqual(len(state["score_history"]), 1)

    def test_final_round_requires_confirm_end_before_play_again(self):
        players = self._make_players(3)
        state = PerfectMismatchGame.init_game({"slider_count": 1}, players)
        for round_index in range(3):
            self._play_round(state, target_index=0)
            if round_index < 2:
                self._confirm_all(state, "next_round")

        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])
        self.assertEqual(state["ready"], [])
        scores = {pid: state["players"][pid]["score"] for pid in state["turn_order"]}
        best = max(scores.values())
        self.assertEqual(set(state["winner"]), {pid for pid, score in scores.items() if score == best})
        for player in players:
            self.assertEqual(
                PerfectMismatchGame.get_legal_actions(state, player["player_id"]),
                ["confirm_end"],
            )

        _, error = PerfectMismatchGame.apply_action(state, players[0]["player_id"], {"type": "play_again"})
        self.assertEqual(error, "game not over")

        _, error = PerfectMismatchGame.apply_action(state, players[0]["player_id"], {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(PerfectMismatchGame.get_legal_actions(state, players[0]["player_id"]), [])
        _, error = PerfectMismatchGame.apply_action(state, players[0]["player_id"], {"type": "confirm_end"})
        self.assertEqual(error, "already confirmed")

        for player in players[1:]:
            _, error = PerfectMismatchGame.apply_action(state, player["player_id"], {"type": "confirm_end"})
            self.assertIsNone(error)

        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(
            PerfectMismatchGame.get_legal_actions(state, players[0]["player_id"]),
            ["play_again"],
        )

    def test_score_history_and_public_view_expose_breakdown(self):
        players = self._make_players(3)
        state = PerfectMismatchGame.init_game({"slider_count": 1}, players)
        self._play_round(state, target_index=1, choices={"p1": 1, "p2": 3})
        self._confirm_all(state, "next_round")
        self._play_round(state, target_index=2)
        self._confirm_all(state, "next_round")
        self._play_round(state, target_index=4)

        self.assertEqual([entry["round"] for entry in state["score_history"]], [1, 2, 3])
        view = PerfectMismatchGame.get_public_view(state, "p1")
        self.assertEqual(view["phase"], "final_review")
        self.assertEqual(view["total_rounds"], 3)
        self.assertEqual(len(view["score_history"]), 3)
        self.assertEqual(view["ready"], [])
        self.assertTrue(all(player["ready"] is False for player in view["players"]))
        self.assertEqual(view["target_index"], 4)
        self.assertEqual(view["score_history"][0]["target_word"], "B")
        self.assertEqual(
            [(g["player_id"], g["correct"], g["points"]) for g in view["score_history"][0]["guesses"]],
            [("p1", True, 3), ("p2", False, 0)],
        )

        guesser_view = PerfectMismatchGame.get_public_view(state, "p2")
        self.assertEqual(guesser_view["you"], "p2")
        self.assertEqual(guesser_view["legal_actions"], ["confirm_end"])

    def test_target_word_stays_hidden_until_reveal(self):
        state, players = self._prepare_state(target_index=3)
        guesser_view = PerfectMismatchGame.get_public_view(state, players[1]["player_id"])
        leader_view = PerfectMismatchGame.get_public_view(state, state["leader_id"])
        self.assertIsNone(guesser_view["target_index"])
        self.assertEqual(leader_view["target_index"], 3)

        _, error = PerfectMismatchGame.apply_action(state, state["leader_id"], {"type": "reveal"})
        self.assertIsNone(error)
        after = PerfectMismatchGame.get_public_view(state, players[1]["player_id"])
        self.assertEqual(after["target_index"], 3)
        self.assertEqual(after["legal_actions"], ["next_round"])

    def test_bots_confirm_round_and_final_scores(self):
        players = [
            {"player_id": f"b{idx}", "name": f"Bot {idx}", "seat": idx, "is_bot": True}
            for idx in range(3)
        ]
        state = PerfectMismatchGame.init_game({"slider_count": 2}, players)
        saw_next_round = False
        saw_confirm_end = False
        for _ in range(400):
            if state.get("game_over"):
                break
            for player in players:
                action = PerfectMismatchGame.bot_move(state, player["player_id"])
                if not action:
                    continue
                action = dict(action)
                action.pop("delay_ms", None)
                saw_next_round = saw_next_round or action["type"] == "next_round"
                saw_confirm_end = saw_confirm_end or action["type"] == "confirm_end"
                _, error = PerfectMismatchGame.apply_action(state, player["player_id"], action)
                self.assertIsNone(error)
                break
        self.assertTrue(state["game_over"])
        self.assertTrue(saw_next_round)
        self.assertTrue(saw_confirm_end)
        self.assertEqual(len(state["score_history"]), 3)
        self.assertEqual(PerfectMismatchGame.bot_move(state, players[0]["player_id"]), None)

    def test_legacy_saved_state_without_new_keys_still_works(self):
        state, players = self._prepare_state(target_index=0)
        leader_id = state["leader_id"]
        _, error = PerfectMismatchGame.apply_action(state, players[1]["player_id"], {"type": "submit_guess", "choice_index": 0})
        self.assertIsNone(error)
        _, error = PerfectMismatchGame.apply_action(state, leader_id, {"type": "reveal"})
        self.assertIsNone(error)
        state.pop("ready", None)
        state.pop("score_history", None)

        view = PerfectMismatchGame.get_public_view(state, players[2]["player_id"])
        self.assertEqual(view["ready"], [])
        self.assertEqual(view["score_history"], [])
        self.assertEqual(view["legal_actions"], ["next_round"])

        self._confirm_all(state, "next_round")
        self.assertEqual(state["phase"], "leader_set")
        self.assertEqual(state["round"], 2)

    def test_server_hooks_keep_room_closed_until_scores_are_confirmed(self):
        hooks = PerfectMismatchGame.SERVER_HOOKS
        self.assertTrue(hooks.requires_confirmed_end_to_reopen)
        self.assertTrue(hooks.notify_confirmed_end)


if __name__ == "__main__":
    unittest.main()
