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


def _hint_details(view: Dict, position: Dict, action: Dict) -> Tuple[Dict, List[Dict]]:
    player_id = view["you"]
    player = position["players"][player_id]
    chains = position["chains"]
    pending = view.get("pending") or {}
    reasons = []
    if action["type"] == "end_turn":
        title = _hint_text("结束并结算" if action["declare_end"] else "结束回合", "End and score" if action["declare_end"] else "End turn")
        reasons.append(_hint_text("这一步没有别的操作了。", "There is nothing else to do this turn."))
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
            reasons.append(_hint_text(f"连接 {names}，{chains[acquirer]['name']} 存续；按现在的持股你可拿 ${bonus:,} 奖金，它的银行还有 {chains[acquirer]['available_shares']} 股。", f"Connects {names} with {chains[acquirer]['name']} surviving: ${bonus:,} in bonuses at current holdings, and its bank has {chains[acquirer]['available_shares']} shares."))
            return _hint_text(f"放置 {tile} · 触发并购", f"Place {tile} · Trigger merger"), reasons
        if neighbors:
            chain_id = neighbors[0]
            entry = chains[chain_id]
            after = entry["size"] + size
            old_price, new_price = _chain_price(position, chain_id), _price_for_tier_size(entry["tier"], after)
            rival = max(other["stocks"][chain_id] for other_id, other in position["players"].items() if other_id != player_id)
            safe_zh = "此后它不能再被收购。" if entry["size"] < 11 <= after else ""
            safe_en = " It can no longer be acquired." if entry["size"] < 11 <= after else ""
            reasons.append(_hint_text(f"{entry['name']} 长到 {after} 块，每股 ${old_price:,} → ${new_price:,}；你持 {player['stocks'][chain_id]} 股，最强的对手持 {rival} 股。{safe_zh}", f"{entry['name']} grows to {after} tiles, ${old_price:,} → ${new_price:,} per share; you own {player['stocks'][chain_id]} and the top rival holds {rival}.{safe_en}"))
            return _hint_text(f"放置 {tile} · 扩张 {entry['name']}", f"Place {tile} · Expand {entry['name']}"), reasons
        if summary["orphan_cluster"]:
            options = [chain_id for chain_id in CHAIN_IDS if not chains[chain_id]["active"]]
            best = max(options, key=lambda chain_id: _score(_founded_position(position, player_id, [tile] + summary["orphan_cluster"], chain_id), player_id))
            free = int(chains[best]["available_shares"] > 0)
            reasons.append(_hint_text(f"连成 {size} 块，创立 {chains[best]['name']} 可再得 {free} 股免费股（你已有 {player['stocks'][best]} 股）。", f"Forms a {size}-tile cluster, and founding {chains[best]['name']} gives you {free} free share on top of your {player['stocks'][best]}."))
            return _hint_text(f"放置 {tile} · 创立公司", f"Place {tile} · Found a chain"), reasons
        followups = [entry for entry in player["hand"] if entry != tile and entry in _adjacent_tiles(tile)]
        reasons.append(_hint_text(
            "这块不接触公司，不抬高对手股价。" + (f"你手里的 {', '.join(followups)} 之后可能和它连成新公司。" if followups else ""),
            "It touches no chain, so it does not raise opponents' stock prices." + (f" Your {', '.join(followups)} could later join it to found a chain." if followups else ""),
        ))
        return _hint_text(f"放置 {tile} · 布局独立板块", f"Place {tile} · Set up an independent tile"), reasons
    if action["type"] == "choose_chain":
        chain_id = action["chain_id"]
        entry = chains[chain_id]
        if pending["type"] == "founding":
            trial = _founded_position(position, player_id, pending["cluster_tiles"], chain_id)
            free = trial["players"][player_id]["stocks"][chain_id] - player["stocks"][chain_id]
            reasons.append(_hint_text(f"规模 {trial['chains'][chain_id]['size']}，每股 ${_chain_price(trial, chain_id):,}；你得 {free} 股免费股，已有的 {player['stocks'][chain_id]} 股重新有效。", f"Size {trial['chains'][chain_id]['size']} at ${_chain_price(trial, chain_id):,} per share: {free} free share, and your {player['stocks'][chain_id]} retained shares count again."))
            return _hint_text(f"创立 {entry['name']}", f"Found {entry['name']}"), reasons
        acquirer = chain_id if pending.get("choice") == "acquirer" else pending["acquirer"]
        defuncts = [other for other in pending["chains"] if other != acquirer] if pending.get("choice") == "acquirer" else [chain_id]
        bonus = sum(_hint_bonus(position, player_id, other) for other in defuncts)
        holdings = sum(player["stocks"][other] for other in defuncts)
        reasons.append(_hint_text(f"你持有的 {holdings} 股可拿 ${bonus:,} 奖金；{chains[acquirer]['name']} 存续，你已有 {player['stocks'][acquirer]} 股，银行还有 {chains[acquirer]['available_shares']} 股。", f"Your {holdings} shares pay ${bonus:,} in bonuses; {chains[acquirer]['name']} survives, you own {player['stocks'][acquirer]} and its bank has {chains[acquirer]['available_shares']} shares."))
        return _hint_text(f"{'保留' if pending.get('choice') == 'acquirer' else '优先结算'} {entry['name']}", f"{'Keep' if pending.get('choice') == 'acquirer' else 'Resolve first:'} {entry['name']}"), reasons
    if action["type"] == "dispose_stock":
        defunct, acquirer = pending["current_defunct"], pending["acquirer"]
        price = _price_for_tier_size(chains[defunct]["tier"], pending["chain_sizes"][defunct])
        old_shares = action["trade"] * 2
        proceeds = action["sell"] * price
        reasons.append(_hint_text(f"送 {old_shares} 股 {chains[defunct]['name']} 换 {action['trade']} 股 {chains[acquirer]['name']}，卖 {action['sell']} 股得 ${proceeds:,}，留 {action['hold']} 股；奖金已到账。", f"Give {old_shares} {chains[defunct]['name']} shares for {action['trade']} {chains[acquirer]['name']}, sell {action['sell']} for ${proceeds:,} and keep {action['hold']}; bonuses are already paid."))
        return _hint_text(f"换出 {old_shares} · 卖出 {action['sell']} · 保留 {action['hold']}", f"Exchange {old_shares} old · Sell {action['sell']} · Keep {action['hold']}"), reasons
    picks = tuple(action.get("chain_ids", []))
    trial = _hint_buy_position(position, player_id, picks)
    cost = player["money"] - trial["players"][player_id]["money"]
    selection = ", ".join(f"{chains[chain_id]['name']} ×{quantity}" for chain_id, quantity in Counter(picks).items())
    cash = trial["players"][player_id]["money"]
    title = _hint_text(f"买入 {selection}" if picks else "跳过买股，保留现金", f"Buy {selection}" if picks else "Skip buying and keep cash")
    reasons = [_hint_text(f"花 ${cost:,}，剩 ${cash:,} 现金。", f"Costs ${cost:,}, leaving ${cash:,} cash.")]
    if action.get("declare_end"):
        values = _equities(trial)
        rival = max(value for other_id, value in values.items() if other_id != player_id)
        margin = int(values[player_id] - rival)
        title = _hint_text(f"{'买入 ' + selection + '，然后' if picks else ''}结束并结算", f"{'Buy ' + selection + ', then end' if picks else 'End and score'}")
        reasons = [_hint_text(f"按现在的持股结算：你 ${int(values[player_id]):,}，最强对手 ${int(rival):,}，{'并列获胜' if margin == 0 else '领先 $' + format(margin, ',')}；还剩 ${cash:,} 现金。", f"Exact settlement of current holdings: you ${int(values[player_id]):,} against the strongest rival's ${int(rival):,}, {'a shared win' if margin == 0 else 'a lead of $' + format(margin, ',')}, with ${cash:,} cash left.")]
    elif view["can_end_game"]:
        values = _equities(trial)
        margin = int(values[player_id] - max(value for other_id, value in values.items() if other_id != player_id))
        reasons = [_hint_text(f"花 ${cost:,}，剩 ${cash:,} 现金；若立刻终局你领先最强对手 ${margin:,}。", f"Costs ${cost:,}, leaving ${cash:,} cash; ending now would put you ${margin:,} ahead of the strongest rival.")]
    return title, reasons


def build_hints(view: Dict) -> Dict:
    player_id = view["you"]
    players = {player["player_id"]: player for player in view["players"]}
    pending = view.get("pending") or {}
    actor = pending.get("current_player") or pending.get("triggering_player_id") or view.get("current_turn")
    model = {"status": "waiting", "items": [], "notes": [], "actor_id": actor}
    if view["game_over"]:
        winners = ", ".join(players[winner]["name"] for winner in view["winner"] if winner in players)
        model.update(status="finished", summary=_hint_text(f"游戏已结束，获胜者：{winners}。", f"Game over. Winner(s): {winners}."))
        return model
    if player_id not in players:
        model.update(status="spectator", summary=_hint_text("你正在旁观。", "You are spectating."))
        return model
    if actor != player_id:
        actor_name = players.get(actor, {}).get("name", actor or "—")
        model["summary"] = _hint_text(f"等 {actor_name} 决定，你现在不能落子或买股。", f"Wait for {actor_name}. You cannot place or buy now.")
        if pending.get("current_defunct"):
            defunct = pending["current_defunct"]
            holding = players[player_id]["stocks"].get(defunct, 0)
            remaining = (pending.get("dispose_order") or [])[pending.get("dispose_index", 0):]
            upcoming = player_id in remaining
            reason = _hint_text(f"你还有 {holding} 股被收购公司的股票，轮到你时新股可能已被换走。", f"You hold {holding} acquired-chain shares; by your turn the new shares may be gone.") if upcoming else _hint_text(f"你留着 {holding} 股旧股，但这家公司已经没有你的分配步骤。", f"You keep {holding} old shares, but this chain has no allocation step left for you.")
            model["items"] = [{"priority": 1, "action": None, "title": _hint_text("先看并购和银行库存", "Watch the merger and bank supply"), "reasons": [reason]}]
        else:
            model["items"] = [{"priority": 1, "action": None, "title": _hint_text("先看自己的股东排名", "Check your shareholder standings"), "reasons": [_hint_text(f"你有现金(💵) ${players[player_id]['money']:,}，轮到你再决定。", f"You have Cash (💵) ${players[player_id]['money']:,}; decide on your own turn.")]}]
        return model
    position = _position(view)
    phase = _hint_text("处理被收购股票", "allocate acquired stock") if pending.get("current_defunct") else _hint_text("选择公司", "choose a company") if pending else _hint_text("放置一块合法手牌", "place one legal tile") if view["turn_stage"] == "play_tile" else _hint_text("购买零至三股并结束回合", "buy zero to three shares and end your turn")
    model.update(status="ready", summary=_hint_text(f"现在可以{phase['zh']}。现金(💵) ${players[player_id]['money']:,}。", f"You can {phase['en']} now. Cash (💵): ${players[player_id]['money']:,}."))
    for priority, action in enumerate(_hint_candidates(view, position), 1):
        title, reasons = _hint_details(view, position, action)
        model["items"].append({"priority": priority, "action": action, "title": title, "reasons": reasons})
    model["notes"] = [_hint_text("只根据公开局面和你自己的手牌给建议，不会替你行动。", "Advice uses the public board and your own tiles only, and never plays for you.")]
    return model
