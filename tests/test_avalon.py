import copy
import random
import unittest

from game import get_game
from game.avalon import (AvalonGame as Game, EVIL_COUNTS, OPTIONAL_ROLES, QUEST_SIZES, ROLE_INFO,
                         fails_required, recommended_options, role_deck, team_size)

SEVEN = {"p0": "merlin", "p1": "percival", "p2": "servant", "p3": "servant",
         "p4": "assassin", "p5": "morgana", "p6": "mordred"}


def players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index} for index in range(count)]


def action(state, kind, **fields):
    return {"type": kind, "game_token": state["game_token"], "window_id": state["window_id"], **fields}


def apply(state, player_id, kind, **fields):
    _, error = Game.apply_action(state, player_id, action(state, kind, **fields))
    if error:
        raise AssertionError((player_id, kind, fields, error))


def options(count, **overrides):
    roles = {role: recommended_options(count)[role] for role in OPTIONAL_ROLES}
    roles.update(overrides)
    return roles


def deal(count=7, roles=None, lady=None, seed=3):
    random.seed(seed)
    state = Game.init_game({}, players(count))
    apply(state, "p0", "deal", roles=roles or options(count),
          lady=recommended_options(count)["lady"] if lady is None else lady)
    return state


def set_roles(state, mapping):
    for player_id, role in mapping.items():
        state["players"][player_id]["role"] = role
    state["role_counts"] = {role: sum(1 for value in mapping.values() if value == role) for role in ROLE_INFO}
    state["percival_candidates"] = [player_id for player_id, role in mapping.items() if role in ("merlin", "morgana")]


def dealt(count=7, mapping=None, lady=False, seed=3):
    state = deal(count, lady=lady, seed=seed)
    if mapping:
        set_roles(state, mapping)
    return state


def force_leader(state, player_id):
    state["leader"] = player_id
    state["leader_index"] = state["turn_order"].index(player_id)


def ready_all(state):
    for player_id in state["turn_order"]:
        apply(state, player_id, "ready")


def confirm(state, kind="next_round"):
    for player_id in state["turn_order"]:
        apply(state, player_id, kind)


def run_proposal(state, team, approvals=None):
    apply(state, state["leader"], "propose", team=team)
    for player_id in state["turn_order"]:
        apply(state, player_id, "vote",
              choice="approve" if approvals is None or player_id in approvals else "reject")
    assert state["phase"] == "team_vote_review"
    return state["last_vote"]


def play_quest(state, team, fails=()):
    run_proposal(state, team)
    confirm(state)
    assert state["phase"] == "quest"
    for player_id in state["proposal"]:
        apply(state, player_id, "quest", choice="fail" if player_id in fails else "success")
    assert state["phase"] == "quest_review"
    return state["last_quest"]


class AvalonTests(unittest.TestCase):
    def assert_rejected(self, state, player_id, kind, **fields):
        previous = copy.deepcopy(state)
        self.assertIsNotNone(Game.apply_action(state, player_id, action(state, kind, **fields))[1])
        self.assertEqual(previous, state)

    def test_registration_tables_and_counts(self):
        self.assertIs(get_game("avalon").module, Game)
        self.assertEqual(QUEST_SIZES, {5: (2, 3, 2, 3, 3), 6: (2, 3, 4, 3, 4), 7: (2, 3, 3, 4, 4),
                                       8: (3, 4, 4, 5, 5), 9: (3, 4, 4, 5, 5), 10: (3, 4, 4, 5, 5)})
        self.assertEqual(EVIL_COUNTS, {5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4})
        for count in range(5, 11):
            state = Game.init_game({}, players(count))
            self.assertEqual(Game.get_legal_actions(state, "p0"), ["deal"])
            self.assertEqual(Game.get_legal_actions(state, "p1"), [])
            deck = role_deck(count, options(count))
            self.assertEqual(len(deck), count)
            self.assertEqual(sum(1 for role in deck if ROLE_INFO[role]["team"] == "evil"), EVIL_COUNTS[count])
            self.assertEqual([fails_required(count, index) for index in range(5)],
                             [1, 1, 1, 2 if count >= 7 else 1, 1])
            self.assertEqual([team_size(count, index) for index in range(5)], list(QUEST_SIZES[count]))
        for count in (0, 4, 11):
            with self.assertRaises(ValueError):
                Game.init_game({}, players(count))
        with self.assertRaises(ValueError):
            Game.init_game({}, [{"player_id": "p0"}, {"player_id": "p0"}])

    def test_setup_validation_and_deal(self):
        state = Game.init_game({}, players(5))
        self.assert_rejected(state, "p1", "deal")
        self.assert_rejected(state, "p0", "deal", roles={"percival": True})
        self.assert_rejected(state, "p0", "deal", roles={"morgana": True, "mordred": True, "oberon": True})
        self.assert_rejected(state, "p0", "deal", roles={"percival": True, "morgana": True, "unknown": True})
        self.assert_rejected(state, "p0", {**action(state, "deal"), "game_token": "old"})
        apply(state, "p0", "deal", roles={"percival": True, "morgana": True}, lady=True)
        self.assertEqual(state["phase"], "night")
        self.assertEqual(sum(state["role_counts"].values()), 5)
        self.assertEqual(state["role_counts"]["merlin"], 1)
        self.assertEqual(state["role_counts"]["assassin"], 1)
        self.assertEqual(state["lady_holder"], state["turn_order"][(state["leader_index"] - 1) % 5])
        self.assertEqual(state["lady_history"], [state["lady_holder"]])
        self.assert_rejected(state, "p0", "deal", roles={})
        state = dealt(6, lady=False)
        self.assertIsNone(state["lady_holder"])
        self.assertEqual(state["lady_history"], [])

    def test_night_information_is_private(self):
        state = dealt(7, SEVEN)
        info = {player_id: Game.get_public_view(state, player_id)["own"]["night_info"]
                for player_id in state["turn_order"]}
        self.assertEqual([item["player_id"] for item in info["p0"]], ["p4", "p5"])
        self.assertTrue(all(item["kind"] == "evil" for item in info["p0"]))
        self.assertEqual({item["player_id"] for item in info["p1"]}, {"p0", "p5"})
        self.assertTrue(all(item["kind"] == "merlin_candidate" for item in info["p1"]))
        self.assertEqual({item["player_id"] for item in info["p4"]}, {"p5", "p6"})
        self.assertEqual({item["player_id"] for item in info["p5"]}, {"p4", "p6"})
        self.assertEqual({item["player_id"] for item in info["p6"]}, {"p4", "p5"})
        self.assertEqual(info["p2"], [])
        self.assertEqual(info["p3"], [])
        for player_id in state["turn_order"]:
            view = Game.get_public_view(state, player_id)
            self.assertNotIn("percival_candidates", view)
            self.assertNotIn("ballots", view)
            self.assertNotIn("quest_votes", view)
            self.assertTrue(all(entry["role"] is None and entry["team"] is None for entry in view["players"]))
            self.assertEqual(view["own"]["role"], state["players"][player_id]["role"])
        guest = Game.get_public_view(state, "spectator")
        self.assertIsNone(guest["own"])
        state = dealt(7, dict(SEVEN, p6="oberon"))
        self.assertEqual([item["player_id"] for item in Game.get_public_view(state, "p0")["own"]["night_info"]],
                         ["p4", "p5", "p6"])
        self.assertEqual({item["player_id"] for item in Game.get_public_view(state, "p4")["own"]["night_info"]}, {"p5"})
        self.assertEqual(Game.get_public_view(state, "p6")["own"]["night_info"], [])
        self.assertEqual({item["player_id"] for item in Game.get_public_view(state, "p1")["own"]["night_info"]},
                         {"p0", "p5"})

    def test_proposal_rules_and_hidden_ballots(self):
        state = dealt(7, SEVEN)
        ready_all(state)
        self.assertEqual(state["phase"], "propose")
        leader = state["leader"]
        other = next(player_id for player_id in state["turn_order"] if player_id != leader)
        self.assert_rejected(state, other, "propose", team=state["turn_order"][:2])
        self.assert_rejected(state, leader, "propose", team=state["turn_order"][:1])
        self.assert_rejected(state, leader, "propose", team=["p0", "p0"])
        self.assert_rejected(state, leader, "propose", team=["p0", "ghost"])
        apply(state, leader, "propose", team=["p1", "p0"])
        self.assertEqual(state["proposal"], ["p0", "p1"])
        view = Game.get_public_view(state, "p2")
        self.assertIsNone(view["last_vote"])
        self.assertEqual(view["submitted"], [])
        self.assertNotIn("ballots", view)
        apply(state, "p0", "vote", choice="approve")
        apply(state, "p1", "vote", choice="reject")
        view = Game.get_public_view(state, "p2")
        self.assertEqual(view["submitted"], ["p0", "p1"])
        self.assertIsNone(view["last_vote"])
        self.assert_rejected(state, "p0", "vote", choice="approve")
        self.assert_rejected(state, "p2", "vote", choice="maybe")
        for player_id in state["turn_order"][2:]:
            apply(state, player_id, "vote", choice="approve")
        self.assertEqual(state["phase"], "team_vote_review")
        self.assertEqual(state["last_vote"]["approve"], 6)
        self.assertTrue(state["last_vote"]["approved"])

    def test_vote_threshold_and_five_rejections(self):
        state = dealt(6, None, lady=False)
        ready_all(state)
        force_leader(state, "p0")
        vote = run_proposal(state, ["p0", "p1"], approvals={"p0", "p1", "p2"})
        self.assertFalse(vote["approved"])
        self.assertEqual((vote["approve"], vote["reject"]), (3, 3))
        self.assertEqual(state["vote_track"], 1)
        confirm(state)
        self.assertEqual(state["phase"], "propose")
        self.assertEqual(state["leader"], "p1")
        for attempt in range(2, 5):
            force_leader(state, "p0")
            vote = run_proposal(state, ["p0", "p1"], approvals=set())
            self.assertFalse(vote["approved"])
            confirm(state)
            self.assertEqual(state["phase"], "propose")
            self.assertEqual(state["vote_track"], attempt)
        force_leader(state, "p0")
        run_proposal(state, ["p0", "p1"], approvals=set())
        self.assertEqual(state["vote_track"], 5)
        self.assertIsNone(state["winning_team"])
        confirm(state)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual((state["winning_team"], state["win_reason"]), ("evil", "rejections"))
        self.assertFalse(state["game_over"])
        confirm(state, "confirm_end")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")

    def test_quest_privacy_and_good_players_cannot_fail(self):
        state = dealt(7, SEVEN)
        ready_all(state)
        force_leader(state, "p0")
        record = play_quest(state, ["p0", "p4"], fails={"p4"})
        self.assertEqual((record["result"], record["fails"], record["fails_required"]), ("fail", 1, 1))
        self.assertEqual(state["quest_votes"], {})
        for player_id in state["turn_order"]:
            view = Game.get_public_view(state, player_id)
            self.assertNotIn("quest_votes", view)
            self.assertEqual(set(view["last_quest"]),
                             {"quest", "leader", "team", "fails", "successes", "fails_required", "result"})
        confirm(state)
        self.assertEqual(state["phase"], "propose")
        self.assertEqual(state["vote_track"], 0)
        force_leader(state, "p0")
        run_proposal(state, ["p0", "p1", "p2"])
        confirm(state)
        self.assertEqual(state["phase"], "quest")
        self.assert_rejected(state, "p0", "quest", choice="fail")
        self.assertEqual(state["quest_votes"], {})

    def start_quest_four(self):
        state = dealt(7, SEVEN)
        ready_all(state)
        for team, fails in ((["p0", "p1"], set()), (["p0", "p1", "p4"], {"p4"}), (["p0", "p1", "p2"], set())):
            force_leader(state, "p0")
            play_quest(state, team, fails)
            confirm(state)
        self.assertEqual((state["quest_index"], state["successes"], state["fails"]), (3, 2, 1))
        self.assertEqual(state["phase"], "propose")
        force_leader(state, "p0")
        return state

    def test_fourth_quest_needs_two_fails_with_seven_players(self):
        state = self.start_quest_four()
        record = play_quest(state, ["p0", "p1", "p2", "p4"], fails={"p4"})
        self.assertEqual((record["fails"], record["fails_required"], record["result"]), (1, 2, "success"))
        state = self.start_quest_four()
        record = play_quest(state, ["p0", "p1", "p4", "p5"], fails={"p4", "p5"})
        self.assertEqual((record["fails"], record["fails_required"], record["result"]), (2, 2, "fail"))

    def test_lady_of_the_lake(self):
        state = dealt(7, SEVEN, lady=True)
        holder = state["lady_holder"]
        ready_all(state)
        force_leader(state, "p0")
        play_quest(state, ["p0", "p1"])
        confirm(state)
        force_leader(state, "p0")
        play_quest(state, ["p0", "p1", "p4"], fails={"p4"})
        confirm(state)
        self.assertEqual(state["phase"], "lady")
        self.assertEqual(Game.get_legal_actions(state, holder), ["lady"])
        self.assertEqual([Game.get_legal_actions(state, player_id) for player_id in state["turn_order"] if player_id != holder], [[]] * 6)
        self.assert_rejected(state, holder, "lady", target=holder)
        self.assert_rejected(state, holder, "lady", target="ghost")
        target = "p4"
        apply(state, holder, "lady", target=target)
        self.assertEqual(state["phase"], "propose")
        self.assertEqual(state["lady_holder"], target)
        self.assertEqual(state["lady_history"], [holder, target])
        self.assertEqual(Game.get_public_view(state, holder)["own"]["lady_results"],
                         [{"quest": 2, "target": target, "team": "evil"}])
        for player_id in state["turn_order"]:
            if player_id != holder:
                self.assertEqual(Game.get_public_view(state, player_id)["own"]["lady_results"], [])
        last_log = state["log"][-1]
        self.assertNotIn("evil", last_log["en"])
        self.assertNotIn("邪恶", last_log["zh"])
        force_leader(state, "p0")
        play_quest(state, ["p0", "p1", "p2"])
        confirm(state)
        self.assertEqual(state["phase"], "lady")
        self.assertEqual(state["lady_holder"], target)
        self.assert_rejected(state, target, "lady", target=holder)
        self.assert_rejected(state, target, "lady", target=target)
        apply(state, target, "lady", target="p2")
        self.assertEqual(state["lady_history"], [holder, target, "p2"])
        self.assertEqual(Game.get_public_view(state, target)["own"]["lady_results"],
                         [{"quest": 3, "target": "p2", "team": "good"}])

    def test_three_fails_evil_wins_after_everyone_confirms(self):
        state = dealt(7, SEVEN)
        ready_all(state)
        for team, fails in ((["p0", "p4"], {"p4"}), (["p0", "p1", "p5"], {"p5"}), (["p0", "p2", "p6"], {"p6"})):
            force_leader(state, "p0")
            play_quest(state, team, fails)
            confirm(state)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual((state["winning_team"], state["win_reason"]), ("evil", "three_fails"))
        self.assertFalse(state["game_over"])
        self.assertEqual(set(state["winner"]), {"p4", "p5", "p6"})
        view = Game.get_public_view(state, "p0")
        self.assertEqual(view["players"][0]["role"], "merlin")
        self.assertEqual(view["legal_actions"], ["confirm_end"])
        apply(state, "p0", "confirm_end")
        self.assertFalse(state["game_over"])
        self.assert_rejected(state, "p0", "confirm_end")
        for player_id in state["turn_order"][1:]:
            apply(state, player_id, "confirm_end")
        self.assertTrue(state["game_over"])
        self.assertEqual(Game.get_legal_actions(state, "p1"), [])

    def test_assassination(self):
        for target, team, reason in (("p0", "evil", "assassination"), ("p1", "good", "three_successes")):
            with self.subTest(target=target):
                state = dealt(7, SEVEN)
                ready_all(state)
                for members in (["p0", "p1"], ["p0", "p1", "p2"], ["p0", "p1", "p2"]):
                    force_leader(state, "p0")
                    play_quest(state, members)
                    confirm(state)
                self.assertEqual(state["phase"], "assassination")
                view = Game.get_public_view(state, "p1")
                self.assertIsNone(view["current_turn"])
                self.assertEqual(view["legal_actions"], [])
                self.assertEqual(Game.get_legal_actions(state, "p4"), ["assassinate"])
                self.assert_rejected(state, "p1", "assassinate", target="p0")
                self.assert_rejected(state, "p4", "assassinate", target="p5")
                self.assert_rejected(state, "p4", "assassinate", target="ghost")
                apply(state, "p4", "assassinate", target=target)
                self.assertEqual(state["phase"], "final_review")
                self.assertEqual((state["winning_team"], state["win_reason"]), (team, reason))
                self.assertEqual(state["assassin_target"], target)

    def test_serialization_roundtrip_and_validation(self):
        state = dealt(7, SEVEN, lady=True)
        ready_all(state)
        force_leader(state, "p0")
        play_quest(state, ["p0", "p1"])
        self.assertEqual(Game.deserialize(Game.serialize(state)), state)
        base = Game.serialize(state)

        def broken(**changes):
            payload = copy.deepcopy(base)
            payload.update(changes)
            return payload

        for payload in (broken(game_id="other"), broken(phase="bogus"), broken(version=2),
                        broken(quest_index=5), broken(game_over=True),
                        broken(ballots={"p0": "maybe"}), broken(ready=["p0", "p0"]),
                        broken(leader_index=9), broken(vote_track=6),
                        broken(winning_team="good"), broken(turn_order=["p0"] * 7)):
            with self.assertRaises(ValueError):
                Game.deserialize(payload)
        payload = copy.deepcopy(base)
        payload["players"]["p0"]["role"] = None
        with self.assertRaises(ValueError):
            Game.deserialize(payload)
        payload = copy.deepcopy(base)
        payload["players"]["p0"]["lady_results"] = [{"quest": 2, "target": "ghost", "team": "evil"}]
        with self.assertRaises(ValueError):
            Game.deserialize(payload)

    def test_schema_and_stale_action_guards(self):
        state = dealt(7, SEVEN)
        ready_all(state)
        current = action(state, "ready")
        for payload in ({**current, "window_id": True}, {**current, "game_token": "old"},
                        {**current, "extra": 1}, {"type": "ready"},
                        {**current, "window_id": state["window_id"] + 1}):
            self.assertIsNotNone(Game.apply_action(state, "p0", payload)[1])
        self.assertIsNotNone(Game.apply_action(state, "guest", current)[1])
        self.assertEqual(state["phase"], "propose")

    def test_bots_can_finish_a_game(self):
        state = dealt(7, None, lady=True, seed=11)
        for _ in range(600):
            if state["game_over"]:
                break
            actor = next((player_id for player_id in state["turn_order"]
                          if Game.get_legal_actions(state, player_id)), None)
            if actor is None:
                self.fail(f"no legal actions in phase {state['phase']}")
            move = Game.bot_move(state, actor)
            self.assertIsNotNone(move)
            self.assertIsNone(Game.apply_action(state, actor, move)[1])
        self.assertTrue(state["game_over"])
        self.assertIn(state["win_reason"], ("three_fails", "rejections", "assassination", "three_successes"))


if __name__ == "__main__":
    unittest.main()
