import random
import unittest

from game.cascadia import (
    CARDS, CATALOG, DIRECTIONS, HABITAT_IDS, MARKET_SIZE, NATURE_SUPPLY, TURNS_PER_PLAYER, WILDLIFE_IDS,
    CascadiaGame, _start_turn, base_edges, cell_key, corridor_report, frontier_cells, majority_bonus, make_cell,
    rotated_edges, score_board, score_game,
)


def tile_id(habitats, wildlife=None, keystone=None):
    for tile in CATALOG["tiles"]:
        if sorted(tile["habitats"]) != sorted(habitats):
            continue
        if wildlife is not None and tuple(tile["wildlife"]) != tuple(wildlife):
            continue
        if keystone is not None and tile["keystone"] != keystone:
            continue
        return tile["id"]
    raise AssertionError(f"no tile for {habitats} {wildlife}")


def tile_with_wildlife(animal, keystone=False, exclude=None):
    for tile in CATALOG["tiles"]:
        if animal in tile["wildlife"] and tile["keystone"] == keystone and (exclude is None or exclude not in tile["wildlife"]):
            return tile["id"]
    raise AssertionError(animal)


def board(entries, habitats=("forest",)):
    cells = {}
    for (q, r), token in entries.items():
        cell = make_cell(tile_id(habitats), q, r, 0)
        cell["token"] = token
        cells[cell_key(q, r)] = cell
    return cells


def animal_points(cells, animal, variant="A"):
    cards = {name: variant for name in WILDLIFE_IDS}
    return score_board(cells, cards)["wildlife"][animal]["points"]


def new_game(count=2, seed=11, config=None):
    players = [{"player_id": f"p{index}", "name": f"P{index}", "seat": index, "is_bot": False}
               for index in range(count)]
    return CascadiaGame.init_game(config if config is not None else {"seed": seed}, players)


def set_market(state, entries):
    state["market"] = [{"tile": tile, "wildlife": wildlife} for tile, wildlife in entries]


def act(state, player_id, action):
    events, error = CascadiaGame.apply_action(state, player_id, {**action, "step": state["step"]})
    return events, error


def ok(state, player_id, action):
    events, error = act(state, player_id, action)
    if error:
        raise AssertionError(f"{action} failed: {error}")
    return events


def play_turn(state, player_id, tile_slot=0, wildlife_slot=None, rot=0):
    """Draft a pair, place the tile on the first frontier cell, and place or skip the token."""
    ok(state, player_id, {"type": "select", "tile": tile_slot, "wildlife": tile_slot if wildlife_slot is None else wildlife_slot})
    cells = state["players"][player_id]["cells"]
    q, r = frontier_cells(cells)[0]
    ok(state, player_id, {"type": "place_tile", "q": q, "r": r, "rot": rot})
    draft = state["turn"]["draft"]
    if not state["turn"]["token_done"]:
        targets = [key for key, cell in cells.items()
                   if cell["token"] is None and draft["wildlife"] in cell["wildlife"]]
        if targets:
            tq, tr = (int(part) for part in targets[0].split(","))
            ok(state, player_id, {"type": "place_token", "q": tq, "r": tr})
        else:
            ok(state, player_id, {"type": "skip_token"})


def _wildlife_in_play(state):
    """Every wildlife token is in the bag, the display, an environment, set aside, or removed (solo)."""
    total = len(state["bag"]) + len(state["wiped"]) + len(state["removed_wildlife"])
    total += sum(1 for slot in state["market"] if slot["wildlife"] is not None)
    total += sum(1 for player in state["players"].values() for cell in player["cells"].values() if cell["token"])
    return total


class CascadiaScoringTests(unittest.TestCase):
    def test_edges_model(self):
        self.assertEqual(base_edges(("forest",)), ("forest",) * 6)
        river = base_edges(("river", "mountain"))
        self.assertEqual([index for index, edge in enumerate(river) if edge == "river"], [0, 3])
        split = base_edges(("forest", "prairie"))
        self.assertEqual(split.count("forest"), 3)
        self.assertEqual(split.count("prairie"), 3)
        self.assertEqual(rotated_edges(("forest", "prairie"), 1), split[5:] + split[:5])

    def test_corridors_need_matching_edges(self):
        forest = tile_id(("forest",), keystone=True)
        cells = {cell_key(q, 0): make_cell(forest, q, 0, 0) for q in range(4)}
        cells[cell_key(0, 2)] = make_cell(forest, 0, 2, 0)
        report = corridor_report(cells)
        self.assertEqual(report["forest"]["largest"], 4)
        self.assertEqual(report["prairie"]["largest"], 0)
        mixed_tile = next(tile for tile in CATALOG["tiles"] if set(tile["habitats"]) == {"forest", "prairie"})
        first, second = mixed_tile["habitats"]
        flat = {cell_key(0, 0): make_cell(mixed_tile["id"], 0, 0, 0),
                cell_key(1, 0): make_cell(mixed_tile["id"], 1, 0, 0)}
        report = corridor_report(flat)
        self.assertEqual((report[first]["largest"], report[second]["largest"]), (1, 1))
        matched = {cell_key(0, 0): make_cell(mixed_tile["id"], 0, 0, 3),
                   cell_key(1, 0): make_cell(mixed_tile["id"], 1, 0, 0)}
        report = corridor_report(matched)
        self.assertEqual((report[first]["largest"], report[second]["largest"]), (1, 2))

    def test_majority_bonus(self):
        self.assertEqual(majority_bonus({"a": 7}, 1), {"a": 2})
        self.assertEqual(majority_bonus({"a": 6}, 1), {"a": 0})
        self.assertEqual(majority_bonus({"a": 5, "b": 3}, 2), {"a": 2, "b": 0})
        self.assertEqual(majority_bonus({"a": 5, "b": 5}, 2), {"a": 1, "b": 1})
        self.assertEqual(majority_bonus({"a": 6, "b": 4, "c": 2}, 3), {"a": 3, "b": 1, "c": 0})
        self.assertEqual(majority_bonus({"a": 6, "b": 6, "c": 2}, 3), {"a": 2, "b": 2, "c": 0})
        self.assertEqual(majority_bonus({"a": 4, "b": 4, "c": 4}, 3), {"a": 1, "b": 1, "c": 1})
        self.assertEqual(majority_bonus({"a": 6, "b": 3, "c": 3}, 4), {"a": 3, "b": 0, "c": 0})
        self.assertEqual(majority_bonus({"a": 0, "b": 0}, 2), {"a": 0, "b": 0})

    def test_bear_cards(self):
        pairs = board({(0, 0): "bear", (1, 0): "bear", (0, 3): "bear", (1, 3): "bear"})
        self.assertEqual(animal_points(pairs, "bear", "A"), 11)
        self.assertEqual(animal_points(pairs, "bear", "B"), 0)
        self.assertEqual(animal_points(pairs, "bear", "C"), 10)
        self.assertEqual(animal_points(pairs, "bear", "D"), 10)
        triples = board({(0, 0): "bear", (1, 0): "bear", (0, 1): "bear"})
        self.assertEqual(animal_points(triples, "bear", "A"), 0)
        self.assertEqual(animal_points(triples, "bear", "B"), 10)
        mixed = board({(0, 0): "bear", (3, 0): "bear", (4, 0): "bear", (6, 0): "bear",
                       (7, 0): "bear", (6, 1): "bear"})
        self.assertEqual(animal_points(mixed, "bear", "C"), 2 + 5 + 8 + 3)
        self.assertEqual(animal_points(mixed, "bear", "D"), 5 + 8)
        four = board({(0, 0): "bear", (1, 0): "bear", (0, 1): "bear", (1, 1): "bear"})
        self.assertEqual(animal_points(four, "bear", "D"), 13)

    def test_elk_cards(self):
        line = board({(0, 0): "elk", (1, 0): "elk", (2, 0): "elk"})
        self.assertEqual(animal_points(line, "elk", "A"), 9)
        triangle = board({(0, 0): "elk", (1, 0): "elk", (0, 1): "elk"})
        self.assertEqual(animal_points(triangle, "elk", "A"), 7)
        self.assertEqual(animal_points(triangle, "elk", "B"), 9)
        diamond = board({(0, 0): "elk", (1, 0): "elk", (0, 1): "elk", (1, 1): "elk"})
        self.assertEqual(animal_points(diamond, "elk", "B"), 13)
        herd = board({(index, 0): "elk" for index in range(8)})
        self.assertEqual(animal_points(herd, "elk", "C"), 28)
        ring = board({(q, r): "elk" for q, r in DIRECTIONS} | {(0, 0): None})
        self.assertEqual(animal_points(ring, "elk", "D"), 21)
        arc = board({(1, 0): "elk", (0, 1): "elk", (-1, 1): "elk", (0, 0): None})
        self.assertEqual(animal_points(arc, "elk", "D"), 8)
        self.assertEqual(animal_points(arc, "elk", "C"), 7)

    def test_salmon_cards(self):
        run4 = board({(index, 0): "salmon" for index in range(4)})
        self.assertEqual(animal_points(run4, "salmon", "A"), 12)
        self.assertEqual(animal_points(run4, "salmon", "B"), 11)
        self.assertEqual(animal_points(run4, "salmon", "C"), 12)
        triangle = board({(0, 0): "salmon", (1, 0): "salmon", (0, 1): "salmon"})
        self.assertEqual(animal_points(triangle, "salmon", "A"), 8)
        crowded = dict(triangle)
        crowded[cell_key(-1, 0)] = make_cell(tile_id(("forest",)), -1, 0, 0)
        crowded[cell_key(-1, 0)]["token"] = "salmon"
        self.assertEqual(animal_points(crowded, "salmon", "A"), 0)
        run7 = board({(index, 0): "salmon" for index in range(7)})
        self.assertEqual(animal_points(run7, "salmon", "A"), 25)
        self.assertEqual(animal_points(run7, "salmon", "B"), 17)
        self.assertEqual(animal_points(run7, "salmon", "C"), 15)
        short = board({(0, 0): "salmon", (1, 0): "salmon"})
        self.assertEqual(animal_points(short, "salmon", "C"), 0)
        self.assertEqual(animal_points(short, "salmon", "D"), 0)
        adjacent = board({(0, 0): "salmon", (1, 0): "salmon", (2, 0): "salmon",
                          (0, 1): "bear", (1, 1): "elk", (2, 1): None})
        self.assertEqual(animal_points(adjacent, "salmon", "D"), 3 + 2)

    def test_hawk_cards(self):
        isolated = board({(0, 0): "hawk", (0, 3): "hawk", (3, 0): "hawk"})
        self.assertEqual(animal_points(isolated, "hawk", "A"), 8)
        self.assertEqual(animal_points(isolated, "hawk", "B"), 9)
        self.assertEqual(animal_points(isolated, "hawk", "C"), 9)
        line = board({(0, 0): "hawk", (2, 0): "hawk", (5, 0): "hawk"})
        self.assertEqual(animal_points(line, "hawk", "B"), 9)
        self.assertEqual(animal_points(line, "hawk", "C"), 6)
        blocked = board({(0, 0): "hawk", (1, 0): "hawk", (2, 0): "hawk"})
        self.assertEqual(animal_points(blocked, "hawk", "C"), 6)
        self.assertEqual(animal_points(blocked, "hawk", "A"), 0)
        between = board({(0, 0): "hawk", (3, 0): "hawk", (1, 0): "bear", (2, 0): "elk"})
        self.assertEqual(animal_points(between, "hawk", "D"), 7)
        single_type = board({(0, 0): "hawk", (2, 0): "hawk", (1, 0): "bear"})
        self.assertEqual(animal_points(single_type, "hawk", "D"), 4)
        empty_between = board({(0, 0): "hawk", (2, 0): "hawk"})
        self.assertEqual(animal_points(empty_between, "hawk", "D"), 0)

    def test_fox_cards(self):
        mixed = board({(0, 0): "fox", (1, 0): "bear", (0, 1): "elk", (-1, 1): "salmon"})
        self.assertEqual(animal_points(mixed, "fox", "A"), 3)
        with_fox = board({(0, 0): "fox", (1, 0): "fox", (0, 1): "bear", (-1, 1): "salmon"})
        self.assertEqual(animal_points(with_fox, "fox", "A"), 2 + 3)
        paired = board({(0, 0): "fox", (1, 0): "bear", (0, 1): "bear", (-1, 1): "elk"})
        self.assertEqual(animal_points(paired, "fox", "B"), 3)
        self.assertEqual(animal_points(paired, "fox", "C"), 2)
        abundant = board({(0, 0): "fox", (1, 0): "bear", (0, 1): "bear", (-1, 1): "bear"})
        self.assertEqual(animal_points(abundant, "fox", "C"), 3)
        pair = board({(0, 0): "fox", (1, 0): "fox", (0, 1): "bear", (-1, 1): "bear", (2, 0): "elk"})
        self.assertEqual(animal_points(pair, "fox", "D"), 5)

    def test_score_game_totals(self):
        state = new_game(3, seed=5)
        scores = score_game(state)
        for player_id, entry in scores.items():
            self.assertEqual(entry["total"], entry["wildlife_points"] + entry["corridor_points"]
                             + entry["bonus_points"] + entry["nature_points"])
            self.assertEqual(set(entry["corridors"]), set(HABITAT_IDS))
            self.assertEqual(set(entry["wildlife"]), set(WILDLIFE_IDS))


class CascadiaEngineTests(unittest.TestCase):
    def test_setup_counts(self):
        for count in (1, 2, 3, 4):
            state = new_game(count, seed=3)
            self.assertEqual(len(state["market"]), MARKET_SIZE)
            self.assertEqual(len(state["deck"]) + MARKET_SIZE, TURNS_PER_PLAYER * max(count, 2) + 3)
            self.assertEqual(len(state["bag"]), 100 - MARKET_SIZE)
            self.assertEqual(state["nature_supply"], NATURE_SUPPLY)
            self.assertEqual(set(state["cards"].values()), {"A"})
            for player in state["players"].values():
                self.assertEqual(len(player["cells"]), 3)
                self.assertEqual(player["nature"], 0)
                self.assertTrue(all(cell["starter"] for cell in player["cells"].values()))

    def test_random_cards_and_seed(self):
        first = new_game(2, seed=21, config={"cards": "random", "seed": 21})
        second = new_game(2, seed=21, config={"cards": "random", "seed": 21})
        self.assertEqual(first["cards"], second["cards"])
        self.assertEqual(first["deck"], second["deck"])
        self.assertTrue(set(first["cards"].values()) <= set("ABCD"))
        with self.assertRaises(ValueError):
            new_game(2, config={"cards": "Z"})

    def test_tile_placement_rules(self):
        state = new_game(2, seed=4)
        ok(state, "p0", {"type": "select", "tile": 0, "wildlife": 0})
        _, error = act(state, "p0", {"type": "place_tile", "q": 6, "r": 6, "rot": 0})
        self.assertTrue(error)
        _, error = act(state, "p0", {"type": "place_tile", "q": 0, "r": 0, "rot": 0})
        self.assertTrue(error)
        q, r = frontier_cells(state["players"]["p0"]["cells"])[0]
        ok(state, "p0", {"type": "place_tile", "q": q, "r": r, "rot": 2})
        self.assertEqual(state["players"]["p0"]["cells"][cell_key(q, r)]["rot"], 2)
        _, error = act(state, "p0", {"type": "place_tile", "q": q, "r": r, "rot": 0})
        self.assertTrue(error)

    def test_token_rules_and_keystone_bonus(self):
        state = new_game(2, seed=4)
        keystone = tile_with_wildlife("bear", keystone=True)
        set_market(state, [(keystone, "bear")] * 4)
        ok(state, "p0", {"type": "select", "tile": 0, "wildlife": 0})
        q, r = frontier_cells(state["players"]["p0"]["cells"])[0]
        ok(state, "p0", {"type": "place_tile", "q": q, "r": r, "rot": 0})
        ok(state, "p0", {"type": "place_token", "q": q, "r": r})
        self.assertEqual(state["players"]["p0"]["nature"], 1)
        self.assertEqual(state["nature_supply"], NATURE_SUPPLY - 1)
        self.assertEqual(state["current_turn"], "p1")
        state["players"]["p1"]["cells"]["0,0"]["token"] = "bear"
        set_market(state, [(keystone, "bear")] * 4)
        ok(state, "p1", {"type": "select", "tile": 0, "wildlife": 0})
        other = frontier_cells(state["players"]["p1"]["cells"])[0]
        ok(state, "p1", {"type": "place_tile", "q": other[0], "r": other[1], "rot": 0})
        _, error = act(state, "p1", {"type": "place_token", "q": 0, "r": 0})
        self.assertTrue(error)
        ok(state, "p1", {"type": "skip_token"})
        self.assertEqual(state["stage"], "round_review")

    def test_token_must_match_tile(self):
        state = new_game(2, seed=9)
        fox_tile = tile_with_wildlife("fox", keystone=True, exclude="salmon")
        set_market(state, [(fox_tile, "salmon")] * 4)
        ok(state, "p0", {"type": "select", "tile": 0, "wildlife": 0})
        q, r = frontier_cells(state["players"]["p0"]["cells"])[0]
        ok(state, "p0", {"type": "place_tile", "q": q, "r": r, "rot": 0})
        _, error = act(state, "p0", {"type": "place_token", "q": q, "r": r})
        self.assertTrue(error)
        bag_before = len(state["bag"])
        ok(state, "p0", {"type": "skip_token"})
        # The skipped token goes back into the bag and the empty display slot is refilled.
        self.assertEqual(len(state["bag"]), bag_before)
        self.assertEqual(state["current_turn"], "p1")

    def test_cross_slot_pick_costs_nature_token(self):
        state = new_game(2, seed=4)
        _, error = act(state, "p0", {"type": "select", "tile": 0, "wildlife": 1})
        self.assertTrue(error)
        state["players"]["p0"]["nature"] = 1
        ok(state, "p0", {"type": "select", "tile": 0, "wildlife": 1})
        self.assertEqual(state["players"]["p0"]["nature"], 0)
        self.assertIsNone(state["market"][0]["tile"])
        self.assertIsNone(state["market"][1]["wildlife"])
        self.assertIsNotNone(state["market"][0]["wildlife"])
        self.assertIsNotNone(state["market"][1]["tile"])

    def test_overpopulation_auto_and_free_wipe(self):
        state = new_game(2, seed=6)
        set_market(state, [(state["market"][index]["tile"], "bear") for index in range(4)])
        bag_before = len(state["bag"])
        _start_turn(state)
        kinds = [slot["wildlife"] for slot in state["market"]]
        self.assertTrue(all(kind is not None for kind in kinds))
        self.assertFalse(len(set(kinds)) == 1)
        self.assertEqual(len(state["bag"]), bag_before)
        self.assertEqual(state["wiped"], [])
        set_market(state, [(state["market"][index]["tile"], "bear" if index < 3 else "elk") for index in range(4)])
        state["turn"]["wipe_used"] = False
        self.assertEqual(CascadiaGame.get_public_view(state, "p0")["free_wipe"], {"kind": "bear", "slots": [0, 1, 2]})
        ok(state, "p0", {"type": "wipe", "slots": [0, 1, 2]})
        self.assertEqual(state["players"]["p0"]["nature"], 0)
        self.assertTrue(state["turn"]["wipe_used"])
        self.assertIsNone(CascadiaGame.get_public_view(state, "p0")["free_wipe"])
        _, error = act(state, "p0", {"type": "wipe", "slots": [0]})
        self.assertTrue(error)
        state["players"]["p0"]["nature"] = 1
        ok(state, "p0", {"type": "wipe", "slots": [0, 1]})
        self.assertEqual(state["players"]["p0"]["nature"], 0)

    def test_round_review_requires_everyone(self):
        state = new_game(2, seed=8)
        play_turn(state, "p0")
        play_turn(state, "p1")
        self.assertEqual(state["stage"], "round_review")
        self.assertEqual(CascadiaGame.get_legal_actions(state, "p0"), ["next_round"])
        ok(state, "p0", {"type": "next_round"})
        self.assertEqual(state["stage"], "round_review")
        self.assertEqual(CascadiaGame.get_legal_actions(state, "p0"), [])
        ok(state, "p1", {"type": "next_round"})
        self.assertEqual(state["stage"], "playing")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["current_turn"], "p0")

    def test_final_review_needs_all_confirmations(self):
        state = new_game(2, seed=8)
        play_turn(state, "p0")
        state["deck"] = []
        play_turn(state, "p1")
        self.assertEqual(state["stage"], "final_review")
        self.assertFalse(state["game_over"])
        ok(state, "p0", {"type": "confirm_end"})
        self.assertFalse(state["game_over"])
        ok(state, "p1", {"type": "confirm_end"})
        self.assertTrue(state["game_over"])
        self.assertEqual(state["stage"], "game_over")
        self.assertTrue(state["winner"])
        self.assertEqual(CascadiaGame.get_legal_actions(state, "p0"), [])

    def test_full_bot_game_lengths(self):
        for count in (1, 2, 4):
            state = new_game(count, seed=30 + count)
            guard = 0
            while not state["game_over"] and guard < 5000:
                guard += 1
                if state["stage"] in ("round_review", "final_review"):
                    kind = "next_round" if state["stage"] == "round_review" else "confirm_end"
                    for player_id in state["turn_order"]:
                        if player_id not in state["review_ready"]:
                            ok(state, player_id, {"type": kind})
                    continue
                player_id = state["current_turn"]
                move = CascadiaGame.bot_move(state, player_id)
                self.assertIsNotNone(move)
                ok(state, player_id, move)
            self.assertTrue(state["game_over"])
            for player in state["players"].values():
                self.assertEqual(player["turns"], TURNS_PER_PLAYER)
                self.assertEqual(len(player["cells"]), 3 + TURNS_PER_PLAYER)
            self.assertEqual(_wildlife_in_play(state), 100)

    def test_solo_setup_and_discard(self):
        state = new_game(1, seed=12)
        self.assertEqual(len(state["deck"]) + MARKET_SIZE, 43)
        first_market = [slot["tile"] for slot in state["market"]]
        ok(state, "p0", {"type": "select", "tile": 0, "wildlife": 0})
        q, r = frontier_cells(state["players"]["p0"]["cells"])[0]
        ok(state, "p0", {"type": "place_tile", "q": q, "r": r, "rot": 0})
        ok(state, "p0", {"type": "skip_token"})
        self.assertEqual(state["stage"], "round_review")
        self.assertEqual(len(state["removed_tiles"]), 1)
        self.assertIn(first_market[3], state["removed_tiles"])
        self.assertEqual(state["market"][0]["tile"], first_market[1])
        self.assertIsNotNone(state["market"][3]["tile"])
        self.assertEqual(state["round"], 1)

    def test_random_playouts_finish(self):
        rng = random.Random(77)
        for count in (1, 3):
            state = new_game(count, seed=40 + count)
            guard = 0
            while not state["game_over"] and guard < 6000:
                guard += 1
                if state["stage"] in ("round_review", "final_review"):
                    kind = "next_round" if state["stage"] == "round_review" else "confirm_end"
                    for player_id in state["turn_order"]:
                        if player_id not in state["review_ready"]:
                            ok(state, player_id, {"type": kind})
                    continue
                player_id = state["current_turn"]
                legal = CascadiaGame.get_legal_actions(state, player_id)
                self.assertTrue(legal)
                kind = rng.choice(legal)
                move = {"type": kind}
                cells = state["players"][player_id]["cells"]
                if kind == "select":
                    slot = rng.randrange(MARKET_SIZE)
                    move.update({"tile": slot, "wildlife": slot})
                elif kind == "wipe":
                    move["slots"] = [rng.randrange(MARKET_SIZE)]
                elif kind == "place_tile":
                    q, r = rng.choice(frontier_cells(cells))
                    move.update({"q": q, "r": r, "rot": rng.randrange(6)})
                elif kind == "place_token":
                    wildlife = state["turn"]["draft"]["wildlife"]
                    targets = [key for key, cell in cells.items() if cell["token"] is None and wildlife in cell["wildlife"]]
                    key = rng.choice(targets)
                    move.update({"q": int(key.split(",")[0]), "r": int(key.split(",")[1])})
                _, error = act(state, player_id, move)
                if error and kind != "wipe":
                    raise AssertionError(f"{move} failed: {error}")
            self.assertTrue(state["game_over"])

    def test_public_view_and_step_guard(self):
        state = new_game(2, seed=15)
        view = CascadiaGame.get_public_view(state, "p0")
        self.assertNotIn("seed", view["config"])
        self.assertEqual(view["you"], "p0")
        self.assertEqual(len(view["players"]), 2)
        self.assertTrue(all("cells" in player for player in view["players"]))
        self.assertIn("select", view["legal_actions"])
        self.assertIn("scores", view)
        ok(state, "p0", {"type": "select", "tile": 0, "wildlife": 0})
        view = CascadiaGame.get_public_view(state, "p0")
        self.assertTrue(view["frontier"])
        self.assertIn("place_tile", view["legal_actions"])
        stale = state["step"] - 1
        _, error = CascadiaGame.apply_action(state, "p0", {"type": "skip_token", "step": stale})
        self.assertTrue(error)
        _, error = CascadiaGame.apply_action(state, "p1", {"type": "select", "tile": 0, "wildlife": 0, "step": state["step"]})
        self.assertTrue(error)
        spectator = CascadiaGame.get_public_view(state, "nobody")
        self.assertIsNone(spectator["you"])
        self.assertEqual(spectator["frontier"], [])

    def test_serialize_round_trip(self):
        state = new_game(2, seed=18)
        play_turn(state, "p0")
        payload = CascadiaGame.serialize(state)
        restored = CascadiaGame.deserialize(payload)
        self.assertEqual(restored, state)
        with self.assertRaises(ValueError):
            CascadiaGame.deserialize({"game_id": "harmonies", "schema_version": 1})


class CascadiaRoomIntegrationTests(unittest.IsolatedAsyncioTestCase):
    """Drive the real room handlers in app.py with a stub Socket.IO server."""

    async def asyncSetUp(self):
        from tempfile import TemporaryDirectory
        import app
        from tests.test_room_session import DummySio
        self.app = app
        self.old_sio, self.old_data = app.sio, app.DATA_DIR
        self.old_rooms, self.old_sessions = dict(app.ROOMS), dict(app.SESSIONS)
        self.temp = TemporaryDirectory()
        app.sio, app.DATA_DIR = DummySio(), self.temp.name
        app.ROOMS.clear()
        app.SESSIONS.clear()

    async def asyncTearDown(self):
        app = self.app
        for room in app.ROOMS.values():
            room.status = "game_over"
        app.sio, app.DATA_DIR = self.old_sio, self.old_data
        app.ROOMS.clear()
        app.ROOMS.update(self.old_rooms)
        app.SESSIONS.clear()
        app.SESSIONS.update(self.old_sessions)
        self.temp.cleanup()

    def errors(self):
        return [emit["payload"] for emit in self.app.sio.emits if emit["event"] == "system:error"]

    async def make_room(self, count=2, config=None):
        app = self.app
        config = dict(config or {})
        await app.on_room_create("sid-0", {"name": "Alice", "game_type": "cascadia", "config": config})
        room = app.ROOMS[app.SESSIONS["sid-0"]["room_id"]]
        sids = ["sid-0"]
        for index in range(1, count):
            sid = f"sid-{index}"
            await app.on_room_join(sid, {"room_id": room.room_id, "name": f"Guest {index}"})
            sids.append(sid)
        for sid in sids:
            await app.on_room_ready(sid, {"ready": True})
        await app.on_room_start("sid-0", {"config": config})
        return room, {sid: app.SESSIONS[sid]["player_id"] for sid in sids}

    async def test_listing_start_and_private_seed(self):
        app = self.app
        games = await app.api_list_games()
        entry = next(game for game in games if game["game_id"] == "cascadia")
        self.assertEqual((entry["name"], entry["name_zh"]), ("Cascadia", "卡斯卡迪亚"))
        self.assertEqual((entry["min_players"], entry["max_players"], entry["player_counts"]), (1, 4, [1, 2, 3, 4]))
        self.assertTrue(entry["has_strategic_ai"])
        self.assertEqual({tag["id"] for tag in entry["tags"]}, {"puzzle", "abstract", "euro"})

        room, seats = await self.make_room(2, {"cards": "A", "seed": 7})
        self.assertEqual(room.status, "in_game")
        self.assertEqual(room.game_state["stage"], "playing")
        self.assertEqual(len(room.game_state["market"]), MARKET_SIZE)
        for player_id in seats.values():
            self.assertEqual(len(room.game_state["players"][player_id]["cells"]), 3)
        room_states = [emit["payload"] for emit in app.sio.emits if emit["event"] == "room:state"]
        self.assertEqual(room_states[-1]["game_config"]["cards"], "A")
        self.assertNotIn("seed", room_states[-1]["game_config"])
        self.assertEqual(room.game_config["seed"], 7)

        payloads = [emit for emit in app.sio.emits if emit["event"] == "game:state"]
        payload = next(emit["payload"] for emit in reversed(payloads) if emit["to"] == "sid-0")
        self.assertEqual(payload["game_type"], "cascadia")
        view = payload["view"]
        self.assertEqual(view["you"], seats["sid-0"])
        self.assertNotIn("bag", view)
        self.assertIn("bag_count", view)
        self.assertIn("select", view["legal_actions"])

    async def test_turn_guard_and_action_flow(self):
        app = self.app
        room, seats = await self.make_room(2, {"seed": 9})
        current = room.game_state["current_turn"]
        turn_sid = next(sid for sid, player_id in seats.items() if player_id == current)
        other_sid = next(sid for sid in seats if sid != turn_sid)

        before = len(self.errors())
        step = room.game_state["step"]
        await app.on_game_action(other_sid, {"action": {"type": "select", "tile": 0, "wildlife": 0, "step": step}})
        self.assertEqual(len(self.errors()), before + 1)
        self.assertEqual(room.game_state["phase"], "select")

        await app.on_game_action(turn_sid, {"action": {"type": "select", "tile": 0, "wildlife": 0, "step": step}})
        self.assertEqual(room.game_state["phase"], "place")
        self.assertEqual(room.game_state["step"], step + 1)

        before = len(self.errors())
        await app.on_game_action(turn_sid, {"action": {"type": "place_tile", "q": 0, "r": 0, "rot": 0, "step": step}})
        self.assertEqual(len(self.errors()), before + 1)

        cells = room.game_state["players"][current]["cells"]
        q, r = frontier_cells(cells)[0]
        await app.on_game_action(turn_sid, {"action": {
            "type": "place_tile", "q": q, "r": r, "rot": 0, "step": room.game_state["step"]}})
        await app.on_game_action(turn_sid, {"action": {"type": "skip_token", "step": room.game_state["step"]}})
        self.assertEqual(room.game_state["current_turn"], seats[other_sid])
        self.assertEqual(len(room.game_state["players"][current]["cells"]), 4)
        self.assertEqual(len(self.errors()), before + 1)

    async def test_final_confirm_and_reopen_guard(self):
        app = self.app
        room, seats = await self.make_room(2, {"seed": 21})
        guard = 0
        while room.game_state["stage"] != "final_review" and guard < 5000:
            guard += 1
            state = room.game_state
            if state["stage"] == "round_review":
                for player_id in state["turn_order"]:
                    if player_id not in state["review_ready"]:
                        CascadiaGame.apply_action(room.game_state, player_id, {"type": "next_round", "step": room.game_state["step"]})
                continue
            player_id = state["current_turn"]
            CascadiaGame.apply_action(room.game_state, player_id, CascadiaGame.bot_move(state, player_id))
        self.assertEqual(room.game_state["stage"], "final_review")
        self.assertFalse(room.game_state["game_over"])

        before = len(self.errors())
        await app.on_room_reopen("sid-0", {})
        self.assertEqual(len(self.errors()), before + 1)
        self.assertIn("confirm", str(self.errors()[-1]).lower())
        self.assertEqual(app.SESSIONS["sid-0"]["room_id"], room.room_id)

        for sid in ("sid-0", "sid-1"):
            await app.on_game_action(sid, {"action": {"type": "confirm_end", "step": room.game_state["step"]}})
        self.assertTrue(room.game_state["game_over"])
        self.assertEqual(room.status, "game_over")

        await app.on_room_reopen("sid-0", {})
        new_room_id = app.SESSIONS["sid-0"]["room_id"]
        self.assertNotEqual(new_room_id, room.room_id)
        self.assertEqual(app.ROOMS[new_room_id].game_type, "cascadia")
        self.assertEqual(len(self.errors()), before + 1)


if __name__ == "__main__":
    unittest.main()
