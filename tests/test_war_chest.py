"""Tests for War Chest (战争之匣)."""

import copy
import json
import random
import unittest

from game.war_chest import (
    ALL_HEXES, HEX_RC, LOCATION_HEXES, OUTER_HEXES, UNIT_DATA, ROYAL_INFO,
    WarChestGame, active_player, attack_targets, deploy_hexes, legal_actions,
    neighbors, simulate_action, tactic_options,
)
from game import war_chest as wc
from game.war_chest_ai import _unit_value, choose_action


def make_players(count):
    return [{"player_id": f"p{i}", "name": f"P{i}", "seat": i, "is_bot": False} for i in range(count)]


def new_state(count=2, **config):
    return WarChestGame.init_game(config, make_players(count))


def sandbox(count=2):
    """A quiet board: no units, empty hands, empty pending queue."""
    state = new_state(count)
    for key in state["board"]:
        state["board"][key] = None
    state["units"] = {}
    for player in state["players"].values():
        player["hand"] = []
    state["pending"] = []
    state["phase"] = "play"
    state["current_turn"] = state["order"][0]
    state["turn_order"] = list(state["order"])
    return state


def place(state, pid, unit_type, key, coins=1):
    ids = [wc._new_coin(state, pid, unit_type) for _ in range(coins)]
    uid = wc._new_unit_id(state, pid, unit_type)
    state["units"][uid] = {"id": uid, "type": unit_type, "owner": pid, "team": state["players"][pid]["team"],
                           "hex": key, "coins": ids}
    state["board"][key] = uid
    return uid


def give_coin(state, pid, coin_type):
    """Put a coin in `pid`'s hand and make sure it is their turn to spend it."""
    state["phase"] = "play"
    state["round_ready"] = []
    state["current_turn"] = pid
    state["turn_order"] = [pid] + [p for p in state["order"] if p != pid]
    coin_id = wc._new_coin(state, pid, coin_type)
    state["players"][pid]["hand"].append(coin_id)
    return coin_id


def apply(state, pid, action):
    events, error = WarChestGame.apply_action(state, pid, action)
    if error:
        raise AssertionError(f"{pid} -> {action}: {error}")
    return events


def find(actions, **match):
    return [a for a in actions if all(a.get(k) == v for k, v in match.items())]


class BoardDataTests(unittest.TestCase):
    def test_board_shape(self):
        self.assertEqual(len(ALL_HEXES), 47)
        columns = {}
        for key in ALL_HEXES:
            columns.setdefault(HEX_RC[key][0], []).append(HEX_RC[key][1])
        self.assertEqual([len(columns[q]) for q in sorted(columns)], [2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2])
        self.assertEqual(len(LOCATION_HEXES), 14)
        self.assertEqual(len(OUTER_HEXES), 10)
        self.assertTrue(LOCATION_HEXES <= set(ALL_HEXES))
        self.assertTrue(OUTER_HEXES <= set(ALL_HEXES))
        self.assertEqual(len(LOCATION_HEXES - OUTER_HEXES), 10)

    def test_neighbors_are_symmetric_and_connected(self):
        state = new_state(4)
        seen = set()
        stack = ["5,3"]
        while stack:
            key = stack.pop()
            if key in seen:
                continue
            seen.add(key)
            for n in neighbors(state, key):
                self.assertIn(key, neighbors(state, n))
                if n not in seen:
                    stack.append(n)
        self.assertEqual(len(seen), 47)
        self.assertEqual(len(neighbors(state, "5,3")), 6)
        self.assertEqual(len(neighbors(state, "0,5")), 3)
        self.assertEqual(len(neighbors(state, "10,1")), 3)

    def test_unit_data_complete(self):
        self.assertEqual(len(UNIT_DATA), 16)
        self.assertEqual(sum(info["coins"] for info in UNIT_DATA.values()), 74)
        for unit_type, info in UNIT_DATA.items():
            self.assertEqual(info["id"], unit_type)
            for field in ("name", "name_zh", "icon", "text_en", "text_zh"):
                self.assertTrue(info.get(field), f"{unit_type} missing {field}")
        self.assertFalse(ROYAL_INFO["tactic"])


class SetupTests(unittest.TestCase):
    def test_rejects_three_players(self):
        self.assertEqual(tuple(WarChestGame.supported_player_counts), (2, 4))
        with self.assertRaises(ValueError):
            new_state(3)

    def test_two_player_setup(self):
        state = new_state(2)
        self.assertEqual(state["board"].__len__(), 37)
        self.assertEqual(state["team_markers"], {"0": 6, "1": 6})
        self.assertEqual(sorted(k for k, v in state["control"].items() if v == 0), ["4,1", "7,0"])
        self.assertEqual(sorted(k for k, v in state["control"].items() if v == 1), ["3,6", "6,5"])
        self.assertEqual(state["phase"], "play")
        self.assertEqual(state["round"], 1)
        self.assertEqual(state["current_turn"], "p0")
        for pid in ("p0", "p1"):
            player = state["players"][pid]
            self.assertEqual(len(player["units"]), 4)
            self.assertEqual(len(player["hand"]), 3)
            self.assertEqual(len(player["bag"]), 9 - 3)
            self.assertEqual(sum(len(v) for v in player["supply"].values()), sum(UNIT_DATA[u]["coins"] for u in player["units"]) - 8)

    def test_four_player_teams(self):
        state = new_state(4)
        self.assertEqual(len(state["board"]), 47)
        self.assertEqual(state["team_markers"], {"0": 8, "1": 8})
        self.assertEqual([state["players"][pid]["team"] for pid in state["order"]], [0, 1, 0, 1])
        for pid in state["order"]:
            self.assertEqual(len(state["players"][pid]["units"]), 3)
        self.assertEqual(sorted(k for k, v in state["control"].items() if v == 0), ["1,4", "4,1", "7,0"])
        self.assertEqual(sorted(k for k, v in state["control"].items() if v == 1), ["3,6", "6,5", "9,2"])

    def test_presets_and_random_modes(self):
        for mode in ("random", "gaugamela", "bannockburn", "crecy"):
            state = new_state(2, units_mode=mode)
            self.assertEqual([len(state["players"][pid]["units"]) for pid in ("p0", "p1")], [4, 4])
            self.assertEqual(len({u for pid in ("p0", "p1") for u in state["players"][pid]["units"]}), 8)
        state = new_state(4, units_mode="gaugamela")
        self.assertEqual(state["config"]["units_mode"], "recommended")

    def test_invalid_config(self):
        with self.assertRaises(ValueError):
            new_state(2, units_mode="nope")
        with self.assertRaises(ValueError):
            new_state(2, max_rounds=5)

    def test_draft_flow(self):
        state = new_state(2, units_mode="draft")
        self.assertEqual(state["phase"], "draft")
        self.assertEqual(len(state["draft"]["pool"]), 8)
        self.assertEqual(len(state["draft"]["order"]), 8)
        random.seed(7)
        while state["phase"] == "draft":
            pid = active_player(state)
            acts = legal_actions(state, pid)
            self.assertTrue(acts)
            apply(state, pid, random.choice(acts))
        self.assertEqual(state["phase"], "play")
        for pid in ("p0", "p1"):
            self.assertEqual(len(state["players"][pid]["units"]), 4)
        self.assertEqual(state["initiative"], "p1")


class CoreRuleTests(unittest.TestCase):
    def test_deploy_only_on_controlled_empty_location(self):
        state = sandbox()
        coin = give_coin(state, "p0", "swordsman")
        self.assertEqual(deploy_hexes(state, "p0", "swordsman"), ["4,1", "7,0"])
        apply(state, "p0", {"type": "deploy", "coin": coin, "hex": "4,1"})
        uid = state["board"]["4,1"]
        self.assertTrue(uid)
        self.assertEqual(state["units"][uid]["coins"], [coin])
        self.assertNotIn("4,1", deploy_hexes(state, "p0", "swordsman"))
        for hex_key in ("3,6", "5,3", "0,6"):
            _, err = WarChestGame.apply_action(state, "p0", {"type": "deploy", "coin": coin, "hex": hex_key})
            self.assertTrue(err or hex_key in state["board"])

    def test_bolster_move_attack(self):
        state = sandbox()
        uid = place(state, "p0", "swordsman", "5,3", coins=1)
        enemy = place(state, "p1", "footman", "6,3", coins=2)
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "bolster", "coin": coin, "unit": uid})
        self.assertEqual(len(state["units"][uid]["coins"]), 2)
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "move", "coin": coin, "unit": uid, "to": "5,4"})
        self.assertEqual(state["units"][uid]["hex"], "5,4")
        self.assertIsNone(state["board"]["5,3"])
        self.assertEqual(state["board"]["5,4"], uid)
        coin = give_coin(state, "p0", "swordsman")
        self.assertIn(enemy, attack_targets(state, state["units"][uid]))
        apply(state, "p0", {"type": "attack", "coin": coin, "unit": uid, "target": enemy})
        self.assertEqual(len(state["units"][enemy]["coins"]), 1)
        self.assertEqual(len(state["units"][uid]["coins"]), 2)
        # finish the enemy: its last coin leaves the board and is removed from the game
        state["pending"] = []
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "attack", "coin": coin, "unit": uid, "target": enemy})
        self.assertNotIn(enemy, state["units"])
        self.assertIsNone(state["board"]["6,3"])

    def test_control_places_marker_and_limits(self):
        state = sandbox()
        uid = place(state, "p0", "swordsman", "4,4")
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "control", "coin": coin, "unit": uid})
        self.assertEqual(state["control"]["4,4"], 0)
        self.assertEqual(wc._markers_on_board(state, 0), 3)
        # no markers left -> cannot control another location
        state["team_markers"]["0"] = 3
        other = place(state, "p0", "footman", "6,2")
        coin = give_coin(state, "p0", "footman")
        acts = legal_actions(state, "p0")
        self.assertFalse(find(acts, type="control", unit=other))
        # with markers back in stock the action returns, but not on a location the team already holds
        state["team_markers"]["0"] = 6
        own = place(state, "p0", "footman", "4,1")
        coin = give_coin(state, "p0", "footman")
        acts = legal_actions(state, "p0")
        self.assertFalse(find(acts, type="control", unit=own))
        self.assertTrue(find(acts, type="control", unit=other))

    def test_initiative_rules(self):
        state = sandbox()
        state["initiative"] = "p1"
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "initiative", "coin": coin})
        self.assertEqual(state["initiative"], "p0")
        self.assertTrue(state["initiative_claimed"])
        self.assertIn(coin, state["players"]["p0"]["discard_down"])
        # holder cannot claim again, and nobody may transfer twice in one round
        state["current_turn"] = "p0"
        coin = give_coin(state, "p0", "swordsman")
        self.assertFalse(find(legal_actions(state, "p0"), type="initiative"))
        state["current_turn"] = "p1"
        coin = give_coin(state, "p1", "swordsman")
        self.assertFalse(find(legal_actions(state, "p1"), type="initiative"))
        state["initiative_claimed"] = False
        state["current_turn"] = "p1"
        self.assertTrue(find(legal_actions(state, "p1"), type="initiative"))

    def test_recruit_moves_supply_coin_to_face_up_discard(self):
        state = sandbox()
        extra = wc._new_coin(state, "p0", "swordsman")
        state["players"]["p0"]["supply"]["swordsman"].append(extra)
        coin = give_coin(state, "p0", "footman")
        apply(state, "p0", {"type": "recruit", "coin": coin, "recruit": "swordsman"})
        self.assertIn(extra, state["players"]["p0"]["discard_up"])
        self.assertNotIn(extra, state["players"]["p0"]["supply"]["swordsman"])
        self.assertIn(coin, state["players"]["p0"]["discard_down"])

    def test_royal_coin_is_face_down_only_unless_royal_guard(self):
        state = sandbox()
        state["initiative"] = "p1"
        royal = give_coin(state, "p0", "royal")
        acts = legal_actions(state, "p0")
        self.assertEqual({a["type"] for a in acts}, {"pass", "initiative", "recruit"})
        uid = place(state, "p0", "royal_guard", "5,2")
        state["control"]["6,2"] = 0
        acts = legal_actions(state, "p0")
        tactic = [a for a in acts if a["type"] == "tactic" and a["coin"] == royal and a["unit"] == uid
                  and a["params"]["path"][-1] == "6,2"]
        self.assertTrue(tactic)
        self.assertEqual(tactic[0]["params"]["kind"], "royal_move")
        apply(state, "p0", tactic[0])
        self.assertEqual(state["units"][uid]["hex"], "6,2")

    def test_face_down_and_face_up_discards(self):
        state = sandbox()
        uid = place(state, "p0", "swordsman", "5,3")
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "move", "coin": coin, "unit": uid, "to": "5,4"})
        self.assertIn(coin, state["players"]["p0"]["discard_up"])
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "pass", "coin": coin})
        self.assertIn(coin, state["players"]["p0"]["discard_down"])

    def test_illegal_action_rejected(self):
        state = sandbox()
        _, err = WarChestGame.apply_action(state, "p1", {"type": "pass", "coin": "nope"})
        self.assertTrue(err)
        _, err = WarChestGame.apply_action(state, "p0", {"type": "move", "coin": "nope", "unit": "x", "to": "5,3"})
        self.assertTrue(err)
        _, err = WarChestGame.apply_action(state, "p0", {"type": "nonsense"})
        self.assertTrue(err)
        _, err = WarChestGame.apply_action(state, "p9", {"type": "pass", "coin": "nope"})
        self.assertTrue(err)

    def test_round_end_needs_every_player(self):
        state = new_state(2)
        while state["phase"] == "play":
            pid = state["current_turn"]
            apply(state, pid, {"type": "pass", "coin": state["players"][pid]["hand"][0]})
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(WarChestGame.get_legal_actions(state, "p0"), ["next_round"])
        events = apply(state, "p0", {"type": "next_round"})
        self.assertEqual(events, [{"type": "war_chest:next_round", "payload": {"player_id": "p0", "round": 1}}])
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["round_ready"], ["p0"])
        _, err = WarChestGame.apply_action(state, "p0", {"type": "next_round"})
        self.assertTrue(err)
        apply(state, "p1", {"type": "next_round"})
        self.assertEqual(state["phase"], "play")
        self.assertEqual(state["round"], 2)
        for pid in ("p0", "p1"):
            self.assertEqual(len(state["players"][pid]["hand"]), 3)
        self.assertEqual(state["current_turn"], state["initiative"])

    def test_victory_and_confirmations(self):
        state = sandbox()
        state["team_markers"]["0"] = 3
        uid = place(state, "p0", "swordsman", "4,4")
        coin = give_coin(state, "p0", "swordsman")
        events = apply(state, "p0", {"type": "control", "coin": coin, "unit": uid})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner_team"], 0)
        self.assertEqual(state["winner"], ["p0"])
        self.assertEqual(state["phase"], "game_over")
        self.assertTrue(any(e["type"] == "war_chest:game_over" for e in events))
        self.assertEqual(WarChestGame.get_legal_actions(state, "p0"), ["confirm_end"])
        apply(state, "p0", {"type": "confirm_end"})
        self.assertEqual(state["confirmed"], ["p0"])
        _, err = WarChestGame.apply_action(state, "p0", {"type": "confirm_end"})
        self.assertTrue(err)
        self.assertEqual(WarChestGame.get_legal_actions(state, "p0"), [])
        events = apply(state, "p1", {"type": "confirm_end"})
        self.assertEqual(events, [{"type": "war_chest:confirm_end", "payload": {"player_id": "p1", "round": 1}}])
        self.assertEqual(state["confirmed"], ["p0", "p1"])
        self.assertIsNone(active_player(state))
        self.assertEqual(len(state["result"]["teams"]), 2)

    def test_round_limit_decides_by_markers(self):
        state = new_state(2, max_rounds=10)
        state["round"] = 10
        state["control"]["4,4"] = 0
        while state["phase"] == "play":
            pid = state["current_turn"]
            apply(state, pid, {"type": "pass", "coin": state["players"][pid]["hand"][0]})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["result_reason"], "round_limit")
        self.assertEqual(state["winner_team"], 0)

    def test_serialize_roundtrip(self):
        state = new_state(2)
        payload = json.loads(json.dumps(WarChestGame.serialize(state)))
        restored = WarChestGame.deserialize(payload)
        self.assertEqual(restored["board"], state["board"])
        self.assertEqual(restored["players"]["p0"]["hand"], state["players"]["p0"]["hand"])


class UnitTacticTests(unittest.TestCase):
    def test_swordsman_follow_move(self):
        state = sandbox()
        uid = place(state, "p0", "swordsman", "5,3")
        enemy = place(state, "p1", "footman", "6,3", coins=2)
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "attack", "coin": coin, "unit": uid, "target": enemy})
        self.assertEqual(state["pending"][0]["kind"], "follow_move")
        self.assertEqual(state["pending"][0]["player_id"], "p0")
        self.assertIn("resolve", WarChestGame.get_legal_actions(state, "p0"))
        step = state["pending"][0]["id"]
        options = legal_actions(state, "p0")
        self.assertIn({"type": "resolve", "id": step, "skip": True}, options)
        apply(state, "p0", {"type": "resolve", "id": step, "to": "5,2"})
        self.assertEqual(state["units"][uid]["hex"], "5,2")
        self.assertFalse(state["pending"])

    def test_berserker_repeat_costs_a_coin_but_never_the_last(self):
        state = sandbox()
        uid = place(state, "p0", "berserker", "5,3", coins=2)
        coin = give_coin(state, "p0", "berserker")
        apply(state, "p0", {"type": "move", "coin": coin, "unit": uid, "to": "5,4"})
        self.assertEqual(state["pending"][0]["kind"], "berserker_repeat")
        step = state["pending"][0]["id"]
        apply(state, "p0", {"type": "resolve", "id": step, "maneuver": {"kind": "move", "to": "5,5"}})
        self.assertEqual(state["units"][uid]["hex"], "5,5")
        self.assertEqual(len(state["units"][uid]["coins"]), 1)
        self.assertFalse(state["pending"])
        # a single-coin berserker gets no repeat
        coin = give_coin(state, "p0", "berserker")
        apply(state, "p0", {"type": "move", "coin": coin, "unit": uid, "to": "5,6"})
        self.assertFalse(state["pending"])

    def test_berserker_checks_knight_after_paying_repeat_cost(self):
        for stack in (2, 3):
            with self.subTest(stack=stack):
                state = sandbox()
                attacker = place(state, "p0", "berserker", "5,3", coins=stack)
                knight = place(state, "p1", "knight", "6,3")
                coin = give_coin(state, "p0", "berserker")
                apply(state, "p0", {"type": "move", "coin": coin, "unit": attacker, "to": "5,4"})
                attack = {"type": "resolve", "id": state["pending"][0]["id"],
                          "maneuver": {"kind": "attack", "target": knight}}
                if stack == 2:
                    before = copy.deepcopy(state)
                    self.assertNotIn(attack, legal_actions(state, "p0"))
                    self.assertTrue(WarChestGame.apply_action(state, "p0", attack)[1])
                    self.assertEqual(state, before)
                else:
                    apply(state, "p0", attack)
                    self.assertNotIn(knight, state["units"])
                    self.assertEqual(len(state["units"][attacker]["coins"]), 2)

    def test_warrior_priest_bonus_coin(self):
        state = sandbox()
        uid = place(state, "p0", "warrior_priest", "5,3")
        enemy = place(state, "p1", "footman", "6,3", coins=2)
        coin = give_coin(state, "p0", "warrior_priest")
        apply(state, "p0", {"type": "attack", "coin": coin, "unit": uid, "target": enemy})
        self.assertEqual(state["pending"][0]["kind"], "bonus_action")
        bonus = state["pending"][0]["coin"]
        self.assertIn(bonus, state["coins"])
        acts = legal_actions(state, "p0")
        self.assertTrue(acts)
        apply(state, "p0", {"type": "pass", "coin": bonus})
        self.assertIn(bonus, state["players"]["p0"]["discard_down"])
        self.assertFalse(state["pending"])

    def test_royal_guard_defense_choice(self):
        state = sandbox()
        uid = place(state, "p0", "swordsman", "5,3", coins=2)
        guard = place(state, "p1", "royal_guard", "6,3", coins=1)
        state["players"]["p1"]["supply"].setdefault("royal_guard", []).append(wc._new_coin(state, "p1", "royal_guard"))
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "attack", "coin": coin, "unit": uid, "target": guard})
        self.assertEqual(state["pending"][0]["kind"], "defense")
        self.assertEqual(state["pending"][0]["player_id"], "p1")
        self.assertEqual(legal_actions(state, "p0"), [])
        step = state["pending"][0]["id"]
        apply(state, "p1", {"type": "resolve", "id": step, "choice": "supply"})
        self.assertEqual(len(state["units"][guard]["coins"]), 1)
        self.assertEqual(state["players"]["p1"]["supply"]["royal_guard"], [])
        # next time the unit coin is lost
        state["pending"] = []
        state["current_turn"] = "p0"
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "attack", "coin": coin, "unit": uid, "target": guard})
        self.assertNotIn(guard, state["units"])
        self.assertIsNone(state["board"]["6,3"])

    def test_mercenary_free_maneuver_after_recruit(self):
        state = sandbox()
        uid = place(state, "p0", "mercenary", "5,3")
        state["players"]["p0"]["supply"].setdefault("mercenary", []).append(wc._new_coin(state, "p0", "mercenary"))
        coin = give_coin(state, "p0", "footman")
        apply(state, "p0", {"type": "recruit", "coin": coin, "recruit": "mercenary"})
        self.assertEqual(state["pending"][0]["kind"], "free_maneuver")
        step = state["pending"][0]["id"]
        apply(state, "p0", {"type": "resolve", "id": step, "maneuver": {"kind": "move", "to": "5,2"}})
        self.assertEqual(state["units"][uid]["hex"], "5,2")
        self.assertFalse(state["pending"])

    def test_redeploy_footman_preserves_surviving_stack_after_reload(self):
        state = sandbox()
        first = place(state, "p0", "footman", "5,3")
        second = place(state, "p0", "footman", "5,2", coins=2)
        survivor = copy.deepcopy(state["units"][second])
        attacker = place(state, "p1", "knight", "6,3")
        coin = give_coin(state, "p1", "knight")
        apply(state, "p1", {"type": "attack", "coin": coin, "unit": attacker, "target": first})
        state = WarChestGame.deserialize(json.loads(json.dumps(WarChestGame.serialize(state))))
        coin = give_coin(state, "p0", "footman")
        apply(state, "p0", {"type": "deploy", "coin": coin, "hex": "4,1"})
        self.assertNotEqual(state["board"]["4,1"], second)
        self.assertEqual(state["units"][second], survivor)
        self.assertEqual(state["units"][state["board"]["4,1"]]["coins"], [coin])
        check_invariants(self, state)

    def test_mobilize_starts_with_selected_footman_then_resumes_after_defense(self):
        state = sandbox(4)
        first = place(state, "p0", "footman", "5,2")
        second = place(state, "p0", "footman", "5,3")
        guard = place(state, "p1", "royal_guard", "6,3")
        state["players"]["p1"]["supply"]["royal_guard"] = [wc._new_coin(state, "p1", "royal_guard")]
        give_coin(state, "p2", "scout")
        coin = give_coin(state, "p0", "footman")
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": second, "params": {"kind": "mobilize"}})
        self.assertEqual([step["unit"] for step in state["pending"]], [second, first])
        apply(state, "p0", {"type": "resolve", "id": state["pending"][0]["id"],
                            "maneuver": {"kind": "attack", "target": guard}})
        self.assertEqual(active_player(state), "p1")
        apply(state, "p1", {"type": "resolve", "id": state["pending"][0]["id"], "choice": "supply"})
        self.assertEqual(active_player(state), "p0")
        self.assertEqual(state["pending"][0]["unit"], first)
        apply(state, "p0", {"type": "resolve", "id": state["pending"][0]["id"], "skip": True})
        self.assertEqual(active_player(state), "p2")
        self.assertFalse(state["pending"])

    def test_footman_mobilize_moves_each_unit(self):
        state = sandbox()
        first = place(state, "p0", "footman", "5,3")
        second = place(state, "p0", "footman", "5,2")
        coin = give_coin(state, "p0", "footman")
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": first, "params": {"kind": "mobilize"}})
        self.assertEqual([s["kind"] for s in state["pending"]], ["footman_maneuver", "footman_maneuver"])
        apply(state, "p0", {"type": "resolve", "id": state["pending"][0]["id"], "maneuver": {"kind": "move", "to": "5,4"}})
        apply(state, "p0", {"type": "resolve", "id": state["pending"][0]["id"], "maneuver": {"kind": "move", "to": "5,1"}})
        self.assertEqual(state["units"][first]["hex"], "5,4")
        self.assertEqual(state["units"][second]["hex"], "5,1")
        self.assertFalse(state["pending"])

    def test_archer_strikes_at_two_but_cannot_attack_adjacent(self):
        state = sandbox()
        uid = place(state, "p0", "archer", "5,3")
        far = place(state, "p1", "footman", "5,1", coins=2)
        near = place(state, "p1", "footman", "6,3", coins=2)
        options = tactic_options(state, "p0", state["units"][uid])
        self.assertEqual([o["target"] for o in options], [far])
        coin = give_coin(state, "p0", "archer")
        acts = legal_actions(state, "p0")
        self.assertFalse(find(acts, type="attack"))
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": uid, "params": options[0]})
        self.assertEqual(len(state["units"][far]["coins"]), 1)
        self.assertEqual(len(state["units"][near]["coins"]), 2)

    def test_crossbowman_needs_empty_middle_and_keeps_normal_attack(self):
        state = sandbox()
        uid = place(state, "p0", "crossbowman", "5,3")
        clear_target = place(state, "p1", "footman", "5,1", coins=2)
        blocked_target = place(state, "p1", "footman", "7,3", coins=2)
        place(state, "p1", "footman", "6,3", coins=2)
        options = tactic_options(state, "p0", state["units"][uid])
        self.assertEqual([o["target"] for o in options], [clear_target])
        self.assertNotIn(blocked_target, [o["target"] for o in options])
        self.assertTrue(attack_targets(state, state["units"][uid]))
        coin = give_coin(state, "p0", "crossbowman")
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": uid, "params": options[0]})
        self.assertEqual(len(state["units"][clear_target]["coins"]), 1)

    def test_lancer_charges_in_a_straight_line_only(self):
        state = sandbox()
        uid = place(state, "p0", "lancer", "4,3")
        enemy = place(state, "p1", "footman", "6,3", coins=2)
        options = tactic_options(state, "p0", state["units"][uid])
        self.assertEqual(options, [{"kind": "charge", "path": ["5,3"], "target": enemy}])
        self.assertEqual(attack_targets(state, state["units"][uid]), [])
        coin = give_coin(state, "p0", "lancer")
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": uid, "params": options[0]})
        self.assertEqual(state["units"][uid]["hex"], "5,3")
        self.assertEqual(len(state["units"][enemy]["coins"]), 1)
        # two-space version
        state = sandbox()
        uid = place(state, "p0", "lancer", "3,3")
        enemy = place(state, "p1", "footman", "6,3", coins=2)
        options = tactic_options(state, "p0", state["units"][uid])
        self.assertEqual(options, [{"kind": "charge", "path": ["4,3", "5,3"], "target": enemy}])
        # a one-space charge only reaches the enemy right behind the first space
        state = sandbox()
        uid = place(state, "p0", "lancer", "3,3")
        near_enemy = place(state, "p1", "footman", "5,3", coins=2)
        options = tactic_options(state, "p0", state["units"][uid])
        self.assertEqual(options, [{"kind": "charge", "path": ["4,3"], "target": near_enemy}])

    def test_cavalry_charge_moves_then_attacks(self):
        state = sandbox()
        uid = place(state, "p0", "cavalry", "5,3")
        enemy = place(state, "p1", "footman", "7,3", coins=2)
        options = tactic_options(state, "p0", state["units"][uid])
        self.assertIn({"kind": "charge", "to": "6,3", "target": enemy}, options)
        coin = give_coin(state, "p0", "cavalry")
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": uid,
                            "params": {"kind": "charge", "to": "6,3", "target": enemy}})
        self.assertEqual(state["units"][uid]["hex"], "6,3")
        self.assertEqual(len(state["units"][enemy]["coins"]), 1)

    def test_light_cavalry_moves_exactly_two(self):
        state = sandbox()
        uid = place(state, "p0", "light_cavalry", "5,3")
        options = tactic_options(state, "p0", state["units"][uid])
        self.assertTrue(options)
        for option in options:
            self.assertEqual(len(option["path"]), 2)
            self.assertNotIn("5,3", option["path"])
        coin = give_coin(state, "p0", "light_cavalry")
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": uid, "params": options[0]})
        self.assertEqual(state["units"][uid]["hex"], options[0]["path"][-1])

    def test_ensign_orders_friendly_unit_within_two(self):
        state = sandbox()
        ensign = place(state, "p0", "ensign", "5,3")
        ally = place(state, "p0", "footman", "5,2")
        options = tactic_options(state, "p0", state["units"][ensign])
        moves = [o for o in options if o["ally"] == ally]
        self.assertIn({"kind": "order_move", "ally": ally, "to": "5,1"}, moves)
        for option in moves:
            self.assertLessEqual(wc._distance("5,3", option["to"]), 2)
        coin = give_coin(state, "p0", "ensign")
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": ensign,
                            "params": {"kind": "order_move", "ally": ally, "to": "5,1"}})
        self.assertEqual(state["units"][ally]["hex"], "5,1")
        self.assertEqual(state["units"][ensign]["hex"], "5,3")

    def test_marshal_orders_an_attack(self):
        state = sandbox()
        marshal = place(state, "p0", "marshal", "5,3")
        ally = place(state, "p0", "swordsman", "6,3")
        enemy = place(state, "p1", "footman", "7,3", coins=2)
        options = tactic_options(state, "p0", state["units"][marshal])
        self.assertEqual(options, [{"kind": "order_attack", "ally": ally, "target": enemy}])
        coin = give_coin(state, "p0", "marshal")
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": marshal, "params": options[0]})
        self.assertEqual(len(state["units"][enemy]["coins"]), 1)
        self.assertTrue(state["pending"])

    def test_pikeman_hits_adjacent_attackers_only(self):
        state = sandbox()
        uid = place(state, "p0", "swordsman", "5,3", coins=2)
        pike = place(state, "p1", "pikeman", "6,3", coins=2)
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "attack", "coin": coin, "unit": uid, "target": pike})
        self.assertEqual(len(state["units"][pike]["coins"]), 1)
        self.assertEqual(len(state["units"][uid]["coins"]), 1)
        # ranged strikes do not trigger the pike
        state = sandbox()
        archer = place(state, "p0", "archer", "5,3", coins=1)
        pike = place(state, "p1", "pikeman", "7,3", coins=2)
        options = tactic_options(state, "p0", state["units"][archer])
        coin = give_coin(state, "p0", "archer")
        apply(state, "p0", {"type": "tactic", "coin": coin, "unit": archer, "params": options[0]})
        self.assertEqual(len(state["units"][pike]["coins"]), 1)
        self.assertEqual(len(state["units"][archer]["coins"]), 1)

    def test_knight_needs_a_bolstered_attacker(self):
        state = sandbox()
        uid = place(state, "p0", "swordsman", "5,3", coins=1)
        knight = place(state, "p1", "knight", "6,3", coins=1)
        self.assertEqual(attack_targets(state, state["units"][uid]), [])
        state["units"][uid]["coins"].append(wc._new_coin(state, "p0", "swordsman"))
        self.assertEqual(attack_targets(state, state["units"][uid]), [knight])

    def test_scout_deploys_next_to_friends(self):
        state = sandbox()
        place(state, "p0", "footman", "5,3")
        targets = deploy_hexes(state, "p0", "scout")
        self.assertEqual(targets, ["4,1", "4,3", "4,4", "5,2", "5,4", "6,2", "6,3", "7,0"])
        self.assertNotIn("6,2", deploy_hexes(state, "p0", "swordsman"))


class PrivacyTests(unittest.TestCase):
    def test_public_view_hides_other_hands_and_bag_order(self):
        state = new_state(2)
        view = WarChestGame.get_public_view(state, "p0")
        blob = json.dumps(view)
        me = next(p for p in view["players"] if p["player_id"] == "p0")
        rival = next(p for p in view["players"] if p["player_id"] == "p1")
        self.assertEqual(len(me["hand"]), 3)
        self.assertIsNone(rival["hand"])
        self.assertIsInstance(rival["discard_down_count"], int)
        self.assertNotIn("bag", rival)
        for coin_id in state["players"]["p1"]["hand"] + state["players"]["p1"]["bag"]:
            self.assertNotIn(coin_id, blob)
        self.assertEqual(rival["bag_count"], len(state["players"]["p1"]["bag"]))
        self.assertNotIn("pending", state["players"]["p1"]["supply"])

    def test_public_view_is_a_copy(self):
        state = new_state(2)
        view = WarChestGame.get_public_view(state, "p0")
        view["board"][0]["key"] = "changed"
        view["players"][0]["hand"] = []
        self.assertNotEqual(state["board"], view["board"])
        self.assertEqual(len(state["players"]["p0"]["hand"]), 3)

    def test_bonus_coin_type_hidden_from_opponent(self):
        state = sandbox()
        uid = place(state, "p0", "warrior_priest", "5,3")
        enemy = place(state, "p1", "footman", "6,3", coins=2)
        coin = give_coin(state, "p0", "warrior_priest")
        apply(state, "p0", {"type": "attack", "coin": coin, "unit": uid, "target": enemy})
        mine = WarChestGame.get_public_view(state, "p0")["pending"]
        theirs = WarChestGame.get_public_view(state, "p1")["pending"]
        self.assertIsNotNone(mine["coin_type"])
        self.assertIsNone(theirs["coin_type"])


def check_invariants(testcase, state):
    board, units = state["board"], state["units"]
    for key, uid in board.items():
        if uid is not None:
            testcase.assertIn(uid, units)
            testcase.assertEqual(units[uid]["hex"], key)
    for uid, unit in units.items():
        testcase.assertTrue(unit["coins"])
        testcase.assertEqual(board[unit["hex"]], uid)
        for coin_id in unit["coins"]:
            testcase.assertIn(coin_id, state["coins"])
    for pid, player in state["players"].items():
        for coin_id in player["hand"] + player["bag"] + player["discard_up"] + player["discard_down"]:
            testcase.assertIn(coin_id, state["coins"])
            testcase.assertEqual(state["coins"][coin_id]["owner"], pid)
    for team in (0, 1):
        testcase.assertLessEqual(wc._markers_on_board(state, team), state["team_markers"][str(team)])
    for key, owner in state["control"].items():
        testcase.assertIn(key, LOCATION_HEXES)
        testcase.assertIn(owner, (0, 1))


def play_random(state, rng, max_steps=4000):
    steps = 0
    while steps < max_steps:
        steps += 1
        if state["game_over"]:
            for pid in state["order"]:
                if pid not in state["confirmed"]:
                    apply(state, pid, {"type": "confirm_end"})
            return state
        if state["phase"] == "round_end":
            for pid in state["order"]:
                if pid not in state["round_ready"]:
                    apply(state, pid, {"type": "next_round"})
            continue
        pid = active_player(state)
        testcase = unittest.TestCase()
        testcase.assertIsNotNone(pid)
        actions = legal_actions(state, pid)
        testcase.assertTrue(actions)
        apply(state, pid, rng.choice(actions))
        if state["phase"] != "draft":
            check_invariants(testcase, state)
    raise AssertionError("game did not finish")


class PlaythroughTests(unittest.TestCase):
    def test_random_playouts_finish(self):
        rng = random.Random(2026)
        for index, (count, mode) in enumerate([(2, "recommended"), (2, "random"), (2, "draft"),
                                               (4, "recommended"), (4, "draft")]):
            random.seed(100 + index)
            state = new_state(count, units_mode=mode, max_rounds=12)
            with self.subTest(count=count, mode=mode):
                play_random(state, rng)
                self.assertTrue(state["game_over"])
                self.assertIn(state["result_reason"], ("all_markers_placed", "round_limit", "no_coins"))

    def test_every_action_type_is_exercised(self):
        seen = set()
        for seed in range(1, 9):
            rng = random.Random(seed)
            random.seed(seed)
            state = new_state(2, units_mode="random", max_rounds=14)
            while not state["game_over"]:
                if state["phase"] == "round_end":
                    seen.add("next_round")
                    for pid in state["order"]:
                        if pid not in state["round_ready"]:
                            apply(state, pid, {"type": "next_round"})
                    continue
                pid = active_player(state)
                actions = legal_actions(state, pid)
                unseen = [a for a in actions if a["type"] not in seen]
                action = rng.choice(unseen if unseen and rng.random() < 0.6 else actions)
                seen.add(action["type"])
                apply(state, pid, action)
                check_invariants(self, state)
        expected = {"deploy", "bolster", "move", "attack", "control", "tactic", "pass", "initiative",
                    "recruit", "resolve", "next_round"}
        self.assertTrue(expected <= seen, f"never seen: {sorted(expected - seen)}")

    def test_simulate_action_does_not_touch_original(self):
        state = new_state(2)
        pid = active_player(state)
        action = legal_actions(state, pid)[0]
        before = copy.deepcopy(state)
        child = simulate_action(state, pid, action)
        self.assertEqual(state, before)
        self.assertNotEqual(child, before)


class AiTests(unittest.TestCase):
    def test_choose_action_is_legal_for_every_difficulty(self):
        for difficulty in ("easy", "normal", "hard"):
            random.seed(5)
            state = new_state(2, ai_difficulty=difficulty)
            pid = active_player(state)
            action = choose_action(state, pid)
            self.assertIn(action, legal_actions(state, pid))

    def test_choose_action_handles_pending_and_round_end(self):
        state = sandbox()
        uid = place(state, "p0", "swordsman", "5,3")
        enemy = place(state, "p1", "footman", "6,3", coins=2)
        coin = give_coin(state, "p0", "swordsman")
        apply(state, "p0", {"type": "attack", "coin": coin, "unit": uid, "target": enemy})
        action = choose_action(state, "p0")
        self.assertIn(action, legal_actions(state, "p0"))
        state["pending"] = []
        state["phase"] = "round_end"
        state["round_ready"] = []
        self.assertEqual(choose_action(state, "p0"), {"type": "next_round"})
        self.assertIsNone(choose_action(state, "p9"))

    def test_draft_choice_is_legal(self):
        random.seed(3)
        state = new_state(2, units_mode="draft", ai_difficulty="hard")
        pid = active_player(state)
        self.assertIn(choose_action(state, pid), legal_actions(state, pid))

    def test_bot_game_runs_to_the_end(self):
        random.seed(11)
        state = new_state(2, ai_difficulty="easy", max_rounds=10)
        steps = 0
        while not state["game_over"]:
            steps += 1
            self.assertLess(steps, 3000)
            if state["phase"] == "round_end":
                for pid in state["order"]:
                    if pid not in state["round_ready"]:
                        apply(state, pid, {"type": "next_round"})
                continue
            pid = active_player(state)
            action = choose_action(state, pid)
            self.assertIn(action, legal_actions(state, pid))
            apply(state, pid, action)
            check_invariants(self, state)

    def test_hard_bot_prefers_taking_a_location(self):
        state = sandbox()
        state["config"]["ai_difficulty"] = "hard"
        uid = place(state, "p0", "swordsman", "4,4")
        coin = give_coin(state, "p0", "swordsman")
        random.seed(1)
        action = choose_action(state, "p0")
        self.assertEqual(action, {"type": "control", "coin": coin, "unit": uid})

    def test_hard_bot_wins_instead_of_defending_after_game_over(self):
        state = sandbox()
        state["config"]["ai_difficulty"] = "hard"
        state["team_markers"] = {"0": 3, "1": 3}
        winner = place(state, "p0", "knight", "4,4")
        place(state, "p0", "swordsman", "5,2")
        place(state, "p1", "footman", "6,2")
        coin = give_coin(state, "p0", "knight")
        give_coin(state, "p0", "swordsman")
        self.assertEqual(choose_action(state, "p0"), {"type": "control", "coin": coin, "unit": winner})

    def test_bot_evaluates_only_legal_ranged_threats(self):
        state = sandbox()
        target = place(state, "p0", "footman", "5,3")
        unit = state["units"][target]
        safe = _unit_value(state, unit)
        shooter = place(state, "p1", "crossbowman", "7,3")
        self.assertLess(_unit_value(state, unit), safe)
        place(state, "p0", "scout", "6,3")
        self.assertEqual(_unit_value(state, unit), safe)
        state["units"][shooter]["type"] = "archer"
        self.assertLess(_unit_value(state, unit), safe)
        unit["type"] = "knight"
        self.assertEqual(_unit_value(state, unit), safe)

    def test_hard_bot_blocks_an_immediate_loss(self):
        state = sandbox()
        state["config"]["ai_difficulty"] = "hard"
        state["team_markers"]["1"] = 3
        # enemy is one control away from winning unless removed
        enemy = place(state, "p1", "footman", "4,4", coins=1)
        uid = place(state, "p0", "swordsman", "5,4")
        give_coin(state, "p0", "swordsman")
        random.seed(1)
        action = choose_action(state, "p0")
        self.assertEqual(action["type"], "attack")
        self.assertEqual(action["target"], enemy)


if __name__ == "__main__":
    unittest.main()
