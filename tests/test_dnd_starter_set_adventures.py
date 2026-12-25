"""Adventure selection and the second module, Lost Mine of Phandelver."""

import copy
import unittest
from collections import deque
from pathlib import Path

from game import dnd_starter_set as dnd
from game.dnd_starter_set import DndStarterSetGame as Game, _map
from game.dnd_starter_set_data import ADVENTURES, DEFAULT_ADVENTURE, MONSTERS
from tests.test_dnd_starter_set import act, action


def make_state(adventure=None, mode="human", start=True, classes=("fighter", "cleric")):
    players = [{"player_id": "dm", "name": "地下城主", "seat": 0}]
    players += [{"player_id": f"p{i}", "name": f"冒险者 {i}", "seat": i + 1} for i in range(len(classes))]
    config = {"seed": 157}
    if adventure is not None:
        config["adventure"] = adventure
    if mode == "agent":
        config["dm_mode"] = "agent"
        players = players[1:]
    state = Game.init_game(config, players)
    if start:
        for i, cls in enumerate(classes):
            act(state, f"p{i}", "choose", class_id=cls, species="human", background="sage")
            act(state, f"p{i}", "ready")
        if mode != "agent":
            act(state, "dm", "ready")
    return state


def route_to(scenes, target, start="ambush"):
    prev, queue, seen = {}, deque([start]), {start}
    while queue:
        current = queue.popleft()
        for nxt in scenes[current]["exits"]:
            if nxt not in seen:
                seen.add(nxt)
                prev[nxt] = current
                queue.append(nxt)
    hops, current = [], target
    while current != start:
        hops.append(current)
        current = prev[current]
    return list(reversed(hops))


def reachable(scenes, start, blocked=()):
    seen, queue = {start}, [start]
    while queue:
        current = queue.pop()
        for nxt in scenes[current]["exits"]:
            if nxt not in seen and nxt not in blocked:
                seen.add(nxt)
                queue.append(nxt)
    return seen


class AdventureDataTests(unittest.TestCase):
    def test_every_adventure_is_closed_connected_and_playable(self):
        for adv_id, adv in ADVENTURES.items():
            with self.subTest(adventure=adv_id):
                scenes, regions = adv["scenes"], adv["regions"]
                for sid, scene in scenes.items():
                    self.assertIn(scene["region"], regions)
                    self.assertTrue(set(scene["exits"]) <= set(scenes), f"{sid} links outside the adventure")
                    self.assertTrue(set(scene["enemies"]) <= set(MONSTERS), f"{sid} uses an unknown monster")
                for key in ("start", "shop", "haven"):
                    self.assertIn(adv[key], scenes)
                self.assertTrue(scenes[adv["shop"]]["safe"])
                self.assertTrue(scenes[adv["haven"]]["safe"])
                self.assertEqual(reachable(scenes, adv["start"]), set(scenes))
                self.assertTrue(adv["name"] and adv["emoji"] and adv["en"] and adv["goal"] and adv["brief"] and adv["opening"])

    def test_phandelver_keeps_the_four_part_spine(self):
        adv = ADVENTURES["phandelver"]
        self.assertEqual(len(adv["scenes"]), 17)
        self.assertEqual(adv["start"], "ambush")
        self.assertEqual(adv["haven"], "phandalin")
        self.assertEqual(adv["shop"], "market")
        self.assertIn("forge", adv["scenes"])
        self.assertIn("nezznar", adv["scenes"]["forge"]["enemies"])

    def test_wave_echo_cave_is_entered_only_through_cragmaw_castle(self):
        scenes = ADVENTURES["phandelver"]["scenes"]
        surface = [sid for sid, scene in scenes.items() if scene["region"] != "mine"]
        mine = {sid for sid, scene in scenes.items() if scene["region"] == "mine"}
        links_into_mine = {sid for sid in surface if mine & set(scenes[sid]["exits"])}
        self.assertEqual(links_into_mine, {"cragmaw_castle"})
        without_castle = reachable(scenes, "ambush", blocked=("cragmaw_castle",))
        for mine_scene in ("cave_entrance", "fungal_cavern", "smelter", "temple", "forge"):
            self.assertNotIn(mine_scene, without_castle)
        self.assertIn("cragmaw_castle", reachable(scenes, "ambush"))

    def test_spawn_cells_are_inside_the_map_and_free_of_walls(self):
        for adv_id, adv in ADVENTURES.items():
            for sid, scene in adv["scenes"].items():
                with self.subTest(adventure=adv_id, scene=sid):
                    grid = _map(adv_id, sid)
                    walls = {tuple(cell) for cell in grid["walls"]}
                    self.assertLessEqual(len(scene["enemies"]), 6)
                    if grid["planned"]:
                        self.assertGreaterEqual(len(grid["hero_spawns"]), 4)
                        self.assertGreaterEqual(len(grid["monster_spawns"]), len(scene["enemies"]))
                        for cell in grid["hero_spawns"] + grid["monster_spawns"]:
                            self.assertNotIn(tuple(cell), walls | {tuple(b) for b in grid["blocks"]})
                        continue
                    for i in range(max(len(scene["enemies"]), 4)):
                        self.assertNotIn((7, i + 2), walls)
                        self.assertNotIn((1, i + 2), walls)


class AdventureSelectionTests(unittest.TestCase):
    def reject(self, state, pid, action_type, **fields):
        before = copy.deepcopy(state)
        events, error = Game.apply_action(state, pid, action(state, action_type, **fields))
        self.assertTrue(error)
        self.assertEqual(events, [])
        self.assertEqual(state, before)

    def test_default_adventure_is_borderlands_and_unchanged(self):
        state = make_state()
        self.assertEqual(DEFAULT_ADVENTURE, "borderlands")
        self.assertEqual(state["adventure"], "borderlands")
        self.assertEqual(state["scene"], "keep")
        self.assertEqual(state["visited"], ["keep"])
        self.assertEqual(state["history"][-1]["text"], ADVENTURES["borderlands"]["opening"])

    def test_phandelver_starts_on_the_trail_with_its_own_map_and_view(self):
        state = make_state("phandelver")
        adv = ADVENTURES["phandelver"]
        self.assertEqual(state["adventure"], "phandelver")
        self.assertEqual(state["scene"], "ambush")
        self.assertEqual(state["visited"], ["ambush"])
        self.assertEqual(state["map"], _map("phandelver", "ambush"))
        self.assertEqual(state["history"][-1]["text"], adv["opening"])
        view = Game.get_public_view(state, "p0")
        self.assertEqual(view["adventure"], "phandelver")
        self.assertEqual(view["adventure_name"], "范戴尔的失落矿坑")
        self.assertEqual(view["adventure_en"], "Lost Mine of Phandelver")
        self.assertEqual(view["adventure_emoji"], adv["emoji"])
        self.assertEqual(view["adventure_goal"], adv["goal"])
        self.assertEqual((view["shop"], view["haven"]), ("market", "phandalin"))
        self.assertEqual(set(view["regions"]), set(adv["regions"]))
        self.assertEqual([row["id"] for row in view["routes"]], ["hideout", "phandalin"])
        self.assertEqual({row["id"] for row in view["adventures"]}, set(ADVENTURES))
        self.assertNotIn("dm_scene", view)

    def test_unknown_adventure_is_rejected(self):
        with self.assertRaises(ValueError):
            Game.init_game({"adventure": "underdark"}, [
                {"player_id": "dm", "seat": 0}, {"player_id": "p0", "seat": 1}, {"player_id": "p1", "seat": 2}])

    def test_travel_uses_the_adventure_graph(self):
        state = make_state("phandelver")
        self.reject(state, "dm", "travel", scene="forge")
        self.reject(state, "dm", "travel", scene="keep")
        act(state, "dm", "travel", scene="hideout")
        self.assertEqual(state["scene"], "hideout")
        self.assertEqual(state["map"], _map("phandelver", "hideout"))
        self.assertIn("hideout", state["visited"])
        act(state, "dm", "travel", scene="phandalin")
        act(state, "dm", "travel", scene="cragmaw_castle")
        act(state, "dm", "travel", scene="cave_entrance")
        self.assertEqual(state["scene"], "cave_entrance")

    def test_retreat_is_not_a_legal_ruling(self):
        state = make_state("phandelver")
        act(state, "dm", "encounter")
        self.assertEqual(state["phase"], "combat")
        self.assertEqual(dnd._ACTION_FIELDS["resolve"]["outcome"]["enum"], ["peace", "victory"])
        self.reject(state, "dm", "resolve", outcome="retreat", reason="队伍吹哨撤退。")
        self.assertEqual(state["phase"], "combat")
        self.assertEqual(state["scene"], "ambush")

    def test_finish_needs_a_resolved_quest_and_the_haven(self):
        state = make_state("phandelver")
        act(state, "dm", "resolve", outcome="peace", reason="地精收下货物后离开。")
        for pid in state["players"]:
            act(state, pid, "next_round")
        self.assertIn("ambush", state["completed"])
        self.reject(state, "dm", "finish", reason="还不能结算。")
        act(state, "dm", "travel", scene="phandalin")
        act(state, "dm", "finish", reason="补给送到了范达林镇。")
        self.assertEqual(state["phase"], "final_review")

    def test_buy_potion_uses_the_adventure_shop(self):
        state = make_state("phandelver")
        act(state, "dm", "travel", scene="phandalin")
        self.reject(state, "p0", "buy_potion")
        act(state, "dm", "travel", scene="market")
        potions = state["heroes"]["p0"]["potions"]
        act(state, "p0", "buy_potion")
        self.assertEqual(state["heroes"]["p0"]["potions"], potions + 1)
        self.assertEqual(state["gold"], 0)


class AdventureSaveTests(unittest.TestCase):
    def test_phandelver_save_round_trips(self):
        state = make_state("phandelver")
        act(state, "dm", "travel", scene="hideout")
        loaded = Game.deserialize(Game.serialize(state))
        self.assertEqual(loaded, state)

    def test_legacy_save_without_adventure_loads_as_borderlands(self):
        state = make_state()
        del state["adventure"]
        loaded = Game.deserialize(state)
        self.assertEqual(loaded["adventure"], "borderlands")
        self.assertEqual(loaded["scene"], "keep")

    def test_tampered_adventure_or_scene_is_rejected(self):
        state = make_state("phandelver")
        wrong_scene = copy.deepcopy(state)
        wrong_scene["scene"] = "keep"
        with self.assertRaises(ValueError):
            Game.deserialize(wrong_scene)
        wrong_adventure = copy.deepcopy(state)
        wrong_adventure["adventure"] = "underdark"
        with self.assertRaises(ValueError):
            Game.deserialize(wrong_adventure)
        wrong_map = copy.deepcopy(state)
        wrong_map["map"] = _map("borderlands", "market")
        with self.assertRaises(ValueError):
            Game.deserialize(wrong_map)


class AdventureAgentTests(unittest.TestCase):
    def test_agent_context_and_request_carry_the_adventure(self):
        state = make_state("phandelver", mode="agent")
        act(state, "p0", "say", text="我检查马车周围。")
        request = dnd._agent_request(state, [])
        self.assertIsNotNone(request)
        adv = ADVENTURES["phandelver"]
        self.assertEqual(request.round["adventure"], "phandelver")
        self.assertEqual(request.context["adventure"]["id"], "phandelver")
        self.assertEqual(request.context["adventure"]["name"], adv["name"])
        self.assertEqual(request.context["adventure"]["goal"], adv["goal"])
        self.assertEqual(request.context["adventure"]["haven"], "phandalin")
        self.assertEqual(request.context["scene"]["region"], "崔博尔小径")
        self.assertEqual([row["id"] for row in request.context["routes"]], ["hideout", "phandalin"])

    def test_quick_travel_intent_follows_the_adventure_graph(self):
        state = make_state("phandelver", mode="agent")
        act(state, "p0", "say", text="我们前往【克拉格茅巢穴】。", intent="travel", scene="hideout")
        self.assertEqual(state["scene"], "hideout")
        self.assertEqual(state["dm_intent"]["type"], "travel")
        request = dnd._agent_request(state, [])
        self.assertEqual(request.context["applied_intent"]["scene"], "hideout")
        events = dnd._agent_apply(state, request, {"narration": "溪水后的岩缝透出火光。", "actions": [{"type": "travel", "scene": "ambush"}]})
        self.assertTrue(events)
        self.assertEqual(state["scene"], "hideout")


class ScenePlanTests(unittest.TestCase):
    """Every Lost Mine scene draws its own floor plan, used for exploration and combat."""

    def test_every_phandelver_scene_has_a_connected_plan_with_labels(self):
        scenes = ADVENTURES["phandelver"]["scenes"]
        self.assertEqual(len(scenes), 17)
        for sid, scene in scenes.items():
            with self.subTest(scene=sid):
                grid = _map("phandelver", sid)
                self.assertTrue(grid["planned"])
                # Grid sizes follow each scene's room count but stay tappable on a phone.
                self.assertEqual(grid["width"], len(scene["plan"]["rows"][0]))
                self.assertEqual(grid["height"], len(scene["plan"]["rows"]))
                self.assertLessEqual(grid["width"], 14)
                self.assertLessEqual(grid["height"], 12)
                walls = {tuple(cell) for cell in grid["walls"]}
                blocks = {tuple(cell) for cell in grid["blocks"]}
                self.assertFalse(walls & blocks)
                walk = {(x, y) for x in range(grid["width"]) for y in range(grid["height"])
                        if (x, y) not in walls and (x, y) not in blocks}
                self.assertGreaterEqual(len(grid["hero_spawns"]), 4)
                self.assertGreaterEqual(len(grid["monster_spawns"]), len(scene["enemies"]))
                start = tuple(grid["hero_spawns"][0])
                seen, queue = {start}, deque([start])
                while queue:
                    x, y = queue.popleft()
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nxt = (x + dx, y + dy)
                        if nxt in walk and nxt not in seen:
                            seen.add(nxt)
                            queue.append(nxt)
                self.assertEqual(seen, walk, f"{sid} has unreachable floor squares")
                self.assertTrue(grid["rooms"] and grid["props"])
                for room in grid["rooms"]:
                    self.assertTrue(room["id"] and room["name"])
                    self.assertNotIn((room["x"], room["y"]), walls)
                for prop in grid["props"]:
                    self.assertIn(prop["x"], range(grid["width"]))
                    self.assertIn(prop["y"], range(grid["height"]))
                    self.assertNotIn((prop["x"], prop["y"]), walls)
                    self.assertTrue(prop["emoji"] and prop["label"])
                for door in grid["doors"]:
                    self.assertNotIn(tuple(door), walls | blocks)
                for cell in grid["hero_spawns"] + grid["monster_spawns"]:
                    self.assertNotIn(tuple(cell), walls | blocks)

    def test_large_scenes_keep_the_modules_numbered_areas(self):
        expected = {
            "hideout": {"1", "2", "3", "4", "5", "6", "7", "8", "S"},
            "lair": {str(i) for i in range(1, 13)},
            "thundertree": {str(i) for i in range(1, 14)},
            "cragmaw_castle": {str(i) for i in range(1, 15)} | {"3b"},
            "cave_entrance": {"1", "2", "3", "P"},
        }
        for sid, ids in expected.items():
            with self.subTest(scene=sid):
                rooms = {room["id"] for room in _map("phandelver", sid)["rooms"]}
                self.assertTrue(ids <= rooms, f"{sid} lost areas {sorted(ids - rooms)}")

    def test_party_and_monsters_stand_on_the_plan_squares(self):
        state = make_state("phandelver")
        self.assertEqual([h["pos"] for h in state["heroes"].values()], state["map"]["hero_spawns"][:2])
        act(state, "dm", "travel", scene="hideout")
        self.assertEqual([h["pos"] for h in state["heroes"].values()], state["map"]["hero_spawns"][:2])
        act(state, "dm", "encounter")
        positions = [tuple(h["pos"]) for h in state["heroes"].values()] + [tuple(m["pos"]) for m in state["monsters"].values()]
        self.assertEqual(len(set(positions)), len(positions))
        walls = {tuple(cell) for cell in state["map"]["walls"]}
        self.assertFalse(set(positions) & walls)
        for monster in state["monsters"].values():
            self.assertIn(monster["pos"], state["map"]["monster_spawns"])

    def test_public_map_shows_rooms_and_props_but_never_entry_squares(self):
        state = make_state("phandelver")
        for viewer in ("p0", "dm"):
            grid = Game.get_public_view(state, viewer)["map"]
            self.assertNotIn("hero_spawns", grid)
            self.assertNotIn("monster_spawns", grid)
            self.assertTrue(grid["planned"] and grid["rooms"] and grid["props"])
        self.assertIn("monster_spawns", state["map"])

    def test_plan_walls_block_sight_and_doors_do_not(self):
        state = make_state("phandelver")
        act(state, "dm", "travel", scene="hideout")
        # The den and the kennel are separated by the passage wall.
        self.assertFalse(dnd._visible(state, [1, 5], [8, 5]))
        self.assertTrue(dnd._visible(state, [8, 5], [10, 5]))

    def test_obstacles_block_movement_but_not_sight(self):
        state = make_state("phandelver")
        act(state, "dm", "travel", scene="hideout")
        act(state, "dm", "encounter")
        hero = state["heroes"]["p0"]
        hero["pos"], hero["move_left"] = [5, 1], 6
        reach = dnd._paths(state, hero)
        blocks = {tuple(cell) for cell in state["map"]["blocks"]}
        self.assertTrue(blocks)
        self.assertFalse(set(reach) & blocks)
        self.assertIn((6, 1), reach)
        self.assertNotIn((7, 0), reach)  # the far bank is only reachable around the pools
        self.assertTrue(dnd._visible(state, [5, 1], [8, 0]))

    def test_movement_on_a_plan_stops_at_walls(self):
        state = make_state("phandelver")
        act(state, "dm", "travel", scene="hideout")
        act(state, "dm", "encounter")
        hero = state["heroes"]["p0"]
        hero["pos"], hero["move_left"] = [6, 5], 3
        reach = dnd._paths(state, hero)
        self.assertIn((6, 4), reach)
        self.assertIn((6, 6), reach)
        self.assertNotIn((8, 5), reach)  # inside the kennel, behind its wall
        self.assertNotIn((3, 5), reach)  # inside the den, behind its wall
        self.assertFalse(set(reach) & {tuple(cell) for cell in state["map"]["walls"]})

    def test_legacy_save_without_plan_labels_loads_and_a_tampered_map_is_rejected(self):
        state = make_state("phandelver")
        legacy = copy.deepcopy(state)
        for key in ("doors", "blocks", "rooms", "props", "hero_spawns", "monster_spawns", "planned"):
            legacy["map"].pop(key)
        loaded = Game.deserialize(legacy)
        self.assertEqual(loaded["map"], _map("phandelver", "ambush"))
        walls = copy.deepcopy(state)
        walls["map"]["walls"] = [[0, 0]]
        with self.assertRaises(ValueError):
            Game.deserialize(walls)
        outside = copy.deepcopy(state)
        outside["heroes"]["p0"]["pos"] = [0, 8]
        with self.assertRaises(ValueError):
            Game.deserialize(outside)

    def test_save_from_before_the_scene_plans_loads_onto_the_current_plan(self):
        # The map a save carried before any scene plan existed: no plan fields,
        # and a geometry that no longer matches the redrawn plan.
        state = make_state("phandelver")
        old = copy.deepcopy(state)
        old["map"] = {"width": 10, "height": 8, "walls": [], "rough": [], "terrain": "field"}
        loaded = Game.deserialize(old)
        self.assertEqual(loaded["map"], _map("phandelver", "ambush"))
        # Mid-fight, everyone lands on a free square of the new plan.
        fight = make_state("phandelver")
        act(fight, "dm", "encounter")
        fight["map"] = {"width": 10, "height": 8, "walls": [], "rough": [], "terrain": "field"}
        loaded = Game.deserialize(fight)
        solid = {tuple(p) for p in loaded["map"]["walls"]} | {tuple(p) for p in loaded["map"].get("blocks", [])}
        seen = set()
        for unit in list(loaded["heroes"].values()) + list(loaded["monsters"].values()):
            cell = tuple(unit["pos"])
            self.assertNotIn(cell, solid)
            self.assertNotIn(cell, seen)
            seen.add(cell)
        # A map that still carries the plan fields but disagrees stays rejected.
        tampered = make_state("phandelver")
        tampered["map"]["width"] = 9
        with self.assertRaises(ValueError):
            Game.deserialize(tampered)

    def test_every_plan_points_at_its_rendered_png(self):
        root = Path(__file__).resolve().parents[1]
        scenes = ADVENTURES["phandelver"]["scenes"]
        for sid in scenes:
            with self.subTest(scene=sid):
                art = _map("phandelver", sid)["art"]
                self.assertTrue(art.startswith("/static/assets/dnd_starter_set/maps/"), art)
                path = root / art.lstrip("/").split("?")[0]
                self.assertTrue(path.is_file(), f"{sid} has no map art at {path}")
                self.assertGreater(path.stat().st_size, 50_000)
                with path.open("rb") as handle:
                    header = handle.read(24)
                self.assertEqual(header[:8], b"\x89PNG\r\n\x1a\n")
                # The art must fill the rules grid: its aspect ratio follows the plan.
                width = int.from_bytes(header[16:20], "big")
                height = int.from_bytes(header[20:24], "big")
                grid = _map("phandelver", sid)
                ratio = grid["width"] / grid["height"]
                self.assertAlmostEqual(width / height, ratio, delta=0.08 * ratio,
                                       msg=f"{sid} art is {width}x{height} for a {grid['width']}x{grid['height']} grid")
        self.assertEqual(_map("borderlands", "keep")["art"], "")

    def test_every_hero_has_room_to_move_and_no_monster_starts_in_reach(self):
        scenes = ADVENTURES["phandelver"]["scenes"]
        for sid, scene in scenes.items():
            if not scene["enemies"]:
                continue
            with self.subTest(scene=sid):
                state = make_state("phandelver", mode="human",
                                   classes=("fighter", "cleric", "rogue", "wizard"))
                for hop in route_to(scenes, sid):
                    act(state, "dm", "travel", scene=hop)
                act(state, "dm", "encounter")
                units = dnd._units(state)
                for hid, hero in state["heroes"].items():
                    reach = dnd._paths(state, hero, budget=6)
                    self.assertGreaterEqual(len(reach), 8, f"{sid}: {hid} at {hero['pos']} is boxed in")
                    taken = {tuple(u["pos"]) for u in units.values() if u["hp"] > 0 and u["id"] != hid}
                    self.assertFalse(set(reach) & taken, f"{sid}: {hid} may stop on another unit")
                for monster in state["monsters"].values():
                    for hid, hero in state["heroes"].items():
                        self.assertGreater(dnd._distance(monster["pos"], hero["pos"]), 1,
                                           f"{sid}: {monster['id']} starts within reach of {hid}")


if __name__ == "__main__":
    unittest.main()
