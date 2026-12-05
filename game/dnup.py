"""dnup: a flip-and-return ladder climbing card game by Kei Kajino.

Deck data lives in game/assets/dnup/deck.json; the rules follow the official
rulebook (Space Cowboys / asmodee, 2026).  Every card shows two values, one
active and one inactive.  Cards taken back from the table always arrive rotated,
so the inactive value becomes the active one.

Turn structure (official rulebook):
  1. discard the set you played on your previous turn;
  2. perform exactly one action: play a set, add one card to an opponent's set,
     take an opponent's set, or rotate your whole hand.

A set is one or more cards of the same active value.  A new set must be higher
than every other set of the same size on the table, and the beaten set returns
to its owner's hand rotated.  With 3-5 players the first player to empty their
hand scores 2 letter tokens and the second scores 1; the first player to reach
4 tokens wins.  With 2 players each player runs two play areas and takes two
consecutive turns; the first player to win 2 rounds wins.
"""

import copy
import json
import os
import random
import secrets
from collections import Counter
from typing import Dict, List, Optional, Tuple


_ASSET_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "dnup", "deck.json")
with open(_ASSET_PATH, encoding="utf-8") as _handle:
    DECK_DATA = json.load(_handle)

CARDS: List[Dict] = DECK_DATA["cards"]
SETUP_REMOVALS: Dict[str, List[int]] = DECK_DATA["setup"]
TARGET_TOKENS: Dict[str, int] = DECK_DATA["target_tokens"]
ROUND_AWARDS: Dict[str, List[int]] = DECK_DATA["round_awards"]
STAR_CARD_ID = next(card["id"] for card in CARDS if card["star"])
MIN_PLAYERS = 2
MAX_PLAYERS = 5

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {
            "enum": ["play", "add", "take", "rotate", "next_round", "confirm_results", "play_again"],
        },
        "cards": {"type": "array", "items": {"type": "integer", "minimum": 0}, "minItems": 1},
        "card": {"type": "integer", "minimum": 0},
        "target_player": {"type": "string", "minLength": 1},
        "area": {"type": "integer", "enum": [1, 2]},
    },
    "required": ["type"],
    "additionalProperties": False,
}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"oneOf": [
            {"type": "integer"},
            {"type": "string", "minLength": 1, "maxLength": 80},
        ]},
    },
    "additionalProperties": False,
}


def other_value(card_id: int, value: int) -> int:
    """The value printed on the other half of the card."""
    first, second = CARDS[card_id]["values"]
    return second if value == first else first


def card_public(instance: Dict) -> Dict:
    """Public face of a card: both values are printed on it, only one is active."""
    card = CARDS[instance["id"]]
    return {
        "id": instance["id"],
        "value": instance["value"],
        "other": other_value(instance["id"], instance["value"]),
        "star": bool(card["star"]),
    }


def deck_for(player_count: int) -> List[Dict]:
    """Cards kept for a player count, following the removal symbols."""
    removed = set(SETUP_REMOVALS[str(player_count)])
    return [card for card in CARDS if card["dots"] not in removed]


def _area_key(player_id: str, area: int) -> str:
    return "{}:{}".format(player_id, area)


def _config(config: Optional[Dict]) -> Dict:
    if config is None:
        config = {}
    if not isinstance(config, dict) or set(config) - {"seed"}:
        raise ValueError("invalid dnup configuration")
    result: Dict = {}
    if "seed" in config:
        seed = config["seed"]
        if type(seed) is not int and not (isinstance(seed, str) and 1 <= len(seed) <= 80):
            raise ValueError("invalid seed")
        result["seed"] = seed
    return result


def _areas_per_player(player_count: int) -> int:
    return 2 if player_count == 2 else 1


def _record(state: Dict, entry: Dict) -> None:
    entry = dict(entry)
    entry["number"] = state["turn_number"]
    state["history"].append(entry)
    state["history"] = state["history"][-80:]


def _discard_area(state: Dict, player_id: str, area: int, reason: str) -> bool:
    key = _area_key(player_id, area)
    entry = state["table"].pop(key, None)
    if not entry:
        return False
    for card in entry["cards"]:
        state["discard"].append(card)
    _record(state, {
        "type": "discard", "player_id": player_id, "area": area,
        "count": len(entry["cards"]), "reason": reason,
    })
    return True


def _conflicting_set(state: Dict, size: int, value: int, ignore_key: Optional[str] = None) -> Optional[Dict]:
    """A set on the table that a new set of this size and value would not beat."""
    for key, entry in state["table"].items():
        if key == ignore_key:
            continue
        if len(entry["cards"]) == size and entry["cards"][0]["value"] >= value:
            return entry
    return None


def _beat_smaller_sets(state: Dict, size: int, value: int, ignore_key: str) -> List[Dict]:
    """Return every smaller set of the same size to its owner, rotated."""
    beaten: List[Dict] = []
    for key in [key for key, entry in state["table"].items()
                if key != ignore_key and len(entry["cards"]) == size
                and entry["cards"][0]["value"] < value]:
        entry = state["table"].pop(key)
        owner = entry["owner"]
        player = state["players"][owner]
        if player["finished"]:
            for card in entry["cards"]:
                state["discard"].append(card)
            _record(state, {
                "type": "beaten", "player_id": owner, "area": entry["area"],
                "count": len(entry["cards"]), "value": entry["cards"][0]["value"],
                "discarded": True,
            })
        else:
            for card in entry["cards"]:
                card["value"] = other_value(card["id"], card["value"])
                player["hand"].append(card)
            _record(state, {
                "type": "beaten", "player_id": owner, "area": entry["area"],
                "count": len(entry["cards"]), "value": entry["cards"][0]["value"],
                "discarded": False,
            })
        beaten.append({"player_id": owner, "area": entry["area"], "count": len(entry["cards"])})
    return beaten


def _hand_cards(player: Dict, card_ids: List[int]) -> Optional[List[Dict]]:
    picked: List[Dict] = []
    for card_id in card_ids:
        match = next((card for card in player["hand"] if card["id"] == card_id), None)
        if match is None or any(card["id"] == card_id for card in picked):
            return None
        picked.append(match)
    return picked


def _remove_from_hand(player: Dict, cards: List[Dict]) -> None:
    for card in cards:
        player["hand"] = [held for held in player["hand"] if held["id"] != card["id"]]


def _close_round(state: Dict, game_over: bool) -> None:
    order = state["turn_order"]
    summary = {
        "round_number": state["round_number"],
        "starter": state["starter"],
        "awards": copy.deepcopy(state["round_awards_log"]),
        "players": [
            {
                "player_id": pid,
                "name": state["player_meta"][pid].get("name", pid),
                "tokens": state["players"][pid]["tokens"],
                "finish_rank": state["players"][pid]["finish_rank"],
                "hand_count": len(state["players"][pid]["hand"]),
            }
            for pid in order
        ],
        "game_over": game_over,
    }
    state["round_summary"] = summary
    state["score_history"].append(copy.deepcopy(summary))
    state["current_turn"] = None
    state["current_area"] = 1
    state["next_round_ready"] = []
    state["confirm_ready"] = []
    if game_over:
        state["game_over"] = True
        state["phase"] = "game_over"
        target = state["target_tokens"]
        state["winner_ids"] = [pid for pid in order if state["players"][pid]["tokens"] >= target]
    else:
        state["phase"] = "round_summary"


def _finish_player(state: Dict, player_id: str) -> bool:
    """Mark a player as out of cards.  Returns True when the round is over."""
    count = len(state["turn_order"])
    player = state["players"][player_id]
    state["finish_count"] += 1
    rank = state["finish_count"]
    player["finished"] = True
    player["finish_rank"] = rank
    awards = ROUND_AWARDS[str(count)]
    award = awards[rank - 1] if rank - 1 < len(awards) else 0
    player["tokens"] += award
    state["round_awards_log"].append({"player_id": player_id, "rank": rank, "tokens": award})
    _record(state, {
        "type": "finished", "player_id": player_id, "rank": rank, "tokens": award,
        "total": player["tokens"],
    })
    if player["tokens"] >= state["target_tokens"]:
        _close_round(state, game_over=True)
        return True
    if state["finish_count"] >= (1 if count == 2 else 2):
        _close_round(state, game_over=False)
        return True
    return False


def _advance_turn(state: Dict) -> None:
    order = state["turn_order"]
    count = len(order)
    if count == 2:
        state["turn_step"] += 1
        step = state["turn_step"]
        index = ((step - 1) // 2 + 1) % 2
        area = (step - 1) % 2 + 1
        state["current_turn"] = state["starter_order"][index]
        state["current_area"] = area
        _discard_area(state, state["current_turn"], area, "turn")
        return
    index = order.index(state["current_turn"])
    for _ in range(count):
        index = (index + 1) % count
        pid = order[index]
        if state["players"][pid]["finished"]:
            _discard_area(state, pid, 1, "out")
            continue
        state["current_turn"] = pid
        state["current_area"] = 1
        _discard_area(state, pid, 1, "turn")
        return


def _start_round(state: Dict) -> None:
    order = state["turn_order"]
    count = len(order)
    rng = random.Random("{}:{}".format(state["base_seed"], state["round_number"]))
    deck = []
    for card in deck_for(count):
        deck.append({"id": card["id"], "value": card["values"][rng.randrange(2)]})
    rng.shuffle(deck)
    for index, pid in enumerate(order):
        player = state["players"][pid]
        player["hand"] = deck[index::count]
        player["finished"] = False
        player["finish_rank"] = None
    starter = next(
        pid for pid in order
        if any(card["id"] == STAR_CARD_ID for card in state["players"][pid]["hand"])
    )
    state["starter"] = starter
    state["starter_order"] = [starter] + [pid for pid in order if pid != starter]
    state["table"] = {}
    state["discard"] = []
    state["history"] = []
    state["turn_number"] = 0
    state["turn_step"] = 0
    state["finish_count"] = 0
    state["round_awards_log"] = []
    state["round_summary"] = None
    state["next_round_ready"] = []
    state["phase"] = "playing"
    state["current_turn"] = starter
    state["current_area"] = 2 if count == 2 else 1
    _record(state, {"type": "round_start", "player_id": starter, "round": state["round_number"]})


def _legal_plays(state: Dict, player_id: str) -> List[Dict]:
    player = state["players"][player_id]
    groups: Dict[int, List[int]] = {}
    for card in player["hand"]:
        groups.setdefault(card["value"], []).append(card["id"])
    plays = []
    for value, ids in sorted(groups.items()):
        sizes = []
        for size in range(1, len(ids) + 1):
            if _conflicting_set(state, size, value) is None:
                sizes.append(size)
        if sizes:
            plays.append({"value": value, "card_ids": ids, "sizes": sizes})
    return plays


def _legal_adds(state: Dict, player_id: str) -> List[Dict]:
    player = state["players"][player_id]
    adds = []
    for key, entry in state["table"].items():
        owner = entry["owner"]
        if owner == player_id or state["players"][owner]["finished"]:
            continue
        value = entry["cards"][0]["value"]
        size = len(entry["cards"]) + 1
        if _conflicting_set(state, size, value, ignore_key=key) is not None:
            continue
        for card in player["hand"]:
            if card["value"] == value:
                adds.append({
                    "card": card["id"], "value": value, "target_player": owner,
                    "area": entry["area"], "size": size,
                })
    return adds


def _legal_takes(state: Dict, player_id: str) -> List[Dict]:
    takes = []
    for entry in state["table"].values():
        owner = entry["owner"]
        if owner == player_id or state["players"][owner]["finished"]:
            continue
        takes.append({
            "target_player": owner, "area": entry["area"],
            "count": len(entry["cards"]), "value": entry["cards"][0]["value"],
        })
    return takes


def _all_humans_confirmed(state: Dict) -> bool:
    humans = [pid for pid in state["turn_order"]
              if not state["player_meta"][pid].get("is_bot")]
    return all(pid in state["confirm_ready"] for pid in humans)


def _available_actions(state: Dict, player_id: str) -> List[str]:
    if player_id not in state["players"]:
        return []
    if state["phase"] == "game_over":
        actions = []
        if player_id not in state["confirm_ready"]:
            actions.append("confirm_results")
        if _all_humans_confirmed(state) and player_id not in state["rematch_ready"]:
            actions.append("play_again")
        return actions
    if state["phase"] == "round_summary":
        return [] if player_id in state["next_round_ready"] else ["next_round"]
    if state["phase"] != "playing" or state["current_turn"] != player_id:
        return []
    actions = []
    if _legal_plays(state, player_id):
        actions.append("play")
    if _legal_adds(state, player_id):
        actions.append("add")
    if _legal_takes(state, player_id):
        actions.append("take")
    if state["players"][player_id]["hand"]:
        actions.append("rotate")
    return actions


class DnupGame:
    game_id = "dnup"
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not MIN_PLAYERS <= len(players) <= MAX_PLAYERS:
            raise ValueError("dnup requires 2 to 5 players")
        meta = {player["player_id"]: dict(player) for player in players}
        if len(meta) != len(players):
            raise ValueError("player IDs must be unique")
        order = sorted(meta, key=lambda pid: (meta[pid].get("seat", 0), pid))
        cfg = _config(config)
        base_seed = cfg.get("seed", secrets.token_hex(16))
        count = len(order)
        state = {
            "version": 1,
            "config": cfg,
            "base_seed": base_seed,
            "player_meta": meta,
            "turn_order": order,
            "players": {
                pid: {"hand": [], "tokens": 0, "finished": False, "finish_rank": None}
                for pid in order
            },
            "round_number": 1,
            "phase": "playing",
            "table": {},
            "discard": [],
            "current_turn": None,
            "current_area": 1,
            "turn_number": 0,
            "turn_step": 0,
            "finish_count": 0,
            "round_awards_log": [],
            "history": [],
            "round_summary": None,
            "score_history": [],
            "next_round_ready": [],
            "confirm_ready": [],
            "rematch_ready": [],
            "winner_ids": [],
            "game_over": False,
            "target_tokens": TARGET_TOKENS[str(count)],
            "areas_per_player": _areas_per_player(count),
            "starter": None,
            "starter_order": [],
        }
        _start_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        return _available_actions(state, player_id)

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "unknown player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        if kind not in _available_actions(state, player_id):
            return [], "action not available"
        events: List[Dict] = []

        if kind == "next_round":
            state["next_round_ready"].append(player_id)
            events.append({"type": "dnup:next_round", "payload": {"player_id": player_id}})
            if set(state["next_round_ready"]) == set(state["turn_order"]):
                state["round_number"] += 1
                _start_round(state)
                events.append({"type": "dnup:round_started",
                               "payload": {"round_number": state["round_number"]}})
            return events, None

        if kind == "confirm_results":
            state["confirm_ready"].append(player_id)
            events.append({"type": "dnup:confirm_results", "payload": {"player_id": player_id}})
            return events, None

        if kind == "play_again":
            state["rematch_ready"].append(player_id)
            fresh = DnupGame.init_game(
                {"seed": secrets.token_hex(16)},
                [dict(state["player_meta"][pid], seat=index)
                 for index, pid in enumerate(state["turn_order"])],
            )
            state.clear()
            state.update(fresh)
            events.append({"type": "dnup:play_again", "payload": {"player_id": player_id}})
            return events, None

        player = state["players"][player_id]
        area = state["current_area"]

        if kind == "play":
            card_ids = action.get("cards")
            if not isinstance(card_ids, list) or not card_ids or any(type(cid) is not int for cid in card_ids):
                return [], "invalid card list"
            if "area" in action and action["area"] != area:
                return [], "wrong play area"
            cards = _hand_cards(player, card_ids)
            if cards is None:
                return [], "cards are not in your hand"
            if len({card["value"] for card in cards}) != 1:
                return [], "a set must share one value"
            value = cards[0]["value"]
            size = len(cards)
            if _conflicting_set(state, size, value) is not None:
                return [], "that set does not beat the set already on the table"
            _remove_from_hand(player, cards)
            key = _area_key(player_id, area)
            state["table"][key] = {"owner": player_id, "area": area, "cards": cards}
            _record(state, {
                "type": "play", "player_id": player_id, "area": area, "value": value,
                "count": size, "cards": [card_public(card) for card in cards],
            })
            beaten = _beat_smaller_sets(state, size, value, key)
            events.append({"type": "dnup:play", "payload": {
                "player_id": player_id, "area": area, "value": value, "count": size, "beaten": beaten,
            }})

        elif kind == "add":
            card_id = action.get("card")
            target = action.get("target_player")
            target_area = action.get("area", 1)
            if type(card_id) is not int or not isinstance(target, str) or target not in state["players"]:
                return [], "invalid add"
            if target == player_id:
                return [], "you can only add to an opponent's set"
            if target_area not in (1, state["areas_per_player"]):
                return [], "unknown play area"
            key = _area_key(target, target_area)
            entry = state["table"].get(key)
            if not entry:
                return [], "there is no set there"
            if state["players"][target]["finished"]:
                return [], "that player is out of the round"
            cards = _hand_cards(player, [card_id])
            if cards is None:
                return [], "that card is not in your hand"
            card = cards[0]
            value = entry["cards"][0]["value"]
            if card["value"] != value:
                return [], "the card must match the set"
            size = len(entry["cards"]) + 1
            if _conflicting_set(state, size, value, ignore_key=key) is not None:
                return [], "the grown set would not beat the set already on the table"
            _remove_from_hand(player, [card])
            entry["cards"].append(card)
            _record(state, {
                "type": "add", "player_id": player_id, "target_player": target,
                "area": target_area, "value": value, "count": size,
                "cards": [card_public(held) for held in entry["cards"]],
            })
            beaten = _beat_smaller_sets(state, size, value, key)
            events.append({"type": "dnup:add", "payload": {
                "player_id": player_id, "target_player": target, "area": target_area,
                "value": value, "count": size, "beaten": beaten,
            }})

        elif kind == "take":
            target = action.get("target_player")
            target_area = action.get("area", 1)
            if not isinstance(target, str) or target not in state["players"]:
                return [], "invalid take"
            if target == player_id:
                return [], "you can only take an opponent's set"
            if target_area not in (1, state["areas_per_player"]):
                return [], "unknown play area"
            key = _area_key(target, target_area)
            entry = state["table"].get(key)
            if not entry:
                return [], "there is no set there"
            if state["players"][target]["finished"]:
                return [], "that player is out of the round"
            del state["table"][key]
            for card in entry["cards"]:
                card["value"] = other_value(card["id"], card["value"])
                player["hand"].append(card)
            _record(state, {
                "type": "take", "player_id": player_id, "target_player": target,
                "area": target_area, "count": len(entry["cards"]),
                "value": entry["cards"][0]["value"],
                "cards": [card_public(card) for card in entry["cards"]],
            })
            events.append({"type": "dnup:take", "payload": {
                "player_id": player_id, "target_player": target, "area": target_area,
                "count": len(entry["cards"]),
            }})

        elif kind == "rotate":
            for card in player["hand"]:
                card["value"] = other_value(card["id"], card["value"])
            _record(state, {"type": "rotate", "player_id": player_id, "count": len(player["hand"])})
            events.append({"type": "dnup:rotate", "payload": {"player_id": player_id}})

        state["turn_number"] += 1
        if not player["hand"] and not player["finished"]:
            if _finish_player(state, player_id):
                return events, None
        _advance_turn(state)
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        order = state["turn_order"]
        table = []
        for pid in order:
            for area in range(1, state["areas_per_player"] + 1):
                entry = state["table"].get(_area_key(pid, area))
                if not entry:
                    continue
                table.append({
                    "owner": pid, "area": area, "size": len(entry["cards"]),
                    "value": entry["cards"][0]["value"],
                    "cards": [card_public(card) for card in entry["cards"]],
                })
        players = []
        for pid in order:
            player = state["players"][pid]
            meta = state["player_meta"][pid]
            players.append({
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "tokens": player["tokens"],
                "hand_count": len(player["hand"]),
                "finished": player["finished"],
                "finish_rank": player["finish_rank"],
                "hand": [card_public(card) for card in player["hand"]] if pid == viewer_id else None,
            })
        own = state["players"].get(viewer_id)
        playing = state["phase"] == "playing" and state["current_turn"] == viewer_id
        return {
            "game_id": DnupGame.game_id,
            "you": viewer_id,
            "phase": state["phase"],
            "round_number": state["round_number"],
            "turn_number": state["turn_number"],
            "current_turn": state["current_turn"],
            "current_area": state["current_area"],
            "starter": state["starter"],
            "target_tokens": state["target_tokens"],
            "areas_per_player": state["areas_per_player"],
            "players": players,
            "table": table,
            "discard_count": len(state["discard"]),
            "deck_size": len(deck_for(len(order))),
            "legal_actions": _available_actions(state, viewer_id),
            "legal_plays": _legal_plays(state, viewer_id) if playing else [],
            "legal_adds": _legal_adds(state, viewer_id) if playing else [],
            "legal_takes": _legal_takes(state, viewer_id) if playing else [],
            "history": copy.deepcopy(state["history"]),
            "round_summary": copy.deepcopy(state["round_summary"]),
            "score_history": copy.deepcopy(state["score_history"]),
            "next_round_ready": list(state["next_round_ready"]),
            "confirm_ready": list(state["confirm_ready"]),
            "rematch_ready": list(state["rematch_ready"]),
            "winner_ids": list(state["winner_ids"]),
            "game_over": state["game_over"],
            "your_hand": [card_public(card) for card in own["hand"]] if own else [],
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        action = _bot_choose(state, bot_id)
        if action is None:
            return None
        return {**action, "delay_ms": 900}

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)


# --------------------------------------------------------------------------- #
# Bot
# --------------------------------------------------------------------------- #

def _hand_quality(hand: List[Dict]) -> float:
    if not hand:
        return 0.0
    groups = Counter(card["value"] for card in hand)
    return 4.0 * sum(size * size for size in groups.values()) + 3.0 * max(groups.values())


def _position_score(state: Dict, player_id: str) -> float:
    player = state["players"][player_id]
    hand = player["hand"]
    if not hand:
        return 1000.0
    score = -12.0 * len(hand) + _hand_quality(hand)
    for pid, other in state["players"].items():
        if pid != player_id:
            score += 1.0 * len(other["hand"])
    for entry in state["table"].values():
        if entry["owner"] != player_id:
            continue
        size = len(entry["cards"])
        value = entry["cards"][0]["value"]
        # A low set of many cards is the easiest thing for an opponent to beat.
        score -= 0.4 * (10 - value) * size
    return score


def _bot_choose(state: Dict, bot_id: str) -> Optional[Dict]:
    legal = _available_actions(state, bot_id)
    if not legal:
        return None
    if "next_round" in legal:
        return {"type": "next_round"}
    if "confirm_results" in legal:
        return {"type": "confirm_results"}
    if "play_again" in legal:
        return {"type": "play_again"}

    candidates: List[Dict] = []
    for play in _legal_plays(state, bot_id):
        for size in play["sizes"]:
            candidates.append({"type": "play", "cards": play["card_ids"][:size]})
    for add in _legal_adds(state, bot_id):
        candidates.append({
            "type": "add", "card": add["card"],
            "target_player": add["target_player"], "area": add["area"],
        })
    for take in _legal_takes(state, bot_id):
        candidates.append({
            "type": "take", "target_player": take["target_player"], "area": take["area"],
        })
    if "rotate" in legal:
        candidates.append({"type": "rotate"})

    rng = random.Random("{}:{}:{}".format(state["base_seed"], state["turn_number"], bot_id))
    best_action = None
    best_score = None
    for candidate in candidates:
        trial = copy.deepcopy(state)
        _, error = DnupGame.apply_action(trial, bot_id, candidate)
        if error:
            continue
        score = _position_score(trial, bot_id)
        if trial["game_over"] and bot_id in trial["winner_ids"]:
            score += 5000.0
        elif trial["phase"] in ("round_summary", "game_over"):
            awards = {entry["player_id"]: entry["tokens"] for entry in trial["round_awards_log"]}
            score += 400.0 * awards.get(bot_id, 0)
        score += rng.random() * 0.5
        if best_score is None or score > best_score:
            best_score = score
            best_action = candidate
    return best_action
