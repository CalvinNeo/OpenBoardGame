import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from game import word_decode
from game.word_decode import WordDecodeGame, _bot_hidden_picks, _card_path, _draw_card, _load_cards


def _players():
    return [
        {"player_id": "p1", "name": "P1", "seat": 0, "is_bot": False},
        {"player_id": "p2", "name": "P2", "seat": 1, "is_bot": False},
        {"player_id": "p3", "name": "P3", "seat": 2, "is_bot": False},
    ]


def _seated_players(count, is_bot=False):
    return [
        {"player_id": f"p{idx}", "name": f"P{idx}", "seat": idx - 1, "is_bot": is_bot}
        for idx in range(1, count + 1)
    ]


def _submit_all_hints(state):
    for pid in state["turn_order"]:
        events, error = WordDecodeGame.apply_action(state, pid, {"type": "submit_hints", "hints": ["中", "文"]})
        assert events == []
        assert error is None


class WordDecodeTimeoutTests(unittest.TestCase):
    def test_guess_timer_off_has_no_pending_timeout(self):
        state = WordDecodeGame.init_game({"guess_time_limit_sec": 0}, _players())
        _submit_all_hints(state)
        self.assertEqual(state["phase"], "guess")
        self.assertIsNone(state.get("pending_timeout"))
        self.assertIsNone(state.get("guess_deadline_ms"))

    def test_guess_timeout_auto_submits_incomplete_drafts(self):
        state = WordDecodeGame.init_game({"guess_time_limit_sec": 60}, _players())
        _submit_all_hints(state)
        self.assertEqual(state["phase"], "guess")
        pending = state.get("pending_timeout")
        self.assertIsInstance(pending, dict)
        self.assertEqual(pending.get("type"), "guess")

        targets_p1 = [pid for pid in state["turn_order"] if pid != "p1"]
        first_target = targets_p1[0]
        second_target = targets_p1[1]
        first_word = state["assignments"][first_target]

        events, error = WordDecodeGame.apply_action(
            state,
            "p1",
            {
                "type": "update_guess_draft",
                "base_guess": "",
                "hidden_guesses": [
                    {"target_player_id": first_target, "guess": first_word},
                ],
            },
        )
        self.assertEqual(events, [])
        self.assertIsNone(error)

        events, error = WordDecodeGame.apply_action(
            state,
            "p2",
            {
                "type": "submit_guesses",
                "base_guess": "wrong",
                "hidden_guesses": [
                    {"target_player_id": "p1", "guess": "wrong"},
                    {"target_player_id": "p3", "guess": "wrong"},
                ],
            },
        )
        self.assertEqual(events, [])
        self.assertIsNone(error)

        timeout_events = WordDecodeGame.resolve_guess_timeout(state, int(pending["at_ms"]) + 1)
        self.assertIsInstance(timeout_events, list)
        self.assertEqual(state["phase"], "round_end")

        p1_guesses = state["guesses"]["p1"]["hidden_guesses"]
        self.assertEqual(p1_guesses[first_target], first_word)
        self.assertEqual(p1_guesses[second_target], "")
        self.assertEqual(state["guesses"]["p3"]["base_guess"], "")
        self.assertEqual(state["guesses"]["p3"]["hidden_guesses"]["p1"], "")
        self.assertEqual(state["guesses"]["p3"]["hidden_guesses"]["p2"], "")

    def test_manual_submit_allows_incomplete_guesses(self):
        state = WordDecodeGame.init_game({"guess_time_limit_sec": 60}, _players())
        _submit_all_hints(state)
        self.assertEqual(state["phase"], "guess")

        events, error = WordDecodeGame.apply_action(
            state,
            "p1",
            {
                "type": "submit_guesses",
                "base_guess": "",
                "hidden_guesses": [],
            },
        )
        self.assertEqual(events, [])
        self.assertIsNone(error)
        self.assertIn("p1", state["guesses"])
        self.assertEqual(state["guesses"]["p1"]["base_guess"], "")
        self.assertEqual(state["guesses"]["p1"]["hidden_guesses"]["p2"], "")
        self.assertEqual(state["guesses"]["p1"]["hidden_guesses"]["p3"], "")

    def test_first_submitter_gets_extra_point_on_correct_base(self):
        state = WordDecodeGame.init_game({"guess_time_limit_sec": 60}, _players())
        _submit_all_hints(state)
        self.assertEqual(state["phase"], "guess")
        base_word = state["current_card"]["base"]

        events, error = WordDecodeGame.apply_action(
            state,
            "p1",
            {
                "type": "submit_guesses",
                "base_guess": base_word,
                "hidden_guesses": [],
            },
        )
        self.assertEqual(events, [])
        self.assertIsNone(error)

        for pid in ("p2", "p3"):
            events, error = WordDecodeGame.apply_action(
                state,
                pid,
                {
                    "type": "submit_guesses",
                    "base_guess": "",
                    "hidden_guesses": [],
                },
            )
            self.assertEqual(events, [])
            self.assertIsNone(error)

        self.assertEqual(state["phase"], "round_end")
        summary = state["round_summary"]
        self.assertEqual(summary["base_first_bonus_player"], "p1")
        self.assertEqual(summary["scores_delta"]["p1"], 4)


class WordDecodeDeckTests(unittest.TestCase):
    """随包题库的结构规则（词表层面的校验在 scripts/gen_word_decode_cards.py --check）。"""

    def setUp(self):
        with _card_path().open("r", encoding="utf-8") as handle:
            self.cards = json.load(handle)

    def test_shipped_deck_meets_structure_rules(self):
        is_char = word_decode._is_single_chinese_char
        self.assertGreaterEqual(len(self.cards), 300)
        bases = [card["base"] for card in self.cards]
        self.assertEqual(len(set(bases)), len(bases))
        for card in self.cards:
            base = card["base"]
            hidden = card["hidden"]
            hints = card["bot_hints"]
            with self.subTest(base=base):
                self.assertTrue(is_char(base))
                self.assertGreaterEqual(len(hidden), word_decode.MIN_HIDDEN_PER_CARD)
                self.assertEqual(len(set(hidden)), len(hidden))
                self.assertNotIn(base, hidden)
                for word in hidden:
                    self.assertTrue(is_char(word))
                self.assertEqual(set(hints), set(hidden))
                for word, word_hints in hints.items():
                    self.assertGreaterEqual(len(word_hints), 2)
                    self.assertEqual(len(set(word_hints)), len(word_hints))
                    self.assertNotIn(word, word_hints)
                    self.assertNotIn(base, word_hints)
                    for hint in word_hints:
                        self.assertTrue(is_char(hint))

    def test_every_card_has_at_least_eight_hidden_words(self):
        # 生成器保证每张卡至少 8 个隐藏字：6 人局每人一个之外还要有得挑
        for card in self.cards:
            with self.subTest(base=card["base"]):
                self.assertGreaterEqual(len(card["hidden"]), 8)

    def test_shipped_deck_has_no_known_bad_pairs(self):
        """曾经混进题库的行业简称、专名、敏感词（两种字序都算）不能再出现。"""
        bad_words = {
            "森工", "军令", "作战", "部队", "领导", "群众", "太监", "上海", "北京", "国庆",
            "法院", "和尚", "巫婆", "孕妇", "贩毒", "抽烟", "香烟", "股票", "征税", "借债",
        }
        seen = set()
        for card in self.cards:
            base = card["base"]
            for word in card["hidden"]:
                seen.add(base + word)
                seen.add(word + base)
            for word, word_hints in card["bot_hints"].items():
                for hint in word_hints:
                    seen.add(word + hint)
                    seen.add(hint + word)
        self.assertEqual(sorted(seen & bad_words), [])


class WordDecodeLoaderTests(unittest.TestCase):
    def test_loader_skips_cards_with_fewer_than_six_hidden_words(self):
        payload = [
            {"base": "甲", "hidden": ["乙", "丙", "丁", "戊", "己"], "bot_hints": {}},
            {"base": "乙", "hidden": ["甲", "丙", "丁", "戊", "己", "庚"], "bot_hints": {}},
        ]
        with tempfile.TemporaryDirectory() as tmpdir:
            path = Path(tmpdir) / "cards.json"
            path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            with mock.patch.object(word_decode, "_card_path", return_value=path):
                word_decode._CARD_CACHE = None
                self.addCleanup(setattr, word_decode, "_CARD_CACHE", None)
                cards = _load_cards()
        self.assertEqual([card["base"] for card in cards], ["乙"])


class WordDecodeCardBagTests(unittest.TestCase):
    def test_state_stores_index_bag_only(self):
        state = WordDecodeGame.init_game(None, _players())
        deck = _load_cards()
        self.assertNotIn("cards", state)
        bag = state["card_bag"]
        self.assertEqual(len(bag), len(deck))
        self.assertTrue(all(isinstance(entry, int) for entry in bag))
        self.assertEqual(state["card_index"], 1)
        self.assertEqual(state["current_card"], deck[bag[0]])

    def test_bag_deals_every_card_once_before_reshuffle(self):
        state = WordDecodeGame.init_game(None, _players())
        total = len(_load_cards())
        drawn = [state["current_card"]["base"]]
        for _ in range(total - 1):
            drawn.append(_draw_card(state)["base"])
        self.assertEqual(len(set(drawn)), total)
        self.assertEqual(state["card_index"], total)
        self.assertEqual(sorted(state["card_bag"]), list(range(total)))

        next_card = _draw_card(state)
        self.assertEqual(state["card_index"], 1)
        self.assertEqual(len(state["card_bag"]), total)
        self.assertTrue(word_decode._is_single_chinese_char(next_card["base"]))

    def test_legacy_dict_bag_and_deck_still_draw(self):
        deck = _load_cards()[:3]
        legacy_bag = [dict(card) for card in deck[:2]]
        state = {"cards": deck, "card_bag": legacy_bag, "card_index": 0}
        self.assertEqual(_draw_card(state)["base"], deck[0]["base"])
        self.assertEqual(_draw_card(state)["base"], deck[1]["base"])
        third = _draw_card(state)
        self.assertIn(third["base"], {card["base"] for card in deck})
        self.assertTrue(all(isinstance(entry, int) for entry in state["card_bag"]))
        self.assertEqual(len(state["card_bag"]), len(deck))

    def test_stale_bag_index_rebuilds_instead_of_crashing(self):
        state = {"card_bag": [999999], "card_index": 0}
        card = _draw_card(state)
        self.assertTrue(word_decode._is_single_chinese_char(card["base"]))
        self.assertTrue(all(isinstance(entry, int) for entry in state["card_bag"]))


class WordDecodeDealTests(unittest.TestCase):
    def test_six_players_get_distinct_hidden_words(self):
        state = WordDecodeGame.init_game(None, _seated_players(6))
        assignments = state["assignments"]
        card = state["current_card"]
        self.assertEqual(len(assignments), 6)
        self.assertEqual(len(set(assignments.values())), 6)
        for word in assignments.values():
            self.assertIn(word, card["hidden"])
            self.assertNotEqual(word, card["base"])


class WordDecodeBotGuessTests(unittest.TestCase):
    def _bot_guess_phase_state(self):
        state = WordDecodeGame.init_game(None, _seated_players(6, is_bot=True))
        for pid in state["turn_order"]:
            move = WordDecodeGame.bot_move(state, pid)
            events, error = WordDecodeGame.apply_action(state, pid, move)
            self.assertEqual(events, [])
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "guess")
        return state

    def test_bot_hidden_guesses_are_distinct_and_skip_own_word(self):
        state = self._bot_guess_phase_state()
        pool = set(state["current_card"]["hidden"])
        bases = {card["base"] for card in _load_cards()}
        own = state["assignments"]["p1"]
        targets = [pid for pid in state["turn_order"] if pid != "p1"]
        for _ in range(40):
            move = WordDecodeGame.bot_move(state, "p1")
            self.assertEqual(move["type"], "submit_guesses")
            self.assertIn(move["base_guess"], bases)
            guesses = {entry["target_player_id"]: entry["guess"] for entry in move["hidden_guesses"]}
            self.assertEqual(set(guesses), set(targets))
            values = list(guesses.values())
            self.assertEqual(len(set(values)), len(values))
            for value in values:
                self.assertIn(value, pool)
                self.assertNotEqual(value, own)

    def test_bot_hidden_picks_cover_small_and_empty_pools(self):
        self.assertEqual(_bot_hidden_picks(["甲"], 0), [])
        self.assertEqual(_bot_hidden_picks([], 3), ["", "", ""])
        picks = _bot_hidden_picks(["甲", "乙"], 5)
        self.assertEqual(len(picks), 5)
        self.assertTrue(set(picks) <= {"甲", "乙"})
        self.assertGreater(len(set(picks)), 1)


if __name__ == "__main__":
    unittest.main()
