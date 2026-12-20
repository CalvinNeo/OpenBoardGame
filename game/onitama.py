"""Onitama (形意棋): authoritative rules on a 5x5 board with five rotating move cards.

Base game only (16 move cards). Cards are defined from the holder's point of
view: +dx is the holder's right, +dy is forward. Blue reads every card rotated
180 degrees. The stamp colour on the spare card decides who moves first.
"""
import copy
import json
import random
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple
from game.server_hooks import GameServerHooks

BOARD_SIZE = 5
COLOR_RED = "red"
COLOR_BLUE = "blue"
COLORS = (COLOR_RED, COLOR_BLUE)
TEMPLE = {COLOR_RED: (2, 0), COLOR_BLUE: (2, 4)}
HOME_ROW = {COLOR_RED: 0, COLOR_BLUE: BOARD_SIZE - 1}
DIFFICULTIES = ("easy", "normal", "hard")
COLUMN_LABELS = "ABCDE"

_DATA = json.loads((Path(__file__).parent / "assets/onitama/cards.json").read_text(encoding="utf-8"))
CARDS: Dict[str, Dict] = {card["id"]: card for card in _DATA["cards"]}
CARD_IDS: List[str] = [card["id"] for card in _DATA["cards"]]

_COORD = {
    "type": "array",
    "items": {"type": "integer", "minimum": 0, "maximum": BOARD_SIZE - 1},
    "minItems": 2,
    "maxItems": 2,
}
ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "properties": {
                "type": {"const": "move"},
                "card": {"enum": CARD_IDS},
                "from": _COORD,
                "to": _COORD,
            },
            "required": ["type", "card", "from", "to"],
            "additionalProperties": False,
        },
        {
            "properties": {"type": {"const": "pass"}, "card": {"enum": CARD_IDS}},
            "required": ["type", "card"],
            "additionalProperties": False,
        },
        {
            "properties": {"type": {"const": "confirm_end"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "ai_difficulty": {"type": "string", "enum": list(DIFFICULTIES), "default": "normal"},
        "repetition_draw": {"type": "boolean", "default": True},
    },
    "additionalProperties": False,
}

_ORIENTED: Dict[str, Dict[str, List[Tuple[int, int]]]] = {
    COLOR_RED: {card_id: [(int(dx), int(dy)) for dx, dy in card["moves"]] for card_id, card in CARDS.items()},
    COLOR_BLUE: {card_id: [(-int(dx), -int(dy)) for dx, dy in card["moves"]] for card_id, card in CARDS.items()},
}


def cell_key(x: int, y: int) -> str:
    return f"{x},{y}"


def parse_key(key: str) -> Tuple[int, int]:
    x, y = key.split(",")
    return int(x), int(y)


def square_label(x: int, y: int) -> str:
    """Human label: columns A-E from Red's left, rows 1-5 from Red's side."""
    return f"{COLUMN_LABELS[x]}{y + 1}"


def other_color(color: str) -> str:
    return COLOR_BLUE if color == COLOR_RED else COLOR_RED


def _opponent(state: Dict, player_id: str) -> str:
    return next(pid for pid in state["order"] if pid != player_id)


def _moves_for(state: Dict, player_id: str, hand: Optional[List[str]] = None) -> List[Dict]:
    """Positional actions for player_id regardless of whose turn it is."""
    color = state["players"][player_id]["color"]
    board = state["board"]
    cards = state["hands"][player_id] if hand is None else hand
    pieces = [(parse_key(key), piece) for key, piece in sorted(board.items()) if piece["owner"] == player_id]
    actions: List[Dict] = []
    for card_id in cards:
        for (x, y), _piece in pieces:
            for dx, dy in _ORIENTED[color][card_id]:
                tx, ty = x + dx, y + dy
                if not (0 <= tx < BOARD_SIZE and 0 <= ty < BOARD_SIZE):
                    continue
                target = board.get(cell_key(tx, ty))
                if target and target["owner"] == player_id:
                    continue
                actions.append({"type": "move", "card": card_id, "from": [x, y], "to": [tx, ty]})
    if actions:
        return actions
    return [{"type": "pass", "card": card_id} for card_id in cards]


def legal_actions(state: Dict, player_id: Optional[str] = None) -> List[Dict]:
    player_id = player_id or state["current_turn"]
    if player_id not in state["players"]:
        return []
    if state["game_over"]:
        return [] if player_id in state["confirmed"] else [{"type": "confirm_end"}]
    if player_id != state["current_turn"]:
        return []
    return _moves_for(state, player_id)


def win_reason(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    """Why action wins immediately for player_id, without applying it."""
    if action.get("type") != "move":
        return None
    board = state["board"]
    piece = board.get(cell_key(*action["from"]))
    if not piece or piece["owner"] != player_id:
        return None
    target = board.get(cell_key(*action["to"]))
    if target and target["owner"] != player_id and target["kind"] == "master":
        return "stone"
    color = state["players"][player_id]["color"]
    if piece["kind"] == "master" and tuple(action["to"]) == TEMPLE[other_color(color)]:
        return "stream"
    return None


def position_key(state: Dict) -> str:
    board = sorted((key, piece["owner"], piece["kind"]) for key, piece in state["board"].items())
    hands = [(pid, sorted(state["hands"][pid])) for pid in state["order"]]
    return json.dumps([state["current_turn"], board, hands, state["spare"]], separators=(",", ":"))


def _finish(state: Dict, winners: List[str], reason: str) -> None:
    state.update(game_over=True, phase="game_over", winner=list(winners), result_reason=reason)
    state["confirmed"] = [pid for pid in state["order"] if state["players"][pid]["is_bot"]]


def _apply_move(state: Dict, player_id: str, action: Dict) -> Dict:
    """Move one piece and rotate the used card into the spare slot."""
    kind = action["type"]
    card = action["card"]
    hand = state["hands"][player_id]
    received = state["spare"]
    summary = {
        "type": kind,
        "player_id": player_id,
        "card": card,
        "received": received,
        "from": None,
        "to": None,
        "piece": None,
        "captured": None,
    }
    if kind == "move":
        fkey, tkey = cell_key(*action["from"]), cell_key(*action["to"])
        piece = state["board"].pop(fkey)
        captured = state["board"].pop(tkey, None)
        state["board"][tkey] = piece
        summary.update({
            "from": list(action["from"]),
            "to": list(action["to"]),
            "piece": dict(piece),
            "captured": dict(captured) if captured else None,
        })
    hand.remove(card)
    hand.append(received)
    state["spare"] = card
    state["ply"] += 1
    return summary


def _settle(state: Dict, player_id: str, summary: Dict, track_repetition: bool = True) -> None:
    """Resolve a win, or hand the turn over and check for repetition."""
    color = state["players"][player_id]["color"]
    captured, piece = summary["captured"], summary["piece"]
    if captured and captured["kind"] == "master":
        _finish(state, [player_id], "stone")
        return
    if piece and piece["kind"] == "master" and tuple(summary["to"]) == TEMPLE[other_color(color)]:
        _finish(state, [player_id], "stream")
        return
    state["current_turn"] = _opponent(state, player_id)
    if track_repetition and state["config"].get("repetition_draw", True):
        key = position_key(state)
        counts = state.setdefault("position_counts", {})
        counts[key] = counts.get(key, 0) + 1
        if counts[key] >= 3:
            _finish(state, [], "repetition_draw")


def simulate_action(state: Dict, action: Dict) -> Dict:
    """Apply a known-legal action for the side to move on a light copy."""
    child = {
        "game_id": state["game_id"],
        "order": state["order"],
        "players": state["players"],
        "config": state["config"],
        "phase": state["phase"],
        "board": dict(state["board"]),
        "hands": {pid: list(hand) for pid, hand in state["hands"].items()},
        "spare": state["spare"],
        "current_turn": state["current_turn"],
        "ply": state["ply"],
        "game_over": state["game_over"],
        "winner": list(state["winner"]),
        "result_reason": state["result_reason"],
    }
    mover = child["current_turn"]
    summary = _apply_move(child, mover, action)
    _settle(child, mover, summary, track_repetition=False)
    return child


def _message(state: Dict, summary: Dict) -> str:
    name = state["players"][summary["player_id"]]["name"]
    card = CARDS[summary["card"]]["name"]
    if summary["type"] == "pass":
        return f"{name} had no legal move and exchanged {card}"
    piece = "Master" if summary["piece"]["kind"] == "master" else "Student"
    text = (f"{name} moved {piece} {square_label(*summary['from'])}→{square_label(*summary['to'])}"
            f" with {card}")
    if summary["captured"]:
        text += f", capturing {'Master' if summary['captured']['kind'] == 'master' else 'Student'}"
    return text


def _record(state: Dict, summary: Dict) -> Dict:
    entry = {
        "sequence": (state["activity"][-1]["sequence"] + 1) if state["activity"] else 1,
        "ply": state["ply"],
        "player_id": summary["player_id"],
        "color": state["players"][summary["player_id"]]["color"],
        "type": summary["type"],
        "card": summary["card"],
        "received": summary["received"],
        "from": summary["from"],
        "to": summary["to"],
        "piece_kind": summary["piece"]["kind"] if summary["piece"] else None,
        "captured_kind": summary["captured"]["kind"] if summary["captured"] else None,
        "captured_owner": summary["captured"]["owner"] if summary["captured"] else None,
        "message": _message(state, summary),
    }
    state["last_move"] = entry
    state["activity"] = (state["activity"] + [entry])[-100:]
    return entry


def _master_square(board: Dict, player_id: str) -> Optional[Tuple[int, int]]:
    for key, piece in board.items():
        if piece["owner"] == player_id and piece["kind"] == "master":
            return parse_key(key)
    return None


def _distance(a: Tuple[int, int], b: Tuple[int, int]) -> int:
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def _analysis(state: Dict, viewer_id: str, legal: List[Dict]) -> Dict:
    """Advisory flags for the viewer's turn. Pure derivation, no hidden data."""
    opponent = _opponent(state, viewer_id)
    my_color = state["players"][viewer_id]["color"]
    enemy_temple = TEMPLE[other_color(my_color)]
    my_temple = TEMPLE[my_color]
    board = state["board"]
    my_master = _master_square(board, viewer_id)
    opp_master = _master_square(board, opponent)

    wins: List[Dict] = []
    flags: List[Dict] = []
    for action in legal:
        reason = win_reason(state, viewer_id, action)
        flag = {
            "wins": reason is not None,
            "win_reason": reason,
            "captures": False,
            "master_risk": False,
            "temple_risk": False,
            "master_gain": 0,
            "gives": action["card"],
        }
        if action["type"] == "move":
            flag["captures"] = cell_key(*action["to"]) in board
            piece = board[cell_key(*action["from"])]
            if piece["kind"] == "master":
                flag["master_gain"] = _distance(tuple(action["from"]), enemy_temple) - _distance(tuple(action["to"]), enemy_temple)
        if reason:
            wins.append(action)
        else:
            child = simulate_action(state, action)
            for reply in _moves_for(child, opponent):
                reply_reason = win_reason(child, opponent, reply)
                if reply_reason == "stone":
                    flag["master_risk"] = True
                elif reply_reason == "stream":
                    flag["temple_risk"] = True
                if flag["master_risk"] and flag["temple_risk"]:
                    break
        flags.append(flag)

    threats = {"master": [], "temple": []}
    for reply in _moves_for(state, opponent):
        reason = win_reason(state, opponent, reply)
        if reason == "stone":
            threats["master"].append(reply)
        elif reason == "stream":
            threats["temple"].append(reply)

    handover: Dict[str, Dict[str, bool]] = {}
    for card_id in state["hands"][viewer_id]:
        risks = {"master": False, "temple": False}
        for reply in _moves_for(state, opponent, hand=[card_id]):
            reason = win_reason(state, opponent, reply)
            if reason == "stone":
                risks["master"] = True
            elif reason == "stream":
                risks["temple"] = True
        handover[card_id] = risks

    return {
        "wins": wins,
        "flags": flags,
        "threats": threats,
        "handover": handover,
        "master_distance": _distance(my_master, enemy_temple) if my_master else None,
        "enemy_master_distance": _distance(opp_master, my_temple) if opp_master else None,
        "must_pass": bool(legal) and all(action["type"] == "pass" for action in legal),
    }


def _result(state: Dict) -> Dict:
    players = {}
    for pid in state["order"]:
        player = state["players"][pid]
        students = sum(1 for piece in state["board"].values()
                       if piece["owner"] == pid and piece["kind"] == "student")
        players[pid] = {
            "color": player["color"],
            "students_left": students,
            "pieces_left": sum(1 for piece in state["board"].values() if piece["owner"] == pid),
            "captures": player["captures"],
            "lost": player["lost"],
        }
    return {"winner": list(state["winner"]), "reason": state["result_reason"], "ply": state["ply"], "players": players}


class OnitamaGame:
    game_id = "onitama"
    SERVER_HOOKS = GameServerHooks(
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 2

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if len(players) != 2 or len({p["player_id"] for p in players}) != 2:
            raise ValueError("Onitama requires exactly two different players")
        config = config or {}
        if not isinstance(config, dict) or set(config) - {"ai_difficulty", "repetition_draw"}:
            raise ValueError("Invalid Onitama configuration")
        difficulty = config.get("ai_difficulty", "normal")
        repetition_draw = config.get("repetition_draw", True)
        if difficulty not in DIFFICULTIES or type(repetition_draw) is not bool:
            raise ValueError("Invalid Onitama configuration")
        ordered = sorted(players, key=lambda p: p.get("seat", 0))
        deck = list(CARD_IDS)
        random.shuffle(deck)
        in_play = deck[:5]
        state = {
            "game_id": "onitama",
            "version": 1,
            "order": [p["player_id"] for p in ordered],
            "players": {},
            "config": {"ai_difficulty": difficulty, "repetition_draw": repetition_draw},
            "phase": "play",
            "board": {},
            "hands": {},
            "spare": in_play[4],
            "in_play": list(in_play),
            "current_turn": "",
            "first_player": "",
            "ply": 0,
            "last_move": None,
            "activity": [],
            "position_counts": {},
            "game_over": False,
            "winner": [],
            "result_reason": None,
            "confirmed": [],
        }
        for index, meta in enumerate(ordered):
            pid, color = meta["player_id"], COLORS[index]
            state["players"][pid] = {
                "name": meta.get("name", pid),
                "seat": meta.get("seat", index),
                "is_bot": bool(meta.get("is_bot")),
                "color": color,
                "captures": 0,
                "lost": 0,
            }
            row = HOME_ROW[color]
            for x in range(BOARD_SIZE):
                kind = "master" if x == TEMPLE[color][0] else "student"
                state["board"][cell_key(x, row)] = {"owner": pid, "kind": kind, "color": color}
        red, blue = state["order"]
        state["hands"][red] = [in_play[0], in_play[1]]
        state["hands"][blue] = [in_play[2], in_play[3]]
        first = red if CARDS[state["spare"]]["stamp"] == COLOR_RED else blue
        state["current_turn"] = first
        state["first_player"] = first
        state["position_counts"][position_key(state)] = 1
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        return sorted({action["type"] for action in legal_actions(state, player_id)})

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "not a player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        if kind == "confirm_end":
            if not state["game_over"]:
                return [], "game is not over"
            if player_id not in state["confirmed"]:
                state["confirmed"].append(player_id)
            return [{"type": "onitama:confirm_end",
                     "payload": {"player_id": player_id, "confirmed": list(state["confirmed"])}}], None
        if state["game_over"]:
            return [], "game over"
        if player_id != state["current_turn"]:
            return [], "not your turn"
        if action not in legal_actions(state, player_id):
            return [], "illegal Onitama action"
        summary = _apply_move(state, player_id, action)
        if summary["captured"]:
            state["players"][player_id]["captures"] += 1
            state["players"][summary["captured"]["owner"]]["lost"] += 1
        _settle(state, player_id, summary)
        entry = _record(state, summary)
        events = [{"type": f"onitama:{kind}", "payload": copy.deepcopy(entry)}]
        if state["game_over"]:
            events.append({"type": "onitama:game_over",
                           "payload": {"winner": list(state["winner"]), "reason": state["result_reason"]}})
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        me = state["players"].get(viewer_id)
        legal = legal_actions(state, viewer_id) if me else []
        board = state["board"]
        players = []
        for pid in state["order"]:
            player = state["players"][pid]
            students = sum(1 for piece in board.values() if piece["owner"] == pid and piece["kind"] == "student")
            players.append({
                "player_id": pid,
                "name": player["name"],
                "seat": player["seat"],
                "is_bot": player["is_bot"],
                "color": player["color"],
                "hand": list(state["hands"][pid]),
                "students_left": students,
                "pieces_left": sum(1 for piece in board.values() if piece["owner"] == pid),
                "captures": player["captures"],
                "lost": player["lost"],
            })
        pieces = [
            {"x": x, "y": y, "owner": piece["owner"], "kind": piece["kind"], "color": piece["color"]}
            for key, piece in sorted(board.items())
            for x, y in [parse_key(key)]
        ]
        analysis = None
        if me and not state["game_over"] and legal:
            analysis = _analysis(state, viewer_id, legal)
        return copy.deepcopy({
            "game_id": "onitama",
            "you": viewer_id,
            "phase": state["phase"],
            "ply": state["ply"],
            "config": state["config"],
            "players": players,
            "order": list(state["order"]),
            "current_turn": state["current_turn"],
            "first_player": state["first_player"],
            "board": pieces,
            "hands": {pid: list(state["hands"][pid]) for pid in state["order"]},
            "spare": state["spare"],
            "in_play": list(state["in_play"]),
            "card_info": CARDS,
            "temples": {color: list(square) for color, square in TEMPLE.items()},
            "legal_actions": sorted({action["type"] for action in legal}),
            "legal": legal,
            "analysis": analysis,
            "last_move": state["last_move"],
            "activity": state["activity"][-60:],
            "game_over": state["game_over"],
            "winner": list(state["winner"]),
            "result_reason": state["result_reason"],
            "confirmed": list(state["confirmed"]),
            "result": _result(state) if state["game_over"] else None,
        })

    @staticmethod
    def bot_move(state: Dict, bot_id: str, progress_callback: Optional[Callable] = None) -> Optional[Dict]:
        from game.onitama_ai import choose_move
        return choose_move(state, bot_id, progress_callback=progress_callback)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
