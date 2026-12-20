"""Double Seven / 七开得胜 (MySeven) — set-collection tile game for 2-4 players.

Rules implemented from the official MySeven rulebook (Schmidt Spiele / Tiki
Editions, German edition of Double Seven by Michael Schacht):

* 91 tiles: eight animals x 11 tiles plus 3 clovers (jokers).
* Setup: every tile lies face down in the centre. Each player takes a rack
  (Bank) with 3 random tiles.
* Before each turn: if no face-up tile lies in the centre, the active player
  turns any one tile face up.
* Step 1 - take tiles: take 2 tiles from the centre onto your rack, each one
  either face up or face down. If your rack was empty, you may take 3.
  Rainbow: right after taking, with at least 5 different animals on your rack
  (clovers do not count), show your rack to everyone and take 1 more tile.
* Step 2 - actions, any order, any number of times:
  - create a family: lay at least 2 matching animals from your rack (clovers
    may help, but at least one real animal is required). You cannot create a
    family of an animal you already have in front of you.
  - extend: lay 1 matching tile (or clover) on one of your own families.
  - swap: trade one of your families for another player's family of the same
    size. Families are never split or merged.
  - grab clover: replace a clover in any laid-out family with the matching
    animal from your rack and take the clover onto your rack.
  - special action (once per turn): put 2 rack tiles face up into the centre
    and take 1 other tile from there.
* MySeven: when you make a family reach at least 7 tiles, take a seven token.
  The first player to hold two such families also takes the double-seven token
  and triggers the end of the game.
* End of turn: say pass. With 6 or more tiles on your rack you must remove one
  tile from the game. An empty rack earns a 3-tile draw next turn.
* End: the double-seven token is taken, or the last tile is taken from the
  centre. The trigger finishes their turn, every other player gets exactly one
  more turn (skipping the take step if the centre is empty), then scoring.
* Scoring: 1 point per tile in front of you, 1 per seven token, 2 for the
  double-seven token, 0 for tiles left on the rack. Most points wins. Ties go
  to the tied player holding the double-seven token, otherwise they are shared.

Recorded interpretations where the rulebook leaves room (see designs/task259.md):
* A seven token is awarded once per family, to whoever makes that family reach
  seven tiles. Swapping for an already-large family never awards a token.
* The double-seven token goes to the player who receives their second seven
  token, which ends the game.
"""
import copy
import hashlib
import random
import secrets
from collections import Counter
from typing import Any, Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks

SPECIES: Tuple[str, ...] = (
    "rabbit", "butterfly", "frog", "swan", "owl", "squirrel", "bird", "hedgehog",
)
CLOVER = "clover"
TILES_PER_SPECIES = 11
CLOVER_TILES = 3
TILE_COUNT = len(SPECIES) * TILES_PER_SPECIES + CLOVER_TILES

START_RACK = 3
DRAW_COUNT = 2
EMPTY_RACK_DRAW = 3
RACK_DISCARD_THRESHOLD = 6
RAINBOW_SPECIES = 5
SEVEN_SIZE = 7
SEVEN_TOKENS = 8
DOUBLE_SEVEN_TOKENS = 1
BOT_MAX_ACTIONS = 12
LOG_LIMIT = 120

TILE_SPECIES: Dict[int, str] = {}
for _index in range(len(SPECIES) * TILES_PER_SPECIES):
    TILE_SPECIES[_index] = SPECIES[_index // TILES_PER_SPECIES]
for _index in range(len(SPECIES) * TILES_PER_SPECIES, TILE_COUNT):
    TILE_SPECIES[_index] = CLOVER

ACTION_TYPES = (
    "draw", "rainbow", "create_group", "extend", "swap",
    "grab_clover", "two_for_one", "pass", "discard",
    "confirm_end", "play_again",
)

# A tile reference is either a real id (face-up tile, or a tile on your own
# rack) or an opaque handle for a face-down centre tile (see _hidden_token).
_TILE_REF: Dict[str, Any] = {
    "oneOf": [
        {"type": "integer", "minimum": 0, "maximum": TILE_COUNT - 1},
        {"type": "string", "pattern": "^h_[0-9a-f]{20}$"},
    ]
}

ACTION_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "tiles": {
            "type": "array",
            "items": _TILE_REF,
            "minItems": 1,
            "maxItems": TILE_COUNT,
            "uniqueItems": True,
        },
        "tile": _TILE_REF,
        "take": _TILE_REF,
        "group": {"type": "integer", "minimum": 0},
        "other": {"type": "integer", "minimum": 0},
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
    },
    "additionalProperties": False,
}
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #

def _species(tile_id: int) -> str:
    return TILE_SPECIES[tile_id]


def _rng(state: Dict[str, Any]) -> random.Random:
    state["rng_counter"] = int(state.get("rng_counter", 0)) + 1
    return random.Random("%s:%d" % (state.get("seed", ""), state["rng_counter"]))


def _emit(events: List[Dict[str, Any]], kind: str, payload: Dict[str, Any]) -> None:
    events.append({"type": kind, "payload": dict(payload)})


def _log(state: Dict[str, Any], kind: str, payload: Dict[str, Any]) -> None:
    entry = {"kind": kind, "turn": state.get("turn", 0)}
    entry.update(payload)
    state["log"].append(entry)
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][: len(state["log"]) - LOG_LIMIT]


def _reveal(state: Dict[str, Any], tile_ids: Sequence[int]) -> None:
    known = set(state["revealed"])
    for tile_id in tile_ids:
        if tile_id not in known:
            known.add(tile_id)
            state["revealed"].append(tile_id)


def _public_tile(tile_id: int) -> Dict[str, Any]:
    return {"id": tile_id, "species": _species(tile_id)}


def _all_groups(state: Dict[str, Any]) -> List[Dict[str, Any]]:
    return [state["groups"][gid] for gid in sorted(state["groups"])]


def _owned_groups(state: Dict[str, Any], pid: str) -> List[Dict[str, Any]]:
    return [group for group in _all_groups(state) if group["owner"] == pid]


def _public_groups(state: Dict[str, Any], pid: str) -> List[Dict[str, Any]]:
    rows = []
    for group in _owned_groups(state, pid):
        rows.append({
            "id": group["id"],
            "species": group["species"],
            "size": len(group["tiles"]),
            "tiles": [_public_tile(tile_id) for tile_id in group["tiles"]],
            "clovers": sum(1 for tile_id in group["tiles"] if _species(tile_id) == CLOVER),
            "seven": bool(group["seven"]),
        })
    return rows


def _distinct_species(tile_ids: Sequence[int]) -> int:
    return len({_species(tile_id) for tile_id in tile_ids if _species(tile_id) != CLOVER})


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_tile_ref(value: Any) -> bool:
    return _is_int(value) or (isinstance(value, str) and value.startswith("h_"))


def _trusted_actor(state: Dict[str, Any], pid: str) -> bool:
    return bool(state["player_meta"].get(pid, {}).get("is_bot"))


def _hidden_token(state: Dict[str, Any], tile_id: int) -> str:
    """Opaque, stable handle for a face-down centre tile.

    The public view never publishes the real ids of face-down tiles: a tile id
    maps straight to its animal, which would reveal the whole face-down supply.
    """
    seed = str(state.get("seed", ""))
    digest = hashlib.sha256(("%s|hidden|%d" % (seed, tile_id)).encode("utf-8")).hexdigest()
    return "h_" + digest[:20]


def _hidden_pool_ids(state: Dict[str, Any]) -> List[int]:
    face_up = set(state["face_up"])
    return [tile_id for tile_id in state["pool"] if tile_id not in face_up]


def _resolve_pool_ref(state: Dict[str, Any], pid: str, ref: Any) -> Optional[int]:
    """Map a client tile reference to a real centre tile id, or None.

    Face-up tiles are addressed by id. Face-down tiles are addressed only by
    their opaque handle, so a browser cannot probe which animal sits where.
    Bots act on server state and may use ids directly.
    """
    if isinstance(ref, str) and ref.startswith("h_"):
        for tile_id in _hidden_pool_ids(state):
            if _hidden_token(state, tile_id) == ref:
                return tile_id
        return None
    if _is_int(ref) and ref in state["pool"]:
        if ref in state["face_up"] or _trusted_actor(state, pid):
            return ref
    return None


def _human_ids(state: Dict[str, Any]) -> List[str]:
    return [pid for pid in state["turn_order"] if not state["player_meta"][pid].get("is_bot")]


def _remove(pool: List[int], tile_id: int) -> None:
    pool.remove(tile_id)


# --------------------------------------------------------------------------- #
# Turn flow
# --------------------------------------------------------------------------- #

def _begin_turn(state: Dict[str, Any], pid: str, events: List[Dict[str, Any]]) -> None:
    state["current_turn"] = pid
    state["turn_flags"] = {"acted": False, "rainbow": False, "two_for_one": False, "count": 0, "swaps": 0}
    flipped = None
    if state["pool"] and not state["face_up"]:
        hidden = [tile_id for tile_id in state["pool"] if tile_id not in set(state["face_up"])]
        chosen = _rng(state).choice(hidden)
        state["face_up"].append(chosen)
        _reveal(state, [chosen])
        flipped = _public_tile(chosen)
    rack = state["players"][pid]["rack"]
    need = EMPTY_RACK_DRAW if not rack else DRAW_COUNT
    if state["pool"]:
        state["draw_need"] = min(need, len(state["pool"]))
        state["phase"] = "draw"
    else:
        state["draw_need"] = 0
        state["phase"] = "actions"
    payload = {"pid": pid, "need": state["draw_need"], "flipped": flipped,
               "empty_bonus": bool(state["draw_need"] >= EMPTY_RACK_DRAW and not rack)}
    _log(state, "turn_start", payload)
    _emit(events, "turn_start", payload)


def _trigger_end(state: Dict[str, Any], pid: str, reason: str, events: List[Dict[str, Any]]) -> None:
    if state["end_trigger"] is not None:
        return
    order = state["turn_order"]
    index = order.index(pid)
    others = [order[(index + step) % len(order)] for step in range(1, len(order))]
    state["end_trigger"] = {"by": pid, "reason": reason}
    state["final_turns"] = others
    payload = {"pid": pid, "reason": reason, "final_turns": list(others)}
    _log(state, "end_triggered", payload)
    _emit(events, "end_triggered", payload)


def _maybe_trigger_pool_end(state: Dict[str, Any], pid: str, events: List[Dict[str, Any]]) -> None:
    if not state["pool"]:
        _trigger_end(state, pid, "pool_empty", events)


def _award_seven(state: Dict[str, Any], pid: str, group: Dict[str, Any],
                 events: List[Dict[str, Any]]) -> None:
    if group["seven"] or len(group["tiles"]) < SEVEN_SIZE:
        return
    group["seven"] = True
    player = state["players"][pid]
    player["sevens"] += 1
    state["sevens_left"] = max(0, state["sevens_left"] - 1)
    payload = {"pid": pid, "group": group["id"], "species": group["species"],
               "size": len(group["tiles"]), "sevens": player["sevens"]}
    _log(state, "seven", payload)
    _emit(events, "seven", payload)
    if player["sevens"] >= 2 and state["double_left"] > 0 and not player["double_seven"]:
        player["double_seven"] = True
        state["double_left"] = 0
        payload = {"pid": pid}
        _log(state, "double_seven", payload)
        _emit(events, "double_seven", payload)
        _trigger_end(state, pid, "double_seven", events)


def _finish_game(state: Dict[str, Any], events: List[Dict[str, Any]]) -> None:
    rows = []
    for pid in state["turn_order"]:
        player = state["players"][pid]
        meta = state["player_meta"][pid]
        groups = _public_groups(state, pid)
        table_points = sum(group["size"] for group in groups)
        sevens = int(player["sevens"])
        double = bool(player["double_seven"])
        rows.append({
            "player_id": pid,
            "name": meta.get("name", pid),
            "is_bot": bool(meta.get("is_bot")),
            "groups": groups,
            "table_points": table_points,
            "sevens": sevens,
            "double_seven": double,
            "rack_count": len(player["rack"]),
            "rack": [_public_tile(tile_id) for tile_id in player["rack"]],
            "total": table_points + sevens + (2 if double else 0),
        })
    best = max(row["total"] for row in rows)
    tied = [row for row in rows if row["total"] == best]
    with_double = [row for row in tied if row["double_seven"]]
    winners = [row["player_id"] for row in (with_double or tied)]
    for row in rows:
        row["is_winner"] = row["player_id"] in winners
    trigger = state["end_trigger"] or {}
    state["result"] = {
        "rows": rows,
        "winners": winners,
        "reason": trigger.get("reason"),
        "by": trigger.get("by"),
        "turns": state["turn"],
    }
    state["winner_ids"] = winners
    state["phase"] = "game_over"
    state["game_over"] = True
    state["current_turn"] = None
    state["draw_need"] = 0
    payload = {"winners": winners, "reason": trigger.get("reason")}
    _log(state, "game_over", payload)
    _emit(events, "game_over", payload)


def _advance_turn(state: Dict[str, Any], events: List[Dict[str, Any]]) -> None:
    order = state["turn_order"]
    if state["end_trigger"] is not None:
        if state["final_turns"]:
            nxt = state["final_turns"].pop(0)
            state["turn_index"] = order.index(nxt)
            state["turn"] += 1
            _begin_turn(state, nxt, events)
            return
        _finish_game(state, events)
        return
    state["turn_index"] = (state["turn_index"] + 1) % len(order)
    state["turn"] += 1
    _begin_turn(state, order[state["turn_index"]], events)


def _complete_turn(state: Dict[str, Any], pid: str, events: List[Dict[str, Any]]) -> None:
    if not state["players"][pid]["rack"]:
        payload = {"pid": pid}
        _log(state, "empty_rack", payload)
        _emit(events, "empty_rack", payload)
    _advance_turn(state, events)


# --------------------------------------------------------------------------- #
# Legal-action probes (shared by validation, the UI and the bot)
# --------------------------------------------------------------------------- #

def _rainbow_ready(state: Dict[str, Any], pid: str) -> bool:
    flags = state["turn_flags"]
    if state["phase"] != "actions" or flags["acted"] or flags["rainbow"] or not state["pool"]:
        return False
    return _distinct_species(state["players"][pid]["rack"]) >= RAINBOW_SPECIES


def _create_options(state: Dict[str, Any], pid: str) -> List[Tuple[str, List[int]]]:
    """Species this player could start a family with, and the tiles to use."""
    rack = state["players"][pid]["rack"]
    owned = {group["species"] for group in _owned_groups(state, pid)}
    by_species: Dict[str, List[int]] = {}
    clovers: List[int] = []
    for tile_id in rack:
        species = _species(tile_id)
        if species == CLOVER:
            clovers.append(tile_id)
        else:
            by_species.setdefault(species, []).append(tile_id)
    options = []
    for species, tiles in by_species.items():
        if species in owned:
            continue
        if len(tiles) >= 2:
            options.append((species, tiles))
        elif clovers:
            options.append((species, tiles + clovers[:1]))
    return options


def _extend_options(state: Dict[str, Any], pid: str) -> List[Tuple[Dict[str, Any], int]]:
    rack = state["players"][pid]["rack"]
    rows = []
    for group in _owned_groups(state, pid):
        for tile_id in rack:
            if _species(tile_id) in (group["species"], CLOVER):
                rows.append((group, tile_id))
    return rows


def _swap_options(state: Dict[str, Any], pid: str) -> List[Tuple[Dict[str, Any], Dict[str, Any]]]:
    mine = _owned_groups(state, pid)
    theirs = [group for group in _all_groups(state) if group["owner"] != pid]
    rows = []
    for own in mine:
        for other in theirs:
            if len(own["tiles"]) == len(other["tiles"]):
                rows.append((own, other))
    return rows


def _grab_options(state: Dict[str, Any], pid: str) -> List[Tuple[Dict[str, Any], int]]:
    rack = state["players"][pid]["rack"]
    rows = []
    for group in _all_groups(state):
        if not any(_species(tile_id) == CLOVER for tile_id in group["tiles"]):
            continue
        for tile_id in rack:
            if _species(tile_id) == group["species"]:
                rows.append((group, tile_id))
    return rows


def _two_for_one_ready(state: Dict[str, Any], pid: str) -> bool:
    flags = state["turn_flags"]
    return (state["phase"] == "actions" and not flags["two_for_one"]
            and len(state["players"][pid]["rack"]) >= 2 and bool(state["pool"]))


# --------------------------------------------------------------------------- #
# Action handlers
# --------------------------------------------------------------------------- #

def _act_draw(state: Dict[str, Any], pid: str, action: Dict[str, Any],
              events: List[Dict[str, Any]]) -> Optional[str]:
    refs = action.get("tiles")
    need = state["draw_need"]
    if (not isinstance(refs, list) or len(refs) != need
            or not all(_is_tile_ref(ref) for ref in refs)):
        return "Take exactly %d tile(s) from the centre." % need
    tile_ids = [_resolve_pool_ref(state, pid, ref) for ref in refs]
    if None in tile_ids or len(set(tile_ids)) != need:
        return "Those tiles are no longer in the centre."
    pool = state["pool"]
    face_up = set(state["face_up"])
    taken_public = [_public_tile(tile_id) for tile_id in tile_ids if tile_id in face_up]
    hidden_count = len(tile_ids) - len(taken_public)
    chosen = set(tile_ids)
    state["pool"] = [tile_id for tile_id in pool if tile_id not in chosen]
    state["face_up"] = [tile_id for tile_id in state["face_up"] if tile_id not in chosen]
    state["players"][pid]["rack"].extend(tile_id for tile_id in pool if tile_id in chosen)
    state["phase"] = "actions"
    state["draw_need"] = 0
    payload = {"pid": pid, "face_up": taken_public, "hidden": hidden_count, "count": need}
    _log(state, "draw", payload)
    _emit(events, "draw", payload)
    _maybe_trigger_pool_end(state, pid, events)
    return None


def _act_rainbow(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                 events: List[Dict[str, Any]]) -> Optional[str]:
    if not _rainbow_ready(state, pid):
        return "Rainbow needs 5 different animals and is only possible right after taking tiles."
    tile_id = _resolve_pool_ref(state, pid, action.get("tile"))
    if tile_id is None:
        return "That tile is no longer in the centre."
    rack = state["players"][pid]["rack"]
    # Show the rack as it stands before the extra tile arrives.
    _reveal(state, rack)
    shown = [_public_tile(item) for item in rack]
    face_up = set(state["face_up"])
    state["pool"].remove(tile_id)
    if tile_id in face_up:
        state["face_up"].remove(tile_id)
    rack.append(tile_id)
    state["turn_flags"]["rainbow"] = True
    payload = {
        "pid": pid,
        "rack": shown,
        "tile": _public_tile(tile_id) if tile_id in face_up else None,
        "hidden": 0 if tile_id in face_up else 1,
    }
    _log(state, "rainbow", payload)
    _emit(events, "rainbow", payload)
    _maybe_trigger_pool_end(state, pid, events)
    return None


def _act_create_group(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                      events: List[Dict[str, Any]]) -> Optional[str]:
    tile_ids = action.get("tiles")
    rack = state["players"][pid]["rack"]
    if not isinstance(tile_ids, list) or len(tile_ids) < 2 or len(set(tile_ids)) != len(tile_ids):
        return "A family needs at least 2 different tiles."
    if any(not isinstance(tile_id, int) or tile_id not in rack for tile_id in tile_ids):
        return "Use tiles from your own rack."
    real = [tile_id for tile_id in tile_ids if _species(tile_id) != CLOVER]
    if not real:
        return "A family needs at least one real animal."
    animals = {_species(tile_id) for tile_id in real}
    if len(animals) != 1:
        return "All animals in a family must match."
    species = animals.pop()
    if any(group["species"] == species for group in _owned_groups(state, pid)):
        return "You already have a family of that animal in front of you."
    chosen = set(tile_ids)
    state["players"][pid]["rack"] = [tile_id for tile_id in rack if tile_id not in chosen]
    group_id = state["next_group_id"]
    state["next_group_id"] += 1
    group = {"id": group_id, "owner": pid, "species": species, "tiles": list(tile_ids), "seven": False}
    state["groups"][str(group_id)] = group
    _reveal(state, tile_ids)
    state["turn_flags"]["acted"] = True
    state["turn_flags"]["count"] += 1
    payload = {"pid": pid, "group": group_id, "species": species, "size": len(tile_ids),
               "tiles": [_public_tile(tile_id) for tile_id in tile_ids]}
    _log(state, "create_group", payload)
    _emit(events, "create_group", payload)
    _award_seven(state, pid, group, events)
    return None


def _act_extend(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                events: List[Dict[str, Any]]) -> Optional[str]:
    group_id = action.get("group")
    tile_id = action.get("tile")
    group = state["groups"].get(str(group_id))
    if group is None:
        return "That family does not exist."
    if group["owner"] != pid:
        return "You can only add tiles to your own families."
    rack = state["players"][pid]["rack"]
    if not isinstance(tile_id, int) or tile_id not in rack:
        return "Use a tile from your own rack."
    if _species(tile_id) not in (group["species"], CLOVER):
        return "That tile does not match this family."
    rack.remove(tile_id)
    group["tiles"].append(tile_id)
    _reveal(state, [tile_id])
    state["turn_flags"]["acted"] = True
    state["turn_flags"]["count"] += 1
    payload = {"pid": pid, "group": group["id"], "species": group["species"],
               "size": len(group["tiles"]), "tile": _public_tile(tile_id)}
    _log(state, "extend", payload)
    _emit(events, "extend", payload)
    _award_seven(state, pid, group, events)
    return None


def _act_swap(state: Dict[str, Any], pid: str, action: Dict[str, Any],
              events: List[Dict[str, Any]]) -> Optional[str]:
    own = state["groups"].get(str(action.get("group")))
    other = state["groups"].get(str(action.get("other")))
    if own is None or other is None:
        return "That family does not exist."
    if own["owner"] != pid:
        return "You can only swap away your own families."
    if other["owner"] == pid:
        return "Pick a family that belongs to another player."
    if len(own["tiles"]) != len(other["tiles"]):
        return "Both families must have the same number of tiles."
    other_pid = other["owner"]
    own["owner"], other["owner"] = other["owner"], pid
    state["turn_flags"]["acted"] = True
    state["turn_flags"]["count"] += 1
    state["turn_flags"]["swaps"] = state["turn_flags"].get("swaps", 0) + 1
    payload = {
        "pid": pid, "other_pid": other_pid,
        "group": own["id"], "species": own["species"], "size": len(own["tiles"]),
        "other_group": other["id"], "other_species": other["species"],
    }
    _log(state, "swap", payload)
    _emit(events, "swap", payload)
    return None


def _act_grab_clover(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                     events: List[Dict[str, Any]]) -> Optional[str]:
    group = state["groups"].get(str(action.get("group")))
    tile_id = action.get("tile")
    if group is None:
        return "That family does not exist."
    clover = next((item for item in group["tiles"] if _species(item) == CLOVER), None)
    if clover is None:
        return "That family has no clover to grab."
    rack = state["players"][pid]["rack"]
    if not isinstance(tile_id, int) or tile_id not in rack:
        return "Use a tile from your own rack."
    if _species(tile_id) != group["species"]:
        return "You need the matching animal for that family."
    rack.remove(tile_id)
    group["tiles"] = [tile_id if item == clover else item for item in group["tiles"]]
    rack.append(clover)
    _reveal(state, [tile_id])
    state["turn_flags"]["acted"] = True
    state["turn_flags"]["count"] += 1
    payload = {"pid": pid, "group": group["id"], "owner": group["owner"], "species": group["species"],
               "size": len(group["tiles"]), "tile": _public_tile(tile_id)}
    _log(state, "grab_clover", payload)
    _emit(events, "grab_clover", payload)
    return None


def _act_two_for_one(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                     events: List[Dict[str, Any]]) -> Optional[str]:
    tile_ids = action.get("tiles")
    rack = state["players"][pid]["rack"]
    if state["turn_flags"]["two_for_one"]:
        return "Two-for-one is only possible once per turn."
    if (not isinstance(tile_ids, list) or len(tile_ids) != 2
            or not all(_is_int(tile_id) for tile_id in tile_ids)
            or len(set(tile_ids)) != 2
            or any(tile_id not in rack for tile_id in tile_ids)):
        return "Choose 2 different tiles from your own rack."
    if not state["pool"]:
        return "There is no other tile in the centre to take."
    take = _resolve_pool_ref(state, pid, action.get("take"))
    if take is None or take in tile_ids:
        return "Take a different tile from the centre."
    for tile_id in tile_ids:
        rack.remove(tile_id)
        state["pool"].append(tile_id)
        state["face_up"].append(tile_id)
        _reveal(state, [tile_id])
    face_up = set(state["face_up"])
    state["pool"].remove(take)
    if take in face_up:
        state["face_up"].remove(take)
    rack.append(take)
    state["turn_flags"]["acted"] = True
    state["turn_flags"]["two_for_one"] = True
    state["turn_flags"]["count"] += 1
    payload = {
        "pid": pid,
        "tiles": [_public_tile(tile_id) for tile_id in tile_ids],
        "take": _public_tile(take) if take in face_up else None,
        "hidden": 0 if take in face_up else 1,
    }
    _log(state, "two_for_one", payload)
    _emit(events, "two_for_one", payload)
    return None


def _act_pass(state: Dict[str, Any], pid: str, action: Dict[str, Any],
              events: List[Dict[str, Any]]) -> Optional[str]:
    payload = {"pid": pid}
    _log(state, "pass", payload)
    _emit(events, "pass", payload)
    if len(state["players"][pid]["rack"]) >= RACK_DISCARD_THRESHOLD:
        state["phase"] = "discard"
        return None
    _complete_turn(state, pid, events)
    return None


def _act_discard(state: Dict[str, Any], pid: str, action: Dict[str, Any],
                 events: List[Dict[str, Any]]) -> Optional[str]:
    tile_id = action.get("tile")
    rack = state["players"][pid]["rack"]
    if not isinstance(tile_id, int) or tile_id not in rack:
        return "Choose a tile from your own rack to remove."
    rack.remove(tile_id)
    state["removed"].append(tile_id)
    _reveal(state, [tile_id])
    payload = {"pid": pid, "tile": _public_tile(tile_id)}
    _log(state, "discard", payload)
    _emit(events, "discard", payload)
    _complete_turn(state, pid, events)
    return None


def _handle_end_action(state: Dict[str, Any], pid: str, kind: str,
                       events: List[Dict[str, Any]]) -> Optional[str]:
    humans = _human_ids(state)
    if kind == "confirm_end":
        if pid not in state["ready"]:
            state["ready"].append(pid)
        _emit(events, "confirm_end", {"player_id": pid, "ready": list(state["ready"])})
        return None
    if kind == "play_again":
        if humans and not set(humans) <= set(state["ready"]):
            return "All players must confirm the final results first."
        games_played = int(state.get("games_played", 0)) + 1
        fresh = DoubleSevenGame.init_game({}, [dict(meta) for meta in state["player_meta"].values()])
        state.clear()
        state.update(fresh)
        state["games_played"] = games_played
        _emit(events, "play_again", {"games_played": games_played})
        return None
    return "The game is over."


_ACTION_HANDLERS = {
    "draw": _act_draw,
    "rainbow": _act_rainbow,
    "create_group": _act_create_group,
    "extend": _act_extend,
    "swap": _act_swap,
    "grab_clover": _act_grab_clover,
    "two_for_one": _act_two_for_one,
    "pass": _act_pass,
    "discard": _act_discard,
}


# --------------------------------------------------------------------------- #
# Bot (reads only its own rack and public table information)
# --------------------------------------------------------------------------- #

def _tile_want(state: Dict[str, Any], pid: str, tile_id: int, rack: Sequence[int]) -> int:
    """How much the bot wants a face-up centre tile (higher is better)."""
    species = _species(tile_id)
    if species == CLOVER:
        return 6
    owned = _owned_groups(state, pid)
    for group in owned:
        if group["species"] == species:
            if not group["seven"] and len(group["tiles"]) >= SEVEN_SIZE - 2:
                return 8
            return 5
    held = Counter(_species(item) for item in rack if _species(item) != CLOVER)
    if held.get(species, 0) >= 1:
        return 4
    return 2


def _keep_value(state: Dict[str, Any], pid: str, tile_id: int, rack: Sequence[int]) -> int:
    species = _species(tile_id)
    if species == CLOVER:
        return 4
    if any(group["species"] == species for group in _owned_groups(state, pid)):
        return 5
    same = sum(1 for item in rack if _species(item) == species)
    return 3 if same >= 2 else 1


def _supply(rack: Sequence[int], species: str, need: int) -> bool:
    available = sum(1 for item in rack if _species(item) in (species, CLOVER))
    return available >= need


def _bot_draw(state: Dict[str, Any], pid: str) -> Dict[str, Any]:
    need = state["draw_need"]
    rack = state["players"][pid]["rack"]
    rng = _rng(state)
    face_up = list(state["face_up"])
    face_set = set(face_up)
    hidden = [tile_id for tile_id in state["pool"] if tile_id not in face_set]
    scored = sorted(face_up, key=lambda tile_id: (-_tile_want(state, pid, tile_id, rack), rng.random()))
    chosen = [tile_id for tile_id in scored if _tile_want(state, pid, tile_id, rack) >= 3][:need]
    rng.shuffle(hidden)
    while len(chosen) < need and hidden:
        chosen.append(hidden.pop())
    for tile_id in scored:
        if len(chosen) >= need:
            break
        if tile_id not in chosen:
            chosen.append(tile_id)
    return {"type": "draw", "tiles": chosen[:need]}


def _bot_pick_one(state: Dict[str, Any], pid: str) -> int:
    rack = state["players"][pid]["rack"]
    face_up = list(state["face_up"])
    if face_up:
        best = max(face_up, key=lambda tile_id: _tile_want(state, pid, tile_id, rack))
        if _tile_want(state, pid, best, rack) >= 3:
            return best
    face_set = set(face_up)
    hidden = [tile_id for tile_id in state["pool"] if tile_id not in face_set]
    if hidden:
        return _rng(state).choice(hidden)
    return state["pool"][0]


def _bot_discard(state: Dict[str, Any], pid: str) -> Dict[str, Any]:
    rack = state["players"][pid]["rack"]
    worst = min(rack, key=lambda tile_id: (_keep_value(state, pid, tile_id, rack), tile_id))
    return {"type": "discard", "tile": worst}


def _bot_action(state: Dict[str, Any], pid: str) -> Dict[str, Any]:
    player = state["players"][pid]
    rack = player["rack"]
    flags = state["turn_flags"]
    if flags["count"] >= BOT_MAX_ACTIONS:
        return {"type": "pass"}

    # 1. A clover in any laid-out family can be swapped for a matching animal.
    grabs = _grab_options(state, pid)
    if grabs:
        grabs.sort(key=lambda row: (row[0]["owner"] != pid, row[0]["id"]))
        group, tile_id = grabs[0]
        return {"type": "grab_clover", "group": group["id"], "tile": tile_id}

    # 2. Push one of my own families to seven tiles.
    for group in sorted(_owned_groups(state, pid), key=lambda item: (-len(item["tiles"]), item["id"])):
        if group["seven"]:
            continue
        missing = SEVEN_SIZE - len(group["tiles"])
        if 0 < missing <= _supply(rack, group["species"], missing):
            tile_id = next(item for item in rack if _species(item) in (group["species"], CLOVER))
            return {"type": "extend", "group": group["id"], "tile": tile_id}

    # 3. Swap into a family that can be pushed to seven tiles this turn. Only
    #    once per turn, so the bot can never trade the same pair back and forth.
    if flags.get("swaps", 0) < 1:
        for own, other in _swap_options(state, pid):
            if own["seven"] or other["seven"]:
                continue
            missing = SEVEN_SIZE - len(other["tiles"])
            if 0 < missing <= _supply(rack, other["species"], missing):
                return {"type": "swap", "group": own["id"], "other": other["id"]}

    # 4. Start new families, largest matching set first.
    creates = sorted(_create_options(state, pid), key=lambda row: (-len(row[1]), row[0]))
    if creates:
        species, tiles = creates[0]
        clovers = [item for item in rack if _species(item) == CLOVER and item not in tiles]
        # Spend clovers on a new family only when they complete a seven.
        while clovers and len(tiles) < SEVEN_SIZE and len(tiles) + len(clovers) >= SEVEN_SIZE:
            tiles = tiles + [clovers.pop()]
        return {"type": "create_group", "tiles": tiles}

    # 5. Add matching tiles (and spare clovers) to my families: every tile laid
    #    out is a point.
    extends = _extend_options(state, pid)
    if extends:
        def extend_rank(row: Tuple[Dict[str, Any], int]) -> Tuple[int, int, int]:
            group, tile_id = row
            return (0 if _species(tile_id) != CLOVER else 1,
                    0 if not group["seven"] else 1,
                    -len(group["tiles"]))
        extends.sort(key=extend_rank)
        group, tile_id = extends[0]
        return {"type": "extend", "group": group["id"], "tile": tile_id}

    # 6. Trade two weak rack tiles for a strong face-up tile.
    if _two_for_one_ready(state, pid) and len(rack) >= 4 and state["face_up"]:
        ranked_rack = sorted(rack, key=lambda item: (_keep_value(state, pid, item, rack), item))
        best_pool = max(state["face_up"], key=lambda item: _tile_want(state, pid, item, rack))
        if _tile_want(state, pid, best_pool, rack) >= 5 and _keep_value(state, pid, ranked_rack[0], rack) <= 3:
            return {"type": "two_for_one", "tiles": ranked_rack[:2], "take": best_pool}

    return {"type": "pass"}


def _bot_choose(state: Dict[str, Any], bot_id: str) -> Optional[Dict[str, Any]]:
    if state["game_over"] or state["current_turn"] != bot_id:
        return None
    if state["phase"] == "draw":
        return _bot_draw(state, bot_id)
    if state["phase"] == "discard":
        return _bot_discard(state, bot_id)
    if state["phase"] == "actions":
        if _rainbow_ready(state, bot_id):
            return {"type": "rainbow", "tile": _bot_pick_one(state, bot_id)}
        return _bot_action(state, bot_id)
    return None


# --------------------------------------------------------------------------- #
# Game class
# --------------------------------------------------------------------------- #

class DoubleSevenGame:
    game_id = "double_seven"
    min_players = 2
    max_players = 4
    supported_player_counts = (2, 3, 4)
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        bot_delay_ms=650,
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Double Seven game is still active. Reconnect to the existing room.",
        room_load_message="This Double Seven game is still active. Reconnect to the existing room.",
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        notify_confirmed_end=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        cfg = dict(config or {})
        if not CONFIG_VALIDATOR.is_valid(cfg):
            raise ValueError("Invalid Double Seven configuration.")
        if not DoubleSevenGame.min_players <= len(players) <= DoubleSevenGame.max_players:
            raise ValueError("Double Seven requires 2 to 4 players.")
        meta: Dict[str, Dict[str, Any]] = {}
        for player in players:
            pid = player.get("player_id")
            if not isinstance(pid, str) or not pid or pid in meta:
                raise ValueError("Player IDs must be unique nonempty strings.")
            meta[pid] = {
                "player_id": pid,
                "name": player.get("name", pid),
                "seat": player.get("seat", 0),
                "is_bot": bool(player.get("is_bot")),
            }
        order = sorted(meta, key=lambda pid: (meta[pid]["seat"], pid))
        seed = str(cfg.get("seed", secrets.token_hex(16)))
        state: Dict[str, Any] = {
            "game_id": DoubleSevenGame.game_id,
            "version": 1,
            "config": {"seed": seed},
            "seed": seed,
            "rng_counter": 0,
            "player_meta": meta,
            "turn_order": order,
            "players": {pid: {"rack": [], "sevens": 0, "double_seven": False} for pid in order},
            "groups": {},
            "next_group_id": 1,
            "pool": [],
            "face_up": [],
            "revealed": [],
            "removed": [],
            "sevens_left": SEVEN_TOKENS,
            "double_left": DOUBLE_SEVEN_TOKENS,
            "turn": 1,
            "turn_index": 0,
            "current_turn": None,
            "phase": "draw",
            "draw_need": DRAW_COUNT,
            "turn_flags": {"acted": False, "rainbow": False, "two_for_one": False, "count": 0, "swaps": 0},
            "end_trigger": None,
            "final_turns": [],
            "game_over": False,
            "winner_ids": [],
            "ready": [],
            "result": None,
            "log": [],
            "games_played": 0,
        }
        rng = _rng(state)
        tiles = list(range(TILE_COUNT))
        rng.shuffle(tiles)
        for pid in order:
            state["players"][pid]["rack"] = [tiles.pop() for _ in range(START_RACK)]
        state["pool"] = tiles
        state["turn_index"] = rng.randrange(len(order))
        events: List[Dict[str, Any]] = []
        _begin_turn(state, order[state["turn_index"]], events)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        is_bot = bool(state["player_meta"][player_id].get("is_bot"))
        if state["game_over"]:
            if is_bot:
                return []
            actions = []
            if player_id not in state["ready"]:
                actions.append("confirm_end")
            if set(_human_ids(state)) <= set(state["ready"]):
                actions.append("play_again")
            return actions
        if state["current_turn"] != player_id:
            return []
        phase = state["phase"]
        if phase == "draw":
            return ["draw"]
        if phase == "discard":
            return ["discard"]
        actions = ["pass"]
        if _rainbow_ready(state, player_id):
            actions.append("rainbow")
        if _create_options(state, player_id):
            actions.append("create_group")
        if _extend_options(state, player_id):
            actions.append("extend")
        if _swap_options(state, player_id):
            actions.append("swap")
        if _grab_options(state, player_id):
            actions.append("grab_clover")
        if _two_for_one_ready(state, player_id):
            actions.append("two_for_one")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "Unknown player."
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "Invalid action."
        kind = action["type"]
        events: List[Dict[str, Any]] = []
        if state["game_over"]:
            error = _handle_end_action(state, player_id, kind, events)
            return ([] if error else events), error
        if state["current_turn"] != player_id:
            return [], "It is not your turn."
        handler = _ACTION_HANDLERS.get(kind)
        if handler is None:
            return [], "Invalid action."
        phase = state["phase"]
        if kind == "draw" and phase != "draw":
            return [], "You can only take tiles at the start of your turn."
        if kind == "discard" and phase != "discard":
            return [], "There is nothing to remove right now."
        if kind not in ("draw", "discard") and phase != "actions":
            return [], "Finish the current step first."
        error = handler(state, player_id, action, events)
        return ([] if error else events), error

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        order = state["turn_order"]
        reveal_all = bool(state["game_over"])
        known = set(state["revealed"])
        players = []
        for pid in order:
            player = state["players"][pid]
            meta = state["player_meta"][pid]
            groups = _public_groups(state, pid)
            table_points = sum(group["size"] for group in groups)
            sevens = int(player["sevens"])
            double = bool(player["double_seven"])
            rack = player["rack"]
            row: Dict[str, Any] = {
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "rack_count": len(rack),
                "rack_known": [_public_tile(tile_id) for tile_id in rack
                               if tile_id in known or reveal_all],
                "groups": groups,
                "table_points": table_points,
                "sevens": sevens,
                "double_seven": double,
                "score": table_points + sevens + (2 if double else 0),
            }
            if pid == viewer_id or reveal_all:
                row["rack"] = [_public_tile(tile_id) for tile_id in rack]
            players.append(row)

        own = state["players"].get(viewer_id)
        face_up = [_public_tile(tile_id) for tile_id in state["face_up"]]
        face_set = set(state["face_up"])
        current = state["current_turn"]
        flags = state["turn_flags"]
        return {
            "game_id": DoubleSevenGame.game_id,
            "you": viewer_id,
            "phase": state["phase"],
            "turn": state["turn"],
            "turn_order": list(order),
            "current_turn": current,
            "draw_need": state["draw_need"],
            "flags": {
                "acted": bool(flags["acted"]),
                "rainbow_used": bool(flags["rainbow"]),
                "rainbow_ready": bool(current and not state["game_over"] and _rainbow_ready(state, current)),
                "two_for_one_used": bool(flags["two_for_one"]),
                "must_discard": state["phase"] == "discard",
            },
            "players": players,
            "pool": {
                "count": len(state["pool"]),
                "face_up": face_up,
                "hidden": [_hidden_token(state, tile_id) for tile_id in state["pool"] if tile_id not in face_set],
            },
            "your_rack": [_public_tile(tile_id) for tile_id in own["rack"]] if own else [],
            "rack_species": _distinct_species(own["rack"]) if own else 0,
            "sevens_left": state["sevens_left"],
            "double_left": state["double_left"],
            "end_trigger": copy.deepcopy(state["end_trigger"]),
            "final_turns": list(state["final_turns"]),
            "legal_actions": DoubleSevenGame.get_legal_actions(state, viewer_id),
            "ready": list(state["ready"]),
            "game_over": bool(state["game_over"]),
            "winner_ids": list(state["winner_ids"]),
            "result": copy.deepcopy(state["result"]),
            "log": copy.deepcopy(state["log"]),
            "games_played": state.get("games_played", 0),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        return _bot_choose(state, bot_id)

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        state = copy.deepcopy(payload)
        try:
            if state["game_id"] != DoubleSevenGame.game_id or state["version"] != 1:
                raise ValueError("Unknown Double Seven save version.")
            order = state["turn_order"]
            assert 2 <= len(order) <= 4 and len(set(order)) == len(order)
            assert set(order) == set(state["players"]) == set(state["player_meta"])
            assert state["phase"] in ("draw", "actions", "discard", "game_over")
            assert state["game_over"] == (state["phase"] == "game_over")
            assert 0 <= state["turn_index"] < len(order)
            assert type(state["turn"]) is int and state["turn"] >= 1
            assert state["phase"] == "game_over" or state["current_turn"] == order[state["turn_index"]]
            tiles = list(state["pool"]) + list(state["removed"])
            for pid in order:
                player = state["players"][pid]
                tiles += list(player["rack"])
                assert type(player["sevens"]) is int and player["sevens"] >= 0
                assert type(player["double_seven"]) is bool
            for group in state["groups"].values():
                assert group["owner"] in state["players"]
                assert group["species"] in SPECIES
                real = [tile_id for tile_id in group["tiles"] if _species(tile_id) != CLOVER]
                assert len(group["tiles"]) >= 2 and real
                assert {_species(tile_id) for tile_id in real} == {group["species"]}
                tiles += list(group["tiles"])
            assert Counter(tiles) == Counter(range(TILE_COUNT))
            assert set(state["face_up"]) <= set(state["pool"])
            assert len(state["face_up"]) == len(set(state["face_up"]))
            assert set(state["revealed"]) <= set(range(TILE_COUNT))
            assert set(state["ready"]) <= set(order)
            assert set(state["winner_ids"]) <= set(order)
        except (AssertionError, KeyError, TypeError, IndexError, ValueError) as exc:
            raise ValueError("Invalid Double Seven save.") from exc
        return state


SERVER_HOOKS = DoubleSevenGame.SERVER_HOOKS
supported_player_counts = DoubleSevenGame.supported_player_counts
