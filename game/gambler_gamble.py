"""Gambler x Gamble!! (豪赌之夜, 2024 remake): 3-4 players, 15-30 minutes.

designs/task224.md is the only specification. Card values live in
game/assets/gambler_gamble/cards.json, including the default distributions that
task224.md still lists as unverified.

Flow: draft -> play -> raise -> round_result (everyone confirms) -> recruit ->
next round play. Hidden information: every player except the starting player
plays a luck card face down, and other hands only show a card count.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from game.server_hooks import GameServerHooks

GAME_ID = "gambler_gamble"
MIN_PLAYERS = 3
MAX_PLAYERS = 4
HISTORY_LIMIT = 60

_ASSET_PATH = Path(__file__).parent / "assets" / "gambler_gamble" / "cards.json"
CATALOG = json.loads(_ASSET_PATH.read_text(encoding="utf-8"))
RULES = CATALOG.get("rules", {})
GAMBLERS: Dict[int, Dict] = {int(row["number"]): row for row in CATALOG["gamblers"]}
GAMBLER_NUMBERS = tuple(sorted(GAMBLERS))
LUCK_VALUES = tuple(int(row["value"]) for row in CATALOG["luck"])
LUCK_TOTAL: Dict[int, int] = {int(row["value"]): int(row["count"]) for row in CATALOG["luck"]}
CHIP_DENOMINATIONS = tuple(CATALOG.get("chips", ()))
STARTING_CHIPS = int(RULES.get("starting_chips", 3))
STARTING_LUCK = tuple(int(value) for value in RULES.get("starting_luck", (0, 1)))
DRAFT_NUMBERS = tuple(int(value) for value in RULES.get("draft_numbers", (1, 2, 3)))
DRAFT_PICKS = int(RULES.get("draft_picks", 2))
WIN_CHIPS = int(RULES.get("win_chips", 20))
LUCK_ONE_PER_VALUE = bool(RULES.get("luck_one_per_value", True))
RECRUIT_CAN_PASS = bool(RULES.get("recruit_can_pass", True))

ACTION_SCHEMA = {
    "type": "object",
    "oneOf": [
        {"type": "object", "properties": {"type": {"const": "draft_pick"},
                                          "number": {"type": "integer", "enum": list(DRAFT_NUMBERS)}},
         "required": ["type", "number"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "play_card"},
                                          "value": {"type": "integer", "enum": list(LUCK_VALUES)}},
         "required": ["type", "value"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "raise"},
                                          "delta": {"type": "integer", "enum": [1, -1]}},
         "required": ["type", "delta"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "skip_raise"}},
         "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "confirm_result"}},
         "required": ["type"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "recruit"},
                                          "number": {"type": "integer",
                                                     "enum": list(GAMBLER_NUMBERS)}},
         "required": ["type", "number"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "flip"},
                                          "card_id": {"type": "integer", "minimum": 0}},
         "required": ["type", "card_id"], "additionalProperties": False},
        {"type": "object", "properties": {"type": {"const": "pass_recruit"}},
         "required": ["type"], "additionalProperties": False},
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
    if config is None:
        config = {}
    if not isinstance(config, dict) or set(config) - {"seed"}:
        raise ValueError("invalid Gambler x Gamble!! configuration")
    result: Dict = {}
    if "seed" in config:
        seed = config["seed"]
        if type(seed) is not int and not (isinstance(seed, str) and 1 <= len(seed) <= 80):
            raise ValueError("invalid seed")
        result["seed"] = seed
    return result


def _market_count(state: Dict, number: int) -> int:
    return int(state["market"].get(str(number), 0))


def _market_take(state: Dict, number: int) -> None:
    key = str(number)
    state["market"][key] = _market_count(state, number) - 1


def _luck_supply(state: Dict, value: int) -> int:
    return int(state["luck_supply"].get(str(value), 0))


def _luck_take(state: Dict, value: int) -> None:
    key = str(value)
    state["luck_supply"][key] = _luck_supply(state, value) - 1


def _round_order(state: Dict) -> List[str]:
    order = state["turn_order"]
    index = order.index(state["start_player"])
    return order[index:] + order[:index]


def _give_gambler(state: Dict, player_id: str, number: int) -> Dict:
    card = {"id": state["next_card_id"], "number": number, "gamble": False}
    state["next_card_id"] += 1
    _market_take(state, number)
    state["players"][player_id]["gamblers"].append(card)
    return card


def _can_hold_luck(player: Dict, value: int) -> bool:
    return not (LUCK_ONE_PER_VALUE and value in player["luck"])


def _record(state: Dict, record: Dict) -> None:
    state["history"].append(record)
    state["history"] = state["history"][-HISTORY_LIMIT:]


def _start_play(state: Dict) -> None:
    state["phase"] = "play"
    state["played"] = {}
    state["raise_delta"] = None
    state["result"] = None
    state["result_ready"] = []
    state["play_index"] = 0
    state["recruit_index"] = 0
    state["current_turn"] = _round_order(state)[0]


def _start_recruit(state: Dict) -> None:
    state["phase"] = "recruit"
    state["result_ready"] = []
    state["recruit_index"] = 0
    state["current_turn"] = _round_order(state)[0]


def _advance_recruit(state: Dict) -> None:
    state["recruit_index"] += 1
    order = _round_order(state)
    if state["recruit_index"] >= len(order):
        turn_order = state["turn_order"]
        index = turn_order.index(state["start_player"])
        state["start_player"] = turn_order[(index + 1) % len(turn_order)]
        state["round_number"] += 1
        _start_play(state)
        return
    state["current_turn"] = order[state["recruit_index"]]


def _settle(state: Dict) -> None:
    """Reveal every luck card, pay out and decide whether the game ends."""
    order = state["turn_order"]
    played = state["played"]
    delta = state["raise_delta"] or 0
    total = sum(played.values()) + delta
    number = total if total in GAMBLERS else None
    wins: List[Dict] = []
    income = {pid: 0 for pid in order}
    instant: List[str] = []
    if number is not None:
        spec = GAMBLERS[number]
        for pid in order:
            for card in state["players"][pid]["gamblers"]:
                if card["number"] != number:
                    continue
                was_gamble = bool(card["gamble"])
                if was_gamble:
                    if spec["instant_win_on_gamble_win"]:
                        effect, amount = "instant_win", 0
                        instant.append(pid)
                    else:
                        effect, amount = "gamble_income", int(spec["gamble_income"])
                        card["gamble"] = False
                elif spec["flip_on_normal_win"]:
                    effect, amount = "flip", 0
                    card["gamble"] = True
                else:
                    effect, amount = "income", int(spec["income"])
                income[pid] += amount
                wins.append({"player_id": pid, "card_id": card["id"], "number": number,
                             "gamble": was_gamble, "effect": effect, "income": amount})
    for pid in order:
        state["players"][pid]["chips"] += income[pid]

    penalty: Dict[str, int] = {}
    share: Dict[str, int] = {}
    pool_before = state["risk_pool"]
    if not wins:
        richest = max(state["players"][pid]["chips"] for pid in order)
        for pid in order:
            if state["players"][pid]["chips"] == richest:
                paid = state["players"][pid]["chips"] // 2
                state["players"][pid]["chips"] -= paid
                state["risk_pool"] += paid
                penalty[pid] = paid
        if state["risk_pool"] >= len(order):
            each = state["risk_pool"] // len(order)
            for pid in order:
                state["players"][pid]["chips"] += each
                share[pid] = each
            state["risk_pool"] -= each * len(order)

    winners: List[str] = []
    end_reason = None
    if instant:
        end_reason = "instant_win"
        winners = [pid for pid in order if pid in instant]
    elif any(amount > 0 for amount in income.values()):
        richest = max(state["players"][pid]["chips"] for pid in order)
        if richest >= WIN_CHIPS:
            end_reason = "fortune"
            leaders = [pid for pid in order if state["players"][pid]["chips"] == richest]
            fewest = min(len(state["players"][pid]["gamblers"]) for pid in leaders)
            winners = [pid for pid in leaders
                       if len(state["players"][pid]["gamblers"]) == fewest]

    # A total nobody holds is not a winning number, it is a bust.
    if not wins:
        number = None
    state["result"] = {
        "round_number": state["round_number"],
        "luck": {pid: played[pid] for pid in order},
        "raise_delta": delta,
        "total": total,
        "winning_number": number,
        "wins": wins,
        "income": income,
        "penalty": penalty,
        "risk_pool_before": pool_before,
        "risk_pool_after": state["risk_pool"],
        "risk_share": share,
        "end_reason": end_reason,
        "winner_ids": winners,
    }
    _record(state, {"type": "settle", "round": state["round_number"], "total": total,
                    "winning_number": number,
                    "winners": sorted({win["player_id"] for win in wins}),
                    "penalty": sorted(penalty)})
    state["current_turn"] = None
    state["result_ready"] = []
    if end_reason:
        state["phase"] = "game_over"
        state["game_over"] = True
        state["end_reason"] = end_reason
        state["winner_ids"] = winners
    else:
        state["phase"] = "round_result"


def _action_key(action: Dict) -> Optional[Tuple]:
    """Canonical, type-safe key so malformed payloads never match a legal action."""
    if not isinstance(action, dict):
        return None
    kind = action.get("type")
    if not isinstance(kind, str):
        return None
    if kind in ("draft_pick", "recruit", "play_card", "flip", "raise"):
        field = {"draft_pick": "number", "recruit": "number", "play_card": "value",
                 "flip": "card_id", "raise": "delta"}[kind]
        if set(action) != {"type", field} or type(action.get(field)) is not int:
            return None
        return (kind, action[field])
    if kind in ("skip_raise", "confirm_result", "pass_recruit"):
        return (kind,) if set(action) == {"type"} else None
    return None


def _legal_keys(state: Dict, player_id: str) -> List[Tuple]:
    keys: List[Tuple] = []
    if player_id not in state["players"] or state["game_over"]:
        return keys
    phase = state["phase"]
    player = state["players"][player_id]
    if phase == "round_result":
        if player_id not in state["result_ready"]:
            keys.append(("confirm_result",))
        return keys
    if state["current_turn"] != player_id:
        return keys
    if phase == "draft":
        picks = player["draft_picks"]
        if len(picks) < DRAFT_PICKS:
            keys.extend(("draft_pick", number) for number in DRAFT_NUMBERS
                        if number not in picks and _market_count(state, number) > 0)
    elif phase == "play":
        keys.extend(("play_card", value) for value in player["luck"])
    elif phase == "raise":
        if player["chips"] >= 1:
            keys.append(("raise", 1))
            keys.append(("raise", -1))
        keys.append(("skip_raise",))
    elif phase == "recruit":
        for number in GAMBLER_NUMBERS:
            spec = GAMBLERS[number]
            if _market_count(state, number) <= 0 or player["chips"] < int(spec["cost"]):
                continue
            if spec["requires_zero_chips"] and player["chips"] != 0:
                continue
            keys.append(("recruit", number))
        keys.extend(("flip", card["id"]) for card in player["gamblers"] if not card["gamble"])
        if RECRUIT_CAN_PASS:
            keys.append(("pass_recruit",))
    return keys


def _public_history(state: Dict, viewer_id: str) -> List[Dict]:
    revealed = state["phase"] in ("round_result", "recruit", "game_over")
    rows = []
    for row in state["history"]:
        row = dict(row)
        if row.get("type") == "play_card" and row.get("hidden"):
            own = row.get("player_id") == viewer_id
            if not (own or revealed or row.get("round", 0) < state["round_number"]):
                row["value"] = None
        rows.append(row)
    return rows


class GamblerGambleGame:
    game_id = GAME_ID
    SERVER_HOOKS = GameServerHooks(bot_action_visibility="type")
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not MIN_PLAYERS <= len(players) <= MAX_PLAYERS:
            raise ValueError("Gambler x Gamble!! requires 3 to 4 players")
        meta = {p["player_id"]: dict(p) for p in players}
        if len(meta) != len(players):
            raise ValueError("player IDs must be unique")
        order = sorted(meta, key=lambda pid: (meta[pid].get("seat", 0), pid))
        cfg = _config(config)
        # The starting player is the only random decision in the game, and the
        # module never seeds the shared RNG, so tests seed it themselves.
        start = random.choice(order)
        state = {
            "version": 1,
            "config": cfg,
            "player_meta": meta,
            "turn_order": order,
            "start_player": start,
            "players": {pid: {"chips": STARTING_CHIPS, "luck": sorted(STARTING_LUCK),
                              "gamblers": [], "draft_picks": []} for pid in order},
            "market": {str(number): int(GAMBLERS[number]["count"]) for number in GAMBLER_NUMBERS},
            "luck_supply": {str(value): count for value, count in LUCK_TOTAL.items()},
            "risk_pool": 0,
            "phase": "draft",
            "round_number": 1,
            "current_turn": None,
            "draft_index": 0,
            "play_index": 0,
            "recruit_index": 0,
            "played": {},
            "raise_delta": None,
            "result": None,
            "result_ready": [],
            "next_card_id": 1,
            "history": [],
            "winner_ids": [],
            "end_reason": None,
            "game_over": False,
        }
        for pid in order:
            for value in STARTING_LUCK:
                _luck_take(state, value)
        state["current_turn"] = _round_order(state)[0]
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[Dict]:
        fields = {"draft_pick": "number", "recruit": "number", "play_card": "value",
                  "flip": "card_id", "raise": "delta"}
        actions = []
        for key in _legal_keys(state, player_id):
            if len(key) == 2:
                actions.append({"type": key[0], fields[key[0]]: key[1]})
            else:
                actions.append({"type": key[0]})
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "unknown player"
        key = _action_key(action)
        if key is None:
            return [], "invalid action"
        kind = key[0]
        # A repeated confirmation must neither restart the round nor pay twice.
        if kind == "confirm_result" and state["phase"] == "round_result" \
                and player_id in state["result_ready"]:
            return [], None
        if key not in _legal_keys(state, player_id):
            return [], "action not available"
        player = state["players"][player_id]
        events: List[Dict] = []

        if kind == "draft_pick":
            number = key[1]
            _give_gambler(state, player_id, number)
            player["draft_picks"].append(number)
            _record(state, {"type": "draft_pick", "player_id": player_id, "number": number,
                            "round": 0})
            events.append({"type": "gambler_gamble:draft_pick",
                           "payload": {"player_id": player_id, "number": number}})
            if len(player["draft_picks"]) >= DRAFT_PICKS:
                state["draft_index"] += 1
                order = _round_order(state)
                if state["draft_index"] >= len(order):
                    _start_play(state)
                    events.append({"type": "gambler_gamble:round_started",
                                   "payload": {"round_number": state["round_number"]}})
                else:
                    state["current_turn"] = order[state["draft_index"]]
            return events, None

        if kind == "play_card":
            value = key[1]
            face_up = player_id == state["start_player"]
            state["played"][player_id] = value
            state["play_index"] += 1
            _record(state, {"type": "play_card", "player_id": player_id, "value": value,
                            "hidden": not face_up, "round": state["round_number"]})
            # The broadcast payload never carries the value of a face-down card.
            events.append({"type": "gambler_gamble:play_card",
                           "payload": {"player_id": player_id, "face_up": face_up}})
            order = _round_order(state)
            if state["play_index"] >= len(order):
                state["phase"] = "raise"
                state["current_turn"] = state["start_player"]
            else:
                state["current_turn"] = order[state["play_index"]]
            return events, None

        if kind in ("raise", "skip_raise"):
            if kind == "raise":
                player["chips"] -= 1
                state["raise_delta"] = key[1]
                _record(state, {"type": "raise", "player_id": player_id, "delta": key[1],
                                "round": state["round_number"]})
                events.append({"type": "gambler_gamble:raise",
                               "payload": {"player_id": player_id, "delta": key[1]}})
            else:
                _record(state, {"type": "skip_raise", "player_id": player_id,
                                "round": state["round_number"]})
                events.append({"type": "gambler_gamble:skip_raise",
                               "payload": {"player_id": player_id}})
            _settle(state)
            events.append({"type": "gambler_gamble:revealed",
                           "payload": {"round_number": state["round_number"],
                                       "total": state["result"]["total"],
                                       "winning_number": state["result"]["winning_number"]}})
            if state["game_over"]:
                events.append({"type": "gambler_gamble:game_over",
                               "payload": {"winner_ids": list(state["winner_ids"]),
                                           "end_reason": state["end_reason"]}})
            return events, None

        if kind == "confirm_result":
            state["result_ready"].append(player_id)
            _record(state, {"type": "confirm_result", "player_id": player_id,
                            "round": state["round_number"]})
            events.append({"type": "gambler_gamble:confirm_result",
                           "payload": {"player_id": player_id}})
            if set(state["result_ready"]) == set(state["turn_order"]):
                _start_recruit(state)
            return events, None

        if kind in ("recruit", "flip", "pass_recruit"):
            if kind == "recruit":
                number = key[1]
                spec = GAMBLERS[number]
                player["chips"] -= int(spec["cost"])
                card = _give_gambler(state, player_id, number)
                bonus = spec.get("bonus_luck")
                gained = None
                if bonus is not None and _can_hold_luck(player, int(bonus)) \
                        and _luck_supply(state, int(bonus)) > 0:
                    _luck_take(state, int(bonus))
                    player["luck"] = sorted(player["luck"] + [int(bonus)])
                    gained = int(bonus)
                _record(state, {"type": "recruit", "player_id": player_id, "number": number,
                                "cost": int(spec["cost"]), "bonus_luck": gained,
                                "round": state["round_number"]})
                events.append({"type": "gambler_gamble:recruit",
                               "payload": {"player_id": player_id, "number": number,
                                           "card_id": card["id"], "bonus_luck": gained}})
            elif kind == "flip":
                card = next(item for item in player["gamblers"] if item["id"] == key[1])
                card["gamble"] = True
                _record(state, {"type": "flip", "player_id": player_id,
                                "number": card["number"], "round": state["round_number"]})
                events.append({"type": "gambler_gamble:flip",
                               "payload": {"player_id": player_id, "number": card["number"],
                                           "card_id": card["id"]}})
            else:
                _record(state, {"type": "pass_recruit", "player_id": player_id,
                                "round": state["round_number"]})
                events.append({"type": "gambler_gamble:pass_recruit",
                               "payload": {"player_id": player_id}})
            _advance_recruit(state)
            if state["phase"] == "play":
                events.append({"type": "gambler_gamble:round_started",
                               "payload": {"round_number": state["round_number"]}})
            return events, None

        return [], "action not available"

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        revealed = state["phase"] in ("round_result", "recruit", "game_over")
        start_player = state["start_player"]
        players = []
        for pid in state["turn_order"]:
            player, meta = state["players"][pid], state["player_meta"][pid]
            played_value = state["played"].get(pid)
            visible = revealed or pid == viewer_id or pid == start_player
            players.append({
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "chips": player["chips"],
                "gamblers": [dict(card) for card in player["gamblers"]],
                "luck_count": len(player["luck"]),
                "luck": list(player["luck"]) if pid == viewer_id else None,
                "has_played": pid in state["played"],
                "played": played_value if visible else None,
                "face_up": pid == start_player,
                "draft_picks": list(player["draft_picks"]),
            })
        own = state["players"].get(viewer_id)
        return {
            "game_id": GAME_ID,
            "you": viewer_id,
            "config": dict(state["config"]),
            "phase": state["phase"],
            "round_number": state["round_number"],
            "current_turn": state["current_turn"],
            "start_player": start_player,
            "turn_order": list(state["turn_order"]),
            "players": players,
            "market": {str(number): _market_count(state, number) for number in GAMBLER_NUMBERS},
            "luck_supply": {str(value): _luck_supply(state, value) for value in LUCK_VALUES},
            "risk_pool": state["risk_pool"],
            "raise_delta": state["raise_delta"],
            "revealed": revealed,
            "result": copy.deepcopy(state["result"]) if revealed else None,
            "result_ready": list(state["result_ready"]),
            "legal_actions": GamblerGambleGame.get_legal_actions(state, viewer_id),
            "history": _public_history(state, viewer_id),
            "winner_ids": list(state["winner_ids"]),
            "end_reason": state["end_reason"],
            "game_over": state["game_over"],
            "your_luck": list(own["luck"]) if own else None,
            "catalog": {
                "gamblers": {str(number): dict(GAMBLERS[number]) for number in GAMBLER_NUMBERS},
                "luck_values": list(LUCK_VALUES),
                "luck_counts": {str(value): count for value, count in LUCK_TOTAL.items()},
                "chips": [dict(chip) for chip in CHIP_DENOMINATIONS],
                "win_chips": WIN_CHIPS,
                "draft_numbers": list(DRAFT_NUMBERS),
                "draft_picks": DRAFT_PICKS,
                "starting_chips": STARTING_CHIPS,
            },
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        view = GamblerGambleGame.get_public_view(state, bot_id)
        action = _bot_choose(view)
        return {**action, "delay_ms": 600} if action else None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)


# --------------------------------------------------------------- bot policy


def _unknown_luck_pool(view: Dict) -> Dict[int, int]:
    """Luck cards that are neither in the public supply nor visible to the bot."""
    pool = dict(LUCK_TOTAL)
    for value, count in view["luck_supply"].items():
        pool[int(value)] = pool.get(int(value), 0) - int(count)
    for value in view.get("your_luck") or []:
        pool[value] = pool.get(value, 0) - 1
    for player in view["players"]:
        if player["played"] is not None:
            pool[player["played"]] = pool.get(player["played"], 0) - 1
    return {value: count for value, count in pool.items() if count > 0}


def _sum_distribution(pool: Dict[int, int], draws: int) -> Dict[int, float]:
    """Exact distribution of the sum of `draws` cards drawn without replacement."""
    cards = [value for value, count in sorted(pool.items()) for _ in range(count)]
    if draws <= 0 or not cards:
        return {0: 1.0}
    dp = {(0, 0): 1.0}
    for card in cards:
        nxt = dict(dp)
        for (used, total), weight in dp.items():
            if used < draws:
                key = (used + 1, total + card)
                nxt[key] = nxt.get(key, 0.0) + weight
        dp = nxt
    picked = {total: weight for (used, total), weight in dp.items() if used == draws}
    normaliser = sum(picked.values()) or 1.0
    return {total: weight / normaliser for total, weight in picked.items()}


def _bot_payoff(view: Dict, total: int) -> float:
    """Value of a revealed total for the bot, using only public information."""
    me = view["you"]
    own = next(player for player in view["players"] if player["player_id"] == me)
    gain = 0.0
    hit = False
    if total in GAMBLERS:
        spec = GAMBLERS[total]
        for card in own["gamblers"]:
            if card["number"] != total:
                continue
            hit = True
            if card["gamble"]:
                gain += 1000.0 if spec["instant_win_on_gamble_win"] else float(spec["gamble_income"])
            elif spec["flip_on_normal_win"]:
                gain += 1.5
            else:
                gain += float(spec["income"])
    if not hit:
        others_hold = total in GAMBLERS and any(
            card["number"] == total
            for player in view["players"] if player["player_id"] != me
            for card in player["gamblers"])
        if not others_hold:
            richest = max(player["chips"] for player in view["players"])
            if own["chips"] == richest:
                gain -= own["chips"] // 2
    return gain


def _bot_expected(view: Dict, base: int, hidden: int) -> float:
    pool = _unknown_luck_pool(view)
    if hidden <= 0 or not pool:
        return _bot_payoff(view, base)
    return sum(weight * _bot_payoff(view, base + total)
               for total, weight in _sum_distribution(pool, hidden).items())


def _hidden_count(view: Dict) -> int:
    return sum(1 for player in view["players"]
               if player["player_id"] != view["you"] and player["played"] is None)


def _visible_base(view: Dict) -> int:
    return sum(player["played"] for player in view["players"]
               if player["player_id"] != view["you"] and player["played"] is not None)


def _bot_choose(view: Dict) -> Optional[Dict]:
    actions = view["legal_actions"]
    if not actions:
        return None
    kind = actions[0]["type"]
    own = next(player for player in view["players"] if player["player_id"] == view["you"])
    if kind == "confirm_result":
        return actions[0]
    if kind == "draft_pick":
        best, best_score = actions[0], -1e9
        for action in actions:
            spec = GAMBLERS[action["number"]]
            score = float(spec["income"]) + 0.4 * float(spec["gamble_income"]) + random.random()
            if action["number"] in own["draft_picks"]:
                score -= 100.0
            if score > best_score:
                best, best_score = action, score
        return best
    if kind == "play_card":
        base = _visible_base(view)
        hidden = _hidden_count(view)
        best, best_score = actions[0], -1e9
        for action in actions:
            score = _bot_expected(view, base + action["value"], hidden) + random.random() * 0.2
            if score > best_score:
                best, best_score = action, score
        return best
    if kind == "raise":
        base = _visible_base(view)
        hidden = _hidden_count(view)
        best, best_score = {"type": "skip_raise"}, _bot_expected(view, base, hidden)
        for action in actions:
            if action["type"] != "raise":
                continue
            score = _bot_expected(view, base + action["delta"], hidden) - 1.0
            if score > best_score:
                best, best_score = action, score
        return best
    if kind == "recruit":
        best, best_score = None, 1.0
        for action in actions:
            if action["type"] == "recruit":
                spec = GAMBLERS[action["number"]]
                bonus = spec.get("bonus_luck")
                bonus_value = 0.0
                if bonus is not None and int(bonus) not in (own["luck"] or []) \
                        and int(view["luck_supply"].get(str(int(bonus)), 0)) > 0:
                    bonus_value = 1.2
                if spec["instant_win_on_gamble_win"]:
                    score = 7.0 - 1.1 * float(spec["cost"])
                else:
                    score = float(spec["income"]) + 0.45 * float(spec["gamble_income"]) \
                        + bonus_value - 1.1 * float(spec["cost"])
            elif action["type"] == "flip":
                card = next(item for item in own["gamblers"] if item["id"] == action["card_id"])
                spec = GAMBLERS[card["number"]]
                if spec["instant_win_on_gamble_win"]:
                    score = 12.0
                elif spec["flip_on_normal_win"]:
                    score = float(spec["gamble_income"]) - 1.0
                else:
                    score = 0.6 * (float(spec["gamble_income"]) - float(spec["income"]))
            else:
                score = 0.0
            score += random.random() * 0.3
            if score > best_score:
                best, best_score = action, score
        if best is not None:
            return best
        return next((action for action in actions if action["type"] == "pass_recruit"), actions[0])
    return actions[0]



