"""Duanzhang Quyi / 断章取义 backend.

Two players secretly agree on one two-character word from the 36 words on the
table, then each draws one character. The other players pick a word from the
same 36 words, with three guess rounds. A failed round unlocks the next hint:
first the order of the two drawings, then the colour of the word's corner.
"""
import json
import random
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from game.memories import (
    build_html_document,
    esc,
    format_timestamp,
    render_image,
    render_kv_table,
    render_table,
    section,
)
from game.server_hooks import GameServerHooks

GAME_ID = "duanzhang_quyi"
WORDS_PATH = Path(__file__).resolve().parent / "assets" / GAME_ID / "words.json"

CARDS_PER_ROUND = 9
WORDS_PER_CARD = 4
CANDIDATE_COUNT = CARDS_PER_ROUND * WORDS_PER_CARD
MAX_GUESS_ROUNDS = 3
SLOT_COLORS = ("blue", "yellow", "pink", "orange")
POINTS_FIRST_ROUND = 2
POINTS_LATER_ROUND = 1
DRAWER_PENALTY = 1

DEFAULT_CONFIG = {
    "draw_cycles": 1,
    "draw_seconds": 0,
}

ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "propose_word"},
                "word": {"type": "integer", "minimum": 0, "maximum": CANDIDATE_COUNT - 1},
                "char": {"type": "integer", "minimum": 0, "maximum": 1},
            },
            "required": ["type", "word", "char"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "accept_word"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_drawing"},
                "slot": {"type": "integer", "minimum": 0, "maximum": 1},
                "image_data": {"type": "string", "minLength": 1},
            },
            "required": ["type", "slot", "image_data"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "submit_guess"},
                "word": {"type": "integer", "minimum": 0, "maximum": CANDIDATE_COUNT - 1},
            },
            "required": ["type", "word"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "pass_guess"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"enum": ["next_round", "confirm_end"]}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "draw_cycles": {"type": "integer", "enum": [1, 2]},
        "draw_seconds": {"type": "integer", "enum": [0, 60, 90, 120]},
    },
    "additionalProperties": False,
}

_CARD_CACHE: Optional[List[List[str]]] = None


def load_word_cards() -> List[List[str]]:
    global _CARD_CACHE
    if _CARD_CACHE is None:
        raw = json.loads(WORDS_PATH.read_text(encoding="utf-8"))
        cards = raw.get("cards") if isinstance(raw, dict) else raw
        parsed: List[List[str]] = []
        for card in cards or []:
            words = [str(word).strip() for word in card if isinstance(word, str) and str(word).strip()]
            if len(words) == WORDS_PER_CARD:
                parsed.append(words)
        _CARD_CACHE = parsed
    return list(_CARD_CACHE)


def _normalize_cycles(value: object) -> int:
    try:
        cycles = int(value)
    except (TypeError, ValueError):
        return DEFAULT_CONFIG["draw_cycles"]
    return cycles if cycles in (1, 2) else DEFAULT_CONFIG["draw_cycles"]


def _normalize_draw_seconds(value: object) -> int:
    try:
        seconds = int(value)
    except (TypeError, ValueError):
        return DEFAULT_CONFIG["draw_seconds"]
    return seconds if seconds in (0, 60, 90, 120) else DEFAULT_CONFIG["draw_seconds"]


def merge_config(config: Optional[Dict]) -> Dict:
    cfg = dict(DEFAULT_CONFIG)
    if isinstance(config, dict):
        cfg["draw_cycles"] = _normalize_cycles(config.get("draw_cycles"))
        cfg["draw_seconds"] = _normalize_draw_seconds(config.get("draw_seconds"))
    return cfg


def _turn_order(players: List[Dict]) -> List[str]:
    return [p["player_id"] for p in sorted(players, key=lambda p: p.get("seat", 0))]


def _order_edges(edges: List[Tuple[str, str]]) -> List[Tuple[str, str]]:
    remaining = list(edges)
    ordered: List[Tuple[str, str]] = []
    previous: Tuple[str, str] = ()
    while remaining:
        chosen = None
        for edge in remaining:
            if not previous or (edge[0] not in previous and edge[1] not in previous):
                chosen = edge
                break
        if chosen is None:
            chosen = remaining[0]
        ordered.append(chosen)
        previous = chosen
        remaining.remove(chosen)
    return ordered


def build_schedule(player_ids: List[str], cycles: int) -> List[List[str]]:
    """Return the drawer list for every round.

    Every player draws 2 * cycles times. With three or more players each
    round has two drawers. With two players the lone drawer sketches both
    characters and the other player guesses.
    """
    count = len(player_ids)
    if count < 2:
        raise ValueError("Duanzhang Quyi needs at least two players")
    if count == 2:
        return [[player_ids[index % 2]] for index in range(4 * cycles)]
    edges = [(player_ids[i], player_ids[(i + 1) % count]) for i in range(count)]
    base = _order_edges(edges)
    schedule: List[List[str]] = []
    for cycle in range(cycles):
        shift = cycle % len(base)
        rotated = base[shift:] + base[:shift]
        for edge in rotated:
            pair = list(edge)
            if cycle % 2:
                pair.reverse()
            schedule.append(pair)
    return schedule


def _word_index(card_index: int, slot: int) -> int:
    return card_index * WORDS_PER_CARD + slot


def _split_word(word: str) -> List[str]:
    chars = [ch for ch in word if ch.strip()]
    if len(chars) == 2:
        return chars
    return [word, word]


def _deal_cards(used_words: set) -> List[List[str]]:
    bank = load_word_cards()
    fresh = [card for card in bank if not any(word in used_words for word in card)]
    partial = [card for card in bank if card not in fresh]
    random.shuffle(fresh)
    random.shuffle(partial)
    chosen = (fresh + partial)[:CARDS_PER_ROUND]
    if len(chosen) < CARDS_PER_ROUND:
        filler = [card for card in bank if card not in chosen]
        random.shuffle(filler)
        chosen.extend(filler[: CARDS_PER_ROUND - len(chosen)])
    random.shuffle(chosen)
    return [list(card) for card in chosen]


def _public_cards(cards: List[List[str]]) -> List[Dict]:
    entries: List[Dict] = []
    for card_index, card in enumerate(cards):
        for slot, text in enumerate(card):
            entries.append(
                {
                    "index": _word_index(card_index, slot),
                    "card": card_index,
                    "slot": slot,
                    "color": SLOT_COLORS[slot],
                    "text": text,
                }
            )
    return entries


def _word_text(cards: List[List[str]], index: Optional[int]) -> str:
    if index is None:
        return ""
    card_index, slot = divmod(int(index), WORDS_PER_CARD)
    if 0 <= card_index < len(cards) and 0 <= slot < len(cards[card_index]):
        return cards[card_index][slot]
    return ""


def _player_name(state: Dict, player_id: Optional[str]) -> str:
    meta = state.get("player_meta", {}).get(player_id or "", {})
    return meta.get("name") or player_id or "-"


def _active_guessers(state: Dict) -> List[str]:
    drawers = set(state.get("drawers", []))
    done = set(state.get("correct_guessers", []))
    return [pid for pid in state["turn_order"] if pid not in drawers and pid not in done]


def _start_round(state: Dict) -> None:
    round_no = state["round"]
    schedule = state["schedule"]
    drawers = list(schedule[round_no - 1])
    used = set(state.get("used_words", []))
    cards = _deal_cards(used)
    state["drawers"] = drawers
    state["cards"] = cards
    state["target"] = None
    state["slot_drawers"] = [None, None]
    state["proposal"] = None
    state["drawings"] = {}
    state["display_order"] = [0, 1]
    state["guess_round"] = 1
    state["guesses"] = {}
    state["guess_log"] = []
    state["correct_guessers"] = []
    state["eliminated"] = []
    state["hint_order"] = False
    state["hint_color"] = None
    state["round_result"] = None
    state["phase"] = "select"
    state["ready"] = []
    state["phase_started_at"] = time.time()


def _lock_target(state: Dict, word: int, char: int, proposer: str) -> None:
    state["target"] = word
    drawers = state["drawers"]
    if len(drawers) == 1:
        state["slot_drawers"] = [drawers[0], drawers[0]]
    else:
        partner = next(pid for pid in drawers if pid != proposer)
        state["slot_drawers"] = [proposer, partner] if char == 0 else [partner, proposer]
    state["proposal"] = None
    state["phase"] = "draw"
    state["phase_started_at"] = time.time()


def _points_for_guess_round(guess_round: int) -> int:
    return POINTS_FIRST_ROUND if guess_round == 1 else POINTS_LATER_ROUND


def _finish_round(state: Dict) -> None:
    cards = state["cards"]
    target = state["target"]
    word = _word_text(cards, target)
    chars = _split_word(word)
    deltas = {pid: 0 for pid in state["turn_order"]}
    correct = list(state.get("correct_guessers", []))
    if correct:
        for entry in state["guess_log"]:
            if entry.get("correct"):
                deltas[entry["player_id"]] += _points_for_guess_round(entry["guess_round"])
    else:
        for pid in state["drawers"]:
            deltas[pid] -= DRAWER_PENALTY
    for pid, delta in deltas.items():
        state["scores"][pid] = state["scores"].get(pid, 0) + delta

    result = {
        "round": state["round"],
        "target": target,
        "word": word,
        "chars": chars,
        "drawers": list(state["drawers"]),
        "slot_drawers": list(state["slot_drawers"]),
        "slot_chars": chars,
        "images": {str(slot): image for slot, image in state["drawings"].items()},
        "display_order": list(state["display_order"]),
        "guess_log": [dict(entry) for entry in state["guess_log"]],
        "eliminated": list(state["eliminated"]),
        "hint_order": bool(state["hint_order"]),
        "hint_color": state["hint_color"],
        "deltas": deltas,
        "correct_guessers": correct,
        "cards": [list(card) for card in cards],
    }
    state["round_result"] = result
    state["history"].append(result)
    state["used_words"].append(word)
    state["guesses"] = {}
    state["ready"] = []
    state["phase_started_at"] = time.time()
    if state["round"] >= state["total_rounds"]:
        state["phase"] = "final"
    else:
        state["phase"] = "round_over"


def _resolve_guess_round(state: Dict) -> None:
    target = state["target"]
    guesses = state["guesses"]
    for pid in _active_guessers(state):
        submission = guesses.get(pid)
        if not submission:
            continue
        word = submission.get("word")
        passed = bool(submission.get("passed"))
        correct = (not passed) and word is not None and word == target
        entry = {
            "guess_round": state["guess_round"],
            "player_id": pid,
            "word": word,
            "passed": passed,
            "correct": correct,
            "points": _points_for_guess_round(state["guess_round"]) if correct else 0,
        }
        state["guess_log"].append(entry)
        if correct:
            if pid not in state["correct_guessers"]:
                state["correct_guessers"].append(pid)
        elif not passed and word is not None and word not in state["eliminated"]:
            state["eliminated"].append(word)
    state["guesses"] = {}
    if state["correct_guessers"] or state["guess_round"] >= MAX_GUESS_ROUNDS:
        _finish_round(state)
        return
    state["guess_round"] += 1
    if state["guess_round"] == 2:
        state["hint_order"] = True
    elif state["guess_round"] == 3:
        state["hint_color"] = target % WORDS_PER_CARD
    state["phase_started_at"] = time.time()


def _all_ready(state: Dict) -> bool:
    ready = set(state.get("ready", []))
    return all(pid in ready for pid in state["turn_order"])


def _bot_drawing(seed_text: str) -> str:
    rng = random.Random(seed_text)
    shapes: List[str] = []
    for _ in range(rng.randint(3, 5)):
        cx = rng.randint(80, 400)
        cy = rng.randint(60, 240)
        radius = rng.randint(18, 54)
        shapes.append(
            '<circle cx="{0}" cy="{1}" r="{2}" fill="none" stroke="#111827" stroke-width="5" />'.format(cx, cy, radius)
        )
        x2 = rng.randint(60, 440)
        y2 = rng.randint(40, 260)
        shapes.append(
            '<line x1="{0}" y1="{1}" x2="{2}" y2="{3}" stroke="#111827" stroke-width="5" '
            'stroke-linecap="round" />'.format(cx, cy, x2, y2)
        )
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300" viewBox="0 0 480 300">'
        '<rect width="480" height="300" fill="#ffffff" />' + "".join(shapes) + "</svg>"
    )
    return "data:image/svg+xml;utf8," + svg.replace("#", "%23").replace('"', "'")


def _round_reason(result: Dict, player_id: str) -> Dict:
    correct = next(
        (
            entry
            for entry in result.get("guess_log", [])
            if entry.get("correct") and entry.get("player_id") == player_id
        ),
        None,
    )
    if correct:
        return {"reason": "guessed", "guess_round": correct.get("guess_round")}
    if player_id in result.get("drawers", []):
        if not result.get("correct_guessers"):
            return {"reason": "drawers_missed", "guess_round": None}
        return {"reason": "drawer", "guess_round": None}
    return {"reason": "none", "guess_round": None}


def _round_breakdown(state: Dict, player_id: str) -> List[Dict]:
    rows: List[Dict] = []
    for result in state.get("history", []):
        detail = _round_reason(result, player_id)
        rows.append(
            {
                "round": result.get("round"),
                "delta": (result.get("deltas") or {}).get(player_id, 0),
                "reason": detail["reason"],
                "guess_round": detail["guess_round"],
            }
        )
    return rows


def _public_guess_log(state: Dict, cards: List[List[str]], entries: List[Dict]) -> List[Dict]:
    public_log: List[Dict] = []
    for entry in entries or []:
        word = entry.get("word")
        public_log.append(
            {
                "guess_round": entry.get("guess_round"),
                "player_id": entry.get("player_id"),
                "player_name": _player_name(state, entry.get("player_id")),
                "word": word,
                "text": _word_text(cards, word) if word is not None else None,
                "passed": bool(entry.get("passed")),
                "correct": bool(entry.get("correct")),
                "points": entry.get("points", 0),
            }
        )
    return public_log


def _history_view(state: Dict) -> List[Dict]:
    rows: List[Dict] = []
    for result in state.get("history", []):
        cards = result.get("cards", [])
        slot_drawers = []
        for slot, pid in enumerate(result.get("slot_drawers", []) or []):
            slot_drawers.append(
                {
                    "slot": slot,
                    "player_id": pid,
                    "player_name": _player_name(state, pid),
                    "char": (result.get("chars") or ["", ""])[slot] if slot < len(result.get("chars") or []) else "",
                }
            )
        rows.append(
            {
                "round": result.get("round"),
                "word": result.get("word"),
                "chars": list(result.get("chars", [])),
                "drawers": [{"player_id": pid, "name": _player_name(state, pid)} for pid in result.get("drawers", [])],
                "slot_drawers": slot_drawers,
                "correct_guessers": [
                    {"player_id": pid, "name": _player_name(state, pid)} for pid in result.get("correct_guessers", [])
                ],
                "deltas": dict(result.get("deltas") or {}),
                "guess_log": _public_guess_log(state, cards, result.get("guess_log", [])),
            }
        )
    return rows


def _final_rows(state: Dict) -> List[Dict]:
    rows: List[Dict] = []
    for pid in state["turn_order"]:
        meta = state.get("player_meta", {}).get(pid, {})
        rows.append(
            {
                "player_id": pid,
                "name": meta.get("name") or pid,
                "seat": meta.get("seat"),
                "score": state["scores"].get(pid, 0),
                "rounds": _round_breakdown(state, pid),
            }
        )
    best = max((row["score"] for row in rows), default=0)
    for row in rows:
        row["winner"] = row["score"] == best
    return rows


class DuanzhangQuyiGame:
    game_id = GAME_ID
    SERVER_HOOKS = GameServerHooks(
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 6

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        cfg = merge_config(config)
        order = _turn_order(players)
        schedule = build_schedule(order, cfg["draw_cycles"])
        state = {
            "players": {pid: {} for pid in order},
            "turn_order": order,
            "player_meta": {p["player_id"]: p for p in players},
            "config": cfg,
            "schedule": schedule,
            "round": 1,
            "total_rounds": len(schedule),
            "phase": "select",
            "scores": {pid: 0 for pid in order},
            "history": [],
            "used_words": [],
            "ready": [],
            "game_over": False,
            "game_start_time": time.time(),
            "phase_started_at": time.time(),
        }
        _start_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if state.get("game_over") or player_id not in state.get("players", {}):
            return []
        phase = state.get("phase")
        if phase == "select":
            if player_id not in state.get("drawers", []):
                return []
            proposal = state.get("proposal")
            if proposal and proposal.get("proposer") != player_id:
                return ["accept_word", "propose_word"]
            return ["propose_word"]
        if phase == "draw":
            slots = state.get("slot_drawers", [])
            pending = [
                slot for slot, owner in enumerate(slots)
                if owner == player_id and slot not in state.get("drawings", {})
            ]
            return ["submit_drawing"] if pending else []
        if phase == "guess":
            if player_id in _active_guessers(state) and player_id not in state.get("guesses", {}):
                return ["submit_guess", "pass_guess"]
            return []
        if phase == "round_over":
            return [] if player_id in state.get("ready", []) else ["next_round"]
        if phase == "final":
            return [] if player_id in state.get("ready", []) else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if state.get("game_over"):
            return [], "game over"
        if player_id not in state.get("players", {}):
            return [], "player not found"
        if not isinstance(action, dict):
            return [], "invalid action"
        phase = state.get("phase")
        action_type = action.get("type")

        if phase == "select":
            if player_id not in state.get("drawers", []):
                return [], "only the drawers choose the word"
            if action_type == "propose_word":
                word = action.get("word")
                char = action.get("char")
                if not isinstance(word, int) or isinstance(word, bool) or not 0 <= word < CANDIDATE_COUNT:
                    return [], "invalid word"
                if char not in (0, 1) or isinstance(char, bool):
                    return [], "invalid character choice"
                state["proposal"] = {"proposer": player_id, "word": word, "char": int(char)}
                events = [{"type": "duanzhang_proposal", "player_id": player_id, "round": state["round"]}]
                if len(state["drawers"]) == 1:
                    _lock_target(state, word, int(char), player_id)
                    events.append({"type": "duanzhang_word_locked", "round": state["round"]})
                return events, None
            if action_type == "accept_word":
                proposal = state.get("proposal")
                if not proposal or proposal.get("proposer") == player_id:
                    return [], "nothing to accept"
                _lock_target(state, proposal["word"], proposal["char"], proposal["proposer"])
                return [
                    {"type": "duanzhang_word_accepted", "player_id": player_id, "round": state["round"]},
                    {"type": "duanzhang_word_locked", "round": state["round"]},
                ], None
            return [], "invalid action"

        if phase == "draw":
            if action_type != "submit_drawing":
                return [], "invalid action"
            slot = action.get("slot")
            if slot not in (0, 1) or isinstance(slot, bool):
                return [], "invalid slot"
            owners = state.get("slot_drawers", [])
            if slot >= len(owners) or owners[slot] != player_id:
                return [], "not your character"
            if slot in state.get("drawings", {}):
                return [], "already submitted"
            image_data = action.get("image_data")
            if not isinstance(image_data, str) or not image_data.strip():
                return [], "image_data required"
            state["drawings"][slot] = image_data
            events = [{"type": "duanzhang_drawing_submitted", "player_id": player_id, "round": state["round"]}]
            if len(state["drawings"]) >= len(state["slot_drawers"]):
                order = [0, 1]
                random.shuffle(order)
                state["display_order"] = order
                state["guess_round"] = 1
                state["guesses"] = {}
                state["phase"] = "guess"
                state["phase_started_at"] = time.time()
                events.append({"type": "duanzhang_guessing_open", "round": state["round"]})
            return events, None

        if phase == "guess":
            if player_id not in _active_guessers(state):
                return [], "not guessing"
            if player_id in state.get("guesses", {}):
                return [], "already guessed"
            if action_type == "submit_guess":
                word = action.get("word")
                if not isinstance(word, int) or isinstance(word, bool) or not 0 <= word < CANDIDATE_COUNT:
                    return [], "invalid word"
                if word in state.get("eliminated", []):
                    return [], "that word was already ruled out"
                state["guesses"][player_id] = {"word": word, "passed": False}
            elif action_type == "pass_guess":
                state["guesses"][player_id] = {"word": None, "passed": True}
            else:
                return [], "invalid action"
            events = [{"type": "duanzhang_guess_submitted", "player_id": player_id, "round": state["round"]}]
            if all(pid in state["guesses"] for pid in _active_guessers(state)):
                _resolve_guess_round(state)
                events.append({"type": "duanzhang_guess_round_resolved", "round": state["round"]})
            return events, None

        if phase == "round_over":
            if action_type != "next_round":
                return [], "invalid action"
            ready = state.setdefault("ready", [])
            if player_id in ready:
                return [], "already ready"
            ready.append(player_id)
            events = [{"type": "duanzhang_ready", "player_id": player_id, "round": state["round"]}]
            if _all_ready(state):
                state["round"] += 1
                _start_round(state)
                events.append({"type": "duanzhang_round_started", "round": state["round"]})
            return events, None

        if phase == "final":
            if action_type != "confirm_end":
                return [], "invalid action"
            ready = state.setdefault("ready", [])
            if player_id in ready:
                return [], "already ready"
            ready.append(player_id)
            events = [{"type": "duanzhang_ready", "player_id": player_id, "round": state["round"]}]
            if _all_ready(state):
                state["game_over"] = True
                events.append({"type": "duanzhang_game_over"})
            return events, None

        return [], "invalid phase"

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        order = state["turn_order"]
        meta_map = state.get("player_meta", {})
        phase = state.get("phase")
        drawers = state.get("drawers", [])
        is_player = viewer_id in state.get("players", {})
        is_drawer = viewer_id in drawers
        cards = state.get("cards", [])
        target = state.get("target")
        show_boards = phase in ("guess", "round_over", "final") or bool(state.get("game_over"))

        players_view = []
        for pid in order:
            meta = meta_map.get(pid, {})
            submitted = (
                (phase == "draw" and any(owner == pid for slot, owner in enumerate(state.get("slot_drawers", [])) if slot in state.get("drawings", {})))
                or (phase == "guess" and pid in state.get("guesses", {}))
                or (phase == "select" and bool(state.get("proposal")) and (state["proposal"].get("proposer") == pid or len(drawers) == 1))
            )
            players_view.append(
                {
                    "player_id": pid,
                    "name": meta.get("name"),
                    "seat": meta.get("seat"),
                    "is_bot": meta.get("is_bot"),
                    "score": state.get("scores", {}).get(pid, 0),
                    "is_drawer": pid in drawers,
                    "submitted": bool(submitted),
                    "ready": pid in state.get("ready", []),
                    "guessed": pid in state.get("correct_guessers", []),
                }
            )

        boards: List[Dict] = []
        if show_boards:
            result = state.get("round_result") or {}
            images = result.get("images") if phase in ("round_over", "final") and result.get("images") else state.get("drawings", {})
            reveal = phase in ("round_over", "final") or bool(state.get("game_over"))
            order_slots = [0, 1] if state.get("hint_order") or reveal else list(state.get("display_order", [0, 1]))
            for position, slot in enumerate(order_slots):
                image = images.get(str(slot)) if isinstance(images, dict) else None
                if image is None and isinstance(images, dict):
                    image = images.get(slot)
                if not image:
                    continue
                board = {"position": position, "image_data": image}
                if state.get("hint_order") or reveal:
                    board["char_position"] = slot
                if reveal:
                    board["drawer_id"] = state.get("slot_drawers", [None, None])[slot]
                    board["drawer_name"] = _player_name(state, board["drawer_id"])
                    board["char"] = _split_word(_word_text(cards, target))[slot]
                boards.append(board)

        your_boards = []
        if is_drawer and phase in ("select", "draw"):
            for slot, owner in enumerate(state.get("slot_drawers", [])):
                if owner == viewer_id and slot in state.get("drawings", {}):
                    your_boards.append({"slot": slot, "image_data": state["drawings"][slot]})

        proposal_view = None
        target_view = None
        if is_drawer and phase in ("select", "draw"):
            proposal = state.get("proposal")
            if proposal and phase == "select":
                text = _word_text(cards, proposal["word"])
                proposal_view = {
                    "proposer": proposal["proposer"],
                    "proposer_name": _player_name(state, proposal["proposer"]),
                    "word": proposal["word"],
                    "text": text,
                    "chars": _split_word(text),
                    "char": proposal["char"],
                    "from_partner": proposal["proposer"] != viewer_id,
                }
            if target is not None:
                text = _word_text(cards, target)
                chars = _split_word(text)
                your_slots = [slot for slot, owner in enumerate(state.get("slot_drawers", [])) if owner == viewer_id]
                target_view = {
                    "word": target,
                    "text": text,
                    "chars": chars,
                    "your_slots": your_slots,
                    "slot_drawers": list(state.get("slot_drawers", [])),
                }

        your_guess = None
        if is_player and phase == "guess":
            submission = state.get("guesses", {}).get(viewer_id)
            if submission:
                your_guess = {"word": submission.get("word"), "passed": bool(submission.get("passed"))}

        public_log = _public_guess_log(state, cards, state.get("guess_log", []))

        round_result = state.get("round_result")
        result_view = None
        if round_result and (phase in ("round_over", "final") or state.get("game_over")):
            result_view = dict(round_result)
            result_view["guess_log"] = public_log
            deltas = []
            for pid in order:
                detail = _round_reason(round_result, pid)
                deltas.append(
                    {
                        "player_id": pid,
                        "player_name": _player_name(state, pid),
                        "delta": round_result.get("deltas", {}).get(pid, 0),
                        "reason": detail["reason"],
                        "guess_round": detail["guess_round"],
                    }
                )
            result_view["deltas"] = deltas

        scoreboard = _final_rows(state) if (phase == "final" or state.get("game_over")) else None

        return {
            "game_id": GAME_ID,
            "you": viewer_id,
            "phase": phase,
            "round": state.get("round"),
            "total_rounds": state.get("total_rounds"),
            "guess_round": state.get("guess_round"),
            "max_guess_rounds": MAX_GUESS_ROUNDS,
            "cards": _public_cards(cards),
            "eliminated": list(state.get("eliminated", [])),
            "hint_order": bool(state.get("hint_order")),
            "hint_color": state.get("hint_color"),
            "boards": boards,
            "your_boards": your_boards,
            "drawers": [{"player_id": pid, "name": _player_name(state, pid)} for pid in drawers],
            "players": players_view,
            "your_role": "drawer" if is_drawer else ("guesser" if is_player else "spectator"),
            "proposal": proposal_view,
            "target": target_view,
            "your_guess": your_guess,
            "guess_log": public_log,
            "round_result": result_view,
            "scoreboard": scoreboard,
            "history": _history_view(state) if scoreboard is not None else None,
            "ready": viewer_id in state.get("ready", []),
            "game_over": bool(state.get("game_over")),
            "config": dict(state.get("config", DEFAULT_CONFIG)),
            "phase_started_at": state.get("phase_started_at"),
            "legal_actions": DuanzhangQuyiGame.get_legal_actions(state, viewer_id),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        actions = DuanzhangQuyiGame.get_legal_actions(state, bot_id)
        if not actions:
            return None
        phase = state.get("phase")
        if phase == "select":
            proposal = state.get("proposal")
            if proposal and proposal.get("proposer") != bot_id:
                return {"type": "accept_word"}
            return {"type": "propose_word", "word": random.randrange(CANDIDATE_COUNT), "char": random.randint(0, 1)}
        if phase == "draw":
            for slot, owner in enumerate(state.get("slot_drawers", [])):
                if owner == bot_id and slot not in state.get("drawings", {}):
                    seed = "{0}-{1}-{2}-{3}".format(state.get("round"), bot_id, slot, state.get("target"))
                    return {"type": "submit_drawing", "slot": slot, "image_data": _bot_drawing(seed)}
            return None
        if phase == "guess":
            if random.random() < 0.1:
                return {"type": "pass_guess"}
            target = state.get("target")
            eliminated = set(state.get("eliminated", []))
            remaining = [index for index in range(CANDIDATE_COUNT) if index not in eliminated]
            chance = 0.18 + 0.12 * max(0, state.get("guess_round", 1) - 1)
            if target is not None and random.random() < chance:
                return {"type": "submit_guess", "word": target}
            if not remaining:
                return {"type": "pass_guess"}
            return {"type": "submit_guess", "word": random.choice(remaining)}
        return {"type": actions[0]}

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return state

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        state = payload
        drawings = state.get("drawings")
        if isinstance(drawings, dict):
            # JSON object keys come back as strings; slots are compared as ints.
            state["drawings"] = {int(slot): image for slot, image in drawings.items()}
        return state

    @staticmethod
    def download_memories(state: Dict, room_id: Optional[str] = None) -> str:
        return build_memories_html(state, room_id)


def build_memories_html(state: Dict, room_id: Optional[str] = None) -> str:
    status_label = "Game Over" if state.get("game_over") else "In Progress"
    header = [
        "<h1>Download Memories</h1>",
        '<div class="meta">Game: {0} · Room: {1}</div>'.format(esc(GAME_ID), esc(room_id, "-")),
        '<div class="meta">Status: {0}</div>'.format(esc(status_label)),
        '<div class="meta">Game Start: {0}</div>'.format(esc(format_timestamp(state.get("game_start_time")))),
        '<div class="meta">Generated: {0}</div>'.format(esc(format_timestamp(time.time()))),
    ]

    player_rows: List[List[str]] = []
    for pid in state.get("turn_order", []):
        meta = state.get("player_meta", {}).get(pid, {})
        player_rows.append(
            [
                esc(meta.get("name"), "-"),
                esc(meta.get("seat"), "-"),
                esc(state.get("scores", {}).get(pid, 0), "0"),
                esc(format_bool_value(meta.get("is_bot"))),
            ]
        )
    players_section = section(
        "Players",
        render_table(["Name", "Seat", "Score", "Bot"], player_rows, empty_message="No players"),
    )

    cfg = state.get("config", {})
    config_section = section(
        "Config",
        render_kv_table(
            [
                ("Draw Cycles", esc(cfg.get("draw_cycles"), "-")),
                ("Draw Seconds", esc(cfg.get("draw_seconds"), "-")),
            ]
        ),
    )

    rounds_html: List[str] = []
    for result in state.get("history", []):
        cards = result.get("cards", [])
        drawer_names = [esc(_player_name(state, pid)) for pid in result.get("drawers", [])]
        images = result.get("images", {}) or {}
        boards = []
        for slot in (0, 1):
            image = images.get(str(slot)) or images.get(slot)
            slot_drawer = (result.get("slot_drawers") or [None, None])[slot]
            char_text = (result.get("chars") or ["", ""])[slot]
            boards.append(
                '<div class="card"><h3>Character {0}: {1} · drawn by {2}</h3>{3}</div>'.format(
                    slot + 1,
                    esc(char_text, "-"),
                    esc(_player_name(state, slot_drawer)),
                    render_image(image, alt="Drawing for character {0}".format(slot + 1)),
                )
            )
        grid_rows: List[List[str]] = []
        for card_index, card in enumerate(cards):
            grid_rows.append(
                [esc(_word_index(card_index, slot)) for slot in range(len(card))]
                + [esc(word) for word in card]
            )
        guess_rows: List[List[str]] = []
        for entry in result.get("guess_log", []):
            word = entry.get("word")
            guess_rows.append(
                [
                    esc(entry.get("guess_round"), "-"),
                    esc(_player_name(state, entry.get("player_id"))),
                    "Pass" if entry.get("passed") else esc(_word_text(cards, word), "-"),
                    "Yes" if entry.get("correct") else "No",
                    esc(entry.get("points", 0), "0"),
                ]
            )
        delta_rows = [
            [esc(_player_name(state, pid)), esc(delta, "0")]
            for pid, delta in (result.get("deltas") or {}).items()
        ]
        rounds_html.append(
            section(
                "Round {0}: {1}".format(result.get("round"), result.get("word") or "-"),
                '<div class="meta">Drawers: {0} · Hints: order={1}, colour={2}</div>'.format(
                    ", ".join(drawer_names) or "-",
                    "yes" if result.get("hint_order") else "no",
                    esc(SLOT_COLORS[result["hint_color"]] if result.get("hint_color") is not None else "-"),
                )
                + "".join(boards)
                + render_table(["#0", "#1", "#2", "#3", "Word 0", "Word 1", "Word 2", "Word 3"], grid_rows)
                + render_table(["Guess Round", "Player", "Guess", "Correct", "Points"], guess_rows, empty_message="No guesses")
                + render_table(["Player", "Points"], delta_rows, empty_message="No score change"),
            )
        )

    body = "".join(header) + players_section + config_section + ("".join(rounds_html) or '<div class="muted">No rounds finished yet</div>')
    return build_html_document("Download Memories", body)


def format_bool_value(value: object) -> str:
    return "Yes" if bool(value) else "No"
