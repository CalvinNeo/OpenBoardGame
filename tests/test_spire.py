"""Rules tests for Slay the Spire: The Board Game (尖塔奇兵)."""

import json
import unittest

from game.spire import (
    EVENTS,
    PRICES,
    SpireGame,
    _apply_poison,
    _damage_player,
    _end_combat,
    _enemy_targets,
    _enter_event,
    _enter_merchant,
    _enter_rewards,
    _finish_attack,
    _gain_relic,
    _heal_player,
    _hit_damage,
    _make_enemy,
    _node,
    _start_round,
    get_legal_actions,
)


def _players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index} for index in range(count)]


def _new_state(count=2, **overrides):
    config = {"ascension": 0, "acts": 1, "seed": 7}
    config.update(overrides)
    return SpireGame.init_game(config, _players(count))


def _act(state, player_id, action):
    events, error = SpireGame.apply_action(state, player_id, action)
    return events, error


def _to_combat(state):
    for index, player_id in enumerate(state["turn_order"]):
        _, error = _act(state, player_id, {
            "type": "choose_character",
            "character": "ironclad" if index % 2 == 0 else "silent",
        })
        if error:
            raise AssertionError(error)
    for player_id in state["turn_order"]:
        _, error = _act(state, player_id, {"type": "choose_blessing", "index": 0})
        if error:
            raise AssertionError(error)
    if state["phase"] != "combat":
        raise AssertionError(f"expected combat, got {state['phase']}")
    return state


def _resolve_room(state, player_id):
    """Finish whatever is pending for one player in the current room."""
    guard = 0
    while not state["room"]["done"][player_id] and guard < 12:
        guard += 1
        room = state["room"]
        if room["kind"] == "reward":
            pending = room["pending"][player_id]
            if not pending:
                break
            entry = pending[0]
            kind = entry["kind"]
            if kind == "boss_relic":
                _, error = _act(state, player_id, {"type": "claim_reward", "kind": kind, "index": 0})
            else:
                _, error = _act(state, player_id, {"type": "skip_reward", "kind": kind})
        elif room["kind"] == "merchant":
            _, error = _act(state, player_id, {"type": "leave_room"})
        elif room["kind"] == "campfire":
            _, error = _act(state, player_id, {"type": "campfire", "choice": "rest"})
        elif room["kind"] == "event":
            state["players"][player_id]["gold"] = 20
            state["players"][player_id]["hp"] = 50
            _, error = _act(state, player_id, {"type": "event_choice", "index": 0})
        else:
            break
        if error:
            raise AssertionError(error)
        if state["phase"] not in ("reward", "merchant", "campfire", "event"):
            break


class SpireSetupTests(unittest.TestCase):
    def test_init_rejects_bad_config_and_player_counts(self):
        with self.assertRaises(ValueError):
            SpireGame.init_game({"ascension": 9}, _players(1))
        with self.assertRaises(ValueError):
            SpireGame.init_game({"unknown": 1}, _players(1))
        with self.assertRaises(ValueError):
            SpireGame.init_game({}, _players(5))
        with self.assertRaises(ValueError):
            SpireGame.init_game({}, [])

    def test_character_choice_gates_blessing(self):
        state = _new_state(2)
        self.assertEqual(state["phase"], "setup")
        self.assertEqual(SpireGame.get_legal_actions(state, "p0"), ["choose_character"])
        self.assertIsNone(_act(state, "p0", {"type": "choose_character", "character": "ironclad"})[1])
        self.assertEqual(state["phase"], "setup")
        self.assertEqual(SpireGame.get_legal_actions(state, "p0"), [])
        self.assertIsNone(_act(state, "p1", {"type": "choose_character", "character": "silent"})[1])
        self.assertEqual(state["phase"], "blessing")
        self.assertEqual(len(state["players"]["p0"]["blessing_options"]), 3)
        self.assertIsNone(_act(state, "p0", {"type": "choose_blessing", "index": 0})[1])
        self.assertEqual(state["phase"], "blessing")
        self.assertIsNone(_act(state, "p1", {"type": "choose_blessing", "index": 1})[1])
        self.assertNotEqual(state["phase"], "blessing")

    def test_combat_opens_with_five_cards_three_energy_and_one_row_each(self):
        state = _to_combat(_new_state(2))
        for player_id in state["turn_order"]:
            player = state["players"][player_id]
            # Start-of-combat relics and blessings can add cards or Energy.
            self.assertGreaterEqual(len(player["hand"]), 5)
            self.assertGreaterEqual(player["energy"], 3)
            self.assertLessEqual(player["energy"], 6)
        rows = sorted(enemy["row"] for enemy in state["combat"]["enemies"])
        self.assertEqual(rows, [0, 1])
        self.assertEqual(state["combat"]["round"], 1)
        self.assertTrue(1 <= state["combat"]["die"] <= 6)

    def test_ascension_two_reduces_max_hp_and_potion_slots(self):
        state = _to_combat(_new_state(1, ascension=2))
        self.assertEqual(state["players"]["p0"]["max_hp"], 12)
        self.assertEqual(SpireGame.get_public_view(state, "p0")["potion_limit"], 2)


class SpireCombatMathTests(unittest.TestCase):
    def test_hit_damage_adds_strength_before_doubling(self):
        attacker = {"strength": 2, "weak": 0}
        self.assertEqual(_hit_damage(attacker, {"vulnerable": 0}, 3), 5)
        self.assertEqual(_hit_damage(attacker, {"vulnerable": 1}, 3), 10)

    def test_weak_and_vulnerable_cancel_each_other(self):
        weak = {"strength": 0, "weak": 1}
        self.assertEqual(_hit_damage(weak, {"vulnerable": 0}, 3), 2)
        self.assertEqual(_hit_damage({"strength": 0, "weak": 0}, {"vulnerable": 1}, 3), 6)
        self.assertEqual(_hit_damage(weak, {"vulnerable": 1}, 3), 3)

    def test_multi_hit_consumes_one_token_each(self):
        attacker = {"weak": 2}
        target = {"vulnerable": 2}
        _finish_attack(attacker, [target])
        self.assertEqual((attacker["weak"], target["vulnerable"]), (1, 1))

    def test_block_absorbs_damage_then_resets_next_round(self):
        state = _to_combat(_new_state(1))
        player = state["players"]["p0"]
        player["block"] = 3
        hp = player["hp"]
        _damage_player(state, player, 2, None)
        self.assertEqual((player["hp"], player["block"]), (hp, 1))
        _start_round(state)
        self.assertEqual(player["block"], 0)

    def test_barricade_keeps_block_between_rounds(self):
        state = _to_combat(_new_state(1))
        player = state["players"]["p0"]
        player["powers"].append({"kind": "barricade", "amount": 1})
        player["block"] = 5
        _start_round(state)
        self.assertEqual(player["block"], 5)

    def test_poison_is_capped_at_thirty_combined(self):
        state = _to_combat(_new_state(2))
        enemies = state["combat"]["enemies"]
        _apply_poison(state, enemies[0], 20)
        _apply_poison(state, enemies[1], 20)
        self.assertEqual(enemies[0]["poison"] + enemies[1]["poison"], 30)

    def test_enemies_hit_their_own_row_and_aoe_hits_everyone(self):
        state = _to_combat(_new_state(2))
        row_enemy = next(enemy for enemy in state["combat"]["enemies"] if enemy["row"] == 0)
        targets = _enemy_targets(state, row_enemy, {"damage": 3})
        self.assertEqual([player["player_id"] for player in targets], ["p0"])
        targets = _enemy_targets(state, row_enemy, {"damage": 2, "aoe": True})
        self.assertEqual(len(targets), 2)

    def test_boss_counts_as_every_row_and_picks_the_healthiest_player(self):
        state = _to_combat(_new_state(2))
        boss = _make_enemy(state, "guardian", -1, boss=True)
        state["players"]["p1"]["hp"] = 1
        targets = _enemy_targets(state, boss, {"damage": 3})
        self.assertEqual([player["player_id"] for player in targets], ["p0"])


class SpireCombatActionTests(unittest.TestCase):
    def test_play_card_spends_energy_and_discards(self):
        state = _to_combat(_new_state(1))
        player = state["players"]["p0"]
        player["hand"] = [{"uid": 9001, "id": "defend", "upgraded": False}]
        _, error = _act(state, "p0", {"type": "play_card", "card_uid": 9001})
        self.assertIsNone(error)
        player = state["players"]["p0"]
        self.assertEqual(player["energy"], 2)
        self.assertEqual(player["block"], 2)
        self.assertEqual(player["hand"], [])
        self.assertEqual([card["uid"] for card in player["discard"]], [9001])

    def test_unplayable_card_is_rejected_without_changing_state(self):
        state = _to_combat(_new_state(1))
        player = state["players"]["p0"]
        player["hand"] = [{"uid": 9003, "id": "daze", "upgraded": False}]
        before = SpireGame.serialize(state)
        _, error = _act(state, "p0", {"type": "play_card", "card_uid": 9003})
        self.assertIsNotNone(error)
        self.assertEqual(state, before)

    def test_unknown_or_illegal_action_is_rejected_without_changing_state(self):
        state = _to_combat(_new_state(1))
        before = SpireGame.serialize(state)
        self.assertIsNotNone(_act(state, "p0", {"type": "nope"})[1])
        self.assertIsNotNone(_act(state, "p0", {"type": "move", "node": "n1_0"})[1])
        self.assertEqual(state, before)

    def test_killing_the_last_enemy_opens_rewards(self):
        state = _to_combat(_new_state(1))
        enemy = state["combat"]["enemies"][0]
        enemy["hp"] = 1
        enemy["block"] = 0
        state["players"]["p0"]["hand"] = [{"uid": 9002, "id": "strike", "upgraded": False}]
        _, error = _act(state, "p0", {"type": "play_card", "card_uid": 9002, "target": enemy["uid"]})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "reward")
        self.assertIsNone(state["combat"])
        self.assertEqual(state["stats"]["kills"], 1)

    def test_end_turn_pauses_for_the_round_recap_before_the_next_round(self):
        state = _to_combat(_new_state(2))
        round_no = state["combat"]["round"]
        self.assertIsNone(_act(state, "p0", {"type": "end_turn"})[1])
        self.assertEqual(state["phase"], "combat")
        self.assertIsNone(_act(state, "p1", {"type": "end_turn"})[1])
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["combat"]["round"], round_no)
        summary = state["round_summary"]
        self.assertEqual(summary["round"], round_no)
        self.assertEqual([entry["player_id"] for entry in summary["players"]], ["p0", "p1"])
        self.assertTrue(summary["enemies"])
        self.assertEqual(get_legal_actions(state, "p0"), ["ack_round"])
        self.assertIsNone(_act(state, "p0", {"type": "ack_round"})[1])
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(get_legal_actions(state, "p0"), [])
        self.assertIsNone(_act(state, "p1", {"type": "ack_round"})[1])
        self.assertEqual(state["phase"], "combat")
        self.assertEqual(state["combat"]["round"], round_no + 1)
        self.assertIsNone(state["round_summary"])
        self.assertGreaterEqual(len(state["players"]["p0"]["hand"]), 5)

    def test_player_death_ends_the_run(self):
        state = _to_combat(_new_state(2))
        player = state["players"]["p0"]
        player["hp"] = 2
        player["block"] = 0
        _damage_player(state, player, 5, None)
        self.assertEqual(state["phase"], "final")
        self.assertFalse(state["won"])
        self.assertEqual(state["end_reason"], "death")
        self.assertEqual(state["players"]["p0"]["hp"], 0)

    def test_fairy_in_a_bottle_saves_the_player_once(self):
        state = _to_combat(_new_state(2))
        player = state["players"]["p0"]
        player["potions"].append({"uid": 500, "id": "fairy_in_a_bottle"})
        player["hp"] = 2
        player["block"] = 0
        _damage_player(state, player, 9, None)
        self.assertEqual(state["phase"], "combat")
        self.assertEqual(player["hp"], 5)
        self.assertEqual(player["potions"], [])

    def test_shivs_are_spent_as_free_attacks(self):
        state = _to_combat(_new_state(1))
        enemy = state["combat"]["enemies"][0]
        state["players"]["p0"]["shivs"] = 2
        hp = enemy["hp"]
        _, error = _act(state, "p0", {"type": "use_shiv", "target": enemy["uid"]})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["shivs"], 1)
        self.assertEqual(state["combat"]["enemies"][0]["hp"], hp - 1)


class SpireStatsTests(unittest.TestCase):
    def test_run_stats_track_plays_damage_and_kills(self):
        state = _to_combat(_new_state(1))
        enemy = state["combat"]["enemies"][0]
        enemy["hp"] = 1
        enemy["block"] = 0
        state["players"]["p0"]["hand"] = [{"uid": 9101, "id": "strike", "upgraded": False}]
        self.assertIsNone(_act(state, "p0", {"type": "play_card", "card_uid": 9101, "target": enemy["uid"]})[1])
        stats = state["stats"]
        self.assertEqual(stats["plays"]["p0"], 1)
        self.assertGreaterEqual(stats["damage"]["p0"], 1)
        self.assertEqual(stats["kills_by"]["p0"], 1)
        self.assertEqual(stats["kills"], 1)
        self.assertEqual(stats["combats"], 1)

    def test_damage_taken_and_healing_are_tracked_per_player(self):
        state = _to_combat(_new_state(1))
        player = state["players"]["p0"]
        player["block"] = 2
        hp = player["hp"]
        _damage_player(state, player, 5, None)
        self.assertEqual(player["hp"], hp - 3)
        self.assertEqual(state["stats"]["damage_taken"]["p0"], 3)
        _heal_player(state, player, 2)
        self.assertEqual(player["hp"], hp - 1)
        self.assertEqual(state["stats"]["healed"]["p0"], 2)
        _heal_player(state, player, 99)
        self.assertEqual(state["stats"]["healed"]["p0"], 2 + (player["max_hp"] - (hp - 1)))

    def test_elite_and_boss_wins_are_counted(self):
        for kind, key in (("elite", "elites"), ("boss", "bosses")):
            state = _to_combat(_new_state(1))
            state["combat"]["kind"] = kind
            for enemy in state["combat"]["enemies"]:
                enemy["dead"] = True
            _end_combat(state)
            self.assertEqual(state["stats"][key], 1)


class SpireMapAndRoomTests(unittest.TestCase):
    def test_map_vote_resolves_by_majority(self):
        state = _to_combat(_new_state(3))
        state["combat"] = None
        state["room"] = None
        state["phase"] = "map"
        current = _node(state, state["map"]["current"])
        current["next"] = ["n1_0", "n1_2"]
        self.assertIsNone(_act(state, "p0", {"type": "move", "node": "n1_0"})[1])
        self.assertEqual(SpireGame.get_legal_actions(state, "p0"), [])
        self.assertIsNone(_act(state, "p1", {"type": "move", "node": "n1_2"})[1])
        self.assertEqual(state["map"]["current"], current["id"])
        self.assertIsNone(_act(state, "p2", {"type": "move", "node": "n1_0"})[1])
        self.assertEqual(state["map"]["current"], "n1_0")
        self.assertIn("n1_0", state["map"]["visited"])
        self.assertEqual(state["map"]["votes"], {})

    def test_map_vote_tie_goes_to_the_earliest_voter(self):
        state = _to_combat(_new_state(2))
        state["combat"] = None
        state["room"] = None
        state["phase"] = "map"
        _node(state, state["map"]["current"])["next"] = ["n1_0", "n1_2"]
        self.assertIsNone(_act(state, "p0", {"type": "move", "node": "n1_2"})[1])
        self.assertIsNone(_act(state, "p1", {"type": "move", "node": "n1_0"})[1])
        self.assertEqual(state["map"]["current"], "n1_2")

    def test_reward_claim_adds_a_card_and_skip_clears_the_entry(self):
        state = _to_combat(_new_state(2))
        _enter_rewards(state, "encounter")
        self.assertEqual(state["phase"], "reward")
        kinds = [entry["kind"] for entry in state["room"]["pending"]["p0"]]
        self.assertIn("card", kinds)
        deck_before = len(state["players"]["p0"]["deck"])
        self.assertIsNone(_act(state, "p0", {"type": "claim_reward", "kind": "card", "index": 0})[1])
        self.assertEqual(len(state["players"]["p0"]["deck"]), deck_before + 1)
        self.assertIsNotNone(_act(state, "p0", {"type": "claim_reward", "kind": "card", "index": 0})[1])
        for entry in list(state["room"]["pending"]["p0"]):
            self.assertIsNone(_act(state, "p0", {"type": "skip_reward", "kind": entry["kind"]})[1])
        self.assertTrue(state["room"]["done"]["p0"])
        self.assertEqual(state["phase"], "reward")
        _resolve_room(state, "p1")
        self.assertEqual(state["phase"], "map")

    def test_boss_rewards_lead_to_act_transition_then_next_act_heals_everyone(self):
        state = _to_combat(_new_state(2, acts=3))
        _enter_rewards(state, "boss")
        self.assertGreaterEqual(len(state["room"]["boss_relics"]), 3)
        for player_id in state["turn_order"]:
            state["players"][player_id]["hp"] = 3
            _resolve_room(state, player_id)
        self.assertEqual(state["phase"], "act_transition")
        self.assertIsNone(_act(state, "p0", {"type": "next_act"})[1])
        self.assertEqual(SpireGame.get_legal_actions(state, "p0"), [])
        self.assertIsNone(_act(state, "p1", {"type": "next_act"})[1])
        self.assertEqual(state["act"], 2)
        self.assertEqual(state["phase"], "combat")
        for player_id in state["turn_order"]:
            player = state["players"][player_id]
            self.assertEqual(player["hp"], player["max_hp"])

    def test_merchant_buys_relic_and_card_and_removes_once(self):
        state = _to_combat(_new_state(2))
        _enter_merchant(state)
        state["players"]["p0"]["gold"] = 40
        relic = state["room"]["relics"][0]
        self.assertIsNone(_act(state, "p0", {"type": "buy_item", "kind": "relic", "slot": 0})[1])
        self.assertIn(relic["id"], state["players"]["p0"]["relics"])
        self.assertEqual(state["players"]["p0"]["gold"], 40 - relic["cost"])
        deck_before = len(state["players"]["p0"]["deck"])
        self.assertIsNone(_act(state, "p0", {"type": "buy_item", "kind": "card", "slot": 0})[1])
        self.assertEqual(len(state["players"]["p0"]["deck"]), deck_before + 1)
        gold = state["players"]["p0"]["gold"]
        remove_cost = PRICES["remove"]
        uid = state["players"]["p0"]["deck"][0]["uid"]
        self.assertIsNone(_act(state, "p0", {"type": "buy_item", "kind": "remove", "slot": 0, "card_uid": uid})[1])
        self.assertEqual(state["players"]["p0"]["gold"], gold - remove_cost)
        uid = state["players"]["p0"]["deck"][0]["uid"]
        self.assertIsNotNone(_act(state, "p0", {"type": "buy_item", "kind": "remove", "slot": 0, "card_uid": uid})[1])
        for player_id in state["turn_order"]:
            self.assertIsNone(_act(state, player_id, {"type": "leave_room"})[1])
        self.assertEqual(state["phase"], "map")

    def test_campfire_rest_heals_and_smith_upgrades(self):
        state = _to_combat(_new_state(2))
        state["combat"] = None
        state["phase"] = "campfire"
        state["room"] = {"kind": "campfire", "done": {pid: False for pid in state["turn_order"]}}
        state["players"]["p0"]["hp"] = 5
        self.assertIsNone(_act(state, "p0", {"type": "campfire", "choice": "rest"})[1])
        self.assertEqual(state["players"]["p0"]["hp"], 8)
        card = state["players"]["p1"]["deck"][0]
        self.assertIsNone(_act(state, "p1", {"type": "campfire", "choice": "smith", "card_uid": card["uid"]})[1])
        self.assertTrue(state["players"]["p1"]["deck"][0]["upgraded"])
        self.assertEqual(state["phase"], "map")

    def test_coffee_dripper_blocks_resting(self):
        state = _to_combat(_new_state(1))
        state["combat"] = None
        state["phase"] = "campfire"
        state["room"] = {"kind": "campfire", "done": {"p0": False}}
        state["players"]["p0"]["relics"].append("coffee_dripper")
        self.assertIsNotNone(_act(state, "p0", {"type": "campfire", "choice": "rest"})[1])
        self.assertFalse(state["room"]["done"]["p0"])

    def test_event_choice_resolves_for_everyone(self):
        state = _to_combat(_new_state(2))
        state["combat"] = None
        _enter_event(state)
        self.assertEqual(state["phase"], "event")
        self.assertIn(state["room"]["event"], EVENTS)
        for player_id in state["turn_order"]:
            _resolve_room(state, player_id)
        self.assertEqual(state["phase"], "map")

    def test_relic_pickup_hook_applies(self):
        state = _to_combat(_new_state(1))
        player = state["players"]["p0"]
        before = player["max_hp"]
        self.assertTrue(_gain_relic(state, player, "strawberry"))
        self.assertEqual(player["max_hp"], before + 2)
        self.assertFalse(_gain_relic(state, player, "strawberry"))


class SpireViewAndBotTests(unittest.TestCase):
    def test_public_view_hides_other_hands_and_stays_small(self):
        state = _to_combat(_new_state(2))
        view = SpireGame.get_public_view(state, "p0")
        me = next(player for player in view["players"] if player["player_id"] == "p0")
        other = next(player for player in view["players"] if player["player_id"] == "p1")
        self.assertGreaterEqual(len(me["hand"]), 5)
        self.assertEqual(other["hand"], [])
        self.assertEqual(other["deck"], [])
        self.assertEqual(other["blessing_options"], [])
        self.assertGreaterEqual(other["hand_count"], 5)
        enemy = view["combat"]["enemies"][0]
        self.assertIn("intent_text", enemy)
        self.assertIn("targets", enemy)
        self.assertNotIn("cards", view["catalog"])
        self.assertLess(len(json.dumps(view, ensure_ascii=False)), 40000)

    def test_serialize_round_trip_keeps_the_game_playable(self):
        state = _to_combat(_new_state(2))
        restored = SpireGame.deserialize(SpireGame.serialize(state))
        self.assertEqual(SpireGame.get_public_view(restored, "p0")["phase"], "combat")
        self.assertIsNone(_act(restored, "p0", {"type": "end_turn"})[1])

    def test_bots_finish_full_games_with_legal_actions(self):
        for seed in (1, 2, 3):
            state = _new_state(2, seed=seed, acts=1)
            steps = 0
            while not state["game_over"] and steps < 4000:
                acted = False
                for player_id in state["turn_order"]:
                    legal = SpireGame.get_legal_actions(state, player_id)
                    if not legal:
                        continue
                    action = SpireGame.bot_move(state, player_id)
                    self.assertIsNotNone(action, f"bot stalled in {state['phase']}")
                    self.assertIn(action["type"], legal)
                    _, error = _act(state, player_id, action)
                    self.assertIsNone(error)
                    steps += 1
                    acted = True
                    break
                self.assertTrue(acted, f"no legal action in {state['phase']}")
            self.assertTrue(state["game_over"], f"seed {seed} did not finish")
            self.assertGreater(state["stats"]["combats"], 0)


if __name__ == "__main__":
    unittest.main()
