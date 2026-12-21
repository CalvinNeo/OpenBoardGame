import unittest

from game.double_seven import (
    CLOVER,
    SEVEN_SIZE,
    SPECIES,
    TILE_COUNT,
    TILE_SPECIES,
    TILES_PER_SPECIES,
    DoubleSevenGame,
    _begin_turn,
    _finish_game,
    _hidden_token,
)


class Bag:
    """Hands out distinct tile ids so a test position never reuses a tile."""

    def __init__(self):
        self.used = set()

    def take(self, species, count=1):
        found = []
        for tile_id, name in TILE_SPECIES.items():
            if name == species and tile_id not in self.used:
                self.used.add(tile_id)
                found.append(tile_id)
                if len(found) == count:
                    break
        if len(found) != count:
            raise AssertionError("not enough %s tiles left" % species)
        return found


def players(count):
    return [
        {"player_id": "p%d" % index, "name": "Player %d" % index, "seat": index, "is_bot": False}
        for index in range(count)
    ]


def build_state(racks, face_up=(), hidden=(), groups=(), start="p0"):
    """A controlled mid-game position. Unused tiles are out of the game."""
    state = DoubleSevenGame.init_game({"seed": "unit"}, players(len(racks)))
    used = []
    state["players"] = {}
    for pid, rack in zip(state["turn_order"], racks):
        state["players"][pid] = {"rack": list(rack), "sevens": 0, "double_seven": False}
        used.extend(rack)
    state["groups"] = {}
    state["next_group_id"] = 1
    for owner, species, group_tiles in groups:
        group_id = state["next_group_id"]
        state["next_group_id"] += 1
        state["groups"][str(group_id)] = {
            "id": group_id,
            "owner": owner,
            "species": species,
            "tiles": list(group_tiles),
            "seven": len(group_tiles) >= SEVEN_SIZE,
        }
        used.extend(group_tiles)
    used.extend(face_up)
    used.extend(hidden)
    assert len(used) == len(set(used)), "test position reuses a tile"
    state["pool"] = list(face_up) + list(hidden)
    state["face_up"] = list(face_up)
    state["revealed"] = sorted(set(used) - set(hidden))
    state["removed"] = [tile_id for tile_id in range(TILE_COUNT) if tile_id not in set(used)]
    state["turn_index"] = state["turn_order"].index(start)
    state["current_turn"] = start
    state["phase"] = "actions"
    state["draw_need"] = 0
    state["turn_flags"] = {"acted": False, "rainbow": False, "two_for_one": False, "count": 0, "swaps": 0}
    state["end_trigger"] = None
    state["final_turns"] = []
    state["log"] = []
    DoubleSevenGame.deserialize(DoubleSevenGame.serialize(state))
    return state


def client_action(state, pid, action):
    """Mirror what a browser sends: face-down centre tiles travel as opaque handles."""
    if state["player_meta"].get(pid, {}).get("is_bot"):
        return action
    hidden = set(state["pool"]) - set(state["face_up"])
    by_id = {tile_id: _hidden_token(state, tile_id) for tile_id in hidden}

    def convert(value):
        if isinstance(value, int) and not isinstance(value, bool):
            return by_id.get(value, value)
        return value

    converted = dict(action)
    for key in ("tile", "take"):
        if key in converted:
            converted[key] = convert(converted[key])
    if isinstance(converted.get("tiles"), list):
        converted["tiles"] = [convert(value) for value in converted["tiles"]]
    return converted


def act(state, pid, action):
    return DoubleSevenGame.apply_action(state, pid, client_action(state, pid, action))


class SetupTests(unittest.TestCase):
    def test_component_counts(self):
        self.assertEqual(TILE_COUNT, 91)
        for species in SPECIES:
            self.assertEqual(sum(1 for name in TILE_SPECIES.values() if name == species), TILES_PER_SPECIES)
        self.assertEqual(sum(1 for name in TILE_SPECIES.values() if name == CLOVER), 3)

    def test_initial_deal_and_first_flip(self):
        state = DoubleSevenGame.init_game({"seed": "deal"}, players(4))
        for pid in state["turn_order"]:
            self.assertEqual(len(state["players"][pid]["rack"]), 3)
        self.assertEqual(len(state["pool"]), TILE_COUNT - 12)
        # No face-up tile exists before the first turn, so one is turned over.
        self.assertEqual(len(state["face_up"]), 1)
        self.assertEqual(state["phase"], "draw")
        self.assertEqual(state["draw_need"], 2)

    def test_player_count_is_validated(self):
        with self.assertRaises(ValueError):
            DoubleSevenGame.init_game({}, players(1))
        with self.assertRaises(ValueError):
            DoubleSevenGame.init_game({}, players(5))


class TurnFlowTests(unittest.TestCase):
    def test_draw_moves_exactly_the_required_tiles(self):
        bag = Bag()
        face = bag.take("rabbit", 1)
        hidden = bag.take("frog", 2)
        state = build_state([[], []], face_up=face, hidden=hidden)
        state["phase"] = "draw"
        state["draw_need"] = 2
        events, error = act(state, "p0", {"type": "draw", "tiles": [face[0], hidden[0]]})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["rack"], [face[0], hidden[0]])
        self.assertEqual(len(state["pool"]), 1)
        self.assertEqual(state["phase"], "actions")
        self.assertTrue(any(event["type"] == "draw" for event in events))

    def test_draw_rejects_wrong_count_and_foreign_tiles(self):
        bag = Bag()
        face = bag.take("rabbit", 1)
        hidden = bag.take("frog", 2)
        state = build_state([[], []], face_up=face, hidden=hidden)
        state["phase"] = "draw"
        state["draw_need"] = 2
        self.assertIsNotNone(act(state, "p0", {"type": "draw", "tiles": [state["pool"][0]]})[1])
        self.assertIsNotNone(act(state, "p0", {"type": "draw", "tiles": [hidden[0], hidden[0]]})[1])

    def test_empty_rack_draws_three(self):
        bag = Bag()
        state = build_state([[], bag.take("frog", 2)], hidden=bag.take("bird", 4))
        _begin_turn(state, "p0", [])
        self.assertEqual(state["phase"], "draw")
        self.assertEqual(state["draw_need"], 3)
        _begin_turn(state, "p1", [])
        self.assertEqual(state["draw_need"], 2)

    def test_turn_start_flips_only_when_no_face_up_tile_exists(self):
        bag = Bag()
        state = build_state([[], []], hidden=bag.take("bird", 3))
        _begin_turn(state, "p0", [])
        self.assertEqual(len(state["face_up"]), 1)
        flipped = list(state["face_up"])
        _begin_turn(state, "p1", [])
        self.assertEqual(state["face_up"], flipped)

    def test_discard_is_required_at_six_tiles_and_removes_from_game(self):
        bag = Bag()
        rack = bag.take("rabbit", 6)
        state = build_state([rack, []], hidden=bag.take("bird", 3))
        _, error = act(state, "p0", {"type": "pass"})
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "discard")
        pool_before = len(state["pool"])
        _, error = act(state, "p0", {"type": "discard", "tile": rack[0]})
        self.assertIsNone(error)
        self.assertEqual(len(state["players"]["p0"]["rack"]), 5)
        self.assertIn(rack[0], state["removed"])
        self.assertEqual(len(state["pool"]), pool_before)
        self.assertEqual(state["current_turn"], "p1")

    def test_pass_without_six_tiles_ends_the_turn(self):
        bag = Bag()
        state = build_state([bag.take("rabbit", 5), []], hidden=bag.take("bird", 3))
        _, error = act(state, "p0", {"type": "pass"})
        self.assertIsNone(error)
        self.assertEqual(state["current_turn"], "p1")


class RainbowTests(unittest.TestCase):
    def _rainbow_rack(self, bag):
        return (bag.take("rabbit") + bag.take("frog") + bag.take("bird")
                + bag.take("swan") + bag.take("owl"))

    def test_rainbow_reveals_the_rack_before_the_extra_tile(self):
        bag = Bag()
        rack = self._rainbow_rack(bag)
        extra = bag.take("squirrel", 1)
        state = build_state([rack, []], hidden=extra + bag.take("hedgehog", 2))
        self.assertIn("rainbow", DoubleSevenGame.get_legal_actions(state, "p0"))
        _, error = act(state, "p0", {"type": "rainbow", "tile": extra[0]})
        self.assertIsNone(error)
        self.assertEqual(len(state["players"]["p0"]["rack"]), 6)
        self.assertTrue(state["turn_flags"]["rainbow"])
        view = DoubleSevenGame.get_public_view(state, "p1")
        rival = next(row for row in view["players"] if row["player_id"] == "p0")
        # The five rack tiles were shown. The blind extra tile stays hidden.
        self.assertEqual(len(rival["rack_known"]), 5)
        self.assertNotIn("rack", rival)

    def test_rainbow_extra_tile_from_face_up_is_known(self):
        bag = Bag()
        rack = self._rainbow_rack(bag)
        extra = bag.take("squirrel", 1)
        state = build_state([rack, []], face_up=extra)
        _, error = act(state, "p0", {"type": "rainbow", "tile": extra[0]})
        self.assertIsNone(error)
        view = DoubleSevenGame.get_public_view(state, "p1")
        rival = next(row for row in view["players"] if row["player_id"] == "p0")
        self.assertEqual(len(rival["rack_known"]), 6)

    def test_rainbow_needs_five_animals_and_only_works_once(self):
        bag = Bag()
        rack = bag.take("rabbit", 4) + bag.take(CLOVER, 1)
        extra = bag.take("squirrel", 2)
        state = build_state([rack, []], face_up=extra)
        self.assertNotIn("rainbow", DoubleSevenGame.get_legal_actions(state, "p0"))
        self.assertIsNotNone(act(state, "p0", {"type": "rainbow", "tile": extra[0]})[1])

        bag = Bag()
        rack = self._rainbow_rack(bag)
        extra = bag.take("squirrel", 2)
        state = build_state([rack, []], face_up=extra)
        _, error = act(state, "p0", {"type": "rainbow", "tile": extra[0]})
        self.assertIsNone(error)
        self.assertNotIn("rainbow", DoubleSevenGame.get_legal_actions(state, "p0"))
        self.assertIsNotNone(act(state, "p0", {"type": "rainbow", "tile": extra[1]})[1])

    def test_rainbow_is_not_available_after_another_action(self):
        bag = Bag()
        rack = self._rainbow_rack(bag) + bag.take("rabbit")
        extra = bag.take("squirrel", 2)
        state = build_state([rack, []], face_up=extra)
        _, error = act(state, "p0", {"type": "create_group", "tiles": bag.used and [
            tile_id for tile_id in rack if TILE_SPECIES[tile_id] == "rabbit"
        ]})
        self.assertIsNone(error)
        self.assertNotIn("rainbow", DoubleSevenGame.get_legal_actions(state, "p0"))


class ActionTests(unittest.TestCase):
    def test_create_group_rules(self):
        bag = Bag()
        rabbit = bag.take("rabbit", 4)
        clover = bag.take(CLOVER, 2)
        state = build_state([rabbit + clover, []])
        _, error = act(state, "p0", {"type": "create_group", "tiles": rabbit[:2]})
        self.assertIsNone(error)
        self.assertEqual(len(state["groups"]), 1)
        # A second family of the same animal is not allowed.
        self.assertIn("You already have a family of that animal", act(
            state, "p0", {"type": "create_group", "tiles": rabbit[2:]})[1])

        bag = Bag()
        frog = bag.take("frog", 1)
        clover = bag.take(CLOVER, 1)
        state = build_state([frog + clover, []])
        _, error = act(state, "p0", {"type": "create_group", "tiles": frog + clover})
        self.assertIsNone(error)
        group = list(state["groups"].values())[0]
        self.assertEqual(group["species"], "frog")
        self.assertEqual(len(group["tiles"]), 2)

        bag = Bag()
        clovers = bag.take(CLOVER, 2)
        state = build_state([clovers, []])
        self.assertIsNotNone(act(state, "p0", {"type": "create_group", "tiles": clovers})[1])

        bag = Bag()
        mixed = bag.take("rabbit", 1) + bag.take("frog", 1)
        state = build_state([mixed, []])
        self.assertIsNotNone(act(state, "p0", {"type": "create_group", "tiles": mixed})[1])

        bag = Bag()
        single = bag.take("rabbit", 1)
        state = build_state([single, []])
        self.assertIsNotNone(act(state, "p0", {"type": "create_group", "tiles": single})[1])

    def test_other_players_families_do_not_block_creation(self):
        bag = Bag()
        state = build_state([bag.take("rabbit", 2), []], groups=[("p1", "rabbit", bag.take("rabbit", 5))])
        _, error = act(state, "p0", {"type": "create_group", "tiles": state["players"]["p0"]["rack"]})
        self.assertIsNone(error)

    def test_extend_rules(self):
        bag = Bag()
        own = ("p0", "owl", bag.take("owl", 3))
        rival = ("p1", "frog", bag.take("frog", 3))
        owl, clover, rabbit, frog = (bag.take("owl"), bag.take(CLOVER), bag.take("rabbit"), bag.take("frog"))
        state = build_state([owl + clover + rabbit + frog, []], groups=[own, rival])
        group_id, rival_id = list(state["groups"])
        _, error = act(state, "p0", {"type": "extend", "group": group_id, "tile": owl[0]})
        self.assertIsNone(error)
        self.assertEqual(len(state["groups"][group_id]["tiles"]), 4)
        _, error = act(state, "p0", {"type": "extend", "group": group_id, "tile": clover[0]})
        self.assertIsNone(error)
        self.assertEqual(len(state["groups"][group_id]["tiles"]), 5)
        # Wrong animal, and a family that belongs to someone else.
        self.assertIsNotNone(act(state, "p0", {"type": "extend", "group": group_id, "tile": rabbit[0]})[1])
        self.assertIsNotNone(act(state, "p0", {"type": "extend", "group": rival_id, "tile": frog[0]})[1])

    def test_swap_requires_equal_sizes_and_keeps_families_separate(self):
        bag = Bag()
        state = build_state(
            [[], []],
            groups=[
                ("p0", "owl", bag.take("owl", 3)),
                ("p1", "rabbit", bag.take("rabbit", 3)),
                ("p1", "frog", bag.take("frog", 2)),
            ],
        )
        mine, theirs, small = list(state["groups"])
        self.assertIsNotNone(act(state, "p0", {"type": "swap", "group": mine, "other": small})[1])
        self.assertIsNotNone(act(state, "p0", {"type": "swap", "group": theirs, "other": small})[1])
        _, error = act(state, "p0", {"type": "swap", "group": mine, "other": theirs})
        self.assertIsNone(error)
        self.assertEqual(state["groups"][mine]["owner"], "p1")
        self.assertEqual(state["groups"][theirs]["owner"], "p0")
        # The received family stays its own family, it is never merged.
        self.assertEqual(len(state["groups"]), 3)
        self.assertEqual(state["groups"][theirs]["species"], "rabbit")

    def test_grab_clover_from_any_family(self):
        bag = Bag()
        clovers = bag.take(CLOVER, 2)
        owls = bag.take("owl", 4)
        state = build_state(
            [owls[2:], []],
            groups=[
                ("p0", "owl", owls[:2] + clovers[:1]),
                ("p1", "frog", bag.take("frog", 2) + clovers[1:]),
            ],
        )
        own_id, rival_id = list(state["groups"])
        # A non-matching animal cannot grab the rival's clover.
        self.assertIsNotNone(act(state, "p0", {"type": "grab_clover", "group": rival_id, "tile": owls[2]})[1])
        _, error = act(state, "p0", {"type": "grab_clover", "group": own_id, "tile": owls[2]})
        self.assertIsNone(error)
        self.assertIn(clovers[0], state["players"]["p0"]["rack"])
        self.assertEqual(len(state["groups"][own_id]["tiles"]), 3)
        self.assertNotIn(clovers[0], state["groups"][own_id]["tiles"])

    def test_two_for_one_once_per_turn(self):
        bag = Bag()
        give = bag.take("rabbit", 2)
        centre = bag.take("owl", 2)
        state = build_state([give + bag.take("frog", 1), []], face_up=centre)
        # Cannot take one of the tiles that were just laid down.
        self.assertIsNotNone(act(state, "p0", {"type": "two_for_one", "tiles": give, "take": give[0]})[1])
        _, error = act(state, "p0", {"type": "two_for_one", "tiles": give, "take": centre[0]})
        self.assertIsNone(error)
        self.assertIn(centre[0], state["players"]["p0"]["rack"])
        self.assertEqual(sorted(state["face_up"]), sorted(give + centre[1:]))
        self.assertNotIn("two_for_one", DoubleSevenGame.get_legal_actions(state, "p0"))

    def test_two_for_one_needs_another_centre_tile(self):
        bag = Bag()
        state = build_state([bag.take("rabbit", 3), []])
        self.assertNotIn("two_for_one", DoubleSevenGame.get_legal_actions(state, "p0"))


class SevenTokenTests(unittest.TestCase):
    def test_seven_token_is_awarded_once_per_family(self):
        bag = Bag()
        owls = bag.take("owl", 8)
        state = build_state([owls[6:], []], groups=[("p0", "owl", owls[:6])])
        group_id = list(state["groups"])[0]
        _, error = act(state, "p0", {"type": "extend", "group": group_id, "tile": owls[6]})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["sevens"], 1)
        self.assertEqual(state["sevens_left"], 7)
        _, error = act(state, "p0", {"type": "extend", "group": group_id, "tile": owls[7]})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["sevens"], 1)
        self.assertEqual(state["sevens_left"], 7)

    def test_second_seven_token_gives_double_seven_and_ends_the_game(self):
        bag = Bag()
        owls = bag.take("owl", 7)
        frogs = bag.take("frog", 7)
        state = build_state(
            [owls[6:] + frogs[6:], []],
            groups=[("p0", "owl", owls[:6]), ("p0", "frog", frogs[:6])],
        )
        first, second = list(state["groups"])
        self.assertIsNone(act(state, "p0", {"type": "extend", "group": first, "tile": owls[6]})[1])
        self.assertIsNone(state["end_trigger"])
        self.assertIsNone(act(state, "p0", {"type": "extend", "group": second, "tile": frogs[6]})[1])
        self.assertTrue(state["players"]["p0"]["double_seven"])
        self.assertEqual(state["end_trigger"], {"by": "p0", "reason": "double_seven"})
        self.assertEqual(state["final_turns"], ["p1"])

    def test_creating_a_family_of_seven_awards_a_token(self):
        bag = Bag()
        owls = bag.take("owl", 7)
        state = build_state([owls, []])
        _, error = act(state, "p0", {"type": "create_group", "tiles": owls})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["sevens"], 1)

    def test_swapping_a_large_family_never_awards_a_token(self):
        bag = Bag()
        state = build_state(
            [[], []],
            groups=[("p0", "owl", bag.take("owl", 7)), ("p1", "frog", bag.take("frog", 7))],
        )
        mine, theirs = list(state["groups"])
        _, error = act(state, "p0", {"type": "swap", "group": mine, "other": theirs})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["sevens"], 0)
        self.assertEqual(state["players"]["p1"]["sevens"], 0)


class EndGameTests(unittest.TestCase):
    def test_last_centre_tile_triggers_one_final_turn_each(self):
        bag = Bag()
        last = bag.take("owl", 2)
        state = build_state([[], []], face_up=last, start="p0")
        state["phase"] = "draw"
        state["draw_need"] = 2
        _, error = act(state, "p0", {"type": "draw", "tiles": last})
        self.assertIsNone(error)
        self.assertEqual(state["end_trigger"], {"by": "p0", "reason": "pool_empty"})
        self.assertEqual(state["final_turns"], ["p1"])
        self.assertFalse(state["game_over"])
        self.assertIsNone(act(state, "p0", {"type": "pass"})[1])
        # The last player gets exactly one turn and skips the take step.
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(state["phase"], "actions")
        self.assertIsNone(act(state, "p1", {"type": "pass"})[1])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")

    def test_scoring_breakdown_and_tie_breaks(self):
        bag = Bag()
        state = build_state(
            [bag.take("rabbit", 2), bag.take("frog", 2)],
            groups=[("p0", "owl", bag.take("owl", 3)), ("p1", "frog", bag.take("frog", 3))],
        )
        state["players"]["p0"]["sevens"] = 1
        state["players"]["p0"]["double_seven"] = True
        state["players"]["p1"]["sevens"] = 1
        state["end_trigger"] = {"by": "p0", "reason": "double_seven"}
        _finish_game(state, [])
        rows = {row["player_id"]: row for row in state["result"]["rows"]}
        # p0: 3 tiles + 1 seven + 2 double-seven = 6; rack tiles score nothing.
        self.assertEqual(rows["p0"]["total"], 6)
        self.assertEqual(rows["p0"]["rack_count"], 2)
        # p1: 3 tiles + 1 seven = 4.
        self.assertEqual(rows["p1"]["total"], 4)
        self.assertEqual(state["winner_ids"], ["p0"])

        bag = Bag()
        state = build_state([[], []], groups=[("p0", "owl", bag.take("owl", 3)), ("p1", "frog", bag.take("frog", 3))])
        state["end_trigger"] = {"by": "p0", "reason": "pool_empty"}
        _finish_game(state, [])
        self.assertEqual(sorted(state["winner_ids"]), ["p0", "p1"])

        bag = Bag()
        state = build_state([[], []], groups=[("p0", "owl", bag.take("owl", 3)), ("p1", "frog", bag.take("frog", 3))])
        state["players"]["p1"]["double_seven"] = True
        state["end_trigger"] = {"by": "p0", "reason": "pool_empty"}
        _finish_game(state, [])
        self.assertEqual(state["winner_ids"], ["p1"])

    def test_confirm_end_gates_play_again(self):
        bag = Bag()
        state = build_state([[], []], groups=[("p0", "owl", bag.take("owl", 3))])
        _finish_game(state, [])
        self.assertEqual(DoubleSevenGame.get_legal_actions(state, "p0"), ["confirm_end"])
        self.assertIsNotNone(act(state, "p0", {"type": "play_again"})[1])
        self.assertIsNone(act(state, "p0", {"type": "confirm_end"})[1])
        self.assertIsNone(act(state, "p1", {"type": "confirm_end"})[1])
        self.assertIn("play_again", DoubleSevenGame.get_legal_actions(state, "p1"))
        _, error = act(state, "p1", {"type": "play_again"})
        self.assertIsNone(error)
        self.assertFalse(state["game_over"])
        self.assertEqual(state["games_played"], 1)
        self.assertEqual(len(state["players"]["p0"]["rack"]), 3)


class ViewAndSaveTests(unittest.TestCase):
    def test_public_view_hides_private_tiles(self):
        bag = Bag()
        state = build_state(
            [bag.take("rabbit", 2), bag.take("frog", 2)],
            face_up=bag.take("owl", 1),
            hidden=bag.take("bird", 2),
            groups=[("p0", "owl", bag.take("owl", 2))],
        )
        view = DoubleSevenGame.get_public_view(state, "p1")
        me = next(row for row in view["players"] if row["player_id"] == "p1")
        rival = next(row for row in view["players"] if row["player_id"] == "p0")
        self.assertEqual([tile["species"] for tile in me["rack"]], ["frog", "frog"])
        self.assertNotIn("rack", rival)
        self.assertEqual(rival["rack_count"], 2)
        self.assertEqual(rival["groups"][0]["species"], "owl")
        self.assertEqual([tile["species"] for tile in view["pool"]["face_up"]], ["owl"])
        self.assertEqual(len(view["pool"]["hidden"]), 2)
        hidden_ids = set(state["pool"]) - set(state["face_up"])
        self.assertFalse(hidden_ids & set(view["pool"]["hidden"]))
        self.assertTrue(all(isinstance(token, str) and token.startswith("h_")
                            for token in view["pool"]["hidden"]))

    def test_face_down_tiles_are_only_addressable_by_token(self):
        bag = Bag()
        face = bag.take("rabbit", 1)
        hidden = bag.take("frog", 2)
        state = build_state([[], []], face_up=face, hidden=hidden)
        state["phase"] = "draw"
        state["draw_need"] = 2
        tokens = DoubleSevenGame.get_public_view(state, "p0")["pool"]["hidden"]
        self.assertEqual(tokens, [_hidden_token(state, tile_id) for tile_id in hidden])
        # A raw id would reveal the animal, so a browser may not use one.
        self.assertIsNotNone(
            DoubleSevenGame.apply_action(state, "p0", {"type": "draw", "tiles": [face[0], hidden[0]]})[1])
        self.assertEqual(state["phase"], "draw")
        # Handles for a face-up tile or invented handles are refused too.
        self.assertIsNotNone(DoubleSevenGame.apply_action(
            state, "p0", {"type": "draw", "tiles": [face[0], _hidden_token(state, face[0])]})[1])
        self.assertIsNotNone(DoubleSevenGame.apply_action(
            state, "p0", {"type": "draw", "tiles": [face[0], "h_" + "0" * 20]})[1])
        _, error = DoubleSevenGame.apply_action(
            state, "p0", {"type": "draw", "tiles": [face[0], tokens[0]]})
        self.assertIsNone(error)
        self.assertEqual(state["players"]["p0"]["rack"], [face[0], hidden[0]])

    def test_serialize_round_trip_and_corrupt_save(self):
        state = DoubleSevenGame.init_game({"seed": "save"}, players(3))
        restored = DoubleSevenGame.deserialize(DoubleSevenGame.serialize(state))
        self.assertEqual(restored["pool"], state["pool"])
        corrupt = DoubleSevenGame.serialize(state)
        corrupt["pool"].pop()
        with self.assertRaises(ValueError):
            DoubleSevenGame.deserialize(corrupt)
        wrong = DoubleSevenGame.serialize(state)
        wrong["game_id"] = "other"
        with self.assertRaises(ValueError):
            DoubleSevenGame.deserialize(wrong)


class BotTests(unittest.TestCase):
    def test_bot_games_finish_and_conserve_tiles(self):
        for count in (2, 3, 4):
            for seed in range(3):
                with self.subTest(players=count, seed=seed):
                    seats = [
                        {"player_id": "b%d" % index, "name": "Bot %d" % index, "seat": index, "is_bot": True}
                        for index in range(count)
                    ]
                    state = DoubleSevenGame.init_game({"seed": "bot-%d-%d" % (count, seed)}, seats)
                    steps = 0
                    while not state["game_over"] and steps < 5000:
                        current = state["current_turn"]
                        action = DoubleSevenGame.bot_move(state, current)
                        self.assertIsNotNone(action)
                        _, error = act(state, current, action)
                        self.assertIsNone(error, action)
                        steps += 1
                    self.assertTrue(state["game_over"])
                    all_tiles = list(state["pool"]) + list(state["removed"])
                    for player in state["players"].values():
                        all_tiles += player["rack"]
                    for group in state["groups"].values():
                        all_tiles += group["tiles"]
                    self.assertEqual(sorted(all_tiles), list(range(TILE_COUNT)))
                    self.assertEqual(state["result"]["winners"], state["winner_ids"])
                    self.assertTrue(state["winner_ids"])


if __name__ == "__main__":
    unittest.main()
