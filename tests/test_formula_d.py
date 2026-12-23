"""Formula D rule tests: gears, corners, lanes, collisions, engine checks, rounds."""
import json
import unittest
from unittest import mock

import game.formula_d as f


PLAYERS = [
    {"player_id": "p1", "name": "Ada", "seat": 0, "is_bot": False},
    {"player_id": "p2", "name": "Bob", "seat": 1, "is_bot": False},
    {"player_id": "p3", "name": "Cy", "seat": 2, "is_bot": True},
]
PLAYERS4 = PLAYERS + [{"player_id": "p4", "name": "Dee", "seat": 3, "is_bot": True}]


def make_state(players=None, track="riviera", laps=1, seed=7, started=True):
    state = f.FormulaDGame.init_game({"track": track, "laps": laps, "seed": seed}, players or PLAYERS)
    for player in state["players"].values():
        player["started"] = started
        player["stalled"] = False
    return state


def begin_turn(state, player_id):
    generator = f._rng(state)
    state["round_entries"] = []
    state["queue"] = [player_id]
    state["queue_index"] = 0
    state["turn"] = None
    state["pending"] = None
    state["move_options"] = []
    f._begin_turn(state, generator)
    f._save_rng(state, generator)


def act(state, player_id, action):
    return f.FormulaDGame.apply_action(state, player_id, {**action, "step": state["step"]})


def place(state, player_id, cell_id, dist=None):
    track = f.TRACKS[state["config"]["track"]]
    player = state["players"][player_id]
    player["cell"] = cell_id
    player["lane"] = track["cells"][cell_id]["lane"]
    player["corner_stops"] = {}
    if dist is not None:
        player["dist"] = dist


def cell_at(state, seg, idx, lane):
    return f._graph(state["config"]["track"])["by_seg"][(seg, idx, lane)]


def corner_cells(state, stops, lane=1):
    track = f.TRACKS[state["config"]["track"]]
    corner = next(segment for segment in track["segments"]
                  if segment["kind"] == "corner" and segment.get("stops") == stops)
    cells = sorted((cell for cell in track["cells"] if cell["seg"] == corner["id"] and cell["lane"] == lane),
                   key=lambda cell: cell["idx"])
    return corner, [cell["id"] for cell in cells]


class TrackDataTests(unittest.TestCase):
    def test_tracks_are_consistent(self):
        self.assertGreaterEqual(len(f.TRACK_IDS), 2)
        for track_id, track in f.TRACKS.items():
            with self.subTest(track=track_id):
                cells = track["cells"]
                self.assertEqual([cell["id"] for cell in cells], list(range(len(cells))))
                seen = set()
                for lane, ids in enumerate(track["lane_cells"]):
                    self.assertEqual(len(ids), len(set(ids)))
                    seen.update(ids)
                    progress = [cells[cell_id]["p"] for cell_id in ids]
                    self.assertEqual(progress, sorted(progress))
                    self.assertEqual(len(set(progress)), len(progress))
                    self.assertTrue(all(cells[cell_id]["lane"] == lane for cell_id in ids))
                self.assertEqual(seen, set(range(len(cells))))
                self.assertGreaterEqual(len(track["grid"]), f.MAX_PLAYERS)
                for corner in track["corners"]:
                    self.assertIn(corner["stops"], (1, 2, 3))
                    self.assertLessEqual(corner["shortest"], corner["longest"])
                    self.assertGreaterEqual(corner["shortest"], corner["stops"] + 1)

    def test_gear_dice_match_the_movement_table(self):
        self.assertEqual((min(f.GEAR_DICE[1]), max(f.GEAR_DICE[1])), (1, 2))
        self.assertEqual((min(f.GEAR_DICE[2]), max(f.GEAR_DICE[2])), (2, 4))
        self.assertEqual((min(f.GEAR_DICE[3]), max(f.GEAR_DICE[3])), (4, 8))
        self.assertEqual((min(f.GEAR_DICE[4]), max(f.GEAR_DICE[4])), (7, 12))
        self.assertEqual((min(f.GEAR_DICE[5]), max(f.GEAR_DICE[5])), (11, 20))
        self.assertEqual((min(f.GEAR_DICE[6]), max(f.GEAR_DICE[6])), (21, 30))
        self.assertEqual(f.GEAR_DIE_SIDES, {1: "d4", 2: "d6", 3: "d8", 4: "d12", 5: "d20", 6: "d30"})

    def test_shift_rules(self):
        self.assertEqual(f.shift_cost(3, 3), 0)
        self.assertEqual(f.shift_cost(3, 4), 0)
        self.assertEqual(f.shift_cost(4, 3), 0)
        self.assertEqual(f.shift_cost(4, 2), 1)
        self.assertEqual(f.shift_cost(4, 1), 2)
        self.assertEqual(f.shift_cost(6, 2), 3)
        self.assertIsNone(f.shift_cost(3, 5))
        self.assertIsNone(f.shift_cost(6, 1))


class SetupTests(unittest.TestCase):
    def test_formation_places_every_driver_once(self):
        state = make_state(started=False)
        self.assertEqual(sorted(state["order"]), ["p1", "p2", "p3"])
        for index, player_id in enumerate(state["order"]):
            self.assertEqual(state["players"][player_id]["grid"], index)
        track = f.TRACKS["riviera"]
        for player in state["players"].values():
            self.assertLess(player["dist"], 0)
            self.assertAlmostEqual(player["target"], track["length"])

    def test_rejects_bad_config(self):
        with self.assertRaises(ValueError):
            f.FormulaDGame.init_game({"track": "nope"}, PLAYERS)
        with self.assertRaises(ValueError):
            f.FormulaDGame.init_game({"laps": 9}, PLAYERS)

    def test_stall_delays_the_car_one_round(self):
        state = make_state(started=False)
        generator = f._rng(state)
        with mock.patch.object(f, "_roll_black", side_effect=[1, 10, 10, 10]):
            f._start_round(state, generator)
        first = state["queue"][0]
        player = state["players"][first]
        entry = state["round_entries"][0]
        self.assertEqual(entry["player_id"], first)
        self.assertEqual(entry["start_kind"], "stall")
        self.assertEqual(entry["steps"], 0)
        self.assertEqual(entry["from_cell"], player["cell"])
        self.assertEqual(player["stats"]["stalls"], 1)
        self.assertTrue(player["stalled"])
        # The next car in the queue is already waiting for its own move.
        self.assertEqual(state["pending"], state["queue"][1])

        # Next round the stalled car joins in 1st gear without a second start roll.
        state["round"] += 1
        state["queue"] = [first]
        state["queue_index"] = 0
        with mock.patch.object(f, "_roll_gear", return_value=2) as roll, \
                mock.patch.object(f, "_roll_black") as black:
            f._begin_turn(state, generator)
            black.assert_not_called()
        roll.assert_called_once()
        self.assertEqual(state["phase"], "move")
        self.assertEqual(state["turn"]["start_kind"], "restart")
        self.assertEqual(state["turn"]["roll"], 2)
        self.assertFalse(player["stalled"])

    def test_great_start_moves_four_spaces_in_first_gear(self):
        state = make_state(started=False)
        generator = f._rng(state)
        with mock.patch.object(f, "_roll_black", return_value=19), mock.patch.object(f, "_roll_gear") as roll:
            f._start_round(state, generator)
            roll.assert_not_called()
        first = state["queue"][0]
        self.assertEqual(state["phase"], "move")
        self.assertEqual(state["pending"], first)
        self.assertEqual(state["turn"]["start_kind"], "great")
        self.assertEqual(state["turn"]["roll"], 4)
        self.assertEqual(state["players"][first]["gear"], 1)
        self.assertTrue(all(option["steps"] <= 4 for option in state["move_options"]))

    def test_normal_start_rolls_the_first_gear_die(self):
        state = make_state(started=False)
        generator = f._rng(state)
        with mock.patch.object(f, "_roll_black", return_value=9), mock.patch.object(f, "_roll_gear", return_value=2) as roll:
            f._start_round(state, generator)
            roll.assert_called_once()
        self.assertEqual(state["phase"], "move")
        self.assertEqual(state["turn"]["start_kind"], "normal")
        self.assertEqual(state["turn"]["die"], "d4")
        self.assertEqual(state["turn"]["roll"], 2)


class TurnTests(unittest.TestCase):
    def setUp(self):
        self.state = make_state()
        self.pid = "p1"
        for player in self.state["players"].values():
            player["on_track"] = True

    def test_shift_is_validated_and_charges_skipped_gears(self):
        player = self.state["players"][self.pid]
        player["gear"] = 5
        player["wp"] = 18
        begin_turn(self.state, self.pid)
        self.assertEqual(self.state["phase"], "shift")
        self.assertEqual(f.FormulaDGame.get_legal_actions(self.state, self.pid), ["shift"])

        _, error = act(self.state, self.pid, {"type": "shift", "gear": 6})
        self.assertIsNone(error)
        self.assertEqual(self.state["phase"], "move")
        self.assertEqual(player["wp"], 18)

        player["gear"] = 5
        begin_turn(self.state, self.pid)
        _, error = act(self.state, self.pid, {"type": "shift", "gear": 3})
        self.assertIsNone(error)
        self.assertEqual(player["wp"], 18 - 1)

        player["gear"] = 6
        begin_turn(self.state, self.pid)
        _, error = act(self.state, self.pid, {"type": "shift", "gear": 1})
        self.assertIsNotNone(error)
        self.assertEqual(player["gear"], 6)

        player["gear"] = 3
        begin_turn(self.state, self.pid)
        _, error = act(self.state, self.pid, {"type": "shift", "gear": 5})
        self.assertIsNotNone(error)

    def test_downshift_cannot_spend_the_last_wear_point(self):
        player = self.state["players"][self.pid]
        player["gear"] = 6
        player["wp"] = 3
        begin_turn(self.state, self.pid)
        _, error = act(self.state, self.pid, {"type": "shift", "gear": 2})
        self.assertIsNotNone(error)
        self.assertEqual(player["wp"], 3)

    def test_stale_step_and_foreign_player_are_rejected(self):
        begin_turn(self.state, self.pid)
        _, error = act(self.state, "p2", {"type": "shift", "gear": 1})
        self.assertIsNotNone(error)
        _, error = f.FormulaDGame.apply_action(self.state, self.pid, {"type": "shift", "gear": 1, "step": 99})
        self.assertIsNotNone(error)
        _, error = act(self.state, self.pid, {"type": "shift"})
        self.assertIsNotNone(error)

    def test_move_charges_braking_and_rejects_unreachable_cells(self):
        player = self.state["players"][self.pid]
        player["gear"] = 2
        start = cell_at(self.state, 0, 0, 1)
        place(self.state, self.pid, start, dist=1.0)
        begin_turn(self.state, self.pid)
        with mock.patch.object(f, "_roll_gear", return_value=4):
            _, error = act(self.state, self.pid, {"type": "shift", "gear": 2})
        self.assertIsNone(error)
        options = self.state["move_options"]
        self.assertTrue(options)
        self.assertTrue(all(option["steps"] <= 4 for option in options))
        partial = next(option for option in options if option["steps"] == 2)
        self.assertEqual(partial["brake"], 2)

        _, error = act(self.state, self.pid, {"type": "move", "cell": 9999, "steps": 2})
        self.assertIsNotNone(error)

        wp = player["wp"]
        _, error = act(self.state, self.pid, {"type": "move", "cell": partial["cell"], "steps": 2})
        self.assertIsNone(error)
        self.assertEqual(player["wp"], wp - 2)
        self.assertEqual(player["cell"], partial["cell"])
        self.assertEqual(self.state["round_entries"][-1]["brake"], 2)

    def test_lane_changes_are_monotone_and_limited_to_two(self):
        track = f.TRACKS["riviera"]
        graph = f._graph("riviera")
        start = cell_at(self.state, 0, 0, 1)
        found = f._reachable(graph, start, 6, {})
        lanes = {track["cells"][cell_id]["lane"] for cell_id in found}
        self.assertEqual(lanes, {0, 1, 2})
        for cell_id, by_steps in found.items():
            for steps, path in by_steps.items():
                direction = 0
                changes = 0
                for previous, current in zip(path, path[1:]):
                    delta = track["cells"][current]["lane"] - track["cells"][previous]["lane"]
                    if delta:
                        if direction not in (0, delta):
                            self.fail("zig-zag lane change")
                        direction = delta
                        changes += 1
                self.assertLessEqual(changes, 2)
                self.assertEqual(len(path) - 1, steps)

    def test_no_lane_change_inside_a_corner(self):
        track = f.TRACKS["riviera"]
        corner = next(segment for segment in track["segments"] if segment["kind"] == "corner")
        for cell in track["cells"]:
            if cell["seg"] == corner["id"] and cell["idx"] < corner["counts"][cell["lane"]] - 1:
                options = f._graph("riviera")["forward"][cell["id"]]
                self.assertEqual([delta for _, delta in options], [0])
                break
        else:
            self.fail("no corner cell found")

    def test_boxed_in_car_stays_put(self):
        state = make_state(PLAYERS4)
        player = state["players"]["p1"]
        player["gear"] = 2
        start = cell_at(state, 0, 0, 1)
        place(state, "p1", start, dist=0.5)
        place(state, "p2", cell_at(state, 0, 1, 1), dist=1.5)
        place(state, "p3", cell_at(state, 0, 1, 0), dist=1.5)
        place(state, "p4", cell_at(state, 0, 1, 2), dist=1.5)
        begin_turn(state, "p1")
        with mock.patch.object(f, "_roll_gear", return_value=3):
            act(state, "p1", {"type": "shift", "gear": 2})
        options = state["move_options"]
        self.assertEqual(len(options), 1)
        self.assertEqual(options[0]["steps"], 0)
        self.assertEqual(options[0]["cell"], start)
        self.assertEqual(options[0]["brake"], 3)

    def test_partial_block_forces_braking(self):
        state = make_state(PLAYERS4)
        player = state["players"]["p1"]
        player["gear"] = 3
        place(state, "p1", cell_at(state, 0, 0, 1), dist=0.5)
        for pid, lane in (("p2", 1), ("p3", 0), ("p4", 2)):
            place(state, pid, cell_at(state, 0, 4, lane), dist=4.0)
        begin_turn(state, "p1")
        with mock.patch.object(f, "_roll_gear", return_value=6):
            act(state, "p1", {"type": "shift", "gear": 3})
        options = state["move_options"]
        self.assertTrue(options)
        self.assertLessEqual(max(option["steps"] for option in options), 3)
        self.assertTrue(all(option["brake"] >= 3 for option in options))


class CornerTests(unittest.TestCase):
    def setUp(self):
        self.state = make_state()
        self.corner, self.cells = corner_cells(self.state, 2)

    def test_stops_accumulate_until_the_corner_is_cleared(self):
        pid = "p1"
        player = self.state["players"][pid]
        player["gear"] = 1
        place(self.state, pid, self.cells[0])
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=2):
            act(self.state, pid, {"type": "shift", "gear": 1})
        inside = [option for option in self.state["move_options"] if option["stop"]]
        self.assertTrue(inside)
        option = max(inside, key=lambda item: item["steps"])
        wp = player["wp"]
        act(self.state, pid, {"type": "move", "cell": option["cell"], "steps": option["steps"]})
        self.assertEqual(player["corner_stops"].get(str(self.corner["id"])), 1)
        self.assertEqual(player["wp"], wp)

        # A second stop inside the corner completes the requirement.
        player["gear"] = 1
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=2):
            act(self.state, pid, {"type": "shift", "gear": 1})
        again = [option for option in self.state["move_options"] if option["stop"]]
        self.assertTrue(again)
        option = max(again, key=lambda item: item["steps"])
        wp = player["wp"]
        act(self.state, pid, {"type": "move", "cell": option["cell"], "steps": option["steps"]})
        self.assertEqual(player["corner_stops"].get(str(self.corner["id"])), 2)
        self.assertEqual(player["wp"], wp)

        # Leaving after both stops costs nothing.
        player["gear"] = 3
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=8):
            act(self.state, pid, {"type": "shift", "gear": 3})
        exiting = [option for option in self.state["move_options"] if not option["overshoot"]]
        self.assertTrue(exiting)
        wp = player["wp"]
        act(self.state, pid, {"type": "move", "cell": exiting[0]["cell"], "steps": exiting[0]["steps"]})
        self.assertEqual(player["wp"], wp)
        self.assertNotIn(str(self.corner["id"]), player["corner_stops"])

    def test_overshoot_costs_wear_points_per_space(self):
        pid = "p1"
        player = self.state["players"][pid]
        player["gear"] = 3
        player["wp"] = 18
        place(self.state, pid, self.cells[-1])
        player["corner_stops"] = {str(self.corner["id"]): 1}
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=8):
            act(self.state, pid, {"type": "shift", "gear": 3})
        worst = max(self.state["move_options"], key=lambda option: option["overshoot"])
        self.assertEqual(worst["overshoot"], worst["steps"])
        self.assertFalse(worst["eliminate"])
        act(self.state, pid, {"type": "move", "cell": worst["cell"], "steps": worst["steps"]})
        self.assertEqual(player["wp"], 18 - worst["overshoot"])
        self.assertFalse(player["eliminated"])

    def test_two_stop_corner_with_no_stop_eliminates(self):
        pid = "p1"
        player = self.state["players"][pid]
        player["gear"] = 3
        place(self.state, pid, self.cells[-1])
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=8):
            act(self.state, pid, {"type": "shift", "gear": 3})
        fatal = [option for option in self.state["move_options"] if option["eliminate"]]
        self.assertTrue(fatal)
        self.assertTrue(all(option["overshoot"] > 0 for option in fatal))
        act(self.state, pid, {"type": "move", "cell": fatal[0]["cell"], "steps": fatal[0]["steps"]})
        self.assertTrue(player["eliminated"])
        self.assertFalse(player["on_track"])
        self.assertEqual(player["eliminated_reason"], "overshoot")

    def test_three_stop_corner_needs_two_stops_to_survive(self):
        corner, cells = corner_cells(self.state, 3)
        pid = "p1"
        player = self.state["players"][pid]
        player["gear"] = 3
        place(self.state, pid, cells[-1])
        player["corner_stops"] = {str(corner["id"]): 1}
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=8):
            act(self.state, pid, {"type": "shift", "gear": 3})
        overs = [option for option in self.state["move_options"] if option["overshoot"]]
        self.assertTrue(overs)
        self.assertTrue(all(option["eliminate"] for option in overs))

        # With two stops banked the same exit only costs wear points.
        player["corner_stops"] = {str(corner["id"]): 2}
        player["on_track"] = True
        player["eliminated"] = False
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=8):
            act(self.state, pid, {"type": "shift", "gear": 3})
        overs = [option for option in self.state["move_options"] if option["overshoot"]]
        self.assertTrue(overs)
        self.assertFalse(any(option["eliminate"] for option in overs))


class HazardTests(unittest.TestCase):
    def setUp(self):
        self.state = make_state()

    def test_collision_check_hits_both_cars_on_low_rolls(self):
        pid, other = "p1", "p2"
        player = self.state["players"][pid]
        target = cell_at(self.state, 0, 4, 1)
        place(self.state, pid, cell_at(self.state, 0, 1, 1), dist=1.0)
        place(self.state, other, cell_at(self.state, 0, 4, 0), dist=4.0)
        player["gear"] = 2
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=3), mock.patch.object(f, "_roll_black", return_value=3):
            act(self.state, pid, {"type": "shift", "gear": 2})
            option = next(item for item in self.state["move_options"] if item["cell"] == target)
            wp, other_wp = player["wp"], self.state["players"][other]["wp"]
            act(self.state, pid, {"type": "move", "cell": target, "steps": option["steps"]})
        self.assertEqual(player["cell"], target)
        self.assertEqual(player["wp"], wp - 1)
        self.assertEqual(self.state["players"][other]["wp"], other_wp - 1)
        entry = self.state["round_entries"][-1]
        self.assertEqual(len(entry["collisions"]), 1)
        self.assertEqual(entry["collisions"][0]["player_id"], other)

    def test_engine_strain_on_maximum_roll_hits_every_top_gear_car(self):
        pid, other = "p1", "p2"
        track = f.TRACKS["riviera"]
        player = self.state["players"][pid]
        place(self.state, pid, cell_at(self.state, 0, 0, 1), dist=0.5)
        # Park the other cars on grid slots, far from the mover's path.
        place(self.state, other, track["grid"][1]["cell"], dist=90.0)
        place(self.state, "p3", track["grid"][2]["cell"], dist=90.0)
        self.state["players"][other]["gear"] = 6
        self.state["players"]["p3"]["gear"] = 2
        player["gear"] = 5
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=20), mock.patch.object(f, "_roll_black", return_value=2):
            act(self.state, pid, {"type": "shift", "gear": 5})
            option = max(self.state["move_options"], key=lambda item: item["steps"])
            wp = player["wp"]
            other_wp = self.state["players"][other]["wp"]
            p3_wp = self.state["players"]["p3"]["wp"]
            act(self.state, pid, {"type": "move", "cell": option["cell"], "steps": option["steps"]})
        self.assertEqual(player["wp"], wp - 1 - option["overshoot"] - option["brake"])
        self.assertEqual(self.state["players"][other]["wp"], other_wp - 1)
        self.assertEqual(self.state["players"]["p3"]["wp"], p3_wp)
        motor = self.state["round_entries"][-1]["motor"]
        self.assertIsNotNone(motor)
        self.assertEqual([row["player_id"] for row in motor["others"]], [other])

    def test_wear_points_never_go_below_zero_and_eliminate(self):
        pid, other = "p1", "p2"
        player = self.state["players"][pid]
        player["wp"] = 1
        player["gear"] = 4
        target = cell_at(self.state, 0, 4, 1)
        place(self.state, pid, cell_at(self.state, 0, 0, 1), dist=0.5)
        place(self.state, other, cell_at(self.state, 0, 4, 0), dist=4.0)
        begin_turn(self.state, pid)
        with mock.patch.object(f, "_roll_gear", return_value=4):
            act(self.state, pid, {"type": "shift", "gear": 4})
        options = self.state["move_options"]
        # Only full-speed destinations are affordable with 1 WP left.
        self.assertTrue(all(option["brake"] == 0 for option in options))
        option = next(item for item in options if item["cell"] == target)
        with mock.patch.object(f, "_roll_black", return_value=1):
            act(self.state, pid, {"type": "move", "cell": target, "steps": option["steps"]})
        self.assertEqual(player["wp"], 0)
        self.assertTrue(player["eliminated"])
        self.assertEqual(player["eliminated_reason"], "wear")


class FlowTests(unittest.TestCase):
    def test_round_pauses_until_everyone_confirms(self):
        state = make_state()
        generator = f._rng(state)
        f._start_round(state, generator)
        f._save_rng(state, generator)
        guard = 0
        while state["phase"] in ("shift", "move"):
            guard += 1
            self.assertLess(guard, 200)
            pid = state["pending"]
            action = f.FormulaDGame.bot_move(state, pid)
            _, error = act(state, pid, action)
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_over")
        for pid in state["order"]:
            self.assertEqual(f.FormulaDGame.get_legal_actions(state, pid), ["next_round"])
            act(state, pid, {"type": "next_round"})
        self.assertEqual(state["round"], 2)
        self.assertIn(state["phase"], ("shift", "move"))

    def test_finish_and_confirmed_end(self):
        state = make_state(laps=1)
        leader = state["order"][0]
        player = state["players"][leader]
        player["dist"] = player["target"] - 1.0
        place(state, leader, cell_at(state, 0, 0, 1), dist=player["target"] - 1.0)
        player["gear"] = 2
        begin_turn(state, leader)
        with mock.patch.object(f, "_roll_gear", return_value=4):
            act(state, leader, {"type": "shift", "gear": 2})
        option = max(state["move_options"], key=lambda item: item["steps"])
        self.assertTrue(option["finish"])
        act(state, leader, {"type": "move", "cell": option["cell"], "steps": option["steps"]})
        self.assertTrue(player["finished"])
        self.assertEqual(player["place"], 1)
        self.assertFalse(player["on_track"])

        # Everyone else leaves the track so the race finalises.
        for pid, other in state["players"].items():
            if pid != leader:
                f._eliminate(state, pid, "wear")
        f._end_round(state)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["standings"][0]["player_id"], leader)
        self.assertEqual(state["winners"], [leader])
        self.assertEqual([row["status"] for row in state["standings"]], ["finished", "eliminated", "eliminated"])
        self.assertEqual([row["place"] for row in state["standings"]], [1, 2, 3])
        for pid in state["order"]:
            act(state, pid, {"type": "confirm_end"})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")

    def test_public_view_and_serialization_round_trip(self):
        state = make_state()
        view = f.FormulaDGame.get_public_view(state, "p1")
        for key in ("track", "players", "phase", "legal_actions", "turn", "move_options", "round", "step"):
            self.assertIn(key, view)
        self.assertEqual(len(view["players"]), 3)
        self.assertEqual(view["track"]["id"], "riviera")
        restored = f.FormulaDGame.deserialize(json.loads(json.dumps(f.FormulaDGame.serialize(state))))
        self.assertEqual(restored["players"].keys(), state["players"].keys())
        pid = restored["pending"]
        action = f.FormulaDGame.bot_move(restored, pid)
        _, error = act(restored, pid, action)
        self.assertIsNone(error)

    def test_bot_only_plays_legal_actions_through_a_whole_race(self):
        state = f.FormulaDGame.init_game({"track": "harbor", "laps": 1, "seed": 3}, PLAYERS)
        guard = 0
        while not state["game_over"]:
            guard += 1
            self.assertLess(guard, 4000)
            pending = None
            for pid in state["order"]:
                if f.FormulaDGame.get_legal_actions(state, pid):
                    pending = pid
                    break
            self.assertIsNotNone(pending)
            action = f.FormulaDGame.bot_move(state, pending)
            self.assertIsNotNone(action, f"bot had no move in phase {state['phase']}")
            _, error = act(state, pending, action)
            self.assertIsNone(error, f"bot action rejected: {error} ({action})")
        self.assertEqual(len(state["standings"]), 3)
        self.assertEqual(sorted(row["place"] for row in state["standings"]), [1, 2, 3])
        # A bot that never leaves first gear would need dozens of rounds per lap.
        self.assertLess(state["round"], 60)
        self.assertTrue(any(row["stats"]["top_gear"] > 1 for row in state["standings"]))


if __name__ == "__main__":
    unittest.main()
