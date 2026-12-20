"""Cat Palette (猫咪调色盘) — reconstructed ruleset.

The public summary of the Modian crowdfunding edition gives the mechanism
skeleton: draft a puzzle piece from the cat figurine's front row, attach it to
a personal canvas, mix colours by placing paint markers on junctions, complete
cat pictures, cover rain-tiger icons for chance cards, collect cat photos as
wild patches and earn trophies for finishing first.

Everything the summary leaves open (canvas layout, piece set, mixing table,
paint values, card list, trophy values, control numbers) is reconstructed here
and documented in designs/task232.md.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


DATA = json.loads((Path(__file__).parent / "assets/cat_palette/data.json").read_text(encoding="utf-8"))

COLORS = {entry["id"]: entry for entry in DATA["colors"]}
COLOR_IDS = list(COLORS)
PAINTS = {entry["id"]: entry for entry in DATA["paints"]}
PAINT_IDS = list(PAINTS)
SHAPES = {name: [tuple(cell) for cell in cells] for name, cells in DATA["shapes"].items()}
CANVAS_SIZE = int(DATA["canvas"]["size"])
FRAMES = [{"id": frame["id"], "cells": [tuple(cell) for cell in frame["cells"]]} for frame in DATA["canvas"]["frames"]]
ICONS = {tuple(entry["cell"]): entry["color"] for entry in DATA["canvas"]["icons"]}
CONTROL = {tuple(entry["cell"]): int(entry["value"]) for entry in DATA["canvas"]["control"]}
CARDS = {entry["id"]: entry for entry in DATA["cards"]}
TROPHY_POINTS = [int(value) for value in DATA["trophies"]]
SET_BONUS = int(DATA["set_bonus"])
PHOTO_COST = int(DATA["photo_cost"])
HAND_LIMIT = int(DATA["hand_limit"])
SUPPLY = {mode: dict(values) for mode, values in DATA["supply"].items()}
MIXING = {tuple(sorted(key.split("+"))): value for key, value in DATA["mixing"].items()}
NEIGHBOURS = ((1, 0), (-1, 0), (0, 1), (0, -1))
FRONT_SLOTS = 3
BACK_SLOTS = 3
LOG_LIMIT = 40

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "mode": {"enum": ["basic", "advanced"]},
        "seed": {"type": ["integer", "null"]},
    },
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["place", "place_photo", "play_card", "pass", "confirm_end"]},
        "step": {"type": "integer"},
        "slot": {"type": "integer", "minimum": 0, "maximum": FRONT_SLOTS - 1},
        "row": {"type": "integer", "minimum": 0, "maximum": CANVAS_SIZE - 1},
        "col": {"type": "integer", "minimum": 0, "maximum": CANVAS_SIZE - 1},
        "rotation": {"type": "integer", "minimum": 0, "maximum": 3},
        "flip": {"type": "boolean"},
        "color": {"enum": COLOR_IDS},
        "card": {"type": "string"},
        "arg": {"enum": sorted(set(COLOR_IDS + PAINT_IDS))},
        "target": {"type": "string"},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


def _key(cell) -> str:
    return f"{cell[0]},{cell[1]}"


def _normalize(cells):
    min_row = min(row for row, _ in cells)
    min_col = min(col for _, col in cells)
    return tuple(sorted((row - min_row, col - min_col) for row, col in cells))


def _transform(cells, rotation: int = 0, flip: bool = False):
    result = [(row, -col) for row, col in cells] if flip else [(row, col) for row, col in cells]
    for _ in range(rotation % 4):
        result = [(col, -row) for row, col in result]
    return _normalize(result)


def shape_cells(shape: str, rotation: int = 0, flip: bool = False):
    return _transform(SHAPES[shape], rotation, flip)


def all_orientations(shape: str):
    seen, out = set(), []
    for flip in (False, True):
        for rotation in range(4):
            cells = shape_cells(shape, rotation, flip)
            if cells not in seen:
                seen.add(cells)
                out.append((rotation, flip, cells))
    return out


def placement_cells(shape: str, row: int, col: int, rotation: int = 0, flip: bool = False):
    return [(row + dr, col + dc) for dr, dc in shape_cells(shape, rotation, flip)]


def _in_bounds(cell) -> bool:
    return 0 <= cell[0] < CANVAS_SIZE and 0 <= cell[1] < CANVAS_SIZE


def mix_paint(color_a: str, color_b: str) -> Optional[str]:
    if color_a == color_b:
        return None
    return MIXING.get(tuple(sorted((color_a, color_b))))


def _touching(player: Dict, cells) -> Dict[str, List]:
    """Map each neighbouring piece uid to the cell pairs it shares with ``cells``."""
    touches: Dict[str, List] = {}
    for row, col in cells:
        for dr, dc in NEIGHBOURS:
            neighbour = (row + dr, col + dc)
            uid = player["canvas"].get(_key(neighbour))
            if uid is None:
                continue
            touches.setdefault(uid, []).append(((row, col), neighbour))
    return touches


def required_paints(player: Dict, color: str, cells):
    """Paint markers a placement needs (one per touching piece sharing >= 2 edges)."""
    needs: Dict[str, int] = {}
    junctions = []
    for uid, pairs in sorted(_touching(player, cells).items()):
        paint = mix_paint(color, player["pieces"][uid]["color"])
        if paint is None or len(pairs) < 2:
            continue
        needs[paint] = needs.get(paint, 0) + 1
        ordered = sorted(pairs)
        junctions.append({
            "uid": uid,
            "paint": paint,
            "a": list(ordered[0][0]),
            "b": list(ordered[0][1]),
            "edges": len(pairs),
        })
    return needs, junctions


def can_place(state: Dict, player_id: str, color: str, cells) -> bool:
    player = state["players"][player_id]
    if not cells or any(not _in_bounds(cell) or _key(cell) in player["canvas"] for cell in cells):
        return False
    needs, _ = required_paints(player, color, cells)
    return all(state["paint_supply"].get(paint, 0) >= count for paint, count in needs.items())


def legal_placements(state: Dict, player_id: str, slot: int, color_override: Optional[str] = None):
    if slot < 0 or slot >= len(state["front"]):
        return []
    piece = state["front"][slot]
    color = color_override or piece["color"]
    out, seen = [], set()
    for rotation, flip, norm in all_orientations(piece["shape"]):
        for row in range(CANVAS_SIZE):
            for col in range(CANVAS_SIZE):
                cells = tuple((row + dr, col + dc) for dr, dc in norm)
                if cells in seen:
                    continue
                if can_place(state, player_id, color, cells):
                    seen.add(cells)
                    out.append({"slot": slot, "row": row, "col": col, "rotation": rotation, "flip": flip, "cells": cells})
    return out


def photo_placements(state: Dict, player_id: str):
    player = state["players"][player_id]
    out = []
    for row in range(CANVAS_SIZE):
        for col in range(CANVAS_SIZE):
            cell = (row, col)
            if _key(cell) in player["canvas"]:
                continue
            colors = [color for color in COLOR_IDS if can_place(state, player_id, color, [cell])]
            if colors:
                out.append({"row": row, "col": col, "colors": colors})
    return out


def completed_frames(player: Dict) -> List[str]:
    return [frame["id"] for frame in FRAMES if all(_key(cell) in player["canvas"] for cell in frame["cells"])]


def score_breakdown(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    paints = {paint: player["paints"].get(paint, 0) for paint in PAINT_IDS}
    paint_points = sum(PAINTS[paint]["points"] * count for paint, count in paints.items())
    distinct = sum(1 for count in paints.values() if count > 0)
    set_bonus = SET_BONUS if distinct == len(PAINT_IDS) else 0
    cats = len(completed_frames(player))
    trophy = TROPHY_POINTS[player["trophy"] - 1] if player["trophy"] else 0
    control = sum(value for cell, value in CONTROL.items() if _key(cell) not in player["canvas"])
    return {
        "paints": paints,
        "paint_points": paint_points,
        "distinct_paints": distinct,
        "set_bonus": set_bonus,
        "cats": cats,
        "cat_points": cats,
        "trophy": trophy,
        "control": control,
        "total": paint_points + set_bonus + cats + trophy - control,
        "paint_count": sum(paints.values()),
        "covered": len(player["canvas"]),
    }


def _build_piece_deck(rng) -> List[Dict]:
    deck = []
    uid = 0
    for color in COLOR_IDS:
        for shape, count in DATA["deck_recipe"].items():
            for _ in range(count):
                deck.append({"uid": f"p{uid}", "color": color, "shape": shape})
                uid += 1
    rng.shuffle(deck)
    return deck


def _build_card_deck(rng) -> List[Dict]:
    deck = []
    for card in DATA["cards"]:
        for index in range(card["count"]):
            deck.append({"uid": f"{card['id']}-{index + 1}", "id": card["id"]})
    rng.shuffle(deck)
    return deck


def _log(state: Dict, entry: Dict) -> None:
    entry.setdefault("turn", state["turn"])
    state["log"].append(entry)
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


def _gain_paint(state: Dict, player_id: str, paint: str) -> None:
    player = state["players"][player_id]
    player["paints"][paint] = player["paints"].get(paint, 0) + 1
    if state["mode"] == "advanced":
        if paint not in player["photo_types"]:
            player["photo_types"].append(paint)
        if len(player["photo_types"]) >= PHOTO_COST:
            player["photo_types"] = []
            player["photos"] += 1
            _log(state, {"player_id": player_id, "kind": "photo", "text": "earned a cat photo"})
    else:
        player["photo_progress"] += 1
        if player["photo_progress"] >= PHOTO_COST:
            player["photo_progress"] -= PHOTO_COST
            player["photos"] += 1
            _log(state, {"player_id": player_id, "kind": "photo", "text": "earned a cat photo"})


def _draw_cards(state: Dict, player_id: str, count: int, rng) -> int:
    player = state["players"][player_id]
    drawn = 0
    for _ in range(count):
        if len(player["cards"]) >= HAND_LIMIT:
            break
        if not state["card_deck"]:
            if not state["card_discard"]:
                break
            state["card_deck"] = list(state["card_discard"])
            state["card_discard"] = []
            rng.shuffle(state["card_deck"])
        player["cards"].append(state["card_deck"].pop())
        drawn += 1
    return drawn


def _candidate_colors(state: Dict, player_id: str, piece_color: str) -> List[str]:
    player = state["players"][player_id]
    if player["recolor"]:
        return [player["recolor"]]
    colors = [piece_color]
    if not player["card_played"] and any(card["id"] == "recolor" for card in player["cards"]):
        colors.extend(color for color in COLOR_IDS if color != piece_color)
    return colors


def _has_front_placement(state: Dict, player_id: str) -> bool:
    for slot in range(len(state["front"])):
        piece = state["front"][slot]
        for color in _candidate_colors(state, player_id, piece["color"]):
            if legal_placements(state, player_id, slot, color):
                return True
    return False


def _refill_rows(state: Dict) -> None:
    while len(state["front"]) < FRONT_SLOTS and state["back"]:
        state["front"].append(state["back"].pop(0))
    while len(state["back"]) < BACK_SLOTS and state["deck"]:
        state["back"].append(state["deck"].pop())


def _check_finish(state: Dict, player_id: str) -> None:
    player = state["players"][player_id]
    if player["finished"] or len(player["canvas"]) < CANVAS_SIZE * CANVAS_SIZE:
        return
    player["finished"] = True
    if len(state["trophies"]) < len(TROPHY_POINTS):
        state["trophies"].append(player_id)
        player["trophy"] = len(state["trophies"])
        _log(state, {"player_id": player_id, "kind": "trophy", "text": f"finished the canvas, trophy {player['trophy']}"})
    else:
        _log(state, {"player_id": player_id, "kind": "finish", "text": "finished the canvas"})


def _end_game(state: Dict, reason: str) -> None:
    if state["stage"] != "playing":
        return
    state["stage"] = "final_review"
    state["end_reason"] = reason
    state["ready"] = []
    state["summary"] = {pid: score_breakdown(state, pid) for pid in state["order"]}
    best = max((row["total"], row["paint_count"], row["cats"]) for row in state["summary"].values())
    state["winners"] = [
        pid for pid, row in state["summary"].items()
        if (row["total"], row["paint_count"], row["cats"]) == best
    ]
    _log(state, {"player_id": None, "kind": "end", "text": f"game over ({reason})"})


def _advance_turn(state: Dict) -> None:
    order = state["order"]
    count = len(order)
    for offset in range(1, count + 1):
        index = (state["current_index"] + offset) % count
        player_id = order[index]
        if state["players"][player_id]["finished"]:
            continue
        state["current_index"] = index
        player = state["players"][player_id]
        player["card_played"] = False
        player["recolor"] = None
        if not _has_front_placement(state, player_id) and player["photos"] == 0 and not player["cards"]:
            _end_game(state, "no_placement")
        return
    _end_game(state, "all_finished")


def _commit_piece(state: Dict, player_id: str, piece: Dict, cells, rng) -> Dict:
    player = state["players"][player_id]
    _, junctions = required_paints(player, piece["color"], cells)
    frames_before = set(completed_frames(player))
    player["pieces"][piece["uid"]] = {
        "color": piece["color"],
        "shape": piece["shape"],
        "cells": [list(cell) for cell in cells],
    }
    for cell in cells:
        player["canvas"][_key(cell)] = piece["uid"]
    gained = []
    for junction in junctions:
        paint = junction["paint"]
        state["paint_supply"][paint] -= 1
        _gain_paint(state, player_id, paint)
        gained.append(paint)
        player["junctions"].append({
            "a": junction["a"],
            "b": junction["b"],
            "paint": paint,
            "edges": junction["edges"],
            "pieces": [piece["uid"], junction["uid"]],
        })
    icons = [list(cell) for cell in cells if ICONS.get(cell) == piece["color"]]
    drawn = _draw_cards(state, player_id, len(icons), rng) if icons else 0
    new_frames = sorted(set(completed_frames(player)) - frames_before)
    state["turn"] += 1
    _check_finish(state, player_id)
    _log(state, {
        "player_id": player_id,
        "kind": "place",
        "shape": piece["shape"],
        "color": piece["color"],
        "cells": [list(cell) for cell in cells],
        "paints": gained,
        "icons": icons,
        "cards": drawn,
        "frames": new_frames,
        "text": f"placed {piece['shape']} ({piece['color']})",
    })
    return {"paints": gained, "icons": icons, "cards": drawn, "frames": new_frames}


def _card_options(state: Dict, player_id: str, card: Dict) -> List[Dict]:
    """Legal ``arg`` / ``target`` choices for a card, empty when unplayable."""
    card_id = card["id"]
    if card_id in ("refresh", "inspire", "patch"):
        return [{}]
    if card_id == "recolor":
        return [{"arg": color} for color in COLOR_IDS]
    if card_id == "brush":
        return [{"arg": paint} for paint in PAINT_IDS if state["paint_supply"].get(paint, 0) > 0]
    if card_id == "jealousy":
        totals = {
            other: sum(state["players"][other]["paints"].values())
            for other in state["order"] if other != player_id
        }
        best = max(totals.values(), default=0)
        if best <= 0:
            return []
        out = []
        for other, total in totals.items():
            if total != best:
                continue
            for paint in PAINT_IDS:
                if state["players"][other]["paints"].get(paint, 0) > 0:
                    out.append({"target": other, "arg": paint})
        return out
    return []


def _apply_card(state: Dict, player_id: str, action: Dict, rng) -> Optional[str]:
    player = state["players"][player_id]
    if player["card_played"]:
        return "Only one chance card per turn"
    card = next((entry for entry in player["cards"] if entry["uid"] == action.get("card")), None)
    if card is None:
        return "Card not in hand"
    chosen = {"arg": action.get("arg"), "target": action.get("target")}
    chosen = {key: value for key, value in chosen.items() if value is not None}
    if chosen not in _card_options(state, player_id, card):
        return "That card cannot be played that way"
    card_id = card["id"]
    if card_id == "refresh":
        state["front"] = []
        _refill_rows(state)
    elif card_id == "recolor":
        player["recolor"] = chosen["arg"]
    elif card_id == "brush":
        state["paint_supply"][chosen["arg"]] -= 1
        _gain_paint(state, player_id, chosen["arg"])
    elif card_id == "jealousy":
        target, paint = chosen["target"], chosen["arg"]
        state["players"][target]["paints"][paint] -= 1
        _gain_paint(state, player_id, paint)
    elif card_id == "inspire":
        _draw_cards(state, player_id, 2, rng)
    elif card_id == "patch":
        player["photos"] += 1
    player["cards"] = [entry for entry in player["cards"] if entry["uid"] != card["uid"]]
    state["card_discard"].append(card)
    player["card_played"] = True
    _log(state, {"player_id": player_id, "kind": "card", "card": card_id, "text": f"played {card_id}"})
    return None


def _evaluate_placement(state: Dict, player_id: str, color: str, cells) -> float:
    player = state["players"][player_id]
    _, junctions = required_paints(player, color, cells)
    value = 0.0
    for junction in junctions:
        paint = junction["paint"]
        value += PAINTS[paint]["points"]
        if player["paints"].get(paint, 0) == 0:
            value += 0.8
        if state["mode"] == "advanced":
            value += 2.5 if paint not in player["photo_types"] and len(player["photo_types"]) + 1 >= PHOTO_COST else 0.5
        else:
            value += 0.6 if player["photo_progress"] + 1 >= PHOTO_COST else 0.3
    value += 3.0 * sum(1 for cell in cells if ICONS.get(cell) == color)
    cell_set = set(cells)
    done = set(completed_frames(player))
    for frame in FRAMES:
        newly = sum(1 for cell in frame["cells"] if cell in cell_set)
        covered = sum(1 for cell in frame["cells"] if _key(cell) in player["canvas"]) + newly
        if covered == len(frame["cells"]) and frame["id"] not in done:
            value += 1.5
        else:
            value += 0.15 * newly
    for cell in cells:
        value += 0.7 * CONTROL.get(cell, 0)
    occupied = set(player["canvas"]) | {_key(cell) for cell in cells}
    for row, col in cells:
        for dr, dc in NEIGHBOURS:
            neighbour = (row + dr, col + dc)
            if not _in_bounds(neighbour) or _key(neighbour) in occupied:
                continue
            free = sum(
                1 for ddr, ddc in NEIGHBOURS
                if _in_bounds((neighbour[0] + ddr, neighbour[1] + ddc))
                and _key((neighbour[0] + ddr, neighbour[1] + ddc)) not in occupied
            )
            if free == 0:
                value -= 1.2
    for uid, pairs in _touching(player, cells).items():
        paint = mix_paint(color, player["pieces"][uid]["color"])
        value += (0.12 if paint else 0.04) * len(pairs)
        if paint and len(pairs) < 2:
            value += 0.1
    return value + 0.02 * len(cells)


def _best_placement(state: Dict, player_id: str, color_override: Optional[str] = None):
    best = None
    for slot in range(len(state["front"])):
        piece = state["front"][slot]
        color = color_override or state["players"][player_id]["recolor"] or piece["color"]
        for placement in legal_placements(state, player_id, slot, color):
            value = _evaluate_placement(state, player_id, color, placement["cells"])
            if best is None or value > best[0]:
                best = (value, placement)
    return best


def _bot_card(state: Dict, player_id: str, baseline: float):
    player = state["players"][player_id]
    empty = CANVAS_SIZE * CANVAS_SIZE - len(player["canvas"])
    candidates = []
    for card in player["cards"]:
        options = _card_options(state, player_id, card)
        if not options:
            continue
        card_id = card["id"]
        gain = 0.0
        option = options[0]
        if card_id == "jealousy":
            option = max(options, key=lambda opt: PAINTS[opt["arg"]]["points"] + (0.8 if not player["paints"].get(opt["arg"], 0) else 0))
            gain = PAINTS[option["arg"]]["points"] + 1.0
        elif card_id == "brush":
            option = max(options, key=lambda opt: PAINTS[opt["arg"]]["points"] + (0.8 if not player["paints"].get(opt["arg"], 0) else 0))
            gain = PAINTS[option["arg"]]["points"] + 0.4
        elif card_id == "patch":
            gain = 1.6 if player["photos"] == 0 and empty >= 6 else 0.0
        elif card_id == "inspire":
            gain = 1.2 if len(player["cards"]) <= 2 else 0.0
        elif card_id == "refresh":
            gain = 1.0 if baseline < 0.5 and len(state["deck"]) >= FRONT_SLOTS else 0.0
        elif card_id == "recolor":
            best_gain, best_option = 0.0, None
            for option in options:
                trial = _best_placement(state, player_id, option["arg"])
                if trial and trial[0] - baseline > best_gain:
                    best_gain, best_option = trial[0] - baseline, option
            if best_option is not None and best_gain > 1.5:
                gain, option = best_gain, best_option
        if gain > 0.9:
            candidates.append((gain, {"type": "play_card", "card": card["uid"], **option}))
    return max(candidates, key=lambda item: item[0])[1] if candidates else None


def _bot_photo(state: Dict, player_id: str, must_place: bool):
    best = None
    for cell in photo_placements(state, player_id):
        for color in cell["colors"]:
            value = _evaluate_placement(state, player_id, color, [(cell["row"], cell["col"])])
            if best is None or value > best[0]:
                best = (value, {"type": "place_photo", "row": cell["row"], "col": cell["col"], "color": color})
    if best is None or (not must_place and best[0] < 2.0):
        return None
    return best[1]


class CatPaletteGame:
    game_id = "cat_palette"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 4
    supported_player_counts = [2, 3, 4]

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Invalid Cat Palette configuration")
        if not 2 <= len(players) <= 4:
            raise ValueError("Cat Palette needs 2–4 players")
        player_ids = [player["player_id"] for player in players]
        if len(set(player_ids)) != len(player_ids):
            raise ValueError("Players must be distinct")
        mode = config.get("mode", "basic")
        seed = config.get("seed")
        rng = random.Random(seed) if seed is not None else random.Random()
        deck = _build_piece_deck(rng)
        front = [deck.pop() for _ in range(FRONT_SLOTS)]
        back = [deck.pop() for _ in range(BACK_SLOTS)]
        order = list(player_ids)
        rng.shuffle(order)
        state = {
            "game_id": "cat_palette",
            "config": {"mode": mode},
            "seed": seed,
            "mode": mode,
            "player_meta": copy.deepcopy(players),
            "order": order,
            "current_index": 0,
            "step": 0,
            "turn": 0,
            "stage": "playing",
            "front": front,
            "back": back,
            "deck": deck,
            "paint_supply": dict(SUPPLY[mode]),
            "card_deck": _build_card_deck(rng),
            "card_discard": [],
            "players": {
                player_id: {
                    "canvas": {},
                    "pieces": {},
                    "paints": {paint: 0 for paint in PAINT_IDS},
                    "photo_progress": 0,
                    "photo_types": [],
                    "photos": 0,
                    "cards": [],
                    "card_played": False,
                    "recolor": None,
                    "finished": False,
                    "trophy": None,
                    "junctions": [],
                    "photo_serial": 0,
                }
                for player_id in player_ids
            },
            "trophies": [],
            "log": [],
            "ready": [],
            "summary": None,
            "winners": [],
            "end_reason": None,
            "game_over": False,
        }
        for player_id in player_ids:
            _draw_cards(state, player_id, 1, rng)
        first = state["players"][order[0]]
        if not _has_front_placement(state, order[0]) and first["photos"] == 0 and not first["cards"]:
            _end_game(state, "no_placement")
        return state

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        if state["stage"] != "playing":
            return None
        return state["order"][state["current_index"]]

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["stage"] == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if state["stage"] != "playing" or CatPaletteGame.active_player(state) != player_id:
            return []
        player = state["players"][player_id]
        actions = []
        has_place = _has_front_placement(state, player_id)
        if has_place:
            actions.append("place")
        if player["photos"] > 0 and photo_placements(state, player_id):
            actions.append("place_photo")
        if not player["card_played"] and any(_card_options(state, player_id, card) for card in player["cards"]):
            actions.append("play_card")
        if not has_place:
            actions.append("pass")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng=None):
        rng = rng or random
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in CatPaletteGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        required, allowed = {"type", "step"}, {"type", "step"}
        if kind == "place":
            required |= {"slot", "row", "col", "rotation", "flip"}
            allowed |= {"slot", "row", "col", "rotation", "flip"}
        elif kind == "place_photo":
            required |= {"row", "col", "color"}
            allowed |= {"row", "col", "color"}
        elif kind == "play_card":
            required |= {"card"}
            allowed |= {"card", "arg", "target"}
        if not required.issubset(action) or set(action) - allowed:
            return [], "Invalid action fields"
        if kind == "place":
            slot = action["slot"]
            if slot >= len(state["front"]):
                return [], "Choose a piece from the front row"
            piece = state["front"][slot]
            player = state["players"][player_id]
            color = player["recolor"] or piece["color"]
            cells = placement_cells(piece["shape"], action["row"], action["col"], action["rotation"], action["flip"])
            if not can_place(state, player_id, color, cells):
                return [], "That placement is not legal"
            _commit_piece(state, player_id, {"uid": piece["uid"], "color": color, "shape": piece["shape"]}, cells, rng)
            state["front"].pop(slot)
            _refill_rows(state)
            _advance_turn(state)
        elif kind == "place_photo":
            player = state["players"][player_id]
            cell = (action["row"], action["col"])
            if not can_place(state, player_id, action["color"], [cell]):
                return [], "That photo cannot be placed there"
            player["photos"] -= 1
            player["photo_serial"] += 1
            _commit_piece(
                state, player_id,
                {"uid": f"photo-{player_id}-{player['photo_serial']}", "color": action["color"], "shape": "P1"},
                [cell], rng,
            )
            if player["finished"] or not _has_front_placement(state, player_id):
                _advance_turn(state)
        elif kind == "play_card":
            error = _apply_card(state, player_id, action, rng)
            if error:
                return [], error
        elif kind == "pass":
            _log(state, {"player_id": player_id, "kind": "pass", "text": "cannot place any piece"})
            _end_game(state, "no_placement")
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                state["stage"] = "game_over"
                state["game_over"] = True
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        active = CatPaletteGame.active_player(state)
        view = {
            "game_id": state["game_id"],
            "stage": state["stage"],
            "step": state["step"],
            "mode": state["mode"],
            "turn": state["turn"],
            "you": viewer_id,
            "active_player": active,
            "current_index": state["current_index"],
            "order": list(state["order"]),
            "legal_actions": CatPaletteGame.get_legal_actions(state, viewer_id),
            "front": copy.deepcopy(state["front"]),
            "back": copy.deepcopy(state["back"]),
            "deck_count": len(state["deck"]),
            "paint_supply": dict(state["paint_supply"]),
            "card_deck_count": len(state["card_deck"]),
            "card_discard_count": len(state["card_discard"]),
            "trophies": list(state["trophies"]),
            "ready": list(state["ready"]),
            "summary": copy.deepcopy(state["summary"]),
            "winners": list(state["winners"]),
            "game_over": state["game_over"],
            "end_reason": state["end_reason"],
            "log": copy.deepcopy(state["log"]),
            "players": [],
            "static": {
                "colors": copy.deepcopy(DATA["colors"]),
                "paints": copy.deepcopy(DATA["paints"]),
                "mixing": [{"a": pair[0], "b": pair[1], "paint": paint} for pair, paint in sorted(MIXING.items())],
                "shapes": copy.deepcopy(DATA["shapes"]),
                "canvas": copy.deepcopy(DATA["canvas"]),
                "cards": copy.deepcopy(DATA["cards"]),
                "trophies": list(TROPHY_POINTS),
                "set_bonus": SET_BONUS,
                "photo_cost": PHOTO_COST,
                "hand_limit": HAND_LIMIT,
            },
        }
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            row = {
                **copy.deepcopy(meta),
                "canvas": copy.deepcopy(player["canvas"]),
                "pieces": copy.deepcopy(player["pieces"]),
                "paints": dict(player["paints"]),
                "photos": player["photos"],
                "photo_progress": player["photo_progress"],
                "photo_types": list(player["photo_types"]),
                "card_count": len(player["cards"]),
                "card_played": player["card_played"],
                "recolor": player["recolor"],
                "finished": player["finished"],
                "trophy": player["trophy"],
                "junctions": copy.deepcopy(player["junctions"]),
                "score": score_breakdown(state, player_id),
                "ready": player_id in state["ready"],
                "active": player_id == active,
            }
            if player_id == viewer_id:
                row["cards"] = copy.deepcopy(player["cards"])
                if active == viewer_id:
                    row["slot_legal"] = [
                        bool(legal_placements(state, player_id, slot, player["recolor"] or state["front"][slot]["color"]))
                        for slot in range(len(state["front"]))
                    ]
                    row["photo_cells"] = photo_placements(state, player_id)
                    row["card_options"] = {
                        card["uid"]: _card_options(state, player_id, card) for card in player["cards"]
                    }
                else:
                    row["slot_legal"] = []
                    row["photo_cells"] = []
                    row["card_options"] = {}
            view["players"].append(row)
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = CatPaletteGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        step = state["step"]
        if "confirm_end" in legal:
            return {"type": "confirm_end", "step": step}
        best = _best_placement(state, bot_id) if "place" in legal else None
        if "play_card" in legal:
            card_action = _bot_card(state, bot_id, best[0] if best else -5.0)
            if card_action:
                return {**card_action, "step": step}
        if "place_photo" in legal:
            photo_action = _bot_photo(state, bot_id, must_place="place" not in legal)
            if photo_action:
                return {**photo_action, "step": step}
        if best:
            placement = best[1]
            return {
                "type": "place",
                "step": step,
                "slot": placement["slot"],
                "row": placement["row"],
                "col": placement["col"],
                "rotation": placement["rotation"],
                "flip": placement["flip"],
            }
        if "pass" in legal:
            return {"type": "pass", "step": step}
        return None

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
