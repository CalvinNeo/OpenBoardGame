import asyncio
import copy
import json
import random
import tempfile
import unittest
from collections import Counter
from unittest.mock import AsyncMock, patch

from jsonschema import Draft7Validator

from game.registry import get_game
from game.cat_palette import (
    ACTION_SCHEMA,
    BACK_SLOTS,
    CANVAS_SIZE,
    COLOR_IDS,
    CONTROL,
    DATA,
    FRAMES,
    FRONT_SLOTS,
    HAND_LIMIT,
    ICONS,
    PAINT_IDS,
    PAINTS,
    PHOTO_COST,
    SET_BONUS,
    SHAPES,
    SUPPLY,
    TROPHY_POINTS,
    CatPaletteGame as Game,
    _advance_turn,
    _check_finish,
    _end_game,
    _gain_paint,
    all_orientations,
    can_place,
    completed_frames,
    legal_placements,
    mix_paint,
    photo_placements,
    required_paints,
    score_breakdown,
    shape_cells,
)

NAMES = ["Alice", "Bob", "Carol", "Daria"]


def players(count=3, bots=()):
    return [
        {
            "player_id": f"p{index}",
            "name": NAMES[index] if index < len(NAMES) else f"Player {index}",
            "seat": index,
            "is_bot": index in bots,
        }
        for index in range(count)
    ]


def setup(count=3, seed=7, mode="basic", bots=()):
    state = Game.init_game({"mode": mode, "seed": seed}, players(count, bots))
    # Empty hands keep every test independent from the shuffled opening card.
    for player in state["players"].values():
        player["cards"] = []
    return state


def act(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(f"{kind} by {player_id}: {error}")
    return events


def reject(state, player_id, action):
    before = copy.deepcopy(state)
    _, error = Game.apply_action(state, player_id, action)
    if not error:
        raise AssertionError(f"expected an error for {action}")
    if state != before:
        raise AssertionError(f"rejected action changed the state: {action}")


def seed_piece(state, player_id, uid, color, cells, shape="I2"):
    player = state["players"][player_id]
    player["pieces"][uid] = {"color": color, "shape": shape, "cells": [list(cell) for cell in cells]}
    for cell in cells:
        player["canvas"][f"{cell[0]},{cell[1]}"] = uid


def fill_canvas(state, player_id, skip=()):
    """Cover the canvas with 2x2 blocks, leaving the skipped cells empty."""
    skip = {tuple(cell) for cell in skip}
    index = 0
    for row in range(0, CANVAS_SIZE, 2):
        for col in range(0, CANVAS_SIZE, 2):
            cells = [(row, col), (row, col + 1), (row + 1, col), (row + 1, col + 1)]
            kept = [cell for cell in cells if cell not in skip]
            index += 1
            if kept:
                seed_piece(state, player_id, f"fill-{player_id}-{index}", "blue", kept, "O4")


def set_front(state, *pieces):
    state["front"] = [{"uid": uid, "color": color, "shape": shape} for uid, color, shape in pieces]


def give_card(state, player_id, card_id, uid=None):
    uid = uid or f"{card_id}-test"
    state["players"][player_id]["cards"].append({"uid": uid, "id": card_id})
    return uid


class CatPaletteSetupTests(unittest.TestCase):
    def test_registered_and_seeded_setup(self):
        self.assertIs(get_game(Game.game_id).module, Game)
        self.assertEqual(Game.game_id, "cat_palette")
        for count in (2, 3, 4):
            state = Game.init_game({"seed": 17}, players(count))
            self.assertEqual(state, Game.init_game({"seed": 17}, players(count)))
            self.assertEqual(len(state["players"]), count)
            self.assertEqual(len(state["front"]), FRONT_SLOTS)
            self.assertEqual(len(state["back"]), BACK_SLOTS)
            self.assertEqual(state["stage"], "playing")
            self.assertEqual(state["config"], {"mode": "basic"})
            self.assertEqual(state["seed"], 17)
            self.assertEqual(state["paint_supply"], dict(SUPPLY["basic"]))
            self.assertEqual(sorted(state["order"]), sorted(state["players"]))
            for player in state["players"].values():
                self.assertEqual(len(player["cards"]), 1)
                self.assertEqual(player["canvas"], {})
                self.assertEqual(player["photos"], 0)
        other = Game.init_game({"seed": 18}, players(2))
        self.assertNotEqual(state["deck"], other["deck"])

    def test_invalid_configuration_and_roster_are_rejected(self):
        for config in ({"mode": "expert"}, {"seed": "x"}, {"unknown": 1}, {"mode": 1}):
            with self.assertRaises(ValueError):
                Game.init_game(config, players(2))
        with self.assertRaises(ValueError):
            Game.init_game({}, players(1))
        with self.assertRaises(ValueError):
            Game.init_game({}, players(2) + players(2))
        with self.assertRaises(ValueError):
            Game.init_game({}, players(5))
        self.assertFalse(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "nope", "step": 0}))
        self.assertFalse(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "place"}))

    def test_piece_deck_matches_the_recipe(self):
        state = Game.init_game({"seed": 21}, players(2))
        pieces = state["front"] + state["back"] + state["deck"]
        expected = Counter(
            (color, shape)
            for color in COLOR_IDS
            for shape, count in DATA["deck_recipe"].items()
            for _ in range(count)
        )
        self.assertEqual(Counter((piece["color"], piece["shape"]) for piece in pieces), expected)
        self.assertEqual(len({piece["uid"] for piece in pieces}), len(pieces))
        for shape in DATA["deck_recipe"]:
            self.assertIn(shape, SHAPES)
        self.assertIn("I1", DATA["deck_recipe"])

    def test_canvas_layout_is_consistent(self):
        self.assertEqual(CANVAS_SIZE, 6)
        frame_cells = [cell for frame in FRAMES for cell in frame["cells"]]
        self.assertEqual(len(FRAMES), 3)
        self.assertEqual(len(frame_cells), 12)
        self.assertEqual(len(ICONS), 4)
        self.assertEqual(len(CONTROL), 4)
        marked = [tuple(cell) for cell in frame_cells] + list(ICONS) + list(CONTROL)
        self.assertEqual(len(set(marked)), len(marked))
        for row, col in marked:
            self.assertTrue(0 <= row < CANVAS_SIZE and 0 <= col < CANVAS_SIZE)
        self.assertEqual(sum(CONTROL.values()), 8)
        self.assertEqual(set(ICONS.values()) <= set(COLOR_IDS), True)
        for shape, cells in SHAPES.items():
            self.assertEqual(len(cells), len(set(tuple(cell) for cell in cells)), shape)
            self.assertEqual(len(cells), 1 if shape in ("I1", "P1") else int(shape[-1]))


class CatPaletteShapeTests(unittest.TestCase):
    def test_orientation_counts_and_normalisation(self):
        expected = {"I1": 1, "P1": 1, "I2": 2, "I3": 2, "L3": 4, "O4": 1, "L4": 8, "T4": 4, "S4": 4, "I4": 2}
        for shape, count in expected.items():
            orientations = all_orientations(shape)
            self.assertEqual(len(orientations), count, shape)
            seen = set()
            for rotation, flip, cells in orientations:
                self.assertEqual(len(cells), len(SHAPES[shape]))
                self.assertEqual(cells, shape_cells(shape, rotation, flip))
                self.assertEqual(min(row for row, _ in cells), 0)
                self.assertEqual(min(col for _, col in cells), 0)
                self.assertEqual(cells, tuple(sorted(cells)))
                self.assertNotIn(cells, seen)
                seen.add(cells)

    def test_legal_placements_cover_every_distinct_fit(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        set_front(state, ("sq", "red", "O4"), ("bar", "red", "I2"), ("ell", "red", "L4"))
        self.assertEqual(len(legal_placements(state, player_id, 0)), 25)
        self.assertEqual(len(legal_placements(state, player_id, 1)), 60)
        self.assertEqual(len(legal_placements(state, player_id, 2)), len({
            placement["cells"] for placement in legal_placements(state, player_id, 2)
        }))
        self.assertTrue(legal_placements(state, player_id, 0))
        self.assertEqual(legal_placements(state, player_id, 9), [])
        for placement in legal_placements(state, player_id, 2):
            for row, col in placement["cells"]:
                self.assertTrue(0 <= row < CANVAS_SIZE and 0 <= col < CANVAS_SIZE)


class CatPaletteMixingTests(unittest.TestCase):
    def test_mixing_table(self):
        self.assertEqual(mix_paint("red", "yellow"), "orange")
        self.assertEqual(mix_paint("yellow", "red"), "orange")
        self.assertEqual(mix_paint("blue", "yellow"), "green")
        self.assertEqual(mix_paint("blue", "red"), "purple")
        self.assertEqual(mix_paint("orange", "green"), "amber")
        self.assertEqual(mix_paint("orange", "purple"), "rose")
        self.assertEqual(mix_paint("green", "purple"), "teal")
        for same in COLOR_IDS:
            self.assertIsNone(mix_paint(same, same))
        self.assertIsNone(mix_paint("red", "orange"))
        self.assertIsNone(mix_paint("yellow", "green"))
        self.assertIsNone(mix_paint("blue", "purple"))
        mixes = {(a, b) for a in COLOR_IDS for b in COLOR_IDS if mix_paint(a, b)}
        self.assertEqual({mix_paint(a, b) for a, b in mixes}, set(PAINT_IDS))

    def test_paint_marker_needs_two_shared_edges_and_stock(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        seed_piece(state, player_id, "seedA", "yellow", [(2, 2), (2, 3)])
        needs, junctions = required_paints(state["players"][player_id], "red", [(3, 2), (3, 3)])
        self.assertEqual(needs, {"orange": 1})
        self.assertEqual(junctions[0]["edges"], 2)
        self.assertEqual(junctions[0]["paint"], "orange")
        self.assertEqual(required_paints(state["players"][player_id], "red", [(3, 2), (4, 2)])[0], {})
        self.assertEqual(required_paints(state["players"][player_id], "yellow", [(3, 2), (3, 3)])[0], {})
        self.assertEqual(required_paints(state["players"][player_id], "red", [(0, 0), (0, 1)])[0], {})
        self.assertTrue(can_place(state, player_id, "red", [(3, 2), (3, 3)]))
        state["paint_supply"]["orange"] = 0
        self.assertFalse(can_place(state, player_id, "red", [(3, 2), (3, 3)]))
        self.assertTrue(can_place(state, player_id, "red", [(3, 2), (4, 2)]))
        self.assertFalse(can_place(state, player_id, "red", [(2, 2)]))
        self.assertFalse(can_place(state, player_id, "red", [(6, 0)]))

    def test_placing_a_piece_collects_paint_and_refills_the_rows(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        player = state["players"][player_id]
        seed_piece(state, player_id, "seedA", "yellow", [(2, 2), (2, 3)])
        set_front(state, ("t1", "red", "I2"), ("t2", "blue", "O4"), ("t3", "green", "I3"))
        before_supply = state["paint_supply"]["orange"]
        before_deck = len(state["deck"])
        act(state, player_id, "place", slot=0, row=3, col=2, rotation=0, flip=False)
        self.assertEqual(player["paints"]["orange"], 1)
        self.assertEqual(state["paint_supply"]["orange"], before_supply - 1)
        self.assertEqual(player["canvas"]["3,2"], "t1")
        self.assertEqual(player["canvas"]["3,3"], "t1")
        self.assertEqual(player["pieces"]["t1"], {"color": "red", "shape": "I2", "cells": [[3, 2], [3, 3]]})
        self.assertEqual(len(player["junctions"]), 1)
        self.assertEqual(player["junctions"][0]["paint"], "orange")
        self.assertEqual(len(state["front"]), FRONT_SLOTS)
        self.assertEqual(len(state["back"]), BACK_SLOTS)
        self.assertEqual(len(state["deck"]), before_deck - 1)
        self.assertNotIn("t1", [piece["uid"] for piece in state["front"] + state["back"] + state["deck"]])
        self.assertNotEqual(Game.active_player(state), player_id)
        self.assertEqual(state["turn"], 1)

    def test_illegal_and_out_of_turn_actions_are_rejected(self):
        state = setup(3, seed=3)
        player_id = Game.active_player(state)
        other = next(pid for pid in state["order"] if pid != player_id)
        seed_piece(state, player_id, "seedA", "yellow", [(2, 2), (2, 3)])
        set_front(state, ("t1", "red", "I2"), ("t2", "blue", "O4"), ("t3", "green", "I3"))
        step = state["step"]
        reject(state, other, {"type": "place", "step": step, "slot": 0, "row": 0, "col": 0, "rotation": 0, "flip": False})
        reject(state, player_id, {"type": "place", "step": step + 1, "slot": 0, "row": 0, "col": 0, "rotation": 0, "flip": False})
        reject(state, player_id, {"type": "place", "step": step, "slot": 0, "row": 2, "col": 2, "rotation": 0, "flip": False})
        reject(state, player_id, {"type": "place", "step": step, "slot": 0, "row": 0, "col": 0})
        reject(state, player_id, {"type": "place", "step": step, "slot": 0, "row": 0, "col": 0, "rotation": 0, "flip": False, "color": "red"})
        reject(state, player_id, {"type": "place", "step": step, "slot": 5, "row": 0, "col": 0, "rotation": 0, "flip": False})
        reject(state, player_id, {"type": "pass", "step": step})
        reject(state, player_id, {"type": "confirm_end", "step": step})
        act(state, player_id, "place", slot=1, row=4, col=4, rotation=0, flip=False)
        reject(state, player_id, {"type": "place", "step": state["step"], "slot": 0, "row": 0, "col": 0, "rotation": 0, "flip": False})


class CatPaletteIconAndPhotoTests(unittest.TestCase):
    def test_rain_tiger_icon_draws_only_for_a_matching_colour(self):
        state = setup(2, seed=3)
        first = Game.active_player(state)
        second = next(pid for pid in state["order"] if pid != first)
        self.assertEqual(ICONS[(1, 2)], "red")
        set_front(state, ("t1", "red", "I1"), ("t2", "yellow", "I1"), ("t3", "blue", "I1"))
        act(state, first, "place", slot=0, row=1, col=2, rotation=0, flip=False)
        self.assertEqual(len(state["players"][first]["cards"]), 1)
        self.assertEqual(state["players"][first]["cards"][0]["id"] in {card["id"] for card in DATA["cards"]}, True)
        self.assertEqual(Game.active_player(state), second)
        act(state, second, "place", slot=0, row=1, col=2, rotation=0, flip=False)
        self.assertEqual(state["players"][second]["cards"], [])

    def test_hand_limit_blocks_icon_draws(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        state["players"][player_id]["cards"] = [
            {"uid": f"c{index}", "id": "refresh"} for index in range(HAND_LIMIT)
        ]
        set_front(state, ("t1", "red", "I1"), ("t2", "yellow", "I1"), ("t3", "blue", "I1"))
        act(state, player_id, "place", slot=0, row=1, col=2, rotation=0, flip=False)
        self.assertEqual(len(state["players"][player_id]["cards"]), HAND_LIMIT)

    def test_photo_progress_basic_mode_counts_every_paint(self):
        state = setup(2, seed=3, mode="basic")
        player_id = Game.active_player(state)
        player = state["players"][player_id]
        for _ in range(PHOTO_COST - 1):
            _gain_paint(state, player_id, "orange")
        self.assertEqual(player["photos"], 0)
        self.assertEqual(player["photo_progress"], PHOTO_COST - 1)
        _gain_paint(state, player_id, "orange")
        self.assertEqual(player["photos"], 1)
        self.assertEqual(player["photo_progress"], 0)

    def test_photo_progress_advanced_mode_needs_distinct_paints(self):
        state = setup(2, seed=3, mode="advanced")
        player_id = Game.active_player(state)
        player = state["players"][player_id]
        for paint in ("orange", "orange", "green", "green", "orange"):
            _gain_paint(state, player_id, paint)
        self.assertEqual(player["photos"], 0)
        self.assertEqual(set(player["photo_types"]), {"orange", "green"})
        _gain_paint(state, player_id, "purple")
        _gain_paint(state, player_id, "amber")
        self.assertEqual(player["photos"], 1)
        self.assertEqual(player["photo_types"], [])

    def test_photo_is_a_wild_single_cell_patch(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        player = state["players"][player_id]
        player["photos"] = 1
        set_front(state, ("t1", "red", "I2"), ("t2", "blue", "O4"), ("t3", "green", "I3"))
        cells = photo_placements(state, player_id)
        self.assertEqual(len(cells), CANVAS_SIZE * CANVAS_SIZE)
        self.assertEqual(set(cells[0]["colors"]), set(COLOR_IDS))
        self.assertIn("place_photo", Game.get_legal_actions(state, player_id))
        act(state, player_id, "place_photo", row=0, col=0, color="blue")
        self.assertEqual(player["photos"], 0)
        self.assertEqual(player["canvas"]["0,0"], f"photo-{player_id}-1")
        self.assertEqual(player["pieces"][f"photo-{player_id}-1"], {"color": "blue", "shape": "P1", "cells": [[0, 0]]})
        self.assertEqual(Game.active_player(state), player_id)
        self.assertIn("place", Game.get_legal_actions(state, player_id))
        reject(state, player_id, {"type": "place_photo", "step": state["step"], "row": 0, "col": 1, "color": "blue"})

    def test_photo_can_be_the_only_move_and_finishes_the_canvas(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        player = state["players"][player_id]
        fill_canvas(state, player_id, skip=[(5, 5)])
        player["photos"] = 1
        set_front(state, ("t1", "red", "I2"), ("t2", "blue", "O4"), ("t3", "green", "I3"))
        self.assertEqual(Game.get_legal_actions(state, player_id), ["place_photo", "pass"])
        act(state, player_id, "place_photo", row=5, col=5, color="blue")
        self.assertTrue(player["finished"])
        self.assertEqual(player["trophy"], 1)
        self.assertEqual(state["trophies"], [player_id])
        self.assertNotEqual(Game.active_player(state), player_id)


class CatPaletteCardTests(unittest.TestCase):
    def test_refresh_replaces_the_front_row(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        uid = give_card(state, player_id, "refresh")
        before = [piece["uid"] for piece in state["front"]]
        back = [piece["uid"] for piece in state["back"]]
        act(state, player_id, "play_card", card=uid)
        self.assertEqual([piece["uid"] for piece in state["front"]], back)
        self.assertFalse(set(before) & {piece["uid"] for piece in state["front"]})
        self.assertEqual(len(state["back"]), BACK_SLOTS)
        self.assertEqual(state["card_discard"][-1]["uid"], uid)
        self.assertNotIn(uid, [card["uid"] for card in state["players"][player_id]["cards"]])

    def test_only_one_card_per_turn(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        first = give_card(state, player_id, "patch")
        second = give_card(state, player_id, "inspire")
        act(state, player_id, "play_card", card=first)
        self.assertNotIn("play_card", Game.get_legal_actions(state, player_id))
        reject(state, player_id, {"type": "play_card", "step": state["step"], "card": second})

    def test_recolor_changes_the_piece_colour_for_this_turn(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        uid = give_card(state, player_id, "recolor")
        set_front(state, ("t1", "red", "I2"), ("t2", "blue", "O4"), ("t3", "green", "I3"))
        act(state, player_id, "play_card", card=uid, arg="blue")
        self.assertEqual(state["players"][player_id]["recolor"], "blue")
        act(state, player_id, "place", slot=0, row=0, col=0, rotation=0, flip=False)
        self.assertEqual(state["players"][player_id]["pieces"]["t1"]["color"], "blue")

    def test_brush_takes_one_paint_from_the_supply(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        uid = give_card(state, player_id, "brush")
        before = state["paint_supply"]["orange"]
        act(state, player_id, "play_card", card=uid, arg="orange")
        self.assertEqual(state["players"][player_id]["paints"]["orange"], 1)
        self.assertEqual(state["paint_supply"]["orange"], before - 1)
        self.assertEqual(state["players"][player_id]["photo_progress"], 1)
        empty = setup(2, seed=3)
        empty_player = Game.active_player(empty)
        empty["paint_supply"]["orange"] = 0
        other = give_card(empty, empty_player, "brush")
        reject(empty, empty_player, {"type": "play_card", "step": empty["step"], "card": other, "arg": "orange"})

    def test_jealousy_steals_one_paint_from_the_leader(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        leader = next(pid for pid in state["order"] if pid != player_id)
        uid = give_card(state, player_id, "jealousy")
        reject(state, player_id, {"type": "play_card", "step": state["step"], "card": uid, "target": leader, "arg": "green"})
        state["players"][leader]["paints"]["green"] = 3
        act(state, player_id, "play_card", card=uid, target=leader, arg="green")
        self.assertEqual(state["players"][leader]["paints"]["green"], 2)
        self.assertEqual(state["players"][player_id]["paints"]["green"], 1)

    def test_inspire_draws_two_and_patch_grants_a_photo(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        player = state["players"][player_id]
        patch = give_card(state, player_id, "patch")
        act(state, player_id, "play_card", card=patch)
        self.assertEqual(player["photos"], 1)
        state["order"].remove(player_id)
        state["order"].insert(state["current_index"], player_id)
        state["current_index"] = 0
        player["card_played"] = False
        inspire = give_card(state, player_id, "inspire")
        act(state, player_id, "play_card", card=inspire)
        self.assertEqual(len(player["cards"]), 2)


class CatPaletteScoringTests(unittest.TestCase):
    def test_score_breakdown(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        player = state["players"][player_id]
        player["paints"] = {"orange": 2, "green": 1, "purple": 1, "amber": 1, "rose": 1, "teal": 1}
        player["trophy"] = 1
        seed_piece(state, player_id, "frame", "red", FRAMES[0]["cells"], "O4")
        self.assertEqual(completed_frames(player), ["F1"])
        row = score_breakdown(state, player_id)
        self.assertEqual(row["paint_points"], 17)
        self.assertEqual(row["distinct_paints"], 6)
        self.assertEqual(row["set_bonus"], SET_BONUS)
        self.assertEqual(row["cats"], 1)
        self.assertEqual(row["trophy"], TROPHY_POINTS[0])
        self.assertEqual(row["control"], sum(CONTROL.values()))
        self.assertEqual(row["total"], 17 + SET_BONUS + 1 + TROPHY_POINTS[0] - sum(CONTROL.values()))
        seed_piece(state, player_id, "ctrl", "blue", [(5, 0)], "I1")
        self.assertEqual(score_breakdown(state, player_id)["control"], sum(CONTROL.values()) - CONTROL[(5, 0)])
        player["paints"]["teal"] = 0
        self.assertEqual(score_breakdown(state, player_id)["set_bonus"], 0)

    def test_first_three_finishers_earn_trophies(self):
        state = setup(4, seed=3)
        for player_id in state["order"]:
            fill_canvas(state, player_id)
        for player_id in state["order"]:
            _check_finish(state, player_id)
        self.assertEqual(state["trophies"], state["order"][:3])
        self.assertEqual([state["players"][pid]["trophy"] for pid in state["order"]], [1, 2, 3, None])
        self.assertEqual([score_breakdown(state, pid)["trophy"] for pid in state["order"]], list(TROPHY_POINTS) + [0])

    def test_final_review_needs_every_confirmation(self):
        state = setup(3, seed=3)
        _end_game(state, "no_placement")
        self.assertEqual(state["stage"], "final_review")
        self.assertFalse(state["game_over"])
        self.assertIsNone(Game.active_player(state))
        self.assertEqual(set(state["summary"]), set(state["order"]))
        self.assertTrue(set(state["winners"]) <= set(state["order"]))
        order = list(state["order"])
        for index, player_id in enumerate(order):
            self.assertEqual(Game.get_legal_actions(state, player_id), ["confirm_end"])
            act(state, player_id, "confirm_end")
            self.assertEqual(state["game_over"], index == len(order) - 1)
        self.assertEqual(state["stage"], "game_over")
        self.assertEqual(Game.get_legal_actions(state, order[0]), [])
        reject(state, order[0], {"type": "confirm_end", "step": state["step"]})

    def test_tied_totals_share_the_win(self):
        state = setup(2, seed=3)
        _end_game(state, "no_placement")
        self.assertEqual(sorted(state["winners"]), sorted(state["order"]))
        totals = [row["total"] for row in state["summary"].values()]
        self.assertEqual(totals, [-sum(CONTROL.values())] * 2)

    def test_blocked_player_ends_the_game(self):
        state = setup(2, seed=3)
        blocked = state["order"][1]
        fill_canvas(state, blocked, skip=[(5, 5)])
        set_front(state, ("t1", "red", "I2"), ("t2", "blue", "O4"), ("t3", "green", "I3"))
        self.assertEqual(state["current_index"], 0)
        _advance_turn(state)
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["end_reason"], "no_placement")

    def test_pass_is_only_offered_when_nothing_fits(self):
        state = setup(2, seed=3)
        player_id = Game.active_player(state)
        fill_canvas(state, player_id, skip=[(5, 5)])
        set_front(state, ("t1", "red", "I2"), ("t2", "blue", "O4"), ("t3", "green", "I3"))
        self.assertEqual(Game.get_legal_actions(state, player_id), ["pass"])
        act(state, player_id, "pass")
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["end_reason"], "no_placement")


class CatPaletteBotAndPrivacyTests(unittest.TestCase):
    def test_bots_finish_a_full_game_and_state_is_json_safe(self):
        validator = Draft7Validator(ACTION_SCHEMA)
        for mode in ("basic", "advanced"):
            for count in (2, 4):
                state = Game.init_game({"mode": mode, "seed": 11}, players(count, bots=range(count)))
                rng = random.Random(5)
                steps = 0
                while state["stage"] != "game_over":
                    steps += 1
                    self.assertLess(steps, 600, (mode, count))
                    player_id = Game.active_player(state)
                    if player_id is None:
                        for waiting in state["order"]:
                            if waiting not in state["ready"]:
                                act(state, waiting, "confirm_end")
                        continue
                    action = Game.bot_move(state, player_id)
                    self.assertIsNotNone(action, (mode, count, state["step"]))
                    self.assertTrue(validator.is_valid(action), action)
                    _, error = Game.apply_action(state, player_id, action, rng)
                    self.assertIsNone(error, action)
                self.assertTrue(state["game_over"])
                self.assertTrue(set(state["winners"]) <= set(state["order"]))
                for player_id, row in state["summary"].items():
                    self.assertEqual(row["total"], score_breakdown(state, player_id)["total"])
                self.assertEqual(json.loads(json.dumps(state)), state)

    def test_bot_is_deterministic_and_legal(self):
        state = setup(3, seed=9, mode="advanced", bots=(0, 1, 2))
        player_id = Game.active_player(state)
        first = Game.bot_move(state, player_id)
        snapshot = copy.deepcopy(state)
        self.assertEqual(Game.bot_move(state, player_id), first)
        self.assertEqual(state, snapshot)
        self.assertIn(first["type"], Game.get_legal_actions(state, player_id))
        self.assertIsNone(Game.bot_move(state, "nobody"))

    def test_public_view_hides_opponent_hands(self):
        state = setup(3, seed=3)
        viewer = state["order"][0]
        other = state["order"][1]
        give_card(state, viewer, "refresh", "a1")
        give_card(state, viewer, "brush", "a2")
        give_card(state, other, "jealousy", "b1")
        view = Game.get_public_view(state, viewer)
        rows = {row["player_id"]: row for row in view["players"]}
        self.assertEqual([card["uid"] for card in rows[viewer]["cards"]], ["a1", "a2"])
        self.assertEqual(rows[viewer]["card_count"], 2)
        self.assertNotIn("cards", rows[other])
        self.assertEqual(rows[other]["card_count"], 1)
        self.assertNotIn("card_deck", view)
        self.assertNotIn("deck", view)
        self.assertEqual(view["deck_count"], len(state["deck"]))
        self.assertEqual(view["active_player"], Game.active_player(state))
        self.assertEqual(len(view["front"]), len(state["front"]))
        self.assertIsNone(view["summary"])
        self.assertTrue(rows[viewer]["slot_legal"])
        self.assertNotIn("slot_legal", rows[other])
        self.assertNotIn("photo_cells", rows[other])
        self.assertNotIn("card_options", rows[other])
        self.assertEqual(view, Game.get_public_view(state, viewer))

    def test_serialize_roundtrip(self):
        state = setup(3, seed=3)
        restored = Game.deserialize(Game.serialize(state))
        self.assertEqual(restored, state)
        self.assertIsNot(restored, state)
        player_id = Game.active_player(restored)
        act(restored, player_id, "place", **{
            key: value for key, value in Game.bot_move(state, player_id).items() if key not in ("type", "step")
        })


class CatPaletteRoomTests(unittest.IsolatedAsyncioTestCase):
    def make_room(self, *, bots=False):
        import app

        state = Game.init_game({"mode": "advanced", "seed": 4}, [
            {"player_id": "user0", "name": "Alice", "seat": 0, "is_bot": False},
            {"player_id": "user1", "name": "Bob", "seat": 1, "is_bot": bots},
        ])
        return app.Room(
            room_id="cat-palette-room", game_type=Game.game_id, status="in_game", auto_save=True,
            game_config={"mode": "advanced", "seed": 4}, game_state=state,
            players=[
                app.Player(player_id="user0", name="Alice", seat=0, ready=True,
                           socket_id="cp-socket-0", reconnect_token="cp-token-0"),
                app.Player(player_id="user1", name="Bob", seat=1, ready=True,
                           socket_id="cp-socket-1", reconnect_token="cp-token-1", is_bot=bots),
            ],
        )

    async def test_public_bot_action_hides_card_details(self):
        import app

        action = {"type": "play_card", "step": 3, "card": "jealousy-1", "target": "user0", "arg": "orange"}
        self.assertEqual(app._public_bot_action(Game.game_id, action), {"type": "play_card"})
        self.assertEqual(app._public_bot_action(Game.game_id, {"type": "place", "slot": 1}), {"type": "place"})

    async def test_room_state_hides_the_seed(self):
        import app

        room = self.make_room()
        with patch.object(app.sio, "emit", new_callable=AsyncMock) as emit:
            await app._emit_room_state(room)
        payload = emit.await_args.args[1]
        self.assertNotIn("seed", payload["game_config"])
        self.assertEqual(payload["game_config"]["mode"], "advanced")
        self.assertEqual(room.game_config["seed"], 4)

    async def test_room_finishes_only_after_every_final_confirmation(self):
        import app

        room = self.make_room()
        _end_game(room.game_state, "no_placement")
        sessions = {
            player.socket_id: {"room_id": room.room_id, "player_id": player.player_id}
            for player in room.players
        }
        with patch.dict(app.ROOMS, {room.room_id: room}), patch.dict(app.SESSIONS, sessions), \
                patch.object(app, "_emit_room_state", new_callable=AsyncMock) as emit_room, \
                patch.object(app, "_emit_room_list_update", new_callable=AsyncMock), \
                patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
                patch.object(app, "_save_room_state"), \
                patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            for index, player in enumerate(room.players):
                await app.on_game_action(
                    player.socket_id,
                    {"action": {"type": "confirm_end", "step": room.game_state["step"]}},
                )
                self.assertEqual(room.status, "game_over" if index == 1 else "in_game")
            emit_room.assert_awaited_once_with(room)

    async def test_bot_last_confirmation_notifies_room_status(self):
        import app

        room = self.make_room(bots=True)
        _end_game(room.game_state, "no_placement")
        room.game_state["ready"].append("user0")
        with patch.object(app, "_emit_room_state", new_callable=AsyncMock) as emit_room, \
                patch.object(app, "_emit_room_list_update", new_callable=AsyncMock), \
                patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
                patch.object(app, "_emit_bot_progress", new_callable=AsyncMock), \
                patch.object(app, "_save_room_state"):
            await app._maybe_run_bots(room)
            for _ in range(200):
                if not room.bot_running:
                    break
                await asyncio.sleep(0.01)
            self.assertFalse(room.bot_running)
            self.assertEqual(room.status, "game_over")
            self.assertTrue(room.game_state["game_over"])
            emit_room.assert_awaited_once_with(room)

    async def test_room_start_reopen_guard_and_save_load(self):
        import app

        room_id, socket_id = "cat-palette-room", "cp-socket-0"
        room = app.Room(room_id=room_id, game_type=Game.game_id, status="lobby", players=[
            app.Player(player_id="user0", name="Alice", seat=0, ready=True, socket_id=socket_id),
            app.Player(player_id="user1", name="Bob", seat=1, ready=True, socket_id="cp-socket-1", is_bot=True),
        ])
        with tempfile.TemporaryDirectory() as directory, patch.object(app, "DATA_DIR", directory), \
                patch.dict(app.ROOMS, {room_id: room}), \
                patch.dict(app.SESSIONS, {socket_id: {"room_id": room_id, "player_id": "user0"}}), \
                patch.object(app.sio, "emit", new_callable=AsyncMock), \
                patch.object(app, "_emit_room_state", new_callable=AsyncMock), \
                patch.object(app, "_emit_room_list_update", new_callable=AsyncMock), \
                patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
                patch.object(app, "_maybe_run_bots", new_callable=AsyncMock), \
                patch.object(app, "_send_error", new_callable=AsyncMock) as send_error:
            await app.on_room_start(socket_id, {"config": {"mode": "advanced", "seed": 4}})
            self.assertEqual(room.status, "in_game")
            self.assertEqual(room.game_state["mode"], "advanced")
            self.assertEqual(room.game_state["config"], {"mode": "advanced"})
            before = copy.deepcopy(room.game_state)
            await app.on_room_reopen(socket_id, {})
            send_error.assert_awaited()
            self.assertEqual(room.game_state, before)
            room.auto_save = True
            app._save_room_state(room)
            payload = app._load_latest_save(room_id)
            self.assertEqual(get_game(Game.game_id).deserialize(payload["game_state"]), room.game_state)

    async def test_catalog_metadata_and_bot_marker(self):
        import app

        catalog = await app.api_list_games()
        entry = next(row for row in catalog if row["game_id"] == Game.game_id)
        self.assertEqual(entry["name_zh"], "猫咪调色盘")
        self.assertTrue(entry["has_strategic_ai"])
        self.assertTrue(entry["tags"])


if __name__ == "__main__":
    unittest.main()
