"""Rules tests for Embalming Girl (冷たい彼女が目覚める前に)."""

import copy
import random
import unittest

from game.embalming_girl import (
    CARD_COUNT,
    EmbalmingGirlGame,
    GAME_ID,
    HAND_SIZE,
    KINDS,
    MAX_PLAYERS,
    MIN_PLAYERS,
    MP,
    PRIORITY,
    TARGET_BASE,
    THREE_PLAYER_REMOVALS,
    WIN_RULE,
    _build_deck,
    _score_game,
)


def _players(count):
    return [{"player_id": f"p{index}", "name": f"Player {index}", "seat": index, "is_bot": False}
            for index in range(1, count + 1)]


def _fresh(pids):
    deck = [f"{kind}_{index + 1}" for kind in KINDS for index in range(CARD_COUNT[kind])]
    return {
        "game_id": GAME_ID, "version": 1, "config": {},
        "turn_order": list(pids),
        "player_meta": {pid: {"player_id": pid, "name": pid, "seat": index, "is_bot": False}
                        for index, pid in enumerate(pids)},
        "players": {pid: {"hand": [], "used": [], "finished": False, "notes": []} for pid in pids},
        "cards": {card_id: {"id": card_id, "kind": card_id.rsplit("_", 1)[0], "concealed": False}
                  for card_id in deck},
        "harmony": [], "suspicion": {pid: [] for pid in pids}, "infected": {},
        "active": pids[0], "start_player": pids[0], "round": 1, "turn": 0,
        "target": TARGET_BASE - len(pids), "pending": None, "phase": "play", "result": None,
        "winner": [], "win_reason": None, "ready": [], "revision": 0, "review_revision": None,
        "log": [], "game_over": False,
    }


def _table(pids, hands, harmony=(), suspicion=None, used=None):
    state = _fresh(pids)
    for pid, cards in hands.items():
        state["players"][pid]["hand"] = list(cards)
        state["players"][pid]["finished"] = len(cards) <= 1
    state["harmony"] = [{"card": card_id, "by": pids[-1], "known": False} for card_id in harmony]
    state["suspicion"] = {
        pid: [{"card": card_id, "by": pids[-1], "known": False} for card_id in (suspicion or {}).get(pid, [])]
        for pid in pids
    }
    for pid, cards in (used or {}).items():
        state["players"][pid]["used"] = list(cards)
    return state


def _play(state, pid, card, mode, target=None):
    action = {"type": "play", "revision": state["revision"], "card": card, "mode": mode}
    if target is not None:
        action["target"] = target
    events, error = EmbalmingGirlGame.apply_action(state, pid, action)
    assert error is None, error
    return events


def _respond(state, pid, **fields):
    action = {"type": "respond", "revision": state["revision"],
              "pending": state["pending"]["type"], **fields}
    events, error = EmbalmingGirlGame.apply_action(state, pid, action)
    assert error is None, error
    return events


def _final_state(hands, harmony=(), suspicion=None):
    state = _table(list(hands), hands, harmony, suspicion)
    _score_game(state)
    return state


class DeckTests(unittest.TestCase):
    def test_deck_size_and_removals(self):
        self.assertEqual(len(_build_deck(5)), 25)
        self.assertEqual(len(_build_deck(4)), 24)
        self.assertEqual(len(_build_deck(6)), 24)
        self.assertEqual(len(_build_deck(3)), 18)

    def test_three_players_remove_one_of_each_listed_kind(self):
        counts = {}
        for card_id in _build_deck(3):
            kind = card_id.rsplit("_", 1)[0]
            counts[kind] = counts.get(kind, 0) + 1
        for kind in THREE_PLAYER_REMOVALS:
            self.assertEqual(counts.get(kind, 0), CARD_COUNT[kind] - 1, kind)
        for kind in ("president", "criminal", "alien", "infected", "class_committee", "health"):
            self.assertEqual(counts[kind], CARD_COUNT[kind], kind)

    def test_card_data_matches_the_confirmed_reference(self):
        self.assertEqual(sum(CARD_COUNT.values()), 25)
        self.assertEqual(MP["president"], 3)
        self.assertEqual(MP["alien"], -1)
        self.assertEqual(PRIORITY["alien"], 1)
        self.assertEqual(PRIORITY["infected"], 2)
        self.assertEqual(PRIORITY["criminal"], 3)
        self.assertEqual(PRIORITY["accomplice"], 3)
        self.assertEqual(PRIORITY["homecoming"], 5)
        for kind in ("president", "class_committee", "talent", "discipline", "health",
                     "lady", "library", "newspaper"):
            self.assertEqual(PRIORITY[kind], 4, kind)

    def test_setup_for_every_player_count(self):
        for count in range(MIN_PLAYERS, MAX_PLAYERS + 1):
            random.seed(count)
            state = EmbalmingGirlGame.init_game({}, _players(count))
            self.assertEqual(state["target"], TARGET_BASE - count)
            self.assertEqual(len(state["cards"]), HAND_SIZE[count] * count)
            for pid in state["turn_order"]:
                self.assertEqual(len(state["players"][pid]["hand"]), HAND_SIZE[count])
                self.assertFalse(state["players"][pid]["finished"])
            president = [pid for pid in state["turn_order"]
                         if "president" in [state["cards"][c]["kind"] for c in state["players"][pid]["hand"]]]
            self.assertEqual(president, [state["start_player"]])
            self.assertEqual(state["active"], state["start_player"])
            self.assertEqual(state["pending"], None)


class TurnTests(unittest.TestCase):
    def test_embalm_and_suspect_moves(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["library_1", "lady_1", "president_1"],
            "p2": ["library_2", "lady_2", "talent_1"],
            "p3": ["library_3", "lady_3", "talent_2"],
        })
        _play(state, "p1", "library_1", "embalm")
        self.assertEqual([e["card"] for e in state["harmony"]], ["library_1"])
        self.assertTrue(state["cards"]["library_1"]["concealed"])
        self.assertEqual(state["active"], "p2")
        _play(state, "p2", "lady_2", "suspect", target="p3")
        self.assertEqual([e["card"] for e in state["suspicion"]["p3"]], ["lady_2"])
        self.assertEqual(state["active"], "p3")

    def test_cannot_suspect_yourself(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["library_1", "lady_1"], "p2": ["library_2", "lady_2"], "p3": ["library_3", "lady_3"],
        })
        events, error = EmbalmingGirlGame.apply_action(state, "p1", {
            "type": "play", "revision": state["revision"], "card": "library_1",
            "mode": "suspect", "target": "p1",
        })
        self.assertIsNotNone(error)
        self.assertIn("library_1", state["players"]["p1"]["hand"])

    def test_criminal_cannot_be_used(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["criminal_1", "lady_1"], "p2": ["library_2", "lady_2"], "p3": ["library_3", "lady_3"],
        })
        for mode in ("embalm", "suspect", "skill"):
            action = {"type": "play", "revision": state["revision"], "card": "criminal_1", "mode": mode}
            if mode == "suspect":
                action["target"] = "p2"
            _, error = EmbalmingGirlGame.apply_action(state, "p1", action)
            self.assertIsNotNone(error, mode)
        self.assertIn("criminal_1", state["players"]["p1"]["hand"])
        view = EmbalmingGirlGame.get_public_view(state, "p1")
        self.assertNotIn("criminal_1", view["playable"])

    def test_concealed_criminal_cannot_be_used_either(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["criminal_1", "lady_1"], "p2": ["library_2", "lady_2"], "p3": ["library_3", "lady_3"],
        })
        state["cards"]["criminal_1"]["concealed"] = True
        view = EmbalmingGirlGame.get_public_view(state, "p1")
        card = [row for row in view["your_hand"] if row["id"] == "criminal_1"][0]
        self.assertTrue(card["concealed"])
        self.assertIsNone(card["kind"])
        self.assertEqual(card["modes"], [])
        self.assertEqual(view["playable"], ["lady_1"])
        for mode in ("embalm", "suspect"):
            action = {"type": "play", "revision": state["revision"], "card": "criminal_1", "mode": mode}
            if mode == "suspect":
                action["target"] = "p2"
            _, error = EmbalmingGirlGame.apply_action(state, "p1", action)
            self.assertIsNotNone(error, mode)
        self.assertIn("criminal_1", state["players"]["p1"]["hand"])

    def test_playing_the_last_but_one_card_finishes_the_player(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["library_1", "lady_1"], "p2": ["library_2", "lady_2"], "p3": ["library_3", "lady_3"],
        })
        _play(state, "p1", "library_1", "embalm")
        self.assertTrue(state["players"]["p1"]["finished"])
        _play(state, "p2", "library_2", "embalm")
        self.assertTrue(state["players"]["p2"]["finished"])
        self.assertEqual(state["active"], "p3")
        _play(state, "p3", "library_3", "embalm")
        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])
        self.assertIsNotNone(state["result"])

    def test_stale_revision_is_rejected(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["library_1", "lady_1", "lady_2"], "p2": ["library_2", "lady_3"], "p3": ["library_3", "talent_1"],
        })
        _, error = EmbalmingGirlGame.apply_action(state, "p1", {
            "type": "play", "revision": state["revision"] + 3, "card": "library_1", "mode": "embalm",
        })
        self.assertIsNotNone(error)

    def test_invalid_schema_is_rejected(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["library_1", "lady_1"], "p2": ["library_2", "lady_2"], "p3": ["library_3", "lady_3"],
        })
        _, error = EmbalmingGirlGame.apply_action(state, "p1", {
            "type": "play", "revision": state["revision"], "card": "library_1", "mode": "embalm", "extra": 1,
        })
        self.assertIsNotNone(error)


class SkillTests(unittest.TestCase):
    def test_library_note_lists_the_pile_in_order(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["library_1", "lady_1", "lady_2"],
            "p2": ["president_1", "lady_3"],
            "p3": ["talent_1", "talent_2"],
        }, harmony=["homecoming_1", "discipline_1"])
        _play(state, "p1", "library_1", "skill")
        notes = state["players"]["p1"]["notes"]
        self.assertEqual(notes[-1]["type"], "library")
        self.assertEqual(notes[-1]["cards"], ["homecoming", "discipline"])
        self.assertEqual(state["players"]["p2"]["notes"], [])
        self.assertEqual(state["players"]["p1"]["used"], ["library_1"])

    def test_discipline_note_shows_the_target_hand(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["discipline_1", "lady_1", "lady_2"],
            "p2": ["president_1", "criminal_1"],
            "p3": ["talent_1", "talent_2"],
        })
        _play(state, "p1", "discipline_1", "skill", target="p2")
        note = state["players"]["p1"]["notes"][-1]
        self.assertEqual(note["type"], "discipline")
        self.assertEqual(note["target"], "p2")
        self.assertEqual(note["cards"], ["president", "criminal"])

    def test_discipline_can_target_a_finished_player(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["discipline_1", "lady_1"],
            "p2": ["president_1"],
            "p3": ["talent_1", "talent_2"],
        })
        _play(state, "p1", "discipline_1", "skill", target="p2")
        self.assertEqual(state["players"]["p1"]["notes"][-1]["cards"], ["president"])

    def test_lady_draws_then_gives_face_down(self):
        random.seed(7)
        state = _table(["p1", "p2", "p3"], {
            "p1": ["lady_1", "library_1", "library_2"],
            "p2": ["president_1", "talent_1", "discipline_1"],
            "p3": ["health_1", "health_2", "newspaper_1"],
        })
        _play(state, "p1", "lady_1", "skill", target="p2")
        self.assertEqual(state["pending"]["type"], "lady_give")
        self.assertEqual(len(state["players"]["p1"]["hand"]), 3)
        self.assertEqual(len(state["players"]["p2"]["hand"]), 2)
        self.assertFalse(any(state["cards"][c]["concealed"] for c in state["players"]["p1"]["hand"]))
        _respond(state, "p1", card="library_1")
        self.assertIn("library_1", state["players"]["p2"]["hand"])
        self.assertTrue(state["cards"]["library_1"]["concealed"])
        self.assertEqual(len(state["players"]["p1"]["hand"]), 2)
        view = EmbalmingGirlGame.get_public_view(state, "p2")
        blind = [card for card in view["your_hand"] if card["id"] == "library_1"][0]
        self.assertTrue(blind["concealed"])
        self.assertIsNone(blind["kind"])
        self.assertEqual(blind["modes"], ["embalm", "suspect"])

    def test_lady_is_skipped_when_nobody_has_more_than_one_card(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["lady_1", "library_1"], "p2": ["president_1"], "p3": ["talent_1"],
        })
        _play(state, "p1", "lady_1", "skill")
        self.assertEqual(state["pending"], None)
        self.assertEqual(state["players"]["p1"]["hand"], ["library_1"])

    def test_class_committee_swaps_face_down_cards(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["class_committee_1", "lady_1", "library_1"],
            "p2": ["president_1", "talent_1", "discipline_1"],
            "p3": ["health_1", "health_2"],
        })
        _play(state, "p1", "class_committee_1", "skill", target="p2")
        self.assertEqual(state["pending"]["type"], "class_swap")
        self.assertEqual(set(state["pending"]["responders"]), {"p1", "p2"})
        _respond(state, "p2", card="president_1")
        self.assertIsNotNone(state["pending"])
        _respond(state, "p1", card="lady_1")
        self.assertIn("president_1", state["players"]["p1"]["hand"])
        self.assertIn("lady_1", state["players"]["p2"]["hand"])
        self.assertTrue(state["cards"]["president_1"]["concealed"])
        self.assertTrue(state["cards"]["lady_1"]["concealed"])
        self.assertIsNone(state["pending"])

    def test_class_committee_cannot_target_a_locked_hand(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["class_committee_1", "lady_1", "library_1"],
            "p2": ["president_1"], "p3": ["health_1", "health_2"],
        })
        _, error = EmbalmingGirlGame.apply_action(state, "p1", {
            "type": "play", "revision": state["revision"], "card": "class_committee_1",
            "mode": "skill", "target": "p2",
        })
        self.assertIsNotNone(error)

    def test_newspaper_passes_left_and_skips_locked_players(self):
        state = _table(["p1", "p2", "p3", "p4"], {
            "p1": ["newspaper_1", "lady_1", "library_1"],
            "p2": ["president_1", "talent_1"],
            "p3": ["health_1", "health_2"],
            "p4": ["alien_1"],
        })
        state["turn_order"] = ["p1", "p2", "p3", "p4"]
        _play(state, "p1", "newspaper_1", "skill")
        self.assertEqual(state["pending"]["responders"], ["p1", "p2", "p3"])
        _respond(state, "p1", card="lady_1")
        _respond(state, "p2", card="talent_1")
        _respond(state, "p3", card="health_1")
        self.assertIn("lady_1", state["players"]["p2"]["hand"])
        self.assertIn("talent_1", state["players"]["p3"]["hand"])
        self.assertIn("health_1", state["players"]["p1"]["hand"])
        self.assertEqual(state["players"]["p4"]["hand"], ["alien_1"])
        for card_id in ("lady_1", "talent_1", "health_1"):
            self.assertTrue(state["cards"][card_id]["concealed"])

    def test_homecoming_swaps_in_place_and_shows_the_taken_card(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["homecoming_1", "lady_1", "library_1"],
            "p2": ["president_1", "talent_1"],
            "p3": ["health_1", "health_2"],
        }, harmony=["discipline_1", "class_committee_1"])
        _play(state, "p1", "homecoming_1", "skill")
        self.assertEqual(state["pending"]["type"], "homecoming_swap")
        _respond(state, "p1", card="lady_1", pile_index=0)
        self.assertEqual([e["card"] for e in state["harmony"]], ["lady_1", "class_committee_1"])
        self.assertIn("discipline_1", state["players"]["p1"]["hand"])
        self.assertFalse(state["cards"]["discipline_1"]["concealed"])
        view = EmbalmingGirlGame.get_public_view(state, "p1")
        self.assertEqual(view["harmony"][0]["known_kind"], "lady")
        self.assertIsNone(view["harmony"][1]["known_kind"])

    def test_homecoming_is_skipped_when_the_pile_is_empty(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["homecoming_1", "lady_1"], "p2": ["president_1", "talent_1"], "p3": ["health_1", "health_2"],
        })
        _play(state, "p1", "homecoming_1", "skill")
        self.assertIsNone(state["pending"])
        self.assertEqual(state["active"], "p2")

    def test_talent_reports_criminal_and_pretending_alien(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["talent_1", "library_1", "lady_1"],
            "p2": ["criminal_1", "president_1"],
            "p3": ["alien_1", "health_1"],
        })
        _play(state, "p1", "talent_1", "skill")
        self.assertEqual(state["pending"]["type"], "talent_response")
        self.assertEqual(set(state["pending"]["responders"]), {"p2", "p3"})
        _respond(state, "p2", pretend=False)  # the Criminal must stick out
        _respond(state, "p3", pretend=True)   # the Alien may pretend
        note = state["players"]["p1"]["notes"][-1]
        self.assertEqual(note["type"], "talent")
        self.assertEqual(note["tongues"], ["p2", "p3"])
        self.assertEqual(state["players"]["p2"]["notes"], [])
        self.assertEqual(state["players"]["p3"]["notes"], [])

    def test_talent_alien_may_stay_hidden(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["talent_1", "library_1", "lady_1"],
            "p2": ["president_1", "health_1"],
            "p3": ["alien_1", "health_2"],
        })
        _play(state, "p1", "talent_1", "skill")
        _respond(state, "p2", pretend=True)   # no special card: no effect
        _respond(state, "p3", pretend=False)
        self.assertEqual(state["players"]["p1"]["notes"][-1]["tongues"], [])

    def test_talent_does_not_see_the_actors_own_criminal(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["talent_1", "criminal_1", "lady_1"],
            "p2": ["president_1", "health_1"],
            "p3": ["alien_1", "health_2"],
        })
        _play(state, "p1", "talent_1", "skill")
        _respond(state, "p2", pretend=False)
        _respond(state, "p3", pretend=False)
        self.assertEqual(state["players"]["p1"]["notes"][-1]["tongues"], [])

    def test_health_takes_a_used_card_into_hand(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["health_1", "lady_1"],
            "p2": ["president_1", "talent_1"],
            "p3": ["library_1", "library_2"],
        }, used={"p3": ["discipline_1", "health_2"]})
        _play(state, "p1", "health_1", "skill", target="p3")
        self.assertEqual(state["pending"]["type"], "health_take")
        _respond(state, "p1", used_card="discipline_1")
        self.assertIn("discipline_1", state["players"]["p1"]["hand"])
        self.assertEqual(state["players"]["p3"]["used"], ["health_2"])
        self.assertFalse(state["cards"]["discipline_1"]["concealed"])

    def test_health_cannot_take_a_health_card(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["health_1", "lady_1"],
            "p2": ["president_1", "talent_1"],
            "p3": ["library_1", "library_2"],
        }, used={"p3": ["health_2", "discipline_1"]})
        _play(state, "p1", "health_1", "skill", target="p3")
        _, error = EmbalmingGirlGame.apply_action(state, "p1", {
            "type": "respond", "revision": state["revision"], "pending": "health_take",
            "used_card": "health_2",
        })
        self.assertIsNotNone(error)
        self.assertIsNotNone(state["pending"])
        self.assertEqual(state["players"]["p3"]["used"], ["health_2", "discipline_1"])

    def test_health_taking_infected_cancels_the_trigger(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["infected_1", "library_1", "lady_1"],
            "p2": ["health_1", "talent_1"],
            "p3": ["president_1", "talent_2"],
        }, harmony=["discipline_1"])
        _play(state, "p1", "infected_1", "skill")
        self.assertEqual(state["infected"], {"p1": "infected_1"})
        _play(state, "p2", "health_1", "skill", target="p1")
        _respond(state, "p2", used_card="infected_1")
        self.assertEqual(state["infected"], {})
        _play(state, "p3", "president_1", "embalm")
        self.assertEqual(state["active"], "p1")
        self.assertIsNone(state["pending"])

    def test_accomplice_moves_a_suspicion(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["accomplice_1", "lady_1"],
            "p2": ["president_1", "talent_1"],
            "p3": ["health_1", "talent_2"],
        }, suspicion={"p2": ["class_committee_1"]})
        _play(state, "p1", "accomplice_1", "skill")
        self.assertEqual(state["pending"]["type"], "accomplice_move")
        _, error = EmbalmingGirlGame.apply_action(state, "p1", {
            "type": "respond", "revision": state["revision"], "pending": "accomplice_move",
            "source": "p2", "source_index": 0, "destination": "p1",
        })
        self.assertIsNotNone(error)  # cannot move onto yourself
        _respond(state, "p1", source="p2", source_index=0, destination="p3")
        self.assertEqual(state["suspicion"]["p2"], [])
        self.assertEqual([e["card"] for e in state["suspicion"]["p3"]], ["class_committee_1"])


class InfectedTests(unittest.TestCase):
    def test_infected_draws_from_the_pile_on_the_next_turn(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["infected_1", "library_1", "lady_1"],
            "p2": ["president_1", "talent_1"],
            "p3": ["health_1", "talent_2"],
        }, harmony=["discipline_1", "class_committee_1"])
        _play(state, "p1", "infected_1", "skill")
        self.assertIsNone(state["pending"])
        self.assertEqual(state["infected"], {"p1": "infected_1"})
        _play(state, "p2", "president_1", "embalm")
        _play(state, "p3", "health_1", "embalm")
        self.assertEqual(state["active"], "p1")
        self.assertEqual(state["pending"]["type"], "infected_take")
        self.assertEqual(EmbalmingGirlGame.get_legal_actions(state, "p1"), ["respond"])
        self.assertEqual(EmbalmingGirlGame.get_legal_actions(state, "p2"), [])
        _respond(state, "p1", pile_index=0)
        self.assertIn("discipline_1", state["players"]["p1"]["hand"])
        self.assertEqual([e["card"] for e in state["harmony"]], ["class_committee_1", "president_1", "health_1"])
        self.assertFalse(state["cards"]["discipline_1"]["concealed"])
        self.assertEqual(EmbalmingGirlGame.get_legal_actions(state, "p1"), ["play"])

    def test_infected_does_nothing_when_the_player_finishes(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["infected_1", "library_1"],
            "p2": ["president_1", "talent_1", "talent_2"],
            "p3": ["health_1", "health_2", "discipline_1"],
        }, harmony=["discipline_2"])
        _play(state, "p1", "infected_1", "skill")
        self.assertTrue(state["players"]["p1"]["finished"])
        _play(state, "p2", "president_1", "embalm")
        _play(state, "p3", "health_1", "embalm")
        self.assertEqual(state["active"], "p2")
        self.assertIsNone(state["pending"])

    def test_infected_is_consumed_when_the_pile_is_empty(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["infected_1", "library_1", "lady_1"],
            "p2": ["president_1", "talent_1"],
            "p3": ["health_1", "talent_2"],
        })
        _play(state, "p1", "infected_1", "skill")
        _play(state, "p2", "president_1", "embalm")
        state["harmony"] = []
        _play(state, "p3", "health_1", "suspect", target="p2")
        self.assertEqual(state["active"], "p1")
        self.assertIsNone(state["pending"])
        self.assertEqual(state["infected"], {})


class ScoringTests(unittest.TestCase):
    def test_harmony_success_and_suspicion_clamp(self):
        state = _final_state(
            hands={"p1": ["president_1"], "p2": ["library_1"], "p3": ["lady_1"]},
            harmony=["class_committee_1", "talent_1", "alien_1", "infected_1"],
            suspicion={"p1": ["discipline_1"], "p2": ["alien_1"], "p3": []},
        )
        result = state["result"]
        self.assertEqual(result["target"], 9)
        self.assertEqual(result["harmony_total"], 3)  # 2 + 2 - 1 + 0
        self.assertFalse(result["harmony_success"])
        self.assertEqual(result["suspicion_raw"]["p2"], -1)
        self.assertEqual(result["suspicion_totals"], {"p1": 1, "p2": 0, "p3": 0})
        self.assertEqual(result["imprisoned"], ["p1"])
        self.assertFalse(result["no_charge"])
        self.assertEqual(state["winner"], ["p3"])  # a free Lady wins P4 even though the embalming failed

    def test_ties_imprison_everybody_at_the_top(self):
        state = _final_state(
            hands={"p1": ["president_1"], "p2": ["library_1"], "p3": ["lady_1"]},
            harmony=["discipline_1"],
            suspicion={"p1": ["class_committee_1"], "p2": ["talent_1"], "p3": []},
        )
        self.assertEqual(state["result"]["imprisoned"], ["p1", "p2"])

    def test_equal_totals_charge_nobody(self):
        state = _final_state(
            hands={"p1": ["president_1"], "p2": ["library_1"], "p3": ["lady_1"]},
            harmony=["discipline_1"],
        )
        self.assertEqual(state["result"]["imprisoned"], [])
        self.assertTrue(state["result"]["no_charge"])

    def test_priority_1_alien_wins_when_imprisoned(self):
        state = _final_state(
            hands={"p1": ["alien_1"], "p2": ["criminal_1"], "p3": ["president_1"]},
            harmony=["discipline_1"],
            suspicion={"p1": ["class_committee_1"], "p2": []},
        )
        self.assertEqual(state["result"]["deciding_priority"], 1)
        self.assertEqual(state["winner"], ["p1"])

    def test_alien_does_not_win_when_free(self):
        state = _final_state(
            hands={"p1": ["alien_1"], "p2": ["president_1"], "p3": ["library_1"]},
            harmony=["class_committee_1", "talent_1", "president_1", "health_1", "discipline_1"],
            suspicion={"p1": [], "p2": ["lady_1"]},
        )
        self.assertEqual(state["result"]["imprisoned"], ["p2"])
        self.assertEqual(state["result"]["deciding_priority"], 4)
        self.assertEqual(state["winner"], ["p2", "p3"])

    def test_priority_2_infected_wins_on_failure(self):
        state = _final_state(
            hands={"p1": ["infected_1"], "p2": ["president_1"], "p3": ["library_1"]},
            harmony=["discipline_1"],
        )
        self.assertFalse(state["result"]["harmony_success"])
        self.assertEqual(state["result"]["deciding_priority"], 2)
        self.assertEqual(state["winner"], ["p1"])

    def test_priority_3_criminal_and_accomplice(self):
        state = _final_state(
            hands={"p1": ["criminal_1"], "p2": ["accomplice_1"], "p3": ["president_1"]},
            harmony=["class_committee_1", "talent_1", "president_1", "health_1", "discipline_1"],
            suspicion={"p1": [], "p2": [], "p3": ["lady_1"]},
        )
        self.assertTrue(state["result"]["harmony_success"])
        self.assertEqual(state["result"]["deciding_priority"], 3)
        self.assertEqual(state["winner"], ["p1", "p2"])

    def test_imprisoned_criminal_does_not_win(self):
        state = _final_state(
            hands={"p1": ["criminal_1"], "p2": ["accomplice_1"], "p3": ["president_1"]},
            harmony=["class_committee_1", "talent_1", "president_1", "health_1", "discipline_1"],
            suspicion={"p1": ["lady_1"], "p2": [], "p3": []},
        )
        self.assertEqual(state["result"]["imprisoned"], ["p1"])
        self.assertEqual(state["result"]["deciding_priority"], 4)
        self.assertEqual(state["winner"], ["p3"])

    def test_criminal_in_the_pile_means_no_priority_3(self):
        state = _final_state(
            hands={"p1": ["lady_1"], "p2": ["accomplice_1"], "p3": ["library_1"]},
            harmony=["criminal_1", "class_committee_1", "talent_1", "president_1", "health_1", "discipline_1"],
        )
        result = state["result"]
        self.assertTrue(result["criminal_in_pile"])
        self.assertTrue(result["criminal_absent"])
        self.assertTrue(result["harmony_success"])
        self.assertEqual(result["deciding_priority"], 4)
        self.assertEqual(state["winner"], ["p1", "p3"])

    def test_homecoming_wins_when_nobody_else_does(self):
        state = _final_state(
            hands={"p1": ["homecoming_1"], "p2": ["criminal_1"], "p3": ["alien_1"]},
            harmony=["discipline_1"],
            suspicion={"p1": [], "p2": ["lady_1"], "p3": []},
        )
        result = state["result"]
        self.assertFalse(result["harmony_success"])
        self.assertEqual(result["imprisoned"], ["p2"])
        self.assertEqual(result["deciding_priority"], 5)
        self.assertEqual(state["winner"], ["p1"])

    def test_annihilation_when_nobody_meets_a_condition(self):
        state = _final_state(
            hands={"p1": ["alien_1"], "p2": ["library_1"], "p3": ["discipline_1"]},
            harmony=["homecoming_1"],
        )
        result = state["result"]
        self.assertFalse(result["harmony_success"])
        self.assertEqual(result["deciding_priority"], None)
        self.assertEqual(result["outcome"], "annihilation")
        self.assertEqual(state["winner"], [])
        self.assertEqual(state["win_reason"], "annihilation")

    def test_every_card_kind_has_a_victory_rule(self):
        self.assertEqual(set(WIN_RULE), set(KINDS))
        self.assertEqual(WIN_RULE["lady"], "free")
        self.assertEqual(WIN_RULE["library"], "harmony_succeeds")

    def test_lady_wins_at_priority_4_when_free_even_if_harmony_fails(self):
        state = _final_state(
            hands={"p1": ["lady_1"], "p2": ["library_1"], "p3": ["president_1"]},
            harmony=["discipline_1"],
        )
        result = state["result"]
        self.assertFalse(result["harmony_success"])
        self.assertEqual(result["imprisoned"], [])
        self.assertEqual(result["deciding_priority"], 4)
        self.assertEqual(state["winner"], ["p1"])

    def test_imprisoned_lady_does_not_win(self):
        state = _final_state(
            hands={"p1": ["lady_1"], "p2": ["library_1"], "p3": ["homecoming_1"]},
            harmony=["discipline_1"],
            suspicion={"p1": ["class_committee_1"]},
        )
        result = state["result"]
        self.assertFalse(result["harmony_success"])
        self.assertEqual(result["imprisoned"], ["p1"])
        self.assertEqual(result["deciding_priority"], 5)
        self.assertEqual(state["winner"], ["p3"])

    def test_lady_and_harmony_holders_win_together(self):
        state = _final_state(
            hands={"p1": ["lady_1"], "p2": ["library_1"], "p3": ["homecoming_1"]},
            harmony=["class_committee_1", "talent_1", "president_1", "health_1", "discipline_1"],
        )
        result = state["result"]
        self.assertTrue(result["harmony_success"])
        self.assertEqual(result["deciding_priority"], 4)
        self.assertEqual(state["winner"], ["p1", "p2"])

    def test_imprisoned_lady_is_not_a_winner_when_harmony_succeeds(self):
        state = _final_state(
            hands={"p1": ["lady_1"], "p2": ["library_1"], "p3": ["discipline_1"]},
            harmony=["class_committee_1", "talent_1", "president_1", "health_1", "discipline_2"],
            suspicion={"p1": ["class_committee_2"]},
        )
        result = state["result"]
        self.assertTrue(result["harmony_success"])
        self.assertEqual(result["imprisoned"], ["p1"])
        self.assertEqual(result["deciding_priority"], 4)
        self.assertEqual(state["winner"], ["p2", "p3"])

    def test_confirm_flow_reaches_game_over(self):
        state = _final_state(
            hands={"p1": ["president_1"], "p2": ["library_1"], "p3": ["lady_1"]},
            harmony=["class_committee_1", "talent_1", "president_1", "health_1", "discipline_1"],
        )
        self.assertEqual(state["phase"], "final_review")
        for pid in ("p1", "p2", "p3"):
            self.assertEqual(EmbalmingGirlGame.get_legal_actions(state, pid), ["confirm"])
            _, error = EmbalmingGirlGame.apply_action(state, pid, {
                "type": "confirm", "revision": state["revision"],
            })
            self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(EmbalmingGirlGame.get_legal_actions(state, "p1"), [])


class PrivacyTests(unittest.TestCase):
    def test_view_hides_other_hands_pile_and_suspicions(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["library_1", "lady_1"],
            "p2": ["president_1", "criminal_1"],
            "p3": ["alien_1", "health_1"],
        }, harmony=["discipline_1"], suspicion={"p2": ["talent_1"]})
        state["harmony"][0]["by"] = "p2"
        state["suspicion"]["p2"][0]["by"] = "p3"
        view = EmbalmingGirlGame.get_public_view(state, "p1")
        allowed = {"player_id", "name", "seat", "is_bot", "is_you", "hand_count", "finished",
                   "used", "suspicion_count", "known_suspicions", "ready"}
        for player in view["players"]:
            self.assertEqual(set(player), allowed)
            self.assertEqual(player["used"], [])
            self.assertEqual(player["known_suspicions"], [])
        self.assertEqual([card["id"] for card in view["your_hand"]], ["library_1", "lady_1"])
        self.assertEqual(view["players"][1]["hand_count"], 2)
        self.assertEqual(view["harmony_count"], 1)
        self.assertIsNone(view["harmony"][0]["known_kind"])
        self.assertEqual(view["players"][1]["known_suspicions"], [])

    def test_view_shows_the_cards_you_placed_yourself(self):
        state = _table(["p1", "p2", "p3"], {
            "p1": ["library_1", "lady_1"],
            "p2": ["president_1", "talent_1"],
            "p3": ["alien_1", "health_1"],
        })
        _play(state, "p1", "library_1", "embalm")
        view = EmbalmingGirlGame.get_public_view(state, "p1")
        self.assertEqual(view["harmony"][0]["known_kind"], "library")
        other = EmbalmingGirlGame.get_public_view(state, "p2")
        self.assertIsNone(other["harmony"][0]["known_kind"])

    def test_final_view_reveals_everything(self):
        state = _final_state(
            hands={"p1": ["president_1"], "p2": ["library_1"], "p3": ["lady_1"]},
            harmony=["discipline_1"],
        )
        view = EmbalmingGirlGame.get_public_view(state, "p1")
        self.assertEqual(view["result"]["roles"], {"p1": ["president"], "p2": ["library"], "p3": ["lady"]})
        self.assertEqual(len(view["result"]["groups"]), 5)

    def test_serialize_round_trip(self):
        random.seed(3)
        state = EmbalmingGirlGame.init_game({}, _players(4))
        restored = EmbalmingGirlGame.deserialize(EmbalmingGirlGame.serialize(state))
        self.assertEqual(restored, state)
        self.assertEqual(EmbalmingGirlGame.get_public_view(restored, "p1"),
                         EmbalmingGirlGame.get_public_view(state, "p1"))


class BotTests(unittest.TestCase):
    def test_bot_games_finish_for_every_player_count(self):
        for count in range(MIN_PLAYERS, MAX_PLAYERS + 1):
            for seed in (11, 29):
                with self.subTest(count=count, seed=seed):
                    random.seed(seed)
                    state = EmbalmingGirlGame.init_game({}, _players(count))
                    steps = 0
                    while not state["game_over"] and steps < 4000:
                        steps += 1
                        actors = [pid for pid in state["turn_order"]
                                  if EmbalmingGirlGame.get_legal_actions(state, pid)]
                        self.assertTrue(actors, "nobody can act")
                        moved = False
                        for pid in actors:
                            action = EmbalmingGirlGame.bot_move(state, pid)
                            if action is None:
                                continue
                            _, error = EmbalmingGirlGame.apply_action(state, pid, action)
                            self.assertIsNone(error, error)
                            moved = True
                            break
                        self.assertTrue(moved, "bot produced no action")
                    self.assertTrue(state["game_over"])
                    result = state["result"]
                    self.assertIsNotNone(result)
                    self.assertIn(result["outcome"], ("winners", "annihilation"))
                    if result["outcome"] == "annihilation":
                        self.assertEqual(result["winners"], [])
                    else:
                        self.assertTrue(result["winners"])
                    for pid in state["turn_order"]:
                        self.assertEqual(len(state["players"][pid]["hand"]), 1)

    def test_bot_never_reveals_hidden_cards_in_its_action(self):
        from game.embalming_girl import _public_action
        action = {"type": "play", "card": "criminal_1", "mode": "suspect", "target": "p2", "revision": 4}
        self.assertEqual(_public_action(action),
                         {"type": "play", "mode": "suspect", "target": "p2"})

    def test_deepcopy_keeps_state_independent(self):
        random.seed(5)
        state = EmbalmingGirlGame.init_game({}, _players(5))
        snapshot = copy.deepcopy(state)
        _play(state, state["active"], state["players"][state["active"]]["hand"][0], "embalm")
        self.assertNotEqual(state, snapshot)


class FrontendReferenceTests(unittest.TestCase):
    """The static card table in the board script must match game/assets."""

    def test_js_card_reference_matches_the_asset_file(self):
        import json
        import os
        import re

        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, "static", "games", "embalming_girl.js"), encoding="utf-8") as handle:
            source = handle.read()
        block = source.split("const CARD_REFERENCE = [", 1)[1].split("\n  ];", 1)[0]
        parsed = {}
        order = []
        for chunk in re.split(r"(?=\{\s*kind:)", block):
            if "kind:" not in chunk:
                continue
            kind = re.search(r'kind:\s*"(\w+)"', chunk).group(1)
            texts = re.findall(r'\b(zh|en):\s*"([^"]*)"', chunk)
            self.assertEqual([key for key, _ in texts], ["zh", "en"] * 3, kind)
            order.append(kind)
            parsed[kind] = {
                "kind": kind,
                "row": re.search(r'row:\s*"(\w+)"', chunk).group(1),
                "count": int(re.search(r"count:\s*(\d+)", chunk).group(1)),
                "mp": int(re.search(r"mp:\s*(-?\d+)", chunk).group(1)),
                "priority": int(re.search(r"priority:\s*(\d+)", chunk).group(1)),
                "icon": re.search(r'icon:\s*"([^"]+)"', chunk).group(1),
                "name": {"zh": texts[0][1], "en": texts[1][1]},
                "ability": {"zh": texts[2][1], "en": texts[3][1]},
                "win": {"zh": texts[4][1], "en": texts[5][1]},
            }
        with open(os.path.join(root, "game", "assets", "embalming_girl", "cards.json"), encoding="utf-8") as handle:
            expected = json.load(handle)["cards"]
        self.assertEqual(order, [entry["kind"] for entry in expected])
        for entry in expected:
            self.assertEqual(parsed[entry["kind"]], entry)

    def test_js_short_win_labels_cover_every_kind_and_fit_a_card_face(self):
        import json
        import os
        import re

        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, "static", "games", "embalming_girl.js"), encoding="utf-8") as handle:
            source = handle.read()
        self.assertIn("const WIN_SHORT = {", source)
        block = source.split("const WIN_SHORT = {", 1)[1].split("\n  };", 1)[0]
        labels = {}
        for kind, zh_text, en_text in re.findall(r'(\w+):\s*\{\s*zh:\s*"([^"]*)",\s*en:\s*"([^"]*)"\s*\}', block):
            labels[kind] = (zh_text, en_text)
        with open(os.path.join(root, "game", "assets", "embalming_girl", "cards.json"), encoding="utf-8") as handle:
            kinds = [entry["kind"] for entry in json.load(handle)["cards"]]
        self.assertEqual(sorted(labels), sorted(kinds))
        for kind, (zh_text, en_text) in labels.items():
            self.assertLessEqual(len(zh_text), 7, kind)
            self.assertLessEqual(len(en_text), 24, kind)
        self.assertEqual(labels["lady"][0], "未被监禁即胜")


if __name__ == "__main__":
    unittest.main()
