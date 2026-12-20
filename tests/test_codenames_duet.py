"""Tests for Codenames: Duet (game/codenames_duet.py, designs/task248.md)."""
import copy
import json
import random
import unittest
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi import HTTPException

import app
from game.codenames_duet import CodenamesDuetGame as Game, KEY_PATTERN, _pictures, _vocabulary
from tests.test_room_session import DummySio


def players(count=2):
    names = ["Alex", "Morgan", "Jamie", "Riley"]
    return [{"player_id": f"person-{index}", "name": names[index % len(names)], "seat": index} for index in range(count)]


def action(state, kind, **fields):
    return {"type": kind, "game_token": state["game_token"], "revision": state["revision"], **fields}


def other(side):
    return "dusk" if side == "dawn" else "dawn"


def member(state, side):
    return next(player_id for player_id, player in state["players"].items() if player["side"] == side)


def start_game(count=2, language="zh", timer_tokens=9, first_side="random"):
    state = Game.init_game({}, players(count))
    for kind, fields in (("language", {"language": language}), ("timer_tokens", {"timer_tokens": timer_tokens}),
                         ("first_side", {"first_side": first_side})):
        _, error = Game.apply_action(state, state["host"], action(state, kind, **fields))
        if error:
            raise AssertionError(error)
    with patch("game.codenames_duet.secrets.SystemRandom", return_value=random.Random(41)):
        _, error = Game.apply_action(state, state["host"], action(state, "begin"))
    if error:
        raise AssertionError(error)
    return state


class CodenamesDuetTests(unittest.TestCase):
    def setUp(self):
        self.state = start_game()

    def play(self, player_id, kind, **fields):
        events, error = Game.apply_action(self.state, player_id, action(self.state, kind, **fields))
        self.assertIsNone(error)
        self.assertTrue(events)

    def rejected(self, player_id, payload):
        before = copy.deepcopy(self.state)
        events, error = Game.apply_action(self.state, player_id, payload)
        self.assertEqual(events, [])
        self.assertTrue(error)
        self.assertEqual(self.state, before)

    def clue(self, word="联想", number=2):
        self.play(member(self.state, self.state["active_side"]), "clue", word=word, number=number)

    def confirm_all(self, kind="next_round"):
        for player_id in self.state["players"]:
            if player_id not in self.state["confirmations"]:
                self.play(player_id, kind)

    def index_of(self, side, identity, marked=False):
        return next(index for index, card in enumerate(self.state["board"])
                    if card["key"][side] == identity and not card["agent_found"]
                    and (side in card["bystander_marks"]) == marked)

    def guess(self, side, index):
        self.play(member(self.state, side), "guess", index=index)

    def test_player_counts_seats_and_setup(self):
        for count in (2, 3, 4):
            state = Game.init_game({}, list(reversed(players(count))))
            self.assertEqual(list(state["players"]), [person["player_id"] for person in players(count)])
            self.assertEqual([player["side"] for player in state["players"].values()], [side for index in range(count) for side in [("dawn", "dusk")[index % 2]]])
            self.assertEqual(state["phase"], "setup")
            self.assertEqual(state["board"], [])
            self.assertEqual((state["timer_tokens_total"], state["timer_tokens_left"]), (9, 9))
            self.assertTrue(Game.get_public_view(state, state["host"])["sides_valid"])
            self.assertEqual(Game.deserialize(Game.serialize(state)), state)
        for count in (0, 1, 5):
            with self.assertRaises(ValueError):
                Game.init_game({}, players(count))
        with self.assertRaises(ValueError):
            Game.init_game({}, [players()[0]] * 2)
        with self.assertRaises(ValueError):
            Game.init_game({"seed": 1}, players())

    def test_setup_actions_and_host_only(self):
        state = Game.init_game({}, players(3))
        self.state = state
        host, guest = state["host"], member(state, "dusk")
        self.rejected(guest, action(state, "language", language="en"))
        self.rejected(guest, action(state, "timer_tokens", timer_tokens=11))
        self.rejected(guest, action(state, "first_side", first_side="dawn"))
        self.rejected(guest, action(state, "begin"))
        self.rejected(host, action(state, "timer_tokens", timer_tokens=8))
        self.play(host, "language", language="en")
        self.play(host, "timer_tokens", timer_tokens=11)
        self.play(host, "first_side", first_side="dusk")
        for player_id in state["players"]:
            self.play(player_id, "choose_side", side="dawn")
        self.rejected(host, action(state, "begin"))
        self.play(guest, "choose_side", side="dusk")
        self.play(host, "begin")
        self.assertEqual(state["phase"], "clue")
        self.assertEqual((state["timer_tokens_total"], state["timer_tokens_left"]), (11, 11))
        self.assertEqual(state["active_side"], "dusk")
        self.assertEqual(len(state["board"]), 25)
        self.assertTrue(all(card["word"].isascii() for card in state["board"]))
        self.rejected(host, action(state, "choose_side", side="dawn"))

    def test_key_card_distribution_matches_official_pattern(self):
        for language in ("zh", "en"):
            state = start_game(language=language)
            pairs = Counter((card["key"]["dawn"], card["key"]["dusk"]) for card in state["board"])
            self.assertEqual(pairs, Counter(KEY_PATTERN))
            for side in ("dawn", "dusk"):
                self.assertEqual(Counter(card["key"][side] for card in state["board"]),
                                 Counter(agent=9, assassin=3, bystander=13))
            self.assertEqual(sum("agent" in card["key"].values() for card in state["board"]), 15)
            pool = {entry[language] for entry in _vocabulary()}
            self.assertEqual(len({card["word"] for card in state["board"]}), 25)
            self.assertTrue(all(card["word"] in pool for card in state["board"]))
        self.assertEqual(sum(pair[0] == "agent" for pair in KEY_PATTERN), 9)
        self.assertEqual(sum(pair[1] == "agent" for pair in KEY_PATTERN), 9)

    def test_private_keys_and_detached_views(self):
        for viewer in ("person-0", "person-1"):
            view = Game.get_public_view(self.state, viewer)
            side = next(player["side"] for player in view["players"] if player["player_id"] == viewer)
            self.assertEqual([card["key"] for card in view["board"]], [card["key"][side] for card in self.state["board"]])
            self.assertTrue(all("keys" not in card for card in view["board"]))
        view = Game.get_public_view(self.state, "visitor")
        self.assertTrue(all(card["key"] is None for card in view["board"]))
        self.assertNotIn("tags", json.dumps(view))
        self.assertNotIn("remaining", view)
        self.assertEqual(set(view["side_done"]), {"dawn", "dusk"})
        view["board"][0]["word"] = "mutated"
        self.assertNotEqual(self.state["board"][0]["word"], "mutated")

    def test_clue_rules_and_stale_actions(self):
        giver_side = self.state["active_side"]
        giver, guesser = member(self.state, giver_side), member(self.state, other(giver_side))
        self.rejected(guesser, action(self.state, "clue", word="联想", number=1))
        visible = self.state["board"][0]["word"]
        self.rejected(giver, action(self.state, "clue", word=visible, number=1))
        self.rejected(giver, action(self.state, "clue", word=visible + "大", number=1))
        self.rejected(giver, action(self.state, "clue", word="two words", number=1))
        self.rejected(giver, action(self.state, "clue", word="abc1", number=1))
        self.rejected(giver, action(self.state, "clue", word="hello!", number=1))
        self.rejected(giver, action(self.state, "clue", word="", number=1))
        self.rejected(giver, action(self.state, "clue", word="字" * 33, number=1))
        self.rejected(giver, action(self.state, "clue", word="联想", number=True))
        self.rejected(giver, action(self.state, "clue", word="联想", number=1, extra=1))
        self.rejected(giver, {"type": "clue", "game_token": "stale", "revision": self.state["revision"], "word": "联想", "number": 1})
        self.rejected(giver, {"type": "clue", "game_token": self.state["game_token"], "revision": self.state["revision"] + 5, "word": "联想", "number": 1})
        self.play(giver, "clue", word="联想", number=0)
        self.assertEqual((self.state["phase"], self.state["clue"]), ("guess", {"word": "联想", "number": 0}))
        self.rejected(giver, action(self.state, "guess", index=0))
        self.rejected(guesser, action(self.state, "guess", index=99))

    def test_covered_word_becomes_available_as_a_clue(self):
        giver_side = self.state["active_side"]
        self.clue()
        index = self.index_of(giver_side, "agent")
        word = self.state["board"][index]["word"]
        self.guess(other(giver_side), index)
        self.play(member(self.state, other(giver_side)), "end_turn")
        self.confirm_all()
        self.rejected(member(self.state, self.state["active_side"]),
                      action(self.state, "clue", word=self.state["board"][self.index_of(self.state["active_side"], "agent")]["word"], number=1))
        self.play(member(self.state, self.state["active_side"]), "clue", word=word, number=1)

    def test_agent_bystander_and_turn_barrier(self):
        giver_side = self.state["active_side"]
        guess_side = other(giver_side)
        self.clue()
        agent_index = self.index_of(giver_side, "agent")
        self.guess(guess_side, agent_index)
        self.assertTrue(self.state["board"][agent_index]["agent_found"])
        self.assertEqual((self.state["phase"], self.state["guesses"], self.state["timer_tokens_left"]), ("guess", 1, 9))
        bystander_index = next(index for index, card in enumerate(self.state["board"])
                               if card["key"][giver_side] == "bystander" and card["key"][guess_side] == "agent")
        self.guess(guess_side, bystander_index)
        self.assertEqual(self.state["board"][bystander_index]["bystander_marks"], [giver_side])
        self.assertFalse(self.state["board"][bystander_index]["agent_found"])
        self.assertEqual((self.state["timer_tokens_left"], self.state["tokens_bystander"]), (8, 1))
        self.assertEqual(self.state["phase"], "turn_end")
        first = next(iter(self.state["players"]))
        self.play(first, "next_round")
        self.assertEqual(self.state["phase"], "turn_end")
        self.assertEqual(Game.get_legal_actions(self.state, first), [])
        self.confirm_all()
        self.assertEqual((self.state["phase"], self.state["turn"], self.state["active_side"]), ("clue", 2, guess_side))
        # A bystander mark belongs to one side only: the other side may still need that word.
        self.clue()
        shared = next(index for index, card in enumerate(self.state["board"])
                      if giver_side in card["bystander_marks"] and card["key"][guess_side] == "agent")
        self.guess(giver_side, shared)
        self.assertTrue(self.state["board"][shared]["agent_found"])
        self.assertEqual(self.state["board"][shared]["bystander_marks"], [giver_side])

    def test_marked_cards_cannot_be_guessed_again_from_the_same_side(self):
        giver_side = self.state["active_side"]
        guess_side = other(giver_side)
        self.clue()
        index = self.index_of(giver_side, "bystander")
        self.guess(guess_side, index)
        self.confirm_all()
        # New turn: guess_side gives clues, giver_side guesses. The mark is on giver_side's key, so
        # the checked key (guess_side) is still unmarked and the card stays guessable.
        self.clue()
        self.play(member(self.state, giver_side), "guess", index=index)
        if self.state["phase"] == "turn_end":
            self.confirm_all()
        else:
            self.play(member(self.state, giver_side), "end_turn")
            self.confirm_all()
        # Back on giver_side's clues the same word is already resolved for guess_side.
        if self.state["active_side"] != giver_side:
            self.play(member(self.state, self.state["active_side"]), "pass")
        self.clue()
        self.rejected(member(self.state, guess_side), action(self.state, "guess", index=index))

    def test_assassin_ends_the_mission(self):
        giver_side = self.state["active_side"]
        self.clue()
        self.guess(other(giver_side), self.index_of(giver_side, "assassin"))
        self.assertEqual((self.state["phase"], self.state["outcome"], self.state["end_reason"]), ("result", "loss", "assassin"))
        self.assertEqual(self.state["winner"], [])
        self.assertIsInstance(self.state["score"], int)
        for viewer in ("person-0", "person-1", "visitor"):
            self.assertTrue(all("keys" in card for card in Game.get_public_view(self.state, viewer)["board"]))
        self.confirm_all("confirm_result")
        self.assertTrue(self.state["game_over"])
        self.assertEqual(self.state["phase"], "game_over")

    def test_unlimited_correct_guesses_and_end_turn(self):
        giver_side = self.state["active_side"]
        guess_side = other(giver_side)
        self.clue(number=1)
        guesser = member(self.state, guess_side)
        self.rejected(guesser, action(self.state, "end_turn"))
        agents = [index for index, card in enumerate(self.state["board"]) if card["key"][giver_side] == "agent"]
        self.assertEqual(len(agents), 9)
        for index in agents:
            self.guess(guess_side, index)
        self.assertEqual((self.state["phase"], self.state["guesses"]), ("guess", 9))
        view = Game.get_public_view(self.state, guesser)
        self.assertTrue(view["side_done"][giver_side])
        self.assertFalse(view["side_done"][guess_side])
        self.play(guesser, "end_turn")
        self.assertEqual((self.state["timer_tokens_left"], self.state["tokens_end_turn"], self.state["phase"]), (8, 1, "turn_end"))
        self.confirm_all()
        self.assertEqual((self.state["active_side"], self.state["phase"]), (guess_side, "clue"))

    def test_pass_is_permanent_and_switches_clue_side(self):
        giver_side = self.state["active_side"]
        self.play(member(self.state, giver_side), "pass")
        self.assertEqual((self.state["passed"], self.state["active_side"], self.state["phase"]), ([giver_side], other(giver_side), "clue"))
        self.clue(number=1)
        self.guess(giver_side, self.index_of(other(giver_side), "bystander"))
        self.assertEqual(self.state["phase"], "turn_end")
        self.confirm_all()
        self.assertEqual((self.state["active_side"], self.state["turn"]), (other(giver_side), 2))

    def test_both_sides_pass_or_done_enters_sudden_death(self):
        self.play(member(self.state, self.state["active_side"]), "pass")
        self.play(member(self.state, self.state["active_side"]), "pass")
        self.assertEqual(self.state["phase"], "sudden_death")
        self.assertTrue(self.state["sudden_death_used"])
        state = start_game()
        for card in state["board"]:
            if card["key"]["dawn"] == "agent":
                card["agent_found"] = True
        state["active_side"] = "dusk"
        _, error = Game.apply_action(state, member(state, "dusk"), action(state, "pass"))
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "sudden_death")

    def test_sudden_death_rules(self):
        giver_side = self.state["active_side"]
        self.clue()
        # Spend the very last token on this turn's bystander so the bank runs dry.
        self.state.update(timer_tokens_left=1, tokens_bystander=8)
        self.guess(other(giver_side), self.index_of(giver_side, "bystander"))
        self.confirm_all()
        self.assertEqual(self.state["phase"], "sudden_death")
        self.assertEqual(self.state["timer_tokens_left"], 0)
        self.assertEqual(Game.get_public_view(self.state, "person-0")["eligible_guess_sides"], ["dawn", "dusk"])
        for player_id in self.state["players"]:
            self.assertNotIn("clue", Game.get_legal_actions(self.state, player_id))
            self.assertIn("guess", Game.get_legal_actions(self.state, player_id))
        # A correct guess is checked against the other side's key and keeps sudden death open.
        self.guess("dawn", self.index_of("dusk", "agent"))
        self.assertEqual(self.state["phase"], "sudden_death")
        # Any wrong guess loses, even an innocent bystander.
        self.guess("dawn", self.index_of("dusk", "bystander"))
        self.assertEqual((self.state["phase"], self.state["outcome"], self.state["end_reason"]), ("result", "loss", "sudden_death"))
        self.assertEqual(self.state["score"], 0 + 3 * 0 - 1)

    def test_sudden_death_only_allows_sides_with_partner_words_left(self):
        for card in self.state["board"]:
            if card["key"]["dawn"] == "agent":
                card["agent_found"] = True
        self.play(member(self.state, self.state["active_side"]), "pass")
        self.play(member(self.state, self.state["active_side"]), "pass")
        self.assertEqual(self.state["phase"], "sudden_death")
        self.assertEqual(Game.get_public_view(self.state, "person-0")["eligible_guess_sides"], ["dawn"])
        self.assertEqual(Game.get_legal_actions(self.state, member(self.state, "dusk")), [])
        self.assertEqual(Game.get_legal_actions(self.state, member(self.state, "dawn")), ["guess"])
        self.guess("dawn", self.index_of("dusk", "agent"))
        self.assertEqual(self.state["phase"], "sudden_death")

    def test_all_agents_wins_and_scores_tokens(self):
        for _ in range(6):
            if self.state["phase"] == "result":
                break
            giver_side = self.state["active_side"]
            guess_side = other(giver_side)
            self.clue(number=2)
            for index, card in enumerate(self.state["board"]):
                if card["key"][giver_side] == "agent" and not card["agent_found"]:
                    self.guess(guess_side, index)
                    if self.state["phase"] == "result":
                        break
            if self.state["phase"] == "result":
                break
            self.play(member(self.state, guess_side), "end_turn")
            self.confirm_all()
        self.assertEqual((self.state["outcome"], self.state["end_reason"]), ("win", "all_agents"))
        self.assertEqual(self.state["winner"], list(self.state["players"]))
        self.assertEqual(self.state["agents_found"] if "agents_found" in self.state else Game.get_public_view(self.state, "person-0")["agents_found"], 15)
        self.assertEqual(self.state["score"], self.state["tokens_end_turn"] + 3 * self.state["timer_tokens_left"])
        self.assertGreater(self.state["score"], 5)

    def test_serialization_roundtrip_and_invalid_saves(self):
        for language in ("zh", "en"):
            state = start_game(language=language)
            self.assertEqual(Game.deserialize(Game.serialize(state)), state)
        giver_side = self.state["active_side"]
        self.clue()
        self.assertEqual(Game.deserialize(Game.serialize(self.state)), self.state)
        self.guess(other(giver_side), self.index_of(giver_side, "agent"))
        self.play(member(self.state, other(giver_side)), "end_turn")
        self.assertEqual(Game.deserialize(Game.serialize(self.state)), self.state)
        self.confirm_all()
        giver_side = self.state["active_side"]
        self.clue()
        self.guess(other(giver_side), self.index_of(giver_side, "assassin"))
        self.assertEqual(Game.deserialize(Game.serialize(self.state)), self.state)
        self.confirm_all("confirm_result")
        self.assertEqual(Game.deserialize(Game.serialize(self.state)), self.state)

        def mutate(change):
            bad = copy.deepcopy(self.state)
            change(bad)
            with self.assertRaises(ValueError):
                Game.deserialize(bad)

        mutate(lambda bad: bad.update(version=2))
        mutate(lambda bad: bad.update(game_id="codenames"))
        mutate(lambda bad: bad["board"][0].update(word="not-in-deck"))
        def break_pattern(bad):
            card = next(card for card in bad["board"] if (card["key"]["dawn"], card["key"]["dusk"]) != ("assassin", "assassin"))
            card["key"] = {"dawn": "assassin", "dusk": "assassin"}

        mutate(break_pattern)
        mutate(lambda bad: bad.update(timer_tokens_left=bad["timer_tokens_left"] + 1))
        mutate(lambda bad: next(card for card in bad["board"] if card["key"]["dawn"] != "bystander")["bystander_marks"].append("dawn"))
        mutate(lambda bad: next(card for card in bad["board"] if "agent" not in card["key"].values()).update(agent_found=True))
        mutate(lambda bad: bad["confirmations"].append("ghost"))
        mutate(lambda bad: bad.update(phase="guess", clue=None))
        mutate(lambda bad: bad.update(outcome="win", end_reason="all_agents", winner=list(bad["players"]), score=9))
        mutate(lambda bad: bad.update(game_over=False))
        mutate(lambda bad: bad["history"].append({"turn": 1, "type": "shrug", "side": "dawn"}))
        mutate(lambda bad: bad["players"].popitem())
        mutate(lambda bad: bad.update(passed=["dawn", "dawn"]))
        mutate(lambda bad: bad.update(sudden_death_used="yes"))

    def test_bots_complete_missions_using_only_their_own_view(self):
        viewers = []
        original = Game.get_public_view

        def spy(state, viewer_id):
            viewers.append(viewer_id)
            return original(state, viewer_id)

        with patch.object(Game, "get_public_view", side_effect=spy):
            for language in ("zh", "en"):
                state = start_game(language=language)
                for player in state["players"].values():
                    player["is_bot"] = True
                steps = 0
                while not state["game_over"] and steps < 400:
                    steps += 1
                    for player_id in state["players"]:
                        move = Game.bot_move(state, player_id)
                        if not move:
                            continue
                        _, error = Game.apply_action(state, player_id, move)
                        self.assertIsNone(error)
                        break
                    else:
                        self.fail("bots stalled in phase " + state["phase"])
                self.assertTrue(state["game_over"], f"{language} bot game did not finish")
                self.assertIn(state["outcome"], ("win", "loss"))
                self.assertEqual(Game.deserialize(Game.serialize(state)), state)
        self.assertTrue(set(viewers).issubset(set(state["players"])))



def start_pictures(count=2, language="zh", timer_tokens=9, first_side="random"):
    state = Game.init_game({}, players(count))
    for kind, fields in (("language", {"language": language}), ("edition", {"edition": "pictures"}),
                         ("timer_tokens", {"timer_tokens": timer_tokens}), ("first_side", {"first_side": first_side})):
        _, error = Game.apply_action(state, state["host"], action(state, kind, **fields))
        if error:
            raise AssertionError(error)
    _, error = Game.apply_action(state, state["host"], action(state, "begin"))
    if error:
        raise AssertionError(error)
    return state


class CodenamesDuetPictureTests(unittest.TestCase):
    def play(self, state, player_id, kind, **fields):
        events, error = Game.apply_action(state, player_id, action(state, kind, **fields))
        self.assertIsNone(error)
        self.assertTrue(events)

    def open_index(self, state, side, identity):
        return next(index for index, card in enumerate(state["board"])
                    if card["key"][side] == identity and not card["agent_found"]
                    and side not in card["bystander_marks"])

    def test_edition_setup_is_host_only(self):
        state = Game.init_game({}, players(2))
        host, guest = state["host"], member(state, "dusk")
        self.assertEqual(state["edition"], "words")
        self.assertIn("edition", Game.get_legal_actions(state, host))
        self.assertNotIn("edition", Game.get_legal_actions(state, guest))
        before = copy.deepcopy(state)
        self.assertTrue(Game.apply_action(state, guest, action(state, "edition", edition="pictures"))[1])
        self.assertTrue(Game.apply_action(state, host, action(state, "edition", edition="stickers"))[1])
        self.assertEqual(state, before)
        self.play(state, host, "edition", edition="pictures")
        self.assertEqual(state["edition"], "pictures")
        self.assertEqual(Game.get_public_view(state, host)["edition"], "pictures")
        self.assertEqual(Game.deserialize(Game.serialize(state)), state)

    def test_picture_board_uses_the_original_deck_and_hides_semantics(self):
        state = start_pictures()
        ids = [card["picture_id"] for card in state["board"]]
        pool = {entry["id"] for entry in _pictures()}
        self.assertEqual(len(ids), 25)
        self.assertEqual(len(set(ids)), 25)
        self.assertTrue(set(ids).issubset(pool))
        self.assertEqual([card["word"] for card in state["board"]], [f"Image {index + 1:02d}" for index in range(25)])
        self.assertEqual(Counter((card["key"]["dawn"], card["key"]["dusk"]) for card in state["board"]), Counter(KEY_PATTERN))
        pictures_dir = Path(__file__).parent.parent / "game" / "assets" / "codenames" / "pictures"
        self.assertTrue(all((pictures_dir / f"{picture_id}.svg").is_file() for picture_id in ids))
        for viewer in list(state["players"]) + ["visitor"]:
            view = Game.get_public_view(state, viewer)
            self.assertEqual(view["edition"], "pictures")
            for index, card in enumerate(view["board"]):
                self.assertLessEqual(set(card), {"word", "agent_found", "bystander_marks", "key", "picture_id", "image_url"})
                self.assertEqual(card["picture_id"], ids[index])
                self.assertEqual(card["image_url"], f"/static/codenames/pictures/{ids[index]}.svg?v=2")
            blob = json.dumps(view["board"])
            for hidden in ("tags", "elements", "subject", "drawing"):
                self.assertNotIn(hidden, blob)

    def test_picture_clues_keep_shape_rules_without_word_overlap(self):
        state = start_pictures()
        giver = member(state, state["active_side"])
        self.assertTrue(Game.apply_action(state, giver, action(state, "clue", word="two words", number=1))[1])
        self.assertTrue(Game.apply_action(state, giver, action(state, "clue", word="图01", number=1))[1])
        self.assertEqual(state["phase"], "clue")
        words_state = start_game()
        visible = words_state["board"][0]["word"]
        self.assertTrue(Game.apply_action(words_state, member(words_state, words_state["active_side"]),
                                         action(words_state, "clue", word=visible, number=1))[1])
        self.play(state, giver, "clue", word="森林", number=2)
        self.assertEqual(state["phase"], "guess")

    def test_picture_history_round_trip_and_save_validation(self):
        state = start_pictures()
        giver_side = state["active_side"]
        giver, guesser = member(state, giver_side), member(state, other(giver_side))
        self.play(state, giver, "clue", word="森林", number=2)
        agent, bystander = self.open_index(state, giver_side, "agent"), self.open_index(state, giver_side, "bystander")
        self.play(state, guesser, "guess", index=agent)
        self.play(state, guesser, "guess", index=bystander)
        guesses = [entry for entry in state["history"] if entry["type"] == "guess"]
        self.assertEqual([entry["picture_id"] for entry in guesses],
                         [state["board"][agent]["picture_id"], state["board"][bystander]["picture_id"]])
        self.assertEqual(Game.deserialize(Game.serialize(state)), state)

        def mutate(change):
            bad = copy.deepcopy(state)
            change(bad)
            with self.assertRaises(ValueError):
                Game.deserialize(bad)

        mutate(lambda bad: bad["board"][0].update(picture_id="p999"))
        mutate(lambda bad: bad["board"][1].update(picture_id=bad["board"][0]["picture_id"]))
        mutate(lambda bad: bad["board"][0].update(word="Hedgehog"))
        mutate(lambda bad: bad["board"][0].update(tags=["forest"]))
        mutate(lambda bad: bad["history"][-1].pop("picture_id"))
        mutate(lambda bad: bad["history"][-1].update(picture_id=bad["board"][bystander + 1]["picture_id"]))
        mutate(lambda bad: bad.update(edition="stickers"))
        words_bad = copy.deepcopy(start_game())
        words_bad["board"][0]["picture_id"] = "p001"
        with self.assertRaises(ValueError):
            Game.deserialize(words_bad)
        legacy = copy.deepcopy(start_game())
        legacy.pop("edition")
        self.assertEqual(Game.deserialize(legacy)["edition"], "words")

    def test_bots_complete_picture_missions(self):
        for language in ("zh", "en"):
            state = start_pictures(language=language)
            for player in state["players"].values():
                player["is_bot"] = True
            steps = 0
            while not state["game_over"] and steps < 400:
                steps += 1
                for player_id in state["players"]:
                    move = Game.bot_move(state, player_id)
                    if not move:
                        continue
                    _, error = Game.apply_action(state, player_id, move)
                    self.assertIsNone(error)
                    break
                else:
                    self.fail("bots stalled in phase " + state["phase"])
            self.assertTrue(state["game_over"], f"{language} picture bot game did not finish")
            self.assertIn(state["outcome"], ("win", "loss"))
            self.assertTrue(any(entry["type"] == "clue" for entry in state["history"]))
            self.assertEqual(Game.deserialize(Game.serialize(state)), state)


class CodenamesDuetPictureIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.original_sio, self.original_data = app.sio, app.DATA_DIR
        self.original_rooms, self.original_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_create("alex", {"name": "Alex", "game_type": "codenames_duet"})
        self.room = app.ROOMS[app.SESSIONS["alex"]["room_id"]]
        await app.on_room_join("morgan", {"room_id": self.room.room_id, "name": "Morgan"})
        for member_ in self.room.players:
            member_.ready = True
        await app.on_room_start("alex", {})
        self.state = self.room.game_state
        await app.on_game_action("alex", {"action": action(self.state, "edition", edition="pictures")})
        await app.on_game_action("alex", {"action": action(self.state, "begin")})

    async def asyncTearDown(self):
        app.sio, app.DATA_DIR = self.original_sio, self.original_data
        app.ROOMS.clear()
        app.ROOMS.update(self.original_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.original_sessions)
        self.temp.cleanup()

    async def test_picture_views_reach_each_recipient_and_the_deck_route_is_mounted(self):
        app.sio.emits.clear()
        await app._emit_game_state(self.room)
        messages = [entry for entry in app.sio.emits if entry["event"] == "game:state"]
        self.assertEqual(len(messages), 2)
        for message in messages:
            view = message["payload"]["view"]
            self.assertEqual(view["edition"], "pictures")
            self.assertEqual(len({card["picture_id"] for card in view["board"]}), 25)
            self.assertTrue(all(card["image_url"].startswith("/static/codenames/pictures/") for card in view["board"]))
        self.assertTrue(any(getattr(route, "path", "") == "/static/codenames/pictures" for route in app.fastapi_app.routes))


class CodenamesDuetIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.original_sio, self.original_data = app.sio, app.DATA_DIR
        self.original_rooms, self.original_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_create("alex", {"name": "Alex", "game_type": "codenames_duet"})
        self.room = app.ROOMS[app.SESSIONS["alex"]["room_id"]]
        await app.on_room_join("morgan", {"room_id": self.room.room_id, "name": "Morgan"})
        for member in self.room.players:
            member.ready = True
        await app.on_room_start("alex", {})
        self.state = self.room.game_state
        await app.on_game_action("alex", {"action": action(self.state, "begin")})

    async def asyncTearDown(self):
        app.sio, app.DATA_DIR = self.original_sio, self.original_data
        app.ROOMS.clear()
        app.ROOMS.update(self.original_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.original_sessions)
        self.temp.cleanup()

    async def test_catalog_and_private_recipient_views(self):
        row = next(row for row in await app.api_list_games() if row["game_id"] == "codenames_duet")
        self.assertEqual((row["name_zh"], row["min_players"], row["max_players"]), ("行动代号：二重奏", 2, 4))
        self.assertTrue(row["has_strategic_ai"])
        self.assertIn("cooperative", {tag["id"] for tag in row["tags"]})
        app.sio.emits.clear()
        await app._emit_game_state(self.room)
        messages = [entry for entry in app.sio.emits if entry["event"] == "game:state"]
        self.assertEqual(len(messages), 2)
        for message in messages:
            side = next(player["side"] for player in message["payload"]["view"]["players"]
                        if player["player_id"] == message["payload"]["view"]["you"])
            self.assertEqual([card["key"] for card in message["payload"]["view"]["board"]],
                             [card["key"][side] for card in self.state["board"]])

    async def test_active_save_download_and_load_are_blocked(self):
        self.room.auto_save = True
        app._save_room_state(self.room)
        for cold in (False, True):
            if cold:
                app.ROOMS.clear()
            with self.assertRaises(HTTPException) as caught:
                await app.download_room_save(self.room.room_id)
            self.assertEqual(caught.exception.status_code, 403)
            await app.on_room_load("outsider", {"source_room_id": self.room.room_id})
            self.assertFalse(app.sio.emits[-1]["payload"]["ok"])

    async def test_cold_reconnect_preserves_side_and_private_key(self):
        self.room.auto_save = True
        app._save_room_state(self.room)
        member = self.room.players[1]
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_reconnect("wrong", {"room_id": self.room.room_id, "player_id": member.player_id, "reconnect_token": "wrong"})
        self.assertNotIn("wrong", app.SESSIONS)
        await app.on_room_reconnect("restored", {"room_id": self.room.room_id, "player_id": member.player_id, "reconnect_token": member.reconnect_token})
        self.assertEqual(app.SESSIONS["restored"]["player_id"], member.player_id)
        messages = [entry for entry in app.sio.emits if entry["event"] == "game:state" and entry["to"] == "restored"]
        side = next(player["side"] for player in messages[-1]["payload"]["view"]["players"] if player["player_id"] == member.player_id)
        self.assertTrue(all(card["key"] == self.state["board"][index]["key"][side]
                            for index, card in enumerate(messages[-1]["payload"]["view"]["board"])))

    async def test_result_requires_every_confirmation_before_restart(self):
        giver_side = self.state["active_side"]
        sockets = {player.player_id: player.socket_id for player in self.room.players}
        await app.on_game_action(sockets[member(self.state, giver_side)], {"action": action(self.state, "clue", word="联想", number=1)})
        index = next(index for index, card in enumerate(self.state["board"]) if card["key"][giver_side] == "assassin")
        await app.on_game_action(sockets[member(self.state, other(giver_side))], {"action": action(self.state, "guess", index=index)})
        self.assertEqual(self.room.status, "in_game")
        token = self.state["game_token"]
        await app.on_room_start("alex", {})
        self.assertEqual(self.room.game_state["game_token"], token)
        for player in self.room.players:
            await app.on_game_action(player.socket_id, {"action": action(self.state, "confirm_result")})
        self.assertEqual(self.room.status, "game_over")
        await app.on_room_start("alex", {})
        self.assertEqual(self.room.game_state["phase"], "setup")
        self.assertNotEqual(self.room.game_state["game_token"], token)

    async def test_bot_final_confirmation_notifies_room_controls(self):
        giver_side = self.state["active_side"]
        Game.apply_action(self.state, member(self.state, giver_side), action(self.state, "clue", word="联想", number=1))
        index = next(index for index, card in enumerate(self.state["board"]) if card["key"][giver_side] == "assassin")
        Game.apply_action(self.state, member(self.state, other(giver_side)), action(self.state, "guess", index=index))
        bot = self.room.players[-1]
        Game.apply_action(self.state, self.room.players[0].player_id, action(self.state, "confirm_result"))
        bot.is_bot = True
        app.sio.emits.clear()
        runners = []
        with patch.object(app.asyncio, "create_task", side_effect=runners.append):
            await app._maybe_run_bots(self.room)
        await runners[0]
        self.assertEqual(self.room.status, "game_over")
        notifications = [entry for entry in app.sio.emits if entry["event"] == "room:state"]
        self.assertTrue(any(entry["payload"]["status"] == "game_over" for entry in notifications))

    async def test_server_rejects_wrong_side_even_with_schema_checks_disabled(self):
        before = copy.deepcopy(self.room.game_state)
        guesser = member(self.state, other(self.state["active_side"]))
        socket_id = next(player.socket_id for player in self.room.players if player.player_id == guesser)
        for skip in (False, True):
            await app.on_game_action(socket_id, {"action": action(self.state, "clue", word="联想", number=1), "skip_validation": skip})
            self.assertEqual(self.room.game_state, before)


if __name__ == "__main__":
    unittest.main()
