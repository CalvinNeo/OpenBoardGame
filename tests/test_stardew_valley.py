"""Rule, flow, privacy, and bot tests for Stardew Valley: The Board Game."""
import copy
import json
import unittest

from game import stardew_valley as sv
from game.stardew_valley import ACTION_SCHEMA, CONFIG_SCHEMA, StardewValleyGame

G = StardewValleyGame


def make_state(count=2, bots=False, seed="t1", length="standard", difficulty="sprout"):
    players = [
        {"player_id": "p%d" % index, "name": "P%d" % index, "seat": index, "is_bot": bots}
        for index in range(count)
    ]
    return G.init_game({"seed": seed, "length": length, "difficulty": difficulty}, players)


def apply(state, pid, action):
    events, error = G.apply_action(state, pid, action)
    return events, error


def settle(state, max_steps=200):
    """Resolve prompts and overflows until a real turn decision is pending."""
    for _ in range(max_steps):
        if state["game_over"]:
            return
        actor = sv._actor(state)
        if actor is None:
            return
        legal = G.get_legal_actions(state, actor)
        if "resolve" in legal:
            pending = state["pending"]
            kind = pending["kind"]
            if kind in ("quality", "crow"):
                action = {"type": "resolve", "kind": kind, "slot": pending["slots"][0]}
            elif kind == "upgrade":
                action = {"type": "resolve", "kind": kind, "card": pending["cards"][0]}
            elif kind == "mine":
                action = {"type": "resolve", "kind": kind, "option": 0}
            elif kind == "friend":
                action = {"type": "resolve", "kind": kind, "gift": None}
            else:
                raise AssertionError("unknown prompt " + str(kind))
        elif "overflow" in legal:
            combined = state["players"][actor]["inventory"] + state["overflow"][actor]
            action = {"type": "overflow", "keep": combined[:sv._capacity(state, actor)]}
        else:
            return
        _, error = apply(state, actor, action)
        if error:
            raise AssertionError(error)


def start_game(state):
    """Pick roles for everyone and clear round-start prompts."""
    for pid in state["turn_order"]:
        _, error = apply(state, pid, {"type": "choose_role", "profession": "farmer",
                                      "tool": "watering_can"})
        if error:
            raise AssertionError(error)
    settle(state)
    return state["current_turn"]


def ready_turn(count=2, seed="t1", difficulty="sprout", length="standard"):
    state = make_state(count=count, seed=seed, difficulty=difficulty, length=length)
    current = start_game(state)
    state["joja"] = []
    return state, current


def resource_for(cat):
    """A representative inventory entry for a bundle/goal category."""
    if cat == "gold":
        return None
    for key, meta in sv._data()["resources"].items():
        if cat == "crab":
            if meta["cat"] == "fish" and meta.get("water") == "crab":
                return key
        elif cat == "legendary":
            if meta["cat"] == "fish" and meta.get("legendary"):
                return key
        elif meta["cat"] == cat and not meta.get("legendary") and meta.get("water") != "crab":
            return key
    raise AssertionError("no resource for " + str(cat))


def run_bot_game(count, seed, length="standard", difficulty="sprout", max_steps=6000):
    state = make_state(count=count, bots=True, seed=seed, length=length, difficulty=difficulty)
    steps = 0
    while steps < max_steps and not state["game_over"]:
        actor = None
        for pid in state["turn_order"]:
            if G.get_legal_actions(state, pid):
                actor = pid
                break
        if actor is None:
            break
        action = G.bot_move(state, actor)
        if action is None:
            raise AssertionError("bot produced no action for " + actor)
        action = dict(action)
        action.pop("delay_ms", None)
        _, error = apply(state, actor, action)
        if error:
            raise AssertionError("bot action rejected: %s %s" % (action, error))
        steps += 1
    return state, steps


class SetupTests(unittest.TestCase):
    def test_player_count_limits(self):
        with self.assertRaises(ValueError):
            G.init_game({}, [])
        with self.assertRaises(ValueError):
            make_state(count=5)

    def test_duplicate_player_ids_are_rejected(self):
        players = [{"player_id": "p0", "name": "A", "seat": 0},
                   {"player_id": "p0", "name": "B", "seat": 1}]
        with self.assertRaises(ValueError):
            G.init_game({}, players)

    def test_invalid_configuration_is_rejected(self):
        players = [{"player_id": "p0", "name": "P0", "seat": 0}]
        for bad in ({"length": "long"}, {"difficulty": "hard"}, {"extra": 1},
                    {"seed": ""}, {"seed": True}, {"seed": 1.5}):
            with self.subTest(config=bad):
                with self.assertRaises(ValueError):
                    G.init_game(bad, players)

    def test_standard_setup_sizes(self):
        state = make_state(length="standard")
        self.assertEqual(state["total_rounds"], 16)
        self.assertEqual(state["cards_per_season"], 4)
        self.assertEqual(len(state["goals"]), 4)
        self.assertEqual(len(set(state["goals"])), 4)
        self.assertEqual(len(state["bundles"]), 6)
        self.assertEqual(state["config"]["difficulty"], "sprout")

    def test_short_setup_sizes(self):
        state = make_state(length="short")
        self.assertEqual(state["total_rounds"], 8)
        self.assertEqual(state["cards_per_season"], 2)
        self.assertEqual(len(state["goals"]), 2)
        self.assertEqual(len(state["bundles"]), 3)

    def test_default_difficulty_is_sprout(self):
        players = [{"player_id": "p0", "name": "P0", "seat": 0}]
        state = G.init_game(None, players)
        self.assertEqual(state["config"], {"length": "standard", "difficulty": "sprout"})

    def test_same_seed_builds_the_same_valley(self):
        first = make_state(seed="abc")
        second = make_state(seed="abc")
        other = make_state(seed="xyz")
        self.assertEqual(first["goals"], second["goals"])
        self.assertEqual(first["season_deck"], second["season_deck"])
        self.assertEqual(first["bundles"], second["bundles"])
        self.assertFalse(first["goals"] == other["goals"]
                         and first["season_deck"] == other["season_deck"])

    def test_goals_scale_with_player_count(self):
        for count in (1, 2, 3, 4):
            with self.subTest(players=count):
                state = make_state(count=count, seed="scale")
                view = G.get_public_view(state, "p0")
                self.assertEqual(len(view["goals"]), 4)
                for goal in view["goals"]:
                    meta = sv._catalog()["goals"][goal["id"]]
                    expected = meta.get("fixed") or meta.get("per_player", 1) * count
                    self.assertEqual(goal["target"], expected)

    def test_setup_requires_a_role_from_every_player_in_order(self):
        state = make_state(count=2)
        self.assertEqual(state["phase"], "setup")
        self.assertEqual(G.get_legal_actions(state, "p0"), ["choose_role"])
        self.assertEqual(G.get_legal_actions(state, "p1"), [])
        _, error = apply(state, "p0", {"type": "choose_role", "profession": "farmer"})
        self.assertIsNotNone(error)
        _, error = apply(state, "p0", {"type": "choose_role", "profession": "farmer",
                                       "tool": "watering_can"})
        self.assertIsNone(error)
        self.assertEqual(G.get_legal_actions(state, "p1"), ["choose_role"])
        _, error = apply(state, "p1", {"type": "choose_role", "profession": "miner",
                                       "tool": "pickaxe"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "action")
        self.assertEqual(state["round"], 1)

    def test_schemas_cover_every_action_and_config_key(self):
        types = set(ACTION_SCHEMA["properties"]["type"]["enum"])
        self.assertEqual(types, set(sv.ACTION_TYPES))
        self.assertEqual(ACTION_SCHEMA["required"], ["type"])
        self.assertFalse(ACTION_SCHEMA["additionalProperties"])
        self.assertEqual(set(CONFIG_SCHEMA["properties"]), {"length", "difficulty", "seed"})
        self.assertEqual(CONFIG_SCHEMA["properties"]["difficulty"]["default"], "sprout")

    def test_server_hooks_keep_seeds_private(self):
        hooks = G.SERVER_HOOKS
        self.assertIs(hooks, sv.SERVER_HOOKS)
        self.assertTrue(hooks.hide_config_seed)
        self.assertTrue(hooks.restore_for_reconnect)


class ActionTests(unittest.TestCase):
    def test_failed_action_leaves_state_untouched(self):
        state, current = ready_turn()
        before = json.dumps(G.serialize(state), sort_keys=True)
        attempts = [
            {"type": "act", "location": "farm", "act": "mine"},
            {"type": "act", "act": "water"},
            {"type": "move", "to": "town"},
            {"type": "nope"},
            {"type": "act", "location": "town", "act": "community",
             "ops": [{"op": "reveal", "room": "crafts"}]},
        ]
        for action in attempts:
            with self.subTest(action=action):
                events, error = apply(state, current, action)
                self.assertTrue(error)
                self.assertEqual(events, [])
                self.assertEqual(json.dumps(G.serialize(state), sort_keys=True), before)

    def test_unknown_player_has_no_actions(self):
        state, _ = ready_turn()
        self.assertEqual(G.get_legal_actions(state, "ghost"), [])
        events, error = apply(state, "ghost", {"type": "end_turn"})
        self.assertEqual(events, [])
        self.assertIsNotNone(error)

    def test_only_the_current_player_can_act(self):
        state, current = ready_turn()
        other = [pid for pid in state["turn_order"] if pid != current][0]
        self.assertEqual(G.get_legal_actions(state, other), [])
        _, error = apply(state, other, {"type": "act", "location": "farm", "act": "water"})
        self.assertIsNotNone(error)

    def test_first_action_places_the_farmer_and_spends_one_action(self):
        state, current = ready_turn()
        self.assertIsNone(state["players"][current]["location"])
        before = state["actions_left"]
        _, error = apply(state, current, {"type": "act", "location": "farm", "act": "water"})
        self.assertIsNone(error)
        self.assertEqual(state["players"][current]["location"], "farm")
        self.assertEqual(state["actions_left"], before - 1)
        self.assertIn("move", G.get_legal_actions(state, current))
        settle(state)
        _, error = apply(state, current, {"type": "act", "location": "farm", "act": "water"})
        self.assertIsNone(error)
        self.assertEqual(state["turn_stage"], "end")
        self.assertNotIn("act", G.get_legal_actions(state, current))
        self.assertIn("end_turn", G.get_legal_actions(state, current))

    def test_move_between_actions_and_forage_along_the_path(self):
        state, current = ready_turn()
        _, error = apply(state, current, {"type": "act", "location": "farm", "act": "water"})
        self.assertIsNone(error)
        settle(state)
        spot = state["forage"]["f1"]
        spot.update({"kind": "forage", "taken": False, "res": "dandelion", "bonus": None})
        _, error = apply(state, current, {"type": "move", "to": "mountain", "forage": []})
        self.assertIsNotNone(error)  # the mountain is not next to the farm
        _, error = apply(state, current, {"type": "move", "to": "forest", "forage": ["f1"]})
        self.assertIsNone(error)
        self.assertEqual(state["players"][current]["location"], "forest")
        self.assertTrue(state["forage"]["f1"]["taken"])
        self.assertIn("dandelion", state["players"][current]["inventory"])
        self.assertEqual(state["moves_left"], 0)
        _, error = apply(state, current, {"type": "move", "to": "beach", "forage": []})
        self.assertIsNotNone(error)

    def test_forage_limit_is_enforced(self):
        state, current = ready_turn()
        apply(state, current, {"type": "act", "location": "farm", "act": "water"})
        settle(state)
        for spot_id in ("f1", "t1"):
            state["forage"][spot_id].update({"taken": False})
        _, error = apply(state, current, {"type": "move", "to": "forest", "forage": ["f1", "t1"]})
        self.assertIsNotNone(error)

    def test_bundle_reveal_costs_one_heart_per_player(self):
        state, current = ready_turn(count=2)
        room = next(iter(state["bundles"]))
        action = {"type": "act", "location": "town", "act": "community",
                  "ops": [{"op": "reveal", "room": room}]}
        _, error = apply(state, current, action)
        self.assertIsNotNone(error)
        state["shared"]["hearts"] = 3
        _, error = apply(state, current, action)
        self.assertIsNone(error)
        self.assertTrue(state["bundles"][room]["revealed"])
        self.assertEqual(state["shared"]["hearts"], 1)

    def test_bundle_donation_completes_the_room_and_rewards_an_item(self):
        state, current = ready_turn(count=2)
        room = next(iter(state["bundles"]))
        state["bundles"][room]["revealed"] = True
        card = sv._bundle_card(room, state["bundles"][room]["card"])
        items = []
        gold = 0
        for req in card["req"]:
            need = int(req["n"]) * 2
            if req["cat"] == "gold":
                gold += need
            else:
                items.extend([resource_for(req["cat"])] * need)
        state["players"][current]["inventory"] = list(items)
        state["shared"]["gold"] = gold + 5
        _, error = apply(state, current, {
            "type": "act", "location": "town", "act": "community",
            "ops": [{"op": "donate", "room": room, "items": items, "gold": gold}],
        })
        self.assertIsNone(error)
        self.assertTrue(state["bundles"][room]["done"])
        self.assertEqual(state["shared"]["gold"], 5)
        self.assertEqual(state["players"][current]["inventory"], [])
        self.assertTrue(state["players"][current]["items"])

    def test_bundle_rejects_items_that_do_not_fit(self):
        state, current = ready_turn(count=2)
        room = next(iter(state["bundles"]))
        state["bundles"][room]["revealed"] = True
        state["players"][current]["inventory"] = ["bug_meat"]
        _, error = apply(state, current, {
            "type": "act", "location": "town", "act": "community",
            "ops": [{"op": "donate", "room": room, "items": ["bug_meat"]}],
        })
        self.assertIsNotNone(error)
        self.assertFalse(state["bundles"][room]["done"])

    def test_bundle_replace_costs_hearts_and_resets_donations(self):
        state, current = ready_turn(count=2)
        room = next(room_id for room_id, bundle in state["bundles"].items()
                    if state["bundle_pool"].get(room_id))
        bundle = state["bundles"][room]
        bundle["revealed"] = True
        bundle["donated"] = {"wood": 1}
        old_card = bundle["card"]
        state["shared"]["hearts"] = 2
        _, error = apply(state, current, {
            "type": "act", "location": "town", "act": "community",
            "ops": [{"op": "replace", "room": room}],
        })
        self.assertIsNone(error)
        replaced = state["bundles"][room]
        self.assertNotEqual(replaced["card"], old_card)
        self.assertEqual(replaced["donated"], {})
        self.assertEqual(state["shared"]["hearts"], 0)

    def test_shop_buys_seeds_and_sells_resources(self):
        state, current = ready_turn()
        state["shared"]["gold"] = 5
        options = [crop for crop in sv._seed_options(state)
                   if state["field"][int(sv._meta(crop)["field"]) - 1] is None]
        self.assertTrue(options)
        crop = options[0]
        slot = int(sv._meta(crop)["field"]) - 1
        _, error = apply(state, current, {"type": "act", "location": "town", "act": "shop",
                                          "buy": [crop]})
        self.assertIsNone(error)
        self.assertEqual(state["field"][slot]["res"], crop)
        self.assertEqual(state["shared"]["gold"], 4)
        state["players"][current]["inventory"] = ["wood"]
        _, error = apply(state, current, {"type": "act", "location": "town", "act": "shop",
                                          "sell": ["wood"]})
        self.assertIsNone(error)
        self.assertEqual(state["shared"]["gold"], 4 + int(sv._meta("wood")["value"]))
        self.assertEqual(state["players"][current]["inventory"], [])

    def test_mine_roll_creates_a_choice_and_resolving_spends_an_action(self):
        state, current = ready_turn()
        before = state["actions_left"]
        _, error = apply(state, current, {"type": "act", "location": "mountain", "act": "mine"})
        self.assertIsNone(error)
        pending = state["pending"]
        self.assertEqual(pending["kind"], "mine")
        self.assertEqual(pending["player"], current)
        self.assertTrue(pending["options"])
        self.assertEqual(state["actions_left"], before)
        self.assertEqual(G.get_legal_actions(state, current), ["resolve"])
        _, error = apply(state, current, {"type": "resolve", "kind": "mine", "option": 0})
        self.assertIsNone(error)
        self.assertIsNone(state["pending"])
        self.assertEqual(state["actions_left"], before - 1)

    def test_friend_gift_earns_hearts_and_can_be_declined(self):
        state, current = ready_turn()
        state["players"][current]["inventory"] = ["dandelion", "wood"]
        _, error = apply(state, current, {"type": "act", "location": "town", "act": "friend"})
        self.assertIsNone(error)
        pending = state["pending"]
        self.assertEqual(pending["kind"], "friend")
        villager_id = pending["villager"]
        self.assertTrue(pending["giftable"])
        hearts = state["shared"]["hearts"]
        _, error = apply(state, current, {"type": "resolve", "kind": "friend",
                                          "gift": pending["giftable"][0]})
        self.assertIsNone(error)
        self.assertIn(villager_id, state["players"][current]["friends"])
        self.assertGreaterEqual(state["shared"]["hearts"] - hearts, 1)
        settle(state)
        _, error = apply(state, current, {"type": "act", "location": "town", "act": "friend"})
        self.assertIsNone(error)
        before = len(state["players"][current]["friends"])
        _, error = apply(state, current, {"type": "resolve", "kind": "friend", "gift": None})
        self.assertIsNone(error)
        self.assertEqual(len(state["players"][current]["friends"]), before)

    def test_friend_rejects_a_gift_outside_the_offer(self):
        state, current = ready_turn()
        state["players"][current]["inventory"] = ["bug_meat"]
        apply(state, current, {"type": "act", "location": "town", "act": "friend"})
        pending = state["pending"]
        self.assertEqual(pending["kind"], "friend")
        self.assertNotIn("bug_meat", pending["giftable"])
        _, error = apply(state, current, {"type": "resolve", "kind": "friend", "gift": "bug_meat"})
        self.assertIsNotNone(error)
        self.assertEqual(state["pending"]["kind"], "friend")

    def test_museum_donation_gives_a_heart_per_item(self):
        state, current = ready_turn()
        state["players"][current]["inventory"] = ["quartz", "ancient_doll", "wood"]
        hearts = state["shared"]["hearts"]
        _, error = apply(state, current, {"type": "act", "location": "forge", "act": "museum",
                                          "items": ["quartz", "wood"]})
        self.assertIsNotNone(error)
        _, error = apply(state, current, {"type": "act", "location": "forge", "act": "museum",
                                          "items": ["quartz", "ancient_doll"]})
        self.assertIsNone(error)
        self.assertEqual(state["museum"]["donated"], 2)
        self.assertEqual(state["shared"]["hearts"], hearts + 2)
        self.assertEqual(state["players"][current]["inventory"], ["wood"])

    def test_building_and_animals_follow_the_build_chain(self):
        state, current = ready_turn()
        state["shared"]["gold"] = 20
        state["players"][current]["inventory"] = ["wood", "wood"]
        _, error = apply(state, current, {"type": "act", "location": "mountain", "act": "building",
                                          "building": "coop"})
        self.assertIsNone(error)
        self.assertIn("coop", state["buildings"]["built"])
        self.assertEqual(state["shared"]["gold"], 17)
        self.assertEqual(state["players"][current]["inventory"], [])
        state, current = ready_turn()
        state["shared"]["gold"] = 20
        _, error = apply(state, current, {"type": "act", "location": "ranch", "act": "buy_animals",
                                          "animals": ["chicken"]})
        self.assertIsNotNone(error)
        state["buildings"]["built"].append("coop")
        _, error = apply(state, current, {"type": "act", "location": "ranch", "act": "buy_animals",
                                          "animals": ["chicken"]})
        self.assertIsNone(error)
        self.assertEqual([animal["id"] for animal in state["animals"]], ["chicken"])
        self.assertEqual(state["shared"]["gold"], 17)

    def test_end_effects_spend_resources(self):
        state, current = ready_turn(count=2)
        state["players"][current]["inventory"] = ["stone", "stone", "copper_ore"]
        state["shared"]["gold"] = 6
        state["shared"]["hearts"] = 1
        state["animals"] = [{"id": "chicken", "happy": False}]
        level = state["mine"]["level"]
        _, error = apply(state, current, {"type": "end_effect", "kind": "staircase"})
        self.assertIsNone(error)
        self.assertEqual(state["mine"]["level"], level + 1)
        self.assertEqual(state["players"][current]["inventory"], ["copper_ore"])
        _, error = apply(state, current, {"type": "end_effect", "kind": "upgrade_tool"})
        self.assertIsNone(error)
        self.assertEqual(state["players"][current]["tool_level"], 1)
        self.assertEqual(state["counts"]["tool_upgrades"], 1)
        self.assertEqual(state["shared"]["gold"], 4)
        _, error = apply(state, current, {"type": "end_effect", "kind": "pet", "animal": 0})
        self.assertIsNone(error)
        self.assertTrue(state["animals"][0]["happy"])
        self.assertEqual(state["shared"]["hearts"], 0)

    def test_inventory_overflow_must_be_resolved_first(self):
        state, current = ready_turn()
        capacity = sv._capacity(state, current)
        for _ in range(capacity + 2):
            sv._gain(state, current, "wood")
        self.assertEqual(len(state["overflow"][current]), 2)
        self.assertEqual(G.get_legal_actions(state, current), ["overflow"])
        combined = state["players"][current]["inventory"] + state["overflow"][current]
        _, error = apply(state, current, {"type": "overflow",
                                          "keep": combined[:capacity + 1]})
        self.assertIsNotNone(error)
        _, error = apply(state, current, {"type": "overflow", "keep": combined[:capacity]})
        self.assertIsNone(error)
        self.assertEqual(len(state["players"][current]["inventory"]), capacity)
        self.assertEqual(state["overflow"][current], [])
        self.assertIn("act", G.get_legal_actions(state, current))


class FlowTests(unittest.TestCase):
    def test_round_end_waits_for_every_human(self):
        state = make_state(count=2, bots=False)
        start_game(state)
        for _ in range(40):
            settle(state)
            if state["phase"] != "action" or not state["current_turn"]:
                break
            _, error = apply(state, state["current_turn"], {"type": "end_turn"})
            self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(G.get_legal_actions(state, "p0"), ["next_round"])
        self.assertEqual(G.get_legal_actions(state, "p1"), ["next_round"])
        _, error = apply(state, "p0", {"type": "next_round"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(G.get_legal_actions(state, "p0"), [])
        _, error = apply(state, "p1", {"type": "next_round"})
        self.assertIsNone(error)
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["phase"], "action")

    def test_all_bot_rounds_start_without_a_pause(self):
        state = make_state(count=2, bots=True)
        start_game(state)
        for _ in range(40):
            settle(state)
            if state["round"] >= 2:
                break
            if not state["current_turn"]:
                break
            _, error = apply(state, state["current_turn"], {"type": "end_turn"})
            self.assertIsNone(error)
        self.assertEqual(state["round"], 2)

    def test_standard_bot_game_runs_to_the_end(self):
        state, steps = run_bot_game(2, "s0", difficulty="artisan")
        self.assertTrue(state["game_over"])
        self.assertLess(steps, 6000)
        self.assertIn(state["end_reason"], ("time_up", "goals_complete"))
        if state["end_reason"] == "time_up":
            self.assertEqual(state["round"], 16)
        self.assertEqual(bool(state["winner_ids"]), state["end_reason"] == "goals_complete")

    def test_short_bot_game_runs_to_the_end(self):
        state, steps = run_bot_game(3, "s3", length="short", difficulty="artisan")
        self.assertTrue(state["game_over"])
        self.assertLess(steps, 6000)
        if state["end_reason"] == "time_up":
            self.assertEqual(state["round"], 8)

    def test_sprout_win_needs_only_grandpa_goals(self):
        state, current = ready_turn(count=2, difficulty="sprout")
        state["goals"] = ["mine"]
        state["mine"]["level"] = 12
        _, error = apply(state, current, {"type": "end_turn"})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["end_reason"], "goals_complete")
        self.assertEqual(state["winner_ids"], state["turn_order"])

    def test_honest_farmer_also_needs_every_bundle(self):
        state, current = ready_turn(count=2, difficulty="honest")
        state["goals"] = ["mine"]
        state["mine"]["level"] = 12
        _, error = apply(state, current, {"type": "end_turn"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        for bundle in state["bundles"].values():
            bundle["done"] = True
        _, error = apply(state, state["current_turn"], {"type": "end_turn"})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winner_ids"], state["turn_order"])

    def test_artisan_also_needs_no_joja_tiles(self):
        state, current = ready_turn(count=2, difficulty="artisan")
        state["goals"] = ["mine"]
        state["mine"]["level"] = 12
        for bundle in state["bundles"].values():
            bundle["done"] = True
        state["joja"] = ["joja_mine"]
        _, error = apply(state, current, {"type": "end_turn"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        state["joja"] = []
        _, error = apply(state, state["current_turn"], {"type": "end_turn"})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])

    def test_play_again_requires_every_human_confirmation(self):
        state = make_state(count=2, bots=False, difficulty="honest", length="short")
        start_game(state)
        sv._finish(state, [], False, "time_up")
        self.assertTrue(state["game_over"])
        self.assertEqual(G.get_legal_actions(state, "p0"), ["confirm_end"])
        _, error = apply(state, "p0", {"type": "play_again"})
        self.assertIsNotNone(error)
        _, error = apply(state, "p0", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertEqual(G.get_legal_actions(state, "p0"), [])
        self.assertEqual(G.get_legal_actions(state, "p1"), ["confirm_end"])
        _, error = apply(state, "p1", {"type": "confirm_end"})
        self.assertIsNone(error)
        self.assertEqual(G.get_legal_actions(state, "p0"), ["play_again"])
        _, error = apply(state, "p0", {"type": "play_again"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(state["phase"], "setup")
        self.assertEqual(state["round"], 0)
        self.assertEqual(state["games_played"], 1)
        self.assertEqual(state["config"], {"length": "short", "difficulty": "honest"})

    def test_serialize_round_trip_keeps_the_next_move_identical(self):
        state = make_state(count=2, bots=True, seed="s1", length="short")
        for _ in range(12):
            actor = next(pid for pid in state["turn_order"] if G.get_legal_actions(state, pid))
            action = dict(G.bot_move(state, actor))
            action.pop("delay_ms", None)
            _, error = apply(state, actor, action)
            self.assertIsNone(error)
        payload = json.loads(json.dumps(G.serialize(state)))
        restored = G.deserialize(payload)
        self.assertEqual(G.serialize(restored), G.serialize(state))
        actor = next(pid for pid in state["turn_order"] if G.get_legal_actions(state, pid))
        action = dict(G.bot_move(state, actor))
        action.pop("delay_ms", None)
        apply(state, actor, action)
        apply(restored, actor, action)
        self.assertEqual(G.serialize(restored), G.serialize(state))


class PrivacyTests(unittest.TestCase):
    def test_public_view_hides_seed_decks_and_face_down_cards(self):
        state, _ = ready_turn(seed="secret-seed")
        view = G.get_public_view(state, "p0")
        self.assertNotIn("seed", view["config"])
        blob = json.dumps(view)
        for hidden in ("secret-seed", "base_seed", "season_deck", "bundle_pool", "decks"):
            self.assertNotIn(hidden, blob)
        self.assertTrue(view["bundles"])
        for bundle in view["bundles"]:
            self.assertNotIn("card", bundle)
            self.assertNotIn("req", bundle)
        hidden_spots = [spot for spot in view["forage"]
                        if spot["kind"] == "forage" and not spot["taken"]]
        self.assertTrue(hidden_spots)
        for spot in hidden_spots:
            self.assertIsNone(spot["res"])

    def test_revealed_bundle_shows_its_card(self):
        state, current = ready_turn()
        room = next(iter(state["bundles"]))
        state["bundles"][room]["revealed"] = True
        view = G.get_public_view(state, current)
        entry = next(bundle for bundle in view["bundles"] if bundle["room"] == room)
        self.assertIn("card", entry)
        self.assertTrue(entry["req"])
        self.assertEqual(entry["req"][0]["need"],
                         int(sv._bundle_card(room, state["bundles"][room]["card"])["req"][0]["n"]) * 2)

    def test_catalog_is_served_for_rendering(self):
        state, _ = ready_turn()
        catalog = G.get_public_view(state, "p0")["catalog"]
        self.assertEqual(set(catalog["locations"]), set(sv.LOCATION_IDS))
        self.assertEqual(set(catalog["actions"]), set(sv.ACTION_IDS))
        self.assertEqual(catalog["mine_bottom"], sv.MINE_BOTTOM)
        self.assertIn("parsnip", catalog["resources"])


class BotTests(unittest.TestCase):
    def test_bot_move_returns_a_legal_action_with_delay(self):
        state = make_state(count=2, bots=True)
        action = G.bot_move(state, "p0")
        self.assertEqual(action["type"], "choose_role")
        self.assertEqual(action["delay_ms"], 450)
        self.assertIn(action["profession"], sv.PROFESSION_IDS)
        self.assertIn(action["tool"], sv.TOOL_IDS)

    def test_bots_have_nothing_to_do_at_round_end(self):
        players = [{"player_id": "p0", "name": "P0", "seat": 0, "is_bot": False},
                   {"player_id": "p1", "name": "P1", "seat": 1, "is_bot": True}]
        state = G.init_game({"seed": "pause", "length": "standard", "difficulty": "sprout"}, players)
        start_game(state)
        for _ in range(40):
            settle(state)
            if state["phase"] != "action" or not state["current_turn"]:
                break
            apply(state, state["current_turn"], {"type": "end_turn"})
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(G.get_legal_actions(state, "p1"), [])
        self.assertEqual(G.get_legal_actions(state, "p0"), ["next_round"])

    def test_bot_games_finish_for_every_player_count(self):
        for count in (1, 2, 3, 4):
            with self.subTest(players=count):
                state, steps = run_bot_game(count, "s%d" % count, length="short")
                self.assertTrue(state["game_over"])
                self.assertLess(steps, 6000)

    def test_bot_is_deterministic_for_a_given_state(self):
        state, _ = run_bot_game(2, "s2", length="short")
        fresh = make_state(count=2, bots=True, seed="s2", length="short")
        self.assertEqual(G.bot_move(fresh, "p0"), G.bot_move(copy.deepcopy(fresh), "p0"))


if __name__ == "__main__":
    unittest.main()
