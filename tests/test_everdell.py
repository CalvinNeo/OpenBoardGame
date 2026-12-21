"""Everdell (仙境幽谷) — rules, privacy and bot regression tests."""
import copy
import json
import random
import unittest

from game.everdell import (
    CARDS,
    CITY_LIMIT,
    DATA,
    EVENTS,
    FOREST_IDS,
    FREE_VIA,
    HAND_LIMIT,
    LOCATIONS,
    SEASONS,
    SEASON_WORKERS,
    EverdellGame,
    _add_to_city,
    _can_add_to_city,
    _can_pay,
    _payment_options,
    _score_player,
)


def make_state(count=2, seed=1):
    players = [{"player_id": f"p{i}", "name": f"P{i}", "seat": i, "is_bot": False} for i in range(count)]
    return EverdellGame.init_game({"seed": seed}, players)


def act(state, pid, action, seed=7):
    payload = {**action, "step": state["step"]}
    return EverdellGame.apply_action(state, pid, payload, rng=random.Random(seed))


def set_turn(state, pid):
    state["current"] = pid
    state["turn_index"] = state["order"].index(pid)
    state["pending"] = None
    state["queue"] = []


class EverdellDataTest(unittest.TestCase):
    def test_deck_composition_matches_base_game(self):
        self.assertEqual(len(CARDS), 48)
        self.assertEqual(sum(card["copies"] for card in DATA["cards"]), 128)
        kinds = {}
        types = {}
        for card in DATA["cards"]:
            kinds[card["kind"]] = kinds.get(card["kind"], 0) + 1
            types[card["type"]] = types.get(card["type"], 0) + 1
        self.assertEqual(kinds, {"critter": 24, "construction": 24})
        self.assertEqual(types["production"], 16)
        for ctype in ("traveler", "destination", "governance", "prosperity"):
            self.assertEqual(types[ctype], 8, ctype)

    def test_reference_ids_exist(self):
        for card_id, via in FREE_VIA.items():
            self.assertIn(card_id, CARDS)
            for construction in via:
                self.assertIn(construction, CARDS)
        for event in DATA["events"]:
            for card_id in event["requires"].get("cards", []):
                self.assertIn(card_id, CARDS)
            for ctype in event["requires"].get("types", {}):
                self.assertIn(ctype, DATA["type_labels"])
        for loc in DATA["locations"]:
            self.assertIn(loc["group"], ("basic", "forest", "haven", "journey"))
        self.assertEqual(len(EVENTS), 20)
        self.assertEqual(sum(1 for event in DATA["events"] if event["kind"] == "special"), 16)

    def test_season_workers_and_hands(self):
        self.assertEqual(list(SEASONS), ["winter", "spring", "summer", "autumn"])
        self.assertEqual(SEASON_WORKERS, {"winter": 2, "spring": 1, "summer": 1, "autumn": 2})
        self.assertEqual(DATA["start_hands"], [5, 6, 7, 8])
        self.assertEqual((HAND_LIMIT, CITY_LIMIT), (8, 15))


class EverdellSetupTest(unittest.TestCase):
    def test_two_player_setup(self):
        state = make_state(2, seed=3)
        order = state["order"]
        self.assertEqual([len(state["players"][pid]["hand"]) for pid in order], [5, 6])
        for pid in order:
            player = state["players"][pid]
            self.assertEqual(player["season"], "winter")
            self.assertEqual(player["workers_total"], 2)
            self.assertEqual(sum(player["resources"].values()), 0)
            self.assertEqual(player["city"], [])
        self.assertEqual(len(state["meadow"]), 8)
        self.assertEqual(len(state["forest"]), 3)
        self.assertEqual(len(state["events"]), 8)
        basics = [eid for eid, slot in state["events"].items() if EVENTS[eid]["kind"] == "basic"]
        self.assertEqual(len(basics), 4)

    def test_four_player_setup_uses_four_forest_cards(self):
        state = make_state(4, seed=5)
        self.assertEqual([len(state["players"][pid]["hand"]) for pid in state["order"]], [5, 6, 7, 8])
        self.assertEqual(len(state["forest"]), 4)
        self.assertTrue(all(loc_id in FOREST_IDS for loc_id in state["forest"]))


class EverdellWorkerTest(unittest.TestCase):
    def test_exclusive_location_blocks_others_shared_does_not(self):
        state = make_state(2, seed=11)
        set_turn(state, "p0")
        _, err = act(state, "p0", {"type": "place_worker", "target": {"kind": "location", "id": "loc_twigs3"}})
        self.assertIsNone(err)
        self.assertEqual(state["players"]["p0"]["resources"]["twig"], 3)
        set_turn(state, "p1")
        _, err = act(state, "p1", {"type": "place_worker", "target": {"kind": "location", "id": "loc_twigs3"}})
        self.assertEqual(err, "occupied")

    def test_shared_location_accepts_several_workers_from_one_player(self):
        state = make_state(2, seed=11)
        set_turn(state, "p0")
        for _ in range(2):
            set_turn(state, "p0")
            _, err = act(state, "p0", {"type": "place_worker", "target": {"kind": "location", "id": "loc_twigs2_card"}})
            self.assertIsNone(err)
        self.assertEqual(state["players"]["p0"]["resources"]["twig"], 4)
        self.assertEqual(len(state["players"]["p0"]["deployed"]), 2)

    def test_forest_capacity_depends_on_player_count(self):
        state = make_state(2, seed=4)
        forest = state["forest"][0]
        set_turn(state, "p0")
        self.assertIsNone(act(state, "p0", {"type": "place_worker", "target": {"kind": "location", "id": forest}})[1])
        set_turn(state, "p1")
        self.assertEqual(act(state, "p1", {"type": "place_worker", "target": {"kind": "location", "id": forest}})[1], "occupied")

        state = make_state(4, seed=4)
        forest = state["forest"][0]
        set_turn(state, "p0")
        self.assertIsNone(act(state, "p0", {"type": "place_worker", "target": {"kind": "location", "id": forest}})[1])
        set_turn(state, "p0")
        self.assertEqual(act(state, "p0", {"type": "place_worker", "target": {"kind": "location", "id": forest}})[1], "already_visited")
        set_turn(state, "p1")
        self.assertIsNone(act(state, "p1", {"type": "place_worker", "target": {"kind": "location", "id": forest}})[1])
        set_turn(state, "p2")
        self.assertEqual(act(state, "p2", {"type": "place_worker", "target": {"kind": "location", "id": forest}})[1], "occupied")

    def test_journey_only_in_autumn_and_scores_points(self):
        state = make_state(2, seed=9)
        target = {"kind": "location", "id": "loc_journey5"}
        set_turn(state, "p0")
        self.assertEqual(act(state, "p0", {"type": "place_worker", "target": target})[1], "autumn_only")
        state["players"]["p0"]["season"] = "autumn"
        state["players"]["p0"]["hand"] = ["farm"] * 5
        set_turn(state, "p0")
        _, err = act(state, "p0", {"type": "place_worker", "target": target})
        self.assertIsNone(err)
        self.assertEqual(state["pending"]["kind"], "cards")
        self.assertEqual(state["pending"]["min"], 5)
        _, err = act(state, "p0", {"type": "choose", "choice": "cards", "cards": ["farm"] * 5})
        self.assertIsNone(err)
        self.assertEqual(state["players"]["p0"]["hand"], [])
        self.assertEqual(state["players"]["p0"]["journey"], 5)
        self.assertTrue(all(entry["permanent"] for entry in state["players"]["p0"]["deployed"]))

    def test_prepare_for_season_requires_all_workers(self):
        state = make_state(2, seed=2)
        set_turn(state, "p0")
        self.assertEqual(act(state, "p0", {"type": "prepare"})[1], "workers_remain")
        for _ in range(2):
            set_turn(state, "p0")
            self.assertIsNone(act(state, "p0", {"type": "place_worker", "target": {"kind": "location", "id": "loc_berry"}})[1])
        _add_to_city(state, "p0", "farm")
        set_turn(state, "p0")
        self.assertIsNone(act(state, "p0", {"type": "prepare"})[1])
        player = state["players"]["p0"]
        self.assertEqual(player["season"], "spring")
        self.assertEqual(player["workers_total"], 3)
        self.assertEqual(player["deployed"], [])
        # Spring production: Farm gives one berry.
        self.assertEqual(player["resources"]["berry"], 3)

    def test_summer_prepare_draws_up_to_two_meadow_cards(self):
        state = make_state(2, seed=6)
        player = state["players"]["p0"]
        player["season"] = "spring"
        player["workers_total"] = 2
        player["deployed"] = [
            {"uid": 900, "kind": "location", "id": "loc_berry", "owner": "p0", "permanent": False},
            {"uid": 901, "kind": "location", "id": "loc_berry", "owner": "p0", "permanent": False},
        ]
        set_turn(state, "p0")
        self.assertIsNone(act(state, "p0", {"type": "prepare"})[1])
        player = state["players"]["p0"]
        self.assertEqual(player["season"], "summer")
        self.assertEqual(player["workers_total"], 3)
        self.assertEqual(state["pending"]["kind"], "cards")
        self.assertEqual(state["pending"]["max"], 2)
        picks = [item["card"] for item in state["pending"]["items"][:2]]
        hand_before = len(player["hand"])
        self.assertIsNone(act(state, "p0", {"type": "choose", "choice": "cards", "cards": picks})[1])
        self.assertEqual(len(state["players"]["p0"]["hand"]), hand_before + 2)
        self.assertEqual(len(state["meadow"]), 8)


class EverdellCardPlayTest(unittest.TestCase):
    def _state_with(self, pid="p0", hand=("farm",), resources=None, city=()):
        state = make_state(2, seed=13)
        player = state["players"][pid]
        player["hand"] = list(hand)
        player["resources"] = {"twig": 0, "resin": 0, "pebble": 0, "berry": 0, **(resources or {})}
        for card_id in city:
            _add_to_city(state, pid, card_id)
        set_turn(state, pid)
        return state

    def test_exact_payment_and_immediate_production(self):
        state = self._state_with(hand=("farm",), resources={"twig": 2, "resin": 1})
        _, err = act(state, "p0", {
            "type": "play_card", "source": "hand", "card": "farm",
            "payment": {"resources": {"twig": 2, "resin": 1}},
        })
        self.assertIsNone(err)
        player = state["players"]["p0"]
        self.assertEqual(player["resources"]["twig"], 0)
        self.assertEqual(player["resources"]["resin"], 0)
        self.assertEqual(player["resources"]["berry"], 1)
        self.assertEqual([slot["cards"] for slot in player["city"]], [["farm"]])

    def test_wrong_payment_is_rejected(self):
        state = self._state_with(hand=("farm",), resources={"twig": 2, "resin": 2, "berry": 1})
        _, err = act(state, "p0", {
            "type": "play_card", "source": "hand", "card": "farm",
            "payment": {"resources": {"twig": 1, "resin": 1, "berry": 1}},
        })
        self.assertEqual(err, "payment_mismatch")
        self.assertEqual(state["players"]["p0"]["hand"], ["farm"])

    def test_critter_is_free_once_via_matching_construction(self):
        state = self._state_with(hand=("husband", "husband"), city=("farm",))
        _, err = act(state, "p0", {
            "type": "play_card", "source": "hand", "card": "husband",
            "payment": {"resources": {"twig": 0, "resin": 0, "pebble": 0, "berry": 0},
                        "discount": {"kind": "chain", "uid": state["players"]["p0"]["city"][0]["uid"], "via": "farm"}},
        })
        self.assertIsNone(err)
        self.assertEqual(state["players"]["p0"]["resources"]["berry"], 0)
        self.assertTrue(state["players"]["p0"]["city"][0]["occupied"])
        # A second copy must be paid for in berries.
        state["players"]["p0"]["hand"] = ["husband"]
        set_turn(state, "p0")
        _, err = act(state, "p0", {
            "type": "play_card", "source": "hand", "card": "husband",
            "payment": {"resources": {"berry": 0}},
        })
        self.assertIsNotNone(err)
        self.assertEqual(len(state["players"]["p0"]["city"]), 2)

    def test_unique_cards_cannot_be_duplicated(self):
        state = self._state_with(hand=("doctor",), city=("doctor",), resources={"berry": 4})
        self.assertFalse(_can_add_to_city(state, "p0", "doctor"))
        _, err = act(state, "p0", {
            "type": "play_card", "source": "hand", "card": "doctor", "payment": {"resources": {"berry": 4}},
        })
        self.assertEqual(err, "cannot_add_to_city")

    def test_city_limit_is_fifteen_spaces(self):
        state = self._state_with(hand=("farm",), resources={"twig": 2, "resin": 1})
        for _ in range(CITY_LIMIT):
            _add_to_city(state, "p0", "farm")
        self.assertFalse(_can_add_to_city(state, "p0", "farm"))
        # Wanderer is free and Husband/Wife share one space.
        self.assertTrue(_can_add_to_city(state, "p0", "wanderer"))
        state2 = self._state_with(hand=("wife",), city=("husband",))
        self.assertTrue(_can_add_to_city(state2, "p0", "wife"))
        _add_to_city(state2, "p0", "wife")
        self.assertEqual(len(state2["players"]["p0"]["city"]), 1)

    def test_judge_replaces_one_resource(self):
        state = self._state_with(hand=("farm",), city=("judge",), resources={"twig": 2, "berry": 1})
        judge = {"kind": "judge", "uid": state["players"]["p0"]["city"][0]["uid"]}
        self.assertTrue(_can_pay(state, "p0", CARDS["farm"], judge))
        _, err = act(state, "p0", {
            "type": "play_card", "source": "hand", "card": "farm",
            "payment": {"resources": {"twig": 2, "berry": 1}, "discount": judge},
        })
        self.assertIsNone(err)
        self.assertEqual(state["players"]["p0"]["resources"]["twig"], 0)

    def test_crane_is_discarded_for_three_resource_discount(self):
        state = self._state_with(hand=("castle",), city=("crane",),
                                 resources={"twig": 2, "resin": 3, "pebble": 0})
        crane = {"kind": "crane", "uid": state["players"]["p0"]["city"][0]["uid"]}
        self.assertTrue(_can_pay(state, "p0", CARDS["castle"], crane))
        _, err = act(state, "p0", {
            "type": "play_card", "source": "hand", "card": "castle",
            "payment": {"resources": {"twig": 2, "resin": 3, "pebble": 0}, "discount": crane},
        })
        self.assertIsNone(err)
        city = [slot["cards"] for slot in state["players"]["p0"]["city"]]
        self.assertEqual(city, [["castle"]])

    def test_dungeon_imprisons_a_critter_for_discount(self):
        state = self._state_with(hand=("castle",), city=("dungeon", "wanderer"),
                                 resources={"twig": 2, "resin": 2, "pebble": 1})
        player = state["players"]["p0"]
        dungeon = {"kind": "dungeon", "uid": player["city"][0]["uid"], "critter_uid": player["city"][1]["uid"]}
        self.assertIn(dungeon, _payment_options(state, "p0", "castle", "hand"))
        _, err = act(state, "p0", {
            "type": "play_card", "source": "hand", "card": "castle",
            "payment": {"resources": {"twig": 2, "resin": 2, "pebble": 1}, "discount": dungeon},
        })
        self.assertIsNone(err)
        player = state["players"]["p0"]
        self.assertEqual(player["city"][0]["prisoners"], ["wanderer"])
        self.assertNotIn(["wanderer"], [slot["cards"] for slot in player["city"]])

    def test_hand_limit_is_enforced(self):
        state = make_state(2, seed=8)
        player = state["players"]["p0"]
        player["hand"] = ["farm"] * HAND_LIMIT
        set_turn(state, "p0")
        self.assertIsNone(act(state, "p0", {"type": "place_worker", "target": {"kind": "location", "id": "loc_cards2_vp"}})[1])
        player = state["players"]["p0"]
        self.assertEqual(len(player["hand"]), HAND_LIMIT)
        self.assertEqual(player["points"], 1)

    def test_ruins_replaces_a_construction_and_refunds_it(self):
        state = self._state_with(hand=("ruins",), city=("mine",))
        _, err = act(state, "p0", {
            "type": "play_card", "source": "hand", "card": "ruins",
            "payment": {"resources": {"twig": 0, "resin": 0, "pebble": 0, "berry": 0}},
        })
        self.assertIsNone(err)
        self.assertEqual(state["pending"]["kind"], "cards")
        self.assertEqual(state["pending"]["source"], "city")
        uid = state["pending"]["items"][0]["uid"]
        self.assertIsNone(act(state, "p0", {"type": "choose", "choice": "cards", "uids": [uid]})[1])
        player = state["players"]["p0"]
        self.assertEqual([slot["cards"] for slot in player["city"]], [["ruins"]])
        self.assertEqual(player["resources"]["twig"], 1)
        self.assertEqual(player["resources"]["resin"], 1)
        self.assertEqual(player["resources"]["pebble"], 1)


class EverdellEventTest(unittest.TestCase):
    def test_basic_event_requires_card_types_and_scores(self):
        state = make_state(2, seed=15)
        target = {"kind": "event", "id": "ev_production"}
        set_turn(state, "p0")
        self.assertEqual(act(state, "p0", {"type": "place_worker", "target": target})[1], "requirements_not_met")
        for _ in range(4):
            _add_to_city(state, "p0", "farm")
        set_turn(state, "p0")
        self.assertIsNone(act(state, "p0", {"type": "place_worker", "target": target})[1])
        self.assertEqual(state["events"]["ev_production"]["owner"], "p0")
        self.assertIn("ev_production", state["players"]["p0"]["events"])
        set_turn(state, "p1")
        for _ in range(4):
            _add_to_city(state, "p1", "farm")
        set_turn(state, "p1")
        self.assertEqual(act(state, "p1", {"type": "place_worker", "target": target})[1], "already_achieved")
        self.assertEqual(_score_player(state, "p0")["events"], 3)

    def test_special_event_fireworks_stashes_resources_for_points(self):
        state = make_state(2, seed=16)
        _add_to_city(state, "p0", "lookout")
        _add_to_city(state, "p0", "miner_mole")
        state["players"]["p0"]["resources"]["twig"] = 2
        set_turn(state, "p0")
        _, err = act(state, "p0", {"type": "place_worker", "target": {"kind": "event", "id": "ev_fireworks"}})
        self.assertIsNone(err)
        self.assertEqual(state["pending"]["kind"], "resources")
        self.assertEqual(state["pending"]["max"], 2)
        self.assertIsNone(act(state, "p0", {"type": "choose", "choice": "resources",
                                            "resources": {"twig": 2, "resin": 0, "pebble": 0, "berry": 0}})[1])
        self.assertEqual(state["events"]["ev_fireworks"]["stashed"]["resources"]["twig"], 2)
        self.assertEqual(_score_player(state, "p0")["events"], 4)


class EverdellScoringTest(unittest.TestCase):
    def test_total_and_tiebreaks(self):
        state = make_state(2, seed=21)
        p0, p1 = state["players"]["p0"], state["players"]["p1"]
        _add_to_city(state, "p0", "castle")      # 4
        _add_to_city(state, "p0", "school")      # 2
        _add_to_city(state, "p0", "wanderer")    # 1, free space
        p0["points"] = 3
        _add_to_city(state, "p1", "palace")      # 4
        _add_to_city(state, "p1", "theatre")     # 3
        p1["points"] = 4
        score0 = _score_player(state, "p0")
        score1 = _score_player(state, "p1")
        # p0: cards 4+2+1, tokens 3, School bonus 1 (Wanderer is a Common Critter).
        self.assertEqual(score0["total"], 4 + 2 + 1 + 3 + 1)
        # p1: cards 4+3, tokens 4, Palace bonus 2 (Palace and Theatre are Unique Constructions).
        self.assertEqual(score1["total"], 4 + 3 + 4 + 2)
        state["final"] = None
        state["phase"] = "play"
        from game.everdell import _finish_game
        state["players"]["p0"]["finished"] = True
        state["players"]["p1"]["finished"] = True
        _finish_game(state)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["final"]["scores"][0]["player_id"], "p1")
        self.assertEqual(state["final"]["scores"][0]["rank"], 1)

    def test_prosperity_bonuses(self):
        state = make_state(2, seed=22)
        _add_to_city(state, "p0", "architect")
        _add_to_city(state, "p0", "king")
        _add_to_city(state, "p0", "wife")
        _add_to_city(state, "p0", "husband")
        _add_to_city(state, "p0", "castle")
        player = state["players"]["p0"]
        player["resources"].update({"resin": 2, "pebble": 2})
        player["events"] = ["ev_production", "ev_tax"]
        state["events"]["ev_tax"] = {"owner": "p0", "stashed": {"resources": {"twig": 0, "resin": 0, "pebble": 0, "berry": 0},
                                                                "cards": []}}
        bonuses = {line["card"]: line["points"] for line in _score_player(state, "p0")["prosperity_lines"]}
        self.assertEqual(bonuses["architect"], 4)
        self.assertEqual(bonuses["king"], 1 + 2)
        self.assertEqual(bonuses["wife"], 3)
        self.assertEqual(bonuses["castle"], 0)  # Castle is unique; no Common Construction in this city


class EverdellViewTest(unittest.TestCase):
    def test_public_view_hides_opponent_hands(self):
        state = make_state(2, seed=31)
        view = EverdellGame.get_public_view(state, "p0")
        me = next(row for row in view["players"] if row["player_id"] == "p0")
        other = next(row for row in view["players"] if row["player_id"] == "p1")
        self.assertIn("hand", me)
        self.assertNotIn("hand", other)
        self.assertEqual(other["hand_count"], len(state["players"]["p1"]["hand"]))
        self.assertEqual(view["you"], "p0")
        self.assertEqual(len(view["static"]["cards"]), 48)
        self.assertNotIn("seed", json.dumps(view["static"]))

    def test_view_is_json_serialisable_and_round_trips(self):
        state = make_state(3, seed=32)
        restored = EverdellGame.deserialize(EverdellGame.serialize(state))
        self.assertEqual(json.dumps(restored, sort_keys=True), json.dumps(state, sort_keys=True))
        self.assertEqual(json.dumps(EverdellGame.get_public_view(restored, "p1"), sort_keys=True),
                         json.dumps(EverdellGame.get_public_view(state, "p1"), sort_keys=True))

    def test_legal_actions_reflect_turn(self):
        state = make_state(2, seed=33)
        current = state["current"]
        other = next(pid for pid in state["order"] if pid != current)
        self.assertEqual(EverdellGame.get_legal_actions(state, other), [])
        self.assertIn("place_worker", EverdellGame.get_legal_actions(state, current))
        self.assertNotIn("prepare", EverdellGame.get_legal_actions(state, current))
        self.assertNotIn("finish", EverdellGame.get_legal_actions(state, current))


class EverdellBotTest(unittest.TestCase):
    def _play(self, count, seed):
        players = [{"player_id": f"p{i}", "name": f"Bot{i}", "seat": i, "is_bot": True} for i in range(count)]
        state = EverdellGame.init_game({"seed": seed}, players)
        steps = 0
        while state["phase"] != "game_over" and steps < 3000:
            if state["phase"] == "final_review":
                actor = next(pid for pid in state["order"] if pid not in state["ready"])
            elif state["pending"] is not None:
                actor = state["pending"]["player"]
            else:
                actor = state["current"]
            action = EverdellGame.bot_move(state, actor)
            self.assertIsNotNone(action, f"bot stalled at step {steps}")
            _, err = EverdellGame.apply_action(state, actor, action, rng=random.Random(seed + steps))
            self.assertIsNone(err, f"bot action rejected: {err} {action}")
            steps += 1
        self.assertEqual(state["phase"], "game_over")
        return state

    def test_bot_games_finish_for_every_player_count(self):
        for count in (2, 3, 4):
            state = self._play(count, seed=40 + count)
            totals = [row["total"] for row in state["final"]["scores"]]
            self.assertEqual(len(totals), count)
            self.assertTrue(any(row["cards"] >= 5 for row in state["final"]["scores"]))

    def test_bot_respects_hand_and_city_limits(self):
        state = self._play(2, seed=77)
        for pid in state["order"]:
            player = state["players"][pid]
            self.assertLessEqual(len(player["hand"]), HAND_LIMIT)
            spaces = sum(1 for slot in player["city"] if not slot["free"])
            self.assertLessEqual(spaces, CITY_LIMIT)

    def test_confirm_end_requires_every_player(self):
        state = self._play(2, seed=55)
        # game_over already reached; rebuild a review state to check the confirmation rule.
        fresh = make_state(2, seed=56)
        fresh["phase"] = "final_review"
        fresh["ready"] = []
        fresh["final"] = {"scores": [], "winners": [], "tiebreak": False}
        _, err = act(fresh, "p0", {"type": "confirm_end"})
        self.assertIsNone(err)
        self.assertEqual(fresh["phase"], "final_review")
        _, err = act(fresh, "p1", {"type": "confirm_end"})
        self.assertIsNone(err)
        self.assertEqual(fresh["phase"], "game_over")


class EverdellForestLocationTest(unittest.TestCase):
    def test_forest_deck_has_eleven_cards(self):
        self.assertEqual(len(FOREST_IDS), 11)
        self.assertIn("for_discard3_any", FOREST_IDS)

    def test_discard_up_to_three_for_any_resources(self):
        state = make_state(2, seed=9)
        pid = "p0"
        set_turn(state, pid)
        state["locations"] = [loc for loc in state["locations"] if loc != "for_discard3_any"] + ["for_discard3_any"]
        state["players"][pid]["hand"] = ["farm", "mine", "ruins", "inn", "chapel"]
        state["players"][pid]["deployed"] = []
        state["players"][pid]["workers_total"] = 2
        _, err = act(state, pid, {"type": "place_worker", "target": {"kind": "location", "id": "for_discard3_any"}})
        self.assertIsNone(err)
        pending = state["pending"]
        self.assertEqual(pending["kind"], "cards")
        self.assertEqual((pending["min"], pending["max"]), (0, 3))
        _, err = act(state, pid, {"type": "choose", "choice": "cards", "cards": ["farm", "mine"]})
        self.assertIsNone(err)
        pending = state["pending"]
        self.assertEqual(pending["kind"], "resources")
        self.assertEqual((pending["min"], pending["max"]), (2, 2))
        _, err = act(state, pid, {"type": "choose", "choice": "resources", "resources": {"twig": 1, "pebble": 1}})
        self.assertIsNone(err)
        player = state["players"][pid]
        self.assertEqual((player["resources"]["twig"], player["resources"]["pebble"]), (1, 1))
        self.assertNotIn("farm", player["hand"])
        self.assertNotIn("mine", player["hand"])

    def test_pending_play_lists_payment_options(self):
        state = make_state(2, seed=11)
        pid = "p0"
        set_turn(state, pid)
        player = state["players"][pid]
        slot = _add_to_city(state, pid, "inn")
        player["resources"] = {"twig": 2, "resin": 1, "pebble": 0, "berry": 0}
        player["hand"] = []
        state["meadow"] = ["farm", "mine", "ruins", "inn", "chapel", "cemetery", "king", "queen"]
        player["deployed"] = []
        player["workers_total"] = 2
        _, err = act(state, pid, {"type": "place_worker",
                                  "target": {"kind": "destination", "id": str(slot["uid"]), "owner": pid}})
        self.assertIsNone(err)
        self.assertEqual(state["pending"]["kind"], "play")
        view = EverdellGame.get_public_view(state, pid)
        item = next(entry for entry in view["pending"]["items"]
                    if entry["card"] == "farm" and entry["source"] == "meadow")
        self.assertTrue(item["options"])
        option = item["options"][0]
        self.assertEqual(option["discount"], {"kind": "inn"})
        _, err = act(state, pid, {"type": "choose", "choice": "play", "card": "farm", "source": "meadow",
                                  "payment": {"resources": option["payment"], "discount": option["discount"]}})
        self.assertIsNone(err)
        self.assertTrue(any("farm" in entry["cards"] for entry in state["players"][pid]["city"]))


class EverdellRegistrationTest(unittest.TestCase):
    def test_registered_with_schemas(self):
        from game.registry import get_game
        import game.definitions  # noqa: F401  (loads registrations)

        definition = get_game("everdell")
        self.assertIsNotNone(definition)
        self.assertEqual(definition.min_players, 1)
        self.assertEqual(definition.max_players, 4)
        self.assertIn("place_worker", definition.action_schema["properties"]["type"]["enum"])
        self.assertIs(definition.module, EverdellGame)

    def test_server_hooks_boundary(self):
        self.assertIsNotNone(EverdellGame.SERVER_HOOKS)
        self.assertTrue(EverdellGame.SERVER_HOOKS.hide_config_seed)


if __name__ == "__main__":
    unittest.main()
