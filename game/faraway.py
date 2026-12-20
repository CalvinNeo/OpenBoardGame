import copy
import json
import random
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/faraway/catalog.json").read_text())
REGIONS = {card["number"]: card for card in CATALOG["regions"]}
SANCTUARIES = {card["tile"]: card for card in CATALOG["sanctuaries"]}
CONFIG_SCHEMA = {"type": "object", "properties": {"seed": {"type": "integer"}}, "additionalProperties": False}
ACTION_SCHEMA = {"type": "object", "properties": {
    "type": {"enum": ["explore", "recruit", "sanctuary", "next_round", "confirm_end"]},
    "step": {"type": "integer"}, "card": {"type": "integer"}},
    "required": ["type", "step"], "additionalProperties": False}


def card_score(card: Dict, visible: List[Dict]) -> Dict:
    counts = Counter()
    for entry in visible:
        counts.update(entry.get("wonders", {}))
        counts[entry["biome"]] += 1
        counts["night"] += bool(entry.get("night"))
        counts["clue"] += bool(entry.get("clue"))
    met = all(counts[key] >= amount for key, amount in card.get("quest", {}).items())
    fame = card.get("fame", 0)
    amount = fame if isinstance(fame, int) else 0
    if isinstance(fame, dict):
        unit = fame["per"]
        if isinstance(unit, dict):
            quantity = counts[unit["region1"]] + counts[unit["region2"]]
        elif unit == "colorSet":
            quantity = min(counts[color] for color in ("red", "blue", "green", "yellow"))
        elif unit == "wonderSet":
            quantity = min(counts[kind] for kind in ("stone", "chimera", "thistle"))
        else:
            quantity = counts[unit]
        amount = fame["score"] * quantity
    return {"card": copy.deepcopy(card), "met": met, "points": amount if met else 0,
            "available": dict(counts)}


def score_journey(player: Dict) -> Dict:
    shrines = [SANCTUARIES[card] for card in player["sanctuaries"]]
    visible = list(shrines)
    rows = []
    for card_id in reversed(player["journey"]):
        visible.append(REGIONS[card_id])
        rows.append(card_score(REGIONS[card_id], visible))
    sanctuary_rows = [card_score(card, visible) for card in shrines]
    return {"regions": rows, "sanctuaries": sanctuary_rows,
            "total": sum(row["points"] for row in rows + sanctuary_rows)}


def _begin_draft(state: Dict) -> None:
    state["draft_order"] = sorted(state["turn_order"], key=lambda player_id: state["players"][player_id]["journey"][-1])
    state["draft_index"] = 0
    state["stage"] = "recruit"
    for player_id in state["draft_order"]:
        player = state["players"][player_id]
        if len(player["journey"]) > 1 and player["journey"][-1] > player["journey"][-2]:
            clues = sum(bool(REGIONS[card].get("clue")) for card in player["journey"])
            clues += sum(bool(SANCTUARIES[card].get("clue")) for card in player["sanctuaries"])
            count = min(clues + 1, len(state["sanctuary_deck"]))
            player["options"] = [state["sanctuary_deck"].pop() for unused in range(count)]
    _after_draft(state)


def _after_draft(state: Dict) -> None:
    while state["draft_index"] < len(state["draft_order"]):
        player = state["players"][state["draft_order"][state["draft_index"]]]
        if state["round"] < 8 and player["recruited"] is None:
            state["stage"] = "recruit"
            return
        if player["options"]:
            state["stage"] = "sanctuary"
            return
        state["draft_index"] += 1
    _review(state)


def _review(state: Dict) -> None:
    state["stage"] = "round_over"
    state["ready"] = []
    state["history"].append({"round": state["round"], "plays": [
        {"player_id": player_id, "card": state["players"][player_id]["journey"][-1],
         "recruited": state["players"][player_id].get("recruited"),
         "sanctuary": state["players"][player_id].get("found")}
        for player_id in state["draft_order"]]})
    if state["round"] == 8:
        state["stage"] = "final_review"
        state["summary"] = {player_id: score_journey(player) for player_id, player in state["players"].items()}
        best = max((state["summary"][player_id]["total"], -min(player["journey"]))
                   for player_id, player in state["players"].items())
        state["winners"] = [player_id for player_id, player in state["players"].items()
                            if (state["summary"][player_id]["total"], -min(player["journey"])) == best]


class FarawayGame:
    game_id = "faraway"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 6

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 6:
            raise ValueError("Faraway needs 2–6 players and a valid configuration")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        deck, shrines = list(REGIONS), list(SANCTUARIES)
        generator.shuffle(deck)
        generator.shuffle(shrines)
        state = {"game_id": "faraway", "config": copy.deepcopy(config), "player_meta": copy.deepcopy(players),
                 "players": {}, "turn_order": [player["player_id"] for player in players],
                 "deck": deck, "sanctuary_deck": shrines, "market": [],
                 "round": 1, "step": 0, "stage": "explore", "submitted": [], "ready": [],
                 "history": [], "summary": None, "winners": [], "game_over": False}
        for player in players:
            state["players"][player["player_id"]] = {"hand": [deck.pop() for unused in range(3)],
                "journey": [], "sanctuaries": [], "options": [], "recruited": None, "found": None}
        state["market"] = [deck.pop() for unused in range(len(players) + 1)]
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        stage = state["stage"]
        if stage in ("round_over", "final_review"):
            return [] if player_id in state["ready"] else ["next_round" if stage == "round_over" else "confirm_end"]
        if stage == "explore":
            return [] if player_id in state["submitted"] else ["explore"]
        if stage == "recruit":
            return ["recruit"] if player_id == state["draft_order"][state["draft_index"]] else []
        if stage == "sanctuary":
            return ["sanctuary"] if player_id == state["draft_order"][state["draft_index"]] else []
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if action["step"] != state["step"] or action["type"] not in FarawayGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        player = state["players"][player_id]
        kind, card = action["type"], action.get("card")
        source = {"explore": player["hand"], "recruit": state["market"], "sanctuary": player["options"]}.get(kind)
        if source is not None and card not in source:
            return [], "Choose an available card"
        if source is None and card is not None:
            return [], "This action does not accept a card"
        if kind == "explore":
            player["hand"].remove(card)
            player["journey"].append(card)
            state["submitted"].append(player_id)
            if len(state["submitted"]) == len(state["players"]):
                _begin_draft(state)
        elif kind == "recruit":
            state["market"].remove(card)
            player["hand"].append(card)
            player["recruited"] = card
            _after_draft(state)
        elif kind == "sanctuary":
            player["sanctuaries"].append(card)
            player["found"] = card
            state["sanctuary_deck"][0:0] = [entry for entry in player["options"] if entry != card]
            player["options"] = []
            _after_draft(state)
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                if kind == "confirm_end":
                    state.update(stage="game_over", game_over=True)
                else:
                    state["round"] += 1
                    state.update(stage="explore", submitted=[], ready=[])
                    state["market"] = [state["deck"].pop() for unused in range(len(state["players"]) + 1)] if state["round"] < 8 else []
                    for member in state["players"].values():
                        member.update(recruited=None, found=None)
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        view = {key: copy.deepcopy(state[key]) for key in ("game_id", "round", "step", "stage", "market", "ready", "history", "summary", "winners", "game_over")}
        view.update(you=viewer_id, legal_actions=FarawayGame.get_legal_actions(state, viewer_id), players=[])
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            journey = player["journey"][:-1] if state["stage"] == "explore" and player_id in state["submitted"] and player_id != viewer_id else player["journey"]
            view["players"].append({**meta, "journey": [copy.deepcopy(REGIONS[card]) for card in journey],
                "hand": [copy.deepcopy(REGIONS[card]) for card in player["hand"]] if player_id == viewer_id else [],
                "hand_count": len(player["hand"]) + int(state["stage"] == "explore" and player_id in state["submitted"] and player_id != viewer_id),
                "sanctuaries": [copy.deepcopy(SANCTUARIES[card]) for card in player["sanctuaries"]],
                "options": [copy.deepcopy(SANCTUARIES[card]) for card in player["options"]] if player_id == viewer_id else [],
                "submitted": player_id in state["submitted"], "ready": player_id in state["ready"]})
        view["market"] = [copy.deepcopy(REGIONS[card]) for card in state["market"]]
        view["active_player"] = state["draft_order"][state["draft_index"]] if state["stage"] in ("recruit", "sanctuary") else None
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = FarawayGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]
        action = {"type": kind, "step": state["step"]}
        player = state["players"][bot_id]
        if kind in ("explore", "recruit", "sanctuary"):
            pool = player["hand"] if kind == "explore" else state["market"] if kind == "recruit" else player["options"]
            def value(card_id: int) -> float:
                trial = copy.deepcopy(player)
                if kind == "sanctuary":
                    trial["sanctuaries"].append(card_id)
                    card = SANCTUARIES[card_id]
                else:
                    trial["journey"].append(card_id)
                    card = REGIONS[card_id]
                utility = score_journey(trial)["total"]
                utility += sum(card.get("wonders", {}).values()) * 1.4 + bool(card.get("clue")) * 1.7
                if kind == "explore" and player["journey"] and card_id > player["journey"][-1]:
                    utility += 3
                return utility - (card_id / 100 if kind == "recruit" else 0)
            action["card"] = max(pool, key=value)
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
