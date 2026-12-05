import asyncio
import copy
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from jsonschema import Draft7Validator

from game.flower_fields import (
    ACTION_SCHEMA, CATALOG, SIZE, TILES, FlowerFieldsGame as Game,
    _finish_season, _new_season, _solo_action, bee_options, can_place, garden_view,
    legal_placements, occupied_cells, score_garden, tile_geometry,
)


def players(count: int = 2) -> list:
    names = ["Alice 花园的主人", "Boris", "Celia", "Daria"]
    return [{"player_id": f"gardener-{index}", "name": names[index], "seat": index} for index in range(count)]


def new_game(count: int = 2, seed: int = 11) -> dict:
    with patch("game.flower_fields.random.getrandbits", return_value=seed):
        return Game.init_game({}, players(count))


def empty_gardener() -> dict:
    return {"reserve": 5, "placed": [], "bees": [], "discarded": []}


def act(state: dict, kind: str, player_id: str = None, **fields) -> None:
    actor = player_id or Game.active_player(state)
    events, error = Game.apply_action(state, actor, {"type": kind, "revision": state["revision"], **fields})
    if error:
        raise AssertionError(error)


class FlowerFieldsTests(unittest.TestCase):
    def test_catalog_counts_and_complete_grid_cells(self):
        self.assertEqual(len(CATALOG["tiles"]), 52)
        self.assertEqual(len(CATALOG["small_tiles"]), 12)
        self.assertEqual(len(TILES), 64)
        for tile_id in TILES:
            for rotation in range(4):
                with self.subTest(tile=tile_id, rotation=rotation):
                    geometry = tile_geometry(tile_id, rotation)
                    self.assertEqual(len(geometry["pixels"]), len(geometry["cells"]) * 4)
                    self.assertEqual({pixel[2] for pixel in geometry["pixels"]}, set(range(len(geometry["zones"]))))
                    self.assertTrue(all(not zone["bee_space"] or zone["color"] != "white" for zone in geometry["zones"]))
                    self.assertEqual(geometry, tile_geometry(tile_id, rotation + 4))

    def test_setup_counts_starting_bees_and_validation(self):
        for count, ring in ((2, 8), (3, 12), (4, 16)):
            state = new_game(count)
            self.assertEqual(len(state["ring"]), ring)
            self.assertEqual(len(state["deck"]) + ring, 52)
            self.assertEqual(len(state["small"]), 4)
            self.assertEqual(state["center"], 2)
            self.assertTrue(all(player["reserve"] == 5 for player in state["players"].values()))
        for config in ({"seed": 4}, [], False):
            with self.assertRaises(ValueError):
                Game.init_game(config, players())
        for members in ([], players(1) * 2, [{"player_id": None}], players(4) + [{"player_id": "extra"}]):
            with self.assertRaises(ValueError):
                Game.init_game({}, members)

    def test_first_tile_bottom_then_placed_tile_adjacency(self):
        player = empty_gardener()
        self.assertTrue(can_place(player, "f01", 0, 8, 0))
        self.assertFalse(can_place(player, "f01", 0, 7, 0))
        player["placed"].append({"tile": "f01", "x": 0, "y": 8, "rotation": 0})
        self.assertTrue(can_place(player, "f02", 2, 8, 0))
        self.assertFalse(can_place(player, "f02", 0, 8, 0))
        self.assertFalse(can_place(player, "f02", 2, 7, 0))
        self.assertFalse(can_place(player, "f02", 6, 2, 0))
        self.assertFalse(can_place(player, "f02", 8, 8, 0))
        self.assertTrue(all(can_place(player, "f06", **{"column": placement["x"], "row": placement["y"], "rotation": placement["rotation"]})
                            for placement in legal_placements(player, "f06")))

    def test_market_skip_cost_bees_and_sun_order(self):
        state = new_game()
        actor = Game.active_player(state)
        state["ring"] = [{"tile": tile, "bees": bees} for tile, bees in (("f01", 0), ("f02", 1), ("f03", 3), ("f04", 0))]
        state["players"][actor]["reserve"] = 2
        act(state, "take_tile", tile="f03")
        self.assertEqual(state["players"][actor]["reserve"], 3)
        self.assertEqual(state["pending"], "f03")
        self.assertEqual(state["stage"], "place")
        self.assertEqual(state["ring"], [{"tile": "f04", "bees": 0}, {"tile": "f01", "bees": 1}, {"tile": "f02", "bees": 2}])

    def test_cannot_fund_skip_with_uncollected_target_bees(self):
        state = new_game()
        state["ring"][-1]["bees"] = 100
        actor = Game.active_player(state)
        before = copy.deepcopy(state)
        self.assertIsNotNone(Game.apply_action(state, actor, {"type": "take_tile", "tile": state["ring"][-1]["tile"], "revision": 0})[1])
        self.assertEqual(state, before)

    def test_small_tile_cost_and_exact_split_bee_collection(self):
        state = new_game()
        actor = Game.active_player(state)
        tile = state["small"][0]["tile"]
        act(state, "take_small", slot=0)
        self.assertEqual(state["small"][0], {"tile": None, "bees": 2})
        self.assertEqual(state["players"][actor]["reserve"], 3)
        self.assertEqual(state["pending"], tile)
        placement = legal_placements(state["players"][actor], tile)[0]
        act(state, "place", **placement)
        if state["stage"] == "bonus_bee":
            act(state, "skip")
        next_actor = Game.active_player(state)
        act(state, "take_bees", sources=[0, 1])
        self.assertEqual(state["center"], 1)
        self.assertEqual(state["small"][0]["bees"], 1)
        self.assertEqual(state["players"][next_actor]["reserve"], 7)

    def test_bee_collection_invalid_sources_is_atomic(self):
        state = new_game()
        actor = Game.active_player(state)
        for sources in ([1, 1], [0], [0, 0, 0], [0, True], [5, 0]):
            with self.subTest(sources=sources):
                before = copy.deepcopy(state)
                self.assertIsNotNone(Game.apply_action(state, actor, {"type": "take_bees", "revision": 0, "sources": sources})[1])
                self.assertEqual(before, state)

    def test_zones_not_squares_and_half_square_zones(self):
        player = empty_gardener()
        player["placed"] = [{"tile": "f01", "x": 0, "y": 8, "rotation": 0}]
        player["bees"] = ["f01:0"]
        result = score_garden(player)
        self.assertEqual(result["best"]["red"]["count"], 1)
        self.assertEqual(result["best"]["red"]["points"], 1)
        self.assertEqual(len(occupied_cells(player)), 2)
        player["placed"].append({"tile": "f12", "x": 2, "y": 8, "rotation": 0})
        result = score_garden(player)
        self.assertEqual(result["best"]["red"]["count"], 2)
        geometry = tile_geometry("f12")
        self.assertEqual([len(zone["pixels"]) for zone in geometry["zones"]], [4, 2, 2])

    def test_only_best_area_of_each_color_scores(self):
        player = empty_gardener()
        player["placed"] = [{"tile": "f01", "x": 0, "y": 8, "rotation": 0},
                            {"tile": "f04", "x": 5, "y": 8, "rotation": 0}]
        player["bees"] = ["f01:0", "f04:1"]
        score = score_garden(player)
        red = [area for area in score["areas"] if area["color"] == "red" and area["bees"]]
        self.assertEqual(sorted(area["points"] for area in red), [1, 2])
        self.assertEqual(score["best"]["red"]["points"], 2)
        self.assertEqual(score["total"], sum(area["points"] for area in score["best"].values()) + score["line_points"])

    def test_printed_zones_covered_income_and_complete_lines(self):
        player = empty_gardener()
        before = score_garden(player)
        self.assertEqual((before["hives"], before["webs"], before["income"]), (8, 4, 4))
        player["placed"] = [{"tile": "f40", "x": 0, "y": 8, "rotation": 0}]
        after = score_garden(player)
        self.assertEqual((after["hives"], after["webs"], after["income"]), (9, 3, 6))
        player["placed"] = [{"tile": "f03", "x": 0, "y": 1, "rotation": 0}]
        visible = {zone["id"] for zone in garden_view(player)["zones"]}
        self.assertNotIn("base:0", visible)
        zones = [{"id": "custom", "color": "white", "bee_space": False, "hive": False}]
        garden = {"zones": zones, "pixels": [[column, 0, "custom"] for column in range(18)], "symbols": []}
        score = score_garden(empty_gardener(), garden)
        self.assertEqual(score["rows"], [0])
        self.assertEqual(score["columns"], [])
        self.assertEqual(score["line_points"], 5)
        self.assertEqual(score["best"]["white"]["points"], 1)
        garden["symbols"] = [{"kind": "web"}] * 3
        self.assertEqual(score_garden(empty_gardener(), garden)["income"], 0)

    def test_bee_cost_includes_placed_bee_and_connected_area(self):
        state = new_game()
        actor = Game.active_player(state)
        player = state["players"][actor]
        player["placed"] = [{"tile": "f01", "x": 0, "y": 8, "rotation": 0},
                            {"tile": "f04", "x": 2, "y": 8, "rotation": 0}]
        self.assertEqual({option["cost"] for option in bee_options(player)}, {1})
        act(state, "pollinate", zone="f01:0")
        self.assertEqual(player["reserve"], 4)
        option = next(option for option in bee_options(player) if option["zone"] == "f04:1")
        self.assertEqual(option["cost"], 2)
        state["turn"] = state["order"].index(actor)
        act(state, "pollinate", zone="f04:1")
        self.assertEqual(player["reserve"], 2)
        self.assertEqual(score_garden(player)["best"]["red"]["points"], 6)

    def test_bonus_limited_to_new_tile_and_precedes_season_end(self):
        state = new_game()
        actor = Game.active_player(state)
        state["players"][actor]["placed"] = [{"tile": "f27", "x": 0, "y": 8, "rotation": 0}]
        state["ring"] = [{"tile": "f01", "bees": 0}]
        act(state, "take_tile", tile="f01")
        self.assertEqual(state["stage"], "place")
        act(state, "place", x=2, y=8, rotation=0)
        self.assertEqual(state["stage"], "bonus_bee")
        self.assertFalse(state["history"])
        before = copy.deepcopy(state)
        self.assertIsNotNone(Game.apply_action(state, actor, {"type": "pollinate", "zone": "f27:0", "revision": state["revision"]})[1])
        self.assertEqual(before, state)
        act(state, "skip")
        self.assertEqual(state["stage"], "season_review")
        self.assertEqual(len(state["history"]), 1)

    def test_no_voluntary_discard_and_forced_discard(self):
        state = new_game()
        actor = Game.active_player(state)
        state.update(stage="place", pending="f02")
        self.assertNotIn("discard", Game.get_legal_actions(state, actor))
        player = state["players"][actor]
        player["placed"] = [{"tile": "f01", "x": column, "y": row, "rotation": 0}
                            for row in range(SIZE) for column in range(0, 8, 2)]
        player["placed"] += [{"tile": "f03", "x": 8, "y": row, "rotation": 1} for row in (0, 3, 6)]
        self.assertEqual(len(occupied_cells(player)), 81)
        self.assertEqual(Game.get_legal_actions(state, actor), ["discard"])
        act(state, "discard")
        self.assertEqual(player["discarded"], ["f02"])

    def test_season_confirmation_race_gate_and_next_starter(self):
        state = new_game()
        actor = Game.active_player(state)
        state["ring"] = [{"tile": "f01", "bees": 0}]
        act(state, "take_tile", tile="f01")
        act(state, "place", x=0, y=8, rotation=0)
        act(state, "skip")
        self.assertEqual(state["stage"], "season_review")
        revision = state["revision"]
        for index, member in enumerate(state["order"]):
            self.assertIsNone(Game.apply_action(state, member, {"type": "next_round", "revision": revision})[1])
            if not index:
                self.assertEqual(state["revision"], revision)
                self.assertEqual(Game.get_legal_actions(state, member), [])
        self.assertEqual(state["season"], 2)
        self.assertEqual(Game.active_player(state), state["order"][(state["order"].index(actor) + 1) % 2])
        self.assertEqual(len(state["ring"]), 8)
        self.assertEqual(state["revision"], revision + 1)

    def test_final_no_income_tiebreak_and_all_confirm(self):
        state = new_game()
        state["season"] = 3
        state["players"][state["order"][0]]["reserve"] = 7
        _finish_season(state)
        self.assertEqual(state["winners"], [state["order"][0]])
        self.assertTrue(all(entry["received"] == 0 for entry in state["history"][-1]["income"].values()))
        revision = state["revision"]
        act(state, "confirm_end", state["order"][0])
        self.assertFalse(state["game_over"])
        self.assertEqual(state["revision"], revision)
        act(state, "confirm_end", state["order"][1])
        self.assertTrue(state["game_over"])

    def test_solo_coin_actions_fallback_and_final_tile(self):
        for target, expected_skip in ((1, 0), (2, 1), (3, 2)):
            state = new_game(1)
            state["ring"] = [{"tile": tile, "bees": 0} for tile in ("f01", "f02", "f03", "f04")]
            with patch("game.flower_fields.random.Random") as random_class:
                random_class.return_value.randrange.side_effect = [1] * target + [0] * (3 - target)
                random_class.return_value.getrandbits.return_value = 17
                _solo_action(state)
            self.assertIn(f"f0{expected_skip + 1}", state["discarded"])
            self.assertEqual(state["ring"][-expected_skip:][0]["bees"] if expected_skip else 0, 1 if expected_skip else 0)
        state = new_game(1)
        state["small"] = [{"tile": None, "bees": 0} for unused in range(4)]
        state["ring"] = [{"tile": "f01", "bees": 0}]
        with patch("game.flower_fields.random.Random") as random_class:
            random_class.return_value.randrange.return_value = 0
            random_class.return_value.getrandbits.return_value = 17
            _solo_action(state)
        self.assertEqual(state["stage"], "season_review")
        self.assertEqual(state["ring"], [])
        state = new_game(1)
        with patch("game.flower_fields.random.Random") as random_class:
            random_class.return_value.randrange.return_value = 0
            random_class.return_value.getrandbits.return_value = 17
            _solo_action(state)
        self.assertEqual(state["small"][0], {"tile": None, "bees": 2})
        self.assertEqual(state["solo_pointer"], 1)

    def test_invalid_actions_stale_identity_and_atomic_rejections(self):
        state = new_game()
        actor = Game.active_player(state)
        legal = {"type": "take_tile", "tile": state["ring"][0]["tile"], "revision": 0}
        for action in ({}, {**legal, "extra": 2}, {**legal, "revision": True}, {**legal, "revision": -1},
                       {"type": "place", "revision": 0}, {**legal, "tile": "missing"}, {**legal, "type": "unknown"},
                       {**legal, "revision": 0.0}, {"type": "take_small", "revision": 0, "slot": 0.0},
                       {"type": "take_bees", "revision": 0, "sources": [0, 0.0]}):
            before = copy.deepcopy(state)
            self.assertIsNotNone(Game.apply_action(state, actor, action)[1])
            self.assertEqual(state, before)
        before = copy.deepcopy(state)
        self.assertIsNotNone(Game.apply_action(state, "spectator", legal)[1])
        self.assertEqual(before, state)
        self.assertIsNone(Game.apply_action(state, actor, legal)[1])
        before = copy.deepcopy(state)
        self.assertIsNotNone(Game.apply_action(state, actor, legal)[1])
        self.assertEqual(before, state)
        for fields in ({"x": 0.0, "y": 8, "rotation": 0}, {"x": 0, "y": 8.0, "rotation": 0},
                       {"x": 0, "y": 8, "rotation": 0.0}):
            action = {"type": "place", "revision": state["revision"], **fields}
            self.assertIsNotNone(Game.apply_action(state, actor, action)[1])
            self.assertEqual(state, before)

    def test_solo_wraps_short_circle_and_resets_small_arrow(self):
        for count, removed, remaining_bees in ((1, "f01", []), (2, "f01", [1])):
            state = new_game(1)
            state["ring"] = [{"tile": tile, "bees": 0} for tile in ("f01", "f02")[:count]]
            with patch("game.flower_fields.random.Random") as random_class:
                random_class.return_value.randrange.return_value = 1
                random_class.return_value.getrandbits.return_value = 17
                _solo_action(state)
            self.assertIn(removed, state["discarded"])
            self.assertEqual([entry["bees"] for entry in state["ring"]], remaining_bees)
        state = new_game(1)
        state["solo_pointer"] = 3
        state["season"] = 2
        _new_season(state)
        self.assertEqual(state["solo_pointer"], 0)

    def test_equal_points_and_reserves_share_victory(self):
        state = new_game(4)
        state["season"] = 3
        _finish_season(state)
        self.assertEqual(state["winners"], state["order"])
        for member in state["order"]:
            act(state, "confirm_end", member)
        self.assertTrue(state["game_over"])

    def test_public_view_privacy_detachment_and_json_save(self):
        state = new_game()
        actor = Game.active_player(state)
        act(state, "take_tile", tile=state["ring"][0]["tile"])
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(state, restored)
        view = Game.get_public_view(state, actor)
        self.assertTrue(view["placements"])
        for hidden in ("deck", "small_deck", "random_state", "player_meta"):
            self.assertNotIn(hidden, view)
        watcher = Game.get_public_view(state, "spectator")
        self.assertEqual(watcher["legal_actions"], [])
        self.assertEqual(watcher["placements"], [])
        before = copy.deepcopy(state)
        view["ring"][0]["tile_data"]["zones"][0]["color"] = "changed"
        view["players"][0]["garden"]["pixels"].clear()
        self.assertEqual(before, state)
        action = Game.bot_move(state, actor)
        self.assertIsNone(Game.apply_action(state, actor, action)[1])
        self.assertIsNone(Game.apply_action(restored, actor, action)[1])
        self.assertEqual(state, restored)

    def test_bots_finish_all_player_counts_without_peeking_or_mutation(self):
        for count in (1, 2, 3, 4):
            for seed in (7, 23):
                with self.subTest(count=count, seed=seed):
                    state = new_game(count, seed)
                    for decision in range(650):
                        if state["game_over"]:
                            break
                        actor = Game.active_player(state) or next(member for member in state["order"] if Game.get_legal_actions(state, member))
                        before = copy.deepcopy(state)
                        action = Game.bot_move(state, actor)
                        self.assertEqual(state, before)
                        self.assertTrue(Draft7Validator(ACTION_SCHEMA).is_valid(action), action)
                        shuffled = copy.deepcopy(state)
                        shuffled["deck"].reverse()
                        shuffled["small_deck"].reverse()
                        self.assertEqual(Game.bot_move(shuffled, actor), action)
                        self.assertIsNone(Game.apply_action(state, actor, action)[1], action)
                        self.assertTrue(all(player["reserve"] >= 0 for player in state["players"].values()))
                    self.assertTrue(state["game_over"])
                    self.assertEqual(len(state["history"]), 3)
                    self.assertEqual(set(state["ready"]), set(state["order"]))
                    self.assertTrue(state["winners"])
                    if count == 1:
                        self.assertIsNotNone(state["solo_level"])


class FlowerFieldsRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import app
        from tests.test_room_session import DummySio
        self.app = app
        self.storage = TemporaryDirectory()
        self.previous_rooms = dict(app.ROOMS)
        self.previous_sessions = dict(app.SESSIONS)
        self.previous_sio, self.previous_data = app.sio, app.DATA_DIR
        app.sio, app.DATA_DIR = DummySio(), self.storage.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        self.app.ROOMS.clear()
        self.app.ROOMS.update(self.previous_rooms)
        self.app.SESSIONS.clear()
        self.app.SESSIONS.update(self.previous_sessions)
        self.app.sio, self.app.DATA_DIR = self.previous_sio, self.previous_data
        self.storage.cleanup()

    async def test_room_create_start_action_reconnect_save_and_reopen_gate(self):
        app = self.app
        await app.on_room_create("alice-sid", {"name": "Alice", "game_type": "flower_fields"})
        room = app.ROOMS[app.SESSIONS["alice-sid"]["room_id"]]
        await app.on_room_join("boris-sid", {"name": "Boris", "room_id": room.room_id})
        for member in room.players:
            await app.on_room_ready(member.socket_id, {"ready": True})
        await app.on_room_start("alice-sid", {})
        self.assertEqual(room.status, "in_game")
        actor = Game.active_player(room.game_state)
        member = next(member for member in room.players if member.player_id == actor)
        await app.on_game_action(member.socket_id, {"action": {"type": "take_tile", "tile": room.game_state["ring"][0]["tile"], "revision": 0}})
        self.assertEqual(room.game_state["stage"], "place")
        await app.on_room_reconnect("new-sid", {"room_id": room.room_id, "player_id": member.player_id, "reconnect_token": member.reconnect_token})
        self.assertEqual(app.SESSIONS["new-sid"]["player_id"], member.player_id)
        payloads = [entry["payload"] for entry in app.sio.emits if entry["event"] == "game:state" and entry["to"] == "new-sid"]
        self.assertEqual(payloads[-1]["view"]["stage"], "place")
        self.assertTrue(payloads[-1]["view"]["placements"])
        room.auto_save = True
        app._save_room_state(room)
        saves = list(Path(self.storage.name).rglob("*.save"))
        self.assertTrue(saves)
        saved = json.loads(saves[-1].read_text())
        self.assertEqual(saved["game_type"], "flower_fields")
        self.assertEqual(saved["game_state"], room.game_state)
        before = copy.deepcopy(room.game_state)
        await app.on_room_reopen("new-sid", {})
        self.assertEqual(before, room.game_state)
        self.assertTrue(any("confirm" in str(entry["payload"]) for entry in app.sio.emits if entry["event"] == "system:error"))

    async def test_saved_pending_game_recovers_only_for_original_seat(self):
        app = self.app
        await app.on_room_create("solo-sid", {"name": "Alice", "game_type": "flower_fields"})
        room = app.ROOMS[app.SESSIONS["solo-sid"]["room_id"]]
        await app.on_room_ready("solo-sid", {"ready": True})
        await app.on_room_start("solo-sid", {})
        await app.on_game_action("solo-sid", {"action": {
            "type": "take_tile", "tile": room.game_state["ring"][0]["tile"], "revision": 0,
        }})
        room.auto_save = True
        app._save_room_state(room)
        credentials = {"room_id": room.room_id, "player_id": room.players[0].player_id,
                       "reconnect_token": room.players[0].reconnect_token}
        before = copy.deepcopy(room.game_state)
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_reconnect("intruder", {**credentials, "reconnect_token": "wrong"})
        self.assertNotIn(room.room_id, app.ROOMS)
        self.assertNotIn("intruder", app.SESSIONS)
        await app.on_room_load("intruder", {"source_room_id": room.room_id})
        self.assertTrue(any(entry["event"] == "room:load_result" and not entry["payload"]["ok"]
                            for entry in app.sio.emits))
        with self.assertRaises(app.HTTPException) as denied:
            await app.download_room_save(room.room_id)
        self.assertEqual(denied.exception.status_code, 403)
        await app.on_room_reconnect("restored-sid", credentials)
        self.assertEqual(app.ROOMS[room.room_id].game_state, before)
        self.assertEqual(app.SESSIONS["restored-sid"]["player_id"], credentials["player_id"])
        self.assertEqual(app.ROOMS[room.room_id].status, "in_game")

    def test_save_roundtrip_preserves_bonus_and_partial_reviews(self):
        state = new_game()
        for stage in ("place", "bonus_bee", "season_review", "final_review", "game_over"):
            with self.subTest(stage=stage):
                state.update(stage=stage, pending="f01" if stage == "place" else None,
                             bonus_tile="f01" if stage == "bonus_bee" else None,
                             ready=state["order"][:1], game_over=stage == "game_over")
                restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
                self.assertEqual(restored, state)
                self.assertEqual(Game.get_public_view(restored, state["order"][0]),
                                 Game.get_public_view(state, state["order"][0]))

    async def test_last_bot_confirmation_updates_room_then_reopens(self):
        app = self.app
        await app.on_room_create("human-sid", {"name": "Alice", "game_type": "flower_fields"})
        room = app.ROOMS[app.SESSIONS["human-sid"]["room_id"]]
        human = room.players[0]
        robot = app.Player("flower-bot", "Garden bot", 1, None, is_bot=True)
        room.players.append(robot)
        room.game_state = Game.init_game({}, [
            {"player_id": member.player_id, "name": member.name, "seat": member.seat, "is_bot": member.is_bot}
            for member in room.players
        ])
        room.status = "in_game"
        room.game_state["season"] = 3
        _finish_season(room.game_state)
        act(room.game_state, "confirm_end", human.player_id)
        await app._maybe_run_bots(room)
        for unused in range(100):
            if not room.bot_running:
                break
            await asyncio.sleep(.01)
        self.assertFalse(room.bot_running)
        self.assertTrue(room.game_state["game_over"])
        self.assertEqual(room.status, "game_over")
        self.assertTrue(any(entry["event"] == "room:state" and entry["payload"]["status"] == "game_over"
                            for entry in app.sio.emits))
        with patch.object(app, "_maybe_run_bots", new_callable=unittest.mock.AsyncMock):
            await app.on_room_reopen("human-sid", {})
        replacement_id = app.SESSIONS["human-sid"]["room_id"]
        self.assertNotEqual(replacement_id, room.room_id)
        replacement = app.ROOMS[replacement_id]
        self.assertEqual(replacement.game_type, "flower_fields")
        self.assertEqual(replacement.status, "in_game")
        self.assertEqual(replacement.players[0].player_id, human.player_id)
        self.assertEqual(replacement.players[0].reconnect_token, human.reconnect_token)


if __name__ == "__main__":
    unittest.main()
