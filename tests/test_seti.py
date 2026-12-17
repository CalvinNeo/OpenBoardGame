"""Tests for SETI: Search for Extraterrestrial Intelligence (game/seti.py)."""
import json
import unittest

import game.seti as seti
from game.registry import get_game
from game.seti import ACTION_SCHEMA, ACTION_VALIDATOR, SetiGame


def make_players(count):
    return [{"player_id": f"p{index + 1}", "name": f"Player {index + 1}", "seat": index}
            for index in range(count)]


class SetiTestCase(unittest.TestCase):
    def new_game(self, count=2, seed=11):
        return SetiGame.init_game({"seed": seed}, make_players(count))

    def act(self, state, pid, **action):
        action.setdefault("revision", state["revision"])
        _, error = SetiGame.apply_action(state, pid, action)
        return error

    def must(self, state, pid, **action):
        error = self.act(state, pid, **action)
        self.assertIsNone(error, error)

    def resolve_pending(self, state, pid=None):
        kinds = []
        guard = 0
        while state["pending"] and guard < 50:
            guard += 1
            head = state["pending"][0]
            if pid is not None and head["player_id"] != pid:
                break
            options = seti._pending_options(state, head)
            if not options:
                break
            kinds.append(head["kind"])
            self.must(state, head["player_id"], type="choose", option=options[0]["id"])
        return kinds

    def skip_setup(self, state):
        guard = 0
        while state["stage"] == "setup" and guard < 50:
            guard += 1
            head = state["pending"][0]
            options = seti._pending_options(state, head)
            self.must(state, head["player_id"], type="choose", option=options[0]["id"])
        self.assertEqual(state["stage"], "playing")

    def started_game(self, count=2, seed=11):
        state = self.new_game(count, seed)
        self.skip_setup(state)
        return state

    def put_probe(self, state, pid, body_id):
        ring, cell = seti.PLANET_CELL[body_id]
        state["probes"].append({
            "owner": pid, "ring": ring,
            "sector": (cell + state["rings"]["offsets"][ring]) % 8,
            "attached": ring,
        })


class SetiInitTest(SetiTestCase):
    def test_init_state_is_json_serializable(self):
        state = self.new_game(3)
        json.dumps(state)
        self.assertEqual(state["stage"], "setup")
        self.assertEqual(state["round"], 1)
        self.assertEqual(len(state["pending"]), 3)
        self.assertEqual(len(state["card_row"]), 3)
        for pid in state["order"]:
            player = state["players"][pid]
            self.assertEqual(len(player["hand"]), seti.START["cards"])
            self.assertEqual(player["credits"], seti.START["credits"])
            self.assertEqual(len(player["computer"]), 4)

    def test_deck_and_end_of_round_stacks_account_for_every_card(self):
        state = self.new_game(4)
        total = len(state["deck"]) + len(state["discard"]) + len(state["card_row"])
        for stack in state["eor"].values():
            total += len(stack)
            self.assertEqual(len(stack), 4)
        for pid in state["order"]:
            total += len(state["players"][pid]["hand"])
        self.assertEqual(total, len(seti.MAIN_DECK_IDS))
        self.assertEqual(sorted(state["eor"].keys()), ["1", "2", "3", "4"])

    def test_player_count_and_config_rules(self):
        with self.assertRaises(ValueError):
            SetiGame.init_game({"seed": 1}, make_players(1))
        with self.assertRaises(ValueError):
            SetiGame.init_game({"seed": 1}, make_players(5))
        with self.assertRaises(ValueError):
            SetiGame.init_game({"seed": 1, "extra": True}, make_players(2))

    def test_neutral_milestones_by_player_count(self):
        self.assertEqual(self.new_game(2)["neutral"], {"20": 2, "30": 2})
        self.assertEqual(self.new_game(3)["neutral"], {"20": 1, "30": 1})
        self.assertEqual(self.new_game(4)["neutral"], {"20": 0, "30": 0})

    def test_setup_tuck_starts_round_one(self):
        state = self.new_game(2)
        first = state["pending"][0]
        self.assertEqual(first["kind"], "tuck")
        self.assertEqual(first["player_id"], state["order"][0])
        self.skip_setup(state)
        self.assertEqual(state["current_index"], state["start_index"])
        for pid in state["order"]:
            player = state["players"][pid]
            self.assertEqual(len(player["income"]), 1)
            self.assertEqual(len(player["hand"]), seti.START["cards"] - 1)


class SetiTurnActionsTest(SetiTestCase):
    def test_launch_costs_credits_and_places_probe_on_earth(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        player = state["players"][pid]
        player["credits"] = 2
        self.must(state, pid, type="launch")
        self.assertEqual(player["credits"], 0)
        self.assertTrue(state["turn_main_done"])
        self.assertEqual(player["figures_left"], seti.START["figures"] - 1)
        self.assertEqual(len(state["probes"]), 1)
        probe = state["probes"][0]
        self.assertEqual(probe["owner"], pid)
        self.assertEqual((probe["ring"], probe["sector"]),
                         (seti.EARTH_CELL[0], seti._body_sector(state, "earth")))
        player["credits"] = 5
        self.assertIsNotNone(self.act(state, pid, type="launch"))

    def test_orbit_pays_reward_and_first_orbiter_bonus(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        player = state["players"][pid]
        self.put_probe(state, pid, "mars")
        player["credits"] = 1
        player["energy"] = 5
        self.must(state, pid, type="orbit", planet="mars")
        planet = state["planets"]["mars"]
        self.assertEqual(planet["orbiters"], [pid])
        self.assertEqual(planet["first_orbit"], pid)
        self.assertEqual(state["probes"], [])
        self.assertEqual(player["score"],
                         seti.START["first_orbit_points"] + seti.PLANETS["mars"]["orbit"]["score"])
        self.assertEqual(player["data_pool"], seti.PLANETS["mars"]["orbit"]["data"])
        self.assertEqual((player["credits"], player["energy"]), (0, 4))

    def test_landing_consumes_probe_and_energy_then_marks_trace(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        player = state["players"][pid]
        self.put_probe(state, pid, "mars")
        player["energy"] = 3
        self.must(state, pid, type="land", planet="mars")
        self.assertEqual(state["planets"]["mars"]["landers"], [pid])
        self.assertEqual(player["landers"], 1)
        self.assertEqual(player["energy"], 0)
        self.assertEqual(player["data_pool"],
                         seti.PLANETS["mars"]["land"]["data"] + seti.START["first_land_data"])
        self.assertEqual(state["pending"][0]["kind"], "trace")
        self.resolve_pending(state, pid)
        self.assertEqual(player["traces"]["planet"], 1)
        self.assertEqual(player["score"],
                         seti.PLANETS["mars"]["land"]["score"] + seti.START["trace_points"])

    def test_moon_landing_requires_technology(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        player = state["players"][pid]
        self.put_probe(state, pid, "jupiter")
        player["energy"] = 6
        self.assertIsNotNone(self.act(state, pid, type="land", planet="jupiter", moon="europa"))
        seti._take_tech(state, pid, "probe_moon")
        self.must(state, pid, type="land", planet="jupiter", moon="europa")
        self.assertEqual(state["planets"]["jupiter"]["moons"]["europa"], pid)
        self.assertEqual(state["planets"]["jupiter"]["landers"], [])
        self.resolve_pending(state, pid)

    def test_scan_marks_two_signals(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        player = state["players"][pid]
        player["credits"] = 1
        player["energy"] = 2
        self.must(state, pid, type="scan")
        self.assertEqual(state["pending"][0]["kind"], "sector")
        kinds = self.resolve_pending(state, pid)
        self.assertEqual(kinds, ["sector", "row_card", "sector"])
        markers = sum(state["sectors"][str(sid)]["markers"].count(pid) for sid in range(8))
        self.assertEqual(markers, 2)
        self.assertGreaterEqual(player["data_pool"], 1)

    def test_sector_resolves_when_full(self):
        state = self.started_game(2)
        seti._mark_signal(state, "p1", 0)
        seti._mark_signal(state, "p1", 0)
        self.assertEqual(state["players"]["p1"]["score"], seti.START["second_signal_points"])
        seti._mark_signal(state, "p2", 0)
        sector = state["sectors"]["0"]
        reward = seti.SECTOR_DEFS[0]["reward"]
        self.assertEqual(state["players"]["p1"]["sector_wins"], 1)
        self.assertEqual(sector["wins"], ["p1"])
        self.assertEqual(sector["markers"], ["p2"])
        self.assertEqual(state["players"]["p1"]["score"],
                         seti.START["second_signal_points"] + reward["score"])

    def test_analyze_requires_full_top_row_and_marks_data_trace(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        player = state["players"][pid]
        player["energy"] = 1
        self.assertIsNotNone(self.act(state, pid, type="analyze"))
        for column in player["computer"]:
            column["top"] = True
        self.must(state, pid, type="analyze")
        self.assertFalse(any(column["top"] for column in player["computer"]))
        head = state["pending"][0]
        self.assertEqual(head["kind"], "trace")
        options = seti._pending_options(state, head)
        discovery = next(option for option in options if option["id"].startswith("discovery:"))
        self.must(state, pid, type="choose", option=discovery["id"])
        self.assertEqual(player["traces"]["data"], 1)
        self.assertEqual(player["score"], seti.START["trace_points"])

    def test_research_rotates_and_rewards_first_taker(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        player = state["players"][pid]
        player["publicity"] = 6
        before = list(state["rings"]["offsets"])
        self.must(state, pid, type="research", tech="probe_2")
        self.assertEqual(player["publicity"], 0)
        self.assertNotEqual(state["rings"]["offsets"], before)
        self.assertEqual([entry["id"] for entry in player["techs"]], ["probe_2"])
        self.assertEqual(player["score"], seti.START["first_tech_points"])
        self.assertEqual(state["techs"]["probe_2"]["tiles"], [1, 2, 3])
        self.assertEqual(seti._probe_limit(state, pid), seti.START["probe_limit"] + 1)

    def test_free_actions_exchange_buy_and_move(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        player = state["players"][pid]
        energy = player["energy"]
        player["credits"] = 4
        self.must(state, pid, type="exchange", give="credits", get="energy")
        self.assertEqual((player["credits"], player["energy"]), (2, energy + 1))
        player["publicity"] = 3
        hand = len(player["hand"])
        uid = state["card_row"][0]["uid"]
        self.must(state, pid, type="buy_card", **{"from": "row", "uid": uid})
        self.assertEqual(len(player["hand"]), hand + 1)
        self.assertEqual(len(state["card_row"]), 3)
        self.assertEqual(player["publicity"], 0)
        player["credits"] = 2
        self.must(state, pid, type="launch")
        player["moves"] = 2
        options = seti._turn_options(state, pid)
        move = options["moves"][0]
        probe = state["probes"][move["probe"]]
        before = (probe["ring"], probe["sector"])
        self.must(state, pid, type="move_probe", probe=move["probe"],
                  ring=move["ring"], sector=move["sector"])
        self.assertNotEqual((probe["ring"], probe["sector"]), before)


class SetiFlowTest(SetiTestCase):
    def test_pass_ends_round_after_everyone_passes(self):
        state = self.started_game(2)
        first = SetiGame.active_player(state)
        second = next(pid for pid in state["order"] if pid != first)
        rotation_before = state["rotation_step"]
        self.must(state, first, type="pass")
        self.assertIn(first, state["passed"])
        kinds = self.resolve_pending(state, first)
        self.assertIn("eor_card", kinds)
        self.assertEqual(state["pending"], [])
        self.assertNotEqual(state["rotation_step"], rotation_before)
        self.assertEqual(SetiGame.active_player(state), second)
        self.must(state, second, type="pass")
        self.resolve_pending(state, second)
        self.assertEqual(state["stage"], "round_end")
        self.assertEqual(SetiGame.get_legal_actions(state, first), ["continue"])
        self.must(state, first, type="continue")
        self.assertEqual(SetiGame.get_legal_actions(state, first), [])
        self.must(state, second, type="continue")
        self.assertEqual(state["stage"], "playing")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["passed"], [])

    def test_pass_discards_down_to_hand_limit(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        player = state["players"][pid]
        while len(player["hand"]) < 6:
            player["hand"].append(seti._new_instance(state, "iss"))
        self.must(state, pid, type="pass")
        self.assertEqual(state["pending"][0]["kind"], "discard")
        guard = 0
        while state["pending"] and state["pending"][0]["kind"] == "discard" and guard < 10:
            guard += 1
            head = state["pending"][0]
            options = seti._pending_options(state, head)
            self.must(state, pid, type="choose", option=options[0]["id"])
        self.assertLessEqual(len(player["hand"]), seti.START["pass_hand_limit"])
        self.assertNotEqual(state["pending"][0]["kind"], "discard")

    def test_gold_milestone_queues_tile_choice(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        state["players"][pid]["score"] = 25
        self.must(state, pid, type="pass")
        kinds = self.resolve_pending(state, pid)
        self.assertIn("gold_tile", kinds)
        self.assertEqual(len(state["players"][pid]["gold_marks"]), 1)
        self.assertIn(25, state["players"][pid]["gold_done"])

    def test_alien_discovery_reveals_species_and_gives_cards(self):
        state = self.started_game(2)
        alien = state["aliens"][0]
        seti._resolve_trace(state, "p1", "discovery:0:signal")
        seti._resolve_trace(state, "p2", "discovery:0:planet")
        seti._check_discoveries(state)
        self.assertFalse(alien["revealed"])
        seti._resolve_trace(state, "p1", "discovery:0:data")
        seti._check_discoveries(state)
        self.assertTrue(alien["revealed"])
        self.assertEqual(state["players"]["p1"]["species_cards"], 2)
        self.assertEqual(state["players"]["p2"]["species_cards"], 1)
        view = SetiGame.get_public_view(state, "p2")
        self.assertEqual(view["aliens"][0]["id"], alien["id"])

    def test_public_view_hides_other_hands_and_unrevealed_species(self):
        state = self.started_game(3)
        seti._gain_trace(state, "p2", "signal")
        view = SetiGame.get_public_view(state, "p1")
        self.assertEqual(view["you"], "p1")
        self.assertEqual(len(view["hand"]), len(state["players"]["p1"]["hand"]))
        for row in view["players"]:
            self.assertNotIn("hand", row)
        self.assertTrue(all(alien["id"] is None for alien in view["aliens"]))
        self.assertFalse(view["pending"]["mine"])
        self.assertNotIn("options", view["pending"])
        self.assertEqual(view["pending"]["player_id"], "p2")
        json.dumps(view)
        mine = SetiGame.get_public_view(state, "p2")
        self.assertTrue(mine["pending"]["mine"])
        self.assertTrue(mine["pending"]["options"])

    def test_action_validation_and_revision(self):
        state = self.started_game(2)
        pid = SetiGame.active_player(state)
        _, error = SetiGame.apply_action(state, pid, {"type": "launch", "revision": state["revision"] + 5})
        self.assertTrue(error)
        for bad in ({"type": "nope", "revision": state["revision"]},
                    {"type": "launch"},
                    {"type": "launch", "revision": state["revision"], "extra": 1},
                    "launch"):
            _, error = SetiGame.apply_action(state, pid, bad)
            self.assertEqual(error, "Invalid action.")
        _, error = SetiGame.apply_action(state, "ghost", {"type": "launch", "revision": state["revision"]})
        self.assertEqual(error, "Unknown player.")


class SetiBotTest(SetiTestCase):
    def play_bots(self, count, seed):
        state = self.new_game(count, seed)
        steps = 0
        while not state["game_over"] and steps < 20000:
            for meta in state["player_meta"]:
                pid = meta["player_id"]
                action = SetiGame.bot_move(state, pid)
                if not action:
                    continue
                self.assertTrue(ACTION_VALIDATOR.is_valid(action), action)
                _, error = SetiGame.apply_action(state, pid, action)
                self.assertIsNone(error, f"{pid} {action}: {error}")
                steps += 1
                break
            else:
                self.fail(f"bots stalled in stage {state['stage']} round {state['round']}")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["stage"], "finished")
        return state

    def test_bot_games_finish_for_all_player_counts(self):
        for count in (2, 3, 4):
            for seed in (3, 19):
                with self.subTest(count=count, seed=seed):
                    state = self.play_bots(count, seed)
                    rows = state["final_result"]["rows"]
                    self.assertEqual(len(rows), count)
                    best = max(row["total"] for row in rows)
                    self.assertEqual(sorted(state["winners"]),
                                     sorted(row["player_id"] for row in rows if row["total"] == best))
                    view = SetiGame.get_public_view(state, state["order"][0])
                    json.dumps(view)
                    self.assertTrue(view["final_result"]["rows"])

    def test_bot_games_are_deterministic_for_a_seed(self):
        first = self.play_bots(3, 5)
        second = self.play_bots(3, 5)
        self.assertEqual([row["total"] for row in first["final_result"]["rows"]],
                         [row["total"] for row in second["final_result"]["rows"]])

    def test_serialize_roundtrip_keeps_game_playable(self):
        state = self.started_game(2)
        saved = json.loads(json.dumps(SetiGame.serialize(state)))
        restored = SetiGame.deserialize(saved)
        self.assertEqual(restored, state)
        pid = SetiGame.active_player(restored)
        action = SetiGame.bot_move(restored, pid)
        _, error = SetiGame.apply_action(restored, pid, action)
        self.assertIsNone(error)


class SetiWiringTest(unittest.TestCase):
    def test_registered_with_schema_and_metadata(self):
        definition = get_game("seti")
        self.assertIsNotNone(definition)
        self.assertEqual(definition.module, SetiGame)
        self.assertEqual(definition.action_schema, ACTION_SCHEMA)
        self.assertEqual((definition.min_players, definition.max_players), (2, 4))
        self.assertEqual(definition.module.supported_player_counts, [2, 3, 4])

    def test_tags_and_ai_marker(self):
        from game.ai_metadata import STRATEGIC_AI_GAME_IDS
        from game.tags import get_game_tags
        self.assertIn("seti", STRATEGIC_AI_GAME_IDS)
        self.assertTrue(get_game_tags("seti"))


if __name__ == "__main__":
    unittest.main()
