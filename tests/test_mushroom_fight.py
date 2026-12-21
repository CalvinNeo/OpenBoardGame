"""Rules, privacy, bot and room tests for 菇菌奋战 (Mushroom Fight).

Run: python -m unittest tests.test_mushroom_fight
"""
import asyncio
import copy
import dataclasses
import json
import unittest
from tempfile import TemporaryDirectory

import app
from game.mushroom_fight import (
    ACTION_SCHEMA,
    CARDS,
    DECK,
    PLACEMENTS,
    STAGE_FINAL_REVIEW,
    STAGE_GAME_OVER,
    STAGE_PLACING,
    STAGE_ROUND_OVER,
    STAGE_SETUP,
    TOTAL_ROUNDS,
    MushroomFightGame as Game,
    _resolve_round,
    evaluate_hand,
    front_slot,
    pool_slot,
)
from game.server_hooks import get_server_hooks
from tests.test_room_session import DummySio


def make_players(count):
    return [
        {"player_id": f"p{index}", "name": f"Player {index}", "seat": index, "is_bot": False}
        for index in range(count)
    ]


def make_state(count=2, seed=11):
    return Game.init_game({"seed": seed}, make_players(count))


def act(state, player_id, action):
    payload = dict(action)
    payload.setdefault("turn", state["turn"])
    return Game.apply_action(state, player_id, payload)


def submit_all(state):
    for player_id in state["turn_order"]:
        hand = state["players"][player_id]["hand"]
        events, error = act(state, player_id, {"type": "setup", "personal": hand[0], "pool": hand[1]})
        if error:
            raise AssertionError(error)


def play_placing_stage(state):
    """Finish the placing stage with the first legal target each turn."""
    while state["stage"] == STAGE_PLACING:
        player_id = state["active_player"]
        targets = Game.get_public_view(state, player_id)["legal_targets"]
        tokens = state["players"][player_id]["tokens"]
        token = "normal" if tokens["normal"] else "special"
        events, error = act(state, player_id, {"type": "place", "target": targets[0], "token": token})
        if error:
            raise AssertionError(error)


def craft_round(hands, stars=None):
    """A placing-stage state whose showdown hands are fixed in advance.

    `hands` maps each player id to five card ids: the personal card plus the
    four cards that player claims from the next player's front row.
    """
    players = [
        {"player_id": player_id, "name": player_id.upper(), "seat": index, "is_bot": False}
        for index, player_id in enumerate(hands)
    ]
    state = Game.init_game({"seed": 1}, players)
    used = {card for cards in hands.values() for card in cards}
    spare = [card for card in DECK if card not in used]
    for player_id, cards in hands.items():
        player = state["players"][player_id]
        player.update(hand=[], submitted=True, personal=cards[0], front=[], front_claims=[], claimed=[])
        if stars and player_id in stars:
            player["star"] = stars[player_id]
    pids = list(hands)
    for index, player_id in enumerate(pids):
        owner = pids[(index + 1) % len(pids)]
        owner_player = state["players"][owner]
        owner_player["front"] = list(hands[player_id][1:]) + [spare.pop(), spare.pop()]
        owner_player["front_claims"] = [{"by": player_id, "token": "normal"}] * 4 + [None, None]
        state["players"][player_id]["claimed"] = [front_slot(owner, slot) for slot in range(4)]
    state["pool"] = [{"card": spare.pop(), "owner": player_id, "claim": None} for player_id in pids]
    state.update(
        stage=STAGE_PLACING,
        round_order=list(pids),
        turn_index=len(pids) - 1,
        placement=PLACEMENTS - 1,
        active_player=pids[-1],
    )
    return state


class MushroomFightRulesTests(unittest.TestCase):
    def test_deck_is_four_colors_times_eight_numbers(self):
        self.assertEqual(len(DECK), 32)
        self.assertEqual(len(set(DECK)), 32)
        counts = {}
        for card in DECK:
            counts[card[0]] = counts.get(card[0], 0) + 1
        self.assertEqual(set(counts.values()), {8})
        self.assertEqual({CARDS[card]["number"] for card in DECK}, set(range(1, 9)))

    def test_init_deals_eight_distinct_cards_each(self):
        for count in (2, 3, 4):
            state = make_state(count)
            dealt = []
            for player_id in state["turn_order"]:
                hand = state["players"][player_id]["hand"]
                self.assertEqual(len(hand), 8)
                dealt.extend(hand)
            self.assertEqual(len(set(dealt)), 8 * count)
            self.assertEqual(len(state["unused"]), 32 - 8 * count)
            self.assertEqual(state["stage"], STAGE_SETUP)
            self.assertEqual(state["round"], 1)

    def test_init_rejects_bad_player_counts_and_config(self):
        with self.assertRaises(ValueError):
            Game.init_game({}, make_players(1))
        with self.assertRaises(ValueError):
            Game.init_game({}, make_players(5))
        with self.assertRaises(ValueError):
            Game.init_game({"rounds": 9}, make_players(2))
        with self.assertRaises(ValueError):
            Game.init_game({}, [make_players(2)[0], make_players(2)[0]])

    def test_hand_categories_and_tie_keys(self):
        self.assertEqual(evaluate_hand([4, 4, 4, 4, 7]), ("four_kind", 4, 0))
        self.assertEqual(evaluate_hand([6, 6, 6, 3, 3]), ("full_house", 6, 3))
        self.assertEqual(evaluate_hand([4, 5, 6, 7, 8]), ("straight", 8, 0))
        self.assertEqual(evaluate_hand([6, 6, 6, 2, 3]), ("three_kind", 6, 0))
        self.assertEqual(evaluate_hand([5, 5, 2, 2, 8]), ("two_pair", 5, 2))
        self.assertEqual(evaluate_hand([4, 5, 6, 7, 7]), ("four_run", 7, 0))
        self.assertEqual(evaluate_hand([3, 3, 1, 6, 8]), ("one_pair", 3, 0))
        self.assertEqual(evaluate_hand([1, 2, 4, 6, 8]), ("high_card", 8, 0))
        with self.assertRaises(ValueError):
            evaluate_hand([1, 2, 3])

    def test_setup_is_simultaneous_and_sorts_the_front_row(self):
        state = make_state(3)
        for player_id in state["turn_order"]:
            self.assertEqual(Game.get_legal_actions(state, player_id), ["setup"])
        stale_turn = state["turn"] - 1
        hand = state["players"]["p0"]["hand"]
        events, error = Game.apply_action(
            state, "p0", {"type": "setup", "turn": stale_turn, "personal": hand[0], "pool": hand[1]}
        )
        self.assertIsNone(error)
        self.assertEqual(state["stage"], STAGE_SETUP)
        self.assertEqual(Game.get_legal_actions(state, "p0"), [])
        self.assertEqual(state["players"]["p0"]["front"],
                         sorted(state["players"]["p0"]["front"], key=lambda card: CARDS[card]["number"]))
        self.assertNotIn(hand[0], state["players"]["p0"]["front"])
        self.assertNotIn(hand[1], state["players"]["p0"]["front"])
        for player_id in ("p1", "p2"):
            member_hand = state["players"][player_id]["hand"]
            events, error = act(state, player_id,
                                {"type": "setup", "personal": member_hand[0], "pool": member_hand[1]})
            self.assertIsNone(error)
        self.assertEqual(state["stage"], STAGE_PLACING)
        self.assertEqual(len(state["pool"]), 3)
        self.assertEqual(state["active_player"], state["starter"])
        self.assertEqual(state["placement"], 0)

    def test_setup_rejects_bad_picks_and_double_submit(self):
        state = make_state(2)
        hand = state["players"]["p0"]["hand"]
        self.assertIsNotNone(act(state, "p0", {"type": "setup", "personal": hand[0], "pool": hand[0]})[1])
        self.assertIsNotNone(act(state, "p0", {"type": "setup", "personal": hand[0], "pool": "z9"})[1])
        self.assertIsNone(act(state, "p0", {"type": "setup", "personal": hand[0], "pool": hand[1]})[1])
        self.assertIsNotNone(act(state, "p0", {"type": "setup", "personal": hand[2], "pool": hand[3]})[1])

    def test_hidden_cards_do_not_leak_to_other_players(self):
        state = make_state(2)
        view = Game.get_public_view(state, "p1")
        opponent = next(player for player in view["players"] if player["player_id"] == "p0")
        mine = next(player for player in view["players"] if player["player_id"] == "p1")
        self.assertEqual(opponent["hand"], [])
        self.assertEqual(len(mine["hand"]), 8)
        self.assertTrue(all(card["number"] is not None for card in mine["hand"]))
        submit_all(state)
        for viewer in ("p0", "p1"):
            view = Game.get_public_view(state, viewer)
            for player in view["players"]:
                personal = player["personal"]["card"]
                self.assertEqual(personal["number"] is not None, player["player_id"] == viewer)
                for slot in player["front"]:
                    visible = slot["card"]["number"] is not None
                    self.assertEqual(visible, slot["owner"] == viewer)
                    if not visible:
                        self.assertIsNone(slot["card"]["id"])
                    self.assertIn(slot["card"]["color"], {"red", "purple", "yellow", "green"})
            for slot in view["pool"]:
                self.assertEqual(slot["card"]["number"] is not None, slot["owner"] == viewer)

    def test_solid_token_flips_and_hollow_token_hides(self):
        state = make_state(2)
        submit_all(state)
        self.assertEqual(state["active_player"], "p0")
        events, error = act(state, "p0", {"type": "place", "target": front_slot("p1", 1), "token": "normal"})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["tokens"]["normal"], 2)
        for viewer in ("p0", "p1"):
            view = Game.get_public_view(state, viewer)
            slot = next(player for player in view["players"] if player["player_id"] == "p1")["front"][1]
            self.assertTrue(slot["face_up"])
            self.assertIsNotNone(slot["card"]["number"])
            self.assertEqual(slot["claimed_by"], "p0")
        events, error = act(state, "p1", {"type": "place", "target": front_slot("p0", 0), "token": "special"})
        self.assertIsNone(error)
        claimer_view = Game.get_public_view(state, "p1")
        owner_view = Game.get_public_view(state, "p0")
        as_claimer = next(player for player in claimer_view["players"] if player["player_id"] == "p0")["front"][0]
        as_owner = next(player for player in owner_view["players"] if player["player_id"] == "p0")["front"][0]
        self.assertIsNone(as_claimer["card"]["number"])
        self.assertFalse(as_claimer["face_up"])
        self.assertEqual(as_claimer["claimed_by"], "p1")
        self.assertIsNotNone(as_owner["card"]["number"])

    def test_pool_is_only_reachable_on_the_fourth_placement(self):
        state = make_state(2)
        submit_all(state)
        first = Game.get_public_view(state, "p0")["legal_targets"]
        self.assertTrue(first)
        self.assertFalse(any(target.startswith("pool:") for target in first))
        self.assertFalse(any(target.startswith("front:p0:") for target in first))
        self.assertTrue(all(target.startswith("front:p1:") for target in first))
        p1_first = True
        while not (state["placement"] == PLACEMENTS - 1 and state["active_player"] == "p0"):
            player_id = state["active_player"]
            targets = Game.get_public_view(state, player_id)["legal_targets"]
            token = "normal"
            if player_id == "p1" and p1_first:
                token, p1_first = "special", False
            events, error = act(state, player_id, {"type": "place", "target": targets[0], "token": token})
            self.assertIsNone(error)
        fourth = Game.get_public_view(state, "p0")["legal_targets"]
        self.assertIn(pool_slot(0), fourth)
        self.assertIn(pool_slot(1), fourth)
        # p0 has spent all three solid tokens and must use the hollow one now.
        self.assertIsNotNone(act(state, "p0", {"type": "place", "target": pool_slot(0), "token": "normal"})[1])
        events, error = act(state, "p0", {"type": "place", "target": pool_slot(0), "token": "special"})
        self.assertIsNone(error)
        self.assertFalse(state["players"]["p0"]["star"])
        self.assertTrue(state["players"]["p0"]["star_broken"])
        events, error = act(state, "p1", {"type": "place", "target": pool_slot(1), "token": "normal"})
        self.assertIsNone(error)
        self.assertTrue(state["players"]["p1"]["star"])

    def test_stale_turn_is_rejected_in_placing(self):
        state = make_state(2)
        submit_all(state)
        before = copy.deepcopy(state)
        events, error = Game.apply_action(
            state, "p0", {"type": "place", "turn": state["turn"] - 1,
                          "target": front_slot("p1", 0), "token": "normal"}
        )
        self.assertIsNotNone(error)
        self.assertEqual(state, before)

    def test_action_schema_rejects_unknown_fields(self):
        from jsonschema import Draft7Validator

        self.assertTrue(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "next_round", "turn": 3}))
        self.assertFalse(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "next_round", "turn": 3, "x": 1}))
        self.assertFalse(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "place", "turn": 3, "token": "gold"}))

    def test_round_ranking_points_and_star_tiebreak(self):
        state = craft_round(
            {
                "p0": ["r7", "p7", "y7", "g7", "r2"],
                "p1": ["r6", "p6", "y6", "r3", "p3"],
            }
        )
        _resolve_round(state)
        rows = {row["player_id"]: row for row in state["round_result"]["rows"]}
        self.assertEqual(rows["p0"]["category"], "four_kind")
        self.assertEqual(rows["p0"]["place"], 1)
        self.assertEqual(rows["p0"]["points"], 5)
        self.assertEqual(rows["p1"]["category"], "full_house")
        self.assertEqual(rows["p1"]["place"], 2)
        self.assertEqual(rows["p1"]["points"], 2)
        self.assertEqual(state["players"]["p0"]["score"], 5)
        self.assertEqual(state["players"]["p1"]["score"], 2)

        tie = craft_round(
            {
                "p0": ["r4", "p4", "r1", "y6", "g8"],
                "p1": ["y4", "g4", "g1", "y7", "g2"],
            },
            stars={"p0": True, "p1": True},
        )
        _resolve_round(tie)
        rows = {row["player_id"]: row for row in tie["round_result"]["rows"]}
        self.assertEqual(rows["p0"]["place"], 1)
        self.assertEqual(rows["p1"]["place"], 1)
        self.assertTrue(rows["p0"]["tied"])
        self.assertEqual((rows["p0"]["points"], rows["p1"]["points"]), (2, 2))

        star = craft_round(
            {
                "p0": ["r4", "p4", "r1", "y6", "g8"],
                "p1": ["y4", "g4", "g1", "y7", "g2"],
                "p2": ["r8", "p7", "y6", "g5", "r3"],
            },
            stars={"p0": True, "p1": False, "p2": True},
        )
        _resolve_round(star)
        rows = {row["player_id"]: row for row in star["round_result"]["rows"]}
        self.assertEqual((rows["p0"]["place"], rows["p1"]["place"], rows["p2"]["place"]), (1, 2, 3))
        self.assertEqual((rows["p0"]["points"], rows["p1"]["points"], rows["p2"]["points"]), (2, 1, 0))

    def test_a_full_round_gives_everybody_five_cards(self):
        for count in (2, 3, 4):
            state = make_state(count, seed=20 + count)
            submit_all(state)
            play_placing_stage(state)
            self.assertEqual(state["stage"], STAGE_ROUND_OVER)
            for player_id in state["turn_order"]:
                player = state["players"][player_id]
                self.assertEqual(len(player["claimed"]), 4)
                self.assertEqual(player["tokens"], {"normal": 0, "special": 0})
            rows = state["round_result"]["rows"]
            self.assertEqual(len(rows), count)
            for row in rows:
                self.assertEqual(len(row["cards"]), 5)
                expected = evaluate_hand([CARDS[card]["number"] for card in row["cards"]])
                self.assertEqual((row["category"], row["primary"], row["secondary"]), expected)
            self.assertEqual(sorted(row["place"] for row in rows), list(range(1, count + 1)))

    def test_round_pauses_until_everyone_confirms(self):
        state = make_state(3)
        submit_all(state)
        play_placing_stage(state)
        starter = state["starter"]
        order = list(state["turn_order"])
        events, error = act(state, order[0], {"type": "next_round"})
        self.assertIsNone(error)
        self.assertEqual(state["stage"], STAGE_ROUND_OVER)
        self.assertEqual(Game.get_legal_actions(state, order[0]), [])
        self.assertIsNotNone(act(state, order[0], {"type": "next_round"})[1])
        for player_id in order[1:]:
            events, error = act(state, player_id, {"type": "next_round"})
            self.assertIsNone(error)
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["stage"], STAGE_SETUP)
        self.assertNotEqual(state["starter"], starter)
        self.assertEqual(state["ready"], [])
        for player_id in order:
            self.assertEqual(Game.get_legal_actions(state, player_id), ["setup"])

    def test_four_rounds_then_final_review_and_confirm(self):
        for count in (2, 3, 4):
            state = make_state(count, seed=40 + count)
            guard = 0
            while not state["game_over"] and guard < 5000:
                guard += 1
                for player_id in state["turn_order"]:
                    action = Game.bot_move(state, player_id)
                    if action is None:
                        continue
                    events, error = Game.apply_action(state, player_id, action)
                    self.assertIsNone(error, (action, error))
                    break
                else:
                    self.fail("no player had a legal action")
            self.assertTrue(state["game_over"], f"{count} players stalled")
            self.assertEqual(state["stage"], STAGE_GAME_OVER)
            self.assertEqual(len(state["history"]), TOTAL_ROUNDS)
            final = state["final_scores"]
            self.assertEqual(set(final), set(state["turn_order"]))
            for player_id, entry in final.items():
                self.assertEqual(len(entry["rounds"]), TOTAL_ROUNDS)
                self.assertEqual(entry["total"], sum(item["points"] for item in entry["rounds"]))
                self.assertEqual(entry["total"], state["players"][player_id]["score"])
            best = max(entry["total"] for entry in final.values())
            self.assertTrue(state["winners"])
            self.assertTrue(all(final[player_id]["total"] == best for player_id in state["winners"]))

    def test_final_review_needs_every_player_to_confirm(self):
        state = make_state(2)
        guard = 0
        while state["stage"] != STAGE_FINAL_REVIEW and guard < 5000:
            guard += 1
            for player_id in state["turn_order"]:
                action = Game.bot_move(state, player_id)
                if action is not None:
                    self.assertIsNone(Game.apply_action(state, player_id, action)[1])
                    break
        self.assertEqual(state["stage"], STAGE_FINAL_REVIEW)
        self.assertFalse(state["game_over"])
        events, error = act(state, "p0", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        events, error = act(state, "p1", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["stage"], STAGE_GAME_OVER)
        self.assertEqual(Game.get_legal_actions(state, "p0"), [])

    def test_bot_setup_and_placement_are_legal(self):
        state = make_state(4, seed=3)
        action = Game.bot_move(state, "p0")
        hand = state["players"]["p0"]["hand"]
        self.assertEqual(action["type"], "setup")
        self.assertNotEqual(action["personal"], action["pool"])
        self.assertIn(action["personal"], hand)
        self.assertIn(action["pool"], hand)
        self.assertIsNone(Game.bot_move(state, "nobody"))
        submit_all(state)
        player_id = state["active_player"]
        action = Game.bot_move(state, player_id)
        self.assertEqual(action["type"], "place")
        self.assertIn(action["target"], Game.get_public_view(state, player_id)["legal_targets"])
        self.assertIn(action["token"], ("normal", "special"))

    def test_bot_uses_row_order_to_pin_down_a_hidden_card(self):
        state = make_state(2, seed=9)
        p0, p1 = state["players"]["p0"], state["players"]["p1"]
        p0.update(hand=[], submitted=True, personal="r5", pool_card="y8",
                  front=["g1", "g2", "g3", "g4", "g7", "p8"],
                  front_claims=[None] * 6, claimed=[], tokens={"normal": 3, "special": 1})
        p1.update(hand=[], submitted=True, personal="r1", pool_card="p7",
                  front=["r2", "p5", "y5", "g5", "y7", "r8"],
                  front_claims=[None, {"by": "p1", "token": "normal"}, None,
                                {"by": "p1", "token": "normal"}, None, None],
                  claimed=[], tokens={"normal": 3, "special": 1})
        state["pool"] = [{"card": "y8", "owner": "p0", "claim": None},
                         {"card": "p7", "owner": "p1", "claim": None}]
        state.update(stage=STAGE_PLACING, round_order=["p0", "p1"], turn_index=0, placement=0,
                     active_player="p0")
        from game.mushroom_fight import _bot_unseen, _slot_distribution

        unseen = _bot_unseen(state, "p0")
        self.assertEqual(unseen[5], 1)
        # Card 2 sits between two flipped 5s, so it can only be the last 5.
        self.assertEqual(_slot_distribution(state, "p0", front_slot("p1", 2), unseen), [(5, 1.0)])
        self.assertEqual(sorted(number for number, _ in
                                _slot_distribution(state, "p0", front_slot("p1", 4), unseen)),
                         [5, 6, 7, 8])
        action = Game.bot_move(state, "p0")
        self.assertEqual(action["target"], front_slot("p1", 2))

    def test_server_hooks_keep_setup_picks_secret(self):
        hooks = get_server_hooks(type("Definition", (), {"module": Game})())
        public = hooks.bot_action_visibility(
            {"type": "setup", "turn": 4, "personal": "r1", "pool": "r2"}
        )
        self.assertEqual(public, {"type": "setup", "turn": 4})
        placed = hooks.bot_action_visibility(
            {"type": "place", "turn": 5, "target": front_slot("p1", 2), "token": "special"}
        )
        self.assertEqual(placed["target"], front_slot("p1", 2))
        self.assertTrue(hooks.blocks_save_download)
        self.assertTrue(hooks.blocks_room_load)
        self.assertTrue(hooks.requires_confirmed_end_to_reopen)

    def test_serialize_roundtrip(self):
        state = make_state(2)
        submit_all(state)
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(restored, state)
        self.assertEqual(Game.get_public_view(restored, "p0"), Game.get_public_view(state, "p0"))
        with self.assertRaises(ValueError):
            Game.deserialize({"players": {}})


class MushroomFightRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.old_hooks = Game.SERVER_HOOKS
        Game.SERVER_HOOKS = dataclasses.replace(Game.SERVER_HOOKS, bot_delay_ms=0)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        for room in app.ROOMS.values():
            room.status = "game_over"
        for _ in range(400):
            if not any(room.bot_running for room in app.ROOMS.values()):
                break
            await asyncio.sleep(0.01)
        Game.SERVER_HOOKS = self.old_hooks
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    async def make_room(self, count=2, bots=0):
        await app.on_room_create("s0", {"name": "Alice", "game_type": "mushroom_fight", "config": {}})
        room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        for _ in range(bots):
            await app.on_room_add_bot("s0", {})
        for index in range(1, count - bots):
            await app.on_room_join(f"s{index}", {"room_id": room.room_id, "name": f"Guest {index}"})
        for player in room.players:
            player.ready = True
        await app.on_room_start("s0", {})
        return room

    async def test_catalog_entry(self):
        game = next(item for item in await app.api_list_games() if item["game_id"] == "mushroom_fight")
        self.assertEqual((game["name_zh"], game["min_players"], game["max_players"]), ("菇菌奋战", 2, 4))
        self.assertEqual([tag["id"] for tag in game["tags"]], ["filler", "puzzle", "bluffing"])
        self.assertTrue(game["has_strategic_ai"])

    async def test_views_keep_hidden_cards_private_in_a_room(self):
        room = await self.make_room(count=2)
        self.assertEqual(room.status, "in_game")
        view = Game.get_public_view(room.game_state, room.players[0].player_id)
        opponent = next(player for player in view["players"] if not player["is_you"])
        self.assertEqual(opponent["hand"], [])
        self.assertEqual(len(view["players"][0]["hand"]), 8)

    async def test_invalid_action_is_rejected_without_touching_state(self):
        room = await self.make_room(count=2)
        before = copy.deepcopy(room.game_state)
        await app.on_game_action("s0", {"action": {"type": "place", "turn": room.game_state["turn"],
                                                   "target": front_slot(room.players[1].player_id, 0),
                                                   "token": "normal"}})
        self.assertEqual(room.game_state, before)
        self.assertTrue(any(message["event"] == "system:error" for message in app.sio.emits))

    async def test_human_and_bot_finish_a_whole_game(self):
        room = await self.make_room(count=2, bots=1)
        human = room.players[0].player_id
        for _ in range(6000):
            state = room.game_state
            if state.get("game_over"):
                break
            if not room.bot_running:
                action = Game.bot_move(state, human)
                if action is not None:
                    await app.on_game_action("s0", {"action": action})
                    continue
            await asyncio.sleep(0.01)
        self.assertTrue(room.game_state["game_over"])
        self.assertEqual(room.status, "game_over")
        self.assertEqual(len(room.game_state["history"]), TOTAL_ROUNDS)


if __name__ == "__main__":
    unittest.main()
