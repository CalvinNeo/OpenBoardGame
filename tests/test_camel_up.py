import copy
import json
import random
import time
import unittest

from game.camel_up import (
    CamelUpGame,
    CRAZY_CAMELS,
    DICE_IDS,
    FINISH_PAYOUTS,
    RACING_CAMELS,
    TICKET_VALUES,
    TRACK_LENGTH,
    _advance,
    _crazy_to_move,
    _crossed,
    _legal_tile_spaces,
    _locate,
    _move_unit,
    _ranking,
    _score_finish,
    _score_leg,
)


def roster(count=3):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index, "is_bot": False}
            for index in range(count)]


def make_state(stacks=None, seed=7, count=3):
    state = CamelUpGame.init_game({"seed": seed}, roster(count))
    if stacks is not None:
        state["stacks"] = {str(space): list(camels) for space, camels in stacks.items()}
    state["current_index"] = 0
    state["start_index"] = 0
    return state


class ScriptedRng:
    """choice() returns the scripted value when it is in the sequence, else index 0."""

    def __init__(self, *values):
        self.values = list(values)
        self.index = 0

    def choice(self, seq):
        seq = list(seq)
        value = self.values[self.index % len(self.values)]
        self.index += 1
        if value in seq:
            return value
        if isinstance(value, int) and 0 <= value < len(seq):
            return seq[value]
        return seq[0]


BASE_STACKS = {
    1: ["blue"],
    2: ["green"],
    3: ["purple"],
    4: ["red"],
    5: ["yellow"],
    16: ["black"],
    15: ["white"],
}


class SetupTests(unittest.TestCase):
    def test_setup_matches_rulebook(self):
        state = CamelUpGame.init_game({"seed": 11}, roster())
        found = _locate(state["stacks"])
        self.assertEqual(len(found), 7)
        for camel in RACING_CAMELS:
            self.assertIn(found[camel][0], (1, 2, 3))
        for camel in CRAZY_CAMELS:
            self.assertIn(found[camel][0], (14, 15, 16))
        self.assertEqual(state["pyramid_tickets"], 5)
        self.assertEqual(sorted(state["dice_left"]), sorted(DICE_IDS))
        self.assertEqual(state["tickets"], {camel: [5, 3, 2, 2] for camel in RACING_CAMELS})
        for player in state["players"].values():
            self.assertEqual(player["coins"], 3)
            self.assertEqual(sorted(player["cards"]), sorted(RACING_CAMELS))
            self.assertEqual(player["tickets"], [])

    def test_player_count_is_enforced(self):
        with self.assertRaises(ValueError):
            CamelUpGame.init_game({}, roster(2))
        with self.assertRaises(ValueError):
            CamelUpGame.init_game({}, roster(6))
        self.assertEqual(CamelUpGame.min_players, 3)
        self.assertEqual(CamelUpGame.max_players, 5)

    def test_state_survives_a_json_round_trip(self):
        state = make_state(BASE_STACKS)
        restored = CamelUpGame.deserialize(json.loads(json.dumps(CamelUpGame.serialize(state))))
        self.assertEqual(restored["stacks"], state["stacks"])
        self.assertEqual(CamelUpGame.get_public_view(restored, "p0"), CamelUpGame.get_public_view(state, "p0"))


class ActionTests(unittest.TestCase):
    def test_taking_a_ticket_gives_the_top_value_and_passes_the_turn(self):
        state = make_state(BASE_STACKS)
        events, error = CamelUpGame.apply_action(state, "p0", {"type": "bet_ticket", "camel": "blue", "revision": 0})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["tickets"], [{"camel": "blue", "value": 5}])
        self.assertEqual(state["tickets"]["blue"], [3, 2, 2])
        self.assertEqual(CamelUpGame.active_player(state), "p1")
        self.assertEqual(state["revision"], 1)

    def test_out_of_turn_and_stale_actions_are_rejected(self):
        state = make_state(BASE_STACKS)
        self.assertEqual(CamelUpGame.get_legal_actions(state, "p1"), [])
        _, error = CamelUpGame.apply_action(state, "p1", {"type": "pyramid", "revision": 0})
        self.assertIsNotNone(error)
        _, error = CamelUpGame.apply_action(state, "p0", {"type": "pyramid", "revision": 5})
        self.assertEqual(error, "This decision has already changed.")
        self.assertEqual(state["revision"], 0)

    def test_invalid_action_shapes_are_rejected(self):
        state = make_state(BASE_STACKS)
        for action in (
            {"type": "pyramid", "revision": 0, "camel": "blue"},
            {"type": "bet_ticket", "revision": 0},
            {"type": "finish_bet", "revision": 0, "pile": "winner"},
            {"type": "spectator", "revision": 0, "space": 1, "side": "cheer"},
            {"type": "spectator", "revision": 0, "space": 3, "side": "cheer"},
        ):
            _, error = CamelUpGame.apply_action(state, "p0", action)
            self.assertIsNotNone(error, action)
        self.assertEqual(state["revision"], 0)

    def test_spectator_tile_rules(self):
        state = make_state(BASE_STACKS)
        spaces = _legal_tile_spaces(state, "p0")
        self.assertNotIn(1, spaces)
        self.assertNotIn(3, spaces)  # purple stands there
        self.assertIn(6, spaces)
        _, error = CamelUpGame.apply_action(
            state, "p0", {"type": "spectator", "space": 6, "side": "cheer", "revision": 0})
        self.assertIsNone(error)
        self.assertEqual(state["tiles"], {"6": {"owner": "p0", "side": "cheer"}})
        self.assertEqual(state["players"]["p0"]["tile"], {"space": 6, "side": "cheer"})
        # Nobody else may sit next to it, and its owner must move it to a different space.
        others = _legal_tile_spaces(state, "p1")
        self.assertNotIn(5, others)
        self.assertNotIn(6, others)
        self.assertNotIn(7, others)
        self.assertNotIn(6, _legal_tile_spaces(state, "p0"))
        _, error = CamelUpGame.apply_action(
            state, "p1", {"type": "bet_ticket", "camel": "green", "revision": 1})
        self.assertIsNone(error)
        _, error = CamelUpGame.apply_action(
            state, "p2", {"type": "bet_ticket", "camel": "red", "revision": 2})
        self.assertIsNone(error)
        _, error = CamelUpGame.apply_action(
            state, "p0", {"type": "spectator", "space": 9, "side": "boo", "revision": 3})
        self.assertIsNone(error)
        self.assertEqual(state["tiles"], {"9": {"owner": "p0", "side": "boo"}})
        self.assertEqual(state["players"]["p0"]["tile"], {"space": 9, "side": "boo"})


class MovementTests(unittest.TestCase):
    def test_a_moving_camel_carries_everything_above_it_and_lands_on_top(self):
        stacks = {"3": ["red", "blue", "green"], "5": ["yellow"]}
        _move_unit(stacks, "blue", 2, 1)
        self.assertEqual(stacks, {"3": ["red"], "5": ["yellow", "blue", "green"]})

    def test_cheering_tile_pays_one_coin_and_moves_the_unit_one_more_space(self):
        stacks = {"3": ["red"], "6": ["blue"]}
        tiles = {"5": {"owner": "p1", "side": "cheer"}}
        final, tile, landing = _advance(stacks, tiles, "red", 2, 1)
        self.assertEqual((final, landing), (6, 5))
        self.assertEqual(tile["owner"], "p1")
        self.assertEqual(stacks["6"], ["blue", "red"])

    def test_booing_tile_moves_the_unit_back_underneath(self):
        stacks = {"3": ["red"], "5": ["blue"]}
        tiles = {"6": {"owner": "p1", "side": "boo"}}
        final, _tile, landing = _advance(stacks, tiles, "red", 3, 1)
        self.assertEqual((final, landing), (5, 6))
        self.assertEqual(stacks["5"], ["red", "blue"])

    def test_crazy_camel_tile_effect_follows_its_own_direction(self):
        stacks = {"8": ["black"], "6": ["red"]}
        tiles = {"7": {"owner": "p0", "side": "cheer"}}
        final, _tile, _landing = _advance(stacks, tiles, "black", 1, -1)
        self.assertEqual(final, 6)
        self.assertEqual(stacks["6"], ["red", "black"])
        stacks = {"8": ["black"], "6": ["red"]}
        tiles = {"7": {"owner": "p0", "side": "boo"}}
        final, _tile, _landing = _advance(stacks, tiles, "black", 1, -1)
        self.assertEqual(final, 8)

    def test_ranking_uses_position_then_stack_height_and_ignores_crazy_camels(self):
        stacks = {"8": ["black", "blue"], "7": ["green"], "6": ["red", "yellow"], "5": ["purple"], "9": ["white"]}
        self.assertEqual(_ranking(stacks), ["blue", "green", "yellow", "red", "purple"])

    def test_grey_die_exceptions(self):
        # Default: the die colour decides.
        stacks = {"10": ["black"], "12": ["white"]}
        self.assertEqual(_crazy_to_move(stacks, "white"), "white")
        self.assertEqual(_crazy_to_move(stacks, "black"), "black")
        # Only one crazy camel carries a racing camel: that one moves.
        stacks = {"10": ["black", "red"], "12": ["white"]}
        self.assertEqual(_crazy_to_move(stacks, "white"), "black")
        # Both carry racing camels: the die colour decides again.
        stacks = {"10": ["black", "red"], "12": ["white", "green"]}
        self.assertEqual(_crazy_to_move(stacks, "white"), "white")
        # One crazy camel sits directly on the other: the top one moves.
        stacks = {"10": ["black", "white"]}
        self.assertEqual(_crazy_to_move(stacks, "black"), "white")
        stacks = {"10": ["black", "red", "white"]}
        self.assertEqual(_crazy_to_move(stacks, "white"), "black")

    def test_crossing_detection_in_both_directions(self):
        self.assertFalse(_crossed({str(TRACK_LENGTH): ["blue"], "1": ["black"]}))
        self.assertTrue(_crossed({str(TRACK_LENGTH + 1): ["blue"]}))
        self.assertTrue(_crossed({"0": ["black"]}))


class ScoringTests(unittest.TestCase):
    def test_leg_scoring(self):
        state = make_state({8: ["blue"], 7: ["green"], 6: ["red", "yellow"], 5: ["purple"], 16: ["black"], 15: ["white"]})
        state["players"]["p0"]["tickets"] = [{"camel": "blue", "value": 5}, {"camel": "red", "value": 2}]
        state["players"]["p1"]["tickets"] = [{"camel": "green", "value": 3}]
        state["players"]["p1"]["pyramid_tickets"] = 2
        state["players"]["p2"]["tickets"] = [{"camel": "yellow", "value": 2}, {"camel": "purple", "value": 2}]
        state["players"]["p2"]["coins"] = 1
        result = _score_leg(state)
        self.assertEqual(result["ranking"][:2], ["blue", "green"])
        totals = {row["player_id"]: row["total"] for row in result["payouts"]}
        self.assertEqual(totals, {"p0": 4, "p1": 3, "p2": -2})
        self.assertEqual(state["players"]["p0"]["coins"], 7)
        self.assertEqual(state["players"]["p1"]["coins"], 6)
        self.assertEqual(state["players"]["p2"]["coins"], 0)  # never below zero

    def test_finish_card_payouts_follow_placement_order(self):
        state = make_state({16: ["blue"], 10: ["green"], 8: ["red"], 6: ["yellow"], 4: ["purple"], 15: ["black"], 14: ["white"]})
        state["finish_piles"]["winner"] = [
            {"owner": "p0", "camel": "red", "seq": 1},
            {"owner": "p1", "camel": "blue", "seq": 2},
            {"owner": "p2", "camel": "blue", "seq": 3},
            {"owner": "p0", "camel": "blue", "seq": 4},
            {"owner": "p1", "camel": "green", "seq": 5},
            {"owner": "p2", "camel": "blue", "seq": 6},
        ]
        state["finish_piles"]["loser"] = [{"owner": "p0", "camel": "purple", "seq": 7}]
        result = _score_finish(state)
        self.assertEqual((result["winner"], result["loser"]), ("blue", "purple"))
        self.assertEqual([card["gain"] for card in result["piles"]["winner"]], [-1, 8, 5, 3, -1, 2])
        self.assertEqual([card["gain"] for card in result["piles"]["loser"]], [8])
        gains = {row["player_id"]: row["finish_gain"] for row in result["standings"]}
        self.assertEqual(gains, {"p0": 10, "p1": 7, "p2": 7})
        self.assertEqual(result["winners"], ["p0"])

    def test_finish_payout_table_is_eight_five_three_two_then_one(self):
        self.assertEqual(FINISH_PAYOUTS, [8, 5, 3, 2, 1])
        self.assertEqual(TICKET_VALUES, [5, 3, 2, 2])


class FlowTests(unittest.TestCase):
    def test_a_leg_ends_after_five_dice_and_needs_everyone_to_continue(self):
        state = make_state(BASE_STACKS)
        state["dice_left"] = ["blue", "green", "purple", "red", "yellow", "grey"]
        for turn in range(5):
            player_id = state["order"][state["current_index"]]
            _, error = CamelUpGame.apply_action(
                state, player_id, {"type": "pyramid", "revision": state["revision"]},
                ScriptedRng("blue", 1))
            self.assertIsNone(error)
        self.assertEqual(state["stage"], "leg_end")
        self.assertEqual(state["leg_result"]["leg"], 1)
        self.assertEqual(len(state["dice_left"]), 1)
        # The start marker passes to the left of whoever took the last pyramid ticket (p1).
        self.assertEqual(state["start_index"], 2)
        _, error = CamelUpGame.apply_action(state, "p0", {"type": "continue", "revision": state["revision"]})
        self.assertIsNone(error)
        self.assertEqual(state["stage"], "leg_end")
        self.assertEqual(CamelUpGame.get_legal_actions(state, "p0"), [])
        for player_id in ("p1", "p2"):
            _, error = CamelUpGame.apply_action(state, player_id, {"type": "continue", "revision": state["revision"]})
            self.assertIsNone(error)
        self.assertEqual(state["stage"], "playing")
        self.assertEqual(state["leg"], 2)
        self.assertEqual(state["pyramid_tickets"], 5)
        self.assertEqual(len(state["dice_left"]), 6)
        self.assertEqual(state["tickets"]["blue"], [5, 3, 2, 2])
        self.assertEqual(CamelUpGame.active_player(state), "p2")

    def test_review_confirmations_accept_an_older_revision_from_the_same_review(self):
        state = make_state(BASE_STACKS)
        for _ in range(5):
            player_id = state["order"][state["current_index"]]
            CamelUpGame.apply_action(state, player_id, {"type": "pyramid", "revision": state["revision"]},
                                     ScriptedRng("blue", 1))
        opened = state["revision"]
        CamelUpGame.apply_action(state, "p0", {"type": "continue", "revision": opened})
        self.assertEqual(state["revision"], opened + 1)
        _, error = CamelUpGame.apply_action(state, "p1", {"type": "continue", "revision": opened})
        self.assertIsNone(error)
        _, error = CamelUpGame.apply_action(state, "p2", {"type": "continue", "revision": opened})
        self.assertIsNone(error)
        self.assertEqual(state["stage"], "playing")

    def test_a_racing_camel_crossing_the_line_ends_the_race(self):
        state = make_state({16: ["blue"], 9: ["green"], 8: ["red"], 6: ["yellow"], 4: ["purple"], 14: ["black"], 13: ["white"]})
        state["players"]["p1"]["tickets"] = [{"camel": "blue", "value": 5}]
        _, error = CamelUpGame.apply_action(
            state, "p0", {"type": "pyramid", "revision": 0}, ScriptedRng("blue", 2))
        self.assertIsNone(error)
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["final_result"]["winner"], "blue")
        self.assertEqual(state["final_result"]["loser"], "purple")
        self.assertFalse(state["game_over"])
        for player_id in ("p0", "p1", "p2"):
            CamelUpGame.apply_action(state, player_id, {"type": "confirm_end", "revision": state["revision"]})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["stage"], "game_over")
        self.assertEqual(CamelUpGame.get_legal_actions(state, "p0"), [])

    def test_a_lone_crazy_camel_crossing_the_line_also_ends_the_race(self):
        state = make_state({12: ["blue"], 9: ["green"], 8: ["red"], 6: ["yellow"], 4: ["purple"], 1: ["black"], 13: ["white"]})
        _, error = CamelUpGame.apply_action(
            state, "p0", {"type": "pyramid", "revision": 0}, ScriptedRng("grey", ("black", 2)))
        self.assertIsNone(error)
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["final_result"]["winner"], "blue")

    def test_racing_camels_dragged_across_the_line_count_as_least_advanced(self):
        state = make_state({12: ["blue"], 9: ["green"], 8: ["red"], 6: ["yellow"], 4: ["purple"], 1: ["black", "purple"], 13: ["white"]})
        ranking = _ranking(state["stacks"])
        self.assertEqual(ranking[-1], "purple")
        CamelUpGame.apply_action(state, "p0", {"type": "pyramid", "revision": 0}, ScriptedRng("grey", ("black", 1)))
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["final_result"]["ranking"][-1], "purple")
        self.assertEqual(state["final_result"]["winner"], "blue")

    def test_tile_trigger_pays_the_owner_during_a_roll(self):
        state = make_state({3: ["red"], 6: ["blue"], 8: ["green"], 9: ["yellow"], 10: ["purple"], 16: ["black"], 15: ["white"]})
        state["tiles"] = {"5": {"owner": "p2", "side": "cheer"}}
        _, error = CamelUpGame.apply_action(
            state, "p0", {"type": "pyramid", "revision": 0}, ScriptedRng("red", 2))
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p2"]["coins"], 4)
        self.assertEqual(state["last_roll"]["to"], 6)
        self.assertEqual(state["stacks"]["6"], ["blue", "red"])


class PrivacyTests(unittest.TestCase):
    def test_finish_cards_stay_hidden_from_other_players(self):
        state = make_state(BASE_STACKS)
        _, error = CamelUpGame.apply_action(
            state, "p0", {"type": "finish_bet", "pile": "winner", "camel": "green", "revision": 0})
        self.assertIsNone(error)
        own = CamelUpGame.get_public_view(state, "p0")
        rival = CamelUpGame.get_public_view(state, "p1")
        self.assertEqual(own["finish_piles"]["winner"][0]["camel"], "green")
        self.assertIsNone(rival["finish_piles"]["winner"][0]["camel"])
        self.assertEqual(rival["finish_piles"]["winner"][0]["owner"], "p0")
        self.assertNotIn("green", json.dumps(rival["log"]))
        state["stage"] = "final_review"
        revealed = CamelUpGame.get_public_view(state, "p1")
        self.assertEqual(revealed["finish_piles"]["winner"][0]["camel"], "green")


class BotTests(unittest.TestCase):
    def test_bot_moves_are_legal_and_complete_a_game(self):
        for seed in (1, 2, 3):
            state = CamelUpGame.init_game({"seed": seed}, roster())
            rng = random.Random(seed)
            steps = 0
            while not state["game_over"] and steps < 600:
                steps += 1
                bot_id = CamelUpGame.active_player(state)
                if bot_id is None:
                    bot_id = next(pid for pid in state["order"] if pid not in state["ready"])
                action = CamelUpGame.bot_move(state, bot_id)
                self.assertIsNotNone(action)
                legal = CamelUpGame.get_legal_actions(state, bot_id)
                self.assertIn(action["type"], legal)
                _, error = CamelUpGame.apply_action(state, bot_id, action, rng)
                self.assertIsNone(error, (seed, steps, action))
                for player in state["players"].values():
                    self.assertGreaterEqual(player["coins"], 0)
                self.assertEqual(len(_ranking(state["stacks"])), 5)
            self.assertTrue(state["game_over"], seed)
            self.assertTrue(state["winners"])
            self.assertGreaterEqual(state["leg"], 2)

    def test_bot_move_is_quick_enough_for_online_play(self):
        state = make_state(BASE_STACKS)
        started = time.monotonic()
        action = CamelUpGame.bot_move(state, "p0")
        elapsed = time.monotonic() - started
        self.assertIn(action["type"], CamelUpGame.get_legal_actions(state, "p0"))
        self.assertLess(elapsed, 2.0)


if __name__ == "__main__":
    unittest.main()
