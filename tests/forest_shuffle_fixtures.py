"""Real get_public_view fixtures for tests/forest_shuffle.browser.cjs.

Prints one JSON object of named views to stdout. Every view comes from the
game module, so the browser test exercises the same shapes the server sends.
"""
import copy
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from game import forest_shuffle as fs  # noqa: E402
from game.forest_shuffle import ForestShuffleGame as Game  # noqa: E402

PLAYERS = [
    {"player_id": "player-0", "name": "Alice", "seat": 0, "is_bot": False},
    {"player_id": "player-1", "name": "Bob", "seat": 1, "is_bot": False},
    {"player_id": "player-2", "name": "Carol", "seat": 2, "is_bot": True},
]
P0 = "player-0"
P1 = "player-1"


def is_tree(species):
    return lambda card: card["kind"] == "tree" and card["species"] == species


def is_split(species):
    def check(card):
        if card["kind"] != "split":
            return False
        return any(half["species"] == species for half in card["halves"])
    return check


def pop_nonwinter(state):
    for index, card in enumerate(state["deck"]):
        if card.get("kind") != "winter":
            return state["deck"].pop(index)
    return None


def restock(state, player_id, wanted, keep):
    """Rebuild a hand from keep original cards plus the wanted species."""
    hand = state["players"][player_id]["hand"]
    kept = hand[:keep]
    for card in hand[keep:]:
        state["deck"].append(card)
    hand[:] = kept
    for predicate in wanted:
        for index, card in enumerate(state["deck"]):
            if predicate(card):
                state["deck"].pop(index)
                hand.append(card)
                break
        else:
            raise RuntimeError("no card in deck for " + player_id)


def payment_ids(state, player_id, card_id, cost, spare):
    hand = state["players"][player_id]["hand"]
    ordered = [c["id"] for c in hand if c["id"] != card_id and c["id"] in spare]
    ordered += [c["id"] for c in hand if c["id"] != card_id and c["id"] not in spare]
    return ordered[:cost]


def play_tree(state, player_id, species, spare):
    hand = state["players"][player_id]["hand"]
    for card in hand:
        if card["kind"] == "tree" and card["species"] == species:
            ids = payment_ids(state, player_id, card["id"], card["cost"], spare)
            if len(ids) < card["cost"]:
                return False
            _, error = Game.apply_action(state, player_id, {
                "type": "play_card", "card_id": card["id"], "pay_card_ids": ids,
            })
            if error:
                raise RuntimeError("play_tree failed: " + str(error))
            return True
    return False


def play_half(state, player_id, species, spare):
    player = state["players"][player_id]
    for card in player["hand"]:
        if card["kind"] != "split":
            continue
        for index, half in enumerate(card["halves"]):
            if half["species"] != species:
                continue
            for tree in player["forest"]["trees"]:
                side_cards = tree["slots"][half["slot"]]
                if not fs._can_stack_with_existing(side_cards, half["species"], half["slot"]):
                    continue
                ids = payment_ids(state, player_id, card["id"], half["cost"], spare)
                if len(ids) < half["cost"]:
                    return False
                _, error = Game.apply_action(state, player_id, {
                    "type": "play_card", "card_id": card["id"], "half_index": index,
                    "target_tree_id": tree["id"], "pay_card_ids": ids,
                })
                if error:
                    raise RuntimeError("play_half failed: " + str(error))
                return True
    return False


def advance_to(state, target, limit=8):
    for _ in range(limit):
        if state.get("game_over"):
            return False
        pending = state.get("pending_action")
        if pending:
            if pending.get("type") == "free_play":
                Game.apply_action(state, pending["player_id"], {"type": "finish_pending"})
            elif pending.get("type") == "raccoon":
                Game.apply_action(state, pending["player_id"], {"type": "resolve_raccoon", "card_ids": []})
            else:
                return False
            continue
        if state.get("current_turn") == target:
            return True
        player_id = state.get("current_turn")
        hand = state["players"][player_id]["hand"]
        draws = min(2, max(0, 10 - len(hand)))
        if draws <= 0:
            # A full hand cannot draw, so the player plays a free sapling instead.
            action = {"type": "play_card", "card_id": hand[0]["id"], "play_as": "sapling"}
        else:
            action = {"type": "draw_cards", "sources": [{"zone": "deck"}] * draws}
        _, error = Game.apply_action(state, player_id, action)
        if error:
            raise RuntimeError("advance failed: " + str(error))
    return state.get("current_turn") == target


def build_midgame():
    state = Game.init_game({"seed": 11, "language": "en"}, PLAYERS)
    restock(state, P0, [
        is_tree("oak"), is_tree("birch"), is_split("european_hare"),
        is_split("bullfinch"), is_split("common_toad"), is_split("red_fox"),
    ], keep=3)
    restock(state, P1, [
        is_tree("beech"), is_tree("sycamore"), is_split("great_spotted_woodpecker"),
    ], keep=4)
    spare = {
        P0: {card["id"] for card in state["players"][P0]["hand"][:3]},
        P1: {card["id"] for card in state["players"][P1]["hand"][:4]},
    }
    steps = [
        (P0, lambda: play_tree(state, P0, "oak", spare[P0])),
        (P1, lambda: play_tree(state, P1, "beech", spare[P1])),
        (P0, lambda: play_half(state, P0, "european_hare", spare[P0])),
        (P1, lambda: play_half(state, P1, "great_spotted_woodpecker", spare[P1])),
        (P0, lambda: play_tree(state, P0, "birch", spare[P0])),
        (P1, lambda: play_tree(state, P1, "sycamore", spare[P1])),
        (P0, lambda: play_half(state, P0, "bullfinch", spare[P0])),
    ]
    for player_id, action in steps:
        if not advance_to(state, player_id):
            raise RuntimeError("could not reach turn of " + player_id)
        action()
    if state.get("game_over"):
        raise RuntimeError("fixture game ended too early")
    # Top the table up so the hand and the clearing show several card shapes.
    hand = state["players"][P0]["hand"]
    for predicate in (is_tree("linden_tree"), is_split("chaffinch"), is_split("hedgehog")):
        for index, card in enumerate(state["deck"]):
            if predicate(card):
                state["deck"].pop(index)
                hand.append(card)
                break
    for _ in range(4):
        card = pop_nonwinter(state)
        if card is not None:
            state["clearing"].append(card)
    state["pending_action"] = None
    state["current_turn"] = P0
    return state


def view(state, viewer=P0):
    return Game.get_public_view(state, viewer)


def main():
    mid = build_midgame()
    views = {}
    views["turn_en"] = view(mid)

    zh = copy.deepcopy(mid)
    zh["config"]["language"] = "zh"
    views["turn_zh"] = view(zh)

    waiting = copy.deepcopy(mid)
    waiting["current_turn"] = P1
    views["waiting"] = view(waiting)

    free_play = copy.deepcopy(mid)
    free_play["pending_action"] = {
        "type": "free_play", "player_id": P0, "tags": ["pawed"],
        "allow_multiple": False, "source_species": "silver_fir",
    }
    free_play["current_turn"] = P0
    views["free_play"] = view(free_play)

    raccoon = copy.deepcopy(mid)
    raccoon["pending_action"] = {
        "type": "raccoon", "player_id": P0,
        "eligible_card_ids": [card["id"] for card in raccoon["players"][P0]["hand"]],
    }
    raccoon["current_turn"] = P0
    views["raccoon"] = view(raccoon)

    full = copy.deepcopy(mid)
    hand = full["players"][P0]["hand"]
    while len(hand) < 10 and full["deck"]:
        hand.append(full["deck"].pop(0))
    views["hand_full"] = view(full)

    over = copy.deepcopy(mid)
    fs._finalize_game(over, [], "third_winter")
    Game.apply_action(over, P1, {"type": "confirm_end"})
    views["over"] = view(over)

    ready = copy.deepcopy(over)
    Game.apply_action(ready, P0, {"type": "confirm_end"})
    views["over_ready"] = view(ready)

    print(json.dumps(views))


if __name__ == "__main__":
    main()
