import copy
import json
import time
import unittest

from jsonschema import Draft7Validator

import game.dead_mans_draw_ai as ai
from game import dead_mans_draw as dmd
from game.dead_mans_draw import ACTION_SCHEMA, CARDS, DeadMansDrawGame as Game, SUIT_IDS, _finish
from game.registry import get_game


NAMES = ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye"]


def players(count=3):
    return [{"player_id": f"player-{index}", "name": NAMES[index], "seat": index, "is_bot": True} for index in range(count)]


def card(suit, value):
    return next(card_id for card_id, entry in CARDS.items() if entry["suit"] == suit and entry["value"] == value)


def move(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(f"{kind} failed: {error}")
    return events


def fresh(seed=5, count=3):
    return Game.init_game({"seed": seed}, players(count))


def set_turn(state, river=(), deck=(), phase="draw"):
    """Stage a turn. The last deck entry is the top card, matching _apply."""
    state["phase"] = phase
    state["river"] = [{"card": card_id, "protected": False} for card_id in river]
    state["deck"] = list(deck)
    state["kraken_needed"] = 0
    state["oracle_card"] = None
    state["map_options"] = []


def total_cards(state):
    total = len(state["deck"]) + len(state["discard"]) + len(state["map_options"]) + len(state["river"])
    for player in state["players"].values():
        total += sum(len(stack) for stack in player["bank"].values())
    return total


class DeadMansDrawGameTests(unittest.TestCase):
    def test_registered_and_seeded_setup(self):
        self.assertIs(get_game(Game.game_id).module, Game)
        for count in range(Game.min_players, Game.max_players + 1):
            state = Game.init_game({"seed": 17}, players(count))
            self.assertEqual(state, Game.init_game({"seed": 17}, players(count)))
            self.assertEqual(len(state["players"]), count)
            self.assertEqual(state["turn_order"], [player["player_id"] for player in players(count)])
            self.assertEqual(state["active_player"], "player-0")
            self.assertEqual(state["phase"], "draw")
        for config in ({"seed": True}, {"unknown": 1}, {"seed": "x"}):
            with self.assertRaises(ValueError):
                Game.init_game(config, players())
        with self.assertRaises(ValueError):
            Game.init_game({}, players(2)[:1] * 2)
        with self.assertRaises(ValueError):
            Game.init_game({}, players(1))

    def test_setup_uses_lowest_cards_as_discard(self):
        state = fresh()
        self.assertEqual(len(CARDS), 60)
        self.assertEqual(len(state["deck"]), 50)
        self.assertEqual(len(state["discard"]), 10)
        self.assertEqual(sorted(dmd._suit(card_id) for card_id in state["discard"]), sorted(SUIT_IDS))
        for card_id in state["discard"]:
            self.assertEqual(dmd._value(card_id), 4 if dmd._suit(card_id) == "mermaid" else 2)
        self.assertEqual(len(set(state["deck"]) | set(state["discard"])), 60)

    def test_card_ids_follow_the_catalog_layout(self):
        """The browser maps card ids through catalog order, so keep it stable."""
        for index, suit in enumerate(SUIT_IDS):
            for offset in range(6):
                card_id = index * 6 + offset
                self.assertEqual(dmd._suit(card_id), suit)
                self.assertEqual(dmd._value(card_id), (4 if suit == "mermaid" else 2) + offset)
        view = Game.get_public_view(fresh(), "player-0")
        self.assertEqual([suit["id"] for suit in view["catalog"]["suits"]], SUIT_IDS)
        self.assertEqual(sum(view["deck_suits"].values()), view["deck_count"])

    def test_rejections_are_atomic_and_stale(self):
        state = fresh(seed=7)
        actor = state["active_player"]
        valid = Game.bot_move(state, actor)
        self.assertEqual(valid["type"], "draw")
        for action in ({}, {"type": "no", "step": 0}, dict(valid, step=-1), dict(valid, unexpected=True),
                       dict(valid, step=True), {"type": "bank", "step": 0}):
            before = copy.deepcopy(state)
            self.assertIsNotNone(Game.apply_action(state, actor, action)[1])
            self.assertEqual(before, state)
        self.assertIsNotNone(Game.apply_action(state, "outsider", valid)[1])
        self.assertIsNone(Game.apply_action(state, actor, valid)[1])
        before = copy.deepcopy(state)
        self.assertIsNotNone(Game.apply_action(state, actor, valid)[1])
        self.assertEqual(before, state)

    def test_save_round_trip_and_detached_views(self):
        state = fresh(seed=9)
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(json.dumps(restored, sort_keys=True), json.dumps(state, sort_keys=True))
        before = copy.deepcopy(state)
        public = Game.get_public_view(state, "player-0")
        public["players"][0]["name"] = "changed"
        public["river"].append({"card": 0, "protected": False})
        self.assertEqual(before, state)
        actor = state["active_player"]
        action = Game.bot_move(state, actor)
        self.assertIsNone(Game.apply_action(state, actor, action)[1])
        self.assertIsNone(Game.apply_action(restored, actor, action)[1])
        self.assertEqual(json.dumps(restored, sort_keys=True), json.dumps(state, sort_keys=True))

    def test_bust_discards_river_and_ends_turn(self):
        state = fresh()
        set_turn(state, river=[card("mermaid", 6)],
                 deck=[card("cannon", 2), card("anchor", 4), card("mermaid", 9)])
        expected = total_cards(state)
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "draw")
        self.assertEqual(state["active_player"], "player-1")
        self.assertEqual(state["river"], [])
        self.assertEqual(state["players"]["player-0"]["bank"], {})
        self.assertIn(card("mermaid", 9), state["discard"])
        self.assertIn(card("mermaid", 6), state["discard"])
        self.assertEqual(state["log"][-1]["kind"], "bust")
        self.assertEqual(total_cards(state), expected)

    def test_anchor_protects_only_earlier_cards(self):
        state = fresh()
        set_turn(state, river=[card("mermaid", 6), card("cannon", 5)],
                 deck=[card("cannon", 2), card("mermaid", 9), card("anchor", 3)])
        expected = total_cards(state)
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "decide")
        self.assertEqual([entry["protected"] for entry in state["river"]], [True, True, False])
        move(state, "player-0", "draw")
        bank = state["players"]["player-0"]["bank"]
        self.assertEqual(sorted(bank), ["cannon", "mermaid"])
        self.assertEqual(state["discard"][-2:], [card("anchor", 3), card("mermaid", 9)])
        self.assertEqual(state["active_player"], "player-1")
        self.assertEqual(total_cards(state), expected)

    def test_bank_sorts_stacks_and_scores_tops(self):
        state = fresh()
        set_turn(state, river=[card("anchor", 7), card("mermaid", 4)], deck=[card("cannon", 2)], phase="decide")
        state["players"]["player-0"]["bank"] = {"anchor": [card("anchor", 5), card("anchor", 2)]}
        move(state, "player-0", "bank")
        bank = state["players"]["player-0"]["bank"]
        self.assertEqual(bank["anchor"], [card("anchor", 7), card("anchor", 5), card("anchor", 2)])
        self.assertEqual(bank["mermaid"], [card("mermaid", 4)])
        self.assertEqual(dmd._score(bank), 11)
        self.assertEqual(state["river"], [])
        self.assertEqual(state["phase"], "draw")
        self.assertEqual(state["active_player"], "player-1")

    def test_key_and_chest_bonus_matches_collected_cards(self):
        state = fresh()
        set_turn(state, river=[card("key", 5), card("chest", 6), card("anchor", 7)],
                 deck=[card("cannon", 2)], phase="decide")
        state["discard"] = [card("sword", 2), card("map", 3), card("hook", 4), card("cannon", 5)]
        expected = total_cards(state)
        move(state, "player-0", "bank")
        bank = state["players"]["player-0"]["bank"]
        self.assertEqual(len(state["discard"]), 1)
        self.assertEqual(dmd._card_count(bank), 6)
        self.assertEqual(len(state["log"][-1]["bonus"]), 3)
        self.assertEqual(total_cards(state), expected)

    def test_key_or_chest_alone_gives_no_bonus(self):
        state = fresh()
        set_turn(state, river=[card("key", 5)], deck=[card("cannon", 2)], phase="decide")
        state["discard"] = [card("sword", 2), card("map", 3)]
        move(state, "player-0", "bank")
        self.assertEqual(len(state["discard"]), 2)
        self.assertEqual(dmd._card_count(state["players"]["player-0"]["bank"]), 1)

    def test_map_reveals_three_and_returns_the_rest(self):
        state = fresh()
        set_turn(state, deck=[card("mermaid", 9), card("map", 5)])
        state["discard"] = [card("sword", 2), card("anchor", 3), card("hook", 4), card("cannon", 5)]
        expected = total_cards(state)
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "map")
        self.assertEqual(len(state["map_options"]), 3)
        self.assertEqual(len(state["discard"]), 1)
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["map_pick"])
        self.assertEqual(Game.get_options(state, "player-0"), {"cards": state["map_options"]})
        move(state, "player-0", "map_pick", card=card("anchor", 3))
        self.assertEqual(len(state["discard"]), 3)
        self.assertEqual(state["river"][-1]["card"], card("anchor", 3))
        self.assertEqual(state["phase"], "decide")
        self.assertEqual(total_cards(state), expected)

    def test_map_must_be_played_even_when_it_busts(self):
        state = fresh()
        set_turn(state, deck=[card("mermaid", 9), card("map", 5)])
        state["discard"] = [card("map", 6)]
        expected = total_cards(state)
        move(state, "player-0", "draw")
        self.assertEqual(state["map_options"], [card("map", 6)])
        move(state, "player-0", "map_pick", card=card("map", 6))
        self.assertEqual(state["active_player"], "player-1")
        self.assertEqual(state["log"][-1]["kind"], "bust")
        self.assertEqual(total_cards(state), expected)

    def test_map_is_nullified_without_discard(self):
        state = fresh()
        set_turn(state, deck=[card("mermaid", 9), card("map", 5)])
        state["discard"] = []
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "decide")
        self.assertEqual(state["map_options"], [])

    def test_hook_must_play_and_activates_the_hooked_ability(self):
        state = fresh()
        set_turn(state, deck=[card("anchor", 2), card("hook", 5)])
        state["players"]["player-0"]["bank"] = {"sword": [card("sword", 6)]}
        state["players"]["player-1"]["bank"] = {"mermaid": [card("mermaid", 9)]}
        expected = total_cards(state)
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "hook")
        self.assertEqual(Game.get_options(state, "player-0"), {"suits": ["sword"]})
        self.assertIsNotNone(Game.apply_action(state, "player-0", {"type": "hook_pick", "step": state["step"],
                                                                   "suit": "anchor"})[1])
        move(state, "player-0", "hook_pick", suit="sword")
        self.assertEqual(state["phase"], "sword")
        self.assertEqual(state["players"]["player-0"]["bank"], {})
        move(state, "player-0", "sword_pick", target="player-1", suit="mermaid")
        self.assertEqual([entry["card"] for entry in state["river"]],
                         [card("hook", 5), card("sword", 6), card("mermaid", 9)])
        self.assertEqual(state["players"]["player-1"]["bank"], {})
        self.assertEqual(state["phase"], "decide")
        self.assertEqual(total_cards(state), expected)

    def test_hook_is_nullified_without_a_bank(self):
        state = fresh()
        set_turn(state, deck=[card("anchor", 2), card("hook", 5)])
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "decide")

    def test_sword_only_steals_suits_missing_from_own_bank(self):
        state = fresh()
        set_turn(state, deck=[card("cannon", 2), card("sword", 5)])
        state["players"]["player-0"]["bank"] = {"anchor": [card("anchor", 4)]}
        state["players"]["player-1"]["bank"] = {"anchor": [card("anchor", 7)], "mermaid": [card("mermaid", 8)]}
        expected = total_cards(state)
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "sword")
        self.assertEqual(Game.get_options(state, "player-0")["targets"], [{"target": "player-1", "suit": "mermaid"}])
        self.assertIsNotNone(Game.apply_action(state, "player-0", {"type": "sword_pick", "step": state["step"],
                                                                   "target": "player-1", "suit": "anchor"})[1])
        move(state, "player-0", "sword_pick", target="player-1", suit="mermaid")
        self.assertEqual(state["players"]["player-1"]["bank"], {"anchor": [card("anchor", 7)]})
        self.assertEqual(state["river"][-1]["card"], card("mermaid", 8))
        self.assertEqual(state["phase"], "decide")
        self.assertEqual(total_cards(state), expected)

    def test_cannon_discards_the_opponent_top_card(self):
        state = fresh()
        set_turn(state, deck=[card("mermaid", 9), card("cannon", 5)])
        state["players"]["player-1"]["bank"] = {"anchor": [card("anchor", 7), card("anchor", 3)]}
        expected = total_cards(state)
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "cannon")
        move(state, "player-0", "cannon_pick", target="player-1", suit="anchor")
        self.assertEqual(state["players"]["player-1"]["bank"], {"anchor": [card("anchor", 3)]})
        self.assertEqual(state["discard"][-1], card("anchor", 7))
        self.assertEqual(state["phase"], "decide")
        self.assertEqual(total_cards(state), expected)

    def test_cannon_is_nullified_without_opponent_cards(self):
        state = fresh()
        set_turn(state, deck=[card("mermaid", 9), card("cannon", 5)])
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "decide")

    def test_oracle_peek_is_private_and_can_decline(self):
        state = fresh()
        set_turn(state, deck=[card("mermaid", 9), card("anchor", 2), card("oracle", 5)])
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "oracle")
        self.assertEqual(Game.get_public_view(state, "player-0")["oracle_card"], card("anchor", 2))
        self.assertIsNone(Game.get_public_view(state, "player-1")["oracle_card"])
        self.assertTrue(Game.get_public_view(state, "player-1")["oracle_pending"])
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["oracle_play", "oracle_bank"])
        move(state, "player-0", "oracle_bank")
        self.assertEqual(len(state["deck"]), 2)
        self.assertEqual(state["players"]["player-0"]["bank"], {"oracle": [card("oracle", 5)]})
        self.assertEqual(state["active_player"], "player-1")

    def test_oracle_play_uses_the_peeked_card(self):
        state = fresh()
        set_turn(state, deck=[card("mermaid", 9), card("anchor", 2), card("oracle", 5)])
        move(state, "player-0", "draw")
        move(state, "player-0", "oracle_play")
        self.assertEqual([entry["card"] for entry in state["river"]], [card("oracle", 5), card("anchor", 2)])
        self.assertIsNone(state["oracle_card"])
        self.assertEqual(state["phase"], "decide")

    def test_oracle_is_nullified_on_an_empty_deck(self):
        state = fresh()
        set_turn(state, deck=[card("oracle", 5)])
        move(state, "player-0", "draw")
        self.assertEqual(state["deck"], [])
        self.assertEqual(state["phase"], "decide")
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["bank"])

    def test_oracle_cannot_decline_while_a_kraken_is_pending(self):
        state = fresh()
        set_turn(state, river=[card("kraken", 4)], deck=[card("anchor", 2), card("oracle", 5)])
        state["kraken_needed"] = 2
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "oracle")
        self.assertEqual(state["kraken_needed"], 1)
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["oracle_play"])

    def test_kraken_forces_two_more_cards(self):
        state = fresh()
        set_turn(state, deck=[card("anchor", 2), card("mermaid", 9), card("cannon", 3), card("kraken", 5)])
        move(state, "player-0", "draw")
        self.assertEqual(state["kraken_needed"], 2)
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["draw"])
        move(state, "player-0", "draw")
        self.assertEqual(state["kraken_needed"], 1)
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["draw"])
        move(state, "player-0", "draw")
        self.assertEqual(state["kraken_needed"], 0)
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["draw", "bank"])

    def test_kraken_counts_cards_added_by_abilities(self):
        state = fresh()
        set_turn(state, deck=[card("mermaid", 9), card("hook", 2), card("kraken", 5)])
        state["players"]["player-0"]["bank"] = {"anchor": [card("anchor", 4)]}
        move(state, "player-0", "draw")
        self.assertEqual(state["kraken_needed"], 2)
        move(state, "player-0", "draw")
        self.assertEqual(state["phase"], "hook")
        self.assertEqual(state["kraken_needed"], 1)
        move(state, "player-0", "hook_pick", suit="anchor")
        self.assertEqual(state["kraken_needed"], 0)
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["draw", "bank"])

    def test_kraken_requirement_is_waived_without_a_deck(self):
        state = fresh()
        set_turn(state, river=[card("kraken", 5)], deck=[], phase="decide")
        state["kraken_needed"] = 2
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["bank"])

    def test_game_ends_after_the_last_card_turn_and_needs_all_confirmations(self):
        state = fresh()
        set_turn(state, river=[card("anchor", 5)], deck=[card("mermaid", 9)], phase="decide")
        move(state, "player-0", "draw")
        self.assertEqual(state["deck"], [])
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["bank"])
        move(state, "player-0", "bank")
        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])
        self.assertEqual(state["winners"], ["player-0"])
        self.assertEqual(state["summary"]["rows"][0]["score"], 14)
        self.assertEqual(state["summary"]["rows"][0]["suits"], {"anchor": 5, "mermaid": 9})
        for player_id in ("player-0", "player-1"):
            move(state, player_id, "confirm_end")
            self.assertFalse(state["game_over"])
        move(state, "player-2", "confirm_end")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(Game.get_legal_actions(state, "player-0"), [])

    def test_tie_break_prefers_more_cards_then_shares(self):
        state = fresh()
        state["players"]["player-0"]["bank"] = {"anchor": [card("anchor", 7), card("anchor", 2)]}
        state["players"]["player-1"]["bank"] = {"mermaid": [card("mermaid", 7)]}
        state["players"]["player-2"]["bank"] = {"anchor": [card("anchor", 7), card("anchor", 3)]}
        _finish(state)
        self.assertEqual(state["winners"], ["player-0", "player-2"])
        state["players"]["player-0"]["bank"] = {"anchor": [card("anchor", 7), card("anchor", 2)]}
        state["players"]["player-2"]["bank"] = {"mermaid": [card("mermaid", 7)]}
        _finish(state)
        self.assertEqual(state["winners"], ["player-0"])

    def test_bots_complete_all_counts(self):
        original = ai.ROLLOUTS
        ai.ROLLOUTS = 4
        try:
            for count in range(Game.min_players, Game.max_players + 1):
                for seed in (3, 19):
                    with self.subTest(count=count, seed=seed):
                        state = Game.init_game({"seed": seed}, players(count))
                        reviews = 0
                        for unused in range(4000):
                            if state["game_over"]:
                                break
                            progressed = False
                            for player_id in state["players"]:
                                action = Game.bot_move(state, player_id)
                                if action:
                                    self.assertTrue(Draft7Validator(ACTION_SCHEMA).is_valid(action), action)
                                    if state["phase"] == "final_review":
                                        reviews += 1
                                        self.assertFalse(state["game_over"])
                                    self.assertIsNone(Game.apply_action(state, player_id, action)[1], action)
                                    self.assertEqual(total_cards(state), 60)
                                    progressed = True
                                    break
                            self.assertTrue(progressed, state["phase"])
                        self.assertTrue(state["game_over"])
                        self.assertTrue(state["winners"])
                        self.assertGreater(reviews, 0)
                        self.assertEqual(set(state["ready"]), set(state["players"]))
        finally:
            ai.ROLLOUTS = original

    def test_bot_banks_instead_of_taking_a_guaranteed_bust(self):
        state = fresh()
        set_turn(state, river=[card("anchor", 6)], deck=[card("anchor", 2), card("anchor", 3)], phase="decide")
        self.assertEqual(Game.bot_move(state, "player-0")["type"], "bank")

    def test_bot_move_is_deterministic(self):
        state = fresh(seed=23)
        for unused in range(24):
            actor = next((player_id for player_id in state["players"] if Game.bot_move(state, player_id)), None)
            if actor is None:
                break
            action = Game.bot_move(state, actor)
            self.assertEqual(action, Game.bot_move(state, actor))
            self.assertIsNone(Game.apply_action(state, actor, action)[1])

    def test_bust_notice_needs_the_buster_and_closes_when_everyone_acks(self):
        state = fresh()
        set_turn(state, river=[card("mermaid", 6)],
                 deck=[card("cannon", 2), card("anchor", 3), card("mermaid", 9)])
        move(state, "player-0", "draw")
        notice = state["bust_notice"]
        self.assertEqual(notice["player"], "player-0")
        self.assertEqual(notice["card"], card("mermaid", 9))
        self.assertEqual(notice["source"], "deck")
        self.assertEqual(notice["river"], [card("mermaid", 6)])
        self.assertEqual(notice["duplicate"], card("mermaid", 6))
        self.assertEqual(notice["lost"], [card("mermaid", 6), card("mermaid", 9)])
        self.assertEqual(notice["kept"], [])
        for player_id in ("player-0", "player-1", "player-2"):
            self.assertEqual(Game.get_legal_actions(state, player_id), ["ack_bust"])
        view = Game.get_public_view(state, "player-1")["bust_notice"]
        self.assertFalse(view["acked"])
        self.assertFalse(view["is_buster"])
        self.assertTrue(Game.get_public_view(state, "player-0")["bust_notice"]["is_buster"])
        self.assertIsNotNone(Game.apply_action(state, "player-1", {"type": "draw", "step": state["step"]})[1])
        move(state, "player-1", "ack_bust")
        move(state, "player-2", "ack_bust")
        self.assertEqual(Game.get_legal_actions(state, "player-1"), [])
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["ack_bust"])
        self.assertIsNotNone(Game.get_public_view(state, "player-1")["bust_notice"])
        move(state, "player-0", "ack_bust")
        self.assertIsNone(Game.get_public_view(state, "player-1")["bust_notice"])
        self.assertEqual(Game.get_legal_actions(state, "player-1"), ["draw"])

    def test_bust_notice_times_out_after_the_buster_acks(self):
        state = fresh()
        set_turn(state, river=[card("mermaid", 6)],
                 deck=[card("cannon", 2), card("anchor", 3), card("mermaid", 9)])
        move(state, "player-0", "draw")
        move(state, "player-0", "ack_bust")
        self.assertEqual(Game.get_legal_actions(state, "player-1"), ["ack_bust"])
        state["bust_notice"]["acked_at"] = time.time() - (dmd.BUST_ACK_TIMEOUT + 1)
        self.assertEqual(Game.get_legal_actions(state, "player-1"), ["draw"])
        self.assertIsNone(Game.get_public_view(state, "player-1")["bust_notice"])
        move(state, "player-1", "draw")
        self.assertIsNone(state["bust_notice"])

    def test_bust_notice_accepts_a_stale_step_and_repeat_acks(self):
        roster = players()
        roster[2]["is_bot"] = False
        state = Game.init_game({"seed": 5}, roster)
        set_turn(state, river=[card("mermaid", 6)],
                 deck=[card("cannon", 2), card("anchor", 3), card("mermaid", 9)])
        move(state, "player-0", "draw")
        stale = state["step"] - 1
        self.assertIsNone(Game.apply_action(state, "player-1", {"type": "ack_bust", "step": stale})[1])
        self.assertEqual(state["bust_notice"]["acks"], ["player-1"])
        move(state, "player-0", "ack_bust")
        self.assertIsNone(Game.apply_action(state, "player-1", {"type": "ack_bust", "step": 0})[1])
        self.assertEqual(state["bust_notice"]["acks"], ["player-1", "player-0"])

    def test_bots_keep_the_notice_loop_alive_until_it_resolves(self):
        roster = players()
        roster[2]["is_bot"] = False
        state = Game.init_game({"seed": 5}, roster)
        set_turn(state, river=[card("mermaid", 6)],
                 deck=[card("cannon", 2), card("anchor", 3), card("mermaid", 9)])
        move(state, "player-0", "draw")
        move(state, "player-0", "ack_bust")
        move(state, "player-1", "ack_bust")
        self.assertEqual(Game.get_legal_actions(state, "player-1"), ["ack_bust"])
        self.assertEqual(Game.get_legal_actions(state, "player-2"), ["ack_bust"])
        state["bust_notice"]["acked_at"] = time.time() - (dmd.BUST_ACK_TIMEOUT + 1)
        self.assertEqual(Game.get_legal_actions(state, "player-1"), ["draw"])

    def test_bots_do_not_starve_other_bots_of_their_acknowledgement(self):
        state = fresh()
        set_turn(state, river=[card("mermaid", 6)],
                 deck=[card("cannon", 2), card("anchor", 3), card("mermaid", 9)])
        move(state, "player-0", "draw")
        move(state, "player-0", "ack_bust")
        move(state, "player-1", "ack_bust")
        self.assertEqual(Game.get_legal_actions(state, "player-1"), [])
        self.assertEqual(Game.get_legal_actions(state, "player-2"), ["ack_bust"])

    def test_bots_wait_while_the_buster_has_not_acknowledged(self):
        state = fresh()
        set_turn(state, river=[card("mermaid", 6)],
                 deck=[card("cannon", 2), card("anchor", 3), card("mermaid", 9)])
        move(state, "player-0", "draw")
        move(state, "player-1", "ack_bust")
        self.assertEqual(Game.get_legal_actions(state, "player-1"), [])

    def test_humans_do_not_get_repeat_acknowledgements(self):
        roster = players(4)
        roster[1]["is_bot"] = False
        roster[3]["is_bot"] = False
        state = Game.init_game({"seed": 5}, roster)
        set_turn(state, river=[card("mermaid", 6)],
                 deck=[card("cannon", 2), card("anchor", 3), card("mermaid", 9)])
        move(state, "player-0", "draw")
        move(state, "player-0", "ack_bust")
        move(state, "player-1", "ack_bust")
        move(state, "player-2", "ack_bust")
        self.assertEqual(Game.get_legal_actions(state, "player-1"), [])
        self.assertEqual(Game.get_legal_actions(state, "player-0"), ["ack_bust"])
        self.assertEqual(Game.get_legal_actions(state, "player-2"), ["ack_bust"])
        self.assertEqual(Game.get_legal_actions(state, "player-3"), ["ack_bust"])

    def test_late_acknowledgement_clears_a_resolved_notice(self):
        state = fresh()
        set_turn(state, river=[card("mermaid", 6)],
                 deck=[card("cannon", 2), card("anchor", 3), card("mermaid", 9)])
        move(state, "player-0", "draw")
        move(state, "player-0", "ack_bust")
        state["bust_notice"]["acked_at"] = time.time() - (dmd.BUST_ACK_TIMEOUT + 1)
        self.assertIsNotNone(state["bust_notice"])
        self.assertIsNone(Game.apply_action(state, "player-1", {"type": "ack_bust", "step": state["step"]})[1])
        self.assertIsNone(state["bust_notice"])
        self.assertEqual(Game.get_legal_actions(state, "player-1"), ["draw"])
        self.assertIsNone(Game.apply_action(state, "player-1", {"type": "ack_bust", "step": state["step"]})[1])
        self.assertIsNotNone(Game.apply_action(state, "outsider", {"type": "ack_bust", "step": state["step"]})[1])

    def test_bust_notice_records_anchor_protection(self):
        state = fresh()
        set_turn(state, river=[card("mermaid", 6), card("cannon", 4), card("anchor", 5)],
                 deck=[card("cannon", 2), card("mermaid", 9)])
        state["river"][0]["protected"] = True
        state["river"][1]["protected"] = True
        move(state, "player-0", "draw")
        notice = state["bust_notice"]
        self.assertEqual(notice["kept"], [card("mermaid", 6), card("cannon", 4)])
        self.assertEqual(notice["lost"], [card("anchor", 5), card("mermaid", 9)])
        self.assertEqual(notice["duplicate"], card("mermaid", 6))


if __name__ == "__main__":
    unittest.main()
