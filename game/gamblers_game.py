"""赌狗的游戏 / A Gambler's Game —— 墨鱼工作室（MOYO GAMES STUDIO），2–5 人推运气股票桌游。

规则来源、逐条核对结果与未确认项见 designs/task225.md。牌组数据在
game/assets/gamblers_game/cards.json：波动卡数值已核对，股票卡贴纸构成见该文件的
deck_verified 字段。

核心规则摘要（全部来自官方规则书）：
- 每人 3 枚赌注标记；2–3 人时波动卡低面朝上，4–5 人时高面朝上。
- 每轮开始：每人押 1 枚赌注，各发 1 张股票卡作“底仓”，暗置与人数相同的股票卡作“黑天鹅事件”。
- 回合行动二选一：增持（牌堆摸 1 张进市场）或抛售（翻开 1 张黑天鹅事件进市场）。
- 某颜色在市场中的股票数超过该颜色波动卡数值即崩盘；同时 ≥2 只崩盘为危险行情。
- 危险行情必须打出底仓抵扣对应股票；结果决定成功撤退或失败离场。
- 成功撤退收益 =（初始收益 + 底仓收益）×（赌注收益），并从市场移除等量于初始收益的卡牌。
- 有人输光赌注标记的那一轮为最后一轮；终局每枚剩余赌注兑换 3 块钱，钱多者胜。
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

GAME_ID = "gamblers_game"
COLORS: Tuple[str, ...] = ("red", "blue", "green", "yellow")
STARTING_BETS = 3
BET_VALUE = 3
BASE_BONUS = 1
EXTRA_BET_CHOICES: Tuple[int, ...] = (1, 2)

_ASSET_PATH = Path(__file__).parent / "assets" / "gamblers_game" / "cards.json"
CATALOG = json.loads(_ASSET_PATH.read_text(encoding="utf-8"))
VOLATILITY: Dict[str, Dict[str, int]] = CATALOG["volatility"]
DECK_TEMPLATE: List[Dict] = CATALOG["cards"]

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["buy", "sell", "double", "remove", "next_round", "confirm_end"]},
        "step": {"type": "integer", "minimum": 0},
        "extra": {"enum": list(EXTRA_BET_CHOICES)},
        "card_ids": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}
CONFIG_SCHEMA = {"type": "object", "properties": {}, "additionalProperties": False}
_ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
_CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


# --------------------------------------------------------------------------- helpers


def card_view(card: Dict) -> Dict:
    """Public shape of one stock card: its stickers per colour and its flip symbol."""
    return {
        "id": card["id"],
        "stickers": {color: int(card["stickers"].get(color, 0)) for color in COLORS if card["stickers"].get(color, 0)},
        "flip": card.get("flip"),
    }


def _clean_card(card: Dict) -> Dict:
    stickers = {color: int(amount) for color, amount in card["stickers"].items() if int(amount) > 0}
    flip = card.get("flip")
    return {"id": str(card["id"]), "stickers": stickers, "flip": flip if flip in COLORS else None}


def _validate_deck(deck: List[Dict]) -> List[Dict]:
    cards = [_clean_card(card) for card in deck]
    ids = [card["id"] for card in cards]
    if len(set(ids)) != len(ids):
        raise ValueError("股票卡 id 必须唯一")
    for card in cards:
        if not card["stickers"]:
            raise ValueError("股票卡 %s 没有任何贴纸" % card["id"])
        if set(card["stickers"]) - set(COLORS):
            raise ValueError("股票卡 %s 使用了未知颜色" % card["id"])
    return cards


def _shuffle(cards: List[Dict], rng: Optional[random.Random]) -> None:
    (rng or random).shuffle(cards)


def _draw(state: Dict, rng: Optional[random.Random] = None) -> Optional[Dict]:
    """Take the top card, reshuffling the discard pile when the deck runs out."""
    if not state["deck"]:
        if not state["discard"]:
            return None
        state["deck"] = state["discard"]
        state["discard"] = []
        _shuffle(state["deck"], rng)
        state["reshuffles"] = state.get("reshuffles", 0) + 1
    return state["deck"].pop()


def market_counts(market: List[Dict]) -> Dict[str, int]:
    counts = {color: 0 for color in COLORS}
    for card in market:
        for color, amount in card["stickers"].items():
            counts[color] += amount
    return counts


def thresholds(state: Dict) -> Dict[str, int]:
    return {color: int(VOLATILITY[color][state["volatility"][color]]) for color in COLORS}


def market_status(state: Dict, market: Optional[List[Dict]] = None, offset: Optional[Dict[str, int]] = None) -> Dict:
    """Per-colour counts, crashed colours and whether the market is dangerous.

    offset is the sticker count a played 底仓 card cancels out of the market.
    """
    counts = market_counts(state["market"] if market is None else market)
    if offset:
        for color, amount in offset.items():
            counts[color] = max(0, counts[color] - int(amount))
    limits = thresholds(state)
    crashed = [color for color in COLORS if counts[color] > limits[color]]
    return {"counts": counts, "thresholds": limits, "crashed": crashed, "dangerous": len(crashed) >= 2}


def _active_ids(state: Dict) -> List[str]:
    return [pid for pid in state["turn_order"] if state["players"][pid]["status"] == "active"]


def _next_active(state: Dict, player_id: str) -> Optional[str]:
    order = state["turn_order"]
    index = order.index(player_id)
    for offset in range(1, len(order) + 1):
        candidate = order[(index + offset) % len(order)]
        if state["players"][candidate]["status"] == "active":
            return candidate
    return None


def _flip_volatility(state: Dict, color: str) -> None:
    state["volatility"][color] = "high" if state["volatility"][color] == "low" else "low"


def _log(state: Dict, entry: Dict) -> None:
    entry = {"step": state["step"], "round": state["round"], **entry}
    state["history"] = (state["history"] + [entry])[-40:]
    state["last_action"] = entry


def _event(kind: str, payload: Dict) -> Dict:
    return {"type": "%s:%s" % (GAME_ID, kind), "payload": payload}


# --------------------------------------------------------------------------- rounds


def _start_round(state: Dict, rng: Optional[random.Random] = None) -> None:
    order = state["turn_order"]
    state["phase"] = "action"
    state["market"] = []
    state["black_swans"] = []
    state["round_first_out"] = None
    state["leave_count"] = 0
    state["pending"] = None
    state["last_action"] = None
    for pid in order:
        pdata = state["players"][pid]
        pdata.update(
            status="active",
            base=None,
            base_used=False,
            round_bet=0,
            extra_bet=0,
            doubled=False,
            leave_order=None,
            round_result=None,
        )
    for pid in order:
        pdata = state["players"][pid]
        pdata["bets"] -= 1
        pdata["round_bet"] += 1
        state["pot"] += 1
    for pid in order:
        card = _draw(state, rng)
        if card is None:
            raise ValueError("牌堆已空，无法开始新的一轮")
        state["players"][pid]["base"] = card
    for _ in order:
        card = _draw(state, rng)
        if card is None:
            raise ValueError("牌堆已空，无法布置黑天鹅事件")
        state["black_swans"].append(card)
    state["current_turn"] = state["start_player"]


def _leave(state: Dict, player_id: str, outcome: str) -> None:
    pdata = state["players"][player_id]
    pdata["status"] = outcome
    state["leave_count"] += 1
    pdata["leave_order"] = state["leave_count"]
    if state["round_first_out"] is None:
        state["round_first_out"] = player_id
    if pdata["base"] is not None:
        state["discard"].append(pdata["base"])
        pdata["base"] = None


def _final_scores(state: Dict) -> Dict:
    rows = {}
    for pid in state["turn_order"]:
        pdata = state["players"][pid]
        rows[pid] = {
            "money": pdata["money"],
            "bets": pdata["bets"],
            "bet_value": pdata["bets"] * BET_VALUE,
            "total": pdata["money"] + pdata["bets"] * BET_VALUE,
        }
    best = max(row["total"] for row in rows.values())
    winners = [pid for pid in state["turn_order"] if rows[pid]["total"] == best]
    return {"players": rows, "winners": winners, "bet_value": BET_VALUE}


def _end_round(state: Dict, events: List[Dict]) -> None:
    retired = [pid for pid in state["turn_order"] if state["players"][pid]["status"] == "retired"]
    pot_winner = None
    pot_awarded = 0
    if retired and state["pot"] > 0:
        pot_winner = max(retired, key=lambda pid: state["players"][pid]["leave_order"])
        pot_awarded = state["pot"]
        state["players"][pot_winner]["bets"] += pot_awarded
        state["pot"] = 0
    state["discard"].extend(state["market"])
    state["market"] = []
    state["discard"].extend(state["black_swans"])
    state["black_swans"] = []
    state["current_turn"] = None
    state["pending"] = None
    state["last_round_summary"] = {
        "round": state["round"],
        "results": {pid: state["players"][pid]["round_result"] for pid in state["turn_order"]},
        "status": {pid: state["players"][pid]["status"] for pid in state["turn_order"]},
        "pot_winner": pot_winner,
        "pot_awarded": pot_awarded,
        "pot_left": state["pot"],
        "money": {pid: state["players"][pid]["money"] for pid in state["turn_order"]},
        "bets": {pid: state["players"][pid]["bets"] for pid in state["turn_order"]},
        "first_out": state["round_first_out"],
    }
    events.append(_event("round_end", {"round": state["round"], "pot_winner": pot_winner}))
    if any(state["players"][pid]["bets"] <= 0 for pid in state["turn_order"]):
        state["phase"] = "final_review"
        state["final"] = _final_scores(state)
        state["winner"] = list(state["final"]["winners"])
        state["ready"] = []
        events.append(_event("final", {"winners": state["winner"]}))
    else:
        state["phase"] = "round_end"
        state["round_ready"] = []


def _after_leave(state: Dict, player_id: str, events: List[Dict]) -> None:
    if _active_ids(state):
        state["phase"] = "action"
        state["pending"] = None
        state["current_turn"] = _next_active(state, player_id)
    else:
        _end_round(state, events)


# --------------------------------------------------------------------------- turn resolution


def _play_base(state: Dict, player_id: str) -> Optional[Dict[str, int]]:
    """Play the mandatory 底仓 card; returns the stickers it cancels out."""
    pdata = state["players"][player_id]
    base = pdata.get("base")
    if base is None:
        return None
    offset = dict(base["stickers"])
    state["discard"].append(base)
    pdata["base"] = None
    pdata["base_used"] = True
    return offset


def _flip_swans(state: Dict, count: int) -> List[Dict]:
    flipped = []
    while len(flipped) < count and state["black_swans"]:
        card = state["black_swans"].pop()
        state["market"].append(card)
        flipped.append(card)
    return flipped


def _fail(state: Dict, player_id: str, added: List[Dict], events: List[Dict], detail: Dict) -> None:
    pdata = state["players"][player_id]
    for card in added:
        if card in state["market"]:
            state["market"].remove(card)
        state["discard"].append(card)
    pdata["round_result"] = {
        "outcome": "failed",
        "lost_bets": pdata["round_bet"],
        "base_used": pdata["base_used"],
        **detail,
    }
    _log(state, {"kind": "fail", "player": player_id, "lost_bets": pdata["round_bet"], **detail})
    events.append(_event("fail", {"player_id": player_id, "lost_bets": pdata["round_bet"]}))
    _leave(state, player_id, "failed")
    _after_leave(state, player_id, events)


def _succeed(state: Dict, player_id: str, events: List[Dict], detail: Dict) -> None:
    """Settle income and hand the market-card removal choice to the player."""
    pdata = state["players"][player_id]
    remaining = len(_active_ids(state))
    market_cards = len(state["market"])
    base_income = market_cards // remaining
    base_bonus = 0 if pdata["base_used"] else BASE_BONUS
    multiplier = 1 + pdata["extra_bet"]
    income = (base_income + base_bonus) * multiplier
    pdata["money"] += income
    returned = pdata["round_bet"]
    pdata["bets"] += returned
    state["pot"] -= returned
    pdata["round_bet"] = 0
    pdata["round_result"] = {
        "outcome": "retired",
        "market_cards": market_cards,
        "remaining": remaining,
        "base_income": base_income,
        "base_bonus": base_bonus,
        "multiplier": multiplier,
        "income": income,
        "bets_returned": returned,
        "removed": 0,
        "base_used": pdata["base_used"],
        **detail,
    }
    _log(state, {"kind": "retire", "player": player_id, "income": income, **detail})
    events.append(_event("retire", {"player_id": player_id, "income": income}))
    if base_income > 0:
        state["phase"] = "remove"
        state["pending"] = {"player_id": player_id, "count": base_income}
        state["current_turn"] = player_id
    else:
        _leave(state, player_id, "retired")
        _after_leave(state, player_id, events)


def _resolve_buy(state: Dict, player_id: str, events: List[Dict], rng: Optional[random.Random]) -> Optional[str]:
    card = _draw(state, rng)
    if card is None:
        return "牌堆已空，无法增持"
    added = [card]
    state["market"].append(card)
    flips = []
    if card.get("flip"):
        _flip_volatility(state, card["flip"])
        flips.append(card["flip"])
    status = market_status(state)
    detail = {
        "action": "buy",
        "cards": [card_view(entry) for entry in added],
        "flips": flips,
        "crashed": status["crashed"],
        "base_offset": None,
    }
    if not status["dangerous"]:
        _log(state, {"kind": "buy", "player": player_id, **detail})
        events.append(_event("buy", {"player_id": player_id, "crashed": status["crashed"]}))
        state["phase"] = "action"
        state["current_turn"] = _next_active(state, player_id)
        return None
    offset = _play_base(state, player_id)
    detail["base_offset"] = offset or {}
    status = market_status(state, offset=offset)
    detail["crashed_after_base"] = status["crashed"]
    if offset is None or status["dangerous"]:
        _fail(state, player_id, added, events, detail)
        return None
    swans = _flip_swans(state, 1)
    added.extend(swans)
    detail["cards"] = [card_view(entry) for entry in added]
    status = market_status(state, offset=offset)
    detail["crashed_after_swan"] = status["crashed"]
    if status["dangerous"]:
        _fail(state, player_id, added, events, detail)
        return None
    _succeed(state, player_id, events, detail)
    return None


def _resolve_sell(state: Dict, player_id: str, events: List[Dict], rng: Optional[random.Random]) -> Optional[str]:
    last_one = len(_active_ids(state)) == 1
    added = _flip_swans(state, len(state["black_swans"]) if last_one else 1)
    status = market_status(state)
    detail = {
        "action": "sell",
        "cards": [card_view(entry) for entry in added],
        "flips": [],
        "crashed": status["crashed"],
        "base_offset": None,
        "all_swans": last_one,
    }
    if not status["dangerous"]:
        _succeed(state, player_id, events, detail)
        return None
    offset = _play_base(state, player_id)
    detail["base_offset"] = offset or {}
    status = market_status(state, offset=offset)
    detail["crashed_after_base"] = status["crashed"]
    if offset is None or status["dangerous"]:
        _fail(state, player_id, added, events, detail)
        return None
    _succeed(state, player_id, events, detail)
    return None


def _resolve_double(state: Dict, player_id: str, extra: int, events: List[Dict], rng: Optional[random.Random]) -> Optional[str]:
    pdata = state["players"][player_id]
    if pdata["bets"] < extra:
        return "赌注标记不足，无法加倍押注"
    pdata["bets"] -= extra
    pdata["round_bet"] += extra
    pdata["extra_bet"] = extra
    pdata["doubled"] = True
    state["pot"] += extra
    events.append(_event("double", {"player_id": player_id, "extra": extra}))
    return _resolve_buy(state, player_id, events, rng)


def _resolve_remove(state: Dict, player_id: str, card_ids: List[str], events: List[Dict]) -> Optional[str]:
    pending = state.get("pending") or {}
    if pending.get("player_id") != player_id:
        return "现在不需要你移除卡牌"
    ids = list(card_ids)
    if len(ids) != pending["count"] or len(set(ids)) != len(ids):
        return "移除的卡牌数量不正确"
    by_id = {card["id"]: card for card in state["market"]}
    chosen = []
    for card_id in ids:
        if card_id not in by_id:
            return "所选卡牌不在市场中"
        chosen.append(by_id[card_id])
    for card in chosen:
        state["market"].remove(card)
        state["discard"].append(card)
    pdata = state["players"][player_id]
    pdata["round_result"]["removed"] = len(chosen)
    pdata["round_result"]["removed_cards"] = [card_view(card) for card in chosen]
    _log(state, {"kind": "remove", "player": player_id, "cards": [card_view(card) for card in chosen]})
    events.append(_event("remove", {"player_id": player_id, "cards": [card_view(card) for card in chosen]}))
    _leave(state, player_id, "retired")
    _after_leave(state, player_id, events)
    return None


# --------------------------------------------------------------------------- game module


class GamblersGame:
    game_id = GAME_ID
    min_players = 2
    max_players = 5

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict], deck: Optional[List[Dict]] = None) -> Dict:
        config = config or {}
        if not _CONFIG_VALIDATOR.is_valid(config) or not 2 <= len(players) <= 5:
            raise ValueError("赌狗的游戏需要 2–5 名玩家和合法配置")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("玩家不能重复")
        cards = _validate_deck(DECK_TEMPLATE if deck is None else deck)
        if len(cards) < 3 * len(players):
            raise ValueError("股票卡数量不足以开始游戏")
        _shuffle(cards, None)
        side = "low" if len(players) <= 3 else "high"
        order = [player["player_id"] for player in players]
        state = {
            "game_id": GAME_ID,
            "config": copy.deepcopy(config),
            "player_meta": copy.deepcopy(players),
            "turn_order": order,
            "players": {
                pid: {
                    "bets": STARTING_BETS,
                    "money": 0,
                    "status": "active",
                    "base": None,
                    "base_used": False,
                    "round_bet": 0,
                    "extra_bet": 0,
                    "doubled": False,
                    "leave_order": None,
                    "round_result": None,
                }
                for pid in order
            },
            "round": 1,
            "phase": "action",
            "step": 0,
            "current_turn": None,
            "start_player": order[0],
            "round_first_out": None,
            "leave_count": 0,
            "deck": cards,
            "discard": [],
            "market": [],
            "black_swans": [],
            "pot": 0,
            "volatility": {color: side for color in COLORS},
            "pending": None,
            "history": [],
            "last_action": None,
            "last_round_summary": None,
            "round_ready": [],
            "ready": [],
            "final": None,
            "winner": None,
            "game_over": False,
            "reshuffles": 0,
        }
        _start_round(state)
        return state

    @staticmethod
    def can_double(state: Dict, player_id: str) -> bool:
        pdata = state["players"].get(player_id)
        if not pdata or state.get("game_over"):
            return False
        return (
            state["phase"] == "action"
            and state["current_turn"] == player_id
            and pdata["status"] == "active"
            and not pdata["doubled"]
            and state["leave_count"] > 0
            and pdata["bets"] >= min(EXTRA_BET_CHOICES)
        )

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if state.get("game_over") or player_id not in state["players"]:
            return []
        phase = state["phase"]
        if phase == "round_end":
            return [] if player_id in state["round_ready"] else ["next_round"]
        if phase == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if phase == "remove":
            return ["remove"] if (state.get("pending") or {}).get("player_id") == player_id else []
        if phase != "action" or state["current_turn"] != player_id:
            return []
        if state["players"][player_id]["status"] != "active":
            return []
        actions = ["buy", "sell"]
        if GamblersGame.can_double(state, player_id):
            actions.append("double")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not _ACTION_VALIDATOR.is_valid(action):
            return [], "无效的行动"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in GamblersGame.get_legal_actions(state, player_id):
            return [], "这个决定已经不可用"
        expected = {"type", "step"}
        if kind == "double":
            expected |= {"extra"}
        elif kind == "remove":
            expected |= {"card_ids"}
        if set(action) != expected:
            return [], "行动字段不正确"

        events: List[Dict] = []
        error: Optional[str] = None
        if kind == "next_round":
            state["round_ready"].append(player_id)
            _log(state, {"kind": "next_round", "player": player_id})
            events.append(_event("ready", {"player_id": player_id}))
            if len(state["round_ready"]) == len(state["turn_order"]):
                state["round"] += 1
                state["start_player"] = state["round_first_out"] or state["start_player"]
                _start_round(state, rng)
                events.append(_event("round_start", {"round": state["round"]}))
        elif kind == "confirm_end":
            state["ready"].append(player_id)
            _log(state, {"kind": "confirm_end", "player": player_id})
            events.append(_event("ready", {"player_id": player_id}))
            if len(state["ready"]) == len(state["turn_order"]):
                state["phase"] = "game_over"
                state["game_over"] = True
        elif kind == "buy":
            error = _resolve_buy(state, player_id, events, rng)
        elif kind == "sell":
            error = _resolve_sell(state, player_id, events, rng)
        elif kind == "double":
            error = _resolve_double(state, player_id, int(action["extra"]), events, rng)
        elif kind == "remove":
            error = _resolve_remove(state, player_id, list(action["card_ids"]), events)
        state["step"] += 1
        return events, error

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        order = sorted(state["player_meta"], key=lambda meta: meta.get("seat", 0))
        players = []
        for meta in order:
            pid = meta["player_id"]
            pdata = state["players"][pid]
            players.append({
                "player_id": pid,
                "name": meta.get("name"),
                "seat": meta.get("seat"),
                "is_bot": meta.get("is_bot"),
                "bets": pdata["bets"],
                "money": pdata["money"],
                "status": pdata["status"],
                "round_bet": pdata["round_bet"],
                "extra_bet": pdata["extra_bet"],
                "doubled": pdata["doubled"],
                "base_used": pdata["base_used"],
                "base": card_view(pdata["base"]) if pdata.get("base") and pid == viewer_id else None,
                "has_base": pdata.get("base") is not None,
                "leave_order": pdata["leave_order"],
                "round_result": pdata["round_result"],
            })
        status = market_status(state)
        hidden = list(state["deck"]) + list(state["black_swans"])
        for pid, pdata in state["players"].items():
            if pid != viewer_id and pdata.get("base") is not None:
                hidden.append(pdata["base"])
        hidden.sort(key=lambda entry: entry["id"])
        return {
            "game_id": GAME_ID,
            "you": viewer_id,
            "unknown_cards": [card_view(entry) for entry in hidden],
            "phase": state["phase"],
            "round": state["round"],
            "step": state["step"],
            "current_turn": state["current_turn"],
            "start_player": state["start_player"],
            "round_first_out": state["round_first_out"],
            "players": players,
            "market": [card_view(card) for card in state["market"]],
            "black_swan_count": len(state["black_swans"]),
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "pot": state["pot"],
            "volatility": {
                color: {
                    "side": state["volatility"][color],
                    "value": int(VOLATILITY[color][state["volatility"][color]]),
                    "low": int(VOLATILITY[color]["low"]),
                    "high": int(VOLATILITY[color]["high"]),
                }
                for color in COLORS
            },
            "counts": status["counts"],
            "thresholds": status["thresholds"],
            "crashed": status["crashed"],
            "dangerous": status["dangerous"],
            "pending": state.get("pending"),
            "can_double": GamblersGame.can_double(state, viewer_id),
            "history": state["history"],
            "last_action": state.get("last_action"),
            "last_round_summary": state.get("last_round_summary"),
            "round_ready": list(state["round_ready"]),
            "ready": list(state["ready"]),
            "final": state.get("final"),
            "winner": state.get("winner"),
            "game_over": state.get("game_over", False),
            "legal_actions": GamblersGame.get_legal_actions(state, viewer_id),
            "config": {"bet_value": BET_VALUE, "base_bonus": BASE_BONUS, "starting_bets": STARTING_BETS},
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        from game.gamblers_game_ai import choose_move

        action = choose_move(state, bot_id)
        if action and action["type"] not in ("next_round", "confirm_end"):
            action["delay_ms"] = 600
        return action

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return state

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return payload
