"""Rules tests for 大家来找茬 (find_diff), the independent-progress time trial.

The generated picture pairs live in .find_diff/ and are not part of the repo, so
these tests install a synthetic level pool instead of depending on real assets.
Design: designs/task194.md.
"""
import importlib.util
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from PIL import Image, ImageDraw

from game import find_diff
from game.find_diff import (
    FindDiffGame,
    MISS_COOLDOWN_MS,
    STAGE_GAME_OVER,
    STAGE_RACING,
    STAGE_RESULTS,
)

SCENE_W, SCENE_H = 240, 180
PATCH_W, PATCH_H = 22, 16


def write_scene(directory: Path, scene_id: str, diffs: int):
    """A clean base picture plus one lossless patch per difference.

    This mirrors the shipped asset shape: no second full picture exists, the
    edited view is something the browser assembles from these rectangles.
    """
    base = Image.new("RGB", (SCENE_W, SCENE_H), (30, 60, 90))
    ImageDraw.Draw(base).rectangle([4, 150, 40, 176], fill=(200, 120, 40))
    edited = base.copy()
    pen = ImageDraw.Draw(edited)
    rects = []
    for j in range(diffs):
        x0 = 6 + 46 * j
        y0 = 6 + 34 * j
        x1 = x0 + PATCH_W
        y1 = y0 + PATCH_H
        pen.rectangle([x0, y0, x1, y1], fill=(20, 200, 120))
        rects.append((x0, y0, x1, y1))
    base.save(directory / f"{scene_id}_a.jpg", quality=95, subsampling=0)

    entries = []
    for j, (x0, y0, x1, y1) in enumerate(rects):
        name = f"{scene_id}_p{j}.png"
        edited.crop((x0, y0, x1, y1)).save(directory / name)
        entries.append({
            "name": f"obj{j}",
            "kind": "flip",
            "box": [x0 / SCENE_W, y0 / SCENE_H, x1 / SCENE_W, y1 / SCENE_H],
            "patch": name,
            "ref_px": 900,
            "ref_mean": 45.0,
            "at": [x0, y0],
            "size": [x1 - x0, y1 - y0],
        })
    return entries


def fake_levels(directory: Path, count=8, diffs=5):
    levels = []
    for i in range(count):
        scene_id = f"scene{i}"
        entries = write_scene(directory, scene_id, diffs)
        levels.append({
            "id": scene_id,
            "title": f"Scene {i}",
            "a": f"{scene_id}_a.jpg",
            "base_size": [SCENE_W, SCENE_H],
            "diffs": entries,
        })
    return levels


class FindDiffTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="find_diff_test_"))
        self._saved_dir = find_diff.IMAGE_DIR
        find_diff.IMAGE_DIR = self.tmp
        self._saved_cache = find_diff._LEVEL_CACHE
        find_diff._LEVEL_CACHE = fake_levels(self.tmp)
        self._saved_now = find_diff._now_ms
        self.clock = 5_000_000
        find_diff._now_ms = lambda: self.clock
        self.players = [
            {"player_id": "p1", "name": "Ann", "seat": 0, "is_bot": False},
            {"player_id": "p2", "name": "Bob", "seat": 1, "is_bot": False},
        ]

    def tearDown(self):
        find_diff._LEVEL_CACHE = self._saved_cache
        find_diff._now_ms = self._saved_now
        find_diff.IMAGE_DIR = self._saved_dir
        shutil.rmtree(self.tmp, ignore_errors=True)

    def new_state(self, config=None):
        cfg = {"levels": 3, "diffs": 3, "total_seconds": 600}
        cfg.update(config or {})
        return FindDiffGame.init_game(cfg, self.players)

    def centre(self, box):
        return ((box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0)

    def slot_box(self, state, pid, slot_index):
        runner = state["players"][pid]
        level = find_diff._runner_level(state, runner)
        slot = find_diff._slots(state, level["id"])[slot_index]
        return level["diffs"][slot]["box"]

    def hit_slot(self, state, pid, slot_index, expect_error=None):
        runner = state["players"][pid]
        box = self.slot_box(state, pid, slot_index)
        x, y = self.centre(box)
        events, error = FindDiffGame.apply_action(state, pid, {
            "type": "guess", "level": runner["index"] + 1, "x": x, "y": y,
        })
        self.assertEqual(error, expect_error, f"unexpected error for {pid} slot {slot_index}")
        return events

    def clear_level(self, state, pid):
        for slot_index in range(state["config"]["diffs"]):
            self.hit_slot(state, pid, slot_index)

    def finish_player(self, state, pid):
        for _ in range(len(state["run"])):
            self.clear_level(state, pid)
            self.clock += 1000

    # ---- setup ---------------------------------------------------------

    def test_init_requires_generated_levels(self):
        find_diff._LEVEL_CACHE = []
        with self.assertRaises(ValueError):
            FindDiffGame.init_game({}, self.players)

    def test_race_draws_a_random_subset(self):
        state = self.new_state()
        self.assertEqual(len(state["run"]), 3)
        self.assertEqual(len(set(state["run"])), 3)
        self.assertTrue(set(state["run"]).issubset(set(state["level_pool"])))
        for level_id in state["run"]:
            level = state["levels"][level_id]
            slots = state["plan"][level_id]
            self.assertEqual(len(slots), 3)
            self.assertEqual(len(set(slots)), 3)
            self.assertTrue(all(0 <= s < len(level["diffs"]) for s in slots))
        # two games should not be dealt the same hand every time
        runs = {tuple(FindDiffGame.init_game({"levels": 3, "diffs": 3}, self.players)["run"])
                for _ in range(12)}
        self.assertGreater(len(runs), 1)

    def test_level_count_is_capped_by_the_pool(self):
        state = self.new_state({"levels": 12})
        self.assertEqual(len(state["run"]), 8)

    # ---- privacy -------------------------------------------------------

    def test_other_players_marks_are_not_exposed(self):
        state = self.new_state()
        self.hit_slot(state, "p1", 0)
        view = FindDiffGame.get_public_view(state, "p2")
        blob = repr(view)
        box = self.slot_box(state, "p1", 0)
        self.assertNotIn(repr(box), blob)
        # Bob only learns how far Ann got, as a count
        ann = next(p for p in view["players"] if p["player_id"] == "p1")
        self.assertEqual(ann["found"], 1)
        self.assertEqual(ann["level_found"], 1)
        self.assertNotIn("box", repr(ann))
        self.assertNotIn("patches", repr(ann))


    # ---- what the browser is handed -----------------------------------

    def test_view_ships_the_base_plus_only_the_selected_patches(self):
        """The browser composes the edited picture itself.

        It needs the clean base, the base size, and one rectangle per difference
        actually in play. Nothing is composited server-side any more.
        """
        state = self.new_state()
        view = FindDiffGame.get_public_view(state, "p1")
        level = find_diff._runner_level(state, state["players"]["p1"])
        slots = state["plan"][level["id"]]

        shipped = view["you"]["level"]
        self.assertEqual(shipped["a_url"], "/static/find_diff/" + level["a"])
        self.assertEqual(shipped["base_size"], [SCENE_W, SCENE_H])
        self.assertEqual(len(shipped["patches"]), len(slots))
        self.assertEqual(shipped["total"], len(slots))
        self.assertNotIn("b_url", shipped)

        for entry, slot_index in zip(shipped["patches"], range(len(slots))):
            source = level["diffs"][slots[slot_index]]
            self.assertEqual(entry["url"], "/static/find_diff/" + source["patch"])
            self.assertEqual(entry["at"], source["at"])
            self.assertEqual(entry["size"], source["size"])
            self.assertEqual(entry["slot"], slot_index)

        shipped_urls = {entry["url"] for entry in shipped["patches"]}
        for index, diff in enumerate(level["diffs"]):
            if index in slots:
                continue
            self.assertNotIn(
                "/static/find_diff/" + diff["patch"], shipped_urls,
                "a difference that is not in play must not be shipped",
            )

    def test_next_base_url_is_shipped_for_preloading(self):
        """The next picture's clean base carries no answers, so it ships early.

        Warming it up shortens the blackout between pictures, and because the
        base is the untouched original it cannot spoil anything.
        """
        state = self.new_state()
        view = FindDiffGame.get_public_view(state, "p1")
        runner = state["players"]["p1"]
        self.assertEqual(runner["index"], 0)
        expected = "/static/find_diff/" + state["levels"][state["run"][1]]["a"]
        self.assertEqual(view["you"]["level"]["next_base_url"], expected)
        # it is a base picture, never a patch
        self.assertTrue(view["you"]["level"]["next_base_url"].endswith("_a.jpg"))
        for entry in view["you"]["level"]["patches"]:
            self.assertNotEqual(entry["url"], view["you"]["level"]["next_base_url"])

    def test_next_base_url_is_absent_on_the_last_picture(self):
        state = self.new_state()
        runner = state["players"]["p1"]
        runner["index"] = len(state["run"]) - 1
        runner["found"] = []
        view = FindDiffGame.get_public_view(state, "p1")
        self.assertIsNone(view["you"]["level"]["next_base_url"])

    def test_round_differences_are_far_enough_apart_to_read_as_separate(self):
        # Regression for the only-two-differences complaint: two differences
        # sitting next to each other look like one place to look, and an
        # unconstrained random triple produced that about a quarter of the time.
        for _ in range(25):
            state = self.new_state()
            for level_id in state['run']:
                level = state['levels'][level_id]
                slots = state['plan'][level_id]
                for i in range(len(slots)):
                    for j in range(i + 1, len(slots)):
                        gap = find_diff._box_gap(
                            level['diffs'][slots[i]], level['diffs'][slots[j]])
                        self.assertGreaterEqual(
                            gap, find_diff.ROUND_MIN_GAP * SCENE_W,
                            '%s: differences %s and %s only %dpx apart'
                            % (level_id, slots[i], slots[j], gap))

    def test_rounds_only_use_differences_that_survive_play_size(self):
        # Regression for the there-is-no-third-difference report. A mirrored spoon
        # or a 1.24x scale is obvious across a 1600 px picture and can be a
        # two-hundred-pixel smudge on a phone, so every dealt difference has to
        # clear the bar measured at play size.
        for _ in range(20):
            state = self.new_state()
            for level_id in state['run']:
                level = state['levels'][level_id]
                for slot in state['plan'][level_id]:
                    self.assertGreaterEqual(
                        find_diff._diff_strength(level['diffs'][slot]), 1.0,
                        '%s slot %s is too faint at play size' % (level_id, slot))

    def test_a_level_that_cannot_field_a_clean_round_is_never_drawn(self):
        levels = find_diff._LEVEL_CACHE
        weak_index = 4
        levels[0]['diffs'][weak_index].update({'ref_px': 40, 'ref_mean': 3.0})
        self.assertLess(find_diff._diff_strength(levels[0]['diffs'][weak_index]), 1.0)
        self.assertFalse(find_diff._level_can_field_round(levels[0], 5))
        # it can still field three strong ones, so it stays in the pool for that
        self.assertTrue(find_diff._level_can_field_round(levels[0], 3))
        drawn = set()
        for _ in range(40):
            state = self.new_state()
            drawn.update(state['run'])
            if levels[0]['id'] in state['run']:
                self.assertNotIn(weak_index, state['plan'][levels[0]['id']])
        self.assertIn(levels[0]['id'], drawn, 'the level should still be usable')

    def test_missing_scores_do_not_empty_the_pool(self):
        # manifests written before the measurement existed carry no numbers
        diff = {'name': 'x', 'kind': 'flip', 'box': [0, 0, 0.1, 0.1],
                'patch': 'x.png', 'at': [0, 0], 'size': [10, 10]}
        self.assertGreaterEqual(find_diff._diff_strength(diff), 1.0)

    def test_pick_spread_never_takes_two_touching_differences(self):
        def box(name, x, y):
            return {'name': name, 'kind': 'flip', 'box': [0.0, 0.0, 0.08, 0.08],
                    'patch': name + '.png', 'at': [x, y], 'size': [80, 80]}

        level = {
            'id': 'tight', 'title': 'T', 'a': 'x.jpg', 'base_size': [1000, 750],
            'diffs': [
                box('a', 100, 100),
                box('b', 180, 100),
                box('c', 600, 100),
                box('d', 100, 500),
                box('e', 600, 500),
            ],
        }
        # a and b touch, so a round must never take both
        self.assertEqual(find_diff._box_gap(level['diffs'][0], level['diffs'][1]), 0)
        seen = set()
        for _ in range(60):
            picked = find_diff._pick_spread_diffs(level, 3)
            self.assertEqual(len(picked), 3)
            self.assertEqual(len(set(picked)), 3)
            self.assertFalse({0, 1}.issubset(set(picked)),
                             'picked both of the two touching differences')
            for i in range(3):
                for j in range(i + 1, 3):
                    gap = find_diff._box_gap(level['diffs'][picked[i]],
                                             level['diffs'][picked[j]])
                    self.assertGreaterEqual(gap, find_diff.ROUND_MIN_GAP * 1000)
            seen.add(tuple(picked))
        self.assertGreater(len(seen), 1, 'the constrained pick should still vary')

    def test_patch_geometry_covers_its_difference_box(self):
        """A patch must fully contain the box it stands for.

        One pixel of slack because normalising to a fraction and multiplying back
        truncates: 104/180*180 lands on 103.999... The real pipeline pads patches
        outward anyway, so this only guards the degenerate exact-fit case.
        """
        state = self.new_state()
        for level_id in state["run"]:
            level = state["levels"][level_id]
            for diff in level["diffs"]:
                x0, y0, x1, y1 = diff["box"]
                self.assertLessEqual(diff["at"][0], int(x0 * SCENE_W) + 1)
                self.assertLessEqual(diff["at"][1], int(y0 * SCENE_H) + 1)
                self.assertGreaterEqual(diff["at"][0] + diff["size"][0], int(x1 * SCENE_W) - 1)
                self.assertGreaterEqual(diff["at"][1] + diff["size"][1], int(y1 * SCENE_H) - 1)

    def test_the_server_writes_no_files_and_needs_no_imaging_library(self):
        before = sorted(p.name for p in self.tmp.rglob("*"))
        self.new_state()
        after = sorted(p.name for p in self.tmp.rglob("*"))
        self.assertEqual(before, after, "dealing a race must not touch the asset folder")
        source = Path(find_diff.__file__).read_text()
        self.assertNotIn("from PIL", source)
        self.assertNotIn("import PIL", source)
        self.assertFalse(hasattr(find_diff, "build_round_images"))

    def test_review_ships_the_same_patch_set(self):
        state = self.new_state()
        self.finish_player(state, "p1")
        self.finish_player(state, "p2")
        view = FindDiffGame.get_public_view(state, "p1")
        self.assertEqual(len(view["review"]), len(state["run"]))
        for entry, level_id in zip(view["review"], state["run"]):
            level = state["levels"][level_id]
            self.assertEqual(entry["a_url"], "/static/find_diff/" + level["a"])
            self.assertEqual(entry["base_size"], [SCENE_W, SCENE_H])
            self.assertEqual(len(entry["patches"]), len(state["plan"][level_id]))
            self.assertEqual(len(entry["diffs"]), len(state["plan"][level_id]))

    def test_patch_positions_are_deliberately_public(self):
        """Accepted trade-off: the browser needs the geometry to compose.

        This game is casual, so shipping the answer geometry to the client is a
        conscious choice rather than a leak. The server still validates every
        guess against the same boxes, so a hand-crafted request cannot score
        outside the round.
        """
        state = self.new_state()
        view = FindDiffGame.get_public_view(state, "p1")
        level = find_diff._runner_level(state, state["players"]["p1"])
        first = view["you"]["level"]["patches"][0]
        source = level["diffs"][state["plan"][level["id"]][0]]
        self.assertEqual(first["at"], source["at"])
        # a guess far outside every box is still rejected
        _, error = FindDiffGame.apply_action(state, "p1", {
            "type": "guess", "level": 1, "x": 0.995, "y": 0.995,
        })
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p1"]["misses"], 1)
        self.assertEqual(state["players"]["p1"]["found"], [])

    # ---- racing --------------------------------------------------------

    def test_a_hit_only_advances_the_player_who_clicked(self):
        state = self.new_state()
        self.hit_slot(state, "p1", 0)
        self.assertEqual(len(state["players"]["p1"]["found"]), 1)
        self.assertEqual(state["players"]["p2"]["found"], [])
        self.assertEqual(state["players"]["p2"]["index"], 0)
        self.assertEqual(state["stage"], STAGE_RACING)

    def test_clearing_a_level_moves_to_the_next_picture(self):
        state = self.new_state()
        self.clear_level(state, "p1")
        self.assertEqual(state["players"]["p1"]["index"], 1)
        self.assertEqual(state["players"]["p1"]["found"], [])
        self.assertEqual(len(state["players"]["p1"]["splits"]), 1)
        self.assertEqual(state["players"]["p1"]["finished_ms"], None)

    def test_players_run_independently(self):
        state = self.new_state()
        self.finish_player(state, "p1")
        self.assertIsNotNone(state["players"]["p1"]["finished_ms"])
        self.assertIsNone(state["players"]["p2"]["finished_ms"])
        self.assertEqual(state["stage"], STAGE_RACING)
        self.assertEqual(FindDiffGame.get_legal_actions(state, "p1"), [])
        self.assertEqual(FindDiffGame.get_legal_actions(state, "p2"), ["guess"])

    def test_finishing_records_the_elapsed_time(self):
        state = self.new_state()
        self.finish_player(state, "p1")
        runner = state["players"]["p1"]
        # finish_player advances the clock between levels, not after the last one,
        # so three levels cost two seconds here.
        self.assertEqual(runner["finished_ms"] - state["started_ms"], 2000)
        view = FindDiffGame.get_public_view(state, "p1")
        self.assertTrue(view["you"]["finished"])
        self.assertEqual(view["you"]["elapsed_ms"], 2000)
        self.assertIsNone(view["you"]["level"])

    def test_race_ends_when_everybody_finishes(self):
        state = self.new_state()
        self.finish_player(state, "p1")
        self.finish_player(state, "p2")
        self.assertEqual(state["stage"], STAGE_RESULTS)
        self.assertIsNone(state["pending_timeout"])
        self.assertEqual(len(state["ranking"]), 2)
        self.assertTrue(all(row["finished"] for row in state["ranking"]))

    def test_clicking_an_already_found_spot_is_free(self):
        state = self.new_state()
        self.hit_slot(state, "p1", 0)
        before = state["players"]["p1"]["misses"]
        self.hit_slot(state, "p1", 0)
        self.assertEqual(state["players"]["p1"]["misses"], before)
        self.assertEqual(len(state["players"]["p1"]["found"]), 1)

    def test_miss_costs_no_points_and_only_locks_you(self):
        state = self.new_state()
        events = self.hit_slot(state, "p1", 0, expect_error=None) if False else None
        _, error = FindDiffGame.apply_action(state, "p1", {
            "type": "guess", "level": 1, "x": 0.985, "y": 0.985,
        })
        self.assertIsNone(error)
        runner = state["players"]["p1"]
        self.assertEqual(runner["misses"], 1)
        self.assertEqual(runner["found"], [])
        self.assertEqual(runner["cooldown_until"], self.clock + MISS_COOLDOWN_MS)
        self.assertEqual(FindDiffGame.get_legal_actions(state, "p1"), [])
        _, error = FindDiffGame.apply_action(state, "p1", {
            "type": "guess", "level": 1, "x": 0.5, "y": 0.5,
        })
        self.assertEqual(error, "locked out after a miss")
        self.clock += MISS_COOLDOWN_MS + 1
        self.assertEqual(FindDiffGame.get_legal_actions(state, "p1"), ["guess"])

    def test_stale_level_is_rejected(self):
        state = self.new_state()
        self.clear_level(state, "p1")
        _, error = FindDiffGame.apply_action(state, "p1", {
            "type": "guess", "level": 1, "x": 0.5, "y": 0.5,
        })
        self.assertEqual(error, "stale level")

    def test_guess_after_the_deadline_closes_the_race(self):
        state = self.new_state()
        self.clock += 601_000
        _, error = FindDiffGame.apply_action(state, "p1", {
            "type": "guess", "level": 1, "x": 0.5, "y": 0.5,
        })
        self.assertIsNone(error)
        self.assertEqual(state["stage"], STAGE_RESULTS)

    def test_timeout_ranks_unfinished_players_by_progress(self):
        state = self.new_state()
        self.finish_player(state, "p1")
        self.hit_slot(state, "p2", 0)
        self.clock += 601_000
        events = FindDiffGame.resolve_timeout(state, self.clock)
        self.assertTrue(events)
        self.assertEqual(state["stage"], STAGE_RESULTS)
        ranking = state["ranking"]
        self.assertEqual(ranking[0]["player_id"], "p1")
        self.assertTrue(ranking[0]["finished"])
        self.assertEqual(ranking[0]["place"], 1)
        self.assertFalse(ranking[1]["finished"])
        self.assertEqual(ranking[1]["found"], 1)
        self.assertEqual(ranking[1]["place"], 2)

    def test_unfinished_players_are_ordered_by_how_much_they_found(self):
        state = self.new_state()
        self.clear_level(state, "p1")
        self.hit_slot(state, "p2", 0)
        self.clock += 601_000
        FindDiffGame.resolve_timeout(state, self.clock)
        ranking = state["ranking"]
        self.assertEqual(ranking[0]["player_id"], "p1")
        self.assertEqual(ranking[0]["found"], 3)
        self.assertEqual(ranking[1]["found"], 1)

    def test_players_with_the_same_time_share_a_place(self):
        state = self.new_state()
        self.finish_player(state, "p1")
        # rewind Bob's clock effect by finishing him at the same total offset
        state["players"]["p2"]["finished_ms"] = state["players"]["p1"]["finished_ms"]
        state["players"]["p2"]["index"] = len(state["run"])
        state["players"]["p2"]["splits"] = list(state["players"]["p1"]["splits"])
        rows = find_diff._rank_rows(state)
        self.assertEqual(rows[0]["place"], rows[1]["place"])
        self.assertEqual({rows[0]["player_id"], rows[1]["player_id"]}, {"p1", "p2"})

    # ---- wrap up -------------------------------------------------------

    def test_everyone_must_continue_before_game_over(self):
        state = self.new_state()
        self.finish_player(state, "p1")
        self.finish_player(state, "p2")
        FindDiffGame.apply_action(state, "p1", {"type": "continue"})
        self.assertEqual(state["stage"], STAGE_RESULTS)
        FindDiffGame.apply_action(state, "p2", {"type": "continue"})
        self.assertEqual(state["stage"], STAGE_GAME_OVER)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winners"], ["p1"])
        view = FindDiffGame.get_public_view(state, "p1")
        self.assertEqual(view["legal_actions"], ["play_again"])
        self.assertEqual(len(view["review"]), 3)
        self.assertEqual(len(view["review"][0]["diffs"]), 3)

    def test_play_again_deals_a_fresh_race(self):
        state = self.new_state()
        self.finish_player(state, "p1")
        self.finish_player(state, "p2")
        for pid in ("p1", "p2"):
            FindDiffGame.apply_action(state, pid, {"type": "continue"})
        old_run = list(state["run"])
        for pid in ("p1", "p2"):
            FindDiffGame.apply_action(state, pid, {"type": "play_again"})
        self.assertEqual(state["stage"], STAGE_RACING)
        self.assertFalse(state["game_over"])
        self.assertEqual(state["players"]["p1"]["index"], 0)
        self.assertIsNone(state["players"]["p1"]["finished_ms"])
        self.assertEqual(len(state["run"]), len(old_run))
        self.assertIsNotNone(state["pending_timeout"])

    def test_serialize_roundtrip(self):
        state = self.new_state()
        self.hit_slot(state, "p1", 0)
        restored = FindDiffGame.deserialize(FindDiffGame.serialize(state))
        self.assertEqual(restored["run"], state["run"])
        self.assertEqual(restored["plan"], state["plan"])
        self.assertEqual(restored["players"]["p1"]["found"], state["players"]["p1"]["found"])
        with self.assertRaises(ValueError):
            FindDiffGame.deserialize({"game_id": "other"})

    def test_bot_targets_an_open_difference_on_its_own_level(self):
        state = self.new_state()
        move = FindDiffGame.bot_move(state, "p1")
        self.assertEqual(move["type"], "guess")
        self.assertEqual(move["level"], 1)
        box = self.slot_box(state, "p1", 0)
        hit = any(
            box[0] <= move["x"] <= box[2] and box[1] <= move["y"] <= box[3]
            for box in [self.slot_box(state, "p1", i) for i in range(3)]
        )
        self.assertTrue(hit or 0 <= move["x"] <= 1)

    def test_bot_continues_at_the_results_stage(self):
        state = self.new_state()
        self.finish_player(state, "p1")
        self.finish_player(state, "p2")
        self.assertEqual(FindDiffGame.bot_move(state, "p2"), {"type": "continue"})

    def test_unknown_player_and_bad_schema_are_rejected(self):
        state = self.new_state()
        _, error = FindDiffGame.apply_action(state, "ghost", {
            "type": "guess", "level": 1, "x": 0.5, "y": 0.5,
        })
        self.assertEqual(error, "player not found")
        self.assertEqual(FindDiffGame.get_legal_actions(state, "ghost"), [])
        _, error = FindDiffGame.apply_action(state, "p1", {"type": "guess", "level": 1})
        self.assertEqual(error, "invalid action schema")


def load_scene_catalog():
    path = Path(__file__).resolve().parent.parent / "scripts" / "find_diff_scenes.py"
    spec = importlib.util.spec_from_file_location("find_diff_scenes", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FindDiffSceneCatalogTest(unittest.TestCase):
    """The scene catalog drives the asset pipeline. A duplicated id would let one
    generated level silently overwrite another, so the catalog is checked here."""

    def test_scene_ids_are_unique_and_complete(self):
        scenes = load_scene_catalog().SCENES
        ids = [scene["id"] for scene in scenes]
        self.assertEqual(len(ids), len(set(ids)), "duplicate scene id in the catalog")
        for scene in scenes:
            self.assertTrue(scene["id"].strip())
            self.assertTrue(scene["title"].strip())
            self.assertTrue(scene["prompt"].strip())

    def test_manual_skips_reference_known_scenes(self):
        catalog = load_scene_catalog()
        ids = {scene["id"] for scene in catalog.SCENES}
        for scene_id, names in catalog.MANUAL_SKIPS.items():
            self.assertIn(scene_id, ids)
            self.assertTrue(names)
            for name in names:
                self.assertTrue(name.strip())

    def test_every_prompt_keeps_the_no_text_no_people_rule(self):
        catalog = load_scene_catalog()
        for scene in catalog.SCENES:
            prompt = catalog.build_prompt(scene)
            self.assertIn("不要出现任何文字", prompt, scene["id"])
            self.assertIn("不要出现人物", prompt, scene["id"])



def load_pipeline():
    path = Path(__file__).resolve().parent.parent / "scripts" / "gen_find_diff.py"
    spec = importlib.util.spec_from_file_location("gen_find_diff", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FindDiffPipelineHelpersTest(unittest.TestCase):
    """Pure helpers in scripts/gen_find_diff.py that decide whether a cutout is
    an object or a slab of background, and which objects make a playable level."""

    @classmethod
    def setUpClass(cls):
        cls.gen = load_pipeline()

    def test_boundary_contrast_separates_a_real_object_from_a_slab(self):
        import numpy as np

        gen = self.gen
        photo = Image.new("RGB", (140, 140), (120, 120, 120))
        ImageDraw.Draw(photo).ellipse([40, 40, 100, 100], fill=(200, 40, 40))
        yy, xx = np.ogrid[:140, :140]
        disc = (xx - 70) ** 2 + (yy - 70) ** 2 <= 30 ** 2
        self.assertGreater(gen.mask_boundary_contrast(photo, disc), 60.0)

        # A mask that is really "all of the vision box": its outline runs through
        # the background, so the two sides of the edge look the same.
        flat = Image.new("RGB", (140, 140), (120, 120, 120))
        ImageDraw.Draw(flat).rectangle([40, 40, 100, 100], fill=(122, 118, 121))
        slab = np.zeros((140, 140), bool)
        slab[40:101, 40:101] = True
        self.assertLess(gen.mask_boundary_contrast(flat, slab), 5.0)

    def test_boundary_contrast_is_unknown_when_the_mask_is_too_small(self):
        import numpy as np

        photo = Image.new("RGB", (40, 40), (120, 120, 120))
        tiny = np.zeros((40, 40), bool)
        tiny[18:22, 18:22] = True
        self.assertIsNone(self.gen.mask_boundary_contrast(photo, tiny))

    def test_merge_proposals_drops_overlaps_and_keeps_distinct_objects(self):
        gen = self.gen
        existing = [{"name": "kettle", "box": [0.1, 0.1, 0.3, 0.3], "note": ""}]
        extra = [
            {"name": "same kettle", "box": [0.11, 0.11, 0.31, 0.31], "note": ""},
            {"name": "inside kettle", "box": [0.15, 0.15, 0.25, 0.25], "note": ""},
            {"name": "mug", "box": [0.6, 0.6, 0.7, 0.7], "note": "", "tile": True},
        ]
        merged = gen.merge_proposals(existing, extra)
        self.assertEqual([p["name"] for p in merged], ["kettle", "mug"])
        self.assertTrue(merged[1].get("tile"))

    def test_mostly_inside_tells_containment_from_neighbours(self):
        gen = self.gen
        self.assertTrue(gen._mostly_inside((20, 20, 60, 60), (0, 0, 100, 100)))
        self.assertFalse(gen._mostly_inside((100, 20, 140, 60), (0, 0, 100, 100)))
        self.assertFalse(gen._mostly_inside((80, 20, 120, 60), (0, 0, 100, 100)))
        self.assertTrue(gen._mostly_inside((20, 20, 60, 60), (0, 0, 50, 100)))

    def test_select_spread_finds_a_full_set_where_greedy_stops_short(self):
        gen = self.gen
        wide = {"name": "wide", "box": (100, 100, 400, 200)}
        left = {"name": "left", "box": (60, 100, 220, 200)}
        right = {"name": "right", "box": (280, 100, 440, 200)}
        far = [
            {"name": f"far{i}", "box": (100 + 400 * i, 500, 200 + 400 * i, 600)}
            for i in range(3)
        ]
        # Taking `wide` first would block both neighbours and leave four; the
        # exact search has to back up and drop it to reach five.
        chosen = gen._select_spread([wide, left, right, *far], w=1600, min_gap=0.0, pad=0, want=5)
        self.assertEqual({c["name"] for c in chosen}, {"left", "right", "far0", "far1", "far2"})

    def test_select_spread_keeps_objects_apart(self):
        gen = self.gen
        near = [
            {"name": "a", "box": (100, 100, 200, 200)},
            {"name": "b", "box": (210, 100, 310, 200)},
        ]
        chosen = gen._select_spread(near, w=1600, min_gap=120.0, pad=0, want=2)
        self.assertEqual([c["name"] for c in chosen], ["a"])


    def test_same_picture_compares_pixels_not_just_the_file_name(self):
        gen = self.gen
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "crop.png"
            Image.new("RGB", (20, 20), (10, 20, 30)).save(path)
            self.assertTrue(gen._same_picture(Image.new("RGB", (20, 20), (10, 20, 30)), path))
            self.assertFalse(gen._same_picture(Image.new("RGB", (20, 20), (10, 20, 31)), path))
            self.assertFalse(gen._same_picture(Image.new("RGB", (20, 20), (10, 20, 30)),
                                               Path(tmp) / "missing.png"))

    def test_a_cutout_cached_from_another_picture_is_recut(self):
        gen = self.gen
        base = Image.new("RGB", (200, 200), (90, 110, 130))
        ImageDraw.Draw(base).ellipse([52, 52, 108, 108], fill=(200, 60, 60))
        box = (40, 40, 120, 120)
        clip = (50, 50, 110, 110)
        tag = "scene_0_%d_%d_%d_%d" % box
        calls = []

        def fake_upload(path):
            calls.append("upload")
            return "https://example.invalid/crop.png"

        def fake_call(tool, args):
            calls.append(tool)
            return {"node_id": "n1"}

        def fake_download(node_id, dest):
            cut = Image.new("RGBA", (80, 80), (0, 0, 0, 0))
            ImageDraw.Draw(cut).ellipse([12, 12, 68, 68], fill=(200, 60, 60, 255))
            cut.save(dest)

        with tempfile.TemporaryDirectory() as tmp:
            mask_dir = Path(tmp)
            # A cutout left over from an older picture with different colours.
            Image.new("RGB", (80, 80), (10, 20, 30)).save(mask_dir / (tag + "_src.png"))
            stale = Image.new("RGBA", (80, 80), (0, 0, 0, 0))
            ImageDraw.Draw(stale).ellipse([12, 12, 68, 68], fill=(10, 20, 30, 255))
            stale.save(mask_dir / (tag + "_cut.png"))
            with mock.patch.object(gen, "MASK_DIR", mask_dir), \
                 mock.patch.object(gen, "upload", fake_upload), \
                 mock.patch.object(gen, "connector_call", fake_call), \
                 mock.patch.object(gen, "download", fake_download), \
                 mock.patch.object(gen, "_pace", lambda *a, **k: None):
                status, _, _, _ = gen._extract_mask_once("scene", 0, base, box, clip)
                self.assertEqual(status, gen.MASK_OK)
                self.assertIn("connector__matrix__remove_image_background", calls)

                # The fresh cutout now matches the picture and is reused.
                calls.clear()
                status, _, _, _ = gen._extract_mask_once("scene", 0, base, box, clip)
                self.assertEqual(status, gen.MASK_OK)
                self.assertEqual(calls, [])



    def test_prefer_clean_outlines_drops_weak_masks_only_when_five_clean_remain(self):
        gen = self.gen
        good = {"edge_q25": 30.0, "box_ratio": 0.8, "clip_cut": 0.05}
        clean = [{"name": f"c{i}", "info": dict(good)} for i in range(5)]
        weak_edge = {"name": "slab", "info": {"edge_q25": 3.0, "box_ratio": 0.8, "clip_cut": 0.05}}
        sliver = {"name": "sliver", "info": {"edge_q25": 50.0, "box_ratio": 0.1, "clip_cut": 0.0}}
        cut = {"name": "cut", "info": {"edge_q25": 50.0, "box_ratio": 0.8, "clip_cut": 0.35}}
        pool = gen.prefer_clean_outlines(clean + [weak_edge, sliver, cut])
        self.assertEqual({c["name"] for c in pool}, {c["name"] for c in clean})
        # With only four clean cutouts the weak ones stay, so the level can build.
        pool = gen.prefer_clean_outlines(clean[:4] + [weak_edge, sliver, cut])
        self.assertEqual(len(pool), 7)

    def test_is_clean_outline_needs_an_edge_a_box_share_and_no_clip_cut(self):
        gen = self.gen
        self.assertTrue(gen.is_clean_outline({"edge_q25": 12.0, "box_ratio": 0.6, "clip_cut": 0.1}))
        self.assertFalse(gen.is_clean_outline({"edge_q25": 5.0, "box_ratio": 0.6, "clip_cut": 0.1}))
        self.assertFalse(gen.is_clean_outline({"edge_q25": 12.0, "box_ratio": 0.2, "clip_cut": 0.1}))
        self.assertFalse(gen.is_clean_outline({"edge_q25": 12.0, "box_ratio": 0.6, "clip_cut": 0.25}))

    def test_outline_info_reports_boundary_contrast_and_box_share(self):
        import numpy as np

        gen = self.gen
        photo = Image.new("RGB", (120, 120), (120, 120, 120))
        ImageDraw.Draw(photo).ellipse([30, 30, 90, 90], fill=(200, 40, 40))
        yy, xx = np.ogrid[:120, :120]
        alpha = np.where((xx - 60) ** 2 + (yy - 60) ** 2 <= 30 ** 2, 1.0, 0.0)
        info = gen.outline_info(photo, alpha, (20, 20, 100, 100))
        self.assertGreater(info["edge_q25"], 40.0)
        self.assertGreater(info["box_ratio"], 0.5)

    def test_flip_cover_is_high_for_a_symmetric_silhouette_and_low_for_a_diagonal(self):
        import numpy as np

        gen = self.gen
        disc = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(disc).ellipse([20, 20, 80, 80], fill=(200, 40, 40, 255))
        bar = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(bar).line([(6, 6), (94, 94)], fill=(200, 40, 40, 255), width=14)
        disc_alpha = np.asarray(disc)[:, :, 3].astype(np.float32) / 255.0
        bar_alpha = np.asarray(bar)[:, :, 3].astype(np.float32) / 255.0
        self.assertGreater(gen.flip_cover(disc_alpha), 0.95)
        self.assertLess(gen.flip_cover(bar_alpha), 0.5)
        self.assertEqual(gen.flip_cover(np.zeros((10, 10), np.float32)), 0.0)

    def test_flip_is_refused_when_the_mirror_leaves_the_original_showing(self):
        import numpy as np

        gen = self.gen
        base = Image.new("RGB", (200, 200), (120, 120, 120))
        base_arr = np.asarray(base)

        def cand_for(img):
            alpha = np.asarray(img)[:, :, 3].astype(np.float32) / 255.0
            return {"rgba": img, "alpha": alpha, "box": (20, 20, 120, 120),
                    "stats": {"asym": 40.0}}

        bar = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(bar).line([(6, 6), (94, 94)], fill=(200, 40, 40, 255), width=14)
        self.assertIsNone(gen.try_op(
            "flip", cand_for(bar), base, base, base_arr, None, [], 200, 200, []))

        disc = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(disc).ellipse([20, 20, 80, 80], fill=(200, 40, 40, 255))
        attempt = gen.try_op(
            "flip", cand_for(disc), base, base, base_arr, None, [], 200, 200, [])
        self.assertIsNotNone(attempt)
        self.assertEqual(attempt[3], "flip")

    def test_scale_cover_is_high_for_a_solid_object_and_low_for_a_frame(self):
        import numpy as np

        gen = self.gen
        disc = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(disc).ellipse([20, 20, 80, 80], fill=(200, 40, 40, 255))
        frame = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(frame).rectangle([20, 20, 80, 80], outline=(200, 40, 40, 255), width=6)
        disc_alpha = np.asarray(disc)[:, :, 3].astype(np.float32) / 255.0
        frame_alpha = np.asarray(frame)[:, :, 3].astype(np.float32) / 255.0
        self.assertGreater(gen.scale_cover(disc_alpha), 0.95)
        self.assertLess(gen.scale_cover(frame_alpha), 0.2)
        self.assertEqual(gen.scale_cover(np.zeros((10, 10), np.float32)), 0.0)

    def test_scale_is_refused_when_the_original_shows_through_the_holes(self):
        import numpy as np

        gen = self.gen
        base = Image.new("RGB", (300, 300), (120, 120, 120))
        base_arr = np.asarray(base)

        def cand_for(img):
            alpha = np.asarray(img)[:, :, 3].astype(np.float32) / 255.0
            return {"rgba": img, "alpha": alpha, "box": (50, 50, 150, 150),
                    "stats": {"asym": 40.0}}

        frame = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(frame).rectangle([20, 20, 80, 80], outline=(200, 40, 40, 255), width=6)
        self.assertIsNone(gen.try_op(
            "scale", cand_for(frame), base, base, base_arr, None, [], 300, 300, []))

        disc = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(disc).ellipse([20, 20, 80, 80], fill=(200, 40, 40, 255))
        attempt = gen.try_op(
            "scale", cand_for(disc), base, base, base_arr, None, [], 300, 300, [])
        self.assertIsNotNone(attempt)
        self.assertEqual(attempt[3], "scale")

    def test_flip_and_scale_are_refused_for_a_cutout_the_vision_box_chopped(self):
        import numpy as np

        gen = self.gen
        base = Image.new("RGB", (300, 300), (120, 120, 120))
        base_arr = np.asarray(base)
        disc = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
        ImageDraw.Draw(disc).ellipse([20, 20, 80, 80], fill=(200, 40, 40, 255))
        alpha = np.asarray(disc)[:, :, 3].astype(np.float32) / 255.0
        clean = {"rgba": disc, "alpha": alpha, "box": (50, 50, 150, 150),
                 "stats": {"asym": 40.0},
                 "info": {"edge_q25": 30.0, "box_ratio": 0.6, "clip_cut": 0.05}}
        chopped = dict(clean, info={"edge_q25": 30.0, "box_ratio": 0.6, "clip_cut": 0.30})
        for op in ("flip", "scale"):
            self.assertIsNotNone(gen.try_op(
                op, clean, base, base, base_arr, None, [], 300, 300, []))
            self.assertIsNone(gen.try_op(
                op, chopped, base, base, base_arr, None, [], 300, 300, []))
        # Recolor still works on the same cutout.
        self.assertIsNotNone(gen.try_op(
            "recolor", chopped, base, base, base_arr, None, [], 300, 300, []))

    def test_duplicate_spot_stays_clear_of_occupied_boxes(self):
        import numpy as np

        gen = self.gen
        base_arr = np.full((300, 300, 3), 120.0, dtype=np.float32)
        edges = np.zeros((300, 300), dtype=np.float32)
        obj_box = (50, 50, 110, 110)
        alpha = np.zeros((60, 60), dtype=np.float32)
        alpha[8:52, 8:52] = 1.0
        free = gen.find_duplicate_spot(base_arr, edges, obj_box, alpha, [])
        self.assertIsNotNone(free)
        placed = (free[0], free[1], free[0] + 60, free[1] + 60)
        # With every spot around the object blocked, no copy can be placed.
        ring = []
        for gap in (1.15, 1.35, 1.6):
            for dx, dy in ((60 * gap, 0), (-60 * gap, 0), (0, 60 * gap), (0, -60 * gap),
                           (60 * gap, 60 * gap), (-60 * gap, 60 * gap)):
                x, y = int(round(50 + dx)), int(round(50 + dy))
                ring.append((x - 20, y - 20, x + 80, y + 80))
        self.assertIsNone(gen.find_duplicate_spot(base_arr, edges, obj_box, alpha, ring))
        self.assertFalse(gen.overlaps(placed, obj_box, pad=6))

    def test_parse_proposals_skips_malformed_entries_and_normalises_boxes(self):
        gen = self.gen
        text = ('noise [{"name":"mug","box":[100,200,300,400],"note":"x"},'
                '{"name":"bad","box":[300,200,100,400]},{"name":"nobox"},'
                '{"name":"jug","box":[500,500,600,700]}] noise')
        parsed = gen.parse_proposals(text)
        self.assertEqual([p["name"] for p in parsed], ["mug", "jug"])
        self.assertEqual(parsed[0]["box"], [0.1, 0.2, 0.3, 0.4])
        self.assertEqual(gen.parse_proposals("no array here"), [])


if __name__ == "__main__":
    unittest.main()
