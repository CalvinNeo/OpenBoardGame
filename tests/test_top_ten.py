import json
import unittest
from pathlib import Path

from jsonschema import Draft7Validator

from game.registry import get_game
from game.tags import GAME_TAG_IDS
from game.top_ten import (
    ACTION_SCHEMA,
    ANSWER_LIMIT,
    BOT_ANSWERS,
    CONFIG_SCHEMA,
    MAX_TOKENS,
    NUMBERS,
    TOPIC_CARDS,
    TopTenGame as Game,
    card_by_id,
)


NAMES = ["Alice", "Bob", "Carol", "Daria", "Evan", "Faye", "Gus", "Hana", "Ivo", "Jo"]
# c01 is all-purpose, c04/c05/c12/c19 mix a captain topic with an all-purpose one, c13 is captain-only.
FIXED_CARDS = ["c01", "c04", "c05", "c12", "c19", "c02", "c13"]


def players(count=4, bots=()):
    return [
        {"player_id": f"p{index}", "name": NAMES[index], "seat": index, "is_bot": index in bots}
        for index in range(count)
    ]


def setup(count=4, seed=7, bots=(), **config):
    state = Game.init_game({"seed": seed, **config}, players(count, bots))
    # Pin the dealt cards so every test can rely on the topic that comes up.
    state["cards"] = FIXED_CARDS[:state["rounds_total"]]
    return state


def act(state, player_id, kind, **fields):
    events, error = Game.apply_action(state, player_id, {"type": kind, "step": state["step"], **fields})
    if error:
        raise AssertionError(f"{kind} by {player_id}: {error}")
    return events


def pick_kind(state, sits_out):
    """Pick the first remaining topic whose captain rule matches."""
    captain = state["current_round"]["captain_id"]
    for card_id in state["cards"]:
        if card_id in state["used_cards"]:
            continue
        for topic in card_by_id(card_id)["topics"]:
            if bool(topic["captain_sits_out"]) == sits_out:
                act(state, captain, "pick_topic", card_id=card_id, topic_id=topic["id"])
                return topic
    raise AssertionError("no remaining topic with the requested captain rule")


def pick(state):
    return pick_kind(state, False)


def answer_all(state):
    for pid in state["current_round"]["answerers"]:
        act(state, pid, "submit_answer", answer=f"answer from {pid}")


def set_numbers(state, mapping):
    rnd = state["current_round"]
    assert set(mapping) == set(rnd["answerers"]), (set(mapping), rnd["answerers"])
    rnd["numbers"] = dict(mapping)


def order_by_number(state, order=None):
    rnd = state["current_round"]
    if order is None:
        order = sorted(rnd["targets"], key=lambda pid: rnd["numbers"][pid])
    act(state, rnd["captain_id"], "submit_order", order=order)
    return order


def confirm_all(state, kind):
    for pid in state["turn_order"]:
        act(state, pid, kind)


def play_round(state):
    pick(state)
    answer_all(state)
    return order_by_number(state)


class TopTenSetupTests(unittest.TestCase):
    def test_registered_and_seeded_setup(self):
        self.assertIs(get_game(Game.game_id).module, Game)
        self.assertIn("top_ten", GAME_TAG_IDS)
        for count in range(Game.min_players, Game.max_players + 1):
            state = Game.init_game({"seed": 7}, players(count))
            self.assertEqual(len(state["turn_order"]), count)
            self.assertEqual(state["round"], 1)
            self.assertEqual(state["stage"], "topic_pick")
            self.assertEqual(state["rounds_total"], 5)
            self.assertEqual(len(state["cards"]), 5)
            self.assertEqual(state["tokens_total"], min(count, MAX_TOKENS))
            self.assertEqual(state["tokens_left"], state["tokens_total"])
            self.assertEqual(state["current_round"]["captain_id"], "p0")
            self.assertEqual(Game.get_legal_actions(state, "p0"), ["pick_topic"])
            self.assertEqual(Game.get_legal_actions(state, "p1"), [])
        self.assertEqual(Game.init_game({"seed": 11}, players(5)), Game.init_game({"seed": 11}, players(5)))
        self.assertEqual(Game.init_game(None, players(5))["config"], {"rounds": 5, "language": "zh"})

    def test_invalid_config_and_player_counts_are_rejected(self):
        for config in ({"rounds": 4}, {"language": "fr"}, {"seed": True}, {"extra": 1}, {"rounds": "5"}):
            with self.subTest(config=config), self.assertRaises(ValueError):
                Game.init_game(config, players(4))
        for count in (3, 10):
            with self.subTest(count=count), self.assertRaises(ValueError):
                Game.init_game({}, players(count))
        duplicate = players(4)
        duplicate[1]["player_id"] = duplicate[0]["player_id"]
        with self.assertRaises(ValueError):
            Game.init_game({}, duplicate)
        self.assertTrue(Draft7Validator(CONFIG_SCHEMA).is_valid({"rounds": 7, "language": "en"}))
        self.assertFalse(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "next_round"}))
        self.assertFalse(Draft7Validator(ACTION_SCHEMA).is_valid({"type": "next_round", "step": 1, "nope": 1}))
        state = setup(4)
        _, error = Game.apply_action(state, "p0", {"type": "pick_topic", "step": state["step"] + 1, "card_id": "c01", "topic_id": "c01a"})
        self.assertEqual(error, "This decision is no longer available")

    def test_topic_cards_are_complete(self):
        card_ids = [card["id"] for card in TOPIC_CARDS]
        topic_ids = [topic["id"] for card in TOPIC_CARDS for topic in card["topics"]]
        self.assertEqual(len(card_ids), len(set(card_ids)))
        self.assertEqual(len(topic_ids), len(set(topic_ids)))
        topics = [topic for card in TOPIC_CARDS for topic in card["topics"]]
        self.assertGreaterEqual(len(card_ids), 80)
        self.assertGreaterEqual(len(topic_ids), 160)
        for card in TOPIC_CARDS:
            self.assertGreaterEqual(len(card["topics"]), 2)
            for topic in card["topics"]:
                for field in ("prompt", "low", "high"):
                    self.assertEqual(set(topic[field]), {"zh", "en"})
                    self.assertTrue(all(topic[field].values()))
                # Prompts and scale labels stay short enough for the topic card at 320px.
                for lang, prompt_limit, label_limit in (("zh", 30, 8), ("en", 90, 24)):
                    self.assertLessEqual(len(topic["prompt"][lang]), prompt_limit)
                    self.assertLessEqual(len(topic["low"][lang]), label_limit)
                    self.assertLessEqual(len(topic["high"][lang]), label_limit)
                    self.assertNotEqual(topic["low"][lang], topic["high"][lang])
                self.assertIsInstance(topic["captain_sits_out"], bool)
        for lang in ("zh", "en"):
            prompts = [topic["prompt"][lang] for topic in topics]
            self.assertEqual(len(prompts), len(set(prompts)), f"duplicate {lang} prompts")
        self.assertTrue(any(topic["captain_sits_out"] for topic in topics))
        self.assertTrue(any(not topic["captain_sits_out"] for topic in topics))
        self.assertTrue(all(set(entry) == {"zh", "en"} for entry in BOT_ANSWERS))


class TopTenRoundTests(unittest.TestCase):
    def test_topic_pick_deals_unique_secret_numbers(self):
        state = setup(5)
        captain = state["current_round"]["captain_id"]
        _, error = Game.apply_action(state, "p1", {"type": "pick_topic", "step": state["step"], "card_id": "c01", "topic_id": "c01a"})
        self.assertEqual(error, "This decision is no longer available")
        topic = pick(state)
        rnd = state["current_round"]
        self.assertEqual(state["stage"], "answering")
        self.assertFalse(rnd["captain_sits_out"])
        self.assertEqual(rnd["answerers"], state["turn_order"])
        self.assertEqual(len(set(rnd["numbers"].values())), len(rnd["answerers"]))
        self.assertTrue(set(rnd["numbers"].values()) <= set(NUMBERS))
        self.assertEqual(rnd["targets"], [pid for pid in state["turn_order"] if pid != captain])
        self.assertEqual(state["used_cards"], ["c01"])

        view = Game.get_public_view(state, "p2")
        self.assertEqual(view["stage"], "answering")
        self.assertEqual(view["your_number"], rnd["numbers"]["p2"])
        self.assertEqual(view["topic"]["prompt"], topic["prompt"])
        self.assertEqual(view["remaining_card_count"], 4)
        for player in view["players"]:
            self.assertTrue(player["has_number"])
            self.assertFalse(player["submitted"])
            if player["player_id"] != "p2":
                self.assertIsNone(player["number"])
                self.assertIsNone(player["answer"])
        self.assertEqual(set(view["legal_actions"]), {"submit_answer"})
        self.assertIsNone(view["round_result"])

    def test_captain_subject_topic_keeps_the_captain_out_of_the_scale(self):
        state = setup(6)
        topic = pick_kind(state, True)
        rnd = state["current_round"]
        captain = rnd["captain_id"]
        self.assertTrue(topic["captain_sits_out"])
        self.assertTrue(rnd["captain_sits_out"])
        self.assertNotIn(captain, rnd["answerers"])
        self.assertEqual(len(rnd["answerers"]), 5)
        self.assertEqual(rnd["targets"], rnd["answerers"])
        self.assertEqual(Game.get_legal_actions(state, captain), [])
        self.assertIsNone(Game.get_public_view(state, captain)["your_number"])

    def test_invalid_topic_choices_are_rejected(self):
        state = setup(4)
        captain = state["current_round"]["captain_id"]
        step = state["step"]
        for fields in ({"card_id": "nope", "topic_id": "c01a"}, {"card_id": "c01", "topic_id": "nope"}, {"card_id": "c01", "topic_id": "c13a"}):
            _, error = Game.apply_action(state, captain, {"type": "pick_topic", "step": step, **fields})
            self.assertTrue(error)
        self.assertEqual(state["stage"], "topic_pick")
        pick(state)
        self.assertEqual(state["used_cards"], ["c01"])
        _, error = Game.apply_action(state, captain, {"type": "pick_topic", "step": state["step"], "card_id": "c01", "topic_id": "c01a"})
        self.assertTrue(error)

    def test_answers_stay_hidden_until_everyone_has_answered(self):
        state = setup(4)
        pick(state)
        rnd = state["current_round"]
        answerers = rnd["answerers"]

        for bad in ("7", "x" * (ANSWER_LIMIT + 1)):
            _, error = Game.apply_action(state, answerers[0], {"type": "submit_answer", "step": state["step"], "answer": bad})
            self.assertTrue(error)
        _, error = Game.apply_action(state, "spectator", {"type": "submit_answer", "step": state["step"], "answer": "hi"})
        self.assertEqual(error, "This decision is no longer available")

        for pid in answerers[:-1]:
            act(state, pid, "submit_answer", answer=f"idea {pid}")
        self.assertEqual(state["stage"], "answering")
        hidden = Game.get_public_view(state, answerers[0])
        self.assertEqual(hidden["your_answer"], f"idea {answerers[0]}")
        others = [player["answer"] for player in hidden["players"] if player["player_id"] != answerers[0]]
        self.assertTrue(all(answer is None for answer in others))

        act(state, answerers[-1], "submit_answer", answer="idea last")
        self.assertEqual(state["stage"], "ordering")
        _, error = Game.apply_action(state, answerers[-1], {"type": "submit_answer", "step": state["step"], "answer": "again"})
        self.assertTrue(error)
        view = Game.get_public_view(state, answerers[0])
        answers = {player["player_id"]: player["answer"] for player in view["players"] if player["is_answerer"]}
        self.assertTrue(all(answers.values()))
        for player in view["players"]:
            if player["player_id"] != answerers[0]:
                self.assertIsNone(player["number"])
        self.assertEqual(set(view["legal_actions"]), {"preview_order", "submit_order"} if answerers[0] == rnd["captain_id"] else set())

    def test_blank_answers_are_accepted_for_in_person_play(self):
        state = setup(4)
        pick(state)
        rnd = state["current_round"]
        answerers = rnd["answerers"]
        # A missing answer, an empty string and whitespace all mean "said aloud".
        blanks = ({}, {"answer": ""}, {"answer": "   "})

        for index, pid in enumerate(answerers):
            fields = blanks[index] if index < len(blanks) else {"answer": f"idea {pid}"}
            act(state, pid, "submit_answer", **fields)

        self.assertEqual(state["stage"], "ordering")
        blank_ids = answerers[: len(blanks)]
        for pid in blank_ids:
            self.assertEqual(rnd["answers"][pid], "")
        view = Game.get_public_view(state, answerers[-1])
        answers = {player["player_id"]: player["answer"] for player in view["players"] if player["is_answerer"]}
        for pid in blank_ids:
            self.assertEqual(answers[pid], "")

        order_by_number(state)
        result = state["round_results"][-1]
        revealed = {entry["player_id"]: entry for entry in result["reveal"]}
        for pid in blank_ids:
            if pid in revealed:
                self.assertEqual(revealed[pid]["answer"], "")
        if rnd["captain_id"] in blank_ids:
            self.assertEqual(result["captain_answer"], "")

    def test_preview_order_is_public_and_keeps_the_step(self):
        state = setup(4)
        pick(state)
        answer_all(state)
        rnd = state["current_round"]
        captain = rnd["captain_id"]
        self.assertEqual(state["stage"], "ordering")
        step = state["step"]
        act(state, captain, "preview_order", order=rnd["targets"][:2])
        self.assertEqual(state["step"], step)
        view = Game.get_public_view(state, "p2")
        self.assertEqual(view["order_preview"], rnd["targets"][:2])
        self.assertIsNone(view["order"])
        for bad in (rnd["targets"] + [captain], [rnd["targets"][0], rnd["targets"][0]], ["nobody"]):
            _, error = Game.apply_action(state, captain, {"type": "preview_order", "step": step, "order": bad})
            self.assertTrue(error)
        _, error = Game.apply_action(state, "p2", {"type": "preview_order", "step": step, "order": rnd["targets"][:1]})
        self.assertEqual(error, "This decision is no longer available")
        self.assertEqual(state["step"], step)

    def test_reveal_counts_each_card_against_the_previous_one(self):
        state = setup(5)
        pick(state)
        answer_all(state)
        rnd = state["current_round"]
        set_numbers(state, {"p0": 1, "p1": 2, "p2": 7, "p3": 4, "p4": 9})
        before = state["tokens_left"]
        act(state, rnd["captain_id"], "submit_order", order=["p2", "p4", "p1", "p3"])
        result = rnd["result"]
        self.assertEqual([entry["number"] for entry in result["reveal"]], [7, 9, 2, 4])
        self.assertEqual([entry["mistake"] for entry in result["reveal"]], [False, False, True, False])
        self.assertEqual(result["mistakes"], 1)
        self.assertEqual(result["tokens_lost"], 1)
        self.assertEqual(state["tokens_left"], before - 1)
        self.assertEqual(result["correct_order"], ["p1", "p3", "p2", "p4"])
        self.assertEqual(result["captain_number"], 1)
        self.assertEqual(state["stage"], "round_summary")
        view = Game.get_public_view(state, "p4")
        self.assertEqual(len(view["reveal"]), 4)
        self.assertEqual(view["round_result"]["mistakes"], 1)
        self.assertEqual({player["player_id"]: player["number"] for player in view["players"]}, rnd["numbers"])
        self.assertEqual(view["legal_actions"], ["next_round"])

    def test_perfect_order_keeps_every_unicorn(self):
        state = setup(4)
        pick(state)
        answer_all(state)
        before = state["tokens_left"]
        order = order_by_number(state)
        result = state["current_round"]["result"]
        self.assertEqual(result["mistakes"], 0)
        self.assertEqual(result["order"], order)
        self.assertEqual(result["order"], result["correct_order"])
        self.assertEqual(state["tokens_left"], before)
        self.assertFalse(result["truncated"])

    def test_order_must_cover_every_target_once(self):
        state = setup(4)
        pick(state)
        answer_all(state)
        rnd = state["current_round"]
        captain = rnd["captain_id"]
        for bad in ([], rnd["targets"][:-1], rnd["targets"] + [captain], list(reversed(rnd["targets"]))[:-1]):
            _, error = Game.apply_action(state, captain, {"type": "submit_order", "step": state["step"], "order": bad})
            self.assertTrue(error)
        self.assertEqual(state["stage"], "ordering")

    def test_round_pause_needs_every_player(self):
        state = setup(4)
        play_round(state)
        self.assertEqual(state["stage"], "round_summary")
        self.assertEqual(state["ready"], [])
        act(state, "p0", "next_round")
        _, error = Game.apply_action(state, "p0", {"type": "next_round", "step": state["step"]})
        self.assertEqual(error, "This decision is no longer available")
        self.assertEqual(state["round"], 1)
        for pid in ("p1", "p2"):
            act(state, pid, "next_round")
        self.assertEqual(state["stage"], "round_summary")
        act(state, "p3", "next_round")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["stage"], "topic_pick")
        self.assertEqual(state["ready"], [])
        self.assertEqual(state["current_round"]["captain_id"], "p1")
        self.assertEqual(state["current_round"]["numbers"], {})
        self.assertEqual(Game.get_legal_actions(state, "p1"), ["pick_topic"])
        self.assertEqual(Game.get_legal_actions(state, "p0"), [])
        self.assertEqual(state["used_cards"], ["c01"])
        self.assertEqual([card["id"] for card in Game.get_public_view(state, "p0")["remaining_cards"]], ["c04", "c05", "c12", "c19"])

    def test_five_rounds_end_in_a_confirmed_team_result(self):
        state = setup(5)
        for _ in range(5):
            play_round(state)
            if state["stage"] == "round_summary":
                confirm_all(state, "next_round")
        self.assertEqual(state["stage"], "final_review")
        self.assertTrue(state["team_won"])
        self.assertEqual(state["tokens_left"], state["tokens_total"])
        self.assertEqual(len(state["round_results"]), 5)
        self.assertEqual(state["round_results"][-1]["captain_id"], "p4")
        self.assertEqual(len(state["used_cards"]), 5)
        for pid in state["turn_order"][:-1]:
            act(state, pid, "confirm_end")
        self.assertFalse(state["game_over"])
        act(state, state["turn_order"][-1], "confirm_end")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["stage"], "game_over")
        self.assertEqual(Game.get_legal_actions(state, "p0"), [])
        view = Game.get_public_view(state, "p0")
        self.assertTrue(view["game_over"])
        self.assertTrue(view["team_won"])
        self.assertEqual(len(view["round_results"]), 5)

    def test_losing_the_last_unicorn_stops_the_reveal_and_ends_the_game(self):
        state = setup(5, rounds=7)
        pick(state)
        answer_all(state)
        rnd = state["current_round"]
        set_numbers(state, {"p0": 10, "p1": 9, "p2": 8, "p3": 7, "p4": 6})
        state["tokens_left"] = 2
        act(state, rnd["captain_id"], "submit_order", order=["p1", "p2", "p3", "p4"])
        result = rnd["result"]
        self.assertEqual([entry["number"] for entry in result["reveal"]], [9, 8, 7])
        self.assertEqual(result["mistakes"], 2)
        self.assertEqual(result["tokens_lost"], 2)
        self.assertTrue(result["truncated"])
        self.assertEqual(result["unrevealed"], ["p4"])
        self.assertEqual(state["tokens_left"], 0)
        self.assertEqual(state["stage"], "final_review")
        self.assertFalse(state["team_won"])
        self.assertEqual(Game.get_public_view(state, "p4")["legal_actions"], ["confirm_end"])
        confirm_all(state, "confirm_end")
        self.assertTrue(state["game_over"])
        self.assertFalse(state["team_won"])

    def test_nine_players_captain_sits_out_with_eight_tokens(self):
        state = setup(9)
        self.assertEqual(state["tokens_total"], 8)
        pick(state)
        rnd = state["current_round"]
        self.assertTrue(rnd["captain_sits_out"])
        self.assertEqual(len(rnd["answerers"]), 8)
        self.assertEqual(len(rnd["targets"]), 8)

    def test_serialization_roundtrip_mid_round(self):
        state = setup(5)
        pick(state)
        answer_all(state)
        restored = Game.deserialize(json.loads(json.dumps(Game.serialize(state))))
        self.assertEqual(restored, state)
        order_by_number(restored)
        self.assertEqual(restored["stage"], "round_summary")
        self.assertEqual(state["stage"], "ordering")

    def test_public_view_is_json_serializable_at_every_stage(self):
        state = setup(6, language="en")
        seen = set()
        for _ in range(3):
            pick(state)
            seen.add(state["stage"])
            json.dumps(Game.get_public_view(state, "p1"))
            answer_all(state)
            seen.add(state["stage"])
            json.dumps(Game.get_public_view(state, "p1"))
            order_by_number(state)
            seen.add(state["stage"])
            json.dumps(Game.get_public_view(state, "p1"))
            if state["stage"] == "round_summary":
                confirm_all(state, "next_round")
        self.assertEqual(seen, {"answering", "ordering", "round_summary"})


class TopTenBotTests(unittest.TestCase):
    def test_bot_move_covers_every_stage(self):
        state = setup(4, bots=(0, 1, 2, 3))
        # Random captain orders burn tokens fast, so give the table plenty to reach every stage.
        state["tokens_total"] = state["tokens_left"] = 40
        stages = set()
        for _ in range(400):
            if state["game_over"]:
                break
            actions = []
            for pid in state["turn_order"]:
                action = Game.bot_move(state, pid)
                if action:
                    self.assertEqual(action["step"], state["step"])
                    self.assertIn(action["type"], Game.get_legal_actions(state, pid))
                    self.assertTrue(Draft7Validator(ACTION_SCHEMA).is_valid({k: v for k, v in action.items() if k != "delay_ms"}))
                    actions.append((pid, action))
            self.assertTrue(actions, f"no bot action in stage {state['stage']}")
            pid, action = actions[0]
            _, error = Game.apply_action(state, pid, action)
            self.assertIsNone(error)
            stages.add(state["stage"])
        self.assertTrue(state["game_over"])
        self.assertEqual(stages, {"topic_pick", "answering", "ordering", "round_summary", "final_review", "game_over"})
        self.assertEqual(len(state["round_results"]), state["rounds_total"])

    def test_bot_answers_follow_the_room_language_without_repeats(self):
        state = setup(6, bots=(1, 2, 3, 4, 5), language="en")
        pick(state)
        captain = state["current_round"]["captain_id"]
        used = set()
        for pid in state["current_round"]["answerers"]:
            if pid == captain:
                continue
            action = Game.bot_move(state, pid)
            self.assertEqual(action["type"], "submit_answer")
            self.assertIn(action["answer"], {entry["en"] for entry in BOT_ANSWERS})
            self.assertNotIn(action["answer"], used)
            used.add(action["answer"])
            act(state, pid, "submit_answer", answer=action["answer"])


class TopTenFrontendContractTests(unittest.TestCase):
    def test_blank_answer_is_not_blocked_in_the_browser(self):
        script = (Path(__file__).resolve().parents[1] / "static" / "games" / "top_ten.js").read_text(encoding="utf-8")
        self.assertNotIn('flash("Write an answer first.")', script)
        self.assertIn("said aloud", script)
        self.assertIn("ownCaptain.is_answerer", script)


if __name__ == "__main__":
    unittest.main()
