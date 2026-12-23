"""Got Five! (五猜缤纷): a public-information deduction game for 2-4 players.

Every player has five tiles on a stand, sorted ascending. You can see everyone
else's tiles but never your own, and you learn about yours by revealing tiles
from the supply and asking a neighbour to SORT or COMPARE one face-up tile
against your row. Shout "GOT FIVE!" with your five numbers at any time: a
correct call wins immediately, a single mistake eliminates you.
"""

from __future__ import annotations

import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks


CATALOG = json.loads(
    (Path(__file__).parent / "assets/got_five/tiles.json").read_text(encoding="utf-8")
)
COLORS: Tuple[str, ...] = tuple(CATALOG["colors"])
TILES: Dict[int, Dict] = {
    int(entry["number"]): {
        "number": int(entry["number"]),
        "color": str(entry["color"]),
        "dots": int(entry["dots"]),
    }
    for entry in CATALOG["tiles"]
}
ALL_NUMBERS: Tuple[int, ...] = tuple(sorted(TILES))
TILE_COLOR: Dict[int, str] = {number: TILES[number]["color"] for number in ALL_NUMBERS}
TILE_DOTS: Dict[int, int] = {number: TILES[number]["dots"] for number in ALL_NUMBERS}
NUMBERS_BY_COLOR: Dict[str, Tuple[int, ...]] = {
    color: tuple(number for number in ALL_NUMBERS if TILE_COLOR[number] == color)
    for color in COLORS
}
STAND_SIZE = 5
POOL_SIZE = 5
MAX_NUMBER = max(ALL_NUMBERS)

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"seed": {"type": "integer"}},
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["reveal", "ask", "guess", "confirm_end"]},
        "step": {"type": "integer"},
        "color": {"enum": list(COLORS)},
        "tile": {"type": "integer", "minimum": 1, "maximum": MAX_NUMBER},
        "clue": {"enum": ["sort", "compare"]},
        "neighbor": {"type": "string"},
        "slot": {"type": "integer", "minimum": 0, "maximum": STAND_SIZE - 1},
        "numbers": {
            "type": "array",
            "items": {"type": "integer", "minimum": 1, "maximum": MAX_NUMBER},
            "minItems": STAND_SIZE,
            "maxItems": STAND_SIZE,
            "uniqueItems": True,
        },
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}

_NODE_LIMIT = 300_000
_SAMPLE_LIMIT = 400
_CACHE_LIMIT = 96
_SOLVE_CACHE: Dict[Tuple, Dict] = {}


def _tile_view(number: int) -> Dict:
    return {"number": number, "color": TILE_COLOR[number], "dots": TILE_DOTS[number]}


def _alive(state: Dict) -> List[str]:
    return [
        player_id
        for player_id in state["turn_order"]
        if state["players"][player_id]["alive"]
    ]


def _next_alive(state: Dict, after: str) -> str:
    order = state["turn_order"]
    index = order.index(after)
    for offset in range(1, len(order)):
        candidate = order[(index + offset) % len(order)]
        if state["players"][candidate]["alive"]:
            return candidate
    return after


def _neighbors(state: Dict, player_id: str) -> List[str]:
    """Seat-adjacent living players; an eliminated neighbour rolls to the next seat."""
    order = state["turn_order"]
    index = order.index(player_id)
    count = len(order)
    found: List[str] = []
    for direction in (1, -1):
        for offset in range(1, count):
            candidate = order[(index + direction * offset) % count]
            if candidate == player_id:
                break
            if state["players"][candidate]["alive"]:
                if candidate not in found:
                    found.append(candidate)
                break
    return found


def _supply_counts(state: Dict) -> Dict[str, int]:
    counts = {color: 0 for color in COLORS}
    for number in state["supply"]:
        counts[TILE_COLOR[number]] += 1
    return counts


def _public_numbers(state: Dict, player_id: str) -> Set[int]:
    """Tile numbers the given player can see: other stands, the pool, every clue zone."""
    visible = set(state["pool"])
    for other_id, player in state["players"].items():
        for record in player["clues"]:
            visible.add(record["tile"])
        if other_id != player_id:
            visible.update(player["stand"])
    return visible


def _solve_key(state: Dict, player_id: str) -> Tuple:
    visible = tuple(sorted(_public_numbers(state, player_id)))
    clues = tuple(
        (record["kind"], record["tile"], record.get("notch"), record.get("slot"), record.get("same"))
        for record in state["players"][player_id]["clues"]
    )
    return (state["step"], player_id, visible, clues)


def _solve(state: Dict, player_id: str) -> Dict:
    """Enumerate every stand assignment consistent with public information and own clues.

    Uses only what the player is allowed to know: the colours of their own five
    slots, everything visible on the table, and the clues they have received.
    """
    key = _solve_key(state, player_id)
    cached = _SOLVE_CACHE.get(key)
    if cached is not None:
        return cached

    player = state["players"][player_id]
    colors = list(player["colors"])
    visible = _public_numbers(state, player_id)
    lower = [0] * STAND_SIZE
    upper = [MAX_NUMBER + 1] * STAND_SIZE
    allowed: List[Optional[Set[int]]] = [None] * STAND_SIZE

    for record in player["clues"]:
        tile = record["tile"]
        if record["kind"] == "sort":
            notch = record["notch"]
            for slot in range(notch):
                upper[slot] = min(upper[slot], tile)
            for slot in range(notch, STAND_SIZE):
                lower[slot] = max(lower[slot], tile)
        else:
            slot = record["slot"]
            dots = TILE_DOTS[tile]
            current = allowed[slot] if allowed[slot] is not None else {1, 2, 3}
            allowed[slot] = (current & {dots}) if record["same"] else (current - {dots})

    candidates: List[List[int]] = []
    for slot in range(STAND_SIZE):
        allowed_dots = allowed[slot]
        candidates.append([
            number
            for number in NUMBERS_BY_COLOR[colors[slot]]
            if number not in visible
            and lower[slot] < number < upper[slot]
            and (allowed_dots is None or TILE_DOTS[number] in allowed_dots)
        ])

    samples: List[Tuple[int, ...]] = []
    per_slot: List[Set[int]] = [set() for _ in range(STAND_SIZE)]
    total = 0
    nodes = 0
    truncated = False

    def walk(slot: int, floor: int, chosen: List[int]) -> None:
        nonlocal total, nodes, truncated
        if truncated:
            return
        if slot == STAND_SIZE:
            total += 1
            for index, number in enumerate(chosen):
                per_slot[index].add(number)
            if len(samples) < _SAMPLE_LIMIT:
                samples.append(tuple(chosen))
            return
        for number in candidates[slot]:
            if number <= floor:
                continue
            nodes += 1
            if nodes > _NODE_LIMIT:
                truncated = True
                return
            chosen.append(number)
            walk(slot + 1, number, chosen)
            chosen.pop()
            if truncated:
                return

    walk(0, 0, [])
    result = {
        "total": total,
        "truncated": truncated,
        "samples": samples,
        "slots": [sorted(values) for values in per_slot],
        "colors": colors,
    }
    if len(_SOLVE_CACHE) >= _CACHE_LIMIT:
        _SOLVE_CACHE.clear()
    _SOLVE_CACHE[key] = result
    return result


def _expected_remaining(samples: Sequence[Tuple[int, ...]], partition) -> float:
    counts: Dict[object, int] = {}
    for sample in samples:
        key = partition(sample)
        counts[key] = counts.get(key, 0) + 1
    return sum(count * count for count in counts.values()) / max(1, len(samples))


def _best_clue(state: Dict, player_id: str, solution: Dict) -> Optional[Dict]:
    """Pick the clue with the smallest expected number of surviving assignments."""
    samples = solution["samples"]
    if not samples or not state["pool"]:
        return None
    neighbors = _neighbors(state, player_id)
    best: Optional[Tuple[Tuple, Dict]] = None
    for tile in state["pool"]:
        options = [
            ("sort", None, lambda sample, t=tile: sum(1 for value in sample if value < t)),
        ]
        for slot in range(STAND_SIZE):
            options.append((
                "compare",
                slot,
                lambda sample, t=tile, s=slot: TILE_DOTS[sample[s]] == TILE_DOTS[t],
            ))
        for kind, slot, partition in options:
            score = _expected_remaining(samples, partition)
            order = 0 if kind == "sort" else 1 + (slot or 0)
            rank = (round(score, 6), order, tile)
            if best is None or rank < best[0]:
                best = (rank, {
                    "tile": tile,
                    "clue": kind,
                    "slot": slot,
                    "neighbor": neighbors[0] if neighbors else None,
                    "expected_remaining": round(score, 2),
                    "sample_size": len(samples),
                })
    return best[1] if best else None


def _best_reveal_color(state: Dict, solution: Dict) -> Optional[str]:
    """Reveal the colour whose own slot has the most candidates left."""
    counts = _supply_counts(state)
    available = [color for color in COLORS if counts[color] > 0]
    if not available:
        return None
    candidates = {solution["colors"][slot]: len(solution["slots"][slot]) for slot in range(STAND_SIZE)}
    return max(available, key=lambda color: (candidates.get(color, 0), counts[color]))


def _analysis(state: Dict, player_id: str) -> Optional[Dict]:
    if player_id not in state["players"] or not state["players"][player_id]["alive"]:
        return None
    if state["stage"] in ("final_review", "game_over"):
        return None
    solution = _solve(state, player_id)
    solved = bool(solution["samples"]) and solution["total"] == 1 and not solution["truncated"]
    analysis = {
        "solved": solved,
        "total": solution["total"],
        "truncated": solution["truncated"],
        "slots": [
            {
                "color": solution["colors"][slot],
                "count": len(solution["slots"][slot]),
                "candidates": solution["slots"][slot],
            }
            for slot in range(STAND_SIZE)
        ],
        "answer": list(solution["samples"][0]) if solved else None,
        "suggestion": None,
        "reveal_color": None,
    }
    if state["active_player"] == player_id:
        if state["stage"] == "reveal":
            analysis["reveal_color"] = _best_reveal_color(state, solution)
        elif state["stage"] == "clue":
            analysis["suggestion"] = _best_clue(state, player_id, solution)
    return analysis


def _finish(state: Dict, winners: List[str], reason: str) -> None:
    state.update(stage="final_review", winners=list(winners), end_reason=reason, ready=[])


def _begin_turn(state: Dict) -> None:
    if state["supply"]:
        state["stage"] = "reveal"
    elif state["pool"]:
        state["stage"] = "clue"
    else:
        _finish(state, _alive(state), "no_tiles")


def _end_turn(state: Dict) -> None:
    state["active_player"] = _next_alive(state, state["active_player"])
    state["turn"] += 1
    state["last_reveal"] = None
    _begin_turn(state)


class GotFiveGame:
    game_id = "got_five"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 4:
            raise ValueError("Got Five! needs 2-4 players and a valid configuration")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        stands: Dict[str, List[int]] = {player["player_id"]: [] for player in players}
        pool: List[int] = []
        supply: List[int] = []
        for color in COLORS:
            numbers = list(NUMBERS_BY_COLOR[color])
            generator.shuffle(numbers)
            for player in players:
                stands[player["player_id"]].append(numbers.pop())
            pool.append(numbers.pop())
            supply.extend(numbers)
        generator.shuffle(supply)
        members = {}
        for player in players:
            stand = sorted(stands[player["player_id"]])
            members[player["player_id"]] = {
                "stand": stand,
                "colors": [TILE_COLOR[number] for number in stand],
                "alive": True,
                "guessed": False,
                "guess": None,
                "turns": 0,
                "clues": [],
            }
        return {
            "game_id": "got_five",
            "config": copy.deepcopy(config),
            "players": members,
            "player_meta": copy.deepcopy(players),
            "names": {player["player_id"]: player["name"] for player in players},
            "turn_order": [player["player_id"] for player in players],
            "active_player": players[0]["player_id"],
            "stage": "reveal",
            "turn": 1,
            "step": 0,
            "supply": supply,
            "pool": pool,
            "last_reveal": None,
            "last_clue": None,
            "ready": [],
            "winners": [],
            "end_reason": None,
            "history": [],
            "game_over": False,
        }

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["stage"] == "game_over":
            return []
        if state["stage"] == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        player = state["players"][player_id]
        if not player["alive"] or player["guessed"]:
            return []
        actions = ["guess"]
        if player_id == state["active_player"]:
            if state["stage"] == "reveal" and state["supply"]:
                actions.append("reveal")
            elif state["stage"] == "clue" and state["pool"]:
                actions.append("ask")
        return actions

    @staticmethod
    def apply_action(
        state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None
    ) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in GotFiveGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        player = state["players"][player_id]

        if kind == "reveal":
            if set(action) - {"type", "step", "color"}:
                return [], "Unexpected action fields"
            color = action["color"]
            index = next(
                (i for i, number in enumerate(state["supply"]) if TILE_COLOR[number] == color),
                None,
            )
            if index is None:
                return [], "No tile of that colour is left in the supply"
            tile = state["supply"].pop(index)
            state["pool"].append(tile)
            state["last_reveal"] = {"player": player_id, "tile": tile, "color": color}
            state["history"].append({"kind": "reveal", "player": player_id, "tile": tile, "turn": state["turn"]})
            state["stage"] = "clue"
            state["step"] += 1
            return [{"type": "got_five:reveal", "player": player_id, "tile": tile}], None

        if kind == "ask":
            allowed_fields = {"type", "step", "tile", "clue", "neighbor", "slot"}
            if set(action) - allowed_fields:
                return [], "Unexpected action fields"
            tile = action["tile"]
            if tile not in state["pool"]:
                return [], "Choose a face-up tile near the supply"
            neighbors = _neighbors(state, player_id)
            neighbor = action.get("neighbor")
            if neighbor is None and len(neighbors) == 1:
                neighbor = neighbors[0]
            if neighbor not in neighbors:
                return [], "Choose a living neighbour"
            record = {"kind": action["clue"], "tile": tile, "neighbor": neighbor, "turn": state["turn"]}
            if action["clue"] == "sort":
                if "slot" in action:
                    return [], "A sort clue does not take a slot"
                record["notch"] = sum(1 for number in player["stand"] if number < tile)
            else:
                if "slot" not in action:
                    return [], "Choose which of your tiles to compare"
                slot = action["slot"]
                record["slot"] = slot
                record["same"] = TILE_DOTS[tile] == TILE_DOTS[player["stand"][slot]]
            state["pool"].remove(tile)
            player["clues"].append(record)
            player["turns"] += 1
            state["last_clue"] = dict(record, player=player_id)
            state["history"].append(dict(record, player=player_id))
            _end_turn(state)
            state["step"] += 1
            return [{"type": "got_five:clue", "player": player_id, **record}], None

        if kind == "guess":
            if set(action) - {"type", "step", "numbers"}:
                return [], "Unexpected action fields"
            numbers = list(action["numbers"])
            if numbers != sorted(numbers):
                return [], "List your five numbers in ascending order"
            player["guessed"] = True
            player["guess"] = numbers
            if numbers == player["stand"]:
                state["history"].append({"kind": "guess_ok", "player": player_id, "numbers": numbers})
                _finish(state, [player_id], "solved")
                state["step"] += 1
                return [{"type": "got_five:guess", "player": player_id, "correct": True}], None
            player["alive"] = False
            state["history"].append({"kind": "guess_fail", "player": player_id, "numbers": numbers})
            alive = _alive(state)
            if len(alive) == 1:
                _finish(state, alive, "last_standing")
            elif state["active_player"] == player_id:
                _end_turn(state)
            state["step"] += 1
            return [{"type": "got_five:guess", "player": player_id, "correct": False}], None

        if set(action) - {"type", "step"}:
            return [], "Unexpected action fields"
        state["ready"].append(player_id)
        if len(state["ready"]) == len(state["players"]):
            state.update(stage="game_over", game_over=True)
        state["step"] += 1
        return [{"type": "got_five:confirm", "player": player_id}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        reveal_all = state["stage"] in ("final_review", "game_over")
        players = []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            hidden = player_id == viewer_id and player["alive"] and not reveal_all
            stand = [
                {"number": None, "dots": None, "color": color} if hidden else _tile_view(number)
                for number, color in zip(player["stand"], player["colors"])
            ]
            players.append({
                **meta,
                "alive": player["alive"],
                "guessed": player["guessed"],
                "guess": copy.deepcopy(player["guess"]),
                "turns": player["turns"],
                "stand": stand,
                "stand_hidden": hidden,
                "clues": [dict(record, tile_info=_tile_view(record["tile"])) for record in player["clues"]],
                "ready": player_id in state["ready"],
                "is_active": player_id == state["active_player"],
            })
        view = {
            "game_id": "got_five",
            "stage": state["stage"],
            "turn": state["turn"],
            "step": state["step"],
            "active_player": state["active_player"],
            "ready": list(state["ready"]),
            "winners": list(state["winners"]),
            "end_reason": state["end_reason"],
            "game_over": state["game_over"],
            "you": viewer_id,
            "legal_actions": GotFiveGame.get_legal_actions(state, viewer_id),
            "neighbors": _neighbors(state, viewer_id) if viewer_id in state["players"] else [],
            "colors": list(COLORS),
            "catalog": [_tile_view(number) for number in ALL_NUMBERS],
            "pool": [_tile_view(number) for number in state["pool"]],
            "supply_total": len(state["supply"]),
            "supply_by_color": _supply_counts(state),
            "last_reveal": copy.deepcopy(state["last_reveal"]),
            "last_clue": copy.deepcopy(state["last_clue"]),
            "players": players,
            "history": copy.deepcopy(state["history"][-40:]),
            "analysis": _analysis(state, viewer_id) if viewer_id in state["players"] else None,
        }
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = GotFiveGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        step = state["step"]
        if "confirm_end" in legal:
            return {"type": "confirm_end", "step": step}
        solution = _solve(state, bot_id)
        if (
            "guess" in legal
            and not solution["truncated"]
            and solution["total"] == 1
            and solution["samples"]
        ):
            return {"type": "guess", "numbers": list(solution["samples"][0]), "step": step}
        if state["active_player"] != bot_id:
            return None
        if "reveal" in legal:
            color = _best_reveal_color(state, solution)
            if color is not None:
                return {"type": "reveal", "color": color, "step": step}
        if "ask" in legal:
            best = _best_clue(state, bot_id, solution)
            if best is not None:
                action = {
                    "type": "ask",
                    "tile": best["tile"],
                    "clue": best["clue"],
                    "neighbor": best["neighbor"],
                    "step": step,
                }
                if best["slot"] is not None:
                    action["slot"] = best["slot"]
                return action
        return None

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
