import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/turn_the_tide/cards.json").read_text(encoding="utf-8"))
WEATHER = {int(card["value"]): card for card in CATALOG["weather"]}
TIDE_DECK = [int(value) for value in CATALOG["tide"]]
HAND_SIZE = int(CATALOG["hand_size"])
PRESERVER_TOKENS = int(CATALOG["preserver_tokens"])

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"seed": {"type": "integer"}, "show_history": {"type": "boolean"}},
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["play", "next_round", "confirm_end"]},
        "step": {"type": "integer"},
        "card": {"type": "integer"},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


def preserver_halves(value: int) -> int:
    """Life preserver symbols on a weather card, counted in halves."""
    return int(WEATHER[value]["preserver_halves"])


def starting_preservers(cards: List[int]) -> int:
    """Two half symbols make one token and a remaining half is rounded down."""
    return sum(preserver_halves(card) for card in cards) // 2


def card_view(value: int) -> Dict:
    card = WEATHER[value]
    return {"value": value, "preserver": card["preserver_halves"] / 2, "tone": card["tone"]}


def _active(state: Dict) -> List[str]:
    return [player_id for player_id in state["turn_order"] if not state["players"][player_id]["eliminated"]]


def _tide_level(player: Dict) -> Optional[int]:
    return player["tide"][-1] if player["tide"] else None


def _round_rng(state: Dict) -> random.Random:
    seed = state["config"].get("seed")
    return random.Random(f"{seed}:{state['round']}") if seed is not None else random.Random()


def _bot_rng(state: Dict, bot_id: str) -> random.Random:
    seed = state["config"].get("seed")
    if seed is None:
        return random.Random()
    return random.Random(f"{seed}:{state['round']}:{state['hand']}:{bot_id}")


def _reveal_tide(state: Dict) -> None:
    drawn = [state["tide_deck"].pop(), state["tide_deck"].pop()]
    state["tide_cards"] = sorted(drawn)


def _begin_round(state: Dict, rng: random.Random) -> None:
    tide = list(TIDE_DECK)
    rng.shuffle(tide)
    state.update(tide_deck=tide, hand=1, submitted=[], last_hand=None, round_history=[], round_result=None)
    for player_id, player in state["players"].items():
        deck = state["decks"][state["hand_of"][player_id]]
        player.update(hand=list(deck["cards"]), played=[], tide=[], preservers=deck["preservers"],
                      eliminated=False, chosen=None)
    _reveal_tide(state)


def _resolve_hand(state: Dict) -> None:
    players = state["players"]
    order = sorted(_active(state), key=lambda player_id: players[player_id]["chosen"], reverse=True)
    low, high = state["tide_cards"]
    took = {order[0]: low, order[1]: high}
    for player_id in order:
        player = players[player_id]
        player["hand"].remove(player["chosen"])
        player["played"].append(player["chosen"])
    for player_id, card in took.items():
        players[player_id]["tide"].append(card)
    levels = {player_id: _tide_level(players[player_id]) for player_id in order}
    shown = [level for level in levels.values() if level is not None]
    top = max(shown) if shown else None
    entry = {"hand": state["hand"], "tide": list(state["tide_cards"]), "plays": []}
    for player_id in order:
        player = players[player_id]
        lost = False
        eliminated = False
        if levels[player_id] is not None and levels[player_id] == top:
            if player["preservers"] > 0:
                player["preservers"] -= 1
                lost = True
            else:
                # Turning over the last preserver leaves one more chance, so a
                # player without any left to turn is out of this round.
                player["eliminated"] = True
                eliminated = True
        entry["plays"].append({"player_id": player_id, "card": player["chosen"], "took": took.get(player_id),
                               "lost": lost, "eliminated": eliminated})
        player["chosen"] = None
    state["last_hand"] = entry
    state["round_history"].append(entry)
    state["submitted"] = []
    if len(_active(state)) <= 2 or state["hand"] >= HAND_SIZE:
        _finish_round(state)
    else:
        state["hand"] += 1
        _reveal_tide(state)


def _finish_round(state: Dict) -> None:
    players = state["players"]
    # Eliminated players turn their tide cards face down and leave the comparison.
    levels = {player_id: (_tide_level(players[player_id]) or 0) for player_id in _active(state)}
    lowest = min(levels.values()) if levels else None
    result = {}
    for player_id in state["turn_order"]:
        player = players[player_id]
        base = -1 if player["eliminated"] else player["preservers"]
        bonus = 1 if player_id in levels and levels[player_id] == lowest else 0
        player["round_scores"].append(base + bonus)
        player["score"] += base + bonus
        result[player_id] = {"preservers": player["preservers"], "eliminated": player["eliminated"],
                             "base": base, "bonus": bonus, "points": base + bonus, "total": player["score"],
                             "tide": levels.get(player_id)}
    state["round_result"] = result
    state["round_results"].append(result)
    state["ready"] = []
    if state["round"] >= len(state["turn_order"]):
        best = max(player["score"] for player in players.values())
        state["winners"] = [player_id for player_id in state["turn_order"] if players[player_id]["score"] == best]
        state["stage"] = "final_review"
    else:
        state["stage"] = "round_over"


def _start_next_round(state: Dict, rng: random.Random) -> None:
    order = state["turn_order"]
    previous = dict(state["hand_of"])
    for index, player_id in enumerate(order):
        # Every player passes their hand and preservers to the player on their left.
        state["hand_of"][player_id] = previous[order[index - 1]]
    state["round"] += 1
    state["stage"] = "playing"
    _begin_round(state, rng)


def _opponent_card(hand: List[int], danger: bool, rng: random.Random) -> int:
    """A light-weight stand-in for how another seat picks its weather card."""
    ordered = sorted(hand)
    if danger:
        # Holding the highest tide level means winning the low card or going under.
        pool = ordered[max(0, len(ordered) * 2 // 3):] or ordered
        if rng.random() < 0.8:
            return pool[rng.randrange(len(pool))]
    else:
        # Safe seats keep their high cards and try not to take the high tide card.
        pool = ordered[:max(1, len(ordered) * 3 // 5)]
        if rng.random() < 0.7:
            return pool[rng.randrange(len(pool))]
    return ordered[rng.randrange(len(ordered))]


def _choose_card(state: Dict, bot_id: str) -> int:
    """Pick a weather card by sampling the other hands from the unseen cards."""
    players = state["players"]
    me = players[bot_id]
    hand = sorted(me["hand"])
    others = [player_id for player_id in _active(state) if player_id != bot_id]
    revealed = {play["card"] for entry in state["round_history"] for play in entry["plays"]}
    unknown = [value for value in WEATHER if value not in set(hand) and value not in revealed]
    rng = _bot_rng(state, bot_id)
    low, high = state["tide_cards"]
    levels = {player_id: (_tide_level(players[player_id]) or 0) for player_id in _active(state)}
    top = max(levels.values()) if levels else 0
    final_hand = state["hand"] >= HAND_SIZE
    trials = 24
    scored = []
    for card in hand:
        cost = 0.0
        level_after = 0.0
        for unused in range(trials):
            pool = list(unknown)
            rng.shuffle(pool)
            plays = {bot_id: card}
            offset = 0
            for player_id in others:
                count = len(players[player_id]["hand"])
                plays[player_id] = _opponent_card(pool[offset:offset + count], levels[player_id] >= top, rng)
                offset += count
            ranked = sorted(plays, key=lambda player_id: plays[player_id], reverse=True)
            after = dict(levels)
            after[ranked[0]] = low
            after[ranked[1]] = high
            if after[bot_id] == max(after.values()):
                cost += 1.0
            if final_hand and after[bot_id] == min(after.values()):
                cost -= 1.0
            level_after += after[bot_id]
        scored.append((cost / trials, level_after / trials, card))
    best = min(score[0] for score in scored)
    shortlist = sorted((score for score in scored if score[0] <= best + 0.02), key=lambda score: (score[1], score[2]))
    return shortlist[rng.randrange(min(2, len(shortlist)))][2]


class TurnTheTideGame:
    game_id = "turn_the_tide"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 3
    max_players = 5
    supported_player_counts = (3, 4, 5)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 3 <= len(players) <= 5:
            raise ValueError("Turn the Tide needs 3-5 players and a valid configuration")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        deck = list(WEATHER)
        generator.shuffle(deck)
        order = [player["player_id"] for player in players]
        state = {
            "game_id": "turn_the_tide",
            "config": copy.deepcopy(config),
            "player_meta": copy.deepcopy(players),
            "turn_order": order,
            "players": {},
            "decks": {},
            "hand_of": {},
            "round": 1,
            "hand": 1,
            "stage": "playing",
            "step": 0,
            "tide_deck": [],
            "tide_cards": [],
            "submitted": [],
            "ready": [],
            "last_hand": None,
            "round_history": [],
            "round_result": None,
            "round_results": [],
            "winners": [],
            "game_over": False,
        }
        for index, player in enumerate(players):
            cards = sorted(deck[index * HAND_SIZE:(index + 1) * HAND_SIZE])
            deck_id = f"deck-{index}"
            state["decks"][deck_id] = {"cards": cards, "preservers": starting_preservers(cards)}
            state["hand_of"][player["player_id"]] = deck_id
            state["players"][player["player_id"]] = {
                "hand": [], "played": [], "tide": [], "preservers": 0, "eliminated": False,
                "chosen": None, "score": 0, "round_scores": [],
            }
        _begin_round(state, generator)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        stage = state["stage"]
        if stage == "playing":
            player = state["players"][player_id]
            return ["play"] if not player["eliminated"] and player_id not in state["submitted"] else []
        if stage in ("round_over", "final_review"):
            return [] if player_id in state["ready"] else ["next_round" if stage == "round_over" else "confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if action["step"] != state["step"] or action["type"] not in TurnTheTideGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        kind = action["type"]
        if kind == "play":
            player = state["players"][player_id]
            card = action.get("card")
            if card not in player["hand"]:
                return [], "Choose a card from your hand"
            player["chosen"] = card
            state["submitted"].append(player_id)
            if len(state["submitted"]) == len(_active(state)):
                _resolve_hand(state)
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["turn_order"]):
                if kind == "confirm_end":
                    state.update(stage="game_over", game_over=True)
                else:
                    _start_next_round(state, rng or _round_rng(state))
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        players = state["players"]
        show_history = bool(state["config"].get("show_history"))
        view = {
            "game_id": "turn_the_tide",
            "config": {"show_history": show_history},
            "round": state["round"],
            "rounds": len(state["turn_order"]),
            "hand": state["hand"],
            "hands": HAND_SIZE,
            "stage": state["stage"],
            "step": state["step"],
            "tide_cards": list(state["tide_cards"]),
            "tide_left": len(state["tide_deck"]),
            "ready": list(state["ready"]),
            "winners": list(state["winners"]),
            "round_result": copy.deepcopy(state["round_result"]),
            "round_results": copy.deepcopy(state["round_results"]),
            "last_hand": copy.deepcopy(state["last_hand"]),
            "history": copy.deepcopy(state["round_history"]) if show_history else [],
            "game_over": state["game_over"],
            "you": viewer_id,
            "legal_actions": TurnTheTideGame.get_legal_actions(state, viewer_id),
            "players": [],
        }
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = players[player_id]
            mine = player_id == viewer_id
            view["players"].append({
                **copy.deepcopy(meta),
                "preservers": player["preservers"],
                "max_preservers": state["decks"][state["hand_of"][player_id]]["preservers"],
                "tide": _tide_level(player),
                "tide_pile": len(player["tide"]),
                "eliminated": player["eliminated"],
                "submitted": player_id in state["submitted"],
                "hand_count": len(player["hand"]),
                "score": player["score"],
                "round_scores": list(player["round_scores"]),
                "hand": [card_view(value) for value in sorted(player["hand"])] if mine else [],
                "chosen": player["chosen"] if mine else None,
            })
        if view["last_hand"]:
            for play in view["last_hand"]["plays"]:
                play["tone"] = WEATHER[play["card"]]["tone"]
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = TurnTheTideGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]
        action = {"type": kind, "step": state["step"]}
        if kind == "play":
            action["card"] = _choose_card(state, bot_id)
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
