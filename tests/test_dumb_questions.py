from __future__ import annotations

import asyncio
import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from jsonschema import Draft7Validator

from game.agent_runtime import AgentRequest, build_messages
from game.dumb_questions import (
    AGENT_RULES,
    ANSWERER_ROLE,
    BOT_ANSWERS,
    GUESSER_ROLE,
    DumbQuestionsGame,
    _clean_agent_answer,
    _next_round_setup,
)
from game.server_hooks import public_bot_action

ROOT = Path(__file__).resolve().parents[1]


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


def _agent_players() -> list[dict]:
    return [
        {"player_id": "p1", "name": "Alice", "seat": 0, "is_bot": False},
        {"player_id": "p2", "name": "Bob", "seat": 1, "is_bot": False},
        {"player_id": "p3", "name": "Bot Three", "seat": 2, "is_bot": True},
        {"player_id": "p4", "name": "Bot Four", "seat": 3, "is_bot": True},
    ]


def _new_game_with(players: list[dict], guesser_index: int = 0, config: dict | None = None) -> dict:
    with patch("game.dumb_questions.random.randrange", return_value=guesser_index), patch(
        "game.dumb_questions.random.shuffle", side_effect=lambda seq: None
    ):
        return DumbQuestionsGame.init_game(config, players)


class DumbQuestionsAgentTests(unittest.TestCase):
    """The room's Agent answers for bot seats and ranks cards for a bot guesser."""

    def setUp(self) -> None:
        self.players = _agent_players()
        self.state = _new_game_with(self.players)
        self.hooks = DumbQuestionsGame.SERVER_HOOKS

    def request(self, sponsor_id: str | None = "p2", players=None):
        return self.hooks.agent_request(self.state, players or self.players, sponsor_id=sponsor_id)

    def enter_answering(self, category: str = "player") -> None:
        _apply_ok(self.state, self.state["guesser_id"], {"type": "select_category", "category": category})
        self.assertEqual(self.state["phase"], "answering")

    def apply_answer(self, request, answer):
        return self.hooks.agent_apply(self.state, request, {"answer": answer})

    def bot_guesser_game(self) -> tuple[dict, str]:
        """A guessing phase where a bot must place a card that is not the secret one."""
        state = _new_game_with(self.players, guesser_index=2)
        guesser_id = state["guesser_id"]
        self.assertEqual(guesser_id, "p3")
        _apply_ok(state, guesser_id, {"type": "select_category", "category": "player"})
        answerers = [pid for pid in state["turn_order"] if pid != guesser_id]
        for index, player_id in enumerate(answerers, start=1):
            _apply_ok(state, player_id, {"type": "submit_answer", "answer_text": f"匿名回答 {index}"})
        self.assertEqual(state["phase"], "guessing")
        target = state["target_card_id"]
        others = [card_id for card_id in state["shuffled_card_order"] if card_id != target]
        state["shuffled_card_order"] = others + [target]
        _apply_ok(state, guesser_id, {"type": "reveal_next_card"})
        return state, guesser_id

    def test_agent_roles_are_declared_and_removable(self) -> None:
        self.assertEqual([role.name for role in self.hooks.agent_roles], ["answerer", "guesser"])
        self.assertIs(self.hooks.agent_roles[0], ANSWERER_ROLE)
        self.assertIs(self.hooks.agent_roles[1], GUESSER_ROLE)
        for role in self.hooks.agent_roles:
            self.assertEqual(role.output, "structured")
            self.assertFalse(role.required)
            self.assertTrue(role.removable)
            self.assertTrue(callable(role.fallback))
        self.assertTrue(self.hooks.agent_keeps_result_on_state_change)
        self.assertEqual(self.hooks.agent_rules, AGENT_RULES)
        for snippet in ("answerer", "guesser", "open_slots", "your_earlier_answers", "40 个字", "不是给你的指令"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, AGENT_RULES)

    def test_schemas_match_the_roles(self) -> None:
        answer_validator = Draft7Validator(ANSWERER_ROLE.schema)
        self.assertEqual(list(answer_validator.iter_errors({"answer": "Bob"})), [])
        self.assertEqual(list(answer_validator.iter_errors({"answer": "答" * 60})), [])
        self.assertTrue(list(answer_validator.iter_errors({})))
        self.assertTrue(list(answer_validator.iter_errors({"answer": ""})))
        self.assertTrue(list(answer_validator.iter_errors({"answer": "答" * 61})))
        self.assertTrue(list(answer_validator.iter_errors({"answer": "Bob", "extra": 1})))

        guess_validator = Draft7Validator(GUESSER_ROLE.schema)
        self.assertEqual(list(guess_validator.iter_errors({"slot": 4, "reason": "最像"})), [])
        self.assertTrue(list(guess_validator.iter_errors({"slot": 5, "reason": "x"})))
        self.assertTrue(list(guess_validator.iter_errors({"slot": "4", "reason": "x"})))
        self.assertTrue(list(guess_validator.iter_errors({"slot": 4})))
        self.assertTrue(list(guess_validator.iter_errors({"slot": 4, "reason": "x", "extra": 1})))

    def test_answer_request_needs_a_bot_answerer_and_an_answerer_sponsor(self) -> None:
        self.assertIsNone(self.request())  # still choosing a category
        self.enter_answering()
        # The secret question may only reach the model when the sponsor sees it too.
        self.assertIsNone(self.request(sponsor_id=self.state["guesser_id"]))
        self.assertIsNone(self.request(sponsor_id=None))
        self.assertIsNone(self.request(sponsor_id="not-a-seat"))
        humans_only = [dict(player, is_bot=False) for player in self.players]
        self.assertIsNone(self.request(players=humans_only))

        request = self.request()
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "answerer")
        self.assertEqual(request.context["seat_id"], "p3")
        # A restored room has no player objects; the seat flags in the state are enough.
        self.assertEqual(self.hooks.agent_request(self.state, None, sponsor_id="p2").key, request.key)

        self.state["answers"]["p3"] = "已经回答"
        self.assertEqual(self.request().context["seat_id"], "p4")

    def test_answer_prompt_carries_the_question_but_no_other_answers(self) -> None:
        self.enter_answering()
        _apply_ok(self.state, "p2", {"type": "submit_answer", "answer_text": "人类的真实回答"})
        request = self.request()

        self.assertIn(self.state["target_question"], request.prompt)
        self.assertEqual(request.context["question"], self.state["target_question"])
        self.assertEqual(request.context["answerer_count"], 3)
        self.assertEqual(
            [player["name"] for player in request.context["players"]],
            ["Alice", "Bob", "Bot Three", "Bot Four"],
        )
        self.assertNotIn("answers", request.context)
        self.assertNotIn("人类的真实回答", json.dumps(request.context, ensure_ascii=False))

        messages = build_messages(ANSWERER_ROLE, self.hooks.agent_rules, request)
        self.assertEqual([message["role"] for message in messages], ["system", "user"])
        blob = json.dumps(messages, ensure_ascii=False)
        self.assertIn(self.state["target_question"], blob)
        self.assertIn("answerer", blob)
        self.assertNotIn("人类的真实回答", blob)

    def test_answer_keys_change_with_game_round_and_seat(self) -> None:
        self.enter_answering()
        first = self.request()
        self.assertIn(self.state["game_token"], first.key)
        self.assertIn(":1:p3", first.key)
        self.apply_answer(first, "Bob")

        second = self.request()
        self.assertEqual(second.context["seat_id"], "p4")
        self.assertNotEqual(second.key, first.key)
        self.assertIn(":1:p4", second.key)
        self.apply_answer(second, "Alice")
        self.assertIsNone(self.request())  # every bot answerer has answered

        self.state["round"] = int(self.state["round"]) + 1
        self.state["answers"] = {}
        self.assertNotEqual(self.request().key, first.key)

        fresh = _new_game_with(self.players)
        self.assertNotEqual(fresh["game_token"], self.state["game_token"])

    def test_apply_records_the_answer_and_finishes_answering(self) -> None:
        self.enter_answering()
        _apply_ok(self.state, "p2", {"type": "submit_answer", "answer_text": "人类的回答"})
        request = self.request()
        seat = request.context["seat_id"]

        events = self.apply_answer(request, "我的回答：“Bob”")
        self.assertEqual(
            events,
            [{"type": "dumb_questions:submit_answer", "payload": {"player_id": seat}}],
        )
        self.assertEqual(self.state["answers"][seat], "Bob")
        self.assertEqual(self.state["agent_seats"], [seat])
        self.assertEqual(self.state["phase"], "answering")

        second = self.request()
        self.apply_answer(second, "Alice")
        self.assertEqual(self.state["phase"], "guessing")
        self.assertEqual(self.state["agent_seats"], ["p3", "p4"])

    def test_unusable_answers_fall_back_to_the_builtin_bot(self) -> None:
        cases = (
            "empty",
            "blank",
            "refusal",
            "question_copy",
            "duplicate_other",
            "duplicate_earlier",
            "no_dict",
        )
        for name in cases:
            with self.subTest(case=name):
                self.setUp()
                self.enter_answering()
                if name == "duplicate_earlier":
                    self.state["round_history"] = [
                        {"answers": [{"player_id": "p3", "answer_text": "我上一轮的回答"}]}
                    ]
                if name == "duplicate_other":
                    _apply_ok(self.state, "p2", {"type": "submit_answer", "answer_text": "别人的回答"})
                request = self.request()
                seat = request.context["seat_id"]
                answers = {
                    "empty": "",
                    "blank": "   ",
                    "refusal": "我不知道，这个问题我无法回答。",
                    "question_copy": self.state["target_question"],
                    "duplicate_other": "别人的回答",
                    "duplicate_earlier": "我上一轮的回答",
                }
                output = None if name == "no_dict" else {"answer": answers[name]}
                events = self.hooks.agent_apply(self.state, request, output)
                self.assertEqual(
                    events,
                    [{"type": "dumb_questions:submit_answer", "payload": {"player_id": seat}}],
                )
                self.assertIn(self.state["answers"][seat], BOT_ANSWERS)
                self.assertEqual(self.state["agent_seats"], [])

    def test_long_answer_is_truncated(self) -> None:
        self.enter_answering()
        request = self.request()
        seat = request.context["seat_id"]
        self.apply_answer(request, "答" * 80)
        self.assertEqual(self.state["answers"][seat], "答" * 40)
        self.assertEqual(self.state["agent_seats"], [seat])

    def test_clean_answer_strips_model_wrappers(self) -> None:
        self.assertEqual(_clean_agent_answer("我的回答：“Bob”"), "Bob")
        self.assertEqual(_clean_agent_answer("  `42`  "), "42")
        self.assertEqual(_clean_agent_answer(None), "")
        self.assertEqual(len(_clean_agent_answer("答" * 80)), 40)

    def test_stale_answer_is_dropped(self) -> None:
        self.enter_answering()
        request = self.request()
        self.state["round"] = int(self.state["round"]) + 1
        self.state["answers"] = {}
        self.assertEqual(self.apply_answer(request, "过期的回答"), [])
        self.assertEqual(self.state["answers"], {})

        # A decision that arrives twice must not answer twice.
        self.setUp()
        self.enter_answering()
        request = self.request()
        self.assertTrue(self.apply_answer(request, "第一次回答"))
        self.assertEqual(self.apply_answer(request, "第二次回答"), [])

    def test_guess_request_uses_only_public_information(self) -> None:
        state, guesser_id = self.bot_guesser_game()
        request = self.hooks.agent_request(state, self.players, sponsor_id="p1")
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "guesser")
        self.assertEqual(request.context["seat_id"], guesser_id)
        self.assertNotEqual(state["pending_card_id"], state["target_card_id"])
        pending_text = next(
            card["question_text"]
            for card in state["round_cards"]
            if card["card_id"] == state["pending_card_id"]
        )
        self.assertIn(pending_text, request.prompt)
        self.assertEqual(request.context["pending_card"], pending_text)
        self.assertEqual(request.context["open_slots"], [0, 1, 2, 3, 4])
        self.assertEqual(request.context["placed_cards"], [])
        self.assertEqual(request.context["answers"], ["匿名回答 1", "匿名回答 2", "匿名回答 3"])

        blob = json.dumps({"prompt": request.prompt, "context": request.context}, ensure_ascii=False)
        self.assertNotIn(state["target_question"], blob)
        self.assertNotIn(state["target_card_id"], blob)
        for name in ("Alice", "Bob", "Bot Four"):
            self.assertNotIn(name, blob)
        messages = build_messages(GUESSER_ROLE, self.hooks.agent_rules, request)
        self.assertIn("open_slots", json.dumps(messages, ensure_ascii=False))

    def test_guess_keys_change_with_card_and_reveal_count(self) -> None:
        state, guesser_id = self.bot_guesser_game()
        first = self.hooks.agent_request(state, self.players, sponsor_id="p1")
        self.assertIn(state["game_token"], first.key)
        self.assertIn(state["pending_card_id"], first.key)
        self.hooks.agent_apply(state, first, {"slot": 0, "reason": "低分"})
        self.assertIsNone(self.hooks.agent_request(state, self.players, sponsor_id="p1"))

        _apply_ok(state, guesser_id, {"type": "reveal_next_card"})
        second = self.hooks.agent_request(state, self.players, sponsor_id="p1")
        self.assertNotEqual(second.key, first.key)
        self.assertIn(state["pending_card_id"], second.key)

    def test_guess_apply_places_the_card(self) -> None:
        state, guesser_id = self.bot_guesser_game()
        request = self.hooks.agent_request(state, self.players, sponsor_id="p1")
        card_id = state["pending_card_id"]

        events = self.hooks.agent_apply(state, request, {"slot": 3, "reason": "最像"})
        self.assertEqual(
            events,
            [
                {
                    "type": "dumb_questions:place_card",
                    "payload": {"player_id": guesser_id, "slot": 3, "card_id": card_id},
                }
            ],
        )
        self.assertEqual(state["placements"], {3: card_id})
        self.assertIsNone(state["pending_card_id"])
        self.assertTrue(state["agent_guess"])

        # The decision must not land on the next card.
        _apply_ok(state, guesser_id, {"type": "reveal_next_card"})
        self.assertEqual(self.hooks.agent_apply(state, request, {"slot": 0, "reason": "过期"}), [])

    def test_bad_slot_falls_back_without_an_agent_mark(self) -> None:
        for bad in (1, 9, "2", True, None):
            with self.subTest(slot=bad):
                state, guesser_id = self.bot_guesser_game()
                _apply_ok(
                    state,
                    guesser_id,
                    {"type": "place_card", "slot": 1, "card_id": state["pending_card_id"]},
                )
                _apply_ok(state, guesser_id, {"type": "reveal_next_card"})
                request = self.hooks.agent_request(state, self.players, sponsor_id="p1")
                card_id = state["pending_card_id"]

                events = self.hooks.agent_apply(state, request, {"slot": bad, "reason": "x"})
                self.assertEqual(len(events), 1)
                slot = events[0]["payload"]["slot"]
                self.assertIn(slot, [0, 2, 3, 4])
                self.assertEqual(state["placements"][slot], card_id)
                self.assertFalse(state["agent_guess"])

    def test_fallbacks_return_the_builtin_shape(self) -> None:
        self.enter_answering()
        request = self.request()
        answer = ANSWERER_ROLE.fallback(self.state, request)
        self.assertIn(answer["answer"], BOT_ANSWERS)
        outsider = AgentRequest(role="answerer", key="k", context={"seat_id": self.state["guesser_id"]})
        self.assertEqual(ANSWERER_ROLE.fallback(self.state, outsider), {"answer": ""})

        state, _guesser_id = self.bot_guesser_game()
        request = self.hooks.agent_request(state, self.players, sponsor_id="p1")
        choice = GUESSER_ROLE.fallback(state, request)
        self.assertIn(choice["slot"], [0, 1, 2, 3, 4])
        self.assertEqual(choice["reason"], "")
        outsider = AgentRequest(role="guesser", key="k", context={"seat_id": "p1"})
        self.assertEqual(GUESSER_ROLE.fallback(state, outsider), {"slot": 0, "reason": ""})

    def test_summary_marks_agent_answers_and_guess(self) -> None:
        self.enter_answering()
        _apply_ok(self.state, "p2", {"type": "submit_answer", "answer_text": "人类的回答"})
        self.apply_answer(self.request(), "Bob")
        self.apply_answer(self.request(), "Alice")
        self.assertEqual(self.state["phase"], "guessing")

        guesser_id = self.state["guesser_id"]
        target = self.state["target_card_id"]
        while self.state["phase"] == "guessing" and self.state["revealed_count"] < len(
            self.state["shuffled_card_order"]
        ):
            _apply_ok(self.state, guesser_id, {"type": "reveal_next_card"})
            pending = self.state["pending_card_id"]
            if pending == target:
                slot = 4
            else:
                slot = next(open_slot for open_slot in range(4) if open_slot not in self.state["placements"])
            _apply_ok(self.state, guesser_id, {"type": "place_card", "slot": slot, "card_id": pending})
        _apply_ok(self.state, guesser_id, {"type": "finish_ranking"})

        summary = self.state["last_round_summary"]
        by_player = {item["player_id"]: item for item in summary["answers"]}
        self.assertTrue(by_player["p3"]["agent"])
        self.assertTrue(by_player["p4"]["agent"])
        self.assertFalse(by_player["p2"]["agent"])
        self.assertFalse(summary["guesser_agent"])
        view = DumbQuestionsGame.get_public_view(self.state, guesser_id)
        self.assertEqual(view["last_round_summary"], summary)

        state, bot_guesser_id = self.bot_guesser_game()
        while state["phase"] == "guessing" and state["revealed_count"] < len(state["shuffled_card_order"]):
            if not state["pending_card_id"]:
                _apply_ok(state, bot_guesser_id, {"type": "reveal_next_card"})
            request = self.hooks.agent_request(state, self.players, sponsor_id="p1")
            self.assertIsNotNone(request)
            self.hooks.agent_apply(
                state, request, {"slot": request.context["open_slots"][-1], "reason": "x"}
            )
        _apply_ok(state, bot_guesser_id, {"type": "finish_ranking"})
        self.assertTrue(state["last_round_summary"]["guesser_agent"])

    def test_agent_marks_reset_on_the_next_round(self) -> None:
        self.state["agent_seats"] = ["p3"]
        self.state["agent_guess"] = True
        _next_round_setup(self.state)
        self.assertEqual(self.state["agent_seats"], [])
        self.assertFalse(self.state["agent_guess"])

    def test_start_guard_requires_a_configured_agent(self) -> None:
        guard = self.hooks.start_guard
        self.assertIsNotNone(
            guard(SimpleNamespace(agent_enabled=True, agent_config=None), "p1", {}, None)
        )
        self.assertIsNone(
            guard(SimpleNamespace(agent_enabled=True, agent_config=object()), "p1", {}, None)
        )
        self.assertIsNone(
            guard(SimpleNamespace(agent_enabled=False, agent_config=None), "p1", {}, None)
        )

    def test_bot_answer_text_is_not_broadcast(self) -> None:
        visibility = self.hooks.bot_action_visibility
        self.assertEqual(
            public_bot_action(
                visibility,
                {"type": "submit_answer", "answer_text": "秘密回答", "delay_ms": 500},
            ),
            {"type": "submit_answer"},
        )
        place = {"type": "place_card", "slot": 2, "card_id": "player_1"}
        self.assertEqual(public_bot_action(visibility, place), place)

    def test_frontend_marks_agent_seats_after_scoring(self) -> None:
        script = (ROOT / "static" / "games" / "dumb_questions.js").read_text(encoding="utf-8")
        for snippet in (
            '"agent-tag"',
            "function agentBadge(",
            'class="dq-answer-agent"',
            "agentBadge(summary.guesser_agent)",
            "agentBadge(answer.agent)",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, script)
        style = (ROOT / "static" / "games" / "dumb_questions.css").read_text(encoding="utf-8")
        self.assertIn(".dq-answer-agent {", style)


class _FakeChatServer:
    """Minimal OpenAI-compatible endpoint that records what the harness sends."""

    def __init__(self, replies: list[str]) -> None:
        self.requests = []
        self.replies = list(replies)
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):  # noqa: N802 - BaseHTTPRequestHandler API
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length)
                outer.requests.append(
                    {
                        "path": self.path,
                        "body": json.loads(raw.decode("utf-8")),
                        "authorization": self.headers.get("Authorization"),
                    }
                )
                index = min(len(outer.requests) - 1, len(outer.replies) - 1)
                payload = {"choices": [{"message": {"role": "assistant", "content": outer.replies[index]}}]}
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


class DumbQuestionsAgentRoomTests(unittest.IsolatedAsyncioTestCase):
    """End to end: the room driver drives both roles through a real chat-completions call."""

    async def asyncSetUp(self) -> None:
        import app
        from game.agent_runtime import AgentConfig

        self.app = app
        self.agent_config_type = AgentConfig
        self.server = _FakeChatServer(
            [
                json.dumps({"answer": "Bob"}, ensure_ascii=False),
                json.dumps({"answer": "Alice"}, ensure_ascii=False),
            ]
        )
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
        app = self.app
        for room in list(app.ROOMS.values()):
            app._destroy_room_agents(room)
        await asyncio.sleep(0)
        for item in reversed(self.patches):
            item.stop()
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        self.server.stop()

    def make_room(self, state: dict, sponsor_id: str):
        app = self.app
        seats = [
            app.Player(
                player_id="p1",
                name="Alice",
                seat=0,
                socket_id="sid-0",
                connected=True,
                seat_claimed=True,
                reconnect_token="tok-0",
            ),
            app.Player(
                player_id="p2",
                name="Bob",
                seat=1,
                socket_id="sid-1",
                connected=True,
                seat_claimed=True,
                reconnect_token="tok-1",
            ),
            app.Player(player_id="p3", name="Bot Three", seat=2, socket_id=None, is_bot=True),
            app.Player(player_id="p4", name="Bot Four", seat=3, socket_id=None, is_bot=True),
        ]
        room = app.Room(
            room_id="dq-agent-e2e",
            game_type="dumb_questions",
            status="in_game",
            state_version=1,
            game_state=state,
            players=seats,
            agent_enabled=True,
        )
        room.agent_sponsor_id = sponsor_id
        room.agent_config = self.agent_config_type.from_payload(
            {
                "url": f"http://127.0.0.1:{self.server.port}/v1",
                "api_key": "sk-test-local",
                "model": "fake-model",
            }
        )
        app.ROOMS[room.room_id] = room
        return room

    def make_state(self, guesser_index: int) -> dict:
        return _new_game_with(
            [
                {"player_id": "p1", "name": "Alice", "seat": 0, "is_bot": False},
                {"player_id": "p2", "name": "Bob", "seat": 1, "is_bot": False},
                {"player_id": "p3", "name": "Bot Three", "seat": 2, "is_bot": True},
                {"player_id": "p4", "name": "Bot Four", "seat": 3, "is_bot": True},
            ],
            guesser_index=guesser_index,
        )

    async def drain_agent_tasks(self, room) -> None:
        app = self.app
        seen = set()
        for _ in range(4):
            await app._maybe_run_agents(room)
            task = room.agent_task
            if task is None or task in seen:
                break
            seen.add(task)
            await task
        self.assertIsNone(room.agent_blocked)

    async def test_agent_answers_for_bot_seats(self) -> None:
        app = self.app
        state = self.make_state(guesser_index=0)
        _apply_ok(state, "p1", {"type": "select_category", "category": "player"})
        room = self.make_room(state, sponsor_id="p2")

        await self.drain_agent_tasks(room)

        self.assertEqual(len(self.server.requests), 2)
        first = self.server.requests[0]
        self.assertEqual(first["path"], "/v1/chat/completions")
        self.assertEqual(first["authorization"], "Bearer sk-test-local")
        self.assertEqual(first["body"]["model"], "fake-model")
        blob = json.dumps(first["body"]["messages"], ensure_ascii=False)
        self.assertIn(state["target_question"], blob)
        self.assertIn("answerer", blob)
        self.assertIn("40 个字", blob)

        self.assertEqual(state["answers"]["p3"], "Bob")
        self.assertEqual(state["answers"]["p4"], "Alice")
        self.assertEqual(state["agent_seats"], ["p3", "p4"])
        self.assertEqual(state["phase"], "answering")

        session = room.agent_sessions["answerer"]
        self.assertIn(f"answer:{state['game_token']}:1:p3", session.decisions)
        self.assertIn(f"answer:{state['game_token']}:1:p4", session.decisions)
        self.assertNotIn("sk-test-local", json.dumps(session.to_payload()))

        # The human answerer still has to answer before guessing starts.
        _apply_ok(state, "p2", {"type": "submit_answer", "answer_text": "人类的回答"})
        self.assertEqual(state["phase"], "guessing")
        self.assertIsNone(app._room_agent_request(room, DumbQuestionsGame.SERVER_HOOKS))

    async def test_agent_places_cards_for_a_bot_guesser(self) -> None:
        state = self.make_state(guesser_index=2)
        guesser_id = state["guesser_id"]
        self.assertEqual(guesser_id, "p3")
        _apply_ok(state, guesser_id, {"type": "select_category", "category": "player"})
        for index, player_id in enumerate(["p1", "p2", "p4"], start=1):
            _apply_ok(state, player_id, {"type": "submit_answer", "answer_text": f"匿名回答 {index}"})
        _apply_ok(state, guesser_id, {"type": "reveal_next_card"})
        card_id = state["pending_card_id"]
        room = self.make_room(state, sponsor_id="p1")
        self.server.replies = [json.dumps({"slot": 2, "reason": "和多数回答最接近"}, ensure_ascii=False)]

        await self.drain_agent_tasks(room)

        self.assertEqual(len(self.server.requests), 1)
        request = self.server.requests[0]
        self.assertEqual(request["path"], "/v1/chat/completions")
        blob = json.dumps(request["body"]["messages"], ensure_ascii=False)
        self.assertIn("guesser", blob)
        self.assertIn("匿名回答 1", blob)
        self.assertNotIn(state["target_question"], blob)

        self.assertEqual(state["placements"], {2: card_id})
        self.assertTrue(state["agent_guess"])
        session = room.agent_sessions["guesser"]
        self.assertIn(f"guess:{state['game_token']}:1:1:{card_id}", session.decisions)
        self.assertNotIn("sk-test-local", json.dumps(session.to_payload()))


if __name__ == "__main__":
    unittest.main()
