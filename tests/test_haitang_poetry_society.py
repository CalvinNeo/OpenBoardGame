"""Rule and integration tests for 红楼梦：海棠诗社 (haitang_poetry_society)."""

import copy
import unittest

from game.registry import get_game
from game.haitang_poetry_society import (
    BOOKS,
    CATALOG,
    GATHER_REWARDS,
    GRADE_RANK,
    HEROES,
    INSP_TYPES,
    LOCATIONS,
    MAID_COST,
    NEUTRALS,
    NEUTRAL_ORDER,
    POEMS,
    ROUNDS,
    SETUP_BONUS,
    HaitangPoetrySocietyGame as Game,
)


def players(count=3):
    names = ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye"]
    return [{"player_id": f"p{index}", "name": names[index], "seat": index} for index in range(count)]


def new_game(count=3, seed=11):
    return Game.init_game({"seed": seed}, players(count))


def round_order(state):
    order = state["turn_order"]
    seat = state["start_seat"] % len(order)
    return order[seat:] + order[:seat]


def act(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(error)
    return events


def expect_error(state, player_id, kind, **fields):
    before = copy.deepcopy(state)
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    assert error, f"expected an error for {kind} {fields}"
    assert state == before, "state changed on a rejected action"
    assert events == []
    return error


def finish_setup(state, picks=None):
    picks = picks or {}
    for player_id in state["turn_order"]:
        pick = picks.get(player_id, {})
        hero = pick.get("hero") or next(item for item in HEROES if item not in state["taken_heroes"])
        neutrals = pick.get("neutrals") or NEUTRAL_ORDER[:2]
        act(state, player_id, "setup", hero=hero, neutrals=neutrals)


def to_dispatch(state, visits=None):
    finish_setup(state)
    for player_id in round_order(state):
        choice = (visits or {}).get(player_id) or next(item for item in NEUTRAL_ORDER if item not in state["visited"])
        act(state, player_id, "visit", neutral=choice)
    assert state["stage"] == "dispatch"


def run_bots(state, until_stage, limit=3000):
    steps = 0
    while state["stage"] != until_stage and not state["game_over"] and steps < limit:
        steps += 1
        player_id = state["current"]
        action = Game.bot_move(state, player_id)
        assert action is not None, (state["stage"], player_id)
        act(state, player_id, action["type"], **{k: v for k, v in action.items() if k not in ("type", "step")})
    assert state["stage"] == until_stage, (state["stage"], steps)


def confirm_all(state, kind):
    for player_id in state["turn_order"]:
        act(state, player_id, kind)


def pass_turn_back_to(state, player_id, location="ningguo", option="inspire"):
    """Dispatch one meeple for everyone else until ``player_id`` is current again."""
    for _ in range(8):
        if state["current"] == player_id:
            return
        other = state["players"][state["current"]]
        meeple = next(item for item in other["meeples"] if item not in other["dispatched"])
        act(state, state["current"], "dispatch", meeple=meeple, location=location, option=option)
        act(state, state["current"], "end_turn")
    raise AssertionError("turn never came back")


class SetupTests(unittest.TestCase):
    def test_registered_and_seeded_setup(self):
        self.assertIs(get_game(Game.game_id).module, Game)
        for count in range(Game.min_players, Game.max_players + 1):
            state = Game.init_game({"seed": 17}, players(count))
            self.assertEqual(state, Game.init_game({"seed": 17}, players(count)))
            self.assertEqual(state["stage"], "setup")
            self.assertEqual(state["round"], 1)
            self.assertEqual(len(state["display"]), CATALOG["display_size"])
            self.assertEqual(len(state["xian"]), 4)
        for config in ({"seed": True}, {"unknown": 1}, {"seed": "x"}):
            with self.assertRaises(ValueError):
                Game.init_game(config, players())
        with self.assertRaises(ValueError):
            Game.init_game({}, players(2)[:1] * 2)
        for count in (1, 5):
            with self.assertRaises(ValueError):
                Game.init_game({}, players(count))

    def test_catalog_shape(self):
        self.assertEqual(ROUNDS, 4)
        self.assertEqual(len(POEMS), 28)
        self.assertEqual(sum(1 for card in POEMS.values() if card["grade"] == "xian"), 4)
        self.assertEqual(len(NEUTRALS), 5)
        self.assertEqual(len(HEROES), 4)
        self.assertEqual(len(LOCATIONS), 5)
        self.assertEqual(len({card["id"] for card in CATALOG["books"]}), len(BOOKS))
        for card in POEMS.values():
            self.assertIn(card["grade"], GRADE_RANK)
            self.assertTrue(set(card["cost"]) <= set(INSP_TYPES) | {"ink"})
        self.assertEqual(len(GATHER_REWARDS), 4)

    def test_setup_compensation_and_unique_heroes(self):
        state = new_game(4)
        for index, player_id in enumerate(state["turn_order"]):
            player = state["players"][player_id]
            bonus = SETUP_BONUS[index]
            self.assertEqual(player["coins"], bonus.get("coins", 0))
            self.assertEqual(player["ink"], bonus.get("ink", 0))
            self.assertEqual(len(player["books"]), CATALOG["start_books"])
        act(state, "p0", "setup", hero="baoyu", neutrals=["tanchun", "miaoyu"])
        self.assertEqual(state["players"]["p0"]["friendship"]["tanchun"], 1)
        self.assertEqual(state["players"]["p0"]["friendship"]["miaoyu"], 1)
        self.assertEqual(state["players"]["p0"]["friendship"]["xifeng"], 0)
        expect_error(state, "p0", "setup", hero="daiyu", neutrals=["tanchun", "miaoyu"])
        expect_error(state, "p1", "setup", hero="baoyu", neutrals=["tanchun", "miaoyu"])
        expect_error(state, "p1", "setup", hero="daiyu", neutrals=["tanchun", "tanchun"])
        self.assertEqual(Game.get_legal_actions(state, "p2"), [])


class VisitAndDispatchTests(unittest.TestCase):
    def test_visit_adds_meeple_and_marks_neutral_taken(self):
        state = new_game(3)
        finish_setup(state)
        self.assertEqual(state["stage"], "visit")
        self.assertEqual(len(state["players"]["p0"]["books"]), CATALOG["start_books"] + 1)
        first = round_order(state)[0]
        act(state, first, "visit", neutral="liwan")
        self.assertIn("neutral:liwan", state["players"][first]["meeples"])
        self.assertEqual(state["visited"]["liwan"], first)
        expect_error(state, state["current"], "visit", neutral="liwan")

    def test_wandering_assignment_and_neutral_first_rule(self):
        state = new_game(2)
        to_dispatch(state, {"p0": "tanchun", "p1": "miaoyu"})
        self.assertEqual(set(state["wandering"]), {"xichun", "liwan", "xifeng"})
        self.assertTrue(all(place in LOCATIONS for place in state["wandering"].values()))
        current = state["current"]
        meeple = state["players"][current]["meeples"][0]
        expect_error(state, current, "dispatch", meeple="hero", location="garden", option="inspire")
        expect_error(state, current, "end_turn")
        act(state, current, "dispatch", meeple=meeple, location="garden", option="inspire")
        self.assertTrue(state["players"][current]["turn"]["dispatched"])
        self.assertEqual(state["players"][current]["insp"]["nature"], 2)
        self.assertEqual(state["locations"]["garden"][0], {"player_id": current, "meeple": meeple})
        expect_error(state, current, "dispatch", meeple="hero", location="garden", option="inspire")
        act(state, current, "end_turn")
        self.assertNotEqual(state["current"], current)
        second = state["current"]
        second_meeple = state["players"][second]["meeples"][0]
        self.assertTrue(second_meeple.startswith("neutral:"))
        act(state, second, "dispatch", meeple=second_meeple, location="ningguo", option="inspire")
        self.assertEqual(state["players"][second]["insp"]["human"], 2)

    def test_poetry_take_pays_and_refills(self):
        state = new_game(2)
        to_dispatch(state)
        current = state["current"]
        state["players"][current]["coins"] = 5
        meeple = state["players"][current]["meeples"][0]
        poem_id = state["display"][0]
        cost = Game.get_public_view(state, current)["take_costs"][poem_id]
        act(state, current, "dispatch", meeple=meeple, location="poetry", option="take", card=poem_id)
        self.assertEqual(state["players"][current]["coins"], 5 - cost)
        self.assertIn(poem_id, state["players"][current]["poems"])
        self.assertNotIn(poem_id, state["display"])
        self.assertEqual(len(state["display"]), CATALOG["display_size"])
        expect_error(state, current, "dispatch", meeple="hero", location="poetry", option="take", card="x01")
        expect_error(state, current, "dispatch", meeple="hero", location="poetry", option="take", card=state["display"][0])

    def test_rongguo_greet_only_lowest_and_maid_unlock(self):
        state = new_game(2)
        to_dispatch(state)
        current = state["current"]
        meeple = state["players"][current]["meeples"][0]
        high = next(neutral for neutral in NEUTRAL_ORDER if state["players"][current]["friendship"][neutral] >= 1)
        expect_error(state, current, "dispatch", meeple=meeple, location="rongguo", option="greet", target=high)
        low = min(NEUTRAL_ORDER, key=lambda neutral: state["players"][current]["friendship"][neutral])
        before_level = state["players"][current]["friendship"][low]
        before_coins = state["players"][current]["coins"]
        act(state, current, "dispatch", meeple=meeple, location="rongguo", option="greet", target=low)
        self.assertEqual(state["players"][current]["friendship"][low], before_level + 1)
        self.assertEqual(state["players"][current]["coins"], before_coins + 1)
        act(state, current, "end_turn")
        # A second maid is locked in round 1.
        expect_error(state, current, "dispatch", meeple="hero", location="rongguo", option="maid")
        run_bots(state, "round_over")
        confirm_all(state, "next_round")
        self.assertEqual(state["round"], 2)
        run_bots(state, "dispatch")
        current = state["current"]
        state["players"][current]["coins"] = MAID_COST + 2
        meeple = next(item for item in state["players"][current]["meeples"] if item not in state["players"][current]["dispatched"])
        act(state, current, "dispatch", meeple=meeple, location="rongguo", option="maid")
        self.assertTrue(state["players"][current]["maid_unlocked"])
        self.assertIn("maid:1", state["players"][current]["meeples"])
        self.assertEqual(state["players"][current]["coins"], 2)

    def test_socialize_rules(self):
        state = new_game(2)
        to_dispatch(state)
        order = round_order(state)
        for _ in order:
            current = state["current"]
            neutral_meeple = next(
                (item for item in state["players"][current]["meeples"]
                 if item.startswith("neutral:") and item not in state["players"][current]["dispatched"]),
                None,
            )
            if neutral_meeple:
                expect_error(state, current, "dispatch", meeple=neutral_meeple, location="garden", option="inspire",
                             socialize={"kind": "neutral", "id": "xichun"})
                act(state, current, "dispatch", meeple=neutral_meeple, location="garden", option="inspire")
                act(state, current, "end_turn")
        neutral_id, place = next(iter(state["wandering"].items()))
        first = state["current"]
        second = next(player_id for player_id in order if player_id != first)
        # A maid can socialize with a wandering neutral but not with another hero.
        expect_error(state, first, "dispatch", meeple="maid:0", location=place, option="inspire",
                     socialize={"kind": "hero", "id": second})
        level = state["players"][first]["friendship"][neutral_id]
        tier = 1 if level <= 2 else 2 if level <= 4 else 3
        expected = NEUTRALS[neutral_id]["ladder"][str(tier)]
        before = copy.deepcopy(state["players"][first]["insp"])
        before_coins = state["players"][first]["coins"]
        before_ink = state["players"][first]["ink"]
        before_score = state["players"][first]["score"]
        if place == "street":
            state["players"][first]["coins"] += 2
            option = "single"
        else:
            option = "inspire"
        act(state, first, "dispatch", meeple="maid:0", location=place, option=option,
            socialize={"kind": "neutral", "id": neutral_id})
        player = state["players"][first]
        self.assertEqual(player["score"], before_score + expected.get("points", 0))
        self.assertGreaterEqual(player["coins"], before_coins + expected.get("coins", 0))
        self.assertEqual(player["ink"], before_ink + expected.get("ink", 0))
        for kind in INSP_TYPES:
            self.assertGreaterEqual(player["insp"][kind], before[kind] + expected.get(kind, 0))
        act(state, first, "end_turn")
        second = state["current"]
        act(state, second, "dispatch", meeple="hero", location="ningguo", option="inspire")
        act(state, second, "end_turn")
        # Hero-to-hero socializing shares the initiator's printed reward and scores round - 1.
        first = state["current"]
        other = next(player_id for player_id in order if player_id != first)
        share = HEROES[state["players"][first]["hero"]]["share"]
        self.assertIn({"player_id": other, "meeple": "hero"}, state["locations"]["ningguo"])
        other_before = copy.deepcopy(state["players"][other]["insp"])
        other_coins = state["players"][other]["coins"]
        other_ink = state["players"][other]["ink"]
        score_before = state["players"][first]["score"]
        state["round"] = 3
        act(state, first, "dispatch", meeple="hero", location="ningguo", option="inspire",
            socialize={"kind": "hero", "id": other})
        self.assertEqual(state["players"][first]["score"], score_before + 2)
        self.assertEqual(state["players"][other]["coins"], other_coins + share.get("coins", 0))
        self.assertEqual(state["players"][other]["ink"], other_ink + share.get("ink", 0))
        for kind in INSP_TYPES:
            self.assertEqual(state["players"][other]["insp"][kind], other_before[kind] + share.get(kind, 0))


class QuickActionTests(unittest.TestCase):
    def _dispatch_state(self, hero="baoyu", count=2):
        state = new_game(count)
        finish_setup(state, {state["turn_order"][0]: {"hero": hero}})
        for player_id in round_order(state):
            act(state, player_id, "visit", neutral=next(n for n in NEUTRAL_ORDER if n not in state["visited"]))
        return state

    def test_buy_ink_trade_and_sell_book(self):
        state = self._dispatch_state(hero="xiangyun")
        current = state["current"]
        state["players"][current]["coins"] = 5
        state["players"][current]["ink"] = 1
        book = state["players"][current]["books"][0]
        act(state, current, "quick", quick="buy_ink")
        self.assertEqual((state["players"][current]["coins"], state["players"][current]["ink"]), (3, 2))
        world = state["players"][current]["insp"]["world"]
        act(state, current, "quick", quick="trade_insp", resource="world")
        self.assertEqual(state["players"][current]["ink"], 1)
        self.assertEqual(state["players"][current]["insp"]["world"], world + 1)
        act(state, current, "quick", quick="sell_book", book=book)
        self.assertEqual(state["players"][current]["coins"], 4)
        self.assertNotIn(book, state["players"][current]["books"])
        expect_error(state, current, "quick", quick="sell_book", book=book)

    def test_play_book_uses_condition_when_met(self):
        state = self._dispatch_state(hero="baoyu")
        current = state["current"]
        state["players"][current]["books"] = ["b01", "b02"]
        state["players"][current]["ink"] = 0
        state["players"][current]["friendship"]["tanchun"] = 3
        coins = state["players"][current]["coins"]
        act(state, current, "quick", quick="play_book", book="b01")
        self.assertEqual(state["players"][current]["ink"], 0)
        self.assertIn("b01", state["players"][current]["played_books"])
        self.assertEqual(state["players"][current]["coins"], coins + BOOKS["b01"]["effect"]["coins"])
        expect_error(state, current, "quick", quick="play_book", book="b02")
        state["players"][current]["ink"] = 1
        act(state, current, "quick", quick="play_book", book="b02")
        self.assertIn("b02", state["players"][current]["played_books"])

    def test_compose_once_per_turn_and_xian_once_per_game(self):
        state = self._dispatch_state(hero="baoyu")
        me = state["current"]
        state["players"][me]["poems"] = ["p01", "p02"]
        state["players"][me]["ink"] = 2
        state["players"][me]["insp"]["nature"] = 3
        score = state["players"][me]["score"]
        act(state, me, "quick", quick="compose", poem="p02")
        # Baoyu reduces the ink cost of composing by one.
        self.assertEqual(state["players"][me]["ink"], 2)
        self.assertEqual(state["players"][me]["score"], score + POEMS["p02"]["points"])
        self.assertEqual(state["players"][me]["album"], [{"id": "p02", "submitted": False}])
        expect_error(state, me, "quick", quick="compose", poem="p01")
        expect_error(state, me, "quick", quick="compose", poem="x01")
        meeple = state["players"][me]["meeples"][0]
        act(state, me, "dispatch", meeple=meeple, location="garden", option="inspire")
        act(state, me, "end_turn")
        pass_turn_back_to(state, me)
        self.assertEqual(state["current"], me)
        state["players"][me]["insp"]["nature"] = 4
        state["players"][me]["ink"] = 2
        score = state["players"][me]["score"]
        act(state, me, "quick", quick="compose", poem="x01")
        self.assertTrue(state["players"][me]["composed_xian"])
        self.assertNotIn("x01", state["xian"])
        self.assertEqual(state["players"][me]["score"], score + POEMS["x01"]["points"] + POEMS["x01"]["reward"]["points"])
        act(state, me, "dispatch", meeple="hero", location="garden", option="inspire")
        act(state, me, "end_turn")
        pass_turn_back_to(state, me)
        state["players"][me]["ink"] = 5
        state["players"][me]["insp"]["nature"] = 5
        state["players"][me]["insp"]["world"] = 5
        expect_error(state, me, "quick", quick="compose", poem="x04")


class GatherAndScoringTests(unittest.TestCase):
    def test_gather_ranking_and_rewards(self):
        state = new_game(3)
        to_dispatch(state)
        run_bots(state, "gather")
        state["theme"] = {"category": "yongwu"}
        albums = {
            "p0": "p19",  # devilish grade, on theme, 3 points
            "p1": "p20",  # devilish grade, on theme, 3 points, later in turn order
            "p2": "p11",  # wild grade, off theme
        }
        for player_id, poem_id in albums.items():
            state["players"][player_id]["album"] = [{"id": poem_id, "submitted": False}]
        for player_id in round_order(state):
            act(state, player_id, "submit_poem", poem=albums[player_id])
        self.assertEqual(state["stage"], "round_over")
        result = state["gather_result"]
        self.assertEqual([entry["player_id"] for entry in result["entries"]], ["p0", "p1", "p2"])
        self.assertEqual([entry["rank"] for entry in result["entries"]], [1, 2, 3])
        self.assertEqual(result["entries"][2]["on_theme"], False)
        for entry in result["entries"]:
            self.assertEqual(entry["reward"], GATHER_REWARDS[entry["rank"] - 1])
        self.assertEqual(result["skipped"], [])
        act(state, "p0", "next_round")
        act(state, "p1", "next_round")
        self.assertEqual(state["stage"], "round_over")
        act(state, "p2", "next_round")
        self.assertEqual(state["stage"], "visit")
        self.assertEqual(state["round"], 2)

    def test_xian_poem_cannot_be_submitted(self):
        state = new_game(2)
        to_dispatch(state)
        run_bots(state, "gather")
        current = state["current"]
        state["players"][current]["album"] = [{"id": "x01", "submitted": False}, {"id": "p01", "submitted": True}]
        expect_error(state, current, "submit_poem", poem="x01")
        expect_error(state, current, "submit_poem", poem="p01")
        act(state, current, "pass_poem")
        run_bots(state, "round_over")
        self.assertEqual(state["gather_result"]["skipped"], [current])

    def test_full_game_reaches_final_scoring_and_game_over(self):
        for count in (2, 3, 4):
            state = new_game(count, seed=23)
            for round_number in range(1, ROUNDS + 1):
                run_bots(state, "round_over")
                self.assertEqual(state["round"], round_number)
                confirm_all(state, "next_round")
            self.assertEqual(state["stage"], "final_review")
            self.assertFalse(state["game_over"])
            final = state["final"]
            for player_id in state["turn_order"]:
                entry = final[player_id]
                self.assertEqual(entry["total"], entry["play"] + entry["friendship"] + entry["books"] + entry["resource_points"])
                self.assertEqual(entry["resource_points"], entry["resources"] // 5)
            best = max(entry["total"] for entry in final.values())
            self.assertEqual(state["winners"], [p for p in state["turn_order"] if final[p]["total"] == best])
            confirm_all(state, "confirm_end")
            self.assertTrue(state["game_over"])
            self.assertEqual(state["stage"], "game_over")
            self.assertEqual(Game.get_legal_actions(state, state["turn_order"][0]), [])


class ViewAndRobustnessTests(unittest.TestCase):
    def test_public_view_hides_other_hands(self):
        state = new_game(3)
        to_dispatch(state)
        view = Game.get_public_view(state, "p0")
        mine = next(player for player in view["players"] if player["player_id"] == "p0")
        self.assertEqual(mine["books"], state["players"]["p0"]["books"])
        for player in view["players"]:
            if player["player_id"] == "p0":
                continue
            self.assertEqual(player["books"], [])
            self.assertEqual(player["poems"], [])
            self.assertEqual(player["books_count"], len(state["players"][player["player_id"]]["books"]))
        self.assertEqual(view["legal_actions"], ["dispatch", "quick", "end_turn"])
        self.assertIsNotNone(view["dispatch"])
        self.assertIsNotNone(view["quick"])
        remaining = [item for item in mine["meeples"] if item not in mine["dispatched"]]
        pending = [item for item in remaining if item.startswith("neutral:")]
        self.assertEqual(view["dispatch"]["usable"], pending or remaining)
        other_view = Game.get_public_view(state, "p1")
        if state["current"] != "p1":
            self.assertEqual(other_view["legal_actions"], [])
            self.assertIsNone(other_view["dispatch"])
            self.assertIsNone(other_view["quick"])

    def test_stale_and_malformed_actions_are_rejected(self):
        state = new_game(2)
        before = copy.deepcopy(state)
        events, error = Game.apply_action(state, "p0", {"type": "setup", "step": state["step"] + 1, "hero": "baoyu", "neutrals": ["tanchun", "miaoyu"]})
        self.assertTrue(error)
        events, error = Game.apply_action(state, "p0", {"type": "setup", "step": state["step"], "hero": "nobody", "neutrals": ["tanchun", "miaoyu"]})
        self.assertTrue(error)
        events, error = Game.apply_action(state, "p1", {"type": "setup", "step": state["step"], "hero": "baoyu", "neutrals": ["tanchun", "miaoyu"]})
        self.assertTrue(error)
        events, error = Game.apply_action(state, "p0", {"type": "visit", "step": state["step"], "neutral": "tanchun"})
        self.assertTrue(error)
        self.assertEqual(state, before)

    def test_bot_games_complete(self):
        for count in (2, 3, 4):
            for seed in (1, 2, 3):
                state = new_game(count, seed=seed)
                for _ in range(ROUNDS):
                    run_bots(state, "round_over")
                    confirm_all(state, "next_round")
                confirm_all(state, "confirm_end")
                self.assertTrue(state["game_over"], (count, seed))
                self.assertTrue(state["winners"])


class PublicViewTests(unittest.TestCase):
    def test_public_view_before_setup_is_safe(self):
        state = new_game(4)
        for meta in state["player_meta"]:
            view = Game.get_public_view(state, meta["player_id"])
            self.assertEqual(view["stage"], "setup")
            self.assertIsNone(view["dispatch"])
            self.assertIsNone(view["quick"])
            self.assertFalse(view["can_end_turn"])
            self.assertEqual(len(view["take_costs"]), len(state["display"]))
            self.assertEqual(view["legal_actions"], ["setup"] if state["current"] == meta["player_id"] else [])


class EndTurnSafetyValveTests(unittest.TestCase):
    def test_end_turn_is_allowed_when_no_dispatch_is_possible(self):
        state = new_game(4)
        to_dispatch(state)
        current = state["current"]
        meeple = state["players"][current]["meeples"][0]
        view = Game.get_public_view(state, current)
        self.assertFalse(view["can_end_turn"])
        expect_error(state, current, "end_turn")

        for location in LOCATIONS:
            state["locations"][location] = [
                {"player_id": current, "meeple": meeple} for _ in state["locations"][location]
            ]
        view = Game.get_public_view(state, current)
        self.assertFalse(view["dispatch"]["any_action"])
        self.assertTrue(view["can_end_turn"])

        act(state, current, "end_turn")
        self.assertTrue(state["players"][current]["done"])
        for _ in range(3):
            act(state, state["current"], "end_turn")
        self.assertEqual(state["stage"], "gather")


if __name__ == "__main__":
    unittest.main()
