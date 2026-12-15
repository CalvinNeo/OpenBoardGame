"""CV: The Game of Life (人生履历) rules tests."""

import copy
import random
import unittest

from jsonschema import Draft7Validator

from game.cv_life import (
    ACTION_SCHEMA, BICYCLE_ID, CARDS, CvLifeGame, DECK_CARDS, GOALS, STACKS, TRACK_SIZE,
)


def _players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index} for index in range(count)]


def _draft(state):
    while state["phase"] == "draft":
        for player_id in state["turn_order"]:
            if state["phase"] != "draft" or player_id in state["draft"]["picked"]:
                continue
            options = state["draft"]["options"][player_id]
            events, error = CvLifeGame.apply_action(
                state, player_id, {"type": "draft_pick", "step": state["step"], "card": options[0]})
            assert error is None, error


def _new_game(count=3, seed=7):
    random.seed(seed)
    state = CvLifeGame.init_game({}, _players(count))
    _draft(state)
    return state


def _act(state, player_id, action):
    action = dict(action)
    action["step"] = state["step"]
    events, error = CvLifeGame.apply_action(state, player_id, action)
    assert error is None, error
    return events


def _set_pool(state, symbols):
    """Replace the current turn's dice and pool with fixed symbols."""
    turn = state["turn"]
    turn["pool"] = []
    turn["dice"] = []
    turn["next_id"] = 0
    turn["bad_luck"] = 0
    turn["rolled"] = True
    for index, symbol in enumerate(symbols):
        turn["dice"].append({"sym": symbol, "frozen": symbol == "B"})
        instance = {"id": turn["next_id"], "sym": symbol, "src": "die", "card": None, "die": index}
        turn["next_id"] += 1
        turn["pool"].append(instance)
        if symbol == "B":
            turn["bad_luck"] += 1
    state["phase"] = "buy"


def _track_card(state, predicate):
    for index, card_id in enumerate(state["track"]):
        if predicate(CARDS[card_id]):
            return index, card_id
    raise AssertionError("no matching track card")


class CatalogTests(unittest.TestCase):
    def test_card_and_goal_counts(self):
        self.assertEqual(sorted(CARDS), list(range(1, 76)))
        self.assertEqual(sorted(GOALS), list(range(76, 84)))
        self.assertEqual(len(DECK_CARDS["childhood"]), 12)
        self.assertEqual(len(DECK_CARDS["early"]), 26)
        self.assertEqual(len(DECK_CARDS["middle"]), 20)
        self.assertEqual(len(DECK_CARDS["old"]), 17)

    def test_deck_ranges(self):
        ranges = {"childhood": range(1, 13), "early": range(13, 39), "middle": range(39, 59), "old": range(59, 76)}
        for deck, ids in DECK_CARDS.items():
            for card_id in ids:
                self.assertIn(card_id, ranges[deck], f"{card_id} is in the wrong deck")
                self.assertEqual(CARDS[card_id]["deck"], deck)

    def test_card_shape(self):
        for card in CARDS.values():
            self.assertTrue(card["types"])
            self.assertTrue(all(kind in (*STACKS, "event") for kind in card["types"]))
            self.assertTrue(all(symbol in "HKRMLBW" for symbol in card["cost"]))
            self.assertTrue(card["name"]["en"] and card["name"]["zh"])
            if card["types"] == ["event"]:
                self.assertIsNone(card["effect"])
                self.assertIsNotNone(card["event"])
            else:
                self.assertIsNone(card["event"])
                self.assertIsNotNone(card["effect"])
            self.assertEqual(card["deck"] in DECK_CARDS, True)

    def test_rulebook_special_cards(self):
        insurance = [card_id for card_id, card in CARDS.items() if (card.get("event") or {}).get("insurance")]
        self.assertEqual(sorted(insurance), [5, 30])
        self.assertEqual(CARDS[11]["event"]["dice"], 2)
        self.assertEqual(BICYCLE_ID, 12)
        self.assertTrue(CARDS[12]["starting_player"])
        self.assertEqual(CARDS[28]["effect"]["tokens"], ["M", "M", "M", "B"])
        self.assertTrue(CARDS[29]["event"]["old_age_only"])
        self.assertEqual(CARDS[29]["event"]["tokens"], ["M", "M", "M", "M"])
        self.assertTrue(CARDS[35]["effect"]["convert"][0]["once"])
        self.assertTrue(CARDS[36]["effect"]["neighbor_work"])
        self.assertEqual(CARDS[41]["condition"], "has_work")
        self.assertTrue(CARDS[41]["effect"]["no_more_work"])
        self.assertEqual(CARDS[43]["effect"]["tokens"], ["W"])
        self.assertEqual(CARDS[45]["effect"]["convert"][0]["from"], ["B"])
        self.assertEqual(CARDS[46]["effect"]["throws"], 1)
        self.assertTrue(CARDS[53]["effect"]["reroll_badluck"])
        self.assertEqual(CARDS[57]["condition"], "no_work")
        self.assertEqual(CARDS[60]["cost"], ["B", "B"])
        self.assertEqual(CARDS[73]["effect"]["double"], "health")
        self.assertEqual(CARDS[74]["effect"]["double"], "relationship")
        self.assertEqual(CARDS[75]["effect"]["double"], "knowledge")

    def test_goal_kinds(self):
        kinds = {goal["id"]: goal["kind"] for goal in GOALS.values()}
        self.assertEqual(kinds[76], "collector")
        self.assertEqual(kinds[77], "jack_of_all_trades")
        self.assertEqual(kinds[78], "renaissance_man")
        self.assertEqual(kinds[79], "hard_worker")
        self.assertEqual(kinds[80], "sound_mind")
        self.assertEqual(kinds[81], "activist")
        self.assertEqual(kinds[82], "successful_person")
        self.assertEqual(kinds[83], "life_of_the_party")


class SetupTests(unittest.TestCase):
    def test_player_counts(self):
        for count in (2, 3, 4):
            random.seed(1)
            state = CvLifeGame.init_game({}, _players(count))
            self.assertEqual(len(state["track"]), TRACK_SIZE)
            self.assertEqual(len(state["public_goals"]), count - 1)
            self.assertEqual(len(set(state["public_goals"]) | {player["goal"] for player in state["players"].values()}), 2 * count - 1)
            for player_id in state["turn_order"]:
                self.assertEqual(len(state["draft"]["options"][player_id]), 3)

    def test_invalid_player_count(self):
        with self.assertRaises(ValueError):
            CvLifeGame.init_game({}, _players(1))
        with self.assertRaises(ValueError):
            CvLifeGame.init_game({}, _players(5))

    def test_childhood_deck_size(self):
        for count, expected in ((2, 6), (3, 9), (4, 12)):
            random.seed(3)
            state = CvLifeGame.init_game({}, _players(count))
            dealt = [card for options in state["draft"]["options"].values() for card in options]
            self.assertEqual(len(dealt), expected)
            self.assertIn(BICYCLE_ID, dealt)

    def test_draft_result(self):
        state = _new_game(4, seed=11)
        self.assertEqual(state["phase"], "roll")
        self.assertEqual(state["start_player"], state["current_turn"])
        holder = state["start_player"]
        for player_id, player in state["players"].items():
            self.assertEqual(len(player["hand"]), 2 if player_id == holder else 3)
        self.assertIn(BICYCLE_ID, state["players"][holder]["stacks"]["possession"])
        for player_id, player in state["players"].items():
            if player_id != holder:
                self.assertNotIn(BICYCLE_ID, player["stacks"]["possession"])
                self.assertEqual(player["stacks"]["possession"], [])


class TurnTests(unittest.TestCase):
    def test_buying_an_empty_slot_is_rejected_without_changes(self):
        state = _new_game()
        actor = state["current_turn"]
        _set_pool(state, ["M", "M", "M", "M"])
        state["track"][0] = 13
        _act(state, actor, {"type": "buy", "slot": 0})
        before = copy.deepcopy(state)
        events, error = CvLifeGame.apply_action(
            state, actor, {"type": "buy", "step": state["step"], "slot": 0})
        self.assertEqual(error, "no card in that slot")
        self.assertEqual(events, [])
        self.assertEqual(state, before)

    def test_event_card_cannot_be_assigned_a_cv_stack(self):
        for phase, action_type in (("buy", "buy"), ("social", "social_take")):
            with self.subTest(phase=phase):
                state = _new_game()
                actor = state["current_turn"]
                _set_pool(state, ["M"])
                state["phase"] = phase
                state["social"] = {"queue": [actor]} if phase == "social" else None
                state["cleanup"] = {"end_of_round": False} if phase == "social" else None
                state["track"][0] = 30
                before = copy.deepcopy(state)
                events, error = CvLifeGame.apply_action(
                    state, actor, {"type": action_type, "step": state["step"], "slot": 0, "kind": "work"})
                self.assertIsNotNone(error)
                self.assertEqual(events, [])
                self.assertEqual(state, before)

    def test_insurance_played_before_misfortune_protects_the_cv(self):
        for phase in ("roll", "buy"):
            with self.subTest(phase=phase):
                state = _new_game()
                actor = state["current_turn"]
                player = state["players"][actor]
                player["stacks"]["health"] = [17]
                player["hand"] = [5]
                _set_pool(state, ["B", "B", "B", "M"])
                state["phase"] = phase
                _act(state, actor, {"type": "play_hand", "card": 5})
                if phase == "roll":
                    _act(state, actor, {"type": "end_roll"})
                _act(state, actor, {"type": "end_buy"})
                self.assertNotEqual(state["phase"], "misfortune")
                self.assertEqual(player["stacks"]["health"], [17])
                self.assertNotIn(5, player["hand"])

    def test_one_insurance_does_not_cancel_two_misfortunes(self):
        state = _new_game()
        actor = state["current_turn"]
        player = state["players"][actor]
        player["stacks"]["health"] = [17, 34]
        player["hand"] = [5]
        _set_pool(state, ["B"] * 6)
        _act(state, actor, {"type": "play_hand", "card": 5})
        _act(state, actor, {"type": "end_buy"})
        self.assertEqual(state["phase"], "misfortune")
        self.assertEqual(state["turn"]["misfortunes"], 1)
        _act(state, actor, {"type": "discard", "kind": "health"})
        self.assertNotEqual(state["phase"], "misfortune")
        self.assertEqual(player["stacks"]["health"], [17])

    def test_empty_cv_does_not_force_playing_insurance(self):
        state = _new_game()
        actor = state["current_turn"]
        player = state["players"][actor]
        player["stacks"] = {stack: [] for stack in STACKS}
        player["hand"] = [5]
        _set_pool(state, ["B", "B", "B"])
        _act(state, actor, {"type": "end_buy"})
        self.assertNotEqual(state["phase"], "misfortune")
        self.assertEqual(player["hand"], [5])

    def test_once_per_turn_conversion_cannot_convert_multiple_symbols(self):
        for card_id, kind, source, target in ((35, "knowledge", "H", "K"), (45, "health", "B", "M")):
            with self.subTest(card=card_id):
                state = _new_game()
                actor = state["current_turn"]
                state["players"][actor]["stacks"][kind] = [card_id]
                _set_pool(state, [source, source])
                before = copy.deepcopy(state)
                events, error = CvLifeGame.apply_action(state, actor, {
                    "type": "convert", "step": state["step"], "card": card_id,
                    "from": source, "to": target, "count": 2,
                })
                self.assertIsNotNone(error)
                self.assertEqual(events, [])
                self.assertEqual(state, before)
                _act(state, actor, {"type": "convert", "card": card_id, "from": source, "to": target, "count": 1})
                self.assertEqual([item["sym"] for item in state["turn"]["pool"]], [target, source])

    def test_social_assistance_is_recorded_for_its_recipient(self):
        state = _new_game()
        finisher = state["current_turn"]
        recipient = next(player_id for player_id in state["turn_order"] if player_id != finisher)
        state["phase"] = "social"
        state["social"] = {"queue": [recipient, finisher]}
        state["track"][0] = 13
        _act(state, recipient, {"type": "social_take", "slot": 0})
        self.assertEqual(state["round_events"][-1]["player_id"], recipient)
        self.assertIn(state["player_meta"][recipient]["name"], state["log"][-1]["text"])
        self.assertIn(13, state["players"][recipient]["stacks"]["possession"])

    def test_social_assistance_can_be_skipped_when_every_card_is_blocked(self):
        state = _new_game()
        finisher = state["current_turn"]
        recipient = next(player_id for player_id in state["turn_order"] if player_id != finisher)
        state["players"][recipient]["stacks"]["work"] = [28]
        state["players"][recipient]["no_more_work"] = True
        state["phase"] = "social"
        state["social"] = {"queue": [recipient]}
        state["cleanup"] = {"end_of_round": False}
        state["track"] = [57]
        view = CvLifeGame.get_public_view(state, recipient)
        self.assertTrue(all(slot["blocked"] for slot in view["social_slots"]))
        self.assertIn("social_skip", view["legal_actions"])
        _act(state, recipient, {"type": "social_skip"})
        self.assertIsNone(state["social"])
        self.assertEqual(state["phase"], "roll")
        self.assertEqual(len(state["track"]), TRACK_SIZE)

    def test_roll_and_reroll(self):
        state = _new_game(2, seed=5)
        actor = state["current_turn"]
        _act(state, actor, {"type": "roll"})
        turn = state["turn"]
        self.assertEqual(len(turn["dice"]), 4)
        self.assertEqual(turn["throws_left"], 2)
        self.assertEqual(len(turn["pool"]), 4)
        free = [index for index, die in enumerate(turn["dice"]) if not die["frozen"]]
        if free:
            _act(state, actor, {"type": "reroll", "dice": [free[0]]})
            self.assertEqual(turn["throws_left"], 1)
        frozen = [index for index, die in enumerate(turn["dice"]) if die["frozen"]]
        if frozen:
            events, error = CvLifeGame.apply_action(
                state, actor, {"type": "reroll", "step": state["step"], "dice": [frozen[0]]})
            self.assertEqual(error, "bad luck dice are frozen")
        _act(state, actor, {"type": "end_roll"})
        self.assertEqual(state["phase"], "buy")

    def test_buy_pays_cost_and_places_card(self):
        state = _new_game(3, seed=21)
        actor = state["current_turn"]
        slot, card_id = _track_card(state, lambda card: card["types"] != ["event"] and card["cost"] and len(card["types"]) == 1)
        cost = CARDS[card_id]["cost"]
        _set_pool(state, cost + ["M", "M"])
        kind = CARDS[card_id]["types"][0]
        before = len(state["players"][actor]["stacks"][kind])
        _act(state, actor, {"type": "buy", "slot": slot, "kind": kind})
        self.assertIsNone(state["track"][slot])
        self.assertEqual(len(state["turn"]["pool"]), 2)
        self.assertEqual(len(state["players"][actor]["stacks"][kind]), before)
        _act(state, actor, {"type": "end_buy"})
        self.assertEqual(len(state["players"][actor]["stacks"][kind]), before + 1)

    def test_cannot_buy_without_symbols(self):
        state = _new_game(3, seed=22)
        actor = state["current_turn"]
        slot, card_id = _track_card(state, lambda card: len(card["cost"]) >= 2 and len(card["types"]) == 1)
        _set_pool(state, ["H"])
        action = {"type": "buy", "step": state["step"], "slot": slot}
        if CARDS[card_id]["types"][0] in STACKS:
            action["kind"] = CARDS[card_id]["types"][0]
        events, error = CvLifeGame.apply_action(state, actor, action)
        self.assertEqual(error, "you cannot pay this cost")

    def test_two_cards_per_turn(self):
        state = _new_game(3, seed=23)
        actor = state["current_turn"]
        _set_pool(state, ["H", "K", "R", "M", "M", "M", "M", "M"])
        bought = 0
        for info in CvLifeGame.get_public_view(state, actor)["turn"]["slots"]:
            if bought == 2:
                break
            if info["affordable"] and not info["blocked"] and len(info["kinds"]) == 1:
                _act(state, actor, {"type": "buy", "slot": info["slot"], "kind": info["kinds"][0]})
                bought += 1
        if bought == 2:
            remaining = CvLifeGame.get_public_view(state, actor)["turn"]["slots"]
            events, error = CvLifeGame.apply_action(
                state, actor, {"type": "buy", "step": state["step"], "slot": remaining[0]["slot"]})
            self.assertEqual(error, "you already bought two cards this turn")

    def test_three_good_luck_is_free(self):
        state = _new_game(3, seed=24)
        actor = state["current_turn"]
        slot, card_id = _track_card(state, lambda card: card["cost"] and card["types"] != ["event"])
        _set_pool(state, ["L", "L", "L"])
        _act(state, actor, {"type": "buy", "slot": slot, "luck": True})
        self.assertEqual(state["turn"]["pool"], [])
        self.assertIsNone(state["track"][slot])

    def test_discount_reduces_cost(self):
        state = _new_game(3, seed=25)
        actor = state["current_turn"]
        player = state["players"][actor]
        slot, card_id = _track_card(state, lambda card: "K" in card["cost"] and card["types"] != ["event"])
        need = CARDS[card_id]["cost"].count("K")
        player["stacks"]["knowledge"] = [19]
        state["turn"]["discounts"] = ["K"]
        _set_pool(state, ["K"] * (need - 1) + [c for c in CARDS[card_id]["cost"] if c != "K"])
        _act(state, actor, {"type": "buy", "slot": slot, "kind": CARDS[card_id]["types"][0]})
        self.assertIsNone(state["track"][slot])

    def test_work_conditions(self):
        state = _new_game(3, seed=26)
        actor = state["current_turn"]
        player = state["players"][actor]
        state["track"][0] = 41
        _set_pool(state, ["M", "M"])
        events, error = CvLifeGame.apply_action(
            state, actor, {"type": "buy", "step": state["step"], "slot": 0, "kind": "work"})
        self.assertEqual(error, "需要先有工作卡")
        player["stacks"]["work"] = [28]
        _act(state, actor, {"type": "buy", "slot": 0, "kind": "work"})
        self.assertTrue(player["no_more_work"])
        state["track"][1] = 57
        events, error = CvLifeGame.apply_action(
            state, actor, {"type": "buy", "step": state["step"], "slot": 1, "kind": "work"})
        self.assertEqual(error, "已有工作卡，不能取得")

    def test_misfortune_discards_active_card(self):
        state = _new_game(3, seed=27)
        actor = state["current_turn"]
        player = state["players"][actor]
        player["stacks"]["health"] = [17, 34]
        _set_pool(state, ["B", "B", "B", "M"])
        _act(state, actor, {"type": "end_buy"})
        self.assertEqual(state["phase"], "misfortune")
        _act(state, actor, {"type": "discard", "kind": "health"})
        self.assertEqual(player["stacks"]["health"], [17])
        self.assertNotEqual(state["phase"], "misfortune")

    def test_life_insurance_cancels_misfortune(self):
        state = _new_game(3, seed=28)
        actor = state["current_turn"]
        player = state["players"][actor]
        player["stacks"]["health"] = [17]
        player["hand"] = [card for card in player["hand"] if card != 5] + [5]
        _set_pool(state, ["B", "B", "B", "M"])
        _act(state, actor, {"type": "end_buy"})
        self.assertEqual(state["phase"], "misfortune")
        _act(state, actor, {"type": "play_hand", "card": 5})
        self.assertEqual(player["stacks"]["health"], [17])
        self.assertNotIn(5, player["hand"])

    def test_upkeep_paid_or_card_lost(self):
        state = _new_game(3, seed=29)
        actor = state["current_turn"]
        player = state["players"][actor]
        player["stacks"]["relationship"] = [20]
        _set_pool(state, ["M"])
        _act(state, actor, {"type": "end_buy"})
        self.assertEqual(player["stacks"]["relationship"], [20])
        state = _new_game(3, seed=30)
        actor = state["current_turn"]
        player = state["players"][actor]
        player["stacks"]["relationship"] = [18, 20]
        _set_pool(state, ["H"])
        _act(state, actor, {"type": "end_buy"})
        self.assertEqual(player["stacks"]["relationship"], [18])

    def test_tokens_refresh_each_turn(self):
        state = _new_game(2, seed=31)
        actor = state["current_turn"]
        state["players"][actor]["stacks"]["work"] = [42]
        _set_pool(state, ["H"])
        _act(state, actor, {"type": "end_buy"})
        self.assertEqual(state["current_turn"] != actor, True)
        view = CvLifeGame.get_public_view(state, state["current_turn"])
        self.assertEqual(view["players"][0]["tokens"]["M"], 3)

    def test_track_refill_and_round_discard(self):
        state = _new_game(2, seed=32)
        first = state["current_turn"]
        _set_pool(state, ["H"])
        _act(state, first, {"type": "end_buy"})
        self.assertEqual(len([card for card in state["track"] if card is not None]), TRACK_SIZE)
        self.assertEqual(state["phase"], "roll")
        second = state["current_turn"]
        _set_pool(state, ["H"])
        _act(state, second, {"type": "end_buy"})
        self.assertEqual(state["phase"], "round_end")
        for player_id in state["turn_order"]:
            _act(state, player_id, {"type": "next_round"})
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["current_turn"], state["start_player"])

    def test_playing_a_good_luck_childhood_card_adds_good_luck(self):
        state = _new_game(3, seed=71)
        actor = state["current_turn"]
        player = state["players"][actor]
        self.assertEqual(CARDS[6]["event"]["tokens"], ["L"])
        player["hand"] = [6]
        _set_pool(state, ["L", "L"])
        _act(state, actor, {"type": "play_hand", "card": 6})
        self.assertNotIn(6, player["hand"])
        self.assertIn(6, state["turn"]["played"])
        view = CvLifeGame.get_public_view(state, actor)
        self.assertEqual([item["sym"] for item in view["turn"]["pool"]].count("L"), 3)
        self.assertTrue(all(slot["luck"] for slot in view["turn"]["slots"]))


class DiscountTests(unittest.TestCase):
    def test_type_discount_only_helps_matching_stack(self):
        state = _new_game(3, seed=70)
        actor = state["current_turn"]
        state["players"][actor]["stacks"]["knowledge"] = [19]
        state["track"][0] = 40
        state["track"][1] = 37
        _set_pool(state, ["M", "M", "H"])
        slots = CvLifeGame.get_public_view(state, actor)["turn"]["slots"]
        self.assertTrue(slots[0]["affordable"])
        self.assertFalse(slots[1]["affordable"])
        _act(state, actor, {"type": "buy", "slot": 0, "kind": "work"})
        self.assertIsNone(state["track"][0])

    def test_successful_person_goal_is_four_points(self):
        from game.cv_life import GOAL_POINTS

        self.assertEqual(GOAL_POINTS["successful_person"], 4)


class ScoringTests(unittest.TestCase):
    def _scored_state(self):
        state = _new_game(3, seed=40)
        for player_id, player in state["players"].items():
            player["stacks"]["health"] = [17, 34, 46]
            player["stacks"]["knowledge"] = [19, 37]
            player["stacks"]["relationship"] = [18]
            player["stacks"]["work"] = [28]
            player["stacks"]["possession"] = [12, 52]
        state["public_goals"] = [76]
        for player in state["players"].values():
            player["goal"] = 79
        state["decks"]["old"] = []
        state["cleanup"] = {"end_of_round": True}
        from game.cv_life import _finish_game
        _finish_game(state)
        return state

    def test_final_scores_and_public_goal(self):
        state = self._scored_state()
        self.assertTrue(state["game_over"] is False)
        self.assertEqual(state["phase"], "game_over")
        row = state["final_results"][0]
        self.assertEqual(row["sets"]["health"], 6)
        self.assertEqual(row["sets"]["knowledge"], 3)
        self.assertEqual(row["sets"]["relationship"], 1)
        self.assertEqual(row["possession_points"], 4)
        self.assertEqual(row["personal_goal"], 3)
        self.assertEqual(row["public_points"], 2)
        self.assertEqual(row["total"], 6 + 3 + 1 + 4 + 3 + 2)

    def test_tie_break_prefers_smaller_cv(self):
        state = self._scored_state()
        rows = {row["player_id"]: row for row in state["final_results"]}
        self.assertEqual(rows["p0"]["total"], rows["p1"]["total"])
        self.assertEqual(rows["p0"]["cv_count"], rows["p1"]["cv_count"])
        self.assertEqual(state["winner"], ["p0", "p1", "p2"])
        state["players"]["p2"]["stacks"]["health"] = []
        from game.cv_life import _finish_game
        state["public_goals"] = []
        _finish_game(state)
        rows = {row["player_id"]: row for row in state["final_results"]}
        self.assertLess(rows["p2"]["total"], rows["p0"]["total"])

    def test_double_card_counts_once_more(self):
        state = _new_game(2, seed=41)
        player = state["players"][state["current_turn"]]
        player["stacks"]["knowledge"] = [19, 37, 44, 53, 75]
        player["goal"] = 80
        from game.cv_life import _score_player
        row = _score_player(state, state["current_turn"])
        self.assertEqual(row["sets"]["knowledge"], 21)


class ViewTests(unittest.TestCase):
    def test_pending_and_played_cards_remain_public(self):
        state = _new_game()
        actor = state["current_turn"]
        state["players"][actor]["hand"] = [6]
        state["track"][0] = 13
        _set_pool(state, ["M", "M"])
        _act(state, actor, {"type": "play_hand", "card": 6})
        _act(state, actor, {"type": "buy", "slot": 0})
        for viewer in [*state["turn_order"], "spectator"]:
            with self.subTest(viewer=viewer):
                view = CvLifeGame.get_public_view(state, viewer)
                self.assertIn(6, view["cards"])
                self.assertIn(13, view["cards"])
                self.assertEqual(view["turn"]["played"], [6])
                self.assertEqual(view["turn"]["bought"][0]["card"], 13)

    def test_lost_and_used_cards_remain_visible_in_round_summaries(self):
        state = _new_game()
        actor = state["current_turn"]
        state["players"][actor]["stacks"]["health"] = [17]
        state["players"][actor]["hand"] = []
        state["track"][0] = 30
        _set_pool(state, ["M", "B", "B", "B"])
        _act(state, actor, {"type": "buy", "slot": 0})
        _act(state, actor, {"type": "play_hand", "card": 30})
        _act(state, actor, {"type": "end_buy"})
        view = CvLifeGame.get_public_view(state, actor)
        self.assertIn(30, view["cards"])
        while state["phase"] == "roll":
            next_actor = state["current_turn"]
            _set_pool(state, ["H"])
            _act(state, next_actor, {"type": "end_buy"})
        self.assertEqual(state["phase"], "round_end")
        for player_id in state["turn_order"]:
            _act(state, player_id, {"type": "next_round"})
        _set_pool(state, ["B", "B", "B"])
        _act(state, actor, {"type": "end_buy"})
        _act(state, actor, {"type": "discard", "kind": "health"})
        self.assertIn(17, CvLifeGame.get_public_view(state, "spectator")["cards"])
        self.assertIn(30, CvLifeGame.get_public_view(state, "spectator")["cards"])

    def test_public_turn_does_not_reveal_private_childhood_cards_or_goals(self):
        state = _new_game()
        actor = state["current_turn"]
        other = next(player_id for player_id in state["turn_order"] if player_id != actor)
        for player in state["players"].values():
            player["hand"] = []
        state["players"][actor]["hand"] = [1]
        state["players"][other]["hand"] = [2]
        for viewer in (actor, other, "spectator"):
            with self.subTest(viewer=viewer):
                view = CvLifeGame.get_public_view(state, viewer)
                for owner, card_id in ((actor, 1), (other, 2)):
                    self.assertEqual(card_id in view["cards"], viewer == owner)
                    self.assertEqual(state["players"][owner]["goal"] in view["goals"], viewer == owner)
                self.assertEqual(view["hand"], state["players"].get(viewer, {}).get("hand", []))
                if viewer != actor:
                    self.assertEqual(view["turn"]["hand_info"], [])

    def test_turn_details_describe_the_actor_not_the_viewer(self):
        state = _new_game()
        actor = state["current_turn"]
        other = next(player_id for player_id in state["turn_order"] if player_id != actor)
        state["players"][actor]["stacks"]["knowledge"] = [19]
        state["players"][other]["stacks"]["health"] = [17]
        _set_pool(state, ["H", "M"])
        actor_view = CvLifeGame.get_public_view(state, actor)
        for viewer in (other, "spectator"):
            with self.subTest(viewer=viewer):
                view = CvLifeGame.get_public_view(state, viewer)
                self.assertIn("turn", view)
                self.assertEqual(view["turn"]["discounts"], actor_view["turn"]["discounts"])
                self.assertEqual(view["turn"]["slots"], actor_view["turn"]["slots"])
                self.assertEqual(view["turn"]["hand_info"], [])
                self.assertEqual(view["legal_actions"], [])

    def test_roll_view_includes_costs_and_psychotherapy_availability(self):
        state = _new_game()
        actor = state["current_turn"]
        state["players"][actor]["stacks"]["knowledge"] = [53]
        view = CvLifeGame.get_public_view(state, actor)
        self.assertEqual(len(view["turn"]["slots"]), TRACK_SIZE)
        self.assertTrue(view["turn"]["can_reroll_badluck"])
        state["turn"]["psychotherapy"] = True
        self.assertFalse(CvLifeGame.get_public_view(state, actor)["turn"]["can_reroll_badluck"])

    def test_hidden_information(self):
        state = _new_game(3, seed=50)
        viewer = state["turn_order"][0]
        view = CvLifeGame.get_public_view(state, viewer)
        for player in view["players"]:
            if player["player_id"] != viewer:
                self.assertIsNone(player["goal"])
                self.assertIsNone(player["draft_options"])
        self.assertEqual(view["goal"], state["players"][viewer]["goal"])
        self.assertNotIn("hand", view["players"][1])
        self.assertEqual(view["players"][1]["hand_count"], len(state["players"][state["turn_order"][1]]["hand"]))

    def test_serialisation_round_trip(self):
        state = _new_game(3, seed=51)
        restored = CvLifeGame.deserialize(CvLifeGame.serialize(state))
        self.assertEqual(restored, state)


class SchemaTests(unittest.TestCase):
    def test_actions_require_their_payload_fields(self):
        validator = Draft7Validator(ACTION_SCHEMA)
        actions = [
            {"type": "draft_pick", "card": 1},
            {"type": "play_hand", "card": 5},
            {"type": "reroll", "dice": [0]},
            {"type": "buy", "slot": 0},
            {"type": "social_take", "slot": 0},
            {"type": "discard", "kind": "health"},
            {"type": "convert", "card": 35, "from": "H", "to": "K", "count": 1},
            {"type": "neighbor_symbol", "neighbor": "p1", "symbol": "M"},
        ]
        for action in actions:
            self.assertTrue(validator.is_valid({**action, "step": 0}))
            for field in set(action) - {"type"}:
                with self.subTest(action=action["type"], missing=field):
                    malformed = {key: value for key, value in action.items() if key != field}
                    self.assertFalse(validator.is_valid({**malformed, "step": 0}))
                    state = _new_game()
                    before = copy.deepcopy(state)
                    events, error = CvLifeGame.apply_action(
                        state, state["current_turn"], {**malformed, "step": state["step"]})
                    self.assertEqual(error, "invalid action schema")
                    self.assertEqual(events, [])
                    self.assertEqual(state, before)

    def test_non_integer_indices_are_rejected_without_changes(self):
        for action in ({"type": "buy", "slot": 0.0}, {"type": "reroll", "dice": [0.0]}):
            with self.subTest(action=action):
                state = _new_game()
                actor = state["current_turn"]
                _set_pool(state, ["M", "M"])
                state["phase"] = "buy" if action["type"] == "buy" else "roll"
                before = copy.deepcopy(state)
                events, error = CvLifeGame.apply_action(state, actor, {**action, "step": state["step"]})
                self.assertIsNotNone(error)
                self.assertEqual(events, [])
                self.assertEqual(state, before)

    def test_action_schema_rejects_unknown_fields(self):
        validator = Draft7Validator(ACTION_SCHEMA)
        self.assertTrue(validator.is_valid({"type": "roll", "step": 1}))
        self.assertFalse(validator.is_valid({"type": "roll", "step": 1, "extra": 1}))
        self.assertFalse(validator.is_valid({"type": "nope", "step": 1}))

    def test_stale_step_is_rejected(self):
        state = _new_game(2, seed=60)
        events, error = CvLifeGame.apply_action(state, state["current_turn"], {"type": "roll", "step": 99})
        self.assertEqual(error, "stale step")

    def test_action_unavailable_for_other_player(self):
        state = _new_game(3, seed=61)
        other = next(player_id for player_id in state["turn_order"] if player_id != state["current_turn"])
        events, error = CvLifeGame.apply_action(state, other, {"type": "roll", "step": state["step"]})
        self.assertEqual(error, "action unavailable")


class BotTests(unittest.TestCase):
    def test_bot_keeps_dice_needed_by_the_track(self):
        state = _new_game()
        actor = state["current_turn"]
        state["track"] = [13]
        _set_pool(state, ["M", "H", "K", "R"])
        state["phase"] = "roll"
        state["turn"]["throws_left"] = 2
        action = CvLifeGame.bot_move(state, actor)
        self.assertEqual(action["type"], "reroll")
        self.assertEqual(action["dice"], [1, 2, 3])

    def test_bot_uses_psychotherapy_to_reroll_bad_luck(self):
        for therapy_used in (False, True):
            with self.subTest(used=therapy_used):
                state = _new_game()
                actor = state["current_turn"]
                state["players"][actor]["stacks"]["knowledge"] = [53]
                state["track"] = [14]
                _set_pool(state, ["B", "B", "M", "H"])
                state["phase"] = "roll"
                state["turn"]["throws_left"] = 2
                state["turn"]["psychotherapy"] = therapy_used
                action = CvLifeGame.bot_move(state, actor)
                self.assertEqual(action["type"], "reroll")
                self.assertEqual(action["dice"], [3] if therapy_used else [0, 1, 3])

    def test_bot_games_finish(self):
        for count in (2, 3, 4):
            with self.subTest(players=count):
                random.seed(100 + count)
                state = CvLifeGame.init_game({}, _players(count))
                steps = 0
                while state["phase"] != "game_over" or not state["game_over"]:
                    steps += 1
                    self.assertLess(steps, 6000)
                    actor = next((player_id for player_id in state["turn_order"]
                                  if CvLifeGame.get_legal_actions(state, player_id)), None)
                    self.assertIsNotNone(actor, "no player has a legal action")
                    action = CvLifeGame.bot_move(state, actor)
                    self.assertIsNotNone(action, f"bot returned nothing in phase {state['phase']}")
                    action = dict(action)
                    action["step"] = state["step"]
                    events, error = CvLifeGame.apply_action(state, actor, action)
                    self.assertIsNone(error, f"{state['phase']} {action} -> {error}")
                rows = state["final_results"]
                self.assertEqual(len(rows), count)
                self.assertEqual(rows[0]["rank"], 1)
                self.assertTrue(state["winner"])
                for row in rows:
                    self.assertEqual(row["total"], row["set_points"] + row["possession_points"]
                                     + row["personal_goal"] + row["public_points"])


if __name__ == "__main__":
    unittest.main()
