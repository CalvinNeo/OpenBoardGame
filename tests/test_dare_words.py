import copy
import random
import unittest
from collections import Counter
from unittest.mock import patch

from game.dare_words import (
    BLOCKED_CHARACTERS,
    BOT_PATTERNS,
    BOT_PHRASES,
    BOT_PHRASES_LONG,
    COMMON_CHARACTERS,
    COMMON_CHARACTER_EXTRA_COPIES,
    DECK_CHARACTERS,
    DECK_SIZES,
    EXTRA_DECK_CHARACTERS,
    MIN_PHRASE_CHOICES,
    SHORT_DECK_CHARACTERS,
    DareWordsGame as Game,
    build_deck,
    validate_phrase,
)


def players(count=3):
    return [{"player_id": f"p{index}", "name": f"Player {index + 1}", "seat": index}
            for index in range(count)]


# setUp patches random.shuffle through the shared module object, so tests that
# need a real shuffle must restore the function captured at import time.
REAL_SHUFFLE = random.shuffle


def action(state, kind, **fields):
    return {"type": kind, "game_token": state["game_token"], "window_id": state["window_id"], **fields}


class DareWordsTests(unittest.TestCase):
    def setUp(self):
        patcher = patch("game.dare_words.random.shuffle", new=lambda sequence: None)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.state = Game.init_game({}, players(3))

    def play(self, player_id, kind, **fields):
        events, error = Game.apply_action(self.state, player_id, action(self.state, kind, **fields))
        self.assertIsNone(error, error)
        return events

    def reject(self, player_id, payload):
        before = copy.deepcopy(self.state)
        events, error = Game.apply_action(self.state, player_id, payload)
        self.assertTrue(error)
        self.assertEqual(events, [])
        self.assertEqual(before, self.state)
        return error

    def flip(self, times=1):
        for _ in range(times):
            flipper = self.state["flipper"]
            self.play(flipper, "flip")

    def vote_all(self, accept):
        claimer = self.state["claim"]["player_id"]
        for player_id in self.state["turn_order"]:
            if player_id == claimer:
                continue
            self.play(player_id, "vote", accept=accept)

    def next_round(self):
        for player_id in list(self.state["turn_order"]):
            if "next_round" in Game.get_legal_actions(self.state, player_id):
                self.play(player_id, "next_round")

    # --- setup -------------------------------------------------------------

    def test_player_counts_and_deck_sizes(self):
        for count in range(2, 9):
            with self.subTest(count=count):
                state = Game.init_game({}, players(count))
                self.assertEqual(len(state["deck"]), 100)
                self.assertEqual(state["flipper"], "p0")
                self.assertEqual(state["phase"], "flipping")
        for count in (0, 1, 9, 10):
            with self.subTest(count=count), self.assertRaises(ValueError):
                Game.init_game({}, players(count))
        short = Game.init_game({"deck_size": "short"}, players(2))
        self.assertEqual(len(short["deck"]), 60)
        self.assertEqual(short["config"], {"deck_size": "short", "min_chars": 3, "judge_mode": "vote"})
        self.assertEqual(short["min_chars"], 3)
        for deck_size in ("extended", "endless"):
            with self.subTest(deck_size=deck_size):
                state = Game.init_game({"deck_size": deck_size}, players(2))
                self.assertEqual(len(state["deck"]), DECK_SIZES[deck_size])
                self.assertEqual(state["config"]["deck_size"], deck_size)
                view = Game.get_public_view(state, "p0")
                self.assertEqual(view["deck_total"], None if deck_size == "endless" else 200)
        for minimum in MIN_PHRASE_CHOICES:
            with self.subTest(min_chars=minimum):
                state = Game.init_game({"min_chars": minimum}, players(2))
                self.assertEqual(state["min_chars"], minimum)
                self.assertEqual(state["config"], {"deck_size": "full", "min_chars": minimum,
                                                  "judge_mode": "vote"})
                self.assertEqual(Game.get_public_view(state, "p0")["min_chars"], minimum)
        for bad in (2, 6, "3", 3.0, None, True):
            with self.subTest(min_chars=bad), self.assertRaises(ValueError):
                Game.init_game({"min_chars": bad}, players(2))
        with self.assertRaises(ValueError):
            Game.init_game({"deck_size": "tiny"}, players(2))
        with self.assertRaises(ValueError):
            Game.init_game({"deck_size": "full", "extra": 1}, players(2))

    def test_deck_composition_supports_bot_vocabulary(self):
        counts = Counter(DECK_CHARACTERS)
        self.assertEqual(len(DECK_CHARACTERS), 100)
        self.assertEqual(len(SHORT_DECK_CHARACTERS), 60)
        short_counts = Counter(SHORT_DECK_CHARACTERS)
        self.assertTrue(all(short_counts[char] <= counts[char] for char in short_counts))
        for phrase in BOT_PHRASES:
            with self.subTest(phrase=phrase):
                self.assertGreaterEqual(len(phrase), 3)
                for char, needed in Counter(phrase).items():
                    self.assertGreaterEqual(counts[char], needed)
        for phrase in BOT_PHRASES_LONG:
            with self.subTest(phrase=phrase):
                self.assertGreaterEqual(len(phrase), 5)
                for char, needed in Counter(phrase).items():
                    self.assertGreaterEqual(counts[char], needed)
        # Every configurable minimum needs grammar a bot can actually fill, and
        # the raised minimums also need patterns that survive the short deck,
        # which carries no action characters at all.
        for minimum in MIN_PHRASE_CHOICES:
            with self.subTest(min_chars=minimum):
                self.assertTrue(any(len(pattern) >= minimum for pattern in BOT_PATTERNS))
        for minimum in (4, 5):
            with self.subTest(short_deck_min_chars=minimum):
                usable = [pattern for pattern in BOT_PATTERNS
                          if len(pattern) >= minimum and "verb" not in pattern
                          and all(len(slot) > 1 or short_counts[slot] >= 1 for slot in pattern)]
                self.assertTrue(usable)

    def test_expansion_pool_drops_the_blocked_characters(self):
        self.assertEqual(len(BLOCKED_CHARACTERS), 20)
        self.assertEqual(len(set(BLOCKED_CHARACTERS)), 20)
        for character in ("葡", "萄", "橙"):
            self.assertIn(character, BLOCKED_CHARACTERS)
        self.assertEqual(len(EXTRA_DECK_CHARACTERS), 180)
        self.assertEqual(len(set(EXTRA_DECK_CHARACTERS)), 180)
        self.assertTrue(set(EXTRA_DECK_CHARACTERS).isdisjoint(DECK_CHARACTERS))
        for pool in (DECK_CHARACTERS, SHORT_DECK_CHARACTERS, EXTRA_DECK_CHARACTERS, COMMON_CHARACTERS):
            self.assertTrue(set(pool).isdisjoint(BLOCKED_CHARACTERS))
        for character in EXTRA_DECK_CHARACTERS:
            with self.subTest(character=character):
                self.assertEqual(len(character), 1)
                self.assertTrue("\u4e00" <= character <= "\u9fff")

    def test_common_characters_come_from_the_dealt_pool(self):
        pool = set(DECK_CHARACTERS) | set(EXTRA_DECK_CHARACTERS)
        self.assertEqual(len(COMMON_CHARACTERS), len(set(COMMON_CHARACTERS)))
        self.assertTrue(set(COMMON_CHARACTERS) <= pool)
        self.assertGreaterEqual(COMMON_CHARACTER_EXTRA_COPIES, 2)

    def test_blocked_characters_never_reach_a_deck(self):
        blocked = set(BLOCKED_CHARACTERS)
        with patch("game.dare_words.random.shuffle", new=REAL_SHUFFLE):
            random.seed(20261217)
            for deck_size in DECK_SIZES:
                with self.subTest(deck_size=deck_size):
                    decks = [build_deck(deck_size) for _ in range(200)]
                    self.assertTrue(all(blocked.isdisjoint(deck) for deck in decks))

    def test_common_characters_draw_more_often_than_the_rest(self):
        # The fill pool repeats every common character, so over many decks a
        # common character is dealt several times as often as any other one.
        with patch("game.dare_words.random.shuffle", new=REAL_SHUFFLE):
            random.seed(20261217)
            decks = 400
            for deck_size in DECK_SIZES:
                with self.subTest(deck_size=deck_size):
                    source = SHORT_DECK_CHARACTERS if deck_size == "short" else DECK_CHARACTERS
                    source_counts = Counter(source)
                    guaranteed = {character for character, count in source_counts.items() if count > 1}
                    pool = set(source) | set(EXTRA_DECK_CHARACTERS)
                    common = set(COMMON_CHARACTERS) & pool - guaranteed
                    others = pool - guaranteed - set(COMMON_CHARACTERS)
                    dealt = Counter(character for _ in range(decks) for character in build_deck(deck_size))
                    common_average = sum(dealt[character] for character in common) / (decks * len(common))
                    other_average = sum(dealt[character] for character in others) / (decks * len(others))
                    self.assertGreater(common_average, 2.5 * other_average)

    def test_both_deck_sizes_draw_from_the_expanded_pool(self):
        for deck_size in DECK_SIZES:
            source = SHORT_DECK_CHARACTERS if deck_size == "short" else DECK_CHARACTERS
            with self.subTest(deck_size=deck_size):
                with patch("game.dare_words.random.shuffle", new=lambda sequence: sequence.reverse()):
                    deck = build_deck(deck_size)
                counts = Counter(deck)
                source_counts = Counter(source)
                self.assertEqual(len(deck), DECK_SIZES[deck_size])
                allowed = Counter(source + EXTRA_DECK_CHARACTERS)
                for character in COMMON_CHARACTERS:
                    if character in allowed:
                        allowed[character] += COMMON_CHARACTER_EXTRA_COPIES
                self.assertFalse(counts - allowed)
                self.assertTrue(counts.keys() <= set(source) | set(EXTRA_DECK_CHARACTERS))
                for character, count in source_counts.items():
                    if count > 1:
                        self.assertEqual(counts[character], count)
                extra = [character for character in deck if character in EXTRA_DECK_CHARACTERS]
                common_count = sum(count for count in source_counts.values() if count > 1)
                self.assertEqual(len(extra), DECK_SIZES[deck_size] - common_count)

    def test_extended_deck_runs_out_after_exactly_200_flips(self):
        self.state = Game.init_game({"deck_size": "extended"}, players(3))
        self.flip(199)
        self.assertEqual(len(self.state["deck"]), 1)
        self.assertNotIn("finish_game", Game.get_legal_actions(self.state, "p0"))
        self.flip()
        self.assertEqual(self.state["deck"], [])
        self.assertEqual(len(self.state["row"]), 200)
        self.assertNotIn("flip", Game.get_legal_actions(self.state, self.state["flipper"]))
        self.assertEqual(Game.deserialize(Game.serialize(self.state)), self.state)
        self.play("p1", "finish_game")
        self.assertTrue(self.state["game_over"])

    def test_endless_refills_without_losing_cards_scores_or_turns(self):
        self.state = Game.init_game({"deck_size": "endless"}, players(3))
        self.flip(3)
        self.play("p0", "claim", phrase="的的了")
        self.vote_all(True)
        self.assertEqual(self.state["phase"], "reveal")
        self.assertNotIn("finish_game", Game.get_legal_actions(self.state, "p1"))
        self.next_round()
        self.flip(96)
        phrase = "".join(card["char"] for card in self.state["row"][:3])
        self.play("p0", "claim", phrase=phrase)
        self.vote_all(False)
        self.next_round()
        self.assertNotIn("claim", Game.get_legal_actions(self.state, "p0"))
        for boundary in (100, 200, 300):
            self.flip(boundary - self.state["flips"])
            self.assertFalse(self.state["game_over"])
            self.assertEqual(self.state["phase"], "flipping")
            self.assertEqual(len(self.state["deck"]), 100)
            self.assertEqual(len(self.state["initial_deck"]), boundary + 100)
            self.assertEqual(len(self.state["row"]), boundary - 3)
            self.assertEqual(self.state["players"]["p0"]["score"], 3)
            self.assertEqual(self.state["flipper"], f"p{boundary % 3}")
            self.assertIn("claim", Game.get_legal_actions(self.state, "p0"))
            self.assertEqual(Game.deserialize(Game.serialize(self.state)), self.state)
        self.flip()
        self.assertEqual(Game.deserialize(Game.serialize(self.state)), self.state)
        self.assertEqual(len({card["card_id"] for card in self.state["row"]}), 298)

    def test_endless_can_finish_manually_and_restart_with_same_config(self):
        self.state = Game.init_game({"deck_size": "endless", "min_chars": 5}, players(3))
        self.assertIn("finish_game", Game.get_legal_actions(self.state, "p2"))
        self.flip(5)
        self.play("p0", "claim", phrase="的的了了不")
        self.assertNotIn("finish_game", Game.get_legal_actions(self.state, "p2"))
        self.vote_all(True)
        self.assertEqual(self.state["phase"], "reveal")
        self.assertFalse(self.state["game_over"])
        self.next_round()
        self.play("p2", "finish_game")
        self.assertEqual(self.state["winner"], ["p0"])
        self.assertEqual(Game.deserialize(Game.serialize(self.state)), self.state)
        self.play("p0", "play_again")
        self.assertEqual(self.state["config"], {"deck_size": "endless", "min_chars": 5,
                                                "judge_mode": "vote"})
        self.assertEqual(self.state["flips"], 0)
        self.assertEqual(len(self.state["initial_deck"]), 100)
        self.assertEqual(self.state["players"]["p0"]["score"], 0)

    def test_endless_bot_does_not_finish_on_behalf_of_humans(self):
        self.state = Game.init_game({"deck_size": "endless"}, players(3))
        self.assertIsNone(Game.bot_move(self.state, "p1"))
        self.assertEqual(Game.bot_move(self.state, "p0")["type"], "flip")

    # --- flipping ----------------------------------------------------------

    def test_flip_rotates_and_grows_the_row(self):
        self.assertEqual(self.state["flipper"], "p0")
        self.play("p0", "flip")
        self.assertEqual([card["char"] for card in self.state["row"]], ["的"])
        self.assertEqual(self.state["flipper"], "p1")
        self.play("p1", "flip")
        self.play("p2", "flip")
        self.assertEqual([card["char"] for card in self.state["row"]], ["的", "的", "了"])
        self.assertEqual(self.state["flipper"], "p0")
        self.assertEqual(self.state["flips"], 3)
        self.assertEqual(len(self.state["deck"]), 97)

    def test_only_the_flipper_may_flip(self):
        self.assertEqual(Game.get_legal_actions(self.state, "p1"), [])
        self.assertIn("flip", Game.get_legal_actions(self.state, "p0"))
        self.reject("p1", action(self.state, "flip"))

    def test_stale_window_is_rejected(self):
        stale = action(self.state, "flip")
        self.play("p0", "flip")
        self.assertEqual(Game.apply_action(self.state, "p1", stale)[1],
                         "This action belongs to an old game or round.")

    # --- claiming ----------------------------------------------------------

    def test_claim_requires_three_characters_from_the_table(self):
        self.flip(3)  # 的 的 了
        self.assertEqual([card["char"] for card in self.state["row"]], ["的", "的", "了"])
        self.assertIn("claim", Game.get_legal_actions(self.state, "p0"))
        self.assertEqual(self.reject("p0", action(self.state, "claim", phrase="的的")),
                         "至少要用 3 个字。")
        self.assertIn("不在桌面上", self.reject("p0", action(self.state, "claim", phrase="的天上")))
        self.assertIn("不够用", self.reject("p0", action(self.state, "claim", phrase="的的的")))
        self.assertEqual(self.reject("p0", action(self.state, "claim", phrase="的,了")),
                         "只能用汉字，不能加标点、字母或数字。")
        self.assertEqual(self.reject("p0", action(self.state, "claim", phrase="的a了")),
                         "只能用汉字，不能加标点、字母或数字。")
        self.assertEqual(self.state["phase"], "flipping")

    def test_successful_claim_moves_to_voting(self):
        self.flip(3)
        self.play("p1", "claim", phrase=" 的 了 的 ")
        self.assertEqual(self.state["phase"], "voting")
        self.assertEqual(self.state["claim"]["phrase"], "的了的")
        self.assertEqual(len(self.state["claim"]["card_ids"]), 3)
        self.assertEqual(self.state["claim"]["votes"], {})
        self.assertEqual(Game.get_legal_actions(self.state, "p1"), [])
        self.assertEqual(Game.get_legal_actions(self.state, "p0"), ["vote"])

    def test_claim_hidden_until_three_cards_are_on_the_table(self):
        self.assertEqual(Game.get_legal_actions(self.state, "p1"), [])
        self.flip(2)
        self.assertEqual(self.state["flipper"], "p2")
        self.assertEqual(Game.get_legal_actions(self.state, "p2"), ["flip"])
        self.assertEqual(Game.get_legal_actions(self.state, "p0"), [])
        self.flip(1)
        self.assertEqual(self.state["flipper"], "p0")
        self.assertEqual(Game.get_legal_actions(self.state, "p0"), ["flip", "claim"])
        self.assertEqual(Game.get_legal_actions(self.state, "p1"), ["claim"])

    def test_duplicate_cards_are_consumed_once_each(self):
        self.flip(3)
        self.assertIsNotNone(validate_phrase(self.state, "的的")[1])
        self.assertIsNotNone(validate_phrase(self.state, "的的的")[1])
        card_ids, error = validate_phrase(self.state, "的了的")
        self.assertIsNone(error)
        self.assertEqual(len(set(card_ids)), 3)

    def test_min_chars_option_gates_every_claim(self):
        for minimum in (4, 5):
            with self.subTest(min_chars=minimum):
                state = Game.init_game({"min_chars": minimum}, players(3))
                for _ in range(minimum - 1):
                    Game.apply_action(state, state["flipper"], action(state, "flip"))
                self.assertEqual(len(state["row"]), minimum - 1)
                self.assertNotIn("claim", Game.get_legal_actions(state, "p0"))
                Game.apply_action(state, state["flipper"], action(state, "flip"))
                self.assertIn("claim", Game.get_legal_actions(state, "p0"))
                short_phrase = "".join(card["char"] for card in state["row"][:minimum - 1])
                before = copy.deepcopy(state)
                events, error = Game.apply_action(state, "p0", action(state, "claim", phrase=short_phrase))
                self.assertEqual(events, [])
                self.assertEqual(error, f"至少要用 {minimum} 个字。")
                self.assertEqual(before, state)
                phrase = "".join(card["char"] for card in state["row"][:minimum])
                events, error = Game.apply_action(state, "p0", action(state, "claim", phrase=phrase))
                self.assertIsNone(error, error)
                self.assertEqual(state["phase"], "voting")
                self.assertEqual(len(state["claim"]["card_ids"]), minimum)

    def test_the_ending_threshold_follows_the_configured_minimum(self):
        # Both games end the round with three cards left on an empty deck, but
        # only the four character game can no longer form a legal phrase.
        for minimum, flips, phrase, over in ((3, 6, "的的了", False), (4, 7, "的的了了", True)):
            with self.subTest(min_chars=minimum):
                state = Game.init_game({"min_chars": minimum}, players(2))
                for _ in range(flips):
                    Game.apply_action(state, state["flipper"], action(state, "flip"))
                state["deck"] = []
                Game.apply_action(state, "p0", action(state, "claim", phrase=phrase))
                Game.apply_action(state, "p1", action(state, "vote", accept=True))
                self.assertEqual(len(state["row"]), 3)
                self.assertEqual(state["game_over"], over)
                self.assertEqual(state["phase"], "game_over" if over else "reveal")

    # --- voting ------------------------------------------------------------

    def test_majority_accept_awards_the_used_cards(self):
        self.flip(3)
        row_before = len(self.state["row"])
        self.play("p0", "claim", phrase="的了的")
        self.play("p1", "vote", accept=True)
        self.assertEqual(self.state["phase"], "voting")
        self.play("p2", "vote", accept=True)
        self.assertEqual(self.state["phase"], "reveal")
        self.assertEqual(self.state["players"]["p0"]["score"], 3)
        self.assertEqual(len(self.state["row"]), row_before - 3)
        result = self.state["last_result"]
        self.assertTrue(result["accepted"])
        self.assertEqual(result["accepts"], ["p1", "p2"])
        self.assertEqual(result["cards"], 3)
        self.assertEqual(self.state["history"], [result])

    def test_rejection_keeps_cards_and_blocks_the_claimer(self):
        self.flip(3)
        row_before = len(self.state["row"])
        self.play("p0", "claim", phrase="的了的")
        self.play("p1", "vote", accept=False)
        self.play("p2", "vote", accept=False)
        self.assertEqual(self.state["phase"], "reveal")
        self.assertEqual(self.state["players"]["p0"]["score"], 0)
        self.assertEqual(len(self.state["row"]), row_before)
        self.assertNotIn("claim", Game.get_legal_actions(self.state, "p0"))
        self.next_round()
        self.assertEqual(self.state["phase"], "flipping")
        self.assertNotIn("claim", Game.get_legal_actions(self.state, "p0"))
        self.flip(1)
        self.assertIn("claim", Game.get_legal_actions(self.state, "p0"))

    def test_tie_is_a_rejection(self):
        state = Game.init_game({}, players(5))
        for _ in range(3):
            Game.apply_action(state, state["flipper"], action(state, "flip"))
        Game.apply_action(state, "p0", action(state, "claim", phrase="的了的"))
        for player_id, accept in (("p1", True), ("p2", False), ("p3", True), ("p4", False)):
            Game.apply_action(state, player_id, action(state, "vote", accept=accept))
        self.assertEqual(state["phase"], "reveal")
        self.assertFalse(state["last_result"]["accepted"])
        self.assertEqual(state["players"]["p0"]["score"], 0)
        self.assertEqual(len(state["row"]), 3)

    def test_votes_share_one_window(self):
        self.flip(3)
        self.play("p0", "claim", phrase="的了的")
        window = self.state["window_id"]
        self.play("p1", "vote", accept=True)
        self.assertEqual(self.state["window_id"], window)
        self.play("p2", "vote", accept=True)
        self.assertEqual(self.state["window_id"], window + 1)

    def test_players_cannot_vote_twice_or_vote_for_themselves(self):
        self.flip(3)
        self.play("p0", "claim", phrase="的了的")
        self.play("p1", "vote", accept=True)
        self.assertEqual(Game.get_legal_actions(self.state, "p1"), [])
        self.reject("p1", action(self.state, "vote", accept=False))
        self.assertEqual(Game.get_legal_actions(self.state, "p0"), [])

    # --- reveal and end ----------------------------------------------------

    def test_next_round_needs_every_player(self):
        self.flip(3)
        self.play("p0", "claim", phrase="的了的")
        self.vote_all(True)
        self.assertEqual(self.state["phase"], "reveal")
        self.play("p0", "next_round")
        self.assertEqual(self.state["phase"], "reveal")
        self.assertEqual(self.state["ready"], ["p0"])
        self.play("p1", "next_round")
        self.play("p2", "next_round")
        self.assertEqual(self.state["phase"], "flipping")
        self.assertEqual(self.state["round"], 2)
        self.assertEqual(self.state["ready"], [])

    def test_game_ends_when_the_table_cannot_grow(self):
        self.state["deck"] = []
        self.state["row"] = []
        self.state["flips"] = 100
        self.state["next_card_id"] = 101
        self.assertIn("finish_game", Game.get_legal_actions(self.state, "p0"))
        self.play("p1", "finish_game")
        self.assertTrue(self.state["game_over"])
        self.assertEqual(self.state["phase"], "game_over")
        self.assertEqual(self.state["winner"], ["p0", "p1", "p2"])
        self.assertEqual(Game.get_legal_actions(self.state, "p0"), ["play_again"])

    def test_play_again_keeps_config_and_resets_scores(self):
        state = Game.init_game({"deck_size": "short", "min_chars": 5}, players(3))
        state["deck"] = []
        state["row"] = []
        Game.apply_action(state, "p0", action(state, "finish_game"))
        Game.apply_action(state, "p0", action(state, "play_again"))
        self.assertFalse(state["game_over"])
        self.assertEqual(state["config"], {"deck_size": "short", "min_chars": 5, "judge_mode": "vote"})
        self.assertEqual(state["min_chars"], 5)
        self.assertEqual(Game.get_public_view(state, "p0")["min_chars"], 5)
        self.assertEqual(len(state["deck"]), 60)
        self.assertEqual([player["score"] for player in state["players"].values()], [0, 0, 0])
        self.assertEqual(state["phase"], "flipping")

    # --- views -------------------------------------------------------------

    def test_view_hides_votes_until_resolution(self):
        self.flip(3)
        self.play("p0", "claim", phrase="的了的")
        self.play("p1", "vote", accept=True)
        view = Game.get_public_view(self.state, "p2")
        self.assertEqual(view["claim"]["votes_cast"], 1)
        self.assertEqual(view["claim"]["votes_needed"], 2)
        self.assertIsNone(view["claim"]["your_vote"])
        self.assertNotIn("votes", view["claim"])
        own = Game.get_public_view(self.state, "p1")
        self.assertTrue(own["claim"]["your_vote"])
        self.play("p2", "vote", accept=False)
        resolved = Game.get_public_view(self.state, "p0")
        self.assertIsNone(resolved["claim"])
        self.assertEqual(resolved["last_result"]["votes"], {"p1": True, "p2": False})

    def test_view_reports_row_deck_and_players(self):
        self.flip(2)
        view = Game.get_public_view(self.state, "p1")
        self.assertEqual(len(view["row"]), 2)
        self.assertEqual(view["deck_remaining"], 98)
        self.assertEqual(view["deck_total"], 100)
        self.assertEqual(view["flipper"], "p2")
        self.assertEqual(view["min_chars"], 3)
        self.assertEqual([player["player_id"] for player in view["players"]], ["p0", "p1", "p2"])
        self.assertTrue(next(player for player in view["players"] if player["player_id"] == "p1")["is_you"])
        self.assertTrue(next(player for player in view["players"] if player["player_id"] == "p2")["is_flipper"])

    # --- bots --------------------------------------------------------------

    def test_bot_moves_are_legal_and_in_vocabulary(self):
        state = Game.init_game({}, [
            {"player_id": f"p{index}", "name": f"Bot {index}", "seat": index, "is_bot": True}
            for index in range(3)
        ])
        for _ in range(400):
            if state["game_over"]:
                break
            moved = False
            for player_id in state["turn_order"]:
                move = Game.bot_move(state, player_id)
                if not move:
                    continue
                self.assertIn(move["type"], Game.get_legal_actions(state, player_id))
                payload = {key: value for key, value in move.items() if key != "delay_ms"}
                if payload["type"] == "claim":
                    self.assertIsNone(validate_phrase(state, payload["phrase"])[1])
                events, error = Game.apply_action(state, player_id, payload)
                self.assertIsNone(error, error)
                moved = True
                break
            self.assertTrue(moved, "bots stalled")
        self.assertTrue(state["game_over"])
        self.assertTrue(state["winner"])
        self.assertTrue(all(len(entry["phrase"]) >= 3 for entry in state["history"]))

    def test_bots_keep_claiming_with_a_longer_minimum(self):
        for minimum in (4, 5):
            for deck_size in ("full", "short", "extended"):
                with self.subTest(min_chars=minimum, deck_size=deck_size):
                    state = Game.init_game({"deck_size": deck_size, "min_chars": minimum}, [
                        {"player_id": f"p{index}", "name": f"Bot {index}", "seat": index, "is_bot": True}
                        for index in range(3)
                    ])
                    for _ in range(1500):
                        if state["game_over"]:
                            break
                        moved = False
                        for player_id in state["turn_order"]:
                            move = Game.bot_move(state, player_id)
                            if not move:
                                continue
                            payload = {key: value for key, value in move.items() if key != "delay_ms"}
                            self.assertIn(payload["type"], Game.get_legal_actions(state, player_id))
                            if payload["type"] == "claim":
                                self.assertGreaterEqual(len(payload["phrase"]), minimum)
                                self.assertIsNone(validate_phrase(state, payload["phrase"])[1])
                            events, error = Game.apply_action(state, player_id, payload)
                            self.assertIsNone(error, error)
                            moved = True
                            break
                        self.assertTrue(moved, "bots stalled")
                    self.assertTrue(state["game_over"])
                    self.assertTrue(state["winner"])
                    self.assertTrue(state["history"], "bots never claimed a phrase")
                    self.assertTrue(all(len(entry["phrase"]) >= minimum for entry in state["history"]))

    def test_bot_does_not_answer_after_the_game(self):
        self.state["deck"] = []
        self.state["row"] = []
        self.play("p0", "finish_game")
        self.assertIsNone(Game.bot_move(self.state, "p0"))

    # --- saves -------------------------------------------------------------

    def test_expanded_deck_claims_and_saves_roundtrip(self):
        for deck_size in DECK_SIZES:
            with self.subTest(deck_size=deck_size):
                with patch("game.dare_words.random.shuffle", new=lambda sequence: sequence.reverse()):
                    self.state = Game.init_game({"deck_size": deck_size}, players(3))
                self.flip(3)
                phrase = "".join(card["char"] for card in self.state["row"])
                self.assertTrue(set(phrase) <= set(EXTRA_DECK_CHARACTERS))
                self.play("p0", "claim", phrase=phrase)
                self.vote_all(True)
                self.assertEqual(self.state["players"]["p0"]["score"], 3)
                self.next_round()
                self.assertEqual(Game.deserialize(Game.serialize(self.state)), self.state)
                self.assertNotIn("initial_deck", Game.get_public_view(self.state, "p0"))
                payload = Game.serialize(self.state)
                payload.pop("initial_deck")
                with self.assertRaises(ValueError):
                    Game.deserialize(payload)

    def test_legacy_fixed_deck_saves_still_load(self):
        for deck_size, source in (("full", DECK_CHARACTERS), ("short", SHORT_DECK_CHARACTERS)):
            with self.subTest(deck_size=deck_size):
                state = Game.init_game({"deck_size": deck_size}, players(3))
                state.pop("initial_deck")
                self.assertEqual(state["deck"], list(source))
                Game.apply_action(state, "p0", action(state, "flip"))
                self.assertEqual(Game.deserialize(Game.serialize(state)), state)
                state["deck"][0] = EXTRA_DECK_CHARACTERS[0]
                with self.assertRaises(ValueError):
                    Game.deserialize(state)

    def test_initial_deck_rejects_invalid_pool_contents(self):
        for replacement in ("A", "\u9fff", "字词", None, "的"):
            with self.subTest(replacement=replacement):
                payload = Game.serialize(self.state)
                payload["initial_deck"][-1] = replacement
                payload["deck"][-1] = replacement
                with self.assertRaises(ValueError):
                    Game.deserialize(payload)

    def test_initial_deck_requires_the_common_repeated_characters(self):
        for deck_size in DECK_SIZES:
            with self.subTest(deck_size=deck_size):
                payload = Game.init_game({"deck_size": deck_size}, players(3))
                payload["initial_deck"][0] = EXTRA_DECK_CHARACTERS[0]
                payload["deck"][0] = EXTRA_DECK_CHARACTERS[0]
                with self.assertRaises(ValueError):
                    Game.deserialize(payload)

    def test_saves_carrying_removed_characters_still_load(self):
        # A deck built before the blocked characters were dropped must keep
        # loading, while a character that never belonged to the pool is refused.
        payload = Game.serialize(self.state)
        index = next(i for i, character in enumerate(payload["deck"]) if character == "太")
        for key in ("initial_deck", "deck"):
            payload[key][index] = BLOCKED_CHARACTERS[0]
        self.assertEqual(Game.deserialize(payload), payload)
        for key in ("initial_deck", "deck"):
            payload[key][index] = "龘"
        with self.assertRaises(ValueError):
            Game.deserialize(payload)

    def test_endless_saves_reject_invalid_refill_counts_and_contents(self):
        self.state = Game.init_game({"deck_size": "endless"}, players(3))
        self.flip(100)
        for mutate in (
            lambda payload: payload.update(flips=99, next_card_id=100),
            lambda payload: payload["initial_deck"].pop(),
            lambda payload: payload["initial_deck"].__setitem__(100, "龘"),
            lambda payload: payload["deck"].pop(),
            lambda payload: payload.pop("initial_deck"),
        ):
            with self.subTest(mutate=mutate):
                payload = Game.serialize(self.state)
                mutate(payload)
                with self.assertRaises(ValueError):
                    Game.deserialize(payload)

    def test_save_roundtrip_and_tamper_checks(self):
        self.flip(4)
        self.play("p0", "claim", phrase="的了的")
        self.vote_all(True)
        self.next_round()
        self.flip(1)
        blob = Game.serialize(self.state)
        restored = Game.deserialize(blob)
        self.assertEqual(restored, self.state)

        for mutate in (
            lambda payload: payload.update(deck=payload["deck"][:-1]),
            lambda payload: payload.update(initial_deck=payload["initial_deck"][:-1]),
            lambda payload: payload.update(initial_deck=None),
            lambda payload: payload.update(row=payload["row"] + [{"card_id": 99, "char": "龙"}]),
            lambda payload: payload["players"]["p0"].update(score=payload["players"]["p0"]["score"] + 1),
            lambda payload: payload.update(phase="voting"),
            lambda payload: payload.update(next_card_id=payload["next_card_id"] + 1),
            lambda payload: payload.update(winner=["p0"]),
        ):
            with self.subTest(mutate=mutate):
                payload = copy.deepcopy(blob)
                mutate(payload)
                with self.assertRaises(ValueError):
                    Game.deserialize(payload)

    def test_save_roundtrip_keeps_the_phrase_minimum(self):
        state = Game.init_game({"deck_size": "short", "min_chars": 5}, players(3))
        for _ in range(5):
            Game.apply_action(state, state["flipper"], action(state, "flip"))
        blob = Game.serialize(state)
        restored = Game.deserialize(blob)
        self.assertEqual(restored, state)
        self.assertEqual(restored["min_chars"], 5)
        self.assertEqual(Game.get_public_view(restored, "p0")["min_chars"], 5)

        payload = copy.deepcopy(blob)
        payload["min_chars"] = 3
        with self.assertRaises(ValueError):
            Game.deserialize(payload)

        payload = copy.deepcopy(blob)
        payload["config"] = {"deck_size": "short", "min_chars": 4}
        with self.assertRaises(ValueError):
            Game.deserialize(payload)

        # Saves written before the option existed carry neither key.
        legacy = copy.deepcopy(blob)
        legacy["config"] = {"deck_size": "short"}
        legacy.pop("min_chars")
        self.assertEqual(Game.deserialize(legacy)["min_chars"], 3)

    def test_deserialize_rejects_foreign_payloads(self):
        with self.assertRaises(ValueError):
            Game.deserialize({"game_id": "word_sync", "version": 1})
        with self.assertRaises(ValueError):
            Game.deserialize({})


class DareWordsAgentJudgeTests(unittest.TestCase):
    """Judge mode: the other players vote, or the room's Agent decides."""

    def setUp(self):
        patcher = patch("game.dare_words.random.shuffle", new=lambda sequence: None)
        patcher.start()
        self.addCleanup(patcher.stop)

    def agent_state(self, flips=3, **config):
        state = Game.init_game({"judge_mode": "agent", **config}, players(3))
        for _ in range(flips):
            Game.apply_action(state, state["flipper"], action(state, "flip"))
        return state

    def claim(self, state, player_id="p0", phrase="的了的"):
        events, error = Game.apply_action(state, player_id, action(state, "claim", phrase=phrase))
        self.assertIsNone(error, error)
        return events

    def test_judge_mode_defaults_to_vote_and_is_validated(self):
        default = Game.init_game({}, players(2))
        self.assertEqual(default["judge_mode"], "vote")
        self.assertEqual(default["config"]["judge_mode"], "vote")
        agent = Game.init_game({"judge_mode": "agent"}, players(2))
        self.assertEqual(agent["judge_mode"], "agent")
        self.assertEqual(agent["config"],
                         {"deck_size": "full", "min_chars": 3, "judge_mode": "agent"})
        for bad in ("crowd", True, 1, None):
            with self.subTest(judge_mode=bad), self.assertRaises(ValueError):
                Game.init_game({"judge_mode": bad}, players(2))

    def test_agent_mode_sends_the_claim_to_the_agent_instead_of_a_vote(self):
        hooks = Game.SERVER_HOOKS
        self.assertEqual([role.name for role in hooks.agent_roles], ["judge"])
        self.assertTrue(hooks.agent_roles[0].required)
        self.assertFalse(hooks.agent_roles[0].removable)

        state = self.agent_state()
        self.assertIsNone(hooks.agent_request(state, []))
        self.claim(state)
        self.assertEqual(state["phase"], "judging")
        self.assertEqual(state["claim"]["votes"], {})
        for player_id in state["turn_order"]:
            self.assertEqual(Game.get_legal_actions(state, player_id), [])
        self.assertIsNone(Game.bot_move(state, "p1"))
        events, error = Game.apply_action(state, "p1", action(state, "vote", accept=True))
        self.assertEqual(events, [])
        self.assertEqual(error, "Action unavailable right now.")

        request = hooks.agent_request(state, [])
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "judge")
        self.assertEqual(request.context["phrase"], "的了的")
        self.assertEqual(request.context["min_chars"], 3)
        self.assertIn(state["game_token"], request.key)

    def test_agent_rules_define_the_acceptance_boundary(self):
        hooks = Game.SERVER_HOOKS
        for snippet in ("正常句子", "搭配自然、意思明确", "语法骨架成立不等于成立",
                        "拿不准时倾向于成立", "你说旧车好慢", "鸟在肉里",
                        "previous_verdicts", "「成立：」", "「不成立：」"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, hooks.agent_rules)
        self.assertNotIn("拿不准时判不成立", hooks.agent_rules)
        self.assertIn("成立的汉语", hooks.agent_roles[0].responsibility)

    def test_agent_rules_allow_ellipsis_and_reject_names_and_noun_lists(self):
        hooks = Game.SERVER_HOOKS
        rules = hooks.agent_rules
        # Spoken-style ellipsis and colloquial wording are accepted.
        for snippet in ("口语省略", "省略主语、谓语", "在好好说话", "他想在高三",
                        "成分省略、口语语序也不等于不成立", "口语说法", "你姐话是多"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, rules)
        self.assertNotIn("结构完整", rules)
        self.assertNotIn("成分残缺", rules)
        # Bare noun lists are rejected unless they are a fixed expression.
        for snippet in ("简单堆叠名词", "小鸟和我妹", "云和月和风", "固定用法", "风花雪月"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, rules)
        # Invented personal names are rejected, including 老/小 + 姓. Only a
        # combination that is an ordinary word in its own right is fine.
        for snippet in ("生搬人名", "路温是在好好说话", "老王", "小王", "小马", "老虎"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, rules)
        self.assertNotIn("不算生搬", rules)
        # Bots must not claim a phrase the judge would reject as a made-up name.
        self.assertFalse(any("老王" in phrase for phrase in BOT_PHRASES + BOT_PHRASES_LONG))
        self.assertIn("允许合理省略主语或谓语", hooks.agent_roles[0].responsibility)

        state = self.agent_state()
        self.claim(state)
        request = hooks.agent_request(state, [])
        self.assertIn("省略主语或谓语", request.prompt)
        self.assertIn("口语语序", request.prompt)

    def test_agent_request_carries_previous_verdicts_for_consistency(self):
        hooks = Game.SERVER_HOOKS
        state = self.agent_state(flips=6)
        self.claim(state)
        first = hooks.agent_request(state, [])
        self.assertEqual(first.context["previous_verdicts"], [])
        hooks.agent_apply(state, first, {"valid": True, "reason": "成立：结构固定。"})
        self.assertEqual([(entry["phrase"], entry["accepted"]) for entry in state["history"]],
                         [("的了的", True)])

        # The next claim in the same game sees the earlier verdict as precedent.
        for player_id in state["turn_order"]:
            Game.apply_action(state, player_id, action(state, "next_round"))
        self.assertEqual(state["phase"], "flipping")
        phrase = "".join(card["char"] for card in state["row"][:3])
        events, error = Game.apply_action(state, "p1", action(state, "claim", phrase=phrase))
        self.assertIsNone(error, error)
        second = hooks.agent_request(state, [])
        self.assertEqual(second.context["phrase"], phrase)
        self.assertEqual(second.context["previous_verdicts"],
                         [{"phrase": "的了的", "valid": True}])

    def test_previous_verdicts_are_capped_and_agent_only(self):
        hooks = Game.SERVER_HOOKS
        state = self.agent_state()
        state["history"] = [
            {"phrase": f"词{index}", "accepted": index % 2 == 0, "judge": "agent"}
            for index in range(10)
        ] + [
            {"phrase": "投票词", "accepted": True, "judge": "vote"},
            {"phrase": "", "accepted": False, "judge": "agent", "ended": True},
        ]
        self.claim(state)
        request = hooks.agent_request(state, [])
        self.assertEqual(request.context["previous_verdicts"],
                         [{"phrase": f"词{index}", "valid": index % 2 == 0}
                          for index in range(2, 10)])

    def test_phrase_and_precedents_travel_as_data(self):
        from game.agent_runtime import build_messages

        hooks = Game.SERVER_HOOKS
        state = self.agent_state()
        self.claim(state)
        request = hooks.agent_request(state, [])
        messages = build_messages(hooks.agent_roles[0], hooks.agent_rules, request)
        system, user = messages[0]["content"], messages[1]["content"]
        self.assertIn("成立的汉语", system)
        self.assertIn("正常句子", system)
        self.assertNotIn("的了的", system)
        self.assertNotIn("的了的", request.prompt)
        self.assertIn("的了的", user)
        self.assertIn("previous_verdicts", user)

    def test_agent_verdict_settles_the_claim(self):
        hooks = Game.SERVER_HOOKS
        state = self.agent_state()
        self.claim(state)
        request = hooks.agent_request(state, [])
        row_before = len(state["row"])
        events = hooks.agent_apply(state, request, {"valid": True, "reason": "读得通的短语。"})
        self.assertEqual([event["type"] for event in events], ["dare_words:judged"])
        self.assertEqual(state["phase"], "reveal")
        self.assertEqual(state["players"]["p0"]["score"], 3)
        self.assertEqual(len(state["row"]), row_before - 3)
        result = state["last_result"]
        self.assertTrue(result["accepted"])
        self.assertEqual(result["judge"], "agent")
        self.assertEqual(result["reason"], "读得通的短语。")
        self.assertEqual(result["votes"], {})
        self.assertIsNone(hooks.agent_request(state, []))

        state = self.agent_state()
        self.claim(state, player_id="p1")
        request = hooks.agent_request(state, [])
        hooks.agent_apply(state, request, {"valid": False, "reason": "只是把字凑在一起。"})
        self.assertEqual(state["phase"], "reveal")
        self.assertEqual(state["players"]["p1"]["score"], 0)
        self.assertFalse(state["last_result"]["accepted"])
        self.assertEqual(state["last_result"]["reason"], "只是把字凑在一起。")
        self.assertEqual(state["blocked"]["p1"], state["flips"])

    def test_stale_agent_verdicts_are_ignored(self):
        hooks = Game.SERVER_HOOKS
        state = self.agent_state()
        self.claim(state)
        request = hooks.agent_request(state, [])
        state["window_id"] += 1  # the table moved on while the Agent was thinking
        self.assertEqual(hooks.agent_apply(state, request, {"valid": True, "reason": "x"}), [])
        self.assertEqual(state["phase"], "judging")

    def test_public_view_reports_the_judge_mode(self):
        state = self.agent_state()
        self.assertEqual(Game.get_public_view(state, "p0")["judge_mode"], "agent")
        self.claim(state)
        view = Game.get_public_view(state, "p1")
        self.assertTrue(view["claim"]["judging"])
        self.assertEqual(view["legal_actions"], [])
        self.assertIsNone(view["claim"]["your_vote"])

    def test_vote_mode_never_asks_the_agent(self):
        state = Game.init_game({}, players(3))
        for _ in range(3):
            Game.apply_action(state, state["flipper"], action(state, "flip"))
        self.claim(state)
        self.assertEqual(state["phase"], "voting")
        self.assertIsNone(Game.SERVER_HOOKS.agent_request(state, []))

    def test_play_again_keeps_the_judge_mode(self):
        state = Game.init_game({"judge_mode": "agent", "deck_size": "endless"}, players(2))
        Game.apply_action(state, "p0", action(state, "finish_game"))
        self.assertTrue(state["game_over"])
        Game.apply_action(state, "p0", action(state, "play_again"))
        self.assertEqual(state["judge_mode"], "agent")
        self.assertEqual(state["config"]["judge_mode"], "agent")

    def test_agent_mode_saves_roundtrip_and_tamper_checks(self):
        state = self.agent_state()
        self.claim(state)
        restored = Game.deserialize(Game.serialize(state))
        self.assertEqual(restored["judge_mode"], "agent")
        self.assertEqual(restored["phase"], "judging")
        self.assertEqual(restored["config"]["judge_mode"], "agent")

        for field, value in (("phase", "voting"), ("judge_mode", "vote")):
            payload = Game.serialize(state)
            payload[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                Game.deserialize(payload)

    def test_legacy_saves_default_to_vote(self):
        legacy = Game.serialize(Game.init_game({}, players(2)))
        legacy["config"].pop("judge_mode")
        legacy.pop("judge_mode", None)
        restored = Game.deserialize(legacy)
        self.assertEqual(restored["judge_mode"], "vote")
        self.assertEqual(restored["config"]["judge_mode"], "vote")

    def test_start_guard_requires_a_configured_agent(self):
        guard = Game.SERVER_HOOKS.start_guard

        class Room:
            game_config = {}

        room = Room()
        self.assertIsNone(guard(room, "p0", {"config": {}}, None))
        self.assertIsNone(guard(room, "p0", {"config": {"judge_mode": "vote"}}, None))
        message = guard(room, "p0", {"config": {"judge_mode": "agent"}}, None)
        self.assertIn("Agent", message)

        room.agent_enabled = True
        self.assertIsNotNone(guard(room, "p0", {"config": {"judge_mode": "agent"}}, None))
        room.agent_config = object()
        self.assertIsNone(guard(room, "p0", {"config": {"judge_mode": "agent"}}, None))

        # The room config decides when the start payload omits the judge mode.
        room.game_config = {"judge_mode": "agent"}
        room.agent_config = None
        self.assertIsNotNone(guard(room, "p0", {}, None))


if __name__ == "__main__":
    unittest.main()
