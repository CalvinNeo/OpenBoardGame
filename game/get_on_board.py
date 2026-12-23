"""Get on Board: New York (请上车：纽约) — 12-round route-building flip-and-write.

Design notes: designs/task272.md
Game data (map, ticket shapes, objectives, score tables) lives in
game/assets/get_on_board/data.json and is transcribed from the published
New York side of the board, the official score pad and the printed cards.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from game.server_hooks import GameServerHooks

_DATA = json.loads((Path(__file__).parent / "assets" / "get_on_board" / "data.json").read_text(encoding="utf-8"))

TOTAL_ROUNDS = 12
TURN_BOX_LIMIT = 5
MIN_PLAYERS = 1
MAX_PLAYERS = 5
MAX_BONUS_STEPS = 4
MAX_PATHS_PER_SHAPE = 150
MAX_OPTION_COUNT = 400

NODES: Dict[str, Dict] = {node["id"]: node for node in _DATA["map"]["nodes"]}
SHAPES: Dict[str, Dict] = _DATA["shapes"]
SHEETS: Dict[str, Dict[str, str]] = {sheet["id"]: sheet["boxes"] for sheet in _DATA["sheets"]}
SHEET_IDS: List[str] = [sheet["id"] for sheet in _DATA["sheets"]]
TICKET_COLOR: Dict[int, str] = {int(ticket["number"]): ticket["color"] for ticket in _DATA["tickets"]}
TICKET_COLORS: Dict[str, str] = _DATA["ticket_colors"]
PERSONAL_OBJECTIVES: List[List[str]] = [card["letters"] for card in _DATA["personal_objectives"]]
COMMON_OBJECTIVES: List[Dict] = _DATA["common_objectives"]
SCORING: Dict = _DATA["scoring"]

TURN_PENALTIES: List[int] = list(SCORING["turn_penalties"])
SENIOR_VALUES: List[int] = list(SCORING["senior_values"])
TOURIST_PARKING: List[int] = list(SCORING["tourist_parking"])
BUSINESS_PARKING: List[int] = list(SCORING["business_parking"])
BUSINESS_BONUS: List[str] = list(SCORING["business_bonus"])
JAM_VALUES: List[int] = list(SCORING["jam_values"])
STUDENT_SPACES = int(SCORING["student_spaces"])
STUDENT_REGULAR_SPACES = int(SCORING["student_regular_spaces"])
UNIVERSITY_SPACES = int(SCORING["university_spaces"])
PLACE_TRACKING = int(SCORING["place_tracking"])
COMMON_FIRST = int(SCORING["common_first"])
COMMON_LATER = int(SCORING["common_later"])
PERSONAL_POINTS = int(SCORING["personal"])

PASSENGER_KINDS = ("senior", "student", "tourist", "business")


def edge_id(a: str, b: str) -> str:
    return f"{a}|{b}" if a <= b else f"{b}|{a}"


EDGES: Dict[str, Dict] = {}
ADJ: Dict[str, Dict[str, str]] = {node_id: {} for node_id in NODES}
for _edge in _DATA["map"]["edges"]:
    _eid = edge_id(_edge["a"], _edge["b"])
    EDGES[_eid] = {"a": _edge["a"], "b": _edge["b"], "black": bool(_edge.get("black"))}
    ADJ[_edge["a"]][_edge["b"]] = _eid
    ADJ[_edge["b"]][_edge["a"]] = _eid

LETTER_NODES: Dict[str, str] = {node["letter"]: node_id for node_id, node in NODES.items() if "letter" in node}
START_NODES: Dict[int, str] = {int(node["start"]): node_id for node_id, node in NODES.items() if "start" in node}

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"open_objectives": {"type": "boolean", "default": False}},
    "additionalProperties": False,
}

ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "properties": {
                "type": {"const": "choose_start"},
                "ticket": {"type": "integer", "minimum": 1, "maximum": 6},
            },
            "required": ["type", "ticket"],
            "additionalProperties": False,
        },
        {
            "properties": {
                "type": {"const": "plot_route"},
                "box": {"type": "integer", "minimum": 1, "maximum": 12},
                "turn_delta": {"type": "integer", "minimum": -5, "maximum": 5},
                "path": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 12,
                    "items": {"type": "string", "minLength": 2},
                },
            },
            "required": ["type", "box", "turn_delta", "path"],
            "additionalProperties": False,
        },
        {"properties": {"type": {"const": "skip_route"}}, "required": ["type"], "additionalProperties": False},
        {"properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
        {"properties": {"type": {"const": "confirm_end"}}, "required": ["type"], "additionalProperties": False},
    ],
}


# ---------------------------------------------------------------- geometry
def _direction(a: str, b: str) -> Tuple[int, int]:
    na, nb = NODES[a], NODES[b]
    return nb["row"] - na["row"], nb["col"] - na["col"]


def _count_turns(steps: List[Tuple[str, str]]) -> int:
    turns = 0
    for index in range(1, len(steps)):
        if _direction(*steps[index - 1]) != _direction(*steps[index]):
            turns += 1
    return turns


def _distances_from(start: str) -> Dict[str, int]:
    seen = {start: 0}
    queue = [start]
    head = 0
    while head < len(queue):
        node = queue[head]
        head += 1
        for neighbour in ADJ[node]:
            if neighbour not in seen:
                seen[neighbour] = seen[node] + 1
                queue.append(neighbour)
    return seen


_DISTANCES: Dict[str, Dict[str, int]] = {node_id: _distances_from(node_id) for node_id in NODES}


def graph_distance(a: str, b: str) -> int:
    return _DISTANCES[a].get(b, 99)


def shape_for(sheet_id: str, box: int) -> Dict:
    return SHAPES[SHEETS[sheet_id][str(box)]]


def _shape_possible(start: str, markers: int, turns: int) -> bool:
    """True when the map alone still allows this shape from ``start``."""
    if markers <= 1:
        return bool(ADJ[start])
    stack = [(start, [])]
    while stack:
        node, steps = stack.pop()
        for neighbour in ADJ[node]:
            new_steps = steps + [(node, neighbour)]
            count = _count_turns(new_steps)
            remaining = markers - len(new_steps)
            if count > turns or count + remaining < turns:
                continue
            if len(new_steps) == markers:
                if count == turns:
                    return True
                continue
            stack.append((neighbour, new_steps))
    return False


# ---------------------------------------------------------------- state helpers
def _new_player(sheet_id: str, color: int, personal: List[str], setup_tickets: List[int]) -> Dict:
    return {
        "sheet": sheet_id,
        "color": color,
        "personal": list(personal),
        "setup_tickets": list(setup_tickets),
        "start_ticket": None,
        "pos": None,
        "visited": [],
        "used_edges": [],
        "boxes_used": [],
        "turn_boxes": 0,
        "markers": 0,
        "jam": 0,
        "seniors": 0,
        "students": 0,
        "universities": 0,
        "yellow_star": None,
        "tourist_rows": [{"crossed": 0, "parked": None} for _ in range(int(SCORING["tourist_rows"]))],
        "tourist_star": {"blue": None, "dark": None},
        "places": {"blue": 0, "dark": 0},
        "business_rows": [{"crossed": 0, "parked": None} for _ in range(int(SCORING["business_rows"]))],
        "purple_star": None,
        "common_points": {},
        "eliminated": False,
    }


def _turn_order(state: Dict) -> List[str]:
    order = state["turn_order"]
    index = order.index(state["inspector"])
    return order[index:] + order[:index]


def _active_players(state: Dict) -> List[str]:
    return [pid for pid in state["turn_order"] if not state["players"][pid]["eliminated"]]


def _tourists_crossed(player: Dict) -> int:
    return sum(row["crossed"] for row in player["tourist_rows"])


def _business_crossed(player: Dict) -> int:
    return sum(row["crossed"] for row in player["business_rows"])


def _open_row(rows: List[Dict]) -> Optional[Dict]:
    for row in rows:
        if row["parked"] is None:
            return row
    return None


# ---------------------------------------------------------------- boarding
def _cross_tourist(player: Dict) -> bool:
    row = _open_row(player["tourist_rows"])
    if row is None or row["crossed"] >= len(TOURIST_PARKING):
        return False
    row["crossed"] += 1
    return True


def _cross_business(player: Dict) -> bool:
    row = _open_row(player["business_rows"])
    if row is None or row["crossed"] >= len(BUSINESS_PARKING):
        return False
    row["crossed"] += 1
    return True


def _cross_student(player: Dict, intern: bool = False) -> bool:
    limit = STUDENT_SPACES if intern else STUDENT_REGULAR_SPACES
    if player["students"] >= limit:
        return False
    player["students"] += 1
    return True


def _cross_senior(player: Dict) -> bool:
    if player["seniors"] >= len(SENIOR_VALUES):
        return False
    player["seniors"] += 1
    return True


def _park_business(player: Dict) -> Optional[Dict]:
    row = _open_row(player["business_rows"])
    if row is None or row["crossed"] <= 0:
        return None
    value = BUSINESS_PARKING[row["crossed"] - 1]
    row["parked"] = value
    bonus = BUSINESS_BONUS[row["crossed"] - 1]
    if bonus == "senior":
        gained = _cross_senior(player)
    elif bonus == "tourist":
        gained = _cross_tourist(player)
    else:
        gained = _cross_student(player, intern=True)
    return {"value": value, "bonus": bonus, "bonus_gained": gained}


def _park_tourist(player: Dict) -> Optional[Dict]:
    row = _open_row(player["tourist_rows"])
    if row is None or row["crossed"] <= 0:
        return None
    value = TOURIST_PARKING[row["crossed"] - 1]
    row["parked"] = value
    return {"value": value}


def _visit_node(player: Dict, node_id: str) -> Dict:
    node = NODES[node_id]
    effect: Dict = {"node": node_id, "picked": None, "parked": None, "star": None}
    if node["kind"] == "passenger":
        subtype = node["subtype"]
        gained = {
            "senior": _cross_senior,
            "student": _cross_student,
            "tourist": _cross_tourist,
            "business": _cross_business,
        }[subtype](player)
        effect["picked"] = {"type": subtype, "gained": gained}
        return effect
    if node["kind"] != "place":
        return effect
    subtype = node["subtype"]
    if subtype == "yellow":
        if node.get("star") == "yellow":
            player["yellow_star"] = player["students"]
            effect["star"] = {"type": "yellow", "value": player["students"]}
        if player["universities"] < UNIVERSITY_SPACES:
            player["universities"] += 1
            effect["picked"] = {"type": "university", "gained": True}
        return effect
    if subtype == "purple":
        if node.get("star") == "purple":
            player["purple_star"] = _business_crossed(player)
            effect["star"] = {"type": "purple", "value": player["purple_star"]}
        effect["parked"] = _park_business(player)
        return effect
    # Light-blue and dark sightseeing spots are both tourist destinations.
    if player["places"][subtype] < PLACE_TRACKING:
        player["places"][subtype] += 1
        effect["picked"] = {"type": f"place_{subtype}", "gained": True}
    if node.get("star") == subtype:
        player["tourist_star"][subtype] = _tourists_crossed(player)
        effect["star"] = {"type": subtype, "value": player["tourist_star"][subtype]}
    effect["parked"] = _park_tourist(player)
    return effect


def _apply_path(player: Dict, board_edges: Dict[str, List[str]], pid: str, path: List[str]) -> Dict:
    summary: Dict = {
        "player_id": pid, "path": [], "effects": [], "jam": 0, "eliminated": False,
    }
    previous = player["pos"]
    for node in path:
        eid = ADJ[previous][node]
        others = [owner for owner in board_edges.get(eid, []) if owner != pid]
        jam = len(others) + (1 if EDGES[eid]["black"] else 0)
        if jam:
            before = player["jam"]
            player["jam"] = min(len(JAM_VALUES), player["jam"] + jam)
            summary["jam"] += player["jam"] - before
        board_edges.setdefault(eid, []).append(pid)
        player["used_edges"].append(eid)
        player["markers"] += 1
        revisit = node in player["visited"]
        player["visited"].append(node)
        player["pos"] = node
        summary["path"].append(node)
        if revisit:
            player["eliminated"] = True
            summary["eliminated"] = True
            break
        summary["effects"].append(_visit_node(player, node))
        previous = node
    return summary


# ---------------------------------------------------------------- scoring
def score_player(player: Dict) -> Dict:
    turn_penalty = sum(TURN_PENALTIES[:player["turn_boxes"]])
    seniors = sum(SENIOR_VALUES[:player["seniors"]])
    student_product = player["students"] * player["universities"]
    students = student_product + (player["yellow_star"] or 0)
    tourist_star = max(player["tourist_star"]["blue"] or 0, player["tourist_star"]["dark"] or 0)
    tourist_parked = sum(row["parked"] for row in player["tourist_rows"] if row["parked"] is not None)
    tourist_unparked = sum(TOURIST_PARKING[row["crossed"] - 1] // 2
                           for row in player["tourist_rows"] if row["parked"] is None and row["crossed"] > 0)
    tourists = tourist_star + tourist_parked + tourist_unparked
    business_parked = sum(row["parked"] for row in player["business_rows"] if row["parked"] is not None)
    business_unparked = sum(BUSINESS_PARKING[row["crossed"] - 1] // 2
                            for row in player["business_rows"] if row["parked"] is None and row["crossed"] > 0)
    business = (player["purple_star"] or 0) + business_parked + business_unparked
    common = sum(player["common_points"].values())
    reached = {letter for letter in player["personal"] if LETTER_NODES[letter] in player["visited"]}
    personal = PERSONAL_POINTS if len(reached) == len(player["personal"]) else 0
    jam = sum(JAM_VALUES[:player["jam"]])
    total = seniors + students + tourists + business + common + personal - turn_penalty - jam
    if player["eliminated"]:
        total = 0
    return {
        "seniors": seniors,
        "student_count": player["students"],
        "university_count": player["universities"],
        "student_product": student_product,
        "yellow_star": player["yellow_star"] or 0,
        "students": students,
        "tourist_star": tourist_star,
        "tourist_parked": tourist_parked,
        "tourist_unparked": tourist_unparked,
        "tourists": tourists,
        "purple_star": player["purple_star"] or 0,
        "business_parked": business_parked,
        "business_unparked": business_unparked,
        "business": business,
        "common": common,
        "personal": personal,
        "personal_letters": sorted(reached),
        "turn_penalty": -turn_penalty,
        "jam": -jam,
        "total": total,
        "eliminated": player["eliminated"],
    }


def _common_progress(player: Dict, objective: Dict) -> int:
    if objective["kind"] == "place":
        return player["places"][objective["subtype"]]
    subtype = objective["subtype"]
    if subtype == "senior":
        return player["seniors"]
    if subtype == "student":
        return player["students"]
    if subtype == "tourist":
        return _tourists_crossed(player)
    return _business_crossed(player)


def _meets(player: Dict, objective: Dict) -> bool:
    return _common_progress(player, objective) >= objective["target"]


def _check_common_objectives(state: Dict) -> List[Dict]:
    awards = []
    for objective in state["common"]:
        newly = [pid for pid in state["turn_order"]
                 if not state["players"][pid]["eliminated"]
                 and pid not in objective["claimed"]
                 and _meets(state["players"][pid], objective)]
        if not newly:
            continue
        points = COMMON_LATER if objective["blue"] else COMMON_FIRST
        for pid in newly:
            objective["claimed"][pid] = points
            player = state["players"][pid]
            player["common_points"][objective["id"]] = player["common_points"].get(objective["id"], 0) + points
            awards.append({"player_id": pid, "objective": objective["id"], "points": points})
        objective["blue"] = True
    return awards


# ---------------------------------------------------------------- route options
def _legal_boxes(player: Dict, ticket_number: Optional[int]) -> List[int]:
    if ticket_number is None:
        return []
    color = TICKET_COLOR[ticket_number]
    return sorted(number for number, name in TICKET_COLOR.items()
                  if name == color and number not in player["boxes_used"])


def _enumerate_paths(player: Dict, markers: int, turns: int) -> List[List[str]]:
    """All simple routes of ``markers`` steps with ``turns`` internal turns,
    each optionally extended along green lights."""
    visited = set(player["visited"])
    used = set(player["used_edges"])
    results: List[List[str]] = []

    def extend(node: str, path: List[str], depth_bonus: int) -> None:
        if depth_bonus > MAX_BONUS_STEPS or len(results) >= MAX_PATHS_PER_SHAPE:
            return
        for neighbour in ADJ[node]:
            eid = ADJ[node][neighbour]
            if eid in used or neighbour in visited or neighbour in path:
                continue
            new_path = path + [neighbour]
            results.append(new_path)
            if NODES[neighbour]["kind"] == "light":
                extend(neighbour, new_path, depth_bonus + 1)

    def walk(node: str, path: List[str], last_dir: Optional[Tuple[int, int]], turns_so_far: int) -> None:
        if len(results) >= MAX_PATHS_PER_SHAPE:
            return
        for neighbour in ADJ[node]:
            eid = ADJ[node][neighbour]
            if eid in used or neighbour in visited or neighbour in path:
                continue
            direction = _direction(node, neighbour)
            new_path = path + [neighbour]
            new_turns = turns_so_far + (1 if last_dir is not None and direction != last_dir else 0)
            remaining_joints = markers - len(new_path)
            if new_turns > turns or new_turns + remaining_joints < turns:
                continue
            if len(new_path) == markers:
                if new_turns == turns:
                    results.append(new_path)
                    if NODES[neighbour]["kind"] == "light":
                        extend(neighbour, new_path, 1)
                continue
            walk(neighbour, new_path, direction, new_turns)

    walk(player["pos"], [], None, 0)
    return results


def route_options(state: Dict, pid: str) -> List[Dict]:
    """Every non-eliminating route the player may legally submit this round."""
    player = state["players"][pid]
    boxes = _legal_boxes(player, state.get("current_ticket"))
    boxes_left = TURN_BOX_LIMIT - player["turn_boxes"]
    combos = []
    for box in boxes:
        shape = shape_for(player["sheet"], box)
        markers, base_turns = shape["markers"], shape["turns"]
        if boxes_left == 0 and not _shape_possible(player["pos"], markers, base_turns):
            combos.append((box, 0, 1, 0, True))
            continue
        for delta in range(-boxes_left, boxes_left + 1):
            turns = base_turns + delta
            if 0 <= turns <= max(0, markers - 1):
                combos.append((box, delta, markers, turns, False))
    cache: Dict[Tuple[int, int], List[List[str]]] = {}
    options: List[Dict] = []
    for box, delta, markers, turns, fallback in combos:
        key = (markers, turns)
        if key not in cache:
            cache[key] = _enumerate_paths(player, markers, turns)
        for path in cache[key]:
            options.append({"box": box, "turn_delta": delta, "path": list(path), "fallback": fallback})
            if len(options) >= MAX_OPTION_COUNT:
                return options
    return options


def _validate_route(state: Dict, pid: str, action: Dict) -> Optional[str]:
    player = state["players"][pid]
    box, delta, path = action["box"], action["turn_delta"], action["path"]
    if box not in _legal_boxes(player, state.get("current_ticket")):
        return "That ticket box is not available this round."
    if not isinstance(path, list) or not path or len(path) > 12:
        return "Invalid route."
    if any(node not in NODES for node in path):
        return "Unknown intersection."
    shape = shape_for(player["sheet"], box)
    markers, base_turns = shape["markers"], shape["turns"]
    boxes_left = TURN_BOX_LIMIT - player["turn_boxes"]
    if abs(delta) > boxes_left:
        return "Not enough turn adjustments left."
    turns = base_turns + delta
    if boxes_left == 0 and delta == 0 and not _shape_possible(player["pos"], markers, base_turns):
        markers, turns = 1, 0
    if not 0 <= turns <= max(0, markers - 1):
        return "That turn adjustment does not fit this ticket shape."

    visited = set(player["visited"])
    used = set(player["used_edges"])
    previous = player["pos"]
    steps: List[Tuple[str, str]] = []
    fatal_index: Optional[int] = None
    for index, node in enumerate(path):
        eid = ADJ[previous].get(node)
        if eid is None:
            return "Route markers must follow connected roads."
        if eid in used:
            return "You cannot use the same road twice."
        used.add(eid)
        steps.append((previous, node))
        if node in visited:
            fatal_index = index
            if index != len(path) - 1:
                return "A route that revisits an intersection ends there."
            break
        visited.add(node)
        previous = node
    if not steps:
        return "Invalid route."
    if fatal_index is None or fatal_index + 1 > markers:
        if len(steps) < markers:
            return f"This ticket needs exactly {markers} markers before any green-light bonus."
        if _count_turns(steps[:markers]) != turns:
            return "The route does not match the ticket shape."
        for index in range(markers, len(steps)):
            if NODES[steps[index][0]]["kind"] != "light":
                return "Extra markers are only allowed after stopping on a green light."
    return None


# ---------------------------------------------------------------- rounds
def _log(state: Dict, entry: Dict) -> None:
    state["log"] = (state["log"] + [entry])[-120:]


def _event(kind: str, **payload) -> Dict:
    return {"type": f"get_on_board:{kind}", "payload": payload}


def _finalize(state: Dict) -> None:
    state["phase"] = "final_review"
    state["current_turn"] = None
    state["ready"] = []
    scores = {pid: score_player(state["players"][pid]) for pid in state["turn_order"]}
    state["scores"] = scores
    best = max((scores[pid]["total"] for pid in state["turn_order"]), default=0)
    state["winner_ids"] = [pid for pid in state["turn_order"]
                           if scores[pid]["total"] == best and not state["players"][pid]["eliminated"]]
    _log(state, {"type": "final", "winner_ids": list(state["winner_ids"])})


def _start_round(state: Dict) -> None:
    state["round"] += 1
    ticket = state["deck"].pop()
    state["current_ticket"] = ticket
    state["discard"].append(ticket)
    state["acted"] = []
    state["ready"] = []
    state["round_summary"] = {"round": state["round"], "ticket": ticket, "actions": [], "awards": []}
    queue = [pid for pid in _turn_order(state) if not state["players"][pid]["eliminated"]]
    state["round_queue"] = queue
    state["current_turn"] = queue[0] if queue else None
    state["phase"] = "plot"
    _log(state, {"type": "round", "round": state["round"], "ticket": ticket, "inspector": state["inspector"]})
    if not queue:
        _finalize(state)


def _finish_round(state: Dict) -> None:
    awards = _check_common_objectives(state)
    state["round_summary"]["awards"] = awards
    for award in awards:
        _log(state, {"type": "common", "player_id": award["player_id"],
                     "objective": award["objective"], "points": award["points"]})
    if state["round"] >= TOTAL_ROUNDS or not _active_players(state):
        _finalize(state)
        return
    state["phase"] = "round_end"
    state["current_turn"] = None
    state["ready"] = []


def _advance_turn(state: Dict) -> None:
    queue = [pid for pid in state["round_queue"]
             if not state["players"][pid]["eliminated"] and pid not in state["acted"]]
    state["round_queue"] = queue
    state["current_turn"] = queue[0] if queue else None
    if not queue:
        _finish_round(state)


# ---------------------------------------------------------------- actions
def _apply_choose_start(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    if state["phase"] != "setup":
        return [], "The game has already started."
    player = state["players"][pid]
    if player["start_ticket"] is not None:
        return [], None
    ticket = action["ticket"]
    if type(ticket) is not int or ticket not in player["setup_tickets"]:
        return [], "Pick one of your two setup tickets."
    player["start_ticket"] = ticket
    events = [_event("start_chosen", player_id=pid)]
    if all(p["start_ticket"] is not None for p in state["players"].values()):
        for seat_player in state["players"].values():
            start = START_NODES[seat_player["start_ticket"]]
            seat_player["pos"] = start
            seat_player["visited"] = [start]
        state["deck"] = list(range(1, 13))
        random.shuffle(state["deck"])
        state["inspector"] = state["turn_order"][0]
        events.append(_event("setup_complete", starts={p: state["players"][p]["pos"] for p in state["turn_order"]}))
        _start_round(state)
        events.append(_event("round_started", round=state["round"], ticket=state["current_ticket"]))
    return events, None


def _apply_plot_route(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    if state["phase"] != "plot":
        return [], "Routes can only be plotted during the plotting phase."
    if pid != state["current_turn"]:
        return [], "It is not your turn to plot."
    player = state["players"][pid]
    if player["eliminated"]:
        return [], "You have been eliminated."
    error = _validate_route(state, pid, action)
    if error:
        return [], error
    summary = _apply_path(player, state["board"]["edges"], pid, list(action["path"]))
    player["boxes_used"].append(action["box"])
    player["turn_boxes"] += abs(action["turn_delta"])
    summary.update(box=action["box"], turn_delta=action["turn_delta"], skipped=False)
    state["acted"].append(pid)
    state["round_summary"]["actions"].append(summary)
    _log(state, {"type": "route", "player_id": pid, "path": list(summary["path"]),
                 "jam": summary["jam"], "eliminated": summary["eliminated"]})
    events = [_event("route", player_id=pid, summary=copy.deepcopy(summary))]
    _advance_turn(state)
    events.append(_event("phase", phase=state["phase"], round=state["round"]))
    return events, None


def _apply_skip_route(state: Dict, pid: str) -> Tuple[List[Dict], Optional[str]]:
    if state["phase"] != "plot" or pid != state["current_turn"]:
        return [], "It is not your turn to plot."
    if route_options(state, pid):
        return [], "You still have a legal route this round."
    summary = {"player_id": pid, "path": [], "effects": [], "jam": 0, "eliminated": False,
               "box": None, "turn_delta": 0, "skipped": True}
    state["acted"].append(pid)
    state["round_summary"]["actions"].append(summary)
    _log(state, {"type": "skip", "player_id": pid})
    events = [_event("route", player_id=pid, summary=summary)]
    _advance_turn(state)
    events.append(_event("phase", phase=state["phase"], round=state["round"]))
    return events, None


def _apply_next_round(state: Dict, pid: str) -> Tuple[List[Dict], Optional[str]]:
    if state["phase"] != "round_end":
        return [], "The round is still in progress."
    if state["players"][pid]["eliminated"]:
        return [], None
    if pid not in state["ready"]:
        state["ready"].append(pid)
    events = [_event("next_round_ready", player_id=pid)]
    if all(seat in state["ready"] for seat in _active_players(state)):
        order = state["turn_order"]
        state["inspector"] = order[(order.index(state["inspector"]) + 1) % len(order)]
        _start_round(state)
        events.append(_event("round_started", round=state["round"], ticket=state["current_ticket"]))
    return events, None


def _apply_confirm_end(state: Dict, pid: str) -> Tuple[List[Dict], Optional[str]]:
    if state["phase"] != "final_review":
        return [], "The game is not finished."
    if pid not in state["ready"]:
        state["ready"].append(pid)
    events = [_event("end_confirmed", player_id=pid)]
    if len(state["ready"]) >= len(state["turn_order"]):
        state["phase"] = "game_over"
        state["game_over"] = True
        events.append(_event("game_over", winner_ids=list(state["winner_ids"])))
    return events, None


# ---------------------------------------------------------------- analysis
def _potential(state: Dict, pid: str, player: Dict) -> float:
    value = float(score_player(player)["total"])
    for objective in state["common"]:
        if pid in objective["claimed"]:
            continue
        progress = min(_common_progress(player, objective), objective["target"])
        value += 4.0 * progress / objective["target"]
        if progress >= objective["target"]:
            value += 8.0
    reached = sum(1 for letter in player["personal"] if LETTER_NODES[letter] in player["visited"])
    value += 5.0 * reached
    if reached == len(player["personal"]):
        value += 8.0
    return value


def _mobility(player: Dict) -> float:
    if player["pos"] is None:
        return 0.0
    visited = set(player["visited"])
    used = set(player["used_edges"])
    exits = sum(1 for neighbour, eid in ADJ[player["pos"]].items()
                if eid not in used and neighbour not in visited)
    remaining = [LETTER_NODES[letter] for letter in player["personal"] if LETTER_NODES[letter] not in visited]
    pull = -0.25 * sum(graph_distance(player["pos"], node) for node in remaining) / max(1, len(remaining))
    return 0.35 * exits + pull - (5.0 if exits == 0 else 0.0)


def _simulate(state: Dict, pid: str, option: Dict) -> Tuple[Dict, Dict]:
    player = copy.deepcopy(state["players"][pid])
    board_edges = {eid: list(owners) for eid, owners in state["board"]["edges"].items()}
    summary = _apply_path(player, board_edges, pid, list(option["path"]))
    return player, summary


def option_value(state: Dict, pid: str, option: Dict) -> float:
    player = state["players"][pid]
    after_player, _ = _simulate(state, pid, option)
    used_boxes = abs(option["turn_delta"])
    cost = sum(TURN_PENALTIES[player["turn_boxes"]:player["turn_boxes"] + used_boxes]) + 1.2 * used_boxes
    gain = _potential(state, pid, after_player) - _potential(state, pid, player)
    return gain - cost + _mobility(after_player) - _mobility(player)


def _describe(option: Dict, summary: Dict, delta: float) -> Dict:
    counts = {kind: 0 for kind in PASSENGER_KINDS}
    parked, stars, places = [], [], []
    for effect in summary["effects"]:
        picked = effect["picked"]
        if picked:
            if picked["type"] in counts:
                counts[picked["type"]] += 1
            else:
                places.append(picked["type"])
        if effect["parked"]:
            parked.append(effect["parked"]["value"])
        if effect["star"]:
            stars.append(effect["star"]["type"])
    return {
        "box": option["box"], "turn_delta": option["turn_delta"], "path": list(option["path"]),
        "markers": len(option["path"]), "score_delta": round(delta, 1),
        "picked": counts, "parked": parked, "stars": stars, "places": places,
        "jam": summary["jam"], "fallback": option["fallback"],
    }


def analyze_routes(state: Dict, pid: str, limit: int = 3) -> List[Dict]:
    options = route_options(state, pid)
    scored = [(option_value(state, pid, option), option) for option in options]
    scored.sort(key=lambda item: -item[0])
    ranked = []
    for value, option in scored[:limit]:
        _, summary = _simulate(state, pid, option)
        ranked.append(_describe(option, summary, value))
    return ranked


# ---------------------------------------------------------------- bot
def _bot_start(state: Dict, pid: str) -> Dict:
    player = state["players"][pid]
    targets = [LETTER_NODES[letter] for letter in player["personal"]]
    best = min(player["setup_tickets"],
               key=lambda ticket: sum(graph_distance(START_NODES[ticket], node) for node in targets))
    return {"type": "choose_start", "ticket": best, "delay_ms": 400}


def _bot_route(state: Dict, pid: str) -> Dict:
    options = route_options(state, pid)
    if not options:
        return {"type": "skip_route", "delay_ms": 500}
    scored = [(round(option_value(state, pid, option), 3), -index, option)
              for index, option in enumerate(options)]
    best = max(scored, key=lambda item: (item[0], item[1]))
    option = best[2]
    return {"type": "plot_route", "box": option["box"], "turn_delta": option["turn_delta"],
            "path": list(option["path"]), "delay_ms": 900}


def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
    if state.get("game_over") or bot_id not in state.get("players", {}):
        return None
    legal = GetOnBoardGame.get_legal_actions(state, bot_id)
    if "choose_start" in legal:
        return _bot_start(state, bot_id)
    if "plot_route" in legal:
        return _bot_route(state, bot_id)
    if "skip_route" in legal:
        return {"type": "skip_route", "delay_ms": 500}
    if "next_round" in legal:
        return {"type": "next_round", "delay_ms": 600}
    if "confirm_end" in legal:
        return {"type": "confirm_end", "delay_ms": 400}
    return None


# ---------------------------------------------------------------- views
def _player_public(state: Dict, pid: str, reveal_personal: bool) -> Dict:
    player = state["players"][pid]
    score = score_player(player)
    return {
        "player_id": pid,
        "name": state["player_meta"][pid].get("name", pid),
        "seat": state["player_meta"][pid].get("seat", 0),
        "is_bot": bool(state["player_meta"][pid].get("is_bot")),
        "color": player["color"],
        "sheet": player["sheet"],
        "pos": player["pos"],
        "visited": list(player["visited"]),
        "eliminated": player["eliminated"],
        "start_ticket": player["start_ticket"],
        "markers": player["markers"],
        "turn_boxes": player["turn_boxes"],
        "jam": player["jam"],
        "seniors": player["seniors"],
        "students": player["students"],
        "universities": player["universities"],
        "yellow_star": player["yellow_star"],
        "tourist_rows": copy.deepcopy(player["tourist_rows"]),
        "tourist_star": dict(player["tourist_star"]),
        "places": dict(player["places"]),
        "business_rows": copy.deepcopy(player["business_rows"]),
        "purple_star": player["purple_star"],
        "common_points": dict(player["common_points"]),
        "boxes_used": list(player["boxes_used"]),
        "personal": list(player["personal"]) if reveal_personal else None,
        "live_score": score["total"],
        "score": score,
    }


def _map_view() -> Dict:
    return {
        "id": _DATA["map"]["id"],
        "cols": _DATA["map"]["cols"],
        "rows": _DATA["map"]["rows"],
        "nodes": [
            {key: node[key] for key in ("id", "row", "col", "kind", "subtype", "letter", "start", "name", "star")
             if key in node}
            for node in _DATA["map"]["nodes"]
        ],
        "edges": [{"a": edge["a"], "b": edge["b"], "black": edge["black"]} for edge in _DATA["map"]["edges"]],
    }


def _box_options(state: Dict, pid: str) -> List[Dict]:
    player = state["players"][pid]
    boxes_left = TURN_BOX_LIMIT - player["turn_boxes"]
    options = []
    for box in _legal_boxes(player, state.get("current_ticket")):
        code = SHEETS[player["sheet"]][str(box)]
        shape = SHAPES[code]
        fallback = boxes_left == 0 and not _shape_possible(player["pos"], shape["markers"], shape["turns"])
        options.append({"box": box, "shape": code, **shape, "fallback": fallback})
    return options


class GetOnBoardGame:
    game_id = "get_on_board"
    SERVER_HOOKS = GameServerHooks(
        # Personal objective cards are secret; a save would expose them.
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Get on Board game is still active. Reconnect to the existing room.",
        room_load_message="This Get on Board game is still active. Reconnect to the existing room.",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not MIN_PLAYERS <= len(players) <= MAX_PLAYERS:
            raise ValueError("Get on Board requires 1 to 5 players")
        config = config or {}
        if not isinstance(config, dict) or set(config) - {"open_objectives"}:
            raise ValueError("Invalid Get on Board configuration")
        open_objectives = bool(config.get("open_objectives", False))
        ordered = sorted(players, key=lambda player: (player.get("seat", 0), player.get("player_id", "")))
        if len({player["player_id"] for player in ordered}) != len(ordered):
            raise ValueError("Player IDs must be unique")
        sheets = list(SHEET_IDS)
        random.shuffle(sheets)
        personals = [list(card) for card in PERSONAL_OBJECTIVES]
        random.shuffle(personals)
        pool = [1, 2, 3, 4, 5, 6]
        random.shuffle(pool)
        state = {
            "game_id": GetOnBoardGame.game_id,
            "version": 1,
            "config": {"open_objectives": open_objectives},
            "phase": "setup",
            "round": 0,
            "turn_order": [player["player_id"] for player in ordered],
            "player_meta": {player["player_id"]: copy.deepcopy(player) for player in ordered},
            "players": {},
            "inspector": ordered[0]["player_id"],
            "current_turn": None,
            "round_queue": [],
            "acted": [],
            "ready": [],
            "deck": [],
            "discard": [],
            "current_ticket": None,
            "common": [],
            "board": {"edges": {}},
            "round_summary": None,
            "scores": None,
            "winner_ids": [],
            "log": [],
            "game_over": False,
        }
        for index, meta in enumerate(ordered):
            if len(pool) < 2:
                pool = [1, 2, 3, 4, 5, 6]
                random.shuffle(pool)
            tickets = [pool.pop(), pool.pop()]
            state["players"][meta["player_id"]] = _new_player(
                sheets[index % len(sheets)], index, personals[index % len(personals)], tickets)
        state["common"] = [{**copy.deepcopy(card), "blue": False, "claimed": {}}
                           for card in random.sample(COMMON_OBJECTIVES, 2)]
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state.get("players", {}) or state.get("game_over"):
            return []
        phase = state["phase"]
        player = state["players"][player_id]
        if phase == "setup":
            return [] if player["start_ticket"] is not None else ["choose_start"]
        if phase == "plot":
            if player_id != state["current_turn"] or player["eliminated"]:
                return []
            return ["plot_route", "skip_route"] if not route_options(state, player_id) else ["plot_route"]
        if phase == "round_end":
            if player["eliminated"] or player_id in state["ready"]:
                return []
            return ["next_round"]
        if phase == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state.get("players", {}):
            return [], "not a player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        if kind == "choose_start":
            if set(action) != {"type", "ticket"}:
                return [], "invalid action fields"
            return _apply_choose_start(state, player_id, action)
        if kind == "plot_route":
            if set(action) != {"type", "box", "turn_delta", "path"}:
                return [], "invalid action fields"
            if type(action.get("box")) is not int or type(action.get("turn_delta")) is not int:
                return [], "invalid route"
            return _apply_plot_route(state, player_id, action)
        if kind == "skip_route":
            if set(action) != {"type"}:
                return [], "invalid action fields"
            return _apply_skip_route(state, player_id)
        if kind == "next_round":
            if set(action) != {"type"}:
                return [], "invalid action fields"
            return _apply_next_round(state, player_id)
        if kind == "confirm_end":
            if set(action) != {"type"}:
                return [], "invalid action fields"
            return _apply_confirm_end(state, player_id)
        return [], "unknown action"

    @staticmethod
    def get_public_view(state: Dict, viewer_id: Optional[str]) -> Dict:
        viewer = state["players"].get(viewer_id) if viewer_id else None
        reveal_personal = bool(state["config"].get("open_objectives")) or state["phase"] in ("final_review", "game_over")
        legal = GetOnBoardGame.get_legal_actions(state, viewer_id) if viewer else []
        players = [_player_public(state, pid, reveal_personal) for pid in state["turn_order"]]
        view = {
            "game_id": GetOnBoardGame.game_id,
            "you": viewer_id,
            "config": dict(state["config"]),
            "phase": state["phase"],
            "round": state["round"],
            "total_rounds": TOTAL_ROUNDS,
            "inspector": state["inspector"],
            "current_turn": state["current_turn"],
            "current_ticket": ({"number": state["current_ticket"], "color": TICKET_COLOR[state["current_ticket"]]}
                               if state["current_ticket"] is not None else None),
            "deck_remaining": len(state["deck"]),
            "ready": list(state["ready"]),
            "common": [{"id": item["id"], "kind": item["kind"], "subtype": item["subtype"],
                        "target": item["target"], "blue": item["blue"], "claimed": dict(item["claimed"])}
                       for item in state["common"]],
            "board": {"edges": {eid: list(owners) for eid, owners in state["board"]["edges"].items()}},
            "players": players,
            "map": _map_view(),
            "sheets": SHEETS,
            "shapes": SHAPES,
            "ticket_colors": TICKET_COLORS,
            "scoring": SCORING,
            "legal_actions": legal,
            "round_summary": copy.deepcopy(state["round_summary"]),
            "scores": copy.deepcopy(state["scores"]) if state["phase"] in ("final_review", "game_over") else None,
            "winner_ids": list(state["winner_ids"]),
            "game_over": state["game_over"],
            "log": copy.deepcopy(state["log"][-40:]),
        }
        if viewer:
            view["your"] = {
                "personal": list(viewer["personal"]),
                "setup_tickets": list(viewer["setup_tickets"]),
                "start_ticket": viewer["start_ticket"],
                "sheet": viewer["sheet"],
                "boxes_used": list(viewer["boxes_used"]),
                "turn_boxes_left": TURN_BOX_LIMIT - viewer["turn_boxes"],
                "box_options": _box_options(state, viewer_id) if state["phase"] == "plot" else [],
                "can_skip": "skip_route" in legal,
            }
            if state["phase"] == "plot" and viewer_id == state["current_turn"] and not viewer["eliminated"]:
                view["your"]["hint"] = analyze_routes(state, viewer_id)
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        return bot_move(state, bot_id)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
