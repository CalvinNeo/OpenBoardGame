"""Focused rule tests for Skyscraper (GoTown)."""

import copy
import json
import unittest

from game.skyscraper import (
    ACTION_SCHEMA,
    CONFIG_SCHEMA,
    FLOOR_SUM,
    HAND_LIMIT,
    HAND_REFILL,
    SERVER_HOOKS,
    STARTING_HAND,
    SkyscraperGame,
    build_deck,
)


def make_card(kind, value=None, card_id=None, wild=False):
    return {"id": card_id, "kind": kind, "value": value, "wild": wild}


class SkyscraperTestCase(unittest.TestCase):
    def setUp(self):
        self._next_id = 1000

    def card(self, kind, value=None):
        self._next_id += 1
        return make_card(kind, value, self._next_id, kind == "wild")

    def new_state(self, player_count=2, target=5, seed="test-seed", bots=False):
        players = [
            {
                "player_id": "p{}".format(index + 1),
                "name": "Player {}".format(index + 1),
                "seat": index,
                "is_bot": bots,
            }
            for index in range(player_count)
        ]
        state = SkyscraperGame.init_game({"target_floors": target, "seed": seed}, players)
        state["players"]["p1"]["hand"] = []
        state["players"]["p1"]["floors"] = []
        for index in range(1, player_count):
            pid = "p{}".format(index + 1)
            state["players"][pid]["hand"] = []
            state["players"][pid]["floors"] = []
            state["players"][pid]["pending_milkshakes"] = []
            state["players"][pid]["skip_turns"] = 0
        state["deck"] = [self.card("floor", value) for value in (1, 8, 2, 7, 3, 6, 4, 5)]
        state["discard"] = []
        state["current_turn"] = "p1"
        state["log"] = []
        return state

    def give_floor(self, state, pid, first, second, watchdog=None):
        if first["wild"]:
            first = dict(first, value=FLOOR_SUM - second["value"])
        if second["wild"]:
            second = dict(second, value=FLOOR_SUM - first["value"])
        floor = {"cards": [first, second], "watchdog": watchdog}
        state["players"][pid]["floors"].append(floor)
        return floor

    def act(self, state, pid, action):
        events, error = SkyscraperGame.apply_action(state, pid, action)
        self.assertIsNone(error, "unexpected error for {}: {}".format(action, error))
        return events

    def reject(self, state, pid, action):
        events, error = SkyscraperGame.apply_action(state, pid, action)
        self.assertIsNotNone(error, "expected {} to be rejected".format(action))
        self.assertEqual(events, [])
        return error


class DeckAndSetupTests(SkyscraperTestCase):
    def test_deck_has_the_official_54_cards(self):
        deck = build_deck()
        self.assertEqual(len(deck), 54)
        self.assertEqual(len({card["id"] for card in deck}), 54)
        floors = [card for card in deck if card["kind"] == "floor"]
        self.assertEqual(len(floors), 32)
        for value in range(1, 9):
            self.assertEqual(sum(1 for card in floors if card["value"] == value), 4)
        counts = {}
        for card in deck:
            counts[card["kind"]] = counts.get(card["kind"], 0) + 1
        self.assertEqual(counts["wild"], 4)
        self.assertEqual(
            {key: counts[key] for key in (
                "watchdog", "bone", "jackhammer", "wrecking_ball",
                "milkshake", "donut", "thief", "master_thief",
            )},
            {"watchdog": 4, "bone": 2, "jackhammer": 3, "wrecking_ball": 1,
             "milkshake": 3, "donut": 1, "thief": 3, "master_thief": 1},
        )

    def test_setup_deals_five_cards_and_first_player_draws(self):
        players = [
            {"player_id": "a", "name": "A", "seat": 0, "is_bot": False},
            {"player_id": "b", "name": "B", "seat": 1, "is_bot": False},
            {"player_id": "c", "name": "C", "seat": 2, "is_bot": False},
        ]
        state = SkyscraperGame.init_game({"target_floors": 4, "seed": 7}, players)
        self.assertEqual(state["turn_order"], ["a", "b", "c"])
        self.assertEqual(state["config"]["target_floors"], 4)
        hands = {pid: len(player["hand"]) for pid, player in state["players"].items()}
        for pid, size in hands.items():
            expected = STARTING_HAND + (1 if pid == state["current_turn"] else 0)
            self.assertEqual(size, expected)
        self.assertEqual(len(state["deck"]) + sum(hands.values()), 54)
        self.assertEqual(state["phase"], "playing")
        self.assertFalse(state["game_over"])

    def test_config_and_player_count_are_validated(self):
        players = [
            {"player_id": "a", "name": "A", "seat": 0, "is_bot": False},
            {"player_id": "b", "name": "B", "seat": 1, "is_bot": False},
        ]
        with self.assertRaises(ValueError):
            SkyscraperGame.init_game({"target_floors": 3}, players)
        with self.assertRaises(ValueError):
            SkyscraperGame.init_game({"target_floors": 5, "extra": 1}, players)
        with self.assertRaises(ValueError):
            SkyscraperGame.init_game({}, players[:1])
        with self.assertRaises(ValueError):
            SkyscraperGame.init_game({}, players + [{"player_id": "c", "name": "C", "seat": 2}] * 3)

    def test_schemas_expose_the_supported_actions_and_config(self):
        self.assertIn("build", ACTION_SCHEMA["properties"]["type"]["enum"])
        self.assertIn("play_again", ACTION_SCHEMA["properties"]["type"]["enum"])
        self.assertEqual(CONFIG_SCHEMA["properties"]["target_floors"]["enum"], [4, 5])

    def test_server_hooks_keep_seed_private_and_mask_bot_cards(self):
        self.assertTrue(SERVER_HOOKS.hide_config_seed)
        self.assertTrue(SERVER_HOOKS.requires_confirmed_end_to_reopen)
        public = SERVER_HOOKS.bot_action_visibility(
            {"type": "build", "cards": [3, 9], "card_id": 3}
        )
        self.assertEqual(public, {"type": "build"})


class BuildTests(SkyscraperTestCase):
    def test_two_cards_must_add_up_to_nine(self):
        state = self.new_state()
        two, three, seven = self.card("floor", 2), self.card("floor", 3), self.card("floor", 7)
        state["players"]["p1"]["hand"] = [two, three, seven]
        self.reject(state, "p1", {"type": "build", "cards": [two["id"], three["id"]]})
        self.assertEqual(len(state["players"]["p1"]["floors"]), 0)
        self.act(state, "p1", {"type": "build", "cards": [two["id"], seven["id"]]})
        floors = state["players"]["p1"]["floors"]
        self.assertEqual(len(floors), 1)
        self.assertEqual(sorted(card["value"] for card in floors[0]["cards"]), [2, 7])
        self.assertEqual(state["players"]["p1"]["hand"], [three])
        self.assertEqual(state["played_this_turn"], 1)

    def test_wild_takes_the_complementary_value_but_two_wilds_cannot_pair(self):
        state = self.new_state()
        wild, other_wild, four = self.card("wild"), self.card("wild"), self.card("floor", 4)
        state["players"]["p1"]["hand"] = [wild, other_wild, four]
        self.reject(state, "p1", {"type": "build", "cards": [wild["id"], other_wild["id"]]})
        self.act(state, "p1", {"type": "build", "cards": [wild["id"], four["id"]]})
        floor = state["players"]["p1"]["floors"][0]
        self.assertEqual(sorted(card["value"] for card in floor["cards"]), [4, 5])
        wild_card = next(card for card in floor["cards"] if card["wild"])
        self.assertEqual(wild_card["value"], 5)

    def test_build_is_rejected_out_of_turn_and_for_unknown_players(self):
        state = self.new_state()
        two, seven = self.card("floor", 2), self.card("floor", 7)
        state["players"]["p2"]["hand"] = [two, seven]
        self.reject(state, "p2", {"type": "build", "cards": [two["id"], seven["id"]]})
        self.reject(state, "nobody", {"type": "end_turn"})


class StealTests(SkyscraperTestCase):
    def test_steal_builds_a_floor_and_destroys_the_victim_floor(self):
        state = self.new_state()
        victim_low, victim_high = self.card("floor", 3), self.card("floor", 6)
        self.give_floor(state, "p2", victim_low, victim_high)
        six, four = self.card("floor", 6), self.card("floor", 4)
        state["players"]["p1"]["hand"] = [six, four]
        # 3 from the victim needs a 6 from hand.
        self.act(state, "p1", {
            "type": "steal_build", "card_id": six["id"],
            "target_player": "p2", "target_card_id": victim_low["id"],
        })
        self.assertEqual(state["players"]["p2"]["floors"], [])
        floor = state["players"]["p1"]["floors"][0]
        self.assertEqual(sorted(card["value"] for card in floor["cards"]), [3, 6])
        self.assertEqual([card["id"] for card in state["discard"]], [victim_high["id"]])
        self.assertEqual(state["players"]["p2"]["stats"]["lost_stolen"], 1)

    def test_only_the_unprotected_top_floor_can_be_stolen(self):
        state = self.new_state()
        bottom = self.give_floor(state, "p2", self.card("floor", 3), self.card("floor", 6))
        self.give_floor(state, "p2", self.card("floor", 1), self.card("floor", 8))
        six, three = self.card("floor", 6), self.card("floor", 3)
        state["players"]["p1"]["hand"] = [six, three]
        # A card on a lower floor is off limits.
        self.reject(state, "p1", {
            "type": "steal_build", "card_id": six["id"],
            "target_player": "p2", "target_card_id": bottom["cards"][0]["id"],
        })
        # The complement must match the chosen top card.
        self.reject(state, "p1", {
            "type": "steal_build", "card_id": three["id"],
            "target_player": "p2", "target_card_id": state["players"]["p2"]["floors"][1]["cards"][0]["id"],
        })
        self.assertEqual(len(state["players"]["p2"]["floors"]), 2)

    def test_watchdog_blocks_stealing_and_jackhammer_but_not_the_wrecking_ball(self):
        state = self.new_state()
        self.give_floor(state, "p2", self.card("floor", 3), self.card("floor", 6),
                        watchdog=self.card("watchdog"))
        six = self.card("floor", 6)
        jackhammer, wrecking_ball = self.card("jackhammer"), self.card("wrecking_ball")
        state["players"]["p1"]["hand"] = [six, jackhammer, wrecking_ball]
        options = SkyscraperGame.get_public_view(state, "p1")["options"]
        self.assertEqual(options["steal_builds"], [])
        self.assertEqual(
            [item["tool"] for item in options["demolish"]], ["wrecking_ball"]
        )
        self.reject(state, "p1", {"type": "demolish", "card_id": jackhammer["id"], "target_player": "p2"})
        self.reject(state, "p1", {
            "type": "steal_build", "card_id": six["id"],
            "target_player": "p2", "target_card_id": state["players"]["p2"]["floors"][0]["cards"][0]["id"],
        })
        self.act(state, "p1", {"type": "demolish", "card_id": wrecking_ball["id"], "target_player": "p2"})
        self.assertEqual(state["players"]["p2"]["floors"], [])
        discarded_kinds = sorted(card["kind"] for card in state["discard"])
        self.assertEqual(discarded_kinds, ["floor", "floor", "watchdog", "wrecking_ball"])

    def test_stolen_wild_keeps_its_value(self):
        state = self.new_state()
        wild, three = self.card("wild"), self.card("floor", 3)
        self.give_floor(state, "p2", wild, three)
        # The wild on the victim floor stands for 6, so only a 3 can steal it.
        six, three_own = self.card("floor", 6), self.card("floor", 3)
        state["players"]["p1"]["hand"] = [six, three_own]
        self.reject(state, "p1", {
            "type": "steal_build", "card_id": six["id"],
            "target_player": "p2", "target_card_id": wild["id"],
        })
        self.act(state, "p1", {
            "type": "steal_build", "card_id": three_own["id"],
            "target_player": "p2", "target_card_id": wild["id"],
        })
        floor = state["players"]["p1"]["floors"][0]
        self.assertEqual(sorted(card["value"] for card in floor["cards"]), [3, 6])
        self.assertTrue(any(card["wild"] for card in floor["cards"]))

    def test_jackhammer_only_hits_an_opponent_top_floor(self):
        state = self.new_state()
        self.give_floor(state, "p1", self.card("floor", 1), self.card("floor", 8))
        self.give_floor(state, "p2", self.card("floor", 2), self.card("floor", 7))
        jackhammer = self.card("jackhammer")
        state["players"]["p1"]["hand"] = [jackhammer]
        self.reject(state, "p1", {"type": "demolish", "card_id": jackhammer["id"], "target_player": "p1"})
        self.act(state, "p1", {"type": "demolish", "card_id": jackhammer["id"], "target_player": "p2"})
        self.assertEqual(state["players"]["p2"]["floors"], [])
        self.assertEqual(len(state["players"]["p1"]["floors"]), 1)


class WatchdogAndBoneTests(SkyscraperTestCase):
    def test_watchdog_needs_an_own_floor_and_one_per_floor(self):
        state = self.new_state()
        self.give_floor(state, "p1", self.card("floor", 1), self.card("floor", 8))
        self.give_floor(state, "p2", self.card("floor", 2), self.card("floor", 7))
        first_dog, second_dog = self.card("watchdog"), self.card("watchdog")
        state["players"]["p1"]["hand"] = [first_dog, second_dog]
        self.reject(state, "p1", {"type": "watchdog", "card_id": first_dog["id"], "floor_index": 1})
        self.act(state, "p1", {"type": "watchdog", "card_id": first_dog["id"], "floor_index": 0})
        self.assertTrue(state["players"]["p1"]["floors"][0]["watchdog"])
        self.reject(state, "p1", {"type": "watchdog", "card_id": second_dog["id"], "floor_index": 0})

    def test_bone_lures_a_watchdog_away_and_both_cards_are_discarded(self):
        state = self.new_state()
        self.give_floor(state, "p2", self.card("floor", 3), self.card("floor", 6),
                        watchdog=self.card("watchdog"))
        bone = self.card("bone")
        state["players"]["p1"]["hand"] = [bone]
        self.act(state, "p1", {
            "type": "bone", "card_id": bone["id"], "target_player": "p2", "floor_index": 0,
        })
        self.assertFalse(state["players"]["p2"]["floors"][0]["watchdog"])
        self.assertEqual(sorted(card["kind"] for card in state["discard"]), ["bone", "watchdog"])


class ThiefTests(SkyscraperTestCase):
    def test_thief_takes_one_random_hand_card_without_revealing_it(self):
        state = self.new_state()
        stolen_candidates = [self.card("floor", 1), self.card("floor", 8), self.card("thief")]
        state["players"]["p2"]["hand"] = list(stolen_candidates)
        thief = self.card("thief")
        state["players"]["p1"]["hand"] = [thief]
        events = self.act(state, "p1", {"type": "thief", "card_id": thief["id"], "target_player": "p2"})
        self.assertEqual(len(state["players"]["p2"]["hand"]), 2)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 1)
        moved = state["players"]["p1"]["hand"][0]
        self.assertIn(moved["id"], [card["id"] for card in stolen_candidates])
        self.assertNotIn(thief["id"], [card["id"] for card in state["players"]["p1"]["hand"]])
        payload = json.dumps(events + state["log"])
        self.assertNotIn(str(moved["id"]), payload)
        self.assertEqual(events[0]["payload"]["targets"], ["p2"])

    def test_master_thief_steals_one_card_from_every_opponent(self):
        state = self.new_state(player_count=3)
        state["players"]["p2"]["hand"] = [self.card("floor", 1), self.card("floor", 2)]
        state["players"]["p3"]["hand"] = [self.card("floor", 3)]
        master = self.card("master_thief")
        state["players"]["p1"]["hand"] = [master]
        self.act(state, "p1", {"type": "thief", "card_id": master["id"]})
        self.assertEqual(len(state["players"]["p1"]["hand"]), 2)
        self.assertEqual(len(state["players"]["p2"]["hand"]), 1)
        self.assertEqual(state["players"]["p3"]["hand"], [])
        self.assertEqual(state["players"]["p1"]["stats"]["cards_stolen"], 2)

    def test_thief_needs_a_target_with_cards(self):
        state = self.new_state()
        thief = self.card("thief")
        state["players"]["p1"]["hand"] = [thief]
        self.reject(state, "p1", {"type": "thief", "card_id": thief["id"], "target_player": "p2"})


class SkipTests(SkyscraperTestCase):
    def test_milkshake_makes_the_victim_skip_without_drawing_or_refilling(self):
        state = self.new_state()
        milkshake = self.card("milkshake")
        state["players"]["p1"]["hand"] = [milkshake]
        state["players"]["p2"]["hand"] = [self.card("floor", 1)]
        self.act(state, "p1", {"type": "milkshake", "card_id": milkshake["id"], "target_player": "p2"})
        self.assertEqual(len(state["players"]["p2"]["pending_milkshakes"]), 1)
        events = self.act(state, "p1", {"type": "end_turn"})
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(state["players"]["p2"]["hand"], state["players"]["p2"]["hand"][:1])
        self.assertEqual(len(state["players"]["p2"]["hand"]), 1)
        self.assertEqual(state["players"]["p2"]["pending_milkshakes"], [])
        self.assertIn(milkshake["id"], [card["id"] for card in state["discard"]])
        skipped = [event for event in events if event["type"] == "skyscraper:turn_skipped"]
        self.assertEqual(len(skipped), 1)
        self.assertEqual(skipped[0]["payload"]["player_id"], "p2")

    def test_stacked_milkshakes_still_skip_only_one_turn(self):
        state = self.new_state()
        first, second = self.card("milkshake"), self.card("milkshake")
        state["players"]["p1"]["hand"] = [first, second]
        self.act(state, "p1", {"type": "milkshake", "card_id": first["id"], "target_player": "p2"})
        self.act(state, "p1", {"type": "milkshake", "card_id": second["id"], "target_player": "p2"})
        self.assertEqual(len(state["players"]["p2"]["pending_milkshakes"]), 2)
        events = self.act(state, "p1", {"type": "end_turn"})
        skipped = [event for event in events if event["type"] == "skyscraper:turn_skipped"]
        self.assertEqual(len(skipped), 1)
        self.assertEqual(skipped[0]["payload"]["milkshakes"], 2)
        self.assertEqual(state["current_turn"], "p1")

    def test_donut_truck_skips_everyone_else_and_grants_an_extra_turn(self):
        state = self.new_state(player_count=3)
        donut = self.card("donut")
        state["players"]["p1"]["hand"] = [donut]
        self.act(state, "p1", {"type": "donut", "card_id": donut["id"]})
        self.assertEqual(state["players"]["p2"]["skip_turns"], 1)
        self.assertEqual(state["players"]["p3"]["skip_turns"], 1)
        self.assertEqual(state["extra_turns"], 1)
        self.act(state, "p1", {"type": "end_turn"})
        # Refilled to 3 and then drew the extra turn's card.
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(len(state["players"]["p1"]["hand"]), HAND_REFILL + 1)
        self.assertEqual(state["extra_turns"], 0)
        events = self.act(state, "p1", {"type": "end_turn"})
        skipped = [event["payload"]["player_id"] for event in events
                   if event["type"] == "skyscraper:turn_skipped"]
        self.assertEqual(skipped, ["p2", "p3"])
        self.assertEqual(state["current_turn"], "p1")


class HandAndDeckTests(SkyscraperTestCase):
    def test_turn_start_does_not_draw_at_the_hand_limit(self):
        state = self.new_state()
        full_hand = [self.card("floor", value) for value in range(1, HAND_LIMIT + 1)]
        state["players"]["p1"]["hand"] = full_hand
        state["current_turn"] = "p2"
        self.act(state, "p2", {"type": "end_turn"})
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(len(state["players"]["p1"]["hand"]), HAND_LIMIT)

    def test_turn_end_refills_only_below_three_cards(self):
        state = self.new_state()
        state["players"]["p1"]["hand"] = [self.card("floor", 1), self.card("floor", 2)]
        self.act(state, "p1", {"type": "end_turn"})
        self.assertEqual(len(state["players"]["p1"]["hand"]), HAND_REFILL)
        state["current_turn"] = "p1"
        state["players"]["p1"]["hand"] = [self.card("floor", value) for value in (1, 2, 3, 4)]
        self.act(state, "p1", {"type": "end_turn"})
        self.assertEqual(len(state["players"]["p1"]["hand"]), 4)

    def test_empty_deck_reshuffles_the_discard_pile(self):
        state = self.new_state()
        state["deck"] = []
        state["discard"] = [self.card("floor", value) for value in (1, 2, 3, 4)]
        state["players"]["p1"]["hand"] = []
        self.act(state, "p1", {"type": "end_turn"})
        self.assertEqual(len(state["players"]["p1"]["hand"]), HAND_REFILL)
        # The fourth reshuffled card goes to the next player at the start of their turn.
        self.assertEqual(state["discard"], [])
        self.assertEqual(len(state["deck"]) + len(state["players"]["p2"]["hand"]), 1)
        self.assertTrue(any(entry["kind"] == "reshuffle" for entry in state["log"]))

    def test_game_ends_when_the_cards_run_out_and_nobody_can_build(self):
        state = self.new_state()
        state["deck"] = []
        state["discard"] = []
        self.give_floor(state, "p2", self.card("floor", 1), self.card("floor", 8))
        state["players"]["p1"]["hand"] = [self.card("watchdog")]
        state["players"]["p2"]["hand"] = []
        self.act(state, "p1", {"type": "end_turn"})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner_ids"], ["p2"])
        self.assertEqual(state["end_reason"], "stalled")


class EndGameTests(SkyscraperTestCase):
    def test_reaching_the_target_floors_wins_immediately(self):
        state = self.new_state(target=4)
        for _ in range(3):
            self.give_floor(state, "p1", self.card("floor", 1), self.card("floor", 8))
        two, seven = self.card("floor", 2), self.card("floor", 7)
        extra = self.card("milkshake")
        state["players"]["p1"]["hand"] = [two, seven, extra]
        events = self.act(state, "p1", {"type": "build", "cards": [two["id"], seven["id"]]})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(state["winner_ids"], ["p1"])
        self.assertEqual(state["current_turn"], None)
        self.assertTrue(any(event["type"] == "skyscraper:game_over" for event in events))
        self.reject(state, "p1", {"type": "milkshake", "card_id": extra["id"], "target_player": "p2"})

    def test_humans_must_confirm_before_play_again(self):
        players = [
            {"player_id": "p1", "name": "A", "seat": 0, "is_bot": False},
            {"player_id": "p2", "name": "B", "seat": 1, "is_bot": False},
            {"player_id": "bot", "name": "Bot", "seat": 2, "is_bot": True},
        ]
        state = SkyscraperGame.init_game({"target_floors": 4, "seed": 11}, players)
        for _ in range(3):
            self.give_floor(state, "p1", self.card("floor", 1), self.card("floor", 8))
        state["current_turn"] = "p1"
        two, seven = self.card("floor", 2), self.card("floor", 7)
        state["players"]["p1"]["hand"] = [two, seven]
        self.act(state, "p1", {"type": "build", "cards": [two["id"], seven["id"]]})
        # Bots count as confirmed on their own.
        self.assertEqual(state["ready"], ["bot"])
        self.assertEqual(SkyscraperGame.get_legal_actions(state, "p1"), ["confirm_end"])
        self.assertEqual(SkyscraperGame.get_legal_actions(state, "bot"), [])
        self.reject(state, "p1", {"type": "play_again"})
        self.act(state, "p1", {"type": "confirm_end"})
        # Play Again stays locked until every human has confirmed.
        self.assertEqual(SkyscraperGame.get_legal_actions(state, "p1"), [])
        self.assertEqual(SkyscraperGame.get_legal_actions(state, "p2"), ["confirm_end"])
        self.reject(state, "p1", {"type": "play_again"})
        self.act(state, "p2", {"type": "confirm_end"})
        self.assertEqual(SkyscraperGame.get_legal_actions(state, "p1"), ["play_again"])
        self.assertEqual(SkyscraperGame.get_legal_actions(state, "p2"), ["play_again"])
        self.act(state, "p2", {"type": "play_again"})
        self.assertFalse(state["game_over"])
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["games_played"], 1)
        self.assertEqual(state["config"]["target_floors"], 4)
        self.assertEqual(state["turn_order"], ["p1", "p2", "bot"])
        self.assertTrue(all(len(state["players"][pid]["floors"]) == 0 for pid in state["turn_order"]))


class ViewAndBotTests(SkyscraperTestCase):
    def test_public_view_hides_other_hands(self):
        state = self.new_state()
        secret = self.card("floor", 5)
        state["players"]["p2"]["hand"] = [secret]
        state["players"]["p1"]["hand"] = [self.card("floor", 4)]
        view = SkyscraperGame.get_public_view(state, "p1")
        self.assertEqual(view["your_hand"][0]["value"], 4)
        other = next(row for row in view["players"] if row["player_id"] == "p2")
        self.assertEqual(other["hand_count"], 1)
        self.assertNotIn("hand", other)
        self.assertNotIn(str(secret["id"]), json.dumps(view))
        self.assertIn("end_turn", view["legal_actions"])
        self.assertIsNotNone(view["options"])
        self.assertIsNone(SkyscraperGame.get_public_view(state, "p2")["options"])

    def test_bot_moves_are_legal_and_a_bot_game_finishes(self):
        players = [
            {"player_id": "b1", "name": "Bot 1", "seat": 0, "is_bot": True},
            {"player_id": "b2", "name": "Bot 2", "seat": 1, "is_bot": True},
            {"player_id": "b3", "name": "Bot 3", "seat": 2, "is_bot": True},
        ]
        state = SkyscraperGame.init_game({"target_floors": 5, "seed": "bot-game"}, players)
        steps = 0
        while not state["game_over"] and steps < 3000:
            pid = state["current_turn"]
            self.assertIsNotNone(pid)
            self.assertIn("end_turn", SkyscraperGame.get_legal_actions(state, pid))
            action = SkyscraperGame.bot_move(state, pid)
            self.assertIsInstance(action, dict)
            self.assertIn(action["type"], SkyscraperGame.get_legal_actions(state, pid))
            events, error = SkyscraperGame.apply_action(state, pid, {k: v for k, v in action.items() if k != "delay_ms"})
            self.assertIsNone(error, "bot produced an illegal action: {} -> {}".format(action, error))
            steps += 1
        self.assertTrue(state["game_over"], "bot game did not finish in {} steps".format(steps))
        self.assertTrue(state["winner_ids"])
        winner_floors = len(state["players"][state["winner_ids"][0]]["floors"])
        self.assertGreaterEqual(winner_floors, 1)

    def test_serialize_round_trip_keeps_a_playable_state(self):
        state = self.new_state()
        two, seven = self.card("floor", 2), self.card("floor", 7)
        state["players"]["p1"]["hand"] = [two, seven]
        restored = SkyscraperGame.deserialize(SkyscraperGame.serialize(state))
        self.assertEqual(restored, state)
        events, error = SkyscraperGame.apply_action(
            restored, "p1", {"type": "build", "cards": [two["id"], seven["id"]]}
        )
        self.assertIsNone(error)
        self.assertEqual(len(restored["players"]["p1"]["floors"]), 1)
        self.assertEqual(state["players"]["p1"]["floors"], [])


if __name__ == "__main__":
    unittest.main()
