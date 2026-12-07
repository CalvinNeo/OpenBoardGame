from __future__ import annotations

from collections import Counter
from copy import deepcopy
from itertools import combinations_with_replacement
from typing import Dict, List, Optional, Tuple

from game.acquire import (
    BOARD_TILES,
    CHAIN_IDS,
    _adjacent_tiles,
    _chain_price,
    _neighbor_summary,
    _price_for_tier_size,
    _recount_chain_sizes,
    _stock_bonuses,
    _tile_play_status,
)


def _position(view: Dict) -> Dict:
    return {
        "board": {
            cell["tile"]: cell["owner"]
            for row in view["board_rows"]
            for cell in row
            if cell["owner"]
        },
        "chains": {chain["chain_id"]: dict(chain) for chain in view["chains"]},
        "players": {
            player["player_id"]: {
                "money": player["money"],
                "stocks": dict(player["stocks"]),
                "hand": list(player["hand_tiles"]),
            }
            for player in view["players"]
        },
        "turn_order": list(view["turn_order"]),
    }


def _financial_copy(position: Dict) -> Dict:
    return {
        **position,
        "chains": {chain_id: dict(chain) for chain_id, chain in position["chains"].items()},
        "players": {
            player_id: {**player, "stocks": dict(player["stocks"])}
            for player_id, player in position["players"].items()
        },
    }


def _quotes(position: Dict) -> Dict[str, Tuple[float, float]]:
    board = position["board"]
    empty_count = len(BOARD_TILES) - len(board)
    revival = min(0.4, max(0.0, (empty_count - 12) / 160))
    known_hand = {tile for player in position["players"].values() for tile in player["hand"]}
    quotes = {}
    for chain_id, chain in position["chains"].items():
        if not chain["active"]:
            price = _price_for_tier_size(chain["tier"], 2)
            quotes[chain_id] = (price * revival, revival * 0.5)
            continue
        frontier = {
            neighbor
            for tile, owner in board.items()
            if owner == chain_id
            for neighbor in _adjacent_tiles(tile)
            if neighbor not in board
        }
        frontier = {tile for tile in frontier if _tile_play_status(position, tile) == "legal"}
        growth = min(10, int(len(frontier) * 0.3 + len(frontier & known_hand) * 0.8))
        price = _chain_price(position, chain_id)
        future_price = _price_for_tier_size(chain["tier"], chain["size"] + growth)
        expected_price = price + (future_price - price) * 0.6
        quotes[chain_id] = (expected_price, 0.8 * expected_price / max(1, price))
    return quotes


def _equities(position: Dict, quotes: Optional[Dict] = None) -> Dict[str, float]:
    values = {}
    for player_id, player in position["players"].items():
        money = player["money"]
        values[player_id] = money + (0.25 * min(1200, money) if quotes is not None else 0)
    for chain_id, chain in position["chains"].items():
        if quotes is None:
            price = _chain_price(position, chain_id)
            bonus_factor = 1.0 if chain["active"] else 0.0
        else:
            price, bonus_factor = quotes[chain_id]
        for player_id, player in position["players"].items():
            values[player_id] += player["stocks"][chain_id] * price
        bonus_position = position
        if not chain["active"] and quotes is not None:
            bonus_position = {
                **position,
                "chains": {**position["chains"], chain_id: {**chain, "size": 2}},
            }
        for payout in _stock_bonuses(bonus_position, chain_id):
            values[payout["player_id"]] += payout["amount"] * bonus_factor
        if quotes is not None and chain["active"] and chain["available_shares"] > 0:
            for player_id, player in position["players"].items():
                opposition = max(
                    other["stocks"][chain_id]
                    for other_id, other in position["players"].items()
                    if other_id != player_id
                )
                lead = min(3, max(0, player["stocks"][chain_id] - opposition))
                values[player_id] += lead * price * 0.1
    return values


def _advantage(values: Dict[str, float], player_id: str) -> float:
    opponents = [value for other_id, value in values.items() if other_id != player_id]
    return values[player_id] - 0.75 * max(opponents) - 0.25 * sum(opponents) / len(opponents)


def _score(position: Dict, player_id: str, quotes: Optional[Dict] = None) -> float:
    return _advantage(_equities(position, quotes if quotes is not None else _quotes(position)), player_id)


def _hand_potential(position: Dict, player_id: str) -> float:
    if all(chain["active"] for chain in position["chains"].values()):
        return 0.0
    for tile in position["players"][player_id]["hand"]:
        summary = _neighbor_summary(position, tile)
        if tile not in position["board"] and summary["orphan_cluster"] and not summary["chain_neighbors"]:
            return 300.0
    return 0.0


def _buy_action(position: Dict, player_id: str, can_end: bool) -> Dict:
    quotes = _quotes(position)
    choices = [
        chain_id for chain_id in CHAIN_IDS
        if position["chains"][chain_id]["active"] and position["chains"][chain_id]["available_shares"] > 0
    ]
    best_score = float("-inf")
    best_picks: List[str] = []
    best_finish = None
    best_finish_score = (float("-inf"), float("-inf"))
    for count in range(4):
        for picks in combinations_with_replacement(choices, count):
            quantities = Counter(picks)
            if any(quantity > position["chains"][chain_id]["available_shares"] for chain_id, quantity in quantities.items()):
                continue
            cost = sum(_chain_price(position, chain_id) for chain_id in picks)
            if cost > position["players"][player_id]["money"]:
                continue
            trial = _financial_copy(position)
            trial["players"][player_id]["money"] -= cost
            for chain_id, quantity in quantities.items():
                trial["players"][player_id]["stocks"][chain_id] += quantity
                trial["chains"][chain_id]["available_shares"] -= quantity
            score = _score(trial, player_id, quotes)
            if score > best_score:
                best_score, best_picks = score, list(picks)
            if can_end:
                values = _equities(trial)
                margin = values[player_id] - max(value for other_id, value in values.items() if other_id != player_id)
                finish_score = (margin, values[player_id])
                if margin >= 0 and finish_score > best_finish_score:
                    best_finish_score, best_finish = finish_score, list(picks)
    return {
        "type": "buy_stocks",
        "chain_ids": best_finish if best_finish is not None else best_picks,
        "declare_end": best_finish is not None,
    }


def _apply_disposal(position: Dict, player_id: str, defunct: str, acquirer: str, price: int, action: Dict) -> None:
    player = position["players"][player_id]
    returned = player["stocks"][defunct] - action["hold"]
    player["money"] += action["sell"] * price
    player["stocks"][defunct] = action["hold"]
    player["stocks"][acquirer] += action["trade"]
    position["chains"][defunct]["available_shares"] += returned
    position["chains"][acquirer]["available_shares"] -= action["trade"]


def _disposal_action(position: Dict, player_id: str, defunct: str, acquirer: str, price: int, quotes: Dict) -> Dict:
    holdings = position["players"][player_id]["stocks"][defunct]
    max_trade = min(holdings // 2, position["chains"][acquirer]["available_shares"])
    best_action = {"type": "dispose_stock", "sell": holdings, "trade": 0, "hold": 0}
    best_score = float("-inf")
    for trade in range(max_trade + 1):
        for hold in range(holdings - trade * 2 + 1):
            action = {"type": "dispose_stock", "sell": holdings - trade * 2 - hold, "trade": trade, "hold": hold}
            trial = _financial_copy(position)
            _apply_disposal(trial, player_id, defunct, acquirer, price, action)
            score = _score(trial, player_id, quotes)
            if score > best_score:
                best_score, best_action = score, action
    return best_action


def _merged_position(position: Dict, pending: Dict, acquirer: str) -> Dict:
    trial = deepcopy(position)
    for tile, owner in list(trial["board"].items()):
        if owner in pending["chains"]:
            trial["board"][tile] = acquirer
    for tile in pending["absorbed_tiles"]:
        trial["board"][tile] = acquirer
    for chain_id in pending["chains"]:
        trial["chains"][chain_id]["active"] = chain_id == acquirer
    _recount_chain_sizes(trial)
    return trial


def _project_merger(position: Dict, pending: Dict, acquirer: str, first_defunct: Optional[str] = None) -> Dict:
    trial = _merged_position(position, pending, acquirer)
    remaining = pending.get("defunct_remaining") or [chain_id for chain_id in pending["chains"] if chain_id != acquirer]
    defuncts = sorted(remaining, key=lambda chain_id: (pending["chain_sizes"][chain_id], chain_id != first_defunct, chain_id))
    start = trial["turn_order"].index(pending["triggering_player_id"])
    order = trial["turn_order"][start:] + trial["turn_order"][:start]
    quotes = _quotes(trial)
    for defunct in defuncts:
        bonus_position = {
            **trial,
            "chains": {
                **trial["chains"],
                defunct: {**trial["chains"][defunct], "size": pending["chain_sizes"][defunct]},
            },
        }
        for payout in _stock_bonuses(bonus_position, defunct):
            trial["players"][payout["player_id"]]["money"] += payout["amount"]
        price = _chain_price(bonus_position, defunct)
        for player_id in order:
            if trial["players"][player_id]["stocks"][defunct] > 0:
                action = _disposal_action(trial, player_id, defunct, acquirer, price, quotes)
                _apply_disposal(trial, player_id, defunct, acquirer, price, action)
    return trial


def _founded_position(position: Dict, player_id: str, tiles: List[str], chain_id: str) -> Dict:
    trial = deepcopy(position)
    for tile in tiles:
        trial["board"][tile] = chain_id
    trial["chains"][chain_id]["active"] = True
    if trial["chains"][chain_id]["available_shares"] > 0:
        trial["players"][player_id]["stocks"][chain_id] += 1
    _recount_chain_sizes(trial)
    return trial


def _tile_score(position: Dict, player_id: str, tile: str) -> float:
    trial = deepcopy(position)
    trial["players"][player_id]["hand"].remove(tile)
    summary = _neighbor_summary(trial, tile)
    chains = summary["chain_neighbors"]
    tiles = [tile] + summary["orphan_cluster"]
    if len(chains) > 1:
        sizes = {chain_id: trial["chains"][chain_id]["size"] for chain_id in chains}
        pending = {"chains": chains, "chain_sizes": sizes, "absorbed_tiles": tiles, "triggering_player_id": player_id}
        projections = [
            _project_merger(trial, pending, chain_id)
            for chain_id in chains if sizes[chain_id] == max(sizes.values())
        ]
    elif not chains and summary["orphan_cluster"]:
        projections = [
            _founded_position(trial, player_id, tiles, chain_id)
            for chain_id in CHAIN_IDS if not trial["chains"][chain_id]["active"]
        ]
    else:
        for placed in tiles:
            trial["board"][placed] = chains[0] if chains else "orphan"
        _recount_chain_sizes(trial)
        projections = [trial]
    return max(_score(projected, player_id) + _hand_potential(projected, player_id) for projected in projections)


def choose_action(view: Dict) -> Optional[Dict]:
    player_id = view["you"]
    if view["game_over"] or not any(player["player_id"] == player_id for player in view["players"]):
        return None
    position = _position(view)
    pending = view.get("pending")
    if pending and pending["type"] == "merge" and pending.get("current_defunct"):
        if pending.get("current_player") != player_id:
            return None
        defunct, acquirer = pending["current_defunct"], pending["acquirer"]
        price = _price_for_tier_size(position["chains"][defunct]["tier"], pending["chain_sizes"][defunct])
        projected = _merged_position(position, pending, acquirer)
        return _disposal_action(projected, player_id, defunct, acquirer, price, _quotes(projected))
    if view["current_turn"] != player_id:
        return None
    if pending:
        scores = {}
        for chain_id in pending["options"]:
            if pending["type"] == "founding":
                trial = _founded_position(position, player_id, pending["cluster_tiles"], chain_id)
            elif pending.get("choice") == "acquirer":
                trial = _project_merger(position, pending, chain_id)
            else:
                trial = _project_merger(position, pending, pending["acquirer"], chain_id)
            scores[chain_id] = _score(trial, player_id)
        if scores:
            return {"type": "choose_chain", "chain_id": max(scores, key=scores.get)}
        return None
    if view["turn_stage"] == "play_tile":
        tiles = [tile for tile in position["players"][player_id]["hand"] if _tile_play_status(position, tile) == "legal"]
        if tiles:
            return {"type": "play_tile", "tile": max(tiles, key=lambda tile: _tile_score(position, player_id, tile))}
    if view["turn_stage"] == "buy":
        return _buy_action(position, player_id, view["can_end_game"])
    if view["turn_stage"] == "end_turn":
        values = _equities(position)
        return {"type": "end_turn", "declare_end": view["can_end_game"] and values[player_id] == max(values.values())}
    return None


def _hint_text(zh: str, en: str) -> Dict[str, str]:
    return {"zh": zh, "en": en}


def _hint_bonus(position: Dict, player_id: str, chain_id: str) -> int:
    return sum(payout["amount"] for payout in _stock_bonuses(position, chain_id) if payout["player_id"] == player_id)


def _hint_buy_position(position: Dict, player_id: str, picks: Tuple[str, ...]) -> Dict:
    trial = _financial_copy(position)
    for chain_id in picks:
        trial["players"][player_id]["money"] -= _chain_price(position, chain_id)
        trial["players"][player_id]["stocks"][chain_id] += 1
        trial["chains"][chain_id]["available_shares"] -= 1
    return trial


def _hint_candidates(view: Dict, position: Dict) -> List[Dict]:
    player_id = view["you"]
    pending = view.get("pending")
    ranked = []
    if pending and pending.get("current_defunct"):
        defunct, acquirer = pending["current_defunct"], pending["acquirer"]
        projected = _merged_position(position, pending, acquirer)
        quotes = _quotes(projected)
        holdings = position["players"][player_id]["stocks"][defunct]
        price = _price_for_tier_size(position["chains"][defunct]["tier"], pending["chain_sizes"][defunct])
        for trade in range(min(holdings // 2, position["chains"][acquirer]["available_shares"]) + 1):
            for hold in range(holdings - trade * 2 + 1):
                action = {"type": "dispose_stock", "trade": trade, "sell": holdings - trade * 2 - hold, "hold": hold}
                trial = _financial_copy(projected)
                _apply_disposal(trial, player_id, defunct, acquirer, price, action)
                ranked.append((_score(trial, player_id, quotes), action))
    elif pending:
        for chain_id in pending.get("options", []):
            if pending["type"] == "founding":
                trial = _founded_position(position, player_id, pending["cluster_tiles"], chain_id)
            elif pending.get("choice") == "acquirer":
                trial = _project_merger(position, pending, chain_id)
            else:
                trial = _project_merger(position, pending, pending["acquirer"], chain_id)
            ranked.append((_score(trial, player_id), {"type": "choose_chain", "chain_id": chain_id}))
    elif view["turn_stage"] == "play_tile":
        for tile in position["players"][player_id]["hand"]:
            if _tile_play_status(position, tile) == "legal":
                ranked.append((_tile_score(position, player_id, tile), {"type": "play_tile", "tile": tile}))
    elif view["turn_stage"] == "buy":
        choices = [chain_id for chain_id in CHAIN_IDS if position["chains"][chain_id]["active"] and position["chains"][chain_id]["available_shares"] > 0]
        quotes = _quotes(position)
        finishes = []
        for count in range(4):
            for picks in combinations_with_replacement(choices, count):
                if any(quantity > position["chains"][chain_id]["available_shares"] for chain_id, quantity in Counter(picks).items()):
                    continue
                if sum(_chain_price(position, chain_id) for chain_id in picks) > position["players"][player_id]["money"]:
                    continue
                trial = _hint_buy_position(position, player_id, picks)
                ranked.append((_score(trial, player_id, quotes), {"type": "buy_stocks", "chain_ids": list(picks), "declare_end": False}))
                if view["can_end_game"]:
                    values = _equities(trial)
                    margin = values[player_id] - max(value for other_id, value in values.items() if other_id != player_id)
                    if margin >= 0:
                        finishes.append(((margin, values[player_id]), {"type": "buy_stocks", "chain_ids": list(picks), "declare_end": True}))
        ranked.sort(key=lambda entry: entry[0], reverse=True)
        actions = [entry[1] for entry in ranked[:3]]
        if finishes:
            actions.insert(0, max(finishes, key=lambda entry: entry[0])[1])
        return actions[:3]
    elif view["turn_stage"] == "end_turn":
        values = _equities(position)
        return [{"type": "end_turn", "declare_end": view["can_end_game"] and values[player_id] == max(values.values())}]
    ranked.sort(key=lambda entry: entry[0], reverse=True)
    return [entry[1] for entry in ranked[:3]]


def _hint_stock_reason(position: Dict, trial: Dict, player_id: str, chain_id: str) -> Dict[str, str]:
    name = position["chains"][chain_id]["name"]
    before = position["players"][player_id]["stocks"][chain_id]
    after = trial["players"][player_id]["stocks"][chain_id]
    previous_bonus = _hint_bonus(position, player_id, chain_id)
    next_bonus = _hint_bonus(trial, player_id, chain_id)
    return _hint_text(
        f"{name} 持股从 {before} 变为 {after}。按其余股东目前持股、若此刻结算，你的股东奖金从 ${previous_bonus:,} 变为 ${next_bonus:,}，后续交易仍可能改变排名。",
        f"Your {name} holding changes from {before} to {after}. If settled with other holdings unchanged, your shareholder bonus changes from ${previous_bonus:,} to ${next_bonus:,}. Later trades can change the standings.",
    )


def _hint_details(view: Dict, position: Dict, action: Dict) -> Tuple[Dict, List[Dict]]:
    player_id = view["you"]
    player = position["players"][player_id]
    chains = position["chains"]
    pending = view.get("pending") or {}
    reasons = []
    if action["type"] == "end_turn":
        title = _hint_text("结束并结算" if action["declare_end"] else "结束回合", "End and score" if action["declare_end"] else "End turn")
        reasons.append(_hint_text("当前回合的操作已完成，下一步是结束回合；是否主动终局仍取决于允许条件与完整清算后的排名。", "Your turn's operations are complete. Finish the turn, with any optional ending based on eligibility and fully settled standings."))
        return title, reasons
    if action["type"] == "play_tile":
        tile = action["tile"]
        summary = _neighbor_summary(position, tile)
        neighbors = summary["chain_neighbors"]
        size = 1 + len(summary["orphan_cluster"])
        if len(neighbors) > 1:
            survivors = [chain_id for chain_id in neighbors if chains[chain_id]["size"] == max(chains[entry]["size"] for entry in neighbors)]
            merger = {"chains": neighbors, "chain_sizes": {chain_id: chains[chain_id]["size"] for chain_id in neighbors}, "absorbed_tiles": [tile] + summary["orphan_cluster"], "triggering_player_id": player_id}
            acquirer = max(survivors, key=lambda chain_id: _score(_project_merger(position, merger, chain_id), player_id))
            names = ", ".join(f"{chains[chain_id]['name']} ({chains[chain_id]['size']})" for chain_id in neighbors)
            bonus = sum(_hint_bonus(position, player_id, chain_id) for chain_id in neighbors if chain_id != acquirer)
            reasons.append(_hint_text(f"连接 {names}。{'最大规模并列，之后可选择 ' if len(survivors) > 1 else '存续公司为 '}{chains[acquirer]['name']}。", f"Connects {names}. {('The largest chains tie, so you can then choose ' if len(survivors) > 1 else 'The survivor is ')}{chains[acquirer]['name']}."))
            reasons.append(_hint_text(f"若 {chains[acquirer]['name']} 存续，按当前持股，被收购公司的奖金合计给你 ${bonus:,}，之后还可卖股、2:1 换股或保留。存续公司银行现有 {chains[acquirer]['available_shares']} 股，换股机会取决于股东顺序。", f"If {chains[acquirer]['name']} survives, current acquired-chain holdings pay you ${bonus:,} in bonuses before you sell, exchange 2:1 or keep shares. The survivor bank has {chains[acquirer]['available_shares']} shares, so exchange opportunities depend on shareholder order."))
            return _hint_text(f"放置 {tile} · 触发并购", f"Place {tile} · Trigger merger"), reasons
        if neighbors:
            chain_id = neighbors[0]
            entry = chains[chain_id]
            after = entry["size"] + size
            old_price, new_price = _chain_price(position, chain_id), _price_for_tier_size(entry["tier"], after)
            rival = max(other["stocks"][chain_id] for other_id, other in position["players"].items() if other_id != player_id)
            reasons.append(_hint_text(f"{entry['name']} 从 {entry['size']} 扩张到 {after} 块，每股从 ${old_price:,} 变为 ${new_price:,}。你持有 {player['stocks'][chain_id]} 股，持股最多的对手有 {rival} 股，也会从涨价受益。", f"{entry['name']} grows from {entry['size']} to {after} tiles, changing its price from ${old_price:,} to ${new_price:,}. You own {player['stocks'][chain_id]} shares and the largest rival holds {rival}, so opponents also benefit from growth."))
            if entry["size"] < 11 <= after:
                reasons.append(_hint_text("本次扩张达到安全公司(🔒)门槛，此后不能被收购，可以保护投资，但也关闭了靠它被并购套现的机会。", "This reaches the Safe chain (🔒) threshold. It protects the investment from acquisition but removes future acquisition cash-out opportunities for this chain."))
            return _hint_text(f"放置 {tile} · 扩张 {entry['name']}", f"Place {tile} · Expand {entry['name']}"), reasons
        if summary["orphan_cluster"]:
            options = [chain_id for chain_id in CHAIN_IDS if not chains[chain_id]["active"]]
            best = max(options, key=lambda chain_id: _score(_founded_position(position, player_id, [tile] + summary["orphan_cluster"], chain_id), player_id))
            free = int(chains[best]["available_shares"] > 0)
            reasons.append(_hint_text(f"连成 {size} 块，可创立未启用的公司。优先考虑 {chains[best]['name']}，已有 {player['stocks'][best]} 股，创立后可再得 {free} 股免费股；公司选择会在落子后单独确认。", f"Forms a {size}-tile cluster and lets you found an inactive chain. Consider {chains[best]['name']}: you already hold {player['stocks'][best]} shares and founding grants {free} free share. The company is chosen separately after placement."))
            return _hint_text(f"放置 {tile} · 创立公司", f"Place {tile} · Found a chain"), reasons
        followups = [entry for entry in player["hand"] if entry != tile and entry in _adjacent_tiles(tile)]
        reasons.append(_hint_text("当前位置不接触公司，暂不抬高对手股票价值。" + (f"你还持有相邻的 {', '.join(followups)}，有机会在之后连成新公司，但对手可能改变局面。" if followups else "这是保留扩张与并购选择的过渡落子，并不会立即获得免费股票。"), "This position touches no chain and does not immediately raise opponents' stock value. " + (f"Your adjacent tiles {', '.join(followups)} could later found a chain, although opponents may change the board." if followups else "It is a setup move that keeps future growth and merger options open, not an immediate free share.")))
        return _hint_text(f"放置 {tile} · 布局独立板块", f"Place {tile} · Set up an independent tile"), reasons
    if action["type"] == "choose_chain":
        chain_id = action["chain_id"]
        entry = chains[chain_id]
        if pending["type"] == "founding":
            trial = _founded_position(position, player_id, pending["cluster_tiles"], chain_id)
            free = trial["players"][player_id]["stocks"][chain_id] - player["stocks"][chain_id]
            reasons.append(_hint_text(f"创立后规模 {trial['chains'][chain_id]['size']}，股价 ${_chain_price(trial, chain_id):,}，你获得 {free} 股免费股，已有的 {player['stocks'][chain_id]} 股也重新有效。", f"Founding creates size {trial['chains'][chain_id]['size']} at ${_chain_price(trial, chain_id):,} per share, grants {free} free share, and reactivates your {player['stocks'][chain_id]} retained shares."))
            reasons.append(_hint_stock_reason(position, trial, player_id, chain_id))
            return _hint_text(f"创立 {entry['name']}", f"Found {entry['name']}"), reasons
        acquirer = chain_id if pending.get("choice") == "acquirer" else pending["acquirer"]
        defuncts = [other for other in pending["chains"] if other != acquirer] if pending.get("choice") == "acquirer" else [chain_id]
        bonus = sum(_hint_bonus(position, player_id, other) for other in defuncts)
        holdings = sum(player["stocks"][other] for other in defuncts)
        reasons.append(_hint_text(f"本次被收购公司的当前持股合计 {holdings} 股，按当前股东排名可获奖金 ${bonus:,}。{chains[acquirer]['name']} 将存续，你已有 {player['stocks'][acquirer]} 股，银行还有 {chains[acquirer]['available_shares']} 股可供换入。", f"You hold {holdings} shares across the chains being resolved, with ${bonus:,} in bonuses at current standings. {chains[acquirer]['name']} survives: you own {player['stocks'][acquirer]} shares and its bank has {chains[acquirer]['available_shares']} available for exchange."))
        reasons.append(_hint_text("这个排序同时比较奖金、你的存续股权和最强对手的收益。多重并购先处理哪家公司，会改变有限存续股被换走的顺序。", "The ranking weighs bonuses, your survivor stake and the strongest rival's benefit. In multiple acquisitions, resolution order changes who can use the limited survivor supply first."))
        return _hint_text(f"{'保留' if pending.get('choice') == 'acquirer' else '优先结算'} {entry['name']}", f"{'Keep' if pending.get('choice') == 'acquirer' else 'Resolve first:'} {entry['name']}"), reasons
    if action["type"] == "dispose_stock":
        defunct, acquirer = pending["current_defunct"], pending["acquirer"]
        price = _price_for_tier_size(chains[defunct]["tier"], pending["chain_sizes"][defunct])
        old_shares = action["trade"] * 2
        proceeds = action["sell"] * price
        reasons.append(_hint_text(f"送出 {old_shares} 股 {chains[defunct]['name']} 换入 {action['trade']} 股 {chains[acquirer]['name']}；另卖 {action['sell']} 股得 ${proceeds:,}，保留 {action['hold']} 股。现金变为 ${player['money'] + proceeds:,}，奖金已在分配前到账，不会再次计入。", f"Give {old_shares} {chains[defunct]['name']} shares to receive {action['trade']} {chains[acquirer]['name']} shares, sell {action['sell']} for ${proceeds:,}, and keep {action['hold']}. Cash becomes ${player['money'] + proceeds:,}. Bonuses were already paid and are not counted again."))
        projected = _merged_position(position, pending, acquirer)
        trial = _financial_copy(projected)
        _apply_disposal(trial, player_id, defunct, acquirer, price, action)
        reasons.append(_hint_stock_reason(projected, trial, player_id, acquirer))
        reasons.append(_hint_text(f"最多能换入 {min(player['stocks'][defunct] // 2, chains[acquirer]['available_shares'])} 股新股。保留旧股只在公司重新创立后可能恢复价值，终局未启用公司的股票价值为零；卖股则为后续投资留现金。", f"At most {min(player['stocks'][defunct] // 2, chains[acquirer]['available_shares'])} new shares can be received. Kept stock may regain value only if the chain is re-founded and is worthless at the end if inactive. Selling preserves cash for later investment."))
        return _hint_text(f"换出 {old_shares} · 卖出 {action['sell']} · 保留 {action['hold']}", f"Exchange {old_shares} old · Sell {action['sell']} · Keep {action['hold']}"), reasons
    picks = tuple(action.get("chain_ids", []))
    trial = _hint_buy_position(position, player_id, picks)
    cost = player["money"] - trial["players"][player_id]["money"]
    selection = ", ".join(f"{chains[chain_id]['name']} ×{quantity}" for chain_id, quantity in Counter(picks).items())
    title = _hint_text(f"买入 {selection}" if picks else "跳过买股，保留现金", f"Buy {selection}" if picks else "Skip buying and keep cash")
    reasons.append(_hint_text(f"本次共 {len(picks)}/3 股，花费 ${cost:,}，剩余现金 ${trial['players'][player_id]['money']:,}。" + ("结束回合才会实际购买。" if picks else "此备选保留现金，不必为了买满三股而花钱，应与其他推荐的股权收益比较。"), f"Buy {len(picks)}/3 shares for ${cost:,}, leaving ${trial['players'][player_id]['money']:,} cash. " + ("Purchases are committed only when ending the turn." if picks else "This alternative preserves cash. Do not spend just to fill the limit, and compare it with the equity gains of other options.")))
    for chain_id in Counter(picks):
        reasons.append(_hint_stock_reason(position, trial, player_id, chain_id))
    if action.get("declare_end"):
        values = _equities(trial)
        rival = max(value for other_id, value in values.items() if other_id != player_id)
        margin = int(values[player_id] - rival)
        title = _hint_text(f"{'买入 ' + selection + '，然后' if picks else ''}结束并结算", f"{'Buy ' + selection + ', then end' if picks else 'End and score'}")
        reasons.append(_hint_text(f"按当前全部持股精确结算：你为 ${int(values[player_id]):,}，最强对手 ${int(rival):,}，{'并列获胜' if margin == 0 else '领先 $' + format(margin, ',')}。现在结束可锁定这一结果，继续玩则有变数。", f"Exact settlement of current holdings gives you ${int(values[player_id]):,} versus the strongest rival's ${int(rival):,}, {'a shared win' if margin == 0 else 'a lead of $' + format(margin, ',')}. Ending locks this result, while continued play can change it."))
    elif view["can_end_game"]:
        values = _equities(trial)
        margin = int(values[player_id] - max(value for other_id, value in values.items() if other_id != player_id))
        reasons.append(_hint_text(f"此方案若立即终局，你与最强对手的差额为 ${margin:,}。这是继续游戏的备选，仍可争取扩张、股东奖金或并购，终局按钮可用不代表必须结束。", f"Ending immediately after this plan leaves a ${margin:,} margin against the strongest rival. This is an alternative that continues play for growth, bonuses or mergers. An available ending is optional, not mandatory."))
    return title, reasons


def build_hints(view: Dict) -> Dict:
    player_id = view["you"]
    players = {player["player_id"]: player for player in view["players"]}
    pending = view.get("pending") or {}
    actor = pending.get("current_player") or pending.get("triggering_player_id") or view.get("current_turn")
    model = {"status": "waiting", "items": [], "notes": [], "actor_id": actor}
    if view["game_over"]:
        winners = ", ".join(players[winner]["name"] for winner in view["winner"] if winner in players)
        model.update(status="finished", summary=_hint_text(f"游戏已结束，获胜者：{winners}。现在可查看各玩家的最终现金，不再有可执行的落子或交易。", f"Game over. Winner(s): {winners}. Review final cash standings. No tile or stock action remains."))
        return model
    if player_id not in players:
        model.update(status="spectator", summary=_hint_text("你正在旁观，可以查看公开棋盘、现金和持股，但没有可操作的私人手牌或股东决策。", "You are spectating. Inspect the public board, cash and stock holdings, but you have no private rack or shareholder decision."))
        return model
    if actor != player_id:
        actor_name = players.get(actor, {}).get("name", actor or "—")
        model["summary"] = _hint_text(f"现在等待 {actor_name} 决策，你暂时不能落子、买股或代替对方处理股票。", f"Wait for {actor_name}'s decision. You cannot place, buy or allocate another player's stock now.")
        if pending.get("current_defunct"):
            defunct = pending["current_defunct"]
            holding = players[player_id]["stocks"].get(defunct, 0)
            remaining = (pending.get("dispose_order") or [])[pending.get("dispose_index", 0):]
            upcoming = player_id in remaining
            reason = _hint_text(f"你仍有 {holding} 股被收购公司股票。轮到你时，能换入的新股库存可能已被前面的股东减少，届时再决定换股、出售或保留。", f"You hold {holding} acquired-chain shares and still have an allocation ahead. Earlier shareholders may reduce survivor supply, so decide only when your step becomes active.") if upcoming else _hint_text(f"你目前保留 {holding} 股旧股，但本公司已经没有你的待决分配步骤。观察并购完成，等待你的回合或下一家公司。", f"You currently retain {holding} old shares, but have no remaining allocation step for this chain. Watch the merger and wait for your own turn or the next chain.")
            model["items"] = [{"priority": 1, "action": None, "title": _hint_text("先观察并购与银行库存", "Watch the merger and bank supply"), "reasons": [reason]}]
        else:
            model["items"] = [{"priority": 1, "action": None, "title": _hint_text("先检查自己的股东排名", "Review your shareholder standings"), "reasons": [_hint_text(f"你有现金(💵) ${players[player_id]['money']:,}。利用公开的 Portfolios 比较自己与对手的持股，等到自己回合再决定，避免把别人的决策当成可执行建议。", f"You have Cash (💵) ${players[player_id]['money']:,}. Compare public portfolios with your own holdings while waiting, but defer decisions until your turn.")]}]
        return model
    position = _position(view)
    phase = _hint_text("处理被收购股票", "allocate acquired stock") if pending.get("current_defunct") else _hint_text("选择公司", "choose a company") if pending else _hint_text("放置一块合法手牌", "place one legal tile") if view["turn_stage"] == "play_tile" else _hint_text("购买零至三股并结束回合", "buy zero to three shares and end your turn")
    model.update(status="ready", summary=_hint_text(f"当前可以{phase['zh']}。现金(💵) ${players[player_id]['money']:,}，以下方案按当前局势排序，每项都是独立备选，不是依次执行。", f"You can {phase['en']} now. Cash (💵): ${players[player_id]['money']:,}. Options are ranked for this position and are alternatives, not a sequence."))
    for priority, action in enumerate(_hint_candidates(view, position), 1):
        title, reasons = _hint_details(view, position, action)
        model["items"].append({"priority": priority, "action": action, "title": title, "reasons": reasons})
    model["notes"] = [
        _hint_text("优先级沿用本游戏战略 AI 的启发式评估，权衡相对最强对手的资产、股东奖金、可见扩张机会与现金储备，并非必胜或最优保证。", "Priorities use this game's strategic-AI heuristics, weighing assets relative to the strongest rival, shareholder bonuses, visible growth and cash reserves. They are not a guarantee of optimal play or victory."),
        _hint_text("只使用公开局面和你自己的手牌，不读取对手手牌或未来抽牌。未提交的买股与分配不会视为已执行，Hint 不会自动行动。", "Only the public position and your own tiles are used, never opponents' hidden racks or future draws. Unsubmitted plans are not treated as completed, and Hint never plays for you."),
    ]
    return model
