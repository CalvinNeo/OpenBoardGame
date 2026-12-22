import json
import unittest
from types import SimpleNamespace

from jsonschema import Draft7Validator

from game import things_in_rings as tir
from game.definitions import THINGS_IN_RINGS_ACTION_SCHEMA, THINGS_IN_RINGS_CONFIG_SCHEMA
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

    def test_char_meta_structure_matches_the_three_column_convention(self):
        meta = _load_char_meta()
        expected = {
            # 三列口径：一侧本身是左右结构，整体算左中右。
            "靴": "left_middle_right",  # 革 + 亻 + 匕
            "咖": "left_middle_right",  # 口 + 力 + 口
            "绷": "left_middle_right",  # 纟 + 月 + 月
            "储": "left_middle_right",
            "微": "left_middle_right",
            "游": "left_middle_right",
            "徽": "left_middle_right",
            # 三层口径。
            "带": "up_middle_down",  # 卅 + 冖 + 巾
            "帚": "up_middle_down",
            "荧": "up_middle_down",
            "蒸": "up_middle_down",
            "章": "up_middle_down",
            "鞋": "left_right",
            "刷": "left_right",
            "梨": "up_down",
            "器": "up_down",
            "象": "up_down",
            "里": "up_down",
            "食": "up_down",
            "凳": "up_down",
            "电": "single",
            "鸟": "single",
            "夹": "single",
            "叉": "single",
            "匙": "semi_enclosure",
            "布": "semi_enclosure",
            "网": "semi_enclosure",
            "风": "semi_enclosure",
            "发": "semi_enclosure",
            "戒": "semi_enclosure",
            "扇": "semi_enclosure",
            "栽": "semi_enclosure",
            "毯": "semi_enclosure",
            "画": "semi_enclosure",
            "运": "semi_enclosure",
        }

        for char, structure in expected.items():
            self.assertEqual(meta[char]["structure"], structure, char)

        def last_structure_rule(value):
            return {"evaluator": {"kind": "last_char_structure_is", "value": value}}

        def first_structure_rule(value):
            return {"evaluator": {"kind": "first_char_structure_is", "value": value}}

        self.assertTrue(_word_membership(last_structure_rule("left_middle_right"), {"name": "雨靴"}))
        self.assertFalse(_word_membership(last_structure_rule("left_right"), {"name": "雨靴"}))
        self.assertTrue(_word_membership(last_structure_rule("left_right"), {"name": "鞋刷"}))
        for name in ("胶带", "绷带", "扫帚"):
            self.assertTrue(_word_membership(last_structure_rule("up_middle_down"), {"name": name}), name)
        for name in ("钥匙", "盆栽", "电风扇", "地毯", "抹布"):
            self.assertTrue(_word_membership(last_structure_rule("semi_enclosure"), {"name": name}), name)
        for name in ("雪梨", "计算器"):
            self.assertTrue(_word_membership(last_structure_rule("up_down"), {"name": name}), name)
        self.assertTrue(_word_membership(last_structure_rule("single"), {"name": "手电"}))

        for name in ("荧光笔", "蒸锅", "蒸笼"):
            self.assertTrue(_word_membership(first_structure_rule("up_middle_down"), {"name": name}), name)
        for name in ("网线", "风筝"):
            self.assertTrue(_word_membership(first_structure_rule("semi_enclosure"), {"name": name}), name)
        for name in ("象棋", "鼠标", "梨子"):
            self.assertTrue(_word_membership(first_structure_rule("up_down"), {"name": name}), name)
        for name in ("咖啡机", "微波炉"):
            self.assertTrue(_word_membership(first_structure_rule("left_middle_right"), {"name": name}), name)

    def test_char_meta_covers_every_card_edge_char(self):
        meta = _load_char_meta()
        edge_chars = set()
        for thing in _load_things():
            name = thing.get("name") if isinstance(thing, dict) else str(thing)
            if name:
                edge_chars.update((name[0], name[-1]))

        self.assertEqual(sorted(edge_chars - set(meta)), [])

    def test_char_meta_radicals_use_names_for_named_components(self):
        meta = _load_char_meta()
        expected = {
            "机": "木字旁",
            "柚": "木字旁",
            "桌": "木字底",
            "梨": "木字底",
            "果": "木字底",
            "排": "提手旁",
            "钱": "金字旁",
            "筷": "竹字头",
            "花": "草字头",
            "海": "三点水",
            "话": "言字旁",
            "袜": "衣字旁",
            "旅": "方字旁",
        }

        for char, radical in expected.items():
            self.assertEqual(meta[char]["radical"], radical, char)

        last_wood_rule = {"evaluator": {"kind": "last_char_radical_is", "value": "木字旁"}}
        self.assertTrue(_word_membership(last_wood_rule, {"name": "相框"}))
        self.assertFalse(_word_membership(last_wood_rule, {"name": "书桌"}))
        self.assertFalse(_word_membership(last_wood_rule, {"name": "雪梨"}))
        self.assertTrue(
            _word_membership(
                {"evaluator": {"kind": "first_char_radical_is", "value": "提手旁"}},
                {"name": "排球"},
            )
        )
        self.assertTrue(
            _word_membership(
                {"evaluator": {"kind": "first_char_radical_is", "value": "竹字头"}},
                {"name": "筷子"},
            )
        )
        self.assertTrue(
            _word_membership(
                {"evaluator": {"kind": "first_char_radical_is", "value": "草字头"}},
                {"name": "花瓶"},
            )
        )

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

        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p1"), ["submit_play", "give_up"])
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p2"), ["give_up"])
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

    def test_agent_report_lists_every_judged_word_only_after_game_over(self):
        state = _agent_state()
        tir._agent_apply(state, tir._agent_request(state, None), _seed_output(state))
        state["players"]["p1"]["hand"] = [{"id": "play1", "name": "手机"}]

        mid_view = ThingsInRingsGame.get_public_view(state, "p1")
        self.assertIsNone(mid_view["agent_report"])
        self.assertNotIn("线索理由", json.dumps(mid_view, ensure_ascii=False))

        ThingsInRingsGame.apply_action(
            state, "p1", {"type": "submit_play", "hand_index": 0, "zone_id": "11"}
        )
        self.assertIsNone(ThingsInRingsGame.get_public_view(state, "p1")["agent_report"])

        tir._agent_apply(
            state,
            tir._agent_request(state, None),
            {"memberships": [{"ring_index": 1, "inside": True}], "reason": "手机也算软。"},
        )
        self.assertTrue(state["game_over"])

        for viewer in ["p1", "p2", "spectator"]:
            report = ThingsInRingsGame.get_public_view(state, viewer)["agent_report"]
            self.assertIsNotNone(report)
            self.assertTrue(report["used_agent"])
            self.assertEqual(report["seed_reason"], "线索理由")
            self.assertEqual(
                [
                    (entry["thing_name"], entry["source"], entry["agent_reason"])
                    for entry in report["entries"]
                ],
                [
                    ("手机", "clue", "线索理由"),
                    ("手套", "clue", "线索理由"),
                    ("雨伞", "clue", "线索理由"),
                    ("手机", "play", "手机也算软。"),
                ],
            )
            self.assertEqual(report["entries"][-1]["placed_by_name"], "Player 1")
            self.assertTrue(report["entries"][-1]["correct"])
            self.assertEqual(report["entries"][-1]["zone_id"], "11")
            self.assertEqual(report["entries"][-1]["proposed_zone_id"], "11")
            self.assertEqual(
                {hand["name"] for hand in report["hands"]},
                {"Player 2", "Player 3"},
            )
            self.assertTrue(all(len(hand["cards"]) == 5 for hand in report["hands"]))

    def test_agent_report_is_absent_in_knower_mode_and_word_only_rounds(self):
        knower_state = ThingsInRingsGame.init_game(None, _players(3))
        knower_state["phase"] = "game_over"
        knower_state["game_over"] = True
        self.assertIsNone(ThingsInRingsGame.get_public_view(knower_state, "p1")["agent_report"])

        word_state = ThingsInRingsGame.init_game(
            {"ring_count": 1, "ring_types": ["word"], "judge_mode": "agent"},
            _players(2),
        )
        word_state["phase"] = "game_over"
        word_state["game_over"] = True
        report = ThingsInRingsGame.get_public_view(word_state, "p1")["agent_report"]
        self.assertIsNotNone(report)
        self.assertFalse(report["used_agent"])
        self.assertIsNone(report["seed_reason"])
        self.assertEqual(len(report["entries"]), 3)
        self.assertTrue(all(entry["agent_reason"] is None for entry in report["entries"]))

    def test_agent_prompt_calibrates_rule_breadth_with_a_pool_sample(self):
        state = _agent_state()
        seed_request = tir._agent_request(state, None)
        pool = seed_request.context["pool_sample"]
        names = {card["name"] for card in _load_things()}
        self.assertGreaterEqual(len(pool), 20)
        self.assertLessEqual(len(pool), tir.POOL_SAMPLE_SIZE)
        self.assertEqual(len(pool), len(set(pool)))
        self.assertTrue(all(name in names for name in pool))
        self.assertEqual(tir._pool_sample(), pool)

        rules = tir.JUDGE_RULES
        for needle in ("宽严校准", "覆盖面窄", "放宽", "覆盖面宽", "收紧", "pool_sample", "两成到六成"):
            self.assertIn(needle, rules)
        for role in (SEED_CLUE_PICKER_ROLE, RING_JUDGE_ROLE):
            self.assertIn("校准", role.responsibility)

        tir._agent_apply(state, seed_request, _seed_output(state))
        state["players"]["p1"]["hand"] = [{"id": "play1", "name": "手机"}]
        ThingsInRingsGame.apply_action(
            state, "p1", {"type": "submit_play", "hand_index": 0, "zone_id": "11"}
        )
        judge_request = tir._agent_request(state, None)
        self.assertEqual(judge_request.role, RING_JUDGE_ROLE.name)
        self.assertEqual(judge_request.context["pool_sample"], pool)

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


def _play_state(judge_mode: str = "knower", players: int = 3):
    config = {"ring_count": 2, "ring_types": ["word", "attribute"]}
    if judge_mode == "agent":
        config["judge_mode"] = "agent"
    state = ThingsInRingsGame.init_game(config, _players(players))
    state["rings"] = _fixed_rings()
    state["phase"] = "play"
    state["pending_judgement"] = None
    for pid, pdata in state["players"].items():
        if pdata.get("role") == "finder":
            pdata["hand"] = [{"id": f"{pid}-1", "name": "手机"}, {"id": f"{pid}-2", "name": "手套"}]
        else:
            pdata["hand"] = []
    state["current_turn"] = state["finder_order"][0]
    return state


class ThingsInRingsGiveUpTests(unittest.TestCase):
    def test_giving_up_takes_the_finder_out_and_passes_the_turn(self):
        state = _play_state("knower", 4)
        self.assertEqual(state["current_turn"], "p2")
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p2"), ["submit_play", "give_up"])
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p3"), ["give_up"])
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p1"), [])

        events, error = ThingsInRingsGame.apply_action(state, "p2", {"type": "give_up"})

        self.assertIsNone(error)
        self.assertEqual([event["type"] for event in events], ["things_in_rings:gave_up"])
        self.assertTrue(state["players"]["p2"]["gave_up"])
        self.assertEqual(state["players"]["p2"]["hand"], [])
        self.assertEqual(state["current_turn"], "p3")
        self.assertFalse(state["game_over"])
        self.assertEqual(state["last_give_up"]["player_id"], "p2")
        self.assertEqual(state["gave_up_order"], ["p2"])
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p2"), [])

        # A Finder who already gave up cannot give up twice.
        events, error = ThingsInRingsGame.apply_action(state, "p2", {"type": "give_up"})
        self.assertEqual(events, [])
        self.assertEqual(error, "cannot give up now")

    def test_a_finder_who_gave_up_is_skipped_on_later_turns(self):
        state = ThingsInRingsGame.init_game({"ring_count": 1, "ring_types": ["word"]}, _players(4))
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
        state["players"]["p3"]["hand"] = [{"id": "p3-1", "name": "手机"}]
        state["players"]["p4"]["hand"] = [{"id": "p4-1", "name": "手机"}]
        state["thing_deck"] = [{"id": "draw1", "name": "雨伞"}]

        # p3 gives up while it is not their turn: the turn stays with p2.
        events, error = ThingsInRingsGame.apply_action(state, "p3", {"type": "give_up"})
        self.assertIsNone(error)
        self.assertEqual(state["current_turn"], "p2")
        self.assertFalse(state["game_over"])
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p3"), [])

        # p2 guesses wrong: the turn passes to p4 and never to p3.
        events, error = ThingsInRingsGame.apply_action(
            state, "p2", {"type": "submit_play", "hand_index": 0, "zone_id": "1"}
        )
        self.assertIsNone(error)
        self.assertEqual(state["current_turn"], "p4")
        self.assertEqual(state["players"]["p3"]["hand"], [])
        self.assertTrue(state["players"]["p3"]["gave_up"])

    def test_the_last_finder_standing_wins(self):
        state = _play_state("agent", 3)
        self.assertIsNone(state["knower_id"])

        # Two Finders left: the round continues without the one who gave up.
        events, error = ThingsInRingsGame.apply_action(state, "p2", {"type": "give_up"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(state["current_turn"], "p1")

        # One Finder left: they win without playing on.
        events, error = ThingsInRingsGame.apply_action(state, "p3", {"type": "give_up"})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(state["winner_player_id"], "p1")
        self.assertEqual(state["winner_reason"], "last_finder_standing")
        self.assertEqual(state["players"]["p1"]["wins"], 1)
        self.assertIsNone(state["current_turn"])
        self.assertEqual(
            [event["type"] for event in events],
            ["things_in_rings:gave_up", "things_in_rings:game_over"],
        )
        self.assertEqual(ThingsInRingsGame.get_legal_actions(state, "p1"), ["play_again"])

    def test_all_gave_up_ends_the_round_without_a_winner(self):
        state = _play_state("agent", 3)
        state["players"]["p2"]["hand"] = []
        state["players"]["p3"]["hand"] = []

        events, error = ThingsInRingsGame.apply_action(state, "p1", {"type": "give_up"})

        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertIsNone(state["winner_player_id"])
        self.assertEqual(state["winner_reason"], "all_gave_up")

    def test_knower_and_closed_phases_cannot_give_up(self):
        state = _play_state("knower", 3)
        events, error = ThingsInRingsGame.apply_action(state, "p1", {"type": "give_up"})
        self.assertEqual(events, [])
        self.assertEqual(error, "cannot give up now")

        judging = _play_state("knower", 4)
        judging["phase"] = "judge"
        self.assertEqual(ThingsInRingsGame.get_legal_actions(judging, "p3"), [])
        events, error = ThingsInRingsGame.apply_action(judging, "p3", {"type": "give_up"})
        self.assertEqual(error, "cannot give up now")

        seeding = ThingsInRingsGame.init_game({"ring_count": 2, "ring_types": ["word", "attribute"]}, _players(3))
        seeding["rings"] = _fixed_rings()
        self.assertEqual(seeding["phase"], "seed_clues")
        self.assertEqual(ThingsInRingsGame.get_legal_actions(seeding, "p2"), [])

    def test_play_again_clears_the_give_up_flags(self):
        state = _play_state("agent", 3)
        ThingsInRingsGame.apply_action(state, "p2", {"type": "give_up"})
        ThingsInRingsGame.apply_action(state, "p3", {"type": "give_up"})
        self.assertTrue(state["game_over"])

        events, error = ThingsInRingsGame.apply_action(state, "p1", {"type": "play_again"})

        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(state["gave_up_order"], [])
        self.assertIsNone(state["last_give_up"])
        self.assertFalse(any(pdata.get("gave_up") for pdata in state["players"].values()))

    def test_view_reports_who_gave_up(self):
        state = _play_state("knower", 4)
        ThingsInRingsGame.apply_action(state, "p4", {"type": "give_up"})

        view = ThingsInRingsGame.get_public_view(state, "p4")
        self.assertTrue(view["you_gave_up"])
        self.assertEqual(view["your_hand"], [])
        self.assertEqual(view["last_give_up"]["player_id"], "p4")
        self.assertEqual(view["last_give_up"]["player_name"], "Player 4")
        self.assertEqual(
            {player["player_id"]: player["gave_up"] for player in view["players"]},
            {"p1": False, "p2": False, "p3": False, "p4": True},
        )
        self.assertFalse(ThingsInRingsGame.get_public_view(state, "p2")["you_gave_up"])

    def test_action_schema_accepts_a_bare_give_up(self):
        validator = Draft7Validator(THINGS_IN_RINGS_ACTION_SCHEMA)
        self.assertTrue(validator.is_valid({"type": "give_up"}))
        self.assertFalse(validator.is_valid({"type": "give_up", "confirm": True}))


if __name__ == "__main__":
    unittest.main()
