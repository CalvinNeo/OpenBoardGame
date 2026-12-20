import base64
import copy
import json
import random
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from game.memories import (
    build_html_document,
    esc,
    format_bool,
    format_timestamp,
    render_image,
    render_json,
    render_kv_table,
    render_table,
    section,
)
from game.server_hooks import GameServerHooks

DEFAULT_CONFIG = {
    "word_pool": ["mystery"],
    "rounds_per_guesser": 2,
    "base_stamps": 5,
    "score_mode": "round",
    "score_per_correct": 2,
    "allow_review_votes": False,
    "stamp_shapes": ["circle", "triangle", "square", "bar"],
    "stamp_colors": ["#ef4444", "#22c55e", "#3b82f6", "#eab308"],
    "stamp_size": 64,
    "bar_ratio": 0.25,
    "canvas_size": 600,
    "mask_size": 180,
}

_ALLOWED_SHAPES = {"circle", "triangle", "square", "bar"}
_CONFIG_CACHE: Optional[Dict] = None


def _config_path() -> Path:
    return Path(__file__).resolve().parent / "assets" / "impression_flower.json"


def _normalize_int(value: object, minimum: int) -> Optional[int]:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    if parsed < minimum:
        return None
    return parsed


def _normalize_float(value: object, minimum: float) -> Optional[float]:
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    if parsed < minimum:
        return None
    return parsed


def _normalize_bool(value: object) -> Optional[bool]:
    if isinstance(value, bool):
        return value
    return None


def _normalize_word_pool(value: object) -> List[str]:
    if not isinstance(value, list):
        return []
    pool: List[str] = []
    for item in value:
        if not isinstance(item, str):
            continue
        cleaned = " ".join(item.strip().split())
        if cleaned:
            pool.append(cleaned)
    return pool


def _normalize_shapes(value: object) -> List[str]:
    if not isinstance(value, list):
        return []
    shapes = []
    for item in value:
        if isinstance(item, str):
            cleaned = item.strip().casefold()
            if cleaned in _ALLOWED_SHAPES:
                shapes.append(cleaned)
    return shapes


def _normalize_colors(value: object) -> List[str]:
    if not isinstance(value, list):
        return []
    colors = []
    for item in value:
        if isinstance(item, str) and item.strip():
            colors.append(item.strip())
    return colors


def _normalize_config(raw: Optional[Dict], base: Optional[Dict] = None) -> Dict:
    cfg = dict(base or DEFAULT_CONFIG)
    if not isinstance(raw, dict):
        raw = {}

    word_pool = _normalize_word_pool(raw.get("word_pool"))
    if word_pool:
        cfg["word_pool"] = word_pool

    rounds_per_guesser = _normalize_int(raw.get("rounds_per_guesser"), 1)
    if rounds_per_guesser is not None:
        cfg["rounds_per_guesser"] = rounds_per_guesser

    base_stamps = _normalize_int(raw.get("base_stamps"), 1)
    if base_stamps is not None:
        cfg["base_stamps"] = base_stamps

    score_mode = raw.get("score_mode")
    if isinstance(score_mode, str):
        score_mode = score_mode.strip().casefold()
        if score_mode in ("round", "fixed"):
            cfg["score_mode"] = score_mode

    score_per_correct = _normalize_int(raw.get("score_per_correct"), 1)
    if score_per_correct is not None:
        cfg["score_per_correct"] = score_per_correct

    allow_review_votes = _normalize_bool(raw.get("allow_review_votes"))
    if allow_review_votes is not None:
        cfg["allow_review_votes"] = allow_review_votes

    shapes = _normalize_shapes(raw.get("stamp_shapes"))
    if shapes:
        cfg["stamp_shapes"] = shapes

    colors = _normalize_colors(raw.get("stamp_colors"))
    if colors:
        cfg["stamp_colors"] = colors

    stamp_size = _normalize_int(raw.get("stamp_size"), 1)
    if stamp_size is not None:
        cfg["stamp_size"] = stamp_size

    bar_ratio = _normalize_float(raw.get("bar_ratio"), 0.01)
    if bar_ratio is not None:
        cfg["bar_ratio"] = bar_ratio

    canvas_size = _normalize_int(raw.get("canvas_size"), 1)
    if canvas_size is not None:
        cfg["canvas_size"] = canvas_size

    mask_size = _normalize_int(raw.get("mask_size"), 1)
    if mask_size is not None:
        cfg["mask_size"] = mask_size

    if not cfg.get("word_pool"):
        cfg["word_pool"] = ["mystery"]

    if not cfg.get("stamp_shapes"):
        cfg["stamp_shapes"] = ["circle", "triangle", "square", "bar"]

    if not cfg.get("stamp_colors"):
        cfg["stamp_colors"] = ["#ef4444", "#22c55e", "#3b82f6", "#eab308"]

    shape_list = list(cfg.get("stamp_shapes") or [])
    color_list = list(cfg.get("stamp_colors") or [])
    if shape_list and color_list:
        if len(color_list) < len(shape_list):
            color_list = color_list + [color_list[-1]] * (len(shape_list) - len(color_list))
        elif len(color_list) > len(shape_list):
            color_list = color_list[: len(shape_list)]
    cfg["stamp_shapes"] = shape_list
    cfg["stamp_colors"] = color_list

    return cfg


def _load_base_config() -> Dict:
    global _CONFIG_CACHE
    if _CONFIG_CACHE is not None:
        return dict(_CONFIG_CACHE)

    raw: Optional[Dict] = None
    path = _config_path()
    if path.exists():
        with path.open("r", encoding="utf-8") as handle:
            data = json.load(handle)
        if isinstance(data, dict):
            raw = data
    cfg = _normalize_config(raw)
    _CONFIG_CACHE = cfg
    return dict(cfg)


def _merge_config(config: Optional[Dict]) -> Dict:
    base = _load_base_config()
    if not isinstance(config, dict) or not config:
        return base
    merged = dict(base)
    merged.update(config)
    return _normalize_config(merged, base=base)


def _turn_order(players: List[Dict]) -> List[str]:
    return [p["player_id"] for p in sorted(players, key=lambda p: p.get("seat", 0))]


def _current_guesser_id(state: Dict) -> Optional[str]:
    order = state.get("turn_order", [])
    if not order:
        return None
    idx = int(state.get("guesser_index") or 0) % len(order)
    return order[idx]


def _score_value(state: Dict) -> int:
    cfg = state.get("config", {})
    if cfg.get("score_mode") == "fixed":
        return int(cfg.get("score_per_correct") or 1)
    return max(1, int(state.get("round") or 1))


def _refill_word_bag(state: Dict) -> None:
    pool = list(state.get("config", {}).get("word_pool") or [])
    if not pool:
        pool = ["mystery"]
    random.shuffle(pool)
    state["word_bag"] = pool


def _draw_words(state: Dict, count: int) -> List[str]:
    words: List[str] = []
    while len(words) < count:
        if not state.get("word_bag"):
            _refill_word_bag(state)
        bag = state["word_bag"]
        take = min(count - len(words), len(bag))
        start = len(bag) - take
        words.extend(bag[start:])
        del bag[start:]
    return words


def _start_round(state: Dict) -> None:
    guesser_id = _current_guesser_id(state)
    state["guesser_id"] = guesser_id
    state["assignments"] = {}
    state["decoys"] = []
    state["drawings"] = {}
    state["drawing_order"] = []
    state["word_bank"] = []
    state["round_end_by"] = None
    state["round_ready"] = []
    state["review_votes"] = {}

    if not guesser_id:
        _enter_final_review(state)
        return

    setters = [pid for pid in state["turn_order"] if pid != guesser_id]
    words = _draw_words(state, len(setters) + 2)
    random.shuffle(words)
    assignments = {pid: words[idx] for idx, pid in enumerate(setters)}
    state["assignments"] = assignments
    state["decoys"] = words[len(setters) :]
    state["phase"] = "draw"


def _enter_guess_phase(state: Dict) -> None:
    setters = list(state.get("assignments", {}).keys())
    order = list(setters)
    random.shuffle(order)
    state["drawing_order"] = order
    bank = list(state.get("assignments", {}).values()) + list(state.get("decoys", []))
    random.shuffle(bank)
    state["word_bank"] = bank
    state["phase"] = "guess"


def _review_vote_counts(votes: Dict[str, int]) -> Tuple[int, int, int]:
    up = sum(1 for vote in votes.values() if vote > 0)
    down = sum(1 for vote in votes.values() if vote < 0)
    total = sum(votes.values()) if votes else 0
    return up, down, total


def _build_review_drawings(state: Dict, viewer_id: str) -> List[Dict]:
    drawings = []
    assignments = state.get("assignments", {})
    drawings_map = state.get("drawings", {})
    order = state.get("drawing_order") or list(assignments.keys())
    meta = state.get("player_meta", {})
    matches: Dict[str, str] = {}
    last_result = state.get("last_result")
    if isinstance(last_result, dict):
        matches = last_result.get("matches", {}) or {}
    vote_state = state.get("review_votes", {}) or {}

    for setter_id in order:
        image_data = drawings_map.get(setter_id)
        if not image_data:
            continue
        votes_for_drawing = vote_state.get(setter_id, {}) or {}
        votes_up, votes_down, vote_total = _review_vote_counts(votes_for_drawing)
        actual_word = assignments.get(setter_id)
        guessed_word = matches.get(setter_id)
        drawings.append(
            {
                "drawing_id": setter_id,
                "image_data": image_data,
                "author_id": setter_id,
                "author_name": meta.get(setter_id, {}).get("name"),
                "actual_word": actual_word,
                "guessed_word": guessed_word,
                "is_correct": guessed_word == actual_word if guessed_word is not None else None,
                "votes_up": votes_up,
                "votes_down": votes_down,
                "vote_total": vote_total,
                "your_vote": votes_for_drawing.get(viewer_id, 0),
            }
        )
    return drawings


def _build_round_history_entry(state: Dict, last_result: Optional[Dict] = None) -> Optional[Dict]:
    if not isinstance(last_result, dict):
        last_result = state.get("last_result")
    if not isinstance(last_result, dict):
        return None
    round_num = last_result.get("round", state.get("round"))
    return {
        "round": round_num,
        "guesser_id": last_result.get("guesser_id"),
        "assignments": dict(state.get("assignments", {})),
        "drawings": dict(state.get("drawings", {})),
        "word_bank": list(state.get("word_bank", [])),
        "matches": dict(last_result.get("matches", {}) or {}),
        "correct": list(last_result.get("correct", []) or []),
        "scores_delta": dict(last_result.get("scores_delta", {}) or {}),
        "review_votes": copy.deepcopy(state.get("review_votes", {}) or {}),
        "scores_after": {pid: pdata.get("score", 0) for pid, pdata in state.get("players", {}).items()},
    }


def _refresh_round_history_scores(state: Dict) -> None:
    history = state.get("round_history")
    if not isinstance(history, list) or not history:
        return
    current_round = state.get("round")
    for entry in reversed(history):
        if entry.get("round") != current_round:
            continue
        entry["review_votes"] = copy.deepcopy(state.get("review_votes", {}) or {})
        entry["scores_after"] = {
            pid: pdata.get("score", 0) for pid, pdata in state.get("players", {}).items()
        }
        break


def _all_drawings_submitted(state: Dict) -> bool:
    return len(state.get("drawings", {})) >= len(state.get("assignments", {}))


def _enter_final_review(state: Dict) -> None:
    """Pause on the final score breakdown until every player confirms it."""
    state["phase"] = "final_review"
    state["final_ready"] = []
    state["round_ready"] = []
    state["round_end_by"] = None


def _advance_round(state: Dict) -> None:
    rounds_per_guesser = int(state.get("config", {}).get("rounds_per_guesser") or 1)
    if state.get("round", 1) < rounds_per_guesser:
        state["round"] = int(state.get("round") or 1) + 1
        _start_round(state)
        return

    state["guesser_index"] = int(state.get("guesser_index") or 0) + 1
    if state["guesser_index"] >= len(state.get("turn_order", [])):
        _enter_final_review(state)
        return
    state["round"] = 1
    _start_round(state)


def _build_score_breakdown(state: Dict) -> List[Dict]:
    """Per-player score sources, for the final breakdown panel."""
    meta = state.get("player_meta", {})
    rows: Dict[str, Dict] = {}
    for pid in state.get("turn_order", []):
        rows[pid] = {
            "player_id": pid,
            "name": meta.get(pid, {}).get("name"),
            "seat": meta.get(pid, {}).get("seat"),
            "guesser_points": 0,
            "setter_points": 0,
            "vote_points": 0,
            "correct_guesses": 0,
            "pairs_total": 0,
            "correct_as_setter": 0,
            "drawings_total": 0,
            "total": state.get("players", {}).get(pid, {}).get("score", 0),
        }
    history = state.get("round_history", [])
    for entry in history if isinstance(history, list) else []:
        if not isinstance(entry, dict):
            continue
        guesser_id = entry.get("guesser_id")
        assignments = entry.get("assignments", {}) or {}
        correct = set(entry.get("correct", []) or [])
        for pid, delta in (entry.get("scores_delta", {}) or {}).items():
            if pid not in rows:
                continue
            key = "guesser_points" if pid == guesser_id else "setter_points"
            rows[pid][key] += int(delta or 0)
        if guesser_id in rows:
            rows[guesser_id]["correct_guesses"] += len(correct)
            rows[guesser_id]["pairs_total"] += len(assignments)
        for setter_id in assignments:
            if setter_id not in rows:
                continue
            rows[setter_id]["drawings_total"] += 1
            if setter_id in correct:
                rows[setter_id]["correct_as_setter"] += 1
        for drawing_id, votes in (entry.get("review_votes", {}) or {}).items():
            if drawing_id in rows and isinstance(votes, dict):
                rows[drawing_id]["vote_points"] += sum(int(value or 0) for value in votes.values())
    result = list(rows.values())
    result.sort(key=lambda row: (-int(row["total"] or 0), row["seat"] if row["seat"] is not None else 0))
    return result


def _build_final_rounds(state: Dict) -> List[Dict]:
    """One summary row per scored round, for the round-by-round table."""
    meta = state.get("player_meta", {})
    rows: List[Dict] = []
    history = state.get("round_history", [])
    for index, entry in enumerate(history if isinstance(history, list) else [], start=1):
        if not isinstance(entry, dict):
            continue
        guesser_id = entry.get("guesser_id")
        assignments = entry.get("assignments", {}) or {}
        rows.append(
            {
                "index": index,
                "round": entry.get("round"),
                "guesser_id": guesser_id,
                "guesser_name": meta.get(guesser_id, {}).get("name") if guesser_id else None,
                "correct": len(entry.get("correct", []) or []),
                "total": len(assignments),
                "scores_delta": dict(entry.get("scores_delta", {}) or {}),
            }
        )
    return rows


def _stamps_this_round(state: Dict) -> int:
    base_stamps = int(state.get("config", {}).get("base_stamps") or 0)
    round_num = int(state.get("round") or 1)
    return max(0, base_stamps - (round_num - 1))


def _bot_svg_image(config: Dict) -> str:
    canvas_size = int(config.get("canvas_size") or 600)
    stamp_size = int(config.get("stamp_size") or 64)
    bar_ratio = float(config.get("bar_ratio") or 0.25)
    shapes = config.get("stamp_shapes") or ["circle", "square", "triangle", "bar"]
    colors = config.get("stamp_colors") or ["#ef4444"]

    rng = random.Random()
    stamps = []
    for _ in range(rng.randint(3, 6)):
        shape = rng.choice(shapes)
        color = rng.choice(colors)
        x = rng.randint(stamp_size, canvas_size - stamp_size)
        y = rng.randint(stamp_size, canvas_size - stamp_size)
        rotation = rng.randint(0, 360)
        alpha = rng.uniform(0.3, 0.9)
        if shape == "circle":
            element = f"<circle cx=\"0\" cy=\"0\" r=\"{stamp_size / 2:.1f}\" fill=\"{color}\" fill-opacity=\"{alpha:.2f}\" />"
        elif shape == "square":
            half = stamp_size / 2
            element = f"<rect x=\"{-half:.1f}\" y=\"{-half:.1f}\" width=\"{stamp_size:.1f}\" height=\"{stamp_size:.1f}\" fill=\"{color}\" fill-opacity=\"{alpha:.2f}\" />"
        elif shape == "triangle":
            height = stamp_size * 0.866
            x1, y1 = 0.0, -height * 2 / 3
            x2, y2 = -stamp_size / 2, height / 3
            x3, y3 = stamp_size / 2, height / 3
            element = (
                "<polygon points=\""
                f"{x1:.1f},{y1:.1f} {x2:.1f},{y2:.1f} {x3:.1f},{y3:.1f}\" "
                f"fill=\"{color}\" fill-opacity=\"{alpha:.2f}\" />"
            )
        else:
            width = stamp_size
            height = stamp_size * bar_ratio
            element = f"<rect x=\"{-width / 2:.1f}\" y=\"{-height / 2:.1f}\" width=\"{width:.1f}\" height=\"{height:.1f}\" fill=\"{color}\" fill-opacity=\"{alpha:.2f}\" />"
        stamps.append(
            f"<g transform=\"translate({x:.1f},{y:.1f}) rotate({rotation})\">{element}</g>"
        )
    svg = (
        f"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{canvas_size}\" height=\"{canvas_size}\" "
        f"viewBox=\"0 0 {canvas_size} {canvas_size}\">"
        f"<rect width=\"100%\" height=\"100%\" fill=\"white\" />"
        f"{''.join(stamps)}"
        "</svg>"
    )
    encoded = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"


class ImpressionFlowerGame:
    game_id = "impression_flower"
    min_players = 3
    max_players = 6
    SERVER_HOOKS = GameServerHooks(
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        cfg = _merge_config(config)
        order = _turn_order(players)
        player_meta = {p["player_id"]: p for p in players}
        players_state = {pid: {"score": 0} for pid in order}

        state = {
            "players": players_state,
            "player_meta": player_meta,
            "turn_order": order,
            "guesser_index": 0,
            "guesser_id": order[0] if order else None,
            "round": 1,
            "phase": "draw",
            "assignments": {},
            "decoys": [],
            "drawings": {},
            "drawing_order": [],
            "word_bank": [],
            "last_result": None,
            "word_bag": [],
            "round_end_by": None,
            "round_ready": [],
            "final_ready": [],
            "review_votes": {},
            "round_history": [],
            "config": cfg,
            "game_over": False,
            "game_start_time": time.time(),
        }
        _refill_word_bag(state)
        _start_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if state.get("game_over"):
            return []
        if player_id not in state.get("players", {}):
            return []
        phase = state.get("phase")
        guesser_id = state.get("guesser_id")
        if phase == "draw":
            if player_id == guesser_id:
                return []
            if player_id in state.get("assignments", {}) and player_id not in state.get("drawings", {}):
                return ["submit_drawing"]
            return []
        if phase == "guess":
            if player_id == guesser_id:
                return ["submit_matches"]
            return []
        if phase == "round_end":
            actions: List[str] = []
            if player_id not in state.get("round_ready", []):
                actions = ["continue_game", "end_game"]
            if state.get("config", {}).get("allow_review_votes"):
                actions.append("review_vote")
            return actions
        if phase == "final_review":
            if player_id in state.get("final_ready", []):
                return []
            return ["confirm_end"]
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
        guesser_id = state.get("guesser_id")

        if phase == "draw":
            if action_type != "submit_drawing":
                return [], "invalid action"
            if player_id == guesser_id:
                return [], "guesser cannot draw"
            if player_id not in state.get("assignments", {}):
                return [], "not a setter"
            if player_id in state.get("drawings", {}):
                return [], "already submitted"
            image_data = action.get("image_data")
            if not isinstance(image_data, str) or not image_data.strip():
                return [], "image_data required"
            state["drawings"][player_id] = image_data
            if _all_drawings_submitted(state):
                _enter_guess_phase(state)
            return [], None

        if phase == "guess":
            if action_type != "submit_matches":
                return [], "invalid action"
            if player_id != guesser_id:
                return [], "only guesser can match"
            raw_matches = action.get("matches")
            if not isinstance(raw_matches, list) or not raw_matches:
                return [], "matches required"
            expected = len(state.get("assignments", {}))
            if len(raw_matches) != expected:
                return [], "matches incomplete"
            seen_drawings = set()
            seen_words = set()
            matches: Dict[str, str] = {}
            for entry in raw_matches:
                if not isinstance(entry, dict):
                    return [], "invalid match entry"
                drawing_id = entry.get("drawing_id")
                word = entry.get("word")
                if drawing_id not in state.get("assignments", {}):
                    return [], "invalid drawing_id"
                if drawing_id in seen_drawings:
                    return [], "duplicate drawing_id"
                if not isinstance(word, str) or not word.strip():
                    return [], "invalid word"
                if word not in state.get("word_bank", []):
                    return [], "word not in bank"
                if word in seen_words:
                    return [], "duplicate word"
                seen_drawings.add(drawing_id)
                seen_words.add(word)
                matches[drawing_id] = word

            score_value = _score_value(state)
            correct: List[str] = []
            scores_delta: Dict[str, int] = {}
            assignments = state.get("assignments", {})
            for setter_id, word in matches.items():
                if assignments.get(setter_id) == word:
                    correct.append(setter_id)
                    scores_delta[guesser_id] = scores_delta.get(guesser_id, 0) + score_value
                    scores_delta[setter_id] = scores_delta.get(setter_id, 0) + score_value

            for pid, delta in scores_delta.items():
                if pid in state["players"]:
                    state["players"][pid]["score"] += delta

            state["last_result"] = {
                "round": state.get("round"),
                "guesser_id": guesser_id,
                "matches": matches,
                "correct": correct,
                "scores_delta": scores_delta,
            }
            history_entry = _build_round_history_entry(state, state["last_result"])
            if history_entry:
                state.setdefault("round_history", []).append(history_entry)
            state["phase"] = "round_end"
            state["round_end_by"] = None
            return [], None

        if phase == "round_end":
            if action_type == "review_vote":
                if not state.get("config", {}).get("allow_review_votes"):
                    return [], "review votes disabled"
                drawing_id = action.get("drawing_id")
                vote = action.get("vote")
                if drawing_id not in state.get("assignments", {}):
                    return [], "invalid drawing_id"
                if vote not in (-1, 0, 1):
                    return [], "invalid vote"
                if drawing_id == player_id:
                    return [], "cannot vote for yourself"
                votes_state = state.setdefault("review_votes", {})
                votes_for_drawing = votes_state.setdefault(drawing_id, {})
                previous = votes_for_drawing.get(player_id, 0)
                next_vote = 0 if vote == previous else vote
                if next_vote == 0:
                    votes_for_drawing.pop(player_id, None)
                else:
                    votes_for_drawing[player_id] = next_vote
                delta = next_vote - previous
                if delta and drawing_id in state.get("players", {}):
                    state["players"][drawing_id]["score"] += delta
                _refresh_round_history_scores(state)
                return [], None
            if action_type not in ("continue_game", "end_game"):
                return [], "invalid action"
            ready = state.setdefault("round_ready", [])
            if player_id in ready:
                return [], "already ready"
            if action_type == "end_game":
                _refresh_round_history_scores(state)
                _enter_final_review(state)
                return [], None
            ready.append(player_id)
            if all(pid in ready for pid in state.get("turn_order", [])):
                _refresh_round_history_scores(state)
                _advance_round(state)
            return [], None

        if phase == "final_review":
            if action_type != "confirm_end":
                return [], "invalid action"
            ready = state.setdefault("final_ready", [])
            if player_id in ready:
                return [], "already ready"
            ready.append(player_id)
            if all(pid in ready for pid in state.get("turn_order", [])):
                state["phase"] = "game_over"
                state["game_over"] = True
            return [], None

        return [], "invalid phase"

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        guesser_id = state.get("guesser_id")
        phase = state.get("phase")
        ready_key = "round_ready" if phase == "round_end" else "final_ready"
        ready_ids = set(state.get(ready_key, []) or [])
        player_ids = list(state.get("turn_order", []))
        meta_map = state.get("player_meta", {})
        players_view = []
        scores = {}
        for pid in player_ids:
            meta = meta_map.get(pid, {})
            pdata = state.get("players", {}).get(pid, {})
            score = pdata.get("score", 0)
            scores[pid] = score
            submitted = pid in state.get("drawings", {})
            players_view.append(
                {
                    "player_id": pid,
                    "name": meta.get("name"),
                    "seat": meta.get("seat"),
                    "is_bot": meta.get("is_bot"),
                    "score": score,
                    "submitted": submitted if pid in state.get("assignments", {}) else False,
                    "is_guesser": pid == guesser_id,
                    "ready": pid in ready_ids,
                }
            )

        prompt_word = None
        if viewer_id in state.get("assignments", {}):
            prompt_word = state["assignments"].get(viewer_id)

        phase = state.get("phase")
        show_drawings = phase == "guess" or (
            viewer_id == guesser_id and phase in ("round_end", "final_review", "game_over")
        )
        show_word_bank = phase == "guess" or (
            viewer_id == guesser_id and phase in ("round_end", "final_review", "game_over")
        )
        drawings = None
        word_bank = None
        review_drawings = None
        if show_drawings:
            drawings = []
            order = state.get("drawing_order") or list(state.get("assignments", {}).keys())
            for setter_id in order:
                image_data = state.get("drawings", {}).get(setter_id)
                if not image_data:
                    continue
                setter_meta = meta_map.get(setter_id, {})
                drawings.append(
                    {
                        "drawing_id": setter_id,
                        "image_data": image_data,
                        "author_id": setter_id,
                        "author_name": setter_meta.get("name"),
                    }
                )
        if show_word_bank:
            word_bank = list(state.get("word_bank", []))
        if phase in ("round_end", "final_review", "game_over"):
            review_drawings = _build_review_drawings(state, viewer_id)
        score_breakdown = None
        final_rounds = None
        if phase in ("final_review", "game_over"):
            score_breakdown = _build_score_breakdown(state)
            final_rounds = _build_final_rounds(state)

        cfg = state.get("config", {})
        config_view = {
            "rounds_per_guesser": cfg.get("rounds_per_guesser"),
            "base_stamps": cfg.get("base_stamps"),
            "score_mode": cfg.get("score_mode"),
            "score_per_correct": cfg.get("score_per_correct"),
            "allow_review_votes": cfg.get("allow_review_votes"),
            "stamp_shapes": cfg.get("stamp_shapes"),
            "stamp_colors": cfg.get("stamp_colors"),
            "stamp_size": cfg.get("stamp_size"),
            "bar_ratio": cfg.get("bar_ratio"),
            "canvas_size": cfg.get("canvas_size"),
            "mask_size": cfg.get("mask_size"),
        }

        return {
            "game_id": ImpressionFlowerGame.game_id,
            "you": viewer_id,
            "phase": state.get("phase"),
            "round": state.get("round"),
            "rounds_per_guesser": cfg.get("rounds_per_guesser"),
            "guesser_id": guesser_id,
            "guesser_name": meta_map.get(guesser_id, {}).get("name") if guesser_id else None,
            "players": players_view,
            "scores": scores,
            "prompt_word": prompt_word,
            "drawings": drawings,
            "word_bank": word_bank,
            "review_drawings": review_drawings,
            "last_result": state.get("last_result"),
            "round_ready": list(state.get("round_ready", []) or []),
            "final_ready": list(state.get("final_ready", []) or []),
            "score_breakdown": score_breakdown,
            "final_rounds": final_rounds,
            "stamps_this_round": _stamps_this_round(state),
            "config": config_view,
            "legal_actions": ImpressionFlowerGame.get_legal_actions(state, viewer_id),
            "game_over": state.get("game_over", False),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        if state.get("game_over"):
            return None
        if bot_id not in state.get("players", {}):
            return None

        phase = state.get("phase")
        guesser_id = state.get("guesser_id")

        if phase == "draw":
            if bot_id == guesser_id:
                return None
            if bot_id in state.get("drawings", {}):
                return None
            if bot_id not in state.get("assignments", {}):
                return None
            image_data = _bot_svg_image(state.get("config", {}))
            return {"type": "submit_drawing", "image_data": image_data}

        if phase == "guess":
            if bot_id != guesser_id:
                return None
            drawings = list(state.get("drawing_order") or state.get("assignments", {}).keys())
            if not drawings:
                return None
            words = list(state.get("word_bank", []))
            if not words:
                return None
            random.shuffle(drawings)
            random.shuffle(words)
            matches = []
            for idx, drawing_id in enumerate(drawings):
                if idx >= len(words):
                    break
                matches.append({"drawing_id": drawing_id, "word": words[idx]})
            if len(matches) != len(state.get("assignments", {})):
                return None
            return {"type": "submit_matches", "matches": matches}

        if phase == "round_end":
            if bot_id in state.get("round_ready", []):
                return None
            return {"type": "continue_game"}

        if phase == "final_review":
            if bot_id in state.get("final_ready", []):
                return None
            return {"type": "confirm_end"}

        return None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return state

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return payload

    @staticmethod
    def download_memories(state: Dict, room_id: Optional[str] = None) -> str:
        return build_memories_html(state, room_id)


def _render_impression_round(entry: Dict, player_meta: Dict, label: str) -> str:
    guesser_id = entry.get("guesser_id")
    guesser_name = player_meta.get(guesser_id, {}).get("name") if guesser_id else None
    assignments = entry.get("assignments", {}) or {}
    drawings = entry.get("drawings", {}) or {}
    word_bank = entry.get("word_bank", []) or []
    matches = entry.get("matches", {}) or {}
    correct = set(entry.get("correct", []) or [])
    scores_delta = entry.get("scores_delta", {}) or {}
    scores_after = entry.get("scores_after", {}) or {}
    review_votes = entry.get("review_votes", {}) or {}

    ordered_setters = sorted(assignments.keys(), key=lambda pid: player_meta.get(pid, {}).get("seat", 0))
    drawing_rows: List[List[str]] = []
    has_matches = bool(matches)
    for setter_id in ordered_setters:
        image_data = drawings.get(setter_id)
        setter_meta = player_meta.get(setter_id, {})
        prompt_word = assignments.get(setter_id)
        chosen = matches.get(setter_id) if has_matches else None
        correct_label = "Yes" if setter_id in correct else "No" if has_matches else "-"
        drawing_rows.append(
            [
                esc(setter_id, "-"),
                esc(setter_meta.get("name"), "-"),
                esc(prompt_word, "-"),
                render_image(image_data, alt="Drawing"),
                esc(chosen, "-"),
                esc(correct_label, "-"),
            ]
        )
    drawings_table = render_table(
        ["Setter ID", "Setter Name", "Prompt Word", "Drawing", "Chosen Word", "Correct"],
        drawing_rows,
        empty_message="No drawings",
    )

    word_list = "<ul>" + "".join(f"<li>{esc(word, '-')}</li>" for word in word_bank) + "</ul>"
    if not word_bank:
        word_list = '<div class="muted">No word bank</div>'

    vote_rows: List[List[str]] = []
    for drawing_id, votes in review_votes.items():
        voter_chunks = []
        if isinstance(votes, dict):
            for voter_id, vote_value in votes.items():
                voter_name = player_meta.get(voter_id, {}).get("name") or voter_id
                label = f"{esc(voter_name, voter_name)}: {esc(vote_value, vote_value)}"
                voter_chunks.append(label)
        vote_rows.append(
            [
                esc(drawing_id, "-"),
                esc(player_meta.get(drawing_id, {}).get("name"), "-"),
                "<br/>".join(voter_chunks) if voter_chunks else "<span class=\"muted\">No votes</span>",
            ]
        )
    votes_table = render_table(
        ["Drawing ID", "Setter Name", "Votes"],
        vote_rows,
        empty_message="No review votes",
    )

    score_rows: List[List[str]] = []
    ordered_players = sorted(player_meta.items(), key=lambda item: item[1].get("seat", 0))
    for pid, meta in ordered_players:
        delta = scores_delta.get(pid, 0)
        total = scores_after.get(pid)
        score_rows.append(
            [
                esc(pid, "-"),
                esc(meta.get("name"), "-"),
                esc(delta, "0"),
                esc(total if total is not None else "-", "-"),
            ]
        )
    scores_table = render_table(
        ["Player ID", "Name", "Score Δ", "Total Score"],
        score_rows,
        empty_message="No scores",
    )

    header_lines = [
        f"<h3>{esc(label, label)}</h3>",
        f"<div class=\"small\">Guesser: {esc(guesser_name or guesser_id, '-')}</div>",
    ]
    return (
        "<div class=\"card\">"
        + "".join(header_lines)
        + "<div class=\"small\">Drawings</div>"
        + drawings_table
        + "<div class=\"small\">Word Bank</div>"
        + word_list
        + "<div class=\"small\">Review Votes</div>"
        + votes_table
        + "<div class=\"small\">Scores</div>"
        + scores_table
        + "</div>"
    )


def build_memories_html(state: Dict, room_id: Optional[str] = None) -> str:
    game_id = ImpressionFlowerGame.game_id
    status_label = "Game Over" if state.get("game_over") else "In Progress"
    header = [
        "<h1>Download Memories</h1>",
        f"<div class=\"meta\">Game: {esc(game_id, '-')} · Room: {esc(room_id, '-')}</div>",
        f"<div class=\"meta\">Status: {esc(status_label, status_label)}</div>",
    ]
    start_time = format_timestamp(state.get("game_start_time"))
    if start_time != "-":
        header.append(f"<div class=\"meta\">Game Start: {esc(start_time, start_time)}</div>")
    header.append(f"<div class=\"meta\">Generated: {esc(format_timestamp(time.time()), '-')}</div>")

    player_meta = state.get("player_meta", {})
    order = state.get("turn_order", [])
    player_rows = []
    for pid in order:
        meta = player_meta.get(pid, {})
        player_rows.append(
            [
                esc(pid, "-"),
                esc(meta.get("name"), "-"),
                esc(meta.get("seat"), "-"),
                format_bool(meta.get("is_bot")),
                esc(state.get("players", {}).get(pid, {}).get("score", 0)),
            ]
        )
    players_section = section(
        "Players",
        render_table(["Player ID", "Name", "Seat", "Bot", "Score"], player_rows, empty_message="No players"),
    )

    cfg = state.get("config", {})
    config_rows = [
        ("Rounds Per Guesser", esc(cfg.get("rounds_per_guesser"), "-")),
        ("Base Stamps", esc(cfg.get("base_stamps"), "-")),
        ("Score Mode", esc(cfg.get("score_mode"), "-")),
        ("Score Per Correct", esc(cfg.get("score_per_correct"), "-")),
        ("Allow Review Votes", esc(format_bool(cfg.get("allow_review_votes")))),
        ("Stamp Shapes", esc(cfg.get("stamp_shapes"), "-")),
        ("Stamp Colors", esc(cfg.get("stamp_colors"), "-")),
        ("Stamp Size", esc(cfg.get("stamp_size"), "-")),
        ("Bar Ratio", esc(cfg.get("bar_ratio"), "-")),
        ("Canvas Size", esc(cfg.get("canvas_size"), "-")),
        ("Mask Size", esc(cfg.get("mask_size"), "-")),
    ]
    config_section = section("Config", render_kv_table(config_rows))

    round_blocks: List[str] = []
    history = state.get("round_history", [])
    if isinstance(history, list):
        for entry in history:
            if not isinstance(entry, dict):
                continue
            round_num = entry.get("round", "-")
            round_blocks.append(_render_impression_round(entry, player_meta, f"Round {round_num}"))

    phase = state.get("phase")
    if phase in ("draw", "guess"):
        current_entry = {
            "round": state.get("round"),
            "guesser_id": state.get("guesser_id"),
            "assignments": dict(state.get("assignments", {})),
            "drawings": dict(state.get("drawings", {})),
            "word_bank": list(state.get("word_bank", [])),
            "matches": {},
            "correct": [],
            "scores_delta": {},
            "review_votes": state.get("review_votes", {}),
            "scores_after": {pid: pdata.get("score", 0) for pid, pdata in state.get("players", {}).items()},
        }
        label = f"Round {state.get('round')} (In Progress · {esc(phase, phase)})"
        round_blocks.append(_render_impression_round(current_entry, player_meta, label))

    rounds_section = section(
        "Rounds",
        "".join(round_blocks) if round_blocks else '<div class="muted">No rounds recorded</div>',
    )

    body = "\n".join(header) + players_section + config_section + rounds_section
    return build_html_document(f"{game_id} Memories", body)


download_memories = build_memories_html
