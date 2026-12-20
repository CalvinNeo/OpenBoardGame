"""Sky Team: a two-player cooperative dice-placement game.

One file holds the rules, the hidden-information views and the AI partner.
Scenario data lives in assets/sky_team/scenarios.json.
"""

import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks

CATALOG = json.loads((Path(__file__).parent / "assets/sky_team/scenarios.json").read_text(encoding="utf-8"))
TOKEN_SUPPLY = int(CATALOG["token_supply"])
ALTITUDE_TRACKS: Dict[str, List[Dict]] = CATALOG["altitude_tracks"]
ABILITIES: Dict[str, Dict] = CATALOG["abilities"]
MODULE_INFO: Dict[str, Dict] = CATALOG["modules"]
# A scenario is only playable when the altitude track it asks for is known.
SCENARIOS: List[Dict] = [item for item in CATALOG["scenarios"] if item["altitude_track"] in ALTITUDE_TRACKS]
SCENARIO_BY_ID: Dict[str, Dict] = {item["id"]: item for item in SCENARIOS}

ROLES = ("pilot", "copilot")
GEAR_VALUES = ((1, 2), (3, 4), (5, 6))
FLAP_VALUES = ((1, 2), (2, 3), (4, 5), (5, 6))
BRAKE_VALUES = (2, 4, 6)
ICE_VALUES = (2, 3, 4, 5)
BRAKE_TABLE = (2, 3, 5, 6)
ANY_VALUE = frozenset({1, 2, 3, 4, 5, 6})
COFFEE_MAX = 3
KEROSENE_START = 20
ALL_SPACES = (
    "axis_pilot", "axis_copilot", "engine_pilot", "engine_copilot",
    "gear0", "gear1", "gear2",
    "flap0", "flap1", "flap2", "flap3",
    "brake0", "brake1", "brake2",
    "ice_top", "ice_bottom",
    "radio_p0", "radio_c0", "radio_c1",
    "conc0", "conc1", "conc2",
    "kerosene", "intern",
)

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "scenario": {"enum": sorted(SCENARIO_BY_ID), "default": "yul_basic"},
        "pilot_seat": {"type": "integer", "enum": [0, 1], "default": 0},
        "abilities": {"type": "array", "items": {"enum": sorted(ABILITIES)}, "default": [],
                      "uniqueItems": True, "maxItems": 6},
        "seed": {"oneOf": [{"type": "integer"}, {"type": "string", "minLength": 1, "maxLength": 80}]},
    },
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["place", "pass", "reroll", "ability", "next_round", "play_again"]},
        "step": {"type": "integer", "minimum": 0},
        "die": {"oneOf": [{"type": "string", "maxLength": 12},
                           {"type": "integer", "minimum": 0, "maximum": 3}]},
        "space": {"type": "string", "maxLength": 24},
        "coffee": {"type": "integer", "minimum": -3, "maximum": 3},
        "dice": {"type": "array", "items": {"type": "integer", "minimum": 0, "maximum": 3}, "maxItems": 4},
        "name": {"enum": sorted(ABILITIES)},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)


def scenario_catalog() -> Dict:
    """Public scenario list used by the room configuration card."""
    return {
        "scenarios": [
            {
                "id": item["id"], "airport": item["airport"], "name": item["name"],
                "name_zh": item["name_zh"], "difficulty": item["difficulty"],
                "source": item["source"], "modules": list(item["modules"]),
                "ability_cards": item["ability_cards"], "special": item.get("special"),
                "special_zh": item.get("special_zh"),
                "spaces": len(item["track"]) - 1,
                "planes": sum(space["planes"] for space in item["track"]),
            }
            for item in SCENARIOS
        ],
        "abilities": [
            {"id": key, "name": value["name"], "name_zh": value["name_zh"],
             "text": value["text"], "text_zh": value["text_zh"]}
            for key, value in ABILITIES.items()
        ],
        "modules": copy.deepcopy(MODULE_INFO),
    }


def _config(config: Optional[Dict]) -> Dict:
    cfg = dict(config or {})
    if not Draft7Validator(CONFIG_SCHEMA).is_valid(cfg):
        raise ValueError("invalid Sky Team configuration")
    cfg.setdefault("scenario", "yul_basic")
    cfg.setdefault("pilot_seat", 0)
    cfg.setdefault("abilities", [])
    scenario = SCENARIO_BY_ID[cfg["scenario"]]
    if len(cfg["abilities"]) > int(scenario["ability_cards"]):
        raise ValueError("this scenario allows fewer special ability cards")
    return cfg


def _other(role: str) -> str:
    return "copilot" if role == "pilot" else "pilot"


def _role_of(state: Dict, player_id: str) -> Optional[str]:
    for role, seat in state["seats"].items():
        if seat == player_id:
            return role
    return None


def _rng(state: Dict, purpose: str) -> random.Random:
    seed = state["config"].get("seed")
    return random.Random(f"{seed}:{state['attempt']}:{state['round']}:{purpose}")


def _log(state: Dict, kind: str, **data) -> None:
    state["log"].append({"kind": kind, "round": state["round"], **data})
    if len(state["log"]) > 80:
        del state["log"][:-80]


def _modules(state: Dict) -> List[str]:
    return list(state["scenario"]["modules"])


def _has(state: Dict, module: str) -> bool:
    return module in state["scenario"]["modules"]


def _track(state: Dict) -> List[Dict]:
    return state["scenario"]["track"]


def _airport_index(state: Dict) -> int:
    return len(_track(state)) - 1


def _landing_index(state: Dict) -> int:
    return len(ALTITUDE_TRACKS[state["scenario"]["altitude_track"]]) - 1


def _speed_markers(state: Dict) -> Tuple[float, float]:
    panel = state["panel"]
    return 4.5 + sum(panel["gear"]), 8.5 + sum(panel["flaps"])


def _wind_value(state: Dict) -> int:
    if not _has(state, "wind"):
        return 0
    # The ring reads +1, +2, +2, +3, +3, +3 on each side of 0. A live axis never
    # strays further than two marks, so the value equals the offset from centre.
    value = -int(state["axis"])
    return -value if state["scenario"]["wind_head_on"] else value


def _brake_value(state: Dict) -> int:
    if _has(state, "ice_brakes"):
        return 2 + int(state["ice_level"])
    return BRAKE_TABLE[sum(1 for placed in state["panel"]["brake"] if placed)]


def _unplaced(state: Dict, role: str) -> int:
    return sum(1 for value in state["dice"][role][:state["hand_size"]] if value is not None)


def _passed(state: Dict, role: str) -> bool:
    return bool(state["passed"][role])


def _can_act(state: Dict, role: str) -> bool:
    if state["passed"][role]:
        return False
    return _unplaced(state, role) > 0 or bool(state["extra"][role])


def _next_flap(state: Dict) -> Optional[int]:
    flaps = state["panel"]["flaps"]
    for index, filled in enumerate(flaps):
        if not filled:
            return index
    return None


def _next_brake(state: Dict) -> Optional[int]:
    brakes = state["panel"]["brake"]
    for index, filled in enumerate(brakes):
        if not filled:
            return index
    return None


def _space_values(state: Dict, role: str, space: str, kind: str) -> Optional[frozenset]:
    """Values this space accepts from this die, or None when it cannot take it."""
    panel = state["panel"]
    free = kind == "sync"
    is_pilot = role == "pilot"
    if space in ("axis_pilot", "axis_copilot"):
        owner = space.split("_")[1]
        if panel["axis"][owner] is not None or (not free and owner != role):
            return None
        return ANY_VALUE
    if space in ("engine_pilot", "engine_copilot"):
        owner = space.split("_")[1]
        if not state["scenario"]["engines"] or panel["engine"][owner] is not None:
            return None
        if not free and owner != role:
            return None
        return ANY_VALUE
    if space.startswith("gear"):
        if not (is_pilot or free):
            return None
        return frozenset(GEAR_VALUES[int(space[4:])])
    if space.startswith("flap"):
        if is_pilot and not free:
            return None
        index = int(space[4:])
        if _next_flap(state) != index:
            return None
        return frozenset(FLAP_VALUES[index])
    if space.startswith("brake"):
        if _has(state, "ice_brakes") or not (is_pilot or free):
            return None
        index = int(space[5:])
        if _next_brake(state) != index:
            return None
        return frozenset({BRAKE_VALUES[index]})
    if space == "ice_top":
        if not _has(state, "ice_brakes") or not (is_pilot or free):
            return None
        if panel["ice"]["top"] is not None or state["ice_level"] >= len(ICE_VALUES):
            return None
        return frozenset({ICE_VALUES[state["ice_level"]]})
    if space == "ice_bottom":
        if not _has(state, "ice_brakes"):
            return None
        if panel["ice"]["bottom"] is not None or state["ice_level"] >= len(ICE_VALUES):
            return None
        return frozenset({ICE_VALUES[state["ice_level"]]})
    if space in ("radio_p0", "radio_c0", "radio_c1"):
        owner = "pilot" if space == "radio_p0" else "copilot"
        index = int(space[-1])
        if panel["radio"][owner][index] is not None or (not free and owner != role):
            return None
        return ANY_VALUE
    if space.startswith("conc"):
        if kind == "intern":
            return None
        if panel["concentration"][int(space[4:])] is not None:
            return None
        return ANY_VALUE
    if space == "kerosene":
        if not _has(state, "kerosene") or _has(state, "kerosene_leak"):
            return None
        if panel["kerosene"] is not None:
            return None
        return ANY_VALUE
    if space == "intern":
        if not _has(state, "intern") or panel["intern"][role] is not None:
            return None
        board = state["intern_board"]
        if not board:
            return None
        nearest = board[0] if is_pilot else board[-1]
        return frozenset(value for value in range(1, 7) if value != nearest)
    return None


def _available_dice(state: Dict, role: str) -> List[Dict]:
    dice = [{"id": f"r{index}", "value": value, "kind": "regular", "index": index}
            for index, value in enumerate(state["dice"][role][:state["hand_size"]]) if value is not None]
    return dice + list(state["extra"][role])


def _find_die(state: Dict, role: str, die_id: str) -> Optional[Dict]:
    for die in _available_dice(state, role):
        if die["id"] == die_id:
            return die
    return None


def _consume_die(state: Dict, role: str, die: Dict) -> None:
    if die["kind"] == "regular":
        state["dice"][role][die["index"]] = None
    else:
        state["extra"][role] = [item for item in state["extra"][role] if item["id"] != die["id"]]


def _lose(state: Dict, reason: str, detail: Optional[Dict] = None) -> None:
    if state["game_over"]:
        return
    state["result"] = {"win": False, "reason": reason, "detail": detail or {},
                       "checks": None, "round": state["round"]}
    state["phase"] = "game_over"
    state["game_over"] = True
    state["pending"] = None
    state["reroll_window"] = None
    _log(state, "lose", reason=reason, **(detail or {}))


def _consume_kerosene(state: Dict, amount: int) -> None:
    if not _has(state, "kerosene") or amount <= 0:
        return
    state["kerosene"] = int(state["kerosene"]) - amount
    _log(state, "kerosene", amount=amount, left=state["kerosene"])
    if state["kerosene"] < 0:
        _lose(state, "kerosene")


def _gain_reroll(state: Dict) -> bool:
    for index, on_track in enumerate(state["reroll_on_track"]):
        if on_track:
            state["reroll_on_track"][index] = False
            state["reroll_supply"] += 1
            return True
    return False


def _radio(state: Dict, value: int) -> None:
    index = state["position"] + value - 1
    if index > _airport_index(state):
        return
    if state["planes"][index] > 0:
        state["planes"][index] -= 1
        state["tokens_left"] += 1
        _log(state, "radio", space=index)


def _check_ice(state: Dict) -> None:
    ice = state["panel"]["ice"]
    if ice["top"] is not None and ice["bottom"] is not None:
        state["ice_level"] += 1
        state["panel"]["ice"] = {"top": None, "bottom": None}
        _log(state, "ice", level=state["ice_level"])


def _resolve_axis(state: Dict) -> None:
    panel = state["panel"]
    pilot, copilot = panel["axis"]["pilot"], panel["axis"]["copilot"]
    state["axis"] = int(state["axis"]) + copilot - pilot
    _log(state, "axis", pilot=pilot, copilot=copilot, axis=state["axis"])
    if abs(state["axis"]) >= 3:
        _lose(state, "spin")
        return
    if "control" in state["abilities"] and pilot == copilot:
        state["coffee"] = min(COFFEE_MAX, state["coffee"] + 1)
        _log(state, "coffee", source="control", coffee=state["coffee"])


def _advance(state: Dict, steps: int) -> None:
    if steps <= 0 or state["game_over"]:
        return
    track = _track(state)
    airport = _airport_index(state)
    if state["position"] + steps > airport:
        _lose(state, "overshoot")
        return
    if state["planes"][state["position"]] > 0:
        _lose(state, "collision", {"space": state["position"]})
        return
    for offset in range(steps):
        allowed = track[state["position"] + offset]["turn"]
        if allowed is not None and state["axis"] not in allowed:
            _lose(state, "turn", {"space": state["position"] + offset, "axis": state["axis"]})
            return
    state["position"] += steps
    _log(state, "advance", steps=steps, position=state["position"])


def _resolve_engine(state: Dict) -> None:
    panel = state["panel"]
    pilot, copilot = panel["engine"]["pilot"], panel["engine"]["copilot"]
    wind = _wind_value(state)
    total = pilot + copilot + wind
    state["speed"] = total
    _log(state, "engine", pilot=pilot, copilot=copilot, wind=wind, total=total)
    if "mastery" in state["abilities"] and pilot == copilot and _gain_reroll(state):
        _log(state, "reroll_gain", source="mastery", supply=state["reroll_supply"])
    if _has(state, "kerosene_leak"):
        _consume_kerosene(state, abs(pilot - copilot) + 1)
        if state["game_over"]:
            return
    if state["final_round"]:
        return
    blue, orange = _speed_markers(state)
    steps = 0 if total < blue else (1 if total <= orange else 2)
    _advance(state, steps)


def _place(state: Dict, role: str, die: Dict, space: str, value: int) -> None:
    panel = state["panel"]
    _consume_die(state, role, die)
    _log(state, "place", role=role, space=space, value=value, die_kind=die["kind"])
    if space in ("axis_pilot", "axis_copilot"):
        panel["axis"][space.split("_")[1]] = value
        if panel["axis"]["pilot"] is not None and panel["axis"]["copilot"] is not None:
            _resolve_axis(state)
    elif space in ("engine_pilot", "engine_copilot"):
        panel["engine"][space.split("_")[1]] = value
        if panel["engine"]["pilot"] is not None and panel["engine"]["copilot"] is not None:
            _resolve_engine(state)
    elif space.startswith("gear"):
        panel["gear"][int(space[4:])] = True
    elif space.startswith("flap"):
        panel["flaps"][int(space[4:])] = True
    elif space.startswith("brake"):
        panel["brake"][int(space[5:])] = True
    elif space in ("ice_top", "ice_bottom"):
        panel["ice"][space.split("_")[1]] = value
        _check_ice(state)
    elif space in ("radio_p0", "radio_c0", "radio_c1"):
        owner = "pilot" if space == "radio_p0" else "copilot"
        panel["radio"][owner][int(space[-1])] = value
        _radio(state, value)
    elif space.startswith("conc"):
        panel["concentration"][int(space[4:])] = value
        state["coffee"] = min(COFFEE_MAX, state["coffee"] + 1)
        _log(state, "coffee", source="concentration", coffee=state["coffee"])
    elif space == "kerosene":
        panel["kerosene"] = value
        _consume_kerosene(state, value)
    elif space == "intern":
        panel["intern"][role] = value
        board = state["intern_board"]
        token = board.pop(0) if role == "pilot" else board.pop()
        state["extra_seq"] += 1
        state["extra"][role].append({"id": f"x{state['extra_seq']}", "value": token, "kind": "intern"})
        _log(state, "intern", role=role, token=token)


def _reset_round_panel(state: Dict) -> None:
    panel = state["panel"]
    panel["axis"] = {"pilot": None, "copilot": None}
    panel["engine"] = {"pilot": None, "copilot": None}
    panel["radio"] = {"pilot": [None], "copilot": [None, None]}
    panel["concentration"] = [None, None, None]
    panel["kerosene"] = None
    panel["intern"] = {"pilot": None, "copilot": None}
    panel["ice"] = {"top": None, "bottom": None}


def _final_speed(state: Dict) -> int:
    panel = state["panel"]
    if panel["engine"]["pilot"] is None or panel["engine"]["copilot"] is None:
        return 0
    return panel["engine"]["pilot"] + panel["engine"]["copilot"] + _wind_value(state)


def _resolve_landing(state: Dict) -> None:
    speed = _final_speed(state)
    brake = _brake_value(state)
    checks = {
        "no_planes": sum(state["planes"]) == 0,
        "gear_and_flaps": all(state["panel"]["gear"]) and all(state["panel"]["flaps"]),
        "axis_level": state["axis"] == 0,
        "speed_below_brakes": speed < brake,
    }
    if _has(state, "ice_brakes"):
        checks["ice_brakes_complete"] = state["ice_level"] >= len(ICE_VALUES)
    if _has(state, "intern"):
        checks["intern_board_clear"] = not state["intern_board"]
    if _has(state, "kerosene"):
        checks["kerosene_left"] = state["kerosene"] >= 0
    win = all(checks.values())
    state["result"] = {"win": win, "reason": None if win else "landing", "checks": checks,
                       "speed": speed, "brake": brake, "round": state["round"],
                       "detail": {"planes": sum(state["planes"]), "axis": state["axis"],
                                  "gear": sum(state["panel"]["gear"]),
                                  "flaps": sum(state["panel"]["flaps"])}}
    state["phase"] = "game_over"
    state["game_over"] = True
    state["pending"] = None
    state["reroll_window"] = None
    _log(state, "landing", win=win, speed=speed, brake=brake)


def _end_round(state: Dict) -> None:
    panel = state["panel"]
    scenario = state["scenario"]
    report = {"round": state["round"], "notes": []}
    for role in ROLES:
        if panel["axis"][role] is None:
            _lose(state, "missing_axis", {"role": role})
            return
        if scenario["engines"] and panel["engine"][role] is None:
            _lose(state, "missing_engine", {"role": role})
            return
    if _has(state, "ice_brakes"):
        ice = panel["ice"]
        if (ice["top"] is None) != (ice["bottom"] is None):
            panel["ice"] = {"top": None, "bottom": None}
            report["notes"].append("ice_discarded")
    if _has(state, "kerosene") and not _has(state, "kerosene_leak") and panel["kerosene"] is None:
        _consume_kerosene(state, 6)
        if state["game_over"]:
            return
        report["notes"].append("kerosene_idle")
    if state["final_round"]:
        _resolve_landing(state)
        return
    if scenario["auto_advance"]:
        _advance(state, 1)
        if state["game_over"]:
            return
        report["notes"].append("auto_advance")
    state["altitude_index"] += 1
    report["altitude"] = state["altitude_index"]
    report["position"] = state["position"]
    if state["altitude_index"] >= _landing_index(state):
        if state["position"] != _airport_index(state):
            _lose(state, "not_at_airport")
            return
        state["final_round"] = True
        report["notes"].append("final_round")
    _reset_round_panel(state)
    state["round_report"] = report
    state["phase"] = "round_end"
    state["ready"] = []
    _log(state, "round_end", round=state["round"], notes=list(report["notes"]))


def _advance_turn(state: Dict) -> None:
    if state["game_over"]:
        return
    current = state["current"]
    other = _other(current)
    if _unplaced(state, other) > 0:
        state["current"] = other
    elif _unplaced(state, current) > 0:
        return
    elif _can_act(state, other):
        state["current"] = other
    elif _can_act(state, current):
        return
    else:
        _end_round(state)


def _begin_round(state: Dict) -> None:
    scenario = state["scenario"]
    rng = _rng(state, "round")
    index = state["altitude_index"]
    if state["reroll_on_track"][index]:
        state["reroll_on_track"][index] = False
        state["reroll_supply"] += 1
        _log(state, "reroll_gain", source="altitude", supply=state["reroll_supply"])
    for role in ROLES:
        state["dice"][role] = [rng.randint(1, 6) for _ in range(4)]
        state["passed"][role] = False
        state["placed"][role] = 0
    space = _track(state)[state["position"]]
    rolls = []
    for _ in range(int(space["traffic"])):
        value = rng.randint(1, 6)
        target = min(state["position"] + value - 1, _airport_index(state))
        rolls.append(value)
        if state["tokens_left"] > 0:
            state["tokens_left"] -= 1
            state["planes"][target] += 1
    if rolls:
        _log(state, "traffic", rolls=rolls, tokens_left=state["tokens_left"])
    state["first_player"] = ALTITUDE_TRACKS[scenario["altitude_track"]][index]["first"]
    state["current"] = state["first_player"]
    state["phase"] = "place"
    state["reroll_window"] = None
    state["pending"] = None
    state["speed"] = None
    state["ability_state"]["working_together"] = False
    state["ability_state"]["anticipation"] = False
    state["ability_state"]["synchronisation"] = False


def _ability_available(state: Dict, role: str, name: str) -> bool:
    if name not in state["abilities"] or state["phase"] != "place" or state["game_over"]:
        return False
    if state["pending"] or state["reroll_window"]:
        return False
    if name == "working_together":
        if state["ability_state"]["working_together"]:
            return False
        return _unplaced(state, role) > 0 and _unplaced(state, _other(role)) > 0
    if name == "adaptation":
        return not state["ability_state"]["adaptation"][role] and _unplaced(state, role) > 0
    if name == "anticipation":
        return (role == state["first_player"] and not state["ability_state"]["anticipation"]
                and state["placed"][role] == 0 and _unplaced(state, role) > 0)
    if name == "synchronisation":
        return (role == "copilot" and not state["ability_state"]["synchronisation"]
                and any(state["panel"]["gear"]) and any(state["panel"]["flaps"]))
    return False


def _start_altitude_index(scenario: Dict) -> int:
    track = ALTITUDE_TRACKS[scenario["altitude_track"]]
    for index, space in enumerate(track):
        if int(space["altitude"]) == int(scenario["start_altitude"]):
            return index
    raise ValueError("scenario start altitude is not on its altitude track")


async def sky_team_scenarios() -> Dict:
    return scenario_catalog()


def _register_routes(app) -> None:
    app.add_api_route("/api/sky_team/scenarios", sky_team_scenarios, methods=["GET"])


class SkyTeamGame:
    game_id = "sky_team"
    SERVER_HOOKS = GameServerHooks(register_routes=_register_routes)
    min_players = 2
    max_players = 2
    supported_player_counts = (2,)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        cfg = _config(config)
        if len(players) != 2:
            raise ValueError("Sky Team needs exactly 2 players")
        ids = [player["player_id"] for player in players]
        if len(set(ids)) != 2:
            raise ValueError("Players must be distinct")
        scenario = SCENARIO_BY_ID[cfg["scenario"]]
        planes = [int(space["planes"]) for space in scenario["track"]]
        tokens_left = TOKEN_SUPPLY - sum(planes)
        if tokens_left < 0:
            raise ValueError("this scenario needs more airplane tokens than the box holds")
        intern_board = None
        if "intern" in scenario["modules"]:
            intern_board = [1, 2, 3, 4, 5, 6]
            random.Random(f"{cfg.get('seed')}:intern").shuffle(intern_board)
        state = {
            "game_id": "sky_team",
            "config": cfg,
            "attempt": 0,
            "scenario_id": scenario["id"],
            "scenario": copy.deepcopy(scenario),
            "player_meta": copy.deepcopy(players),
            "seats": {"pilot": ids[cfg["pilot_seat"]], "copilot": ids[1 - cfg["pilot_seat"]]},
            "round": 1,
            "altitude_index": _start_altitude_index(scenario),
            "position": 0,
            "planes": planes,
            "tokens_left": tokens_left,
            "axis": 0,
            "panel": {
                "axis": {"pilot": None, "copilot": None},
                "engine": {"pilot": None, "copilot": None},
                "gear": [False, False, False],
                "flaps": [False, False, False, False],
                "brake": [False, False, False],
                "radio": {"pilot": [None], "copilot": [None, None]},
                "concentration": [None, None, None],
                "kerosene": None,
                "intern": {"pilot": None, "copilot": None},
                "ice": {"top": None, "bottom": None},
            },
            "ice_level": 0,
            "coffee": 0,
            "reroll_supply": 0,
            "reroll_on_track": [bool(space["reroll"]) for space in ALTITUDE_TRACKS[scenario["altitude_track"]]],
            "reroll_window": None,
            "kerosene": KEROSENE_START if "kerosene" in scenario["modules"] else None,
            "intern_board": intern_board,
            "extra": {"pilot": [], "copilot": []},
            "extra_seq": 0,
            "hand_size": int(scenario["dice_per_round"]),
            "dice": {"pilot": [], "copilot": []},
            "passed": {"pilot": False, "copilot": False},
            "placed": {"pilot": 0, "copilot": 0},
            "first_player": "pilot",
            "current": "pilot",
            "abilities": list(cfg["abilities"]),
            "ability_state": {"working_together": False, "anticipation": False, "synchronisation": False,
                              "adaptation": {"pilot": False, "copilot": False}},
            "pending": None,
            "final_round": False,
            "phase": "place",
            "ready": [],
            "rematch_ready": [],
            "round_report": None,
            "result": None,
            "speed": None,
            "log": [],
            "step": 0,
            "game_over": False,
        }
        _begin_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        role = _role_of(state, player_id)
        if role is None:
            return []
        if state["game_over"]:
            return [] if player_id in state["rematch_ready"] else ["play_again"]
        if state["phase"] == "round_end":
            return [] if player_id in state["ready"] else ["next_round"]
        pending = state["pending"]
        if pending:
            return ["ability"] if pending["from"] != role else []
        window = state["reroll_window"]
        if window:
            return [] if window[role] else ["reroll"]
        if state["current"] != role:
            return []
        actions = ["place"]
        if _unplaced(state, role) == 0:
            actions.append("pass")
        if state["reroll_supply"] > 0 and _unplaced(state, role) > 0:
            actions.append("reroll")
        for name in state["abilities"]:
            if _ability_available(state, role, name):
                actions.append("ability")
                break
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not ACTION_VALIDATOR.is_valid(action):
            return [], "invalid action"
        role = _role_of(state, player_id)
        if role is None:
            return [], "unknown player"
        if action["step"] != state["step"]:
            return [], "this decision is no longer available"
        kind = action["type"]
        if kind not in SkyTeamGame.get_legal_actions(state, player_id):
            return [], "this action is not available right now"
        if kind == "play_again":
            state["rematch_ready"].append(player_id)
            if len(state["rematch_ready"]) >= len(state["player_meta"]):
                fresh = SkyTeamGame.init_game(state["config"], state["player_meta"])
                step = state["step"] + 1
                state.clear()
                state.update(fresh)
                state["step"] = step
            return [], None
        if kind == "next_round":
            state["ready"].append(player_id)
            if len(state["ready"]) >= len(state["player_meta"]):
                state["round"] += 1
                _begin_round(state)
            state["step"] += 1
            return [], None
        if kind == "pass":
            state["passed"][role] = True
            state["step"] += 1
            _advance_turn(state)
            return [], None
        if kind == "reroll":
            indices = action.get("dice") or []
            window = state["reroll_window"]
            if window is None:
                if state["reroll_supply"] <= 0:
                    return [], "no reroll token available"
                state["reroll_supply"] -= 1
                state["reroll_window"] = {"pilot": False, "copilot": False}
            rng = _rng(state, f"reroll:{state['step']}:{role}")
            for index in sorted(set(indices)):
                if not 0 <= index < state["hand_size"] or state["dice"][role][index] is None:
                    return [], "choose dice you have not placed yet"
            for index in sorted(set(indices)):
                state["dice"][role][index] = rng.randint(1, 6)
            state["reroll_window"][role] = True
            _log(state, "reroll", role=role, count=len(set(indices)))
            if all(state["reroll_window"].values()):
                state["reroll_window"] = None
            state["step"] += 1
            return [], None
        if kind == "ability":
            return _apply_ability(state, role, action)
        return _apply_place(state, role, action)

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        role = _role_of(state, viewer_id)
        scenario = state["scenario"]
        altitude = ALTITUDE_TRACKS[scenario["altitude_track"]]
        view = {
            "game_id": "sky_team",
            "step": state["step"],
            "phase": state["phase"],
            "round": state["round"],
            "you": viewer_id,
            "your_role": role,
            "seats": {key: _seat_view(state, key) for key in ROLES},
            "scenario": {
                "id": scenario["id"], "airport": scenario["airport"], "name": scenario["name"],
                "name_zh": scenario["name_zh"], "difficulty": scenario["difficulty"],
                "source": scenario["source"], "modules": list(scenario["modules"]),
                "ability_cards": scenario["ability_cards"], "engines": scenario["engines"],
                "dice_per_round": scenario["dice_per_round"], "auto_advance": scenario["auto_advance"],
                "wind_head_on": scenario["wind_head_on"], "special": scenario.get("special"),
                "special_zh": scenario.get("special_zh"), "track": copy.deepcopy(scenario["track"]),
            },
            "altitude_track": copy.deepcopy(altitude),
            "altitude_index": state["altitude_index"],
            "landing_index": _landing_index(state),
            "position": state["position"],
            "airport_index": _airport_index(state),
            "planes": list(state["planes"]),
            "tokens_left": state["tokens_left"],
            "axis": state["axis"],
            "panel": copy.deepcopy(state["panel"]),
            "ice_level": state["ice_level"],
            "coffee": state["coffee"],
            "reroll_supply": state["reroll_supply"],
            "reroll_on_track": list(state["reroll_on_track"]),
            "reroll_window": copy.deepcopy(state["reroll_window"]),
            "kerosene": state["kerosene"],
            "intern_board": list(state["intern_board"]) if state["intern_board"] is not None else None,
            "first_player": state["first_player"],
            "current": state["current"],
            "final_round": state["final_round"],
            "speed": state["speed"],
            "speed_markers": list(_speed_markers(state)),
            "wind": _wind_value(state),
            "brake_value": _brake_value(state),
            "abilities": list(state["abilities"]),
            "ability_catalog": copy.deepcopy(ABILITIES),
            "module_catalog": copy.deepcopy(MODULE_INFO),
            "ability_state": copy.deepcopy(state["ability_state"]),
            "pending": copy.deepcopy(state["pending"]),
            "ready": list(state["ready"]),
            "rematch_ready": list(state["rematch_ready"]),
            "round_report": copy.deepcopy(state["round_report"]),
            "result": copy.deepcopy(state["result"]),
            "log": copy.deepcopy(state["log"]),
            "game_over": state["game_over"],
            "legal_actions": SkyTeamGame.get_legal_actions(state, viewer_id),
            "dice": {},
            "extra": {},
            "moves": {},
        }
        for key in ROLES:
            mine = key == role
            view["dice"][key] = [
                {"id": f"r{index}", "value": value, "placed": value is None,
                 "locked": index >= state["hand_size"]}
                for index, value in enumerate(state["dice"][key])
            ] if mine else [{"id": f"r{index}", "placed": value is None,
                            "locked": index >= state["hand_size"]}
                           for index, value in enumerate(state["dice"][key])]
            view["extra"][key] = copy.deepcopy(state["extra"][key]) if mine else [
                {"id": item["id"], "kind": item["kind"]} for item in state["extra"][key]]
        if role is not None and not state["game_over"] and state["phase"] == "place":
            view["moves"] = {die["id"]: _moves_for(state, role, die) for die in _available_dice(state, role)}
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        action = _choose_action(state, bot_id)
        if action is None:
            return None
        action["delay_ms"] = 1200 if action["type"] in ("next_round", "play_again") else 650
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)


def _seat_view(state: Dict, role: str) -> Dict:
    player_id = state["seats"][role]
    meta = next((item for item in state["player_meta"] if item["player_id"] == player_id), {})
    return {"player_id": player_id, "name": meta.get("name"), "is_bot": bool(meta.get("is_bot")),
            "role": role, "dice_left": _unplaced(state, role),
            "extra_count": len(state["extra"][role])}


def _moves_for(state: Dict, role: str, die: Dict) -> List[Dict]:
    moves = []
    for space in ALL_SPACES:
        values = _space_values(state, role, space, die["kind"])
        if values is not None:
            moves.append({"space": space, "values": sorted(values)})
    return moves


def _apply_place(state: Dict, role: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    die = _find_die(state, role, action.get("die", ""))
    if die is None:
        return [], "choose one of your own dice"
    coffee = int(action.get("coffee") or 0)
    space = action.get("space", "")
    if coffee and die["kind"] == "intern":
        return [], "intern tokens cannot be adjusted with coffee"
    if coffee and space.startswith("conc"):
        return [], "coffee cannot be used on the concentration spaces"
    if abs(coffee) > state["coffee"]:
        return [], "not enough coffee tokens"
    value = int(die["value"]) + coffee
    if not 1 <= value <= 6:
        return [], "a die cannot wrap around between 1 and 6"
    allowed = _space_values(state, role, space, die["kind"])
    if allowed is None or value not in allowed:
        return [], "that space does not accept this die"
    state["coffee"] -= abs(coffee)
    state["placed"][role] += 1
    _place(state, role, die, space, value)
    state["step"] += 1
    if not state["game_over"]:
        _advance_turn(state)
    return [], None


def _apply_ability(state: Dict, role: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    name = action.get("name", "")
    pending = state["pending"]
    if pending:
        if name != "working_together" or pending["from"] == role:
            return [], "that ability cannot be used right now"
        die_index = action.get("die")
        if not isinstance(die_index, int) or not 0 <= die_index < state["hand_size"]:
            return [], "choose one of your own dice"
        if state["dice"][role][die_index] is None:
            return [], "choose one of your own unplaced dice"
        mine = state["dice"][role][die_index]
        theirs = state["dice"][pending["from"]][pending["index"]]
        state["dice"][role][die_index] = theirs
        state["dice"][pending["from"]][pending["index"]] = mine
        state["pending"] = None
        state["ability_state"]["working_together"] = True
        _log(state, "working_together", roles=[pending["from"], role])
        state["step"] += 1
        return [], None
    if not _ability_available(state, role, name):
        return [], "that ability is not available right now"
    die_index = action.get("die")
    if name in ("adaptation", "anticipation"):
        if not isinstance(die_index, int) or not 0 <= die_index < state["hand_size"]:
            return [], "choose one of your own dice"
        if state["dice"][role][die_index] is None:
            return [], "choose one of your own unplaced dice"
        if name == "adaptation":
            state["dice"][role][die_index] = 7 - state["dice"][role][die_index]
            state["ability_state"]["adaptation"][role] = True
            _log(state, "adaptation", role=role)
        else:
            state["dice"][role][die_index] = _rng(state, f"anticipation:{state['step']}").randint(1, 6)
            state["ability_state"]["anticipation"] = True
            _log(state, "anticipation", role=role)
        state["step"] += 1
        return [], None
    if name == "synchronisation":
        value = _rng(state, f"sync:{state['step']}").randint(1, 6)
        state["extra_seq"] += 1
        state["extra"][role].append({"id": f"x{state['extra_seq']}", "value": value, "kind": "sync"})
        state["ability_state"]["synchronisation"] = True
        _log(state, "synchronisation", role=role, value=value)
        state["step"] += 1
        return [], None
    if name == "working_together":
        if not isinstance(die_index, int) or not 0 <= die_index < state["hand_size"]:
            return [], "choose one of your own dice"
        if state["dice"][role][die_index] is None:
            return [], "choose one of your own unplaced dice"
        state["pending"] = {"kind": "working_together", "from": role, "index": die_index}
        _log(state, "working_together", roles=[role])
        state["step"] += 1
        return [], None
    return [], "unknown ability"


# --------------------------------------------------------------------------- #
# AI partner
# --------------------------------------------------------------------------- #

def _advance_rounds_left(state: Dict) -> int:
    return max(0, _landing_index(state) - state["altitude_index"])


def _rounds_remaining(state: Dict) -> int:
    return _landing_index(state) - state["altitude_index"] + 1


def _turn_limit(state: Dict) -> int:
    """How many spaces the current axis still allows before a turn icon stops it."""
    track = _track(state)
    for offset in range(2):
        index = state["position"] + offset
        if index > _airport_index(state):
            break
        allowed = track[index]["turn"]
        if allowed is not None and state["axis"] not in allowed:
            return offset
    return 2


def _target_advance(state: Dict) -> int:
    scenario = state["scenario"]
    if state["final_round"]:
        return 0
    if scenario["auto_advance"]:
        return 1
    left = _airport_index(state) - state["position"]
    if left <= 0:
        return 0
    rounds_left = _advance_rounds_left(state)
    if rounds_left <= 0:
        return min(2, left)
    low = max(0, left - 2 * (rounds_left - 1))
    high = min(2, left)
    if low > high:
        target = high
    else:
        target = max(low, min(high, int(round(left / rounds_left))))
    if _axis_resolved(state):
        target = min(target, _turn_limit(state))
    return target


def _axis_resolved(state: Dict) -> bool:
    panel = state["panel"]
    return panel["axis"]["pilot"] is not None and panel["axis"]["copilot"] is not None


def _turn_applies(state: Dict) -> bool:
    track = _track(state)
    for offset in range(2):
        index = state["position"] + offset
        if index > _airport_index(state):
            break
        if track[index]["turn"] is not None:
            return True
    return False


def _speed_band(target: int, blue: float, orange: float) -> Tuple[int, int]:
    if target <= 0:
        return (-99, int(blue - 0.5))
    if target == 1:
        return (int(blue + 0.5), int(orange - 0.5))
    return (int(orange + 0.5), 99)


def _axis_cost(state: Dict, axis: int) -> float:
    if abs(axis) >= 3:
        return 120.0
    cost = abs(axis) * 6.0
    target = _target_advance(state)
    if target > 0:
        track = _track(state)
        for offset in range(target):
            index = state["position"] + offset
            if index >= len(track):
                break
            allowed = track[index]["turn"]
            if allowed is not None and axis not in allowed:
                cost += 60.0
    if state["final_round"]:
        cost += abs(axis) * 20.0
    elif _advance_rounds_left(state) <= 2:
        cost += abs(axis) * 10.0
    return cost


def _axis_new(state: Dict, role: str, mine: int, theirs: int) -> int:
    current = state["axis"]
    return current + theirs - mine if role == "pilot" else current + mine - theirs


def _axis_expected_cost(state: Dict, role: str, value: int) -> float:
    panel = state["panel"]
    partner = panel["axis"][_other(role)]
    if partner is not None:
        return _axis_cost(state, _axis_new(state, role, value, partner))
    # The partner answers with their own best die, so weigh each of their
    # options by how attractive it looks from their side of the axis.
    weights = {}
    for candidate in range(1, 7):
        seen = sum(_axis_cost(state, _axis_new(state, role, value, other)) for other in range(1, 7)) / 6.0
        weights[candidate] = 1.0 / (1.0 + seen)
    total = sum(weights[candidate] * _axis_cost(state, _axis_new(state, role, value, candidate))
                for candidate in range(1, 7))
    return total / sum(weights.values())


def _axis_score(state: Dict, role: str, space: str, value: int) -> float:
    if space.split("_")[1] != role:
        return -40.0
    best = min(_axis_expected_cost(state, role, candidate) for candidate in range(1, 7))
    return 12.0 - (_axis_expected_cost(state, role, value) - best)


def _must_clear(state: Dict) -> bool:
    """True when planes on the current position forbid any forward movement."""
    if state["final_round"] or state["planes"][state["position"]] <= 0:
        return False
    return _target_advance(state) > 0 or bool(state["scenario"]["auto_advance"])


def _engine_score(state: Dict, role: str, value: int) -> float:
    panel = state["panel"]
    partner = panel["engine"][_other(role)]
    wind = _wind_value(state)
    if state["final_round"]:
        brake = _brake_value(state)
        if partner is not None:
            return 30.0 if value + partner + wind < brake else -90.0
        good = sum(1 for other in range(1, 7) if value + other + wind < brake)
        return 14.0 + good * 5.0 + (7 - value) * 2.0
    blocked = _must_clear(state)
    blue, orange = _speed_markers(state)
    if blocked:
        # Nothing may move, so both pilots want the lowest engine dice they hold.
        reserve = (7 - value) * 6.0
        if partner is not None:
            return (30.0 + reserve) if value + partner + wind < blue else -500.0
        reachable = any(value + other + wind < blue for other in range(1, 7))
        return (30.0 + reserve) if reachable else -500.0
    low, high = _speed_band(_target_advance(state), blue, orange)
    risk = 0.0
    if _target_advance(state) > 0 and not _axis_resolved(state) and _turn_applies(state):
        risk = 25.0
    if partner is not None:
        total = value + partner + wind
        if low <= total <= high:
            return 30.0 - risk
        return -45.0 - min(abs(total - low), abs(total - high)) - risk
    score = 8.0 - risk
    for other in range(1, 7):
        total = value + other + wind
        if low <= total <= high:
            score += 4.0
        else:
            score -= 6.0
    return score


def _deploy_score(state: Dict, kind: str, index: int) -> float:
    panel = state["panel"]
    if kind == "gear":
        if panel["gear"][index]:
            return -25.0
        missing = 3 - sum(panel["gear"])
        base = 14.0
    elif kind == "flap":
        missing = 4 - sum(panel["flaps"])
        base = 14.0
    elif kind == "brake":
        missing = 3 - sum(panel["brake"])
        base = 16.0 + (8.0 if sum(panel["brake"]) == 0 else 0.0)
    else:
        missing = len(ICE_VALUES) - state["ice_level"]
        base = 18.0
    urgency = 1.0 + (6 - _advance_rounds_left(state)) / 2.0
    score = base * urgency + missing * 1.5
    if (state["scenario"]["engines"] and _target_advance(state) > 0
            and not _engines_resolved(state) and _advance_rounds_left(state) > 2):
        score -= 20.0
    return score


def _engines_resolved(state: Dict) -> bool:
    panel = state["panel"]
    return panel["engine"]["pilot"] is not None and panel["engine"]["copilot"] is not None


def _radio_score(state: Dict, value: int) -> float:
    index = state["position"] + value - 1
    if index > _airport_index(state) or state["planes"][index] <= 0:
        return -6.0
    distance = index - state["position"]
    target = _target_advance(state)
    if distance == 0:
        return 150.0 if target > 0 else 12.0
    if _must_clear(state):
        # Clearing ahead does not unblock the plane, so it stays a side job.
        return 4.0
    if target > 0 and distance == target:
        # Planes on the space the plane is about to occupy block the next round.
        return 42.0
    if target > 0 and distance < target:
        return 26.0
    if state["final_round"] or _advance_rounds_left(state) <= 2:
        # Every plane left on the track loses the landing.
        return 30.0
    return 8.0 + max(0, 6 - distance)


def _kerosene_score(state: Dict, value: int) -> float:
    deficit = 6 * _rounds_remaining(state) - int(state["kerosene"])
    if deficit <= 0:
        return -4.0
    return 7.0 + (6 - value) * 4.0 + min(deficit, 30) * 1.2


def _move_score(state: Dict, role: str, die: Dict, space: str, value: int) -> float:
    panel = state["panel"]
    scenario = state["scenario"]
    unplaced = _unplaced(state, role)
    missing = (1 if panel["axis"][role] is None else 0)
    if scenario["engines"] and panel["engine"][role] is None:
        missing += 1
    forced = unplaced <= missing and die["kind"] == "regular"
    if missing and die["kind"] == "regular":
        base_bonus = 26.0
    else:
        base_bonus = 0.0
    if space in ("axis_pilot", "axis_copilot"):
        score = _axis_score(state, role, space, value)
    elif space in ("engine_pilot", "engine_copilot"):
        score = _engine_score(state, role, value)
    elif space.startswith("gear"):
        score = _deploy_score(state, "gear", int(space[4:]))
    elif space.startswith("flap"):
        score = _deploy_score(state, "flap", int(space[4:]))
    elif space.startswith("brake"):
        score = _deploy_score(state, "brake", int(space[5:]))
    elif space in ("ice_top", "ice_bottom"):
        score = _deploy_score(state, "ice", 0)
    elif space in ("radio_p0", "radio_c0", "radio_c1"):
        score = _radio_score(state, value)
    elif space.startswith("conc"):
        score = 4.0 + (COFFEE_MAX - state["coffee"]) * 3.0
    elif space == "kerosene":
        score = _kerosene_score(state, value)
    elif space == "intern":
        score = 9.0
    else:
        score = -50.0
    if space in (f"axis_{role}", f"engine_{role}"):
        score += 1000000.0 if forced else base_bonus
    if space == f"axis_{role}" and panel["axis"][_other(role)] is None:
        # Leading with the axis lets the partner answer with a die that levels it.
        score += 40.0
    if die["kind"] == "regular" and _must_clear(state) and not _engines_resolved(state):
        # Keep the low dice for an engine total that keeps the plane on the ground,
        # and keep a 1 for the radio that can clear the current position.
        if space == f"engine_{role}":
            score += 60.0
        elif not space.startswith("radio") and space != f"axis_{role}":
            score -= (7 - int(die["value"])) * 2.5
        if int(die["value"]) == 1 and not space.startswith("radio"):
            score -= 60.0
    elif die["kind"] == "regular" and int(die["value"]) == 1 and not space.startswith("radio"):
        # A 1 is the only die that clears the current position, so keep one handy.
        if any(state["planes"][state["position"] + offset]
               for offset in range(0, 3) if state["position"] + offset <= _airport_index(state)):
            score -= 40.0
    if die["kind"] == "sync":
        score += 2.0
    return score


def _loses_after(state: Dict, role: str, die_id: str, space: str, coffee: int) -> bool:
    """Would this placement end the game on the spot?"""
    trial = copy.deepcopy(state)
    die = _find_die(trial, role, die_id)
    if die is None:
        return False
    value = int(die["value"]) + coffee
    trial["coffee"] -= abs(coffee)
    _place(trial, role, die, space, value)
    return bool(trial["game_over"])


def _best_move(state: Dict, role: str) -> Optional[Tuple[str, str, int, float]]:
    best = None
    for die in _available_dice(state, role):
        for move in _moves_for(state, role, die):
            for coffee in _coffee_options(state, die, move["space"]):
                value = int(die["value"]) + coffee
                if value not in move["values"]:
                    continue
                score = _move_score(state, role, die, move["space"], value) - abs(coffee) * 3.0
                if _loses_after(state, role, die["id"], move["space"], coffee):
                    score -= 100000.0
                candidate = (score, die["id"], move["space"], coffee)
                if best is None or candidate[0] > best[0]:
                    best = candidate
    if best is None:
        return None
    return best[1], best[2], best[3], best[0]


def _coffee_options(state: Dict, die: Dict, space: str) -> List[int]:
    if die["kind"] == "intern" or space.startswith("conc"):
        return [0]
    limit = min(COFFEE_MAX, int(state["coffee"]))
    options = [0]
    for step in range(1, limit + 1):
        options.extend([step, -step])
    return options


def _die_scores(state: Dict, role: str) -> List[Tuple[float, Dict]]:
    scored = []
    for die in _available_dice(state, role):
        best = None
        for move in _moves_for(state, role, die):
            for coffee in _coffee_options(state, die, move["space"]):
                value = int(die["value"]) + coffee
                if value not in move["values"]:
                    continue
                score = _move_score(state, role, die, move["space"], value) - abs(coffee) * 3.0
                if best is None or score > best:
                    best = score
        scored.append((best if best is not None else -99.0, die))
    return scored


def _choose_reroll(state: Dict, role: str) -> List[int]:
    weak = [die for score, die in _die_scores(state, role)
            if die["kind"] == "regular" and score < 6.0]
    if _must_clear(state) and not _engines_resolved(state) and weak:
        # The lowest die is the one that can hold the plane on the ground.
        keep = min(weak, key=lambda die: die["value"])
        weak = [die for die in weak if die["id"] != keep["id"]]
    return sorted(die["index"] for die in weak)


def _choose_action(state: Dict, bot_id: str) -> Optional[Dict]:
    role = _role_of(state, bot_id)
    if role is None:
        return None
    legal = SkyTeamGame.get_legal_actions(state, bot_id)
    if not legal:
        return None
    step = state["step"]
    if "play_again" in legal:
        return {"type": "play_again", "step": step}
    if "next_round" in legal:
        return {"type": "next_round", "step": step}
    if state["pending"]:
        die = next((item for item in _available_dice(state, role) if item["kind"] == "regular"), None)
        if die is None:
            return None
        return {"type": "ability", "name": "working_together", "die": die["index"], "step": step}
    if state["reroll_window"]:
        return {"type": "reroll", "dice": _choose_reroll(state, role), "step": step}
    if _ability_available(state, role, "synchronisation"):
        return {"type": "ability", "name": "synchronisation", "step": step}
    scored = _die_scores(state, role)
    if _ability_available(state, role, "anticipation") and scored:
        worst = min(scored, key=lambda item: item[0])
        if worst[0] < 8.0 and worst[1]["kind"] == "regular":
            return {"type": "ability", "name": "anticipation", "die": worst[1]["index"], "step": step}
    if _ability_available(state, role, "adaptation") and scored:
        worst = min(scored, key=lambda item: item[0])
        if worst[0] < 8.0 and worst[1]["kind"] == "regular":
            return {"type": "ability", "name": "adaptation", "die": worst[1]["index"], "step": step}
    if "reroll" in legal and len(_choose_reroll(state, role)) >= 2:
        return {"type": "reroll", "dice": _choose_reroll(state, role), "step": step}
    if "place" in legal:
        move = _best_move(state, role)
        if move is not None:
            return {"type": "place", "die": move[0], "space": move[1], "coffee": move[2], "step": step}
    if "pass" in legal:
        return {"type": "pass", "step": step}
    return None
