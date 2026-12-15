import random
import unittest
from typing import Dict, List, Optional

from game.gamblers_game import (
    BET_VALUE,
    COLORS,
    GamblersGame,
    _end_round,
    market_status,
)


def card(card_id: str, flip: Optional[str] = None, **stickers: int) -> Dict:
    return {"id": card_id, "stickers": dict(stickers), "flip": flip}


TEST_DECK: List[Dict] = [
    card("r1", red=1),
    card("r2", red=2),
    card("r3", red=3),
    card("b1", blue=1),
    card("b2", blue=2),
    card("b3", blue=3),
    card("g1", green=1),
    card("g2", green=2),
    card("y1", yellow=1),
    card("y2", yellow=2),
    card("m1", red=1, blue=1),
    card("f1", yellow=1, flip="yellow"),
]


def big_deck(size: int = 48) -> List[Dict]:
    """Test-only deck with unique ids; the shipped deck lives in the asset file."""
    shapes = [{"red": 1}, {"red": 2}, {"red": 3}, {"blue": 1}, {"blue": 2}, {"blue": 3},
              {"green": 1}, {"green": 2}, {"green": 3}, {"yellow": 1}, {"yellow": 2}, {"yellow": 3},
              {"red": 1, "blue": 1}, {"green": 1, "yellow": 1}, {"blue": 2, "yellow": 1}, {"red": 2, "green": 1}]
    deck = []
    for index in range(size):
        stickers = dict(shapes[index % len(shapes)])
        flip = list(stickers)[0] if index % 7 == 3 else None
        deck.append({"id": "c%02d" % index, "stickers": stickers, "flip": flip})
    return deck


def members(count: int) -> List[Dict]:
    names = ["alice", "bob", "carol", "dave", "erin", "frank"]
    return [{"player_id": names[index], "name": names[index].title(), "seat": index, "is_bot": False} for index in range(count)]


def make_state(count: int = 2, deck: Optional[List[Dict]] = None) -> Dict:
    random.seed(11)
    return GamblersGame.init_game({}, members(count), deck=deck or (TEST_DECK if count <= 4 else big_deck()))


def arrange(state: Dict, bases: Dict[str, Dict], swans: List[Dict], deck: List[Dict], market: Optional[List[Dict]] = None) -> None:
    """Force a known table. The last deck card is drawn next; the last swan flips next."""
    for pid in state["turn_order"]:
        state["players"][pid]["base"] = bases.get(pid)
    state["black_swans"] = list(swans)
    state["deck"] = list(deck)
    state["market"] = list(market or [])
    state["discard"] = []
    state["phase"] = "action"
    state["pending"] = None
    state["current_turn"] = state["turn_order"][0]


def act(state: Dict, player_id: str, action: Dict):
    payload = {"step": state["step"], **action}
    return GamblersGame.apply_action(state, player_id, payload)


def remove_all_needed(state: Dict, player_id: str):
    count = state["pending"]["count"]
    ids = [entry["id"] for entry in state["market"][:count]]
    return act(state, player_id, {"type": "remove", "card_ids": ids})


class SetupTests(unittest.TestCase):
    def test_low_side_for_two_and_three_players(self):
        for count in (2, 3):
            state = make_state(count)
            view = GamblersGame.get_public_view(state, state["turn_order"][0])
            self.assertEqual({color: view["volatility"][color]["value"] for color in COLORS},
                             {"red": 5, "blue": 6, "green": 7, "yellow": 8})
            self.assertEqual(view["pot"], count)
            self.assertEqual(view["black_swan_count"], count)
            for player in view["players"]:
                self.assertEqual(player["bets"], 2)
                self.assertEqual(player["round_bet"], 1)
                self.assertEqual(player["status"], "active")

    def test_high_side_for_four_and_five_players(self):
        for count in (4, 5):
            state = make_state(count, big_deck())
            view = GamblersGame.get_public_view(state, state["turn_order"][0])
            self.assertEqual({color: view["volatility"][color]["value"] for color in COLORS},
                             {"red": 7, "blue": 8, "green": 9, "yellow": 10})
            self.assertEqual(view["pot"], count)
            self.assertEqual(view["black_swan_count"], count)

    def test_rejects_bad_player_counts_and_duplicate_ids(self):
        with self.assertRaises(ValueError):
            GamblersGame.init_game({}, members(1), deck=big_deck())
        with self.assertRaises(ValueError):
            GamblersGame.init_game({}, members(6), deck=big_deck())
        dup = members(2)
        dup[1]["player_id"] = dup[0]["player_id"]
        with self.assertRaises(ValueError):
            GamblersGame.init_game({}, dup, deck=big_deck())
        with self.assertRaises(ValueError):
            GamblersGame.init_game({}, members(2), deck=[card("a", red=1), card("a", blue=1), card("b", green=1), card("c", yellow=1), card("d", red=1), card("e", blue=1)])


class CrashTests(unittest.TestCase):
    def test_single_crash_is_safe_and_two_crashes_are_dangerous(self):
        state = make_state()
        arrange(state, {}, [], [], market=[card("x1", red=5), card("x2", blue=6)])
        status = market_status(state)
        self.assertEqual(status["crashed"], [])
        state["market"].append(card("x3", red=1))
        status = market_status(state)
        self.assertEqual(status["crashed"], ["red"])
        self.assertFalse(status["dangerous"])
        state["market"].append(card("x4", blue=1))
        status = market_status(state)
        self.assertEqual(status["crashed"], ["red", "blue"])
        self.assertTrue(status["dangerous"])

    def test_buy_safe_hands_turn_to_next_player(self):
        state = make_state()
        arrange(state, {"alice": card("base_a", red=1)}, [card("s1", green=1)], [card("top", red=1)])
        events, error = act(state, "alice", {"type": "buy"})
        self.assertIsNone(error)
        self.assertEqual(state["current_turn"], "bob")
        self.assertEqual([entry["id"] for entry in state["market"]], ["top"])
        self.assertEqual(state["players"]["alice"]["status"], "active")
        self.assertEqual(state["players"]["alice"]["bets"], 2)

    def test_buy_danger_without_rescue_fails_and_restores_market(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", green=1)},
                [card("s1", green=1)],
                [card("top", red=1)],
                market=[card("m_red", red=5), card("m_blue", blue=7)])
        events, error = act(state, "alice", {"type": "buy"})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["alice"]["status"], "failed")
        self.assertEqual(state["players"]["alice"]["bets"], 2)
        self.assertIsNone(state["players"]["alice"]["base"])
        self.assertTrue(state["players"]["alice"]["base_used"])
        self.assertEqual([entry["id"] for entry in state["market"]], ["m_red", "m_blue"])
        self.assertEqual(sorted(entry["id"] for entry in state["discard"]), ["base_a", "top"])
        self.assertEqual(state["current_turn"], "bob")
        self.assertEqual(state["pot"], 2)
        self.assertTrue(any(event["type"].endswith(":fail") for event in events))

    def test_buy_danger_rescued_then_swan_keeps_danger_fails(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=2)},
                [card("s1", red=3)],
                [card("top", red=1)],
                market=[card("m_red", red=6), card("m_blue", blue=7)])
        events, error = act(state, "alice", {"type": "buy"})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["alice"]["status"], "failed")
        self.assertEqual([entry["id"] for entry in state["market"]], ["m_red", "m_blue"])
        self.assertEqual(sorted(entry["id"] for entry in state["discard"]), ["base_a", "s1", "top"])
        self.assertEqual(state["last_action"]["crashed_after_swan"], ["red", "blue"])

    def test_buy_danger_rescued_and_safe_swan_retires_with_income(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=2)},
                [card("s1", green=1)],
                [card("top", red=1)],
                market=[card("m_red", red=5), card("m_blue", blue=7)])
        events, error = act(state, "alice", {"type": "buy"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "remove")
        self.assertEqual(state["pending"], {"player_id": "alice", "count": 2})
        result = state["players"]["alice"]["round_result"]
        self.assertEqual(result["outcome"], "retired")
        self.assertEqual(result["market_cards"], 4)
        self.assertEqual(result["remaining"], 2)
        self.assertEqual(result["base_income"], 2)
        self.assertEqual(result["base_bonus"], 0)
        self.assertEqual(result["income"], 2)
        self.assertEqual(state["players"]["alice"]["money"], 2)
        self.assertEqual(state["players"]["alice"]["bets"], 3)
        self.assertEqual(state["pot"], 1)

    def test_base_card_offsets_only_its_own_colours(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1, blue=1)},
                [card("s1", green=1)],
                [card("top", green=1)],
                market=[card("m_red", red=6), card("m_blue", blue=7)])
        status = market_status(state, offset={"red": 1, "blue": 1})
        self.assertEqual(status["crashed"], [])
        self.assertFalse(status["dangerous"])


class SellTests(unittest.TestCase):
    def test_sell_flips_one_swan_and_settles_income(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1)},
                [card("s1", green=1), card("s2", green=1)],
                [],
                market=[card("m1", red=1)])
        events, error = act(state, "alice", {"type": "sell"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "remove")
        result = state["players"]["alice"]["round_result"]
        self.assertEqual(result["base_income"], 1)
        self.assertEqual(result["base_bonus"], 1)
        self.assertEqual(result["multiplier"], 1)
        self.assertEqual(result["income"], 2)
        self.assertEqual(state["players"]["alice"]["money"], 2)
        self.assertEqual(state["players"]["alice"]["bets"], 3)
        self.assertEqual(len(state["market"]), 2)
        self.assertEqual(len(state["black_swans"]), 1)

    def test_last_player_sell_flips_every_remaining_swan(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1), "bob": card("base_b", red=1)},
                [card("s1", green=1), card("s2", green=1), card("s3", green=1)],
                [])
        state["players"]["alice"]["status"] = "failed"
        state["leave_count"] = 1
        state["round_first_out"] = "alice"
        state["current_turn"] = "bob"
        events, error = act(state, "bob", {"type": "sell"})
        self.assertIsNone(error)
        self.assertEqual(len(state["market"]), 3)
        self.assertEqual(state["black_swans"], [])
        self.assertTrue(state["players"]["bob"]["round_result"]["all_swans"])

    def test_sell_into_danger_rescued_by_base_still_retires(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", blue=2)},
                [card("s1", blue=1)],
                [],
                market=[card("m_red", red=6), card("m_blue", blue=6)])
        events, error = act(state, "alice", {"type": "sell"})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["alice"]["round_result"]["outcome"], "retired")
        self.assertTrue(state["players"]["alice"]["base_used"])

    def test_remove_cards_then_next_player_acts(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1)},
                [card("s1", green=1), card("s2", green=1)],
                [],
                market=[card("m1", red=1)])
        act(state, "alice", {"type": "sell"})
        events, error = act(state, "alice", {"type": "remove", "card_ids": ["s2"]})
        self.assertIsNone(error)
        self.assertEqual([entry["id"] for entry in state["market"]], ["m1"])
        self.assertEqual(state["players"]["alice"]["status"], "retired")
        self.assertEqual(state["current_turn"], "bob")
        self.assertEqual(state["phase"], "action")
        self.assertEqual(state["round_first_out"], "alice")

    def test_remove_rejects_wrong_count_or_unknown_cards(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1)},
                [card("s1", green=1), card("s2", green=1)],
                [],
                market=[card("m1", red=1)])
        act(state, "alice", {"type": "sell"})
        _, error = act(state, "alice", {"type": "remove", "card_ids": ["m1", "s2"]})
        self.assertIsNotNone(error)
        _, error = act(state, "alice", {"type": "remove", "card_ids": ["nope"]})
        self.assertIsNotNone(error)
        self.assertEqual(state["phase"], "remove")


class DoubleTests(unittest.TestCase):
    def test_double_requires_someone_to_have_left(self):
        state = make_state()
        arrange(state, {"alice": card("base_a", red=1)}, [card("s1", green=1)], [card("top", red=1)])
        self.assertFalse(GamblersGame.can_double(state, "alice"))
        self.assertNotIn("double", GamblersGame.get_legal_actions(state, "alice"))
        state["leave_count"] = 1
        self.assertTrue(GamblersGame.can_double(state, "alice"))
        self.assertIn("double", GamblersGame.get_legal_actions(state, "alice"))

    def test_double_extra_bet_is_added_to_the_pot_and_forces_buy(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1)},
                [card("s1", green=1), card("s2", green=1)],
                [card("top", red=1)],
                market=[card("m1", red=1)])
        state["leave_count"] = 1
        events, error = act(state, "alice", {"type": "double", "extra": 1})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["alice"]["round_bet"], 2)
        self.assertEqual(state["players"]["alice"]["extra_bet"], 1)
        self.assertEqual(state["players"]["alice"]["bets"], 1)
        self.assertEqual(state["pot"], 3)
        self.assertEqual(state["current_turn"], "bob")
        self.assertTrue(state["players"]["alice"]["doubled"])

    def test_double_multiplier_applies_on_retire(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1)},
                [card("s1", green=1), card("s2", green=1)],
                [],
                market=[card("m1", red=1)])
        state["players"]["alice"]["extra_bet"] = 2
        state["players"]["alice"]["round_bet"] = 3
        state["players"]["alice"]["bets"] = 0
        state["pot"] += 2
        events, error = act(state, "alice", {"type": "sell"})
        self.assertIsNone(error)
        result = state["players"]["alice"]["round_result"]
        self.assertEqual(result["base_income"], 1)
        self.assertEqual(result["base_bonus"], 1)
        self.assertEqual(result["multiplier"], 3)
        self.assertEqual(result["income"], 6)
        self.assertEqual(state["players"]["alice"]["bets"], 3)

    def test_double_needs_a_token_and_cannot_exceed_tokens(self):
        state = make_state()
        arrange(state, {"alice": card("base_a", red=1)}, [card("s1", green=1)], [card("top", red=1)])
        state["leave_count"] = 1
        state["players"]["alice"]["bets"] = 0
        self.assertFalse(GamblersGame.can_double(state, "alice"))
        _, error = act(state, "alice", {"type": "double", "extra": 1})
        self.assertIsNotNone(error)
        state["players"]["alice"]["bets"] = 1
        _, error = act(state, "alice", {"type": "double", "extra": 2})
        self.assertIsNotNone(error)
        self.assertEqual(state["players"]["alice"]["bets"], 1)


class FlipSymbolTests(unittest.TestCase):
    def test_flip_symbol_from_deck_flips_volatility_card(self):
        state = make_state()
        arrange(state, {"alice": card("base_a", red=1)}, [card("s1", green=1)], [card("f1", yellow=1, flip="yellow")])
        act(state, "alice", {"type": "buy"})
        self.assertEqual(state["volatility"]["yellow"], "high")
        self.assertEqual(state["last_action"]["flips"], ["yellow"])

    def test_flip_symbol_on_base_and_swan_is_ignored(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1, flip="red")},
                [card("s1", green=1, flip="green"), card("s2", green=1)],
                [],
                market=[card("m1", red=1)])
        act(state, "alice", {"type": "sell"})
        self.assertEqual(state["volatility"]["green"], "low")
        self.assertEqual(state["volatility"]["red"], "low")

    def test_volatility_side_persists_into_next_round(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1), "bob": card("base_b", red=1)},
                [card("s1", green=1)],
                big_deck(8) + [card("f1", yellow=1, flip="yellow")])
        act(state, "alice", {"type": "buy"})
        state["players"]["alice"]["status"] = "failed"
        state["players"]["bob"]["status"] = "failed"
        state["leave_count"] = 2
        state["round_first_out"] = "bob"
        _end_round(state, [])
        self.assertEqual(state["phase"], "round_end")
        act(state, "alice", {"type": "next_round"})
        act(state, "bob", {"type": "next_round"})
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["volatility"]["yellow"], "high")
        self.assertEqual(state["start_player"], "bob")
        self.assertEqual(state["current_turn"], "bob")


class RoundAndEndTests(unittest.TestCase):
    def _both_fail_table(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", green=1), "bob": card("base_b", green=1)},
                [card("s_bob", red=1), card("s_alice", red=1)],
                [],
                market=[card("m_red", red=6), card("m_blue", blue=7)])
        return state

    def test_last_retirer_takes_the_pot(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", green=1), "bob": card("base_b", red=2)},
                [card("s_bob", green=1), card("s_alice", red=1)],
                [],
                market=[card("m_red", red=6), card("m_blue", blue=7)])
        act(state, "alice", {"type": "sell"})
        self.assertEqual(state["players"]["alice"]["status"], "failed")
        self.assertEqual(state["pot"], 2)
        act(state, "bob", {"type": "sell"})
        self.assertEqual(state["phase"], "remove")
        self.assertEqual(state["players"]["bob"]["round_result"]["income"], 3)
        remove_all_needed(state, "bob")
        self.assertEqual(state["phase"], "round_end")
        summary = state["last_round_summary"]
        self.assertEqual(summary["pot_winner"], "bob")
        self.assertEqual(summary["pot_awarded"], 1)
        self.assertEqual(state["players"]["bob"]["bets"], 4)
        self.assertEqual(state["pot"], 0)

    def test_pot_stays_when_nobody_retires(self):
        state = self._both_fail_table()
        act(state, "alice", {"type": "sell"})
        act(state, "bob", {"type": "sell"})
        self.assertEqual(state["phase"], "round_end")
        self.assertIsNone(state["last_round_summary"]["pot_winner"])
        self.assertEqual(state["pot"], 2)

    def test_next_round_needs_every_player(self):
        state = self._both_fail_table()
        act(state, "alice", {"type": "sell"})
        act(state, "bob", {"type": "sell"})
        act(state, "alice", {"type": "next_round"})
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(GamblersGame.get_legal_actions(state, "alice"), [])
        act(state, "bob", {"type": "next_round"})
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["phase"], "action")
        self.assertEqual(state["pot"], 4)

    def test_losing_last_bet_ends_the_game_with_final_scores(self):
        state = self._both_fail_table()
        state["players"]["alice"]["bets"] = 0
        state["players"]["alice"]["money"] = 9
        act(state, "alice", {"type": "sell"})
        self.assertEqual(state["players"]["alice"]["bets"], 0)
        act(state, "bob", {"type": "sell"})
        self.assertEqual(state["phase"], "final_review")
        final = state["final"]
        self.assertEqual(final["players"]["alice"]["total"], 9)
        self.assertEqual(final["players"]["bob"]["total"], 2 * BET_VALUE)
        self.assertEqual(state["winner"], ["alice"])
        act(state, "alice", {"type": "confirm_end"})
        self.assertFalse(state["game_over"])
        act(state, "bob", {"type": "confirm_end"})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")


class ValidationAndViewTests(unittest.TestCase):
    def test_rejects_stale_step_wrong_player_and_bad_fields(self):
        state = make_state()
        arrange(state, {"alice": card("base_a", red=1)}, [card("s1", green=1)], [card("top", red=1)])
        _, error = GamblersGame.apply_action(state, "alice", {"type": "buy", "step": state["step"] + 1})
        self.assertIsNotNone(error)
        _, error = act(state, "bob", {"type": "buy"})
        self.assertIsNotNone(error)
        _, error = act(state, "alice", {"type": "buy", "extra": 1})
        self.assertIsNotNone(error)
        _, error = act(state, "alice", {"type": "nope"})
        self.assertIsNotNone(error)
        self.assertEqual(state["step"], 0)

    def test_public_view_hides_other_base_cards_and_swans(self):
        state = make_state()
        arrange(state,
                {"alice": card("base_a", red=1), "bob": card("base_b", blue=2)},
                [card("s1", green=1), card("s2", green=2)],
                [card("top", red=1)])
        view = GamblersGame.get_public_view(state, "alice")
        alice = next(player for player in view["players"] if player["player_id"] == "alice")
        bob = next(player for player in view["players"] if player["player_id"] == "bob")
        self.assertEqual(alice["base"]["id"], "base_a")
        self.assertIsNone(bob["base"])
        self.assertTrue(bob["has_base"])
        self.assertEqual(view["black_swan_count"], 2)
        self.assertNotIn("black_swans", view)
        self.assertEqual(view["legal_actions"], ["buy", "sell"])

    def test_serialize_roundtrip(self):
        state = make_state(3)
        restored = GamblersGame.deserialize(GamblersGame.serialize(state))
        self.assertEqual(restored["turn_order"], state["turn_order"])
        self.assertEqual(len(restored["market"]), len(state["market"]))

    def test_deck_reshuffles_discard_when_empty(self):
        state = make_state()
        arrange(state, {"alice": card("base_a", red=1)}, [card("s1", green=1)], [])
        state["discard"] = [card("d1", red=1), card("d2", green=1)]
        events, error = act(state, "alice", {"type": "buy"})
        self.assertIsNone(error)
        self.assertEqual(state["reshuffles"], 1)
        self.assertEqual(len(state["market"]), 1)


class ShippedDeckTests(unittest.TestCase):
    def test_shipped_deck_has_48_unique_cards(self):
        from game.gamblers_game import CATALOG

        cards = CATALOG["cards"]
        self.assertEqual(len(cards), 48)
        self.assertEqual(len({card["id"] for card in cards}), 48)
        self.assertTrue(all(card["stickers"] for card in cards))

    def test_bots_finish_a_game_on_the_shipped_deck(self):
        for count in (2, 5):
            random.seed(21 + count)
            roster = members(count)
            for member in roster:
                member["is_bot"] = True
            state = GamblersGame.init_game({}, roster)
            guard = 0
            while not state["game_over"] and guard < 4000:
                guard += 1
                actor = next(pid for pid in state["turn_order"] if GamblersGame.get_legal_actions(state, pid))
                action = GamblersGame.bot_move(state, actor)
                payload = {key: value for key, value in action.items() if key != "delay_ms"}
                _, error = GamblersGame.apply_action(state, actor, payload)
                self.assertIsNone(error)
            self.assertTrue(state["game_over"])


class BotTests(unittest.TestCase):
    def test_bots_finish_a_full_game_for_every_player_count(self):
        for count in (2, 3, 4, 5):
            random.seed(3 + count)
            roster = members(count)
            for member in roster:
                member["is_bot"] = True
            state = GamblersGame.init_game({}, roster, deck=big_deck())
            guard = 0
            while not state["game_over"] and guard < 4000:
                guard += 1
                actor = None
                for pid in state["turn_order"]:
                    if GamblersGame.get_legal_actions(state, pid):
                        actor = pid
                        break
                self.assertIsNotNone(actor, "no legal action at step %d" % state["step"])
                action = GamblersGame.bot_move(state, actor)
                self.assertIsNotNone(action)
                payload = {key: value for key, value in action.items() if key != "delay_ms"}
                events, error = GamblersGame.apply_action(state, actor, payload)
                self.assertIsNone(error, "bot action %s failed: %s" % (payload, error))
                tokens = sum(player["bets"] for player in state["players"].values()) + state["pot"]
                self.assertEqual(tokens, 3 * count)
            self.assertTrue(state["game_over"], "game did not finish for %d players" % count)
            self.assertTrue(state["winner"])


if __name__ == "__main__":
    unittest.main()
