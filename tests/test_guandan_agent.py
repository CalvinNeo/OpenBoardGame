"""Guandan agent bots: one agent (role, memory, history) per bot seat.

Module tests cover the request built for an agent-driven bot, the JSON reply
contract, how the reply is applied, and what carries into the next turn. The
room test drives real bot turns through app.py's agent runner.
"""

import asyncio
import copy
import dataclasses
import inspect
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from jsonschema import Draft7Validator

import app
from game import agent_runtime as runtime
from game import guandan
from game.agent_runtime import AgentConfig, AgentError, AgentSession
from game.definitions import GUANDAN_CONFIG_SCHEMA
from game.guandan import GuandanGame

ROOT = Path(__file__).resolve().parents[1]
SECRET = "sk-secret-value"
AGENT_CONFIG = {"bot_mode": "agent"}


def _players(bot_seats=(0, 1, 2, 3)):
    return [
        {"player_id": f"p{seat}", "name": f"Player {seat}", "seat": seat, "is_bot": seat in bot_seats}
        for seat in range(4)
    ]


def _take(deck, labels):
    picked = []
    for label in labels:
        for index, card in enumerate(deck):
            if guandan._card_label(card) == label:
                picked.append(deck.pop(index))
                break
        else:
            raise AssertionError(f"missing card {label}")
    return picked


def _lead_state(labels, *, bot_seats=(0, 1, 2, 3), config=None):
    """Playing state where p0 leads a trick with a known hand, Bot Mode agent."""
    state = GuandanGame.init_game(config or dict(AGENT_CONFIG), _players(bot_seats))
    state["phase"] = "playing"
    state["current_turn"] = "p0"
    state["current_trick"] = None
    state["pass_count"] = 0
    state["trick_plays"] = {}
    deck = guandan._full_deck()
    state["players"]["p0"]["hand"] = _take(deck, labels)
    return state


def _reply(request, *, option_id=None, card_ids=None, action="play", **overrides):
    options = request.context["options"]
    if action == "play" and option_id is None and card_ids is None:
        option_id = next(item["option_id"] for item in options if item["action"] == "play")
    decision = {"action": action, "reason": "test reason"}
    if action == "play":
        if option_id is not None:
            decision["option_id"] = option_id
        if card_ids is not None:
            decision["card_ids"] = card_ids
    reply = {
        "decision": decision,
        "strategy": {"name": "lead-low", "summary": "Lead cheap cards first.", "priorities": ["keep bombs"]},
        "strategy_history": [{
            "round": 1, "turn": 1, "name": "lead-low",
            "summary": "Lead cheap cards first.", "change_reason": "opening plan",
        }],
        "game_history": [{"round": 1, "note": "p0 opened the round"}],
        "play_reasons": [{"round": 1, "turn": 1, "action": "play 3", "reason": "test reason"}],
    }
    reply.update(overrides)
    return reply


class GuandanAgentHookTests(unittest.TestCase):
    def setUp(self):
        self.hooks = GuandanGame.SERVER_HOOKS

    def test_one_removable_structured_role_per_bot_seat(self):
        self.assertEqual(
            [role.name for role in self.hooks.agent_roles],
            ["bot_seat_0", "bot_seat_1", "bot_seat_2", "bot_seat_3"],
        )
        for role in self.hooks.agent_roles:
            with self.subTest(role=role.name):
                self.assertEqual(role.output, "structured")
                self.assertEqual(role.schema, guandan.AGENT_BOT_SCHEMA)
                self.assertFalse(role.required)
                self.assertTrue(role.removable)
                self.assertTrue(callable(role.fallback))
                self.assertEqual(role.max_decisions, guandan._AGENT_MAX_DECISIONS)

    def test_hooks_are_wired_without_a_sponsor_gate(self):
        self.assertIs(app._server_hooks("guandan"), self.hooks)
        self.assertTrue(self.hooks.agent_rules)
        self.assertIs(self.hooks.agent_request, guandan._agent_request)
        self.assertIs(self.hooks.agent_apply, guandan._agent_apply)
        self.assertIs(self.hooks.start_guard, guandan._agent_start_guard)
        self.assertTrue(self.hooks.agent_keeps_result_on_state_change)
        self.assertNotIn("sponsor_id", inspect.signature(self.hooks.agent_request).parameters)

    def test_schema_covers_decision_strategy_histories_and_reasons(self):
        schema = guandan.AGENT_BOT_SCHEMA
        Draft7Validator.check_schema(schema)
        self.assertEqual(
            set(schema["required"]),
            {"decision", "strategy", "strategy_history", "game_history", "play_reasons"},
        )
        validator = Draft7Validator(schema)
        request = guandan._agent_request(_lead_state(["♠️3", "♥️3", "♣️4", "♦️5"]), None)
        self.assertIsNotNone(request)
        self.assertEqual(validator.validate(_reply(request)), None)
        for missing in ("decision", "strategy", "strategy_history", "game_history", "play_reasons"):
            partial = _reply(request)
            partial.pop(missing)
            with self.subTest(missing=missing):
                with self.assertRaises(Exception):
                    validator.validate(partial)
        extra = _reply(request)
        extra["unexpected"] = True
        with self.assertRaises(Exception):
            validator.validate(extra)
        # A play must name an option or raw cards, so an empty play is rejected
        # and retried by the runtime instead of silently falling back.
        empty_play = _reply(request)
        empty_play["decision"] = {"action": "play", "reason": "no cards named"}
        with self.assertRaises(Exception):
            validator.validate(empty_play)
        self.assertEqual(validator.validate(_reply(request, action="pass")), None)

    def test_rules_teach_the_first_principles(self):
        rules = GuandanGame.SERVER_HOOKS.agent_rules
        for marker in (
            "第一性原理", "手数", "牌权", "控制牌纪律", "队友协同", "常见错误",
            "领出流程", "跟牌流程", "炸弹纪律", "接风", "on_plan", "plan_damage", "analysis",
            "读牌与推断", "报牌应对", "顶上家", "卡下家", "送对家", "炸弹三问", "炸九不炸十",
            "risk_same", "opp_bomb_prob", "no_above", "top_unseen",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, rules)

    def test_start_guard_needs_a_ready_agent_only_in_agent_mode(self):
        def room(bot_mode="agent", enabled=True, configured=True):
            return SimpleNamespace(
                game_config={"bot_mode": bot_mode},
                agent_enabled=enabled,
                agent_config=object() if configured else None,
            )

        self.assertIsNone(guandan._agent_start_guard(room(), "p0", {}, None))
        self.assertIsNone(guandan._agent_start_guard(
            room(bot_mode="auto", enabled=False, configured=False), "p0", {}, None))
        self.assertIn("Agent settings", guandan._agent_start_guard(room(configured=False), "p0", {}, None))
        self.assertIn("Bot Agent is off", guandan._agent_start_guard(room(enabled=False), "p0", {}, None))
        # The submitted start config wins over the room's stored one.
        self.assertIsNone(guandan._agent_start_guard(
            room(enabled=False), "p0", {"config": {"bot_mode": "auto"}}, None))
        self.assertIn(
            "Bot Agent is off",
            guandan._agent_start_guard(
                room(bot_mode="auto", enabled=False), "p0", {"config": {"bot_mode": "agent"}}, None
            ),
        )

    def test_config_schema_accepts_agent_bot_mode_only(self):
        validator = Draft7Validator(GUANDAN_CONFIG_SCHEMA)
        for mode in ("auto", "heuristic", "nn", "agent"):
            with self.subTest(mode=mode):
                self.assertEqual(validator.validate({"bot_mode": mode}), None)
        with self.assertRaises(Exception):
            validator.validate({"bot_mode": "wizard"})

    def test_recorded_decisions_follow_the_role_limit(self):
        role = self.hooks.agent_roles[0]
        session = AgentSession(role=role.name, max_decisions=role.max_decisions)
        for index in range(role.max_decisions + 5):
            session.record(f"{role.name}:d{index}", {"turn": index}, {"n": index})
        self.assertEqual(len(session.decisions), role.max_decisions)
        self.assertIn(f"{role.name}:d{role.max_decisions + 4}", session.decisions)

    def test_isolated_policy_runtime_still_imports_the_rules(self):
        # The benchmark runtime captures only the rules modules, so guandan.py
        # must import without game.agent_runtime and expose no agent roles.
        code = (
            "from scripts import benchmark_guandan as bench\n"
            "core = bench._install_runtime(bench.REPO_ROOT)\n"
            "assert core.GuandanGame.SERVER_HOOKS.agent_roles == ()\n"
            "assert core.GuandanGame.SERVER_HOOKS.agent_request is None\n"
        )
        result = subprocess.run(
            [sys.executable, "-c", code], cwd=ROOT, capture_output=True, text=True
        )
        self.assertEqual(result.returncode, 0, result.stderr)


class GuandanAgentDecisionTests(unittest.TestCase):
    def test_request_targets_bot_seats_only_in_agent_bot_mode(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4"], bot_seats=(0, 2, 3))
        request = guandan._agent_request(state, None)
        self.assertEqual(request.role, "bot_seat_0")
        self.assertEqual(request.key, "bot_seat_0:r1:d0")
        self.assertEqual(request.round, {"round_number": 1, "turn": 1})

        state["current_turn"] = "p1"  # a human seat never becomes an agent request
        self.assertIsNone(guandan._agent_request(state, None))

        state["current_turn"] = "p2"
        self.assertEqual(guandan._agent_request(state, None).role, "bot_seat_2")

        # Any other Bot Mode leaves every bot on the rule-based AI.
        for mode in ("auto", "heuristic", "nn"):
            with self.subTest(mode=mode):
                state["config"]["bot_mode"] = mode
                self.assertIsNone(guandan._agent_request(state, None))

    def test_request_is_skipped_outside_play_and_on_a_forced_pass(self):
        state = _lead_state(["♣️3", "♠️4", "♦️5"])
        state["phase"] = "tribute"
        self.assertIsNone(guandan._agent_request(state, None))
        state["phase"] = "round_end"
        self.assertIsNone(guandan._agent_request(state, None))

        state["phase"] = "playing"
        lead = _take(guandan._full_deck(), ["🃏B"])[0]
        combo = guandan._evaluate_combo([lead], state["level_rank"], state["config"])
        state["current_trick"] = {"player_id": "p1", "cards": [lead["id"]], "combo": combo}
        state["trick_plays"] = {"p1": [lead]}
        self.assertEqual(GuandanGame.get_legal_actions(state, "p0"), ["play", "pass"])
        self.assertIsNone(guandan._agent_request(state, None))

    def test_context_shows_the_seat_hand_and_no_hidden_cards(self):
        state = GuandanGame.init_game(dict(AGENT_CONFIG), _players())
        state["current_turn"] = "p0"
        request = guandan._agent_request(state, None)
        self.assertIsNotNone(request)
        context = request.context

        own_hand = state["players"]["p0"]["hand"]
        own_ids = {card["id"] for card in own_hand}
        own_labels = {guandan._card_label(card) for card in own_hand}
        self.assertEqual({card["id"] for card in context["hand"]}, own_ids)
        for option in context["options"]:
            self.assertTrue(set(option.get("card_ids") or []) <= own_ids)

        hidden_labels = set()
        for pid, pdata in state["players"].items():
            if pid == "p0":
                continue
            for card in pdata["hand"]:
                label = guandan._card_label(card)
                if label not in own_labels:
                    hidden_labels.add(label)
        blob = json.dumps(context, ensure_ascii=False)
        self.assertTrue(hidden_labels)
        for label in sorted(hidden_labels):
            with self.subTest(label=label):
                self.assertNotIn(label, blob)
        for key in ("bot_explain", "known_card_owners", "seen_cards", "initial_hands", "_ai_eval_cache"):
            with self.subTest(key=key):
                self.assertNotIn(f'"{key}"', blob)
        self.assertIsNone(context["previous_output"])
        self.assertEqual(context["applied_history"], [])

    def test_apply_plays_the_chosen_option_and_feeds_the_next_turn(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        option = next(item for item in request.context["options"] if item["action"] == "play")
        hand_before = len(state["players"]["p0"]["hand"])

        events = guandan._agent_apply(state, request, _reply(request, option_id=option["option_id"]))

        self.assertEqual(events, [])
        self.assertEqual(len(state["players"]["p0"]["hand"]), hand_before - option["size"])
        self.assertEqual(state["current_turn"], "p1")
        entry = state["agent_bots"]["p0"]
        self.assertEqual(entry["decisions"], 1)
        memory = entry["memory"]
        self.assertEqual(memory["strategy"]["name"], "lead-low")
        self.assertEqual(memory["strategy_history"][0]["change_reason"], "opening plan")
        self.assertEqual(memory["game_history"][0]["note"], "p0 opened the round")
        self.assertEqual(memory["play_reasons"][0]["reason"], "test reason")
        self.assertTrue(entry["applied"][0]["by_agent"])
        self.assertEqual(entry["applied"][0]["cards"], option["cards"])

        # p1 keeps its own agent record; only p0 acted.
        self.assertNotIn("p1", state["agent_bots"])

        # The next request for the same bot carries its whole previous output.
        state["current_turn"] = "p0"
        state["current_trick"] = None
        state["trick_plays"] = {}
        state["pass_count"] = 0
        next_request = guandan._agent_request(state, None)
        self.assertEqual(next_request.key, "bot_seat_0:r1:d1")
        self.assertEqual(next_request.context["turn"], 2)
        self.assertEqual(next_request.context["previous_output"], memory)
        self.assertEqual(next_request.context["applied_history"], entry["applied"])

    def test_agent_play_publishes_a_public_reason_without_the_memory(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        option = next(item for item in request.context["options"] if item["action"] == "play")
        reply = _reply(request, option_id=option["option_id"])
        reply["decision"]["reason"] = "先出最小的单张"
        reply["play_reasons"][0]["reason"] = "先出最小的单张"
        guandan._agent_apply(state, request, reply)

        explain = state["bot_explain"]["p0"]
        self.assertEqual(explain["method"], "agent")
        self.assertTrue(explain["by_agent"])
        self.assertEqual(explain["reason"], "先出最小的单张")
        self.assertEqual(explain["chosen"]["cards"], option["cards"])
        self.assertNotIn("hand", explain)
        self.assertNotIn("strategy", explain)
        self.assertEqual(state["bot_explain_history"]["p0"][-1]["action_type"], "play")

        # Everyone can read the reason through Bot Explain; the private memory
        # and the strategy never leave the server.
        view = GuandanGame.get_public_view(state, "p0")
        self.assertEqual(view["bot_explain"]["p0"]["reason"], "先出最小的单张")
        blob = json.dumps(view, ensure_ascii=False)
        self.assertNotIn("agent_bots", blob)
        self.assertNotIn("lead-low", blob)

    def test_fallback_play_explains_itself_as_a_safe_action(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        # A dealt card may share an id with a card this fixture put in p0's hand,
        # so pick an id the hand really does not hold.
        own_ids = {card["id"] for card in state["players"]["p0"]["hand"]}
        foreign_card = next(
            card["id"] for card in guandan._full_deck() if card["id"] not in own_ids
        )
        guandan._agent_apply(state, request, _reply(request, card_ids=[foreign_card]))

        explain = state["bot_explain"]["p0"]
        self.assertEqual(explain["method"], "agent")
        self.assertFalse(explain["by_agent"])
        self.assertIn("safe legal action", explain["reason"])
        self.assertTrue(explain["chosen"]["cards"])

    def test_pass_publishes_its_reason_with_a_pass_choice(self):
        state = _lead_state(["♠️7", "♥️3", "♣️4"])
        lead = _take(guandan._full_deck(), ["♣️5"])[0]
        combo = guandan._evaluate_combo([lead], state["level_rank"], state["config"])
        state["current_trick"] = {"player_id": "p1", "cards": [lead["id"]], "combo": combo}
        state["trick_plays"] = {"p1": [lead]}
        request = guandan._agent_request(state, None)
        self.assertTrue(request.context["can_pass"])
        reply = _reply(request, action="pass")
        reply["decision"]["reason"] = "让对家走"
        reply["play_reasons"][0]["reason"] = "让对家走"
        guandan._agent_apply(state, request, reply)

        explain = state["bot_explain"]["p0"]
        self.assertEqual(explain["chosen"]["cards"], ["Pass"])
        self.assertEqual(explain["reason"], "让对家走")
        self.assertEqual(state["bot_explain_history"]["p0"][-1]["action_type"], "pass")

    def test_pass_on_a_lead_uses_the_named_play_instead_of_falling_back(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4"])
        request = guandan._agent_request(state, None)
        option = next(item for item in request.context["options"] if item["action"] == "play")
        reply = _reply(request, action="pass")
        reply["decision"]["option_id"] = option["option_id"]
        guandan._agent_apply(state, request, reply)

        applied = state["agent_bots"]["p0"]["applied"][-1]
        self.assertTrue(applied["by_agent"])
        self.assertEqual(applied["action"], "play")
        self.assertIn("named play", applied["note"])

    def test_context_includes_hand_plan_and_option_costs(self):
        state = _lead_state(["♥️2", "♠️7", "♥️7", "♣️7", "♦️7", "♠️3", "♥️3"])
        request = guandan._agent_request(state, None)
        context = request.context
        plan = context["hand_plan"]
        self.assertGreaterEqual(plan["min_turns"], 1)
        self.assertEqual(plan["bombs"], ["7"])
        self.assertEqual(plan["level_cards"], 1)
        self.assertEqual(plan["wilds"], 1)
        self.assertTrue(plan["suggested_groups"])
        self.assertTrue(all(isinstance(label, str) and label for label in plan["suggested_groups"]))

        play_options = [item for item in context["options"] if item["action"] == "play"]
        self.assertTrue(play_options)
        for option in play_options:
            self.assertIn("breaks_bomb", option)
            self.assertIn("control_used", option)
            self.assertIn("finishes", option)
            self.assertTrue(option["turns_after"] is None or isinstance(option["turns_after"], int))
        single_seven = next(
            item for item in play_options
            if item["combo_type"] == "single" and any(card.endswith("7") for card in item["cards"])
        )
        self.assertTrue(single_seven["breaks_bomb"])
        bomb = next(item for item in play_options if item["combo_type"] == "bomb")
        self.assertFalse(bomb["breaks_bomb"])
        wild_single = next(
            item for item in play_options
            if item["combo_type"] == "single" and any(card.endswith("2") for card in item["cards"])
        )
        self.assertEqual(wild_single["control_used"], 1)
        self.assertIsNone(context["reference"])
        played = context["public_control_played"]
        self.assertEqual(set(played), {"level_cards", "wilds", "jokers"})
        self.assertTrue(all(isinstance(value, int) for value in played.values()))

    def test_response_context_offers_a_rule_reference(self):
        state = _lead_state(["♠️7", "♥️7", "♣️9", "♦️5", "♠️3", "♥️3"])
        lead = _take(guandan._full_deck(), ["♣️5"])[0]
        combo = guandan._evaluate_combo([lead], state["level_rank"], state["config"])
        state["current_trick"] = {"player_id": "p1", "cards": [lead["id"]], "combo": combo}
        state["trick_plays"] = {"p1": [lead]}
        context = guandan._agent_request(state, None).context
        reference = context["reference"]
        self.assertIsNotNone(reference)
        option = next(item for item in context["options"] if item["option_id"] == reference["option_id"])
        self.assertEqual(option["action"], "play")

    def test_prompt_names_the_branch_and_the_situation(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        situation = request.context["situation"]
        self.assertEqual(situation["mode"], "lead")
        self.assertIsNone(situation["trick_owner"])
        self.assertEqual(situation["pending_after_you"], 3)
        self.assertFalse(situation["can_pass"])
        self.assertEqual(situation["opponent_hand_counts"], [27, 27])
        self.assertEqual(situation["outside_control"], guandan._AGENT_CONTROL_TOTAL)
        self.assertIn("领出流程", request.prompt)
        self.assertIn("on_plan", request.prompt)
        self.assertIn("analysis", request.prompt)

        # A trick owned by the teammate (p2): only p1 acts before it can end.
        lead = _take(guandan._full_deck(), ["♥️4"])[0]
        combo = guandan._evaluate_combo([lead], state["level_rank"], state["config"])
        state["current_trick"] = {"player_id": "p2", "cards": [lead["id"]], "combo": combo}
        state["trick_plays"] = {"p2": [lead]}
        state["players"]["p1"]["hand"] = state["players"]["p1"]["hand"][:4]
        teammate_request = guandan._agent_request(state, None)
        self.assertEqual(teammate_request.context["situation"]["mode"], "follow")
        self.assertEqual(teammate_request.context["situation"]["trick_owner"], "teammate")
        self.assertEqual(teammate_request.context["situation"]["pending_after_you"], 1)
        self.assertIn("队友领先", teammate_request.prompt)

        # A trick owned by an opponent (p1), who is the next seat: nobody acts
        # after this bot before the trick can end.
        state["current_trick"] = {"player_id": "p1", "cards": [lead["id"]], "combo": combo}
        state["trick_plays"] = {"p1": [lead]}
        opponent_request = guandan._agent_request(state, None)
        situation = opponent_request.context["situation"]
        self.assertEqual(situation["trick_owner"], "opponent")
        self.assertEqual(situation["pending_after_you"], 0)
        self.assertEqual(situation["min_opponent_hand_count"], 4)
        self.assertTrue(any("必须拦截" in alert for alert in situation["alerts"]))
        self.assertIn("对手领先", opponent_request.prompt)
        self.assertIn("必须拦截", opponent_request.prompt)

    def test_options_carry_plan_flags(self):
        state = _lead_state(["♠️3", "♥️3", "♠️4", "♥️4", "♣️5", "♦️5", "♠️5"])
        context = guandan._agent_request(state, None).context
        play_options = [item for item in context["options"] if item["action"] == "play"]
        self.assertTrue(play_options)
        for option in play_options:
            self.assertIsInstance(option["on_plan"], bool)
            self.assertIsInstance(option["plan_damage"], int)
            self.assertIsInstance(option["stronger_unseen"], int)
            self.assertTrue(0.0 <= option["risk_same"] <= 1.0)
            self.assertTrue(0.0 <= option["risk_bomb"] <= 1.0)
            self.assertNotIn("turns_delta", option)
        # The plan keeps a spare 5 as a single, so a lone 5 costs no structure.
        spare_five = next(
            item for item in play_options
            if item["combo_type"] == "single" and item["cards"] == ["♣️5"]
        )
        self.assertTrue(spare_five["on_plan"])
        self.assertEqual(spare_five["plan_damage"], 0)
        # A 3 is part of a planned pair run, so splitting it breaks the plan.
        split_three = next(
            item for item in play_options
            if item["combo_type"] == "single" and item["cards"] == ["♠️3"]
        )
        self.assertFalse(split_three["on_plan"])
        self.assertGreaterEqual(split_three["plan_damage"], 1)

    def test_inference_counts_the_unseen_pool_and_ranks_it(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        own_ids = {card["id"] for card in state["players"]["p0"]["hand"]}
        deck = guandan._full_deck()
        by_label = {guandan._card_label(card): card for card in deck}
        unseen_ids = {by_label[label]["id"] for label in ("♠️9", "♥️9", "♠️K", "🃏B")}
        state["seen_cards"] = [
            card["id"] for card in deck if card["id"] not in own_ids and card["id"] not in unseen_ids
        ]
        state["players"]["p1"]["hand"] = [by_label["♠️9"], by_label["♥️9"]]
        state["players"]["p2"]["hand"] = [by_label["🃏B"]]
        state["players"]["p3"]["hand"] = [by_label["♠️K"]]

        request = guandan._agent_request(state, None)
        inference = request.context["inference"]

        self.assertEqual(inference["unseen_total"], 4)
        self.assertEqual(inference["unseen_by_rank"], {"9": 2, "K": 1, "大王": 1})
        self.assertEqual(inference["top_unseen"]["single"], "大王")
        self.assertEqual(inference["top_unseen"]["pair"], "9")
        self.assertIsNone(inference["top_unseen"]["three"])
        self.assertEqual(inference["top_unseen"]["bomb_ranks"], [])
        self.assertFalse(inference["top_unseen"]["heavenly_possible"])
        self.assertEqual(inference["opp_bomb_prob"], 0)
        self.assertFalse(inference["low_straight_possible"])
        self.assertFalse(inference["high_straight_possible"])

        five = next(
            item for item in request.context["options"]
            if item["action"] == "play" and item["combo_type"] == "single" and item["cards"] == ["♦️5"]
        )
        # Two nines, the king and the big joker are each a stronger single.
        self.assertEqual(five["stronger_unseen"], 4)
        self.assertGreater(five["risk_same"], 0.5)
        self.assertEqual(five["risk_bomb"], 0)

    def test_player_reads_cover_report_shapes_and_pass_limits(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        state["players"]["p1"]["hand"] = state["players"]["p1"]["hand"][:3]
        state["players"]["p2"]["hand"] = state["players"]["p2"]["hand"][:1]
        level_rank = state["level_rank"]
        state["pass_limits"] = {"p1": {"single": guandan._point_order_value(13, level_rank)}}
        lead = _take(guandan._full_deck(), ["♥️4"])[0]
        combo = guandan._evaluate_combo([lead], level_rank, state["config"])
        state["current_trick"] = {"player_id": "p3", "cards": [lead["id"]], "combo": combo}
        state["trick_plays"] = {"p3": [lead]}

        request = guandan._agent_request(state, None)
        reads = {read["name"]: read for read in request.context["inference"]["players"]}

        self.assertEqual(reads["Player 1"]["relation"], "opponent")
        self.assertEqual(reads["Player 1"]["hand_count"], 3)
        self.assertIn("剩 3 张", reads["Player 1"]["shape"])
        self.assertEqual(reads["Player 1"]["no_above"], {"single": "K"})
        self.assertEqual(reads["Player 1"]["beats_current"], "unlikely")
        self.assertTrue(any("pass" in note for note in reads["Player 1"]["notes"]))
        self.assertEqual(reads["Player 2"]["relation"], "teammate")
        self.assertEqual(reads["Player 2"]["hand_count"], 1)
        self.assertIn("只剩 1 张", reads["Player 2"]["shape"])

    def test_prompt_carries_the_card_reading_block(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        self.assertIn("【记牌与推断】", request.prompt)
        self.assertIn("场外还剩", request.prompt)
        self.assertIn("strategy 必须结合推断", request.prompt)

    def test_option_trim_keeps_planned_plays_and_bombs(self):
        entries = [
            {"combo_type": "single", "rank_value": index, "on_plan": index in (40, 77)}
            for index in range(120)
        ] + [
            {"combo_type": "bomb", "rank_value": index, "on_plan": False}
            for index in range(40)
        ] + [
            {"combo_type": "pair", "rank_value": index, "on_plan": False}
            for index in range(60)
        ]

        kept = guandan._agent_trim_options(entries)

        self.assertLessEqual(len(kept), guandan._AGENT_MAX_OPTIONS)
        self.assertEqual(
            [entry["rank_value"] for entry in kept if entry.get("on_plan")], [40, 77]
        )
        self.assertTrue(any(entry["combo_type"] == "bomb" for entry in kept))
        order = {id(entry): index for index, entry in enumerate(entries)}
        self.assertEqual(kept, sorted(kept, key=lambda entry: order[id(entry)]))

    def test_schema_accepts_a_private_analysis_field(self):
        schema = guandan.AGENT_BOT_SCHEMA
        self.assertIn("analysis", schema["properties"])
        self.assertNotIn("analysis", schema["required"])
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        reply = _reply(request, analysis="私有分析：plan_damage=0 的小单张最便宜")
        Draft7Validator(schema).validate(reply)

        guandan._agent_apply(state, request, reply)

        memory = state["agent_bots"]["p0"]["memory"]
        self.assertNotIn("analysis", memory)
        self.assertNotIn("私有分析", json.dumps(state["bot_explain"], ensure_ascii=False))
        view = GuandanGame.get_public_view(state, "p0")
        self.assertNotIn("私有分析", json.dumps(view, ensure_ascii=False))

    def test_play_reasons_keep_one_entry_per_turn(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        reply = _reply(request, play_reasons=[
            {"round": 1, "turn": 1, "action": "play", "reason": "first wording"},
            {"round": 1, "turn": 1, "action": "play ♠3", "reason": "second wording"},
        ])
        guandan._agent_apply(state, request, reply)
        reasons = state["agent_bots"]["p0"]["memory"]["play_reasons"]
        turn_one = [item for item in reasons if item["round"] == 1 and item["turn"] == 1]
        self.assertEqual(len(turn_one), 1)
        self.assertEqual(turn_one[0]["reason"], "second wording")

    def test_request_is_reused_within_one_turn(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4"])
        first = guandan._agent_request(state, None)
        second = guandan._agent_request(state, None)
        self.assertIs(first, second)
        guandan._agent_apply(state, first, _reply(first))
        state["current_turn"] = "p0"
        state["current_trick"] = None
        state["trick_plays"] = {}
        state["pass_count"] = 0
        third = guandan._agent_request(state, None)
        self.assertIsNot(third, first)
        self.assertEqual(third.key, "bot_seat_0:r1:d1")

    def test_apply_accepts_raw_card_ids(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        pair = next(item for item in request.context["options"] if item["combo_type"] == "pair")

        guandan._agent_apply(state, request, _reply(request, card_ids=pair["card_ids"]))

        self.assertEqual(len(state["players"]["p0"]["hand"]), 2)
        self.assertTrue(state["agent_bots"]["p0"]["applied"][0]["by_agent"])

    def test_illegal_decision_is_replaced_by_a_safe_action(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        foreign_card = state["players"]["p1"]["hand"][0]["id"]

        guandan._agent_apply(state, request, _reply(request, card_ids=[foreign_card]))

        self.assertEqual(len(state["players"]["p0"]["hand"]), 3)
        entry = state["agent_bots"]["p0"]
        self.assertEqual(entry["decisions"], 1)
        self.assertFalse(entry["applied"][0]["by_agent"])
        self.assertIn("not a legal combination", entry["applied"][0]["note"])
        self.assertNotIn("memory", entry)

        state["current_turn"] = "p0"
        state["current_trick"] = None
        state["trick_plays"] = {}
        next_request = guandan._agent_request(state, None)
        self.assertFalse(next_request.context["applied_history"][-1]["by_agent"])

    def test_illegal_pass_on_a_lead_is_replaced_too(self):
        state = _lead_state(["♠️3", "♥️3"])
        request = guandan._agent_request(state, None)
        self.assertFalse(request.context["can_pass"])

        guandan._agent_apply(state, request, _reply(request, action="pass"))

        entry = state["agent_bots"]["p0"]
        self.assertEqual(entry["applied"][0]["action"], "play")
        self.assertFalse(entry["applied"][0]["by_agent"])
        self.assertIn("pass is not legal", entry["applied"][0]["note"])

    def test_apply_ignores_a_decision_for_another_turn(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4"])
        request = guandan._agent_request(state, None)
        stale = dataclasses.replace(request, key="bot_seat_0:r1:d7")
        before = copy.deepcopy(state)

        self.assertEqual(guandan._agent_apply(state, stale, _reply(request)), [])

        self.assertEqual(state["players"]["p0"]["hand"], before["players"]["p0"]["hand"])
        self.assertEqual(state["current_turn"], "p0")
        self.assertNotIn("agent_bots", state)

        wrong_role = dataclasses.replace(request, role="bot_seat_1")
        self.assertEqual(guandan._agent_apply(state, wrong_role, _reply(request)), [])
        self.assertEqual(state["players"]["p0"]["hand"], before["players"]["p0"]["hand"])

    def test_fallback_output_keeps_the_agent_memory(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        guandan._agent_apply(state, request, _reply(request))
        memory = state["agent_bots"]["p0"]["memory"]

        state["current_turn"] = "p0"
        state["current_trick"] = None
        state["trick_plays"] = {}
        request = guandan._agent_request(state, None)
        role = next(item for item in GuandanGame.SERVER_HOOKS.agent_roles if item.name == request.role)
        guandan._agent_apply(state, request, role.fallback(state, request))

        entry = state["agent_bots"]["p0"]
        self.assertEqual(entry["decisions"], 2)
        self.assertEqual(entry["memory"], memory)
        self.assertFalse(entry["applied"][-1]["by_agent"])
        self.assertIn("removed", entry["applied"][-1]["note"])
        self.assertEqual(len(state["players"]["p0"]["hand"]), 2)

    def test_memory_keeps_earlier_entries_the_model_dropped(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        guandan._agent_apply(state, request, _reply(request))

        state["current_turn"] = "p0"
        state["current_trick"] = None
        state["trick_plays"] = {}
        request = guandan._agent_request(state, None)
        guandan._agent_apply(state, request, _reply(
            request,
            strategy={"name": "press", "summary": "Push tempo.", "priorities": []},
            strategy_history=[{
                "round": 1, "turn": 2, "name": "press",
                "summary": "Push tempo.", "change_reason": "partner is close to finishing",
            }],
            game_history=[{"round": 1, "note": "p0 won the first trick"}],
            play_reasons=[],
        ))

        memory = state["agent_bots"]["p0"]["memory"]
        self.assertEqual(memory["strategy"]["name"], "press")
        self.assertEqual([item["name"] for item in memory["strategy_history"]], ["lead-low", "press"])
        self.assertEqual(memory["strategy_history"][-1]["change_reason"], "partner is close to finishing")
        self.assertEqual(
            [item["note"] for item in memory["game_history"]],
            ["p0 opened the round", "p0 won the first trick"],
        )
        # The server records the second play when the model left it out.
        self.assertEqual([item["turn"] for item in memory["play_reasons"]], [1, 2])
        self.assertEqual(memory["play_reasons"][-1]["reason"], "test reason")

    def test_long_histories_are_capped(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"])
        request = guandan._agent_request(state, None)
        reply = _reply(
            request,
            play_reasons=[
                {"round": 1, "turn": index + 1, "action": "play", "reason": f"reason {index}"}
                for index in range(200)
            ],
        )
        guandan._agent_apply(state, request, reply)
        memory = state["agent_bots"]["p0"]["memory"]
        self.assertEqual(len(memory["play_reasons"]), guandan._AGENT_MAX_PLAY_REASONS)
        # The kept tail is the newest model entries plus this turn's own record.
        self.assertEqual(memory["play_reasons"][-2]["turn"], 200)
        self.assertEqual(memory["play_reasons"][-1]["turn"], 1)

    def test_option_list_is_thinned_but_keeps_bombs_and_both_ends(self):
        state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5", "♠️7", "♥️7", "♣️7", "♦️7"])
        options, total, can_pass = guandan._agent_options(state, "p0")
        self.assertFalse(can_pass)
        self.assertGreater(total, 0)
        play_options = [item for item in options if item["action"] == "play"]
        self.assertTrue(any(item["combo_type"] in guandan.BOMB_TYPES for item in play_options))

        long_entries = [
            {"action": "play", "card_ids": [index], "cards": [], "combo_type": "single",
             "size": 1, "rank_value": index, "high_value": index, "uses_wild": False}
            for index in range(200)
        ]
        kept = guandan._agent_trim_options(long_entries)
        self.assertLess(len(kept), len(long_entries))
        self.assertEqual(
            [entry["card_ids"] for entry in kept],
            sorted(entry["card_ids"] for entry in kept),
        )
        self.assertEqual(kept[0]["card_ids"], [0])
        self.assertEqual(kept[-1]["card_ids"], [199])


class GuandanAgentRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_rooms = dict(app.ROOMS)
        self.old_sessions = dict(app.SESSIONS)
        self.old_data_dir = app.DATA_DIR
        self.old_workspace_root = runtime.AGENT_WORKSPACE_ROOT
        app.ROOMS.clear()
        app.SESSIONS.clear()
        self.temp = tempfile.TemporaryDirectory()
        app.DATA_DIR = os.path.join(self.temp.name, "data")
        runtime.AGENT_WORKSPACE_ROOT = os.path.join(self.temp.name, "workspace")
        os.makedirs(app.DATA_DIR)
        sio_mock = MagicMock(emit=AsyncMock(), enter_room=AsyncMock(), leave_room=AsyncMock())
        sio_mock.get_environ.return_value = {}
        self.emit = sio_mock.emit
        self.patches = [
            patch.object(app, "sio", sio_mock),
            patch.object(app, "_emit_game_state", AsyncMock()),
            patch.object(app, "_maybe_run_bots", AsyncMock()),
        ]
        for item in self.patches:
            item.start()

    async def asyncTearDown(self):
        for room in list(app.ROOMS.values()):
            app._destroy_room_agents(room)
        await asyncio.sleep(0)
        for item in reversed(self.patches):
            item.stop()
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        app.DATA_DIR = self.old_data_dir
        runtime.AGENT_WORKSPACE_ROOT = self.old_workspace_root
        self.temp.cleanup()

    def make_room(self):
        game_state = _lead_state(["♠️3", "♥️3", "♣️4", "♦️5"], bot_seats=(0, 1, 2))
        players = [
            app.Player(
                player_id=f"p{seat}", name=f"Player {seat}", seat=seat,
                socket_id="sid-3" if seat == 3 else None,
                connected=seat == 3, seat_claimed=True, is_bot=seat != 3,
                reconnect_token=f"tok-{seat}",
            )
            for seat in range(4)
        ]
        room = app.Room(
            room_id="gd-agent", game_type="guandan", status="in_game",
            state_version=1, game_state=game_state, players=players, agent_enabled=True,
        )
        app.SESSIONS["sid-3"] = {"room_id": room.room_id, "player_id": "p3"}
        app.ROOMS[room.room_id] = room
        return room

    @staticmethod
    def _config():
        return AgentConfig.from_payload(
            {"url": "https://api.example.com/v1", "api_key": SECRET, "model": "demo-model"}
        )

    async def _drain_agent_turns(self, room, limit=8):
        for _ in range(limit):
            task = room.agent_task
            if task is None:
                break
            await task
            await asyncio.sleep(0)
            if room.game_state["current_turn"] == "p3":
                break

    async def test_each_bot_seat_gets_its_own_agent_and_memory(self):
        room = self.make_room()
        room.agent_config = self._config()
        hand_before = len(room.game_state["players"]["p0"]["hand"])
        seen = []

        def fake_run(_config, _role, _rules, request, **_kwargs):
            seen.append(request)
            return _reply(request)

        with patch.object(app, "run_agent", side_effect=fake_run):
            await app._maybe_run_agents(room)
            await self._drain_agent_turns(room)

        self.assertIsNone(room.agent_blocked)
        self.assertEqual([request.role for request in seen], ["bot_seat_0", "bot_seat_1", "bot_seat_2"])
        self.assertIsNone(seen[0].context["previous_output"])
        self.assertEqual(len(room.game_state["players"]["p0"]["hand"]), hand_before - 1)
        self.assertEqual(room.game_state["current_turn"], "p3")

        for seat in (0, 1, 2):
            with self.subTest(seat=seat):
                role = f"bot_seat_{seat}"
                self.assertIn(f"{role}:r1:d0", room.agent_sessions[role].decisions)
                self.assertEqual(room.agent_sessions[role].max_decisions, guandan._AGENT_MAX_DECISIONS)
                entry = room.game_state["agent_bots"][f"p{seat}"]
                self.assertEqual(entry["decisions"], 1)
                self.assertEqual(entry["memory"]["strategy"]["name"], "lead-low")
        self.assertNotIn("p3", room.game_state["agent_bots"])

    async def test_missing_credentials_block_and_removal_falls_back(self):
        room = self.make_room()
        await app._maybe_run_agents(room)
        await room.agent_task
        self.assertEqual(room.agent_blocked["kind"], "missing_config")
        self.assertTrue(app._room_agent_busy(room))

        room.agent_config = self._config()
        with patch.object(app, "run_agent", side_effect=AgentError("server", "boom", retryable=False)):
            await app.on_agent_retry("sid-3")
            await room.agent_task
        self.assertEqual(room.agent_blocked["kind"], "server")

        hand_before = len(room.game_state["players"]["p0"]["hand"])
        result = await app.on_agent_remove("sid-3")
        self.assertTrue(result["ok"], result)
        self.assertFalse(room.agent_enabled)
        self.assertEqual(len(room.game_state["players"]["p0"]["hand"]), hand_before - 1)
        self.assertFalse(room.game_state["agent_bots"]["p0"]["applied"][-1]["by_agent"])


if __name__ == "__main__":
    unittest.main()
