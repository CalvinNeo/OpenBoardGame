"""Stronger Startups bot: card counting plus sampled settlement valuation.

The bot only receives the acting player's public view. For every decision it
rebuilds the cards it cannot see (opponent hands, deck and removed cards) from
the card counts in that view, samples consistent hidden hands, and values each
company by applying the real settlement rule to every sample. The random seed
comes from the view itself, so identical views always produce identical
decisions and hidden server state is never consulted. The seed only uses
the stable decision-relevant fields, so a game with a fixed seed replays
identically.
"""

import hashlib
import json
import random
from typing import Dict, List, Optional, Tuple

from game.startups import COMPANIES, COMPANY_IDS

_C = len(COMPANY_IDS)
_SUPPLY = tuple(company["supply"] for company in COMPANIES)
_INDEX = {company_id: index for index, company_id in enumerate(COMPANY_IDS)}

# Hidden-hand samples per decision. Fixed so replays and tests are stable.
SAMPLES = 32
_MAX_HOLDINGS = 12
# A losing share costs 1 point, but ties pay nobody, so the loss side is
# slightly discounted relative to the 3x income side.
_LOSS_FACTOR = 0.75
_MARKER_BASE = 0.45
_MARKER_PER_CARD = 0.55
_REVEAL_PENALTY = 0.1
_DISCARD_PENALTY = 0.35
_SEED_SALT = 0x9E3779B97F4A7C15

# Taking from the market never empties the deck, so a round can stall forever.
# Past the cap only draws are considered, and draws gain a soft bonus from
# half-way there.
_TURN_CAP_MIN = 60
_TURN_CAP_EXTRA = 20
_DRAW_PRESSURE = 0.03


class _Position:
    """The acting player's view of the round, indexed for fast evaluation."""

    __slots__ = ("n", "counts", "portfolio", "pub_total", "market", "market_count",
                 "marker", "deck_count", "capital", "taken", "turns", "cap")

    def __init__(self, n, counts, portfolio, pub_total, market, market_count,
                 marker, deck_count, capital, taken, turns, cap):
        self.n = n
        self.counts = counts
        self.portfolio = portfolio
        self.pub_total = pub_total
        self.market = market
        self.market_count = market_count
        self.marker = marker
        self.deck_count = deck_count
        self.capital = capital
        self.taken = taken
        self.turns = turns
        self.cap = cap


def _position_from_view(view: Dict) -> Optional[Tuple[_Position, int]]:
    players = view["players"]
    n = len(players)
    you = next((i for i, player in enumerate(players) if player["player_id"] == view["you"]), None)
    if you is None or n < 2:
        return None
    counts = [[0] * _C for _ in range(n)]
    for card in view["hand"]:
        counts[you][_INDEX[card["company"]]] += 1
    portfolio = [[player["shares"][company] for company in COMPANY_IDS] for player in players]
    pub_total = [sum(portfolio[i][c] for i in range(n)) for c in range(_C)]
    market = [[_INDEX[entry["card"]["company"]], entry["coins"]] for entry in view["market"]]
    market_count = [sum(1 for entry in market if entry[0] == c) for c in range(_C)]
    seats = {player["player_id"]: i for i, player in enumerate(players)}
    marker = [seats.get(view["anti_monopoly"][company], -1) for company in COMPANY_IDS]
    taken = _INDEX[view["taken_company"]] if view.get("taken_company") else -1
    cap = max(_TURN_CAP_MIN, 2 * (40 - 3 * n) + _TURN_CAP_EXTRA)
    position = _Position(n, counts, portfolio, pub_total, market, market_count, marker,
                         int(view["deck_count"]), [player["capital"] for player in players],
                         taken, int(view["turn_number"]), cap)
    return position, you


# Fields that describe the decision itself. `game_token` and `revision` are
# deliberately excluded so the same position always replays the same way.
_SEED_KEYS = ("you", "phase", "round_number", "turn_number", "players", "hand", "market",
              "anti_monopoly", "deck_count", "taken_company")


def _seed(view: Dict) -> int:
    payload = json.dumps({key: view.get(key) for key in _SEED_KEYS},
                         sort_keys=True, default=str).encode("utf-8")
    return int.from_bytes(hashlib.sha256(payload).digest()[:8], "big") ^ _SEED_SALT


def _value_tables(position: _Position, player: int, rng: random.Random,
                  samples: int = SAMPLES) -> List[List[float]]:
    """Expected settlement payoff for each company and holding size.

    Every sample deals the unknown cards to the hidden hands and applies the
    real settlement rule: the unique largest holder collects 3 points per
    rival share, every other holder pays 1 point per share, and a tied
    majority pays nobody.
    """
    n = position.n
    portfolio = position.portfolio
    own = position.counts[player]
    pool: List[int] = []
    for c in range(_C):
        unknown = _SUPPLY[c] - position.pub_total[c] - own[c] - position.market_count[c]
        if unknown > 0:
            pool.extend([c] * unknown)
    slots = 3 * (n - 1)
    while len(pool) < slots:
        pool.append(0)
    tables = [[0.0] * (_MAX_HOLDINGS + 1) for _ in range(_C)]
    for _ in range(samples):
        rng.shuffle(pool)
        holdings = [row[:] for row in portfolio]
        position_index = 0
        for i in range(n):
            if i == player:
                continue
            row = holdings[i]
            for company in pool[position_index:position_index + 3]:
                row[company] += 1
            position_index += 3
        mine_row = holdings[player]
        for c in range(_C):
            mine_row[c] += own[c]
        for c in range(_C):
            best, best_count, total = 0, 0, 0
            for i in range(n):
                if i == player:
                    continue
                held = holdings[i][c]
                total += held
                if held > best:
                    best = held
                    best_count = 1
                elif held == best and held:
                    best_count += 1
            current = portfolio[player][c] + own[c]
            low = max(0, current - 2)
            high = min(_MAX_HOLDINGS, current + 2)
            table = tables[c]
            for size in range(low, high + 1):
                if size > best:
                    table[size] += 3.0 * total
                elif size < best and best_count == 1:
                    table[size] -= size * _LOSS_FACTOR
    return [[value / samples for value in table] for table in tables]


def _score_takes(position: _Position, player: int, tables: List[List[float]]) -> List[Tuple[float, int, int]]:
    marker, market = position.marker, position.market
    counts = position.counts[player]
    portfolio = position.portfolio[player]
    options = []
    if position.deck_count:
        cost = sum(1 for entry in market if marker[entry[0]] != player)
        if position.capital[player] >= cost:
            total, accumulated = 0, 0.0
            for c in range(_C):
                unknown = _SUPPLY[c] - position.pub_total[c] - counts[c] - position.market_count[c]
                if unknown > 0:
                    held = min(_MAX_HOLDINGS - 1, portfolio[c] + counts[c])
                    accumulated += unknown * (tables[c][held + 1] - tables[c][held])
                    total += unknown
            pressure = _DRAW_PRESSURE * max(0, position.turns - position.cap // 2)
            options.append(((accumulated / total if total else 0.0) - cost + pressure, 0, -1))
            if position.turns >= position.cap:
                return options
    for index, entry in enumerate(market):
        company = entry[0]
        if marker[company] == player:
            continue
        held = min(_MAX_HOLDINGS - 1, portfolio[company] + counts[company])
        options.append((tables[company][held + 1] - tables[company][held] + entry[1], 1, index))
    return options


def _score_places(position: _Position, player: int, tables: List[List[float]]) -> List[Tuple[float, int, bool]]:
    counts = position.counts[player]
    portfolio = position.portfolio[player]
    marker = position.marker
    market_count = position.market_count
    live = position.deck_count > 0
    options = []
    for company in range(_C):
        if not counts[company]:
            continue
        held = min(_MAX_HOLDINGS, portfolio[company] + counts[company])
        holder = marker[company]
        holder_count = position.portfolio[holder][company] if holder >= 0 else 0
        marker_gain = 0.0
        if live and holder != player and portfolio[company] + 1 > holder_count:
            marker_gain = _MARKER_BASE + _MARKER_PER_CARD * market_count[company]
        options.append((marker_gain - _REVEAL_PENALTY, company, True))
        if company != position.taken:
            options.append((tables[company][held - 1] - tables[company][held] - _DISCARD_PENALTY, company, False))
    return options


def _choose_take(view: Dict, position: _Position, you: int, tables: List[List[float]]) -> Optional[Dict]:
    legal_market = set(view["legal_market_ids"])
    market_ids = [entry["card"]["id"] for entry in view["market"]]
    options = []
    for value, kind, index in _score_takes(position, you, tables):
        if kind == 0:
            if "draw" in view["legal_actions"]:
                options.append((value, {"type": "draw"}))
        else:
            card_id = market_ids[index]
            if card_id in legal_market:
                options.append((value, {"type": "take_market", "card_id": card_id}))
    if options:
        return max(options, key=lambda item: item[0])[1]
    if "draw" in view["legal_actions"]:
        return {"type": "draw"}
    if view["legal_market_ids"]:
        return {"type": "take_market", "card_id": view["legal_market_ids"][0]}
    return None


def _choose_place(view: Dict, position: _Position, you: int, tables: List[List[float]]) -> Optional[Dict]:
    legal_discard = set(view["legal_discard_ids"])
    invest_ids: Dict[int, str] = {}
    discard_ids: Dict[int, str] = {}
    for card in view["hand"]:
        company = _INDEX[card["company"]]
        invest_ids.setdefault(company, card["id"])
        if card["id"] in legal_discard:
            discard_ids.setdefault(company, card["id"])
    options = []
    for value, company, invest in _score_places(position, you, tables):
        if invest and company in invest_ids:
            options.append((value, {"type": "invest", "card_id": invest_ids[company]}))
        elif not invest and company in discard_ids:
            options.append((value, {"type": "discard", "card_id": discard_ids[company]}))
    if options:
        return max(options, key=lambda item: item[0])[1]
    if invest_ids:
        return {"type": "invest", "card_id": next(iter(invest_ids.values()))}
    return None


def choose_action(view: Dict) -> Optional[Dict]:
    legal = view["legal_actions"]
    if not legal:
        return None
    context = {key: view[key] for key in ("game_token", "round_number", "turn_number")}
    if "next_round" in legal:
        return {"type": "next_round", **context}
    parsed = _position_from_view(view)
    if parsed is None:
        return None
    position, you = parsed
    tables = _value_tables(position, you, random.Random(_seed(view)))
    if view["phase"] == "take":
        decision = _choose_take(view, position, you, tables)
    elif view["phase"] == "place":
        decision = _choose_place(view, position, you, tables)
    else:
        decision = None
    return {**decision, **context} if decision else None
