import copy
import json
import random
from collections import Counter
import unittest
from unittest import mock

from jsonschema import Draft7Validator

from game import dnup
from game.dnup import (
    ACTION_SCHEMA, CARDS, CONFIG_SCHEMA, DnupGame as Game, STAR_CARD_ID,
    deck_for, other_value,
)


def make_players(count, bots_from=1):
    return [
        {"player_id": "p{}".format(index), "name": "Player {}".format(index + 1),
         "seat": index, "is_bot": index >= bots_from}
        for index in range(count)
    ]


def make_state(count=3, seed="test", bots_from=1):
    return Game.init_game({"seed": seed}, make_players(count, bots_from))


def pick(value, used, count=1):
    """Card instances showing an active value, without repeating a card id."""
    picked = []
    for card in CARDS:
        if len(picked) == count:
            break
        if value in card["values"] and card["id"] not in used:
            used.add(card["id"])
            picked.append({"id": card["id"], "value": value})
    if len(picked) != count:
        raise AssertionError("not enough cards showing {}".format(value))
    return picked


def all_cards(state):
    found = []
    for player in state["players"].values():
        found.extend(player["hand"])
    for entry in state["table"].values():
        found.extend(entry["cards"])
    found.extend(state["discard"])
    return found


def quick_bot():
    """One rollout per move, so the tests exercise the search without the wait."""
    return mock.patch.multiple(dnup, _BOT_STAGES=(1,), _BOT_TIME_BUDGET=0.0)


def bare_state(count=3, bots_from=1):
    """A started game with every card moved out of the hands."""
    state = make_state(count, "test", bots_from)
    state["table"] = {}
    state["discard"] = []
    for player in state["players"].values():
        player["hand"] = []
    state["current_turn"] = "p0"
    state["current_area"] = 1
    state["starter"] = "p0"
    state["starter_order"] = [pid for pid in state["turn_order"] if pid != "p0"]
    state["starter_order"].insert(0, "p0")
    return state


class DnupSetupTests(unittest.TestCase):
    def test_deck_sizes_follow_the_removal_symbols(self):
        self.assertEqual(len(CARDS), 40)
        self.assertEqual(len(deck_for(5)), 40)
        self.assertEqual(len(deck_for(4)), 32)
        self.assertEqual(len(deck_for(3)), 30)
        self.assertEqual(len(deck_for(2)), 20)
        dots = [card["dots"] for card in CARDS]
        self.assertEqual(dots.count(5), 8)
        self.assertEqual(dots.count(4), 2)
        self.assertEqual(dots.count(3), 10)
        self.assertEqual(dots.count(0), 20)

    def test_every_value_appears_eight_times(self):
        for value in range(1, 11):
            total = sum(1 for card in CARDS for face in card["values"] if face == value)
            self.assertEqual(total, 8, "value {}".format(value))

    def test_star_card_is_never_removed(self):
        star = CARDS[STAR_CARD_ID]
        self.assertEqual(star["values"], [1, 5])
        self.assertEqual(star["dots"], 0)
        for count in (2, 3, 4, 5):
            self.assertIn(STAR_CARD_ID, [card["id"] for card in deck_for(count)])

    def test_deal_and_starter(self):
        for count, hand_size in ((2, 10), (3, 10), (4, 8), (5, 8)):
            with self.subTest(count=count):
                state = make_state(count)
                self.assertEqual({len(p["hand"]) for p in state["players"].values()}, {hand_size})
                self.assertEqual(sorted(card["id"] for card in all_cards(state)),
                                 sorted(card["id"] for card in deck_for(count)))
                starter = state["current_turn"]
                self.assertTrue(any(c["id"] == STAR_CARD_ID for c in state["players"][starter]["hand"]))
                self.assertEqual(state["areas_per_player"], 2 if count == 2 else 1)
                self.assertEqual(state["current_area"], 2 if count == 2 else 1)

    def test_seeded_setup_is_reproducible(self):
        self.assertEqual(make_state(4, "abc"), make_state(4, "abc"))

    def test_invalid_setup(self):
        for count in (0, 1, 6):
            with self.subTest(count=count), self.assertRaises(ValueError):
                make_state(count)
        for cfg in ({"seed": True}, {"seed": []}, {"seed": ""}, {"unknown": 1}, []):
            with self.subTest(config=cfg), self.assertRaises(ValueError):
                Game.init_game(cfg, make_players(3))
        with self.assertRaises(ValueError):
            Game.init_game({}, [{"player_id": "same"}] * 3)

    def test_schemas_are_valid(self):
        Draft7Validator.check_schema(ACTION_SCHEMA)
        Draft7Validator.check_schema(CONFIG_SCHEMA)


class DnupRuleTests(unittest.TestCase):
    def setUp(self):
        self.state = bare_state(3)
        self.used = set()

    def assert_conserved(self, state=None):
        state = state or self.state
        self.assertEqual(sorted(card["id"] for card in all_cards(state)), sorted(self.used))

    def test_play_a_set_and_discard_it_next_turn(self):
        self.state["players"]["p0"]["hand"] = pick(4, self.used, 3)
        self.state["players"]["p1"]["hand"] = pick(7, self.used, 1)
        self.state["players"]["p2"]["hand"] = pick(9, self.used, 1)
        _, error = Game.apply_action(self.state, "p0", {"type": "play", "cards": [c["id"] for c in self.state["players"]["p0"]["hand"][:2]]})
        self.assertIsNone(error)
        self.assertEqual(len(self.state["players"]["p0"]["hand"]), 1)
        entry = self.state["table"]["p0:1"]
        self.assertEqual((entry["owner"], entry["area"], len(entry["cards"])), ("p0", 1, 2))
        self.assertEqual(self.state["current_turn"], "p1")
        Game.apply_action(self.state, "p1", {"type": "rotate"})
        Game.apply_action(self.state, "p2", {"type": "rotate"})
        # Back to p0: the previous set is discarded before the new action.
        self.assertEqual(self.state["current_turn"], "p0")
        self.assertNotIn("p0:1", self.state["table"])
        self.assertEqual(len(self.state["discard"]), 2)
        self.assert_conserved()

    def test_play_must_beat_a_set_of_the_same_size(self):
        self.state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(6, self.used, 2)}
        self.state["players"]["p0"]["hand"] = pick(4, self.used, 2) + pick(9, self.used, 1)
        before = copy.deepcopy(self.state)
        _, error = Game.apply_action(self.state, "p0", {"type": "play", "cards": [c["id"] for c in self.state["players"]["p0"]["hand"][:2]]})
        self.assertIsNotNone(error)
        self.assertEqual(self.state, before)
        # A single card of a different size is always allowed.
        _, error = Game.apply_action(self.state, "p0", {"type": "play", "cards": [self.state["players"]["p0"]["hand"][2]["id"]]})
        self.assertIsNone(error)
        self.assertEqual(len(self.state["table"]["p0:1"]["cards"]), 1)

    def test_beaten_set_returns_rotated(self):
        self.state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(3, self.used, 2)}
        self.state["players"]["p1"]["hand"] = pick(8, self.used, 1)
        self.state["players"]["p0"]["hand"] = pick(9, self.used, 2)
        _, error = Game.apply_action(self.state, "p0", {"type": "play", "cards": [c["id"] for c in self.state["players"]["p0"]["hand"]]})
        self.assertIsNone(error)
        self.assertNotIn("p1:1", self.state["table"])
        returned = self.state["players"]["p1"]["hand"][1:]
        for card in returned:
            self.assertEqual(card["value"], other_value(card["id"], 3))
        self.assert_conserved()

    def test_add_one_matching_card(self):
        target = pick(5, self.used, 2)
        self.state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": target}
        self.state["players"]["p0"]["hand"] = pick(5, self.used, 1) + pick(2, self.used, 1)
        added = self.state["players"]["p0"]["hand"][0]["id"]
        _, error = Game.apply_action(self.state, "p0", {"type": "add", "card": added, "target_player": "p1"})
        self.assertIsNone(error)
        self.assertEqual([c["id"] for c in self.state["players"]["p0"]["hand"]], [self.state["players"]["p0"]["hand"][0]["id"]])
        # The owner discards the grown set when their own turn starts.
        self.assertEqual(self.state["current_turn"], "p1")
        self.assertNotIn("p1:1", self.state["table"])
        self.assertEqual(len(self.state["discard"]), 3)
        self.assert_conserved()

    def test_add_rejects_a_card_of_the_wrong_value(self):
        self.state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(5, self.used, 2)}
        self.state["players"]["p0"]["hand"] = pick(2, self.used, 1)
        before = copy.deepcopy(self.state)
        _, error = Game.apply_action(self.state, "p0", {"type": "add", "card": self.state["players"]["p0"]["hand"][0]["id"], "target_player": "p1"})
        self.assertIsNotNone(error)
        self.assertEqual(self.state, before)

    def test_add_is_blocked_by_a_bigger_set_of_the_new_size(self):
        self.state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(5, self.used, 1)}
        self.state["table"]["p2:1"] = {"owner": "p2", "area": 1, "cards": pick(7, self.used, 2)}
        self.state["players"]["p0"]["hand"] = pick(5, self.used, 1)
        before = copy.deepcopy(self.state)
        _, error = Game.apply_action(self.state, "p0", {"type": "add", "card": self.state["players"]["p0"]["hand"][0]["id"], "target_player": "p1"})
        self.assertIsNotNone(error)
        self.assertEqual(self.state, before)

    def test_add_can_beat_another_set(self):
        self.state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(5, self.used, 2)}
        self.state["table"]["p2:1"] = {"owner": "p2", "area": 1, "cards": pick(3, self.used, 3)}
        self.state["players"]["p2"]["hand"] = pick(8, self.used, 1)
        self.state["players"]["p0"]["hand"] = pick(5, self.used, 1)
        _, error = Game.apply_action(self.state, "p0", {"type": "add", "card": self.state["players"]["p0"]["hand"][0]["id"], "target_player": "p1"})
        self.assertIsNone(error)
        self.assertNotIn("p2:1", self.state["table"])
        self.assertEqual(len(self.state["players"]["p2"]["hand"]), 4)
        self.assert_conserved()

    def test_take_an_opponent_set_rotated(self):
        self.state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(3, self.used, 2)}
        self.state["players"]["p0"]["hand"] = pick(8, self.used, 1)
        _, error = Game.apply_action(self.state, "p0", {"type": "take", "target_player": "p1"})
        self.assertIsNone(error)
        self.assertNotIn("p1:1", self.state["table"])
        taken = self.state["players"]["p0"]["hand"][1:]
        self.assertEqual(len(taken), 2)
        for card in taken:
            self.assertEqual(card["value"], other_value(card["id"], 3))
        self.assert_conserved()

    def test_cannot_target_your_own_set(self):
        self.state["table"]["p0:1"] = {"owner": "p0", "area": 1, "cards": pick(5, self.used, 1)}
        self.state["players"]["p0"]["hand"] = pick(5, self.used, 1) + pick(2, self.used, 1)
        for action in ({"type": "add", "card": self.state["players"]["p0"]["hand"][0]["id"], "target_player": "p0"},
                       {"type": "take", "target_player": "p0"}):
            with self.subTest(action=action):
                before = copy.deepcopy(self.state)
                _, error = Game.apply_action(self.state, "p0", action)
                self.assertIsNotNone(error)
                self.assertEqual(self.state, before)

    def test_rotate_swaps_every_value(self):
        self.state["players"]["p0"]["hand"] = pick(4, self.used, 2)
        before = [(c["id"], c["value"]) for c in self.state["players"]["p0"]["hand"]]
        _, error = Game.apply_action(self.state, "p0", {"type": "rotate"})
        self.assertIsNone(error)
        for card, (card_id, value) in zip(self.state["players"]["p0"]["hand"], before):
            self.assertEqual(card["id"], card_id)
            self.assertEqual(card["value"], other_value(card_id, value))

    def test_mixed_values_cannot_form_a_set(self):
        self.state["players"]["p0"]["hand"] = pick(4, self.used, 1) + pick(9, self.used, 1)
        before = copy.deepcopy(self.state)
        _, error = Game.apply_action(self.state, "p0", {"type": "play", "cards": [c["id"] for c in self.state["players"]["p0"]["hand"]]})
        self.assertIsNotNone(error)
        self.assertEqual(self.state, before)

    def test_invalid_actions_never_mutate(self):
        self.state["players"]["p0"]["hand"] = pick(4, self.used, 2)
        hand_ids = [c["id"] for c in self.state["players"]["p0"]["hand"]]
        invalid = [None, [], {}, {"type": []}, {"type": "pass"}, {"type": "play"},
                   {"type": "play", "cards": hand_ids, "area": 2},
                   {"type": "play", "cards": [hand_ids[0], 99]},
                   {"type": "play", "cards": [hand_ids[0], hand_ids[0]]},
                   {"type": "add", "card": hand_ids[0], "target_player": "nobody"},
                   {"type": "take", "target_player": "p1"},
                   {"type": "next_round"}, {"type": "play_again"}]
        for action in invalid:
            with self.subTest(action=action):
                before = copy.deepcopy(self.state)
                _, error = Game.apply_action(self.state, "p0", action)
                self.assertIsNotNone(error)
                self.assertEqual(self.state, before)
        for player_id in ("p1", "visitor"):
            with self.subTest(player=player_id):
                before = copy.deepcopy(self.state)
                _, error = Game.apply_action(self.state, player_id, {"type": "rotate"})
                self.assertIsNotNone(error)
                self.assertEqual(self.state, before)


class DnupRoundTests(unittest.TestCase):
    def setUp(self):
        self.used = set()

    def test_first_finisher_scores_two_and_second_one(self):
        state = bare_state(3)
        state["players"]["p0"]["hand"] = pick(4, self.used, 1)
        state["players"]["p1"]["hand"] = pick(9, self.used, 2)
        state["players"]["p2"]["hand"] = pick(3, self.used, 3)
        Game.apply_action(state, "p0", {"type": "play", "cards": [state["players"]["p0"]["hand"][0]["id"]]})
        self.assertTrue(state["players"]["p0"]["finished"])
        self.assertEqual(state["players"]["p0"]["tokens"], 2)
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["current_turn"], "p1")
        # A single 9 beats the finished player's single 4, which is discarded.
        Game.apply_action(state, "p1", {"type": "play", "cards": [state["players"]["p1"]["hand"][0]["id"]]})
        self.assertNotIn("p0:1", state["table"])
        Game.apply_action(state, "p2", {"type": "play", "cards": [c["id"] for c in state["players"]["p2"]["hand"][:2]]})
        # p0 is out, so their turn is skipped.
        self.assertEqual(state["current_turn"], "p1")
        Game.apply_action(state, "p1", {"type": "play", "cards": [state["players"]["p1"]["hand"][0]["id"]]})
        self.assertEqual(state["phase"], "round_summary")
        self.assertEqual(state["players"]["p1"]["tokens"], 1)
        self.assertIsNone(state["current_turn"])
        self.assertEqual(state["round_summary"]["awards"][0]["player_id"], "p0")

    def test_finished_players_set_is_discarded_when_beaten(self):
        state = bare_state(3)
        state["players"]["p0"]["hand"] = pick(2, self.used, 2)
        state["players"]["p1"]["hand"] = pick(9, self.used, 2)
        state["players"]["p2"]["hand"] = pick(5, self.used, 1)
        Game.apply_action(state, "p0", {"type": "play", "cards": [c["id"] for c in state["players"]["p0"]["hand"]]})
        self.assertTrue(state["players"]["p0"]["finished"])
        self.assertIn("p0:1", state["table"])
        Game.apply_action(state, "p1", {"type": "play", "cards": [c["id"] for c in state["players"]["p1"]["hand"]]})
        self.assertNotIn("p0:1", state["table"])
        self.assertEqual(len(state["players"]["p0"]["hand"]), 0)
        self.assertEqual(len(state["discard"]), 2)

    def test_finished_players_set_cannot_be_added_to_or_taken(self):
        state = bare_state(3)
        state["players"]["p0"]["hand"] = pick(4, self.used, 1)
        state["players"]["p1"]["hand"] = pick(4, self.used, 1) + pick(7, self.used, 1)
        state["players"]["p2"]["hand"] = pick(8, self.used, 1)
        Game.apply_action(state, "p0", {"type": "play", "cards": [state["players"]["p0"]["hand"][0]["id"]]})
        self.assertEqual(state["current_turn"], "p1")
        for action in ({"type": "add", "card": state["players"]["p1"]["hand"][0]["id"], "target_player": "p0"},
                       {"type": "take", "target_player": "p0"}):
            with self.subTest(action=action):
                before = copy.deepcopy(state)
                _, error = Game.apply_action(state, "p1", action)
                self.assertIsNotNone(error)
                self.assertEqual(state, before)

    def test_next_round_needs_every_player(self):
        state = make_state(3)
        state["phase"] = "round_summary"
        state["next_round_ready"] = []
        state["round_summary"] = {"round_number": 1}
        self.assertEqual(Game.get_legal_actions(state, "p0"), ["next_round"])
        Game.apply_action(state, "p0", {"type": "next_round"})
        self.assertEqual(Game.get_legal_actions(state, "p0"), [])
        self.assertEqual(state["phase"], "round_summary")
        Game.apply_action(state, "p1", {"type": "next_round"})
        Game.apply_action(state, "p2", {"type": "next_round"})
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["round_number"], 2)
        self.assertEqual({len(p["hand"]) for p in state["players"].values()}, {10})

    def test_reaching_the_target_ends_the_game_at_once(self):
        state = bare_state(3)
        state["players"]["p0"]["tokens"] = 3
        state["players"]["p0"]["hand"] = pick(4, self.used, 1)
        state["players"]["p1"]["hand"] = pick(6, self.used, 1)
        state["players"]["p2"]["hand"] = pick(8, self.used, 1)
        Game.apply_action(state, "p0", {"type": "play", "cards": [state["players"]["p0"]["hand"][0]["id"]]})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(state["winner_ids"], ["p0"])
        self.assertEqual(state["players"]["p0"]["tokens"], 5)

    def test_play_again_requires_every_human_to_confirm(self):
        state = make_state(3, bots_from=99)
        state["phase"] = "game_over"
        state["game_over"] = True
        state["confirm_ready"] = []
        state["rematch_ready"] = []
        self.assertEqual(Game.get_legal_actions(state, "p0"), ["confirm_results"])
        Game.apply_action(state, "p0", {"type": "confirm_results"})
        self.assertEqual(Game.get_legal_actions(state, "p0"), [])
        self.assertEqual(Game.get_legal_actions(state, "p1"), ["confirm_results"])
        Game.apply_action(state, "p1", {"type": "confirm_results"})
        self.assertEqual(Game.get_legal_actions(state, "p1"), [])
        self.assertEqual(Game.get_legal_actions(state, "p2"), ["confirm_results"])
        Game.apply_action(state, "p2", {"type": "confirm_results"})
        self.assertEqual(Game.get_legal_actions(state, "p2"), ["play_again"])
        Game.apply_action(state, "p2", {"type": "play_again"})
        self.assertFalse(state["game_over"])
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["round_number"], 1)


class DnupTwoPlayerTests(unittest.TestCase):
    def setUp(self):
        self.used = set()

    def test_two_areas_and_turn_order(self):
        state = make_state(2)
        starter = state["current_turn"]
        other = [pid for pid in state["turn_order"] if pid != starter][0]
        self.assertEqual(state["current_area"], 2)
        state["players"][starter]["hand"] = pick(4, self.used, 3)
        state["players"][other]["hand"] = pick(7, self.used, 3)
        Game.apply_action(state, starter, {"type": "rotate"})
        self.assertEqual((state["current_turn"], state["current_area"]), (other, 1))
        Game.apply_action(state, other, {"type": "rotate"})
        self.assertEqual((state["current_turn"], state["current_area"]), (other, 2))
        Game.apply_action(state, other, {"type": "rotate"})
        self.assertEqual((state["current_turn"], state["current_area"]), (starter, 1))
        Game.apply_action(state, starter, {"type": "rotate"})
        self.assertEqual((state["current_turn"], state["current_area"]), (starter, 2))
        Game.apply_action(state, starter, {"type": "rotate"})
        self.assertEqual((state["current_turn"], state["current_area"]), (other, 1))

    def test_own_sets_can_conflict(self):
        state = bare_state(2)
        state["current_area"] = 2
        state["table"]["p0:1"] = {"owner": "p0", "area": 1, "cards": pick(4, self.used, 1)}
        state["players"]["p0"]["hand"] = pick(4, self.used, 1) + pick(9, self.used, 1)
        state["players"]["p1"]["hand"] = pick(7, self.used, 2)
        _, error = Game.apply_action(state, "p0", {"type": "play", "cards": [state["players"]["p0"]["hand"][0]["id"]]})
        self.assertIsNotNone(error)
        _, error = Game.apply_action(state, "p0", {"type": "play", "cards": [state["players"]["p0"]["hand"][1]["id"]]})
        self.assertIsNone(error)
        self.assertNotIn("p0:1", state["table"])
        # The beaten card comes back rotated, next to the card that was not played.
        self.assertEqual(len(state["players"]["p0"]["hand"]), 2)
        self.assertEqual(state["table"]["p0:2"]["cards"][0]["value"], 9)

    def test_round_ends_when_a_hand_is_empty(self):
        state = bare_state(2)
        state["players"]["p0"]["hand"] = pick(4, self.used, 1)
        state["players"]["p1"]["hand"] = pick(7, self.used, 2)
        Game.apply_action(state, "p0", {"type": "play", "cards": [state["players"]["p0"]["hand"][0]["id"]]})
        self.assertEqual(state["phase"], "round_summary")
        self.assertEqual(state["players"]["p0"]["tokens"], 1)
        self.assertEqual(state["target_tokens"], 2)

    def test_two_round_wins_end_the_game(self):
        state = bare_state(2)
        state["players"]["p0"]["tokens"] = 1
        state["players"]["p0"]["hand"] = pick(4, self.used, 1)
        state["players"]["p1"]["hand"] = pick(7, self.used, 2)
        Game.apply_action(state, "p0", {"type": "play", "cards": [state["players"]["p0"]["hand"][0]["id"]]})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner_ids"], ["p0"])


class DnupViewAndBotTests(unittest.TestCase):
    def test_view_hides_other_hands(self):
        state = make_state(4)
        view = Game.get_public_view(state, "p0")
        self.assertEqual(view["game_id"], "dnup")
        self.assertEqual(len(view["your_hand"]), 8)
        others = [player for player in view["players"] if player["player_id"] != "p0"]
        self.assertTrue(all(player["hand"] is None for player in others))
        self.assertTrue(all(player["hand_count"] == 8 for player in others))
        for entry in view["your_hand"]:
            self.assertEqual(sorted([entry["value"], entry["other"]]),
                             sorted(CARDS[entry["id"]]["values"]))

    def test_view_reports_legal_options(self):
        state = bare_state(3)
        state["table"]["p1:1"] = {"owner": "p1", "area": 1, "cards": pick(5, set(), 1)}
        state["players"]["p0"]["hand"] = pick(5, set(), 1) + pick(9, set(), 1)
        view = Game.get_public_view(state, "p0")
        self.assertIn("play", view["legal_actions"])
        self.assertIn("add", view["legal_actions"])
        self.assertIn("take", view["legal_actions"])
        self.assertIn("rotate", view["legal_actions"])
        self.assertEqual(view["legal_adds"][0]["target_player"], "p1")
        self.assertEqual(view["legal_takes"][0]["count"], 1)

    def test_serialize_round_trip(self):
        state = make_state(4)
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(restored, state)
        self.assertEqual(Game.get_public_view(restored, "p0"), Game.get_public_view(state, "p0"))

    def test_bot_moves_are_legal_and_games_finish(self):
        with quick_bot():
            for count in (2, 3, 4, 5):
                with self.subTest(count=count):
                    state = make_state(count, "bot-{}".format(count), bots_from=0)
                    guard = 0
                    while not state["game_over"] and guard < 4000:
                        guard += 1
                        player_id = state["current_turn"]
                        if player_id is None:
                            for pid in state["turn_order"]:
                                action = Game.bot_move(state, pid)
                                if action:
                                    Game.apply_action(state, pid, action)
                            continue
                        action = Game.bot_move(state, player_id)
                        self.assertIsNotNone(action)
                        _, error = Game.apply_action(state, player_id, action)
                        self.assertIsNone(error)
                        self.assertEqual(sorted(card["id"] for card in all_cards(state)),
                                         sorted(card["id"] for card in deck_for(count)))
                    self.assertTrue(state["game_over"], "game did not finish")
                    self.assertTrue(state["winner_ids"])
                    self.assertEqual(state["phase"], "game_over")

    def test_bot_choice_is_stable(self):
        state = make_state(4, "stable", bots_from=0)
        player_id = state["current_turn"]
        with quick_bot():
            self.assertEqual(Game.bot_move(state, player_id), Game.bot_move(state, player_id))

    def test_bot_ignores_hidden_cards(self):
        """The same public table must give the same move, whatever the others hold."""
        state = make_state(4, "hidden", bots_from=0)
        player_id = state["current_turn"]
        others = [pid for pid in state["turn_order"] if pid != player_id]
        pool = [card for card in deck_for(4)
                if card["id"] not in {held["id"] for held in state["players"][player_id]["hand"]}]
        rng = random.Random("shuffle")
        rng.shuffle(pool)
        swapped = copy.deepcopy(state)
        index = 0
        for pid in others:
            size = len(swapped["players"][pid]["hand"])
            swapped["players"][pid]["hand"] = [
                {"id": card["id"], "value": card["values"][rng.randrange(2)]}
                for card in pool[index:index + size]
            ]
            index += size
        self.assertNotEqual(swapped["players"][others[0]]["hand"], state["players"][others[0]]["hand"])
        with quick_bot():
            self.assertEqual(Game.bot_move(state, player_id), Game.bot_move(swapped, player_id))

    def test_bot_empties_its_hand_when_it_can(self):
        state = bare_state(3)
        used = set()
        pair = pick(7, used, 2)
        state["players"]["p0"]["hand"] = pair + pick(4, used, 1)
        state["players"]["p1"]["hand"] = pick(2, used, 2) + pick(5, used, 2)
        state["players"]["p2"]["hand"] = pick(3, used, 2) + pick(6, used, 2)
        with quick_bot():
            action = Game.bot_move(state, "p0")
        self.assertEqual(action["type"], "play")
        self.assertEqual(sorted(action["cards"]), sorted(card["id"] for card in pair))

    def test_bot_does_not_go_round_in_circles(self):
        """Two bots that both prefer a stalemate to losing must still finish the round.

        p0 holds a single 5 and p1 holds a 5 that p0 has seen coming back from
        the table, with p1's 9 lying in front of p1.  If p0 takes the 9 and
        plays the 10, p1 takes it back and replays it, and the two bots can
        repeat that for ever.
        """
        state = make_state(2, "loop", bots_from=0)
        for player in state["players"].values():
            player["hand"] = []
        state["table"] = {"p1:2": {"owner": "p1", "area": 2, "cards": [{"id": 39, "value": 9}]}}
        state["players"]["p0"]["hand"] = [{"id": 10, "value": 5}]
        state["players"]["p1"]["hand"] = [{"id": 0, "value": 5}]
        state["current_turn"] = "p0"
        state["current_area"] = 1
        state["turn_step"] = 3  # p0 acts in area 1 and then again in area 2
        state["starter"] = "p0"
        state["starter_order"] = ["p0", "p1"]
        state["history"] = [
            {"type": "round_start", "player_id": "p0", "round": 1, "number": 0},
            {"type": "play", "player_id": "p0", "area": 1, "value": 1, "count": 1,
             "cards": [{"id": 0, "value": 1, "other": 5, "star": True}], "number": 1},
            {"type": "take", "player_id": "p1", "target_player": "p0", "area": 1, "count": 1, "value": 5,
             "cards": [{"id": 0, "value": 5, "other": 1, "star": True}], "number": 2},
            {"type": "play", "player_id": "p0", "area": 2, "value": 10, "count": 1,
             "cards": [{"id": 39, "value": 10, "other": 9, "star": False}], "number": 3},
            {"type": "take", "player_id": "p1", "target_player": "p0", "area": 2, "count": 1, "value": 9,
             "cards": [{"id": 39, "value": 9, "other": 10, "star": False}], "number": 4},
            {"type": "play", "player_id": "p1", "area": 2, "value": 9, "count": 1,
             "cards": [{"id": 39, "value": 9, "other": 10, "star": False}], "number": 5},
        ]
        state["round_log"] = list(state["history"])
        self.assertEqual(dnup._known_cards(state)["p1"], {0: 5})
        with quick_bot():
            for _ in range(60):
                if state["phase"] != "playing":
                    break
                player_id = state["current_turn"]
                _, error = Game.apply_action(state, player_id, Game.bot_move(state, player_id))
                self.assertIsNone(error)
        self.assertNotEqual(state["phase"], "playing", "the bots kept taking the same sets")
        self.assertLessEqual(max(Counter(state["positions"]).values()), 4, "a position came back too often")

    def test_positions_are_recorded_for_real_games_only(self):
        state = make_state(3, "positions")
        player_id = state["current_turn"]
        clone = dnup._clone_for_search(state)
        Game.apply_action(clone, player_id, dnup._policy_action(clone, player_id))
        self.assertEqual(state["positions"], [])
        Game.apply_action(state, player_id, dnup._policy_action(state, player_id))
        self.assertEqual(len(state["positions"]), 1)
        self.assertEqual(state["positions"][0], dnup._public_signature(state))


class DnupBotSearchTests(unittest.TestCase):
    def test_clone_for_search_leaves_the_original_alone(self):
        state = make_state(4, "clone")
        before = copy.deepcopy(state)
        clone = dnup._clone_for_search(state)
        player_id = clone["current_turn"]
        _, error = Game.apply_action(clone, player_id, dnup._policy_action(clone, player_id))
        self.assertIsNone(error)
        self.assertEqual(state, before)
        self.assertEqual(sorted(card["id"] for card in all_cards(clone)),
                         sorted(card["id"] for card in deck_for(4)))

    def test_bot_works_after_a_save_and_load(self):
        state = make_state(3, "saved", bots_from=0)
        for _ in range(12):
            player_id = state["current_turn"]
            _, error = Game.apply_action(state, player_id, dnup._policy_action(state, player_id))
            self.assertIsNone(error)
        self.assertTrue(state["positions"])
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(restored, state)
        with quick_bot():
            action = Game.bot_move(restored, restored["current_turn"])
        _, error = Game.apply_action(restored, restored["current_turn"], action)
        self.assertIsNone(error)

    def test_greedy_policy_moves_are_always_legal(self):
        for count in (2, 3, 5):
            with self.subTest(count=count):
                state = make_state(count, "policy-{}".format(count), bots_from=0)
                guard = 0
                while not state["game_over"] and guard < 6000:
                    guard += 1
                    player_id = state["current_turn"]
                    if player_id is None:
                        for pid in state["turn_order"]:
                            Game.apply_action(state, pid, {"type": "next_round"})
                        continue
                    action = dnup._policy_action(state, player_id)
                    _, error = Game.apply_action(state, player_id, action)
                    self.assertIsNone(error, "{} chose {}".format(player_id, action))
                self.assertTrue(state["game_over"], "game did not finish")

    def test_known_cards_are_really_in_those_hands(self):
        checked = 0
        with quick_bot():
            for count in (2, 3, 5):
                with self.subTest(count=count):
                    state = make_state(count, "known-{}".format(count), bots_from=0)
                    guard = 0
                    while not state["game_over"] and guard < 4000:
                        guard += 1
                        player_id = state["current_turn"]
                        if player_id is None:
                            for pid in state["turn_order"]:
                                Game.apply_action(state, pid, {"type": "next_round"})
                            continue
                        for viewer in state["turn_order"]:
                            if viewer == player_id:
                                continue
                            for owner, hand in dnup._known_cards(state).items():
                                real = {card["id"]: card["value"] for card in state["players"][owner]["hand"]}
                                for card_id, value in hand.items():
                                    checked += 1
                                    self.assertEqual(real.get(card_id), value,
                                                     "{} is not in {}'s hand".format(card_id, owner))
                        _, error = Game.apply_action(state, player_id, Game.bot_move(state, player_id))
                        self.assertIsNone(error)
        self.assertGreater(checked, 100)


if __name__ == "__main__":
    unittest.main()
