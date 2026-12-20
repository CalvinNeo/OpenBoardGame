"""Hanamikoji (花見小路): a two-player card game about winning seven geishas' favors.

Rules follow the official EmperorS4 rulebook; see designs/task228.md for the
sources, the interpretive decisions and the bot design.
"""
import copy
import json
import random
import secrets
import time
from itertools import combinations
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


GEISHAS = json.loads((Path(__file__).parent / "assets/hanamikoji/geishas.json").read_text(encoding="utf-8"))
KINDS = [geisha["id"] for geisha in GEISHAS]
CHARM = {geisha["id"]: int(geisha["charm"]) for geisha in GEISHAS}
ACTIONS = ["secret", "tradeoff", "gift", "competition"]
ACTION_CARDS = {"secret": 1, "tradeoff": 2, "gift": 3, "competition": 4}
WIN_GEISHAS = 4
WIN_CHARM = 11
# Safety valve: the official rules can in theory loop forever when every geisha
# stays tied, so the game is decided after MAX_ROUNDS rounds at the latest.
MAX_ROUNDS = 12

CONFIG_SCHEMA = {"type": "object", "properties": {}, "additionalProperties": False}
ACTION_SCHEMA = {
    "type": "object",
    "required": ["type", "revision"],
    "properties": {
        "type": {"enum": ["act", "choose", "continue", "confirm"]},
        "revision": {"type": "integer", "minimum": 0},
        "action": {"enum": ACTIONS},
        "cards": {"type": "array", "items": {"type": "string"}, "maxItems": 4},
        "groups": {
            "type": "array",
            "items": {"type": "array", "items": {"type": "string"}, "minItems": 2, "maxItems": 2},
            "minItems": 2,
            "maxItems": 2,
        },
    },
    "additionalProperties": False,
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


def _other(state: Dict, player_id: str) -> str:
    return next(candidate for candidate in state["turn_order"] if candidate != player_id)


def _log(state: Dict, entry: Dict) -> None:
    state["log"].append({"round": state["round"], "turn": state["turn"], **entry})
    state["log"] = state["log"][-48:]


def _begin_turn(state: Dict) -> None:
    """Every turn starts by drawing one card from the item deck."""
    player = state["players"][state["active_player"]]
    state["turn"] += 1
    if state["deck"]:
        card = state["deck"].pop()
        player["hand"].append(card)
        state["drawn"] = {"player": state["active_player"], "card": card}
    else:
        state["drawn"] = None


def _deal_round(state: Dict) -> None:
    deck = [{"id": secrets.token_hex(8), "kind": kind} for kind in KINDS for _ in range(CHARM[kind])]
    random.shuffle(deck)
    state["removed"] = [deck.pop()]
    for player_id in state["turn_order"]:
        player = state["players"][player_id]
        player["hand"] = []
        player["table"] = {kind: [] for kind in KINDS}
        player["secret"] = None
        player["tradeoff"] = []
        player["actions_used"] = {name: False for name in ACTIONS}
    for _ in range(6):
        for player_id in state["turn_order"]:
            state["players"][player_id]["hand"].append(deck.pop())
    state["deck"] = deck
    state["turn"] = 0
    state["pending"] = None
    state["drawn"] = None
    state["phase"] = "action"
    state["active_player"] = state["start_player"]
    _begin_turn(state)


def _standings(state: Dict) -> Dict[str, Dict[str, int]]:
    rows = {player_id: {"geishas": 0, "charm": 0} for player_id in state["turn_order"]}
    for kind, holder in state["favor"].items():
        if holder is not None:
            rows[holder]["geishas"] += 1
            rows[holder]["charm"] += CHARM[kind]
    return rows


def _decide_winner(standings: Dict[str, Dict[str, int]]) -> Tuple[Optional[str], Optional[str]]:
    """Return (winner, reason). Both are None while the game continues."""
    reached = [
        player_id
        for player_id, row in standings.items()
        if row["geishas"] >= WIN_GEISHAS or row["charm"] >= WIN_CHARM
    ]
    if len(reached) == 1:
        row = standings[reached[0]]
        if row["geishas"] >= WIN_GEISHAS and row["charm"] >= WIN_CHARM:
            return reached[0], "both_goals"
        return reached[0], "charm" if row["charm"] >= WIN_CHARM else "geishas"
    if len(reached) == 2:
        # Only one of them can hold 11+ charm (there are 21 charm points in
        # total), and the rulebook gives the win to that player.
        for player_id in reached:
            if standings[player_id]["charm"] >= WIN_CHARM:
                return player_id, "charm_over_geishas"
    return None, None


def _decide_by_cap(standings: Dict[str, Dict[str, int]], order: List[str]) -> Tuple[Optional[str], str]:
    first, second = order
    left, right = standings[first], standings[second]
    if left["charm"] != right["charm"]:
        return (first if left["charm"] > right["charm"] else second), "round_limit"
    if left["geishas"] != right["geishas"]:
        return (first if left["geishas"] > right["geishas"] else second), "round_limit"
    return None, "round_limit_draw"


def _score_round(state: Dict) -> None:
    order = state["turn_order"]
    revealed = {}
    for player_id in order:
        player = state["players"][player_id]
        secret = player["secret"]
        revealed[player_id] = secret["kind"] if secret else None
        if secret:
            player["table"][secret["kind"]].append(secret)
            player["secret"] = None
    tradeoff = {player_id: len(state["players"][player_id]["tradeoff"]) for player_id in order}
    for player_id in order:
        state["players"][player_id]["tradeoff"] = []
    counts, favor, changes = {}, {}, {}
    for kind in KINDS:
        first, second = order
        left = len(state["players"][first]["table"][kind])
        right = len(state["players"][second]["table"][kind])
        counts[kind] = {first: left, second: right}
        previous = state["favor"][kind]
        holder = first if left > right else second if right > left else previous
        state["favor"][kind] = holder
        favor[kind] = holder
        changes[kind] = holder if holder != previous else None
    standings = _standings(state)
    winner, reason = _decide_winner(standings)
    if winner is None and reason is None and state["round"] >= MAX_ROUNDS:
        winner, reason = _decide_by_cap(standings, order)
    state["winner"] = winner
    state["win_reason"] = reason
    state["last_result"] = {
        "round": state["round"],
        "revealed": revealed,
        "tradeoff": tradeoff,
        "counts": counts,
        "favor": favor,
        "changes": changes,
        "standings": standings,
        "winner": winner,
        "win_reason": reason,
    }
    state["ready"] = []
    state["review_revision"] = state["revision"] + 1
    state["phase"] = "round_end" if reason is None else "final_review"


def _finish_turn(state: Dict) -> None:
    state["pending"] = None
    state["phase"] = "action"
    if all(all(player["actions_used"].values()) for player in state["players"].values()):
        _score_round(state)
        return
    state["active_player"] = _other(state, state["active_player"])
    _begin_turn(state)


def _next_round(state: Dict) -> None:
    state["round"] += 1
    state["start_player"] = _other(state, state["start_player"])
    _deal_round(state)


def _apply_act(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    name = action.get("action")
    player = state["players"][player_id]
    if name not in ACTIONS or player["actions_used"][name]:
        return "That action has already been used."
    ids = action.get("cards") or []
    if len(ids) != len(set(ids)) or len(ids) != ACTION_CARDS[name]:
        return "Choose the right number of cards from your hand."
    hand = {card["id"]: card for card in player["hand"]}
    if any(card_id not in hand for card_id in ids):
        return "Choose cards from your hand."
    groups = action.get("groups")
    if name == "competition":
        if not groups or sorted(card_id for group in groups for card_id in group) != sorted(ids):
            return "Split the four cards into two pairs."
    cards = [hand[card_id] for card_id in ids]
    player["hand"] = [card for card in player["hand"] if card["id"] not in set(ids)]
    player["actions_used"][name] = True
    if name == "secret":
        player["secret"] = cards[0]
        _log(state, {"actor": player_id, "action": name})
        _finish_turn(state)
        return None
    if name == "tradeoff":
        player["tradeoff"] = cards
        _log(state, {"actor": player_id, "action": name})
        _finish_turn(state)
        return None
    if name == "gift":
        state["pending"] = {"type": "gift", "actor": player_id, "chooser": _other(state, player_id), "cards": cards}
    else:
        state["pending"] = {
            "type": "competition",
            "actor": player_id,
            "chooser": _other(state, player_id),
            "groups": [[hand[card_id] for card_id in group] for group in groups],
        }
    state["phase"] = "choose"
    return None


def _apply_choose(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    pending = state["pending"]
    ids = action.get("cards") or []
    if len(ids) != len(set(ids)):
        return "Choose distinct cards."
    if pending["type"] == "gift":
        if len(ids) != 1:
            return "Choose exactly one card."
        chosen = [card for card in pending["cards"] if card["id"] == ids[0]]
        if not chosen:
            return "Choose a card from the offer."
        rest = [card for card in pending["cards"] if card["id"] != ids[0]]
    else:
        if len(ids) != 2:
            return "Choose one of the two pairs."
        chosen = next((group for group in pending["groups"] if sorted(card["id"] for card in group) == sorted(ids)), None)
        if chosen is None:
            return "Choose one of the two pairs."
        rest = next(group for group in pending["groups"] if group is not chosen)
    actor = state["players"][pending["actor"]]
    chooser = state["players"][player_id]
    for card in chosen:
        chooser["table"][card["kind"]].append(card)
    for card in rest:
        actor["table"][card["kind"]].append(card)
    _log(state, {
        "actor": pending["actor"],
        "action": pending["type"],
        "chooser": player_id,
        "offered": [card["kind"] for card in pending["cards"]] if pending["type"] == "gift"
        else [card["kind"] for group in pending["groups"] for card in group],
        "chosen": [card["kind"] for card in chosen],
        "kept": [card["kind"] for card in rest],
    })
    _finish_turn(state)
    return None


# --------------------------------------------------------------------------- #
# Bot: greedy valuation plus sampled rollouts. It only reads its own view.     #
# --------------------------------------------------------------------------- #

_KIND_INDEX = {kind: index for index, kind in enumerate(KINDS)}
_CHARM_LIST = [CHARM[kind] for kind in KINDS]
_KIND_COUNT = len(KINDS)
BOT_TOP_K = 6
BOT_SCENARIOS = 3
BOT_TIME_BUDGET = 1.5
HAND_WEIGHT = 0.4


def _terminal_value(charm_me: int, count_me: int, charm_opp: int, count_opp: int) -> float:
    me_goal = count_me >= WIN_GEISHAS or charm_me >= WIN_CHARM
    opp_goal = count_opp >= WIN_GEISHAS or charm_opp >= WIN_CHARM
    margin = charm_me - charm_opp
    if me_goal and not opp_goal:
        return 100.0 + margin
    if opp_goal and not me_goal:
        return -100.0 + margin
    return (100.0 if charm_me >= WIN_CHARM else -100.0) + margin


def _value(sim: Dict, player_id: str) -> float:
    """Value for player_id if the round were scored right now."""
    other = sim["opp"] if player_id == sim["me"] else sim["me"]
    mine = sim["table"][player_id]
    theirs = sim["table"][other]
    secret_me = sim["secret"][player_id]
    secret_opp = sim["secret"][other]
    favor = sim["favor"]
    charm_me = charm_opp = count_me = count_opp = 0
    for index in range(_KIND_COUNT):
        left = mine[index] + (1 if secret_me == index else 0)
        right = theirs[index] + (1 if secret_opp == index else 0)
        holder = player_id if left > right else other if right > left else favor[index]
        if holder == player_id:
            charm_me += _CHARM_LIST[index]
            count_me += 1
        elif holder == other:
            charm_opp += _CHARM_LIST[index]
            count_opp += 1
    if count_me >= WIN_GEISHAS or charm_me >= WIN_CHARM or count_opp >= WIN_GEISHAS or charm_opp >= WIN_CHARM:
        return _terminal_value(charm_me, count_me, charm_opp, count_opp)
    goal_me = max(charm_me / WIN_CHARM, count_me / WIN_GEISHAS)
    goal_opp = max(charm_opp / WIN_CHARM, count_opp / WIN_GEISHAS)
    return (charm_me - charm_opp) + 1.6 * (count_me - count_opp) + 9.0 * (goal_me - goal_opp)


def _sim_copy(sim: Dict) -> Dict:
    return {
        "me": sim["me"],
        "opp": sim["opp"],
        "hands": {sim["me"]: list(sim["hands"][sim["me"]]), sim["opp"]: list(sim["hands"][sim["opp"]])},
        "table": {sim["me"]: list(sim["table"][sim["me"]]), sim["opp"]: list(sim["table"][sim["opp"]])},
        "secret": dict(sim["secret"]),
        "used": {sim["me"]: set(sim["used"][sim["me"]]), sim["opp"]: set(sim["used"][sim["opp"]])},
        "favor": sim["favor"],
        "deck": sim["deck"],
        "turn": sim["turn"],
        "must_draw": sim["must_draw"],
        "done": sim["done"],
        "pool": sim["pool"],
        "opp_hand_size": sim["opp_hand_size"],
        "deck_size": sim["deck_size"],
        "opp_secret_unknown": sim["opp_secret_unknown"],
    }


def _sim_sample(sim: Dict) -> Dict:
    """Deal the unknown cards into an opponent hand, a deck order and a secret."""
    pool = list(sim["pool"])
    random.shuffle(pool)
    branch = _sim_copy(sim)
    hand_size = sim["opp_hand_size"]
    deck_size = sim["deck_size"]
    branch["hands"][sim["opp"]] = pool[:hand_size]
    branch["deck"] = pool[hand_size:hand_size + deck_size]
    rest = pool[hand_size + deck_size:]
    if sim["opp_secret_unknown"] and rest:
        branch["secret"][sim["opp"]] = rest[0]
    return branch


def _sim_from_view(view: Dict) -> Dict:
    me = view["you"]
    by_id = {player["player_id"]: player for player in view["players"]}
    opp = next(player_id for player_id in by_id if player_id != me)
    hands = {me: [_KIND_INDEX[card["kind"]] for card in view["hand"]], opp: []}
    table = {player_id: [player["table"][kind] for kind in KINDS] for player_id, player in by_id.items()}
    secret = {me: _KIND_INDEX[view["secret"]["kind"]] if view.get("secret") else None, opp: None}
    used = {
        player_id: {name for name, spent in player["actions_used"].items() if spent}
        for player_id, player in by_id.items()
    }
    known = [0] * _KIND_COUNT
    for kind in hands[me]:
        known[kind] += 1
    if secret[me] is not None:
        known[secret[me]] += 1
    for card in view["tradeoff"]:
        known[_KIND_INDEX[card["kind"]]] += 1
    for player_id in by_id:
        for index in range(_KIND_COUNT):
            known[index] += table[player_id][index]
    pending = view.get("pending")
    if pending:
        offered = pending["cards"] if pending["type"] == "gift" else [card for group in pending["groups"] for card in group]
        for card in offered:
            known[_KIND_INDEX[card["kind"]]] += 1
    pool = [index for index in range(_KIND_COUNT) for _ in range(max(0, _CHARM_LIST[index] - known[index]))]
    sim = {
        "me": me,
        "opp": opp,
        "hands": hands,
        "table": table,
        "secret": secret,
        "used": used,
        "favor": [view["favor"][kind] for kind in KINDS],
        "deck": [],
        "turn": view["active_player"],
        "must_draw": False,
        "done": False,
        "pool": pool,
        "opp_hand_size": by_id[opp]["hand_count"],
        "deck_size": view["deck_count"],
        "opp_secret_unknown": bool(by_id[opp]["has_secret"]),
    }
    return _sim_sample(sim)


def _multiset_combinations(hand: List[int], size: int) -> List[Tuple[int, ...]]:
    return sorted(set(combinations(sorted(hand), size)))


def _pair_splits(four: Tuple[int, ...]) -> List[Tuple[Tuple[int, ...], ...]]:
    first, second, third, fourth = four
    splits = set()
    for left, right in (((first, second), (third, fourth)), ((first, third), (second, fourth)), ((first, fourth), (second, third))):
        splits.add(tuple(sorted((tuple(sorted(left)), tuple(sorted(right))))))
    return sorted(splits)


def _sim_options(sim: Dict, player_id: str) -> List[Tuple[str, Tuple[Tuple[int, ...], ...]]]:
    """Every legal (action, card groups) option for player_id, by item kind."""
    hand = sorted(sim["hands"][player_id])
    used = sim["used"][player_id]
    options: List[Tuple[str, Tuple[Tuple[int, ...], ...]]] = []
    if "secret" not in used:
        options.extend(("secret", ((kind,),)) for kind in sorted(set(hand)))
    if "tradeoff" not in used:
        options.extend(("tradeoff", (pair,)) for pair in _multiset_combinations(hand, 2))
    if "gift" not in used:
        options.extend(("gift", (triple,)) for triple in _multiset_combinations(hand, 3))
    if "competition" not in used:
        for four in _multiset_combinations(hand, 4):
            options.extend(("competition", split) for split in _pair_splits(four))
    return options


def _sim_take(sim: Dict, player_id: str, kinds: Tuple[int, ...]) -> None:
    hand = list(sim["hands"][player_id])
    for kind in kinds:
        hand.remove(kind)
    sim["hands"][player_id] = hand


def _sim_give(sim: Dict, actor: str, chooser: str, offer_type: str, groups: Tuple[Tuple[int, ...], ...], pick: int) -> None:
    if offer_type == "gift":
        for position, kind in enumerate(groups[0]):
            sim["table"][chooser if position == pick else actor][kind] += 1
        return
    for position, group in enumerate(groups):
        for kind in group:
            sim["table"][chooser if position == pick else actor][kind] += 1


def _sim_score(sim: Dict) -> None:
    favor = list(sim["favor"])
    for player_id in (sim["me"], sim["opp"]):
        kind = sim["secret"][player_id]
        if kind is not None:
            sim["table"][player_id][kind] += 1
    for index in range(_KIND_COUNT):
        left = sim["table"][sim["me"]][index]
        right = sim["table"][sim["opp"]][index]
        if left != right:
            favor[index] = sim["me"] if left > right else sim["opp"]
    sim["favor"] = favor
    sim["done"] = True


def _sim_advance(sim: Dict, actor: str) -> None:
    if len(sim["used"][sim["me"]]) == len(ACTIONS) and len(sim["used"][sim["opp"]]) == len(ACTIONS):
        _sim_score(sim)
        return
    sim["turn"] = sim["opp"] if actor == sim["me"] else sim["me"]
    sim["must_draw"] = True


def _sim_draw(sim: Dict) -> None:
    player_id = sim["turn"]
    if sim["deck"]:
        sim["hands"][player_id] = sim["hands"][player_id] + [sim["deck"][-1]]
        sim["deck"] = sim["deck"][:-1]
    sim["must_draw"] = False


def _sim_choose(sim: Dict, actor: str, chooser: str, offer_type: str, groups: Tuple[Tuple[int, ...], ...], pick: int) -> None:
    _sim_give(sim, actor, chooser, offer_type, groups, pick)
    _sim_advance(sim, actor)
    return sim


def _sim_apply(sim: Dict, player_id: str, option: Tuple[str, Tuple[Tuple[int, ...], ...]]) -> None:
    """Play an action; the opponent answers a gift or competition greedily."""
    action, groups = option
    sim["used"][player_id].add(action)
    if action == "secret":
        _sim_take(sim, player_id, groups[0])
        sim["secret"][player_id] = groups[0][0]
    elif action == "tradeoff":
        _sim_take(sim, player_id, groups[0])
    else:
        chooser = sim["opp"] if player_id == sim["me"] else sim["me"]
        best_pick = 0
        best_value = None
        for pick in range(len(groups[0]) if action == "gift" else len(groups)):
            branch = _sim_copy(sim)
            _sim_give(branch, player_id, chooser, action, groups, pick)
            score = _value(branch, chooser)
            if best_value is None or score > best_value:
                best_pick, best_value = pick, score
        _sim_give(sim, player_id, chooser, action, groups, best_pick)
    _sim_advance(sim, player_id)


def _marginals(sim: Dict, player_id: str) -> List[List[float]]:
    """Value gained by each further card of a kind on player_id's side."""
    table = sim["table"][player_id]
    result = []
    for index in range(_KIND_COUNT):
        gains = []
        base = _value(sim, player_id)
        for _ in range(max(_CHARM_LIST) - 1):
            table[index] += 1
            value = _value(sim, player_id)
            gains.append(value - base)
            base = value
        table[index] -= len(gains)
        result.append(gains)
    return result


def _hand_potential(sim: Dict, player_id: str, marginals: List[List[float]]) -> float:
    seen = [0] * _KIND_COUNT
    total = 0.0
    for kind in sim["hands"][player_id]:
        gains = marginals[kind]
        if seen[kind] < len(gains):
            total += gains[seen[kind]]
        seen[kind] += 1
    return total


def _greedy(sim: Dict, player_id: str) -> Optional[Tuple[str, Tuple[Tuple[int, ...], ...]]]:
    options = _sim_options(sim, player_id)
    if not options:
        return None
    marginals = _marginals(sim, player_id)
    best = None
    best_score = None
    for option in options:
        branch = _sim_copy(sim)
        _sim_apply(branch, player_id, option)
        score = _value(branch, player_id)
        if not branch["done"]:
            score += HAND_WEIGHT * _hand_potential(branch, player_id, marginals)
        if best_score is None or score > best_score:
            best, best_score = option, score
    return best


def _play_out(sim: Dict) -> float:
    guard = 0
    while not sim["done"] and guard < 12:
        guard += 1
        if sim["must_draw"]:
            _sim_draw(sim)
        current = sim["turn"]
        choice = _greedy(sim, current)
        if choice is None:
            break
        _sim_apply(sim, current, choice)
    return _value(sim, sim["me"])


def _bot_act(sim: Dict) -> Optional[Tuple[str, Tuple[Tuple[int, ...], ...]]]:
    options = _sim_options(sim, sim["me"])
    if not options:
        return None
    marginals = _marginals(sim, sim["me"])
    scored = []
    for option in options:
        branch = _sim_copy(sim)
        _sim_apply(branch, sim["me"], option)
        score = _value(branch, sim["me"])
        if not branch["done"]:
            score += HAND_WEIGHT * _hand_potential(branch, sim["me"], marginals)
        scored.append((score, option))
    scored.sort(key=lambda item: -item[0])
    short = [option for _, option in scored[:BOT_TOP_K]]
    # Every candidate is played against the same sampled hidden cards, so the
    # comparison is not swamped by the luck of the draw.
    scenarios = [_sim_sample(sim) for _ in range(BOT_SCENARIOS)]
    deadline = time.monotonic() + BOT_TIME_BUDGET
    best = short[0]
    best_value = None
    for option in short:
        if best_value is not None and time.monotonic() > deadline:
            break
        total = 0.0
        for scenario in scenarios:
            branch = _sim_copy(scenario)
            _sim_apply(branch, sim["me"], option)
            total += _play_out(branch)
        value = total / len(scenarios) + random.uniform(-0.3, 0.3)
        if best_value is None or value > best_value:
            best, best_value = option, value
    return best


def _action_payload(view: Dict, option: Tuple[str, Tuple[Tuple[int, ...], ...]]) -> Dict:
    action, groups = option
    available: Dict[str, List[str]] = {}
    for card in view["hand"]:
        available.setdefault(card["kind"], []).append(card["id"])
    ids = [[available[KINDS[kind]].pop() for kind in group] for group in groups]
    payload = {
        "type": "act",
        "revision": view["revision"],
        "action": action,
        "cards": [card_id for group in ids for card_id in group],
    }
    if action == "competition":
        payload["groups"] = ids
    return payload


def _bot_choose(view: Dict) -> Dict:
    pending = view["pending"]
    actor = pending["actor"]
    chooser = view["you"]
    if pending["type"] == "gift":
        groups = (tuple(_KIND_INDEX[card["kind"]] for card in pending["cards"]),)
        picks = [(index, [card["id"]]) for index, card in enumerate(pending["cards"])]
    else:
        groups = tuple(tuple(_KIND_INDEX[card["kind"]] for card in group) for group in pending["groups"])
        picks = [(index, [card["id"] for card in group]) for index, group in enumerate(pending["groups"])]
    sim = _sim_from_view(view)
    scenarios = [_sim_sample(sim) for _ in range(BOT_SCENARIOS)]
    best_ids = picks[0][1]
    best_value = None
    for pick, ids in picks:
        total = 0.0
        for scenario in scenarios:
            branch = _sim_copy(scenario)
            _sim_choose(branch, actor, chooser, pending["type"], groups, pick)
            total += _play_out(branch)
        value = total / len(scenarios) + random.uniform(-0.2, 0.2)
        if best_value is None or value > best_value:
            best_ids, best_value = ids, value
    return {"type": "choose", "revision": view["revision"], "cards": best_ids}


def _bot_policy(view: Dict) -> Optional[Dict]:
    legal = view["legal_actions"]
    if not legal:
        return None
    if "confirm" in legal or "continue" in legal:
        return {"type": "confirm" if "confirm" in legal else "continue", "revision": view["revision"]}
    if "choose" in legal:
        return _bot_choose(view)
    if "act" in legal:
        option = _bot_act(_sim_from_view(view))
        return _action_payload(view, option) if option else None
    return None


class HanamikojiGame:
    game_id = "hanamikoji"
    SERVER_HOOKS = GameServerHooks(
        bot_action_visibility="type",
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 2

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not CONFIG_VALIDATOR.is_valid({} if config is None else config):
            raise ValueError("Hanamikoji uses the standard rules without configuration.")
        order = [player["player_id"] for player in players]
        if len(order) != 2 or len(set(order)) != 2:
            raise ValueError("Hanamikoji needs exactly 2 distinct players.")
        state = {
            "config": {},
            "turn_order": order,
            "player_meta": copy.deepcopy(players),
            "players": {player_id: {} for player_id in order},
            "round": 1,
            "turn": 0,
            "start_player": random.choice(order),
            "active_player": None,
            "favor": {kind: None for kind in KINDS},
            "deck": [],
            "removed": [],
            "pending": None,
            "drawn": None,
            "last_result": None,
            "log": [],
            "ready": [],
            "revision": 0,
            "review_revision": None,
            "winner": None,
            "win_reason": None,
            "game_over": False,
        }
        _deal_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        if state["phase"] in ("round_end", "final_review"):
            return [] if player_id in state["ready"] else ["confirm" if state["phase"] == "final_review" else "continue"]
        if state["phase"] == "action":
            if player_id != state["active_player"]:
                return []
            hand_size = len(state["players"][player_id]["hand"])
            usable = [name for name in ACTIONS if not state["players"][player_id]["actions_used"][name] and hand_size >= ACTION_CARDS[name]]
            return ["act"] if usable else []
        if state["phase"] == "choose" and player_id == state["pending"]["chooser"]:
            return ["choose"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action."
        action_type = action["type"]
        independent_confirmation = (
            action_type in ("continue", "confirm")
            and state["phase"] in ("round_end", "final_review")
            and state["review_revision"] <= action["revision"] <= state["revision"]
        )
        if action["revision"] != state["revision"] and not independent_confirmation:
            return [], "This decision has already changed."
        if action_type not in HanamikojiGame.get_legal_actions(state, player_id):
            return [], "It is not your decision."
        error = None
        if action_type == "act":
            error = _apply_act(state, player_id, action)
        elif action_type == "choose":
            error = _apply_choose(state, player_id, action)
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["turn_order"]):
                if state["phase"] == "final_review":
                    state["phase"] = "game_over"
                    state["game_over"] = True
                else:
                    _next_round(state)
        if error:
            return [], error
        state["revision"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        standings = _standings(state)
        players = []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            players.append({
                "player_id": player_id,
                "name": meta.get("name", "Guest"),
                "seat": meta.get("seat"),
                "is_bot": bool(meta.get("is_bot")),
                "is_you": player_id == viewer_id,
                "hand_count": len(player["hand"]),
                "table": {kind: len(cards) for kind, cards in player["table"].items()},
                "has_secret": player["secret"] is not None,
                "tradeoff_count": len(player["tradeoff"]),
                "actions_used": dict(player["actions_used"]),
                "ready": player_id in state["ready"],
                "geishas": standings[player_id]["geishas"],
                "charm": standings[player_id]["charm"],
            })
        own = state["players"].get(viewer_id)
        drawn = state["drawn"]
        available = []
        if own and state["phase"] == "action" and viewer_id == state["active_player"]:
            hand_size = len(own["hand"])
            available = [name for name in ACTIONS if not own["actions_used"][name] and hand_size >= ACTION_CARDS[name]]
        return {
            "game_id": HanamikojiGame.game_id,
            "you": viewer_id,
            "revision": state["revision"],
            "phase": state["phase"],
            "round": state["round"],
            "turn": state["turn"],
            "turns_total": 2 * len(ACTIONS),
            "start_player": state["start_player"],
            "active_player": state["active_player"],
            "geishas": copy.deepcopy(GEISHAS),
            "players": players,
            "favor": dict(state["favor"]),
            "deck_count": len(state["deck"]),
            "hand": copy.deepcopy(own["hand"]) if own else [],
            "secret": copy.deepcopy(own["secret"]) if own and own["secret"] else None,
            "tradeoff": copy.deepcopy(own["tradeoff"]) if own else [],
            "drawn_card_id": drawn["card"]["id"] if drawn and drawn["player"] == viewer_id else None,
            "pending": copy.deepcopy(state["pending"]) if state["pending"] else None,
            "last_result": copy.deepcopy(state["last_result"]),
            "log": copy.deepcopy(state["log"]),
            "ready": state["ready"][:],
            "winner": state["winner"],
            "win_reason": state["win_reason"],
            "game_over": state["game_over"],
            "legal_actions": HanamikojiGame.get_legal_actions(state, viewer_id),
            "available_actions": available,
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        return _bot_policy(HanamikojiGame.get_public_view(state, bot_id))

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
