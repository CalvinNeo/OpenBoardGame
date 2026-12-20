"""Public-world planning with actor-local moves and a fitted finish-order race."""

import itertools
import math
import random
from typing import Dict, List, Optional, Tuple

from game import guandan as rules
from game import guandan_ai as ai
from game import guandan_trick as trick


HAND_FEATURES = (
    "cards", "turns", "low_singles", "bombs", "straight_flush", "wilds", "level",
    "high", "small_jokers", "big_jokers", "one_play", "inverse_turns",
)
RACE_FEATURES = HAND_FEATURES + ("leading", "lead_urgency", "seat_delay")
MOVE_FEATURES = (
    "single", "pair", "three", "full_house", "straight", "three_pairs", "steel_plate",
    "bomb", "bomb_tier", "strength", "level", "wilds", "jokers", "split_rank",
    "split_bomb", "split_flush", "one_play_left", "partner_size", "enemy_size",
)
REPLY_FEATURES = MOVE_FEATURES + (
    "partner_top", "partner_finished", "top_urgency", "last_reply", "bomb_top",
    "bomb_urgency", "bomb_own_urgency", "own_urgency", "strength_urgency",
)
RACE = (
    -0.027599, -0.200843, -0.129400, 0.920896, 0.071564, 0.820539, 0.117408,
    0.104175, 0.178751, 0.437386, 0.654961, -0.628917, -0.318802, 3.965355, -0.013693,
)
LEAD = (
    0.462218, 0.262121, -1.223321, -0.891233, 3.389770, 0.458788, 0.140822,
    -2.599165, 0.199728, -2.421620, -0.586554, -2.860554, -1.519607, -3.670351,
    -1.030047, -0.710552, 4.062473, 0.592045, -0.923828,
)
REPLY = (
    4.665454, 4.250024, 4.305247, 4.346522, 5.695588, 4.550263, 3.396019,
    -0.833877, -0.456470, -2.895575, -0.546856, -3.915337, -2.283410, -3.395819,
    -2.018757, -0.468091, 1.776740, 0.744020, 0.758170, -6.320700, 1.470778,
    3.309748, -0.257955, 0.776274, 5.362658, 2.870615, -0.562445, 2.356128,
)


def _logit(features: Tuple, coefficients: Tuple) -> float:
    return sum(value * coefficient for value, coefficient in zip(features, coefficients))


def hand_features(hand: List[Dict], level: int) -> Tuple[float, ...]:
    """An individual seat's remaining resources, independent of other hands."""
    shape = ai.call(rules, "_compute_fast_hand_decomposition_summary", hand, level)
    info = rules._hand_info(hand, level)
    ranks = info["normals_by_rank"]
    flush = bool(rules._find_straight_flush_candidates(hand, level, info=info))
    finish = len(hand) <= 10 and bool(rules._evaluate_combo(hand, level, {}))
    return (
        len(hand), shape["turns"], shape["low_singles"], shape["bomb_turns"], int(flush),
        len(info["wild_cards"]), len(ranks.get(level, ())), len(ranks.get(13 if level == 14 else 14, ())),
        len(info["jokers_small"]), len(info["jokers_big"]), int(finish), 1.0 / max(1, shape["turns"]),
    )


def race_features(resources: Tuple[float, ...], distance: int) -> Tuple[float, ...]:
    leading = int(distance == 0)
    return resources + (leading, leading * resources[-1], distance)


def race_choices(state: Dict, cache: Dict) -> Dict[str, Tuple[float, ...]]:
    order = state["turn_order"]
    offset = order.index(state["current_turn"])
    level = state["level_rank"]
    rows = {}
    for pid in order[offset:] + order[:offset]:
        hand = state["players"][pid]["hand"]
        if not hand:
            continue
        key = (level, tuple(sorted(card["id"] for card in hand)))
        if key not in cache:
            cache[key] = hand_features(hand, level)
        rows[pid] = race_features(cache[key], len(rows))
    return rows


def finish_payoffs(state: Dict, observer: str) -> Dict[Tuple, float]:
    """Freeze the pre-promotion match objective for every possible finish order."""
    prefix = tuple(state["finish_order"])
    active = [pid for pid in state["turn_order"] if pid not in prefix]
    return {
        prefix + tail: ai.call(rules, "_settled_round_value", {**state, "finish_order": prefix + tail}, observer)
        for tail in itertools.permutations(active)
    }


def expected_payoff(rows: Dict[str, Tuple], prefix: Tuple, payoffs: Dict[Tuple, float],
                    coefficients: Tuple = RACE) -> float:
    """Integrate the finish-order distribution, conditional on already awarded places."""
    rates = {pid: math.exp(_logit(features, coefficients)) for pid, features in rows.items()}
    expected = 0.0
    for order, payoff in payoffs.items():
        if order[:len(prefix)] != prefix:
            continue
        probability = 1.0
        remaining = sum(rates.values())
        for player in order[len(prefix):-1]:
            probability *= rates[player] / remaining
            remaining -= rates[player]
        expected += probability * payoff
    return expected


def move_key(cards: List[Dict], combo: Dict, level: int) -> Tuple:
    material = tuple(sorted((card["rank"] or 0, card.get("joker") or "", rules._is_wild(card, level))
                            for card in cards))
    return combo["type"], rules._combo_value(combo), material


def move_choices(hand: List[Dict], level: int, target: Optional[Dict], hard_bombs: bool) -> List[Tuple]:
    """Materialize one representative per move for the inexpensive continuation policy."""
    local = {
        "players": {"actor": {"hand": hand, "finished": False}}, "current_turn": "actor",
        "phase": "playing", "level_rank": level, "current_trick": {"combo": target} if target else None,
        "config": {"bot_action_materializations": 1, "hard_bomb_beats_soft": hard_bombs},
    }
    by_id = rules._map_hand_by_id(hand)
    choices = {}
    for ids in rules._list_hint_options(local, "actor"):
        cards = [by_id[identifier] for identifier in ids]
        combo = rules._evaluate_play_combo(local, cards)
        if not combo or (target and not rules._compare_combos(target, combo, level, local["config"])):
            continue
        key = move_key(cards, combo, level)
        if key not in choices:
            choices[key] = (ids, cards, combo, key)
    return list(choices.values())


def move_features(hand: List[Dict], level: int, choices: List[Tuple], partner_size: int,
                  enemy_size: int, target: Optional[Dict], partner_top: bool,
                  top_size: int, last_reply: bool) -> List[Tuple[float, ...]]:
    """Only own cards and public counts enter an acting seat's decision."""
    info = rules._hand_info(hand, level)
    ranks = info["normals_by_rank"]
    flushes = rules._find_straight_flush_candidates(hand, level, info=info)
    flush_ids = {identifier for _high, ids in flushes for identifier in ids}
    urgency = 1.0 / max(1, enemy_size)
    own_urgency = 1.0 / len(hand)
    rows = []
    for ids, cards, combo, _key in choices:
        kind = combo["type"]
        bomb = int(kind in rules.BOMB_TYPES)
        power = rules._combo_value(combo)
        strength = (power - 5) / 9 if "high_value" in combo else (max(49, min(power, 60)) - 49) / 11
        counts = {}
        wilds = jokers = 0
        for card in cards:
            if rules._is_wild(card, level):
                wilds += 1
            elif card.get("joker"):
                jokers += 1
            else:
                rank = card["rank"]
                counts[rank] = counts.get(rank, 0) + 1
        split = [rank for rank, count in counts.items() if count < len(ranks[rank])]
        finish = (len(hand) - len(ids) <= 10 and
                  bool(rules._evaluate_combo(rules._remove_cards(hand, ids), level, {})))
        row = (
            int(kind == "single"), int(kind == "pair"), int(kind == "three"),
            int(kind == "full_house"), int(kind == "straight"), int(kind == "three_pairs"),
            int(kind == "steel_plate"), bomb, rules._bomb_tier(combo) if bomb else 0,
            strength, counts.get(level, 0), wilds, jokers, len(split),
            sum(len(ranks[rank]) >= 4 for rank in split),
            int(kind != "straight_flush" and not flush_ids.isdisjoint(ids)), int(finish),
            int(len(ids) == partner_size), int(len(ids) == enemy_size),
        )
        if target:
            row += (
                int(partner_top), int(partner_top and not top_size),
                0.0 if partner_top else 1.0 / max(1, top_size), int(last_reply),
                int(bomb and target["type"] in rules.BOMB_TYPES), bomb * urgency,
                bomb * own_urgency, own_urgency, strength * urgency,
            )
        rows.append(row)
    if target:
        rows.append((0.0,) * len(REPLY_FEATURES))
    return rows


def public_context(state: Dict, actor: str) -> Tuple:
    team = rules._team_of(state, actor)
    partner = rules._teammate_of(state, actor)
    sizes = {pid: len(data["hand"]) for pid, data in state["players"].items()}
    enemy = min((size for pid, size in sizes.items() if size and rules._team_of(state, pid) != team), default=0)
    trick = state.get("current_trick") or {}
    top = trick.get("player_id")
    last = bool(trick and state["pass_count"] + 1 == rules._trick_passes_needed(state))
    return sizes[partner], enemy, trick.get("combo"), top == partner, sizes.get(top, 0), last


def continuation(hand: List[Dict], level: int, context: Tuple, hard_bombs: bool,
                 rng: Optional[random.Random], cache: Dict) -> Dict:
    """Sample or take the mode of a policy conditioned only on the actor's view."""
    target = context[2]
    if len(hand) <= 10 and rules._can_play_all(hand, level, {}, target):
        return {"type": "play", "card_ids": [card["id"] for card in hand]}
    key = (level, hard_bombs, tuple(sorted(card["id"] for card in hand)), context[:2],
           tuple(sorted((target or {}).items())), context[3:])
    if key not in cache:
        ordered = sorted(hand, key=lambda card: card["id"])
        choices = move_choices(ordered, level, target, hard_bombs)
        actions = [{"type": "play", "card_ids": ids} for ids, *_rest in choices]
        if target:
            actions.append({"type": "pass"})
        if not actions:
            raise trick.IncompleteTrick("no_lead")
        scores = [0.0]
        if len(actions) > 1:
            features = move_features(ordered, level, choices, *context)
            scores = [_logit(row, REPLY if target else LEAD) for row in features]
        cache[key] = (actions, scores)
    actions, scores = cache[key]
    if rng is None or len(actions) == 1:
        return actions[max(range(len(scores)), key=scores.__getitem__)]
    return rng.choices(actions, weights=[math.exp(score) for score in scores])[0]


def rollout(world: Dict, action: Dict, payoffs: Dict[Tuple, float], budget: trick.TrickBudget,
            moves: Dict, resources: Dict, rng: Optional[random.Random], horizon: int) -> float:
    """Advance through closed tricks. A pass never consumes a trick on its own."""
    if not world.get("_ai_sampled_world"):
        raise trick.IncompleteTrick("unsampled_world")
    state = rules._clone_search_state(world)
    level = state["level_rank"]
    hard_bombs = bool(state["config"].get("hard_bomb_beats_soft"))
    closed = 0
    while True:
        budget.check()
        _, error = rules.GuandanGame.apply_action(state, state["current_turn"], action)
        if error:
            raise trick.IncompleteTrick("illegal_continuation: " + error)
        if state["phase"] != "playing":
            return payoffs[tuple(state["finish_order"])]
        actor = state["current_turn"]
        hand = state["players"][actor]["hand"]
        if not state.get("current_trick"):
            closed += 1
            if closed >= horizon and not (len(hand) <= 10 and rules._can_play_all(hand, level, {}, None)):
                return expected_payoff(race_choices(state, resources), tuple(state["finish_order"]), payoffs)
        action = continuation(hand, level, public_context(state, actor), hard_bombs, rng, moves)
