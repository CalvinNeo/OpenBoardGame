"""I'm the Boss! / 我是大老板 — deal-making and negotiation for 3-6 players.

Rules implemented from Sid Sackson's I'm the Boss! (1994), using the 2023
English rulebook and its board diagram for the 16 deal spaces, the dividend
tiles and the end-of-game die. Board data lives in
``game/assets/im_the_boss/board.json``; the design notes, including the bot
strategy, are in ``designs/task264.md``.

Recorded interpretations where the table game relies on free speech:

* Negotiation is a structured protocol. Players post asks, the boss posts a
  proposal (one representative per colour plus a payout per player), the
  required parties accept, every other player is polled for interventions,
  and the boss then finalises the deal.
* Travel, Boss and three-card Recruit plays open a STOP window. Every other
  player is polled in seat order and the play resolves only once all of them
  decline to stop it.
* The first player places the pawn on the opening space (the rulebook hands
  that job to the player on their right).
* Money is tracked as whole millions and hidden from other players until the
  game ends, matching the rule that cash may be stacked out of sight.
"""
import copy
import itertools
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks

GAME_ID = "im_the_boss"
PUBLIC = "public"
LOG_LIMIT = 160

_ASSETS = Path(__file__).resolve().parent / "assets" / GAME_ID
_BOARD = json.loads((_ASSETS / "board.json").read_text(encoding="utf-8"))

COLORS: Tuple[str, ...] = tuple(_BOARD["colors"])
SPACES: Tuple[Dict[str, Any], ...] = tuple(
    {
        "index": index,
        "id": item["id"],
        "groups": [{"colors": tuple(group["colors"]), "count": int(group["count"])}
                   for group in item["groups"]],
        "dividend": int(item["dividend"]),
    }
    for index, item in enumerate(_BOARD["spaces"])
)
SPACE_COUNT = len(SPACES)
DEAL_VALUES: Tuple[int, ...] = tuple(int(value) for value in _BOARD["deal_values"])
END_THRESHOLDS: Dict[int, int] = {int(key): int(value)
                                  for key, value in _BOARD["end_thresholds"].items()}
SHORT_GAME_DEALS = int(_BOARD["short_game_deals"])
_SETUP = _BOARD["setup"]
HAND_SIZE = int(_SETUP["hand_size"])
HAND_LIMIT = int(_SETUP["hand_limit"])
DRAW_COUNT = int(_SETUP["draw_count"])
INVESTORS_BY_PLAYERS: Dict[int, int] = {int(key): int(value)
                                        for key, value in _SETUP["investors_by_players"].items()}
MUST_DEAL_HAND = 10

CARDS: Dict[int, Dict[str, Any]] = {}


def _build_cards() -> None:
    deck = _BOARD["deck"]
    card_id = 0
    for color in COLORS:
        for _ in range(int(deck["team_per_color"])):
            CARDS[card_id] = {"id": card_id, "kind": "team", "color": color}
            card_id += 1
    for color in COLORS:
        for _ in range(int(deck["travel_per_color"])):
            CARDS[card_id] = {"id": card_id, "kind": "travel", "color": color}
            card_id += 1
    for _ in range(int(deck["travel_wild"])):
        CARDS[card_id] = {"id": card_id, "kind": "travel", "color": None}
        card_id += 1
    for kind in ("recruit", "boss", "stop"):
        for _ in range(int(deck[kind])):
            CARDS[card_id] = {"id": card_id, "kind": kind, "color": None}
            card_id += 1


_build_cards()
CARD_COUNT = len(CARDS)

PHASES = (
    "place_pawn", "turn_choice", "after_move", "negotiation", "stop_window",
    "close_check", "gavel", "hand_limit", "round_end", "game_over",
)

ACTION_TYPES = (
    "place_pawn", "start_deal", "roll_move", "draw_cards",
    "play_team", "set_ask", "propose_deal", "accept_deal", "withdraw_accept",
    "play_travel", "play_recruit", "play_boss", "play_stop", "pass_stop",
    "declare_close", "pass_close", "finalize_deal", "declare_fail",
    "discard", "next_round", "confirm_end", "play_again",
)

_CARD_REF: Dict[str, Any] = {"type": "integer", "minimum": 0, "maximum": CARD_COUNT - 1}
_REP_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "color": {"enum": list(COLORS)},
        "kind": {"enum": ["investor", "team"]},
        "owner": {"type": "string", "minLength": 1, "maxLength": 64},
        "card": _CARD_REF,
    },
    "required": ["color", "kind", "owner"],
    "additionalProperties": False,
}
ACTION_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "space": {"type": "integer", "minimum": 0, "maximum": SPACE_COUNT - 1},
        "card": _CARD_REF,
        "amount": {"type": "integer", "minimum": 0, "maximum": 999},
        "color": {"enum": list(COLORS)},
        "target_kind": {"enum": ["investor", "team"]},
        "target_color": {"enum": list(COLORS)},
        "target_card": _CARD_REF,
        "reps": {"type": "array", "items": _REP_SCHEMA, "maxItems": len(COLORS)},
        "payouts": {
            "type": "object",
            "additionalProperties": {"type": "integer", "minimum": 0, "maximum": 999},
        },
    },
    "required": ["type"],
    "additionalProperties": False,
}
CONFIG_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "seed": {
            "oneOf": [
                {"type": "integer"},
                {"type": "string", "minLength": 1, "maxLength": 80},
            ]
        },
        "short_game": {"type": "boolean"},
        "fixed_turn_order": {"type": "boolean"},
        "must_deal_at_10": {"type": "boolean"},
    },
    "additionalProperties": False,
}
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #

def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _rng(state: Dict[str, Any]) -> random.Random:
    state["rng_counter"] = int(state.get("rng_counter", 0)) + 1
    return random.Random("%s:%d" % (state.get("seed", ""), state["rng_counter"]))


def _emit(events: List[Dict[str, Any]], kind: str, payload: Dict[str, Any]) -> None:
    events.append({"type": kind, "payload": dict(payload)})


def _log(state: Dict[str, Any], kind: str, payload: Dict[str, Any]) -> None:
    entry = {"kind": kind, "turn": state.get("turn", 0),
             "negotiation": state.get("negotiation_id", 0)}
    entry.update(payload)
    state["log"].append(entry)
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][: len(state["log"]) - LOG_LIMIT]


def _hand(state: Dict[str, Any], pid: str) -> List[int]:
    return state["players"][pid]["hand"]


def _public_card(card_id: int) -> Dict[str, Any]:
    card = CARDS[card_id]
    return {"id": card_id, "kind": card["kind"], "color": card["color"]}


def _human_ids(state: Dict[str, Any]) -> List[str]:
    return [pid for pid in state["turn_order"] if not state["player_meta"][pid].get("is_bot")]


def _bot_ids(state: Dict[str, Any]) -> List[str]:
    return [pid for pid in state["turn_order"] if state["player_meta"][pid].get("is_bot")]


def _all_ready(state: Dict[str, Any]) -> bool:
    return set(state["turn_order"]) <= set(state["ready"])


def _count_kind(hand: Sequence[int], kind: str) -> int:
    return sum(1 for card_id in hand if CARDS[card_id]["kind"] == kind)


def _cards_of_kind(hand: Sequence[int], kind: str) -> List[Dict[str, Any]]:
    return [CARDS[card_id] for card_id in hand if CARDS[card_id]["kind"] == kind]


def _find_table_card(state: Dict[str, Any], card_id: Any) -> Optional[Dict[str, Any]]:
    if not _is_int(card_id):
        return None
    for row in state["table_cards"]:
        if row["id"] == card_id:
            return row
    return None


def _current_space(state: Dict[str, Any]) -> Dict[str, Any]:
    return SPACES[state["pawn"]]


def _deal_value(state: Dict[str, Any]) -> int:
    return DEAL_VALUES[min(state["deal_index"], len(DEAL_VALUES) - 1)]


def _deal_total(state: Dict[str, Any]) -> int:
    return _current_space(state)["dividend"] * _deal_value(state)


def _teams_needed(space: Dict[str, Any]) -> int:
    return sum(group["count"] for group in space["groups"])


def _space_colors(space: Dict[str, Any]) -> List[str]:
    seen: List[str] = []
    for group in space["groups"]:
        for color in group["colors"]:
            if color not in seen:
                seen.append(color)
    return seen


def _color_selections(space: Dict[str, Any]) -> List[Tuple[str, ...]]:
    """Every legal set of colours that satisfies all groups of a space."""
    per_group = [list(itertools.combinations(group["colors"], group["count"]))
                 for group in space["groups"]]
    return [tuple(color for combo in selection for color in combo)
            for selection in itertools.product(*per_group)]


def _next_uncovered(state: Dict[str, Any], from_index: int) -> int:
    for step in range(1, SPACE_COUNT + 1):
        index = (from_index + step) % SPACE_COUNT
        if index not in state["covered"]:
            return index
    return from_index


def _draw(state: Dict[str, Any], count: int) -> List[int]:
    drawn: List[int] = []
    for _ in range(count):
        if not state["deck"]:
            if not state["discard"]:
                break
            rng = _rng(state)
            rng.shuffle(state["discard"])
            state["deck"] = state["discard"]
            state["discard"] = []
        drawn.append(state["deck"].pop())
    return drawn


# --------------------------------------------------------------------------- #
# Negotiation helpers
# --------------------------------------------------------------------------- #

def _investor_rep(state: Dict[str, Any], color: str) -> Optional[Dict[str, Any]]:
    owner = state["investor_owner"].get(color)
    if owner == PUBLIC or state["investor_travel"].get(color):
        return None
    return {"color": color, "kind": "investor", "owner": owner, "card": None}


def _team_reps(state: Dict[str, Any], color: str) -> List[Dict[str, Any]]:
    return [
        {"color": color, "kind": "team", "owner": row["owner"], "card": row["id"]}
        for row in state["table_cards"]
        if CARDS[row["id"]]["color"] == color
    ]


def _available_reps(state: Dict[str, Any], color: str) -> List[Dict[str, Any]]:
    reps: List[Dict[str, Any]] = []
    investor = _investor_rep(state, color)
    if investor is not None:
        reps.append(investor)
    reps.extend(_team_reps(state, color))
    return reps


def _normalize_reps(state: Dict[str, Any], raw: Any) -> Optional[List[Dict[str, Any]]]:
    if not isinstance(raw, list):
        return None
    reps: List[Dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict):
            return None
        color = item.get("color")
        kind = item.get("kind")
        owner = item.get("owner")
        if color not in COLORS or kind not in ("investor", "team") or owner not in state["players"]:
            return None
        if kind == "investor":
            reps.append({"color": color, "kind": "investor", "owner": owner, "card": None})
        else:
            card_id = item.get("card")
            if not _is_int(card_id):
                return None
            reps.append({"color": color, "kind": "team", "owner": owner, "card": card_id})
    return reps


def _proposal_error(state: Dict[str, Any], proposal: Optional[Dict[str, Any]]) -> Optional[str]:
    if not isinstance(proposal, dict):
        return "There is no proposal."
    boss = proposal.get("by")
    if boss not in state["players"]:
        return "Unknown boss."
    reps = proposal.get("reps") or []
    colors = [rep.get("color") for rep in reps]
    if len(set(colors)) != len(colors):
        return "Each colour can have only one representative."
    space = _current_space(state)
    allowed: List[str] = []
    for group in space["groups"]:
        allowed.extend(group["colors"])
        if sum(1 for color in colors if color in group["colors"]) != group["count"]:
            return "The representatives do not match this deal's requirements."
    if any(color not in allowed for color in colors):
        return "A representative uses a colour this deal does not need."
    for rep in reps:
        if rep.get("kind") == "investor":
            owner = state["investor_owner"].get(rep.get("color"))
            if owner == PUBLIC or owner != rep.get("owner"):
                return "That investor is not available."
            if state["investor_travel"].get(rep["color"]):
                return "That investor is travelling."
        elif rep.get("kind") == "team":
            row = _find_table_card(state, rep.get("card"))
            if row is None or row["owner"] != rep.get("owner"):
                return "That team card is not on the table."
            if CARDS[row["id"]]["color"] != rep.get("color"):
                return "That team card has a different colour."
        else:
            return "Unknown representative."
    payouts = proposal.get("payouts") or {}
    others = 0
    for pid, amount in payouts.items():
        if pid not in state["players"]:
            return "Unknown player in the payouts."
        if not _is_int(amount) or amount < 0:
            return "Payouts must be whole millions."
        if pid != boss:
            others += amount
    if others > _deal_total(state):
        return "The payouts exceed this deal's value."
    if payouts.get(boss, 0) != _deal_total(state) - others:
        return "The boss keeps whatever is left."
    return None


def _required_acceptors(state: Dict[str, Any], proposal: Dict[str, Any]) -> List[str]:
    boss = proposal["by"]
    needed = set()
    for rep in proposal["reps"]:
        if rep["owner"] != boss:
            needed.add(rep["owner"])
    for pid, amount in proposal["payouts"].items():
        if pid != boss and amount > 0:
            needed.add(pid)
    return [pid for pid in state["turn_order"] if pid in needed]


def _proposal_ready(state: Dict[str, Any]) -> bool:
    proposal = state["proposal"]
    if proposal is None or _proposal_error(state, proposal) is not None:
        return False
    accepted = set(proposal["accepted"])
    return all(pid in accepted for pid in _required_acceptors(state, proposal))


def _clear_proposal(state: Dict[str, Any]) -> None:
    state["proposal"] = None


def _proposal_uses_investor(state: Dict[str, Any], color: str) -> bool:
    proposal = state["proposal"]
    if not proposal:
        return False
    return any(rep["kind"] == "investor" and rep["color"] == color
               for rep in proposal["reps"])


def _proposal_uses_team_card(state: Dict[str, Any], card_id: int) -> bool:
    proposal = state["proposal"]
    if not proposal:
        return False
    return any(rep["kind"] == "team" and rep.get("card") == card_id
               for rep in proposal["reps"])


def _recruit_targets(state: Dict[str, Any], pid: str) -> List[str]:
    public = [color for color in COLORS if state["investor_owner"][color] == PUBLIC]
    if public:
        return public
    return [color for color in COLORS
            if state["investor_owner"][color] not in (PUBLIC, pid)]


def _travel_target(state: Dict[str, Any], card: Dict[str, Any], action: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    kind = action.get("target_kind")
    if kind == "investor":
        color = action.get("target_color")
        if color not in COLORS:
            return None
        if card["color"] is not None and card["color"] != color:
            return None
        if _investor_rep(state, color) is None:
            return None
        return {"kind": "investor", "color": color}
    if kind == "team":
        row = _find_table_card(state, action.get("target_card"))
        if row is None:
            return None
        if card["color"] is not None and card["color"] != CARDS[row["id"]]["color"]:
            return None
        return {"kind": "team", "card": row["id"]}
    return None


def _travel_targets(state: Dict[str, Any], card: Dict[str, Any]) -> List[Dict[str, Any]]:
    targets: List[Dict[str, Any]] = []
    color = card["color"]
    for candidate in COLORS:
        if color is not None and candidate != color:
            continue
        if _investor_rep(state, candidate) is not None:
            targets.append({"kind": "investor", "color": candidate})
    for row in state["table_cards"]:
        if color is None or CARDS[row["id"]]["color"] == color:
            targets.append({"kind": "team", "card": row["id"]})
    return targets


def _polled_stop(state: Dict[str, Any]) -> Optional[str]:
    pending = state["pending"]
    if not pending or pending["index"] >= len(pending["poll"]):
        return None
    return pending["poll"][pending["index"]]


def _polled_close(state: Dict[str, Any]) -> Optional[str]:
    poll = state["close_poll"]
    if not poll or poll["index"] >= len(poll["order"]):
        return None
    return poll["order"][poll["index"]]


def _open_stop_window(state: Dict[str, Any], pending: Dict[str, Any],
                      events: List[Dict[str, Any]]) -> None:
    order = state["turn_order"]
    start = order.index(pending["actor"])
    pending["poll"] = [order[(start + 1 + offset) % len(order)] for offset in range(len(order) - 1)]
    pending["index"] = 0
    state["pending"] = pending
    state["phase"] = "stop_window"
    _emit(events, "stop_window", {"play": pending["kind"], "actor": pending["actor"]})
    _log(state, "stop_window", {"play": pending["kind"], "actor": pending["actor"]})


def _refresh_hand_limit(state: Dict[str, Any], events: List[Dict[str, Any]]) -> None:
    state["hand_limit_queue"] = [pid for pid in state["turn_order"]
                                 if len(_hand(state, pid)) > HAND_LIMIT]
    if not state["hand_limit_queue"]:
        _apply_resume(state, events)


def _resolve_pending(state: Dict[str, Any], events: List[Dict[str, Any]]) -> None:
    pending = state["pending"]
    state["pending"] = None
    kind = pending["kind"]
    detail: Dict[str, Any] = {"play": kind, "actor": pending["actor"]}
    if kind == "travel":
        target = pending["target"]
        detail["target"] = dict(target)
        if target["kind"] == "investor":
            state["investor_travel"][target["color"]] = True
            if _proposal_uses_investor(state, target["color"]):
                _clear_proposal(state)
        else:
            row = _find_table_card(state, target["card"])
            if row is not None:
                state["table_cards"].remove(row)
                state["discard"].append(row["id"])
                if _proposal_uses_team_card(state, row["id"]):
                    _clear_proposal(state)
    elif kind == "recruit":
        color = pending["color"]
        state["investor_owner"][color] = pending["actor"]
        detail["color"] = color
        if _proposal_uses_investor(state, color):
            _clear_proposal(state)
    elif kind == "boss":
        state["boss"] = pending["actor"]
        _clear_proposal(state)
    _emit(events, "play_resolved", detail)
    _log(state, "play_resolved", detail)
    from_phase = pending["from"]
    if from_phase == "close_check":
        state["close_poll"] = None
        state["phase"] = "negotiation"
    elif from_phase == "hand_limit":
        state["phase"] = "hand_limit"
        _refresh_hand_limit(state, events)
    else:
        state["phase"] = "negotiation"


def _open_close_check(state: Dict[str, Any], events: List[Dict[str, Any]]) -> None:
    order = state["turn_order"]
    start = order.index(state["boss"])
    poll = [order[(start + 1 + offset) % len(order)] for offset in range(len(order) - 1)]
    state["close_poll"] = {"order": poll, "index": 0}
    state["phase"] = "close_check"
    _emit(events, "close_declared", {"boss": state["boss"]})
    _log(state, "close_declared", {"boss": state["boss"]})


# --------------------------------------------------------------------------- #
# Turn flow and resolution
# --------------------------------------------------------------------------- #

def _begin_turn(state: Dict[str, Any], pid: str, events: List[Dict[str, Any]]) -> None:
    state["current_turn"] = pid
    state["turn_owner"] = pid
    state["moved"] = False
    state["phase"] = "turn_choice"
    _emit(events, "turn_started", {"player": pid})


def _advance_turn(state: Dict[str, Any], anchor: Optional[str],
                  events: List[Dict[str, Any]]) -> None:
    order = state["turn_order"]
    if anchor in order:
        index = (order.index(anchor) + 1) % len(order)
    else:
        index = (int(state.get("turn_index", 0)) + 1) % len(order)
    state["turn_index"] = index
    state["turn"] = int(state.get("turn", 0)) + 1
    _begin_turn(state, order[index], events)


def _queue_hand_limits(state: Dict[str, Any], resume: Dict[str, Any]) -> bool:
    state["resume"] = resume
    queue = [pid for pid in state["turn_order"] if len(_hand(state, pid)) > HAND_LIMIT]
    if not queue:
        return False
    state["hand_limit_queue"] = queue
    state["phase"] = "hand_limit"
    return True


def _apply_resume(state: Dict[str, Any], events: List[Dict[str, Any]]) -> None:
    resume = state.get("resume") or {}
    kind = resume.get("kind")
    if kind == "next_turn":
        state["resume"] = None
        _advance_turn(state, resume.get("anchor"), events)
    elif kind == "round_end":
        state["phase"] = "round_end"
        state["ready"] = _bot_ids(state)
        if _all_ready(state):
            state["resume"] = None
            _advance_turn(state, resume.get("anchor"), events)
    elif kind == "game_over":
        state["resume"] = None
        _finish_game(state, events, resume.get("reason"))


def _cleanup_negotiation(state: Dict[str, Any]) -> None:
    for row in state["table_cards"]:
        _hand(state, row["owner"]).append(row["id"])
    state["table_cards"] = []
    state["investor_travel"] = {}
    state["boss"] = None
    state["proposal"] = None
    state["pending"] = None
    state["close_poll"] = None
    state["asks"] = {}
    state["bot_memo"] = {}


def _finish_resolution(state: Dict[str, Any], events: List[Dict[str, Any]],
                       result: Dict[str, Any], anchor: str, game_over: bool,
                       reason: Optional[str]) -> None:
    _cleanup_negotiation(state)
    state["last_result"] = result
    state["ready"] = []
    resume = {"kind": "game_over" if game_over else "round_end",
              "anchor": anchor, "reason": reason}
    if _queue_hand_limits(state, resume):
        return
    _apply_resume(state, events)


def _finish_draw_turn(state: Dict[str, Any], pid: str,
                      events: List[Dict[str, Any]]) -> None:
    resume = {"kind": "next_turn", "anchor": pid}
    if _queue_hand_limits(state, resume):
        return
    _apply_resume(state, events)


def _finish_game(state: Dict[str, Any], events: List[Dict[str, Any]],
                 reason: Optional[str]) -> None:
    rows = []
    for pid in state["turn_order"]:
        player = state["players"][pid]
        meta = state["player_meta"][pid]
        rows.append({
            "player_id": pid,
            "name": meta.get("name", pid),
            "money": player["money"],
            "deals": copy.deepcopy(player["deals"]),
            "investors": [color for color in COLORS if state["investor_owner"][color] == pid],
        })
    best = max(row["money"] for row in rows)
    winners = [row["player_id"] for row in rows if row["money"] == best]
    state["winner_ids"] = winners
    state["result"] = {
        "rows": rows,
        "winners": winners,
        "deals_completed": state["deal_index"],
        "ended_by": reason or "last_deal",
    }
    state["game_over"] = True
    state["phase"] = "game_over"
    state["ready"] = _bot_ids(state)
    _emit(events, "game_over", {"winners": winners})
    _log(state, "game_over", {"winners": winners, "reason": reason or "last_deal"})


def _start_negotiation(state: Dict[str, Any], pid: str,
                       events: List[Dict[str, Any]]) -> None:
    state["boss"] = pid
    state["phase"] = "negotiation"
    state["proposal"] = None
    state["asks"] = {}
    state["pending"] = None
    state["close_poll"] = None
    state["bot_memo"] = {}
    state["table_cards"] = []
    state["investor_travel"] = {}
    state["negotiation_id"] = int(state.get("negotiation_id", 0)) + 1
    detail = {"boss": pid, "space": _current_space(state)["id"],
              "deal_no": state["deal_index"] + 1, "total": _deal_total(state)}
    _emit(events, "negotiation_started", detail)
    _log(state, "negotiation_started", detail)


def _resolve_success(state: Dict[str, Any], events: List[Dict[str, Any]]) -> None:
    proposal = state["proposal"]
    boss = proposal["by"]
    space_index = state["pawn"]
    deal_no = state["deal_index"] + 1
    rows = []
    for pid in state["turn_order"]:
        amount = int(proposal["payouts"].get(pid, 0))
        if amount:
            state["players"][pid]["money"] += amount
            state["players"][pid]["deals"].append({
                "deal_no": deal_no,
                "space_id": SPACES[space_index]["id"],
                "amount": amount,
                "role": "boss" if pid == boss else "partner",
            })
        rows.append({"player_id": pid, "amount": amount,
                     "role": "boss" if pid == boss else "partner"})
    used_cards = [rep["card"] for rep in proposal["reps"]
                  if rep["kind"] == "team" and rep.get("card") is not None]
    for card_id in used_cards:
        row = _find_table_card(state, card_id)
        if row is not None:
            state["table_cards"].remove(row)
        state["discard"].append(card_id)
    state["covered"].append(space_index)
    state["deal_index"] += 1
    end_roll = None
    game_over = False
    reason = None
    if state["deal_index"] >= state["deal_count"]:
        game_over = True
        reason = "last_deal"
    elif deal_no in END_THRESHOLDS:
        roll = _rng(state).randint(1, 6)
        threshold = END_THRESHOLDS[deal_no]
        ended = roll <= threshold
        end_roll = {"deal_no": deal_no, "roll": roll, "threshold": threshold, "ended": ended}
        game_over = ended
        reason = "end_die" if ended else None
    if not game_over:
        state["pawn"] = _next_uncovered(state, space_index)
    result = {
        "outcome": "success",
        "deal_no": deal_no,
        "space_id": SPACES[space_index]["id"],
        "total": proposal["total"],
        "boss": boss,
        "rows": rows,
        "reps": copy.deepcopy(proposal["reps"]),
        "end_roll": end_roll,
    }
    _emit(events, "deal_settled", {"deal_no": deal_no, "boss": boss,
                                   "total": proposal["total"], "rows": rows,
                                   "end_roll": end_roll})
    _log(state, "deal_settled", {"deal_no": deal_no, "boss": boss,
                                 "total": proposal["total"], "rows": rows,
                                 "space": SPACES[space_index]["id"]})
    anchor = boss if not state["config"]["fixed_turn_order"] else state["turn_owner"]
    _finish_resolution(state, events, result, anchor, game_over, reason)


def _resolve_failure(state: Dict[str, Any], events: List[Dict[str, Any]]) -> None:
    boss = state["boss"]
    result = {
        "outcome": "failed",
        "deal_no": state["deal_index"] + 1,
        "space_id": _current_space(state)["id"],
        "total": _deal_total(state),
        "boss": boss,
        "rows": [],
        "reps": [],
        "end_roll": None,
    }
    _emit(events, "deal_failed", {"deal_no": result["deal_no"], "boss": boss})
    _log(state, "deal_failed", {"deal_no": result["deal_no"], "boss": boss,
                                "space": result["space_id"]})
    anchor = boss if not state["config"]["fixed_turn_order"] else state["turn_owner"]
    _finish_resolution(state, events, result, anchor, False, None)


# --------------------------------------------------------------------------- #
# Action handlers
# --------------------------------------------------------------------------- #

def _handle_place_pawn(state, pid, action, events):
    if state["phase"] != "place_pawn" or state["current_turn"] != pid:
        return "Only the first player places the pawn."
    space = action.get("space")
    if not _is_int(space) or not 0 <= space < SPACE_COUNT:
        return "Choose a deal space."
    state["pawn"] = space
    _emit(events, "pawn_placed", {"player": pid, "space": SPACES[space]["id"]})
    _log(state, "pawn_placed", {"player": pid, "space": SPACES[space]["id"]})
    _begin_turn(state, pid, events)
    return None


def _handle_start_deal(state, pid, action, events):
    if state["phase"] not in ("turn_choice", "after_move") or state["current_turn"] != pid:
        return "You cannot open a negotiation right now."
    _start_negotiation(state, pid, events)
    return None


def _handle_roll_move(state, pid, action, events):
    if state["phase"] != "turn_choice" or state["current_turn"] != pid:
        return "You can only roll at the start of your turn."
    roll = _rng(state).randint(1, 6)
    index = state["pawn"]
    for _ in range(roll):
        index = _next_uncovered(state, index)
    state["pawn"] = index
    state["moved"] = True
    state["phase"] = "after_move"
    detail = {"player": pid, "roll": roll, "space": SPACES[index]["id"]}
    _emit(events, "moved", detail)
    _log(state, "moved", detail)
    return None


def _handle_draw_cards(state, pid, action, events):
    if state["phase"] != "after_move" or state["current_turn"] != pid:
        return "You can only draw after moving."
    if state["config"]["must_deal_at_10"] and len(_hand(state, pid)) >= MUST_DEAL_HAND:
        return "With ten cards you must negotiate instead of drawing."
    drawn = _draw(state, DRAW_COUNT)
    _hand(state, pid).extend(drawn)
    detail = {"player": pid, "count": len(drawn)}
    _emit(events, "cards_drawn", detail)
    _log(state, "cards_drawn", detail)
    _finish_draw_turn(state, pid, events)
    return None


def _handle_play_team(state, pid, action, events):
    if state["phase"] not in ("negotiation", "close_check"):
        return "Team cards are played during a negotiation."
    card_id = action.get("card")
    card = CARDS.get(card_id)
    if card is None or card["kind"] != "team" or card_id not in _hand(state, pid):
        return "You cannot play that card."
    _hand(state, pid).remove(card_id)
    state["table_cards"].append({"id": card_id, "owner": pid})
    detail = {"player": pid, "color": card["color"]}
    _emit(events, "team_played", detail)
    _log(state, "team_played", detail)
    if state["phase"] == "close_check":
        state["close_poll"] = None
        state["phase"] = "negotiation"
    return None


def _handle_set_ask(state, pid, action, events):
    if state["phase"] != "negotiation":
        return "You can only post an ask during a negotiation."
    amount = action.get("amount")
    if not _is_int(amount) or amount < 0 or amount > _deal_total(state):
        return "Enter an ask in whole millions."
    state["asks"][pid] = amount
    detail = {"player": pid, "amount": amount}
    _emit(events, "ask_set", detail)
    _log(state, "ask_set", detail)
    return None


def _handle_propose_deal(state, pid, action, events):
    if state["phase"] not in ("negotiation", "gavel") or state["boss"] != pid:
        return "Only the boss can propose a deal."
    reps = _normalize_reps(state, action.get("reps"))
    if reps is None:
        return "Choose a representative for every required colour."
    raw_payouts = action.get("payouts") or {}
    if not isinstance(raw_payouts, dict):
        return "Invalid payouts."
    others: Dict[str, int] = {}
    for other, amount in raw_payouts.items():
        if other not in state["players"] or other == pid:
            continue
        if not _is_int(amount) or amount < 0:
            return "Payouts must be whole millions."
        others[other] = amount
    total = _deal_total(state)
    payouts = {other: others.get(other, 0) for other in state["turn_order"]}
    payouts[pid] = total - sum(others.values())
    proposal = {
        "seq": int(state.get("proposal_seq", 0)) + 1,
        "by": pid,
        "reps": reps,
        "payouts": payouts,
        "accepted": [pid],
        "total": total,
    }
    error = _proposal_error(state, proposal)
    if error:
        return error
    state["proposal_seq"] = proposal["seq"]
    state["proposal"] = proposal
    state["close_poll"] = None
    state["phase"] = "negotiation"
    detail = {"boss": pid, "seq": proposal["seq"], "total": total,
              "payouts": dict(payouts), "reps": copy.deepcopy(reps)}
    _emit(events, "proposal", detail)
    _log(state, "proposal", detail)
    return None


def _handle_accept_deal(state, pid, action, events):
    if state["phase"] != "negotiation":
        return "There is nothing to accept right now."
    proposal = state["proposal"]
    if proposal is None or _proposal_error(state, proposal) is not None:
        return "There is no valid proposal."
    if pid not in _required_acceptors(state, proposal):
        return "You are not asked to accept this proposal."
    if pid in proposal["accepted"]:
        return "You already accepted."
    proposal["accepted"].append(pid)
    _emit(events, "accepted", {"player": pid, "seq": proposal["seq"]})
    _log(state, "accepted", {"player": pid, "seq": proposal["seq"]})
    return None


def _handle_withdraw_accept(state, pid, action, events):
    if state["phase"] not in ("negotiation", "close_check"):
        return "There is nothing to withdraw right now."
    proposal = state["proposal"]
    if proposal is None or pid == proposal["by"] or pid not in proposal["accepted"]:
        return "You have not accepted this proposal."
    proposal["accepted"].remove(pid)
    _emit(events, "withdrawn", {"player": pid, "seq": proposal["seq"]})
    _log(state, "withdrawn", {"player": pid, "seq": proposal["seq"]})
    if state["phase"] == "close_check":
        state["close_poll"] = None
        state["phase"] = "negotiation"
    return None


def _handle_play_travel(state, pid, action, events):
    if state["phase"] not in ("negotiation", "close_check"):
        return "Travel cards are played during a negotiation."
    card_id = action.get("card")
    card = CARDS.get(card_id)
    if card is None or card["kind"] != "travel" or card_id not in _hand(state, pid):
        return "You cannot play that card."
    target = _travel_target(state, card, action)
    if target is None:
        return "Choose a valid travel target."
    from_phase = state["phase"]
    _hand(state, pid).remove(card_id)
    state["discard"].append(card_id)
    if from_phase == "close_check":
        state["close_poll"] = None
    detail = {"player": pid, "color": card["color"], "target": dict(target)}
    _emit(events, "travel_played", detail)
    _log(state, "travel_played", detail)
    _open_stop_window(state, {"kind": "travel", "actor": pid, "card": card_id,
                             "target": target, "from": from_phase}, events)
    return None


def _handle_play_recruit(state, pid, action, events):
    if state["phase"] not in ("negotiation", "close_check", "hand_limit"):
        return "Recruit cards can be played now."
    hand = _hand(state, pid)
    recruits = [card_id for card_id in hand if CARDS[card_id]["kind"] == "recruit"][:3]
    if len(recruits) < 3:
        return "Recruit needs three cards."
    color = action.get("color")
    if color not in _recruit_targets(state, pid):
        return "You cannot recruit that investor."
    from_phase = state["phase"]
    for card_id in recruits:
        hand.remove(card_id)
    state["discard"].extend(recruits)
    if from_phase == "close_check":
        state["close_poll"] = None
    detail = {"player": pid, "color": color}
    _emit(events, "recruit_played", detail)
    _log(state, "recruit_played", detail)
    _open_stop_window(state, {"kind": "recruit", "actor": pid, "cards": recruits,
                             "color": color, "from": from_phase}, events)
    return None


def _handle_play_boss(state, pid, action, events):
    if state["phase"] not in ("negotiation", "close_check"):
        return "Boss cards are played during a negotiation."
    card_id = action.get("card")
    card = CARDS.get(card_id)
    if card is None or card["kind"] != "boss" or card_id not in _hand(state, pid):
        return "You cannot play that card."
    if state["boss"] == pid:
        return "You are already the boss."
    from_phase = state["phase"]
    _hand(state, pid).remove(card_id)
    state["discard"].append(card_id)
    if from_phase == "close_check":
        state["close_poll"] = None
    _emit(events, "boss_played", {"player": pid})
    _log(state, "boss_played", {"player": pid})
    _open_stop_window(state, {"kind": "boss", "actor": pid, "card": card_id,
                             "from": from_phase}, events)
    return None


def _handle_play_stop(state, pid, action, events):
    if state["phase"] != "stop_window" or _polled_stop(state) != pid:
        return "It is not your STOP response."
    card_id = action.get("card")
    card = CARDS.get(card_id)
    if card is None or card["kind"] != "stop" or card_id not in _hand(state, pid):
        return "You cannot play that card."
    _hand(state, pid).remove(card_id)
    state["discard"].append(card_id)
    pending = state["pending"]
    state["pending"] = None
    detail = {"player": pid, "play": pending["kind"], "actor": pending["actor"]}
    _emit(events, "stop_played", detail)
    _log(state, "stop_played", detail)
    from_phase = pending["from"]
    if from_phase == "close_check":
        state["phase"] = "negotiation"
    elif from_phase == "hand_limit":
        state["phase"] = "hand_limit"
        _refresh_hand_limit(state, events)
    else:
        state["phase"] = "negotiation"
    return None


def _handle_pass_stop(state, pid, action, events):
    if state["phase"] != "stop_window" or _polled_stop(state) != pid:
        return "It is not your STOP response."
    pending = state["pending"]
    pending["index"] += 1
    if pending["index"] >= len(pending["poll"]):
        _resolve_pending(state, events)
    return None


def _handle_declare_close(state, pid, action, events):
    if state["phase"] != "negotiation" or state["boss"] != pid:
        return "Only the boss can declare the deal closed."
    if not _proposal_ready(state):
        return "Propose a valid deal and collect every acceptance first."
    _open_close_check(state, events)
    return None


def _handle_pass_close(state, pid, action, events):
    if state["phase"] != "close_check" or _polled_close(state) != pid:
        return "It is not your turn to answer."
    poll = state["close_poll"]
    poll["index"] += 1
    _emit(events, "close_passed", {"player": pid})
    if poll["index"] >= len(poll["order"]):
        state["close_poll"] = None
        state["phase"] = "gavel"
        _log(state, "gavel", {"boss": state["boss"]})
    return None


def _handle_finalize_deal(state, pid, action, events):
    if state["phase"] != "gavel" or state["boss"] != pid:
        return "Only the boss can finalise the deal."
    if not _proposal_ready(state):
        return "The deal is no longer valid."
    _resolve_success(state, events)
    return None


def _handle_declare_fail(state, pid, action, events):
    if state["phase"] not in ("negotiation", "gavel") or state["boss"] != pid:
        return "Only the boss can call off the negotiation."
    _resolve_failure(state, events)
    return None


def _handle_discard(state, pid, action, events):
    if state["phase"] != "hand_limit" or pid not in state["hand_limit_queue"]:
        return "You do not need to discard right now."
    if len(_hand(state, pid)) <= HAND_LIMIT:
        return "Your hand is within the limit."
    card_id = action.get("card")
    if card_id not in _hand(state, pid):
        return "Choose a card from your hand."
    _hand(state, pid).remove(card_id)
    state["discard"].append(card_id)
    card = CARDS[card_id]
    detail = {"player": pid, "kind": card["kind"], "color": card["color"]}
    _emit(events, "discarded", detail)
    _log(state, "discarded", detail)
    _refresh_hand_limit(state, events)
    return None


def _handle_next_round(state, pid, action, events):
    if state["phase"] != "round_end":
        return "There is no round summary to confirm."
    if pid not in state["ready"]:
        state["ready"].append(pid)
    if _all_ready(state):
        resume = state.get("resume") or {}
        state["resume"] = None
        _advance_turn(state, resume.get("anchor"), events)
    return None


def _handle_confirm_end(state, pid, action, events):
    if not state["game_over"]:
        return "The game is still running."
    if pid not in state["ready"]:
        state["ready"].append(pid)
    return None


def _handle_play_again(state, pid, action, events):
    if not state["game_over"]:
        return "The game is still running."
    if not set(_human_ids(state)) <= set(state["ready"]):
        return "Every human player must confirm the final scores first."
    players = [
        {"player_id": other, "name": state["player_meta"][other].get("name", other),
         "seat": state["player_meta"][other].get("seat", 0),
         "is_bot": bool(state["player_meta"][other].get("is_bot"))}
        for other in state["turn_order"]
    ]
    config = dict(state["config"])
    fresh = ImTheBossGame.init_game(config, players, games_played=state.get("games_played", 0) + 1,
                                   base_seed=state.get("base_seed", state.get("seed", "")))
    state.clear()
    state.update(fresh)
    _emit(events, "game_restarted", {"games_played": state["games_played"]})
    return None


_ACTION_HANDLERS = {
    "place_pawn": _handle_place_pawn,
    "start_deal": _handle_start_deal,
    "roll_move": _handle_roll_move,
    "draw_cards": _handle_draw_cards,
    "play_team": _handle_play_team,
    "set_ask": _handle_set_ask,
    "propose_deal": _handle_propose_deal,
    "accept_deal": _handle_accept_deal,
    "withdraw_accept": _handle_withdraw_accept,
    "play_travel": _handle_play_travel,
    "play_recruit": _handle_play_recruit,
    "play_boss": _handle_play_boss,
    "play_stop": _handle_play_stop,
    "pass_stop": _handle_pass_stop,
    "declare_close": _handle_declare_close,
    "pass_close": _handle_pass_close,
    "finalize_deal": _handle_finalize_deal,
    "declare_fail": _handle_declare_fail,
    "discard": _handle_discard,
    "next_round": _handle_next_round,
    "confirm_end": _handle_confirm_end,
    "play_again": _handle_play_again,
}


# --------------------------------------------------------------------------- #
# Legal actions
# --------------------------------------------------------------------------- #

def _negotiation_actions(state: Dict[str, Any], pid: str) -> List[str]:
    hand = _hand(state, pid)
    boss = state["boss"]
    proposal = state["proposal"]
    valid = proposal is not None and _proposal_error(state, proposal) is None
    actions = ["set_ask"]
    if _count_kind(hand, "team"):
        actions.append("play_team")
    if _count_kind(hand, "travel") and any(_travel_targets(state, card) for card in _cards_of_kind(hand, "travel")):
        actions.append("play_travel")
    if _count_kind(hand, "recruit") >= 3 and _recruit_targets(state, pid):
        actions.append("play_recruit")
    if pid == boss:
        actions.append("propose_deal")
        actions.append("declare_fail")
        if _proposal_ready(state):
            actions.append("declare_close")
    else:
        if _count_kind(hand, "boss"):
            actions.append("play_boss")
        if valid:
            required = _required_acceptors(state, proposal)
            if pid in required and pid not in proposal["accepted"]:
                actions.append("accept_deal")
            if pid in proposal["accepted"]:
                actions.append("withdraw_accept")
    return actions


def _legal_actions(state: Dict[str, Any], pid: str) -> List[str]:
    is_bot = bool(state["player_meta"][pid].get("is_bot"))
    if state["game_over"]:
        if is_bot:
            return []
        actions = []
        if pid not in state["ready"]:
            actions.append("confirm_end")
        if set(_human_ids(state)) <= set(state["ready"]):
            actions.append("play_again")
        return actions
    phase = state["phase"]
    hand = _hand(state, pid)
    if phase == "place_pawn":
        return ["place_pawn"] if pid == state["current_turn"] else []
    if phase == "turn_choice":
        return ["start_deal", "roll_move"] if pid == state["current_turn"] else []
    if phase == "after_move":
        if pid != state["current_turn"]:
            return []
        actions = ["start_deal"]
        if not (state["config"]["must_deal_at_10"] and len(hand) >= MUST_DEAL_HAND):
            actions.append("draw_cards")
        return actions
    if phase == "negotiation":
        return _negotiation_actions(state, pid)
    if phase == "close_check":
        if _polled_close(state) != pid:
            return []
        allowed = ("set_ask", "play_team", "play_travel", "play_recruit", "play_boss",
                   "withdraw_accept")
        return ["pass_close"] + [action for action in _negotiation_actions(state, pid)
                                 if action in allowed]
    if phase == "stop_window":
        if _polled_stop(state) != pid:
            return []
        actions = []
        if _count_kind(hand, "stop"):
            actions.append("play_stop")
        actions.append("pass_stop")
        return actions
    if phase == "gavel":
        return ["finalize_deal", "propose_deal", "declare_fail"] if pid == state["boss"] else []
    if phase == "hand_limit":
        if pid not in state["hand_limit_queue"] or len(hand) <= HAND_LIMIT:
            return []
        actions = ["discard"]
        if _count_kind(hand, "recruit") >= 3 and _recruit_targets(state, pid):
            actions.append("play_recruit")
        return actions
    if phase == "round_end":
        if is_bot or pid in state["ready"]:
            return []
        return ["next_round"]
    return []


# --------------------------------------------------------------------------- #
# Bot strategy
# --------------------------------------------------------------------------- #

def _bot_memo(state: Dict[str, Any], pid: str) -> Dict[str, Any]:
    memo = state.setdefault("bot_memo", {}).setdefault(pid, {})
    for key, default in (("team_plays", 0), ("asked", False), ("boss_played", False),
                         ("travel_played", False), ("recruit_played", False),
                         ("stop_used", False), ("tries", 0), ("limit_recruit", False)):
        memo.setdefault(key, default)
    return memo


def _fair_share(total: int, teams: int, reps: int = 1) -> int:
    return max(1, int(round(total * reps / float(teams + 1))))


def _supply_colors(state: Dict[str, Any], pid: str, space: Dict[str, Any]) -> set:
    """Colours this player could supply, counting team cards still in hand."""
    colors = {color for color in COLORS
              if state["investor_owner"][color] == pid and not state["investor_travel"].get(color)}
    for row in state["table_cards"]:
        if row["owner"] == pid:
            colors.add(CARDS[row["id"]]["color"])
    for card_id in _hand(state, pid):
        card = CARDS[card_id]
        if card["kind"] == "team":
            colors.add(card["color"])
    return colors & set(_space_colors(space))


def _offered_colors(state: Dict[str, Any], pid: str, space: Dict[str, Any]) -> set:
    """Colours this player can supply right now (investor or public team card)."""
    colors = {color for color in COLORS
              if state["investor_owner"][color] == pid and not state["investor_travel"].get(color)}
    for row in state["table_cards"]:
        if row["owner"] == pid:
            colors.add(CARDS[row["id"]]["color"])
    return colors & set(_space_colors(space))


def _scarce_color(state: Dict[str, Any], color: str, owner: str,
                  space: Dict[str, Any]) -> bool:
    """True when nobody else can supply this colour for the current space."""
    for other in state["turn_order"]:
        if other != owner and color in _offered_colors(state, other, space):
            return False
    return True


def _rep_value(state: Dict[str, Any], color: str, owner: str, space: Dict[str, Any],
               total: int, teams: int) -> int:
    return _fair_share(total, teams, 1) + (1 if _scarce_color(state, color, owner, space) else 0)


def _bot_ask(state: Dict[str, Any], pid: str) -> int:
    """What this bot wants for every colour it could supply for this space."""
    space = _current_space(state)
    total = _deal_total(state)
    teams = _teams_needed(space)
    return sum(_rep_value(state, color, pid, space, total, teams)
               for color in _offered_colors(state, pid, space))


def _bot_reservation(state: Dict[str, Any], pid: str, proposal: Dict[str, Any]) -> int:
    """The lowest payout this bot accepts for the representatives a proposal uses."""
    space = _current_space(state)
    total = proposal["total"]
    teams = _teams_needed(space)
    mine = [rep["color"] for rep in proposal["reps"] if rep["owner"] == pid]
    if not mine:
        return 1
    return sum(_rep_value(state, color, pid, space, total, teams) for color in mine)


def _rep_cost(state: Dict[str, Any], rep: Dict[str, Any], boss: str, asks: Dict[str, int],
              space: Dict[str, Any], total: int, teams: int) -> int:
    owner = rep["owner"]
    if owner == boss:
        return 0
    if owner in asks:
        offered = max(1, len(_offered_colors(state, owner, space)))
        return max(1, int(round(asks[owner] / float(offered))))
    return _rep_value(state, rep["color"], owner, space, total, teams)


def _best_proposal(state: Dict[str, Any], boss: str) -> Optional[Tuple[int, List[Dict[str, Any]], Dict[str, int]]]:
    space = _current_space(state)
    total = _deal_total(state)
    teams = _teams_needed(space)
    asks = state["asks"]
    best: Optional[Tuple[int, List[Dict[str, Any]], Dict[str, int]]] = None
    for selection in _color_selections(space):
        reps: List[Dict[str, Any]] = []
        costs: Dict[str, int] = {}
        possible = True
        for color in selection:
            options = []
            for rank, rep in enumerate(_available_reps(state, color)):
                options.append((_rep_cost(state, rep, boss, asks, space, total, teams), rank, rep))
            if not options:
                possible = False
                break
            cost, _, rep = min(options, key=lambda option: (option[0], option[1]))
            reps.append(rep)
            if rep["owner"] != boss:
                costs[rep["owner"]] = costs.get(rep["owner"], 0) + cost
        if not possible:
            continue
        share = total - sum(costs.values())
        if best is None or share > best[0]:
            best = (share, reps, costs)
    return best


def _bot_team_card_to_play(state: Dict[str, Any], pid: str) -> Optional[int]:
    """A team card worth showing: a needed colour this player cannot already supply."""
    space = _current_space(state)
    needed = set(_space_colors(space))
    offered = _offered_colors(state, pid, space)
    for card_id in _hand(state, pid):
        card = CARDS[card_id]
        if card["kind"] == "team" and card["color"] in needed and card["color"] not in offered:
            return card_id
    return None


def _card_keep_value(state: Dict[str, Any], pid: str, card_id: int) -> int:
    card = CARDS[card_id]
    kind = card["kind"]
    if kind == "stop":
        return 50
    if kind == "boss":
        return 48
    if kind == "travel":
        return 40 if card["color"] is None else 30
    if kind == "recruit":
        return 60 if _count_kind(_hand(state, pid), "recruit") >= 3 else 10
    return 12 if state["investor_owner"][card["color"]] == pid else 20


def _bot_pick_space(state: Dict[str, Any], pid: str) -> int:
    best: Optional[Tuple[Tuple[int, int], int]] = None
    for index in range(SPACE_COUNT):
        if index in state["covered"]:
            continue
        space = SPACES[index]
        coverage = min(len(_supply_colors(state, pid, space)), _teams_needed(space))
        score = (coverage, space["dividend"])
        if best is None or score > best[0]:
            best = (score, index)
    return best[1] if best else 0


def _bot_boss_move(state: Dict[str, Any], pid: str, memo: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if state["phase"] == "gavel":
        if _proposal_ready(state):
            return {"type": "finalize_deal"}
        return {"type": "declare_fail"}
    proposal = state["proposal"]
    if proposal is not None and _proposal_error(state, proposal) is None:
        required = _required_acceptors(state, proposal)
        accepted = set(proposal["accepted"])
        if all(other in accepted for other in required):
            return {"type": "declare_close"}
        pending = [other for other in required if other not in accepted]
        pending_bots = [other for other in pending if state["player_meta"][other].get("is_bot")]
        pending_humans = [other for other in pending if not state["player_meta"][other].get("is_bot")]
        if pending_bots and not pending_humans:
            if memo["tries"] >= 3:
                return {"type": "declare_fail"}
            payouts = {other: int(amount) for other, amount in proposal["payouts"].items()
                       if other != pid}
            for other in pending_bots:
                payouts[other] = payouts.get(other, 0) + 1
            if sum(payouts.values()) > proposal["total"]:
                return {"type": "declare_fail"}
            memo["tries"] += 1
            return {"type": "propose_deal", "reps": copy.deepcopy(proposal["reps"]),
                    "payouts": payouts}
        return None
    if memo["tries"] >= 3:
        return {"type": "declare_fail"}
    best = _best_proposal(state, pid)
    if best is None:
        card_id = _bot_team_card_to_play(state, pid) if memo["team_plays"] < 2 else None
        if card_id is not None:
            memo["team_plays"] += 1
            return {"type": "play_team", "card": card_id}
        return {"type": "declare_fail"}
    share, reps, costs = best
    fair = _fair_share(_deal_total(state), _teams_needed(_current_space(state)), 1)
    if share < fair and memo["team_plays"] < 2:
        card_id = _bot_team_card_to_play(state, pid)
        if card_id is not None:
            memo["team_plays"] += 1
            return {"type": "play_team", "card": card_id}
    if share < 1:
        return {"type": "declare_fail"}
    memo["tries"] += 1
    return {"type": "propose_deal", "reps": reps, "payouts": costs}


def _bot_intervention(state: Dict[str, Any], pid: str, memo: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    hand = _hand(state, pid)
    space = _current_space(state)
    needed = set(_space_colors(space))
    proposal = state["proposal"]
    valid = proposal is not None and _proposal_error(state, proposal) is None

    if not memo["recruit_played"] and _count_kind(hand, "recruit") >= 3:
        public = [color for color in COLORS if state["investor_owner"][color] == PUBLIC]
        owned = {color for color in COLORS if state["investor_owner"][color] == pid}
        if public:
            pick = next((color for color in public if color in needed and color not in owned), None)
            if pick is not None:
                memo["recruit_played"] = True
                return {"type": "play_recruit", "color": pick}

    if not memo["boss_played"] and state["boss"] != pid:
        boss_card = next((card["id"] for card in _cards_of_kind(hand, "boss")), None)
        if boss_card is not None:
            my_payout = int(proposal["payouts"].get(pid, 0)) if valid else 0
            best = _best_proposal(state, pid)
            fair = _fair_share(_deal_total(state), _teams_needed(space), 1)
            if best is not None and best[0] >= max(fair + 2, my_payout + 2):
                memo["boss_played"] = True
                return {"type": "play_boss", "card": boss_card}

    if not memo["travel_played"] and valid:
        mine = any(rep["owner"] == pid for rep in proposal["reps"])
        my_payout = int(proposal["payouts"].get(pid, 0))
        if not mine and my_payout == 0:
            for card in _cards_of_kind(hand, "travel"):
                targets = _travel_targets(state, card)
                ordered = sorted(targets, key=lambda target: 0 if target["kind"] == "investor" else 1)
                for target in ordered:
                    rep = None
                    if target["kind"] == "investor":
                        rep = _investor_rep(state, target["color"])
                    else:
                        row = _find_table_card(state, target["card"])
                        if row is not None:
                            rep = {"owner": row["owner"], "color": CARDS[row["id"]]["color"]}
                    if rep is None or rep["owner"] == pid:
                        continue
                    if not any(item["color"] == rep["color"] and item["owner"] == rep["owner"]
                               for item in proposal["reps"]):
                        continue
                    memo["travel_played"] = True
                    action = {"type": "play_travel", "card": card["id"],
                              "target_kind": target["kind"]}
                    if target["kind"] == "investor":
                        action["target_color"] = target["color"]
                    else:
                        action["target_card"] = target["card"]
                    return action
    return None


def _bot_negotiation_move(state: Dict[str, Any], pid: str, memo: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if pid == state["boss"]:
        return _bot_boss_move(state, pid, memo)
    proposal = state["proposal"]
    if proposal is not None and _proposal_error(state, proposal) is None:
        required = _required_acceptors(state, proposal)
        if pid in required:
            payout = int(proposal["payouts"].get(pid, 0))
            reservation = max(1, _bot_reservation(state, pid, proposal))
            if payout >= reservation:
                if pid not in proposal["accepted"]:
                    return {"type": "accept_deal"}
            elif pid in proposal["accepted"]:
                return {"type": "withdraw_accept"}
    if memo["team_plays"] < 2:
        card_id = _bot_team_card_to_play(state, pid)
        if card_id is not None:
            memo["team_plays"] += 1
            return {"type": "play_team", "card": card_id}
    if not memo["asked"]:
        ask = _bot_ask(state, pid)
        if ask > 0:
            memo["asked"] = True
            return {"type": "set_ask", "amount": min(ask, _deal_total(state))}
    return _bot_intervention(state, pid, memo)


def _bot_stop_move(state: Dict[str, Any], pid: str, memo: Dict[str, Any]) -> Dict[str, Any]:
    stop_card = next((card["id"] for card in _cards_of_kind(_hand(state, pid), "stop")), None)
    if stop_card is None or memo["stop_used"]:
        return {"type": "pass_stop"}
    pending = state["pending"]
    proposal = state["proposal"]
    benefit = 0
    if proposal is not None and _proposal_error(state, proposal) is None:
        if proposal["by"] == pid:
            benefit = int(proposal["payouts"].get(pid, 0))
        elif any(rep["owner"] == pid for rep in proposal["reps"]):
            benefit = int(proposal["payouts"].get(pid, 0))
    want = False
    if pending["kind"] == "travel":
        target = pending["target"]
        if target["kind"] == "investor":
            if state["investor_owner"][target["color"]] == pid and benefit >= 2:
                want = True
            if proposal and benefit >= 3 and _proposal_uses_investor(state, target["color"]):
                want = True
        else:
            row = _find_table_card(state, target["card"])
            if row is not None and row["owner"] == pid and benefit >= 2:
                want = True
    elif pending["kind"] == "boss":
        if state["boss"] == pid and benefit >= 2:
            want = True
        elif benefit >= 4:
            want = True
    elif pending["kind"] == "recruit":
        color = pending["color"]
        if state["investor_owner"][color] == pid and color in _space_colors(_current_space(state)):
            want = True
    if want:
        memo["stop_used"] = True
        return {"type": "play_stop", "card": stop_card}
    return {"type": "pass_stop"}


def _bot_hand_limit_move(state: Dict[str, Any], pid: str, memo: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    hand = _hand(state, pid)
    if len(hand) <= HAND_LIMIT:
        return None
    if not memo["limit_recruit"] and _count_kind(hand, "recruit") >= 3:
        targets = _recruit_targets(state, pid)
        if targets:
            memo["limit_recruit"] = True
            return {"type": "play_recruit", "color": targets[0]}
    worst = min(hand, key=lambda card_id: (_card_keep_value(state, pid, card_id), card_id))
    return {"type": "discard", "card": worst}


def _bot_move(state: Dict[str, Any], pid: str) -> Optional[Dict[str, Any]]:
    if pid not in state["players"] or state["game_over"]:
        return None
    legal = _legal_actions(state, pid)
    if not legal:
        return None
    memo = _bot_memo(state, pid)
    phase = state["phase"]
    space = _current_space(state)
    hand_size = len(_hand(state, pid))
    coverage = len(_supply_colors(state, pid, space))
    teams = _teams_needed(space)
    must_deal = bool(state["config"]["must_deal_at_10"]) and hand_size >= MUST_DEAL_HAND

    if phase == "place_pawn":
        return {"type": "place_pawn", "space": _bot_pick_space(state, pid)}
    if phase == "turn_choice":
        if coverage >= teams:
            return {"type": "start_deal"}
        if must_deal:
            return {"type": "roll_move"}
        if hand_size <= 6:
            return {"type": "roll_move"}
        if coverage >= teams - 1 and _deal_total(state) >= 12:
            return {"type": "start_deal"}
        return {"type": "roll_move"}
    if phase == "after_move":
        if coverage >= teams or must_deal:
            return {"type": "start_deal"}
        if hand_size + DRAW_COUNT <= HAND_LIMIT and hand_size <= 9:
            return {"type": "draw_cards"}
        if coverage >= 1:
            return {"type": "start_deal"}
        return {"type": "draw_cards"}
    if phase == "negotiation":
        return _bot_negotiation_move(state, pid, memo)
    if phase == "close_check":
        action = _bot_intervention(state, pid, memo)
        return action if action is not None else {"type": "pass_close"}
    if phase == "stop_window":
        return _bot_stop_move(state, pid, memo)
    if phase == "gavel":
        return _bot_boss_move(state, pid, memo)
    if phase == "hand_limit":
        return _bot_hand_limit_move(state, pid, memo)
    return None


# --------------------------------------------------------------------------- #
# Game module
# --------------------------------------------------------------------------- #

class ImTheBossGame:
    game_id = GAME_ID
    min_players = 3
    max_players = 6
    supported_player_counts = (3, 4, 5, 6)
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="raw",
        bot_delay_ms=400,
        active_game_guard="none",
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict],
                  games_played: int = 0, base_seed: Optional[str] = None) -> Dict:
        config = dict(config or {})
        errors = [error.message for error in CONFIG_VALIDATOR.iter_errors(config)]
        if errors:
            raise ValueError("invalid config: " + "; ".join(errors))
        if not ImTheBossGame.min_players <= len(players) <= ImTheBossGame.max_players:
            raise ValueError("I'm the Boss! needs 3 to 6 players.")
        ordered = sorted(players, key=lambda item: item.get("seat", 0))
        order = [item["player_id"] for item in ordered]
        if len(set(order)) != len(order):
            raise ValueError("duplicate player ids")
        seed = str(config.get("seed") or base_seed or "")
        if not seed:
            seed = "%d" % random.SystemRandom().randrange(1 << 48)
        root = str(base_seed or seed)
        state: Dict[str, Any] = {
            "game_id": GAME_ID,
            "version": 1,
            "seed": "%s:%d" % (root, games_played) if games_played else seed,
            "base_seed": root,
            "rng_counter": 0,
            "turn_order": order,
            "player_meta": {
                item["player_id"]: {
                    "name": item.get("name", item["player_id"]),
                    "seat": item.get("seat", 0),
                    "is_bot": bool(item.get("is_bot")),
                }
                for item in ordered
            },
            "players": {pid: {"hand": [], "money": 0, "deals": []} for pid in order},
            "investor_owner": {},
            "investor_travel": {},
            "table_cards": [],
            "deck": [],
            "discard": [],
            "pawn": 0,
            "covered": [],
            "deal_index": 0,
            "deal_count": SHORT_GAME_DEALS if config.get("short_game") else len(DEAL_VALUES),
            "phase": "place_pawn",
            "turn": 1,
            "turn_index": 0,
            "current_turn": order[0],
            "turn_owner": order[0],
            "moved": False,
            "boss": None,
            "proposal": None,
            "proposal_seq": 0,
            "asks": {},
            "pending": None,
            "close_poll": None,
            "negotiation_id": 0,
            "bot_memo": {},
            "hand_limit_queue": [],
            "resume": None,
            "last_result": None,
            "ready": [],
            "game_over": False,
            "winner_ids": [],
            "result": None,
            "log": [],
            "games_played": games_played,
            "config": {
                "short_game": bool(config.get("short_game")),
                "fixed_turn_order": bool(config.get("fixed_turn_order")),
                "must_deal_at_10": bool(config.get("must_deal_at_10")),
            },
        }
        rng = _rng(state)
        colors = list(COLORS)
        rng.shuffle(colors)
        per_player = INVESTORS_BY_PLAYERS[len(order)]
        cursor = 0
        for pid in order:
            for _ in range(per_player):
                state["investor_owner"][colors[cursor]] = pid
                cursor += 1
        for color in colors[cursor:]:
            state["investor_owner"][color] = PUBLIC
        deck = list(range(CARD_COUNT))
        rng.shuffle(deck)
        for pid in order:
            for _ in range(HAND_SIZE):
                state["players"][pid]["hand"].append(deck.pop())
        state["deck"] = deck
        start = rng.randrange(len(order))
        state["turn_index"] = start
        state["current_turn"] = order[start]
        state["turn_owner"] = order[start]
        state["pawn"] = rng.randrange(SPACE_COUNT)
        events: List[Dict[str, Any]] = []
        _emit(events, "game_started", {"first_player": order[start]})
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        return _legal_actions(state, player_id)

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "Unknown player."
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "Invalid action."
        handler = _ACTION_HANDLERS.get(action["type"])
        if handler is None:
            return [], "Invalid action."
        events: List[Dict[str, Any]] = []
        error = handler(state, player_id, action, events)
        return ([] if error else events), error

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        space = _current_space(state)
        reveal_money = bool(state["game_over"])
        players = []
        for pid in state["turn_order"]:
            meta = state["player_meta"][pid]
            player = state["players"][pid]
            players.append({
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "hand_count": len(player["hand"]),
                "investors": [color for color in COLORS if state["investor_owner"][color] == pid],
                "table_cards": [{"id": row["id"], "color": CARDS[row["id"]]["color"]}
                                for row in state["table_cards"] if row["owner"] == pid],
                "ask": state["asks"].get(pid),
                "money": player["money"] if (reveal_money or pid == viewer_id) else None,
                "ready": pid in state["ready"],
            })
        own = state["players"].get(viewer_id)
        proposal_view = None
        if state["proposal"] is not None:
            proposal_view = copy.deepcopy(state["proposal"])
            proposal_view["required"] = _required_acceptors(state, state["proposal"])
            proposal_view["valid"] = _proposal_error(state, state["proposal"]) is None
        pending_view = None
        if state["pending"] is not None:
            pending = state["pending"]
            pending_view = {
                "kind": pending["kind"],
                "actor": pending["actor"],
                "target": copy.deepcopy(pending.get("target")),
                "color": pending.get("color"),
                "polled": _polled_stop(state),
                "remaining": max(0, len(pending["poll"]) - pending["index"]),
            }
        close_view = None
        if state["close_poll"] is not None:
            poll = state["close_poll"]
            close_view = {"polled": _polled_close(state),
                          "remaining": max(0, len(poll["order"]) - poll["index"])}
        return {
            "game_id": GAME_ID,
            "you": viewer_id,
            "phase": state["phase"],
            "turn": state["turn"],
            "turn_order": list(state["turn_order"]),
            "current_turn": state["current_turn"],
            "turn_owner": state["turn_owner"],
            "boss": state["boss"],
            "moved": bool(state["moved"]),
            "pawn": state["pawn"],
            "covered": list(state["covered"]),
            "deal_no": min(state["deal_index"] + 1, state["deal_count"]),
            "deal_count": state["deal_count"],
            "deal_value": _deal_value(state),
            "space": {"index": space["index"], "id": space["id"],
                      "groups": [{"colors": list(group["colors"]), "count": group["count"]}
                                 for group in space["groups"]],
                      "dividend": space["dividend"], "teams": _teams_needed(space)},
            "board": [{"index": item["index"], "id": item["id"],
                       "groups": [{"colors": list(group["colors"]), "count": group["count"]}
                                  for group in item["groups"]],
                       "dividend": item["dividend"], "teams": _teams_needed(item)}
                      for item in SPACES],
            "total": space["dividend"] * _deal_value(state),
            "investors": [{"color": color, "owner": state["investor_owner"][color],
                           "travelling": bool(state["investor_travel"].get(color))}
                          for color in COLORS],
            "players": players,
            "your_hand": [_public_card(card_id) for card_id in own["hand"]] if own else [],
            "your_money": own["money"] if own else None,
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "discard": [_public_card(card_id) for card_id in state["discard"][-24:]],
            "hand_limit": HAND_LIMIT,
            "proposal": proposal_view,
            "proposal_seq": state.get("proposal_seq", 0),
            "negotiation_id": state.get("negotiation_id", 0),
            "asks": dict(state["asks"]),
            "pending": pending_view,
            "close_poll": close_view,
            "hand_limit_queue": list(state["hand_limit_queue"]),
            "last_result": copy.deepcopy(state["last_result"]),
            "ready": list(state["ready"]),
            "legal_actions": _legal_actions(state, viewer_id) if viewer_id in state["players"] else [],
            "game_over": bool(state["game_over"]),
            "winner_ids": list(state["winner_ids"]),
            "result": copy.deepcopy(state["result"]),
            "log": copy.deepcopy(state["log"]),
            "config": dict(state["config"]),
            "games_played": state.get("games_played", 0),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        return _bot_move(state, bot_id)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        state = copy.deepcopy(payload)
        try:
            if state["game_id"] != GAME_ID or state["version"] != 1:
                raise ValueError("Unknown I'm the Boss! save version.")
            order = state["turn_order"]
            assert 3 <= len(order) <= 6 and len(set(order)) == len(order)
            assert set(order) == set(state["players"]) == set(state["player_meta"])
            assert state["phase"] in PHASES
            assert state["game_over"] == (state["phase"] == "game_over")
            assert state["current_turn"] in order and state["turn_owner"] in order
            assert 0 <= state["turn_index"] < len(order)
            assert 0 <= state["pawn"] < SPACE_COUNT
            assert set(state["covered"]) <= set(range(SPACE_COUNT))
            assert len(state["covered"]) == len(set(state["covered"]))
            assert 0 <= state["deal_index"] <= len(DEAL_VALUES)
            assert state["deal_count"] in (len(DEAL_VALUES), SHORT_GAME_DEALS)
            cards: List[int] = list(state["deck"]) + list(state["discard"])
            for pid in order:
                player = state["players"][pid]
                assert type(player["money"]) is int and player["money"] >= 0
                cards += list(player["hand"])
            cards += [row["id"] for row in state["table_cards"]]
            assert sorted(cards) == list(range(CARD_COUNT))
            owners = state["investor_owner"]
            assert set(owners) == set(COLORS)
            assert all(owner == PUBLIC or owner in order for owner in owners.values())
            assert set(state["investor_travel"]) <= set(COLORS)
            assert set(state["ready"]) <= set(order)
            assert set(state["winner_ids"]) <= set(order)
            assert set(state["hand_limit_queue"]) <= set(order)
            if state["boss"] is not None:
                assert state["boss"] in order
        except (AssertionError, KeyError, TypeError, IndexError, ValueError) as exc:
            raise ValueError("Invalid I'm the Boss! save.") from exc
        return state


SERVER_HOOKS = ImTheBossGame.SERVER_HOOKS
supported_player_counts = ImTheBossGame.supported_player_counts
