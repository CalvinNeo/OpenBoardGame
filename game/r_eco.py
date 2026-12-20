"""R-Eco (废物利用): AMIGO edition, 2-5 players.

Each turn a player delivers one or more same-material waste cards to the
matching factory, takes that factory's dump site into hand, must stay within
the five-card hand limit and then refills the dump site.  Four or more
recycling icons at a factory earn the top reward card of that factory and
clear its recycling side.  The game ends when any reward stack runs out.

Component data (materials, card counts, reward orders, clean-collector bonus)
lives in ``game/assets/r_eco/materials.json``; see ``designs/task242.md`` for
the sources and the rule interpretations used here.
"""
import copy
import json
import random
import secrets
from itertools import combinations
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from game.server_hooks import GameServerHooks

_DATA = json.loads((Path(__file__).parent / "assets/r_eco/materials.json").read_text(encoding="utf-8"))
MATERIALS: List[Dict] = list(_DATA["materials"])
MATERIAL_IDS: List[str] = [item["id"] for item in MATERIALS]
MATERIAL_BY_ID: Dict[str, Dict] = {item["id"]: item for item in MATERIALS}
HAND_LIMIT = int(_DATA["hand_limit"])
INITIAL_HAND = int(_DATA["initial_hand"])
RECYCLE_THRESHOLD = int(_DATA["recycle_threshold"])
INITIAL_DUMP = int(_DATA["initial_dump"])
REWARD_ORDERS: Dict[int, List[int]] = {
    int(key): [int(value) for value in values]
    for key, values in _DATA["reward_orders"].items()
}
CLEAN_BONUS: Dict[int, Dict[str, int]] = {
    int(key): {name: int(value) for name, value in rule.items()}
    for key, rule in _DATA["clean_bonus"].items()
}
HISTORY_LIMIT = 40
BOT_DELAY_MS = 450

# Stable card ids for the whole deck: singles first, then doubles, per material.
CARDS: List[Dict] = []
for _material in MATERIALS:
    for _ in range(int(_material["singles"])):
        CARDS.append({"id": len(CARDS), "material": _material["id"], "icons": 1})
    for _ in range(int(_material["doubles"])):
        CARDS.append({"id": len(CARDS), "material": _material["id"], "icons": 2})
CARD_IDS: List[int] = [card["id"] for card in CARDS]

_CARD_LIST = {
    "type": "array",
    "items": {"type": "integer", "minimum": 0, "maximum": len(CARDS) - 1},
    "minItems": 1,
    "maxItems": len(CARDS),
    "uniqueItems": True,
}
ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {
            "properties": {
                "type": {"const": "deliver"},
                "material": {"enum": MATERIAL_IDS},
                "cards": _CARD_LIST,
            },
            "required": ["type", "material", "cards"],
            "additionalProperties": False,
        },
        {
            "properties": {"type": {"const": "discard"}, "cards": _CARD_LIST},
            "required": ["type", "cards"],
            "additionalProperties": False,
        },
        {
            "properties": {"type": {"const": "pass"}},
            "required": ["type"],
            "additionalProperties": False,
        },
        {
            "properties": {"type": {"const": "confirm_end"}},
            "required": ["type"],
            "additionalProperties": False,
        },
    ],
}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"oneOf": [
            {"type": "integer"},
            {"type": "string", "minLength": 1, "maxLength": 80},
        ]},
    },
    "additionalProperties": False,
}


def _config(config: Optional[Dict]) -> Dict:
    config = {} if config is None else config
    if not isinstance(config, dict) or set(config) - {"seed"}:
        raise ValueError("invalid R-Eco configuration")
    result: Dict = {}
    if "seed" in config:
        seed = config["seed"]
        if type(seed) is not int and not (isinstance(seed, str) and 1 <= len(seed) <= 80):
            raise ValueError("invalid seed")
        result["seed"] = seed
    return result


def _card(card_id: int) -> Dict:
    return dict(CARDS[card_id])


def _material(card_id: int) -> str:
    return CARDS[card_id]["material"]


def _icons(card_ids: List[int]) -> int:
    return sum(CARDS[card_id]["icons"] for card_id in card_ids)


def _counted(values: List[int]) -> int:
    """Reward cards score only when a player holds at least two of that material."""
    return sum(values) if len(values) >= 2 else 0


def _counted_points(player: Dict) -> int:
    return sum(_counted(player["rewards"][material]) for material in MATERIAL_IDS)


def _clean_bonus(player_count: int, dirty_count: int) -> int:
    rule = CLEAN_BONUS[player_count]
    if "flat" in rule:
        return rule["flat"]
    return rule["per_dirty"] * dirty_count


def _final_scores(state: Dict) -> Tuple[Dict[str, Dict], List[str]]:
    order = state["turn_order"]
    players = state["players"]
    dirty = [pid for pid in order if players[pid]["illegal"]]
    results: Dict[str, Dict] = {}
    for pid in order:
        player = players[pid]
        materials = {}
        reward_points = 0
        for material in MATERIAL_IDS:
            values = list(player["rewards"][material])
            points = _counted(values)
            materials[material] = {"values": values, "counted": len(values) >= 2, "points": points}
            reward_points += points
        illegal = len(player["illegal"])
        bonus = _clean_bonus(len(order), len(dirty)) if illegal == 0 else 0
        results[pid] = {
            "player_id": pid,
            "materials": materials,
            "reward_points": reward_points,
            "illegal": illegal,
            "penalty": -illegal,
            "clean": illegal == 0,
            "clean_bonus": bonus,
            "total": reward_points - illegal + bonus,
        }
    best = max(entry["total"] for entry in results.values())
    tied = [pid for pid in order if results[pid]["total"] == best]
    fewest = min(results[pid]["illegal"] for pid in tied)
    winners = [pid for pid in tied if results[pid]["illegal"] == fewest]
    return results, winners


def _draw(state: Dict, count: int) -> List[int]:
    """Draw cards for a dump site, reshuffling the recycling discard when needed."""
    drawn: List[int] = []
    while len(drawn) < count:
        if not state["deck"]:
            if not state["discard"]:
                break
            rng = random.Random("{}:reshuffle:{}".format(state["base_seed"], state["reshuffles"]))
            state["reshuffles"] += 1
            deck = list(state["discard"])
            rng.shuffle(deck)
            state["deck"] = deck
            state["discard"] = []
        drawn.append(state["deck"].pop())
    return drawn


def _next_player(state: Dict, player_id: str) -> str:
    order = state["turn_order"]
    return order[(order.index(player_id) + 1) % len(order)]


def _push_history(state: Dict, record: Dict) -> None:
    state["history"].append(record)
    if len(state["history"]) > HISTORY_LIMIT:
        state["history"] = state["history"][-HISTORY_LIMIT:]


def _end_game(state: Dict, reason: str) -> None:
    results, winners = _final_scores(state)
    state.update(
        game_over=True,
        phase="game_over",
        current_turn=None,
        pending=None,
        final=results,
        winner=winners,
        end_reason=reason,
    )
    # Bots confirm on their own; every human still has to confirm.
    state["confirmed"] = [
        pid for pid in state["turn_order"] if state["player_meta"][pid].get("is_bot")
    ]


def _finish_turn(state: Dict, player_id: str, record: Dict) -> None:
    factory = state["factories"][record["material"]]
    if record["stack_emptied"]:
        record["refilled"] = 0
        _push_history(state, record)
        _end_game(state, "rewards_exhausted")
        return
    drawn = _draw(state, _icons(factory["recycle"]) + 1)
    factory["dump"].extend(drawn)
    record["refilled"] = len(drawn)
    _push_history(state, record)
    state["current_turn"] = _next_player(state, player_id)


def _resolve_delivery(state: Dict, player_id: str, material: str, cards: List[int]) -> Dict:
    cards = list(cards)
    player = state["players"][player_id]
    factory = state["factories"][material]
    played = set(cards)
    player["hand"] = [card_id for card_id in player["hand"] if card_id not in played]
    icons_before = _icons(factory["recycle"])
    icons_played = _icons(cards)
    factory["recycle"].extend(cards)
    icons_reached = icons_before + icons_played
    reward = None
    completed = False
    emptied = False
    if icons_reached >= RECYCLE_THRESHOLD:
        completed = True
        if factory["rewards"]:
            reward = factory["rewards"].pop(0)
            player["rewards"][material].append(reward)
            emptied = not factory["rewards"]
        state["discard"].extend(factory["recycle"])
        factory["recycle"] = []
    icons_left = 0 if completed else icons_reached
    collected = list(factory["dump"])
    factory["dump"] = []
    player["hand"].extend(collected)
    overflow = max(0, len(player["hand"]) - HAND_LIMIT)
    state["turn_number"] += 1
    state["consecutive_passes"] = 0
    record = {
        "type": "deliver",
        "turn": state["turn_number"],
        "player_id": player_id,
        "material": material,
        "cards": list(cards),
        "icons_before": icons_before,
        "icons_played": icons_played,
        "icons_reached": icons_reached,
        "icons_left": icons_left,
        "completed": completed,
        "reward": reward,
        "collected": collected,
        "dumped": [],
        "overflow": overflow,
        "refilled": 0,
        "stack_emptied": emptied,
    }
    state["last_turn"] = record
    if overflow:
        state["phase"] = "discard"
        state["pending"] = {
            "discard_count": overflow,
            "material": material,
            "stack_emptied": emptied,
        }
    else:
        _finish_turn(state, player_id, record)
    return record


def _apply_discard(state: Dict, player_id: str, cards: List[int]) -> None:
    cards = list(cards)
    dumped = set(cards)
    player = state["players"][player_id]
    player["hand"] = [card_id for card_id in player["hand"] if card_id not in dumped]
    player["illegal"].extend(cards)
    record = state["last_turn"]
    record["dumped"] = list(cards)
    state["pending"] = None
    state["phase"] = "playing"
    _finish_turn(state, player_id, record)


def _validate_delivery(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    material = action.get("material")
    cards = action.get("cards")
    if material not in MATERIAL_BY_ID:
        return "unknown material"
    if not isinstance(cards, list) or not cards:
        return "no cards selected"
    if any(type(card_id) is not int for card_id in cards) or len(set(cards)) != len(cards):
        return "invalid cards"
    hand = state["players"][player_id]["hand"]
    if any(card_id not in hand for card_id in cards):
        return "card not in hand"
    if any(_material(card_id) != material for card_id in cards):
        return "cards must match the factory"
    return None


def get_legal_actions(state: Dict, player_id: str) -> List[Dict]:
    """Compact legal-action list: one entry per deliverable material."""
    if player_id not in state["players"]:
        return []
    if state["game_over"]:
        return [] if player_id in state["confirmed"] else [{"type": "confirm_end"}]
    if player_id != state["current_turn"]:
        return []
    if state["phase"] == "discard":
        return [{"type": "discard", "count": state["pending"]["discard_count"]}]
    hand = state["players"][player_id]["hand"]
    actions = [
        {"type": "deliver", "material": material}
        for material in MATERIAL_IDS
        if any(_material(card_id) == material for card_id in hand)
    ]
    if not actions:
        actions.append({"type": "pass"})
    return actions


def _public_record(record: Optional[Dict], viewer_id: str) -> Optional[Dict]:
    if not record:
        return None
    out = dict(record)
    out["cards"] = [_card(card_id) for card_id in record["cards"]]
    out["collected"] = [_card(card_id) for card_id in record["collected"]]
    out["dumped_count"] = len(record["dumped"])
    # Illegal dumping is face down: only the owner knows which cards went there.
    out["dumped"] = (
        [_card(card_id) for card_id in record["dumped"]]
        if record["player_id"] == viewer_id else []
    )
    return out


def _event_record(record: Dict) -> Dict:
    out = dict(record)
    out["dumped_count"] = len(record["dumped"])
    out["dumped"] = []
    return copy.deepcopy(out)


# ---------------------------------------------------------------- bot ------

def _hand_value(hand: List[int], rewards: Dict[str, List[int]]) -> float:
    """Heuristic worth of a hand: icons of one material can be delivered together,
    so a concentrated group is worth more than the same icons scattered."""
    icons = {material: 0 for material in MATERIAL_IDS}
    for card_id in hand:
        icons[_material(card_id)] += CARDS[card_id]["icons"]
    value = 0.0
    for material in MATERIAL_IDS:
        count = icons[material]
        if count <= 0:
            continue
        value += 0.35 * min(count, RECYCLE_THRESHOLD) ** 1.5
        if rewards.get(material):
            value += 0.25 * min(count, 3)
    return value - 0.15 * len(hand)


def _first_reward_potential(reward: int, remaining: List[int]) -> float:
    """A lone reward card scores nothing; its worth is opening a future set."""
    if not remaining:
        return 0.0
    if reward < 0:
        return 0.4
    return 0.5 + 0.45 * max(0, reward)


def _clean_bonus_estimate(state: Dict, player_id: str) -> float:
    count = len(state["turn_order"])
    if count == 2:
        return float(CLEAN_BONUS[2]["flat"])
    dirty = sum(
        1 for pid in state["turn_order"]
        if pid != player_id and state["players"][pid]["illegal"]
    )
    clean = count - 1 - dirty
    per_dirty = float(CLEAN_BONUS[count]["per_dirty"])
    return per_dirty * (dirty + 0.3 * clean)


def _best_dump(hand: List[int], need: int, rewards: Dict[str, List[int]]) -> List[int]:
    if need <= 0:
        return []
    best: Optional[Tuple[float, List[int]]] = None
    for combo in combinations(hand, need):
        keep = [card_id for card_id in hand if card_id not in combo]
        score = _hand_value(keep, rewards)
        if best is None or score > best[0]:
            best = (score, list(combo))
    return best[1] if best else list(hand[:need])


def _end_value(sim: Dict, player_id: str) -> float:
    totals = {pid: entry["total"] for pid, entry in sim["final"].items()}
    mine = totals[player_id]
    others = max((total for pid, total in totals.items() if pid != player_id), default=0)
    lead = mine - others
    if lead > 0:
        return 60.0 + lead
    if lead == 0:
        return 35.0
    return -25.0 + lead


def _evaluate_delivery(state: Dict, player_id: str, material: str, cards: List[int]) -> float:
    sim = copy.deepcopy(state)
    record = _resolve_delivery(sim, player_id, material, cards)
    if sim["phase"] == "discard":
        dump = _best_dump(
            sim["players"][player_id]["hand"],
            sim["pending"]["discard_count"],
            sim["players"][player_id]["rewards"],
        )
        _apply_discard(sim, player_id, dump)
    if sim["game_over"]:
        return _end_value(sim, player_id)
    before = state["players"][player_id]
    after = sim["players"][player_id]
    value = 0.0
    if record["reward"] is not None:
        value += 3.0 * (_counted_points(after) - _counted_points(before))
        if not before["rewards"][material]:
            value += _first_reward_potential(record["reward"], sim["factories"][material]["rewards"])
    dumped = len(record["dumped"])
    value -= 1.5 * dumped
    if dumped and not before["illegal"]:
        value -= _clean_bonus_estimate(state, player_id)
    value += _hand_value(after["hand"], after["rewards"])
    if record["icons_left"] >= 2:
        value -= 0.2 * record["icons_left"]
    value += 0.1 * len(cards)
    return value


def _bot_deliver(state: Dict, player_id: str) -> Dict:
    hand = state["players"][player_id]["hand"]
    best: Optional[Tuple[Tuple[float, int], Dict]] = None
    for material in MATERIAL_IDS:
        cards = [card_id for card_id in hand if _material(card_id) == material]
        for size in range(1, len(cards) + 1):
            for combo in combinations(cards, size):
                value = _evaluate_delivery(state, player_id, material, list(combo))
                key = (value, -len(combo))
                if best is None or key > best[0]:
                    best = (key, {"type": "deliver", "material": material, "cards": list(combo)})
    return best[1] if best else {"type": "pass"}


def _bot_discard(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    need = state["pending"]["discard_count"]
    return {"type": "discard", "cards": _best_dump(list(player["hand"]), need, player["rewards"])}


class REcoGame:
    game_id = "r_eco"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 5

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not REcoGame.min_players <= len(players) <= REcoGame.max_players:
            raise ValueError("R-Eco requires 2 to 5 players")
        meta = {player["player_id"]: dict(player) for player in players}
        if len(meta) != len(players):
            raise ValueError("player IDs must be unique")
        order = sorted(meta, key=lambda pid: (meta[pid].get("seat", 0), pid))
        cfg = _config(config)
        base_seed = cfg.get("seed") if "seed" in cfg else secrets.token_hex(16)
        rng = random.Random("{}:setup".format(base_seed))
        deck = list(CARD_IDS)
        rng.shuffle(deck)
        state = {
            "version": 1,
            "config": cfg,
            "base_seed": base_seed,
            "player_meta": meta,
            "turn_order": order,
            "start_player": rng.choice(order),
            "current_turn": None,
            "phase": "playing",
            "deck": deck,
            "discard": [],
            "reshuffles": 0,
            "factories": {
                material: {
                    "recycle": [],
                    "dump": [],
                    "rewards": list(REWARD_ORDERS[len(order)]),
                }
                for material in MATERIAL_IDS
            },
            "players": {
                pid: {
                    "hand": [],
                    "rewards": {material: [] for material in MATERIAL_IDS},
                    "illegal": [],
                }
                for pid in order
            },
            "pending": None,
            "turn_number": 0,
            "consecutive_passes": 0,
            "last_turn": None,
            "history": [],
            "game_over": False,
            "final": None,
            "winner": [],
            "end_reason": None,
            "confirmed": [],
        }
        for _ in range(INITIAL_HAND):
            for pid in order:
                state["players"][pid]["hand"].append(state["deck"].pop())
        for material in MATERIAL_IDS:
            for _ in range(INITIAL_DUMP):
                state["factories"][material]["dump"].append(state["deck"].pop())
        state["current_turn"] = state["start_player"]
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[Dict]:
        return get_legal_actions(state, player_id)

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "unknown player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        if kind == "confirm_end":
            if not state["game_over"]:
                return [], "game is not over"
            if player_id not in state["confirmed"]:
                state["confirmed"].append(player_id)
            return [{
                "type": "r_eco:confirm_end",
                "payload": {"player_id": player_id, "confirmed": list(state["confirmed"])},
            }], None
        if state["game_over"]:
            return [], "game over"
        if player_id != state["current_turn"]:
            return [], "not your turn"

        if kind == "deliver":
            if state["phase"] != "playing":
                return [], "resolve the overflow first"
            error = _validate_delivery(state, player_id, action)
            if error:
                return [], error
            record = _resolve_delivery(state, player_id, action["material"], action["cards"])
            events = [{"type": "r_eco:deliver", "payload": _event_record(record)}]
        elif kind == "discard":
            if state["phase"] != "discard":
                return [], "nothing to dump"
            cards = action.get("cards")
            need = state["pending"]["discard_count"]
            hand = state["players"][player_id]["hand"]
            if (
                not isinstance(cards, list)
                or len(cards) != need
                or any(type(card_id) is not int for card_id in cards)
                or len(set(cards)) != len(cards)
                or any(card_id not in hand for card_id in cards)
            ):
                return [], "invalid dump"
            _apply_discard(state, player_id, cards)
            events = [{"type": "r_eco:discard", "payload": {"player_id": player_id, "count": len(cards)}}]
        elif kind == "pass":
            if state["phase"] != "playing" or state["players"][player_id]["hand"]:
                return [], "pass is only available with an empty hand"
            state["turn_number"] += 1
            state["consecutive_passes"] += 1
            record = {
                "type": "pass",
                "turn": state["turn_number"],
                "player_id": player_id,
                "material": None,
                "cards": [],
                "icons_before": 0,
                "icons_played": 0,
                "icons_reached": 0,
                "icons_left": 0,
                "completed": False,
                "reward": None,
                "collected": [],
                "dumped": [],
                "overflow": 0,
                "refilled": 0,
                "stack_emptied": False,
            }
            state["last_turn"] = record
            _push_history(state, record)
            if state["consecutive_passes"] >= len(state["turn_order"]):
                _end_game(state, "stalled")
            else:
                state["current_turn"] = _next_player(state, player_id)
            events = [{"type": "r_eco:pass", "payload": _event_record(record)}]
        else:
            return [], "invalid action"

        if state["game_over"]:
            events.append({
                "type": "r_eco:game_over",
                "payload": {"winner": list(state["winner"]), "reason": state["end_reason"]},
            })
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        me = state["players"].get(viewer_id)
        players = []
        for pid in state["turn_order"]:
            player = state["players"][pid]
            meta = state["player_meta"][pid]
            players.append({
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "hand_count": len(player["hand"]),
                "rewards": {material: list(player["rewards"][material]) for material in MATERIAL_IDS},
                "illegal_count": len(player["illegal"]),
                "clean": not player["illegal"],
                "reward_points": _counted_points(player),
            })
        factories = []
        for material in MATERIAL_IDS:
            factory = state["factories"][material]
            factories.append({
                "material": material,
                "recycle": [_card(card_id) for card_id in factory["recycle"]],
                "recycle_icons": _icons(factory["recycle"]),
                "dump": [_card(card_id) for card_id in factory["dump"]],
                "rewards": list(factory["rewards"]),
            })
        pending = None
        if state["phase"] == "discard" and state["pending"]:
            pending = {
                "discard_count": state["pending"]["discard_count"],
                "material": state["pending"]["material"],
            }
        return copy.deepcopy({
            "game_id": REcoGame.game_id,
            "you": viewer_id,
            "phase": state["phase"],
            "turn_number": state["turn_number"],
            "current_turn": state["current_turn"],
            "start_player": state["start_player"],
            "player_count": len(state["turn_order"]),
            "materials": [
                {
                    "id": item["id"],
                    "name_en": item["name_en"],
                    "name_zh": item["name_zh"],
                    "emoji": item["emoji"],
                    "color": item["color"],
                    "tint": item["tint"],
                }
                for item in MATERIALS
            ],
            "hand_limit": HAND_LIMIT,
            "recycle_threshold": RECYCLE_THRESHOLD,
            "factories": factories,
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "players": players,
            "your_hand": [_card(card_id) for card_id in me["hand"]] if me else [],
            "pending": pending,
            "legal_actions": get_legal_actions(state, viewer_id) if me else [],
            "last_turn": _public_record(state["last_turn"], viewer_id),
            "history": [_public_record(entry, viewer_id) for entry in state["history"]],
            "game_over": state["game_over"],
            "final": state["final"],
            "winner": list(state["winner"]),
            "end_reason": state["end_reason"],
            "confirmed": list(state["confirmed"]),
        })

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]["type"]
        if kind == "deliver":
            action = _bot_deliver(state, bot_id)
        elif kind == "discard":
            action = _bot_discard(state, bot_id)
        else:
            action = {"type": kind}
        return {**action, "delay_ms": BOT_DELAY_MS}

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
