"""Formula D — basic race rules on original circuits.

Implements the beginner rulebook: formation and start rolls on the black d20,
six gears with their own dice, gear shifting (one step up, or down with wear
points for skipped gears), three lanes with blocking and lane changes on the
straights, corner stop requirements with overshoot penalties, braking, collision
checks, engine strain checks, elimination at 0 WP, multi-lap races, a pause at
the end of every round and a confirmed final ranking.

Advanced rules (weather, tyres, slipstreaming, pit stops, team races) are out
of scope. Track data lives in game/assets/formula_d/tracks.json.
"""
from __future__ import annotations

import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks

TRACK_DATA = json.loads(
    (Path(__file__).parent / "assets" / "formula_d" / "tracks.json").read_text(encoding="utf-8")
)
TRACKS: Dict[str, Dict] = TRACK_DATA["tracks"]
TRACK_IDS: Tuple[str, ...] = tuple(TRACKS)

START_WP = 18
MAX_PLAYERS = 10
BLACK_DIE = 20
COLLISION_THRESHOLD = 4
ENGINE_THRESHOLD = 4
MAX_LANE_CHANGES = 2

# Face distributions of the six gear dice (rulebook movement table).
GEAR_DICE: Dict[int, List[int]] = {
    1: [1, 1, 2, 2],
    2: [2, 3, 3, 4, 4, 4],
    3: [4, 5, 6, 6, 7, 7, 8, 8],
    4: [7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12],
    5: [value for value in range(11, 21) for _ in range(2)],
    6: [value for value in range(21, 31) for _ in range(3)],
}
GEAR_DIE_SIDES = {1: "d4", 2: "d6", 3: "d8", 4: "d12", 5: "d20", 6: "d30"}
GEAR_MAX = {gear: max(faces) for gear, faces in GEAR_DICE.items()}

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "track": {"enum": list(TRACK_IDS)},
        "laps": {"type": "integer", "minimum": 1, "maximum": 3},
        "seed": {"type": "integer"},
    },
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["shift", "move", "next_round", "confirm_end"]},
        "step": {"type": "integer"},
        "gear": {"type": "integer", "minimum": 1, "maximum": 6},
        "cell": {"type": "integer", "minimum": 0},
        "steps": {"type": "integer", "minimum": 0},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


def _tuples(value):
    if isinstance(value, (list, tuple)):
        return tuple(_tuples(item) for item in value)
    return value


def _rng(state: Dict) -> random.Random:
    generator = random.Random()
    generator.setstate(_tuples(state["_rng"]))
    return generator


def _save_rng(state: Dict, generator: random.Random) -> None:
    state["_rng"] = generator.getstate()


def _roll_gear(generator: random.Random, gear: int) -> int:
    return generator.choice(GEAR_DICE[gear])


def _roll_black(generator: random.Random) -> int:
    return generator.randint(1, BLACK_DIE)


def shift_cost(current: int, target: int) -> Optional[int]:
    """WP cost of changing gear, or None when the shift is not allowed."""
    if target == current or target == current + 1:
        return 0
    if target > current + 1:
        return None
    skipped = current - target - 1
    if skipped > 3:
        return None
    return skipped


def _graph(track_id: str) -> Dict:
    """Forward transitions for one track, cached per process."""
    cached = _GRAPH_CACHE.get(track_id)
    if cached is not None:
        return cached
    track = TRACKS[track_id]
    cells = track["cells"]
    segments = track["segments"]
    lanes = track["lanes"]
    by_seg = {(cell["seg"], cell["idx"], cell["lane"]): cell["id"] for cell in cells}
    ahead: Dict[int, int] = {}
    for lane_ids in track["lane_cells"]:
        count = len(lane_ids)
        for index, cell_id in enumerate(lane_ids):
            ahead[cell_id] = lane_ids[(index + 1) % count]

    def next_row(seg: int, idx: int, lane: int) -> Optional[int]:
        info = segments[seg]
        if idx + 1 < info["rows"]:
            return by_seg.get((seg, idx + 1, lane))
        return by_seg.get(((seg + 1) % len(segments), 0, lane))

    forward: Dict[int, List[Tuple[int, int]]] = {}
    for cell in cells:
        cell_id, lane = cell["id"], cell["lane"]
        if cell["corner"] is not None:
            # Inside a corner a car keeps its lane; that also covers leaving it.
            forward[cell_id] = [(ahead[cell_id], 0)]
            continue
        options = []
        for target_lane in (lane, lane - 1, lane + 1):
            if 0 <= target_lane < lanes:
                target = next_row(cell["seg"], cell["idx"], target_lane)
                if target is not None:
                    options.append((target, target_lane - lane))
        forward[cell_id] = options
    graph = {"forward": forward, "ahead": ahead, "by_seg": by_seg}
    _GRAPH_CACHE[track_id] = graph
    return graph


_GRAPH_CACHE: Dict[str, Dict] = {}


def _occupancy(state: Dict, exclude: Optional[str] = None) -> Dict[int, str]:
    taken: Dict[int, str] = {}
    for player_id, player in state["players"].items():
        if player_id == exclude or not player["on_track"]:
            continue
        taken[player["cell"]] = player_id
    return taken


def _collision_neighbors(state: Dict, player_id: str, cell_id: int) -> List[str]:
    """Cars beside the cell or directly ahead of it, in a stable order."""
    track = TRACKS[state["config"]["track"]]
    graph = _graph(state["config"]["track"])
    cell = track["cells"][cell_id]
    taken = _occupancy(state, exclude=player_id)
    found: List[str] = []
    ahead = graph["ahead"].get(cell_id)
    if ahead in taken:
        found.append(taken[ahead])
    if cell["corner"] is None:
        for lane in (cell["lane"] - 1, cell["lane"] + 1):
            if 0 <= lane < track["lanes"]:
                side = graph["by_seg"].get((cell["seg"], cell["idx"], lane))
                if side in taken and taken[side] not in found:
                    found.append(taken[side])
    return found


def _reachable(graph: Dict, start: int, steps: int, occupied: Dict[int, str]) -> Dict[int, Dict[int, List[int]]]:
    """Cells reachable in exactly 1..steps moves.

    Lane changes are monotone within one move and limited to two, so a car
    cannot zig-zag to waste spaces.
    """
    found: Dict[int, Dict[int, List[int]]] = {}
    frontier: Dict[Tuple[int, int, int], List[int]] = {(start, 0, 0): [start]}
    for step in range(1, steps + 1):
        following: Dict[Tuple[int, int, int], List[int]] = {}
        for (cell_id, direction, changes), path in frontier.items():
            for target, delta in graph["forward"][cell_id]:
                if target in occupied:
                    continue
                if delta == 0:
                    key = (target, direction, changes)
                else:
                    if direction not in (0, delta) or changes + 1 > MAX_LANE_CHANGES:
                        continue
                    key = (target, delta, changes + 1)
                if key not in following:
                    following[key] = path + [target]
        for (cell_id, _, _), path in following.items():
            found.setdefault(cell_id, {}).setdefault(step, path)
        frontier = following
        if not frontier:
            break
    return found


def _preview_move(state: Dict, player_id: str, path: List[int], roll: int) -> Dict:
    """Deterministic effects of moving along a path (no dice are rolled)."""
    track = TRACKS[state["config"]["track"]]
    cells = track["cells"]
    length = track["length"]
    player = state["players"][player_id]
    stops = dict(player["corner_stops"])
    previous = path[0]
    dist_gain = 0.0
    overshoots: List[Dict] = []
    exited = False
    eliminated = False
    for step, cell_id in enumerate(path[1:], start=1):
        delta = cells[cell_id]["p"] - cells[previous]["p"]
        if delta <= 0:
            delta += length
        dist_gain += delta
        corner_a = cells[previous]["corner"]
        corner_b = cells[cell_id]["corner"]
        if corner_a is not None and corner_b != corner_a:
            segment = track["segments"][corner_a]
            need = segment["stops"]
            have = stops.pop(str(corner_a), 0)
            exited = True
            if have < need:
                penalty = (len(path) - 1) - step + 1
                fatal = (need == 2 and have == 0) or (need == 3 and have <= 1)
                overshoots.append({
                    "corner": corner_a, "name": segment["name"], "have": have,
                    "need": need, "penalty": penalty, "eliminate": fatal,
                })
                eliminated = eliminated or fatal
        previous = cell_id
    stop = None
    end_corner = cells[path[-1]]["corner"]
    if end_corner is not None and not exited:
        segment = track["segments"][end_corner]
        need = segment["stops"]
        have = stops.get(str(end_corner), 0)
        if have < need:
            stops[str(end_corner)] = have + 1
            stop = {"corner": end_corner, "name": segment["name"], "count": have + 1, "need": need}
    return {
        "dist_gain": round(dist_gain, 4),
        "brake": max(0, roll - (len(path) - 1)),
        "overshoots": overshoots,
        "overshoot": sum(item["penalty"] for item in overshoots),
        "eliminate": eliminated,
        "stops": stops,
        "stop": stop,
        "finish": player["dist"] + dist_gain >= player["target"] - 1e-6,
    }


def _build_options(state: Dict, player_id: str, roll: int) -> List[Dict]:
    """Legal destinations for this roll, with their braking cost and preview."""
    graph = _graph(state["config"]["track"])
    player = state["players"][player_id]
    occupied = _occupancy(state, exclude=player_id)
    start = player["cell"]
    reachable = _reachable(graph, start, roll, occupied)
    options: List[Dict] = []
    for cell_id, by_steps in reachable.items():
        for steps, path in by_steps.items():
            preview = _preview_move(state, player_id, path, roll)
            options.append({
                "cell": cell_id, "steps": steps, "path": path,
                "brake": preview["brake"], "overshoot": preview["overshoot"],
                "overshoots": preview["overshoots"], "eliminate": preview["eliminate"],
                "stop": preview["stop"], "dist_gain": preview["dist_gain"],
                "finish": preview["finish"], "preview": preview,
            })
    options.sort(key=lambda option: (-option["steps"], option["cell"]))
    if not options:
        # Boxed in on every lane: the car has to stay put and brake the whole roll.
        path = [start]
        preview = _preview_move(state, player_id, path, roll)
        return [{
            "cell": start, "steps": 0, "path": path, "brake": preview["brake"],
            "overshoot": 0, "overshoots": [], "eliminate": False, "stop": None,
            "dist_gain": 0.0, "finish": False, "preview": preview,
        }]
    # Voluntary braking may never spend the last WP; when nothing is affordable
    # the car must move as far as it can and pay what it has.
    affordable = [option for option in options if option["brake"] <= player["wp"] - 1]
    if affordable:
        return affordable
    furthest = max(option["steps"] for option in options)
    return [option for option in options if option["steps"] == furthest]


def _damage(state: Dict, player_id: str, amount: int, reason: str) -> None:
    player = state["players"][player_id]
    if not player["on_track"] or amount <= 0:
        return
    player["wp"] = max(0, player["wp"] - amount)
    player["stats"][reason] = player["stats"].get(reason, 0) + amount
    player["stats"]["wp_lost"] += amount


def _eliminate(state: Dict, player_id: str, reason: str) -> None:
    player = state["players"][player_id]
    if not player["on_track"] or player["finished"]:
        return
    player["on_track"] = False
    player["eliminated"] = True
    player["eliminated_reason"] = reason
    player["eliminated_round"] = state["round"]
    state["eliminated_order"].append(player_id)


def _apply_move(state: Dict, player_id: str, option: Dict, generator: random.Random) -> None:
    track = TRACKS[state["config"]["track"]]
    cells = track["cells"]
    player = state["players"][player_id]
    entry = state["turn"]
    path = option["path"]
    preview = option["preview"]
    wp_before = player["wp"]

    for item in preview["overshoots"]:
        _damage(state, player_id, item["penalty"], "overshoot_wp")
        player["stats"]["overshoots"] += 1
    brake = min(preview["brake"], player["wp"])
    _damage(state, player_id, brake, "brake_wp")

    collisions = []
    for other_id in _collision_neighbors(state, player_id, path[-1]):
        their_roll = _roll_black(generator)
        their_loss = 1 if their_roll <= COLLISION_THRESHOLD else 0
        my_roll = _roll_black(generator)
        my_loss = 1 if my_roll <= COLLISION_THRESHOLD else 0
        _damage(state, other_id, their_loss, "collision_wp")
        _damage(state, player_id, my_loss, "collision_wp")
        if their_loss or my_loss:
            state["players"][other_id]["stats"]["collisions"] += 1
            player["stats"]["collisions"] += 1
        collisions.append({
            "player_id": other_id, "their_roll": their_roll, "their_loss": their_loss,
            "my_roll": my_roll, "my_loss": my_loss,
        })

    motor = None
    gear, roll = entry["gear"], entry["roll"]
    if (gear == 5 and roll == GEAR_MAX[5]) or (gear == 6 and roll == GEAR_MAX[6]):
        my_roll = _roll_black(generator)
        my_loss = 1 if my_roll <= ENGINE_THRESHOLD else 0
        _damage(state, player_id, my_loss, "engine_wp")
        others = []
        for other_id, other in state["players"].items():
            if other_id != player_id and other["on_track"] and other["gear"] in (5, 6):
                other_roll = _roll_black(generator)
                other_loss = 1 if other_roll <= ENGINE_THRESHOLD else 0
                _damage(state, other_id, other_loss, "engine_wp")
                others.append({"player_id": other_id, "roll": other_roll, "loss": other_loss})
        motor = {"roll": my_roll, "loss": my_loss, "others": others}

    player["cell"] = path[-1]
    player["lane"] = cells[path[-1]]["lane"]
    player["dist"] = round(player["dist"] + preview["dist_gain"], 4)
    player["corner_stops"] = preview["stops"]
    player["arrived"] = state["arrival_seq"]
    state["arrival_seq"] += 1
    player["stats"]["spaces"] += len(path) - 1
    player["stats"]["top_gear"] = max(player["stats"]["top_gear"], gear)
    player["stats"]["best_roll"] = max(player["stats"]["best_roll"], roll or 0)

    entry.update({
        "from_cell": path[0], "to_cell": path[-1], "steps": len(path) - 1,
        "brake": brake, "overshoots": preview["overshoots"], "stop": preview["stop"],
        "collisions": collisions, "motor": motor,
        "wp_before": wp_before, "wp_after": player["wp"],
        "dist_gain": preview["dist_gain"],
    })

    if preview["finish"]:
        player["finished"] = True
        player["on_track"] = False
        player["finish_round"] = state["round"]
        state["finish_order"].append(player_id)
        player["place"] = len(state["finish_order"])
        entry["finished"] = True
        entry["place"] = player["place"]
    elif preview["eliminate"]:
        _eliminate(state, player_id, "overshoot")
        entry["eliminated"] = True
        entry["eliminated_reason"] = "overshoot"
    if player["wp"] <= 0 and player["on_track"]:
        _eliminate(state, player_id, "wear")
        entry["eliminated"] = True
        entry["eliminated_reason"] = "wear"

    # Collision and engine checks can also finish off other cars.
    for other_id, other in state["players"].items():
        if other["on_track"] and other["wp"] <= 0:
            _eliminate(state, other_id, "wear")
    state["last_move"] = {"player_id": player_id, "path": list(path), "round": state["round"]}


def _begin_turn(state: Dict, generator: random.Random) -> None:
    while state["queue_index"] < len(state["queue"]):
        player_id = state["queue"][state["queue_index"]]
        player = state["players"][player_id]
        if not player["on_track"]:
            state["queue_index"] += 1
            continue
        entry = {
            "player_id": player_id, "round": state["round"],
            "start_roll": None, "start_kind": None,
            "gear_from": player["gear"], "gear": player["gear"], "shift_cost": 0,
            "die": None, "roll": None,
            "from_cell": player["cell"], "to_cell": player["cell"], "steps": 0,
            "brake": 0, "overshoots": [], "stop": None,
            "collisions": [], "motor": None,
            "wp_before": player["wp"], "wp_after": player["wp"],
            "dist_gain": 0.0, "finished": False, "place": None,
            "eliminated": False, "eliminated_reason": None,
        }
        state["turn"] = entry
        state["pending"] = player_id
        if not player["started"]:
            player["started"] = True
            start_roll = _roll_black(generator)
            entry["start_roll"] = start_roll
            entry["gear"] = 1
            player["gear"] = 1
            if start_roll == 1:
                entry["start_kind"] = "stall"
                player["stats"]["stalls"] += 1
                player["stalled"] = True
                _finish_turn(state, generator)
                return
            if start_roll >= 17:
                entry["start_kind"] = "great"
                entry["roll"] = 4
            else:
                entry["start_kind"] = "normal"
                entry["die"] = GEAR_DIE_SIDES[1]
                entry["roll"] = _roll_gear(generator, 1)
            state["phase"] = "move"
            state["move_options"] = _build_options(state, player_id, entry["roll"])
            return
        if player.get("stalled"):
            # A stalled car joins in 1st gear next round, with no second start roll.
            player["stalled"] = False
            entry["gear"] = 1
            player["gear"] = 1
            entry["start_kind"] = "restart"
            entry["die"] = GEAR_DIE_SIDES[1]
            entry["roll"] = _roll_gear(generator, 1)
            state["phase"] = "move"
            state["move_options"] = _build_options(state, player_id, entry["roll"])
            return
        state["phase"] = "shift"
        state["move_options"] = []
        return
    _end_round(state)


def _finish_turn(state: Dict, generator: random.Random) -> None:
    entry = state["turn"]
    if entry is not None:
        entry["wp_after"] = state["players"][entry["player_id"]]["wp"]
        state["round_entries"].append(entry)
    state["turn"] = None
    state["pending"] = None
    state["move_options"] = []
    state["queue_index"] += 1
    _begin_turn(state, generator)


def _next_car(state: Dict, generator: random.Random) -> None:
    _begin_turn(state, generator)


def _queue_order(state: Dict) -> List[str]:
    players = state["players"]
    racing = [player_id for player_id in state["order"] if players[player_id]["on_track"]]
    if state["round"] == 1:
        racing.sort(key=lambda player_id: (players[player_id]["grid"],))
    else:
        racing.sort(key=lambda player_id: (
            -players[player_id]["dist"], -players[player_id]["gear"],
            players[player_id]["lane"], players[player_id]["arrived"],
        ))
    return racing


def _start_round(state: Dict, generator: random.Random) -> None:
    state["phase"] = "shift"
    state["queue"] = _queue_order(state)
    state["queue_index"] = 0
    state["round_entries"] = []
    state["ready"] = []
    state["turn"] = None
    state["pending"] = None
    state["move_options"] = []
    _begin_turn(state, generator)


def _finalize(state: Dict) -> None:
    players = state["players"]
    standings = []
    for player_id in state["finish_order"]:
        player = players[player_id]
        standings.append({
            "player_id": player_id, "place": len(standings) + 1, "status": "finished",
            "round": player["finish_round"], "dist": player["dist"], "wp": player["wp"],
            "stats": copy.deepcopy(player["stats"]),
        })
    eliminated = sorted(state["eliminated_order"], key=lambda player_id: -players[player_id]["dist"])
    for player_id in eliminated:
        player = players[player_id]
        standings.append({
            "player_id": player_id, "place": len(standings) + 1, "status": "eliminated",
            "round": player["eliminated_round"], "dist": player["dist"], "wp": player["wp"],
            "reason": player["eliminated_reason"], "stats": copy.deepcopy(player["stats"]),
        })
    state["standings"] = standings
    state["winners"] = [standings[0]["player_id"]] if standings else []
    state["ready"] = []
    state["phase"] = "final_review"


def _end_round(state: Dict) -> None:
    state["turn"] = None
    state["pending"] = None
    state["move_options"] = []
    state["history"].append({"round": state["round"], "entries": state["round_entries"]})
    state["history"] = state["history"][-6:]
    state["ready"] = []
    if any(player["on_track"] for player in state["players"].values()):
        state["phase"] = "round_over"
    else:
        _finalize(state)


def _formation(generator: random.Random, player_ids: List[str]) -> Tuple[List[str], Dict[str, int]]:
    """Roll the black die for the grid, slot by slot.

    A tie for the slot on offer means nobody is placed and every unplaced
    driver rolls again, which keeps the order well defined.
    """
    unplaced = list(player_ids)
    order: List[str] = []
    rolls: Dict[str, int] = {}
    while unplaced:
        current = {player_id: _roll_black(generator) for player_id in unplaced}
        best = max(current.values())
        leaders = [player_id for player_id in unplaced if current[player_id] == best]
        if len(leaders) == 1:
            leader = leaders[0]
            order.append(leader)
            rolls[leader] = best
            unplaced.remove(leader)
    return order, rolls


def _register_routes(app) -> None:
    from fastapi.staticfiles import StaticFiles

    app.mount(
        "/static/formula_d",
        StaticFiles(directory=str(Path(__file__).parent / "assets" / "formula_d")),
        name="formula_d_assets",
    )


def _bot_option(state: Dict, player_id: str, options: List[Dict], gear: int) -> Tuple[float, Optional[Dict]]:
    track = TRACKS[state["config"]["track"]]
    graph = _graph(state["config"]["track"])
    player = state["players"][player_id]
    best: Optional[Dict] = None
    best_score = float("-inf")
    for option in options:
        score = option["dist_gain"] - 1.7 * (option["brake"] + option["overshoot"])
        if option["eliminate"]:
            score -= 200.0
        if option["finish"]:
            score += 1000.0
        if option["stop"]:
            score += 3.0
        score -= 0.9 * len(_collision_neighbors(state, player_id, option["cell"]))
        # Keep room in the lane ahead so the next turn is not boxed in.
        free = 0
        cell_id = option["cell"]
        for _ in range(4):
            cell_id = graph["ahead"][cell_id]
            if cell_id in _occupancy(state, exclude=player_id):
                break
            free += 1
        score += 0.2 * free
        # Prefer the lane that will be shortest through the next corner.
        cell = track["cells"][option["cell"]]
        corner = track["corners"][0]
        for candidate in track["corners"]:
            if candidate["p0"] > cell["p"] + 0.01:
                corner = candidate
                break
        if corner["shortest_lane"] == cell["lane"]:
            score += 0.5
        if player["wp"] - option["brake"] - option["overshoot"] <= 3:
            score -= 2.0
        if gear >= 5 and not option["finish"]:
            score -= 0.6
        if score > best_score:
            best, best_score = option, score
    return best_score, best


def _gear_options(state: Dict, player_id: str) -> List[Dict]:
    """Every gear with its shift cost and whether the driver can take it."""
    player = state["players"][player_id]
    rows = []
    for gear in range(1, 7):
        cost = shift_cost(player["gear"], gear)
        rows.append({
            "gear": gear, "cost": cost, "allowed": cost is not None and cost < player["wp"],
            "die": GEAR_DIE_SIDES[gear], "min": min(GEAR_DICE[gear]), "max": max(GEAR_DICE[gear]),
        })
    return rows


def _advice(state: Dict) -> Optional[Dict]:
    """Ranked options for the pending driver, used by the Hint dialog."""
    phase = state["phase"]
    player_id = state["pending"]
    if not player_id or phase not in ("shift", "move"):
        return None
    player = state["players"][player_id]
    if phase == "shift":
        rows = []
        for gear in range(1, 7):
            cost = shift_cost(player["gear"], gear)
            if cost is None or cost >= player["wp"]:
                continue
            faces = sorted(set(GEAR_DICE[gear]))
            gain = 0.0
            wear_faces = 0
            worst_wear = 0
            eliminate = False
            score_total = 0.0
            for face in faces:
                options = _build_options(state, player_id, face)
                score, option = _bot_option(state, player_id, options, gear)
                score_total += score / len(faces)
                gain += option["dist_gain"] / len(faces)
                wear = option["overshoot"] + option["brake"]
                if wear:
                    wear_faces += 1
                    worst_wear = max(worst_wear, wear)
                eliminate = eliminate or option["eliminate"]
            rows.append({
                "gear": gear, "cost": cost, "die": GEAR_DIE_SIDES[gear],
                "min": min(GEAR_DICE[gear]), "max": max(GEAR_DICE[gear]),
                "avg_gain": round(gain, 1), "faces": len(faces), "wear_faces": wear_faces,
                "worst_wear": worst_wear, "eliminate": eliminate,
                "risk": "eliminate" if eliminate else "wear" if wear_faces else "safe",
                "score": round(score_total - 1.5 * cost, 2),
            })
        rows.sort(key=lambda row: -row["score"])
        return {"phase": "shift", "player_id": player_id, "options": rows}

    gear = state["turn"]["gear"]
    rows = []
    for option in state["move_options"]:
        score, _ = _bot_option(state, player_id, [option], gear)
        rows.append({
            "cell": option["cell"], "steps": option["steps"], "brake": option["brake"],
            "overshoot": option["overshoot"], "eliminate": option["eliminate"],
            "stop": option["stop"], "finish": option["finish"], "dist_gain": option["dist_gain"],
            "neighbors": len(_collision_neighbors(state, player_id, option["cell"])),
            "lane": TRACKS[state["config"]["track"]]["cells"][option["cell"]]["lane"],
            "corner": TRACKS[state["config"]["track"]]["cells"][option["cell"]]["corner"],
            "score": round(score, 2),
        })
    rows.sort(key=lambda row: -row["score"])
    return {"phase": "move", "player_id": player_id, "options": rows}


def _bot_gear(state: Dict, player_id: str) -> int:
    player = state["players"][player_id]
    current = player["gear"]
    best_gear = current
    best_score = float("-inf")
    for gear in range(1, 7):
        cost = shift_cost(current, gear)
        if cost is None or cost >= player["wp"]:
            continue
        total = 0.0
        faces = sorted(set(GEAR_DICE[gear]))
        for face in faces:
            options = _build_options(state, player_id, face)
            score, _ = _bot_option(state, player_id, options, gear)
            total += score / len(faces)
        total -= 1.5 * cost
        if gear >= 5:
            total -= 0.3
        if total > best_score + 1e-6:
            best_gear, best_score = gear, total
    return best_gear


class FormulaDGame:
    game_id = "formula_d"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_delay_ms=450,
        notify_confirmed_end=True,
        register_routes=_register_routes,
    )
    min_players = 1
    max_players = MAX_PLAYERS

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Formula D needs a valid configuration")
        if not 1 <= len(players) <= MAX_PLAYERS:
            raise ValueError("Formula D needs 1 to 10 players")
        player_ids = [player["player_id"] for player in players]
        if len(set(player_ids)) != len(player_ids):
            raise ValueError("Players must be distinct")
        track_id = config.get("track", TRACK_IDS[0])
        track = TRACKS[track_id]
        laps = config.get("laps") or track["laps"]
        if len(players) > len(track["grid"]):
            raise ValueError("Not enough grid slots on this track")
        generator = random.Random(config.get("seed"))
        order, formation_rolls = _formation(generator, player_ids)
        state = {
            "game_id": FormulaDGame.game_id,
            "config": {"track": track_id, "laps": laps},
            "player_meta": copy.deepcopy(players),
            "order": order,
            "formation_rolls": formation_rolls,
            "players": {},
            "round": 1,
            "step": 0,
            "phase": "shift",
            "pending": None,
            "queue": [],
            "queue_index": 0,
            "turn": None,
            "move_options": [],
            "last_move": None,
            "round_entries": [],
            "history": [],
            "ready": [],
            "finish_order": [],
            "eliminated_order": [],
            "standings": [],
            "winners": [],
            "arrival_seq": 0,
            "game_over": False,
        }
        for index, player_id in enumerate(order):
            cell_id = track["grid"][index]["cell"]
            cell = track["cells"][cell_id]
            state["players"][player_id] = {
                "grid": index,
                "cell": cell_id,
                "lane": cell["lane"],
                "dist": round(cell["p"] - track["length"], 4),
                "target": round(laps * track["length"], 4),
                "gear": 1,
                "wp": START_WP,
                "corner_stops": {},
                "started": False,
                "stalled": False,
                "arrived": index,
                "on_track": True,
                "finished": False,
                "finish_round": None,
                "place": None,
                "eliminated": False,
                "eliminated_reason": None,
                "eliminated_round": None,
                "stats": {
                    "wp_lost": 0, "overshoot_wp": 0, "brake_wp": 0, "collision_wp": 0,
                    "engine_wp": 0, "shift_wp": 0, "overshoots": 0, "collisions": 0,
                    "stalls": 0, "spaces": 0, "top_gear": 1, "best_roll": 0,
                },
            }
        _save_rng(state, generator)
        _start_round(state, generator)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        phase = state["phase"]
        if phase in ("shift", "move"):
            return [phase] if state["pending"] == player_id else []
        if phase == "round_over":
            return [] if player_id in state["ready"] else ["next_round"]
        if phase == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if action["step"] != state["step"]:
            return [], "This decision is no longer available"
        kind = action["type"]
        if kind not in FormulaDGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        generator = _rng(state)
        player = state["players"][player_id]

        if kind == "shift":
            if "gear" not in action:
                return [], "Invalid action"
            target = action["gear"]
            cost = shift_cost(player["gear"], target)
            if cost is None:
                return [], "You can only go up one gear, or down at most four"
            if cost >= player["wp"]:
                return [], "Not enough wear points for that downshift"
            player["gear"] = target
            _damage(state, player_id, cost, "shift_wp")
            entry = state["turn"]
            entry["gear"] = target
            entry["shift_cost"] = cost
            entry["die"] = GEAR_DIE_SIDES[target]
            entry["roll"] = _roll_gear(generator, target)
            state["phase"] = "move"
            state["move_options"] = _build_options(state, player_id, entry["roll"])

        elif kind == "move":
            if "cell" not in action or "steps" not in action:
                return [], "Invalid action"
            option = next(
                (item for item in state["move_options"]
                 if item["cell"] == action["cell"] and item["steps"] == action["steps"]),
                None,
            )
            if option is None:
                return [], "That destination is not reachable with this roll"
            _apply_move(state, player_id, option, generator)
            _finish_turn(state, generator)

        elif kind == "next_round":
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                state["round"] += 1
                _start_round(state, generator)

        elif kind == "confirm_end":
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                state["phase"] = "game_over"
                state["game_over"] = True

        state["step"] += 1
        _save_rng(state, generator)
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        track = TRACKS[state["config"]["track"]]
        laps = state["config"]["laps"]
        length = track["length"]
        places = {row["player_id"]: row["place"] for row in state["standings"]}
        players = []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            lap = min(laps, max(1, int(player["dist"] // length) + 1))
            players.append({
                **meta,
                "grid": player["grid"],
                "cell": player["cell"],
                "lane": player["lane"],
                "dist": player["dist"],
                "to_go": round(max(0.0, player["target"] - player["dist"]), 2),
                "lap": lap,
                "gear": player["gear"],
                "wp": player["wp"],
                "corner_stops": dict(player["corner_stops"]),
                "on_track": player["on_track"],
                "finished": player["finished"],
                "finish_round": player["finish_round"],
                "eliminated": player["eliminated"],
                "eliminated_reason": player["eliminated_reason"],
                "place": player["place"] if player["place"] else places.get(player_id),
                "stats": copy.deepcopy(player["stats"]),
                "ready": player_id in state["ready"],
                "queued": player_id in state["queue"][state["queue_index"]:],
            })
        options = [
            {key: value for key, value in option.items() if key != "preview"}
            for option in state["move_options"]
        ]
        return {
            "game_id": state["game_id"],
            "config": copy.deepcopy(state["config"]),
            "round": state["round"],
            "step": state["step"],
            "phase": state["phase"],
            "you": viewer_id,
            "legal_actions": FormulaDGame.get_legal_actions(state, viewer_id),
            "track": {
                "id": state["config"]["track"],
                "name": track["name"],
                "name_zh": track["name_zh"],
                "length": length,
                "laps": laps,
                "grid": track["grid"],
                "corners": [
                    {"id": corner["id"], "name": corner["name"], "stops": corner["stops"],
                     "shortest": corner["shortest"], "longest": corner["longest"],
                     "shortest_lane": corner["shortest_lane"], "p0": corner["p0"], "p1": corner["p1"]}
                    for corner in track["corners"]
                ],
                "segments": [
                    {"id": segment["id"], "kind": segment["kind"], "p0": segment["p0"], "p1": segment["p1"],
                     "rows": segment.get("rows"), "counts": segment.get("counts"),
                     "stops": segment.get("stops"), "name": segment.get("name")}
                    for segment in track["segments"]
                ],
            },
            "pending": state["pending"],
            "gear_options": _gear_options(state, state["pending"]) if state["pending"] and state["phase"] == "shift" else [],
            "advice": _advice(state),
            "queue": list(state["queue"]),
            "queue_index": state["queue_index"],
            "turn": copy.deepcopy(state["turn"]),
            "move_options": options,
            "last_move": copy.deepcopy(state["last_move"]),
            "round_entries": copy.deepcopy(state["round_entries"]),
            "history": copy.deepcopy(state["history"][-4:]),
            "ready": list(state["ready"]),
            "finish_order": list(state["finish_order"]),
            "standings": copy.deepcopy(state["standings"]),
            "winners": list(state["winners"]),
            "game_over": state["game_over"],
            "players": players,
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = FormulaDGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]
        action: Dict = {"type": kind, "step": state["step"]}
        if kind == "shift":
            action["gear"] = _bot_gear(state, bot_id)
        elif kind == "move":
            options = state["move_options"]
            if not options:
                return None
            _, option = _bot_option(state, bot_id, options, state["turn"]["gear"])
            if option is None:
                option = options[0]
            action["cell"] = option["cell"]
            action["steps"] = option["steps"]
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
