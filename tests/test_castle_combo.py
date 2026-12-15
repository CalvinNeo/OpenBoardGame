import copy
import json
import tempfile
import unittest
from collections import Counter
from typing import Dict, Optional
from unittest.mock import AsyncMock, patch

import app
from game import get_game
from game.castle_combo import (
    ACTION_SCHEMA, CARDS, CATALOG, SHIELDS, CastleComboGame,
    _allocate_final_gold, _count, _gain, _refill,
    discounts, legal_placements, public_card, purse_capacity, score_player,
)
from jsonschema import Draft7Validator


def make_game(count: int = 2, seed: int = 1) -> Dict:
    names = ["Alexandria the Explorer", "Benedict of the Green Valley", "Clementine", "Dorothea", "Emmanuel"]
    return CastleComboGame.init_game({"seed": seed}, [
        {"player_id": f"player-{seat}", "name": names[seat], "seat": seat, "is_bot": False}
        for seat in range(count)
    ])


def board_entry(card_id: int, column: int = 0, row: int = 0, face_down: bool = False, purse: int = 0) -> Dict:
    return {"id": card_id, "x": column, "y": row, "face_down": face_down, "purse": purse}


def play_until(state: Dict, stage: str) -> None:
    for unused in range(600):
        if state["stage"] == stage:
            return
        actor = next(player_id for player_id in state["turn_order"] if CastleComboGame.get_legal_actions(state, player_id))
        action = CastleComboGame.bot_move(state, actor)
        error = CastleComboGame.apply_action(state, actor, action)[1]
        if error:
            raise AssertionError(error)
    raise AssertionError(f"Did not reach {stage}")


class CastleComboTests(unittest.TestCase):
    def setUp(self) -> None:
        self.state = make_game()
        self.actor = CastleComboGame.active_player(self.state)

    def act(self, action: Dict, actor: Optional[str] = None, state: Optional[Dict] = None) -> None:
        target = self.state if state is None else state
        player_id = actor or CastleComboGame.active_player(target)
        payload = {"step": target["step"], **action}
        self.assertIsNone(CastleComboGame.apply_action(target, player_id, payload)[1])

    def rejected(self, action: Dict, actor: Optional[str] = None) -> None:
        before = copy.deepcopy(self.state)
        payload = {"step": self.state["step"], **action}
        self.assertIsNotNone(CastleComboGame.apply_action(self.state, actor or self.actor, payload)[1])
        self.assertEqual(self.state, before)

    def offer(self, card_id: int) -> None:
        place = CARDS[card_id]["place"]
        for pile in ("decks", "markets", "discards", "removed"):
            for cards in self.state[pile].values():
                if card_id in cards:
                    cards.remove(card_id)
        self.state["markets"][place].insert(0, card_id)
        self.state["messenger"] = place

    def recruit(self, card_id: int, column: int = 0, row: int = 0, face_down: bool = False) -> None:
        self.offer(card_id)
        self.act({"type": "recruit", "card": card_id, "x": column, "y": row, "face_down": face_down})

    def test_registration_and_start(self) -> None:
        definition = get_game("castle_combo")
        self.assertIs(definition.module, CastleComboGame)
        self.assertEqual((definition.min_players, definition.max_players), (2, 5))
        self.assertEqual(self.state, make_game())
        self.assertNotEqual(self.state["markets"], make_game(seed=4)["markets"])
        self.assertEqual(self.state["messenger"], "village")
        self.assertTrue(all(player == {"gold": 15, "keys": 2, "board": []} for player in self.state["players"].values()))
        self.assertEqual([len(cards) for cards in self.state["markets"].values()], [3, 3])
        self.assertEqual([len(cards) for cards in self.state["decks"].values()], [36, 36])

    def test_invalid_configuration_and_players(self) -> None:
        players = self.state["player_meta"]
        for config in ({"seed": True}, {"seed": 1.0}, {"seed": "1"}, {"extra": 1}, [], False):
            with self.subTest(config=config), self.assertRaises(ValueError):
                CastleComboGame.init_game(config, players)
        for count in (0, 1, 6):
            with self.subTest(count=count), self.assertRaises(ValueError):
                CastleComboGame.init_game({}, [{"player_id": str(seat)} for seat in range(count)])
        with self.assertRaises(ValueError):
            CastleComboGame.init_game({}, [players[0], players[0]])
        self.assertEqual(CastleComboGame.init_game(None, players)["config"], {})

    def test_complete_base_catalog(self) -> None:
        self.assertEqual(len(CARDS), 78)
        self.assertEqual(Counter(card["place"] for card in CARDS.values()), {"castle": 39, "village": 39})
        self.assertEqual(len({card["key"] for card in CARDS.values()}), 78)
        self.assertEqual(len(SHIELDS), 6)
        effects = set()
        for card_id, card in CARDS.items():
            with self.subTest(card=card_id):
                public = public_card(card_id)
                self.assertTrue(all(public[field] for field in ("name", "name_zh", "ability", "ability_zh", "scoring_text", "scoring_zh")))
                self.assertTrue(set(card["shields"]) <= set(SHIELDS))
                self.assertGreaterEqual(card["cost"], 0)
                effects.update(effect["type"] for effect in card["effects"])
                if purse_capacity(board_entry(card_id)):
                    self.assertEqual(card["scoring"]["score"], 2)
        self.assertEqual(effects, {"Discount", "GainGold", "GainKeys", "PutGoldOnCard", "DiscardFromRiver", "ChooseBetween"})
        self.assertIn("base game", CATALOG["edition"])

    def test_strict_invalid_actions_are_atomic(self) -> None:
        card_id = self.state["markets"]["village"][0]
        valid = {"type": "recruit", "card": card_id, "x": 0, "y": 0, "face_down": False}
        changes = [{"x": True}, {"card": True}, {"face_down": 1}, {"x": 3}, {"y": .5}, {"x": 0.0},
                   {"y": 0.0}, {"card": float(card_id)}, {"type": "hack"}, {"step": 0.0}, {"step": 99}, {"extra": 0}]
        for change in changes:
            with self.subTest(change=change):
                self.rejected({**valid, **change})
        for field in valid:
            self.rejected({key: value for key, value in valid.items() if key != field})
        self.rejected(valid, "spectator")
        other = next(player_id for player_id in self.state["players"] if player_id != self.actor)
        self.rejected(valid, other)
        self.rejected({**valid, "card": self.state["markets"]["castle"][0]})
        for payload in (None, [], True, "recruit"):
            before = copy.deepcopy(self.state)
            self.assertIsNotNone(CastleComboGame.apply_action(self.state, self.actor, payload)[1])
            self.assertEqual(before, self.state)

    def test_placement_in_every_expansion_direction(self) -> None:
        self.assertEqual(legal_placements([]), [{"x": 0, "y": 0}])
        board = [board_entry(100)]
        self.assertEqual({(item["x"], item["y"]) for item in legal_placements(board)}, {(-1, 0), (1, 0), (0, -1), (0, 1)})
        for delta_x, delta_y in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            with self.subTest(direction=(delta_x, delta_y)):
                expanded = board + [board_entry(101, delta_x, delta_y)]
                self.assertIn({"x": delta_x * 2, "y": delta_y * 2}, legal_placements(expanded))
                expanded.append(board_entry(102, delta_x * 2, delta_y * 2))
                self.assertNotIn({"x": delta_x * 3, "y": delta_y * 3}, legal_placements(expanded))
        full = [board_entry(card_id, index % 3 - 2, index // 3) for index, card_id in enumerate(range(100, 109))]
        self.assertEqual(legal_placements(full), [])

    def test_illegal_diagonal_occupied_and_fourth_column(self) -> None:
        self.state["players"][self.actor]["board"] = [board_entry(100), board_entry(101, 1), board_entry(102, 2)]
        self.offer(133)
        for column, row in ((0, 0), (3, 0), (-1, 0), (3, 1), (1, 2)):
            self.rejected({"type": "recruit", "card": 133, "x": column, "y": row, "face_down": False})

    def test_discounts_stack_but_not_for_own_purchase(self) -> None:
        self.state["messenger"] = "castle"
        self.recruit(7)
        self.assertEqual(self.state["players"][self.actor]["gold"], 9)
        self.assertEqual(discounts(self.state["players"][self.actor]), {"castle": 1, "village": 1})
        self.state["players"][self.actor]["board"] += [board_entry(35, 1), board_entry(104, 2)]
        self.assertEqual(discounts(self.state["players"][self.actor]), {"castle": 3, "village": 3})
        self.state.update(index=self.state["turn_order"].index(self.actor), stage="recruit")
        self.recruit(134, 0, 1)
        self.assertEqual(self.state["players"][self.actor]["gold"], 9)

    def test_self_counts_for_ability_and_double_shields(self) -> None:
        self.recruit(100)
        self.assertEqual(self.state["players"][self.actor]["gold"], 15)
        self.assertEqual(_count(self.state, self.actor, {"type": "PerShield", "shield": "scholarship"}), 2)
        self.assertEqual(score_player(self.state, self.actor)["cards"][0]["points"], 1)

    def test_face_down_has_only_compensation_and_occupied_space(self) -> None:
        self.offer(121)
        before_messenger = self.state["messenger"]
        self.recruit(121, face_down=True)
        player = self.state["players"][self.actor]
        self.assertEqual((player["gold"], player["keys"]), (21, 4))
        self.assertEqual(self.state["messenger"], before_messenger)
        for condition in ({"type": "PerBanner", "banner": "village"}, {"type": "PerCardWithCost", "cost": 0},
                          {"type": "PerShield", "shield": "peasantry"}, {"type": "PerDifferentShieldType"}):
            self.assertEqual(_count(self.state, self.actor, condition), 0)
        self.assertEqual(_count(self.state, self.actor, {"type": "PerFullPosition"}), 1)
        self.assertEqual(score_player(self.state, self.actor)["total"], 4)
        for viewer in (self.actor, "spectator"):
            view = CastleComboGame.get_public_view(self.state, viewer)
            hidden = next(member for member in view["players"] if member["player_id"] == self.actor)["board"][0]
            self.assertIsNone(hidden["id"])
            self.assertIsNone(hidden["card"])
            self.assertIsNone(view["round_moves"][0]["card"])
            self.assertEqual(view["legal_actions"], [] if viewer == "spectator" else CastleComboGame.get_legal_actions(self.state, self.actor))
            self.assertTrue({"decks", "shuffle_seed", "config", "effects", "removed"}.isdisjoint(view))
        action = {"type": "recruit", "card": 121, "face_down": True, "step": 0}
        self.assertEqual(app._public_bot_action("castle_combo", action), {"type": "recruit"})

    def test_one_key_before_recruiting(self) -> None:
        self.act({"type": "move_messenger"})
        self.assertEqual(self.state["messenger"], "castle")
        self.assertEqual(self.state["players"][self.actor]["keys"], 1)
        self.rejected({"type": "move_messenger"})
        self.rejected({"type": "refresh"})
        self.assertEqual(CastleComboGame.get_legal_actions(self.state, self.actor), ["recruit"])

    def test_refresh_only_current_market(self) -> None:
        before = copy.deepcopy(self.state["markets"])
        self.act({"type": "refresh"})
        self.assertEqual(self.state["markets"]["castle"], before["castle"])
        self.assertEqual(self.state["discards"]["village"], before["village"])
        self.assertFalse(set(self.state["markets"]["village"]) & set(before["village"]))
        self.assertEqual(self.state["messenger"], "village")

    def test_no_gold_can_recruit_face_down(self) -> None:
        self.offer(121)
        self.state["players"][self.actor]["gold"] = 0
        self.rejected({"type": "recruit", "card": 121, "x": 0, "y": 0, "face_down": False})
        self.act({"type": "recruit", "card": 121, "x": 0, "y": 0, "face_down": True})
        self.assertEqual(self.state["players"][self.actor]["gold"], 6)

    def test_messenger_moves_only_after_face_up_ability(self) -> None:
        self.recruit(108)
        self.assertEqual(self.state["stage"], "choose_effect")
        self.assertEqual(self.state["messenger"], "village")
        before = self.state["players"][self.actor]["keys"]
        self.rejected({"type": "choose_effect", "choice": 2})
        self.rejected({"type": "choose_effect", "choice": 1.0})
        self.act({"type": "choose_effect", "choice": 1})
        self.assertEqual(self.state["players"][self.actor]["keys"], before + 2)
        self.assertEqual(self.state["messenger"], "castle" if CARDS[108]["move_messenger"] else "village")

    def test_discard_from_other_market_rewards_printed_cost(self) -> None:
        self.offer(19)
        self.offer(107)
        self.act({"type": "recruit", "card": 107, "x": 0, "y": 0, "face_down": False})
        self.assertEqual(self.state["stage"], "discard")
        self.assertEqual(self.state["messenger"], "village")
        self.rejected({"type": "discard", "card": 133})
        self.act({"type": "discard", "card": 19})
        self.assertIn(19, self.state["discards"]["castle"])
        self.assertEqual(self.state["players"][self.actor]["gold"], 22)

    def test_opponents_and_best_neighbor_are_different(self) -> None:
        state = make_game(5)
        actor = state["turn_order"][0]
        for seat, player_id in enumerate(state["turn_order"]):
            state["players"][player_id]["board"] = [board_entry(100)] * seat
        self.assertEqual(_count(state, actor, {"type": "BestNeighbor", "condition": {"type": "PerShield", "shield": "scholarship"}}), 8)
        state["players"][state["turn_order"][2]]["board"] *= 10
        self.assertEqual(_count(state, actor, {"type": "BestNeighbor", "condition": {"type": "PerShield", "shield": "scholarship"}}), 8)
        _gain(state, actor, {"type": "GainKeys", "gain": 3, "opponents_gain": 1})
        self.assertEqual([state["players"][player_id]["keys"] for player_id in state["turn_order"]], [5, 3, 3, 3, 3])

    def test_purses_use_supply_and_require_explicit_steward_choice(self) -> None:
        player = self.state["players"][self.actor]
        player["board"] = [board_entry(102), board_entry(103, 1), board_entry(138, 2)]
        player["gold"] = 0
        self.recruit(1, 1, 1)
        self.assertEqual(self.state["stage"], "fill_purses")
        self.assertEqual(self.state["pending"]["count"], 2)
        self.assertEqual(CastleComboGame.deserialize(json.loads(json.dumps(self.state))), self.state)
        self.rejected({"type": "fill_purses", "cards": [102]})
        self.rejected({"type": "fill_purses", "cards": [102, 102]})
        self.rejected({"type": "fill_purses", "cards": [102, 100]})
        self.rejected({"type": "fill_purses", "cards": [1.0, 138]})
        self.act({"type": "fill_purses", "cards": [1, 138]})
        self.assertEqual([entry["purse"] for entry in player["board"]], [0, 0, 9, 3])
        self.assertEqual(player["gold"], 0)

    def test_purse_gains_respect_capacity(self) -> None:
        player = self.state["players"][self.actor]
        player["board"] = [board_entry(102, purse=4)]
        self.recruit(120, 1)
        self.assertEqual([entry["purse"] for entry in player["board"]], [5, 2])
        self.assertEqual(player["gold"], 13)

    def test_empty_effect_targets_do_not_block_turn(self) -> None:
        self.state["markets"]["castle"] = []
        self.state["closed"] = ["castle"]
        self.recruit(107)
        self.assertEqual(self.state["stage"], "recruit")
        self.assertNotEqual(CastleComboGame.active_player(self.state), self.actor)

    def test_market_reshuffle_and_closure(self) -> None:
        self.state["markets"]["castle"] = [1]
        self.state["decks"]["castle"] = []
        self.state["discards"]["castle"] = [2, 3]
        _refill(self.state)
        self.assertEqual(set(self.state["markets"]["castle"]), {1, 2, 3})
        self.assertEqual(self.state["closed"], [])
        self.state["markets"]["castle"].pop()
        _refill(self.state)
        self.assertEqual(self.state["closed"], ["castle"])
        self.assertEqual(len(self.state["removed"]["castle"]), 2)
        self.assertEqual(self.state["markets"]["castle"], [])
        self.assertEqual(self.state["messenger"], "village")
        self.assertNotIn("move_messenger", CastleComboGame.get_legal_actions(self.state, self.actor))
        self.assertIn("refresh", CastleComboGame.get_legal_actions(self.state, self.actor))

    def test_all_scoring_condition_families(self) -> None:
        player = self.state["players"][self.actor]
        player["keys"] = 7
        player["board"] = [board_entry(32, 0, 0, purse=3), board_entry(8, 1, 0), board_entry(100, 2, 0),
                           board_entry(104, 0, 1), board_entry(102, 1, 1, purse=2), board_entry(121, 2, 1),
                           board_entry(136, 0, 2), board_entry(133, 1, 2), board_entry(31, 2, 2, face_down=True)]
        cases = [
            ({"type": "PerShield", "shield": "scholarship"}, 4),
            ({"type": "PerShield", "shield": "scholarship", "line": True}, 4),
            ({"type": "PerDifferentShieldType"}, 5),
            ({"type": "PerMissingShieldType"}, 1),
            ({"type": "IfShieldMissing", "shield": "craftsmanship"}, 1),
            ({"type": "PerShieldsSet", "shields": ["nobility", "scholarship"]}, 2),
            ({"type": "PerIdenticalShieldsSet", "count": 3}, 2),
            ({"type": "PerKey"}, 7),
            ({"type": "PerBanner", "banner": "village"}, 6),
            ({"type": "PerBannersSet", "banners": ["village", "village", "village"]}, 2),
            ({"type": "PerBannersSet", "banners": ["village", "castle"]}, 2),
            ({"type": "PerCardWithShieldCount", "count": 2}, 5),
            ({"type": "PerCardWithCost", "cost": 0}, 3),
            ({"type": "PerCardWithCost", "cost": 5, "or_greater": True}, 2),
            ({"type": "PerCardWithDiscount"}, 3),
            ({"type": "IfCardFlippedDown"}, 1),
            ({"type": "PerCardWithPurse"}, 2),
            ({"type": "PerGoldInPurse", "limit": 5}, 3),
            ({"type": "PerGoldInAllPurses"}, 5),
            ({"type": "PerFullPosition"}, 9),
            ({"type": "PerEmptyPosition"}, 0),
            ({"type": "IfPosition", "position": [[True, False, False], [True, False, False], [True, False, False]]}, 1),
        ]
        for condition, expected in cases:
            with self.subTest(condition=condition):
                self.assertEqual(_count(self.state, self.actor, condition, player["board"][0]), expected)

    def test_row_column_intersection_and_final_origin(self) -> None:
        board = [board_entry(33), board_entry(32, 1), board_entry(29, 0, 1), board_entry(37, 1, 1)]
        self.state["players"][self.actor]["board"] = board
        self.assertEqual(_count(self.state, self.actor, {"type": "PerShield", "shield": "nobility", "line": True, "column": True}, board[0]), 4)
        self.state["players"][self.actor]["board"] = [board_entry(8)]
        self.assertEqual(score_player(self.state, self.actor, (0, 0))["card_points"], 8)
        self.assertEqual(score_player(self.state, self.actor, (-2, 0))["card_points"], 0)

    def test_final_gold_tiebreak_and_shared_victory(self) -> None:
        for player in self.state["players"].values():
            player.update(board=[board_entry(102)], gold=7, keys=2)
        _allocate_final_gold(self.state)
        self.assertEqual(len(self.state["winners"]), 2)
        self.assertTrue(all(score["total"] == 12 and score["gold"] == 2 for score in self.state["summary"].values()))
        self.state["players"][self.actor]["gold"] += 1
        _allocate_final_gold(self.state)
        self.assertEqual(self.state["winners"], [self.actor])

    def test_round_pause_and_simultaneous_acknowledgements(self) -> None:
        play_until(self.state, "round_over")
        step = self.state["step"]
        self.assertEqual(len(self.state["round_moves"]), 2)
        self.assertIsNone(CastleComboGame.active_player(self.state))
        self.act({"type": "next_round", "step": step}, self.actor)
        self.assertEqual(self.state["step"], step)
        self.rejected({"type": "next_round", "step": step})
        other = next(player_id for player_id in self.state["players"] if player_id != self.actor)
        self.act({"type": "next_round", "step": step}, other)
        self.assertEqual((self.state["stage"], self.state["round"], self.state["step"]), ("recruit", 2, step + 1))
        self.rejected({"type": "next_round", "step": step})

    def test_final_confirmation_gate(self) -> None:
        play_until(self.state, "final_review")
        self.assertFalse(self.state["game_over"])
        self.assertEqual(self.state["round"], 9)
        self.assertEqual(len(self.state["history"]), 9)
        step = self.state["step"]
        for player_id in self.state["turn_order"]:
            self.act({"type": "confirm_end", "step": step}, player_id)
        self.assertTrue(self.state["game_over"])
        self.assertEqual(self.state["stage"], "game_over")
        self.assertTrue(self.state["summary"])
        self.assertTrue(self.state["winners"])
        self.assertIsNone(CastleComboGame.bot_move(self.state, self.actor))

    def test_serialization_every_interactive_phase_and_public_copy(self) -> None:
        stages = set()
        for unused in range(300):
            stage = self.state["stage"]
            stages.add(stage)
            restored = CastleComboGame.deserialize(json.loads(json.dumps(CastleComboGame.serialize(self.state))))
            self.assertEqual(restored, self.state)
            restored["players"][self.actor]["gold"] += 100
            self.assertNotEqual(restored, self.state)
            view = CastleComboGame.get_public_view(self.state, self.actor)
            original = copy.deepcopy(self.state)
            view["players"][0]["board"].clear()
            view["markets"]["village"].clear()
            self.assertEqual(self.state, original)
            if self.state["game_over"]:
                break
            actor = next(player_id for player_id in self.state["players"] if CastleComboGame.get_legal_actions(self.state, player_id))
            self.act(CastleComboGame.bot_move(self.state, actor), actor)
        self.assertTrue({"recruit", "round_over", "final_review", "game_over"} <= stages)
        for card_id, stage in ((108, "choose_effect"), (107, "discard")):
            self.state = make_game()
            self.recruit(card_id)
            self.assertEqual(self.state["stage"], stage)
            self.assertEqual(CastleComboGame.deserialize(json.loads(json.dumps(self.state))), self.state)

    def test_bot_never_uses_future_deck_order_or_mutates_state(self) -> None:
        before = copy.deepcopy(self.state)
        decision = CastleComboGame.bot_move(self.state, self.actor)
        altered = copy.deepcopy(self.state)
        altered["shuffle_seed"] += 50
        for deck in altered["decks"].values():
            deck.reverse()
        self.assertEqual(CastleComboGame.bot_move(altered, self.actor), decision)
        self.assertEqual(self.state, before)
        self.assertIsNone(CastleComboGame.bot_move(self.state, "spectator"))

    def test_seeded_bot_games_two_to_five_and_card_conservation(self) -> None:
        validator = Draft7Validator(ACTION_SCHEMA)
        for count in (2, 3, 4, 5):
            for seed in (1, 11, 42):
                with self.subTest(count=count, seed=seed):
                    state = make_game(count, seed)
                    for unused in range(500):
                        cards = [entry["id"] for player in state["players"].values() for entry in player["board"]]
                        cards.extend(card_id for pile in ("decks", "markets", "discards", "removed") for values in state[pile].values() for card_id in values)
                        self.assertEqual(Counter(cards), Counter(CARDS.keys()))
                        if state["game_over"]:
                            break
                        actor = next(player_id for player_id in state["players"] if CastleComboGame.get_legal_actions(state, player_id))
                        action = CastleComboGame.bot_move(state, actor)
                        self.assertTrue(validator.is_valid(action), action)
                        self.act(action, actor, state)
                    self.assertTrue(state["game_over"])
                    self.assertTrue(all(len(player["board"]) == 9 for player in state["players"].values()))
                    self.assertTrue(all(len({entry["x"] for entry in player["board"]}) == len({entry["y"] for entry in player["board"]}) == 3 for player in state["players"].values()))

    def hint(self, actor: Optional[str] = None) -> Dict:
        before = copy.deepcopy(self.state)
        result = CastleComboGame.preview_action(self.state, actor or self.actor, {"type": "hint", "step": self.state["step"]})
        self.assertEqual(self.state, before)
        self.assertEqual((result["kind"], result["step"], result["stage"]), ("hint", self.state["step"], self.state["stage"]))
        for entry in [result["summary"], *result["notes"], *[item["title"] for item in result["items"]],
                      *[item["placement"] for item in result["items"] if "placement" in item],
                      *[reason for item in result["items"] for reason in item["reasons"]]]:
            self.assertTrue(entry["zh"])
            self.assertTrue(entry["en"])
            self.assertNotRegex(entry["zh"] + entry["en"], '[;；]')
        return result

    def test_hint_is_read_only_and_recommends_legal_actions(self) -> None:
        result = self.hint()
        self.assertGreaterEqual(len(result["items"]), 2)
        for item in result["items"]:
            trial = copy.deepcopy(self.state)
            action = {**item["action"], "step": trial["step"]}
            self.assertIsNone(CastleComboGame.apply_action(trial, self.actor, action)[1], action)
            self.assertTrue(item["reasons"])
        fallback = next(item for item in result["items"] if item["action"]["type"] == "refresh")
        self.assertTrue(any('不保证' in reason["zh"] for reason in fallback["reasons"]))

    def test_hint_names_the_neighbor_for_a_real_placement(self) -> None:
        self.state["players"][self.actor]["board"] = [board_entry(102)]
        directions = {(0, -1): ('上边', 'above'), (0, 1): ('下边', 'below'), (-1, 0): ('左边', 'left'), (1, 0): ('右边', 'right')}
        for item in self.hint()["items"]:
            if item["action"]["type"] != "recruit":
                continue
            column, row = item["action"]["x"], item["action"]["y"]
            chinese, english = directions[column, row]
            self.assertIn('乡村牧师', item["placement"]["zh"])
            self.assertIn(chinese, item["placement"]["zh"])
            self.assertIn('Vicar', item["placement"]["en"])
            self.assertIn(english, item["placement"]["en"])

    def test_hint_recruit_explains_the_discount_and_position(self) -> None:
        self.state.update(messenger="castle", key_used=True)
        self.state["markets"]["castle"] = [8, 37, 1]
        item = next(item for item in self.hint()["items"] if item["action"]["card"] == 8)
        self.assertIn('花 5💰', item["title"]["zh"])
        self.assertEqual(item["placement"]["en"], 'Place it in the starting space.')
        self.assertTrue(any('少付 1 枚金币' in reason["zh"] for reason in item["reasons"]))
        self.assertTrue(any('左列' in reason["zh"] and '8 分' in reason["zh"] for reason in item["reasons"]))

    def test_hint_does_not_spend_a_key_just_to_recruit_face_down(self) -> None:
        self.state["players"][self.actor].update(gold=0, keys=1)
        self.state["markets"] = {"village": [121, 124, 125], "castle": [8, 25, 37]}
        actions = [item["action"] for item in self.hint()["items"]]
        self.assertEqual([action["type"] for action in actions], ["recruit", "refresh"])
        self.assertTrue(actions[0]["face_down"])

    def test_hint_rejects_stale_and_malformed_requests(self) -> None:
        before = copy.deepcopy(self.state)
        for action in ({"type": "hint"}, {"type": "recruit", "step": 0}, {"type": "hint", "step": True},
                       {"type": "hint", "step": 0.0}, {"type": "hint", "step": 0, "extra": 1}):
            self.assertIsNone(CastleComboGame.preview_action(self.state, self.actor, action))
        stale = CastleComboGame.preview_action(self.state, self.actor, {"type": "hint", "step": 99})
        self.assertTrue(stale["stale"])
        self.assertEqual(stale["step"], self.state["step"])
        self.assertNotIn("items", stale)
        self.assertEqual(before, self.state)

    def test_hint_never_uses_private_decks_or_face_down_identities(self) -> None:
        self.state["players"][self.actor]["board"] = [board_entry(102, face_down=True)]
        expected = self.hint()
        for deck in self.state["decks"].values():
            deck.reverse()
        self.state["shuffle_seed"] += 100
        self.state["config"]["seed"] += 30
        self.state["removed"]["village"] = [121, 122]
        self.state["players"][self.actor]["board"][0]["id"] = 36
        self.assertEqual(self.hint(), expected)

    def test_hint_resource_shortage_uses_free_face_down_and_no_key(self) -> None:
        self.state["players"][self.actor].update(gold=0, keys=0)
        self.state["markets"]["village"] = [121, 124, 125]
        result = self.hint()
        self.assertEqual(len(result["items"]), 1)
        self.assertTrue(result["items"][0]["action"]["face_down"])
        self.assertIn('6💰', result["items"][0]["reasons"][0]["zh"])
        self.assertTrue(any('没有钥匙' in note["zh"] for note in result["notes"]))

    def test_hint_respects_used_key_and_closed_market(self) -> None:
        self.state["key_used"] = True
        result = self.hint()
        self.assertTrue(all(item["action"]["type"] == "recruit" for item in result["items"]))
        self.state.update(key_used=False, closed=["castle"])
        self.state["markets"]["castle"] = []
        result = self.hint()
        self.assertNotIn("move_messenger", [item["action"]["type"] for item in result["items"]])
        self.assertIn("refresh", [item["action"]["type"] for item in result["items"]])

    def test_hint_final_recruit_includes_exact_purse_allocation(self) -> None:
        board = [board_entry(card_id, index % 3, index // 3, face_down=index > 0)
                 for index, card_id in enumerate([102, 1, 2, 3, 4, 5, 6, 7])]
        self.state.update(round=9, key_used=True)
        self.state["players"][self.actor].update(board=board, gold=0, keys=0)
        self.state["markets"]["village"] = [104, 136, 138]
        result = self.hint()
        action = result["items"][0]["action"]
        self.assertTrue(action["face_down"])
        trial = copy.deepcopy(self.state)
        self.assertIsNone(CastleComboGame.apply_action(trial, self.actor, {**action, "step": trial["step"]})[1])
        _allocate_final_gold(trial)
        self.assertEqual(trial["summary"][self.actor]["total"], 12)
        self.assertTrue(any('12⭐' in reason["zh"] and '终局钱袋' in reason["zh"] for reason in result["items"][0]["reasons"]))

    def test_hint_choice_discard_and_purse_priorities(self) -> None:
        self.recruit(108)
        result = self.hint()
        self.assertEqual({item["action"]["choice"] for item in result["items"]}, {0, 1})
        self.assertEqual(result["items"][0]["action"]["choice"], 1)
        self.assertIn('拿不到金币', result["items"][1]["reasons"][0]["zh"])
        self.state = make_game()
        self.recruit(107)
        result = self.hint()
        costs = [CARDS[item["action"]["card"]]["cost"] for item in result["items"]]
        self.assertEqual(costs, sorted(costs, reverse=True))
        self.assertEqual(costs[0], max(CARDS[card_id]["cost"] for card_id in self.state["pending"]["cards"]))
        self.state = make_game()
        self.state["players"][self.actor]["board"] = [board_entry(102), board_entry(138, 1), board_entry(125, 0, 1, face_down=True)]
        self.recruit(1, 1, 1)
        result = self.hint()
        self.assertEqual(set(result["items"][0]["action"]["cards"]), {102, 138})
        self.assertTrue(any('14' in reason["zh"] and '28⭐' in reason["zh"] for reason in result["items"][0]["reasons"]))
        choices = {frozenset(item["action"]["cards"]) for item in result["items"]}
        self.assertEqual(choices, {frozenset((102, 138)), frozenset((1, 102)), frozenset((1, 138))})
        for item in result["items"]:
            trial = copy.deepcopy(self.state)
            action = {**item["action"], "step": trial["step"]}
            self.assertIsNone(CastleComboGame.apply_action(trial, self.actor, action)[1], action)

    def test_hint_waiting_spectator_and_confirmation_status(self) -> None:
        other = next(player_id for player_id in self.state["players"] if player_id != self.actor)
        waiting = self.hint(other)
        self.assertIn('还不能招募', waiting["summary"]["zh"])
        self.assertTrue(all("action" not in item for item in waiting["items"]))
        spectator = self.hint("spectator")
        self.assertEqual(spectator["items"], [])
        self.assertIn('观战', spectator["summary"]["zh"])
        play_until(self.state, "round_over")
        result = self.hint()
        self.assertIn('Next Round', result["items"][0]["title"]["zh"])
        self.act({"type": "next_round"}, self.actor)
        self.assertIn('你已确认', self.hint()["items"][0]["title"]["zh"])
        play_until(self.state, "final_review")
        self.assertIn('Confirm final scores', self.hint()["items"][0]["title"]["en"])
        play_until(self.state, "game_over")
        self.assertIn('Play Again', self.hint()["items"][0]["title"]["en"])


class CastleComboRoomTests(unittest.IsolatedAsyncioTestCase):
    async def test_hint_preview_is_private_and_does_not_advance_room(self) -> None:
        state = make_game()
        actor = CastleComboGame.active_player(state)
        room = app.Room(room_id="castle-hint-room", game_type="castle_combo", status="in_game", game_state=state, state_version=7)
        before = copy.deepcopy(state)
        with patch.dict(app.ROOMS, {room.room_id: room}), \
                patch.dict(app.SESSIONS, {"hint-socket": {"room_id": room.room_id, "player_id": actor}}), \
                patch.object(app.sio, "emit", new_callable=AsyncMock) as emit:
            await app.on_game_preview("hint-socket", {"request_id": "hint-request", "action": {"type": "hint", "step": state["step"]}})
            emit.assert_awaited_once()
            self.assertEqual(emit.await_args.args[0], "game:preview")
            payload = emit.await_args.args[1]
            self.assertEqual((payload["room_id"], payload["request_id"], payload["preview"]["kind"]), (room.room_id, "hint-request", "hint"))
            self.assertEqual(emit.await_args.kwargs, {"to": "hint-socket"})
            self.assertEqual(room.state_version, 7)
            self.assertEqual(state, before)

    async def test_start_action_save_reconnect_and_reopen_gate(self) -> None:
        room_id = "castle-combo-regression"
        players = [app.Player(player_id=f"player-{seat}", name=name, seat=seat, ready=True,
                              socket_id=f"castle-socket-{seat}", reconnect_token=f"castle-token-{seat}")
                   for seat, name in enumerate(("Alexandria", "Benedict"))]
        room = app.Room(room_id=room_id, game_type="castle_combo", status="lobby", auto_save=True, players=players)
        sessions = {player.socket_id: {"room_id": room_id, "player_id": player.player_id} for player in players}
        with tempfile.TemporaryDirectory() as directory, patch.object(app, "DATA_DIR", directory), \
                patch.dict(app.ROOMS, {room_id: room}), patch.dict(app.SESSIONS, sessions), \
                patch.object(app.sio, "emit", new_callable=AsyncMock) as emit, \
                patch.object(app, "_emit_room_list_update", new_callable=AsyncMock), \
                patch.object(app, "_maybe_run_bots", new_callable=AsyncMock):
            await app.on_room_start(players[0].socket_id, {"config": {"seed": 1}})
            self.assertEqual(room.status, "in_game")
            actor = CastleComboGame.active_player(room.game_state)
            socket_id = next(player.socket_id for player in players if player.player_id == actor)
            await app.on_game_action(socket_id, {"action": CastleComboGame.bot_move(room.game_state, actor)})
            self.assertEqual(room.state_version, 2)
            app._save_room_state(room)
            payload = app._load_latest_save(room_id)
            restored = CastleComboGame.deserialize(payload["game_state"])
            self.assertEqual(restored, room.game_state)
            self.assertEqual(payload["players"][0]["reconnect_token"], "castle-token-0")
            emit.reset_mock()
            await app._emit_game_state(room)
            views = [call.args[1] for call in emit.await_args_list if call.args[0] == "game:state"]
            self.assertEqual({view["view"]["you"] for view in views}, {player.player_id for player in players})
            self.assertTrue(all("decks" not in view["view"] for view in views))
            play_until(room.game_state, "final_review")
            with patch.object(app, "_send_error", new_callable=AsyncMock) as send_error:
                await app.on_room_reopen(players[0].socket_id)
                self.assertIn("confirm", send_error.await_args.args[1])
            step = room.game_state["step"]
            for player in players:
                await app.on_game_action(player.socket_id, {"action": {"type": "confirm_end", "step": step}})
            self.assertEqual(room.status, "game_over")
            self.assertTrue(room.game_state["game_over"])
            self.assertEqual(CastleComboGame.deserialize(app._load_latest_save(room_id)["game_state"]), room.game_state)
            with patch.object(app, "_generate_room_id", return_value="castle-combo-reopened"), \
                    patch.object(app.sio, "leave_room", new_callable=AsyncMock), \
                    patch.object(app.sio, "enter_room", new_callable=AsyncMock):
                await app.on_room_reopen(players[0].socket_id)
                reopened = app.ROOMS["castle-combo-reopened"]
                self.assertEqual(reopened.status, "in_game")
                self.assertEqual(reopened.game_state["round"], 1)
                self.assertEqual([player.player_id for player in reopened.players], [player.player_id for player in players])
                self.assertEqual(app.SESSIONS[players[1].socket_id]["room_id"], reopened.room_id)
                self.assertTrue(all(not member["board"] for member in reopened.game_state["players"].values()))
