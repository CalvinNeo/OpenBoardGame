"""Mythical Dice rules, privacy, scoring and bot-play tests."""

import copy
import unittest

from game import mythical_dice as md
from game.mythical_dice import (
    DICE_CATALOG,
    MythicalDiceGame as G,
    build_dice,
    lead_kind,
    legal_die_ids,
    resolve_trick,
    score_round,
    total_rounds_for,
)


def die(die_id):
    return next(entry for entry in build_dice() if entry["id"] == die_id)


def roll(player_id, die_id, face):
    return {"player_id": player_id, "die": die(die_id), "face": face}


def make_state(count=4, variant="standard", seed="test-seed"):
    players = [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index}
               for index in range(count)]
    return G.init_game({"variant": variant, "seed": seed}, players)


def action(state, kind, **fields):
    return {"type": kind, "game_token": state["game_token"],
            "round_number": state["round_number"], "trick_number": state["trick_number"], **fields}


def bid_all(state, value=0):
    for pid in state["turn_order"]:
        if state["players"][pid]["bid"] is not None:
            continue
        events, error = G.apply_action(state, pid, action(state, "bid", bid=value))
        assert error is None, error


def run_to_end(state, limit=6000):
    steps = 0
    while not state["game_over"]:
        steps += 1
        assert steps < limit, "game did not finish"
        pid = next(pid for pid in state["turn_order"] if G.get_legal_actions(state, pid))
        move = G.bot_move(state, pid)
        assert move is not None, f"bot produced no move for {pid} in {state['phase']}"
        move.pop("delay_ms", None)
        _, error = G.apply_action(state, pid, move)
        assert error is None, f"{pid} {move}: {error}"


class DiceSetupTests(unittest.TestCase):
    def test_bag_matches_the_rulebook(self):
        dice = build_dice()
        self.assertEqual(len(dice), 36)
        self.assertEqual(len({entry["id"] for entry in dice}), 36)
        counts = {}
        for entry in dice:
            counts[entry["kind"]] = counts.get(entry["kind"], 0) + 1
        self.assertEqual(counts, {"minotaur": 1, "griffin": 3, "mermaid": 2,
                                  "red": 7, "yellow": 7, "purple": 8, "grey": 8})

    def test_faces_match_the_rulebook(self):
        faces = {spec["kind"]: spec["faces"] for spec in DICE_CATALOG}
        self.assertEqual(faces["red"], [7, 7, 6, 6, 5, 5])
        self.assertEqual(faces["yellow"], [5, 5, 4, 4, 3, 3])
        self.assertEqual(faces["purple"], [3, 3, 2, 2, 1, 1])
        self.assertEqual(faces["grey"], [7, 1, 1, "flag", "flag", "flag"])
        for kind in ("minotaur", "griffin", "mermaid"):
            self.assertEqual(faces[kind].count(kind), 4)
            self.assertEqual(faces[kind].count("flag"), 2)
            self.assertEqual(len(faces[kind]), 6)

    def test_round_count_depends_on_player_count(self):
        self.assertEqual([total_rounds_for(n) for n in (3, 4, 5, 6)], [8, 8, 7, 6])

    def test_round_deals_one_more_die_each_round(self):
        state = make_state(4)
        self.assertEqual(state["total_rounds"], 8)
        for pid in state["turn_order"]:
            self.assertEqual(len(state["players"][pid]["hand"]), 1)
        state["round_number"] = 8
        md._start_round(state)
        drawn = [entry["id"] for pid in state["turn_order"] for entry in state["players"][pid]["hand"]]
        self.assertEqual(len(drawn), 32)
        self.assertEqual(len(set(drawn)), 32)
        self.assertEqual(len(state["bag"]), 4)

    def test_six_players_use_the_whole_bag_in_the_last_round(self):
        state = make_state(6)
        state["round_number"] = 6
        md._start_round(state)
        self.assertEqual(state["bag"], [])
        self.assertEqual(sum(len(state["players"][pid]["hand"]) for pid in state["turn_order"]), 36)

    def test_player_limits_and_config(self):
        with self.assertRaises(ValueError):
            G.init_game({}, [{"player_id": f"p{i}", "seat": i} for i in range(2)])
        with self.assertRaises(ValueError):
            G.init_game({}, [{"player_id": f"p{i}", "seat": i} for i in range(7)])
        with self.assertRaises(ValueError):
            G.init_game({"variant": "wild"}, [{"player_id": f"p{i}", "seat": i} for i in range(3)])
        self.assertEqual(make_state(3)["config"]["variant"], "standard")


class TrickResolutionTests(unittest.TestCase):
    def test_highest_number_wins_regardless_of_colour(self):
        trick = [roll("a", "red_1", 6), roll("b", "red_2", 7), roll("c", "purple_1", 2),
                 roll("d", "grey_1", 7), roll("e", "red_3", 5)]
        result = resolve_trick(trick)
        self.assertEqual(result["winner_id"], "d")
        self.assertEqual(result["reason"], "highest_number")

    def test_tie_goes_to_the_last_roller(self):
        trick = [roll("a", "red_1", 7), roll("b", "yellow_1", 7)]
        self.assertEqual(resolve_trick(trick)["winner_id"], "b")

    def test_white_flag_is_zero_and_all_flags_go_to_the_leader(self):
        trick = [roll("a", "grey_1", "flag"), roll("b", "minotaur_1", "flag"), roll("c", "purple_1", 1)]
        self.assertEqual(resolve_trick(trick)["winner_id"], "c")
        flags = [roll("a", "grey_1", "flag"), roll("b", "griffin_1", "flag"), roll("c", "mermaid_1", "flag")]
        result = resolve_trick(flags)
        self.assertEqual((result["winner_id"], result["reason"]), ("a", "all_flags"))

    def test_symbols_beat_every_number(self):
        trick = [roll("a", "red_1", 7), roll("b", "griffin_1", "griffin")]
        self.assertEqual(resolve_trick(trick)["winner_id"], "b")

    def test_symbol_cycle(self):
        self.assertEqual(resolve_trick([roll("a", "minotaur_1", "minotaur"), roll("b", "griffin_1", "griffin")])["winner_id"], "a")
        self.assertEqual(resolve_trick([roll("a", "griffin_1", "griffin"), roll("b", "mermaid_1", "mermaid")])["winner_id"], "a")
        self.assertEqual(resolve_trick([roll("a", "minotaur_1", "minotaur"), roll("b", "mermaid_1", "mermaid")])["winner_id"], "b")

    def test_all_three_symbols_make_the_mermaid_win(self):
        trick = [roll("a", "minotaur_1", "minotaur"), roll("b", "griffin_1", "griffin"), roll("c", "mermaid_1", "mermaid")]
        result = resolve_trick(trick)
        self.assertEqual(result["winner_id"], "c")
        self.assertEqual(result["reason"], "all_three_symbols")

    def test_identical_symbols_go_to_the_last_roller(self):
        trick = [roll("a", "griffin_1", "griffin"), roll("b", "red_1", 7), roll("c", "griffin_2", "griffin")]
        self.assertEqual(resolve_trick(trick)["winner_id"], "c")

    def test_minotaur_bonus_counts_griffin_faces_only(self):
        trick = [roll("a", "griffin_1", "griffin"), roll("b", "minotaur_1", "minotaur"),
                 roll("c", "red_1", 7), roll("d", "griffin_2", "flag"), roll("e", "griffin_3", "griffin")]
        result = resolve_trick(trick)
        self.assertEqual(result["winner_id"], "b")
        self.assertEqual(result["bonus"], 60)
        self.assertEqual([item["kind"] for item in result["bonuses"]], ["griffin_defeated", "griffin_defeated"])

    def test_mermaid_bonus_only_when_she_defeats_the_minotaur(self):
        win = resolve_trick([roll("a", "minotaur_1", "minotaur"), roll("b", "mermaid_1", "mermaid")])
        self.assertEqual((win["winner_id"], win["bonus"]), ("b", 50))
        no_bonus = resolve_trick([roll("a", "minotaur_1", "flag"), roll("b", "mermaid_1", "mermaid")])
        self.assertEqual((no_bonus["winner_id"], no_bonus["bonus"]), ("b", 0))
        lost = resolve_trick([roll("a", "mermaid_1", "mermaid"), roll("b", "griffin_1", "griffin")])
        self.assertEqual((lost["winner_id"], lost["bonus"]), ("b", 0))


class ScoringTests(unittest.TestCase):
    def test_positive_bid(self):
        self.assertEqual(score_round(3, 3, 5, 0)["round_score"], 60)
        row = score_round(5, 1, 5, 0)
        self.assertEqual((row["exact"], row["base"]), (False, -40))
        self.assertEqual(score_round(1, 3, 5, 0)["round_score"], -20)

    def test_zero_bid_uses_the_round_number(self):
        self.assertEqual(score_round(0, 0, 4, 0)["round_score"], 40)
        self.assertEqual(score_round(0, 2, 6, 0)["round_score"], -60)

    def test_bonus_requires_an_exact_bid(self):
        exact = score_round(1, 1, 3, 50)
        self.assertEqual((exact["bonus"], exact["round_score"]), (50, 70))
        missed = score_round(2, 1, 3, 50)
        self.assertEqual((missed["bonus_available"], missed["bonus"], missed["round_score"]), (50, 0, -10))

    def test_simplified_variant_never_loses_points_and_pays_no_bonus(self):
        self.assertEqual(score_round(2, 0, 5, 30, "simple")["round_score"], 0)
        self.assertEqual(score_round(0, 3, 5, 0, "simple")["round_score"], 0)
        self.assertEqual(score_round(2, 2, 5, 30, "simple")["round_score"], 40)
        self.assertEqual(score_round(0, 0, 5, 30, "simple")["round_score"], 50)


class TurnOrderTests(unittest.TestCase):
    def setUp(self):
        self.state = make_state(4)
        self.hands = {pid: [entry["id"] for entry in self.state["players"][pid]["hand"]] for pid in self.state["turn_order"]}

    def test_bids_are_secret_until_everyone_locks(self):
        G.apply_action(self.state, "p0", action(self.state, "bid", bid=1))
        view = G.get_public_view(self.state, "p1")
        rows = {row["player_id"]: row for row in view["players"]}
        self.assertEqual((rows["p0"]["bid"], rows["p0"]["bid_locked"]), (None, True))
        self.assertEqual(view["phase"], "bidding")
        bid_all(self.state, 0)
        rows = {row["player_id"]: row for row in G.get_public_view(self.state, "p1")["players"]}
        self.assertEqual(rows["p0"]["bid"], 1)
        self.assertEqual(self.state["phase"], "playing")

    def test_bid_must_be_within_the_dice_drawn(self):
        _, error = G.apply_action(self.state, "p0", action(self.state, "bid", bid=2))
        self.assertIsNotNone(error)
        self.assertEqual(G.get_public_view(self.state, "p0")["players"][0]["bid"], None)

    def test_leader_may_roll_any_die(self):
        self.state["players"]["p0"]["hand"] = [die("red_1"), die("griffin_1"), die("purple_1")]
        self.state["round_start"] = "p0"
        bid_all(self.state, 0)
        self.assertEqual(self.state["current_turn"], "p0")
        self.assertEqual(sorted(legal_die_ids(self.state, "p0")), ["griffin_1", "purple_1", "red_1"])

    def test_number_dice_must_follow_the_led_colour_but_specials_are_free(self):
        self.state["players"]["p0"]["hand"] = [die("red_1"), die("red_2"), die("griffin_1"), die("purple_1")]
        bid_all(self.state, 0)
        self.state["round_start"] = "p1"
        md._begin_trick(self.state, "p1")
        self.state["trick"].append(roll("p1", "red_3", 6))
        self.state["current_turn"] = "p0"
        legal = legal_die_ids(self.state, "p0")
        self.assertEqual(sorted(legal), ["griffin_1", "red_1", "red_2"])
        _, error = G.apply_action(self.state, "p0", action(self.state, "roll", die_id="purple_1"))
        self.assertIsNotNone(error)
        _, error = G.apply_action(self.state, "p0", action(self.state, "roll", die_id="red_1"))
        self.assertIsNone(error)
        self.assertEqual(lead_kind(self.state["trick"]), "red")

    def test_any_die_is_legal_without_the_led_colour(self):
        self.state["players"]["p0"]["hand"] = [die("purple_1"), die("yellow_1")]
        bid_all(self.state, 0)
        md._begin_trick(self.state, "p1")
        self.state["trick"].append(roll("p1", "red_3", 6))
        self.state["current_turn"] = "p0"
        self.assertEqual(sorted(legal_die_ids(self.state, "p0")), ["purple_1", "yellow_1"])

    def test_special_lead_sets_no_colour_until_a_number_die_is_rolled(self):
        self.state["players"]["p0"]["hand"] = [die("purple_1"), die("yellow_1")]
        bid_all(self.state, 0)
        md._begin_trick(self.state, "p1")
        self.state["trick"].append(roll("p1", "griffin_1", "griffin"))
        self.state["current_turn"] = "p0"
        self.assertIsNone(lead_kind(self.state["trick"]))
        self.assertEqual(len(legal_die_ids(self.state, "p0")), 2)
        G.apply_action(self.state, "p0", action(self.state, "roll", die_id="purple_1"))
        self.assertEqual(lead_kind(self.state["trick"]), "purple")

    def test_stale_context_and_unknown_actions_are_rejected(self):
        bid_all(self.state, 0)
        stale = action(self.state, "roll", die_id="red_1")
        stale["round_number"] = 99
        _, error = G.apply_action(self.state, self.state["round_start"], stale)
        self.assertIsNotNone(error)
        _, error = G.apply_action(self.state, self.state["round_start"],
                                  action(self.state, "next_round"))
        self.assertIsNotNone(error)

    def test_trick_winner_leads_the_next_trick_and_round(self):
        state = make_state(3)
        bid_all(state, 1)
        for _ in range(state["dice_per_player"]):
            while state["phase"] == "playing":
                pid = state["current_turn"]
                move = G.bot_move(state, pid)
                move.pop("delay_ms", None)
                _, error = G.apply_action(state, pid, move)
                self.assertIsNone(error)
            winner = state["trick_result"]["winner_id"]
            if state["phase"] == "trick_review":
                for pid in state["turn_order"]:
                    G.apply_action(state, pid, action(state, "next_trick"))
                self.assertEqual(state["current_turn"], winner)
        self.assertEqual(state["phase"], "round_review")
        self.assertEqual(state["last_trick_winner"], winner)
        for pid in state["turn_order"]:
            G.apply_action(state, pid, action(state, "next_round"))
        self.assertEqual(state["round_number"], 2)
        self.assertEqual(state["round_start"], winner)


class PrivacyAndSerializationTests(unittest.TestCase):
    def test_view_hides_other_hands_and_the_bag(self):
        state = make_state(4)
        view = G.get_public_view(state, "p0")
        self.assertEqual(len(view["hand"]), 1)
        self.assertEqual(view["hand"][0]["id"], state["players"]["p0"]["hand"][0]["id"])
        self.assertNotIn("bag", view)
        for row in view["players"]:
            self.assertNotIn("hand", row)
        self.assertEqual(sum(view["bag_counts"].values()), 32)

    def test_spectator_sees_no_hand(self):
        state = make_state(4)
        self.assertEqual(G.get_public_view(state, "visitor")["hand"], [])

    def test_roundtrip_preserves_the_view(self):
        state = make_state(4)
        bid_all(state, 0)
        restored = G.deserialize(G.serialize(state))
        self.assertEqual(G.get_public_view(restored, "p0"), G.get_public_view(state, "p0"))

    def test_bonus_is_paid_only_with_an_exact_bid(self):
        state = make_state(3)
        bid_all(state, 0)
        state["players"]["p0"]["won"] = 1
        state["players"]["p0"]["bonus"] = 50
        md._finish_round(state)
        rows = {row["player_id"]: row for row in state["round_summary"]["players"]}
        self.assertEqual((rows["p0"]["bonus"], rows["p0"]["round_score"]), (0, -10))


class FullGameTests(unittest.TestCase):
    def test_bots_finish_a_game_at_every_player_count(self):
        for count in (3, 4, 5, 6):
            with self.subTest(players=count):
                state = make_state(count)
                run_to_end(state)
                self.assertEqual(len(state["score_history"]), total_rounds_for(count))
                self.assertEqual(state["phase"], "game_over")
                totals = {pid: state["players"][pid]["total_score"] for pid in state["turn_order"]}
                high = max(totals.values())
                self.assertEqual(state["winner_ids"], [pid for pid in state["turn_order"] if totals[pid] == high])
                for round_row in state["score_history"]:
                    self.assertEqual(sum(row["won"] for row in round_row["players"]), round_row["dice_per_player"])

    def test_total_is_the_sum_of_round_scores(self):
        state = make_state(4)
        run_to_end(state)
        for pid in state["turn_order"]:
            rows = [row for entry in state["score_history"] for row in entry["players"] if row["player_id"] == pid]
            self.assertEqual(state["players"][pid]["total_score"], sum(row["round_score"] for row in rows))


if __name__ == "__main__":
    unittest.main()
