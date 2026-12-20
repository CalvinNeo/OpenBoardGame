import copy
import unittest

from jsonschema import Draft7Validator, ValidationError

from game.r_eco import (
    ACTION_SCHEMA, CARD_IDS, CARDS, CONFIG_SCHEMA, HAND_LIMIT, MATERIAL_IDS,
    RECYCLE_THRESHOLD, REWARD_ORDERS, REcoGame as Game,
    _best_dump, _final_scores,
)


def make_players(count):
    return [
        {"player_id": "p{}".format(index), "name": "Player {}".format(index + 1),
         "seat": index, "is_bot": index > 0}
        for index in range(count)
    ]


def make_state(count=3, seed=7):
    return Game.init_game({"seed": seed}, make_players(count))


class Alloc:
    """Hands out unused cards of a requested material and icon count."""

    def __init__(self):
        self.used = set()

    def take(self, material, icons=1):
        for card in CARDS:
            if card["material"] == material and card["icons"] == icons and card["id"] not in self.used:
                self.used.add(card["id"])
                return card["id"]
        raise AssertionError("no free {} card with {} icons".format(material, icons))


def blank(count=3):
    """An empty table: no cards dealt, full reward stacks, first seat to act."""
    state = make_state(count)
    state["deck"] = []
    state["discard"] = []
    for pid in state["turn_order"]:
        state["players"][pid]["hand"] = []
    for material in MATERIAL_IDS:
        state["factories"][material] = {
            "recycle": [], "dump": [], "rewards": list(REWARD_ORDERS[count]),
        }
    state["current_turn"] = state["turn_order"][0]
    return state


def fill_deck(state, alloc):
    state["deck"] = [card_id for card_id in CARD_IDS if card_id not in alloc.used]


def all_locations(state):
    cards = list(state["deck"]) + list(state["discard"])
    for factory in state["factories"].values():
        cards += factory["recycle"] + factory["dump"]
    for player in state["players"].values():
        cards += player["hand"] + player["illegal"]
    return cards


class REcoRuleTests(unittest.TestCase):
    def assert_conserved(self, state):
        self.assertEqual(sorted(all_locations(state)), CARD_IDS)

    def deliver(self, state, pid, material, cards):
        events, error = Game.apply_action(
            state, pid, {"type": "deliver", "material": material, "cards": cards})
        self.assertIsNone(error)
        return events

    # ---------------------------------------------------------------- setup

    def test_card_table_matches_amigo_edition(self):
        self.assertEqual(len(CARDS), 88)
        self.assertEqual(len(set(CARD_IDS)), 88)
        for material in MATERIAL_IDS:
            singles = [card for card in CARDS if card["material"] == material and card["icons"] == 1]
            doubles = [card for card in CARDS if card["material"] == material and card["icons"] == 2]
            self.assertEqual((len(singles), len(doubles)), (19, 3), material)

    def test_reward_orders_follow_player_count(self):
        self.assertEqual(REWARD_ORDERS[2], [0, 1, 2, -2, 4, 5])
        self.assertEqual(REWARD_ORDERS[3], [0, 1, 2, 3, -2, 4, 5])
        self.assertEqual(REWARD_ORDERS[4], [0, 1, 2, 3, -2, 4, 5])
        self.assertEqual(REWARD_ORDERS[5], [0, 1, 2, 3, 3, -2, 4, 5])

    def test_setup_for_every_player_count(self):
        for count in (2, 3, 4, 5):
            with self.subTest(count=count):
                state = make_state(count)
                self.assertEqual(len(state["deck"]), 88 - 3 * count - 4)
                self.assertEqual(state["phase"], "playing")
                self.assertEqual(state["current_turn"], state["start_player"])
                self.assertIn(state["start_player"], state["turn_order"])
                for pid in state["turn_order"]:
                    self.assertEqual(len(state["players"][pid]["hand"]), 3)
                    self.assertEqual(state["players"][pid]["illegal"], [])
                for material in MATERIAL_IDS:
                    factory = state["factories"][material]
                    self.assertEqual(factory["recycle"], [])
                    self.assertEqual(len(factory["dump"]), 1)
                    self.assertEqual(factory["rewards"], REWARD_ORDERS[count])
                self.assert_conserved(state)

    def test_seeded_setup_is_reproducible_and_seat_ordered(self):
        players = [{"player_id": "c", "seat": 2}, {"player_id": "a", "seat": 0},
                   {"player_id": "b", "seat": 1}]
        first = Game.init_game({"seed": "eco"}, players)
        second = Game.init_game({"seed": "eco"}, list(reversed(players)))
        self.assertEqual(first, second)
        self.assertEqual(first["turn_order"], ["a", "b", "c"])

    def test_invalid_setup(self):
        for count in (0, 1, 6):
            with self.subTest(count=count), self.assertRaises(ValueError):
                make_state(count)
        for config in ({"seed": True}, {"seed": []}, {"seed": ""}, {"unknown": 1}, []):
            with self.subTest(config=config), self.assertRaises(ValueError):
                Game.init_game(config, make_players(3))
        with self.assertRaises(ValueError):
            Game.init_game({}, [{"player_id": "same"}] * 3)

    # ----------------------------------------------------------------- turn

    def test_partial_delivery_leaves_cards_and_refills_icons_plus_one(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        first, second = alloc.take("cans"), alloc.take("cans")
        dumped = alloc.take("paper")
        state["players"][pid]["hand"] = [first, second]
        state["factories"]["cans"]["dump"] = [dumped]
        fill_deck(state, alloc)
        events = self.deliver(state, pid, "cans", [first])
        record = events[0]["payload"]
        self.assertEqual(record["icons_left"], 1)
        self.assertFalse(record["completed"])
        self.assertIsNone(record["reward"])
        self.assertEqual(state["factories"]["cans"]["recycle"], [first])
        self.assertEqual(state["factories"]["cans"]["rewards"], REWARD_ORDERS[3])
        # The dump site is collected whether or not a reward was earned.
        self.assertEqual(state["players"][pid]["hand"], [second, dumped])
        # Refill = icons still on the recycling side + 1.
        self.assertEqual(len(state["factories"]["cans"]["dump"]), 2)
        self.assertEqual(record["refilled"], 2)
        self.assertEqual(state["current_turn"], state["turn_order"][1])
        self.assert_conserved(state)

    def test_completing_delivery_takes_one_reward_and_clears_recycle(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        existing = [alloc.take("glass"), alloc.take("glass")]
        played = alloc.take("glass", 2)
        dumped = alloc.take("plastic")
        state["factories"]["glass"]["recycle"] = list(existing)
        state["factories"]["glass"]["dump"] = [dumped]
        state["players"][pid]["hand"] = [played]
        fill_deck(state, alloc)
        events = self.deliver(state, pid, "glass", [played])
        record = events[0]["payload"]
        self.assertTrue(record["completed"])
        self.assertEqual(record["reward"], 0)
        self.assertEqual(state["players"][pid]["rewards"]["glass"], [0])
        self.assertEqual(state["factories"]["glass"]["rewards"], REWARD_ORDERS[3][1:])
        self.assertEqual(state["factories"]["glass"]["recycle"], [])
        self.assertEqual(sorted(state["discard"]), sorted(existing + [played]))
        # A cleared factory receives exactly one new dump card.
        self.assertEqual(len(state["factories"]["glass"]["dump"]), 1)
        self.assertEqual(record["refilled"], 1)
        self.assertEqual(state["players"][pid]["hand"], [dumped])
        self.assert_conserved(state)

    def test_only_one_reward_even_with_many_icons(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        hand = [alloc.take("paper", 2), alloc.take("paper", 2), alloc.take("paper", 2)]
        state["players"][pid]["hand"] = list(hand)
        fill_deck(state, alloc)
        # Pass the very same list object the state holds: it must not be
        # mutated while the delivery is resolved.
        events = self.deliver(state, pid, "paper", state["players"][pid]["hand"])
        self.assertEqual(events[0]["payload"]["icons_reached"], 6)
        self.assertEqual(state["players"][pid]["rewards"]["paper"], [0])
        self.assertEqual(state["players"][pid]["hand"], [])
        self.assertEqual(sorted(state["discard"]), sorted(hand))
        self.assert_conserved(state)

    def test_icons_and_cards_are_different_units(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        double = alloc.take("cans", 2)
        others = [alloc.take("glass"), alloc.take("plastic"), alloc.take("paper")]
        state["factories"]["cans"]["recycle"] = [alloc.take("cans"), alloc.take("cans")]
        state["factories"]["cans"]["dump"] = [alloc.take("glass"), alloc.take("plastic")]
        # One double card is one physical card but two icons.
        state["players"][pid]["hand"] = [double] + others
        fill_deck(state, alloc)
        events = self.deliver(state, pid, "cans", [double])
        record = events[0]["payload"]
        self.assertTrue(record["completed"])
        self.assertEqual(record["icons_played"], 2)
        # 3 remaining + 2 collected = 5 physical cards, so no overflow.
        self.assertEqual(len(state["players"][pid]["hand"]), 5)
        self.assertEqual(record["overflow"], 0)
        self.assertEqual(state["phase"], "playing")
        self.assert_conserved(state)

    def test_overflow_forces_exact_discard_and_removes_cards_from_circulation(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        played = alloc.take("cans")
        kept = [alloc.take("glass"), alloc.take("plastic"), alloc.take("paper")]
        dump = [alloc.take("glass"), alloc.take("plastic"), alloc.take("paper")]
        state["players"][pid]["hand"] = [played] + kept
        state["factories"]["cans"]["dump"] = list(dump)
        fill_deck(state, alloc)
        self.deliver(state, pid, "cans", [played])
        self.assertEqual(len(state["players"][pid]["hand"]), 6)
        self.assertEqual(state["phase"], "discard")
        self.assertEqual(state["pending"]["discard_count"], 1)
        self.assertEqual(state["current_turn"], pid)
        self.assertEqual(Game.get_legal_actions(state, pid), [{"type": "discard", "count": 1}])
        self.assertEqual(Game.get_legal_actions(state, state["turn_order"][1]), [])

        before = copy.deepcopy(state)
        stranger = alloc.take("cans")
        for bad in ([], kept[:2], [stranger], [kept[0], kept[0]]):
            with self.subTest(cards=bad):
                _, error = Game.apply_action(state, pid, {"type": "discard", "cards": bad})
                self.assertIsNotNone(error)
                self.assertEqual(state, before)

        _, error = Game.apply_action(
            state, pid, {"type": "deliver", "material": "glass", "cards": [kept[0]]})
        self.assertEqual(error, "resolve the overflow first")

        _, error = Game.apply_action(state, pid, {"type": "discard", "cards": [kept[0]]})
        self.assertIsNone(error)
        self.assertEqual(state["players"][pid]["illegal"], [kept[0]])
        self.assertEqual(len(state["players"][pid]["hand"]), 5)
        self.assertEqual(state["phase"], "playing")
        self.assertIsNone(state["pending"])
        self.assertEqual(state["current_turn"], state["turn_order"][1])
        self.assertNotIn(kept[0], state["deck"] + state["discard"])
        self.assertEqual(len(state["factories"]["cans"]["dump"]), 2)
        self.assert_conserved(state)

    def test_rejected_actions_leave_state_untouched(self):
        state = blank(3)
        alloc = Alloc()
        pid, other = state["turn_order"][0], state["turn_order"][1]
        can, glass = alloc.take("cans"), alloc.take("glass")
        stranger = alloc.take("paper")
        state["players"][pid]["hand"] = [can, glass]
        fill_deck(state, alloc)
        before = copy.deepcopy(state)
        bad_actions = [
            (other, {"type": "deliver", "material": "cans", "cards": [can]}),
            (pid, {"type": "deliver", "material": "cans", "cards": []}),
            (pid, {"type": "deliver", "material": "cans", "cards": [can, can]}),
            (pid, {"type": "deliver", "material": "cans", "cards": [glass]}),
            (pid, {"type": "deliver", "material": "cans", "cards": [stranger]}),
            (pid, {"type": "deliver", "material": "metal", "cards": [can]}),
            (pid, {"type": "discard", "cards": [can]}),
            (pid, {"type": "pass"}),
            (pid, {"type": "nope"}),
            ("ghost", {"type": "pass"}),
            (pid, "not a dict"),
        ]
        for player_id, action in bad_actions:
            with self.subTest(action=action):
                _, error = Game.apply_action(state, player_id, action)
                self.assertIsNotNone(error)
                self.assertEqual(state, before)

    def test_deck_exhaustion_reshuffles_discard_then_refills_what_is_left(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        played = alloc.take("cans")
        state["players"][pid]["hand"] = [played]
        first, second, third = alloc.take("glass"), alloc.take("plastic"), alloc.take("paper")
        state["deck"] = [first]
        state["discard"] = [second, third]
        self.deliver(state, pid, "cans", [played])
        # Needs 2 cards (1 icon + 1): one from the deck, then the discard is
        # reshuffled and one more is drawn, leaving one card behind.
        self.assertEqual(len(state["factories"]["cans"]["dump"]), 2)
        self.assertEqual(state["discard"], [])
        self.assertEqual(len(state["deck"]), 1)
        self.assertEqual(state["reshuffles"], 1)

        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        played = alloc.take("cans")
        state["players"][pid]["hand"] = [played]
        state["deck"] = []
        state["discard"] = []
        events = self.deliver(state, pid, "cans", [played])
        self.assertEqual(state["factories"]["cans"]["dump"], [])
        self.assertEqual(events[0]["payload"]["refilled"], 0)
        self.assertEqual(state["current_turn"], state["turn_order"][1])

    def test_pass_only_with_empty_hand_and_stall_guard_ends_game(self):
        state = blank(3)
        state["deck"] = list(CARD_IDS)
        order = state["turn_order"]
        for index, pid in enumerate(order):
            state["current_turn"] = pid
            self.assertEqual(Game.get_legal_actions(state, pid), [{"type": "pass"}])
            _, error = Game.apply_action(state, pid, {"type": "pass"})
            self.assertIsNone(error)
            self.assertEqual(state["game_over"], index == len(order) - 1)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["end_reason"], "stalled")
        self.assertIsNotNone(state["final"])

        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        state["players"][pid]["hand"] = [alloc.take("cans")]
        _, error = Game.apply_action(state, pid, {"type": "pass"})
        self.assertIsNotNone(error)

    # ------------------------------------------------------------- game end

    def test_last_reward_ends_game_after_collect_without_refill(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        factory = state["factories"]["paper"]
        factory["rewards"] = [5]
        factory["recycle"] = [alloc.take("paper"), alloc.take("paper")]
        played = alloc.take("paper", 2)
        dump = [alloc.take("cans"), alloc.take("glass")]
        factory["dump"] = list(dump)
        state["players"][pid]["hand"] = [played]
        fill_deck(state, alloc)
        events = self.deliver(state, pid, "paper", [played])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["end_reason"], "rewards_exhausted")
        self.assertEqual(state["phase"], "game_over")
        self.assertIsNone(state["current_turn"])
        # The final dump site is collected and the empty factory is not refilled.
        self.assertEqual(state["players"][pid]["hand"], dump)
        self.assertEqual(factory["dump"], [])
        self.assertEqual(events[-1]["type"], "r_eco:game_over")
        _, error = Game.apply_action(
            state, state["turn_order"][1],
            {"type": "deliver", "material": "cans", "cards": [dump[0]]})
        self.assertEqual(error, "game over")

    def test_last_reward_still_resolves_hand_limit_before_ending(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        factory = state["factories"]["plastic"]
        factory["rewards"] = [4]
        factory["recycle"] = [alloc.take("plastic"), alloc.take("plastic")]
        played = alloc.take("plastic", 2)
        dump = [alloc.take("cans"), alloc.take("glass"), alloc.take("paper")]
        factory["dump"] = list(dump)
        # 4 cards in hand: after delivering one and collecting three the hand
        # holds six cards, so one must be dumped before the game can end.
        state["players"][pid]["hand"] = [
            played, alloc.take("glass"), alloc.take("paper"), alloc.take("cans")]
        fill_deck(state, alloc)
        self.deliver(state, pid, "plastic", [played])
        self.assertEqual(len(state["players"][pid]["hand"]), 6)
        self.assertEqual(state["phase"], "discard")
        self.assertFalse(state["game_over"])
        self.assertEqual(state["pending"]["stack_emptied"], True)
        excess = state["players"][pid]["hand"][0]
        _, error = Game.apply_action(state, pid, {"type": "discard", "cards": [excess]})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["end_reason"], "rewards_exhausted")
        self.assertEqual(factory["dump"], [])
        self.assertEqual(len(state["players"][pid]["illegal"]), 1)
        self.assertEqual(len(state["players"][pid]["hand"]), 5)
        self.assert_conserved(state)

    # -------------------------------------------------------------- scoring

    def test_scoring_singleton_pairs_and_negative(self):
        state = blank(4)
        alloc = Alloc()
        players = state["players"]
        players["p0"]["rewards"]["cans"] = [5]
        players["p0"]["rewards"]["glass"] = [0, 3]
        players["p0"]["rewards"]["plastic"] = [2, -2]
        players["p1"]["rewards"]["paper"] = [0]
        players["p1"]["rewards"]["cans"] = [1, 2]
        players["p2"]["illegal"] = [alloc.take("cans")]
        results, winners = _final_scores(state)
        self.assertEqual(results["p0"]["reward_points"], 3)
        self.assertFalse(results["p0"]["materials"]["cans"]["counted"])
        self.assertTrue(results["p0"]["materials"]["glass"]["counted"])
        self.assertEqual(results["p0"]["materials"]["plastic"]["points"], 0)
        self.assertEqual(results["p1"]["reward_points"], 3)
        # 4 players: one point per player who disposed illegally.
        self.assertEqual(results["p0"]["clean_bonus"], 1)
        self.assertEqual(results["p1"]["total"], 4)
        self.assertEqual(results["p2"]["total"], -1)
        self.assertEqual(results["p2"]["clean_bonus"], 0)
        self.assertEqual(winners, ["p0", "p1"])

    def test_clean_bonus_by_player_count(self):
        cases = [
            (2, 0, 4), (2, 1, 4),
            (3, 1, 2), (3, 2, 4),
            (4, 2, 2), (5, 3, 3),
        ]
        for count, dirty, expected in cases:
            with self.subTest(count=count, dirty=dirty):
                state = blank(count)
                for pid in state["turn_order"][:dirty]:
                    state["players"][pid]["illegal"] = [0]
                results, _ = _final_scores(state)
                for entry in results.values():
                    if entry["clean"]:
                        self.assertEqual(entry["clean_bonus"], expected)
                    else:
                        self.assertEqual(entry["clean_bonus"], 0)

    def test_tie_break_prefers_fewer_illegal_cards(self):
        state = blank(2)
        state["players"]["p0"]["rewards"]["cans"] = [2, 3]
        state["players"]["p0"]["illegal"] = [0]
        state["players"]["p1"]["rewards"]["cans"] = [0, 0]
        results, winners = _final_scores(state)
        self.assertEqual(results["p0"]["total"], 4)
        self.assertEqual(results["p1"]["total"], 4)
        self.assertEqual(winners, ["p1"])

    def test_confirm_end_is_per_player_and_idempotent(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        factory = state["factories"]["cans"]
        factory["rewards"] = [5]
        factory["recycle"] = [alloc.take("cans"), alloc.take("cans")]
        played = alloc.take("cans", 2)
        state["players"][pid]["hand"] = [played]
        fill_deck(state, alloc)
        _, error = Game.apply_action(state, pid, {"type": "confirm_end"})
        self.assertEqual(error, "game is not over")
        self.deliver(state, pid, "cans", [played])
        self.assertTrue(state["game_over"])
        # Bots are confirmed up front, the human still has to confirm.
        self.assertEqual(state["confirmed"], ["p1", "p2"])
        self.assertEqual(Game.get_legal_actions(state, "p0"), [{"type": "confirm_end"}])
        self.assertEqual(Game.get_legal_actions(state, "p1"), [])
        for _ in range(2):
            _, error = Game.apply_action(state, "p0", {"type": "confirm_end"})
            self.assertIsNone(error)
        self.assertEqual(state["confirmed"], ["p1", "p2", "p0"])
        self.assertEqual(Game.get_legal_actions(state, "p0"), [])

    # ------------------------------------------------------- views and data

    def test_public_view_hides_other_hands_and_face_down_dumps(self):
        state = make_state(3)
        pid = state["current_turn"]
        other = state["turn_order"][(state["turn_order"].index(pid) + 1) % 3]
        view = Game.get_public_view(state, pid)
        self.assertEqual([card["id"] for card in view["your_hand"]], state["players"][pid]["hand"])
        for entry in view["players"]:
            self.assertNotIn("hand", entry)
            self.assertEqual(entry["hand_count"], len(state["players"][entry["player_id"]]["hand"]))
        other_view = Game.get_public_view(state, other)
        self.assertEqual([card["id"] for card in other_view["your_hand"]], state["players"][other]["hand"])
        self.assertEqual(other_view["legal_actions"], [])
        self.assertEqual([item["id"] for item in view["materials"]], MATERIAL_IDS)
        self.assertEqual(view["hand_limit"], HAND_LIMIT)
        self.assertEqual(view["recycle_threshold"], RECYCLE_THRESHOLD)

        table = blank(3)
        alloc = Alloc()
        mover = table["current_turn"]
        played = alloc.take("cans")
        hand = [played, alloc.take("glass"), alloc.take("plastic"), alloc.take("paper")]
        table["players"][mover]["hand"] = list(hand)
        table["factories"]["cans"]["dump"] = [
            alloc.take("glass"), alloc.take("plastic"), alloc.take("paper")]
        fill_deck(table, alloc)
        self.deliver(table, mover, "cans", [played])
        dumped = table["players"][mover]["hand"][:1]
        Game.apply_action(table, mover, {"type": "discard", "cards": dumped})
        own = Game.get_public_view(table, mover)["last_turn"]
        rival = Game.get_public_view(table, table["current_turn"])["last_turn"]
        self.assertEqual([card["id"] for card in own["dumped"]], dumped)
        self.assertEqual(rival["dumped"], [])
        self.assertEqual(rival["dumped_count"], 1)

    def test_serialize_round_trip(self):
        state = make_state(4, seed=99)
        restored = Game.deserialize(Game.serialize(state))
        self.assertEqual(restored, state)
        self.assertEqual(Game.get_public_view(restored, "p0"), Game.get_public_view(state, "p0"))

    def test_action_and_config_schemas(self):
        validator = Draft7Validator(ACTION_SCHEMA)
        for action in (
            {"type": "deliver", "material": "cans", "cards": [0]},
            {"type": "discard", "cards": [1, 2]},
            {"type": "pass"},
            {"type": "confirm_end"},
        ):
            validator.validate(action)
        for action in (
            {"type": "deliver", "material": "cans"},
            {"type": "deliver", "material": "cans", "cards": []},
            {"type": "deliver", "material": "cans", "cards": [0, 0]},
            {"type": "deliver", "material": "cans", "cards": ["0"]},
            {"type": "deliver", "material": "cans", "cards": [0], "extra": 1},
            {"type": "discard", "cards": [0], "material": "cans"},
            {"type": "pass", "cards": [0]},
            {},
        ):
            with self.subTest(action=action), self.assertRaises(ValidationError):
                validator.validate(action)
        Draft7Validator(CONFIG_SCHEMA).validate({"seed": 5})
        Draft7Validator(CONFIG_SCHEMA).validate({})
        for config in ({"seed": True}, {"seed": ""}, {"mode": "x"}):
            with self.subTest(config=config), self.assertRaises(ValidationError):
                Draft7Validator(CONFIG_SCHEMA).validate(config)


class REcoBotTests(unittest.TestCase):
    def test_bot_completes_full_games_for_every_player_count(self):
        for count in (2, 3, 4, 5):
            with self.subTest(count=count):
                state = make_state(count, seed=200 + count)
                steps = 0
                turns = 0
                while not state["game_over"]:
                    steps += 1
                    self.assertLess(steps, 800)
                    pid = state["current_turn"]
                    action = Game.bot_move(state, pid)
                    self.assertIsNotNone(action)
                    action.pop("delay_ms", None)
                    if action["type"] in ("deliver", "pass"):
                        turns += 1
                    _, error = Game.apply_action(state, pid, action)
                    self.assertIsNone(error)
                    self.assertEqual(sorted(all_locations(state)), CARD_IDS)
                self.assertEqual(state["end_reason"], "rewards_exhausted")
                self.assertTrue(state["winner"])
                self.assertEqual(set(state["final"]), set(state["turn_order"]))
                self.assertEqual(state["turn_number"], turns)

    def test_bot_is_deterministic_for_a_seeded_position(self):
        def play(seed):
            state = make_state(4, seed=seed)
            for _ in range(12):
                pid = state["current_turn"]
                action = Game.bot_move(state, pid)
                action.pop("delay_ms", None)
                Game.apply_action(state, pid, action)
                if state["game_over"]:
                    break
            return state
        self.assertEqual(play(4242), play(4242))

    def test_bot_prefers_a_reward_without_overflow(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        state["factories"]["glass"]["recycle"] = [
            alloc.take("glass"), alloc.take("glass"), alloc.take("glass")]
        state["factories"]["glass"]["rewards"] = [3, 1, 2, -2, 4, 5, 0]
        state["factories"]["glass"]["dump"] = [alloc.take("paper")]
        state["factories"]["plastic"]["recycle"] = [
            alloc.take("plastic"), alloc.take("plastic"), alloc.take("plastic")]
        state["factories"]["plastic"]["rewards"] = [4, 1, 2, -2, 4, 5, 0]
        state["factories"]["plastic"]["dump"] = [alloc.take("paper") for _ in range(6)]
        state["players"][pid]["hand"] = [alloc.take("glass"), alloc.take("plastic")]
        fill_deck(state, alloc)
        action = Game.bot_move(state, pid)
        self.assertEqual(action["type"], "deliver")
        self.assertEqual(action["material"], "glass")

    def test_bot_keeps_the_largest_group_when_dumping(self):
        alloc = Alloc()
        hand = [alloc.take("cans"), alloc.take("cans"), alloc.take("cans"),
                alloc.take("paper"), alloc.take("glass")]
        dump = _best_dump(hand, 2, {material: [] for material in MATERIAL_IDS})
        self.assertEqual(set(dump), {hand[3], hand[4]})

    def test_bot_discards_exactly_the_required_cards(self):
        state = blank(3)
        alloc = Alloc()
        pid = state["current_turn"]
        played = alloc.take("cans")
        state["players"][pid]["hand"] = [
            played, alloc.take("glass"), alloc.take("plastic"), alloc.take("paper")]
        state["factories"]["cans"]["dump"] = [alloc.take("paper") for _ in range(4)]
        fill_deck(state, alloc)
        Game.apply_action(state, pid, {"type": "deliver", "material": "cans", "cards": [played]})
        self.assertEqual(state["phase"], "discard")
        self.assertEqual(state["pending"]["discard_count"], 2)
        action = Game.bot_move(state, pid)
        self.assertEqual(action["type"], "discard")
        self.assertEqual(len(action["cards"]), 2)
        action.pop("delay_ms", None)
        _, error = Game.apply_action(state, pid, action)
        self.assertIsNone(error)
        self.assertEqual(len(state["players"][pid]["illegal"]), 2)
        self.assertEqual(len(state["players"][pid]["hand"]), 5)


if __name__ == "__main__":
    unittest.main()
