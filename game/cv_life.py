"""CV: The Game of Life (人生履历), base game for 2-4 players.

Card data lives in game/assets/cv_life/cards.json. The module keeps the whole
game state in plain nested dicts so the room can serialise it directly.
"""

import copy
import json
import random
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator, validators
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/cv_life/cards.json").read_text(encoding="utf-8"))
CARDS = {card["id"]: card for card in CATALOG["cards"]}
GOALS = {goal["id"]: goal for goal in CATALOG["goals"]}
DECK_CARDS = {deck: list(ids) for deck, ids in CATALOG["decks"].items()}
DECK_ORDER = ("early", "middle", "old")
STACKS = ("health", "knowledge", "relationship", "work", "possession")
FLEX_TYPES = ("health", "knowledge", "relationship")
SYMBOLS = ("H", "K", "R", "M", "L", "B", "W")
DIE_FACES = ("H", "K", "R", "M", "L", "B")
WILD_OK = ("H", "K", "R", "M")
BASE_DICE = 4
MAX_DICE = 7
BASE_THROWS = 3
TRACK_SIZE = 5
SET_SCORE = (0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55)
BICYCLE_ID = next(card["id"] for card in CARDS.values() if card.get("starting_player"))
CATALOG_PATH = Path(__file__).parent / "assets/cv_life/cards.json"
_CATALOG_MTIME = CATALOG_PATH.stat().st_mtime


def _refresh_catalog() -> None:
    """Reload card data when the file changed, so new games need no server restart."""
    global CATALOG, CARDS, GOALS, DECK_CARDS, BICYCLE_ID, _CATALOG_MTIME
    mtime = CATALOG_PATH.stat().st_mtime
    if mtime == _CATALOG_MTIME:
        return
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    cards = {card["id"]: card for card in catalog["cards"]}
    goals = {goal["id"]: goal for goal in catalog["goals"]}
    decks = {deck: list(ids) for deck, ids in catalog["decks"].items()}
    bicycle = next(card["id"] for card in cards.values() if card.get("starting_player"))
    CATALOG, CARDS, GOALS, DECK_CARDS, BICYCLE_ID, _CATALOG_MTIME = catalog, cards, goals, decks, bicycle, mtime

CONFIG_SCHEMA = {"type": "object", "properties": {}, "additionalProperties": False}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["draft_pick", "roll", "reroll", "end_roll", "play_hand", "buy", "convert",
                          "neighbor_symbol", "end_buy", "discard", "social_take", "social_skip",
                          "next_round", "confirm_end"]},
        "step": {"type": "integer", "minimum": 0},
        "card": {"type": "integer", "enum": list(CARDS)},
        "dice": {"type": "array", "items": {"type": "integer", "minimum": 0, "maximum": MAX_DICE - 1},
                 "uniqueItems": True, "maxItems": MAX_DICE},
        "slot": {"type": "integer", "minimum": 0, "maximum": TRACK_SIZE - 1},
        "luck": {"type": "boolean"},
        "kind": {"enum": list(STACKS)},
        "under": {"type": ["integer", "null"]},
        "from": {"enum": list(SYMBOLS)},
        "to": {"enum": list(SYMBOLS)},
        "count": {"type": "integer", "minimum": 1, "maximum": MAX_DICE},
        "neighbor": {"type": "string", "minLength": 1},
        "symbol": {"enum": list(SYMBOLS)},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
    "allOf": [
        {"if": {"properties": {"type": {"const": action_type}}}, "then": {"required": fields}}
        for action_type, fields in {
            "draft_pick": ["card"], "reroll": ["dice"], "play_hand": ["card"],
            "buy": ["slot"], "convert": ["card", "from", "to", "count"],
            "neighbor_symbol": ["neighbor", "symbol"], "discard": ["kind"], "social_take": ["slot"],
        }.items()
    ],
}
_ACTION_VALIDATOR = validators.extend(
    Draft7Validator,
    type_checker=Draft7Validator.TYPE_CHECKER.redefine("integer", lambda checker, value: type(value) is int),
)(ACTION_SCHEMA)
_CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)

SYMBOL_NAMES = {
    "H": ("健康", "health"), "K": ("知识", "knowledge"), "R": ("关系", "relationship"),
    "M": ("金钱", "money"), "L": ("好运", "good luck"), "B": ("厄运", "bad luck"),
    "W": ("万能", "any"),
}
SYMBOL_EMOJI = {"H": "➕", "K": "💡", "R": "👥", "M": "💵", "L": "😊", "B": "☹️", "W": "🃏"}
STACK_NAMES = {
    "health": ("健康", "Health"), "knowledge": ("知识", "Knowledge"),
    "relationship": ("关系", "Relationship"), "work": ("工作", "Work"),
    "possession": ("财产", "Possession"), "event": ("事件", "Event"),
}


def _sym(symbol: str, lang: str) -> str:
    name = SYMBOL_NAMES[symbol][0 if lang == "zh" else 1]
    return f"{name}({SYMBOL_EMOJI[symbol]})"


def _sym_list(symbols, lang: str) -> str:
    return " ".join(_sym(symbol, lang) for symbol in symbols)


def describe_card(card: Dict, lang: str) -> str:
    """Human readable rules text for one card."""
    zh = lang == "zh"
    parts: List[str] = []
    effect = card.get("effect") or {}
    event = card.get("event") or {}
    if card["types"] == ["event"]:
        if event.get("tokens"):
            parts.append(("打出后提供 " if zh else "Play to add ") + _sym_list(event["tokens"], lang))
        if event.get("dice"):
            parts.append(("本回合多掷 %d 颗骰子" if zh else "Roll %d extra dice this turn") % event["dice"])
        if event.get("discount"):
            parts.append(("本次购买少付 1 个%s" if zh else "Pay one fewer %s this turn")
                         % _sym(event["discount"], lang))
        if event.get("insurance"):
            parts.append("抵消一次不幸，不用弃牌" if zh else "Cancel one misfortune without losing a card")
        if event.get("old_age_only"):
            parts.append("只能在晚年阶段打出（牌轨上已有晚年卡）" if zh else "Only playable in old age (an old age card is on the track)")
    else:
        if effect.get("tokens"):
            parts.append(("生效时每回合提供 " if zh else "While active, adds ") + _sym_list(effect["tokens"], lang))
        if effect.get("dice"):
            parts.append(("每回合多掷 %d 颗骰子" if zh else "Roll %d extra dice each turn") % effect["dice"])
        if effect.get("throws"):
            parts.append(("每回合多一次掷骰机会" if zh else "One extra throw each turn"))
        if effect.get("reroll_badluck"):
            parts.append("每回合可以在一次重掷中重掷厄运骰" if zh else "Once per turn, reroll bad luck dice in one reroll")
        if effect.get("upkeep"):
            parts.append(("生效时每回合必须支付 " if zh else "While active, pay ") + _sym_list(effect["upkeep"], lang)
                         + ("，付不起就失去这张卡" if zh else " each turn or lose this card"))
        if effect.get("discount"):
            symbol = effect["discount"]
            if symbol in STACKS:
                name = STACK_NAMES[symbol][0 if zh else 1]
                parts.append(("购买%s卡时少付 1 个符号" if zh else "Pay one fewer symbol when buying a %s card") % name)
            else:
                parts.append(("购买含%s的卡时少付 1 个符号" if zh else "Pay one fewer symbol for costs that include %s")
                             % _sym(symbol, lang))
        for entry in effect.get("convert", []):
            source = _sym_list(entry["from"], lang) if len(entry["from"]) > 1 else _sym(entry["from"][0], lang)
            target = _sym_list(entry["to"], lang) if len(entry["to"]) > 1 else _sym(entry["to"][0], lang)
            limit = ("每回合一次：" if zh else "Once per turn: ") if entry.get("once") else ""
            parts.append(limit + (("把%s换成%s" if zh else "Turn %s into %s") % (source, target)))
        if effect.get("double"):
            name = STACK_NAMES[effect["double"]][0 if zh else 1]
            parts.append(("生效时终局计分多算 1 张%s卡" if zh else "While active, counts as one extra %s card at scoring") % name)
        if effect.get("neighbor_work"):
            parts.append("每回合可使用相邻玩家生效工作卡上的 1 个符号" if zh else "Each turn use one symbol from a neighbour's active work card")
        if effect.get("no_more_work"):
            parts.append("取得后本局不能再取得工作卡" if zh else "After taking this, you may not take more work cards")
        if card.get("vp"):
            parts.append(("终局 %d 分" if zh else "%d points at the end") % card["vp"])
        if card.get("starting_player"):
            parts.append("持有者翻开此卡并成为起始玩家" if zh else "Its owner reveals it and is the starting player")
    if card.get("condition") == "has_work":
        parts.insert(0, "取得条件：已拥有至少 1 张工作卡" if zh else "Requirement: you already have a work card")
    if card.get("condition") == "no_work":
        parts.insert(0, "取得条件：没有任何工作卡" if zh else "Requirement: you have no work card")
    if not parts:
        parts.append("一次性事件卡，打出后移出游戏" if zh else "One-shot event card, discarded after use")
    return "；".join(parts) if zh else ". ".join(parts) + "."


def describe_goal(goal: Dict, lang: str) -> str:
    zh = lang == "zh"
    kind = goal["kind"]
    text = {
        "collector": ("每张财产卡 1 分" if zh else "1 point per possession card"),
        "jack_of_all_trades": ("生效卡产生的每个符号 1 分" if zh else "1 point per token generated by your active cards"),
        "renaissance_man": ("健康、关系、知识、财产、工作各 1 张为一套，每套 7 分" if zh else "7 points per set of one health, relationship, knowledge, possession and work card"),
        "hard_worker": ("每张工作卡 3 分" if zh else "3 points per work card"),
        "sound_mind": ("每凑齐 1 组知识卡加健康卡 2 分" if zh else "2 points per pair of knowledge and health cards"),
        "activist": ("每凑齐 1 组关系卡加健康卡 2 分" if zh else "2 points per pair of relationship and health cards"),
        "successful_person": ("每凑齐 2 张财产卡加 1 张工作卡 4 分" if zh else "4 points per set of two possession cards and one work card"),
        "life_of_the_party": ("每凑齐 1 组关系卡加知识卡 2 分" if zh else "2 points per pair of relationship and knowledge cards"),
    }[kind]
    return text


def _name(state: Dict, player_id: str) -> str:
    return state["player_meta"][player_id].get("name") or player_id


def _log(state: Dict, text: str) -> None:
    state["log"].append({"round": state["round"], "text": text})


def _card_title(card_id: int) -> str:
    return f"「{CARDS[card_id]['name']['zh']}」"


def _active(player: Dict, kind: str) -> Optional[int]:
    stack = player["stacks"].get(kind)
    return stack[-1] if stack else None


def _active_cards(player: Dict) -> List[int]:
    return [card_id for kind in STACKS for card_id in [_active(player, kind)] if card_id is not None]


def _cv_count(player: Dict) -> int:
    return sum(len(stack) for stack in player["stacks"].values())


def _tokens_for(player: Dict) -> List[Tuple[str, int]]:
    tokens: List[Tuple[str, int]] = []
    for kind in STACKS:
        card_id = _active(player, kind)
        if card_id is None:
            continue
        for symbol in CARDS[card_id]["effect"].get("tokens", []):
            tokens.append((symbol, card_id))
    return tokens


def _token_counts(player: Dict) -> Dict[str, int]:
    counts = Counter(symbol for symbol, _ in _tokens_for(player))
    return {symbol: counts.get(symbol, 0) for symbol in SYMBOLS}


def _dice_count(player: Dict) -> int:
    count = BASE_DICE
    for card_id in _active_cards(player):
        count += CARDS[card_id]["effect"].get("dice", 0)
    return min(count, MAX_DICE)


def _throws_for(player: Dict) -> int:
    throws = BASE_THROWS
    for card_id in _active_cards(player):
        throws += CARDS[card_id]["effect"].get("throws", 0)
    return throws


def _discounts_for(player: Dict, turn: Dict) -> List[str]:
    discounts = [CARDS[card_id]["effect"]["discount"] for card_id in _active_cards(player)
                 if CARDS[card_id]["effect"].get("discount")]
    return discounts + list(turn["discounts"])


def _cost_options(card: Dict, discounts: List[str], kind: Optional[str] = None) -> List[Counter]:
    """Candidate costs after discounts.

    A discount is either a cost symbol or a card type. A type discount waives
    any one symbol, so every way of waiving it is offered and the caller picks
    the first one the pool can pay.
    """
    need = Counter(card["cost"])
    for symbol in discounts:
        if symbol not in STACKS and need[symbol] > 0:
            need[symbol] -= 1
    kinds = [kind] if kind else _kinds_for(card)
    waivers = sum(1 for symbol in discounts if symbol in STACKS and symbol in kinds)
    options = [need]
    for _ in range(min(waivers, sum(need.values()))):
        widened = []
        for option in options:
            for symbol in [key for key in option if option[key] > 0]:
                candidate = Counter(option)
                candidate[symbol] -= 1
                if candidate[symbol] <= 0:
                    del candidate[symbol]
                widened.append(candidate)
        options = widened
    return options


def _best_payment(pool: List[Dict], options: List[Counter]) -> Tuple[Optional[List[int]], Counter]:
    for option in options:
        used = _pay(pool, option)
        if used is not None:
            return used, option
    return None, options[0]


def _pay(pool: List[Dict], need: Counter) -> Optional[List[int]]:
    """Pick pool instances covering `need`; exact symbols first, then wilds."""
    remaining = list(pool)
    used: List[int] = []
    for symbol, count in need.items():
        if count <= 0:
            continue
        exact = [item for item in remaining if item["sym"] == symbol][:count]
        if len(exact) < count and symbol in WILD_OK:
            wilds = [item for item in remaining if item["sym"] == "W"][: count - len(exact)]
            exact = exact + wilds
        if len(exact) < count:
            return None
        used.extend(item["id"] for item in exact)
        remaining = [item for item in remaining if item not in exact]
    return used


def _remove_ids(pool: List[Dict], ids: List[int]) -> None:
    pool[:] = [item for item in pool if item["id"] not in set(ids)]


def _add_symbol(turn: Dict, symbol: str, src: str, card: Optional[int] = None, die: Optional[int] = None) -> Dict:
    instance = {"id": turn["next_id"], "sym": symbol, "src": src, "card": card, "die": die}
    turn["next_id"] += 1
    turn["pool"].append(instance)
    if symbol == "B" and src in ("die", "token"):
        turn["bad_luck"] += 1
    return instance


def _drop_symbol(turn: Dict, instance: Dict) -> None:
    turn["pool"] = [item for item in turn["pool"] if item["id"] != instance["id"]]
    if instance["sym"] == "B" and instance["src"] in ("die", "token"):
        turn["bad_luck"] -= 1


def _take_condition(player: Dict, card: Dict, kind: Optional[str]) -> Optional[str]:
    condition = card.get("condition")
    if condition == "has_work" and not player["stacks"]["work"]:
        return "需要先有工作卡"
    if condition == "no_work" and player["stacks"]["work"]:
        return "已有工作卡，不能取得"
    if kind == "work" and player["no_more_work"]:
        return "已提前退休，不能再取得工作卡"
    return None


def _kinds_for(card: Dict) -> List[str]:
    return [kind for kind in card["types"] if kind in STACKS]


def _public_card(card_id: int) -> Dict:
    card = CARDS[card_id]
    return {
        "id": card_id, "deck": card["deck"], "name": card["name"], "emoji": card.get("emoji", ""),
        "types": card["types"], "cost": card["cost"], "cost_text": card.get("cost_text"),
        "condition": card.get("condition"), "vp": card.get("vp", 0),
        "effect": copy.deepcopy(card.get("effect")), "event": copy.deepcopy(card.get("event")),
        "starting_player": bool(card.get("starting_player")),
        "text_en": describe_card(card, "en"), "text_zh": describe_card(card, "zh"),
    }


def _public_goal(goal_id: int) -> Dict:
    goal = GOALS[goal_id]
    return {"id": goal_id, "name": goal["name"], "kind": goal["kind"],
            "text_en": describe_goal(goal, "en"), "text_zh": describe_goal(goal, "zh")}


def _left_neighbor(state: Dict, player_id: str) -> str:
    order = state["turn_order"]
    return order[(order.index(player_id) + 1) % len(order)]


def _right_neighbor(state: Dict, player_id: str) -> str:
    order = state["turn_order"]
    return order[(order.index(player_id) - 1) % len(order)]


def _record(state: Dict, player_id: str, kind: str, card: Optional[int] = None, note: str = "") -> None:
    state["round_events"].append({"player_id": player_id, "kind": kind, "card": card, "note": note})


# ---------------------------------------------------------------- draft

def _draft_advance(state: Dict) -> None:
    draft = state["draft"]
    for player_id in state["turn_order"]:
        pick = draft["picked"][player_id]
        draft["kept"][player_id].append(pick)
        draft["options"][player_id] = [card for card in draft["options"][player_id] if card != pick]
    draft["picked"] = {}
    if draft["step"] == 1:
        draft["step"] = 2
        passed = {player_id: draft["options"][player_id] for player_id in state["turn_order"]}
        for player_id in state["turn_order"]:
            draft["options"][player_id] = passed[_right_neighbor(state, player_id)]
        return
    hands = {}
    for player_id in state["turn_order"]:
        hands[player_id] = draft["kept"][player_id] + draft["options"][_right_neighbor(state, player_id)]
    start_player = state["turn_order"][0]
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        hand = hands[player_id]
        if BICYCLE_ID in hand:
            hand.remove(BICYCLE_ID)
            player["stacks"]["possession"].append(BICYCLE_ID)
            start_player = player_id
            _log(state, f"{_name(state, player_id)} 翻开「自行车」🚲，成为起始玩家。")
        player["hand"] = hand
    state["start_player"] = start_player
    state["draft"] = None
    _start_turn(state, start_player)


# ---------------------------------------------------------------- turn flow

def _start_turn(state: Dict, player_id: str) -> None:
    player = state["players"][player_id]
    turn = {
        "pool": [], "next_id": 0, "dice": [], "dice_count": _dice_count(player),
        "throws_left": _throws_for(player), "rolled": False, "bought": [], "played": [],
        "discounts": [], "abilities": {}, "neighbor_used": False, "insurance": 0,
        "bad_luck": 0, "misfortunes": 0, "psychotherapy": False,
    }
    state["turn"] = turn
    for symbol, card_id in _tokens_for(player):
        _add_symbol(turn, symbol, "token", card=card_id)
    state["phase"] = "roll"
    state["current_turn"] = player_id
    _log(state, f"轮到 {_name(state, player_id)}：掷骰。")


def _roll_indices(state: Dict, indices: List[int]) -> None:
    turn = state["turn"]
    for index in indices:
        for instance in [item for item in turn["pool"] if item["die"] == index]:
            _drop_symbol(turn, instance)
        while len(turn["dice"]) <= index:
            turn["dice"].append({"sym": None, "frozen": False})
        symbol = random.choice(DIE_FACES)
        turn["dice"][index] = {"sym": symbol, "frozen": symbol == "B"}
        _add_symbol(turn, symbol, "die", die=index)


def _finish_turn(state: Dict, player_id: str) -> None:
    player = state["players"][player_id]
    turn = state["turn"]
    for item in turn["bought"]:
        card = CARDS[item["card"]]
        kind = item["kind"]
        if kind is None:
            continue
        stack = player["stacks"][kind]
        under = item["under"]
        if kind in FLEX_TYPES and under is not None and under in stack:
            stack.insert(stack.index(under), item["card"])
        else:
            stack.append(item["card"])
        if kind == "work" and card["effect"].get("no_more_work"):
            player["no_more_work"] = True
    for kind in STACKS:
        stack = player["stacks"][kind]
        if not stack:
            continue
        upkeep = CARDS[stack[-1]]["effect"].get("upkeep") or []
        if not upkeep:
            continue
        used = _pay(turn["pool"], Counter(upkeep))
        if used is None:
            lost = stack.pop()
            _log(state, f"{_name(state, player_id)} 付不起{_card_title(lost)}的维持费，失去这张卡。")
            _record(state, player_id, "lost", lost, "upkeep")
        else:
            _remove_ids(turn["pool"], used)
            _log(state, f"{_name(state, player_id)} 支付{_card_title(stack[-1])}的维持费。")
    end_of_round = player_id == _right_neighbor(state, state["start_player"])
    state["cleanup"] = {"end_of_round": end_of_round}
    state["track"] = [card for card in state["track"] if card is not None]
    if (end_of_round or len(state["turn_order"]) == 2) and state["track"]:
        discarded = state["track"].pop(0)
        _log(state, f"一轮结束，弃掉牌轨最左边的{_card_title(discarded)}。")
    _deal(state)


def _next_deck(state: Dict) -> Optional[str]:
    for deck in DECK_ORDER:
        if state["decks"][deck]:
            return deck
    return None


def _social_queue(state: Dict) -> List[str]:
    order = state["turn_order"]
    start = order.index(state["current_turn"])
    counts = {player_id: _cv_count(state["players"][player_id]) for player_id in order}
    queue = []
    for offset in range(len(order)):
        player_id = order[(start + offset) % len(order)]
        if any(counts[other] >= 2 * counts[player_id] for other in order if other != player_id):
            queue.append(player_id)
    return queue


def _deal(state: Dict) -> None:
    while len(state["track"]) < TRACK_SIZE:
        deck_name = _next_deck(state)
        if deck_name is None:
            break
        deck = state["decks"][deck_name]
        state["track"].append(deck.pop())
        if not deck:
            state["exhausted"].append(deck_name)
            queue = _social_queue(state)
            if queue:
                state["phase"] = "social"
                state["social"] = {"queue": queue}
                _log(state, "牌堆抽完，触发社会援助：" + "、".join(_name(state, pid) for pid in queue) + "。")
                return
    _after_deal(state)


def _after_deal(state: Dict) -> None:
    state["social"] = None
    if state["cleanup"]["end_of_round"]:
        if len(state["decks"]["old"]) < len(state["turn_order"]):
            _finish_game(state)
            return
        state["phase"] = "round_end"
        state["ready"] = []
        state["round_summary"] = {"round": state["round"], "events": copy.deepcopy(state["round_events"])}
        state.setdefault("history", []).append(copy.deepcopy(state["round_summary"]))
        _log(state, f"第 {state['round']} 轮结束，等待所有人确认。")
        return
    order = state["turn_order"]
    next_player = order[(order.index(state["current_turn"]) + 1) % len(order)]
    _start_turn(state, next_player)


def _start_round(state: Dict) -> None:
    state["round"] += 1
    state["round_events"] = []
    state["ready"] = []
    _start_turn(state, state["start_player"])


# ---------------------------------------------------------------- scoring

def _goal_value(goal: Dict, player: Dict, counts: Dict[str, int]) -> int:
    kind = goal["kind"]
    if kind == "collector":
        return counts["possession"]
    if kind == "jack_of_all_trades":
        return len(_tokens_for(player))
    if kind == "renaissance_man":
        return min(counts[stack] for stack in STACKS)
    if kind == "hard_worker":
        return counts["work"]
    if kind == "sound_mind":
        return min(counts["knowledge"], counts["health"])
    if kind == "activist":
        return min(counts["relationship"], counts["health"])
    if kind == "successful_person":
        return min(counts["possession"] // 2, counts["work"])
    if kind == "life_of_the_party":
        return min(counts["relationship"], counts["knowledge"])
    raise ValueError(f"unknown goal kind: {kind}")


GOAL_POINTS = {"collector": 1, "jack_of_all_trades": 1, "renaissance_man": 7, "hard_worker": 3,
               "sound_mind": 2, "activist": 2, "successful_person": 4, "life_of_the_party": 2}


def _score_player(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    counts = {stack: len(player["stacks"][stack]) for stack in STACKS}
    sets = {}
    for kind in FLEX_TYPES:
        count = counts[kind]
        top = _active(player, kind)
        if top is not None and CARDS[top]["effect"].get("double") == kind:
            count += 1
        sets[kind] = SET_SCORE[min(count, 10)]
    possession = sum(CARDS[card_id].get("vp", 0) for card_id in player["stacks"]["possession"])
    personal = GOAL_POINTS[GOALS[player["goal"]]["kind"]] * _goal_value(GOALS[player["goal"]], player, counts)
    return {"player_id": player_id, "counts": counts, "sets": sets, "set_points": sum(sets.values()),
            "possession_points": possession, "personal_goal": personal, "personal_goal_id": player["goal"],
            "public_goals": [], "public_points": 0,
            "total": sum(sets.values()) + possession + personal, "cv_count": _cv_count(player)}


def _finish_game(state: Dict) -> None:
    results = {player_id: _score_player(state, player_id) for player_id in state["turn_order"]}
    for goal_id in state["public_goals"]:
        goal = GOALS[goal_id]
        values = {player_id: _goal_value(goal, state["players"][player_id], results[player_id]["counts"])
                  for player_id in state["turn_order"]}
        best = max(values.values())
        for player_id, value in values.items():
            if value == best and best > 0:
                points = GOAL_POINTS[goal["kind"]] * best
                results[player_id]["public_goals"].append({"goal": goal_id, "points": points})
                results[player_id]["public_points"] += points
                results[player_id]["total"] += points
    rows = sorted(results.values(), key=lambda row: (-row["total"], row["cv_count"]))
    previous = None
    rank = 0
    for index, row in enumerate(rows, 1):
        key = (row["total"], -row["cv_count"])
        if key != previous:
            rank = index
        row["rank"] = rank
        previous = key
    state.update(phase="game_over", game_over=False, final_results=rows, ready=[],
                 winner=[row["player_id"] for row in rows if row["rank"] == 1])
    names = "、".join(_name(state, pid) for pid in state["winner"])
    _log(state, f"游戏结束，{names} 获胜！")


# ---------------------------------------------------------------- views

def _slot_info(state: Dict, player: Dict, turn: Dict) -> List[Dict]:
    info = []
    discounts = _discounts_for(player, turn)
    luck = sum(1 for item in turn["pool"] if item["sym"] == "L") >= 3
    for index, card_id in enumerate(state["track"]):
        if card_id is None:
            continue
        card = CARDS[card_id]
        kinds = _kinds_for(card)
        reasons = [_take_condition(player, card, kind) for kind in (kinds or [None])]
        allowed = [kind for kind, reason in zip(kinds or [None], reasons) if reason is None]
        blocked = None
        if len(turn["bought"]) >= 2:
            blocked = "本回合已买满 2 张"
        elif not allowed:
            blocked = reasons[0]
        kinds_to_try = allowed or [None]
        affordable = False
        shown = None
        for option in kinds_to_try:
            used, need = _best_payment(turn["pool"], _cost_options(card, discounts, option))
            if used is not None:
                affordable = True
                shown = need
                break
            shown = shown or need
        info.append({"card": card_id, "slot": index, "kinds": allowed if kinds else [], "blocked": blocked,
                     "affordable": affordable, "luck": luck, "need": dict(shown)})
    return info


def _hand_info(state: Dict, player: Dict, turn: Dict) -> List[Dict]:
    info = []
    old_age = any(CARDS[card_id]["deck"] == "old" for card_id in state["track"] if card_id is not None)
    for card_id in player["hand"]:
        card = CARDS[card_id]
        event = card.get("event") or {}
        reason = None
        if state["phase"] == "misfortune" and not event.get("insurance"):
            reason = "现在只能打出人寿保险"
        if event.get("old_age_only") and not old_age:
            reason = "只能在晚年阶段打出"
        if event.get("dice") and state["phase"] != "roll":
            reason = "只能在掷骰阶段打出"
        info.append({"card": card_id, "playable": reason is None, "reason": reason})
    return info


def _ability_info(state: Dict, player: Dict, turn: Dict) -> List[Dict]:
    abilities = []
    for card_id in _active_cards(player):
        effect = CARDS[card_id]["effect"]
        for index, entry in enumerate(effect.get("convert", [])):
            used = bool(turn["abilities"].get(f"{card_id}:{index}"))
            options = [{"from": source, "to": target} for source in entry["from"] for target in entry["to"]]
            abilities.append({"card": card_id, "kind": "convert", "index": index, "once": bool(entry.get("once")),
                              "used": used, "options": options})
        if effect.get("neighbor_work") and not turn["neighbor_used"]:
            neighbors = []
            for neighbor in {_left_neighbor(state, state["current_turn"]), _right_neighbor(state, state["current_turn"])}:
                work = _active(state["players"][neighbor], "work")
                if work is not None:
                    neighbors.append({"player_id": neighbor,
                                      "symbols": sorted(set(CARDS[work]["effect"].get("tokens", [])))})
            abilities.append({"card": card_id, "kind": "neighbor", "neighbors": neighbors})
    return abilities


class CvLifeGame:
    game_id = "cv_life"
    SERVER_HOOKS = GameServerHooks(bot_action_visibility="type")
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        _refresh_catalog()
        config = {} if config is None else config
        if not _CONFIG_VALIDATOR.is_valid(config):
            raise ValueError("invalid CV configuration")
        if not isinstance(players, list) or not 2 <= len(players) <= 4:
            raise ValueError("CV requires 2-4 players")
        if any(not isinstance(player, dict) or not isinstance(player.get("player_id"), str)
               or not player["player_id"] for player in players):
            raise ValueError("player IDs must be unique nonempty strings")
        if any(type(player.get("seat", 0)) is not int for player in players):
            raise ValueError("player seats must be integers")
        ordered = sorted(players, key=lambda player: player.get("seat", 0))
        ids = [player["player_id"] for player in ordered]
        if len(set(ids)) != len(ids):
            raise ValueError("player IDs must be unique nonempty strings")
        count = len(ids)
        goals = list(GOALS)
        random.shuffle(goals)
        personal = {player_id: goals.pop() for player_id in ids}
        public_goals = [goals.pop() for _ in range(count - 1)]
        childhood = list(DECK_CARDS["childhood"])
        if count < 4:
            others = [card for card in childhood if card != BICYCLE_ID]
            random.shuffle(others)
            childhood = [BICYCLE_ID] + others[: 3 * count - 1]
        random.shuffle(childhood)
        options = {player_id: childhood[index * 3:(index + 1) * 3] for index, player_id in enumerate(ids)}
        decks = {}
        for deck in DECK_ORDER:
            cards = list(DECK_CARDS[deck])
            random.shuffle(cards)
            decks[deck] = cards
        state = {
            "game_id": CvLifeGame.game_id, "version": 1, "config": {},
            "players": {player_id: {"goal": personal[player_id], "hand": [], "no_more_work": False,
                                    "stacks": {stack: [] for stack in STACKS}} for player_id in ids},
            "player_meta": {player["player_id"]: copy.deepcopy(player) for player in ordered},
            "turn_order": ids, "start_player": ids[0], "round": 1, "step": 0, "phase": "draft",
            "current_turn": ids[0], "turn": None, "draft": {"step": 1, "options": options,
                                                            "kept": {player_id: [] for player_id in ids}, "picked": {}},
            "decks": decks, "track": [decks["early"].pop() for _ in range(TRACK_SIZE)],
            "exhausted": [], "public_goals": public_goals, "social": None, "cleanup": None,
            "round_events": [], "round_summary": None, "history": [], "ready": [],
            "log": [], "winner": [], "game_over": False, "final_results": [],
        }
        _log(state, "童年轮抽开始：每人从 3 张童年卡里选 1 张留下，其余传给左手边。")
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if not isinstance(player_id, str) or player_id not in state["players"]:
            return []
        phase = state["phase"]
        if phase == "game_over":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if phase == "draft":
            return [] if player_id in state["draft"]["picked"] else ["draft_pick"]
        if phase == "round_end":
            return [] if player_id in state["ready"] else ["next_round"]
        if phase == "social":
            return ["social_take", "social_skip"] if state["social"]["queue"][0] == player_id else []
        if state["current_turn"] != player_id:
            return []
        player = state["players"][player_id]
        turn = state["turn"]
        actions: List[str] = []
        if phase == "roll":
            actions.append("reroll" if turn["rolled"] else "roll")
            if turn["rolled"]:
                actions.append("end_roll")
        elif phase == "buy":
            actions.append("buy")
            actions.append("end_buy")
            actions.append("convert")
            actions.append("neighbor_symbol")
        elif phase == "misfortune":
            if any(player["stacks"].values()):
                actions.append("discard")
            if any((CARDS[card_id].get("event") or {}).get("insurance") for card_id in player["hand"]):
                actions.append("play_hand")
            return actions
        else:
            return []
        if any(entry["playable"] for entry in _hand_info(state, player, turn)):
            actions.append("play_hand")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not _ACTION_VALIDATOR.is_valid(action):
            return [], "invalid action schema"
        if action["type"] not in CvLifeGame.get_legal_actions(state, player_id):
            return [], "action unavailable"
        if action["step"] != state["step"]:
            return [], "stale step"
        kind = action["type"]
        player = state["players"][player_id]
        turn = state["turn"]
        event = {"type": f"cv_life:{kind}", "payload": {"player_id": player_id}}

        if kind == "draft_pick":
            options = state["draft"]["options"][player_id]
            if action["card"] not in options:
                return [], "card not in your childhood options"
            state["draft"]["picked"][player_id] = action["card"]
            if len(state["draft"]["picked"]) == len(state["turn_order"]):
                _draft_advance(state)
            state["step"] += 1
            return [event], None

        if kind == "next_round" or kind == "confirm_end":
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["turn_order"]):
                if kind == "confirm_end":
                    state["phase"] = "game_over"
                    state["game_over"] = True
                else:
                    _start_round(state)
            state["step"] += 1
            return [event], None

        if kind == "social_take" or kind == "social_skip":
            if kind == "social_skip":
                state["social"]["queue"].pop(0)
            else:
                error = _apply_social_take(state, player, action)
                if error:
                    return [], error
            if not state["social"]["queue"]:
                state["track"] = [card for card in state["track"] if card is not None]
                _deal(state)
            state["step"] += 1
            return [event], None

        if kind == "roll":
            _roll_indices(state, list(range(turn["dice_count"])))
            turn["rolled"] = True
            turn["throws_left"] -= 1
        elif kind == "reroll":
            indices = action["dice"]
            if not turn["rolled"] or turn["throws_left"] <= 0:
                return [], "no reroll left"
            if not indices or any(index >= len(turn["dice"]) for index in indices):
                return [], "invalid dice selection"
            reroll_bad = any(turn["dice"][index]["frozen"] for index in indices)
            if reroll_bad:
                has_therapy = any(CARDS[card_id]["effect"].get("reroll_badluck") for card_id in _active_cards(player))
                if not has_therapy or turn["psychotherapy"]:
                    return [], "bad luck dice are frozen"
                turn["psychotherapy"] = True
            _roll_indices(state, indices)
            turn["throws_left"] -= 1
        elif kind == "end_roll":
            state["phase"] = "buy"
        elif kind == "play_hand":
            error = _apply_play_hand(state, player, turn, action["card"])
            if error:
                return [], error
        elif kind == "buy":
            error = _apply_buy(state, player, turn, action)
            if error:
                return [], error
        elif kind == "convert":
            error = _apply_convert(state, player, turn, action)
            if error:
                return [], error
        elif kind == "neighbor_symbol":
            error = _apply_neighbor(state, player, turn, action)
            if error:
                return [], error
        elif kind == "end_buy":
            misfortunes = turn["bad_luck"] // 3
            covered = min(turn["insurance"], misfortunes)
            turn["insurance"] -= covered
            turn["misfortunes"] = misfortunes - covered
            if covered:
                _log(state, f"{_name(state, player_id)} 的人寿保险抵消 {covered} 次不幸。")
            if turn["misfortunes"] > 0 and any(player["stacks"].values()):
                state["phase"] = "misfortune"
                _log(state, f"{_name(state, player_id)} 遭遇不幸：每 3 个厄运必须弃掉 1 张生效卡。")
            else:
                _finish_turn(state, player_id)
        elif kind == "discard":
            stack = player["stacks"][action["kind"]]
            if not stack:
                return [], "that stack is empty"
            lost = stack.pop()
            for instance in [item for item in turn["pool"] if item["card"] == lost and item["src"] == "token"]:
                _drop_symbol(turn, instance)
            _log(state, f"{_name(state, player_id)} 因不幸弃掉{_card_title(lost)}。")
            _record(state, player_id, "lost", lost, "misfortune")
            turn["misfortunes"] -= 1
            if turn["misfortunes"] <= 0 or not any(player["stacks"].values()):
                _finish_turn(state, player_id)
        state["step"] += 1
        return [event], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        finished = state["game_over"] or state["phase"] == "game_over"
        own = state["players"].get(viewer_id)
        turn = state["turn"]
        public_cards = {card_id for card_id in state["track"] if card_id is not None}
        for player in state["players"].values():
            for stack in player["stacks"].values():
                public_cards.update(stack)
        if own is not None:
            public_cards.update(own["hand"])
            if state["phase"] == "draft":
                public_cards.update(state["draft"]["options"][viewer_id])
        if turn is not None:
            public_cards.update(item["card"] for item in turn["bought"])
            public_cards.update(turn["played"])
        summaries = list(state.get("history", []))
        if state["round_summary"] is not None:
            summaries.append(state["round_summary"])
        public_events = list(state["round_events"])
        for summary in summaries:
            public_events.extend(summary["events"])
        public_cards.update(entry["card"] for entry in public_events if entry.get("card") is not None)
        visible = {card_id: _public_card(card_id) for card_id in sorted(public_cards)}
        players = []
        for player_id in state["turn_order"]:
            player = state["players"][player_id]
            show_goal = finished or player_id == viewer_id
            players.append({
                "player_id": player_id, "name": _name(state, player_id),
                "seat": state["player_meta"][player_id].get("seat", 0),
                "is_bot": bool(state["player_meta"][player_id].get("is_bot")),
                "stacks": copy.deepcopy(player["stacks"]), "cv_count": _cv_count(player),
                "hand_count": len(player["hand"]), "tokens": _token_counts(player),
                "no_more_work": player["no_more_work"],
                "goal": player["goal"] if show_goal else None,
                "ready": player_id in state["ready"],
                "draft_options": (state["draft"]["options"][player_id] if state["phase"] == "draft" and player_id == viewer_id
                                  else None),
                "draft_picked": state["phase"] == "draft" and player_id in state["draft"]["picked"],
            })
        view = {
            "game_id": CvLifeGame.game_id, "you": viewer_id, "phase": state["phase"], "round": state["round"],
            "step": state["step"], "current_turn": state["current_turn"], "start_player": state["start_player"],
            "turn_order": list(state["turn_order"]), "track": list(state["track"]),
            "decks": {deck: len(state["decks"][deck]) for deck in DECK_ORDER},
            "exhausted": list(state["exhausted"]),
            "public_goals": [_public_goal(goal_id) for goal_id in state["public_goals"]],
            "players": players, "cards": visible,
            "hand": list(own["hand"]) if own is not None else [],
            "goal": own["goal"] if own is not None else None,
            "legal_actions": CvLifeGame.get_legal_actions(state, viewer_id),
            "log": copy.deepcopy(state["log"]),
            "round_summary": copy.deepcopy(state["round_summary"]),
            "history": copy.deepcopy(state.get("history", [])),
            "final_results": copy.deepcopy(state["final_results"]),
            "winner": list(state["winner"]), "game_over": finished, "ready": list(state["ready"]),
            "social": copy.deepcopy(state["social"]),
            "draft": ({"step": state["draft"]["step"], "picked": list(state["draft"]["picked"])}
                      if state["phase"] == "draft" else None),
        }
        if turn is not None:
            actor = state["players"][state["current_turn"]]
            view["turn"] = {
                "pool": copy.deepcopy(turn["pool"]), "dice": copy.deepcopy(turn["dice"]),
                "throws_left": turn["throws_left"], "rolled": turn["rolled"],
                "bought": copy.deepcopy(turn["bought"]), "played": list(turn["played"]),
                "discounts": _discounts_for(actor, turn), "bad_luck": turn["bad_luck"],
                "misfortunes": turn["misfortunes"], "insurance": turn["insurance"],
                "psychotherapy": turn["psychotherapy"],
                "can_reroll_badluck": not turn["psychotherapy"] and any(
                    CARDS[card_id]["effect"].get("reroll_badluck") for card_id in _active_cards(actor)),
                "slots": _slot_info(state, actor, turn) if state["phase"] in ("roll", "buy") else [],
                "hand_info": _hand_info(state, actor, turn) if actor is own else [],
                "abilities": _ability_info(state, actor, turn) if state["phase"] == "buy" else [],
            }
        goals = {goal_id: _public_goal(goal_id) for goal_id in state["public_goals"]}
        for player in state["players"].values():
            if finished or player is own:
                goals[player["goal"]] = _public_goal(player["goal"])
        view["goals"] = goals
        if state["phase"] == "social" and state["social"]["queue"][0] == viewer_id:
            actor = state["players"][viewer_id]
            slots = []
            for card_id in state["track"]:
                if card_id is None:
                    continue
                kinds = _kinds_for(CARDS[card_id])
                reasons = [_take_condition(actor, CARDS[card_id], kind) for kind in (kinds or [None])]
                allowed = [kind for kind, reason in zip(kinds or [None], reasons) if reason is None]
                slots.append({"card": card_id, "kinds": allowed if kinds else [],
                              "blocked": None if allowed else reasons[0]})
            view["social_slots"] = slots
        return copy.deepcopy(view)

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        from game.cv_life_ai import choose_action

        return choose_action(CvLifeGame.get_public_view(state, bot_id))

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)


def _apply_play_hand(state: Dict, player: Dict, turn: Dict, card_id: int) -> Optional[str]:
    if card_id not in player["hand"]:
        return "card not in hand"
    info = {entry["card"]: entry for entry in _hand_info(state, player, turn)}.get(card_id)
    if info is None or not info["playable"]:
        return info["reason"] if info else "card not playable"
    card = CARDS[card_id]
    event = card.get("event") or {}
    player["hand"].remove(card_id)
    turn["played"].append(card_id)
    if event.get("tokens"):
        for symbol in event["tokens"]:
            _add_symbol(turn, symbol, "hand", card=card_id)
    if event.get("dice"):
        extra = min(event["dice"], MAX_DICE - turn["dice_count"])
        if extra > 0:
            first = turn["dice_count"]
            turn["dice_count"] += extra
            if turn["rolled"]:
                _roll_indices(state, list(range(first, turn["dice_count"])))
    if event.get("discount"):
        turn["discounts"].append(event["discount"])
    if event.get("insurance"):
        if state["phase"] == "misfortune":
            turn["misfortunes"] -= 1
            _log(state, f"{_name(state, state['current_turn'])} 打出{_card_title(card_id)}，抵消一次不幸。")
            if turn["misfortunes"] <= 0 or not any(player["stacks"].values()):
                _finish_turn(state, state["current_turn"])
            return None
        turn["insurance"] += 1
    _log(state, f"{_name(state, state['current_turn'])} 打出{_card_title(card_id)}。")
    return None


def _apply_buy(state: Dict, player: Dict, turn: Dict, action: Dict) -> Optional[str]:
    slot = action["slot"]
    if slot >= len(state["track"]) or state["track"][slot] is None:
        return "no card in that slot"
    card_id = state["track"][slot]
    card = CARDS[card_id]
    if len(turn["bought"]) >= 2:
        return "you already bought two cards this turn"
    kinds = _kinds_for(card)
    chosen = action.get("kind")
    if kinds:
        if chosen is None:
            chosen = kinds[0] if len(kinds) == 1 else None
        if chosen is None or chosen not in kinds:
            return "choose a card type for this card"
        if _take_condition(player, card, chosen) is not None:
            return _take_condition(player, card, chosen)
    elif chosen is not None:
        return "event cards cannot be placed in a CV stack"
    elif _take_condition(player, card, None) is not None:
        return _take_condition(player, card, None)
    under = action.get("under")
    if under is not None:
        if chosen not in FLEX_TYPES:
            return "this card must go on top of its stack"
        if under not in player["stacks"][chosen]:
            return "that card is not in the chosen stack"
    use_luck = bool(action.get("luck"))
    if use_luck:
        luck = [item for item in turn["pool"] if item["sym"] == "L"][:3]
        if len(luck) < 3:
            return "three good luck symbols are required"
        _remove_ids(turn["pool"], [item["id"] for item in luck])
    else:
        used, _ = _best_payment(turn["pool"], _cost_options(card, _discounts_for(player, turn), chosen))
        if used is None:
            return "you cannot pay this cost"
        _remove_ids(turn["pool"], used)
    state["track"][slot] = None
    turn["bought"].append({"card": card_id, "kind": chosen, "under": under, "luck": use_luck})
    if chosen == "work" and card["effect"].get("no_more_work"):
        player["no_more_work"] = True
    if card["types"] == ["event"]:
        player["hand"].append(card_id)
    _log(state, f"{_name(state, state['current_turn'])} 取得{_card_title(card_id)}"
                + ("（3 个好运免费）" if use_luck else "") + "。")
    _record(state, state["current_turn"], "bought", card_id, "luck" if use_luck else "")
    return None


def _apply_convert(state: Dict, player: Dict, turn: Dict, action: Dict) -> Optional[str]:
    card_id = action["card"]
    if card_id not in _active_cards(player):
        return "that card is not active"
    entries = CARDS[card_id]["effect"].get("convert", [])
    source, target, count = action["from"], action["to"], action["count"]
    for index, entry in enumerate(entries):
        if source in entry["from"] and target in entry["to"] and source != target:
            key = f"{card_id}:{index}"
            if entry.get("once") and turn["abilities"].get(key):
                return "this ability is already used this turn"
            if entry.get("once") and count != 1:
                return "this ability converts only one symbol per turn"
            matches = [item for item in turn["pool"] if item["sym"] == source][:count]
            if len(matches) < count:
                return "not enough symbols to convert"
            for instance in matches:
                if instance["sym"] == "B" and instance["src"] in ("die", "token"):
                    turn["bad_luck"] -= 1
                instance["sym"] = target
                if target == "B" and instance["src"] in ("die", "token"):
                    turn["bad_luck"] += 1
            if entry.get("once"):
                turn["abilities"][key] = True
            _log(state, f"{_name(state, state['current_turn'])} 用{_card_title(card_id)}把 {count} 个"
                        f"{SYMBOL_NAMES[source][0]}换成{SYMBOL_NAMES[target][0]}。")
            return None
    return "this card cannot make that conversion"


def _apply_neighbor(state: Dict, player: Dict, turn: Dict, action: Dict) -> Optional[str]:
    if turn["neighbor_used"]:
        return "already used a neighbour symbol this turn"
    if not any(CARDS[card_id]["effect"].get("neighbor_work") for card_id in _active_cards(player)):
        return "no active card allows this"
    neighbor = action["neighbor"]
    if neighbor not in {_left_neighbor(state, state["current_turn"]), _right_neighbor(state, state["current_turn"])}:
        return "that player is not your neighbour"
    work = _active(state["players"][neighbor], "work")
    if work is None or action["symbol"] not in CARDS[work]["effect"].get("tokens", []):
        return "that work card does not provide this symbol"
    _add_symbol(turn, action["symbol"], "neighbor", card=work)
    turn["neighbor_used"] = True
    _log(state, f"{_name(state, state['current_turn'])} 借用 {_name(state, neighbor)} 工作卡上的 1 个"
                f"{SYMBOL_NAMES[action['symbol']][0]}。")
    return None


def _apply_social_take(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    slot = action["slot"]
    if slot >= len(state["track"]) or state["track"][slot] is None:
        return "no card in that slot"
    card_id = state["track"][slot]
    card = CARDS[card_id]
    kinds = _kinds_for(card)
    chosen = action.get("kind")
    if kinds:
        if chosen is None:
            chosen = kinds[0] if len(kinds) == 1 else None
        if chosen is None or chosen not in kinds:
            return "choose a card type for this card"
        if _take_condition(player, card, chosen) is not None:
            return _take_condition(player, card, chosen)
    elif chosen is not None:
        return "event cards cannot be placed in a CV stack"
    under = action.get("under")
    if under is not None:
        if chosen not in FLEX_TYPES or under not in player["stacks"][chosen]:
            return "that card is not in the chosen stack"
    state["track"][slot] = None
    player_id = state["social"]["queue"].pop(0)
    if card["types"] == ["event"]:
        player["hand"].append(card_id)
    else:
        stack = player["stacks"][chosen]
        if under is not None:
            stack.insert(stack.index(under), card_id)
        else:
            stack.append(card_id)
        if chosen == "work" and card["effect"].get("no_more_work"):
            player["no_more_work"] = True
    _log(state, f"{_name(state, player_id)} 获得社会援助，免费取得{_card_title(card_id)}。")
    _record(state, player_id, "social", card_id)
    return None
