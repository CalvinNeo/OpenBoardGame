"""红楼梦：海棠诗社 (Dream of the Red Chamber: Haitang Poetry Society).

Worker placement, friendship tracks, and a four-round poetry contest for 2-4
players. The rule skeleton follows the publisher overview and the rules
explainer video; the exact card and location numbers are a reconstruction.
See designs/task260.md for what is sourced and what is rebuilt.
"""

import copy
import json
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks

CATALOG: Dict[str, Any] = json.loads(
    (Path(__file__).parent / "assets" / "haitang_poetry_society" / "cards.json").read_text(encoding="utf-8")
)
ROUNDS = int(CATALOG["rounds"])
DISPLAY_SIZE = int(CATALOG["display_size"])
MAID_COST = int(CATALOG["maid_cost"])
INK_PRICE = int(CATALOG["ink_price"])
START_BOOKS = int(CATALOG["start_books"])
POEMS = {card["id"]: card for card in CATALOG["poems"]}
BOOKS = {card["id"]: card for card in CATALOG["books"]}
NEUTRALS = {card["id"]: card for card in CATALOG["neutrals"]}
HEROES = {card["id"]: card for card in CATALOG["heroes"]}
LOCATIONS = {card["id"]: card for card in CATALOG["locations"]}
GRADES = {card["id"]: card for card in CATALOG["grades"]}
CATEGORIES = {card["id"]: card for card in CATALOG["categories"]}
NEUTRAL_ORDER = list(NEUTRALS)
LOCATION_ORDER = list(LOCATIONS)
HERO_ORDER = list(HEROES)
INSP_TYPES = ("nature", "human", "world")
GRADE_RANK = {grade_id: int(card["rank"]) for grade_id, card in GRADES.items()}
GATHER_REWARDS = CATALOG["gather_rewards"]
SETUP_BONUS = CATALOG["setup_bonus"]
MAX_FRIENDSHIP = 5

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"seed": {"type": "integer"}},
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {
            "enum": [
                "setup", "visit", "dispatch", "quick", "end_turn",
                "submit_poem", "pass_poem", "next_round", "confirm_end",
            ]
        },
        "step": {"type": "integer"},
        "hero": {"enum": HERO_ORDER},
        "neutrals": {
            "type": "array", "items": {"enum": NEUTRAL_ORDER},
            "minItems": 2, "maxItems": 2, "uniqueItems": True,
        },
        "neutral": {"enum": NEUTRAL_ORDER},
        "meeple": {"type": "string"},
        "location": {"enum": LOCATION_ORDER},
        "option": {"type": "string"},
        "card": {"type": "string"},
        "target": {"enum": NEUTRAL_ORDER},
        "socialize": {
            "type": "object",
            "properties": {"kind": {"enum": ["neutral", "hero"]}, "id": {"type": "string"}},
            "required": ["kind", "id"],
            "additionalProperties": False,
        },
        "quick": {"enum": ["buy_ink", "trade_insp", "sell_book", "play_book", "compose"]},
        "resource": {"enum": list(INSP_TYPES)},
        "book": {"type": "string"},
        "poem": {"type": "string"},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


# --------------------------------------------------------------------- helpers


def _player_name(state: Dict, player_id: str) -> str:
    for meta in state["player_meta"]:
        if meta["player_id"] == player_id:
            return str(meta["name"])
    return player_id


def _log(state: Dict, text: str) -> None:
    state["log"].append(text)
    if len(state["log"]) > 60:
        del state["log"][:-60]


def _round_order(state: Dict) -> List[str]:
    order = state["turn_order"]
    seat = state["start_seat"] % len(order)
    return order[seat:] + order[:seat]


def _build_poem_deck(rng: random.Random) -> List[str]:
    normal = [poem_id for poem_id, card in POEMS.items() if card["grade"] != "xian"]
    deck = normal + [poem_id for poem_id in normal if POEMS[poem_id]["grade"] == "dai"]
    rng.shuffle(deck)
    return deck


def _build_book_deck(rng: random.Random) -> List[str]:
    deck = list(BOOKS) * 2
    rng.shuffle(deck)
    return deck


def _build_themes(rng: random.Random) -> List[Dict[str, Optional[str]]]:
    categories = [card["id"] for card in CATALOG["categories"]]
    rng.shuffle(categories)
    return [{"category": category} for category in categories] + [{"category": None}]


def _draw_book(state: Dict, player_id: str) -> None:
    if state["book_deck"]:
        state["players"][player_id]["books"].append(state["book_deck"].pop())


def _draw_poem(state: Dict, player_id: str) -> None:
    if state["poem_deck"]:
        state["players"][player_id]["poems"].append(state["poem_deck"].pop())


def _refill_display(state: Dict) -> None:
    while len(state["display"]) < DISPLAY_SIZE and state["poem_deck"]:
        state["display"].append(state["poem_deck"].pop())


def _grant(state: Dict, player_id: str, reward: Dict[str, Any]) -> None:
    player = state["players"][player_id]
    player["coins"] += int(reward.get("coins", 0))
    player["ink"] += int(reward.get("ink", 0))
    for kind in INSP_TYPES:
        player["insp"][kind] += int(reward.get(kind, 0))
    player["score"] += int(reward.get("points", 0))
    for _ in range(int(reward.get("draw_book", 0))):
        _draw_book(state, player_id)
    for _ in range(int(reward.get("draw_poem", 0))):
        _draw_poem(state, player_id)


def _can_gain_friendship(state: Dict, player_id: str, neutral: str) -> bool:
    level = state["players"][player_id]["friendship"][neutral]
    if level >= MAX_FRIENDSHIP:
        return False
    owner = state["level5"].get(neutral)
    return not (level == MAX_FRIENDSHIP - 1 and owner not in (None, player_id))


def _gain_friendship(state: Dict, player_id: str, neutral: str) -> int:
    if not _can_gain_friendship(state, player_id, neutral):
        return 0
    player = state["players"][player_id]
    player["friendship"][neutral] += 1
    if player["friendship"][neutral] == MAX_FRIENDSHIP:
        state["level5"][neutral] = player_id
        _log(state, f"{_player_name(state, player_id)} 与 {NEUTRALS[neutral]['name']} 的交情达到 5 级，独占终局计分。")
    return 1


def _hero_ability(player: Dict) -> Dict[str, Any]:
    hero = player.get("hero")
    return HEROES[hero]["ability"] if hero else {"id": None, "amount": 0}


def _book_discount(player: Dict, kind: str) -> int:
    return sum(
        int(BOOKS[book_id]["effect"].get("amount", 0))
        for book_id in player["played_books"]
        if BOOKS[book_id]["kind"] == kind
    )


def _poem_cost(state: Dict, player_id: str, poem: Dict[str, Any]) -> Dict[str, int]:
    player = state["players"][player_id]
    discount = _book_discount(player, "compose_discount")
    ability = _hero_ability(player)
    if ability["id"] == "compose_ink_discount":
        discount += int(ability["amount"])
    cost = {kind: int(poem["cost"].get(kind, 0)) for kind in INSP_TYPES}
    cost["ink"] = max(0, int(poem["cost"].get("ink", 0)) - discount)
    return cost


def _poem_take_cost(state: Dict, player_id: str, poem: Dict[str, Any]) -> int:
    player = state["players"][player_id]
    discount = _book_discount(player, "poetry_discount")
    ability = _hero_ability(player)
    if ability["id"] == "poetry_coin_discount":
        discount += int(ability["amount"])
    return max(0, int(poem["coin"]) - discount)


def _ink_price(player: Dict) -> int:
    ability = _hero_ability(player)
    return int(ability["amount"]) if ability["id"] == "cheap_ink" else INK_PRICE


def _condition_met(player: Dict, condition: Optional[Dict[str, Any]]) -> bool:
    if not condition:
        return False
    kind = condition["type"]
    if kind == "friend3":
        return any(level >= 3 for level in player["friendship"].values())
    if kind == "poems2":
        return len(player["album"]) >= 2
    if kind == "poems3":
        return len(player["album"]) >= 3
    return False


def _book_cost(player: Dict, book: Dict[str, Any]) -> int:
    return 0 if _condition_met(player, book.get("condition")) else int(book["ink"])


def _on_theme(state: Dict, poem: Dict[str, Any]) -> bool:
    category = state["theme"]["category"]
    return category is None or poem["category"] == category


def _can_compose(state: Dict, player_id: str, poem_id: Optional[str]) -> bool:
    if state["stage"] != "dispatch" or not poem_id or poem_id not in POEMS:
        return False
    player = state["players"][player_id]
    if player["turn"]["composed"]:
        return False
    if poem_id in state["xian"]:
        if player["composed_xian"]:
            return False
    elif poem_id not in player["poems"]:
        return False
    cost = _poem_cost(state, player_id, POEMS[poem_id])
    return player["ink"] >= cost["ink"] and all(player["insp"][kind] >= cost[kind] for kind in INSP_TYPES)


def _compose(state: Dict, player_id: str, poem_id: str) -> None:
    player = state["players"][player_id]
    poem = POEMS[poem_id]
    cost = _poem_cost(state, player_id, poem)
    player["ink"] -= cost["ink"]
    for kind in INSP_TYPES:
        player["insp"][kind] -= cost[kind]
    if poem_id in state["xian"]:
        state["xian"].remove(poem_id)
        player["composed_xian"] = True
    else:
        player["poems"].remove(poem_id)
    player["album"].append({"id": poem_id, "submitted": False})
    player["score"] += int(poem["points"])
    _grant(state, player_id, poem["reward"])
    player["turn"]["composed"] = True
    _log(state, f"{_player_name(state, player_id)} 完成诗词《{poem['name']}》（{GRADES[poem['grade']]['name']}品，{poem['points']} 分）。")


def _meeple_kind(meeple: str) -> str:
    if meeple.startswith("neutral:"):
        return "neutral"
    return meeple.split(":", 1)[0]


def _free_slot(state: Dict, location: str) -> int:
    for index, occupant in enumerate(state["locations"][location]):
        if occupant is None:
            return index
    return -1


def _greet_targets(state: Dict, player_id: str) -> List[str]:
    player = state["players"][player_id]
    levels = {
        neutral: player["friendship"][neutral]
        for neutral in NEUTRAL_ORDER
        if _can_gain_friendship(state, player_id, neutral)
    }
    if not levels:
        return []
    lowest = min(levels.values())
    return [neutral for neutral, level in levels.items() if level == lowest]


def _socialize_options(state: Dict, player_id: str, location: str, meeple: str) -> Dict[str, List[str]]:
    kind = _meeple_kind(meeple)
    if kind == "neutral":
        return {"neutral": [], "hero": []}
    neutrals = [neutral for neutral, place in state["wandering"].items() if place == location]
    if kind == "maid":
        return {"neutral": neutrals, "hero": []}
    heroes = [
        occupant["player_id"]
        for occupant in state["locations"][location]
        if occupant and occupant["meeple"] == "hero" and occupant["player_id"] != player_id
    ]
    return {"neutral": neutrals, "hero": heroes}


def _socialize_error(state: Dict, player_id: str, location: str, meeple: str, socialize: Optional[Dict[str, str]]) -> Optional[str]:
    if socialize is None:
        return None
    kind = _meeple_kind(meeple)
    if kind == "neutral":
        return "中立角色立牌不能交游"
    if socialize["kind"] == "neutral":
        if state["wandering"].get(socialize["id"]) != location:
            return "只能和本区域闲逛的中立角色交游"
        return None
    target = socialize["id"]
    if kind != "hero":
        return "只有主角可以和其他玩家的主角交游"
    if target == player_id or target not in state["players"]:
        return "请选择另一位玩家的主角"
    if not any(
        occupant and occupant["meeple"] == "hero" and occupant["player_id"] == target
        for occupant in state["locations"][location]
    ):
        return "对方主角不在这个区域"
    return None


def _location_options(state: Dict, player_id: str, location: str) -> List[Dict[str, Any]]:
    player = state["players"][player_id]
    options: List[Dict[str, Any]] = []
    for option in LOCATIONS[location]["options"]:
        entry: Dict[str, Any] = {"option": option, "enabled": True}
        if location == "poetry":
            cards = []
            for poem_id in state["display"]:
                cost = _poem_take_cost(state, player_id, POEMS[poem_id])
                cards.append({"id": poem_id, "coin": cost, "enabled": player["coins"] >= cost})
            entry["cards"] = cards
            entry["enabled"] = any(card["enabled"] for card in cards)
        elif location == "rongguo" and option == "greet":
            entry["targets"] = _greet_targets(state, player_id)
            entry["enabled"] = bool(entry["targets"])
        elif location == "rongguo" and option == "maid":
            entry["enabled"] = (
                state["round"] >= 2 and not player["maid_unlocked"] and player["coins"] >= MAID_COST
            )
        elif location == "street" and option == "inspire":
            entry["enabled"] = player["coins"] >= 2
        elif location == "street" and option == "single":
            entry["enabled"] = player["coins"] >= 1
        elif location == "street" and option == "ink":
            entry["enabled"] = player["ink"] >= 1
        options.append(entry)
    return options


def _location_error(state: Dict, player_id: str, location: str, action: Dict[str, Any]) -> Optional[str]:
    player = state["players"][player_id]
    option = action.get("option")
    if option not in LOCATIONS[location]["options"]:
        return "这个地点没有该行动"
    if location == "poetry":
        poem_id = action.get("card")
        if poem_id not in state["display"]:
            return "请选择展示区里的一张诗词卡"
        if player["coins"] < _poem_take_cost(state, player_id, POEMS[poem_id]):
            return "铜钱不够"
    elif location == "rongguo" and option == "greet":
        targets = _greet_targets(state, player_id)
        if not targets:
            return "没有可以提升交情的中立角色"
        if action.get("target") not in targets:
            return "只能选择自己交情最低的中立角色"
    elif location == "rongguo" and option == "maid":
        if state["round"] < 2:
            return "第 2 轮起才能添置丫鬟"
        if player["maid_unlocked"]:
            return "已经有两个丫鬟了"
        if player["coins"] < MAID_COST:
            return "铜钱不够"
    elif location == "street":
        needed = {"inspire": 2, "single": 1}.get(option)
        if needed is not None and player["coins"] < needed:
            return "铜钱不够"
        if option == "ink" and player["ink"] < 1:
            return "笔墨不够"
    return None


def _apply_location(state: Dict, player_id: str, location: str, action: Dict[str, Any]) -> None:
    player = state["players"][player_id]
    option = action["option"]
    if location == "poetry":
        poem_id = action["card"]
        player["coins"] -= _poem_take_cost(state, player_id, POEMS[poem_id])
        state["display"].remove(poem_id)
        player["poems"].append(poem_id)
        _refill_display(state)
    elif location == "rongguo":
        if option == "stipend":
            player["coins"] += 3
        elif option == "greet":
            player["coins"] += 1
            _gain_friendship(state, player_id, action["target"])
        else:
            player["coins"] -= MAID_COST
            player["maid_unlocked"] = True
            player["maids"] = 2
            if "maid:1" not in player["meeples"] and "maid:1" not in player["dispatched"]:
                player["meeples"].append("maid:1")
    elif location == "garden":
        player["insp"]["nature"] += 2 if option == "inspire" else 1
        if option == "ink":
            player["ink"] += 1
    elif location == "ningguo":
        player["insp"]["human"] += 2 if option == "inspire" else 1
        if option == "coin":
            player["coins"] += 1
    elif location == "street":
        if option == "inspire":
            player["coins"] -= 2
            player["insp"]["world"] += 2
        elif option == "single":
            player["coins"] -= 1
            player["insp"]["world"] += 1
        else:
            player["ink"] -= 1
            player["insp"]["world"] += 2


def _apply_socialize(state: Dict, player_id: str, meeple: str, socialize: Optional[Dict[str, str]]) -> None:
    if socialize is None:
        return
    player = state["players"][player_id]
    if socialize["kind"] == "neutral":
        neutral = socialize["id"]
        level = player["friendship"][neutral]
        tier = 1 if level <= 2 else 2 if level <= 4 else 3
        _grant(state, player_id, NEUTRALS[neutral]["ladder"][str(tier)])
        if _meeple_kind(meeple) == "hero":
            _grant(state, player_id, HEROES[player["hero"]]["share"])
        return
    share = HEROES[player["hero"]]["share"]
    _grant(state, player_id, share)
    _grant(state, socialize["id"], share)
    bonus = state["round"] - 1
    player["score"] += bonus
    _log(state, f"{_player_name(state, player_id)} 的主角与 {_player_name(state, socialize['id'])} 的主角交游，主动方得 {bonus} 分。")


def _dispatch_error(state: Dict, player_id: str, action: Dict[str, Any]) -> Optional[str]:
    if state["stage"] != "dispatch" or state["current"] != player_id:
        return "还没轮到你派遣"
    player = state["players"][player_id]
    if player["turn"]["dispatched"]:
        return "这个回合已经派遣过了"
    meeple = action.get("meeple", "")
    if meeple not in player["meeples"] or meeple in player["dispatched"]:
        return "请选择一个还没派遣的棋子"
    pending_neutral = any(
        item.startswith("neutral:") and item not in player["dispatched"] for item in player["meeples"]
    )
    if pending_neutral and not meeple.startswith("neutral:"):
        return "必须先派遣拜访到的中立角色"
    location = action.get("location", "")
    if location not in LOCATIONS:
        return "请选择一个地点"
    if _free_slot(state, location) < 0:
        return "这个地点已经满了"
    error = _socialize_error(state, player_id, location, meeple, action.get("socialize"))
    if error:
        return error
    return _location_error(state, player_id, location, action)


def _apply_dispatch(state: Dict, player_id: str, action: Dict[str, Any]) -> None:
    player = state["players"][player_id]
    meeple = action["meeple"]
    location = action["location"]
    player["dispatched"].append(meeple)
    state["locations"][location][_free_slot(state, location)] = {"player_id": player_id, "meeple": meeple}
    _apply_socialize(state, player_id, meeple, action.get("socialize"))
    _apply_location(state, player_id, location, action)
    player["turn"]["dispatched"] = True
    _log(state, f"{_player_name(state, player_id)} 派遣 {_meeple_label(meeple)} 前往 {LOCATIONS[location]['name']}。")


def _meeple_label(meeple: str) -> str:
    if meeple.startswith("neutral:"):
        return NEUTRALS[meeple.split(":", 1)[1]]["name"]
    if meeple == "hero":
        return "主角"
    return "丫鬟"


def _quick_error(state: Dict, player_id: str, action: Dict[str, Any]) -> Optional[str]:
    if state["stage"] != "dispatch" or state["current"] != player_id:
        return "只有在自己的回合里才能执行快速行动"
    player = state["players"][player_id]
    quick = action.get("quick")
    if quick == "buy_ink":
        return None if player["coins"] >= _ink_price(player) else "铜钱不够"
    if quick == "trade_insp":
        if action.get("resource") not in INSP_TYPES:
            return "请选择一种灵感"
        return None if player["ink"] >= 1 else "笔墨不够"
    if quick == "sell_book":
        return None if action.get("book") in player["books"] else "手里没有这本书"
    if quick == "play_book":
        book_id = action.get("book")
        if book_id not in player["books"]:
            return "手里没有这本书"
        return None if player["ink"] >= _book_cost(player, BOOKS[book_id]) else "笔墨不够"
    if quick == "compose":
        return None if _can_compose(state, player_id, action.get("poem")) else "现在不能完成这首诗"
    return "未知的快速行动"


def _apply_quick(state: Dict, player_id: str, action: Dict[str, Any]) -> None:
    player = state["players"][player_id]
    quick = action["quick"]
    if quick == "buy_ink":
        player["coins"] -= _ink_price(player)
        player["ink"] += 1
    elif quick == "trade_insp":
        player["ink"] -= 1
        player["insp"][action["resource"]] += 1
    elif quick == "sell_book":
        player["books"].remove(action["book"])
        player["coins"] += 1
        _log(state, f"{_player_name(state, player_id)} 卖掉一本书籍卡，换得 1 铜钱。")
    elif quick == "play_book":
        book_id = action["book"]
        player["ink"] -= _book_cost(player, BOOKS[book_id])
        player["books"].remove(book_id)
        player["played_books"].append(book_id)
        if BOOKS[book_id]["kind"] == "instant":
            _grant(state, player_id, BOOKS[book_id]["effect"])
        _log(state, f"{_player_name(state, player_id)} 打出书籍卡《{BOOKS[book_id]['name']}》。")
    else:
        _compose(state, player_id, action["poem"])


# ------------------------------------------------------------- phase machinery


def _start_round(state: Dict) -> None:
    count = len(state["turn_order"])
    state["locations"] = {
        location: [None] * int(LOCATIONS[location]["slots"][str(count)]) for location in LOCATION_ORDER
    }
    state["wandering"] = {}
    state["visited"] = {}
    state["submissions"] = {}
    state["gather_result"] = None
    state["ready"] = []
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        player["meeples"] = ["hero", "maid:0"] + (["maid:1"] if player["maid_unlocked"] else [])
        player["dispatched"] = []
        player["done"] = False
        player["turn"] = {"dispatched": False, "composed": False}
    state["theme"] = state["themes"][state["round"] - 1]
    _log(state, f"第 {state['round']} 轮开始：准备阶段，每人抽 1 张书籍卡。")
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        _draw_book(state, player_id)
        ability = _hero_ability(player)
        if ability["id"] == "prepare_coin":
            player["coins"] += int(ability["amount"])
        for neutral in NEUTRAL_ORDER:
            if player["friendship"][neutral] >= 3:
                _grant(state, player_id, NEUTRALS[neutral]["gift"])
        for book_id in player["played_books"]:
            if BOOKS[book_id]["kind"] == "prepare":
                _grant(state, player_id, BOOKS[book_id]["effect"])
    order = _round_order(state)
    state["stage"] = "visit"
    state["queue"] = list(order)
    state["current"] = order[0]


def _apply_setup(state: Dict, player_id: str, action: Dict[str, Any]) -> Optional[str]:
    if state["stage"] != "setup" or state["current"] != player_id:
        return "还没轮到你"
    hero = action.get("hero")
    if hero not in HEROES or hero in state["taken_heroes"]:
        return "请选择一位还没有人被选的主角"
    neutrals = action.get("neutrals") or []
    if len(neutrals) != 2 or neutrals[0] == neutrals[1] or any(n not in NEUTRALS for n in neutrals):
        return "请选择两位不同的中立角色"
    player = state["players"][player_id]
    player["hero"] = hero
    state["taken_heroes"].append(hero)
    _grant(state, player_id, HEROES[hero]["start"])
    for neutral in neutrals:
        _gain_friendship(state, player_id, neutral)
    _log(state, f"{_player_name(state, player_id)} 选择主角 {HEROES[hero]['name']}。")
    state["queue"].pop(0)
    if state["queue"]:
        state["current"] = state["queue"][0]
    else:
        _start_round(state)
    return None


def _apply_visit(state: Dict, player_id: str, action: Dict[str, Any]) -> Optional[str]:
    if state["stage"] != "visit" or state["current"] != player_id:
        return "还没轮到你拜访"
    neutral = action.get("neutral")
    if neutral not in NEUTRALS or neutral in state["visited"]:
        return "请选择一位本轮还没被拜访的中立角色"
    player = state["players"][player_id]
    state["visited"][neutral] = player_id
    player["meeples"].insert(0, f"neutral:{neutral}")
    _gain_friendship(state, player_id, neutral)
    _grant(state, player_id, NEUTRALS[neutral]["visit"])
    _log(state, f"{_player_name(state, player_id)} 拜访 {NEUTRALS[neutral]['name']}，交情 +1。")
    state["queue"].pop(0)
    if state["queue"]:
        state["current"] = state["queue"][0]
        return None
    for index, neutral_id in enumerate(NEUTRAL_ORDER):
        if neutral_id not in state["visited"]:
            state["wandering"][neutral_id] = LOCATION_ORDER[(index + state["round"] - 1) % len(LOCATION_ORDER)]
    order = _round_order(state)
    state["stage"] = "dispatch"
    state["current"] = order[0]
    for member in order:
        state["players"][member]["turn"] = {"dispatched": False, "composed": False}
    return None


def _advance_dispatch(state: Dict, player_id: str) -> None:
    order = _round_order(state)
    player = state["players"][player_id]
    player["turn"] = {"dispatched": False, "composed": False}
    remaining = [item for item in player["meeples"] if item not in player["dispatched"]]
    if not remaining or not _has_legal_dispatch(state, player_id):
        player["done"] = True
    index = order.index(player_id)
    for offset in range(1, len(order) + 1):
        candidate = order[(index + offset) % len(order)]
        if not state["players"][candidate]["done"]:
            state["current"] = candidate
            return
    state["stage"] = "gather"
    state["queue"] = list(order)
    state["current"] = order[0]


def _end_turn_error(state: Dict, player_id: str) -> Optional[str]:
    if state["stage"] != "dispatch" or state["current"] != player_id:
        return "还没轮到你"
    if not _can_end_turn(state, player_id):
        return "这个回合还没有派遣棋子"
    return None


def _apply_gather_choice(state: Dict, player_id: str, action: Dict[str, Any]) -> Optional[str]:
    if state["stage"] != "gather" or state["current"] != player_id:
        return "还没轮到你提交诗词"
    if action["type"] == "submit_poem":
        poem_id = action.get("poem")
        player = state["players"][player_id]
        if poem_id not in POEMS or POEMS[poem_id]["grade"] == "xian":
            return "仙品诗词不能参加诗会"
        if not any(entry["id"] == poem_id and not entry["submitted"] for entry in player["album"]):
            return "请选择一首已经完成且没提交过的诗词"
        for entry in player["album"]:
            if entry["id"] == poem_id:
                entry["submitted"] = True
        state["submissions"][player_id] = poem_id
        _log(state, f"{_player_name(state, player_id)} 向诗会提交《{POEMS[poem_id]['name']}》。")
    else:
        _log(state, f"{_player_name(state, player_id)} 本轮不提交诗词。")
    state["queue"].pop(0)
    if state["queue"]:
        state["current"] = state["queue"][0]
        return None
    _resolve_gather(state)
    return None


def _resolve_gather(state: Dict) -> None:
    order = _round_order(state)
    entries = []
    for seat, player_id in enumerate(order):
        poem_id = state["submissions"].get(player_id)
        if not poem_id:
            continue
        poem = POEMS[poem_id]
        entries.append({
            "player_id": player_id,
            "poem": poem_id,
            "on_theme": _on_theme(state, poem),
            "grade_rank": GRADE_RANK[poem["grade"]],
            "points": int(poem["points"]),
            "seat": seat,
        })
    entries.sort(key=lambda item: (0 if item["on_theme"] else 1, -item["grade_rank"], -item["points"], item["seat"]))
    for index, entry in enumerate(entries):
        reward = dict(GATHER_REWARDS[min(index, len(GATHER_REWARDS) - 1)])
        entry["rank"] = index + 1
        entry["reward"] = reward
        _grant(state, entry["player_id"], reward)
    state["gather_result"] = {
        "round": state["round"],
        "theme": dict(state["theme"]),
        "entries": entries,
        "skipped": [player_id for player_id in order if player_id not in state["submissions"]],
    }
    state["round_results"].append(copy.deepcopy(state["gather_result"]))
    for location in LOCATION_ORDER:
        state["locations"][location] = [None] * len(state["locations"][location])
    for player_id in order:
        player = state["players"][player_id]
        player["meeples"] = []
        player["dispatched"] = []
        player["done"] = False
        player["turn"] = {"dispatched": False, "composed": False}
    state["wandering"] = {}
    state["visited"] = {}
    state["submissions"] = {}
    state["stage"] = "round_over"
    state["ready"] = []
    state["current"] = None
    _log(state, f"第 {state['round']} 轮诗会结束。")


def _book_endgame_points(state: Dict, player_id: str, book_id: str) -> int:
    player = state["players"][player_id]
    effect = BOOKS[book_id]["effect"]
    kind = effect["type"]
    points = int(effect["points"])
    if kind == "per_poem":
        return points * len(player["album"])
    if kind == "per_mid_poem":
        return points * sum(1 for entry in player["album"] if GRADE_RANK[POEMS[entry["id"]]["grade"]] >= 2)
    if kind == "per_high_poem":
        return points * sum(1 for entry in player["album"] if GRADE_RANK[POEMS[entry["id"]]["grade"]] >= 3)
    if kind == "per_friend3":
        return points * sum(1 for level in player["friendship"].values() if level >= 3)
    if kind == "per_friend5":
        return points * sum(1 for neutral in NEUTRAL_ORDER if state["level5"].get(neutral) == player_id)
    if kind == "all_inspirations":
        return points if all(player["insp"][kind] >= 1 for kind in INSP_TYPES) else 0
    return 0


def _finalize(state: Dict) -> None:
    scores: Dict[str, Dict[str, Any]] = {}
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        friendship = sum(
            int(NEUTRALS[neutral]["endgame"])
            for neutral in NEUTRAL_ORDER
            if state["level5"].get(neutral) == player_id
        )
        book_points = sum(
            _book_endgame_points(state, player_id, book_id)
            for book_id in player["played_books"]
            if BOOKS[book_id]["kind"] == "endgame"
        )
        resources = player["coins"] + player["ink"] + sum(player["insp"].values())
        resource_points = resources // 5
        total = player["score"] + friendship + book_points + resource_points
        scores[player_id] = {
            "play": player["score"],
            "friendship": friendship,
            "books": book_points,
            "resources": resources,
            "resource_points": resource_points,
            "total": total,
            "poems": len(player["album"]),
            "book_titles": [BOOKS[book_id]["name"] for book_id in player["played_books"] if BOOKS[book_id]["kind"] == "endgame"],
        }
    best = max(entry["total"] for entry in scores.values())
    state["final"] = scores
    state["winners"] = [player_id for player_id in state["turn_order"] if scores[player_id]["total"] == best]
    state["stage"] = "final_review"
    state["ready"] = []
    state["current"] = None
    _log(state, "四轮结束，进入终局计分。")


def _advance_round(state: Dict) -> None:
    if state["round"] >= ROUNDS:
        _finalize(state)
        return
    state["round"] += 1
    state["start_seat"] = (state["start_seat"] + 1) % len(state["turn_order"])
    _start_round(state)


def _confirm(state: Dict, player_id: str, kind: str) -> Optional[str]:
    if state["stage"] != ("round_over" if kind == "next_round" else "final_review"):
        return "现在不能确认"
    if player_id not in state["ready"]:
        state["ready"].append(player_id)
    if len(state["ready"]) < len(state["turn_order"]):
        return None
    if kind == "confirm_end":
        state["stage"] = "game_over"
        state["game_over"] = True
        return None
    _advance_round(state)
    return None


def _dispatch_menu(state: Dict, player_id: str) -> Optional[Dict[str, Any]]:
    if state["stage"] != "dispatch" or state["current"] != player_id:
        return None
    player = state["players"][player_id]
    if player["turn"]["dispatched"]:
        return None
    meeples = [item for item in player["meeples"] if item not in player["dispatched"]]
    pending_neutral = [item for item in meeples if item.startswith("neutral:")]
    usable = pending_neutral or meeples
    locations = {}
    for location in LOCATION_ORDER:
        locations[location] = {
            "free": _free_slot(state, location) >= 0,
            "options": _location_options(state, player_id, location),
            "socialize": {meeple: _socialize_options(state, player_id, location, meeple) for meeple in usable},
        }
    return {
        "meeples": meeples,
        "usable": usable,
        "locations": locations,
        "any_action": any(
            info["free"] and any(option["enabled"] for option in info["options"])
            for info in locations.values()
        ),
    }


def _has_legal_dispatch(state: Dict, player_id: str) -> bool:
    """True when the player can still send at least one meeple somewhere."""
    menu = _dispatch_menu(state, player_id)
    return bool(menu and menu["any_action"])


def _can_end_turn(state: Dict, player_id: str) -> bool:
    if state["stage"] != "dispatch" or state["current"] != player_id:
        return False
    player = state["players"][player_id]
    remaining = [item for item in player["meeples"] if item not in player["dispatched"]]
    if not remaining or player["turn"]["dispatched"]:
        return True
    # Safety valve: if every location is full or unaffordable, do not trap the turn.
    return not _has_legal_dispatch(state, player_id)


def _quick_menu(state: Dict, player_id: str) -> Optional[Dict[str, Any]]:
    if state["stage"] != "dispatch" or state["current"] != player_id:
        return None
    player = state["players"][player_id]
    price = _ink_price(player)
    compose = [
        {"id": poem_id, "from": "hand", "enabled": _can_compose(state, player_id, poem_id)}
        for poem_id in player["poems"]
    ] + [
        {"id": poem_id, "from": "xian", "enabled": _can_compose(state, player_id, poem_id)}
        for poem_id in state["xian"]
        if not player["composed_xian"]
    ]
    books = [
        {"id": book_id, "cost": _book_cost(player, BOOKS[book_id]), "enabled": player["ink"] >= _book_cost(player, BOOKS[book_id])}
        for book_id in player["books"]
    ]
    return {
        "ink_price": price,
        "can_buy_ink": player["coins"] >= price,
        "can_trade": player["ink"] >= 1,
        "composed": bool(player["turn"]["composed"]),
        "compose": compose,
        "books": books,
        "costs": {
            poem_id: _poem_cost(state, player_id, POEMS[poem_id])
            for poem_id in list(player["poems"]) + state["xian"]
        },
    }


# -------------------------------------------------------------------- the game


class HaitangPoetrySocietyGame:
    game_id = "haitang_poetry_society"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
        bot_delay_ms=350,
    )
    min_players = 2
    max_players = 4
    supported_player_counts = (2, 3, 4)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 4:
            raise ValueError("Haitang Poetry Society needs 2-4 players and a valid configuration")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        rng = random.Random(config.get("seed"))
        order = [player["player_id"] for player in players]
        book_deck = _build_book_deck(rng)
        poem_deck = _build_poem_deck(rng)
        state: Dict[str, Any] = {
            "game_id": HaitangPoetrySocietyGame.game_id,
            "config": copy.deepcopy(config),
            "player_meta": copy.deepcopy(players),
            "turn_order": order,
            "players": {},
            "round": 1,
            "stage": "setup",
            "queue": list(order),
            "current": order[0],
            "step": 0,
            "start_seat": 0,
            "themes": _build_themes(rng),
            "theme": None,
            "taken_heroes": [],
            "poem_deck": poem_deck,
            "book_deck": book_deck,
            "display": [poem_deck.pop() for _ in range(DISPLAY_SIZE)],
            "xian": [poem_id for poem_id, card in POEMS.items() if card["grade"] == "xian"],
            "locations": {},
            "wandering": {},
            "visited": {},
            "level5": {},
            "submissions": {},
            "gather_result": None,
            "round_results": [],
            "final": None,
            "ready": [],
            "winners": [],
            "game_over": False,
            "log": [],
        }
        for index, player_id in enumerate(order):
            bonus = SETUP_BONUS[index]
            state["players"][player_id] = {
                "hero": None,
                "coins": int(bonus.get("coins", 0)),
                "ink": int(bonus.get("ink", 0)),
                "insp": {kind: 0 for kind in INSP_TYPES},
                "books": [book_deck.pop() for _ in range(START_BOOKS)],
                "poems": [],
                "album": [],
                "played_books": [],
                "friendship": {neutral: 0 for neutral in NEUTRAL_ORDER},
                "maid_unlocked": False,
                "maids": 1,
                "score": 0,
                "composed_xian": False,
                "meeples": [],
                "dispatched": [],
                "turn": {"dispatched": False, "composed": False},
                "done": False,
            }
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        stage = state["stage"]
        if stage in ("setup", "visit"):
            return [stage] if state["current"] == player_id else []
        if stage == "dispatch":
            return ["dispatch", "quick", "end_turn"] if state["current"] == player_id else []
        if stage == "gather":
            return ["submit_poem", "pass_poem"] if state["current"] == player_id else []
        if stage == "round_over":
            return [] if player_id in state["ready"] else ["next_round"]
        if stage == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if action["step"] != state["step"]:
            return [], "This decision is no longer available"
        kind = action["type"]
        if kind not in HaitangPoetrySocietyGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        candidate = copy.deepcopy(state)
        if kind == "setup":
            error = _apply_setup(candidate, player_id, action)
        elif kind == "visit":
            error = _apply_visit(candidate, player_id, action)
        elif kind == "dispatch":
            error = _dispatch_error(candidate, player_id, action)
            if error is None:
                _apply_dispatch(candidate, player_id, action)
        elif kind == "quick":
            error = _quick_error(candidate, player_id, action)
            if error is None:
                _apply_quick(candidate, player_id, action)
        elif kind == "end_turn":
            error = _end_turn_error(candidate, player_id)
            if error is None:
                _advance_dispatch(candidate, player_id)
        elif kind in ("submit_poem", "pass_poem"):
            error = _apply_gather_choice(candidate, player_id, action)
        else:
            error = _confirm(candidate, player_id, kind)
        if error:
            return [], error
        candidate["step"] += 1
        state.clear()
        state.update(candidate)
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        players = []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            mine = player_id == viewer_id
            players.append({
                **copy.deepcopy(meta),
                "hero": player["hero"],
                "coins": player["coins"],
                "ink": player["ink"],
                "insp": dict(player["insp"]),
                "friendship": dict(player["friendship"]),
                "maid_unlocked": player["maid_unlocked"],
                "maids": 2 if player["maid_unlocked"] else 1,
                "score": player["score"],
                "album": copy.deepcopy(player["album"]),
                "played_books": list(player["played_books"]),
                "composed_xian": player["composed_xian"],
                "books": list(player["books"]) if mine else [],
                "poems": list(player["poems"]) if mine else [],
                "books_count": len(player["books"]),
                "poems_count": len(player["poems"]),
                "meeples": list(player["meeples"]),
                "dispatched": list(player["dispatched"]),
                "turn": dict(player["turn"]),
                "done": player["done"],
                "ready": player_id in state["ready"],
                "submitted": state["submissions"].get(player_id),
            })
        viewer = state["players"].get(viewer_id)
        take_costs = {}
        if viewer:
            take_costs = {poem_id: _poem_take_cost(state, viewer_id, POEMS[poem_id]) for poem_id in state["display"]}
        return {
            "game_id": HaitangPoetrySocietyGame.game_id,
            "you": viewer_id,
            "round": state["round"],
            "rounds": ROUNDS,
            "stage": state["stage"],
            "step": state["step"],
            "current": state["current"],
            "current_name": _player_name(state, state["current"]) if state["current"] else None,
            "theme": copy.deepcopy(state["theme"]),
            "themes": copy.deepcopy(state["themes"]),
            "turn_order": list(state["turn_order"]),
            "round_order": _round_order(state),
            "players": players,
            "locations": copy.deepcopy(state["locations"]),
            "wandering": dict(state["wandering"]),
            "visited": dict(state["visited"]),
            "level5": dict(state["level5"]),
            "taken_heroes": list(state["taken_heroes"]),
            "display": list(state["display"]),
            "xian": list(state["xian"]),
            "poem_deck_count": len(state["poem_deck"]),
            "book_deck_count": len(state["book_deck"]),
            "take_costs": take_costs,
            "gather_result": copy.deepcopy(state["gather_result"]),
            "round_results": copy.deepcopy(state["round_results"]),
            "final": copy.deepcopy(state["final"]),
            "winners": list(state["winners"]),
            "ready": list(state["ready"]),
            "game_over": state["game_over"],
            "legal_actions": HaitangPoetrySocietyGame.get_legal_actions(state, viewer_id),
            "can_end_turn": _can_end_turn(state, viewer_id),
            "dispatch": _dispatch_menu(state, viewer_id),
            "quick": _quick_menu(state, viewer_id),
            "log": list(state["log"]),
            "catalog": CATALOG,
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = HaitangPoetrySocietyGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        action = _bot_action(state, bot_id, legal)
        action["step"] = state["step"]
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)


# ------------------------------------------------------------------------- bot


def _need(state: Dict, player_id: str, kind: str) -> float:
    poems = [POEMS[poem_id] for poem_id in state["players"][player_id]["poems"]]
    if not poems:
        return 0.5
    return min(2.0, float(max(poem["cost"].get(kind, 0) for poem in poems)))


def _reward_value(state: Dict, player_id: str, reward: Dict[str, Any]) -> float:
    value = float(reward.get("coins", 0)) * 1.0
    value += float(reward.get("ink", 0)) * 1.4
    for kind in INSP_TYPES:
        value += float(reward.get(kind, 0)) * (0.8 + 0.6 * _need(state, player_id, kind))
    value += float(reward.get("points", 0)) * 2.6
    value += float(reward.get("draw_book", 0)) * 1.5
    value += float(reward.get("draw_poem", 0)) * 1.8
    return value


def _poem_value(state: Dict, player_id: str, poem_id: str) -> float:
    poem = POEMS[poem_id]
    value = float(poem["points"]) * 2.6 + float(GRADE_RANK[poem["grade"]]) * 1.5
    if _on_theme(state, poem):
        value += 2.0
    return value + _reward_value(state, player_id, poem["reward"])


def _enumerate_dispatches(state: Dict, player_id: str) -> List[Dict[str, Any]]:
    menu = _dispatch_menu(state, player_id)
    if not menu:
        return []
    actions: List[Dict[str, Any]] = []
    for meeple in menu["usable"]:
        for location, info in menu["locations"].items():
            if not info["free"]:
                continue
            socials: List[Optional[Dict[str, str]]] = [None]
            for neutral in info["socialize"][meeple]["neutral"]:
                socials.append({"kind": "neutral", "id": neutral})
            for other in info["socialize"][meeple]["hero"]:
                socials.append({"kind": "hero", "id": other})
            for option in info["options"]:
                if not option["enabled"]:
                    continue
                if option["option"] == "take":
                    variants = [{"card": card["id"]} for card in option["cards"] if card["enabled"]]
                elif option["option"] == "greet":
                    variants = [{"target": target} for target in option["targets"]]
                else:
                    variants = [{}]
                for variant in variants:
                    for socialize in socials:
                        action = {
                            "type": "dispatch", "meeple": meeple, "location": location,
                            "option": option["option"], **variant,
                        }
                        if socialize is not None:
                            action["socialize"] = socialize
                        actions.append(action)
    return actions


def _score_dispatch(state: Dict, player_id: str, action: Dict[str, Any]) -> float:
    player = state["players"][player_id]
    location = action["location"]
    option = action["option"]
    score = 0.0
    if location == "poetry":
        poem = POEMS[action["card"]]
        score += _poem_value(state, player_id, poem["id"]) - _poem_take_cost(state, player_id, poem) * 1.1
        if _can_compose(state, player_id, poem["id"]):
            score += 2.5
    elif location == "rongguo":
        if option == "stipend":
            score += 3.0 + (0.6 if player["coins"] < 4 else 0.0)
        elif option == "greet":
            neutral = action["target"]
            level = player["friendship"][neutral]
            score += 3.0
            if level + 1 == 3:
                score += 3.5
            if level + 1 == MAX_FRIENDSHIP:
                score += float(NEUTRALS[neutral]["endgame"]) * 1.2
        else:
            score += 5.0 if state["round"] <= 3 else 2.0
    else:
        kind = "nature" if location == "garden" else "human" if location == "ningguo" else "world"
        unit = 0.8 + 0.6 * _need(state, player_id, kind)
        if location == "garden":
            score += 2 * unit if option == "inspire" else unit + 1.4
        elif location == "ningguo":
            score += 2 * unit if option == "inspire" else unit + 1.0
        elif option == "inspire":
            score += 2 * unit - 2.0
        elif option == "single":
            score += unit - 1.0
        else:
            score += 2 * unit - 1.4
    socialize = action.get("socialize")
    if socialize:
        if socialize["kind"] == "neutral":
            neutral = socialize["id"]
            level = player["friendship"][neutral]
            tier = 1 if level <= 2 else 2 if level <= 4 else 3
            score += _reward_value(state, player_id, NEUTRALS[neutral]["ladder"][str(tier)])
            if _meeple_kind(action["meeple"]) == "hero":
                score += _reward_value(state, player_id, HEROES[player["hero"]]["share"])
        else:
            share = _reward_value(state, player_id, HEROES[player["hero"]]["share"])
            score += 2 * share + (state["round"] - 1) * 2.6
    return score


def _bot_compose_candidates(state: Dict, bot_id: str) -> List[str]:
    player = state["players"][bot_id]
    candidates = [poem_id for poem_id in player["poems"] if _can_compose(state, bot_id, poem_id)]
    if not player["composed_xian"]:
        candidates += [poem_id for poem_id in state["xian"] if _can_compose(state, bot_id, poem_id)]
    return candidates


def _bot_missing(state: Dict, bot_id: str, poem_id: str) -> Optional[Dict[str, int]]:
    player = state["players"][bot_id]
    cost = _poem_cost(state, bot_id, POEMS[poem_id])
    missing = {"ink": max(0, cost["ink"] - player["ink"])}
    for kind in INSP_TYPES:
        missing[kind] = max(0, cost[kind] - player["insp"][kind])
    return missing if sum(missing.values()) == 1 else None


def _bot_action(state: Dict, bot_id: str, legal: List[str]) -> Dict[str, Any]:
    player = state["players"][bot_id]
    stage = state["stage"]
    if stage == "setup":
        seat = state["turn_order"].index(bot_id)
        free = [hero for hero in HERO_ORDER if hero not in state["taken_heroes"]]
        hero = free[seat % len(free)]
        ranked = sorted(NEUTRAL_ORDER, key=lambda neutral: (-int(NEUTRALS[neutral]["endgame"]), neutral))
        rotated = ranked[seat % len(ranked):] + ranked[:seat % len(ranked)]
        return {"type": "setup", "hero": hero, "neutrals": rotated[:2]}
    if stage == "visit":
        best = None
        best_score = -1e9
        for neutral in NEUTRAL_ORDER:
            if neutral in state["visited"]:
                continue
            level = player["friendship"][neutral]
            score = _reward_value(state, bot_id, NEUTRALS[neutral]["visit"])
            score += float(NEUTRALS[neutral]["endgame"]) * 0.35 * (level / MAX_FRIENDSHIP)
            if _can_gain_friendship(state, bot_id, neutral):
                score += 2.0
                if level + 1 == 3:
                    score += 3.5
                if level + 1 == MAX_FRIENDSHIP:
                    score += float(NEUTRALS[neutral]["endgame"]) * 1.2
            else:
                score -= 1.5
            if score > best_score:
                best_score = score
                best = neutral
        return {"type": "visit", "neutral": best or NEUTRAL_ORDER[0]}
    if stage == "gather":
        available = [
            entry["id"] for entry in player["album"]
            if not entry["submitted"] and POEMS[entry["id"]]["grade"] != "xian"
        ]
        if not available:
            return {"type": "pass_poem"}
        best = max(available, key=lambda poem_id: _poem_value(state, bot_id, poem_id))
        return {"type": "submit_poem", "poem": best}
    if stage in ("round_over", "final_review"):
        return {"type": legal[0]}
    # dispatch stage
    if not player["turn"]["composed"]:
        candidates = _bot_compose_candidates(state, bot_id)
        if candidates:
            best = max(candidates, key=lambda poem_id: _poem_value(state, bot_id, poem_id))
            return {"type": "quick", "quick": "compose", "poem": best}
        if player["poems"]:
            target = max(player["poems"], key=lambda poem_id: _poem_value(state, bot_id, poem_id))
            missing = _bot_missing(state, bot_id, target)
            if missing:
                if missing["ink"] and player["coins"] >= _ink_price(player):
                    return {"type": "quick", "quick": "buy_ink"}
                for kind in INSP_TYPES:
                    if missing[kind] and player["ink"] >= 1:
                        return {"type": "quick", "quick": "trade_insp", "resource": kind}
    for book_id in list(player["books"]):
        cost = _book_cost(player, BOOKS[book_id])
        if cost == 0 or player["ink"] >= cost + 1:
            return {"type": "quick", "quick": "play_book", "book": book_id}
    if not player["turn"]["dispatched"]:
        actions = _enumerate_dispatches(state, bot_id)
        if actions:
            return max(actions, key=lambda item: _score_dispatch(state, bot_id, item))
    return {"type": "end_turn"}
