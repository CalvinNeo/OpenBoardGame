"""TACTA backend tests: catalog, strict placement rules, scoring, variants."""

import json
import math
import unittest

from game.registry import get_game
from game.tacta import (
    AREA_EPSILON,
    CATALOG,
    CATALOG_VERSION,
    SUITS,
    TEMPLATES,
    TactaGame,
    _apply_matrix,
    _board_index,
    _card_polygon,
    _intersection_area,
    _outer_cards,
    _template_connectors,
    calculate_scores,
    enumerate_legal_placements,
    isolated_slots,
)


def players(count=2):
    return [
        {"player_id": f"p{index}", "name": f"Player {index + 1}", "seat": index, "is_bot": False}
        for index in range(count)
    ]


def action_for(candidate, revision):
    return {
        "type": "place_card",
        "deck_end": candidate["deck_end"],
        "face": candidate["face"],
        "source_connector_id": candidate["source_connector_id"],
        "target_card_id": candidate["target_card_id"],
        "target_connector_id": candidate["target_connector_id"],
        "symmetry_index": candidate["symmetry_index"],
        "board_revision": revision,
    }


def play_bot_moves(state, count):
    """Apply ``count`` bot moves while the game is in the playing phase."""

    applied = 0
    guard = 0
    while applied < count and state["phase"] == "playing" and guard < 500:
        guard += 1
        player_id = state["current_turn"]
        action = TactaGame.bot_move(state, player_id)
        _, error = TactaGame.apply_action(state, player_id, action)
        if error:
            raise AssertionError(f"bot move failed: {error}")
        applied += 1
    return applied


class TactaCatalogTests(unittest.TestCase):
    def test_catalog_is_v2_and_complete(self):
        self.assertEqual(CATALOG["catalog_version"], CATALOG_VERSION)
        self.assertEqual(CATALOG["catalog_status"], "original-compatible-set")
        self.assertEqual(len(CATALOG["templates"]), 18)
        self.assertEqual(len(CATALOG["slots"]), 12)
        self.assertEqual(len(CATALOG["shapes"]), 4)
        self.assertEqual(
            {(template["suit"], template["value"]) for template in CATALOG["templates"]},
            {(suit, value) for suit in SUITS for value in range(1, 7)},
        )
        for template in CATALOG["templates"]:
            self.assertEqual(
                template["value"],
                sum(connector["dots"] for connector in template["connectors"]),
            )
            for connector in template["connectors"]:
                slot = CATALOG["slots"][connector["slot"]]
                self.assertIn(slot["shape_id"], CATALOG["shapes"])
                self.assertLessEqual(connector["dots"], len(slot["dot_positions"]))
        self.assertEqual(len(CATALOG["starting_card"]["connectors"]), 8)

    def test_every_shape_touches_a_card_edge(self):
        width = CATALOG["card_size"]["width"]
        height = CATALOG["card_size"]["height"]
        for slot in CATALOG["slots"].values():
            on_edge = any(
                point[0] <= 0 or point[0] >= width or point[1] <= 0 or point[1] >= height
                for point in slot["polygon"]
            )
            self.assertTrue(on_edge, f"slot {slot['shape_id']} must touch a card edge")

    def test_back_face_mirrors_connector_geometry(self):
        front = _template_connectors("circle_1", "front")
        back = _template_connectors("circle_1", "back")
        width = CATALOG["card_size"]["width"]
        self.assertEqual(len(front), len(back))
        for front_connector, back_connector in zip(front, back):
            self.assertEqual(front_connector["connector_id"], back_connector["connector_id"])
            for front_point, back_point in zip(front_connector["polygon"], back_connector["polygon"]):
                self.assertAlmostEqual(front_point[0] + back_point[0], width)
                self.assertAlmostEqual(front_point[1], back_point[1])


class TactaSetupTests(unittest.TestCase):
    def test_registration_and_standard_setup(self):
        definition = get_game("tacta")
        self.assertIsNotNone(definition)
        self.assertEqual((definition.min_players, definition.max_players), (2, 6))
        state = TactaGame.init_game({"seed": 42}, players(3))
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["board_revision"], 0)
        self.assertEqual(len(state["placed_cards"]), 1)
        self.assertEqual(len({pdata["color"] for pdata in state["players"].values()}), 3)
        self.assertTrue(all(len(pdata["deck"]) == 18 for pdata in state["players"].values()))
        self.assertEqual(state["config"], {"mode": "standard", "active_suits": SUITS})
        repeated = TactaGame.init_game({"seed": 42}, players(3))
        self.assertEqual(state["start_player"], repeated["start_player"])
        self.assertEqual(
            [card["card_id"] for card in state["players"]["p0"]["deck"]],
            [card["card_id"] for card in repeated["players"]["p0"]["deck"]],
        )

    def test_server_hooks_require_confirmed_end_before_reopen(self):
        hooks = TactaGame.SERVER_HOOKS
        self.assertTrue(hooks.requires_confirmed_end_to_reopen)
        self.assertTrue(hooks.notify_confirmed_end)
        self.assertTrue(hooks.hide_config_seed)
        self.assertEqual(hooks.bot_action_visibility, "type")
        self.assertEqual(hooks.prepare_reopen_config({"mode": "quick", "seed": 9}), {"mode": "quick"})

    def test_quick_and_invalid_mode_configuration(self):
        state = TactaGame.init_game(
            {"mode": "quick", "active_suits": ["triangle"], "seed": 4},
            players(2),
        )
        self.assertTrue(all(len(pdata["deck"]) == 6 for pdata in state["players"].values()))
        default_quick = TactaGame.init_game({"mode": "quick", "seed": 4}, players(2))
        self.assertEqual(len(default_quick["active_suits"]), 2)
        with self.assertRaises(ValueError):
            TactaGame.init_game({"mode": "quick", "active_suits": SUITS}, players(2))
        with self.assertRaises(ValueError):
            TactaGame.init_game({"mode": "sabotage", "active_suits": ["circle"]}, players(2))
        with self.assertRaises(ValueError):
            TactaGame.init_game({"mode": "standard"}, players(1))


class TactaPlacementTests(unittest.TestCase):
    def test_board_offers_connected_placements_including_non_right_angles(self):
        state = TactaGame.init_game({"seed": 7}, players(2))
        angled = []
        for _ in range(30):
            player_id = state["current_turn"]
            candidates = enumerate_legal_placements(state, player_id)
            self.assertTrue(candidates, "every turn of a standard game must offer a connection")
            angled = [
                candidate
                for candidate in candidates
                if abs((math.degrees(math.atan2(candidate["matrix"][1], candidate["matrix"][0])) % 90.0)) > 0.1
            ]
            if angled:
                break
            play_bot_moves(state, 1)
        self.assertTrue(angled, "the geometry set must exercise arbitrary-angle snapping")
        self.assertTrue(any(abs(candidate["matrix"][1]) > 0.01 for candidate in angled))

    def test_stale_board_revision_is_rejected(self):
        state = TactaGame.init_game({"seed": 7}, players())
        player_id = state["current_turn"]
        candidate = enumerate_legal_placements(state, player_id)[0]
        deck_size = len(state["players"][player_id]["deck"])
        _, error = TactaGame.apply_action(state, player_id, action_for(candidate, state["board_revision"] + 1))
        self.assertIn("board changed", error)
        self.assertEqual(len(state["players"][player_id]["deck"]), deck_size)
        events, error = TactaGame.apply_action(state, player_id, action_for(candidate, state["board_revision"]))
        self.assertIsNone(error)
        self.assertEqual(events[0]["type"], "tacta:card_placed")
        self.assertEqual(len(state["placed_cards"]), 2)
        self.assertEqual(len(state["players"][player_id]["deck"]), deck_size - 1)
        self.assertEqual(state["board_revision"], 1)

    def test_placements_never_cover_other_shapes_or_cards(self):
        state = TactaGame.init_game({"seed": 13}, players(3))
        play_bot_moves(state, 14)
        player_id = state["current_turn"]
        candidates = enumerate_legal_placements(state, player_id)
        self.assertGreater(len(candidates), 10)
        index = _board_index(state)
        full_area = CATALOG["card_size"]["width"] * CATALOG["card_size"]["height"]
        for candidate in candidates:
            polygon = _card_polygon(candidate["matrix"])
            target_item = index["by_id"][candidate["target_card_id"]]
            allowed = {candidate["target_card_id"]}
            if candidate["target_connector_id"] == target_item["card"].get("source_connector_id"):
                ancestor = target_item["card"].get("parent_card_id")
                while ancestor:
                    allowed.add(ancestor)
                    ancestor = index["by_id"][ancestor]["card"].get("parent_card_id")
            for item in index["items"]:
                overlap = _intersection_area(polygon, item["poly"])
                if item["id"] == candidate["target_card_id"]:
                    target = next(
                        conn for conn in item["conns"] if conn["connector_id"] == candidate["target_connector_id"]
                    )
                    self.assertFalse(target["covered"])
                    self.assertGreaterEqual(overlap, target["area"] - AREA_EPSILON)
                    self.assertLess(overlap, full_area - AREA_EPSILON)
                elif item["id"] not in allowed:
                    self.assertLessEqual(overlap, AREA_EPSILON, candidate["candidate_id"])
                for connector in item["conns"]:
                    if connector["covered"]:
                        continue
                    if (
                        item["id"] == candidate["target_card_id"]
                        and connector["connector_id"] == candidate["target_connector_id"]
                    ):
                        continue
                    self.assertLessEqual(
                        _intersection_area(polygon, connector["polygon"]),
                        AREA_EPSILON,
                        candidate["candidate_id"],
                    )

    def test_dot_counts_do_not_participate_in_shape_matching(self):
        state = TactaGame.init_game({"seed": 7}, players())
        player_id = state["current_turn"]
        candidates = enumerate_legal_placements(state, player_id)
        dotted_candidate = next(
            candidate
            for candidate in candidates
            if next(
                connector
                for connector in _template_connectors(candidate["template_id"], candidate["face"])
                if connector["connector_id"] == candidate["source_connector_id"]
            )["dots"]
            > 0
        )
        source = next(
            connector
            for connector in _template_connectors(dotted_candidate["template_id"], dotted_candidate["face"])
            if connector["connector_id"] == dotted_candidate["source_connector_id"]
        )
        target_card = next(card for card in state["placed_cards"] if card["card_id"] == dotted_candidate["target_card_id"])
        target = next(
            connector
            for connector in _template_connectors(target_card["template_id"], target_card["face"])
            if connector["connector_id"] == dotted_candidate["target_connector_id"]
        )
        self.assertEqual(source["shape_id"], target["shape_id"])
        self.assertGreater(source["dots"], 0)
        self.assertEqual(target["dots"], 0)

    def test_source_connector_stays_exposed_for_a_cover_chain(self):
        state = TactaGame.init_game({"seed": 7}, players(2))
        chained = None
        for _ in range(30):
            player_id = state["current_turn"]
            lookup = {card["card_id"]: card for card in state["placed_cards"]}
            for candidate in enumerate_legal_placements(state, player_id):
                target = lookup[candidate["target_card_id"]]
                if target.get("source_connector_id") == candidate["target_connector_id"]:
                    chained = (player_id, candidate, target)
                    break
            if chained:
                break
            play_bot_moves(state, 1)
        self.assertIsNotNone(chained, "a later card must be able to cover the shape a card used to attach")
        player_id, candidate, target = chained
        self.assertNotIn(candidate["target_connector_id"], target.get("covered_connectors", {}))
        _, error = TactaGame.apply_action(state, player_id, action_for(candidate, state["board_revision"]))
        self.assertIsNone(error)
        self.assertIn(candidate["target_connector_id"], state["placed_cards"][-2]["covered_connectors"])

    def test_isolated_placement_is_only_available_without_a_connection(self):
        state = TactaGame.init_game({"seed": 5}, players(2))
        player_id = state["current_turn"]
        slot_id = isolated_slots(state)[0]["isolated_slot_id"]
        _, error = TactaGame.apply_action(
            state,
            player_id,
            {
                "type": "place_isolated",
                "deck_end": "top",
                "face": "front",
                "isolated_slot_id": slot_id,
                "board_revision": 0,
            },
        )
        self.assertEqual(error, "a connected placement is available")
        state["placed_cards"] = []
        state["board_revision"] += 1
        slot_id = isolated_slots(state)[0]["isolated_slot_id"]
        events, error = TactaGame.apply_action(
            state,
            player_id,
            {
                "type": "place_isolated",
                "deck_end": "top",
                "face": "front",
                "isolated_slot_id": slot_id,
                "board_revision": state["board_revision"],
            },
        )
        self.assertIsNone(error)
        self.assertEqual(events[0]["type"], "tacta:card_placed")
        self.assertIsNone(state["placed_cards"][0]["parent_card_id"])
        self.assertTrue(state["log"][-1]["isolated"])

    def test_illegal_placement_is_rejected(self):
        state = TactaGame.init_game({"seed": 8}, players(2))
        player_id = state["current_turn"]
        candidate = enumerate_legal_placements(state, player_id)[0]
        bad = action_for(candidate, state["board_revision"])
        bad["symmetry_index"] = 99
        _, error = TactaGame.apply_action(state, player_id, bad)
        self.assertEqual(error, "illegal placement")
        self.assertEqual(len(state["placed_cards"]), 1)


class TactaScoringTests(unittest.TestCase):
    def test_visibility_scoring_ignores_dots_under_later_cards(self):
        card = {
            "card_id": "blue_1",
            "template_id": "circle_6",
            "owner_color": "blue",
            "face": "front",
            "matrix": [1.0, 0.0, 0.0, 1.0, 0.0, 0.0],
            "covered_connectors": {},
        }
        blocker = {
            "card_id": "blocker",
            "template_id": "start",
            "owner_color": None,
            "face": "front",
            "matrix": [1.0, 0.0, 0.0, 1.0, 20.0, 110.0],
            "covered_connectors": {},
        }
        state = {
            "placed_cards": [card, blocker],
            "board_revision": 2,
            "players": {"p0": {"color": "blue"}},
        }
        self.assertEqual(calculate_scores(state), {"p0": 3})
        blocked_points = [
            point
            for item in _board_index(state)["items"][:1]
            for conn in item["conns"]
            for point in conn["dot_positions"]
            if 20 <= point[0] <= 120 and point[1] >= 110
        ]
        self.assertEqual(len(blocked_points), 3)
        alone = {"placed_cards": [card], "board_revision": 3, "players": state["players"]}
        self.assertEqual(calculate_scores(alone), {"p0": 6})

    def test_covering_a_dotted_shape_removes_its_dots(self):
        state = TactaGame.init_game({"seed": 21}, players(3))
        candidate = None
        for _ in range(40):
            player_id = state["current_turn"]
            matches = [
                item
                for item in enumerate_legal_placements(state, player_id)
                if item["covered_dots"] > 0
            ]
            if matches:
                candidate = matches[0]
                break
            play_bot_moves(state, 1)
        self.assertIsNotNone(candidate, "expected a placement that covers printed dots")
        actor = state["current_turn"]
        target_card_id = candidate["target_card_id"]
        before = {
            card["card_id"]: card["visible_dots"]
            for card in TactaGame.get_public_view(state, "p0")["placed_cards"]
        }
        scores_before = calculate_scores(state)
        _, error = TactaGame.apply_action(state, actor, action_for(candidate, state["board_revision"]))
        self.assertIsNone(error)
        view = TactaGame.get_public_view(state, "p0")
        after = {card["card_id"]: card["visible_dots"] for card in view["placed_cards"]}
        self.assertEqual(before[target_card_id] - after[target_card_id], candidate["covered_dots"])
        scores_after = calculate_scores(state)
        played = view["placed_cards"][-1]
        own = state["players"][actor]["color"]
        expected_delta = (played["value"] if played["owner_color"] == own else 0) - (
            candidate["covered_dots"] if candidate["target_owner_color"] == own else 0
        )
        self.assertEqual(scores_after[actor] - scores_before[actor], expected_delta)
        self.assertEqual(state["log"][-1]["covered_dots"], candidate["covered_dots"])

    def test_scores_follow_printed_owner_in_sabotage(self):
        state = TactaGame.init_game(
            {"mode": "sabotage", "active_suits": ["circle", "triangle"], "seed": 9},
            players(3),
        )
        for player_id in state["turn_order"]:
            TactaGame.apply_action(state, player_id, {"type": "choose_pass_suit", "suit": state["active_suits"][0]})
        play_bot_moves(state, 8)
        by_color = {pdata["color"]: player_id for player_id, pdata in state["players"].items()}
        expected = {player_id: 0 for player_id in state["turn_order"]}
        for card in TactaGame.get_public_view(state, "p0")["placed_cards"]:
            if card["template_id"] == "start":
                continue
            expected[by_color[card["owner_color"]]] += card["visible_dots"]
        self.assertEqual(calculate_scores(state), expected)
        self.assertTrue(any(card["owner_color"] != state["players"]["p0"]["color"] for card in state["placed_cards"]))


class TactaVariantTests(unittest.TestCase):
    def test_sabotage_passes_simultaneously_and_keeps_printed_owner(self):
        state = TactaGame.init_game(
            {"mode": "sabotage", "active_suits": ["circle", "triangle"], "seed": 9},
            players(3),
        )
        self.assertEqual(state["phase"], "sabotage_choose")
        TactaGame.apply_action(state, "p0", {"type": "choose_pass_suit", "suit": "circle"})
        private_view = TactaGame.get_public_view(state, "p1")
        self.assertIsNone(private_view["your_pass_suit"])
        self.assertNotIn("pass_suit", private_view["players"][0])
        TactaGame.apply_action(state, "p1", {"type": "choose_pass_suit", "suit": "triangle"})
        events, error = TactaGame.apply_action(state, "p2", {"type": "choose_pass_suit", "suit": "circle"})
        self.assertIsNone(error)
        self.assertEqual(events[-1]["type"], "tacta:sabotage_started")
        self.assertEqual(state["phase"], "playing")
        self.assertTrue(all(len(pdata["deck"]) == 12 for pdata in state["players"].values()))
        for player_id, pdata in state["players"].items():
            self.assertTrue(all(card["controller_id"] == player_id for card in pdata["deck"]))
        self.assertTrue(any(card["owner_color"] != state["players"]["p0"]["color"] for card in state["players"]["p0"]["deck"]))
        ready = [pid for pid in state["turn_order"] if TactaGame.get_legal_actions(state, pid)]
        self.assertEqual(ready, [state["current_turn"]])
        self.assertEqual(TactaGame.get_legal_actions(state, state["current_turn"]), ["place_card"])

    def test_limited_space_waits_for_every_player_between_rounds(self):
        state = TactaGame.init_game({"mode": "limited_space", "seed": 11}, players(2))
        first_suit = state["suit_schedule"][0]
        while state["phase"] == "playing":
            player_id = state["current_turn"]
            action = TactaGame.bot_move(state, player_id)
            _, error = TactaGame.apply_action(state, player_id, action)
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_summary")
        self.assertEqual(state["last_round_summary"]["suit"], first_suit)
        final_board_count = len(state["placed_cards"])
        revision = state["board_revision"]
        TactaGame.apply_action(state, "p0", {"type": "next_round"})
        self.assertEqual(state["phase"], "round_summary")
        self.assertEqual(len(state["placed_cards"]), final_board_count)
        TactaGame.apply_action(state, "p1", {"type": "next_round"})
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["round_index"], 1)
        self.assertEqual(len(state["placed_cards"]), 1)
        self.assertGreater(state["board_revision"], revision)

    def test_full_game_ends_after_every_player_confirms(self):
        state = TactaGame.init_game({"mode": "standard", "seed": 31}, players(2))
        while state["phase"] == "playing":
            player_id = state["current_turn"]
            _, error = TactaGame.apply_action(state, player_id, TactaGame.bot_move(state, player_id))
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])
        self.assertEqual(TactaGame.get_legal_actions(state, "p0"), ["confirm_end"])
        results = state["final_results"]
        self.assertEqual(len(results["standings"]), 2)
        scores = [item["score"] for item in results["standings"]]
        self.assertEqual(scores, sorted(scores, reverse=True))
        for item in results["standings"]:
            self.assertEqual(len(item["cards"]), 18)
            self.assertEqual(item["score"], sum(card["visible"] for card in item["cards"]))
        TactaGame.apply_action(state, "p0", {"type": "confirm_end"})
        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])
        events, error = TactaGame.apply_action(state, "p1", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "game_over")
        self.assertTrue(state["game_over"])
        self.assertEqual(events[-1]["type"], "tacta:game_over")
        self.assertEqual(TactaGame.get_legal_actions(state, "p0"), [])
        self.assertIsNone(TactaGame.bot_move(state, "p0"))

    def test_bots_have_a_move_in_every_waiting_phase(self):
        state = TactaGame.init_game({"mode": "standard", "seed": 31}, players(2))
        while state["phase"] == "playing":
            player_id = state["current_turn"]
            TactaGame.apply_action(state, player_id, TactaGame.bot_move(state, player_id))
        for player_id in state["turn_order"]:
            self.assertTrue(TactaGame.get_legal_actions(state, player_id))
            self.assertEqual(TactaGame.bot_move(state, player_id), {"type": "confirm_end"})


class TactaViewTests(unittest.TestCase):
    def test_public_view_only_reveals_viewers_deck_ends(self):
        state = TactaGame.init_game({"seed": "privacy"}, players(2))
        view = TactaGame.get_public_view(state, "p0")
        own_ids = {card["card_id"] for card in view["outer_cards"]}
        self.assertEqual(own_ids, {state["players"]["p0"]["deck"][0]["card_id"], state["players"]["p0"]["deck"][-1]["card_id"]})
        opponent_ids = {card["card_id"] for card in state["players"]["p1"]["deck"]}
        self.assertTrue(own_ids.isdisjoint(opponent_ids))
        self.assertNotIn("deck", view["players"][1])
        self.assertNotIn("seed", view)
        self.assertNotIn("deck", view)
        self.assertEqual(view["turn_order"], ["p0", "p1"])
        self.assertEqual(view["catalog_version"], CATALOG_VERSION)

    def test_public_view_exposes_geometry_and_visibility(self):
        state = TactaGame.init_game({"seed": 17}, players(2))
        play_bot_moves(state, 4)
        view = TactaGame.get_public_view(state, "p0")
        self.assertEqual(len(view["slots"]), 12)
        self.assertEqual(len(view["shapes"]), 4)
        self.assertEqual(len(view["templates"]), 19)
        for card in view["placed_cards"]:
            self.assertIn("visible_dots", card)
            self.assertIn("total_dots", card)
            self.assertEqual(len(card["matrix"]), 6)
        self.assertEqual(len(view["log"]), 4)
        if view["current_turn"] == "p0":
            self.assertTrue(view["legal_placements"])
            self.assertEqual(view["legal_actions"], ["place_card"])
        else:
            self.assertEqual(view["legal_placements"], [])
            self.assertEqual(view["legal_actions"], [])

    def test_candidate_matrix_aligns_source_and_target_shapes(self):
        state = TactaGame.init_game({"seed": 17}, players(2))
        candidate = enumerate_legal_placements(state, state["current_turn"])[0]
        index = _board_index(state)
        target_item = index["by_id"][candidate["target_card_id"]]
        target = next(conn for conn in target_item["conns"] if conn["connector_id"] == candidate["target_connector_id"])
        source = next(
            conn
            for conn in _template_connectors(candidate["template_id"], candidate["face"])
            if conn["connector_id"] == candidate["source_connector_id"]
        )
        placed = [_apply_matrix(candidate["matrix"], point) for point in source["polygon"]]
        for placed_point in placed:
            closest = min(math.hypot(placed_point[0] - p[0], placed_point[1] - p[1]) for p in target["polygon"])
            self.assertLess(closest, 0.01)

    def test_outer_cards_are_the_two_deck_ends(self):
        state = TactaGame.init_game({"seed": 3}, players(2))
        deck = state["players"]["p0"]["deck"]
        outer = dict((deck_end, card["card_id"]) for deck_end, card in _outer_cards(state, "p0"))
        self.assertEqual(outer, {"top": deck[0]["card_id"], "bottom": deck[-1]["card_id"]})


class TactaSerializationTests(unittest.TestCase):
    def test_serialization_is_detached(self):
        state = TactaGame.init_game({"seed": 2}, players(2))
        payload = TactaGame.serialize(state)
        payload["players"]["p0"]["deck"].clear()
        self.assertEqual(len(state["players"]["p0"]["deck"]), 18)
        restored = TactaGame.deserialize(state)
        restored["placed_cards"].clear()
        self.assertEqual(len(state["placed_cards"]), 1)

    def test_deserialize_rejects_an_incompatible_catalog(self):
        state = TactaGame.init_game({"seed": 2}, players(2))
        payload = TactaGame.serialize(state)
        payload["catalog_version"] = CATALOG_VERSION - 1
        with self.assertRaises(ValueError):
            TactaGame.deserialize(payload)

    def test_state_stays_json_serializable(self):
        state = TactaGame.init_game({"mode": "limited_space", "seed": 2}, players(2))
        play_bot_moves(state, 5)
        encoded = json.dumps(state)
        self.assertIsInstance(encoded, str)


if __name__ == "__main__":
    unittest.main()
