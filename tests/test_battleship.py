"""Rules, privacy and AI tests for Battleship (海战棋)."""
import copy
import json
import random
import unittest
from tempfile import TemporaryDirectory

import app
from game import get_game
from game.battleship import (
    BOARD_SIZE,
    COLUMNS,
    FLEET,
    SHIP_IDS,
    SHIP_SIZE,
    TOTAL_SHIPS,
    BattleshipGame,
    _knowledge,
    _public_bot_action,
    cell_key,
    choose_fire,
    legal_actions,
    placement_error,
    random_fleet,
    ship_cells,
    square_label,
)
from game.server_hooks import get_server_hooks
from tests.test_room_session import DummySio

PLAYERS = [
    {"player_id": "alpha", "name": "Alpha", "seat": 0, "is_bot": False},
    {"player_id": "bravo", "name": "Bravo", "seat": 1, "is_bot": False},
]
BOT_PLAYERS = [
    {"player_id": "alpha", "name": "Alpha", "seat": 0, "is_bot": False},
    {"player_id": "bravo", "name": "Bravo", "seat": 1, "is_bot": True},
]

FLEET_ALPHA = {
    "carrier": {"x": 0, "y": 0, "orientation": "h"},     # A1-E1
    "battleship": {"x": 0, "y": 2, "orientation": "h"},  # A3-D3
    "cruiser": {"x": 0, "y": 4, "orientation": "v"},     # A5-A7
    "submarine": {"x": 3, "y": 4, "orientation": "v"},   # D5-D7
    "destroyer": {"x": 6, "y": 6, "orientation": "h"},   # G7-H7
}
FLEET_BRAVO = {
    "carrier": {"x": 0, "y": 9, "orientation": "h"},     # A10-E10
    "battleship": {"x": 9, "y": 0, "orientation": "v"},  # J1-J4
    "cruiser": {"x": 2, "y": 2, "orientation": "h"},     # C3-E3
    "submarine": {"x": 0, "y": 5, "orientation": "h"},   # A6-C6
    "destroyer": {"x": 7, "y": 5, "orientation": "h"},   # H6-I6
}


def fresh_state(players=None, config=None):
    return BattleshipGame.init_game(config or {}, players or PLAYERS)


def deploy(state, fleets=None):
    """Install fixed fleets and move both players to the battle phase."""
    fleets = fleets or {"alpha": FLEET_ALPHA, "bravo": FLEET_BRAVO}
    for pid, fleet in fleets.items():
        for ship_id, placed in fleet.items():
            events, error = BattleshipGame.apply_action(state, pid, {"type": "place", "ship": ship_id, **placed})
            assert error is None, error
    for pid in state["order"]:
        _, error = BattleshipGame.apply_action(state, pid, {"type": "ready"})
        assert error is None, error
    assert state["phase"] == "battle"
    return state


def act(state, player_id, action):
    return BattleshipGame.apply_action(state, player_id, action)


def fire(state, player_id, x, y):
    return BattleshipGame.apply_action(state, player_id, {"type": "fire", "x": x, "y": y})


def all_cells(fleet):
    cells = []
    for ship_id, placed in fleet.items():
        cells.extend(ship_cells(ship_id, placed["x"], placed["y"], placed["orientation"]))
    return cells


class BattleshipSetupTests(unittest.TestCase):
    def test_fleet_data_matches_the_classic_game(self):
        self.assertEqual(BOARD_SIZE, 10)
        self.assertEqual(len(COLUMNS), BOARD_SIZE)
        self.assertEqual([ship["id"] for ship in FLEET], ["carrier", "battleship", "cruiser", "submarine", "destroyer"])
        self.assertEqual([ship["size"] for ship in FLEET], [5, 4, 3, 3, 2])
        self.assertEqual(sum(SHIP_SIZE.values()), 17)
        self.assertEqual(square_label(0, 0), "A1")
        self.assertEqual(square_label(9, 9), "J10")

    def test_init_requires_two_players_and_valid_config(self):
        state = fresh_state()
        self.assertEqual(state["phase"], "setup")
        self.assertEqual(state["order"], ["alpha", "bravo"])
        self.assertEqual(state["config"], {"ai_difficulty": "normal"})
        self.assertEqual(state["boards"]["alpha"], {"ships": {}, "shots": {}})
        with self.assertRaises(ValueError):
            BattleshipGame.init_game({}, PLAYERS[:1])
        with self.assertRaises(ValueError):
            BattleshipGame.init_game({"ai_difficulty": "expert"}, PLAYERS)
        with self.assertRaises(ValueError):
            BattleshipGame.init_game({"unknown": 1}, PLAYERS)

    def test_placement_rules(self):
        ships = {"carrier": {"x": 0, "y": 0, "orientation": "h"}}
        self.assertIsNone(placement_error(ships, "battleship", 0, 1, "h"))  # touching is allowed
        self.assertEqual(placement_error(ships, "battleship", 2, 0, "h"), "ships cannot overlap")
        self.assertEqual(placement_error(ships, "battleship", 7, 0, "h"), "ship does not fit on the board")
        self.assertEqual(placement_error(ships, "battleship", 0, 7, "v"), "ship does not fit on the board")
        self.assertEqual(placement_error(ships, "battleship", 0, 0, "x"), "invalid orientation")
        self.assertEqual(placement_error(ships, "unknown", 0, 3, "h"), "unknown ship")
        self.assertIsNone(placement_error(ships, "carrier", 4, 4, "v"))  # moving the same ship is allowed

    def test_place_action_validates_and_replaces(self):
        state = fresh_state()
        _, error = act(state, "alpha", {"type": "place", "ship": "carrier", "x": 8, "y": 0, "orientation": "h"})
        self.assertEqual(error, "ship does not fit on the board")
        _, error = act(state, "alpha", {"type": "place", "ship": "carrier", "x": 0, "y": 0, "orientation": "h"})
        self.assertIsNone(error)
        _, error = act(state, "alpha", {"type": "place", "ship": "destroyer", "x": 3, "y": 0, "orientation": "h"})
        self.assertEqual(error, "ships cannot overlap")
        _, error = act(state, "alpha", {"type": "place", "ship": "carrier", "x": 5, "y": 5, "orientation": "v"})
        self.assertIsNone(error)
        self.assertEqual(state["boards"]["alpha"]["ships"]["carrier"], {"x": 5, "y": 5, "orientation": "v"})
        self.assertEqual(state["boards"]["bravo"]["ships"], {})

    def test_auto_place_is_complete_and_legal(self):
        random.seed(7)
        for _ in range(25):
            fleet = random_fleet()
            self.assertEqual(set(fleet), set(SHIP_IDS))
            taken = []
            for ship_id, placed in fleet.items():
                cells = ship_cells(ship_id, placed["x"], placed["y"], placed["orientation"])
                self.assertTrue(all(0 <= x < BOARD_SIZE and 0 <= y < BOARD_SIZE for x, y in cells))
                taken.extend(cells)
            self.assertEqual(len(taken), len(set(taken)), "auto placement must not overlap")
        state = fresh_state()
        _, error = act(state, "alpha", {"type": "auto_place"})
        self.assertIsNone(error)
        self.assertEqual(len(state["boards"]["alpha"]["ships"]), TOTAL_SHIPS)

    def test_ready_needs_a_full_fleet_and_both_players(self):
        state = fresh_state()
        _, error = act(state, "alpha", {"type": "ready"})
        self.assertEqual(error, "place every ship before readying")
        for ship_id, placed in FLEET_ALPHA.items():
            act(state, "alpha", {"type": "place", "ship": ship_id, **placed})
        _, error = act(state, "alpha", {"type": "ready"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "setup")
        _, error = act(state, "alpha", {"type": "place", "ship": "carrier", "x": 6, "y": 6, "orientation": "v"})
        self.assertEqual(error, "fleet is already locked")
        _, error = act(state, "bravo", {"type": "fire", "x": 0, "y": 0})
        self.assertEqual(error, "fleets are still being deployed")
        act(state, "bravo", {"type": "auto_place"})
        events, error = act(state, "bravo", {"type": "ready"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "battle")
        self.assertIn(state["current_turn"], state["order"])
        self.assertEqual(state["first_player"], state["current_turn"])
        self.assertEqual(state["round"], 1)
        self.assertEqual(events[-1]["type"], "battleship:battle_start")

    def test_first_player_is_random(self):
        random.seed(3)
        firsts = set()
        for _ in range(30):
            state = deploy(fresh_state())
            firsts.add(state["first_player"])
        self.assertEqual(firsts, {"alpha", "bravo"})


class BattleshipBattleTests(unittest.TestCase):
    def test_fire_rules(self):
        state = deploy(fresh_state())
        shooter = state["current_turn"]
        other = next(pid for pid in state["order"] if pid != shooter)
        _, error = fire(state, other, 0, 0)
        self.assertEqual(error, "not your turn")
        _, error = fire(state, shooter, 10, 0)
        self.assertEqual(error, "invalid target")
        _, error = fire(state, shooter, 0, -1)
        self.assertEqual(error, "invalid target")
        _, error = fire(state, shooter, True, 0)
        self.assertEqual(error, "invalid target")
        _, error = fire(state, shooter, 9, 9)
        self.assertIsNone(error)
        _, error = fire(state, other, 0, 0)
        self.assertIsNone(error)
        _, error = fire(state, shooter, 9, 9)
        self.assertEqual(error, "already fired at this square")

    def test_hit_miss_sink_and_turn_order(self):
        state = deploy(fresh_state())
        state["current_turn"] = "alpha"
        state["first_player"] = "alpha"
        target_fleet = FLEET_BRAVO
        destroyer_cells = ship_cells("destroyer", 7, 5, "h")
        events, error = fire(state, "alpha", 0, 0)  # empty water on Bravo
        self.assertIsNone(error)
        shot = events[0]["payload"]
        self.assertEqual(shot["result"], "miss")
        self.assertIsNone(shot["ship"])
        self.assertEqual(state["current_turn"], "bravo")
        self.assertEqual(state["round"], 1)
        fire(state, "bravo", 9, 9)  # empty water on Alpha
        self.assertEqual(state["round"], 2)
        fire(state, "alpha", *destroyer_cells[0])
        last = state["last_shot"]
        self.assertEqual(last["result"], "hit")
        self.assertIsNone(last["ship"])
        fire(state, "bravo", 8, 9)
        events, _ = fire(state, "alpha", *destroyer_cells[1])
        self.assertEqual(events[0]["payload"]["result"], "hit")
        self.assertEqual(events[0]["payload"]["ship"], "destroyer")
        self.assertEqual(state["shots_fired"]["alpha"], 3)
        self.assertEqual(state["hits_scored"]["alpha"], 2)
        self.assertEqual(len(state["log"]), 5)
        self.assertEqual(len(target_fleet), TOTAL_SHIPS)

    def test_sinking_every_ship_wins_and_bots_auto_confirm(self):
        state = deploy(fresh_state(BOT_PLAYERS))
        state["current_turn"] = "alpha"
        state["first_player"] = "alpha"
        bravo_cells = all_cells(FLEET_BRAVO)
        misses = [(x, y) for y in range(BOARD_SIZE) for x in range(BOARD_SIZE)
                  if (x, y) not in set(bravo_cells)][:20]
        shots = bravo_cells + misses
        random.Random(11).shuffle(shots)
        bravo_shots = [(index % BOARD_SIZE, index // BOARD_SIZE) for index in range(BOARD_SIZE * BOARD_SIZE)]
        turn = 0
        for x, y in shots:
            if state["game_over"]:
                break
            _, error = fire(state, "alpha", x, y)
            self.assertIsNone(error)
            if state["game_over"]:
                break
            bx, by = bravo_shots[turn]
            turn += 1
            _, error = fire(state, "bravo", bx, by)
            self.assertIsNone(error)
        self.assertTrue(state["game_over"], "all Bravo ships should be sunk")
        self.assertEqual(state["winner"], ["alpha"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(state["current_turn"], "")
        self.assertEqual(state["confirmed"], ["bravo"])
        self.assertEqual(legal_actions(state, "alpha"), [{"type": "confirm_end"}])
        self.assertEqual(legal_actions(state, "bravo"), [])
        _, error = fire(state, "alpha", 0, 0)
        self.assertEqual(error, "game over")
        events, error = act(state, "alpha", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertEqual(state["confirmed"], ["bravo", "alpha"])
        self.assertEqual(events[0]["payload"]["confirmed"], ["bravo", "alpha"])
        _, error = act(state, "alpha", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertEqual(state["confirmed"].count("alpha"), 1)


class BattleshipPrivacyTests(unittest.TestCase):
    def test_enemy_ships_are_hidden_during_setup_and_battle(self):
        state = fresh_state()
        for ship_id, placed in FLEET_ALPHA.items():
            act(state, "alpha", {"type": "place", "ship": ship_id, **placed})
        act(state, "bravo", {"type": "auto_place"})
        for viewer in ("alpha", "bravo"):
            view = BattleshipGame.get_public_view(state, viewer)
            self.assertTrue(all(cell["ship"] is None for row in view["enemy"]["cells"] for cell in row))
            self.assertTrue(all(not ship["sunk"] for ship in view["enemy"]["ships"]))
        state = deploy(fresh_state())
        state["current_turn"] = "alpha"
        state["first_player"] = "alpha"
        fire(state, "alpha", 0, 0)
        alpha_view = BattleshipGame.get_public_view(state, "alpha")
        self.assertIsNone(alpha_view["enemy"]["cells"][0][0]["ship"])
        self.assertEqual(alpha_view["enemy"]["cells"][0][0]["shot"], "miss")
        dumped = json.dumps(alpha_view)
        self.assertNotIn('"ships": {"carrier"', dumped)
        self.assertEqual({ship["id"] for ship in alpha_view["own"]["ships"]}, set(SHIP_IDS))
        self.assertTrue(all(ship["placed"] for ship in alpha_view["own"]["ships"]))

    def test_sunk_ships_are_revealed_and_game_over_reveals_all(self):
        state = deploy(fresh_state())
        state["current_turn"] = "alpha"
        state["first_player"] = "alpha"
        for x, y in ship_cells("destroyer", 7, 5, "h"):
            fire(state, "alpha", x, y)
            if not state["game_over"]:
                fire(state, "bravo", 9, 0 if cell_key(9, 0) not in state["boards"]["alpha"]["shots"] else 8)
        view = BattleshipGame.get_public_view(state, "alpha")
        sunk = {ship["id"] for ship in view["enemy"]["ships"] if ship["sunk"]}
        self.assertIn("destroyer", sunk)
        revealed = {cell["ship"] for row in view["enemy"]["cells"] for cell in row if cell["ship"]}
        self.assertEqual(revealed, {"destroyer"})
        state["game_over"] = True
        state["phase"] = "game_over"
        state["winner"] = ["alpha"]
        final = BattleshipGame.get_public_view(state, "alpha")
        revealed = {cell["ship"] for row in final["enemy"]["cells"] for cell in row if cell["ship"]}
        self.assertEqual(revealed, set(SHIP_IDS))

    def test_events_and_bot_actions_do_not_leak_placement(self):
        state = fresh_state()
        events, _ = act(state, "alpha", {"type": "place", "ship": "carrier", "x": 3, "y": 4, "orientation": "v"})
        self.assertEqual(events, [{"type": "battleship:place",
                                   "payload": {"player_id": "alpha", "placed": 1, "ready": False}}])
        events, _ = act(state, "alpha", {"type": "auto_place"})
        self.assertNotIn("x", json.dumps(events))
        self.assertEqual(_public_bot_action({"type": "place", "ship": "carrier", "x": 3, "y": 4, "orientation": "v"}),
                         {"type": "place"})
        self.assertEqual(_public_bot_action({"type": "auto_place"}), {"type": "auto_place"})
        self.assertEqual(_public_bot_action({"type": "fire", "x": 1, "y": 2}), {"type": "fire", "x": 1, "y": 2})

    def test_server_hooks_protect_hidden_state(self):
        hooks = get_server_hooks(get_game("battleship"))
        self.assertTrue(hooks.blocks_save_download)
        self.assertTrue(hooks.blocks_room_load)
        self.assertTrue(hooks.requires_confirmed_end_to_reopen)
        self.assertTrue(hooks.notify_confirmed_end)


class BattleshipAiTests(unittest.TestCase):
    def test_density_targets_the_cells_around_open_hits(self):
        state = deploy(fresh_state())
        state["current_turn"] = "alpha"
        state["first_player"] = "alpha"
        # Two hits on Bravo's battleship (J2, J3) plus a wide spread of misses.
        state["boards"]["bravo"]["shots"][cell_key(9, 1)] = "hit"
        state["boards"]["bravo"]["shots"][cell_key(9, 2)] = "hit"
        for y in range(BOARD_SIZE):
            for x in range(BOARD_SIZE - 1):
                if cell_key(x, y) not in state["boards"]["bravo"]["shots"]:
                    state["boards"]["bravo"]["shots"][cell_key(x, y)] = "miss"
        knowledge = _knowledge(state, "alpha")
        self.assertEqual(knowledge["open_hits"], {cell_key(9, 1), cell_key(9, 2)})
        choice = choose_fire(state, "alpha", "hard")
        self.assertIn((choice["x"], choice["y"]), {(9, 0), (9, 3)})

    def test_ai_never_repeats_a_shot_and_stays_in_bounds(self):
        for level in ("easy", "normal", "hard"):
            random.seed(21)
            state = deploy(fresh_state())
            state["config"]["ai_difficulty"] = level
            fired = {"alpha": set(), "bravo": set()}
            guard = 0
            while not state["game_over"] and guard < 2 * BOARD_SIZE * BOARD_SIZE:
                guard += 1
                shooter = state["current_turn"]
                action = choose_fire(state, shooter, level)
                self.assertIsNotNone(action)
                key = cell_key(action["x"], action["y"])
                self.assertTrue(0 <= action["x"] < BOARD_SIZE and 0 <= action["y"] < BOARD_SIZE)
                self.assertNotIn(key, fired[shooter])
                fired[shooter].add(key)
                _, error = act(state, shooter, action)
                self.assertIsNone(error)
            self.assertTrue(state["game_over"], level)

    def test_bot_move_handles_setup_then_battle(self):
        state = fresh_state(BOT_PLAYERS)
        self.assertEqual(BattleshipGame.bot_move(state, "bravo"), {"type": "auto_place"})
        _, error = act(state, "bravo", {"type": "auto_place"})
        self.assertIsNone(error)
        self.assertEqual(BattleshipGame.bot_move(state, "bravo"), {"type": "ready"})
        act(state, "bravo", {"type": "ready"})
        self.assertIsNone(BattleshipGame.bot_move(state, "bravo"))
        act(state, "alpha", {"type": "auto_place"})
        act(state, "alpha", {"type": "ready"})
        state["current_turn"] = "bravo"
        move = BattleshipGame.bot_move(state, "bravo")
        self.assertEqual(move["type"], "fire")
        self.assertIsNone(BattleshipGame.bot_move(state, "alpha"))

    def test_bot_vs_bot_game_finishes_with_one_winner(self):
        random.seed(99)
        state = fresh_state([
            {"player_id": "alpha", "name": "Alpha", "seat": 0, "is_bot": True},
            {"player_id": "bravo", "name": "Bravo", "seat": 1, "is_bot": True},
        ], {"ai_difficulty": "normal"})
        guard = 0
        while not state["game_over"] and guard < 500:
            guard += 1
            for pid in state["order"]:
                action = BattleshipGame.bot_move(state, pid)
                if action:
                    _, error = act(state, pid, action)
                    self.assertIsNone(error, error)
        self.assertTrue(state["game_over"])
        self.assertEqual(len(state["winner"]), 1)
        self.assertEqual(sum(state["shots_fired"].values()), len(state["log"]))
        result = BattleshipGame.get_public_view(state, "alpha")["result"]
        winner = state["winner"][0]
        loser = next(pid for pid in state["order"] if pid != winner)
        self.assertEqual(result["players"][winner]["ships_sunk"], TOTAL_SHIPS)
        self.assertEqual(result["players"][loser]["ships_lost"], TOTAL_SHIPS)

    def test_serialize_round_trip(self):
        state = deploy(fresh_state())
        restored = BattleshipGame.deserialize(BattleshipGame.serialize(state))
        self.assertEqual(restored, state)
        self.assertIsNot(restored["boards"], state["boards"])


class BattleshipRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.previous_sio, self.previous_data = app.sio, app.DATA_DIR
        self.previous_rooms, self.previous_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        app.sio, app.DATA_DIR = self.previous_sio, self.previous_data
        app.ROOMS.clear()
        app.ROOMS.update(self.previous_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.previous_sessions)
        self.temp.cleanup()

    async def start_room(self):
        await app.on_room_create("alice", {"name": "Alice", "game_type": "battleship"})
        room = app.ROOMS[app.SESSIONS["alice"]["room_id"]]
        await app.on_room_join("bob", {"room_id": room.room_id, "name": "Bob"})
        for player in room.players:
            player.ready = True
        await app.on_room_start("alice", {"config": {"ai_difficulty": "hard"}})
        return room

    async def test_room_flow_and_emitted_view_privacy(self):
        room = await self.start_room()
        self.assertEqual(room.game_state["config"], {"ai_difficulty": "hard"})
        alice_id = app.SESSIONS["alice"]["player_id"]
        bob_id = app.SESSIONS["bob"]["player_id"]
        await app.on_game_action("alice", {"room_id": room.room_id, "action": {"type": "place", "ship": "carrier", "x": 0, "y": 0, "orientation": "h"}})
        app.sio.emits.clear()
        await app._emit_game_state(room)
        for entry in app.sio.emits:
            if entry["event"] != "game:state":
                continue
            view = entry["payload"]["view"]
            self.assertTrue(all(cell["ship"] is None for row in view["enemy"]["cells"] for cell in row))
        for player, sid in ((alice_id, "alice"), (bob_id, "bob")):
            await app.on_game_action(sid, {"room_id": room.room_id, "action": {"type": "auto_place"}})
            await app.on_game_action(sid, {"room_id": room.room_id, "action": {"type": "ready"}})
        self.assertEqual(room.game_state["phase"], "battle")
        shooter = room.game_state["current_turn"]
        sid = "alice" if shooter == alice_id else "bob"
        await app.on_game_action(sid, {"room_id": room.room_id, "action": {"type": "fire", "x": 4, "y": 4}})
        self.assertEqual(len(room.game_state["log"]), 1)
        self.assertNotEqual(room.game_state["current_turn"], shooter)
        # Hidden fleets must not be exportable.
        from fastapi import HTTPException
        room.auto_save = True
        app._save_room_state(room)
        with self.assertRaises(HTTPException) as caught:
            await app.download_room_save(room.room_id)
        self.assertEqual(caught.exception.status_code, 403)
        copy.deepcopy(room.game_state)
