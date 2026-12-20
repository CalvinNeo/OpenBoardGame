import random
import unittest
from collections import Counter

from game.cat_sunday import (
    BLUE_BOXES,
    CAR_SCORES,
    SHEET,
    STANDARD_BOARDS,
    CatSundayGame,
    _apply_erase,
    _apply_place,
    _new_sheet,
    car_info,
    erase_targets,
    legal_cells,
    roll_signboards,
    score_sheet,
    signs_from_boards,
    yellow_candidates,
)


def _players(count):
    return [{"player_id": f"p{index}", "name": f"P{index}", "seat": index, "is_bot": False} for index in range(count)]


def _game(dice=(1, 2, 3), count=2, seed=1):
    state = CatSundayGame.init_game({"seed": seed}, _players(count))
    state["dice"] = list(dice)
    return state


def _act(state, player_id, **action):
    action.setdefault("step", state["step"])
    _, error = CatSundayGame.apply_action(state, player_id, action)
    return error


def _fill(sheet, zone, facility, values):
    row = sheet["blue"] if zone == "blue" else sheet[zone][facility]
    for index, value in enumerate(values):
        if value == "x":
            row[index]["x"] = True
        elif value == "c":
            row[index]["c"] = True
        elif value:
            row[index]["v"] = value
            if zone == "blue":
                row[index]["ok"] = True


def _official_example_sheet():
    sheet = _new_sheet()
    _fill(sheet, "pink", 0, [2, 2, 1])
    _fill(sheet, "pink", 1, [3, 3, 3, 3])
    _fill(sheet, "pink", 2, [4, 4, 4, 1])
    _fill(sheet, "pink", 3, [5, 5, "x", 5, 5])
    _fill(sheet, "green", 0, [1, 4, 5, 3])
    _fill(sheet, "green", 1, [2, 4, 6, "c", "c", "c"])
    _fill(sheet, "green", 2, [1, 3, 4, "x", 5, 6])
    _fill(sheet, "yellow", 0, [4, 5, 6, 4])
    _fill(sheet, "yellow", 1, [1, 6, 6, 1])
    _fill(sheet, "yellow", 2, ["x", 4, 6, 5])
    _fill(sheet, "blue", 0, [6, 4, 5])
    sheet["blue"][0]["box"] = 4
    sheet["blue"][2]["ok"] = False
    sheet["blue"][2]["box"] = "void"
    return sheet


class CatSundayRulesTest(unittest.TestCase):
    def test_init_needs_two_to_eight_distinct_players(self):
        for count in (2, 5, 8):
            state = CatSundayGame.init_game({"seed": 3}, _players(count))
            self.assertEqual(len(state["turn_order"]), count)
            self.assertEqual(state["stage"], "roll")
        with self.assertRaises(ValueError):
            CatSundayGame.init_game({}, _players(1))
        with self.assertRaises(ValueError):
            CatSundayGame.init_game({}, _players(9))
        duplicate = _players(2) + [_players(2)[0]]
        with self.assertRaises(ValueError):
            CatSundayGame.init_game({}, duplicate)
        with self.assertRaises(ValueError):
            CatSundayGame.init_game({"unknown": True}, _players(2))

    def test_pink_scores_use_the_digit_once_plus_modifier(self):
        sheet = _new_sheet()
        _fill(sheet, "pink", 0, [4, 4, 4])
        _fill(sheet, "pink", 1, [3, 3, 3, 3])
        _fill(sheet, "pink", 2, [2, 2, 2, 1])
        _fill(sheet, "pink", 3, [5, 5, "x", 5, 5])
        breakdown = score_sheet(sheet)
        self.assertEqual([item["points"] for item in breakdown["pink"]], [4, 5, 0, 10])
        self.assertFalse(breakdown["pink"][2]["same"])

    def test_official_scoring_example_totals_49(self):
        breakdown = score_sheet(_official_example_sheet())
        self.assertEqual(breakdown["pink"][1]["points"], 5)
        self.assertEqual(breakdown["pink"][3]["points"], 10)
        self.assertEqual([item["points"] for item in breakdown["green"]], [3, 3, 15])
        self.assertEqual([item["points"] for item in breakdown["yellow"]], [0, 7, 2])
        self.assertEqual(breakdown["zones"]["blue"], 4)
        self.assertEqual(breakdown["total"], 49)

    def test_car_needs_strictly_larger_numbers_and_scores_last_valid_position(self):
        sheet = _new_sheet()
        _fill(sheet, "green", 0, [1, 4, 5])
        self.assertEqual(legal_cells(sheet, 3)[0][0], "pink")
        forced = [ref for ref in legal_cells(sheet, 3, forced=True, zone="green") if ref[1] == 0]
        self.assertEqual(forced, [("green", 0, 3)])
        _apply_place(sheet, 3, ("green", 0, 3), forced=True)
        info = car_info(sheet["green"][0])
        self.assertTrue(info["paused"])
        self.assertEqual(info["last_index"], 2)
        self.assertEqual(score_sheet(sheet)["green"][0]["points"], CAR_SCORES[2])
        self.assertEqual([ref for ref in legal_cells(sheet, 6, forced=True, zone="green") if ref[1] == 0], [])

    def test_car_six_crosses_the_rest_and_grants_a_treat(self):
        sheet = _new_sheet()
        _fill(sheet, "green", 1, [2, 4])
        result = _apply_place(sheet, 6, ("green", 1, 2))
        self.assertTrue(result["closed"])
        self.assertEqual(result["treat"], 1)
        self.assertEqual(sheet["pending_treats"], 1)
        self.assertTrue(all(cell["c"] for cell in sheet["green"][1][3:]))
        self.assertEqual(score_sheet(sheet)["green"][1]["points"], CAR_SCORES[2])
        self.assertEqual([ref for ref in legal_cells(sheet, 5, forced=True, zone="green") if ref[1] == 1], [])
        self.assertNotIn(("green", 1, 0), erase_targets(sheet))

    def test_erase_is_once_per_facility_and_only_on_written_cells(self):
        sheet = _new_sheet()
        _fill(sheet, "green", 0, [1, 4, 4])
        sheet["pending_treats"] = 1
        self.assertIn(("green", 0, 2), erase_targets(sheet))
        _apply_erase(sheet, ("green", 0, 2))
        self.assertEqual(sheet["pending_treats"], 0)
        self.assertFalse(car_info(sheet["green"][0])["paused"])
        self.assertEqual([ref for ref in erase_targets(sheet) if ref[:2] == ("green", 0)], [])
        self.assertNotIn(("pink", 0, 0), erase_targets(sheet))

    def test_yellow_fills_group_by_group_from_the_left(self):
        sheet = _new_sheet()
        # All four cells of the leftmost unfinished group are open, in any order.
        self.assertEqual(yellow_candidates(sheet["yellow"][0]), [0, 1, 2, 3])
        self.assertEqual(
            [ref for ref in legal_cells(sheet, 4) if ref[0] == "yellow"],
            [("yellow", 0, 0), ("yellow", 0, 1), ("yellow", 0, 2), ("yellow", 0, 3)],
        )
        # The right can of a group may be filled before its left can.
        _fill(sheet, "yellow", 0, [4, 5, 0, 6])
        self.assertEqual(score_sheet(sheet)["yellow"][0]["points"], 0)
        # Later groups stay closed until the leftmost group is finished.
        self.assertEqual([ref for ref in legal_cells(sheet, 3) if ref[0] == "yellow"], [("yellow", 0, 2)])
        # A crossed-out cell counts as finished, so the next group opens.
        _apply_erase(sheet, ("yellow", 0, 2), consume=False)
        self.assertEqual(
            [ref for ref in legal_cells(sheet, 3) if ref[0] == "yellow"],
            [("yellow", 1, 0), ("yellow", 1, 1), ("yellow", 1, 2), ("yellow", 1, 3)],
        )

    def test_yellow_ignores_erased_cells_in_the_sum(self):
        sheet = _new_sheet()
        _fill(sheet, "yellow", 0, [4, 5, 6, 4])
        self.assertEqual(score_sheet(sheet)["yellow"][0]["points"], 0)
        _fill(sheet, "yellow", 1, [1, 6, 6, 1])
        self.assertEqual(score_sheet(sheet)["yellow"][1]["points"], 7)
        _fill(sheet, "yellow", 2, ["x", 4, 6, 5])
        self.assertEqual(score_sheet(sheet)["yellow"][2]["points"], 2)

    def test_blue_violation_pauses_flags_and_never_scores(self):
        sheet = _new_sheet()
        _fill(sheet, "blue", 0, [6, 4])
        self.assertEqual([ref for ref in legal_cells(sheet, 5) if ref[0] == "blue"], [])
        result = _apply_place(sheet, 5, ("blue", 2, 0), forced=True, round_naughty=5)
        self.assertTrue(result["violation"])
        self.assertEqual(sheet["blue"][2]["box"], "void")
        self.assertEqual([ref for ref in legal_cells(sheet, 2, forced=True, zone="blue")], [])
        sheet["pending_treats"] = 1
        _apply_erase(sheet, ("blue", 2, 0))
        self.assertEqual(sheet["blue"][2]["box"], "void")
        self.assertEqual(score_sheet(sheet)["zones"]["blue"], 0)
        self.assertEqual([ref for ref in legal_cells(sheet, 2, forced=True, zone="blue")], [("blue", 3, 0)])

    def test_blue_even_flag_grants_a_treat(self):
        sheet = _new_sheet()
        _fill(sheet, "blue", 0, [6])
        result = _apply_place(sheet, 4, ("blue", 1, 0))
        self.assertFalse(result["violation"])
        self.assertEqual(sheet["pending_treats"], 1)
        self.assertNotIn(1, BLUE_BOXES)

    def test_printed_signboards_match_the_sheet_data(self):
        self.assertEqual(STANDARD_BOARDS, [[1, 2], [3, 4], [5, 6], [5, 6]])
        self.assertEqual(signs_from_boards(STANDARD_BOARDS), {int(key): value for key, value in SHEET["signs"].items()})

    def test_naughty_signs_variant_rerolls_every_board_but_keeps_all_dice_playable(self):
        for seed in range(80):
            boards = roll_signboards(random.Random(seed))
            flat = [number for board in boards for number in board]
            self.assertEqual(len(boards), 4)
            self.assertTrue(all(len(board) == 2 and board[0] != board[1] for board in boards))
            self.assertEqual(set(flat), {1, 2, 3, 4, 5, 6})
            self.assertEqual(max(Counter(flat).values()), 2)
            signs = signs_from_boards(boards)
            self.assertTrue(all(1 <= len(signs[die]) <= 2 for die in range(1, 7)))

    def test_naughty_signs_variant_is_seed_stable_and_flagged_in_the_view(self):
        players = _players(3)
        first = CatSundayGame.init_game({"seed": 4, "naughty_signs": True}, players)
        again = CatSundayGame.init_game({"seed": 4, "naughty_signs": True}, players)
        other = CatSundayGame.init_game({"seed": 5, "naughty_signs": True}, players)
        self.assertEqual(first["signboards"], again["signboards"])
        self.assertNotEqual(first["signboards"], other["signboards"])
        view = CatSundayGame.get_public_view(first, "p0")
        self.assertTrue(view["naughty_signs"])
        self.assertEqual([board["numbers"] for board in view["signboards"]], first["signboards"])
        standard = CatSundayGame.init_game({"seed": 4}, players)
        self.assertEqual(standard["signboards"], STANDARD_BOARDS)
        self.assertFalse(CatSundayGame.get_public_view(standard, "p0")["naughty_signs"])

    def test_naughty_die_follows_the_rerolled_signboards(self):
        # pink 3·4, green 1·6, yellow 4·5, blue 2·5 -> a 4 goes to pink or yellow
        boards = [[3, 4], [1, 6], [4, 5], [2, 5]]
        state = _game((4, 2, 5), count=2, seed=3)
        state["signboards"] = boards
        state["signs"] = signs_from_boards(boards)
        self.assertIsNone(_act(state, "p0", type="choose_naughty", die=0))
        self.assertEqual(state["public_dice"], [2, 5])
        guard = 0
        while state["stage"] == "public" and guard < 40:
            guard += 1
            for pid in ("p0", "p1"):
                action = CatSundayGame.bot_move(state, pid)
                if action is not None:
                    self.assertIsNone(CatSundayGame.apply_action(state, pid, action)[1])
        self.assertEqual(state["stage"], "designate")
        self.assertEqual(state["zone_options"], ["pink", "yellow"])
        self.assertIsNone(_act(state, "p0", type="choose_zone", zone="yellow"))
        self.assertEqual(state["zone"], "yellow")
        self.assertEqual(state["stage"], "naughty")


class CatSundayFlowTest(unittest.TestCase):
    def test_holder_sees_the_roll_and_others_do_not(self):
        state = _game((4, 2, 5))
        holder_view = CatSundayGame.get_public_view(state, "p0")
        other_view = CatSundayGame.get_public_view(state, "p1")
        self.assertEqual(holder_view["rolled"], [4, 2, 5])
        self.assertIsNone(other_view["rolled"])
        self.assertEqual(holder_view["legal_actions"], ["choose_naughty"])
        self.assertEqual(other_view["legal_actions"], [])
        self.assertEqual(_act(state, "p1", type="choose_naughty", die=0), "This decision is no longer available")
        self.assertIsNone(_act(state, "p0", type="choose_naughty", die=2))
        self.assertEqual(state["stage"], "public")
        self.assertEqual(state["public_dice"], [4, 2])
        after = CatSundayGame.get_public_view(state, "p1")
        self.assertEqual(after["public_dice"], [4, 2])
        self.assertIsNone(after["naughty_die"])
        self.assertIsNone(after["rolled"])

    def test_public_die_box_records_the_round_naughty_die(self):
        state = _game((3, 1, 6))
        _act(state, "p0", type="choose_naughty", die=0)
        self.assertIsNone(_act(state, "p0", type="place", die=0, zone="blue", facility=0, cell=0))
        self.assertIsNone(_act(state, "p0", type="place", die=1, zone="pink", facility=0, cell=0))
        self.assertEqual(_act(state, "p0", type="place", die=0, zone="pink", facility=0, cell=1), "This decision is no longer available")
        self.assertEqual(state["stage"], "public")
        self.assertIsNone(_act(state, "p1", type="place", die=0, zone="pink", facility=1, cell=0))
        self.assertIsNone(_act(state, "p1", type="place", die=1, zone="pink", facility=1, cell=1))
        self.assertEqual(state["stage"], "naughty")
        self.assertEqual(state["naughty_die"], 3)
        self.assertEqual(state["zone"], "green")
        self.assertEqual(state["players"]["p0"]["blue"][0]["box"], 3)

    def test_naughty_die_is_forced_into_the_designated_zone(self):
        state = _game((3, 1, 6))
        _act(state, "p0", type="choose_naughty", die=0)
        for pid in state["turn_order"]:
            _act(state, pid, type="place", die=0, zone="pink", facility=0, cell=0)
            _act(state, pid, type="place", die=1, zone="pink", facility=0, cell=1)
        self.assertEqual(state["stage"], "naughty")
        self.assertEqual(
            _act(state, "p0", type="place", die=2, zone="pink", facility=0, cell=2),
            "The naughty die must go into the designated zone",
        )
        sheet = state["players"]["p0"]
        _fill(sheet, "green", 0, [1, 2, 3, 4, 5])
        _fill(sheet, "green", 1, [1, 1, 1, 1, 1, 1])
        _fill(sheet, "green", 2, [1, 1, 1, 1, 1, 1])
        self.assertIsNone(_act(state, "p0", type="place", die=2, zone="green", facility=0, cell=5))
        self.assertEqual(state["naughty_done"]["p0"], "placed")
        self.assertEqual(state["players"]["p0"]["green"][0][5]["v"], 3)
        self.assertTrue(car_info(state["players"]["p0"]["green"][0])["paused"])

    def test_player_with_no_cell_in_the_zone_is_skipped(self):
        state = _game((3, 1, 6))
        _act(state, "p0", type="choose_naughty", die=0)
        sheet = state["players"]["p1"]
        for index in range(3):
            _fill(sheet, "green", index, [5, 5, 5, 5, 5, 5])
        for pid in state["turn_order"]:
            _act(state, pid, type="place", die=0, zone="pink", facility=0, cell=0)
            _act(state, pid, type="place", die=1, zone="pink", facility=0, cell=1)
        self.assertEqual(state["stage"], "naughty")
        self.assertEqual(state["naughty_done"]["p1"], "skipped")
        self.assertEqual(CatSundayGame.get_legal_actions(state, "p1"), [])
        self.assertIsNone(_act(state, "p0", type="place", die=2, zone="green", facility=0, cell=0))
        self.assertEqual(state["stage"], "round_review")

    def test_five_or_six_lets_the_holder_choose_between_yellow_and_blue(self):
        state = _game((6, 1, 2))
        _act(state, "p0", type="choose_naughty", die=0)
        for pid in state["turn_order"]:
            _act(state, pid, type="place", die=0, zone="pink", facility=0, cell=0)
            _act(state, pid, type="place", die=1, zone="pink", facility=0, cell=1)
        self.assertEqual(state["stage"], "designate")
        self.assertEqual(state["zone_options"], ["yellow", "blue"])
        self.assertEqual(CatSundayGame.get_legal_actions(state, "p0"), ["choose_zone"])
        self.assertEqual(CatSundayGame.get_legal_actions(state, "p1"), [])
        self.assertEqual(_act(state, "p0", type="choose_zone", zone="pink"), "Choose one of the offered zones")
        self.assertIsNone(_act(state, "p0", type="choose_zone", zone="blue"))
        self.assertEqual(state["stage"], "naughty")
        self.assertEqual(state["zone"], "blue")

    def test_treat_blocks_play_until_it_is_used_or_declined(self):
        state = _game((3, 6, 1))
        _act(state, "p0", type="choose_naughty", die=0)
        _act(state, "p0", type="place", die=0, zone="green", facility=0, cell=0)
        self.assertEqual(state["players"]["p0"]["pending_treats"], 1)
        self.assertEqual(CatSundayGame.get_legal_actions(state, "p0"), ["erase", "decline_treat"])
        self.assertEqual(
            _act(state, "p0", type="place", die=1, zone="pink", facility=0, cell=0),
            "This decision is no longer available",
        )
        self.assertIsNone(_act(state, "p0", type="decline_treat"))
        self.assertEqual(state["players"]["p0"]["pending_treats"], 0)
        self.assertEqual(CatSundayGame.get_legal_actions(state, "p0"), ["place", "give_up"])

    def test_give_up_needs_no_legal_cell_and_ends_the_game_after_the_round(self):
        state = _game((3, 1, 6))
        _act(state, "p0", type="choose_naughty", die=0)
        self.assertEqual(_act(state, "p0", type="give_up", die=0), "You must write a die when a legal cell exists")
        sheet = state["players"]["p0"]
        for zone in ("pink", "green", "yellow"):
            for facility in range(len(sheet[zone])):
                row = sheet[zone][facility]
                _fill(sheet, zone, facility, [1] * len(row))
        _fill(sheet, "blue", 0, [6, 5, 4, 3, 2, 1])
        self.assertEqual(legal_cells(sheet, 1), [])
        self.assertIsNone(_act(state, "p0", type="give_up", die=0))
        self.assertTrue(state["end_triggered"])
        self.assertEqual(state["end_reason"]["player_id"], "p0")
        _act(state, "p0", type="give_up", die=1)
        _act(state, "p1", type="place", die=0, zone="pink", facility=0, cell=0)
        _act(state, "p1", type="place", die=1, zone="pink", facility=0, cell=1)
        self.assertEqual(state["stage"], "naughty")
        self.assertIsNone(_act(state, "p1", type="place", die=2, zone="green", facility=0, cell=0))
        self.assertEqual(state["stage"], "final_review")

    def test_round_review_waits_for_every_player(self):
        state = _game((3, 1, 6))
        _act(state, "p0", type="choose_naughty", die=0)
        for pid in state["turn_order"]:
            _act(state, pid, type="place", die=0, zone="pink", facility=0, cell=0)
            _act(state, pid, type="place", die=1, zone="pink", facility=0, cell=1)
        for pid in state["turn_order"]:
            _act(state, pid, type="place", die=2, zone="green", facility=0, cell=0)
        self.assertEqual(state["stage"], "round_review")
        self.assertIsNone(_act(state, "p0", type="next_round"))
        self.assertEqual(state["stage"], "round_review")
        self.assertEqual(CatSundayGame.get_legal_actions(state, "p0"), [])
        self.assertIsNone(_act(state, "p1", type="next_round"))
        self.assertEqual(state["stage"], "roll")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["holder"], "p1")

    def test_serialization_round_trip_keeps_the_game_playable(self):
        state = _game((3, 1, 6))
        _act(state, "p0", type="choose_naughty", die=0)
        _act(state, "p0", type="place", die=0, zone="blue", facility=0, cell=0)
        restored = CatSundayGame.deserialize(CatSundayGame.serialize(state))
        self.assertEqual(restored, state)
        self.assertIsNone(_act(restored, "p0", type="place", die=1, zone="pink", facility=0, cell=0))

    def test_stale_and_unknown_actions_are_rejected(self):
        state = _game((3, 1, 6))
        self.assertEqual(_act(state, "p0", type="choose_naughty", die=0, step=99), "This decision is no longer available")
        self.assertEqual(_act(state, "nobody", type="choose_naughty", die=0), "Unknown player")
        self.assertEqual(_act(state, "p0", type="choose_naughty", die=7), "Invalid action")
        self.assertEqual(_act(state, "p0", type="choose_naughty", die=0, extra=1), "Invalid action")


class CatSundayBotTest(unittest.TestCase):
    def _play_out(self, count, seed):
        players = _players(count)
        state = CatSundayGame.init_game({"seed": seed}, players)
        steps = 0
        while not state["game_over"] and steps < 6000:
            for pid in state["turn_order"]:
                if not CatSundayGame.get_legal_actions(state, pid):
                    continue
                action = CatSundayGame.bot_move(state, pid)
                self.assertIsNotNone(action)
                _, error = CatSundayGame.apply_action(state, pid, action)
                self.assertIsNone(error, f"{pid} {action} -> {error}")
                steps += 1
                break
            else:
                self.fail(f"no legal action at stage {state['stage']}")
        self.assertTrue(state["game_over"])
        self.assertTrue(state["end_triggered"])
        self.assertTrue(state["winners"])
        totals = [score_sheet(state["players"][pid])["total"] for pid in state["turn_order"]]
        self.assertEqual(max(totals), score_sheet(state["players"][state["winners"][0]])["total"])
        return state

    def test_bots_finish_a_two_player_game(self):
        self._play_out(2, 11)

    def test_bots_finish_an_eight_player_game(self):
        self._play_out(8, 12)

    def test_hint_is_bilingual_at_every_stage(self):
        state = _game((3, 1, 6))
        seen = set()
        steps = 0
        while not state["game_over"] and steps < 400:
            view = CatSundayGame.get_public_view(state, "p0")
            hint = view["hint"]
            for key in ("title", "summary"):
                self.assertTrue(hint[key]["zh"])
                self.assertTrue(hint[key]["en"])
            for item in hint["items"]:
                self.assertTrue(item["zh"])
                self.assertTrue(item["en"])
            seen.add(state["stage"])
            for pid in state["turn_order"]:
                if not CatSundayGame.get_legal_actions(state, pid):
                    continue
                _, error = CatSundayGame.apply_action(state, pid, CatSundayGame.bot_move(state, pid))
                self.assertIsNone(error)
                steps += 1
                break
            else:
                break
        self.assertTrue({"roll", "public", "naughty"}.issubset(seen))


if __name__ == "__main__":
    unittest.main()
