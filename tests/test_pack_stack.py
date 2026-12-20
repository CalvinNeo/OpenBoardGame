import copy
import random
import unittest

from jsonschema import Draft7Validator

from game.pack_stack import (
    ACTION_SCHEMA,
    COLS,
    DICE_FACES,
    PIECE_SUPPLY,
    ROUND_BONUS,
    ROWS,
    SIZES,
    STARTING_POINTS,
    TRUCKS,
    TRUCK_IDS,
    PackStackGame as Game,
    column_heights,
    find_level,
    legal_placements,
    pack_truck,
    pick_options,
    piece_cells,
    remaining_counts,
    score_load,
)


def players(count=4):
    names = ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye"]
    return [
        {"player_id": f"player-{index}", "name": names[index] if index < len(names) else f"Player {index}", "seat": index}
        for index in range(count)
    ]


def setup(count=4, seed=11, **config):
    return Game.init_game({"seed": seed, **config}, players(count))


def act(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(f"{kind} rejected: {error}")
    return events


def reject(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if not error:
        raise AssertionError(f"{kind} should have been rejected")
    return error


def draft_all(state, prefer_offer=True):
    """Finish the truck draft; returns {player_id: chosen truck id}."""
    chosen = {}
    while state["phase"] == "pick":
        picker = state["pick_order"][state["pick_turn"]]
        options = pick_options(state, picker)
        offer = next((option for option in options if option["source"] == "offer"), None)
        option = offer if (prefer_offer and offer) else options[0]
        if option["source"] == "offer":
            act(state, picker, "pick_truck", source="offer", owner=option["owner"], truck=option["truck"])
        else:
            act(state, picker, "pick_truck", source="deck")
        chosen[picker] = state["trucks"][picker]
    return chosen


def confirm_round(state):
    for player_id in state["turn_order"]:
        kind = "next_round" if state["phase"] == "round_end" else "confirm_end"
        if kind in Game.get_legal_actions(state, player_id):
            act(state, player_id, kind)


class PackStackSetupTests(unittest.TestCase):
    def test_registered_with_official_counts(self):
        from game.registry import get_game

        definition = get_game(Game.game_id)
        self.assertIsNotNone(definition)
        self.assertIs(definition.module, Game)
        self.assertEqual((definition.min_players, definition.max_players), (3, 6))
        self.assertEqual(Game.supported_player_counts, (3, 4, 5, 6))
        self.assertTrue(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "place", "step": 0, "size": 2, "row": 0, "col": 0, "axis": "x"}))

    def test_truck_catalog_matches_printed_height_split(self):
        self.assertEqual(len(TRUCK_IDS), 30)
        self.assertEqual(len(set(TRUCK_IDS)), 30)
        heights = [TRUCKS[truck_id]["height"] for truck_id in TRUCK_IDS]
        self.assertEqual({height: heights.count(height) for height in (1, 2, 3, 4)}, {1: 9, 2: 10, 3: 6, 4: 5})
        for truck_id in TRUCK_IDS:
            truck = TRUCKS[truck_id]
            self.assertEqual(len(truck["mask"]), ROWS)
            self.assertTrue(all(len(row) == COLS and set(row) <= {"#", "."} for row in truck["mask"]))
            self.assertGreater(truck["cells"], 0)
            self.assertEqual(truck["capacity"], truck["cells"] * truck["height"])

    def test_dice_never_exceed_the_printed_supply(self):
        self.assertEqual(SIZES, [1, 2, 3, 4, 5])
        for size in SIZES:
            self.assertEqual(len(DICE_FACES[size]), 6)
            self.assertTrue(all(0 <= face <= 5 for face in DICE_FACES[size]))
            self.assertLessEqual(max(DICE_FACES[size]) * 6, PIECE_SUPPLY[size], size)
        self.assertEqual(DICE_FACES[1], [1, 1, 2, 3, 4, 5])
        self.assertEqual(DICE_FACES[5], [0, 0, 1, 1, 2, 2])
        self.assertEqual(PIECE_SUPPLY, {1: 30, 2: 24, 3: 18, 4: 12, 5: 12})

    def test_seeded_setup_is_deterministic_and_bounded(self):
        for count in range(3, 7):
            state = setup(count, seed=23)
            self.assertEqual(state, setup(count, seed=23))
            self.assertEqual(state["phase"], "pick")
            self.assertEqual(state["round"], 1)
            self.assertEqual(sorted(state["turn_order"]), sorted(player["player_id"] for player in players(count)))
            self.assertEqual({len(offer) for offer in state["offers"].values()}, {2 if count <= 4 else 1})
            self.assertEqual(len(state["deck"]) + sum(len(offer) for offer in state["offers"].values()), 30)
            for player_id in state["turn_order"]:
                self.assertEqual(state["points"][player_id], STARTING_POINTS)
                self.assertEqual(state["cargo"][player_id], state["dice"][player_id])
                self.assertTrue(all(0 <= count_ <= max(DICE_FACES[size]) for size, count_ in zip(SIZES, state["cargo"][player_id])))
        for bad in ({"seed": "x"}, {"unknown": 1}, {"starting_points": 60}):
            with self.assertRaises(ValueError):
                Game.init_game(bad, players(4))
        for count in (2, 7):
            with self.assertRaises(ValueError):
                Game.init_game({}, players(count))
        with self.assertRaises(ValueError):
            Game.init_game({}, players(3)[:2] * 2)

    def test_quick_game_uses_forty_starting_points(self):
        state = setup(4, starting_points=40)
        self.assertTrue(all(points == 40 for points in state["points"].values()))
        self.assertEqual(Game.get_public_view(state, "player-0")["config"]["starting_points"], 40)


class PickTruckTests(unittest.TestCase):
    def test_only_the_current_picker_may_act(self):
        state = setup(4)
        picker = state["pick_order"][0]
        for player_id in state["turn_order"]:
            expected = ["pick_truck"] if player_id == picker else []
            self.assertEqual(Game.get_legal_actions(state, player_id), expected)
        reject(state, state["pick_order"][1], "pick_truck", source="deck")
        act(state, picker, "pick_truck", source="deck")
        self.assertEqual(state["pick_turn"], 1)

    def test_players_cannot_take_their_own_offer(self):
        state = setup(4)
        picker = state["pick_order"][0]
        own = state["offers"][picker][0]
        error = reject(state, picker, "pick_truck", source="offer", owner=picker, truck=own)
        self.assertIn("not available", error)
        self.assertIsNone(state["trucks"][picker])
        other = state["pick_order"][1]
        taken = state["offers"][other][0]
        act(state, picker, "pick_truck", source="offer", owner=other, truck=taken)
        self.assertEqual(state["trucks"][picker], taken)
        self.assertNotIn(taken, state["offers"][other])

    def test_last_picker_must_draw_from_the_deck(self):
        state = setup(5)
        order = state["pick_order"]
        for picker in order[:-1]:
            options = pick_options(state, picker)
            self.assertTrue(any(option["source"] == "offer" for option in options))
            self.assertTrue(any(option["source"] == "deck" for option in options))
            act(state, picker, "pick_truck", source="deck")
        last = order[-1]
        self.assertEqual(pick_options(state, last), [{"source": "deck", "owner": None, "truck": None}])
        reject(state, last, "pick_truck", source="offer", owner=order[0], truck=state["offers"][order[0]][0])
        act(state, last, "pick_truck", source="deck")
        self.assertEqual(state["phase"], "load")
        self.assertTrue(all(not offer for offer in state["offers"].values()))

    def test_unused_offers_are_discarded_and_the_deck_reshuffles(self):
        state = setup(4)
        chosen = draft_all(state)
        self.assertEqual(set(chosen), set(state["turn_order"]))
        self.assertEqual(state["phase"], "load")
        used = set(state["trucks"].values())
        self.assertEqual(len(used), 4)
        self.assertEqual(len(state["deck"]) + len(state["discard"]) + len(used), 30)
        # Empty deck: drawing reshuffles the discard pile instead of failing.
        pool = set(TRUCK_IDS[:8])
        state["deck"], state["discard"] = [], sorted(pool)
        state["phase"], state["pick_turn"] = "pick", 1
        picker = state["pick_order"][1]
        act(state, picker, "pick_truck", source="deck")
        self.assertEqual(state["discard"], [])
        self.assertEqual(len(state["deck"]), 7)
        self.assertIn(state["trucks"][picker], pool)
        self.assertNotIn(state["trucks"][picker], state["deck"])

    def test_pick_order_rotates_between_rounds(self):
        state = setup(4)
        first = list(state["pick_order"])
        draft_all(state)
        for player_id in state["turn_order"]:
            act(state, player_id, "done_loading")
        self.assertEqual(state["phase"], "round_end")
        confirm_round(state)
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["pick_order"], first[1:] + first[:1])


class PlacementTests(unittest.TestCase):
    def _load_state(self, truck_id="t10", cargo=(2, 2, 1, 1, 1), player="player-0"):
        state = setup(4)
        draft_all(state)
        state["trucks"][player] = truck_id
        state["cargo"][player] = list(cargo)
        state["placements"][player] = []
        return state

    def test_bounds_blocked_cells_and_height_limits(self):
        state = self._load_state("t09", (0, 0, 0, 0, 2))  # single 5-long row, 1 level
        player = "player-0"
        reject(state, player, "place", size=5, row=0, col=1, axis="x")  # runs off the row
        reject(state, player, "place", size=5, row=1, col=0, axis="x")  # blocked row
        reject(state, player, "place", size=2, row=0, col=0, axis="z")  # upright exceeds height 1
        act(state, player, "place", size=5, row=0, col=0, axis="x")
        self.assertEqual(len(state["placements"][player]), 1)
        self.assertEqual(state["placements"][player][0]["level"], 0)

    def test_horizontal_bars_need_flat_support(self):
        state = self._load_state("t10", (2, 2, 0, 0, 0))  # 5x3, 2 levels
        player = "player-0"
        act(state, player, "place", size=1, row=0, col=0, axis="x")
        # (0,0) stands 1 high while (0,1) is empty, so a 2-bar across them would overhang.
        self.assertIsNone(find_level("t10", state["placements"][player], 2, 0, 0, "x"))
        reject(state, player, "place", size=2, row=0, col=0, axis="x")
        # The same bar fits on the untouched row.
        act(state, player, "place", size=2, row=1, col=0, axis="x")
        # An upright bar stacks on a column and needs headroom.
        act(state, player, "place", size=2, row=0, col=1, axis="z")
        reject(state, player, "place", size=1, row=0, col=1, axis="z")  # column already 2 high
        heights = column_heights("t10", state["placements"][player])
        self.assertEqual(heights[0][0], 1)
        self.assertEqual(heights[0][1], 2)
        self.assertEqual(heights[1][0], 1)

    def test_vertical_bars_and_overlap(self):
        state = self._load_state("t28", (2, 1, 1, 1, 0))  # 3x2 footprint, 4 levels
        player = "player-0"
        act(state, player, "place", size=4, row=0, col=0, axis="z")
        self.assertEqual(piece_cells(state["placements"][player][0]), [(0, 0, level) for level in range(4)])
        reject(state, player, "place", size=1, row=0, col=0, axis="z")  # no headroom left
        reject(state, player, "place", size=2, row=0, col=0, axis="y")  # uneven support
        reject(state, player, "place", size=2, row=1, col=1, axis="y")  # blocked row 2
        act(state, player, "place", size=2, row=0, col=1, axis="y")
        self.assertEqual(column_heights("t28", state["placements"][player])[1][1], 1)

    def test_cannot_place_more_pieces_than_dice_allow(self):
        state = self._load_state("t10", (1, 0, 0, 0, 0))
        player = "player-0"
        act(state, player, "place", size=1, row=0, col=0, axis="x")
        error = reject(state, player, "place", size=1, row=0, col=1, axis="x")
        self.assertIn("No piece", error)
        reject(state, player, "place", size=3, row=0, col=1, axis="x")
        self.assertEqual(remaining_counts(state["cargo"][player], state["placements"][player]), [0, 0, 0, 0, 0])

    def test_undo_clear_and_done(self):
        state = self._load_state("t10", (2, 1, 0, 0, 0))
        player = "player-0"
        act(state, player, "place", size=2, row=0, col=0, axis="x")
        act(state, player, "place", size=1, row=0, col=2, axis="x")
        act(state, player, "undo")
        self.assertEqual([piece["size"] for piece in state["placements"][player]], [2])
        act(state, player, "clear")
        self.assertEqual(state["placements"][player], [])
        self.assertNotIn("undo", Game.get_legal_actions(state, player))
        act(state, player, "done_loading")
        self.assertIn(player, state["done"])
        self.assertEqual(Game.get_legal_actions(state, player), [])
        reject(state, player, "place", size=2, row=0, col=0, axis="x")
        reject(state, player, "undo")

    def test_move_and_remove_keep_the_load_supported(self):
        state = self._load_state("t28", (1, 2, 0, 0, 0))  # 3x2 footprint, 4 levels
        player = "player-0"
        act(state, player, "place", size=2, row=0, col=0, axis="z")
        base = state["placements"][player][0]["id"]
        act(state, player, "place", size=1, row=0, col=0, axis="z")
        top = state["placements"][player][1]["id"]
        act(state, player, "place", size=2, row=0, col=1, axis="y")
        free = state["placements"][player][2]["id"]
        # The 1-bar sits on the upright 2-bar, so that bar can neither move nor leave.
        error = reject(state, player, "move", id=base, row=0, col=1, axis="z")
        self.assertIn("resting", error)
        self.assertIn("resting", reject(state, player, "remove", id=base))
        reject(state, player, "move", id=base, row=2, col=2, axis="x")  # blocked cell
        reject(state, player, "move", id=999, row=0, col=1, axis="z")
        # The top bar can move to the empty column, and the free bar can rotate upright on it.
        act(state, player, "move", id=top, row=1, col=0, axis="z")
        moved = next(piece for piece in state["placements"][player] if piece["id"] == top)
        self.assertEqual((moved["row"], moved["col"], moved["axis"], moved["level"]), (1, 0, "z", 0))
        act(state, player, "move", id=free, row=1, col=0, axis="z")
        rotated = next(piece for piece in state["placements"][player] if piece["id"] == free)
        self.assertEqual((rotated["row"], rotated["col"], rotated["axis"], rotated["level"]), (1, 0, "z", 1))
        self.assertEqual(remaining_counts(state["cargo"][player], state["placements"][player]), [0, 0, 0, 0, 0])
        # With nothing resting on it any more, the base bar can be lifted.
        act(state, player, "remove", id=base)
        self.assertEqual(remaining_counts(state["cargo"][player], state["placements"][player]), [0, 1, 0, 0, 0])
        self.assertIn("move", Game.get_legal_actions(state, player))

    def test_illegal_actions_are_rejected_without_changing_state(self):
        state = self._load_state("t10", (2, 0, 0, 0, 0))
        player = "player-0"
        before = copy.deepcopy(state)
        for action in (
            {"type": "place", "step": state["step"] + 1, "size": 2, "row": 0, "col": 0, "axis": "x"},
            {"type": "place", "step": state["step"], "size": 9, "row": 0, "col": 0, "axis": "x"},
            {"type": "pick_truck", "step": state["step"], "source": "deck"},
            {"type": "nope", "step": state["step"]},
            "place",
        ):
            events, error = Game.apply_action(state, player, action)
            self.assertTrue(error, action)
        self.assertEqual(state, before)


class ScoringTests(unittest.TestCase):
    def _round_state(self, trucks, cargos):
        state = setup(len(trucks))
        draft_all(state)
        for player_id in state["turn_order"]:
            state["trucks"][player_id] = trucks[player_id]
            state["cargo"][player_id] = list(cargos[player_id])
            state["placements"][player_id] = []
        return state

    def test_penalty_formula_and_bonus(self):
        trucks = {"player-0": "t05", "player-1": "t05", "player-2": "t01", "player-3": "t01"}
        cargos = {
            "player-0": (0, 0, 0, 0, 2),  # two 5-bars fill a 5x2 single-level truck exactly
            "player-1": (0, 0, 0, 0, 2),  # loads one 5-bar: 5 empty and one bar outside
            "player-2": (0, 0, 0, 0, 0),  # nothing at all: 15 empty
            "player-3": (0, 0, 1, 0, 0),  # one 3-bar on the 5x3 truck
        }
        state = self._round_state(trucks, cargos)
        act(state, "player-0", "place", size=5, row=0, col=0, axis="x")
        act(state, "player-0", "place", size=5, row=1, col=0, axis="x")
        act(state, "player-1", "place", size=5, row=0, col=0, axis="x")
        act(state, "player-3", "place", size=3, row=0, col=0, axis="x")
        for player_id in state["turn_order"]:
            act(state, player_id, "done_loading")
        result = state["round_result"]
        self.assertEqual(result["player-0"]["penalty"], 0)
        self.assertEqual(result["player-0"]["bonus"], ROUND_BONUS)
        self.assertEqual(result["player-1"]["empty"], 5)
        self.assertEqual(result["player-1"]["leftover_volume"], 5)
        self.assertEqual(result["player-1"]["penalty"], 5 + 2 * 5)
        self.assertEqual(result["player-2"]["penalty"], 15)
        self.assertEqual(result["player-3"]["empty"], 12)
        self.assertEqual(result["player-3"]["penalty"], 12)
        self.assertEqual(result["player-3"]["bonus"], 0)
        self.assertEqual(state["points"]["player-0"], STARTING_POINTS + ROUND_BONUS)
        self.assertEqual(state["points"]["player-1"], STARTING_POINTS - 15)
        self.assertEqual(state["points"]["player-3"], STARTING_POINTS - 12)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(len(state["round_history"]), 1)

    def test_tied_lowest_penalties_each_earn_the_bonus(self):
        trucks = {player_id: "t01" for player_id in ("player-0", "player-1", "player-2")}
        state = self._round_state(trucks, {player_id: (0, 0, 0, 0, 0) for player_id in trucks})
        for player_id in state["turn_order"]:
            act(state, player_id, "done_loading")
        self.assertTrue(all(entry["bonus"] == ROUND_BONUS for entry in state["round_result"].values()))
        self.assertTrue(all(points == STARTING_POINTS - 15 + ROUND_BONUS for points in state["points"].values()))

    def test_round_needs_every_player_to_confirm(self):
        state = setup(3)
        draft_all(state)
        for player_id in state["turn_order"]:
            act(state, player_id, "done_loading")
        self.assertEqual(state["phase"], "round_end")
        act(state, "player-0", "next_round")
        act(state, "player-1", "next_round")
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(Game.get_legal_actions(state, "player-0"), [])
        self.assertEqual(Game.get_legal_actions(state, "player-2"), ["next_round"])
        act(state, "player-2", "next_round")
        self.assertEqual(state["phase"], "pick")
        self.assertEqual(state["round"], 2)

    def test_game_ends_when_someone_runs_out_and_winners_tie(self):
        trucks = {player_id: "t01" for player_id in ("player-0", "player-1", "player-2")}
        state = self._round_state(trucks, {player_id: (0, 0, 0, 0, 3) for player_id in trucks})
        state["points"] = {"player-0": 5, "player-1": 60, "player-2": 60}
        # Nobody loads anything: 15 empty + three 5-bars outside = 45, and the tied
        # lowest penalty means everybody earns the bonus.
        for player_id in state["turn_order"]:
            act(state, player_id, "done_loading")
        self.assertEqual(state["points"]["player-0"], 0)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["winners"], ["player-1", "player-2"])
        self.assertFalse(state["game_over"])
        confirm_round(state)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(Game.get_legal_actions(state, "player-0"), [])
        self.assertFalse(state["deck"] is None)


class ViewAndSerializationTests(unittest.TestCase):
    def test_public_view_hides_the_deck_and_exposes_the_catalog(self):
        state = setup(4)
        view = Game.get_public_view(state, "player-0")
        self.assertNotIn("deck", view)
        self.assertNotIn("discard", view)
        self.assertEqual(view["deck_count"], len(state["deck"]))
        self.assertEqual(set(view["trucks"]), set(TRUCK_IDS))
        self.assertEqual(len(view["pieces"]), 5)
        self.assertEqual(view["you"], "player-0")
        self.assertEqual(view["current_picker"], state["pick_order"][0])
        self.assertEqual({player["player_id"] for player in view["players"]}, set(state["turn_order"]))
        blob = repr(view)
        self.assertNotIn("'deck':", blob)
        # The view must survive JSON serialisation for persistence / clients.
        import json

        self.assertEqual(json.loads(json.dumps(view))["round"], 1)

    def test_serialization_round_trip_preserves_replay(self):
        state = setup(4, seed=31)
        draft_all(state)
        snapshot = Game.deserialize(Game.serialize(state))
        for player_id in state["turn_order"]:
            act(state, player_id, "done_loading")
        for player_id in state["turn_order"]:
            act(snapshot, player_id, "done_loading")
        self.assertEqual(state["points"], snapshot["points"])
        self.assertEqual(state["round_result"], snapshot["round_result"])
        self.assertIsNot(snapshot, state)


class BotTests(unittest.TestCase):
    def test_pack_truck_only_returns_legal_placements(self):
        rng = random.Random(5)
        for truck_id in TRUCK_IDS:
            plan = pack_truck(truck_id, [1, 1, 1, 1, 1], rng, tries=3)
            placed = []
            for piece in plan:
                level = find_level(truck_id, placed, piece["size"], piece["row"], piece["col"], piece["axis"])
                self.assertIsNotNone(level, (truck_id, piece))
                self.assertEqual(level, piece["level"])
                placed.append(piece)
            heights = column_heights(truck_id, placed)
            for row in range(ROWS):
                for col in range(COLS):
                    self.assertLessEqual(heights[row][col], TRUCKS[truck_id]["height"])
            detail = score_load(truck_id, [1, 1, 1, 1, 1], placed)
            self.assertGreaterEqual(detail["empty"], 0)
            self.assertGreaterEqual(detail["leftover_volume"], 0)
            self.assertLessEqual(detail["loaded"], detail["capacity"])

    def test_packer_fills_a_perfect_fit(self):
        rng = random.Random(3)
        plan = pack_truck("t05", [0, 0, 0, 0, 2], rng, tries=4)  # 5x2 single level, two 5-bars
        self.assertEqual(score_load("t05", [0, 0, 0, 0, 2], plan)["penalty"], 0)
        plan = pack_truck("t28", [1, 0, 0, 0, 0], rng, tries=4)  # upright 1 in a 4-high column
        self.assertGreaterEqual(score_load("t28", [1, 0, 0, 0, 0], plan)["loaded"], 1)

    def test_bot_moves_are_legal_in_every_phase(self):
        state = setup(3, seed=9, starting_points=40)
        for _ in range(20000):
            acted = False
            for player_id in state["turn_order"]:
                action = Game.bot_move(state, player_id)
                if action is None:
                    continue
                self.assertIn(action["type"], Game.get_legal_actions(state, player_id))
                Draft7Validator(ACTION_SCHEMA).validate(action)
                events, error = Game.apply_action(state, player_id, action)
                self.assertIsNone(error, action)
                acted = True
            if state["game_over"] or not acted:
                break
        self.assertTrue(state["game_over"])

    def test_all_bot_game_finishes_and_scores_consistently(self):
        state = setup(4, seed=4, starting_points=40)
        guard = 0
        while not state["game_over"] and guard < 20000:
            guard += 1
            progressed = False
            for player_id in state["turn_order"]:
                action = Game.bot_move(state, player_id)
                if action is None:
                    continue
                _, error = Game.apply_action(state, player_id, action)
                self.assertIsNone(error)
                progressed = True
                if state["game_over"]:
                    break
            if not progressed:
                self.fail(f"bots stalled in phase {state['phase']}")
        self.assertTrue(state["game_over"], "bot game did not finish")
        self.assertGreaterEqual(state["round"], 2)
        self.assertLessEqual(state["round"], 25)
        self.assertTrue(all(0 <= points <= STARTING_POINTS + ROUND_BONUS * state["round"] for points in state["points"].values()))
        self.assertTrue(state["winners"])
        top = max(state["points"].values())
        self.assertEqual(state["winners"], [player_id for player_id in state["turn_order"] if state["points"][player_id] == top])
        for entry in state["round_history"]:
            for detail in entry["players"].values():
                self.assertEqual(detail["penalty"], detail["empty"] + 2 * detail["leftover_volume"])


if __name__ == "__main__":
    unittest.main()
