import copy
import json
import unittest

from jsonschema import Draft7Validator

from game.registry import get_game
from game.turn_the_tide import (
    ACTION_SCHEMA,
    HAND_SIZE,
    PRESERVER_TOKENS,
    TIDE_DECK,
    WEATHER,
    TurnTheTideGame as Game,
    preserver_halves,
    starting_preservers,
)


def players(count=3):
    names = ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye"]
    return [{"player_id": f"player-{index}", "name": names[index], "seat": index} for index in range(count)]


def setup(count=3, seed=5, **config):
    return Game.init_game({"seed": seed, **config}, players(count))


def move(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(error)
    return events


def play_all(state, choices):
    for player_id, card in choices.items():
        move(state, player_id, "play", card=card)


def finish_round(state):
    for player_id in state["turn_order"]:
        move(state, player_id, "next_round")


class TurnTheTideSetupTests(unittest.TestCase):
    def test_registered_and_seeded_setup(self):
        self.assertIs(get_game(Game.game_id).module, Game)
        for count in range(Game.min_players, Game.max_players + 1):
            state = Game.init_game({"seed": 17}, players(count))
            self.assertEqual(state, Game.init_game({"seed": 17}, players(count)))
            self.assertEqual(len(state["players"]), count)
            self.assertEqual(state["round"], 1)
            self.assertEqual(state["hand"], 1)
            self.assertEqual(state["stage"], "playing")
            self.assertEqual(len(state["tide_cards"]), 2)
            self.assertEqual(len(state["tide_deck"]), len(TIDE_DECK) - 2)
        for config in ({"seed": True}, {"unknown": 1}, {"seed": "x"}, {"show_history": "yes"}):
            with self.assertRaises(ValueError):
                Game.init_game(config, players())
        with self.assertRaises(ValueError):
            Game.init_game({}, players(2)[:1] * 2)
        for count in (2, 6):
            with self.assertRaises(ValueError):
                Game.init_game({}, players(count))

    def test_card_data_matches_the_printed_cards(self):
        self.assertEqual(sorted(WEATHER), list(range(1, 61)))
        self.assertEqual(HAND_SIZE, 12)
        self.assertEqual(PRESERVER_TOKENS, 24)
        for value in range(1, 61):
            expected = 2 if 25 <= value <= 36 else 1 if 13 <= value <= 48 else 0
            self.assertEqual(preserver_halves(value), expected, value)
        self.assertEqual(sum(preserver_halves(value) for value in WEATHER), PRESERVER_TOKENS * 2)
        self.assertEqual(sorted(TIDE_DECK), [value for value in range(1, 13) for unused in range(2)])

    def test_deal_gives_twelve_unique_cards_and_preservers(self):
        for count in range(3, 6):
            state = setup(count, seed=3)
            dealt = [card for player in state["players"].values() for card in player["hand"]]
            self.assertEqual(len(dealt), HAND_SIZE * count)
            self.assertEqual(len(set(dealt)), len(dealt))
            for player_id, player in state["players"].items():
                deck = state["decks"][state["hand_of"][player_id]]
                self.assertEqual(player["hand"], deck["cards"])
                self.assertEqual(deck["preservers"], starting_preservers(deck["cards"]))
                self.assertEqual(player["preservers"], deck["preservers"])
                self.assertLessEqual(deck["preservers"], PRESERVER_TOKENS)
            self.assertLessEqual(sum(deck["preservers"] for deck in state["decks"].values()), PRESERVER_TOKENS)

    def test_starting_preservers_round_down_half_symbols(self):
        self.assertEqual(starting_preservers([13, 14]), 1)
        self.assertEqual(starting_preservers([13, 25]), 1)
        self.assertEqual(starting_preservers([25, 26, 27]), 3)
        self.assertEqual(starting_preservers([1, 2, 60]), 0)


class TurnTheTideHandTests(unittest.TestCase):
    def _controlled(self, count=3, preservers=5):
        state = setup(count, seed=9)
        for player in state["players"].values():
            player["preservers"] = preservers
        return state

    def test_highest_card_takes_the_low_tide_and_second_takes_the_high(self):
        state = self._controlled()
        state["tide_cards"] = [3, 9]
        for player_id, hand in (("player-0", [10, 20]), ("player-1", [30, 40]), ("player-2", [50, 60])):
            state["players"][player_id]["hand"] = list(hand)
        play_all(state, {"player-0": 10, "player-1": 30, "player-2": 50})
        players_state = state["players"]
        self.assertEqual(players_state["player-2"]["tide"], [3])
        self.assertEqual(players_state["player-1"]["tide"], [9])
        self.assertEqual(players_state["player-0"]["tide"], [])
        self.assertEqual(players_state["player-2"]["hand"], [60])
        self.assertEqual(players_state["player-2"]["played"], [50])
        self.assertEqual(state["hand"], 2)
        self.assertEqual(len(state["tide_deck"]), len(TIDE_DECK) - 4)
        plays = {play["player_id"]: play for play in state["last_hand"]["plays"]}
        self.assertEqual(plays["player-2"]["took"], 3)
        self.assertEqual(plays["player-1"]["took"], 9)
        self.assertIsNone(plays["player-0"]["took"])
        self.assertEqual([play["player_id"] for play in state["last_hand"]["plays"]],
                         ["player-2", "player-1", "player-0"])

    def test_highest_tide_level_loses_a_preserver_even_without_taking_a_card(self):
        state = self._controlled()
        state["tide_cards"] = [2, 6]
        state["players"]["player-0"]["tide"] = [12]
        for player_id, hand in (("player-0", [10, 20]), ("player-1", [30, 40]), ("player-2", [50, 60])):
            state["players"][player_id]["hand"] = list(hand)
        play_all(state, {"player-0": 10, "player-1": 30, "player-2": 50})
        self.assertEqual(state["players"]["player-0"]["preservers"], 4)
        self.assertEqual(state["players"]["player-1"]["preservers"], 5)
        self.assertEqual(state["players"]["player-2"]["preservers"], 5)
        plays = {play["player_id"]: play for play in state["last_hand"]["plays"]}
        self.assertTrue(plays["player-0"]["lost"])
        self.assertFalse(plays["player-1"]["lost"])
        self.assertFalse(plays["player-2"]["lost"])

    def test_tied_highest_tide_levels_all_lose_a_preserver(self):
        state = self._controlled()
        state["tide_cards"] = [4, 7]
        state["players"]["player-1"]["tide"] = [7]
        for player_id, hand in (("player-0", [10, 20]), ("player-1", [30, 40]), ("player-2", [50, 60])):
            state["players"][player_id]["hand"] = list(hand)
        play_all(state, {"player-0": 10, "player-1": 30, "player-2": 50})
        # player-2 takes the low 4, player-1 takes the high 7 on top of an existing 7.
        self.assertEqual(state["players"]["player-1"]["preservers"], 4)
        self.assertEqual(state["players"]["player-2"]["preservers"], 5)
        self.assertEqual(state["players"]["player-0"]["preservers"], 5)

    def test_last_preserver_gives_one_more_chance_then_eliminates(self):
        state = self._controlled()
        state["players"]["player-0"]["preservers"] = 1
        state["players"]["player-0"]["tide"] = [12]
        for player_id, hand in (("player-0", [10, 20]), ("player-1", [30, 40]), ("player-2", [50, 60])):
            state["players"][player_id]["hand"] = list(hand)
        state["tide_cards"] = [2, 6]
        play_all(state, {"player-0": 10, "player-1": 30, "player-2": 50})
        self.assertEqual(state["players"]["player-0"]["preservers"], 0)
        self.assertFalse(state["players"]["player-0"]["eliminated"])
        self.assertEqual(state["stage"], "playing")
        state["tide_cards"] = [2, 6]
        play_all(state, {"player-0": 20, "player-1": 40, "player-2": 60})
        self.assertTrue(state["players"]["player-0"]["eliminated"])
        # Three players, so the round ends as soon as only two remain.
        self.assertEqual(state["stage"], "round_over")
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["next_round"])
        plays = {play["player_id"]: play for play in state["last_hand"]["plays"]}
        self.assertTrue(plays["player-0"]["eliminated"])

    def test_round_ends_after_twelve_hands(self):
        state = self._controlled(preservers=99)
        for unused in range(HAND_SIZE):
            self.assertEqual(state["stage"], "playing")
            self.assertEqual(state["hand"], unused + 1)
            play_all(state, {player_id: min(player["hand"]) for player_id, player in state["players"].items()})
        self.assertEqual(state["stage"], "round_over")
        self.assertEqual(len(state["round_history"]), HAND_SIZE)
        self.assertEqual(state["tide_deck"], [])
        self.assertEqual(state["round_result"]["player-0"]["base"], state["players"]["player-0"]["preservers"])

    def test_eliminated_player_stops_playing_and_leaves_the_comparison(self):
        state = self._controlled(4)
        state["players"]["player-0"]["preservers"] = 0
        state["players"]["player-0"]["tide"] = [12]
        hands = {"player-0": [10, 20], "player-1": [30, 40], "player-2": [50, 60], "player-3": [70, 80]}
        for player_id, hand in hands.items():
            state["players"][player_id]["hand"] = list(hand)
        state["tide_cards"] = [2, 6]
        play_all(state, {"player-0": 10, "player-1": 30, "player-2": 50, "player-3": 70})
        self.assertTrue(state["players"]["player-0"]["eliminated"])
        self.assertEqual(state["stage"], "playing")
        self.assertEqual(Game.get_legal_actions(state, "player-0"), [])
        self.assertEqual(state["players"]["player-0"]["hand"], [20])
        state["tide_cards"] = [1, 3]
        play_all(state, {"player-1": 40, "player-2": 60, "player-3": 80})
        plays = {play["player_id"]: play for play in state["last_hand"]["plays"]}
        self.assertNotIn("player-0", plays)
        self.assertEqual(len(plays), 3)


class TurnTheTideScoringTests(unittest.TestCase):
    def _last_hand(self, count):
        state = setup(count, seed=21)
        state["hand"] = HAND_SIZE
        state["tide_deck"] = []
        return state

    def test_round_points_preservers_bonus_and_lowest_tide(self):
        state = self._last_hand(3)
        players_state = state["players"]
        players_state["player-0"].update(hand=[10], preservers=3, tide=[7])
        players_state["player-1"].update(hand=[20], preservers=0, tide=[4])
        players_state["player-2"].update(hand=[30], preservers=2, tide=[])
        state["tide_cards"] = [2, 5]
        play_all(state, {"player-0": 10, "player-1": 20, "player-2": 30})
        result = state["round_result"]
        self.assertEqual(state["stage"], "round_over")
        self.assertEqual(result["player-0"], {"preservers": 2, "eliminated": False, "base": 2, "bonus": 0, "points": 2, "total": 2, "tide": 7})
        self.assertEqual(result["player-1"], {"preservers": 0, "eliminated": False, "base": 0, "bonus": 0, "points": 0, "total": 0, "tide": 5})
        self.assertEqual(result["player-2"], {"preservers": 2, "eliminated": False, "base": 2, "bonus": 1, "points": 3, "total": 3, "tide": 2})

    def test_no_tide_card_is_the_lowest_and_ties_share_the_bonus(self):
        state = self._last_hand(4)
        players_state = state["players"]
        players_state["player-0"].update(hand=[40], preservers=2, tide=[5])
        players_state["player-1"].update(hand=[30], preservers=0, tide=[12])
        players_state["player-2"].update(hand=[20], preservers=1, tide=[2])
        players_state["player-3"].update(hand=[10], preservers=3, tide=[])
        state["tide_cards"] = [2, 6]
        play_all(state, {"player-0": 40, "player-1": 30, "player-2": 20, "player-3": 10})
        result = state["round_result"]
        # player-0 takes 2, player-1 takes 6, so player-1 (level 6) is still highest and eliminated.
        self.assertTrue(players_state["player-1"]["eliminated"])
        self.assertEqual(result["player-1"]["base"], -1)
        self.assertEqual(result["player-1"]["bonus"], 0)
        self.assertIsNone(result["player-1"]["tide"])
        # player-3 never took a tide card, so it holds the lowest level and takes the bonus alone.
        self.assertEqual(result["player-3"]["bonus"], 1)
        self.assertEqual(result["player-0"]["bonus"], 0)
        self.assertEqual(result["player-2"]["bonus"], 0)

    def test_tied_lowest_tide_levels_each_take_the_bonus(self):
        state = self._last_hand(3)
        players_state = state["players"]
        players_state["player-0"].update(hand=[10], preservers=4, tide=[3])
        players_state["player-1"].update(hand=[20], preservers=4, tide=[3])
        players_state["player-2"].update(hand=[30], preservers=4, tide=[8])
        state["tide_cards"] = [3, 9]
        play_all(state, {"player-0": 10, "player-1": 20, "player-2": 30})
        result = state["round_result"]
        # player-1 covers its 3 with the high 9, so player-0 and player-2 share the lowest level.
        self.assertEqual(result["player-0"]["bonus"], 1)
        self.assertEqual(result["player-1"]["bonus"], 0)
        self.assertEqual(result["player-2"]["bonus"], 1)

    def test_hands_rotate_left_and_preservers_reset(self):
        state = setup(4, seed=4)
        before = {player_id: state["hand_of"][player_id] for player_id in state["turn_order"]}
        for unused in range(HAND_SIZE):
            play_all(state, {player_id: min(player["hand"]) for player_id, player in state["players"].items()})
        self.assertEqual(state["stage"], "round_over")
        finish_round(state)
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["stage"], "playing")
        self.assertEqual(state["hand"], 1)
        self.assertEqual(len(state["tide_deck"]), len(TIDE_DECK) - 2)
        order = state["turn_order"]
        for index, player_id in enumerate(order):
            received = before[order[index - 1]]
            self.assertEqual(state["hand_of"][player_id], received)
            deck = state["decks"][received]
            player = state["players"][player_id]
            self.assertEqual(player["hand"], deck["cards"])
            self.assertEqual(player["preservers"], deck["preservers"])
            self.assertEqual(player["tide"], [])
            self.assertFalse(player["eliminated"])
            self.assertEqual(len(player["round_scores"]), 1)

    def test_final_round_needs_every_player_to_confirm(self):
        state = setup(3, seed=8)
        for player in state["players"].values():
            player["preservers"] = 99
        state["round"] = 3
        for unused in range(HAND_SIZE):
            play_all(state, {player_id: min(player["hand"]) for player_id, player in state["players"].items()})
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(len(state["winners"]), 1)
        move(state, "player-0", "confirm_end")
        self.assertFalse(state["game_over"])
        move(state, "player-1", "confirm_end")
        self.assertFalse(state["game_over"])
        move(state, "player-2", "confirm_end")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["stage"], "game_over")


class TurnTheTideContractTests(unittest.TestCase):
    def test_rejections_are_atomic_and_stale(self):
        state = setup(3, seed=7)
        actor = "player-0"
        valid = Game.bot_move(state, actor)
        for action in ({}, {"type": "no", "step": 0}, dict(valid, step=-1), dict(valid, unexpected=True),
                       dict(valid, step=True), dict(valid, card=61), dict(valid, card="10")):
            before = copy.deepcopy(state)
            self.assertIsNotNone(Game.apply_action(state, actor, action)[1])
            self.assertEqual(before, state)
        self.assertIsNotNone(Game.apply_action(state, "outsider", valid)[1])
        self.assertIsNone(Game.apply_action(state, actor, valid)[1])
        before = copy.deepcopy(state)
        self.assertIsNotNone(Game.apply_action(state, actor, valid)[1])
        self.assertEqual(before, state)

    def test_save_round_trip_and_detached_views(self):
        state = setup(4, seed=9)
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(json.dumps(restored, sort_keys=True), json.dumps(state, sort_keys=True))
        before = copy.deepcopy(state)
        public = Game.get_public_view(state, "player-0")
        public["players"][0]["name"] = "changed"
        public["players"][0]["hand"].clear()
        self.assertEqual(before, state)
        actor = "player-1"
        action = Game.bot_move(state, actor)
        self.assertIsNone(Game.apply_action(state, actor, action)[1])
        self.assertIsNone(Game.apply_action(restored, actor, action)[1])
        self.assertEqual(json.dumps(restored, sort_keys=True), json.dumps(state, sort_keys=True))

    def test_simultaneous_secrecy_and_history_visibility(self):
        state = setup(4, seed=12)
        secret = state["players"]["player-0"]["hand"][0]
        move(state, "player-0", "play", card=secret)
        public = Game.get_public_view(state, "player-1")
        mine = next(player for player in public["players"] if player["player_id"] == "player-0")
        self.assertEqual(mine["hand"], [])
        self.assertEqual(mine["hand_count"], HAND_SIZE)
        self.assertIsNone(mine["chosen"])
        self.assertTrue(mine["submitted"])
        self.assertNotIn("tide_deck", public)
        self.assertEqual(public["history"], [])
        self.assertEqual(public["legal_actions"], ["play"])
        self.assertEqual(len(next(player for player in public["players"] if player["player_id"] == "player-1")["hand"]), HAND_SIZE)
        for player_id in ("player-1", "player-2", "player-3"):
            move(state, player_id, "play", card=state["players"][player_id]["hand"][0])
        shown = Game.get_public_view(state, "player-1")
        self.assertEqual(shown["history"], [])
        self.assertEqual(len(shown["last_hand"]["plays"]), 4)
        opened = Game.get_public_view(Game.init_game({"seed": 12, "show_history": True}, players(4)), "player-1")
        self.assertTrue(opened["config"]["show_history"])

    def test_bot_does_not_peek_at_hidden_choices(self):
        state = setup(4, seed=11)
        first = Game.bot_move(state, "player-0")
        self.assertIn(first["card"], state["players"]["player-0"]["hand"])
        state["players"]["player-1"]["chosen"] = 59
        state["players"]["player-2"]["chosen"] = 58
        state["submitted"] = ["player-1", "player-2"]
        self.assertEqual(Game.bot_move(state, "player-0"), first)

    def test_bots_complete_all_counts_and_review_gates(self):
        for count in range(Game.min_players, Game.max_players + 1):
            for seed in (3, 19, 42):
                with self.subTest(count=count, seed=seed):
                    state = setup(count, seed=seed)
                    holders = {player_id: set() for player_id in state["turn_order"]}
                    reviews = 0
                    for unused in range(20000):
                        if state["game_over"]:
                            break
                        progressed = False
                        for player_id in state["turn_order"]:
                            action = Game.bot_move(state, player_id)
                            if action:
                                self.assertTrue(Draft7Validator(ACTION_SCHEMA).is_valid(action), action)
                                if state["stage"] in ("round_over", "final_review"):
                                    reviews += 1
                                    self.assertFalse(state["game_over"])
                                self.assertIsNone(Game.apply_action(state, player_id, action)[1], action)
                                progressed = True
                                break
                        self.assertTrue(progressed, state["stage"])
                        for seat in state["turn_order"]:
                            holders[seat].add(state["hand_of"][seat])
                    self.assertTrue(state["game_over"])
                    self.assertEqual(state["round"], count)
                    self.assertEqual(set(state["ready"]), set(state["turn_order"]))
                    self.assertGreater(reviews, 0)
                    self.assertTrue(state["winners"])
                    best = max(player["score"] for player in state["players"].values())
                    self.assertEqual(state["winners"], [player_id for player_id in state["turn_order"]
                                                        if state["players"][player_id]["score"] == best])
                    for player_id, player in state["players"].items():
                        self.assertEqual(len(player["round_scores"]), count)
                        self.assertEqual(player["score"], sum(player["round_scores"]))
                        # Hands rotate left, so after one round per player everyone has played every hand.
                        self.assertEqual(holders[player_id], set(state["decks"]))


if __name__ == "__main__":
    unittest.main()
