import copy
import unittest

from jsonschema import Draft7Validator

from game.muffin_time import (
    ACTION_SCHEMA, ALL_KEYS, CARDS, CONFIG_SCHEMA, COUNTER_OPS, MAX_ROUNDS, MAX_TRAPS,
    MuffinTimeGame as Game,
)


KNOWN_OPS = {
    "draw", "draw_bottom", "draw_bear", "target_draw", "level_up", "level_down",
    "draw_and_target_draw", "take_discard", "look_top", "barbershop", "steal", "steal_each",
    "steal_same", "steal_all", "richest_give", "prev_all", "peek_take", "discard",
    "discard_all", "everyone_discard", "discard_kind", "discard_self", "discard_choice",
    "new_you", "keep_one", "give", "swap_hands", "redistribute", "skip_turn", "reverse",
    "extra_actions", "set_target", "no_win", "no_counters", "end_condition", "reset",
    "discard_all_traps", "return_traps", "take_trap", "lemon_purge", "give_this", "nothing",
    "mg_rps", "mg_coin", "mg_guess", "mg_winner_draw", "mg_loser_discard",
    "mg_report_discard", "passive_counter_immune", "passive_trim",
} | set(COUNTER_OPS)

TRIO = {
    "p0": ["die_potato", "a_robbery", "not_today"],
    "p1": ["muffin_time", "countdown", "nope", "is_this_yours", "magical_pony"],
    "p2": ["stolen_face", "do_a_book", "put_it_back"],
}


def make_state(count=3, seed=11):
    return Game.init_game({"seed": seed}, [
        {"player_id": "p{}".format(index), "name": "Player {}".format(index), "seat": index}
        for index in range(count)
    ])


def cards_of_kind(kind, start=0, stop=None):
    keys = [key for key in sorted(ALL_KEYS) if CARDS[key]["kind"] == kind]
    return keys[start:stop]


def build(hands, current="p0", seed=11):
    """A deterministic state: hands are fixed and every other card sits in the deck."""
    state = make_state(len(hands), seed)
    used = [key for keys in hands.values() for key in keys]
    if len(set(used)) != len(used):
        raise AssertionError("duplicate card keys in fixture")
    if not set(used) <= ALL_KEYS:
        raise AssertionError("unknown card keys: {}".format(sorted(set(used) - ALL_KEYS)))
    for pid, keys in hands.items():
        state["players"][pid]["hand"] = list(keys)
    state["deck"] = sorted(ALL_KEYS - set(used))
    state["discard"] = []
    state["removed"] = []
    state["current_turn"] = current
    state["round_anchor"] = current
    state["turn_state"] = {"trap_placed": False, "action_taken": False, "extra_actions": 0}
    return state


def act(state, kind, **fields):
    return {"type": kind, "game_token": state["game_token"],
            "window_id": state["window_id"], **fields}


def apply(state, pid, kind, **fields):
    events, error = Game.apply_action(state, pid, act(state, kind, **fields))
    if error:
        raise AssertionError("{} by {} failed: {}".format(kind, pid, error))
    return events


def reject(state, pid, kind, **fields):
    before = copy.deepcopy(state)
    events, error = Game.apply_action(state, pid, act(state, kind, **fields))
    if not error:
        raise AssertionError("{} by {} unexpectedly succeeded".format(kind, pid))
    if state != before or events:
        raise AssertionError("{} by {} changed the state on error".format(kind, pid))
    return error


def pass_windows(state, limit=200):
    """Pass every open reaction window and stop at the next choice or normal phase."""
    for _ in range(limit):
        if state["phase"] != "reaction":
            return
        pid = next(p for p in state["turn_order"]
                   if "pass" in Game.get_legal_actions(state, p))
        apply(state, pid, "pass")
    raise AssertionError("reaction windows did not close")


def settle(state, limit=400):
    """Pass every reaction window and answer every choice with the bot."""
    for _ in range(limit):
        if state["phase"] == "reaction":
            pid = next(p for p in state["turn_order"]
                       if "pass" in Game.get_legal_actions(state, p))
            apply(state, pid, "pass")
        elif state["phase"] == "choice":
            pid = next(p for p in state["turn_order"]
                       if "choose" in Game.get_legal_actions(state, p))
            move = Game.bot_move(state, pid)
            if move is None:
                raise AssertionError("bot had no choice move")
            _events, error = Game.apply_action(state, pid, move)
            if error:
                raise AssertionError("bot choice failed: {}".format(error))
        else:
            return
    raise AssertionError("settle did not finish")


def all_keys_in_play(state):
    seen = list(state["deck"]) + list(state["discard"]) + list(state["removed"])
    for player in state["players"].values():
        seen.extend(player["hand"])
        seen.extend(trap["key"] for trap in player["traps"])
    seen.extend(entry["key"] for entry in state["stack"])
    return seen


def place_trap_direct(state, pid, key):
    state["deck"].remove(key)
    state["players"][pid]["traps"].append({"key": key, "revealed": False})


def confirm_round(state):
    for pid in list(state["turn_order"]):
        apply(state, pid, "next_round")


class MuffinTimeTests(unittest.TestCase):
    def assert_conserved(self, state):
        seen = all_keys_in_play(state)
        self.assertEqual(len(seen), len(ALL_KEYS))
        self.assertEqual(set(seen), ALL_KEYS)

    def test_setup_counts_and_card_conservation(self):
        for count in range(2, 9):
            state = make_state(count)
            self.assertEqual(len(state["turn_order"]), count)
            for pid in state["turn_order"]:
                self.assertEqual(len(state["players"][pid]["hand"]), 3)
            self.assert_conserved(state)
            self.assertEqual(state["target_number"], 10)
            self.assertEqual(state["phase"], "playing")
        for bad in (0, 1, 9):
            with self.assertRaises(ValueError):
                make_state(bad)
        with self.assertRaises(ValueError):
            Game.init_game({"nope": 1}, [
                {"player_id": "a", "name": "A", "seat": 0},
                {"player_id": "b", "name": "B", "seat": 1},
            ])
        with self.assertRaises(ValueError):
            Game.init_game({}, [
                {"player_id": "a", "name": "A", "seat": 0},
                {"player_id": "a", "name": "A2", "seat": 1},
            ])

    def test_catalog_is_well_formed(self):
        self.assertEqual(len(CARDS), len(ALL_KEYS))
        banned = ("未核对", "占位", "TBD", "TODO", "placeholder")
        for key, card in CARDS.items():
            self.assertEqual(card["key"], key)
            self.assertIn(card["kind"], ("action", "counter", "trap"))
            self.assertTrue(card["name"] and card["name_zh"] and card["emoji"])
            self.assertTrue(card["text"]["en"] and card["text"]["zh"])
            self.assertIn(card["effect"]["op"], KNOWN_OPS)
            for field in ("name", "name_zh", "text"):
                value = card[field]
                text = value if isinstance(value, str) else " ".join(value.values())
                for word in banned:
                    self.assertNotIn(word, text)
            if card["kind"] in ("counter", "trap"):
                self.assertTrue(card.get("trigger"))
            needs = card.get("needs") or {}
            self.assertLessEqual(
                set(needs) - {"target", "targets", "mode", "number", "target_when"}, set())
        kinds = [card["kind"] for card in CARDS.values()]
        self.assertGreater(kinds.count("action"), 30)
        self.assertGreater(kinds.count("counter"), 10)
        self.assertGreater(kinds.count("trap"), 10)

    def test_turn_structure(self):
        state = build(TRIO)
        self.assertEqual(sorted(Game.get_legal_actions(state, "p0")),
                         ["draw", "place_trap", "play"])
        self.assertEqual(Game.get_legal_actions(state, "p1"), [])
        apply(state, "p0", "place_trap", card_id="a_robbery")
        self.assertEqual(len(state["players"]["p0"]["traps"]), 1)
        self.assertTrue(state["turn_state"]["trap_placed"])
        self.assertNotIn("place_trap", Game.get_legal_actions(state, "p0"))
        reject(state, "p0", "place_trap", card_id="a_robbery")
        apply(state, "p0", "draw")
        self.assertEqual(len(state["players"]["p0"]["hand"]), 3)
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(state["phase"], "playing")
        self.assert_conserved(state)

    def test_trap_limit_requires_replacement(self):
        state = build({
            "p0": ["lol_out_loud", "not_today", "magical_pony"],
            "p1": ["muffin_time", "countdown", "nope"],
            "p2": ["stolen_face", "is_this_yours", "put_it_back"],
        })
        for key in ("a_robbery", "comedy", "magic_word"):
            place_trap_direct(state, "p0", key)
        self.assertEqual(len(state["players"]["p0"]["traps"]), MAX_TRAPS)
        reject(state, "p0", "place_trap", card_id="lol_out_loud")
        reject(state, "p0", "place_trap", card_id="lol_out_loud", replace_index=MAX_TRAPS)
        apply(state, "p0", "place_trap", card_id="lol_out_loud", replace_index=1)
        self.assertEqual(len(state["players"]["p0"]["traps"]), MAX_TRAPS)
        self.assertEqual([trap["key"] for trap in state["players"]["p0"]["traps"]],
                         ["a_robbery", "magic_word", "lol_out_loud"])
        self.assertIn("comedy", state["discard"])
        self.assert_conserved(state)

    def test_reaction_window_needs_everyone(self):
        state = build(TRIO)
        apply(state, "p0", "play", card_id="die_potato", target_id="p1")
        self.assertEqual(state["phase"], "reaction")
        self.assertEqual(state["pending"]["passed"], ["p0"])
        view = Game.get_public_view(state, "p2")
        self.assertEqual(view["pending"]["waiting"], ["p1", "p2"])
        self.assertNotIn("pass", Game.get_legal_actions(state, "p0"))
        apply(state, "p1", "pass")
        self.assertEqual(state["phase"], "reaction")
        apply(state, "p2", "pass")
        self.assertEqual(state["phase"], "choice")
        self.assertEqual(state["choice"]["player_id"], "p1")

    def test_reaction_window_resolves_after_everyone_passes(self):
        state = build({
            "p0": ["got_your_nose", "a_robbery", "not_today"],
            "p1": ["muffin_time", "countdown", "nope", "is_this_yours", "magical_pony"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        apply(state, "p0", "play", card_id="got_your_nose", target_id="p1")
        self.assertEqual(state["phase"], "reaction")
        apply(state, "p1", "pass")
        self.assertEqual(state["phase"], "reaction")
        apply(state, "p2", "pass")
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["current_turn"], "p1")
        self.assertEqual(len(state["players"]["p0"]["hand"]), 3)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 4)
        self.assert_conserved(state)

    def test_counters_cancel_steal(self):
        state = build({
            "p0": ["got_your_nose", "a_robbery", "not_today"],
            "p1": ["muffin_time", "countdown", "nope", "is_this_yours", "magical_pony"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        apply(state, "p0", "play", card_id="got_your_nose", target_id="p1")
        apply(state, "p1", "counter", card_id="nope")
        self.assertEqual(state["phase"], "reaction")
        self.assertEqual(Game.get_public_view(state, "p1")["pending"]["waiting"], ["p0", "p2"])
        settle(state)
        self.assertEqual(len(state["players"]["p0"]["hand"]), 2)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 4)
        self.assertIn("got_your_nose", state["discard"])
        self.assertIn("nope", state["discard"])
        self.assert_conserved(state)

    def test_counter_dispositions(self):
        cases = [
            ("put_it_back", "p0"),      # the card returns to its owner's hand
            ("no", "p1"),               # the countering player takes it
            ("no_one_likes_you", "removed"),
        ]
        for counter, destination in cases:
            state = build({
                "p0": ["got_your_nose", "a_robbery", "not_today"],
                "p1": ["put_it_back", "no", "no_one_likes_you"],
                "p2": ["stolen_face", "do_a_book", "pointless"],
            })
            apply(state, "p0", "play", card_id="got_your_nose", target_id="p2")
            apply(state, "p1", "counter", card_id=counter)
            settle(state)
            if destination == "p0":
                self.assertIn("got_your_nose", state["players"]["p0"]["hand"])
            elif destination == "p1":
                self.assertIn("got_your_nose", state["players"]["p1"]["hand"])
            else:
                self.assertIn("got_your_nose", state["removed"])
                self.assertNotIn("got_your_nose", state["discard"])
            self.assertEqual(len(state["players"]["p2"]["hand"]), 3)
            self.assert_conserved(state)

    def test_counter_chain_cancels_the_counter(self):
        state = build({
            "p0": ["muffin_time", "a_robbery"],
            "p1": ["not_today", "countdown"],
            "p2": ["catch_the_knife", "do_a_book"],
        })
        apply(state, "p0", "play", card_id="muffin_time")
        apply(state, "p1", "counter", card_id="not_today")
        apply(state, "p2", "counter", card_id="catch_the_knife")
        settle(state)
        self.assertEqual(len(state["players"]["p0"]["hand"]), 6)
        self.assert_conserved(state)

    def test_minigames_are_not_counterable(self):
        state = build({
            "p0": ["mystery_button", "a_robbery", "not_today"],
            "p1": ["muffin_time", "countdown", "nope"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        apply(state, "p0", "play", card_id="mystery_button")
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["current_turn"], "p1")
        self.assertNotIn("counter", Game.get_legal_actions(state, "p1"))
        self.assert_conserved(state)

    def test_trap_you_fool_cancels_discard(self):
        state = build(TRIO)
        place_trap_direct(state, "p1", "you_fool")
        apply(state, "p0", "play", card_id="die_potato", target_id="p1")
        apply(state, "p1", "flip_trap", trap_index=0)
        pass_windows(state)
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(len(state["players"]["p1"]["hand"]), 5)
        self.assertEqual(state["players"]["p1"]["traps"], [])
        self.assertIn("you_fool", state["discard"])
        self.assert_conserved(state)

    def test_trap_upside_down_redirects_to_the_actor(self):
        state = build({
            "p0": ["die_potato", "a_robbery", "not_today", "pointless", "falling_up"],
            "p1": ["muffin_time", "countdown", "nope"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        place_trap_direct(state, "p1", "upside_down")
        apply(state, "p0", "play", card_id="die_potato", target_id="p1")
        apply(state, "p1", "flip_trap", trap_index=0)
        pass_windows(state)
        self.assertEqual(state["phase"], "choice")
        self.assertEqual(state["choice"]["player_id"], "p0")
        self.assertEqual(state["choice"]["count"], 3)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 3)
        apply(state, "p0", "choose", choice_id=state["choice"]["id"],
              card_ids=["a_robbery", "not_today", "pointless"])
        self.assertEqual(state["players"]["p0"]["hand"], ["falling_up"])
        self.assert_conserved(state)

    def test_trap_needles_cancels_and_steals(self):
        state = build({
            "p0": ["got_your_nose", "a_robbery", "not_today", "pointless", "falling_up"],
            "p1": ["muffin_time", "countdown", "nope"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        place_trap_direct(state, "p1", "needles")
        apply(state, "p0", "play", card_id="got_your_nose", target_id="p1")
        apply(state, "p1", "flip_trap", trap_index=0)
        pass_windows(state)
        self.assertEqual(len(state["players"]["p0"]["hand"]), 0)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 7)
        self.assertEqual(state["players"]["p1"]["traps"], [])
        self.assert_conserved(state)

    def test_super_guy_blocks_counters(self):
        state = build({
            "p0": ["muffin_time", "a_robbery"],
            "p1": ["not_today", "countdown"],
            "p2": ["stolen_face", "do_a_book"],
        })
        place_trap_direct(state, "p0", "super_guy")
        apply(state, "p0", "play", card_id="muffin_time")
        apply(state, "p1", "counter", card_id="not_today")
        settle(state)
        self.assertEqual(len(state["players"]["p0"]["hand"]), 6)
        self.assertTrue(any(row["type"] == "counter_ignored" for row in state["history"]))
        self.assert_conserved(state)

    def test_card_sick_trims_hand(self):
        state = build({
            "p0": cards_of_kind("action", 0, 12),
            "p1": cards_of_kind("action", 40, 43),
            "p2": cards_of_kind("action", 43, 46),
        })
        place_trap_direct(state, "p0", "card_sick")
        apply(state, "p0", "draw")
        self.assertEqual(len(state["players"]["p0"]["hand"]), state["target_number"])
        self.assert_conserved(state)

    def test_shout_and_win(self):
        state = build({
            "p0": cards_of_kind("action", 0, 9),
            "p1": cards_of_kind("action", 40, 43),
        })
        apply(state, "p0", "draw")
        self.assertEqual(len(state["players"]["p0"]["hand"]), 10)
        self.assertEqual(state["current_turn"], "p1")
        self.assertIn("shout", Game.get_legal_actions(state, "p0"))
        apply(state, "p0", "shout")
        self.assertTrue(state["players"]["p0"]["declared"])
        self.assertNotIn("shout", Game.get_legal_actions(state, "p0"))
        apply(state, "p1", "draw")
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["winner_ids"], ["p0"])
        self.assertEqual(state["win_reason"], "muffin_time")
        self.assertEqual(state["final_summary"]["winners"], ["p0"])

    def test_declared_is_cleared_when_hand_changes(self):
        state = build({
            "p0": cards_of_kind("action", 0, 10),
            "p1": ["got_your_nose", "nope", "you_fool"],
            "p2": cards_of_kind("action", 40, 43),
        }, current="p1")
        state["players"]["p0"]["declared"] = True
        apply(state, "p1", "play", card_id="got_your_nose", target_id="p0")
        settle(state)
        self.assertEqual(len(state["players"]["p0"]["hand"]), 9)
        self.assertFalse(state["players"]["p0"]["declared"])

    def test_no_win_lock_blocks_and_expires(self):
        state = build({
            "p0": cards_of_kind("action", 0, 10),
            "p1": ["hold_your_horses", "nope", "you_fool"],
        }, current="p1")
        state["players"]["p0"]["declared"] = True
        apply(state, "p1", "play", card_id="hold_your_horses")
        settle(state)
        self.assertEqual(state["locks"]["no_win"], "p1")
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["current_turn"], "p0")
        self.assertTrue(any(row["type"] == "win_blocked" for row in state["history"]))
        apply(state, "p0", "draw")
        self.assertFalse(state["players"]["p0"]["declared"])
        self.assertEqual(state["phase"], "round_review")
        confirm_round(state)
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["current_turn"], "p1")
        self.assertIsNone(state["locks"]["no_win"])

    def test_discard_choice(self):
        state = build(TRIO)
        apply(state, "p0", "play", card_id="die_potato", target_id="p1")
        pass_windows(state)
        self.assertEqual(state["phase"], "choice")
        self.assertEqual(state["choice"]["kind"], "discard")
        self.assertEqual(state["choice"]["count"], 3)
        choice_id = state["choice"]["id"]
        reject(state, "p1", "choose", choice_id=choice_id, card_ids=["muffin_time"])
        reject(state, "p1", "choose", choice_id=choice_id,
               card_ids=["muffin_time", "countdown", "a_robbery"])
        apply(state, "p1", "choose", choice_id=choice_id,
              card_ids=["muffin_time", "countdown", "nope"])
        self.assertEqual(state["players"]["p1"]["hand"], ["is_this_yours", "magical_pony"])
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["current_turn"], "p1")
        self.assert_conserved(state)

    def test_give_choice_moves_cards(self):
        state = build({
            "p0": ["piece_of_me", "a_robbery", "not_today"],
            "p1": ["muffin_time", "countdown", "nope"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        apply(state, "p0", "play", card_id="piece_of_me", target_id="p1")
        pass_windows(state)
        self.assertEqual(state["choice"]["kind"], "give")
        choice_id = state["choice"]["id"]
        apply(state, "p0", "choose", choice_id=choice_id, card_ids=["a_robbery", "not_today"])
        self.assertEqual(state["players"]["p0"]["hand"], [])
        self.assertIn("a_robbery", state["players"]["p1"]["hand"])
        self.assertIn("not_today", state["players"]["p1"]["hand"])
        self.assert_conserved(state)

    def test_look_top_and_peek_take_are_private(self):
        state = build({
            "p0": ["homework", "invisible_billy", "not_today"],
            "p1": ["muffin_time", "countdown", "nope", "die_potato"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        top5 = state["deck"][:5]
        apply(state, "p0", "play", card_id="homework")
        pass_windows(state)
        self.assertEqual(state["choice"]["kind"], "look_top")
        self.assertEqual(state["choice"]["cards"], top5)
        own = Game.get_public_view(state, "p0")
        other = Game.get_public_view(state, "p1")
        self.assertEqual(own["choice"]["cards"], top5)
        self.assertEqual(other["choice"]["cards"], [])
        self.assertFalse(other["choice"]["your_turn"])
        apply(state, "p0", "choose", choice_id=state["choice"]["id"], card_ids=[top5[2]])
        self.assertIn(top5[2], state["players"]["p0"]["hand"])
        self.assertNotIn(top5[2], state["deck"])
        self.assert_conserved(state)

        state = build({
            "p0": ["invisible_billy", "a_robbery", "not_today"],
            "p1": ["muffin_time", "countdown", "nope", "die_potato"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        apply(state, "p0", "play", card_id="invisible_billy", target_id="p1")
        pass_windows(state)
        self.assertEqual(state["choice"]["kind"], "peek_take")
        self.assertEqual(sorted(state["choice"]["cards"]), sorted(state["players"]["p1"]["hand"]))
        self.assertEqual(Game.get_public_view(state, "p1")["choice"]["cards"], [])
        apply(state, "p0", "choose", choice_id=state["choice"]["id"], card_ids=["countdown"])
        self.assertIn("countdown", state["players"]["p0"]["hand"])
        self.assertNotIn("countdown", state["players"]["p1"]["hand"])
        self.assert_conserved(state)

    def test_take_trap_is_private(self):
        state = build({
            "p0": ["mine_now", "a_robbery", "not_today"],
            "p1": ["muffin_time", "countdown", "nope"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        place_trap_direct(state, "p1", "comedy")
        apply(state, "p0", "play", card_id="mine_now", target_id="p1")
        pass_windows(state)
        self.assertEqual(state["choice"]["kind"], "take_trap")
        self.assertEqual(Game.get_public_view(state, "p0")["choice"]["cards"], ["comedy"])
        self.assertEqual(Game.get_public_view(state, "p1")["choice"]["cards"], [])
        apply(state, "p0", "choose", choice_id=state["choice"]["id"], card_ids=["comedy"])
        self.assertIn("comedy", state["players"]["p0"]["hand"])
        self.assertEqual(state["players"]["p1"]["traps"], [])
        taken = [row for row in state["history"] if row["type"] == "trap_taken"]
        self.assertEqual(len(taken), 1)
        self.assertNotIn("card", taken[0])
        self.assert_conserved(state)

    def test_keep_one_and_rps_and_report(self):
        state = build({
            "p0": ["only_one", "joust_time", "alphabet", "not_today"],
            "p1": ["muffin_time", "countdown", "nope", "die_potato"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        apply(state, "p0", "play", card_id="only_one")
        pass_windows(state)
        self.assertEqual(state["choice"]["kind"], "keep_one")
        settle(state)
        for pid in state["turn_order"]:
            self.assertEqual(len(state["players"][pid]["hand"]), 1)
        self.assert_conserved(state)

        state = build({
            "p0": ["joust_time", "alphabet", "not_today", "a_robbery"],
            "p1": ["muffin_time", "countdown", "nope", "die_potato"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        apply(state, "p0", "play", card_id="joust_time", target_id="p1")
        self.assertEqual(state["phase"], "choice")
        self.assertEqual(state["choice"]["kind"], "rps")
        choice_id = state["choice"]["id"]
        apply(state, "p0", "choose", choice_id=choice_id, option="rock")
        self.assertEqual(state["phase"], "choice")
        apply(state, "p1", "choose", choice_id=choice_id, option="rock")
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["current_turn"], "p1")
        self.assert_conserved(state)

        state = build({
            "p0": ["alphabet", "joust_time", "not_today", "a_robbery"],
            "p1": ["muffin_time", "countdown", "nope", "die_potato"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        apply(state, "p0", "play", card_id="alphabet", target_id="p1")
        self.assertEqual(state["choice"]["kind"], "option")
        choice_id = state["choice"]["id"]
        apply(state, "p1", "choose", choice_id=choice_id, option="fail")
        self.assertEqual(state["choice"]["kind"], "discard")
        settle(state)
        self.assertEqual(len(state["players"]["p1"]["hand"]), 1)
        self.assert_conserved(state)

    def test_extra_actions_and_direction(self):
        state = build({
            "p0": ["muffin_factory", "magical_pony", "screw_gravity", "falling_up"],
            "p1": ["muffin_time", "countdown", "nope"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        apply(state, "p0", "play", card_id="muffin_factory")
        pass_windows(state)
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["current_turn"], "p0")
        self.assertEqual(state["turn_state"]["extra_actions"], 2)
        apply(state, "p0", "play", card_id="magical_pony")
        pass_windows(state)
        self.assertEqual(state["current_turn"], "p0")
        self.assertEqual(state["turn_state"]["extra_actions"], 1)
        apply(state, "p0", "play", card_id="screw_gravity")
        pass_windows(state)
        self.assertEqual(state["current_turn"], "p1")
        apply(state, "p1", "play", card_id="muffin_time")
        pass_windows(state)
        self.assertEqual(state["current_turn"], "p2")
        apply(state, "p2", "draw")
        self.assertEqual(state["phase"], "round_review")
        confirm_round(state)
        self.assertEqual(state["current_turn"], "p0")
        apply(state, "p0", "play", card_id="falling_up")
        pass_windows(state)
        self.assertEqual(state["direction"], -1)
        self.assertEqual(state["current_turn"], "p2")
        self.assert_conserved(state)

    def test_round_review_pause_and_counter(self):
        state = build({
            "p0": cards_of_kind("action", 0, 3),
            "p1": cards_of_kind("action", 10, 13),
        })
        self.assertEqual(state["turn_number"], 1)
        apply(state, "p0", "draw")
        self.assertEqual(state["turn_number"], 2)
        self.assertEqual(state["phase"], "playing")
        apply(state, "p1", "draw")
        self.assertEqual(state["phase"], "round_review")
        self.assertEqual(state["turn_number"], 3)
        self.assertEqual(state["round_summary"]["next_player"], "p0")
        self.assertEqual(Game.get_legal_actions(state, "p0"), ["next_round"])
        apply(state, "p0", "next_round")
        self.assertEqual(state["phase"], "round_review")
        self.assertEqual(state["ready"], ["p0"])
        self.assertEqual(Game.get_legal_actions(state, "p0"), [])
        apply(state, "p1", "next_round")
        self.assertEqual(state["phase"], "playing")
        self.assertEqual(state["round"], 2)
        self.assertEqual(state["current_turn"], "p0")
        self.assertEqual(state["turn_number"], 3)

    def test_final_review_requires_everyone(self):
        state = build({
            "p0": cards_of_kind("action", 0, 10),
            "p1": cards_of_kind("action", 20, 23),
            "p2": cards_of_kind("action", 40, 43),
        }, current="p2")
        state["players"]["p0"]["declared"] = True
        apply(state, "p2", "draw")
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["winner_ids"], ["p0"])
        for pid in ("p0", "p1", "p2"):
            self.assertEqual(Game.get_legal_actions(state, pid), ["confirm_end"])
        apply(state, "p0", "confirm_end")
        apply(state, "p1", "confirm_end")
        self.assertEqual(state["phase"], "final_review")
        self.assertFalse(state["game_over"])
        apply(state, "p2", "confirm_end")
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        for pid in ("p0", "p1", "p2"):
            self.assertEqual(Game.get_legal_actions(state, pid), [])

    def test_round_limit_ends_game(self):
        state = build({
            "p0": cards_of_kind("action", 0, 3),
            "p1": cards_of_kind("action", 10, 15),
        })
        state["round"] = MAX_ROUNDS
        apply(state, "p0", "draw")
        apply(state, "p1", "draw")
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["win_reason"], "round_limit")
        self.assertEqual(state["winner_ids"], ["p1"])
        self.assert_conserved(state)

    def test_reset_conserves_cards(self):
        state = build({
            "p0": ["im_crazy", "a_robbery", "not_today"],
            "p1": ["muffin_time", "countdown", "nope", "is_this_yours", "magical_pony"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        place_trap_direct(state, "p1", "you_fool")
        apply(state, "p0", "play", card_id="im_crazy")
        settle(state)
        self.assert_conserved(state)
        for pid in state["turn_order"]:
            self.assertEqual(len(state["players"][pid]["hand"]), 3)
            self.assertEqual(state["players"][pid]["traps"], [])
        self.assertEqual(state["current_turn"], "p1")

    def test_privacy_of_hidden_information(self):
        state = build({
            "p0": ["time_of_death", "a_robbery", "not_today"],
            "p1": ["muffin_time", "countdown", "nope"],
            "p2": ["stolen_face", "do_a_book", "put_it_back"],
        })
        place_trap_direct(state, "p0", "comedy")
        own = Game.get_public_view(state, "p0")
        other = Game.get_public_view(state, "p1")
        self.assertEqual(own["players"][0]["traps"][0]["key"], "comedy")
        self.assertIsNone(other["players"][0]["traps"][0]["key"])
        self.assertEqual(other["hand"], state["players"]["p1"]["hand"])
        self.assertNotIn("time_of_death", other["hand"])
        apply(state, "p0", "play", card_id="time_of_death", number=7)
        self.assertIsNone(Game.get_public_view(state, "p1")["pending"]["entry"]["number"])
        self.assertEqual(Game.get_public_view(state, "p0")["pending"]["entry"]["number"], 7)

    def test_serialize_roundtrip_and_rejects_bad_saves(self):
        state = build(TRIO)
        apply(state, "p0", "play", card_id="die_potato", target_id="p1")
        restored = Game.deserialize(Game.serialize(state))
        self.assertEqual(restored, state)
        self.assertEqual(Game.get_public_view(restored, "p1"), Game.get_public_view(state, "p1"))
        broken = copy.deepcopy(state)
        broken["deck"].pop()
        with self.assertRaises(ValueError):
            Game.deserialize(broken)
        broken = copy.deepcopy(state)
        broken["version"] = 99
        with self.assertRaises(ValueError):
            Game.deserialize(broken)

    def test_stale_and_illegal_actions(self):
        state = build(TRIO)
        before = copy.deepcopy(state)
        _events, error = Game.apply_action(state, "p0", {
            "type": "draw", "game_token": "wrong", "window_id": state["window_id"]})
        self.assertTrue(error)
        _events, error = Game.apply_action(state, "p0", {
            "type": "draw", "game_token": state["game_token"],
            "window_id": state["window_id"] + 5})
        self.assertTrue(error)
        _events, error = Game.apply_action(state, "p1", act(state, "draw"))
        self.assertTrue(error)
        _events, error = Game.apply_action(state, "nobody", act(state, "draw"))
        self.assertTrue(error)
        reject(state, "p0", "play", card_id="not_today")
        reject(state, "p0", "play", card_id="die_potato")
        reject(state, "p0", "place_trap", card_id="die_potato")
        reject(state, "p0", "flip_trap", trap_index=0)
        self.assertEqual(state, before)

    def test_bot_plays_full_games(self):
        for count, seed in ((2, 1), (2, 4), (4, 2), (8, 3)):
            state = make_state(count, seed)
            steps = 0
            while not state["game_over"] and steps < 20000:
                moved = False
                for pid in state["turn_order"]:
                    if not Game.get_legal_actions(state, pid):
                        continue
                    move = Game.bot_move(state, pid)
                    if move is None:
                        continue
                    _events, error = Game.apply_action(state, pid, move)
                    if error:
                        raise AssertionError("bot move rejected: {} {}".format(move, error))
                    self.assert_conserved(state)
                    steps += 1
                    moved = True
                    break
                if not moved:
                    raise AssertionError("bot game stalled in phase {}".format(state["phase"]))
            self.assertTrue(state["game_over"], (count, seed, state["phase"]))
            self.assertTrue(state["winner_ids"])
            self.assert_conserved(state)

    def test_schema_accepts_real_actions(self):
        validator = Draft7Validator(ACTION_SCHEMA)
        validator.check_schema(ACTION_SCHEMA)
        state = make_state(3)
        base = {"game_token": state["game_token"], "window_id": state["window_id"]}
        for kind, fields in (("draw", {}), ("place_trap", {"card_id": "a_robbery"}),
                             ("play", {"card_id": "got_your_nose", "target_id": "p1"}),
                             ("choose", {"choice_id": 1, "card_ids": ["a_robbery"]}),
                             ("shout", {}), ("pass", {}), ("next_round", {}),
                             ("confirm_end", {})):
            validator.validate({"type": kind, **base, **fields})
        with self.assertRaises(Exception):
            validator.validate({"type": "draw"})
        with self.assertRaises(Exception):
            validator.validate({"type": "nope", **base})
        config_validator = Draft7Validator(CONFIG_SCHEMA)
        config_validator.validate({})
        config_validator.validate({"seed": 5})


if __name__ == "__main__":
    unittest.main()
