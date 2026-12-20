import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/kingdomino/catalog.json").read_text())
DOMINOES = {domino["id"]: domino for domino in CATALOG["dominoes"]}
DIRECTIONS = [(1, 0), (0, 1), (-1, 0), (0, -1)]
CONFIG_SCHEMA = {"type": "object", "properties": {"seed": {"type": "integer"}}, "additionalProperties": False}
ACTION_SCHEMA = {"type": "object", "properties": {
    "type": {"enum": ["claim", "place", "discard", "next_round", "confirm_end"]},
    "step": {"type": "integer"}, "domino": {"type": "integer", "minimum": 1, "maximum": 48},
    "x": {"type": "integer", "minimum": -4, "maximum": 4}, "y": {"type": "integer", "minimum": -4, "maximum": 4},
    "rotation": {"type": "integer", "minimum": 0, "maximum": 3}},
    "required": ["type", "step"], "additionalProperties": False}


def placement_cells(domino_id: int, column: int, row: int, rotation: int) -> List[Dict]:
    delta_x, delta_y = DIRECTIONS[rotation]
    return [{"x": column + delta_x * index, "y": row + delta_y * index, **cell}
            for index, cell in enumerate(DOMINOES[domino_id]["cells"])]


def can_place(board: Dict, domino_id: int, column: int, row: int, rotation: int) -> bool:
    cells = placement_cells(domino_id, column, row, rotation)
    if any(f'{cell["x"]},{cell["y"]}' in board for cell in cells):
        return False
    coords = [tuple(map(int, key.split(","))) for key in board] + [(cell["x"], cell["y"]) for cell in cells]
    if any(max(coord[axis] for coord in coords) - min(coord[axis] for coord in coords) >= 5 for axis in (0, 1)):
        return False
    for cell in cells:
        for delta_x, delta_y in DIRECTIONS:
            neighbor = board.get(f'{cell["x"] + delta_x},{cell["y"] + delta_y}')
            if neighbor and neighbor["terrain"] in ("castle", cell["terrain"]):
                return True
    return False


def legal_placements(board: Dict, domino_id: int) -> List[Dict]:
    return [{"x": column, "y": row, "rotation": rotation} for column in range(-4, 5) for row in range(-4, 5)
            for rotation in range(4) if can_place(board, domino_id, column, row, rotation)]


def score_board(board: Dict) -> Dict:
    remaining = set(board) - {"0,0"}
    regions = []
    while remaining:
        origin = min(remaining)
        terrain = board[origin]["terrain"]
        queue, component = [origin], []
        remaining.remove(origin)
        while queue:
            key = queue.pop()
            component.append(key)
            column, row = map(int, key.split(","))
            for delta_x, delta_y in DIRECTIONS:
                neighbor = f"{column + delta_x},{row + delta_y}"
                if neighbor in remaining and board[neighbor]["terrain"] == terrain:
                    remaining.remove(neighbor)
                    queue.append(neighbor)
        crowns = sum(board[key]["crowns"] for key in component)
        regions.append({"terrain": terrain, "size": len(component), "crowns": crowns, "points": len(component) * crowns, "cells": component})
    return {"regions": regions, "total": sum(region["points"] for region in regions),
            "largest": max((region["size"] for region in regions), default=0),
            "crowns": sum(region["crowns"] for region in regions)}


def _advance_round(state: Dict) -> None:
    state["current"] = copy.deepcopy(state["market"])
    count = state["row_size"]
    state["market"] = [{"domino": state["deck"].pop(), "owner": None} for unused in range(min(count, len(state["deck"])))]
    state["market"].sort(key=lambda entry: entry["domino"])
    state.update(index=0, stage="place", ready=[])


def _after_claim_or_place(state: Dict) -> None:
    state["index"] += 1
    if state["index"] < len(state["current"]):
        state["stage"] = "place"
    else:
        state.update(stage="round_over", ready=[])
        state["history"].append({"round": state["round"], "placements": copy.deepcopy(state["round_moves"])})
        if not state["market"]:
            state["summary"] = {player_id: score_board(player["board"]) for player_id, player in state["players"].items()}
            best = max((score["total"], score["largest"], score["crowns"]) for score in state["summary"].values())
            state["winners"] = [player_id for player_id, score in state["summary"].items() if (score["total"], score["largest"], score["crowns"]) == best]
            state["stage"] = "final_review"


class KingdominoGame:
    game_id = "kingdomino"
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
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 4:
            raise ValueError("Kingdomino needs 2–4 players and a valid configuration")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        deck = list(DOMINOES)
        generator.shuffle(deck)
        deck = deck[:{2: 24, 3: 36, 4: 48}[len(players)]]
        tokens = [player["player_id"] for player in players] * (2 if len(players) == 2 else 1)
        generator.shuffle(tokens)
        count = len(tokens)
        market = sorted([{"domino": deck.pop(), "owner": None} for unused in range(count)], key=lambda entry: entry["domino"])
        return {"game_id": "kingdomino", "config": copy.deepcopy(config), "player_meta": copy.deepcopy(players),
                "players": {player["player_id"]: {"board": {"0,0": {"terrain": "castle", "crowns": 0}}, "discarded": []} for player in players},
                "turn_order": [player["player_id"] for player in players], "tokens": tokens, "deck": deck,
                "row_size": count, "market": market, "current": [], "index": 0, "round": 0, "step": 0,
                "stage": "opening", "ready": [], "history": [], "round_moves": [], "summary": None,
                "winners": [], "game_over": False}

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        if state["stage"] == "opening":
            return state["tokens"][state["index"]]
        if state["stage"] in ("place", "claim"):
            return state["current"][state["index"]]["owner"]
        return None

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["stage"] in ("round_over", "final_review"):
            return [] if player_id in state["ready"] else ["next_round" if state["stage"] == "round_over" else "confirm_end"]
        if player_id != KingdominoGame.active_player(state):
            return []
        if state["stage"] in ("opening", "claim"):
            return ["claim"]
        domino = state["current"][state["index"]]["domino"]
        return ["place"] if legal_placements(state["players"][player_id]["board"], domino) else ["discard"]

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in KingdominoGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        fields = {"type", "step"} | ({"domino"} if kind == "claim" else {"x", "y", "rotation"} if kind == "place" else set())
        if set(action) != fields:
            return [], "Invalid action fields"
        if kind == "claim":
            entry = next((entry for entry in state["market"] if entry["domino"] == action["domino"] and entry["owner"] is None), None)
            if entry is None:
                return [], "Choose an unclaimed domino"
            entry["owner"] = player_id
            if state["stage"] == "opening":
                state["index"] += 1
                if state["index"] == state["row_size"]:
                    state["round"] = 1
                    _advance_round(state)
            else:
                _after_claim_or_place(state)
        elif kind in ("place", "discard"):
            domino = state["current"][state["index"]]["domino"]
            player = state["players"][player_id]
            if kind == "place":
                if not can_place(player["board"], domino, action["x"], action["y"], action["rotation"]):
                    return [], "Match a terrain or the castle inside a 5 × 5 kingdom"
                for cell in placement_cells(domino, action["x"], action["y"], action["rotation"]):
                    player["board"][f'{cell["x"]},{cell["y"]}'] = {"terrain": cell["terrain"], "crowns": cell["crowns"]}
            else:
                player["discarded"].append(domino)
            state["round_moves"].append({"player_id": player_id, "domino": domino, "discarded": kind == "discard"})
            if state["market"]:
                state["stage"] = "claim"
            else:
                _after_claim_or_place(state)
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                if kind == "confirm_end":
                    state.update(stage="game_over", game_over=True)
                else:
                    state["round"] += 1
                    state["round_moves"] = []
                    _advance_round(state)
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        view = {key: copy.deepcopy(state[key]) for key in ("game_id", "stage", "round", "step", "index", "ready", "history", "summary", "winners", "game_over")}
        view.update(you=viewer_id, active_player=KingdominoGame.active_player(state), legal_actions=KingdominoGame.get_legal_actions(state, viewer_id), players=[], deck_count=len(state["deck"]))
        for name in ("current", "market"):
            view[name] = [{**entry, "tile": copy.deepcopy(DOMINOES[entry["domino"]])} for entry in state[name]]
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            view["players"].append({**meta, **copy.deepcopy(player), "score": score_board(player["board"]), "ready": player_id in state["ready"]})
        view["placements"] = legal_placements(state["players"][viewer_id]["board"], state["current"][state["index"]]["domino"]) if viewer_id in state["players"] and "place" in view["legal_actions"] else []
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = KingdominoGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]
        action = {"type": kind, "step": state["step"]}
        board = state["players"][bot_id]["board"]
        if kind == "claim":
            def value(entry: Dict) -> float:
                domino = DOMINOES[entry["domino"]]
                utility = sum(cell["crowns"] * 2 + sum(tile["terrain"] == cell["terrain"] for tile in board.values()) * .4 for cell in domino["cells"])
                return utility - entry["domino"] * .015
            action["domino"] = max((entry for entry in state["market"] if entry["owner"] is None), key=value)["domino"]
        elif kind == "place":
            domino = state["current"][state["index"]]["domino"]
            def value(placement: Dict) -> float:
                trial = copy.deepcopy(board)
                cells = placement_cells(domino, placement["x"], placement["y"], placement["rotation"])
                for cell in cells:
                    trial[f'{cell["x"]},{cell["y"]}'] = cell
                score = score_board(trial)
                coords = [tuple(map(int, key.split(","))) for key in trial]
                area = (max(coord[0] for coord in coords) - min(coord[0] for coord in coords) + 1) * (max(coord[1] for coord in coords) - min(coord[1] for coord in coords) + 1)
                return score["total"] + score["largest"] * .2 - area * .08
            action.update(max(legal_placements(board, domino), key=value))
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
