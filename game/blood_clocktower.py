"""Blood on the Clocktower — Trouble Brewing (暗流涌动).

The rules engine owns every deterministic rule: setup counts, the night order,
poisoning, protection, deaths, nominations, voting, execution and win
conditions. Everything a human Storyteller would *judge* is turned into a
bounded decision: the engine lists the legal options, and either the built-in
rule Storyteller or an Agent (game/agent_runtime.py) picks one option id per
decision. An invalid or missing choice falls back to the rule Storyteller for
that decision only, so a model mistake can never break the rules.

Privacy: the Storyteller agent is the one role whose prompt needs the full
Grimoire. That is deliberate and documented in designs/task261.md — whoever
funds the room's Agent credentials is the table's Storyteller.
"""

from __future__ import annotations

import copy
import json
import os
import random
import secrets
import time
from collections import Counter
from typing import Any, Dict, List, Optional, Set, Tuple

from jsonschema import Draft7Validator

from game.agent_runtime import AgentRequest, AgentRole
from game.server_hooks import GameServerHooks, GameTimer

GAME_ID = "blood_clocktower"
_ASSET_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", GAME_ID)

with open(os.path.join(_ASSET_DIR, "roles.json"), encoding="utf-8") as _handle:
    SCRIPT: Dict[str, Any] = json.load(_handle)

ROLES: Dict[str, Dict[str, Any]] = {role["id"]: role for role in SCRIPT["roles"]}
TEAMS: Dict[str, Dict[str, str]] = SCRIPT["teams"]
TEAM_ORDER = {"townsfolk": 0, "outsider": 1, "minion": 2, "demon": 3}
ROLE_ORDER = {role_id: index for index, role_id in enumerate(ROLES)}
TOWNSFOLK = [role_id for role_id, role in ROLES.items() if role["team"] == "townsfolk"]
OUTSIDERS = [role_id for role_id, role in ROLES.items() if role["team"] == "outsider"]
MINIONS = [role_id for role_id, role in ROLES.items() if role["team"] == "minion"]
DEMONS = [role_id for role_id, role in ROLES.items() if role["team"] == "demon"]
GOOD_ROLES = TOWNSFOLK + OUTSIDERS
ROLE_CATALOG = [
    {
        "id": role["id"], "zh": role["zh"], "en": role["en"], "team": role["team"],
        "emoji": role["emoji"], "ability_zh": role["ability_zh"], "ability_en": role["ability_en"],
    }
    for role in SCRIPT["roles"]
]

# (townsfolk, outsiders, minions, demons) by player count — Trouble Brewing.
BASE_COUNTS: Dict[int, Tuple[int, int, int, int]] = {
    5: (3, 0, 1, 1), 6: (3, 1, 1, 1), 7: (5, 0, 1, 1), 8: (5, 1, 1, 1), 9: (5, 2, 1, 1),
    10: (7, 0, 2, 1), 11: (7, 1, 2, 1), 12: (7, 2, 2, 1), 13: (9, 0, 3, 1), 14: (9, 1, 3, 1), 15: (9, 2, 3, 1),
}

STORYTELLER_MODES = ("rules", "agent")
DEFAULT_CONFIG: Dict[str, Any] = {
    "storyteller": "rules",
    "day_seconds": 480,
    "night_seconds": 120,
    "vote_seconds": 60,
    "review_seconds": 180,
    "seed": None,
}
PHASES = ("storyteller", "night", "night_rk", "dawn_review", "day", "dusk_review", "game_over")
ACTION_TYPES = ("night_action", "ravenkeeper", "next_round", "claim", "nominate", "vote", "slay", "end_day")
INFO_ROLES = ("washerwoman", "librarian", "investigator", "chef", "empath",
              "fortune_teller", "undertaker", "ravenkeeper", "spy")

CONFIG_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "storyteller": {"enum": list(STORYTELLER_MODES)},
        "day_seconds": {"type": "integer", "minimum": 0, "maximum": 3600},
        "night_seconds": {"type": "integer", "minimum": 0, "maximum": 1800},
        "vote_seconds": {"type": "integer", "minimum": 0, "maximum": 600},
        "review_seconds": {"type": "integer", "minimum": 0, "maximum": 1800},
        "seed": {"type": ["integer", "null"], "minimum": 0},
    },
}
ACTION_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["type", "game_token", "window_id"],
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "game_token": {"type": "string"},
        "window_id": {"type": "integer", "minimum": 0},
        "targets": {"type": "array", "items": {"type": "string"}, "maxItems": 2},
        "target": {"type": ["string", "null"]},
        "role": {"type": ["string", "null"]},
        "choice": {"enum": ["yes", "no", None]},
    },
}
_CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)
_ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)


# --- small helpers -----------------------------------------------------------

def _now_ms() -> int:
    return int(time.time() * 1000)


def _rand(state: Dict, tag: str = "") -> random.Random:
    state["rng_counter"] = int(state.get("rng_counter", 0)) + 1
    return random.Random(f"{state['seed']}:{state['rng_counter']}:{tag}")


def _alive(state: Dict) -> List[str]:
    return [pid for pid in state["turn_order"] if state["players"][pid]["alive"]]


def _seat(state: Dict, pid: str) -> int:
    return state["turn_order"].index(pid) + 1


def _name(state: Dict, pid: str) -> str:
    return state["players"][pid]["name"]


def _tag(state: Dict, pid: str) -> str:
    return f"{_seat(state, pid)}号 {_name(state, pid)}"


def _team(state: Dict, pid: str) -> str:
    return ROLES[state["players"][pid]["role"]]["team"]


def _is_evil(state: Dict, pid: str) -> bool:
    return _team(state, pid) in ("minion", "demon")


def _role_zh(role_id: str) -> str:
    return ROLES[role_id]["zh"]


def _role_en(role_id: str) -> str:
    return ROLES[role_id]["en"]


def _bump(state: Dict) -> None:
    state["window_id"] += 1


def _log(state: Dict, zh: str, en: str, kind: str = "info") -> None:
    state["log"].append({
        "day": state["day"], "night": state["night"], "kind": kind, "zh": zh, "en": en,
    })
    del state["log"][:-120]


def _enter(state: Dict, phase: str) -> None:
    state["phase"] = phase
    _bump(state)
    state["ready"] = []
    state["review_deadline_ms"] = None
    state["night_deadline_ms"] = None
    if phase in ("dawn_review", "dusk_review") and state["config"]["review_seconds"] > 0:
        state["review_deadline_ms"] = _now_ms() + state["config"]["review_seconds"] * 1000


def _poisoned(state: Dict, pid: str, context: str) -> bool:
    mark = state["players"][pid].get("poison_night")
    if mark is None:
        return False
    return mark == (state["night"] if context == "night" else state["day"])


def _healthy(state: Dict, pid: str, context: str) -> bool:
    player = state["players"][pid]
    return player["role"] != "drunk" and not _poisoned(state, pid, context)


def _kill(state: Dict, pid: str, cause: str) -> bool:
    player = state["players"][pid]
    if not player["alive"]:
        return False
    player["alive"] = False
    player["death"] = {
        "day": state["day"], "night": state["night"],
        "phase": "night" if cause == "night" else "day", "cause": cause,
    }
    return True


def _living_demon(state: Dict) -> Optional[str]:
    return next((pid for pid in _alive(state) if state["players"][pid]["role"] == "imp"), None)


def _make_imp(state: Dict, pid: str) -> None:
    player = state["players"][pid]
    player["role"] = "imp"
    player["believed"] = "imp"


def _finish(state: Dict, team: str, zh: str, en: str) -> None:
    state["game_over"] = True
    state["winning_team"] = team
    state["win_reason"] = {"zh": zh, "en": en}
    state["winner"] = [
        pid for pid in state["turn_order"]
        if (_is_evil(state, pid) if team == "evil" else not _is_evil(state, pid))
    ]
    state["vote"] = None
    state["pending_storyteller"] = None
    state["day_state"]["deadline_ms"] = None
    state["phase"] = "game_over"
    _bump(state)
    state["ready"] = []
    state["review_deadline_ms"] = None
    state["night_deadline_ms"] = None
    _log(state, zh, en, kind="end")


def _check_win(state: Dict, context: str) -> bool:
    """Return True when the game is over. Good wins are checked before evil."""
    if state["game_over"]:
        return True
    alive = _alive(state)
    if _living_demon(state) is None:
        takeover = next(
            (pid for pid in alive
             if state["players"][pid]["role"] == "scarlet_woman" and _healthy(state, pid, context)),
            None,
        )
        if takeover is not None and len(alive) >= 5:
            _make_imp(state, takeover)
            state["setup"]["takeover"] = takeover
            return False
        _finish(state, "good", "恶魔死亡，善良阵营获胜。", "The Demon is dead. Good wins.")
        return True
    if len(alive) <= 2:
        _finish(state, "evil", "仅剩两名玩家存活，邪恶阵营获胜。", "Only two players live. Evil wins.")
        return True
    return False


# --- registration (Spy / Recluse) -------------------------------------------

def _registered_spy(state: Dict, pool: List[str]) -> Optional[str]:
    return next((pid for pid in pool if state["players"][pid]["role"] == "spy"
                 and _healthy(state, pid, "night")), None)


def _registered_recluse(state: Dict, pool: List[str]) -> Optional[str]:
    return next((pid for pid in pool if state["players"][pid]["role"] == "recluse"
                 and _healthy(state, pid, "night")), None)


def _registration_variants(state: Dict, pool: List[str]) -> List[frozenset]:
    """Every evil-set the pool can produce once Spy / Recluse registrations vary."""
    base = {pid for pid in pool if _is_evil(state, pid)}
    spy = _registered_spy(state, pool)
    recluse = _registered_recluse(state, pool)
    variants = set()
    for spy_evil in ((True, False) if spy else (True,)):
        for recluse_evil in ((False, True) if recluse else (False,)):
            evil = set(base)
            if spy and not spy_evil:
                evil.discard(spy)
            if recluse and recluse_evil:
                evil.add(recluse)
            variants.add(frozenset(evil))
    return sorted(variants, key=lambda item: (len(item), sorted(item)))


def _chef_count(order: List[str], evil: frozenset) -> int:
    size = len(order)
    if size < 2:
        return 0
    return sum(1 for index in range(size)
               if order[index] in evil and order[(index + 1) % size] in evil)


def _alive_neighbors(state: Dict, pid: str) -> List[str]:
    alive = _alive(state)
    if pid not in alive or len(alive) < 2:
        return []
    index = alive.index(pid)
    size = len(alive)
    pair = {alive[(index - 1) % size], alive[(index + 1) % size]}
    return sorted(pair, key=lambda member: state["turn_order"].index(member))


# --- setup -------------------------------------------------------------------

def _composition_label(roles: List[str]) -> str:
    parts = []
    for team in ("townsfolk", "outsider", "minion", "demon"):
        names = [_role_zh(role) for role in roles if ROLES[role]["team"] == team]
        if names:
            parts.append(f"{TEAMS[team]['zh']}：{'、'.join(names)}")
    return " ｜ ".join(parts)


def _composition_options(state: Dict, count: int) -> List[Dict[str, Any]]:
    townsfolk, outsiders, minions, _demons = BASE_COUNTS[count]
    rng = _rand(state, "composition")
    options: List[Dict[str, Any]] = []
    seen = set()
    for _attempt in range(240):
        if len(options) >= 8:
            break
        minion_roles = rng.sample(MINIONS, minions)
        extra = 2 if "baron" in minion_roles else 0
        if townsfolk - extra < 1 or outsiders + extra > len(OUTSIDERS):
            continue
        roles = (["imp"] + minion_roles
                 + rng.sample(OUTSIDERS, outsiders + extra)
                 + rng.sample(TOWNSFOLK, townsfolk - extra))
        key = tuple(sorted(roles))
        if key in seen:
            continue
        seen.add(key)
        roles.sort(key=lambda role: (TEAM_ORDER[ROLES[role]["team"]], ROLE_ORDER[role]))
        options.append({"truthful": True, "payload": {"roles": roles}, "label": _composition_label(roles)})
    return options


def _start_setup(state: Dict) -> None:
    count = len(state["turn_order"])
    options = _composition_options(state, count)
    decision = _decision("setup:composition", "composition", None, True, options, None, cap=8)
    if decision is None:
        raise ValueError("No legal Trouble Brewing composition for this player count.")
    _run_storyteller(state, "composition", [decision])


def _assign_roles(state: Dict, roles: List[str]) -> None:
    rng = _rand(state, "seats")
    deck = list(roles)
    rng.shuffle(deck)
    for pid, role in zip(state["turn_order"], deck):
        player = state["players"][pid]
        player["role"] = role
        player["believed"] = role
    state["setup"]["composition"] = list(roles)


def _setup_detail_decisions(state: Dict) -> List[Dict[str, Any]]:
    composition = state["setup"]["composition"]
    players = state["players"]
    decisions: List[Dict[str, Any]] = []
    if "drunk" in composition:
        drunk_pid = next(pid for pid in state["turn_order"] if players[pid]["role"] == "drunk")
        candidates = [role for role in TOWNSFOLK if role not in composition]
        options = [{"truthful": True, "payload": {"role": role},
                    "label": f"{_tag(state, drunk_pid)} 以为自己是{_role_zh(role)}"} for role in candidates]
        decisions.append(_decision("setup:drunk", "drunk_role", drunk_pid, True, options, None, cap=13))
    if "fortune_teller" in composition:
        ft_pid = next(pid for pid in state["turn_order"] if players[pid]["role"] == "fortune_teller")
        candidates = [pid for pid in state["turn_order"] if pid != ft_pid and not _is_evil(state, pid)]
        options = [{"truthful": True, "payload": {"player_id": pid},
                    "label": f"{_tag(state, pid)} 是占卜师的红鲱鱼"} for pid in candidates]
        decisions.append(_decision("setup:red_herring", "red_herring", ft_pid, True, options, None, cap=15))
    if len(state["turn_order"]) >= 7:
        pool = [role for role in GOOD_ROLES if role not in composition]
        rng = _rand(state, "bluffs")
        triples: List[Dict[str, Any]] = []
        seen = set()
        for _attempt in range(60):
            if len(triples) >= 6 or len(pool) < 3:
                break
            roles = sorted(rng.sample(pool, 3), key=lambda role: ROLE_ORDER[role])
            key = tuple(roles)
            if key in seen:
                continue
            seen.add(key)
            triples.append({"truthful": True, "payload": {"roles": roles},
                            "label": "恶魔伪装：" + "、".join(_role_zh(role) for role in roles)})
        if triples:
            decisions.append(_decision("setup:bluffs", "bluffs", _living_demon(state), True, triples, None, cap=6))
    return [decision for decision in decisions if decision is not None]


# --- Storyteller plumbing ----------------------------------------------------

def _decision(decision_id: str, kind: str, player_id: Optional[str], healthy: bool,
              truthful: List[Dict[str, Any]], false: Optional[List[Dict[str, Any]]] = None,
              cap: int = 8) -> Optional[Dict[str, Any]]:
    """Build one bounded decision: every option is a full, ready-to-deliver payload."""
    options: List[Dict[str, Any]] = []
    for item in list(truthful)[:cap]:
        options.append({"id": f"o{len(options) + 1}", "truthful": True,
                        "label": item["label"], "payload": item["payload"]})
    if not healthy:
        for item in list(false or [])[:4]:
            options.append({"id": f"o{len(options) + 1}", "truthful": False,
                            "label": item["label"], "payload": item["payload"]})
    if not options:
        return None
    return {"id": decision_id, "kind": kind, "player_id": player_id,
            "healthy": bool(healthy), "options": options}


def _rule_choice(decision: Dict[str, Any], rng: random.Random) -> str:
    options = decision["options"]
    truthful = [option for option in options if option["truthful"]]
    false = [option for option in options if not option["truthful"]]
    if decision.get("healthy", True) or not false:
        pool = truthful or options
    elif rng.random() < 0.8:
        pool = false
    else:
        pool = options
    return rng.choice(pool)["id"]


def _rule_storyteller(state: Dict, pending: Dict[str, Any]) -> Dict[str, Any]:
    rng = _rand(state, pending["key"])
    return {"choices": {decision["id"]: _rule_choice(decision, rng)
                        for decision in pending["decisions"]},
            "note": ""}


def _run_storyteller(state: Dict, kind: str, decisions: List[Dict[str, Any]]) -> None:
    state["storyteller_seq"] += 1
    key = f"storyteller:{kind}:{state['game_token']}:{state['storyteller_seq']}"
    pending = {"key": key, "kind": kind, "decisions": decisions}
    state["pending_storyteller"] = pending
    if state["storyteller_mode"] == "agent":
        state["phase"] = "storyteller"
        _bump(state)
        return
    _apply_storyteller(state, pending, _rule_storyteller(state, pending), source="rules")


def _apply_storyteller(state: Dict, pending: Dict[str, Any], output: Any, source: str) -> List[Dict]:
    current = state.get("pending_storyteller")
    if not current or current.get("key") != pending.get("key"):
        return []
    choices = output.get("choices") if isinstance(output, dict) else {}
    note = output.get("note") if isinstance(output, dict) else ""
    resolved: Dict[str, Dict[str, Any]] = {}
    fallbacks: List[str] = []
    for decision in pending["decisions"]:
        by_id = {option["id"]: option for option in decision["options"]}
        chosen = choices.get(decision["id"]) if isinstance(choices, dict) else None
        if chosen not in by_id:
            chosen = _rule_choice(decision, _rand(state, decision["id"]))
            fallbacks.append(decision["id"])
        resolved[decision["id"]] = by_id[chosen]
    state["storyteller_log"].append({
        "key": pending["key"], "kind": pending["kind"], "source": source,
        "night": state["night"], "day": state["day"],
        "choices": {decision_id: option["payload"] for decision_id, option in resolved.items()},
        "truthful": {decision_id: option["truthful"] for decision_id, option in resolved.items()},
        "fallbacks": fallbacks,
        "note": str(note or "").strip()[:160],
    })
    del state["storyteller_log"][:-60]
    state["pending_storyteller"] = None
    _apply_decisions(state, pending["kind"], pending["decisions"], resolved)
    state["revision"] += 1
    _after_storyteller(state, pending["kind"])
    return [{"type": "boc:storyteller", "payload": {"kind": pending["kind"], "source": source}}]


def _apply_decisions(state: Dict, kind: str, decisions: List[Dict[str, Any]],
                     resolved: Dict[str, Dict[str, Any]]) -> None:
    if kind == "composition":
        _assign_roles(state, resolved["setup:composition"]["payload"]["roles"])
        return
    if kind == "setup":
        for decision in decisions:
            payload = resolved[decision["id"]]["payload"]
            if decision["kind"] == "drunk_role":
                state["setup"]["drunk_role"] = payload["role"]
                state["players"][decision["player_id"]]["believed"] = payload["role"]
            elif decision["kind"] == "red_herring":
                state["setup"]["red_herring"] = payload["player_id"]
            elif decision["kind"] == "bluffs":
                state["setup"]["bluffs"] = list(payload["roles"])
        return
    if kind == "kill":
        result = state["night_result"]
        for decision in decisions:
            payload = resolved[decision["id"]]["payload"]
            if decision["kind"] == "mayor_redirect":
                result["redirect"] = payload.get("redirect")
            elif decision["kind"] == "starpass":
                result["new_imp"] = payload.get("new_imp")
        return
    if kind == "info":
        for decision in decisions:
            _deliver(state, decision["player_id"], decision["kind"],
                     resolved[decision["id"]]["payload"])


def _after_storyteller(state: Dict, kind: str) -> None:
    if kind == "composition":
        details = _setup_detail_decisions(state)
        if details:
            _run_storyteller(state, "setup", details)
        else:
            _begin_night(state)
    elif kind == "setup":
        _begin_night(state)
    elif kind == "kill":
        _after_kill(state)
    elif kind == "info":
        _after_info(state)


# --- agent hooks -------------------------------------------------------------

AGENT_RULES = (
    "《血染钟楼：暗流涌动》。你是说书人，规则引擎已经算好所有合法结果。"
    "你的任务是对每个待定裁决从给定选项中挑一个 option id。\n"
    "规则要点：\n"
    "1. 每个裁决的 options 都是可以直接下发给玩家的完整结果，id 形如 o1、o2。\n"
    "2. healthy=true 表示该玩家清醒且能力有效，只能选 truthful=true 的选项。\n"
    "3. healthy=false 表示该玩家醉酒或中毒，可以选 truthful=false 的选项来制造合理误导。\n"
    "4. 说书人的目标是让局面有推理空间：给清醒玩家的真信息尽量有区分度，"
    "给醉酒或中毒玩家的假信息尽量像真的，但不要让邪恶阵营无条件获胜。\n"
    "5. 不要编造不存在的 id，不要输出选项之外的隐藏信息。"
)


def _agent_context(state: Dict, pending: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "script": SCRIPT["script"],
        "kind": pending["kind"],
        "night": state["night"],
        "day": state["day"],
        "alive_count": len(_alive(state)),
        "grimoire": _grimoire(state, hidden=True),
        "setup": {
            "drunk_role": state["setup"].get("drunk_role"),
            "red_herring": state["setup"].get("red_herring"),
            "bluffs": state["setup"].get("bluffs"),
        },
        "recent_log": state["log"][-8:],
        "decisions": [
            {
                "id": decision["id"],
                "kind": decision["kind"],
                "player_id": decision["player_id"],
                "player_name": (_name(state, decision["player_id"])
                                if decision["player_id"] in state["players"] else None),
                "healthy": decision["healthy"],
                "options": [
                    {"id": option["id"], "truthful": option["truthful"],
                     "label": option["label"], "payload": option["payload"]}
                    for option in decision["options"]
                ],
            }
            for decision in pending["decisions"]
        ],
    }


def _agent_request(state: Dict, players) -> Optional[AgentRequest]:
    pending = state.get("pending_storyteller")
    if not pending or state.get("storyteller_mode") != "agent" or state.get("game_over"):
        return None
    return AgentRequest(
        role=STORYTELLER_ROLE.name,
        key=pending["key"],
        round={"kind": pending["kind"], "night": state["night"], "day": state["day"]},
        prompt=("请为每个裁决挑选一个 option id。对 healthy=true 的玩家必须选择 truthful=true 的选项，"
                "对醉酒或中毒玩家可以选择 truthful=false 的选项。"),
        context=_agent_context(state, pending),
    )


def _agent_apply(state: Dict, request: AgentRequest, output: Any) -> List[Dict]:
    pending = state.get("pending_storyteller")
    if not pending or request.role != STORYTELLER_ROLE.name or request.key != pending.get("key"):
        return []
    source = "agent" if state.get("storyteller_mode") == "agent" else "fallback"
    return _apply_storyteller(state, pending, output, source=source)


def _storyteller_fallback(state: Dict, request: AgentRequest) -> Dict[str, Any]:
    """Removing the Agent mid-game hands the Storyteller chair back to the rules."""
    state["storyteller_mode"] = "rules"
    pending = state.get("pending_storyteller")
    if not pending:
        return {"choices": {}, "note": ""}
    return _rule_storyteller(state, pending)


STORYTELLER_ROLE = AgentRole(
    name="storyteller",
    responsibility=(
        "你是《血染钟楼》（暗流涌动）的说书人。规则引擎负责所有合法性、夜间结算和胜负，"
        "你只在给定选项里做有界裁决，让每一局都有推理空间且不破坏规则。"
    ),
    output="structured",
    schema={
        "type": "object",
        "properties": {
            "choices": {"type": "object", "additionalProperties": {"type": "string"}},
            "note": {"type": "string", "maxLength": 160},
        },
        "required": ["choices"],
        "additionalProperties": False,
    },
    required=False,
    fallback=_storyteller_fallback,
    max_retries=2,
)


def _start_guard(room, player_id: str, data: Dict, context) -> Optional[str]:
    """The Agent Storyteller may only start once the room's Agent is ready."""
    submitted = data.get("config") if isinstance(data, dict) else None
    room_config = getattr(room, "game_config", None)
    mode = submitted.get("storyteller") if isinstance(submitted, dict) else None
    if mode is None and isinstance(room_config, dict):
        mode = room_config.get("storyteller")
    if mode != "agent":
        return None
    if getattr(room, "agent_enabled", False) and getattr(room, "agent_config", None) is not None:
        return None
    return ("The Agent Storyteller needs the room's Agent turned on and configured. "
            "Turn it on in the room settings first.")


# --- night -------------------------------------------------------------------

def _night_actor_kind(state: Dict, pid: str) -> Optional[str]:
    player = state["players"][pid]
    if not player["alive"]:
        return None
    role = player["believed"]
    if role in ("poisoner", "monk", "imp", "fortune_teller") and state["night"] >= 2:
        return role
    if role == "butler":
        return "butler"
    return None


def _begin_night(state: Dict) -> None:
    state["night"] += 1
    state["last_night_actions"] = state["night_actions"]
    state["night_actions"] = {}
    state["night_actors"] = [pid for pid in _alive(state) if _night_actor_kind(state, pid)]
    state["night_result"] = {"kill": None, "starpass": False, "redirect": None, "new_imp": None,
                             "deaths": [], "rk_player": None, "rk_target": None, "poisoned": None}
    state["rk_actor"] = None
    _enter(state, "night")
    if state["config"]["night_seconds"] > 0:
        state["night_deadline_ms"] = _now_ms() + state["config"]["night_seconds"] * 1000
    _log(state, f"第 {state['night']} 夜降临。", f"Night {state['night']} falls.")
    if not state["night_actors"]:
        _resolve_night_actions(state)


def _resolve_night_actions(state: Dict) -> None:
    night = state["night"]
    players = state["players"]
    actions = state["night_actions"]
    alive = _alive(state)
    result = state["night_result"]
    result.update(kill=None, starpass=False, redirect=None, new_imp=None, deaths=[],
                  rk_player=None, rk_target=None, poisoned=None)
    state["night_deadline_ms"] = None

    # 1. The Poisoner acts first; tonight's poison covers the rest of the night and tomorrow.
    poisoner = next((pid for pid in alive if players[pid]["role"] == "poisoner"), None)
    if poisoner and poisoner in actions and _healthy(state, poisoner, "night"):
        targets = actions[poisoner].get("targets") or []
        if targets and targets[0] in players and players[targets[0]]["alive"]:
            players[targets[0]]["poison_night"] = night
            result["poisoned"] = targets[0]

    # 2. Monk protection, then the Imp's kill.
    monk = next((pid for pid in alive if players[pid]["role"] == "monk"), None)
    monk_target = None
    if monk and monk in actions and _healthy(state, monk, "night"):
        targets = actions[monk].get("targets") or []
        if targets:
            monk_target = targets[0]
    imp = next((pid for pid in alive if players[pid]["role"] == "imp"), None)
    imp_target = None
    if imp and imp in actions and _healthy(state, imp, "night"):
        targets = actions[imp].get("targets") or []
        if targets:
            imp_target = targets[0]
    if imp_target:
        protected = monk_target == imp_target
        soldier = players[imp_target]["role"] == "soldier" and _healthy(state, imp_target, "night")
        if not protected and not soldier:
            result["kill"] = imp_target
            result["starpass"] = imp_target == imp

    # 3. Optional Storyteller rulings on the kill.
    decisions: List[Dict[str, Any]] = []
    kill = result["kill"]
    if kill and players[kill]["role"] == "mayor" and _healthy(state, kill, "night"):
        others = [pid for pid in alive if pid != kill]
        if others:
            options = [{"id": "o1", "truthful": True, "payload": {"redirect": None},
                        "label": f"{_tag(state, kill)} 照常死亡"}]
            for index, pid in enumerate(others, start=2):
                options.append({"id": f"o{index}", "truthful": True, "payload": {"redirect": pid},
                                "label": f"由 {_tag(state, pid)} 代替市长死亡"})
            decisions.append({"id": f"kill:mayor:{night}", "kind": "mayor_redirect",
                              "player_id": kill, "healthy": True, "options": options})
    if result["starpass"]:
        minions = [pid for pid in _alive(state) if players[pid]["role"] in MINIONS]
        if minions:
            options = [{"id": f"o{index}", "truthful": True, "payload": {"new_imp": pid},
                        "label": f"{_tag(state, pid)} 成为新的小恶魔"}
                       for index, pid in enumerate(minions, start=1)]
            decisions.append({"id": f"kill:starpass:{night}", "kind": "starpass",
                              "player_id": imp, "healthy": True, "options": options})
    if decisions:
        _run_storyteller(state, "kill", decisions)
    else:
        _after_kill(state)


def _after_kill(state: Dict) -> None:
    players = state["players"]
    result = state["night_result"]
    victim = result.get("redirect") or result.get("kill")
    deaths: List[str] = []
    if victim and _kill(state, victim, "night"):
        deaths.append(victim)
    result["deaths"] = deaths
    result["victim"] = victim
    state["last_kill"] = {"night": state["night"], "target": victim, "died": bool(deaths)}
    if result.get("starpass") and result.get("new_imp"):
        _make_imp(state, result["new_imp"])
    if deaths:
        for pid in deaths:
            _log(state, f"第 {state['night']} 夜，{_tag(state, pid)} 死亡。",
                 f"Night {state['night']}: {_tag(state, pid)} died.")
    else:
        _log(state, f"第 {state['night']} 夜无人死亡。", f"Night {state['night']}: nobody died.")
    if _check_win(state, "night"):
        return
    if victim and players[victim]["believed"] == "ravenkeeper":
        targets = [pid for pid in _alive(state) if pid != victim]
        if targets:
            result["rk_player"] = victim
            state["rk_actor"] = victim
            _enter(state, "night_rk")
            if state["config"]["night_seconds"] > 0:
                state["night_deadline_ms"] = _now_ms() + state["config"]["night_seconds"] * 1000
            return
    _start_info(state)


def _start_info(state: Dict) -> None:
    decisions = _info_decisions(state)
    if decisions:
        _run_storyteller(state, "info", decisions)
    else:
        _after_info(state)


def _after_info(state: Dict) -> None:
    _deliver_fixed_info(state)
    deaths = (state.get("night_result") or {}).get("deaths", [])
    state["last_dawn"] = {"night": state["night"], "deaths": list(deaths)}
    _enter(state, "dawn_review")
    _log(state, f"第 {state['night']} 夜结束，天亮了。", f"Night {state['night']} ends. Dawn breaks.")


# --- information decisions ---------------------------------------------------

def _pair_label(state: Dict, pair: List[str], role: str) -> str:
    return f"{_tag(state, pair[0])} 与 {_tag(state, pair[1])} 之一是{_role_zh(role)}"


def _pair_options(state: Dict, rng: random.Random, holder: str, role: str,
                  pool: List[str], partner_cap: int = 3) -> List[Dict[str, Any]]:
    partners = [pid for pid in pool if pid != holder]
    rng.shuffle(partners)
    out = []
    for partner in partners[:partner_cap]:
        pair = [holder, partner]
        if rng.random() < 0.5:
            pair.reverse()
        out.append({"truthful": True, "payload": {"role": role, "players": pair},
                    "label": _pair_label(state, pair, role)})
    return out


def _false_pair_options(state: Dict, rng: random.Random, role_pool: List[str],
                        pool: List[str], avoid: Tuple[str, ...] = (),
                        want: int = 4) -> List[Dict[str, Any]]:
    out = []
    seen = set()
    for _attempt in range(40):
        if len(out) >= want or len(pool) < 2:
            break
        pair = rng.sample(pool, 2)
        role = rng.choice(role_pool)
        key = (tuple(sorted(pair)), role)
        if key in seen:
            continue
        if any(state["players"][pid]["role"] == role for pid in pair):
            continue
        if any(pid in avoid for pid in pair):
            continue
        seen.add(key)
        out.append({"truthful": False, "payload": {"role": role, "players": pair},
                    "label": _pair_label(state, pair, role)})
    return out


def _decision_washerwoman(state: Dict, pid: str, healthy: bool) -> Optional[Dict[str, Any]]:
    rng = _rand(state, f"washerwoman:{pid}")
    alive = _alive(state)
    truthful: List[Dict[str, Any]] = []
    for holder in alive:
        role = state["players"][holder]["role"]
        if ROLES[role]["team"] == "townsfolk":
            truthful.extend(_pair_options(state, rng, holder, role, alive))
    spy = _registered_spy(state, alive)
    if spy:
        for role in rng.sample(TOWNSFOLK, 2):
            truthful.extend(_pair_options(state, rng, spy, role, alive, partner_cap=1))
    rng.shuffle(truthful)
    false = _false_pair_options(state, rng, TOWNSFOLK, alive) if not healthy else []
    return _decision(f"info:washerwoman:{pid}:{state['night']}", "washerwoman", pid,
                     healthy, truthful, false)


def _decision_librarian(state: Dict, pid: str, healthy: bool) -> Optional[Dict[str, Any]]:
    rng = _rand(state, f"librarian:{pid}")
    alive = _alive(state)
    outsiders = [pid for pid in alive if _team(state, pid) == "outsider"]
    truthful: List[Dict[str, Any]] = []
    if not outsiders:
        truthful.append({"truthful": True, "payload": {"role": None, "players": []},
                         "label": "场上没有外来者"})
    else:
        for holder in outsiders:
            truthful.extend(_pair_options(state, rng, holder, state["players"][holder]["role"], alive))
    spy = _registered_spy(state, alive)
    if spy:
        for role in rng.sample(OUTSIDERS, 2):
            truthful.extend(_pair_options(state, rng, spy, role, alive, partner_cap=1))
    rng.shuffle(truthful)
    false: List[Dict[str, Any]] = []
    if not healthy:
        if outsiders:
            false.append({"truthful": False, "payload": {"role": None, "players": []},
                          "label": "场上没有外来者（假）"})
        false.extend(_false_pair_options(state, rng, OUTSIDERS, alive,
                                         avoid=(spy,) if spy else ()))
    return _decision(f"info:librarian:{pid}:{state['night']}", "librarian", pid,
                     healthy, truthful, false)


def _decision_investigator(state: Dict, pid: str, healthy: bool) -> Optional[Dict[str, Any]]:
    rng = _rand(state, f"investigator:{pid}")
    alive = _alive(state)
    truthful: List[Dict[str, Any]] = []
    for holder in alive:
        role = state["players"][holder]["role"]
        if ROLES[role]["team"] == "minion":
            truthful.extend(_pair_options(state, rng, holder, role, alive))
    spy = _registered_spy(state, alive)
    recluse = _registered_recluse(state, alive)
    for registrant in (spy, recluse):
        if registrant:
            for role in rng.sample(MINIONS, min(2, len(MINIONS))):
                truthful.extend(_pair_options(state, rng, registrant, role, alive, partner_cap=1))
    rng.shuffle(truthful)
    avoid = tuple(pid for pid in (spy, recluse) if pid)
    false = _false_pair_options(state, rng, MINIONS, alive, avoid=avoid) if not healthy else []
    return _decision(f"info:investigator:{pid}:{state['night']}", "investigator", pid,
                     healthy, truthful, false)


def _decision_chef(state: Dict, pid: str, healthy: bool) -> Optional[Dict[str, Any]]:
    order = _alive(state)
    counts = sorted({_chef_count(order, variant) for variant in _registration_variants(state, order)})
    truthful = [{"truthful": True, "payload": {"count": count},
                 "label": f"{count} 对相邻邪恶玩家"} for count in counts]
    false = [{"truthful": False, "payload": {"count": count},
              "label": f"{count} 对相邻邪恶玩家（假）"} for count in range(4) if count not in counts]
    return _decision(f"info:chef:{pid}:{state['night']}", "chef", pid, healthy, truthful, false)


def _decision_empath(state: Dict, pid: str, healthy: bool) -> Optional[Dict[str, Any]]:
    neighbors = _alive_neighbors(state, pid)
    variants = _registration_variants(state, neighbors)
    counts = sorted({sum(1 for pid_ in neighbors if pid_ in variant) for variant in variants})
    truthful = [{"truthful": True, "payload": {"count": count, "neighbors": neighbors},
                 "label": f"邻居中有 {count} 名邪恶玩家"} for count in counts]
    false = [{"truthful": False, "payload": {"count": count, "neighbors": neighbors},
              "label": f"邻居中有 {count} 名邪恶玩家（假）"} for count in (0, 1, 2) if count not in counts]
    return _decision(f"info:empath:{pid}:{state['night']}", "empath", pid, healthy, truthful, false)


def _decision_fortune_teller(state: Dict, pid: str, targets: List[str],
                             healthy: bool) -> Optional[Dict[str, Any]]:
    demon = _living_demon(state)
    red_herring = state["setup"].get("red_herring")
    yes = demon in targets or red_herring in targets
    recluse = _registered_recluse(state, list(targets))
    answers = ["yes"] if yes else (["no", "yes"] if recluse else ["no"])
    truthful = [{"truthful": True, "payload": {"answer": answer, "players": list(targets)},
                 "label": "有恶魔" if answer == "yes" else "没有恶魔"} for answer in answers]
    false = [{"truthful": False, "payload": {"answer": answer, "players": list(targets)},
              "label": "有恶魔（假）" if answer == "yes" else "没有恶魔（假）"}
             for answer in ("yes", "no") if answer not in answers]
    return _decision(f"info:fortune_teller:{pid}:{state['night']}", "fortune_teller", pid,
                     healthy, truthful, false)


def _role_reveal_options(state: Dict, target: str, rng: random.Random,
                         healthy: bool) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    role = state["players"][target]["role"]
    roles = [role]
    if _healthy(state, target, "night"):
        if role == "spy":
            roles += rng.sample(GOOD_ROLES, 3)
        if role == "recluse":
            roles += rng.sample(MINIONS + DEMONS, min(3, len(MINIONS + DEMONS)))
    truthful = [{"truthful": True, "payload": {"role": item, "player": target},
                 "label": f"{_tag(state, target)} 是{_role_zh(item)}"} for item in roles]
    false: List[Dict[str, Any]] = []
    if not healthy:
        pool = [item for item in ROLES if item not in roles]
        rng.shuffle(pool)
        false = [{"truthful": False, "payload": {"role": item, "player": target},
                  "label": f"{_tag(state, target)} 是{_role_zh(item)}（假）"} for item in pool[:4]]
    return truthful, false


def _decision_spy(state: Dict, pid: str, healthy: bool) -> Optional[Dict[str, Any]]:
    truthful = [{"truthful": True, "payload": {"grimoire": _grimoire(state, hidden=True)},
                 "label": "真实魔典"}]
    false = [{"truthful": False, "payload": {"grimoire": _fake_grimoire(state)},
              "label": "伪造魔典"}] if not healthy else []
    return _decision(f"info:spy:{pid}:{state['night']}", "spy", pid, healthy, truthful, false, cap=1)


def _info_decisions(state: Dict) -> List[Dict[str, Any]]:
    players = state["players"]
    night = state["night"]
    result = state.get("night_result") or {}
    last_execution = state.get("last_execution") or {}
    executed = last_execution.get("player_id") if last_execution.get("day") == state["day"] else None
    decisions: List[Dict[str, Any]] = []
    for pid in state["turn_order"]:
        player = players[pid]
        role = player["believed"]
        if role == "ravenkeeper":
            if result.get("rk_player") == pid and result.get("rk_target"):
                healthy = player["role"] == "ravenkeeper" and not _poisoned(state, pid, "night")
                rng = _rand(state, f"ravenkeeper:{pid}:{night}")
                truthful, false = _role_reveal_options(state, result["rk_target"], rng, healthy)
                decisions.append(_decision(f"info:ravenkeeper:{pid}:{night}", "ravenkeeper",
                                           pid, healthy, truthful, false))
            continue
        if not player["alive"]:
            continue
        healthy = player["role"] == role and not _poisoned(state, pid, "night")
        if role == "spy":
            decisions.append(_decision_spy(state, pid, healthy))
        elif role == "empath":
            decisions.append(_decision_empath(state, pid, healthy))
        elif role == "chef" and night == 1:
            decisions.append(_decision_chef(state, pid, healthy))
        elif role == "washerwoman" and night == 1:
            decisions.append(_decision_washerwoman(state, pid, healthy))
        elif role == "librarian" and night == 1:
            decisions.append(_decision_librarian(state, pid, healthy))
        elif role == "investigator" and night == 1:
            decisions.append(_decision_investigator(state, pid, healthy))
        elif role == "fortune_teller" and night >= 2:
            targets = (state["night_actions"].get(pid) or {}).get("targets") or []
            if len(targets) == 2:
                decisions.append(_decision_fortune_teller(state, pid, targets, healthy))
        elif role == "undertaker" and night >= 2 and executed:
            rng = _rand(state, f"undertaker:{pid}:{night}")
            truthful, false = _role_reveal_options(state, executed, rng, healthy)
            decisions.append(_decision(f"info:undertaker:{pid}:{night}", "undertaker",
                                       pid, healthy, truthful, false))
    return [decision for decision in decisions if decision is not None]


def _info_text(state: Dict, kind: str, payload: Dict[str, Any]) -> Tuple[str, str]:
    night = state["night"]
    if kind in ("washerwoman", "librarian", "investigator"):
        role = payload.get("role")
        pair = payload.get("players") or []
        if not role:
            return ("首夜：场上没有外来者。", "First night: no Outsiders are in play.")
        a, b = pair[0], pair[1]
        team_zh = {"townsfolk": "", "outsider": "（外来者）", "minion": "（爪牙）"}[ROLES[role]["team"]]
        return (f"首夜：{_tag(state, a)} 与 {_tag(state, b)} 之中有一人是{_role_zh(role)}{team_zh}。",
                f"First night: one of {_tag(state, a)} and {_tag(state, b)} is the {_role_en(role)}.")
    if kind == "chef":
        count = payload["count"]
        return (f"首夜：场上共有 {count} 对相邻的邪恶玩家。",
                f"First night: there are {count} pairs of adjacent evil players.")
    if kind == "empath":
        count = payload["count"]
        return (f"第 {night} 夜：你两侧存活的邻居中有 {count} 名邪恶玩家。",
                f"Night {night}: {count} of your alive neighbors are evil.")
    if kind == "fortune_teller":
        a, b = payload["players"]
        yes = payload["answer"] == "yes"
        return (f"第 {night} 夜：{_tag(state, a)} 与 {_tag(state, b)} 之中{'有' if yes else '没有'}恶魔。",
                f"Night {night}: there is {'a Demon' if yes else 'no Demon'} between "
                f"{_tag(state, a)} and {_tag(state, b)}.")
    if kind == "undertaker":
        target, role = payload["player"], payload["role"]
        return (f"第 {night} 夜：今天被处决的 {_tag(state, target)} 是{_role_zh(role)}。",
                f"Night {night}: {_tag(state, target)}, executed today, was the {_role_en(role)}.")
    if kind == "ravenkeeper":
        target, role = payload["player"], payload["role"]
        return (f"你在第 {night} 夜死去。你得知 {_tag(state, target)} 是{_role_zh(role)}。",
                f"You died on night {night}. {_tag(state, target)} is the {_role_en(role)}.")
    if kind == "spy":
        return (f"第 {night} 夜：你查看了魔典。", f"Night {night}: you read the Grimoire.")
    if kind == "minion_info":
        demon = payload["demon"]
        return (f"首夜：你的恶魔是 {_tag(state, demon)}（小恶魔）。",
                f"First night: your Demon is {_tag(state, demon)} (the Imp).")
    if kind == "demon_info":
        minions = "、".join(_tag(state, pid) for pid in payload.get("minions", [])) or "无"
        bluffs = "、".join(_role_zh(role) for role in payload.get("bluffs", [])) or "无"
        return (f"首夜：你的爪牙是 {minions}。不在场的善良角色：{bluffs}。",
                f"First night: your Minions are {minions}. Good roles not in play: {bluffs}.")
    return ("", "")


def _deliver(state: Dict, pid: str, kind: str, payload: Dict[str, Any]) -> None:
    zh, en = _info_text(state, kind, payload)
    info = state["players"][pid]["info"]
    info.append({"night": state["night"], "day": state["day"], "kind": kind,
                 "payload": payload, "zh": zh, "en": en})
    del info[:-20]


def _deliver_fixed_info(state: Dict) -> None:
    if state["night"] != 1 or len(state["turn_order"]) < 7:
        return
    players = state["players"]
    demon = next(pid for pid in state["turn_order"] if players[pid]["role"] == "imp")
    minions = [pid for pid in state["turn_order"] if _team(state, pid) == "minion"]
    for pid in minions:
        _deliver(state, pid, "minion_info", {"demon": demon})
    _deliver(state, demon, "demon_info", {"minions": minions, "bluffs": state["setup"].get("bluffs", [])})


# --- day ---------------------------------------------------------------------

def _begin_day(state: Dict) -> None:
    state["day"] += 1
    for player in state["players"].values():
        player["has_nominated_today"] = False
        player["nominated_today"] = False
    state["day_state"] = {"nominations": [], "block": None, "execution": None,
                          "end_day_votes": [], "deadline_ms": None}
    state["vote"] = None
    if state["config"]["day_seconds"] > 0:
        state["day_state"]["deadline_ms"] = _now_ms() + state["config"]["day_seconds"] * 1000
    _enter(state, "day")
    _log(state, f"第 {state['day']} 天开始，自由讨论并提名。",
         f"Day {state['day']} begins. Discuss freely and nominate.")


def _eligible_voters(state: Dict) -> List[str]:
    return [pid for pid in state["turn_order"]
            if state["players"][pid]["alive"] or state["players"][pid]["ghost_vote"]]


def _butler_blocked(state: Dict, pid: str, ballots: Dict[str, str]) -> bool:
    player = state["players"][pid]
    if player["role"] != "butler" or not player.get("master"):
        return False
    if not _healthy(state, pid, "day"):
        return False
    return ballots.get(player["master"]) != "yes"


def _any_nomination_possible(state: Dict) -> bool:
    alive = _alive(state)
    nominators = [pid for pid in alive if not state["players"][pid]["has_nominated_today"]]
    targets = [pid for pid in alive if not state["players"][pid]["nominated_today"]]
    if any(nominator != target for nominator in nominators for target in targets):
        return True
    return any(player["alive"] and player["believed"] == "slayer" and not player["slayer_used"]
               for player in state["players"].values())


def _auto_end_day(state: Dict) -> None:
    if state.get("game_over") or state.get("phase") != "day" or state.get("vote"):
        return
    if not _any_nomination_possible(state):
        _dusk(state)


def _nominate(state: Dict, nominator: str, target: Optional[str]) -> Optional[str]:
    players = state["players"]
    if target is None or target == nominator or target not in players or not players[target]["alive"]:
        return "Choose a living player other than yourself."
    if players[target]["nominated_today"]:
        return "That player has already been nominated today."
    players[nominator]["has_nominated_today"] = True
    players[target]["nominated_today"] = True
    _log(state, f"{_tag(state, nominator)} 提名 {_tag(state, target)}。",
         f"{_tag(state, nominator)} nominates {_tag(state, target)}.")
    virgin = players[target]
    if (virgin["role"] == "virgin" and not virgin["virgin_used"]
            and _healthy(state, target, "day")):
        virgin["virgin_used"] = True
        if ROLES[players[nominator]["role"]]["team"] == "townsfolk":
            state["day_state"]["execution"] = nominator
            state["day_state"]["block"] = None
            _kill(state, nominator, "virgin")
            _log(state, f"贞洁者的能力触发，{_tag(state, nominator)} 被立即处决。",
                 f"The Virgin's ability triggers. {_tag(state, nominator)} is executed immediately.")
            if not _check_win(state, "day"):
                _auto_end_day(state)
            return None
    _start_vote(state, nominator, target)
    return None


def _start_vote(state: Dict, nominator: str, nominee: str) -> None:
    state["vote_seq"] += 1
    vote: Dict[str, Any] = {"nominator": nominator, "nominee": nominee, "ballots": {},
                            "index": state["vote_seq"], "deadline_ms": None}
    if state["config"]["vote_seconds"] > 0:
        vote["deadline_ms"] = _now_ms() + state["config"]["vote_seconds"] * 1000
    state["vote"] = vote
    _bump(state)


def _tally_vote(state: Dict, auto_end: bool = True) -> None:
    vote = state.get("vote")
    if not vote:
        return
    players = state["players"]
    ballots = vote["ballots"]
    threshold = (len(_alive(state)) + 1) // 2
    counted = [pid for pid, choice in ballots.items()
               if choice == "yes" and not _butler_blocked(state, pid, ballots)]
    for pid in counted:
        if not players[pid]["alive"]:
            players[pid]["ghost_vote"] = False
    count = len(counted)
    nominee = vote["nominee"]
    day_state = state["day_state"]
    met = count >= threshold
    if met:
        block = day_state.get("block")
        if block is None or count > block["votes"]:
            day_state["block"] = {"player_id": nominee, "votes": count}
        elif count == block["votes"] and block["player_id"] != nominee:
            day_state["block"] = None
    day_state["nominations"].append({
        "index": vote["index"], "nominator": vote["nominator"], "nominee": nominee,
        "ballots": dict(ballots), "count": count, "threshold": threshold, "met": met,
    })
    state["vote_history"].append({
        "day": state["day"], "nominator": vote["nominator"], "nominee": nominee,
        "ballots": dict(ballots), "count": count, "met": met,
    })
    del state["vote_history"][:-60]
    state["vote"] = None
    _bump(state)
    _log(state, f"对 {_tag(state, nominee)} 的表决：{count} 票（门槛 {threshold}），"
                + ("进入处决台。" if met else "未达门槛。"),
         f"Vote on {_tag(state, nominee)}: {count} votes (threshold {threshold}), "
         + ("on the block." if met else "not enough."))
    if auto_end:
        _auto_end_day(state)


def _end_day_vote(state: Dict, pid: str) -> None:
    day_state = state["day_state"]
    if pid not in day_state["end_day_votes"]:
        day_state["end_day_votes"].append(pid)
    if len(day_state["end_day_votes"]) > len(_alive(state)) / 2:
        _dusk(state)


def _dusk(state: Dict) -> None:
    if state.get("game_over"):
        return
    if state.get("vote"):
        _tally_vote(state, auto_end=False)
    if state.get("game_over"):
        return
    players = state["players"]
    day_state = state["day_state"]
    day_state["deadline_ms"] = None
    executed = day_state.get("execution")
    if executed is None and day_state.get("block"):
        executed = day_state["block"]["player_id"]
        day_state["execution"] = executed
        _kill(state, executed, "executed")
    state["last_execution"] = {"day": state["day"], "player_id": executed}
    if executed:
        _log(state, f"{_tag(state, executed)} 被处决。", f"{_tag(state, executed)} is executed.")
        if players[executed]["role"] == "saint" and _healthy(state, executed, "day"):
            _finish(state, "evil", "圣徒被处决，邪恶阵营获胜。",
                    "The Saint was executed. Evil wins.")
            return
    else:
        _log(state, "今天无人被处决。", "Nobody is executed today.")
    if _check_win(state, "day"):
        return
    alive = _alive(state)
    if executed is None and len(alive) == 3:
        mayor = next((pid for pid in alive
                      if players[pid]["role"] == "mayor" and _healthy(state, pid, "day")), None)
        if mayor is not None:
            _finish(state, "good", "仅剩三人且无处决，市长带领善良阵营获胜。",
                    "Only three players live and nobody was executed. The Mayor wins it for good.")
            return
    state["last_dusk"] = {"day": state["day"], "executed": executed}
    _enter(state, "dusk_review")


def _slay(state: Dict, pid: str, target: Optional[str]) -> Optional[str]:
    players = state["players"]
    if target is None or target == pid or target not in players or not players[target]["alive"]:
        return "Choose another living player."
    players[pid]["slayer_used"] = True
    _log(state, f"{_tag(state, pid)} 亮出猎手身份，向 {_tag(state, target)} 开枪。",
         f"{_tag(state, pid)} claims Slayer and shoots {_tag(state, target)}.")
    if (players[pid]["role"] == "slayer" and _healthy(state, pid, "day")
            and players[target]["role"] == "imp"):
        _kill(state, target, "slayer")
        _log(state, f"{_tag(state, target)} 倒地身亡。", f"{_tag(state, target)} drops dead.")
        _check_win(state, "day")
    return None


def _continue_after_review(state: Dict) -> None:
    if state.get("game_over"):
        return
    if state["phase"] == "dawn_review":
        _begin_day(state)
    elif state["phase"] == "dusk_review":
        _begin_night(state)


# --- timers ------------------------------------------------------------------

def _night_deadline(state: Dict):
    if state.get("phase") in ("night", "night_rk") and state.get("night_deadline_ms"):
        return state["night_deadline_ms"], state["window_id"]
    return None


def _resolve_night_timeout(state: Dict, now_ms: int):
    if state.get("phase") not in ("night", "night_rk"):
        return None
    state["revision"] += 1
    if state["phase"] == "night":
        _resolve_night_actions(state)
    else:
        actor = state.get("rk_actor")
        targets = [pid for pid in _alive(state) if pid != actor]
        state["night_result"]["rk_target"] = (_rand(state, "rk-timeout").choice(targets)
                                              if targets else None)
        state["rk_actor"] = None
        _start_info(state)
    return [{"type": "boc:timeout", "payload": {"kind": "night"}}]


def _vote_deadline(state: Dict):
    vote = state.get("vote")
    if state.get("phase") == "day" and vote and vote.get("deadline_ms"):
        return vote["deadline_ms"], vote["index"]
    return None


def _resolve_vote_timeout(state: Dict, now_ms: int):
    if state.get("phase") != "day" or not state.get("vote"):
        return None
    state["revision"] += 1
    _tally_vote(state)
    return [{"type": "boc:timeout", "payload": {"kind": "vote"}}]


def _day_deadline(state: Dict):
    if state.get("phase") == "day" and not state.get("vote"):
        at_ms = state.get("day_state", {}).get("deadline_ms")
        if at_ms:
            return at_ms, state["day"]
    return None


def _resolve_day_timeout(state: Dict, now_ms: int):
    if state.get("phase") != "day" or state.get("vote"):
        return None
    state["revision"] += 1
    _dusk(state)
    return [{"type": "boc:timeout", "payload": {"kind": "day"}}]


def _review_deadline(state: Dict):
    if state.get("phase") in ("dawn_review", "dusk_review") and state.get("review_deadline_ms"):
        return state["review_deadline_ms"], state["window_id"]
    return None


def _resolve_review_timeout(state: Dict, now_ms: int):
    if state.get("phase") not in ("dawn_review", "dusk_review"):
        return None
    state["revision"] += 1
    _continue_after_review(state)
    return [{"type": "boc:timeout", "payload": {"kind": "review"}}]


# --- grimoire / views --------------------------------------------------------

def _grimoire(state: Dict, hidden: bool = True) -> List[Dict[str, Any]]:
    rows = []
    for index, pid in enumerate(state["turn_order"]):
        player = state["players"][pid]
        row = {"seat": index + 1, "player_id": pid, "name": player["name"],
               "alive": player["alive"], "ghost_vote": player["ghost_vote"]}
        if hidden:
            role = player["role"]
            row.update(role=role, believed=player["believed"],
                       team=ROLES[role]["team"] if role else None,
                       poisoned=_poisoned(state, pid, "night"),
                       master=player.get("master"), claim=player.get("claim"))
        rows.append(row)
    return rows


def _fake_grimoire(state: Dict) -> List[Dict[str, Any]]:
    """A poisoned Spy sees a Grimoire in which nobody is evil."""
    composition = state["setup"]["composition"]
    bluffs = list(state["setup"].get("bluffs") or [])
    pool = bluffs + [role for role in GOOD_ROLES if role not in composition and role not in bluffs]
    pool = pool or list(GOOD_ROLES)
    rows = []
    used = 0
    for index, pid in enumerate(state["turn_order"]):
        player = state["players"][pid]
        role = player["role"]
        if _is_evil(state, pid):
            role = pool[used % len(pool)]
            used += 1
        rows.append({"seat": index + 1, "player_id": pid, "name": player["name"],
                     "alive": player["alive"], "ghost_vote": player["ghost_vote"],
                     "role": role, "believed": role, "team": ROLES[role]["team"],
                     "poisoned": False, "master": None, "claim": player.get("claim")})
    return rows


def _legal_actions(state: Dict, pid: str) -> List[str]:
    if state.get("game_over") or pid not in state["players"]:
        return []
    phase = state["phase"]
    player = state["players"][pid]
    if phase in ("dawn_review", "dusk_review"):
        return [] if pid in state["ready"] else ["next_round"]
    if phase == "night":
        if pid in state["night_actors"] and pid not in state["night_actions"]:
            return ["night_action"]
        return []
    if phase == "night_rk":
        return ["ravenkeeper"] if state.get("rk_actor") == pid else []
    if phase == "day":
        vote = state.get("vote")
        if vote:
            if pid in _eligible_voters(state) and pid not in vote["ballots"]:
                return ["vote"]
            return []
        actions = ["claim"]
        if player["alive"]:
            if not player["has_nominated_today"]:
                actions.append("nominate")
            if pid not in state["day_state"]["end_day_votes"]:
                actions.append("end_day")
            if player["believed"] == "slayer" and not player["slayer_used"]:
                actions.append("slay")
        return actions
    return []


def _submit_night_action(state: Dict, pid: str, action: Dict) -> Optional[str]:
    kind = _night_actor_kind(state, pid)
    targets = list(action.get("targets") or [])
    alive = _alive(state)
    if kind == "fortune_teller":
        if len(targets) != 2 or targets[0] == targets[1] or any(t not in alive for t in targets):
            return "Choose two different living players."
    elif kind in ("monk", "butler"):
        if len(targets) != 1 or targets[0] not in alive or targets[0] == pid:
            return "Choose another living player."
    elif kind in ("poisoner", "imp"):
        if len(targets) != 1 or targets[0] not in alive:
            return "Choose a living player."
    else:
        return "You have no night action."
    state["night_actions"][pid] = {"kind": kind, "targets": targets}
    if kind == "butler":
        state["players"][pid]["master"] = targets[0]
    if all(actor in state["night_actions"] for actor in state["night_actors"]):
        _resolve_night_actions(state)
    return None


def _public_view(state: Dict, viewer_id: str) -> Dict[str, Any]:
    player = state["players"].get(viewer_id)
    legal = _legal_actions(state, viewer_id)
    over = bool(state["game_over"])
    count = len(state["turn_order"])
    evil_team: List[Dict[str, str]] = []
    bluffs: List[str] = []
    if player and player["role"] and _is_evil(state, viewer_id) and count >= 7:
        if player["role"] == "imp":
            evil_team = [{"player_id": pid, "role": state["players"][pid]["role"]}
                         for pid in state["turn_order"] if _is_evil(state, pid)]
            bluffs = list(state["setup"].get("bluffs") or [])
        else:
            demon = _living_demon(state)
            if demon:
                evil_team = [{"player_id": demon, "role": state["players"][demon]["role"]}]
    known = set(state["turn_order"]) if over else ({viewer_id} | {m["player_id"] for m in evil_team})

    players_view: List[Dict[str, Any]] = []
    for index, pid in enumerate(state["turn_order"]):
        member = state["players"][pid]
        claim = member.get("claim")
        claim_role = ROLES.get(claim) if claim else None
        entry: Dict[str, Any] = {
            "player_id": pid, "name": member["name"], "seat": index + 1,
            "alive": member["alive"], "is_bot": member.get("is_bot", False),
            "ghost_vote": member["ghost_vote"], "claim": claim,
            "claim_zh": claim_role["zh"] if claim_role else None,
            "claim_en": claim_role["en"] if claim_role else None,
            "claim_emoji": claim_role["emoji"] if claim_role else None,
            "claim_team": claim_role["team"] if claim_role else None,
            "has_nominated_today": member["has_nominated_today"],
            "nominated_today": member["nominated_today"],
            "slayer_used": member["slayer_used"],
            "death": copy.deepcopy(member["death"]),
            "ready": pid in state["ready"],
            "role": None, "role_zh": None, "role_en": None, "role_emoji": None,
            "team": None, "believed": None, "believed_zh": None,
        }
        if pid in known and member["role"]:
            real = ROLES[member["role"]]
            believed = ROLES[member["believed"]]
            entry.update(role=member["role"], role_zh=real["zh"], role_en=real["en"],
                         role_emoji=real["emoji"], team=real["team"],
                         believed=member["believed"], believed_zh=believed["zh"])
        players_view.append(entry)

    you = None
    if player:
        role_id = player["believed"] or player["role"]
        role = ROLES.get(role_id) if role_id else None
        you = {
            "player_id": viewer_id, "name": player["name"], "seat": _seat(state, viewer_id),
            "alive": player["alive"], "is_bot": player.get("is_bot", False),
            "role": role_id, "role_zh": role["zh"] if role else None,
            "role_en": role["en"] if role else None, "role_emoji": role["emoji"] if role else None,
            "ability_zh": role["ability_zh"] if role else None,
            "ability_en": role["ability_en"] if role else None,
            "team": (("evil" if _is_evil(state, viewer_id) else "good")
                     if player["role"] else None),
            "ghost_vote": player["ghost_vote"], "slayer_used": player["slayer_used"],
            "master": player.get("master"), "claim": player.get("claim"),
            "has_nominated_today": player["has_nominated_today"],
            "info": copy.deepcopy(player["info"]),
            "night_action": copy.deepcopy(state["night_actions"].get(viewer_id)),
            "real_role": player["role"] if over else None,
            "real_role_zh": ROLES[player["role"]]["zh"] if over and player["role"] else None,
        }

    alive_ids = _alive(state)
    vote_view = None
    if state.get("vote"):
        vote_view = copy.deepcopy(state["vote"])
        vote_view["eligible"] = _eligible_voters(state)
        vote_view["threshold"] = (len(alive_ids) + 1) // 2
    night_prompt = None
    if state["phase"] == "night" and "night_action" in legal and player:
        kind = _night_actor_kind(state, viewer_id)
        targets = ([pid for pid in alive_ids if pid != viewer_id]
                   if kind in ("monk", "butler") else list(alive_ids))
        night_prompt = {"kind": kind, "pick": 2 if kind == "fortune_teller" else 1,
                        "targets": targets, "role_zh": ROLES[kind]["zh"],
                        "role_en": ROLES[kind]["en"]}
    rk_prompt = None
    if state["phase"] == "night_rk" and state.get("rk_actor") == viewer_id:
        rk_prompt = {"targets": [pid for pid in alive_ids if pid != viewer_id]}

    pending = state.get("pending_storyteller") or {}
    return {
        "game_id": GAME_ID, "game_token": state["game_token"], "window_id": state["window_id"],
        "revision": state["revision"], "phase": state["phase"], "day": state["day"],
        "night": state["night"],
        "config": {key: state["config"][key] for key in
                   ("storyteller", "day_seconds", "night_seconds", "vote_seconds", "review_seconds")},
        "storyteller": {
            "mode": state["storyteller_mode"],
            "pending": state["phase"] == "storyteller" and bool(pending),
            "kind": pending.get("kind") if state["phase"] == "storyteller" else None,
            "log": copy.deepcopy(state["storyteller_log"]) if over else [],
        },
        "you": you, "players": players_view, "legal_actions": legal,
        "evil_team": evil_team, "bluffs": bluffs, "vote": vote_view,
        "day_state": copy.deepcopy(state["day_state"]),
        "night_prompt": night_prompt,
        "rk_prompt": rk_prompt,
        "nominate_targets": ([pid for pid in alive_ids if pid != viewer_id
                              and not state["players"][pid]["nominated_today"]]
                             if "nominate" in legal else []),
        "slay_targets": ([pid for pid in alive_ids if pid != viewer_id]
                         if "slay" in legal else []),
        "last_dawn": copy.deepcopy(state.get("last_dawn")),
        "last_dusk": copy.deepcopy(state.get("last_dusk")),
        "ready": list(state["ready"]), "alive_count": len(alive_ids),
        "deadlines": {
            "night": state.get("night_deadline_ms"),
            "review": state.get("review_deadline_ms"),
            "day": (state.get("day_state") or {}).get("deadline_ms"),
            "vote": (state.get("vote") or {}).get("deadline_ms"),
        },
        "log": copy.deepcopy(state["log"][-40:]),
        "roles": copy.deepcopy(ROLE_CATALOG), "teams": copy.deepcopy(TEAMS),
        "script": copy.deepcopy(SCRIPT["script"]),
        "game_over": over, "winning_team": state["winning_team"],
        "winner": list(state["winner"]), "win_reason": copy.deepcopy(state.get("win_reason")),
        "grimoire": _grimoire(state, hidden=True) if over else None,
    }


# --- bots --------------------------------------------------------------------

BOT_BLUFF_ORDER = ["soldier", "monk", "empath", "chef", "washerwoman", "librarian",
                   "investigator", "undertaker", "mayor", "butler", "ravenkeeper",
                   "fortune_teller", "slayer", "saint", "virgin", "recluse", "drunk"]


def _bot_evil_team(state: Dict, bot_id: str) -> Set[str]:
    """Evil teammates for bot coordination only; never exposed in player views."""
    player = state["players"].get(bot_id)
    if not player or not player["role"] or not _is_evil(state, bot_id):
        return set()
    return {pid for pid in state["turn_order"] if _is_evil(state, pid)}


def _bot_pick(rng: random.Random, ranked: List[Tuple[str, float]], top: int = 2) -> Optional[str]:
    """Pick among the best few candidates so bots do not repeat one target forever."""
    if not ranked:
        return None
    best = sorted(ranked, key=lambda item: (-item[1], item[0]))[:top]
    return rng.choice([pid for pid, _ in best])


def _bot_scores(view: Dict[str, Any], evil_team: Optional[Set[str]] = None,
                history: Optional[List[Dict[str, Any]]] = None) -> Dict[str, float]:
    """Suspicion scores from one seat's own view plus that seat's own info and past votes."""
    you = view["you"]
    players = view["players"]
    alive = {p["player_id"] for p in players if p["alive"]}
    scores = {p["player_id"]: 0.0 for p in players if p["player_id"] != you["player_id"]}
    evil_team = set(evil_team or set()) | {member["player_id"] for member in view.get("evil_team", [])}
    if you["team"] == "evil":
        for pid in scores:
            scores[pid] = -10.0 if pid in evil_team else 1.0
    claims = Counter(p["claim"] for p in players if p["claim"])
    claim_of = {p["player_id"]: p["claim"] for p in players}
    for member in players:
        pid = member["player_id"]
        if pid not in scores:
            continue
        claim = member["claim"]
        if not claim:
            scores[pid] += 0.6
            continue
        if ROLES.get(claim, {}).get("team") in ("minion", "demon"):
            scores[pid] += 6.0
        if claims[claim] > 1:
            scores[pid] += 1.5
        if claim == you["role"]:
            scores[pid] += 3.0
    confirmed_good: Set[str] = set()
    confirmed_evil: Set[str] = set()
    for entry in you.get("info", []):
        kind, payload = entry["kind"], entry["payload"]
        if kind in ("washerwoman", "librarian"):
            role = payload.get("role")
            for pid in payload.get("players", []):
                if pid in scores:
                    scores[pid] -= 0.8
                if role and claim_of.get(pid) == role:
                    confirmed_good.add(pid)
                    if pid in scores:
                        scores[pid] -= 3.0
        elif kind == "investigator":
            role = payload.get("role")
            for pid in payload.get("players", []):
                if pid in scores:
                    scores[pid] += 2.0
                    if role and claim_of.get(pid) == role:
                        scores[pid] += 3.0
        elif kind == "chef":
            delta = 0.3 if payload.get("count", 0) > 0 else -0.3
            for pid in scores:
                scores[pid] += delta
        elif kind == "empath":
            count = payload.get("count", 0)
            for pid in payload.get("neighbors", []):
                if pid in scores:
                    scores[pid] += -1.5 if count == 0 else float(count)
        elif kind == "fortune_teller":
            delta = 2.5 if payload.get("answer") == "yes" else -0.8
            for pid in payload.get("players", []):
                if pid in scores:
                    scores[pid] += delta
        elif kind in ("undertaker", "ravenkeeper"):
            target = payload.get("player")
            evil = ROLES.get(payload.get("role"), {}).get("team") in ("minion", "demon")
            (confirmed_evil if evil else confirmed_good).add(target)
            if target in scores:
                scores[target] += 4.0 if evil else -2.0
        elif kind == "spy":
            for row in payload.get("grimoire", []):
                pid = row.get("player_id")
                if pid in scores:
                    scores[pid] = -10.0 if row.get("team") in ("minion", "demon") else 1.0
    if you["team"] == "good" and history:
        before = dict(scores)
        for record in history[-12:]:
            nominee = record.get("nominee")
            nominator = record.get("nominator")
            mark = before.get(nominee, 0.0)
            suspect = nominee in confirmed_evil or (nominee not in confirmed_good and mark >= 2.5)
            trusted = nominee in confirmed_good or (nominee not in confirmed_evil and mark <= -1.0)
            if suspect:
                if nominator in scores:
                    scores[nominator] -= 1.0
                for pid, choice in (record.get("ballots") or {}).items():
                    if pid in scores:
                        scores[pid] += -1.0 if choice == "yes" else 1.0
            elif trusted:
                if nominator in scores:
                    scores[nominator] += 1.5
                for pid, choice in (record.get("ballots") or {}).items():
                    if pid in scores:
                        scores[pid] += 1.5 if choice == "yes" else -0.5
    return {pid: score for pid, score in scores.items() if pid in alive}


def _bot_threat(view: Dict[str, Any], pid: str, scores: Dict[str, float]) -> float:
    claim = next((p["claim"] for p in view["players"] if p["player_id"] == pid), None)
    bonus = 0.0
    if claim in INFO_ROLES:
        bonus += 1.5
    elif claim in ("slayer", "monk", "mayor", "soldier", "virgin", "saint"):
        bonus += 1.0
    return scores.get(pid, 0.0) + bonus


def _bot_claim(view: Dict[str, Any]) -> Optional[str]:
    you = view["you"]
    if you["team"] == "good":
        return you["role"]
    claimed = {p["claim"] for p in view["players"]
               if p["claim"] and p["player_id"] != you["player_id"]}
    bluffs = list(view.get("bluffs") or [])
    order = bluffs + [role for role in BOT_BLUFF_ORDER if role not in bluffs]
    for role in order:
        if role not in claimed:
            return role
    return BOT_BLUFF_ORDER[0]


def _bot_nomination_target(view: Dict[str, Any], scores: Dict[str, float],
                           evil_team: Set[str]) -> Optional[str]:
    you = view["you"]
    candidates = [p["player_id"] for p in view["players"]
                  if p["alive"] and p["player_id"] != you["player_id"] and not p["nominated_today"]]
    if you["team"] == "evil":
        candidates = [pid for pid in candidates if pid not in evil_team]
        return max(candidates, key=lambda pid: _bot_threat(view, pid, scores)) if candidates else None
    return max(candidates, key=lambda pid: scores.get(pid, 0.0)) if candidates else None


def _bot_wants_to_nominate(view: Dict[str, Any], scores: Dict[str, float], target: str,
                           rng: random.Random) -> bool:
    you = view["you"]
    if you["team"] == "evil":
        return view["day"] >= 2 or view["alive_count"] <= 5 or bool(view["day_state"]["nominations"])
    if not you["info"] and view["day"] < 2 and view["alive_count"] > 4:
        return False
    if view["alive_count"] <= 4:
        return True
    return scores.get(target, 0.0) >= 1.5 or (view["day"] >= 3 and rng.random() < 0.3)


def _bot_wants_to_end_day(view: Dict[str, Any], scores: Dict[str, float],
                          target: Optional[str], evil_team: Set[str],
                          rng: random.Random, wants_to_nominate: bool = False) -> bool:
    """Bots end the day once they have nothing better to do, so nobody waits for the day timer."""
    you = view["you"]
    block = view["day_state"].get("block")
    if block:
        blocked = block["player_id"]
        if you["team"] == "evil":
            return blocked not in evil_team or not wants_to_nominate
        return scores.get(blocked, 0.0) >= 1.2 or not wants_to_nominate
    if you["has_nominated_today"] or target is None:
        return True
    return view["day"] >= 2 or rng.random() < 0.2


def _bot_day_action(state: Dict, bot_id: str, actions: List[str]) -> Optional[Dict[str, Any]]:
    view = _public_view(state, bot_id)
    you = view["you"]
    evil_team = _bot_evil_team(state, bot_id) | {m["player_id"] for m in view.get("evil_team", [])}
    rng = _rand(state, f"bot:{bot_id}")
    history = state.get("vote_history") or []
    scores = _bot_scores(view, evil_team, history)
    for pid in list(scores):
        scores[pid] += rng.random() * 0.8
    base = {"game_token": state["game_token"], "window_id": state["window_id"]}
    if "vote" in actions:
        nominee = view["vote"]["nominee"]
        if you["team"] == "evil":
            yes = nominee not in evil_team and rng.random() < 0.85
        else:
            score = scores.get(nominee, 0.0)
            yes = score >= 1.2 or (view["alive_count"] <= 4 and score >= -0.5)
        return dict(base, type="vote", choice="yes" if yes else "no")
    if "slay" in actions and scores:
        best = max(scores, key=lambda pid: _bot_threat(view, pid, scores))
        if you["team"] == "evil" and best not in evil_team and rng.random() < 0.35:
            return dict(base, type="slay", target=best)
        if you["team"] == "good" and scores.get(best, 0.0) >= 2.0:
            return dict(base, type="slay", target=best)
    desired = _bot_claim(view)
    if "claim" in actions and you["alive"] and desired and you.get("claim") != desired:
        return dict(base, type="claim", role=desired)
    target = _bot_nomination_target(view, scores, evil_team) if "nominate" in actions else None
    wants_to_nominate = target is not None and _bot_wants_to_nominate(view, scores, target, rng)
    if wants_to_nominate:
        return dict(base, type="nominate", target=target)
    if "end_day" in actions and _bot_wants_to_end_day(
            view, scores, target, evil_team, rng, wants_to_nominate):
        return dict(base, type="end_day")
    return None


def _bot_night_targets(state: Dict, bot_id: str) -> List[str]:
    kind = _night_actor_kind(state, bot_id)
    view = _public_view(state, bot_id)
    evil_team = _bot_evil_team(state, bot_id) | {m["player_id"] for m in view.get("evil_team", [])}
    scores = _bot_scores(view, evil_team)
    rng = _rand(state, f"nightbot:{bot_id}")
    alive = [p["player_id"] for p in view["players"] if p["alive"]]
    others = [pid for pid in alive if pid != bot_id]
    if not others:
        return []
    last = state.get("last_night_actions") or {}
    last_target = {actor: (entry.get("targets") or [None])[0] for actor, entry in last.items()}
    if kind == "imp":
        repeat = last_target.get(bot_id)
        if (state.get("last_kill") or {}).get("died"):
            repeat = None
        candidates = [pid for pid in others if pid not in evil_team and pid != repeat]
        if not candidates:
            candidates = [pid for pid in others if pid not in evil_team] or [bot_id]
        ranked = [(pid, _bot_threat(view, pid, scores) + rng.random()) for pid in candidates]
        return [_bot_pick(rng, ranked, top=3)]
    if kind == "poisoner":
        repeat = last_target.get(bot_id)
        candidates = [pid for pid in others if pid not in evil_team and pid != repeat] \
            or [pid for pid in others if pid not in evil_team] or others
        ranked = [(pid, _bot_threat(view, pid, scores) + rng.random()) for pid in candidates]
        return [_bot_pick(rng, ranked, top=3)]
    if kind in ("monk", "butler"):
        repeat = last_target.get(bot_id)
        candidates = [pid for pid in others if pid != repeat] or others
        ranked = [(pid, -scores.get(pid, 0.0) + rng.random()) for pid in candidates]
        return [_bot_pick(rng, ranked, top=2)]
    if kind == "fortune_teller":
        ranked = [(pid, scores.get(pid, 0.0) + rng.random()) for pid in others]
        return [pid for pid, _ in sorted(ranked, key=lambda item: -item[1])[:2]]
    return others[:1]


def _bot_visibility(action):
    if isinstance(action, dict) and action.get("type") in ("night_action", "ravenkeeper"):
        return {"type": action["type"]}
    return action


# --- game module -------------------------------------------------------------

class BloodClocktowerGame:
    game_id = GAME_ID
    min_players = 5
    max_players = 15
    supported_player_counts = tuple(range(5, 16))
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        hide_bot_activity=True,
        bot_action_visibility=_bot_visibility,
        bot_delay_ms=500,
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Blood on the Clocktower game is still active. Reconnect to the existing room.",
        room_load_message="This Blood on the Clocktower game is still active. Reconnect to the existing room.",
        deserialize_on_load=True,
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        start_guard=_start_guard,
        agent_roles=(STORYTELLER_ROLE,),
        agent_rules=AGENT_RULES,
        agent_request=_agent_request,
        agent_apply=_agent_apply,
        timers=(
            GameTimer("night_deadline", _night_deadline, _resolve_night_timeout),
            GameTimer("vote_deadline", _vote_deadline, _resolve_vote_timeout),
            GameTimer("day_deadline", _day_deadline, _resolve_day_timeout),
            GameTimer("review_deadline", _review_deadline, _resolve_review_timeout),
        ),
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config if isinstance(config, dict) else {}
        merged = dict(DEFAULT_CONFIG)
        for key, value in config.items():
            if key in merged:
                merged[key] = value
        if not _CONFIG_VALIDATOR.is_valid(merged):
            raise ValueError("Invalid Blood on the Clocktower configuration.")
        seats = sorted(players, key=lambda player: player.get("seat", 0))
        if not BloodClocktowerGame.min_players <= len(seats) <= BloodClocktowerGame.max_players:
            raise ValueError("Blood on the Clocktower needs 5-15 players.")
        ids = [player["player_id"] for player in seats]
        if any(not isinstance(pid, str) or not pid for pid in ids) or len(set(ids)) != len(ids):
            raise ValueError("Player IDs must be unique nonempty strings.")
        state: Dict[str, Any] = {
            "game_id": GAME_ID, "version": 1, "game_token": secrets.token_hex(16),
            "window_id": 0, "revision": 0,
            "seed": merged["seed"] if merged["seed"] is not None else secrets.randbits(32),
            "rng_counter": 0, "config": merged, "storyteller_mode": merged["storyteller"],
            "phase": "storyteller", "day": 0, "night": 0, "turn_order": ids,
            "players": {
                player["player_id"]: {
                    "name": str(player.get("name") or player["player_id"]), "seat": index,
                    "is_bot": bool(player.get("is_bot")), "role": None, "believed": None,
                    "alive": True, "ghost_vote": True, "poison_night": None, "master": None,
                    "slayer_used": False, "virgin_used": False, "claim": None,
                    "has_nominated_today": False, "nominated_today": False,
                    "death": None, "info": [],
                }
                for index, player in enumerate(seats)
            },
            "setup": {"composition": [], "drunk_role": None, "red_herring": None,
                      "bluffs": [], "takeover": None},
            "night_actions": {}, "last_night_actions": {}, "last_kill": None,
            "night_actors": [], "night_result": {}, "rk_actor": None,
            "night_deadline_ms": None, "review_deadline_ms": None,
            "day_state": {"nominations": [], "block": None, "execution": None,
                          "end_day_votes": [], "deadline_ms": None},
            "vote": None, "vote_seq": 0, "vote_history": [],
            "last_execution": None, "last_dawn": None, "last_dusk": None,
            "ready": [], "log": [], "claims": [],
            "pending_storyteller": None, "storyteller_seq": 0, "storyteller_log": [],
            "winning_team": None, "winner": [], "win_reason": None, "game_over": False,
        }
        _start_setup(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        return _legal_actions(state, player_id)

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if (not isinstance(action, dict) or not _ACTION_VALIDATOR.is_valid(action)
                or type(action.get("window_id")) is not int):
            return [], "Invalid action schema."
        if action["game_token"] != state["game_token"] or action["window_id"] != state["window_id"]:
            return [], "This action belongs to an old game or phase."
        if player_id not in state["players"]:
            return [], "Unknown player."
        kind = action["type"]
        if kind not in _legal_actions(state, player_id):
            return [], "That action is not available right now."
        events: List[Dict] = []
        error = None
        if kind == "night_action":
            error = _submit_night_action(state, player_id, action)
        elif kind == "ravenkeeper":
            target = action.get("target")
            if target not in _alive(state) or target == player_id:
                error = "Choose another living player."
            else:
                state["night_result"]["rk_target"] = target
                state["rk_actor"] = None
                _start_info(state)
        elif kind == "next_round":
            if player_id not in state["ready"]:
                state["ready"].append(player_id)
            if len(state["ready"]) >= len(state["turn_order"]):
                _continue_after_review(state)
        elif kind == "claim":
            role = action.get("role")
            if role is not None and role not in ROLES:
                error = "Unknown role."
            else:
                state["players"][player_id]["claim"] = role
                state["claims"].append({"day": state["day"], "player_id": player_id, "role": role})
                if role:
                    _log(state, f"{_tag(state, player_id)} 公开声称自己是{_role_zh(role)}。",
                         f"{_tag(state, player_id)} publicly claims {_role_en(role)}.")
                else:
                    _log(state, f"{_tag(state, player_id)} 撤回了角色声明。",
                         f"{_tag(state, player_id)} retracts their claim.")
        elif kind == "nominate":
            target = action.get("target")
            error = _nominate(state, player_id, target)
            if not error:
                events.append({"type": "boc:nominate",
                               "payload": {"nominator": player_id, "nominee": target}})
        elif kind == "vote":
            choice = action.get("choice")
            if choice not in ("yes", "no"):
                error = "Vote yes or no."
            else:
                state["vote"]["ballots"][player_id] = choice
                if all(pid in state["vote"]["ballots"] for pid in _eligible_voters(state)):
                    _tally_vote(state)
        elif kind == "slay":
            error = _slay(state, player_id, action.get("target"))
        elif kind == "end_day":
            _end_day_vote(state, player_id)
        if error:
            return [], error
        state["revision"] += 1
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        return _public_view(state, viewer_id)

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        actions = _legal_actions(state, bot_id)
        if not actions:
            return None
        base = {"game_token": state["game_token"], "window_id": state["window_id"]}
        phase = state["phase"]
        if phase in ("dawn_review", "dusk_review"):
            return dict(base, type="next_round")
        if phase == "night" and "night_action" in actions:
            targets = _bot_night_targets(state, bot_id)
            return dict(base, type="night_action", targets=targets) if targets else None
        if phase == "night_rk" and "ravenkeeper" in actions:
            scores = _bot_scores(_public_view(state, bot_id), _bot_evil_team(state, bot_id),
                                 state.get("vote_history") or [])
            rng = _rand(state, f"rkbot:{bot_id}")
            target = _bot_pick(rng, [(pid, score + rng.random()) for pid, score in scores.items()])
            return dict(base, type="ravenkeeper", target=target) if target else None
        if phase == "day":
            return _bot_day_action(state, bot_id, actions)
        return None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        state = copy.deepcopy(payload)
        state.setdefault("vote_history", [])
        state.setdefault("last_night_actions", {})
        state.setdefault("last_kill", None)
        try:
            if state.get("game_id") != GAME_ID or state.get("version") != 1:
                raise ValueError("Invalid Blood on the Clocktower save version.")
            order = state["turn_order"]
            if (not BloodClocktowerGame.min_players <= len(order) <= BloodClocktowerGame.max_players
                    or len(set(order)) != len(order) or set(state["players"]) != set(order)):
                raise ValueError("Invalid saved players.")
            if state["phase"] not in PHASES:
                raise ValueError("Invalid saved phase.")
            if state["storyteller_mode"] not in STORYTELLER_MODES:
                raise ValueError("Invalid saved storyteller mode.")
            if state["phase"] != "storyteller" and any(
                    player["role"] not in ROLES for player in state["players"].values()):
                raise ValueError("Invalid saved roles.")
            for key in ("window_id", "revision", "day", "night"):
                if type(state[key]) is not int or state[key] < 0:
                    raise ValueError("Invalid saved counters.")
            if type(state["game_over"]) is not bool or state["game_over"] != (state["phase"] == "game_over"):
                raise ValueError("Invalid saved game status.")
            if not isinstance(state["game_token"], str) or not state["game_token"]:
                raise ValueError("Invalid saved game identity.")
            if state["phase"] == "storyteller" and not state.get("pending_storyteller"):
                raise ValueError("Invalid saved storyteller turn.")
            _public_view(state, order[0])
        except (KeyError, TypeError, IndexError, AttributeError) as exc:
            raise ValueError("Invalid Blood on the Clocktower save.") from exc
        return state


