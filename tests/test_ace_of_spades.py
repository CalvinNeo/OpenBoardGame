"""Tests for the Ace of Spades (黑桃大牌客) game module."""

import copy
import unittest

from game import ace_of_spades as aos


def card(suit, rank):
    return aos.make_card(aos.SUITS.index(suit) * 13 + (rank - 2))


JOKER = aos.make_card(aos.JOKER_ID)


def ids(cards):
    return [item["id"] for item in cards]


def solo(config=None, seed="t"):
    return aos.AceOfSpadesGame.init_game(
        config or {"difficulty": "normal", "seed": seed},
        [{"player_id": "p1", "name": "Calvin", "seat": 0}],
    )


def coop(config=None, seed="t"):
    return aos.AceOfSpadesGame.init_game(
        config or {"difficulty": "normal", "seed": seed},
        [
            {"player_id": "p1", "name": "Calvin", "seat": 0},
            {"player_id": "p2", "name": "Zack", "seat": 1},
        ],
    )


def set_hand(state, player_id, cards):
    state["players"][player_id]["hand"] = list(cards)
    if state["mode"] == "coop":
        state["shared"] = []


def plain():
    return aos.build_context([], None, [])


class ConfigTests(unittest.TestCase):
    def test_defaults_and_validation(self):
        self.assertEqual(aos._config(None), {"difficulty": "normal"})
        self.assertEqual(aos._config({"difficulty": "hard"}), {"difficulty": "hard"})
        with self.assertRaises(ValueError):
            aos._config({"difficulty": "impossible"})
        with self.assertRaises(ValueError):
            aos._config({"unknown": 1})

    def test_player_count(self):
        with self.assertRaises(ValueError):
            aos.AceOfSpadesGame.init_game(None, [{"player_id": "a", "name": "A", "seat": 0}] * 3)


class SetupTests(unittest.TestCase):
    def test_enemy_deck_shape(self):
        state = solo()
        deck = state["enemy_deck"]
        self.assertEqual(len(deck), 12)
        self.assertEqual([item["life"] for item in deck], [5, 7, 10, 12, 15, 20, 22, 25, 30, 35, 40, 50])
        self.assertEqual([item["number"] for item in deck[:11]], list(range(0, 11)))
        self.assertTrue(deck[-1]["id"].startswith("lord_overkill"))
        self.assertEqual([item["number"] for item in deck if "penalty" in item], [2, 5, 8])

    def test_solo_start(self):
        state = solo()
        self.assertEqual(state["mode"], "solo")
        self.assertEqual(len(state["players"]["p1"]["hand"]), 8)
        self.assertEqual(len(state["deck"]), 44)
        self.assertEqual((state["hands_left"], state["discards_left"]), (2, 2))
        self.assertEqual(state["scene"], 1)
        self.assertFalse(state["joker_in_play"])

    def test_coop_start(self):
        state = coop()
        self.assertEqual(state["mode"], "coop")
        self.assertEqual(len(state["players"]["p1"]["hand"]), 5)
        self.assertEqual(len(state["players"]["p2"]["hand"]), 5)
        self.assertEqual(len(state["shared"]), 3)

    def test_nightmare_removes_one_discard(self):
        state = solo({"difficulty": "nightmare", "seed": "t"})
        self.assertEqual((state["hands_left"], state["discards_left"]), (2, 1))

    def test_same_seed_is_reproducible(self):
        first, second = solo(seed="abc"), solo(seed="abc")
        self.assertEqual([item["id"] for item in first["enemy_deck"]], [item["id"] for item in second["enemy_deck"]])
        self.assertEqual(ids(first["players"]["p1"]["hand"]), ids(second["players"]["p1"]["hand"]))


class EvaluationTests(unittest.TestCase):
    def evaluate(self, cards, ctx=None):
        return aos.evaluate_hand(cards, ctx or plain())

    def test_base_damage_table(self):
        cases = [
            ([card("S", 5), card("H", 5), card("D", 2), card("C", 9), card("S", 12)], "pair", 1),
            ([card("S", 5), card("H", 5), card("D", 2), card("C", 2), card("S", 12)], "two_pair", 2),
            ([card("S", 5), card("H", 5), card("D", 5), card("C", 2), card("S", 12)], "three_kind", 3),
            ([card("S", 5), card("H", 6), card("D", 7), card("C", 8), card("S", 9)], "straight", 4),
            ([card("S", 5), card("S", 7), card("S", 9), card("S", 3), card("S", 2)], "flush", 5),
            ([card("S", 5), card("H", 5), card("D", 5), card("C", 4), card("S", 4)], "full_house", 6),
            ([card("S", 5), card("H", 5), card("D", 5), card("C", 5), card("S", 2)], "four_kind", 8),
            ([card("S", 5), card("S", 6), card("S", 7), card("S", 8), card("S", 9)], "straight_flush", 10),
            ([card("S", 5), card("H", 5), card("D", 5), card("C", 5), JOKER], "five_kind", 12),
            ([card("S", 2), card("H", 4), card("D", 7), card("C", 9), card("S", 3)], "high_card", 0),
        ]
        for cards, combo, damage in cases:
            with self.subTest(combo=combo):
                result = self.evaluate(cards)
                self.assertEqual(result["combo"], combo)
                self.assertEqual(result["damage"], damage)

    def test_face_and_ace_bonuses_only_inside_the_combination(self):
        result = self.evaluate([card("S", 2), card("H", 2), card("D", 2), card("C", 13), card("S", 13)])
        self.assertEqual((result["combo"], result["damage"]), ("full_house", 8))
        pair_with_face_kicker = self.evaluate([card("S", 4), card("H", 4), card("D", 6), card("C", 12), card("S", 2)])
        self.assertEqual(pair_with_face_kicker["damage"], 1)
        aces = self.evaluate([card("S", 14), card("H", 14), card("D", 3), card("C", 9), card("S", 12)])
        self.assertEqual(aces["damage"], 7)

    def test_straights_with_ace(self):
        self.assertEqual(self.evaluate([card("S", 14), card("H", 2), card("D", 3), card("C", 4), card("S", 5)])["combo"], "straight")
        self.assertEqual(self.evaluate([card("S", 10), card("H", 11), card("D", 12), card("C", 13), card("S", 14)])["combo"], "straight")
        self.assertNotEqual(self.evaluate([card("S", 13), card("H", 14), card("D", 2), card("C", 3), card("S", 4)])["combo"], "straight")

    def test_joker_is_wild(self):
        result = self.evaluate([card("S", 5), JOKER, card("D", 2), card("C", 9), card("S", 12)])
        self.assertEqual(result["combo"], "pair")
        self.assertEqual(result["damage"], 2)
        flush = self.evaluate([card("S", 5), card("S", 7), card("S", 9), card("S", 12), JOKER])
        self.assertEqual(flush["combo"], "flush")

    def test_lower_combination_can_be_declared(self):
        ctx = aos.build_context([aos.ENEMIES["calamity_jane"]], None, [])
        full_house = [card("S", 5), card("H", 5), card("D", 5), card("C", 12), card("S", 12)]
        self.assertEqual(self.evaluate(full_house, ctx)["combo"], "full_house")
        pair_bonus = aos.build_context([], None, [aos.ENEMIES["calamity_jane"]])
        result = self.evaluate([card("S", 5), card("H", 5), card("D", 5), card("C", 12), card("S", 12)], pair_bonus)
        self.assertEqual(result["combo"], "full_house")

    def test_villain_immunity(self):
        ctx = aos.build_context([], aos.ENEMIES["billy_the_kid"]["penalty"], [])
        straight = [card("S", 5), card("H", 6), card("D", 7), card("C", 8), card("S", 9)]
        self.assertEqual(self.evaluate(straight, ctx)["damage"], 0)
        straight_flush = [card("S", 5), card("S", 6), card("S", 7), card("S", 8), card("S", 9)]
        self.assertEqual(self.evaluate(straight_flush, ctx)["combo"], "straight_flush")

    def test_rank_and_suit_restrictions(self):
        sheriff = aos.build_context([], aos.ENEMIES["sheriff"]["penalty"], [])
        self.assertEqual(self.evaluate([card("S", 13), card("H", 13), card("D", 2), card("C", 9), card("S", 5)], sheriff)["damage"], 0)
        spirit = aos.build_context([], aos.ENEMIES["spirit_of_the_game"]["penalty"], [])
        self.assertEqual(self.evaluate([card("D", 5), card("D", 7), card("D", 9), card("D", 12), card("D", 2)], spirit)["damage"], 0)
        bonus = aos.build_context([aos.ENEMIES["sheriff"]], None, [])
        self.assertEqual(self.evaluate([card("S", 13), card("H", 13), card("D", 2), card("C", 9), card("S", 5)], bonus)["damage"], 7)

    def test_one_time_hand_bonuses(self):
        coyote = aos.build_context([], None, [aos.ENEMIES["coyote"]])
        self.assertEqual(self.evaluate([card("S", 5), card("S", 7), card("S", 9), card("S", 12), card("H", 2)], coyote)["combo"], "flush")
        undertaker = aos.build_context([], None, [aos.ENEMIES["undertaker"]])
        self.assertEqual(self.evaluate([card("S", 5), card("H", 3), card("D", 7), card("C", 9), card("S", 12)], undertaker)["combo"], "pair")
        vulture = aos.build_context([], None, [aos.ENEMIES["vulture"]])
        self.assertEqual(self.evaluate([card("S", 5), card("H", 7), card("D", 7), card("C", 9), card("S", 3)], vulture)["combo"], "three_kind")
        warrior = aos.build_context([], None, [aos.ENEMIES["warrior"]])
        self.assertEqual(self.evaluate([card("S", 5), card("S", 7), card("S", 9), card("S", 12), card("C", 2)], warrior)["combo"], "flush")

    def test_permanent_bonuses_stack(self):
        ctx = aos.build_context([aos.ENEMIES["sheriff"], aos.ENEMIES["spirit_of_the_game"]], None, [])
        result = self.evaluate([card("D", 13), card("H", 13), card("D", 2), card("C", 9), card("S", 5)], ctx)
        self.assertEqual(result["damage"], 1 + 3 + 3 + 2)


class DuelTests(unittest.TestCase):
    def test_play_hand_reduces_enemy_and_refills(self):
        state = solo()
        hand = [card("S", 5), card("H", 5), card("D", 2), card("C", 9), card("S", 12), card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        before = len(state["deck"])
        events, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertIsNone(error)
        self.assertEqual(state["enemy"]["life"], 4)
        self.assertEqual(state["hands_left"], 1)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 8)
        self.assertEqual(len(state["deck"]), before - 5)
        self.assertEqual(len(state["discard"]), 5)
        self.assertEqual(state["history"][-1]["combo"], "pair")

    def test_poor_hand_costs_a_hand(self):
        state = solo()
        hand = [card("S", 2), card("H", 4), card("D", 7), card("C", 9), card("S", 12), card("H", 3), card("D", 5), card("C", 6)]
        set_hand(state, "p1", hand)
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertEqual(state["enemy"]["life"], 5)
        self.assertEqual(state["hands_left"], 1)

    def test_hand_must_have_five_cards_on_normal(self):
        state = solo()
        hand = state["players"]["p1"]["hand"]
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:3])})
        self.assertEqual(error, "a hand needs five cards")

    def test_easy_allows_short_hands(self):
        state = solo({"difficulty": "easy", "seed": "t"})
        hand = [card("S", 5), card("H", 5), card("D", 2), card("C", 9), card("S", 12), card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:2])})
        self.assertIsNone(error)
        self.assertEqual(state["enemy"]["life"], 4)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 8)

    def test_running_out_of_hands_loses(self):
        state = solo()
        poor = [
            card("S", 2), card("H", 4), card("D", 7), card("C", 9), card("S", 12),
            card("H", 3), card("D", 5), card("C", 6),
        ]
        for _ in range(2):
            set_hand(state, "p1", poor)
            aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(poor[:5])})
        self.assertTrue(state["game_over"])
        self.assertFalse(state["won"])
        self.assertEqual(state["summary"]["result"], "lost")

    def test_defeat_pauses_for_confirmation(self):
        state = solo()
        state["enemy"]["life"] = 1
        hand = [card("S", 5), card("H", 5), card("D", 2), card("C", 9), card("S", 12), card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertEqual(state["phase"], "summary")
        self.assertEqual(state["defeated"], 1)
        self.assertEqual(state["one_time"], [state["summary"]["defeated"]])
        self.assertIsNone(state["enemy"])
        self.assertEqual(aos.AceOfSpadesGame.get_legal_actions(state, "p1"), ["next_duel"])
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertEqual(error, "action not available")
        events, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "next_duel"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["round_index"], 2)
        self.assertEqual(state["enemy"]["life"], 7)
        self.assertEqual((state["hands_left"], state["discards_left"]), (2, 2))

    def test_villain_starts_a_new_scene_and_reshuffles(self):
        state = solo()
        state["enemy_deck"] = state["enemy_deck"][2:]
        state["defeated"] = 2
        state["enemy"] = None
        state["one_time"] = []
        aos._start_duel(state, new_scene=False)
        self.assertEqual(state["enemy"]["number"], 2)
        state["enemy"]["life"] = 1
        hand = [card("S", 5), card("H", 5), card("D", 2), card("C", 9), card("S", 12), card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertTrue(state["summary"]["new_scene"])
        self.assertEqual(state["permanent"], [state["summary"]["defeated"]])
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "next_duel"})
        self.assertEqual(state["scene"], 2)
        self.assertEqual((state["hands_left"], state["discards_left"]), (3, 2))
        self.assertEqual(len(state["deck"]) + len(state["discard"]) + len(state["players"]["p1"]["hand"]), 52)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 8)

    def test_discard_and_renew(self):
        state = solo()
        hand = state["players"]["p1"]["hand"]
        before = ids(hand)
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "discard_draw", "cards": before[:2]})
        self.assertIsNone(error)
        self.assertEqual(state["discards_left"], 1)
        self.assertEqual(len(state["discard"]), 2)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 8)
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "renew_deck"})
        self.assertIsNone(error)
        self.assertEqual(state["discards_left"], 0)
        self.assertEqual(state["discard"], [])
        self.assertEqual(len(state["deck"]), 44)
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "renew_deck"})
        self.assertEqual(error, "action not available")

    def test_empty_deck_does_not_reshuffle(self):
        state = solo()
        state["deck"] = []
        hand = state["players"]["p1"]["hand"]
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertEqual(len(state["players"]["p1"]["hand"]), 3)
        self.assertEqual(len(state["discard"]), 5)


class BonusTests(unittest.TestCase):
    def test_hand_bonus_is_consumed(self):
        state = solo()
        state["one_time"] = ["coyote"]
        hand = [card("S", 5), card("S", 7), card("S", 9), card("S", 12), card("H", 2), card("D", 3), card("C", 4), card("H", 6)]
        set_hand(state, "p1", hand)
        _, error = aos.AceOfSpadesGame.apply_action(
            state, "p1", {"type": "play_hand", "cards": ids(hand[:5]), "bonuses": ["coyote"]}
        )
        self.assertIsNone(error)
        self.assertEqual(state["history"][-1]["combo"], "flush")
        self.assertEqual(state["phase"], "summary")
        self.assertNotIn("coyote", state["one_time"])

    def test_unknown_bonus_is_rejected(self):
        state = solo()
        hand = state["players"]["p1"]["hand"]
        _, error = aos.AceOfSpadesGame.apply_action(
            state, "p1", {"type": "play_hand", "cards": ids(hand[:5]), "bonuses": ["coyote"]}
        )
        self.assertEqual(error, "bonus not available")

    def test_instant_bonuses(self):
        state = solo()
        state["one_time"] = ["voodoo_baron", "coyote", "undertaker"]
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "use_bonus", "bonus": "voodoo_baron"})
        self.assertIsNone(error)
        self.assertEqual(state["discards_left"], 3)
        state["discard"] = [card("S", 13)]
        _, error = aos.AceOfSpadesGame.apply_action(
            state, "p1", {"type": "use_bonus", "bonus": "coyote", "cards": [card("S", 13)["id"]]}
        )
        self.assertEqual(error, "action not available")
        state["one_time"] = ["outlaw"]
        _, error = aos.AceOfSpadesGame.apply_action(
            state, "p1", {"type": "use_bonus", "bonus": "outlaw", "cards": [card("H", 13)["id"]]}
        )
        self.assertEqual(error, "choose cards from the discard pile")
        _, error = aos.AceOfSpadesGame.apply_action(
            state, "p1", {"type": "use_bonus", "bonus": "outlaw", "cards": [card("S", 13)["id"]]}
        )
        self.assertIsNone(error)
        self.assertIn(card("S", 13)["id"], ids(state["players"]["p1"]["hand"]))
        self.assertEqual(state["discard"], [])

    def test_joker_bonuses(self):
        state = solo()
        state["one_time"] = ["john"]
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "use_bonus", "bonus": "john"})
        self.assertIsNone(error)
        self.assertTrue(state["joker_in_play"])
        self.assertTrue(any(item.get("joker") for item in state["players"]["p1"]["hand"]))
        state["one_time"] = ["sharon", "coyote"]
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "use_bonus", "bonus": "sharon"})
        self.assertEqual(error, "action not available")
        state2 = solo()
        state2["one_time"] = ["sharon", "coyote"]
        _, error = aos.AceOfSpadesGame.apply_action(
            state2, "p1", {"type": "use_bonus", "bonus": "sharon", "discard_bonus": "coyote"}
        )
        self.assertIsNone(error)
        self.assertTrue(state2["joker_in_play"])
        self.assertEqual(state2["one_time"], [])
        self.assertEqual(len(state2["deck"]), 45)

    def test_tailor_grows_the_hand(self):
        state = solo()
        state["one_time"] = ["tailor"]
        hand = [card("S", 11), card("H", 11), card("D", 2), card("C", 9), card("S", 12), card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        aos.AceOfSpadesGame.apply_action(
            state, "p1", {"type": "play_hand", "cards": ids(hand[:5]), "bonuses": ["tailor"]}
        )
        self.assertEqual(len(state["players"]["p1"]["hand"]), 10)


class BossTests(unittest.TestCase):
    def boss_state(self, difficulty):
        state = solo({"difficulty": difficulty, "seed": "b"})
        state["enemy_deck"] = state["enemy_deck"][-1:]
        state["enemy"] = None
        aos._start_duel(state, new_scene=False)
        state["enemy"]["life"] = 1
        return state

    def test_easy_has_no_condition(self):
        state = self.boss_state("easy")
        hand = [card("S", 5), card("H", 5), card("D", 2), card("C", 9), card("S", 12), card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertTrue(state["won"])
        self.assertEqual(state["winner_ids"], ["p1"])

    def test_hard_needs_the_ace_of_spades_in_the_combination(self):
        state = self.boss_state("hard")
        hand = [card("S", 5), card("H", 5), card("D", 2), card("C", 9), card("S", 12), card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertFalse(state["won"])
        self.assertEqual(state["enemy"]["life"], 1)
        self.assertTrue(state["history"][-1]["boss_blocked"])
        ace = [card("S", 14), card("H", 14), card("D", 2), card("C", 9), card("S", 12), card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", ace)
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(ace[:5])})
        self.assertTrue(state["won"])

    def test_hard_accepts_the_joker_as_the_ace(self):
        state = self.boss_state("hard")
        hand = [card("S", 5), card("H", 5), card("D", 5), card("C", 5), JOKER, card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertTrue(state["won"])

    def test_nightmare_rejects_the_joker(self):
        state = self.boss_state("nightmare")
        hand = [card("S", 5), card("H", 5), card("D", 5), card("C", 5), JOKER, card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertFalse(state["won"])
        self.assertEqual(state["enemy"]["life"], 1)

    def test_normal_traps_the_ace_of_spades(self):
        state = self.boss_state("normal")
        ace = card("S", 14)
        hand = [ace, card("H", 14), card("D", 2), card("C", 9), card("S", 12), card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertTrue(state["boss_ace_seen"])
        self.assertEqual([item["id"] for item in state["trapped"]], [ace["id"]])
        self.assertNotIn(ace["id"], ids(state["discard"]))
        self.assertTrue(state["won"])


class CoopTests(unittest.TestCase):
    def test_turns_alternate_and_shared_cards_refill(self):
        state = coop()
        self.assertEqual(state["current_turn"], "p1")
        own = state["players"]["p1"]["hand"]
        shared = state["shared"]
        selection = ids(own[:4] + shared[:1])
        _, error = aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "play_hand", "cards": selection})
        self.assertIsNone(error)
        self.assertEqual(state["current_turn"], "p2")
        self.assertEqual(len(state["players"]["p1"]["hand"]), 5)
        self.assertEqual(len(state["shared"]), 3)

    def test_discard_does_not_end_the_turn(self):
        state = coop()
        hand = state["players"]["p1"]["hand"]
        aos.AceOfSpadesGame.apply_action(state, "p1", {"type": "discard_draw", "cards": ids(hand[:1])})
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(state["discards_left"], 1)

    def test_other_hand_is_hidden(self):
        state = coop()
        view = aos.AceOfSpadesGame.get_public_view(state, "p1")
        other = next(player for player in view["players"] if player["player_id"] == "p2")
        self.assertEqual(other["hand"], [])
        self.assertEqual(other["hand_count"], 5)


class ViewTests(unittest.TestCase):
    def test_discard_visibility_follows_difficulty(self):
        self.assertIsNotNone(aos.AceOfSpadesGame.get_public_view(solo(), "p1")["discard"])
        hard = aos.AceOfSpadesGame.get_public_view(solo({"difficulty": "hard", "seed": "t"}), "p1")
        self.assertIsNone(hard["discard"])
        self.assertFalse(hard["can_view_discard"])

    def test_preview_does_not_mutate(self):
        state = solo()
        hand = state["players"]["p1"]["hand"]
        snapshot = copy.deepcopy(state)
        result = aos.AceOfSpadesGame.preview_action(state, "p1", {"type": "play_hand", "cards": ids(hand[:5])})
        self.assertTrue(result["ok"])
        self.assertEqual(state, snapshot)
        self.assertEqual(aos.AceOfSpadesGame.preview_action(state, "p1", {"type": "play_hand", "cards": [999]})["ok"], False)

    def test_serialize_round_trip(self):
        state = solo()
        restored = aos.AceOfSpadesGame.deserialize(aos.AceOfSpadesGame.serialize(state))
        self.assertEqual(restored, state)

    def test_no_bot(self):
        self.assertIsNone(aos.AceOfSpadesGame.bot_move(solo(), "p1"))


class HintTests(unittest.TestCase):
    def hint(self, state, player="p1"):
        return aos.AceOfSpadesGame.preview_action(state, player, {"type": "hint"})

    def boss_state(self, difficulty):
        state = solo({"difficulty": difficulty, "seed": "b"})
        state["enemy_deck"] = state["enemy_deck"][-1:]
        state["enemy"] = None
        aos._start_duel(state, new_scene=False)
        state["enemy"]["life"] = 1
        return state

    def test_hint_does_not_mutate_and_matches_the_preview(self):
        state = solo()
        snapshot = copy.deepcopy(state)
        hint = self.hint(state)
        self.assertEqual(state, snapshot)
        self.assertEqual(hint["kind"], "hint")
        self.assertEqual(hint["need"], 5)
        best = hint["best"]
        self.assertEqual(len(best["cards"]), 5)
        preview = aos.AceOfSpadesGame.preview_action(
            state, "p1", {"type": "play_hand", "cards": best["cards"], "bonuses": best["bonus_ids"]}
        )
        self.assertEqual(preview["damage"], best["damage"])
        self.assertEqual(preview["combo"], best["combo"])

    def test_hint_finds_the_lethal_hand(self):
        state = solo()
        state["enemy"]["life"] = 1
        hint = self.hint(state)
        self.assertTrue(hint["best"]["lethal"])
        self.assertTrue(hint["best"]["finisher"])
        self.assertFalse(hint["best"]["blocked"])

    def test_hint_uses_a_hand_bonus_when_it_helps(self):
        state = solo()
        state["one_time"] = ["coyote"]
        hand = [card("H", 2), card("H", 4), card("H", 7), card("H", 11), card("D", 5),
                card("C", 9), card("S", 13), card("D", 10)]
        set_hand(state, "p1", hand)
        hint = self.hint(state)
        self.assertEqual(hint["best_plain"]["combo"], "high_card")
        self.assertEqual(hint["best"]["combo"], "flush")
        self.assertEqual(hint["best"]["bonus_ids"], ["coyote"])
        self.assertEqual(len(hint["gains"]), 1)
        self.assertEqual(hint["gains"][0]["id"], "coyote")
        self.assertEqual(hint["gains"][0]["gain"], hint["best"]["damage"] - hint["best_plain"]["damage"])
        self.assertGreater(hint["gains"][0]["gain"], 0)

    def test_hint_respects_the_boss_condition(self):
        state = self.boss_state("normal")
        hand = [card("S", 5), card("H", 5), card("D", 2), card("C", 9), card("S", 12),
                card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", hand)
        hint = self.hint(state)
        self.assertEqual(hint["condition"]["kind"], "ace_of_spades_once")
        self.assertFalse(hint["condition"]["seen"])
        self.assertFalse(hint["condition"]["ace_in_hand"])
        self.assertIsNone(hint["condition"]["best"])
        self.assertTrue(hint["best"]["blocked"])
        self.assertFalse(hint["best"]["finisher"])
        ace = [card("S", 14), card("H", 5), card("D", 2), card("C", 9), card("S", 12),
               card("H", 3), card("D", 4), card("C", 6)]
        set_hand(state, "p1", ace)
        hint = self.hint(state)
        self.assertTrue(hint["condition"]["ace_in_hand"])
        self.assertIsNotNone(hint["condition"]["best"])
        self.assertTrue(hint["condition"]["best"]["ace_scoring"])
        self.assertTrue(hint["best"]["finisher"])

    def test_hint_need_follows_the_difficulty(self):
        self.assertEqual(self.hint(solo({"difficulty": "easy", "seed": "t"}))["need"], 1)
        self.assertEqual(self.hint(solo())["need"], 5)

    def test_hint_keep_and_drop_partition_the_hand(self):
        state = solo()
        hint = self.hint(state)
        hand = ids(state["players"]["p1"]["hand"])
        keep = hint["keep"]
        drop = [entry["id"] for entry in hint["drop"]]
        self.assertEqual(sorted(keep + drop), sorted(hand))
        self.assertFalse(set(keep) & set(drop))
        self.assertTrue(set(hint["best"]["cards"]) <= set(keep))

    def test_hint_hides_the_discard_pile_on_hard(self):
        hard = solo({"difficulty": "hard", "seed": "t"})
        hard["one_time"] = ["outlaw"]
        hard["discard"] = [card("S", 14), card("H", 14)]
        hint = self.hint(hard)
        self.assertFalse(hint["can_view_discard"])
        self.assertNotIn("recover", hint["extras"])
        normal = solo({"difficulty": "normal", "seed": "t"})
        normal["one_time"] = ["outlaw"]
        normal["discard"] = [card("S", 14), card("H", 14)]
        self.assertIn("recover", self.hint(normal)["extras"])

    def test_hint_is_only_for_the_current_player(self):
        state = coop()
        self.assertIsNone(self.hint(state, "p2"))
        self.assertEqual(self.hint(state, "p1")["kind"], "hint")


if __name__ == "__main__":
    unittest.main()
