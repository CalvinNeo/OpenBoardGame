"""HEAT: Pedal to the Metal — base game, single race.

Implements the core rulebook: simultaneous gear shift and card play, resolution
in race order, Stress flips, Adrenaline, Cooldown, Boost, Slipstream, corner
speed limits with Heat payment and spin-outs, the cluttered-hand rule, the
end-of-round pause and the Hall of Fame ranking.

Track data lives in ``game/assets/heat/tracks.json``. Championship, Legends,
Garage upgrades, sponsors, events and weather are advanced modules and are not
implemented here.
"""
import copy
import itertools
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


TRACK_DATA = json.loads(
    (Path(__file__).parent / "assets" / "heat" / "tracks.json").read_text(encoding="utf-8")
)
TRACKS: Dict[str, Dict] = TRACK_DATA["tracks"]
TRACK_IDS: Tuple[str, ...] = tuple(TRACKS)

HAND_SIZE = 7
STRESS_TOTAL = 37
GEAR_COOLDOWN = {1: 3, 2: 1, 3: 0, 4: 0}
PLAYABLE = ("basic", "upgrade", "stress")
VALUED = ("basic", "upgrade")
DISCARDABLE = ("basic", "upgrade")
MAX_PLAYERS = 6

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
        "type": {"enum": ["plan", "discard", "react", "slipstream", "next_round", "confirm_end"]},
        "step": {"type": "integer"},
        "gear": {"type": "integer", "minimum": 1, "maximum": 4},
        "cards": {"type": "array", "items": {"type": "integer"}},
        "effect": {"enum": ["boost", "adrenaline_move", "cooldown", "adrenaline_cooldown"]},
        "cooldown": {"type": "integer", "minimum": 0, "maximum": 4},
        "slipstream": {"type": "boolean"},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
    "allOf": [{"if": {"properties": {"type": {"const": "plan"}}},
               "then": {"required": ["gear", "cards"]}}],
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


def _new_deck(generator: random.Random) -> List[Dict]:
    """12 Basic cards, the 0 and 5 Starting Upgrades, 3 Stress and 1 extra Heat."""
    cards: List[Dict] = []
    for value in (1, 2, 3, 4):
        for _ in range(3):
            cards.append({"id": len(cards), "kind": "basic", "value": value})
    cards.append({"id": len(cards), "kind": "upgrade", "value": 0})
    cards.append({"id": len(cards), "kind": "upgrade", "value": 5})
    for _ in range(3):
        cards.append({"id": len(cards), "kind": "stress", "value": None})
    cards.append({"id": len(cards), "kind": "heat", "value": None})
    generator.shuffle(cards)
    return cards


def _initial_to_go(track: Dict, laps: int, space: int) -> int:
    """Spaces left to the finish line, including the approach from the grid."""
    count = track["space_count"]
    return laps * count + (count - space)


def _occupancy(state: Dict, exclude: Optional[str] = None) -> Dict[int, set]:
    taken: Dict[int, set] = {}
    for player_id, player in state["players"].items():
        if player_id == exclude or not player["on_track"]:
            continue
        taken.setdefault(player["space"], set()).add(player["spot"])
    return taken


def _free_spot(taken: Dict[int, set], space: int) -> Optional[int]:
    """Race-line spot first, then the other one."""
    spots = taken.get(space, set())
    if 0 not in spots:
        return 0
    if 1 not in spots:
        return 1
    return None


def _place(state: Dict, player_id: str, space: int) -> int:
    """Park on `space`; when it is full fall back to the nearest space behind it."""
    player = state["players"][player_id]
    count = state["track"]["space_count"]
    taken = _occupancy(state, exclude=player_id)
    for back in range(count):
        candidate = (space - back) % count
        spot = _free_spot(taken, candidate)
        if spot is not None:
            player["space"], player["spot"] = candidate, spot
            return back
    raise ValueError("every spot on the track is occupied")


def _advance(state: Dict, player_id: str, steps: int) -> List[Dict]:
    """Move forward, applying blocking. Returns the corner lines crossed in order."""
    player = state["players"][player_id]
    track = state["track"]
    count = track["space_count"]
    corner_after = {corner["after"]: corner for corner in track["corners"]}
    crossed: List[Dict] = []
    for _ in range(steps):
        before = player["space"]
        if player["to_go"] > 0 and before in corner_after:
            crossed.append(corner_after[before])
        player["space"] = (before + 1) % count
        player["to_go"] -= 1
    back = _place(state, player_id, player["space"])
    if back:
        player["to_go"] += back
    player["finished"] = player["to_go"] <= 0
    player["finish_round"] = state["round"] if player["finished"] else None
    return crossed


def _move_back_before(state: Dict, player_id: str, space: int) -> int:
    """Spin-out placement: first free space before the corner line at `space`."""
    player = state["players"][player_id]
    count = state["track"]["space_count"]
    current = player["space"]
    past = (current - space) % count
    if past > count // 2:
        return 0  # already before that corner line
    taken = _occupancy(state, exclude=player_id)
    for back in range(count):
        candidate = (space - back) % count
        spot = _free_spot(taken, candidate)
        if spot is not None:
            moved = (current - candidate) % count
            player["space"], player["spot"] = candidate, spot
            player["to_go"] += moved
            return moved
    raise ValueError("every spot on the track is occupied")


def _draw(state: Dict, player: Dict, generator: random.Random, amount: int) -> List[Dict]:
    drawn: List[Dict] = []
    for _ in range(amount):
        if not player["deck"]:
            if not player["discard"]:
                break
            player["deck"] = player["discard"]
            player["discard"] = []
            generator.shuffle(player["deck"])
        drawn.append(player["deck"].pop())
    player["hand"].extend(drawn)
    return drawn


def _refill(state: Dict, player: Dict, generator: random.Random) -> None:
    """Step 9, after the single discard decision has been completed."""
    missing = HAND_SIZE - len(player["hand"])
    if missing <= 0:
        return
    _draw(state, player, generator, missing)


def _flip_basic(state: Dict, player: Dict, generator: random.Random, entry: Dict) -> Optional[Dict]:
    """Resolve a '?' symbol, including reshuffled cards, unless no Basic exists."""
    if not any(card["kind"] == "basic" for card in itertools.chain(player["deck"], player["discard"])):
        return None
    while player["deck"] or player["discard"]:
        if not player["deck"]:
            if not player["discard"]:
                return None
            player["deck"] = player["discard"]
            player["discard"] = []
            generator.shuffle(player["deck"])
        card = player["deck"].pop()
        if card["kind"] == "basic":
            return card
        player["discard"].append(card)
        entry["flips"].append(card)
    return None


def _pay_heat(state: Dict, player: Dict, amount: int) -> int:
    """Pay Heat: the cards leave the engine for the discard pile and cycle back later."""
    for _ in range(amount):
        player["discard"].append({"id": state["next_card_id"], "kind": "heat", "value": None})
        state["next_card_id"] += 1
    player["engine"] -= amount
    player["stats"]["heat_paid"] += amount
    return amount


def _gain_stress(state: Dict, player: Dict, amount: int) -> int:
    gained = 0
    for _ in range(amount):
        if state["stress_reserve"] <= 0:
            break
        state["stress_reserve"] -= 1
        player["hand"].append({"id": state["next_card_id"], "kind": "stress", "value": None})
        state["next_card_id"] += 1
        gained += 1
    return gained


def _can_slipstream(state: Dict, player_id: str) -> bool:
    """Next to or right behind another car, and the finish line stays uncrossed."""
    player = state["players"][player_id]
    if not player["on_track"] or player["to_go"] <= 2:
        return False
    count = state["track"]["space_count"]
    taken = _occupancy(state, exclude=player_id)
    ahead = (player["space"] + 1) % count
    return bool(taken.get(ahead)) or bool(taken.get(player["space"]))


def _react_options(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    turn = state["turn"]
    heat_in_hand = sum(1 for card in player["hand"] if card["kind"] == "heat")
    cooldown = 0 if turn.get("gear_cooldown_used") else GEAR_COOLDOWN[player["gear"]]
    adrenaline_cooldown = turn["adrenaline_available"] and not turn.get("adrenaline_cooldown_used")
    return {
        "boost": player["engine"] >= 1 and turn["boost"] is None,
        "adrenaline": turn["adrenaline_available"] and not turn["adrenaline_move"],
        "cooldown_max": min(cooldown, heat_in_hand),
        "adrenaline_cooldown_max": min(1 if adrenaline_cooldown else 0, heat_in_hand),
        "heat_in_hand": heat_in_hand,
        "engine": player["engine"],
        "slipstream": _can_slipstream(state, player_id),
    }


def _check_corners(state: Dict, player_id: str, entry: Dict) -> None:
    """Step 7. Pay Heat for every crossed corner, or spin out."""
    player = state["players"][player_id]
    for corner in entry["crossed"]:
        excess = entry["speed"] - corner["limit"]
        record = {"limit": corner["limit"], "excess": max(0, excess), "paid": 0, "spin": False}
        entry["corners"].append(record)
        if excess <= 0:
            continue
        paid = _pay_heat(state, player, min(excess, player["engine"]))
        record["paid"] = paid
        if paid == excess:
            continue
        record["spin"] = True
        entry["spin_out"] = True
        entry["spin_back"] = _move_back_before(state, player_id, corner["after"])
        player["finished"] = player["to_go"] <= 0
        player["finish_round"] = state["round"] if player["finished"] else None
        entry["stress_gained"] = _gain_stress(state, player, 1 if player["gear"] <= 2 else 2)
        player["gear"] = 1
        player["stats"]["spinouts"] += 1
        break


def _close_car(state: Dict, player_id: str, generator: random.Random) -> None:
    """Check corners, then offer step 8 before any cards are replenished."""
    player = state["players"][player_id]
    _check_corners(state, player_id, state["turn"])
    if any(card["kind"] in DISCARDABLE for card in player["hand"]):
        state["phase"] = "discard"
        state["pending"] = player_id
    else:
        _finish_car(state, player_id, generator)


def _finish_car(state: Dict, player_id: str, generator: random.Random) -> None:
    """Replenish the hand and hand over to the next car."""
    player = state["players"][player_id]
    entry = state["turn"]
    entry["to"] = [player["space"], player["spot"]]
    entry["to_go"] = player["to_go"]
    entry["moved"] = entry["to_go_from"] - player["to_go"]
    entry["finished"] = player["finished"]
    entry["gear"] = player["gear"]
    entry["engine"] = player["engine"]
    player["stats"]["top_speed"] = max(player["stats"]["top_speed"], entry["speed"])
    player["discard"].extend(entry["cards"])
    player["plan"] = None
    _refill(state, player, generator)
    state["round_entries"].append(entry)
    state["turn"] = None
    state["pending"] = None
    state["resolve_index"] += 1
    _next_car(state, generator)


def _cluttered_car(state: Dict, player_id: str, generator: random.Random) -> None:
    """Not enough playable cards: no movement, first gear, straight to step 9."""
    player = state["players"][player_id]
    entry = state["turn"]
    entry["cluttered"] = True
    player["gear"] = 1
    _finish_car(state, player_id, generator)


def _begin_car(state: Dict, player_id: str, generator: random.Random) -> None:
    """Steps 1 to 3 for one car, then either wait for a React or finish the turn."""
    player = state["players"][player_id]
    plan = player["plan"]
    entry = {
        "player_id": player_id,
        "round": state["round"],
        "gear_from": player["gear"],
        "gear": plan["gear"],
        "shift_heat": 0,
        "cards": [],
        "flips": [],
        "speed": 0,
        "from": [player["space"], player["spot"]],
        "to": None,
        "to_go_from": player["to_go"],
        "to_go": player["to_go"],
        "moved": 0,
        "boost": None,
        "adrenaline_available": player_id in state["adrenaline_pids"],
        "adrenaline_move": False,
        "cooldown": 0,
        "gear_cooldown_used": False,
        "adrenaline_cooldown_used": False,
        "slipstream": False,
        "discarded": [],
        "crossed": [],
        "corners": [],
        "spin_out": False,
        "spin_back": 0,
        "stress_gained": 0,
        "cluttered": False,
        "finished": False,
        "engine": player["engine"],
    }
    state["turn"] = entry
    if abs(plan["gear"] - player["gear"]) == 2:
        _pay_heat(state, player, 1)
        entry["shift_heat"] = 1
    player["gear"] = plan["gear"]

    by_id = {card["id"]: card for card in player["hand"]}
    playable_in_hand = sum(1 for card in player["hand"] if card["kind"] in PLAYABLE)
    played = [by_id[card_id] for card_id in plan["cards"]]
    for card in played:
        player["hand"].remove(card)
    entry["cards"] = list(played)
    if playable_in_hand < plan["gear"]:
        _cluttered_car(state, player_id, generator)
        return

    valued = [card for card in played if card["kind"] in VALUED]
    for card in played:
        if card["kind"] != "stress":
            continue
        flipped = _flip_basic(state, player, generator, entry)
        if flipped is not None:
            entry["cards"].append(flipped)
            valued.append(flipped)
        player["stats"]["stress_flips"] += 1
    entry["speed"] = sum(card["value"] for card in valued)
    entry["crossed"] = _advance(state, player_id, entry["speed"])

    options = _react_options(state, player_id)
    if _has_reactions(options):
        state["phase"] = "react"
        state["pending"] = player_id
    else:
        _end_react(state, player_id, generator)


def _next_car(state: Dict, generator: random.Random) -> None:
    while state["resolve_index"] < len(state["resolve_queue"]):
        player_id = state["resolve_queue"][state["resolve_index"]]
        if state["players"][player_id]["on_track"] and not state["players"][player_id]["finished"]:
            _begin_car(state, player_id, generator)
            return
        state["resolve_index"] += 1
    _end_round(state)


def _end_round(state: Dict) -> None:
    """Finished cars leave the track in order. Everyone else reviews the round."""
    players = state["players"]
    finishers = [player_id for player_id in state["order"]
                 if players[player_id]["finished"] and players[player_id]["on_track"]]
    finishers.sort(key=lambda player_id: (players[player_id]["to_go"], players[player_id]["spot"]))
    for player_id in finishers:
        player = players[player_id]
        player["on_track"] = False
        state["standings"].append({
            "player_id": player_id,
            "place": len(state["standings"]) + 1,
            "round": player["finish_round"],
            "overshoot": -player["to_go"],
            "stats": copy.deepcopy(player["stats"]),
        })
    state["ready"] = []
    if all(not player["on_track"] for player in players.values()):
        state["phase"] = "final_review"
        state["winners"] = [state["standings"][0]["player_id"]]
    else:
        state["phase"] = "round_over"


def _start_round(state: Dict) -> None:
    state["phase"] = "plan"
    state["submitted"] = []
    state["ready"] = []
    state["pending"] = None
    state["turn"] = None
    state["round_entries"] = []
    state["history"].append({"round": state["round"], "entries": state["round_entries"]})
    state["history"] = state["history"][-6:]


def _start_resolution(state: Dict, generator: random.Random) -> None:
    players = state["players"]
    racing = [player_id for player_id in state["order"] if players[player_id]["on_track"]]
    racing.sort(key=lambda player_id: (players[player_id]["to_go"], players[player_id]["spot"]))
    state["resolve_queue"] = racing
    state["resolve_index"] = 0
    state["adrenaline_pids"] = racing[-2:] if len(state["order"]) >= 5 and len(racing) >= 2 else racing[-1:]
    _next_car(state, generator)


def _has_reactions(options: Dict) -> bool:
    return any(options[key] for key in ("boost", "adrenaline", "cooldown_max", "adrenaline_cooldown_max"))


def _end_react(state: Dict, player_id: str, generator: random.Random) -> None:
    if _can_slipstream(state, player_id):
        state["phase"] = "slipstream"
        state["pending"] = player_id
    else:
        _close_car(state, player_id, generator)


def _apply_react(state: Dict, player_id: str, action: Dict, generator: random.Random) -> Optional[str]:
    """Resolve one optional symbol, leaving later choices until its result is known."""
    player = state["players"][player_id]
    entry = state["turn"]
    options = _react_options(state, player_id)

    effect = action.get("effect")
    if effect is None:
        _end_react(state, player_id, generator)
        return None
    if effect in ("cooldown", "adrenaline_cooldown"):
        maximum = options["cooldown_max" if effect == "cooldown" else "adrenaline_cooldown_max"]
        cooldown = action.get("cooldown", maximum)
        if not 1 <= cooldown <= maximum:
            return "You cannot cool down that much Heat"
        cooled = [card for card in player["hand"] if card["kind"] == "heat"][:cooldown]
        for card in cooled:
            player["hand"].remove(card)
        player["engine"] += len(cooled)
        player["stats"]["cooldowns"] += len(cooled)
        entry["cooldown"] += len(cooled)
        entry["gear_cooldown_used" if effect == "cooldown" else "adrenaline_cooldown_used"] = True
    elif effect == "boost":
        if not options["boost"]:
            return "Boost needs 1 Heat and can only be used once"
        _pay_heat(state, player, 1)
        player["stats"]["boosts"] += 1
        flipped = _flip_basic(state, player, generator, entry)
        value = flipped["value"] if flipped is not None else 0
        if flipped is not None:
            entry["cards"].append(flipped)
        entry["speed"] += value
        entry["boost"] = {"value": value, "heat": 1}
        entry["crossed"].extend(_advance(state, player_id, value))

    elif effect == "adrenaline_move":
        if not options["adrenaline"]:
            return "Adrenaline is not available"
        entry["speed"] += 1
        entry["adrenaline_move"] = True
        entry["crossed"].extend(_advance(state, player_id, 1))

    if not _has_reactions(_react_options(state, player_id)):
        _end_react(state, player_id, generator)
    return None


def _projected_heat(track: Dict, space: int, to_go: int, crossed: List[Dict],
                    steps: int, speed: float) -> float:
    """Heat owed after moving `steps` more spaces with a total speed of `speed`."""
    count = track["space_count"]
    corner_after = {corner["after"]: corner["limit"] for corner in track["corners"]}
    limits = [corner["limit"] for corner in crossed]
    position, left = space, to_go
    for _ in range(steps):
        before = position
        position = (position + 1) % count
        left -= 1
        if left > 0 and before in corner_after:
            limits.append(corner_after[before])
    return sum(max(0.0, speed - limit) for limit in limits)


def _projected_progress(track: Dict, space: int, to_go: int, steps: int,
                        speed: float, engine: int) -> Tuple[int, float, bool]:
    """Spaces gained, Heat paid and whether the car spins out."""
    count = track["space_count"]
    corner_after = {corner["after"]: corner for corner in track["corners"]}
    position, left = space, to_go
    taken = 0.0
    for step in range(steps):
        before = position
        position = (position + 1) % count
        left -= 1
        if left <= 0 or before not in corner_after:
            continue
        excess = speed - corner_after[before]["limit"]
        if excess <= 0:
            continue
        if engine - taken < excess:
            return step, taken, True
        taken += excess
    return min(steps, max(to_go, 0)), taken, False


def _bot_score(state: Dict, player_id: str, gear: int, combo: Tuple[Dict, ...], shift_heat: int) -> float:
    player = state["players"][player_id]
    track = state["track"]
    stress = sum(1 for card in combo if card["kind"] == "stress")
    base = sum(card["value"] for card in combo if card["kind"] in VALUED)
    engine = player["engine"] - shift_heat
    expected = base + 2.5 * stress
    worst = base + 4 * stress
    progress, heat, spun = _projected_progress(
        track, player["space"], player["to_go"], int(expected), expected, engine)
    score = progress - 1.3 * (heat + shift_heat)
    if spun:
        score -= 7.0
    elif stress:
        _, _, risky = _projected_progress(
            track, player["space"], player["to_go"], int(worst), worst, engine)
        if risky:
            score -= 2.0
    if engine - heat <= 1:
        score -= 1.0
    heat_in_hand = sum(1 for card in player["hand"] if card["kind"] == "heat")
    score += 0.5 * min(GEAR_COOLDOWN[gear], heat_in_hand)
    score -= 0.05 * base
    return score


def _bot_plan(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    playable = [card for card in player["hand"] if card["kind"] in PLAYABLE]
    heat_cards = [card for card in player["hand"] if card["kind"] == "heat"]
    best: Optional[Tuple[float, int, List[int]]] = None
    for gear in (1, 2, 3, 4):
        diff = abs(gear - player["gear"])
        if diff > 2 or (diff == 2 and player["engine"] < 1):
            continue
        shift_heat = 1 if diff == 2 else 0
        if len(playable) < gear:
            combos = [tuple(playable) + tuple(heat_cards[:gear - len(playable)])]
        else:
            combos = list(itertools.combinations(playable, gear))
        for combo in combos:
            if len(combo) < gear:
                score = -50.0
            else:
                score = _bot_score(state, player_id, gear, combo, shift_heat)
            if best is None or score > best[0]:
                best = (score, gear, [card["id"] for card in combo])
    if best is None:
        return {"gear": player["gear"], "cards": [card["id"] for card in playable[:player["gear"]]]}
    return {"gear": best[1], "cards": best[2]}


def _bot_react(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    track = state["track"]
    entry = state["turn"]
    options = _react_options(state, player_id)
    if options["cooldown_max"] > 0 and player["engine"] <= 4:
        return {"effect": "cooldown", "cooldown": options["cooldown_max"]}
    if options["adrenaline_cooldown_max"] > 0 and player["engine"] <= 4:
        return {"effect": "adrenaline_cooldown", "cooldown": 1}
    engine = player["engine"]
    crossed = entry["crossed"]

    def safe(steps: int, speed: float) -> bool:
        return _projected_heat(track, player["space"], player["to_go"], crossed, steps, speed) <= engine

    if options["boost"] and engine >= 2 and all(
        _projected_heat(track, player["space"], player["to_go"], crossed,
                        value, entry["speed"] + value) <= engine - 1
        for value in (1, 2, 3, 4)
    ):
        return {"effect": "boost"}
    if options["adrenaline"] and safe(1, entry["speed"] + 1):
        return {"effect": "adrenaline_move"}
    return {}


def _register_routes(app) -> None:
    from fastapi.staticfiles import StaticFiles

    app.mount(
        "/static/heat",
        StaticFiles(directory=str(Path(__file__).parent / "assets" / "heat")),
        name="heat_assets",
    )


class HeatGame:
    game_id = "heat"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        register_routes=_register_routes,
    )
    min_players = 1
    max_players = MAX_PLAYERS

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("HEAT needs a valid configuration")
        if not 1 <= len(players) <= MAX_PLAYERS:
            raise ValueError("HEAT needs 1 to 6 players")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        track_id = config.get("track", "usa")
        track = TRACKS[track_id]
        laps = config.get("laps") or track["laps"]
        generator = random.Random(config.get("seed"))
        order = [player["player_id"] for player in players]
        generator.shuffle(order)
        state = {
            "game_id": HeatGame.game_id,
            "config": {"track": track_id, "laps": laps},
            "player_meta": copy.deepcopy(players),
            "order": order,
            "players": {},
            "track": {
                "id": track_id,
                "name": track["name"],
                "name_zh": track["name_zh"],
                "space_count": track["space_count"],
                "raceline": track["raceline"],
                "corners": [{"after": after, "limit": limit} for after, limit in track["corners"]],
                "grid": track["grid"],
                "laps": laps,
                "heat": track["heat"],
                "stress": track["stress"],
            },
            "round": 1,
            "step": 0,
            "phase": "plan",
            "submitted": [],
            "ready": [],
            "pending": None,
            "turn": None,
            "resolve_queue": [],
            "resolve_index": 0,
            "adrenaline_pids": [],
            "round_entries": [],
            "history": [],
            "standings": [],
            "winners": [],
            "stress_reserve": STRESS_TOTAL - track["stress"] * len(players),
            "next_card_id": 100,
            "game_over": False,
        }
        for index, player_id in enumerate(order):
            space, spot = track["grid"][index]
            deck = _new_deck(generator)
            player = {
                "grid": index,
                "space": space,
                "spot": spot,
                "to_go": _initial_to_go(track, laps, space),
                "gear": 1,
                "engine": track["heat"],
                "deck": deck,
                "discard": [],
                "hand": [],
                "plan": None,
                "on_track": True,
                "finished": False,
                "finish_round": None,
                "stats": {"spinouts": 0, "heat_paid": 0, "boosts": 0, "cooldowns": 0,
                          "slipstreams": 0, "stress_flips": 0, "top_speed": 0},
            }
            _draw(state, player, generator, HAND_SIZE)
            state["players"][player_id] = player
        _save_rng(state, generator)
        _start_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        phase = state["phase"]
        if phase == "plan":
            racing = state["players"][player_id]["on_track"]
            return ["plan"] if racing and player_id not in state["submitted"] else []
        if phase in ("react", "slipstream", "discard"):
            return [phase] if state["pending"] == player_id else []
        if phase in ("round_over", "final_review"):
            if player_id in state["ready"]:
                return []
            return ["next_round"] if phase == "round_over" else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if action["step"] != state["step"]:
            return [], "This decision is no longer available"
        kind = action["type"]
        if kind not in HeatGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        player = state["players"][player_id]
        generator = _rng(state)
        error: Optional[str] = None

        if kind == "discard":
            ids = action.get("cards") or []
            allowed = {card["id"] for card in player["hand"]
                       if card["kind"] in DISCARDABLE}
            if len(set(ids)) != len(ids) or any(card_id not in allowed for card_id in ids):
                error = "You cannot discard those cards"
            else:
                chosen = set(ids)
                for card in [card for card in player["hand"] if card["id"] in chosen]:
                    player["hand"].remove(card)
                    player["discard"].append(card)
                    state["turn"].setdefault("discarded", []).append(card)
                _finish_car(state, player_id, generator)

        elif kind == "plan":
            gear = action["gear"]
            shift = abs(gear - player["gear"])
            if shift > 2:
                error = "You can shift at most two gears"
            elif shift == 2 and player["engine"] < 1:
                error = "Shifting two gears costs 1 Heat"
            else:
                ids = action.get("cards") or []
                by_id = {card["id"]: card for card in player["hand"]}
                playable = [card for card in player["hand"] if card["kind"] in PLAYABLE]
                heat_cards = [card for card in player["hand"] if card["kind"] == "heat"]
                if len(set(ids)) != len(ids) or any(card_id not in by_id for card_id in ids):
                    error = "Choose cards from your hand"
                elif len(playable) >= gear:
                    if len(ids) != gear or any(by_id[card_id]["kind"] not in PLAYABLE for card_id in ids):
                        error = f"Play exactly {gear} playable cards"
                else:
                    expected = playable + heat_cards[:gear - len(playable)]
                    if set(ids) != {card["id"] for card in expected}:
                        error = "A cluttered hand must play every playable card"
                if error is None:
                    player["plan"] = {"gear": gear, "cards": list(ids)}
                    state["submitted"].append(player_id)
                    if all(not driver["on_track"] or driver_id in state["submitted"]
                           for driver_id, driver in state["players"].items()):
                        _start_resolution(state, generator)

        elif kind == "react":
            error = _apply_react(state, player_id, action, generator)

        elif kind == "slipstream":
            if action.get("slipstream") and _can_slipstream(state, player_id):
                entry = state["turn"]
                entry["crossed"].extend(_advance(state, player_id, 2))
                entry["slipstream"] = True
                player["stats"]["slipstreams"] += 1
            _close_car(state, player_id, generator)

        elif kind == "next_round":
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                state["round"] += 1
                _start_round(state)

        elif kind == "confirm_end":
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                state["phase"] = "game_over"
                state["game_over"] = True

        if error is not None:
            return [], error
        state["step"] += 1
        _save_rng(state, generator)
        return [], error

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        track = state["track"]
        count = track["space_count"]
        view = {
            "game_id": state["game_id"],
            "config": copy.deepcopy(state["config"]),
            "round": state["round"],
            "step": state["step"],
            "phase": state["phase"],
            "you": viewer_id,
            "legal_actions": HeatGame.get_legal_actions(state, viewer_id),
            "track": copy.deepcopy(track),
            "pending": state["pending"],
            "turn": copy.deepcopy(state["turn"]),
            "round_entries": copy.deepcopy(state["round_entries"]),
            "history": copy.deepcopy(state["history"][-4:]),
            "submitted": list(state["submitted"]),
            "ready": list(state["ready"]),
            "standings": copy.deepcopy(state["standings"]),
            "winners": list(state["winners"]),
            "stress_reserve": state["stress_reserve"],
            "game_over": state["game_over"],
            "players": [],
        }
        places = {row["player_id"]: row["place"] for row in state["standings"]}
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            remaining = max(player["to_go"], 0)
            row = {
                **meta,
                "grid": player["grid"],
                "space": player["space"],
                "spot": player["spot"],
                "to_go": player["to_go"],
                "lap": max(1, track["laps"] - (remaining - 1) // count) if remaining else track["laps"],
                "gear": player["gear"],
                "engine": player["engine"],
                "hand_count": len(player["hand"]),
                "deck_count": len(player["deck"]),
                "discard_count": len(player["discard"]),
                "discard_top": copy.deepcopy(player["discard"][-1]) if player["discard"] else None,
                "on_track": player["on_track"],
                "finished": player["finished"],
                "finish_round": player["finish_round"],
                "place": places.get(player_id),
                "stats": copy.deepcopy(player["stats"]),
                "submitted": player_id in state["submitted"],
                "ready": player_id in state["ready"],
            }
            if player_id == viewer_id:
                row["hand"] = copy.deepcopy(player["hand"])
                row["plan"] = copy.deepcopy(player["plan"])
            view["players"].append(row)
        if state["phase"] == "react" and state["pending"] == viewer_id:
            view["react_options"] = _react_options(state, viewer_id)
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = HeatGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = "plan" if "plan" in legal else legal[0]
        action: Dict = {"type": kind, "step": state["step"]}
        if kind == "plan":
            action.update(_bot_plan(state, bot_id))
        elif kind == "react":
            action.update(_bot_react(state, bot_id))
        elif kind == "discard":
            player = state["players"][bot_id]
            action["cards"] = [card["id"] for card in player["hand"]
                               if card["kind"] in DISCARDABLE and card["value"] <= 1]
        elif kind == "slipstream":
            player = state["players"][bot_id]
            entry = state["turn"]
            owed = _projected_heat(state["track"], player["space"], player["to_go"],
                                   entry["crossed"], 2, entry["speed"])
            action["slipstream"] = owed <= player["engine"]
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
