"""Cat's Sunday (喵星人的星期天): a roll-and-write game for 2-8 players.

Rules are implemented from the published rulebook of the original Chinese
edition and its re-skin "Tyrannosaurus' Holiday"; see designs/task243.md for
the rule notes and the few documented assumptions.

Every player's sheet is open information, as it is on a physical table.
"""
import copy
import json
import random
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


SHEET: Dict[str, Any] = json.loads(
    (Path(__file__).parent / "assets/cat_sunday/sheet.json").read_text(encoding="utf-8")
)
ZONES: Tuple[str, ...] = tuple(SHEET["zones"])
PINK: List[Dict[str, Any]] = list(SHEET["pink"])
CARS = int(SHEET["green"]["cars"])
CAR_CELLS = int(SHEET["green"]["cells"])
CAR_SCORES = [int(value) for value in SHEET["green"]["scores"]]
YELLOW_GROUPS = int(SHEET["yellow"]["groups"])
YELLOW_CELLS = int(SHEET["yellow"]["cells"])
YELLOW_CAN_CELLS = int(SHEET["yellow"]["can_cells"])
YELLOW_TARGET = int(SHEET["yellow"]["target_sum"])
YELLOW_BIG = int(SHEET["yellow"]["big_sum"])
YELLOW_SCORES = [int(value) for value in SHEET["yellow"]["scores"]]
YELLOW_BIG_SCORE = int(SHEET["yellow"]["big_score"])
BLUE_FLAGS = int(SHEET["blue"]["flags"])
BLUE_BOXES = frozenset(int(value) for value in SHEET["blue"]["box_positions"])
SIGNBOARDS: List[Dict[str, Any]] = list(SHEET["signboards"])
STANDARD_BOARDS: List[List[int]] = [[int(number) for number in board["numbers"]] for board in SIGNBOARDS]


def signs_from_boards(boards: Sequence[Sequence[int]]) -> Dict[int, List[str]]:
    """Map each die value to the rooms whose signboard shows that value."""
    mapping: Dict[int, List[str]] = {die: [] for die in range(1, 7)}
    for board, numbers in zip(SIGNBOARDS, boards):
        for number in numbers:
            zone = board["zone"]
            if zone not in mapping[number]:
                mapping[number].append(zone)
    return mapping


def roll_signboards(rng: random.Random) -> List[List[int]]:
    """Naughty rule: re-roll every signboard number before the game starts.

    The rulebook says to roll from signboard 1 and replace the printed numbers
    until the numbers on all signboards do not repeat. Four signboards with two
    slots each cannot hold eight distinct values, so the rule is implemented in
    the only way that keeps the game playable: the two numbers on one board
    never repeat, every value 1-6 appears at least once, and no value appears
    more than twice. A value that lands on two boards keeps the standard choice
    where the dice holder picks the room.
    """
    while True:
        boards = [[rng.randint(1, 6) for _ in range(2)] for _ in SIGNBOARDS]
        flat = [number for board in boards for number in board]
        if any(board[0] == board[1] for board in boards):
            continue
        if set(flat) != {1, 2, 3, 4, 5, 6}:
            continue
        if max(Counter(flat).values()) > 2:
            continue
        return boards


ZONES_BY_DIE = signs_from_boards(STANDARD_BOARDS)


def _ensure_signs(state: Dict[str, Any]) -> None:
    """Saved games from before the naughty rule have no signboards yet."""
    if "signboards" not in state or "signs" not in state:
        state["signboards"] = copy.deepcopy(STANDARD_BOARDS)
        state["signs"] = signs_from_boards(STANDARD_BOARDS)

# A flag box records the round's naughty die. 3.5 is the average of 1-6 and is
# only used for bot and hint estimates before the die is known.
BOX_EXPECTED = 3.5

ZONE_LABEL = {
    "pink": ("叠叠区", "the cat-tree zone"),
    "green": ("车车区", "the car zone"),
    "yellow": ("罐罐区", "the can zone"),
    "blue": ("鲤鱼旗", "the flag zone"),
}

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"type": "integer"},
        "naughty_signs": {"type": "boolean"},
    },
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {
            "enum": [
                "choose_naughty", "place", "give_up", "choose_zone",
                "erase", "decline_treat", "next_round", "confirm_end",
            ]
        },
        "step": {"type": "integer"},
        "die": {"type": "integer", "minimum": 0, "maximum": 2},
        "zone": {"enum": list(ZONES)},
        "facility": {"type": "integer", "minimum": 0},
        "cell": {"type": "integer", "minimum": 0},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}

CellRef = Tuple[str, int, int]


def _cell() -> Dict[str, Any]:
    return {"v": 0, "x": False, "c": False}


def _flag() -> Dict[str, Any]:
    return {"v": 0, "x": False, "c": False, "ok": True, "box": None}


def _erase_flags() -> Dict[str, bool]:
    flags: Dict[str, bool] = {}
    for zone, count in (("pink", len(PINK)), ("green", CARS), ("yellow", YELLOW_GROUPS), ("blue", BLUE_FLAGS)):
        for index in range(count):
            flags[f"{zone}:{index}"] = False
    return flags


def _new_sheet() -> Dict[str, Any]:
    return {
        "pink": [[_cell() for _ in range(int(spec["cells"]))] for spec in PINK],
        "green": [[_cell() for _ in range(CAR_CELLS)] for _ in range(CARS)],
        "yellow": [[_cell() for _ in range(YELLOW_CELLS)] for _ in range(YELLOW_GROUPS)],
        "blue": [_flag() for _ in range(BLUE_FLAGS)],
        "erased": _erase_flags(),
        "rewarded": {},
        "pending_treats": 0,
    }


def _clone_row(row: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [dict(cell) for cell in row]


def _clone_sheet(sheet: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "pink": [_clone_row(row) for row in sheet["pink"]],
        "green": [_clone_row(row) for row in sheet["green"]],
        "yellow": [_clone_row(row) for row in sheet["yellow"]],
        "blue": [dict(flag) for flag in sheet["blue"]],
        "erased": dict(sheet["erased"]),
        "rewarded": dict(sheet["rewarded"]),
        "pending_treats": sheet["pending_treats"],
    }


def _most_common(values: Sequence[int]) -> Tuple[int, int]:
    counts: Dict[int, int] = {}
    for value in values:
        counts[value] = counts.get(value, 0) + 1
    return max(counts.items(), key=lambda item: (item[1], item[0]))


def pink_info(index: int, cells: Sequence[Dict[str, Any]]) -> Dict[str, Any]:
    """Completion state of one cat-tree facility.

    A facility scores when every cell is filled (erased cells are ignored) and
    all remaining digits are identical. The score uses that digit once plus the
    facility modifier, not the sum of the cells.
    """
    spec = PINK[index]
    live = [cell["v"] for cell in cells if not cell["x"] and cell["v"] > 0]
    erased = sum(1 for cell in cells if cell["x"])
    complete = len(live) + erased == len(cells)
    same = complete and bool(live) and len(set(live)) == 1
    digit = live[0] if same else None
    points = 0
    if same:
        points = digit * int(spec["bonus"]) if spec["bonus_type"] == "multiply" else digit + int(spec["bonus"])
    return {"complete": complete, "same": same, "digit": digit, "points": points, "filled": len(live)}


def car_info(car: Sequence[Dict[str, Any]]) -> Dict[str, Any]:
    """Sequence state of one car: last valid value, pause, closure, next cell."""
    prev: Optional[int] = None
    paused = False
    last_index: Optional[int] = None
    next_index: Optional[int] = None
    for index, cell in enumerate(car):
        if cell["c"]:
            break
        if cell["x"]:
            continue
        if cell["v"] == 0:
            next_index = index
            break
        if prev is not None and cell["v"] <= prev:
            paused = True
            break
        prev = cell["v"]
        last_index = index
    return {
        "prev": prev,
        "paused": paused,
        "closed": any(cell["c"] for cell in car),
        "last_index": last_index,
        "next_index": next_index,
    }


def blue_info(flags: Sequence[Dict[str, Any]]) -> Dict[str, Any]:
    """Sequence state of the flags: last valid value, pause, next cell."""
    prev: Optional[int] = None
    paused = False
    next_index: Optional[int] = None
    for index, flag in enumerate(flags):
        if flag["x"]:
            continue
        if flag["v"] == 0:
            next_index = index
            break
        if prev is not None and flag["v"] >= prev:
            paused = True
            break
        prev = flag["v"]
    return {"prev": prev, "paused": paused, "next_index": next_index}


def yellow_candidates(group: Sequence[Dict[str, Any]]) -> List[int]:
    """Open cells of one can group.

    The rulebook fills cans group by group from the left: the next group only
    opens once the current one is full. Inside a group the four cells have no
    order, so every open cell is fillable.
    """
    return [
        index
        for index, cell in enumerate(group)
        if cell["v"] == 0 and not cell["x"]
    ]


def yellow_points(index: int, group: Sequence[Dict[str, Any]]) -> int:
    complete = all(cell["v"] > 0 or cell["x"] for cell in group)
    total = sum(cell["v"] for cell in group if cell["v"] > 0 and not cell["x"])
    if not complete:
        return 0
    if total == YELLOW_TARGET:
        return YELLOW_SCORES[index]
    if total == YELLOW_BIG:
        return YELLOW_BIG_SCORE
    return 0


def legal_cells(sheet: Dict[str, Any], die: int, forced: bool = False, zone: Optional[str] = None) -> List[CellRef]:
    """Cells where `die` may be written.

    Public dice must respect every ordering rule. The naughty die is forced:
    it may break the car and flag orderings, but it still has to go into the
    designated zone's next open position.
    """
    refs: List[CellRef] = []
    for current in ((zone,) if zone else ZONES):
        if current == "pink":
            for facility, cells in enumerate(sheet["pink"]):
                for cell, slot in enumerate(cells):
                    if slot["v"] == 0 and not slot["x"]:
                        refs.append((current, facility, cell))
        elif current == "green":
            for facility, car in enumerate(sheet["green"]):
                info = car_info(car)
                if info["closed"] or info["paused"] or info["next_index"] is None:
                    continue
                if forced or info["prev"] is None or die > info["prev"]:
                    refs.append((current, facility, info["next_index"]))
        elif current == "yellow":
            for facility, group in enumerate(sheet["yellow"]):
                cells = yellow_candidates(group)
                if cells:
                    refs.extend((current, facility, cell) for cell in cells)
                    break
        elif current == "blue":
            info = blue_info(sheet["blue"])
            if info["paused"] or info["next_index"] is None:
                continue
            if forced or info["prev"] is None or die < info["prev"]:
                refs.append((current, info["next_index"], 0))
    return refs


def erase_targets(sheet: Dict[str, Any]) -> List[CellRef]:
    """Cells a treat may cross out: one erase per facility for the whole game."""
    refs: List[CellRef] = []
    for facility, cells in enumerate(sheet["pink"]):
        if sheet["erased"][f"pink:{facility}"]:
            continue
        for cell, slot in enumerate(cells):
            if slot["v"] > 0 and not slot["x"]:
                refs.append(("pink", facility, cell))
    for facility, car in enumerate(sheet["green"]):
        if sheet["erased"][f"green:{facility}"] or any(slot["c"] for slot in car):
            continue
        for cell, slot in enumerate(car):
            if slot["v"] > 0 and not slot["x"]:
                refs.append(("green", facility, cell))
    for facility, group in enumerate(sheet["yellow"]):
        if sheet["erased"][f"yellow:{facility}"]:
            continue
        for cell, slot in enumerate(group):
            if slot["v"] > 0 and not slot["x"]:
                refs.append(("yellow", facility, cell))
    for facility, flag in enumerate(sheet["blue"]):
        if sheet["erased"][f"blue:{facility}"]:
            continue
        if flag["v"] > 0 and not flag["x"]:
            refs.append(("blue", facility, 0))
    return refs


def _check_pink_rewards(sheet: Dict[str, Any]) -> int:
    granted = 0
    for index, spec in enumerate(PINK):
        if spec.get("reward") != "treat":
            continue
        key = f"pink:{index}"
        if sheet["rewarded"].get(key):
            continue
        if pink_info(index, sheet["pink"][index])["same"]:
            sheet["rewarded"][key] = True
            sheet["pending_treats"] += 1
            granted += 1
    return granted


def _apply_place(
    sheet: Dict[str, Any],
    die: int,
    ref: CellRef,
    forced: bool = False,
    round_naughty: Optional[int] = None,
) -> Dict[str, Any]:
    zone, facility, cell = ref
    result: Dict[str, Any] = {
        "zone": zone, "facility": facility, "cell": cell,
        "violation": False, "treat": 0, "closed": False,
    }
    if zone == "pink":
        sheet["pink"][facility][cell]["v"] = die
        result["treat"] = _check_pink_rewards(sheet)
    elif zone == "green":
        car = sheet["green"][facility]
        info = car_info(car)
        car[cell]["v"] = die
        if info["prev"] is not None and die <= info["prev"]:
            result["violation"] = True
        elif die == 6:
            for later in car[cell + 1:]:
                later["c"] = True
            sheet["pending_treats"] += 1
            result["treat"] = 1
            result["closed"] = True
    elif zone == "yellow":
        sheet["yellow"][facility][cell]["v"] = die
    elif zone == "blue":
        info = blue_info(sheet["blue"])
        flag = sheet["blue"][facility]
        valid = info["prev"] is None or die < info["prev"]
        flag["v"] = die
        flag["ok"] = valid
        if not valid:
            result["violation"] = True
            if facility in BLUE_BOXES:
                flag["box"] = "void"
        elif facility in BLUE_BOXES:
            if round_naughty is not None:
                flag["box"] = round_naughty
        else:
            sheet["pending_treats"] += 1
            result["treat"] = 1
    return result


def _apply_erase(sheet: Dict[str, Any], ref: CellRef, consume: bool = True) -> None:
    zone, facility, cell = ref
    target = sheet["blue"][facility] if zone == "blue" else sheet[zone][facility][cell]
    target["x"] = True
    sheet["erased"][f"{zone}:{facility}"] = True
    if consume:
        sheet["pending_treats"] = max(0, sheet["pending_treats"] - 1)
    _check_pink_rewards(sheet)


def _fill_blue_boxes(sheet: Dict[str, Any], value: int) -> None:
    """Flags written from a public die score the round's naughty die."""
    for index in BLUE_BOXES:
        flag = sheet["blue"][index]
        if flag["v"] > 0 and flag["ok"] and flag["box"] is None:
            flag["box"] = value


def score_sheet(sheet: Dict[str, Any]) -> Dict[str, Any]:
    pink = []
    for index, spec in enumerate(PINK):
        info = pink_info(index, sheet["pink"][index])
        pink.append({
            "id": spec["id"],
            "name_zh": spec["name_zh"],
            "name_en": spec["name_en"],
            "complete": info["complete"],
            "same": info["same"],
            "digit": info["digit"],
            "points": info["points"],
        })
    green = []
    for car in sheet["green"]:
        info = car_info(car)
        points = CAR_SCORES[info["last_index"]] if info["last_index"] is not None else 0
        green.append({
            "position": info["last_index"],
            "points": points,
            "paused": info["paused"],
            "closed": info["closed"],
        })
    yellow = []
    for index, group in enumerate(sheet["yellow"]):
        yellow.append({
            "sum": sum(cell["v"] for cell in group if cell["v"] > 0 and not cell["x"]),
            "complete": all(cell["v"] > 0 or cell["x"] for cell in group),
            "points": yellow_points(index, group),
        })
    blue = [
        {"points": flag["box"] if type(flag["box"]) is int else 0, "valid": flag["ok"]}
        for flag in sheet["blue"]
    ]
    zones = {
        "pink": sum(item["points"] for item in pink),
        "green": sum(item["points"] for item in green),
        "yellow": sum(item["points"] for item in yellow),
        "blue": sum(item["points"] for item in blue),
    }
    return {
        "pink": pink,
        "green": green,
        "yellow": yellow,
        "blue": blue,
        "zones": zones,
        "total": sum(zones.values()),
    }


def sheet_value(sheet: Dict[str, Any]) -> float:
    """Heuristic worth of a sheet: current score plus progress towards more."""
    breakdown = score_sheet(sheet)
    value = float(breakdown["total"]) + 1.5 * sheet["pending_treats"]
    for index, spec in enumerate(PINK):
        cells = sheet["pink"][index]
        if pink_info(index, cells)["same"]:
            continue
        live = [cell["v"] for cell in cells if not cell["x"] and cell["v"] > 0]
        if not live:
            continue
        digit, matches = _most_common(live)
        points = digit * int(spec["bonus"]) if spec["bonus_type"] == "multiply" else digit + int(spec["bonus"])
        value += 0.3 * points * matches / len(cells)
    for car in sheet["green"]:
        info = car_info(car)
        if info["last_index"] is not None and not info["closed"] and not info["paused"]:
            value += 0.12 * CAR_SCORES[info["last_index"]]
    for index, group in enumerate(sheet["yellow"]):
        if all(cell["v"] > 0 or cell["x"] for cell in group):
            continue
        total = sum(cell["v"] for cell in group if cell["v"] > 0 and not cell["x"])
        empty = sum(1 for cell in group if cell["v"] == 0 and not cell["x"])
        if 1 <= YELLOW_TARGET - total <= 6 * empty:
            value += 0.35 * YELLOW_SCORES[index]
        elif 1 <= YELLOW_BIG - total <= 6 * empty:
            value += 0.12 * YELLOW_BIG_SCORE
    if not blue_info(sheet["blue"])["paused"]:
        for index, flag in enumerate(sheet["blue"]):
            if flag["v"] == 0 and not flag["x"]:
                value += 0.25 * BOX_EXPECTED if index in BLUE_BOXES else 0.8
            elif index in BLUE_BOXES and flag["v"] > 0 and flag["ok"] and flag["box"] is None:
                value += BOX_EXPECTED
    return value


def _noise(rng: Optional[random.Random], scale: float) -> float:
    """Small seeded jitter so identical bots do not play identical sheets."""
    return rng.random() * scale if rng is not None else 0.0


def _ranked_refs(
    sheet: Dict[str, Any],
    die: int,
    limit: int,
    rng: Optional[random.Random] = None,
) -> List[Tuple[float, CellRef]]:
    ranked = []
    for ref in legal_cells(sheet, die):
        sim = _clone_sheet(sheet)
        _apply_place(sim, die, ref)
        ranked.append((sheet_value(sim) + _noise(rng, 0.08), ref))
    ranked.sort(key=lambda item: (-item[0], item[1]))
    return ranked[:limit]


def plan_public(
    sheet: Dict[str, Any],
    dice: Sequence[int],
    done: Sequence[Optional[str]],
    limit: int = 8,
    rng: Optional[random.Random] = None,
) -> Dict[str, Any]:
    """Best order for the pending public dice, and any dice that must be given up."""
    pending = [slot for slot in range(len(done)) if done[slot] is None]
    best: Dict[str, Any] = {"value": float("-inf"), "moves": [], "give_ups": []}

    def search(current: Dict[str, Any], slots: List[int], moves: List[Tuple[int, CellRef]], give_ups: List[int]) -> None:
        if not slots:
            value = sheet_value(current) - 2.0 * len(give_ups) + _noise(rng, 0.08)
            if value > best["value"]:
                best.update(value=value, moves=list(moves), give_ups=list(give_ups))
            return
        for slot in slots:
            rest = [other for other in slots if other != slot]
            if not legal_cells(current, dice[slot]):
                search(current, rest, moves, give_ups + [slot])
                continue
            for _, ref in _ranked_refs(current, dice[slot], limit, rng):
                sim = _clone_sheet(current)
                _apply_place(sim, dice[slot], ref)
                search(sim, rest, moves + [(slot, ref)], give_ups)

    search(sheet, pending, [], [])
    return best


def plan_forced(
    sheet: Dict[str, Any],
    die: int,
    zone: str,
    limit: int = 3,
    rng: Optional[random.Random] = None,
) -> Dict[str, Any]:
    """Ranked cells for the naughty die inside the designated zone."""
    ranked = []
    for ref in legal_cells(sheet, die, forced=True, zone=zone):
        sim = _clone_sheet(sheet)
        _apply_place(sim, die, ref, forced=True, round_naughty=die)
        ranked.append((sheet_value(sim) + _noise(rng, 0.05), ref))
    ranked.sort(key=lambda item: (-item[0], item[1]))
    return {
        "value": ranked[0][0] if ranked else sheet_value(sheet),
        "ranked": ranked[:limit],
    }


def best_erase(sheet: Dict[str, Any]) -> Optional[Tuple[float, CellRef]]:
    """Best cell to cross out, or None when declining the treat is better."""
    base = sheet_value(sheet)
    ranked = []
    for ref in erase_targets(sheet):
        sim = _clone_sheet(sheet)
        _apply_erase(sim, ref, consume=False)
        ranked.append((sheet_value(sim) - base, ref))
    ranked.sort(key=lambda item: (-item[0], item[1]))
    if ranked and ranked[0][0] > 0.2:
        return ranked[0]
    return None


def _naughty_options(
    state: Dict[str, Any],
    player_id: str,
    roll_stage: bool,
    rng: Optional[random.Random] = None,
) -> List[Dict[str, Any]]:
    """Score every (naughty die, zone) choice by own value and harm to others."""
    options: List[Dict[str, Any]] = []
    if roll_stage:
        candidates = [
            (index, value, [other for i, other in enumerate(state["dice"]) if i != index], zone)
            for index, value in enumerate(state["dice"])
            for zone in state["signs"][value]
        ]
    else:
        candidates = [(0, state["naughty_die"], None, zone) for zone in state["zone_options"]]
    for index, value, public, zone in candidates:
        mine = _clone_sheet(state["players"][player_id])
        if public is not None:
            for slot, ref in plan_public(mine, public, [None, None], limit=3, rng=rng)["moves"]:
                _apply_place(mine, public[slot], ref)
        my_value = plan_forced(mine, value, zone, limit=1, rng=rng)["value"]
        harm = 0.0
        for other_id in state["turn_order"]:
            if other_id == player_id:
                continue
            other = _clone_sheet(state["players"][other_id])
            if public is not None:
                for slot, ref in plan_public(other, public, [None, None], limit=1, rng=rng)["moves"]:
                    _apply_place(other, public[slot], ref)
            before = sheet_value(other)
            harm += before - plan_forced(other, value, zone, limit=1, rng=rng)["value"]
        options.append({
            "index": index,
            "value": value,
            "public": public,
            "zone": zone,
            "mine": my_value,
            "harm": harm,
            "score": my_value + 0.8 * harm + _noise(rng, 0.2),
        })
    options.sort(key=lambda item: (-item["score"], item["index"], item["zone"]))
    return options


def choose_naughty(state: Dict[str, Any], player_id: str, rng: Optional[random.Random] = None) -> int:
    return _naughty_options(state, player_id, roll_stage=True, rng=rng)[0]["index"]


def choose_zone(state: Dict[str, Any], player_id: str, rng: Optional[random.Random] = None) -> str:
    return _naughty_options(state, player_id, roll_stage=False, rng=rng)[0]["zone"]


def _bi(zh: str, en: str) -> Dict[str, str]:
    return {"zh": zh, "en": en}


def _cell_label(ref: CellRef) -> Tuple[str, str]:
    zone, facility, cell = ref
    if zone == "pink":
        spec = PINK[facility]
        return f"{spec['name_zh']}第{cell + 1}格", f"{spec['name_en']} cell {cell + 1}"
    if zone == "green":
        return f"{facility + 1}号车第{cell + 1}格", f"car {facility + 1} cell {cell + 1}"
    if zone == "yellow":
        return f"第{facility + 1}组罐罐第{cell + 1}格", f"can group {facility + 1} cell {cell + 1}"
    return f"第{facility + 1}面鲤鱼旗", f"flag {facility + 1}"


def _placement_reason(sheet: Dict[str, Any], die: int, ref: CellRef, in_naughty: bool) -> Dict[str, str]:
    zone, facility, cell = ref
    sim = _clone_sheet(sheet)
    result = _apply_place(sim, die, ref, forced=in_naughty, round_naughty=die if in_naughty else None)
    label_zh, label_en = _cell_label(ref)
    if zone == "pink":
        spec = PINK[facility]
        info = pink_info(facility, sim["pink"][facility])
        if info["same"]:
            bonus_zh = "，并立刻得到 1 条点心" if spec.get("reward") == "treat" else ""
            bonus_en = " plus a treat right away" if spec.get("reward") == "treat" else ""
            return _bi(
                f"{label_zh}：{info['digit']} 填满整个设施，得 {info['points']} 分{bonus_zh}。",
                f"{label_en}: every cell shows {info['digit']}, worth {info['points']} points{bonus_en}.",
            )
        live = [slot["v"] for slot in sim["pink"][facility] if not slot["x"] and slot["v"] > 0]
        digit, matches = _most_common(live)
        total = len(sim["pink"][facility])
        return _bi(
            f"{label_zh}：{spec['name_zh']}里现在 {matches}/{total} 格是 {digit}。",
            f"{label_en}: {matches} of {total} cells in the {spec['name_en']} now show {digit}.",
        )
    if zone == "green":
        info = car_info(sim["green"][facility])
        points = CAR_SCORES[info["last_index"]] if info["last_index"] is not None else 0
        if result["violation"]:
            return _bi(
                f"{label_zh}：{die} 没有比前面的数字大，这台车暂停，计分停在 {points} 分。",
                f"{label_en}: {die} is not above the earlier numbers, so the car pauses at {points} points.",
            )
        if die == 6:
            return _bi(
                f"{label_zh}：6 收尾，这台车记 {points} 分并得到 1 条点心。",
                f"{label_en}: a 6 closes the car at {points} points and gives a treat.",
            )
        return _bi(
            f"{label_zh}：接到第 {cell + 1} 位，这台车目前值 {points} 分。",
            f"{label_en}: the run reaches position {cell + 1}, so the car is worth {points} points so far.",
        )
    if zone == "yellow":
        group = sim["yellow"][facility]
        total = sum(slot["v"] for slot in group if slot["v"] > 0 and not slot["x"])
        if all(slot["v"] > 0 or slot["x"] for slot in group):
            points = yellow_points(facility, group)
            return _bi(
                f"{label_zh}：这组填完，总和 {total}，得 {points} 分。",
                f"{label_en}: the group is complete with {total}, worth {points} points.",
            )
        return _bi(
            f"{label_zh}：这组总和 {total}，离 {YELLOW_TARGET} 还差 {YELLOW_TARGET - total}。",
            f"{label_en}: the group totals {total}, {YELLOW_TARGET - total} short of {YELLOW_TARGET}.",
        )
    if result["violation"]:
        return _bi(
            f"{label_zh}：{die} 没有比前一面旗小，下方不计分，鲤鱼旗暂停。",
            f"{label_en}: {die} is not below the previous flag, so it scores nothing and the flags pause.",
        )
    if facility in BLUE_BOXES:
        if in_naughty:
            return _bi(
                f"{label_zh}：合规，下方空格直接记 {die} 分。",
                f"{label_en}: valid, and its box scores {die} right away.",
            )
        return _bi(
            f"{label_zh}：合规，下方空格会记入本回合调皮骰子的点数。",
            f"{label_en}: valid, and its box will score this round's naughty die.",
        )
    return _bi(
        f"{label_zh}：合规，立刻得到 1 条点心。",
        f"{label_en}: valid, and you gain a treat right away.",
    )


def _erase_reason(sheet: Dict[str, Any], ref: CellRef) -> Dict[str, str]:
    zone, facility, cell = ref
    sim = _clone_sheet(sheet)
    before = sim["blue"] if zone == "blue" else sim[zone][facility]
    was_paused = (
        car_info(before)["paused"] if zone == "green"
        else blue_info(before)["paused"] if zone == "blue"
        else False
    )
    _apply_erase(sim, ref, consume=False)
    label_zh, label_en = _cell_label(ref)
    if zone == "pink":
        info = pink_info(facility, sim["pink"][facility])
        spec = PINK[facility]
        if info["same"]:
            return _bi(
                f"涂掉{label_zh}：{spec['name_zh']}剩下的数字全是 {info['digit']}，得 {info['points']} 分。",
                f"Erase {label_en}: every remaining cell in the {spec['name_en']} shows {info['digit']}, worth {info['points']} points.",
            )
        return _bi(
            f"涂掉{label_zh}：去掉一个不合群的数字，{spec['name_zh']}更容易凑齐。",
            f"Erase {label_en}: it removes the odd number so the {spec['name_en']} is easier to complete.",
        )
    if zone == "green":
        points = CAR_SCORES[car_info(sim["green"][facility])["last_index"] or 0]
        if was_paused:
            return _bi(
                f"涂掉{label_zh}：这台车恢复，可以继续往后填，目前值 {points} 分。",
                f"Erase {label_en}: the car resumes and can take more numbers, it is worth {points} points now.",
            )
        return _bi(
            f"涂掉{label_zh}：这台车目前值 {points} 分。",
            f"Erase {label_en}: the car is worth {points} points now.",
        )
    if zone == "yellow":
        total = sum(slot["v"] for slot in sim["yellow"][facility] if slot["v"] > 0 and not slot["x"])
        return _bi(
            f"涂掉{label_zh}：这组总和变成 {total}，离 {YELLOW_TARGET} 还差 {YELLOW_TARGET - total}。",
            f"Erase {label_en}: the group total becomes {total}, {YELLOW_TARGET - total} short of {YELLOW_TARGET}.",
        )
    if was_paused:
        return _bi(
            f"涂掉{label_zh}：鲤鱼旗恢复，可以继续往后填。",
            f"Erase {label_en}: the flags resume and you can keep writing.",
        )
    return _bi(
        f"涂掉{label_zh}：给后面的小数字留出空间。",
        f"Erase {label_en}: it leaves room for smaller numbers.",
    )


def _hint(title: Dict[str, str], summary: Dict[str, str], items: List[Dict[str, str]]) -> Dict[str, Any]:
    return {"title": title, "summary": summary, "items": items, "best": items[0] if items else None}


def _zone_text(zone: str) -> Tuple[str, str]:
    return ZONE_LABEL[zone]


def _standings(state: Dict[str, Any]) -> List[Tuple[int, str]]:
    rows = [(score_sheet(state["players"][pid])["total"], pid) for pid in state["turn_order"]]
    rows.sort(key=lambda item: (-item[0], state["turn_order"].index(item[1])))
    return rows


def _build_hint(state: Dict[str, Any], you: Optional[str]) -> Dict[str, Any]:
    if you is None:
        return _hint(
            _bi("观战", "Spectating"),
            _bi("每位玩家的记录纸都是公开的，可以直接看大家的进度。", "Every sheet is open, so you can follow everyone's progress."),
            [],
        )
    stage = state["stage"]
    sheet = state["players"][you]
    names = {meta["player_id"]: meta.get("name", "") for meta in state["player_meta"]}
    holder_name = names.get(state["holder"], "")
    if stage == "roll":
        if you != state["holder"]:
            return _hint(
                _bi("等待持骰子玩家", "Waiting for the dice holder"),
                _bi(
                    f"{holder_name} 正在藏一颗调皮骰子。公开的两颗骰子出来后必须填进合法空格，先看看叠叠区哪个设施最接近凑齐相同数字。",
                    f"{holder_name} is hiding one naughty die. Once the two public dice appear you must write both into legal cells, so look for a cat-tree facility that is close to a full set.",
                ),
                [],
            )
        options = _naughty_options(state, you, roll_stage=True)
        items = []
        for option in options[:3]:
            zone_zh, zone_en = _zone_text(option["zone"])
            public = option["public"]
            items.append(_bi(
                f"藏起 {option['value']}，公开 {' 和 '.join(str(value) for value in public)}：调皮骰子进{zone_zh}。对手合计约损失 {option['harm']:.0f} 分，你自己的记录纸约值 {option['mine']:.0f} 分。",
                f"Hide the {option['value']} and show {' and '.join(str(value) for value in public)}: the naughty die goes to {zone_en}. Opponents lose about {option['harm']:.0f} points in total and your own sheet is worth about {option['mine']:.0f}.",
            ))
        return _hint(
            _bi("藏一颗调皮骰子", "Hide one naughty die"),
            _bi(
                "被藏的骰子稍后公开，它的点数决定所有人必须填哪个区域，所以要挑对手最难受、你自己最不疼的那颗。",
                "The hidden die is revealed later and its value decides which zone everyone must write in, so hide the one that hurts your opponents most and your own sheet least.",
            ),
            items,
        )
    if stage == "designate":
        if you != state["holder"]:
            return _hint(
                _bi("等待指定房间", "Waiting for the zone"),
                _bi(
                    f"调皮骰子是 {state['naughty_die']}，它可以进罐罐区或鲤鱼旗，{holder_name} 正在二选一。",
                    f"The naughty die is {state['naughty_die']} and may go to the cans or the flags, {holder_name} is choosing between them.",
                ),
                [],
            )
        options = _naughty_options(state, you, roll_stage=False)
        items = []
        for option in options:
            zone_zh, zone_en = _zone_text(option["zone"])
            items.append(_bi(
                f"选{zone_zh}：对手合计约损失 {option['harm']:.0f} 分，你自己的记录纸约值 {option['mine']:.0f} 分。",
                f"Pick {zone_en}: opponents lose about {option['harm']:.0f} points in total and your own sheet is worth about {option['mine']:.0f}.",
            ))
        return _hint(
            _bi("指定调皮骰子的区域", "Choose the zone for the naughty die"),
            _bi(
                f"调皮骰子是 {state['naughty_die']}，5 和 6 可以进罐罐区或鲤鱼旗，选一个对手更难受的区域。",
                f"The naughty die is {state['naughty_die']}. A 5 or 6 may go to the cans or the flags, so pick the zone that hurts your opponents more.",
            ),
            items,
        )
    if stage in ("public", "naughty"):
        if sheet["pending_treats"] > 0:
            choice = best_erase(sheet)
            if choice is None:
                return _hint(
                    _bi("点心必须现在用", "Use the treat now"),
                    _bi(
                        "点心不能留到以后。现在没有哪一格值得涂掉，直接放弃这一条。",
                        "A treat cannot be kept. No cell is worth crossing out right now, so give this one up.",
                    ),
                    [_bi("点 Skip Treat 放弃这条点心。", "Tap Skip Treat to give it up.")],
                )
            _, ref = choice
            return _hint(
                _bi("点心必须现在用", "Use the treat now"),
                _bi(
                    "点心可以涂掉一个已填的数字，每个设施整局只能用一次，所以先涂掉最碍事的那格。",
                    "A treat crosses out one written digit and each facility can only be erased once per game, so pick the digit that hurts most.",
                ),
                [_erase_reason(sheet, ref)],
            )
        if stage == "public":
            done = state["public_done"][you]
            pending = [slot for slot in (0, 1) if done[slot] is None]
            if not pending:
                return _hint(
                    _bi("等待其他玩家", "Waiting for the table"),
                    _bi("你的两颗公开骰子都填好了，等所有人填完就会公开调皮骰子。", "Both public dice are on your sheet. The naughty die appears once everyone has finished."),
                    [],
                )
            plan = plan_public(sheet, state["public_dice"], done, limit=5)
            seen = set()
            items = []
            for slot, ref in plan["moves"]:
                seen.add((slot, ref))
                reason = _placement_reason(sheet, state["public_dice"][slot], ref, False)
                items.append(_bi(f"公开骰 {state['public_dice'][slot]}：{reason['zh']}", f"Public {state['public_dice'][slot]}: {reason['en']}"))
            for slot in pending:
                for _, ref in _ranked_refs(sheet, state["public_dice"][slot], 4):
                    if (slot, ref) in seen or len(items) >= 3:
                        continue
                    seen.add((slot, ref))
                    reason = _placement_reason(sheet, state["public_dice"][slot], ref, False)
                    items.append(_bi(f"公开骰 {state['public_dice'][slot]}：{reason['zh']}", f"Public {state['public_dice'][slot]}: {reason['en']}"))
            for slot in plan["give_ups"]:
                items.append(_bi(
                    f"公开骰 {state['public_dice'][slot]} 没有合法空格，只能放弃，本回合结束后游戏结束。",
                    f"Public {state['public_dice'][slot]} has no legal cell, so you must give it up and the game ends after this round.",
                ))
            return _hint(
                _bi("把公开骰填进合法空格", "Write the public dice"),
                _bi(
                    "公开骰必须填，而且只能填合法位置。两颗都要用掉，所以先填会让另一颗没处放的那颗。",
                    "Public dice must be written and only in legal cells. Both must be used, so write first whichever die would otherwise run out of space.",
                ),
                items,
            )
        status = state["naughty_done"].get(you)
        zone_zh, zone_en = _zone_text(state["zone"])
        if status == "skipped":
            return _hint(
                _bi("调皮骰子", "Naughty die"),
                _bi(f"{zone_zh}里没有你能填的空格，这一阶段你自动跳过。", f"You have no open cell in {zone_en}, so this step is skipped for you."),
                [],
            )
        if status == "placed":
            return _hint(
                _bi("等待其他玩家", "Waiting for the table"),
                _bi("调皮骰子已经填好，等其他人填完本回合就结束。", "The naughty die is written. The round ends once everyone has finished."),
                [],
            )
        plan = plan_forced(sheet, state["naughty_die"], state["zone"], limit=3)
        items = [
            _placement_reason(sheet, state["naughty_die"], ref, True)
            for _, ref in plan["ranked"]
        ]
        return _hint(
            _bi("填入调皮骰子", "Write the naughty die"),
            _bi(
                f"调皮骰子 {state['naughty_die']} 必须填进{zone_zh}。即使破坏规则也要填，所以挑损失最小的一格。",
                f"The naughty {state['naughty_die']} must go into {zone_en}. You have to write it even when it breaks the order, so choose the cell that costs least.",
            ),
            items,
        )
    rows = _standings(state)
    rank = next(index for index, (_, pid) in enumerate(rows, start=1) if pid == you)
    mine = next(points for points, pid in rows if pid == you)
    leader_points, leader_id = rows[0]
    standing = _bi(
        f"你现在 {mine} 分，排第 {rank}。领先的是 {names.get(leader_id, '')}（{leader_points} 分）。",
        f"You have {mine} points and are in position {rank}. The leader is {names.get(leader_id, '')} with {leader_points}.",
    )
    if stage == "round_review":
        return _hint(
            _bi("本回合结束", "Round complete"),
            standing,
            [_bi("看完每个人的填写后点 Next Round，所有人确认后才会开始下一回合。", "Check what everyone wrote, then tap Next Round. The next round starts after every player confirms.")],
        )
    if stage == "final_review":
        return _hint(
            _bi("核对最终计分", "Check the final scores"),
            standing,
            [_bi("逐项核对四个区域的得分，然后点 Confirm，所有人确认后游戏结束。", "Check each zone's score, then tap Confirm. The game ends once every player confirms.")],
        )
    return _hint(_bi("游戏结束", "Game over"), standing, [])


def _ref_dict(ref: CellRef) -> Dict[str, Any]:
    return {"zone": ref[0], "facility": ref[1], "cell": ref[2]}


def _bot_rng(state: Dict[str, Any], bot_id: str) -> random.Random:
    seed = state["config"].get("seed")
    if seed is None:
        return random.Random()
    return random.Random(f"{seed}:{state['round']}:{state['step']}:{bot_id}")


def _round_rng(state: Dict[str, Any]) -> random.Random:
    seed = state["config"].get("seed")
    return random.Random(f"{seed}:{state['round']}") if seed is not None else random.Random()


def _start_round(state: Dict[str, Any]) -> None:
    rng = _round_rng(state)
    state.update(
        stage="roll",
        dice=[rng.randint(1, 6) for _ in range(int(SHEET["dice_count"]))],
        naughty_index=None,
        public_dice=[],
        naughty_die=None,
        zone=None,
        zone_options=[],
        public_done={pid: [None, None] for pid in state["turn_order"]},
        naughty_done={pid: None for pid in state["turn_order"]},
        ready=[],
        round_log=[],
    )


def _log(state: Dict[str, Any], entry: Dict[str, Any]) -> None:
    state["round_log"].append(entry)


def _public_complete(state: Dict[str, Any]) -> bool:
    for pid in state["turn_order"]:
        if state["players"][pid]["pending_treats"] > 0:
            return False
        if any(status is None for status in state["public_done"][pid]):
            return False
    return True


def _naughty_complete(state: Dict[str, Any]) -> bool:
    for pid in state["turn_order"]:
        if state["players"][pid]["pending_treats"] > 0:
            return False
        if not state["naughty_done"].get(pid):
            return False
    return True


def _begin_naughty(state: Dict[str, Any]) -> None:
    state["stage"] = "naughty"
    zone = state["zone"]
    value = state["naughty_die"]
    for pid in state["turn_order"]:
        if legal_cells(state["players"][pid], value, forced=True, zone=zone):
            state["naughty_done"][pid] = None
        else:
            state["naughty_done"][pid] = "skipped"
            _log(state, {"player_id": pid, "kind": "skip_naughty", "die": value, "zone": zone})


def _reveal_naughty(state: Dict[str, Any]) -> None:
    value = state["naughty_die"]
    for pid in state["turn_order"]:
        _fill_blue_boxes(state["players"][pid], value)
    options = list(state["signs"][value])
    state["zone_options"] = options
    state["zone"] = options[0] if len(options) == 1 else None
    if len(options) == 1:
        _begin_naughty(state)
    else:
        state["stage"] = "designate"


def _finish_round(state: Dict[str, Any]) -> None:
    state["last_round_log"] = state["round_log"]
    state["ready"] = []
    state["stage"] = "final_review" if state["end_triggered"] else "round_review"


def _advance(state: Dict[str, Any]) -> None:
    if state["stage"] == "public" and _public_complete(state):
        state["naughty_die"] = state["dice"][state["naughty_index"]]
        _reveal_naughty(state)
    if state["stage"] == "naughty" and _naughty_complete(state):
        _finish_round(state)


def _confirm(state: Dict[str, Any], player_id: str, final: bool) -> None:
    if player_id not in state["ready"]:
        state["ready"].append(player_id)
    if len(state["ready"]) < len(state["turn_order"]):
        return
    if final:
        totals = {pid: score_sheet(state["players"][pid])["total"] for pid in state["turn_order"]}
        best = max(totals.values())
        state["winners"] = [pid for pid in state["turn_order"] if totals[pid] == best]
        state["stage"] = "game_over"
        state["game_over"] = True
        return
    order = state["turn_order"]
    state["holder"] = order[(order.index(state["holder"]) + 1) % len(order)]
    state["round"] += 1
    _start_round(state)


def _place_for_player(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    sheet = state["players"][player_id]
    slot = action.get("die")
    zone = action.get("zone")
    facility = action.get("facility")
    cell = action.get("cell")
    if zone not in ZONES or type(facility) is not int or type(cell) is not int:
        return "Choose a cell on your sheet"
    ref = (zone, facility, cell)
    if state["stage"] == "public":
        if slot not in (0, 1) or state["public_done"][player_id][slot] is not None:
            return "That die is already written"
        value = state["public_dice"][slot]
        if ref not in legal_cells(sheet, value):
            return "That cell does not follow the rules for this die"
        result = _apply_place(sheet, value, ref)
        state["public_done"][player_id][slot] = "placed"
    else:
        if slot != 2 or state["naughty_done"].get(player_id):
            return "The naughty die is already written"
        value = state["naughty_die"]
        if ref not in legal_cells(sheet, value, forced=True, zone=state["zone"]):
            return "The naughty die must go into the designated zone"
        result = _apply_place(sheet, value, ref, forced=True, round_naughty=value)
        state["naughty_done"][player_id] = "placed"
    _log(state, {"player_id": player_id, "kind": "place", "slot": slot, "die": value, **result})
    return None


def _give_up_for_player(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    slot = action.get("die")
    if slot not in (0, 1) or state["public_done"][player_id][slot] is not None:
        return "That die is already resolved"
    value = state["public_dice"][slot]
    if legal_cells(state["players"][player_id], value):
        return "You must write a die when a legal cell exists"
    state["public_done"][player_id][slot] = "skipped"
    state["end_triggered"] = True
    state["end_reason"] = {"player_id": player_id, "round": state["round"], "die": value}
    _log(state, {"player_id": player_id, "kind": "give_up", "slot": slot, "die": value})
    return None


def _erase_for_player(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    sheet = state["players"][player_id]
    zone = action.get("zone")
    facility = action.get("facility")
    cell = action.get("cell")
    if zone not in ZONES or type(facility) is not int or type(cell) is not int:
        return "Choose a cell to erase"
    ref = (zone, facility, cell)
    if ref not in erase_targets(sheet):
        return "That cell cannot be erased"
    _apply_erase(sheet, ref)
    _log(state, {"player_id": player_id, "kind": "erase", "zone": zone, "facility": facility, "cell": cell})
    return None


def _sync_room_config(room_config: Dict, state_config: Dict) -> Dict:
    return dict(state_config)


def _prepare_reopen_config(config: Dict) -> Dict:
    # Play Again must roll fresh signboards and dice instead of replaying the seed.
    config.pop("seed", None)
    return config


class CatSundayGame:
    game_id = "cat_sunday"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        sync_room_config_after_start=_sync_room_config,
        requires_confirmed_end_to_reopen=True,
        prepare_reopen_config=_prepare_reopen_config,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 8
    supported_player_counts = tuple(range(2, 9))

    @staticmethod
    def init_game(config: Optional[Dict[str, Any]], players: List[Dict[str, Any]]) -> Dict[str, Any]:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 8:
            raise ValueError("Cat's Sunday needs 2-8 players and a valid configuration")
        order = [player["player_id"] for player in players]
        if len(set(order)) != len(order):
            raise ValueError("Players must be distinct")
        seed = config.get("seed")
        setup_rng = random.Random(seed) if seed is not None else random.Random()
        boards = roll_signboards(setup_rng) if config.get("naughty_signs") else copy.deepcopy(STANDARD_BOARDS)
        state: Dict[str, Any] = {
            "game_id": "cat_sunday",
            "config": copy.deepcopy(config),
            "signboards": boards,
            "signs": signs_from_boards(boards),
            "player_meta": copy.deepcopy(players),
            "turn_order": order,
            "players": {pid: _new_sheet() for pid in order},
            "round": 1,
            "stage": "roll",
            "step": 0,
            "holder": order[0],
            "dice": [],
            "naughty_index": None,
            "public_dice": [],
            "naughty_die": None,
            "zone": None,
            "zone_options": [],
            "public_done": {},
            "naughty_done": {},
            "end_triggered": False,
            "end_reason": None,
            "ready": [],
            "round_log": [],
            "last_round_log": [],
            "winners": [],
            "game_over": False,
        }
        _start_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict[str, Any], player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        stage = state["stage"]
        sheet = state["players"][player_id]
        if sheet["pending_treats"] > 0 and stage in ("public", "naughty"):
            return ["erase", "decline_treat"]
        if stage == "roll":
            return ["choose_naughty"] if player_id == state["holder"] else []
        if stage == "public":
            done = state["public_done"].get(player_id, [None, None])
            return ["place", "give_up"] if any(status is None for status in done) else []
        if stage == "designate":
            return ["choose_zone"] if player_id == state["holder"] else []
        if stage == "naughty":
            return ["place"] if not state["naughty_done"].get(player_id) else []
        if stage == "round_review":
            return [] if player_id in state["ready"] else ["next_round"]
        if stage == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(
        state: Dict[str, Any],
        player_id: str,
        action: Dict[str, Any],
        rng: Optional[random.Random] = None,
    ) -> Tuple[List[Dict[str, Any]], Optional[str]]:
        _ensure_signs(state)
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if player_id not in state["players"]:
            return [], "Unknown player"
        if action["step"] > state["step"]:
            return [], "This decision is no longer available"
        kind = action["type"]
        if kind not in CatSundayGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        sheet = state["players"][player_id]
        error: Optional[str] = None
        if kind == "choose_naughty":
            index = action.get("die")
            if index not in (0, 1, 2):
                return [], "Choose one of the three dice"
            state["naughty_index"] = index
            state["public_dice"] = [value for i, value in enumerate(state["dice"]) if i != index]
            state["stage"] = "public"
            state["public_done"] = {pid: [None, None] for pid in state["turn_order"]}
            _log(state, {"player_id": player_id, "kind": "choose_naughty", "public": list(state["public_dice"])})
        elif kind == "choose_zone":
            zone = action.get("zone")
            if zone not in state["zone_options"]:
                return [], "Choose one of the offered zones"
            state["zone"] = zone
            _log(state, {"player_id": player_id, "kind": "choose_zone", "zone": zone, "die": state["naughty_die"]})
            _begin_naughty(state)
        elif kind == "place":
            error = _place_for_player(state, player_id, action)
        elif kind == "give_up":
            error = _give_up_for_player(state, player_id, action)
        elif kind == "erase":
            error = _erase_for_player(state, player_id, action)
        elif kind == "decline_treat":
            if sheet["pending_treats"] <= 0:
                return [], "No treat to decline"
            sheet["pending_treats"] -= 1
            _log(state, {"player_id": player_id, "kind": "decline_treat"})
        elif kind == "next_round":
            _confirm(state, player_id, final=False)
        elif kind == "confirm_end":
            _confirm(state, player_id, final=True)
        if error:
            return [], error
        state["step"] += 1
        _advance(state)
        return [], None

    @staticmethod
    def get_public_view(state: Dict[str, Any], viewer_id: str) -> Dict[str, Any]:
        _ensure_signs(state)
        order = state["turn_order"]
        you = viewer_id if viewer_id in state["players"] else None
        stage = state["stage"]
        holder = state["holder"]
        revealed = stage in ("designate", "naughty", "round_review", "final_review", "game_over")
        review = stage in ("round_review", "final_review", "game_over")
        players = []
        for meta in state["player_meta"]:
            pid = meta["player_id"]
            if pid not in state["players"]:
                continue
            sheet = state["players"][pid]
            breakdown = score_sheet(sheet)
            players.append({
                **copy.deepcopy(meta),
                "sheet": copy.deepcopy(sheet),
                "public_done": list(state["public_done"].get(pid, [None, None])),
                "naughty_done": state["naughty_done"].get(pid),
                "pending_treats": sheet["pending_treats"],
                "score": breakdown["total"],
                "breakdown": breakdown,
                "is_holder": pid == holder,
            })
        targets: List[List[Dict[str, Any]]] = [[], [], []]
        give_ups: List[int] = []
        erase: List[Dict[str, Any]] = []
        if you is not None:
            sheet = state["players"][you]
            if stage in ("public", "naughty") and sheet["pending_treats"] > 0:
                erase = [_ref_dict(ref) for ref in erase_targets(sheet)]
            elif stage == "public":
                for slot in (0, 1):
                    if state["public_done"][you][slot] is None:
                        refs = legal_cells(sheet, state["public_dice"][slot])
                        targets[slot] = [_ref_dict(ref) for ref in refs]
                        if not refs:
                            give_ups.append(slot)
            elif stage == "naughty" and not state["naughty_done"].get(you):
                refs = legal_cells(sheet, state["naughty_die"], forced=True, zone=state["zone"])
                targets[2] = [_ref_dict(ref) for ref in refs]
        return {
            "game_id": "cat_sunday",
            "round": state["round"],
            "stage": stage,
            "naughty_signs": bool(state["config"].get("naughty_signs")),
            "signboards": [
                {"zone": board["zone"], "numbers": list(numbers)}
                for board, numbers in zip(SIGNBOARDS, state["signboards"])
            ],
            "step": state["step"],
            "you": you,
            "holder": holder,
            "turn_order": list(order),
            "rolled": list(state["dice"]) if you == holder and stage == "roll" else None,
            "public_dice": list(state["public_dice"]),
            "naughty_die": state["naughty_die"] if revealed else None,
            "zone": state["zone"],
            "zone_options": list(state["zone_options"]) if revealed else [],
            "end_triggered": state["end_triggered"],
            "end_reason": copy.deepcopy(state["end_reason"]),
            "ready": list(state["ready"]),
            "round_log": copy.deepcopy(state["last_round_log"] if review else state["round_log"]),
            "winners": list(state["winners"]),
            "game_over": state["game_over"],
            "legal_actions": CatSundayGame.get_legal_actions(state, viewer_id),
            "targets": targets,
            "give_ups": give_ups,
            "erase_targets": erase,
            "players": players,
            "sheet_spec": copy.deepcopy(SHEET),
            "hint": _build_hint(state, you),
        }

    @staticmethod
    def bot_move(state: Dict[str, Any], bot_id: str) -> Optional[Dict[str, Any]]:
        _ensure_signs(state)
        legal = CatSundayGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        sheet = state["players"][bot_id]
        rng = _bot_rng(state, bot_id)
        base: Dict[str, Any] = {"step": state["step"]}
        if "erase" in legal:
            choice = best_erase(sheet)
            if choice is None:
                return {**base, "type": "decline_treat"}
            zone, facility, cell = choice[1]
            return {**base, "type": "erase", "zone": zone, "facility": facility, "cell": cell}
        if "choose_naughty" in legal:
            return {**base, "type": "choose_naughty", "die": choose_naughty(state, bot_id, rng)}
        if "choose_zone" in legal:
            return {**base, "type": "choose_zone", "zone": choose_zone(state, bot_id, rng)}
        if state["stage"] == "public":
            plan = plan_public(sheet, state["public_dice"], state["public_done"][bot_id], rng=rng)
            if plan["moves"]:
                slot, (zone, facility, cell) = plan["moves"][0]
                return {**base, "type": "place", "die": slot, "zone": zone, "facility": facility, "cell": cell}
            slot = plan["give_ups"][0] if plan["give_ups"] else next(
                index for index in (0, 1) if state["public_done"][bot_id][index] is None
            )
            return {**base, "type": "give_up", "die": slot}
        if state["stage"] == "naughty":
            plan = plan_forced(sheet, state["naughty_die"], state["zone"], limit=1, rng=rng)
            if plan["ranked"]:
                zone, facility, cell = plan["ranked"][0][1]
                return {**base, "type": "place", "die": 2, "zone": zone, "facility": facility, "cell": cell}
        return {**base, "type": legal[0]}

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
