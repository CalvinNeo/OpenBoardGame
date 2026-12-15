"""Catan (卡坦岛) rules, privacy, save/load and bot tests."""
import copy
import random
import unittest
from unittest import mock

from game.catan import (
    CatanGame,
    RESOURCES,
    _distance_ok,
    _longest_road,
    _port_rates,
    _produce,
    _update_largest_army,
    _update_longest_road,
    compute_vp,
)


def make_state(count=4, layout="beginner", seed=11):
    random.seed(seed)
    players = [
        {"player_id": f"p{index}", "name": f"Player {index}", "seat": index, "is_bot": False}
        for index in range(count)
    ]
    return CatanGame.init_game({"layout": layout}, players)


def act(state, player_id, action):
    action = {key: value for key, value in action.items() if key != "delay_ms"}
    return CatanGame.apply_action(state, player_id, action)


def finish_setup(state):
    while state["phase"] in ("setup_settlement", "setup_road"):
        player_id = state["active_player_id"]
        targets = CatanGame.get_public_view(state, player_id)["targets"]
        if state["phase"] == "setup_settlement":
            action = {"type": "place_setup_settlement", "vertex_id": targets["setup_settlement"][0]}
        else:
            action = {"type": "place_setup_road", "edge_id": targets["setup_road"][0]}
        _, error = act(state, player_id, action)
        assert error is None, error


def roll(state, first, second):
    with mock.patch("random.randint", side_effect=[first, second]):
        return act(state, state["active_player_id"], {"type": "roll_dice"})


def next_main_phase_for_first_player(state):
    """End the round and return to the first player's main phase."""
    act(state, state["active_player_id"], {"type": "end_turn"})
    for player_id in state["turn_order"][1:]:
        roll(state, 4, 4)
        act(state, player_id, {"type": "end_turn"})
    for player_id in state["turn_order"]:
        if player_id not in state["review_ready"]:
            act(state, player_id, {"type": "confirm_review"})
    roll(state, 4, 4)


def chain(state, start, length):
    """A simple path of the requested number of edges starting at start."""
    board = state["board"]
    edges, visited, current = [], {start}, start
    for _ in range(length):
        for edge_id in board["vertices"][current]["edges"]:
            edge = board["edges"][edge_id]
            neighbor = edge["b"] if edge["a"] == current else edge["a"]
            if neighbor not in visited:
                edges.append(edge_id)
                visited.add(neighbor)
                current = neighbor
                break
        else:
            break
    return edges


def pick_other(resource):
    return next(item for item in RESOURCES if item != resource)


class CatanTopologyTests(unittest.TestCase):
    def test_standard_board_shape(self):
        state = make_state()
        board = state["board"]
        self.assertEqual(len(board["hexes"]), 19)
        self.assertEqual(len(board["vertices"]), 54)
        self.assertEqual(len(board["edges"]), 72)
        self.assertEqual(len(board["ports"]), 9)
        self.assertEqual(sum(1 for edge in board["edges"].values() if len(edge["hexes"]) == 1), 30)
        self.assertTrue(all(len(tile["vertices"]) == 6 for tile in board["hexes"].values()))
        desert = [tile for tile in board["hexes"].values() if tile["terrain"] == "desert"]
        self.assertEqual(len(desert), 1)
        self.assertEqual(board["robber"], desert[0]["id"])

    def test_beginner_layout_matches_the_rulebook(self):
        state = make_state(layout="beginner")
        board = state["board"]
        numbers = sorted(tile["number"] for tile in board["hexes"].values() if tile["number"])
        self.assertEqual(numbers, [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12])
        top = sorted(
            (tile for tile in board["hexes"].values() if tile["r"] == -2),
            key=lambda tile: tile["q"],
        )
        self.assertEqual([(tile["terrain"], tile["number"]) for tile in top],
                         [("mountains", 10), ("pasture", 2), ("forest", 9)])
        centre = next(tile for tile in board["hexes"].values() if (tile["q"], tile["r"]) == (0, 0))
        self.assertEqual(centre["terrain"], "desert")

    def test_random_layout_uses_every_tile_and_token(self):
        state = make_state(layout="random", seed=3)
        board = state["board"]
        counts = {}
        for tile in board["hexes"].values():
            counts[tile["terrain"]] = counts.get(tile["terrain"], 0) + 1
        self.assertEqual(counts, {"forest": 4, "hills": 3, "pasture": 4, "fields": 4, "mountains": 3, "desert": 1})
        self.assertEqual(sorted(tile["number"] for tile in board["hexes"].values() if tile["number"]),
                         [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12])

    def test_player_count_is_validated(self):
        with self.assertRaises(ValueError):
            CatanGame.init_game({}, [{"player_id": "a", "seat": 0}, {"player_id": "b", "seat": 1}])


class CatanSetupTests(unittest.TestCase):
    def test_snake_draft_and_starting_resources(self):
        state = make_state()
        order = state["setup"]["order"]
        self.assertEqual(order, ["p0", "p1", "p2", "p3", "p3", "p2", "p1", "p0"])
        seen = []
        second_vertices = {}
        while state["phase"] in ("setup_settlement", "setup_road"):
            player_id = state["active_player_id"]
            targets = CatanGame.get_public_view(state, player_id)["targets"]
            if state["phase"] == "setup_settlement":
                vertex_id = targets["setup_settlement"][0]
                seen.append(player_id)
                if len(seen) > 4:
                    second_vertices[player_id] = vertex_id
                _, error = act(state, player_id, {"type": "place_setup_settlement", "vertex_id": vertex_id})
            else:
                _, error = act(state, player_id, {"type": "place_setup_road", "edge_id": targets["setup_road"][0]})
            self.assertIsNone(error)
        self.assertEqual(seen, order)
        self.assertEqual(state["phase"], "roll")
        self.assertEqual(state["active_player_id"], "p0")
        self.assertEqual(state["turn_no"], 1)
        board = state["board"]
        for player_id, vertex_id in second_vertices.items():
            expected = {resource: 0 for resource in RESOURCES}
            for hex_id in board["vertices"][vertex_id]["hexes"]:
                resource = board["hexes"][hex_id]["resource"]
                if resource:
                    expected[resource] += 1
            self.assertEqual(state["players"][player_id]["hand"], expected)
        self.assertGreater(sum(state["players"]["p0"]["hand"].values()), 0)

    def test_distance_rule_blocks_neighbouring_intersections(self):
        state = make_state()
        vertex_id = CatanGame.get_public_view(state, "p0")["targets"]["setup_settlement"][0]
        _, error = act(state, "p0", {"type": "place_setup_settlement", "vertex_id": vertex_id})
        self.assertIsNone(error)
        board = state["board"]
        for neighbor in board["vertices"][vertex_id]["adjacent"]:
            self.assertFalse(_distance_ok(board, neighbor))
        _, error = act(state, "p0", {"type": "place_setup_settlement", "vertex_id": vertex_id})
        self.assertEqual(error, "action is not legal now")

    def test_setup_road_must_touch_the_new_settlement(self):
        state = make_state()
        vertex_id = CatanGame.get_public_view(state, "p0")["targets"]["setup_settlement"][0]
        act(state, "p0", {"type": "place_setup_settlement", "vertex_id": vertex_id})
        board = state["board"]
        far = next(
            edge_id for edge_id, edge in board["edges"].items()
            if vertex_id not in (edge["a"], edge["b"])
        )
        _, error = act(state, "p0", {"type": "place_setup_road", "edge_id": far})
        self.assertIsNotNone(error)
        near = board["vertices"][vertex_id]["edges"][0]
        _, error = act(state, "p0", {"type": "place_setup_road", "edge_id": near})
        self.assertIsNone(error)
        self.assertEqual(state["active_player_id"], "p1")


class CatanTurnTests(unittest.TestCase):
    def test_production_respects_buildings_and_the_robber(self):
        state = make_state()
        finish_setup(state)
        board = state["board"]
        target = next(tile for tile in board["hexes"].values() if tile["number"] == 8)
        resource = target["resource"]
        board["buildings"][target["vertices"][0]] = {"owner": "p0", "kind": "settlement"}
        board["buildings"][target["vertices"][1]] = {"owner": "p1", "kind": "city"}
        for player in state["players"].values():
            player["hand"] = {item: 0 for item in RESOURCES}
        entries, granted = _produce(state, 8)
        self.assertTrue(any(entry["hex_id"] == target["id"] for entry in entries))
        self.assertGreaterEqual(granted["p0"][resource], 1)
        self.assertGreaterEqual(granted["p1"][resource], 2)
        self.assertEqual(state["players"]["p0"]["hand"][resource], granted["p0"][resource])
        self.assertEqual(state["players"]["p1"]["hand"][resource], granted["p1"][resource])
        board["robber"] = target["id"]
        for player in state["players"].values():
            player["hand"] = {item: 0 for item in RESOURCES}
        entries, granted = _produce(state, 8)
        self.assertFalse(any(entry["hex_id"] == target["id"] for entry in entries))
        self.assertEqual(state["players"]["p1"]["hand"][resource], 0)

    def test_seven_forces_half_hand_discards_then_the_robber(self):
        state = make_state()
        finish_setup(state)
        for player in state["players"].values():
            player["hand"] = {item: 0 for item in RESOURCES}
        state["players"]["p1"]["hand"] = {"brick": 4, "lumber": 2, "wool": 1, "grain": 1, "ore": 1}
        state["players"]["p2"]["hand"]["brick"] = 1
        bank_brick = state["bank"]["brick"]
        _, error = roll(state, 3, 4)
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "discard")
        self.assertEqual(state["pending_discards"], {"p1": 4})
        _, error = act(state, "p2", {"type": "discard", "bundle": {"brick": 1}})
        self.assertIsNotNone(error)
        _, error = act(state, "p1", {"type": "discard", "bundle": {"brick": 2}})
        self.assertIsNotNone(error)
        _, error = act(state, "p1", {"type": "discard", "bundle": {"brick": 3, "lumber": 1}})
        self.assertIsNone(error)
        self.assertEqual(sum(state["players"]["p1"]["hand"].values()), 5)
        self.assertEqual(state["phase"], "robber_move")
        self.assertEqual(state["bank"]["brick"], bank_brick + 3)

    def test_robber_steals_from_the_only_victim_or_asks_who(self):
        state = make_state()
        finish_setup(state)
        for player in state["players"].values():
            player["hand"] = {item: 0 for item in RESOURCES}
        board = state["board"]
        tile = board["hexes"][board["hex_order"][0]]
        board["buildings"][tile["vertices"][0]] = {"owner": "p1", "kind": "settlement"}
        state["players"]["p1"]["hand"]["ore"] = 2
        _, error = roll(state, 2, 5)
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "robber_move")
        with mock.patch("random.choice", return_value="ore"):
            _, error = act(state, "p0", {"type": "move_robber", "hex_id": tile["id"]})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "main")
        self.assertEqual(state["players"]["p1"]["hand"]["ore"], 1)
        self.assertEqual(state["players"]["p0"]["hand"]["ore"], 1)

        board = state["board"]
        tile = board["hexes"][board["hex_order"][0]]
        board["buildings"][tile["vertices"][1]] = {"owner": "p2", "kind": "settlement"}
        state["players"]["p2"]["hand"]["wool"] = 1
        board["robber"] = board["hex_order"][1]
        state["phase"] = "robber_move"
        state["robber_return_phase"] = "main"
        _, error = act(state, "p0", {"type": "move_robber", "hex_id": tile["id"]})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "robber_steal")
        _, error = act(state, "p0", {"type": "choose_steal_target", "target_player_id": "p3"})
        self.assertIsNotNone(error)
        with mock.patch("random.choice", return_value="wool"):
            _, error = act(state, "p0", {"type": "choose_steal_target", "target_player_id": "p2"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "main")
        self.assertEqual(state["players"]["p0"]["hand"]["wool"], 1)

    def test_build_costs_distance_rule_and_city_upgrade(self):
        state = make_state()
        finish_setup(state)
        roll(state, 4, 4)
        player = state["players"]["p0"]
        player["hand"] = {"brick": 2, "lumber": 2, "wool": 1, "grain": 3, "ore": 3}
        board = state["board"]
        own_vertices = {
            vertex_id for vertex_id, building in board["buildings"].items()
            if building["owner"] == "p0"
        }
        road_edge = target_vertex = None
        for edge_id in CatanGame.get_public_view(state, "p0")["targets"]["road"]:
            edge = board["edges"][edge_id]
            for vertex_id in (edge["a"], edge["b"]):
                if vertex_id not in own_vertices and _distance_ok(board, vertex_id):
                    road_edge, target_vertex = edge_id, vertex_id
                    break
            if road_edge:
                break
        self.assertIsNotNone(road_edge)
        _, error = act(state, "p0", {"type": "build_road", "edge_id": road_edge})
        self.assertIsNone(error)
        player = state["players"]["p0"]
        self.assertEqual(player["hand"]["brick"], 1)
        self.assertEqual(player["hand"]["lumber"], 1)
        vertices = CatanGame.get_public_view(state, "p0")["targets"]["settlement"]
        self.assertIn(target_vertex, vertices)
        _, error = act(state, "p0", {"type": "build_settlement", "vertex_id": target_vertex})
        self.assertIsNone(error)
        player = state["players"]["p0"]
        self.assertEqual(player["hand"], {"brick": 0, "lumber": 0, "wool": 0, "grain": 2, "ore": 3})
        own = next(
            vertex_id for vertex_id, building in state["board"]["buildings"].items()
            if building["owner"] == "p0" and building["kind"] == "settlement"
        )
        _, error = act(state, "p0", {"type": "build_city", "vertex_id": own})
        self.assertIsNone(error)
        player = state["players"]["p0"]
        self.assertEqual(state["board"]["buildings"][own]["kind"], "city")
        self.assertEqual(player["settlements_left"], 3)
        self.assertEqual(player["cities_left"], 3)

    def test_road_may_not_continue_through_an_opponent_building(self):
        state = make_state()
        finish_setup(state)
        roll(state, 4, 4)
        board = state["board"]
        free_end = beyond = None
        for road_id, owner in board["roads"].items():
            if owner != "p0":
                continue
            road = board["edges"][road_id]
            for vertex_id in (road["a"], road["b"]):
                if vertex_id in board["buildings"]:
                    continue
                candidates = [
                    edge_id for edge_id in board["vertices"][vertex_id]["edges"]
                    if edge_id != road_id and edge_id not in board["roads"]
                ]
                if candidates:
                    free_end, beyond = vertex_id, candidates
                    break
            if free_end:
                break
        self.assertIsNotNone(free_end)
        legal = CatanGame.get_public_view(state, "p0")["targets"]["road"]
        self.assertTrue(set(beyond) & set(legal))
        board["buildings"][free_end] = {"owner": "p1", "kind": "settlement"}
        legal = CatanGame.get_public_view(state, "p0")["targets"]["road"]
        self.assertFalse(set(beyond) & set(legal))

    def test_round_review_pauses_after_a_full_round(self):
        state = make_state()
        finish_setup(state)
        roll(state, 4, 4)
        _, error = act(state, "p0", {"type": "end_turn"})
        self.assertIsNone(error)
        for player_id in ("p1", "p2", "p3"):
            self.assertEqual(state["active_player_id"], player_id)
            roll(state, 4, 4)
            _, error = act(state, player_id, {"type": "end_turn"})
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_review")
        self.assertEqual(state["review_ready"], [])
        for player_id in ("p0", "p1"):
            self.assertIn("confirm_review", CatanGame.get_legal_actions(state, player_id))
            _, error = act(state, player_id, {"type": "confirm_review"})
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_review")
        act(state, "p2", {"type": "confirm_review"})
        act(state, "p3", {"type": "confirm_review"})
        self.assertEqual(state["phase"], "roll")
        self.assertEqual(state["active_player_id"], "p0")
        self.assertEqual(state["turn_no"], 5)
        self.assertEqual(state["round_no"], 2)
        self.assertTrue(state["last_round_summary"])


class CatanDevelopmentCardTests(unittest.TestCase):
    def _main(self):
        state = make_state()
        finish_setup(state)
        roll(state, 4, 4)
        return state

    def test_a_card_cannot_be_played_the_turn_it_was_bought(self):
        state = self._main()
        state["players"]["p0"]["hand"] = {"brick": 0, "lumber": 0, "wool": 1, "grain": 1, "ore": 1}
        state["dev_deck"][-1] = "knight"
        _, error = act(state, "p0", {"type": "buy_dev_card"})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["dev_cards"][-1]["kind"], "knight")
        self.assertNotIn("play_dev_card", CatanGame.get_legal_actions(state, "p0"))
        _, error = act(state, "p0", {"type": "play_dev_card", "kind": "knight"})
        self.assertIsNotNone(error)

    def test_knight_moves_the_robber_and_counts_toward_largest_army(self):
        state = self._main()
        player = state["players"]["p0"]
        player["dev_cards"] = [
            {"id": "d1", "kind": "knight", "bought_turn": 0, "played": False},
            {"id": "d2", "kind": "knight", "bought_turn": 0, "played": False},
        ]
        next_main_phase_for_first_player(state)
        player = state["players"]["p0"]
        board = state["board"]
        tile = board["hexes"][board["hex_order"][0]]
        board["buildings"][tile["vertices"][0]] = {"owner": "p1", "kind": "settlement"}
        state["players"]["p1"]["hand"]["grain"] = 1
        _, error = act(state, "p0", {"type": "play_dev_card", "kind": "knight"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "robber_move")
        _, error = act(state, "p0", {"type": "move_robber", "hex_id": tile["id"]})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "main")
        player = state["players"]["p0"]
        self.assertEqual(player["knights_played"], 1)
        self.assertNotIn("play_dev_card", CatanGame.get_legal_actions(state, "p0"))
        for extra in (2, 3):
            player = state["players"]["p0"]
            board = state["board"]
            player["dev_cards"].append({"id": f"d{extra}", "kind": "knight", "bought_turn": 1, "played": False})
            player["dev_played_this_turn"] = False
            _, error = act(state, "p0", {"type": "play_dev_card", "kind": "knight"})
            self.assertIsNone(error)
            board = state["board"]
            player = state["players"]["p0"]
            target_hex = board["hex_order"][1 + player["knights_played"] % 10]
            _, error = act(state, "p0", {"type": "move_robber", "hex_id": target_hex})
            self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["knights_played"], 3)
        self.assertEqual(state["largest_army_holder"], "p0")

    def test_road_building_places_two_free_roads(self):
        state = self._main()
        state["players"]["p0"]["dev_cards"] = [
            {"id": "d1", "kind": "road_building", "bought_turn": 0, "played": False}
        ]
        next_main_phase_for_first_player(state)
        roads_before = len(state["board"]["roads"])
        _, error = act(state, "p0", {"type": "play_dev_card", "kind": "road_building"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "road_building")
        for _ in range(2):
            edge_id = CatanGame.get_public_view(state, "p0")["targets"]["free_road"][0]
            _, error = act(state, "p0", {"type": "place_free_road", "edge_id": edge_id})
            self.assertIsNone(error)
        self.assertEqual(len(state["board"]["roads"]), roads_before + 2)
        self.assertEqual(state["phase"], "main")

    def test_year_of_plenty_and_monopoly(self):
        state = self._main()
        state["players"]["p0"]["dev_cards"] = [
            {"id": "d1", "kind": "year_of_plenty", "bought_turn": 0, "played": False},
            {"id": "d2", "kind": "monopoly", "bought_turn": 0, "played": False},
        ]
        next_main_phase_for_first_player(state)
        player = state["players"]["p0"]
        before = player["hand"]["ore"]
        _, error = act(state, "p0", {"type": "play_dev_card", "kind": "year_of_plenty"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "year_of_plenty")
        _, error = act(state, "p0", {"type": "choose_year_of_plenty", "resources": ["ore", "ore"]})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["hand"]["ore"], before + 2)
        self.assertEqual(state["phase"], "main")

        player = state["players"]["p0"]
        for other in state["players"].values():
            other["hand"]["wool"] = 0
        state["players"]["p1"]["hand"]["wool"] = 3
        state["players"]["p2"]["hand"]["wool"] = 2
        player["dev_played_this_turn"] = False
        _, error = act(state, "p0", {"type": "play_dev_card", "kind": "monopoly"})
        self.assertIsNone(error)
        _, error = act(state, "p0", {"type": "choose_monopoly", "resource": "wool"})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["hand"]["wool"], 5)
        self.assertEqual(state["players"]["p1"]["hand"]["wool"], 0)


class CatanScoringTests(unittest.TestCase):
    def test_longest_road_and_broken_continuity(self):
        state = make_state()
        board = state["board"]
        start = board["hexes"][board["hex_order"][9]]["vertices"][0]
        edges = chain(state, start, 5)
        self.assertEqual(len(edges), 5)
        for edge_id in edges:
            board["roads"][edge_id] = "p0"
        _update_longest_road(state, [])
        self.assertEqual(state["longest_road_holder"], "p0")
        self.assertEqual(state["road_lengths"]["p0"], 5)
        self.assertEqual(compute_vp(state, "p0", include_hidden=False), 2)
        middle = board["edges"][edges[2]]["a"]
        board["buildings"][middle] = {"owner": "p1", "kind": "settlement"}
        self.assertLess(_longest_road(state, "p0"), 5)
        _update_longest_road(state, [])
        self.assertIsNone(state["longest_road_holder"])

    def test_largest_army_needs_three_knights_and_moves_on_a_lead(self):
        state = make_state()
        state["players"]["p0"]["knights_played"] = 3
        state["players"]["p1"]["knights_played"] = 2
        _update_largest_army(state, [])
        self.assertEqual(state["largest_army_holder"], "p0")
        state["players"]["p1"]["knights_played"] = 4
        _update_largest_army(state, [])
        self.assertEqual(state["largest_army_holder"], "p1")
        state["players"]["p0"]["knights_played"] = 4
        _update_largest_army(state, [])
        self.assertEqual(state["largest_army_holder"], "p1")

    def test_ten_points_ends_the_game_and_everyone_confirms(self):
        state = make_state()
        finish_setup(state)
        roll(state, 4, 4)
        board = state["board"]
        player = state["players"]["p0"]
        player["hand"] = {"brick": 1, "lumber": 1, "wool": 1, "grain": 2, "ore": 3}
        player["dev_cards"] = [
            {"id": "d1", "kind": "victory_point", "bought_turn": 0, "played": False}
        ]
        board["buildings"]["v0"] = {"owner": "p0", "kind": "city"}
        injected = 0
        for vertex_id in sorted(board["vertices"]):
            if injected >= 9:
                break
            if vertex_id not in board["buildings"]:
                board["buildings"][vertex_id] = {"owner": "p0", "kind": "settlement"}
                injected += 1
        board["roads"][board["vertices"]["v0"]["edges"][0]] = "p0"
        own = next(
            vertex_id for vertex_id, building in board["buildings"].items()
            if building["owner"] == "p0" and building["kind"] == "settlement"
        )
        _, error = act(state, "p0", {"type": "build_city", "vertex_id": own})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(state["winner_ids"], ["p0"])
        self.assertEqual(state["phase"], "final_review")
        scores = state["final_scores"]
        self.assertEqual(scores["p0"]["total"], compute_vp(state, "p0"))
        self.assertGreaterEqual(scores["p0"]["total"], 10)
        self.assertEqual(CatanGame.get_legal_actions(state, "p0"), ["confirm_end"])
        self.assertNotIn("play_again", CatanGame.get_legal_actions(state, "p0"))
        _, error = act(state, "p0", {"type": "play_again"})
        self.assertIsNotNone(error)
        hidden_view = CatanGame.get_public_view(state, "p1")
        self.assertEqual(
            hidden_view["players"][0]["vp"], hidden_view["players"][0]["public_vp"] + 1,
            "the score sheet reveals every point during the final review",
        )
        for player_id in ("p0", "p1", "p2", "p3"):
            self.assertIn("confirm_end", CatanGame.get_legal_actions(state, player_id))
            _, error = act(state, player_id, {"type": "confirm_end"})
            self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(CatanGame.get_legal_actions(state, "p1"), ["play_again"])
        self.assertIn("play_again", CatanGame.get_legal_actions(state, "p1"))
        _, error = act(state, "p1", {"type": "play_again"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(state["phase"], "setup_settlement")
        self.assertEqual(state["turn_order"], ["p0", "p1", "p2", "p3"])


class CatanTradeTests(unittest.TestCase):
    def _main(self):
        state = make_state()
        finish_setup(state)
        roll(state, 4, 4)
        return state

    def test_bank_and_port_rates(self):
        state = self._main()
        board = state["board"]
        port = next(item for item in board["ports"].values() if item["kind"] == "2:1")
        generic = next(item for item in board["ports"].values() if item["kind"] == "3:1")
        board["buildings"][port["vertices"][0]] = {"owner": "p0", "kind": "settlement"}
        board["buildings"][generic["vertices"][0]] = {"owner": "p0", "kind": "settlement"}
        rates = _port_rates(state, "p0")
        self.assertEqual(rates[port["resource"]], 2)
        self.assertEqual(rates[pick_other(port["resource"])], 3)
        self.assertEqual(_port_rates(make_state(), "p1"), {resource: 4 for resource in RESOURCES})
        wanted = pick_other(port["resource"])
        hand = {resource: 0 for resource in RESOURCES}
        hand[port["resource"]] = 2
        hand[wanted] = 3
        state["players"]["p0"]["hand"] = hand
        _, error = act(state, "p0", {
            "type": "bank_trade", "give_resource": port["resource"], "get_resource": wanted,
        })
        self.assertIsNone(error)
        self.assertEqual(sum(state["players"]["p0"]["hand"].values()), 4)
        _, error = act(state, "p0", {"type": "bank_trade", "give_resource": "ore", "get_resource": "brick"})
        self.assertIsNotNone(error)

    def test_player_trade_offer_response_and_confirmation(self):
        state = self._main()
        state["players"]["p0"]["hand"] = {"brick": 2, "lumber": 0, "wool": 0, "grain": 0, "ore": 0}
        state["players"]["p1"]["hand"] = {"brick": 0, "lumber": 0, "wool": 0, "grain": 2, "ore": 0}
        state["players"]["p2"]["hand"] = {resource: 0 for resource in RESOURCES}
        _, error = act(state, "p0", {"type": "propose_trade", "give_bundle": {"brick": 1}, "want_bundle": {"grain": 1}})
        self.assertIsNone(error)
        self.assertEqual(state["trade"]["offer"]["from"], "p0")
        self.assertIn("respond_trade", CatanGame.get_legal_actions(state, "p1"))
        self.assertNotIn("respond_trade", CatanGame.get_legal_actions(state, "p0"))
        _, error = act(state, "p2", {"type": "respond_trade", "response": "accept"})
        self.assertIsNotNone(error)
        _, error = act(state, "p1", {"type": "respond_trade", "response": "accept"})
        self.assertIsNone(error)
        _, error = act(state, "p0", {"type": "confirm_trade", "target_player_id": "p2"})
        self.assertIsNotNone(error)
        _, error = act(state, "p0", {"type": "confirm_trade", "target_player_id": "p1"})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["hand"]["grain"], 1)
        self.assertEqual(state["players"]["p0"]["hand"]["brick"], 1)
        self.assertEqual(state["players"]["p1"]["hand"]["brick"], 1)
        self.assertIsNone(state["trade"]["offer"])

    def test_declined_trade_can_be_withdrawn(self):
        state = self._main()
        state["players"]["p0"]["hand"] = {"brick": 1, "lumber": 0, "wool": 0, "grain": 0, "ore": 0}
        act(state, "p0", {"type": "propose_trade", "give_bundle": {"brick": 1}, "want_bundle": {"ore": 1}})
        _, error = act(state, "p1", {"type": "respond_trade", "response": "decline"})
        self.assertIsNone(error)
        self.assertNotIn("confirm_trade", CatanGame.get_legal_actions(state, "p0"))
        _, error = act(state, "p0", {"type": "cancel_trade"})
        self.assertIsNone(error)
        self.assertIsNone(state["trade"]["offer"])


class CatanViewTests(unittest.TestCase):
    def test_hidden_information_stays_private(self):
        state = make_state()
        finish_setup(state)
        roll(state, 4, 4)
        state["players"]["p1"]["hand"] = {"brick": 5, "lumber": 0, "wool": 0, "grain": 0, "ore": 0}
        state["players"]["p1"]["dev_cards"] = [
            {"id": "d1", "kind": "victory_point", "bought_turn": 0, "played": False},
            {"id": "d2", "kind": "monopoly", "bought_turn": 0, "played": False},
        ]
        view = CatanGame.get_public_view(state, "p0")
        rival = next(player for player in view["players"] if player["player_id"] == "p1")
        self.assertEqual(rival["hand_count"], 5)
        self.assertEqual(rival["dev_card_count"], 2)
        self.assertIsNone(rival["vp_cards"])
        self.assertNotIn("hand", rival)
        own_view = CatanGame.get_public_view(state, "p1")
        own = next(player for player in own_view["players"] if player["player_id"] == "p1")
        self.assertEqual(own["vp_cards"], 1)
        self.assertEqual(own["vp"], own["public_vp"] + 1)
        self.assertEqual(rival["vp"], rival["public_vp"])
        self.assertEqual(len(own_view["your_dev_cards"]), 2)
        self.assertNotIn("dev_deck", view)
        self.assertEqual(view["dev_deck_count"], 25)

    def test_serialize_round_trip_and_rejects_bad_payloads(self):
        state = make_state()
        finish_setup(state)
        roll(state, 4, 4)
        payload = CatanGame.serialize(state)
        restored = CatanGame.deserialize(copy.deepcopy(payload))
        self.assertEqual(restored["phase"], state["phase"])
        self.assertEqual(restored["board"]["buildings"], state["board"]["buildings"])
        self.assertEqual(CatanGame.get_public_view(restored, "p0"), CatanGame.get_public_view(state, "p0"))
        with self.assertRaises(ValueError):
            CatanGame.deserialize({"game_id": "catan"})


class CatanBotTests(unittest.TestCase):
    def test_bots_finish_a_full_three_player_game(self):
        random.seed(42)
        players = [
            {"player_id": f"p{index}", "name": f"Bot {index}", "seat": index, "is_bot": True}
            for index in range(3)
        ]
        state = CatanGame.init_game({"layout": "random"}, players)
        steps = 0
        while not state["game_over"] and steps < 5000:
            for player in players:
                player_id = player["player_id"]
                if not CatanGame.get_legal_actions(state, player_id):
                    continue
                action = CatanGame.bot_move(state, player_id)
                if not action:
                    continue
                _, error = act(state, player_id, action)
                self.assertIsNone(error, f"{player_id} {action}: {error}")
                steps += 1
                if state["game_over"]:
                    break
        self.assertTrue(state["game_over"])
        self.assertEqual(len(state["winner_ids"]), 1)
        self.assertGreaterEqual(compute_vp(state, state["winner_ids"][0]), 10)
        self.assertEqual(len(state["final_scores"]), 3)

    def test_bot_answers_a_trade_offer(self):
        state = make_state()
        finish_setup(state)
        roll(state, 4, 4)
        state["players"]["p0"]["hand"] = {"brick": 2, "lumber": 0, "wool": 0, "grain": 0, "ore": 0}
        state["players"]["p1"]["hand"] = {"brick": 0, "lumber": 2, "wool": 1, "grain": 1, "ore": 0}
        act(state, "p0", {"type": "propose_trade", "give_bundle": {"brick": 1}, "want_bundle": {"grain": 1}})
        action = CatanGame.bot_move(state, "p1")
        self.assertEqual(action["type"], "respond_trade")
        _, error = act(state, "p1", action)
        self.assertIsNone(error)
        self.assertIn(state["trade"]["responses"]["p1"], ("accept", "decline"))


if __name__ == "__main__":
    unittest.main()
