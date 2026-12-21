"""Focused rule tests for Survive: Escape from Atlantis! (逃离亚特兰蒂斯)."""

import copy
import json
import unittest
from collections import Counter

from game.survive import (
    BEACH,
    BOAT_CAPACITY,
    BOATS_PER_PLAYER,
    CELL_BY_COORD,
    CELLS,
    EFFECT_DECK,
    EFFECT_INFO,
    EXPLORER_VALUES,
    FOREST,
    LAGOON_CELLS,
    LANDING_CELLS,
    MONSTER_TYPES,
    MOUNTAIN,
    MOVES_PER_TURN,
    NEIGHBORS,
    SAFE,
    SAFE_CELLS,
    SEA,
    SERPENT,
    SHARK,
    TILE_CELLS,
    TILE_TERRAINS,
    WHALE,
    SurviveGame,
    _explorer_targets,
    _removable_tiles,
)


def cell(row, col):
    return CELL_BY_COORD[(row, col)]


class SurviveTestCase(unittest.TestCase):
    def new_state(self, player_count=2, seed="test-seed", bots=False, memory_aid=True):
        players = [
            {
                "player_id": "p{}".format(index + 1),
                "name": "Player {}".format(index + 1),
                "seat": index,
                "is_bot": bots,
            }
            for index in range(player_count)
        ]
        return SurviveGame.init_game({"memory_aid": memory_aid, "seed": seed}, players)

    def play_state(self, player_count=2, seed="test-seed", bots=False, memory_aid=True):
        state = self.new_state(player_count=player_count, seed=seed, bots=bots, memory_aid=memory_aid)
        guard = 0
        while state["phase"] in ("setup_explorers", "setup_boats"):
            _, error = SurviveGame.apply_action(state, state["current_turn"], {"type": "auto_setup"})
            self.assertIsNone(error)
            guard += 1
            self.assertLess(guard, 60)
        return state

    def start_turn(self, state, pid, step="move", moves=MOVES_PER_TURN):
        state["phase"] = "playing"
        state["game_over"] = False
        state["current_turn"] = pid
        state["turn_step"] = step
        state["moves_left"] = moves
        state["swum"] = []
        state["pending"] = None
        state["die_result"] = None

    def add_explorer(self, state, pid, value, location, at=None, boat=None):
        eid = "{}#x{}".format(pid, len(state["explorers"]))
        state["explorers"][eid] = {
            "id": eid, "owner": pid, "value": value,
            "location": location, "cell": at, "boat": boat,
        }
        if location == "boat":
            state["boats"][boat]["explorers"].append(eid)
        return eid

    def add_boat(self, state, at, owner=None):
        state["boat_seq"] += 1
        bid = "boat-{}".format(state["boat_seq"])
        state["boats"][bid] = {"id": bid, "owner": owner, "cell": at, "explorers": []}
        return bid

    def add_monster(self, state, kind, at):
        state["monster_seq"] += 1
        mid = "{}-{}".format(kind, state["monster_seq"])
        state["monsters"][mid] = {"id": mid, "type": kind, "cell": at}
        return mid

    def give_tile(self, state, pid, effect, tile_id=None):
        state["players"][pid]["hand"].append({
            "id": tile_id or "hand-{}-{}".format(pid, len(state["players"][pid]["hand"])),
            "effect": effect,
        })
        return state["players"][pid]["hand"][-1]["id"]

    def act(self, state, pid, action):
        events, error = SurviveGame.apply_action(state, pid, action)
        self.assertIsNone(error, "unexpected error for {}: {}".format(action, error))
        return events

    def reject(self, state, pid, action):
        events, error = SurviveGame.apply_action(state, pid, action)
        self.assertIsNotNone(error, "expected {} to be rejected".format(action))
        self.assertEqual(events, [])
        return error


class BoardTests(SurviveTestCase):
    def test_board_shape_and_terrain_counts(self):
        self.assertEqual(len(CELLS), 138)
        counts = Counter(item["terrain"] for item in CELLS)
        self.assertEqual(counts[BEACH], 16)
        self.assertEqual(counts[FOREST], 16)
        self.assertEqual(counts[MOUNTAIN], 8)
        self.assertEqual(counts[SAFE], 4)
        self.assertEqual(len(TILE_CELLS), 40)
        self.assertEqual(len(LAGOON_CELLS), 5)

    def test_safe_islands_have_two_sea_landings_each(self):
        self.assertEqual(len(SAFE_CELLS), 4)
        for cid in SAFE_CELLS:
            self.assertEqual(len(NEIGHBORS[cid]), 2)
            for n in NEIGHBORS[cid]:
                self.assertEqual(CELLS[n]["terrain"], SEA)
        self.assertEqual(len(LANDING_CELLS), 8)

    def test_lagoons_are_surrounded_by_tiles(self):
        for cid in LAGOON_CELLS:
            self.assertEqual(CELLS[cid]["terrain"], SEA)
            self.assertTrue(CELLS[cid]["lagoon"])
            for n in NEIGHBORS[cid]:
                self.assertIn(CELLS[n]["terrain"], TILE_TERRAINS)

    def test_tile_effect_deck_matches_the_tiles(self):
        self.assertEqual(len(EFFECT_DECK), len(TILE_CELLS))
        counts = Counter(EFFECT_DECK)
        self.assertEqual(counts["shark"], 6)
        self.assertEqual(counts["whale"], 5)
        self.assertEqual(counts["boat"], 4)
        self.assertEqual(counts["volcano"], 1)
        for effect in EFFECT_DECK:
            self.assertIn(effect, EFFECT_INFO)

    def test_volcano_never_sits_on_a_beach_tile(self):
        for seed in ("a", "b", "c", "d", "e"):
            state = self.new_state(seed=seed)
            volcano = next(tile for tile in state["tiles"].values() if tile["effect"] == "volcano")
            self.assertIn(volcano["terrain"], (FOREST, MOUNTAIN))

    def test_setup_starts_with_five_serpents_and_full_supply(self):
        state = self.new_state()
        serpents = [m for m in state["monsters"].values() if m["type"] == SERPENT]
        self.assertEqual(len(serpents), 5)
        self.assertEqual({m["cell"] for m in serpents}, set(LAGOON_CELLS))
        self.assertEqual(state["supply"], {SHARK: 6, WHALE: 5, "boat": 4})


class SetupTests(SurviveTestCase):
    def test_explorers_go_on_empty_tiles_one_per_tile(self):
        state = self.new_state()
        tile = TILE_CELLS[0]
        self.act(state, "p1", {"type": "place_explorer", "cell": tile})
        self.reject(state, "p1", {"type": "place_explorer", "cell": tile})
        self.reject(state, "p2", {"type": "place_explorer", "cell": tile})
        self.act(state, "p2", {"type": "place_explorer", "cell": TILE_CELLS[1]})
        self.reject(state, "p1", {"type": "place_explorer", "cell": LAGOON_CELLS[0]})

    def test_boats_need_a_sea_space_next_to_a_tile_without_serpent(self):
        state = self.new_state()
        while state["phase"] == "setup_explorers":
            self.act(state, state["current_turn"], {"type": "auto_setup"})
        self.assertEqual(state["phase"], "setup_boats")
        # A lagoon holds a serpent, so it is never a legal boat space.
        self.reject(state, state["current_turn"], {"type": "place_boat", "cell": LAGOON_CELLS[0]})
        corner = cell(0, 0)
        self.reject(state, state["current_turn"], {"type": "place_boat", "cell": corner})
        view = SurviveGame.get_public_view(state, state["current_turn"])
        cells = view["options"]["place_boat"]
        self.assertTrue(cells)
        for cid in cells:
            self.assertEqual(state["terrain"][str(cid)], SEA)
            self.assertTrue(any(state["terrain"][str(n)] in TILE_TERRAINS for n in NEIGHBORS[cid]))

    def test_auto_setup_places_everything_and_starts_play(self):
        state = self.play_state(player_count=3)
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(len(state["explorers"]), 3 * len(EXPLORER_VALUES))
        self.assertEqual(len(state["boats"]), 3 * BOATS_PER_PLAYER)
        for pid in state["turn_order"]:
            self.assertEqual(state["players"][pid]["placed_explorers"], len(EXPLORER_VALUES))
            self.assertEqual(state["players"][pid]["placed_boats"], BOATS_PER_PLAYER)


class MovementTests(SurviveTestCase):
    def test_land_explorer_walks_and_swims_once(self):
        state = self.play_state()
        start = cell(4, 6)
        eid = self.add_explorer(state, "p1", 4, "land", at=start)
        self.start_turn(state, "p1")
        targets = _explorer_targets(state, state["explorers"][eid])
        kinds = {t["kind"] for t in targets}
        self.assertIn("walk", kinds)
        walk = next(t for t in targets if t["kind"] == "walk")
        self.act(state, "p1", {"type": "move_explorer", "explorer_id": eid, "to": walk["to"], "kind": "walk"})
        self.assertEqual(state["explorers"][eid]["location"], "land")
        self.assertEqual(state["explorers"][eid]["cell"], walk["to"])
        self.assertEqual(state["moves_left"], MOVES_PER_TURN - 1)

        sea = cell(0, 3)
        swimmer = self.add_explorer(state, "p1", 3, "sea", at=sea)
        step = next(t for t in _explorer_targets(state, state["explorers"][swimmer])
                    if t["kind"] == "swim" and state["terrain"][str(t["to"])] == SEA)
        self.act(state, "p1", {"type": "move_explorer", "explorer_id": swimmer, "to": step["to"], "kind": "swim"})
        self.assertIn(swimmer, state["swum"])
        again = _explorer_targets(state, state["explorers"][swimmer])
        self.assertFalse(any(t["kind"] == "swim" for t in again), "a swimmer may swim only once per turn")
        self.assertFalse(any(state["terrain"][str(t["to"])] in TILE_TERRAINS for t in again),
                         "a swimmer cannot return to the island")

    def test_jumping_into_the_sea_uses_the_swim(self):
        state = self.play_state()
        coast = cell(2, 4)
        sea = next(n for n in NEIGHBORS[coast] if state["terrain"][str(n)] == SEA)
        eid = self.add_explorer(state, "p1", 2, "land", at=coast)
        self.start_turn(state, "p1")
        self.act(state, "p1", {"type": "move_explorer", "explorer_id": eid, "to": sea, "kind": "swim"})
        self.assertEqual(state["explorers"][eid]["location"], "sea")
        self.assertIn(eid, state["swum"])

    def test_swimmer_boards_only_a_boat_in_the_same_space(self):
        state = self.play_state()
        here = cell(0, 4)
        there = cell(0, 5)
        boat_here = self.add_boat(state, here)
        self.add_boat(state, there)
        eid = self.add_explorer(state, "p1", 3, "sea", at=here)
        self.start_turn(state, "p1")
        targets = _explorer_targets(state, state["explorers"][eid])
        board = [t for t in targets if t["kind"] in ("board", "transfer")]
        self.assertEqual(board, [{"to": here, "kind": "board"}])
        self.act(state, "p1", {"type": "move_explorer", "explorer_id": eid, "to": here, "kind": "board"})
        self.assertEqual(state["explorers"][eid]["location"], "boat")
        self.assertIn(eid, state["boats"][boat_here]["explorers"])

    def test_boat_capacity_is_three(self):
        state = self.play_state()
        coast = cell(2, 4)
        at = next(n for n in NEIGHBORS[coast] if state["terrain"][str(n)] == SEA)
        boat = self.add_boat(state, at)
        for _ in range(BOAT_CAPACITY):
            self.add_explorer(state, "p2", 1, "boat", boat=boat)
        eid = self.add_explorer(state, "p1", 5, "land", at=coast)
        self.start_turn(state, "p1")
        targets = _explorer_targets(state, state["explorers"][eid])
        self.assertFalse(any(t["to"] == at and t["kind"] == "board" for t in targets))
        self.assertTrue(any(t["to"] == at and t["kind"] == "swim" for t in targets))

    def test_boat_control_follows_the_majority(self):
        state = self.play_state()
        at = cell(1, 5)
        boat = self.add_boat(state, at)
        self.add_explorer(state, "p1", 3, "boat", boat=boat)
        self.add_explorer(state, "p1", 2, "boat", boat=boat)
        self.add_explorer(state, "p2", 6, "boat", boat=boat)
        self.start_turn(state, "p2")
        self.reject(state, "p2", {"type": "move_boat", "boat_id": boat, "to": NEIGHBORS[at][0]})
        self.start_turn(state, "p1")
        self.assertIn("move_boat", SurviveGame.get_legal_actions(state, "p1"))

    def test_empty_boat_can_be_moved_by_anyone(self):
        state = self.play_state()
        at = cell(1, 5)
        boat = self.add_boat(state, at)
        self.start_turn(state, "p2")
        self.assertIn("move_boat", SurviveGame.get_legal_actions(state, "p2"))
        dest = next(n for n in NEIGHBORS[at] if state["terrain"][str(n)] == SEA)
        self.act(state, "p2", {"type": "move_boat", "boat_id": boat, "to": dest})
        self.assertEqual(state["boats"][boat]["cell"], dest)

    def test_loaded_boat_sinks_when_it_sails_into_a_serpent(self):
        state = self.play_state()
        at = cell(1, 5)
        dest = cell(1, 6)
        boat = self.add_boat(state, at)
        self.add_monster(state, SERPENT, dest)
        eid = self.add_explorer(state, "p1", 4, "boat", boat=boat)
        self.start_turn(state, "p1")
        self.act(state, "p1", {"type": "move_boat", "boat_id": boat, "to": dest})
        self.assertNotIn(boat, state["boats"])
        self.assertEqual(state["explorers"][eid]["location"], "lost")

    def test_disembark_onto_a_safe_island_scores(self):
        state = self.play_state()
        landing = LANDING_CELLS[0]
        safe = next(n for n in NEIGHBORS[landing] if n in SAFE_CELLS)
        boat = self.add_boat(state, landing)
        eid = self.add_explorer(state, "p1", 6, "boat", boat=boat)
        self.start_turn(state, "p1")
        targets = _explorer_targets(state, state["explorers"][eid])
        self.assertIn({"to": safe, "kind": "save"}, targets)
        self.act(state, "p1", {"type": "move_explorer", "explorer_id": eid, "to": safe, "kind": "save"})
        self.assertEqual(state["explorers"][eid]["location"], "safe")
        self.assertEqual(state["players"]["p1"]["saved"], [eid])


class TileRemovalTests(SurviveTestCase):
    def test_beach_tiles_must_go_before_forest_and_mountain(self):
        state = self.play_state()
        removable = _removable_tiles(state)
        self.assertTrue(removable)
        for cid in removable:
            self.assertEqual(state["tiles"][str(cid)]["terrain"], BEACH)
            self.assertTrue(any(state["terrain"][str(n)] == SEA for n in NEIGHBORS[cid]))
        self.start_turn(state, "p1", step="remove_tile")
        forest = next(cid for cid in TILE_CELLS if state["tiles"][str(cid)]["terrain"] == FOREST)
        self.reject(state, "p1", {"type": "remove_tile", "cell": forest})

    def test_enclosed_tile_is_removed_as_the_last_of_its_kind(self):
        state = self.play_state()
        # Synthetic island: A and C are sea-facing forest, B is forest fully
        # enclosed by mountains, and four mountain tiles surround B.
        for item in CELLS:
            state["terrain"][str(item["id"])] = SEA
        state["tiles"] = {}
        mountains = [cell(3, 5), cell(3, 6), cell(5, 5), cell(5, 6)]
        layout = [(cell(4, 5), FOREST), (cell(4, 6), FOREST), (cell(4, 7), FOREST)] + [
            (cid, MOUNTAIN) for cid in mountains
        ]
        for cid, terrain in layout:
            state["terrain"][str(cid)] = terrain
            state["tiles"][str(cid)] = {
                "id": "tile-{}".format(cid), "cell": cid, "terrain": terrain, "effect": "dolphin",
            }
        a, b, c = cell(4, 5), cell(4, 6), cell(4, 7)
        self.assertFalse(any(state["terrain"][str(n)] == SEA for n in NEIGHBORS[b]))
        self.assertEqual(_removable_tiles(state), sorted([a, c]))
        state["tiles"].pop(str(a))
        state["terrain"][str(a)] = SEA
        state["tiles"].pop(str(c))
        state["terrain"][str(c)] = SEA
        self.assertEqual(_removable_tiles(state), sorted([b]))

    def test_removed_tile_turns_explorers_into_swimmers(self):
        state = self.play_state()
        target = _removable_tiles(state)[0]
        state["tiles"][str(target)]["effect"] = "dolphin"
        eid = self.add_explorer(state, "p2", 3, "land", at=target)
        self.start_turn(state, "p1", step="remove_tile")
        self.act(state, "p1", {"type": "remove_tile", "cell": target})
        self.assertEqual(state["explorers"][eid]["location"], "sea")
        self.assertEqual(state["explorers"][eid]["cell"], target)
        self.assertEqual(state["terrain"][str(target)], SEA)
        self.assertIn({"id": "tile-{}".format(target), "effect": "dolphin"}, state["players"]["p1"]["hand"])

    def test_shark_tile_spawns_a_shark_that_eats_swimmers(self):
        state = self.play_state()
        target = _removable_tiles(state)[0]
        state["tiles"][str(target)]["effect"] = "shark"
        eid = self.add_explorer(state, "p2", 5, "land", at=target)
        self.start_turn(state, "p1", step="remove_tile")
        self.act(state, "p1", {"type": "remove_tile", "cell": target})
        sharks = [m for m in state["monsters"].values() if m["type"] == SHARK and m["cell"] == target]
        self.assertEqual(len(sharks), 1)
        self.assertEqual(state["explorers"][eid]["location"], "lost")
        self.assertEqual(state["supply"][SHARK], 5)

    def test_boat_tile_with_more_than_three_swimmers_asks_who_boards(self):
        state = self.play_state()
        target = _removable_tiles(state)[0]
        state["tiles"][str(target)]["effect"] = "boat"
        ids = [self.add_explorer(state, "p2" if index % 2 else "p1", 2, "land", at=target)
               for index in range(4)]
        self.start_turn(state, "p1", step="remove_tile")
        self.act(state, "p1", {"type": "remove_tile", "cell": target})
        self.assertEqual(state["turn_step"], "board_select")
        self.assertEqual(state["pending"]["type"], "board_select")
        self.assertEqual(state["pending"]["player"], "p1")
        chosen = ids[:3]
        self.act(state, "p1", {"type": "board_select", "explorer_ids": chosen})
        aboard = [eid for eid, e in state["explorers"].items() if e["location"] == "boat"]
        self.assertEqual(sorted(aboard), sorted(chosen))
        self.assertEqual(state["explorers"][ids[3]]["location"], "sea")

    def test_vortex_clears_the_space_and_its_neighbours(self):
        state = self.play_state()
        target = _removable_tiles(state)[0]
        state["tiles"][str(target)]["effect"] = "vortex"
        neighbour = next(n for n in NEIGHBORS[target] if state["terrain"][str(n)] in TILE_TERRAINS)
        on_tile = self.add_explorer(state, "p1", 4, "land", at=target)
        beside = self.add_explorer(state, "p2", 4, "land", at=neighbour)
        sea_neighbour = next(n for n in NEIGHBORS[target] if state["terrain"][str(n)] == SEA)
        swimmer = self.add_explorer(state, "p1", 2, "sea", at=sea_neighbour)
        monster = self.add_monster(state, SHARK, sea_neighbour)
        boat = self.add_boat(state, sea_neighbour)
        self.start_turn(state, "p1", step="remove_tile")
        self.act(state, "p1", {"type": "remove_tile", "cell": target})
        for eid in (on_tile, beside, swimmer):
            self.assertEqual(state["explorers"][eid]["location"], "lost")
        self.assertNotIn(monster, state["monsters"])
        self.assertNotIn(boat, state["boats"])

    def test_volcano_ends_the_game_and_destroys_unsaved_explorers(self):
        state = self.play_state()
        volcano = next(tile for tile in state["tiles"].values() if tile["effect"] == "volcano")
        target = volcano["cell"]
        state["tiles"][str(target)]["terrain"] = BEACH
        state["terrain"][str(target)] = BEACH
        saved = self.add_explorer(state, "p1", 6, "safe")
        state["players"]["p1"]["saved"].append(saved)
        doomed = self.add_explorer(state, "p2", 5, "land", at=target)
        # Make the volcano tile the only removable one.
        state["tiles"] = {str(target): volcano}
        state["terrain"] = {
            str(item["id"]): (BEACH if item["id"] == target else SEA) for item in CELLS
        }
        self.start_turn(state, "p1", step="remove_tile")
        self.act(state, "p1", {"type": "remove_tile", "cell": target})
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(state["end_reason"], "volcano")
        self.assertEqual(state["explorers"][doomed]["location"], "lost")
        self.assertEqual(state["scores"], {"p1": 6, "p2": 0})
        self.assertEqual(state["winner_ids"], ["p1"])


class TilePlayTests(SurviveTestCase):
    def test_dolphin_moves_a_swimmer_up_to_three_spaces(self):
        state = self.play_state()
        start = cell(0, 3)
        eid = self.add_explorer(state, "p1", 4, "sea", at=start)
        tile = self.give_tile(state, "p1", "dolphin")
        self.start_turn(state, "p1", step="start_tile")
        self.assertIn("play_tile", SurviveGame.get_legal_actions(state, "p1"))
        self.act(state, "p1", {"type": "play_tile", "tile": tile, "explorer_id": eid, "to": cell(0, 6)})
        self.assertEqual(state["explorers"][eid]["cell"], cell(0, 6))
        self.assertNotIn(tile, [t["id"] for t in state["players"]["p1"]["hand"]])
        self.assertEqual(state["turn_step"], "move")

    def test_wind_moves_a_controlled_boat(self):
        state = self.play_state()
        boat = self.add_boat(state, cell(1, 4))
        self.add_explorer(state, "p1", 3, "boat", boat=boat)
        tile = self.give_tile(state, "p1", "wind")
        self.start_turn(state, "p1", step="start_tile")
        self.act(state, "p1", {"type": "play_tile", "tile": tile, "boat_id": boat, "to": cell(1, 7)})
        self.assertEqual(state["boats"][boat]["cell"], cell(1, 7))

    def test_move_shark_tile_relocates_a_shark_and_it_eats(self):
        state = self.play_state()
        shark = self.add_monster(state, SHARK, cell(0, 2))
        victim_cell = cell(0, 8)
        victim = self.add_explorer(state, "p2", 5, "sea", at=victim_cell)
        tile = self.give_tile(state, "p1", "move_shark")
        self.start_turn(state, "p1", step="start_tile")
        self.act(state, "p1", {"type": "play_tile", "tile": tile, "monster_id": shark, "to": victim_cell})
        self.assertEqual(state["monsters"][shark]["cell"], victim_cell)
        self.assertEqual(state["explorers"][victim]["location"], "lost")

    def test_defense_tile_is_not_a_start_of_turn_play(self):
        state = self.play_state()
        tile = self.give_tile(state, "p1", "shark_defense")
        self.start_turn(state, "p1", step="start_tile")
        self.assertNotIn("play_tile", SurviveGame.get_legal_actions(state, "p1"))
        self.reject(state, "p1", {"type": "play_tile", "tile": tile, "to": 0})


class CreatureTests(SurviveTestCase):
    def test_die_step_moves_a_matching_creature(self):
        state = self.play_state()
        shark = self.add_monster(state, SHARK, cell(0, 3))
        self.start_turn(state, "p1", step="monster")
        state["die_result"] = SHARK
        self.assertEqual(SurviveGame.get_legal_actions(state, "p1"), ["move_monster"])
        self.reject(state, "p1", {"type": "move_monster", "monster_id": shark, "to": cell(0, 9)})
        self.act(state, "p1", {"type": "move_monster", "monster_id": shark, "to": cell(0, 4)})
        self.assertEqual(state["monsters"][shark]["cell"], cell(0, 4))

    def test_shark_defense_removes_the_shark_and_spares_the_swimmer(self):
        state = self.play_state()
        target = cell(0, 5)
        shark = self.add_monster(state, SHARK, cell(0, 4))
        swimmer = self.add_explorer(state, "p2", 5, "sea", at=target)
        self.give_tile(state, "p2", "shark_defense")
        self.start_turn(state, "p1", step="monster")
        state["die_result"] = SHARK
        self.act(state, "p1", {"type": "move_monster", "monster_id": shark, "to": target})
        self.assertEqual(state["turn_step"], "defense")
        self.assertEqual(SurviveGame.get_legal_actions(state, "p2"), ["defend"])
        self.assertEqual(SurviveGame.get_legal_actions(state, "p1"), [])
        self.act(state, "p2", {"type": "defend", "use": True})
        self.assertNotIn(shark, state["monsters"])
        self.assertEqual(state["explorers"][swimmer]["location"], "sea")
        self.assertEqual(state["supply"][SHARK], 7)

    def test_declining_the_defense_lets_the_shark_eat(self):
        state = self.play_state()
        target = cell(0, 5)
        shark = self.add_monster(state, SHARK, cell(0, 4))
        swimmer = self.add_explorer(state, "p2", 5, "sea", at=target)
        self.give_tile(state, "p2", "shark_defense")
        self.start_turn(state, "p1", step="monster")
        state["die_result"] = SHARK
        self.act(state, "p1", {"type": "move_monster", "monster_id": shark, "to": target})
        self.act(state, "p2", {"type": "defend", "use": False})
        self.assertEqual(state["explorers"][swimmer]["location"], "lost")
        self.assertIsNone(state["pending"])

    def test_whale_defense_protects_a_controlled_boat(self):
        state = self.play_state()
        target = cell(0, 5)
        whale = self.add_monster(state, WHALE, cell(0, 4))
        boat = self.add_boat(state, target)
        eid = self.add_explorer(state, "p2", 6, "boat", boat=boat)
        self.give_tile(state, "p2", "whale_defense")
        self.start_turn(state, "p1", step="monster")
        state["die_result"] = WHALE
        self.act(state, "p1", {"type": "move_monster", "monster_id": whale, "to": target})
        self.assertEqual(state["turn_step"], "defense")
        self.act(state, "p2", {"type": "defend", "use": True})
        self.assertNotIn(whale, state["monsters"])
        self.assertIn(boat, state["boats"])
        self.assertEqual(state["explorers"][eid]["location"], "boat")

    def test_whale_capsizes_a_loaded_boat_and_passengers_become_swimmers(self):
        state = self.play_state()
        target = cell(0, 5)
        whale = self.add_monster(state, WHALE, cell(0, 4))
        boat = self.add_boat(state, target)
        eid = self.add_explorer(state, "p1", 6, "boat", boat=boat)
        self.start_turn(state, "p1", step="monster")
        state["die_result"] = WHALE
        self.act(state, "p1", {"type": "move_monster", "monster_id": whale, "to": target})
        self.assertNotIn(boat, state["boats"])
        self.assertEqual(state["explorers"][eid]["location"], "sea")
        self.assertEqual(state["explorers"][eid]["cell"], target)

    def test_game_ends_when_no_explorer_is_left_on_the_board(self):
        state = self.play_state()
        saved = self.add_explorer(state, "p1", 6, "safe")
        state["players"]["p1"]["saved"].append(saved)
        state["explorers"] = {saved: state["explorers"][saved]}
        self.start_turn(state, "p1", step="move")
        self.act(state, "p1", {"type": "end_move"})
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(state["end_reason"], "all_resolved")


class PrivacyTests(SurviveTestCase):
    def test_view_hides_rival_values_hands_and_tile_effects(self):
        state = self.play_state()
        state["players"]["p2"]["hand"].append({"id": "h1", "effect": "wind"})
        blob = json.dumps(SurviveGame.get_public_view(state, "p1"))
        self.assertNotIn("wind", blob)
        view = SurviveGame.get_public_view(state, "p1")
        for explorer in view["board"]["explorers"]:
            if explorer["owner"] == "p1":
                self.assertIsNotNone(explorer["value"])
            else:
                self.assertIsNone(explorer["value"])
        for item in view["board"]["cells"]:
            self.assertNotIn("effect", item)

    def test_memory_aid_off_hides_your_own_values(self):
        state = self.play_state(memory_aid=True)
        state["config"]["memory_aid"] = False
        view = SurviveGame.get_public_view(state, "p1")
        for explorer in view["board"]["explorers"]:
            self.assertIsNone(explorer["value"])

    def test_game_over_reveals_every_value(self):
        state = self.play_state()
        eid = self.add_explorer(state, "p2", 6, "safe")
        state["players"]["p2"]["saved"].append(eid)
        state["explorers"] = {eid: state["explorers"][eid]}
        self.start_turn(state, "p1", step="move")
        self.act(state, "p1", {"type": "end_move"})
        view = SurviveGame.get_public_view(state, "p1")
        row = next(r for r in view["summary"]["rows"] if r["player_id"] == "p2")
        self.assertEqual(row["total"], 6)
        self.assertEqual(row["saved_values"], [6])

    def test_serialize_round_trip_keeps_the_state(self):
        state = self.play_state()
        restored = SurviveGame.deserialize(SurviveGame.serialize(state))
        self.assertEqual(restored["tiles"], state["tiles"])
        self.assertEqual(restored["explorers"], state["explorers"])


class EndGameTests(SurviveTestCase):
    def test_play_again_requires_every_human_to_confirm(self):
        state = self.play_state()
        state["phase"] = "game_over"
        state["game_over"] = True
        state["turn_step"] = "game_over"
        state["scores"] = {"p1": 3, "p2": 5}
        state["winner_ids"] = ["p2"]
        self.assertEqual(SurviveGame.get_legal_actions(state, "p1"), ["confirm_end"])
        self.reject(state, "p1", {"type": "play_again"})
        self.act(state, "p1", {"type": "confirm_end"})
        self.assertEqual(SurviveGame.get_legal_actions(state, "p1"), [])
        self.act(state, "p2", {"type": "confirm_end"})
        self.assertEqual(SurviveGame.get_legal_actions(state, "p1"), ["play_again"])
        self.act(state, "p1", {"type": "play_again"})
        self.assertEqual(state["phase"], "setup_explorers")
        self.assertEqual(state["games_played"], 1)


class BotTests(SurviveTestCase):
    def _play_out(self, player_count, seed):
        state = self.play_state(player_count=player_count, seed=seed, bots=True)
        steps = 0
        while state["phase"] != "game_over" and steps < 6000:
            actor = None
            for pid in state["turn_order"]:
                if SurviveGame.get_legal_actions(state, pid):
                    actor = pid
                    break
            self.assertIsNotNone(actor, "no player can act but the game is not over")
            legal = SurviveGame.get_legal_actions(state, actor)
            action = SurviveGame.bot_move(state, actor)
            self.assertIsNotNone(action, "bot had no move for {}".format(legal))
            self.assertIn(action["type"], legal)
            payload = {key: value for key, value in action.items() if key != "delay_ms"}
            _, error = SurviveGame.apply_action(state, actor, payload)
            self.assertIsNone(error, "bot action rejected: {} ({})".format(action, error))
            steps += 1
        self.assertEqual(state["phase"], "game_over")
        self.assertTrue(state["winner_ids"])
        self.assertEqual(sum(state["scores"].values()),
                         sum(e["value"] for e in state["explorers"].values() if e["location"] == "safe"))

    def test_bots_finish_two_three_and_four_player_games(self):
        for count, seed in ((2, "bot-2"), (3, "bot-3"), (4, "bot-4")):
            with self.subTest(players=count):
                self._play_out(count, seed)

    def test_bot_setup_uses_legal_cells(self):
        state = self.new_state(player_count=2, bots=True)
        guard = 0
        while state["phase"] in ("setup_explorers", "setup_boats") and guard < 80:
            pid = state["current_turn"]
            action = SurviveGame.bot_move(state, pid)
            self.assertIsNotNone(action)
            payload = {key: value for key, value in action.items() if key != "delay_ms"}
            _, error = SurviveGame.apply_action(state, pid, payload)
            self.assertIsNone(error)
            guard += 1
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(len(state["explorers"]), 2 * len(EXPLORER_VALUES))


if __name__ == "__main__":
    unittest.main()
