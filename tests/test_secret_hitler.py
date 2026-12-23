"""Rules, privacy and bot tests for Secret Hitler."""
import random
import unittest

from game.secret_hitler import (
    FASCIST_TILES,
    LIBERAL_TILES,
    SecretHitlerGame,
    _public_bot_action,
    eligible_chancellors,
    fascist_powers,
    term_limited,
)


def make_players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index} for index in range(count)]


def new_game(count, seed=7):
    random.seed(seed)
    return SecretHitlerGame.init_game({}, make_players(count))


def act(state, player_id, kind, **fields):
    action = {"type": kind, "game_token": state["game_token"], "window_id": state["window_id"]}
    action.update(fields)
    return SecretHitlerGame.apply_action(state, player_id, action)


def alive(state):
    return [player_id for player_id in state["turn_order"] if state["players"][player_id]["alive"]]


def role_of(state, role):
    return next(player_id for player_id, player in state["players"].items() if player["role"] == role)


def confirm_night(state):
    for player_id in state["turn_order"]:
        _, error = act(state, player_id, "ready")
        assert error is None, error


def review(state):
    for player_id in alive(state):
        if player_id in state["ready"]:
            continue
        _, error = act(state, player_id, "next_round")
        assert error is None, error


def stack_deck(state, top):
    """Force the next draws while keeping the tile count legal."""
    rest = LIBERAL_TILES + FASCIST_TILES - state["liberal_policies"] - state["fascist_policies"] - len(top)
    filler = ["liberal" if index % 3 == 0 else "fascist" for index in range(rest)]
    state["draw_pile"] = list(top) + filler
    state["discard_pile"] = []
    state["hand"] = []


def vote(state, approve=True):
    for player_id in alive(state):
        _, error = act(state, player_id, "vote", choice="ja" if approve else "nein")
        assert error is None, error


def start_round(state):
    """Confirm the night phase and stop at the first nomination."""
    confirm_night(state)
    assert state["phase"] == "nomination"


def safe_chancellor(state):
    """An eligible Chancellor who is not Hitler (electing Hitler in the zone ends the game)."""
    options = eligible_chancellors(state)
    if state["fascist_policies"] < 3:
        return options[0]
    return next(player_id for player_id in options if player_id != role_of(state, "hitler"))


def elect(state, chancellor=None, approve=True):
    """Run one nomination and vote from the current nomination phase."""
    assert state["phase"] == "nomination", state["phase"]
    target = chancellor if chancellor is not None else safe_chancellor(state)
    _, error = act(state, state["president"], "nominate", target=target)
    assert error is None, error
    vote(state, approve)
    return target


def legislate(state, policy="liberal"):
    """Finish the legislative session of an elected government."""
    assert state["phase"] == "legislative_president", state["phase"]
    state["hand"] = [policy, policy, policy]
    _, error = act(state, state["president"], "discard", index=0)
    assert error is None, error
    _, error = act(state, state["chancellor"], "enact", index=0)
    assert error is None, error


def pass_government_policy(state, policy):
    """Elect a government and force it to enact the given Policy."""
    stack_deck(state, [policy, policy, policy])
    elect(state)
    assert state["phase"] == "review" and state["review"]["kind"] == "election"
    review(state)
    legislate(state, policy)


def run_power(state):
    """Resolve whichever Presidential Power is pending."""
    kind = SecretHitlerGame.get_legal_actions(state, state["president"])[0]
    fields = {}
    if kind in ("investigate", "special_election", "execute"):
        options = [player_id for player_id in alive(state)
                   if player_id != state["president"] and player_id != role_of(state, "hitler")]
        fields["target"] = options[0]
    _, error = act(state, state["president"], kind, **fields)
    assert error is None, error


class SetupTests(unittest.TestCase):
    def test_role_distribution_and_deck_for_every_count(self):
        expected = {5: (3, 1, 1), 6: (4, 1, 1), 7: (4, 2, 1), 8: (5, 2, 1), 9: (5, 3, 1), 10: (6, 3, 1)}
        for count, (liberals, fascists, hitlers) in expected.items():
            with self.subTest(count=count):
                state = new_game(count)
                roles = [player["role"] for player in state["players"].values()]
                self.assertEqual(roles.count("liberal"), liberals)
                self.assertEqual(roles.count("fascist"), fascists)
                self.assertEqual(roles.count("hitler"), hitlers)
                self.assertEqual(len(state["draw_pile"]), LIBERAL_TILES + FASCIST_TILES)
                self.assertEqual(state["draw_pile"].count("liberal"), LIBERAL_TILES)
                self.assertEqual(state["draw_pile"].count("fascist"), FASCIST_TILES)
                self.assertEqual(state["phase"], "night")
                self.assertIn(state["president"], state["turn_order"])

    def test_player_count_is_enforced(self):
        for count in (4, 11):
            with self.subTest(count=count), self.assertRaises(ValueError):
                SecretHitlerGame.init_game({}, make_players(count))
        with self.assertRaises(ValueError):
            SecretHitlerGame.init_game({"mode": "x"}, make_players(5))

    def test_fascist_power_layout_matches_the_rulebook(self):
        self.assertEqual(fascist_powers(5), (None, None, "peek", "execute", "execute"))
        self.assertEqual(fascist_powers(6), (None, None, "peek", "execute", "execute"))
        self.assertEqual(fascist_powers(7), (None, "investigate", "special_election", "execute", "execute"))
        self.assertEqual(fascist_powers(8), (None, "investigate", "special_election", "execute", "execute"))
        self.assertEqual(fascist_powers(9), ("investigate", "investigate", "special_election", "execute", "execute"))
        self.assertEqual(fascist_powers(10), ("investigate", "investigate", "special_election", "execute", "execute"))


class PrivacyTests(unittest.TestCase):
    def test_public_view_hides_roles_ballots_and_piles(self):
        state = new_game(7)
        start_round(state)
        target = eligible_chancellors(state)[0]
        act(state, state["president"], "nominate", target=target)
        voter = alive(state)[0]
        act(state, voter, "vote", choice="ja")
        view = SecretHitlerGame.get_public_view(state, voter)
        for key in ("draw_pile", "discard_pile", "hand", "ballots", "investigations", "peeks"):
            self.assertNotIn(key, view)
        self.assertTrue(all(entry["role"] is None and entry["party"] is None for entry in view["players"]))
        self.assertEqual(view["own"]["role"], state["players"][voter]["role"])
        self.assertEqual(view["submitted"], [voter])
        self.assertIsNone(view["last_vote"])

    def test_ballots_become_public_only_after_everyone_voted(self):
        state = new_game(5)
        start_round(state)
        elect(state)
        view = SecretHitlerGame.get_public_view(state, state["turn_order"][0])
        self.assertEqual(set(view["last_vote"]["ballots"]), set(state["turn_order"]))
        self.assertTrue(view["last_vote"]["approved"])

    def test_night_knowledge_depends_on_role_and_player_count(self):
        for count in (5, 6, 7, 9):
            with self.subTest(count=count):
                state = new_game(count, seed=11)
                for player_id, player in state["players"].items():
                    view = SecretHitlerGame.get_public_view(state, player_id)
                    mates = view["own"]["teammates"]
                    if player["role"] == "fascist":
                        expected = {other for other, entry in state["players"].items()
                                    if other != player_id and entry["role"] in ("fascist", "hitler")}
                        self.assertEqual({mate["player_id"] for mate in mates}, expected)
                        self.assertIn("hitler", [mate["role"] for mate in mates])
                    elif player["role"] == "hitler" and count <= 6:
                        expected = {other for other, entry in state["players"].items()
                                    if entry["role"] == "fascist"}
                        self.assertEqual({mate["player_id"] for mate in mates}, expected)
                    else:
                        self.assertEqual(mates, [])

    def test_legislative_hand_is_private_to_the_two_officeholders(self):
        state = new_game(5)
        start_round(state)
        stack_deck(state, ["liberal", "fascist", "liberal"])
        elect(state)
        review(state)
        president, chancellor = state["president"], state["chancellor"]
        bystander = next(player_id for player_id in state["turn_order"]
                         if player_id not in (president, chancellor))
        self.assertEqual(SecretHitlerGame.get_public_view(state, president)["own"]["hand"],
                         ["liberal", "fascist", "liberal"])
        self.assertEqual(SecretHitlerGame.get_public_view(state, chancellor)["own"]["hand"], [])
        self.assertEqual(SecretHitlerGame.get_public_view(state, bystander)["own"]["hand"], [])
        act(state, president, "discard", index=0)
        self.assertEqual(SecretHitlerGame.get_public_view(state, chancellor)["own"]["hand"],
                         ["fascist", "liberal"])
        self.assertEqual(SecretHitlerGame.get_public_view(state, president)["own"]["hand"], [])

    def test_bot_action_broadcast_hides_secret_choices(self):
        self.assertEqual(_public_bot_action({"type": "vote", "choice": "ja"}), {"type": "vote"})
        self.assertEqual(_public_bot_action({"type": "discard", "index": 2}), {"type": "discard"})
        self.assertEqual(_public_bot_action({"type": "enact", "index": 1}), {"type": "enact"})
        self.assertEqual(_public_bot_action({"type": "execute", "target": "p3"}),
                         {"type": "execute", "target": "p3"})


class ElectionTests(unittest.TestCase):
    def test_president_cannot_nominate_self_and_only_president_nominates(self):
        state = new_game(7)
        start_round(state)
        _, error = act(state, state["president"], "nominate", target=state["president"])
        self.assertIsNotNone(error)
        wrong_actor = next(player_id for player_id in state["turn_order"] if player_id != state["president"])
        _, error = act(state, wrong_actor, "nominate", target=eligible_chancellors(state)[0])
        self.assertIsNotNone(error)
        _, error = act(state, state["president"], "nominate", target=eligible_chancellors(state)[0])
        self.assertIsNone(error)

    def test_last_elected_pair_is_term_limited(self):
        state = new_game(7)
        start_round(state)
        chancellor = elect(state)
        president = state["last_elected"]["president"]
        review(state)
        legislate(state, "liberal")
        review(state)
        self.assertEqual(state["phase"], "nomination")
        self.assertEqual(set(term_limited(state)), {president, chancellor})
        self.assertNotIn(president, eligible_chancellors(state))
        self.assertNotIn(chancellor, eligible_chancellors(state))
        self.assertNotIn(state["president"], eligible_chancellors(state))
        self.assertEqual(len(eligible_chancellors(state)), 4)

    def test_term_limit_relaxes_with_five_players_left(self):
        state = new_game(5)
        start_round(state)
        chancellor = elect(state)
        president = state["last_elected"]["president"]
        review(state)
        legislate(state, "liberal")
        review(state)
        self.assertEqual(term_limited(state), [chancellor])
        if state["president"] != president:
            self.assertIn(president, eligible_chancellors(state))

    def test_tie_and_majority_rules(self):
        state = new_game(6)
        start_round(state)
        target = eligible_chancellors(state)[0]
        act(state, state["president"], "nominate", target=target)
        for index, player_id in enumerate(alive(state)):
            act(state, player_id, "vote", choice="ja" if index < 3 else "nein")
        self.assertFalse(state["last_vote"]["approved"])
        self.assertEqual(state["election_tracker"], 1)
        review(state)
        target = eligible_chancellors(state)[0]
        act(state, state["president"], "nominate", target=target)
        for index, player_id in enumerate(alive(state)):
            act(state, player_id, "vote", choice="ja" if index < 4 else "nein")
        self.assertTrue(state["last_vote"]["approved"])

    def test_failed_nominee_is_not_term_limited(self):
        state = new_game(6)
        start_round(state)
        nominee = eligible_chancellors(state)[-1]
        act(state, state["president"], "nominate", target=nominee)
        vote(state, approve=False)
        review(state)
        self.assertEqual(term_limited(state), [])
        self.assertNotEqual(state["president"], nominee)
        self.assertIn(nominee, eligible_chancellors(state))

    def test_three_failed_elections_trigger_chaos(self):
        state = new_game(7)
        start_round(state)
        stack_deck(state, ["liberal"] + ["fascist"] * 16)
        state["last_elected"] = {"president": state["turn_order"][0], "chancellor": state["turn_order"][1]}
        for expected_tracker in (1, 2, 3):
            elect(state, approve=False)
            self.assertEqual(state["election_tracker"], expected_tracker)
            self.assertEqual(state["review"]["kind"], "election_failed")
            review(state)
        self.assertEqual(state["review"]["kind"], "chaos")
        self.assertEqual(state["policy_history"][-1]["policy"], "liberal")
        self.assertEqual(state["policy_history"][-1]["source"], "chaos")
        self.assertEqual(state["liberal_policies"], 1)
        self.assertEqual(state["election_tracker"], 0)
        self.assertIsNone(state["last_elected"])
        self.assertIsNone(state["power"])
        review(state)
        self.assertEqual(state["phase"], "nomination")

    def test_chaos_ignores_the_printed_power(self):
        state = new_game(9)
        start_round(state)
        stack_deck(state, ["fascist"] * 17)
        for _ in range(3):
            elect(state, approve=False)
            review(state)
        self.assertEqual(state["fascist_policies"], 1)
        self.assertEqual(state["review"]["kind"], "chaos")
        self.assertIsNone(state["power"])
        review(state)
        self.assertEqual(state["phase"], "nomination")

    def test_stale_window_and_bad_payloads_are_rejected(self):
        state = new_game(5)
        start_round(state)
        target = eligible_chancellors(state)[0]
        _, error = act(state, state["president"], "nominate", target=target)
        self.assertIsNone(error)
        _, error = SecretHitlerGame.apply_action(state, state["president"], {
            "type": "nominate", "game_token": state["game_token"], "window_id": state["window_id"] - 1,
            "target": target})
        self.assertIsNotNone(error)
        _, error = SecretHitlerGame.apply_action(state, state["turn_order"][0], {
            "type": "vote", "game_token": "wrong", "window_id": state["window_id"], "choice": "ja"})
        self.assertIsNotNone(error)
        _, error = SecretHitlerGame.apply_action(state, state["turn_order"][0], {
            "type": "vote", "game_token": state["game_token"], "window_id": state["window_id"], "choice": "maybe"})
        self.assertIsNotNone(error)


class LegislativeTests(unittest.TestCase):
    def test_president_discards_one_and_chancellor_enacts_one(self):
        state = new_game(5)
        start_round(state)
        stack_deck(state, ["liberal", "fascist", "liberal"])
        elect(state)
        review(state)
        _, error = act(state, state["chancellor"], "discard", index=0)
        self.assertIsNotNone(error)
        _, error = act(state, state["president"], "discard", index=0)
        self.assertIsNone(error)
        self.assertEqual(state["hand"], ["fascist", "liberal"])
        self.assertEqual(state["discard_pile"], ["liberal"])
        _, error = act(state, state["president"], "enact", index=0)
        self.assertIsNotNone(error)
        _, error = act(state, state["chancellor"], "enact", index=1)
        self.assertIsNone(error)
        self.assertEqual(state["liberal_policies"], 1)
        self.assertEqual(state["discard_pile"], ["liberal", "fascist"])
        self.assertEqual(state["review"]["kind"], "policy")

    def test_five_liberal_policies_win(self):
        state = new_game(5)
        start_round(state)
        for _ in range(5):
            pass_government_policy(state, "liberal")
            if state["winning_team"]:
                break
            review(state)
        self.assertEqual(state["winning_team"], "liberal")
        self.assertEqual(state["win_reason"], "liberal_policies")
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(len(state["winner"]), 3)

    def test_six_fascist_policies_win(self):
        state = new_game(5)
        start_round(state)
        while not state["winning_team"]:
            pass_government_policy(state, "fascist")
            if state["winning_team"]:
                break
            review(state)
            if state["phase"].startswith("power_"):
                run_power(state)
                review(state)
        self.assertEqual(state["winning_team"], "fascist")
        self.assertEqual(state["win_reason"], "fascist_policies")

    def test_hitler_elected_chancellor_does_not_win_before_the_zone(self):
        state = new_game(7)
        start_round(state)
        hitler = role_of(state, "hitler")
        state["fascist_policies"] = 2
        state["president"] = next(player_id for player_id in state["turn_order"] if player_id != hitler)
        elect(state, chancellor=hitler)
        self.assertTrue(state["last_vote"]["approved"])
        self.assertIsNone(state["winning_team"])
        self.assertEqual(state["not_hitler"], [])
        self.assertIsNone(state["last_vote"]["hitler_check"])
        review(state)
        self.assertEqual(state["phase"], "legislative_president")

    def test_hitler_elected_chancellor_wins_in_the_zone(self):
        state = new_game(7)
        start_round(state)
        hitler = role_of(state, "hitler")
        state["fascist_policies"] = 3
        state["president"] = next(player_id for player_id in state["turn_order"] if player_id != hitler)
        elect(state, chancellor=hitler)
        self.assertEqual(state["winning_team"], "fascist")
        self.assertEqual(state["win_reason"], "hitler_elected")
        self.assertEqual(state["phase"], "final_review")
        self.assertIn(hitler, state["winner"])

    def test_chancellor_is_publicly_cleared_in_the_hitler_zone(self):
        state = new_game(7)
        start_round(state)
        state["fascist_policies"] = 3
        chancellor = next(player_id for player_id, player in state["players"].items()
                          if player["role"] == "liberal")
        elect(state, chancellor=chancellor)
        self.assertEqual(state["not_hitler"], [chancellor])
        self.assertEqual(state["last_vote"]["hitler_check"], "clear")

    def test_reshuffle_keeps_the_tile_count(self):
        state = new_game(5)
        start_round(state)
        state["draw_pile"] = ["liberal", "fascist"]
        state["discard_pile"] = ["fascist"] * 9 + ["liberal"] * 6
        elect(state)
        review(state)
        self.assertEqual(state["phase"], "legislative_president")
        self.assertEqual(len(state["hand"]), 3)
        self.assertEqual(state["discard_pile"], [])
        self.assertEqual(len(state["draw_pile"]) + len(state["discard_pile"]) + len(state["hand"]), 17)


class PowerTests(unittest.TestCase):
    def _to_power(self, count, fascist_before, policy="fascist"):
        state = new_game(count)
        start_round(state)
        state["fascist_policies"] = fascist_before
        pass_government_policy(state, policy)
        review(state)
        return state

    def test_no_power_where_the_board_has_none(self):
        state = self._to_power(7, 0)
        self.assertEqual(state["phase"], "nomination")
        self.assertIsNone(state["power"])

    def test_investigation_shows_party_and_stays_private(self):
        state = self._to_power(9, 0)
        self.assertEqual(state["phase"], "power_investigate")
        president = state["president"]
        hitler = role_of(state, "hitler")
        _, error = act(state, president, "investigate", target=hitler)
        self.assertIsNone(error)
        own = SecretHitlerGame.get_public_view(state, president)["own"]
        self.assertEqual(own["investigations"][-1]["target"], hitler)
        self.assertEqual(own["investigations"][-1]["party"], "fascist")
        other = SecretHitlerGame.get_public_view(state, role_of(state, "liberal"))["own"]
        self.assertEqual(other["investigations"], [])
        self.assertIn(hitler, state["investigated"])
        review(state)
        self.assertEqual(state["phase"], "nomination")

    def test_a_player_cannot_be_investigated_twice(self):
        state = self._to_power(9, 0)
        target = next(player_id for player_id in alive(state) if player_id != state["president"])
        _, error = act(state, state["president"], "investigate", target=target)
        self.assertIsNone(error)
        review(state)
        pass_government_policy(state, "fascist")
        review(state)
        self.assertEqual(state["phase"], "power_investigate")
        _, error = act(state, state["president"], "investigate", target=target)
        self.assertIsNotNone(error)
        view = SecretHitlerGame.get_public_view(state, state["president"])
        self.assertNotIn(target, view["targets"]["investigate"])

    def test_policy_peek_is_private_to_the_president(self):
        state = self._to_power(5, 2)
        self.assertEqual(state["phase"], "power_peek")
        president = state["president"]
        peeked = SecretHitlerGame.get_public_view(state, president)["own"]["peeks"][-1]["cards"]
        self.assertEqual(peeked, state["draw_pile"][:3])
        bystander = next(player_id for player_id in state["turn_order"] if player_id != president)
        self.assertEqual(SecretHitlerGame.get_public_view(state, bystander)["own"]["peeks"], [])
        _, error = act(state, president, "acknowledge")
        self.assertIsNone(error)
        self.assertEqual(state["review"]["kind"], "power")
        review(state)
        self.assertEqual(state["phase"], "nomination")

    def test_special_election_then_rotation_returns_to_the_caller(self):
        state = self._to_power(7, 2)
        self.assertEqual(state["phase"], "power_special_election")
        caller = state["president"]
        target = next(player_id for player_id in alive(state) if player_id != caller)
        _, error = act(state, caller, "special_election", target=caller)
        self.assertIsNotNone(error)
        _, error = act(state, caller, "special_election", target=target)
        self.assertIsNone(error)
        review(state)
        self.assertEqual(state["president"], target)
        self.assertEqual(state["phase"], "nomination")
        elect(state, approve=False)
        review(state)
        order = state["turn_order"]
        self.assertEqual(state["president"], order[(order.index(caller) + 1) % len(order)])

    def test_executing_hitler_wins_for_liberals(self):
        state = self._to_power(5, 3)
        self.assertEqual(state["phase"], "power_execute")
        hitler = role_of(state, "hitler")
        _, error = act(state, state["president"], "execute", target=hitler)
        self.assertIsNone(error)
        self.assertEqual(state["winning_team"], "liberal")
        self.assertEqual(state["win_reason"], "hitler_executed")
        self.assertEqual(state["phase"], "final_review")

    def test_executed_players_are_hidden_and_cannot_act(self):
        state = self._to_power(5, 3)
        president = state["president"]
        victim = next(player_id for player_id, player in state["players"].items()
                      if player["role"] == "liberal" and player_id != president)
        _, error = act(state, president, "execute", target=victim)
        self.assertIsNone(error)
        self.assertFalse(state["players"][victim]["alive"])
        self.assertIsNone(state["winning_team"])
        view = SecretHitlerGame.get_public_view(state, victim)
        self.assertIsNone(next(entry for entry in view["players"] if entry["player_id"] == victim)["role"])
        self.assertEqual(view["legal_actions"], [])
        review(state)
        self.assertEqual(state["phase"], "nomination")
        self.assertNotIn(victim, alive(state))
        self.assertNotIn(victim, eligible_chancellors(state))
        self.assertNotIn(victim, SecretHitlerGame.get_public_view(state, victim)["targets"]["execute"])
        elect(state, approve=False)
        self.assertNotIn(victim, state["last_vote"]["ballots"])

    def test_veto_unlocks_after_five_fascist_policies(self):
        state = new_game(5)
        start_round(state)
        state["fascist_policies"] = 4
        stack_deck(state, ["fascist", "liberal", "fascist"])
        elect(state)
        review(state)
        act(state, state["president"], "discard", index=1)
        self.assertEqual(SecretHitlerGame.get_legal_actions(state, state["chancellor"]), ["enact"])
        state["fascist_policies"] = 5
        self.assertEqual(SecretHitlerGame.get_legal_actions(state, state["chancellor"]), ["enact", "veto"])

    def test_accepted_veto_discards_both_and_advances_the_tracker(self):
        state = new_game(5)
        start_round(state)
        state["fascist_policies"] = 5
        stack_deck(state, ["fascist", "fascist", "fascist"])
        elect(state)
        review(state)
        act(state, state["president"], "discard", index=0)
        _, error = act(state, state["chancellor"], "veto")
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "veto_response")
        _, error = act(state, state["president"], "veto_response", accept=True)
        self.assertIsNone(error)
        self.assertEqual(state["election_tracker"], 1)
        self.assertEqual(state["fascist_policies"], 5)
        self.assertEqual(state["discard_pile"], ["fascist"] * 3)
        self.assertEqual(state["review"]["kind"], "veto")
        review(state)
        self.assertEqual(state["phase"], "nomination")

    def test_refused_veto_forces_the_chancellor_to_enact(self):
        state = new_game(5)
        start_round(state)
        state["fascist_policies"] = 5
        stack_deck(state, ["liberal", "fascist", "fascist"])
        elect(state)
        review(state)
        act(state, state["president"], "discard", index=0)
        act(state, state["chancellor"], "veto")
        _, error = act(state, state["president"], "veto_response", accept=False)
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "legislative_chancellor")
        _, error = act(state, state["chancellor"], "enact", index=0)
        self.assertIsNone(error)
        self.assertEqual(state["fascist_policies"], 6)
        self.assertEqual(state["winning_team"], "fascist")


class ReviewAndEndTests(unittest.TestCase):
    def test_review_waits_for_every_living_player(self):
        state = new_game(6)
        start_round(state)
        elect(state)
        first = alive(state)[0]
        _, error = act(state, first, "next_round")
        self.assertIsNone(error)
        self.assertEqual(state["phase"], "review")
        self.assertEqual(SecretHitlerGame.get_legal_actions(state, first), [])
        _, error = act(state, first, "next_round")
        self.assertIsNotNone(error)
        review(state)
        self.assertEqual(state["phase"], "legislative_president")

    def test_final_review_reveals_roles_and_needs_everyone(self):
        state = new_game(5)
        start_round(state)
        state["liberal_policies"] = 4
        pass_government_policy(state, "liberal")
        self.assertEqual(state["phase"], "final_review")
        view = SecretHitlerGame.get_public_view(state, state["turn_order"][0])
        self.assertTrue(all(entry["role"] for entry in view["players"]))
        self.assertEqual(set(view["winner"]), {player_id for player_id, player in state["players"].items()
                                                if player["role"] == "liberal"})
        for player_id in state["turn_order"][:-1]:
            _, error = act(state, player_id, "confirm_end")
            self.assertIsNone(error)
            self.assertFalse(state["game_over"])
        _, error = act(state, state["turn_order"][-1], "confirm_end")
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(SecretHitlerGame.get_legal_actions(state, state["turn_order"][0]), [])


class SaveTests(unittest.TestCase):
    def test_serialize_round_trip(self):
        state = new_game(7)
        start_round(state)
        elect(state)
        restored = SecretHitlerGame.deserialize(SecretHitlerGame.serialize(state))
        self.assertEqual(restored, state)

    def test_invalid_saves_are_rejected(self):
        state = new_game(5)
        payload = SecretHitlerGame.serialize(state)
        with self.assertRaises(ValueError):
            SecretHitlerGame.deserialize(dict(payload, phase="unknown"))
        with self.assertRaises(ValueError):
            SecretHitlerGame.deserialize(dict(payload, draw_pile=payload["draw_pile"][:-1]))
        trimmed = payload["turn_order"][:2]
        with self.assertRaises(ValueError):
            SecretHitlerGame.deserialize(dict(payload, turn_order=trimmed,
                                              players={key: payload["players"][key] for key in trimmed}))


class BotTests(unittest.TestCase):
    def _run(self, count, seed, limit=4000):
        random.seed(seed)
        state = SecretHitlerGame.init_game({}, make_players(count))
        steps = 0
        while not state["game_over"] and steps < limit:
            for player_id in state["turn_order"]:
                action = SecretHitlerGame.bot_move(state, player_id)
                if not action:
                    continue
                _, error = SecretHitlerGame.apply_action(state, player_id, action)
                self.assertIsNone(error, f"{action} -> {error}")
                steps += 1
                break
            else:
                self.fail(f"bots stalled in phase {state['phase']}")
        return state, steps

    def test_bots_finish_games_at_every_player_count(self):
        for count in (5, 6, 7, 8, 9, 10):
            for seed in (1, 2, 3):
                with self.subTest(count=count, seed=seed):
                    state, steps = self._run(count, seed * 31 + count)
                    self.assertTrue(state["game_over"], f"stalled after {steps} steps in {state['phase']}")
                    self.assertIn(state["winning_team"], ("liberal", "fascist"))
                    self.assertTrue(state["winner"])
                    self.assertEqual(state["liberal_policies"] + state["fascist_policies"]
                                     + len(state["draw_pile"]) + len(state["discard_pile"]), 17)

    def test_liberal_and_fascist_card_choices(self):
        state = new_game(6)
        start_round(state)
        liberal = role_of(state, "liberal")
        fascist = role_of(state, "fascist")
        state["hand"] = ["liberal", "fascist", "fascist"]
        state["phase"] = "legislative_president"
        state["president"] = liberal
        self.assertEqual(SecretHitlerGame.bot_move(state, liberal)["index"], 1)
        state["fascist_policies"] = 2
        state["president"] = fascist
        self.assertEqual(SecretHitlerGame.bot_move(state, fascist)["index"], 0)


if __name__ == "__main__":
    unittest.main()
