"""Ctrl (卡卡立方): a three-dimensional area-control cube game.

Rules follow the official Ctrl rulebook (Pandasaurus Games, 2020, Julio E.
Nazario) as published by UltraBoardGames and cross-checked against the
rulebook illustrations for setup, path movement, flags and scoring.

Coordinates
-----------
The central cube is a 3 x 3 x 3 block of cells with x, y, z in 0..2. ``y`` is
the vertical axis: ``y = 0`` rests on the table and ``y < 0`` is below the
table, so it can never hold a block. Blocks live in the same lattice outside
the core, and every block is face-adjacent to the rest of the battlefield.

Interpretations of the rulebook (see designs/task223.md for the reasoning):

* A flag blocks the single space it is plugged into. Opponents may not place a
  block there, and a face with a flag between it and the viewer does not count.
* The table is a boundary, not a surface: a path is always supported by a block
  or by the core, never by the table.
* After the first block the walker stands on whichever block or core face
  supports that block, so any occupied neighbour can be the support.
* In the two-player variant a turn places three blocks of one of the player's
  two colours, chosen freely, and re-plants that colour's flag.
"""
import copy
import random
from typing import Dict, List, Optional, Sequence, Set, Tuple

from jsonschema import Draft7Validator


GAME_ID = "ctrl"
CORE_SIZE = 3
COLORS: Tuple[str, ...] = ("yellow", "green", "blue", "pink")
BLOCKS_PER_COLOR = 22
TURNS_PER_COLOR = 7
PATH_LENGTH = 3

Cell = Tuple[int, int, int]
DIRS: Tuple[Cell, ...] = ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))
UP, DOWN = 2, 3
VIEWS: Dict[str, Cell] = {
    "top": (0, 1, 0),
    "front": (0, 0, 1),
    "right": (1, 0, 0),
    "back": (0, 0, -1),
    "left": (-1, 0, 0),
}
# Bottom-centre hole of each side face. Three players leave the back face
# empty and move the side blocks next to it.
SIDE_STARTS: Dict[str, Cell] = {"front": (1, 0, 3), "right": (3, 0, 1), "back": (1, 0, -1), "left": (-1, 0, 1)}
THREE_PLAYER_STARTS: Dict[str, Cell] = {"front": (1, 0, 3), "right": (3, 0, 0), "left": (-1, 0, 0)}

_CELL_SCHEMA = {
    "type": "array", "minItems": 3, "maxItems": 3,
    "items": {"type": "integer", "minimum": -40, "maximum": 40},
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["choose_color", "place", "pass", "flag", "confirm_end"]},
        "step": {"type": "integer", "minimum": 0},
        "color": {"enum": list(COLORS)},
        "cells": {"type": "array", "minItems": PATH_LENGTH, "maxItems": PATH_LENGTH, "items": _CELL_SCHEMA},
        "cell": _CELL_SCHEMA,
        "dir": {"type": "integer", "minimum": 0, "maximum": 5},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}
CONFIG_SCHEMA = {"type": "object", "properties": {}, "additionalProperties": False}
_ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
_CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


def _add(first: Cell, second: Cell) -> Cell:
    return (first[0] + second[0], first[1] + second[1], first[2] + second[2])


def _neg(vector: Cell) -> Cell:
    return (-vector[0], -vector[1], -vector[2])


def _key(cell: Cell) -> str:
    return f"{cell[0]},{cell[1]},{cell[2]}"


def _parse(key: str) -> Cell:
    x, y, z = key.split(",")
    return (int(x), int(y), int(z))


def _is_core(cell: Cell) -> bool:
    return all(0 <= value < CORE_SIZE for value in cell)


def _occupied(blocks: Dict[str, str], cell: Cell) -> bool:
    return _is_core(cell) or _key(cell) in blocks


def _supported(blocks: Dict[str, str], cell: Cell, direction: Cell) -> bool:
    """True when `cell` rests on a block or on the core in `direction`."""
    return _occupied(blocks, _add(cell, direction))


def _perpendicular(first: Cell, second: Cell) -> bool:
    return first[0] * second[0] + first[1] * second[1] + first[2] * second[2] == 0


def _advance(blocks: Dict[str, str], cell: Cell, normal: Cell, travel: Cell) -> Tuple[Cell, Cell, Cell]:
    """Move one block along the surface.

    `normal` points from `cell` to whatever it rests on and `travel` is the
    direction of travel along that surface. Returns the next cell together with
    the new normal and travel direction.
    """
    ahead = _add(cell, travel)
    if not _occupied(blocks, ahead):
        if _supported(blocks, ahead, normal):
            return ahead, normal, travel  # the surface carries on
        below = _add(ahead, normal)
        if _supported(blocks, below, normal):
            return below, normal, travel  # step down a one-block edge
        return below, _neg(travel), normal  # roll over the edge onto the next face
    above = _add(ahead, _neg(normal))
    if not _occupied(blocks, above):
        return above, normal, travel  # step up a one-block wall
    return _add(cell, _neg(normal)), travel, _neg(normal)  # climb a taller wall


def _flag_cells(state: Dict) -> Dict[Cell, str]:
    return {tuple(flag["cell"]): color for color, flag in state["flags"].items() if flag}


def _blocked_cells(state: Dict, color: str) -> Set[Cell]:
    """Spaces opponents have plugged a flag into."""
    owner = state["owners"][color]
    return {cell for cell, flag_color in _flag_cells(state).items() if state["owners"][flag_color] != owner}


def _placeable(blocks: Dict[str, str], cell: Cell, blocked: Set[Cell]) -> bool:
    return cell[1] >= 0 and not _is_core(cell) and _key(cell) not in blocks and cell not in blocked


def legal_paths(state: Dict, color: str) -> List[Tuple[Cell, Cell, Cell]]:
    """Every legal three-block path for `color`, sorted and de-duplicated."""
    blocks = state["blocks"]
    blocked = _blocked_cells(state, color)
    first_turn = not state["opened"][color]
    owner = state["owners"][color]
    guarded: Set[Cell] = set()
    if first_turn:
        guarded = {tuple(state["start_blocks"][other])
                   for other in state["turn_order"] if state["owners"][other] != owner}
    paths: Set[Tuple[Cell, Cell, Cell]] = set()
    for key, block_color in blocks.items():
        if block_color != color:
            continue
        anchor = _parse(key)
        for offset in DIRS:
            start = _add(anchor, offset)
            if not _placeable(blocks, start, blocked):
                continue
            for normal in DIRS:
                if not _supported(blocks, start, normal):
                    continue
                for travel in DIRS:
                    if not _perpendicular(normal, travel):
                        continue
                    cell, support, heading = start, normal, travel
                    path: List[Cell] = [start]
                    for _ in range(PATH_LENGTH - 1):
                        cell, support, heading = _advance(blocks, cell, support, heading)
                        if not _placeable(blocks, cell, blocked):
                            break
                        path.append(cell)
                    else:
                        if guarded and any(_add(step, side) in guarded for step in path for side in DIRS):
                            continue
                        paths.add((path[0], path[1], path[2]))
    return sorted(paths)


def legal_flags(state: Dict, color: str) -> List[Tuple[Cell, int]]:
    """Every exposed face of `color` that can take the flag (never pointing down)."""
    blocks = state["blocks"]
    flags = _flag_cells(state)
    options: List[Tuple[Cell, int]] = []
    for key, block_color in blocks.items():
        if block_color != color:
            continue
        cell = _parse(key)
        for direction in range(len(DIRS)):
            if direction == DOWN:
                continue
            target = _add(cell, DIRS[direction])
            if _occupied(blocks, target) or target in flags:
                continue
            options.append((cell, direction))
    return options


def _reach(blocks: Dict[str, str]) -> int:
    return max((abs(value) for key in blocks for value in _parse(key)), default=0) + CORE_SIZE + 2


def _in_front(blocks: Dict[str, str], flags: Set[Cell], cell: Cell, direction: Cell, reach: int) -> Optional[str]:
    """What a viewer looking along `direction` sees in front of `cell`.

    Returns "block" when a block or the core covers it, "flag" when a flag
    does, and None when the face is exposed.
    """
    probe = cell
    while True:
        probe = _add(probe, direction)
        if max(abs(value) for value in probe) > reach:
            return None
        if _occupied(blocks, probe):
            return "block"
        if probe in flags:
            return "flag"


def _visibility(blocks: Dict[str, str], flags: Set[Cell]) -> Dict[Cell, Set[str]]:
    """Map every block to the views that can see one of its faces."""
    reach = _reach(blocks)
    visible: Dict[Cell, Set[str]] = {}
    for key in blocks:
        cell = _parse(key)
        visible[cell] = {view for view, direction in VIEWS.items()
                         if _in_front(blocks, flags, cell, direction, reach) is None}
    return visible


def _path_gain(blocks: Dict[str, str], flags: Set[Cell], visible: Dict[Cell, Set[str]],
               color: str, path: Sequence[Cell]) -> Dict[str, int]:
    """Change in visible faces per colour when `path` blocks are added."""
    trial = dict(blocks)
    for cell in path:
        trial[_key(cell)] = color
    reach = _reach(trial)
    gain: Dict[str, int] = {}
    for cell in path:
        for view, direction in VIEWS.items():
            if _in_front(trial, flags, cell, direction, reach) is None:
                gain[color] = gain.get(color, 0) + 1
            behind = cell
            while True:
                behind = _add(behind, _neg(direction))
                if max(abs(value) for value in behind) > reach or _occupied(blocks, behind):
                    break
            key = _key(behind)
            if key in blocks and view in visible.get(behind, ()):
                gain[blocks[key]] = gain.get(blocks[key], 0) - 1
    return gain


def _flag_loss(blocks: Dict[str, str], visible: Dict[Cell, Set[str]], flag_cell: Cell) -> Dict[str, int]:
    """Faces per colour that a flag at `flag_cell` hides."""
    reach = _reach(blocks)
    lost: Dict[str, int] = {}
    for view, direction in VIEWS.items():
        behind = flag_cell
        while True:
            behind = _add(behind, _neg(direction))
            if max(abs(value) for value in behind) > reach or _occupied(blocks, behind):
                break
        key = _key(behind)
        if key in blocks and view in visible.get(behind, ()):
            lost[blocks[key]] = lost.get(blocks[key], 0) + 1
    return lost


def visible_faces(state: Dict) -> Dict:
    """Score sheet: counted faces per view and colour, plus flag-hidden faces."""
    blocks = state["blocks"]
    flags = set(_flag_cells(state))
    visible = _visibility(blocks, flags)
    views = {view: {color: 0 for color in state["turn_order"]} for view in VIEWS}
    faces: Dict[str, List[Dict]] = {view: [] for view in VIEWS}
    hidden: Dict[str, List[List[int]]] = {view: [] for view in VIEWS}
    for key, color in blocks.items():
        cell = _parse(key)
        for view in visible[cell]:
            views[view][color] += 1
            faces[view].append({"cell": list(cell), "color": color})
        for view, direction in VIEWS.items():
            if view not in visible[cell] and _in_front(blocks, flags, cell, direction, _reach(blocks)) == "flag":
                hidden[view].append(list(cell))
    totals = {color: sum(views[view][color] for view in VIEWS) for color in state["turn_order"]}
    return {"views": views, "faces": faces, "hidden": hidden, "totals": totals}


def _flag_height(state: Dict, color: str) -> int:
    flag = state["flags"].get(color)
    return flag["cell"][1] + 1 if flag else 0


def _final_scores(state: Dict) -> Dict:
    board = visible_faces(state)
    players: Dict[str, Dict] = {}
    for meta in state["player_meta"]:
        player_id = meta["player_id"]
        colors = [color for color in state["turn_order"] if state["owners"][color] == player_id]
        scoring = state["secret"].get(player_id, colors[0])
        players[player_id] = {
            "color": scoring,
            "total": board["totals"][scoring],
            "flag_height": _flag_height(state, scoring),
            "views": {view: board["views"][view][scoring] for view in VIEWS},
        }
    best = max(player["total"] for player in players.values())
    contenders = [player_id for player_id, player in players.items() if player["total"] == best]
    tallest = max(players[player_id]["flag_height"] for player_id in contenders)
    winners = [player_id for player_id in contenders if players[player_id]["flag_height"] == tallest]
    return {"views": board["views"], "totals": board["totals"], "faces": board["faces"],
            "hidden": board["hidden"], "players": players, "winners": winners}


def _setup(player_count: int) -> List[Tuple[str, Cell]]:
    if player_count == 3:
        return [(color, THREE_PLAYER_STARTS[face]) for color, face in (("yellow", "front"), ("green", "right"), ("pink", "left"))]
    return [(color, SIDE_STARTS[face]) for color, face in (("yellow", "front"), ("green", "right"), ("blue", "back"), ("pink", "left"))]


def _begin_turn(state: Dict, color: str) -> None:
    state["current"] = color
    state["flags"][color] = None  # step 1 of a turn: take your flag off
    state["phase"] = "place"


def _end_turn(state: Dict) -> None:
    color = state["current"]
    state["turns_taken"][color] += 1
    order = state["turn_order"]
    index = order.index(color)
    for offset in range(1, len(order) + 1):
        candidate = order[(index + offset) % len(order)]
        if state["turns_taken"][candidate] < TURNS_PER_COLOR:
            state["round"] = state["turns_taken"][candidate] + 1
            _begin_turn(state, candidate)
            return
    state["current"] = None
    state["phase"] = "final_review"
    state["scores"] = _final_scores(state)
    state["winners"] = list(state["scores"]["winners"])


def _log(state: Dict, entry: Dict) -> None:
    state["last_move"] = entry
    state["history"] = (state["history"] + [entry])[-60:]


class CtrlGame:
    game_id = GAME_ID
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not _CONFIG_VALIDATOR.is_valid(config) or not 2 <= len(players) <= 4:
            raise ValueError("Ctrl needs 2–4 players and a valid configuration")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        setup = _setup(len(players))
        turn_order = [color for color, _ in setup]
        if len(players) == 2:
            owners = {turn_order[0]: players[0]["player_id"], turn_order[1]: players[1]["player_id"],
                      turn_order[2]: players[0]["player_id"], turn_order[3]: players[1]["player_id"]}
        else:
            owners = {color: players[index]["player_id"] for index, color in enumerate(turn_order)}
        state = {
            "game_id": GAME_ID,
            "config": copy.deepcopy(config),
            "player_meta": copy.deepcopy(players),
            "owners": owners,
            "turn_order": turn_order,
            "blocks": {_key(cell): color for color, cell in setup},
            "start_blocks": {color: list(cell) for color, cell in setup},
            "flags": {color: {"cell": list(cell), "dir": UP} for color, cell in setup},
            "remaining": {color: BLOCKS_PER_COLOR - 1 for color in turn_order},
            "turns_taken": {color: 0 for color in turn_order},
            "opened": {color: False for color in turn_order},
            "secret": {},
            "phase": "choose_color" if len(players) == 2 else "place",
            "current": None,
            "step": 0,
            "round": 1,
            "last_move": None,
            "history": [],
            "scores": None,
            "winners": [],
            "ready": [],
            "game_over": False,
        }
        if len(players) != 2:
            _begin_turn(state, turn_order[0])
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if state.get("game_over"):
            return []
        known = {meta["player_id"] for meta in state["player_meta"]}
        if player_id not in known:
            return []
        phase = state["phase"]
        if phase == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if phase == "choose_color":
            return [] if player_id in state["secret"] else ["choose_color"]
        if player_id != state["owners"][state["current"]]:
            return []
        if phase == "place":
            return ["place"] if legal_paths(state, state["current"]) else ["pass"]
        if phase == "flag":
            return ["flag"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict,
                     rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not _ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in CtrlGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        expected = {"type", "step"}
        if kind == "choose_color":
            expected |= {"color"}
        elif kind == "place":
            expected |= {"cells"}
        elif kind == "flag":
            expected |= {"cell", "dir"}
        if set(action) != expected:
            return [], "Invalid action fields"

        if kind == "choose_color":
            color = action["color"]
            if state["owners"].get(color) != player_id:
                return [], "Choose one of your own colours"
            state["secret"][player_id] = color
            _log(state, {"kind": "choose_color", "player": player_id, "step": state["step"]})
            if len(state["secret"]) == len(state["player_meta"]):
                _begin_turn(state, state["turn_order"][0])
            state["step"] += 1
            return [], None

        if kind == "confirm_end":
            state["ready"].append(player_id)
            _log(state, {"kind": "confirm_end", "player": player_id, "step": state["step"]})
            if len(state["ready"]) == len(state["player_meta"]):
                state["phase"] = "game_over"
                state["game_over"] = True
            state["step"] += 1
            return [], None

        color = state["current"]
        if kind == "place":
            path = tuple(tuple(cell) for cell in action["cells"])
            if path not in legal_paths(state, color):
                return [], "That path is not legal"
            for cell in path:
                state["blocks"][_key(cell)] = color
            state["remaining"][color] -= PATH_LENGTH
            state["opened"][color] = True
            _log(state, {"kind": "place", "color": color, "player": player_id,
                         "cells": [list(cell) for cell in path], "step": state["step"]})
        elif kind == "pass":
            _log(state, {"kind": "pass", "color": color, "player": player_id, "step": state["step"]})
        else:
            cell = tuple(action["cell"])
            direction = action["dir"]
            if (cell, direction) not in legal_flags(state, color):
                return [], "That face cannot take the flag"
            state["flags"][color] = {"cell": list(cell), "dir": direction}
            _log(state, {"kind": "flag", "color": color, "player": player_id,
                         "cell": list(cell), "dir": direction, "step": state["step"]})
            _end_turn(state)
            state["step"] += 1
            return [], None

        if legal_flags(state, color):
            state["phase"] = "flag"
        else:
            _end_turn(state)
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        legal = CtrlGame.get_legal_actions(state, viewer_id)
        names = {meta["player_id"]: meta.get("name") for meta in state["player_meta"]}
        board = visible_faces(state)
        view = {
            "game_id": GAME_ID,
            "phase": state["phase"],
            "step": state["step"],
            "round": state["round"],
            "current": state["current"],
            "current_player": state["owners"].get(state["current"]) if state["current"] else None,
            "you": viewer_id,
            "legal_actions": legal,
            "core": CORE_SIZE,
            "blocks": dict(state["blocks"]),
            "flags": copy.deepcopy(state["flags"]),
            "start_blocks": copy.deepcopy(state["start_blocks"]),
            "turn_order": list(state["turn_order"]),
            "turns_per_color": TURNS_PER_COLOR,
            "two_player": len(state["player_meta"]) == 2,
            "secret": state["secret"].get(viewer_id),
            "secret_chosen": sorted(state["secret"]),
            "first_turn": bool(state["current"]) and not state["opened"][state["current"]],
            "live": board["totals"],
            "colors": [{
                "color": color,
                "owner": state["owners"][color],
                "name": names.get(state["owners"][color]),
                "remaining": state["remaining"][color],
                "turns_taken": state["turns_taken"][color],
                "flag": copy.deepcopy(state["flags"][color]),
            } for color in state["turn_order"]],
            "players": [{
                "player_id": meta["player_id"],
                "name": meta.get("name"),
                "is_bot": bool(meta.get("is_bot")),
                "colors": [color for color in state["turn_order"] if state["owners"][color] == meta["player_id"]],
            } for meta in state["player_meta"]],
            "paths": [],
            "flag_options": [],
            "scores": copy.deepcopy(state["scores"]),
            "winners": list(state["winners"]),
            "ready": list(state["ready"]),
            "game_over": state["game_over"],
            "last_move": copy.deepcopy(state["last_move"]),
            "history": copy.deepcopy(state["history"][-40:]),
        }
        if "place" in legal:
            view["paths"] = [value for path in legal_paths(state, state["current"]) for cell in path for value in cell]
        if "flag" in legal:
            view["flag_options"] = [value for cell, direction in legal_flags(state, state["current"]) for value in (*cell, direction)]
        return view

    @staticmethod
    def _weights(state: Dict, player_id: str, color: str) -> Dict[str, float]:
        owner = state["owners"][color]
        secret = state["secret"].get(player_id)
        weights = {}
        for other in state["turn_order"]:
            if state["owners"][other] != owner:
                weights[other] = -0.4
            elif other == color:
                weights[other] = 1.0
            else:
                weights[other] = 0.3 if secret else 1.0
        if secret and secret == color:
            weights[color] = 1.0
        return weights

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = CtrlGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]
        rng = random.Random(f"{state['step']}:{bot_id}")
        step = state["step"]
        if kind == "choose_color":
            colors = [color for color in state["turn_order"] if state["owners"][color] == bot_id]
            return {"type": "choose_color", "step": step, "color": rng.choice(colors)}
        if kind == "confirm_end":
            return {"type": "confirm_end", "step": step}
        color = state["current"]
        if kind == "pass":
            return {"type": "pass", "step": step}
        blocks = state["blocks"]
        flags = set(_flag_cells(state))
        visible = _visibility(blocks, flags)
        weights = CtrlGame._weights(state, bot_id, color)
        if kind == "place":
            def path_value(path: Tuple[Cell, Cell, Cell]) -> float:
                gain = _path_gain(blocks, flags, visible, color, path)
                height = sum(cell[1] + 1 for cell in path)
                return sum(weights[other] * change for other, change in gain.items()) + 0.12 * height + rng.random() * 0.05
            best = max(legal_paths(state, color), key=path_value)
            return {"type": "place", "step": step, "cells": [list(cell) for cell in best]}
        def flag_value(option: Tuple[Cell, int]) -> float:
            cell, direction = option
            loss = _flag_loss(blocks, visible, _add(cell, DIRS[direction]))
            height = _add(cell, DIRS[direction])[1] + 1
            return -sum(weights[other] * lost for other, lost in loss.items()) + 0.15 * height + rng.random() * 0.05
        cell, direction = max(legal_flags(state, color), key=flag_value)
        return {"type": "flag", "step": step, "cell": list(cell), "dir": direction}

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
