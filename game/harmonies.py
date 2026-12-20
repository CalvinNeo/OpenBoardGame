import copy
import json
import random
from collections import deque
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/harmonies/catalog.json").read_text(encoding="utf-8"))
TOKENS = CATALOG["tokens"]
CARDS = {card["id"]: {**card, "spirit": spirit} for spirit, group in (
    (False, CATALOG["animals"]), (True, CATALOG["spirits"])) for card in group}
DIRECTIONS = ((1, 0), (1, -1), (0, -1), (-1, 0), (-1, 1), (0, 1))
STACK_KINDS = {
    ("blue",): "W", ("yellow",): "F", ("brown",): "L1", ("brown", "brown"): "L2",
    ("green",): "T1", ("brown", "green"): "T2", ("brown", "brown", "green"): "T3",
    ("gray",): "M1", ("gray", "gray"): "M2", ("gray", "gray", "gray"): "M3",
    ("red",): "R", ("red", "red"): "B", ("brown", "red"): "B", ("gray", "red"): "B",
}
CONFIG_SCHEMA = {"type": "object", "properties": {
    "side": {"enum": ["A", "B"]}, "nature_spirits": {"type": "boolean"}, "seed": {"type": "integer"}},
    "additionalProperties": False}


def _action_schema(kind: str, properties: Optional[Dict] = None) -> Dict:
    fields = {"type": {"const": kind}, "step": {"type": "integer", "minimum": 0}, **(properties or {})}
    return {"properties": fields, "required": list(fields), "additionalProperties": False}


ACTION_SCHEMA = {"type": "object", "oneOf": [
    _action_schema("choose_spirit", {"card": {"type": "string"}}),
    _action_schema("take_tokens", {"slot": {"type": "integer", "minimum": 0, "maximum": 4}}),
    _action_schema("place_token", {"token": {"enum": list(TOKENS)}, "cell": {"type": "integer", "minimum": 0, "maximum": 24}}),
    _action_schema("take_card", {"slot": {"type": "integer", "minimum": 0, "maximum": 4}}),
    _action_schema("place_animal", {"card": {"type": "string"}, "cell": {"type": "integer", "minimum": 0, "maximum": 24},
                                    "rotation": {"type": "integer", "minimum": 0, "maximum": 5}}),
    _action_schema("cycle_card", {"slot": {"type": "integer", "minimum": 0, "maximum": 4}}),
    *[_action_schema(kind) for kind in ("end_turn", "next_round", "confirm_end")],
]}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


@lru_cache(maxsize=2)
def board_coordinates(side: str) -> Tuple[Tuple[int, int], ...]:
    return tuple((column, row - column // 2) for column, length in enumerate(CATALOG["boards"][side])
                 for row in range(length))


@lru_cache(maxsize=2)
def board_neighbors(side: str) -> Tuple[Tuple[int, ...], ...]:
    coordinates = board_coordinates(side)
    lookup = {coordinate: index for index, coordinate in enumerate(coordinates)}
    return tuple(tuple(lookup[(column + delta_column, row + delta_row)] for delta_column, delta_row in DIRECTIONS
                       if (column + delta_column, row + delta_row) in lookup) for column, row in coordinates)


def rotate_coordinate(column: int, row: int, rotation: int) -> Tuple[int, int]:
    for unused in range(rotation % 6):
        column, row = -row, column + row
    return column, row


def stack_kind(stack: Sequence[str]) -> str:
    return STACK_KINDS.get(tuple(stack), "")


def can_place_token(board: List[Dict], cell: int, token: str) -> bool:
    if token not in TOKENS or not 0 <= cell < len(board) or board[cell]["animal"] is not None:
        return False
    return tuple([*board[cell]["stack"], token]) in STACK_KINDS


@lru_cache(maxsize=128)
def habitat_patterns(side: str, card_id: str) -> Tuple[Tuple[int, int, Tuple[int, ...]], ...]:
    coordinates = board_coordinates(side)
    lookup = {coordinate: index for index, coordinate in enumerate(coordinates)}
    patterns = []
    for anchor, (column, row) in enumerate(coordinates):
        for rotation in range(6):
            cells = []
            for offset_column, offset_row, terrain in CARDS[card_id]["pattern"]:
                delta_column, delta_row = rotate_coordinate(offset_column, offset_row, rotation)
                cell = lookup.get((column + delta_column, row + delta_row))
                if cell is None:
                    break
                cells.append(cell)
            if len(cells) != len(CARDS[card_id]["pattern"]):
                continue
            patterns.append((anchor, rotation, tuple(cells)))
    return tuple(patterns)


def legal_habitats(board: List[Dict], side: str, card_id: str) -> List[Dict]:
    profiles = [stack_kind(cell["stack"]) for cell in board]
    needs = [entry[2] for entry in CARDS[card_id]["pattern"]]
    return [{"cell": anchor, "rotation": rotation, "cells": list(cells)}
            for anchor, rotation, cells in habitat_patterns(side, card_id)
            if board[anchor]["animal"] is None and all(profiles[cell] == need for cell, need in zip(cells, needs))]


def _groups(indices: Sequence[int], neighbors: Tuple[Tuple[int, ...], ...]) -> List[List[int]]:
    remaining = set(indices)
    groups = []
    while remaining:
        origin = min(remaining)
        remaining.remove(origin)
        group, queue = [], [origin]
        while queue:
            cell = queue.pop()
            group.append(cell)
            for neighbor in neighbors[cell]:
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    queue.append(neighbor)
        groups.append(sorted(group))
    return groups


def river_length(indices: Sequence[int], neighbors: Tuple[Tuple[int, ...], ...]) -> int:
    water = set(indices)
    longest = 0
    for origin in water:
        distances = {origin: 1}
        queue = deque([origin])
        while queue:
            cell = queue.popleft()
            for neighbor in neighbors[cell]:
                if neighbor in water and neighbor not in distances:
                    distances[neighbor] = distances[cell] + 1
                    queue.append(neighbor)
        longest = max(longest, max(distances.values()))
    return longest


def score_landscape(board: List[Dict], side: str) -> Dict:
    profiles = [stack_kind(cell["stack"]) for cell in board]
    neighbors = board_neighbors(side)
    details = {key: [] for key in ("trees", "mountains", "fields", "buildings", "water")}
    for index, profile in enumerate(profiles):
        if profile.startswith("T"):
            details["trees"].append({"cell": index, "height": int(profile[1]), "points": CATALOG["landscape_points"]["tree"][int(profile[1])]})
        if profile.startswith("M"):
            adjacent = any(profiles[neighbor].startswith("M") for neighbor in neighbors[index])
            details["mountains"].append({"cell": index, "height": int(profile[1]), "connected": adjacent,
                                         "points": CATALOG["landscape_points"]["mountain"][int(profile[1])] if adjacent else 0})
        if profile == "B":
            colors = sorted({board[neighbor]["stack"][-1] for neighbor in neighbors[index] if board[neighbor]["stack"]})
            details["buildings"].append({"cell": index, "colors": colors, "points": 5 if len(colors) >= 3 else 0})
    for group in _groups([index for index, profile in enumerate(profiles) if profile == "F"], neighbors):
        details["fields"].append({"cells": group, "points": 5 if len(group) >= 2 else 0})
    water = [index for index, profile in enumerate(profiles) if profile == "W"]
    length = 0
    if side == "A":
        length = river_length(water, neighbors)
        points = CATALOG["landscape_points"]["river"][length] if length <= 6 else 15 + 4 * (length - 6)
        details["water"].append({"length": length, "points": points})
    else:
        details["water"] = [{"cells": group, "points": 5}
                            for group in _groups([index for index in range(len(board)) if index not in water], neighbors)]
    totals = {key: sum(entry["points"] for entry in entries) for key, entries in details.items()}
    return {**totals, "total": sum(totals.values()), "river_length": length,
            "islands": len(details["water"]) if side == "B" else 0, "details": details}


def _spirit_points(board: List[Dict], side: str, card_id: str) -> int:
    bonus = CARDS[card_id]["bonus"]
    profiles = [stack_kind(cell["stack"]) for cell in board]
    matching = [index for index, profile in enumerate(profiles) if profile.startswith(bonus["terrain"])]
    if bonus["mode"] == "groups":
        return sum(bonus["points"][min(3, len(group))] for group in _groups(matching, board_neighbors(side)))
    return sum(bonus["points"][int(profiles[index][1:]) if len(profiles[index]) > 1 else 1] for index in matching)


def score_player(player: Dict, side: str) -> Dict:
    landscape = score_landscape(player["board"], side)
    animals, spirits = [], []
    for owned in player["cards"]:
        card = CARDS[owned["id"]]
        if card["spirit"]:
            spirits.append({"id": card["id"], "placed": owned["placed"],
                            "points": _spirit_points(player["board"], side, card["id"]) if owned["placed"] else 0})
        else:
            animals.append({"id": card["id"], "placed": owned["placed"],
                            "points": card["scores"][owned["placed"] - 1] if owned["placed"] else 0})
    animal_points = sum(entry["points"] for entry in animals)
    spirit_points = sum(entry["points"] for entry in spirits)
    return {**landscape, "landscapes": landscape["total"], "animals": animal_points, "spirits": spirit_points,
            "animal_cards": animals, "spirit_cards": spirits, "animal_count": sum(entry["placed"] for entry in animals),
            "total": landscape["total"] + animal_points + spirit_points}


def _card_capacity(card: Dict) -> int:
    return 1 if card["spirit"] else len(card["scores"])


def _active_cards(player: Dict) -> List[Dict]:
    return [owned for owned in player["cards"] if owned["placed"] < _card_capacity(CARDS[owned["id"]])]


def _setup(config: Optional[Dict], players: List[Dict]) -> Dict:
    config = {} if config is None else config
    if not CONFIG_VALIDATOR.is_valid(config) or ("seed" in config and type(config["seed"]) is not int):
        raise ValueError("Invalid Harmonies configuration. Only the base game is supported.")
    ordered = sorted(players, key=lambda player: player.get("seat", 0))
    if not 1 <= len(ordered) <= 4 or len({player["player_id"] for player in ordered}) != len(ordered):
        raise ValueError("Harmonies requires 1–4 distinct players.")
    settings = {"side": config.get("side", "A"), "nature_spirits": config.get("nature_spirits", False)}
    if "seed" in config:
        settings["seed"] = config["seed"]
    generator = random.Random(config.get("seed"))
    bag = [token for token, entry in TOKENS.items() for unused in range(entry["count"])]
    deck = [card["id"] for card in CATALOG["animals"]]
    spirits = [card["id"] for card in CATALOG["spirits"]]
    for supply in (bag, deck, spirits):
        generator.shuffle(supply)
    market_size = 3 if len(ordered) == 1 else 5
    state_players = {}
    for player in ordered:
        state_players[player["player_id"]] = {
            "board": [{"stack": [], "animal": None} for unused in board_coordinates(settings["side"])],
            "cards": [], "spirit_choices": [spirits.pop(), spirits.pop()] if settings["nature_spirits"] else [],
            "turns": 0,
        }
    state = {
        "game_id": "harmonies", "schema_version": 1, "config": settings,
        "players": state_players, "player_meta": {
            player["player_id"]: {"name": player.get("name", "Player"), "seat": player.get("seat", index),
                                  "is_bot": bool(player.get("is_bot"))} for index, player in enumerate(ordered)},
        "turn_order": [player["player_id"] for player in ordered], "turn_index": 0,
        "current_turn": ordered[0]["player_id"], "round": 1, "stage": "playing", "step": 0,
        "turn": {"tokens_taken": False, "card_taken": False, "hand": [], "cycled": False},
        "bag": bag, "deck": deck, "market": [[bag.pop() for unused in range(3)] for slot in range(market_size)],
        "card_market": [deck.pop() for slot in range(market_size)], "discarded_tokens": [], "discarded_cards": [],
        "end_trigger": None, "review_ready": [], "round_start_scores": {}, "round_summary": [],
        "history": [], "last_move": None, "scores": None, "winner": [], "game_over": False,
    }
    state["round_start_scores"] = {player_id: score_player(player, settings["side"])["total"]
                                   for player_id, player in state_players.items()}
    return state


def _review(state: Dict) -> None:
    state["stage"] = "final_review" if state["end_trigger"] else "round_review"
    state["current_turn"] = None
    state["review_ready"] = []
    scores = {player_id: score_player(player, state["config"]["side"]) for player_id, player in state["players"].items()}
    state["round_summary"] = [{"player_id": player_id, "total": scores[player_id]["total"],
                               "delta": scores[player_id]["total"] - state["round_start_scores"][player_id]}
                              for player_id in state["turn_order"]]
    if state["end_trigger"]:
        state["scores"] = scores
        best = max((entry["total"], entry["animal_count"]) for entry in scores.values())
        state["winner"] = [player_id for player_id, entry in scores.items() if (entry["total"], entry["animal_count"]) == best]


def _end_turn(state: Dict, player_id: str) -> None:
    player = state["players"][player_id]
    player["turns"] += 1
    if sum(not cell["stack"] for cell in player["board"]) <= 2 and not state["end_trigger"]:
        state["end_trigger"] = {"reason": "board_full", "player_id": player_id}
    if len(state["turn_order"]) == 1:
        for group in state["market"]:
            state["discarded_tokens"].extend(group)
        state["market"] = [[] for group in state["market"]]
    for index, group in enumerate(state["market"]):
        if not group:
            if len(state["bag"]) >= 3:
                state["market"][index] = [state["bag"].pop() for unused in range(3)]
            elif not state["end_trigger"]:
                state["end_trigger"] = {"reason": "bag_empty", "player_id": player_id}
    for index, card_id in enumerate(state["card_market"]):
        if card_id is None and state["deck"]:
            state["card_market"][index] = state["deck"].pop()
    if state["turn_index"] == len(state["turn_order"]) - 1:
        _review(state)
    else:
        state["turn_index"] += 1
        state["current_turn"] = state["turn_order"][state["turn_index"]]
        state["turn"] = {"tokens_taken": False, "card_taken": False, "hand": [], "cycled": False}


def _apply(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    kind = action["type"]
    if kind in ("next_round", "confirm_end"):
        stage = "round_review" if kind == "next_round" else "final_review"
        if state["stage"] != stage or player_id in state["review_ready"]:
            return "This review is not awaiting your confirmation."
        state["review_ready"].append(player_id)
        if len(state["review_ready"]) == len(state["turn_order"]):
            if kind == "confirm_end":
                state["stage"], state["game_over"] = "game_over", True
            else:
                state["round"] += 1
                state["turn_index"] = 0
                state["current_turn"] = state["turn_order"][0]
                state["stage"] = "playing"
                state["turn"] = {"tokens_taken": False, "card_taken": False, "hand": [], "cycled": False}
                state["review_ready"] = []
                state["round_start_scores"] = {member: score_player(player, state["config"]["side"])["total"]
                                               for member, player in state["players"].items()}
        return None
    if state["stage"] != "playing" or state["current_turn"] != player_id:
        return "It is not your turn."
    player, turn = state["players"][player_id], state["turn"]
    if player["spirit_choices"]:
        if kind != "choose_spirit" or action["card"] not in player["spirit_choices"]:
            return "Choose one of your two private Nature's Spirits first."
        player["cards"].append({"id": action["card"], "placed": 0})
        player["spirit_choices"] = []
        return None
    if kind == "choose_spirit":
        return "You have already chosen your Nature's Spirit."
    if kind == "take_tokens":
        slot = action["slot"]
        if turn["tokens_taken"] or slot >= len(state["market"]) or len(state["market"][slot]) != 3:
            return "Choose one available group of three tokens, once per turn."
        turn["hand"] = state["market"][slot]
        state["market"][slot] = []
        turn["tokens_taken"] = True
        return None
    if kind == "place_token":
        token, cell = action["token"], action["cell"]
        if token not in turn["hand"] or not can_place_token(player["board"], cell, token):
            return "That token cannot be placed there. Check the stack and animal cube."
        player["board"][cell]["stack"].append(token)
        turn["hand"].remove(token)
        return None
    if kind == "take_card":
        slot = action["slot"]
        if turn["card_taken"] or turn["cycled"] or len(_active_cards(player)) >= 4:
            return "Take at most one Animal card per turn and keep at most four unfinished cards."
        if slot >= len(state["card_market"]) or not state["card_market"][slot]:
            return "That Animal card is not available."
        player["cards"].append({"id": state["card_market"][slot], "placed": 0})
        state["card_market"][slot] = None
        turn["card_taken"] = True
        return None
    if kind == "place_animal":
        owned = next((card for card in _active_cards(player) if card["id"] == action["card"]), None)
        if owned is None:
            return "Choose one of your unfinished cards."
        candidate = (action["cell"], action["rotation"])
        if not any((move["cell"], move["rotation"]) == candidate
                   for move in legal_habitats(player["board"], state["config"]["side"], owned["id"])):
            return "The complete habitat must match exactly and its cube space must be unoccupied."
        owned["placed"] += 1
        player["board"][action["cell"]]["animal"] = owned["id"]
        return None
    if kind == "cycle_card":
        slot = action["slot"]
        if len(state["turn_order"]) != 1 or turn["card_taken"] or turn["cycled"] or not turn["tokens_taken"] or turn["hand"]:
            return "In solo play, cycle one card at turn end only if you did not take a card."
        if slot >= len(state["card_market"]) or not state["card_market"][slot] or not state["deck"]:
            return "No card can be cycled here."
        state["discarded_cards"].append(state["card_market"][slot])
        state["card_market"][slot] = state["deck"].pop()
        turn["cycled"] = True
        return None
    if kind == "end_turn":
        if not turn["tokens_taken"] or turn["hand"]:
            return "Take and place all three tokens before ending your turn."
        _end_turn(state, player_id)
        return None
    return "Unknown action."


def _habitat_potential(board: List[Dict], side: str, card_id: str) -> float:
    profiles = [stack_kind(cell["stack"]) for cell in board]
    needs = [entry[2] for entry in CARDS[card_id]["pattern"]]
    best = 0.0
    for anchor, rotation, cells in habitat_patterns(side, card_id):
        if board[anchor]["animal"] is not None:
            continue
        progress = 0.0
        for cell, need in zip(cells, needs):
            current = profiles[cell]
            if current == need:
                progress += 1
            elif not board[cell]["stack"]:
                progress += 0.05
            elif need.startswith("T") and current.startswith("L") and int(current[1]) < int(need[1]):
                progress += 0.35
            elif need.startswith("M") and current.startswith("M") and int(current[1]) < int(need[1]):
                progress += 0.35
            elif need == "B" and current in ("L1", "M1", "R"):
                progress += 0.35
            else:
                progress = -100
                break
        best = max(best, progress / len(needs))
    return best


def _board_value(board: List[Dict], side: str, cards: List[Dict]) -> float:
    points = score_landscape(board, side)["total"]
    potential = sum(2.8 * _habitat_potential(board, side, card["id"]) for card in cards)
    construction = sum({"L1": 0.55, "L2": 1.1, "R": 0.35, "M1": 0.1}.get(stack_kind(cell["stack"]), 0)
                       for cell in board)
    return points + potential + construction


def _best_token_placement(board: List[Dict], side: str, cards: List[Dict], hand: Sequence[str]) -> Optional[Tuple[float, str, int]]:
    best = None
    for token in sorted(set(hand)):
        for cell in range(len(board)):
            if not can_place_token(board, cell, token):
                continue
            board[cell]["stack"].append(token)
            value = _board_value(board, side, cards)
            board[cell]["stack"].pop()
            candidate = (round(value, 6), token, -cell)
            if best is None or candidate > best:
                best = candidate
    return (best[0], best[1], -best[2]) if best else None


class HarmoniesGame:
    game_id = "harmonies"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Harmonies game is still active. Reconnect to the existing room.",
        room_load_message="This Harmonies game is still active. Reconnect to the existing room.",
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 1
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        return _setup(config, players)

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        if state["stage"] in ("round_review", "final_review"):
            return [] if player_id in state["review_ready"] else ["next_round" if state["stage"] == "round_review" else "confirm_end"]
        if state["current_turn"] != player_id:
            return []
        player, turn = state["players"][player_id], state["turn"]
        if player["spirit_choices"]:
            return ["choose_spirit"]
        actions = []
        if not turn["tokens_taken"] and any(len(group) == 3 for group in state["market"]):
            actions.append("take_tokens")
        if any(can_place_token(player["board"], cell, token) for token in set(turn["hand"]) for cell in range(len(player["board"]))):
            actions.append("place_token")
        if not turn["card_taken"] and not turn["cycled"] and len(_active_cards(player)) < 4 and any(state["card_market"]):
            actions.append("take_card")
        if any(legal_habitats(player["board"], state["config"]["side"], card["id"]) for card in _active_cards(player)):
            actions.append("place_animal")
        if turn["tokens_taken"] and not turn["hand"]:
            actions.append("end_turn")
            if len(state["turn_order"]) == 1 and not turn["card_taken"] and not turn["cycled"] and state["deck"] and any(state["card_market"]):
                actions.append("cycle_card")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "Unknown player."
        if not ACTION_VALIDATOR.is_valid(action) or any(
                key in action and type(action[key]) is not int for key in ("step", "slot", "cell", "rotation")):
            return [], "Invalid action fields."
        if action["step"] != state["step"]:
            return [], "The board changed. Please select again."
        if state["game_over"]:
            return [], "The game is over."
        candidate = copy.deepcopy(state)
        error = _apply(candidate, player_id, action)
        if error:
            return [], error
        entry = {"player_id": player_id, "round": state["round"], **copy.deepcopy(action)}
        if action["type"] in ("take_card", "cycle_card"):
            entry["card"] = state["card_market"][action["slot"]]
        if action["type"] == "take_tokens":
            entry["tokens"] = list(state["market"][action["slot"]])
        candidate["last_move"] = entry
        candidate["history"] = [*state["history"], entry][-240:]
        if action["type"] not in ("next_round", "confirm_end") or candidate["stage"] != state["stage"]:
            candidate["step"] += 1
        state.clear()
        state.update(candidate)
        return [{"type": "harmonies:action", "payload": copy.deepcopy(entry)}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        side = state["config"]["side"]
        actions = HarmoniesGame.get_legal_actions(state, viewer_id)
        players = []
        for index, player_id in enumerate(state["turn_order"]):
            player = state["players"][player_id]
            players.append({"player_id": player_id, **state["player_meta"][player_id], "marker": index,
                            "board": copy.deepcopy(player["board"]), "cards": copy.deepcopy(player["cards"]),
                            "active_cards": len(_active_cards(player)), "turns": player["turns"],
                            "empty": sum(not cell["stack"] for cell in player["board"]),
                            "score": score_player(player, side)})
        habitats, token_targets = {}, {}
        if state["current_turn"] == viewer_id:
            player = state["players"][viewer_id]
            for card in _active_cards(player):
                habitats[card["id"]] = legal_habitats(player["board"], side, card["id"])
            token_targets = {token: [cell for cell in range(len(player["board"])) if can_place_token(player["board"], cell, token)]
                             for token in sorted(set(state["turn"]["hand"]))}
        result = {
            "game_id": "harmonies", "you": viewer_id if viewer_id in state["players"] else None,
            "config": {key: value for key, value in state["config"].items() if key != "seed"},
            "stage": state["stage"], "step": state["step"], "round": state["round"],
            "current_turn": state["current_turn"], "turn_order": list(state["turn_order"]), "players": players,
            "coordinates": [list(coordinate) for coordinate in board_coordinates(side)],
            "neighbors": [list(group) for group in board_neighbors(side)], "turn": copy.deepcopy(state["turn"]),
            "market": copy.deepcopy(state["market"]), "card_market": list(state["card_market"]),
            "bag_count": len(state["bag"]), "deck_count": len(state["deck"]), "legal_actions": actions,
            "habitats": habitats, "token_targets": token_targets,
            "spirit_choices": list(state["players"].get(viewer_id, {}).get("spirit_choices", [])),
            "end_trigger": copy.deepcopy(state["end_trigger"]), "review_ready": list(state["review_ready"]),
            "round_summary": copy.deepcopy(state["round_summary"]), "scores": copy.deepcopy(state["scores"]),
            "winner": list(state["winner"]), "game_over": state["game_over"],
            "last_move": copy.deepcopy(state["last_move"]), "history": copy.deepcopy(state["history"]),
            "catalog": {"tokens": copy.deepcopy(TOKENS), "cards": copy.deepcopy(CARDS)},
        }
        if len(state["turn_order"]) == 1:
            owner = state["players"][state["turn_order"][0]]
            spirit = next((CARDS[card["id"]] for card in owner["cards"] if CARDS[card["id"]]["spirit"]), None)
            base = sum(score_player(owner, side)["total"] >= threshold for threshold in CATALOG["solo_thresholds"])
            modifier = (1 if side == "A" else 0) + (2 if not state["config"]["nature_spirits"] else
                                                   1 if spirit and spirit["bonus"]["mode"] == "groups" else 0)
            result["solo"] = {"base_suns": base, "modifier": modifier, "suns": base + modifier,
                              "thresholds": list(CATALOG["solo_thresholds"])}
        return result

    @staticmethod
    def bot_move(state: Dict, player_id: str) -> Optional[Dict]:
        actions = HarmoniesGame.get_legal_actions(state, player_id)
        if not actions:
            return None
        step = state["step"]
        if actions[0] in ("next_round", "confirm_end"):
            return {"type": actions[0], "step": step}
        player = state["players"][player_id]
        side, board = state["config"]["side"], copy.deepcopy(player["board"])
        if "choose_spirit" in actions:
            choice = max(player["spirit_choices"], key=lambda card_id: (len(habitat_patterns(side, card_id)), card_id))
            return {"type": "choose_spirit", "card": choice, "step": step}
        active = _active_cards(player)
        if "place_animal" in actions:
            moves = []
            for owned in active:
                card = CARDS[owned["id"]]
                gain = 5 if card["spirit"] else card["scores"][owned["placed"]] - (card["scores"][owned["placed"] - 1] if owned["placed"] else 0)
                for placement in legal_habitats(board, side, owned["id"]):
                    moves.append((gain, -placement["cell"], owned["id"], placement))
            best = max(moves, key=lambda move: (move[0], move[1], move[2]))
            return {"type": "place_animal", "card": best[2], "cell": best[3]["cell"], "rotation": best[3]["rotation"], "step": step}
        if "take_card" in actions:
            choices = [(2 * _habitat_potential(board, side, card_id) + CARDS[card_id]["scores"][0] / 12,
                        -len(CARDS[card_id]["pattern"]), -slot, card_id)
                       for slot, card_id in enumerate(state["card_market"]) if card_id]
            best = max(choices)
            if len(active) < 3 or best[0] >= 1.5:
                return {"type": "take_card", "slot": -best[2], "step": step}
        if "place_token" in actions:
            best = _best_token_placement(board, side, active, state["turn"]["hand"])
            return {"type": "place_token", "token": best[1], "cell": best[2], "step": step}
        if "take_tokens" in actions:
            choices = []
            for slot, group in enumerate(state["market"]):
                if len(group) != 3:
                    continue
                trial = copy.deepcopy(board)
                hand = list(group)
                score = -1000.0
                for unused in range(3):
                    best = _best_token_placement(trial, side, active, hand)
                    if best is None:
                        break
                    score, token, cell = best
                    trial[cell]["stack"].append(token)
                    hand.remove(token)
                choices.append((score, -slot))
            return {"type": "take_tokens", "slot": -max(choices)[1], "step": step}
        if "end_turn" in actions:
            return {"type": "end_turn", "step": step}
        return None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        if not isinstance(payload, dict) or payload.get("game_id") != "harmonies" or payload.get("schema_version") != 1:
            raise ValueError("Unsupported Harmonies save.")
        return copy.deepcopy(payload)
