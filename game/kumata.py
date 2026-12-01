"""Kumata (库玛搭搭) — a vertical domino-stacking game by Claude Leroy (Cosmoludo, 2026).

Rules follow the official English rulebook. Board tiles for both sides are
transcribed from the published component photos. The per-clan domino sets are
not published, so every clan receives the same symmetric set; see
designs/task209.md for the reasoning and the full rule notes.
"""
import copy
import json
import random
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

GRID = 6
DATA_PATH = Path(__file__).resolve().parent / "assets" / "kumata.json"

with DATA_PATH.open(encoding="utf-8") as _handle:
    DATA = json.load(_handle)

MODES = ("multi", "duel")
CLANS: Dict[str, Dict] = {clan["id"]: clan for clan in DATA["clans"]["multi"] + DATA["clans"]["duel"]}
TILES: Dict[str, List[List[List]]] = {mode: DATA["tiles"][mode] for mode in MODES}
DOMINOES: Dict[str, List[List[Optional[int]]]] = {
    mode: [[value for value in pair] for pair in DATA["dominoes"][mode]] for mode in MODES
}
STACKS_PER_PLAYER = {"multi": 2, "duel": 3}
TOTEMS = {"multi": 1, "duel": 2}
ORIENTATIONS = ("h", "v")

CONFIG_SCHEMA = {"type": "object", "properties": {}, "additionalProperties": False}
ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "properties": {
                "type": {"const": "place"},
                "stack": {"type": "integer", "minimum": 0},
                "row": {"type": "integer", "minimum": 0, "maximum": GRID - 1},
                "col": {"type": "integer", "minimum": 0, "maximum": GRID - 1},
                "orientation": {"enum": list(ORIENTATIONS)},
                "flip": {"type": "boolean"},
                "totem": {"type": "boolean"},
            },
            "required": ["type", "stack", "row", "col", "orientation", "flip"],
            "additionalProperties": False,
        },
        {
            "properties": {"type": {"const": "new_stack"}, "stack": {"type": "integer", "minimum": 0}},
            "required": ["type", "stack"],
            "additionalProperties": False,
        },
        {
            "properties": {"type": {"const": "play_again"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}


def _cells(row: int, col: int, orientation: str) -> List[Tuple[int, int]]:
    if orientation == "h":
        return [(row, col), (row, col + 1)]
    return [(row, col), (row + 1, col)]


def _in_grid(row: int, col: int) -> bool:
    return 0 <= row < GRID and 0 <= col < GRID


def _half_values(values: Sequence[Optional[int]], flip: bool) -> Tuple[Optional[int], Optional[int]]:
    """Return the two halves in placement order, swapping them when flipped."""
    return (values[1], values[0]) if flip else (values[0], values[1])


def _top(state: Dict, row: int, col: int) -> Dict:
    """The visible half on a cell: its board square (level 0) or the top domino half."""
    stack = state["stacks"][row][col]
    if not stack:
        square = state["board"][row][col]
        return {
            "value": square["value"], "clan": square["clan"], "owner": None,
            "domino": None, "level": 0, "totem": False,
        }
    domino = state["dominoes"][stack[-1]]
    index = 0 if [row, col] == domino["cells"][0] else 1
    return {
        "value": domino["values"][index], "clan": state["players"][domino["owner"]]["clan"],
        "owner": domino["owner"], "domino": domino["id"], "level": len(stack),
        "totem": domino["totem"],
    }


def _matches(half_value: Optional[int], top_value: Optional[int]) -> bool:
    """A blank half covers anything, and any half covers a blank."""
    return half_value is None or top_value is None or half_value == top_value


def placement_error(
    state: Dict, values: Sequence[Optional[int]], row: int, col: int, orientation: str, flip: bool
) -> Optional[str]:
    """Return None when the domino may be placed, otherwise the reason it may not."""
    if orientation not in ORIENTATIONS:
        return "Invalid orientation."
    cells = _cells(row, col, orientation)
    if not all(_in_grid(cell_row, cell_col) for cell_row, cell_col in cells):
        return "The domino must lie on the board."
    heights = [len(state["stacks"][cell_row][cell_col]) for cell_row, cell_col in cells]
    if heights[0] != heights[1]:
        return "Both halves must rest at the same height."
    level = heights[0] + 1
    tops = [_top(state, cell_row, cell_col) for cell_row, cell_col in cells]
    halves = _half_values(values, flip)
    for half, top in zip(halves, tops):
        if level > 1 and top["totem"]:
            return "A domino protected by a totem cannot be covered."
        if not _matches(half, top["value"]):
            return "Each half must cover a matching value."
    if level > 1 and tops[0]["domino"] == tops[1]["domino"]:
        return "A domino can never cover a single domino below it."
    return None


def reserve_dominoes(state: Dict, player_id: str) -> List[List[Optional[int]]]:
    """The visible domino on top of each of the player's stacks."""
    return [stack[-1] for stack in state["players"][player_id]["stacks"] if stack]


def can_create_stack(state: Dict, player_id: str) -> bool:
    """A new stack must reveal a domino, so it needs a stack holding at least two."""
    return any(len(stack) >= 2 for stack in state["players"][player_id]["stacks"])


def legal_moves(state: Dict, player_id: str) -> List[Dict]:
    if state["game_over"] or state["current_turn"] != player_id:
        return []
    moves: List[Dict] = []
    for index, stack in enumerate(state["players"][player_id]["stacks"]):
        if not stack:
            continue
        values = stack[-1]
        for row in range(GRID):
            for col in range(GRID):
                for orientation in ORIENTATIONS:
                    for flip in (False, True):
                        if flip and values[0] == values[1]:
                            continue
                        if placement_error(state, values, row, col, orientation, flip) is None:
                            moves.append({
                                "type": "place", "stack": index, "row": row, "col": col,
                                "orientation": orientation, "flip": flip,
                            })
    return moves


def _visible_points(state: Dict, player_id: str) -> int:
    """Points the player would score on the board right now, without totems or reserve."""
    clan = state["players"][player_id]["clan"]
    total = 0
    for row in range(GRID):
        for col in range(GRID):
            top = _top(state, row, col)
            if top["value"] is None:
                continue
            if top["level"] == 0 and top["clan"] == clan:
                total += top["value"]
            elif top["level"] > 0 and top["owner"] == player_id:
                total += top["value"]
    return total


def _score(state: Dict, player_id: str) -> Dict[str, int]:
    player = state["players"][player_id]
    board_points = 0
    play_points = 0
    for row in range(GRID):
        for col in range(GRID):
            top = _top(state, row, col)
            if top["value"] is None:
                continue
            if top["level"] == 0 and top["clan"] == player["clan"]:
                board_points += top["value"]
            elif top["level"] > 0 and top["owner"] == player_id:
                play_points += top["value"]
    reserve_points = sum(value or 0 for pair in reserve_dominoes(state, player_id) for value in pair)
    totem_points = sum(
        domino["level"] for domino in state["dominoes"] if domino["owner"] == player_id and domino["totem"]
    )
    penalty = -player["totems"]
    return {
        "board": board_points,
        "play": play_points,
        "reserve": reserve_points,
        "totem": totem_points,
        "penalty": penalty,
        "total": board_points + play_points + reserve_points + totem_points + penalty,
    }


def _totem_height(state: Dict, player_id: str) -> int:
    return max(
        (domino["level"] for domino in state["dominoes"] if domino["owner"] == player_id and domino["totem"]),
        default=0,
    )


def _winners(state: Dict) -> List[str]:
    scores = state["scores"]
    best = max(entry["total"] for entry in scores.values())
    tied = [player_id for player_id in state["turn_order"] if scores[player_id]["total"] == best]
    if len(tied) > 1:
        heights = {player_id: _totem_height(state, player_id) for player_id in tied}
        highest = max(heights.values())
        tied = [player_id for player_id in tied if heights[player_id] == highest]
    return tied


def _record(state: Dict, events: List[Dict], kind: str, player_id: Optional[str], **details: object) -> List[Dict]:
    entry = {"type": kind, "player_id": player_id, "turn": state["turn_number"], **details}
    state["history"].append(entry)
    event = {"type": f"kumata:{kind}", "payload": copy.deepcopy(entry)}
    events.append(event)
    return events


def _finish(state: Dict, events: List[Dict], reason: str, ended_by: Optional[str]) -> None:
    state["game_over"] = True
    state["phase"] = "game_over"
    state["ended_by"] = ended_by
    state["current_turn"] = None
    state["scores"] = {player_id: _score(state, player_id) for player_id in state["turn_order"]}
    state["winner"] = _winners(state)
    state["result_reason"] = reason
    state["rematch_ready"] = [
        player_id for player_id in state["turn_order"] if state["player_meta"][player_id]["is_bot"]
    ]
    _record(state, events, "game_over", ended_by, reason=reason)
    events.append({
        "type": "kumata:game_over",
        "payload": {"winner": list(state["winner"]), "reason": reason},
    })


def _advance(state: Dict, events: List[Dict]) -> None:
    """Move to the next seat, ending the game at once when that player has no move."""
    order = state["turn_order"]
    index = order.index(state["current_turn"])
    next_id = order[(index + 1) % len(order)]
    state["turn_number"] += 1
    state["current_turn"] = next_id
    if not reserve_dominoes(state, next_id):
        _finish(state, events, "no_reserve", next_id)
    elif not legal_moves(state, next_id) and not can_create_stack(state, next_id):
        _finish(state, events, "blocked", next_id)


def _setup(config: Optional[Dict], players: List[Dict]) -> Dict:
    ordered = sorted(players, key=lambda player: player.get("seat", 0))
    player_ids = [player["player_id"] for player in ordered]
    if not 2 <= len(player_ids) <= 4:
        raise ValueError("Kumata requires 2-4 players.")
    if len(set(player_ids)) != len(player_ids):
        raise ValueError("Player IDs must be unique.")
    if config is not None and (not isinstance(config, dict) or config):
        raise ValueError("Kumata has no configuration options.")

    mode = "duel" if len(player_ids) == 2 else "multi"
    clan_ids = [clan["id"] for clan in DATA["clans"][mode]]
    random.shuffle(clan_ids)

    tiles = list(range(len(TILES[mode])))
    random.shuffle(tiles)
    board: List[List[Dict]] = []
    for tile_row in range(3):
        for cell_row in range(2):
            line: List[Dict] = []
            for tile_col in range(3):
                tile = TILES[mode][tiles[tile_row * 3 + tile_col]]
                for offset in range(2):
                    value, clan = tile[cell_row * 2 + offset]
                    line.append({"value": value, "clan": clan})
            board.append(line)

    state_players: Dict[str, Dict] = {}
    for index, player in enumerate(ordered):
        dominoes = [list(pair) for pair in DOMINOES[mode]]
        random.shuffle(dominoes)
        per_stack = len(dominoes) // STACKS_PER_PLAYER[mode]
        stacks = [
            dominoes[position * per_stack:(position + 1) * per_stack]
            for position in range(STACKS_PER_PLAYER[mode])
        ]
        state_players[player["player_id"]] = {
            "clan": clan_ids[index], "stacks": stacks, "totems": TOTEMS[mode], "placed": 0,
        }

    state = {
        "game_id": "kumata",
        "config": {},
        "mode": mode,
        "board": board,
        "tiles": tiles,
        "stacks": [[[] for _ in range(GRID)] for _ in range(GRID)],
        "dominoes": [],
        "players": state_players,
        "player_meta": {
            player["player_id"]: {
                "name": player.get("name", "Player"),
                "seat": player.get("seat", index),
                "is_bot": bool(player.get("is_bot")),
            }
            for index, player in enumerate(ordered)
        },
        "turn_order": [],
        "current_turn": None,
        "turn_number": 1,
        "phase": "playing",
        "game_over": False,
        "ended_by": None,
        "winner": [],
        "result_reason": None,
        "scores": None,
        "rematch_ready": [],
        "last_move": None,
        "history": [],
        "revision": 0,
    }

    totals = {
        player_id: sum(value or 0 for pair in reserve_dominoes(state, player_id) for value in pair)
        for player_id in player_ids
    }
    best = max(totals.values())
    first = random.choice([player_id for player_id in player_ids if totals[player_id] == best])
    start = player_ids.index(first)
    state["turn_order"] = player_ids[start:] + player_ids[:start]
    state["current_turn"] = first
    if not legal_moves(state, first):
        _finish(state, [], "blocked", first)
    return state


def _place(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    required = {"type", "stack", "row", "col", "orientation", "flip"}
    if not required.issubset(action) or not set(action).issubset(required | {"totem"}):
        return [], "Invalid action fields."
    stack_index, row, col = action["stack"], action["row"], action["col"]
    orientation, flip = action["orientation"], action["flip"]
    totem = action.get("totem", False)
    if any(type(value) is not int for value in (stack_index, row, col)):
        return [], "Coordinates must be integers."
    if type(flip) is not bool or type(totem) is not bool:
        return [], "Invalid action values."

    player = state["players"][player_id]
    stacks = player["stacks"]
    if not 0 <= stack_index < len(stacks) or not stacks[stack_index]:
        return [], "That stack is empty."
    values = stacks[stack_index][-1]
    error = placement_error(state, values, row, col, orientation, flip)
    if error:
        return [], error
    if totem and player["totems"] <= 0:
        return [], "You have no totem left."

    cells = _cells(row, col, orientation)
    halves = _half_values(values, flip)
    level = len(state["stacks"][cells[0][0]][cells[0][1]]) + 1
    domino_id = len(state["dominoes"])
    domino = {
        "id": domino_id, "owner": player_id, "values": list(halves),
        "cells": [[cell_row, cell_col] for cell_row, cell_col in cells],
        "level": level, "totem": totem, "turn": state["turn_number"],
    }
    state["dominoes"].append(domino)
    for cell_row, cell_col in cells:
        state["stacks"][cell_row][cell_col].append(domino_id)
    stacks[stack_index].pop()
    player["placed"] += 1
    if totem:
        player["totems"] -= 1
    state["last_move"] = {"type": "place", "player_id": player_id, "domino": domino_id, "totem": totem}
    state["revision"] += 1

    events: List[Dict] = []
    _record(
        state, events, "place", player_id, domino=domino_id, level=level,
        values=list(halves), cells=domino["cells"], totem=totem,
    )
    _advance(state, events)
    return events, None


def _new_stack(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    if set(action) != {"type", "stack"} or type(action["stack"]) is not int:
        return [], "Invalid action fields."
    player = state["players"][player_id]
    stacks = player["stacks"]
    index = action["stack"]
    if legal_moves(state, player_id):
        return [], "You have a legal placement and must play it."
    if not 0 <= index < len(stacks) or len(stacks[index]) < 2:
        return [], "A new stack needs a domino left underneath."
    domino = stacks[index].pop()
    stacks.append([domino])
    state["last_move"] = {"type": "new_stack", "player_id": player_id}
    state["revision"] += 1

    events: List[Dict] = []
    _record(state, events, "new_stack", player_id, values=list(domino))
    _advance(state, events)
    return events, None


def _play_again(state: Dict, player_id: str) -> Tuple[List[Dict], Optional[str]]:
    if not state["game_over"]:
        return [], "The game is still running."
    ready = state.setdefault("rematch_ready", [])
    events: List[Dict] = []
    if player_id not in ready:
        ready.append(player_id)
        events.append({"type": "kumata:rematch_ready", "payload": {"player_id": player_id}})
    if set(ready) >= set(state["turn_order"]):
        players = [
            {"player_id": player_id, **state["player_meta"][player_id]}
            for player_id in state["player_meta"]
        ]
        revision = state["revision"]
        fresh = _setup({}, players)
        state.clear()
        state.update(fresh)
        state["revision"] = revision + 1
        events.append({"type": "kumata:rematch", "payload": {}})
    else:
        state["revision"] += 1
    return events, None


def _coverable(state: Dict, row: int, col: int, level: int) -> bool:
    """Whether a half resting at `level` on this cell could be covered next turn."""
    for step_row, step_col in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        neighbour_row, neighbour_col = row + step_row, col + step_col
        if not _in_grid(neighbour_row, neighbour_col):
            continue
        stack = state["stacks"][neighbour_row][neighbour_col]
        if len(stack) != level:
            continue
        if state["dominoes"][stack[-1]]["totem"]:
            continue
        return True
    return False


def _wants_totem(player: Dict, level: int, dominoes_left: int) -> bool:
    if player["totems"] <= 0:
        return False
    if dominoes_left <= 1:
        return True
    if level >= 3 and dominoes_left <= 7:
        return True
    if level >= 2 and dominoes_left <= (3 if player["totems"] == 1 else 5):
        return True
    return False


def _best_move(state: Dict, player_id: str, moves: List[Dict]) -> Dict:
    """Pick the placement with the best immediate swing in visible points."""
    player = state["players"][player_id]
    clan = player["clan"]
    played_clans = {other["clan"] for other in state["players"].values()}
    options = Counter(move["stack"] for move in moves)
    dominoes_left = sum(len(stack) for stack in player["stacks"]) - 1
    best: Optional[Dict] = None
    best_score: Optional[Tuple] = None
    for move in moves:
        values = player["stacks"][move["stack"]][-1]
        halves = _half_values(values, move["flip"])
        cells = _cells(move["row"], move["col"], move["orientation"])
        level = len(state["stacks"][cells[0][0]][cells[0][1]]) + 1
        gain = -0.05 * options[move["stack"]]
        for (cell_row, cell_col), half in zip(cells, halves):
            top = _top(state, cell_row, cell_col)
            covered = top["value"]
            if covered is not None:
                if top["owner"] == player_id or (top["owner"] is None and top["clan"] == clan):
                    gain -= covered
                elif top["owner"] is not None or top["clan"] in played_clans:
                    gain += 0.9 * covered
            if half is None:
                continue
            gain += half + 0.2 * level
            if _coverable(state, cell_row, cell_col, level):
                gain -= 0.4 * half
        totem = _wants_totem(player, level, dominoes_left)
        if totem:
            gain += 0.6 * level + 0.5 * sum(value or 0 for value in halves)
        score = (round(gain, 6), -move["stack"], -move["row"], -move["col"])
        if best_score is None or score > best_score:
            best_score = score
            best = {**move, "totem": totem}
    return best or {**moves[0], "totem": False}


def _count_placements(state: Dict, tops: List[List[Optional[int]]]) -> int:
    total = 0
    for values in tops:
        for row in range(GRID):
            for col in range(GRID):
                for orientation in ORIENTATIONS:
                    for flip in (False, True):
                        if flip and values[0] == values[1]:
                            continue
                        if placement_error(state, values, row, col, orientation, flip) is None:
                            total += 1
    return total


def _best_new_stack(state: Dict, player_id: str) -> Optional[int]:
    """Open the stack whose newly revealed domino has the most placements."""
    stacks = state["players"][player_id]["stacks"]
    best: Optional[int] = None
    best_score: Optional[Tuple[int, int]] = None
    for index, stack in enumerate(stacks):
        if len(stack) < 2:
            continue
        revealed = stack[-2]
        tops = [other[-1] for position, other in enumerate(stacks) if position != index and other]
        tops.append(revealed)
        score = (_count_placements(state, tops), sum(value or 0 for value in revealed))
        if best_score is None or score > best_score:
            best_score = score
            best = index
    return best


class KumataGame:
    game_id = "kumata"
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        return _setup(config, players)

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["game_over"]:
            return [] if player_id in state.get("rematch_ready", []) else ["play_again"]
        if player_id != state["current_turn"]:
            return []
        return ["place"] if legal_moves(state, player_id) else ["new_stack"]

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "Unknown player."
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "Invalid action."
        kind = action["type"]
        if kind == "play_again":
            return _play_again(state, player_id)
        if state["game_over"]:
            return [], "Game over."
        if player_id != state["current_turn"]:
            return [], "Not your turn."
        if kind == "place":
            return _place(state, player_id, action)
        if kind == "new_stack":
            return _new_stack(state, player_id, action)
        return [], "Unknown action."

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        cells = []
        for row in range(GRID):
            line = []
            for col in range(GRID):
                top = _top(state, row, col)
                stack = []
                for domino_id in state["stacks"][row][col]:
                    domino = state["dominoes"][domino_id]
                    index = 0 if [row, col] == domino["cells"][0] else 1
                    stack.append({
                        "value": domino["values"][index],
                        "clan": state["players"][domino["owner"]]["clan"],
                        "owner": domino["owner"],
                        "totem": domino["totem"],
                    })
                line.append({
                    "value": top["value"], "clan": top["clan"], "owner": top["owner"],
                    "domino": top["domino"], "level": top["level"], "totem": top["totem"],
                    "stack": stack,
                })
            cells.append(line)

        players = []
        for player_id in state["turn_order"]:
            player = state["players"][player_id]
            players.append({
                "player_id": player_id,
                **state["player_meta"][player_id],
                "clan": player["clan"],
                "stacks": [
                    {"count": len(stack), "top": list(stack[-1]) if stack else None}
                    for stack in player["stacks"]
                ],
                "totems": player["totems"],
                "totems_max": TOTEMS[state["mode"]],
                "placed": player["placed"],
                "visible": _visible_points(state, player_id),
                "ready": player_id in state.get("rematch_ready", []),
            })

        return {
            "game_id": "kumata",
            "you": viewer_id,
            "config": {},
            "mode": state["mode"],
            "clans": copy.deepcopy(CLANS),
            "board": cells,
            "players": players,
            "turn_order": list(state["turn_order"]),
            "current_turn": state["current_turn"],
            "turn_number": state["turn_number"],
            "phase": state["phase"],
            "legal_actions": KumataGame.get_legal_actions(state, viewer_id),
            "legal_moves": legal_moves(state, viewer_id),
            "can_create_stack": can_create_stack(state, viewer_id),
            "last_move": copy.deepcopy(state["last_move"]),
            "history": copy.deepcopy(state["history"]),
            "game_over": state["game_over"],
            "ended_by": state["ended_by"],
            "winner": list(state["winner"]),
            "result_reason": state["result_reason"],
            "scores": copy.deepcopy(state["scores"]),
            "rematch_ready": list(state.get("rematch_ready", [])),
            "revision": state["revision"],
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        if bot_id not in state["players"]:
            return None
        if state["game_over"]:
            return None if bot_id in state.get("rematch_ready", []) else {"type": "play_again"}
        if state["current_turn"] != bot_id:
            return None
        moves = legal_moves(state, bot_id)
        if moves:
            return _best_move(state, bot_id, moves)
        index = _best_new_stack(state, bot_id)
        if index is None:
            return None
        return {"type": "new_stack", "stack": index}

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
