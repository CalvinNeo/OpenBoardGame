import asyncio
import json
import re
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from jsonschema import Draft7Validator

import app
from game.agent_runtime import AgentConfig, build_messages
from game.nine_upper import (
    BLUFFER_ROLE,
    BLUFFER_RULES,
    NineUpperGame,
    _clean_agent_statement,
    _load_terms,
)
from game.registry import get_game


ROOT = Path(__file__).resolve().parents[1]


def make_players(count: int = 4, bots: bool = False) -> list[dict]:
    return [
        {
            "player_id": f"p{index + 1}",
            "name": f"Player {index + 1}",
            "seat": index,
            "is_bot": bots,
        }
        for index in range(count)
    ]


class NineUpperGameTests(unittest.TestCase):
    def setUp(self) -> None:
        self.state = NineUpperGame.init_game({"seed": "nine-upper-tests"}, make_players())

    def choose_difficulty(self, difficulty: int = 2) -> None:
        events, error = NineUpperGame.apply_action(
            self.state,
            self.state["thinker_id"],
            {"type": "select_difficulty", "difficulty": difficulty},
        )
        self.assertIsNone(error)
        self.assertTrue(events)

    def submit_statements(self) -> None:
        for player_id in self.state["turn_order"]:
            if player_id == self.state["thinker_id"]:
                continue
            text = self.state["definition"] if player_id == self.state["honest_id"] else f"Bluff from {player_id}"
            events, error = NineUpperGame.apply_action(
                self.state,
                player_id,
                {"type": "submit_statement", "statement": text},
            )
            self.assertIsNone(error)
            self.assertTrue(events)

    def test_term_pack_has_balanced_original_content(self) -> None:
        terms = _load_terms()
        self.assertEqual(len(terms), 84)
        for difficulty in (1, 2, 3):
            self.assertGreaterEqual(
                sum(1 for term in terms if term["difficulty"] == difficulty),
                18,
            )
        self.assertEqual(len({term["id"] for term in terms}), len(terms))
        self.assertEqual(len({term["term"] for term in terms}), len(terms))
        self.assertTrue(all(term["definition"] for term in terms))
        self.assertTrue(all(term["pronunciation"] for term in terms))

    def test_registration_and_schemas(self) -> None:
        definition = get_game("nine_upper")
        self.assertIsNotNone(definition)
        self.assertEqual(definition.name_zh, "瞎掰王")
        self.assertEqual((definition.min_players, definition.max_players), (3, 9))
        self.assertEqual(definition.turn_mode, "simultaneous")

        action_validator = Draft7Validator(definition.action_schema)
        valid_actions = [
            {"type": "select_difficulty", "difficulty": 3},
            {"type": "submit_statement", "statement": "一本正经的解释"},
            {"type": "submit_statement", "statement": ""},
            {"type": "submit_statement"},
            {"type": "skip_term"},
            {"type": "choose_honest", "player_id": "p2"},
            {"type": "next_round"},
            {"type": "play_again"},
        ]
        for action in valid_actions:
            with self.subTest(action=action["type"]):
                self.assertEqual(list(action_validator.iter_errors(action)), [])
        self.assertTrue(
            list(action_validator.iter_errors({"type": "select_difficulty", "difficulty": 4}))
        )

        config_validator = Draft7Validator(definition.config_schema)
        self.assertEqual(
            list(config_validator.iter_errors({"rounds_per_thinker": 2, "seed": "demo"})),
            [],
        )
        self.assertTrue(list(config_validator.iter_errors({"rounds_per_thinker": 3})))

    def test_private_role_and_definition_are_isolated(self) -> None:
        thinker_id = self.state["thinker_id"]
        honest_id = self.state["honest_id"]
        bluffer_id = next(
            player_id
            for player_id in self.state["turn_order"]
            if player_id not in (thinker_id, honest_id)
        )
        self.choose_difficulty(1)

        thinker_view = NineUpperGame.get_public_view(self.state, thinker_id)
        honest_view = NineUpperGame.get_public_view(self.state, honest_id)
        bluffer_view = NineUpperGame.get_public_view(self.state, bluffer_id)

        self.assertEqual(thinker_view["your_role"], "thinker")
        self.assertEqual(honest_view["your_role"], "honest")
        self.assertEqual(bluffer_view["your_role"], "bluffer")
        self.assertIsNone(thinker_view["your_definition"])
        self.assertEqual(honest_view["your_definition"], self.state["definition"])
        self.assertIsNone(bluffer_view["your_definition"])
        self.assertNotIn("honest_id", thinker_view)
        self.assertEqual(thinker_view["category_options"], [self.state["category"]])

    def test_statements_stay_hidden_until_everyone_submits(self) -> None:
        self.choose_difficulty(2)
        answerers = [
            player_id for player_id in self.state["turn_order"] if player_id != self.state["thinker_id"]
        ]
        NineUpperGame.apply_action(
            self.state,
            answerers[0],
            {"type": "submit_statement", "statement": "first secret statement"},
        )
        thinker_view = NineUpperGame.get_public_view(self.state, self.state["thinker_id"])
        other_view = NineUpperGame.get_public_view(self.state, answerers[1])
        self.assertEqual(thinker_view["statements"], [])
        self.assertEqual(other_view["statements"], [])

        for player_id in answerers[1:]:
            NineUpperGame.apply_action(
                self.state,
                player_id,
                {"type": "submit_statement", "statement": f"statement {player_id}"},
            )
        self.assertEqual(self.state["phase"], "guessing")
        thinker_view = NineUpperGame.get_public_view(self.state, self.state["thinker_id"])
        self.assertEqual(len(thinker_view["statements"]), len(answerers))
        self.assertTrue(all("player_id" in item and "text" in item for item in thinker_view["statements"]))
        for player_id in self.state["turn_order"]:
            self.assertNotIn("skip_term", NineUpperGame.get_legal_actions(self.state, player_id))
        _, error = NineUpperGame.apply_action(
            self.state,
            self.state["thinker_id"],
            {"type": "skip_term"},
        )
        self.assertEqual(error, "invalid action")

    def test_blank_statements_are_accepted_for_in_person_play(self) -> None:
        self.choose_difficulty(2)
        answerers = [
            player_id for player_id in self.state["turn_order"] if player_id != self.state["thinker_id"]
        ]
        # Overlong text is still rejected before anything is recorded.
        _, error = NineUpperGame.apply_action(
            self.state,
            answerers[0],
            {"type": "submit_statement", "statement": "x" * 281},
        )
        self.assertEqual(error, "statement may contain at most 280 characters")

        blank_actions = [
            {"type": "submit_statement"},
            {"type": "submit_statement", "statement": ""},
            {"type": "submit_statement", "statement": "   "},
        ]
        for index, player_id in enumerate(answerers):
            action = (
                blank_actions[index]
                if index < len(blank_actions)
                else {"type": "submit_statement", "statement": f"typed {player_id}"}
            )
            events, error = NineUpperGame.apply_action(self.state, player_id, action)
            self.assertIsNone(error)
            self.assertTrue(events)

        self.assertEqual(self.state["phase"], "guessing")
        blank_ids = answerers[: len(blank_actions)]
        for player_id in blank_ids:
            self.assertEqual(self.state["statements"][player_id], "")

        thinker_view = NineUpperGame.get_public_view(self.state, self.state["thinker_id"])
        texts = {item["player_id"]: item["text"] for item in thinker_view["statements"]}
        self.assertEqual(len(texts), len(answerers))
        for player_id in blank_ids:
            self.assertEqual(texts[player_id], "")
        self.assertEqual(thinker_view["statement_progress"]["done"], len(answerers))

        _, error = NineUpperGame.apply_action(
            self.state,
            self.state["thinker_id"],
            {"type": "choose_honest", "player_id": self.state["honest_id"]},
        )
        self.assertIsNone(error)
        summary_texts = {
            item["player_id"]: item["text"] for item in self.state["last_round_summary"]["statements"]
        }
        for player_id in blank_ids:
            self.assertEqual(summary_texts[player_id], "")

    def test_frontend_allows_blank_statement_submit(self) -> None:
        game_script = (ROOT / "static" / "games" / "nine_upper.js").read_text(encoding="utf-8")
        self.assertNotIn("if (!statement) return;", game_script)
        self.assertNotIn("length === 0 || length > 280", game_script)
        self.assertIn("statement_submitted", game_script)
        self.assertIn("Said aloud", game_script)

    def test_any_player_can_skip_known_term_before_statements_are_revealed(self) -> None:
        self.choose_difficulty(2)
        original_term_id = self.state["term_id"]
        original_thinker_id = self.state["thinker_id"]
        original_honest_id = self.state["honest_id"]
        answerer_id = next(
            player_id
            for player_id in self.state["turn_order"]
            if player_id != original_thinker_id
        )
        _, error = NineUpperGame.apply_action(
            self.state,
            answerer_id,
            {"type": "submit_statement", "statement": "This statement should be cleared"},
        )
        self.assertIsNone(error)
        for player_id in self.state["turn_order"]:
            self.assertIn("skip_term", NineUpperGame.get_legal_actions(self.state, player_id))

        events, error = NineUpperGame.apply_action(
            self.state,
            answerer_id,
            {"type": "skip_term"},
        )

        self.assertIsNone(error)
        self.assertEqual(events[0]["type"], "nine_upper:term_skipped")
        self.assertEqual(self.state["phase"], "statements")
        self.assertEqual(self.state["difficulty"], 2)
        self.assertEqual(self.state["thinker_id"], original_thinker_id)
        self.assertEqual(self.state["honest_id"], original_honest_id)
        self.assertNotEqual(self.state["term_id"], original_term_id)
        self.assertIn(original_term_id, self.state["skipped_term_ids"])
        self.assertEqual(self.state["statements"], {})
        view = NineUpperGame.get_public_view(self.state, answerer_id)
        self.assertEqual(view["skipped_term_count"], 1)
        self.assertIsNone(view["your_statement"])

    def test_skipped_term_stays_retired_after_play_again_and_deck_refill(self) -> None:
        self.choose_difficulty(3)
        skipped_term_id = self.state["term_id"]
        _, error = NineUpperGame.apply_action(
            self.state,
            self.state["thinker_id"],
            {"type": "skip_term"},
        )
        self.assertIsNone(error)

        self.state["phase"] = "game_over"
        self.state["game_over"] = True
        _, error = NineUpperGame.apply_action(
            self.state,
            self.state["turn_order"][0],
            {"type": "play_again"},
        )
        self.assertIsNone(error)
        self.assertIn(skipped_term_id, self.state["skipped_term_ids"])
        self.assertTrue(
            all(
                skipped_term_id not in deck
                for deck in self.state["term_decks"].values()
            )
        )

        self.state["term_decks"]["3"] = [skipped_term_id]
        _, error = NineUpperGame.apply_action(
            self.state,
            self.state["thinker_id"],
            {"type": "select_difficulty", "difficulty": 3},
        )
        self.assertIsNone(error)
        self.assertNotEqual(self.state["term_id"], skipped_term_id)

    def test_correct_choice_scores_thinker_and_honest(self) -> None:
        self.choose_difficulty(3)
        self.submit_statements()
        thinker_id = self.state["thinker_id"]
        honest_id = self.state["honest_id"]
        events, error = NineUpperGame.apply_action(
            self.state,
            thinker_id,
            {"type": "choose_honest", "player_id": honest_id},
        )
        self.assertIsNone(error)
        self.assertTrue(events)
        summary = self.state["last_round_summary"]
        self.assertTrue(summary["correct"])
        self.assertEqual(summary["round_points"][thinker_id], 3)
        self.assertEqual(summary["round_points"][honest_id], 3)
        self.assertEqual(self.state["phase"], "round_result")
        self.assertEqual(summary["definition"], self.state["definition"])

    def test_wrong_choice_rewards_only_selected_bluffer(self) -> None:
        self.choose_difficulty(2)
        self.submit_statements()
        bluffer_id = next(
            player_id
            for player_id in self.state["turn_order"]
            if player_id not in (self.state["thinker_id"], self.state["honest_id"])
        )
        NineUpperGame.apply_action(
            self.state,
            self.state["thinker_id"],
            {"type": "choose_honest", "player_id": bluffer_id},
        )
        summary = self.state["last_round_summary"]
        self.assertFalse(summary["correct"])
        self.assertEqual(summary["round_points"][bluffer_id], 2)
        self.assertEqual(
            sum(summary["round_points"].values()),
            2,
        )

    def test_everyone_must_confirm_before_next_round(self) -> None:
        self.choose_difficulty(1)
        self.submit_statements()
        NineUpperGame.apply_action(
            self.state,
            self.state["thinker_id"],
            {"type": "choose_honest", "player_id": self.state["honest_id"]},
        )
        first_thinker = self.state["thinker_id"]
        for player_id in self.state["turn_order"][:-1]:
            _, error = NineUpperGame.apply_action(self.state, player_id, {"type": "next_round"})
            self.assertIsNone(error)
            self.assertEqual(self.state["phase"], "round_result")
        _, error = NineUpperGame.apply_action(
            self.state,
            self.state["turn_order"][-1],
            {"type": "next_round"},
        )
        self.assertIsNone(error)
        self.assertEqual(self.state["phase"], "difficulty_selection")
        self.assertEqual(self.state["round"], 2)
        old_index = self.state["turn_order"].index(first_thinker)
        self.assertEqual(
            self.state["thinker_id"],
            self.state["turn_order"][(old_index + 1) % len(self.state["turn_order"])],
        )

    def test_last_round_game_over_and_play_again(self) -> None:
        self.state["round"] = self.state["total_rounds"]
        self.choose_difficulty(1)
        self.submit_statements()
        NineUpperGame.apply_action(
            self.state,
            self.state["thinker_id"],
            {"type": "choose_honest", "player_id": self.state["honest_id"]},
        )
        self.assertEqual(self.state["phase"], "game_over")
        self.assertTrue(self.state["winner_ids"])
        previous_index = self.state["game_index"]
        _, error = NineUpperGame.apply_action(
            self.state,
            self.state["turn_order"][0],
            {"type": "play_again"},
        )
        self.assertIsNone(error)
        self.assertEqual(self.state["game_index"], previous_index + 1)
        self.assertEqual(self.state["phase"], "difficulty_selection")
        self.assertTrue(all(player["score"] == 0 for player in self.state["players"].values()))

    def test_all_bot_flow_reaches_second_round(self) -> None:
        state = NineUpperGame.init_game({"seed": "bot-flow"}, make_players(bots=True))
        guard = 0
        while state["round"] == 1 and guard < 30:
            guard += 1
            moved = False
            for player_id in state["turn_order"]:
                action = NineUpperGame.bot_move(state, player_id)
                if not action:
                    continue
                action.pop("delay_ms", None)
                _, error = NineUpperGame.apply_action(state, player_id, action)
                self.assertIsNone(error)
                moved = True
            self.assertTrue(moved)
        self.assertEqual(state["round"], 2)

    def test_long_nine_player_game_uses_unique_terms(self) -> None:
        state = NineUpperGame.init_game(
            {"seed": "long-game", "rounds_per_thinker": 2},
            make_players(9),
        )
        thinkers = []
        for round_number in range(1, state["total_rounds"] + 1):
            thinkers.append(state["thinker_id"])
            _, error = NineUpperGame.apply_action(
                state,
                state["thinker_id"],
                {"type": "select_difficulty", "difficulty": 3},
            )
            self.assertIsNone(error)
            self.assertEqual(state["category_options"], [])
            for player_id in state["turn_order"]:
                if player_id == state["thinker_id"]:
                    continue
                _, error = NineUpperGame.apply_action(
                    state,
                    player_id,
                    {"type": "submit_statement", "statement": f"story {round_number} {player_id}"},
                )
                self.assertIsNone(error)
            _, error = NineUpperGame.apply_action(
                state,
                state["thinker_id"],
                {"type": "choose_honest", "player_id": state["honest_id"]},
            )
            self.assertIsNone(error)
            if round_number < state["total_rounds"]:
                for player_id in state["turn_order"]:
                    _, error = NineUpperGame.apply_action(state, player_id, {"type": "next_round"})
                    self.assertIsNone(error)

        self.assertTrue(state["game_over"])
        self.assertEqual(len(state["used_term_ids"]), 18)
        self.assertEqual(len(set(state["used_term_ids"])), 18)
        self.assertTrue(all(thinkers.count(player_id) == 2 for player_id in state["turn_order"]))

    def test_bot_event_action_redacts_private_payload(self) -> None:
        action = {"type": "submit_statement", "statement": "secret"}
        self.assertEqual(
            app._public_bot_action("nine_upper", action),
            {"type": "submit_statement"},
        )

    def test_frontend_assets_are_declared_for_lazy_loading(self) -> None:
        index = (ROOT / "static" / "index.html").read_text(encoding="utf-8")
        loader = (ROOT / "static" / "game_assets.js").read_text(encoding="utf-8")
        assets, _ = json.JSONDecoder().raw_decode(loader.split("const GAME_ASSETS = ", 1)[1])
        script_match = re.search(r'<script src="(/static/game_assets\.js\?v=[^"]+)"', index)
        app_match = re.search(r'<script src="(/static/app\.js\?v=[^"]+)"', index)
        self.assertIn("/static/games/nine_upper.js", [url.split("?", 1)[0] for url in assets["nine_upper"]["scripts"]])
        self.assertEqual(assets["nine_upper"]["panel"], "nineUpperPanel")
        self.assertNotIn('/static/games/nine_upper.js?', index)
        self.assertIsNotNone(script_match)
        self.assertIsNotNone(app_match)
        self.assertLess(index.index(script_match.group(0)), index.index(app_match.group(0)))
        self.assertIn('id="nineUpperPanel"', index)

        app_script = (ROOT / "static" / "app.js").read_text(encoding="utf-8")
        shared_script = (ROOT / "static" / "games" / "shared.js").read_text(encoding="utf-8")
        game_script = (ROOT / "static" / "games" / "nine_upper.js").read_text(encoding="utf-8")
        self.assertIn('gameType === "nine_upper"', app_script)
        self.assertIn("renderNineUpperGameState(data)", app_script)
        self.assertIn("clearNineUpperState", shared_script)
        self.assertIn("function renderNineUpperGameState", game_script)
        self.assertIn("function showNineUpperHeaderActions", game_script)


class NineUpperAgentTests(unittest.TestCase):
    """The room's Agent writes bluffs for bot seats and must not see secrets."""

    def setUp(self) -> None:
        self.players = [
            {"player_id": "p1", "name": "Player 1", "seat": 0, "is_bot": False},
            {"player_id": "p2", "name": "Player 2", "seat": 1, "is_bot": False},
            {"player_id": "p3", "name": "Bot 3", "seat": 2, "is_bot": True},
            {"player_id": "p4", "name": "Bot 4", "seat": 3, "is_bot": True},
            {"player_id": "p5", "name": "Bot 5", "seat": 4, "is_bot": True},
        ]
        self.state = NineUpperGame.init_game({"seed": "nine-upper-agent"}, self.players)
        # Fix the roles so p1 thinks, p3 (a bot) is honest and p4/p5 must bluff.
        self.state["thinker_id"] = "p1"
        self.state["honest_id"] = "p3"
        self.hooks = NineUpperGame.SERVER_HOOKS

    def enter_statements(self, difficulty: int = 2) -> None:
        events, error = NineUpperGame.apply_action(
            self.state,
            self.state["thinker_id"],
            {"type": "select_difficulty", "difficulty": difficulty},
        )
        self.assertIsNone(error)
        self.assertTrue(events)
        self.assertEqual(self.state["phase"], "statements")

    def submit(self, player_id: str, statement: str) -> None:
        events, error = NineUpperGame.apply_action(
            self.state, player_id, {"type": "submit_statement", "statement": statement}
        )
        self.assertIsNone(error)
        self.assertTrue(events)

    def request(self):
        return self.hooks.agent_request(self.state, self.players)

    def apply(self, request, statement: str):
        return self.hooks.agent_apply(
            self.state, request, {"domain": "测试", "angle": "测试", "statement": statement}
        )

    def test_agent_role_is_declared_and_removable(self) -> None:
        self.assertEqual([role.name for role in self.hooks.agent_roles], ["bluffer"])
        self.assertIs(self.hooks.agent_roles[0], BLUFFER_ROLE)
        self.assertEqual(BLUFFER_ROLE.output, "structured")
        self.assertFalse(BLUFFER_ROLE.required)
        self.assertTrue(BLUFFER_ROLE.removable)
        self.assertTrue(callable(BLUFFER_ROLE.fallback))
        self.assertTrue(BLUFFER_RULES)
        self.assertTrue(self.hooks.agent_keeps_result_on_state_change)

    def test_schema_demands_a_plan_then_one_statement(self) -> None:
        validator = Draft7Validator(BLUFFER_ROLE.schema)
        good = {
            "domain": "地理",
            "angle": "从成因切入",
            "statement": "旧时船工在浅滩立下的木桩，用来标记枯水期可以通行的航道。",
        }
        self.assertEqual(list(validator.iter_errors(good)), [])
        self.assertTrue(list(validator.iter_errors({"domain": "地理", "angle": "x"})))
        self.assertTrue(list(validator.iter_errors({**good, "extra": 1})))
        self.assertTrue(list(validator.iter_errors({**good, "statement": "短"})))

    def test_rules_cover_style_length_and_difficulty(self) -> None:
        for snippet in ("22 到 42 个字", "真实释义", "1 分", "2 分", "3 分",
                        "your_earlier_statements", "不要写真实释义"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, BLUFFER_RULES)

    def test_statement_cleanup_trims_model_wrappers(self) -> None:
        self.assertEqual(_clean_agent_statement("释义：这是一条说法"), "这是一条说法。")
        self.assertEqual(_clean_agent_statement("  “带引号的说法”  "), "带引号的说法。")
        self.assertEqual(_clean_agent_statement(None), "")

    def test_request_only_targets_pending_bot_bluffers(self) -> None:
        self.assertIsNone(self.request())  # not in the statements phase yet
        self.enter_statements()
        request = self.request()
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "bluffer")
        seat = request.context["seat_id"]
        self.assertIn(seat, {"p4", "p5"})
        self.assertNotEqual(seat, self.state["honest_id"])
        self.assertNotEqual(seat, self.state["thinker_id"])
        self.assertIn(self.state["term"], request.prompt)

    def test_no_request_without_bot_bluffers(self) -> None:
        self.enter_statements()
        humans_only = [dict(player, is_bot=False) for player in self.players]
        self.assertIsNone(self.hooks.agent_request(self.state, humans_only))
        # A room whose only bot is the honest seat has nothing for the agent.
        honest_only = [dict(player, is_bot=player["player_id"] == "p3") for player in self.players]
        self.assertIsNone(self.hooks.agent_request(self.state, honest_only))

    def test_prompt_never_leaks_hidden_information(self) -> None:
        self.enter_statements(3)  # difficulty 3 hides the category
        request = self.request()
        self.assertEqual(request.context["category_options"], [])
        self.assertNotIn("category", request.context)
        self.assertNotIn("definition", request.context)
        self.assertNotIn("honest_id", request.context)
        self.assertNotIn(self.state["definition"], json.dumps(request.context, ensure_ascii=False))

        messages = build_messages(BLUFFER_ROLE, self.hooks.agent_rules, request)
        blob = json.dumps(messages, ensure_ascii=False)
        self.assertNotIn(self.state["definition"], blob)
        self.assertIn(self.state["term"], blob)
        self.assertEqual(messages[0]["role"], "system")
        self.assertEqual(messages[1]["role"], "user")

    def test_visible_category_hints_reach_the_agent(self) -> None:
        self.enter_statements(1)
        request = self.request()
        self.assertEqual(request.context["category_options"], [self.state["category"]])

    def test_three_category_options_reach_the_agent(self) -> None:
        self.enter_statements(2)
        request = self.request()
        self.assertEqual(len(request.context["category_options"]), 3)
        self.assertIn(self.state["category"], request.context["category_options"])

    def test_key_tracks_game_round_term_and_seat(self) -> None:
        self.enter_statements()
        first = self.request()
        first_key, first_seat = first.key, first.context["seat_id"]
        self.apply(first, "旧时船工在浅滩立下的木桩，用来标记枯水期可以通行的航道。")
        second = self.request()
        self.assertNotEqual(second.context["seat_id"], first_seat)
        self.assertNotEqual(second.key, first_key)
        self.apply(second, "冬季湖面下由温水上升凝成的一层悬浮冰晶，会随水流缓慢漂移。")
        self.assertIsNone(self.request())  # every bot bluffer has submitted

        # A new round must not replay last round's bluff.
        self.state["round"] = int(self.state["round"]) + 1
        self.state["statements"] = {}
        self.assertNotEqual(self.request().key, first_key)

    def test_skipping_the_term_invalidates_a_pending_request(self) -> None:
        self.enter_statements()
        request = self.request()
        old_key = request.key
        events, error = NineUpperGame.apply_action(self.state, "p2", {"type": "skip_term"})
        self.assertIsNone(error)
        self.assertTrue(events)
        self.assertEqual(self.state["statements"], {})
        self.assertEqual(self.state["agent_seats"], [])
        self.assertNotEqual(self.request().key, old_key)
        # The stale result is dropped instead of landing on the new term.
        self.assertEqual(self.apply(request, "一条过期的说法，不应该写进新的词条里。"), [])
        self.assertEqual(self.state["statements"], {})

    def test_apply_records_the_bluff_and_advances_the_phase(self) -> None:
        self.enter_statements()
        self.submit("p2", "人类玩家的说法")
        self.submit("p3", self.state["definition"])
        first = self.request()
        seat = first.context["seat_id"]
        text = "旧时船工在浅滩立下的木桩，用来标记枯水期可以通行的航道。"
        events = self.apply(first, text)
        self.assertEqual(
            events,
            [{"type": "nine_upper:statement_submitted", "payload": {"player_id": seat}}],
        )
        self.assertEqual(self.state["statements"][seat], text)
        self.assertIn(seat, self.state["agent_seats"])
        self.assertEqual(self.state["phase"], "statements")

        second = self.request()
        self.assertEqual(second.context["your_earlier_statements"], [text])
        self.apply(second, "冬季湖面下由温水上升凝成的一层悬浮冰晶，会随水流缓慢漂移。")
        self.assertEqual(self.state["phase"], "guessing")

    def test_unusable_output_falls_back_to_the_rule_based_bluff(self) -> None:
        long_statement = "这" * 80
        cases = {
            "empty": "",
            "refusal": "我不知道这个词是什么意思。",
            "truth": None,  # filled in per state: the real definition
            "too_long": long_statement,
            "duplicate": "和别的玩家一字不差的说法。",
        }
        for name, statement in cases.items():
            with self.subTest(case=name):
                self.setUp()
                self.enter_statements()
                if name == "truth":
                    statement = self.state["definition"]
                if name == "duplicate":
                    self.submit("p2", statement)
                request = self.request()
                seat = request.context["seat_id"]
                self.apply(request, statement)
                recorded = self.state["statements"][seat]
                self.assertTrue(recorded)
                self.assertNotEqual(recorded, self.state["definition"])
                self.assertNotIn(seat, self.state["agent_seats"])
                self.assertEqual(self.state["agent_bluffs"], {})

    def test_fallback_returns_a_rule_based_bluff(self) -> None:
        self.enter_statements()
        request = self.request()
        fallback = BLUFFER_ROLE.fallback(self.state, request)
        self.assertTrue(fallback["statement"])
        self.assertNotEqual(fallback["statement"], self.state["definition"])
        honest_request = type(request)(
            role="bluffer", key="k", context={"seat_id": self.state["honest_id"]}
        )
        self.assertEqual(BLUFFER_ROLE.fallback(self.state, honest_request)["statement"], "")

    def test_round_summary_marks_agent_statements(self) -> None:
        self.enter_statements()
        self.submit("p2", "人类玩家的说法")
        self.submit("p3", self.state["definition"])
        first = self.request()
        self.apply(first, "旧时船工在浅滩立下的木桩，用来标记枯水期可以通行的航道。")
        second = self.request()
        self.apply(second, "冬季湖面下由温水上升凝成的一层悬浮冰晶，会随水流缓慢漂移。")
        self.assertEqual(self.state["phase"], "guessing")

        events, error = NineUpperGame.apply_action(
            self.state, "p1", {"type": "choose_honest", "player_id": second.context["seat_id"]}
        )
        self.assertIsNone(error)
        self.assertTrue(events)
        summary = self.state["last_round_summary"]
        self.assertFalse(summary["correct"])
        by_player = {item["player_id"]: item for item in summary["statements"]}
        self.assertTrue(by_player[first.context["seat_id"]]["agent"])
        self.assertTrue(by_player[second.context["seat_id"]]["agent"])
        self.assertFalse(by_player["p2"]["agent"])
        self.assertFalse(by_player["p3"]["agent"])

        view = NineUpperGame.get_public_view(self.state, "p1")
        revealed = {item["player_id"]: item for item in view["last_round_summary"]["statements"]}
        self.assertTrue(revealed[second.context["seat_id"]]["agent"])

    def test_start_guard_requires_a_configured_agent(self) -> None:
        guard = self.hooks.start_guard
        self.assertIsNotNone(guard(SimpleNamespace(agent_enabled=True, agent_config=None), "p1", {}, None))
        self.assertIsNone(guard(SimpleNamespace(agent_enabled=True, agent_config=object()), "p1", {}, None))
        self.assertIsNone(guard(SimpleNamespace(agent_enabled=False, agent_config=None), "p1", {}, None))

    def test_frontend_reveals_agent_statements_after_the_round(self) -> None:
        game_script = (ROOT / "static" / "games" / "nine_upper.js").read_text(encoding="utf-8")
        self.assertIn('if (statement.agent) badges.push("🤖 Agent");', game_script)


class _FakeChatServer:
    """Minimal OpenAI-compatible endpoint that records what the harness sends."""

    def __init__(self, reply_content: str) -> None:
        self.requests = []
        self.reply_content = reply_content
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
                payload = {"choices": [{"message": {"role": "assistant", "content": outer.reply_content}}]}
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


class NineUpperAgentRoomTests(unittest.IsolatedAsyncioTestCase):
    """End to end: the room driver calls a real chat-completions endpoint."""

    async def asyncSetUp(self) -> None:
        self.bluff = "旧时船工在浅滩立下的木桩，用来标记枯水期可以通行的航道。"
        self.server = _FakeChatServer(json.dumps(
            {"domain": "地理", "angle": "从成因切入", "statement": self.bluff},
            ensure_ascii=False,
        ))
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

    async def test_agent_bluffs_through_a_real_chat_completions_call(self) -> None:
        seats = [
            app.Player(player_id="p1", name="Alice", seat=0, socket_id="sid-0",
                       connected=True, seat_claimed=True, reconnect_token="tok-0"),
            app.Player(player_id="p2", name="Bot Honest", seat=1, socket_id=None, is_bot=True),
            app.Player(player_id="p3", name="Bot Bluffer", seat=2, socket_id=None, is_bot=True),
        ]
        state = NineUpperGame.init_game(
            {"seed": "nine-upper-e2e"},
            [{"player_id": seat.player_id, "name": seat.name, "seat": seat.seat,
              "is_bot": seat.is_bot} for seat in seats],
        )
        state["thinker_id"] = "p1"
        state["honest_id"] = "p2"
        events, error = NineUpperGame.apply_action(
            state, "p1", {"type": "select_difficulty", "difficulty": 2}
        )
        self.assertIsNone(error)
        self.assertTrue(events)

        room = app.Room(
            room_id="nine-agent-e2e",
            game_type="nine_upper",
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
        await room.agent_task

        self.assertIsNone(room.agent_blocked)
        self.assertEqual(len(self.server.requests), 1)
        request = self.server.requests[0]
        self.assertEqual(request["path"], "/v1/chat/completions")
        self.assertEqual(request["authorization"], "Bearer sk-test-local")
        self.assertEqual(request["body"]["model"], "fake-model")

        messages = request["body"]["messages"]
        blob = json.dumps(messages, ensure_ascii=False)
        self.assertIn(state["term"], blob)
        self.assertIn("22 到 42 个字", blob)
        self.assertIn("不要写真实释义", blob)
        self.assertNotIn(state["definition"], blob)

        self.assertEqual(state["statements"].get("p3"), self.bluff)
        self.assertEqual(state["agent_seats"], ["p3"])
        self.assertEqual(state["phase"], "statements")
        self.assertIn("bluff:1:1:" + str(state["term_id"]) + ":p3",
                      room.agent_sessions["bluffer"].decisions)
        self.assertNotIn("sk-test-local", json.dumps(room.agent_sessions["bluffer"].to_payload()))


if __name__ == "__main__":
    unittest.main()
