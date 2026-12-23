"""Rules, privacy, Agent hooks and bot playtests for Mysterium (诡秘豪宅)."""

import copy
import json
import unittest
from pathlib import Path
from types import SimpleNamespace

from jsonschema import Draft7Validator

from game import get_game, mysterium as M
from game.server_hooks import get_server_hooks

ROOT = Path(__file__).resolve().parents[1]
PLACEHOLDER_WORDS = ("未核对", "占位", "placeholder", "todo", "tbd")


def seats(count, bots=False, first_bot=False):
    """Seat list. Bots are psychics only: seat 0 is the human ghost."""
    return [
        {
            "player_id": f"p{index}",
            "name": f"Player {index}",
            "seat": index,
            "is_bot": bool(bots) and (bool(first_bot) or index > 0),
        }
        for index in range(count)
    ]


def apply(state, player_id, action):
    events, error = M.MysteriumGame.apply_action(state, player_id, action)
    return events, error


def must_apply(state, player_id, action):
    events, error = apply(state, player_id, action)
    if error is not None:
        raise AssertionError(f"{action} failed: {error}")
    return events


def new_game(mode="human", difficulty="easy", count=3, seed=7, bots=True):
    return M.MysteriumGame.init_game(
        {"ghost_mode": mode, "difficulty": difficulty, "seed": seed}, seats(count, bots=bots)
    )


def drive_ghost(state):
    """Rule-based ghost used by the playtests."""
    ghost = state["ghost"]
    crow = M._auto_crow_cards(state)
    if crow:
        must_apply(state, ghost, {"type": "discard", "cards": crow})
        return
    if state["stage"] == "ghost":
        todo = next(pid for pid in state["pending"] if pid not in state["projected"])
        cards = M._auto_ghost_plan(state).get(todo) or state["hand"][:1]
        must_apply(state, ghost, {"type": "project", "psychic": todo, "cards": cards})
    elif state["stage"] == "culprit":
        must_apply(state, ghost, {"type": "culprit", **M._auto_culprit_plan(state)})
    else:
        legal = M.MysteriumGame.get_legal_actions(state, ghost)
        if legal:
            must_apply(state, ghost, {"type": legal[0]})


def play_out(state, max_steps=4000):
    steps = 0
    while not state["game_over"] and steps < max_steps:
        steps += 1
        if state["ghost_mode"] == "agent":
            request = M._agent_request(state, None)
            if request is not None:
                M._agent_apply(state, request, M.GHOST_ROLE.fallback(state, request))
                continue
        moved = False
        for pid in state["turn_order"]:
            if pid == state["ghost"]:
                continue
            action = M.MysteriumGame.bot_move(state, pid)
            if action is None:
                continue
            must_apply(state, pid, action)
            moved = True
            break
        if moved:
            continue
        legal = M.MysteriumGame.get_legal_actions(state, state["ghost"])
        if not legal:
            raise AssertionError(f"stalled at {state['stage']} round {state['round']}")
        drive_ghost(state)
    return state


def finish_phase_one(state):
    for pid in state["psychic_order"]:
        psychic = state["psychics"][pid]
        for category in M.CATEGORIES:
            psychic["solved"][category] = state["assignments"][pid][category]
        psychic["stage_index"] = M.FINISHED
        psychic["finished_round"] = 5
    M._start_phase2(state)
    return state


class AssetTests(unittest.TestCase):
    def test_clue_deck_is_complete_and_bilingual(self):
        self.assertEqual(len(M.CLUES), 54)
        for category in M.CATEGORIES:
            self.assertEqual(len(M.CLUES_BY_CATEGORY[category]), 18)
        for card in M.CLUES.values():
            self.assertTrue(card["name"]["zh"] and card["name"]["en"])
            self.assertTrue(card["emoji"])
            self.assertGreaterEqual(len(card["keywords"]), 4)
            blob = (card["name"]["zh"] + card["name"]["en"]).lower()
            for word in PLACEHOLDER_WORDS:
                self.assertNotIn(word, blob, card["id"])

    def test_vision_deck_has_one_art_file_per_card(self):
        self.assertEqual(len(M.VISIONS), 60)
        self.assertEqual(len(set(M.VISION_IDS)), 60)
        for card in M.VISIONS.values():
            path = M.VISION_DIR / card["file"]
            self.assertTrue(path.is_file(), path)
            self.assertGreater(path.stat().st_size, 10000, path)
            self.assertTrue(card["caption"]["zh"] and card["caption"]["en"])
            self.assertGreaterEqual(len(card["tags"]), 3)

    def test_game_is_registered_with_agent_support(self):
        definition = get_game("mysterum")
        self.assertIsNotNone(definition)
        self.assertEqual(definition.name_zh, "诡秘豪宅")
        hooks = get_server_hooks(definition)
        self.assertEqual([role.name for role in hooks.agent_roles], ["ghost"])
        self.assertFalse(hooks.agent_roles[0].required)
        self.assertTrue(hooks.blocks_save_download and hooks.blocks_room_load)
        self.assertTrue(hooks.hide_config_seed)


class SetupTests(unittest.TestCase):
    def test_human_ghost_sits_in_the_first_seat(self):
        state = new_game("human", "easy", 3)
        self.assertEqual(state["ghost"], "p0")
        self.assertEqual(state["psychic_order"], ["p1", "p2"])
        self.assertEqual(state["stage"], "ghost")
        self.assertEqual(state["round"], 1)
        self.assertEqual(len(state["hand"]), M.HAND_SIZE)

    def test_human_mode_needs_three_seats_and_a_human_ghost(self):
        with self.assertRaises(ValueError):
            M.MysteriumGame.init_game({"ghost_mode": "human"}, seats(2))
        with self.assertRaises(ValueError):
            M.MysteriumGame.init_game({"ghost_mode": "human"}, seats(3, bots=True, first_bot=True))
        with self.assertRaises(ValueError):
            M.MysteriumGame.init_game({"ghost_mode": "human"}, seats(8))

    def test_agent_mode_takes_over_the_ghost_chair(self):
        state = M.MysteriumGame.init_game(
            {"ghost_mode": "agent", "difficulty": "easy", "seed": 3}, seats(2)
        )
        self.assertEqual(state["ghost"], M.AGENT_GHOST_ID)
        self.assertNotIn(M.AGENT_GHOST_ID, state["players"])
        self.assertEqual(state["psychic_order"], ["p0", "p1"])
        with self.assertRaises(ValueError):
            M.MysteriumGame.init_game({"ghost_mode": "agent"}, seats(7))
        with self.assertRaises(ValueError):
            M.MysteriumGame.init_game({"ghost_mode": "agent"}, seats(2, bots=True, first_bot=True))

    def test_table_size_follows_difficulty_and_psychic_count(self):
        easy_two = new_game("human", "easy", 3)
        hard_six = new_game("human", "hard", 7)
        for category in M.CATEGORIES:
            self.assertEqual(len(easy_two["table"][category]), 5)
            self.assertEqual(len(hard_six["table"][category]), 9)

    def test_clairvoyancy_tokens_follow_the_psychic_count(self):
        self.assertEqual(new_game("human", "easy", 3)["tokens_per_psychic"], 0)
        self.assertEqual(new_game("human", "easy", 4)["tokens_per_psychic"], 4)
        self.assertEqual(new_game("human", "easy", 6)["tokens_per_psychic"], 6)
        agent = M.MysteriumGame.init_game({"ghost_mode": "agent", "seed": 3}, seats(3))
        self.assertEqual(agent["tokens_per_psychic"], 4)

    def test_assignments_are_on_the_table_and_unique(self):
        state = new_game("human", "normal", 5)
        for category in M.CATEGORIES:
            chosen = [state["assignments"][pid][category] for pid in state["psychic_order"]]
            self.assertEqual(len(set(chosen)), len(chosen))
            self.assertTrue(set(chosen) <= set(state["table"][category]))

    def test_invalid_config_is_rejected(self):
        with self.assertRaises(ValueError):
            M.MysteriumGame.init_game({"ghost_mode": "alien"}, seats(3))
        with self.assertRaises(ValueError):
            M.MysteriumGame.init_game({"difficulty": "impossible"}, seats(3))


class PrivacyTests(unittest.TestCase):
    def test_psychics_never_see_the_ghost_secrets(self):
        state = new_game("human", "easy", 3)
        view = M.MysteriumGame.get_public_view(state, "p1")
        self.assertIsNone(view["ghost_view"])
        self.assertNotIn("assignments", view)
        self.assertIsNone(view["phase2"])
        for card in view["clues"].values():
            self.assertNotIn("keywords", card)
        for psychic in view["psychics"]:
            self.assertEqual(psychic["visions"], [])
        self.assertTrue(json.dumps(view))

    def test_ghost_sees_hand_and_assignments(self):
        state = new_game("human", "easy", 3)
        view = M.MysteriumGame.get_public_view(state, "p0")
        self.assertEqual(view["ghost_view"]["hand"], state["hand"])
        self.assertEqual(view["ghost_view"]["assignments"], state["assignments"])

    def test_other_psychics_cards_stay_hidden(self):
        state = new_game("human", "easy", 3)
        view = M.MysteriumGame.get_public_view(state, "p1")
        self.assertNotIn(state["assignments"]["p2"]["suspect"], json.dumps(view["psychics"]))

    def test_culprit_and_votes_are_hidden_until_the_tally(self):
        state = finish_phase_one(new_game("human", "easy", 4))
        ghost = state["ghost"]
        must_apply(state, ghost, {"type": "culprit", "group": 1, "cards": state["hand"][:3]})
        psychic_view = M.MysteriumGame.get_public_view(state, "p1")
        self.assertIsNone(psychic_view["phase2"]["culprit"])
        self.assertEqual(psychic_view["phase2"]["votes"], {})
        ghost_view = M.MysteriumGame.get_public_view(state, ghost)
        self.assertEqual(ghost_view["phase2"]["culprit"], 1)
        play_out_remaining_votes(state)
        final = M.MysteriumGame.get_public_view(state, "p1")
        self.assertEqual(final["phase2"]["culprit"], 1)
        self.assertEqual(len(final["phase2"]["votes"]), len(state["psychic_order"]))

    def test_serialize_round_trip_keeps_the_state(self):
        state = new_game("human", "easy", 3)
        restored = M.MysteriumGame.deserialize(M.MysteriumGame.serialize(state))
        self.assertEqual(restored, state)
        self.assertIsNot(restored, state)


def play_out_remaining_votes(state):
    for pid in list(state["psychic_order"]):
        legal = M.MysteriumGame.get_legal_actions(state, pid)
        if "vote" in legal:
            group = M.MysteriumGame.bot_move(state, pid)["group"]
            must_apply(state, pid, {"type": "vote", "group": group})


class PhaseOneTests(unittest.TestCase):
    def setUp(self):
        self.state = new_game("human", "easy", 3, seed=11)
        self.ghost = self.state["ghost"]

    def send_all(self, cards_each=1):
        for pid in list(self.state["pending"]):
            cards = self.state["hand"][:cards_each]
            must_apply(self.state, self.ghost, {"type": "project", "psychic": pid, "cards": cards})

    def test_projection_rules(self):
        self.send_all()
        self.assertEqual(self.state["stage"], "guessing")
        _, error = apply(self.state, self.ghost, {"type": "project", "psychic": "p1", "cards": self.state["hand"][:1]})
        self.assertIsNotNone(error)
        self.state["stage"] = "ghost"
        self.state["projected"] = []
        _, error = apply(self.state, self.ghost, {"type": "project", "psychic": "p1", "cards": []})
        self.assertIsNotNone(error)
        _, error = apply(self.state, self.ghost, {"type": "project", "psychic": "p1", "cards": ["not-a-card"]})
        self.assertIsNotNone(error)

    def test_empty_hand_is_topped_up_between_psychics(self):
        self.state["hand"] = self.state["hand"][:1]
        must_apply(self.state, self.ghost, {"type": "project", "psychic": "p1", "cards": self.state["hand"][:1]})
        self.assertEqual(self.state["stage"], "ghost")
        self.assertEqual(len(self.state["hand"]), M.HAND_SIZE)
        must_apply(self.state, self.ghost, {"type": "project", "psychic": "p2", "cards": self.state["hand"][:1]})
        self.assertEqual(self.state["stage"], "guessing")

    def test_exhausted_deck_lets_the_psychics_guess(self):
        self.state["deck"] = []
        self.state["discard"] = []
        self.state["hand"] = []
        M._start_round(self.state)
        self.assertEqual(self.state["stage"], "guessing")

    def test_correct_guess_advances_and_clears_visions(self):
        self.send_all()
        target = self.state["assignments"]["p1"]["suspect"]
        must_apply(self.state, "p1", {"type": "guess", "card": target})
        must_apply(self.state, "p1", {"type": "lock"})
        wrong = next(card for card in self.state["table"]["suspect"] if card != self.state["assignments"]["p2"]["suspect"])
        must_apply(self.state, "p2", {"type": "guess", "card": wrong})
        must_apply(self.state, "p2", {"type": "lock"})
        self.assertEqual(self.state["stage"], "round_end")
        self.assertEqual(self.state["psychics"]["p1"]["stage_index"], 1)
        self.assertEqual(self.state["psychics"]["p1"]["visions"], [])
        self.assertEqual(self.state["psychics"]["p2"]["stage_index"], 0)
        self.assertTrue(self.state["psychics"]["p2"]["visions"])

    def test_guess_must_match_the_current_category(self):
        self.send_all()
        _, error = apply(self.state, "p1", {"type": "guess", "card": self.state["table"]["location"][0]})
        self.assertIsNotNone(error)

    def test_round_end_waits_for_every_seat(self):
        self.send_all()
        for pid in ("p1", "p2"):
            must_apply(self.state, pid, {"type": "guess", "card": self.state["assignments"][pid]["suspect"]})
            must_apply(self.state, pid, {"type": "lock"})
        must_apply(self.state, "p1", {"type": "next_round"})
        self.assertEqual(self.state["round"], 1)
        must_apply(self.state, "p2", {"type": "next_round"})
        must_apply(self.state, self.ghost, {"type": "next_round"})
        self.assertEqual(self.state["round"], 2)
        self.assertEqual(self.state["stage"], "ghost")

    def test_crow_limits_follow_difficulty(self):
        self.assertEqual(self.state["crow_mode"], "round")
        must_apply(self.state, self.ghost, {"type": "discard", "cards": self.state["hand"][:3]})
        self.assertEqual(len(self.state["hand"]), M.HAND_SIZE)
        _, error = apply(self.state, self.ghost, {"type": "discard", "cards": self.state["hand"][:1]})
        self.assertIsNotNone(error)
        normal = new_game("human", "normal", 3)
        for _ in range(3):
            must_apply(normal, normal["ghost"], {"type": "discard", "cards": normal["hand"][:2]})
        _, error = apply(normal, normal["ghost"], {"type": "discard", "cards": normal["hand"][:1]})
        self.assertIsNotNone(error)

    def test_time_up_loses_the_game(self):
        state = new_game("human", "easy", 3, seed=21)
        for _ in range(M.MAX_ROUNDS):
            for pid in list(state["pending"]):
                must_apply(state, state["ghost"], {"type": "project", "psychic": pid, "cards": state["hand"][:1]})
            for pid in list(state["pending"]):
                category = M._current_category(state["psychics"][pid])
                wrong = next(card for card in state["table"][category]
                             if card != state["assignments"][pid][category])
                must_apply(state, pid, {"type": "guess", "card": wrong})
                must_apply(state, pid, {"type": "lock"})
            if state["stage"] == "round_end":
                for pid in state["turn_order"]:
                    must_apply(state, pid, {"type": "next_round"})
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["result"]["reason"], "time_up")
        self.assertFalse(state["result"]["win"])


class TokenTests(unittest.TestCase):
    def setUp(self):
        self.state = new_game("human", "easy", 4, seed=13)
        self.ghost = self.state["ghost"]
        for pid in list(self.state["pending"]):
            must_apply(self.state, self.ghost, {"type": "project", "psychic": pid, "cards": self.state["hand"][:1]})
        for pid in self.state["psychic_order"]:
            must_apply(self.state, pid, {"type": "guess", "card": self.state["assignments"][pid]["suspect"]})

    def test_token_placement_rules(self):
        _, error = apply(self.state, "p1", {"type": "token", "target": "p1", "agree": True})
        self.assertIsNotNone(error)
        must_apply(self.state, "p1", {"type": "token", "target": "p2", "agree": True})
        must_apply(self.state, "p1", {"type": "token", "target": "p2", "agree": False})
        self.assertEqual(self.state["psychics"]["p1"]["tokens"], {"p2": False})
        must_apply(self.state, "p1", {"type": "untoken", "target": "p2"})
        self.assertEqual(self.state["psychics"]["p1"]["tokens"], {})

    def test_correct_prediction_scores_and_wrong_one_does_not(self):
        wrong = next(card for card in self.state["table"]["suspect"]
                     if card != self.state["assignments"]["p3"]["suspect"])
        must_apply(self.state, "p3", {"type": "guess", "card": wrong})
        must_apply(self.state, "p1", {"type": "token", "target": "p2", "agree": True})
        must_apply(self.state, "p1", {"type": "token", "target": "p3", "agree": False})
        for pid in self.state["psychic_order"]:
            must_apply(self.state, pid, {"type": "lock"})
        self.assertEqual(self.state["stage"], "tokens")
        for pid in self.state["psychic_order"]:
            must_apply(self.state, pid, {"type": "lock_tokens"})
        self.assertEqual(self.state["stage"], "round_end")
        rows = self.state["round_result"]["tokens"]
        self.assertEqual(len(rows), 2)
        self.assertTrue(all(row["scored"] for row in rows))
        self.assertEqual(self.state["psychics"]["p1"]["level"], 2)
        self.assertEqual(self.state["psychics"]["p1"]["tokens_used"], 2)

    def test_tokens_come_back_at_hour_four(self):
        state = self.state
        state["psychics"]["p1"]["tokens_used"] = state["psychics"]["p1"]["tokens_total"]
        state["round"] = M.TOKEN_REFRESH_ROUND
        M._start_round(state)
        self.assertEqual(state["psychics"]["p1"]["tokens_used"], 0)


class PhaseTwoTests(unittest.TestCase):
    def test_small_games_get_decoy_groups(self):
        state = finish_phase_one(new_game("human", "easy", 3))
        self.assertEqual(len(state["phase2"]["groups"]), 4)
        self.assertEqual(sum(1 for g in state["phase2"]["groups"] if g["owner"] is None), 2)

    def test_culprit_needs_three_cards(self):
        state = finish_phase_one(new_game("human", "easy", 4))
        _, error = apply(state, state["ghost"], {"type": "culprit", "group": 1, "cards": state["hand"][:2]})
        self.assertIsNotNone(error)
        _, error = apply(state, state["ghost"], {"type": "culprit", "group": 99, "cards": state["hand"][:3]})
        self.assertIsNotNone(error)

    def test_votes_run_in_clairvoyancy_bands(self):
        state = finish_phase_one(new_game("human", "easy", 4))
        for pid, level in (("p1", 2), ("p2", 5), ("p3", 8)):
            state["psychics"][pid]["level"] = level
        must_apply(state, state["ghost"], {"type": "culprit", "group": 2, "cards": state["hand"][:3]})
        self.assertEqual(state["phase2"]["revealed"], 1)
        self.assertEqual(state["phase2"]["band"], 1)
        self.assertNotIn("vote", M.MysteriumGame.get_legal_actions(state, "p3"))
        must_apply(state, "p1", {"type": "vote", "group": 2})
        self.assertEqual(state["phase2"]["revealed"], 2)
        must_apply(state, "p2", {"type": "vote", "group": 2})
        self.assertEqual(state["phase2"]["revealed"], 3)
        must_apply(state, "p3", {"type": "vote", "group": 1})
        self.assertEqual(state["stage"], "final_review")
        self.assertEqual(state["phase2"]["tallied"]["accused"], 2)
        self.assertTrue(state["result"]["win"])

    def test_tie_is_broken_by_the_highest_level_voter(self):
        state = finish_phase_one(new_game("human", "easy", 3))
        state["psychics"]["p1"]["level"] = 3
        state["psychics"]["p2"]["level"] = 7
        must_apply(state, state["ghost"], {"type": "culprit", "group": 1, "cards": state["hand"][:3]})
        must_apply(state, "p1", {"type": "vote", "group": 1})
        must_apply(state, "p2", {"type": "vote", "group": 2})
        self.assertEqual(state["phase2"]["tallied"]["accused"], 2)
        self.assertEqual(state["phase2"]["tallied"]["tie_break"], "p2")
        self.assertFalse(state["result"]["win"])


class AgentHookTests(unittest.TestCase):
    def agent_state(self, count=3, seed=17):
        return M.MysteriumGame.init_game(
            {"ghost_mode": "agent", "difficulty": "easy", "seed": seed}, seats(count)
        )

    def test_request_carries_hand_slots_targets_and_images(self):
        state = self.agent_state()
        request = M._agent_request(state, None)
        self.assertIsNotNone(request)
        self.assertEqual(request.role, "ghost")
        self.assertEqual(request.context["task"], "visions")
        self.assertEqual(len(request.context["hand"]), M.HAND_SIZE)
        self.assertEqual(len(request.images), M.HAND_SIZE)
        self.assertTrue(all(image.data_url.startswith("data:image/jpeg") for image in request.images))
        for entry in request.context["psychics"]:
            self.assertIn("target", entry)
            self.assertIn("keywords", entry["target"])

    def test_apply_maps_slots_and_redraws_against_the_shown_hand(self):
        state = self.agent_state(count=2)
        request = M._agent_request(state, None)
        shown = list(state["hand"])
        output = {
            "discard": [1, 2],
            "visions": [
                {"psychic": "p0", "cards": [3]},
                {"psychic": "p1", "cards": [4, 5]},
            ],
        }
        events = M._agent_apply(state, request, output)
        self.assertEqual(state["stage"], "guessing")
        self.assertEqual(state["psychics"]["p0"]["visions"], [shown[2]])
        self.assertEqual(state["psychics"]["p1"]["visions"], [shown[3], shown[4]])
        self.assertTrue(any(event["type"].endswith("discard") for event in events))

    def test_invalid_output_falls_back_to_the_rule_based_ghost(self):
        state = self.agent_state(count=2)
        request = M._agent_request(state, None)
        M._agent_apply(state, request, {"visions": [{"psychic": "nobody", "cards": [99]}]})
        self.assertEqual(state["stage"], "guessing")
        for pid in state["pending"]:
            self.assertTrue(state["psychics"][pid]["visions"])

    def test_stale_decisions_are_ignored(self):
        state = self.agent_state(count=2)
        request = M._agent_request(state, None)
        state["agent_seq"] += 1
        self.assertEqual(M._agent_apply(state, request, {"visions": []}), [])
        self.assertEqual(state["stage"], "ghost")

    def test_fallback_output_matches_the_agent_schema(self):
        state = self.agent_state(count=2)
        request = M._agent_request(state, None)
        validator = Draft7Validator(M.GHOST_ROLE.schema)
        output = M.GHOST_ROLE.fallback(state, request)
        self.assertIsInstance(output, dict)
        self.assertTrue(validator.is_valid(output), output)
        for entry in output.get("visions", []):
            self.assertTrue(1 <= len(entry["cards"]) <= M.MAX_VISION_CARDS)
        for pid in state["pending"]:
            state["psychics"][pid]["stage_index"] = M.FINISHED
            for category in M.CATEGORIES:
                state["psychics"][pid]["solved"][category] = state["assignments"][pid][category]
        M._start_phase2(state)
        request = M._agent_request(state, None)
        output = M.GHOST_ROLE.fallback(state, request)
        self.assertTrue(validator.is_valid(output), output)
        if "culprit" in output:
            self.assertEqual(len(output["shared"]), 3)

    def test_start_guard_and_minimum_players(self):
        room = SimpleNamespace(
            players=[SimpleNamespace(is_bot=False), SimpleNamespace(is_bot=False)],
            game_config={"ghost_mode": "agent"},
            agent_enabled=False,
            agent_config=None,
        )
        self.assertIsNotNone(M._start_guard(room, "p0", {}, None))
        room.agent_enabled = True
        room.agent_config = object()
        self.assertIsNone(M._start_guard(room, "p0", {}, None))
        room.players = [SimpleNamespace(is_bot=False) for _ in range(7)]
        self.assertIsNotNone(M._start_guard(room, "p0", {}, None))
        self.assertEqual(M._room_min_players(room, None), M.MIN_PLAYERS)
        self.assertEqual(M._start_min_players(room, {"ghost_mode": "agent"}, None), M.MIN_PLAYERS)
        self.assertEqual(M._start_min_players(room, {"ghost_mode": "human"}, None), 3)

    def test_lobby_gate_follows_the_room_agent_before_the_mode_is_recorded(self):
        room = SimpleNamespace(
            players=[SimpleNamespace(is_bot=False), SimpleNamespace(is_bot=True)],
            game_config={},  # the lobby sends ghost_mode only with room:start
            agent_enabled=False,
            agent_config=None,
        )
        self.assertEqual(M._room_min_players(room, None), 3)
        room.agent_enabled = True
        self.assertEqual(M._room_min_players(room, None), 3)
        room.agent_config = object()
        self.assertEqual(M._room_min_players(room, None), M.MIN_PLAYERS)
        room.game_config = {"ghost_mode": "human"}
        self.assertEqual(M._room_min_players(room, None), M.MIN_PLAYERS)

    def test_agent_playthrough_reaches_game_over(self):
        state = play_out(self.agent_state(count=2, seed=5))
        self.assertTrue(state["game_over"])
        self.assertIn(state["result"]["reason"], ("culprit", "wrong_culprit", "time_up"))


class BotPlaytestTests(unittest.TestCase):
    def test_bot_table_reaches_phase_two_and_wins(self):
        phase2 = wins = 0
        for seed in range(1, 9):
            state = play_out(new_game("human", "easy", 3, seed=seed))
            self.assertTrue(state["game_over"], seed)
            if state["result"]["reason"] == "time_up":
                continue
            phase2 += 1
            self.assertEqual(state["phase"], 2)
            self.assertIsNotNone(state["phase2"]["tallied"])
            wins += bool(state["result"]["win"])
        self.assertGreaterEqual(phase2, 3)
        self.assertGreaterEqual(wins, 3)

    def test_state_survives_a_bot_only_table_with_tokens(self):
        state = play_out(new_game("human", "normal", 5, seed=4))
        self.assertTrue(state["game_over"])
        json.dumps(M.MysteriumGame.get_public_view(state, "p1"))


if __name__ == "__main__":
    unittest.main()
