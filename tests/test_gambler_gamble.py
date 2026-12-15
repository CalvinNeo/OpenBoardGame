"""Rules, privacy, settlement and bot tests for Gambler x Gamble!! (designs/task224.md)."""
import copy
import json
import random
import unittest

from jsonschema import Draft7Validator

from game.gambler_gamble import (
    ACTION_SCHEMA,
    CONFIG_SCHEMA,
    GAMBLERS,
    GamblerGambleGame,
    LUCK_TOTAL,
    STARTING_CHIPS,
    WIN_CHIPS,
)


def make_state(count=3, seed=7):
    random.seed(seed)
    players = [{"player_id": "p{}".format(index), "name": "Player {}".format(index),
                "seat": index, "is_bot": False} for index in range(count)]
    return GamblerGambleGame.init_game(None, players)


def finish_draft(state):
    while state["phase"] == "draft":
        pid = state["current_turn"]
        number = GamblerGambleGame.get_legal_actions(state, pid)[0]["number"]
        events, error = GamblerGambleGame.apply_action(state, pid,
                                                      {"type": "draft_pick", "number": number})
        assert error is None, error
    return state


def give(state, pid, number, gamble=False):
    card = {"id": state["next_card_id"], "number": number, "gamble": gamble}
    state["next_card_id"] += 1
    state["market"][str(number)] -= 1
    state["players"][pid]["gamblers"].append(card)
    return card


def settle(state, played, delta=None):
    """Put the table in the raise phase with the given luck cards and settle."""
    state["phase"] = "raise"
    state["played"] = dict(played)
    state["play_index"] = len(state["turn_order"])
    state["current_turn"] = state["start_player"]
    action = {"type": "skip_raise"} if delta is None else {"type": "raise", "delta": delta}
    return GamblerGambleGame.apply_action(state, state["start_player"], action)


class SetupAndDraftTests(unittest.TestCase):
    def test_setup_matches_the_documented_defaults(self):
        state = make_state(3)
        self.assertEqual(state["phase"], "draft")
        self.assertEqual(state["current_turn"], state["start_player"])
        self.assertIn(state["start_player"], state["turn_order"])
        self.assertEqual(sum(state["market"].values()), 40)
        for pid in state["turn_order"]:
            player = state["players"][pid]
            self.assertEqual(player["chips"], STARTING_CHIPS)
            self.assertEqual(player["luck"], [0, 1])
            self.assertEqual(player["gamblers"], [])
        self.assertEqual(state["luck_supply"]["0"], LUCK_TOTAL[0] - 3)
        self.assertEqual(state["risk_pool"], 0)

    def test_player_count_and_config_are_validated(self):
        players = [{"player_id": "a", "name": "A", "seat": 0}]
        with self.assertRaises(ValueError):
            GamblerGambleGame.init_game(None, players)
        with self.assertRaises(ValueError):
            GamblerGambleGame.init_game({"rounds": 2}, make_state(3)["player_meta"] and
                                        [{"player_id": "a", "name": "A", "seat": 0},
                                         {"player_id": "b", "name": "B", "seat": 1},
                                         {"player_id": "c", "name": "C", "seat": 2}])
        state = make_state(3)
        self.assertEqual(state["config"], {})

    def test_draft_only_offers_one_two_three_and_two_different_numbers(self):
        state = make_state(3)
        first = state["current_turn"]
        self.assertEqual([action["number"] for action in
                          GamblerGambleGame.get_legal_actions(state, first)], [1, 2, 3])
        _, error = GamblerGambleGame.apply_action(state, first, {"type": "draft_pick", "number": 4})
        self.assertIsNotNone(error)
        _, error = GamblerGambleGame.apply_action(state, first, {"type": "draft_pick", "number": 0})
        self.assertIsNotNone(error)
        GamblerGambleGame.apply_action(state, first, {"type": "draft_pick", "number": 2})
        self.assertEqual([action["number"] for action in
                          GamblerGambleGame.get_legal_actions(state, first)], [1, 3])
        _, error = GamblerGambleGame.apply_action(state, first, {"type": "draft_pick", "number": 2})
        self.assertIsNotNone(error)
        GamblerGambleGame.apply_action(state, first, {"type": "draft_pick", "number": 3})
        self.assertNotEqual(state["current_turn"], first)
        self.assertEqual(GamblerGambleGame.get_legal_actions(state, first), [])
        finish_draft(state)
        self.assertEqual(state["phase"], "play")
        self.assertEqual(state["current_turn"], state["start_player"])
        self.assertEqual(state["market"]["2"], 6 - 3)
        for pid in state["turn_order"]:
            self.assertEqual(len(state["players"][pid]["gamblers"]), 2)

    def test_out_of_turn_actions_are_rejected(self):
        state = make_state(3)
        other = [pid for pid in state["turn_order"] if pid != state["current_turn"]][0]
        _, error = GamblerGambleGame.apply_action(state, other, {"type": "draft_pick", "number": 1})
        self.assertIsNotNone(error)
        _, error = GamblerGambleGame.apply_action(state, state["current_turn"],
                                                  {"type": "draft_pick", "number": True})
        self.assertIsNotNone(error)


class PrivacyTests(unittest.TestCase):
    def setUp(self):
        self.state = finish_draft(make_state(3))
        self.start = self.state["start_player"]
        self.others = [pid for pid in self.state["turn_order"] if pid != self.start]

    def round_order(self):
        order = self.state["turn_order"]
        index = order.index(self.start)
        return order[index:] + order[:index]

    def play_all(self):
        order = self.round_order()
        for pid in order:
            value = self.state["players"][pid]["luck"][0]
            events, error = GamblerGambleGame.apply_action(self.state, pid,
                                                           {"type": "play_card", "value": value})
            self.assertIsNone(error)
        return order

    def test_hidden_cards_and_other_hands_stay_private(self):
        self.play_all()
        self.assertEqual(self.state["phase"], "raise")
        for viewer in self.state["turn_order"]:
            view = GamblerGambleGame.get_public_view(self.state, viewer)
            self.assertIsNone(view["result"])
            self.assertFalse(view["revealed"])
            for player in view["players"]:
                if player["player_id"] == viewer:
                    self.assertEqual(player["luck"], [0, 1])
                    self.assertIsNotNone(player["played"])
                else:
                    self.assertIsNone(player["luck"])
                    self.assertEqual(player["luck_count"], 2)
                if player["player_id"] != viewer and player["player_id"] != self.start:
                    self.assertIsNone(player["played"])
                    self.assertTrue(player["has_played"])
            hidden_rows = [row for row in view["history"]
                           if row.get("type") == "play_card" and row.get("hidden")]
            self.assertEqual(len(hidden_rows), 2)
            for row in hidden_rows:
                if row["player_id"] != viewer:
                    self.assertIsNone(row["value"])
            self.assertEqual(view["your_luck"], [0, 1])

    def test_broadcast_events_never_carry_a_hidden_value(self):
        events = []
        for pid in self.round_order():
            value = self.state["players"][pid]["luck"][0]
            batch, error = GamblerGambleGame.apply_action(self.state, pid,
                                                          {"type": "play_card", "value": value})
            self.assertIsNone(error)
            events.extend(batch)
        for event in events:
            payload = json.dumps(event)
            self.assertNotIn("value", payload)
            self.assertIn("face_up", payload)

    def test_starting_player_card_is_public_before_the_reveal(self):
        value = self.state["players"][self.start]["luck"][0]
        GamblerGambleGame.apply_action(self.state, self.start, {"type": "play_card", "value": value})
        view = GamblerGambleGame.get_public_view(self.state, self.others[0])
        start_row = next(row for row in view["players"] if row["player_id"] == self.start)
        self.assertEqual(start_row["played"], value)
        self.assertTrue(start_row["face_up"])


class RaiseAndSettlementTests(unittest.TestCase):
    def setUp(self):
        self.state = finish_draft(make_state(3))
        self.start = self.state["start_player"]

    def test_raise_costs_one_chip_and_changes_the_total(self):
        for pid in self.state["turn_order"]:
            self.state["players"][pid]["gamblers"] = []
        give(self.state, self.start, 3)
        before = self.state["players"][self.start]["chips"]
        events, error = settle(self.state, {"p0": 0, "p1": 1, "p2": 1}, delta=1)
        self.assertIsNone(error)
        self.assertEqual(self.state["raise_delta"], 1)
        self.assertEqual(self.state["result"]["total"], 3)
        self.assertEqual(self.state["result"]["winning_number"], 3)
        self.assertEqual(self.state["players"][self.start]["chips"], before - 1 + 2)
        self.assertEqual(self.state["phase"], "round_result")
        self.assertTrue(any(event["type"] == "gambler_gamble:revealed" for event in events))

    def test_skip_raise_keeps_the_chips(self):
        for pid in self.state["turn_order"]:
            self.state["players"][pid]["gamblers"] = []
        before = self.state["players"][self.start]["chips"]
        settle(self.state, {"p0": 0, "p1": 0, "p2": 0})
        self.assertIsNone(self.state["raise_delta"])
        self.assertEqual(self.state["result"]["total"], 0)
        self.assertEqual(self.state["players"][self.start]["chips"], before)

    def test_raise_needs_a_chip(self):
        self.state["players"][self.start]["chips"] = 0
        self.state["phase"] = "raise"
        self.state["played"] = {"p0": 0, "p1": 0, "p2": 0}
        self.state["current_turn"] = self.start
        actions = GamblerGambleGame.get_legal_actions(self.state, self.start)
        self.assertEqual(actions, [{"type": "skip_raise"}])
        _, error = GamblerGambleGame.apply_action(self.state, self.start, {"type": "raise", "delta": 1})
        self.assertIsNotNone(error)

    def test_several_winners_and_stacked_cards_each_get_paid(self):
        state = self.state
        state["players"] = {pid: {"chips": 3, "luck": [0, 1], "gamblers": [], "draft_picks": [1, 2]}
                            for pid in state["turn_order"]}
        give(state, "p0", 1)
        give(state, "p1", 1)
        give(state, "p2", 1)
        give(state, "p2", 1)
        settle(state, {"p0": 0, "p1": 0, "p2": 1})
        self.assertEqual(state["result"]["winning_number"], 1)
        self.assertEqual(state["result"]["income"], {"p0": 3, "p1": 3, "p2": 6})
        self.assertEqual(state["players"]["p0"]["chips"], 6)
        self.assertEqual(state["players"]["p2"]["chips"], 9)
        self.assertEqual(len(state["result"]["wins"]), 4)

    def test_no_winner_penalty_and_risk_pool_split(self):
        state = self.state
        state["players"] = {pid: {"chips": 5, "luck": [0, 1], "gamblers": [], "draft_picks": [1, 2]}
                            for pid in state["turn_order"]}
        state["players"]["p2"]["chips"] = 3
        settle(state, {"p0": 1, "p1": 2, "p2": 3})
        self.assertIsNone(state["result"]["winning_number"])
        self.assertEqual(state["result"]["penalty"], {"p0": 2, "p1": 2})
        self.assertEqual(state["risk_pool"], 1)
        self.assertEqual(state["result"]["risk_share"], {"p0": 1, "p1": 1, "p2": 1})
        self.assertEqual({pid: state["players"][pid]["chips"] for pid in state["turn_order"]},
                         {"p0": 4, "p1": 4, "p2": 4})

    def test_risk_pool_below_the_player_count_stays(self):
        state = self.state
        state["players"] = {pid: {"chips": 1, "luck": [0, 1], "gamblers": [], "draft_picks": [1, 2]}
                            for pid in state["turn_order"]}
        state["players"]["p0"]["chips"] = 4
        settle(state, {"p0": 1, "p1": 2, "p2": 3})
        self.assertEqual(state["result"]["penalty"], {"p0": 2})
        self.assertEqual(state["risk_pool"], 2)
        self.assertEqual(state["result"]["risk_share"], {})
        self.assertEqual(state["players"]["p0"]["chips"], 2)

    def test_zero_four_eight_flip_instead_of_paying(self):
        state = self.state
        state["players"] = {pid: {"chips": 3, "luck": [0, 1], "gamblers": [], "draft_picks": [1, 2]}
                            for pid in state["turn_order"]}
        four = give(state, "p0", 4)
        eight = give(state, "p0", 8)
        zero = give(state, "p0", 0)
        settle(state, {"p0": 0, "p1": 0, "p2": 0})
        self.assertTrue(zero["gamble"])
        self.assertEqual(state["players"]["p0"]["chips"], 3)
        settle(state, {"p0": 1, "p1": 2, "p2": 1})
        self.assertTrue(four["gamble"])
        self.assertFalse(eight["gamble"])
        self.assertEqual(state["players"]["p0"]["chips"], 3)
        settle(state, {"p0": 3, "p1": 2, "p2": 3})
        self.assertTrue(eight["gamble"])
        self.assertEqual(state["players"]["p0"]["chips"], 3)

    def test_gamble_win_pays_and_flips_back_to_normal(self):
        state = self.state
        state["players"] = {pid: {"chips": 3, "luck": [0, 1], "gamblers": [], "draft_picks": [1, 2]}
                            for pid in state["turn_order"]}
        card = give(state, "p0", 1, gamble=True)
        settle(state, {"p0": 0, "p1": 0, "p2": 1})
        self.assertEqual(state["result"]["income"]["p0"], 8)
        self.assertFalse(card["gamble"])
        self.assertEqual(state["players"]["p0"]["chips"], 11)

    def test_gamble_four_wins_immediately(self):
        state = self.state
        state["players"] = {pid: {"chips": 3, "luck": [0, 1], "gamblers": [], "draft_picks": [1, 2]}
                            for pid in state["turn_order"]}
        give(state, "p1", 4, gamble=True)
        events, error = settle(state, {"p0": 1, "p1": 1, "p2": 2})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(state["end_reason"], "instant_win")
        self.assertEqual(state["winner_ids"], ["p1"])
        self.assertTrue(any(event["type"] == "gambler_gamble:game_over" for event in events))
        self.assertEqual(GamblerGambleGame.get_legal_actions(state, "p0"), [])


class RecruitTests(unittest.TestCase):
    def setUp(self):
        self.state = finish_draft(make_state(3))
        self.state["phase"] = "recruit"
        self.state["recruit_index"] = 0
        self.state["current_turn"] = self.state["start_player"]

    def test_recruit_pays_the_cost_and_grants_the_bonus_luck_card(self):
        state = self.state
        state["players"]["p0"]["chips"] = 5
        state["players"]["p0"]["luck"] = [0, 1]
        state["current_turn"] = "p0"
        events, error = GamblerGambleGame.apply_action(state, "p0", {"type": "recruit", "number": 5})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["chips"], 3)
        self.assertEqual(state["players"]["p0"]["luck"], [0, 1, 2])
        self.assertEqual(state["market"]["5"], 4)
        self.assertEqual(state["players"]["p0"]["gamblers"][-1]["number"], 5)
        self.assertEqual(events[0]["payload"]["bonus_luck"], 2)

    def test_bonus_luck_card_is_not_duplicated(self):
        state = self.state
        state["players"]["p0"]["chips"] = 9
        state["players"]["p0"]["luck"] = [0, 1, 2]
        state["current_turn"] = "p0"
        events, error = GamblerGambleGame.apply_action(state, "p0", {"type": "recruit", "number": 5})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["luck"], [0, 1, 2])
        self.assertEqual(state["luck_supply"]["2"], LUCK_TOTAL[2])
        self.assertIsNone(events[0]["payload"]["bonus_luck"])

    def test_zero_gambler_needs_zero_chips_and_gives_minus_one(self):
        state = self.state
        state["current_turn"] = "p0"
        state["players"]["p0"]["chips"] = 1
        numbers = [action["number"] for action in GamblerGambleGame.get_legal_actions(state, "p0")
                   if action["type"] == "recruit"]
        self.assertNotIn(0, numbers)
        state["players"]["p0"]["chips"] = 0
        numbers = [action["number"] for action in GamblerGambleGame.get_legal_actions(state, "p0")
                   if action["type"] == "recruit"]
        self.assertIn(0, numbers)
        GamblerGambleGame.apply_action(state, "p0", {"type": "recruit", "number": 0})
        self.assertEqual(state["players"]["p0"]["chips"], 0)
        self.assertEqual(state["players"]["p0"]["luck"], [-1, 0, 1])

    def test_flip_pass_and_dealer_rotation(self):
        state = self.state
        order = state["turn_order"]
        start = state["start_player"]
        card = state["players"][start]["gamblers"][0]
        GamblerGambleGame.apply_action(state, start, {"type": "flip", "card_id": card["id"]})
        self.assertTrue(card["gamble"])
        self.assertEqual(state["current_turn"], order[(order.index(start) + 1) % len(order)])
        for pid in order[1:]:
            _, error = GamblerGambleGame.apply_action(state, state["current_turn"],
                                                      {"type": "pass_recruit"})
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "play")
        self.assertEqual(state["round_number"], 2)
        self.assertEqual(state["start_player"], order[(order.index(start) + 1) % len(order)])
        self.assertEqual(state["played"], {})
        self.assertEqual(state["current_turn"], state["start_player"])

    def test_recruit_is_refused_without_enough_chips(self):
        state = self.state
        state["current_turn"] = "p0"
        state["players"]["p0"]["chips"] = 0
        numbers = [action["number"] for action in GamblerGambleGame.get_legal_actions(state, "p0")
                   if action["type"] == "recruit"]
        self.assertEqual(numbers, [0])
        _, error = GamblerGambleGame.apply_action(state, "p0", {"type": "recruit", "number": 9})
        self.assertIsNotNone(error)


class EndGameTests(unittest.TestCase):
    def base(self):
        state = finish_draft(make_state(3))
        state["players"] = {pid: {"chips": 3, "luck": [0, 1], "gamblers": [], "draft_picks": [1, 2]}
                            for pid in state["turn_order"]}
        return state

    def test_fortune_end_when_income_pushes_a_player_to_twenty(self):
        state = self.base()
        state["players"]["p0"]["chips"] = WIN_CHIPS - 6
        give(state, "p0", 9)
        give(state, "p1", 9)
        settle(state, {"p0": 3, "p1": 3, "p2": 3})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["end_reason"], "fortune")
        self.assertEqual(state["winner_ids"], ["p0"])

    def test_tie_break_prefers_fewer_gambler_cards_then_shares(self):
        state = self.base()
        state["players"]["p0"]["chips"] = WIN_CHIPS - 6
        state["players"]["p1"]["chips"] = WIN_CHIPS - 6
        give(state, "p0", 9)
        give(state, "p1", 9)
        give(state, "p1", 1)
        settle(state, {"p0": 3, "p1": 3, "p2": 3})
        self.assertEqual(state["winner_ids"], ["p0"])

        state = self.base()
        state["players"]["p0"]["chips"] = WIN_CHIPS - 6
        state["players"]["p1"]["chips"] = WIN_CHIPS - 6
        give(state, "p0", 9)
        give(state, "p1", 9)
        settle(state, {"p0": 3, "p1": 3, "p2": 3})
        self.assertEqual(state["winner_ids"], ["p0", "p1"])

    def test_no_fortune_check_without_income(self):
        state = self.base()
        state["players"]["p0"]["chips"] = WIN_CHIPS + 1
        settle(state, {"p0": 1, "p1": 2, "p2": 3})
        self.assertFalse(state["game_over"])
        self.assertEqual(state["phase"], "round_result")

    def test_round_result_needs_every_player_to_confirm(self):
        state = self.base()
        settle(state, {"p0": 1, "p1": 2, "p2": 3})
        self.assertEqual(state["phase"], "round_result")
        first = state["turn_order"][0]
        GamblerGambleGame.apply_action(state, first, {"type": "confirm_result"})
        events, error = GamblerGambleGame.apply_action(state, first, {"type": "confirm_result"})
        self.assertIsNone(error)
        self.assertEqual(events, [])
        self.assertEqual(state["result_ready"], [first])
        self.assertEqual(GamblerGambleGame.get_legal_actions(state, first), [])
        for pid in state["turn_order"][1:]:
            GamblerGambleGame.apply_action(state, pid, {"type": "confirm_result"})
        self.assertEqual(state["phase"], "recruit")
        self.assertEqual(state["current_turn"], state["start_player"])


class ContractTests(unittest.TestCase):
    def test_serialise_round_trip_keeps_the_state(self):
        state = finish_draft(make_state(4))
        restored = GamblerGambleGame.deserialize(json.loads(json.dumps(GamblerGambleGame.serialize(state))))
        self.assertEqual(restored, state)
        self.assertEqual(GamblerGambleGame.get_public_view(restored, "p0"),
                         GamblerGambleGame.get_public_view(state, "p0"))

    def test_legal_actions_satisfy_the_action_schema(self):
        state = finish_draft(make_state(3))
        validator = Draft7Validator(ACTION_SCHEMA)
        seen = 0
        for _ in range(40):
            for pid in state["turn_order"]:
                for action in GamblerGambleGame.get_legal_actions(state, pid):
                    self.assertEqual(list(validator.iter_errors(action)), [])
                    seen += 1
                move = GamblerGambleGame.bot_move(state, pid)
                if not move:
                    continue
                payload = {key: value for key, value in move.items() if key != "delay_ms"}
                self.assertIn(payload, GamblerGambleGame.get_legal_actions(state, pid))
                _, error = GamblerGambleGame.apply_action(state, pid, payload)
                self.assertIsNone(error)
            if state["game_over"]:
                break
        self.assertGreater(seen, 10)
        self.assertEqual(list(Draft7Validator(CONFIG_SCHEMA).iter_errors({"seed": "abc"})), [])
        self.assertTrue(list(Draft7Validator(CONFIG_SCHEMA).iter_errors({"rounds": 2})))

    def test_bot_moves_are_always_legal(self):
        random.seed(3)
        state = make_state(4, seed=3)
        for pid in state["turn_order"]:
            state["players"][pid]["is_bot"] = True
        steps = 0
        while not state["game_over"] and steps < 4000:
            for pid in state["turn_order"]:
                move = GamblerGambleGame.bot_move(state, pid)
                if not move:
                    continue
                payload = {key: value for key, value in move.items() if key != "delay_ms"}
                self.assertIn(payload, GamblerGambleGame.get_legal_actions(state, pid))
                _, error = GamblerGambleGame.apply_action(state, pid, payload)
                self.assertIsNone(error)
                steps += 1
                if state["game_over"]:
                    break
        self.assertTrue(state["game_over"])
        self.assertTrue(state["winner_ids"])
        self.assertEqual(state["end_reason"] in ("instant_win", "fortune"), True)

    def test_four_bots_finish_a_game(self):
        for seed in (1, 2, 3):
            random.seed(seed)
            players = [{"player_id": "b{}".format(index), "name": "Bot {}".format(index),
                        "seat": index, "is_bot": True} for index in range(4)]
            state = GamblerGambleGame.init_game(None, players)
            steps = 0
            while not state["game_over"] and steps < 6000:
                moved = False
                for pid in state["turn_order"]:
                    move = GamblerGambleGame.bot_move(state, pid)
                    if not move:
                        continue
                    payload = {key: value for key, value in move.items() if key != "delay_ms"}
                    _, error = GamblerGambleGame.apply_action(state, pid, payload)
                    self.assertIsNone(error)
                    steps += 1
                    moved = True
                    if state["game_over"]:
                        break
                self.assertTrue(moved, "no bot could move")
            self.assertTrue(state["game_over"], "seed {} did not finish".format(seed))
            self.assertTrue(set(state["winner_ids"]) <= set(state["turn_order"]))
            view = GamblerGambleGame.get_public_view(state, "b0")
            self.assertEqual(view["winner_ids"], state["winner_ids"])
            self.assertTrue(view["result"])

    def test_catalog_matches_the_design_document(self):
        self.assertEqual(sum(row["count"] for row in GAMBLERS.values()), 40)
        self.assertEqual(GAMBLERS[4]["count"], 1)
        self.assertEqual(GAMBLERS[8]["count"], 1)
        self.assertTrue(GAMBLERS[0]["requires_zero_chips"])
        self.assertEqual(GAMBLERS[0]["bonus_luck"], -1)
        self.assertTrue(GAMBLERS[4]["instant_win_on_gamble_win"])
        self.assertTrue(GAMBLERS[8]["instant_win_on_gamble_win"])
        self.assertEqual(GAMBLERS[9]["income"], 6)
        self.assertEqual(sum(LUCK_TOTAL.values()), 20)


class BotBroadcastTests(unittest.TestCase):
    def test_app_bot_broadcast_only_carries_the_action_type(self):
        import app

        self.assertEqual(
            app._public_bot_action("gambler_gamble", {"type": "play_card", "value": 3}),
            {"type": "play_card"},
        )
        self.assertEqual(
            app._public_bot_action("gambler_gamble", {"type": "draft_pick", "number": 2}),
            {"type": "draft_pick"},
        )


if __name__ == "__main__":
    unittest.main()
