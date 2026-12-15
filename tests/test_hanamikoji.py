import copy
import json
import random
import time
import unittest
from collections import Counter

from game import HanamikojiGame, get_game
from game.hanamikoji import ACTIONS, ACTION_CARDS, CHARM, KINDS, MAX_ROUNDS, _score_round


def make_game(seed=7):
    random.seed(seed)
    return HanamikojiGame.init_game({}, [
        {"player_id": "a", "name": "A", "seat": 0},
        {"player_id": "b", "name": "B", "seat": 1},
    ])


def act(state, actor, action_type="act", **fields):
    events, error = HanamikojiGame.apply_action(state, actor, {
        "type": action_type, "revision": state["revision"], **fields,
    })
    if error:
        raise AssertionError(error)
    return events


def play_action(state, actor, name, cards=None):
    ids = cards if cards is not None else [card["id"] for card in state["players"][actor]["hand"]][:ACTION_CARDS[name]]
    fields = {"action": name, "cards": ids}
    if name == "competition":
        fields["groups"] = [ids[:2], ids[2:]]
    act(state, actor, **fields)


def play_round(state):
    """Play every remaining turn of the round with the first legal option."""
    guard = 0
    while state["phase"] in ("action", "choose") and guard < 40:
        guard += 1
        if state["phase"] == "action":
            actor = state["active_player"]
            name = next(action for action in ACTIONS if not state["players"][actor]["actions_used"][action])
            play_action(state, actor, name)
        else:
            pending = state["pending"]
            cards = [pending["cards"][0]["id"]] if pending["type"] == "gift" else [card["id"] for card in pending["groups"][0]]
            act(state, pending["chooser"], "choose", cards=cards)
    return state


def finish_round(state):
    play_round(state)
    for player_id in state["turn_order"]:
        act(state, player_id, "continue")


def random_move(state, player_id):
    legal = HanamikojiGame.get_legal_actions(state, player_id)
    if "confirm" in legal or "continue" in legal:
        return {"type": "confirm" if "confirm" in legal else "continue", "revision": state["revision"]}
    if "choose" in legal:
        pending = state["pending"]
        options = [[card["id"]] for card in pending["cards"]] if pending["type"] == "gift" else [[card["id"] for card in group] for group in pending["groups"]]
        return {"type": "choose", "revision": state["revision"], "cards": random.choice(options)}
    unused = [name for name in ACTIONS if not state["players"][player_id]["actions_used"][name]]
    name = random.choice(unused)
    ids = [card["id"] for card in random.sample(state["players"][player_id]["hand"], ACTION_CARDS[name])]
    payload = {"type": "act", "revision": state["revision"], "action": name, "cards": ids}
    if name == "competition":
        payload["groups"] = [ids[:2], ids[2:]]
    return payload


class HanamikojiRulesTests(unittest.TestCase):
    def test_deck_deal_and_registration(self):
        self.assertIs(get_game("hanamikoji").module, HanamikojiGame)
        state = make_game()
        self.assertEqual(state["phase"], "action")
        self.assertEqual(state["turn"], 1)
        self.assertEqual(state["round"], 1)
        self.assertEqual(len(state["deck"]), 7)
        self.assertEqual(len(state["removed"]), 1)
        hands = {player_id: len(player["hand"]) for player_id, player in state["players"].items()}
        self.assertEqual(hands[state["active_player"]], 7)
        self.assertEqual(hands[state["start_player"]], 7)
        self.assertEqual(sorted(hands.values()), [6, 7])
        cards = state["removed"] + state["deck"] + [card for player in state["players"].values() for card in player["hand"]]
        self.assertEqual(len(cards), 21)
        self.assertEqual(len({card["id"] for card in cards}), 21)
        self.assertEqual(Counter(card["kind"] for card in cards), Counter(CHARM))
        self.assertTrue(all(kind not in card["id"] for card in cards for kind in KINDS))
        self.assertEqual(state["favor"], dict.fromkeys(KINDS))
        for players in ([{"player_id": "a"}], [{"player_id": "a"}, {"player_id": "a"}], [{"player_id": "a"}, {"player_id": "b"}, {"player_id": "c"}]):
            with self.assertRaises(ValueError):
                HanamikojiGame.init_game({}, players)
        with self.assertRaises(ValueError):
            HanamikojiGame.init_game({"seed": 1}, [{"player_id": "a"}, {"player_id": "b"}])

    def test_draw_happens_before_every_action(self):
        state = make_game()
        first = state["active_player"]
        self.assertEqual(state["drawn"]["player"], first)
        play_action(state, first, "secret")
        second = state["active_player"]
        self.assertNotEqual(first, second)
        self.assertEqual(state["turn"], 2)
        self.assertEqual(state["drawn"]["player"], second)
        self.assertEqual(len(state["deck"]), 6)
        view = HanamikojiGame.get_public_view(state, second)
        self.assertIn(view["drawn_card_id"], [card["id"] for card in view["hand"]])
        self.assertIsNone(HanamikojiGame.get_public_view(state, first)["drawn_card_id"])

    def test_secret_is_hidden_until_scoring(self):
        state = make_game()
        actor = state["active_player"]
        other = next(player_id for player_id in state["turn_order"] if player_id != actor)
        card = state["players"][actor]["hand"][0]
        play_action(state, actor, "secret", [card["id"]])
        self.assertEqual(state["players"][actor]["secret"], card)
        self.assertNotIn(card, state["players"][actor]["hand"])
        own_view = HanamikojiGame.get_public_view(state, actor)
        self.assertEqual(own_view["secret"], card)
        self.assertTrue(next(player for player in own_view["players"] if player["player_id"] == actor)["has_secret"])
        other_view = HanamikojiGame.get_public_view(state, other)
        self.assertIsNone(other_view["secret"])
        self.assertTrue(next(player for player in other_view["players"] if player["player_id"] == actor)["has_secret"])
        self.assertNotIn(card["id"], json.dumps(other_view))
        play_round(state)
        self.assertEqual(state["phase"], "round_end")
        self.assertIsNone(state["players"][actor]["secret"])
        self.assertEqual(state["last_result"]["revealed"][actor], card["kind"])
        self.assertIn(card, state["players"][actor]["table"][card["kind"]])

    def test_tradeoff_cards_leave_the_round(self):
        state = make_game()
        actor = state["active_player"]
        cards = state["players"][actor]["hand"][:2]
        play_action(state, actor, "tradeoff", [card["id"] for card in cards])
        self.assertEqual(state["players"][actor]["tradeoff"], cards)
        self.assertEqual(len(state["players"][actor]["hand"]), 5)
        other = next(player_id for player_id in state["turn_order"] if player_id != actor)
        self.assertNotIn(cards[0]["id"], json.dumps(HanamikojiGame.get_public_view(state, other)))
        play_round(state)
        placed = [card["id"] for player in state["players"].values() for row in player["table"].values() for card in row]
        self.assertFalse({card["id"] for card in cards} & set(placed))
        self.assertEqual(state["last_result"]["tradeoff"][actor], 2)
        self.assertEqual(state["players"][actor]["tradeoff"], [])

    def test_gift_gives_the_chooser_one_card(self):
        state = make_game()
        actor = state["active_player"]
        chooser = next(player_id for player_id in state["turn_order"] if player_id != actor)
        cards = state["players"][actor]["hand"][:3]
        play_action(state, actor, "gift", [card["id"] for card in cards])
        self.assertEqual(state["phase"], "choose")
        self.assertEqual(state["pending"]["chooser"], chooser)
        self.assertEqual(HanamikojiGame.get_legal_actions(state, chooser), ["choose"])
        self.assertEqual(HanamikojiGame.get_legal_actions(state, actor), [])
        self.assertEqual(HanamikojiGame.get_public_view(state, chooser)["pending"]["cards"], cards)
        act(state, chooser, "choose", cards=[cards[1]["id"]])
        self.assertEqual(state["players"][chooser]["table"][cards[1]["kind"]], [cards[1]])
        self.assertEqual(state["players"][actor]["table"][cards[0]["kind"]], [cards[0]])
        self.assertEqual(state["players"][actor]["table"][cards[2]["kind"]], [cards[2]])
        self.assertEqual(state["phase"], "action")
        self.assertEqual(state["active_player"], chooser)
        entry = state["log"][-1]
        self.assertEqual(entry["action"], "gift")
        self.assertEqual(entry["chosen"], [cards[1]["kind"]])
        self.assertEqual(sorted(entry["kept"]), sorted([cards[0]["kind"], cards[2]["kind"]]))

    def test_competition_gives_the_chooser_one_pair(self):
        state = make_game()
        actor = state["active_player"]
        chooser = next(player_id for player_id in state["turn_order"] if player_id != actor)
        cards = state["players"][actor]["hand"][:4]
        ids = [card["id"] for card in cards]
        act(state, actor, action="competition", cards=ids, groups=[ids[:2], ids[2:]])
        self.assertEqual(state["pending"]["groups"], [cards[:2], cards[2:]])
        act(state, chooser, "choose", cards=[ids[3], ids[2]])
        self.assertEqual(state["players"][chooser]["table"][cards[2]["kind"]], [cards[2]])
        self.assertEqual(state["players"][chooser]["table"][cards[3]["kind"]], [cards[3]])
        self.assertEqual(state["players"][actor]["table"][cards[0]["kind"]], [cards[0]])
        self.assertEqual(state["players"][actor]["table"][cards[1]["kind"]], [cards[1]])
        self.assertEqual(state["log"][-1]["action"], "competition")

    def test_every_action_is_used_once_per_round(self):
        state = make_game()
        first = state["active_player"]
        second = next(player_id for player_id in state["turn_order"] if player_id != first)
        turns = [first, second] * 4
        for index in range(8):
            actor = state["active_player"]
            name = ACTIONS[index // 2]
            self.assertEqual(actor, turns[index])
            self.assertEqual(state["turn"], index + 1)
            play_action(state, actor, name)
            if state["phase"] == "choose":
                pending = state["pending"]
                cards = [pending["cards"][0]["id"]] if pending["type"] == "gift" else [card["id"] for card in pending["groups"][0]]
                act(state, pending["chooser"], "choose", cards=cards)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["turn"], 8)
        self.assertEqual(len(state["deck"]), 0)
        self.assertTrue(all(all(player["actions_used"].values()) for player in state["players"].values()))
        self.assertEqual(first, state["start_player"])
        self.assertEqual(second, state["turn_order"][1] if state["turn_order"][0] == first else state["turn_order"][0])

    def test_invalid_actions_are_atomic(self):
        state = make_game()
        actor = state["active_player"]
        other = next(player_id for player_id in state["turn_order"] if player_id != actor)
        ids = [card["id"] for card in state["players"][actor]["hand"]]
        snapshot = copy.deepcopy(state)
        bad = [
            (actor, {"type": "act", "action": "gift", "cards": ids[:2]}),
            (actor, {"type": "act", "action": "secret", "cards": ids[:2]}),
            (actor, {"type": "act", "action": "secret", "cards": ["nope"]}),
            (actor, {"type": "act", "action": "tradeoff", "cards": [ids[0], ids[0]]}),
            (actor, {"type": "act", "action": "competition", "cards": ids[:4], "groups": [ids[:2], ids[1:3]]}),
            (actor, {"type": "act", "action": "competition", "cards": ids[:4]}),
            (actor, {"type": "act", "action": "peek", "cards": ids[:1]}),
            (actor, {"type": "choose", "cards": ids[:1]}),
            (other, {"type": "act", "action": "secret", "cards": [state["players"][other]["hand"][0]["id"]]}),
            (actor, {"type": "act", "action": "secret", "cards": ids[:1], "revision": state["revision"] + 1}),
            (actor, {"type": "continue"}),
        ]
        for player_id, action in bad:
            payload = {"revision": state["revision"], **action}
            events, error = HanamikojiGame.apply_action(state, player_id, payload)
            self.assertIsNotNone(error, payload)
            self.assertEqual(events, [])
            self.assertEqual(state, snapshot)
        play_action(state, actor, "secret", ids[:1])
        snapshot = copy.deepcopy(state)
        events, error = HanamikojiGame.apply_action(state, actor, {"type": "act", "revision": state["revision"], "action": "secret", "cards": ids[1:2]})
        self.assertIsNotNone(error)
        self.assertEqual(state, snapshot)
        play_action(state, state["active_player"], "gift")
        chooser = state["pending"]["chooser"]
        snapshot = copy.deepcopy(state)
        offered = [card["id"] for card in state["pending"]["cards"]]
        for cards in ([], offered[:2], ["nope"]):
            events, error = HanamikojiGame.apply_action(state, chooser, {"type": "choose", "revision": state["revision"], "cards": cards})
            self.assertIsNotNone(error)
            self.assertEqual(state, snapshot)
        offer_actor = state["pending"]["actor"]
        self.assertNotEqual(offer_actor, chooser)
        events, error = HanamikojiGame.apply_action(state, offer_actor, {"type": "choose", "revision": state["revision"], "cards": offered[:1]})
        self.assertIsNotNone(error)
        self.assertEqual(state, snapshot)

    def test_used_action_cannot_be_repeated(self):
        state = make_game()
        actor = state["active_player"]
        state["players"][actor]["actions_used"]["secret"] = True
        ids = [card["id"] for card in state["players"][actor]["hand"]]
        events, error = HanamikojiGame.apply_action(state, actor, {
            "type": "act", "revision": state["revision"], "action": "secret", "cards": ids[:1],
        })
        self.assertEqual(error, "That action has already been used.")
        self.assertEqual(HanamikojiGame.get_public_view(state, actor)["available_actions"], ["tradeoff", "gift", "competition"])

    def test_replayed_action_is_rejected(self):
        state = make_game()
        actor = state["active_player"]
        ids = [card["id"] for card in state["players"][actor]["hand"]]
        play_action(state, actor, "secret", ids[:1])
        snapshot = copy.deepcopy(state)
        events, error = HanamikojiGame.apply_action(state, actor, {"type": "act", "revision": state["revision"] - 1, "action": "tradeoff", "cards": ids[1:3]})
        self.assertIsNotNone(error)
        self.assertEqual(state, snapshot)

    def test_scoring_compares_card_counts_and_keeps_ties(self):
        state = make_game()
        first, second = state["turn_order"]
        card = {"id": "x", "kind": "flute"}
        state["favor"]["flute"] = second
        state["favor"]["fan"] = first
        state["favor"]["scroll"] = None
        state["players"][first]["table"]["flute"] = [card, card]
        state["players"][second]["table"]["flute"] = [card]
        state["players"][first]["table"]["fan"] = [card]
        state["players"][second]["table"]["fan"] = [card, card]
        state["players"][first]["table"]["scroll"] = [card]
        state["players"][second]["table"]["scroll"] = [card]
        state["players"][first]["secret"] = {"id": "s", "kind": "tea"}
        _score_round(state)
        self.assertEqual(state["favor"]["flute"], first)
        self.assertEqual(state["favor"]["fan"], second)
        self.assertEqual(state["favor"]["scroll"], None)
        self.assertEqual(state["favor"]["tea"], first)
        self.assertEqual(state["favor"]["umbrella"], None)
        result = state["last_result"]
        self.assertEqual(result["changes"]["flute"], first)
        self.assertEqual(result["changes"]["fan"], second)
        self.assertIsNone(result["changes"]["scroll"])
        self.assertEqual(result["changes"]["tea"], first)
        self.assertEqual(result["counts"]["flute"], {first: 2, second: 1})
        self.assertEqual(result["standings"][first], {"geishas": 2, "charm": 6})
        self.assertEqual(result["standings"][second], {"geishas": 1, "charm": 2})
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["last_result"]["revealed"][first], "tea")

    def test_round_transition_alternates_start_and_keeps_markers(self):
        state = make_game()
        first_start = state["start_player"]
        play_round(state)
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(state["ready"], [])
        act(state, state["turn_order"][0], "continue")
        self.assertEqual(state["phase"], "round_end")
        self.assertEqual(HanamikojiGame.get_legal_actions(state, state["turn_order"][0]), [])
        self.assertEqual(HanamikojiGame.get_legal_actions(state, state["turn_order"][1]), ["continue"])
        favor_before = dict(state["favor"])
        act(state, state["turn_order"][1], "continue")
        self.assertEqual(state["round"], 2)
        self.assertNotEqual(state["start_player"], first_start)
        self.assertEqual(state["active_player"], state["start_player"])
        self.assertEqual(state["favor"], favor_before)
        self.assertEqual(state["phase"], "action")
        self.assertEqual(len(state["deck"]), 7)
        self.assertEqual(len(state["removed"]), 1)
        for player in state["players"].values():
            self.assertEqual(player["secret"], None)
            self.assertEqual(player["tradeoff"], [])
            self.assertEqual(player["actions_used"], dict.fromkeys(ACTIONS, False))
            self.assertTrue(all(not row for row in player["table"].values()))

    def test_win_by_four_geishas(self):
        state = make_game()
        first, second = state["turn_order"]
        for kind in ("flute", "fan", "scroll", "strings"):
            state["favor"][kind] = first
        state["favor"]["tea"] = second
        _score_round(state)
        state["revision"] += 1
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["winner"], first)
        self.assertEqual(state["win_reason"], "geishas")

    def test_win_by_eleven_charm(self):
        state = make_game()
        first, second = state["turn_order"]
        for kind in ("strings", "tea", "flowers"):
            state["favor"][kind] = first
        state["favor"]["flute"] = second
        _score_round(state)
        self.assertEqual(state["winner"], first)
        self.assertEqual(state["win_reason"], "charm")
        self.assertEqual(state["last_result"]["standings"][first], {"geishas": 3, "charm": 12})

    def test_eleven_charm_beats_four_geishas(self):
        state = make_game()
        first, second = state["turn_order"]
        for kind in ("flute", "fan", "scroll", "umbrella"):
            state["favor"][kind] = first
        for kind in ("strings", "tea", "flowers"):
            state["favor"][kind] = second
        _score_round(state)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["winner"], second)
        self.assertEqual(state["win_reason"], "charm_over_geishas")

    def test_final_review_needs_both_confirmations(self):
        state = make_game()
        first, second = state["turn_order"]
        for kind in ("flute", "fan", "scroll", "strings"):
            state["favor"][kind] = first
        _score_round(state)
        state["revision"] += 1
        revision = state["revision"]
        act(state, first, "confirm")
        self.assertFalse(state["game_over"])
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(HanamikojiGame.get_legal_actions(state, first), [])
        # The second player may confirm from the same state version the first one saw.
        events, error = HanamikojiGame.apply_action(state, second, {"type": "confirm", "revision": revision})
        self.assertIsNone(error)
        self.assertTrue(state["game_over"])
        self.assertEqual(state["phase"], "game_over")
        self.assertEqual(HanamikojiGame.get_legal_actions(state, first), [])
        events, error = HanamikojiGame.apply_action(state, first, {"type": "confirm", "revision": state["revision"]})
        self.assertIsNotNone(error)

    def test_round_limit_ends_the_game(self):
        state = make_game()
        state["round"] = MAX_ROUNDS
        first = state["turn_order"][0]
        state["favor"]["flowers"] = first
        _score_round(state)
        self.assertEqual(state["phase"], "final_review")
        self.assertEqual(state["winner"], first)
        self.assertEqual(state["win_reason"], "round_limit")
        state = make_game()
        state["round"] = MAX_ROUNDS
        _score_round(state)
        self.assertEqual(state["phase"], "final_review")
        self.assertIsNone(state["winner"])
        self.assertEqual(state["win_reason"], "round_limit_draw")

    def test_views_hide_other_hands_and_the_deck(self):
        state = make_game()
        actor = state["active_player"]
        other = next(player_id for player_id in state["turn_order"] if player_id != actor)
        play_action(state, actor, "secret")
        play_action(state, state["active_player"], "tradeoff")
        for viewer in (actor, other, "spectator"):
            view = HanamikojiGame.get_public_view(state, viewer)
            self.assertNotIn("deck", view)
            self.assertNotIn("removed", view)
            self.assertEqual(view["deck_count"], len(state["deck"]))
            self.assertNotIn(state["removed"][0]["id"], json.dumps(view))
            for player in view["players"]:
                self.assertNotIn("hand", player)
                self.assertNotIn("secret", player)
                self.assertNotIn("tradeoff", player)
            if viewer == "spectator":
                self.assertEqual(view["hand"], [])
                self.assertEqual(view["legal_actions"], [])
                self.assertEqual(view["available_actions"], [])
        other_view = HanamikojiGame.get_public_view(state, other)
        self.assertEqual(len(other_view["hand"]), len(state["players"][other]["hand"]))
        self.assertNotIn(state["players"][other]["hand"][0]["id"], json.dumps(HanamikojiGame.get_public_view(state, actor)))
        view = HanamikojiGame.get_public_view(state, actor)
        view["hand"].clear()
        view["players"][0]["table"]["flute"] = 99
        self.assertEqual(len(state["players"][actor]["hand"]), 7)
        self.assertEqual(len(state["players"][other]["hand"]), 5)
        self.assertEqual(state["players"][actor]["table"]["flute"], [])

    def test_serialization_round_trip(self):
        state = make_game()
        play_round(state)
        restored = HanamikojiGame.deserialize(HanamikojiGame.serialize(state))
        self.assertEqual(restored, state)
        self.assertIsNot(restored["players"], state["players"])

    def test_full_game_with_random_players_ends(self):
        state = make_game(11)
        guard = 0
        while not state["game_over"] and guard < 400:
            guard += 1
            for player_id in state["turn_order"]:
                legal = HanamikojiGame.get_legal_actions(state, player_id)
                if not legal:
                    continue
                events, error = HanamikojiGame.apply_action(state, player_id, random_move(state, player_id))
                self.assertIsNone(error)
                break
        self.assertTrue(state["game_over"])
        self.assertLessEqual(state["round"], MAX_ROUNDS)
        for player_id in state["turn_order"]:
            self.assertEqual(state["players"][player_id]["hand"], [])
            self.assertEqual(state["players"][player_id]["secret"], None)
            self.assertEqual(state["players"][player_id]["tradeoff"], [])
        placed = [card["id"] for player in state["players"].values() for row in player["table"].values() for card in row]
        self.assertEqual(len(placed), len(set(placed)))
        self.assertEqual(state["last_result"]["winner"], state["winner"])


class HanamikojiBotTests(unittest.TestCase):
    def test_bot_only_uses_its_own_view(self):
        state = make_game(3)
        bot = state["active_player"]
        other = next(player_id for player_id in state["turn_order"] if player_id != bot)
        swapped = copy.deepcopy(state)
        kinds = [card["kind"] for card in swapped["players"][other]["hand"]]
        for index, card in enumerate(swapped["players"][other]["hand"]):
            card["kind"] = KINDS[(KINDS.index(kinds[index]) + 3) % len(KINDS)]
        random.seed(99)
        first = HanamikojiGame.bot_move(state, bot)
        random.seed(99)
        second = HanamikojiGame.bot_move(swapped, bot)
        self.assertEqual(first, second)
        self.assertEqual(first["type"], "act")
        events, error = HanamikojiGame.apply_action(state, bot, first)
        self.assertIsNone(error)

    def test_bot_answers_offers_and_confirmations(self):
        state = make_game(5)
        guard = 0
        while not state["game_over"] and guard < 60:
            guard += 1
            actor = state["active_player"]
            if state["phase"] in ("round_end", "final_review"):
                for player_id in state["turn_order"]:
                    move = HanamikojiGame.bot_move(state, player_id)
                    if move:
                        events, error = HanamikojiGame.apply_action(state, player_id, move)
                        self.assertIsNone(error)
                continue
            move = HanamikojiGame.bot_move(state, actor)
            self.assertIsNotNone(move)
            events, error = HanamikojiGame.apply_action(state, actor, move)
            self.assertIsNone(error)
            if state["phase"] == "choose":
                chooser = state["pending"]["chooser"]
                answer = HanamikojiGame.bot_move(state, chooser)
                self.assertEqual(answer["type"], "choose")
                events, error = HanamikojiGame.apply_action(state, chooser, answer)
                self.assertIsNone(error)
        self.assertTrue(state["game_over"])

    def test_bot_beats_random_play(self):
        wins = 0
        games = 30
        slowest = 0.0
        for index in range(games):
            state = make_game(1000 + index)
            bot = state["turn_order"][index % 2]
            guard = 0
            while not state["game_over"] and guard < 600:
                guard += 1
                for player_id in state["turn_order"]:
                    if not HanamikojiGame.get_legal_actions(state, player_id):
                        continue
                    if player_id == bot:
                        started = time.monotonic()
                        move = HanamikojiGame.bot_move(state, bot)
                        slowest = max(slowest, time.monotonic() - started)
                    else:
                        move = random_move(state, player_id)
                    events, error = HanamikojiGame.apply_action(state, player_id, move)
                    self.assertIsNone(error)
                    break
            self.assertTrue(state["game_over"])
            if state["winner"] == bot:
                wins += 1
        self.assertGreaterEqual(wins, int(games * 0.7), f"bot won {wins}/{games}")
        self.assertLess(slowest, 6.0)


if __name__ == "__main__":
    unittest.main()
