import copy
import unittest

from jsonschema import Draft7Validator

import game.just_one as jo
from game.agent_runtime import AgentRequest
from game.just_one import (
    ACTION_SCHEMA,
    ASSOCIATIONS,
    CARDS,
    CONFIG_SCHEMA,
    JustOneGame as Game,
    clue_rule_problem,
    clues_per_player,
    normalize_word,
    pinyin_key,
    rating_for,
    validate_clue,
)
from game.registry import get_game

PLACEHOLDERS = ("未核对", "占位", "todo", "tbd", "placeholder", "lorem")
# Toneless homophones used to build a same-sounding wrong-spelling guess.
HOMOPHONES = {
    "雨": "羽", "伞": "散", "鱼": "余", "熊": "雄", "鹿": "路", "花": "华", "木": "目",
    "石": "时", "山": "闪", "海": "亥", "风": "封", "云": "匀", "光": "广", "电": "店",
    "马": "码", "牛": "扭", "羊": "阳", "鸟": "袅",
}


def players(count=3):
    names = ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye", "Gus", "Hana"]
    return [{"player_id": f"player-{index}", "name": names[index], "seat": index} for index in range(count)]


def setup(count=3, seed=5, **config):
    return Game.init_game({"seed": seed, **config}, players(count))


def move(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(f"{kind} failed for {player_id}: {error}")
    return events


def attempt(state, player_id, kind, **fields):
    return Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})


def givers(state):
    return [player_id for player_id in state["turn_order"] if player_id != state["current"]["guesser"]]


def target(state):
    return jo._target_word(state)


def pick(state, number=1):
    move(state, state["current"]["guesser"], "pick", number=number)


def write_clues(state, mapping):
    for player_id, clues in mapping.items():
        for clue in clues:
            move(state, player_id, "clue", clue=clue)


def vote_all(state, cancels=()):
    for player_id in givers(state):
        move(state, player_id, "vote", cancels=list(cancels))


def confirm_round(state):
    for player_id in state["turn_order"]:
        move(state, player_id, "next_round")


def fill_clues(state, text="线索"):
    """Give every clue giver the required number of distinct clues."""
    for index, player_id in enumerate(givers(state)):
        for slot in range(state["clues_per_player"]):
            move(state, player_id, "clue", clue=f"{text}{index}{slot}")


def judge_all(state, accept=False):
    for player_id in givers(state):
        move(state, player_id, "judge", accept=accept)


def play_round(state, guess=None, pass_guess=False, cancels=(), judge_accept=False):
    """Play one round from the pick stage to the round result."""
    pick(state, 1)
    fill_clues(state)
    vote_all(state, cancels)
    guesser = state["current"]["guesser"]
    if pass_guess:
        move(state, guesser, "pass")
    else:
        move(state, guesser, "guess", text=guess if guess is not None else target(state))
        if state["stage"] == "judge":
            judge_all(state, accept=judge_accept)
    return state["round_result"]


def homophone_guess():
    for card_index, card in enumerate(CARDS):
        for word_index, word in enumerate(card):
            if any(character in HOMOPHONES for character in word):
                guess = "".join(HOMOPHONES.get(character, character) for character in word)
                if guess != word and pinyin_key(normalize_word(guess)) == pinyin_key(normalize_word(word)):
                    return card_index, word_index, word, guess
    return None


class JustOneSetupTests(unittest.TestCase):
    def test_registered_with_player_range_and_config(self):
        self.assertIs(get_game(Game.game_id).module, Game)
        self.assertEqual((Game.min_players, Game.max_players), (3, 7))
        for count in range(3, 8):
            state = setup(count, seed=17)
            self.assertEqual(len(state["turn_order"]), count)
            self.assertEqual(state["card_count"], 13)
            self.assertEqual(len(state["deck"]), 12)
            self.assertEqual(state["stage"], "pick")
            self.assertEqual(state["clues_per_player"], clues_per_player(count))
            twin = Game.init_game({"seed": 17}, players(count))
            self.assertNotEqual(state["game_token"], twin["game_token"])
            self.assertEqual({**state, "game_token": None}, {**twin, "game_token": None})
        self.assertEqual(setup(5, seed=3, short_game=True)["card_count"], 7)
        self.assertEqual(len(setup(5, seed=3, short_game=True)["deck"]), 6)
        self.assertTrue(Draft7Validator(CONFIG_SCHEMA).is_valid({}))
        self.assertTrue(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "pick", "step": 0, "number": 2}))
        for config in ({"seed": "x"}, {"short_game": "yes"}, {"unknown": 1}):
            with self.assertRaises(ValueError):
                Game.init_game(config, players())
        for count in (2, 8):
            with self.assertRaises(ValueError):
                Game.init_game({}, players(count))
        with self.assertRaises(ValueError):
            Game.init_game({}, players(2)[:1] * 2)

    def test_clue_count_depends_on_player_count(self):
        self.assertEqual([clues_per_player(count) for count in range(3, 8)], [2, 2, 1, 1, 1])

    def test_card_data_is_complete_and_checked(self):
        self.assertEqual(len(CARDS), 110)
        words = [word for card in CARDS for word in card]
        self.assertEqual(len(words), 550)
        self.assertEqual(len(set(words)), len(words))
        for card in CARDS:
            self.assertEqual(len(card), 5)
        for word in words:
            lowered = word.casefold()
            self.assertTrue(2 <= len(word) <= 4, word)
            self.assertFalse(any(token in lowered for token in PLACEHOLDERS), word)
            self.assertTrue(normalize_word(word), word)

    def test_every_word_has_clean_bot_associations(self):
        for card in CARDS:
            for word in card:
                rows = ASSOCIATIONS.get(word)
                self.assertTrue(rows and len(rows) >= 8, word)
                self.assertEqual(len({clue for clue, _ in rows}), len(rows), word)
                for clue, score in rows:
                    self.assertNotEqual(clue, word)
                    self.assertFalse(set(clue) & set(word), (word, clue))
                    self.assertGreaterEqual(score, 0.3)
                    self.assertIsNone(clue_rule_problem(clue, word), (word, clue))

    def test_serialize_round_trip(self):
        state = setup(4, seed=8)
        pick(state, 2)
        restored = Game.deserialize(Game.serialize(state))
        self.assertEqual(restored, state)


class JustOneRoundTests(unittest.TestCase):
    def test_pick_validates_and_allows_repick_until_a_clue_is_written(self):
        state = setup(3, seed=2)
        guesser = state["current"]["guesser"]
        self.assertEqual(Game.get_legal_actions(state, guesser), ["pick"])
        self.assertEqual(Game.get_legal_actions(state, givers(state)[0]), [])
        for number in (0, 6, True, "3"):
            events, error = attempt(state, guesser, "pick", number=number)
            self.assertTrue(error)
            self.assertEqual(events, [])
        self.assertEqual(state["stage"], "pick")
        pick(state, 2)
        self.assertEqual(state["stage"], "clues")
        self.assertEqual(state["current"]["number"], 2)
        self.assertEqual(target(state), CARDS[state["current"]["card"]][1])
        self.assertIn("pick", Game.get_legal_actions(state, guesser))
        pick(state, 5)
        self.assertEqual(state["current"]["number"], 5)
        move(state, givers(state)[0], "clue", clue="第一个")
        self.assertNotIn("pick", Game.get_legal_actions(state, guesser))
        events, error = attempt(state, guesser, "pick", number=1)
        self.assertTrue(error)
        self.assertEqual(state["current"]["number"], 5)

    def test_clue_validation_rejects_bad_clues(self):
        self.assertIsNone(validate_clue("火锅"))
        self.assertIsNotNone(validate_clue(""))
        self.assertIsNotNone(validate_clue("   "))
        self.assertIsNotNone(validate_clue("两个 词"))
        self.assertIsNotNone(validate_clue("这" * 13))
        self.assertIsNotNone(validate_clue("！！"))
        self.assertIsNotNone(clue_rule_problem("火锅", "火锅"))
        self.assertIsNotNone(clue_rule_problem("火车站", "火车"))
        self.assertIsNotNone(clue_rule_problem("车", "火车"))
        self.assertIsNone(clue_rule_problem("车站", "火车"))
        found = homophone_guess()
        self.assertIsNotNone(found)
        card_index, word_index, word, sound_alike = found
        self.assertIsNotNone(clue_rule_problem(sound_alike, word))
        state = setup(3, seed=2)
        state["current"] = {"card": card_index, "number": word_index + 1, "guesser": state["current"]["guesser"]}
        pick(state, word_index + 1)
        self.assertEqual(target(state), word)
        writer = givers(state)[0]
        for clue in (word, word + "店", sound_alike):
            events, error = attempt(state, writer, "clue", clue=clue)
            self.assertTrue(error, clue)
            self.assertEqual(events, [])
        self.assertEqual(state["clues"], [])

    def test_two_clues_per_writer_with_three_or_four_players(self):
        for count, per_player in ((3, 2), (4, 2), (5, 1), (7, 1)):
            state = setup(count, seed=4)
            pick(state, 1)
            writer = givers(state)[0]
            for slot in range(per_player):
                self.assertIn("clue", Game.get_legal_actions(state, writer))
                move(state, writer, "clue", clue=f"词{slot}")
            self.assertNotIn("clue", Game.get_legal_actions(state, writer))
            self.assertEqual(state["stage"], "clues")

    def test_duplicate_clues_cancel_and_votes_need_a_majority(self):
        state = setup(3, seed=6)
        pick(state, 1)
        first, second = givers(state)
        write_clues(state, {first: ["日本", "樱花"], second: ["日本！", "富士山"]})
        self.assertEqual(state["stage"], "compare")
        by_text = {(clue["player_id"], clue["slot"]): clue for clue in state["clues"]}
        self.assertEqual(by_text[(first, 0)]["reason"], "duplicate")
        self.assertEqual(by_text[(second, 0)]["reason"], "duplicate")
        self.assertTrue(by_text[(first, 0)]["cancelled"] and by_text[(second, 0)]["cancelled"])
        self.assertFalse(by_text[(first, 1)]["cancelled"])
        # One vote out of two writers is not a majority.
        move(state, first, "vote", cancels=[by_text[(second, 1)]["id"]])
        self.assertEqual(state["stage"], "compare")
        move(state, second, "vote", cancels=[])
        self.assertEqual(state["stage"], "guess")
        self.assertFalse(by_text[(second, 1)]["cancelled"])
        self.assertEqual(by_text[(second, 1)]["votes"], 1)
        self.assertIsNone(by_text[(second, 1)]["reason"])

        state = setup(4, seed=6)
        pick(state, 1)
        writers = givers(state)
        write_clues(state, {writer: [f"{101 + index}", f"{201 + index}"] for index, writer in enumerate(writers)})
        self.assertEqual(state["stage"], "compare")
        flagged = state["clues"][-1]
        for writer in writers:
            move(state, writer, "vote", cancels=[flagged["id"]])
        self.assertEqual(state["stage"], "guess")
        self.assertTrue(flagged["cancelled"])
        self.assertEqual(flagged["reason"], "vote")
        self.assertEqual(sum(1 for clue in state["clues"] if clue["cancelled"]), 1)

    def test_same_writer_duplicate_cancels_both_clues(self):
        state = setup(3, seed=6)
        pick(state, 1)
        first, second = givers(state)
        write_clues(state, {first: ["相同", "相同"], second: ["别的", "另一个"]})
        cancelled = [clue["cancelled"] for clue in state["clues"] if clue["player_id"] == first]
        self.assertEqual(cancelled, [True, True])

    def test_all_clues_cancelled_skips_the_guess(self):
        state = setup(3, seed=6)
        pick(state, 1)
        first, second = givers(state)
        write_clues(state, {first: ["一样", "一样"], second: ["一样", "一样"]})
        guesser = state["current"]["guesser"]
        self.assertNotIn("guess", Game.get_legal_actions(state, guesser))
        vote_all(state)
        self.assertEqual(state["stage"], "round_end")
        self.assertEqual(state["round_result"]["outcome"], "no_clues")
        self.assertEqual(len(state["discarded"]), 1)
        self.assertEqual(len(state["deck"]), 12)
        self.assertEqual(len(state["success"]), 0)

    def test_correct_guess_keeps_the_card(self):
        state = setup(4, seed=9)
        deck_before = len(state["deck"])
        result = play_round(state)
        self.assertEqual(result["outcome"], "correct")
        self.assertEqual(len(state["success"]), 1)
        self.assertEqual(len(state["discarded"]), 0)
        self.assertEqual(len(state["deck"]), deck_before)
        self.assertEqual(state["stage"], "round_end")

    def test_wrong_guess_burns_the_next_card(self):
        state = setup(4, seed=9)
        deck_before = len(state["deck"])
        result = play_round(state, guess="一定不对")
        self.assertEqual(result["outcome"], "wrong")
        self.assertIsNotNone(result["burned"])
        self.assertEqual(len(state["success"]), 0)
        self.assertEqual(len(state["discarded"]), 2)
        self.assertEqual(len(state["deck"]), deck_before - 1)

    def test_wrong_guess_on_the_last_card_loses_a_kept_card(self):
        state = setup(4, seed=9)
        state["success"] = [0, 1]
        state["discarded"] = list(range(2, 11))
        state["deck"] = []
        state["current"] = {"card": 11, "number": 1, "guesser": state["current"]["guesser"]}
        result = play_round(state, guess="一定不对")
        self.assertEqual(result["outcome"], "wrong")
        self.assertIsNone(result["burned"])
        self.assertEqual(result["lost"], 1)
        self.assertEqual(state["success"], [0])

    def test_pass_only_discards_the_current_card(self):
        state = setup(4, seed=9)
        deck_before = len(state["deck"])
        result = play_round(state, pass_guess=True)
        self.assertEqual(result["outcome"], "pass")
        self.assertEqual(len(state["discarded"]), 1)
        self.assertEqual(len(state["deck"]), deck_before)

    def test_homophone_guess_counts_as_correct_without_a_vote(self):
        found = homophone_guess()
        self.assertIsNotNone(found)
        card_index, word_index, word, guess = found
        state = setup(4, seed=9)
        state["current"] = {"card": card_index, "number": word_index + 1, "guesser": state["current"]["guesser"]}
        pick(state, word_index + 1)
        self.assertEqual(target(state), word)
        fill_clues(state)
        vote_all(state)
        guesser = state["current"]["guesser"]
        move(state, guesser, "guess", text=guess)
        self.assertEqual(state["stage"], "round_end")
        self.assertEqual(state["round_result"]["outcome"], "correct")

    def test_other_guesses_go_to_a_writer_vote(self):
        for accept, outcome in ((True, "correct"), (False, "wrong")):
            state = setup(3, seed=11)
            pick(state, 1)
            fill_clues(state)
            vote_all(state)
            guesser = state["current"]["guesser"]
            move(state, guesser, "guess", text="差不多")
            self.assertEqual(state["stage"], "judge")
            self.assertEqual(Game.get_legal_actions(state, guesser), [])
            first, second = givers(state)
            move(state, first, "judge", accept=accept)
            self.assertEqual(state["stage"], "judge")
            move(state, second, "judge", accept=accept)
            self.assertEqual(state["stage"], "round_end")
            self.assertEqual(state["round_result"]["outcome"], outcome)

    def test_split_vote_rejects_the_answer(self):
        state = setup(3, seed=11)
        pick(state, 1)
        fill_clues(state)
        vote_all(state)
        move(state, state["current"]["guesser"], "guess", text="差不多")
        first, second = givers(state)
        move(state, first, "judge", accept=True)
        move(state, second, "judge", accept=False)
        self.assertEqual(state["round_result"]["outcome"], "wrong")

    def test_round_end_pauses_until_everyone_confirms(self):
        state = setup(4, seed=9)
        play_round(state)
        self.assertEqual(state["stage"], "round_end")
        order = list(state["turn_order"])
        for index, player_id in enumerate(order[:-1]):
            self.assertEqual(Game.get_legal_actions(state, player_id), ["next_round"])
            move(state, player_id, "next_round")
            self.assertEqual(state["stage"], "round_end")
            self.assertNotIn("next_round", Game.get_legal_actions(state, player_id))
        previous_guesser = state["current"]["guesser"]
        move(state, order[-1], "next_round")
        self.assertEqual(state["stage"], "pick")
        self.assertEqual(state["round"], 2)
        self.assertEqual(
            state["current"]["guesser"],
            order[(order.index(previous_guesser) + 1) % len(order)],
        )

    def test_game_ends_when_the_deck_is_empty(self):
        state = setup(3, seed=12, short_game=True)
        while state["stage"] != "final_review":
            play_round(state)
            confirm_round(state)
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(len(state["history"]), 7)
        for player_id in state["turn_order"][:-1]:
            move(state, player_id, "confirm_end")
        self.assertFalse(state["game_over"])
        move(state, state["turn_order"][-1], "confirm_end")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["stage"], "game_over")
        self.assertEqual(Game.get_legal_actions(state, state["turn_order"][0]), [])

    def test_rating_table(self):
        self.assertEqual(rating_for(13, 13), "perfect")
        self.assertEqual(rating_for(12, 13), "excellent")
        self.assertEqual(rating_for(11, 13), "excellent")
        self.assertEqual(rating_for(10, 13), "good")
        self.assertEqual(rating_for(9, 13), "good")
        self.assertEqual(rating_for(8, 13), "average")
        self.assertEqual(rating_for(7, 13), "average")
        self.assertEqual(rating_for(6, 13), "progress")
        self.assertEqual(rating_for(4, 13), "progress")
        self.assertEqual(rating_for(3, 13), "low")
        self.assertEqual(rating_for(0, 13), "low")
        self.assertEqual(rating_for(7, 7), "perfect")


class JustOnePrivacyTests(unittest.TestCase):
    def test_card_and_clues_stay_hidden_from_the_guesser(self):
        state = setup(3, seed=4)
        guesser = state["current"]["guesser"]
        first, second = givers(state)
        before = Game.get_public_view(state, guesser)
        self.assertIsNone(before["card_words"])
        self.assertIsNone(before["target"])
        pick(state, 1)
        word = target(state)
        writer_view = Game.get_public_view(state, first)
        self.assertEqual(writer_view["card_words"], CARDS[state["current"]["card"]])
        self.assertEqual(writer_view["target"], word)
        self.assertIsNone(Game.get_public_view(state, guesser)["card_words"])
        move(state, first, "clue", clue="甲线索")
        own = Game.get_public_view(state, first)["easels"]
        other = Game.get_public_view(state, second)["easels"]
        guesser_easels = Game.get_public_view(state, guesser)["easels"]
        own_texts = [easel["text"] for easel in own if easel["player_id"] == first]
        self.assertIn("甲线索", own_texts)
        self.assertNotIn("甲线索", [easel["text"] for easel in other])
        self.assertNotIn("甲线索", [easel["text"] for easel in guesser_easels])
        self.assertTrue(all(easel["text"] is None for easel in guesser_easels))
        move(state, first, "clue", clue="乙线索")
        move(state, second, "clue", clue="丙线索")
        move(state, second, "clue", clue="丁线索")
        self.assertEqual(state["stage"], "compare")
        for text in ("甲线索", "乙线索", "丙线索", "丁线索"):
            self.assertIn(text, [easel["text"] for easel in Game.get_public_view(state, second)["easels"]])
            self.assertNotIn(text, [easel["text"] for easel in Game.get_public_view(state, guesser)["easels"]])
        self.assertTrue(all(easel["state"] == "hidden" for easel in Game.get_public_view(state, guesser)["easels"]))
        vote_all(state, cancels=[0])
        self.assertEqual(state["stage"], "guess")
        revealed = [easel["text"] for easel in Game.get_public_view(state, guesser)["easels"]]
        self.assertNotIn("甲线索", revealed)
        self.assertIn("乙线索", revealed)
        move(state, guesser, "guess", text="答案")
        if state["stage"] == "judge":
            judge_all(state, accept=True)
        self.assertEqual(state["stage"], "round_end")
        after = Game.get_public_view(state, guesser)
        self.assertEqual(after["target"], word)
        self.assertEqual(after["card_words"], CARDS[state["current"]["card"]])

    def test_spectators_see_no_hidden_information(self):
        state = setup(3, seed=4)
        pick(state, 1)
        for player_id in givers(state):
            for slot in range(state["clues_per_player"]):
                move(state, player_id, "clue", clue=f"秘密{player_id}{slot}")
        vote_all(state)
        view = Game.get_public_view(state, "spectator")
        self.assertIsNone(view["card_words"])
        self.assertIsNone(view["target"])
        self.assertTrue(all(easel["text"] is None for easel in view["easels"]))
        self.assertEqual(view["legal_actions"], [])

    def test_cancelled_clues_are_not_shown_to_the_guesser(self):
        state = setup(3, seed=4)
        pick(state, 1)
        first, second = givers(state)
        write_clues(state, {first: ["重复", "保留"], second: ["重复", "也保留"]})
        vote_all(state)
        self.assertEqual(state["stage"], "guess")
        texts = [easel["text"] for easel in Game.get_public_view(state, state["current"]["guesser"])["easels"]]
        self.assertEqual(sorted(text for text in texts if text), sorted(["保留", "也保留"]))
        self.assertEqual(texts.count(None), 2)

    def test_easel_view_exposes_cancelled_flag_without_leaking_text(self):
        state = setup(3, seed=6)
        pick(state, 1)
        first, second = givers(state)
        write_clues(state, {first: ["日本", "樱花"], second: ["日本！", "富士山"]})
        self.assertEqual(state["stage"], "compare")
        writer_flags = [(easel["state"], easel["cancelled"], easel["reason"]) for easel in Game.get_public_view(state, first)["easels"]]
        self.assertEqual(writer_flags.count(("cancelled", True, "duplicate")), 2)
        self.assertEqual(writer_flags.count(("shown", False, None)), 2)
        guesser = state["current"]["guesser"]
        hidden_view = Game.get_public_view(state, guesser)
        self.assertTrue(all(easel["state"] == "hidden" and not easel["cancelled"] and easel["text"] is None for easel in hidden_view["easels"]))
        vote_all(state)
        cancelled = [easel for easel in Game.get_public_view(state, guesser)["easels"] if easel["cancelled"]]
        self.assertEqual(len(cancelled), 2)
        self.assertTrue(all(easel["text"] is None and easel["reason"] is None for easel in cancelled))


class JustOneBotTests(unittest.TestCase):
    def _run_bot_game(self, count, seed):
        state = setup(count, seed=seed)
        ids = list(state["turn_order"])
        for _ in range(6000):
            if state["game_over"]:
                break
            action = None
            for player_id in ids:
                action = Game.bot_move(state, player_id)
                if action:
                    events, error = Game.apply_action(state, player_id, action)
                    self.assertIsNone(error, (player_id, action, error))
                    break
            if not action:
                self.fail(f"bots stalled at stage {state['stage']} step {state['step']}")
        self.assertTrue(state["game_over"])
        return state

    def test_bots_finish_a_full_game(self):
        for count in (3, 5, 7):
            state = self._run_bot_game(count, 21)
            self.assertEqual(state["stage"], "game_over")
            self.assertEqual(len(state["history"]), 13)
            self.assertEqual(len(state["deck"]), 0)
            for entry in state["history"]:
                for clue in entry["clues"]:
                    self.assertIsNone(validate_clue(clue["text"]))
                    self.assertIsNone(clue_rule_problem(clue["text"], entry["target"]))

    def test_bot_clues_are_related_and_spread_out(self):
        state = setup(5, seed=13)
        pick(state, 1)
        word = target(state)
        clues = []
        for player_id in givers(state):
            action = Game.bot_move(state, player_id)
            self.assertEqual(action["type"], "clue")
            move(state, player_id, action["type"], **{key: value for key, value in action.items() if key not in ("type", "step")})
            clues.append(action["clue"])
            self.assertIn(action["clue"], [candidate for candidate, _ in ASSOCIATIONS[word]])
        self.assertEqual(len(set(clues)), len(clues))

    def test_bots_do_not_repick(self):
        state = setup(3, seed=13)
        guesser = state["current"]["guesser"]
        move(state, guesser, "pick", number=2)
        self.assertIn("pick", Game.get_legal_actions(state, guesser))
        self.assertIsNone(Game.bot_move(state, guesser))

    def test_bot_vote_flags_same_family_clues(self):
        state = setup(3, seed=6)
        pick(state, 1)
        first, second = givers(state)
        write_clues(state, {first: ["日本", "樱花"], second: ["日本人", "富士山"]})
        action = Game.bot_move(state, first)
        self.assertEqual(action["type"], "vote")
        ids = {clue["id"] for clue in state["clues"] if clue["text"] in ("日本", "日本人")}
        self.assertEqual(set(action["cancels"]), ids)

    def test_bot_judges_reject_unrelated_answers(self):
        state = setup(3, seed=11)
        pick(state, 1)
        fill_clues(state)
        vote_all(state)
        guesser = state["current"]["guesser"]
        deck_before = len(state["deck"])
        move(state, guesser, "guess", text="完全无关")
        self.assertEqual(state["stage"], "judge")
        for player_id in givers(state):
            action = Game.bot_move(state, player_id)
            self.assertEqual(action["type"], "judge")
            self.assertFalse(action["accept"])
            events, error = Game.apply_action(state, player_id, action)
            self.assertIsNone(error, error)
        self.assertEqual(state["round_result"]["outcome"], "wrong")
        self.assertEqual(len(state["success"]), 0)
        self.assertEqual(len(state["deck"]), deck_before - 1)

    def test_bot_guesser_passes_without_evidence(self):
        state = setup(3, seed=6)
        pick(state, 1)
        first, second = givers(state)
        write_clues(state, {first: ["zzzz", "qqqq"], second: ["wwww", "vvvv"]})
        vote_all(state)
        self.assertEqual(state["stage"], "guess")
        action = Game.bot_move(state, state["current"]["guesser"])
        self.assertEqual(action["type"], "pass")

    def test_bot_guesser_infers_the_target_from_related_clues(self):
        state = setup(5, seed=6)
        pick(state, 1)
        word = target(state)
        related = [clue for clue, _ in ASSOCIATIONS[word][:4]]
        for index, player_id in enumerate(givers(state)):
            move(state, player_id, "clue", clue=related[index])
        vote_all(state)
        action = Game.bot_move(state, state["current"]["guesser"])
        self.assertEqual(action["type"], "guess")
        self.assertEqual(action["text"], word)


class JustOneAgentTests(unittest.TestCase):
    def agent_state(self, count=3, seed=11):
        return setup(count, seed=seed, judge_mode="agent")

    def to_compare(self, state):
        pick(state, 1)
        writers = givers(state)
        write_clues(state, {
            player_id: [f"线索{index}{slot}" for slot in range(state["clues_per_player"])]
            for index, player_id in enumerate(writers)
        })
        return writers

    def test_config_accepts_judge_mode_and_hooks_are_declared(self):
        self.assertTrue(Draft7Validator(CONFIG_SCHEMA).is_valid({"judge_mode": "agent"}))
        self.assertFalse(Draft7Validator(CONFIG_SCHEMA).is_valid({"judge_mode": "crowd"}))
        self.assertEqual(setup(3, seed=5)["config"]["judge_mode"], "vote")
        with self.assertRaises(ValueError):
            Game.init_game({"seed": 5, "judge_mode": "crowd"}, players())
        hooks = Game.SERVER_HOOKS
        self.assertEqual([role.name for role in hooks.agent_roles], ["clue_judge", "answer_judge"])
        self.assertTrue(all(role.required and not role.removable for role in hooks.agent_roles))
        self.assertIs(hooks.agent_request, jo._agent_request)
        self.assertIs(hooks.agent_apply, jo._agent_apply)
        self.assertTrue(hooks.agent_rules)

    def test_vote_mode_never_requests_an_agent(self):
        state = setup(3, seed=11)
        self.to_compare(state)
        self.assertEqual(state["stage"], "compare")
        self.assertIsNone(jo._agent_request(state, players()))
        self.assertIn("vote", Game.get_legal_actions(state, givers(state)[0]))

    def test_agent_mode_removes_vote_and_judge_actions(self):
        state = self.agent_state()
        self.to_compare(state)
        self.assertEqual(state["stage"], "compare")
        for player_id in state["turn_order"]:
            self.assertEqual(Game.get_legal_actions(state, player_id), [])
            self.assertIsNone(Game.bot_move(state, player_id))
        request = jo._agent_request(state, players())
        self.assertEqual(request.role, "clue_judge")
        self.assertEqual(request.context["target"], target(state))
        self.assertEqual([clue["text"] for clue in request.context["clues"]],
                         [clue["text"] for clue in state["clues"]])
        self.assertTrue(all(not clue["auto_cancelled"] for clue in request.context["clues"]))

    def test_agent_compare_cancels_clues_and_opens_the_guess(self):
        state = self.agent_state()
        writers = self.to_compare(state)
        request = jo._agent_request(state, players())
        events = jo._agent_apply(state, request, {"cancel": [0, 99, "x", True, 0], "reason": "同一个词。"})
        self.assertEqual(state["stage"], "guess")
        cancelled = [clue for clue in state["clues"] if clue["cancelled"]]
        self.assertEqual([clue["id"] for clue in cancelled], [0])
        self.assertEqual(cancelled[0]["reason"], "agent")
        self.assertEqual(state["agent_compare"], {"cancelled": [0], "reason": "同一个词。"})
        self.assertEqual(events[0]["type"], "just_one:agent_compare")
        self.assertIsNone(jo._agent_request(state, players()))
        guesser = state["current"]["guesser"]
        self.assertEqual(Game.get_public_view(state, writers[0])["agent_compare"]["reason"], "同一个词。")
        self.assertIsNone(Game.get_public_view(state, guesser)["agent_compare"])
        self.assertEqual(Game.get_public_view(state, "spectator")["agent_compare"], None)

    def test_agent_compare_keeps_everything_by_default(self):
        state = self.agent_state()
        self.to_compare(state)
        jo._agent_apply(state, jo._agent_request(state, players()), {"cancel": [], "reason": "没有相同的词。"})
        self.assertEqual(state["stage"], "guess")
        self.assertTrue(all(not clue["cancelled"] for clue in state["clues"]))
        self.assertEqual(state["agent_compare"]["cancelled"], [])

    def test_agent_compare_cancelling_everything_skips_the_guess(self):
        state = self.agent_state()
        self.to_compare(state)
        every = [clue["id"] for clue in state["clues"]]
        jo._agent_apply(state, jo._agent_request(state, players()), {"cancel": every, "reason": "全部相同。"})
        self.assertEqual(state["stage"], "round_end")
        self.assertEqual(state["round_result"]["outcome"], "no_clues")
        self.assertEqual(state["round_result"]["agent_compare"]["cancelled"], every)
        self.assertIsNone(jo._agent_request(state, players()))

    def test_all_auto_cancelled_clues_skip_the_agent(self):
        state = self.agent_state()
        pick(state, 1)
        write_clues(state, {player_id: ["重复"] * state["clues_per_player"] for player_id in givers(state)})
        self.assertEqual(state["stage"], "round_end")
        self.assertEqual(state["round_result"]["outcome"], "no_clues")
        self.assertIsNone(state["agent_compare"])
        self.assertIsNone(jo._agent_request(state, players()))

    def test_agent_verdict_resolves_a_close_answer(self):
        for accept, outcome in ((True, "correct"), (False, "wrong")):
            with self.subTest(accept=accept):
                state = self.agent_state(seed=11)
                self.to_compare(state)
                jo._agent_apply(state, jo._agent_request(state, players()), {"cancel": [], "reason": "无。"})
                guesser = state["current"]["guesser"]
                move(state, guesser, "guess", text="不相干答案")
                self.assertEqual(state["stage"], "judge")
                for player_id in state["turn_order"]:
                    self.assertEqual(Game.get_legal_actions(state, player_id), [])
                    self.assertIsNone(Game.bot_move(state, player_id))
                request = jo._agent_request(state, players())
                self.assertEqual(request.role, "answer_judge")
                self.assertEqual(request.context["guess"], "不相干答案")
                self.assertEqual(request.context["target"], target(state))
                self.assertEqual(request.context["clues"],
                                 [{"id": clue["id"], "text": clue["text"]} for clue in state["clues"]])
                jo._agent_apply(state, request, {"accept": accept, "reason": "判定理由。"})
                self.assertEqual(state["stage"], "round_end")
                self.assertEqual(state["round_result"]["outcome"], outcome)
                self.assertEqual(state["round_result"]["agent_judge"],
                                 {"accept": accept, "reason": "判定理由。"})
                self.assertEqual(Game.get_public_view(state, guesser)["agent_judge"]["accept"], accept)
                self.assertIsNone(jo._agent_request(state, players()))

    def test_agent_verdict_stays_hidden_from_the_guesser_until_the_round_ends(self):
        state = self.agent_state()
        self.to_compare(state)
        jo._agent_apply(state, jo._agent_request(state, players()), {"cancel": [], "reason": "无。"})
        guesser = state["current"]["guesser"]
        move(state, guesser, "guess", text="不相干答案")
        request = jo._agent_request(state, players())
        # The pending stage exposes no verdict to anyone.
        self.assertIsNone(Game.get_public_view(state, guesser)["agent_judge"])
        self.assertIsNone(Game.get_public_view(state, givers(state)[0])["agent_judge"])
        jo._agent_apply(state, request, {"accept": False, "reason": "意思不相干。"})
        self.assertEqual(Game.get_public_view(state, guesser)["agent_judge"]["reason"], "意思不相干。")

    def test_stale_or_mismatched_agent_output_is_ignored(self):
        state = self.agent_state()
        self.to_compare(state)
        stale = AgentRequest(role="clue_judge", key="just_one:compare:other:1", round=1)
        self.assertEqual(jo._agent_apply(state, stale, {"cancel": [0], "reason": "x"}), [])
        wrong_role = AgentRequest(role="answer_judge", key=jo._agent_key(state, "compare"), round=1)
        self.assertEqual(jo._agent_apply(state, wrong_role, {"accept": True, "reason": "x"}), [])
        self.assertEqual(jo._agent_apply(state, jo._agent_request(state, players()), "not a dict"), [])
        self.assertEqual(state["stage"], "compare")
        self.assertTrue(all(not clue["cancelled"] for clue in state["clues"]))
        self.assertIsNone(state["agent_compare"])

    def test_agent_keys_are_unique_per_game_instance(self):
        first, second = self.agent_state(seed=11), self.agent_state(seed=11)
        self.to_compare(first)
        self.to_compare(second)
        self.assertNotEqual(jo._agent_request(first, players()).key, jo._agent_request(second, players()).key)

    def test_start_guard_requires_a_configured_agent(self):
        class Room:
            game_config = {"short_game": False}
            agent_enabled = False
            agent_config = None

        room = Room()
        self.assertIsNone(jo._start_guard(room, "p0", {"config": {"judge_mode": "vote"}}, None))
        self.assertIsNone(jo._start_guard(room, "p0", {"config": {}}, None))
        self.assertIn("Agent", jo._start_guard(room, "p0", {"config": {"judge_mode": "agent"}}, None))
        room.agent_enabled = True
        self.assertIsNotNone(jo._start_guard(room, "p0", {"config": {"judge_mode": "agent"}}, None))
        room.agent_config = object()
        self.assertIsNone(jo._start_guard(room, "p0", {"config": {"judge_mode": "agent"}}, None))

    def test_sync_room_config_mirrors_the_started_config(self):
        self.assertEqual(jo._sync_room_config({"short_game": False}, {"short_game": True, "judge_mode": "agent"}),
                         {"short_game": True, "judge_mode": "agent"})


if __name__ == "__main__":
    unittest.main()
