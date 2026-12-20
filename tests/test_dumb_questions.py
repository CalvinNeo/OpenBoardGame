from __future__ import annotations

import unittest
from unittest.mock import patch

from game.dumb_questions import DumbQuestionsGame


def _players(count: int) -> list[dict]:
    return [
        {"player_id": f"p{index}", "name": f"Player {index}", "seat": index}
        for index in range(count)
    ]


def _new_game(count: int = 3, config: dict | None = None) -> dict:
    with patch("game.dumb_questions.random.randrange", return_value=0), patch(
        "game.dumb_questions.random.shuffle", side_effect=lambda seq: None
    ):
        return DumbQuestionsGame.init_game(config, _players(count))


def _apply_ok(state: dict, player_id: str, action: dict) -> None:
    _, error = DumbQuestionsGame.apply_action(state, player_id, action)
    if error:
        raise AssertionError(f"{player_id} {action}: {error}")


def _play_round_to_reveal(state: dict, target_slot: int = 4) -> None:
    """Drive one round from category selection to the scored reveal pause.

    The card order is shuffled, so the target slot is kept free for the target
    card and every other card takes one of the remaining slots.
    """
    guesser_id = state["guesser_id"]
    answerers = [pid for pid in state["turn_order"] if pid != guesser_id]
    _apply_ok(state, guesser_id, {"type": "select_category", "category": "player"})
    for index, player_id in enumerate(answerers, start=1):
        _apply_ok(state, player_id, {"type": "submit_answer", "answer_text": f"answer {index}"})
    target_card_id = state["target_card_id"]
    while state["phase"] == "guessing" and state["revealed_count"] < len(state["shuffled_card_order"]):
        _apply_ok(state, guesser_id, {"type": "reveal_next_card"})
        pending_card_id = state["pending_card_id"]
        if pending_card_id == target_card_id:
            slot = target_slot
        else:
            slot = next(
                open_slot
                for open_slot in range(5)
                if open_slot != target_slot and open_slot not in state["placements"]
            )
        _apply_ok(state, guesser_id, {"type": "place_card", "slot": slot, "card_id": pending_card_id})
    _apply_ok(state, guesser_id, {"type": "finish_ranking"})


class DumbQuestionsGameTests(unittest.TestCase):
    def test_move_card_swaps_with_adjacent_slot(self):
        from game.dumb_questions import _move_card

        placements = {1: "a", 2: "b", 4: "c"}
        moved = _move_card(placements, 2, "up")

        self.assertTrue(moved)
        self.assertEqual(placements, {1: "b", 2: "a", 4: "c"})

    def test_round_flow_scores_guesser_by_target_slot(self):
        state = _new_game(3)

        guesser_id = state["guesser_id"]
        answerers = [pid for pid in state["turn_order"] if pid != guesser_id]

        events, error = DumbQuestionsGame.apply_action(state, guesser_id, {"type": "select_category", "category": "player"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "answering")
        self.assertTrue(events)

        for index, player_id in enumerate(answerers, start=1):
            events, error = DumbQuestionsGame.apply_action(
                state,
                player_id,
                {"type": "submit_answer", "answer_text": f"answer {index}"},
            )
            self.assertIsNone(error)
            self.assertTrue(events)

        self.assertEqual(state["phase"], "guessing")

        target_card_id = state["target_card_id"]
        while state["phase"] == "guessing" and state["revealed_count"] < len(state["shuffled_card_order"]):
            DumbQuestionsGame.apply_action(state, guesser_id, {"type": "reveal_next_card"})
            pending_card_id = state["pending_card_id"]
            self.assertIsNotNone(pending_card_id)
            if pending_card_id == target_card_id:
                slot = 4
            else:
                slot = next(open_slot for open_slot in range(4) if open_slot not in state["placements"])
            DumbQuestionsGame.apply_action(
                state,
                guesser_id,
                {"type": "place_card", "slot": slot, "card_id": pending_card_id},
            )
        events, error = DumbQuestionsGame.apply_action(state, guesser_id, {"type": "finish_ranking"})
        self.assertIsNone(error)
        self.assertTrue(events)
        self.assertEqual(state["phase"], "reveal")
        self.assertEqual(state["players"][guesser_id]["score"], 4)
        self.assertEqual(state["last_round_summary"]["points"], 4)
        self.assertEqual(state["last_round_summary"]["guessed_slot"], 4)

    def test_public_view_hides_prompt_from_guesser_until_reveal(self):
        state = _new_game(3)
        guesser_id = state["guesser_id"]
        answerer_id = next(pid for pid in state["turn_order"] if pid != guesser_id)

        DumbQuestionsGame.apply_action(state, guesser_id, {"type": "select_category", "category": "player"})
        guesser_view = DumbQuestionsGame.get_public_view(state, guesser_id)
        answerer_view = DumbQuestionsGame.get_public_view(state, answerer_id)

        self.assertIsNone(guesser_view["prompt_question"])
        self.assertTrue(answerer_view["prompt_question"])

    def test_visible_answers_mark_the_viewer_answer(self):
        state = _new_game(3)
        guesser_id = state["guesser_id"]
        answerers = [pid for pid in state["turn_order"] if pid != guesser_id]
        DumbQuestionsGame.apply_action(state, guesser_id, {"type": "select_category", "category": "player"})
        for index, player_id in enumerate(answerers, start=1):
            DumbQuestionsGame.apply_action(state, player_id, {"type": "submit_answer", "answer_text": f"a{index}"})

        view = DumbQuestionsGame.get_public_view(state, answerers[0])

        self.assertEqual([entry["is_mine"] for entry in view["answers"]], [True, False])
        self.assertTrue(all(set(entry) == {"answer_text", "is_mine"} for entry in view["answers"]))

    def test_round_end_waits_for_every_player(self):
        state = _new_game(3)
        guesser_id = state["guesser_id"]
        others = [pid for pid in state["turn_order"] if pid != guesser_id]
        _play_round_to_reveal(state)

        self.assertEqual(state["phase"], "reveal")
        self.assertEqual(DumbQuestionsGame.get_legal_actions(state, others[0]), ["continue_next_round"])
        events, error = DumbQuestionsGame.apply_action(state, guesser_id, {"type": "continue_next_round"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "reveal")
        self.assertEqual(events[0]["type"], "dumb_questions:round_ready")
        self.assertEqual(DumbQuestionsGame.get_legal_actions(state, guesser_id), [])
        self.assertEqual(DumbQuestionsGame.get_legal_actions(state, others[0]), ["continue_next_round"])

        DumbQuestionsGame.apply_action(state, others[0], {"type": "continue_next_round"})
        self.assertEqual(state["phase"], "reveal")
        view = DumbQuestionsGame.get_public_view(state, guesser_id)
        self.assertEqual(view["ready_player_ids"], [guesser_id, others[0]])
        self.assertEqual([player["ready"] for player in view["players"] if player["player_id"] == others[1]], [False])

        events, error = DumbQuestionsGame.apply_action(state, others[1], {"type": "continue_next_round"})
        self.assertIsNone(error)
        self.assertEqual(events[0]["type"], "dumb_questions:next_round")
        self.assertEqual(state["phase"], "category_selection")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["guesser_id"], others[0])

    def test_round_history_records_each_scored_round(self):
        state = _new_game(3)
        guesser_id = state["guesser_id"]
        _play_round_to_reveal(state, target_slot=3)

        history = state["round_history"]
        self.assertEqual(len(history), 1)
        entry = history[0]
        self.assertEqual(entry["round"], 1)
        self.assertEqual(entry["guesser_id"], guesser_id)
        self.assertEqual(entry["guesser_name"], state["player_meta"][guesser_id]["name"])
        self.assertEqual(entry["points"], 3)
        self.assertEqual(entry["guessed_slot"], 3)
        self.assertEqual(len(entry["slots"]), 5)
        self.assertTrue(any(slot["is_target"] for slot in entry["slots"]))

        view = DumbQuestionsGame.get_public_view(state, guesser_id)
        self.assertEqual(view["round_history"], history)

    def test_final_review_requires_every_player_confirmation(self):
        state = _new_game(3, {"rounds_per_guesser": 1})

        state["round"] = state["total_rounds"]
        state["phase"] = "guessing"
        state["pending_card_id"] = None
        state["revealed_count"] = 5
        target_card_id = "player_1"
        state["target_card_id"] = target_card_id
        state["round_cards"] = [{"card_id": f"player_{index}", "question_text": f"Q{index}"} for index in range(1, 6)]
        state["placements"] = {0: "player_2", 1: "player_3", 2: "player_4", 3: "player_5", 4: target_card_id}

        guesser_id = state["guesser_id"]
        DumbQuestionsGame.apply_action(state, guesser_id, {"type": "finish_ranking"})
        # The room must stay in play until everyone has confirmed: the shared
        # bot scheduler stops as soon as game_over is true, and the shared room
        # gate only lets confirm_end / play_again through once it is.
        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])
        self.assertIn(guesser_id, state["winner_ids"])

        self.assertEqual(DumbQuestionsGame.get_legal_actions(state, guesser_id), ["confirm_end"])
        events, error = DumbQuestionsGame.apply_action(state, guesser_id, {"type": "play_again"})
        self.assertEqual(error, "game not over")
        self.assertEqual(events, [])

        events, error = DumbQuestionsGame.apply_action(state, guesser_id, {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertEqual(events[0]["type"], "dumb_questions:confirm_end")
        self.assertFalse(state["game_over"])
        self.assertEqual(DumbQuestionsGame.get_legal_actions(state, guesser_id), [])
        view = DumbQuestionsGame.get_public_view(state, guesser_id)
        self.assertEqual(view["confirmed_player_ids"], [guesser_id])
        self.assertFalse(view["game_over"])

        for player_id in state["turn_order"]:
            if player_id != guesser_id:
                DumbQuestionsGame.apply_action(state, player_id, {"type": "confirm_end"})

        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        for player_id in state["turn_order"]:
            self.assertEqual(DumbQuestionsGame.get_legal_actions(state, player_id), ["play_again"])
        view = DumbQuestionsGame.get_public_view(state, guesser_id)
        self.assertEqual(len(view["confirmed_player_ids"]), 3)
        self.assertTrue(view["game_over"])

        _, error = DumbQuestionsGame.apply_action(state, guesser_id, {"type": "confirm_end"})
        self.assertEqual(error, "final review is not active")

        events, error = DumbQuestionsGame.apply_action(state, guesser_id, {"type": "play_again"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(state["phase"], "category_selection")

    def test_action_schema_accepts_the_confirmation_actions(self):
        from jsonschema import Draft7Validator

        from game.definitions import DUMB_QUESTIONS_ACTION_SCHEMA

        validator = Draft7Validator(DUMB_QUESTIONS_ACTION_SCHEMA)
        for action_type in ("continue_next_round", "confirm_end", "play_again"):
            self.assertTrue(validator.is_valid({"type": action_type}))
        self.assertFalse(validator.is_valid({"type": "confirm_result"}))
        self.assertFalse(validator.is_valid({"type": "confirm_end", "unexpected": True}))

    def test_bot_does_not_submit_answer_twice(self):
        state = _new_game(4)

        guesser_id = state["guesser_id"]
        bot_answerer_id = next(pid for pid in state["turn_order"] if pid != guesser_id)
        DumbQuestionsGame.apply_action(state, guesser_id, {"type": "select_category", "category": "player"})
        state["answers"][bot_answerer_id] = "already answered"

        action = DumbQuestionsGame.bot_move(state, bot_answerer_id)
        self.assertIsNone(action)

    def test_bots_confirm_round_and_final_result(self):
        state = _new_game(3, {"rounds_per_guesser": 1})
        guesser_id = state["guesser_id"]
        bot_id = next(pid for pid in state["turn_order"] if pid != guesser_id)

        _play_round_to_reveal(state)
        move = DumbQuestionsGame.bot_move(state, bot_id)
        self.assertEqual(move["type"], "continue_next_round")
        DumbQuestionsGame.apply_action(state, bot_id, move)
        self.assertIsNone(DumbQuestionsGame.bot_move(state, bot_id))

        state["phase"] = "final_review"
        state["game_over"] = False
        state["game_over_confirmed_ids"] = []
        move = DumbQuestionsGame.bot_move(state, bot_id)
        self.assertEqual(move["type"], "confirm_end")
        DumbQuestionsGame.apply_action(state, bot_id, move)
        self.assertIsNone(DumbQuestionsGame.bot_move(state, bot_id))
        self.assertFalse(state["game_over"])

        state["phase"] = "game_over"
        state["game_over"] = True
        self.assertIsNone(DumbQuestionsGame.bot_move(state, bot_id))

    def test_finish_ranking_requires_all_cards_placed(self):
        state = _new_game(3)

        guesser_id = state["guesser_id"]
        DumbQuestionsGame.apply_action(state, guesser_id, {"type": "select_category", "category": "player"})
        for pid in [pid for pid in state["turn_order"] if pid != guesser_id]:
            DumbQuestionsGame.apply_action(state, pid, {"type": "submit_answer", "answer_text": "x"})

        events, error = DumbQuestionsGame.apply_action(state, guesser_id, {"type": "finish_ranking"})
        self.assertEqual(events, [])
        self.assertEqual(error, "reveal all cards first")


if __name__ == "__main__":
    unittest.main()
