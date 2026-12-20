import importlib.util
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from jsonschema import Draft7Validator

import app
from game.definitions import DUANZHANG_QUYI_ACTION_SCHEMA, DUANZHANG_QUYI_CONFIG_SCHEMA
from game.duanzhang_quyi import (
    CANDIDATE_COUNT,
    DRAWER_PENALTY,
    POINTS_FIRST_ROUND,
    POINTS_LATER_ROUND,
    DuanzhangQuyiGame,
    build_schedule,
    load_word_cards,
)
from tests.test_room_session import DummySio

DRAWING_A = "data:image/png;base64,QUJD"
DRAWING_B = "data:image/png;base64,REVG"


def make_players(count, bots=False):
    return [
        {
            "player_id": "p{0}".format(index),
            "name": "Player {0}".format(index + 1),
            "seat": index,
            "is_bot": bots,
        }
        for index in range(count)
    ]


def make_state(count=4, config=None):
    return DuanzhangQuyiGame.init_game(config, make_players(count))


def apply(state, player_id, action):
    return DuanzhangQuyiGame.apply_action(state, player_id, action)


def must_apply(state, player_id, action):
    events, error = apply(state, player_id, action)
    if error:
        raise AssertionError(error)
    return events


def active_guessers(state):
    drawers = set(state["drawers"])
    done = set(state["correct_guessers"])
    return [pid for pid in state["turn_order"] if pid not in drawers and pid not in done]


def wrong_word(state):
    for index in range(CANDIDATE_COUNT):
        if index != state["target"] and index not in state["eliminated"]:
            return index
    raise AssertionError("no wrong word left")


def lock_word(state, word=0, char=0):
    drawers = list(state["drawers"])
    must_apply(state, drawers[0], {"type": "propose_word", "word": word, "char": char})
    if len(drawers) > 1:
        must_apply(state, drawers[1], {"type": "accept_word"})
    if state["phase"] != "draw":
        raise AssertionError("word was not locked")


def submit_drawings(state):
    for slot, owner in enumerate(state["slot_drawers"]):
        image = DRAWING_A if slot == 0 else DRAWING_B
        must_apply(state, owner, {"type": "submit_drawing", "slot": slot, "image_data": image})
    if state["phase"] != "guess":
        raise AssertionError("guessing did not open")


def finish_round(state):
    while state["phase"] == "guess":
        for pid in active_guessers(state):
            must_apply(state, pid, {"type": "submit_guess", "word": wrong_word(state)})


class WordBankTests(unittest.TestCase):
    def test_word_bank_has_one_hundred_unique_two_character_cards(self):
        cards = load_word_cards()
        self.assertEqual(len(cards), 100)
        words = [word for card in cards for word in card]
        self.assertEqual(len(words), 400)
        self.assertEqual(len(set(words)), 400)
        for word in words:
            self.assertEqual(len(word), 2, word)

    def test_no_card_repeats_a_character(self):
        for index, card in enumerate(load_word_cards()):
            seen = set()
            for word in card:
                self.assertFalse(set(word) & seen, "card %d shares a character: %r" % (index, card))
                seen |= set(word)

    def test_bank_has_no_reversed_or_lookalike_pairs(self):
        words = set(word for card in load_word_cards() for word in card)
        self.assertEqual(sorted(word for word in words if word[::-1] in words and word < word[::-1]), [])
        for pair in (
            ("计算", "算计"), ("眼镜", "眼睛"), ("包子", "馒头"), ("铅笔", "钢笔"), ("石头", "岩石"),
            ("外套", "大衣"), ("信箱", "邮筒"), ("喷泉", "泉水"), ("雪糕", "冰棍"), ("面具", "口罩"),
            ("台灯", "吊灯"), ("闹钟", "挂钟"), ("滑雪", "滑冰"), ("金牌", "银牌"), ("书包", "背包"),
            ("唢呐", "喇叭"), ("梯子", "楼梯"), ("刷子", "牙刷"), ("扇子", "风扇"), ("轮船", "油轮"),
            ("月饼", "饼干"), ("榴莲", "石榴"), ("樱桃", "樱花"), ("熊猫", "小猫"), ("毛衣", "大衣"),
        ):
            self.assertFalse(pair[0] in words and pair[1] in words, "both words of %r are in the bank" % (pair,))

    def test_bank_has_no_homophones(self):
        try:
            from pypinyin import Style, lazy_pinyin
        except ImportError:
            self.skipTest("pypinyin is not installed")
        seen = {}
        for word in (word for card in load_word_cards() for word in card):
            key = tuple(lazy_pinyin(word, style=Style.TONE3, neutral_tone_with_five=True))
            self.assertNotIn(key, seen, "%s and %s sound the same" % (seen.get(key), word))
            seen[key] = word

    def test_word_bank_matches_generator_rules(self):
        path = Path(__file__).resolve().parents[1] / "scripts" / "gen_duanzhang_quyi_words.py"
        spec = importlib.util.spec_from_file_location("gen_duanzhang_quyi_words", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        cards, selected, _seed = module.build_cards(module.parse_pool())
        self.assertEqual(cards, load_word_cards(), "words.json is out of sync with the generator")
        stats = module.validate(load_word_cards(), selected)
        self.assertEqual((stats["cards"], stats["words"]), (100, 400))


class ScheduleTests(unittest.TestCase):
    def test_every_player_draws_twice_per_cycle(self):
        for count in (3, 4, 5, 6):
            for cycles in (1, 2):
                ids = ["p{0}".format(index) for index in range(count)]
                schedule = build_schedule(ids, cycles)
                self.assertEqual(len(schedule), count * cycles)
                totals = dict((pid, 0) for pid in ids)
                for pair in schedule:
                    self.assertEqual(len(pair), 2)
                    self.assertEqual(len(set(pair)), 2)
                    for pid in pair:
                        totals[pid] += 1
                self.assertEqual(set(totals.values()), set([2 * cycles]))

    def test_two_players_alternate_a_single_drawer(self):
        ids = ["p0", "p1"]
        self.assertEqual(build_schedule(ids, 1), [["p0"], ["p1"], ["p0"], ["p1"]])
        self.assertEqual(build_schedule(ids, 2), [["p0"], ["p1"]] * 4)

    def test_schedule_rejects_a_single_player(self):
        with self.assertRaises(ValueError):
            build_schedule(["p0"], 1)


class ConfigTests(unittest.TestCase):
    def test_default_length_gives_every_player_two_draws(self):
        state = make_state(4)
        self.assertEqual(state["config"], {"draw_cycles": 1, "draw_seconds": 0})
        self.assertEqual(state["total_rounds"], 4)

    def test_invalid_config_falls_back_to_defaults(self):
        state = make_state(4, {"draw_cycles": 5, "draw_seconds": 45})
        self.assertEqual(state["config"], {"draw_cycles": 1, "draw_seconds": 0})

    def test_two_cycles_double_the_rounds(self):
        state = make_state(5, {"draw_cycles": 2, "draw_seconds": 90})
        self.assertEqual(state["total_rounds"], 10)
        self.assertEqual(state["config"]["draw_seconds"], 90)


class RoundFlowTests(unittest.TestCase):
    def test_only_the_drawers_choose_the_word_and_both_must_agree(self):
        state = make_state(4)
        drawers = state["drawers"]
        self.assertEqual(len(drawers), 2)
        guesser = next(pid for pid in state["turn_order"] if pid not in drawers)
        self.assertEqual(DuanzhangQuyiGame.get_legal_actions(state, guesser), [])
        _, error = apply(state, guesser, {"type": "propose_word", "word": 0, "char": 0})
        self.assertIsNotNone(error)
        must_apply(state, drawers[0], {"type": "propose_word", "word": 5, "char": 1})
        self.assertEqual(state["phase"], "select")
        self.assertIsNone(state["target"])
        proposal = DuanzhangQuyiGame.get_public_view(state, drawers[1])["proposal"]
        self.assertTrue(proposal["from_partner"])
        self.assertEqual(proposal["word"], 5)
        self.assertEqual(proposal["char"], 1)
        _, error = apply(state, drawers[0], {"type": "accept_word"})
        self.assertIsNotNone(error)
        must_apply(state, drawers[1], {"type": "accept_word"})
        self.assertEqual(state["phase"], "draw")
        self.assertEqual(state["target"], 5)
        self.assertEqual(state["slot_drawers"], [drawers[1], drawers[0]])

    def test_guessers_never_see_the_target_proposal_or_character_order(self):
        state = make_state(4)
        drawers = state["drawers"]
        guesser = next(pid for pid in state["turn_order"] if pid not in drawers)
        must_apply(state, drawers[0], {"type": "propose_word", "word": 7, "char": 0})
        view = DuanzhangQuyiGame.get_public_view(state, guesser)
        self.assertIsNone(view["proposal"])
        self.assertIsNone(view["target"])
        self.assertEqual(view["boards"], [])
        self.assertEqual(view["your_role"], "guesser")
        must_apply(state, drawers[1], {"type": "accept_word"})
        submit_drawings(state)
        view = DuanzhangQuyiGame.get_public_view(state, guesser)
        self.assertIsNone(view["target"])
        self.assertFalse(view["hint_order"])
        self.assertIsNone(view["hint_color"])
        self.assertEqual(len(view["boards"]), 2)
        for board in view["boards"]:
            self.assertNotIn("char_position", board)
            self.assertNotIn("char", board)
            self.assertNotIn("drawer_id", board)

    def test_spectators_get_no_private_data(self):
        state = make_state(4)
        lock_word(state)
        submit_drawings(state)
        view = DuanzhangQuyiGame.get_public_view(state, "spectator")
        self.assertEqual(view["your_role"], "spectator")
        self.assertIsNone(view["target"])
        self.assertIsNone(view["your_guess"])
        self.assertEqual(view["legal_actions"], [])

    def test_draw_phase_accepts_only_the_owner_of_each_character(self):
        state = make_state(4)
        lock_word(state, word=3, char=0)
        slot_drawers = state["slot_drawers"]
        guesser = next(pid for pid in state["turn_order"] if pid not in slot_drawers)
        _, error = apply(state, guesser, {"type": "submit_drawing", "slot": 0, "image_data": DRAWING_A})
        self.assertIsNotNone(error)
        _, error = apply(state, slot_drawers[1], {"type": "submit_drawing", "slot": 0, "image_data": DRAWING_A})
        self.assertIsNotNone(error)
        must_apply(state, slot_drawers[0], {"type": "submit_drawing", "slot": 0, "image_data": DRAWING_A})
        _, error = apply(state, slot_drawers[0], {"type": "submit_drawing", "slot": 0, "image_data": DRAWING_A})
        self.assertIsNotNone(error)
        self.assertEqual(state["phase"], "draw")
        own = DuanzhangQuyiGame.get_public_view(state, slot_drawers[0])["your_boards"]
        self.assertEqual(own, [{"slot": 0, "image_data": DRAWING_A}])
        self.assertEqual(DuanzhangQuyiGame.get_public_view(state, slot_drawers[1])["your_boards"], [])
        must_apply(state, slot_drawers[1], {"type": "submit_drawing", "slot": 1, "image_data": DRAWING_B})
        self.assertEqual(state["phase"], "guess")

    def test_hints_unlock_only_after_a_missed_guess_round(self):
        state = make_state(4)
        lock_word(state, word=6, char=0)
        submit_drawings(state)
        target = state["target"]
        drawer_ids = set(state["drawers"])
        observer = next(pid for pid in state["turn_order"] if pid not in drawer_ids)
        first_order = [board["image_data"] for board in DuanzhangQuyiGame.get_public_view(state, observer)["boards"]]
        self.assertEqual(sorted(first_order), sorted([DRAWING_A, DRAWING_B]))
        for pid in active_guessers(state):
            must_apply(state, pid, {"type": "submit_guess", "word": wrong_word(state)})
        self.assertEqual(state["phase"], "guess")
        self.assertEqual(state["guess_round"], 2)
        self.assertTrue(state["hint_order"])
        self.assertIsNone(state["hint_color"])
        view = DuanzhangQuyiGame.get_public_view(state, observer)
        self.assertTrue(view["hint_order"])
        self.assertEqual([board["char_position"] for board in view["boards"]], [0, 1])
        self.assertEqual([board["image_data"] for board in view["boards"]], [DRAWING_A, DRAWING_B])
        for pid in active_guessers(state):
            must_apply(state, pid, {"type": "submit_guess", "word": wrong_word(state)})
        self.assertEqual(state["guess_round"], 3)
        self.assertEqual(state["hint_color"], target % 4)
        self.assertEqual(DuanzhangQuyiGame.get_public_view(state, observer)["hint_color"], target % 4)
        for pid in active_guessers(state):
            must_apply(state, pid, {"type": "submit_guess", "word": wrong_word(state)})
        self.assertEqual(state["phase"], "round_over")
        for pid in state["drawers"]:
            self.assertEqual(state["scores"][pid], -DRAWER_PENALTY)
        self.assertEqual(state["round_result"]["target"], target)
        self.assertEqual(state["round_result"]["correct_guessers"], [])

    def test_first_round_hit_scores_two_points_and_ends_the_round(self):
        state = make_state(4)
        lock_word(state)
        submit_drawings(state)
        target = state["target"]
        players = active_guessers(state)
        winner = players[0]
        must_apply(state, winner, {"type": "submit_guess", "word": target})
        self.assertEqual(state["phase"], "guess")
        for pid in players[1:]:
            must_apply(state, pid, {"type": "submit_guess", "word": wrong_word(state)})
        self.assertEqual(state["phase"], "round_over")
        self.assertEqual(state["scores"][winner], POINTS_FIRST_ROUND)
        self.assertEqual(state["round_result"]["correct_guessers"], [winner])
        for pid in state["drawers"]:
            self.assertEqual(state["scores"][pid], 0)

    def test_later_round_hit_scores_one_point(self):
        state = make_state(4)
        lock_word(state)
        submit_drawings(state)
        target = state["target"]
        for pid in active_guessers(state):
            must_apply(state, pid, {"type": "submit_guess", "word": wrong_word(state)})
        self.assertEqual(state["guess_round"], 2)
        winner = active_guessers(state)[0]
        must_apply(state, winner, {"type": "submit_guess", "word": target})
        for pid in active_guessers(state):
            if pid != winner:
                must_apply(state, pid, {"type": "pass_guess"})
        self.assertEqual(state["phase"], "round_over")
        self.assertEqual(state["scores"][winner], POINTS_LATER_ROUND)

    def test_pass_is_logged_and_eliminated_words_cannot_be_reused(self):
        state = make_state(4)
        lock_word(state)
        submit_drawings(state)
        players = active_guessers(state)
        wrong = wrong_word(state)
        must_apply(state, players[0], {"type": "pass_guess"})
        for pid in players[1:]:
            must_apply(state, pid, {"type": "submit_guess", "word": wrong})
        self.assertEqual(state["guess_round"], 2)
        self.assertIn(wrong, state["eliminated"])
        self.assertTrue(any(entry["passed"] for entry in state["guess_log"]))
        _, error = apply(state, players[0], {"type": "submit_guess", "word": wrong})
        self.assertIsNotNone(error)

    def test_round_pause_waits_for_every_player(self):
        state = make_state(4)
        lock_word(state)
        submit_drawings(state)
        finish_round(state)
        self.assertEqual(state["phase"], "round_over")
        order = state["turn_order"]
        must_apply(state, order[0], {"type": "next_round"})
        self.assertEqual(state["phase"], "round_over")
        _, error = apply(state, order[0], {"type": "next_round"})
        self.assertIsNotNone(error)
        for pid in order[1:-1]:
            must_apply(state, pid, {"type": "next_round"})
        self.assertEqual(state["phase"], "round_over")
        must_apply(state, order[-1], {"type": "next_round"})
        self.assertEqual(state["phase"], "select")
        self.assertEqual(state["round"], 2)

    def test_final_results_need_every_player_to_confirm(self):
        state = make_state(3)
        while state["phase"] != "final":
            lock_word(state)
            submit_drawings(state)
            finish_round(state)
            if state["phase"] == "round_over":
                for pid in state["turn_order"]:
                    must_apply(state, pid, {"type": "next_round"})
        self.assertEqual(state["total_rounds"], 3)
        view = DuanzhangQuyiGame.get_public_view(state, state["turn_order"][0])
        self.assertIsNotNone(view["scoreboard"])
        order = state["turn_order"]
        for pid in order[:-1]:
            must_apply(state, pid, {"type": "confirm_end"})
            self.assertFalse(state["game_over"])
        must_apply(state, order[-1], {"type": "confirm_end"})
        self.assertTrue(state["game_over"])
        self.assertEqual(DuanzhangQuyiGame.get_legal_actions(state, order[0]), [])

    def test_two_player_mode_has_one_drawer_for_both_characters(self):
        state = make_state(2)
        drawer = state["drawers"][0]
        self.assertEqual(len(state["drawers"]), 1)
        must_apply(state, drawer, {"type": "propose_word", "word": 2, "char": 0})
        self.assertEqual(state["phase"], "draw")
        self.assertEqual(state["slot_drawers"], [drawer, drawer])
        submit_drawings(state)
        guesser = next(pid for pid in state["turn_order"] if pid != drawer)
        must_apply(state, guesser, {"type": "submit_guess", "word": 2})
        self.assertEqual(state["phase"], "round_over")
        self.assertEqual(state["scores"][guesser], POINTS_FIRST_ROUND)


class BotTests(unittest.TestCase):
    def test_all_bot_game_finishes_and_every_action_is_legal(self):
        validator = Draft7Validator(DUANZHANG_QUYI_ACTION_SCHEMA)
        for count in (2, 4):
            state = DuanzhangQuyiGame.init_game(None, make_players(count, bots=True))
            for _ in range(400):
                if state["game_over"]:
                    break
                moved = False
                for pid in state["turn_order"]:
                    action = DuanzhangQuyiGame.bot_move(state, pid)
                    if action is None:
                        continue
                    self.assertIn(action["type"], DuanzhangQuyiGame.get_legal_actions(state, pid))
                    self.assertTrue(validator.is_valid(action), action)
                    must_apply(state, pid, action)
                    moved = True
                if not moved:
                    self.fail("bots made no move in phase " + state["phase"])
            self.assertTrue(state["game_over"])
            self.assertEqual(len(state["history"]), state["total_rounds"])

    def test_bot_actions_never_echo_a_word(self):
        for action in (
            {"type": "propose_word", "word": 12, "char": 1},
            {"type": "submit_guess", "word": 12},
        ):
            self.assertEqual(app._public_bot_action("duanzhang_quyi", action), {"type": action["type"]})


class PersistenceTests(unittest.TestCase):
    def test_state_survives_a_json_round_trip(self):
        state = make_state(4)
        lock_word(state)
        submit_drawings(state)
        restored = DuanzhangQuyiGame.deserialize(json.loads(json.dumps(DuanzhangQuyiGame.serialize(state))))
        self.assertEqual(restored["phase"], "guess")
        self.assertEqual(sorted(restored["drawings"]), [0, 1])
        finish_round(restored)
        self.assertEqual(restored["phase"], "round_over")
        self.assertIn(restored["round_result"]["word"], [word for card in state["cards"] for word in card])
        view = DuanzhangQuyiGame.get_public_view(restored, restored["turn_order"][0])
        self.assertEqual(view["legal_actions"], ["next_round"])

    def test_reloaded_draw_phase_blocks_a_second_submission(self):
        state = make_state(4)
        lock_word(state, word=3, char=0)
        owner = state["slot_drawers"][0]
        must_apply(state, owner, {"type": "submit_drawing", "slot": 0, "image_data": DRAWING_A})
        restored = DuanzhangQuyiGame.deserialize(json.loads(json.dumps(DuanzhangQuyiGame.serialize(state))))
        _, error = apply(restored, owner, {"type": "submit_drawing", "slot": 0, "image_data": DRAWING_B})
        self.assertIsNotNone(error)


class MemoriesTests(unittest.TestCase):
    def test_memories_html_lists_words_drawings_and_room(self):
        state = make_state(3)
        lock_word(state)
        submit_drawings(state)
        finish_round(state)
        html = DuanzhangQuyiGame.download_memories(state, "room-42")
        for text in ("Download Memories", "room-42", state["round_result"]["word"], DRAWING_A, DRAWING_B, "Round 1"):
            self.assertIn(text, html)


class SchemaTests(unittest.TestCase):
    def test_action_schema_matches_implemented_actions(self):
        validator = Draft7Validator(DUANZHANG_QUYI_ACTION_SCHEMA)
        valid = [
            {"type": "propose_word", "word": 0, "char": 1},
            {"type": "accept_word"},
            {"type": "submit_drawing", "slot": 0, "image_data": DRAWING_A},
            {"type": "submit_guess", "word": 35},
            {"type": "pass_guess"},
            {"type": "next_round"},
            {"type": "confirm_end"},
        ]
        for action in valid:
            self.assertTrue(validator.is_valid(action), action)
        invalid = [
            {"type": "propose_word", "word": 36, "char": 0},
            {"type": "propose_word", "word": 0},
            {"type": "submit_drawing", "slot": 2, "image_data": DRAWING_A},
            {"type": "submit_guess", "word": "3"},
            {"type": "next_round", "unexpected": True},
            {"type": "unknown"},
        ]
        for action in invalid:
            self.assertFalse(validator.is_valid(action), action)

    def test_config_schema_accepts_only_supported_values(self):
        validator = Draft7Validator(DUANZHANG_QUYI_CONFIG_SCHEMA)
        self.assertTrue(validator.is_valid({"draw_cycles": 1, "draw_seconds": 0}))
        self.assertTrue(validator.is_valid({"draw_cycles": 2, "draw_seconds": 90}))
        self.assertFalse(validator.is_valid({"draw_cycles": 3}))
        self.assertFalse(validator.is_valid({"draw_seconds": 45}))
        self.assertFalse(validator.is_valid({"draw_cycles": 1, "extra": 1}))


class DuanzhangQuyiRoomTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.storage = TemporaryDirectory()
        self.patches = [patch.object(app, "sio", DummySio()), patch.object(app, "DATA_DIR", self.storage.name)]
        for active_patch in self.patches:
            active_patch.start()
        app.ROOMS.clear()
        app.SESSIONS.clear()
        await app.on_room_create("s0", {"name": "Alice", "game_type": "duanzhang_quyi"})
        self.room = app.ROOMS[app.SESSIONS["s0"]["room_id"]]
        for index, name in enumerate(("Bob", "Charlie"), 1):
            await app.on_room_join("s{0}".format(index), {"room_id": self.room.room_id, "name": name})
        for player in self.room.players:
            player.ready = True

    async def asyncTearDown(self):
        app.ROOMS.clear()
        app.SESSIONS.clear()
        for active_patch in reversed(self.patches):
            active_patch.stop()
        self.storage.cleanup()

    def _sid_map(self):
        return {
            session["player_id"]: sid
            for sid, session in app.SESSIONS.items()
            if session.get("room_id") == self.room.room_id
        }

    def _next_action(self, state, player_id):
        if not DuanzhangQuyiGame.get_legal_actions(state, player_id):
            return None
        phase = state["phase"]
        if phase == "select":
            proposal = state.get("proposal")
            if proposal:
                return {"type": "accept_word"} if proposal["proposer"] != player_id else None
            return {"type": "propose_word", "word": 0, "char": 0}
        if phase == "draw":
            for slot, owner in enumerate(state["slot_drawers"]):
                if owner == player_id and slot not in state["drawings"]:
                    return {"type": "submit_drawing", "slot": slot, "image_data": DRAWING_A if slot == 0 else DRAWING_B}
            return None
        if phase == "guess":
            target = state["target"]
            eliminated = set(state["eliminated"])
            first = active_guessers(state)[0]
            if player_id == first:
                return {"type": "submit_guess", "word": target}
            for index in range(CANDIDATE_COUNT):
                if index not in eliminated and index != target:
                    return {"type": "submit_guess", "word": index}
            return {"type": "pass_guess"}
        if phase == "round_over":
            return {"type": "next_round"}
        if phase == "final":
            return {"type": "confirm_end"}
        return None

    async def _play_until(self, stop_phase):
        sid_by_player = self._sid_map()
        for _ in range(400):
            state = self.room.game_state
            if state["phase"] == stop_phase:
                return
            acted = False
            for player_id in list(state["turn_order"]):
                action = self._next_action(state, player_id)
                if action is None:
                    continue
                await app.on_game_action(sid_by_player[player_id], {"action": action})
                acted = True
                break
            if not acted:
                self.fail("no legal action available in phase " + state["phase"])
        self.fail("game did not reach " + stop_phase)

    async def test_start_rejects_an_unsupported_config(self):
        await app.on_room_start("s0", {"config": {"draw_cycles": 3}})
        errors = [entry for entry in app.sio.emits if entry["event"] == "system:error"]
        self.assertTrue(errors)
        self.assertEqual(self.room.status, "lobby")

    async def test_room_flow_memories_and_confirmation_gate(self):
        await app.on_room_start("s0", {"config": {"draw_cycles": 1, "draw_seconds": 60}})
        self.assertEqual(self.room.status, "in_game")
        self.assertEqual(self.room.game_state["config"], {"draw_cycles": 1, "draw_seconds": 60})
        await self._play_until("final")
        state = self.room.game_state
        self.assertEqual(state["round"], 3)
        self.assertEqual(
            [entry for entry in app.sio.emits if entry["event"] == "system:error"],
            [],
        )
        app.sio.emits.clear()
        await app.on_room_reopen("s0", {})
        errors = [entry for entry in app.sio.emits if entry["event"] == "system:error"]
        self.assertTrue(any("confirm" in entry["payload"]["message"].lower() for entry in errors))
        sid_by_player = self._sid_map()
        order = list(state["turn_order"])
        await app.on_game_action(sid_by_player[order[0]], {"action": {"type": "confirm_end"}})
        self.assertFalse(state["game_over"])
        response = await app.download_room_memories(self.room.room_id)
        body = response.body.decode("utf-8")
        self.assertIn("Download Memories", body)
        self.assertIn(state["round_result"]["word"], body)
        for player_id in order[1:]:
            await app.on_game_action(sid_by_player[player_id], {"action": {"type": "confirm_end"}})
        self.assertTrue(state["game_over"])
        self.assertEqual(self.room.status, "game_over")

    async def test_emitted_views_keep_the_word_secret_from_guessers(self):
        await app.on_room_start("s0", {"config": {"draw_cycles": 1}})
        state = self.room.game_state
        drawers = list(state["drawers"])
        await app.on_game_action("s0", {"action": self._next_action(state, drawers[0])})
        app.sio.emits.clear()
        await app.on_game_action(self._sid_map()[drawers[1]], {"action": {"type": "accept_word"}})
        states = [entry for entry in app.sio.emits if entry["event"] == "game:state"]
        self.assertEqual(len(states), 3)
        drawer_ids = set(drawers)
        for entry in states:
            view = entry["payload"]["view"]
            self.assertEqual(view["phase"], "draw")
            if view["you"] in drawer_ids:
                self.assertIsNotNone(view["target"])
            else:
                self.assertIsNone(view["target"])
                self.assertIsNone(view["proposal"])


if __name__ == "__main__":
    unittest.main()
