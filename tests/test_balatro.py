import copy
import json
import random
import tempfile
import unittest
from unittest.mock import AsyncMock, patch

import app
from game import get_game
from game.balatro import ACTION_VALIDATOR, BOSSES, CARDS, HANDS, JOKERS, BalatroGame, evaluate_hand, score_hand


def make_game(config=None):
    return BalatroGame.init_game(config, [{"player_id": "owner", "name": "Calvin", "seat": 0}])


class BalatroTests(unittest.TestCase):
    def setUp(self):
        random_state = random.getstate()
        self.addCleanup(random.setstate, random_state)
        random.seed(211)
        self.state = make_game()

    def act(self, action, state=None):
        events, error = BalatroGame.apply_action(self.state if state is None else state, "owner", action)
        self.assertIsNone(error)
        return events

    def start(self, cards=None):
        self.act({"type": "start_blind"})
        if cards:
            self.state["hand"] = cards
            self.state["deck"] = [card for card in CARDS if card not in cards]

    def test_registration(self):
        definition = get_game("balatro")
        self.assertIs(definition.module, BalatroGame)
        self.assertEqual((definition.min_players, definition.max_players), (1, 1))

    def test_config(self):
        self.assertEqual(self.state["config"], {"deck": "red"})
        for config in ({"deck": "green"}, {"unknown": 1}, [], False):
            with self.subTest(config=config), self.assertRaises(ValueError):
                make_game(config)
        for players in ([], [{"player_id": "owner"}] * 2):
            with self.assertRaises(ValueError):
                BalatroGame.init_game(None, players)

    def test_decks(self):
        for deck in ("red", "blue"):
            state = make_game({"deck": deck})
            self.act({"type": "start_blind"}, state)
            self.assertEqual(state["hands_left"], 4 + (deck == "blue"))
            self.assertEqual(state["discards_left"], 3 + (deck == "red"))
            self.assertEqual(len(state["deck"]), 44)
            self.assertEqual(len(set(state["hand"] + state["deck"])), 52)

    def test_all_poker_hands(self):
        examples = {
            "high_card": ["S14", "H12", "C9", "D7", "S4"],
            "pair": ["S14", "H14", "C9", "D7", "S4"],
            "two_pair": ["S14", "H14", "C9", "D9", "S4"],
            "three_kind": ["S14", "H14", "C14", "D7", "S4"],
            "straight": ["S14", "H2", "C3", "D4", "S5"],
            "flush": ["S14", "S12", "S9", "S7", "S4"],
            "full_house": ["S14", "H14", "C14", "D7", "S7"],
            "four_kind": ["S14", "H14", "C14", "D14", "S4"],
            "straight_flush": ["S14", "S13", "S12", "S11", "S10"],
        }
        for expected, cards in examples.items():
            with self.subTest(expected=expected):
                self.assertEqual(evaluate_hand(cards)["kind"], expected)
        self.assertEqual(evaluate_hand(["S12", "H13", "C14", "D2", "S3"])["kind"], "high_card")
        self.assertEqual(evaluate_hand(["S2", "S3", "S4", "S5"])["kind"], "high_card")

    def test_scoring_cards_only(self):
        result = score_hand(self.state, ["S2", "H2", "C14", "D13", "S9"])
        self.assertEqual(result["score"], 28)
        self.assertEqual(result["scoring_cards"], ["S2", "H2"])
        self.assertEqual(score_hand(self.state, ["S14", "H13"])["score"], 16)

    def test_contained_hands(self):
        result = evaluate_hand(["S4", "H4", "D4", "S9", "H9"])
        self.assertTrue({"pair", "two_pair", "three_kind"} <= set(result["contains"]))

    def test_planet_level_scoring(self):
        self.state["levels"]["pair"] = 2
        result = score_hand(self.state, ["S2", "H2"])
        self.assertEqual((result["chips"], result["mult"], result["score"]), (29, 3, 87))

    def test_independent_joker_order(self):
        self.state["hand"] = ["S2", "C9"]
        self.state["jokers"] = [{"id": "joker", "counter": 0}, {"id": "blackboard", "counter": 0}]
        self.assertEqual(score_hand(self.state, ["S2"])["score"], 105)
        self.state["jokers"].reverse()
        self.assertEqual(score_hand(self.state, ["S2"])["score"], 49)

    def test_each_joker_effect(self):
        self.start(["S2", "H2", "C2", "D9", "S9", "C3", "C4", "C5"])
        for joker_id in JOKERS:
            with self.subTest(joker=joker_id):
                self.state["jokers"] = [{"id": joker_id, "counter": 0}]
                before = copy.deepcopy(self.state)
                result = score_hand(self.state, ["S2", "H2", "C2", "D9", "S9"])
                self.assertGreater(result["score"], 0)
                self.assertEqual(self.state, before)
        self.state["jokers"] = [{"id": "fibonacci", "counter": 0}]
        self.assertEqual(score_hand(self.state, ["S2", "H2"])["mult"], 18)
        self.state["jokers"] = [{"id": "even", "counter": 0}]
        self.assertEqual(score_hand(self.state, ["S2", "H2"])["mult"], 10)
        self.state["jokers"] = [{"id": "odd", "counter": 0}]
        self.assertEqual(score_hand(self.state, ["C3"])["chips"], 39)

    def test_conditional_joker_values(self):
        cases = [
            ("joker", ["S2"], 0, 7, 5),
            ("greedy", ["D2"], 0, 7, 4),
            ("lusty", ["H2"], 0, 7, 4),
            ("wrathful", ["S2"], 0, 7, 4),
            ("gluttonous", ["C2"], 0, 7, 4),
            ("jolly", ["S2", "H2"], 0, 14, 10),
            ("zany", ["S2", "H2", "D2"], 0, 36, 15),
            ("mad", ["S2", "H2", "D3", "C3"], 0, 30, 12),
            ("crazy", ["S2", "H3", "D4", "C5", "S6"], 0, 50, 16),
            ("droll", ["S2", "S4", "S6", "S8", "S10"], 0, 65, 14),
            ("sly", ["S2", "H2"], 0, 64, 2),
            ("wily", ["S2", "H2", "D2"], 0, 136, 3),
            ("clever", ["S2", "H2", "D3", "C3"], 0, 110, 2),
            ("devious", ["S2", "H3", "D4", "C5", "S6"], 0, 150, 4),
            ("crafty", ["S2", "S4", "S6", "S8", "S10"], 0, 145, 4),
            ("half", ["S2"], 0, 7, 21),
            ("banner", ["S2"], 3, 97, 1),
            ("mystic", ["S2"], 0, 7, 16),
            ("abstract", ["S2"], 0, 7, 4),
        ]
        for joker_id, cards, discards, chips, mult in cases:
            with self.subTest(joker=joker_id):
                self.state["jokers"] = [{"id": joker_id, "counter": 0}]
                self.state["discards_left"] = discards
                result = score_hand(self.state, cards)
                self.assertEqual((result["chips"], result["mult"]), (chips, mult))

    def test_card_triggers_before_independent_jokers(self):
        self.state["hand"] = ["S2", "C9"]
        self.state["jokers"] = [{"id": "blackboard", "counter": 0}, {"id": "wrathful", "counter": 0}]
        self.assertEqual(score_hand(self.state, ["S2"])["score"], 84)

    def test_bus_reset_and_increment(self):
        self.start(["S2", "H11", "C2", "D4", "S9", "C3", "C4", "C5"])
        self.state["jokers"] = [{"id": "bus", "counter": 4}]
        self.act({"type": "play", "cards": ["S2", "C2", "H11"]})
        self.assertEqual(self.state["jokers"][0]["counter"], 5)
        self.state["hand"] = ["H11"]
        self.act({"type": "play", "cards": ["H11"]})
        self.assertEqual(self.state["jokers"][0]["counter"], 0)

    def test_invalid_actions_are_atomic(self):
        self.start()
        for action in ({"type": "play", "cards": []}, {"type": "play", "cards": [self.state["hand"][0]] * 2},
                       {"type": "play", "cards": self.state["hand"][:6]}, {"type": "play", "cards": ["S99"]},
                       {"type": "play", "cards": [self.state["deck"][0]]}, {"type": "buy", "slot": 0},
                       {"type": "play"}, {"type": "discard", "cards": [self.state["hand"][0]], "extra": 1}):
            with self.subTest(action=action):
                before = copy.deepcopy(self.state)
                self.assertIsNotNone(BalatroGame.apply_action(self.state, "owner", action)[1])
                self.assertEqual(self.state, before)
        before = copy.deepcopy(self.state)
        self.assertIsNotNone(BalatroGame.apply_action(self.state, "stranger", {"type": "play", "cards": self.state["hand"][:1]})[1])
        self.assertEqual(self.state, before)

    def test_discard_does_not_score_and_no_recycling(self):
        self.start()
        removed = self.state["hand"][:5]
        self.act({"type": "discard", "cards": removed})
        self.assertEqual(len(self.state["hand"]), 8)
        self.assertEqual(self.state["hands_left"], 4)
        self.assertEqual(self.state["discards_left"], 3)
        self.assertEqual(self.state["round_score"], 0)
        self.assertFalse(set(removed) & set(self.state["hand"] + self.state["deck"]))
        self.state["deck"] = []
        self.assertNotIn("discard", BalatroGame.get_legal_actions(self.state, "owner"))

    def test_bosses_and_debuffs(self):
        for boss_id in BOSSES:
            with self.subTest(boss=boss_id):
                state = make_game()
                state.update({"blind": 2, "boss": boss_id})
                self.act({"type": "start_blind"}, state)
                self.assertEqual(state["hands_left"], 1 if boss_id == "needle" else 4)
                self.assertEqual(state["discards_left"], 0 if boss_id == "water" else 4)
                self.assertEqual(len(state["hand"]), 7 if boss_id == "manacle" else 8)
        self.state.update({"blind": 2, "boss": "club", "jokers": [{"id": "gluttonous", "counter": 0}]})
        result = score_hand(self.state, ["C14"])
        self.assertEqual(result["score"], 5)
        self.assertEqual(result["debuffed"], ["C14"])

    def test_psychic_validation_and_preview_privacy(self):
        self.state.update({"blind": 2, "boss": "psychic"})
        self.start()
        before = copy.deepcopy(self.state)
        action = {"type": "play", "cards": self.state["hand"][:1]}
        self.assertIn("error", BalatroGame.preview_action(self.state, "owner", action))
        self.assertIsNotNone(BalatroGame.apply_action(self.state, "owner", action)[1])
        self.assertEqual(self.state, before)
        action["cards"] = self.state["hand"][:5]
        self.assertNotIn("error", BalatroGame.preview_action(self.state, "owner", action))
        self.assertIn("error", BalatroGame.preview_action(self.state, "stranger", action))
        self.assertEqual(self.state, before)

    def test_psychic_deck_exhaustion_ends_run_instead_of_softlocking(self):
        self.state.update({"blind": 2, "boss": "psychic"})
        self.start(["S2", "H3", "C4", "D5", "S7", "H8"])
        self.state["deck"] = ["D9"]
        self.act({"type": "play", "cards": self.state["hand"][:5]})
        self.assertEqual(self.state["phase"], "end_review")
        self.assertFalse(self.state["won"])

    def test_success_pauses_and_payout(self):
        self.start(["S10", "S11", "S12", "S13", "S14", "H2", "H3", "H4"])
        self.state["money"] = 29
        self.act({"type": "play", "cards": self.state["hand"][:5]})
        self.assertEqual(self.state["phase"], "round_review")
        self.assertFalse(self.state["game_over"])
        self.assertEqual(self.state["history"][-1]["payout"], {"blind": 3, "hands": 3, "interest": 5, "total": 11})
        self.assertEqual(self.state["money"], 40)
        self.assertEqual(BalatroGame.get_legal_actions(self.state, "owner"), ["next_round"])

    def test_shop_buy_sell_upgrade_reroll(self):
        self.state.update({"phase": "shop", "money": 30, "shop": [{"kind": "joker", "id": "joker", "cost": 2}, {"kind": "planet", "id": "pair", "cost": 3}]})
        self.act({"type": "buy", "slot": 0})
        self.assertEqual(self.state["jokers"], [{"id": "joker", "counter": 0}])
        self.assertIsNone(self.state["shop"][0])
        self.act({"type": "buy", "slot": 1})
        self.assertEqual(self.state["levels"]["pair"], 2)
        self.act({"type": "reroll"})
        self.assertEqual(self.state["money"], 20)
        self.assertEqual(self.state["reroll_cost"], 6)
        self.assertEqual(len(self.state["shop"]), 3)
        self.assertNotIn("joker", [offer["id"] for offer in self.state["shop"]])
        self.act({"type": "sell", "slot": 0})
        self.assertEqual(self.state["money"], 21)
        self.assertEqual(self.state["jokers"], [])

    def test_shop_rejections_atomic(self):
        self.state.update({"phase": "shop", "money": 0, "shop": [{"kind": "joker", "id": "joker", "cost": 2}]})
        for action in ({"type": "buy", "slot": 0}, {"type": "buy", "slot": 4}, {"type": "reroll"}, {"type": "sell", "slot": 0}):
            before = copy.deepcopy(self.state)
            self.assertIsNotNone(BalatroGame.apply_action(self.state, "owner", action)[1])
            self.assertEqual(self.state, before)
        self.state["money"] = 20
        self.state["jokers"] = [{"id": key, "counter": 0} for key in list(JOKERS)[1:6]]
        before = copy.deepcopy(self.state)
        self.assertIsNotNone(BalatroGame.apply_action(self.state, "owner", {"type": "buy", "slot": 0})[1])
        self.assertEqual(self.state, before)

    def test_joker_reorder(self):
        self.state["jokers"] = [{"id": "joker", "counter": 0}, {"id": "half", "counter": 0}]
        self.act({"type": "move_joker", "slot": 0, "direction": 1})
        self.assertEqual(self.state["jokers"][0]["id"], "half")
        before = copy.deepcopy(self.state)
        self.assertIsNotNone(BalatroGame.apply_action(self.state, "owner", {"type": "move_joker", "slot": 0, "direction": -1})[1])
        self.assertEqual(self.state, before)

    def test_blind_and_ante_progression(self):
        for blind, expected_ante, expected_blind, target in ((0, 1, 1, 450), (1, 1, 2, None), (2, 2, 0, 800)):
            self.state.update({"phase": "shop", "ante": 1, "blind": blind})
            self.act({"type": "leave_shop"})
            self.assertEqual((self.state["ante"], self.state["blind"]), (expected_ante, expected_blind))
            self.assertEqual(self.state["phase"], "blind_select")
            if target:
                self.assertEqual(self.state["target"], target)

    def test_boss_target_multipliers(self):
        for boss, target in (("needle", 300), ("wall", 1200), ("psychic", 600)):
            self.state.update({"phase": "shop", "ante": 1, "blind": 1, "boss": boss})
            self.act({"type": "leave_shop"})
            self.assertEqual(self.state["target"], target)

    def test_final_win_confirmation_and_play_again(self):
        self.state.update({"ante": 8, "blind": 2, "boss": "water"})
        self.start(["S10", "S11", "S12", "S13", "S14", "H2", "H3", "H4"])
        self.state["target"] = 800
        self.act({"type": "play", "cards": self.state["hand"][:5]})
        self.assertEqual(self.state["phase"], "end_review")
        self.assertTrue(self.state["won"])
        self.assertFalse(self.state["game_over"])
        self.assertIsNotNone(BalatroGame.apply_action(self.state, "owner", {"type": "play_again"})[1])
        self.act({"type": "confirm_end"})
        self.assertEqual(self.state["winner"], ["owner"])
        self.assertTrue(self.state["game_over"])
        self.act({"type": "play_again"})
        self.assertEqual(self.state["ante"], 1)
        self.assertEqual(self.state["players"]["owner"]["name"], "Calvin")
        self.assertFalse(self.state["game_over"])

    def test_loss_pauses_before_final_confirmation(self):
        self.start(["S2", "H4", "C6", "D8", "S10", "H12", "C14", "D3"])
        self.state["hands_left"] = 1
        self.act({"type": "play", "cards": ["S2"]})
        self.assertEqual(self.state["phase"], "end_review")
        self.assertFalse(self.state["won"])
        self.assertEqual(self.state["history"][-1]["payout"]["total"], 0)
        self.act({"type": "confirm_end"})
        self.assertEqual(self.state["winner"], [])

    def test_complete_twenty_four_blind_lifecycle(self):
        self.state["levels"]["straight_flush"] = 100
        for index in range(24):
            self.assertEqual((self.state["ante"], self.state["blind"]), (index // 3 + 1, index % 3))
            self.assertEqual(self.state["round_score"], 0)
            self.start(["S10", "S11", "S12", "S13", "S14", "H2", "H3", "H4"])
            self.act({"type": "play", "cards": self.state["hand"][:5]})
            self.assertEqual(self.state["phase"], "end_review" if index == 23 else "round_review")
            self.assertEqual(len(self.state["history"]), index + 1)
            if index < 23:
                self.act({"type": "next_round"})
                self.assertEqual(self.state["reroll_cost"], 5)
                self.act({"type": "leave_shop"})
        self.assertTrue(self.state["won"])
        self.assertFalse(self.state["game_over"])
        self.act({"type": "confirm_end"})
        self.assertTrue(self.state["game_over"])
        self.assertEqual(self.state["winner"], ["owner"])

    def test_public_view_does_not_leak_deck_or_future_bosses(self):
        self.start()
        for viewer in ("owner", "stranger"):
            result = BalatroGame.get_public_view(self.state, viewer)
            self.assertNotIn("deck", result)
            self.assertNotIn("bosses", result)
            self.assertEqual(len(result["hand"]), 8 if viewer == "owner" else 0)
        public = BalatroGame.get_public_view(self.state, "owner")
        public["jokers"].append({"id": "joker"})
        self.assertFalse(self.state["jokers"])

    def test_json_save_load_and_preview_do_not_mutate(self):
        self.start()
        payload = json.loads(json.dumps(BalatroGame.serialize(self.state)))
        restored = BalatroGame.deserialize(payload)
        self.assertEqual(self.state, restored)
        before = copy.deepcopy(self.state)
        BalatroGame.preview_action(self.state, "owner", {"type": "play", "cards": self.state["hand"][:5]})
        self.assertEqual(before, self.state)
        restored["hand"].clear()
        self.assertEqual(len(self.state["hand"]), 8)

    def test_bot_finishes_valid_runs(self):
        state = make_game()
        for _ in range(250):
            if state["game_over"]:
                break
            action = BalatroGame.bot_move(state, "owner")
            self.assertTrue(ACTION_VALIDATOR.is_valid(action), action)
            self.act(action, state)
        self.assertTrue(state["game_over"])
        self.assertIsNone(BalatroGame.bot_move(state, "stranger"))


class BalatroRoomTests(unittest.IsolatedAsyncioTestCase):
    async def test_room_start_preview_action_and_save_load(self):
        room_id, socket_id = "balatro-regression-room", "balatro-regression-socket"
        room = app.Room(room_id=room_id, game_type="balatro", status="lobby", players=[
            app.Player(player_id="owner", name="Calvin", seat=0, ready=True, socket_id=socket_id),
        ])
        with patch.dict(app.ROOMS, {room_id: room}), patch.dict(app.SESSIONS, {socket_id: {"room_id": room_id, "player_id": "owner"}}), \
                patch.object(app.sio, "emit", new_callable=AsyncMock), \
                patch.object(app, "_emit_room_state", new_callable=AsyncMock), \
                patch.object(app, "_emit_room_list_update", new_callable=AsyncMock), \
                patch.object(app, "_emit_game_state", new_callable=AsyncMock), \
                patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            await app.on_room_start(socket_id, {"config": {"deck": "blue"}})
            self.assertEqual(room.game_state["config"]["deck"], "blue")
            self.assertEqual(room.status, "in_game")
            await app.on_game_action(socket_id, {"action": {"type": "start_blind"}})
            cards = room.game_state["hand"][:2]
            before = copy.deepcopy(room.game_state)
            await app.on_game_preview(socket_id, {"request_id": 7, "action": {"type": "play", "cards": cards}})
            self.assertEqual(room.game_state, before)
            await app.on_game_action(socket_id, {"action": {"type": "play", "cards": cards}})
            self.assertEqual(room.game_state["hands_left"], 4)
            self.assertEqual(BalatroGame.deserialize(BalatroGame.serialize(room.game_state)), room.game_state)

    async def test_real_room_save_roundtrip_preserves_private_state(self):
        state = make_game()
        BalatroGame.apply_action(state, "owner", {"type": "start_blind"})
        room = app.Room(room_id="balatro-save-test", game_type="balatro", status="in_game", auto_save=True,
                        state_version=9, game_state=state, players=[
                            app.Player(player_id="owner", name="Calvin", seat=0, socket_id=None, reconnect_token="private-token"),
                        ])
        with tempfile.TemporaryDirectory() as directory, patch.object(app, "DATA_DIR", directory):
            app._save_room_state(room)
            payload = app._load_latest_save(room.room_id)
            self.assertEqual(payload["game_type"], "balatro")
            self.assertEqual(payload["players"][0]["reconnect_token"], "private-token")
            restored = get_game(payload["game_type"]).deserialize(payload["game_state"])
            self.assertEqual(restored["hand"], state["hand"])
            self.assertEqual(restored["deck"], state["deck"])
