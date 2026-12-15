"""Rules tests for HEAT: Pedal to the Metal (base game, single race)."""
import copy
import json
import random
import unittest
from collections import Counter

from game.heat import HeatGame, TRACKS


def players(count):
    return [{"player_id": f"p{index}", "name": f"Driver {index}", "seat": index} for index in range(count)]


class CardFactory:
    def __init__(self):
        self.next_id = 1000

    def make(self, kind, value=None):
        self.next_id += 1
        return {"id": self.next_id, "kind": kind, "value": value}


CARDS = CardFactory()


def basic(value):
    return CARDS.make("basic", value)


def upgrade(value):
    return CARDS.make("upgrade", value)


def stress():
    return CARDS.make("stress")


def heat():
    return CARDS.make("heat")


def heat_total(player):
    """Engine Heat plus every Heat card in the deck, hand and discard pile."""
    cards = player["deck"] + player["hand"] + player["discard"]
    return player["engine"] + sum(1 for card in cards if card["kind"] == "heat")


def new_game(count=2, track="usa", seed=5, laps=None):
    config = {"track": track, "seed": seed}
    if laps is not None:
        config["laps"] = laps
    return HeatGame.init_game(config, players(count))


def act(state, player_id, action):
    return HeatGame.apply_action(state, player_id, {**action, "step": state["step"]})


def plan(state, player_id, gear, cards):
    return act(state, player_id, {"type": "plan", "gear": gear, "cards": [card["id"] for card in cards]})


def quiet(state, player_id, space=13, to_go=120):
    """Park a car on a straight with nothing to decide so it never interrupts a test."""
    player = state["players"][player_id]
    player.update(space=space, spot=0, to_go=to_go, gear=1, engine=0)
    player["hand"] = [basic(1) for _ in range(7)]
    player["deck"] = [basic(1) for _ in range(5)]
    player["discard"] = []
    return player


def prepare(state, player_id, **fields):
    player = state["players"][player_id]
    player.update(fields)
    player["discard"] = []
    return player


class HeatRulesTests(unittest.TestCase):
    def finish_pending(self, state):
        """Skip remaining effects and keep hands before replenishing."""
        while state["phase"] in ("react", "slipstream", "discard"):
            action = {"type": state["phase"]}
            if state["phase"] == "slipstream":
                action["slipstream"] = False
            elif state["phase"] == "discard":
                action["cards"] = []
            events, error = act(state, state["pending"], action)
            self.assertIsNone(error)

    def finish_driver(self, state, player_id):
        while state["pending"] == player_id:
            action = {"type": state["phase"]}
            if state["phase"] == "discard":
                action["cards"] = []
            elif state["phase"] == "slipstream":
                action["slipstream"] = False
            self.assertIsNone(act(state, player_id, action)[1])

    def test_track_data_matches_the_printed_boards(self):
        summary = {
            key: (track["space_count"], track["laps"], track["corners"], track["heat"], track["stress"])
            for key, track in TRACKS.items()
        }
        self.assertEqual(summary, {
            "usa": (69, 2, [[11, 7], [32, 3], [48, 3], [56, 2]], 6, 3),
            "france": (60, 2, [[11, 5], [19, 2], [26, 4], [38, 3], [46, 4]], 6, 3),
            "great_britain": (63, 2, [[14, 10], [29, 6], [36, 5], [42, 4], [47, 3]], 6, 3),
            "italy": (54, 3, [[9, 5], [18, 2], [25, 3]], 6, 3),
        })
        for track in TRACKS.values():
            self.assertEqual(len(track["raceline"]), track["space_count"])
            self.assertEqual(len(track["grid"]), 6)
            self.assertEqual(len(track["lines"]), track["space_count"])

    def test_setup_deals_the_starting_deck_and_grid(self):
        state = new_game(6)
        self.assertEqual((state["phase"], state["round"], state["step"]), ("plan", 1, 0))
        self.assertEqual(state["stress_reserve"], 37 - 18)
        for player in state["players"].values():
            deck = player["deck"] + player["hand"]
            self.assertEqual(Counter(card["kind"] for card in deck),
                             {"basic": 12, "upgrade": 2, "stress": 3, "heat": 1})
            self.assertEqual(sorted(card["value"] for card in deck if card["kind"] == "basic"),
                             [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4])
            self.assertEqual(sorted(card["value"] for card in deck if card["kind"] == "upgrade"), [0, 5])
            self.assertEqual((len(player["hand"]), player["engine"], player["gear"]), (7, 6, 1))
        grid = [(state["players"][pid]["space"], state["players"][pid]["spot"]) for pid in state["order"]]
        self.assertEqual(grid, [(68, 0), (68, 1), (67, 0), (67, 1), (66, 0), (66, 1)])
        self.assertEqual([state["players"][pid]["to_go"] for pid in state["order"]],
                         [139, 139, 140, 140, 141, 141])

    def test_config_validation(self):
        with self.assertRaises(ValueError):
            HeatGame.init_game({"track": "nope"}, players(2))
        with self.assertRaises(ValueError):
            HeatGame.init_game({"laps": 0}, players(2))
        with self.assertRaises(ValueError):
            HeatGame.init_game({}, players(7))
        with self.assertRaises(ValueError):
            HeatGame.init_game({}, [{"player_id": "a", "name": "A", "seat": 0},
                                    {"player_id": "a", "name": "B", "seat": 1}])
        self.assertEqual(new_game(2, track="italy")["track"]["laps"], 3)
        self.assertEqual(new_game(2, laps=3)["track"]["laps"], 3)

    def test_shift_costs_heat_only_for_two_gears(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=6)
        player["hand"] = [basic(1), basic(1), basic(1), basic(2)]
        self.assertIsNone(plan(state, "p0", 3, player["hand"][:3])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertEqual((state["phase"], state["pending"]), ("react", "p0"))
        self.assertEqual(state["turn"]["shift_heat"], 1)
        self.assertEqual((player["engine"], player["gear"]), (5, 3))

    def test_shift_limits(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=6)
        player["hand"] = [basic(1) for _ in range(4)]
        self.assertEqual(plan(state, "p0", 4, player["hand"])[1], "You can shift at most two gears")
        player["engine"] = 0
        self.assertEqual(plan(state, "p0", 3, player["hand"][:3])[1], "Shifting two gears costs 1 Heat")
        player["gear"] = 2
        self.assertIsNone(plan(state, "p0", 1, player["hand"][:1])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.finish_pending(state)
        entry = state["round_entries"][0]
        self.assertEqual((entry["player_id"], entry["shift_heat"], entry["gear_from"], entry["gear"]),
                         ("p0", 0, 2, 1))
        self.assertEqual(player["engine"], 0)

    def test_plan_validation(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=6)
        hand = [basic(2), basic(3), stress(), heat(), upgrade(5)]
        player["hand"] = hand
        self.assertEqual(plan(state, "p0", 1, hand[:2])[1], "Play exactly 1 playable cards")
        self.assertEqual(plan(state, "p0", 1, [hand[3]])[1], "Play exactly 1 playable cards")
        self.assertEqual(plan(state, "p0", 1, [hand[0], hand[0]])[1], "Choose cards from your hand")
        self.assertEqual(plan(state, "p0", 1, [basic(9)])[1], "Choose cards from your hand")
        self.assertIsNone(plan(state, "p0", 1, [hand[2]])[1])
        self.assertEqual(player["plan"], {"gear": 1, "cards": [hand[2]["id"]]})
        self.assertEqual(HeatGame.get_legal_actions(state, "p0"), [])
        self.assertEqual(HeatGame.get_legal_actions(state, "nobody"), [])

    def test_cluttered_hand_does_not_move(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=2, engine=6)
        hand = [basic(2), heat(), heat(), heat(), heat(), heat(), heat()]
        played = [hand[0]["id"], hand[1]["id"]]
        player["hand"] = hand
        player["deck"] = [basic(4), basic(1)]
        self.assertEqual(plan(state, "p0", 2, [hand[0]])[1], "A cluttered hand must play every playable card")
        self.assertIsNone(plan(state, "p0", 2, hand[:2])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.finish_pending(state)
        self.assertEqual(state["phase"], "round_over")
        entry = state["round_entries"][0]
        self.assertTrue(entry["cluttered"])
        self.assertEqual((entry["moved"], entry["gear"], entry["speed"]), (0, 1, 0))
        self.assertEqual((player["space"], player["gear"], player["to_go"]), (13, 1, 80))
        self.assertEqual([card["id"] for card in player["discard"]], played)
        self.assertEqual(len(player["hand"]), 7)

    def test_stress_flips_until_a_basic_card(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=0)
        hand = [stress(), basic(1)]
        player["hand"] = hand
        player["deck"] = [basic(3), heat(), stress()]
        self.assertIsNone(plan(state, "p0", 1, [hand[0]])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.finish_pending(state)
        self.assertEqual(state["phase"], "round_over")
        entry = state["round_entries"][0]
        self.assertEqual(entry["speed"], 3)
        self.assertEqual([card["kind"] for card in entry["flips"]], ["stress", "heat"])
        self.assertEqual([card["value"] for card in entry["cards"]], [None, 3])
        self.assertEqual(player["space"], 16)
        self.assertEqual(player["stats"]["stress_flips"], 1)

    def test_corner_heat_payment(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=55, spot=0, to_go=83, gear=1, engine=6)
        hand = [basic(4)] + [basic(1) for _ in range(6)]
        player["hand"] = hand
        self.assertIsNone(plan(state, "p0", 1, [hand[0]])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertEqual(state["phase"], "react")
        self.finish_pending(state)
        entry = state["round_entries"][0]
        self.assertEqual(entry["corners"], [{"limit": 2, "excess": 2, "paid": 2, "spin": False}])
        self.assertEqual((player["engine"], player["space"], player["to_go"]), (4, 59, 79))

    def test_spin_out(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=55, spot=0, to_go=83, gear=1, engine=1)
        hand = [basic(4)] + [basic(1) for _ in range(6)]
        player["hand"] = hand
        self.assertIsNone(plan(state, "p0", 1, [hand[0]])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.finish_pending(state)
        entry = state["round_entries"][0]
        self.assertTrue(entry["spin_out"])
        self.assertEqual(entry["corners"], [{"limit": 2, "excess": 2, "paid": 1, "spin": True}])
        self.assertEqual((entry["spin_back"], entry["stress_gained"]), (3, 1))
        self.assertEqual((player["engine"], player["space"], player["to_go"], player["gear"]), (0, 56, 82, 1))
        self.assertEqual(sum(1 for card in player["hand"] if card["kind"] == "stress"), 1)
        self.assertEqual(player["stats"]["spinouts"], 1)

    def test_spin_out_stress_depends_on_gear(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=50, spot=0, to_go=88, gear=3, engine=0)
        hand = [basic(4), basic(4), basic(4)] + [basic(1) for _ in range(4)]
        player["hand"] = hand
        self.assertIsNone(plan(state, "p0", 3, hand[:3])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.finish_pending(state)
        self.assertEqual(state["phase"], "round_over")
        entry = state["round_entries"][0]
        self.assertEqual((entry["stress_gained"], entry["gear"]), (2, 1))
        self.assertEqual((player["space"], player["to_go"]), (56, 82))
        self.assertEqual(sum(1 for card in player["hand"] if card["kind"] == "stress"), 2)

    def test_boost_and_cooldown(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=2)
        hand = [basic(2), heat()]
        player["hand"] = hand
        player["deck"] = [basic(4), heat()]
        self.assertIsNone(plan(state, "p0", 1, [hand[0]])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertEqual((state["phase"], state["pending"]), ("react", "p0"))
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "cooldown", "cooldown": 1})[1])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "boost"})[1])
        self.finish_pending(state)
        entry = state["round_entries"][0]
        self.assertEqual(entry["cooldown"], 1)
        self.assertEqual(entry["boost"], {"value": 4, "heat": 1})
        self.assertEqual(entry["speed"], 6)
        self.assertEqual((player["engine"], player["space"]), (2, 19))

    def test_cooldown_limit_by_gear(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=3, engine=1)
        hand = [basic(1), basic(1), basic(1), heat()]
        player["hand"] = hand
        self.assertIsNone(plan(state, "p0", 3, hand[:3])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertEqual((state["phase"], state["pending"]), ("react", "p0"))
        self.assertEqual(act(state, "p0", {"type": "react", "effect": "cooldown", "cooldown": 1})[1],
                         "You cannot cool down that much Heat")
        self.assertIsNone(act(state, "p0", {"type": "react"})[1])
        self.finish_pending(state)
        self.assertEqual(state["phase"], "round_over")

    def test_adrenaline_goes_to_the_last_car(self):
        state = new_game()
        quiet(state, "p1", to_go=120)
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=0)
        player["hand"] = [basic(1) for _ in range(7)]
        self.assertIsNone(plan(state, "p0", 1, player["hand"][:1])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.finish_driver(state, "p0")
        self.assertEqual((state["phase"], state["pending"]), ("react", "p1"))
        self.assertTrue(state["turn"]["adrenaline_available"])
        self.assertFalse(state["round_entries"][0]["adrenaline_available"])
        self.assertIsNone(act(state, "p1", {"type": "react", "effect": "adrenaline_move"})[1])
        self.finish_pending(state)
        entry = state["round_entries"][1]
        self.assertTrue(entry["adrenaline_move"])
        self.assertEqual((entry["speed"], state["players"]["p1"]["space"]), (2, 15))

    def test_adrenaline_goes_to_the_last_two_cars_with_five(self):
        state = new_game(5)
        for index in range(5):
            quiet(state, f"p{index}", space=13 + index, to_go=80 + index * 10)
        for index in range(5):
            self.assertIsNone(plan(state, f"p{index}", 1, state["players"][f"p{index}"]["hand"][:1])[1])
        while state["phase"] in ("react", "slipstream", "discard"):
            player_id = state["pending"]
            if state["phase"] == "slipstream":
                act(state, player_id, {"type": "slipstream", "slipstream": False})
            elif state["phase"] == "discard":
                act(state, player_id, {"type": "discard", "cards": []})
            elif state["turn"]["adrenaline_available"] and not state["turn"]["adrenaline_move"]:
                act(state, player_id, {"type": "react", "effect": "adrenaline_move"})
            else:
                act(state, player_id, {"type": "react"})
        flags = {entry["player_id"]: entry["adrenaline_available"] for entry in state["round_entries"]}
        self.assertEqual(flags, {"p0": False, "p1": False, "p2": False, "p3": True, "p4": True})

    def test_slipstream(self):
        state = new_game(3)
        quiet(state, "p1", space=16, to_go=100)
        quiet(state, "p2", space=40, to_go=120)
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=0)
        hand = [basic(2)] + [basic(1) for _ in range(6)]
        player["hand"] = hand
        for pid in ("p0", "p1", "p2"):
            self.assertIsNone(plan(state, pid, 1, state["players"][pid]["hand"][:1])[1])
        self.assertEqual((state["phase"], state["pending"]), ("slipstream", "p0"))
        events, error = act(state, "p0", {"type": "slipstream", "slipstream": True})
        self.assertIsNone(error)
        self.finish_pending(state)
        entry = state["round_entries"][0]
        self.assertTrue(entry["slipstream"])
        self.assertEqual((entry["speed"], player["space"]), (2, 17))
        self.finish_pending(state)
        self.assertEqual(state["phase"], "round_over")

    def test_slipstream_is_offered_after_a_boost_opens_it(self):
        state = new_game()
        quiet(state, "p1", space=16, to_go=100)
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=1)
        hand = [basic(1)] + [basic(1) for _ in range(6)]
        player["hand"] = hand
        player["deck"] = [basic(1)]
        self.assertIsNone(plan(state, "p0", 1, hand[:1])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertEqual(state["phase"], "react")
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "boost"})[1])
        self.assertEqual((state["phase"], state["pending"]), ("slipstream", "p0"))
        self.assertIsNone(act(state, "p0", {"type": "slipstream", "slipstream": True})[1])
        self.finish_pending(state)
        entry = state["round_entries"][0]
        self.assertTrue(entry["slipstream"])
        self.assertEqual(player["space"], 17)

    def test_slipstream_never_crosses_the_finish_line(self):
        state = new_game()
        quiet(state, "p1", space=0, to_go=120)
        player = prepare(state, "p0", space=67, spot=0, to_go=2, gear=1, engine=0)
        hand = [basic(1)] + [basic(1) for _ in range(6)]
        player["hand"] = hand
        self.assertIsNone(plan(state, "p0", 1, hand[:1])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.finish_pending(state)
        self.assertEqual(state["phase"], "round_over")
        entry = state["round_entries"][0]
        self.assertFalse(entry["slipstream"])
        self.assertFalse(player["finished"])
        self.assertEqual((player["space"], player["to_go"]), (68, 1))

    def test_blocking_falls_back_behind_the_cars(self):
        state = new_game(3)
        quiet(state, "p1", space=15, to_go=100)
        quiet(state, "p2", space=15, to_go=110)
        state["players"]["p2"]["spot"] = 1
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=0)
        hand = [basic(2)] + [basic(1) for _ in range(6)]
        player["hand"] = hand
        for pid in ("p0", "p1", "p2"):
            self.assertIsNone(plan(state, pid, 1, state["players"][pid]["hand"][:1])[1])
        self.assertEqual((player["space"], player["to_go"]), (14, 79))
        self.finish_pending(state)

    def test_discard_rules(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=0)
        hand = [basic(2), basic(3), stress(), heat(), upgrade(5), basic(1), basic(4)]
        player["hand"] = list(hand)
        player["deck"] = [basic(1), basic(2)]
        discarded_id = hand[4]["id"]
        self.assertIsNotNone(act(state, "p0", {"type": "discard", "cards": [discarded_id]})[1])
        self.assertIsNone(plan(state, "p0", 1, hand[:1])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertIsNone(act(state, "p0", {"type": "react"})[1])
        self.assertEqual((state["phase"], state["pending"]), ("discard", "p0"))
        self.assertEqual(len(player["hand"]), 6)
        self.assertEqual(len(player["deck"]), 2)
        self.assertEqual(act(state, "p0", {"type": "discard", "cards": [hand[2]["id"]]})[1],
                         "You cannot discard those cards")
        self.assertEqual(act(state, "p0", {"type": "discard", "cards": [hand[3]["id"]]})[1],
                         "You cannot discard those cards")
        self.assertIsNone(act(state, "p0", {"type": "discard", "cards": [discarded_id]})[1])
        self.assertEqual(len(player["hand"]), 7)
        self.assertEqual([card["id"] for card in player["discard"]], [discarded_id, hand[0]["id"]])
        before = copy.deepcopy(state)
        self.assertIsNotNone(act(state, "p0", {"type": "discard", "cards": [player["hand"][-1]["id"]]})[1])
        self.assertEqual(state, before)
        self.finish_pending(state)

    def test_resolution_order_and_round_pause(self):
        state = new_game()
        quiet(state, "p0", space=20, to_go=80)
        quiet(state, "p1", space=13, to_go=50)
        self.assertIsNone(plan(state, "p0", 1, state["players"]["p0"]["hand"][:1])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertEqual(state["resolve_queue"], ["p1", "p0"])
        self.finish_pending(state)
        self.assertEqual(state["phase"], "round_over")
        self.assertEqual(HeatGame.get_legal_actions(state, "p0"), ["next_round"])
        self.assertIsNone(act(state, "p0", {"type": "next_round"})[1])
        self.assertEqual((state["phase"], state["round"], state["ready"]), ("round_over", 1, ["p0"]))
        self.assertEqual(HeatGame.get_legal_actions(state, "p0"), [])
        self.assertIsNone(act(state, "p1", {"type": "next_round"})[1])
        self.assertEqual((state["phase"], state["round"], state["submitted"]), ("plan", 2, []))

    def test_stale_and_illegal_actions(self):
        state = new_game()
        self.assertEqual(HeatGame.apply_action(state, "p0", {"type": "plan", "step": 1, "gear": 1, "cards": []})[1],
                         "This decision is no longer available")
        self.assertEqual(HeatGame.apply_action(state, "p0", {"type": "nope", "step": 0})[1], "Invalid action")
        self.assertEqual(HeatGame.apply_action(state, "p9", {"type": "plan", "step": 0, "gear": 1, "cards": []})[1],
                         "This decision is no longer available")
        self.assertEqual(HeatGame.apply_action(state, "p0", {"type": "next_round", "step": 0})[1],
                         "This decision is no longer available")

    def test_finish_order_and_final_review(self):
        state = new_game()
        first = prepare(state, "p0", space=67, spot=0, to_go=2, gear=1, engine=0)
        second = prepare(state, "p1", space=68, spot=0, to_go=1, gear=1, engine=0)
        first["hand"] = [basic(4)] + [basic(1) for _ in range(6)]
        second["hand"] = [basic(2)] + [basic(1) for _ in range(6)]
        self.assertIsNone(plan(state, "p0", 1, first["hand"][:1])[1])
        self.assertIsNone(plan(state, "p1", 1, second["hand"][:1])[1])
        self.finish_pending(state)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual([(row["player_id"], row["place"], row["overshoot"]) for row in state["standings"]],
                         [("p0", 1, 2), ("p1", 2, 1)])
        self.assertEqual(state["winners"], ["p0"])
        self.assertEqual(HeatGame.get_legal_actions(state, "p0"), ["confirm_end"])
        self.assertIsNone(act(state, "p0", {"type": "confirm_end"})[1])
        self.assertEqual((state["phase"], state["game_over"]), ("final_review", False))
        self.assertIsNone(act(state, "p1", {"type": "confirm_end"})[1])
        self.assertEqual((state["phase"], state["game_over"]), ("game_over", True))

    def test_blocked_before_the_line_is_not_finished(self):
        state = new_game(3)
        quiet(state, "p1", space=0, to_go=100)
        quiet(state, "p2", space=0, to_go=110)
        state["players"]["p2"]["spot"] = 1
        player = prepare(state, "p0", space=67, spot=0, to_go=2, gear=1, engine=0)
        hand = [basic(2)] + [basic(1) for _ in range(6)]
        player["hand"] = hand
        for pid in ("p0", "p1", "p2"):
            self.assertIsNone(plan(state, pid, 1, state["players"][pid]["hand"][:1])[1])
        self.assertFalse(player["finished"])
        self.assertEqual((player["space"], player["to_go"]), (68, 1))
        self.finish_pending(state)

    def test_view_privacy(self):
        state = new_game(3)
        view = HeatGame.get_public_view(state, "p0")
        self.assertNotIn("_rng", view)
        self.assertEqual(view["config"], {"track": "usa", "laps": 2})
        self.assertEqual(view["track"]["space_count"], 69)
        self.assertEqual(view["legal_actions"], ["plan"])
        for row in view["players"]:
            mine = row["player_id"] == "p0"
            self.assertEqual("hand" in row, mine)
            for key in ("deck", "discard"):
                self.assertNotIn(key, row)
            for key in ("plan",):
                self.assertEqual(key in row, mine)
        json.dumps(view)

    def test_serialization_round_trip(self):
        state = new_game(4, track="france")
        restored = HeatGame.deserialize(json.loads(json.dumps(HeatGame.serialize(state))))
        for player_id in restored["players"]:
            action = HeatGame.bot_move(restored, player_id)
            self.assertIsNone(HeatGame.apply_action(restored, player_id, action)[1])
        self.assertIn(restored["phase"], ("react", "slipstream", "discard", "round_over"))

    def test_bots_finish_every_track(self):
        for track in TRACKS:
            state = new_game(6, track=track, seed=2)
            steps = 0
            while not state["game_over"] and steps < 6000:
                for player_id in list(state["players"]):
                    action = HeatGame.bot_move(state, player_id)
                    if action is None:
                        continue
                    self.assertIsNone(HeatGame.apply_action(state, player_id, action)[1])
                    steps += 1
            self.assertTrue(state["game_over"], track)
            self.assertEqual([row["place"] for row in state["standings"]], [1, 2, 3, 4, 5, 6])


    def test_paid_heat_returns_through_the_discard_pile(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=6)
        player["hand"] = [basic(1)]
        player["deck"] = []
        player["discard"] = []
        before = heat_total(player)
        self.assertIsNone(plan(state, "p0", 1, player["hand"][:1])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertEqual((state["phase"], state["pending"]), ("react", "p0"))
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "boost"})[1])
        self.finish_pending(state)
        entry = state["round_entries"][0]
        self.assertEqual(entry["boost"], {"value": 0, "heat": 1})
        self.assertEqual(entry["flips"], [])
        self.assertEqual(player["engine"], 5)
        # The paid Heat card is in the hand again after the discard pile was reshuffled.
        self.assertEqual(sum(1 for card in player["hand"] if card["kind"] == "heat"), 1)
        self.assertEqual(heat_total(player), before)

    def test_cooldown_sends_a_hand_heat_card_back_to_the_engine(self):
        state = new_game()
        quiet(state, "p1")
        player = prepare(state, "p0", space=13, spot=0, to_go=80, gear=1, engine=1)
        hand = [basic(1), heat(), heat()]
        player["hand"] = hand
        player["deck"] = [basic(2), basic(2)]
        before = heat_total(player)
        self.assertIsNone(plan(state, "p0", 1, [hand[0]])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "cooldown", "cooldown": 2})[1])
        self.assertEqual(player["engine"], 3)
        self.assertEqual(sum(1 for card in player["hand"] if card["kind"] == "heat"), 0)
        self.assertEqual(heat_total(player), before)

    def test_heat_cards_are_conserved_during_a_whole_race(self):
        state = new_game(4, track="italy", seed=3)
        steps = 0
        while not state["game_over"] and steps < 4000:
            for player_id in list(state["players"]):
                action = HeatGame.bot_move(state, player_id)
                if action is None:
                    continue
                self.assertIsNone(HeatGame.apply_action(state, player_id, action)[1])
                steps += 1
                for player in state["players"].values():
                    self.assertEqual(heat_total(player), 7, (player_id, action["type"]))
        self.assertTrue(state["game_over"])

    def test_every_track_starts_in_grid_order_before_the_line(self):
        expected_sides = {"usa": "a", "france": "b", "great_britain": "b", "italy": "b"}
        for track_id, track in TRACKS.items():
            with self.subTest(track=track_id):
                count = track["space_count"]
                self.assertEqual(track["grid"], [[count - 1 - index // 2, index % 2] for index in range(6)])
                self.assertEqual(track["raceline"][-3:], expected_sides[track_id] * 3)
                state = new_game(6, track=track_id)
                for player_id in state["order"]:
                    state["players"][player_id]["hand"] = [basic(1) for _ in range(7)]
                for player_id in state["order"]:
                    self.assertIsNone(plan(state, player_id, 1, state["players"][player_id]["hand"][:1])[1])
                self.assertEqual(state["resolve_queue"], state["order"])
                self.assertEqual(state["adrenaline_pids"], state["order"][-2:])

    def test_race_line_sides_follow_the_solid_track_edge(self):
        expected = {
            "usa": "a" * 12 + "b" * 45 + "a" * 12,
            "france": "b" * 27 + "a" * 12 + "b" * 21,
            "great_britain": "b" * 37 + "a" * 11 + "b" * 15,
            "italy": "b" * 54,
        }
        for track_id, sides in expected.items():
            self.assertEqual(TRACKS[track_id]["raceline"], sides, track_id)

    def test_spin_out_cancels_a_provisional_finish(self):
        state = new_game()
        quiet(state, "p1", space=13, to_go=125)
        player = prepare(state, "p0", space=55, spot=0, to_go=14, gear=4, engine=0)
        player["hand"] = [basic(4), basic(4), basic(4), upgrade(5)] + [basic(1) for _ in range(3)]
        self.assertIsNone(plan(state, "p0", 4, player["hand"][:4])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.finish_pending(state)
        self.assertEqual((player["space"], player["to_go"]), (56, 13))
        self.assertEqual((player["finished"], player["finish_round"], player["on_track"]), (False, None, True))
        self.assertEqual(state["standings"], [])
        self.assertFalse(state["round_entries"][0]["finished"])

    def test_corners_after_finishing_are_ignored_during_every_move(self):
        state = new_game(1)
        player = prepare(state, "p0", space=67, spot=0, to_go=2, gear=4, engine=6)
        player["hand"] = [basic(4), basic(4), basic(4), upgrade(5)] + [basic(1) for _ in range(3)]
        player["deck"] = [basic(4)]
        self.assertIsNone(plan(state, "p0", 4, player["hand"][:4])[1])
        self.assertEqual(state["turn"]["crossed"], [])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "boost"})[1])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "adrenaline_move"})[1])
        self.finish_pending(state)
        entry = state["round_entries"][0]
        self.assertEqual((entry["crossed"], entry["corners"], entry["spin_out"]), ([], [], False))
        self.assertEqual((player["engine"], player["to_go"]), (5, -20))
        self.assertEqual(state["standings"][0]["overshoot"], 20)

    def test_finished_driver_does_not_plan_or_hold_up_racing_cars(self):
        state = new_game()
        quiet(state, "p1", space=40, to_go=98)
        player = prepare(state, "p0", space=68, spot=0, to_go=1, gear=1, engine=0)
        player["hand"] = [basic(1) for _ in range(7)]
        self.assertIsNone(plan(state, "p0", 1, player["hand"][:1])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.finish_pending(state)
        for player_id in state["order"]:
            self.assertIsNone(act(state, player_id, {"type": "next_round"})[1])
        self.assertEqual(HeatGame.get_legal_actions(state, "p0"), [])
        self.assertIsNone(HeatGame.bot_move(state, "p0"))
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertNotEqual(state["phase"], "plan")
        self.assertEqual(state["resolve_queue"], ["p1"])
        self.assertEqual(state["adrenaline_pids"], ["p1"])
        self.finish_pending(state)

    def test_cooldown_can_enable_boost_from_an_empty_engine(self):
        state = new_game()
        quiet(state, "p1", space=40, to_go=98)
        player = prepare(state, "p0", space=13, spot=0, to_go=56, gear=1, engine=0)
        player["hand"] = [basic(1), heat()] + [basic(2) for _ in range(5)]
        player["deck"] = [basic(3)]
        self.assertIsNone(plan(state, "p0", 1, player["hand"][:1])[1])
        self.assertIsNone(plan(state, "p1", 1, state["players"]["p1"]["hand"][:1])[1])
        self.assertFalse(HeatGame.get_public_view(state, "p0")["react_options"]["boost"])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "cooldown", "cooldown": 1})[1])
        self.assertTrue(HeatGame.get_public_view(state, "p0")["react_options"]["boost"])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "boost"})[1])
        self.assertEqual((player["space"], player["engine"]), (17, 0))
        self.finish_pending(state)

    def test_react_effects_are_individually_limited_and_do_not_mutate_on_error(self):
        state = new_game(1)
        player = prepare(state, "p0", space=13, spot=0, to_go=56, gear=1, engine=1)
        player["hand"] = [basic(1), heat(), heat(), heat()]
        player["deck"] = [basic(2)]
        self.assertIsNone(plan(state, "p0", 1, player["hand"][:1])[1])
        for effect, amount in (("cooldown", 2), ("adrenaline_cooldown", 1), ("boost", None), ("adrenaline_move", None)):
            action = {"type": "react", "effect": effect}
            if amount is not None:
                action["cooldown"] = amount
            self.assertIsNone(act(state, "p0", action)[1])
            snapshot = copy.deepcopy(state)
            self.assertIsNotNone(act(state, "p0", action)[1])
            self.assertEqual(state, snapshot)
        self.finish_pending(state)
        entry = state["round_entries"][0]
        self.assertEqual(entry["cooldown"], 3)
        self.assertEqual(player["stats"]["boosts"], 1)
        self.assertTrue(entry["adrenaline_move"])

    def test_adrenaline_can_precede_boost_to_avoid_a_blocked_landing(self):
        results = []
        for effects in (("boost", "adrenaline_move"), ("adrenaline_move", "boost")):
            state = new_game(3)
            quiet(state, "p1", space=14, to_go=55)
            quiet(state, "p2", space=14, to_go=55)["spot"] = 1
            player = prepare(state, "p0", space=12, spot=0, to_go=57, gear=1, engine=1)
            player["hand"] = [basic(1) for _ in range(7)]
            player["deck"] = [basic(2)]
            for player_id in state["order"]:
                self.assertIsNone(plan(state, player_id, 1, state["players"][player_id]["hand"][:1])[1])
            while state["pending"] != "p0":
                self.assertIsNotNone(state["pending"])
                self.finish_driver(state, state["pending"])
            for effect in effects:
                self.assertIsNone(act(state, "p0", {"type": "react", "effect": effect})[1])
            results.append(player["space"])
            self.finish_pending(state)
        self.assertEqual(results, [14, 16])

    def test_boost_result_is_visible_before_remaining_reactions(self):
        state = new_game(1)
        player = prepare(state, "p0", space=13, spot=0, to_go=56, gear=1, engine=2)
        player["hand"] = [basic(1), heat()] + [basic(2) for _ in range(5)]
        player["deck"] = [basic(4)]
        self.assertIsNone(plan(state, "p0", 1, player["hand"][:1])[1])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "boost"})[1])
        view = HeatGame.get_public_view(state, "p0")
        self.assertEqual((view["phase"], view["turn"]["boost"]["value"], view["turn"]["speed"]), ("react", 4, 5))
        self.assertTrue(view["react_options"]["adrenaline"])
        self.assertFalse(view["react_options"]["boost"])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "adrenaline_move"})[1])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "cooldown", "cooldown": 1})[1])
        self.finish_pending(state)

    def test_stress_flip_survives_repeated_cards_after_a_reshuffle(self):
        state = new_game()
        quiet(state, "p1", space=40, to_go=98)
        player = prepare(state, "p0", space=13, spot=0, to_go=56, gear=1, engine=1)
        player["hand"] = [stress()] + [basic(value) for value in (1, 2, 3, 3, 4, 4)]
        player["deck"] = [heat() for _ in range(6)] + [upgrade(0), upgrade(5)]
        player["discard"] = [basic(value) for value in (1, 1, 2, 2, 3, 4)] + [stress(), stress()]
        state["_rng"] = random.Random(107).getstate()
        for player_id in ("p0", "p1"):
            self.assertIsNone(plan(state, player_id, 1, state["players"][player_id]["hand"][:1])[1])
        self.assertGreater(state["turn"]["speed"], 0)
        self.assertEqual(state["turn"]["cards"][-1]["kind"], "basic")
        self.assertGreaterEqual(len(state["turn"]["flips"]), 16)
        self.finish_pending(state)

    def test_discard_can_keep_all_cards_and_cannot_run_again_after_refill(self):
        state = new_game(1)
        player = prepare(state, "p0", space=13, spot=0, to_go=56, gear=1, engine=0)
        player["hand"] = [basic(1) for _ in range(7)]
        player["deck"] = [basic(4)]
        original = [card["id"] for card in player["hand"]]
        self.assertIsNone(plan(state, "p0", 1, player["hand"][:1])[1])
        self.assertIsNone(act(state, "p0", {"type": "react"})[1])
        self.assertEqual((state["phase"], len(player["hand"])), ("discard", 6))
        self.assertEqual([card["id"] for card in player["hand"]], original[1:])
        self.assertIsNone(act(state, "p0", {"type": "discard", "cards": []})[1])
        self.assertEqual((state["phase"], len(player["hand"])), ("round_over", 7))
        snapshot = copy.deepcopy(state)
        self.assertIsNotNone(act(state, "p0", {"type": "discard", "cards": [player["hand"][-1]["id"]]})[1])
        self.assertEqual(state, snapshot)

    def test_plan_requires_gear_and_missing_fields_leave_state_unchanged(self):
        state = new_game()
        snapshot = copy.deepcopy(state)
        self.assertEqual(act(state, "p0", {"type": "plan", "cards": []})[1], "Invalid action")
        self.assertEqual(state, snapshot)

    def test_mid_reaction_and_discard_save_load_preserve_available_decisions(self):
        state = new_game(1)
        player = prepare(state, "p0", space=13, spot=0, to_go=56, gear=1, engine=1)
        player["hand"] = [basic(1), heat()] + [basic(2) for _ in range(5)]
        player["deck"] = [basic(3)]
        self.assertIsNone(plan(state, "p0", 1, player["hand"][:1])[1])
        self.assertIsNone(act(state, "p0", {"type": "react", "effect": "boost"})[1])
        for phase in ("react", "discard"):
            if phase == "discard":
                self.assertIsNone(act(state, "p0", {"type": "react"})[1])
            restored = HeatGame.deserialize(json.loads(json.dumps(HeatGame.serialize(state))))
            self.assertEqual(restored["phase"], phase)
            self.assertEqual(HeatGame.get_public_view(restored, "p0"), HeatGame.get_public_view(state, "p0"))
            self.finish_pending(restored)
            self.assertEqual(restored["phase"], "round_over")


if __name__ == "__main__":
    unittest.main()
