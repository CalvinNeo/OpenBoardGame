"""冷たい彼女が目覚める前に (Embalming Girl / 冰冷的她醒来之前).

A hidden-role card game for 3-6 players. Every turn a player uses one hand card
in one of three ways: face up for its skill, face down into the embalming pile,
or face down as a suspicion in front of another player. When everybody is down
to one card the embalming pile and the suspicions are revealed and the victory
priorities are checked.

Rules sources and interpretive decisions: designs/task255.md.
"""

from __future__ import annotations

import copy
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks

GAME_ID = "embalming_girl"
MIN_PLAYERS = 3
MAX_PLAYERS = 6

_ASSET_PATH = Path(__file__).parent / "assets" / GAME_ID / "cards.json"
_CARD_DATA = json.loads(_ASSET_PATH.read_text(encoding="utf-8"))
CARD_TYPES: Dict[str, Dict[str, Any]] = {entry["kind"]: entry for entry in _CARD_DATA["cards"]}
KINDS: List[str] = [entry["kind"] for entry in _CARD_DATA["cards"]]
MP: Dict[str, int] = {kind: int(entry["mp"]) for kind, entry in CARD_TYPES.items()}
PRIORITY: Dict[str, int] = {kind: int(entry["priority"]) for kind, entry in CARD_TYPES.items()}
CARD_COUNT: Dict[str, int] = {kind: int(entry["count"]) for kind, entry in CARD_TYPES.items()}
# Victory rule of each card as the last card in hand. The rulebook gives the
# priority-4 cards two different conditions: the seven harmony cards win when
# the embalming succeeds, while the Lady wins when she is not imprisoned.
WIN_RULE: Dict[str, str] = {
    "alien": "imprisoned",
    "infected": "harmony_fails",
    "criminal": "free",
    "accomplice": "with_criminal",
    "lady": "free",
    "library": "harmony_succeeds",
    "newspaper": "harmony_succeeds",
    "homecoming": "nobody_else",
    "class_committee": "harmony_succeeds",
    "discipline": "harmony_succeeds",
    "talent": "harmony_succeeds",
    "health": "harmony_succeeds",
    "president": "harmony_succeeds",
}

# Target value of the embalming pile = TARGET_BASE - number of players.
TARGET_BASE = 12
HAND_SIZE = {3: 6, 4: 6, 5: 5, 6: 4}
# 3 players: 25 - 7 = 18 cards. 4 / 6 players: 25 - 1 = 24 cards.
THREE_PLAYER_REMOVALS = (
    "accomplice", "talent", "discipline", "lady", "newspaper", "homecoming", "library",
)
SMALL_TABLE_REMOVALS = ("library",)
MODES = ("skill", "embalm", "suspect")
TARGETED_SKILLS = ("lady", "class_committee", "discipline", "health")
NO_EFFECT_SKILLS = ("president", "alien")
PENDING_TYPES = (
    "class_swap", "lady_give", "newspaper_pass", "homecoming_swap",
    "infected_take", "health_take", "accomplice_move", "talent_response",
)
# Safety valve: the card economy is finite, but never loop forever if a future
# rule change makes retrievals repeatable.
MAX_TURNS = 240

CONFIG_SCHEMA = {"type": "object", "properties": {}, "additionalProperties": False}
ACTION_SCHEMA = {
    "type": "object",
    "required": ["type", "revision"],
    "properties": {
        "type": {"enum": ["play", "respond", "confirm"]},
        "revision": {"type": "integer", "minimum": 0},
        "card": {"type": "string", "minLength": 1},
        "mode": {"enum": list(MODES)},
        "target": {"type": "string", "minLength": 1},
        "pending": {"enum": list(PENDING_TYPES)},
        "pile_index": {"type": "integer", "minimum": 0},
        "used_card": {"type": "string", "minLength": 1},
        "source": {"type": "string", "minLength": 1},
        "source_index": {"type": "integer", "minimum": 0},
        "destination": {"type": "string", "minLength": 1},
        "pretend": {"type": "boolean"},
    },
    "additionalProperties": False,
}
_ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
_CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


def _public_action(action: Dict[str, Any]) -> Dict[str, Any]:
    """Keep only what the table may learn from an action (never card faces)."""
    visible: Dict[str, Any] = {"type": action.get("type")}
    for key in ("mode", "target", "source", "destination", "pending"):
        if key in action:
            visible[key] = action[key]
    return visible


# --------------------------------------------------------------------------- #
# Helpers                                                                     #
# --------------------------------------------------------------------------- #

def _kind(state: Dict, card_id: str) -> str:
    return state["cards"][card_id]["kind"]


def _name(state: Dict, player_id: str) -> str:
    return state["player_meta"].get(player_id, {}).get("name") or player_id


def _label(kind: str) -> str:
    entry = CARD_TYPES[kind]
    return f"{entry['icon']} {entry['name']['zh']}"


def _log(state: Dict, key: str, **fields: Any) -> None:
    entry = {"round": state["round"], "turn": state["turn"], "key": key}
    entry.update({name: value for name, value in fields.items() if value is not None})
    state["log"].append(entry)
    del state["log"][:-60]


def _note(state: Dict, player_id: str, entry: Dict) -> None:
    notes = state["players"][player_id]["notes"]
    notes.append(entry)
    del notes[:-12]


def _valid_index(value: Any, length: int) -> bool:
    return type(value) is int and 0 <= value < length


def _hand_kinds(state: Dict, player_id: str) -> List[str]:
    return [_kind(state, card_id) for card_id in state["players"][player_id]["hand"]]


def _build_deck(player_count: int) -> List[str]:
    removals: Dict[str, int] = {}
    if player_count == 3:
        for kind in THREE_PLAYER_REMOVALS:
            removals[kind] = removals.get(kind, 0) + 1
    elif player_count in (4, 6):
        removals["library"] = removals.get("library", 0) + 1
    deck: List[str] = []
    for kind in KINDS:
        for index in range(CARD_COUNT[kind] - removals.get(kind, 0)):
            deck.append(f"{kind}_{index + 1}")
    return deck


def _card_modes(state: Dict, card_id: str) -> List[str]:
    """Ways the holder may use a card.

    A face-down hand card stays blind, but the Criminal can never be played:
    the card text says it cannot be used face up or face down, so the only way
    it leaves a hand is through another card's ability.
    """
    card = state["cards"][card_id]
    if card["kind"] == "criminal":
        return []
    if card["concealed"]:
        return ["embalm", "suspect"]
    return ["skill", "embalm", "suspect"]


def _playable_cards(state: Dict, player_id: str) -> List[str]:
    return [card_id for card_id in state["players"][player_id]["hand"] if _card_modes(state, card_id)]


def _skill_targets(state: Dict, player_id: str, kind: str) -> List[str]:
    order = state["turn_order"]
    if kind in ("lady", "class_committee"):
        return [pid for pid in order if pid != player_id and len(state["players"][pid]["hand"]) > 1]
    if kind == "discipline":
        return [pid for pid in order if pid != player_id and state["players"][pid]["hand"]]
    if kind == "health":
        return [
            pid for pid in order
            if pid != player_id
            and any(_kind(state, card_id) != "health" for card_id in state["players"][pid]["used"])
        ]
    return []


def _position(state: Dict, player_id: str) -> int:
    order = state["turn_order"]
    start = order.index(state["start_player"])
    return (order.index(player_id) - start) % len(order)


def _next_player(state: Dict) -> Optional[str]:
    order = state["turn_order"]
    index = order.index(state["active"])
    for offset in range(1, len(order) + 1):
        candidate = order[(index + offset) % len(order)]
        if not state["players"][candidate]["finished"]:
            return candidate
    return None


def _new_pending(kind: str, actor: str, responders: List[str], data: Optional[Dict] = None,
                 resume: str = "turn") -> Dict:
    return {
        "type": kind,
        "actor": actor,
        "responders": list(responders),
        "responses": {},
        "data": data or {},
        "resume": resume,
    }


def _public_pending(state: Dict) -> Optional[Dict]:
    pending = state["pending"]
    if not pending:
        return None
    return {
        "type": pending["type"],
        "actor": pending["actor"],
        "responders": pending["responders"][:],
        "responded": sorted(pending["responses"]),
        "target": pending["data"].get("target"),
    }


# --------------------------------------------------------------------------- #
# Turn flow                                                                   #
# --------------------------------------------------------------------------- #

def _begin_turn(state: Dict) -> None:
    """Resolve the Infected trigger, then hand the turn to the active player."""
    player_id = state["active"]
    trigger = state["infected"].pop(player_id, None)
    if trigger and trigger in state["players"][player_id]["used"] and state["harmony"]:
        state["pending"] = _new_pending("infected_take", player_id, [player_id], resume="play")


def _end_turn(state: Dict) -> None:
    for player_id in state["turn_order"]:
        state["players"][player_id]["finished"] = len(state["players"][player_id]["hand"]) <= 1
    if state["turn"] >= MAX_TURNS or all(state["players"][pid]["finished"] for pid in state["turn_order"]):
        _score_game(state)
        return
    current = state["active"]
    nxt = _next_player(state)
    if nxt is None:
        _score_game(state)
        return
    if _position(state, nxt) <= _position(state, current):
        state["round"] += 1
    state["active"] = nxt
    _begin_turn(state)


def _start_skill(state: Dict, actor: str, card_id: str, kind: str, target: Optional[str]) -> None:
    order = state["turn_order"]
    if kind == "library":
        _note(state, actor, {
            "type": "library", "round": state["round"],
            "cards": [_kind(state, entry["card"]) for entry in state["harmony"]],
        })
    elif kind == "discipline":
        if target and target in _skill_targets(state, actor, kind):
            _note(state, actor, {
                "type": "discipline", "round": state["round"], "target": target,
                "cards": _hand_kinds(state, target),
            })
        else:
            _log(state, "skill_skipped", actor=actor, kind=kind)
    elif kind == "lady":
        if target and target in _skill_targets(state, actor, kind):
            drawn = random.choice(state["players"][target]["hand"])
            state["players"][target]["hand"].remove(drawn)
            state["players"][actor]["hand"].append(drawn)
            state["cards"][drawn]["concealed"] = False
            state["pending"] = _new_pending("lady_give", actor, [actor], {"target": target})
        else:
            _log(state, "skill_skipped", actor=actor, kind=kind)
    elif kind == "class_committee":
        if target and target in _skill_targets(state, actor, kind):
            state["pending"] = _new_pending("class_swap", actor, [actor, target], {"target": target})
        else:
            _log(state, "skill_skipped", actor=actor, kind=kind)
    elif kind == "newspaper":
        participants = [pid for pid in order if len(state["players"][pid]["hand"]) > 1]
        if len(participants) >= 2:
            state["pending"] = _new_pending("newspaper_pass", actor, participants)
        else:
            _log(state, "skill_skipped", actor=actor, kind=kind)
    elif kind == "homecoming":
        if state["harmony"] and state["players"][actor]["hand"]:
            state["pending"] = _new_pending("homecoming_swap", actor, [actor])
        else:
            _log(state, "skill_skipped", actor=actor, kind=kind)
    elif kind == "health":
        if target and target in _skill_targets(state, actor, kind):
            state["pending"] = _new_pending("health_take", actor, [actor], {"target": target})
        else:
            _log(state, "skill_skipped", actor=actor, kind=kind)
    elif kind == "accomplice":
        has_source = any(state["suspicion"][pid] for pid in order)
        destinations = [pid for pid in order if pid != actor]
        if has_source and destinations:
            state["pending"] = _new_pending("accomplice_move", actor, [actor])
        else:
            _log(state, "skill_skipped", actor=actor, kind=kind)
    elif kind == "talent":
        state["pending"] = _new_pending(
            "talent_response", actor, [pid for pid in order if pid != actor])
    elif kind == "infected":
        state["infected"][actor] = card_id
    elif kind in NO_EFFECT_SKILLS:
        pass


def _apply_play(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    mode = action.get("mode")
    card_id = action.get("card")
    player = state["players"][player_id]
    if mode not in MODES:
        return "Choose how to use the card."
    if card_id not in player["hand"]:
        return "Choose a card from your hand."
    kind = _kind(state, card_id)
    if mode not in _card_modes(state, card_id):
        return "That card cannot be used this way."
    target = action.get("target")
    if mode == "suspect":
        if target not in state["players"] or target == player_id:
            return "Choose another player to suspect."
    elif mode == "skill":
        if kind in TARGETED_SKILLS:
            valid = _skill_targets(state, player_id, kind)
            if target is None and valid:
                return "Choose a player for this skill."
            if target is not None and target not in valid:
                return "Choose an eligible player."
        elif target is not None:
            return "This skill does not target a player."
    elif target is not None:
        return "Only a skill or a suspicion targets a player."

    player["hand"].remove(card_id)
    state["turn"] += 1
    if mode == "embalm":
        known = not state["cards"][card_id]["concealed"]
        state["cards"][card_id]["concealed"] = True
        state["harmony"].append({"card": card_id, "by": player_id, "known": known})
        _log(state, "embalm", actor=player_id)
    elif mode == "suspect":
        known = not state["cards"][card_id]["concealed"]
        state["cards"][card_id]["concealed"] = True
        state["suspicion"][target].append({"card": card_id, "by": player_id, "known": known})
        _log(state, "suspect", actor=player_id, target=target)
    else:
        state["cards"][card_id]["concealed"] = False
        player["used"].append(card_id)
        _log(state, "skill", actor=player_id, kind=kind, target=target)
        _start_skill(state, player_id, card_id, kind, target)
        if state["pending"] is not None:
            return None
    _end_turn(state)
    return None


def _validate_response(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    pending = state["pending"]
    kind = pending["type"]
    if action.get("pending") != kind:
        return "That prompt is no longer waiting for this answer."
    hand = state["players"][player_id]["hand"]
    card_id = action.get("card")
    if kind in ("class_swap", "lady_give", "newspaper_pass"):
        if card_id not in hand:
            return "Choose a card from your hand."
    elif kind == "homecoming_swap":
        if card_id not in hand:
            return "Choose a card from your hand."
        if not _valid_index(action.get("pile_index"), len(state["harmony"])):
            return "Choose a card in the embalming pile."
    elif kind == "infected_take":
        if not _valid_index(action.get("pile_index"), len(state["harmony"])):
            return "Choose a card in the embalming pile."
    elif kind == "health_take":
        target = pending["data"]["target"]
        used_card = action.get("used_card")
        if used_card not in state["players"][target]["used"] or _kind(state, used_card) == "health":
            return "Choose an eligible used card."
    elif kind == "accomplice_move":
        source = action.get("source")
        destination = action.get("destination")
        if source not in state["suspicion"] or destination not in state["suspicion"]:
            return "Choose two players."
        if destination == player_id or destination == source:
            return "Choose another player who is not yourself."
        if not _valid_index(action.get("source_index"), len(state["suspicion"][source])):
            return "Choose a suspicion card to move."
    elif kind == "talent_response":
        if not isinstance(action.get("pretend", False), bool):
            return "Choose whether to stick out your tongue."
    return None


def _give_hand_card(state: Dict, card_id: str, sender: str, receiver: str) -> None:
    state["players"][sender]["hand"].remove(card_id)
    state["players"][receiver]["hand"].append(card_id)
    state["cards"][card_id]["concealed"] = True


def _resolve_pending(state: Dict) -> None:
    pending = state["pending"]
    kind = pending["type"]
    actor = pending["actor"]
    responses = pending["responses"]
    data = pending["data"]
    if kind == "class_swap":
        target = data["target"]
        actor_card = responses[actor]["card"]
        target_card = responses[target]["card"]
        state["players"][actor]["hand"].remove(actor_card)
        state["players"][target]["hand"].remove(target_card)
        state["players"][target]["hand"].append(actor_card)
        state["players"][actor]["hand"].append(target_card)
        state["cards"][actor_card]["concealed"] = True
        state["cards"][target_card]["concealed"] = True
        _log(state, "swap", actor=actor, target=target)
    elif kind == "lady_give":
        target = data["target"]
        _give_hand_card(state, responses[actor]["card"], actor, target)
        _log(state, "give", actor=actor, target=target)
    elif kind == "newspaper_pass":
        ring = pending["responders"]
        picks = [(pid, responses[pid]["card"]) for pid in ring]
        for pid, card_id in picks:
            state["players"][pid]["hand"].remove(card_id)
        for index, (pid, card_id) in enumerate(picks):
            receiver = ring[(index + 1) % len(ring)]
            state["players"][receiver]["hand"].append(card_id)
            state["cards"][card_id]["concealed"] = True
        _log(state, "pass", actor=actor)
    elif kind == "homecoming_swap":
        answer = responses[actor]
        index = answer["pile_index"]
        card_id = answer["card"]
        taken = state["harmony"][index]["card"]
        known = not state["cards"][card_id]["concealed"]
        state["players"][actor]["hand"].remove(card_id)
        state["players"][actor]["hand"].append(taken)
        state["cards"][taken]["concealed"] = False
        state["cards"][card_id]["concealed"] = True
        state["harmony"][index] = {"card": card_id, "by": actor, "known": known}
        _log(state, "pile_swap", actor=actor)
    elif kind == "infected_take":
        index = responses[actor]["pile_index"]
        entry = state["harmony"].pop(index)
        state["players"][actor]["hand"].append(entry["card"])
        state["cards"][entry["card"]]["concealed"] = False
        _log(state, "pile_take", actor=actor)
    elif kind == "health_take":
        target = data["target"]
        card_id = responses[actor]["used_card"]
        state["players"][target]["used"].remove(card_id)
        state["players"][actor]["hand"].append(card_id)
        state["cards"][card_id]["concealed"] = False
        if state["infected"].get(target) == card_id:
            del state["infected"][target]
        _log(state, "health_take", actor=actor, target=target)
    elif kind == "accomplice_move":
        answer = responses[actor]
        entry = state["suspicion"][answer["source"]].pop(answer["source_index"])
        state["suspicion"][answer["destination"]].append(entry)
        _log(state, "move_suspicion", actor=actor, target=answer["source"],
             destination=answer["destination"])
    elif kind == "talent_response":
        tongues: List[str] = []
        for pid in pending["responders"]:
            hand = state["players"][pid]["hand"]
            kinds = {_kind(state, card_id) for card_id in hand}
            visible = {kind for kind in kinds
                       if any(_kind(state, card_id) == kind and not state["cards"][card_id]["concealed"]
                              for card_id in hand)}
            if "criminal" in visible:
                # Holding the Criminal knowingly: the tongue comes out.
                tongues.append(pid)
            elif ("alien" in kinds or "criminal" in kinds) and responses[pid].get("pretend"):
                # The Alien may pose as the Criminal; a blind Criminal holder may
                # also choose freely because they cannot know what they hold.
                tongues.append(pid)
        _note(state, actor, {"type": "talent", "round": state["round"], "tongues": tongues})
        _log(state, "talent_done", actor=actor)
    state["pending"] = None
    if pending["resume"] == "turn":
        _end_turn(state)


def _apply_respond(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    pending = state["pending"]
    if pending is None or player_id not in pending["responders"] or player_id in pending["responses"]:
        return "It is not your decision."
    error = _validate_response(state, player_id, action)
    if error:
        return error
    answer: Dict[str, Any] = {}
    for key in ("card", "pile_index", "used_card", "source", "source_index", "destination"):
        if key in action:
            answer[key] = action[key]
    if pending["type"] == "talent_response":
        answer["pretend"] = bool(action.get("pretend", False))
    pending["responses"][player_id] = answer
    if all(pid in pending["responses"] for pid in pending["responders"]):
        _resolve_pending(state)
    return None


# --------------------------------------------------------------------------- #
# Scoring                                                                     #
# --------------------------------------------------------------------------- #

def _score_game(state: Dict) -> None:
    order = state["turn_order"]
    harmony_rows = [
        {"id": entry["card"], "kind": _kind(state, entry["card"]),
         "mp": MP[_kind(state, entry["card"])], "by": entry.get("by")}
        for entry in state["harmony"]
    ]
    harmony_total = sum(row["mp"] for row in harmony_rows)
    success = harmony_total >= state["target"]

    suspicion_rows: Dict[str, List[Dict]] = {}
    raw_totals: Dict[str, int] = {}
    totals: Dict[str, int] = {}
    for pid in order:
        rows = [
            {"id": entry["card"], "kind": _kind(state, entry["card"]),
             "mp": MP[_kind(state, entry["card"])], "by": entry.get("by")}
            for entry in state["suspicion"][pid]
        ]
        suspicion_rows[pid] = rows
        raw = sum(row["mp"] for row in rows)
        raw_totals[pid] = raw
        totals[pid] = max(0, raw)
    highest = max(totals.values())
    no_charge = len(set(totals.values())) == 1
    imprisoned = [] if no_charge else [pid for pid in order if totals[pid] == highest]

    hands = {pid: [{"id": card_id, "kind": _kind(state, card_id)} for card_id in state["players"][pid]["hand"]]
             for pid in order}
    roles = {pid: [row["kind"] for row in rows] for pid, rows in hands.items()}

    def holders(kind: str) -> List[str]:
        return [pid for pid in order if kind in roles[pid]]

    harmony_kinds = {row["kind"] for row in harmony_rows}
    criminal_absent = "criminal" not in {kind for kinds in roles.values() for kind in kinds}
    groups = []
    criminal_winners = [pid for pid in holders("criminal") if pid not in imprisoned]
    homecoming_winners = holders("homecoming")

    def rule_met(rule: str, pid: str) -> bool:
        if rule == "imprisoned":
            return pid in imprisoned
        if rule == "free":
            return pid not in imprisoned
        if rule == "harmony_succeeds":
            return success
        if rule == "harmony_fails":
            return not success
        if rule == "with_criminal":
            return bool(criminal_winners)
        return False

    group_winners: Dict[int, List[str]] = {}
    for priority in (1, 2, 3, 4):
        members = [pid for pid in order if any(PRIORITY[kind] == priority for kind in roles[pid])]
        winners = [pid for pid in members
                   if any(rule_met(WIN_RULE[kind], pid) for kind in roles[pid]
                          if PRIORITY[kind] == priority)]
        group_winners[priority] = winners
        groups.append({
            "priority": priority,
            "holders": members,
            "met": bool(winners),
            "winners": winners[:],
        })
    deciding = next((priority for priority in (1, 2, 3, 4) if group_winners[priority]), None)
    if deciding is not None:
        winners = group_winners[deciding][:]
    elif homecoming_winners:
        deciding = 5
        winners = homecoming_winners[:]
    else:
        winners = []
    groups.append({
        "priority": 5,
        "holders": homecoming_winners[:],
        "met": deciding == 5,
        "winners": homecoming_winners[:] if deciding == 5 else [],
    })

    state["result"] = {
        "target": state["target"],
        "harmony": harmony_rows,
        "harmony_total": harmony_total,
        "harmony_success": success,
        "suspicion": suspicion_rows,
        "suspicion_raw": raw_totals,
        "suspicion_totals": totals,
        "imprisoned": imprisoned,
        "no_charge": no_charge,
        "hands": hands,
        "roles": roles,
        "criminal_in_pile": "criminal" in harmony_kinds,
        "criminal_absent": criminal_absent,
        "groups": groups,
        "deciding_priority": deciding,
        "winners": winners[:],
        "outcome": "winners" if deciding is not None else "annihilation",
    }
    state["winner"] = winners[:]
    state["win_reason"] = f"priority_{deciding}" if deciding is not None else "annihilation"
    state["active"] = None
    state["pending"] = None
    state["infected"] = {}
    state["ready"] = []
    state["review_revision"] = state["revision"] + 1
    state["phase"] = "final_review"
    state["game_over"] = False
    _log(state, "end")


# --------------------------------------------------------------------------- #
# Bot (view-only heuristics)                                                  #
# --------------------------------------------------------------------------- #

# The Lady wins at priority 4 whenever she is not imprisoned, so she is neutral
# about the embalming itself but worth keeping (see _keep_value).
ROLE_WEIGHT = {
    "president": 1.0, "class_committee": 1.0, "talent": 1.0, "discipline": 1.0,
    "health": 1.0, "lady": 0.4, "library": 1.0, "newspaper": 1.0,
    "homecoming": 0.2, "alien": -0.2, "accomplice": -0.7, "criminal": -0.6, "infected": -1.4,
}
SKILL_VALUE = {
    "lady": 1.1, "library": 0.9, "newspaper": 0.5, "homecoming": 0.8, "class_committee": 0.7,
    "discipline": 0.8, "talent": 1.2, "health": 1.0, "accomplice": 0.9, "infected": 0.6,
    "president": -0.3, "alien": -1.5,
}


def _stance(hand: List[Dict]) -> Tuple[int, float, List[str]]:
    visible = [card["kind"] for card in hand if card.get("kind")]
    score = sum(ROLE_WEIGHT.get(kind, 0.0) for kind in visible)
    wants_harmony = 1 if score >= 0.5 else -1 if score <= -0.5 else 0
    return wants_harmony, score, visible


def _keep_value(kind: Optional[str], wants_harmony: int) -> float:
    if kind is None:
        return 0.6
    if kind == "criminal":
        return 3.0
    if kind == "infected":
        return 1.8 if wants_harmony < 0 else 0.7
    if kind in ("accomplice", "alien"):
        return 1.3
    if kind == "homecoming":
        return 1.4
    if kind == "lady":
        return 1.5
    if PRIORITY[kind] == 4:
        return 1.1 if wants_harmony >= 0 else 0.5
    return 0.8


def _known_pile(view: Dict) -> List[Optional[str]]:
    pile: List[Optional[str]] = [entry.get("known_kind") for entry in view["harmony"]]
    notes = [note for note in view.get("notes", []) if note.get("type") == "library"]
    if notes:
        snapshot = notes[-1].get("cards") or []
        if len(snapshot) == len(pile):
            return list(snapshot)
    return pile


def _pile_value(kind: Optional[str], wants_harmony: int) -> float:
    if kind is None:
        return 0.0
    if wants_harmony > 0:
        return float(MP[kind])
    if wants_harmony < 0:
        return 2.0 - MP[kind]
    return 0.5 * MP[kind]


def _best_pile_index(view: Dict, wants_harmony: int) -> int:
    pile = _known_pile(view)
    if not pile:
        return 0
    best_index = 0
    best_value = None
    for index, kind in enumerate(pile):
        value = _pile_value(kind, wants_harmony) + random.uniform(-0.05, 0.05)
        if best_value is None or value > best_value:
            best_index, best_value = index, value
    return best_index


def _embalm_score(mp: int, wants_harmony: int, need: float) -> float:
    if wants_harmony > 0:
        score = 0.9 * mp + (1.2 if need > 0 else -0.4)
        if need > 0 and mp >= 2:
            score += 0.6
        return score
    if wants_harmony < 0:
        return 0.9 * (1 - mp) + (1.0 if need <= 1 else 0.2)
    return 0.5 * mp


def _suspect_score(mp: int, target_count: int, top_count: int, holds_alien: bool) -> float:
    score = 0.3 + 0.45 * mp
    if holds_alien:
        score += 0.5 if target_count == 0 else -0.2
    elif target_count >= top_count:
        score += 0.5
    return score


def _skill_score(kind: str, view: Dict, hand_size: int) -> float:
    base = SKILL_VALUE[kind]
    pile_size = len(view["harmony"])
    targets = view["options"]["skill_targets"]
    if kind == "infected" and (hand_size < 3 or pile_size == 0):
        return -0.8
    if kind in ("library", "homecoming") and pile_size == 0:
        return -0.5
    if kind == "newspaper":
        participants = sum(1 for player in view["players"] if player["hand_count"] > 1)
        if participants < 2:
            return -0.5
    if kind == "talent" and any(note.get("type") == "talent" for note in view.get("notes", [])):
        return 0.3
    if kind == "accomplice" and sum(player["suspicion_count"] for player in view["players"]) == 0:
        return -0.5
    if kind in targets and not targets[kind]:
        return -0.5
    return base


def _bot_play(view: Dict) -> Optional[Dict]:
    hand = view["your_hand"]
    playable = set(view["playable"])
    options = view["options"]
    revision = view["revision"]
    wants_harmony, _, visible = _stance(hand)
    holds_alien = "alien" in visible
    pile = _known_pile(view)
    known_mp = sum(MP[kind] for kind in pile if kind)
    unknown = len(pile) - sum(1 for kind in pile if kind)
    need = view["target"] - (known_mp + 0.9 * unknown)
    counts = {player["player_id"]: player["suspicion_count"] for player in view["players"]}
    top_count = max(counts.values()) if counts else 0
    hand_size = len(hand)

    candidates: List[Tuple[float, Dict]] = []

    def add(score: float, action: Dict) -> None:
        candidates.append((score + random.uniform(-0.15, 0.15), action))

    for card in hand:
        card_id = card["id"]
        if card_id not in playable:
            continue
        kind = card.get("kind")
        mp = MP[kind] if kind else 1
        keep = _keep_value(kind, wants_harmony)
        add(_embalm_score(mp, wants_harmony, need) - 0.35 * keep,
            {"type": "play", "revision": revision, "card": card_id, "mode": "embalm"})
        for target in options["suspect_targets"]:
            add(_suspect_score(mp, counts.get(target, 0), top_count, holds_alien) - 0.25 * keep,
                {"type": "play", "revision": revision, "card": card_id, "mode": "suspect", "target": target})
        if kind and not card.get("concealed"):
            base = _skill_score(kind, view, hand_size)
            if base <= -0.4:
                continue
            if kind in options["skill_targets"]:
                for target in options["skill_targets"][kind]:
                    add(base + 0.1 - 0.2 * keep,
                        {"type": "play", "revision": revision, "card": card_id, "mode": "skill", "target": target})
            else:
                add(base - 0.2 * keep,
                    {"type": "play", "revision": revision, "card": card_id, "mode": "skill"})
    if not candidates:
        return None
    return max(candidates, key=lambda item: item[0])[1]


def _bot_respond(view: Dict) -> Optional[Dict]:
    pending = view["pending"]
    if not pending:
        return None
    kind = pending["type"]
    hand = view["your_hand"]
    wants_harmony, _, visible = _stance(hand)
    answer: Dict[str, Any] = {"type": "respond", "revision": view["revision"], "pending": kind}
    if kind in ("class_swap", "lady_give", "newspaper_pass"):
        if not hand:
            return None
        card = min(hand, key=lambda item: (_keep_value(item.get("kind"), wants_harmony), item["id"]))
        answer["card"] = card["id"]
        return answer
    if kind == "homecoming_swap":
        if not hand or not view["harmony"]:
            return None
        criminal = next((card for card in hand if card.get("kind") == "criminal"), None)
        if criminal is not None and wants_harmony >= 0:
            # P3 beats P4, so a harmony player wants the Criminal out of every hand.
            card = criminal
        else:
            card = min(hand, key=lambda item: (_keep_value(item.get("kind"), wants_harmony), item["id"]))
        answer["card"] = card["id"]
        answer["pile_index"] = _best_pile_index(view, wants_harmony)
        return answer
    if kind == "infected_take":
        answer["pile_index"] = _best_pile_index(view, wants_harmony)
        return answer
    if kind == "health_take":
        target = next((player for player in view["players"] if player["player_id"] == pending.get("target")), None)
        eligible = [row for row in (target or {}).get("used", []) if row["kind"] != "health"]
        if not eligible:
            return None
        best = max(eligible, key=lambda row: (
            2.0 if row["kind"] == "infected" else 0.0,
            _pile_value(row["kind"], wants_harmony),
            row["id"],
        ))
        answer["used_card"] = best["id"]
        return answer
    if kind == "accomplice_move":
        me = view["you"]
        counts = {player["player_id"]: player["suspicion_count"] for player in view["players"]}
        sources = [pid for pid, count in counts.items() if count > 0]
        if not sources:
            return None
        source = max(sources, key=lambda pid: (counts[pid], pid))
        destinations = [pid for pid in counts if pid != me and pid != source]
        if not destinations:
            return None
        destination = min(destinations, key=lambda pid: (counts[pid], pid))
        answer.update({"source": source, "source_index": 0, "destination": destination})
        return answer
    if kind == "talent_response":
        answer["pretend"] = "alien" in visible and "criminal" not in visible and random.random() < 0.5
        return answer
    return None


def _bot_policy(view: Dict) -> Optional[Dict]:
    legal = view.get("legal_actions") or []
    if "confirm" in legal:
        return {"type": "confirm", "revision": view["revision"]}
    if "respond" in legal:
        return _bot_respond(view)
    if "play" in legal:
        return _bot_play(view)
    return None


def _bot_fallback(view: Dict) -> Optional[Dict]:
    """A provably legal action, used only if the scored choice is rejected."""
    legal = view.get("legal_actions") or []
    revision = view["revision"]
    if "confirm" in legal:
        return {"type": "confirm", "revision": revision}
    if "play" in legal and view["playable"]:
        return {"type": "play", "revision": revision, "card": view["playable"][0], "mode": "embalm"}
    if "respond" in legal and view["pending"]:
        kind = view["pending"]["type"]
        answer: Dict[str, Any] = {"type": "respond", "revision": revision, "pending": kind}
        hand = view["your_hand"]
        if kind in ("class_swap", "lady_give", "newspaper_pass", "homecoming_swap"):
            if not hand:
                return None
            answer["card"] = hand[0]["id"]
        if kind in ("homecoming_swap", "infected_take"):
            answer["pile_index"] = 0
        if kind == "health_take":
            target = next((player for player in view["players"]
                           if player["player_id"] == view["pending"].get("target")), None)
            eligible = [row for row in (target or {}).get("used", []) if row["kind"] != "health"]
            if not eligible:
                return None
            answer["used_card"] = eligible[0]["id"]
        if kind == "accomplice_move":
            me = view["you"]
            sources = [player["player_id"] for player in view["players"] if player["suspicion_count"] > 0]
            if not sources:
                return None
            source = sources[0]
            destinations = [player["player_id"] for player in view["players"]
                            if player["player_id"] not in (me, source)]
            if not destinations:
                return None
            answer.update({"source": source, "source_index": 0, "destination": destinations[0]})
        if kind == "talent_response":
            answer["pretend"] = False
        return answer
    return None


# --------------------------------------------------------------------------- #
# Game module                                                                 #
# --------------------------------------------------------------------------- #

class EmbalmingGirlGame:
    game_id = GAME_ID
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS
    SERVER_HOOKS = GameServerHooks(
        bot_action_visibility=_public_action,
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        restore_for_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = {} if config is None else config
        if not _CONFIG_VALIDATOR.is_valid(config):
            raise ValueError("Embalming Girl uses the standard rules without configuration.")
        ordered = sorted(players, key=lambda player: player.get("seat", 0))
        ids = [player["player_id"] for player in ordered]
        count = len(ids)
        if not MIN_PLAYERS <= count <= MAX_PLAYERS:
            raise ValueError("Embalming Girl needs 3 to 6 players.")
        if any(not isinstance(pid, str) or not pid for pid in ids) or len(set(ids)) != count:
            raise ValueError("Player IDs must be unique nonempty strings.")

        deck = _build_deck(count)
        random.shuffle(deck)
        hand_size = HAND_SIZE[count]
        state: Dict[str, Any] = {
            "game_id": GAME_ID,
            "version": 1,
            "config": {},
            "turn_order": ids,
            "player_meta": {player["player_id"]: copy.deepcopy(player) for player in ordered},
            "players": {pid: {"hand": [], "used": [], "finished": False, "notes": []} for pid in ids},
            "cards": {card_id: {"id": card_id, "kind": card_id.rsplit("_", 1)[0], "concealed": False}
                      for card_id in deck},
            "harmony": [],
            "suspicion": {pid: [] for pid in ids},
            "infected": {},
            "active": None,
            "start_player": None,
            "round": 1,
            "turn": 0,
            "target": TARGET_BASE - count,
            "pending": None,
            "phase": "play",
            "result": None,
            "winner": [],
            "win_reason": None,
            "ready": [],
            "revision": 0,
            "review_revision": None,
            "log": [],
            "game_over": False,
        }
        for pid in ids:
            state["players"][pid]["hand"] = deck[:hand_size]
            deck = deck[hand_size:]
        for pid in ids:
            if "president" in _hand_kinds(state, pid):
                state["start_player"] = pid
                break
        if state["start_player"] is None:
            raise ValueError("The Student President card is missing from the deck.")
        state["active"] = state["start_player"]
        _log(state, "start", actor=state["start_player"], kind="president")
        _begin_turn(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        if state["phase"] == "final_review":
            return [] if player_id in state["ready"] else ["confirm"]
        if state["phase"] != "play":
            return []
        pending = state["pending"]
        if pending is not None:
            if player_id in pending["responders"] and player_id not in pending["responses"]:
                return ["respond"]
            return []
        if player_id == state["active"] and _playable_cards(state, player_id):
            return ["play"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not _ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action."
        for key in ("revision", "pile_index", "source_index"):
            if key in action and type(action[key]) is not int:
                return [], "Action numbers must be integers."
        action_type = action["type"]
        revision = action["revision"]
        confirm_ok = (
            action_type == "confirm"
            and state["phase"] == "final_review"
            and state["review_revision"] is not None
            and state["review_revision"] <= revision <= state["revision"]
        )
        if revision != state["revision"] and not confirm_ok:
            return [], "This decision has already changed."
        if action_type not in EmbalmingGirlGame.get_legal_actions(state, player_id):
            return [], "It is not your decision."
        error: Optional[str] = None
        if action_type == "play":
            error = _apply_play(state, player_id, action)
        elif action_type == "respond":
            error = _apply_respond(state, player_id, action)
        else:
            state["ready"].append(player_id)
            if len(set(state["ready"])) == len(state["turn_order"]):
                state["phase"] = "game_over"
                state["game_over"] = True
        if error:
            return [], error
        state["revision"] += 1
        payload = _public_action(action)
        payload["player_id"] = player_id
        return [{"type": f"{GAME_ID}:action", "payload": payload}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        order = state["turn_order"]
        reveal = state["phase"] in ("final_review", "game_over")
        legal = EmbalmingGirlGame.get_legal_actions(state, viewer_id)
        players = []
        for pid in order:
            player = state["players"][pid]
            meta = state["player_meta"].get(pid, {})
            entries = state["suspicion"][pid]
            players.append({
                "player_id": pid,
                "name": meta.get("name") or "Guest",
                "seat": meta.get("seat"),
                "is_bot": bool(meta.get("is_bot")),
                "is_you": pid == viewer_id,
                "hand_count": len(player["hand"]),
                "finished": player["finished"],
                "used": [{"id": card_id, "kind": _kind(state, card_id)} for card_id in player["used"]],
                "suspicion_count": len(entries),
                "known_suspicions": [
                    {"index": index, "kind": _kind(state, entry["card"])}
                    for index, entry in enumerate(entries)
                    if entry.get("by") == viewer_id and entry.get("known")
                ],
                "ready": pid in state["ready"],
            })
        harmony = [
            {
                "index": index,
                "by": entry.get("by"),
                "known_kind": _kind(state, entry["card"])
                if entry.get("by") == viewer_id and entry.get("known") else None,
            }
            for index, entry in enumerate(state["harmony"])
        ]
        own = state["players"].get(viewer_id)
        your_hand = []
        if own:
            for card_id in own["hand"]:
                card = state["cards"][card_id]
                blind = bool(card["concealed"]) and not reveal
                your_hand.append({
                    "id": card_id,
                    "kind": None if blind else card["kind"],
                    "concealed": blind,
                    "modes": _card_modes(state, card_id) if not reveal else [],
                })
        skill_targets = {
            kind: _skill_targets(state, viewer_id, kind)
            for kind in TARGETED_SKILLS
        } if "play" in legal else {}
        options = {
            "embalm": True,
            "suspect_targets": [pid for pid in order if pid != viewer_id],
            "skill_targets": skill_targets,
        }
        start = state["start_player"]
        rotation = order[order.index(start):] + order[:order.index(start)] if start in order else order
        return copy.deepcopy({
            "game_id": GAME_ID,
            "you": viewer_id,
            "revision": state["revision"],
            "phase": state["phase"],
            "round": state["round"],
            "turn": state["turn"],
            "target": state["target"],
            "start_player": start,
            "active": state["active"],
            "order": rotation,
            "players": players,
            "harmony": harmony,
            "harmony_count": len(harmony),
            "your_hand": your_hand,
            "notes": own["notes"] if own else [],
            "playable": _playable_cards(state, viewer_id) if "play" in legal else [],
            "options": options,
            "pending": _public_pending(state),
            "card_types": CARD_TYPES,
            "result": state["result"],
            "ready": state["ready"][:],
            "winner": state["winner"][:],
            "win_reason": state["win_reason"],
            "game_over": state["game_over"],
            "legal_actions": legal,
            "log": state["log"],
            "config": {},
        })

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        view = EmbalmingGirlGame.get_public_view(state, bot_id)
        action = _bot_policy(view)
        if action is not None:
            probe = copy.deepcopy(state)
            _, error = EmbalmingGirlGame.apply_action(probe, bot_id, action)
            if error is None:
                return action
        return _bot_fallback(view)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
