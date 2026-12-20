"""Azul: Stained Glass of Sintra (花砖物语：琉璃之光).

The rules follow the official rulebook.  Component data (pattern strips,
palace window values, broken glass track) lives in
``game/assets/azul_sintra/strips.json``; see ``designs/task228.md`` for the
sources and for the rule interpretations this implementation uses.
"""
import copy
import json
import os
import random
from typing import Dict, List, Optional, Tuple
from game.server_hooks import GameServerHooks

_DATA_PATH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "assets", "azul_sintra", "strips.json"
)
with open(_DATA_PATH, encoding="utf-8") as _handle:
    DATA = json.load(_handle)

COLORS: List[str] = list(DATA["colors"])
JOKER = "joker"
STRIPS: List[List[List[str]]] = [strip["sides"] for strip in DATA["strips"]]
WINDOW_VALUES: List[int] = list(DATA["window_values"])
BROKEN_GLASS_TRACK: List[int] = list(DATA["broken_glass_track"])
ORNAMENTS: List[Tuple[int, int]] = [tuple(pair) for pair in DATA["ornaments"]]
ORNAMENT_BONUS: Dict[int, int] = {int(key): value for key, value in DATA["ornament_bonus"].items()}
FACTORY_COUNT_BY_PLAYERS = {2: 5, 3: 7, 4: 9}
ROUNDS = 6
SLOT_COUNT = 8
STRIP_SPACES = 5
LOG_LIMIT = 60


def _strip_pattern(strip_index: int, side: int) -> List[str]:
    return list(STRIPS[strip_index][side])


def _build_bag() -> List[str]:
    bag: List[str] = []
    for color in COLORS:
        bag.extend([color] * 20)
    random.shuffle(bag)
    return bag


def _draw(state: Dict, count: int) -> List[str]:
    drawn: List[str] = []
    for _ in range(count):
        if not state["bag"]:
            if state["tower"]:
                state["bag"] = list(state["tower"])
                state["tower"] = []
                random.shuffle(state["bag"])
            else:
                break
        drawn.append(state["bag"].pop())
    return drawn


def _fill_factories(state: Dict) -> List[List[str]]:
    count = FACTORY_COUNT_BY_PLAYERS[len(state["turn_order"])]
    return [_draw(state, 4) for _ in range(count)]


def _market_empty(state: Dict) -> bool:
    return not any(state["factories"]) and not state["center"]


def _accepts(space: str, color: str) -> bool:
    return space == JOKER or space == color


def _free_spaces(slot: Dict, color: str) -> int:
    pattern = _strip_pattern(slot["strip"], slot["side"])
    return sum(
        1
        for index, space in enumerate(pattern)
        if slot["panes"][index] is None and _accepts(space, color)
    )


def _reachable_slots(pdata: Dict) -> List[int]:
    return [
        index
        for index, slot in enumerate(pdata["strips"])
        if not slot["removed"] and index >= pdata["glazier"]
    ]


def _leftmost_slot(pdata: Dict) -> Optional[int]:
    for index, slot in enumerate(pdata["strips"]):
        if not slot["removed"]:
            return index
    return None


def _window_has_pane(pdata: Dict, index: int) -> bool:
    return any(pane is not None for pane in pdata["windows"][index])


def _completion_points(pdata: Dict, slot_index: int) -> int:
    points = WINDOW_VALUES[slot_index]
    for other in range(slot_index + 1, SLOT_COUNT):
        if _window_has_pane(pdata, other):
            points += WINDOW_VALUES[other]
    return points


def _new_breakdown() -> Dict:
    return {
        "window_points": 0,
        "color_bonus": 0,
        "leftover_points": 0,
        "palace_bonus": 0,
        "broken_immediate": 0,
        "broken_final": 0,
        "total": 0,
    }


def _ensure_breakdown(pdata: Dict) -> Dict:
    breakdown = pdata.get("score_breakdown")
    if not isinstance(breakdown, dict):
        breakdown = _new_breakdown()
        breakdown["window_points"] = int(pdata.get("score", 0) or 0)
        pdata["score_breakdown"] = breakdown
    else:
        for key, default in _new_breakdown().items():
            if not isinstance(breakdown.get(key), int) or isinstance(breakdown.get(key), bool):
                breakdown[key] = default
    return breakdown


def _new_round_stats() -> Dict:
    return {
        "placed": 0,
        "broken": 0,
        "token": False,
        "windows": [],
        "color_bonus": 0,
        "window_points": 0,
        "resets": 0,
    }


def _ensure_round_stats(pdata: Dict) -> Dict:
    stats = pdata.get("round_stats")
    if not isinstance(stats, dict):
        stats = _new_round_stats()
        pdata["round_stats"] = stats
    else:
        for key, default in _new_round_stats().items():
            if key not in stats:
                stats[key] = copy.deepcopy(default)
    return stats


def _log(state: Dict, entry: Dict) -> None:
    entry = dict(entry)
    entry["round"] = state.get("round", 1)
    state.setdefault("log", []).append(entry)
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


def _advance_broken(state: Dict, pdata: Dict, steps: int) -> int:
    """Move the broken glass marker down and return points lost immediately."""
    lost = 0
    last = len(BROKEN_GLASS_TRACK) - 1
    for _ in range(steps):
        pdata["broken"] += 1
        if pdata["broken"] >= last:
            lost += abs(BROKEN_GLASS_TRACK[last])
            pdata["broken"] = 0
    if lost:
        pdata["score"] -= lost
        pdata["broken_lost"] = int(pdata.get("broken_lost", 0)) + lost
        _ensure_breakdown(pdata)["broken_immediate"] += lost
    return lost


def _round_color(state: Dict) -> Optional[str]:
    colors = state.get("round_colors") or []
    index = int(state.get("round", 1)) - 1
    if 0 <= index < len(colors):
        return colors[index]
    return None


def _resolve_completion(state: Dict, pdata: Dict, slot_index: int, kept_color: str) -> None:
    slot = pdata["strips"][slot_index]
    panes = [pane for pane in slot["panes"] if pane is not None]
    breakdown = _ensure_breakdown(pdata)
    stats = _ensure_round_stats(pdata)
    bonus = sum(1 for pane in panes if pane == _round_color(state))
    pdata["score"] += bonus
    breakdown["color_bonus"] += bonus
    stats["color_bonus"] += bonus

    leftover = list(panes)
    leftover.remove(kept_color)
    state["tower"].extend(leftover)
    slot["panes"] = [None] * STRIP_SPACES

    window = pdata["windows"][slot_index]
    if window[0] is None:
        window[0] = kept_color
        slot["side"] = 1 - slot["side"]
        removed = False
    else:
        window[1] = kept_color
        slot["removed"] = True
        removed = True

    points = _completion_points(pdata, slot_index)
    pdata["score"] += points
    breakdown["window_points"] += points
    stats["window_points"] += points
    stats["windows"].append(
        {
            "slot": slot_index,
            "points": points,
            "bonus": bonus,
            "kept": kept_color,
            "removed": removed,
        }
    )
    _log(
        state,
        {
            "kind": "complete",
            "player_id": pdata.get("player_id"),
            "slot": slot_index,
            "bonus": bonus,
            "points": points,
            "kept": kept_color,
            "removed": removed,
        },
    )


def _end_turn(state: Dict) -> None:
    if _market_empty(state):
        _end_round(state)
        return
    order = state["turn_order"]
    index = order.index(state["current_turn"])
    state["current_turn"] = order[(index + 1) % len(order)]


def _end_round(state: Dict) -> None:
    finished = int(state.get("round", 1))
    round_color = _round_color(state)
    if round_color is not None:
        state["tower"].append(round_color)
    summary_players = []
    for pid in state["turn_order"]:
        pdata = state["players"][pid]
        stats = _ensure_round_stats(pdata)
        summary_players.append(
            {
                "player_id": pid,
                "placed": stats["placed"],
                "broken": stats["broken"],
                "token": bool(stats["token"]),
                "resets": stats["resets"],
                "windows": copy.deepcopy(stats["windows"]),
                "color_bonus": stats["color_bonus"],
                "window_points": stats["window_points"],
                "score": pdata["score"],
            }
        )
    round_colors = state.get("round_colors", [])
    state["round_summary"] = {
        "round": finished,
        "players": summary_players,
        "next_round_color": round_colors[finished] if finished < len(round_colors) else None,
    }
    state["pending"] = None
    state["current_turn"] = None
    state["ready"] = []
    if finished >= ROUNDS:
        _final_scoring(state)
        state["phase"] = "final_review"
    else:
        state["phase"] = "round_end"


def _start_next_round(state: Dict) -> None:
    state["round"] = int(state.get("round", 1)) + 1
    state["ready"] = []
    state["center"] = []
    state["start_token_in_center"] = True
    state["round_summary"] = None
    start_player = (
        state.get("next_start_player") or state.get("start_player") or state["turn_order"][0]
    )
    state["next_start_player"] = None
    state["start_player"] = start_player
    state["current_turn"] = start_player
    for pid in state["turn_order"]:
        pdata = state["players"][pid]
        pdata["has_start_token"] = pid == start_player
        pdata["round_stats"] = _new_round_stats()
    state["factories"] = _fill_factories(state)
    state["phase"] = "drafting"
    _log(state, {"kind": "round_start", "player_id": start_player})
    if _market_empty(state):
        # No pane pieces left at all: the round cannot be played and ends at once.
        _end_round(state)


def _palace_bonus(pdata: Dict, board_side: str) -> Tuple[int, Dict]:
    if board_side == "B":
        completed = sum(
            1 for window in pdata["windows"] if window[0] is not None and window[1] is not None
        )
        counts = {color: 0 for color in COLORS}
        for window in pdata["windows"]:
            for pane in window:
                if pane in counts:
                    counts[pane] += 1
        best_color = max(COLORS, key=lambda color: counts[color]) if completed else None
        bonus = completed * counts[best_color] if best_color else 0
        return bonus, {
            "side": "B",
            "completed_windows": completed,
            "color": best_color,
            "color_count": counts[best_color] if best_color else 0,
        }
    ornaments = []
    bonus = 0
    for left, right in ORNAMENTS:
        filled = sum(
            1 for pane in pdata["windows"][left] + pdata["windows"][right] if pane is not None
        )
        points = ORNAMENT_BONUS.get(filled, 0)
        bonus += points
        ornaments.append({"windows": [left, right], "filled": filled, "points": points})
    return bonus, {"side": "A", "ornaments": ornaments}


def _final_scoring(state: Dict) -> None:
    final: Dict[str, Dict] = {}
    for pid in state["turn_order"]:
        pdata = state["players"][pid]
        breakdown = _ensure_breakdown(pdata)
        leftover = sum(
            1 for slot in pdata["strips"] for pane in slot["panes"] if pane is not None
        )
        leftover_points = leftover // 3
        broken_final = BROKEN_GLASS_TRACK[pdata["broken"]]
        palace_bonus, palace_detail = _palace_bonus(pdata, state.get("board_side", "A"))
        pdata["score"] += leftover_points + palace_bonus + broken_final
        pdata["broken_lost"] = int(pdata.get("broken_lost", 0)) + abs(broken_final)
        breakdown["leftover_points"] = leftover_points
        breakdown["palace_bonus"] = palace_bonus
        breakdown["broken_final"] = broken_final
        breakdown["total"] = pdata["score"]
        final[pid] = {
            "player_id": pid,
            "leftover_panes": leftover,
            "leftover_points": leftover_points,
            "palace_bonus": palace_bonus,
            "palace_detail": palace_detail,
            "broken_final": broken_final,
            "broken_immediate": breakdown["broken_immediate"],
            "broken_lost": pdata["broken_lost"],
            "window_points": breakdown["window_points"],
            "color_bonus": breakdown["color_bonus"],
            "total": pdata["score"],
        }
    state["final"] = final
    scores = {pid: pdata["score"] for pid, pdata in state["players"].items()}
    if scores:
        best = max(scores.values())
        candidates = [pid for pid, score in scores.items() if score == best]
        if len(candidates) > 1:
            fewest = min(state["players"][pid]["broken_lost"] for pid in candidates)
            candidates = [pid for pid in candidates if state["players"][pid]["broken_lost"] == fewest]
        state["winner"] = candidates
    else:
        state["winner"] = []


def _confirm(state: Dict, player_id: str, kind: str) -> Tuple[List[Dict], Optional[str]]:
    ready = state.setdefault("ready", [])
    if player_id not in ready:
        ready.append(player_id)
    if set(ready) >= set(state["turn_order"]):
        if kind == "next_round":
            _start_next_round(state)
        else:
            state["phase"] = "game_over"
            state["game_over"] = True
    return [], None


def _apply_take(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    pdata = state["players"][player_id]
    color = action.get("color")
    source = action.get("source")
    strip_index = action.get("strip")
    if color not in COLORS:
        return [], "invalid color"
    if (
        not isinstance(strip_index, int)
        or isinstance(strip_index, bool)
        or strip_index < -1
        or strip_index >= SLOT_COUNT
    ):
        return [], "invalid strip"

    reachable = _reachable_slots(pdata)
    placeable = [index for index in reachable if _free_spaces(pdata["strips"][index], color) > 0]
    if strip_index >= 0:
        if strip_index not in reachable:
            return [], "strip out of reach"
        if strip_index not in placeable:
            return [], "no matching space on this strip"
    elif placeable:
        return [], "must place on a reachable strip"

    source_index = None
    if source == "factory":
        source_index = action.get("source_index")
        if (
            not isinstance(source_index, int)
            or isinstance(source_index, bool)
            or source_index < 0
            or source_index >= len(state["factories"])
        ):
            return [], "factory out of range"
        if color not in state["factories"][source_index]:
            return [], "color not in factory"
    elif source == "center":
        if color not in state["center"]:
            return [], "color not in center"
    else:
        return [], "invalid source"

    token = False
    if source == "factory":
        factory = state["factories"][source_index]
        taken = factory.count(color)
        state["factories"][source_index] = []
        state["center"].extend([tile for tile in factory if tile != color])
    else:
        taken = state["center"].count(color)
        state["center"] = [tile for tile in state["center"] if tile != color]
        if state.get("start_token_in_center"):
            state["start_token_in_center"] = False
            state["next_start_player"] = player_id
            pdata["has_start_token"] = True
            token = True

    placed = 0
    if strip_index >= 0:
        slot = pdata["strips"][strip_index]
        pattern = _strip_pattern(slot["strip"], slot["side"])
        # Fill the spaces of the matching colour first and keep jokers for later.
        for jokers in (False, True):
            for index, space in enumerate(pattern):
                if placed >= taken:
                    break
                if slot["panes"][index] is not None:
                    continue
                if space == color or (jokers and space == JOKER):
                    slot["panes"][index] = color
                    placed += 1
        pdata["glazier"] = strip_index
    broken = taken - placed
    if broken:
        state["tower"].extend([color] * broken)
    lost = _advance_broken(state, pdata, broken + (1 if token else 0))

    stats = _ensure_round_stats(pdata)
    stats["placed"] += placed
    stats["broken"] += broken
    if token:
        stats["token"] = True
    _log(
        state,
        {
            "kind": "take",
            "player_id": player_id,
            "source": source,
            "source_index": source_index,
            "color": color,
            "count": taken,
            "slot": strip_index,
            "placed": placed,
            "broken": broken,
            "token": token,
            "lost": lost,
        },
    )

    if strip_index >= 0:
        slot = pdata["strips"][strip_index]
        if all(pane is not None for pane in slot["panes"]):
            options: List[str] = []
            for pane in slot["panes"]:
                if pane not in options:
                    options.append(pane)
            if state.get("board_side") == "B" and len(options) > 1:
                state["phase"] = "keep_choice"
                state["pending"] = {"player_id": player_id, "slot": strip_index, "options": options}
                return [], None
            _resolve_completion(state, pdata, strip_index, options[0])
    _end_turn(state)
    return [], None


def _apply_keep(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    pending = state.get("pending") or {}
    color = action.get("color")
    if pending.get("player_id") != player_id:
        return [], "no pending window"
    if color not in pending.get("options", []):
        return [], "invalid pane"
    state["pending"] = None
    state["phase"] = "drafting"
    _resolve_completion(state, state["players"][player_id], int(pending["slot"]), color)
    _end_turn(state)
    return [], None


def _apply_reset(state: Dict, player_id: str) -> Tuple[List[Dict], Optional[str]]:
    pdata = state["players"][player_id]
    target = _leftmost_slot(pdata)
    if target is None or target == pdata["glazier"]:
        return [], "glazier already at the leftmost strip"
    pdata["glazier"] = target
    _ensure_round_stats(pdata)["resets"] += 1
    _log(state, {"kind": "reset", "player_id": player_id, "slot": target})
    _end_turn(state)
    return [], None

# --------------------------------------------------------------------------- bot


def _bot_palace_potential(pdata: Dict, board_side: str) -> float:
    bonus, detail = _palace_bonus(pdata, board_side)
    value = float(bonus)
    if board_side == "B":
        completed = detail["completed_windows"]
        counts = {color: 0 for color in COLORS}
        for window in pdata["windows"]:
            for pane in window:
                if pane in counts:
                    counts[pane] += 1
        best = max(counts.values()) if counts else 0
        value += 0.35 * (completed + 1) * best * 0.5
    else:
        for ornament in detail["ornaments"]:
            filled = ornament["filled"]
            if filled:
                value += 0.2 * ORNAMENT_BONUS.get(min(filled + 1, 4), 0)
    return value


def _bot_state_value(state: Dict, bot_id: str) -> float:
    pdata = state["players"][bot_id]
    value = float(pdata["score"])
    round_color = _round_color(state)
    strips_left_of_glazier = any(
        not slot["removed"] for slot in pdata["strips"][: pdata["glazier"]]
    )
    for index, slot in enumerate(pdata["strips"]):
        if slot["removed"]:
            continue
        filled = sum(1 for pane in slot["panes"] if pane is not None)
        if not filled:
            continue
        potential = float(_completion_points(pdata, index))
        potential += 0.45 * sum(
            WINDOW_VALUES[other]
            for other in range(index + 1, SLOT_COUNT)
            if not _window_has_pane(pdata, other)
        )
        if round_color:
            potential += sum(1 for pane in slot["panes"] if pane == round_color)
        ratio = filled / float(STRIP_SPACES)
        value += potential * (ratio ** 1.6) * 0.85
        value += filled * 0.12
        if index > 0 and strips_left_of_glazier:
            value += 0.25 * WINDOW_VALUES[index]
    value += 0.9 * BROKEN_GLASS_TRACK[pdata["broken"]]
    value += _bot_palace_potential(pdata, state.get("board_side", "A"))
    if pdata.get("has_start_token"):
        value += 0.6
    return value


def _bot_keep_choice(state: Dict, bot_id: str) -> Dict:
    pending = state.get("pending") or {}
    pdata = state["players"][bot_id]
    best_color = None
    best_value = None
    for color in pending.get("options", []):
        on_windows = sum(1 for window in pdata["windows"] for pane in window if pane == color)
        on_strips = sum(
            1 for slot in pdata["strips"] for pane in slot["panes"] if pane == color
        )
        value = on_windows * 2.0 + on_strips * 0.4
        if best_value is None or value > best_value:
            best_color, best_value = color, value
    return {"type": "keep_pane", "color": best_color or COLORS[0]}


def _bot_candidates(state: Dict, bot_id: str) -> List[Dict]:
    pdata = state["players"][bot_id]
    reachable = _reachable_slots(pdata)
    sources: List[Tuple[str, Optional[int], List[str]]] = [
        ("factory", index, factory) for index, factory in enumerate(state["factories"]) if factory
    ]
    sources.append(("center", None, state["center"]))
    actions: List[Dict] = []
    for source, index, tiles in sources:
        for color in COLORS:
            if color not in tiles:
                continue
            placeable = [
                slot for slot in reachable if _free_spaces(pdata["strips"][slot], color) > 0
            ]
            for target in placeable or [-1]:
                action = {
                    "type": "take_panes",
                    "source": source,
                    "color": color,
                    "strip": target,
                }
                if source == "factory":
                    action["source_index"] = index
                actions.append(action)
    target = _leftmost_slot(pdata)
    if target is not None and target != pdata["glazier"]:
        actions.append({"type": "reset_glazier"})
    return actions


def _bot_action_value(state: Dict, bot_id: str, action: Dict) -> Optional[float]:
    simulated = copy.deepcopy(state)
    random_state = random.getstate()
    error = None
    try:
        _, error = AzulSintraGame.apply_action(simulated, bot_id, action)
        if not error and simulated.get("phase") == "keep_choice":
            AzulSintraGame.apply_action(simulated, bot_id, _bot_keep_choice(simulated, bot_id))
    finally:
        # Refilling the bag can shuffle during a simulated round end.  Bot
        # deliberation must not change the real game's random stream.
        random.setstate(random_state)
    if error:
        return None
    value = _bot_state_value(simulated, bot_id)
    if action.get("type") == "reset_glazier":
        value -= 0.3
    return value


class AzulSintraGame:
    game_id = "azul_sintra"
    SERVER_HOOKS = GameServerHooks(notify_confirmed_end=True)
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not players:
            raise ValueError("no players")
        if len(players) < AzulSintraGame.min_players or len(players) > AzulSintraGame.max_players:
            raise ValueError("invalid player count")
        board_side = "B" if (config or {}).get("board_side") == "B" else "A"
        round_colors = list(COLORS)
        random.shuffle(round_colors)
        bag = _build_bag()
        for color in round_colors:
            bag.remove(color)
        round_colors.insert(0, bag.pop())
        state: Dict = {
            "bag": bag,
            "tower": [],
            "factories": [],
            "center": [],
            "start_token_in_center": True,
            "round": 1,
            "round_colors": round_colors,
            "phase": "drafting",
            "current_turn": players[0]["player_id"],
            "start_player": players[0]["player_id"],
            "next_start_player": None,
            "turn_order": [player["player_id"] for player in players],
            "board_side": board_side,
            "config": {"board_side": board_side},
            "player_meta": {player["player_id"]: player for player in players},
            "players": {},
            "pending": None,
            "ready": [],
            "round_summary": None,
            "final": None,
            "winner": [],
            "game_over": False,
            "log": [],
        }
        for player in players:
            pid = player["player_id"]
            order = list(range(len(STRIPS)))
            random.shuffle(order)
            strips = []
            for strip_index in order:
                sides = STRIPS[strip_index]
                side = random.randint(0, 1)
                if JOKER in sides[side]:
                    # The joker side never starts face up (official setup).
                    side = 1 - side
                strips.append(
                    {
                        "strip": strip_index,
                        "side": side,
                        "panes": [None] * STRIP_SPACES,
                        "removed": False,
                    }
                )
            state["players"][pid] = {
                "player_id": pid,
                "score": 0,
                "score_breakdown": _new_breakdown(),
                "strips": strips,
                "glazier": 0,
                "windows": [[None, None] for _ in range(SLOT_COUNT)],
                "broken": 0,
                "broken_lost": 0,
                "has_start_token": pid == players[0]["player_id"],
                "round_stats": _new_round_stats(),
            }
        state["factories"] = _fill_factories(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state.get("players", {}):
            return []
        phase = state.get("phase")
        if phase == "round_end":
            return [] if player_id in state.get("ready", []) else ["next_round"]
        if phase == "final_review":
            return [] if player_id in state.get("ready", []) else ["confirm_end"]
        if state.get("game_over") or phase not in ("drafting", "keep_choice"):
            return []
        if player_id != state.get("current_turn"):
            return []
        if phase == "keep_choice":
            return ["keep_pane"]
        actions = ["take_panes"]
        pdata = state["players"][player_id]
        target = _leftmost_slot(pdata)
        if target is not None and target != pdata["glazier"]:
            actions.append("reset_glazier")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict):
            return [], "invalid action"
        if player_id not in state.get("players", {}):
            return [], "unknown player"
        kind = action.get("type")
        phase = state.get("phase")
        if phase == "round_end":
            if kind != "next_round":
                return [], "invalid action"
            return _confirm(state, player_id, "next_round")
        if phase == "final_review":
            if kind != "confirm_end":
                return [], "invalid action"
            return _confirm(state, player_id, "confirm_end")
        if state.get("game_over") or phase not in ("drafting", "keep_choice"):
            return [], "game over"
        if player_id != state.get("current_turn"):
            return [], "not your turn"
        if phase == "keep_choice":
            if kind != "keep_pane":
                return [], "invalid action"
            return _apply_keep(state, player_id, action)
        if kind == "take_panes":
            return _apply_take(state, player_id, action)
        if kind == "reset_glazier":
            return _apply_reset(state, player_id)
        return [], "invalid action"

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        players_view = []
        for pid in state["turn_order"]:
            pdata = state["players"][pid]
            meta = state["player_meta"].get(pid, {})
            strips = []
            for slot in pdata["strips"]:
                strips.append(
                    {
                        "strip": slot["strip"],
                        "side": slot["side"],
                        "pattern": _strip_pattern(slot["strip"], slot["side"]),
                        "reverse": _strip_pattern(slot["strip"], 1 - slot["side"]),
                        "panes": list(slot["panes"]),
                        "removed": bool(slot["removed"]),
                    }
                )
            breakdown = copy.deepcopy(_ensure_breakdown(pdata))
            breakdown["total"] = pdata["score"]
            players_view.append(
                {
                    "player_id": pid,
                    "name": meta.get("name"),
                    "seat": meta.get("seat"),
                    "is_bot": meta.get("is_bot"),
                    "score": pdata["score"],
                    "score_breakdown": breakdown,
                    "strips": strips,
                    "glazier": pdata["glazier"],
                    "windows": copy.deepcopy(pdata["windows"]),
                    "broken": pdata["broken"],
                    "broken_penalty": BROKEN_GLASS_TRACK[pdata["broken"]],
                    "broken_lost": int(pdata.get("broken_lost", 0)),
                    "has_start_token": bool(pdata.get("has_start_token")),
                    "round_stats": copy.deepcopy(_ensure_round_stats(pdata)),
                    "ready": pid in state.get("ready", []),
                }
            )
        pending = state.get("pending")
        return {
            "you": viewer_id,
            "phase": state.get("phase"),
            "round": state.get("round"),
            "rounds": ROUNDS,
            "current_turn": state.get("current_turn"),
            "start_player": state.get("start_player"),
            "board_side": state.get("board_side", "A"),
            "colors": COLORS,
            "round_color": _round_color(state),
            "round_colors": list(state.get("round_colors", [])),
            "factories": copy.deepcopy(state.get("factories", [])),
            "center": list(state.get("center", [])),
            "center_token": bool(state.get("start_token_in_center")),
            "bag_count": len(state.get("bag", [])),
            "tower_count": len(state.get("tower", [])),
            "window_values": WINDOW_VALUES,
            "broken_track": BROKEN_GLASS_TRACK,
            "players": players_view,
            "pending": copy.deepcopy(pending) if pending else None,
            "ready": list(state.get("ready", [])),
            "round_summary": copy.deepcopy(state.get("round_summary")),
            "final": copy.deepcopy(state.get("final")),
            "log": copy.deepcopy(state.get("log", [])[-40:]),
            "legal_actions": AzulSintraGame.get_legal_actions(state, viewer_id),
            "game_over": bool(state.get("game_over")),
            "winner": list(state.get("winner", [])),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = AzulSintraGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        if "next_round" in legal:
            return {"type": "next_round"}
        if "confirm_end" in legal:
            return {"type": "confirm_end"}
        if "keep_pane" in legal:
            return _bot_keep_choice(state, bot_id)
        best_action: Optional[Dict] = None
        best_value: Optional[float] = None
        for action in _bot_candidates(state, bot_id):
            value = _bot_action_value(state, bot_id, action)
            if value is None:
                continue
            if best_value is None or value > best_value:
                best_action, best_value = action, value
        return best_action

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return state

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return payload

ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "type": "object",
            "properties": {
                "type": {"const": "take_panes"},
                "source": {"enum": ["factory", "center"]},
                "source_index": {"type": "integer", "minimum": 0},
                "color": {"enum": COLORS},
                "strip": {"type": "integer", "minimum": -1, "maximum": SLOT_COUNT - 1},
            },
            "required": ["type", "source", "color", "strip"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "reset_glazier"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {
                "type": {"const": "keep_pane"},
                "color": {"enum": COLORS},
            },
            "required": ["type", "color"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "next_round"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "type": "object",
            "properties": {"type": {"const": "confirm_end"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"board_side": {"enum": ["A", "B"]}},
    "additionalProperties": False,
}
