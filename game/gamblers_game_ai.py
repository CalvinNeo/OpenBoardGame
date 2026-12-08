"""赌狗的游戏 —— 启发式 bot。

只使用公开信息：市场、波动卡、底池、弃牌堆数量、其它玩家的赌注与状态，以及
「牌组里还剩哪些卡」这一公开可推信息（不读取牌堆顺序）。用蒙特卡洛抽样估计
增持与抛售各自的失败概率和收益，再比较期望值。
"""
import random
from typing import Dict, List, Optional, Tuple

from game.gamblers_game import BASE_BONUS, BET_VALUE, COLORS, GamblersGame, market_status, thresholds

SAMPLES = 60
FAIL_COST_PER_BET = float(BET_VALUE)
CONTINUE_DISCOUNT = 0.75
RISK_LIMIT = 0.30
RISK_LIMIT_LAST_TOKEN = 0.15
SELL_RISK_LIMIT = 0.45
DOUBLE_RISK_LIMIT = 0.10
TARGET_INCOME = 8


def _unknown_pool(state: Dict, bot_id: str) -> List[Dict]:
    """Every card the bot cannot see, sorted by id so the deck order never leaks."""
    cards = list(state["deck"]) + list(state["black_swans"])
    for pid, pdata in state["players"].items():
        if pid != bot_id and pdata.get("base") is not None:
            cards.append(pdata["base"])
    cards.sort(key=lambda card: card["id"])
    return cards


def _limits_after_flip(state: Dict, color: Optional[str]) -> Dict[str, int]:
    limits = thresholds(state)
    if color:
        from game.gamblers_game import VOLATILITY

        side = "high" if state["volatility"][color] == "low" else "low"
        limits[color] = int(VOLATILITY[color][side])
    return limits


def _crashed(counts: Dict[str, int], limits: Dict[str, int], offset: Optional[Dict[str, int]]) -> int:
    adjusted = dict(counts)
    if offset:
        for color, amount in offset.items():
            adjusted[color] = max(0, adjusted[color] - amount)
    return sum(1 for color in COLORS if adjusted[color] > limits[color])


def _add(counts: Dict[str, int], card: Dict) -> Dict[str, int]:
    result = dict(counts)
    for color, amount in card["stickers"].items():
        result[color] += amount
    return result


def _income(market_cards: int, remaining: int, base_used: bool, extra_bet: int) -> int:
    base_income = market_cards // max(1, remaining)
    base_bonus = 0 if base_used else BASE_BONUS
    return (base_income + base_bonus) * (1 + extra_bet)


def _estimate(state: Dict, bot_id: str, rng: random.Random) -> Dict[str, float]:
    pdata = state["players"][bot_id]
    base = pdata.get("base")
    offset = dict(base["stickers"]) if base else None
    remaining = sum(1 for pid in state["turn_order"] if state["players"][pid]["status"] == "active")
    pool = _unknown_pool(state, bot_id)
    counts = market_status(state)["counts"]
    market_cards = len(state["market"])
    swans_left = len(state["black_swans"])
    last_one = remaining == 1

    buy_fail = buy_retire = 0
    sell_fail = 0
    income_buy_retire = 0.0
    income_sell = 0.0
    continue_value = 0.0
    samples = max(1, min(SAMPLES, len(pool)))
    for _ in range(samples):
        drawn = rng.sample(pool, min(len(pool), 3)) if pool else []
        first = drawn[0] if drawn else None
        second = drawn[1] if len(drawn) > 1 else None
        # ---- 增持：摸 1 张，危险则打出底仓，再翻 1 张黑天鹅事件
        if first is not None:
            limits = _limits_after_flip(state, first.get("flip"))
            after_draw = _add(counts, first)
            if _crashed(after_draw, limits, None) >= 2:
                if offset is None or _crashed(after_draw, limits, offset) >= 2:
                    buy_fail += 1
                elif second is not None and swans_left > 0:
                    after_swan = _add(after_draw, second)
                    if _crashed(after_swan, limits, offset) >= 2:
                        buy_fail += 1
                    else:
                        buy_retire += 1
                        income_buy_retire += _income(market_cards + 2, remaining, True, pdata["extra_bet"])
                else:
                    buy_retire += 1
                    income_buy_retire += _income(market_cards + 1, remaining, True, pdata["extra_bet"])
            else:
                continue_value += _income(market_cards + 1, remaining, pdata["base_used"], pdata["extra_bet"])
        # ---- 抛售：翻 1 张（最后一名玩家翻全部）黑天鹅事件
        swan_count = swans_left if last_one else min(1, swans_left)
        limits = thresholds(state)
        after_sell = dict(counts)
        for index in range(swan_count):
            card = drawn[index] if index < len(drawn) else None
            if card is not None:
                after_sell = _add(after_sell, card)
        market_after_sell = market_cards + swan_count
        income = _income(market_after_sell, remaining, pdata["base_used"], pdata["extra_bet"])
        if _crashed(after_sell, limits, None) < 2:
            income_sell += income
        elif offset is not None and _crashed(after_sell, limits, offset) < 2:
            income_sell += income
        else:
            sell_fail += 1

    total = float(samples)
    fail_cost = FAIL_COST_PER_BET * max(1, pdata["round_bet"]) + 1.0
    p_fail_buy = buy_fail / total
    p_retire_buy = buy_retire / total
    p_continue = max(0.0, 1.0 - p_fail_buy - p_retire_buy)
    p_fail_sell = sell_fail / total
    income_sell_avg = income_sell / total
    buy_value = (
        p_retire_buy * (income_buy_retire / total)
        + p_continue * CONTINUE_DISCOUNT * (continue_value / total)
        - p_fail_buy * fail_cost
    )
    sell_value = (1.0 - p_fail_sell) * income_sell_avg - p_fail_sell * fail_cost
    return {
        "p_fail_buy": p_fail_buy,
        "p_fail_sell": p_fail_sell,
        "buy_value": buy_value,
        "sell_value": sell_value,
    }


def _choose_removals(state: Dict, count: int) -> List[str]:
    status = market_status(state)
    counts, limits = status["counts"], status["thresholds"]

    def pressure(card: Dict) -> float:
        return sum(amount * counts[color] / max(1, limits[color]) for color, amount in card["stickers"].items())

    ordered = sorted(state["market"], key=lambda card: (-pressure(card), card["id"]))
    return [card["id"] for card in ordered[:count]]


def choose_move(state: Dict, bot_id: str) -> Optional[Dict]:
    legal = GamblersGame.get_legal_actions(state, bot_id)
    if not legal:
        return None
    step = state["step"]
    if "next_round" in legal:
        return {"type": "next_round", "step": step}
    if "confirm_end" in legal:
        return {"type": "confirm_end", "step": step}
    if "remove" in legal:
        pending = state.get("pending") or {}
        return {"type": "remove", "step": step, "card_ids": _choose_removals(state, pending.get("count", 0))}

    rng = random.Random("%s:%s:%s" % (state["round"], step, bot_id))
    estimate = _estimate(state, bot_id, rng)
    pdata = state["players"][bot_id]
    remaining = sum(1 for pid in state["turn_order"] if state["players"][pid]["status"] == "active")
    swans_left = len(state["black_swans"])
    swan_count = swans_left if remaining == 1 else min(1, swans_left)
    income_now = _income(len(state["market"]) + swan_count, remaining, pdata["base_used"], pdata["extra_bet"])
    if remaining == 1:
        return {"type": "sell", "step": step}
    risk_limit = RISK_LIMIT if pdata["bets"] >= 2 else RISK_LIMIT_LAST_TOKEN
    buy_ok = estimate["p_fail_buy"] <= risk_limit
    sell_ok = estimate["p_fail_sell"] <= SELL_RISK_LIMIT
    wants_buy = buy_ok and (not sell_ok or income_now < TARGET_INCOME)
    if wants_buy and "double" in legal and pdata["bets"] >= 2 and estimate["p_fail_buy"] <= DOUBLE_RISK_LIMIT:
        extra = 2 if pdata["bets"] >= 3 and estimate["p_fail_buy"] <= DOUBLE_RISK_LIMIT / 2 else 1
        return {"type": "double", "step": step, "extra": extra}
    return {"type": "buy" if wants_buy else "sell", "step": step}
