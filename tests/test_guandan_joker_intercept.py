"""Defend against an opponent's final single or pair using public evidence."""

import copy
import unittest

from game import guandan, guandan_ai
from tests.guandan_history_fixtures import replay_fixture
from tests.test_guandan_history_policy import CountOnlyHand, UnreadableInitialHands
from tests.test_guandan_trick_boundary import make_state, pair, play


class GuandanShortHandInterceptTests(unittest.TestCase):
    def response(self, hands, leader, rank, size=1, level=2):
        state = make_state(hands)
        state.pop("_ai_sampled_world")
        state["level_rank"] = level
        state["current_turn"] = leader
        for team in state["teams"].values():
            team["level"] = level
        guandan._start_round_memory(state)
        if not hands["mate"]:
            state["players"]["mate"].update(finished=True, finish_rank=1)
            state["finish_order"] = ["mate"]
        cards = pair(state, leader, rank)[:size]
        self.assertIsNone(guandan.GuandanGame.apply_action(state, leader, play(cards))[1])
        if leader == "mate":
            self.assertIsNone(guandan.GuandanGame.apply_action(state, "opp2", {"type": "pass"})[1])
        self.assertEqual(state["current_turn"], "bot")
        return state

    def call(self, name, state, *args):
        return guandan_ai.call(guandan, name, state, "bot", *args)

    def test_impossible_pair_finish_does_not_trigger_a_bomb(self):
        state = self.response({
            "bot": [3, 3, 3, 3, 5, 5, 8], "opp": [6, 4], "mate": [6, 7, 12, 3],
            "opp2": [13, 13, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14],
        }, "opp2", 13, 2)
        self.assertEqual(self.call("_next_opponent_closeout_pressure", state), 0.0)
        self.assertEqual(guandan.GuandanGame.bot_move(state, "bot"), {"type": "pass"})

    def test_enemy_big_joker_cannot_feed_a_singleton_and_nn_keeps_legacy_scores(self):
        state = self.response({"bot": [8, 8, 8, 8, 5, 4], "opp": [6], "mate": [7, 9],
                               "opp2": [None, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]}, "opp2", None)
        self.assertEqual(state["current_trick"]["combo"]["rank_value"], 100)
        bomb = [card["id"] for card in state["players"]["bot"]["hand"] if card["rank"] == 8]
        for mode in ("heuristic", "nn", "auto"):
            with self.subTest(mode=mode):
                state["config"]["bot_mode"] = mode
                passed = guandan._bot_score_components(state, "bot", None, depth=2)
                played = guandan._bot_score_components(state, "bot", bomb, depth=2)
                self.assertEqual("pass_next_enemy_closeout" in passed, mode == "nn")
                self.assertEqual("block_next_closeout" in played, mode == "nn")

    def test_wild_bomb_can_buy_a_final_lead_without_an_intercept_bonus(self):
        from tests.test_guandan_hand_routes import GuandanHandRouteTests

        for owner, mode in (("mate", "heuristic"), ("opp2", "heuristic"), ("mate", "nn")):
            with self.subTest(owner=owner, mode=mode):
                mate, enemy = ("♠️K", "♠️9") if owner == "mate" else ("♠️9", "♠️K")
                state = GuandanHandRouteTests().make_state(
                    ["♠️8", "♣️8", "♦️8", "♥️7", "♣️J", "♦️J", "♦️J"],
                    (["♠️5"], [mate, "♠️10"], ["🃏B", enemy, "♣️K", "♦️K", "♥️K"]), level=7,
                )
                state["current_turn"] = "opp2"
                state["config"]["bot_mode"] = mode
                joker = state["players"]["opp2"]["hand"][0]["id"]
                self.assertIsNone(guandan.GuandanGame.apply_action(state, "opp2", play([joker]))[1])
                bomb = [card["id"] for card in state["players"]["bot"]["hand"][:4]]
                state["known_card_owners"] = {card["id"]: owner for card in state["players"][owner]["hand"]}
                score = guandan._bot_score_components(state, "bot", bomb, depth=2)
                safe = owner == "mate" and mode == "heuristic"
                self.assertEqual("special_response_overuse" not in score, safe)
                self.assertLess(score["response_material"], 0)
                self.assertLess(score["wild_penalty"], 0)
                if safe:
                    self.assertGreater(score["bomb_closeout_ev"], 0.0)
                    self.assertNotIn("block_next_closeout", score)
                    action = guandan.GuandanGame.bot_move(state, "bot")
                    self.assertEqual(set(action.get("card_ids", [])), set(bomb))

    def test_block_a_known_pair_over_teammate_without_reading_the_deal(self):
        state = self.response({
            "bot": [14, 14, 5, 5, 8], "opp": [6, 6], "mate": [3, 3, 4, 7, 7, 8, 8],
            "opp2": [9, 11, 11, 12, 13, 8, 7, 6, 5, 4, 4, 3, 3, 3],
        }, "mate", 3, 2)
        state["known_card_owners"] = {str(card["id"]): "opp" for card in state["players"]["opp"]["hand"]}
        public = copy.deepcopy(state)
        for player, data in public["players"].items():
            if player != "bot":
                data["hand"] = CountOnlyHand(len(data["hand"]))
        self.assertGreater(self.call("_next_opponent_closeout_pressure", public), 0.0)
        for mode in ("auto", "heuristic"):
            with self.subTest(mode=mode):
                state["config"]["bot_mode"] = mode
                action = guandan.GuandanGame.bot_move(state, "bot")
                self.assertEqual(set(action.get("card_ids", [])), set(pair(state, "bot", 14)))
                trial = copy.deepcopy(state)
                self.assertIsNone(guandan.GuandanGame.apply_action(trial, "bot", action)[1])
                self.assertFalse(guandan._list_hint_options(trial, "opp"))

    def test_covering_teammate_without_stopping_the_finish_gets_no_credit(self):
        state = self.response({"bot": [5, 4, 8, 8], "opp": [6], "mate": [3, 7, 9], "opp2": [9, 11]},
                              "mate", 3)
        state["known_card_owners"] = {state["players"]["opp"]["hand"][0]["id"]: "opp"}
        passed = guandan._bot_score_components(state, "bot", None, depth=2)
        low = guandan._bot_score_components(state, "bot", pair(state, "bot", 5), depth=2)
        high = guandan._bot_score_components(state, "bot", pair(state, "bot", 8)[:1], depth=2)
        self.assertNotIn("block_next_closeout", low)
        self.assertEqual(low["remaining_closeout_risk"], passed["pass_next_enemy_closeout"])
        self.assertGreater(high["block_next_closeout"], 0.0)
        self.assertNotIn("remaining_closeout_risk", high)
        for mode in ("heuristic", "auto"):
            with self.subTest(mode=mode):
                state["config"]["bot_mode"] = mode
                action = guandan.GuandanGame.bot_move(state, "bot")
                self.assertEqual(len(action.get("card_ids", [])), 1)
                self.assertIn(action["card_ids"][0], pair(state, "bot", 8))

    def test_public_ownership_changes_the_relative_quality_of_two_covers(self):
        state = self.response({"bot": [5, 8, 9], "opp": [6], "mate": [3, 4, 10], "opp2": [7, 9]},
                              "mate", 3)
        low = pair(state, "bot", 5)
        high = pair(state, "bot", 8)
        initial = self.call("_next_opponent_closeout_pressure", state)
        for cards, fraction in ((low, 4 / 5), (high, 2 / 5)):
            score = guandan._bot_score_components(state, "bot", cards, depth=2)
            self.assertAlmostEqual(score["remaining_closeout_risk"], -initial * fraction)
        state["known_card_owners"] = {str(state["players"]["opp"]["hand"][0]["id"]): "opp"}
        self.assertNotIn("remaining_closeout_risk", guandan._bot_score_components(state, "bot", high, depth=2))
        self.assertNotIn("block_next_closeout", guandan._bot_score_components(state, "bot", low, depth=2))

    def test_two_intact_bombs_are_not_split_to_feed_a_singleton(self):
        state = self.response({
            "bot": [10] * 4 + [14] * 4, "opp": [11], "mate": [],
            "opp2": [6, 11, 3, 3, 4, 4, 4, 4, 7, 12, 12, 12, 12, 12, 13, 13, 13],
        }, "opp2", 6, level=14)
        action = guandan.GuandanGame.bot_move(state, "bot")
        self.assertEqual(guandan._action_combo(state, "bot", action)["type"], "bomb")
        remaining = guandan._remove_cards(state["players"]["bot"]["hand"], action["card_ids"])
        self.assertEqual(guandan._evaluate_combo(remaining, 14, state["config"])["type"], "bomb")
        self.assertNotIn("soft_overbomb_prior", state["bot_explain"]["bot"]["chosen"]["components"])


class GuandanJokerInterceptTests(unittest.TestCase):
    @staticmethod
    def call(name, state, *args):
        return guandan_ai.call(guandan, name, state, "bot2", *args)

    def make_state(self, mode="heuristic"):
        # The seat called bot2 by fixtures is displayed as Bot 3 in d00e55.
        # Bot 4 has just finished with 9; calvin passed; z still gets a turn.
        return replay_fixture("d00e55", 93, {"bot_mode": mode})

    def test_saved_position_uses_big_joker_in_heuristic_and_auto(self):
        for mode in ("heuristic", "auto"):
            with self.subTest(mode=mode):
                state = self.make_state(mode)
                self.assertEqual(len(state["players"]["z"]["hand"]), 1)
                self.assertTrue(state["players"]["bot4"]["finished"])
                action = guandan.GuandanGame.bot_move(state, "bot2")
                hand_map = guandan._map_hand_by_id(state["players"]["bot2"]["hand"])
                self.assertEqual(
                    [hand_map[cid].get("joker") for cid in action.get("card_ids", [])],
                    ["big"],
                )
                explanation = state["bot_explain"]["bot2"]
                self.assertGreater(explanation["chosen"]["components"]["block_next_closeout"], 0)
                self.assertIsNone(guandan.GuandanGame.apply_action(state, "bot2", action)[1])
                self.assertEqual(state["current_turn"], "z")
                self.assertEqual(len(state["players"]["bot2"]["hand"]), 4)

    def test_pass_would_allow_a_publicly_possible_queen_to_finish(self):
        state = self.make_state()
        # Swap unseen enemy cards without changing anything visible to Bot 3.
        queen = next(card for card in state["players"]["calvin"]["hand"] if card["rank"] == 12)
        low = state["players"]["z"]["hand"][0]
        state["players"]["calvin"]["hand"].remove(queen)
        state["players"]["calvin"]["hand"].append(low)
        state["players"]["z"]["hand"] = [queen]
        passed = copy.deepcopy(state)
        self.assertIsNone(guandan.GuandanGame.apply_action(passed, "bot2", {"type": "pass"})[1])
        self.assertEqual(passed["current_turn"], "z")
        finish = {"type": "play", "card_ids": [queen["id"]]}
        self.assertIsNone(guandan.GuandanGame.apply_action(passed, "z", finish)[1])
        self.assertEqual(passed["players"]["z"]["finish_rank"], 2)

        action = guandan.GuandanGame.bot_move(state, "bot2")
        self.assertEqual(action["type"], "play")
        self.assertIsNone(guandan.GuandanGame.apply_action(state, "bot2", action)[1])
        self.assertEqual(guandan._list_hint_options(state, "z"), [])

    def test_publicly_known_low_enemy_card_preserves_the_joker(self):
        for mode in ("heuristic", "auto"):
            with self.subTest(mode=mode):
                state = self.make_state(mode)
                low = state["players"]["z"]["hand"][0]
                state["known_card_owners"] = {str(low["id"]): "z"}
                self.assertEqual(self.call("_next_opponent_closeout_pressure", state), 0.0)
                self.assertNotIn("pass_next_enemy_closeout", self.call("_shared_pass_tactical_components", state))
                self.assertEqual(guandan.GuandanGame.bot_move(state, "bot2"), {"type": "pass"})

    def test_closed_response_window_and_unbeatable_single_have_no_threat(self):
        for variant in ("last_responder", "big_joker", "enemy_has_two"):
            state = self.make_state()
            if variant == "last_responder":
                state["pass_count"] = guandan._trick_passes_needed(state) - 1
            elif variant == "big_joker":
                state["current_trick"]["combo"]["rank_value"] = 100
            else:
                state["players"]["z"]["hand"] = CountOnlyHand(2)
            with self.subTest(variant=variant):
                self.assertEqual(self.call("_next_opponent_closeout_pressure", state), 0.0)
                self.assertNotIn("pass_next_enemy_closeout", self.call("_shared_pass_tactical_components", state))

    def test_intercept_does_not_require_the_teammate_to_have_finished(self):
        state = self.make_state()
        state["players"]["bot4"].update(hand=CountOnlyHand(1), finished=False, finish_rank=None)
        state["finish_order"] = []
        self.assertGreater(self.call("_next_opponent_closeout_pressure", state), 0.0)
        self.assertEqual(self.call("_teammate_protect_bonus", state), 0.0)

    def test_pressure_uses_public_information_without_reading_other_hands(self):
        state = self.make_state()
        names = ("_next_opponent_closeout_pressure", "_teammate_protect_bonus",
                 "_shared_pass_tactical_components")
        expected = {name: self.call(name, state) for name in names}
        self.assertEqual(expected["_next_opponent_closeout_pressure"], 16.0)
        state.pop("_ai_eval_cache", None)
        for pid, pdata in state["players"].items():
            if pid != "bot2":
                pdata["hand"] = CountOnlyHand(len(pdata["hand"]))
        for memory in state["round_memories"]:
            memory["initial_hands"] = UnreadableInitialHands()
        for name in names:
            with self.subTest(helper=name):
                self.assertEqual(self.call(name, state), expected[name])


if __name__ == "__main__":
    unittest.main()
