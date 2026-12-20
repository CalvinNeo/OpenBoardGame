"""尖塔奇兵 (Slay the Spire: The Board Game) — core edition.

Cooperative deck-building climb for one to four players, following the
tabletop adaptation: every player has a row of enemies, monsters only attack
the player in their row, players may target any enemy, one shared die decides
monster actions, and a single death ends the run.

Game data lives in ``game/assets/spire/*.json``.
"""

from __future__ import annotations

import copy
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks

_ASSETS = Path(__file__).parent / "assets" / "spire"


def _load(name: str) -> Dict[str, Any]:
    return json.loads((_ASSETS / name).read_text(encoding="utf-8"))


CARDS: Dict[str, Dict[str, Any]] = _load("cards.json")["cards"]
_ENEMY_DATA = _load("enemies.json")
ENEMIES: Dict[str, Dict[str, Any]] = _ENEMY_DATA["enemies"]
ACTS: Dict[str, Dict[str, Any]] = _ENEMY_DATA["acts"]
_ITEM_DATA = _load("items.json")
RELICS: Dict[str, Dict[str, Any]] = _ITEM_DATA["relics"]
POTIONS: Dict[str, Dict[str, Any]] = _ITEM_DATA["potions"]
EVENTS: Dict[str, Dict[str, Any]] = {event["id"]: event for event in _load("events.json")["events"]}
_CONFIG_DATA = _load("config.json")
CHARACTERS: Dict[str, Dict[str, Any]] = _CONFIG_DATA["characters"]
BLESSINGS: List[Dict[str, Any]] = _CONFIG_DATA["blessings"]
BLESSINGS_BY_ID: Dict[str, Dict[str, Any]] = {item["id"]: item for item in BLESSINGS}
PRICES: Dict[str, int] = _CONFIG_DATA["prices"]
ROOM_TYPES: Dict[str, Dict[str, str]] = _CONFIG_DATA["room_types"]

ENERGY_PER_TURN = 3
ENERGY_MAX = 6
HAND_DRAW = 5
BLOCK_MAX = 20
STRENGTH_MAX = 8
WEAK_MAX = 3
VULNERABLE_MAX = 3
POISON_MAX = 30
SHIV_MAX = 5
CAMPFIRE_HEAL = 3
MAP_FLOORS = 6
LANES = 3

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "ascension": {"type": "integer", "enum": [0, 1, 2]},
        "acts": {"type": "integer", "enum": [1, 3]},
        "seed": {"type": "integer"},
    },
    "additionalProperties": False,
}
ACTION_TYPES = (
    "choose_character",
    "choose_blessing",
    "play_card",
    "use_shiv",
    "use_potion",
    "end_turn",
    "ack_round",
    "claim_reward",
    "skip_reward",
    "buy_item",
    "leave_room",
    "campfire",
    "event_choice",
    "move",
    "next_act",
    "end_run",
    "confirm_end",
    "play_again",
)
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "character": {"enum": ["ironclad", "silent"]},
        "index": {"type": "integer", "minimum": 0, "maximum": 20},
        "card_uid": {"type": "integer", "minimum": 0},
        "potion_uid": {"type": "integer", "minimum": 0},
        "target": {"type": "string", "minLength": 1, "maxLength": 16},
        "row": {"type": "integer", "minimum": 0, "maximum": 3},
        "x": {"type": "integer", "minimum": 0, "maximum": 6},
        "kind": {"enum": ["card", "potion", "relic", "boss_relic", "remove"]},
        "slot": {"type": "integer", "minimum": 0, "maximum": 5},
        "choice": {"enum": ["rest", "smith"]},
        "node": {"type": "string", "minLength": 1, "maxLength": 16},
    },
    "required": ["type"],
    "additionalProperties": False,
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)

CATALOG = {
    "cards": CARDS,
    "enemies": ENEMIES,
    "relics": RELICS,
    "potions": POTIONS,
    "events": EVENTS,
    "characters": CHARACTERS,
    "blessings": BLESSINGS,
    "room_types": ROOM_TYPES,
    "prices": PRICES,
    "constants": {
        "energy_per_turn": ENERGY_PER_TURN,
        "energy_max": ENERGY_MAX,
        "hand_draw": HAND_DRAW,
        "block_max": BLOCK_MAX,
        "strength_max": STRENGTH_MAX,
        "weak_max": WEAK_MAX,
        "vulnerable_max": VULNERABLE_MAX,
        "poison_max": POISON_MAX,
        "shiv_max": SHIV_MAX,
    },
}

# Only the static lookups the browser needs; cards and enemies are resolved
# per item so each state broadcast stays small.
VIEW_CATALOG = {
    "room_types": ROOM_TYPES,
    "characters": {
        key: {
            "name": data["name"],
            "icon": data.get("icon", ""),
            "blurb": data.get("blurb"),
            "max_hp": data["max_hp"],
            "relic": {
                "id": data["relic"],
                "name": RELICS[data["relic"]]["name"],
                "text": RELICS[data["relic"]].get("text"),
                "icon": RELICS[data["relic"]].get("icon", "🔮"),
                "tier": RELICS[data["relic"]]["tier"],
            },
        }
        for key, data in CHARACTERS.items()
    },
    "blessings": {
        item["id"]: {"name": item["name"], "text": item["text"]} for item in BLESSINGS
    },
    "prices": PRICES,
    "constants": CATALOG["constants"],
}


# ---------------------------------------------------------------------------
# Random numbers, uids, small helpers
# ---------------------------------------------------------------------------

_MASK = (1 << 64) - 1


def _rand(state: Dict[str, Any]) -> float:
    seed = (int(state.get("rng", 1)) * 6364136223846793005 + 1442695040888963407) & _MASK
    state["rng"] = seed
    return (seed >> 11) / float(1 << 53)


def _randint(state: Dict[str, Any], low: int, high: int) -> int:
    return low + int(_rand(state) * (high - low + 1))


def _shuffle(state: Dict[str, Any], items: List[Any]) -> List[Any]:
    for index in range(len(items) - 1, 0, -1):
        swap = int(_rand(state) * (index + 1))
        items[index], items[swap] = items[swap], items[index]
    return items


def _sample(state: Dict[str, Any], items: List[Any], count: int) -> List[Any]:
    pool = _shuffle(state, list(items))
    return pool[:count]


def _next_uid(state: Dict[str, Any]) -> int:
    state["next_uid"] = int(state.get("next_uid", 1)) + 1
    return state["next_uid"]


def _new_card(state: Dict[str, Any], card_id: str, upgraded: bool = False) -> Dict[str, Any]:
    return {"uid": _next_uid(state), "id": card_id, "upgraded": bool(upgraded)}


def _card_def(card: Dict[str, Any]) -> Dict[str, Any]:
    base = CARDS[card["id"]]
    plus = (base.get("plus") or {}) if card.get("upgraded") else {}
    return {
        "id": base["id"],
        "name": base["name"],
        "type": base["type"],
        "rarity": base["rarity"],
        "character": base["character"],
        "target": base["target"],
        "cost": plus.get("cost", base["cost"]),
        "effects": plus.get("effects", base["effects"]),
        "exhaust": bool(plus.get("exhaust", base.get("exhaust", False))),
        "ethereal": bool(base.get("ethereal", False)),
        "retain": bool(base.get("retain", False)),
        "unplayable": bool(base.get("unplayable", False)),
        "x_cost": bool(base.get("x_cost", False)),
        "text": base["text_plus"] if card.get("upgraded") else base["text"],
    }


def _public_card(card: Dict[str, Any]) -> Dict[str, Any]:
    defn = _card_def(card)
    base = CARDS[card["id"]]
    upgradable = bool(base.get("plus")) and base["type"] not in ("curse", "status") and not card.get("upgraded")
    return {
        "uid": card["uid"],
        "id": card["id"],
        "upgraded": bool(card.get("upgraded")),
        "can_upgrade": upgradable,
        "upgrade_text": base.get("text_plus") if upgradable else None,
        "upgrade_cost": (base.get("plus") or {}).get("cost", base["cost"]) if upgradable else None,
        **defn,
    }


def _row_of(state: Dict[str, Any], player_id: str) -> int:
    order = state["turn_order"]
    return order.index(player_id) if player_id in order else -1


def _row_player(state: Dict[str, Any], row: int) -> Optional[Dict[str, Any]]:
    order = state["turn_order"]
    if 0 <= row < len(order):
        return state["players"][order[row]]
    return None


def _log(state: Dict[str, Any], zh: str, en: str) -> None:
    state.setdefault("log", []).append({"zh": zh, "en": en})
    state["log"] = state["log"][-60:]


def _relic_int(player: Dict[str, Any], key: str) -> int:
    total = 0
    for relic_id in player["relics"]:
        hooks = RELICS.get(relic_id, {}).get("hooks", {})
        value = hooks.get(key)
        if isinstance(value, int) and not isinstance(value, bool):
            total += value
    return total


def _relic_dicts(player: Dict[str, Any], key: str) -> List[Dict[str, Any]]:
    found = []
    for relic_id in player["relics"]:
        value = RELICS.get(relic_id, {}).get("hooks", {}).get(key)
        if isinstance(value, dict):
            found.append(value)
    return found


def _relic_flag(player: Dict[str, Any], key: str) -> bool:
    return any(bool(RELICS.get(relic_id, {}).get("hooks", {}).get(key)) for relic_id in player["relics"])


def _power_total(player: Dict[str, Any], kind: str) -> int:
    return sum(int(power.get("amount", 0)) for power in player["powers"] if power["kind"] == kind)


def _has_power(player: Dict[str, Any], kind: str) -> bool:
    return any(power["kind"] == kind for power in player["powers"])


def _potion_limit(state: Dict[str, Any]) -> int:
    return 2 if state.get("ascension", 0) >= 2 else 3


def _bump(state: Dict[str, Any], key: str, player_id: Optional[str] = None, amount: int = 1) -> None:
    """Add to a run statistic; per-player buckets are created on demand."""
    stats = state.setdefault("stats", {})
    if player_id is None:
        stats[key] = int(stats.get(key, 0)) + amount
        return
    bucket = stats.setdefault(key, {})
    bucket[player_id] = int(bucket.get(player_id, 0)) + amount


def _heal_player(state: Dict[str, Any], player: Dict[str, Any], amount: int) -> None:
    if amount <= 0:
        return
    before = player["hp"]
    player["hp"] = min(player["max_hp"], player["hp"] + amount)
    _bump(state, "healed", player["player_id"], player["hp"] - before)


# ---------------------------------------------------------------------------
# Damage and status rules (rulebook "Abilities & Keywords")
# ---------------------------------------------------------------------------


def _hit_damage(attacker: Dict[str, Any], target: Dict[str, Any], base: int,
                strength_mult: int = 1, bonus: int = 0) -> int:
    """Damage of a single hit before Block.

    Strength is added first. A Weak attacker deals 1 less per hit and a
    Vulnerable target takes double, except that a Weak attacker hitting a
    Vulnerable target is affected by neither.
    """
    damage = base + bonus + int(attacker.get("strength", 0)) * strength_mult
    weak = attacker.get("weak", 0) > 0
    vulnerable = target.get("vulnerable", 0) > 0
    if weak and vulnerable:
        return max(0, damage)
    if weak:
        damage -= 1
    if vulnerable:
        damage *= 2
    return max(0, damage)


def _finish_attack(attacker: Dict[str, Any], targets: List[Dict[str, Any]]) -> None:
    """One Weak token leaves the attacker and one Vulnerable token each target."""
    if attacker.get("weak", 0) > 0:
        attacker["weak"] -= 1
    for target in targets:
        if target.get("vulnerable", 0) > 0:
            target["vulnerable"] -= 1


def _damage_enemy(state: Dict[str, Any], enemy: Dict[str, Any], amount: int, *,
                  pierce: bool = False, by: Optional[str] = None) -> int:
    if enemy.get("dead") or amount <= 0:
        return 0
    if not pierce:
        blocked = min(enemy["block"], amount)
        enemy["block"] -= blocked
        amount -= blocked
    enemy["hp"] -= amount
    if by:
        state["stats"]["damage"][by] = state["stats"]["damage"].get(by, 0) + amount
    if enemy["hp"] <= 0:
        enemy["hp"] = 0
        _kill_enemy(state, enemy, by=by)
    return amount


def _kill_enemy(state: Dict[str, Any], enemy: Dict[str, Any], by: Optional[str] = None) -> None:
    if enemy.get("dead"):
        return
    enemy["dead"] = True
    enemy["block"] = 0
    _bump(state, "kills")
    if by:
        _bump(state, "kills_by", by)
    explosion = enemy.get("corpse_explosion", 0)
    if explosion:
        enemy["corpse_explosion"] = 0
        for other in state["combat"]["enemies"]:
            if not other["dead"] and other["uid"] != enemy["uid"]:
                _damage_enemy(state, other, explosion, pierce=True)
    special = ENEMIES[enemy["id"]].get("special") or {}
    vulnerable = int(special.get("on_death_vulnerable", 0))
    if vulnerable and enemy["row"] >= 0:
        player = _row_player(state, enemy["row"])
        if player:
            player["vulnerable"] = min(VULNERABLE_MAX, player["vulnerable"] + vulnerable)


def _damage_player(state: Dict[str, Any], player: Dict[str, Any], amount: int,
                   source: Optional[Dict[str, Any]] = None) -> None:
    if amount <= 0:
        return
    blocked = min(player["block"], amount)
    player["block"] -= blocked
    player["hp"] -= amount - blocked
    _bump(state, "damage_taken", player["player_id"], amount - blocked)
    thorns = _relic_int(player, "thorns")
    if thorns and source is not None and not source.get("dead"):
        _damage_enemy(state, source, thorns, pierce=True, by=player["player_id"])
    if player["hp"] <= 0:
        _player_down(state, player)


def _lose_player_hp(state: Dict[str, Any], player: Dict[str, Any], amount: int) -> None:
    if amount <= 0:
        return
    player["hp"] -= amount
    _bump(state, "damage_taken", player["player_id"], amount)
    if player["hp"] <= 0:
        _player_down(state, player)


def _player_down(state: Dict[str, Any], player: Dict[str, Any]) -> None:
    if state["phase"] != "combat" and state["phase"] != "event":
        player["hp"] = max(player["hp"], 1)
        return
    fairy = next((item for item in player["potions"] if item["id"] == "fairy_in_a_bottle"), None)
    if fairy:
        player["potions"].remove(fairy)
        player["hp"] = min(player["max_hp"], 5)
        _log(state, f"{player['name']} 的瓶中精灵触发，回复 5 点生命。",
             f"{player['name']}'s Fairy in a Bottle triggers and heals 5 HP.")
        return
    player["hp"] = 0
    _log(state, f"{player['name']} 倒下了，全队失败。", f"{player['name']} has fallen. The party loses.")
    _finish_run(state, won=False, reason="death")


def _apply_poison(state: Dict[str, Any], enemy: Dict[str, Any], amount: int) -> None:
    if enemy.get("dead") or amount <= 0:
        return
    total = sum(other["poison"] for other in state["combat"]["enemies"] if not other["dead"])
    enemy["poison"] += max(0, min(amount, POISON_MAX - total))


# ---------------------------------------------------------------------------
# Shared decks and relics
# ---------------------------------------------------------------------------


def _build_decks(state: Dict[str, Any]) -> Dict[str, Dict[str, List[str]]]:
    groups = (
        ("relic", [key for key, relic in RELICS.items() if relic["tier"] == "common"]),
        ("boss_relic", [key for key, relic in RELICS.items() if relic["tier"] == "boss"]),
        ("potion", list(POTIONS)),
        ("event", list(EVENTS)),
    )
    return {key: {"draw": _shuffle(state, list(items)), "used": []} for key, items in groups}


def _take(state: Dict[str, Any], key: str, count: int) -> List[str]:
    deck = state["decks"][key]
    taken = []
    for _ in range(count):
        if not deck["draw"]:
            if not deck["used"]:
                break
            deck["draw"] = _shuffle(state, list(deck["used"]))
            deck["used"] = []
        item = deck["draw"].pop()
        deck["used"].append(item)
        taken.append(item)
    return taken


def _upgrade_random(state: Dict[str, Any], player: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    candidates = [
        card for card in player["deck"]
        if not card.get("upgraded")
        and CARDS[card["id"]]["type"] not in ("curse", "status")
        and CARDS[card["id"]].get("plus")
    ]
    if not candidates:
        return None
    card = candidates[int(_rand(state) * len(candidates))]
    card["upgraded"] = True
    return card


def _remove_random(state: Dict[str, Any], player: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if len(player["deck"]) <= 5:
        return None
    starters = [card for card in player["deck"] if CARDS[card["id"]]["rarity"] == "starter"]
    pool = starters or player["deck"]
    card = pool[int(_rand(state) * len(pool))]
    player["deck"].remove(card)
    return card


def _apply_meta_effect(state: Dict[str, Any], player: Dict[str, Any], effect: Dict[str, Any]) -> None:
    op = effect["op"]
    amount = int(effect.get("amount", 1))
    if op == "gold":
        player["gold"] = max(0, player["gold"] + amount)
    elif op == "heal":
        _heal_player(state, player, amount)
    elif op == "lose_hp":
        _lose_player_hp(state, player, amount)
    elif op == "max_hp":
        player["max_hp"] += amount
        player["hp"] = min(player["max_hp"], player["hp"] + amount)
    elif op == "relic":
        found = _take(state, "relic", 1)
        if found:
            _gain_relic(state, player, found[0])
    elif op == "cursed_relic":
        found = _take(state, "relic", 1)
        if found:
            _gain_relic(state, player, found[0])
        player["deck"].append(_new_card(state, "pain"))
    elif op == "potion":
        found = _take(state, "potion", 1)
        if found and len(player["potions"]) < _potion_limit(state):
            player["potions"].append({"uid": _next_uid(state), "id": found[0]})
    elif op == "upgrade_random":
        for _ in range(amount):
            _upgrade_random(state, player)
    elif op == "remove_random":
        for _ in range(amount):
            _remove_random(state, player)
    elif op == "random_uncommon":
        pool = [key for key, card in CARDS.items()
                if card["character"] == player["character"] and card["rarity"] == "uncommon"]
        if pool:
            player["deck"].append(_new_card(state, pool[int(_rand(state) * len(pool))]))


def _gain_relic(state: Dict[str, Any], player: Dict[str, Any], relic_id: str) -> bool:
    if relic_id not in RELICS or relic_id in player["relics"]:
        return False
    player["relics"].append(relic_id)
    hook = RELICS[relic_id].get("hooks", {}).get("on_pickup")
    if isinstance(hook, dict):
        for op, amount in hook.items():
            _apply_meta_effect(state, player, {"op": op, "amount": amount})
    _log(state, f"{player['name']} 获得遗物「{RELICS[relic_id]['name']['zh']}」。",
         f"{player['name']} gains {RELICS[relic_id]['name']['en']}.")
    return True


# ---------------------------------------------------------------------------
# Map
# ---------------------------------------------------------------------------


def _weighted(state: Dict[str, Any], table: List[Tuple[str, int]]) -> str:
    total = sum(weight for _, weight in table)
    roll = _rand(state) * total
    for name, weight in table:
        roll -= weight
        if roll < 0:
            return name
    return table[-1][0]


def _room_type(state: Dict[str, Any], floor: int) -> str:
    if floor == MAP_FLOORS:
        return "campfire"
    if floor == 1:
        return _weighted(state, [("encounter", 65), ("event", 35)])
    if floor == 2:
        return _weighted(state, [("encounter", 45), ("elite", 25), ("event", 30)])
    if floor == 3:
        return _weighted(state, [("encounter", 40), ("merchant", 25), ("treasure", 15), ("event", 20)])
    if floor == 4:
        return _weighted(state, [("encounter", 40), ("elite", 25), ("event", 20), ("merchant", 15)])
    return _weighted(state, [("encounter", 45), ("campfire", 25), ("treasure", 15), ("event", 15)])


def _build_map(state: Dict[str, Any]) -> Dict[str, Any]:
    floors: List[List[Dict[str, Any]]] = [
        [{"id": "n0_1", "floor": 0, "lane": 1, "type": "encounter", "first": True, "next": []}]
    ]
    for floor in range(1, MAP_FLOORS + 1):
        floors.append([
            {"id": f"n{floor}_{lane}", "floor": floor, "lane": lane,
             "type": _room_type(state, floor), "first": False, "next": []}
            for lane in range(LANES)
        ])
    floors.append([{"id": f"n{MAP_FLOORS + 1}_1", "floor": MAP_FLOORS + 1, "lane": 1, "type": "boss", "first": False, "next": []}])
    kinds = {node["type"] for row in floors for node in row}
    if "merchant" not in kinds:
        floors[3][int(_rand(state) * LANES)]["type"] = "merchant"
    if "elite" not in kinds:
        floors[2][int(_rand(state) * LANES)]["type"] = "elite"
    if "event" not in kinds:
        floors[1][int(_rand(state) * LANES)]["type"] = "event"
    for index in range(len(floors) - 1):
        current, following = floors[index], floors[index + 1]
        for node in current:
            if len(following) == 1:
                node["next"] = [following[0]["id"]]
                continue
            candidates = [other for other in following if abs(other["lane"] - node["lane"]) <= 1]
            count = min(len(candidates), 1 + (1 if _rand(state) < 0.6 else 0))
            node["next"] = sorted(other["id"] for other in _sample(state, candidates, count))
        reached = {target for node in current for target in node["next"]}
        for other in following:
            if other["id"] not in reached:
                source = min(current, key=lambda node: abs(node["lane"] - other["lane"]))
                source["next"] = sorted(set(source["next"]) | {other["id"]})
    return {"floors": floors, "current": floors[0][0]["id"], "visited": [floors[0][0]["id"]], "votes": {}}


def _node(state: Dict[str, Any], node_id: str) -> Optional[Dict[str, Any]]:
    for row in (state.get("map") or {}).get("floors", []):
        for node in row:
            if node["id"] == node_id:
                return node
    return None


def _begin_act(state: Dict[str, Any]) -> None:
    state["map"] = _build_map(state)
    for player_id in state["turn_order"]:
        _shuffle(state, state["players"][player_id]["reward_deck"])
    _enter_room(state, _node(state, state["map"]["current"]))


def _enter_room(state: Dict[str, Any], node: Dict[str, Any]) -> None:
    kind = node["type"]
    state["room"] = None
    if kind in ("encounter", "elite", "boss"):
        _start_combat(state, kind, node)
    elif kind == "treasure":
        _enter_rewards(state, "treasure")
    elif kind == "merchant":
        _enter_merchant(state)
    elif kind == "campfire":
        state["phase"] = "campfire"
        state["room"] = {"kind": "campfire", "done": {pid: False for pid in state["turn_order"]}}
    elif kind == "event":
        _enter_event(state)
    else:
        state["phase"] = "map"


def _tally(votes: Dict[str, Any], order: List[str]) -> Any:
    """Most-voted option; ties go to the earliest voter in turn order."""
    counts: Dict[Any, int] = {}
    for player_id in order:
        value = votes.get(player_id)
        if value is not None:
            counts[value] = counts.get(value, 0) + 1
    best = max(counts.values())
    for player_id in order:
        value = votes.get(player_id)
        if value is not None and counts[value] == best:
            return value
    return None


def _map_vote(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    current = _node(state, state["map"]["current"])
    node_id = action.get("node")
    if current is None or node_id not in current["next"]:
        return "That room is not reachable from here."
    state["map"]["votes"][player_id] = node_id
    votes = state["map"]["votes"]
    if len(votes) == len(state["turn_order"]):
        node_id = _tally(votes, state["turn_order"])
        state["map"]["current"] = node_id
        state["map"]["visited"].append(node_id)
        state["map"]["votes"] = {}
        state["stats"]["floors"] += 1
        _enter_room(state, _node(state, node_id))
    return None


# ---------------------------------------------------------------------------
# Combat
# ---------------------------------------------------------------------------


def _make_enemy(state: Dict[str, Any], enemy_id: str, row: int, *, boss: bool = False,
                scale: float = 1.0) -> Dict[str, Any]:
    data = ENEMIES[enemy_id]
    count = len(state["turn_order"])
    hp_table = data["hp"]
    hp = max(1, int(round(hp_table[min(count, len(hp_table)) - 1] * scale)))
    return {
        "uid": f"e{_next_uid(state)}",
        "id": enemy_id,
        "row": row,
        "boss": boss,
        "hp": hp,
        "max_hp": hp,
        "block": 0,
        "strength": 0,
        "weak": 0,
        "vulnerable": 0,
        "poison": 0,
        "cube": 0,
        "dead": False,
        "corpse_explosion": 0,
    }


def _start_combat(state: Dict[str, Any], kind: str, node: Dict[str, Any]) -> None:
    table = ACTS[str(state["act"])]
    count = len(state["turn_order"])
    enemies: List[Dict[str, Any]] = []
    if kind == "encounter":
        pool = table["first"] if node.get("first") else table["encounters"]
        for row in range(count):
            enemies.append(_make_enemy(state, pool[int(_rand(state) * len(pool))], row))
        name = {"zh": "遭遇战", "en": "Encounter"}
    elif kind == "elite":
        enemy_id, minion = table["elites"][int(_rand(state) * len(table["elites"]))]
        scale = 1.25 if state.get("ascension", 0) >= 1 else 1.0
        enemies.append(_make_enemy(state, enemy_id, 0, scale=scale))
        for row in range(1, count):
            enemies.append(_make_enemy(state, minion, row))
        name = ENEMIES[enemy_id]["name"]
    else:
        enemy_id, minion = table["bosses"][int(_rand(state) * len(table["bosses"]))]
        enemies.append(_make_enemy(state, enemy_id, -1, boss=True))
        for row in range(count):
            enemies.append(_make_enemy(state, minion, row))
        name = ENEMIES[enemy_id]["name"]
    # A solo climber fights the Elite or Boss alone: no summoned row minions.
    if count == 1 and kind == "boss":
        enemies = [enemy for enemy in enemies if enemy["boss"]]
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        player["draw"] = _shuffle(state, copy.deepcopy(player["deck"]))
        player["hand"] = []
        player["discard"] = []
        player["exhaust"] = []
        player["powers"] = []
        player["block"] = 0
        player["energy"] = 0
        player["strength"] = 0
        player["weak"] = 0
        player["vulnerable"] = 0
        player["poison"] = 0
        player["shivs"] = 0
        player["ended"] = False
        player["no_draw"] = False
        bonus = _relic_int(player, "all_enemies_start_strength")
        if bonus:
            for enemy in enemies:
                enemy["strength"] = min(STRENGTH_MAX, enemy["strength"] + bonus)
    state["combat"] = {
        "kind": kind,
        "node": node["id"],
        "name": name,
        "round": 0,
        "die": 1,
        "attacks_played": 0,
        "enemies": enemies,
        "round_plays": {},
        "round_enemy_actions": [],
        "hp_start": {},
        "damage_start": {},
    }
    state["room"] = None
    state["round_summary"] = None
    state["round_ack"] = {}
    state["phase"] = "combat"
    _log(state, f"第 {state['act']} 幕：{name['zh']}开始。", f"Act {state['act']}: {name['en']} begins.")
    _start_round(state)


def _living_enemies(state: Dict[str, Any]) -> List[Dict[str, Any]]:
    return [enemy for enemy in state["combat"]["enemies"] if not enemy["dead"]]


def _draw_cards(state: Dict[str, Any], player: Dict[str, Any], count: int) -> int:
    if player.get("no_draw"):
        return 0
    drawn = 0
    for _ in range(count):
        if not player["draw"]:
            if not player["discard"]:
                break
            player["draw"] = _shuffle(state, list(player["discard"]))
            player["discard"] = []
        player["hand"].append(player["draw"].pop())
        drawn += 1
    return drawn


def _start_combat_relics(state: Dict[str, Any], player: Dict[str, Any]) -> None:
    for hook in _relic_dicts(player, "start_combat"):
        if hook.get("block"):
            player["block"] = min(BLOCK_MAX, player["block"] + int(hook["block"]))
        if hook.get("energy"):
            player["energy"] = min(ENERGY_MAX, player["energy"] + int(hook["energy"]))
        if hook.get("strength"):
            player["strength"] = min(STRENGTH_MAX, player["strength"] + int(hook["strength"]))
        if hook.get("heal"):
            _heal_player(state, player, int(hook["heal"]))
        if hook.get("draw"):
            _draw_cards(state, player, int(hook["draw"]))
        if hook.get("vulnerable_all"):
            for enemy in _living_enemies(state):
                enemy["vulnerable"] = min(VULNERABLE_MAX, enemy["vulnerable"] + int(hook["vulnerable_all"]))


def _start_turn_effects(state: Dict[str, Any], player: Dict[str, Any]) -> None:
    strength = _power_total(player, "demon_form")
    if strength:
        player["strength"] = min(STRENGTH_MAX, player["strength"] + strength)
    fumes = _power_total(player, "noxious_fumes")
    if fumes:
        for enemy in _living_enemies(state):
            _apply_poison(state, enemy, fumes)
    hourglass = _relic_int(player, "start_turn_damage_all")
    if hourglass:
        for enemy in _living_enemies(state):
            _damage_enemy(state, enemy, hourglass, pierce=True, by=player["player_id"])
    die = state["combat"]["die"]
    for relic_id in player["relics"]:
        hooks = RELICS.get(relic_id, {}).get("hooks", {})
        periodic = hooks.get("every_n_turns_energy")
        if periodic:
            counter = int(player["counters"].get(f"turns:{relic_id}", 0)) + 1
            if counter >= int(periodic["turns"]):
                counter = 0
                player["energy"] = min(ENERGY_MAX, player["energy"] + int(periodic["energy"]))
            player["counters"][f"turns:{relic_id}"] = counter
        die_energy = hooks.get("die_energy")
        if die_energy and die in die_energy.get("faces", []):
            player["energy"] = min(ENERGY_MAX, player["energy"] + int(die_energy["energy"]))


def _start_round(state: Dict[str, Any]) -> None:
    combat = state["combat"]
    combat["round"] += 1
    combat["attacks_played"] = 0
    combat["die"] = _randint(state, 1, 6)
    round_no = combat["round"]
    combat["round_plays"] = {pid: [] for pid in state["turn_order"]}
    combat["round_enemy_actions"] = []
    combat["hp_start"] = {pid: state["players"][pid]["hp"] for pid in state["turn_order"]}
    combat["damage_start"] = {pid: int(state["stats"]["damage"].get(pid, 0)) for pid in state["turn_order"]}
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        if not _has_power(player, "barricade"):
            player["block"] = 0
        player["energy"] = min(ENERGY_MAX, ENERGY_PER_TURN + _relic_int(player, "each_turn_energy"))
        player["ended"] = False
        player["no_draw"] = False
        _draw_cards(state, player, HAND_DRAW)
        if round_no == 1:
            _start_combat_relics(state, player)
        _start_turn_effects(state, player)
    for enemy in combat["enemies"]:
        if enemy["dead"]:
            continue
        special = ENEMIES[enemy["id"]].get("special") or {}
        growth = special.get("round_strength")
        if growth and round_no >= int(growth["from_round"]):
            enemy["strength"] = min(STRENGTH_MAX, enemy["strength"] + int(growth["amount"]))
        if special.get("round_block"):
            enemy["block"] += int(special["round_block"])
    _check_combat_end(state)


def _card_targets(state: Dict[str, Any], defn: Dict[str, Any],
                  action: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    living = _living_enemies(state)
    kind = defn["target"]
    if kind == "enemy":
        enemy = next((item for item in living if item["uid"] == action.get("target")), None)
        if enemy is None:
            return [], "Choose an enemy target."
        return [enemy], None
    if kind == "row":
        row = action.get("row")
        if row is None:
            enemy = next((item for item in living if item["uid"] == action.get("target")), None)
            if enemy is None or enemy["row"] < 0:
                return [], "Choose a row to hit."
            row = enemy["row"]
        row = int(row)
        targets = [enemy for enemy in living if enemy["row"] == row or enemy["boss"]]
        if not targets:
            return [], "There are no enemies in that row."
        return targets, None
    if kind == "all":
        return living, None
    return [], None


def _apply_effects(state: Dict[str, Any], player: Dict[str, Any], effects: List[Dict[str, Any]],
                   targets: List[Dict[str, Any]], *, x: int = 0, mult: int = 1,
                   attacks_before: int = 0, card: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    hits: List[Dict[str, Any]] = []
    for effect in effects:
        op = effect["op"]
        if op == "damage":
            if effect.get("bonus_if_poison") and not any(target.get("poison", 0) > 0 for target in targets):
                continue
            base = int(effect.get("amount", 0))
            bonus = 0
            scale = effect.get("scale")
            if scale == "block":
                base = player.get("block", 0)
            elif scale == "attacks_this_turn":
                base *= attacks_before
            elif scale == "strike_deck":
                bonus = sum(1 for item in player["deck"] if "strike" in item["id"])
            base *= mult
            bonus *= mult
            times = int(effect.get("times", 1))
            strength_mult = int(effect.get("strength_mult", 1))
            for target in targets:
                if target["dead"]:
                    continue
                for _ in range(times):
                    if target["dead"]:
                        break
                    _damage_enemy(state, target, _hit_damage(player, target, base, strength_mult, bonus),
                                  by=player["player_id"])
                if target not in hits:
                    hits.append(target)
            if targets:
                _finish_attack(player, targets)
        elif op == "aoe":
            amount = int(effect.get("amount", 1)) * mult
            times = int(effect.get("times", 1))
            if effect.get("x"):
                times *= int(x or 0)
            for target in targets:
                if target["dead"]:
                    continue
                for _ in range(times):
                    if target["dead"]:
                        break
                    _damage_enemy(state, target, _hit_damage(player, target, amount), by=player["player_id"])
                if target not in hits:
                    hits.append(target)
            if targets and times > 0:
                _finish_attack(player, targets)
        elif op == "block":
            player["block"] = min(BLOCK_MAX, player["block"] + int(effect["amount"]))
        elif op == "draw":
            _draw_cards(state, player, int(effect["amount"]))
        elif op == "energy":
            player["energy"] = min(ENERGY_MAX, player["energy"] + int(effect["amount"]))
        elif op == "lose_hp":
            _lose_player_hp(state, player, int(effect["amount"]))
        elif op == "heal":
            _heal_player(state, player, int(effect["amount"]))
        elif op == "strength":
            player["strength"] = min(STRENGTH_MAX, player["strength"] + int(effect["amount"]))
        elif op in ("weak", "vulnerable", "poison"):
            scope = _living_enemies(state) if effect.get("scope") == "all" else targets
            for target in scope:
                if target["dead"]:
                    continue
                if op == "poison":
                    _apply_poison(state, target, int(effect["amount"]))
                elif op == "weak":
                    target["weak"] = min(WEAK_MAX, target["weak"] + int(effect["amount"]))
                else:
                    target["vulnerable"] = min(VULNERABLE_MAX, target["vulnerable"] + int(effect["amount"]))
        elif op == "poison_mult":
            factor = int(effect.get("factor", 2))
            for target in targets:
                if not target["dead"]:
                    _apply_poison(state, target, target["poison"] * (factor - 1))
        elif op == "shivs":
            player["shivs"] = min(SHIV_MAX, player["shivs"] + int(effect["amount"]))
        elif op == "copy_to_discard" and card is not None:
            for _ in range(int(effect.get("amount", 1))):
                player["discard"].append(_new_card(state, card["id"], card.get("upgraded", False)))
        elif op == "no_draw":
            player["no_draw"] = True
        elif op == "double_strength":
            player["strength"] = min(STRENGTH_MAX, player["strength"] * 2)
        elif op == "power":
            player["powers"].append({"kind": effect["kind"], "amount": int(effect.get("amount", 0))})
        elif op == "corpse_explosion":
            for target in targets:
                if not target["dead"]:
                    target["corpse_explosion"] = max(target["corpse_explosion"], int(effect["amount"]))
    return hits


def _play_card(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    player = state["players"][player_id]
    combat = state["combat"]
    card = next((item for item in player["hand"] if item["uid"] == action.get("card_uid")), None)
    if card is None:
        return "That card is not in your hand."
    defn = _card_def(card)
    if defn["unplayable"]:
        return "That card cannot be played."
    x = 0
    if defn["x_cost"]:
        x = action.get("x", player["energy"])
        if not isinstance(x, int) or x < 0 or x > player["energy"]:
            return "Choose how much Energy to spend."
        cost = x
    else:
        cost = int(defn["cost"])
        if player["energy"] < cost:
            return "Not enough Energy."
    targets, error = _card_targets(state, defn, action)
    if error:
        return error
    player["energy"] -= cost
    player["hand"].remove(card)
    is_attack = defn["type"] == "attack"
    attacks_before = combat["attacks_played"]
    mult = 1
    if is_attack:
        combat["attacks_played"] += 1
        for relic_id in player["relics"]:
            counter_hook = RELICS.get(relic_id, {}).get("hooks", {}).get("attack_counter")
            if counter_hook:
                counter = int(player["counters"].get(f"attacks:{relic_id}", 0)) + 1
                if counter >= int(counter_hook["every"]):
                    counter = 0
                    mult = 2
                player["counters"][f"attacks:{relic_id}"] = counter
    hits = _apply_effects(state, player, defn["effects"], targets, x=x, mult=mult,
                         attacks_before=attacks_before, card=card)
    if is_attack and hits:
        envenom = _power_total(player, "envenom")
        if envenom:
            for target in hits:
                _apply_poison(state, target, envenom)
    if defn["type"] == "power":
        pass
    elif defn["exhaust"]:
        player["exhaust"].append(card)
    else:
        player["discard"].append(card)
    if defn["type"] == "skill":
        row = _row_of(state, player_id)
        for enemy in combat["enemies"]:
            special = ENEMIES[enemy["id"]].get("special") or {}
            enraged = int(special.get("enraged_from_round", 0))
            if enemy["dead"] or not enraged or enemy["row"] != row or combat["round"] < enraged:
                continue
            enemy["strength"] = min(STRENGTH_MAX, enemy["strength"] + 1)
    _log(state, f"{player['name']} 打出「{defn['name']['zh']}」。", f"{player['name']} plays {defn['name']['en']}.")
    combat["round_plays"].setdefault(player_id, []).append(
        {"zh": defn["name"]["zh"], "en": defn["name"]["en"], "upgraded": bool(card.get("upgraded"))})
    _bump(state, "plays", player_id)
    _check_combat_end(state)
    return None


def _use_shiv(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    player = state["players"][player_id]
    if player["shivs"] <= 0:
        return "You have no Shivs."
    enemy = next((item for item in _living_enemies(state) if item["uid"] == action.get("target")), None)
    if enemy is None:
        return "Choose an enemy target."
    player["shivs"] -= 1
    state["combat"]["attacks_played"] += 1
    bonus = _power_total(player, "accuracy")
    _damage_enemy(state, enemy, _hit_damage(player, enemy, 1, 1, bonus), by=player_id)
    _finish_attack(player, [enemy])
    _log(state, f"{player['name']} 投出一把小刀。", f"{player['name']} throws a Shiv.")
    state["combat"]["round_plays"].setdefault(player_id, []).append({"zh": "小刀", "en": "Shiv", "upgraded": False})
    _check_combat_end(state)
    return None


def _use_potion(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    player = state["players"][player_id]
    potion = next((item for item in player["potions"] if item["uid"] == action.get("potion_uid")), None)
    if potion is None:
        return "Choose a potion to use."
    data = POTIONS[potion["id"]]
    if data.get("passive"):
        return "That potion is used automatically."
    in_combat = state["phase"] == "combat"
    if not in_combat and not data.get("outside_combat"):
        return "That potion can only be used in combat."
    targets: List[Dict[str, Any]] = []
    if in_combat and data["target"] == "enemy":
        enemy = next((item for item in _living_enemies(state) if item["uid"] == action.get("target")), None)
        if enemy is None:
            return "Choose an enemy target."
        targets = [enemy]
    player["potions"].remove(potion)
    _bump(state, "potions", player_id)
    if in_combat:
        _apply_effects(state, player, data["effects"], targets)
    else:
        for effect in data["effects"]:
            _apply_meta_effect(state, player, effect)
    _log(state, f"{player['name']} 使用了「{data['name']['zh']}」。",
         f"{player['name']} uses {data['name']['en']}.")
    if in_combat:
        state["combat"]["round_plays"].setdefault(player_id, []).append(
            {"zh": data["name"]["zh"], "en": data["name"]["en"], "upgraded": False, "potion": True})
    if in_combat:
        _check_combat_end(state)
    return None


def _enemy_action(state: Dict[str, Any], enemy: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    data = ENEMIES[enemy["id"]]
    actions = data["actions"]
    pattern = data["pattern"]
    if pattern == "single":
        return actions[0]
    if pattern == "die":
        return actions[(state["combat"]["die"] - 1) % len(actions)]
    once = data.get("once_actions") or []
    index = int(enemy["cube"])
    if index < len(once):
        return once[index]
    return actions[(index - len(once)) % len(actions)]


def _enemy_targets(state: Dict[str, Any], enemy: Dict[str, Any], action: Dict[str, Any]) -> List[Dict[str, Any]]:
    players = [state["players"][pid] for pid in state["turn_order"]]
    if action.get("aoe"):
        return players
    if enemy["boss"]:
        return [max(players, key=lambda player: (player["hp"], -_row_of(state, player["player_id"])))]
    player = _row_player(state, enemy["row"])
    return [player] if player else []


def _perform_enemy_action(state: Dict[str, Any], enemy: Dict[str, Any], action: Optional[Dict[str, Any]]) -> None:
    if not action:
        return
    targets = _enemy_targets(state, enemy, action)
    state["combat"]["round_enemy_actions"].append({
        "uid": enemy["uid"],
        "name": ENEMIES[enemy["id"]]["name"],
        "text": {"zh": _intent_text(action, "zh"), "en": _intent_text(action, "en")},
        "targets": [player["player_id"] for player in targets],
    })
    base = int(action.get("damage", 0))
    hits = int(action.get("hits", 1))
    if base > 0:
        for target in targets:
            for _ in range(hits):
                if state["phase"] != "combat" or enemy["dead"]:
                    break
                _damage_player(state, target, _hit_damage(enemy, target, base), enemy)
        _finish_attack(enemy, targets)
    if state["phase"] != "combat" or enemy["dead"]:
        return
    if action.get("block"):
        enemy["block"] += int(action["block"])
    if action.get("strength"):
        enemy["strength"] = min(STRENGTH_MAX, enemy["strength"] + int(action["strength"]))
    for target in targets:
        if action.get("weak"):
            target["weak"] = min(WEAK_MAX, target["weak"] + int(action["weak"]))
        if action.get("vulnerable"):
            target["vulnerable"] = min(VULNERABLE_MAX, target["vulnerable"] + int(action["vulnerable"]))
        if action.get("poison"):
            target["poison"] = target.get("poison", 0) + int(action["poison"])
        status = action.get("status")
        if status:
            for _ in range(int(action.get("status_count", 1))):
                card = _new_card(state, status)
                if action.get("status_to") == "draw":
                    target["draw"].append(card)
                else:
                    target["discard"].append(card)


def _resolve_round_end(state: Dict[str, Any]) -> None:
    combat = state["combat"]
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        metal = _power_total(player, "metallicize")
        if metal:
            player["block"] = min(BLOCK_MAX, player["block"] + metal)
        if player["block"] == 0:
            gain = _relic_int(player, "end_turn_block_if_zero")
            if gain:
                player["block"] = min(BLOCK_MAX, player["block"] + gain)
        if player.get("poison", 0) > 0:
            _lose_player_hp(state, player, player["poison"])
            if state["phase"] != "combat":
                return
        kept = []
        for card in player["hand"]:
            defn = _card_def(card)
            if defn["type"] == "power":
                continue
            if defn["ethereal"]:
                player["exhaust"].append(card)
            elif defn["retain"]:
                kept.append(card)
            else:
                player["discard"].append(card)
        player["hand"] = kept
        player["no_draw"] = False
    for enemy in combat["enemies"]:
        if enemy["dead"] or enemy["poison"] <= 0:
            continue
        enemy["hp"] -= enemy["poison"]
        if enemy["hp"] <= 0:
            enemy["hp"] = 0
            _kill_enemy(state, enemy)
    if _check_combat_end(state):
        return
    for enemy in combat["enemies"]:
        enemy["block"] = 0
    order = sorted((enemy for enemy in combat["enemies"] if not enemy["dead"]),
                   key=lambda enemy: (1 if enemy["boss"] else 0, -enemy["row"], enemy["uid"]))
    for enemy in order:
        if state["phase"] != "combat":
            return
        if enemy["dead"]:
            continue
        _perform_enemy_action(state, enemy, _enemy_action(state, enemy))
    if state["phase"] != "combat" or _check_combat_end(state):
        return
    for enemy in combat["enemies"]:
        if not enemy["dead"]:
            enemy["cube"] += 1
    # Pause after every round so the table can read what happened. The next
    # round starts only once every player has acknowledged the recap.
    state["round_summary"] = {
        "round": combat["round"],
        "die": combat["die"],
        "players": [
            {
                "player_id": pid,
                "name": state["players"][pid]["name"],
                "plays": copy.deepcopy(combat["round_plays"].get(pid, [])),
                "hp_before": combat["hp_start"].get(pid, state["players"][pid]["hp"]),
                "hp_after": state["players"][pid]["hp"],
                "damage": int(state["stats"]["damage"].get(pid, 0)) - combat["damage_start"].get(pid, 0),
            }
            for pid in state["turn_order"]
        ],
        "enemies": copy.deepcopy(combat["round_enemy_actions"]),
    }
    state["round_ack"] = {}
    state["phase"] = "round_end"


def _end_turn(state: Dict[str, Any], player_id: str) -> None:
    state["players"][player_id]["ended"] = True
    if all(state["players"][pid]["ended"] for pid in state["turn_order"]):
        _resolve_round_end(state)


def _ack_round(state: Dict[str, Any], player_id: str) -> Optional[str]:
    if state["phase"] != "round_end":
        return "There is no round recap to confirm."
    ack = state.setdefault("round_ack", {})
    ack[player_id] = True
    if all(ack.get(pid) for pid in state["turn_order"]):
        state["phase"] = "combat"
        state["round_summary"] = None
        state["round_ack"] = {}
        _start_round(state)
    return None


def _check_combat_end(state: Dict[str, Any]) -> bool:
    if state["phase"] != "combat":
        return True
    if all(enemy["dead"] for enemy in state["combat"]["enemies"]):
        _end_combat(state)
        return True
    return False


def _end_combat(state: Dict[str, Any]) -> None:
    kind = state["combat"]["kind"]
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        _heal_player(state, player, _relic_int(player, "end_combat_heal"))
        low = _relic_int(player, "end_combat_heal_low")
        if low and player["hp"] * 2 <= player["max_hp"]:
            _heal_player(state, player, low)
        player["draw"] = []
        player["hand"] = []
        player["discard"] = []
        player["exhaust"] = []
        player["powers"] = []
        player["block"] = 0
        player["energy"] = 0
        player["strength"] = 0
        player["weak"] = 0
        player["vulnerable"] = 0
        player["poison"] = 0
        player["shivs"] = 0
        player["ended"] = False
        player["no_draw"] = False
    _bump(state, "combats")
    if kind == "elite":
        _bump(state, "elites")
    elif kind == "boss":
        _bump(state, "bosses")
    _log(state, "战斗胜利。", "Combat won.")
    _enter_rewards(state, kind)


# ---------------------------------------------------------------------------
# Rewards, merchant, campfire, events
# ---------------------------------------------------------------------------


def _combat_gold(state: Dict[str, Any], player_id: str, source: str) -> int:
    enemies = state["combat"]["enemies"] if state.get("combat") else []
    if source == "encounter":
        row = _row_of(state, player_id)
        own = [enemy for enemy in enemies if enemy["row"] == row]
        pool = own or enemies
        return sum(int(ENEMIES[enemy["id"]].get("gold", 0)) for enemy in pool)
    if source in ("elite", "boss"):
        return max((int(ENEMIES[enemy["id"]].get("gold", 0)) for enemy in enemies), default=0)
    return 0


def _draw_reward_cards(player: Dict[str, Any], rare: bool) -> List[Dict[str, Any]]:
    key = "rare_deck" if rare else "reward_deck"
    options = []
    for _ in range(3):
        if not player[key]:
            break
        options.append({"id": player[key].pop(0)})
    return options


def _enter_rewards(state: Dict[str, Any], source: str) -> None:
    room: Dict[str, Any] = {
        "kind": "reward",
        "source": source,
        "gold": {},
        "pending": {},
        "done": {},
        "boss_relics": [],
    }
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        gold = _combat_gold(state, player_id, source)
        player["gold"] += gold
        room["gold"][player_id] = gold
        pending: List[Dict[str, Any]] = []
        if source in ("encounter", "elite", "boss"):
            options = _draw_reward_cards(player, rare=source == "boss")
            if options:
                pending.append({"kind": "card", "options": options})
        if source == "encounter" and _rand(state) < 0.35:
            found = _take(state, "potion", 1)
            if found:
                pending.append({"kind": "potion", "options": found})
        if source in ("elite", "treasure"):
            found = _take(state, "relic", 1)
            if found:
                pending.append({"kind": "relic", "options": found})
        room["pending"][player_id] = pending
    if source == "boss":
        room["boss_relics"] = _take(state, "boss_relic", len(state["turn_order"]) + 1)
        if room["boss_relics"]:
            for player_id in state["turn_order"]:
                room["pending"][player_id].append({"kind": "boss_relic", "options": []})
    for player_id in state["turn_order"]:
        room["done"][player_id] = not room["pending"][player_id]
    state["room"] = room
    state["combat"] = None
    state["phase"] = "reward"
    _advance_room(state)


def _claim_reward(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    room = state["room"]
    player = state["players"][player_id]
    kind = action.get("kind")
    index = int(action.get("index", 0))
    entry = next((item for item in room["pending"][player_id] if item["kind"] == kind), None)
    if entry is None:
        return "That reward is not available."
    if kind == "card":
        if index >= len(entry["options"]):
            return "Choose one of the revealed cards."
        option = entry["options"][index]
        player["deck"].append(_new_card(state, option["id"], option.get("up", False)))
    elif kind == "potion":
        if index >= len(entry["options"]):
            return "Choose a potion."
        if len(player["potions"]) >= _potion_limit(state):
            return "Your potion slots are full."
        player["potions"].append({"uid": _next_uid(state), "id": entry["options"][index]})
    elif kind == "relic":
        if index >= len(entry["options"]):
            return "Choose a relic."
        if not _gain_relic(state, player, entry["options"][index]):
            return "You already own that relic."
    elif kind == "boss_relic":
        if index >= len(room["boss_relics"]):
            return "That Boss relic is already taken."
        if not _gain_relic(state, player, room["boss_relics"][index]):
            return "You already own that relic."
        room["boss_relics"].pop(index)
    else:
        return "Unknown reward."
    room["pending"][player_id].remove(entry)
    if not room["pending"][player_id]:
        room["done"][player_id] = True
    _advance_room(state)
    return None


def _skip_reward(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    room = state["room"]
    player = state["players"][player_id]
    kind = action.get("kind")
    entry = next((item for item in room["pending"][player_id] if item["kind"] == kind), None)
    if entry is None:
        return "That reward is not available."
    if kind == "card":
        key = "rare_deck" if room.get("source") == "boss" else "reward_deck"
        player[key].extend(option["id"] for option in entry["options"])
    room["pending"][player_id].remove(entry)
    if not room["pending"][player_id]:
        room["done"][player_id] = True
    _advance_room(state)
    return None


def _enter_merchant(state: Dict[str, Any]) -> None:
    relics = []
    for slot in range(3):
        found = _take(state, "relic", 1)
        if found:
            cost = int(RELICS[found[0]]["cost"])
            relics.append({"id": found[0], "cost": max(1, cost - 1) if slot == 0 else cost, "sold": False})
    potions = []
    for _ in range(3):
        found = _take(state, "potion", 1)
        if found:
            potions.append({"id": found[0], "cost": int(POTIONS[found[0]]["cost"]), "sold": False})
    cards = {}
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        offers = []
        for _ in range(3):
            if not player["reward_deck"]:
                break
            card_id = player["reward_deck"].pop(0)
            offers.append({"id": card_id, "cost": int(PRICES[CARDS[card_id]["rarity"]]), "sold": False})
        cards[player_id] = offers
    state["room"] = {
        "kind": "merchant",
        "relics": relics,
        "potions": potions,
        "cards": cards,
        "removed": {pid: False for pid in state["turn_order"]},
        "done": {pid: False for pid in state["turn_order"]},
    }
    state["phase"] = "merchant"


def _buy_item(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    room = state["room"]
    player = state["players"][player_id]
    kind = action.get("kind")
    slot = int(action.get("slot", 0))
    if kind == "relic":
        item = room["relics"][slot] if slot < len(room["relics"]) else None
        if not item or item["sold"]:
            return "That item is sold out."
        if item["id"] in player["relics"]:
            return "You already own that relic."
        if player["gold"] < item["cost"]:
            return "Not enough gold."
        player["gold"] -= item["cost"]
        item["sold"] = True
        _gain_relic(state, player, item["id"])
    elif kind == "potion":
        item = room["potions"][slot] if slot < len(room["potions"]) else None
        if not item or item["sold"]:
            return "That item is sold out."
        if len(player["potions"]) >= _potion_limit(state):
            return "Your potion slots are full."
        if player["gold"] < item["cost"]:
            return "Not enough gold."
        player["gold"] -= item["cost"]
        item["sold"] = True
        player["potions"].append({"uid": _next_uid(state), "id": item["id"]})
    elif kind == "card":
        offers = room["cards"][player_id]
        item = offers[slot] if slot < len(offers) else None
        if not item or item["sold"]:
            return "That card is sold out."
        if player["gold"] < item["cost"]:
            return "Not enough gold."
        player["gold"] -= item["cost"]
        item["sold"] = True
        player["deck"].append(_new_card(state, item["id"]))
    elif kind == "remove":
        if room["removed"][player_id]:
            return "You already removed a card here."
        card = next((item for item in player["deck"] if item["uid"] == action.get("card_uid")), None)
        if card is None:
            return "Choose a card from your deck."
        cost = int(PRICES["remove_ascension"] if state.get("ascension", 0) >= 2 else PRICES["remove"])
        if player["gold"] < cost:
            return "Not enough gold."
        player["gold"] -= cost
        player["deck"].remove(card)
        room["removed"][player_id] = True
    else:
        return "Unknown purchase."
    return None


def _leave_room(state: Dict[str, Any], player_id: str) -> Optional[str]:
    state["room"]["done"][player_id] = True
    _advance_room(state)
    return None


def _campfire(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    room = state["room"]
    player = state["players"][player_id]
    choice = action.get("choice")
    if choice == "rest":
        if _relic_flag(player, "no_rest"):
            return "You cannot Rest at campfires."
        _heal_player(state, player, 2 if state.get("ascension", 0) >= 2 else CAMPFIRE_HEAL)
    elif choice == "smith":
        card = next((item for item in player["deck"] if item["uid"] == action.get("card_uid")), None)
        if card is None:
            return "Choose a card to upgrade."
        if card.get("upgraded") or CARDS[card["id"]]["type"] in ("curse", "status") or not CARDS[card["id"]].get("plus"):
            return "That card cannot be upgraded."
        card["upgraded"] = True
    else:
        return "Choose Rest or Smith."
    room["done"][player_id] = True
    _advance_room(state)
    return None


def _enter_event(state: Dict[str, Any]) -> None:
    found = _take(state, "event", 1)
    if not found:
        state["phase"] = "map"
        return
    state["room"] = {
        "kind": "event",
        "event": found[0],
        "done": {pid: False for pid in state["turn_order"]},
    }
    state["phase"] = "event"


def _event_choice(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    room = state["room"]
    player = state["players"][player_id]
    event = EVENTS[room["event"]]
    index = int(action.get("index", 0))
    option = event["options"][index] if index < len(event["options"]) else None
    if option is None:
        return "Choose an option."
    if player["gold"] < int(option.get("requires_gold", 0)):
        return "Not enough gold."
    for effect in option["effects"]:
        _apply_meta_effect(state, player, effect)
        if state["phase"] != "event":
            return None
    room["done"][player_id] = True
    _advance_room(state)
    return None


def _advance_room(state: Dict[str, Any]) -> None:
    phase = state["phase"]
    if phase not in ("reward", "merchant", "campfire", "event"):
        return
    room = state["room"]
    if not room or not all(room["done"][pid] for pid in state["turn_order"]):
        return
    if phase == "merchant":
        for player_id in state["turn_order"]:
            unsold = [item["id"] for item in room["cards"][player_id] if not item["sold"]]
            state["players"][player_id]["reward_deck"].extend(unsold)
    source = room.get("source")
    state["room"] = None
    if phase == "reward" and source == "boss":
        if state["act"] >= state["acts"]:
            _finish_run(state, won=True, reason="victory")
        else:
            state["phase"] = "act_transition"
            state["transition_votes"] = {}
    else:
        state["phase"] = "map"


# ---------------------------------------------------------------------------
# Setup, act transitions and end of run
# ---------------------------------------------------------------------------


def _choose_character(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    player = state["players"][player_id]
    character = action.get("character")
    if character not in CHARACTERS:
        return "Choose a character."
    data = CHARACTERS[character]
    player["character"] = character
    player["max_hp"] = data["max_hp"] - (2 if state.get("ascension", 0) >= 2 else 0)
    player["hp"] = player["max_hp"]
    player["gold"] = 10 if len(state["turn_order"]) == 1 else 5
    player["deck"] = [_new_card(state, card_id) for card_id in data["starter"]]
    player["relics"] = [data["relic"]]
    pool = [key for key, card in CARDS.items() if card["character"] == character]
    copies = _CONFIG_DATA["reward_copies"]
    player["reward_deck"] = _shuffle(state, [key for key in pool if CARDS[key]["rarity"] == "common"] * copies["common"]
                                     + [key for key in pool if CARDS[key]["rarity"] == "uncommon"] * copies["uncommon"])
    player["rare_deck"] = _shuffle(state, [key for key in pool if CARDS[key]["rarity"] == "rare"])
    player["blessing_options"] = _sample(state, [item["id"] for item in BLESSINGS], 3)
    player["blessings"] = []
    _log(state, f"{player['name']} 选择了{data['name']['zh']}。", f"{player['name']} chooses {data['name']['en']}.")
    if all(state["players"][pid]["character"] for pid in state["turn_order"]):
        state["phase"] = "blessing"
    return None


def _choose_blessing(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    player = state["players"][player_id]
    index = int(action.get("index", 0))
    options = player.get("blessing_options", [])
    if index >= len(options):
        return "Choose a blessing."
    blessing = BLESSINGS_BY_ID[options[index]]
    player["blessings"] = [blessing["id"]]
    _apply_meta_effect(state, player, blessing["effect"])
    _log(state, f"{player['name']} 获得涅奥的祝福「{blessing['name']['zh']}」。",
         f"{player['name']} receives Neow's Blessing: {blessing['name']['en']}.")
    if all(state["players"][pid].get("blessings") for pid in state["turn_order"]):
        _begin_act(state)
    return None


def _transition_vote(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    votes = state.setdefault("transition_votes", {})
    votes[player_id] = action["type"]
    if len(votes) == len(state["turn_order"]):
        choice = _tally(votes, state["turn_order"])
        state["transition_votes"] = {}
        if choice == "next_act":
            _next_act(state)
        else:
            _finish_run(state, won=True, reason="stopped")
    return None


def _next_act(state: Dict[str, Any]) -> None:
    state["act"] += 1
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        player["hp"] = player["max_hp"]
        for key in ("draw", "hand", "discard", "exhaust", "powers"):
            player[key] = []
        player["block"] = 0
        player["energy"] = 0
        player["strength"] = 0
        player["weak"] = 0
        player["vulnerable"] = 0
        player["poison"] = 0
        player["shivs"] = 0
        player["ended"] = False
        player["no_draw"] = False
    _log(state, f"进入第 {state['act']} 幕，全员回满生命。", f"Act {state['act']} begins. Everyone heals to full.")
    _begin_act(state)


def _finish_run(state: Dict[str, Any], won: bool, reason: str = "") -> None:
    if state["phase"] in ("final", "game_over"):
        return
    state["phase"] = "final"
    state["won"] = bool(won)
    state["end_reason"] = reason
    state["combat"] = None
    state["room"] = None
    state["transition_votes"] = {}
    state["ready"] = {pid: False for pid in state["turn_order"]}
    state["round_summary"] = None
    state["round_ack"] = {}
    _log(state, "队伍胜利！" if won else "队伍失败。", "The party wins!" if won else "The party is defeated.")


def _confirm_end(state: Dict[str, Any], player_id: str) -> Optional[str]:
    state["ready"][player_id] = True
    if all(state["ready"][pid] for pid in state["turn_order"]):
        state["phase"] = "game_over"
        state["game_over"] = True
        state["winner"] = list(state["turn_order"]) if state["won"] else []
        state["scores"] = {pid: int(state["stats"]["damage"].get(pid, 0)) for pid in state["turn_order"]}
    return None


def _restart(state: Dict[str, Any]) -> None:
    players = [{"player_id": pid, "name": state["players"][pid]["name"]} for pid in state["turn_order"]]
    fresh = SpireGame.init_game(state["config"], players)
    state.clear()
    state.update(fresh)


# ---------------------------------------------------------------------------
# Legal actions, view and dispatch
# ---------------------------------------------------------------------------


def _playable_cards(player: Dict[str, Any]) -> List[Dict[str, Any]]:
    cards = []
    for card in player["hand"]:
        defn = _card_def(card)
        if defn["unplayable"]:
            continue
        cost = 0 if defn["x_cost"] else int(defn["cost"])
        if player["energy"] >= cost:
            cards.append(card)
    return cards


def _usable_potion(state: Dict[str, Any], player: Dict[str, Any]) -> bool:
    in_combat = state["phase"] == "combat"
    for potion in player["potions"]:
        data = POTIONS[potion["id"]]
        if data.get("passive"):
            continue
        if in_combat or data.get("outside_combat"):
            return True
    return False


def get_legal_actions(state: Dict[str, Any], player_id: Optional[str]) -> List[str]:
    player = state["players"].get(player_id) if player_id else None
    if player is None:
        return []
    phase = state["phase"]
    if phase == "setup":
        return [] if player.get("character") else ["choose_character"]
    if phase == "blessing":
        return [] if player.get("blessings") else ["choose_blessing"]
    if phase == "combat":
        if player["ended"]:
            return []
        actions = ["end_turn"]
        if _playable_cards(player) and _living_enemies(state):
            actions.append("play_card")
        if player["shivs"] > 0 and _living_enemies(state):
            actions.append("use_shiv")
        if _usable_potion(state, player):
            actions.append("use_potion")
        return actions
    if phase == "round_end":
        return [] if state.get("round_ack", {}).get(player_id) else ["ack_round"]
    if phase == "reward":
        if state["room"]["done"].get(player_id):
            return []
        return ["claim_reward", "skip_reward"] + _potion_actions(state, player)
    if phase == "map":
        if player_id in state["map"].get("votes", {}):
            return []
        return ["move"] + _potion_actions(state, player)
    if phase == "merchant":
        if state["room"]["done"].get(player_id):
            return []
        return ["buy_item", "leave_room"] + _potion_actions(state, player)
    if phase == "campfire":
        if state["room"]["done"].get(player_id):
            return []
        return ["campfire", "leave_room"] + _potion_actions(state, player)
    if phase == "event":
        if state["room"]["done"].get(player_id):
            return []
        return ["event_choice"] + _potion_actions(state, player)
    if phase == "act_transition":
        return [] if player_id in state.get("transition_votes", {}) else ["next_act", "end_run"]
    if phase == "final":
        return [] if state["ready"].get(player_id) else ["confirm_end"]
    if phase == "game_over":
        return ["play_again"]
    return []


def _potion_actions(state: Dict[str, Any], player: Dict[str, Any]) -> List[str]:
    return ["use_potion"] if _usable_potion(state, player) else []


def _intent_text(action: Optional[Dict[str, Any]], lang: str) -> str:
    if not action:
        return ""
    zh = lang == "zh"
    parts = []
    damage = int(action.get("damage", 0))
    if damage:
        hits = int(action.get("hits", 1))
        aoe = bool(action.get("aoe"))
        if zh:
            parts.append(f"{'全体' if aoe else ''}攻击 {damage}" + (f"×{hits}" if hits > 1 else ""))
        else:
            parts.append(f"{'ALL ' if aoe else ''}Attack {damage}" + (f" x{hits}" if hits > 1 else ""))
    if action.get("block"):
        parts.append(f"格挡 {action['block']}" if zh else f"Block {action['block']}")
    if action.get("strength"):
        parts.append(f"力量 +{action['strength']}" if zh else f"Strength +{action['strength']}")
    if action.get("weak"):
        parts.append(f"虚弱 {action['weak']}" if zh else f"Weak {action['weak']}")
    if action.get("vulnerable"):
        parts.append(f"易伤 {action['vulnerable']}" if zh else f"Vulnerable {action['vulnerable']}")
    if action.get("poison"):
        parts.append(f"中毒 {action['poison']}" if zh else f"Poison {action['poison']}")
    if action.get("status"):
        name = CARDS[action["status"]]["name"]["zh" if zh else "en"]
        count = int(action.get("status_count", 1))
        parts.append(f"塞入{name}" + (f"×{count}" if count > 1 else "") if zh else f"adds {name}" + (f" x{count}" if count > 1 else ""))
    return " + ".join(parts) if parts else ("无动作" if zh else "No action")


def _public_enemy(state: Dict[str, Any], enemy: Dict[str, Any]) -> Dict[str, Any]:
    data = ENEMIES[enemy["id"]]
    action = None if enemy["dead"] else _enemy_action(state, enemy)
    targets = _enemy_targets(state, enemy, action) if action else []
    return {
        **copy.deepcopy(enemy),
        "name": data["name"],
        "text": data.get("text"),
        "intent": action,
        "intent_text": {"zh": _intent_text(action, "zh"), "en": _intent_text(action, "en")},
        "targets": [player["player_id"] for player in targets],
    }


def _public_relic(relic_id: str) -> Dict[str, Any]:
    data = RELICS[relic_id]
    return {
        "id": relic_id,
        "name": data["name"],
        "text": data.get("text"),
        "icon": data.get("icon", "🔮"),
        "tier": data["tier"],
    }


def _public_potion(potion_id: str, uid: Optional[int] = None) -> Dict[str, Any]:
    data = POTIONS[potion_id]
    item: Dict[str, Any] = {
        "id": potion_id,
        "name": data["name"],
        "text": data.get("text"),
        "icon": data.get("icon", "🧪"),
        "cost": int(data.get("cost", 0)),
        "target": data.get("target", "none"),
        "passive": bool(data.get("passive", False)),
        "outside_combat": bool(data.get("outside_combat", False)),
    }
    if uid is not None:
        item["uid"] = uid
    return item


def _public_blessing(blessing_id: str) -> Dict[str, Any]:
    data = BLESSINGS_BY_ID[blessing_id]
    return {"id": blessing_id, "name": data["name"], "text": data["text"]}


def _public_event(event_id: str) -> Dict[str, Any]:
    data = EVENTS[event_id]
    return {
        "id": event_id,
        "name": data["name"],
        "text": data["text"],
        "options": [
            {"label": option["label"], "requires_gold": int(option.get("requires_gold", 0))}
            for option in data["options"]
        ],
    }


def _public_card_option(option: Dict[str, Any]) -> Dict[str, Any]:
    return _public_card({"uid": 0, "id": option["id"], "upgraded": bool(option.get("up", False))})


def _public_room(state: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    room = state.get("room")
    if not room:
        return None
    kind = room["kind"]
    view: Dict[str, Any] = {"kind": kind, "done": dict(room.get("done", {}))}
    if kind == "reward":
        view["source"] = room["source"]
        view["gold"] = dict(room["gold"])
        pending = {}
        for player_id, entries in room["pending"].items():
            items = []
            for entry in entries:
                if entry["kind"] == "card":
                    options = [_public_card_option(option) for option in entry["options"]]
                elif entry["kind"] == "potion":
                    options = [_public_potion(option) for option in entry["options"]]
                elif entry["kind"] == "relic":
                    options = [_public_relic(option) for option in entry["options"]]
                else:
                    options = []
                items.append({"kind": entry["kind"], "options": options})
            pending[player_id] = items
        view["pending"] = pending
        view["boss_relics"] = [_public_relic(relic) for relic in room.get("boss_relics", [])]
    elif kind == "merchant":
        view["relics"] = [
            {**_public_relic(item["id"]), "cost": item["cost"], "sold": item["sold"]}
            for item in room["relics"]
        ]
        view["potions"] = [
            {**_public_potion(item["id"]), "cost": item["cost"], "sold": item["sold"]}
            for item in room["potions"]
        ]
        view["cards"] = {
            player_id: [
                {**_public_card_option(item), "cost": item["cost"], "sold": item["sold"]}
                for item in offers
            ]
            for player_id, offers in room["cards"].items()
        }
        view["removed"] = dict(room["removed"])
        view["remove_cost"] = int(
            PRICES["remove_ascension"] if state.get("ascension", 0) >= 2 else PRICES["remove"]
        )
    elif kind == "event":
        view["event"] = _public_event(room["event"])
    return view


def _public_map(state: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if not state.get("map"):
        return None
    return {
        "floors": state["map"]["floors"],
        "current": state["map"]["current"],
        "visited": list(state["map"]["visited"]),
        "votes": dict(state["map"].get("votes", {})),
    }


def _dispatch(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Optional[str]:
    kind = action["type"]
    if kind == "choose_character":
        return _choose_character(state, player_id, action)
    if kind == "choose_blessing":
        return _choose_blessing(state, player_id, action)
    if kind == "play_card":
        return _play_card(state, player_id, action)
    if kind == "use_shiv":
        return _use_shiv(state, player_id, action)
    if kind == "use_potion":
        return _use_potion(state, player_id, action)
    if kind == "end_turn":
        _end_turn(state, player_id)
        return None
    if kind == "ack_round":
        return _ack_round(state, player_id)
    if kind == "claim_reward":
        return _claim_reward(state, player_id, action)
    if kind == "skip_reward":
        return _skip_reward(state, player_id, action)
    if kind == "buy_item":
        return _buy_item(state, player_id, action)
    if kind == "leave_room":
        return _leave_room(state, player_id)
    if kind == "campfire":
        return _campfire(state, player_id, action)
    if kind == "event_choice":
        return _event_choice(state, player_id, action)
    if kind == "move":
        return _map_vote(state, player_id, action)
    if kind in ("next_act", "end_run"):
        return _transition_vote(state, player_id, action)
    if kind == "confirm_end":
        return _confirm_end(state, player_id)
    if kind == "play_again":
        _restart(state)
        return None
    return "Unknown action."


# ---------------------------------------------------------------------------
# Bot policy
# ---------------------------------------------------------------------------

_RARITY_VALUE = {"rare": 3.0, "uncommon": 2.0, "common": 1.0, "starter": 0.2, "status": -5.0, "curse": -5.0}


def _card_value(card_id: str) -> float:
    card = CARDS[card_id]
    value = _RARITY_VALUE.get(card["rarity"], 0.0)
    if card["type"] == "power":
        value += 0.6
    return value


def _incoming_damage(state: Dict[str, Any], player: Dict[str, Any]) -> int:
    total = 0
    for enemy in _living_enemies(state):
        action = _enemy_action(state, enemy)
        if not action or not action.get("damage"):
            continue
        targets = _enemy_targets(state, enemy, action)
        if not any(target["player_id"] == player["player_id"] for target in targets):
            continue
        per_hit = _hit_damage(enemy, player, int(action["damage"]))
        total += per_hit * int(action.get("hits", 1))
    return total


def _bot_target(state: Dict[str, Any], player: Dict[str, Any], row: int) -> Dict[str, Any]:
    living = _living_enemies(state)
    own = [enemy for enemy in living if enemy["row"] == row]
    pool = own or living
    return min(pool, key=lambda enemy: (enemy["hp"] + enemy["block"], enemy["uid"]))


def _bot_card(state: Dict[str, Any], player: Dict[str, Any], incoming: int,
              row: int) -> Optional[Dict[str, Any]]:
    combat = state["combat"]
    best: Optional[Tuple[float, Dict[str, Any]]] = None
    need = max(0, incoming - player["block"])
    for card in player["hand"]:
        defn = _card_def(card)
        if defn["unplayable"]:
            continue
        cost = player["energy"] if defn["x_cost"] else int(defn["cost"])
        if cost > player["energy"]:
            continue
        target = _bot_target(state, player, row)
        score = 0.0
        for effect in defn["effects"]:
            op = effect["op"]
            amount = int(effect.get("amount", 0))
            if op == "damage":
                if effect.get("bonus_if_poison") and target["poison"] <= 0:
                    continue
                base = amount
                if effect.get("scale") == "block":
                    base = player["block"]
                elif effect.get("scale") == "attacks_this_turn":
                    base = amount * combat["attacks_played"]
                times = int(effect.get("times", 1))
                damage = max(0, base + player["strength"] - (1 if player["weak"] > 0 else 0)) * times
                if target["vulnerable"] > 0:
                    damage *= 2
                score += damage * 1.2
                if damage >= target["hp"] + target["block"]:
                    score += 4
            elif op == "aoe":
                times = int(effect.get("times", 1))
                if effect.get("x"):
                    times *= player["energy"]
                scope = _living_enemies(state) if effect.get("scope") == "all" else [
                    enemy for enemy in _living_enemies(state) if enemy["row"] == target["row"] or enemy["boss"]
                ]
                score += amount * times * len(scope) * 1.2
            elif op == "block":
                score += min(amount, need) * 3.0 + max(0, amount - need) * 0.3
            elif op in ("weak", "vulnerable"):
                score += amount * 2.5
            elif op == "poison":
                score += amount * 1.6
            elif op == "poison_mult":
                score += target["poison"] * (int(effect.get("factor", 2)) - 1) * 1.6
            elif op == "draw":
                score += amount * (1.5 if player["energy"] >= 1 else 0.6)
            elif op == "energy":
                score += amount * 2.0
            elif op == "strength":
                score += amount * (3.0 if combat["round"] <= 3 else 1.5)
            elif op == "shivs":
                score += amount * 1.5
            elif op == "power":
                score += 4.0 if combat["round"] <= 2 else 2.5
            elif op == "lose_hp":
                if player["hp"] <= amount + 2:
                    score -= 12.0
            elif op == "corpse_explosion":
                score += 2.0
        score -= cost * 0.4
        if score <= 0.2:
            continue
        payload: Dict[str, Any] = {"type": "play_card", "card_uid": card["uid"]}
        if defn["target"] == "enemy":
            payload["target"] = target["uid"]
        elif defn["target"] == "row":
            payload["row"] = target["row"] if target["row"] >= 0 else 0
        if defn["x_cost"]:
            payload["x"] = player["energy"]
        if best is None or score > best[0]:
            best = (score, payload)
    return best[1] if best else None


def _bot_potion(state: Dict[str, Any], player: Dict[str, Any], incoming: int,
                row: int) -> Optional[Dict[str, Any]]:
    combat = state["combat"]
    target = _bot_target(state, player, row)
    need = max(0, incoming - player["block"])
    for potion in player["potions"]:
        data = POTIONS[potion["id"]]
        if data.get("passive"):
            continue
        pid = potion["id"]
        if pid == "fire_potion":
            if target["hp"] + target["block"] <= 5 or (combat["kind"] in ("elite", "boss") and combat["round"] >= 3):
                return {"type": "use_potion", "potion_uid": potion["uid"], "target": target["uid"]}
        elif pid == "block_potion" and need >= 3:
            return {"type": "use_potion", "potion_uid": potion["uid"]}
        elif pid == "weak_potion" and incoming >= 3:
            return {"type": "use_potion", "potion_uid": potion["uid"], "target": target["uid"]}
        elif pid == "poison_potion" and target["poison"] == 0:
            return {"type": "use_potion", "potion_uid": potion["uid"], "target": target["uid"]}
        elif pid in ("energy_potion", "swift_potion") and player["energy"] <= 1 and player["hand"]:
            return {"type": "use_potion", "potion_uid": potion["uid"]}
        elif pid == "strength_potion" and combat["round"] <= 2:
            return {"type": "use_potion", "potion_uid": potion["uid"]}
        elif pid == "blood_potion" and player["hp"] <= player["max_hp"] - 3 and player["hp"] <= 8:
            return {"type": "use_potion", "potion_uid": potion["uid"]}
    return None


def _bot_combat(state: Dict[str, Any], player: Dict[str, Any]) -> Dict[str, Any]:
    row = _row_of(state, player["player_id"])
    incoming = _incoming_damage(state, player)
    if player["potions"]:
        potion = _bot_potion(state, player, incoming, row)
        if potion:
            return potion
    card = _bot_card(state, player, incoming, row)
    if card:
        return card
    if player["shivs"] > 0 and _living_enemies(state):
        return {"type": "use_shiv", "target": _bot_target(state, player, row)["uid"]}
    return {"type": "end_turn"}


def _bot_reward(state: Dict[str, Any], player: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    pending = state["room"]["pending"][player["player_id"]]
    if not pending:
        return None
    entry = pending[0]
    kind = entry["kind"]
    if kind == "card":
        options = entry["options"]
        if len(player["deck"]) >= 22:
            return {"type": "skip_reward", "kind": "card"}
        best = max(range(len(options)), key=lambda index: _card_value(options[index]["id"]))
        return {"type": "claim_reward", "kind": "card", "index": best}
    if kind == "potion":
        if len(player["potions"]) < _potion_limit(state):
            return {"type": "claim_reward", "kind": "potion", "index": 0}
        return {"type": "skip_reward", "kind": "potion"}
    if kind == "relic":
        options = entry["options"]
        index = next((slot for slot, relic in enumerate(options) if relic not in player["relics"]), None)
        return {"type": "claim_reward", "kind": "relic", "index": index} if index is not None else {"type": "skip_reward", "kind": "relic"}
    if kind == "boss_relic":
        available = state["room"]["boss_relics"]
        index = next((slot for slot, relic in enumerate(available) if relic not in player["relics"]), None)
        return {"type": "claim_reward", "kind": "boss_relic", "index": index} if index is not None else {"type": "skip_reward", "kind": "boss_relic"}
    return None


def _bot_map(state: Dict[str, Any], player: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    current = _node(state, state["map"]["current"])
    if current is None:
        return None
    ratio = player["hp"] / max(1, player["max_hp"])

    def score(node_id: str) -> float:
        node = _node(state, node_id)
        kind = node["type"] if node else "encounter"
        if kind == "campfire":
            return 5.0 if ratio < 0.6 else 2.0
        if kind == "merchant":
            return 4.0 if player["gold"] >= 6 else 2.0
        if kind == "treasure":
            return 4.0
        if kind == "elite":
            return 3.0 if ratio >= 0.7 else 0.0
        if kind == "encounter":
            return 3.0
        return 2.5

    return {"type": "move", "node": max(current["next"], key=score)}


def _bot_merchant(state: Dict[str, Any], player: Dict[str, Any]) -> Dict[str, Any]:
    room = state["room"]
    pid = player["player_id"]
    for slot, item in enumerate(room["relics"]):
        if not item["sold"] and item["cost"] <= player["gold"] and item["id"] not in player["relics"]:
            return {"type": "buy_item", "kind": "relic", "slot": slot}
    for slot, item in enumerate(room["cards"][pid]):
        if not item["sold"] and item["cost"] <= player["gold"] and len(player["deck"]) < 22:
            return {"type": "buy_item", "kind": "card", "slot": slot}
    for slot, item in enumerate(room["potions"]):
        if not item["sold"] and item["cost"] <= player["gold"] and len(player["potions"]) < _potion_limit(state):
            return {"type": "buy_item", "kind": "potion", "slot": slot}
    cost = int(PRICES["remove_ascension"] if state.get("ascension", 0) >= 2 else PRICES["remove"])
    if not room["removed"][pid] and len(player["deck"]) > 12 and player["gold"] >= cost:
        starters = [card for card in player["deck"] if CARDS[card["id"]]["rarity"] == "starter"]
        if starters:
            return {"type": "buy_item", "kind": "remove", "slot": 0, "card_uid": starters[0]["uid"]}
    return {"type": "leave_room"}


def _bot_campfire(state: Dict[str, Any], player: Dict[str, Any]) -> Dict[str, Any]:
    if player["hp"] * 100 < player["max_hp"] * 60 and not _relic_flag(player, "no_rest"):
        return {"type": "campfire", "choice": "rest"}
    candidates = [card for card in player["deck"]
                  if not card.get("upgraded") and CARDS[card["id"]].get("plus")
                  and CARDS[card["id"]]["type"] not in ("curse", "status")]
    if candidates:
        card = max(candidates, key=lambda item: _card_value(item["id"]))
        return {"type": "campfire", "choice": "smith", "card_uid": card["uid"]}
    if _relic_flag(player, "no_rest"):
        return {"type": "leave_room"}
    return {"type": "campfire", "choice": "rest"}


def _bot_event(state: Dict[str, Any], player: Dict[str, Any]) -> Dict[str, Any]:
    event = EVENTS[state["room"]["event"]]
    best: Optional[Tuple[float, int]] = None
    for index, option in enumerate(event["options"]):
        if player["gold"] < int(option.get("requires_gold", 0)):
            continue
        value = float(option.get("bot", 0))
        for effect in option["effects"]:
            if effect["op"] == "lose_hp" and player["hp"] <= int(effect.get("amount", 0)) + 2:
                value -= 5.0
        if best is None or value > best[0]:
            best = (value, index)
    return {"type": "event_choice", "index": best[1] if best else len(event["options"]) - 1}


def _bot_action(state: Dict[str, Any], bot_id: str) -> Optional[Dict[str, Any]]:
    legal = get_legal_actions(state, bot_id)
    if not legal:
        return None
    player = state["players"][bot_id]
    phase = state["phase"]
    if phase != "combat" and "use_potion" in legal:
        healing = [item for item in player["potions"] if item["id"] == "blood_potion"]
        if healing and player["hp"] <= player["max_hp"] - 3:
            return {"type": "use_potion", "potion_uid": healing[0]["uid"]}
    if phase == "setup":
        used = {state["players"][pid]["character"] for pid in state["turn_order"]}
        preferred = "ironclad" if "ironclad" not in used else "silent"
        return {"type": "choose_character", "character": preferred}
    if phase == "blessing":
        options = player.get("blessing_options", [])
        best = max(range(len(options)), key=lambda index: BLESSINGS_BY_ID[options[index]].get("bot", 0))
        return {"type": "choose_blessing", "index": best}
    if phase == "combat":
        return _bot_combat(state, player)
    if phase == "round_end":
        return {"type": "ack_round"}
    if phase == "reward":
        return _bot_reward(state, player)
    if phase == "map":
        return _bot_map(state, player)
    if phase == "merchant":
        return _bot_merchant(state, player)
    if phase == "campfire":
        return _bot_campfire(state, player)
    if phase == "event":
        return _bot_event(state, player)
    if phase == "act_transition":
        return {"type": "next_act"}
    if phase == "final":
        return {"type": "confirm_end"}
    if phase == "game_over":
        return {"type": "play_again"}
    return {"type": legal[0]}


# ---------------------------------------------------------------------------
# Game module
# ---------------------------------------------------------------------------


class SpireGame:
    game_id = "spire"
    min_players = 1
    max_players = 4
    supported_player_counts = (1, 2, 3, 4)

    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        restore_for_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
        bot_delay_ms=350,
    )

    @staticmethod
    def init_game(config: Optional[Dict[str, Any]], players: List[Dict[str, Any]]) -> Dict[str, Any]:
        config = {} if config is None else config
        if not CONFIG_VALIDATOR.is_valid(config):
            raise ValueError("Spire needs an ascension level of 0-2 and one or three acts.")
        if not 1 <= len(players) <= 4:
            raise ValueError("Spire requires one to four players.")
        seed = int(config.get("seed") or 0) or random.SystemRandom().getrandbits(48)
        order = [player["player_id"] for player in players]
        state: Dict[str, Any] = {
            "config": {"ascension": int(config.get("ascension", 0)), "acts": int(config.get("acts", 3))},
            "ascension": int(config.get("ascension", 0)),
            "acts": int(config.get("acts", 3)),
            "act": 1,
            "phase": "setup",
            "turn_order": order,
            "players": {
                player["player_id"]: {
                    "player_id": player["player_id"],
                    "name": player.get("name", "Player"),
                    "character": None,
                    "hp": 0,
                    "max_hp": 0,
                    "block": 0,
                    "energy": 0,
                    "gold": 0,
                    "strength": 0,
                    "weak": 0,
                    "vulnerable": 0,
                    "poison": 0,
                    "shivs": 0,
                    "ended": False,
                    "no_draw": False,
                    "deck": [],
                    "draw": [],
                    "hand": [],
                    "discard": [],
                    "exhaust": [],
                    "powers": [],
                    "relics": [],
                    "potions": [],
                    "counters": {},
                    "reward_deck": [],
                    "rare_deck": [],
                    "blessing_options": [],
                    "blessings": [],
                }
                for player in players
            },
            "map": None,
            "combat": None,
            "room": None,
            "decks": {},
            "rng": seed,
            "next_uid": 1,
            "version": 0,
            "ready": {},
            "transition_votes": {},
            "round_summary": None,
            "round_ack": {},
            "won": False,
            "game_over": False,
            "winner": [],
            "scores": {},
            "stats": {
                "combats": 0, "kills": 0, "floors": 0, "elites": 0, "bosses": 0,
                "damage": {pid: 0 for pid in order},
                "damage_taken": {pid: 0 for pid in order},
                "healed": {pid: 0 for pid in order},
                "plays": {pid: 0 for pid in order},
                "potions": {pid: 0 for pid in order},
                "kills_by": {pid: 0 for pid in order},
            },
            "log": [],
        }
        state["decks"] = _build_decks(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict[str, Any], player_id: str) -> List[str]:
        return get_legal_actions(state, player_id)

    @staticmethod
    def apply_action(state: Dict[str, Any], player_id: str, action: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], Optional[str]]:
        if not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid Spire action."
        if action["type"] not in get_legal_actions(state, player_id):
            return [], "That action is not available now."
        working = copy.deepcopy(state)
        error = _dispatch(working, player_id, action)
        if error:
            return [], error
        working["version"] = int(state.get("version", 0)) + 1
        state.clear()
        state.update(working)
        return [{"type": "spire:action", "payload": {"player_id": player_id, "action": action["type"]}}], None

    @staticmethod
    def get_public_view(state: Dict[str, Any], viewer_id: str) -> Dict[str, Any]:
        players = []
        for row, player_id in enumerate(state["turn_order"]):
            player = state["players"][player_id]
            is_me = player_id == viewer_id
            players.append({
                "player_id": player_id,
                "name": player["name"],
                "character": player["character"],
                "row": row,
                "hp": player["hp"],
                "max_hp": player["max_hp"],
                "block": player["block"],
                "energy": player["energy"],
                "gold": player["gold"],
                "strength": player["strength"],
                "weak": player["weak"],
                "vulnerable": player["vulnerable"],
                "poison": player["poison"],
                "shivs": player["shivs"],
                "ended": player["ended"],
                "powers": copy.deepcopy(player["powers"]),
                "relics": [_public_relic(relic_id) for relic_id in player["relics"]],
                "potions": [_public_potion(potion["id"], potion["uid"]) for potion in player["potions"]],
                "incoming": _incoming_damage(state, player) if state["phase"] == "combat" else 0,
                "hand_count": len(player["hand"]),
                "draw_count": len(player["draw"]),
                "discard_count": len(player["discard"]),
                "exhaust_count": len(player["exhaust"]),
                "deck_count": len(player["deck"]),
                "hand": [_public_card(card) for card in player["hand"]] if is_me else [],
                "deck": [_public_card(card) for card in player["deck"]] if is_me else [],
                "blessing_options": (
                    [_public_blessing(blessing_id) for blessing_id in player.get("blessing_options", [])]
                    if is_me else []
                ),
                "blessings": [_public_blessing(blessing_id) for blessing_id in player.get("blessings", [])],
            })
        combat = None
        if state.get("combat"):
            current = state["combat"]
            combat = {
                "kind": current["kind"],
                "name": current["name"],
                "round": current["round"],
                "die": current["die"],
                "attacks_played": current["attacks_played"],
                "enemies": [_public_enemy(state, enemy) for enemy in current["enemies"]],
            }
        return {
            "game_id": "spire",
            "you": viewer_id,
            "version": state["version"],
            "phase": state["phase"],
            "act": state["act"],
            "acts": state["acts"],
            "ascension": state["ascension"],
            "players": players,
            "order": list(state["turn_order"]),
            "map": _public_map(state),
            "combat": combat,
            "room": _public_room(state),
            "ready": dict(state.get("ready", {})),
            "transition_votes": dict(state.get("transition_votes", {})),
            "round_summary": copy.deepcopy(state.get("round_summary")),
            "round_ack": dict(state.get("round_ack", {})),
            "legal_actions": get_legal_actions(state, viewer_id),
            "potion_limit": _potion_limit(state),
            "game_over": state["game_over"],
            "won": state["won"],
            "end_reason": state.get("end_reason", ""),
            "stats": copy.deepcopy(state["stats"]),
            "log": state["log"][-40:],
            "catalog": copy.deepcopy(VIEW_CATALOG),
        }

    @staticmethod
    def bot_move(state: Dict[str, Any], bot_id: str) -> Optional[Dict[str, Any]]:
        return _bot_action(copy.deepcopy(state), bot_id)

    @staticmethod
    def serialize(state: Dict[str, Any]) -> Dict[str, Any]:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict[str, Any]) -> Dict[str, Any]:
        return copy.deepcopy(payload)
