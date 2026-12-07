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
import time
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
_POSITION_MEMORY = 60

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


def _public_signature(state: Dict) -> str:
    """What every player can see: the sets on the table and the hand sizes.

    The result is a string so that it survives a save and load as a hashable key.
    """
    sets = sorted(
        "{}:{}:{}".format(entry["owner"], entry["area"],
                          ",".join("{}-{}".format(card["id"], card["value"]) for card in entry["cards"]))
        for entry in state["table"].values()
    )
    sizes = ",".join(str(len(state["players"][pid]["hand"])) for pid in sorted(state["players"]))
    return "|".join(sets) + "/" + sizes


def _record_position(state: Dict) -> None:
    """Keep the recent public positions so a bot can notice a game going in circles."""
    positions = state.get("positions")
    if positions is None:
        return  # search copies do not keep this
    positions.append(_public_signature(state))
    if len(positions) > _POSITION_MEMORY:
        del positions[:-_POSITION_MEMORY]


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
    # The bot counts cards from the whole round, so it keeps its own untrimmed copy.
    if "round_log" in state:
        state["round_log"].append(entry)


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
    state["round_log"] = []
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
            "round_log": [],
            "positions": [],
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
                _record_position(state)
                return events, None
        _advance_turn(state)
        _record_position(state)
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
        state = copy.deepcopy(payload)
        state.setdefault("round_log", [])
        state.setdefault("positions", [])
        return state


# --------------------------------------------------------------------------- #
# Bot
# --------------------------------------------------------------------------- #
#
# The bot only uses public information: its own hand, the sets on the table, the
# hand sizes and the tokens.  For every legal move it deals the unseen cards to
# the opponents in several plausible ways, plays the rest of the round out with a
# fast greedy policy, and keeps the move with the best average result.

# Rollouts per move.  48 beat 16 clearly and 64 was no better than 48.
_BOT_STAGES = (48,)
_BOT_TIME_BUDGET = 0.6
_ROLLOUT_LIMIT = 80
_GAME_WON = 20.0
_GAME_LOST = -20.0
_EDGE_WEIGHT = 0.03
_LATE_WEIGHT = 0.002   # finishing later is worth a little less, so a tie goes to the quick win
_REPEAT_LIMIT = 2      # a public position may come up twice; a third time is a loop
_REPEAT_PENALTY = 3.0

_POLICY_WEIGHTS = {
    "card": 100.0,     # every card left in hand
    "group": 12.0,     # squared group sizes: a big set leaves in a single turn
    "best": 10.0,      # the largest group
    "high": 1.5,       # high cards are rarely blocked or beaten
    "other": 0.35,     # the same measure on the rotated side of the hand
    "block": 2.0,      # a set on the table blocks lower sets of its size
    "risk": 0.8,       # a low set is easy to beat and comes back rotated
    "add": 4.0,        # adding gives a card away for good
    "add_beat": 6.0,   # an add that sends another set back
    "rotate": 6.0,     # rotating costs a whole turn
    "take": 4.0,       # taking costs a turn and adds cards
    "finish": 40.0,    # emptying the hand ends the round in your favour
}


def _hand_score(counts: Dict[int, int], others: Dict[int, int], total: int) -> float:
    """How good a hand is: few cards, large groups, high values, on both sides."""
    weights = _POLICY_WEIGHTS
    score = -weights["card"] * total
    for scale, table in ((1.0, counts), (weights["other"], others)):
        if not table:
            continue
        score += scale * (
            weights["group"] * sum(size * size for size in table.values())
            + weights["best"] * max(table.values())
            + weights["high"] * sum(value * size for value, size in table.items()) / 10.0
        )
    return score


def _play_order(hand: List[Dict], ids: List[int]) -> List[Tuple[int, int]]:
    """Card ids of one value with their other side, weakest other side first."""
    by_id = {card["id"]: card for card in hand}
    sides = Counter(other_value(card["id"], card["value"]) for card in hand)
    order = [(cid, other_value(cid, by_id[cid]["value"])) for cid in ids]
    order.sort(key=lambda item: (sides[item[1]], item[1], item[0]))
    return order


def _weakest_first(hand: List[Dict], sides: Counter) -> Dict[int, List[Tuple[int, int, int]]]:
    """Every value in the hand with its cards as (side count, side, id), weakest first."""
    orders: Dict[int, List[Tuple[int, int, int]]] = {}
    for card in hand:
        side = other_value(card["id"], card["value"])
        orders.setdefault(card["value"], []).append((sides[side], side, card["id"]))
    for order in orders.values():
        order.sort()
    return orders


def _drop_card(counts: Dict[int, int], others: Dict[int, int], value: int, side: int) -> None:
    """Take one card showing this value with that other side out of both tables."""
    counts[value] -= 1
    if not counts[value]:
        del counts[value]
    others[side] -= 1
    if not others[side]:
        del others[side]


def _weakest_card(hand: List[Dict], value: int) -> Tuple[int, int]:
    """The card of this value whose other side is the least useful to keep."""
    return _play_order(hand, [card["id"] for card in hand if card["value"] == value])[0]


def _policy_action(state: Dict, player_id: str) -> Dict:
    """Greedy move for rollouts: shed cards, keep large groups and high values."""
    weights = _POLICY_WEIGHTS
    hand = state["players"][player_id]["hand"]
    total = len(hand)
    counts = Counter(card["value"] for card in hand)
    sides = Counter(other_value(card["id"], card["value"]) for card in hand)
    orders = _weakest_first(hand, sides)
    # A new set has to beat the highest set of its size that is already out.
    highest: Dict[int, int] = {}
    for entry in state["table"].values():
        size = len(entry["cards"])
        value = entry["cards"][0]["value"]
        if value > highest.get(size, 0):
            highest[size] = value
    best_action: Optional[Dict] = None
    best_score: Optional[float] = None

    def offer(action: Dict, score: float) -> None:
        nonlocal best_action, best_score
        if best_score is None or score > best_score:
            best_action, best_score = action, score

    def returned(after: Dict[int, int], after_sides: Dict[int, int], skip: Optional[str],
                 size: int, value: int) -> int:
        """Own sets that a new set of this size and value beats; their cards come back rotated."""
        gained = 0
        for key, entry in state["table"].items():
            if key == skip or entry["owner"] != player_id:
                continue
            if len(entry["cards"]) != size or entry["cards"][0]["value"] >= value:
                continue
            for card in entry["cards"]:
                side = other_value(card["id"], card["value"])
                after[side] = after.get(side, 0) + 1
                after_sides[card["value"]] = after_sides.get(card["value"], 0) + 1
                gained += 1
        return gained

    for value, order in orders.items():
        for size in range(1, len(order) + 1):
            if value <= highest.get(size, 0):
                continue
            after, after_sides = dict(counts), dict(sides)
            for _, side, _ in order[:size]:
                _drop_card(after, after_sides, value, side)
            left = total - size + returned(after, after_sides, None, size, value)
            score = _hand_score(after, after_sides, left)
            score += weights["block"] * value
            score -= weights["risk"] * (10 - value) * (1.0 if size == 1 else 0.5)
            if not left:
                score += weights["finish"]
            offer({"type": "play", "cards": [card_id for _, _, card_id in order[:size]]}, score)

    for key, entry in state["table"].items():
        owner = entry["owner"]
        if owner == player_id or state["players"][owner]["finished"]:
            continue
        value = entry["cards"][0]["value"]
        size = len(entry["cards"]) + 1
        if value in orders and value > highest.get(size, 0):
            _, side, card_id = orders[value][0]
            after, after_sides = dict(counts), dict(sides)
            _drop_card(after, after_sides, value, side)
            beaten = sum(
                1 for other_key, other in state["table"].items()
                if other_key != key and len(other["cards"]) == size
                and other["cards"][0]["value"] < value
            )
            left = total - 1 + returned(after, after_sides, key, size, value)
            score = _hand_score(after, after_sides, left)
            score += weights["add"] + weights["add_beat"] * beaten
            if not left:
                score += weights["finish"]
            offer({"type": "add", "card": card_id, "target_player": owner, "area": entry["area"]}, score)
        after, after_sides = dict(counts), dict(sides)
        for card in entry["cards"]:
            side = other_value(card["id"], card["value"])
            after[side] = after.get(side, 0) + 1
            after_sides[card["value"]] = after_sides.get(card["value"], 0) + 1
        score = _hand_score(after, after_sides, total + len(entry["cards"])) - weights["take"]
        offer({"type": "take", "target_player": owner, "area": entry["area"]}, score)

    if total:
        offer({"type": "rotate"}, _hand_score(sides, counts, total) - weights["rotate"])
    return best_action or {"type": "rotate"}


def _round_payoff(state: Dict, bot_id: str, finished: bool) -> float:
    """What the bot gets out of the round that was just played."""
    me = state["players"][bot_id]
    target = state["target_tokens"]
    if finished:
        if me["tokens"] >= target:
            return _GAME_WON
        if any(player["tokens"] >= target for pid, player in state["players"].items() if pid != bot_id):
            return _GAME_LOST
        gain = sum(entry["tokens"] for entry in state["round_awards_log"] if entry["player_id"] == bot_id)
    else:
        gain = 0.0
    rivals = [len(player["hand"]) for pid, player in state["players"].items() if pid != bot_id]
    edge = min(rivals) - len(me["hand"]) if rivals else 0.0
    return gain + _EDGE_WEIGHT * edge


def _rollout(state: Dict, bot_id: str) -> float:
    """Play the rest of the round with the greedy policy and score it for the bot."""
    steps = 0
    finish_step = _ROLLOUT_LIMIT
    while state["phase"] == "playing" and steps < _ROLLOUT_LIMIT:
        player_id = state["current_turn"]
        DnupGame.apply_action(state, player_id, _policy_action(state, player_id))
        steps += 1
        if finish_step == _ROLLOUT_LIMIT and not state["players"][bot_id]["hand"]:
            finish_step = steps
    payoff = _round_payoff(state, bot_id, state["phase"] != "playing")
    return payoff - _LATE_WEIGHT * finish_step


def _clone_for_search(state: Dict) -> Dict:
    """Cheap copy of a state for rollouts; the hidden piles and logs are left out."""
    clone = dict(state)
    clone["players"] = {
        pid: {
            "hand": [dict(card) for card in player["hand"]],
            "tokens": player["tokens"],
            "finished": player["finished"],
            "finish_rank": player["finish_rank"],
        }
        for pid, player in state["players"].items()
    }
    clone["table"] = {
        key: {"owner": entry["owner"], "area": entry["area"],
              "cards": [dict(card) for card in entry["cards"]]}
        for key, entry in state["table"].items()
    }
    clone.pop("positions", None)
    clone.pop("round_log", None)
    clone["discard"] = []
    clone["history"] = []
    clone["score_history"] = []
    clone["round_summary"] = None
    clone["round_awards_log"] = list(state["round_awards_log"])
    clone["next_round_ready"] = []
    clone["confirm_ready"] = []
    clone["rematch_ready"] = []
    clone["winner_ids"] = []
    return clone


def _known_cards(state: Dict) -> Dict[str, Dict[int, int]]:
    """Cards in other hands whose active value everyone saw on the table.

    A set that is beaten or taken goes back into a hand rotated, and the table
    shows which cards those were, so their new value is public knowledge.
    """
    history = state.get("round_log") or state["history"]
    if not history or history[0]["type"] != "round_start" or history[0].get("round") != state["round_number"]:
        return {}  # the log does not hold the whole round, so nothing can be trusted
    table: Dict[Tuple[str, int], List[Tuple[int, int]]] = {}
    known: Dict[str, Dict[int, int]] = {pid: {} for pid in state["turn_order"]}
    for record in history:
        kind = record["type"]
        if kind == "play":
            table[(record["player_id"], record["area"])] = [
                (card["id"], card["value"]) for card in record["cards"]]
            for card in record["cards"]:
                known[record["player_id"]].pop(card["id"], None)
        elif kind == "add":
            card = record["cards"][-1]
            table.setdefault((record["target_player"], record["area"]), []).append(
                (card["id"], card["value"]))
            known[record["player_id"]].pop(card["id"], None)
        elif kind == "take":
            table.pop((record["target_player"], record["area"]), None)
            for card in record["cards"]:
                known[record["player_id"]][card["id"]] = card["value"]
        elif kind == "beaten":
            cards = table.pop((record["player_id"], record["area"]), [])
            if not record.get("discarded"):
                for card_id, value in cards:
                    known[record["player_id"]][card_id] = other_value(card_id, value)
        elif kind == "discard":
            table.pop((record["player_id"], record["area"]), None)
        elif kind == "rotate":
            hand = known[record["player_id"]]
            for card_id in list(hand):
                hand[card_id] = other_value(card_id, hand[card_id])
    return known


def _unseen_cards(state: Dict, bot_id: str, known: Dict[str, Dict[int, int]]) -> List[Tuple[int, Tuple[int, int]]]:
    """Every card that is in no hand the bot can account for and not on the table."""
    seen = {card["id"] for card in state["players"][bot_id]["hand"]}
    for entry in state["table"].values():
        seen.update(card["id"] for card in entry["cards"])
    for hand in known.values():
        seen.update(hand)
    return [(card["id"], tuple(card["values"]))
            for card in deck_for(len(state["turn_order"])) if card["id"] not in seen]


def _sample_world(state: Dict, bot_id: str, pool: List[Tuple[int, Tuple[int, int]]],
                  known: Dict[str, Dict[int, int]], rng: random.Random) -> Dict:
    """Deal the unseen cards to the opponents in one plausible way."""
    world = _clone_for_search(state)
    cards = [{"id": card_id, "value": values[rng.randrange(2)]} for card_id, values in pool]
    rng.shuffle(cards)
    index = 0
    for pid in state["turn_order"]:
        if pid == bot_id:
            continue
        size = len(state["players"][pid]["hand"])
        fixed = [{"id": card_id, "value": value} for card_id, value in known.get(pid, {}).items()]
        if len(fixed) > size:
            fixed = []  # the log and the hand disagree; trust the hand
        world["players"][pid]["hand"] = fixed + cards[index:index + size - len(fixed)]
        index += size - len(fixed)
    return world


def _bot_candidates(state: Dict, bot_id: str) -> List[Dict]:
    """Every legal move, with the weakest card chosen whenever a value has a choice."""
    hand = state["players"][bot_id]["hand"]
    # Each move carries (cards given away, value) so that equal results favour
    # the move that sheds more, and an empty hand wins any tie.
    ranked: List[Tuple[Tuple[int, int], Dict]] = []
    for play in _legal_plays(state, bot_id):
        order = _play_order(hand, play["card_ids"])
        for size in play["sizes"]:
            ranked.append(((size, play["value"]), {"type": "play", "cards": [cid for cid, _ in order[:size]]}))
    for add in _legal_adds(state, bot_id):
        if add["card"] != _weakest_card(hand, add["value"])[0]:
            continue
        ranked.append(((1, add["value"]), {
            "type": "add", "card": add["card"],
            "target_player": add["target_player"], "area": add["area"],
        }))
    for take in _legal_takes(state, bot_id):
        ranked.append(((0, 0), {
            "type": "take", "target_player": take["target_player"], "area": take["area"],
        }))
    if hand:
        ranked.append(((0, 0), {"type": "rotate"}))
    ranked.sort(key=lambda item: item[0], reverse=True)
    return [action for _, action in ranked]


def _bot_choose(state: Dict, bot_id: str) -> Optional[Dict]:
    legal = _available_actions(state, bot_id)
    if not legal:
        return None
    for kind in ("next_round", "confirm_results", "play_again"):
        if kind in legal:
            return {"type": kind}

    candidates = _bot_candidates(state, bot_id)
    if not candidates:
        return None
    if len(candidates) == 1:
        return candidates[0]

    rng = random.Random("{}:{}:{}".format(state["base_seed"], state["turn_number"], bot_id))
    known = _known_cards(state)
    pool = _unseen_cards(state, bot_id, known)
    # A move that brings back a position the recent play has already seen twice is a loop.
    seen = Counter(state.get("positions") or [])
    loops = [0.0] * len(candidates)
    for index, action in enumerate(candidates):
        trial = _clone_for_search(state)
        _, error = DnupGame.apply_action(trial, bot_id, action)
        if error:
            continue
        repeats = seen[_public_signature(trial)]
        if repeats >= _REPEAT_LIMIT:
            loops[index] = _REPEAT_PENALTY * (repeats - _REPEAT_LIMIT + 1)
    totals = [0.0] * len(candidates)
    counts = [0] * len(candidates)
    alive = list(range(len(candidates)))
    deadline = time.perf_counter() + _BOT_TIME_BUDGET
    for stage in _BOT_STAGES:
        for _ in range(stage):
            world = _sample_world(state, bot_id, pool, known, rng)
            for index in alive:
                trial = _clone_for_search(world)
                _, error = DnupGame.apply_action(trial, bot_id, candidates[index])
                if error:
                    continue
                totals[index] += _rollout(trial, bot_id)
                counts[index] += 1
            if time.perf_counter() >= deadline:
                break
        alive.sort(key=lambda index: totals[index] / max(1, counts[index]) - loops[index], reverse=True)
        if len(alive) <= 2 or time.perf_counter() >= deadline:
            break
        alive = alive[:len(alive) // 2]
    return candidates[alive[0]]
