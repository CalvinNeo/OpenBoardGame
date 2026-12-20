"""Dead Man's Draw (亡者神抽): a press-your-luck card game for 2-4 players.

Implements the base game from the Mayday Games rulebook: ten suits, sixty loot
cards, a Discard Pile seeded with the lowest card of every suit, and the ten
Suit Abilities. Traits, the Mermaid variant and the Pirate Party variant are
described in designs/task225.md and are not implemented.
"""

import copy
import json
import random
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/dead_mans_draw/cards.json").read_text())
SUIT_IDS: List[str] = [suit["id"] for suit in CATALOG["suits"]]
SUITS: Dict[str, Dict] = {suit["id"]: suit for suit in CATALOG["suits"]}
CARDS: Dict[int, Dict] = {card["id"]: card for card in CATALOG["cards"]}
BUST_ACK_TIMEOUT = 3.0
LOWEST_CARD: Dict[str, int] = {
    suit: min(card["id"] for card in CATALOG["cards"] if card["suit"] == suit) for suit in SUIT_IDS
}

CONFIG_SCHEMA = {"type": "object", "properties": {"seed": {"type": "integer"}}, "additionalProperties": False}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["draw", "bank", "oracle_play", "oracle_bank", "map_pick", "hook_pick",
                          "sword_pick", "cannon_pick", "ack_bust", "confirm_end"]},
        "step": {"type": "integer"},
        "card": {"type": "integer"},
        "suit": {"enum": SUIT_IDS},
        "target": {"type": "string"},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


def _suit(card_id: int) -> str:
    return CARDS[card_id]["suit"]


def _value(card_id: int) -> int:
    return CARDS[card_id]["value"]


def _generator(state: Dict) -> random.Random:
    generator = random.Random()
    saved = state["random_state"]
    generator.setstate((saved[0], tuple(saved[1]), saved[2]))
    return generator


def _bank_add(bank: Dict[str, List[int]], card_id: int) -> None:
    """Keep every Suit Stack sorted so the highest card stays on top."""
    stack = bank.setdefault(_suit(card_id), [])
    stack.append(card_id)
    stack.sort(key=lambda card: (-_value(card), card))


def _bank_remove(bank: Dict[str, List[int]], suit: str) -> int:
    stack = bank[suit]
    card_id = stack.pop(0)
    if not stack:
        del bank[suit]
    return card_id


def _score(bank: Dict[str, List[int]]) -> int:
    return sum(_value(stack[0]) for stack in bank.values() if stack)


def _card_count(bank: Dict[str, List[int]]) -> int:
    return sum(len(stack) for stack in bank.values())


def _deck_suits(state: Dict) -> Dict[str, int]:
    """Public composition of the Draw Pile, countable from face-up cards."""
    counts = {suit: 0 for suit in SUIT_IDS}
    for card_id in state["deck"]:
        counts[_suit(card_id)] += 1
    return counts


def _river_suits(state: Dict) -> set:
    return {_suit(entry["card"]) for entry in state["river"]}


def _log(state: Dict, entry: Dict) -> None:
    state["log"].append({"turn": state["turn"], **entry})
    if len(state["log"]) > 80:
        del state["log"][:-80]


def _hook_targets(state: Dict, player_id: str) -> List[str]:
    bank = state["players"][player_id]["bank"]
    return [suit for suit in SUIT_IDS if bank.get(suit)]


def _cannon_targets(state: Dict, player_id: str) -> List[Dict]:
    return [
        {"target": other, "suit": suit}
        for other in state["turn_order"] if other != player_id
        for suit in SUIT_IDS if state["players"][other]["bank"].get(suit)
    ]


def _sword_targets(state: Dict, player_id: str) -> List[Dict]:
    own = set(state["players"][player_id]["bank"])
    return [
        {"target": other, "suit": suit}
        for other in state["turn_order"] if other != player_id
        for suit in SUIT_IDS
        if suit not in own and state["players"][other]["bank"].get(suit)
    ]


def _finish(state: Dict) -> None:
    scores = {player_id: _score(player["bank"]) for player_id, player in state["players"].items()}
    counts = {player_id: _card_count(player["bank"]) for player_id, player in state["players"].items()}
    best = max(scores.values())
    winners = [player_id for player_id, score in scores.items() if score == best]
    if len(winners) > 1:
        most = max(counts[player_id] for player_id in winners)
        winners = [player_id for player_id in winners if counts[player_id] == most]
    state["winners"] = winners
    state["summary"] = {
        "rows": [
            {
                "player_id": player_id,
                "score": scores[player_id],
                "cards": counts[player_id],
                "suits": {suit: _value(stack[0]) for suit, stack in state["players"][player_id]["bank"].items() if stack},
            }
            for player_id in state["turn_order"]
        ]
    }
    state["active_player"] = None
    state["phase"] = "final_review"
    state["ready"] = []


def _end_turn(state: Dict) -> None:
    if not state["deck"]:
        _finish(state)
        return
    order = state["turn_order"]
    index = order.index(state["active_player"])
    state["active_player"] = order[(index + 1) % len(order)]
    state["turn"] += 1
    state["phase"] = "draw"


def _bust_notice_view(state: Dict, viewer_id: str) -> Optional[Dict]:
    notice = _open_bust_notice(state)
    if notice is None:
        return None
    return {
        "id": notice["id"],
        "player": notice["player"],
        "card": notice["card"],
        "source": notice["source"],
        "river": list(notice["river"]),
        "duplicate": notice["duplicate"],
        "kept": list(notice["kept"]),
        "lost": list(notice["lost"]),
        "acks": list(notice["acks"]),
        "acked": viewer_id in notice["acks"],
        "is_buster": viewer_id == notice["player"],
    }


def _is_bot(state: Dict, player_id: str) -> bool:
    return any(meta.get("player_id") == player_id and meta.get("is_bot") for meta in state["player_meta"])


def _pending_bot_ack(state: Dict, notice: Dict) -> bool:
    return any(meta.get("is_bot") and meta["player_id"] not in notice["acks"] for meta in state["player_meta"])


def _open_bust_notice(state: Dict) -> Optional[Dict]:
    """The bust dialog stays until the buster acknowledges it and then either
    every other player acknowledges or the timeout expires."""
    notice = state.get("bust_notice")
    if not notice:
        return None
    if notice["player"] in notice["acks"]:
        if len(set(notice["acks"])) >= len(state["players"]):
            return None
        if notice["acked_at"] is not None and time.time() - notice["acked_at"] >= BUST_ACK_TIMEOUT:
            return None
    return notice


def _bust(state: Dict, player_id: str, card_id: int, source: str) -> None:
    """Protected cards are banked, everything else sinks into the Discard Pile."""
    bank = state["players"][player_id]["bank"]
    kept, lost = [], []
    river = [entry["card"] for entry in state["river"]]
    for entry in state["river"]:
        (kept if entry["protected"] else lost).append(entry["card"])
    for card in kept:
        _bank_add(bank, card)
    state["discard"].extend(lost)
    state["discard"].append(card_id)
    state["river"] = []
    state["kraken_needed"] = 0
    state["oracle_card"] = None
    state["map_options"] = []
    state["bust_notice"] = {
        "id": state["step"],
        "player": player_id,
        "card": card_id,
        "source": source,
        "river": river,
        "duplicate": next((card for card in river if _suit(card) == _suit(card_id)), None),
        "kept": kept,
        "lost": lost + [card_id],
        "acks": [],
        "acked_at": None,
    }
    _log(state, {"kind": "bust", "player": player_id, "card": card_id, "source": source,
                 "kept": kept, "lost": lost + [card_id]})
    _end_turn(state)


def _collect(state: Dict, player_id: str) -> None:
    bank = state["players"][player_id]["bank"]
    cards = [entry["card"] for entry in state["river"]]
    suits = {_suit(card) for card in cards}
    for card in cards:
        _bank_add(bank, card)
    bonus: List[int] = []
    if {"key", "chest"} <= suits and state["discard"]:
        generator = _generator(state)
        generator.shuffle(state["discard"])
        state["random_state"] = generator.getstate()
        bonus = [state["discard"].pop() for _ in range(min(len(cards), len(state["discard"])))]
        for card in bonus:
            _bank_add(bank, card)
    state["river"] = []
    state["kraken_needed"] = 0
    state["oracle_card"] = None
    state["map_options"] = []
    _log(state, {"kind": "bank", "player": player_id, "cards": cards, "bonus": bonus})
    _end_turn(state)


def _activate(state: Dict, player_id: str, card_id: int) -> None:
    """Resolve a Suit Ability, or hand the next decision to the player."""
    suit = _suit(card_id)
    if suit == "anchor":
        for entry in state["river"][:-1]:
            entry["protected"] = True
    elif suit == "kraken":
        state["kraken_needed"] += 2
    elif suit == "hook":
        if _hook_targets(state, player_id):
            state["phase"] = "hook"
            return
    elif suit == "cannon":
        if _cannon_targets(state, player_id):
            state["phase"] = "cannon"
            return
    elif suit == "sword":
        if _sword_targets(state, player_id):
            state["phase"] = "sword"
            return
    elif suit == "map":
        if state["discard"]:
            generator = _generator(state)
            generator.shuffle(state["discard"])
            state["random_state"] = generator.getstate()
            state["map_options"] = [state["discard"].pop() for _ in range(min(3, len(state["discard"])))]
            state["phase"] = "map"
            return
    elif suit == "oracle":
        if state["deck"]:
            state["oracle_card"] = state["deck"][-1]
            state["phase"] = "oracle"
            return
    state["phase"] = "decide"


def _enter(state: Dict, player_id: str, card_id: int, source: str) -> bool:
    """Add a card to the Play Area. Returns False when it caused a Bust."""
    if _suit(card_id) in _river_suits(state):
        _bust(state, player_id, card_id, source)
        return False
    state["river"].append({"card": card_id, "protected": False})
    if state["kraken_needed"] > 0:
        state["kraken_needed"] -= 1
    _log(state, {"kind": "enter", "player": player_id, "card": card_id, "source": source})
    _activate(state, player_id, card_id)
    return True


def _apply(state: Dict, player_id: str, action: Dict) -> None:
    """Mutate the state for an already validated action."""
    kind = action["type"]
    if kind == "draw":
        _enter(state, player_id, state["deck"].pop(), "deck")
    elif kind == "bank":
        _collect(state, player_id)
    elif kind == "oracle_play":
        card_id = state["deck"].pop()
        state["oracle_card"] = None
        _enter(state, player_id, card_id, "oracle")
    elif kind == "oracle_bank":
        state["oracle_card"] = None
        _collect(state, player_id)
    elif kind == "map_pick":
        chosen = action["card"]
        state["discard"].extend(card for card in state["map_options"] if card != chosen)
        state["map_options"] = []
        _enter(state, player_id, chosen, "map")
    elif kind == "hook_pick":
        card_id = _bank_remove(state["players"][player_id]["bank"], action["suit"])
        _enter(state, player_id, card_id, "hook")
    elif kind == "sword_pick":
        card_id = _bank_remove(state["players"][action["target"]]["bank"], action["suit"])
        _enter(state, player_id, card_id, "sword")
    elif kind == "cannon_pick":
        card_id = _bank_remove(state["players"][action["target"]]["bank"], action["suit"])
        state["discard"].append(card_id)
        _log(state, {"kind": "cannon", "player": player_id, "target": action["target"], "card": card_id})
        state["phase"] = "decide"
    elif kind == "ack_bust":
        notice = state["bust_notice"]
        if player_id not in notice["acks"]:
            notice["acks"].append(player_id)
        if player_id == notice["player"] and notice["acked_at"] is None:
            notice["acked_at"] = time.time()
    elif kind == "confirm_end":
        state["ready"].append(player_id)
        if len(state["ready"]) == len(state["players"]):
            state["phase"] = "game_over"
            state["game_over"] = True


class DeadMansDrawGame:
    game_id = "dead_mans_draw"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        run_bots_on_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 4:
            raise ValueError("Dead Man's Draw needs 2-4 players and a valid configuration")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        deck = list(CARDS)
        generator.shuffle(deck)
        discard = [LOWEST_CARD[suit] for suit in SUIT_IDS]
        generator.shuffle(discard)
        seeded = set(discard)
        state = {
            "game_id": "dead_mans_draw",
            "config": copy.deepcopy(config),
            "player_meta": copy.deepcopy(players),
            "players": {player["player_id"]: {"bank": {}} for player in players},
            "turn_order": [player["player_id"] for player in players],
            "starter": players[0]["player_id"],
            "active_player": players[0]["player_id"],
            "turn": 1,
            "phase": "draw",
            "deck": [card for card in deck if card not in seeded],
            "discard": discard,
            "river": [],
            "kraken_needed": 0,
            "oracle_card": None,
            "map_options": [],
            "log": [],
            "ready": [],
            "summary": None,
            "winners": [],
            "game_over": False,
            "bust_notice": None,
            "step": 0,
            "random_state": generator.getstate(),
        }
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        notice = _open_bust_notice(state)
        if notice is not None:
            if player_id not in notice["acks"]:
                return ["ack_bust"]
            # Once the buster acknowledged and no bot is left to acknowledge,
            # the only thing still pending is the 3 second timeout. Bots keep a
            # harmless repeat acknowledgement available so the platform loop
            # re-checks the timeout instead of stalling on an idle table.
            if notice["player"] in notice["acks"] and _is_bot(state, player_id) and not _pending_bot_ack(state, notice):
                return ["ack_bust"]
            return []
        phase = state["phase"]
        if phase == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if phase == "game_over" or player_id != state["active_player"]:
            return []
        if phase == "draw":
            return ["draw"] if state["deck"] else []
        if phase == "decide":
            actions = ["draw"] if state["deck"] else []
            if state["kraken_needed"] == 0 or not state["deck"]:
                actions.append("bank")
            return actions
        if phase == "oracle":
            return ["oracle_play"] + (["oracle_bank"] if state["kraken_needed"] == 0 else [])
        if phase in ("map", "hook", "sword", "cannon"):
            return [f"{phase}_pick"]
        return []

    @staticmethod
    def get_options(state: Dict, player_id: str) -> Dict:
        """Structured choices for the browser, mirroring get_legal_actions."""
        if player_id != state["active_player"]:
            return {}
        phase = state["phase"]
        if phase == "decide":
            return {"draw": bool(state["deck"]), "bank": state["kraken_needed"] == 0 or not state["deck"]}
        if phase == "oracle":
            return {"play": True, "bank": state["kraken_needed"] == 0}
        if phase == "map":
            return {"cards": list(state["map_options"])}
        if phase == "hook":
            return {"suits": _hook_targets(state, player_id)}
        if phase == "sword":
            return {"targets": _sword_targets(state, player_id)}
        if phase == "cannon":
            return {"targets": _cannon_targets(state, player_id)}
        return {}

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict,
                     rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if kind == "ack_bust" and player_id in state["players"] and _open_bust_notice(state) is None:
            # The dialog already resolved by timeout or by everyone
            # acknowledging. A late acknowledgement only asks for a fresh view,
            # so clear the stale notice instead of rejecting the player.
            state["bust_notice"] = None
            state["step"] += 1
            return [], None
        # Acknowledging the bust dialog is not step locked: other players
        # acknowledge at the same time and each one advances the step.
        if (kind != "ack_bust" and action["step"] != state["step"]) or kind not in DeadMansDrawGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        allowed = {"type", "step"} | {
            "map_pick": {"card"}, "hook_pick": {"suit"},
            "sword_pick": {"target", "suit"}, "cannon_pick": {"target", "suit"},
        }.get(kind, set())
        if set(action) - allowed:
            return [], "Unexpected action fields"
        if kind == "map_pick" and action.get("card") not in state["map_options"]:
            return [], "Choose one of the revealed cards"
        if kind == "hook_pick" and action.get("suit") not in _hook_targets(state, player_id):
            return [], "Choose a Suit Stack from your Bank"
        if kind == "sword_pick" and action.get("target", action.get("suit")) is None:
            return [], "Choose a Suit Stack to steal from"
        if kind == "sword_pick" and {"target": action.get("target"), "suit": action.get("suit")} not in _sword_targets(state, player_id):
            return [], "Choose a Suit Stack you do not own"
        if kind == "cannon_pick" and {"target": action.get("target"), "suit": action.get("suit")} not in _cannon_targets(state, player_id):
            return [], "Choose an opponent Suit Stack"
        if kind != "ack_bust" and state.get("bust_notice") is not None:
            state["bust_notice"] = None
        _apply(state, player_id, action)
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        keys = ("game_id", "phase", "step", "turn", "active_player", "kraken_needed",
                "map_options", "ready", "summary", "winners", "game_over", "log")
        view = {key: copy.deepcopy(state[key]) for key in keys}
        view.update(
            you=viewer_id,
            legal_actions=DeadMansDrawGame.get_legal_actions(state, viewer_id),
            options=DeadMansDrawGame.get_options(state, viewer_id),
            deck_count=len(state["deck"]),
            deck_suits=_deck_suits(state),
            catalog={"suits": copy.deepcopy(CATALOG["suits"])},
            discard=list(state["discard"]),
            river=[dict(entry) for entry in state["river"]],
            oracle_pending=state["phase"] == "oracle",
            oracle_card=state["oracle_card"] if viewer_id == state["active_player"] else None,
            bust_notice=_bust_notice_view(state, viewer_id),
            players=[
                {
                    **meta,
                    "bank": copy.deepcopy(state["players"][meta["player_id"]]["bank"]),
                    "score": _score(state["players"][meta["player_id"]]["bank"]),
                    "cards": _card_count(state["players"][meta["player_id"]]["bank"]),
                    "ready": meta["player_id"] in state["ready"],
                }
                for meta in state["player_meta"]
            ],
        )
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        from game.dead_mans_draw_ai import choose_action

        return choose_action(state, bot_id)

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
