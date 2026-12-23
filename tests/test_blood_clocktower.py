"""Rules, Storyteller, privacy and bot tests for Blood on the Clocktower (Trouble Brewing)."""

import unittest

from game import blood_clocktower as bc
from game.blood_clocktower import BloodClocktowerGame


SEVEN = ["imp", "poisoner", "monk", "soldier", "empath", "chef", "washerwoman"]


def players_for(count, bots=False):
    return [{"player_id": f"p{index}", "name": f"P{index}", "seat": index, "is_bot": bots}
            for index in range(count)]


def make_state(roles, seed=11, storyteller="rules"):
    state = BloodClocktowerGame.init_game(
        {"storyteller": storyteller, "seed": seed}, players_for(len(roles)))
    for pid, role in zip(state["turn_order"], roles):
        state["players"][pid].update(
            role=role, believed=role, alive=True, ghost_vote=True, poison_night=None,
            master=None, slayer_used=False, virgin_used=False, claim=None,
            has_nominated_today=False, nominated_today=False, death=None, info=[])
    state["setup"] = {"composition": list(roles), "drunk_role": None, "red_herring": None,
                      "bluffs": [], "takeover": None}
    state.update(phase="day", day=0, night=0, game_over=False, winning_team=None,
                 winner=[], win_reason=None, night_actions={}, last_night_actions={},
                 last_kill=None, night_actors=[], night_result={}, rk_actor=None,
                 vote=None, vote_history=[], last_execution=None, last_dawn=None,
                 last_dusk=None, ready=[], pending_storyteller=None, storyteller_log=[])
    state["day_state"] = {"nominations": [], "block": None, "execution": None,
                          "end_day_votes": [], "deadline_ms": None}
    return state


def act(state, pid, kind, **fields):
    action = {"type": kind, "game_token": state["game_token"], "window_id": state["window_id"]}
    action.update(fields)
    return BloodClocktowerGame.apply_action(state, pid, action)


def cast_votes(state, yes=(), no=()):
    for pid in bc._eligible_voters(state):
        events, error = act(state, pid, "vote", choice="yes" if pid in yes else "no")
        if error:
            raise AssertionError(error)


def run_night(state, actions):
    state["night"] = max(state["night"], 1)
    bc._begin_night(state)
    for pid, targets in actions.items():
        _, error = act(state, pid, "night_action", targets=targets)
        if error:
            raise AssertionError(error)


class SetupTests(unittest.TestCase):
    def test_every_player_count_gets_the_official_composition(self):
        for count in range(5, 16):
            state = BloodClocktowerGame.init_game({"storyteller": "rules", "seed": count},
                                                  players_for(count))
            roles = state["setup"]["composition"]
            self.assertEqual(len(roles), count)
            townsfolk, outsiders, minions, demons = bc.BASE_COUNTS[count]
            if "baron" in roles:
                townsfolk -= 2
                outsiders += 2
            by_team = {team: [role for role in roles if bc.ROLES[role]["team"] == team]
                       for team in ("townsfolk", "outsider", "minion", "demon")}
            self.assertEqual(len(by_team["townsfolk"]), townsfolk, count)
            self.assertEqual(len(by_team["outsider"]), outsiders, count)
            self.assertEqual(len(by_team["minion"]), minions, count)
            self.assertEqual(by_team["demon"], ["imp"])
            seated = sorted(player["role"] for player in state["players"].values())
            self.assertEqual(seated, sorted(roles))

    def test_baron_swaps_two_townsfolk_for_outsiders(self):
        state = BloodClocktowerGame.init_game({"storyteller": "rules", "seed": 3},
                                              players_for(7))
        options = bc._composition_options(state, 7)
        base_townsfolk, base_outsiders, _, _ = bc.BASE_COUNTS[7]
        baron_options = [option for option in options if "baron" in option["payload"]["roles"]]
        self.assertTrue(baron_options)
        for option in options:
            roles = option["payload"]["roles"]
            extra = 2 if "baron" in roles else 0
            self.assertEqual(sum(1 for role in roles if bc.ROLES[role]["team"] == "outsider"),
                             base_outsiders + extra)
            self.assertEqual(sum(1 for role in roles if bc.ROLES[role]["team"] == "townsfolk"),
                             base_townsfolk - extra)


class NightTests(unittest.TestCase):
    def test_first_night_has_no_demon_kill(self):
        state = make_state(SEVEN)
        bc._begin_night(state)
        self.assertEqual(state["night"], 1)
        self.assertEqual(state["phase"], "dawn_review")
        self.assertTrue(all(player["alive"] for player in state["players"].values()))
        self.assertEqual(state["last_dawn"]["deaths"], [])

    def test_monk_protects_the_demon_target(self):
        state = make_state(SEVEN)
        run_night(state, {"p1": ["p5"], "p0": ["p4"], "p2": ["p4"]})
        self.assertEqual(state["phase"], "dawn_review")
        self.assertTrue(state["players"]["p4"]["alive"])
        self.assertEqual(state["last_dawn"]["deaths"], [])
        self.assertEqual(state["players"]["p5"]["poison_night"], 2)

    def test_poisoned_monk_fails_to_protect(self):
        state = make_state(SEVEN)
        run_night(state, {"p1": ["p2"], "p2": ["p4"], "p0": ["p4"]})
        self.assertFalse(state["players"]["p4"]["alive"])
        self.assertEqual(state["last_dawn"]["deaths"], ["p4"])

    def test_soldier_survives_the_demon(self):
        state = make_state(SEVEN)
        run_night(state, {"p1": ["p5"], "p2": ["p4"], "p0": ["p3"]})
        self.assertTrue(state["players"]["p3"]["alive"])
        self.assertEqual(state["last_dawn"]["deaths"], [])

    def test_imp_starpass_promotes_a_minion(self):
        state = make_state(SEVEN)
        run_night(state, {"p1": ["p5"], "p2": ["p4"], "p0": ["p0"]})
        self.assertFalse(state["players"]["p0"]["alive"])
        self.assertEqual(state["players"]["p1"]["role"], "imp")
        self.assertEqual(state["players"]["p1"]["believed"], "imp")
        self.assertFalse(state["game_over"])

    def test_night_action_rejects_illegal_targets(self):
        state = make_state(SEVEN)
        state["night"] = 1
        bc._begin_night(state)
        _, error = act(state, "p2", "night_action", targets=["p2"])
        self.assertIsNotNone(error)
        _, error = act(state, "p0", "night_action", targets=["p0", "p1"])
        self.assertIsNotNone(error)
        self.assertNotIn("night_action", BloodClocktowerGame.get_legal_actions(state, "p3"))


class DayTests(unittest.TestCase):
    def test_vote_threshold_and_tie_clears_the_block(self):
        state = make_state(SEVEN)
        bc._begin_day(state)
        _, error = act(state, "p1", "nominate", target="p0")
        self.assertIsNone(error)
        cast_votes(state, yes={"p1", "p2", "p3", "p4", "p5", "p6"})
        self.assertEqual(state["day_state"]["block"], {"player_id": "p0", "votes": 6})
        _, error = act(state, "p2", "nominate", target="p3")
        self.assertIsNone(error)
        cast_votes(state, yes={"p0", "p1", "p2", "p4", "p5", "p6"})
        self.assertIsNone(state["day_state"]["block"])
        bc._dusk(state)
        self.assertTrue(all(player["alive"] for player in state["players"].values()))

    def test_higher_vote_replaces_the_block_and_dusk_executes_once(self):
        state = make_state(SEVEN)
        bc._begin_day(state)
        act(state, "p1", "nominate", target="p0")
        cast_votes(state, yes={"p1", "p2", "p3", "p4"})
        self.assertEqual(state["day_state"]["block"], {"player_id": "p0", "votes": 4})
        act(state, "p2", "nominate", target="p3")
        cast_votes(state, yes={"p0", "p1", "p2", "p4", "p5"})
        self.assertEqual(state["day_state"]["block"], {"player_id": "p3", "votes": 5})
        bc._dusk(state)
        self.assertFalse(state["players"]["p3"]["alive"])
        self.assertTrue(state["players"]["p0"]["alive"])
        self.assertEqual(state["last_execution"], {"day": 1, "player_id": "p3"})

    def test_each_player_may_nominate_and_be_nominated_once_per_day(self):
        state = make_state(SEVEN)
        bc._begin_day(state)
        act(state, "p1", "nominate", target="p0")
        cast_votes(state, yes={"p1"})
        self.assertNotIn("nominate", BloodClocktowerGame.get_legal_actions(state, "p1"))
        _, error = act(state, "p2", "nominate", target="p0")
        self.assertIsNotNone(error)
        _, error = act(state, "p1", "nominate", target="p2")
        self.assertIsNotNone(error)

    def test_ghost_vote_is_spent_once(self):
        state = make_state(SEVEN)
        bc._kill(state, "p1", "night")
        bc._begin_day(state)
        act(state, "p0", "nominate", target="p2")
        cast_votes(state, yes={"p0", "p1", "p2", "p3", "p4"})
        self.assertFalse(state["players"]["p1"]["ghost_vote"])
        act(state, "p3", "nominate", target="p4")
        self.assertNotIn("p1", bc._eligible_voters(state))

    def test_butler_vote_only_counts_with_the_master(self):
        state = make_state(["imp", "poisoner", "butler", "empath", "chef", "soldier", "washerwoman"])
        state["players"]["p2"]["master"] = "p3"
        bc._begin_day(state)
        act(state, "p1", "nominate", target="p0")
        cast_votes(state, yes={"p1", "p2", "p4", "p5", "p6"}, no={"p0", "p3"})
        self.assertEqual(state["day_state"]["nominations"][-1]["count"], 4)
        act(state, "p2", "nominate", target="p4")
        cast_votes(state, yes={"p1", "p2", "p3", "p5", "p6"})
        self.assertEqual(state["day_state"]["nominations"][-1]["count"], 5)

    def test_dead_players_cannot_nominate_or_be_nominated(self):
        state = make_state(SEVEN)
        bc._kill(state, "p1", "night")
        bc._begin_day(state)
        self.assertEqual(BloodClocktowerGame.get_legal_actions(state, "p1"), ["claim"])
        _, error = act(state, "p0", "nominate", target="p1")
        self.assertIsNotNone(error)

    def test_virgin_executes_a_townsfolk_nominator(self):
        roles = ["imp", "poisoner", "monk", "virgin", "empath", "chef", "washerwoman"]
        state = make_state(roles)
        bc._begin_day(state)
        act(state, "p4", "nominate", target="p3")
        self.assertFalse(state["players"]["p4"]["alive"])
        self.assertIsNone(state["vote"])
        self.assertEqual(state["day_state"]["execution"], "p4")

    def test_virgin_does_not_execute_a_minion_nominator(self):
        roles = ["imp", "poisoner", "monk", "virgin", "empath", "chef", "washerwoman"]
        state = make_state(roles)
        bc._begin_day(state)
        act(state, "p1", "nominate", target="p3")
        self.assertTrue(state["players"]["p1"]["alive"])
        self.assertIsNotNone(state["vote"])

    def test_slayer_shot_kills_the_demon(self):
        roles = ["imp", "poisoner", "slayer", "empath", "chef", "soldier", "washerwoman"]
        state = make_state(roles)
        bc._begin_day(state)
        _, error = act(state, "p2", "slay", target="p0")
        self.assertIsNone(error)
        self.assertFalse(state["players"]["p0"]["alive"])
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winning_team"], "good")

    def test_end_day_needs_a_majority_of_the_living(self):
        state = make_state(SEVEN)
        bc._begin_day(state)
        for pid in ("p0", "p1", "p2"):
            act(state, pid, "end_day")
        self.assertEqual(state["phase"], "day")
        act(state, "p3", "end_day")
        self.assertEqual(state["phase"], "dusk_review")


class WinTests(unittest.TestCase):
    def test_demon_death_wins_for_good(self):
        state = make_state(SEVEN)
        bc._kill(state, "p0", "executed")
        self.assertTrue(bc._check_win(state, "day"))
        self.assertEqual(state["winning_team"], "good")

    def test_two_alive_wins_for_evil(self):
        state = make_state(["imp", "poisoner", "empath", "chef", "soldier"])
        for pid in ("p2", "p3"):
            bc._kill(state, pid, "night")
        self.assertFalse(bc._check_win(state, "night"))
        bc._kill(state, "p4", "night")
        self.assertTrue(bc._check_win(state, "night"))
        self.assertEqual(state["winning_team"], "evil")

    def test_scarlet_woman_takes_over_at_five_alive(self):
        state = make_state(["imp", "scarlet_woman", "monk", "empath", "chef", "soldier"])
        bc._kill(state, "p0", "executed")
        self.assertFalse(bc._check_win(state, "day"))
        self.assertFalse(state["game_over"])
        self.assertEqual(state["players"]["p1"]["role"], "imp")
        self.assertEqual(state["setup"]["takeover"], "p1")

    def test_scarlet_woman_does_not_take_over_below_five(self):
        state = make_state(["imp", "scarlet_woman", "monk", "empath", "chef"])
        bc._kill(state, "p2", "night")
        bc._kill(state, "p0", "executed")
        self.assertTrue(bc._check_win(state, "day"))
        self.assertEqual(state["winning_team"], "good")

    def test_saint_execution_wins_for_evil(self):
        roles = ["imp", "poisoner", "saint", "empath", "chef", "soldier", "washerwoman"]
        state = make_state(roles)
        bc._begin_day(state)
        act(state, "p1", "nominate", target="p2")
        cast_votes(state, yes={"p0", "p1", "p3", "p4", "p5", "p6"})
        bc._dusk(state)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winning_team"], "evil")

    def test_mayor_wins_with_three_alive_and_no_execution(self):
        state = make_state(["imp", "poisoner", "mayor", "empath", "chef"])
        for pid in ("p3", "p4"):
            bc._kill(state, pid, "night")
        bc._dusk(state)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["winning_team"], "good")


class RegistrationTests(unittest.TestCase):
    def test_spy_and_recluse_create_registration_variants(self):
        state = make_state(["imp", "spy", "recluse", "empath", "chef", "soldier", "washerwoman"])
        variants = set(bc._registration_variants(state, ["p1", "p2", "p3"]))
        self.assertIn(frozenset({"p1"}), variants)
        self.assertIn(frozenset(), variants)
        self.assertIn(frozenset({"p1", "p2"}), variants)

    def test_poisoned_player_gets_false_info_options(self):
        state = make_state(SEVEN)
        healthy = bc._decision_empath(state, "p4", True)
        poisoned = bc._decision_empath(state, "p4", False)
        self.assertTrue(all(option["truthful"] for option in healthy["options"]))
        self.assertTrue(any(not option["truthful"] for option in poisoned["options"]))


class PrivacyTests(unittest.TestCase):
    def test_public_view_hides_other_roles(self):
        state = make_state(SEVEN)
        bc._begin_day(state)
        view = bc._public_view(state, "p4")
        self.assertEqual(view["you"]["role"], "empath")
        for entry in view["players"]:
            if entry["player_id"] != "p4":
                self.assertIsNone(entry["role"])
        self.assertEqual(view["evil_team"], [])
        self.assertIsNone(view["grimoire"])

    def test_evil_team_info_only_at_seven_or_more(self):
        state = make_state(SEVEN)
        bc._begin_day(state)
        view = bc._public_view(state, "p0")
        self.assertEqual([member["player_id"] for member in view["evil_team"]], ["p0", "p1"])
        small = make_state(["imp", "poisoner", "empath", "chef", "soldier"])
        bc._begin_day(small)
        self.assertEqual(bc._public_view(small, "p0")["evil_team"], [])
        self.assertEqual(bc._public_view(small, "p0")["bluffs"], [])

    def test_game_over_reveals_the_grimoire(self):
        state = make_state(SEVEN)
        bc._kill(state, "p0", "executed")
        bc._check_win(state, "day")
        view = bc._public_view(state, "p4")
        self.assertTrue(view["game_over"])
        self.assertEqual(len(view["grimoire"]), 7)
        self.assertTrue(all(row["role"] for row in view["grimoire"]))


class AgentStorytellerTests(unittest.TestCase):
    def test_agent_storyteller_runs_bounded_decisions(self):
        state = BloodClocktowerGame.init_game({"storyteller": "agent", "seed": 5},
                                              players_for(7))
        self.assertEqual(state["phase"], "storyteller")
        request = bc._agent_request(state, [])
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "storyteller")
        self.assertIn("grimoire", request.context)
        steps = 0
        while state["phase"] == "storyteller" and steps < 10:
            request = bc._agent_request(state, [])
            output = bc._rule_storyteller(state, state["pending_storyteller"])
            events = bc._agent_apply(state, request, output)
            self.assertTrue(events)
            steps += 1
        self.assertNotEqual(state["phase"], "storyteller")
        self.assertTrue(state["storyteller_log"])
        self.assertTrue(all(entry["source"] == "agent" for entry in state["storyteller_log"]))
        self.assertTrue(all(not entry["fallbacks"] for entry in state["storyteller_log"]))

    def test_invalid_choice_falls_back_to_the_rule_storyteller(self):
        state = BloodClocktowerGame.init_game({"storyteller": "agent", "seed": 5},
                                              players_for(7))
        request = bc._agent_request(state, [])
        decision_id = state["pending_storyteller"]["decisions"][0]["id"]
        bc._agent_apply(state, request, {"choices": {decision_id: "o999"}, "note": "bad"})
        entry = state["storyteller_log"][-1]
        self.assertEqual(entry["source"], "agent")
        self.assertEqual(entry["fallbacks"], [decision_id])
        self.assertEqual(len(state["setup"]["composition"]), 7)

    def test_removing_the_agent_hands_the_chair_to_the_rules(self):
        state = BloodClocktowerGame.init_game({"storyteller": "agent", "seed": 5},
                                              players_for(7))
        request = bc._agent_request(state, [])
        output = bc.STORYTELLER_ROLE.fallback(state, request)
        self.assertEqual(state["storyteller_mode"], "rules")
        bc._agent_apply(state, request, output)
        self.assertEqual(state["storyteller_log"][0]["source"], "fallback")
        self.assertNotEqual(state["phase"], "storyteller")

    def test_start_guard_requires_a_configured_agent(self):
        class Room:
            def __init__(self, enabled, config, mode):
                self.agent_enabled = enabled
                self.agent_config = config
                self.game_config = {"storyteller": mode}

        self.assertIsNone(bc._start_guard(Room(False, None, "rules"), "p0", {}, None))
        self.assertIsNotNone(bc._start_guard(Room(False, None, "agent"), "p0", {}, None))
        self.assertIsNone(bc._start_guard(Room(True, {"api_key": "x"}, "agent"), "p0", {}, None))
        self.assertIsNotNone(bc._start_guard(
            Room(False, None, "rules"), "p0", {"config": {"storyteller": "agent"}}, None))


class BotAndSaveTests(unittest.TestCase):
    def simulate(self, count, seed, max_steps=4000):
        players = players_for(count, bots=True)
        state = BloodClocktowerGame.init_game({"storyteller": "rules", "seed": seed}, players)
        steps = 0
        while not state["game_over"] and steps < max_steps:
            steps += 1
            if state["phase"] == "storyteller":
                pending = state["pending_storyteller"]
                bc._run_storyteller(state, pending["kind"], pending["decisions"])
                continue
            acted = False
            for pid in state["turn_order"]:
                if not BloodClocktowerGame.get_legal_actions(state, pid):
                    continue
                move = BloodClocktowerGame.bot_move(state, pid)
                if not move:
                    continue
                _, error = BloodClocktowerGame.apply_action(state, pid, move)
                if error:
                    raise AssertionError(error)
                acted = True
                break
            if acted:
                continue
            now = bc._now_ms() + 10 ** 7
            phase = state["phase"]
            if phase in ("night", "night_rk"):
                bc._resolve_night_timeout(state, now)
            elif phase == "day":
                if state.get("vote"):
                    bc._resolve_vote_timeout(state, now)
                else:
                    bc._resolve_day_timeout(state, now)
            elif phase in ("dawn_review", "dusk_review"):
                bc._resolve_review_timeout(state, now)
            else:
                raise AssertionError(phase)
        return state

    def test_all_bot_games_finish(self):
        for count, seed in ((5, 1), (7, 2), (9, 3), (12, 4)):
            state = self.simulate(count, seed)
            self.assertTrue(state["game_over"], (count, seed, state["phase"]))
            self.assertIn(state["winning_team"], ("good", "evil"))

    def test_serialize_round_trip(self):
        state = make_state(SEVEN)
        bc._begin_day(state)
        restored = BloodClocktowerGame.deserialize(BloodClocktowerGame.serialize(state))
        self.assertEqual(restored, state)

    def test_legal_actions_are_empty_after_game_over(self):
        state = make_state(SEVEN)
        bc._kill(state, "p0", "executed")
        bc._check_win(state, "day")
        self.assertEqual(BloodClocktowerGame.get_legal_actions(state, "p1"), [])


if __name__ == "__main__":
    unittest.main()
