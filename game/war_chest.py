"""War Chest (战争之匣): bag-building area control on a fixed hex board.

Two players, or four players in two teams, alternate spending coins drawn from
their bag. A coin either deploys/bolsters a unit, funds a face-down action
(initiative, recruit, pass) or orders the matching unit on the board to
manoeuvre (move, attack, control, tactic). The first side to place all of its
Control Markers wins.

State is a plain JSON-serialisable dict. All rules that need follow-up input
(Swordsman follow-up move, Berserker repeats, Warrior Priest bonus coin,
Mercenary free manoeuvre, Footman mobilisation, Royal Guard loss choice) are
queued as pending steps so the acting player resolves them before the turn
passes.
"""

import copy
import json
import random
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple
from game.server_hooks import GameServerHooks


ASSET_DIR = Path(__file__).resolve().parent / "assets" / "war_chest"
UNIT_DATA: Dict[str, Dict] = json.loads((ASSET_DIR / "units.json").read_text(encoding="utf-8"))["units"]
ROYAL_INFO: Dict = json.loads((ASSET_DIR / "units.json").read_text(encoding="utf-8"))["royal"]
BOARD_DATA: Dict = json.loads((ASSET_DIR / "board.json").read_text(encoding="utf-8"))

DIRECTIONS = ((0, -1), (1, -1), (1, 0), (0, 1), (-1, 1), (-1, 0))
ALL_HEXES: List[str] = list(BOARD_DATA["hexes"])
HEX_RC: Dict[str, Tuple[int, int]] = {key: tuple(int(v) for v in key.split(",")) for key in ALL_HEXES}
LOCATION_HEXES = frozenset(BOARD_DATA["locations"])
OUTER_HEXES = frozenset(BOARD_DATA["outer"])
NO_NORMAL_ATTACK = frozenset({"archer", "lancer"})

RECOMMENDED_2P = (
    ("swordsman", "pikeman", "crossbowman", "light_cavalry"),
    ("archer", "cavalry", "lancer", "scout"),
)
RECOMMENDED_4P = (
    ("warrior_priest", "swordsman", "pikeman"),
    ("crossbowman", "light_cavalry", "knight"),
    ("lancer", "scout", "marshal"),
    ("archer", "cavalry", "footman"),
)
PRESETS_2P = {
    "gaugamela": (("knight", "light_cavalry", "pikeman", "marshal"), ("cavalry", "footman", "mercenary", "royal_guard")),
    "bannockburn": (("archer", "cavalry", "lancer", "footman"), ("light_cavalry", "pikeman", "warrior_priest", "swordsman")),
    "crecy": (("archer", "ensign", "knight", "royal_guard"), ("cavalry", "crossbowman", "lancer", "scout")),
}
UNITS_MODES = ("recommended", "random", "draft", "gaugamela", "bannockburn", "crecy")

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "units_mode": {"type": "string", "enum": list(UNITS_MODES), "default": "recommended"},
        "ai_difficulty": {"type": "string", "enum": ["easy", "normal", "hard"], "default": "normal"},
        "max_rounds": {"type": "integer", "minimum": 10, "maximum": 80, "default": 40},
    },
    "additionalProperties": False,
}

_COIN_ACTION = {"type": "string"}
ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"properties": {"type": {"const": "draft_pick"}, "unit": {"type": "string"}},
         "required": ["type", "unit"], "additionalProperties": False},
        {"properties": {"type": {"const": "deploy"}, "coin": _COIN_ACTION, "hex": {"type": "string"}},
         "required": ["type", "coin", "hex"], "additionalProperties": False},
        {"properties": {"type": {"const": "bolster"}, "coin": _COIN_ACTION, "unit": {"type": "string"}},
         "required": ["type", "coin", "unit"], "additionalProperties": False},
        {"properties": {"type": {"const": "initiative"}, "coin": _COIN_ACTION},
         "required": ["type", "coin"], "additionalProperties": False},
        {"properties": {"type": {"const": "recruit"}, "coin": _COIN_ACTION, "recruit": {"type": "string"}},
         "required": ["type", "coin", "recruit"], "additionalProperties": False},
        {"properties": {"type": {"const": "pass"}, "coin": _COIN_ACTION},
         "required": ["type", "coin"], "additionalProperties": False},
        {"properties": {"type": {"const": "move"}, "coin": _COIN_ACTION, "unit": {"type": "string"}, "to": {"type": "string"}},
         "required": ["type", "coin", "unit", "to"], "additionalProperties": False},
        {"properties": {"type": {"const": "control"}, "coin": _COIN_ACTION, "unit": {"type": "string"}},
         "required": ["type", "coin", "unit"], "additionalProperties": False},
        {"properties": {"type": {"const": "attack"}, "coin": _COIN_ACTION, "unit": {"type": "string"}, "target": {"type": "string"}},
         "required": ["type", "coin", "unit", "target"], "additionalProperties": False},
        {"properties": {"type": {"const": "tactic"}, "coin": _COIN_ACTION, "unit": {"type": "string"}, "params": {"type": "object"}},
         "required": ["type", "coin", "unit", "params"], "additionalProperties": False},
        {"properties": {"type": {"const": "resolve"}, "id": {"type": "integer"}, "skip": {"type": "boolean"},
                        "choice": {"type": "string"}, "to": {"type": "string"}, "maneuver": {"type": "object"}},
         "required": ["type", "id"], "additionalProperties": False},
        {"properties": {"type": {"const": "next_round"}}, "required": ["type"], "additionalProperties": False},
        {"properties": {"type": {"const": "confirm_end"}}, "required": ["type"], "additionalProperties": False},
    ],
}


# --- board helpers ---------------------------------------------------------

def _step(key: str, direction: Tuple[int, int]) -> str:
    q, r = HEX_RC.get(key, (0, 0))
    return f"{q + direction[0]},{r + direction[1]}"


def _distance(a: str, b: str) -> int:
    dq = HEX_RC[a][0] - HEX_RC[b][0]
    dr = HEX_RC[a][1] - HEX_RC[b][1]
    return (abs(dq) + abs(dr) + abs(dq + dr)) // 2


def _hex_sort(keys: List[str]) -> List[str]:
    return sorted(keys, key=lambda key: HEX_RC.get(key, (99, 99)))


def neighbors(state: Dict, key: str) -> List[str]:
    return [n for d in DIRECTIONS if (n := _step(key, d)) in state["board"]]


# --- state helpers ---------------------------------------------------------

def _team(state: Dict, pid: str) -> int:
    return state["players"][pid]["team"]


def _markers_on_board(state: Dict, team: int) -> int:
    return sum(1 for owner in state["control"].values() if owner == team)


def _markers_left(state: Dict, team: int) -> int:
    return state["team_markers"][str(team)] - _markers_on_board(state, team)


def _own_units(state: Dict, pid: str, unit_type: Optional[str] = None) -> List[Tuple[str, Dict]]:
    rows = [(uid, unit) for uid, unit in state["units"].items() if unit["owner"] == pid]
    if unit_type is not None:
        rows = [row for row in rows if row[1]["type"] == unit_type]
    return sorted(rows)


def _max_units(unit_type: str) -> int:
    return 2 if unit_type == "footman" else 1


def _head(state: Dict) -> Optional[Dict]:
    return state["pending"][0] if state["pending"] else None


def active_player(state: Dict) -> Optional[str]:
    if state["game_over"]:
        return None
    if state["phase"] == "draft" and state["draft"]:
        draft = state["draft"]
        return draft["order"][draft["index"]] if draft["index"] < len(draft["order"]) else None
    if state["phase"] != "play":
        return None
    head = _head(state)
    return head["player_id"] if head else state["current_turn"]


def _make_step(state: Dict, kind: str, player_id: str, **params: Any) -> Dict:
    state["pending_seq"] += 1
    return dict(params, id=state["pending_seq"], kind=kind, player_id=player_id)


def _push_steps(state: Dict, steps: List[Tuple[str, str, Dict]], front: bool = False) -> None:
    built = [_make_step(state, kind, pid, **params) for kind, pid, params in steps]
    if front:
        state["pending"][0:0] = built
    else:
        state["pending"].extend(built)


def _new_coin(state: Dict, pid: str, coin_type: str) -> str:
    state["coin_seq"] += 1
    coin_id = f"{pid}-{coin_type}-{state['coin_seq']}"
    state["coins"][coin_id] = {"id": coin_id, "owner": pid, "type": coin_type}
    return coin_id


def _new_unit_id(state: Dict, pid: str, unit_type: str) -> str:
    index = 1
    while f"{pid}:{unit_type}:{index}" in state["units"]:
        index += 1
    return f"{pid}:{unit_type}:{index}"


def _refill_bag(player: Dict) -> bool:
    if player["bag"]:
        return True
    refill = player["discard_up"] + player["discard_down"]
    if not refill:
        return False
    player["bag"] = refill
    player["discard_up"] = []
    player["discard_down"] = []
    random.shuffle(player["bag"])
    return True


def _draw_coins(state: Dict, pid: str, count: int) -> None:
    player = state["players"][pid]
    for _ in range(count):
        if not _refill_bag(player):
            return
        player["hand"].append(player["bag"].pop())


def _draw_bonus_coin(state: Dict, pid: str) -> Optional[str]:
    player = state["players"][pid]
    if not _refill_bag(player):
        return None
    return player["bag"].pop()


def _take_coin(state: Dict, pid: str, coin_id: str) -> str:
    """Remove a spent coin from the hand or from the pending bonus step."""
    player = state["players"][pid]
    if coin_id in player["hand"]:
        player["hand"].remove(coin_id)
    else:
        head = _head(state)
        if head and head["kind"] == "bonus_action" and head.get("coin") == coin_id:
            state["pending"].pop(0)
    return state["coins"][coin_id]["type"]


def _log(state: Dict, pid: str, message: str, kind: str, **detail: Any) -> Dict:
    entry = {
        "sequence": (state["activity"][-1]["sequence"] + 1) if state["activity"] else 1,
        "round": state["round"],
        "player_id": pid,
        "kind": kind,
        "message": f"{state['players'][pid]['name']} {message}",
    }
    state["activity"] = (state["activity"] + [entry])[-120:]
    state["last_action"] = dict(detail, kind=kind, player_id=pid, round=state["round"])
    return entry


def _unit_label(state: Dict, unit: Dict) -> str:
    info = UNIT_DATA[unit["type"]]
    return f"{info['icon']} {info['name']}"


# --- option generators -----------------------------------------------------

def deploy_hexes(state: Dict, pid: str, unit_type: str) -> List[str]:
    team = _team(state, pid)
    targets = [key for key in state["board"]
               if key in LOCATION_HEXES and state["control"].get(key) == team and state["board"][key] is None]
    if unit_type == "scout":
        friendly = {unit["hex"] for unit in state["units"].values() if unit["team"] == team}
        for key in state["board"]:
            if state["board"][key] is None and key not in targets:
                if any(n in friendly for n in neighbors(state, key)):
                    targets.append(key)
    return _hex_sort(targets)


def move_hexes(state: Dict, unit: Dict) -> List[str]:
    return _hex_sort(n for n in neighbors(state, unit["hex"]) if state["board"][n] is None)


def _attackable(attacker: Dict, target: Dict) -> bool:
    if target["team"] == attacker["team"]:
        return False
    if target["type"] == "knight" and len(attacker["coins"]) < 2:
        return False
    return True


def attack_targets(state: Dict, unit: Dict, origin: Optional[str] = None) -> List[str]:
    origin = origin or unit["hex"]
    targets = []
    for n in neighbors(state, origin):
        uid = state["board"][n]
        if uid and _attackable(unit, state["units"][uid]):
            targets.append(uid)
    return sorted(targets)


def can_control(state: Dict, unit: Dict) -> bool:
    key = unit["hex"]
    if key not in LOCATION_HEXES or state["control"].get(key) == unit["team"]:
        return False
    return _markers_left(state, unit["team"]) > 0


def tactic_options(state: Dict, pid: str, unit: Dict) -> List[Dict]:
    kind = unit["type"]
    options: List[Dict] = []
    if kind == "archer":
        for uid, target in sorted(state["units"].items()):
            if _distance(unit["hex"], target["hex"]) == 2 and _attackable(unit, target):
                options.append({"kind": "strike", "target": uid})
    elif kind == "crossbowman":
        for d in DIRECTIONS:
            mid, end = _step(unit["hex"], d), _step(_step(unit["hex"], d), d)
            if mid not in state["board"] or end not in state["board"] or state["board"][mid] is not None:
                continue
            uid = state["board"][end]
            if uid and _attackable(unit, state["units"][uid]):
                options.append({"kind": "strike", "target": uid})
    elif kind == "cavalry":
        for key in move_hexes(state, unit):
            for uid in attack_targets(state, unit, key):
                options.append({"kind": "charge", "to": key, "target": uid})
    elif kind == "lancer":
        for d in DIRECTIONS:
            first = _step(unit["hex"], d)
            if first not in state["board"] or state["board"][first] is not None:
                continue
            for path in ([first], [first, _step(first, d)]):
                last = path[-1]
                if last not in state["board"] or state["board"][last] is not None:
                    break
                after = _step(last, d)
                uid = state["board"].get(after) if after in state["board"] else None
                if uid and _attackable(unit, state["units"][uid]):
                    options.append({"kind": "charge", "path": list(path), "target": uid})
    elif kind == "light_cavalry":
        for first in move_hexes(state, unit):
            for second in neighbors(state, first):
                if second != unit["hex"] and state["board"][second] is None:
                    options.append({"kind": "ride", "path": [first, second]})
    elif kind == "ensign":
        for uid, ally in sorted(state["units"].items()):
            if ally["team"] != unit["team"] or _distance(unit["hex"], ally["hex"]) > 2:
                continue
            for key in move_hexes(state, ally):
                if _distance(unit["hex"], key) <= 2:
                    options.append({"kind": "order_move", "ally": uid, "to": key})
    elif kind == "marshal":
        for uid, ally in sorted(state["units"].items()):
            if ally["team"] != unit["team"] or _distance(unit["hex"], ally["hex"]) > 2:
                continue
            if ally["type"] in NO_NORMAL_ATTACK:
                continue
            for tid in attack_targets(state, ally):
                options.append({"kind": "order_attack", "ally": uid, "target": tid})
    elif kind == "footman":
        if _own_units(state, pid, "footman"):
            options.append({"kind": "mobilize"})
    return options


def royal_move_options(state: Dict, unit: Dict) -> List[Dict]:
    team = unit["team"]
    options: List[Dict] = []
    for first in move_hexes(state, unit):
        if first in LOCATION_HEXES and state["control"].get(first) == team:
            options.append({"kind": "royal_move", "path": [first]})
        for second in neighbors(state, first):
            if second == unit["hex"] or state["board"][second] is not None:
                continue
            if second in LOCATION_HEXES and state["control"].get(second) == team:
                options.append({"kind": "royal_move", "path": [first, second]})
    return options


def maneuver_options(state: Dict, pid: str, unit: Dict, allow_tactic: bool = True) -> List[Dict]:
    options = [{"kind": "move", "to": key} for key in move_hexes(state, unit)]
    if unit["type"] not in NO_NORMAL_ATTACK:
        options.extend({"kind": "attack", "target": tid} for tid in attack_targets(state, unit))
    if can_control(state, unit):
        options.append({"kind": "control"})
    if allow_tactic:
        options.extend({"kind": "tactic", "params": params} for params in tactic_options(state, pid, unit))
    return options


def _can_claim_initiative(state: Dict, pid: str) -> bool:
    holder = state["initiative"]
    if state["initiative_claimed"] or holder == pid:
        return False
    return _team(state, holder) != _team(state, pid)


def coin_actions(state: Dict, pid: str, coin_id: str) -> List[Dict]:
    player = state["players"][pid]
    coin_type = state["coins"][coin_id]["type"]
    actions: List[Dict] = [{"type": "pass", "coin": coin_id}]
    if _can_claim_initiative(state, pid):
        actions.append({"type": "initiative", "coin": coin_id})
    for unit_type, ids in sorted(player["supply"].items()):
        if ids:
            actions.append({"type": "recruit", "coin": coin_id, "recruit": unit_type})
    if coin_type == "royal":
        for uid, unit in _own_units(state, pid, "royal_guard"):
            for params in royal_move_options(state, unit):
                actions.append({"type": "tactic", "coin": coin_id, "unit": uid, "params": params})
        return actions
    own = _own_units(state, pid, coin_type)
    if len(own) < _max_units(coin_type):
        for key in deploy_hexes(state, pid, coin_type):
            actions.append({"type": "deploy", "coin": coin_id, "hex": key})
    for uid, unit in own:
        actions.append({"type": "bolster", "coin": coin_id, "unit": uid})
        for key in move_hexes(state, unit):
            actions.append({"type": "move", "coin": coin_id, "unit": uid, "to": key})
        if unit["type"] not in NO_NORMAL_ATTACK:
            for tid in attack_targets(state, unit):
                actions.append({"type": "attack", "coin": coin_id, "unit": uid, "target": tid})
        if can_control(state, unit):
            actions.append({"type": "control", "coin": coin_id, "unit": uid})
        for params in tactic_options(state, pid, unit):
            actions.append({"type": "tactic", "coin": coin_id, "unit": uid, "params": params})
    return actions


def _pending_actions(state: Dict, head: Dict) -> List[Dict]:
    sid, kind, pid = head["id"], head["kind"], head["player_id"]
    base = {"type": "resolve", "id": sid}
    skip = dict(base, skip=True)
    if kind == "bonus_action":
        return coin_actions(state, pid, head["coin"])
    if kind == "defense":
        return [dict(base, choice="unit"), dict(base, choice="supply")]
    unit = state["units"].get(head.get("unit", ""))
    if not unit:
        return [skip]
    if kind == "follow_move":
        return [dict(base, to=key) for key in move_hexes(state, unit)] + [skip]
    if kind == "berserker_repeat":
        if len(unit["coins"]) < 2:
            return [skip]
        after_cost = dict(unit, coins=unit["coins"][:-1])
        return [dict(base, maneuver=mv) for mv in maneuver_options(state, pid, after_cost)] + [skip]
    if kind in ("free_maneuver", "footman_maneuver"):
        allow_tactic = kind == "free_maneuver"
        return [dict(base, maneuver=mv) for mv in maneuver_options(state, pid, unit, allow_tactic)] + [skip]
    return [skip]


def legal_actions(state: Dict, pid: str) -> List[Dict]:
    """Complete list of actions `pid` may submit right now."""
    if pid not in state["players"]:
        return []
    if state["game_over"]:
        return [] if pid in state["confirmed"] else [{"type": "confirm_end"}]
    if state["phase"] == "draft" and state["draft"]:
        draft = state["draft"]
        if draft["index"] < len(draft["order"]) and draft["order"][draft["index"]] == pid:
            return [{"type": "draft_pick", "unit": unit} for unit in sorted(draft["pool"])]
        return []
    if state["phase"] == "round_end":
        return [] if pid in state["round_ready"] else [{"type": "next_round"}]
    head = _head(state)
    if head:
        return _pending_actions(state, head) if head["player_id"] == pid else []
    if state["phase"] != "play" or state["current_turn"] != pid:
        return []
    actions: List[Dict] = []
    for coin_id in state["players"][pid]["hand"]:
        actions.extend(coin_actions(state, pid, coin_id))
    return actions


# --- applying actions ------------------------------------------------------

def _move_unit(state: Dict, unit: Dict, key: str) -> None:
    state["board"][unit["hex"]] = None
    unit["hex"] = key
    state["board"][key] = unit["id"]


def _remove_unit_coin(state: Dict, unit_id: str) -> None:
    unit = state["units"][unit_id]
    coin_id = unit["coins"].pop()
    state["coins"].pop(coin_id, None)  # removed from the game
    if not unit["coins"]:
        state["board"][unit["hex"]] = None
        del state["units"][unit_id]


def _followups(state: Dict, unit_id: str, event: str) -> None:
    unit = state["units"].get(unit_id)
    if not unit:
        return
    owner, kind = unit["owner"], unit["type"]
    steps: List[Tuple[str, str, Dict]] = []
    if kind == "berserker" and len(unit["coins"]) >= 2:
        steps.append(("berserker_repeat", owner, {"unit": unit_id}))
    if kind == "swordsman" and event == "attack":
        steps.append(("follow_move", owner, {"unit": unit_id}))
    if kind == "warrior_priest" and event in ("attack", "control"):
        coin_id = _draw_bonus_coin(state, owner)
        if coin_id:
            steps.append(("bonus_action", owner, {"coin": coin_id}))
    if steps:
        _push_steps(state, steps, front=True)


def _finish_attack(state: Dict, attacker_id: str, target_id: str, adjacent: bool, loss: str) -> None:
    target = state["units"][target_id]
    target_type = target["type"]
    if loss == "supply":
        removed = state["players"][target["owner"]]["supply"]["royal_guard"].pop()
        state["coins"].pop(removed, None)
    else:
        _remove_unit_coin(state, target_id)
    if target_type == "pikeman" and adjacent and attacker_id in state["units"]:
        _remove_unit_coin(state, attacker_id)
    if attacker_id in state["units"]:
        _followups(state, attacker_id, "attack")


def _attack(state: Dict, attacker_id: str, target_id: str, adjacent: bool) -> None:
    target = state["units"][target_id]
    if target["type"] == "royal_guard" and state["players"][target["owner"]]["supply"].get("royal_guard"):
        _push_steps(state, [("defense", target["owner"],
                             {"attacker": attacker_id, "target": target_id, "adjacent": adjacent})], front=True)
        return
    _finish_attack(state, attacker_id, target_id, adjacent, "unit")


def _control(state: Dict, unit: Dict) -> None:
    team = unit["team"]
    state["control"][unit["hex"]] = team
    if _markers_on_board(state, team) >= state["team_markers"][str(team)]:
        _finish_game(state, team, "all_markers_placed")


def _apply_tactic(state: Dict, pid: str, unit_id: str, params: Dict) -> None:
    unit = state["units"][unit_id]
    kind = params["kind"]
    if kind == "strike":
        _attack(state, unit_id, params["target"], adjacent=False)
    elif kind == "charge":
        if "to" in params:
            _move_unit(state, unit, params["to"])
        else:
            for key in params["path"]:
                _move_unit(state, unit, key)
        _attack(state, unit_id, params["target"], adjacent=True)
    elif kind in ("ride", "royal_move"):
        for key in params["path"]:
            _move_unit(state, unit, key)
    elif kind == "order_move":
        ally_id = params["ally"]
        _move_unit(state, state["units"][ally_id], params["to"])
        _followups(state, ally_id, "move")
    elif kind == "order_attack":
        _attack(state, params["ally"], params["target"], adjacent=True)
    elif kind == "mobilize":
        order = [unit_id] + [uid for uid, _ in _own_units(state, pid, "footman") if uid != unit_id]
        _push_steps(state, [("footman_maneuver", pid, {"unit": uid}) for uid in order])


def _apply_maneuver(state: Dict, pid: str, unit_id: str, maneuver: Dict) -> None:
    unit = state["units"][unit_id]
    kind = maneuver["kind"]
    if kind == "move":
        _move_unit(state, unit, maneuver["to"])
        _followups(state, unit_id, "move")
    elif kind == "control":
        _control(state, unit)
        if not state["game_over"]:
            _followups(state, unit_id, "control")
    elif kind == "attack":
        _attack(state, unit_id, maneuver["target"], adjacent=True)
    elif kind == "tactic":
        _apply_tactic(state, pid, unit_id, maneuver["params"])


def _deploy_unit(state: Dict, pid: str, unit_type: str, key: str, coin_id: str) -> None:
    uid = _new_unit_id(state, pid, unit_type)
    state["units"][uid] = {"id": uid, "type": unit_type, "owner": pid, "team": _team(state, pid),
                           "hex": key, "coins": [coin_id]}
    state["board"][key] = uid


def _apply_coin_action(state: Dict, pid: str, action: Dict) -> None:
    player = state["players"][pid]
    coin_id = action["coin"]
    coin_type = _take_coin(state, pid, coin_id)
    kind = action["type"]
    if kind == "pass":
        player["discard_down"].append(coin_id)
        _log(state, pid, "discarded a coin face-down and passed.", kind)
    elif kind == "initiative":
        player["discard_down"].append(coin_id)
        state["initiative"] = pid
        state["initiative_claimed"] = True
        _log(state, pid, "claimed the initiative for next round.", kind)
    elif kind == "recruit":
        player["discard_down"].append(coin_id)
        unit_type = action["recruit"]
        recruited = player["supply"][unit_type].pop()
        player["discard_up"].append(recruited)
        info = UNIT_DATA[unit_type]
        _log(state, pid, f"recruited {info['icon']} {info['name']}.", kind, recruit=unit_type)
        if unit_type == "mercenary":
            mercs = _own_units(state, pid, "mercenary")
            if mercs:
                _push_steps(state, [("free_maneuver", pid, {"unit": mercs[0][0]})])
    elif kind == "deploy":
        _deploy_unit(state, pid, coin_type, action["hex"], coin_id)
        _log(state, pid, f"deployed {_unit_label(state, state['units'][state['board'][action['hex']]])} at {action['hex']}.",
             kind, hex=action["hex"], unit=state["board"][action["hex"]])
    elif kind == "bolster":
        unit = state["units"][action["unit"]]
        unit["coins"].append(coin_id)
        _log(state, pid, f"bolstered {_unit_label(state, unit)} to {len(unit['coins'])} coins.", kind,
             hex=unit["hex"], unit=unit["id"])
    else:
        player["discard_up"].append(coin_id)
        unit = state["units"][action["unit"]]
        label = _unit_label(state, unit)
        if kind == "move":
            origin = unit["hex"]
            _apply_maneuver(state, pid, action["unit"], {"kind": "move", "to": action["to"]})
            _log(state, pid, f"moved {label} {origin} → {action['to']}.", kind, unit=action["unit"],
                 **{"from": origin, "to": action["to"]})
        elif kind == "control":
            key = unit["hex"]
            _apply_maneuver(state, pid, action["unit"], {"kind": "control"})
            _log(state, pid, f"took control of the location at {key} with {label}.", kind,
                 hex=key, unit=action["unit"])
        elif kind == "attack":
            target = state["units"][action["target"]]
            target_label = _unit_label(state, target)
            key = target["hex"]
            _apply_maneuver(state, pid, action["unit"], {"kind": "attack", "target": action["target"]})
            _log(state, pid, f"attacked {target_label} at {key} with {label}.", kind,
                 unit=action["unit"], target=action["target"], hex=key)
        elif kind == "tactic":
            key = unit["hex"]
            _apply_maneuver(state, pid, action["unit"], {"kind": "tactic", "params": action["params"]})
            _log(state, pid, f"used the tactic of {label} at {key}.", kind, unit=action["unit"], hex=key)


def _apply_resolve(state: Dict, pid: str, action: Dict) -> None:
    step = state["pending"].pop(0)
    kind = step["kind"]
    unit = state["units"].get(step.get("unit", ""))
    if kind == "defense":
        target = state["units"][step["target"]]
        _log(state, pid, f"chose to lose a {UNIT_DATA['royal_guard']['name']} coin from the "
                         f"{'supply' if action['choice'] == 'supply' else 'unit'}.", "defense", hex=target["hex"])
        _finish_attack(state, step["attacker"], step["target"], step["adjacent"], action["choice"])
        return
    if action.get("skip") or not unit:
        if unit:
            _log(state, pid, f"declined the follow-up for {_unit_label(state, unit)}.", "skip")
        return
    label = _unit_label(state, unit)
    if kind == "follow_move":
        _move_unit(state, unit, action["to"])
        _log(state, pid, f"moved {label} to {action['to']} after attacking.", "follow_move",
             unit=unit["id"], to=action["to"])
        return
    maneuver = action["maneuver"]
    if kind == "berserker_repeat":
        spent = unit["coins"].pop()
        state["players"][pid]["discard_up"].append(spent)
    _log(state, pid, f"{label} performs a free {maneuver['kind']}.", kind, unit=unit["id"], hex=unit["hex"])
    _apply_maneuver(state, pid, unit["id"], maneuver)


def _advance(state: Dict) -> None:
    if state["game_over"] or state["pending"] or state["phase"] != "play":
        return
    order = state["turn_order"]
    index = order.index(state["current_turn"])
    for offset in range(1, len(order) + 1):
        candidate = order[(index + offset) % len(order)]
        if state["players"][candidate]["hand"]:
            state["current_turn"] = candidate
            return
    _end_round(state)


def _end_round(state: Dict) -> None:
    state["phase"] = "round_end"
    state["current_turn"] = None
    state["round_ready"] = []
    if state["round"] >= state["config"]["max_rounds"]:
        _finish_by_score(state, "round_limit")
    elif not any(p["bag"] or p["discard_up"] or p["discard_down"] or p["hand"] for p in state["players"].values()):
        _finish_by_score(state, "no_coins")


def _start_round(state: Dict) -> None:
    state["round"] += 1
    state["phase"] = "play"
    state["initiative_claimed"] = False
    state["round_ready"] = []
    state["pending"] = []
    seats = state["order"]
    start = seats.index(state["initiative"])
    state["turn_order"] = seats[start:] + seats[:start]
    for pid in state["turn_order"]:
        _draw_coins(state, pid, 3)
    state["current_turn"] = next((pid for pid in state["turn_order"] if state["players"][pid]["hand"]), None)
    if state["current_turn"] is None:
        _end_round(state)


def _setup_armies(state: Dict) -> None:
    for pid in state["order"]:
        player = state["players"][pid]
        bag: List[str] = []
        supply: Dict[str, List[str]] = {}
        for unit_type in player["units"]:
            ids = [_new_coin(state, pid, unit_type) for _ in range(UNIT_DATA[unit_type]["coins"])]
            bag.extend(ids[:2])
            supply[unit_type] = ids[2:]
        bag.append(_new_coin(state, pid, "royal"))
        random.shuffle(bag)
        player["bag"] = bag
        player["supply"] = supply
        player["hand"] = []
        player["discard_up"] = []
        player["discard_down"] = []
    mode = str(state["player_count"])
    state["team_markers"] = {team: BOARD_DATA["markers"][mode] for team in ("0", "1")}
    state["control"] = {}
    for team in ("0", "1"):
        for key in BOARD_DATA["starts"][mode][team]:
            state["control"][key] = int(team)
    state["phase"] = "play"
    _start_round(state)


def _result_breakdown(state: Dict) -> Dict:
    teams = []
    for team in (0, 1):
        members = [pid for pid in state["order"] if state["players"][pid]["team"] == team]
        rows = [state["players"][pid] for pid in members]
        teams.append({
            "team": team,
            "members": members,
            "markers_on_board": _markers_on_board(state, team),
            "markers_total": state["team_markers"][str(team)],
            "locations": _hex_sort([key for key, owner in state["control"].items() if owner == team]),
            "coins_on_board": sum(len(u["coins"]) for u in state["units"].values() if u["team"] == team),
            "coins_available": sum(len(p["bag"]) + len(p["hand"]) + len(p["discard_up"]) + len(p["discard_down"])
                                   for p in rows),
            "supply_left": sum(len(ids) for p in rows for ids in p["supply"].values()),
            "units_on_board": sum(1 for u in state["units"].values() if u["team"] == team),
        })
    return {"teams": teams, "round": state["round"]}


def _finish_game(state: Dict, team: Optional[int], reason: str) -> None:
    state["game_over"] = True
    state["phase"] = "game_over"
    state["winner_team"] = team
    state["winner"] = [pid for pid in state["order"] if team is not None and state["players"][pid]["team"] == team]
    state["result_reason"] = reason
    state["pending"] = []
    state["current_turn"] = None
    # Bots confirm the final board for their owners, so only humans must click.
    state["confirmed"] = [pid for pid in state["order"] if state["players"][pid]["is_bot"]]
    state["result"] = _result_breakdown(state)


def _finish_by_score(state: Dict, reason: str) -> None:
    board = {team: _markers_on_board(state, team) for team in (0, 1)}
    if board[0] != board[1]:
        _finish_game(state, 0 if board[0] > board[1] else 1, reason)
        return
    coins = {team: sum(len(u["coins"]) for u in state["units"].values() if u["team"] == team) for team in (0, 1)}
    if coins[0] != coins[1]:
        _finish_game(state, 0 if coins[0] > coins[1] else 1, reason)
        return
    _finish_game(state, None, reason)


def _start_draft(state: Dict) -> None:
    count = state["player_count"]
    pool_size = 8 if count == 2 else 12
    pool = sorted(UNIT_DATA)
    random.shuffle(pool)
    pool = pool[:pool_size]
    first = state["initiative"]
    seats = state["order"]
    start = seats.index(first)
    rotation = seats[start:] + seats[:start]
    pattern = [0, 1, 1, 0, 0, 1, 1, 0] if count == 2 else [0, 1, 2, 3, 3, 2, 1, 0, 1, 2, 3, 0]
    state["draft"] = {
        "pool": pool,
        "order": [rotation[index] for index in pattern],
        "index": 0,
        "picks": {pid: [] for pid in seats},
        "initiative": rotation[1] if count == 2 else first,
    }
    state["phase"] = "draft"


def _apply_draft_pick(state: Dict, pid: str, unit_type: str) -> None:
    draft = state["draft"]
    draft["pool"].remove(unit_type)
    draft["picks"][pid].append(unit_type)
    draft["index"] += 1
    _log(state, pid, f"drafted {UNIT_DATA[unit_type]['icon']} {UNIT_DATA[unit_type]['name']}.", "draft_pick", unit_type=unit_type)
    if draft["index"] >= len(draft["order"]):
        for seat in state["order"]:
            state["players"][seat]["units"] = list(draft["picks"][seat])
        state["initiative"] = draft["initiative"]
        state["draft"] = None
        _setup_armies(state)


# --- game module -----------------------------------------------------------

class WarChestGame:
    game_id = "war_chest"
    SERVER_HOOKS = GameServerHooks(
        bot_action_visibility="type",
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 4
    supported_player_counts = (2, 4)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        count = len(players)
        if count not in WarChestGame.supported_player_counts or len({p["player_id"] for p in players}) != count:
            raise ValueError("War Chest requires exactly two or four different players")
        config = config or {}
        mode = config.get("units_mode", "recommended")
        difficulty = config.get("ai_difficulty", "normal")
        max_rounds = config.get("max_rounds", 40)
        if mode not in UNITS_MODES or difficulty not in ("easy", "normal", "hard"):
            raise ValueError("Invalid War Chest configuration")
        if type(max_rounds) is not int or not 10 <= max_rounds <= 80:
            raise ValueError("Invalid War Chest round limit")
        if count == 4 and mode in PRESETS_2P:
            mode = "recommended"
        ordered = sorted(players, key=lambda p: p.get("seat", 0))
        state: Dict[str, Any] = {
            "game_id": "war_chest",
            "config": {"units_mode": mode, "ai_difficulty": difficulty, "max_rounds": max_rounds},
            "player_count": count,
            "order": [p["player_id"] for p in ordered],
            "players": {},
            "coins": {},
            "coin_seq": 0,
            "board": {key: None for key in ALL_HEXES if count == 4 or key not in OUTER_HEXES},
            "units": {},
            "control": {},
            "team_markers": {},
            "phase": "play",
            "round": 0,
            "initiative": ordered[0]["player_id"],
            "initiative_claimed": False,
            "turn_order": [],
            "current_turn": None,
            "pending": [],
            "pending_seq": 0,
            "draft": None,
            "round_ready": [],
            "confirmed": [],
            "last_action": None,
            "activity": [],
            "game_over": False,
            "winner": [],
            "winner_team": None,
            "result_reason": None,
            "result": None,
        }
        colors = ("raven", "wolf")
        for index, meta in enumerate(ordered):
            pid = meta["player_id"]
            team = index % 2
            state["players"][pid] = {
                "player_id": pid, "name": meta.get("name", pid), "seat": meta.get("seat", index),
                "is_bot": bool(meta.get("is_bot")), "team": team, "color": colors[team],
                "units": [], "bag": [], "hand": [], "discard_up": [], "discard_down": [], "supply": {},
            }
        if mode == "draft":
            _start_draft(state)
            return state
        if mode == "random":
            pool = sorted(UNIT_DATA)
            random.shuffle(pool)
            per = 4 if count == 2 else 3
            for index, pid in enumerate(state["order"]):
                state["players"][pid]["units"] = sorted(pool[index * per:(index + 1) * per])
        elif mode in PRESETS_2P:
            for index, pid in enumerate(state["order"]):
                state["players"][pid]["units"] = list(PRESETS_2P[mode][index])
        else:
            sets = RECOMMENDED_2P if count == 2 else RECOMMENDED_4P
            for index, pid in enumerate(state["order"]):
                state["players"][pid]["units"] = list(sets[index])
        _setup_armies(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        return sorted({action["type"] for action in legal_actions(state, player_id)})

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict,
                     validate: bool = True) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "not a player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        if validate and action not in legal_actions(state, player_id):
            return [], "illegal War Chest action"
        kind = action["type"]
        was_over = state["game_over"]
        action_round = state["round"]
        if kind == "confirm_end":
            if player_id not in state["confirmed"]:
                state["confirmed"].append(player_id)
        elif kind == "next_round":
            if player_id not in state["round_ready"]:
                state["round_ready"].append(player_id)
            if len(state["round_ready"]) >= len(state["order"]):
                _start_round(state)
        elif kind == "draft_pick":
            _apply_draft_pick(state, player_id, action["unit"])
        elif kind == "resolve":
            _apply_resolve(state, player_id, action)
            _advance(state)
        else:
            _apply_coin_action(state, player_id, action)
            _advance(state)
        if kind in ("next_round", "confirm_end"):
            payload = {"player_id": player_id, "round": action_round}
        else:
            payload = copy.deepcopy(state["activity"][-1])
        events = [{"type": f"war_chest:{kind}", "payload": payload}]
        if state["game_over"] and not was_over:
            events.append({"type": "war_chest:game_over",
                           "payload": {"winner": list(state["winner"]), "winner_team": state["winner_team"],
                                       "reason": state["result_reason"]}})
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        me = state["players"].get(viewer_id)
        board = []
        for key in _hex_sort(list(state["board"])):
            uid = state["board"][key]
            unit = state["units"][uid] if uid else None
            board.append({
                "key": key, "q": HEX_RC[key][0], "r": HEX_RC[key][1],
                "location": key in LOCATION_HEXES,
                "control": state["control"].get(key),
                "unit": None if not unit else {
                    "id": uid, "type": unit["type"], "owner": unit["owner"], "team": unit["team"],
                    "coins": len(unit["coins"]),
                },
            })
        players = []
        for pid in state["order"]:
            player = state["players"][pid]
            players.append({
                "player_id": pid, "name": player["name"], "seat": player["seat"], "is_bot": player["is_bot"],
                "team": player["team"], "color": player["color"], "units": list(player["units"]),
                "hand_count": len(player["hand"]), "bag_count": len(player["bag"]),
                "discard_up": [state["coins"][c]["type"] for c in player["discard_up"]],
                "discard_down_count": len(player["discard_down"]),
                "supply": {unit_type: len(ids) for unit_type, ids in player["supply"].items()},
                "coins_on_board": sum(len(u["coins"]) for u in state["units"].values() if u["owner"] == pid),
                "hand": ([{"id": c, "type": state["coins"][c]["type"]} for c in player["hand"]]
                         if pid == viewer_id else None),
            })
        head = _head(state)
        pending = None
        if head:
            pending = {"id": head["id"], "kind": head["kind"], "player_id": head["player_id"],
                       "unit": head.get("unit"), "unit_type": (state["units"][head["unit"]]["type"]
                                                               if head.get("unit") in state["units"] else None),
                       "coin_type": (state["coins"][head["coin"]]["type"]
                                     if head.get("coin") and head["player_id"] == viewer_id else None)}
        teams = []
        for team in (0, 1):
            info = BOARD_DATA["teams"][team]
            teams.append({
                "team": team, "name": info["name"], "name_zh": info["name_zh"],
                "members": [pid for pid in state["order"] if state["players"][pid]["team"] == team],
                "markers_total": state["team_markers"].get(str(team), 0),
                "markers_on_board": _markers_on_board(state, team),
            })
        draft = state["draft"]
        legal = legal_actions(state, viewer_id) if me else []
        return copy.deepcopy({
            "game_id": "war_chest",
            "you": viewer_id,
            "phase": state["phase"],
            "round": state["round"],
            "max_rounds": state["config"]["max_rounds"],
            "config": state["config"],
            "player_count": state["player_count"],
            "initiative": state["initiative"],
            "initiative_claimed": state["initiative_claimed"],
            "current_turn": active_player(state),
            "turn_order": list(state["turn_order"]),
            "pending": pending,
            "pending_count": len(state["pending"]),
            "teams": teams,
            "players": players,
            "board": board,
            "unit_info": dict(UNIT_DATA, royal=ROYAL_INFO),
            "legal_actions": sorted({action["type"] for action in legal}),
            "legal": legal,
            "draft": None if not draft else {
                "pool": sorted(draft["pool"]), "order": list(draft["order"]), "index": draft["index"],
                "picks": {pid: list(units) for pid, units in draft["picks"].items()},
            },
            "round_ready": list(state["round_ready"]),
            "confirmed": list(state["confirmed"]),
            "last_action": state["last_action"],
            "activity": state["activity"][-60:],
            "game_over": state["game_over"],
            "winner": list(state["winner"]),
            "winner_team": state["winner_team"],
            "result_reason": state["result_reason"],
            "result": state["result"],
        })

    @staticmethod
    def bot_move(state: Dict, bot_id: str, progress_callback: Optional[Callable] = None) -> Optional[Dict]:
        from game.war_chest_ai import choose_action
        return choose_action(state, bot_id, progress_callback=progress_callback)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)


def simulate_action(state: Dict, pid: str, action: Dict) -> Dict:
    """Apply a known-legal action to a copy of the state (used by the AI)."""
    child = copy.deepcopy(state)
    WarChestGame.apply_action(child, pid, action, validate=False)
    return child
