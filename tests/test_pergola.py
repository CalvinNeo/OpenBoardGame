import copy
import unittest

from game.pergola import (
    ACTIONS,
    CASCADE,
    COMPONENTS,
    DATA,
    LILIES,
    MAX_ROUNDS,
    POT_THRESHOLDS,
    PergolaGame,
    TOOLS,
    _frog_options,
    _new_turn,
    _place_options,
    challenge_result,
    score_player,
)


def _players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index, "is_bot": False}
            for index in range(count)]


def _state(count=2, seed=7):
    return PergolaGame.init_game({"seed": seed}, _players(count))


def _p(state, player_id="p0"):
    """apply_action replaces the state dict contents, so never cache this."""
    return state["players"][player_id]


def _act(state, player_id, action):
    _, error = PergolaGame.apply_action(state, player_id, {**action, "step": state["step"]})
    return error


def _tool_with(first, second):
    wanted = sorted([first, second])
    for tool_id, tool in TOOLS.items():
        if sorted(tool["components"]) == wanted:
            return tool_id
    raise AssertionError(f"No tool with {first} + {second}")


def _start(state, player_id, tool_id, slot):
    state["board"]["slots"][slot] = tool_id
    error = _act(state, player_id, {"type": "choose_tool", "slot": slot})
    assert error is None, error
    return ACTIONS[slot]


def _fresh_turn(state, player_id="p0"):
    state["turn"] = _new_turn()
    state["current_turn"] = player_id
    state["stage"] = "playing"


def _drain(state, player_id="p0"):
    guard = 0
    while state["turn"]["pending"] and guard < 20:
        guard += 1
        component = state["turn"]["pending"][0]
        options = _place_options(state, _p(state, player_id), component)
        choice = options[0] if options else {"target": "flying"}
        assert _act(state, player_id, {"type": "place", "component": component, **choice}) is None


def _play_turn(state, player_id):
    guard = 0
    while state["stage"] == "playing" and state["current_turn"] == player_id and guard < 80:
        guard += 1
        action = PergolaGame.bot_move(state, player_id)
        assert action is not None, state["turn"]
        action.pop("delay_ms", None)
        assert _act(state, player_id, action) is None, action
    assert guard < 80, "turn did not finish"


def _autoplay(state, stop_stage=None, limit=20000):
    steps = 0
    while not state["game_over"] and steps < limit:
        if stop_stage and state["stage"] == stop_stage:
            break
        acted = False
        for player_id in state["turn_order"]:
            if not PergolaGame.get_legal_actions(state, player_id):
                continue
            action = PergolaGame.bot_move(state, player_id)
            assert action is not None, (player_id, state["stage"], state["turn"])
            action.pop("delay_ms", None)
            assert _act(state, player_id, action) is None, action
            steps += 1
            acted = True
            break
        if not acted:
            raise AssertionError(f"stuck in {state['stage']} round {state['round']}")
    return state


def _jane():
    """The rulebook's end-of-game example (p. 13): 100 points."""
    magnolia = [
        {"kind": "double", "level": 1, "ladybug": False, "children": [1, 2]},
        {"kind": "double", "level": 2, "ladybug": True, "children": [3, 4]},
        {"kind": "single", "level": 2, "ladybug": True, "children": [5]},
        {"kind": "double", "level": 3, "ladybug": True, "children": [6, 7]},
        {"kind": "single", "level": 3, "ladybug": True, "children": []},
        {"kind": "single", "level": 3, "ladybug": True, "children": []},
        {"kind": "single", "level": 4, "ladybug": True, "children": []},
        {"kind": "single", "level": 4, "ladybug": True, "children": []},
    ]
    return {
        "garden": {
            "hollyhocks": {
                "red": [{"butterfly": True}, {"butterfly": False}],
                "yellow": [{"butterfly": False}, {"butterfly": True}],
                "blue": [{"butterfly": False}, {"butterfly": True}, {"butterfly": False}],
            },
            "magnolia": magnolia,
            "buttercups": {"small": [{"bees": 1}], "large": [{"bees": 2}, {"bees": 2}, {"bees": 2}]},
            "lavender": {"leaves": 5, "clusters": [{"type": "dragonfly", "bees": 0}, {"type": "dragonfly", "bees": 0}]},
        },
        "flying": {"bee": 0, "ladybug": 0, "butterfly": 4},
        "dragonflies": {"small": 1, "medium": 1, "large": 1},
        "lanterns": {"water": 1, "insect": 1, "action": 1, "frog": 0},
        "lanterns_used": {"water": 0, "insect": 0, "action": 0, "frog": 0},
        "leaves": ["leaf_01", "leaf_07"],
        "cascade": {"drops": ["end", "r5"], "bonuses": ["dragonflies", "honey_pots"]},
        "frog": {"lily": "i_bee", "requirements_used": []},
        "honey_pots": {"butterfly": True, "ladybug": False, "leaves": False, "lantern": True},
        "tools": [],
        "turns": 15,
    }


class PergolaDataTests(unittest.TestCase):
    def test_tool_and_leaf_totals(self):
        self.assertEqual(len(DATA["tools"]), 63)
        counts = {}
        for tool in DATA["tools"]:
            counts[tool["type"]] = counts.get(tool["type"], 0) + 1
        self.assertEqual(counts, {"shovel": 15, "rake": 15, "trowel": 15, "hoe": 18})
        self.assertEqual(len(DATA["leaves"]), 30)
        colors = {}
        for leaf in DATA["leaves"]:
            colors[leaf["color"]] = colors.get(leaf["color"], 0) + 1
        self.assertEqual(set(colors.values()), {6})
        self.assertEqual(len(colors), 5)

    def test_supply_matches_tool_slots(self):
        slots = {}
        for tool in DATA["tools"]:
            for component in tool["components"]:
                slots[component] = slots.get(component, 0) + 1
        for component, count in slots.items():
            if COMPONENTS[component]["kind"] != "insect":
                self.assertEqual(DATA["supply"][component], count, component)

    def test_pond_graph_is_symmetric(self):
        self.assertEqual(len(DATA["pond"]["lilies"]), 7)
        for lily in DATA["pond"]["lilies"]:
            for neighbor in lily["neighbors"]:
                self.assertIn(lily["id"], LILIES[neighbor]["neighbors"])

    def test_cascade_graph(self):
        nodes = DATA["cascade"]["nodes"]
        self.assertEqual(len(nodes), 15)
        insects = [node["insect"] for node in nodes]
        self.assertEqual((insects.count("bee"), insects.count("ladybug"), insects.count("butterfly")), (5, 6, 4))
        seen = set()
        frontier = ["start"]
        while frontier:
            node_id = frontier.pop()
            if node_id in seen:
                continue
            seen.add(node_id)
            frontier.extend(CASCADE[node_id]["next"])
        self.assertEqual(seen, {node["id"] for node in nodes} | {"start", "end"})
        self.assertEqual(CASCADE["r4b"]["next"], ["r5", "end"])


class PergolaSetupTests(unittest.TestCase):
    def test_setup_tool_order_and_counts(self):
        expected = {"1": ["shovel", "hoe"], "2": ["shovel", "hoe"],
                    "3": ["shovel", "rake", "hoe"], "4": ["shovel", "rake", "trowel", "hoe"]}
        for count in (1, 2, 3, 4):
            state = _state(count)
            order = expected[str(count)]
            self.assertEqual(state["board"]["order"], order)
            self.assertEqual(len(state["board"]["slots"]), 4)
            self.assertTrue(all(TOOLS[tool_id]["type"] == "shovel" for tool_id in state["board"]["slots"]))
            total = len(state["board"]["slots"]) + sum(len(pile) for pile in state["board"]["holder"].values())
            self.assertEqual(total, sum(DATA["tool_counts"][tool_type] for tool_type in order))
            self.assertEqual(len(state["leaf_piles"]), 3)
            self.assertEqual(sum(len(pile) for pile in state["leaf_piles"]), 30)

    def test_pond_dragonfly_stacks(self):
        solo = _state(1)
        self.assertEqual(sorted(sum(solo["pond"].values(), [])), ["large", "large", "medium", "medium"])
        for count in (2, 3):
            state = _state(count)
            self.assertTrue(all(stack == ["large", "medium"] for stack in state["pond"].values()))
        four = _state(4)
        self.assertTrue(all(stack == ["large", "medium", "medium"] for stack in four["pond"].values()))

    def test_rejects_invalid_config_and_player_counts(self):
        with self.assertRaises(ValueError):
            PergolaGame.init_game({"challenge": 0}, _players(2))
        with self.assertRaises(ValueError):
            PergolaGame.init_game({"unknown": True}, _players(2))
        with self.assertRaises(ValueError):
            PergolaGame.init_game({}, _players(5))


class PergolaScoringTests(unittest.TestCase):
    def test_rulebook_jane_example_totals_100(self):
        score = score_player(_jane())
        self.assertEqual(score["hollyhocks"], 13)
        self.assertEqual(score["butterflies"], 5)
        self.assertEqual(score["magnolia"], 10)
        self.assertEqual(score["ladybugs"], 17)
        self.assertEqual(score["buttercups"], 3)
        self.assertEqual(score["bees"], 14)
        self.assertEqual(score["lavender"], 10)
        self.assertEqual(score["dragonflies"], 9)
        self.assertEqual(score["honey_pots"], 10)
        self.assertEqual(score["cascade"], 7)
        self.assertEqual(score["leaves"], 2)
        self.assertEqual(score["total"], 100)

    def test_partial_bees_and_butterfly_levels(self):
        player = _jane()
        player["garden"]["lavender"]["clusters"] = [{"type": "flower", "bees": 2}]
        player["garden"]["buttercups"]["large"][0]["bees"] = 1
        score = score_player(player)
        self.assertEqual(score["bees"], 2 + 4 + 4)
        self.assertEqual(score["counts"]["full_flowers"], 3)
        player["garden"]["hollyhocks"]["blue"].extend(
            [{"butterfly": True}, {"butterfly": True}, {"butterfly": True}])
        self.assertEqual(score_player(player)["butterflies"], 5 + 3 + 3 + 3)

    def test_challenge_results(self):
        jane = _jane()
        score = score_player(jane)
        self.assertTrue(challenge_result(jane, score, 10)["done"])
        self.assertTrue(challenge_result(jane, score, 3)["done"])
        self.assertTrue(challenge_result(jane, score, 6)["done"])
        self.assertFalse(challenge_result(jane, score, 2)["done"])
        jane["lanterns_used"]["water"] = 4
        self.assertTrue(challenge_result(jane, score_player(jane), 2)["done"])
        self.assertFalse(challenge_result(jane, score, 8)["done"])
        self.assertFalse(challenge_result(jane, score, 9)["done"])
        jane["dragonflies"]["medium"] = 2
        self.assertTrue(challenge_result(jane, score_player(jane), 9)["done"])


class PergolaTurnTests(unittest.TestCase):
    def test_choose_tool_gives_two_components_and_slot_action(self):
        state = _state(2)
        action = _start(state, "p0", _tool_with("mag_single", "bc_small"), 0)
        self.assertEqual(action, "flutter")
        self.assertEqual(sorted(state["turn"]["pending"]), ["bc_small", "mag_single"])
        self.assertIsNone(_act(state, "p0", {"type": "place", "component": "bc_small"}))
        self.assertIsNone(_act(state, "p0", {"type": "place", "component": "mag_single"}))
        self.assertEqual(len(_p(state)["garden"]["buttercups"]["small"]), 1)
        self.assertEqual(len(_p(state)["garden"]["magnolia"]), 1)
        self.assertEqual(state["turn"]["pending"], [])

    def test_magnolia_needs_a_free_bud(self):
        state = _state(2)
        _start(state, "p0", _tool_with("mag_single", "mag_double"), 0)
        self.assertIsNone(_act(state, "p0", {"type": "place", "component": "mag_double"}))
        self.assertEqual(_p(state)["garden"]["magnolia"][0]["level"], 1)
        self.assertIsNotNone(_act(state, "p0", {"type": "place", "component": "mag_single"}))
        self.assertIsNotNone(_act(state, "p0", {"type": "place", "component": "mag_single", "target": "magnolia:9"}))
        _p(state)["garden"]["magnolia"][0]["children"] = [1, 2]
        self.assertIsNotNone(_act(state, "p0", {"type": "place", "component": "mag_single", "target": "magnolia:0"}))
        _p(state)["garden"]["magnolia"][0]["children"] = []
        self.assertIsNone(_act(state, "p0", {"type": "place", "component": "mag_single", "target": "magnolia:0"}))
        self.assertEqual(_p(state)["garden"]["magnolia"][1]["level"], 2)

    def test_lavender_pair_requires_choice(self):
        state = _state(2)
        _start(state, "p0", _tool_with("lav_leaf", "holly_blue"), 0)
        self.assertIsNone(_act(state, "p0", {"type": "place", "component": "lav_leaf"}))
        self.assertEqual(_p(state)["garden"]["lavender"]["leaves"], 1)
        _drain(state)
        _fresh_turn(state)
        _start(state, "p0", _tool_with("lav_leaf", "holly_red"), 0)
        self.assertIsNotNone(_act(state, "p0", {"type": "place", "component": "lav_leaf"}))
        self.assertIsNone(_act(state, "p0", {"type": "place", "component": "lav_leaf", "choice": "flower"}))
        self.assertEqual(_p(state)["garden"]["lavender"]["clusters"], [{"type": "flower", "bees": 0}])
        _drain(state)
        _fresh_turn(state)
        _start(state, "p0", _tool_with("lav_leaf", "holly_yellow"), 0)
        self.assertIsNone(_act(state, "p0", {"type": "place", "component": "lav_leaf"}))
        self.assertEqual(_p(state)["garden"]["lavender"]["leaves"], 3)
        self.assertEqual(_p(state)["dragonflies"]["small"], 0)
        _drain(state)
        _fresh_turn(state)
        _start(state, "p0", _tool_with("lav_leaf", "bc_large"), 0)
        self.assertIsNone(_act(state, "p0", {"type": "place", "component": "lav_leaf", "choice": "dragonfly"}))
        self.assertEqual(_p(state)["dragonflies"]["small"], 1)
        self.assertEqual(_p(state)["garden"]["lavender"]["clusters"][-1], {"type": "dragonfly", "bees": 0})

    def test_insect_placement_and_flutter_budget(self):
        state = _state(2)
        _p(state)["garden"]["magnolia"] = [
            {"kind": "double", "level": 1, "ladybug": False, "children": []},
            {"kind": "single", "level": 2, "ladybug": False, "children": []},
        ]
        _p(state)["flying"]["ladybug"] = 2
        _start(state, "p0", _tool_with("holly_red", "holly_blue"), 0)
        _drain(state)
        self.assertEqual(PergolaGame.get_legal_actions(state, "p0"), ["flutter_move", "end_action"])
        self.assertIsNone(_act(state, "p0", {"type": "flutter_move", "source": "flying:ladybug", "target": "magnolia:0"}))
        self.assertIsNone(_act(state, "p0", {"type": "flutter_move", "source": "flying:ladybug", "target": "magnolia:1"}))
        self.assertEqual(_p(state)["flying"]["ladybug"], 0)
        self.assertTrue(all(piece["ladybug"] for piece in _p(state)["garden"]["magnolia"]))
        self.assertEqual(PergolaGame.get_legal_actions(state, "p0"), ["end_action"])
        self.assertIsNotNone(_act(state, "p0", {"type": "flutter_move", "source": "magnolia:0", "target": "magnolia:1"}))

    def test_bird_takes_leaf_and_grants_flutter(self):
        state = _state(2)
        flutter_leaf = next(leaf for leaf in DATA["leaves"] if leaf["flutter"] and leaf["insect"] == "butterfly")
        state["leaf_piles"][0][0] = flutter_leaf["id"]
        _p(state)["garden"]["hollyhocks"]["red"] = [{"butterfly": False}, {"butterfly": False}]
        _p(state)["flying"]["butterfly"] = 1
        _start(state, "p0", _tool_with("holly_red", "holly_blue"), 1)
        _drain(state)
        self.assertEqual(PergolaGame.get_legal_actions(state, "p0"), ["take_leaf"])
        self.assertIsNone(_act(state, "p0", {"type": "take_leaf", "pile": 0}))
        self.assertEqual(_p(state)["leaves"], [flutter_leaf["id"]])
        self.assertIn("butterfly", state["turn"]["pending"])
        _drain(state)
        self.assertEqual(state["turn"]["queue"][0]["flutter"], 1)
        self.assertIn("flutter_move", PergolaGame.get_legal_actions(state, "p0"))
        self.assertIsNone(_act(state, "p0", {"type": "flutter_move",
                                             "source": "flying:butterfly", "target": "hollyhock:red:1"}))
        self.assertNotIn("flutter_move", PergolaGame.get_legal_actions(state, "p0"))

    def test_water_drop_moves_one_edge_and_bottom_gives_bonus(self):
        state = _state(2)
        _p(state)["cascade"]["drops"] = ["r4b", "start"]
        _start(state, "p0", _tool_with("holly_red", "holly_blue"), 2)
        _drain(state)
        self.assertIn("move_drop", PergolaGame.get_legal_actions(state, "p0"))
        self.assertIsNotNone(_act(state, "p0", {"type": "move_drop", "drop": 0, "to": "l2"}))
        self.assertIsNotNone(_act(state, "p0", {"type": "move_drop", "drop": 0, "to": "end"}))
        self.assertIsNone(_act(state, "p0", {"type": "move_drop", "drop": 0, "to": "end",
                                             "insect": "ladybug", "bonus": "dragonflies"}))
        self.assertEqual(_p(state)["cascade"]["drops"][0], "end")
        self.assertEqual(_p(state)["cascade"]["bonuses"], ["dragonflies"])
        self.assertIn("ladybug", state["turn"]["pending"])
        _drain(state)
        self.assertEqual(PergolaGame.get_legal_actions(state, "p0"), ["end_action"])

    def test_second_bottom_bonus_must_differ(self):
        state = _state(2)
        _p(state)["cascade"] = {"drops": ["end", "r4b"], "bonuses": ["dragonflies"]}
        _start(state, "p0", _tool_with("holly_red", "holly_blue"), 2)
        _drain(state)
        self.assertIsNotNone(_act(state, "p0", {"type": "move_drop", "drop": 1, "to": "end",
                                                "insect": "bee", "bonus": "dragonflies"}))
        self.assertIsNone(_act(state, "p0", {"type": "move_drop", "drop": 1, "to": "end",
                                             "insect": "bee", "bonus": "insect_sets"}))
        self.assertEqual(_p(state)["cascade"]["bonuses"], ["dragonflies", "insect_sets"])

    def test_frog_adjacency_and_dragonfly_requirements(self):
        state = _state(2)
        _start(state, "p0", _tool_with("holly_red", "holly_blue"), 3)
        _drain(state)
        self.assertEqual(set(_frog_options(state, _p(state))), {"i_ladybug", "i_bee", "i_butterfly"})
        _p(state)["garden"]["magnolia"] = [
            {"kind": "single", "level": 1, "ladybug": False, "children": []} for _ in range(4)]
        self.assertIn("d_bl", _frog_options(state, _p(state)))
        self.assertIsNone(_act(state, "p0", {"type": "jump_frog", "lily": "d_bl"}))
        self.assertEqual(_p(state)["dragonflies"]["large"], 1)
        self.assertEqual(_p(state)["frog"]["requirements_used"], ["magnolia"])
        self.assertEqual(state["pond"]["d_bl"], ["medium"])
        self.assertEqual(set(_frog_options(state, _p(state))), {"i_bee", "i_butterfly"})

    def test_action_lantern_overrides_slot_action(self):
        state = _state(2)
        self.assertIsNotNone(_act(state, "p0", {"type": "choose_tool", "slot": 0, "action": "water"}))
        _p(state)["lanterns"]["action"] = 1
        self.assertIsNone(_act(state, "p0", {"type": "choose_tool", "slot": 0, "action": "water"}))
        self.assertEqual(state["turn"]["action"], "water")
        self.assertEqual(state["turn"]["queue"][0]["type"], "water")
        self.assertEqual((_p(state)["lanterns"]["action"], _p(state)["lanterns_used"]["action"]), (0, 1))

    def test_insect_lantern_doubles_a_gain(self):
        state = _state(2)
        _p(state)["lanterns"]["insect"] = 1
        _start(state, "p0", _tool_with("bee", "lav_leaf"), 0)
        self.assertEqual(state["turn"]["pending"].count("bee"), 1)
        self.assertIn("use_lantern", PergolaGame.get_legal_actions(state, "p0"))
        self.assertIsNone(_act(state, "p0", {"type": "use_lantern", "lantern": "insect"}))
        self.assertEqual(state["turn"]["pending"].count("bee"), 2)
        self.assertEqual((_p(state)["lanterns"]["insect"], _p(state)["lanterns_used"]["insect"]), (0, 1))
        self.assertNotIn("use_lantern", PergolaGame.get_legal_actions(state, "p0"))

    def test_water_lantern_repeats_the_action(self):
        state = _state(2)
        _p(state)["lanterns"]["water"] = 1
        _start(state, "p0", _tool_with("holly_red", "holly_blue"), 2)
        _drain(state)
        self.assertIsNone(_act(state, "p0", {"type": "move_drop", "drop": 0, "to": "b1l"}))
        _drain(state)
        self.assertIsNone(_act(state, "p0", {"type": "end_action"}))
        self.assertEqual(state["turn"]["phase"], "done")
        self.assertIn("use_lantern", PergolaGame.get_legal_actions(state, "p0"))
        self.assertIsNone(_act(state, "p0", {"type": "use_lantern", "lantern": "water"}))
        self.assertEqual(state["turn"]["phase"], "play")
        self.assertEqual([step["type"] for step in state["turn"]["queue"]], ["water"])
        self.assertEqual((_p(state)["lanterns"]["water"], _p(state)["lanterns_used"]["water"]), (0, 1))

    def test_honey_pot_thresholds_and_limit(self):
        state = _state(2)
        _p(state)["garden"]["buttercups"]["large"] = [{"bees": 2}, {"bees": 2}]
        self.assertEqual(PergolaGame.get_legal_actions(state, "p0"), ["choose_tool", "fill_pot"])
        _start(state, "p0", _tool_with("holly_red", "holly_blue"), 0)
        self.assertEqual(POT_THRESHOLDS[0], 4)
        self.assertIn("fill_pot", PergolaGame.get_legal_actions(state, "p0"))
        self.assertIsNone(_act(state, "p0", {"type": "fill_pot", "pot": "butterfly"}))
        self.assertNotIn("fill_pot", PergolaGame.get_legal_actions(state, "p0"))
        _p(state)["garden"]["buttercups"]["small"] = [{"bees": 1}, {"bees": 1}, {"bees": 1}]
        self.assertIsNone(_act(state, "p0", {"type": "fill_pot", "pot": "ladybug"}))
        _p(state)["garden"]["buttercups"]["small"].extend([{"bees": 1}, {"bees": 1}])
        self.assertIsNone(_act(state, "p0", {"type": "fill_pot", "pot": "lantern"}))
        self.assertEqual(sum(_p(state)["honey_pots"].values()), 3)
        self.assertNotIn("fill_pot", PergolaGame.get_legal_actions(state, "p0"))

    def test_board_slides_right_and_refills(self):
        state = _state(2)
        before = list(state["board"]["slots"])
        self.assertIsNone(_act(state, "p0", {"type": "choose_tool", "slot": 1}))
        _drain(state)
        _play_turn(state, "p0")
        after = state["board"]["slots"]
        self.assertEqual(after[1:], [before[0], before[2], before[3]])
        self.assertIn(after[0], TOOLS)
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(_p(state)["tools"], [before[1]])

    def test_solo_neighbor_discards_from_same_half(self):
        state = _state(1)
        before = list(state["board"]["slots"])
        self.assertIsNone(_act(state, "p0", {"type": "choose_tool", "slot": 0}))
        _drain(state)
        _play_turn(state, "p0")
        self.assertEqual(state["last_move"]["discarded"], before[1])
        after = state["board"]["slots"]
        self.assertEqual(after[2:], [before[2], before[3]])
        self.assertTrue(all(after))


class PergolaFlowTests(unittest.TestCase):
    def test_round_pause_requires_everyone(self):
        state = _state(2)
        for player_id in ("p0", "p1"):
            _play_turn(state, player_id)
        self.assertEqual(state["stage"], "round_review")
        self.assertEqual(state["round"], 1)
        self.assertIsNone(state["current_turn"])
        self.assertEqual(len(state["round_summary"]), 2)
        self.assertEqual(PergolaGame.get_legal_actions(state, "p0"), ["next_round"])
        self.assertIsNone(_act(state, "p0", {"type": "next_round"}))
        self.assertEqual(state["stage"], "round_review")
        self.assertEqual(PergolaGame.get_legal_actions(state, "p0"), [])
        self.assertIsNone(_act(state, "p1", {"type": "next_round"}))
        self.assertEqual(state["stage"], "playing")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["current_turn"], "p0")

    def test_final_review_requires_everyone(self):
        state = _autoplay(_state(2, seed=3), stop_stage="final_review")
        self.assertEqual(state["stage"], "final_review")
        self.assertFalse(state["game_over"])
        self.assertTrue(state["scores"])
        self.assertTrue(state["winner"])
        self.assertIsNone(_act(state, "p0", {"type": "confirm_end"}))
        self.assertFalse(state["game_over"])
        self.assertIsNone(_act(state, "p1", {"type": "confirm_end"}))
        self.assertTrue(state["game_over"])
        self.assertEqual(state["stage"], "game_over")

    def test_bot_completes_full_games(self):
        for count in (1, 2, 3, 4):
            state = _autoplay(_state(count, seed=30 + count))
            self.assertTrue(state["game_over"])
            self.assertEqual(state["round"], MAX_ROUNDS)
            for player_id in state["turn_order"]:
                self.assertEqual(len(_p(state, player_id)["tools"]), MAX_ROUNDS)
                self.assertGreater(score_player(_p(state, player_id))["total"], 30)

    def test_bot_is_deterministic(self):
        first = _autoplay(_state(2, seed=21))
        second = _autoplay(_state(2, seed=21))
        self.assertEqual(first["history"], second["history"])
        self.assertEqual(first["scores"], second["scores"])

    def test_public_view_hides_hidden_information(self):
        state = _state(2)
        view = PergolaGame.get_public_view(state, "p0")
        self.assertEqual(view["game_id"], "pergola")
        self.assertTrue(all(isinstance(value, int) for value in view["board"]["holder"].values()))
        self.assertNotIn("holder_order", view["board"])
        self.assertEqual(len(view["leaf_piles"]), 3)
        self.assertTrue(all(isinstance(value, int) for value in view["leaf_piles"]))
        self.assertIn("choose_tool", view["legal_actions"])
        self.assertEqual(len(view["targets"]["slots"]), 4)
        other = PergolaGame.get_public_view(state, "p1")
        self.assertEqual(other["legal_actions"], [])
        self.assertEqual(other["targets"]["slots"], [])
        spectator = PergolaGame.get_public_view(state, "nobody")
        self.assertIsNone(spectator["you"])
        self.assertEqual(spectator["legal_actions"], [])

    def test_serialize_roundtrip(self):
        state = _state(2)
        restored = PergolaGame.deserialize(PergolaGame.serialize(state))
        self.assertEqual(restored, state)
        with self.assertRaises(ValueError):
            PergolaGame.deserialize({"game_id": "other", "schema_version": 1})

    def test_invalid_actions_are_rejected(self):
        state = _state(2)
        self.assertIsNotNone(_act(state, "p0", {"type": "choose_tool", "slot": 4}))
        self.assertIsNotNone(_act(state, "p1", {"type": "choose_tool", "slot": 0}))
        self.assertIsNotNone(_act(state, "p0", {"type": "choose_tool", "slot": True}))
        self.assertIsNotNone(_act(state, "p0", {"type": "place", "component": "bee"}))
        self.assertIsNotNone(_act(state, "p0", {"type": "choose_tool", "slot": 0, "extra": 1}))
        _, error = PergolaGame.apply_action(state, "p0", {"type": "choose_tool", "slot": 0, "step": state["step"] + 1})
        self.assertIsNotNone(error)
        _, error = PergolaGame.apply_action(copy.deepcopy(state), "ghost", {"type": "choose_tool", "slot": 0, "step": 0})
        self.assertIsNotNone(error)


if __name__ == "__main__":
    unittest.main()
