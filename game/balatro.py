import copy
import itertools
import json
import random
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator


CATALOG = json.loads((Path(__file__).parent / "assets" / "balatro" / "catalog.json").read_text(encoding="utf-8"))
HANDS = CATALOG["hands"]
JOKERS = CATALOG["jokers"]
BOSSES = CATALOG["bosses"]
CARDS = [f"{suit}{rank}" for suit in "SHCD" for rank in range(2, 15)]
CONFIG_SCHEMA = {
    "type": "object", "properties": {"deck": {"enum": ["red", "blue"]}}, "additionalProperties": False,
}
ACTION_SCHEMA = {
    "oneOf": [
        {"type": "object", "properties": {"type": {"enum": ["play", "discard"]}, "cards": {
            "type": "array", "items": {"enum": CARDS}, "minItems": 1, "maxItems": 5, "uniqueItems": True,
        }}, "required": ["type", "cards"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"enum": ["start_blind", "next_round", "leave_shop", "reroll", "confirm_end", "play_again"]}},
         "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"enum": ["buy", "sell"]}, "slot": {"type": "integer", "minimum": 0, "maximum": 4}},
         "required": ["type", "slot"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "move_joker"}, "slot": {"type": "integer", "minimum": 0, "maximum": 4},
         "direction": {"enum": [-1, 1]}}, "required": ["type", "slot", "direction"], "additionalProperties": False},
    ],
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


def evaluate_hand(cards: List[str]) -> Dict:
    counts = Counter(int(card[1:]) for card in cards)
    groups = sorted(counts.values(), reverse=True)
    ranks = sorted(counts)
    flush = len(cards) == 5 and len({card[0] for card in cards}) == 1
    straight = len(ranks) == 5 and (ranks[-1] - ranks[0] == 4 or ranks == [2, 3, 4, 5, 14])
    contains = {"high_card"}
    if groups[0] >= 2:
        contains.add("pair")
    if groups[0] >= 3:
        contains.add("three_kind")
    if sum(count >= 2 for count in groups) >= 2:
        contains.add("two_pair")
    if straight:
        contains.add("straight")
    if flush:
        contains.add("flush")
    if straight and flush:
        kind = "straight_flush"
    elif groups[0] == 4:
        kind = "four_kind"
    elif groups == [3, 2]:
        kind = "full_house"
    elif flush:
        kind = "flush"
    elif straight:
        kind = "straight"
    elif groups[0] == 3:
        kind = "three_kind"
    elif "two_pair" in contains:
        kind = "two_pair"
    elif groups[0] == 2:
        kind = "pair"
    else:
        kind = "high_card"
    if kind in ("straight_flush", "full_house", "flush", "straight"):
        scoring = list(cards)
    elif kind == "high_card":
        scoring = [max(cards, key=lambda card: int(card[1:]))]
    else:
        threshold = {"pair": 2, "two_pair": 2, "three_kind": 3, "four_kind": 4}[kind]
        scoring = [card for card in cards if counts[int(card[1:])] >= threshold]
    return {"kind": kind, "scoring_cards": scoring, "contains": sorted(contains)}


def score_hand(state: Dict, cards: List[str]) -> Dict:
    result = evaluate_hand(cards)
    kind = result["kind"]
    level = state["levels"][kind]
    definition = HANDS[kind]
    chips = definition["chips"] + (level - 1) * definition["chip_gain"]
    mult = definition["mult"] + (level - 1) * definition["mult_gain"]
    steps = [{"source": kind, "chips": chips, "mult": mult}]
    boss = BOSSES.get(state["boss"], {}) if state["blind"] == 2 else {}
    active_cards = [card for card in result["scoring_cards"] if card[0] != boss.get("suit")]
    for card in active_cards:
        rank = int(card[1:])
        chips += 11 if rank == 14 else min(rank, 10)
        for joker in state["jokers"]:
            data = JOKERS[joker["id"]]
            effect = data["effect"]
            if (effect == "suit" and card[0] == data["suit"]
                    or effect == "fibonacci" and rank in (14, 2, 3, 5, 8)
                    or effect == "even" and rank in (2, 4, 6, 8, 10)):
                mult += data["value"]
            elif effect == "odd" and rank in (14, 3, 5, 7, 9):
                chips += data["value"]
        steps.append({"source": card, "chips": chips, "mult": mult})
    held = [card for card in state["hand"] if card not in cards]
    bus_values = {}
    for slot, joker in enumerate(state["jokers"]):
        data = JOKERS[joker["id"]]
        effect, value = data["effect"], data["value"]
        if effect == "mult":
            mult += value
        elif effect == "contains_mult" and data["contains"] in result["contains"]:
            mult += value
        elif effect == "contains_chips" and data["contains"] in result["contains"]:
            chips += value
        elif effect == "half" and len(cards) <= 3:
            mult += value
        elif effect == "banner":
            chips += value * state["discards_left"]
        elif effect == "mystic" and state["discards_left"] == 0:
            mult += value
        elif effect == "abstract":
            mult += value * len(state["jokers"])
        elif effect == "blackboard" and all(card[0] in "SC" for card in held):
            mult *= value
        elif effect == "bus":
            bus_values[str(slot)] = 0 if any(int(card[1:]) in (11, 12, 13) for card in active_cards) else joker["counter"] + 1
            mult += bus_values[str(slot)]
        steps.append({"source": joker["id"], "slot": slot, "chips": chips, "mult": mult})
    result.update({"chips": chips, "mult": mult, "score": chips * mult, "level": level,
                   "debuffed": [card for card in result["scoring_cards"] if card not in active_cards],
                   "steps": steps, "bus_values": bus_values, "cards": list(cards)})
    return result


def _log(state: Dict, message: str) -> None:
    state["log"].append(message)
    state["log"] = state["log"][-60:]


def _draw(state: Dict) -> None:
    while len(state["hand"]) < state["hand_size"] and state["deck"]:
        state["hand"].append(state["deck"].pop())


def _set_blind(state: Dict) -> None:
    base = CATALOG["ante_targets"][state["ante"] - 1]
    multiplier = [1, 1.5, 2][state["blind"]]
    if state["blind"] == 2:
        multiplier = {"wall": 4, "needle": 1}.get(state["boss"], 2)
    state["target"] = int(base * multiplier)
    state["reward"] = [3, 4, 5][state["blind"]]
    state["round_score"] = 0
    state["phase"] = "blind_select"


def _start_blind(state: Dict) -> None:
    boss = state["boss"] if state["blind"] == 2 else None
    state["deck"] = list(CARDS)
    random.shuffle(state["deck"])
    state["hand"], state["discard"] = [], []
    state["hand_size"] = 7 if boss == "manacle" else 8
    state["hands_left"] = 1 if boss == "needle" else 4 + (state["config"]["deck"] == "blue")
    state["discards_left"] = 0 if boss == "water" else 3 + (state["config"]["deck"] == "red")
    state["round_score"] = 0
    state["last_hand"] = None
    state["phase"] = "play"
    _draw(state)


def _stock_shop(state: Dict) -> None:
    available = [key for key in JOKERS if key not in {joker["id"] for joker in state["jokers"]}]
    offers = [{"kind": "joker", "id": key, "cost": JOKERS[key]["cost"]} for key in random.sample(available, 2)]
    offers.append({"kind": "planet", "id": random.choice(list(HANDS)), "cost": 3})
    state["shop"] = offers


def _finish_blind(state: Dict, success: bool) -> None:
    interest = min(5, state["money"] // 5) if success else 0
    payout = {"blind": state["reward"] if success else 0, "hands": state["hands_left"] if success else 0, "interest": interest}
    payout["total"] = sum(payout.values())
    state["money"] += payout["total"]
    review = {"ante": state["ante"], "blind": state["blind"], "boss": state["boss"] if state["blind"] == 2 else None,
              "score": state["round_score"], "target": state["target"], "success": success, "payout": payout}
    state["history"].append(review)
    state["phase"] = "round_review" if success and not (state["ante"] == 8 and state["blind"] == 2) else "end_review"
    state["won"] = success and state["phase"] == "end_review"
    _log(state, f"Ante {state['ante']} · {['Small', 'Big', 'Boss'][state['blind']]}: {state['round_score']:,} / {state['target']:,}. {'Cleared' if success else 'Run ended'}.")


class BalatroGame:
    game_id = "balatro"
    min_players = 1
    max_players = 1

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = {} if config is None else config
        if not CONFIG_VALIDATOR.is_valid(config) or len(players) != 1:
            raise ValueError("Balatro requires one player and a red or blue deck.")
        owner = players[0]["player_id"]
        bosses = random.sample(list(BOSSES), 8)
        state = {
            "config": {"deck": "red", **config}, "player_id": owner,
            "players": {owner: {"name": players[0].get("name", "Player")}},
            "turn_order": [owner], "current_player": owner, "ante": 1, "blind": 0,
            "bosses": bosses, "boss": bosses[0], "money": 4, "jokers": [],
            "levels": {kind: 1 for kind in HANDS}, "played": {kind: 0 for kind in HANDS},
            "deck": [], "hand": [], "discard": [], "hand_size": 8, "hands_left": 0, "discards_left": 0,
            "round_score": 0, "total_score": 0, "best_hand": 0, "last_hand": None, "shop": [],
            "reroll_cost": 5, "history": [], "log": [], "won": False, "game_over": False, "winner": [], "scores": {},
        }
        _set_blind(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id != state["player_id"]:
            return []
        phase = state["phase"]
        actions = {
            "blind_select": ["start_blind"], "play": ["play"], "round_review": ["next_round"],
            "shop": ["buy", "reroll", "leave_shop"], "end_review": ["confirm_end"], "game_over": ["play_again"],
        }.get(phase, []).copy()
        if phase == "play" and state["discards_left"] > 0 and state["deck"]:
            actions.append("discard")
        if phase in ("play", "shop", "blind_select") and state["jokers"]:
            actions.extend(["sell", "move_joker"])
        return actions

    @staticmethod
    def preview_action(state: Dict, player_id: str, action: Dict) -> Dict:
        if (not ACTION_VALIDATOR.is_valid(action) or action["type"] != "play"
                or "play" not in BalatroGame.get_legal_actions(state, player_id)
                or any(card not in state["hand"] for card in action["cards"])):
            return {"error": "Select one to five cards from your hand."}
        if state["blind"] == 2 and state["boss"] == "psychic" and len(action["cards"]) != 5:
            return {"error": "The Psychic requires exactly five cards."}
        return score_hand(state, action["cards"])

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid Balatro action."
        action_type = action["type"]
        if action_type not in BalatroGame.get_legal_actions(state, player_id):
            return [], "That action is not available now."
        if action_type == "start_blind":
            _start_blind(state)
        elif action_type in ("play", "discard"):
            cards = action["cards"]
            if any(card not in state["hand"] for card in cards):
                return [], "Choose cards in your hand."
            if action_type == "play":
                result = BalatroGame.preview_action(state, player_id, action)
                if "error" in result:
                    return [], result["error"]
                for slot, value in result["bus_values"].items():
                    state["jokers"][int(slot)]["counter"] = value
                state["last_hand"] = result
                state["round_score"] += result["score"]
                state["total_score"] += result["score"]
                state["best_hand"] = max(state["best_hand"], result["score"])
                state["played"][result["kind"]] += 1
                state["hands_left"] -= 1
                _log(state, f"{HANDS[result['kind']]['name']}: {result['chips']:,} Chips × {result['mult']:,} Mult = {result['score']:,}.")
            else:
                state["discards_left"] -= 1
            for card in cards:
                state["hand"].remove(card)
                state["discard"].append(card)
            if action_type == "play" and state["round_score"] >= state["target"]:
                _finish_blind(state, True)
            elif action_type == "play" and (state["hands_left"] == 0 or not state["hand"] and not state["deck"]):
                _finish_blind(state, False)
            else:
                _draw(state)
                if state["blind"] == 2 and state["boss"] == "psychic" and len(state["hand"]) < 5 and not state["deck"]:
                    _finish_blind(state, False)
        elif action_type == "next_round":
            state["phase"] = "shop"
            state["reroll_cost"] = 5
            _stock_shop(state)
        elif action_type == "buy":
            slot = action["slot"]
            if slot >= len(state["shop"]) or not state["shop"][slot]:
                return [], "That shop slot is empty."
            offer = state["shop"][slot]
            if state["money"] < offer["cost"]:
                return [], "Not enough money."
            if offer["kind"] == "joker" and len(state["jokers"]) >= 5:
                return [], "All five Joker slots are full. Sell a Joker first."
            state["money"] -= offer["cost"]
            if offer["kind"] == "joker":
                state["jokers"].append({"id": offer["id"], "counter": 0})
            else:
                state["levels"][offer["id"]] += 1
            state["shop"][slot] = None
        elif action_type == "reroll":
            if state["money"] < state["reroll_cost"]:
                return [], "Not enough money to reroll."
            state["money"] -= state["reroll_cost"]
            state["reroll_cost"] += 1
            _stock_shop(state)
        elif action_type in ("sell", "move_joker"):
            slot = action["slot"]
            if slot >= len(state["jokers"]):
                return [], "That Joker slot is empty."
            if action_type == "sell":
                state["money"] += max(1, JOKERS[state["jokers"][slot]["id"]]["cost"] // 2)
                state["jokers"].pop(slot)
            else:
                destination = slot + action["direction"]
                if not 0 <= destination < len(state["jokers"]):
                    return [], "The Joker cannot move farther in that direction."
                state["jokers"][slot], state["jokers"][destination] = state["jokers"][destination], state["jokers"][slot]
        elif action_type == "leave_shop":
            state["shop"] = []
            state["blind"] += 1
            if state["blind"] == 3:
                state["ante"] += 1
                state["blind"] = 0
                state["boss"] = state["bosses"][state["ante"] - 1]
            _set_blind(state)
        elif action_type == "confirm_end":
            state["phase"] = "game_over"
            state["game_over"] = True
            state["winner"] = [player_id] if state["won"] else []
            state["scores"] = {player_id: state["total_score"]}
        elif action_type == "play_again":
            players = [{"player_id": player_id, "name": state["players"][player_id]["name"]}]
            fresh = BalatroGame.init_game(state["config"], players)
            state.clear()
            state.update(fresh)
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        excluded = {"deck", "bosses", "hand"}
        view = {key: copy.deepcopy(value) for key, value in state.items() if key not in excluded}
        view.update({"game_id": "balatro", "you": viewer_id, "is_owner": viewer_id == state["player_id"],
                     "hand": list(state["hand"]) if viewer_id == state["player_id"] else [],
                     "hand_count": len(state["hand"]), "deck_count": len(state["deck"]),
                     "legal_actions": BalatroGame.get_legal_actions(state, viewer_id), "catalog": copy.deepcopy(CATALOG)})
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        actions = BalatroGame.get_legal_actions(state, bot_id)
        if not actions:
            return None
        if "play" in actions:
            minimum = 5 if state["blind"] == 2 and state["boss"] == "psychic" else 1
            selections = [list(selection) for count in range(minimum, min(5, len(state["hand"])) + 1)
                          for selection in itertools.combinations(state["hand"], count)]
            best = max(selections, key=lambda cards: score_hand(state, cards)["score"])
            if "discard" in actions and score_hand(state, best)["score"] < (state["target"] - state["round_score"]) / state["hands_left"]:
                keep = set(evaluate_hand(best)["scoring_cards"])
                discarded = [card for card in state["hand"] if card not in keep][:5]
                if discarded:
                    return {"type": "discard", "cards": discarded}
            return {"type": "play", "cards": best}
        if "buy" in actions:
            offers = [(slot, offer) for slot, offer in enumerate(state["shop"]) if offer and offer["cost"] <= state["money"]
                      and (offer["kind"] != "joker" or len(state["jokers"]) < 5)]
            if offers:
                slot, offer = max(offers, key=lambda item: 10 if item[1]["kind"] == "joker" else state["played"][item[1]["id"]])
                return {"type": "buy", "slot": slot}
            return {"type": "leave_shop"}
        return {"type": actions[0]}

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
