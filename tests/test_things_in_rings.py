import json
import unittest
from types import SimpleNamespace

from jsonschema import Draft7Validator

from game import things_in_rings as tir
from game.definitions import THINGS_IN_RINGS_CONFIG_SCHEMA
from game.things_in_rings import (
    RING_JUDGE_ROLE,
    SEED_CLUE_PICKER_ROLE,
    ThingsInRingsGame,
    _load_char_meta,
    _load_rules,
    _load_things,
    _word_membership,
)


def _players(count: int = 3):
    return [
        {
            "player_id": f"p{index + 1}",
            "name": f"Player {index + 1}",
            "seat": index,
            "is_bot": False,
        }
        for index in range(count)
    ]


class ThingsInRingsGameTests(unittest.TestCase):
    def test_word_rule_assets_are_usable(self):
        things = _load_things()
        word_rules = _load_rules()["word"]

        self.assertGreater(len(things), 0)
        self.assertGreater(len(word_rules), 0)

        for rule in word_rules:
            matches = sum(1 for thing in things if _word_membership(rule, thing))
            self.assertGreater(
                matches,
                0,
                msg=f"word rule {rule['id']} should match at least one thing",
            )
            self.assertLess(
                matches,
                len(things),
                msg=f"word rule {rule['id']} should not match every thing",
            )

    def test_word_rules_do_not_use_literal_prefix_or_suffix_patterns(self):
        word_rules = _load_rules()["word"]

        for rule in word_rules:
            evaluator = rule.get("evaluator") or {}
            self.assertNotEqual(evaluator.get("kind"), "starts_with")
            self.assertNotEqual(evaluator.get("kind"), "ends_with")

    def test_char_meta_keeps_structure_radical_and_grammatical_roles(self):
        meta = _load_char_meta()

        self.assertIn("机", meta)
        self.assertEqual(meta["机"]["structure"], "left_right")
        self.assertEqual(meta["机"]["grammatical_roles"], ["noun"])
        self.assertNotIn("tone", meta["机"])

    def test_word_membership_supports_first_and_last_char_tone_and_structure(self):
        first_tone_rule = {
            "evaluator": {"kind": "first_char_tone_is", "value": 3},
        }
        last_tone_rule = {
            "evaluator": {"kind": "last_char_tone_is", "value": 1},
        }
        structure_rule = {
            "evaluator": {"kind": "last_char_structure_is", "value": "left_right"},
        }

        self.assertTrue(_word_membership(first_tone_rule, {"name": "手机"}))
        self.assertFalse(_word_membership(first_tone_rule, {"name": "台灯"}))
        self.assertTrue(_word_membership(last_tone_rule, {"name": "手机"}))
        self.assertFalse(_word_membership(last_tone_rule, {"name": "盒子"}))
        self.assertTrue(_word_membership(structure_rule, {"name": "台灯"}))
        self.assertFalse(_word_membership(structure_rule, {"name": "箱子"}))

    def test_word_membership_uses_phrase_aware_tone_lookup_for_first_and_last_char(self):
        first_char_second_tone_rule = {
            "evaluator": {"kind": "first_char_tone_is", "value": 2},
        }
        third_tone_rule = {
            "evaluator": {"kind": "last_char_tone_is", "value": 3},
        }
        second_tone_rule = {
            "evaluator": {"kind": "last_char_tone_is", "value": 2},
        }

        self.assertTrue(_word_membership(first_char_second_tone_rule, {"name": "长跑"}))
        self.assertFalse(_word_membership(first_char_second_tone_rule, {"name": "厂牌"}))
        self.assertTrue(_word_membership(third_tone_rule, {"name": "班长"}))
        self.assertTrue(_word_membership(second_tone_rule, {"name": "特长"}))

    def test_word_membership_supports_last_char_radical(self):
        radical_rule = {
            "evaluator": {"kind": "last_char_radical_is", "value": "金字旁"},
        }

        self.assertTrue(_word_membership(radical_rule, {"name": "眼镜"}))
        self.assertFalse(_word_membership(radical_rule, {"name": "台灯"}))

    def test_word_membership_supports_first_char_structure(self):
        structure_rule = {
            "evaluator": {"kind": "first_char_structure_is", "value": "single"},
        }

        self.assertTrue(_word_membership(structure_rule, {"name": "手机"}))
        self.assertFalse(_word_membership(structure_rule, {"name": "台灯"}))

    def test_word_membership_supports_first_char_radical(self):
        radical_rule = {
            "evaluator": {"kind": "first_char_radical_is", "value": "提手旁"},
        }

        self.assertTrue(_word_membership(radical_rule, {"name": "打印机"}))
        self.assertFalse(_word_membership(radical_rule, {"name": "手机"}))

    def test_word_membership_supports_char_grammatical_roles(self):
        first_char_noun_rule = {
            "evaluator": {"kind": "first_char_grammatical_role_is", "value": "noun"},
        }
        first_char_verb_rule = {
            "evaluator": {"kind": "first_char_grammatical_role_is", "value": "verb"},
        }
        last_char_noun_rule = {
            "evaluator": {"kind": "last_char_grammatical_role_is", "value": "noun"},
        }
        last_char_verb_rule = {
            "evaluator": {"kind": "last_char_grammatical_role_is", "value": "verb"},
        }

        self.assertTrue(_word_membership(first_char_noun_rule, {"name": "手机"}))
        self.assertFalse(_word_membership(first_char_noun_rule, {"name": "打印机"}))
        self.assertTrue(_word_membership(first_char_verb_rule, {"name": "洗衣机"}))
        self.assertFalse(_word_membership(first_char_verb_rule, {"name": "雨伞"}))
        self.assertTrue(_word_membership(last_char_noun_rule, {"name": "手机"}))
        self.assertFalse(_word_membership(last_char_noun_rule, {"name": "牙刷"}))
        self.assertTrue(_word_membership(last_char_verb_rule, {"name": "牙刷"}))
        self.assertFalse(_word_membership(last_char_verb_rule, {"name": "台灯"}))

    def test_default_config_uses_three_rings(self):
        state = ThingsInRingsGame.init_game(None, _players(3))

        self.assertEqual(state["config"]["ring_count"], 3)
        self.assertEqual(state["config"]["ring_types"], ["word", "attribute", "context"])
        self.assertEqual(len(state["rings"]), 3)

    def test_seed_clue_uses_word_auto_rule(self):
        state = ThingsInRingsGame.init_game({"ring_count": 1, "ring_types": ["word"]}, _players(3))
        state["rings"] = [
            {
                "id": "word_len_2",
                "ring_index": 0,
                "type": "word",
                "text": "名称恰好 2 个字",
                "evaluation_mode": "auto",
                "evaluator": {"kind": "char_count_eq", "value": 2},
            }
        ]
        state["knower_hand"] = [{"id": "t1", "name": "手机"}]
        state["thing_deck"] = [
            {"id": "d1", "name": "雨伞"},
            {"id": "d2", "name": "书包"},
            {"id": "d3", "name": "台灯"},
            {"id": "d4", "name": "镜子"},
            {"id": "d5", "name": "帽子"},
            {"id": "d6", "name": "电风扇"},
            {"id": "d7", "name": "吹风机"},
            {"id": "d8", "name": "茶杯"},
            {"id": "d9", "name": "吉他"},
            {"id": "d10", "name": "牙刷"}
        ]
        state["seed_clues_remaining"] = 1

        events, error = ThingsInRingsGame.apply_action(
            state,
            state["knower_id"],
            {"type": "submit_seed_clue", "hand_index": 0, "memberships": [True]},
        )

        self.assertIsNone(error)
        self.assertTrue(any(evt["type"] == "things_in_rings:phase_play" for evt in events))
        self.assertEqual(state["board_cards"][0]["zone_id"], "1")
        self.assertEqual(state["phase"], "play")

    def test_wrong_auto_guess_draws_and_passes_turn(self):
        state = ThingsInRingsGame.init_game({"ring_count": 1, "ring_types": ["word"]}, _players(3))
        state["rings"] = [
            {
                "id": "word_len_2",
                "ring_index": 0,
                "type": "word",
                "text": "名称恰好 2 个字",
                "evaluation_mode": "auto",
                "evaluator": {"kind": "char_count_eq", "value": 2},
            }
        ]
        state["phase"] = "play"
        state["current_turn"] = "p2"
        state["players"]["p2"]["hand"] = [{"id": "play1", "name": "电风扇"}]
        state["players"]["p3"]["hand"] = [{"id": "hold1", "name": "手机"}]
        state["thing_deck"] = [{"id": "draw1", "name": "雨伞"}]

        events, error = ThingsInRingsGame.apply_action(
            state,
            "p2",
            {"type": "submit_play", "hand_index": 0, "zone_id": "1"},
        )

        self.assertIsNone(error)
        self.assertTrue(events)
        self.assertEqual(state["board_cards"][0]["zone_id"], "0")
        self.assertEqual(state["current_turn"], "p3")
        self.assertEqual(len(state["players"]["p2"]["hand"]), 1)
        self.assertEqual(state["players"]["p2"]["hand"][0]["name"], "雨伞")
        self.assertFalse(state["last_resolution"]["correct"])

    def test_correct_auto_guess_with_last_card_wins(self):
        state = ThingsInRingsGame.init_game({"ring_count": 1, "ring_types": ["word"]}, _players(3))
        state["rings"] = [
            {
                "id": "word_len_2",
                "ring_index": 0,
                "type": "word",
                "text": "名称恰好 2 个字",
                "evaluation_mode": "auto",
                "evaluator": {"kind": "char_count_eq", "value": 2},
            }
        ]
        state["phase"] = "play"
        state["current_turn"] = "p2"
        state["players"]["p2"]["hand"] = [{"id": "play1", "name": "手机"}]
        state["players"]["p3"]["hand"] = [{"id": "hold1", "name": "电风扇"}]

        _, error = ThingsInRingsGame.apply_action(
            state,
            "p2",
            {"type": "submit_play", "hand_index": 0, "zone_id": "1"},
        )

        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner_player_id"], "p2")
        self.assertEqual(state["players"]["p2"]["wins"], 1)

    def test_manual_judgement_respects_auto_word_bits(self):
        state = ThingsInRingsGame.init_game({"ring_count": 2, "ring_types": ["word", "attribute"]}, _players(3))
        state["rings"] = [
            {
                "id": "word_contains_hand",
                "ring_index": 0,
                "type": "word",
                "text": "名称里有“手”",
                "evaluation_mode": "auto",
                "evaluator": {"kind": "contains", "value": "手"},
            },
            {
                "id": "attr_soft",
                "ring_index": 1,
                "type": "attribute",
                "text": "通常是柔软的",
                "evaluation_mode": "knower",
                "evaluator": {},
            },
        ]
        state["phase"] = "play"
        state["current_turn"] = "p2"
        state["players"]["p2"]["hand"] = [{"id": "play1", "name": "手机"}]
        state["players"]["p3"]["hand"] = [{"id": "hold1", "name": "雨伞"}]

        events, error = ThingsInRingsGame.apply_action(
            state,
            "p2",
            {"type": "submit_play", "hand_index": 0, "zone_id": "11"},
        )

        self.assertIsNone(error)
        self.assertTrue(any(evt["type"] == "things_in_rings:await_judgement" for evt in events))
        self.assertEqual(state["phase"], "judge")

        events, error = ThingsInRingsGame.apply_action(
            state,
            state["knower_id"],
            {"type": "judge_play", "memberships": [True, False]},
        )

        self.assertIsNone(error)
        self.assertTrue(events)
        self.assertEqual(state["board_cards"][0]["zone_id"], "10")
        self.assertEqual(state["current_turn"], "p3")
        self.assertFalse(state["last_resolution"]["correct"])

    def test_manual_judgement_rejects_wrong_auto_bit(self):
        state = ThingsInRingsGame.init_game({"ring_count": 2, "ring_types": ["word", "attribute"]}, _players(3))
        state["rings"] = [
            {
                "id": "word_contains_hand",
                "ring_index": 0,
                "type": "word",
                "text": "名称里有“手”",
                "evaluation_mode": "auto",
                "evaluator": {"kind": "contains", "value": "手"},
            },
            {
                "id": "attr_soft",
                "ring_index": 1,
                "type": "attribute",
                "text": "通常是柔软的",
                "evaluation_mode": "knower",
                "evaluator": {},
            },
        ]
        state["phase"] = "judge"
        state["current_turn"] = state["knower_id"]
        state["pending_judgement"] = {
            "player_id": "p2",
            "thing_card": {"id": "play1", "name": "手机"},
            "proposed_zone_id": "11",
            "auto_memberships": [True, None],
        }

        _, error = ThingsInRingsGame.apply_action(
            state,
            state["knower_id"],
            {"type": "judge_play", "memberships": [False, False]},
        )

        self.assertEqual(error, "ring 1 auto result mismatch")


def _fixed_rings():
    return [
        {
            "id": "word_contains_hand",
            "ring_index": 0,
            "type": "word",
            "text": "名称里有“手”",
            "evaluation_mode": "auto",
            "evaluator": {"kind": "contains", "value": "手"},
        },
        {
            "id": "attr_soft",
            "ring_index": 1,
            "type": "attribute",
            "text": "通常是柔软的",
            "evaluation_mode": "knower",
            "evaluator": {},
        },
    ]


def _agent_state(players: int = 3):
    state = ThingsInRingsGame.init_game(
        {"ring_count": 2, "ring_types": ["word", "attribute"], "judge_mode": "agent"},
        _players(players),
    )
    state["rings"] = _fixed_rings()
    state["seed_candidates"] = [
        {"id": "c1", "name": "手机"},
        {"id": "c2", "name": "手套"},
        {"id": "c3", "name": "雨伞"},
        {"id": "c4", "name": "枕头"},
        {"id": "c5", "name": "毛衣"},
    ]
    return state


def _seed_output(state, inside=(True, False, True), reason="线索理由"):
    cards = state["seed_candidates"][:3]
    return {
        "clues": [
            {"id": card["id"], "memberships": [{"ring_index": 1, "inside": flag}]}
            for card, flag in zip(cards, inside)
        ],
        "reason": reason,
    }


class ThingsInRingsAgentTests(unittest.TestCase):
    def test_default_mode_keeps_the_human_knower(self):
        state = ThingsInRingsGame.init_game(None, _players(3))
        self.assertEqual(state["config"]["judge_mode"], "knower")
        self.assertEqual(state["knower_id"], "p1")
        self.assertEqual(state["phase"], "seed_clues")
        self.assertTrue(state["game_token"])

    def test_config_schema_accepts_only_the_two_judge_modes(self):
        validator = Draft7Validator(THINGS_IN_RINGS_CONFIG_SCHEMA)
        self.assertTrue(validator.is_valid({"ring_count": 2, "ring_types": ["word", "attribute"]}))
        self.assertTrue(validator.is_valid(
            {"ring_count": 2, "ring_types": ["word", "attribute"], "judge_mode": "agent"}
        ))
        self.assertFalse(validator.is_valid({"judge_mode": "vote"}))

    def test_server_hooks_declare_both_required_roles(self):
        roles = ThingsInRingsGame.SERVER_HOOKS.agent_roles
        self.assertEqual([role.name for role in roles], ["seed_clue_picker", "ring_judge"])
        self.assertTrue(all(role.required for role in roles))

    def test_role_schemas_accept_valid_output(self):
        seed = Draft7Validator(SEED_CLUE_PICKER_ROLE.schema)
        self.assertTrue(seed.is_valid(_seed_output(_agent_state())))
        judge = Draft7Validator(RING_JUDGE_ROLE.schema)
        self.assertTrue(judge.is_valid({"memberships": [{"ring_index": 1, "inside": True}], "reason": "ok"}))
        self.assertFalse(judge.is_valid({"memberships": [{"ring_index": 1, "inside": "yes"}], "reason": "ok"}))

    def test_agent_mode_starts_without_a_knower_and_asks_for_clues(self):
        state = _agent_state()
        self.assertIsNone(state["knower_id"])
        self.assertEqual({player["role"] for player in state["players"].values()}, {"finder"})
        self.assertEqual(state["phase"], "agent_seed")
        self.assertEqual(len(state["seed_candidates"]), 5)
        self.assertEqual(state["finder_order"], ["p1", "p2", "p3"])
        self.assertIsNone(state["current_turn"])

        request = tir._agent_request(state, None)
        self.assertEqual(request.role, SEED_CLUE_PICKER_ROLE.name)
        self.assertEqual(
            [card["id"] for card in request.context["candidates"]],
            ["c1", "c2", "c3", "c4", "c5"],
        )
        self.assertEqual([ring["needs_judgement"] for ring in request.context["rings"]], [False, True])
        self.assertIn("通常是柔软的", json.dumps(request.context, ensure_ascii=False))

    def test_agent_seed_places_three_clues_and_deals_hands(self):
        state = _agent_state()
        request = tir._agent_request(state, None)
        events = tir._agent_apply(state, request, _seed_output(state))

        self.assertEqual(state["phase"], "play")
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(
            [(entry["thing_card"]["id"], entry["zone_id"]) for entry in state["board_cards"]],
            [("c1", "11"), ("c2", "10"), ("c3", "01")],
        )
        self.assertTrue(all(
            entry["placed_by"] is None and entry["judge_source"] == "agent"
            for entry in state["board_cards"]
        ))
        self.assertEqual([len(state["players"][pid]["hand"]) for pid in ["p1", "p2", "p3"]], [5, 5, 5])
        self.assertEqual(state["seed_candidates"], [])
        self.assertEqual(state["agent_seed"]["reason"], "线索理由")
        self.assertNotIn("线索理由", json.dumps(events, ensure_ascii=False))
        self.assertIsNone(tir._agent_request(state, None))

    def test_hidden_rules_and_agent_reasons_stay_private(self):
        state = _agent_state()
        tir._agent_apply(state, tir._agent_request(state, None), _seed_output(state))

        for viewer in ["p1", "p2", "p3", "spectator"]:
            view = ThingsInRingsGame.get_public_view(state, viewer)
            self.assertTrue(view["agent_mode"])
            self.assertEqual(view["judge_mode"], "agent")
            self.assertEqual([ring["rule_text"] for ring in view["rings"]], ["Hidden Rule", "Hidden Rule"])
            self.assertEqual(view["knower_name"], "Agent")
            self.assertIsNone(view["knower_id"])
            self.assertEqual(view["seed_hand"], [])
            self.assertIsNone(view["agent_seed_reason"])

        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p1"), ["submit_play"])
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p2"), [])
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "spectator"), [])

    def test_agent_judges_a_play_and_the_reason_is_hidden_until_game_over(self):
        state = _agent_state()
        tir._agent_apply(state, tir._agent_request(state, None), _seed_output(state))
        state["players"]["p1"]["hand"] = [{"id": "play1", "name": "手机"}]
        state["thing_deck"].append({"id": "extra", "name": "毛巾"})

        events, error = ThingsInRingsGame.apply_action(
            state, "p1", {"type": "submit_play", "hand_index": 0, "zone_id": "11"}
        )
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "judge")
        self.assertIsNone(state["current_turn"])
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p1"), [])

        pending_view = ThingsInRingsGame.get_public_view(state, "p2")["pending_judgement"]
        self.assertEqual(pending_view["judge_source"], "agent")
        self.assertNotIn("auto_memberships", pending_view)

        request = tir._agent_request(state, None)
        self.assertEqual(request.role, RING_JUDGE_ROLE.name)
        self.assertEqual(request.context["thing"]["name"], "手机")
        events = tir._agent_apply(
            state, request, {"memberships": [{"ring_index": 1, "inside": False}], "reason": "手机不软。"}
        )
        self.assertNotIn("手机不软", json.dumps(events, ensure_ascii=False))
        self.assertEqual(state["phase"], "play")
        self.assertEqual(state["current_turn"], "p2")
        self.assertEqual(state["last_resolution"]["actual_zone_id"], "10")
        self.assertEqual(state["last_resolution"]["judge_source"], "agent")
        self.assertEqual(state["last_resolution"]["agent_reason"], "手机不软。")
        self.assertFalse(state["last_resolution"]["correct"])
        self.assertEqual(state["board_cards"][-1]["judge_source"], "agent")
        self.assertEqual([card["id"] for card in state["players"]["p1"]["hand"]], ["extra"])

        view = ThingsInRingsGame.get_public_view(state, "p1")
        self.assertNotIn("agent_reason", view["last_resolution"])
        self.assertEqual(view["last_resolution"]["judge_source"], "agent")

    def test_game_over_reveals_rules_and_agent_reasons(self):
        state = _agent_state()
        tir._agent_apply(state, tir._agent_request(state, None), _seed_output(state))
        state["players"]["p1"]["hand"] = [{"id": "play1", "name": "手机"}]
        ThingsInRingsGame.apply_action(
            state, "p1", {"type": "submit_play", "hand_index": 0, "zone_id": "11"}
        )
        tir._agent_apply(
            state,
            tir._agent_request(state, None),
            {"memberships": [{"ring_index": 1, "inside": True}], "reason": "手机也算软。"},
        )

        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner_player_id"], "p1")
        view = ThingsInRingsGame.get_public_view(state, "p2")
        self.assertEqual([ring["rule_text"] for ring in view["rings"]], ["名称里有“手”", "通常是柔软的"])
        self.assertEqual(view["last_resolution"]["agent_reason"], "手机也算软。")
        self.assertEqual(view["agent_seed_reason"], "线索理由")

    def test_incomplete_agent_output_is_tolerated_and_never_blocks(self):
        state = _agent_state()
        request = tir._agent_request(state, None)
        output = {
            "clues": [
                {"id": "nope", "memberships": []},
                {"id": "c2", "memberships": [{"ring_index": 1, "inside": True}]},
                {"id": "c2", "memberships": [{"ring_index": 1, "inside": False}]},
                {"id": "c4", "memberships": []},
            ],
            "reason": "x" * 200,
        }
        tir._agent_apply(state, request, output)

        self.assertEqual(state["phase"], "play")
        self.assertEqual(
            [(entry["thing_card"]["id"], entry["zone_id"]) for entry in state["board_cards"]],
            [("c2", "11"), ("c4", "00"), ("c1", "10")],
        )
        self.assertEqual(len(state["agent_seed"]["reason"]), 120)

    def test_stale_agent_results_are_ignored(self):
        state = _agent_state()
        request = tir._agent_request(state, None)
        tir._agent_apply(state, request, _seed_output(state))
        board_before = [(entry["thing_card"]["id"], entry["zone_id"]) for entry in state["board_cards"]]

        self.assertEqual(tir._agent_apply(state, request, _seed_output(state)), [])
        self.assertEqual(
            [(entry["thing_card"]["id"], entry["zone_id"]) for entry in state["board_cards"]],
            board_before,
        )
        self.assertEqual(state["phase"], "play")

    def test_agent_mode_refuses_knower_actions(self):
        state = _agent_state()
        state["phase"] = "seed_clues"
        state["knower_id"] = "p1"
        _, error = ThingsInRingsGame.apply_action(
            state, "p1", {"type": "submit_seed_clue", "hand_index": 0, "memberships": [True, True]}
        )
        self.assertEqual(error, "cannot seed clues now")

        state["phase"] = "judge"
        state["pending_judgement"] = {
            "player_id": "p2",
            "thing_card": {"id": "x", "name": "手机"},
            "proposed_zone_id": "11",
            "auto_memberships": [True, None],
            "serial": 1,
        }
        _, error = ThingsInRingsGame.apply_action(
            state, "p1", {"type": "judge_play", "memberships": [True, True]}
        )
        self.assertEqual(error, "cannot judge now")

    def test_all_word_rings_skip_the_agent(self):
        state = ThingsInRingsGame.init_game(
            {"ring_count": 1, "ring_types": ["word"], "judge_mode": "agent"}, _players(3)
        )
        self.assertEqual(state["phase"], "play")
        self.assertEqual(len(state["board_cards"]), 3)
        self.assertIsNone(state["agent_seed"])
        self.assertIsNone(tir._agent_request(state, None))
        self.assertEqual(len(state["players"]["p1"]["hand"]), 5)

    def test_bots_only_play_cards_in_agent_mode(self):
        players = _players(3)
        players[0]["is_bot"] = True
        state = ThingsInRingsGame.init_game(
            {"ring_count": 2, "ring_types": ["word", "attribute"], "judge_mode": "agent"}, players
        )
        self.assertEqual(state["phase"], "agent_seed")
        self.assertIsNone(ThingsInRingsGame.bot_move(state, "p1"))

        state = _agent_state()
        tir._agent_apply(state, tir._agent_request(state, None), _seed_output(state))
        state["players"]["p1"]["is_bot"] = True
        state["current_turn"] = "p1"
        state["phase"] = "judge"
        self.assertIsNone(ThingsInRingsGame.bot_move(state, "p1"))
        state["phase"] = "play"
        move = ThingsInRingsGame.bot_move(state, "p1")
        self.assertEqual(move["type"], "submit_play")

    def test_play_again_rotates_the_starting_seat(self):
        state = _agent_state()
        tir._agent_apply(state, tir._agent_request(state, None), _seed_output(state))
        state["game_over"] = True
        state["phase"] = "game_over"

        ThingsInRingsGame.apply_action(state, "p1", {"type": "play_again"})
        self.assertEqual(state["game_index"], 2)
        self.assertEqual(state["finder_order"][0], "p2")
        self.assertIsNone(state["knower_id"])
        self.assertEqual(state["phase"], "agent_seed")

    def test_decision_keys_are_unique_per_decision(self):
        state = _agent_state()
        first = tir._agent_request(state, None).key
        tir._agent_apply(state, tir._agent_request(state, None), _seed_output(state))
        state["players"]["p1"]["hand"] = [{"id": "play1", "name": "手机"}]
        ThingsInRingsGame.apply_action(
            state, "p1", {"type": "submit_play", "hand_index": 0, "zone_id": "11"}
        )
        judge_key = tir._agent_request(state, None).key
        self.assertNotEqual(first, judge_key)
        self.assertIn(state["game_token"], first)

        tir._agent_apply(
            state,
            tir._agent_request(state, None),
            {"memberships": [{"ring_index": 1, "inside": False}], "reason": "r"},
        )
        state["players"]["p2"]["hand"] = [{"id": "play2", "name": "枕头"}]
        state["current_turn"] = "p2"
        ThingsInRingsGame.apply_action(
            state, "p2", {"type": "submit_play", "hand_index": 0, "zone_id": "00"}
        )
        self.assertNotEqual(tir._agent_request(state, None).key, judge_key)

    def test_start_guard_requires_a_ready_agent_only_for_agent_mode(self):
        class Room:
            game_config = {}
            agent_enabled = False
            agent_config = None

        room = Room()
        self.assertIsNone(tir._start_guard(room, "p1", {"config": {"judge_mode": "knower"}}, None))
        self.assertIn("Agent", tir._start_guard(room, "p1", {"config": {"judge_mode": "agent"}}, None))
        room.agent_enabled = True
        self.assertIsNotNone(tir._start_guard(room, "p1", {"config": {"judge_mode": "agent"}}, None))
        room.agent_config = {"model": "demo"}
        self.assertIsNone(tir._start_guard(room, "p1", {"config": {"judge_mode": "agent"}}, None))

    def test_knower_mode_still_records_the_knower_as_judge(self):
        state = ThingsInRingsGame.init_game(
            {"ring_count": 2, "ring_types": ["word", "attribute"]}, _players(3)
        )
        state["rings"] = _fixed_rings()
        state["phase"] = "judge"
        state["current_turn"] = state["knower_id"]
        state["players"]["p2"]["hand"] = [{"id": "hold1", "name": "雨伞"}]
        state["pending_judgement"] = {
            "player_id": "p2",
            "thing_card": {"id": "play1", "name": "手机"},
            "proposed_zone_id": "11",
            "auto_memberships": [True, None],
            "serial": 1,
        }
        ThingsInRingsGame.apply_action(
            state, state["knower_id"], {"type": "judge_play", "memberships": [True, True]}
        )
        self.assertEqual(state["last_resolution"]["judge_source"], "knower")
        self.assertIsNone(state["last_resolution"]["agent_reason"])
        view = ThingsInRingsGame.get_public_view(state, "p2")
        self.assertEqual(view["judge_mode"], "knower")
        self.assertFalse(view["agent_mode"])
        self.assertEqual(view["rings"][1]["rule_text"], "Hidden Rule")



class ThingsInRingsPlayerCountTests(unittest.TestCase):
    def test_minimum_players_follows_the_judge_mode(self):
        self.assertEqual(ThingsInRingsGame.min_players, tir.AGENT_MIN_PLAYERS)
        self.assertEqual(tir.AGENT_MIN_PLAYERS, 2)
        self.assertEqual(tir.KNOWER_MIN_PLAYERS, 3)

        knower = SimpleNamespace(agent_enabled=False, agent_config=None)
        self.assertEqual(tir._room_min_players(knower, None), 3)
        self.assertEqual(tir._start_min_players(knower, {"judge_mode": "knower"}, None), 3)
        self.assertEqual(tir._start_min_players(knower, {"judge_mode": "agent"}, None), 2)

        enabled_only = SimpleNamespace(agent_enabled=True, agent_config=None)
        self.assertEqual(tir._room_min_players(enabled_only, None), 3)

        ready = SimpleNamespace(agent_enabled=True, agent_config={"model": "demo"})
        self.assertEqual(tir._room_min_players(ready, None), 2)
        self.assertEqual(tir._start_min_players(ready, {"judge_mode": "agent"}, None), 2)
        self.assertEqual(tir._start_min_players(ready, {}, None), 3)
        self.assertEqual(tir._start_min_players(ready, {"judge_mode": "knower"}, None), 3)


if __name__ == "__main__":
    unittest.main()
