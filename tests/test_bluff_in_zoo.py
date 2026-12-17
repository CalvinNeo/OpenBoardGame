"""Rules, privacy, lifecycle and bot tests for Bluff in Zoo (动物园吹牛)."""
import copy
import itertools
import random
import unittest
from collections import Counter

from game import BluffInZooGame, get_game
from game.ai_metadata import STRATEGIC_AI_GAME_IDS
from game.bluff_in_zoo import ANIMAL_IDS, claim_limits, score_pile
from game.tags import GAME_TAG_IDS


_IDS = itertools.count(1)


def players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index} for index in range(count)]


def card(kind, animal=None, quantity=0):
    return {"id": f"test-{next(_IDS)}", "kind": kind, "animal": animal, "quantity": quantity}


def pile_entry(owner, kind, animal=None, quantity=0, source="hand"):
    return {"card": card(kind, animal, quantity), "player_id": owner, "source": source}


def random_action(state, player_id):
    """A legal but uninformed action, used as the bot benchmark opponent."""
    legal = BluffInZooGame.get_legal_actions(state, player_id)
    kind = random.choice(legal)
    revision = state["revision"]
    if kind in ("continue", "confirm", "draw", "catch"):
        return {"type": kind, "revision": revision}
    if kind == "play":
        base = {"type": "play", "revision": revision, "card": random.choice(state["players"][player_id]["hand"])["id"]}
    elif kind == "play_drawn":
        base = {"type": "play_drawn", "revision": revision}
    else:
        base = {"type": "bluff", "revision": revision}
    limits = claim_limits(state, 0 if kind == "bluff" else 1)
    last = state["last_claim"]
    quantity = random.randint(limits["min"], max(limits["min"], min(limits["max"], limits["min"] + 2)))
    animals = ANIMAL_IDS if (limits["first"] or last is None or quantity > last["quantity"]) else limits["same_quantity_animals"]
    return {**base, "quantity": quantity, "animal": random.choice(animals)}


class BluffInZooTestCase(unittest.TestCase):
    def setUp(self):
        self.random_state = random.getstate()
        random.seed(233)
        self.addCleanup(random.setstate, self.random_state)

    def make_game(self, count=4, mode="full", penalty_limit=30, seed=None):
        config = {"mode": mode, "penalty_limit": penalty_limit}
        if seed is not None:
            config["seed"] = seed
        return BluffInZooGame.init_game(config, players(count))

    def act(self, state, actor, action_type, **fields):
        events, error = BluffInZooGame.apply_action(state, actor, {
            "type": action_type, "revision": state["revision"], **fields
        })
        self.assertIsNone(error)
        self.assertEqual(events, [])

    def reject(self, state, actor, action):
        before = copy.deepcopy(state)
        _, error = BluffInZooGame.apply_action(state, actor, action)
        self.assertIsNotNone(error)
        self.assertEqual(state, before)

    def open_round(self, state, animal="mouse"):
        """The starting player plays a hand card and opens the bidding with 1 animal."""
        actor = state["active_player"]
        hand_card = state["players"][actor]["hand"][0]
        self.act(state, actor, "play", card=hand_card["id"], quantity=1, animal=animal)
        return actor

    def resolve(self, state, catcher):
        self.act(state, catcher, "catch")
        return state["last_result"]

    def everyone(self, state, action_type):
        for player_id in state["turn_order"]:
            self.act(state, player_id, action_type)


class DeckAndSetupTests(BluffInZooTestCase):
    def all_cards(self, state):
        return list(state["deck"]) + [entry for player in state["players"].values() for entry in player["hand"]]

    def test_deck_composition_and_opaque_ids(self):
        full = self.make_game(4, "full", seed=1)
        cards = self.all_cards(full)
        self.assertEqual(len(cards), 107)
        self.assertEqual(len({entry["id"] for entry in cards}), 107)
        kinds = Counter(entry["kind"] for entry in cards)
        self.assertEqual(kinds, Counter(animal=75, wild=12, all_one=6, all_kind=6, ban=8))
        for entry in cards:
            lowered = entry["id"].lower()
            self.assertFalse(any(token in lowered for token in ("animal", "wild", "ban", "all_one", "all_kind")))
            self.assertFalse(entry["animal"] and entry["animal"] in lowered)
        basic = self.make_game(4, "basic", seed=1)
        basic_cards = self.all_cards(basic)
        self.assertEqual(len(basic_cards), 87)
        self.assertEqual(Counter(entry["kind"] for entry in basic_cards), Counter(animal=75, wild=12))

    def test_hands_start_player_and_config(self):
        for count in range(2, 7):
            state = self.make_game(count, seed=count)
            self.assertEqual(len(state["turn_order"]), count)
            self.assertTrue(all(len(player["hand"]) == 5 for player in state["players"].values()))
            self.assertIn(state["start_player"], state["turn_order"])
            self.assertEqual(state["active_player"], state["start_player"])
            self.assertTrue(state["first_turn"])
            self.assertEqual(state["config"], {"mode": "full", "penalty_limit": 30})
            self.assertEqual(state["seed"], count)
        self.assertEqual(self.make_game(3, "basic", 20)["config"], {"mode": "basic", "penalty_limit": 20})

    def test_rejects_bad_config_and_player_counts(self):
        with self.assertRaises(ValueError):
            BluffInZooGame.init_game({"mode": "weird"}, players(3))
        with self.assertRaises(ValueError):
            BluffInZooGame.init_game({"penalty_limit": 25}, players(3))
        with self.assertRaises(ValueError):
            BluffInZooGame.init_game({"unknown": 1}, players(3))
        for count in (1, 7):
            with self.assertRaises(ValueError):
                BluffInZooGame.init_game({}, players(count))
        with self.assertRaises(ValueError):
            BluffInZooGame.init_game({}, players(2) + [{"player_id": "p0", "name": "Dup", "seat": 2}])

    def test_registration_tags_and_ai_metadata(self):
        definition = get_game("bluff_in_zoo")
        self.assertIsNotNone(definition)
        self.assertIs(definition.module, BluffInZooGame)
        self.assertEqual(definition.min_players, 2)
        self.assertEqual(definition.max_players, 6)
        self.assertEqual(definition.turn_mode, "turn")
        self.assertEqual(GAME_TAG_IDS["bluff_in_zoo"], ("filler", "bluffing"))
        self.assertIn("bluff_in_zoo", STRATEGIC_AI_GAME_IDS)


class ScorePileTests(unittest.TestCase):
    def test_designer_examples(self):
        two_mice = [card("animal", "mouse", 1), card("animal", "mouse", 1)]
        self.assertEqual(score_pile(two_mice, "mouse")["count"], 2)
        six = [card("animal", "mouse", 2), card("animal", "mouse", 3), card("wild", None, 1)]
        self.assertEqual(score_pile(six, "mouse")["count"], 6)

    def test_only_the_claimed_animal_and_wilds_count(self):
        cards = [card("animal", "mouse", 2), card("animal", "lion", 3), card("wild", None, 2)]
        self.assertEqual(score_pile(cards, "mouse")["count"], 4)
        self.assertEqual(score_pile(cards, "lion")["count"], 5)
        self.assertEqual(score_pile(cards, "fox")["count"], 2)

    def test_function_cards_and_duplicates(self):
        base = [card("animal", "mouse", 3), card("animal", "lion", 2)]
        all_one = score_pile(base + [card("all_one")], "mouse")
        self.assertEqual((all_one["count"], all_one["all_one"]), (1, True))
        self.assertEqual(score_pile(base + [card("all_one"), card("all_one")], "mouse")["count"], 1)
        all_kind = score_pile(base + [card("all_kind")], "mouse")
        self.assertEqual((all_kind["count"], all_kind["all_kind"]), (5, True))
        both = score_pile(base + [card("all_one"), card("all_kind")], "mouse")
        self.assertEqual(both["count"], 2)
        self.assertTrue(both["all_one"] and both["all_kind"])

    def test_ban_cards_switch_functions_by_parity(self):
        base = [card("animal", "mouse", 3), card("animal", "lion", 2), card("all_kind")]
        odd = score_pile(base + [card("ban")], "mouse")
        self.assertTrue(odd["functions_blocked"])
        self.assertEqual((odd["count"], odd["all_kind"]), (3, False))
        even = score_pile(base + [card("ban"), card("ban")], "mouse")
        self.assertFalse(even["functions_blocked"])
        self.assertEqual((even["count"], even["all_kind"]), (5, True))

    def test_breakdown_notes_every_card(self):
        cards = [card("animal", "mouse", 2), card("animal", "fox", 1), card("wild", None, 1),
                 card("all_kind"), card("all_kind"), card("ban")]
        blocked = score_pile(cards, "mouse")
        self.assertEqual([entry["note"] for entry in blocked["breakdown"]],
                         ["match", "other", "wild", "function_blocked", "function_blocked", "ban_effective"])
        self.assertEqual([entry["counted"] for entry in blocked["breakdown"]], [2, 0, 1, 0, 0, 0])
        self.assertEqual(blocked["count"], 3)
        live = score_pile(cards + [card("ban")], "mouse")
        self.assertEqual([entry["note"] for entry in live["breakdown"]],
                         ["match", "converted", "wild", "function_active", "function_duplicate", "ban_cancelled", "ban_cancelled"])
        self.assertEqual([entry["counted"] for entry in live["breakdown"]], [2, 1, 1, 0, 0, 0, 0])
        self.assertEqual(live["count"], 4)


class ClaimRuleTests(BluffInZooTestCase):
    def test_first_claim_must_be_one(self):
        state = self.make_game(3, seed=4)
        limits = claim_limits(state, 1)
        self.assertEqual((limits["first"], limits["min"], limits["max"]), (True, 1, 1))
        actor = state["active_player"]
        hand_card = state["players"][actor]["hand"][0]
        self.reject(state, actor, {"type": "play", "revision": state["revision"], "card": hand_card["id"], "quantity": 2, "animal": "mouse"})

    def test_same_quantity_needs_a_bigger_animal(self):
        state = self.make_game(3, seed=5)
        first = self.open_round(state, "fox")
        limits = claim_limits(state, 1)
        self.assertEqual((limits["min"], limits["max"], limits["previous_quantity"]), (1, 6, 1))
        self.assertEqual(limits["same_quantity_animals"], ["lion", "elephant"])
        second = state["active_player"]
        self.assertNotEqual(second, first)
        hand_card = state["players"][second]["hand"][0]
        for animal in ("mouse", "fox"):
            self.reject(state, second, {"type": "play", "revision": state["revision"], "card": hand_card["id"], "quantity": 1, "animal": animal})
        self.act(state, second, "play", card=hand_card["id"], quantity=1, animal="lion")
        third = state["active_player"]
        limits = claim_limits(state, 1)
        self.assertEqual((limits["min"], limits["same_quantity_animals"]), (1, ["elephant"]))
        hand_card = state["players"][third]["hand"][0]
        self.reject(state, third, {"type": "play", "revision": state["revision"], "card": hand_card["id"], "quantity": 1, "animal": "lion"})
        self.act(state, third, "play", card=hand_card["id"], quantity=2, animal="mouse")

    def test_cap_follows_the_pile_and_can_force_a_call(self):
        state = self.make_game(3, seed=6)
        state["pile"] = [pile_entry("p0", "animal", "elephant", 3)]
        state["last_claim"] = {"player_id": "p0", "quantity": 3, "animal": "elephant"}
        state["first_turn"] = False
        state["active_player"] = "p1"
        limits = claim_limits(state, 0)
        self.assertEqual((limits["min"], limits["max"], limits["can_raise"]), (4, 3, False))
        self.assertEqual(claim_limits(state, 1)["max"], 6)
        self.assertNotIn("bluff", BluffInZooGame.get_legal_actions(state, "p1"))
        self.assertIn("catch", BluffInZooGame.get_legal_actions(state, "p1"))
        self.reject(state, "p1", {"type": "bluff", "revision": state["revision"], "quantity": 4, "animal": "mouse"})


class ActionTests(BluffInZooTestCase):
    def test_play_moves_the_card_and_records_the_claim(self):
        state = self.make_game(3, seed=7)
        actor = state["active_player"]
        hand_card = state["players"][actor]["hand"][0]
        self.act(state, actor, "play", card=hand_card["id"], quantity=1, animal="mouse")
        self.assertEqual(len(state["players"][actor]["hand"]), 4)
        self.assertEqual(state["pile"], [{"card": hand_card, "player_id": actor, "source": "hand"}])
        self.assertEqual(state["last_claim"], {"player_id": actor, "quantity": 1, "animal": "mouse"})
        self.assertEqual(state["claims"][0]["source"], "hand")
        self.assertEqual(BluffInZooGame.get_public_view(state, actor)["slot_claims"], ["mouse"])
        self.assertFalse(state["first_turn"])
        self.assertNotEqual(state["active_player"], actor)

    def test_draw_then_play_drawn_is_mandatory_and_private(self):
        state = self.make_game(3, seed=8)
        actor = self.open_round(state)
        drawer = state["active_player"]
        self.act(state, drawer, "draw")
        self.assertEqual(BluffInZooGame.get_legal_actions(state, drawer), ["play_drawn"])
        self.assertEqual(BluffInZooGame.get_legal_actions(state, actor), [])
        drawn = state["drawn"]["card"]
        for viewer in state["turn_order"]:
            view = BluffInZooGame.get_public_view(state, viewer)
            self.assertEqual(view["drawn"], drawn if viewer == drawer else None)
            self.assertEqual(view["drawn_player"], drawer)
        self.reject(state, drawer, {"type": "draw", "revision": state["revision"]})
        self.act(state, drawer, "play_drawn", quantity=2, animal="rabbit")
        self.assertIsNone(state["drawn"])
        self.assertEqual(state["pile"][-1]["source"], "deck")
        self.assertEqual(state["last_claim"]["quantity"], 2)

    def test_bluff_adds_no_card(self):
        state = self.make_game(3, seed=9)
        self.open_round(state)
        bluffer = state["active_player"]
        pile_size = len(state["pile"])
        self.act(state, bluffer, "bluff", quantity=3, animal="mouse")
        self.assertEqual(len(state["pile"]), pile_size)
        self.assertEqual(state["claims"][-1]["source"], "none")
        view = BluffInZooGame.get_public_view(state, "p0")
        self.assertEqual(len(view["slot_claims"]), len(view["pile"]))

    def test_rejects_unknown_card_bad_fields_and_stale_revision(self):
        state = self.make_game(3, seed=10)
        actor = state["active_player"]
        self.reject(state, actor, {"type": "play", "revision": state["revision"], "card": "nope", "quantity": 1, "animal": "mouse"})
        hand_card = state["players"][actor]["hand"][0]
        self.reject(state, actor, {"type": "play", "revision": state["revision"], "card": hand_card["id"], "quantity": 1})
        self.reject(state, actor, {"type": "play", "revision": state["revision"], "card": hand_card["id"], "quantity": 1, "animal": "mouse", "extra": True})
        self.reject(state, actor, {"type": "catch", "revision": state["revision"]})
        self.reject(state, "p0" if actor != "p0" else "p1", {"type": "play", "revision": state["revision"], "card": state["players"]["p0" if actor != "p0" else "p1"]["hand"][0]["id"], "quantity": 1, "animal": "mouse"})
        self.act(state, actor, "play", card=hand_card["id"], quantity=1, animal="mouse")
        self.reject(state, actor, {"type": "play", "revision": state["revision"] - 1, "card": state["players"][actor]["hand"][0]["id"], "quantity": 2, "animal": "mouse"})
        self.reject(state, actor, {"type": "not_an_action", "revision": state["revision"]})

    def test_catch_broken_bluff_gives_the_pile_to_the_bluffer(self):
        state = self.make_game(3, seed=11)
        state["pile"] = [
            pile_entry("p0", "animal", "mouse", 2),
            pile_entry("p1", "wild", None, 1, "deck"),
            pile_entry("p2", "animal", "lion", 3),
        ]
        state["claims"] = [
            {"player_id": "p0", "quantity": 2, "animal": "mouse", "source": "hand"},
            {"player_id": "p1", "quantity": 3, "animal": "mouse", "source": "deck"},
            {"player_id": "p2", "quantity": 4, "animal": "mouse", "source": "hand"},
        ]
        state["last_claim"] = {"player_id": "p2", "quantity": 4, "animal": "mouse"}
        state["first_turn"] = False
        state["active_player"] = "p0"
        result = self.resolve(state, "p0")
        self.assertTrue(result["bluff_broken"])
        self.assertEqual(result["count"], 3)
        self.assertEqual(result["loser"], "p2")
        self.assertEqual(result["taken"], 3)
        self.assertEqual(len(state["players"]["p2"]["penalties"]), 3)
        self.assertEqual(state["players"]["p0"]["penalties"], [])
        self.assertEqual(state["phase"], "review")
        self.assertEqual(state["pile"], [])
        self.assertEqual([entry["counted"] for entry in result["cards"]], [2, 1, 0])

    def test_catch_on_a_true_claim_gives_the_pile_to_the_caller(self):
        state = self.make_game(3, seed=12)
        state["pile"] = [pile_entry("p0", "animal", "fox", 3), pile_entry("p1", "wild", None, 2)]
        state["claims"] = [
            {"player_id": "p0", "quantity": 3, "animal": "fox", "source": "hand"},
            {"player_id": "p1", "quantity": 5, "animal": "fox", "source": "hand"},
        ]
        state["last_claim"] = {"player_id": "p1", "quantity": 5, "animal": "fox"}
        state["first_turn"] = False
        state["active_player"] = "p2"
        result = self.resolve(state, "p2")
        self.assertFalse(result["bluff_broken"])
        self.assertEqual(result["count"], 5)
        self.assertEqual(result["loser"], "p2")
        self.assertEqual(len(state["players"]["p2"]["penalties"]), 2)


class RoundFlowTests(BluffInZooTestCase):
    def test_review_pause_requires_every_player_then_refills_and_rotates(self):
        state = self.make_game(4, seed=13)
        start = state["start_player"]
        self.open_round(state)
        catcher = state["active_player"]
        self.resolve(state, catcher)
        self.assertEqual(state["phase"], "review")
        for player_id in state["turn_order"]:
            self.assertEqual(BluffInZooGame.get_legal_actions(state, player_id), ["continue"])
        order = state["turn_order"]
        for player_id in order[:-1]:
            self.act(state, player_id, "continue")
            self.assertEqual(state["phase"], "review")
        self.act(state, order[-1], "continue")
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["start_player"], order[(order.index(start) + 1) % len(order)])
        self.assertEqual(state["active_player"], state["start_player"])
        self.assertTrue(state["first_turn"])
        self.assertTrue(all(len(player["hand"]) == 5 for player in state["players"].values()))
        self.assertEqual(state["ready"], [])
        view = BluffInZooGame.get_public_view(state, order[0])
        self.assertTrue(all(player["ready"] is False for player in view["players"]))

    def test_review_confirmation_tolerates_a_moving_revision(self):
        state = self.make_game(3, seed=14)
        self.open_round(state)
        self.resolve(state, state["active_player"])
        stale = state["revision"]
        self.act(state, state["turn_order"][0], "continue")
        _, error = BluffInZooGame.apply_action(state, state["turn_order"][1], {"type": "continue", "revision": stale})
        self.assertIsNone(error)
        _, old_error = BluffInZooGame.apply_action(state, state["turn_order"][2], {"type": "continue", "revision": 0})
        self.assertIsNotNone(old_error)


class GameEndTests(BluffInZooTestCase):
    def force_penalty_limit(self, state, player_id):
        """Make ``player_id`` overstate a sighting so the call hands them the pile."""
        limit = state["config"]["penalty_limit"]
        state["players"][player_id]["penalties"] = [card("animal", "mouse", 1) for _ in range(limit - 1)]
        state["pile"] = [pile_entry(player_id, "animal", "lion", 1)]
        state["claims"] = [{"player_id": player_id, "quantity": 2, "animal": "mouse", "source": "hand"}]
        state["last_claim"] = {"player_id": player_id, "quantity": 2, "animal": "mouse"}
        state["first_turn"] = False
        catcher = next(pid for pid in state["turn_order"] if pid != player_id)
        state["active_player"] = catcher
        result = self.resolve(state, catcher)
        self.assertEqual((result["bluff_broken"], result["loser"]), (True, player_id))
        self.assertEqual(len(state["players"][player_id]["penalties"]), limit)

    def test_penalty_limit_ends_after_review_and_everyone_confirms(self):
        state = self.make_game(3, "full", 20, seed=15)
        self.force_penalty_limit(state, "p0")
        self.assertEqual(state["end_reason"], "penalty_limit")
        self.assertEqual(state["phase"], "review")
        self.everyone(state, "continue")
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(BluffInZooGame.get_legal_actions(state, "p0"), ["confirm"])
        self.assertFalse(state["game_over"])
        for player_id in state["turn_order"][:-1]:
            self.act(state, player_id, "confirm")
            self.assertFalse(state["game_over"])
        self.act(state, state["turn_order"][-1], "confirm")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(state["winners"], [pid for pid in state["turn_order"] if pid != "p0"])
        self.assertEqual(BluffInZooGame.get_legal_actions(state, "p0"), [])

    def test_deck_exhaustion_ends_the_game(self):
        state = self.make_game(4, "basic", 30, seed=16)
        state["deck"] = []
        self.open_round(state)
        self.resolve(state, state["active_player"])
        self.assertEqual(state["end_reason"], "deck_exhausted")
        self.everyone(state, "continue")
        self.assertEqual(state["phase"], "final_review")
        view = BluffInZooGame.get_public_view(state, "p0")
        self.assertEqual(view["end_reason"], "deck_exhausted")
        self.assertEqual(state["winners"], [pid for pid in state["turn_order"] if not state["players"][pid]["penalties"]])

    def test_exact_refill_does_not_end_the_game(self):
        state = self.make_game(4, "basic", 30, seed=23)
        state["deck"] = state["deck"][:1]
        self.open_round(state)
        self.resolve(state, state["active_player"])
        self.assertIsNone(state["end_reason"])
        self.everyone(state, "continue")
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["deck"], [])
        self.assertTrue(all(len(player["hand"]) == 5 for player in state["players"].values()))

    def test_winners_are_the_players_with_fewest_penalties(self):
        state = self.make_game(4, "full", 20, seed=17)
        state["players"]["p0"]["penalties"] = [card("animal", "mouse", 1) for _ in range(3)]
        state["players"]["p1"]["penalties"] = [card("animal", "mouse", 1) for _ in range(3)]
        state["players"]["p2"]["penalties"] = [card("animal", "mouse", 1) for _ in range(9)]
        self.force_penalty_limit(state, "p3")
        self.everyone(state, "continue")
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["winners"], ["p0", "p1"])
        self.assertEqual(state["most_honest"], ["p3"])


class PrivacyTests(BluffInZooTestCase):
    def test_public_view_only_reveals_the_viewer_cards(self):
        state = self.make_game(4, "full", 30, seed=18)
        first = self.open_round(state)
        drawer = state["active_player"]
        self.act(state, drawer, "draw")
        state["players"]["p0"]["penalties"] = [card("animal", "fox", 1)]
        for viewer in state["turn_order"]:
            view = BluffInZooGame.get_public_view(state, viewer)
            self.assertEqual(view["you"], viewer)
            self.assertEqual(view["hand"], state["players"][viewer]["hand"])
            self.assertEqual(len(view["hand"]), len(state["players"][viewer]["hand"]))
            own_entries = [entry for entry in view["pile"] if entry["player_id"] == viewer]
            other_entries = [entry for entry in view["pile"] if entry["player_id"] != viewer]
            self.assertTrue(all(entry["card"] is not None for entry in own_entries))
            self.assertTrue(all(entry["card"] is None for entry in other_entries))
            self.assertEqual([entry["card"] for entry in view["pile_known"]], [entry["card"] for entry in own_entries])
            if viewer == drawer:
                self.assertIsNotNone(view["drawn"])
            else:
                self.assertIsNone(view["drawn"])
            me = next(entry for entry in view["players"] if entry["player_id"] == viewer)
            self.assertEqual(me["penalty_count"], len(state["players"][viewer]["penalties"]))
            self.assertNotIn("penalties", me)
            self.assertNotIn("seed", view)
            self.assertNotIn("deck", view)
            self.assertNotIn("config", view)
            for entry in view["players"]:
                self.assertNotIn("hand", entry)
        self.assertEqual(state["pile"][0]["player_id"], first)

    def test_slot_claims_align_with_the_pile(self):
        state = self.make_game(4, seed=19)
        self.open_round(state)
        self.act(state, state["active_player"], "bluff", quantity=2, animal="mouse")
        self.act(state, state["active_player"], "draw")
        self.act(state, state["active_player"], "play_drawn", quantity=3, animal="mouse")
        view = BluffInZooGame.get_public_view(state, "p0")
        self.assertEqual(len(view["slot_claims"]), len(view["pile"]))
        self.assertEqual(view["slot_claims"], ["mouse", "mouse"])
        self.assertEqual(len(view["claims"]), 3)


class SerializationTests(BluffInZooTestCase):
    def test_round_trip_preserves_private_state_and_actions(self):
        state = self.make_game(4, seed=20)
        self.open_round(state)
        self.act(state, state["active_player"], "draw")
        restored = BluffInZooGame.deserialize(BluffInZooGame.serialize(state))
        self.assertEqual(restored, state)
        self.assertIsNot(restored, state)
        self.assertEqual(BluffInZooGame.get_legal_actions(restored, state["drawn"]["player_id"]), ["play_drawn"])
        drawer = restored["drawn"]["player_id"]
        self.act(restored, drawer, "play_drawn", quantity=2, animal="rabbit")
        self.assertEqual(restored["last_claim"]["animal"], "rabbit")


class BotTests(BluffInZooTestCase):
    def play_out(self, state, strategic=()):
        actions = 0
        while not state["game_over"] and actions < 3000:
            progressed = False
            for player_id in state["turn_order"]:
                legal = BluffInZooGame.get_legal_actions(state, player_id)
                if not legal:
                    continue
                progressed = True
                action = BluffInZooGame.bot_move(state, player_id) if player_id in strategic else random_action(state, player_id)
                self.assertIsNotNone(action)
                before = state["revision"]
                _, error = BluffInZooGame.apply_action(state, player_id, action)
                self.assertIsNone(error, f"{action} -> {error}")
                self.assertEqual(state["revision"], before + 1)
                actions += 1
            self.assertTrue(progressed, "the game stalled")
        self.assertTrue(state["game_over"], "the game did not finish")
        self.assertTrue(state["winners"])
        return actions

    def test_bot_games_finish_for_every_count_and_mode(self):
        for mode in ("basic", "full"):
            for count in range(2, 7):
                for seed in (1, 2):
                    state = self.make_game(count, mode, 30, seed=seed)
                    self.assertLess(self.play_out(state, strategic=state["turn_order"]), 3000)

    def test_bot_returns_none_without_a_legal_action(self):
        state = self.make_game(3, seed=21)
        actor = state["active_player"]
        self.assertIsNone(BluffInZooGame.bot_move(state, next(pid for pid in state["turn_order"] if pid != actor)))
        self.assertIsNone(BluffInZooGame.bot_move(state, "stranger"))

    def test_bot_respects_review_and_confirmation_phases(self):
        state = self.make_game(3, seed=22)
        self.open_round(state)
        self.resolve(state, state["active_player"])
        for player_id in state["turn_order"]:
            self.assertEqual(BluffInZooGame.bot_move(state, player_id), {"type": "continue", "revision": state["revision"]})

    def test_bot_beats_uninformed_opponents(self):
        wins = 0
        games = 40
        for seed in range(games):
            state = self.make_game(4, "full", 30, seed=500 + seed)
            self.play_out(state, strategic=("p0",))
            wins += 1 if "p0" in state["winners"] else 0
        # Baseline for four seats is 25%. The informed policy won 77% over 120
        # games during tuning, so 40% is a safe floor that still catches regressions.
        self.assertGreaterEqual(wins, games * 0.4)


if __name__ == "__main__":
    unittest.main()
