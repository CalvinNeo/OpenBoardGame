"""Focused rule tests for Kariba (卡里巴湖)."""

import copy
import unittest

from game.kariba import (
    ANIMAL_VALUES,
    CARDS_PER_ANIMAL,
    CHASE_THRESHOLD,
    HAND_SIZE,
    OPEN_DRAW_SLOTS,
    SERVER_HOOKS,
    KaribaGame,
    _chase_target,
    build_deck,
)


class KaribaTestCase(unittest.TestCase):
    def setUp(self):
        self._next_id = 1000

    def card(self, animal):
        self._next_id += 1
        return {"id": self._next_id, "animal": animal}

    def cards(self, animals):
        return [self.card(animal) for animal in animals]

    def new_state(self, player_count=2, rounds=1, open_draw=False, seed="test-seed", bots=False):
        players = [
            {
                "player_id": "p{}".format(index + 1),
                "name": "Player {}".format(index + 1),
                "seat": index,
                "is_bot": bots,
            }
            for index in range(player_count)
        ]
        state = KaribaGame.init_game(
            {"rounds": rounds, "open_draw": open_draw, "seed": seed}, players
        )
        state["log"] = []
        return state

    def set_hand(self, state, pid, animals):
        state["players"][pid]["hand"] = self.cards(animals)

    def set_stack(self, state, animal, count):
        state["stacks"][str(animal)] = self.cards([animal] * count)

    def act(self, state, pid, action):
        events, error = KaribaGame.apply_action(state, pid, action)
        self.assertIsNone(error, "unexpected error for {}: {}".format(action, error))
        return events

    def reject(self, state, pid, action):
        events, error = KaribaGame.apply_action(state, pid, action)
        self.assertIsNotNone(error, "expected {} to be rejected".format(action))
        self.assertEqual(events, [])
        return error

    def total_cards(self, state):
        total = len(state["deck"]) + sum(1 for card in state["open_cards"] if card is not None)
        for player in state["players"].values():
            total += len(player["hand"]) + len(player["pile"])
        for stack in state["stacks"].values():
            total += len(stack)
        return total


class DeckAndSetupTests(KaribaTestCase):
    def test_deck_has_the_official_64_cards(self):
        deck = build_deck()
        self.assertEqual(len(deck), 64)
        self.assertEqual(len({card["id"] for card in deck}), 64)
        for animal in ANIMAL_VALUES:
            self.assertEqual(sum(1 for card in deck if card["animal"] == animal), CARDS_PER_ANIMAL)

    def test_setup_deals_five_cards_and_leaves_the_rest_in_the_deck(self):
        for player_count in (2, 3, 4):
            state = self.new_state(player_count=player_count)
            self.assertEqual(len(state["turn_order"]), player_count)
            self.assertEqual(state["current_turn"], state["turn_order"][0])
            self.assertEqual(state["phase"], "playing")
            self.assertEqual(state["turn_step"], "play")
            for pid in state["turn_order"]:
                self.assertEqual(len(state["players"][pid]["hand"]), HAND_SIZE)
            self.assertEqual(len(state["deck"]), 64 - HAND_SIZE * player_count)
            self.assertEqual(state["open_cards"], [])
            self.assertEqual(self.total_cards(state), 64)
            for animal in ANIMAL_VALUES:
                self.assertEqual(state["stacks"][str(animal)], [])

    def test_experienced_variant_reveals_three_open_cards(self):
        state = self.new_state(player_count=3, open_draw=True)
        self.assertEqual(len(state["open_cards"]), OPEN_DRAW_SLOTS)
        self.assertTrue(all(card is not None for card in state["open_cards"]))
        self.assertEqual(len(state["deck"]), 64 - HAND_SIZE * 3 - OPEN_DRAW_SLOTS)
        self.assertEqual(self.total_cards(state), 64)

    def test_player_count_and_config_are_validated(self):
        players = [
            {"player_id": "p{}".format(index + 1), "name": "P", "seat": index, "is_bot": False}
            for index in range(2)
        ]
        with self.assertRaises(ValueError):
            KaribaGame.init_game({}, players[:1])
        with self.assertRaises(ValueError):
            KaribaGame.init_game({}, players + [
                dict(players[0], player_id="p9", seat=9),
                dict(players[0], player_id="p10", seat=10),
                dict(players[0], player_id="p11", seat=11),
            ])
        with self.assertRaises(ValueError):
            KaribaGame.init_game({"rounds": 2}, players)
        with self.assertRaises(ValueError):
            KaribaGame.init_game({"open_draw": "yes"}, players)
        with self.assertRaises(ValueError):
            KaribaGame.init_game({"unknown": 1}, players)
        with self.assertRaises(ValueError):
            KaribaGame.init_game({}, [players[0], dict(players[1], player_id="p1")])


class ChaseRuleTests(KaribaTestCase):
    def test_nearest_weaker_animal_is_chased_even_several_spots_away(self):
        state = self.new_state()
        self.set_stack(state, 4, 2)
        self.set_stack(state, 7, 1)
        self.set_hand(state, "p1", [7, 7, 2, 3, 5])
        self.act(state, "p1", {"type": "play", "animal": 7, "count": 2})
        self.assertEqual(len(state["stacks"]["7"]), 3)
        self.assertEqual(state["stacks"]["4"], [])
        self.assertEqual(len(state["players"]["p1"]["pile"]), 2)
        self.assertTrue(all(card["animal"] == 4 for card in state["players"]["p1"]["pile"]))

    def test_closer_weaker_animal_wins_over_a_bigger_farther_one(self):
        state = self.new_state()
        self.set_stack(state, 2, 5)
        self.set_stack(state, 3, 1)
        self.set_stack(state, 4, 2)
        self.set_hand(state, "p1", [4, 1, 1, 1, 1])
        self.act(state, "p1", {"type": "play", "animal": 4, "count": 1})
        self.assertEqual(state["stacks"]["3"], [])
        self.assertEqual(len(state["stacks"]["2"]), 5)
        self.assertEqual(len(state["players"]["p1"]["pile"]), 1)

    def test_two_cards_never_trigger_a_chase(self):
        state = self.new_state()
        self.set_stack(state, 3, 2)
        self.set_stack(state, 4, 1)
        self.set_hand(state, "p1", [4, 1, 1, 1, 1])
        self.act(state, "p1", {"type": "play", "animal": 4, "count": 1})
        self.assertEqual(len(state["stacks"]["4"]), 2)
        self.assertEqual(len(state["stacks"]["3"]), 2)
        self.assertEqual(state["players"]["p1"]["pile"], [])

    def test_an_existing_herd_of_three_triggers_on_one_more_card(self):
        state = self.new_state()
        self.set_stack(state, 5, 3)
        self.set_stack(state, 2, 2)
        self.set_hand(state, "p1", [5, 1, 1, 1, 1])
        self.act(state, "p1", {"type": "play", "animal": 5, "count": 1})
        self.assertEqual(state["stacks"]["2"], [])
        self.assertEqual(len(state["players"]["p1"]["pile"]), 2)
        self.assertEqual(len(state["stacks"]["5"]), 4)

    def test_no_weaker_animal_means_no_cards(self):
        state = self.new_state()
        self.set_stack(state, 7, 2)
        self.set_hand(state, "p1", [7, 1, 1, 1, 1])
        self.act(state, "p1", {"type": "play", "animal": 7, "count": 1})
        self.assertEqual(len(state["stacks"]["7"]), 3)
        self.assertEqual(state["players"]["p1"]["pile"], [])

    def test_mouse_chases_only_the_elephant(self):
        state = self.new_state()
        self.set_stack(state, 1, 2)
        self.set_stack(state, 3, 4)
        self.set_stack(state, 8, 3)
        self.set_hand(state, "p1", [1, 2, 2, 2, 2])
        self.act(state, "p1", {"type": "play", "animal": 1, "count": 1})
        self.assertEqual(state["stacks"]["8"], [])
        self.assertEqual(len(state["stacks"]["3"]), 4)
        self.assertEqual(len(state["players"]["p1"]["pile"]), 3)
        self.assertTrue(all(card["animal"] == 8 for card in state["players"]["p1"]["pile"]))

    def test_mouse_cannot_chase_anything_but_the_elephant(self):
        state = self.new_state()
        self.set_stack(state, 1, 2)
        self.set_stack(state, 5, 3)
        self.set_hand(state, "p1", [1, 2, 2, 2, 2])
        self.act(state, "p1", {"type": "play", "animal": 1, "count": 1})
        self.assertEqual(len(state["stacks"]["1"]), 3)
        self.assertEqual(len(state["stacks"]["5"]), 3)
        self.assertEqual(state["players"]["p1"]["pile"], [])

    def test_nothing_chases_the_elephant_except_the_mouse(self):
        self.assertEqual(_chase_target({"8": [{}], "7": [{}]}, 7), None)
        self.assertEqual(_chase_target({"8": [{}], "2": [{}]}, 1), 8)
        self.assertEqual(_chase_target({"2": [{}], "3": [{}]}, 1), None)
        self.assertEqual(_chase_target({"6": [], "5": [{}], "2": [{}]}, 7), 5)

    def test_all_cards_of_the_chased_herd_are_taken(self):
        state = self.new_state()
        self.set_stack(state, 6, 6)
        self.set_stack(state, 8, 2)
        self.set_hand(state, "p1", [8, 1, 1, 1, 1])
        self.act(state, "p1", {"type": "play", "animal": 8, "count": 1})
        self.assertEqual(state["stacks"]["6"], [])
        self.assertEqual(len(state["players"]["p1"]["pile"]), 6)
        self.assertEqual(state["players"]["p1"]["stats"]["cards_taken"], 6)
        self.assertEqual(state["players"]["p1"]["stats"]["biggest_capture"], 6)


class TurnFlowTests(KaribaTestCase):
    def test_hand_refills_to_five_and_turn_passes(self):
        state = self.new_state(player_count=3)
        state["deck"] = self.cards([1, 2, 3, 4, 5, 6])
        self.set_hand(state, "p1", [3, 3, 4, 5, 6])
        self.act(state, "p1", {"type": "play", "animal": 3, "count": 2})
        self.assertEqual(len(state["players"]["p1"]["hand"]), HAND_SIZE)
        self.assertEqual(len(state["deck"]), 4)
        self.assertEqual(state["current_turn"], "p2")
        self.assertEqual(state["turn_step"], "play")
        self.assertEqual(state["turn_number"], 1)

    def test_only_the_current_player_may_act(self):
        state = self.new_state()
        self.reject(state, "p2", {"type": "play", "animal": 1, "count": 1})

    def test_invalid_plays_are_rejected(self):
        state = self.new_state()
        self.set_hand(state, "p1", [2, 2, 3, 4, 5])
        self.reject(state, "p1", {"type": "play", "animal": 9, "count": 1})
        self.reject(state, "p1", {"type": "play", "animal": 2, "count": 3})
        self.reject(state, "p1", {"type": "play", "animal": 2, "count": 0})
        self.reject(state, "p1", {"type": "play", "animal": 7, "count": 1})
        self.reject(state, "p1", {"type": "draw_deck"})
        self.assertEqual(len(state["players"]["p1"]["hand"]), 5)
        self.assertEqual(state["current_turn"], "p1")

    def test_legal_actions_follow_the_turn_step(self):
        state = self.new_state(open_draw=True)
        self.assertEqual(KaribaGame.get_legal_actions(state, "p1"), ["play"])
        self.assertEqual(KaribaGame.get_legal_actions(state, "p2"), [])
        self.set_hand(state, "p1", [3, 3, 4, 5, 6])
        self.act(state, "p1", {"type": "play", "animal": 3, "count": 2})
        self.assertEqual(state["turn_step"], "draw")
        self.assertEqual(KaribaGame.get_legal_actions(state, "p1"), ["draw_deck", "draw_open"])
        self.reject(state, "p1", {"type": "play", "animal": 4, "count": 1})


class EndOfRoundTests(KaribaTestCase):
    def finish_round(self, state):
        """Play the last card of the current player with an empty deck."""
        pid = state["current_turn"]
        state["deck"] = []
        state["open_cards"] = []
        state["players"][pid]["hand"] = [self.card(3)]
        self.act(state, pid, {"type": "play", "animal": 3, "count": 1})

    def test_round_ends_when_a_player_plays_their_last_card(self):
        state = self.new_state()
        state["players"]["p1"]["pile"] = self.cards([4, 4, 4])
        state["players"]["p2"]["pile"] = self.cards([2])
        self.set_stack(state, 5, 3)
        self.finish_round(state)
        self.assertEqual(state["phase"], "game_over")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner_ids"], ["p1"])
        self.assertEqual(state["totals"], {"p1": 3, "p2": 1})
        self.assertEqual(state["round_history"][0]["scores"], {"p1": 3, "p2": 1})

    def test_an_empty_hand_does_not_end_the_round_while_cards_can_be_drawn(self):
        state = self.new_state()
        state["deck"] = self.cards([1, 2, 3, 4, 5])
        self.set_hand(state, "p1", [6])
        self.act(state, "p1", {"type": "play", "animal": 6, "count": 1})
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(len(state["players"]["p1"]["hand"]), HAND_SIZE)
        self.assertEqual(state["current_turn"], "p2")

    def test_tied_players_share_the_win(self):
        state = self.new_state()
        state["players"]["p1"]["pile"] = self.cards([4, 4])
        state["players"]["p2"]["pile"] = self.cards([2, 2])
        self.finish_round(state)
        self.assertEqual(state["winner_ids"], ["p1", "p2"])

    def test_final_results_need_every_human_to_confirm_before_play_again(self):
        state = self.new_state(player_count=3)
        self.finish_round(state)
        self.assertEqual(KaribaGame.get_legal_actions(state, "p1"), ["confirm_end"])
        self.reject(state, "p1", {"type": "play_again"})
        self.act(state, "p1", {"type": "confirm_end"})
        self.reject(state, "p1", {"type": "play_again"})
        self.act(state, "p2", {"type": "confirm_end"})
        self.act(state, "p3", {"type": "confirm_end"})
        self.assertEqual(KaribaGame.get_legal_actions(state, "p1"), ["play_again"])
        self.act(state, "p2", {"type": "play_again"})
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["games_played"], 1)
        self.assertEqual(state["totals"], {"p1": 0, "p2": 0, "p3": 0})
        self.assertEqual(state["round"], 1)
        self.assertEqual(state["ready"], [])
        self.assertEqual(self.total_cards(state), 64)

    def test_bots_never_block_confirmation(self):
        state = self.new_state(player_count=2, bots=True)
        self.finish_round(state)
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(KaribaGame.get_legal_actions(state, "p1"), [])
        self.act(state, "p1", {"type": "play_again"})
        self.assertEqual(state["phase"], "playing")


class MultiRoundTests(KaribaTestCase):
    def finish_round(self, state):
        pid = state["current_turn"]
        state["deck"] = []
        state["open_cards"] = []
        state["players"][pid]["hand"] = [self.card(3)]
        self.act(state, pid, {"type": "play", "animal": 3, "count": 1})

    def test_rounds_pause_until_every_human_is_ready(self):
        state = self.new_state(player_count=3, rounds=3)
        state["players"]["p1"]["pile"] = self.cards([4, 4])
        self.finish_round(state)
        self.assertEqual(state["phase"], "round_over")
        self.assertEqual(state["game_over"], False)
        self.assertEqual(KaribaGame.get_legal_actions(state, "p1"), ["next_round"])
        self.act(state, "p1", {"type": "next_round"})
        self.assertEqual(state["phase"], "round_over")
        self.assertEqual(KaribaGame.get_legal_actions(state, "p1"), [])
        self.reject(state, "p1", {"type": "play"})
        self.act(state, "p2", {"type": "next_round"})
        self.act(state, "p3", {"type": "next_round"})
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["current_turn"], state["turn_order"][1])
        self.assertEqual(state["totals"], {"p1": 2, "p2": 0, "p3": 0})
        self.assertEqual(self.total_cards(state), 64)

    def test_three_rounds_add_up_to_one_winner(self):
        state = self.new_state(player_count=2, rounds=3)
        state["players"]["p1"]["pile"] = self.cards([4, 4])
        self.finish_round(state)
        self.act(state, "p1", {"type": "next_round"})
        self.act(state, "p2", {"type": "next_round"})
        self.assertEqual(state["round"], 2)
        state["players"]["p2"]["pile"] = self.cards([4, 4, 4])
        self.finish_round(state)
        self.act(state, "p1", {"type": "next_round"})
        self.act(state, "p2", {"type": "next_round"})
        self.assertEqual(state["round"], 3)
        state["players"]["p1"]["pile"] = self.cards([4])
        self.finish_round(state)
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(state["totals"], {"p1": 3, "p2": 3})
        self.assertEqual(state["winner_ids"], ["p1", "p2"])
        self.assertEqual(len(state["round_history"]), 3)

    def test_all_bot_rooms_move_on_without_a_pause(self):
        state = self.new_state(player_count=2, rounds=3, bots=True)
        self.finish_round(state)
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["round"], 2)


class OpenDrawTests(KaribaTestCase):
    def test_open_cards_can_be_taken_and_are_replaced_at_end_of_turn(self):
        state = self.new_state(open_draw=True)
        state["open_cards"] = self.cards([8, 6, 2])
        state["deck"] = self.cards([1, 2, 3, 4, 5, 6, 7])
        self.set_hand(state, "p1", [3, 3, 4, 5])
        self.act(state, "p1", {"type": "play", "animal": 3, "count": 2})
        self.assertEqual(state["turn_step"], "draw")
        view = KaribaGame.get_public_view(state, "p1")
        self.assertEqual(view["options"]["need"], 3)
        self.assertEqual(view["options"]["open_slots"], [0, 1, 2])
        self.act(state, "p1", {"type": "draw_open", "slot": 1})
        self.assertIsNone(state["open_cards"][1])
        self.assertEqual(state["turn_step"], "draw")
        self.assertEqual(len(state["players"]["p1"]["hand"]), 3)
        self.act(state, "p1", {"type": "draw_deck", "count": 5})
        self.assertEqual(len(state["players"]["p1"]["hand"]), HAND_SIZE)
        self.assertEqual(state["turn_step"], "play")
        self.assertEqual(state["current_turn"], "p2")
        self.assertIsNotNone(state["open_cards"][1])

    def test_taking_an_open_card_is_rejected_once_it_is_gone(self):
        state = self.new_state(open_draw=True)
        state["open_cards"] = self.cards([8, 6, 2])
        state["deck"] = self.cards([1, 2, 3, 4, 5, 6, 7])
        self.set_hand(state, "p1", [3, 3, 4, 5])
        self.act(state, "p1", {"type": "play", "animal": 3, "count": 2})
        self.act(state, "p1", {"type": "draw_open", "slot": 0})
        self.reject(state, "p1", {"type": "draw_open", "slot": 0})
        self.reject(state, "p1", {"type": "draw_open", "slot": 7})

    def test_draw_step_ends_when_no_card_is_left_to_draw(self):
        state = self.new_state(open_draw=True)
        state["open_cards"] = [self.card(8), None, None]
        state["deck"] = []
        self.set_hand(state, "p1", [3, 3, 4, 5])
        self.act(state, "p1", {"type": "play", "animal": 3, "count": 2})
        self.assertEqual(state["turn_step"], "draw")
        self.assertEqual(KaribaGame.get_legal_actions(state, "p1"), ["draw_open"])
        self.act(state, "p1", {"type": "draw_open", "slot": 0})
        self.assertEqual(state["turn_step"], "play")
        self.assertEqual(state["current_turn"], "p2")
        self.assertEqual(len(state["players"]["p1"]["hand"]), 3)

    def test_round_ends_when_the_last_card_is_played_and_nothing_can_be_drawn(self):
        state = self.new_state(open_draw=True)
        state["open_cards"] = [None, None, None]
        state["deck"] = []
        self.set_hand(state, "p1", [3])
        self.act(state, "p1", {"type": "play", "animal": 3, "count": 1})
        self.assertEqual(state["phase"], "game_over")


class PublicViewTests(KaribaTestCase):
    def test_hidden_information_is_not_leaked_during_play(self):
        state = self.new_state(player_count=3)
        state["players"]["p2"]["pile"] = self.cards([4, 4])
        view = KaribaGame.get_public_view(state, "p1")
        self.assertEqual(view["game_id"], "kariba")
        self.assertEqual(view["you"], "p1")
        self.assertEqual(len(view["your_hand"]), HAND_SIZE)
        for row in view["players"]:
            self.assertNotIn("hand", row)
            self.assertNotIn("pile", row)
            self.assertIn("hand_count", row)
        self.assertEqual(view["players"][1]["pile_count"], 2)
        self.assertNotIn("deck", view)
        self.assertEqual(view["deck_count"], len(state["deck"]))
        self.assertEqual(len(view["stacks"]), len(ANIMAL_VALUES))
        self.assertIsNone(view["summary"])

    def test_options_preview_what_each_card_count_would_do(self):
        state = self.new_state()
        self.set_stack(state, 4, 3)
        self.set_stack(state, 6, 2)
        self.set_hand(state, "p1", [6, 6, 6, 1, 1])
        view = KaribaGame.get_public_view(state, "p1")
        plays = {entry["animal"]: entry for entry in view["options"]["plays"]}
        self.assertEqual(sorted(plays), [1, 6])
        self.assertEqual(plays[6]["held"], 3)
        self.assertEqual(plays[6]["previews"][0], {
            "count": 1, "stack_after": 3, "triggers": True, "target": 4, "gain": 3,
        })
        self.assertEqual(plays[1]["target"], None)
        self.assertIsNone(KaribaGame.get_public_view(state, "p2")["options"])

    def test_round_end_reveals_a_detailed_breakdown(self):
        state = self.new_state()
        state["players"]["p1"]["pile"] = self.cards([4, 4, 2])
        state["players"]["p2"]["pile"] = self.cards([8])
        state["deck"] = []
        state["players"]["p1"]["hand"] = [self.card(3)]
        self.act(state, "p1", {"type": "play", "animal": 3, "count": 1})
        view = KaribaGame.get_public_view(state, "p2")
        summary = view["summary"]
        self.assertEqual(summary["phase"], "game_over")
        self.assertEqual(summary["ended_by"], "p1")
        rows = {row["player_id"]: row for row in summary["rows"]}
        self.assertTrue(rows["p1"]["is_winner"])
        self.assertEqual(rows["p1"]["pile"], {"2": 1, "4": 2})
        self.assertEqual(rows["p1"]["total"], 3)
        self.assertEqual(rows["p2"]["pile"], {"8": 1})
        self.assertEqual(rows["p1"]["stats"]["cards_played"], 1)
        self.assertIn("captures", rows["p1"]["stats"])

    def test_state_survives_serialization(self):
        state = self.new_state(player_count=4, rounds=3, open_draw=True)
        restored = KaribaGame.deserialize(KaribaGame.serialize(state))
        self.assertEqual(restored, state)
        self.assertEqual(
            KaribaGame.get_public_view(restored, "p1"),
            KaribaGame.get_public_view(state, "p1"),
        )


class BotTests(KaribaTestCase):
    def test_bot_takes_an_available_capture(self):
        state = self.new_state(bots=True)
        self.set_stack(state, 4, 4)
        self.set_stack(state, 5, 2)
        self.set_stack(state, 7, 1)
        self.set_hand(state, "p1", [7, 7, 3, 3, 2])
        action = KaribaGame.bot_move(state, "p1")
        self.assertEqual(action["type"], "play")
        self.assertEqual(action["animal"], 7)
        self.assertEqual(action["count"], 2)

    def test_bot_keeps_mice_when_no_elephant_is_present(self):
        state = self.new_state(bots=True)
        self.set_stack(state, 1, 2)
        self.set_hand(state, "p1", [1, 4, 4, 4, 4])
        action = KaribaGame.bot_move(state, "p1")
        self.assertEqual(action["animal"], 4)

    def test_bot_returns_nothing_outside_its_turn(self):
        state = self.new_state(bots=True)
        self.assertIsNone(KaribaGame.bot_move(state, "p2"))

    def play_out(self, state, limit=600):
        steps = 0
        while state["phase"] == "playing" and steps < limit:
            pid = state["current_turn"]
            self.assertTrue(KaribaGame.get_legal_actions(state, pid), "no legal action for " + pid)
            action = KaribaGame.bot_move(state, pid)
            self.assertIsNotNone(action, "bot produced no action for " + pid)
            payload = {key: value for key, value in action.items() if key != "delay_ms"}
            self.act(state, pid, payload)
            self.assertEqual(self.total_cards(state), 64)
            steps += 1
        return steps

    def test_a_full_bot_game_terminates(self):
        for open_draw in (False, True):
            for player_count in (2, 3, 4):
                state = self.new_state(
                    player_count=player_count, open_draw=open_draw, seed="bot-{}-{}".format(player_count, open_draw), bots=True
                )
                self.play_out(state)
                self.assertEqual(state["phase"], "game_over", "game did not finish")
                self.assertTrue(state["winner_ids"])
                scores = state["round_history"][0]["scores"]
                self.assertEqual(max(scores.values()), state["totals"][max(scores, key=scores.get)])

    def test_a_full_three_round_bot_match_terminates(self):
        state = self.new_state(player_count=3, rounds=3, seed="bot-match", bots=True)
        for _ in range(3):
            self.play_out(state)
            if state["phase"] == "round_over":
                for pid in ("p1", "p2", "p3"):
                    if pid not in state["ready"]:
                        self.act(state, pid, {"type": "next_round"})
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(len(state["round_history"]), 3)
        self.assertEqual(sum(state["totals"].values()), sum(
            entry["scores"][pid] for entry in state["round_history"] for pid in state["turn_order"]
        ))


class ServerHookTests(unittest.TestCase):
    def test_hidden_information_hooks_are_declared(self):
        self.assertTrue(SERVER_HOOKS.hide_config_seed)
        self.assertTrue(SERVER_HOOKS.blocks_save_download)
        self.assertTrue(SERVER_HOOKS.restore_for_reconnect)
        self.assertEqual(SERVER_HOOKS.bot_action_visibility, "type")
        self.assertEqual(CHASE_THRESHOLD, 3)


if __name__ == "__main__":
    unittest.main()
