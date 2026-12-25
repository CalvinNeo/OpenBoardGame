"""Server-authoritative, DM-led Chinese D&D starter table.

Two adventures ship with the game (see ``ADVENTURES``): Heroes of the
Borderlands (the default) and Lost Mine of Phandelver. A room picks one through
``config["adventure"]``; scenes, regions, start, shop and haven all come
from that adventure.

The Dungeon Master seat is either the first human seat (the original 3-5
player table) or an Agent (``dm_mode == "agent"``). In Agent mode the DM is a
virtual seat that never appears in ``state["players"]``; it is driven through
the same DM actions a human DM uses, so every ruling still goes through the
rules engine.
"""
import copy
import heapq
import random
import re
import secrets
from collections import deque
from typing import Any, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.agent_runtime import AgentRequest, AgentRole
from game.dnd_starter_set_data import (
    ABILITIES, ADVENTURES, BACKGROUNDS, CLASSES, CONDITIONS, DEFAULT_ADVENTURE, GENERIC_ITEM_HINTS,
    GENERIC_ITEM_NOUNS, ITEM_ART_GENERIC_MAP, ITEM_ART_KEYWORDS, ITEM_CATALOG, MONSTERS,
    SKILLS, SPECIES, SPELLS, WEAPONS,
)
from game.server_hooks import GameServerHooks, GameTimer

AGENT_DM_ID = "agent:dm"
AGENT_DM_NAME = "Agent 地下城主"
DM_MODES = ("human", "agent")
_MAX_AGENT_ACTIONS = 12
_MAX_AGENT_ITEMS = 4
_MAX_AGENT_OPTIONS = 4
_MAX_OPTION_LENGTH = 80
_MAX_AUTO_STEPS = 200
# The adventure log is part of the story, so the engine keeps every entry of a
# normal session instead of the last hundred.
_HISTORY_LIMIT = 1000
_MAX_ITEMS = 40
_MAX_ITEM_NAME = 40
_MAX_ITEM_TEXT = 600
# Adventurers need the same combat numbers the DM reads off the stat block to
# pick a target: hit points, armor class, attack, damage, reach and speed.
# Scene prompts, hidden DCs, private notes and the dice seed stay DM-only.
_PUBLIC_MONSTER_FIELDS = ("id", "owner", "name", "side", "emoji", "kind", "pos", "conditions",
                          "hp", "max_hp", "ac", "attack", "damage", "range", "speed")
# Every monster kind has an original portrait under static/assets. Saves taken
# before the portraits only carry the display name, so the kind is inferred
# from it; the client falls back to the emoji when there is no match.
def _monster_kind(monster: Dict) -> str:
    kind = monster.get("kind")
    if kind in MONSTERS:
        return kind
    name = str(monster.get("name") or "")
    for key, profile in MONSTERS.items():
        if name == profile["name"] or name.startswith(profile["name"] + " "):
            return key
    return ""


def _monster_art(monster: Dict) -> str:
    kind = _monster_kind(monster)
    return f"/static/assets/dnd_starter_set/monsters/dnd_monster_{kind}.jpg?v=1" if kind else ""


# --- plot objects: what the text names, whether the party has it, how to get it
_BACK_MENTION = re.compile(r"背面(?:还)?(?:画着|写着|标着|有|是)[^。！？\n]*[。！？]?")
_DEFAULT_ITEM_HINT = "目前没有「{name}」。可以让 DM 把它交给队伍，或在 DM 面板的「物品与线索」里登记。"


def _derive_items(state: Dict, log: bool = True) -> None:
    """Something an item says it carries becomes an item of its own.

    A letter that mentions a map drawn on its back must show that map in the
    bag. Saves written before this rule get the same backfill on load, without
    a log row so a reload never rewrites the story.
    """
    items = state.setdefault("items", [])
    for row in list(items):
        if row.get("derived_from") or len(items) >= _MAX_ITEMS:
            continue
        sentence = _BACK_MENTION.search(row["text"])
        if not sentence:
            continue
        if any(other.get("derived_from") == row["id"] for other in items):
            continue
        base = row["name"].split("的")[-1]
        kind = "地图" if any(word in row["text"] for word in ("地图", "路线", "图")) else "内容"
        name = f"{base}背面的{kind}"[:_MAX_ITEM_NAME]
        if any(other["name"] == name for other in items):
            continue
        # Prefer what the DM already wrote about the back in the narration.
        text = ""
        for entry in reversed(state.get("history") or []):
            body = str(entry.get("text") or "")
            if entry.get("kind") == "narration" and "背面" in body and any(
                    word in body for word in (base, "地图", "路线", "粗线", "炭笔", "信纸", "图")):
                text = body.replace("**", "").strip()
                break
        if not text:
            text = sentence.group(0).strip()
        state["item_seq"] = int(state.get("item_seq", 0)) + 1
        items.append({"id": state["item_seq"], "name": name, "text": text[:_MAX_ITEM_TEXT],
                      "scene": row.get("scene", state["scene"]), "derived_from": row["id"]})
        if log:
            _log(state, f"🎒 获得：{name}", [], "item")
    # A narration can also hand something over: the lookout draws a sketch and
    # the party takes the map. Catalog entries with derive_when spell out what
    # counts, so the drawing ends up in the bag instead of only in the story.
    narrations = [str(entry.get("text") or "") for entry in state.get("history") or []
                  if entry.get("kind") == "narration"]
    if not narrations:
        return
    adventure = _adv_id(state)
    for entry in ITEM_CATALOG:
        patterns = entry.get("derive_when")
        if not patterns or entry.get("adventure") not in (None, adventure) or len(items) >= _MAX_ITEMS:
            continue
        if any(_item_matches(row, entry) for row in items):
            continue
        if not all(any(re.search(pattern, text) for text in narrations) for pattern in patterns):
            continue
        text = next((body.replace("**", "").strip() for body in narrations if re.search(patterns[0], body)), "")
        state["item_seq"] = int(state.get("item_seq", 0)) + 1
        items.append({"id": state["item_seq"], "name": entry["name"], "text": (text or entry["hint"])[:_MAX_ITEM_TEXT],
                      "scene": state["scene"], "derived_from": "narration"})
        if log:
            _log(state, f'🎒 获得：{entry["name"]}', [], "item")


def _match_score(row: Dict, entry: Dict) -> int:
    """How specifically a catalog entry names this item; 0 means no match."""
    name = str(row.get("name") or "")
    if name == entry["name"]:
        return 1000 + len(name)
    return max((len(term) for term in entry["terms"] if term in name), default=0)


def _item_matches(row: Dict, entry: Dict) -> bool:
    return _match_score(row, entry) > 0


def _catalog_entry(row: Dict, adventure: str) -> Optional[Dict]:
    """The most specific catalog entry for an item, or None."""
    best, score = None, 0
    for entry in ITEM_CATALOG:
        if entry.get("adventure") not in (None, adventure):
            continue
        value = _match_score(row, entry)
        if value > score:
            best, score = entry, value
    return best


def _item_art(row: Dict, entry: Optional[Dict] = None) -> Tuple[str, bool]:
    """The picture for an item, and whether it is only a generic map sketch.

    A catalog entry carries its own picture. An item the DM named on its own
    only gets one when it is a map, from the name keywords or, failing that,
    the generic sketch.
    """
    name = str(row.get("name") or "")
    if entry and entry.get("art"):
        return f'{entry["art"]}?v=1', False
    if row.get("derived_from") or any(word in name for word in ("地图", "简图", "草图", "路线图")):
        for word, art in ITEM_ART_KEYWORDS:
            if word in name:
                return f"{art}?v=1", False
        return f"{ITEM_ART_GENERIC_MAP}?v=1", True
    return "", False


def _item_links(state: Dict) -> List[Dict]:
    """Every plot object the text can name, with whether the party has it and
    how to get it, so the client can turn mentions into links."""
    adventure = _adv_id(state)
    scenes = _scenes(state)
    owned = state.get("items", [])
    entries = [entry for entry in ITEM_CATALOG if entry.get("adventure") in (None, adventure)]
    # Each item belongs to its most specific entry, so a map drawn on the back
    # of a letter is not filed under the letter.
    by_entry, matched = {}, set()
    for row in owned:
        entry = _catalog_entry(row, adventure)
        if entry:
            by_entry.setdefault(entry["id"], row)
            matched.add(row["id"])
    links = []
    for entry in entries:
        hit = by_entry.get(entry["id"])
        art, sketch = _item_art(hit, entry) if hit else ("", False)
        if not hit and entry.get("showcase") and entry.get("art"):
            # Marks and emblems are illustrations, not bag items: show the picture.
            art = f'{entry["art"]}?v=1'
        links.append({"key": entry["id"], "name": entry["name"], "terms": list(entry["terms"]),
                      "owned": hit is not None, "hint": entry.get("hint", ""),
                      "text": hit["text"] if hit else "", "art": art, "art_sketch": sketch,
                      "showcase": bool(entry.get("showcase")), "note": entry.get("note", ""),
                      "scene": scenes[hit["scene"]]["name"] if hit and hit.get("scene") in scenes else "",
                      "derived": bool(entry.get("derived"))})
    for row in owned:
        if row["id"] in matched:
            continue
        art, sketch = _item_art(row, _catalog_entry(row, adventure))
        links.append({"key": f'item{row["id"]}', "name": row["name"], "terms": [row["name"]],
                      "owned": True, "hint": "", "text": row["text"], "art": art, "art_sketch": sketch,
                      "showcase": False, "note": "",
                      "scene": scenes[row["scene"]]["name"] if row.get("scene") in scenes else "",
                      "derived": bool(row.get("derived_from"))})
    return links


def _item_nouns() -> List[Dict[str, str]]:
    return [{"term": term, "hint": GENERIC_ITEM_HINTS.get(term, _DEFAULT_ITEM_HINT.format(name=term))}
            for term in GENERIC_ITEM_NOUNS]

_AGENT_DM_ACTIONS = frozenset({
    "travel", "encounter", "request_check", "cancel_check", "resolve",
    "adjust_hp", "condition", "level_up", "finish", "rest",
    "end_turn", "move", "attack", "item_add",
})

# The action schema cannot know which adventure a room picked, so route
# fields accept every scene id; ``_apply`` then checks the chosen adventure.
ALL_SCENE_IDS = tuple(dict.fromkeys(sid for adv in ADVENTURES.values() for sid in adv["scenes"]))

_STRING = {"type": "string", "minLength": 1, "maxLength": 100}
_TEXT = {"type": "string", "minLength": 1, "maxLength": 1200}
_ACTION_FIELDS = {
    "choose": {"class_id": {"enum": list(CLASSES)}, "species": {"enum": list(SPECIES)}, "background": {"enum": list(BACKGROUNDS)}},
    "ready": {}, "next_round": {}, "encounter": {}, "end_turn": {}, "dodge": {}, "disengage": {}, "dash": {},
    "auto_battle": {"enabled": {"type": "boolean"}},
    "second_wind": {}, "action_surge": {}, "cunning_dash": {}, "cunning_disengage": {}, "stand": {},
    "travel": {"scene": {"enum": list(ALL_SCENE_IDS)}},
    "attack": {"target": _STRING, "weapon": {"enum": [*WEAPONS, "monster"]}},
    "move": {"x": {"type": "integer", "minimum": 0, "maximum": 9}, "y": {"type": "integer", "minimum": 0, "maximum": 7}},
    "cast": {"spell": {"enum": list(SPELLS)}, "target": _STRING, "slot": {"type": "integer", "minimum": 0, "maximum": 2}},
    "potion": {"target": _STRING}, "stabilize": {"target": _STRING},
    "rest": {"kind": {"enum": ["short", "long"]}}, "buy_potion": {},
    "request_check": {"target": _STRING, "ability": {"enum": [*ABILITIES, *SKILLS]}, "kind": {"enum": ["check", "save"]},
                      "dc": {"type": "integer", "minimum": 5, "maximum": 30}, "mode": {"type": "integer", "minimum": -1, "maximum": 1}},
    "roll_check": {}, "cancel_check": {},
    "narrate": {"text": _TEXT}, "note": {"text": {"type": "string", "maxLength": 4000}},
    "say": {"text": {"type": "string", "minLength": 1, "maxLength": 400}},
    "resolve": {"outcome": {"enum": ["peace", "victory"]}, "reason": _TEXT},
    "adjust_hp": {"target": _STRING, "delta": {"type": "integer", "minimum": -100, "maximum": 100}, "reason": _TEXT},
    "condition": {"target": _STRING, "condition": {"enum": list(CONDITIONS)}, "enabled": {"type": "boolean"}},
    "level_up": {}, "finish": {"reason": _TEXT},
    "item_add": {"name": {"type": "string", "minLength": 1, "maxLength": _MAX_ITEM_NAME},
                 "text": {"type": "string", "minLength": 1, "maxLength": _MAX_ITEM_TEXT}},
    "item_remove": {"id": {"type": "integer", "minimum": 1}},
}
# A ``say`` may carry the quick-input intent the player tapped. The message
# stays the single entry point; the intent only tells the rules engine which
# button the text came from.
_SAY_INTENTS = ("travel", "rest", "potion", "stabilize", "second_wind", "buy_potion")
_OPTIONAL_FIELDS = {
    "say": {
        "intent": {"enum": list(_SAY_INTENTS)},
        "scene": {"enum": list(ALL_SCENE_IDS)},
        "target": _STRING,
    },
}
ACTION_SCHEMA = {"oneOf": [
    {"type": "object", "properties": {"type": {"const": kind}, "game_instance_id": _STRING,
     "window_id": {"type": "integer", "minimum": 0}, **fields, **_OPTIONAL_FIELDS.get(kind, {})},
     "required": ["type", "game_instance_id", "window_id", *fields], "additionalProperties": False}
    for kind, fields in _ACTION_FIELDS.items()
]}
CONFIG_SCHEMA = {"type": "object", "properties": {"seed": {"type": "integer"}, "dm_mode": {"enum": list(DM_MODES)},
                                                    "adventure": {"enum": list(ADVENTURES)}},
                 "additionalProperties": False}
_ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
_CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)
REVIEW_PHASES = ("round_review", "encounter_review", "final_review")
PHASES = ("setup", "exploration", "combat", *REVIEW_PHASES, "game_over")


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def _log(state: Dict, text: str, actors: Optional[List[str]] = None, kind: str = "action") -> None:
    row = {"seq": state["log_seq"], "text": text, "actors": actors or [], "kind": kind}
    state["log_seq"] += 1
    state["history"].append(row)
    state["history"] = state["history"][-_HISTORY_LIMIT:]
    state["round_log"].append(row)
    state["round_log"] = state["round_log"][-100:]


def _die(state: Dict, sides: int) -> int:
    rng = random.Random(f'{state["seed"]}:{state["rng_step"]}')
    state["rng_step"] += 1
    return rng.randint(1, sides)


def _dice(state: Dict, count: int, sides: int) -> int:
    return sum(_die(state, sides) for _ in range(count))


def _d20(state: Dict, actor: Dict, mode: int = 0) -> Tuple[int, List[int]]:
    rolls = [_die(state, 20) for _ in range(2 if mode else 1)]
    if actor.get("species") == "halfling":
        rolls = [_die(state, 20) if value == 1 else value for value in rolls]
    return (max(rolls) if mode > 0 else min(rolls)), rolls


def _agent_dm(state: Dict) -> bool:
    """True when an Agent, not a human seat, holds the DM chair."""
    return state.get("dm_mode") == "agent" and state.get("dm") == AGENT_DM_ID


def _queue_dm(state: Dict, pid: str) -> None:
    """A hero did something the Agent DM owes the table an answer for."""
    if _agent_dm(state) and pid != state["dm"] and state["phase"] in ("exploration", "combat"):
        state["dm_pending"] = True
        # The reason for the pending turn is replaced, so an intent that the
        # rules engine already ran no longer describes it.
        state["dm_intent"] = None


def _dm_scope(state: Dict) -> Optional[str]:
    """What the Agent DM must do right now, or None when players hold the turn."""
    if not _agent_dm(state) or state.get("game_over"):
        return None
    if state["phase"] not in ("exploration", "combat") or state["pending_check"]:
        return None
    if state["phase"] == "combat" and state["current_turn"] == state["dm"]:
        return "monster_turn"
    return "ruling" if state.get("dm_pending") else None


def _phase(state: Dict, phase: str) -> None:
    state["phase"] = phase
    state["window_id"] += 1
    state["ready"] = []
    state["auto_ready"] = []
    state["confirm_fallback"] = None
    # Suggestions belong to the scene and phase the DM just described.
    state["dm_options"] = []
    if phase != "combat":
        state["current_turn"] = None


def _units(state: Dict) -> Dict:
    return {**state["heroes"], **state["monsters"]}


def _unit(state: Dict, uid: str) -> Dict:
    _require(uid in _units(state), "目标不存在")
    return _units(state)[uid]


def _distance(a: List[int], b: List[int]) -> int:
    return max(abs(a[0] - b[0]), abs(a[1] - b[1]))


def _enemy(a: Dict, b: Dict) -> bool:
    return a["side"] != b["side"]


def _conscious(unit: Dict) -> bool:
    return unit["hp"] > 0 and "stunned" not in unit["conditions"]


def _adv_id(state: Dict) -> str:
    adventure = state.get("adventure")
    return adventure if adventure in ADVENTURES else DEFAULT_ADVENTURE


def _adventure(state: Dict) -> Dict:
    return ADVENTURES[_adv_id(state)]


def _scenes(state: Dict) -> Dict:
    return _adventure(state)["scenes"]


def _scene(state: Dict) -> Dict:
    return _scenes(state)[state["scene"]]


def _plan_map(scene: Dict) -> Optional[Dict]:
    """Expand a hand-drawn scene plan into the tactical map used by the engine."""
    plan = scene.get("plan")
    if not plan:
        return None
    rows = plan["rows"]
    width = len(rows[0])
    walls, rough, doors, blocks, heroes, monsters = [], [], [], [], [], []
    for y, row in enumerate(rows):
        if len(row) != width:
            raise ValueError(f"Uneven floor plan row {y}")
        for x, ch in enumerate(row):
            if ch == "#":
                walls.append([x, y])
            elif ch == "~":
                rough.append([x, y])
            elif ch == "+":
                doors.append([x, y])
            elif ch == "o":
                blocks.append([x, y])
            elif ch == "H":
                heroes.append([x, y])
            elif ch == "M":
                monsters.append([x, y])
            elif ch != ".":
                raise ValueError(f"Unknown floor plan cell {ch!r}")
    solid = {tuple(p) for p in walls + blocks}
    if any(tuple(p) in solid for p in heroes + monsters):
        raise ValueError("Floor plan spawn on a wall or obstacle")
    return {"width": width, "height": len(rows), "walls": walls, "rough": rough, "doors": doors,
            "blocks": blocks,
            "rooms": copy.deepcopy(plan.get("rooms", [])), "props": copy.deepcopy(plan.get("props", [])),
            "hero_spawns": heroes, "monster_spawns": monsters, "terrain": scene["terrain"], "planned": True,
            "art": plan.get("art", "")}


def _public_map(state: Dict) -> Dict:
    """The map as every seat sees it: no monster entry squares."""
    data = copy.deepcopy(state["map"])
    data.pop("hero_spawns", None)
    data.pop("monster_spawns", None)
    return data


def _nearest_free(state: Dict, origin: Tuple[int, int], taken: set) -> List[int]:
    width, height = state["map"]["width"], state["map"]["height"]
    walls = {tuple(p) for p in state["map"]["walls"]} | {tuple(p) for p in state["map"].get("blocks", [])}
    seen, queue = {tuple(origin)}, deque([tuple(origin)])
    while queue:
        pos = queue.popleft()
        if pos not in walls and pos not in taken:
            return list(pos)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nxt = pos[0] + dx, pos[1] + dy
            if 0 <= nxt[0] < width and 0 <= nxt[1] < height and nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return list(origin)


def _place(units: List[Dict], spawns: List[List[int]], state: Dict, taken: set) -> None:
    """Put units on the plan's entry squares, spilling to the nearest free one."""
    for i, unit in enumerate(units):
        cell = tuple(spawns[i]) if i < len(spawns) else None
        if cell is None or cell in taken:
            origin = tuple(spawns[i % len(spawns)]) if spawns else tuple(unit["pos"])
            cell = tuple(_nearest_free(state, origin, taken))
        unit["pos"] = list(cell)
        taken.add(cell)


def _place_party(state: Dict) -> None:
    """Exploration shows the party standing on the plan's entry squares."""
    spawns = state["map"].get("hero_spawns") or []
    if spawns:
        _place(list(state["heroes"].values()), spawns, state, set())


# Fields a scene plan adds on top of the tactical layer. A saved map without
# any of them comes from before the plans existed.
_PLAN_FIELDS = ("doors", "blocks", "rooms", "props", "hero_spawns", "monster_spawns", "planned")


def _rehome_units(state: Dict) -> None:
    """Seat every unit on a free square of the current plan.

    Used when a save carries the map of a plan that has since been redrawn, so
    nobody is left inside a wall or on a square that no longer exists.
    """
    map_ = state["map"]
    width, height = map_["width"], map_["height"]
    solid = {tuple(p) for p in map_["walls"]} | {tuple(p) for p in map_.get("blocks", [])}
    hero_spawns = [tuple(p) for p in map_.get("hero_spawns") or []]
    monster_spawns = [tuple(p) for p in map_.get("monster_spawns") or []]
    taken = set()

    def blocked(cell: Tuple[int, int]) -> bool:
        return not (0 <= cell[0] < width and 0 <= cell[1] < height) or cell in solid or cell in taken

    def seat(unit: Dict, spawns: List[Tuple[int, int]], index: int) -> None:
        raw = unit.get("pos")
        cell = tuple(raw) if isinstance(raw, list) and len(raw) == 2 else (-1, -1)
        spawn = spawns[index] if index < len(spawns) else None
        if blocked(cell):
            cell = spawn if spawn is not None and not blocked(spawn) else tuple(_nearest_free(state, spawn or (0, 0), taken | solid))
        unit["pos"] = list(cell)
        taken.add(cell)

    for index, hero in enumerate(state["heroes"].values()):
        seat(hero, hero_spawns, index)
    for index, monster in enumerate(state["monsters"].values()):
        seat(monster, monster_spawns, index)


def _map(adventure: str, scene_id: Optional[str] = None) -> Dict:
    """Tactical map of a scene.

    ``_map(scene_id)`` still resolves against the default adventure, so older
    tests and tools that pass a bare scene id keep working.
    """
    if scene_id is None:
        adventure, scene_id = DEFAULT_ADVENTURE, adventure
    scene = ADVENTURES[adventure]["scenes"][scene_id]
    planned = _plan_map(scene)
    if planned:
        return planned
    terrain = scene["terrain"]
    walls, rough = [], []
    if terrain == "cave":
        walls = [[4, 0], [4, 1], [4, 6], [4, 7], [8, 0], [8, 7]]
        rough = [[4, 2], [5, 5]]
    elif terrain == "woods":
        walls = [[4, 1], [5, 5], [7, 6]]
        rough = [[3, 3], [3, 4], [6, 2], [6, 3]]
    elif terrain == "marsh":
        rough = [[x, y] for x in range(3, 7) for y in range(1, 7) if y != 4]
    elif terrain == "town":
        walls = [[4, 0], [4, 1], [6, 6], [6, 7]]
        rough = [[2, 4], [7, 3]]
    elif terrain == "ruins":
        walls = [[3, 2], [3, 5], [6, 1], [6, 6]]
        rough = [[5, 3], [5, 4]]
    return {"width": 10, "height": 8, "walls": walls, "rough": rough, "doors": [], "blocks": [], "rooms": [],
            "props": [], "hero_spawns": [], "monster_spawns": [], "terrain": terrain, "planned": False, "art": ""}


def _visible(state: Dict, a: List[int], b: List[int]) -> bool:
    steps = max(abs(a[0] - b[0]), abs(a[1] - b[1]))
    if not steps:
        return True
    walls = state["map"]["walls"]
    return all([round(a[0] + (b[0] - a[0]) * i / steps),
                round(a[1] + (b[1] - a[1]) * i / steps)] not in walls for i in range(1, steps + 1))


def _paths(state: Dict, actor: Dict, budget: Optional[int] = None) -> Dict:
    if not _conscious(actor) or "restrained" in actor["conditions"]:
        return {}
    limit = actor.get("move_left", 0) if budget is None else budget
    start = tuple(actor["pos"])
    walls = {tuple(p) for p in state["map"]["walls"]}
    solid = walls | {tuple(p) for p in state["map"].get("blocks", [])}
    rough = {tuple(p) for p in state["map"]["rough"]}
    others = {tuple(u["pos"]): u for u in _units(state).values() if u["hp"] > 0 and u["id"] != actor["id"]}
    # Allies can be walked through but not stopped on; enemies block the square.
    blocked = {pos for pos, unit in others.items() if _enemy(actor, unit)}
    width, height = state["map"]["width"], state["map"]["height"]
    queue, costs, paths = [(0, start)], {start: 0}, {start: []}
    while queue:
        cost, pos = heapq.heappop(queue)
        if cost != costs[pos]:
            continue
        for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            nxt = pos[0] + dx, pos[1] + dy
            if not (0 <= nxt[0] < width and 0 <= nxt[1] < height) or nxt in solid or nxt in blocked:
                continue
            if dx and dy and ((pos[0] + dx, pos[1]) in solid or (pos[0], pos[1] + dy) in solid):
                continue
            step = (2 if nxt in rough else 1) + (1 if "prone" in actor["conditions"] else 0)
            new_cost = cost + step
            if new_cost > limit or new_cost >= costs.get(nxt, 999):
                continue
            costs[nxt], paths[nxt] = new_cost, paths[pos] + [list(nxt)]
            heapq.heappush(queue, (new_cost, nxt))
    # Squares held by other standing units are walkable but never a destination.
    return {pos: {"cost": costs[pos], "path": path} for pos, path in paths.items() if pos != start and pos not in others}


def _new_hero(pid: str, name: str, class_id: str, species: str, background: str) -> Dict:
    base = CLASSES[class_id]
    hp = base["hp"] + (species == "dwarf")
    skills = set(base["skills"]) | set(BACKGROUNDS[background]["skills"])
    if species == "elf":
        skills.add("perception")
    return {"id": pid, "owner": pid, "name": name, "class_id": class_id, "species": species, "background": background,
            "side": "heroes", "emoji": base["emoji"], "level": 1, "hp": hp, "max_hp": hp, "ac": base["ac"],
            "mods": dict(base["mods"]), "skills": sorted(skills), "saves": list(base["saves"]), "speed": 6,
            "pos": [1, 2], "conditions": [], "dead": False, "stable": False, "death_success": 0, "death_fail": 0,
            "hit_dice": 1, "slots": [2, 0] if base["spells"] else [0, 0], "potions": 1,
            "second_wind": 2 if class_id == "fighter" else 0, "surge": 0, "concentration": None,
            "mage_armor": False, "reaction": True, "dodge": False, "guiding": None}


def _check_bonus(hero: Dict, ability: str, kind: str = "check") -> int:
    attr = SKILLS[ability][1] if ability in SKILLS else ability
    bonus = hero["mods"][attr]
    if kind == "save" and ability in hero["saves"]:
        bonus += 2
    elif kind == "check" and ability in hero["skills"]:
        bonus += 4 if hero["class_id"] == "rogue" and ability in ("stealth", "sleight") else 2
    return bonus


def _heal(state: Dict, target: Dict, amount: int) -> None:
    _require(not target.get("dead"), "角色已经死亡，普通治疗无法复活")
    actual = min(target["max_hp"] - target["hp"], max(0, amount))
    target["hp"] += actual
    if target["hp"] > 0 and target["side"] == "heroes":
        target.update(death_success=0, death_fail=0, stable=False)
    _log(state, f'{target["name"]} 恢复 {actual} 点生命。', [target["id"]], "heal")


def _hurt(state: Dict, target: Dict, amount: int, critical: bool = False) -> None:
    amount = max(0, amount)
    old_hp = target["hp"]
    target["hp"] = max(0, old_hp - amount)
    _log(state, f'{target["name"]} 受到 {amount} 点伤害。', [target["id"]], "damage")
    if not amount:
        return
    if target["side"] == "heroes":
        if amount - old_hp >= target["max_hp"]:
            target["dead"] = True
        elif old_hp == 0:
            target["stable"] = False
            target["death_fail"] += 2 if critical else 1
            target["dead"] = target["death_fail"] >= 3
        elif target["hp"] == 0:
            target.update(death_success=0, death_fail=0, stable=False)
            if "prone" not in target["conditions"]:
                target["conditions"].append("prone")
        if target["hp"] == 0:
            target["concentration"] = None
            _log(state, f'{target["name"]} {"已经死亡" if target["dead"] else "失去意识，倒地"}。', [target["id"]])
        elif target["concentration"]:
            roll, dice = _d20(state, target)
            dc = max(10, min(30, amount // 2))
            total = roll + _check_bonus(target, "con", "save")
            _log(state, f'{target["name"]} 专注豁免 {dice} → {total} / DC {dc}。', [target["id"]], "roll")
            if total < dc:
                _log(state, f'{target["name"]} 专注结束：{SPELLS[target["concentration"]]["name"]}；DM 请移除相应效果。')
                target["concentration"] = None


def _death_save(state: Dict, hero: Dict) -> None:
    if hero["dead"] or hero["stable"]:
        return
    roll, dice = _d20(state, hero)
    if roll == 20:
        _heal(state, hero, 1)
    elif roll < 10:
        hero["death_fail"] += 2 if roll == 1 else 1
        hero["dead"] = hero["death_fail"] >= 3
    else:
        hero["death_success"] += 1
        hero["stable"] = hero["death_success"] >= 3
    _log(state, f'{hero["name"]} 死亡豁免 {dice}：成功 {hero["death_success"]} / 失败 {hero["death_fail"]}'
         f'{" · 稳定" if hero["stable"] else ""}{" · 死亡" if hero["dead"] else ""}。', [hero["id"]], "roll")


def _attack_mode(state: Dict, actor: Dict, target: Dict, ranged: bool, distance: int, long_range: bool = False) -> int:
    advantage = bool(target.get("guiding")) or "restrained" in target["conditions"] or "stunned" in target["conditions"] or target["hp"] == 0
    disadvantage = long_range or any(c in actor["conditions"] for c in ("poisoned", "restrained", "prone"))
    if "prone" in target["conditions"]:
        advantage |= distance <= 1
        disadvantage |= distance > 1
    if target.get("dodge") and _conscious(target) and "restrained" not in target["conditions"]:
        disadvantage = True
    if ranged and any(_enemy(actor, u) and _conscious(u) and _distance(actor["pos"], u["pos"]) <= 1 for u in _units(state).values()):
        disadvantage = True
    return 0 if advantage == disadvantage else 1 if advantage else -1


def _strike(state: Dict, actor: Dict, target: Dict, bonus: int, dice: List[int], damage_bonus: int,
            ranged: bool, long_range: bool = False, sneak: bool = False) -> bool:
    distance = _distance(actor["pos"], target["pos"])
    mode = _attack_mode(state, actor, target, ranged, distance, long_range)
    natural, rolls = _d20(state, actor, mode)
    target["guiding"] = None
    hit = natural != 1 and (natural == 20 or natural + bonus >= target["ac"])
    critical = hit and (natural == 20 or (target["hp"] == 0 and distance <= 1))
    _log(state, f'{actor["name"]} → {target["name"]}：d20 {rolls} + {bonus} = {natural + bonus}，'
         f'{"重击！" if critical else "命中" if hit else "未命中"}。', [actor["id"], target["id"]], "roll")
    if not hit:
        return False
    count, sides = dice
    amount = _dice(state, count * (2 if critical else 1), sides) + damage_bonus
    adjacent_ally = any(u["id"] != actor["id"] and not _enemy(actor, u) and _conscious(u)
                        and _distance(u["pos"], target["pos"]) <= 1 for u in _units(state).values())
    if sneak and not actor.get("sneak_used") and mode >= 0 and (mode > 0 or adjacent_ally):
        amount += _dice(state, (2 if actor["level"] >= 3 else 1) * (2 if critical else 1), 6)
        actor["sneak_used"] = True
        _log(state, f'{actor["name"]} 发动偷袭。', [actor["id"]])
    _hurt(state, target, max(0, amount), critical)
    return True


def _hero_inert(state: Dict, pid: str) -> bool:
    """True when this seat's hero can take no action in the current fight."""
    hero = state["heroes"].get(pid)
    return bool(hero) and (bool(hero.get("dead")) or not _conscious(hero))


def _auto_ready(state: Dict) -> List[str]:
    """Confirm a review for seats whose hero is dead or unable to act.

    Such a seat has nothing to do in the fight, so it must not be asked to
    press Next Round round after round. One seat always stays unconfirmed so
    the table can still move on, which only matters when every seat is inert
    (the Agent DM holds no seat of its own).
    """
    inert = [pid for pid in state["players"] if pid != state["dm"] and _hero_inert(state, pid)]
    state["confirm_fallback"] = inert[0] if len(inert) >= len(state["players"]) else None
    if state["confirm_fallback"]:
        inert = inert[1:]
    state["ready"].extend(inert)
    return inert


def _review(state: Dict, phase: str, outcome: Optional[str] = None) -> None:
    state["report"] = copy.deepcopy(state["round_log"])
    state["outcome"] = outcome
    _phase(state, phase)
    state["auto_ready"] = _auto_ready(state)


def _resolve_encounter(state: Dict, outcome: str) -> None:
    scene = _scene(state)
    # Auto-battle covers one encounter; the next fight starts manual again.
    state["auto_battle"] = []
    if outcome in ("victory", "peace") and state["scene"] not in state["completed"]:
        state["completed"].append(state["scene"])
        state["gold"] += scene["reward"]
        _log(state, f'{scene["name"]} 已解决，队伍获得 💰 {scene["reward"]} 金币。')
    labels = {"victory": "战斗胜利", "peace": "和平解决", "defeat": "队伍失去战斗能力"}
    _log(state, labels[outcome] + "。请共同回顾。")
    _review(state, "encounter_review", outcome)


def _check_end(state: Dict) -> bool:
    if state["phase"] != "combat":
        return False
    if not any(m["hp"] > 0 for m in state["monsters"].values()):
        _resolve_encounter(state, "victory")
        return True
    if not any(h["hp"] > 0 for h in state["heroes"].values()):
        _resolve_encounter(state, "defeat")
        return True
    return False


def _auto_seat(state: Dict) -> Optional[str]:
    """The auto-battle seat that may act right now, or None."""
    seats = state.get("auto_battle") or []
    if not seats or state.get("game_over"):
        return None
    check = state.get("pending_check")
    if check:
        target = check.get("target")
        return target if target in seats and target in state["heroes"] else None
    if state["phase"] == "combat":
        pid = state["current_turn"]
        return pid if pid in seats and pid in state["heroes"] else None
    if state["phase"] == "round_review":
        return next((pid for pid in seats if pid in state["heroes"] and pid not in state["ready"]), None)
    return None


def _run_auto_battle(state: Dict) -> None:
    """Act for every seat that switched auto-battle on, until play passes elsewhere."""
    for _ in range(_MAX_AUTO_STEPS):
        pid = _auto_seat(state)
        if pid is None:
            return
        try:
            action = _hero_policy(state, pid)
            if action is None:
                raise ValueError("no legal action")
            _apply(state, pid, action)
        except ValueError:
            # Never park the table on a seat the policy cannot move.
            state["auto_battle"] = [seat for seat in state["auto_battle"] if seat != pid]
            _log(state, f'{state["heroes"][pid]["name"]} 的自动战斗已停止，请手动行动。', [pid])


def _auto_deadline(state: Dict) -> Optional[Tuple[int, Tuple[str, int]]]:
    seat = _auto_seat(state)
    return None if seat is None else (0, (seat, state["window_id"]))


def _auto_resume(state: Dict, now_ms: int) -> Optional[List[Dict]]:
    """Pick auto-battle back up after a reconnect or a loaded room left it waiting."""
    seat = _auto_seat(state)
    if seat is None:
        return None
    snapshot = (state["window_id"], state["log_seq"], state["phase"], state["current_turn"], tuple(state["auto_battle"]))
    _run_auto_battle(state)
    if snapshot == (state["window_id"], state["log_seq"], state["phase"], state["current_turn"], tuple(state["auto_battle"])):
        return None
    state["revision"] += 1
    return [{"type": "dnd_starter_set:updated", "payload": {"player_id": seat}}]


def _begin_turn(state: Dict) -> None:
    while state["turn_index"] < len(state["initiative"]):
        actor = _unit(state, state["initiative"][state["turn_index"]]["id"])
        if actor.get("dead") or (actor["side"] == "monsters" and actor["hp"] == 0):
            state["turn_index"] += 1
            continue
        actor.update(action_left=1, bonus_left=1, move_left=actor["speed"], reaction=True,
                     dodge=False, disengaged=False, sneak_used=False, slot_used=False)
        if actor["hp"] == 0:
            _death_save(state, actor)
            if actor["hp"] == 0:
                state["turn_index"] += 1
                continue
        if "stunned" in actor["conditions"]:
            _log(state, f'{actor["name"]} 处于震慑，跳过行动。', [actor["id"]])
            state["turn_index"] += 1
            continue
        state["actor"] = actor["id"]
        state["current_turn"] = actor["owner"]
        state["window_id"] += 1
        return
    _review(state, "round_review")


def _end_turn(state: Dict) -> None:
    actor_id = state["actor"]
    for unit in _units(state).values():
        if (isinstance(unit.get("guiding"), dict) and unit["guiding"]["source"] == actor_id
                and state["round"] >= unit["guiding"]["expires_round"]):
            unit["guiding"] = None
    state["turn_index"] += 1
    if not _check_end(state):
        _begin_turn(state)


def _start_encounter(state: Dict) -> None:
    scene = _scene(state)
    _require(scene["enemies"] and state["scene"] not in state["completed"], "此处没有待解决的遭遇")
    _require(not state["pending_check"], "请先完成或取消检定")
    _require(any(h["hp"] > 0 for h in state["heroes"].values()), "队伍无法行动")
    state["monsters"] = {}
    for i, key in enumerate(scene["enemies"]):
        base = copy.deepcopy(MONSTERS[key])
        uid = f"m{i + 1}"
        base.update(id=uid, owner=state["dm"], name=f'{base["name"]} {i + 1}', max_hp=base["hp"], side="monsters",
                    pos=[7, i + 2], conditions=[], reaction=True, dodge=False, guiding=None, kind=key)
        state["monsters"][uid] = base
    hero_spawns = state["map"].get("hero_spawns") or []
    monster_spawns = state["map"].get("monster_spawns") or []
    if hero_spawns and monster_spawns:
        taken = set()
        _place(list(state["heroes"].values()), hero_spawns, state, taken)
        _place(list(state["monsters"].values()), monster_spawns, state, taken)
    else:
        for i, hero in enumerate(state["heroes"].values()):
            hero["pos"] = [1, i + 2]
    state.update(round=1, turn_index=0, round_log=[], report=[], auto_battle=[])
    initiative = []
    for uid, unit in _units(state).items():
        dex = unit["mods"]["dex"] if unit["side"] == "heroes" else unit["dex"]
        roll, _ = _d20(state, unit)
        initiative.append({"id": uid, "total": roll + dex})
    state["initiative"] = sorted(initiative, key=lambda row: -row["total"])
    _phase(state, "combat")
    _log(state, "战斗开始，已掷先攻。每轮结束后由仍可行动的玩家确认再继续。")
    _begin_turn(state)


def _actor(state: Dict, pid: str) -> Dict:
    _require(state["phase"] == "combat" and state["current_turn"] == pid, "还未轮到你行动")
    actor = _unit(state, state["actor"])
    _require(_conscious(actor), "当前角色不能行动")
    return actor


def _spend(actor: Dict, bonus: bool = False) -> None:
    key = "bonus_left" if bonus else "action_left"
    _require(actor[key] > 0, "本回合的附赠动作已用完" if bonus else "本回合的动作已用完")
    actor[key] -= 1


def _attack(state: Dict, actor: Dict, target_id: str, weapon_id: str) -> None:
    target = _unit(state, target_id)
    _require(_enemy(actor, target) and not target.get("dead") and (target["side"] == "heroes" or target["hp"] > 0), "请选择有效的敌对目标")
    if actor["side"] == "monsters":
        _require(weapon_id == "monster", "怪物不能使用玩家武器")
        weapon = {"range": actor["range"], "long": actor["range"], "dice": actor["damage"][:2]}
        bonus, damage_bonus = actor["attack"], actor["damage"][2]
    else:
        _require(weapon_id in CLASSES[actor["class_id"]]["weapons"], "角色未装备此武器")
        weapon = WEAPONS[weapon_id]
        damage_bonus = actor["mods"][weapon["ability"]]
        bonus = damage_bonus + 2
    distance = _distance(actor["pos"], target["pos"])
    _require(distance <= weapon["long"] and _visible(state, actor["pos"], target["pos"]), "目标超出射程或被墙体阻挡")
    _spend(actor)
    _strike(state, actor, target, bonus, weapon["dice"], damage_bonus, weapon["range"] > 1,
            distance > weapon["range"], actor.get("class_id") == "rogue")
    _check_end(state)


def _move(state: Dict, actor: Dict, destination: Tuple[int, int]) -> None:
    paths = _paths(state, actor)
    _require(destination in paths, "此格不可达或移动力不足")
    path = paths[destination]
    for cell in path["path"]:
        if not actor.get("disengaged"):
            for other in _units(state).values():
                if not _enemy(actor, other) or not _conscious(other) or not other.get("reaction"):
                    continue
                if _distance(actor["pos"], other["pos"]) <= 1 < _distance(cell, other["pos"]):
                    other["reaction"] = False
                    _log(state, f'{other["name"]} 对 {actor["name"]} 发动借机攻击。', [other["id"], actor["id"]])
                    if other["side"] == "monsters":
                        _strike(state, other, actor, other["attack"], other["damage"][:2], other["damage"][2], False)
                    else:
                        weapon = WEAPONS[CLASSES[other["class_id"]]["weapons"][0]]
                        mod = other["mods"][weapon["ability"]]
                        _strike(state, other, actor, mod + 2, weapon["dice"], mod, False)
                    if actor["hp"] == 0:
                        _log(state, f'{actor["name"]} 的移动被中断。', [actor["id"]])
                        if not _check_end(state):
                            _end_turn(state)
                        return
        cost = (2 if cell in state["map"]["rough"] else 1) + (1 if "prone" in actor["conditions"] else 0)
        actor["move_left"] -= cost
        actor["pos"] = cell
    _log(state, f'{actor["name"]} 移动到 {chr(65 + destination[0])}{destination[1] + 1}。', [actor["id"]])


def _cast(state: Dict, actor: Dict, action: Dict, combat: bool) -> None:
    spell_id, slot = action["spell"], action["slot"]
    _require(actor["side"] == "heroes" and spell_id in CLASSES[actor["class_id"]]["spells"], "角色不会此法术")
    spell = SPELLS[spell_id]
    _require((spell["level"] == 0 and slot == 0) or (0 < spell["level"] <= slot <= 2), "请选择正确的法术位环级")
    _require(slot == 0 or actor["slots"][slot - 1] > 0, "法术位不足")
    _require(not combat or not slot or not actor["slot_used"], "每回合只能消耗一个法术位施法（2024）")
    target = _unit(state, action["target"])
    if spell["kind"] in ("heal", "armor"):
        _require(target["side"] == "heroes" and not target.get("dead"), "请选择存活的冒险者")
    elif spell["kind"] == "manual":
        _require(not target.get("dead") and target["hp"] > 0, "请选择存活的目标作为裁定参考")
    else:
        _require(combat and _enemy(actor, target) and target["hp"] > 0, "请选择战斗中的敌人")
    if spell["kind"] == "armor":
        _require(target["id"] == actor["id"] and actor["class_id"] == "wizard", "法师护甲仅用于自身")
    if combat:
        _require(_distance(actor["pos"], target["pos"]) <= spell["range"] and _visible(state, actor["pos"], target["pos"]), "法术目标超出范围或不可见")
        _spend(actor, spell.get("bonus", False))
    if slot:
        actor["slots"][slot - 1] -= 1
        actor["slot_used"] = True
    ability = "wis" if actor["class_id"] == "cleric" else "int"
    mod = actor["mods"][ability]
    _log(state, f'{actor["name"]} 施放 {spell["name"]}{f"（{slot}环）" if slot else "（戏法）"}。', [actor["id"], target["id"]])
    if spell["kind"] == "heal":
        _heal(state, target, _dice(state, spell["dice"][0] * slot, spell["dice"][1]) + mod)
    elif spell["kind"] == "armor":
        actor["ac"], actor["mage_armor"] = 13 + actor["mods"]["dex"], True
    elif spell["kind"] == "manual":
        if spell.get("concentration"):
            if actor["concentration"]:
                _log(state, f'{actor["name"]} 结束之前的专注；DM 请移除旧效果。')
            actor["concentration"] = spell_id
        _log(state, "DM 裁定待办：" + spell["text"], [actor["id"]], "ruling")
        _queue_dm(state, actor["owner"])
    elif spell["kind"] == "missile":
        # All darts use the same d4 roll, as simultaneous Magic Missile damage.
        _hurt(state, target, (_die(state, 4) + 1) * (slot + 2))
    elif spell["kind"] == "save":
        advantage = bool(target.get("dodge")) and _conscious(target) and "restrained" not in target["conditions"]
        disadvantage = "restrained" in target["conditions"]
        mode = 0 if advantage == disadvantage else 1 if advantage else -1
        roll, rolls = _d20(state, target, mode)
        bonus = target.get("dex", 0)
        success = roll + bonus >= 10 + mod and not ("stunned" in target["conditions"] and spell["save"] in ("str", "dex"))
        _log(state, f'{target["name"]} {ABILITIES[spell["save"]]}豁免 {rolls}+{bonus} / DC {10 + mod}：{"成功" if success else "失败"}。', [target["id"]], "roll")
        if not success:
            _hurt(state, target, _dice(state, *spell["dice"]))
    else:
        count = 3 if spell["kind"] == "rays" else 1
        dice = [2, 6] if spell["kind"] == "rays" else [spell["dice"][0] + max(0, slot - spell["level"]), spell["dice"][1]]
        for _ in range(count):
            if target["hp"] <= 0:
                break
            hit = _strike(state, actor, target, mod + 2, dice, 0, True)
            if hit and spell_id == "guiding_bolt":
                target["guiding"] = {"source": actor["id"], "expires_round": state["round"] + 1}
    _check_end(state)


def _rest(state: Dict, pid: str, kind: str) -> None:
    _require(not state["pending_check"], "检定期间不能休息")
    if kind == "short":
        _require(pid in state["heroes"], "DM 请让玩家选择自己的短休")
        hero = state["heroes"][pid]
        _require(hero["hp"] > 0 and hero["hit_dice"] > 0, "没有可用生命骰或无法休息")
        hero["hit_dice"] -= 1
        _heal(state, hero, max(0, _die(state, CLASSES[hero["class_id"]]["hit_die"]) + hero["mods"]["con"]))
        if hero["class_id"] == "fighter":
            hero["second_wind"] = min(2, hero["second_wind"] + 1)
            hero["surge"] = int(hero["level"] >= 2)
        _log(state, f'{hero["name"]} 完成一小时短休并花费一枚生命骰。', [pid])
    else:
        _require(pid == state["dm"] and _scene(state)["safe"], "只有 DM 可以在安全据点发起长休")
        _require(not state["rested"], "本次返回据点已进行长休，先继续冒险")
        for hero in state["heroes"].values():
            if hero["dead"]:
                continue
            _heal(state, hero, hero["max_hp"])
            hero.update(hit_dice=hero["level"], slots=([2, 0] if hero["level"] == 1 else [3, 0] if hero["level"] == 2 else [4, 2])
                        if CLASSES[hero["class_id"]]["spells"] else [0, 0], concentration=None, mage_armor=False,
                        ac=CLASSES[hero["class_id"]]["ac"], conditions=[], second_wind=2 if hero["class_id"] == "fighter" else 0,
                        surge=int(hero["class_id"] == "fighter" and hero["level"] >= 2))
        state["rested"] = True
        _log(state, "队伍完成八小时长休；恢复生命、生命骰和职业资源。")


def _say_intent(state: Dict, pid: str, action: Dict) -> Optional[Dict[str, Any]]:
    """Run the quick-input intent that rode along with a message.

    Quick buttons only prefill the message, but the rules engine still owns
    the outcome: travel and self-care run here when legal, so they never
    depend on the DM model remembering to do them. With a human DM the party
    does not pick the route itself, so a travel intent is only a request.
    """
    intent = action.get("intent")
    if intent not in _SAY_INTENTS:
        return None
    if intent == "travel":
        scene = action.get("scene")
        if not scene or "travel" not in DndStarterSetGame.get_legal_actions(state, pid):
            return None
        sub: Dict[str, Any] = {"type": "travel", "scene": scene}
    elif intent == "rest":
        sub = {"type": "rest", "kind": "short"}
    elif intent in ("potion", "stabilize"):
        sub = {"type": intent, "target": action.get("target") or pid}
    else:
        sub = {"type": intent}
    try:
        _apply(state, pid, sub)
    except ValueError as exc:
        _log(state, f"⚠️ 快捷动作未生效：{exc}")
        return None
    return {"type": intent, "player": pid, **{key: value for key, value in sub.items() if key != "type"}}


def _apply(state: Dict, pid: str, action: Dict) -> None:
    kind = action["type"]
    _require(kind in DndStarterSetGame.get_legal_actions(state, pid), "当前身份或阶段不能执行此操作")
    if kind == "choose":
        _require(not any(h["class_id"] == action["class_id"] and uid != pid for uid, h in state["heroes"].items()), "该职业板已被另一位玩家选择")
        state["heroes"][pid] = _new_hero(pid, state["players"][pid]["name"], action["class_id"], action["species"], action["background"])
        _place_party(state)
    elif kind == "ready":
        _require(pid == state["dm"] or pid in state["heroes"], "请先选择职业板")
        if pid not in state["ready"]:
            state["ready"].append(pid)
        if len(state["ready"]) == len(state["players"]):
            _phase(state, "exploration")
            _log(state, _adventure(state)["opening"])
            if _agent_dm(state):
                state["dm_pending"] = True
    elif kind == "next_round":
        state["ready"].append(pid)
        if len(state["ready"]) == len(state["players"]):
            phase, outcome = state["phase"], state["outcome"]
            if phase == "final_review" or (phase == "encounter_review" and outcome == "defeat"):
                state["game_over"] = True
                state["winner_ids"] = [] if outcome == "defeat" else list(state["players"])
                _phase(state, "game_over")
            elif phase == "round_review":
                state.update(round=state["round"] + 1, turn_index=0, round_log=[])
                _phase(state, "combat")
                _begin_turn(state)
            else:
                state.update(monsters={}, initiative=[], actor=None, round_log=[], pending_check=None)
                _phase(state, "exploration")
                if _agent_dm(state):
                    state["dm_pending"] = True
    elif kind == "auto_battle":
        seats = state["auto_battle"]
        if action["enabled"] and pid not in seats:
            seats.append(pid)
            _log(state, f'🤖 {state["heroes"][pid]["name"]} 开启自动战斗：本场遭遇由系统代为行动。', [pid])
        elif not action["enabled"] and pid in seats:
            seats.remove(pid)
            _log(state, f'✋ {state["heroes"][pid]["name"]} 关闭自动战斗，恢复手动行动。', [pid])
    elif kind == "travel":
        scenes = _scenes(state)
        _require(not state["pending_check"] and action["scene"] in scenes[state["scene"]]["exits"], "路线不可用或仍有待完成检定")
        state["scene"] = action["scene"]
        state["map"] = _map(_adv_id(state), state["scene"])
        _place_party(state)
        if not scenes[state["scene"]]["safe"]:
            state["rested"] = False
        if state["scene"] not in state["visited"]:
            state["visited"].append(state["scene"])
        state["window_id"] += 1
        state["round_log"] = []
        state["dm_options"] = []
        _log(state, f'队伍抵达：{scenes[state["scene"]]["name"]}。')
        _queue_dm(state, pid)
    elif kind == "encounter":
        _start_encounter(state)
    elif kind == "request_check":
        _require(not state["pending_check"], "已有等待掷骰的检定")
        _require(action["target"] in state["heroes"] and state["heroes"][action["target"]]["hp"] > 0, "目标无法进行检定")
        _require(action["kind"] != "save" or action["ability"] in ABILITIES, "豁免必须选择六项属性之一")
        state["pending_check"] = {key: action[key] for key in ("target", "ability", "kind", "dc", "mode")}
        state["window_id"] += 1
    elif kind == "roll_check":
        check = state["pending_check"]
        hero = state["heroes"][pid]
        advantage, disadvantage = check["mode"] > 0, check["mode"] < 0
        if check["kind"] == "check" and "poisoned" in hero["conditions"]:
            disadvantage = True
        if check["kind"] == "save" and check["ability"] == "dex":
            advantage |= bool(hero.get("dodge")) and _conscious(hero) and "restrained" not in hero["conditions"]
            disadvantage |= "restrained" in hero["conditions"]
        mode = 0 if advantage == disadvantage else 1 if advantage else -1
        roll, rolls = _d20(state, hero, mode)
        auto_fail = check["kind"] == "save" and check["ability"] in ("str", "dex") and "stunned" in hero["conditions"]
        bonus = _check_bonus(hero, check["ability"], check["kind"])
        label = ABILITIES.get(check["ability"]) or SKILLS[check["ability"]][0]
        _log(state, f'{hero["name"]} {label}{"豁免" if check["kind"] == "save" else "检定"}：{rolls} + {bonus} = {roll + bonus} / DC {check["dc"]}，'
             f'{"成功" if roll + bonus >= check["dc"] and not auto_fail else "失败"}。', [pid], "roll")
        state["pending_check"] = None
        state["window_id"] += 1
        _queue_dm(state, pid)
    elif kind == "cancel_check":
        state["pending_check"] = None
        state["window_id"] += 1
    elif kind == "say":
        hero = state["heroes"].get(pid)
        _require(hero, "请先选择角色")
        text = action["text"].strip()
        _require(text, "请先写下你想做的事")
        _log(state, f'💬 {hero["name"]}：{text}', [pid], "chat")
        # A new message is new information for the Agent DM, so it must not
        # reuse the decision key of the turn it interrupted.
        state["window_id"] += 1
        state["dm_options"] = []
        applied = _say_intent(state, pid, action)
        _queue_dm(state, pid)
        if applied is not None and state.get("dm_pending"):
            state["dm_intent"] = applied
    elif kind == "note":
        state["dm_note"] = action["text"]
    elif kind == "narrate":
        _log(state, action["text"].strip(), [pid], "narration")
    elif kind == "item_add":
        name, text = action["name"].strip(), action["text"].strip()
        _require(name and text, "物品需要名称和说明")
        _require(len(state["items"]) < _MAX_ITEMS, "物品栏已满")
        state["item_seq"] = int(state.get("item_seq", 0)) + 1
        state["items"].append({"id": state["item_seq"], "name": name, "text": text, "scene": state["scene"]})
        _log(state, f"🎒 获得：{name}", [pid], "item")
        _derive_items(state)
    elif kind == "item_remove":
        kept = [row for row in state["items"] if row["id"] != action["id"]]
        _require(len(kept) < len(state["items"]), "物品栏里没有这一件")
        removed = next(row for row in state["items"] if row["id"] == action["id"])
        state["items"] = kept
        _log(state, f'🎒 失去：{removed["name"]}', [pid], "item")
    elif kind == "resolve":
        _require(action["reason"].strip(), "请填写裁定理由")
        _require(state["scene"] not in state["completed"], "此场景已解决，不会重复发放奖励")
        _require(state["phase"] == "combat" or _scene(state)["reward"] > 0, "此处没有待解决任务")
        _log(state, "DM 裁定：" + action["reason"].strip(), [pid], "ruling")
        state["pending_check"] = None
        _resolve_encounter(state, action["outcome"])
    elif kind == "adjust_hp":
        _require(action["reason"].strip(), "请填写裁定理由")
        target = _unit(state, action["target"])
        _log(state, "DM 生命裁定：" + action["reason"].strip(), [target["id"]], "ruling")
        if action["delta"] >= 0:
            _heal(state, target, action["delta"])
        else:
            _hurt(state, target, -action["delta"])
        ended = _check_end(state)
        if not ended and state["phase"] == "combat" and target["id"] == state["actor"] and target["hp"] <= 0:
            _end_turn(state)
    elif kind == "condition":
        target, cond = _unit(state, action["target"]), action["condition"]
        if action["enabled"] and cond not in target["conditions"]:
            target["conditions"].append(cond)
        elif not action["enabled"] and cond in target["conditions"]:
            target["conditions"].remove(cond)
        _log(state, f'DM：{target["name"]} {"获得" if action["enabled"] else "移除"}{CONDITIONS[cond]}。', [target["id"]], "ruling")
        if state["phase"] == "combat" and target["id"] == state["actor"] and cond == "stunned" and action["enabled"]:
            _end_turn(state)
    elif kind == "level_up":
        _require(not state["pending_check"], "请先处理检定")
        _require(all(h["level"] < 3 for h in state["heroes"].values()), "本入门冒险最高 3 级")
        for hero in state["heroes"].values():
            base = CLASSES[hero["class_id"]]
            gain = base["hit_die"] // 2 + 1 + hero["mods"]["con"] + int(hero["species"] == "dwarf")
            hero["level"] += 1
            hero["max_hp"] += gain
            if hero["hp"] > 0:
                hero["hp"] += gain
            hero["hit_dice"] += 1
            if base["spells"]:
                caps = [3, 0] if hero["level"] == 2 else [4, 2]
                old_caps = [2, 0] if hero["level"] == 2 else [3, 0]
                hero["slots"] = [value + caps[i] - old_caps[i] for i, value in enumerate(hero["slots"])]
            if hero["class_id"] == "fighter":
                hero["surge"] = 1
        _log(state, "DM 授予里程碑升级；角色板已更新。3 级子职业能力请由 DM 配合所用角色板裁定。", kind="ruling")
    elif kind == "finish":
        _require(state["completed"] and not state["pending_check"] and _scene(state)["safe"], "先完成至少一个任务，再返回安全据点结算")
        _require(action["reason"].strip(), "请填写冒险结语")
        _log(state, "冒险结语：" + action["reason"].strip(), kind="narration")
        _review(state, "final_review", "victory")
    elif kind == "rest":
        _rest(state, pid, action["kind"])
    elif kind == "buy_potion":
        _require(state["scene"] == _adventure(state)["shop"] and state["gold"] >= 50 and state["heroes"][pid]["hp"] > 0, "请在补给点购买，队伍需有 50 金币")
        state["gold"] -= 50
        state["heroes"][pid]["potions"] += 1
        _log(state, f'{state["heroes"][pid]["name"]} 购买治疗药水，花费队伍 💰 50。', [pid])
    else:
        combat = state["phase"] == "combat"
        actor = _actor(state, pid) if combat else state["heroes"][pid]
        _require(_conscious(actor), "角色无法行动")
        if kind == "end_turn":
            _log(state, f'{actor["name"]} 结束回合。', [actor["id"]])
            _end_turn(state)
        elif kind == "attack":
            _attack(state, actor, action["target"], action["weapon"])
        elif kind == "move":
            _move(state, actor, (action["x"], action["y"]))
        elif kind == "cast":
            _cast(state, actor, action, combat)
        elif kind in ("potion", "stabilize"):
            target = _unit(state, action["target"])
            _require(actor["side"] == target["side"] == "heroes" and not target["dead"], "请选择存活的冒险者")
            _require(not combat or _distance(actor["pos"], target["pos"]) <= 1, "需要接触目标")
            if kind == "potion":
                _require(actor["potions"] > 0, "没有治疗药水")
                if combat:
                    _spend(actor, True)
                actor["potions"] -= 1
                _heal(state, target, _dice(state, 2, 4) + 2)
            else:
                _require(target["hp"] == 0 and not target["stable"], "目标不需要稳定")
                if combat:
                    _spend(actor)
                roll, rolls = _d20(state, actor)
                total = roll + _check_bonus(actor, "medicine")
                if total >= 10:
                    target.update(stable=True, death_success=0, death_fail=0)
                _log(state, f'{actor["name"]} 医药检定 {rolls} → {total}：{"稳定目标" if total >= 10 else "未能稳定"}。', [actor["id"], target["id"]], "roll")
        elif kind in ("dodge", "dash", "disengage", "cunning_dash", "cunning_disengage"):
            cunning = kind.startswith("cunning_")
            _require(not cunning or (actor.get("class_id") == "rogue" and actor["level"] >= 2), "需要 2 级游荡者")
            _spend(actor, cunning)
            if kind.endswith("dash"):
                actor["move_left"] += actor["speed"]
            elif kind.endswith("disengage"):
                actor["disengaged"] = True
            else:
                actor["dodge"] = True
            label = "疾走" if kind.endswith("dash") else "脱离" if kind.endswith("disengage") else "闪避"
            _log(state, f'{actor["name"]} 使用{label}。', [actor["id"]])
        elif kind == "stand":
            _require("prone" in actor["conditions"] and actor["move_left"] >= actor["speed"] // 2 and "restrained" not in actor["conditions"], "无法起身")
            actor["move_left"] -= actor["speed"] // 2
            actor["conditions"].remove("prone")
        elif kind == "second_wind":
            _require(actor.get("class_id") == "fighter" and actor["second_wind"] > 0, "没有可用的回气")
            if combat:
                _spend(actor, True)
            actor["second_wind"] -= 1
            _heal(state, actor, _die(state, 10) + actor["level"])
        elif kind == "action_surge":
            _require(actor.get("class_id") == "fighter" and actor["surge"] > 0 and actor["level"] >= 2, "没有可用的动作如潮")
            actor["surge"] -= 1
            actor["action_left"] += 1
            _log(state, f'{actor["name"]} 发动动作如潮。', [actor["id"]])


AGENT_RULES = (
    "《龙与地下城》线上适配，当前模组与目标见 State.adventure。你是地下城主（DM），主持 2–4 名冒险者的合作冒险。"
    "规则引擎负责骰子、伤害、移动、视线与动作合法性；你负责叙述、裁定和推进故事。\n"
    "只回复一个 JSON 对象：{\"narration\": \"给全队看的旁白（1–1200 字）\", \"note\": \"可选的 DM 私有备忘\", "
    "\"options\": [\"可选：2–4 条给冒险者的下一步建议\"], "
    "\"items\": [{\"name\": \"物件名\", \"text\": \"物件说明\"}], \"actions\": [...]}。\n"
    "actions 里的动作会按顺序交给引擎执行，最多 12 条；不合法的动作会被跳过，不会报错也不会阻塞游戏。"
    "所有 id 都必须原样使用 State 里的值，不要编造。\n"
    "可用动作：\n"
    "- {\"type\":\"travel\",\"scene\":\"<routes 里的相邻地点 id>\"}：带队前往相邻地点。到达后请在同一次 narration 里描述新场景。\n"
    "- {\"type\":\"encounter\"}：在有敌人且尚未解决的场景开始战斗。\n"
    "- {\"type\":\"request_check\",\"target\":\"<英雄 id>\",\"ability\":\"<技能或属性 id>\",\"kind\":\"check|save\","
    "\"dc\":10-30,\"mode\":0|1|-1}：发起检定（mode：0 普通、1 优势、-1 劣势）。kind=save 时 ability 只能是 "
    "str/dex/con/int/wis/cha。发起后等待玩家掷骰，不要再安排其他动作。\n"
    "- {\"type\":\"cancel_check\"}：取消尚未掷骰的检定。\n"
    "- {\"type\":\"resolve\",\"outcome\":\"victory|peace\",\"reason\":\"公开理由\"}：结算当前场景。"
    "peace 与 victory 首次结算会发放奖励，同一场景不重复发奖。\n"
    "- {\"type\":\"adjust_hp\",\"target\":\"<单位 id>\",\"delta\":整数,\"reason\":\"公开理由\"}：裁定生命增减。\n"
    "- {\"type\":\"condition\",\"target\":\"<单位 id>\",\"condition\":\"poisoned|restrained|prone|stunned\","
    "\"enabled\":true|false}：添加或移除状态。\n"
    "- {\"type\":\"level_up\"}：探索中授予里程碑升级（最高 3 级）。\n"
    "- {\"type\":\"rest\",\"kind\":\"long\"}：在安全据点发起长休。\n"
    "- {\"type\":\"finish\",\"reason\":\"冒险结语\"}：完成至少一个任务并回到安全据点后结束冒险。\n"
    "- items：冒险者拿到手的剧情物件（地图、账簿、钥匙、信物等），写 {\"name\":\"…\",\"text\":\"…\"}，"
    "它会出现在玩家的物品栏里。\n"
    "- 轮到怪物时：{\"type\":\"move\",\"x\":列,\"y\":行}、{\"type\":\"attack\",\"target\":\"<英雄 id>\",\"weapon\":\"monster\"}、"
    "{\"type\":\"end_turn\"}。坐标从 0 开始；可达格见 State.combat.monster_moves，可攻击目标见 State.combat.monster_targets。"
    "怪物回合末尾必须包含 end_turn。\n"
    "主持要点：\n"
    "1. narration 用第二人称，简洁有画面感：先写一两句能看到、听到或闻到的环境细节，再写 NPC 反应和行动结果；不要复述规则条文、JSON 或内部 id。\n"
    "2. 尊重玩家意图：冒险者通过 say 说明想做的事，你要么直接叙述结果，要么发起合适的检定，要么在战斗中让他们自己操作角色。\n"
    "3. 不要强迫战斗。交涉、潜行、绕路都可以，用 resolve(peace) 结算。\n"
    "4. 只有 2 名冒险者时不要追加敌人。怪物优先攻击最近的冒险者，保留悬念但不要放水。\n"
    "5. 标注 DM 裁定的法术（bless、sleep、hold_person、web 等）由你用 condition / adjust_hp / narration 体现效果。\n"
    "6. 一次只推进一小步，把选择权留给玩家；队伍全部倒地时让故事收束。\n"
    "7. 若 State.applied_intent 存在，说明冒险者点了快捷按钮（前往某地、短休、喝药等），对应动作已由规则引擎执行完毕；"
    "你只在 narration 里描述结果，绝不要重复 travel 或同一个动作。\n"
    "8. items 登记冒险者实际拿到手的剧情物件（地图、账簿、钥匙、信物等），每件写名称和可读的文字说明，最多 4 件。"
    "narration 里提到「给你们画了一张图」「把地图交给你们」时，必须把内容写进 items，否则玩家在物品栏里看不到它。"
    "items 是文字条目：不要声称附上图片、附件或链接。"
    "物品说明里写「背面画着…」「里面夹着…」时，要把背面的地图、夹着的东西本身也登记成单独条目（名称 + 内容）。\n"
    "9. options 给冒险者 2–4 条下一步建议，只在探索阶段给出。每条不超过 30 字，写成冒险者可以直接说出口的一句话，"
    "不要编号，不要写入规则动作、JSON 或内部 id。这些建议会变成可点选的按钮，点一下只会把句子填进输入框。\n"
    "10. 关键信息（地点、威胁、可互动的线索、检定 DC 与结果）用 **…** 包住，前端会渲染成粗体；"
    "每段 narration 控制在 2–5 句，不要整段加粗。"
)


DM_ROLE = AgentRole(
    name="dm",
    responsibility=(
        "你是本局《龙与地下城》冒险的地下城主（DM），当前模组与目标见 State.adventure。规则引擎负责骰子、伤害、移动和所有动作的合法性，"
        "你负责叙述场景、回应冒险者的意图、发起检定、裁定未自动化的规则，并在战斗中指挥怪物。"
    ),
    output="structured",
    schema={
        "type": "object",
        "properties": {
            "narration": {"type": "string", "maxLength": 1200},
            "note": {"type": "string", "maxLength": 4000},
            "actions": {"type": "array", "maxItems": _MAX_AGENT_ACTIONS, "items": {"type": "object"}},
            "options": {"type": "array", "maxItems": _MAX_AGENT_OPTIONS,
                        "items": {"type": "string", "minLength": 1, "maxLength": _MAX_OPTION_LENGTH}},
            "items": {"type": "array", "maxItems": _MAX_AGENT_ITEMS, "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "minLength": 1, "maxLength": _MAX_ITEM_NAME},
                    "text": {"type": "string", "minLength": 1, "maxLength": _MAX_ITEM_TEXT},
                },
                "required": ["name", "text"],
                "additionalProperties": False,
            }},
        },
        "required": ["narration", "actions"],
        "additionalProperties": False,
    },
    required=True,
    fallback=None,
    max_retries=2,
)


def _agent_hero(hero: Dict) -> Dict:
    return {
        "id": hero["id"], "name": hero["name"], "class": CLASSES[hero["class_id"]]["name"],
        "species": SPECIES[hero["species"]]["name"], "background": BACKGROUNDS[hero["background"]]["name"],
        "level": hero["level"], "hp": hero["hp"], "max_hp": hero["max_hp"], "ac": hero["ac"],
        "speed": hero["speed"], "pos": hero["pos"], "mods": hero["mods"], "skills": hero["skills"],
        "conditions": hero["conditions"], "spell_slots": hero["slots"], "potions": hero["potions"],
        "hit_dice": hero["hit_dice"], "dead": hero["dead"], "stable": hero["stable"],
        "death_saves": {"success": hero["death_success"], "fail": hero["death_fail"]},
        "concentration": hero["concentration"],
    }


def _agent_monster(monster: Dict) -> Dict:
    return {
        "id": monster["id"], "name": monster["name"], "hp": monster["hp"], "max_hp": monster["max_hp"],
        "ac": monster["ac"], "attack_bonus": monster["attack"], "damage_dice": monster["damage"],
        "range": monster["range"], "speed": monster["speed"], "pos": monster["pos"],
        "conditions": monster["conditions"], "move_left": monster.get("move_left"),
        "action_left": monster.get("action_left"),
    }


def _agent_context(state: Dict, scope: str) -> Dict:
    """Everything the Agent DM may read.

    The DM is the referee, so this deliberately includes information the
    adventurers cannot see (scene prompts, hidden DCs, private notes). The
    hook does not declare ``sponsor_id``: the sponsor pays for the model and
    accepts that the DM seat sees the whole table, the same trade-off the
    project already accepted for AI Dixit.
    """
    adventure = _adventure(state)
    scenes = adventure["scenes"]
    scene = scenes[state["scene"]]
    context: Dict[str, Any] = {
        "phase": state["phase"],
        "adventure": {
            "id": _adv_id(state), "name": adventure["name"], "goal": adventure["goal"],
            "brief": adventure["brief"], "haven": adventure["haven"], "shop": adventure["shop"],
        },
        "scene": {
            "id": state["scene"], "name": scene["name"], "region": adventure["regions"][scene["region"]]["name"],
            "public_text": scene["text"], "dm_notes": scene["dm"], "safe": scene["safe"],
            "reward": scene["reward"], "enemies": list(scene["enemies"]),
            "resolved": state["scene"] in state["completed"],
            "can_start_encounter": bool(scene["enemies"]) and state["scene"] not in state["completed"],
        },
        "routes": [{"id": sid, "name": scenes[sid]["name"], "visited": sid in state["visited"],
                    "resolved": sid in state["completed"]} for sid in scene["exits"]],
        "visited": list(state["visited"]),
        "completed": list(state["completed"]),
        "party": [_agent_hero(hero) for hero in state["heroes"].values()],
        "gold": state["gold"], "rested": state["rested"],
        "pending_check": copy.deepcopy(state["pending_check"]),
        "dm_note": state["dm_note"],
        "items": copy.deepcopy(state.get("items", [])),
        "party_messages": [row["text"] for row in state["history"] if row["kind"] == "chat"][-6:],
        "recent_log": [row["text"] for row in state["history"][-14:]],
        "legal_actions": DndStarterSetGame.get_legal_actions(state, state["dm"]),
    }
    if scope == "ruling" and state.get("dm_intent"):
        # The quick intent in the latest message has already run through the
        # rules engine, so the DM only narrates its result.
        context["applied_intent"] = copy.deepcopy(state["dm_intent"])
    if state["phase"] == "combat":
        actor = _units(state).get(state["actor"])
        combat: Dict[str, Any] = {
            "round": state["round"],
            "initiative": [row["id"] for row in state["initiative"]],
            "current_actor": state["actor"],
            "map": {"width": state["map"]["width"], "height": state["map"]["height"],
                    "walls": state["map"]["walls"], "rough": state["map"]["rough"],
                    "blocks": state["map"].get("blocks", [])},
            "monsters": [_agent_monster(monster) for monster in state["monsters"].values()],
        }
        if scope == "monster_turn" and actor is not None and actor["side"] == "monsters":
            combat["monster_moves"] = [{"x": pos[0], "y": pos[1], "cost": data["cost"]}
                                       for pos, data in _paths(state, actor).items()]
            combat["monster_targets"] = [
                {"id": hero["id"], "name": hero["name"], "distance": _distance(actor["pos"], hero["pos"])}
                for hero in state["heroes"].values()
                if hero["hp"] > 0 and not hero["dead"]
                and _distance(actor["pos"], hero["pos"]) <= actor["range"]
                and _visible(state, actor["pos"], hero["pos"])
            ]
        context["combat"] = combat
    return context


def _dm_request_key(state: Dict, scope: str) -> str:
    return f"dm:{state['game_instance_id']}:{scope}:{state['dm_seq']}:{state['window_id']}"


def _agent_request(state: Dict, players) -> Optional[AgentRequest]:
    scope = _dm_scope(state)
    if scope is None:
        return None
    if scope == "monster_turn":
        prompt = ("轮到怪物行动。请为 State.combat.current_actor 安排这一回合：move 的坐标取自 monster_moves，"
                  "attack 的目标取自 monster_targets（weapon 固定为 monster），narration 用一句话描述怪物做了什么。"
                  "actions 末尾必须包含 end_turn。")
    elif state["phase"] == "combat":
        prompt = ("战斗中冒险者做了需要你裁定的事。请给出简短旁白，并用 condition / adjust_hp / request_check / resolve "
                  "体现结果；不要替冒险者操作他们的回合。")
    elif state.get("dm_intent"):
        prompt = ("冒险者用快捷按钮发来消息，对应的规则动作已经执行（见 State.applied_intent）。"
                  "请直接描述这个结果，不要重复执行同一动作；必要时再发起检定、开始遭遇或结算当前场景。")
    else:
        prompt = ("冒险者们在探索中说明了意图。请作为地下城主回应：叙述结果，必要时发起检定、开始遭遇、"
                  "带队前往相邻地点或结算当前场景。一次只推进一小步，把选择权留给玩家。")
    return AgentRequest(
        role=DM_ROLE.name,
        key=_dm_request_key(state, scope),
        round={"scope": scope, "phase": state["phase"], "round": state["round"], "scene": state["scene"],
                "adventure": _adv_id(state)},
        prompt=prompt,
        context=_agent_context(state, scope),
    )


def _agent_action(item: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Normalise one model-proposed DM action into the game's action schema."""
    kind = item.get("type")
    if kind not in _AGENT_DM_ACTIONS:
        return None
    action = {key: value for key, value in item.items() if key not in ("game_instance_id", "window_id", "type")}
    action["type"] = kind
    for key in ("dc", "mode", "delta", "x", "y"):
        if key in action:
            try:
                action[key] = int(action[key])
            except (TypeError, ValueError):
                return None
    if kind == "rest" and action.get("kind") != "long":
        return None
    if kind == "attack":
        action["weapon"] = "monster"
    if isinstance(action.get("reason"), str):
        action["reason"] = action["reason"].strip()[:1200]
    return action


def _agent_options(payload: Dict[str, Any]) -> List[str]:
    """Short next-step suggestions the DM offers; they become buttons."""
    raw = payload.get("options")
    options: List[str] = []
    if not isinstance(raw, list):
        return options
    for item in raw:
        if len(options) >= _MAX_AGENT_OPTIONS:
            break
        if not isinstance(item, str):
            continue
        text = item.strip()[:_MAX_OPTION_LENGTH]
        if text and text not in options:
            options.append(text)
    return options

def _agent_apply(state: Dict, request: AgentRequest, output: Any) -> List[Dict]:
    """Apply one DM turn. Every action still goes through the rules engine."""
    if request.role != DM_ROLE.name or not _agent_dm(state):
        return []
    scope = _dm_scope(state)
    if scope is None or _dm_request_key(state, scope) != request.key:
        return []
    payload = output if isinstance(output, dict) else {}
    narration = str(payload.get("narration") or "").strip()[:1200]
    note = str(payload.get("note") or "").strip()[:4000]
    raw_actions = payload.get("actions")
    proposed = raw_actions if isinstance(raw_actions, list) else []
    start_phase, start_turn = state["phase"], state["current_turn"]
    applied_intent = state.get("dm_intent") or {}
    state["dm_pending"] = False
    events: List[Dict] = []

    def run(action: Dict[str, Any]) -> bool:
        full = {**action, "game_instance_id": state["game_instance_id"], "window_id": state["window_id"]}
        if not _ACTION_VALIDATOR.is_valid(full):
            return False
        batch, error = DndStarterSetGame.apply_action(state, state["dm"], full)
        if error:
            return False
        events.extend(batch)
        return True

    if narration:
        run({"type": "narrate", "text": narration})
    if note:
        run({"type": "note", "text": note})
    raw_items = payload.get("items")
    added = 0
    for entry in raw_items if isinstance(raw_items, list) else []:
        if added >= _MAX_AGENT_ITEMS or not isinstance(entry, dict):
            continue
        name = str(entry.get("name") or "").strip()[:_MAX_ITEM_NAME]
        text = str(entry.get("text") or "").strip()[:_MAX_ITEM_TEXT]
        if name and text and run({"type": "item_add", "name": name, "text": text}):
            added += 1
    for item in proposed[:_MAX_AGENT_ACTIONS]:
        if not isinstance(item, dict):
            continue
        action = _agent_action(item)
        if action is None:
            continue
        if applied_intent.get("type") == "travel" and action["type"] == "travel":
            # The rules engine already moved the party for this message.
            continue
        if state["game_over"] or state["phase"] != start_phase or state["current_turn"] != start_turn:
            break
        if state["pending_check"] and action["type"] != "cancel_check":
            break
        run(action)
    if (scope == "monster_turn" and state["phase"] == "combat" and state["current_turn"] == state["dm"]
            and not state["pending_check"]):
        # Never let a forgotten or rejected end_turn park the table.
        run({"type": "end_turn"})
    # Suggestions only make sense while the party is exploring.
    state["dm_options"] = _agent_options(payload) if state["phase"] == "exploration" and not state["game_over"] else []
    state["dm_intent"] = None
    state["dm_seq"] = int(state.get("dm_seq", 0)) + 1
    return events


def _start_guard(room, player_id: str, data: Dict, context) -> Optional[str]:
    """An Agent DM may only take the chair once the room's Agent is ready."""
    mode = None
    for source in (data.get("config") if isinstance(data, dict) else None, getattr(room, "game_config", None)):
        if isinstance(source, dict) and source.get("dm_mode") in DM_MODES:
            mode = source["dm_mode"]
            break
    if mode != "agent":
        return None
    players = list(getattr(room, "players", []) or [])
    humans = [player for player in players if not getattr(player, "is_bot", False)]
    if not 2 <= len(players) <= 4 or not humans:
        return "Agent DM needs 2-4 adventurers with at least one human player."
    if getattr(room, "agent_enabled", False) and getattr(room, "agent_config", None) is not None:
        return None
    return ("The Agent DM needs the room's Agent turned on and configured. "
            "Choose Agent DM in the room settings first.")


def _hero_policy(state: Dict, pid: str) -> Optional[Dict]:
    """The next action for a hero seat that plays itself.

    Bot seats and seats that switched auto-battle on share these priorities:
    drink when hurt, stand up, cast or strike the nearest foe, close the gap,
    then end the turn.
    """
    view = DndStarterSetGame.get_public_view(state, pid)
    legal = view["legal_actions"]
    if not legal:
        return None
    action = None
    if "choose" in legal:
        hero = next((h for h in view["heroes"] if h["id"] == pid), None)
        if hero:
            action = {"type": "ready"}
        else:
            taken = {h["class_id"] for h in view["heroes"]}
            cls = next(key for key in CLASSES if key not in taken)
            action = {"type": "choose", "class_id": cls, "species": "human", "background": "soldier"}
    elif "next_round" in legal:
        action = {"type": "next_round"}
    elif "roll_check" in legal:
        action = {"type": "roll_check"}
    elif "end_turn" in legal:
        hero = next(h for h in view["heroes"] if h["id"] == pid)
        foes = [m for m in view["monsters"] if m.get("health") != "击败"]
        if hero["hp"] < hero["max_hp"] / 2 and hero["potions"] and hero["bonus_left"]:
            action = {"type": "potion", "target": pid}
        elif "prone" in hero["conditions"] and hero["move_left"] >= 3:
            action = {"type": "stand"}
        elif hero["action_left"] and foes:
            target = min(foes, key=lambda m: _distance(hero["pos"], m["pos"]))
            dist = _distance(hero["pos"], target["pos"])
            if hero["class_id"] in ("cleric", "wizard") and _visible(state, hero["pos"], target["pos"]):
                spell = "sacred_flame" if hero["class_id"] == "cleric" else "fire_bolt"
                if dist <= SPELLS[spell]["range"]:
                    action = {"type": "cast", "spell": spell, "target": target["id"], "slot": 0}
            if not action:
                for wid in CLASSES[hero["class_id"]]["weapons"]:
                    if dist <= WEAPONS[wid]["range"] and _visible(state, hero["pos"], target["pos"]):
                        action = {"type": "attack", "target": target["id"], "weapon": wid}
                        break
            if not action and view["moves"]:
                move = min(view["moves"], key=lambda m: (_distance([m["x"], m["y"]], target["pos"]), m["cost"]))
                if _distance([move["x"], move["y"]], target["pos"]) < dist:
                    action = {"type": "move", "x": move["x"], "y": move["y"]}
        action = action or {"type": "end_turn"}
    return action


class DndStarterSetGame:
    game_id = "dnd_starter_set"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        deserialize_on_load=True,
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        timers=(GameTimer("auto_battle", _auto_deadline, _auto_resume),),
        start_guard=_start_guard,
        agent_roles=(DM_ROLE,),
        agent_rules=AGENT_RULES,
        agent_request=_agent_request,
        agent_apply=_agent_apply,
    )
    # Two humans plus the Agent DM is a full table; a human DM needs 3-5 seats,
    # which init_game still enforces.
    min_players = 2
    max_players = 5

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = {} if config is None else config
        _require(_CONFIG_VALIDATOR.is_valid(config), "Invalid D&D configuration")
        mode = config.get("dm_mode", "human")
        adventure = config.get("adventure", DEFAULT_ADVENTURE)
        _require(mode in DM_MODES, "Invalid DM mode")
        _require(adventure in ADVENTURES, "Invalid adventure")
        start = ADVENTURES[adventure]["start"]
        ordered = sorted(players, key=lambda p: p.get("seat", 0))
        ids = [p.get("player_id") for p in ordered]
        _require(all(isinstance(pid, str) and pid for pid in ids) and len(set(ids)) == len(ids), "Invalid player IDs")
        _require(AGENT_DM_ID not in ids, "Invalid player ID")
        if mode == "agent":
            _require(2 <= len(ordered) <= 4, "Agent 地下城主模式需要 2–4 名冒险者")
            dm = AGENT_DM_ID
        else:
            _require(3 <= len(players) <= 5, "本冒险需要一名 DM 与 2–4 名冒险者；两人游玩请在房间设置里选择 Agent 地下城主")
            _require(not ordered[0].get("is_bot"), "第一席 DM 必须是真人")
            dm = ids[0]
        state = {"game_id": DndStarterSetGame.game_id, "version": 1, "game_instance_id": secrets.token_hex(12),
                 "window_id": 0, "revision": 0, "config": {}, "seed": config.get("seed", secrets.token_hex(16)), "rng_step": 0,
                 "players": {p["player_id"]: {"name": str(p.get("name") or p["player_id"]), "seat": i, "is_bot": bool(p.get("is_bot"))} for i, p in enumerate(ordered)},
                 "turn_order": ids, "dm": dm, "dm_mode": mode, "dm_pending": False, "dm_seq": 0, "dm_intent": None, "dm_options": [], "items": [], "item_seq": 0,
                 "heroes": {}, "monsters": {}, "phase": "setup", "ready": [], "auto_ready": [], "auto_battle": [], "confirm_fallback": None,
                 "adventure": adventure, "scene": start, "map": _map(adventure, start), "visited": [start], "completed": [], "gold": 50,
                 "rested": False, "round": 0, "turn_index": 0, "initiative": [], "actor": None, "current_turn": None,
                 "pending_check": None, "dm_note": "", "history": [], "round_log": [], "report": [], "log_seq": 0,
                 "outcome": None, "game_over": False, "winner_ids": []}
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        agent_dm, dm = _agent_dm(state), player_id == state["dm"]
        if state["game_over"] or (not dm and player_id not in state["players"]):
            return []
        if agent_dm and dm and state["phase"] in ("setup", *REVIEW_PHASES):
            # The virtual DM seat never readies or confirms a review; its turn
            # arrives through the agent runner instead.
            return []
        phase = state["phase"]
        auto = ["auto_battle"] if (phase == "combat" and player_id in state["heroes"]
                                   and not state["players"][player_id]["is_bot"]) else []
        if phase == "setup":
            return [] if player_id in state["ready"] else (["ready"] if dm else ["choose", "ready"])
        if phase in REVIEW_PHASES:
            return [] if player_id in state["ready"] else ["next_round"]
        if state["pending_check"]:
            if dm:
                return ["narrate", "note", "cancel_check", "item_add", "item_remove"]
            return (["roll_check"] if state["pending_check"]["target"] == player_id else []) + auto
        legal = ["narrate", "note", "adjust_hp", "condition", "resolve", "request_check", "item_add", "item_remove"] if dm else list(auto)
        if phase == "exploration":
            if dm:
                return legal + ["travel", "encounter", "rest", "level_up", "finish"]
            hero = state["heroes"].get(player_id)
            if not hero:
                return []
            actions = ["say"]
            if _conscious(hero):
                actions += ["rest", "potion", "stabilize", "cast", "second_wind", "buy_potion"]
            if agent_dm:
                # With an Agent DM the party picks the route itself; the DM
                # narrates the arrival.
                actions.append("travel")
            return actions
        if phase == "combat" and state["current_turn"] == player_id:
            actor = _unit(state, state["actor"])
            legal += ["end_turn", "move", "stand"]
            if actor["action_left"] > 0:
                legal += ["attack", "dodge", "dash", "disengage"]
            if actor["side"] == "heroes":
                legal += ["cast", "potion", "stabilize", "second_wind", "action_surge", "cunning_dash", "cunning_disengage", "say"]
        return legal

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not _ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action"
        for key in ("window_id", "x", "y", "slot", "dc", "mode", "delta"):
            if key in action and type(action[key]) is not int:
                return [], "Invalid integer"
        if action["game_instance_id"] != state["game_instance_id"] or action["window_id"] != state["window_id"]:
            return [], "This action has expired. Use the current view."
        candidate = copy.deepcopy(state)
        try:
            _apply(candidate, player_id, action)
            _run_auto_battle(candidate)
        except ValueError as exc:
            return [], str(exc)
        candidate["revision"] += 1
        state.clear()
        state.update(candidate)
        # Never broadcast a DM note, hidden DC, private seed, or input payload.
        return [{"type": "dnd_starter_set:updated", "payload": {"player_id": player_id}}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        dm = viewer_id == state["dm"]
        adventure = _adventure(state)
        scenes = adventure["scenes"]
        scene = scenes[state["scene"]]
        heroes = copy.deepcopy(list(state["heroes"].values()))
        monsters = []
        for monster in state["monsters"].values():
            if dm:
                public = copy.deepcopy(monster)
            else:
                public = {key: copy.deepcopy(monster[key]) for key in _PUBLIC_MONSTER_FIELDS if key in monster}
                public["health"] = "击败" if monster["hp"] == 0 else "重伤" if monster["hp"] <= monster["max_hp"] / 2 else "健康"
                public["dodging"] = bool(monster.get("dodge"))
                public["marked"] = bool(monster.get("guiding"))
            public["art"] = _monster_art(monster)
            monsters.append(public)
        check = copy.deepcopy(state["pending_check"])
        if check and not dm:
            check.pop("dc")
        actor = _units(state).get(state["actor"])
        controls_actor = state["phase"] == "combat" and state["current_turn"] == viewer_id
        moves = [{"x": p[0], "y": p[1], "cost": data["cost"]} for p, data in _paths(state, actor).items()] if controls_actor else []
        view = {key: copy.deepcopy(state[key]) for key in ("game_id", "game_instance_id", "window_id", "revision", "phase", "dm", "ready", "auto_ready", "auto_battle", "confirm_fallback", "scene", "map", "completed", "gold", "rested", "round", "initiative", "actor", "current_turn", "report", "outcome", "game_over", "winner_ids")}
        view["map"] = _public_map(state)
        view.update(you=viewer_id, is_dm=dm, dm_mode=state.get("dm_mode", "human"), agent_dm=_agent_dm(state),
                    adventure=_adv_id(state), adventure_name=adventure["name"], adventure_emoji=adventure["emoji"], adventure_en=adventure["en"],
                    adventure_goal=adventure["goal"], shop=adventure["shop"], haven=adventure["haven"],
                    adventures=[{"id": key, "name": adv["name"], "emoji": adv["emoji"], "goal": adv["goal"], "brief": adv["brief"]}
                                for key, adv in ADVENTURES.items()],
                    dm_acting=_dm_scope(state) is not None,
                    dm_name=AGENT_DM_NAME if _agent_dm(state) else state["players"][state["dm"]]["name"],
                    config={}, players=[{"player_id": pid, **copy.deepcopy(p)} for pid, p in state["players"].items()],
                    heroes=heroes, monsters=monsters, moves=moves, pending_check=check,
                    history=copy.deepcopy(state["history"]), history_total=int(state["log_seq"]),
                    history_dropped=max(0, int(state["log_seq"]) - len(state["history"])),
                    items=[{**copy.deepcopy(row), "scene_name": scenes[row["scene"]]["name"] if row.get("scene") in scenes else "",
                            "art": _item_art(row, _catalog_entry(row, _adv_id(state)))[0],
                            "art_sketch": _item_art(row, _catalog_entry(row, _adv_id(state)))[1]}
                           for row in state.get("items", [])],
                    item_seq=int(state.get("item_seq", 0)),
                    item_links=_item_links(state), item_nouns=_item_nouns(),
                    visited_scenes=[{"id": sid, "name": scenes[sid]["name"], "emoji": scenes[sid]["emoji"],
                                     "region": adventure["regions"][scenes[sid]["region"]]["name"],
                                     "complete": sid in state["completed"], "here": sid == state["scene"]}
                                    for sid in state["visited"]],
                    scene_total=len(scenes),
                    scene_info={key: copy.deepcopy(scene[key]) for key in ("name", "region", "emoji", "text", "safe")},
                    routes=[{"id": sid, "name": scenes[sid]["name"], "emoji": scenes[sid]["emoji"], "region": scenes[sid]["region"],
                             "visited": sid in state["visited"], "complete": sid in state["completed"]} for sid in scene["exits"]],
                    can_encounter=bool(scene["enemies"]) and state["scene"] not in state["completed"],
                    dm_options=list(state.get("dm_options", [])),
                    legal_actions=DndStarterSetGame.get_legal_actions(state, viewer_id),
                    classes=copy.deepcopy(CLASSES), species=copy.deepcopy(SPECIES), backgrounds=copy.deepcopy(BACKGROUNDS),
                    weapons=copy.deepcopy(WEAPONS), spells=copy.deepcopy(SPELLS), abilities=dict(ABILITIES),
                    skills={key: {"name": row[0], "ability": row[1]} for key, row in SKILLS.items()}, conditions=dict(CONDITIONS),
                    regions=copy.deepcopy(adventure["regions"]))
        if dm:
            view.update(dm_note=state["dm_note"], dm_scene=scene["dm"])
        return view

    @staticmethod
    def bot_move(state: Dict, player_id: str) -> Optional[Dict]:
        if player_id not in state["players"] or not state["players"][player_id]["is_bot"]:
            return None
        action = _hero_policy(state, player_id)
        if action:
            action.update(game_instance_id=state["game_instance_id"], window_id=state["window_id"])
        return action

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        try:
            state = copy.deepcopy(payload)
            _require(state["game_id"] == DndStarterSetGame.game_id and state["version"] == 1, "Unsupported save")
            _require(state["phase"] in PHASES and state["game_over"] == (state["phase"] == "game_over"), "Invalid phase")
            mode = state.setdefault("dm_mode", "human")
            state.setdefault("dm_pending", False)
            state.setdefault("dm_seq", 0)
            intent = state.setdefault("dm_intent", None)
            _require(mode in DM_MODES and type(state["dm_pending"]) is bool and type(state["dm_seq"]) is int and state["dm_seq"] >= 0
                     and (intent is None or (isinstance(intent, dict) and intent.get("type") in _SAY_INTENTS)),
                     "Invalid DM state")
            options = state.setdefault("dm_options", [])
            _require(isinstance(options, list) and len(options) <= _MAX_AGENT_OPTIONS
                     and all(isinstance(text, str) and 1 <= len(text) <= _MAX_OPTION_LENGTH for text in options),
                     "Invalid DM options")
            items = state.setdefault("items", [])
            _require(isinstance(items, list) and len(items) <= _MAX_ITEMS
                     and all(isinstance(row, dict) and type(row.get("id")) is int and row["id"] > 0
                             and isinstance(row.get("name"), str) and 1 <= len(row["name"]) <= _MAX_ITEM_NAME
                             and isinstance(row.get("text"), str) and 1 <= len(row["text"]) <= _MAX_ITEM_TEXT
                             for row in items), "Invalid items")
            state.setdefault("item_seq", max((row["id"] for row in items), default=0))
            _require(type(state["item_seq"]) is int
                     and state["item_seq"] >= max((row["id"] for row in items), default=0), "Invalid item counter")
            if mode == "agent":
                _require(state["dm"] == AGENT_DM_ID and 2 <= len(state["players"]) <= 4 and state["dm"] not in state["players"],
                         "Invalid players")
            else:
                _require(3 <= len(state["players"]) <= 5 and state["dm"] in state["players"] and not state["players"][state["dm"]]["is_bot"],
                         "Invalid players")
            _require(_agent_dm(state) == (mode == "agent"), "Invalid DM seat")
            _require(set(state["turn_order"]) == set(state["players"]) and len(state["turn_order"]) == len(state["players"]), "Invalid seats")
            adventure = state.setdefault("adventure", DEFAULT_ADVENTURE)
            _require(adventure in ADVENTURES, "Invalid adventure")
            scenes = ADVENTURES[adventure]["scenes"]
            _require(state["scene"] in scenes, "Invalid scene")
            expected = _map(adventure, state["scene"])
            stored = state.get("map")
            if stored != expected:
                # A save from before the scene plans only carries the tactical
                # layer, and an even older one carries the layer of a plan that
                # has since been redrawn. Neither has the plan fields, so the
                # scene decides: take the current plan and move the units onto
                # it instead of refusing the save. A map that still carries the
                # plan fields but disagrees with the scene has been tampered
                # with and stays rejected.
                if stored is not None:
                    _require(isinstance(stored, dict), "Invalid scene")
                    if not any(key in stored for key in _PLAN_FIELDS):
                        _require(type(stored.get("width")) is int and type(stored.get("height")) is int
                                 and isinstance(stored.get("walls"), list) and isinstance(stored.get("rough"), list),
                                 "Invalid scene")
                    else:
                        _require(all(stored.get(key) == expected.get(key)
                                     for key in ("width", "height", "walls", "rough", "terrain"))
                                 and stored.get("blocks", expected.get("blocks", [])) == expected.get("blocks", []),
                                 "Invalid scene")
                state["map"] = expected
                if stored is None or any(stored.get(key) != expected.get(key)
                                         for key in ("width", "height", "walls", "rough", "blocks")):
                    _rehome_units(state)
            auto_ready = state.setdefault("auto_ready", [])
            fallback = state.setdefault("confirm_fallback", None)
            _require(set(state["completed"]) <= set(scenes) and set(state["visited"]) <= set(scenes)
                     and len(set(state["ready"])) == len(state["ready"]) and set(state["ready"]) <= set(state["players"])
                     and isinstance(auto_ready, list) and len(set(auto_ready)) == len(auto_ready)
                     and set(auto_ready) <= set(state["ready"])
                     and (fallback is None or (isinstance(fallback, str) and fallback in state["players"]
                                               and fallback not in auto_ready)), "Invalid progress")
            _require(set(state["heroes"]) <= set(state["players"]) - {state["dm"]}, "Invalid heroes")
            auto_battle = state.setdefault("auto_battle", [])
            _require(isinstance(auto_battle, list) and len(set(auto_battle)) == len(auto_battle)
                     and set(auto_battle) <= set(state["heroes"]), "Invalid auto battle seats")
            if state["phase"] != "setup":
                _require(set(state["heroes"]) == set(state["players"]) - {state["dm"]}, "Missing heroes")
            _require(len({h["class_id"] for h in state["heroes"].values()}) == len(state["heroes"]), "Duplicate classes")
            for key in ("revision", "window_id", "rng_step", "gold", "round", "log_seq"):
                _require(type(state[key]) is int and state[key] >= 0, "Invalid counter")
            for uid, unit in _units(state).items():
                _require(unit["id"] == uid and (unit["owner"] in state["players"] or unit["owner"] == state["dm"])
                         and type(unit["hp"]) is int and 0 <= unit["hp"] <= unit["max_hp"], "Invalid unit")
                _require(len(unit["pos"]) == 2 and all(type(v) is int for v in unit["pos"])
                         and 0 <= unit["pos"][0] < state["map"]["width"] and 0 <= unit["pos"][1] < state["map"]["height"],
                         "Invalid position")
                _require(set(unit["conditions"]) <= set(CONDITIONS), "Invalid condition")
            for hero in state["heroes"].values():
                _require(hero["class_id"] in CLASSES and hero["species"] in SPECIES and hero["background"] in BACKGROUNDS and type(hero["level"]) is int and 1 <= hero["level"] <= 3, "Invalid character")
                _require(len(hero["slots"]) == 2 and all(type(v) is int and 0 <= v <= 4 for v in hero["slots"]) and 0 <= hero["hit_dice"] <= hero["level"] and hero["potions"] >= 0, "Invalid resources")
            if state["phase"] == "combat":
                _require(state["actor"] in _units(state) and state["current_turn"] == _unit(state, state["actor"])["owner"], "Invalid actor")
                _require(state["initiative"][state["turn_index"]]["id"] == state["actor"], "Invalid initiative")
            if state["pending_check"]:
                _require(state["phase"] in ("exploration", "combat") and state["pending_check"]["target"] in state["heroes"], "Invalid check")
            # Saves from before the item backfill still describe things on the
            # back of a letter; bring them into the bag on load.
            _derive_items(state, log=False)
            return state
        except (KeyError, TypeError, IndexError, AttributeError, ValueError) as exc:
            raise ValueError("Invalid D&D save") from exc
