"""Moon Adventure (月面探险): a 2-5 player cooperative push-your-luck game.

Spend oxygen cards to roll dice for action points, walk the lunar track, gather
supplies, build oxygen generators (OGS), and get every crew member back to base
before the oxygen runs out.

Setup data lives in assets/moon_adventure/setup.json. One file holds the rules,
the hidden-information views and the bot planner.
"""

import copy
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks

GAME_ID = "moon_adventure"
CATALOG: Dict[str, Any] = json.loads(
    (Path(__file__).parent / "assets/moon_adventure/setup.json").read_text(encoding="utf-8")
)

AREAS: List[Dict[str, Any]] = list(CATALOG["areas"])
ACTION_COSTS: Dict[str, int] = {key: int(value) for key, value in CATALOG["action_costs"].items()}
ROLE_IDS: List[str] = [role["id"] for role in CATALOG["roles"]]
ROLE_BY_ID: Dict[str, Dict[str, Any]] = {role["id"]: role for role in CATALOG["roles"]}
MULTI_ROLES = {role["id"] for role in CATALOG["roles"] if role.get("multiple")}
DIFFICULTIES = ("normal", "expert")
ROLE_MODES = ("draft", "random")
STORM_CARDS = int(CATALOG["storm_cards"])
CONTAINERS = int(CATALOG["containers"])
CARRIER_CONTAINERS = int(CATALOG["carrier_containers"])
START_OXYGEN = int(CATALOG["starting_oxygen_cards"])
OGS_CHIPS = int(CATALOG["ogs_chips"])
ROUTE_PIECES = int(CATALOG["route_pieces"])
COLLECTED_CHIPS = int(CATALOG["collected_chips"])
DICE_FACES: Tuple[int, ...] = tuple(int(face) for face in CATALOG["dice_faces"])
ACTION_TYPES = (
    "choose_role", "robot_move", "consume", "move", "gather", "activate_ogs", "develop_route",
    "share", "abandon", "inspect", "reroll", "end_turn", "draw_oxygen", "stop_replenish",
    "next_round", "confirm_end", "play_again",
)

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "difficulty": {"enum": list(DIFFICULTIES), "default": "normal"},
        "role_mode": {"enum": list(ROLE_MODES), "default": "draft"},
        "seed": {"oneOf": [{"type": "integer"}, {"type": "string", "minLength": 1, "maxLength": 80}]},
    },
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "step": {"type": "integer", "minimum": 0},
        "role": {"enum": ROLE_IDS},
        "direction": {"enum": ["out", "in"]},
        "steps": {"type": "integer", "minimum": 0, "maximum": 2},
        "target": {"type": "integer", "minimum": 0},
        "slot": {"type": "integer", "minimum": 0, "maximum": CARRIER_CONTAINERS},
        "partner": {"type": "string", "maxLength": 64},
        "give": {"type": "array", "maxItems": CARRIER_CONTAINERS,
                 "items": {"type": "integer", "minimum": 0, "maximum": CARRIER_CONTAINERS}},
        "take": {"type": "array", "maxItems": CARRIER_CONTAINERS,
                 "items": {"type": "integer", "minimum": 0, "maximum": CARRIER_CONTAINERS}},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)


def _config(config: Optional[Dict]) -> Dict:
    cfg = dict(config or {})
    if not Draft7Validator(CONFIG_SCHEMA).is_valid(cfg):
        raise ValueError("invalid Moon Adventure configuration")
    cfg.setdefault("difficulty", "normal")
    cfg.setdefault("role_mode", "draft")
    return cfg


def _threshold(difficulty: str, player_count: int) -> int:
    return int(CATALOG["mission"][difficulty][str(player_count)])


# --------------------------------------------------------------------------- #
# Track and container helpers
# --------------------------------------------------------------------------- #

def _new_node(state: Dict, kind: str, **extra: Any) -> Dict:
    node: Dict[str, Any] = {"id": state["node_seq"], "kind": kind, "area": None, "route": False, "broken": False}
    node.update(extra)
    state["node_seq"] += 1
    return node


def _index_of(state: Dict, node_id: Optional[int]) -> Optional[int]:
    for index, node in enumerate(state["track"]):
        if node["id"] == node_id:
            return index
    return None


def _node_by_id(state: Dict, node_id: Optional[int]) -> Optional[Dict]:
    index = _index_of(state, node_id)
    return state["track"][index] if index is not None else None


def _players_on(state: Dict, node_id: int) -> List[str]:
    return [pid for pid in state["order"] if state["players"][pid]["node"] == node_id]


def _empty_slots(player: Dict) -> List[int]:
    return [index for index, item in enumerate(player["containers"]) if item is None]


def _empty_count(player: Dict) -> int:
    return sum(1 for item in player["containers"] if item is None)


def _oxygen_slots(player: Dict) -> List[int]:
    return [index for index, item in enumerate(player["containers"])
            if item is not None and item["kind"] == "oxygen"]


def _supply_slots(player: Dict) -> List[int]:
    return [index for index, item in enumerate(player["containers"])
            if item is not None and item["kind"] == "supply"]


def _supply_count(player: Dict) -> int:
    return len(_supply_slots(player))


def _log(state: Dict, kind: str, player: Optional[str] = None, **data: Any) -> Dict:
    entry: Dict[str, Any] = {"step": state["step"], "kind": kind}
    if player is not None:
        entry["player"] = player
    entry.update(data)
    state["log"].append(entry)
    if len(state["log"]) > 240:
        del state["log"][:-240]
    return entry


def _event(entry: Dict) -> Dict:
    return {"type": f"{GAME_ID}:{entry['kind']}", "payload": entry}


# --------------------------------------------------------------------------- #
# Setup
# --------------------------------------------------------------------------- #

def _set_role(state: Dict, pid: str, role: str) -> None:
    player = state["players"][pid]
    player["role"] = role
    if role == "carrier" and len(player["containers"]) < CARRIER_CONTAINERS:
        player["containers"].extend([None] * (CARRIER_CONTAINERS - len(player["containers"])))
    if role not in MULTI_ROLES and role in state["available_roles"]:
        state["available_roles"].remove(role)


def _assign_random_roles(state: Dict) -> None:
    pool = list(ROLE_IDS)
    random.shuffle(pool)
    for pid in state["order"]:
        _set_role(state, pid, pool.pop())


def _start_game(state: Dict) -> None:
    state["track"] = [_new_node(state, "base")]
    base_id = state["track"][0]["id"]
    for area in AREAS:
        intact = int(area["chips"]) - int(area["broken"])
        chips = [True] * intact + [False] * int(area["broken"])
        random.shuffle(chips)
        for status in chips:
            state["track"].append(_new_node(
                state, "supply", area=int(area["area"]),
                supply=f"s{state['supply_seq']}", intact=status,
            ))
            state["supply_seq"] += 1
    rover_node = _new_node(state, "rover")
    state["track"].append(rover_node)
    state["rover"] = {"node": rover_node["id"], "rider": None}
    engineer = next((pid for pid in state["order"] if state["players"][pid]["role"] == "engineer"), None)
    state["robot"] = {"node": base_id} if engineer else None
    for pid in state["order"]:
        state["players"][pid]["node"] = base_id

    deck: List[Dict[str, Any]] = []
    for value, count in CATALOG["oxygen_deck"].items():
        for _ in range(int(count)):
            deck.append({"kind": "oxygen", "id": f"o{len(deck)}", "value": int(value)})
    random.shuffle(deck)
    for pid in state["order"]:
        player = state["players"][pid]
        for _ in range(START_OXYGEN):
            card = deck.pop()
            player["containers"][_empty_slots(player)[0]] = dict(card)
    state["deck"] = {
        "draw": [],
        "discard": [{"kind": "storm", "id": "storm0"}] + deck,
        "storm_reserve": STORM_CARDS - 1,
    }
    state["phase"] = "play"
    state["round"] = 1
    state["round_seen"] = []
    state["round_log_start"] = len(state["log"])
    state["turn_index"] = 0
    _begin_turn(state)


# --------------------------------------------------------------------------- #
# Turn flow
# --------------------------------------------------------------------------- #

def _next_index(state: Dict, start: int) -> Optional[int]:
    order = state["order"]
    for offset in range(len(order)):
        index = (start + offset) % len(order)
        if not state["players"][order[index]]["returned"]:
            return index
    return None


def _idle_turn() -> Dict:
    return {"stage": "idle", "ap": 0, "dice": [], "dice_count": 0, "bonus": {}, "used": {}}


def _begin_turn(state: Dict) -> None:
    pid = state["order"][state["turn_index"] % len(state["order"])]
    player = state["players"][pid]
    if not _oxygen_slots(player):
        _finish(state, "no_oxygen", player_id=pid)
        return
    state["current"] = pid
    stage = "robot" if player["role"] == "engineer" and state.get("robot") else "oxygen"
    state["turn"] = {"stage": stage, "ap": 0, "dice": [], "dice_count": 0, "bonus": {}, "used": {}}
    _log(state, "turn_start", pid)


def _advance_turn(state: Dict) -> None:
    current = state.get("current")
    if current and current not in state["round_seen"]:
        state["round_seen"].append(current)
    active = [pid for pid in state["order"] if not state["players"][pid]["returned"]]
    if not active:
        _finish(state, "returned")
        return
    if all(pid in state["round_seen"] for pid in active):
        state["phase"] = "round_end"
        state["ready"] = []
        state["round_summary"] = _round_summary(state)
        state["current"] = None
        state["turn"] = _idle_turn()
        return
    index = _next_index(state, state["turn_index"] + 1)
    if index is None:
        _finish(state, "returned")
        return
    state["turn_index"] = index
    _begin_turn(state)


def _resume_round(state: Dict) -> None:
    state["phase"] = "play"
    state["round"] += 1
    state["round_seen"] = []
    state["round_summary"] = None
    state["round_log_start"] = len(state["log"])
    index = _next_index(state, state["turn_index"] + 1)
    if index is None:
        _finish(state, "returned")
        return
    state["turn_index"] = index
    _begin_turn(state)


SUMMARY_KINDS = (
    "gather", "activate_ogs", "develop_route", "abandon", "share", "storm", "replenish",
    "board_rover", "returned", "inspect",
)


def _round_summary(state: Dict) -> Dict:
    entries = state["log"][state["round_log_start"]:]
    per_player: Dict[str, Dict[str, Any]] = {}
    storms = 0
    for entry in entries:
        pid = entry.get("player")
        kind = entry["kind"]
        if kind == "storm":
            storms += 1
        if pid is None or kind not in SUMMARY_KINDS:
            continue
        bucket = per_player.setdefault(pid, {
            "player_id": pid, "gathered": 0, "ogs": 0, "routes": 0,
            "replenished": 0, "storms": 0, "returned": False, "entries": [],
        })
        bucket["entries"].append(entry)
        if kind == "gather":
            bucket["gathered"] += 1
        elif kind == "activate_ogs":
            bucket["ogs"] += 1
        elif kind == "develop_route":
            bucket["routes"] += 1
        elif kind == "replenish":
            bucket["replenished"] += 1
        elif kind == "storm":
            bucket["storms"] += 1
        elif kind == "returned":
            bucket["returned"] = True
    return {
        "round": state["round"],
        "storms": storms,
        "players": [per_player[pid] for pid in state["order"] if pid in per_player],
    }


def _finish(state: Dict, reason: str, player_id: Optional[str] = None) -> None:
    players = state["players"]
    intact_total = 0
    breakdown = []
    for pid in state["order"]:
        player = players[pid]
        supplies = [item for item in player["containers"] if item and item["kind"] == "supply"]
        intact = sum(1 for item in supplies if item["intact"])
        intact_total += intact
        breakdown.append({
            "player_id": pid, "name": player["name"], "role": player["role"],
            "returned": player["returned"], "supplies": len(supplies),
            "intact": intact, "broken": len(supplies) - intact,
            "oxygen_left": len(_oxygen_slots(player)),
        })
    if reason == "returned":
        outcome = "success" if intact_total >= state["threshold"] else "rescue"
    else:
        outcome = "failure"
    state["result"] = {
        "outcome": outcome, "reason": reason, "failed_player": player_id,
        "intact_total": intact_total, "threshold": state["threshold"],
        "difficulty": state["config"]["difficulty"], "round": state["round"],
        "players": breakdown,
    }
    state["game_over"] = True
    state["phase"] = "game_over"
    state["current"] = None
    state["turn"] = _idle_turn()
    state["confirmed"] = [pid for pid in state["order"] if players[pid]["is_bot"]]
    _log(state, "game_over", outcome=outcome, reason=reason, intact_total=intact_total)


def _set_dice(state: Dict, pid: str, dice: List[int]) -> None:
    turn = state["turn"]
    player = state["players"][pid]
    turn["dice"] = list(dice)
    total = sum(dice)
    bonus: Dict[str, int] = {}
    if player["role"] == "mood_maker" and len(set(dice)) == 1:
        bonus["mood_maker"] = 3
        total += 3
    node = _node_by_id(state, player["node"])
    if player["role"] == "athlete" and node and node["kind"] == "ogs" and not node["broken"]:
        bonus["athlete"] = 2
        total += 2
    turn["bonus"] = bonus
    turn["ap"] = total


def _action_cost(state: Dict, pid: str, kind: str) -> int:
    role = state["players"][pid]["role"]
    used = state["turn"].get("used", {})
    if kind == "gather" and role == "veteran":
        return 2
    if kind == "activate_ogs" and role == "mechanic" and not used.get("mechanic"):
        return 1
    if kind == "develop_route" and role == "inventor" and not used.get("inventor"):
        return 1
    if kind == "share" and role == "flight_surgeon" and not used.get("flight_surgeon"):
        return 0
    return int(ACTION_COSTS.get(kind, 1))


# --------------------------------------------------------------------------- #
# Targets and legality
# --------------------------------------------------------------------------- #

def _landable(state: Dict, node: Dict, pid: str, allow_route: bool = False) -> bool:
    if node["kind"] == "base":
        return True
    if node["route"] and not allow_route:
        return False
    if state["robot"] and state["robot"]["node"] == node["id"]:
        return False
    if any(other != pid for other in _players_on(state, node["id"])):
        return False
    return True


def _move_targets(state: Dict, pid: str) -> List[int]:
    player = state["players"][pid]
    track = state["track"]
    index = _index_of(state, player["node"])
    if index is None:
        return []
    targets: List[int] = []
    riding = state["rover"]["rider"] == pid
    inventor = player["role"] == "inventor"
    for direction in (1, -1):
        found = 0
        i = index + direction
        while 0 <= i < len(track):
            node = track[i]
            if _landable(state, node, pid):
                if node["id"] not in targets:
                    targets.append(node["id"])
                found += 1
                if not riding:
                    break
                if found >= 2:
                    break
            elif inventor and node["route"] and _landable(state, node, pid, allow_route=True):
                # The inventor may stop on a route chip as well as jump over it.
                if node["id"] not in targets:
                    targets.append(node["id"])
            i += direction
    return targets


def _gather_targets(state: Dict, pid: str) -> List[int]:
    track = state["track"]
    index = _index_of(state, state["players"][pid]["node"])
    if index is None:
        return []
    out: List[int] = []
    for direction in (1, -1):
        j = index + direction
        if not 0 <= j < len(track):
            continue
        node = track[j]
        if node["kind"] != "supply" or node["route"]:
            continue
        if state["robot"] and state["robot"]["node"] == node["id"]:
            continue
        if state["rover"]["node"] == node["id"] and state["rover"]["rider"] is not None:
            continue
        if any(other != pid for other in _players_on(state, node["id"])):
            continue
        out.append(node["id"])
    return out


def _route_targets(state: Dict, pid: str) -> List[int]:
    track = state["track"]
    index = _index_of(state, state["players"][pid]["node"])
    if index is None:
        return []
    out: List[int] = []
    for direction in (1, -1):
        j = index + direction
        if not 0 <= j < len(track):
            continue
        node = track[j]
        if node["kind"] not in ("supply", "moon") or node["route"]:
            continue
        if state["robot"] and state["robot"]["node"] == node["id"]:
            continue
        if state["rover"]["node"] == node["id"] and state["rover"]["rider"] is not None:
            continue
        if any(other != pid for other in _players_on(state, node["id"])):
            continue
        out.append(node["id"])
    return out


def _interactable(state: Dict, node: Dict, pid: str) -> bool:
    if node["kind"] == "base":
        return True
    if node["route"]:
        return False
    if state["robot"] and state["robot"]["node"] == node["id"]:
        return False
    if any(other != pid for other in _players_on(state, node["id"])):
        return False
    return True


def _insert_targets(state: Dict, pid: str) -> List[Tuple[int, int]]:
    track = state["track"]
    index = _index_of(state, state["players"][pid]["node"])
    if index is None:
        return []
    found: List[Tuple[int, int]] = []
    for direction in (1, -1):
        i = index + direction
        while 0 <= i < len(track):
            if _interactable(state, track[i], pid):
                found.append((direction, i))
                break
            i += direction
    return found


def _insert_index(direction: int, target_index: int) -> int:
    return target_index if direction > 0 else target_index + 1


def _share_partners(state: Dict, pid: str) -> List[str]:
    index = _index_of(state, state["players"][pid]["node"])
    if index is None:
        return []
    out = []
    for other_pid in state["order"]:
        other = state["players"][other_pid]
        if other_pid == pid or other["returned"]:
            continue
        other_index = _index_of(state, other["node"])
        if other_index is not None and abs(other_index - index) <= 1:
            out.append(other_pid)
    return out


def _robot_destination(state: Dict, direction: str, steps: int) -> Optional[int]:
    robot = state.get("robot")
    if not robot:
        return None
    index = _index_of(state, robot["node"])
    if index is None:
        return None
    delta = 1 if direction == "out" else -1
    current = index
    moved = 0
    while moved < steps:
        current += delta
        if not 0 <= current < len(state["track"]):
            return None
        node = state["track"][current]
        if node["kind"] == "rover":
            return None
        if node["route"]:
            continue
        moved += 1
    return state["track"][current]["id"]


def _targets(state: Dict, pid: str) -> Dict[str, List[Any]]:
    result: Dict[str, List[Any]] = {
        "move": [], "gather": [], "activate_ogs": [], "develop_route": [], "abandon": [],
        "share": [], "inspect": [], "abandon_slots": [],
    }
    if state["phase"] != "play" or state["current"] != pid or state["turn"]["stage"] != "actions":
        return result
    player = state["players"][pid]
    ap = state["turn"]["ap"]
    used = state["turn"]["used"]
    track = state["track"]
    if ap >= 1:
        result["move"] = _move_targets(state, pid)
    if ap >= _action_cost(state, pid, "gather") and _empty_count(player) > 0:
        result["gather"] = _gather_targets(state, pid)
    insert_ids = [track[index]["id"] for _, index in _insert_targets(state, pid)]
    if ap >= _action_cost(state, pid, "activate_ogs") and state["supply_left"]["ogs"] > 0:
        result["activate_ogs"] = insert_ids
    if ap >= _action_cost(state, pid, "develop_route") and state["supply_left"]["route"] > 0:
        result["develop_route"] = _route_targets(state, pid)
    result["abandon_slots"] = _supply_slots(player)
    if ap >= _action_cost(state, pid, "abandon") and result["abandon_slots"]:
        result["abandon"] = insert_ids
    if ap >= _action_cost(state, pid, "share"):
        result["share"] = _share_partners(state, pid)
    if ap >= 1 and player["role"] == "inspector" and not used.get("inspect"):
        result["inspect"] = [slot for slot in _supply_slots(player)
                             if not player["containers"][slot].get("known")]
    return result


# --------------------------------------------------------------------------- #
# Deck handling
# --------------------------------------------------------------------------- #

def _ensure_draw_pile(state: Dict) -> None:
    deck = state["deck"]
    if deck["draw"]:
        return
    if deck["discard"]:
        cards = list(deck["discard"])
        deck["discard"] = []
        random.shuffle(cards)
        deck["draw"] = cards
    if deck["storm_reserve"] > 0:
        deck["storm_reserve"] -= 1
        deck["discard"].append({"kind": "storm", "id": f"storm{STORM_CARDS - deck['storm_reserve']}"})
    _log(state, "reshuffle", draw=len(deck["draw"]), storm_reserve=deck["storm_reserve"])


def _storm_chance(state: Dict) -> Optional[float]:
    deck = state["deck"]
    if not deck["draw"]:
        return None
    total_storm = STORM_CARDS - deck["storm_reserve"]
    in_discard = sum(1 for card in deck["discard"] if card["kind"] == "storm")
    in_draw = max(0, total_storm - in_discard)
    return min(1.0, in_draw / len(deck["draw"]))


def _end_turn(state: Dict) -> None:
    pid = state["current"]
    player = state["players"][pid]
    node = _node_by_id(state, player["node"])
    if node and node["kind"] == "ogs" and not node["broken"] and _empty_count(player) > 0:
        _ensure_draw_pile(state)
        if state["deck"]["draw"]:
            state["turn"]["stage"] = "replenish"
            return
    _log(state, "end_turn", pid)
    _advance_turn(state)


def _drop_empty_rover_node(state: Dict) -> None:
    occupied = {player["node"] for player in state["players"].values()}
    rover_node = state["rover"]["node"]
    state["track"] = [
        node for node in state["track"]
        if not (node["kind"] == "rover" and node["id"] not in occupied and node["id"] != rover_node)
    ]


# --------------------------------------------------------------------------- #
# Action handlers
# --------------------------------------------------------------------------- #

def _do_choose_role(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    role = action.get("role")
    if role not in ROLE_IDS or role not in state["available_roles"]:
        return [], "that role is not available"
    _set_role(state, pid, role)
    entry = _log(state, "role_chosen", pid, role=role)
    if all(state["players"][other]["role"] for other in state["order"]):
        _start_game(state)
    return [_event(entry)], None


def _do_robot_move(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    steps = int(action.get("steps", 0))
    direction = action.get("direction", "out")
    destination = _robot_destination(state, direction, steps)
    if destination is None:
        return [], "the robot cannot move that far"
    state["robot"]["node"] = destination
    state["turn"]["stage"] = "oxygen"
    return [_event(_log(state, "robot_move", pid, steps=steps, direction=direction, node=destination))], None


def _do_consume(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    slot = action.get("slot")
    player = state["players"][pid]
    if not isinstance(slot, int) or not 0 <= slot < len(player["containers"]):
        return [], "choose an oxygen card"
    card = player["containers"][slot]
    if card is None or card["kind"] != "oxygen":
        return [], "choose an oxygen card"
    player["containers"][slot] = None
    state["deck"]["discard"].append(dict(card))
    state["turn"]["dice_count"] = int(card["value"])
    _set_dice(state, pid, [random.choice(DICE_FACES) for _ in range(int(card["value"]))])
    state["turn"]["stage"] = "actions"
    entry = _log(state, "roll", pid, value=int(card["value"]), dice=list(state["turn"]["dice"]),
                 ap=state["turn"]["ap"], bonus=dict(state["turn"]["bonus"]))
    return [_event(entry)], None


def _do_reroll(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    turn = state["turn"]
    if state["players"][pid]["role"] != "rookie" or turn["used"].get("reroll"):
        return [], "you cannot reroll now"
    turn["used"]["reroll"] = True
    _set_dice(state, pid, [random.choice(DICE_FACES) for _ in range(turn["dice_count"])])
    entry = _log(state, "reroll", pid, dice=list(turn["dice"]), ap=turn["ap"], bonus=dict(turn["bonus"]))
    return [_event(entry)], None


def _do_move(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    target = action.get("target")
    if target not in _move_targets(state, pid):
        return [], "you cannot move there"
    player = state["players"][pid]
    turn = state["turn"]
    turn["ap"] -= 1
    riding = state["rover"]["rider"] == pid
    player["node"] = target
    events = []
    if riding:
        state["rover"]["node"] = target
        _drop_empty_rover_node(state)
    node = _node_by_id(state, target)
    if node and node["kind"] == "rover" and state["rover"]["rider"] is None and state["rover"]["node"] == target:
        state["rover"]["rider"] = pid
        turn["ap"] = 0
        events.append(_event(_log(state, "board_rover", pid, node=target)))
        _log(state, "end_turn", pid)
        _advance_turn(state)
        return events, None
    if node and node["kind"] == "base":
        player["returned"] = True
        turn["ap"] = 0
        events.append(_event(_log(state, "returned", pid, node=target)))
        _log(state, "end_turn", pid)
        _advance_turn(state)
        return events, None
    events.append(_event(_log(state, "move", pid, node=target)))
    return events, None


def _do_gather(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    target = action.get("target")
    if target not in _gather_targets(state, pid):
        return [], "choose an adjacent supply chip"
    player = state["players"][pid]
    if _empty_count(player) <= 0:
        return [], "your containers are full"
    cost = _action_cost(state, pid, "gather")
    node = _node_by_id(state, target)
    area = node["area"]
    slot = _empty_slots(player)[0]
    player["containers"][slot] = {
        "kind": "supply", "id": node["supply"], "area": area,
        "intact": bool(node["intact"]), "known": False,
    }
    node.clear()
    node.update({"id": target, "kind": "moon", "area": None, "route": False, "broken": False})
    state["supply_left"]["collected"] = max(0, state["supply_left"]["collected"] - 1)
    state["turn"]["ap"] -= cost
    entry = _log(state, "gather", pid, node=target, area=area, slot=slot, cost=cost)
    return [_event(entry)], None


def _do_activate_ogs(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    target = action.get("target")
    if state["supply_left"]["ogs"] <= 0:
        return [], "no OGS chips left"
    choice = next(((direction, index) for direction, index in _insert_targets(state, pid)
                   if state["track"][index]["id"] == target), None)
    if choice is None:
        return [], "place the OGS next to an adjacent chip"
    cost = _action_cost(state, pid, "activate_ogs")
    node = _new_node(state, "ogs")
    state["track"].insert(_insert_index(*choice), node)
    state["supply_left"]["ogs"] -= 1
    state["turn"]["ap"] -= cost
    if state["players"][pid]["role"] == "mechanic" and cost == 1:
        state["turn"]["used"]["mechanic"] = True
    entry = _log(state, "activate_ogs", pid, node=node["id"], target=target, cost=cost)
    return [_event(entry)], None


def _do_develop_route(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    target = action.get("target")
    if state["supply_left"]["route"] <= 0:
        return [], "no route pieces left"
    if target not in _route_targets(state, pid):
        return [], "place a route piece on an adjacent chip"
    cost = _action_cost(state, pid, "develop_route")
    node = _node_by_id(state, target)
    node["route"] = True
    state["supply_left"]["route"] -= 1
    state["turn"]["ap"] -= cost
    if state["players"][pid]["role"] == "inventor" and cost == 1:
        state["turn"]["used"]["inventor"] = True
    entry = _log(state, "develop_route", pid, node=target, cost=cost)
    return [_event(entry)], None


def _do_abandon(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    slot = action.get("slot")
    target = action.get("target")
    player = state["players"][pid]
    if not isinstance(slot, int) or slot not in _supply_slots(player):
        return [], "choose one of your supply chips"
    choice = next(((direction, index) for direction, index in _insert_targets(state, pid)
                   if state["track"][index]["id"] == target), None)
    if choice is None:
        return [], "place the supply chip next to an adjacent chip"
    item = player["containers"][slot]
    player["containers"][slot] = None
    node = _new_node(state, "supply", area=item["area"], supply=item["id"], intact=bool(item["intact"]))
    state["track"].insert(_insert_index(*choice), node)
    state["turn"]["ap"] -= _action_cost(state, pid, "abandon")
    entry = _log(state, "abandon", pid, node=node["id"], area=item["area"], slot=slot, target=target)
    return [_event(entry)], None


def _do_share(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    partner_id = action.get("partner")
    if partner_id not in _share_partners(state, pid):
        return [], "choose an adjacent crew member"
    give = [int(slot) for slot in (action.get("give") or [])]
    take = [int(slot) for slot in (action.get("take") or [])]
    if not give and not take:
        return [], "choose something to give or take"
    me = state["players"][pid]
    partner = state["players"][partner_id]
    if len(set(give)) != len(give) or len(set(take)) != len(take):
        return [], "each container can be traded only once"
    for slot in give:
        if not 0 <= slot < len(me["containers"]) or me["containers"][slot] is None:
            return [], "choose your own items to give"
    for slot in take:
        if not 0 <= slot < len(partner["containers"]) or partner["containers"][slot] is None:
            return [], "choose their items to take"
    given = [me["containers"][slot] for slot in give]
    taken = [partner["containers"][slot] for slot in take]
    if len(taken) > _empty_count(me) + len(give):
        return [], "you do not have room for that"
    if len(given) > _empty_count(partner) + len(take):
        return [], "they do not have room for that"
    for slot in give:
        me["containers"][slot] = None
    for slot in take:
        partner["containers"][slot] = None
    for item in taken:
        me["containers"][_empty_slots(me)[0]] = item
    for item in given:
        partner["containers"][_empty_slots(partner)[0]] = item
    cost = _action_cost(state, pid, "share")
    state["turn"]["ap"] -= cost
    if me["role"] == "flight_surgeon" and cost == 0:
        state["turn"]["used"]["flight_surgeon"] = True
    entry = _log(state, "share", pid, partner=partner_id, given=len(give), taken=len(take), cost=cost)
    return [_event(entry)], None


def _do_inspect(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    slot = action.get("slot")
    player = state["players"][pid]
    if player["role"] != "inspector" or state["turn"]["used"].get("inspect"):
        return [], "you cannot inspect now"
    if not isinstance(slot, int) or slot not in _supply_slots(player):
        return [], "choose one of your supply chips"
    item = player["containers"][slot]
    if item.get("known"):
        return [], "you already checked that chip"
    item["known"] = True
    state["turn"]["ap"] -= 1
    state["turn"]["used"]["inspect"] = True
    return [_event(_log(state, "inspect", pid, slot=slot))], None


def _do_end_turn(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    _end_turn(state)
    return [], None


def _do_draw_oxygen(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    player = state["players"][pid]
    deck = state["deck"]
    if _empty_count(player) <= 0:
        return [], "your containers are full"
    # The draw pile is only reshuffled once, when the replenish step begins.
    if not deck["draw"]:
        _log(state, "end_turn", pid)
        _advance_turn(state)
        return [], None
    card = deck["draw"].pop()
    if card["kind"] == "storm":
        node = _node_by_id(state, player["node"])
        if node is not None:
            node["broken"] = True
        deck["discard"].append(card)
        entry = _log(state, "storm", pid, node=player["node"])
        _log(state, "end_turn", pid)
        _advance_turn(state)
        return [_event(entry)], None
    slot = _empty_slots(player)[0]
    player["containers"][slot] = dict(card)
    entry = _log(state, "replenish", pid, value=int(card["value"]), slot=slot)
    if _empty_count(player) <= 0:
        _log(state, "end_turn", pid)
        _advance_turn(state)
    return [_event(entry)], None


def _do_stop_replenish(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    _log(state, "end_turn", pid)
    _advance_turn(state)
    return [], None


def _do_next_round(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    if pid not in state["ready"]:
        state["ready"].append(pid)
    if all(other in state["ready"] for other in state["order"]):
        _resume_round(state)
    return [], None


def _do_confirm_end(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    if pid not in state["confirmed"]:
        state["confirmed"].append(pid)
    return [_event(_log(state, "confirm_end", pid))], None


def _do_play_again(state: Dict, pid: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    if any(other not in state["confirmed"] for other in state["order"]):
        return [], "everyone must confirm the results first"
    players_meta = [
        {"player_id": other, "name": state["players"][other]["name"],
         "seat": state["players"][other]["seat"], "is_bot": state["players"][other]["is_bot"]}
        for other in state["order"]
    ]
    fresh = MoonAdventureGame.init_game(state["config"], players_meta)
    step = state["step"]
    state.clear()
    state.update(fresh)
    state["step"] = step
    return [], None


HANDLERS = {
    "choose_role": _do_choose_role,
    "robot_move": _do_robot_move,
    "consume": _do_consume,
    "reroll": _do_reroll,
    "move": _do_move,
    "gather": _do_gather,
    "activate_ogs": _do_activate_ogs,
    "develop_route": _do_develop_route,
    "abandon": _do_abandon,
    "share": _do_share,
    "inspect": _do_inspect,
    "end_turn": _do_end_turn,
    "draw_oxygen": _do_draw_oxygen,
    "stop_replenish": _do_stop_replenish,
    "next_round": _do_next_round,
    "confirm_end": _do_confirm_end,
    "play_again": _do_play_again,
}


# --------------------------------------------------------------------------- #
# Bot planner
# --------------------------------------------------------------------------- #

# Bot safety budget: how many standard deviations below the dice mean it plans
# for, and the cushion kept for the walk home (the track can lengthen and
# teammates can block a node).
BUDGET_SD = 1.6
BUDGET_MARGIN = 4
OPTIMISTIC_BUDGET = True
# How strongly the bot prefers farther areas (fewer broken supplies) over a short walk.
AREA_BONUS = 1.0
# Extra expected intact supplies the crew aims for before heading home.
GOAL_BUFFER = 0.5

BOT_ROLE_ORDER = (
    "veteran", "carrier", "mechanic", "engineer", "inventor", "mood_maker",
    "athlete", "flight_surgeon", "inspector", "rookie", "tourist",
)


def _bot_role(state: Dict) -> str:
    available = state["available_roles"]
    for role in BOT_ROLE_ORDER:
        if role in available:
            return role
    return "tourist"


def _bot_robot(state: Dict, pid: str) -> Dict:
    step = state["step"]
    robot = state["robot"]
    robot_index = _index_of(state, robot["node"])
    my_index = _index_of(state, state["players"][pid]["node"])
    node = _node_by_id(state, robot["node"])
    if (robot_index is not None and my_index is not None and node is not None
            and node["kind"] == "supply" and abs(robot_index - my_index) <= 1
            and _empty_count(state["players"][pid]) > 0):
        direction = "out" if robot_index >= my_index else "in"
        if _robot_destination(state, direction, 1) is not None:
            return {"type": "robot_move", "step": step, "direction": direction, "steps": 1}
    return {"type": "robot_move", "step": step, "direction": "out", "steps": 0}


def _near_active_ogs(state: Dict, index: int, span: int) -> bool:
    low = max(0, index - span)
    high = min(len(state["track"]), index + span + 1)
    return any(node["kind"] == "ogs" and not node["broken"] for node in state["track"][low:high])


def _nearest_ogs(state: Dict, index: int, landable_for: Optional[str] = None) -> Optional[int]:
    best = None
    for i, node in enumerate(state["track"]):
        if node["kind"] != "ogs" or node["broken"]:
            continue
        if landable_for is not None and not _landable(state, node, landable_for):
            continue
        if best is None or abs(i - index) < abs(best - index):
            best = i
    return best


def _area_ratio(area: int) -> float:
    for entry in AREAS:
        if int(entry["area"]) == area:
            return (int(entry["chips"]) - int(entry["broken"])) / int(entry["chips"])
    return 0.5


def _expected_intact(state: Dict) -> float:
    total = 0.0
    for player in state["players"].values():
        for item in player["containers"]:
            if item is not None and item["kind"] == "supply":
                total += _area_ratio(int(item["area"]))
    return total


def _open_supply_indices(state: Dict, pid: str) -> List[int]:
    out = []
    for i, node in enumerate(state["track"]):
        if node["kind"] != "supply" or node["route"]:
            continue
        if state["robot"] and state["robot"]["node"] == node["id"]:
            continue
        if state["rover"]["node"] == node["id"] and state["rover"]["rider"] is not None:
            continue
        if any(other != pid for other in _players_on(state, node["id"])):
            continue
        out.append(i)
    return out


def _turn_log(state: Dict, pid: str) -> List[Dict]:
    """This crew member's own log entries since the current turn began."""
    entries = []
    for entry in reversed(state["log"]):
        if entry.get("player") != pid:
            continue
        if entry["kind"] in ("roll", "turn_start", "robot_move"):
            break
        entries.append(entry)
    return entries


def _moves_home(state: Dict, pid: str, node_id: Optional[int] = None) -> int:
    """Move actions needed to walk back to base from a node."""
    current = node_id if node_id is not None else state["players"][pid]["node"]
    moves = 0
    for _ in range(len(state["track"]) + 1):
        node = _node_by_id(state, current)
        if node is None or node["kind"] == "base":
            break
        index = _index_of(state, current) or 0
        j = index - 1
        while j >= 0 and not _landable(state, state["track"][j], pid):
            j -= 1
        if j < 0:
            break
        current = state["track"][j]["id"]
        moves += 1
    if state["rover"]["rider"] == pid:
        return (moves + 1) // 2
    return moves


def _bot_consume(state: Dict, pid: str) -> Dict:
    player = state["players"][pid]
    slots = _oxygen_slots(player)
    three = [slot for slot in slots if player["containers"][slot]["value"] == 3]
    two = [slot for slot in slots if player["containers"][slot]["value"] == 2]
    index = _index_of(state, player["node"]) or 0
    want_big = len(slots) >= 2 and index > 2 and not _near_active_ogs(state, index, 2)
    chosen = three[0] if (three and (want_big or not two)) else two[0]
    return {"type": "consume", "step": state["step"], "slot": chosen}


def _refill_risk(state: Dict) -> float:
    """Chance that the next oxygen draw is a magnetic storm card."""
    deck = state["deck"]
    if deck["draw"]:
        chance = _storm_chance(state)
        return chance if chance is not None else 1.0
    if deck["discard"]:
        storms = sum(1 for card in deck["discard"] if card["kind"] == "storm")
        return storms / len(deck["discard"])
    return 1.0


def _refill_gate(state: Dict) -> bool:
    """True when refilling now is unlikely to break the generator."""
    deck = state["deck"]
    limit = 0.12 if len(state["order"]) >= 4 else 0.25
    if deck["draw"]:
        chance = _storm_chance(state)
        return chance is not None and chance <= limit and len(deck["draw"]) >= 2
    if not deck["discard"]:
        return False
    oxygen = sum(1 for card in deck["discard"] if card["kind"] == "oxygen")
    storms = sum(1 for card in deck["discard"] if card["kind"] == "storm")
    if oxygen < 3:
        return False
    return storms / len(deck["discard"]) <= limit


def _bot_replenish(state: Dict, pid: str) -> Dict:
    step = state["step"]
    player = state["players"][pid]
    stop = {"type": "stop_replenish", "step": step}
    if _empty_count(player) <= 0:
        return stop
    oxygen = len(_oxygen_slots(player))
    if oxygen <= 1:
        return {"type": "draw_oxygen", "step": step}
    if oxygen >= 3:
        return stop
    if _refill_risk(state) <= 0.12:
        return {"type": "draw_oxygen", "step": step}
    return stop


def _move_toward(state: Dict, targets: Dict, goal_index: int, avoid: Tuple[int, ...] = ()) -> Optional[int]:
    moves = [node_id for node_id in targets["move"] if node_id not in avoid]
    if not moves:
        moves = list(targets["move"])
    best = None
    for node_id in moves:
        distance = abs((_index_of(state, node_id) or 0) - goal_index)
        if best is None or distance < best[0]:
            best = (distance, node_id)
    return best[1] if best else None


def _bot_action(state: Dict, pid: str) -> Dict:
    step = state["step"]
    player = state["players"][pid]
    turn = state["turn"]
    ap = turn["ap"]
    used = turn["used"]
    role = player["role"]
    track = state["track"]
    index = _index_of(state, player["node"]) or 0
    targets = _targets(state, pid)
    oxygen = len(_oxygen_slots(player))
    empty = _empty_count(player)
    riding = state["rover"]["rider"] == pid
    base_id = track[0]["id"]
    end_turn = {"type": "end_turn", "step": step}
    turn_log = _turn_log(state, pid)
    visited = tuple(entry["node"] for entry in turn_log if entry["kind"] == "move" and "node" in entry)
    shared_this_turn = any(entry["kind"] == "share" for entry in turn_log)

    if role == "rookie" and not used.get("reroll") and turn["dice"] and ap <= 3:
        return {"type": "reroll", "step": step}

    if riding:
        moves = [node_id for node_id in targets["move"] if (_index_of(state, node_id) or 0) < index]
        if moves:
            return {"type": "move", "step": step, "target": min(moves, key=lambda node_id: _index_of(state, node_id))}
        return end_turn

    node = _node_by_id(state, player["node"])
    on_active_ogs = bool(node and node["kind"] == "ogs" and not node["broken"])
    gather_cost = _action_cost(state, pid, "gather")
    ogs_cost = _action_cost(state, pid, "activate_ogs")
    free_ogs = _nearest_ogs(state, index, landable_for=pid)
    any_ogs = _nearest_ogs(state, index)
    ogs_left = state["supply_left"]["ogs"]
    capacity_left = empty + max(0, oxygen - 1)

    # What the held oxygen cards should still roll. A safe refill in reach lets the
    # crew plan on the dice mean, otherwise assume the worst roll so nobody is
    # stranded. The track can also get longer when a crew mate inserts a chip.
    dice_left = sum(item["value"] for item in player["containers"]
                    if item is not None and item["kind"] == "oxygen")
    optimistic = OPTIMISTIC_BUDGET and len(state["order"]) < 4
    if optimistic and _refill_gate(state):
        card_budget = 2.0 * dice_left - BUDGET_SD * 0.8165 * (dice_left ** 0.5)
    else:
        card_budget = 1.0 * dice_left
    min_budget = ap + card_budget
    home = _moves_home(state, pid)

    def can_afford(cost: int, moves_home: int) -> bool:
        return min_budget - cost >= moves_home + BUDGET_MARGIN

    def step_toward(goal_index: int) -> Optional[Dict]:
        node_id = _move_toward(state, targets, goal_index, visited)
        if node_id is None:
            return None
        return {"type": "move", "step": step, "target": node_id}

    def place_ogs() -> Optional[Dict]:
        if ogs_left <= 0 or not targets["activate_ogs"] or ap < ogs_cost + 1:
            return None
        toward_base = [node_id for node_id in targets["activate_ogs"]
                       if (_index_of(state, node_id) or 0) < index]
        return {"type": "activate_ogs", "step": step,
                "target": toward_base[0] if toward_base else targets["activate_ogs"][0]}

    def walk_home(finish: bool = True) -> Dict:
        """Spend AP heading for base. Only step onto base when the trip is over."""
        rover_id = state["rover"]["node"]
        if finish and rover_id in targets["move"] and index >= len(track) - 5:
            return {"type": "move", "step": step, "target": rover_id}
        candidates = list(targets["move"])
        if not finish:
            candidates = [node_id for node_id in candidates if node_id != base_id]
        if finish and base_id in candidates and index <= ap:
            return {"type": "move", "step": step, "target": base_id}
        node_id = _move_toward(state, {"move": candidates}, 0, visited)
        if node_id is not None:
            return {"type": "move", "step": step, "target": node_id}
        return end_turn

    def gather_best() -> Dict:
        best = max(targets["gather"], key=lambda node_id: _node_by_id(state, node_id)["area"] or 0)
        return {"type": "gather", "step": step, "target": best}

    def rescue_share() -> Optional[Dict]:
        if shared_this_turn or not targets["share"]:
            return None
        if oxygen == 0 and empty > 0:
            for partner_id in targets["share"]:
                slots = _oxygen_slots(state["players"][partner_id])
                if len(slots) >= 2:
                    return {"type": "share", "step": step, "partner": partner_id, "take": [slots[0]]}
        if oxygen >= 2:
            for partner_id in targets["share"]:
                partner = state["players"][partner_id]
                if partner["returned"] or _oxygen_slots(partner) or _empty_count(partner) <= 0:
                    continue
                return {"type": "share", "step": step, "partner": partner_id, "give": [_oxygen_slots(player)[0]]}
        return None

    def refill() -> Optional[Dict]:
        """Finish this turn on a working OGS, if that can be done with the AP left."""
        if empty <= 0:
            return None
        if on_active_ogs:
            return end_turn
        if free_ogs is not None and abs(free_ogs - index) <= ap:
            move = step_toward(free_ogs)
            if move is not None:
                return move
        return place_ogs()

    # No oxygen card left for the next turn: getting home beats a risky refill.
    if oxygen == 0:
        if empty == 0 and targets["abandon"] and targets["abandon_slots"]:
            slots = sorted(targets["abandon_slots"],
                           key=lambda slot: 0 if player["containers"][slot].get("known")
                           and not player["containers"][slot]["intact"] else 1)
            return {"type": "abandon", "step": step, "slot": slots[0], "target": targets["abandon"][0]}
        if base_id in targets["move"] and index <= ap:
            return {"type": "move", "step": step, "target": base_id}
        share = rescue_share()
        if share is not None:
            return share
        action = refill()
        if action is not None:
            return action
        return step_toward(0) or end_turn

    share = rescue_share()
    if share is not None:
        return share

    open_supplies = _open_supply_indices(state, pid)
    goal = state["threshold"] + GOAL_BUFFER
    carrying_enough = _supply_count(player) >= (4 if role == "carrier" else 3)
    no_generator_left = ogs_left <= 0 and any_ogs is None
    need_more = (_expected_intact(state) < goal and capacity_left > 0 and bool(open_supplies)
                 and not carrying_enough and not no_generator_left)

    if oxygen == 1:
        # Last card: top up only on a safe deck, otherwise head home with it.
        if need_more and _refill_gate(state) and empty > 0:
            action = refill()
            if action is not None:
                return action
        return walk_home()

    if not need_more:
        return walk_home()

    if targets["gather"] and ap >= gather_cost and can_afford(gather_cost, home):
        return gather_best()

    if role == "inspector" and not used.get("inspect") and targets["inspect"] and can_afford(1, home):
        return {"type": "inspect", "step": step, "slot": targets["inspect"][0]}

    if ap >= 1:
        def rank(i: int) -> float:
            return abs(i - index) - AREA_BONUS * (track[i]["area"] or 3)

        supply_index = min(open_supplies, key=rank)
        goal_index = supply_index - 1 if index < supply_index else supply_index + 1
        if goal_index == index:
            others = [i for i in open_supplies if i != supply_index]
            if others:
                supply_index = min(others, key=rank)
                goal_index = supply_index - 1 if index < supply_index else supply_index + 1
        if goal_index != index:
            node_id = _move_toward(state, targets, goal_index, visited)
            if node_id is not None:
                new_index = _index_of(state, node_id) or 0
                new_home = _moves_home(state, pid, node_id)
                if new_index <= index or can_afford(1, new_home):
                    return {"type": "move", "step": step, "target": node_id}
    # Nothing safe left to try this turn: drift back toward base without ending the trip.
    return walk_home(finish=False)


def _bot_choose(state: Dict, bot_id: str) -> Optional[Dict]:
    if state["game_over"]:
        return None
    phase = state["phase"]
    step = state["step"]
    if phase == "roles":
        return {"type": "choose_role", "step": step, "role": _bot_role(state)}
    if phase == "round_end":
        return {"type": "next_round", "step": step}
    if state["current"] != bot_id:
        return None
    stage = state["turn"]["stage"]
    if stage == "robot":
        return _bot_robot(state, bot_id)
    if stage == "oxygen":
        return _bot_consume(state, bot_id)
    if stage == "replenish":
        return _bot_replenish(state, bot_id)
    if stage == "actions":
        return _bot_action(state, bot_id)
    return None


# --------------------------------------------------------------------------- #
# Public view
# --------------------------------------------------------------------------- #

def _role_catalog(state: Dict) -> List[Dict[str, Any]]:
    return [{
        "id": role["id"], "name": role["name"], "text": role["text"],
        "multiple": bool(role.get("multiple")), "available": role["id"] in state["available_roles"],
    } for role in CATALOG["roles"]]


def _robot_options(state: Dict) -> List[Dict[str, Any]]:
    options = []
    if not state.get("robot"):
        return options
    for direction in ("out", "in"):
        for steps in (0, 1, 2):
            destination = _robot_destination(state, direction, steps)
            if destination is not None:
                options.append({"direction": direction, "steps": steps, "node": destination})
    return options


class MoonAdventureGame:
    game_id = GAME_ID
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        # Hidden supply states and the oxygen deck order must not leak through
        # an exported or reloaded save while a mission is unfinished.
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 5
    supported_player_counts = (2, 3, 4, 5)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        cfg = _config(config)
        ordered = sorted(players, key=lambda player: player.get("seat", 0))
        ids = [player["player_id"] for player in ordered]
        if not MoonAdventureGame.min_players <= len(ids) <= MoonAdventureGame.max_players:
            raise ValueError("Moon Adventure needs 2 to 5 players")
        if len(set(ids)) != len(ids):
            raise ValueError("Players must be distinct")
        state: Dict[str, Any] = {
            "game_id": GAME_ID,
            "version": 1,
            "config": cfg,
            "order": ids,
            "players": {},
            "available_roles": list(ROLE_IDS),
            "phase": "roles",
            "step": 0,
            "round": 0,
            "turn_index": 0,
            "current": None,
            "turn": _idle_turn(),
            "track": [],
            "rover": {"node": None, "rider": None},
            "robot": None,
            "deck": {"draw": [], "discard": [], "storm_reserve": STORM_CARDS - 1},
            "supply_left": {"ogs": OGS_CHIPS, "route": ROUTE_PIECES, "collected": COLLECTED_CHIPS},
            "threshold": _threshold(cfg["difficulty"], len(ids)),
            "round_seen": [],
            "round_log_start": 0,
            "round_summary": None,
            "result": None,
            "game_over": False,
            "ready": [],
            "confirmed": [],
            "log": [],
            "node_seq": 0,
            "supply_seq": 0,
        }
        for index, meta in enumerate(ordered):
            pid = meta["player_id"]
            state["players"][pid] = {
                "name": meta.get("name", pid),
                "seat": meta.get("seat", index),
                "is_bot": bool(meta.get("is_bot")),
                "role": None,
                "node": None,
                "containers": [None] * CONTAINERS,
                "returned": False,
            }
        if cfg["role_mode"] == "random":
            _assign_random_roles(state)
            _start_game(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["game_over"]:
            actions = [] if player_id in state["confirmed"] else ["confirm_end"]
            if all(pid in state["confirmed"] for pid in state["order"]):
                actions.append("play_again")
            return actions
        phase = state["phase"]
        if phase == "roles":
            return [] if state["players"][player_id]["role"] else ["choose_role"]
        if phase == "round_end":
            return [] if player_id in state["ready"] else ["next_round"]
        if state["current"] != player_id:
            return []
        stage = state["turn"]["stage"]
        if stage == "robot":
            return ["robot_move"]
        if stage == "oxygen":
            return ["consume"]
        if stage == "replenish":
            return ["draw_oxygen", "stop_replenish"]
        if stage != "actions":
            return []
        actions = ["end_turn"]
        targets = _targets(state, player_id)
        for name in ("move", "gather", "activate_ogs", "develop_route", "abandon"):
            if targets[name]:
                actions.append(name)
        if targets["share"]:
            actions.append("share")
        if targets["inspect"]:
            actions.append("inspect")
        if state["players"][player_id]["role"] == "rookie" and not state["turn"]["used"].get("reroll"):
            actions.append("reroll")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not ACTION_VALIDATOR.is_valid(action):
            return [], "invalid action"
        if player_id not in state["players"]:
            return [], "not a player"
        kind = action["type"]
        # Confirmations can race with bots: accept a stale step for them so a
        # summary or result panel never rejects a click that is still valid.
        if kind in ("next_round", "confirm_end", "play_again"):
            if action["step"] > state["step"]:
                return [], "this decision is no longer available"
        elif action["step"] != state["step"]:
            return [], "this decision is no longer available"
        if kind not in MoonAdventureGame.get_legal_actions(state, player_id):
            return [], "this action is not available right now"
        events, error = HANDLERS[kind](state, player_id, action)
        if error:
            return [], error
        state["step"] += 1
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        me = state["players"].get(viewer_id)
        reveal = bool(state["game_over"])
        order = state["order"]
        players_view = []
        for pid in order:
            player = state["players"][pid]
            containers: List[Optional[Dict[str, Any]]] = []
            for item in player["containers"]:
                if item is None:
                    containers.append(None)
                elif item["kind"] == "oxygen":
                    containers.append({"kind": "oxygen", "id": item["id"], "value": item["value"]})
                else:
                    entry: Dict[str, Any] = {
                        "kind": "supply", "id": item["id"], "area": item["area"],
                        "known": bool(item.get("known")),
                    }
                    if reveal or (pid == viewer_id and item.get("known")):
                        entry["intact"] = bool(item["intact"])
                    containers.append(entry)
            players_view.append({
                "player_id": pid, "name": player["name"], "seat": player["seat"],
                "is_bot": player["is_bot"], "role": player["role"], "node": player["node"],
                "returned": player["returned"], "containers": containers,
                "oxygen": len(_oxygen_slots(player)), "supplies": _supply_count(player),
                "empty": _empty_count(player),
                "ready": pid in state["ready"], "confirmed": pid in state["confirmed"],
            })
        track_view = []
        for index, node in enumerate(state["track"]):
            item = {
                "id": node["id"], "index": index, "kind": node["kind"], "area": node.get("area"),
                "route": node["route"], "broken": node["broken"],
                "players": [pid for pid in order if state["players"][pid]["node"] == node["id"]],
                "robot": bool(state["robot"] and state["robot"]["node"] == node["id"]),
                "rover": state["rover"]["node"] == node["id"],
            }
            if node["kind"] == "supply":
                item["supply"] = node["supply"]
                if reveal:
                    item["intact"] = node["intact"]
            track_view.append(item)
        deck = state["deck"]
        storm_total = STORM_CARDS - deck["storm_reserve"]
        storm_discard = sum(1 for card in deck["discard"] if card["kind"] == "storm")
        chance = _storm_chance(state)
        costs = {kind: _action_cost(state, viewer_id, kind) for kind in ACTION_COSTS} if me else dict(ACTION_COSTS)
        return {
            "game_id": GAME_ID,
            "step": state["step"],
            "phase": state["phase"],
            "round": state["round"],
            "you": viewer_id,
            "order": list(order),
            "current": state["current"],
            "turn": copy.deepcopy(state["turn"]),
            "players": players_view,
            "track": track_view,
            "rover": copy.deepcopy(state["rover"]),
            "robot": copy.deepcopy(state["robot"]),
            "supply_left": copy.deepcopy(state["supply_left"]),
            "deck": {
                "draw_count": len(deck["draw"]),
                "discard": [dict(card) for card in deck["discard"]],
                "storm_reserve": deck["storm_reserve"],
                "storm_in_discard": storm_discard,
                "storm_total": storm_total,
                "storm_chance": chance,
            },
            "threshold": state["threshold"],
            "difficulty": state["config"]["difficulty"],
            "role_mode": state["config"]["role_mode"],
            "roles": _role_catalog(state),
            "available_roles": list(state["available_roles"]),
            "costs": costs,
            "targets": _targets(state, viewer_id) if me else {},
            "robot_options": _robot_options(state),
            "legal_actions": MoonAdventureGame.get_legal_actions(state, viewer_id),
            "ready": list(state["ready"]),
            "confirmed": list(state["confirmed"]),
            "round_summary": copy.deepcopy(state["round_summary"]),
            "result": copy.deepcopy(state["result"]),
            "log": copy.deepcopy(state["log"][-80:]),
            "game_over": state["game_over"],
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str, progress_callback=None) -> Optional[Dict]:
        if bot_id not in state.get("players", {}):
            return None
        action = _bot_choose(state, bot_id)
        if action is None:
            return None
        action["delay_ms"] = 900 if action["type"] == "next_round" else 650
        return action

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
