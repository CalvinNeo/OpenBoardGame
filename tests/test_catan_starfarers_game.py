import copy
import unittest

import jsonschema

from game.catan_starfarers import (
    CatanStarfarersGame,
    RESOURCE_TOTAL,
    UPGRADE_LIMITS,
    UPGRADE_TOTALS,
    _apply_encounter_effects,
    _assert_state,
    _initial_state,
    _resolve_production,
    _start_flight,
    compute_vp,
)
from game.catan_starfarers_data import ENCOUNTERS, FRIENDSHIP_CARDS, MAP_GRAPH, RESOURCE_TYPES
from game.definitions import CATAN_STARFARERS_ACTION_SCHEMA


def make_players(count=3, bots=()):
    return [
        {
            "player_id": f"p{index}",
            "name": f"Player {index}",
            "seat": index,
            "is_bot": index in bots,
        }
        for index in range(count)
    ]


def move_supply_to_hand(state, player_id, resource, count):
    state["resource_supply"][resource] -= count
    state["players"][player_id]["hand"][resource] += count


class CatanStarfarersGameTests(unittest.TestCase):
    def make_state(self, mode="beginner", count=3, language="en"):
        return _initial_state(
            {"setup_mode": mode, "language": language},
            make_players(count),
            rng_seed="starfarers-test-seed",
        )

    def assert_conserved(self, state):
        _assert_state(state)
        for resource in RESOURCE_TYPES:
            total = state["resource_supply"][resource]
            total += sum(card == resource for card in state["reserve_deck"])
            total += sum(player["hand"][resource] for player in state["players"].values())
            self.assertEqual(total, RESOURCE_TOTAL)
        for upgrade, expected in UPGRADE_TOTALS.items():
            total = state["upgrade_supply"][upgrade]
            total += sum(player["upgrades"][upgrade] for player in state["players"].values())
            self.assertEqual(total, expected)

    def enter_flight(self, state, node_id, remaining, *, ship_kind="colony"):
        ship = next(ship for ship in state["board"]["ships"].values() if ship["player_id"] == "p0")
        if ship_kind != ship["kind"]:
            state["players"]["p0"]["supply"]["colonies"] += 1
            state["players"]["p0"]["supply"]["trade_stations"] -= 1
        ship.update(node_id=node_id, kind=ship_kind)
        state["phase"] = "flight"
        state["flight"] = {
            "balls": ["yellow", "blue"], "base_speed": 3, "speed": 4,
            "movement_remaining": {ship["id"]: remaining}, "finished_ship_ids": [],
            "revealed_sector_ids": [], "cleared_sector_ids": [],
        }
        return ship["id"]

    def apply(self, state, **action):
        events, error = CatanStarfarersGame.apply_action(state, "p0", action)
        self.assertIsNone(error, action)
        return events

    def set_upgrades(self, state, upgrade, amount):
        installed = state["players"]["p0"]["upgrades"]
        state["upgrade_supply"][upgrade] -= amount - installed[upgrade]
        installed[upgrade] = amount

    def test_initial_state_has_four_vp_and_conserves_components(self):
        state = self.make_state()

        self.assertEqual(state["phase"], "production")
        self.assertEqual(len(state["board"]["sectors"]), 15)
        self.assertEqual(len(state["encounter_draw"]), len(ENCOUNTERS))
        self.assertTrue(all(compute_vp(state, player_id) == 4 for player_id in state["turn_order"]))
        self.assert_conserved(state)

    def test_wild_space_hides_contents_and_keeps_removed_sector_private(self):
        state = self.make_state("wild_space")
        view = CatanStarfarersGame.get_public_view(state, "p0")

        self.assertTrue(any(sector["kind"] == "hidden" for sector in view["board"]["sectors"]))
        self.assertNotIn("rng_seed", view)
        self.assertNotIn("removed_sector", view["board"])
        self.assertFalse(any("resource" in player for player in view["players"] if player["player_id"] != "p0"))
        hidden = {sector["node_id"] for sector in view["board"]["sectors"] if sector["kind"] == "hidden"}
        self.assertTrue(all("planets" not in sector for sector in view["board"]["sectors"] if sector["node_id"] in hidden))
        self.assertFalse(any(node.get("slot_id") in hidden for node in view["board"]["nodes"]))
        self.assertFalse(any("planet_indices" in node for node in view["board"]["nodes"] if node["id"] in hidden))

    def test_strategic_discs_and_explorer_internal_sites_reveal_only_on_arrival(self):
        for mode in ("strategic", "explorer"):
            with self.subTest(mode=mode):
                state = self.make_state(mode)
                ship_id = self.enter_flight(state, "n09", 1, ship_kind="trade")
                before = CatanStarfarersGame.get_public_view(state, "p0")
                target = next(sector for sector in before["board"]["sectors"] if sector["node_id"] == "n10")
                if mode == "strategic":
                    self.assertTrue(all(planet["number"] is None and planet["obstacle"] is None for planet in target["planets"]))
                else:
                    self.assertNotIn("planets", target)
                self.assertIn("n10", before["legal_move_targets"][ship_id])
                self.apply(state, type="move_ship_step", ship_id=ship_id, node_id="n10")
                self.assertEqual(state["flight"]["movement_remaining"][ship_id], 0)
                public = CatanStarfarersGame.get_public_view(state, "p0")["board"]
                planets = next(sector["planets"] for sector in public["sectors"] if sector["node_id"] == "n10")
                self.assertEqual([planet["number"] for planet in planets], [None, 3, 9])
                self.assertEqual(planets[0]["obstacle"], {"kind": "pirate", "strength": 4})
                self.assertIn("n10-colony-1", {node["id"] for node in public["nodes"]})

    def test_production_uses_both_neighbors_at_home_and_on_frontier(self):
        state = self.make_state()
        self.assertEqual(_resolve_production(state, 6)["p0"]["food"], 2)
        self.assertEqual(_resolve_production(state, 8)["p0"]["carbon"], 2)
        self.assertEqual(_resolve_production(state, 5)["p0"]["ore"], 2)
        ship_id = self.enter_flight(state, "n01-colony-0", 0)
        self.apply(state, type="establish_colony", ship_id=ship_id)
        self.assertEqual(_resolve_production(state, 5)["p0"]["ore"], 3)
        self.assertEqual(_resolve_production(state, 6)["p0"]["carbon"], 1)
        self.assertEqual(_resolve_production(state, 3)["p0"]["food"], 0)
        self.assert_conserved(state)

    def test_obstacle_blocks_only_its_planet_and_adjacent_colony_sites(self):
        state = self.make_state()
        ship_id = self.enter_flight(state, "n10-colony-1", 0)
        self.apply(state, type="establish_colony", ship_id=ship_id)
        self.assertEqual(_resolve_production(state, 3)["p0"]["fuel"], 1)
        self.assertEqual(_resolve_production(state, 9)["p0"]["goods"], 1)
        state = self.make_state()
        ship_id = self.enter_flight(state, "n09", 2)
        self.apply(state, type="move_ship_step", ship_id=ship_id, node_id="n10")
        self.apply(state, type="move_ship_step", ship_id=ship_id, node_id="n10-colony-0")
        self.assertNotIn("establish_colony", CatanStarfarersGame.get_legal_actions(state, "p0"))
        self.set_upgrades(state, "cannon", 4)
        ship_id = self.enter_flight(state, "n09", 2)
        events = self.apply(state, type="move_ship_step", ship_id=ship_id, node_id="n10")
        self.assertIn("catan_starfarers:obstacle_cleared", {event["type"] for event in events})
        self.apply(state, type="move_ship_step", ship_id=ship_id, node_id="n10-colony-0")
        self.apply(state, type="establish_colony", ship_id=ship_id)
        self.assertEqual(_resolve_production(state, 6)["p0"]["carbon"], 1)

    def test_build_ship_uses_either_free_site_not_spaceport_and_refuses_occupied_site(self):
        state = self.make_state()
        state["phase"] = "trade_build"
        for resource in RESOURCE_TYPES:
            move_supply_to_hand(state, "p0", resource, 3)
        initial_ship = next(ship for ship in state["board"]["ships"].values() if ship["player_id"] == "p0")
        port = next(building for building in state["board"]["buildings"] if building["id"] == "building-p0-home-port")
        sites = state["board"]["nodes"][port["node_id"]]["launch_sites"]
        self.assertEqual(len(sites), 2)
        self.assertIn(initial_ship["node_id"], sites)
        initial_ship["node_id"] = "n05"
        view = CatanStarfarersGame.get_public_view(state, "p0")
        self.assertEqual({choice["node_id"] for choice in view["launch_options"]}, set(sites))
        self.assertEqual(CatanStarfarersGame.get_public_view(state, "p1")["launch_options"], [])
        base = {"type": "build_ship", "ship_type": "colony", "spaceport_id": port["id"]}
        jsonschema.validate({**base, "node_id": sites[1]}, CATAN_STARFARERS_ACTION_SCHEMA)
        self.assertNotIn("node_id", base)
        with self.assertRaises(jsonschema.ValidationError):
            jsonschema.validate(base, CATAN_STARFARERS_ACTION_SCHEMA)
        before = copy.deepcopy(state)
        self.assertIsNotNone(CatanStarfarersGame.apply_action(state, "p0", {**base, "node_id": port["node_id"]})[1])
        self.assertEqual(state, before)
        self.apply(state, **base, node_id=sites[1])
        self.assertIsNotNone(CatanStarfarersGame.apply_action(state, "p0", {**base, "node_id": sites[1]})[1])
        self.apply(state, **{**base, "ship_type": "trade"}, node_id=sites[0])
        self.assertEqual({ship["node_id"] for ship in state["board"]["ships"].values() if ship["player_id"] == "p0"}, {"n05", *sites})
        self.assertNotIn("build_ship", CatanStarfarersGame.get_legal_actions(state, "p0"))
        self.assert_conserved(state)

    def test_move_must_vacate_an_occupied_node_or_opponent_launch_site(self):
        for target in ("home-0-port", "home-1-approach-0"):
            with self.subTest(target=target):
                state = self.make_state()
                start = {"home-0-port": "home-0-approach-0", "home-1-approach-0": "n03"}[target]
                ship_id = self.enter_flight(state, start, 1)
                state["board"]["ships"]["ship-p1-2"]["node_id"] = "n04"
                view = CatanStarfarersGame.get_public_view(state, "p0")
                self.assertNotIn(target, view["legal_move_targets"].get(ship_id, []))
                state["flight"]["movement_remaining"][ship_id] = 2
                self.apply(state, type="move_ship_step", ship_id=ship_id, node_id=target)
                self.assertNotIn("end_flight", CatanStarfarersGame.get_legal_actions(state, "p0"))
                self.assertNotIn("finish_ship_move", CatanStarfarersGame.get_legal_actions(state, "p0"))
                self.apply(state, type="move_ship_step", ship_id=ship_id, node_id=start)
                self.apply(state, type="end_flight")

    def test_colony_ship_cannot_wait_twice_at_the_same_colony_site(self):
        state = self.make_state()
        ship_id = self.enter_flight(state, "n01-colony-0", 0)
        self.apply(state, type="end_flight")
        _start_flight(state, [])
        state["phase"] = "flight"
        self.assertEqual(state["flight"]["departure_sites"][ship_id], "n01-colony-0")
        self.assertNotIn("end_flight", CatanStarfarersGame.get_legal_actions(state, "p0"))
        self.apply(state, type="establish_colony", ship_id=ship_id)

    def test_docking_checks_physical_freight_and_immediately_builds_repeat_stations(self):
        state = self.make_state()
        ship_id = self.enter_flight(state, "n08", 1, ship_kind="trade")
        move = {"type": "move_ship_step", "ship_id": ship_id, "node_id": "n08-dock"}
        self.assertIsNotNone(CatanStarfarersGame.apply_action(state, "p0", move)[1])
        self.set_upgrades(state, "freight", 1)
        self.apply(state, **move)
        self.assertEqual(state["phase"], "friendship_choice")
        self.assertNotIn(ship_id, state["board"]["ships"])
        self.assertEqual(state["friendship_marker_holder"]["merchants"], "p0")
        self.apply(state, type="choose_friendship_card", card_id=state["friendship_available"]["merchants"][0])
        state["board"]["ships"][ship_id] = {"id": ship_id, "player_id": "p0", "kind": "trade", "node_id": "n08"}
        state["players"]["p0"]["supply"]["transports"] -= 1
        state["players"]["p0"]["supply"]["trade_stations"] -= 1
        self.enter_flight(state, "n08", 2, ship_kind="trade")
        self.assertIn("n08-dock", CatanStarfarersGame.get_public_view(state, "p0")["legal_move_targets"][ship_id])
        self.apply(state, **move)
        for kind in ("finish_ship_move", "establish_trade_station", "end_flight"):
            self.assertNotIn(kind, CatanStarfarersGame.get_legal_actions(state, "p0"))
        self.apply(state, type="move_ship_step", ship_id=ship_id, node_id="n08")
        self.set_upgrades(state, "freight", 2)
        state["flight"]["movement_remaining"][ship_id] = 1
        self.apply(state, **move)
        stations = [building for building in state["board"]["buildings"] if building["node_id"] == "n08-dock"]
        self.assertEqual([station["player_id"] for station in stations], ["p0", "p0"])
        self.assert_conserved(state)

    def test_build_and_encounter_obey_each_physical_upgrade_limit(self):
        for upgrade, resource in (("booster", "fuel"), ("cannon", "carbon"), ("freight", "ore")):
            with self.subTest(upgrade=upgrade):
                state = self.make_state()
                state["phase"] = "trade_build"
                limit = UPGRADE_LIMITS[upgrade]
                self.set_upgrades(state, upgrade, limit - 1)
                move_supply_to_hand(state, "p0", resource, 4)
                self.apply(state, type="build_upgrade", upgrade_type=upgrade)
                before = copy.deepcopy(state)
                self.assertIsNotNone(CatanStarfarersGame.apply_action(state, "p0", {"type": "build_upgrade", "upgrade_type": upgrade})[1])
                _apply_encounter_effects(state, {"effects": [{"op": "free_upgrade", "upgrade": upgrade}]})
                self.assertEqual(state, before)
                self.assert_conserved(state)

    def test_chinese_view_localizes_game_copy_without_changing_ids(self):
        state = self.make_state(language="zh")
        view = CatanStarfarersGame.get_public_view(state, "p0")

        self.assertEqual(view["language"], "zh")
        self.assertEqual(view["setup_mode"], "beginner")
        self.assertIn("红矮星", {sector.get("name") for sector in view["board"]["sectors"]})
        self.assertEqual(
            view["friendship_available"]["diplomats"][0]["name"],
            "开放货舱",
        )
        self.assertIn("新手星域已就绪", view["activity"][0]["message"])

        state["encounter_draw"].remove("encounter-01")
        state["current_encounter"] = {
            "id": "encounter-01",
            "reader_id": "p1",
            "prompt_read": False,
            "selected_option_id": None,
            "result_revealed": False,
        }
        state["phase"] = "encounter_reader"
        encounter = CatanStarfarersGame.get_public_view(state, "p1")["encounter"]
        self.assertEqual(encounter["title"], "漂流中继器")
        self.assertIn("寂静的中继器", encounter["prompt"])
        self.assertEqual(encounter["options"][0]["label"], "花费1燃料进行维修")

    def test_invalid_language_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "language"):
            self.make_state(language="fr")

    def test_normal_production_reaches_trade_build_and_preserves_cards(self):
        state = self.make_state()
        active = state["active_player_id"]

        events, error = CatanStarfarersGame.apply_action(state, active, {"type": "roll_production"})

        self.assertIsNone(error)
        self.assertTrue(events)
        self.assertIn(state["phase"], {"trade_build", "seven_discard", "seven_steal"})
        self.assert_conserved(state)

    def test_secret_tribute_discards_exactly_half(self):
        state = self.make_state()
        for _ in range(6):
            move_supply_to_hand(state, "p1", "ore", 1)
        hand_count = sum(state["players"]["p1"]["hand"].values())
        needed = hand_count // 2
        state["phase"] = "seven_discard"
        state["production"]["dice"] = [3, 4]
        state["production"]["pending_discards"] = {"p1": needed}
        bundle = {resource: 0 for resource in RESOURCE_TYPES}
        remaining = needed
        for resource in RESOURCE_TYPES:
            amount = min(remaining, state["players"]["p1"]["hand"][resource])
            bundle[resource] = amount
            remaining -= amount

        _, error = CatanStarfarersGame.apply_action(
            state, "p1", {"type": "discard_resources", "resources": bundle}
        )

        self.assertIsNone(error)
        self.assertEqual(sum(state["players"]["p1"]["hand"].values()), hand_count - needed)
        self.assertEqual(state["phase"], "seven_steal")
        self.assert_conserved(state)

    def test_player_trade_is_atomic(self):
        state = self.make_state()
        state["phase"] = "trade_build"
        move_supply_to_hand(state, "p0", "ore", 1)
        move_supply_to_hand(state, "p1", "food", 1)
        before_p0 = copy.deepcopy(state["players"]["p0"]["hand"])
        before_p1 = copy.deepcopy(state["players"]["p1"]["hand"])
        give = {"ore": 1}
        want = {"food": 1}

        self.assertIsNone(CatanStarfarersGame.apply_action(
            state, "p0", {"type": "open_trade_offer", "give": give, "want": want}
        )[1])
        self.assertIsNone(CatanStarfarersGame.apply_action(
            state, "p1", {"type": "submit_trade_response", "response": "accept"}
        )[1])
        self.assertIsNone(CatanStarfarersGame.apply_action(
            state, "p0", {"type": "accept_trade_response", "response_player_id": "p1"}
        )[1])

        self.assertEqual(state["players"]["p0"]["hand"]["ore"], before_p0["ore"] - 1)
        self.assertEqual(state["players"]["p0"]["hand"]["food"], before_p0["food"] + 1)
        self.assertEqual(state["players"]["p1"]["hand"]["food"], before_p1["food"] - 1)
        self.assertEqual(state["players"]["p1"]["hand"]["ore"], before_p1["ore"] + 1)
        self.assertIsNone(state["trade"]["offer"])
        self.assert_conserved(state)

    def test_invalid_build_does_not_mutate_state(self):
        state = self.make_state()
        state["phase"] = "trade_build"
        before = copy.deepcopy(state)

        _, error = CatanStarfarersGame.apply_action(
            state,
            "p0",
            {"type": "build_ship", "ship_type": "trade", "spaceport_id": "missing"},
        )

        self.assertIsNotNone(error)
        self.assertEqual(state, before)

    def test_encounter_reader_flow_hides_result_until_reveal(self):
        state = self.make_state()
        active = state["active_player_id"]
        encounter_id = "encounter-02"
        state["encounter_draw"].remove(encounter_id)
        state["current_encounter"] = {
            "id": encounter_id,
            "reader_id": "p1",
            "prompt_read": False,
            "selected_option_id": None,
            "result_revealed": False,
        }
        state["flight"] = {
            "balls": ["black", "yellow"],
            "base_speed": 3,
            "speed": 4,
            "movement_remaining": {ship["id"]: 4 for ship in state["board"]["ships"].values() if ship["player_id"] == active},
            "finished_ship_ids": [],
            "revealed_sector_ids": [],
            "cleared_sector_ids": [],
        }
        state["phase"] = "encounter_reader"

        actor_before = CatanStarfarersGame.get_public_view(state, active)["encounter"]
        self.assertIsNone(actor_before["prompt"])
        self.assertIsNone(CatanStarfarersGame.apply_action(state, "p1", {"type": "read_encounter_prompt"})[1])
        actor_after = CatanStarfarersGame.get_public_view(state, active)["encounter"]
        reader_after = CatanStarfarersGame.get_public_view(state, "p1")["encounter"]
        self.assertTrue(actor_after["prompt"])
        self.assertNotIn("effects", actor_after["options"][0])
        self.assertIn("effects", reader_after["options"][0])

        self.assertIsNone(CatanStarfarersGame.apply_action(
            state, active, {"type": "choose_encounter", "choice": "ride"}
        )[1])
        self.assertEqual(state["phase"], "encounter_reveal")
        self.assertIsNone(CatanStarfarersGame.apply_action(
            state, "p1", {"type": "reveal_encounter_result"}
        )[1])
        self.assertEqual(state["phase"], "flight")
        self.assertIn(encounter_id, state["encounter_discard"])
        self.assert_conserved(state)

    def test_colony_ship_can_settle_and_review_waits_for_everyone(self):
        state = self.make_state()
        ship = next(ship for ship in state["board"]["ships"].values() if ship["player_id"] == "p0")
        ship["node_id"] = "n01-colony-0"
        state["phase"] = "flight"
        state["flight"] = {
            "balls": ["yellow", "blue"],
            "base_speed": 3,
            "speed": 4,
            "movement_remaining": {ship["id"]: 0},
            "finished_ship_ids": [],
            "revealed_sector_ids": [],
            "cleared_sector_ids": [],
        }
        vp_before = compute_vp(state, "p0")

        _, error = CatanStarfarersGame.apply_action(
            state, "p0", {"type": "establish_colony", "ship_id": ship["id"]}
        )

        self.assertIsNone(error)
        self.assertEqual(compute_vp(state, "p0"), vp_before + 1)
        self.assertEqual(state["phase"], "turn_review")
        self.assertEqual(state["active_player_id"], "p0")
        for player_id in ("p0", "p1"):
            self.assertIsNone(CatanStarfarersGame.apply_action(state, player_id, {"type": "next_turn"})[1])
            self.assertEqual(state["active_player_id"], "p0")
        self.assertIsNone(CatanStarfarersGame.apply_action(state, "p2", {"type": "next_turn"})[1])
        self.assertEqual(state["active_player_id"], "p1")
        self.assertEqual(state["phase"], "production")
        self.assert_conserved(state)

    def test_serialization_round_trip_and_tamper_rejection(self):
        state = self.make_state("explorer")
        restored = CatanStarfarersGame.deserialize(CatanStarfarersGame.serialize(state))
        self.assertEqual(restored, state)

        tampered = copy.deepcopy(state)
        tampered["resource_supply"]["ore"] += 1
        with self.assertRaises(ValueError):
            CatanStarfarersGame.deserialize(tampered)

    def test_legacy_save_preserves_pieces_and_restores_legal_locations(self):
        state = self.make_state()
        board = state["board"]
        state["schema_version"] = 1
        for sector in board["sectors"].values():
            if sector["kind"] == "system":
                sector.update(sector.pop("planets")[0])
                if sector.get("obstacle"):
                    sector["obstacle"].pop("planet")
        board["ships"]["ship-p0-1"]["node_id"] = "home-0-port"
        board["buildings"].extend([
            {"id": "old-colony-1", "player_id": "p0", "kind": "colony", "node_id": "n01"},
            {"id": "old-colony-2", "player_id": "p1", "kind": "colony", "node_id": "n01"},
            {"id": "old-station", "player_id": "p0", "kind": "trade_station", "node_id": "n08"},
        ])
        self.set_upgrades(state, "booster", 7)
        restored = CatanStarfarersGame.deserialize(state)
        self.assertEqual(restored["schema_version"], 2)
        self.assertEqual(restored["players"]["p0"]["upgrades"]["booster"], 6)
        self.assertIn(restored["board"]["ships"]["ship-p0-1"]["node_id"], restored["board"]["nodes"]["home-0-port"]["launch_sites"])
        self.assertEqual({item["node_id"] for item in restored["board"]["buildings"] if item["id"].startswith("old-")},
                         {"n01-colony-0", "n01-colony-2", "n08-dock"})
        self.assertEqual(CatanStarfarersGame.deserialize(CatanStarfarersGame.serialize(restored)), restored)
        self.assert_conserved(restored)

    def test_all_data_cards_are_conserved_in_initial_state(self):
        state = self.make_state()
        friendship = [card_id for cards in state["friendship_available"].values() for card_id in cards]
        sector_ids = [sector["id"] for sector in state["board"]["sectors"].values()]
        sector_ids.append(state["board"]["removed_sector"]["id"])

        self.assertEqual(set(friendship), {card["id"] for card in FRIENDSHIP_CARDS})
        self.assertEqual(set(sector_ids), {sector["id"] for sector in MAP_GRAPH["sectors"]})


if __name__ == "__main__":
    unittest.main()
