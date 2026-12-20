import copy
import hashlib
import itertools
import math
import random
import threading
import time
from contextlib import contextmanager
from typing import Callable, Dict, Iterator, List, Optional, Tuple

from game.guandan_hand import partition_hand

BOMB_TYPES = ("bomb", "straight_flush", "heavenly")
STRUCTURED_RUNOUT_TYPES = ("full_house", "straight", "three_pairs", "steel_plate")

# Shared single-card strength bands used throughout Guandan heuristics.
LOW_SINGLE_VALUE_MAX = 58
CONTROL_SINGLE_VALUE_MIN = 60
HIGH_CONTROL_SINGLE_VALUE_MIN = 70
PREMIUM_SINGLE_VALUE_MIN = 80
TOP_SINGLE_VALUE_MIN = 90
BOMB_CLOSEOUT_MIN_VALUE = 8.0

UNKNOWN_PUBLIC_HAND_AFTER = 99.0

_CORE_LOCAL = threading.local()


BLACKLIST_COMPONENTS = {
    "response_material_prior": "soft_candidate_prior",
    "overbomb_prior": "soft_overbomb_prior",
}
BLACKLIST_REASONS = {
    "response_material_prior": "An alternative response preserves more material.",
    "overbomb_prior": "A clean ordinary response can preserve the bomb.",
}


def _blacklist_value_mode() -> bool:
    return bool(getattr(_CORE_LOCAL, "blacklist_value_mode", False))


@contextmanager
def _blacklist_value_scoring() -> Iterator[None]:
    """Evaluate value recursively without the two candidate policy penalties."""
    previous = _blacklist_value_mode()
    _CORE_LOCAL.blacklist_value_mode = True
    try:
        yield
    finally:
        _CORE_LOCAL.blacklist_value_mode = previous


def _blacklist_separate_value(state: Dict) -> bool:
    config = state.get("config", {})
    # Existing NN checkpoints consume legacy heuristic features.
    return (str(config.get("bot_mode", "auto")).strip().lower() != "nn"
            and bool(config.get("bot_blacklist_separate_value", False)))


def _blacklist_cache_signature(state: Dict, player_id: str) -> Tuple:
    cache = state.get("_ai_eval_cache") or {}
    return (
        "candidate_blacklist_v1", _blacklist_separate_value(state), _blacklist_value_mode(),
        tuple((name, tuple(sorted((key[1], value) for key, value in cache.get(name, {}).items()
                                 if key[0] == player_id)))
              for name in ("response_soft_penalties", "overbomb_soft_penalties")),
    )


def _candidate_blacklist_penalties(
    state: Dict, player_id: str, cards: Optional[List[int]], *, relay_bonus: float = 0.0,
) -> Dict[str, float]:
    """Read finite policy costs. Never prune candidates or trigger scoring."""
    if not cards:
        return {}
    penalties = {}
    response = _response_soft_pruning_penalty(state, player_id, cards)
    overbomb = _overbomb_soft_pruning_penalty(state, player_id, cards)
    if math.isfinite(response) and response > 0.001 and relay_bonus <= 0.001:
        penalties["response_material_prior"] = response
    if math.isfinite(overbomb) and overbomb > 0.001:
        penalties["overbomb_prior"] = overbomb
    return penalties


def _blacklist_component_penalty(components: Dict[str, float]) -> float:
    return sum(max(0.0, -components.get(name, 0.0)) for name in BLACKLIST_COMPONENTS.values())


def _blacklist_action_components(
    state: Dict, player_id: str, cards: Optional[List[int]],
    value_components: Optional[Dict[str, float]] = None,
) -> Dict[str, float]:
    if not cards or not state.get("current_trick"):
        return {}
    if not _candidate_blacklist_penalties(state, player_id, cards):
        return {}
    if value_components is None:
        features = _candidate_features(state, player_id, cards)
        combo = features.get("combo")
        if not combo:
            return {}
        with _blacklist_value_scoring():
            value_components = _shared_response_tactical_components(
                state, player_id, cards, combo, features,
            )
    penalties = _candidate_blacklist_penalties(
        state, player_id, cards, relay_bonus=value_components.get("clean_single_relay", 0.0),
    )
    return {BLACKLIST_COMPONENTS[name]: -penalty for name, penalty in penalties.items()}


def _blacklist_search_scale(values: List[float]) -> float:
    center = sum(values) / max(1, len(values))
    scale = max(1.0, max((abs(value - center) for value in values), default=0.0))
    return (3.8 if len(values) <= 2 else 2.2) / scale


def _blacklist_search_costs(
    state: Dict, player_id: str, actions: List[Dict],
    budget_check: Optional[Callable[[], None]] = None,
) -> Dict[Tuple, Dict]:
    """Convert root policy costs using the existing MCTS heuristic-prior scale.

    This is an explicit policy prior, not a calibrated terminal-value estimate.
    World outcomes and confidence intervals must remain unmodified.
    """
    if not _blacklist_separate_value(state) or not state.get("current_trick"):
        return {}
    if budget_check:
        budget_check()
    options = [action["card_ids"] for action in actions if action.get("type") == "play"]
    _filter_overbomb_options(state, player_id, _rank_response_options(state, player_id, options))
    depth = state.get("config", {}).get("bot_search_depth", 1)
    cached = _get_cached_heuristic_scored_candidates(state, player_id, depth) or []
    scores = {_cards_key(cards or []): (score, components) for cards, score, components in cached}
    values = []
    costs = {}
    for action in actions:
        if budget_check:
            budget_check()
        cards = action.get("card_ids") if action.get("type") == "play" else None
        entry = scores.get(_cards_key(cards or []))
        if (entry is not None and not entry[1].get("anytime_partial")
                and "anytime_quick_score" not in entry[1]):
            value = entry[0] + _blacklist_component_penalty(entry[1])
            components = _blacklist_action_components(state, player_id, cards, entry[1])
        else:
            with _blacklist_value_scoring():
                value = _quick_candidate_score(state, player_id, cards)
            components = _blacklist_action_components(state, player_id, cards)
        values.append(value)
        costs[_action_identity(action)] = {"penalty": -sum(components.values())}
    scale = _blacklist_search_scale(values)
    for cost in costs.values():
        cost.update(score_penalty=cost["penalty"] * scale, scale=scale)
    if budget_check:
        budget_check()
    return costs


@contextmanager
def complete_heuristic_scoring() -> Iterator[None]:
    """Finish the real decision; deadlines still bound subsequent tree search.

    Wall-clock speed must not decide which root candidates or scoring terms
    exist. Internal rollout callers can continue using the bounded selector.
    """
    previous = getattr(_CORE_LOCAL, "complete_heuristic", False)
    _CORE_LOCAL.complete_heuristic = True
    try:
        yield
    finally:
        _CORE_LOCAL.complete_heuristic = previous


def _get_core():
    return getattr(_CORE_LOCAL, "value", None)


class _CoreProxy:
    def __getattr__(self, name: str):
        core = _get_core()
        if core is None:
            raise RuntimeError("guandan_ai core accessed without binding")
        return getattr(core, name)


_CORE = _CoreProxy()


def call(core, name: str, *args, **kwargs):
    prev = _get_core()
    previous_legacy = getattr(_CORE_LOCAL, "legacy_heuristics", False)
    if args and isinstance(args[0], dict) and "config" in args[0]:
        _CORE_LOCAL.legacy_heuristics = str(args[0]["config"].get("bot_mode", "auto")).strip().lower() == "nn"
    previous_candidates = getattr(_CORE_LOCAL, "decomposition_candidates", None)
    previous_fast_summaries = getattr(_CORE_LOCAL, "fast_decomposition_summaries", None)
    previous_bounded_metrics = getattr(_CORE_LOCAL, "bounded_hand_values", None)
    if prev is not core:
        # Reuse exact physical subhands across greedy/global plans and finalists
        # within this call tree. Do not leak synthetic search IDs to another turn.
        _CORE_LOCAL.decomposition_candidates = {}
        _CORE_LOCAL.fast_decomposition_summaries = {}
        _CORE_LOCAL.bounded_hand_values = {}
    had_deadline = hasattr(_CORE_LOCAL, "deadline")
    prev_deadline = getattr(_CORE_LOCAL, "deadline", None)
    requested_deadline = kwargs.get("deadline")
    _CORE_LOCAL.value = core
    if requested_deadline is not None:
        if prev_deadline is None:
            _CORE_LOCAL.deadline = requested_deadline
        else:
            _CORE_LOCAL.deadline = min(prev_deadline, requested_deadline)
    try:
        return globals()[name](*args, **kwargs)
    finally:
        _CORE_LOCAL.value = prev
        _CORE_LOCAL.legacy_heuristics = previous_legacy
        if prev is not core:
            if previous_candidates is None:
                delattr(_CORE_LOCAL, "decomposition_candidates")
            else:
                _CORE_LOCAL.decomposition_candidates = previous_candidates
            if previous_fast_summaries is None:
                delattr(_CORE_LOCAL, "fast_decomposition_summaries")
            else:
                _CORE_LOCAL.fast_decomposition_summaries = previous_fast_summaries
            if previous_bounded_metrics is None:
                delattr(_CORE_LOCAL, "bounded_hand_values")
            else:
                _CORE_LOCAL.bounded_hand_values = previous_bounded_metrics
        if had_deadline:
            _CORE_LOCAL.deadline = prev_deadline
        elif hasattr(_CORE_LOCAL, "deadline"):
            delattr(_CORE_LOCAL, "deadline")


def _current_deadline(explicit: Optional[float] = None) -> Optional[float]:
    if getattr(_CORE_LOCAL, "complete_heuristic", False):
        return None
    inherited = getattr(_CORE_LOCAL, "deadline", None)
    if explicit is None:
        return inherited
    if inherited is None:
        return explicit
    return min(explicit, inherited)


def _deadline_expired(explicit: Optional[float] = None) -> bool:
    deadline = _current_deadline(explicit)
    return deadline is not None and time.perf_counter() >= deadline


def _deadline_remaining(explicit: Optional[float] = None) -> Optional[float]:
    deadline = _current_deadline(explicit)
    if deadline is None:
        return None
    return deadline - time.perf_counter()


def _bounded_finalist_scoring() -> bool:
    """Return whether detailed scoring must use deadline-safe approximations."""
    return bool(getattr(_CORE_LOCAL, "bounded_finalist_scoring", False))


def _proxy(name: str):
    def wrapped(*args, **kwargs):
        core = _get_core()
        if core is None:
            raise RuntimeError(f"guandan_ai.{name} called without core binding")
        return getattr(core, name)(*args, **kwargs)

    wrapped.__name__ = name
    return wrapped


class _GuandanGameProxy:
    def __getattr__(self, name: str):
        core = _get_core()
        if core is None:
            raise RuntimeError("guandan_ai.GuandanGame accessed without core binding")
        return getattr(core.GuandanGame, name)


def _report_progress(
    progress_callback: Optional[Callable[[str, float, Optional[str]], None]],
    stage: str,
    progress: float,
    detail: Optional[str] = None,
) -> None:
    if not callable(progress_callback):
        return
    try:
        progress_callback(stage, max(0.0, min(0.99, float(progress))), detail)
    except Exception:
        pass


def _report_progress_scaled(
    progress_callback: Optional[Callable[[str, float, Optional[str]], None]],
    stage: str,
    start: float,
    end: float,
    local_progress: float,
    detail: Optional[str] = None,
) -> None:
    clamped = max(0.0, min(1.0, float(local_progress)))
    _report_progress(progress_callback, stage, start + (end - start) * clamped, detail)


GuandanGame = _GuandanGameProxy()
_map_hand_by_id = _proxy("_map_hand_by_id")
_card_label = _proxy("_card_label")
_remove_cards = _proxy("_remove_cards")
_single_order_value = _proxy("_single_order_value")
_point_order_value = _proxy("_point_order_value")
_is_joker = _proxy("_is_joker")
_is_wild = _proxy("_is_wild")
_evaluate_combo = _proxy("_evaluate_combo")
_evaluate_play_combo = _proxy("_evaluate_play_combo")
_team_of = _proxy("_team_of")
_teammate_of = _proxy("_teammate_of")
_best_response_play_score = _proxy("_best_response_play_score")
_best_takeover_opportunity = _proxy("_best_takeover_opportunity")
_takeover_opportunity_score = _proxy("_takeover_opportunity_score")
_response_material_cost = _proxy("_response_material_cost")
_control_group_break_penalty = _proxy("_control_group_break_penalty")
_group_fragment_penalty = _proxy("_group_fragment_penalty")
_shape_transition_score = _proxy("_shape_transition_score")
_play_structure_delta = _proxy("_play_structure_delta")
_rank_count_map = _proxy("_rank_count_map")
_cards_use_special_material = _proxy("_cards_use_special_material")
_hand_info = _proxy("_hand_info")
_rank_strength = _proxy("_rank_strength")
_list_hint_options = _proxy("_list_hint_options")
_list_single_options = _proxy("_list_single_options")
_list_rank_group_options = _proxy("_list_rank_group_options")
_list_full_house_options = _proxy("_list_full_house_options")
_list_straight_options = _proxy("_list_straight_options")
_list_three_pairs_options = _proxy("_list_three_pairs_options")
_list_steel_plate_options = _proxy("_list_steel_plate_options")
_ranks_sorted_by_strength = _proxy("_ranks_sorted_by_strength")
_rank_response_options = _proxy("_rank_response_options")
_rank_lead_options = _proxy("_rank_lead_options")
_choose_lead_play = _proxy("_choose_lead_play")
_can_play_all = _proxy("_can_play_all")
_minimal_bomb_response = _proxy("_minimal_bomb_response")
_find_bomb_candidates = _proxy("_find_bomb_candidates")
_compare_combos = _proxy("_compare_combos")
_combo_value = _proxy("_combo_value")
_lead_option_score = _proxy("_lead_option_score")
_max_tribute_cards = _proxy("_max_tribute_cards")
_eligible_return_cards = _proxy("_eligible_return_cards")
_full_deck = _proxy("_full_deck")
_hypergeom_hit_probability = _proxy("_hypergeom_hit_probability")
_bomb_tier = _proxy("_bomb_tier")

_HAND_STRUCTURE_CACHE: Dict[Tuple[int, Tuple[str, ...]], Dict[str, float]] = {}
_HAND_STRUCTURE_CACHE_LIMIT = 4096
_HAND_STRENGTH_CACHE: Dict[Tuple[int, Tuple[str, ...]], float] = {}
_HAND_STRENGTH_CACHE_LIMIT = 4096
_HAND_TURNS_CACHE: Dict[Tuple[int, Tuple[str, ...]], float] = {}
_HAND_TURNS_CACHE_LIMIT = 4096
_cards_key = _proxy("_cards_key")
_dedupe_card_sets = _proxy("_dedupe_card_sets")
_next_active_player = _proxy("_next_active_player")


def _teammate_response_window_open(state: Dict, player_id: str) -> bool:
    """Whether passing now still gives the teammate a turn on this top play.

    ``trick_plays`` is a display of each seat's latest action, including actions
    against older top plays. Only seat order and passes since the latest play
    determine who can still respond before the trick closes.
    """
    current_trick = state.get("current_trick")
    order = state.get("turn_order") or []
    teammate = _teammate_of(state, player_id)
    if not current_trick or not teammate or player_id not in order or teammate not in order:
        return False
    if state.get("current_turn", player_id) != player_id:
        return False
    leader = current_trick.get("player_id")
    if leader not in order or leader in (player_id, teammate):
        return False
    active = [pid for pid in order if not state["players"][pid].get("finished")]
    if player_id not in active or teammate not in active:
        return False

    passes_needed = _CORE._trick_passes_needed(state)
    passes = max(0, int(state.get("pass_count") or 0)) + 1
    start = order.index(player_id)
    for offset in range(1, len(order)):
        if passes >= passes_needed:
            return False
        pid = order[(start + offset) % len(order)]
        if pid == leader:
            return False
        if pid not in active:
            continue
        if pid == teammate:
            return True
        passes += 1
    return False


def _teammate_public_response_pool(
    state: Dict, player_id: str, teammate: str
) -> Tuple[List[Dict], List[Dict]]:
    """Return unassigned public-pool cards and publicly known teammate cards."""
    known_ids = set(state.get("seen_cards", []) or [])
    known_ids.update(card["id"] for card in state["players"].get(player_id, {}).get("hand", []))
    known_ids.update((state.get("current_trick") or {}).get("cards") or [])
    owners = {}
    for raw_id, owner in (state.get("known_card_owners") or {}).items():
        try:
            owners[int(raw_id)] = owner
        except (TypeError, ValueError):
            continue

    available = []
    locked = []
    for card in _full_deck():
        if card["id"] in known_ids:
            continue
        owner = owners.get(card["id"])
        if owner == teammate:
            locked.append(card)
        elif owner is None:
            available.append(card)
    return available, locked


def _teammate_future_control_probability(state: Dict, player_id: str) -> float:
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0
    teammate = _teammate_of(state, player_id)
    if not teammate or state["players"][teammate]["finished"]:
        return 0.0
    if not _teammate_response_window_open(state, player_id):
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0
    combo = current_trick.get("combo") or {}
    if combo.get("type") != "single":
        return 0.0
    threshold = combo.get("rank_value", 0)
    if threshold < CONTROL_SINGLE_VALUE_MIN:
        return 0.0

    return _teammate_single_response_probability(state, player_id, threshold)


def _teammate_single_response_probability(
    state: Dict,
    player_id: str,
    threshold: float,
) -> float:
    """Estimate a teammate's public-information chance to beat a single."""
    current_trick = state.get("current_trick")
    teammate = _teammate_of(state, player_id)
    if not current_trick or not teammate:
        return 0.0
    if not _teammate_response_window_open(state, player_id):
        return 0.0

    level_rank = state["level_rank"]
    teammate_count = len(state["players"][teammate]["hand"])
    if teammate_count <= 0:
        return 0.0
    unknown_cards, locked = _teammate_public_response_pool(state, player_id, teammate)
    if any(_single_order_value(card, level_rank) > threshold for card in locked):
        return 1.0
    target_hits = [card for card in unknown_cards if _single_order_value(card, level_rank) > threshold]
    if not target_hits:
        return 0.0

    free_slots = max(0, teammate_count - len(locked))
    return _hypergeom_hit_probability(len(unknown_cards), len(target_hits), free_slots)


def _teammate_hand_reply_willingness(
    hand: List[Dict], level_rank: int, combo: Dict, config: Dict, urgent: bool,
) -> float:
    """Cheap material-aware intent, without calling a player's decision policy."""
    if not hand:
        return 0.0
    if _can_play_all(hand, level_rank, config, combo):
        return 1.0
    combo_type = combo.get("type")
    info = _hand_info(hand, level_rank)
    threshold = _combo_numeric_value(combo)
    if combo_type == "single":
        options = [[card["id"]] for card in hand if _single_order_value(card, level_rank) > threshold]
    elif combo_type in ("pair", "three"):
        options = _list_rank_group_options(hand, level_rank, threshold,
                                           2 if combo_type == "pair" else 3, 1, info=info)
    else:
        generators = {
            "full_house": _list_full_house_options,
            "straight": _list_straight_options,
            "three_pairs": _list_three_pairs_options,
            "steel_plate": _list_steel_plate_options,
        }
        generator = generators.get(combo_type)
        if generator is None:
            return 0.0
        options = generator(hand, level_rank, threshold, 1, info=info)
    by_id = _map_hand_by_id(hand)
    counts = _rank_count_map(hand, level_rank)
    jokers = {kind: sum(card.get("joker") == kind for card in hand) for kind in ("small", "big")}
    best = 0.0
    for card_ids in options:
        selected = [by_id[card_id] for card_id in card_ids]
        response = _CORE._evaluate_combo_for_type(selected, level_rank, config, combo_type)
        if (not response or response.get("type") != combo_type
                or not _compare_combos(combo, response, level_rank, config)):
            continue
        willingness = 1.0 if urgent or len(hand) - len(selected) <= 5 else 0.9
        spent = _rank_count_map(selected, level_rank)
        for rank, quantity in spent.items():
            if quantity < counts[rank]:
                willingness *= 0.15 if counts[rank] >= 4 else 0.45 if combo_type == "single" else 0.7
        for kind, quantity in jokers.items():
            used = sum(card.get("joker") == kind for card in selected)
            if 0 < used < quantity:
                willingness *= 0.35
            if used and min(jokers.values()) >= 2:
                willingness *= 0.2
        if any(_is_wild(card, level_rank) for card in selected):
            willingness *= 0.3
        if urgent:
            willingness = max(0.85, willingness)
        best = max(best, willingness)
    return best


def _teammate_response_intent_probability(
    state: Dict, player_id: str, combo: Optional[Dict] = None,
) -> float:
    """Public-pool response support discounted by a bounded willingness model."""
    current = state.get("current_trick") or {}
    teammate = _teammate_of(state, player_id)
    leader = current.get("player_id")
    if (not teammate or not leader or not _teammate_response_window_open(state, player_id)
            or _team_of(state, leader) == _team_of(state, player_id)):
        return 0.0
    combo = combo or current.get("combo") or {}
    hand_count = len(state["players"][teammate].get("hand", []))
    if hand_count < int(combo.get("size") or 1):
        return 0.0
    available, locked = _teammate_public_response_pool(state, player_id, teammate)
    draws = hand_count - len(locked)
    if not 0 <= draws <= len(available):
        return 0.0
    position_key = _heuristic_position_cache_key(state, player_id, 0)
    key = (position_key[:2] + (False,) + position_key[3:],
           combo.get("type"), combo.get("size"), _combo_numeric_value(combo))
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("teammate_response_intent", {})
    if key in cache:
        return cache[key]
    urgent = any(
        _team_of(state, opponent) != _team_of(state, player_id)
        and not state["players"][opponent].get("finished")
        and len(state["players"][opponent].get("hand", [])) <= 2
        for opponent in state.get("turn_order", [])
    )
    ways = math.comb(len(available), draws)
    support = None
    if combo.get("type") == "single":
        support = _teammate_single_response_probability(state, player_id, _combo_numeric_value(combo))
        if support <= 0.0:
            cache[key] = 0.0
            return 0.0
    if ways <= 16:
        samples = itertools.combinations(available, draws)
        sample_count = ways
    else:
        seed = hashlib.blake2b(repr((key, "teammate_intent_v1")).encode(), digest_size=8).digest()
        rng = random.Random(int.from_bytes(seed, "big"))
        if support is not None and not any(
            _single_order_value(card, state["level_rank"]) > _combo_numeric_value(combo) for card in locked
        ):
            hits = [card for card in available
                    if _single_order_value(card, state["level_rank"]) > _combo_numeric_value(combo)]
            misses = [card for card in available if card not in hits]
            sizes = list(range(max(1, draws - len(misses)), min(draws, len(hits)) + 1))
            weights = [math.comb(len(hits), size) * math.comb(len(misses), draws - size) for size in sizes]
            samples = [rng.sample(hits, size) + rng.sample(misses, draws - size)
                       for size in rng.choices(sizes, weights, k=16)]
        else:
            samples = (rng.sample(available, draws) for _ in range(16))
        sample_count = 16
    total = 0.0
    for sampled in samples:
        total += _teammate_hand_reply_willingness(
            locked + list(sampled), state["level_rank"], combo, state.get("config", {}), urgent,
        )
    probability = total / sample_count if sample_count else 0.0
    if support is not None:
        probability = min(support, probability * support if ways > 16 else probability)
        observation = _latest_public_single_pass_observation(state, teammate)
        if (not urgent and observation and observation.get("hand_count") == hand_count
                and observation.get("value", 0) <= _combo_numeric_value(combo)
                and observation.get("leader_id") in state.get("player_teams", {})
                and _team_of(state, observation["leader_id"]) != _team_of(state, player_id)):
            probability *= 0.5
    cache[key] = probability
    return probability


def _teammate_future_response_probability(state: Dict, player_id: str) -> float:
    available = _teammate_future_control_probability(state, player_id)
    if available <= 0.0 or getattr(_CORE_LOCAL, "legacy_heuristics", False):
        return available
    return min(available, _teammate_response_intent_probability(state, player_id))


def _safe_teammate_control_wait_probability(state: Dict, player_id: str) -> float:
    """Value preserving a bomb while a teammate can answer a high single.

    This is a conservation preference, not permission to concede a short enemy's
    finish or delay our own closeout. Only public hand counts and our cards are
    used to decide whether the extra waiting preference is safe.
    """
    current = state.get("current_trick") or {}
    combo = current.get("combo") or {}
    leader = current.get("player_id")
    if not leader or combo.get("type") != "single":
        return 0.0
    if len(state["players"].get(leader, {}).get("hand", [])) <= 5:
        return 0.0
    hand = state["players"].get(player_id, {}).get("hand", [])
    if len(hand) <= 6:
        return 0.0
    if len(hand) <= 10 and _can_play_all(hand, state["level_rank"], state.get("config", {}), combo):
        return 0.0
    if any(_single_order_value(card, state["level_rank"]) > combo.get("rank_value", 0)
           for card in hand):
        return 0.0
    if any(
        not state["players"][pid].get("finished")
        and _team_of(state, pid) != _team_of(state, player_id)
        and len(state["players"][pid].get("hand", [])) <= 2
        for pid in state.get("turn_order", [])
    ):
        return 0.0
    return _teammate_future_response_probability(state, player_id)


def _teammate_lead_context(state: Dict, player_id: str) -> Optional[str]:
    current_trick = state.get("current_trick")
    if not current_trick:
        return None
    teammate = _teammate_of(state, player_id)
    if not teammate:
        return None
    if current_trick.get("player_id") != teammate:
        return None
    return teammate


def _opponents_before_teammate_this_trick(state: Dict, player_id: str) -> int:
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0
    teammate = _teammate_of(state, player_id)
    leader = current_trick.get("player_id")
    order = state.get("turn_order") or []
    if not teammate or teammate not in order or player_id not in order or leader not in order:
        return 0
    if state["players"][teammate]["finished"]:
        return 0

    idx = order.index(player_id)
    opponents = 0
    for offset in range(1, len(order) + 1):
        pid = order[(idx + offset) % len(order)]
        if pid == leader:
            break
        if state["players"][pid]["finished"]:
            continue
        if pid == teammate:
            return opponents
        if _team_of(state, pid) != _team_of(state, player_id):
            opponents += 1
    return 0


def _short_runner_has_natural_teammate_overtake(state: Dict, player_id: str) -> bool:
    """Recognize a short runner's ordinary response that leaves one final play."""
    teammate = _teammate_lead_context(state, player_id)
    finish_order = state.get("finish_order") or []
    if (not teammate or not finish_order
            or _team_of(state, finish_order[0]) == _team_of(state, player_id)):
        return False
    hand = state["players"][player_id]["hand"]
    if not 2 <= len(hand) <= 8 or len(state["players"][teammate]["hand"]) <= len(hand):
        return False
    current_combo = (state.get("current_trick") or {}).get("combo") or {}
    if current_combo.get("type") not in ("pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
        return False
    level_rank = state["level_rank"]
    config = state.get("config", {})
    hand_map = _map_hand_by_id(hand)
    for cards in _list_hint_options(state, player_id):
        play_cards = [hand_map[card_id] for card_id in cards]
        combo = _evaluate_combo(play_cards, level_rank, config)
        if (not combo or combo.get("type") != current_combo.get("type")
                or _cards_use_special_material(play_cards, level_rank)
                or _breaks_bomb_shape(hand, cards, level_rank)):
            continue
        remaining = _remove_cards(hand, cards)
        if remaining and _can_play_all(remaining, level_rank, config, None):
            return True
    return False


def _teammate_protect_bonus(state: Dict, player_id: str) -> float:
    teammate = _teammate_lead_context(state, player_id)
    if not teammate:
        return 0.0
    if _next_opponent_closeout_pressure(state, player_id) > 0.0:
        # Keeping a teammate's low single on top does not protect the team
        # when the next opponent can use it to finish before we act again.
        return 0.0
    if _short_runner_has_natural_teammate_overtake(state, player_id):
        # After the opponents take first place, our short runner needs second
        # place. Do not reward waiting behind a longer partner when a natural
        # same-type response can prepare that finish without spending control.
        return 0.0
    active_counts = [
        len(state["players"][pid]["hand"])
        for pid in state["turn_order"]
        if not state["players"][pid]["finished"]
    ]
    teammate_left = len(state["players"][teammate]["hand"])
    opp_counts = [
        len(state["players"][pid]["hand"])
        for pid in state["turn_order"]
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    bonus = 4.0
    if active_counts and min(active_counts) >= 10:
        bonus += 4.0
    elif teammate_left >= 8:
        bonus += 2.5
    if opp_counts and min(opp_counts) >= 8:
        bonus += 1.5
    return bonus


def _teammate_backstop_confidence(
    state: Dict,
    player_id: str,
    combo: Optional[Dict] = None,
) -> float:
    current_trick = state.get("current_trick")
    teammate = _teammate_of(state, player_id)
    if not current_trick or not teammate:
        return 0.0
    if not _teammate_response_window_open(state, player_id):
        return 0.0

    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0

    trick_combo = combo or current_trick.get("combo") or {}
    combo_type = trick_combo.get("type") or ""
    combo_size = int(trick_combo.get("size") or 0)
    teammate_left = len(state["players"][teammate]["hand"])
    if combo_type not in BOMB_TYPES and combo_size > 0 and teammate_left < combo_size:
        return 0.0

    if combo_type == "single" and not getattr(_CORE_LOCAL, "legacy_heuristics", False):
        return min(0.72, _teammate_response_intent_probability(state, player_id, trick_combo))

    teammate_history = _teammate_public_history_profile(state, player_id)
    if combo_type in ("pair", "three"):
        available, locked = _teammate_public_response_pool(state, player_id, teammate)
        reply_probability = _history_lane_reply_probability(
            state, teammate, trick_combo, available + locked, locked,
        )
        limit = state.get("pass_limits", {}).get(teammate, {}).get(combo_type)
        if limit is not None and _combo_numeric_value(trick_combo) >= limit:
            # A past pass is soft negative evidence. It never proves that the
            # teammate can now cover this lane, or rules a legal reply out.
            reply_probability /= 2.0 - reply_probability
        lane_key = "pair_lane" if combo_type == "pair" else "three_lane"
        lane_weight = 0.03 if combo_type == "pair" else 0.025
        confidence = 0.05 + min(0.12, teammate_history.get(lane_key, 0.0) * lane_weight)
        if teammate_left <= 6:
            confidence += 0.08
        if teammate_left <= 3:
            confidence += 0.05
        # Unrelated plays and repeated passes cannot inflate confidence above
        # the chance that the public pool supplies the required pair/triple.
        if not getattr(_CORE_LOCAL, "legacy_heuristics", False):
            reply_probability = min(reply_probability, _teammate_response_intent_probability(
                state, player_id, trick_combo,
            ))
        return max(0.0, min(0.72, confidence, reply_probability))

    if combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        available, locked = _teammate_public_response_pool(state, player_id, teammate)
        public_pool = locked + (available if len(locked) < teammate_left else [])
        if not _public_pool_supports_same_type_reply(
            public_pool,
            teammate_left,
            state["level_rank"],
            trick_combo,
        ):
            return 0.0

    confidence = 0.05
    confidence += teammate_history.get("confidence", 0.0) * 0.18

    if teammate_left <= 6:
        confidence += 0.08
    if teammate_left <= 3:
        confidence += 0.05

    limits = state.get("pass_limits", {}).get(teammate, {})
    limit = limits.get(combo_type)
    if limit is not None:
        if limit >= _combo_numeric_value(trick_combo):
            confidence += 0.24
        else:
            confidence -= 0.04

    if combo_type == "single":
        confidence += _teammate_future_control_probability(state, player_id) * 0.55
    elif combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        confidence += min(0.1, teammate_history.get("structure_lane", 0.0) * 0.02)

    if combo_type in STRUCTURED_RUNOUT_TYPES and not getattr(_CORE_LOCAL, "legacy_heuristics", False):
        confidence = min(confidence, _teammate_response_intent_probability(state, player_id, trick_combo))
    return max(0.0, min(0.72, confidence))


def _short_enemy_defer_bomb_risk_penalty(state: Dict, player_id: str) -> float:
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0

    combo = current_trick.get("combo") or {}
    combo_type = combo.get("type") or ""
    if 4 <= len(state["players"].get(leader, {}).get("hand", [])) <= 6:
        minimal = _minimal_bomb_response(
            state["players"][player_id]["hand"], state["level_rank"],
            combo, state.get("config", {}),
        )
        if minimal and _retained_bomb_takeover_profile(state, player_id, minimal)["risk"] >= 0.5:
            return 0.0
    if combo_type in BOMB_TYPES:
        leader_left = len(state["players"].get(leader, {}).get("hand", []))
        if leader_left > 8:
            return 0.0
        minimal_bomb = _minimal_bomb_response(
            state["players"][player_id]["hand"],
            state["level_rank"],
            combo,
            state.get("config", {}),
        )
        if minimal_bomb is None:
            return 0.0

        hand = state["players"][player_id]["hand"]
        hand_map = _map_hand_by_id(hand)
        play_cards = [hand_map[cid] for cid in minimal_bomb if cid in hand_map]
        minimal_combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
        if not minimal_combo or minimal_combo.get("type") not in BOMB_TYPES:
            return 0.0

        remaining = _remove_cards(hand, minimal_bomb)
        rank_anchor = _point_order_value(3, state["level_rank"])
        if minimal_combo.get("type") == "bomb":
            rank_pressure = max(0.0, minimal_combo.get("rank_value", rank_anchor) - rank_anchor)
        else:
            rank_pressure = 7.0 + _bomb_tier(minimal_combo) * 1.8

        base = 8.0
        if leader_left <= 8:
            base += 4.5
        if leader_left <= 6:
            base += 4.0
        if leader_left <= 4:
            base += 4.5
        if leader_left <= 2:
            base += 5.5
        if not remaining:
            base += 8.0
        elif len(remaining) <= 4:
            base += 3.5
        elif _estimated_turns_to_finish(remaining, state["level_rank"]) <= 2.2:
            base += 2.0

        teammate_backstop = _teammate_backstop_confidence(state, player_id, combo)
        pressure_adjust = max(0.4, 1.0 - rank_pressure * 0.035)
        return base * pressure_adjust * max(0.45, 1.0 - teammate_backstop)

    if combo_type not in ("single", "pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
        return 0.0

    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    runout_pressure = _structured_enemy_runout_pressure(state, leader, combo)
    if leader_left > 6 and runout_pressure <= 0.0:
        return 0.0

    minimal_bomb = _minimal_bomb_response(
        state["players"][player_id]["hand"],
        state["level_rank"],
        combo,
        state.get("config", {}),
    )
    if minimal_bomb is None:
        return 0.0
    takeover = _best_takeover_opportunity(state, player_id)

    combo_value = _combo_numeric_value(combo)
    if combo_type == "single" and combo_value < 80:
        return 0.0
    if combo_type in ("pair", "three") and combo_value < 80 and leader_left > 4:
        return 0.0

    base = 0.0
    if leader_left <= 6:
        base += 4.0
    if leader_left <= 4:
        base += 5.0
    if leader_left <= 2:
        base += 6.5

    if combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        base += 5.0
    elif combo_type == "three":
        base += 4.0
    elif combo_type == "pair":
        base += 3.0
    elif combo_type == "single":
        base += 2.0

    if combo_value >= 80:
        base += 1.5
    if combo_type in ("straight", "three_pairs", "steel_plate") and combo_value >= 12:
        base += 1.5

    opponents_before_teammate = _opponents_before_teammate_this_trick(state, player_id)
    lane_factor = 1.0 + opponents_before_teammate * 0.6
    if opponents_before_teammate <= 0:
        lane_factor *= 0.72

    history_pressure = _structured_enemy_history_pressure(state, leader, combo)
    if history_pressure > 0.0:
        base += history_pressure
    if runout_pressure > 0.0:
        base += runout_pressure * 0.9
    if leader_left <= 2 and combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        base += 8.0
    elif leader_left <= 2 and combo_type in ("pair", "three"):
        base += 4.0

    takeover_factor = 1.0 + min(0.45, max(0.0, takeover) / 18.0)
    if takeover <= 0.0:
        takeover_factor += 0.12
    teammate_backstop = _teammate_backstop_confidence(state, player_id, combo)
    return base * lane_factor * takeover_factor * (1.0 - teammate_backstop)


def _short_enemy_bomb_takeover_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
    remaining: List[Dict],
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or combo.get("type") not in BOMB_TYPES:
        return 0.0

    leader = _active_enemy_leader(state, player_id)
    if leader is None:
        return 0.0

    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    current_combo = current_trick.get("combo") or {}
    current_type = current_combo.get("type") or ""
    if current_type in BOMB_TYPES:
        if leader_left > 8:
            return 0.0

        base = 7.0
        if leader_left <= 8:
            base += 3.0
        if leader_left <= 6:
            base += 3.0
        if leader_left <= 4:
            base += 3.5
        if leader_left <= 2:
            base += 4.0

        minimal = _minimal_bomb_response(
            state["players"][player_id]["hand"],
            state["level_rank"],
            current_combo,
            state.get("config", {}),
        )
        if minimal is not None and tuple(sorted(minimal)) == tuple(sorted(cards)):
            base += 3.6

        if not remaining:
            base += 8.0
        elif len(remaining) <= 4:
            base += 3.6
        elif _estimated_turns_to_finish(remaining, state["level_rank"]) <= 2.2:
            base += 2.2

        if _find_bomb_candidates(remaining, state["level_rank"]):
            base += 1.2
        teammate_backstop = _teammate_backstop_confidence(state, player_id, current_combo)
        return base * max(0.45, 1.0 - teammate_backstop)

    runout_pressure = _structured_enemy_runout_pressure(state, leader, current_combo)
    if leader_left > 6 and runout_pressure <= 0.0:
        return 0.0

    if current_type not in ("single", "pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
        return 0.0

    hand = state["players"].get(player_id, {}).get("hand", [])
    level_rank = state["level_rank"]
    grouped_control_rank_min = _point_order_value(13, level_rank)
    hand_map = _map_hand_by_id(hand)
    before_turns = _estimated_turns_to_finish(hand, level_rank)
    bomb_projected_turns = (_estimated_turns_to_finish(remaining, level_rank) if remaining else 0.0) + 1.0
    bomb_turn_gain = before_turns - bomb_projected_turns
    bomb_shape_score = bomb_turn_gain * 3.3 + _shape_transition_score(hand, cards, level_rank) * 0.6
    bomb_shape_score += _bomb_followup_upgrade_metrics(state, player_id, cards, combo, remaining).get("score", 0.0) * 0.8

    natural_best_score = None
    clean_natural_exists = False
    bomb_key = tuple(sorted(cards))
    for option in _rank_response_options(state, player_id, _list_hint_options(state, player_id)):
        if tuple(sorted(option)) == bomb_key:
            continue
        play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        natural_combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
        if not natural_combo or natural_combo.get("type") != current_type or natural_combo.get("type") in BOMB_TYPES:
            continue

        natural_remaining = _remove_cards(hand, option)
        natural_projected_turns = (
            (_estimated_turns_to_finish(natural_remaining, level_rank) if natural_remaining else 0.0) + 1.0
        )
        natural_turn_gain = before_turns - natural_projected_turns
        fragment = _group_fragment_penalty(hand, option, level_rank, natural_combo)
        control_break = _control_group_break_penalty(hand, option, level_rank)
        response_cost = _response_material_cost(state, player_id, option, natural_combo)
        shape = _shape_transition_score(hand, option, level_rank)
        uses_special = _cards_use_special_material(play_cards, level_rank)

        natural_score = (
            natural_turn_gain * 3.1
            + shape * 0.6
            - fragment * 1.15
            - control_break * 1.05
            - response_cost * 0.75
        )
        if uses_special:
            natural_score -= 2.4

        is_clean = (
            not uses_special
            and fragment <= 0.35
            and control_break <= 0.35
            and response_cost <= 2.2
        )
        if current_type == "single" and _is_clean_low_single_response(state, player_id, option):
            natural_score += 3.6
            is_clean = True
        elif current_type in ("pair", "three") and is_clean:
            natural_score += 2.6

        if is_clean:
            clean_natural_exists = True
        if natural_best_score is None or natural_score > natural_best_score:
            natural_best_score = natural_score

    if current_type in ("single", "pair", "three") and natural_best_score is not None:
        pressure = 6.5 + max(0, 5 - leader_left) * 2.0
        if current_type == "single":
            return -(pressure + 5.0)
        if clean_natural_exists and natural_best_score >= bomb_shape_score - 1.5:
            return -(pressure + 4.0 + max(0.0, natural_best_score - bomb_shape_score) * 0.7)
        if natural_best_score >= bomb_shape_score + 2.0:
            return -(pressure * 0.85 + (natural_best_score - bomb_shape_score) * 1.05)

    base = 2.5
    if leader_left <= 6:
        base += 2.5
    if leader_left <= 4:
        base += 2.5
    if leader_left <= 2:
        base += 3.0

    if current_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        base += 3.5
    elif current_type == "three":
        base += 2.2
    elif current_type == "single":
        base += 0.8
    else:
        base += 1.4

    history_pressure = _structured_enemy_history_pressure(state, leader, current_combo)
    if history_pressure > 0.0:
        base += history_pressure * 0.9
    if runout_pressure > 0.0:
        base += runout_pressure

    minimal = _minimal_bomb_response(
        state["players"][player_id]["hand"],
        state["level_rank"],
        current_combo,
        state.get("config", {}),
    )
    if minimal is not None and tuple(sorted(minimal)) == tuple(sorted(cards)):
        base += 2.4

    if leader_left <= 2 and current_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        base += 7.5
    elif leader_left <= 2 and current_type in ("pair", "three"):
        base += 3.5

    if not remaining:
        base += 6.0
    elif len(remaining) <= 4:
        base += 3.2
    else:
        after_turns = _estimated_turns_to_finish(remaining, state["level_rank"])
        if after_turns <= 2.2:
            base += 2.0

    if current_type in ("single", "pair", "three") and natural_best_score is None:
        base += 2.4
    elif current_type in ("single", "pair", "three") and bomb_shape_score >= (natural_best_score or 0.0) + 2.5:
        base += min(6.0, bomb_shape_score - (natural_best_score or 0.0))

    teammate_backstop = _teammate_backstop_confidence(state, player_id, current_combo)
    return base * max(0.45, 1.0 - teammate_backstop)


def _bomb_rank_pressure(combo: Dict, level_rank: int) -> float:
    if combo.get("type") == "bomb":
        low_bomb_anchor = _point_order_value(3, level_rank)
        return max(0.0, combo.get("rank_value", low_bomb_anchor) - low_bomb_anchor)
    if combo.get("type") == "straight_flush":
        return 6.0 + _bomb_tier(combo) * 1.5
    if combo.get("type") == "heavenly":
        return 12.0
    return 0.0


def _bomb_followup_upgrade_metrics(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
    remaining: List[Dict],
) -> Dict[str, float]:
    if combo.get("type") not in BOMB_TYPES:
        return {"score": 0.0, "turn_gain": 0.0, "quality_gain": 0.0}

    hand = state["players"].get(player_id, {}).get("hand", [])
    level_rank = state["level_rank"]
    before = _hand_decomposition_summary(hand, level_rank)
    after = _hand_decomposition_summary(remaining, level_rank) if remaining else _empty_hand_decomposition_summary()
    fast_before = _fast_hand_decomposition_summary(hand, level_rank)
    fast_after = _fast_hand_decomposition_summary(remaining, level_rank) if remaining else _empty_hand_decomposition_summary()

    before_turns = before.get("turns", float(len(hand)))
    after_turns = after.get("turns", 0.0)
    projected_turns = 0.0 if not remaining else after_turns + 1.0
    turn_gain = before_turns - projected_turns
    fast_projected_turns = 0.0 if not remaining else fast_after.get("turns", 0.0) + 1.0
    turn_gain = max(turn_gain, fast_before.get("turns", float(len(hand))) - fast_projected_turns)

    before_quality = before.get("score", 0.0) / max(1.0, before_turns)
    if remaining:
        after_quality = after.get("score", 0.0) / max(1.0, after_turns)
    else:
        after_quality = before_quality + 3.0
    quality_gain = after_quality - before_quality
    fast_before_quality = fast_before.get("score", 0.0) / max(1.0, fast_before.get("turns", 0.0))
    if remaining:
        fast_after_quality = fast_after.get("score", 0.0) / max(1.0, fast_after.get("turns", 0.0))
    else:
        fast_after_quality = fast_before_quality + 3.0
    quality_gain = max(quality_gain, fast_after_quality - fast_before_quality)

    score = 0.0
    if turn_gain > 0.0:
        score += min(7.5, turn_gain * 5.2)
    elif turn_gain < 0.0:
        score += max(-4.5, turn_gain * 4.0)

    if quality_gain > 0.0:
        score += min(4.5, quality_gain * 1.75)
    elif quality_gain < 0.0:
        score += max(-2.5, quality_gain * 1.2)

    low_single_relief = before.get("low_singles", 0.0) - after.get("low_singles", 0.0)
    if low_single_relief > 0.01:
        score += min(2.6, low_single_relief * 1.15)

    if after.get("group_turns", 0.0) + 0.01 >= before.get("group_turns", 0.0):
        score += 1.2
    elif after.get("group_turns", 0.0) + 1.01 >= before.get("group_turns", 0.0):
        score += 0.45

    # The residual decomposition already supplies a follow-up shape. Materialize
    # that shape once instead of recursively scoring every possible lead just
    # to award a 0.6–2.0 shape bonus. The old nested call also used the pre-bomb
    # state/hand, so its residual scores did not describe this continuation.
    followup_ids = []
    planned_types = after.get("plan_types") or ()
    if remaining and planned_types:
        followups = [entry for entry in _decomposition_candidates(remaining, level_rank)
                     if entry[1].get("type") == planned_types[0]]
        if followups:
            followup_ids = max(followups, key=lambda entry: entry[2])[0]
    if followup_ids and len(followup_ids) < len(remaining):
        remaining_map = _map_hand_by_id(remaining)
        followup_cards = [remaining_map[cid] for cid in followup_ids if cid in remaining_map]
        followup_combo = _evaluate_combo(followup_cards, level_rank, state.get("config", {}))
        if followup_combo:
            followup_type = followup_combo.get("type") or ""
            if followup_type in ("pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
                score += 1.2
            elif followup_type == "single" and followup_combo.get("rank_value", 0) <= LOW_SINGLE_VALUE_MAX:
                score += 0.6
            if not _cards_use_special_material(followup_cards, level_rank):
                score += 0.8

    pressure_scale = max(0.35, 1.0 - _bomb_rank_pressure(combo, level_rank) * 0.08)
    return {
        "score": max(0.0, score) * pressure_scale,
        "turn_gain": turn_gain,
        "quality_gain": quality_gain,
    }


def _teammate_handoff_bonus_after_bomb(
    state: Dict,
    player_id: str,
    combo: Dict,
    remaining: List[Dict],
) -> float:
    current_trick = state.get("current_trick")
    teammate = _teammate_of(state, player_id)
    if combo.get("type") not in BOMB_TYPES or not current_trick or not teammate or not remaining:
        return 0.0
    if _team_of(state, current_trick.get("player_id")) == _team_of(state, player_id):
        return 0.0
    if state["players"].get(teammate, {}).get("finished"):
        return 0.0

    history = _teammate_public_history_profile(state, player_id)
    confidence = history.get("confidence", 0.0)
    if confidence <= 0.0:
        return 0.0

    level_rank = state["level_rank"]
    remaining_map = _map_hand_by_id(remaining)
    lane_bonus = 0.0

    if history.get("single_lane", 0.0) >= max(history.get("pair_lane", 0.0), history.get("three_lane", 0.0), history.get("structure_lane", 0.0)):
        for option in _list_single_options(remaining, level_rank, 0):
            followup_cards = [remaining_map[cid] for cid in option if cid in remaining_map]
            followup_combo = _evaluate_combo(followup_cards, level_rank, state.get("config", {}))
            if followup_combo and followup_combo.get("type") == "single" and followup_combo.get("rank_value", 0) <= LOW_SINGLE_VALUE_MAX:
                lane_bonus = max(lane_bonus, 1.8)
                break

    if history.get("pair_lane", 0.0) > 0.0:
        for option in _list_rank_group_options(remaining, level_rank, 0, 2):
            followup_cards = [remaining_map[cid] for cid in option if cid in remaining_map]
            followup_combo = _evaluate_combo(followup_cards, level_rank, state.get("config", {}))
            if (
                followup_combo
                and followup_combo.get("type") == "pair"
                and not _cards_use_special_material(followup_cards, level_rank)
            ):
                bonus = 1.2
                if followup_combo.get("rank_value", 0) <= _point_order_value(10, level_rank):
                    bonus += 0.8
                lane_bonus = max(lane_bonus, bonus)
                break

    if history.get("three_lane", 0.0) > 0.0:
        for option in _list_rank_group_options(remaining, level_rank, 0, 3):
            followup_cards = [remaining_map[cid] for cid in option if cid in remaining_map]
            followup_combo = _evaluate_combo(followup_cards, level_rank, state.get("config", {}))
            if (
                followup_combo
                and followup_combo.get("type") == "three"
                and not _cards_use_special_material(followup_cards, level_rank)
            ):
                bonus = 1.5
                if followup_combo.get("rank_value", 0) <= _point_order_value(10, level_rank):
                    bonus += 0.8
                lane_bonus = max(lane_bonus, bonus)
                break

    if history.get("structure_lane", 0.0) > 0.0:
        for option_getter, combo_type, base in (
            (_list_full_house_options, "full_house", 2.4),
            (_list_straight_options, "straight", 2.8),
            (_list_three_pairs_options, "three_pairs", 2.9),
            (_list_steel_plate_options, "steel_plate", 3.0),
        ):
            for option in option_getter(remaining, level_rank, 0):
                followup_cards = [remaining_map[cid] for cid in option if cid in remaining_map]
                followup_combo = _evaluate_combo(followup_cards, level_rank, state.get("config", {}))
                if (
                    followup_combo
                    and followup_combo.get("type") == combo_type
                    and not _cards_use_special_material(followup_cards, level_rank)
                ):
                    lane_bonus = max(lane_bonus, base)
                    break

    return lane_bonus * min(1.0, 0.45 + confidence * 0.55)


def _defer_bomb_upgrade_risk_penalty(state: Dict, player_id: str) -> float:
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0

    combo = current_trick.get("combo") or {}
    if (combo.get("type") or "") in BOMB_TYPES:
        return 0.0
    if (combo.get("type") or "") == "single":
        return 0.0

    hand = state["players"].get(player_id, {}).get("hand", [])
    level_rank = state["level_rank"]
    minimal_bomb = _minimal_bomb_response(hand, level_rank, combo, state.get("config", {}))
    if minimal_bomb is None:
        return 0.0

    hand_map = _map_hand_by_id(hand)
    bomb_cards = [hand_map[cid] for cid in minimal_bomb if cid in hand_map]
    minimal_combo = _evaluate_combo(bomb_cards, level_rank, state.get("config", {}))
    if not minimal_combo or minimal_combo.get("type") not in BOMB_TYPES:
        return 0.0

    # This value is also used as a bonus on the minimal bomb itself.  That
    # bonus is only sound when a stronger bomb is worth preserving.  If a
    # stronger legal bomb leaves a materially better residual hand, rewarding
    # the minimal response can make the bot choose an inferior takeover (for
    # example, QQQQ over a straight flush that cannot be counterbombed).
    legal_bombs = _list_bomb_options(hand, level_rank, combo, state.get("config", {}))
    minimal_key = tuple(sorted(minimal_bomb))
    stronger_bombs = []
    for option in legal_bombs:
        if tuple(sorted(option)) == minimal_key:
            continue
        option_cards = [hand_map[cid] for cid in option if cid in hand_map]
        option_combo = _evaluate_combo(option_cards, level_rank, state.get("config", {}))
        if not option_combo or _bomb_tier(option_combo) <= _bomb_tier(minimal_combo):
            continue
        stronger_bombs.append((option, option_combo))

    if stronger_bombs:
        minimal_remaining = _remove_cards(hand, minimal_bomb)
        minimal_finishes_next = bool(
            minimal_remaining
            and _can_play_all(minimal_remaining, level_rank, state.get("config", {}), None)
        )
        minimal_turns = (
            0.0
            if not minimal_remaining
            else 1.0
            if minimal_finishes_next
            else _hand_decomposition_summary(minimal_remaining, level_rank).get(
                "turns", float(len(minimal_remaining))
            )
        )
        minimal_upgrade = _bomb_followup_upgrade_metrics(
            state, player_id, minimal_bomb, minimal_combo, minimal_remaining
        )
        for option, option_combo in stronger_bombs:
            remaining = _remove_cards(hand, option)
            finishes_next = bool(
                remaining
                and _can_play_all(remaining, level_rank, state.get("config", {}), None)
            )
            turns = (
                0.0
                if not remaining
                else 1.0
                if finishes_next
                else _hand_decomposition_summary(remaining, level_rank).get(
                    "turns", float(len(remaining))
                )
            )
            upgrade = _bomb_followup_upgrade_metrics(
                state, player_id, option, option_combo, remaining
            )
            if (
                (finishes_next and not minimal_finishes_next)
                or turns <= minimal_turns - 0.75
                or upgrade.get("score", 0.0) >= minimal_upgrade.get("score", 0.0) + 2.0
            ):
                return 0.0

    response_options = _rank_response_options(state, player_id, _list_hint_options(state, player_id))
    non_bomb_responses = []
    for option in response_options:
        if tuple(sorted(option)) == tuple(sorted(minimal_bomb)):
            continue
        option_cards = [hand_map[cid] for cid in option if cid in hand_map]
        option_combo = _evaluate_combo(option_cards, level_rank, state.get("config", {}))
        if option_combo and option_combo.get("type") not in BOMB_TYPES:
            non_bomb_responses.append(option)
    if non_bomb_responses:
        return 0.0

    remaining = _remove_cards(hand, minimal_bomb)
    upgrade = _bomb_followup_upgrade_metrics(state, player_id, minimal_bomb, minimal_combo, remaining)
    if upgrade["score"] <= 0.0:
        return 0.0

    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    combo_type = combo.get("type") or ""
    combo_value = _combo_numeric_value(combo)
    base = upgrade["score"] * 1.35
    if leader_left <= 16:
        base += 2.8
    if leader_left <= 12:
        base += 2.2
    if combo_type in ("pair", "three"):
        if combo_value >= _point_order_value(14, level_rank):
            base += 6.5
        elif combo_value >= _point_order_value(13, level_rank):
            base += 3.8
    elif combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        base += 3.2

    backstop = _teammate_backstop_confidence(state, player_id, combo)
    return max(0.0, base * max(0.4, 1.0 - backstop * 0.9))


def _public_card_single_value(card: Dict, level_rank: int) -> int:
    joker = card.get("joker")
    if joker == "big":
        return 100
    if joker == "small":
        return 90
    if card.get("is_wild"):
        return 70
    rank = card.get("rank")
    if rank is None:
        return 0
    return _point_order_value(rank, level_rank)


def _latest_public_single_pass_observation(state: Dict, player_id: str) -> Optional[Dict]:
    """Recover the latest single-card pass with its public endgame context."""
    round_entries = state.get("round_memories") or []
    round_entry = round_entries[-1] if round_entries else None
    if not round_entry:
        return None

    actions = [
        action
        for trick in round_entry.get("tricks", []) or []
        for action in trick.get("actions", []) or []
    ]
    if not actions:
        return None

    hand_counts = {
        pid: len(pdata.get("hand", []))
        + sum(
            len(action.get("cards") or [])
            for action in actions
            if action.get("player_id") == pid and action.get("type") == "play"
        )
        for pid, pdata in state.get("players", {}).items()
    }
    latest = None
    action_index = 0
    for trick in round_entry.get("tricks", []) or []:
        leader_id = None
        combo_type = None
        combo_value = None
        for action in trick.get("actions", []) or []:
            actor = action.get("player_id")
            action_type = action.get("type")
            if action_type == "play":
                cards = action.get("cards") or []
                hand_counts[actor] = hand_counts.get(actor, 0) - len(cards)
                if action.get("hand_count_after") is not None:
                    hand_counts[actor] = int(action.get("hand_count_after"))
                leader_id = actor
                combo_type = action.get("combo_type")
                combo_value = None
                if combo_type == "single":
                    combo_value = max(
                        (_public_card_single_value(card, state["level_rank"]) for card in cards),
                        default=None,
                    )
            elif (
                action_type == "pass"
                and actor == player_id
                and combo_type == "single"
                and combo_value is not None
            ):
                latest = {
                    "value": combo_value,
                    "hand_count": hand_counts.get(player_id, len(state["players"][player_id].get("hand", []))),
                    "leader_id": leader_id,
                    "action_index": action_index,
                }
            action_index += 1

    if latest is not None:
        latest["actions_since"] = max(0, action_index - latest["action_index"] - 1)
    return latest


def _teammate_public_history_profile(state: Dict, player_id: str) -> Dict[str, float]:
    teammate = _teammate_of(state, player_id)
    profile = {
        "confidence": 0.0,
        "play_count": 0.0,
        "pass_count": 0.0,
        "single_lane": 0.0,
        "pair_lane": 0.0,
        "three_lane": 0.0,
        "structure_lane": 0.0,
        "low_single_revealed": 0.0,
        "control_revealed": 0.0,
        "last_hand_after": UNKNOWN_PUBLIC_HAND_AFTER,
    }
    if not teammate:
        return profile

    round_entries = state.get("round_memories") or []
    round_entry = round_entries[-1] if round_entries else None
    if not round_entry:
        return profile

    actions: List[Dict] = []
    for trick in round_entry.get("tricks", []) or []:
        for action in trick.get("actions", []) or []:
            if action.get("player_id") == teammate:
                actions.append(action)
    if not actions:
        return profile

    play_actions = [action for action in actions if action.get("type") == "play"]
    pass_count = sum(1 for action in actions if action.get("type") == "pass")
    profile["play_count"] = float(len(play_actions))
    profile["pass_count"] = float(pass_count)
    if not play_actions:
        profile["confidence"] = min(0.35, pass_count * 0.08)
        return profile

    total = max(1, len(play_actions))
    level_rank = state["level_rank"]
    for idx, action in enumerate(play_actions):
        weight = 0.7 + ((idx + 1) / total) * 0.6
        combo_type = action.get("combo_type") or ""
        hand_after = action.get("hand_count_after")
        if hand_after is not None:
            profile["last_hand_after"] = float(hand_after)

        if combo_type == "single":
            cards = action.get("cards") or []
            value = max((_public_card_single_value(card, level_rank) for card in cards), default=0)
            lane = 0.9
            if value <= LOW_SINGLE_VALUE_MAX:
                profile["low_single_revealed"] += weight
                lane += 0.25
            elif value >= PREMIUM_SINGLE_VALUE_MIN:
                profile["control_revealed"] += weight
                lane += 0.35
            profile["single_lane"] += weight * lane
        elif combo_type == "pair":
            profile["pair_lane"] += weight * 1.0
        elif combo_type == "three":
            profile["three_lane"] += weight * 1.15
        elif combo_type == "full_house":
            profile["pair_lane"] += weight * 0.65
            profile["three_lane"] += weight * 0.9
            profile["structure_lane"] += weight * 0.75
        elif combo_type == "straight":
            profile["structure_lane"] += weight * 1.0
        elif combo_type == "three_pairs":
            profile["pair_lane"] += weight * 1.0
            profile["structure_lane"] += weight * 1.15
        elif combo_type == "steel_plate":
            profile["three_lane"] += weight * 0.95
            profile["structure_lane"] += weight * 1.2
        elif combo_type in BOMB_TYPES:
            profile["control_revealed"] += weight * 0.8

    confidence = 0.22 * len(play_actions) + 0.06 * pass_count
    if profile["last_hand_after"] <= 8:
        confidence += 0.12
    if profile["last_hand_after"] <= 5:
        confidence += 0.12
    profile["confidence"] = min(1.0, confidence)
    return profile


def _public_history_profile_for_target(state: Dict, target_id: str) -> Dict[str, float]:
    profile = {
        "confidence": 0.0,
        "play_count": 0.0,
        "pass_count": 0.0,
        "single_lane": 0.0,
        "pair_lane": 0.0,
        "three_lane": 0.0,
        "structure_lane": 0.0,
        "low_single_revealed": 0.0,
        "control_revealed": 0.0,
        "last_hand_after": UNKNOWN_PUBLIC_HAND_AFTER,
    }
    if not target_id:
        return profile

    round_entries = state.get("round_memories") or []
    round_entry = round_entries[-1] if round_entries else None
    if not round_entry:
        return profile

    actions: List[Dict] = []
    for trick in round_entry.get("tricks", []) or []:
        for action in trick.get("actions", []) or []:
            if action.get("player_id") == target_id:
                actions.append(action)
    if not actions:
        return profile

    play_actions = [action for action in actions if action.get("type") == "play"]
    pass_count = sum(1 for action in actions if action.get("type") == "pass")
    profile["play_count"] = float(len(play_actions))
    profile["pass_count"] = float(pass_count)
    if not play_actions:
        profile["confidence"] = min(0.35, pass_count * 0.08)
        return profile

    total = max(1, len(play_actions))
    level_rank = state["level_rank"]
    for idx, action in enumerate(play_actions):
        weight = 0.7 + ((idx + 1) / total) * 0.6
        combo_type = action.get("combo_type") or ""
        hand_after = action.get("hand_count_after")
        if hand_after is not None:
            profile["last_hand_after"] = float(hand_after)

        if combo_type == "single":
            cards = action.get("cards") or []
            value = max((_public_card_single_value(card, level_rank) for card in cards), default=0)
            lane = 0.9
            if value <= LOW_SINGLE_VALUE_MAX:
                profile["low_single_revealed"] += weight
                lane += 0.25
            elif value >= PREMIUM_SINGLE_VALUE_MIN:
                profile["control_revealed"] += weight
                lane += 0.35
            profile["single_lane"] += weight * lane
        elif combo_type == "pair":
            profile["pair_lane"] += weight * 1.0
        elif combo_type == "three":
            profile["three_lane"] += weight * 1.15
        elif combo_type == "full_house":
            profile["pair_lane"] += weight * 0.65
            profile["three_lane"] += weight * 0.7
            profile["structure_lane"] += weight * 1.0
        elif combo_type in ("straight", "three_pairs", "steel_plate"):
            profile["structure_lane"] += weight * 1.25
            if combo_type == "three_pairs":
                profile["pair_lane"] += weight * 0.55
            elif combo_type == "steel_plate":
                profile["three_lane"] += weight * 0.6
        elif combo_type in BOMB_TYPES:
            profile["control_revealed"] += weight * 0.85

    confidence = 0.22 * len(play_actions) + 0.06 * pass_count
    if profile["structure_lane"] > 0.4:
        confidence += 0.08
    if profile["last_hand_after"] <= 8:
        confidence += 0.06
    profile["confidence"] = min(1.0, confidence)
    return profile


def _recent_public_lane_profile(state: Dict, target_id: str, combo_type: str) -> Dict[str, float]:
    """Recent choices and consecutive lead wins, using public actions only.

    Following a pair is weaker evidence than choosing to lead one. A current
    unanswered lead extends a streak only after a completed win in that lane.
    Changing lanes or losing a trick breaks the control streak.
    """
    tricks = ((state.get("round_memories") or [{}])[-1].get("tricks") or [])[-6:]
    plays = [
        action for trick in tricks for action in (trick.get("actions") or [])
        if action.get("player_id") == target_id and action.get("type") == "play"
    ][-4:]
    matching = sum(action.get("combo_type") == combo_type for action in plays)
    leads = 0
    streak = 0
    for trick_index, trick in enumerate(tricks):
        trick_plays = [action for action in (trick.get("actions") or [])
                       if action.get("type") == "play"]
        if not trick_plays:
            continue
        first = trick_plays[0]
        chosen_lane = first.get("player_id") == target_id and first.get("combo_type") == combo_type
        if chosen_lane:
            leads += 1
        winner = trick.get("winner_id")
        still_leading = (
            trick_index == len(tricks) - 1 and winner is None and chosen_lane
            and trick.get("status") not in ("closed", "completed", "round_end")
            and (state.get("current_trick") or {}).get("player_id") == target_id
            and (state.get("current_trick") or {}).get("combo", {}).get("type") == combo_type
        )
        if chosen_lane and (winner == target_id or still_leading):
            streak += 1
        else:
            streak = 0
    # Recent shedding is a preference signal, not proof of the remaining cards.
    confidence = 0.0
    if matching >= 2:
        confidence = min(1.0, 0.35 + matching * 0.15 + min(leads, 2) * 0.1)
    if streak >= 2:
        confidence = max(confidence, min(1.0, 0.65 + streak * 0.1))
    return {"plays": float(matching), "leads": float(leads),
            "control_streak": float(streak), "confidence": confidence}


def _enemy_lane_control_pressure(state: Dict, player_id: str) -> float:
    """Cost of conceding another chosen lane to an opponent in control."""
    current = state.get("current_trick") or {}
    leader = current.get("player_id")
    combo_type = (current.get("combo") or {}).get("type")
    if (not leader or _team_of(state, leader) == _team_of(state, player_id)
            or combo_type not in ("single", "pair", "three")):
        return 0.0
    streak = _recent_public_lane_profile(state, leader, combo_type)["control_streak"]
    if streak < 2:
        return 0.0
    left = len(state["players"].get(leader, {}).get("hand", []))
    pressure = min(20.0, 6.0 + streak * 3.0 + max(0, 10 - left))
    return pressure if _is_last_defender_against_enemy(state, player_id) else pressure * 0.65


def _history_lane_reply_probability(
    state: Dict, target: str, combo: Dict, available: List[Dict], locked: List[Dict]
) -> float:
    """Ordinary-lane replies conditional on cards publicly locked to a seat."""
    combo_type = combo.get("type")
    if combo_type not in ("single", "pair", "three"):
        return 0.0
    level_rank = state["level_rank"]
    left = len(state["players"][target].get("hand", []))
    free_slots = max(0, left - len(locked))
    locked_ids = {card["id"] for card in locked}
    free = [card for card in available if card["id"] not in locked_ids]
    need = {"single": 1, "pair": 2, "three": 3}[combo_type]
    threshold = combo.get("rank_value", 0)

    def probability(matching: Callable[[Dict], bool]) -> float:
        remaining_need = max(0, need - sum(matching(card) for card in locked))
        if remaining_need == 0:
            return 1.0
        return _hypergeom_at_least(
            len(free), sum(matching(card) for card in free), free_slots, remaining_need,
        )

    if combo_type == "single":
        return probability(lambda card: _single_order_value(card, level_rank) > threshold)
    probabilities = [
        probability(lambda card, rank=rank: not _is_joker(card) and (
            card.get("rank") == rank or _is_wild(card, level_rank)
        ))
        for rank in range(2, 15) if _point_order_value(rank, level_rank) > threshold
    ]
    if combo_type == "pair":
        probabilities.extend(
            probability(lambda card, joker=joker: card.get("joker") == joker)
            for joker in ("small", "big") if _point_order_value(0, level_rank, joker) > threshold
        )
    return _aggregate_event_probability(probabilities)


def _lead_enemy_lane_exposure(state: Dict, player_id: str, combo: Dict) -> float:
    """Public-history risk of feeding an opponent's recently preferred lane.

    This is a bounded tactical score, not a calibrated hand probability. The
    public pool must support a higher reply; history cannot invent missing cards.
    Owning a bomb does not cancel the cards the opponent sheds before we retake.
    """
    # Composite lanes already have structured-runout and breakup policies.
    # This supplements them for the ordinary lanes those policies excluded.
    if state.get("current_trick") or combo.get("type") not in ("single", "pair", "three"):
        return 0.0
    size = int(combo.get("size") or 0)
    if size <= 0 or size >= len(state["players"][player_id]["hand"]):
        return 0.0
    pool = _lead_unknown_pool_cards(state, player_id)
    owners = {int(cid): owner for cid, owner in (state.get("known_card_owners") or {}).items()
              if str(cid).isdigit()}
    penalty = 0.0
    for target in state.get("turn_order", []):
        pdata = state["players"].get(target, {})
        if _team_of(state, target) == _team_of(state, player_id) or pdata.get("finished"):
            continue
        left = len(pdata.get("hand", []))
        if left < size:
            continue
        profile = _recent_public_lane_profile(state, target, combo.get("type"))
        confidence = profile["confidence"]
        if confidence <= 0.0:
            continue
        available = [card for card in pool if owners.get(card["id"], target) == target]
        locked = [card for card in available if owners.get(card["id"]) == target]
        # When every remaining card is public, use only those cards as support.
        if len(locked) == left:
            available = locked
        if not _public_pool_supports_same_type_reply(available, left, state["level_rank"], combo):
            continue
        probability = _history_lane_reply_probability(state, target, combo, available, locked)
        if probability <= 0.0:
            continue
        # History adds preference evidence beyond a uniformly dealt hand, but
        # scarce higher cards must still weaken it. This bounded risk factor is
        # deliberately separate from the physical reply probability.
        likelihood_scale = 0.35 + 0.65 * math.sqrt(max(0.0, probability))
        severity = 5.0 + max(0, 12 - left) * 1.5
        if left <= size * 2:
            severity += 12.0
        penalty = max(penalty, confidence * severity * likelihood_scale)
    return min(32.0, penalty)


def _history_control_single_is_useful(state: Dict, player_id: str, combo: Dict) -> bool:
    """Allow a control single to change lane against a short grouped runner."""
    if (state.get("current_trick") or combo.get("type") != "single"
            or combo.get("rank_value", 0) < TOP_SINGLE_VALUE_MIN):
        return False
    value = combo["rank_value"]
    if sum(_single_order_value(card, state["level_rank"]) == value
           for card in state["players"][player_id]["hand"]) != 1:
        return False  # Do not break a joker pair to change lanes.
    for target in state.get("turn_order", []):
        pdata = state["players"].get(target, {})
        if (_team_of(state, target) == _team_of(state, player_id) or pdata.get("finished")
                or not 2 <= len(pdata.get("hand", [])) <= 6):
            continue
        if any(_recent_public_lane_profile(state, target, lane)["confidence"] >= 0.65
               for lane in ("pair", "three", *STRUCTURED_RUNOUT_TYPES)):
            available, locked = _teammate_public_response_pool(state, player_id, target)
            if any(_single_order_value(card, state["level_rank"]) > value for card in locked):
                continue
            higher = sum(_single_order_value(card, state["level_rank"]) > value for card in available)
            free_slots = max(0, len(pdata["hand"]) - len(locked))
            if _hypergeom_hit_probability(len(available), higher, free_slots) <= 0.25:
                return True
    return False


def _structured_enemy_history_pressure(state: Dict, leader_id: str, combo: Dict) -> float:
    combo_type = combo.get("type") or ""
    if combo_type not in ("pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
        return 0.0
    profile = _public_history_profile_for_target(state, leader_id)
    confidence = profile.get("confidence", 0.0)
    if confidence <= 0.0:
        return 0.0

    pressure = 0.0
    if combo_type == "pair":
        pressure += profile.get("pair_lane", 0.0) * 0.32
    elif combo_type == "three":
        pressure += profile.get("three_lane", 0.0) * 0.38
        pressure += profile.get("pair_lane", 0.0) * 0.12
    else:
        pressure += profile.get("structure_lane", 0.0) * 0.62
        pressure += profile.get("three_lane", 0.0) * 0.16
        pressure += profile.get("pair_lane", 0.0) * 0.12

    if profile.get("last_hand_after", 99.0) <= 8:
        pressure += 0.75
    if profile.get("last_hand_after", 99.0) <= 5:
        pressure += 0.6
    return pressure * min(1.0, 0.45 + confidence * 0.55)


def _structured_enemy_runout_pressure(state: Dict, leader_id: str, combo: Dict) -> float:
    """Measure a trailing streak of public multi-card sheds by the current leader."""
    combo_type = combo.get("type") or ""
    if combo_type not in STRUCTURED_RUNOUT_TYPES or not leader_id:
        return 0.0

    leader_left = len(state["players"].get(leader_id, {}).get("hand", []))
    if (not leader_left or leader_left > 12
            or state["players"].get(leader_id, {}).get("finished")
            or leader_id in state.get("finish_order", [])):
        return 0.0

    actions: List[Dict] = []
    round_entries = state.get("round_memories") or []
    round_entry = round_entries[-1] if round_entries else None
    if round_entry:
        for trick in round_entry.get("tricks", []) or []:
            for action in trick.get("actions", []) or []:
                if action.get("player_id") == leader_id:
                    actions.append(action)

    current_size = int(
        combo.get("size")
        or len((state.get("current_trick") or {}).get("cards") or [])
    )
    latest = actions[-1] if actions else None
    latest_matches_current = bool(
        latest
        and latest.get("type") == "play"
        and latest.get("combo_type") == combo_type
        and int(latest.get("combo_size") or len(latest.get("cards") or []))
        == current_size
        and (
            latest.get("hand_count_after") is None
            or int(latest.get("hand_count_after")) == leader_left
        )
    )
    if not latest_matches_current:
        actions.append(
            {
                "player_id": leader_id,
                "type": "play",
                "combo_type": combo_type,
                "combo_size": current_size,
                "hand_count_after": leader_left,
            }
        )

    streak = 0
    cards_shed = 0
    for action in reversed(actions):
        if (
            action.get("type") != "play"
            or action.get("combo_type") not in STRUCTURED_RUNOUT_TYPES
        ):
            break
        size = int(action.get("combo_size") or len(action.get("cards") or []))
        if size < 5:
            break
        streak += 1
        cards_shed += size

    if streak < 2 or cards_shed < 10:
        return 0.0

    pressure = (streak - 1) * 2.0 + max(0, cards_shed - 5) * 0.45
    if leader_left <= 8:
        pressure += 5.0 + max(0, 8 - leader_left) * 1.2
    elif leader_left <= 10:
        pressure += 2.5
    return min(18.0, pressure)


def _public_revealed_rank_caps_for_target(state: Dict, target_id: str) -> Dict[int, int]:
    if not target_id:
        return {}

    round_entries = state.get("round_memories") or []
    round_entry = round_entries[-1] if round_entries else None
    if not round_entry:
        return {}

    caps: Dict[int, int] = {}
    for trick in round_entry.get("tricks", []) or []:
        for action in trick.get("actions", []) or []:
            if action.get("player_id") != target_id or action.get("type") != "play":
                continue
            cards = action.get("cards") or []
            if not cards:
                continue
            if any(card.get("joker") or card.get("is_wild") for card in cards):
                continue

            rank_counts: Dict[int, int] = {}
            for card in cards:
                rank = card.get("rank")
                if rank is None:
                    continue
                rank_counts[rank] = rank_counts.get(rank, 0) + 1

            combo_type = action.get("combo_type") or ""
            if combo_type == "pair":
                for rank, count in rank_counts.items():
                    if count >= 2:
                        # Natural pairs weakly suggest the player is not hiding a same-rank bomb.
                        caps[rank] = min(caps.get(rank, 8), 1)
            elif combo_type == "three":
                for rank, count in rank_counts.items():
                    if count >= 3:
                        # Natural trips are treated as consuming the rank for future same-rank structures.
                        caps[rank] = min(caps.get(rank, 8), 0)
            elif combo_type == "full_house":
                for rank, count in rank_counts.items():
                    if count >= 3:
                        caps[rank] = min(caps.get(rank, 8), 0)
                    elif count >= 2:
                        caps[rank] = min(caps.get(rank, 8), 1)
            elif combo_type == "bomb":
                for rank, count in rank_counts.items():
                    if count >= 4:
                        caps[rank] = min(caps.get(rank, 8), 0)
    return caps


def _has_natural_same_type_response(
    state: Dict,
    player_id: str,
    combo_type: str,
    exclude_cards: List[int],
) -> bool:
    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    exclude_key = tuple(sorted(exclude_cards))
    for option in _list_hint_options(state, player_id):
        if tuple(sorted(option)) == exclude_key:
            continue
        play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        combo = _evaluate_play_combo(state, play_cards)
        if not combo or combo.get("type") != combo_type:
            continue
        if not _cards_use_special_material(play_cards, state["level_rank"]):
            return True
    return False


def _combo_numeric_value(combo: Dict) -> int:
    if combo.get("type") in ("straight", "three_pairs", "steel_plate"):
        return combo.get("high_value", 0)
    return combo.get("rank_value", 0)


def _choose_lead_play(hand: List[Dict], level_rank: int, config: Dict, state: Dict, bot_id: str) -> List[int]:
    if _can_play_all(hand, level_rank, config, None):
        return [card["id"] for card in hand]
    options: List[List[int]] = []
    options.extend(_list_single_options(hand, level_rank, 0))
    options.extend(_list_rank_group_options(hand, level_rank, 0, 2))
    options.extend(_list_rank_group_options(hand, level_rank, 0, 3))
    options.extend(_list_full_house_options(hand, level_rank, 0))
    options.extend(_list_straight_options(hand, level_rank, 0))
    options.extend(_list_three_pairs_options(hand, level_rank, 0))
    options.extend(_list_steel_plate_options(hand, level_rank, 0))
    options.extend([cand["cards"] for cand in _find_bomb_candidates(hand, level_rank)])
    ranked = _rank_lead_options(state, bot_id, _dedupe_card_sets(options))
    return ranked[0] if ranked else []


def _bomb_tier_for_size(size: int) -> int:
    if size <= 5:
        return size - 3
    return size - 2


def _find_straight_flush_candidates(
    hand: List[Dict], level_rank: int, *, info: Optional[Dict] = None,
) -> List[Tuple[int, List[int]]]:
    if info is None:
        info = _hand_info(hand, level_rank)
    candidates: List[Tuple[int, List[int]]] = []
    for suit in ("spades", "hearts", "clubs", "diamonds"):
        suit_map = info["normals_by_suit"].get(suit, {})
        for seq, high_value in _CORE.STRAIGHT_SEQUENCES:
            cards: List[int] = []
            wilds = list(info["wild_cards"])
            needed = 0
            for rank in seq:
                normals = suit_map.get(rank, [])
                if normals:
                    cards.append(normals[0])
                else:
                    needed += 1
            if needed <= len(wilds):
                cards.extend(wilds[:needed])
                candidates.append((high_value, cards))
    candidates.sort(key=lambda item: item[0])
    return candidates


def _five_of_kind_prefers_four_bomb_with_kicker(hand: List[Dict], level_rank: int, rank: int) -> bool:
    rank_cards = [
        card for card in hand if not _is_joker(card) and not _is_wild(card, level_rank) and card.get("rank") == rank
    ]
    if len(rank_cards) != 5:
        return False

    other_cards = [card for card in hand if card.get("id") not in {card["id"] for card in rank_cards}]
    for kicker in rank_cards:
        reduced_hand = other_cards + [kicker]
        for option in _list_straight_options(reduced_hand, level_rank, 0):
            if kicker["id"] not in option:
                continue
            option_map = _map_hand_by_id(reduced_hand)
            play_cards = [option_map[cid] for cid in option if cid in option_map]
            combo = _evaluate_combo(play_cards, level_rank, {})
            if combo and combo.get("type") == "straight" and not _cards_use_special_material(play_cards, level_rank):
                return True
    return False


def _find_bomb_candidates(
    hand: List[Dict], level_rank: int, materialization_limit: int = 1,
    *, info: Optional[Dict] = None,
) -> List[Dict]:
    if info is None:
        info = _hand_info(hand, level_rank)
    strength = _rank_strength(level_rank)
    wilds = list(info["wild_cards"])
    candidates: List[Dict] = []

    if len(info["jokers_big"]) >= 2 and len(info["jokers_small"]) >= 2:
        candidates.append(
            {
                "type": "heavenly",
                "tier": 9,
                "rank_value": 0,
                "high_value": 0,
                "cards": info["jokers_big"][:2] + info["jokers_small"][:2],
                "uses_wild": False,
            }
        )

    straight_flushes = _find_straight_flush_candidates(hand, level_rank, info=info)
    for high_value, cards in straight_flushes:
        candidates.append(
            {
                "type": "straight_flush",
                "tier": 3,
                "rank_value": 0,
                "high_value": high_value,
                "cards": cards,
                "uses_wild": any(card in wilds for card in cards),
            }
        )

    for rank, card_ids in info["normals_by_rank"].items():
        total = len(card_ids) + len(wilds)
        # Two wild cards can extend the eight natural copies of a rank to a
        # nine- or ten-card bomb.  The rule evaluator accepts these sizes, so
        # candidate generation must not silently stop at eight.
        sizes = list(range(4, min(10, total) + 1))
        for size in sizes:
            tier = _bomb_tier_for_size(size)
            variants = _CORE._materialize_rank_requirements(
                hand,
                level_rank,
                [(rank, size)],
                max(1, int(materialization_limit)),
                info=info,
            )
            wild_ids = set(wilds)
            for cards in variants:
                candidates.append(
                    {
                        "type": "bomb",
                        "tier": tier,
                        "rank_value": strength[rank],
                        "high_value": 0,
                        "cards": cards,
                        "uses_wild": any(card_id in wild_ids for card_id in cards),
                    }
                )
    candidates.sort(key=lambda item: (item["tier"], item["rank_value"], item["high_value"], item["uses_wild"]))
    return candidates


def _pick_bomb_to_beat(hand: List[Dict], level_rank: int, current_combo: Optional[Dict], config: Dict) -> Optional[List[int]]:
    candidates = _find_bomb_candidates(hand, level_rank)
    if not current_combo:
        for cand in candidates:
            if cand["type"] != "heavenly":
                return cand["cards"]
        return candidates[0]["cards"] if candidates else None
    current_type = current_combo["type"]
    if current_type == "heavenly":
        return None
    current_tier = _bomb_tier(current_combo)
    current_rank_value = current_combo.get("rank_value", 0)
    current_high_value = current_combo.get("high_value", 0)
    for cand in candidates:
        if cand["tier"] > current_tier:
            return cand["cards"]
        if cand["tier"] < current_tier:
            continue
        if current_type == "straight_flush":
            if cand["type"] == "straight_flush" and cand["high_value"] > current_high_value:
                return cand["cards"]
            continue
        if cand["type"] == "bomb" and cand["rank_value"] > current_rank_value:
            if config.get("hard_bomb_beats_soft") and cand["rank_value"] == current_rank_value:
                if not cand["uses_wild"]:
                    return cand["cards"]
            return cand["cards"]
    return None


def _list_bomb_options(
    hand: List[Dict], level_rank: int, current_combo: Optional[Dict], config: Dict
) -> List[List[int]]:
    materialization_limit = max(1, min(4, int(config.get("bot_action_materializations", 3))))
    candidates = _find_bomb_candidates(hand, level_rank, materialization_limit)
    if not current_combo:
        return [cand["cards"] for cand in candidates]
    options: List[List[int]] = []
    for cand in candidates:
        combo = {
            "type": cand["type"],
            "size": len(cand["cards"]),
            "rank_value": cand.get("rank_value", 0),
            "high_value": cand.get("high_value", 0),
            "tier": cand.get("tier", 0),
            "uses_wild": cand.get("uses_wild", False),
        }
        if _compare_combos(current_combo, combo, level_rank, config):
            options.append(cand["cards"])
    return _dedupe_card_sets(options)


def _candidate_features(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
) -> Dict:
    """Build once-per-decision features shared by ranking and full scoring."""
    hand = state["players"][player_id]["hand"]
    hand_key = tuple(sorted(card["id"] for card in hand))
    trick_type = ((state.get("current_trick") or {}).get("combo") or {}).get("type")
    cache_key = (player_id, state["level_rank"], hand_key, _cards_key(cards), trick_type,
                 tuple(sorted((combo or {}).items())))
    eval_cache = state.setdefault("_ai_eval_cache", {})
    feature_cache = eval_cache.setdefault("candidate_features", {})
    cached = feature_cache.get(cache_key)
    if cached is not None:
        return cached

    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    resolved_combo = combo
    if resolved_combo is None:
        resolved_combo = _evaluate_play_combo(state, play_cards)
    remaining = _remove_cards(hand, cards)
    before_counts = _rank_count_map(hand, state["level_rank"])
    after_counts = _rank_count_map(remaining, state["level_rank"])

    counts = (before_counts, after_counts)
    shape_score = _shape_transition_score(hand, cards, state["level_rank"], counts)
    fragment_penalty = _group_fragment_penalty(
        hand, cards, state["level_rank"], resolved_combo, counts,
    )
    control_break = _control_group_break_penalty(hand, cards, state["level_rank"], counts)

    features = {
        "hand": hand,
        "hand_map": hand_map,
        "play_cards": play_cards,
        "combo": resolved_combo,
        "remaining": remaining,
        "before_counts": before_counts,
        "after_counts": after_counts,
        "shape_score": shape_score,
        "fragment_penalty": fragment_penalty,
        "control_break": control_break,
    }
    feature_cache[cache_key] = features
    return features


def _candidate_hand_strength(features: Dict, level_rank: int) -> float:
    cache_key = "hand_strength_bounded" if _bounded_finalist_scoring() else "hand_strength"
    cached = features.get(cache_key)
    if cached is None:
        cached = _hand_strength_score(features["hand"], level_rank)
        if not _deadline_expired():
            features[cache_key] = cached
    return float(cached)


def _candidate_remaining_strength(features: Dict, level_rank: int) -> float:
    cache_key = "remaining_strength_bounded" if _bounded_finalist_scoring() else "remaining_strength"
    cached = features.get(cache_key)
    if cached is None:
        cached = _hand_strength_score(features["remaining"], level_rank)
        if not _deadline_expired():
            features[cache_key] = cached
    return float(cached)


def _candidate_wild_opportunity_loss(features: Dict, level_rank: int) -> float:
    """Price a spent wildcard's other uses without a decomposition or search."""
    cached = features.get("wild_opportunity_loss")
    if cached is None:
        cached = 0.0
        if (
            features["remaining"]
            and features["combo"]["type"] not in BOMB_TYPES
            and any(_is_wild(card, level_rank) for card in features["play_cards"])
        ):
            cached = max(
                0.0,
                _wild_structure_potential(features["hand"], level_rank)
                - _wild_structure_potential(features["remaining"], level_rank),
            )
        features["wild_opportunity_loss"] = cached
    return float(cached)


def _lead_shared_opening_commitment_penalty(
    state: Dict,
    player_id: str,
    combo: Dict,
) -> float:
    """Fast, canonical guard against spending a high full house too early."""
    if state.get("current_trick") or combo.get("type") != "full_house":
        return 0.0
    if combo.get("rank_value", 0) < 58:
        return 0.0

    hand = state["players"][player_id]["hand"]
    active_counts = [
        len(state["players"][pid].get("hand", []))
        for pid in state.get("turn_order", [])
        if not state["players"][pid].get("finished")
    ]
    if len(hand) < 18 or not active_counts or min(active_counts) < 18:
        return 0.0
    # In a deep opening, the high triple is re-entry material. This inexpensive
    # prior keeps lower groups in the detailed finalist set; the slower opening
    # commitment evaluator then decides how strongly to preserve it.
    return 8.0


def _lead_shared_pair_run_break_penalty(
    features: Dict,
    combo: Dict,
    level_rank: int,
) -> float:
    """Protect a clean three-pair run in both anytime and detailed scoring."""
    if combo.get("type") != "pair" or combo.get("uses_wild"):
        return 0.0
    pair_rank = next(
        (
            card.get("rank")
            for card in features["play_cards"]
            if not _is_joker(card) and not _is_wild(card, level_rank)
        ),
        None,
    )
    if pair_rank is None:
        return 0.0
    pair_ranks = {
        rank
        for rank, count in features["before_counts"].items()
        if count == 2
    }
    for ranks, _high_value in _CORE.THREE_PAIRS_SEQUENCES:
        if pair_rank in ranks and all(rank in pair_ranks for rank in ranks):
            return 4.2
    return 0.0


def _hand_route_key(combo: Dict) -> Tuple:
    return (combo.get("type"), combo.get("size"), combo.get("tier", 0),
            combo.get("rank_value", 0), combo.get("high_value", 0),
            bool(combo.get("uses_wild")))


def _hand_route_context(state: Dict, player_id: str) -> Tuple:
    """Include own material and public facts, never opponents' card faces."""
    return (
        player_id, state["level_rank"], state.get("round_number"),
        state.get("phase"), state.get("current_turn"),
        tuple((c["id"], c.get("rank"), c.get("suit"), c.get("joker"))
              for c in state["players"][player_id]["hand"]),
        tuple((pid, len(state["players"][pid]["hand"]),
               bool(state["players"][pid].get("finished")),
               state["players"][pid].get("finish_rank"), _team_of(state, pid),
               tuple(sorted(_public_revealed_rank_caps_for_target(state, pid).items())))
              for pid in state.get("turn_order", [])),
        tuple(sorted(state.get("seen_cards") or [])),
        tuple(sorted((str(card_id), owner)
                     for card_id, owner in (state.get("known_card_owners") or {}).items())),
        tuple(state.get("finish_order") or []),
        bool(state.get("config", {}).get("hard_bomb_beats_soft")),
    )


def _current_hand_routes(state: Dict, player_id: str) -> Dict:
    cache = state.get("_ai_eval_cache", {})
    if (state.get("current_trick") or not cache.get("hand_routes")
            or cache.get("hand_route_context") != _hand_route_context(state, player_id)):
        return {}
    return cache["hand_routes"]


def _route_overbomb_willingness(hand_count: int) -> float:
    """Willingness to answer a bomb with a bigger bomb, by enemy hand length.

    Matches the 0.35 willingness the ordinary-lead bomb model applies for
    middle-game hands, falls further while the enemy still holds most of
    the deal, and rises to certainty once they are down to a few cards.
    """
    if hand_count <= 16:
        return 0.35 + 0.65 * min(1.0, (16 - hand_count) / 10.0)
    return 0.35 - 0.2 * min(1.0, (hand_count - 16) / 11.0)


def _route_bomb_willingness(hand_count: int) -> float:
    """Scale the ordinary-lead bomb reply for an enemy still holding a long hand.

    The analytic model's flat willingness suits the middle game. An enemy
    holding most of the deal rarely spends a bomb on a cheap lead that wins
    one trick. Priced at the flat rate, every opening probe looked half lost
    and every recovery worth half, which favoured covers with the fewest
    groups regardless of the controls they dissolved to get there.
    """
    return 1.0 - 0.85 * min(1.0, max(0.0, (hand_count - 16) / 11.0))


_WILD_BOMB_KINDS = ("bomb", "straight_flush")


def _route_wild_misuse_penalty(
    hand: List[Dict], cards: List[int], combo: Dict, level_rank: int,
    play_cards: List[Dict], before: Optional[List[Dict]] = None,
) -> float:
    """Price a non-bomb group against the bomb its cards could still build.

    A wildcard that completes a natural triple (or a straight flush) is a
    universal control. Spending it on the cheapest compound that happens to
    fit, or splitting the natural set it would upgrade, forfeits that
    control. The group that forfeits it pays for the bomb it destroys, net of
    whatever structure it builds with the wildcard itself. ``before`` is the
    wild structure scan of ``hand``; callers pricing many groups of one hand
    pass it in once.
    """
    uses_wild = bool(combo.get("uses_wild"))
    is_wild = _CORE._is_wild
    is_joker = _CORE._is_joker
    combo_type = combo.get("type")
    if len(cards) == len(hand):
        return 0.0
    if combo_type in BOMB_TYPES and not uses_wild:
        return 0.0
    if uses_wild and combo_type in ("pair", "three") and all(
        card.get("rank") == level_rank for card in play_cards
    ):
        # The heart of the level rank played as itself beside the other level
        # cards is the top ordinary set, a control in its own right rather than
        # a wildcard spent on filler.
        return 0.0
    if before is None:
        before = _wild_structure_ranked_candidates(hand, level_rank)
    bomb_before = [candidate for candidate in before if candidate["kind"] in _WILD_BOMB_KINDS]
    if not uses_wild and not any(
        card.get("rank") == rank and (suit is None or card.get("suit") == suit)
        for candidate in bomb_before for suit, rank, count in candidate["requirements"] if count
        for card in play_cards
    ):
        return 0.0
    before_value, _ = _wild_resource_plan(hand, level_rank, bomb_before)
    if before_value <= 0.0:
        return 0.0
    remaining = _remove_cards(hand, cards)
    after = _wild_structure_ranked_candidates(remaining, level_rank)
    bomb_after = [candidate for candidate in after if candidate["kind"] in _WILD_BOMB_KINDS]
    after_value, _ = _wild_resource_plan(remaining, level_rank, bomb_after)
    loss = max(0.0, before_value - after_value)
    if uses_wild:
        # Credit the realized use once. Both sides use the same mutually
        # exclusive resource plans, including the second wildcard's support.
        ranks = {card.get("rank") for card in play_cards
                 if not is_joker(card) and not is_wild(card, level_rank)}
        own = max((candidate["score"] for candidate in before
                   if candidate["kind"] == combo_type
                   and ((combo_type == "bomb"
                         and int(candidate["rank"]) in ranks
                         and candidate["target_size"] == len(cards))
                        or (combo_type != "bomb"
                            and candidate.get("high_value") == combo.get("high_value")))), default=0.0)
        loss = max(0.0, loss - own)
    return loss


def _rank_control_strength(rank: int, level_rank: int) -> float:
    """Control a natural rank carries on its own: level rank, then A..J."""
    if rank == level_rank:
        return 10.0
    return max(0.0, float(_point_order_value(rank, level_rank) - 56))


def _route_control_absorption_penalty(
    play_cards: List[Dict], combo: Dict, level_rank: int,
) -> float:
    """Charge compounds that bury a controlling set as cargo.

    The level pair is the strongest ordinary pair, yet as the low end of a
    three-pairs run or the pair of a low full house it is worth no more than
    a 3. The compound only inherits the control of its top rank, so each
    absorbed set pays the control it gives up beyond that.
    """
    combo_type = combo.get("type")
    if combo_type == "full_house":
        group_rank = next(
            (rank for rank, count in _rank_count_map(play_cards, level_rank).items() if count >= 3),
            None,
        )
        group_control = _rank_control_strength(group_rank, level_rank) if group_rank is not None else 10.0
    elif combo_type in ("three_pairs", "steel_plate", "straight"):
        high_rank = int(combo.get("high_value") or 0)
        # A run is ranked by its natural top card; the level rank inside a run
        # is just another step, not a control.
        group_control = max(0.0, float(high_rank - 10))
    else:
        return 0.0
    waste = 0.0
    for rank, count in _rank_count_map(play_cards, level_rank).items():
        if combo_type == "full_house" and count >= 3:
            continue
        excess = _rank_control_strength(rank, level_rank) - group_control
        if excess <= 0.0:
            continue
        waste += excess * min(1.0, count / 2.0)
    return waste * 0.42


def _route_bomb_break_penalty(
    before_counts: Dict[int, int], play_cards: List[Dict], combo: Dict, level_rank: int,
) -> float:
    """Charge a non-bomb group for dissolving or downgrading a natural bomb."""
    if combo.get("type") in BOMB_TYPES:
        return 0.0

    def tier(count: int) -> int:
        if count < 4:
            return 0
        return count - 3 if count <= 5 else count - 2

    penalty = 0.0
    for rank, removed in _rank_count_map(play_cards, level_rank).items():
        before = before_counts.get(rank, 0)
        if before < 4:
            continue
        after = before - removed
        if after < 4:
            penalty += 1.0 + 0.3 * (before - 4)
        else:
            penalty += 0.35 * (tier(before) - tier(after))
    return penalty


def _route_set_fragment_penalty(
    before_counts: Dict[int, int], play_cards: List[Dict], combo: Dict, level_rank: int,
) -> float:
    """Charge a group that carves a single or pair out of a natural set.

    A natural pair or triple led whole is one group; splitting it leaves a
    bare single or pair, the weakest lead there is, while the rest becomes
    cargo for some compound. The cover count does not change, and the reply
    model prices a bare 3 like any other low single although it can never be
    dumped on another player's lead, so the plan pays for the lead it
    weakened. Bombs are priced separately.
    """
    if combo.get("type") in BOMB_TYPES:
        return 0.0
    penalty = 0.0
    for rank, used in _rank_count_map(play_cards, level_rank).items():
        natural = before_counts.get(rank, 0)
        if 2 <= natural <= 3 and used < natural:
            penalty += 0.5
    return penalty


def _hand_route_reply_model(
    state: Dict, player_id: str,
) -> Tuple[Callable[[Dict], Tuple[float, ...]], float]:
    """Build a shared reply model from public counts and unseen cards."""
    unknown = _lead_unknown_pool_cards(state, player_id)
    total, rank_counts, wild_count, joker_counts = _lead_unknown_pool_profile(state, player_id)
    opponents = [pid for pid in state.get("turn_order", [])
                 if not state["players"][pid].get("finished")
                 and _team_of(state, pid) != _team_of(state, player_id)]
    teammate = _teammate_of(state, player_id)
    teammate_left = (len(state["players"][teammate]["hand"])
                     if teammate and not state["players"][teammate].get("finished") else 0)
    shortest = min((len(state["players"][pid]["hand"]) for pid in opponents), default=27)
    loss_weight = 1.0 + max(0, 10 - shortest) * 0.12
    profiles = {}

    def profile(combo):
        key = _hand_route_key(combo)
        if key in profiles:
            return profiles[key]
        same_probs, bomb_probs, finish_probs, continuing_probs = [], [], [], []
        is_bomb = combo["type"] in BOMB_TYPES
        for pid in opponents:
            same = 0.0 if is_bomb else _analytic_same_type_reply_probability(
                state, pid, combo, total, rank_counts, wild_count,
                unknown, use_history=False,
            )
            if is_bomb:
                # The ordinary-lead model discounts bomb replies for
                # willingness. Price a bigger bomb over our bomb on the same
                # scale: an enemy with a long hand is at least as reluctant
                # to spend it on a trick they did not need, while a short
                # hand fights for every trick.
                bomb = _opponent_overbomb_reply_probability(
                    state, pid, combo, total, rank_counts, joker_counts,
                    unknown_cards=unknown,
                ) * _route_overbomb_willingness(len(state["players"][pid]["hand"]))
            else:
                bomb = _analytic_bomb_reply_probability(
                    state, pid, combo, total, rank_counts, joker_counts,
                    unknown, use_history=False,
                ) * _route_bomb_willingness(len(state["players"][pid]["hand"]))
            same_probs.append(same)
            bomb_probs.append(bomb)
            hand_count = len(state["players"][pid]["hand"])
            if is_bomb and 4 <= hand_count <= 6:
                # A finishing overbomb is a subset of the existing overbomb
                # event, not an independent ordinary reply. At four cards
                # every legal overbomb empties the hand. Five/six-card hands
                # may instead hold a smaller bomb plus leftovers, so use the
                # same whole-hand tail event already included in the bomb
                # probability. Short-hand willingness is one on both paths.
                if hand_count == 4:
                    finish_probs.append(bomb)
                else:
                    tail = _retained_bomb_finish_profile_from_pool(state, pid, unknown)
                    finish_probs.append(_four_card_bomb_reply_probability(
                        tail, combo, state["level_rank"], state.get("config", {}),
                    ))
            elif hand_count == combo["size"]:
                finish_probs.append(same)
            elif hand_count > combo["size"]:
                continuing_probs.append(same)
        same = _aggregate_event_probability(same_probs)
        bomb = _aggregate_event_probability(bomb_probs)
        finish = _aggregate_event_probability(finish_probs)
        mate_finish = 0.0
        if not is_bomb and teammate_left == combo["size"]:
            mate_finish = _analytic_same_type_reply_probability(
                state, teammate, combo, total, rank_counts, wild_count,
                unknown, use_history=False,
            )
            # An enemy can finish before the teammate receives a turn.
            mate_finish *= 1.0 - finish
        result = (same, bomb, finish, mate_finish,
                  _aggregate_event_probability(continuing_probs))
        profiles[key] = result
        return result

    return profile, loss_weight


def _hand_route_plan_costs(
    combos: List[Dict], profile: Callable[[Dict], Tuple[float, ...]],
    loss_weight: float, level: int, config: Dict,
) -> Dict[Tuple, float]:
    """Expose entry risk alone for callers comparing a fixed partition."""
    return {key: value["entry_risk"] for key, value in _hand_route_plan_values(
        combos, profile, loss_weight, level, config, tempo_weight=0.0,
    ).items()}


# Covers with at most this many groups can be routed exactly. The route search
# is exponential in the group count, so longer covers only receive a coarse
# allocation cost and stay out of the final action-order reconciliation.
# Covers up to _HAND_ROUTE_EXACT_ALWAYS_GROUPS are always routed exactly; of
# the longer ones only the _HAND_ROUTE_EXACT_LONG_PLANS most promising by
# coarse cost are, which keeps a 27-card opening panel inside its budget.
_HAND_ROUTE_EXACT_GROUPS = 10
_HAND_ROUTE_EXACT_ALWAYS_GROUPS = 8
_HAND_ROUTE_EXACT_LONG_PLANS = 16


def _hand_route_plan_values(
    combos: List[Dict], profile: Callable[[Dict], Tuple[float, ...]],
    loss_weight: float, level: int, config: Dict, tempo_weight: float = 1.0,
    memo: Optional[Dict] = None, exact: bool = True,
    keys: Optional[List[Tuple]] = None,
) -> Dict[Tuple, Dict[str, float]]:
    """Price leads and lost entries, consuming each recovery group once.

    A control played over an enemy reply sheds cards without needing another
    lead. Charging every group as a fresh lead erased this benefit and made
    cashing an unbeatable group look as useful as retaining it to carry a low
    group. Keep expected leads and entry risk separate, but optimize their
    combined cost so both numbers describe the same executable order.

    ``memo`` may be shared by every cover of one panel: a tail's route depends
    only on the multiset of groups it contains, and covers that differ in a
    few groups still share most of their tails. ``exact=False`` requests the
    coarse allocation cost, an upper bound that credits no recovery. ``keys``
    are the ``_hand_route_key`` values of ``combos`` when the caller already
    has them.
    """
    shared = memo if memo is not None else {}
    if keys is None:
        keys = [_hand_route_key(combo) for combo in combos]
    exact = exact and len(combos) <= _HAND_ROUTE_EXACT_GROUPS
    # Reply profiles depend only on the group, so every cover of the panel
    # shares them.
    risks = []
    for combo, key in zip(combos, keys):
        risk = shared.get(("risk", key))
        if risk is None:
            risk = shared[("risk", key)] = profile(combo)
        risks.append(risk)

    def value(leads, risk):
        return {"lead_turns": max(0.0, leads), "entry_risk": max(0.0, risk),
                "cost": tempo_weight * max(0.0, leads) + 1.6 * max(0.0, risk),
                "exact": exact}

    if not exact:
        # Long scattered tails get a coarse allocation cost; only exactly
        # routed covers participate in the final action-order reconciliation.
        losses = [(1.0 - (1.0 - r[0]) * (1.0 - r[1])) * loss_weight
                  + r[2] * 3.0 for r in risks]
        total = sum(losses)
        top = max(range(len(losses)), key=losses.__getitem__)
        second = max((losses[j] for j in range(len(losses)) if j != top), default=0.0)
        return {
            key: value(len(combos), total - (second if index == top else losses[top]))
            for index, key in enumerate(keys)
        }
    count = len(combos)
    # Candidate followups and bomb covers depend only on the groups, not on
    # the tail; filter them per state instead of rebuilding them.
    values_by_index = [_combo_numeric_value(combo) for combo in combos]
    followup_candidates = [
        sorted((i for i, combo in enumerate(combos)
                if i != lead and combo["type"] == combos[lead]["type"]
                and _compare_combos(combos[lead], combo, level, config)),
               key=lambda i: values_by_index[i])
        for lead in range(count)
    ]
    bomb_indices = sorted((i for i, combo in enumerate(combos) if combo["type"] in BOMB_TYPES),
                          key=lambda i: (_bomb_tier(combos[i]), values_by_index[i]))
    # The probability that an enemy can continue just below a followup, i.e.
    # the top of the response band that followup recovers.
    below_followup = []
    for combo, key in zip(combos, keys):
        below = shared.get(("below", key))
        if below is None:
            threshold = dict(combo)
            value_key = "high_value" if "high_value" in threshold else "rank_value"
            threshold[value_key] = threshold[value_key] - 0.5
            below = shared[("below", key)] = profile(threshold)[4]
        below_followup.append(below)
    # A tail is the multiset of groups it contains. Sum one fixed random word
    # per group key: identical for any order and any cover, and incremental
    # over the bitmask instead of sorting the keys for every state.
    words = []
    for key in keys:
        word = shared.get(("word", key))
        if word is None:
            digest = hashlib.blake2b(repr(key).encode("utf-8"), digest_size=8).digest()
            word = shared[("word", key)] = int.from_bytes(digest, "big")
        words.append(word)
    tail_words = {0: 0}

    def tail_key(mask):
        word = tail_words.get(mask)
        if word is None:
            low = mask & -mask
            word = tail_key(mask ^ low) + words[low.bit_length() - 1]
            tail_words[mask] = word
        return word

    # Internal states are (cost, leads, risk) tuples; dicts only at the end.
    done = (tempo_weight, 1.0, 0.0)
    empty = (0.0, 0.0, 0.0)

    def route_cost(remaining, lead, mate_credited=0.0):
        key = (tail_key(remaining), words[lead], mate_credited)
        cached = shared.get(key)
        if cached is not None:
            return cached
        tail = remaining ^ (1 << lead)
        if not tail:
            return done
        same, bomb, finish, mate_finish, continuing = risks[lead]
        any_reply = 1.0 - (1.0 - same) * (1.0 - bomb)
        # A teammate has one fixed hidden hand. Repeated opportunities are
        # correlated, so never redraw the same finish event on each lead.
        # The maximum marginal lower-bounds their union, also when
        # different legal five/six-card families are not nested.
        next_mate_credit = max(mate_credited, mate_finish)
        new_mate_credit = next_mate_credit - mate_credited
        _future_cost, future_leads, future_risk = best_tail(tail, next_mate_credit)
        risk = future_risk + any_reply * loss_weight + finish * 3.0
        leads = 1.0 + future_leads
        # Match each possible response band to the cheapest higher
        # same-type group. Equal-valued replies cannot be overcalled.
        previous = continuing
        covered_same = 0.0
        for follow in followup_candidates[lead]:
            if not tail & (1 << follow):
                continue
            upper = min(previous, below_followup[follow])
            highest_band = max(0.0, previous - upper)
            # A cheap initial reply is not a secured recovery: another enemy
            # can still overcall our control. Use the probability of the
            # entire response band, without conditioning on the rare event
            # that nobody has a higher card. The old normalization gave Q/A
            # almost certain recovery credit even with live enemy jokers.
            raw_band = highest_band
            covered_same += raw_band
            band = raw_band * (1.0 - bomb)
            # A player going out cannot be caught by our next group.
            band *= 1.0 - finish
            if band > 0.00001:
                _cost, recovered_leads, recovered_risk = best_tail(tail ^ (1 << follow), next_mate_credit)
                risk -= band * (loss_weight + future_risk - recovered_risk)
                leads -= band * (future_leads - recovered_leads)
            previous = upper
        # A distinct bomb can cover an ordinary reply, spending
        # that control instead of counting it again for the tail.
        if combos[lead]["type"] not in BOMB_TYPES:
            cover = next((i for i in bomb_indices if tail & (1 << i)), None)
            if cover is not None:
                uncovered = max(0.0, continuing - covered_same) * (1.0 - bomb) * (1.0 - finish)
                cover_hold = 1.0 - risks[cover][1]
                if uncovered * cover_hold > 0.00001:
                    _cost, recovered_leads, recovered_risk = best_tail(tail ^ (1 << cover), next_mate_credit)
                    band = uncovered * cover_hold
                    risk -= band * (loss_weight + future_risk - recovered_risk)
                    leads -= band * (future_leads - recovered_leads)
        risk -= new_mate_credit * min(1.2, loss_weight)
        leads = max(0.0, leads)
        risk = max(0.0, risk)
        result = shared[key] = (tempo_weight * leads + 1.6 * risk, leads, risk)
        return result

    def best_tail(remaining, mate_credited=0.0):
        if not remaining:
            return empty
        key = (tail_key(remaining), mate_credited)
        cached = shared.get(key)
        if cached is not None:
            return cached
        best = None
        bits = remaining
        while bits:
            low = bits & -bits
            bits ^= low
            candidate = route_cost(remaining, low.bit_length() - 1, mate_credited)
            if best is None or (candidate[0], candidate[2]) < (best[0], best[2]):
                best = candidate
        shared[key] = best
        return best

    whole = (1 << count) - 1
    result = {}
    for index, key in enumerate(keys):
        _cost, leads, risk = route_cost(whole, index)
        result[key] = value(leads, risk)
    return result


def _prepare_hand_route_scores(
    state: Dict, player_id: str, options: List[List[int]],
    deadline: Optional[float] = None,
) -> None:
    """Compare complete physical covers and their public-information lead routes.

    This is a bounded prior, not an exact deal solver. Enemy reply distributions
    are public-pool estimates and remain fixed during a route. Each recovery
    consumes its own group; overlapping runs and wildcard uses cannot be spent
    twice. Only a fully scored panel is published to the action scorers.
    """
    if state.get("current_trick") or not options:
        return
    cache = state.setdefault("_ai_eval_cache", {})
    hand = state["players"][player_id]["hand"]
    if len(hand) < 2:
        return
    context = _hand_route_context(state, player_id)
    signature = (context, tuple(_cards_key(cards) for cards in options))
    if cache.get("hand_route_key") == signature:
        return
    cache.pop("hand_routes", None)
    cache.pop("hand_route_key", None)
    cache.pop("hand_route_context", None)
    cache.pop("heuristic_scored_candidates", None)
    cache.pop("lead_option_scores", None)
    cache.pop("lead_refinements", None)
    cache.pop("bot_score_components", None)
    if len(options) > 512:
        cache["hand_route_status"] = {"complete": False, "reason": "option_limit"}
        return
    started = time.perf_counter()
    available = _deadline_remaining(deadline)
    if available is not None and available <= 0.02:
        cache["hand_route_status"] = {"complete": False, "reason": "deadline"}
        return
    route_deadline = started + min(0.4, available * 0.12) if available is not None else None
    level = state["level_rank"]
    config = state.get("config", {})
    hand_map = _map_hand_by_id(hand)
    bits = {card["id"]: 1 << index for index, card in enumerate(hand)}
    full_mask = (1 << len(hand)) - 1
    entries = {}
    for cards in options + [[card["id"]] for card in hand]:
        combo = _evaluate_combo([hand_map[cid] for cid in cards], level, config)
        if not combo:
            continue
        mask = sum(bits[cid] for cid in cards)
        entries[mask] = (list(cards), combo)
    single_masks = [1 << index for index in range(len(hand))]
    grouped = [mask for mask in entries if len(entries[mask][0]) > 1]
    # Diversify material allocation, including both natural and wild bombs.
    # These greedy covers are witnesses, not a claimed minimum partition.
    orders = []
    for bomb_weight in (0.0, 1.4, 3.0):
        orders.append(sorted(grouped, key=lambda mask: (
            len(entries[mask][0]) - 1
            + (bomb_weight * _bomb_tier(entries[mask][1])
               if entries[mask][1]["type"] in BOMB_TYPES else 0.0)
            - 0.2 * bool(entries[mask][1].get("uses_wild")),
            -_combo_numeric_value(entries[mask][1]), -mask,
        ), reverse=True))
    # A triple is also a pair plus a single. Keep a cover that can allocate
    # those controls to different response lanes instead of always committing
    # all three cards to the largest available compound. Bombs stay intact.
    orders.append(sorted(grouped, key=lambda mask: (
        entries[mask][1]["type"] in BOMB_TYPES,
        entries[mask][1]["type"] == "pair",
        not entries[mask][1].get("uses_wild"),
        len(entries[mask][0]), -_combo_numeric_value(entries[mask][1]), -mask,
    ), reverse=True))

    # Frozen reply estimates price the route of a cover, not the controls it
    # dissolves to get there. Burying the level pair as the low end of a run,
    # or spending the wildcard on the cheapest compound while a natural triple
    # waits for it, trades a universal control for one fewer group. Charge
    # each group for that lost option so covers compete on equal material.
    material = {}
    hand_counts = _rank_count_map(hand, level)
    wild_before = _wild_structure_ranked_candidates(hand, level)
    for mask, (cards, combo) in entries.items():
        play_cards = [hand_map[cid] for cid in cards]
        material[mask] = (
            _route_wild_misuse_penalty(hand, cards, combo, level, play_cards, wild_before) * 0.45
            + _route_control_absorption_penalty(play_cards, combo, level) * 0.4
            + _route_bomb_break_penalty(hand_counts, play_cards, combo, level)
            + _route_set_fragment_penalty(hand_counts, play_cards, combo, level)
        )
    # Greedy covers that pay for material up front: compounds that break a
    # natural bomb or spend the wildcard cheaply are taken last, and the
    # smallest natural bomb of a rank is taken first so a fifth card can still
    # serve a run. These are extra witnesses, not replacements.
    orders.append(sorted(grouped, key=lambda mask: (
        len(entries[mask][0]) - 1
        + (1.4 * _bomb_tier(entries[mask][1]) if entries[mask][1]["type"] in BOMB_TYPES else 0.0)
        - 0.2 * bool(entries[mask][1].get("uses_wild")) - material[mask],
        -_combo_numeric_value(entries[mask][1]), -mask,
    ), reverse=True))
    orders.append(sorted(grouped, key=lambda mask: (
        entries[mask][1]["type"] in BOMB_TYPES,
        -len(entries[mask][0]) if entries[mask][1]["type"] in BOMB_TYPES else 0,
        not entries[mask][1].get("uses_wild"),
        len(entries[mask][0]) - 1 - material[mask],
        -_combo_numeric_value(entries[mask][1]), -mask,
    ), reverse=True))
    # The plain plan: natural bombs, the wildcard on its best bomb, then every
    # natural set whole, and compounds only from what is left. Length-first
    # covers never list it because a full house or run always outranks the
    # two sets it is carved from.
    compounds = ("straight", "three_pairs", "steel_plate", "full_house")

    def whole_set_key(mask):
        cards, combo = entries[mask]
        if combo["type"] in BOMB_TYPES:
            family = 2
        elif combo["type"] in compounds:
            family = 0
        else:
            family = 1
        return (family, not combo.get("uses_wild"), len(cards) - 1 - material[mask],
                -_combo_numeric_value(combo), -mask)

    orders.append(sorted(grouped, key=whole_set_key, reverse=True))
    # The same plan allowing compounds built from whole sets only: a full
    # house of two complete sets saves a lead, one that leaves a bare single
    # behind does not.
    fragments = {}
    for mask, (cards, combo) in entries.items():
        play_cards = [hand_map[cid] for cid in cards]
        fragments[mask] = _route_set_fragment_penalty(hand_counts, play_cards, combo, level) > 0.0

    def whole_compound_key(mask):
        cards, combo = entries[mask]
        if fragments[mask]:
            family = 0
        elif combo["type"] in BOMB_TYPES:
            family = 3
        elif combo["type"] in compounds:
            family = 2
        else:
            family = 1
        return (family, not combo.get("uses_wild"), len(cards) - 1 - material[mask],
                -_combo_numeric_value(combo), -mask)

    orders.append(sorted(grouped, key=whole_compound_key, reverse=True))
    candidate_plans = {}
    for cards in options:
        if route_deadline is not None and time.perf_counter() >= route_deadline:
            cache["hand_route_status"] = {"complete": False, "reason": "deadline"}
            return
        first = sum(bits[cid] for cid in cards)
        plans = set()
        for order in orders:
            remaining = full_mask ^ first
            groups = [first]
            for mask in order:
                if mask & remaining == mask:
                    groups.append(mask)
                    remaining ^= mask
            groups.extend(mask for mask in single_masks if mask & remaining)
            plans.add(tuple(sorted(groups)))
        candidate_plans[first] = plans
    # A cover discovered while considering one lead is equally valid when any
    # of its other groups leads. Do not compare asymmetric greedy remainders.
    all_plans = set().union(*candidate_plans.values())
    for plan in all_plans:
        for mask in plan:
            if mask in candidate_plans:
                candidate_plans[mask].add(plan)

    profile, loss_weight = _hand_route_reply_model(state, player_id)

    def plan_commitment(ordered) -> float:
        # Short closeouts spend material freely; the option value of a
        # retained control only matters while several leads remain.
        scale = min(1.0, max(0, len(ordered) - 3) / 3.0)
        return scale * sum(material[mask] for mask in ordered) if scale > 0.0 else 0.0

    # Price every distinct cover once. Exact routing is exponential in the
    # group count: short covers are always routed exactly, longer ones only
    # when their coarse cost ranks among the most promising, so the panel is
    # deterministic and bounded.
    route_keys = {mask: _hand_route_key(combo) for mask, (_cards, combo) in entries.items()}
    plan_index = {}
    for plans in candidate_plans.values():
        for plan in plans:
            if plan not in plan_index:
                ordered = tuple(sorted(plan, key=route_keys.__getitem__))
                plan_index[plan] = (ordered, tuple(route_keys[mask] for mask in ordered),
                                    plan_commitment(ordered))
    plan_cache = {}
    coarse = {}
    pending = []
    route_memo = {}
    for ordered, plan_key, commitment in plan_index.values():
        if plan_key in plan_cache or plan_key in coarse:
            continue
        combos = [entries[mask][1] for mask in ordered]
        if len(combos) <= _HAND_ROUTE_EXACT_ALWAYS_GROUPS:
            if route_deadline is not None and time.perf_counter() >= route_deadline:
                cache["hand_route_status"] = {"complete": False, "reason": "deadline"}
                return
            plan_cache[plan_key] = _hand_route_plan_values(
                combos, profile, loss_weight, level, config, memo=route_memo,
                keys=list(plan_key),
            )
            continue
        values = _hand_route_plan_values(
            combos, profile, loss_weight, level, config, exact=False, keys=list(plan_key),
        )
        coarse[plan_key] = values
        if len(combos) <= _HAND_ROUTE_EXACT_GROUPS:
            pending.append((min(value["cost"] for value in values.values())
                            + commitment, plan_key, ordered))
    pending.sort()
    for _cost, plan_key, ordered in pending[:_HAND_ROUTE_EXACT_LONG_PLANS]:
        if route_deadline is not None and time.perf_counter() >= route_deadline:
            cache["hand_route_status"] = {"complete": False, "reason": "deadline"}
            return
        plan_cache[plan_key] = _hand_route_plan_values(
            [entries[mask][1] for mask in ordered], profile, loss_weight, level, config,
            memo=route_memo, keys=list(plan_key),
        )
    for plan_key, values in coarse.items():
        plan_cache.setdefault(plan_key, values)

    panel = {}
    for first, plans in candidate_plans.items():
        best = None
        for plan in sorted(plans, key=lambda item: (len(item), item)):
            _ordered, plan_key, commitment = plan_index[plan]
            route = plan_cache[plan_key][route_keys[first]]
            cost = route["cost"] + commitment
            if best is None or cost < best[0]:
                best = (cost, plan, route, commitment)
        panel[_cards_key(entries[first][0])] = {
            "cards": entries[first][0],
            "family": entries[first][1]["type"],
            "cost": best[0], "turns": len(best[1]), "exact": best[2]["exact"],
            "entry_risk": best[2]["entry_risk"], "lead_turns": best[2]["lead_turns"],
            "material_commitment": best[3],
            "groups": [entries[mask][0] for mask in best[1]],
        }
    compact = any(value["exact"] for value in panel.values())
    for value in panel.values():
        # Frozen public reply estimates cannot price every later change of
        # lane. Among similarly executable routes, retain flexible controls
        # until they have a job. This is a small option value, not a veto on
        # leading high: one-combo finishes and two-play closeouts spend freely.
        play_cards = [hand_map[cid] for cid in value["cards"]]
        reserve = _control_card_score(play_cards, level)
        reserve += sum(_is_wild(card, level) for card in play_cards)
        value["control_commitment"] = (min(1.0, max(0, value["turns"] - 2) / 2.0)
                                       * reserve * 0.3)
        value["cost"] += value["control_commitment"]
    minimum_cost = min(value["cost"] for value in panel.values())
    family_minimum = {}
    for value in panel.values():
        family = ("closeout" if value["turns"] == 2 else value["family"],
                  tuple(sorted(_cards_key(group) for group in value["groups"])))
        value["order_group"] = family
        family_minimum[family] = min(family_minimum.get(family, float("inf")), value["cost"])
    for value in panel.values():
        value["compact_comparison"] = compact
        value["route_score"] = -min(64.0, max(0.0, value["cost"] - minimum_cost) * 8.0) if compact else 0.0
        value["score"] = -min(24.0, max(0.0, value["cost"] - family_minimum[value["order_group"]]) * 5.0)
    if route_deadline is not None and time.perf_counter() >= route_deadline:
        cache["hand_route_status"] = {"complete": False, "reason": "deadline"}
        return
    cache["hand_route_key"] = signature
    cache["hand_route_context"] = context
    cache["hand_routes"] = panel
    cache.pop("lead_cheap_scores", None)
    cache.pop("lead_option_scores", None)
    cache.pop("lead_refinements", None)
    cache["hand_route_status"] = {
        "complete": True, "plans": len(plan_cache), "candidates": len(panel),
        "elapsed_ms": (time.perf_counter() - started) * 1000.0,
    }


def _hand_route_lead_score(state: Dict, player_id: str, cards: List[int]) -> Optional[float]:
    """Share the same route objective with quick selection and final scoring."""
    route = _current_hand_routes(state, player_id).get(_cards_key(cards))
    if not route or not route["compact_comparison"]:
        return None
    combo = _candidate_features(state, player_id, cards)["combo"]
    # Equivalent routes should make more progress before another player can
    # interrupt, without letting card count outweigh a lost recovery.
    score = route["route_score"] + len(cards) * 0.01
    # Route costs already price ordinary exchanges. Preserve the tactical
    # evidence that an enemy can run out within the next two groups, and the
    # public four-card bomb finish model; a static cover cannot simulate those
    # changes of initiative or the opponent's future hand.
    if any(not state["players"][pid].get("finished")
           and _team_of(state, pid) != _team_of(state, player_id)
           and len(state["players"][pid]["hand"]) <= 2 * len(cards)
           for pid in state.get("turn_order", [])):
        score -= _lead_enemy_lane_exposure(state, player_id, combo)
    score -= _retained_bomb_takeover_profile(state, player_id, cards, combo)["penalty"]
    return score


def _hand_route_control_challenger(
    state: Dict, player_id: str, incumbent: List[int], options: List[List[int]],
) -> Optional[List[int]]:
    """Find a whole-hand route that preserves control without worse tempo.

    Compare different shapes and material allocations, including a triple
    retained as a pair and a single. A coarse cover is only a witness, so it
    cannot replace all tactical scoring: challenge an action only when it
    spends more control without improving the executable route. Two-play
    closeouts have zero commitment and remain free to cash their controls.
    """
    # After a finish, the remaining places determine team upgrade points.
    # These personal routes do not model that race; retain the team/search
    # decision instead of treating a shorter personal route as dominance.
    if state.get("finish_order"):
        return None
    panel = _current_hand_routes(state, player_id)
    current = panel.get(_cards_key(incumbent or []))
    if not current or not current["compact_comparison"] or current["control_commitment"] <= 0.0:
        return None
    current_score = _hand_route_lead_score(state, player_id, incumbent)

    def executable(route: Dict) -> float:
        # Leads, entry risk and the controls the cover dissolves on the way,
        # without the option value of the controls still in hand.
        return route["cost"] - route["control_commitment"]

    # Leading one group of a cover before another moves its cost by less than
    # the reply model can resolve; that is not an improved route.
    tolerance = 0.05
    candidates = []
    for cards in options:
        route = panel.get(_cards_key(cards or []))
        if (not route or not route["exact"]
                or route["control_commitment"] >= current["control_commitment"] - 1e-9
                or executable(route) > executable(current) + tolerance):
            continue
        score = _hand_route_lead_score(state, player_id, cards)
        if score is not None and score >= current_score - 1e-9:
            candidates.append((score, cards))
    return max(candidates, key=lambda item: item[0])[1] if candidates else None


def _apply_hand_route_order(
    state: Dict, bot_id: str,
    scored: List[Tuple[Optional[List[int]], float, Dict[str, float]]],
) -> None:
    """Reconcile action order and reject dominated control expenditure.

    A witnessed cover is an upper bound, not an exact minimum: it must not
    replace all stock estimates across unrelated action families. Preserve the
    family's tactical score and use the common cover to reconcile its order.
    Two-play closeouts can compare different shapes from the same cover.
    """
    if state.get("current_trick"):
        return
    panel = _current_hand_routes(state, bot_id)
    groups = {}
    for index, (cards, _score, components) in enumerate(scored):
        route = panel.get(_cards_key(cards or []))
        if (not route or not route["exact"] or "anytime_quick_score" in components
                or components.get("anytime_partial")):
            continue
        groups.setdefault(route["order_group"], []).append((index, route))
    for group, entries in groups.items():
        if len(entries) < 2:
            continue
        values = {index: _combo_numeric_value(_candidate_features(
            state, bot_id, scored[index][0])["combo"]) for index, _route in entries}
        lowest_value = min(values.values())
        adjusted = {}
        for index, route in entries:
            # For the same physical cover, compare its actual order. Adding
            # independent hold/stock proxies again can reverse even this
            # same-family comparison and spend the high group first.
            adjusted[index] = _hand_route_lead_score(state, bot_id, scored[index][0])
            if group[0] != "closeout":
                # The reply model is approximate. Tiny estimated hold gains
                # should not cash a larger group when the complete routes are
                # otherwise equivalent. Preserve the lower-first tie break.
                adjusted[index] -= min(0.5, (values[index] - lowest_value) * 0.05)
        anchor = max(scored[index][1] for index, _route in entries)
        shift = anchor - max(adjusted.values())
        for index, _route in entries:
            cards, old_score, components = scored[index]
            score = adjusted[index] + shift
            components = dict(components)
            components["hand_route_order"] = (
                score - old_score + components.get("hand_route_order", 0.0)
            )
            components["total"] = score
            scored[index] = (cards, score, components)

    # Local hold/shape rewards must not reverse a witnessed cross-shape
    # improvement that keeps more control. Process lower commitments first so
    # a control is never justified by another already dominated control lead.
    indices = [index for index, (cards, _score, components) in enumerate(scored)
               if cards and _cards_key(cards) in panel
               and not components.get("anytime_partial")
               and "anytime_quick_score" not in components]
    indices.sort(key=lambda index: panel[_cards_key(scored[index][0])]["control_commitment"])
    options = [scored[index][0] for index in indices]
    by_cards = {_cards_key(scored[index][0]): index for index in indices}
    for index in indices:
        cards, score, components = scored[index]
        challenger = _hand_route_control_challenger(state, bot_id, cards, options)
        if challenger is None:
            continue
        alternative_score = scored[by_cards[_cards_key(challenger)]][1]
        margin = max(0.5, _hand_route_lead_score(state, bot_id, challenger)
                     - _hand_route_lead_score(state, bot_id, cards))
        adjusted = min(score, alternative_score - margin)
        if adjusted < score:
            components = dict(components)
            components["hand_route_control"] = (
                components.get("hand_route_control", 0.0) + adjusted - score
            )
            components["total"] = adjusted
            scored[index] = (cards, adjusted, components)

    # The family/control passes establish a stable global incumbent first.
    # Compare another ordinary shape only when it executes the same physical
    # cover materially better. Do not transfer high scores between all covers:
    # those anchors include stock priors the route model has not replaced.
    if not scored or state.get("finish_order"):
        return
    incumbent = max(range(len(scored)), key=lambda index: scored[index][1])
    current_cards, current_score, current_components = scored[incumbent]
    current = panel.get(_cards_key(current_cards or []))
    if (not current or not current["exact"] or current["family"] in BOMB_TYPES
            or current_components.get("anytime_partial")
            or "anytime_quick_score" in current_components):
        return
    current_value = (_hand_route_lead_score(state, bot_id, current_cards)
                     + current_components.get("lead_teammate", 0.0))
    alternatives = []
    for index, (cards, score, components) in enumerate(scored):
        route = panel.get(_cards_key(cards or []))
        if (not route or not route["exact"]
                or route["family"] in BOMB_TYPES
                or route["family"] == current["family"]
                or route["order_group"][1] != current["order_group"][1]
                or route["cost"] >= current["cost"] - 0.05
                or components.get("anytime_partial")
                or "anytime_quick_score" in components):
            continue
        value = (_hand_route_lead_score(state, bot_id, cards)
                 + components.get("lead_teammate", 0.0))
        if value > current_value:
            alternatives.append((value, score, index))
    if not alternatives:
        return
    best_value = max(value for value, _score, _index in alternatives)
    # Within the reply model's tolerance, preserve the tactical ordering
    # already established above, including cheaper groups of the same type.
    value, _score, index = max(
        (entry for entry in alternatives if entry[0] >= best_value - 0.4),
        key=lambda entry: entry[1],
    )
    cards, old_score, components = scored[index]
    score = current_score + max(0.5, value - current_value)
    components = dict(components)
    components["hand_route_cross_order"] = (
        components.get("hand_route_cross_order", 0.0) + score - old_score
    )
    components["total"] = score
    scored[index] = (cards, score, components)


# Each refinement has one producer shared by lead ordering and final scoring.
# Values are (producer, sign, signed direct contribution). These are legacy
# priors, not independent future events: a route model must replace the
# corresponding priors rather than add another reward for the same control.
_LEAD_REFINEMENTS = {
    "deny_one_card_window": ("_lead_short_next_opponent_penalty", -1, False),
    "deny_short_runout_window": ("_lead_short_escape_window_penalty", -1, False),
    "lead_teammate_finish": ("_lead_teammate_finish_bonus", 1, False),
    "lead_closeout_reply": ("_lead_closeout_reply_penalty", -1, False),
    "preserve_high_same_type": ("_lead_same_type_value_conservation_penalty", -1, False),
    "lead_special_material": ("_lead_special_material_penalty", -1, False),
    "lead_probe_deferral": ("_lead_probe_deferral_penalty", -1, False),
    "preserve_lighter_shape": ("_lead_lighter_shape_preservation_penalty", -1, False),
    "lead_low_pair_probe": ("_lead_low_pair_probe_penalty", -1, False),
    "lead_control_probe": ("_lead_control_probe_bonus", 1, False),
    "lead_shape": ("_lead_structure_efficiency_bonus", 1, True),
    "lead_reentry": ("_lead_same_type_reentry_bonus", 1, False),
    "lead_teammate": ("_lead_teammate_support_bonus", 1, True),
    "lead_short_enemy_lock": ("_lead_short_enemy_lock_bonus", 1, False),
    "lead_hold": ("_lead_initiative_retention_bonus", 1, True),
    "lead_retake_stock": ("_lead_retake_control_bonus", 1, False),
    "lead_followup_risk": ("_lead_speculative_followup_penalty", -1, False),
    "lead_opening_commitment": ("_lead_opening_commitment_penalty", -1, True),
}


_NN_LEGACY_LEAD_REFINEMENTS = {
    "lead_support_tension": ("_lead_composite_support_tension_penalty", -1, False),
    "lead_low_pair_carry": ("_lead_low_pair_full_house_carry_penalty", -1, False),
}


def _lead_option_cache_key(state: Dict, player_id: str, cards: List[int]) -> Tuple:
    return (
        player_id, _bounded_finalist_scoring(), state["level_rank"],
        bool(getattr(_CORE_LOCAL, "legacy_heuristics", False)),
        state.get("config", {}).get("bot_lead_reentry_mode", "route_only"),
        state.get("round_number"), state.get("current_turn"),
        tuple(state.get("finish_order") or ()),
        len(state.get("action_history", [])), _public_history_signature(state),
        tuple((pid, len(state["players"][pid].get("hand", [])),
               bool(state["players"][pid].get("finished")))
              for pid in state.get("turn_order", [])),
        tuple(sorted(card["id"] for card in state["players"][player_id]["hand"])),
        _cards_key(cards),
    )


def _lead_refinement_components(
    state: Dict, player_id: str, cards: List[int], combo: Dict,
) -> Tuple[Dict[str, float], Dict[str, float]]:
    """Return raw ranking terms and the legacy thresholded direct terms.

    Cache both views together so the final scorer removes exactly the terms
    embedded in the ranking score, even when expensive helpers use sampling.
    The scalar ranking cache and this breakdown share their key and lifetime.
    """
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("lead_refinements", {})
    key = _lead_option_cache_key(state, player_id, cards)
    if key in cache:
        ranked, direct = cache[key]
        return dict(ranked), dict(direct)
    ranked, direct = {}, {}
    route_only_reentry = False
    # Once a place is fixed, control also protects the team's remaining ranks.
    # Personal routes do not model that race, so keep its tactical recovery.
    if (not state.get("finish_order")
            and state.get("config", {}).get("bot_lead_reentry_mode", "route_only") == "route_only"):
        route_status = state.get("_ai_eval_cache", {}).get("hand_route_status") or {}
        route = _current_hand_routes(state, player_id).get(_cards_key(cards))
        route_only_reentry = bool(route_status.get("complete") and route and route.get("exact"))
    refinements = _LEAD_REFINEMENTS
    if getattr(_CORE_LOCAL, "legacy_heuristics", False):
        refinements = {**refinements, **_NN_LEGACY_LEAD_REFINEMENTS}
    for name, (source, sign, signed) in refinements.items():
        if name == "lead_reentry" and route_only_reentry:
            # A larger group left in hand is not a second source of recovery:
            # the complete route has already priced replies and spent controls.
            # Coarse or interrupted routes still need the legacy estimate.
            ranked[name] = 0.0
            continue
        if name == "deny_one_card_window":
            raw = globals()[source](state, player_id, cards)
        else:
            raw = globals()[source](state, player_id, cards, combo)
        label = ("lead_opening_patience"
                 if name == "lead_opening_commitment" and raw < 0.0 else name)
        ranked[label] = sign * raw
        if (abs(raw) if signed else raw) > 0.001:
            direct[label] = sign * raw
    if not _deadline_expired():
        cache[key] = (dict(ranked), dict(direct))
    return ranked, direct


def _merge_lead_score_components(
    score: float, ranked: Dict[str, float], direct: Dict[str, float],
) -> Dict[str, float]:
    """Expose shared terms once with their net weight; preserve legacy totals.

    ``score`` already includes ``ranked``. Only its remainder belongs to
    lead_plan. Keep the old shape/lead_plan cutoffs during this migration,
    including rank-only tiny terms and the direct-finish shortcut.
    """
    allowed = set(_LEAD_REFINEMENTS) | set(_NN_LEGACY_LEAD_REFINEMENTS) | {"lead_opening_patience"}
    unknown = (ranked.keys() | direct.keys()) - allowed
    if unknown:
        raise ValueError(f"Unregistered lead refinements: {sorted(unknown)}")
    result = dict(direct)
    shape = ranked.get("lead_shape", 0.0)
    legacy_plan = score - shape
    if abs(legacy_plan) > 0.001:
        result["lead_plan"] = (score - sum(ranked.values())) * 0.18
        for name, value in ranked.items():
            if name != "lead_shape" and value != 0.0:
                result[name] = result.get(name, 0.0) + value * 0.18
    if "lead_shape" in direct:
        result["lead_shape"] += shape * 0.18
    return result


def _compute_lead_option_score(state: Dict, player_id: str, cards: List[int]) -> float:
    features = _candidate_features(state, player_id, cards)
    hand = features["hand"]
    combo = features["combo"]
    if not combo:
        return -999.0
    if len(cards) == len(hand):
        return 1000.0

    # Detailed lead scoring extends the exact same inexpensive core used by
    # anytime ordering.  Keep strategic refinements below; do not mirror them
    # back into the quick scorer as hand-written approximations.
    score = _compute_lead_cheap_option_score(state, player_id, cards, combo=combo)
    remaining = features["remaining"]
    remaining_strength = _candidate_remaining_strength(features, state["level_rank"])
    structure_delta = _candidate_hand_strength(features, state["level_rank"]) - remaining_strength

    score -= structure_delta * 1.35
    score += remaining_strength * 0.16
    ranked, _direct = _lead_refinement_components(state, player_id, cards, combo)
    score += sum(ranked.values())
    score -= _lead_low_single_probe_penalty(state, player_id, cards, combo)
    score -= _lead_short_opponent_breakup_penalty(state, player_id, cards, combo)

    if combo["type"] == "single":
        escape_bonus = _lead_low_single_escape_bonus(hand, cards, state["level_rank"])
        escape_bonus *= _lead_low_single_escape_context_scale(state, player_id, cards, combo)
        score += escape_bonus
        score -= _lead_single_initiative_penalty(state, player_id, cards, combo)

    # The shared core performs this cheap check for short tails.  Detailed mode
    # additionally checks long residual hands, where enumeration costs more.
    if (
        remaining
        and len(remaining) > 8
        and _can_play_all(remaining, state["level_rank"], state.get("config", {}), None)
    ):
        score += 7.5
    return score


def _lead_option_score(state: Dict, player_id: str, cards: List[int]) -> float:
    eval_cache = state.get("_ai_eval_cache")
    cache_key = None
    if isinstance(eval_cache, dict):
        cache_key = _lead_option_cache_key(state, player_id, cards)
        lead_cache = eval_cache.setdefault("lead_option_scores", {})
        cached = lead_cache.get(cache_key)
        if cached is not None:
            return float(cached)
    score = _compute_lead_option_score(state, player_id, cards)
    if cache_key is not None and not _deadline_expired():
        eval_cache["lead_option_scores"][cache_key] = float(score)
    return score


def _compute_lead_cheap_option_score(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
) -> float:
    features = _candidate_features(state, player_id, cards, combo=combo)
    hand = features["hand"]
    play_cards = features["play_cards"]
    combo = features["combo"]
    if not combo:
        return -999.0
    if len(cards) == len(hand):
        return 1000.0

    base_by_type = {
        "straight": 9.2,
        "three_pairs": 8.8,
        "steel_plate": 8.6,
        "full_house": 8.1,
        "three": 5.4,
        "pair": 4.0,
        "single": 2.0,
        "bomb": -8.0,
        "straight_flush": -10.0,
        "heavenly": -12.0,
    }
    score = base_by_type.get(combo["type"], 10.0)
    score += len(cards) * 0.12
    score += features["shape_score"] * 1.25
    score -= features["fragment_penalty"] * 1.2
    score -= features["control_break"] * 1.0
    # These own-hand guards are linear and need no reply sampling or search.
    # Removing them from the cheap path saved little but changed the fallback
    # policy and which structures ever reached detailed comparison.
    score -= _lead_low_single_trap_penalty(hand, cards, state["level_rank"])
    score -= _lead_structure_overreach_penalty(hand, cards, combo, state["level_rank"])
    # Ordinary material scoring is O(hand) and avoids decomposition or sampled
    # replies. The bounded four-card-tail check below is the sole route search;
    # physical-materialization quality is handled by the action generator.
    if combo.get("uses_wild"):
        score -= 6.5
    score -= _candidate_wild_opportunity_loss(features, state["level_rank"])
    if any(_is_joker(card) for card in play_cards):
        score -= 2.0

    if combo["type"] == "single":
        score -= _lead_single_break_penalty(hand, cards, state["level_rank"])
        card = play_cards[0]
        value = _single_order_value(card, state["level_rank"])
        score -= value * 0.12
        rank = card.get("rank")
        rank_count = features["before_counts"].get(rank, 0) if rank is not None else 1
        if rank_count > 1:
            score -= 2.2 + (rank_count - 2) * 1.1
        elif value < LOW_SINGLE_VALUE_MAX:
            score += min(2.8, (LOW_SINGLE_VALUE_MAX - value) * 0.22)
    else:
        score -= _combo_value(combo) * 0.015

    if combo["type"] in BOMB_TYPES:
        score -= 18.0 + _bomb_tier(combo) * 2.4

    score -= _lead_shared_pair_run_break_penalty(features, combo, state["level_rank"])
    score -= _full_house_control_pair_penalty(state, player_id, cards, combo)
    score -= _lead_shared_opening_commitment_penalty(state, player_id, combo)
    score -= _lead_enemy_lane_exposure(state, player_id, combo)

    active_count = sum(
        1
        for pid in state.get("turn_order", [])
        if not state["players"][pid].get("finished")
    )
    if active_count <= 3 and combo["type"] in (
        "straight",
        "three_pairs",
        "steel_plate",
        "full_house",
    ):
        # Once a player is out, a slightly stronger multi-card lead is more
        # valuable: it is harder for the single remaining opposing seat to
        # overtake. Keep this linear and based only on the already-known combo.
        score += _combo_numeric_value(combo) * 0.08

    remaining = features["remaining"]
    if remaining and len(remaining) <= 8 and _can_play_all(
        remaining,
        state["level_rank"],
        state.get("config", {}),
        None,
    ):
        score += 7.5
    elif len(remaining) <= 2 and combo["type"] != "single":
        score += 2.0

    teammate = _teammate_of(state, player_id)
    partner_left = len(state["players"][teammate]["hand"]) if teammate else 99
    active_opponents = [
        pid
        for pid in state["turn_order"]
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    opp_left = (
        min(len(state["players"][pid]["hand"]) for pid in active_opponents)
        if active_opponents
        else 0
    )
    if opp_left <= 2 and combo["type"] != "single":
        score += 2.5
    if partner_left <= 3 and combo["type"] in ("pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
        score += 1.5
    # Four-card finishing tails are the narrow exception to the cheap lead
    # prescore: preserve an executable bomb chain even at an expired deadline.
    score -= _retained_bomb_takeover_profile(state, player_id, cards, combo)["penalty"]
    return score


def _lead_cheap_option_score(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
) -> float:
    eval_cache = state.setdefault("_ai_eval_cache", {})
    score_cache = eval_cache.setdefault("lead_cheap_scores", {})
    table_key = tuple(
        (
            pid,
            len(state["players"][pid].get("hand", [])),
            bool(state["players"][pid].get("finished")),
        )
        for pid in state.get("turn_order", [])
    )
    current_trick = state.get("current_trick") or {}
    current_combo = current_trick.get("combo") or {}
    cache_key = (
        player_id,
        state["level_rank"],
        state.get("round_number"),
        state.get("current_turn"),
        _public_history_signature(state),
        table_key,
        current_trick.get("player_id"),
        current_combo.get("type"),
        current_combo.get("rank_value"),
        current_combo.get("high_value"),
        tuple(current_trick.get("cards") or ()),
        _cards_key(cards),
    )
    if cache_key in score_cache:
        return float(score_cache[cache_key])
    score = _compute_lead_cheap_option_score(state, player_id, cards, combo=combo)
    score_cache[cache_key] = float(score)
    return score


def _lead_structure_group_key(state: Dict, player_id: str, cards: List[int], combo: Dict) -> Tuple:
    """Group physically interchangeable leads without discarding any action."""
    features = _candidate_features(state, player_id, cards, combo=combo)
    remaining = features["remaining"]
    level_rank = state["level_rank"]
    rank_counts: Dict[int, int] = {}
    suit_rank_counts: Dict[Tuple[str, int], int] = {}
    wild_count = 0
    big_jokers = 0
    small_jokers = 0
    for card in remaining:
        if _is_wild(card, level_rank):
            wild_count += 1
            continue
        joker = card.get("joker")
        if joker == "big":
            big_jokers += 1
            continue
        if joker == "small":
            small_jokers += 1
            continue
        rank = card.get("rank")
        suit = str(card.get("suit") or "")
        if rank is None:
            continue
        rank_counts[rank] = rank_counts.get(rank, 0) + 1
        suit_key = (suit, rank)
        suit_rank_counts[suit_key] = suit_rank_counts.get(suit_key, 0) + 1
    remaining_signature = (
        tuple(sorted(rank_counts.items())),
        tuple(sorted((suit, rank, count) for (suit, rank), count in suit_rank_counts.items())),
        wild_count,
        big_jokers,
        small_jokers,
    )
    return (
        combo.get("type"),
        combo.get("size"),
        combo.get("tier"),
        combo.get("rank_value"),
        combo.get("high_value"),
        bool(combo.get("uses_wild")),
        remaining_signature,
    )


def _rank_lead_options(
    state: Dict,
    player_id: str,
    options: List[List[int]],
    deadline: Optional[float] = None,
) -> List[List[int]]:
    if not options:
        return []
    hand = state["players"][player_id]["hand"]
    config = state.get("config", {})

    combo_entries: List[Tuple[str, List[int], Dict]] = []
    for cards in options:
        combo = _candidate_features(state, player_id, cards).get("combo")
        if not combo:
            continue
        combo_entries.append((combo["type"], cards, combo))
    if not combo_entries:
        return options

    prescore_enabled = bool(config.get("bot_lead_prescore_enabled", True))
    prescore_min_hand = max(1, int(config.get("bot_lead_prescore_min_hand", 12)))
    prescore_min_options = max(1, int(config.get("bot_lead_prescore_min_options", 24)))
    prescore_limit = max(4, int(config.get("bot_lead_prescore_limit", 16)))

    hierarchy_enabled = (
        prescore_enabled
        and len(hand) >= prescore_min_hand
        and len(combo_entries) >= prescore_min_options
    )
    grouped: Dict[Tuple, List[Tuple[float, str, List[int], Dict]]] = {}
    group_order: List[Tuple] = []
    for combo_type, cards, combo in combo_entries:
        group_key = _lead_structure_group_key(state, player_id, cards, combo)
        if group_key not in grouped:
            grouped[group_key] = []
            group_order.append(group_key)
        cheap_score = _lead_cheap_option_score(state, player_id, cards, combo)
        grouped[group_key].append((cheap_score, combo_type, cards, combo))

    representatives = {
        group_key: max(entries, key=lambda item: item[0])
        for group_key, entries in grouped.items()
    }
    if deadline is not None:
        # Under a wall-clock budget, keep one representative from every action
        # family near the front, but rank those representatives by the position
        # itself. A static type order used to leak into the anytime result when
        # the detailed scorer stopped early.
        best_by_type: Dict[str, Tuple[float, str, List[int], Dict]] = {}
        for entries in grouped.values():
            for entry in entries:
                existing = best_by_type.get(entry[1])
                if existing is None or entry[0] > existing[0]:
                    best_by_type[entry[1]] = entry
        ordered_entries = sorted(
            best_by_type.values(),
            key=lambda item: item[0],
            reverse=True,
        )
        selected_keys = {_cards_key(entry[2]) for entry in ordered_entries}
        remaining_entries = sorted(
            (
                entry
                for entries in grouped.values()
                for entry in entries
                if _cards_key(entry[2]) not in selected_keys
            ),
            key=lambda item: item[0],
            reverse=True,
        )
        return [entry[2] for entry in ordered_entries + remaining_entries]

    if hierarchy_enabled:
        scheduled_keys: List[Tuple] = []
        seen_group_keys = set()
        best_group_by_type: Dict[str, Tuple[float, Tuple]] = {}
        for group_key, representative in representatives.items():
            score, combo_type, _cards, _combo = representative
            existing = best_group_by_type.get(combo_type)
            if existing is None or score > existing[0]:
                best_group_by_type[combo_type] = (score, group_key)
        for _score, group_key in sorted(best_group_by_type.values(), key=lambda item: item[0], reverse=True):
            seen_group_keys.add(group_key)
            scheduled_keys.append(group_key)
        for group_key, representative in sorted(
            representatives.items(),
            key=lambda item: item[1][0],
            reverse=True,
        ):
            if group_key in seen_group_keys:
                continue
            seen_group_keys.add(group_key)
            scheduled_keys.append(group_key)
        group_order = scheduled_keys

    scored: List[Tuple[float, str, List[int]]] = []
    for group_key in group_order:
        entries = grouped[group_key]
        _cheap_score, _combo_type, representative_cards, _combo = representatives[group_key]
        score = _lead_option_score(state, player_id, representative_cards)
        for _member_cheap, combo_type, cards, _member_combo in entries:
            scored.append((score, combo_type, cards))
    if not scored:
        ranked_cheap: List[List[int]] = []
        seen_cheap = set()
        for group_key in group_order:
            for cheap_score, _combo_type, cards, _combo in sorted(
                grouped[group_key],
                key=lambda item: item[0],
                reverse=True,
            ):
                del cheap_score
                key = _cards_key(cards)
                if key in seen_cheap:
                    continue
                seen_cheap.add(key)
                ranked_cheap.append(cards)
        return ranked_cheap or options
    best_non_single_score = max(
        (score for score, combo_type, _ in scored if combo_type != "single"),
        default=None,
    )
    best_non_bomb_score = max(
        (score for score, combo_type, _ in scored if combo_type not in BOMB_TYPES),
        default=None,
    )
    best_multi_non_bomb_score = max(
        (score for score, combo_type, cards in scored if combo_type not in BOMB_TYPES and len(cards) > 1),
        default=None,
    )
    best_safe_score = max(
        (
            score
            for score, combo_type, cards in scored
            if combo_type not in BOMB_TYPES
            and _control_group_break_penalty(hand, cards, state["level_rank"]) < 3.0
        ),
        default=None,
    )

    # These were historically hard pruning rules. Keep their strategic intent as
    # priors, but leave at least one representative of every family available to
    # finalist scoring/search for unusual endgames.
    softly_ranked: List[Tuple[float, str, List[int]]] = []
    for score, combo_type, cards in scored:
        penalty = 0.0
        if _should_prune_wasteful_lead_bomb(
            state,
            player_id,
            cards,
            combo_type,
            score,
            best_non_bomb_score,
            best_multi_non_bomb_score,
        ):
            penalty += 18.0
        if _should_prune_wasteful_control_break(
            state, player_id, cards, combo_type, score, best_safe_score
        ):
            penalty += 12.0
        if combo_type == "single" and _should_prune_weak_lead_single(
            state, player_id, cards, score, best_non_single_score
        ):
            penalty += 10.0
        softly_ranked.append((score - penalty, combo_type, cards))
    scored = softly_ranked

    best_by_type: Dict[str, Tuple[float, str, List[int]]] = {}
    for entry in scored:
        score, combo_type, _ = entry
        existing = best_by_type.get(combo_type)
        if existing is None or score > existing[0]:
            best_by_type[combo_type] = entry

    ranked: List[List[int]] = []
    seen = set()
    for score, combo_type, cards in sorted(best_by_type.values(), key=lambda item: item[0], reverse=True):
        key = _cards_key(cards)
        if key in seen:
            continue
        seen.add(key)
        ranked.append(cards)
    for score, combo_type, cards in sorted(scored, key=lambda item: item[0], reverse=True):
        key = _cards_key(cards)
        if key in seen:
            continue
        seen.add(key)
        ranked.append(cards)
    return ranked


def _play_structure_delta(hand: List[Dict], cards: List[int], level_rank: int) -> float:
    remaining = _remove_cards(hand, cards)
    before = _hand_strength_score(hand, level_rank)
    after = _hand_strength_score(remaining, level_rank)
    return before - after


def _rank_count_map(hand: List[Dict], level_rank: int) -> Dict[int, int]:
    counts: Dict[int, int] = {}
    # Resolve the bound game's rules once, rather than through the thread-local
    # proxy twice for every card in every residual-hand comparison.
    is_joker = _CORE._is_joker
    is_wild = _CORE._is_wild
    for card in hand:
        if is_joker(card) or is_wild(card, level_rank):
            continue
        rank = card.get("rank")
        if rank is None:
            continue
        counts[rank] = counts.get(rank, 0) + 1
    return counts


def _shape_transition_score(
    hand: List[Dict], cards: List[int], level_rank: int,
    counts: Optional[Tuple[Dict[int, int], Dict[int, int]]] = None,
) -> float:
    before_counts, after_counts = counts if counts is not None else (
        _rank_count_map(hand, level_rank),
        _rank_count_map(_remove_cards(hand, cards), level_rank),
    )
    before_singletons = sum(1 for count in before_counts.values() if count == 1)
    after_singletons = sum(1 for count in after_counts.values() if count == 1)

    score = 0.0
    singleton_delta = after_singletons - before_singletons
    score -= singleton_delta * 1.3

    for rank, before_count in before_counts.items():
        after_count = after_counts.get(rank, 0)
        if before_count >= 2 and 0 < after_count < before_count:
            score -= 2.2 + 0.4 * (before_count - 1)
        elif before_count >= 2 and after_count == 0:
            score += 1.2 + 0.3 * before_count
        elif before_count == 1 and after_count == 0:
            score += 0.9

    return score


def _group_fragment_penalty(
    hand: List[Dict], cards: List[int], level_rank: int, combo: Optional[Dict],
    counts: Optional[Tuple[Dict[int, int], Dict[int, int]]] = None,
) -> float:
    before_counts, after_counts = counts if counts is not None else (
        _rank_count_map(hand, level_rank),
        _rank_count_map(_remove_cards(hand, cards), level_rank),
    )
    combo_type = combo.get("type") if combo else None
    penalty = 0.0
    for rank, before_count in before_counts.items():
        after_count = after_counts.get(rank, 0)
        removed = before_count - after_count
        if removed <= 0 or after_count <= 0:
            continue
        if before_count >= 4 and combo_type not in BOMB_TYPES:
            penalty += 5.2 + (before_count - 4) * 1.5 + removed * 0.7
        elif before_count == 3 and combo_type not in ("three", "full_house", "steel_plate", "bomb"):
            penalty += 3.4 + (1.0 if after_count == 1 else 0.0)
        elif before_count == 2 and combo_type == "single":
            penalty += 2.0
    return penalty


def _control_group_break_penalty(
    hand: List[Dict], cards: List[int], level_rank: int,
    counts: Optional[Tuple[Dict[int, int], Dict[int, int]]] = None,
) -> float:
    before_counts, after_counts = counts if counts is not None else (
        _rank_count_map(hand, level_rank),
        _rank_count_map(_remove_cards(hand, cards), level_rank),
    )
    penalty = 0.0
    for rank, before_count in before_counts.items():
        after_count = after_counts.get(rank, 0)
        removed = before_count - after_count
        if removed <= 0 or after_count <= 0:
            continue
        strength = _point_order_value(rank, level_rank)
        control = max(0.0, strength - 56)
        if before_count >= 5:
            penalty += 2.6 + (before_count - 4) * 0.9 + removed * 0.45 + control * 0.5
        elif before_count == 4:
            penalty += 2.0 + removed * 0.4 + control * 0.42
        elif before_count == 3 and strength >= 58:
            penalty += 1.1 + removed * 0.35 + control * 0.35
        elif before_count == 2 and strength >= 59 and removed == 1:
            # A surviving natural level card still controls singles; with a
            # retained wildcard it also keeps the level-pair option. Rebuilding
            # that pair commits the wildcard, so retain a conversion cost and
            # the separate residual-hand/material costs. Do not price the pair
            # as entirely lost, or count the wildcard as another natural card.
            if (rank == level_rank and len(cards) == 1
                    and any(_is_wild(card, level_rank) for card in hand)):
                penalty += 0.8
            else:
                penalty += 0.8 + control * 0.3
    return penalty


def _full_house_control_pair_penalty(
    state: Dict, player_id: str, cards: List[int], combo: Dict,
) -> float:
    """Price a control pair spent as cargo, even when neither card is split off."""
    if combo.get("type") != "full_house":
        return 0.0
    hand = state["players"][player_id]["hand"]
    if len(cards) == len(hand):
        return 0.0
    level = state["level_rank"]
    selected = set(cards)
    groups: Dict[Tuple, int] = {}
    for card in hand:
        if card["id"] not in selected or _is_wild(card, level):
            continue
        key = (card.get("rank"), card.get("joker"))
        groups[key] = groups.get(key, 0) + 1
    penalty = 0.0
    for (rank, joker), count in groups.items():
        if count != 2:
            continue
        value = _point_order_value(rank, level, joker)
        if value == combo.get("rank_value"):
            continue  # This pair plus a wildcard is the triple, not the cargo.
        if joker:
            penalty = max(penalty, 24.0)
        elif rank == level:
            penalty = max(penalty, 22.0)
        elif rank == 14:
            penalty = max(penalty, 16.0)
    if not state.get("current_trick"):
        penalty *= 1.2
    else:
        leader = state["current_trick"].get("player_id")
        if (leader and _team_of(state, leader) != _team_of(state, player_id)
                and len(state["players"][leader]["hand"]) <= 2):
            # Blocking an imminent finish can justify expensive cargo.
            penalty *= 0.35
    return penalty


def _bomb_structure_break_penalty(
    hand: List[Dict],
    cards: List[int],
    level_rank: int,
    combo: Optional[Dict] = None,
) -> float:
    if not hand or not cards:
        return 0.0

    combo_type = combo.get("type") if combo else None
    if combo_type in BOMB_TYPES:
        return 0.0

    remaining = _remove_cards(hand, cards)
    before_counts = _rank_count_map(hand, level_rank)
    after_counts = _rank_count_map(remaining, level_rank)
    penalty = 0.0
    structured_types = {"full_house", "three_pairs", "steel_plate", "straight"}

    for rank, before_count in before_counts.items():
        if before_count < 4:
            continue
        after_count = after_counts.get(rank, 0)
        removed = before_count - after_count
        if removed <= 0:
            continue

        rank_value = _point_order_value(rank, level_rank)
        control_pressure = max(0.0, rank_value - 56)
        base = 8.0 + (before_count - 4) * 2.0 + removed * 1.25 + control_pressure * 0.28

        if combo_type in structured_types:
            base += 2.2
        elif combo_type in ("three", "pair"):
            base += 1.4
        elif combo_type == "single":
            base += 0.9

        if after_count <= 1:
            base += 1.6
        elif after_count == 2:
            base += 0.7

        penalty += base

    return penalty


def _lead_single_break_penalty(hand: List[Dict], cards: List[int], level_rank: int) -> float:
    if len(cards) != 1:
        return 0.0
    hand_map = _map_hand_by_id(hand)
    card = hand_map.get(cards[0])
    if not card or _is_joker(card) or _is_wild(card, level_rank):
        return 0.0
    rank = card.get("rank")
    if rank is None:
        return 0.0
    before_count = _rank_count_map(hand, level_rank).get(rank, 0)
    if before_count <= 1:
        return 0.0
    low_value = max(0.0, 56 - _single_order_value(card, level_rank))
    return 1.2 + max(0, before_count - 2) * 0.8 + low_value * 0.9


def _should_prune_weak_lead_single(
    state: Dict, player_id: str, cards: List[int], single_score: float, best_non_single_score: Optional[float]
) -> bool:
    if state.get("current_trick"):
        return False
    hand = state["players"][player_id]["hand"]
    next_pid = _next_active_player(state, player_id)
    if next_pid and _team_of(state, next_pid) != _team_of(state, player_id):
        next_left = len(state["players"][next_pid]["hand"])
        if next_left <= 2:
            hand_map = _map_hand_by_id(hand)
            card = hand_map.get(cards[0]) if len(cards) == 1 else None
            if card and not _is_joker(card) and not _is_wild(card, state["level_rank"]):
                counts = _rank_count_map(hand, state["level_rank"])
                if counts.get(card.get("rank"), 0) == 1:
                    best_safe_single = max(
                        (
                            _single_order_value(other, state["level_rank"])
                            for other in hand
                            if not _is_joker(other)
                            and not _is_wild(other, state["level_rank"])
                            and counts.get(other.get("rank"), 0) == 1
                        ),
                        default=_single_order_value(card, state["level_rank"]),
                    )
                    if best_safe_single - _single_order_value(card, state["level_rank"]) >= (2 if next_left <= 1 else 4):
                        return True
    if best_non_single_score is None:
        return False
    penalty = _lead_single_break_penalty(hand, cards, state["level_rank"])
    if penalty < 4.5:
        return False
    return best_non_single_score - single_score >= 8.0


def _should_prune_wasteful_control_break(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo_type: str,
    score: float,
    best_safe_score: Optional[float],
) -> bool:
    if state.get("current_trick") or best_safe_score is None or combo_type in BOMB_TYPES:
        return False
    hand = state["players"][player_id]["hand"]
    penalty = _control_group_break_penalty(hand, cards, state["level_rank"])
    if penalty < 6.0:
        return False
    return best_safe_score >= score - 1.75


def _should_prune_wasteful_lead_bomb(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo_type: str,
    score: float,
    best_non_bomb_score: Optional[float],
    best_multi_non_bomb_score: Optional[float],
) -> bool:
    if state.get("current_trick") or combo_type not in BOMB_TYPES or best_non_bomb_score is None:
        return False
    hand = state["players"][player_id]["hand"]
    if len(hand) <= 10:
        return False

    teammate = _teammate_of(state, player_id)
    partner_left = len(state["players"][teammate]["hand"]) if teammate else 99
    active_opponents = [
        pid
        for pid in state["turn_order"]
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    opp_left = (
        min(len(state["players"][pid]["hand"]) for pid in active_opponents)
        if active_opponents
        else 0
    )
    if partner_left <= 2 or opp_left <= 2:
        return False

    remaining = _remove_cards(hand, cards)
    if len(remaining) <= 6 or _can_play_all(remaining, state["level_rank"], state.get("config", {}), None):
        return False

    if best_multi_non_bomb_score is not None:
        gap = -1.0 if len(hand) >= 16 else 1.5
        if best_multi_non_bomb_score >= score - gap:
            return True
    return len(hand) >= 15 and best_non_bomb_score >= score + 1.5


def _lead_bomb_alternative_profile(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> Dict[str, float]:
    if state.get("current_trick") or combo.get("type") not in BOMB_TYPES:
        return {
            "has_non_bomb": 0.0,
            "best_non_bomb_score": -999.0,
            "best_multi_non_bomb_score": -999.0,
            "best_clean_non_bomb_score": -999.0,
            "has_short_enemy_lock": 0.0,
            "gap": 0.0,
        }

    hand = state["players"].get(player_id, {}).get("hand", [])
    if not hand or len(cards) >= len(hand):
        return {
            "has_non_bomb": 0.0,
            "best_non_bomb_score": -999.0,
            "best_multi_non_bomb_score": -999.0,
            "best_clean_non_bomb_score": -999.0,
            "has_short_enemy_lock": 0.0,
            "gap": 0.0,
        }

    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    bomb_score = _lead_option_score(state, player_id, cards)
    options: List[List[int]] = []
    options.extend(_list_single_options(hand, level_rank, 0))
    options.extend(_list_rank_group_options(hand, level_rank, 0, 2))
    options.extend(_list_rank_group_options(hand, level_rank, 0, 3))
    options.extend(_list_full_house_options(hand, level_rank, 0))
    options.extend(_list_straight_options(hand, level_rank, 0))
    options.extend(_list_three_pairs_options(hand, level_rank, 0))
    options.extend(_list_steel_plate_options(hand, level_rank, 0))

    best_non_bomb_score = -999.0
    best_multi_non_bomb_score = -999.0
    best_clean_non_bomb_score = -999.0
    has_short_enemy_lock = False
    has_non_bomb = False
    chosen_key = _cards_key(cards)
    for option in _dedupe_card_sets(options):
        if _cards_key(option) == chosen_key:
            continue
        play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        alt_combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
        if not alt_combo or alt_combo.get("type") in BOMB_TYPES:
            continue
        has_non_bomb = True
        alt_score = _lead_option_score(state, player_id, option)
        best_non_bomb_score = max(best_non_bomb_score, alt_score)
        if len(option) > 1:
            best_multi_non_bomb_score = max(best_multi_non_bomb_score, alt_score)
        if _lead_short_enemy_lock_bonus(state, player_id, option, alt_combo) > 0.0:
            has_short_enemy_lock = True
        if (
            not _cards_use_special_material(play_cards, level_rank)
            and _group_fragment_penalty(hand, option, level_rank, alt_combo) <= 2.8
            and _control_group_break_penalty(hand, option, level_rank) <= 2.4
        ):
            best_clean_non_bomb_score = max(best_clean_non_bomb_score, alt_score)

    if not has_non_bomb:
        return {
            "has_non_bomb": 0.0,
            "best_non_bomb_score": -999.0,
            "best_multi_non_bomb_score": -999.0,
            "best_clean_non_bomb_score": -999.0,
            "has_short_enemy_lock": 0.0,
            "gap": 0.0,
        }

    return {
        "has_non_bomb": 1.0,
        "best_non_bomb_score": best_non_bomb_score,
        "best_multi_non_bomb_score": best_multi_non_bomb_score,
        "best_clean_non_bomb_score": best_clean_non_bomb_score,
        "has_short_enemy_lock": 1.0 if has_short_enemy_lock else 0.0,
        "gap": best_non_bomb_score - bomb_score,
    }


def _lead_empty_bomb_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
    alternative_profile: Optional[Dict[str, float]] = None,
) -> float:
    if state.get("current_trick") or combo.get("type") not in BOMB_TYPES:
        return 0.0

    hand = state["players"].get(player_id, {}).get("hand", [])
    if not hand or len(cards) >= len(hand):
        return 0.0

    remaining = _remove_cards(hand, cards)
    if not remaining:
        return 0.0
    profile = alternative_profile or _lead_bomb_alternative_profile(state, player_id, cards, combo)
    if (
        _can_play_all(remaining, state["level_rank"], state.get("config", {}), None)
        and not profile.get("has_short_enemy_lock")
    ):
        return 0.0

    teammate = _teammate_of(state, player_id)
    partner_left = len(state["players"][teammate]["hand"]) if teammate else 99
    active_opponents = [
        pid
        for pid in state["turn_order"]
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    opp_left = (
        min(len(state["players"][pid]["hand"]) for pid in active_opponents)
        if active_opponents
        else 99
    )
    if partner_left <= 2:
        return 0.0

    # A short opponent normally justifies spending control to deny a closeout.
    # Not when a natural multi-card lead already forces that opponent to pass,
    # hands the lane to our partner, and preserves the bomb for re-entry.
    if opp_left <= 2 and not profile.get("has_short_enemy_lock"):
        return 0.0
    if not profile.get("has_non_bomb"):
        return 0.0

    gap = profile.get("gap", 0.0)
    best_non_bomb_score = profile.get("best_non_bomb_score", -999.0)
    best_multi_non_bomb_score = profile.get("best_multi_non_bomb_score", -999.0)
    best_clean_non_bomb_score = profile.get("best_clean_non_bomb_score", -999.0)
    penalty = 0.0
    if gap > 0.0:
        penalty += min(15.0, 6.5 + gap * 0.18)
    elif best_non_bomb_score > -999.0:
        penalty += 3.5

    if best_multi_non_bomb_score > -999.0:
        penalty += 2.4
    if best_clean_non_bomb_score > -999.0:
        penalty += 2.0

    if len(remaining) >= 6:
        penalty += 2.2
    elif len(remaining) >= 4:
        penalty += 1.2

    if combo.get("type") == "bomb" and combo.get("rank_value", 99) <= _point_order_value(10, state["level_rank"]):
        penalty += 1.2

    return penalty


def _cards_use_special_material(play_cards: List[Dict], level_rank: int) -> bool:
    is_joker = _CORE._is_joker
    is_wild = _CORE._is_wild
    return any(is_joker(card) or is_wild(card, level_rank) for card in play_cards)


def _response_value_tolerance(combo_type: str) -> int:
    if combo_type in ("single", "pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
        return 1
    return 0


def _response_material_cost(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
    natural_alternative: bool = False,
    *,
    include_shape_cost: bool = True,
    include_control_cost: bool = True,
) -> float:
    """Price response resources, omitting local costs already scored separately.

    Ranking and conservation callers need the complete standalone cost. The
    detailed scorer already has shape/control components; omit those inputs
    before any type-specific discount or relief so they are charged once.
    """
    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards:
        return 999.0
    level_rank = state["level_rank"]
    config = state.get("config", {})
    if combo is None:
        combo = _evaluate_play_combo(state, play_cards)
    if not combo:
        return 999.0

    current_trick = state.get("current_trick")
    current_combo = current_trick.get("combo") if current_trick else None
    structure_delta = max(0.0, _play_structure_delta(hand, cards, level_rank))
    shape_penalty = (
        max(0.0, -_shape_transition_score(hand, cards, level_rank))
        if include_shape_cost else 0.0
    )
    control_break = (
        _control_group_break_penalty(hand, cards, level_rank)
        if include_control_cost else 0.0
    )
    fragment_penalty = _group_fragment_penalty(hand, cards, level_rank, combo)
    bomb_break_penalty = _bomb_structure_break_penalty(hand, cards, level_rank, combo)

    cost = structure_delta * 1.55
    cost += shape_penalty * 0.8
    cost += control_break * 1.05
    cost += fragment_penalty
    cost += bomb_break_penalty
    cost += _wild_structure_opportunity_loss(hand, cards, level_rank) * 1.15

    if current_combo and combo["type"] == current_combo.get("type"):
        margin = max(0, _combo_value(combo) - _combo_value(current_combo))
        factor = 0.22 if combo["type"] in ("single", "pair", "three") else 0.16
        cost += margin * factor
        if combo["type"] in ("full_house", "straight", "three_pairs", "steel_plate"):
            if not _cards_use_special_material(play_cards, level_rank):
                cost *= 0.3
                cost = max(0.0, cost - 2.2)
            else:
                cost *= 0.5
                cost = max(0.0, cost - 0.8)

    wild_count = sum(1 for card in play_cards if _is_wild(card, level_rank))
    small_joker_count = sum(1 for card in play_cards if card.get("joker") == "small")
    big_joker_count = sum(1 for card in play_cards if card.get("joker") == "big")

    if wild_count:
        cost += wild_count * 4.5
        if natural_alternative:
            cost += 4.0 + 1.2 * wild_count
    if small_joker_count:
        cost += small_joker_count * 3.5
    if big_joker_count:
        cost += big_joker_count * 4.5
    if combo["type"] == "pair" and small_joker_count == 2:
        cost += 7.0 + (5.5 if natural_alternative else 0.0)
    if combo["type"] == "pair" and big_joker_count == 2:
        cost += 8.5 + (6.0 if natural_alternative else 0.0)

    if bomb_break_penalty > 0.0 and current_trick and _team_of(state, current_trick.get("player_id")) == _team_of(state, player_id):
        safety = _teammate_safe_overtake_profile(state, player_id, cards, combo)
        if safety.get("qualified"):
            cost = max(0.0, cost - bomb_break_penalty * safety.get("relief_scale", 0.0) * 0.9)

    if combo["type"] in BOMB_TYPES:
        if current_combo and current_combo.get("type") not in BOMB_TYPES:
            minimal = _minimal_bomb_response(hand, level_rank, current_combo, config)
            is_minimal = minimal is not None and tuple(sorted(minimal)) == tuple(sorted(cards))
            if combo["type"] == "bomb":
                low_bomb_anchor = _point_order_value(3, level_rank)
                rank_pressure = max(0.0, combo.get("rank_value", 0) - low_bomb_anchor)
                cost += 10.0 + _bomb_tier(combo) * 2.2 + rank_pressure * 1.2 - (4.0 if is_minimal else 0.0)
                if is_minimal:
                    cost -= max(0.0, 60 - combo.get("rank_value", 0)) * 1.1
            elif combo["type"] == "straight_flush":
                cost += 13.0 + _bomb_tier(combo) * 2.8 - (2.0 if is_minimal else 0.0)
            else:
                cost += 16.0 + _bomb_tier(combo) * 3.2

            leader = current_trick.get("player_id") if current_trick else None
            leader_left = len(state["players"].get(leader, {}).get("hand", [])) if leader else 99
            current_type = current_combo.get("type") or ""
            if (
                leader is not None
                and _team_of(state, leader) != _team_of(state, player_id)
                and leader_left <= 2
                and current_type in ("pair", "three", "full_house", "straight", "three_pairs", "steel_plate")
                and is_minimal
            ):
                remaining_after_bomb = _remove_cards(hand, cards)
                relief = 8.0
                if current_type in ("full_house", "straight", "three_pairs", "steel_plate"):
                    relief += 7.0
                elif current_type == "three":
                    relief += 3.0
                if not remaining_after_bomb:
                    relief += 4.0
                elif len(remaining_after_bomb) <= 6:
                    relief += 2.0
                cost = max(0.0, cost - relief)
        else:
            cost += 7.0 + _bomb_tier(combo) * 2.0

    for card in play_cards:
        if _is_joker(card) or _is_wild(card, level_rank):
            continue
        value = _single_order_value(card, level_rank)
        if value >= 80:
            cost += 0.6
        elif value >= 60:
            cost += 0.2
    return cost


def _rank_response_options(state: Dict, player_id: str, options: List[List[int]]) -> List[List[int]]:
    current_trick = state.get("current_trick")
    if not current_trick or not options:
        return options

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    level_rank = state["level_rank"]
    config = state.get("config", {})
    entries = []
    natural_by_type: Dict[str, bool] = {}
    has_natural_full_house = False
    leader = current_trick.get("player_id")
    leader_left = len(state["players"].get(leader, {}).get("hand", [])) if leader else 99
    eval_cache = state.setdefault("_ai_eval_cache", {})
    remaining_budget = _deadline_remaining()
    bounded_ranking = bool(eval_cache.get("bounded_response_ranking")) or (
        remaining_budget is not None and remaining_budget <= 0.35
    )
    for cards in _dedupe_card_sets(options):
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_play_combo(state, play_cards)
        if not combo:
            continue
        uses_special = _cards_use_special_material(play_cards, level_rank)
        if combo["type"] == "full_house" and not uses_special:
            has_natural_full_house = True
        entries.append((cards, combo, uses_special))
        if not uses_special:
            natural_by_type[combo["type"]] = True
    if not entries:
        return options

    scored = []
    soft_penalties: Dict[Tuple[int, ...], float] = {}
    for cards, combo, uses_special in entries:
        soft_penalty = 0.0
        if (
            combo["type"] == "full_house"
            and uses_special
            and leader_left >= 12
            and has_natural_full_house
        ):
            soft_penalty += 12.0
            soft_penalties[_cards_key(cards)] = soft_penalty
        natural_alt = uses_special and natural_by_type.get(combo["type"], False)
        if bounded_ranking:
            # Full material-cost ranking decomposes the whole hand once per
            # response. Under a turn deadline that can consume the budget before
            # finalist scoring starts. The quick scorer retains the same tactical
            # pass/play rules and structural-break signals without that search.
            cost = -_quick_candidate_score(state, player_id, cards) + soft_penalty
        else:
            cost = _response_material_cost(state, player_id, cards, combo, natural_alt) + soft_penalty
        scored.append((cards, combo, cost))

    filtered = []
    deferred = []
    for cards, combo, cost in scored:
        dominated = False
        tolerance = _response_value_tolerance(combo["type"])
        for other_cards, other_combo, other_cost in scored:
            if other_cards == cards or other_combo["type"] != combo["type"]:
                continue
            other_value = _combo_value(other_combo)
            value = _combo_value(combo)
            if other_value <= value + tolerance and other_cost <= cost - 2.25:
                dominated = True
                break
        if dominated:
            soft_penalties[_cards_key(cards)] = max(soft_penalties.get(_cards_key(cards), 0.0), 10.0)
            deferred.append((cards, combo, cost + 10.0))
        else:
            filtered.append((cards, combo, cost))

    if soft_penalties:
        state.setdefault("_ai_eval_cache", {}).setdefault("response_soft_penalties", {}).update(
            {(player_id, key): penalty for key, penalty in soft_penalties.items()}
        )

    filtered.sort(
        key=lambda item: (
            item[2],
            _combo_value(item[1]),
            -_CORE._materialization_residual_score(hand, item[0], level_rank),
            len(item[0]),
            _cards_key(item[0]),
        )
    )
    deferred.sort(
        key=lambda item: (
            item[2],
            _combo_value(item[1]),
            -_CORE._materialization_residual_score(hand, item[0], level_rank),
            len(item[0]),
            _cards_key(item[0]),
        )
    )

    def material_group_key(cards: List[int], combo: Dict) -> Tuple:
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        rank_counts: Dict[int, int] = {}
        wild_count = 0
        joker_counts: Dict[str, int] = {}
        for card in play_cards:
            if _is_wild(card, level_rank):
                wild_count += 1
                continue
            joker = card.get("joker")
            if joker:
                joker_counts[joker] = joker_counts.get(joker, 0) + 1
                continue
            rank = card.get("rank")
            if rank is not None:
                rank_counts[rank] = rank_counts.get(rank, 0) + 1
        suit_key: Tuple[str, ...] = ()
        if combo.get("type") == "straight_flush":
            suit_key = tuple(sorted(str(card.get("suit") or "") for card in play_cards))
        return (
            combo.get("type"),
            combo.get("size"),
            combo.get("rank_value"),
            combo.get("high_value"),
            tuple(sorted(rank_counts.items())),
            wild_count,
            tuple(sorted(joker_counts.items())),
            suit_key,
        )

    # Do not let Top-K physical realizations consume the entire downstream
    # search width. First expose one action per logical material structure, then
    # append its alternate suits/deck copies for deeper searches.
    primary: List[Tuple[List[int], Dict, float]] = []
    variants: List[Tuple[List[int], Dict, float]] = []
    seen_material_groups = set()
    for entry in filtered + deferred:
        key = material_group_key(entry[0], entry[1])
        if key in seen_material_groups:
            variants.append(entry)
            continue
        seen_material_groups.add(key)
        primary.append(entry)
    return [cards for cards, _, _ in primary + variants]


def _response_soft_pruning_penalty(state: Dict, player_id: str, cards: List[int]) -> float:
    cache = state.get("_ai_eval_cache") or {}
    penalties = cache.get("response_soft_penalties") or {}
    return float(penalties.get((player_id, _cards_key(cards)), 0.0))


def _best_complete_option_score(
    state: Dict, player_id: str, options: List[List[int]], depth: int
) -> Tuple[Optional[float], bool]:
    """Return a maximum only when every relevant option finished scoring."""
    best_score = None
    for cards in options:
        if _deadline_expired():
            return None, False
        components = _bot_score_components(state, player_id, cards, depth)
        if components.get("anytime_partial") or _deadline_expired():
            return None, False
        score = components.get("total", -999.0)
        if best_score is None or score > best_score:
            best_score = score
    return best_score, True


def _best_response_play_score_result(
    state: Dict, player_id: str, depth: int, non_bomb_only: bool = True
) -> Tuple[Optional[float], bool]:
    """Distinguish no eligible response from an incomplete response comparison."""
    current_trick = state.get("current_trick")
    if not current_trick:
        return None, True
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return None, True
    options = _list_hint_options(state, player_id)
    options = _filter_overbomb_options(state, player_id, options)
    options = _rank_response_options(state, player_id, options)
    if _deadline_expired():
        return None, False
    if not options:
        return None, True

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    eligible: List[List[int]] = []
    for cards in options:
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_play_combo(state, play_cards)
        if not combo or (non_bomb_only and combo["type"] in BOMB_TYPES):
            continue
        eligible.append(cards)
    return _best_complete_option_score(state, player_id, eligible, depth)


def _best_response_play_score(state: Dict, player_id: str, depth: int, non_bomb_only: bool = True) -> Optional[float]:
    score, complete = _best_response_play_score_result(state, player_id, depth, non_bomb_only)
    return score if complete else None


def _hypergeom_hit_probability(total: int, hits: int, draws: int) -> float:
    if total <= 0 or hits <= 0 or draws <= 0:
        return 0.0
    draws = min(draws, total)
    misses = total - hits
    miss_prob = 1.0
    for idx in range(draws):
        denom = total - idx
        if denom <= 0:
            break
        miss_prob *= max(0, misses - idx) / denom
    return max(0.0, min(1.0, 1.0 - miss_prob))


def _next_active_after(state: Dict, player_id: str) -> Optional[str]:
    order = state.get("turn_order") or []
    if not order:
        return None
    if player_id not in order:
        return order[0]
    idx = order.index(player_id)
    for offset in range(1, len(order) + 1):
        pid = order[(idx + offset) % len(order)]
        if not state["players"][pid]["finished"]:
            return pid
    return None


def _immediate_teammate_backstop_confidence(
    state: Dict,
    player_id: str,
    combo: Optional[Dict] = None,
) -> float:
    """Return backstop confidence only when the teammate acts before an enemy."""
    teammate = _teammate_of(state, player_id)
    if not teammate or _next_active_after(state, player_id) != teammate:
        return 0.0

    trick_combo = combo or (state.get("current_trick") or {}).get("combo") or {}
    confidence = _teammate_backstop_confidence(state, player_id, trick_combo)
    if trick_combo.get("type") != "single":
        return confidence

    threshold = float(trick_combo.get("rank_value", 0))
    if threshold < CONTROL_SINGLE_VALUE_MIN:
        return confidence
    legacy = getattr(_CORE_LOCAL, "legacy_heuristics", False)
    response_probability = (_teammate_single_response_probability(state, player_id, threshold)
                            if legacy else _teammate_response_intent_probability(state, player_id, trick_combo))
    public_single_confidence = min(0.78, 0.08 + response_probability * 0.7)
    if not legacy:
        public_single_confidence = min(public_single_confidence, response_probability)
    return max(confidence, public_single_confidence)


def _public_short_finish_risk(state: Dict, player_id: str, target: str, combo: Dict) -> float:
    """Use the same public one/two-card hands for passing and every possible cover."""
    from game import guandan_trick

    profiles = state.setdefault("_ai_eval_cache", {}).setdefault("short_finish_profiles", {})
    key = (
        player_id, target, len(state["players"][target]["hand"]), state["level_rank"],
        tuple(card["id"] for card in state["players"][player_id]["hand"]),
        tuple(state.get("seen_cards") or ()),
        tuple((state.get("current_trick") or {}).get("cards") or ()),
        tuple((state.get("known_card_owners") or {}).items()),
    )
    if key not in profiles:
        profiles[key] = guandan_trick._short_finish_profile(state, player_id, target)
    return guandan_trick._short_finish_risk(profiles[key], combo)


def _next_opponent_closeout_pressure(state: Dict, player_id: str) -> float:
    """Return urgency when the next actor can shed its whole hand on this lane."""
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None:
        return 0.0
    if int(state.get("pass_count", 0)) + 1 >= _CORE._trick_passes_needed(state):
        return 0.0

    next_pid = _next_active_after(state, player_id)
    if not next_pid or _team_of(state, next_pid) == _team_of(state, player_id):
        return 0.0

    current_combo = current_trick.get("combo") or {}
    combo_type = current_combo.get("type") or ""
    combo_size = int(current_combo.get("size") or len(current_trick.get("cards") or []))
    if combo_size <= 0:
        return 0.0
    next_left = len(state["players"].get(next_pid, {}).get("hand", []))
    if next_left != combo_size:
        return 0.0

    teammate_top = _team_of(state, leader) == _team_of(state, player_id)
    finish_probability = 1.0
    if combo_type in ("single", "pair") and not getattr(_CORE_LOCAL, "legacy_heuristics", False):
        risk = _public_short_finish_risk(state, player_id, next_pid, current_combo)
        if risk <= 0.0:
            return 0.0
        if teammate_top or combo_type == "single":
            finish_probability = risk
    elif teammate_top:
        if combo_type != "single":
            return 0.0
        # A teammate's finish still leaves the remaining seats a response.
        # Use unseen cards/public ownership, never the next enemy's actual
        # singleton, to decide whether we must cover that response window.
        finish_probability = sum(
            probability for value, probability in
            _target_single_value_distribution(state, player_id, next_pid)
            if value > current_combo.get("rank_value", 0)
        )
        if finish_probability <= 0.0:
            return 0.0

    pressure = {
        "single": 30.0,
        "pair": 34.0,
        "three": 32.0,
        "full_house": 28.0,
        "straight": 28.0,
        "three_pairs": 29.0,
        "steel_plate": 29.0,
        "bomb": 25.0,
        "straight_flush": 25.0,
        "heavenly": 25.0,
    }.get(combo_type, 26.0)
    if not state.get("finish_order"):
        pressure += 5.0
    if next_left <= 2:
        pressure += 2.0

    next_team = _team_of(state, next_pid)
    if any(
        pid != next_pid
        and _team_of(state, pid) == next_team
        and state["players"].get(pid, {}).get("finished")
        and (state["players"].get(pid, {}).get("finish_rank") or 99) <= 2
        for pid in state.get("turn_order", [])
    ):
        pressure += 7.0
    return min(45.0, pressure) * finish_probability


def _active_enemy_leader(state: Dict, player_id: str) -> Optional[str]:
    leader = (state.get("current_trick") or {}).get("player_id")
    player = state["players"].get(leader, {})
    if (
        leader is None
        or _team_of(state, leader) == _team_of(state, player_id)
        or player.get("finished")
        or leader in state.get("finish_order", [])
        or not player.get("hand")
    ):
        return None
    return leader


def _is_last_defender_against_enemy(state: Dict, player_id: str) -> bool:
    """Return whether this is the final response before an enemy keeps the lead."""
    current_trick = state.get("current_trick")
    if not current_trick:
        return False

    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return False

    active = [
        pid
        for pid in state.get("turn_order", [])
        if not state["players"].get(pid, {}).get("finished")
    ]
    if player_id not in active or leader not in active:
        return False

    passes_needed = max(1, len(active) - 1)
    return int(state.get("pass_count", 0)) >= passes_needed - 1


def _must_contest_short_enemy_as_last_defender(state: Dict, player_id: str) -> bool:
    """Return whether passing would concede a clearly dangerous short-hand lead."""
    if not _is_last_defender_against_enemy(state, player_id):
        return False

    current_trick = state.get("current_trick") or {}
    leader = current_trick.get("player_id")

    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if 4 <= leader_left <= 6 and _retained_bomb_finish_profile(
        state, player_id, leader
    )["bomb_probability"] >= 0.5:
        # A retained bomb can finish on our next ordinary lead. Keep Pass in
        # the comparison instead of forcing a takeover that cannot stop it.
        return False
    combo_type = (current_trick.get("combo") or {}).get("type")
    if combo_type in BOMB_TYPES:
        return leader_left <= 8
    if leader_left <= 5:
        return True

    opposing_teammate_finished = any(
        pid != leader
        and _team_of(state, pid) == _team_of(state, leader)
        and state["players"].get(pid, {}).get("finished")
        for pid in state.get("turn_order", [])
    )
    return leader_left <= 6 and opposing_teammate_finished


def _retained_bomb_takeover_profile(
    state: Dict, player_id: str, cards: List[int], combo: Optional[Dict] = None
) -> Dict[str, float]:
    """Check a takeover or lead's control route against public finishing bombs.

    A smaller enemy bomb need not beat this play: it can wait for the first
    ordinary lead and finish before our reserve bomb gets another turn. Only
    bomb prefixes followed by one final legal whole-hand play prove a route.
    This checks that particular threat, not victory against the other enemy.
    """
    empty = {"threat": 0.0, "safe_closeout": 1.0, "risk": 0.0, "penalty": 0.0}
    hand = state["players"].get(player_id, {}).get("hand", [])
    if not cards or len(cards) >= len(hand):
        return empty
    level_rank = state["level_rank"]
    config = state.get("config", {})
    if combo is None:
        hand_map = _map_hand_by_id(hand)
        combo = _evaluate_play_combo(state, [hand_map[cid] for cid in cards])
    if not combo or (combo.get("type") not in BOMB_TYPES and state.get("current_trick")):
        return empty
    profiles = [
        _retained_bomb_finish_profile(state, player_id, pid)
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, player_id)
        and not state["players"].get(pid, {}).get("finished")
        and 4 <= len(state["players"].get(pid, {}).get("hand", [])) <= 6
    ]
    profiles = [profile for profile in profiles if profile["bomb_probability"] > 0.0]
    if not profiles:
        return empty
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("retained_bomb_takeovers", {})
    cache_key = (player_id, _cards_key([card["id"] for card in hand]), _cards_key(cards),
                 level_rank, bool(config.get("hard_bomb_beats_soft")), repr(profiles))
    if cache_key in cache:
        return dict(cache[cache_key])

    remaining = _remove_cards(hand, cards)
    risks = []
    for profile in profiles:
        tails = profile["bomb_combos"]
        surviving = tuple(i for i, tail in enumerate(tails) if not _compare_combos(
            combo, tail["combo"], level_rank, config
        ))
        memo = {}
        nodes = 0

        def closeout(rest: List[Dict], possible: Tuple[int, ...]) -> float:
            nonlocal nodes
            if not possible:
                return 0.0
            mass = sum(tails[i]["conditional_probability"] for i in possible)
            if _can_play_all(rest, level_rank, config, None):
                # Playing the final hand finishes immediately; an enemy cannot
                # steal first place by responding after that finish.
                return mass
            key = (_cards_key([card["id"] for card in rest]), possible)
            if key in memo:
                return memo[key]
            if nodes >= 96:
                return 0.0  # An unproved route is not safety evidence.
            nodes += 1
            best = 0.0
            rest_map = _map_hand_by_id(rest)
            for candidate in _find_bomb_candidates(rest, level_rank):
                followup = candidate["cards"]
                followup_combo = _evaluate_combo(
                    [rest_map[cid] for cid in followup], level_rank, config
                )
                still_possible = tuple(i for i in possible if not _compare_combos(
                    followup_combo, tails[i]["combo"], level_rank, config
                ))
                best = max(best, closeout(_remove_cards(rest, followup), still_possible))
                if best >= mass - 1e-9:
                    break
            memo[key] = best
            return best

        hold = closeout(remaining, surviving)
        risks.append(profile["bomb_probability"] * max(0.0, 1.0 - hold))
    threat = _aggregate_event_probability([profile["bomb_probability"] for profile in profiles])
    risk = _aggregate_event_probability(risks)
    result = {"threat": threat, "safe_closeout": max(0.0, 1.0 - risk / threat),
              "risk": risk, "penalty": 42.0 * risk}
    cache[cache_key] = result
    return dict(result)


def _remaining_bomb_cover_tier(
    state: Dict,
    player_id: str,
    cards: List[int],
) -> int:
    hand = state["players"].get(player_id, {}).get("hand", [])
    if not hand:
        return 0
    level_rank = state["level_rank"]
    remaining = _remove_cards(hand, cards)
    return max(
        (
            int(candidate.get("tier", 0))
            for candidate in _find_bomb_candidates(remaining, level_rank)
        ),
        default=0,
    )


def _has_layered_bomb_response(state: Dict, player_id: str) -> bool:
    """Return whether one bomb can answer now while another remains available."""
    current_trick = state.get("current_trick")
    if not current_trick:
        return False
    hand = state["players"].get(player_id, {}).get("hand", [])
    if not hand:
        return False
    level_rank = state["level_rank"]
    current_combo = current_trick.get("combo") or {}
    for cards in _list_bomb_options(
        hand,
        level_rank,
        current_combo,
        state.get("config", {}),
    ):
        if _remaining_bomb_cover_tier(state, player_id, cards) > 0:
            return True
    return False


def _layered_bomb_intercept_context(state: Dict, player_id: str) -> bool:
    """Recognize an enemy spending a bomb to seize our multi-card lane.

    Contest while they still have ordinary cards to shed, rather than saving
    every bomb until a four-card finishing tail is all that remains.
    """
    current = state.get("current_trick") or {}
    leader = current.get("player_id")
    if (
        not leader
        or _team_of(state, leader) == _team_of(state, player_id)
        or (current.get("combo") or {}).get("type") not in BOMB_TYPES
        or not 5 <= len(state["players"].get(leader, {}).get("hand", [])) <= 18
    ):
        return False
    memories = state.get("round_memories") or []
    tricks = memories[-1].get("tricks", []) if memories else []
    plays = [action for action in (tricks[-1].get("actions", []) if tricks else [])
             if action.get("type") == "play"]
    if len(plays) < 2:
        return False
    latest, previous = plays[-1], plays[-2]
    lane_lost = bool(
        latest.get("player_id") == leader
        and latest.get("combo_type") == current["combo"]["type"]
        and latest.get("hand_count_after") == len(state["players"][leader]["hand"])
        and _team_of(state, previous.get("player_id")) == _team_of(state, player_id)
        and previous.get("combo_type") in STRUCTURED_RUNOUT_TYPES
        and len(previous.get("cards") or []) >= 5
    )
    if not lane_lost:
        return False
    teammate = _teammate_of(state, player_id)
    if (previous.get("player_id") == teammate
            and 0 < len(state["players"].get(teammate, {}).get("hand", [])) <= 6):
        # A short partner just spent a structured control play. With another
        # bomb in reserve, protect that finish window before the enemy runs.
        return True
    return bool(
        _is_last_defender_against_enemy(state, player_id)
        and len(state["players"][leader]["hand"]) <= 12
    )


def _must_contest_structured_enemy_runout(state: Dict, player_id: str) -> bool:
    """Stop a repeated multi-card run before the ordinary short-hand gates fire."""
    current_trick = state.get("current_trick")
    if not current_trick:
        return False
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return False
    combo = current_trick.get("combo") or {}
    if combo.get("type") not in STRUCTURED_RUNOUT_TYPES:
        return False
    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if 4 <= leader_left <= 6 and _retained_bomb_finish_profile(
        state, player_id, leader
    )["bomb_probability"] >= 0.5:
        return False
    runout_pressure = _structured_enemy_runout_pressure(state, leader, combo)
    if leader_left <= 8 and runout_pressure >= 9.0:
        return True
    if leader_left > 12 or runout_pressure < 4.0:
        return False
    if _has_natural_same_type_response(state, player_id, combo.get("type") or "", []):
        return False
    return _has_layered_bomb_response(state, player_id)


def _target_single_value_distribution(state: Dict, observer: str, target: str) -> List[Tuple[int, float]]:
    hand = state["players"].get(target, {}).get("hand", [])
    if len(hand) != 1 or state["players"][target].get("finished"):
        return []
    if target == observer or state.get("_ai_sampled_world"):
        return [(_single_order_value(hand[0], state["level_rank"]), 1.0)]
    available, locked = _teammate_public_response_pool(state, observer, target)
    possible = locked or available
    counts = {}
    for card in possible:
        value = _single_order_value(card, state["level_rank"])
        counts[value] = counts.get(value, 0) + 1
    return [(value, count / len(possible)) for value, count in sorted(counts.items())]


def _lead_short_next_opponent_penalty(state: Dict, player_id: str, cards: List[int]) -> float:
    if not cards or state.get("current_trick"):
        return 0.0

    next_pid = _next_active_after(state, player_id)
    if not next_pid or _team_of(state, next_pid) == _team_of(state, player_id):
        return 0.0

    next_left = len(state["players"][next_pid]["hand"])
    if next_left > 2:
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") != "single":
        return 0.0

    rank_value = combo.get("rank_value", 0)
    if next_left <= 1 and rank_value >= TOP_SINGLE_VALUE_MIN:
        return 5.5
    if rank_value >= TOP_SINGLE_VALUE_MIN:
        return 0.0

    pressure = max(0.0, float(CONTROL_SINGLE_VALUE_MIN) - float(rank_value))
    penalty = pressure * (1.45 if next_left <= 1 else 0.75)
    penalty += 6.0 if next_left <= 1 else 2.5

    if rank_value >= HIGH_CONTROL_SINGLE_VALUE_MIN:
        penalty *= 0.12
    elif rank_value >= CONTROL_SINGLE_VALUE_MIN:
        penalty *= 0.42
    elif rank_value >= LOW_SINGLE_VALUE_MAX:
        penalty *= 0.7

    remaining = max(0, len(hand) - len(cards))
    if remaining <= 4:
        penalty *= 0.65
    if remaining <= 2:
        penalty *= 0.7
    if next_left == 1:
        reply_probability = sum(probability for value, probability in
                                _target_single_value_distribution(state, player_id, next_pid)
                                if value > rank_value)
        losing_penalty = 24.0 + (4.0 if remaining >= 5 else 0.0)
        losing_penalty += 2.5 if rank_value < CONTROL_SINGLE_VALUE_MIN else (
            1.0 if rank_value < PREMIUM_SINGLE_VALUE_MIN else 0.0)
        penalty += reply_probability * (losing_penalty - penalty)
    return max(0.0, penalty)


def _lead_short_escape_window_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick") or not cards:
        return 0.0

    combo_type = combo.get("type") or ""
    if combo_type in BOMB_TYPES:
        return 0.0

    target_size = len(cards)
    if target_size <= 0:
        return 0.0

    config = state.get("config", {})
    level_rank = state["level_rank"]
    penalty = 0.0
    for pid in state.get("turn_order", []):
        if _team_of(state, pid) == _team_of(state, player_id):
            continue
        pdata = state["players"].get(pid, {})
        if pdata.get("finished"):
            continue
        hand = pdata.get("hand", [])
        if len(hand) != target_size:
            continue

        base = 20.0
        if target_size == 1:
            base = 24.0
        elif target_size == 2:
            base = 21.0
        elif target_size >= 5:
            base = 18.0

        if state.get("_ai_sampled_world"):
            reply_probability = float(_can_play_all(hand, level_rank, config, combo))
        elif target_size == 1:
            reply_probability = sum(probability for value, probability in
                                    _target_single_value_distribution(state, player_id, pid)
                                    if value > combo.get("rank_value", 0))
        else:
            reply_probability = _public_reply_belief(state, player_id, pid, combo)["same_type"]
        fallback = 0.82 if target_size == 1 else 0.28
        certainty = fallback + (1.0 - fallback) * reply_probability

        if combo_type == "single":
            rank_value = combo.get("rank_value", 0)
            if rank_value >= TOP_SINGLE_VALUE_MIN:
                base *= 0.18
            elif rank_value >= PREMIUM_SINGLE_VALUE_MIN:
                base *= 0.34
            elif rank_value >= HIGH_CONTROL_SINGLE_VALUE_MIN:
                base *= 0.55
        elif combo_type in ("pair", "three"):
            rank_value = combo.get("rank_value", 0)
            if rank_value >= PREMIUM_SINGLE_VALUE_MIN:
                base *= 0.3
            elif rank_value >= HIGH_CONTROL_SINGLE_VALUE_MIN:
                base *= 0.52
        else:
            combo_value = _combo_numeric_value(combo)
            if combo_value >= 13:
                base *= 0.42
            elif combo_value >= 11:
                base *= 0.65

        penalty = max(penalty, base * certainty)
    return penalty


def _lead_short_enemy_lock_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    """Reward a grouped lead that locks out a short enemy while retaining control."""
    if state.get("current_trick") or not cards or combo.get("type") in BOMB_TYPES:
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if _cards_use_special_material(play_cards, state["level_rank"]):
        return 0.0

    next_pid = _next_active_after(state, player_id)
    teammate = _teammate_of(state, player_id)
    if (
        next_pid
        and teammate
        and _team_of(state, next_pid) != _team_of(state, player_id)
        and _next_active_after(state, next_pid) == teammate
    ):
        next_left = len(state["players"].get(next_pid, {}).get("hand", []))
        if 0 < next_left <= 2 and len(cards) > next_left:
            remaining = _remove_cards(hand, cards)
            if _find_bomb_candidates(remaining, state["level_rank"]):
                bonus = 7.0
                bonus += 2.5 if next_left == 1 else 1.0
                if _can_play_all(
                    remaining,
                    state["level_rank"],
                    state.get("config", {}),
                    None,
                ):
                    bonus += 2.0
                if state.get("_ai_sampled_world"):
                    teammate_max = _max_combo_value_for_hand(
                        state["players"].get(teammate, {}).get("hand", []),
                        state["level_rank"], combo.get("type") or "", state.get("config", {}),
                    )
                    reply_probability = float(teammate_max is not None and teammate_max > _combo_numeric_value(combo))
                else:
                    reply_probability = _public_reply_belief(state, player_id, teammate, combo)["same_type"]
                bonus += 2.0 * reply_probability
                return min(13.5, bonus)

    if combo.get("type") != "pair":
        return 0.0
    if combo.get("rank_value", 0) < PREMIUM_SINGLE_VALUE_MIN:
        return 0.0

    opponents = [
        pid
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, player_id)
    ]
    active_opponents = [
        pid for pid in opponents if not state["players"][pid].get("finished")
    ]
    if len(active_opponents) != 1:
        return 0.0
    opponent_left = len(state["players"][active_opponents[0]].get("hand", []))
    if opponent_left <= 0 or opponent_left > 7:
        return 0.0
    if not any(state["players"][pid].get("finished") for pid in opponents):
        return 0.0

    remaining = _remove_cards(hand, cards)
    if not _find_bomb_candidates(remaining, state["level_rank"]):
        return 0.0

    return 13.0 + max(0.0, 7 - opponent_left) * 0.8


def _single_lead_finish_window_penalty(state: Dict, bot_id: str) -> float:
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0

    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) != _team_of(state, bot_id):
        return 0.0

    combo = current_trick.get("combo") or {}
    if combo.get("type") != "single":
        return 0.0

    next_pid = _next_active_after(state, leader)
    if not next_pid or _team_of(state, next_pid) == _team_of(state, bot_id):
        return 0.0

    next_hand = state["players"].get(next_pid, {}).get("hand", [])
    next_left = len(next_hand)
    if next_left > 1:
        return 0.0

    reply_probability = sum(probability for value, probability in
                            _target_single_value_distribution(state, bot_id, next_pid)
                            if value > combo.get("rank_value", 0))

    bot_remaining = len(state["players"].get(bot_id, {}).get("hand", []))
    penalty = 20.0
    if not state.get("finish_order"):
        penalty += 6.0
    if bot_remaining >= 5:
        penalty += 3.0
    return penalty * reply_probability


def _active_lead_escape_window_penalty(state: Dict, bot_id: str) -> float:
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0

    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) != _team_of(state, bot_id):
        return 0.0

    combo = current_trick.get("combo") or {}
    combo_type = combo.get("type") or ""
    if combo_type in BOMB_TYPES:
        return 0.0

    next_pid = _next_active_after(state, leader)
    if not next_pid or _team_of(state, next_pid) == _team_of(state, bot_id):
        return 0.0

    next_hand = state["players"].get(next_pid, {}).get("hand", [])
    next_left = len(next_hand)
    if next_left <= 0:
        return 0.0

    level_rank = state["level_rank"]
    config = state.get("config", {})
    if combo_type == "single" and next_left == 1:
        baseline = 8.0
        rank_value = combo.get("rank_value", 0)
        if rank_value >= TOP_SINGLE_VALUE_MIN:
            baseline = 5.5
        elif rank_value >= PREMIUM_SINGLE_VALUE_MIN:
            baseline = 7.0
        for next_max, probability in _target_single_value_distribution(state, bot_id, next_pid):
            if next_max > rank_value:
                baseline += probability * min(10.0, 2.4 + (next_max - rank_value) * 0.22)
            else:
                baseline -= probability * min(2.0, max(0.0, rank_value - next_max) * 0.08)
        if leader == bot_id:
            baseline += 2.0
        return max(0.0, baseline)

    closeout_probability = 0.0
    if next_left == len(current_trick.get("cards") or []):
        closeout_probability = (float(_can_play_all(next_hand, level_rank, config, combo))
                                if state.get("_ai_sampled_world")
                                else _public_reply_belief(state, bot_id, next_pid, combo)["same_type"])

    if closeout_probability <= 0.0:
        return 0.0

    penalty = {
        "single": 30.0,
        "pair": 24.0,
        "three": 22.0,
        "full_house": 20.0,
        "straight": 18.0,
        "three_pairs": 18.0,
        "steel_plate": 18.0,
    }.get(combo_type, 16.0)

    bot_remaining = len(state["players"].get(bot_id, {}).get("hand", []))
    if bot_remaining >= 5:
        penalty += 4.0
    elif bot_remaining >= 3:
        penalty += 2.0
    if leader == bot_id:
        penalty += 4.0
    if combo_type == "single":
        rank_value = combo.get("rank_value", 0)
        if rank_value < CONTROL_SINGLE_VALUE_MIN:
            penalty += 3.0
        elif rank_value < PREMIUM_SINGLE_VALUE_MIN:
            penalty += 1.5
    return penalty * closeout_probability


def _opponent_finish_pressure_penalty(state: Dict, bot_id: str) -> float:
    team = _team_of(state, bot_id)
    teammate = _teammate_of(state, bot_id)
    own_finish_ranks = [
        state["players"][pid].get("finish_rank")
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) == team and state["players"][pid].get("finished")
    ]
    opp_finish_ranks = [
        state["players"][pid].get("finish_rank")
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != team and state["players"][pid].get("finished")
    ]
    own_finish_ranks = [rank for rank in own_finish_ranks if rank]
    opp_finish_ranks = [rank for rank in opp_finish_ranks if rank]
    if not opp_finish_ranks:
        return 0.0

    penalty = 0.0
    bot_remaining = len(state["players"].get(bot_id, {}).get("hand", []))
    teammate_remaining = 0
    if teammate and not state["players"][teammate]["finished"]:
        teammate_remaining = len(state["players"][teammate]["hand"])

    if 1 in opp_finish_ranks and 1 not in own_finish_ranks:
        penalty += 18.0 + min(12.0, bot_remaining * 1.15 + teammate_remaining * 0.45)
    if 2 in opp_finish_ranks and not any(rank in (1, 2) for rank in own_finish_ranks):
        penalty += 14.0
    if len(opp_finish_ranks) >= 2:
        penalty += 80.0
    return penalty


def _opponent_one_card_closeout_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0

    leader = _active_enemy_leader(state, player_id)
    if leader is None:
        return 0.0

    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if leader_left > 1:
        return 0.0

    current_combo = current_trick.get("combo") or {}
    if not current_combo:
        return 0.0

    level_rank = state["level_rank"]
    config = state.get("config", {})
    if not _compare_combos(current_combo, combo, level_rank, config):
        return 0.0

    bonus = 18.0
    if current_combo.get("type") == "single" and combo.get("type") == "single":
        margin = combo.get("rank_value", 0) - current_combo.get("rank_value", 0)
        if margin <= 3:
            bonus += 4.0
        elif margin <= 10:
            bonus += 2.0
    if combo.get("type") in BOMB_TYPES:
        bonus -= 3.5 + _bomb_tier(combo) * 0.6
    if len(cards) >= 2:
        bonus += 1.5
    return max(8.0, bonus)


def _next_opponent_closeout_response(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> Dict[str, float]:
    """Price the unblocked part like a pass, and credit only the risk removed."""
    current_trick = state.get("current_trick")
    if not current_trick or not cards:
        return {}

    pressure = _next_opponent_closeout_pressure(state, player_id)
    if pressure <= 0.0:
        return {}

    current_combo = current_trick.get("combo") or {}
    level_rank = state["level_rank"]
    config = state.get("config", {})
    if not _compare_combos(current_combo, combo, level_rank, config):
        return {}

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if len(play_cards) != len(cards):
        return {}

    combo_type = combo.get("type") or ""
    current_type = current_combo.get("type") or ""
    if combo_type == current_type:
        chosen_value = _combo_numeric_value(combo)
        current_value = _combo_numeric_value(current_combo)
        margin = max(0.0, float(chosen_value - current_value))
        bonus = pressure * 0.55 + min(10.0, margin * 0.9)
        if combo_type == "single" and chosen_value >= 58:
            bonus += 4.0
        if combo_type == "single" and chosen_value >= 70:
            bonus += 1.8
    elif combo_type in BOMB_TYPES:
        bonus = pressure * 0.38 - _bomb_tier(combo) * 0.8
    else:
        return {}

    if _cards_use_special_material(play_cards, level_rank):
        bonus -= 2.5
    components = {}
    if (current_type in ("single", "pair") and combo_type == current_type and len(cards) < len(hand)
            and not getattr(_CORE_LOCAL, "legacy_heuristics", False)):
        next_pid = _next_active_after(state, player_id)
        before = _public_short_finish_risk(state, player_id, next_pid, current_combo)
        after = _public_short_finish_risk(state, player_id, next_pid, combo)
        if after > 0.0:
            remaining = after / before
            components["remaining_closeout_risk"] = -pressure * remaining
            bonus *= 1.0 - remaining
    if bonus > 0.001:
        components["block_next_closeout"] = bonus
    return components


def _teammate_lead_strength(state: Dict, player_id: str) -> float:
    teammate = _teammate_lead_context(state, player_id)
    if not teammate:
        return 0.0
    current_combo = (state.get("current_trick") or {}).get("combo") or {}
    combo_type = current_combo.get("type")
    value = _combo_numeric_value(current_combo)
    level_rank = state["level_rank"]
    if combo_type in BOMB_TYPES:
        return 18.0 + _bomb_tier(current_combo) * 2.0
    if combo_type == "single":
        if value >= TOP_SINGLE_VALUE_MIN:
            return 16.0
        if value >= PREMIUM_SINGLE_VALUE_MIN:
            return 13.0
        if value >= _point_order_value(14, level_rank):
            return 9.0
        return 0.0
    if combo_type in ("pair", "three", "full_house"):
        if value >= _point_order_value(13, level_rank):
            return 11.0 + max(0.0, value - _point_order_value(13, level_rank)) * 2.0
        if value >= _point_order_value(12, level_rank):
            return 6.0
        return 0.0
    if combo_type in ("straight", "three_pairs", "steel_plate"):
        if value >= 13:
            return 10.0
        if value >= 12:
            return 5.0
    return 0.0


def _breaks_bomb_shape(hand: List[Dict], cards: List[int], level_rank: int) -> bool:
    if not cards:
        return False
    selected = set(cards)
    total_by_rank: Dict[int, int] = {}
    used_by_rank: Dict[int, int] = {}
    for card in hand:
        if card.get("joker") in ("big", "small"):
            continue
        if card.get("suit") == "hearts" and card.get("rank") == level_rank:
            continue
        rank = card.get("rank")
        if rank is None:
            continue
        total_by_rank[rank] = total_by_rank.get(rank, 0) + 1
        if card["id"] in selected:
            used_by_rank[rank] = used_by_rank.get(rank, 0) + 1
    for rank, total in total_by_rank.items():
        used = used_by_rank.get(rank, 0)
        if total >= 4 and 0 < used < total:
            return True
    return False


def _teammate_overtrick_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
    remaining_count: int,
) -> float:
    teammate = _teammate_lead_context(state, player_id)
    if not teammate:
        return 0.0
    hand = state["players"][player_id]["hand"]
    hand_count = len(hand)
    if remaining_count == 0 or len(cards) == hand_count:
        return 0.0
    teammate_left = len(state["players"][teammate]["hand"])
    current_combo = (state.get("current_trick") or {}).get("combo", {})
    penalty = _teammate_protect_bonus(state, player_id) * 0.6
    lead_strength = _teammate_lead_strength(state, player_id)
    penalty += lead_strength * 0.75
    if combo["type"] not in BOMB_TYPES and _breaks_bomb_shape(hand, cards, state["level_rank"]):
        penalty += 18.0 if lead_strength >= 8.0 else 10.0
    if combo["type"] in BOMB_TYPES:
        penalty += 8.0 + _bomb_tier(combo) * 2.5
        if current_combo.get("type") not in BOMB_TYPES:
            penalty += 4.0
    response_cost = _response_material_cost(state, player_id, cards, combo)
    if response_cost > 0:
        penalty += response_cost * (0.65 if lead_strength >= 8.0 else 0.42)
    if combo.get("type") == current_combo.get("type"):
        margin = max(0.0, _combo_numeric_value(combo) - _combo_numeric_value(current_combo))
        if lead_strength >= 8.0:
            penalty += max(0.0, 2.8 - margin * 1.4)
        if combo.get("type") in ("straight", "three_pairs", "steel_plate"):
            round_entries = state.get("round_memories") or []
            round_entry = round_entries[-1] if round_entries else None
            public_actions = 0
            if round_entry:
                for trick in round_entry.get("tricks", []) or []:
                    for action in trick.get("actions", []) or []:
                        if action.get("type") in ("play", "pass"):
                            public_actions += 1
            seen_count = len(state.get("seen_cards", []) or []) + len((state.get("current_trick") or {}).get("cards") or [])
            visibility = min(1.0, 0.18 + seen_count * 0.028 + public_actions * 0.06)
            if visibility < 0.58:
                penalty += 8.0 + max(0.0, 0.58 - visibility) * 12.0
    if (
        combo.get("type") in ("pair", "three", "full_house")
        and _combo_numeric_value(combo) >= _point_order_value(14, state["level_rank"])
        and lead_strength >= 8.0
    ):
        penalty += 3.0
    if teammate_left <= 2:
        penalty -= 7.0
    elif teammate_left <= 4:
        penalty -= 4.0
    if remaining_count <= 2:
        penalty -= 6.0
    safety = _teammate_safe_overtake_profile(state, player_id, cards, combo)
    if safety.get("qualified"):
        penalty *= max(0.08, 1.0 - safety.get("relief_scale", 0.0))
    return max(0.0, penalty)


def _teammate_safe_overtake_profile(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> Dict[str, float]:
    teammate = _teammate_lead_context(state, player_id)
    current_trick = state.get("current_trick")
    if not teammate or not current_trick or not cards:
        return {"qualified": 0.0, "bonus": 0.0, "relief_scale": 0.0}

    current_combo = current_trick.get("combo") or {}
    combo_type = combo.get("type") or ""
    if combo_type != current_combo.get("type"):
        return {"qualified": 0.0, "bonus": 0.0, "relief_scale": 0.0}
    if combo_type not in ("straight", "three_pairs", "steel_plate"):
        return {"qualified": 0.0, "bonus": 0.0, "relief_scale": 0.0}

    hand = state["players"].get(player_id, {}).get("hand", [])
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards or _cards_use_special_material(play_cards, state["level_rank"]):
        return {"qualified": 0.0, "bonus": 0.0, "relief_scale": 0.0}

    remaining = _remove_cards(hand, cards)
    if len(cards) < 5 or not remaining:
        return {"qualified": 0.0, "bonus": 0.0, "relief_scale": 0.0}

    round_entries = state.get("round_memories") or []
    round_entry = round_entries[-1] if round_entries else None
    public_actions = 0
    if round_entry:
        for trick in round_entry.get("tricks", []) or []:
            for action in trick.get("actions", []) or []:
                if action.get("type") in ("play", "pass"):
                    public_actions += 1

    seen_count = len(state.get("seen_cards", []) or []) + len(current_trick.get("cards") or [])
    visibility = min(1.0, 0.18 + seen_count * 0.028 + public_actions * 0.06)
    if visibility < 0.58:
        return {"qualified": 0.0, "bonus": 0.0, "relief_scale": 0.0}

    unknown_cards = _lead_unknown_pool_cards(state, player_id)
    unknown_total, rank_counts, wild_count, joker_counts = _lead_unknown_pool_profile(state, player_id)
    active_opponents = [
        pid
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    if not active_opponents:
        return {"qualified": 0.0, "bonus": 0.0, "relief_scale": 0.0}

    reply_probs = []
    for opp in active_opponents:
        same_type_prob = _opponent_same_type_reply_probability(
            state,
            opp,
            combo,
            unknown_total,
            rank_counts,
            wild_count,
            unknown_cards,
        )
        bomb_prob = _opponent_bomb_reply_probability(
            state,
            opp,
            combo,
            unknown_total,
            rank_counts,
            joker_counts,
            unknown_cards,
        )
        reply_probs.append(min(1.0, same_type_prob + bomb_prob * 0.55))
    reply_risk = _aggregate_event_probability(reply_probs)
    if reply_risk > 0.11:
        return {"qualified": 0.0, "bonus": 0.0, "relief_scale": 0.0}

    before_turns = _estimated_turns_to_finish(hand, state["level_rank"])
    after_turns = _estimated_turns_to_finish(remaining, state["level_rank"]) if remaining else 0.0
    projected_turn_gain = before_turns - (after_turns + 1.0 if remaining else 0.0)

    bonus = 26.0
    bonus += len(cards) * 3.0
    bonus += min(9.0, max(0.0, projected_turn_gain) * 4.5)
    if combo.get("high_value", 0) >= 14:
        bonus += 4.0
    elif combo.get("high_value", 0) >= 13:
        bonus += 2.5
    bonus *= max(0.45, 1.0 - reply_risk * 2.2)
    relief_scale = min(0.92, 0.55 + visibility * 0.28 + max(0.0, 0.12 - reply_risk) * 1.5)
    return {"qualified": 1.0, "bonus": bonus, "relief_scale": relief_scale}


def _multi_bomb_takeover_profile(state: Dict, player_id: str) -> Dict:
    """Spend the smallest of three natural bombs to release ordinary groups.

    A high rank is not a scarce last control when two independent bombs can
    remain. Verify a physical allocation of both reserves and the follow-up;
    overlapping wildcards or subsets of one large bomb are not extra control.
    """
    current = state.get("current_trick") or {}
    leader = current.get("player_id")
    if not leader or _active_enemy_leader(state, player_id) is None:
        return {}
    hand = state["players"].get(player_id, {}).get("hand", [])
    if len(hand) < 17:
        return {}
    if any(
        not state["players"][pid].get("finished")
        and _team_of(state, pid) != _team_of(state, player_id)
        and len(state["players"][pid].get("hand", [])) <= 6
        for pid in state.get("turn_order", [])
    ):
        # Short-hand defense has separate closeout and retained-bomb policies.
        # Ordinary follow-up groups alone do not establish a safe route there.
        return {}
    current_combo = current.get("combo") or {}
    current_type = current_combo.get("type")
    level_rank = state["level_rank"]
    if current_type == "single" and current_combo.get("rank_value", 0) < CONTROL_SINGLE_VALUE_MIN:
        return {}
    if current_type in ("pair", "three") and current_combo.get("rank_value", 0) < _point_order_value(13, level_rank):
        return {}
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("multi_bomb_takeovers", {})
    cache_key = _heuristic_score_cache_key(state, player_id, 0)
    if cache_key in cache:
        return dict(cache[cache_key])
    cache[cache_key] = {}
    if (_teammate_can_retake_current_lane(state, player_id)
            or _safe_teammate_control_wait_probability(state, player_id) >= 0.25):
        return {}
    minimal = _minimal_bomb_response(hand, level_rank, current_combo, state.get("config", {}))
    if not minimal:
        return {}
    hand_map = _map_hand_by_id(hand)
    # A wildcard is shared with ordinary routes; creating another soft bomb
    # does not make it redundant control that can fund this early takeover.
    if any(_is_wild(hand_map[cid], level_rank) for cid in minimal):
        return {}
    remaining = _remove_cards(hand, minimal)
    followup_size = 0
    checked_tails = set()
    for first in _find_bomb_candidates(remaining, level_rank):
        if any(_is_wild(hand_map[cid], level_rank) for cid in first["cards"]):
            continue
        after_first = _remove_cards(remaining, first["cards"])
        for second in _find_bomb_candidates(after_first, level_rank):
            if any(_is_wild(hand_map[cid], level_rank) for cid in second["cards"]):
                continue
            tail = _remove_cards(after_first, second["cards"])
            tail_key = tuple(sorted(card["id"] for card in tail))
            if tail_key in checked_tails:
                continue
            checked_tails.add(tail_key)
            for option, combo, _score in _decomposition_candidates(tail, level_rank):
                if combo.get("type") in STRUCTURED_RUNOUT_TYPES:
                    followup_size = max(followup_size, len(option))
            if followup_size >= 5:
                break
        if followup_size >= 5:
            break
    if followup_size < 5:
        return {}

    # Natural, inexpensive coverage has priority over spending any bomb.
    for option in _list_hint_options(state, player_id):
        play_cards = [hand_map[cid] for cid in option]
        combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
        if (combo and combo.get("type") not in BOMB_TYPES
                and not _cards_use_special_material(play_cards, level_rank)
                and _response_material_cost(state, player_id, option, combo) <= 3.2
                and _group_fragment_penalty(hand, option, level_rank, combo) <= 1.2
                and _control_group_break_penalty(hand, option, level_rank) <= 1.0):
            return {}
    result = {"cards": tuple(sorted(minimal)),
              "tempo": 10.0 + min(4.0, followup_size * 0.6)}
    cache[cache_key] = result
    return dict(result)


def _high_single_bomb_profile(state: Dict, player_id: str) -> Optional[Dict]:
    current_trick = state.get("current_trick")
    if not current_trick:
        return None
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single" or current_combo.get("rank_value", 0) < TOP_SINGLE_VALUE_MIN:
        return None
    hand = state["players"][player_id]["hand"]
    minimal = _minimal_bomb_response(hand, state["level_rank"], current_combo, state.get("config", {}))
    if not minimal:
        return None
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in minimal if cid in hand_map]
    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") not in BOMB_TYPES:
        return None
    low_bomb_anchor = _point_order_value(3, state["level_rank"])
    if combo.get("type") == "bomb":
        rank_pressure = max(0.0, combo.get("rank_value", low_bomb_anchor) - low_bomb_anchor)
    else:
        rank_pressure = 6.0 + _bomb_tier(combo) * 1.5
    return {
        "cards": minimal,
        "combo": combo,
        "rank_pressure": rank_pressure,
    }


def _critical_pair_three_bomb_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or not cards:
        return 0.0
    leader = _active_enemy_leader(state, player_id)
    if leader is None:
        return 0.0
    current_combo = current_trick.get("combo") or {}
    combo_type = current_combo.get("type")
    if combo_type not in ("pair", "three") or current_combo.get("rank_value", 0) < PREMIUM_SINGLE_VALUE_MIN:
        return 0.0

    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if leader_left > 10:
        return 0.0

    hand = state["players"][player_id]["hand"]
    if combo is None:
        hand_map = _map_hand_by_id(hand)
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") not in BOMB_TYPES:
        return 0.0

    minimal = _minimal_bomb_response(hand, state["level_rank"], current_combo, state.get("config", {}))
    if minimal is None or tuple(sorted(minimal)) != tuple(sorted(cards)):
        return 0.0

    low_bomb_anchor = _point_order_value(3, state["level_rank"])
    if combo.get("type") == "bomb":
        rank_pressure = max(0.0, combo.get("rank_value", low_bomb_anchor) - low_bomb_anchor)
    else:
        rank_pressure = 6.0 + _bomb_tier(combo) * 1.8

    bonus = 12.0 + max(0.0, 10 - leader_left) * 1.35
    if combo_type == "pair":
        bonus += 3.0
    else:
        bonus += 4.0
    if leader_left <= 6:
        bonus += 3.0
    return max(0.0, bonus - rank_pressure * 0.95)


def _lead_low_single_escape_bonus(hand: List[Dict], cards: List[int], level_rank: int) -> float:
    """Reward shedding a genuine orphan without making the hand harder to finish.

    This is intentionally based on the shape transition rather than a fixed
    endgame hand size.  A low singleton is useful to lead when removing it
    preserves the existing groups and does not increase the projected number
    of turns.  Hand pressure, grouped-card density, and remaining control then
    scale the preference instead of acting as brittle on/off requirements.
    """
    if len(cards) != 1:
        return 0.0
    hand_map = _map_hand_by_id(hand)
    card = hand_map.get(cards[0])
    if not card or _is_joker(card) or _is_wild(card, level_rank):
        return 0.0
    rank = card.get("rank")
    if rank is None:
        return 0.0
    before_count = _rank_count_map(hand, level_rank).get(rank, 0)
    if before_count != 1:
        return 0.0
    value = _single_order_value(card, level_rank)
    if value >= LOW_SINGLE_VALUE_MAX:
        return 0.0

    remaining = _remove_cards(hand, cards)
    if not remaining:
        return 0.0

    before = _hand_decomposition_summary(hand, level_rank)
    after = _hand_decomposition_summary(remaining, level_rank)
    projected_turns = after.get("turns", float(len(remaining))) + 1.0
    if projected_turns > before.get("turns", float(len(hand))) + 0.01:
        return 0.0
    if after.get("group_turns", 0.0) + 0.01 < before.get("group_turns", 0.0):
        return 0.0
    if after.get("grouped_cards", 0.0) + 0.01 < before.get("grouped_cards", 0.0):
        return 0.0
    if after.get("bomb_turns", 0.0) + 0.01 < before.get("bomb_turns", 0.0):
        return 0.0

    low_single_relief = before.get("low_singles", 0.0) - after.get("low_singles", 0.0)
    if low_single_relief < 0.5:
        return 0.0

    # The same structural improvement matters more as the hand gets shorter.
    # Use a smooth pressure curve so this does not turn into another hand-size
    # rule: the preference fades naturally in deep hands and becomes material
    # around the middle-to-late transition.
    hand_pressure = 1.0 / (1.0 + math.exp((float(len(hand)) - 14.5) * 1.1))
    grouped_density = after.get("grouped_cards", 0.0) / max(1.0, float(len(remaining)))
    grouped_density = max(0.0, min(1.0, grouped_density))
    control_scale = max(0.0, min(1.0, _control_card_score(remaining, level_rank) / 3.0))
    confidence = min(1.0, 0.55 + grouped_density * 0.30 + control_scale * 0.15)

    rank_urgency = 3.0 + (LOW_SINGLE_VALUE_MAX - value) * 0.55
    bonus = rank_urgency * confidence
    bonus += min(1.2, low_single_relief * 0.8)
    bonus += min(0.9, after.get("group_turns", 0.0) * 0.3)
    bonus += control_scale * 0.8
    turn_gain = before.get("turns", float(len(hand))) - projected_turns
    if turn_gain > 0.0:
        bonus += min(1.0, turn_gain * 0.6)
    return min(9.0, bonus * hand_pressure)


def _lead_low_single_escape_context_scale(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    """Let immediate closeout danger override long-term shape cleanup."""
    tactical_pressure = _lead_short_next_opponent_penalty(state, player_id, cards)
    tactical_pressure += _lead_short_escape_window_penalty(state, player_id, cards, combo)
    return max(0.0, min(1.0, 1.0 - tactical_pressure / 18.0))


def _lead_single_control_stock_scale(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    """Avoid repeatedly treating one bomb as unlimited cover for weak singles."""
    if state.get("current_trick") or combo.get("type") != "single" or len(cards) != 1:
        return 1.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 14:
        return 1.0
    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    card = hand_map.get(cards[0])
    if not card or _is_joker(card) or _is_wild(card, level_rank):
        return 1.0
    if _rank_count_map(hand, level_rank).get(card.get("rank"), 0) != 1:
        return 1.0
    if combo.get("rank_value", 0) > _point_order_value(10, level_rank):
        return 1.0

    before = _hand_decomposition_summary(hand, level_rank)
    if before.get("bomb_turns", 0.0) >= 1.5:
        return 1.0
    if before.get("group_turns", 0.0) < 3.0:
        return 1.0
    if before.get("grouped_cards", 0.0) < max(8.0, float(len(hand) - 3)):
        return 1.0
    return 0.12


def _lead_control_probe_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0
    if (combo.get("type") or "") != "single" or len(cards) != 1:
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 14:
        return 0.0

    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    card = hand_map.get(cards[0])
    if not card or _is_joker(card) or _is_wild(card, level_rank):
        return 0.0
    if _rank_count_map(hand, level_rank).get(card.get("rank"), 0) != 1:
        return 0.0

    value = combo.get("rank_value", 0)
    if value > _point_order_value(10, level_rank):
        return 0.0

    before = _hand_decomposition_summary(hand, level_rank)
    if before.get("bomb_turns", 0.0) < 1.0:
        return 0.0

    remaining = _remove_cards(hand, cards)
    if not remaining:
        return 0.0

    after = _hand_decomposition_summary(remaining, level_rank)
    single_values = sorted((_single_order_value(other, level_rank) for other in remaining), reverse=True)
    best_single = single_values[0] if single_values else 0
    if best_single < HIGH_CONTROL_SINGLE_VALUE_MIN and after.get("bomb_turns", 0.0) < 1.5:
        return 0.0

    active_opponents = [
        pid
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    if active_opponents:
        min_opp = min(len(state["players"][pid]["hand"]) for pid in active_opponents)
        if min_opp <= 3:
            return 0.0

    bonus = 4.8
    bonus += min(2.8, before.get("bomb_turns", 0.0) * 1.1)
    bonus += min(2.2, after.get("bomb_turns", 0.0) * 0.9)
    if best_single >= PREMIUM_SINGLE_VALUE_MIN:
        bonus += min(2.6, max(0.0, best_single - PREMIUM_SINGLE_VALUE_MIN) * 0.12)
    elif best_single >= HIGH_CONTROL_SINGLE_VALUE_MIN:
        bonus += 1.4
    if len(single_values) >= 2 and single_values[1] >= HIGH_CONTROL_SINGLE_VALUE_MIN:
        bonus += 1.2
    return bonus * _lead_single_control_stock_scale(
        state,
        player_id,
        cards,
        combo,
    )


def _lead_low_single_trap_penalty(hand: List[Dict], cards: List[int], level_rank: int) -> float:
    if len(hand) > 6:
        return 0.0
    remaining = _remove_cards(hand, cards)
    if not remaining:
        return 0.0

    counts = _rank_count_map(remaining, level_rank)
    low_single_burden = 0.0
    control_singles = 0
    strong_pairs = 0
    special_cover = 0

    for rank, count in counts.items():
        value = _point_order_value(rank, level_rank)
        if count == 1 and value < LOW_SINGLE_VALUE_MAX:
            low_single_burden += 3.0 + (LOW_SINGLE_VALUE_MAX - value) * 0.55
        elif count == 1 and value >= CONTROL_SINGLE_VALUE_MIN:
            control_singles += 1
        elif count >= 2 and value >= CONTROL_SINGLE_VALUE_MIN:
            strong_pairs += 1

    if low_single_burden <= 0.001:
        return 0.0

    for card in remaining:
        if _is_joker(card) or _is_wild(card, level_rank):
            special_cover += 1

    if len(remaining) <= 3:
        low_single_burden *= 1.85
    elif len(remaining) <= 4:
        low_single_burden *= 1.6
    else:
        low_single_burden *= 1.25

    cover = control_singles * 2.5 + strong_pairs * 0.9 + special_cover * 2.2
    return max(0.0, low_single_burden - cover)


def _lead_structure_overreach_penalty(
    hand: List[Dict],
    cards: List[int],
    combo: Dict,
    level_rank: int,
) -> float:
    combo_type = combo.get("type")
    if combo_type not in ("straight", "full_house", "three_pairs", "steel_plate"):
        return 0.0

    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards:
        return 0.0

    premium_threshold = _point_order_value(12, level_rank)
    premium_count = sum(
        1
        for card in play_cards
        if not _is_joker(card)
        and not _is_wild(card, level_rank)
        and _single_order_value(card, level_rank) >= premium_threshold
    )
    penalty = 0.0
    if combo.get("uses_wild"):
        if combo_type == "straight":
            penalty += 11.0 if len(hand) >= 14 else 6.0
        else:
            penalty += 4.0
    if combo_type == "straight":
        penalty += max(0, premium_count - 1) * 3.0
        high_value = combo.get("high_value", 0)
        if high_value >= 13:
            penalty += 8.0
        elif high_value >= 12:
            penalty += 3.0
        elif high_value >= 11:
            penalty += 3.5
    else:
        penalty += max(0, premium_count - 2) * 1.6
    return penalty


def _lead_same_type_options(
    hand: List[Dict],
    level_rank: int,
    combo_type: str,
    threshold: int,
) -> List[List[int]]:
    if combo_type == "single":
        return _list_single_options(hand, level_rank, threshold)
    if combo_type == "pair":
        return _list_rank_group_options(hand, level_rank, threshold, 2)
    if combo_type == "three":
        return _list_rank_group_options(hand, level_rank, threshold, 3)
    if combo_type == "full_house":
        return _list_full_house_options(hand, level_rank, threshold)
    if combo_type == "straight":
        return _list_straight_options(hand, level_rank, threshold)
    if combo_type == "three_pairs":
        return _list_three_pairs_options(hand, level_rank, threshold)
    if combo_type == "steel_plate":
        return _list_steel_plate_options(hand, level_rank, threshold)
    return []


def _lead_trip_promotion_bomb_conservation_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0
    if (combo.get("type") or "") != "three":
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 9:
        return 0.0

    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards or _cards_use_special_material(play_cards, level_rank):
        return 0.0

    rank_counts = _rank_count_map(hand, level_rank)
    play_ranks = {
        card.get("rank")
        for card in play_cards
        if not _is_joker(card) and not _is_wild(card, level_rank) and card.get("rank") is not None
    }
    if len(play_ranks) != 1:
        return 0.0
    play_rank = next(iter(play_ranks))
    if rank_counts.get(play_rank, 0) != 3:
        return 0.0
    current_value = _point_order_value(play_rank, level_rank)
    if current_value < _point_order_value(11, level_rank):
        return 0.0

    current_remaining = _remove_cards(hand, cards)
    current_after = (
        _hand_decomposition_summary(current_remaining, level_rank)
        if current_remaining
        else _empty_hand_decomposition_summary()
    )
    current_turns = current_after.get("turns", float(len(current_remaining)))

    preserved_best = None
    for option in _lead_same_type_options(hand, level_rank, "three", 0):
        if tuple(sorted(option)) == tuple(sorted(cards)):
            continue
        alt_cards = [hand_map[cid] for cid in option if cid in hand_map]
        alt_combo = _evaluate_combo(alt_cards, level_rank, state.get("config", {}))
        if not alt_combo or alt_combo.get("type") != "three":
            continue
        if _cards_use_special_material(alt_cards, level_rank):
            continue

        alt_ranks = {
            card.get("rank")
            for card in alt_cards
            if not _is_joker(card) and not _is_wild(card, level_rank) and card.get("rank") is not None
        }
        if len(alt_ranks) != 1:
            continue
        alt_rank = next(iter(alt_ranks))
        if alt_rank == play_rank or rank_counts.get(alt_rank, 0) != 3:
            continue
        alt_value = _point_order_value(alt_rank, level_rank)
        if alt_value >= current_value:
            continue

        alt_remaining = _remove_cards(hand, option)
        alt_after = (
            _hand_decomposition_summary(alt_remaining, level_rank)
            if alt_remaining
            else _empty_hand_decomposition_summary()
        )
        alt_turns = alt_after.get("turns", float(len(alt_remaining)))
        if alt_turns > current_turns + 1.1:
            continue
        if alt_after.get("bomb_turns", 0.0) + 0.01 < current_after.get("bomb_turns", 0.0):
            continue

        preserved_best = max(preserved_best or alt_value, alt_value)

    if preserved_best is None:
        return 0.0

    gap = max(0.0, current_value - preserved_best)
    if gap <= 0.0:
        return 0.0

    penalty = 6.5 + min(7.5, gap * 0.45)
    if len(hand) >= 14:
        penalty += 0.8
    return penalty


def _lead_natural_type_values(
    state: Dict,
    player_id: str,
    exclude_cards: List[int],
) -> Dict[str, int]:
    if state.get("current_trick"):
        return {}
    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    exclude_key = tuple(sorted(exclude_cards))
    values: Dict[str, int] = {}
    for option in _CORE._dedupe_card_sets(_list_hint_options(state, player_id)):
        if tuple(sorted(option)) == exclude_key:
            continue
        play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
        if not combo or _cards_use_special_material(play_cards, state["level_rank"]):
            continue
        combo_type = combo.get("type") or ""
        combo_value = _combo_numeric_value(combo)
        values[combo_type] = max(values.get(combo_type, -10**9), combo_value)
    return values


def _lead_same_type_value_conservation_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0

    combo_type = combo.get("type") or ""
    if combo_type not in ("single", "pair", "three"):
        return 0.0
    if _history_control_single_is_useful(state, player_id, combo):
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 9:
        return 0.0

    opponents = [
        pid
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    if not opponents:
        return 0.0
    if min(len(state["players"][pid]["hand"]) for pid in opponents) <= 2:
        return 0.0

    level_rank = state["level_rank"]
    grouped_control_rank_min = _point_order_value(13, level_rank)
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards:
        return 0.0

    current_value = _combo_numeric_value(combo)
    current_uses_special = _cards_use_special_material(play_cards, level_rank)
    current_metric = current_value + (40.0 if current_uses_special and combo_type in ("pair", "three") else 0.0)
    current_remaining = _remove_cards(hand, cards)
    current_after = _hand_decomposition_summary(current_remaining, level_rank) if current_remaining else _empty_hand_decomposition_summary()
    current_turns = current_after.get("turns", float(len(current_remaining)))

    best_lower_value = None
    for option in _lead_same_type_options(hand, level_rank, combo_type, 0):
        if tuple(sorted(option)) == tuple(sorted(cards)):
            continue
        alt_cards = [hand_map[cid] for cid in option if cid in hand_map]
        alt_combo = _evaluate_combo(alt_cards, level_rank, state.get("config", {}))
        if not alt_combo or alt_combo.get("type") != combo_type:
            continue
        if _cards_use_special_material(alt_cards, level_rank):
            continue
        alt_value = _combo_numeric_value(alt_combo)
        if alt_value >= current_metric:
            continue

        alt_remaining = _remove_cards(hand, option)
        alt_after = _hand_decomposition_summary(alt_remaining, level_rank) if alt_remaining else _empty_hand_decomposition_summary()
        alt_turns = alt_after.get("turns", float(len(alt_remaining)))
        if combo_type == "single":
            if alt_after.get("bomb_turns", 0.0) + 0.01 < current_after.get("bomb_turns", 0.0):
                continue
        else:
            if alt_turns > current_turns + 1.1:
                continue
            if alt_after.get("bomb_turns", 0.0) + 0.01 < current_after.get("bomb_turns", 0.0):
                continue

        if best_lower_value is None or alt_value < best_lower_value:
            best_lower_value = alt_value

    if best_lower_value is None:
        return 0.0

    gap = max(0.0, current_value - best_lower_value)
    if gap <= 0.0:
        return 0.0

    penalty = {
        "single": 1.6,
        "pair": 2.8,
        "three": 2.4,
    }.get(combo_type, 0.0)
    penalty += {
        "single": min(6.0, gap * 0.18),
        "pair": min(7.2, gap * 0.16),
        "three": min(6.0, gap * 0.14),
    }.get(combo_type, 0.0)

    if current_uses_special:
        penalty += {
            "single": 1.8,
            "pair": 3.2,
            "three": 2.6,
        }.get(combo_type, 0.0)

    if combo_type == "single":
        if current_value >= PREMIUM_SINGLE_VALUE_MIN:
            penalty += 1.8
        elif current_value >= CONTROL_SINGLE_VALUE_MIN:
            penalty += 0.9
    elif combo_type == "pair":
        remaining_high_pairs = _lead_same_type_options(current_remaining, level_rank, "pair", current_value)
        if not remaining_high_pairs:
            penalty += 0.9
    elif combo_type == "three":
        penalty += _lead_trip_promotion_bomb_conservation_penalty(state, player_id, cards, combo)

    return penalty


def _lead_full_house_value_conservation_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0
    if (combo.get("type") or "") != "full_house":
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 9:
        return 0.0

    level_rank = state["level_rank"]
    grouped_control_rank_min = _point_order_value(13, level_rank)
    hand_map = _map_hand_by_id(hand)
    current_key = tuple(sorted(cards))
    current_value = _combo_numeric_value(combo)
    current_remaining = _remove_cards(hand, cards)
    current_after = _hand_decomposition_summary(current_remaining, level_rank) if current_remaining else _empty_hand_decomposition_summary()
    current_turns = current_after.get("turns", float(len(current_remaining)))
    current_reentry = _lead_same_type_reentry_bonus(state, player_id, cards, combo)

    best_lower_value = None
    for option in _list_full_house_options(hand, level_rank, 0):
        if tuple(sorted(option)) == current_key:
            continue
        play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        alt_combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
        if not alt_combo or alt_combo.get("type") != "full_house":
            continue
        if _cards_use_special_material(play_cards, level_rank):
            continue
        alt_value = _combo_numeric_value(alt_combo)
        if alt_value >= current_value:
            continue

        alt_remaining = _remove_cards(hand, option)
        alt_after = _hand_decomposition_summary(alt_remaining, level_rank) if alt_remaining else _empty_hand_decomposition_summary()
        alt_turns = alt_after.get("turns", float(len(alt_remaining)))
        if alt_turns > current_turns + 0.55:
            continue
        if alt_after.get("bomb_turns", 0.0) + 0.01 < current_after.get("bomb_turns", 0.0):
            continue

        alt_reentry = _lead_same_type_reentry_bonus(state, player_id, option, alt_combo)
        if alt_reentry + 0.8 < current_reentry:
            continue
        if best_lower_value is None or alt_value < best_lower_value:
            best_lower_value = alt_value

    if best_lower_value is None:
        return 0.0

    gap = max(0.0, current_value - best_lower_value)
    if gap <= 0.0:
        return 0.0
    penalty = 8.0 + min(6.0, gap * 1.5)
    if len(hand) >= 18:
        penalty += 0.7
    return penalty


def _lead_special_material_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0
    combo_type = combo.get("type") or ""
    if combo_type not in ("single", "pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards or not _cards_use_special_material(play_cards, state["level_rank"]):
        return 0.0
    if (_history_control_single_is_useful(state, player_id, combo)
            and sum(card.get("joker") == play_cards[0].get("joker") for card in hand) == 1):
        return 0.0

    penalty = {
        "single": 2.6,
        "pair": 4.6,
        "three": 5.0,
        "full_house": 6.2,
        "straight": 6.4,
        "three_pairs": 6.8,
        "steel_plate": 6.2,
    }.get(combo_type, 0.0)
    penalty += _candidate_wild_opportunity_loss(
        _candidate_features(state, player_id, cards, combo), state["level_rank"]
    )

    natural_values = _lead_natural_type_values(state, player_id, cards)
    current_value = _combo_numeric_value(combo)
    same_type_value = natural_values.get(combo_type)
    if same_type_value is not None:
        penalty += {
            "single": 4.8,
            "pair": 7.4,
            "three": 6.0,
            "full_house": 5.4,
            "straight": 4.2,
            "three_pairs": 4.8,
            "steel_plate": 4.5,
        }.get(combo_type, 0.0)
        penalty += min(2.6, max(0.0, same_type_value - current_value) * 0.22)

    if combo_type in ("single", "pair", "three"):
        cheap_groups = _opening_safe_group_leads(state, player_id, cards)
        if cheap_groups:
            penalty += {
                "single": 1.2,
                "pair": 4.2,
                "three": 2.8,
            }.get(combo_type, 0.0)
        if combo_type == "single" and "pair" in natural_values:
            penalty += 1.8
        elif combo_type == "pair" and "three" in natural_values:
            penalty += 1.0

    if combo_type in ("straight", "three_pairs", "steel_plate"):
        if "full_house" in natural_values:
            penalty += 4.8
        if "three" in natural_values:
            penalty += 1.8
    elif combo_type == "full_house":
        if "three" in natural_values and "pair" in natural_values:
            penalty += 1.2

    if len(hand) >= 18 and combo_type in ("pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
        penalty += {
            "pair": 0.9,
            "three": 0.7,
            "full_house": 1.4,
            "straight": 1.1,
            "three_pairs": 1.2,
            "steel_plate": 1.1,
        }.get(combo_type, 0.0)
    return penalty


def _lead_same_type_reentry_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0
    # Conservation compares the same alternative repeatedly for different
    # full houses. This scalar depends only on this ordered physical hand and
    # the outgoing lane; it does not inspect opponents or sample hidden cards.
    hand = state["players"][player_id]["hand"]
    key = (
        player_id,
        state["level_rank"],
        tuple((card["id"], card.get("rank"), card.get("suit"), card.get("joker")) for card in hand),
        _cards_key(cards),
        combo.get("type"),
        _combo_numeric_value(combo),
    )
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("lead_reentry_scores", {})
    if key in cache:
        return cache[key]
    value = _compute_lead_same_type_reentry_bonus(state, player_id, cards, combo)
    if not _deadline_expired():
        cache[key] = value
    return value


def _compute_lead_same_type_reentry_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0
    combo_type = combo.get("type") or ""
    if combo_type not in ("single", "pair", "three", "full_house", "straight", "three_pairs", "steel_plate"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    remaining = _remove_cards(hand, cards)
    if not remaining:
        return 0.0

    level_rank = state["level_rank"]
    threshold = _combo_numeric_value(combo)
    options = _lead_same_type_options(remaining, level_rank, combo_type, threshold)
    if not options:
        return 0.0

    remaining_map = _map_hand_by_id(remaining)
    best = 0.0
    for option in options:
        play_cards = [remaining_map[cid] for cid in option if cid in remaining_map]
        followup = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
        if not followup:
            continue
        margin = max(0.0, _combo_numeric_value(followup) - threshold)
        bonus = {
            "single": 0.35,
            "pair": 1.0,
            "three": 1.8,
            "full_house": 4.8,
            "straight": 1.4,
            "three_pairs": 1.6,
            "steel_plate": 1.8,
        }.get(combo_type, 0.0)
        bonus += min(3.2, margin * (0.08 if combo_type == "single" else 0.26))
        if not _cards_use_special_material(play_cards, level_rank):
            bonus += {
                "single": 0.18,
                "pair": 0.6,
                "three": 1.1,
                "full_house": 3.4,
                "straight": 0.7,
                "three_pairs": 0.9,
                "steel_plate": 1.1,
            }.get(combo_type, 0.0)
        if combo_type == "single":
            follow_value = followup.get("rank_value", 0)
            if follow_value >= TOP_SINGLE_VALUE_MIN:
                bonus += 0.95
            elif follow_value >= PREMIUM_SINGLE_VALUE_MIN:
                bonus += 0.62
            elif follow_value >= HIGH_CONTROL_SINGLE_VALUE_MIN:
                bonus += 0.35
            if _opening_safe_structured_leads(state, player_id, cards):
                bonus *= 0.12
            elif _opening_safe_group_leads(state, player_id, cards):
                bonus *= 0.5
        if combo_type in ("single", "pair", "three", "full_house"):
            # Rank-group replies can borrow from reserved bombs or triples.
            # Earn their reentry credit after paying the same material costs
            # used to score the prospective response on the residual hand.
            bonus -= _group_fragment_penalty(remaining, option, level_rank, followup)
            bonus -= _control_group_break_penalty(remaining, option, level_rank)
        best = max(best, bonus)
    return best


def _lead_structure_efficiency_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    """Price local shape, never a single play's claimed gain in future tricks.

    Re-running greedy decomposition on a residual hand can find a different
    cover and invent a positive turn gain (61559c: KK gained two turns).
    Keep its fragmentation and alignment estimates as local shape priors,
    but do not reward their positive group-count discrepancy. Expected leads
    and recovery belong to the complete route, including material and entry
    costs. These remaining shape estimates are still heuristic.
    """
    if state.get("current_trick"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    remaining = _remove_cards(hand, cards)
    level_rank = state["level_rank"]
    before = _hand_decomposition_summary(hand, level_rank)
    after = _hand_decomposition_summary(remaining, level_rank) if remaining else _empty_hand_decomposition_summary()

    before_turns = before.get("turns", float(len(hand)))
    after_turns = after.get("turns", 0.0)
    projected_turns = 0.0 if not remaining else after_turns + 1.0
    extra_groups = max(0.0, projected_turns - before_turns)

    combo_type = combo.get("type") or ""
    structured_types = {"straight", "three_pairs", "steel_plate", "full_house", "three"}
    primary_type = (before.get("plan_types") or (None,))[0]
    score = -min(12.0, extra_groups * 7.0)

    plan_score = _plan_alignment_score(hand, cards, combo, level_rank)
    if abs(plan_score) > 0.001:
        score += plan_score * 1.35

    if primary_type in structured_types:
        if combo_type == primary_type:
            score += 2.2
        elif combo_type == "single":
            score -= 3.0
        elif combo_type == "pair":
            score -= 1.8
        elif combo_type == "three" and primary_type in ("full_house", "three_pairs", "steel_plate"):
            score -= 0.9

    low_single_delta = before.get("low_singles", 0.0) - after.get("low_singles", 0.0)
    if low_single_delta > 0.01:
        score += min(4.2, low_single_delta * 1.8)
    elif low_single_delta < -0.01:
        score -= min(5.0, abs(low_single_delta) * 2.4)

    if before.get("group_turns", 0.0) >= 2.0 and after.get("group_turns", 0.0) <= 0.0 and len(remaining) >= 4:
        score -= 2.8
    elif combo_type in ("single", "pair", "three") and after.get("group_turns", 0.0) > 0.0:
        score += min(1.4, after.get("group_turns", 0.0) * 0.28)

    if before.get("bomb_turns", 0.0) > after.get("bomb_turns", 0.0) and combo_type not in BOMB_TYPES and len(hand) >= 10:
        score -= 4.4 + (before.get("bomb_turns", 0.0) - after.get("bomb_turns", 0.0)) * 1.1

    if combo_type in ("straight", "three_pairs", "steel_plate"):
        score -= 3.4
    elif combo_type == "full_house":
        score -= 1.4
    elif combo_type == "single" and before.get("group_turns", 0.0) >= 2.0:
        score -= 1.8

    before_quality = before.get("score", 0.0) / max(1.0, before_turns)
    if remaining:
        after_quality = after.get("score", 0.0) / max(1.0, after_turns)
        score += max(-2.6, min(2.6, (after_quality - before_quality) * 0.55))
    return score


def _lead_teammate_support_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0

    teammate = _teammate_of(state, player_id)
    if not teammate or state["players"][teammate]["finished"]:
        return 0.0

    team = _team_of(state, player_id)
    level_rank = state["level_rank"]
    if not state["players"][teammate]["hand"]:
        return 0.0
    history = _teammate_public_history_profile(state, player_id)

    opponents = [
        pid
        for pid in state["turn_order"]
        if _team_of(state, pid) != team and not state["players"][pid]["finished"]
    ]
    if not opponents:
        return 0.0

    hand = state["players"][player_id]["hand"]
    remaining = _remove_cards(hand, cards)
    bot_after_turns = 0.0 if not remaining else _estimated_turns_to_finish(remaining, level_rank) + 1.0
    if state.get("_ai_sampled_world"):
        panels = [{pid: _estimated_turns_to_finish(state["players"][pid]["hand"], level_rank)
                   for pid in opponents + [teammate]}]
    else:
        panels = _public_finish_turn_panels(state, player_id)
    factors = []
    for panel in panels:
        support_edge = bot_after_turns - panel[teammate]
        race_window = min(panel[pid] for pid in opponents) - panel[teammate]
        factors.append(
            min(1.0, 0.2 + support_edge * 0.16 + max(0.0, race_window) * 0.12)
            if support_edge >= 1.0 and race_window >= 0.8 else 0.0
        )
    factor = sum(factors) / max(1, len(factors))
    if factor <= 0.0:
        return 0.0

    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards:
        return 0.0

    combo_type = combo.get("type") or ""
    if combo_type in BOMB_TYPES:
        return 0.0

    combo_value = _combo_numeric_value(combo)
    uses_special = _cards_use_special_material(play_cards, level_rank)
    fragment_penalty = _group_fragment_penalty(hand, cards, level_rank, combo)
    control_break = _control_group_break_penalty(hand, cards, level_rank)

    bonus = 0.0
    if combo_type == "single":
        if combo_value <= 58 and not uses_special and fragment_penalty <= 0.1:
            bonus += 2.8
        elif combo_value <= 62 and control_break < 0.4:
            bonus += 1.4
        elif combo_value >= 70:
            bonus -= 2.1
    elif combo_type == "pair":
        if combo_value <= 60 and not uses_special and control_break < 1.0:
            bonus += 2.0
        elif combo_value >= 80:
            bonus -= 1.4
    elif combo_type == "three":
        if combo_value <= 62 and not uses_special and control_break < 1.4:
            bonus += 1.3
    elif combo_type in ("straight", "three_pairs", "steel_plate"):
        bonus -= 1.8
    elif combo_type == "full_house" and combo_value >= 60:
        bonus -= 0.8

    teammate_limits = state.get("pass_limits", {}).get(teammate, {})
    limit = teammate_limits.get(combo_type)
    if limit is not None and combo_type in ("single", "pair", "three"):
        if combo_value > limit:
            bonus -= 0.8 + min(1.6, max(0.0, combo_value - limit) * 0.12)
        else:
            bonus += 0.6

    confidence = history.get("confidence", 0.0)
    if confidence > 0.001:
        history_delta = 0.0
        last_hand_after = history.get("last_hand_after", 99.0)
        if combo_type == "single":
            history_delta += history.get("single_lane", 0.0) * 0.9
            history_delta += history.get("control_revealed", 0.0) * 0.16
            history_delta -= history.get("pair_lane", 0.0) * 0.24
            history_delta -= history.get("three_lane", 0.0) * 0.32
            history_delta -= history.get("structure_lane", 0.0) * 0.28
            if combo_value <= 58:
                history_delta += history.get("low_single_revealed", 0.0) * 0.34
            elif combo_value >= 80:
                history_delta -= 0.75
        elif combo_type == "pair":
            history_delta += history.get("pair_lane", 0.0) * 0.86
            history_delta += history.get("structure_lane", 0.0) * 0.18
            history_delta -= history.get("single_lane", 0.0) * 0.18
            if last_hand_after <= 8 and combo_value <= 60:
                history_delta += 0.6
        elif combo_type == "three":
            history_delta += history.get("three_lane", 0.0) * 0.92
            history_delta += history.get("structure_lane", 0.0) * 0.22
            history_delta -= history.get("single_lane", 0.0) * 0.16
            if last_hand_after <= 8 and combo_value <= 62:
                history_delta += 0.5
        elif combo_type == "full_house":
            history_delta += history.get("three_lane", 0.0) * 0.32
            history_delta += history.get("pair_lane", 0.0) * 0.24
            history_delta += history.get("structure_lane", 0.0) * 0.14
        elif combo_type in ("straight", "three_pairs", "steel_plate"):
            history_delta += history.get("structure_lane", 0.0) * 0.18
            history_delta += max(history.get("pair_lane", 0.0), history.get("three_lane", 0.0)) * 0.08
            history_delta -= history.get("single_lane", 0.0) * 0.08
        bonus += max(-2.4, min(3.2, history_delta * 0.55 * confidence))
    return bonus * factor


def _lead_speculative_followup_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0

    combo_type = combo.get("type") or ""
    if combo_type not in ("single", "pair"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    remaining = _remove_cards(hand, cards)
    if len(remaining) < 4 or not _can_play_all(remaining, state["level_rank"], state.get("config", {}), None):
        return 0.0

    combo_value = _combo_numeric_value(combo)
    remaining_combo = _evaluate_combo(remaining, state["level_rank"], state.get("config", {}))
    if combo_type == "single":
        if combo_value >= 90:
            return 0.0
        penalty = 7.2 if len(remaining) >= 5 else 4.6
        if combo_value >= 80:
            penalty *= 0.45
        elif combo_value >= 70:
            penalty *= 0.68
        if remaining_combo:
            remaining_type = remaining_combo.get("type")
            if remaining_type in ("full_house", "three_pairs", "steel_plate"):
                penalty += 2.4
            elif remaining_type == "straight":
                penalty += 1.6
        return penalty

    if combo_value >= 80:
        return 0.0
    return 3.6 if len(remaining) >= 5 else 2.0


def _hypergeom_at_least(total: int, hits: int, draws: int, need: int) -> float:
    if need <= 1:
        return _hypergeom_hit_probability(total, hits, draws)
    if total <= 0 or hits <= 0 or draws <= 0:
        return 0.0
    draws = min(draws, total)
    max_hits = min(hits, draws)
    if need > max_hits:
        return 0.0
    denom = math.comb(total, draws)
    if denom <= 0:
        return 0.0
    miss = 0.0
    other = total - hits
    for taken in range(0, min(need - 1, max_hits) + 1):
        remain = draws - taken
        if remain < 0 or remain > other:
            continue
        miss += (math.comb(hits, taken) * math.comb(other, remain)) / denom
    return max(0.0, min(1.0, 1.0 - miss))


def _aggregate_event_probability(probabilities: List[float]) -> float:
    miss = 1.0
    for value in probabilities:
        prob = max(0.0, min(1.0, value))
        miss *= 1.0 - prob
    return max(0.0, min(1.0, 1.0 - miss))


def _lead_unknown_pool_cards(state: Dict, player_id: str) -> List[Dict]:
    level_rank = state["level_rank"]
    known_ids = set(state.get("seen_cards", []) or [])
    known_ids.update(card["id"] for card in state["players"].get(player_id, {}).get("hand", []))
    current_trick = state.get("current_trick") or {}
    known_ids.update(current_trick.get("cards") or [])

    return [card for card in _full_deck() if card["id"] not in known_ids]


def _lead_unknown_pool_profile(state: Dict, player_id: str) -> Tuple[int, Dict[int, int], int, Dict[str, int]]:
    level_rank = state["level_rank"]
    unknown_cards = _lead_unknown_pool_cards(state, player_id)

    rank_counts: Dict[int, int] = {}
    wild_count = 0
    joker_counts = {"small": 0, "big": 0}
    unknown_total = 0
    for card in unknown_cards:
        unknown_total += 1
        if _is_joker(card):
            joker = card.get("joker")
            if joker in joker_counts:
                joker_counts[joker] += 1
            continue
        if _is_wild(card, level_rank):
            wild_count += 1
            continue
        rank = card.get("rank")
        if rank is None:
            continue
        rank_counts[rank] = rank_counts.get(rank, 0) + 1
    return unknown_total, rank_counts, wild_count, joker_counts


def _reply_rank_probability(
    unknown_total: int,
    rank_counts: Dict[int, int],
    hand_count: int,
    rank: int,
    need: int,
) -> float:
    return _hypergeom_at_least(unknown_total, rank_counts.get(rank, 0), hand_count, need)


def _short_hand_shape_pattern(hand: List[Dict], level_rank: int) -> Tuple[int, ...]:
    counts: Dict[object, int] = {}
    for card in hand:
        if _is_joker(card):
            key = ("joker", card.get("joker"))
        elif _is_wild(card, level_rank):
            key = ("wild", level_rank)
        else:
            key = ("rank", card.get("rank"))
        counts[key] = counts.get(key, 0) + 1
    return tuple(sorted(counts.values(), reverse=True))


def _short_hand_has_structured_shape(hand: List[Dict], level_rank: int) -> bool:
    pattern = _short_hand_shape_pattern(hand, level_rank)
    return pattern not in ((1, 1, 1, 1, 1, 1), (2, 1, 1, 1, 1))


def _short_hand_singleton_pressure_weight(state: Dict, opponent_id: str, hand: List[Dict], level_rank: int) -> float:
    profile = _public_history_profile_for_target(state, opponent_id)
    pass_limit_single = state.get("pass_limits", {}).get(opponent_id, {}).get("single")
    if profile.get("single_lane", 0.0) <= 0.0 and pass_limit_single is None:
        return 1.0

    counts: Dict[object, int] = {}
    singleton_cards: List[Dict] = []
    for card in hand:
        if _is_joker(card):
            key = ("joker", card.get("joker"))
        elif _is_wild(card, level_rank):
            key = ("wild", level_rank)
        else:
            key = ("rank", card.get("rank"))
        counts[key] = counts.get(key, 0) + 1
    for card in hand:
        if _is_joker(card):
            key = ("joker", card.get("joker"))
        elif _is_wild(card, level_rank):
            key = ("wild", level_rank)
        else:
            key = ("rank", card.get("rank"))
        if counts.get(key, 0) == 1:
            singleton_cards.append(card)

    singleton_count = len(singleton_cards)
    premium_singletons = sum(
        1 for card in singleton_cards if _single_order_value(card, level_rank) >= CONTROL_SINGLE_VALUE_MIN
    )
    control_singletons = sum(
        1 for card in singleton_cards if _single_order_value(card, level_rank) >= PREMIUM_SINGLE_VALUE_MIN
    )

    weight = 1.0
    if profile.get("single_lane", 0.0) >= 2.0 or profile.get("last_hand_after", UNKNOWN_PUBLIC_HAND_AFTER) <= 8:
        if singleton_count <= 1:
            weight *= 1.18
        elif singleton_count == 2:
            weight *= 0.72
        else:
            weight *= 0.28

    if profile.get("low_single_revealed", 0.0) >= 1.2:
        if singleton_count == 0:
            weight *= 1.08
        elif singleton_count == 1 and premium_singletons >= 1:
            weight *= 1.12
        elif singleton_count >= 2:
            weight *= 0.74

    if pass_limit_single is not None:
        if singleton_count == 0:
            weight *= 1.06
        elif singleton_count == 1 and premium_singletons >= 1:
            weight *= 1.16
        elif singleton_count == 1:
            weight *= 0.92
        elif singleton_count == 2:
            weight *= 0.54
        else:
            weight *= 0.18
        if control_singletons > 1:
            weight *= 0.65

    return max(0.05, min(1.35, weight))


def _hand_has_same_type_beat(hand: List[Dict], level_rank: int, combo: Dict, config: Dict) -> bool:
    combo_type = combo.get("type")
    threshold = _combo_numeric_value(combo)
    hand_map = _map_hand_by_id(hand)

    if combo_type == "single":
        options = _list_single_options(hand, level_rank, threshold)
    elif combo_type == "pair":
        options = _list_rank_group_options(hand, level_rank, threshold, 2)
    elif combo_type == "three":
        options = _list_rank_group_options(hand, level_rank, threshold, 3)
    elif combo_type == "full_house":
        options = _list_full_house_options(hand, level_rank, threshold)
    elif combo_type == "straight":
        options = _list_straight_options(hand, level_rank, threshold)
    elif combo_type == "three_pairs":
        options = _list_three_pairs_options(hand, level_rank, threshold)
    elif combo_type == "steel_plate":
        options = _list_steel_plate_options(hand, level_rank, threshold)
    else:
        options = []

    for cards in options:
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        challenger = _CORE._evaluate_combo_for_type(play_cards, level_rank, config, combo_type)
        if challenger and _compare_combos(combo, challenger, level_rank, config):
            return True
    return False


def _hand_has_bomb_beat(hand: List[Dict], level_rank: int, combo: Dict, config: Dict) -> bool:
    for cand in _find_bomb_candidates(hand, level_rank):
        challenger = {
            "type": cand["type"],
            "size": len(cand["cards"]),
            "rank_value": cand.get("rank_value", 0),
            "high_value": cand.get("high_value", 0),
            "tier": cand.get("tier", 0),
            "uses_wild": cand.get("uses_wild", False),
        }
        if _compare_combos(combo, challenger, level_rank, config):
            return True
    return False


def _short_hand_structured_reply_breakdown(
    state: Dict,
    opponent_id: str,
    combo: Dict,
    unknown_cards: List[Dict],
    accepted_target: int = 160,
    max_attempts: int = 1920,
) -> Optional[Dict[str, float]]:
    hand_count = len(state["players"].get(opponent_id, {}).get("hand", []))
    if hand_count != 6 or len(unknown_cards) < hand_count:
        return None

    level_rank = state["level_rank"]
    config = state.get("config", {})
    owners = {str(cid): owner for cid, owner in (state.get("known_card_owners") or {}).items()}
    eligible = [card for card in unknown_cards
                if owners.get(str(card["id"]), opponent_id) == opponent_id]
    locked = [card for card in eligible if owners.get(str(card["id"])) == opponent_id]
    free = [card for card in eligible if owners.get(str(card["id"])) != opponent_id]
    draws = hand_count - len(locked)
    if not 0 <= draws <= len(free):
        return None
    locked_ranks = _rank_count_map(locked, level_rank)
    accepted_target = max(16, int(config.get("bot_short_hand_structured_samples", accepted_target)))
    max_attempts = max(accepted_target * 4, int(config.get("bot_short_hand_structured_max_attempts", max_attempts)))
    caps = _public_revealed_rank_caps_for_target(state, opponent_id)
    history_profile = _public_history_profile_for_target(state, opponent_id)
    cache_key = (
        opponent_id,
        hand_count,
        bool(state["players"].get(opponent_id, {}).get("finished")),
        level_rank,
        tuple(combo.get(name) for name in ("type", "size", "tier", "rank_value", "high_value", "uses_wild")),
        # Pool order affects both the seed and Random.sample; do not sort it.
        tuple((card["id"], card.get("rank"), card.get("suit"), card.get("joker")) for card in unknown_cards),
        tuple(sorted((str(card["id"]), owners[str(card["id"])])
                     for card in unknown_cards if str(card["id"]) in owners)),
        tuple(sorted(caps.items())),
        tuple(sorted(history_profile.items())),
        state.get("pass_limits", {}).get(opponent_id, {}).get("single"),
        bool(config.get("hard_bomb_beats_soft")),
        accepted_target,
        max_attempts,
    )
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("short_hand_reply_breakdowns", {})
    if cache_key in cache:
        cached = cache[cache_key]
        return None if cached is None else dict(cached)
    if _deadline_expired():
        return None

    def obey_caps(hand: List[Dict]) -> bool:
        if not caps:
            return True
        counts: Dict[int, int] = {}
        for card in hand:
            if _is_joker(card) or _is_wild(card, level_rank):
                continue
            rank = card.get("rank")
            if rank is None:
                continue
            counts[rank] = counts.get(rank, 0) + 1
            if counts[rank] > max(locked_ranks.get(rank, 0), caps.get(rank, 8), 0):
                return False
        return True

    seed = (
        len(unknown_cards) * 131
        + sum(card["id"] for card in unknown_cards[:12])
        + sum(ord(ch) for ch in f"{opponent_id}:{combo.get('type')}:{_combo_numeric_value(combo)}")
    )
    rng = random.Random(seed)
    accepted = 0
    same_type_hits = 0
    bomb_hits = 0
    overbomb_hits = 0
    attempts = 0
    while attempts < max_attempts and accepted < accepted_target:
        if _deadline_expired():
            # Callers already have an analytic fallback. A partial sample panel
            # must neither replace it nor poison later calls with more time.
            return None
        attempts += 1
        hand = locked + rng.sample(free, draws)
        if not _short_hand_has_structured_shape(hand, level_rank):
            continue
        if not obey_caps(hand):
            continue
        if rng.random() > _short_hand_singleton_pressure_weight(state, opponent_id, hand, level_rank):
            continue
        accepted += 1
        if _hand_has_same_type_beat(hand, level_rank, combo, config):
            same_type_hits += 1
        if _hand_has_bomb_beat(hand, level_rank, combo, config):
            if combo.get("type") in BOMB_TYPES:
                overbomb_hits += 1
            else:
                bomb_hits += 1

    if _deadline_expired():
        return None
    if accepted <= 0:
        cache[cache_key] = None
        return None
    result = {
        "same_type": same_type_hits / accepted,
        "bomb": bomb_hits / accepted,
        "overbomb": overbomb_hits / accepted,
    }
    cache[cache_key] = dict(result)
    return result


def _public_pool_supports_same_type_reply(
    unknown_cards: List[Dict], hand_count: int, level_rank: int, combo: Dict
) -> bool:
    """Reject replies that cannot be built from the public pool's material.

    This is a conservative support check, not a probability estimate. It does
    not use inferred rank caps or materialize physical plays; a positive result
    may still be impossible because of suits or how cards are distributed.
    """
    combo_type = combo.get("type")
    sizes = {"single": 1, "pair": 2, "three": 3, "full_house": 5,
             "straight": 5, "three_pairs": 6, "steel_plate": 6}
    size = sizes.get(combo_type)
    if size is None:
        return True
    if min(hand_count, len(unknown_cards)) < size:
        return False
    if combo_type == "single":
        return any(
            _single_order_value(card, level_rank) > combo.get("rank_value", 0)
            for card in unknown_cards
        )

    counts: Dict[int, int] = {}
    wild_count = 0
    jokers = {"small": 0, "big": 0}
    for card in unknown_cards:
        if _is_joker(card):
            jokers[card["joker"]] += 1
        elif _is_wild(card, level_rank):
            wild_count += 1
        else:
            rank = card.get("rank")
            counts[rank] = counts.get(rank, 0) + 1

    def deficit(rank: int, need: int) -> int:
        return max(0, need - counts.get(rank, 0))

    if combo_type in ("pair", "three", "full_house"):
        threshold = combo.get("rank_value", 0)
        higher_ranks = [rank for rank in range(2, 15) if _point_order_value(rank, level_rank) > threshold]
        if combo_type == "pair" and any(
            count >= 2 and _point_order_value(0, level_rank, joker) > threshold
            for joker, count in jokers.items()
        ):
            return True
        need = 2 if combo_type == "pair" else 3
        for rank in higher_ranks:
            required_wilds = deficit(rank, need)
            if required_wilds > wild_count:
                continue
            if combo_type != "full_house":
                return True
            # A joker pair is a legal full-house attachment, but a wildcard
            # cannot stand in for either joker.
            if max(jokers.values()) >= 2:
                return True
            if any(
                required_wilds + deficit(pair_rank, 2) <= wild_count
                for pair_rank in range(2, 15) if pair_rank != rank
            ):
                return True
        return False

    threshold = combo.get("high_value", 0)
    if combo_type == "straight":
        sequences = _CORE.STRAIGHT_SEQUENCES
        multiplicity = 1
    else:
        sequences, multiplicity = (
            (_CORE.THREE_PAIRS_SEQUENCES, 2) if combo_type == "three_pairs"
            else (_CORE.STEEL_PLATE_SEQUENCES, 3)
        )
    return any(
        high > threshold and sum(deficit(rank, multiplicity) for rank in ranks) <= wild_count
        for ranks, high in sequences
    )


def _joker_pair_reply_probability(
    unknown_cards: Optional[List[Dict]], hand_count: int, threshold: int
) -> float:
    """Exact union probability for the two physical joker pairs."""
    if unknown_cards is None or hand_count < 2:
        return 0.0
    total = len(unknown_cards)
    counts = {kind: sum(card.get("joker") == kind for card in unknown_cards) for kind in ("small", "big")}
    eligible = [counts[kind] for kind, value in (("small", 90), ("big", 100))
                if value > threshold and counts[kind] >= 2]
    probability = sum(_hypergeom_at_least(total, count, hand_count, 2) for count in eligible)
    if len(eligible) == 2:
        # A standard double deck contains exactly two jokers of each kind.
        probability -= _hypergeom_at_least(total, 4, hand_count, 4)
    return max(0.0, min(1.0, probability))


def _reply_has_soft_history(state: Dict, opponent_id: str) -> bool:
    return bool(
        state.get("pass_limits", {}).get(opponent_id)
        or _public_history_profile_for_target(state, opponent_id).get("confidence", 0.0) > 0.0
        or _public_revealed_rank_caps_for_target(state, opponent_id)
    )


def _opponent_same_type_reply_probability(
    state: Dict,
    opponent_id: str,
    combo: Dict,
    unknown_total: int,
    rank_counts: Dict[int, int],
    wild_count: int,
    unknown_cards: Optional[List[Dict]] = None,
) -> float:
    hand_count = len(state["players"].get(opponent_id, {}).get("hand", []))
    if hand_count <= 0:
        return 0.0
    conditioned = (
        _owner_conditioned_same_type_reply_probability(state, opponent_id, combo, unknown_cards)
        if unknown_cards is not None else None
    )
    if conditioned in (0.0, 1.0):
        # Behavioral priors cannot overturn publicly forced material.
        return conditioned
    short_reply = None
    if unknown_cards is not None:
        short_reply = _short_hand_structured_reply_breakdown(state, opponent_id, combo, unknown_cards)
    observed = short_reply["same_type"] if short_reply is not None else _analytic_same_type_reply_probability(
        state, opponent_id, combo, unknown_total, rank_counts, wild_count, unknown_cards
    )
    if not _reply_has_soft_history(state, opponent_id):
        return observed

    prior = _analytic_same_type_reply_probability(
        state, opponent_id, combo, unknown_total, rank_counts, wild_count, unknown_cards, use_history=False
    )
    # Public play/pass history is behavioral evidence, not a card constraint.
    # Retain one quarter of the history-free prior instead of conditioning on
    # inferred caps as though they were physical facts. These are calibration
    # weights, not empirically fitted likelihoods.
    probability = 0.75 * observed + 0.25 * prior
    limit = state.get("pass_limits", {}).get(opponent_id, {}).get(combo.get("type"))
    if limit is not None and _combo_numeric_value(combo) >= limit:
        # A voluntary pass halves the odds; it neither excludes a reply nor
        # weakens a physically certain one. Apply this update only here.
        probability = probability / (2.0 - probability)
    if unknown_cards is not None and not _public_pool_supports_same_type_reply(
        unknown_cards, hand_count, state["level_rank"], combo
    ):
        return 0.0
    return max(0.0, min(1.0, probability))


def _analytic_same_type_reply_probability(
    state: Dict,
    opponent_id: str,
    combo: Dict,
    unknown_total: int,
    rank_counts: Dict[int, int],
    wild_count: int,
    unknown_cards: Optional[List[Dict]] = None,
    *,
    use_history: bool = True,
) -> float:
    combo_type = combo.get("type") or ""
    hand_count = len(state["players"].get(opponent_id, {}).get("hand", []))
    if hand_count <= 0:
        return 0.0
    if unknown_cards is not None:
        conditioned = _owner_conditioned_same_type_reply_probability(
            state, opponent_id, combo, unknown_cards
        )
        if conditioned is not None:
            return conditioned

    level_rank = state["level_rank"]
    revealed_caps = _public_revealed_rank_caps_for_target(state, opponent_id) if use_history else {}
    if unknown_cards is not None:
        if combo_type == "single":
            hits = sum(
                _single_order_value(card, level_rank) > combo.get("rank_value", 0)
                for card in unknown_cards
            )
            return _hypergeom_hit_probability(len(unknown_cards), hits, hand_count)
        if not _public_pool_supports_same_type_reply(unknown_cards, hand_count, level_rank, combo):
            return 0.0

    wild_relief = min(0.08, wild_count * 0.025 * min(1.0, hand_count / 18.0))
    rank_prob_cache: Dict[Tuple[int, int], float] = {}

    def rank_prob(rank: int, need: int) -> float:
        key = (rank, need)
        cached = rank_prob_cache.get(key)
        if cached is not None:
            return cached
        effective_hits = rank_counts.get(rank, 0)
        cap = revealed_caps.get(rank)
        if cap is not None:
            effective_hits = min(effective_hits, max(0, cap))
        value = _hypergeom_at_least(unknown_total, effective_hits, hand_count, need)
        rank_prob_cache[key] = value
        return value

    if combo_type == "single":
        threshold = combo.get("rank_value", 0)
        # Profile-only callers do not supply joker counts. Keep their rank-only
        # estimate, but use single-card ordering (including tied level cards).
        hits = sum(
            count
            for rank, count in rank_counts.items()
            if _single_order_value({"rank": rank}, level_rank) > threshold
        )
        if _single_order_value({"rank": level_rank}, level_rank) > threshold:
            hits += wild_count
        return _hypergeom_hit_probability(unknown_total, hits, hand_count)

    if combo_type == "pair":
        threshold = combo.get("rank_value", 0)
        probs = [
            rank_prob(rank, 2)
            for rank in range(2, 15)
            if _point_order_value(rank, level_rank) > threshold
        ]
        joker_probability = _joker_pair_reply_probability(unknown_cards, hand_count, threshold)
        natural_probability = min(1.0, _aggregate_event_probability(probs) + wild_relief) if probs else 0.0
        return 1.0 - (1.0 - natural_probability) * (1.0 - joker_probability)

    if combo_type == "three":
        threshold = combo.get("rank_value", 0)
        probs = [
            rank_prob(rank, 3)
            for rank in range(2, 15)
            if _point_order_value(rank, level_rank) > threshold
        ]
        return min(1.0, _aggregate_event_probability(probs) + wild_relief)

    if combo_type == "full_house":
        threshold = combo.get("rank_value", 0)
        probs: List[float] = []
        pair_probs = {
            rank: rank_prob(rank, 2)
            for rank in range(2, 15)
        }
        joker_pair_probability = _joker_pair_reply_probability(unknown_cards, hand_count, 0)
        for triple_rank in range(2, 15):
            if _point_order_value(triple_rank, level_rank) <= threshold:
                continue
            triple_prob = rank_prob(triple_rank, 3)
            if triple_prob <= 0.0:
                continue
            pair_prob = _aggregate_event_probability(
                [prob for rank, prob in pair_probs.items() if rank != triple_rank]
            )
            pair_prob = 1.0 - (1.0 - pair_prob) * (1.0 - joker_pair_probability)
            probs.append(triple_prob * pair_prob)
        return min(1.0, _aggregate_event_probability(probs) + wild_relief)

    if combo_type == "straight":
        threshold = combo.get("high_value", 0)
        probs = []
        for seq, high_value in _CORE.STRAIGHT_SEQUENCES:
            if high_value <= threshold:
                continue
            probs.append(math.prod(rank_prob(rank, 1) for rank in seq))
        return min(1.0, _aggregate_event_probability(probs) + wild_relief)

    if combo_type == "three_pairs":
        threshold = combo.get("high_value", 0)
        probs = []
        for seq, high_value in _CORE.THREE_PAIRS_SEQUENCES:
            if high_value <= threshold:
                continue
            probs.append(math.prod(rank_prob(rank, 2) for rank in seq))
        return min(1.0, _aggregate_event_probability(probs) + wild_relief)

    if combo_type == "steel_plate":
        threshold = combo.get("high_value", 0)
        probs = []
        for seq, high_value in _CORE.STEEL_PLATE_SEQUENCES:
            if high_value <= threshold:
                continue
            probs.append(math.prod(rank_prob(rank, 3) for rank in seq))
        return min(1.0, _aggregate_event_probability(probs) + wild_relief)

    return 0.0


def _public_pool_supports_bomb_reply(unknown_cards: List[Dict], hand_count: int, level_rank: int) -> bool:
    """A cheap necessary material condition for any bomb against ordinary play."""
    if min(hand_count, len(unknown_cards)) < 4:
        return False
    counts: Dict[int, int] = {}
    suits: Dict[str, set] = {}
    jokers = {"small": 0, "big": 0}
    wild_count = 0
    for card in unknown_cards:
        if _is_joker(card):
            jokers[card["joker"]] += 1
        elif _is_wild(card, level_rank):
            wild_count += 1
        else:
            rank = card["rank"]
            counts[rank] = counts.get(rank, 0) + 1
            suits.setdefault(card["suit"], set()).add(rank)
    if jokers["small"] >= 2 and jokers["big"] >= 2:
        return True
    if any(count + wild_count >= 4 for count in counts.values()):
        return True
    if hand_count < 5:
        return False
    return any(
        sum(rank not in ranks for rank in sequence) <= wild_count
        for ranks in suits.values() for sequence, _high in _CORE.STRAIGHT_SEQUENCES
    )


def _opponent_bomb_reply_probability(
    state: Dict,
    opponent_id: str,
    combo: Dict,
    unknown_total: int,
    rank_counts: Dict[int, int],
    joker_counts: Dict[str, int],
    unknown_cards: Optional[List[Dict]] = None,
) -> float:
    hand_count = len(state["players"].get(opponent_id, {}).get("hand", []))
    if combo.get("type") in BOMB_TYPES or hand_count < 4:
        return 0.0
    if hand_count == 4 and unknown_cards is not None:
        return _four_card_bomb_finish_profile_from_pool(
            state, opponent_id, unknown_cards
        )["bomb_probability"]
    tail_probability = 0.0
    if 5 <= hand_count <= 6 and unknown_cards is not None:
        tail_probability = _retained_bomb_finish_profile_from_pool(
            state, opponent_id, unknown_cards
        )["bomb_probability"]
    short_reply = None
    if unknown_cards is not None:
        short_reply = _short_hand_structured_reply_breakdown(state, opponent_id, combo, unknown_cards)
    observed = short_reply["bomb"] if short_reply is not None else _analytic_bomb_reply_probability(
        state, opponent_id, combo, unknown_total, rank_counts, joker_counts, unknown_cards
    )
    if not _reply_has_soft_history(state, opponent_id):
        return max(tail_probability, observed)
    prior = _analytic_bomb_reply_probability(
        state, opponent_id, combo, unknown_total, rank_counts, joker_counts, unknown_cards, use_history=False
    )
    return max(tail_probability, max(0.0, min(1.0, 0.75 * observed + 0.25 * prior)))


def _four_card_bomb_finish_profile(
    state: Dict, observer_id: str, target_id: str
) -> Dict:
    """Compatibility entry point for the original four-card tail model."""
    return _retained_bomb_finish_profile(state, observer_id, target_id)


def _retained_bomb_finish_profile(
    state: Dict, observer_id: str, target_id: str
) -> Dict:
    """Public evidence for a short hand reserved as a finishing bomb.

    ``bomb_probability`` is a conservative heuristic, not a calibrated
    posterior. ``physical_probability`` retains the uniform-card baseline;
    ``bomb_combos`` describes the legal bomb strengths conditional on a bomb.
    No target card face is read, including when public evidence is incomplete.
    """
    return _retained_bomb_finish_profile_from_pool(
        state, target_id, _lead_unknown_pool_cards(state, observer_id)
    )


def _four_card_bomb_finish_profile_from_pool(
    state: Dict, target_id: str, unknown_cards: List[Dict]
) -> Dict:
    """Compatibility entry point for callers supplying their public pool."""
    return _retained_bomb_finish_profile_from_pool(state, target_id, unknown_cards)


def _retained_bomb_finish_profile_from_pool(
    state: Dict, target_id: str, unknown_cards: List[Dict]
) -> Dict:
    empty = {
        "bomb_possible": False,
        "bomb_probability": 0.0,
        "physical_probability": 0.0,
        "history_supported": False,
        "bomb_combos": (),
    }
    target = state["players"].get(target_id, {})
    hand_count = len(target.get("hand", []))
    if target.get("finished") or not 4 <= hand_count <= 6:
        return empty

    actions = []
    for trick in ((state.get("round_memories") or [{}])[-1].get("tricks") or []):
        plays = [action for action in (trick.get("actions") or [])
                 if action.get("type") == "play"]
        actions.extend({**action, "tail_bomb_lead": index == 0}
                       for index, action in enumerate(plays)
                       if action.get("player_id") == target_id)
    latest = actions[-1] if actions else None
    current = state.get("current_trick") or {}
    if current.get("player_id") == target_id and (
        latest is None or latest.get("hand_count_after") != hand_count
    ):
        # The current public trick also proves a play just reduced this hand
        # to this count, even in older saves without a complete round memory.
        latest = {
            "combo_type": (current.get("combo") or {}).get("type"),
            "hand_count_after": hand_count,
        }
        actions = actions + [latest]
    history_supported = bool(latest and latest.get("hand_count_after") == hand_count)
    history_signature = tuple(
        (action.get("combo_type"), action.get("hand_count_after"),
         action.get("tail_bomb_lead"), len(action.get("cards") or []))
        for action in actions
    )
    owners = {}
    for raw_id, owner in (state.get("known_card_owners") or {}).items():
        try:
            owners[int(raw_id)] = owner
        except (TypeError, ValueError):
            continue
    pool = [card for card in unknown_cards if owners.get(card["id"], target_id) == target_id]
    locked_ids = {card["id"] for card in pool if owners.get(card["id"]) == target_id}
    if len(pool) < hand_count or len(locked_ids) > hand_count:
        return empty
    level_rank = state["level_rank"]
    config = state.get("config", {})
    caps = _public_revealed_rank_caps_for_target(state, target_id)
    cache_key = (
        target_id, hand_count, level_rank, history_signature,
        tuple((card["id"], card.get("rank"), card.get("suit"), card.get("joker")) for card in pool),
        tuple(sorted(locked_ids)),
        tuple(sorted(caps.items())),
        bool(config.get("hard_bomb_beats_soft")),
    )
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("retained_bomb_finish_profiles", {})

    def copy_profile(profile: Dict) -> Dict:
        return {
            **profile,
            "bomb_combos": tuple(
                {**entry, "combo": dict(entry["combo"])}
                for entry in profile["bomb_combos"]
            ),
        }

    if cache_key in cache:
        return copy_profile(cache[cache_key])

    wilds = [card for card in pool if not _is_joker(card) and _is_wild(card, level_rank)]
    naturals = {
        rank: [card for card in pool if not _is_joker(card)
               and not _is_wild(card, level_rank) and card.get("rank") == rank]
        for rank in range(2, 15)
    }
    entries = []
    seen_classes = set()

    def add_class(groups: List[Tuple[List[Dict], int]]) -> None:
        # Different straight-flush windows can describe the same physical
        # hand when wilds fill its ends. Count that hand class only once.
        class_key = tuple(sorted((tuple(sorted(card["id"] for card in group)), needed)
                                 for group, needed in groups if needed))
        if class_key in seen_classes:
            return
        seen_classes.add(class_key)
        eligible_ids = {card["id"] for group, _needed in groups for card in group}
        if not locked_ids.issubset(eligible_ids):
            return
        ways = 1
        representative = []
        for group, needed in groups:
            locked = [card for card in group if card["id"] in locked_ids]
            free = [card for card in group if card["id"] not in locked_ids]
            free_needed = needed - len(locked)
            if free_needed < 0 or free_needed > len(free):
                return
            ways *= math.comb(len(free), free_needed)
            representative.extend(locked + free[:free_needed])
        combo = _evaluate_combo(representative, level_rank, config)
        if ways and combo and combo.get("type") in BOMB_TYPES:
            natural_counts = {}
            for card in representative:
                if not _is_joker(card) and not _is_wild(card, level_rank):
                    rank = card["rank"]
                    natural_counts[rank] = natural_counts.get(rank, 0) + 1
            # Choosing to shed a rank is soft evidence against retaining its
            # bomb, never a physical impossibility. Keep a quarter of each
            # class's weight, consistent with the other reply belief paths.
            history_weight = 0.25 if any(
                count > max(0, caps.get(rank, 8))
                for rank, count in natural_counts.items()
            ) else 1.0
            entries.append({"combo": combo, "ways": ways, "weight": ways * history_weight})

    # Whole-hand rank bombs, straight flushes and four jokers are disjoint.
    # Count classes analytically instead of hoping random deals contain one.
    for rank, cards in naturals.items():
        for wild_count in range(min(2, len(wilds)) + 1):
            add_class([(cards, hand_count - wild_count), (wilds, wild_count)])
    small = [card for card in pool if card.get("joker") == "small"]
    big = [card for card in pool if card.get("joker") == "big"]
    if hand_count == 4:
        add_class([(small, 2), (big, 2)])
    elif hand_count == 5:
        for suit in ("spades", "hearts", "clubs", "diamonds"):
            by_rank = {rank: [card for card in cards if card.get("suit") == suit]
                       for rank, cards in naturals.items()}
            for sequence, _high in _CORE.STRAIGHT_SEQUENCES:
                for wild_count in range(min(2, len(wilds)) + 1):
                    for natural_ranks in itertools.combinations(sequence, 5 - wild_count):
                        if all(by_rank[rank] for rank in natural_ranks):
                            add_class([(by_rank[rank], 1) for rank in natural_ranks]
                                      + [(wilds, wild_count)])

    total_ways = math.comb(len(pool) - len(locked_ids), hand_count - len(locked_ids))
    bomb_ways = sum(entry["ways"] for entry in entries)
    weighted_bomb_ways = sum(entry["weight"] for entry in entries)
    physical_probability = bomb_ways / total_ways if total_ways else 0.0
    weighted_total = total_ways - bomb_ways + weighted_bomb_ways
    probability = weighted_bomb_ways / weighted_total if weighted_total else 0.0
    if bomb_ways and history_supported and hand_count == 4:
        # A hand reduced by deliberate plays is not four cards freshly dealt
        # from the remaining deck. Retained bombs are a serious finish threat.
        retained_prior = 0.65
        grouped = {"pair", "three", "full_house", "straight", "three_pairs", "steel_plate"}
        recent_grouped = sum(action.get("combo_type") in grouped for action in actions[-4:])
        cleared_single = any(
            action.get("combo_type") == "single"
            and isinstance(action.get("hand_count_after"), (int, float))
            and 4 < action["hand_count_after"] <= 10
            for action in actions[:-1]
        )
        if recent_grouped >= 2:
            retained_prior = 0.75
        if cleared_single and latest.get("combo_type") in grouped:
            retained_prior = 0.85
        cleared_single_run = len(actions) >= 3 and all(
            action.get("combo_type") == "single" for action in actions[-3:]
        )
        if latest.get("combo_type") == "single" and not cleared_single_run:
            # Shedding one card to four also fits a high single plus a triple
            # (or two pairs). It is not the same evidence as clearing a whole
            # structure to leave a bomb. Raise the physical odds moderately,
            # rather than inventing a 65–85% bomb floor from the hand count.
            # A run clearing several singles still supports a retained group.
            probability = 4.0 * probability / (1.0 + 3.0 * probability)
        else:
            probability = max(probability, retained_prior)
    elif bomb_ways and history_supported:
        # Five/six cards also fit ordinary whole-hand structures. Raise their
        # bomb prior only after a public bomb run: deliberately leading a bomb
        # from <= 12 cards, or spending consecutive bombs to reach this tail.
        # Neither the hidden hand nor the initial deal is used as evidence.
        consecutive_bombs = len(actions) >= 2 and all(
            action.get("combo_type") in BOMB_TYPES for action in actions[-2:]
        )
        short_bomb_lead = bool(
            latest.get("tail_bomb_lead") and latest.get("combo_type") in BOMB_TYPES
            and hand_count + len(latest.get("cards") or []) <= 12
        )
        if consecutive_bombs or short_bomb_lead:
            probability = max(probability, 0.9 if consecutive_bombs else 0.85)

    result = {
        "bomb_possible": bool(bomb_ways),
        "bomb_probability": min(1.0, probability),
        "physical_probability": physical_probability,
        "history_supported": history_supported,
        "bomb_combos": tuple(
            {"combo": dict(entry["combo"]), "conditional_probability": entry["weight"] / weighted_bomb_ways}
            for entry in entries
        ),
    }
    cache[cache_key] = result
    return copy_profile(result)


def _four_card_bomb_reply_probability(
    profile: Dict, combo: Dict, level_rank: int, config: Dict
) -> float:
    """Chance of a retained finishing bomb that legally beats ``combo``."""
    fraction = sum(
        entry["conditional_probability"]
        for entry in profile.get("bomb_combos", ())
        if _compare_combos(combo, entry["combo"], level_rank, config)
    )
    return min(1.0, profile.get("bomb_probability", 0.0) * fraction)


def _additional_bomb_witness_probability(unknown_cards: List[Dict], hand_count: int, level_rank: int) -> float:
    """Lower bound from one physical wild-bomb or straight-flush witness.

    Every fixed k-card witness is included in a uniform H-card hand with the
    same hypergeometric probability. Taking the maximum avoids counting
    overlapping witnesses twice, without enumerating physical plays.
    """
    counts: Dict[int, int] = {}
    suits: Dict[str, set] = {}
    wild_count = 0
    for card in unknown_cards:
        if _is_joker(card):
            continue
        if _is_wild(card, level_rank):
            wild_count += 1
        else:
            rank = card["rank"]
            counts[rank] = counts.get(rank, 0) + 1
            suits.setdefault(card["suit"], set()).add(rank)
    probability = 0.0
    if hand_count >= 4 and any(count < 4 <= count + wild_count for count in counts.values()):
        probability = _hypergeom_at_least(len(unknown_cards), 4, hand_count, 4)
    if hand_count >= 5 and any(
        sum(rank not in ranks for rank in sequence) <= wild_count
        for ranks in suits.values() for sequence, _high in _CORE.STRAIGHT_SEQUENCES
    ):
        probability = max(probability, _hypergeom_at_least(len(unknown_cards), 5, hand_count, 5))
    return probability


def _analytic_bomb_reply_probability(
    state: Dict,
    opponent_id: str,
    combo: Dict,
    unknown_total: int,
    rank_counts: Dict[int, int],
    joker_counts: Dict[str, int],
    unknown_cards: Optional[List[Dict]] = None,
    *,
    use_history: bool = True,
) -> float:
    if combo.get("type") in BOMB_TYPES:
        return 0.0
    hand_count = len(state["players"].get(opponent_id, {}).get("hand", []))
    if hand_count < 4:
        return 0.0

    revealed_caps = _public_revealed_rank_caps_for_target(state, opponent_id) if use_history else {}
    bomb_probs = [
        _hypergeom_at_least(unknown_total, min(rank_counts.get(rank, 0), max(0, revealed_caps.get(rank, 8))), hand_count, 4)
        for rank in range(2, 15)
        if min(rank_counts.get(rank, 0), max(0, revealed_caps.get(rank, 8))) >= 4
    ]
    bomb_prob = _aggregate_event_probability(bomb_probs)
    if unknown_cards is not None:
        bomb_prob = max(bomb_prob, _additional_bomb_witness_probability(
            unknown_cards, hand_count, state["level_rank"]
        ))
    heavenly_prob = 0.0
    if joker_counts.get("small", 0) >= 2 and joker_counts.get("big", 0) >= 2:
        heavenly_prob = _hypergeom_at_least(unknown_total, 4, hand_count, 4)
    # Preserve the existing uncalibrated willingness discounts. The witness
    # event is a lower bound on possession, not an exact total bomb probability.
    return min(1.0, bomb_prob * 0.35 + heavenly_prob * 0.2)


def _owner_conditioned_same_type_reply_probability(
    state: Dict, target_id: str, combo: Dict, pool: List[Dict]
) -> Optional[float]:
    """Exact ordinary-reply prior when public ownership makes it inexpensive.

    Singles need only a hypergeometric draw; small conditional hand spaces are
    enumerated. Large grouped spaces retain the existing analytic model. This
    conditions physical ownership, never inferred pass/rank ceilings or hidden
    card faces, and does not change the history-free model without owner locks.
    """
    owners = {str(cid): owner for cid, owner in (state.get("known_card_owners") or {}).items()}
    if not any(str(card["id"]) in owners for card in pool):
        return None
    count = len(state["players"].get(target_id, {}).get("hand", []))
    eligible = [card for card in pool if owners.get(str(card["id"]), target_id) == target_id]
    locked = [card for card in eligible if owners.get(str(card["id"])) == target_id]
    free = [card for card in eligible if owners.get(str(card["id"])) != target_id]
    draws = count - len(locked)
    if not 0 <= draws <= len(free):
        # Malformed legacy public metadata must not become a fabricated proof.
        return None
    level = state["level_rank"]
    if not _public_pool_supports_same_type_reply(eligible, count, level, combo):
        return 0.0
    if combo.get("type") == "single":
        threshold = combo.get("rank_value", 0)
        if any(_single_order_value(card, level) > threshold for card in locked):
            return 1.0
        hits = sum(_single_order_value(card, level) > threshold for card in free)
        return _hypergeom_hit_probability(len(free), hits, draws)
    key = (target_id, count, level,
           tuple(combo.get(name) for name in ("type", "size", "tier", "rank_value", "high_value", "uses_wild")),
           tuple((card["id"], card.get("rank"), card.get("suit"), card.get("joker"),
                  owners.get(str(card["id"]))) for card in pool),
           bool(state.get("config", {}).get("hard_bomb_beats_soft")))
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("owner_conditioned_same_type", {})
    if key in cache:
        return cache[key]
    config = state.get("config", {})
    if _hand_has_same_type_beat(locked, level, combo, config):
        cache[key] = 1.0
        return 1.0
    total = math.comb(len(free), draws)
    if total > 256:
        cache[key] = None
        return None
    hits = 0
    for drawn in itertools.combinations(free, draws):
        if _deadline_expired():
            return None
        hits += _hand_has_same_type_beat(locked + list(drawn), level, combo, config)
    result = hits / total
    cache[key] = result
    return result


def _public_reply_belief(state: Dict, observer_id: str, opponent_id: str, combo: Dict) -> Dict[str, float]:
    """Estimate ordinary and bomb reply risks from one observer's public pool.

    The support flags are conservative physical checks, separate from soft
    historical evidence. Probabilities remain heuristic estimates; ``any``
    uses the existing independence approximation to combine the two risks.
    Ordinary replies condition owner locks exactly for singles and small hand
    spaces; larger grouped estimates remain approximate. No target card face
    is inspected.
    """
    target = state["players"].get(opponent_id, {})
    hand_count = len(target.get("hand", []))
    if target.get("finished") or hand_count <= 0:
        return {"same_type": 0.0, "bomb": 0.0, "any": 0.0,
                "same_type_possible": False, "bomb_possible": False}
    level_rank = state["level_rank"]
    unknown_cards = _lead_unknown_pool_cards(state, observer_id)
    rank_counts: Dict[int, int] = {}
    joker_counts = {"small": 0, "big": 0}
    wild_count = 0
    for card in unknown_cards:
        if _is_joker(card):
            joker_counts[card["joker"]] += 1
        elif _is_wild(card, level_rank):
            wild_count += 1
        else:
            rank = card["rank"]
            rank_counts[rank] = rank_counts.get(rank, 0) + 1
    unknown_total = len(unknown_cards)
    same_type_possible = combo.get("type") not in BOMB_TYPES and _public_pool_supports_same_type_reply(
        unknown_cards, hand_count, level_rank, combo
    )
    if same_type_possible:
        conditioned = _owner_conditioned_same_type_reply_probability(
            state, opponent_id, combo, unknown_cards
        )
        if conditioned is not None:
            same_type_possible = conditioned > 0.0
    bomb_possible = _public_pool_supports_bomb_reply(unknown_cards, hand_count, level_rank)
    same_type = _opponent_same_type_reply_probability(
        state, opponent_id, combo, unknown_total, rank_counts, wild_count, unknown_cards
    ) if same_type_possible else 0.0
    if not bomb_possible:
        bomb = 0.0
    elif combo.get("type") in BOMB_TYPES:
        bomb = _opponent_overbomb_reply_probability(
            state, opponent_id, combo, unknown_total, rank_counts, joker_counts, unknown_cards
        )
    else:
        bomb = _opponent_bomb_reply_probability(
            state, opponent_id, combo, unknown_total, rank_counts, joker_counts, unknown_cards
        )
    return {"same_type": same_type, "bomb": bomb,
            "any": 1.0 - (1.0 - same_type) * (1.0 - bomb),
            "same_type_possible": same_type_possible, "bomb_possible": bomb_possible}


def _overbomb_events(pool: List[Dict], combo: Dict, level_rank: int, config: Dict) -> List[Tuple]:
    """All beating bomb families, represented by disjoint card groups.

    Each group contributes up to its cap toward an event's required count.
    This counts physical copies and wild substitutions without enumerating
    every equivalent play. Different events may overlap.
    """
    if combo.get("type") == "heavenly":
        return []
    info = _hand_info(pool, level_rank)
    wilds = frozenset(info["wild_cards"])
    events = []
    for rank, ids in info["normals_by_rank"].items():
        for uses_wild in (False, True):
            for size in range(4, min(10, len(ids) + (len(wilds) if uses_wild else 0)) + 1):
                challenger = {"type": "bomb", "size": size, "tier": _bomb_tier_for_size(size),
                              "rank_value": _point_order_value(rank, level_rank), "uses_wild": uses_wild}
                if _compare_combos(combo, challenger, level_rank, config):
                    groups = [(frozenset(ids), size)]
                    if uses_wild:
                        groups.append((wilds, 2))
                    events.append((tuple(groups), size))
                    break
    for suit_map in info["normals_by_suit"].values():
        for sequence, high in _CORE.STRAIGHT_SEQUENCES:
            challenger = {"type": "straight_flush", "size": 5, "tier": 3, "high_value": high}
            if not _compare_combos(combo, challenger, level_rank, config):
                continue
            groups = [(frozenset(suit_map.get(rank, [])), 1) for rank in sequence]
            groups.append((wilds, 2))
            if sum(min(len(ids), cap) for ids, cap in groups) >= 5:
                events.append((tuple(groups), 5))
    if len(info["jokers_small"]) >= 2 and len(info["jokers_big"]) >= 2:
        events.append((((frozenset(info["jokers_small"]), 2),
                        (frozenset(info["jokers_big"]), 2)), 4))
    # A natural bomb event is contained in its same-size wild-capable event.
    return [event for event in dict.fromkeys(events)
            if not any(event != other and event[1] == other[1]
                       and set(event[0]) < set(other[0]) for other in events)]


def _bomb_event_draw_probability(event: Tuple, free: frozenset, locked: frozenset, draws: int) -> float:
    """Exact marginal of one bomb family under uniform draws and owner locks."""
    groups, need = event
    if sum(min(len(ids & (free | locked)), cap) for ids, cap in groups) < need:
        return 0.0
    ways = {(0, 0): 1}
    grouped_free = 0
    for ids, cap in groups:
        count = len(ids & free)
        fixed = len(ids & locked)
        grouped_free += count
        updated = {}
        for (used, hits), weight in ways.items():
            for take in range(min(count, draws - used) + 1):
                key = (used + take, min(need, hits + min(cap, fixed + take)))
                updated[key] = updated.get(key, 0) + weight * math.comb(count, take)
        ways = updated
    others = len(free) - grouped_free
    successes = sum(weight * math.comb(others, draws - used)
                    for (used, hits), weight in ways.items()
                    if hits == need and 0 <= draws - used <= others)
    return successes / math.comb(len(free), draws)


def _public_overbomb_profile_from_pool(state: Dict, target_id: str, combo: Dict, pool: List[Dict]) -> Dict:
    """Physical overbomb risk and witnesses; no server-side hidden faces.

    Small pools use the exact event union. Larger pools combine exact event
    marginals with an independence approximation. Witnesses are stress cases,
    never additional posterior samples or evidence of their frequency.
    """
    count = len(state["players"].get(target_id, {}).get("hand", []))
    owners = {str(cid): owner for cid, owner in (state.get("known_card_owners") or {}).items()}
    pool = [card for card in pool if owners.get(str(card["id"]), target_id) == target_id]
    locked = frozenset(card["id"] for card in pool if owners.get(str(card["id"])) == target_id)
    free = frozenset(card["id"] for card in pool) - locked
    draws = count - len(locked)
    empty = {"probability": 0.0, "possible": False, "witnesses": (), "method": "exact"}
    if (count < 4 or not 0 <= draws <= len(free)
            or state["players"].get(target_id, {}).get("finished")):
        return empty
    key = (target_id, count, state["level_rank"], tuple(sorted(combo.items())),
           bool(state.get("config", {}).get("hard_bomb_beats_soft")),
           tuple(sorted((card["id"], card.get("rank"), card.get("suit"), card.get("joker")) for card in pool)),
           tuple(sorted(locked)))
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("public_overbomb", {})
    if key in cache:
        return cache[key]
    events = _overbomb_events(pool, combo, state["level_rank"], state.get("config", {}))
    probabilities = []
    witnesses = []
    possible_events = []
    for event in events:
        probability = _bomb_event_draw_probability(event, free, locked, draws)
        if probability <= 0.0:
            continue
        probabilities.append(probability)
        possible_events.append(event)
        groups, need = event
        # Prefer locked cards so every witness fits a complete target hand.
        contributions = [cid for ids, cap in groups
                         for cid in sorted(ids, key=lambda cid: (cid not in locked, cid))[:cap]]
        witness = tuple(sorted(sorted(contributions, key=lambda cid: (cid not in locked, cid))[:need]))
        witnesses.append(witness)
    if not probabilities:
        cache[key] = empty
        return empty
    total = math.comb(len(free), draws)
    if total <= 2048 and len(possible_events) > 1:
        hits = 0
        for drawn in itertools.combinations(sorted(free), draws):
            hand_ids = locked | frozenset(drawn)
            hits += any(sum(min(cap, len(ids & hand_ids)) for ids, cap in groups) >= need
                        for groups, need in possible_events)
        probability = hits / total
        method = "exact"
    else:
        probability = _aggregate_event_probability(probabilities)
        method = "exact" if len(probabilities) == 1 else "event_marginals"
    result = {"probability": probability, "possible": True,
              "witnesses": tuple(dict.fromkeys(witnesses)), "method": method}
    cache[key] = result
    return result


def _opponent_overbomb_reply_probability(
    state: Dict,
    opponent_id: str,
    combo: Dict,
    unknown_total: int,
    rank_counts: Dict[int, int],
    joker_counts: Dict[str, int],
    unknown_cards: Optional[List[Dict]] = None,
) -> float:
    combo_type = combo.get("type")
    if combo_type not in BOMB_TYPES or combo_type == "heavenly":
        return 0.0
    hand_count = len(state["players"].get(opponent_id, {}).get("hand", []))
    if hand_count <= 0:
        return 0.0
    if hand_count == 4 and unknown_cards is not None:
        profile = _four_card_bomb_finish_profile_from_pool(state, opponent_id, unknown_cards)
        return _four_card_bomb_reply_probability(profile, combo, state["level_rank"], state.get("config", {}))
    if unknown_cards is not None:
        tail_probability = 0.0
        if 5 <= hand_count <= 6:
            tail = _retained_bomb_finish_profile_from_pool(state, opponent_id, unknown_cards)
            tail_probability = _four_card_bomb_reply_probability(
                tail, combo, state["level_rank"], state.get("config", {})
            )
        physical = _public_overbomb_profile_from_pool(state, opponent_id, combo, unknown_cards)
        if not physical["possible"]:
            return 0.0
        known_ids = {str(cid) for cid in (state.get("known_card_owners") or {})}
        if physical["probability"] >= 1.0 or any(str(card["id"]) in known_ids for card in unknown_cards):
            # The legacy six-card shape sampler does not condition on owner
            # locks. Keep the conditioned physical estimate in those cases.
            return max(tail_probability, physical["probability"])
        short_reply = _short_hand_structured_reply_breakdown(state, opponent_id, combo, unknown_cards)
        if short_reply is not None:
            # A small history-conditioned panel can miss a rare legal bomb.
            # Keep physical support in the prior, just as ordinary replies do.
            return max(tail_probability, 0.75 * short_reply["overbomb"] + 0.25 * physical["probability"])
        return max(tail_probability, physical["probability"])

    level_rank = state["level_rank"]
    revealed_caps = _public_revealed_rank_caps_for_target(state, opponent_id)
    size = int(combo.get("size") or 0)

    def kind_probs(needed_for_rank) -> List[float]:
        probs: List[float] = []
        for rank in range(2, 15):
            needed = needed_for_rank(rank)
            if needed is None or needed > hand_count:
                continue
            available = min(rank_counts.get(rank, 0), max(0, revealed_caps.get(rank, 8)))
            if available >= needed:
                probs.append(_hypergeom_at_least(unknown_total, available, hand_count, needed))
        return probs

    if combo_type == "bomb" and size >= 4:
        threshold = combo.get("rank_value", 0)
        # Bombs rank by size first: the same size needs a higher rank, while
        # one more card of any rank beats this bomb outright.
        probs = kind_probs(
            lambda rank: size if _point_order_value(rank, level_rank) > threshold else size + 1
        )
        overbomb_prob = _aggregate_event_probability(probs)
    elif combo_type == "straight_flush":
        # Legacy rank-only callers cannot describe suits or wild substitutions;
        # the full public-card path above includes those beating families.
        overbomb_prob = _aggregate_event_probability(kind_probs(lambda rank: 6))
    else:
        overbomb_prob = 0.0

    heavenly_prob = 0.0
    if joker_counts.get("small", 0) >= 2 and joker_counts.get("big", 0) >= 2:
        heavenly_prob = _hypergeom_at_least(unknown_total, 4, hand_count, 4)

    return min(1.0, overbomb_prob + heavenly_prob * 0.85)


def _bomb_closeout_stress_risk(
    state: Dict, player_id: str, combo: Dict, remaining: List[Dict],
) -> bool:
    """Check rare physical counterexamples to a fragile bomb-then-finish plan.

    This is a bounded robustness check, not another probability sample. It
    discounts stacked tempo rewards only; it does not veto a necessary bomb.
    """
    if (not state.get("current_trick") or combo.get("type") not in BOMB_TYPES
            or not remaining or len(remaining) > 6):
        return False
    level_rank = state["level_rank"]
    config = state.get("config", {})
    followup = _evaluate_combo(remaining, level_rank, config)
    if not followup or followup.get("type") in BOMB_TYPES:
        return False
    pool = _lead_unknown_pool_cards(state, player_id)
    pool_map = _map_hand_by_id(pool)
    owners = {str(cid): owner for cid, owner in (state.get("known_card_owners") or {}).items()}
    opponents = [pid for pid in state["turn_order"]
                 if _team_of(state, pid) != _team_of(state, player_id)
                 and not state["players"][pid].get("finished")]
    for opponent in opponents:
        count = len(state["players"][opponent]["hand"])
        if count > 8:
            continue
        profile = _public_overbomb_profile_from_pool(state, opponent, combo, pool)
        for witness in profile["witnesses"]:
            # The family witness is a legal physical bomb in at least one
            # allocation respecting public ownership and remaining counts.
            reply = _evaluate_combo([pool_map[cid] for cid in witness], level_rank, config)
            if not reply or not _compare_combos(combo, reply, level_rank, config):
                continue
            if count == len(witness):
                return True
            for pid in opponents:
                rest_pool = [card for card in pool if card["id"] not in witness
                             and owners.get(str(card["id"]), pid) == pid]
                rest_count = len(state["players"][pid]["hand"]) - (len(witness) if pid == opponent else 0)
                if _public_pool_supports_same_type_reply(rest_pool, rest_count, level_rank, followup):
                    return True
    return False


def _opponent_followup_reply_bias(state: Dict, opponent_id: str, combo: Dict) -> float:
    combo_type = combo.get("type") or ""
    profile = _public_history_profile_for_target(state, opponent_id)
    confidence = profile.get("confidence", 0.0)
    if confidence <= 0.0:
        return 0.0

    bias = 0.0
    if combo_type == "single":
        bias += profile.get("single_lane", 0.0) * 0.03
        bias += profile.get("control_revealed", 0.0) * 0.02
    elif combo_type == "pair":
        bias += profile.get("pair_lane", 0.0) * 0.04
    elif combo_type == "three":
        bias += profile.get("three_lane", 0.0) * 0.045
    elif combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        bias += profile.get("structure_lane", 0.0) * 0.06
        bias += profile.get("pair_lane", 0.0) * 0.018
        bias += profile.get("three_lane", 0.0) * 0.018
    if profile.get("last_hand_after", 99.0) <= 6:
        bias += 0.05
    return min(0.28, bias * min(1.0, 0.55 + confidence * 0.7))


def _bomb_closeout_bases(state: Dict, player_id: str, cards: List[int]) -> List[List[int]]:
    """Find comparable bomb allocations without discarding a team handoff."""
    trick = state.get("current_trick") or {}
    current = trick.get("combo") or {}
    if (current.get("type") not in BOMB_TYPES
            or _team_of(state, trick.get("player_id")) == _team_of(state, player_id)
            or len(cards) < 5):
        return []
    hand = state["players"][player_id]["hand"]
    level_rank = state["level_rank"]
    config = state.get("config", {})
    hand_map = _map_hand_by_id(hand)
    played = [hand_map[cid] for cid in cards if cid in hand_map]
    wilds = [card["id"] for card in played if _is_wild(card, level_rank)]
    if not wilds or len(played) != len(cards):
        return []
    combo = _evaluate_combo(played, level_rank, config)
    tail = _evaluate_combo(_remove_cards(hand, cards), level_rank, config)
    if (not combo or combo.get("type") != "bomb"
            or not tail or tail.get("type") in BOMB_TYPES
            or not _compare_combos(current, combo, level_rank, config)):
        return []
    bases = []
    for count in range(1, len(wilds) + 1):
        for removed in itertools.combinations(wilds, count):
            base = [cid for cid in cards if cid not in removed]
            base_combo = _evaluate_combo([hand_map[cid] for cid in base], level_rank, config)
            if (not base_combo or base_combo.get("type") != "bomb"
                    or base_combo.get("rank_value") != combo.get("rank_value")
                    or not _compare_combos(current, base_combo, level_rank, config)
                    or not _compare_combos(base_combo, combo, level_rank, config)):
                continue
            base_tail = _evaluate_combo(_remove_cards(hand, base), level_rank, config)
            if base_tail and base_tail.get("type") not in BOMB_TYPES:
                if not state.get("finish_order") and base_tail.get("type") != tail.get("type"):
                    pool = _lead_unknown_pool_cards(state, player_id)
                    opponents = [actor for actor in state["turn_order"]
                                 if _team_of(state, actor) != _team_of(state, player_id)
                                 and not state["players"][actor].get("finished")]
                    if not any(_public_overbomb_profile_from_pool(state, actor, base_combo, pool)["possible"]
                               for actor in opponents):
                        continue
                bases.append(base)
    return bases


def _prefer_bomb_closeout_upgrade(state: Dict, player_id: str, cards: List[int]) -> List[int]:
    """Keep search/model selection consistent with two-play bomb allocation."""
    if not cards or len(cards) < 4:
        return cards
    hand = state["players"][player_id]["hand"]
    wilds = [card["id"] for card in hand
             if card["id"] not in cards and _is_wild(card, state["level_rank"])]
    for count in range(len(wilds), 0, -1):
        for added in itertools.combinations(wilds, count):
            upgraded = cards + list(added)
            if any(_cards_key(base) == _cards_key(cards)
                   for base in _bomb_closeout_bases(state, player_id, upgraded)):
                if _blacklist_separate_value(state):
                    # The allocation floor promises this much raw benefit. A
                    # final rewrite must still pay any additional policy cost.
                    before = -sum(_blacklist_action_components(state, player_id, cards).values())
                    after = -sum(_blacklist_action_components(state, player_id, upgraded).values())
                    if 0.5 * len(added) < after - before:
                        continue
                return upgraded
    return cards


def _bomb_response_closeout_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
    remaining: List[Dict],
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or combo.get("type") not in BOMB_TYPES or not remaining:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0

    level_rank = state["level_rank"]
    config = state.get("config", {})
    seen_count = len(state.get("seen_cards", []) or [])
    active_opponents = [
        pid
        for pid in state["turn_order"]
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    history_confidence = max(
        (_public_history_profile_for_target(state, opp).get("confidence", 0.0) for opp in active_opponents),
        default=0.0,
    )
    if seen_count < 12 and history_confidence < 0.55:
        return 0.0

    # Winning this bomb trick supplies the final lead. Once that whole hand is
    # played its finish rank is recorded immediately; it need not beat replies.
    # Recognize the residual combo directly, without another lead search.
    followup_combo = _evaluate_combo(remaining, level_rank, config)
    if not followup_combo:
        return 0.0

    unknown_cards = _lead_unknown_pool_cards(state, player_id)
    unknown_total, rank_counts, _wild_count, joker_counts = _lead_unknown_pool_profile(state, player_id)
    if not active_opponents:
        return 0.0

    bomb_hold_prob = 1.0
    for opp in active_opponents:
        overbomb_prob = _opponent_overbomb_reply_probability(
            state,
            opp,
            combo,
            unknown_total,
            rank_counts,
            joker_counts,
            unknown_cards=unknown_cards,
        )
        bomb_hold_prob *= max(0.0, 1.0 - overbomb_prob)

    closeout_prob = bomb_hold_prob
    if closeout_prob <= 0.0:
        return 0.0

    combo_type = followup_combo.get("type") or ""
    if combo_type in ("three_pairs", "steel_plate", "straight", "full_house"):
        base = 30.0
    elif combo_type in ("pair", "three"):
        base = 22.0
    else:
        base = 14.0
    if len(remaining) <= 6:
        base += 4.0
    return closeout_prob * base


def _lead_retake_control_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
) -> float:
    if state.get("current_trick"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    remaining = _remove_cards(hand, cards)
    if not remaining:
        return 0.0

    level_rank = state["level_rank"]
    if combo is None:
        hand_map = _map_hand_by_id(hand)
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
    combo_type = (combo or {}).get("type") or ""

    single_values = sorted(
        (_single_order_value(card, level_rank) for card in remaining),
        reverse=True,
    )
    if not single_values:
        return 0.0

    best_single = single_values[0]
    second_single = single_values[1] if len(single_values) >= 2 else 0
    decomp = _hand_decomposition_summary(remaining, level_rank)

    bonus = 0.0
    if best_single >= TOP_SINGLE_VALUE_MIN:
        bonus += 4.8
    elif best_single >= PREMIUM_SINGLE_VALUE_MIN:
        bonus += 3.4
    elif best_single >= HIGH_CONTROL_SINGLE_VALUE_MIN:
        bonus += 2.2
    elif best_single >= CONTROL_SINGLE_VALUE_MIN:
        bonus += 1.1

    if second_single >= PREMIUM_SINGLE_VALUE_MIN:
        bonus += 2.1
    elif second_single >= HIGH_CONTROL_SINGLE_VALUE_MIN:
        bonus += 1.2
    elif second_single >= CONTROL_SINGLE_VALUE_MIN:
        bonus += 0.6

    bonus += min(2.0, _control_card_score(remaining, level_rank) * 0.16)
    bonus += min(1.8, decomp.get("bomb_turns", 0.0) * 0.55)
    if combo is not None:
        bonus += min(1.8, max(0.0, _lead_same_type_reentry_bonus(state, player_id, cards, combo)) * 0.24)

    active_opponents = [
        pid
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    if active_opponents:
        min_opp = min(len(state["players"][pid]["hand"]) for pid in active_opponents)
        if min_opp <= 1:
            return 0.0
        elif min_opp <= 2:
            bonus *= 0.22
        elif min_opp <= 3:
            bonus *= 0.4
        elif min_opp <= 5:
            bonus *= 0.68

    type_scale = {
        "single": 1.0,
        "pair": 0.72,
        "three": 0.48,
        "full_house": 0.0,
        "straight": 0.0,
        "three_pairs": 0.0,
        "steel_plate": 0.0,
    }.get(combo_type, 0.0)
    bonus *= type_scale
    if combo_type == "single":
        bonus *= _lead_single_control_stock_scale(
            state,
            player_id,
            cards,
            combo or {},
        )
    escape_penalty = _lead_short_escape_window_penalty(state, player_id, cards, combo)
    if escape_penalty > 0.001:
        bonus *= 0.08
    if combo_type == "single" and _opening_safe_structured_leads(state, player_id, cards):
        bonus *= 0.14
    elif combo_type in ("pair", "three") and _opening_safe_structured_leads(state, player_id, cards):
        bonus *= 0.55

    return max(0.0, min(9.5, bonus))


def _lead_teammate_finish_bonus(state: Dict, player_id: str, cards: List[int], combo: Dict) -> float:
    """A public guaranteed finish before the opponent acts secures second place."""
    if state.get("current_trick") or not cards or combo.get("type") != "single":
        return 0.0
    finish_order = state.get("finish_order") or []
    if len(finish_order) != 1 or _team_of(state, finish_order[0]) == _team_of(state, player_id):
        return 0.0
    teammate = _teammate_of(state, player_id)
    if not teammate or _next_active_after(state, player_id) != teammate:
        return 0.0
    distribution = _target_single_value_distribution(state, player_id, teammate)
    if distribution and all(value > combo.get("rank_value", 0) for value, _probability in distribution):
        return 100.0
    return 0.0


def _lead_closeout_reply_penalty(
    state: Dict, player_id: str, cards: List[int], combo: Dict,
) -> float:
    """Price ordinary replies that leave an enemy one play from a one-two finish."""
    combo_type = combo.get("type")
    if (not _critical_enemy_closeout_lead(state, player_id) or not cards
            or combo_type not in ("single", "pair", "three", "full_house", "straight", "three_pairs", "steel_plate")):
        return 0.0
    if _lead_teammate_finish_bonus(state, player_id, cards, combo):
        # The teammate finishes first in this response window; the enemy can
        # no longer take second place, even if its cards beat this lead later.
        return 0.0
    opponents = [
        opponent_id for opponent_id in state.get("turn_order", [])
        if _team_of(state, opponent_id) != _team_of(state, player_id)
        and not state["players"][opponent_id].get("finished")
        and opponent_id not in state.get("finish_order", [])
        and 1 <= len(state["players"][opponent_id].get("hand", [])) - len(cards) <= 2
    ]
    if not opponents:
        return 0.0
    remaining = _remove_cards(state["players"][player_id]["hand"], cards)
    if not remaining:
        return 0.0

    level_rank = state["level_rank"]
    config = state.get("config", {})
    unknown_cards = _lead_unknown_pool_cards(state, player_id)
    unknown_total, rank_counts, wild_count, _jokers = _lead_unknown_pool_profile(state, player_id)
    followup_value = _max_combo_value_for_hand(remaining, level_rank, combo_type, config)
    has_bomb = bool(_find_bomb_candidates(remaining, level_rank))
    penalties = []
    for opponent_id in opponents:
        hand_count = len(state["players"][opponent_id]["hand"])
        tail_count = hand_count - len(cards)
        if has_bomb:
            continue
        reply_threshold = dict(combo)
        if followup_value is not None:
            value_key = "high_value" if combo_type in ("straight", "three_pairs", "steel_plate") else "rank_value"
            reply_threshold[value_key] = max(combo.get(value_key, 0), followup_value - 1)
        reply_probability = _opponent_same_type_reply_probability(
            state, opponent_id, reply_threshold, unknown_total, rank_counts, wild_count,
            unknown_cards=unknown_cards,
        )
        severity = 72.0 + (2 - tail_count) * 8.0
        penalties.append(reply_probability * severity)
    return min(80.0, sum(penalties))


def _lead_initiative_retention_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0

    combo_type = combo.get("type") or ""
    if combo_type not in ("three", "full_house", "straight", "three_pairs", "steel_plate"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    level_rank = state["level_rank"]
    if not play_cards:
        return 0.0
    if _cards_use_special_material(play_cards, level_rank):
        return 0.0

    remaining = _remove_cards(hand, cards)
    if not remaining or len(play_cards) >= len(hand):
        return 0.0

    opponents = [
        pid
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    if not opponents:
        return 0.0

    unknown_cards = _lead_unknown_pool_cards(state, player_id)
    unknown_total, rank_counts, wild_count, joker_counts = _lead_unknown_pool_profile(state, player_id)
    if unknown_total <= 0:
        return 0.0

    opponent_reply_probs = []
    same_type_reply = 0.0
    for opponent_id in opponents:
        same_type_prob = _opponent_same_type_reply_probability(
            state,
            opponent_id,
            combo,
            unknown_total,
            rank_counts,
            wild_count,
            unknown_cards=unknown_cards,
        )
        bomb_prob = _opponent_bomb_reply_probability(
            state,
            opponent_id,
            combo,
            unknown_total,
            rank_counts,
            joker_counts,
            unknown_cards=unknown_cards,
        )
        same_type_reply = max(same_type_reply, same_type_prob)
        opponent_reply_probs.append(1.0 - (1.0 - same_type_prob) * (1.0 - bomb_prob))

    any_reply = _aggregate_event_probability(opponent_reply_probs)
    hold_prob = max(0.0, 1.0 - any_reply)

    after = _hand_decomposition_summary(remaining, level_rank)
    same_type_reentry = _lead_same_type_reentry_bonus(state, player_id, cards, combo)
    control_stock = _control_card_score(remaining, level_rank)
    combo_value = _combo_numeric_value(combo)
    low_structure_anchor = {
        "full_house": 52,
        "straight": 11,
        "three_pairs": 5,
        "steel_plate": 4,
    }.get(combo_type, 0)
    structure_is_low = combo_value <= low_structure_anchor
    reentry_weight = 1.0
    if combo_type == "full_house" and structure_is_low and hold_prob < 0.4:
        reentry_weight = 0.72
        if hold_prob < 0.32:
            reentry_weight *= 0.75
    recovery = 0.0
    if same_type_reentry > 0.0:
        recovery += min(0.55, same_type_reentry / 7.0) * reentry_weight
    if control_stock > 0.0:
        recovery += min(0.28, control_stock / 16.0)
    if after.get("bomb_turns", 0.0) > 0.0:
        recovery += min(0.22, after.get("bomb_turns", 0.0) * 0.16)
    if after.get("control_singles", 0.0) > 0.0:
        recovery += min(0.16, after.get("control_singles", 0.0) * 0.07)
    recovery += min(0.4, _lead_retake_control_bonus(state, player_id, cards, combo) * 0.07)
    recovery = min(1.0, recovery)

    score = (hold_prob - 0.5) * 18.0
    score += (recovery - 0.42) * any_reply * 6.0
    if same_type_reply >= 0.58 and recovery < 0.45:
        score -= (same_type_reply - 0.58) * 10.5
    if hold_prob >= 0.62:
        score += min(3.4, (hold_prob - 0.62) * 7.5)
    if any_reply >= 0.7:
        score -= min(4.2, (any_reply - 0.7) * 11.0)
    if hold_prob < 0.14 and any_reply >= 0.86 and recovery < 0.9:
        score -= min(2.6, (0.16 - hold_prob) * 8.0 + (any_reply - 0.86) * 7.0)
    if combo_type == "full_house":
        independent_retake = 0.0
        independent_retake += min(0.48, control_stock / 10.0)
        independent_retake += min(0.32, after.get("bomb_turns", 0.0) * 0.18)
        independent_retake += min(0.18, after.get("control_singles", 0.0) * 0.08)
        if structure_is_low and hold_prob < 0.42 and independent_retake < 0.32:
            score -= (0.46 - hold_prob) * 20.0
        if structure_is_low and hold_prob < 0.35 and independent_retake < 0.28:
            score -= (0.4 - hold_prob) * 18.0
        if structure_is_low and any_reply >= 0.68 and independent_retake < 0.32:
            score -= (any_reply - 0.62) * (9.0 + max(0.0, 0.38 - independent_retake) * 10.0)
        if structure_is_low and same_type_reentry > 0.0 and independent_retake < 0.28:
            score -= min(4.8, same_type_reentry * 0.28 + max(0.0, 0.42 - independent_retake) * 5.2)
    if combo_type == "pair":
        return max(-4.5, min(0.0, score * 0.7))
    if combo_type == "straight" and after.get("group_turns", 0.0) >= 3.0:
        active_players = sum(
            1
            for pid in state.get("turn_order", [])
            if not state["players"][pid]["finished"]
        )
        remaining_pairs = sum(1 for count in _rank_count_map(remaining, level_rank).values() if count >= 2)
        if active_players <= 3 and remaining_pairs >= 3:
            score = max(-1.0, score)
    return max(-10.5, min(9.5, score))


def _lead_short_opponent_breakup_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0

    combo_type = combo.get("type") or ""
    if combo_type not in ("full_house", "straight", "three_pairs", "steel_plate"):
        return 0.0

    opponents = [
        pid
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, player_id)
        and not state["players"][pid]["finished"]
        and len(state["players"][pid]["hand"]) <= 6
    ]
    if not opponents:
        return 0.0

    hand = state["players"][player_id]["hand"]
    remaining = _remove_cards(hand, cards)
    if not remaining:
        return 0.0

    level_rank = state["level_rank"]
    config = state.get("config", {})
    after = _hand_decomposition_summary(remaining, level_rank)
    current_recovery = 0.0
    current_recovery += min(0.85, _control_card_score(remaining, level_rank) / 16.0)
    current_recovery += min(0.75, _lead_same_type_reentry_bonus(state, player_id, cards, combo) / 6.0)
    if after.get("group_turns", 0.0) > 0.0:
        current_recovery += min(0.45, after.get("group_turns", 0.0) * 0.12)
    if after.get("bomb_turns", 0.0) > 0.0:
        current_recovery += min(0.35, after.get("bomb_turns", 0.0) * 0.18)

    unknown_cards = _lead_unknown_pool_cards(state, player_id)
    unknown_total, rank_counts, wild_count, joker_counts = _lead_unknown_pool_profile(state, player_id)
    current_reply = 0.0
    for opponent_id in opponents:
        same_type_prob = _opponent_same_type_reply_probability(
            state,
            opponent_id,
            combo,
            unknown_total,
            rank_counts,
            wild_count,
            unknown_cards=unknown_cards,
        )
        bomb_prob = _opponent_bomb_reply_probability(
            state,
            opponent_id,
            combo,
            unknown_total,
            rank_counts,
            joker_counts,
            unknown_cards=unknown_cards,
        )
        reply_prob = 1.0 - (1.0 - same_type_prob) * (1.0 - bomb_prob)
        reply_prob = min(1.0, reply_prob + _opponent_followup_reply_bias(state, opponent_id, combo))
        current_reply = max(current_reply, reply_prob)
    if current_reply < 0.12:
        return 0.0

    hand_map = _map_hand_by_id(hand)
    current_key = tuple(sorted(cards))
    best_alt_value = None
    best_alt_reply = None
    best_alt_recovery = None
    for option in _list_hint_options(state, player_id):
        if tuple(sorted(option)) == current_key:
            continue
        play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        alt_combo = _evaluate_combo(play_cards, level_rank, config)
        if not alt_combo or alt_combo.get("type") not in ("single", "pair", "three"):
            continue

        alt_remaining = _remove_cards(hand, option)
        if not alt_remaining:
            continue
        alt_after = _hand_decomposition_summary(alt_remaining, level_rank)
        alt_reply = 0.0
        for opponent_id in opponents:
            same_type_prob = _opponent_same_type_reply_probability(
                state,
                opponent_id,
                alt_combo,
                unknown_total,
                rank_counts,
                wild_count,
                unknown_cards=unknown_cards,
            )
            bomb_prob = _opponent_bomb_reply_probability(
                state,
                opponent_id,
                alt_combo,
                unknown_total,
                rank_counts,
                joker_counts,
                unknown_cards=unknown_cards,
            )
            reply_prob = 1.0 - (1.0 - same_type_prob) * (1.0 - bomb_prob)
            reply_prob = min(1.0, reply_prob + _opponent_followup_reply_bias(state, opponent_id, alt_combo))
            alt_reply = max(alt_reply, reply_prob)

        alt_recovery = 0.0
        alt_recovery += min(0.95, _control_card_score(alt_remaining, level_rank) / 15.0)
        alt_recovery += min(0.8, _lead_same_type_reentry_bonus(state, player_id, option, alt_combo) / 5.5)
        if alt_after.get("group_turns", 0.0) > 0.0:
            alt_recovery += min(0.55, alt_after.get("group_turns", 0.0) * 0.14)
        if alt_after.get("bomb_turns", 0.0) > 0.0:
            alt_recovery += min(0.38, alt_after.get("bomb_turns", 0.0) * 0.18)
        if alt_combo.get("type") == "single":
            value = alt_combo.get("rank_value", 0)
            if value <= LOW_SINGLE_VALUE_MAX:
                alt_recovery += 0.22
            elif value >= PREMIUM_SINGLE_VALUE_MIN:
                alt_recovery -= 0.1
        elif alt_combo.get("type") == "pair":
            alt_recovery += 0.18
        elif alt_combo.get("type") == "three":
            alt_recovery += 0.28

        alt_value = (current_reply - alt_reply) * 12.0 + alt_recovery * 2.6 - current_recovery * 1.4
        if best_alt_value is None or alt_value > best_alt_value:
            best_alt_value = alt_value
            best_alt_reply = alt_reply
            best_alt_recovery = alt_recovery

    if best_alt_value is None or best_alt_reply is None or best_alt_recovery is None:
        return 0.0
    if best_alt_reply > current_reply + 0.02:
        return 0.0
    if best_alt_recovery < 0.45:
        return 0.0

    risk_edge = max(0.0, current_reply - best_alt_reply)
    recovery_edge = max(0.0, best_alt_recovery - current_recovery)
    penalty = 0.45 + risk_edge * 3.4 + recovery_edge * 0.9
    penalty += max(0.0, best_alt_value) * 0.14
    if combo_type == "full_house":
        penalty += 0.3
    elif combo_type in ("three_pairs", "steel_plate"):
        penalty += 0.18
    return max(0.0, min(2.6, penalty))


def _opening_safe_group_leads(
    state: Dict,
    player_id: str,
    exclude_cards: Optional[List[int]] = None,
) -> List[Tuple[List[int], Dict]]:
    hand = state["players"][player_id]["hand"]
    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    exclude_key = tuple(sorted(exclude_cards or []))
    eval_cache = state.setdefault("_ai_eval_cache", {})
    result_cache = eval_cache.setdefault("opening_safe_group_leads", {})
    cache_key = (
        player_id,
        level_rank,
        tuple(sorted(card["id"] for card in hand)),
        exclude_key,
    )
    cached = result_cache.get(cache_key)
    if cached is not None:
        return [(list(cards), dict(combo)) for cards, combo in cached]
    options: List[Tuple[List[int], Dict]] = []
    for size, max_value in ((2, LOW_SINGLE_VALUE_MAX), (3, 56)):
        for cards in _list_rank_group_options(hand, level_rank, 0, size):
            if tuple(sorted(cards)) == exclude_key:
                continue
            play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
            combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
            if not combo or combo.get("type") not in ("pair", "three"):
                continue
            if _cards_use_special_material(play_cards, level_rank):
                continue
            if _combo_numeric_value(combo) > max_value:
                continue
            if _group_fragment_penalty(hand, cards, level_rank, combo) > 1.2:
                continue
            if _control_group_break_penalty(hand, cards, level_rank) > 1.2:
                continue
            options.append((cards, combo))
    result_cache[cache_key] = [(list(cards), dict(combo)) for cards, combo in options]
    return options


def _opening_safe_structured_leads(
    state: Dict,
    player_id: str,
    exclude_cards: Optional[List[int]] = None,
) -> List[Tuple[List[int], Dict]]:
    hand = state["players"][player_id]["hand"]
    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    exclude_key = tuple(sorted(exclude_cards or []))
    eval_cache = state.setdefault("_ai_eval_cache", {})
    result_cache = eval_cache.setdefault("opening_safe_structured_leads", {})
    cache_key = (
        player_id,
        level_rank,
        tuple(sorted(card["id"] for card in hand)),
        exclude_key,
    )
    cached = result_cache.get(cache_key)
    if cached is not None:
        return [(list(cards), dict(combo)) for cards, combo in cached]
    options: List[Tuple[List[int], Dict]] = []
    specs = (
        (_list_straight_options, "straight", 10),
        (_list_three_pairs_options, "three_pairs", 6),
        (_list_steel_plate_options, "steel_plate", 6),
    )
    for builder, expected_type, max_value in specs:
        for cards in builder(hand, level_rank, 0):
            if tuple(sorted(cards)) == exclude_key:
                continue
            play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
            combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
            if not combo or combo.get("type") != expected_type:
                continue
            if _cards_use_special_material(play_cards, level_rank):
                continue
            if _combo_numeric_value(combo) > max_value:
                continue
            if _group_fragment_penalty(hand, cards, level_rank, combo) > 1.6:
                continue
            if _control_group_break_penalty(hand, cards, level_rank) > 2.6:
                continue
            options.append((cards, combo))
    result_cache[cache_key] = [(list(cards), dict(combo)) for cards, combo in options]
    return options


def _lead_opening_commitment_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 18:
        return 0.0
    active_counts = [
        len(state["players"][pid]["hand"])
        for pid in state.get("turn_order", [])
        if not state["players"][pid]["finished"]
    ]
    if not active_counts or min(active_counts) < 18:
        return 0.0

    combo_type = combo.get("type") or ""
    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    cheap_groups = _opening_safe_group_leads(state, player_id, cards)
    cheap_structures = _opening_safe_structured_leads(state, player_id, cards)
    low_pair_probe_exists = any(
        alt_combo.get("type") == "pair" and _combo_numeric_value(alt_combo) <= 55
        for _, alt_combo in cheap_groups
    )
    if combo_type in ("pair", "three"):
        if not cheap_groups:
            return 0.0
        combo_value = _combo_numeric_value(combo)
        uses_special = bool(combo.get("uses_wild"))
        if combo_type == "pair" and combo_value <= 58 and not uses_special:
            patience = 3.9 - max(0.0, combo_value - 50.0) * 0.48
            reserve_penalty = 0.0
            if cheap_structures and combo_value >= 55:
                reserve_penalty = min(5.8, 4.0 + max(0.0, combo_value - 55.0) * 0.8)
            return reserve_penalty - max(1.2, patience)
        if combo_type == "three" and combo_value <= 56 and not uses_special:
            patience = 2.8 - max(0.0, combo_value - 48.0) * 0.32
            reserve_penalty = 0.0
            if cheap_structures and combo_value >= 54:
                reserve_penalty = min(3.2, 1.6 + max(0.0, combo_value - 54.0) * 0.45)
            return reserve_penalty - max(0.9, patience)
        penalty = 0.0
        if combo_type == "pair":
            penalty += 2.2
            if combo_value >= 60:
                penalty += min(3.4, max(0.0, combo_value - 58) * 0.18)
        else:
            penalty += 3.6
            if combo_value >= 58:
                penalty += min(4.2, max(0.0, combo_value - 56) * 0.2)
            if low_pair_probe_exists and combo_value >= 58 and not uses_special:
                penalty += 8.5 + min(2.5, (combo_value - 58) * 0.24)
        if uses_special:
            penalty += 2.4 if combo_type == "pair" else 2.0
        return penalty

    if combo_type not in ("full_house", "straight", "three_pairs", "steel_plate"):
        return 0.0

    penalty = 0.0
    strategic_reserve_penalty = 0.0
    combo_value = _combo_numeric_value(combo)
    if cheap_groups:
        penalty += 7.8
        if combo_type == "full_house":
            penalty += 6.4
        else:
            penalty += 7.2
        if combo_type == "full_house" and low_pair_probe_exists and not combo.get("uses_wild") and combo_value >= 58:
            strategic_reserve_penalty += 18.0 + min(4.0, (combo_value - 58) * 0.32)
    if combo.get("uses_wild"):
        penalty += 3.8 if combo_type == "full_house" else 4.6
    if combo_type == "full_house" and combo_value >= 58:
        penalty += 1.2
    elif combo_type in ("straight", "three_pairs", "steel_plate") and combo_value >= 58:
        penalty += 1.8

    if combo_type == "straight":
        low_three_pairs_exists = any(
            alt_combo.get("type") == "three_pairs" and _combo_numeric_value(alt_combo) <= 6
            for _, alt_combo in cheap_structures
        )
        if low_three_pairs_exists and combo_value >= 13 and not combo.get("uses_wild"):
            # In early deep-hand positions, preserve premium natural straights when a low,
            # self-contained three-pairs lead can be spent to probe opponents first.
            strategic_reserve_penalty += 10.5 + min(1.8, (combo_value - 13) * 0.9)
    elif combo_type == "three_pairs":
        premium_straight_exists = False
        for alt_cards in _list_straight_options(hand, level_rank, 0):
            if tuple(sorted(alt_cards)) == tuple(sorted(cards)):
                continue
            alt_play_cards = [hand_map[cid] for cid in alt_cards if cid in hand_map]
            alt_combo = _evaluate_combo(alt_play_cards, level_rank, state.get("config", {}))
            if not alt_combo or alt_combo.get("type") != "straight":
                continue
            if _cards_use_special_material(alt_play_cards, level_rank):
                continue
            if _combo_numeric_value(alt_combo) >= 13:
                premium_straight_exists = True
                break
        if premium_straight_exists and combo_value <= 6 and not combo.get("uses_wild"):
            penalty = max(0.0, penalty - 3.6)
    elif combo_type == "full_house" and penalty > 0.0 and not combo.get("uses_wild"):
        same_type_reentry = _lead_same_type_reentry_bonus(state, player_id, cards, combo)
        if combo_value >= 52 and same_type_reentry >= 9.0:
            penalty = max(
                0.0,
                penalty - min(16.0, 14.0 + (combo_value - 52.0) * 2.5 + (same_type_reentry - 9.0) * 1.2),
            )

    if (
        penalty > 0.0
        and combo_type in ("straight", "three_pairs", "steel_plate")
        and play_cards
        and not _cards_use_special_material(play_cards, level_rank)
    ):
        before = _hand_decomposition_summary(hand, level_rank)
        after = _hand_decomposition_summary(_remove_cards(hand, cards), level_rank)
        shape_bonus = max(0.0, _lead_structure_efficiency_bonus(state, player_id, cards, combo))
        retention_bonus = _lead_initiative_retention_bonus(state, player_id, cards, combo)
        relief = min(6.2, shape_bonus * 1.65)
        if after.get("group_turns", 0.0) >= max(2.0, before.get("group_turns", 0.0) - 1.0):
            relief += 2.8
        if after.get("low_singles", 0.0) <= before.get("low_singles", 0.0):
            relief += 1.2
        if retention_bonus > -6.5:
            relief += min(3.6, (retention_bonus + 6.5) * 1.55)
        penalty = max(0.0, penalty - relief)
    if combo_type == "full_house":
        retention_penalty = max(0.0, -_lead_initiative_retention_bonus(state, player_id, cards, combo))
        low_commit_structure = combo_value <= 52
        if retention_penalty > 0.0 and low_commit_structure:
            penalty += min(8.0, retention_penalty * 0.95)
            if combo_type == "full_house" and combo_value <= 52:
                penalty += min(4.4, 1.8 + retention_penalty * 0.45)
    return penalty + strategic_reserve_penalty


def _lead_single_initiative_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
) -> float:
    hand = state["players"][player_id]["hand"]
    level_rank = state["level_rank"]
    if len(cards) != 1 or len(hand) <= 8:
        return 0.0
    hand_map = _map_hand_by_id(hand)
    card = hand_map.get(cards[0])
    if not card or _is_joker(card) or _is_wild(card, level_rank):
        return 0.0

    value = _single_order_value(card, level_rank)
    if value >= 60:
        return 0.0

    remaining = _remove_cards(hand, cards)
    if not remaining:
        return 0.0

    decomp = _hand_decomposition_summary(remaining, level_rank)
    plan_types = tuple(decomp.get("plan_types", ()))
    penalty = 1.2 + max(0.0, 58 - value) * 0.16
    if decomp.get("group_turns", 0.0) >= 2:
        penalty += 1.4
    if decomp.get("grouped_cards", 0.0) >= max(6.0, float(len(remaining) - 3)):
        penalty += 0.8
    if decomp.get("turns", float(len(remaining))) <= max(4.0, len(remaining) * 0.42):
        penalty += 0.7
    if plan_types and plan_types[0] in ("full_house", "three_pairs", "steel_plate", "straight", "three"):
        penalty += 0.6

    before_low = sum(1 for entry in hand if _single_order_value(entry, level_rank) < 58)
    after_low = decomp.get("low_singles", 0.0)
    if before_low > 0 and after_low <= before_low - 1:
        penalty -= 1.2 + min(1.6, max(0.0, 58 - value) * 0.18)
    penalty -= min(3.8, _lead_retake_control_bonus(state, player_id, cards, combo) * 0.68)
    return max(0.0, penalty)


def _lead_overlap_run_low_single_bonus(
    state: Dict,
    player_id: str,
    hand: List[Dict],
    cards: List[int],
    level_rank: int,
) -> float:
    """Preserve the old overlapping-turn correction for NN checkpoint features only."""
    if len(cards) != 1 or len(hand) < 12:
        return 0.0

    hand_map = _map_hand_by_id(hand)
    card = hand_map.get(cards[0])
    if not card or _is_joker(card) or _is_wild(card, level_rank):
        return 0.0

    rank = card.get("rank")
    if rank is None:
        return 0.0
    counts = _rank_count_map(hand, level_rank)
    if counts.get(rank, 0) != 1:
        return 0.0

    value = _single_order_value(card, level_rank)
    if value >= 58:
        return 0.0

    before_metrics = _hand_structure_metrics(hand, level_rank)
    if before_metrics.get("max_run", 0.0) < 5.0:
        return 0.0
    if before_metrics.get("pair_run", 0.0) < 3.0 and before_metrics.get("triple_run", 0.0) < 2.0:
        return 0.0

    before = _hand_decomposition_summary(hand, level_rank)
    remaining = _remove_cards(hand, cards)
    after = _hand_decomposition_summary(remaining, level_rank) if remaining else _empty_hand_decomposition_summary()
    if after.get("group_turns", 0.0) + 0.01 < before.get("group_turns", 0.0):
        return 0.0
    if after.get("bomb_turns", 0.0) + 0.01 < before.get("bomb_turns", 0.0):
        return 0.0

    bonus = 0.7 + max(0.0, 58 - value) * 0.18
    if after.get("low_singles", 0.0) <= before.get("low_singles", 0.0) - 1.0:
        bonus += 0.55
    if tuple(after.get("plan_types", ()))[:4] == tuple(before.get("plan_types", ()))[:4]:
        bonus += 0.35

    raw_turns = _estimated_turns_to_finish(remaining, level_rank)
    corrected_turns = after.get("turns", raw_turns)
    corrected_turns += after.get("low_singles", 0.0) * 0.18
    corrected_turns += after.get("special_material_turns", 0.0) * 0.08
    if corrected_turns <= raw_turns + 0.75:
        return bonus

    remaining_count = len(remaining)
    raw_team_finish = _team_finish_score(state, player_id, remaining_count, bot_hand=remaining)
    corrected_team_finish = _team_finish_score_with_turn_override(
        state,
        player_id,
        remaining_count,
        corrected_turns,
    )
    finish_weight = _team_finish_visibility_weight(state, player_id)
    raw_structure_credit = max(0.0, remaining_count - raw_turns) * 0.75
    corrected_structure_credit = max(0.0, remaining_count - corrected_turns) * 0.75
    correction = bonus
    correction += (corrected_team_finish - raw_team_finish) * 2.2 * finish_weight
    correction += (-corrected_turns * 0.34) - (-raw_turns * 0.34)
    correction += corrected_structure_credit - raw_structure_credit
    return correction


def _plan_alignment_score(hand: List[Dict], cards: List[int], combo: Dict, level_rank: int) -> float:
    if not hand or not cards:
        return 0.0

    before = _hand_decomposition_summary(hand, level_rank)
    remaining = _remove_cards(hand, cards)
    after = _hand_decomposition_summary(remaining, level_rank) if remaining else _empty_hand_decomposition_summary()
    combo_type = combo.get("type")
    structured_types = {"straight", "three_pairs", "steel_plate", "full_house", "three", "pair"}
    score = 0.0

    plan_types = tuple(before.get("plan_types", ()))
    primary_type = plan_types[0] if plan_types else None
    if primary_type:
        if combo_type == primary_type:
            score += 1.4 if combo_type == "single" else 3.0
            if combo_type in structured_types and before.get("grouped_cards", 0.0) >= max(6.0, float(len(hand) - 4)):
                score += 0.8
        elif primary_type in structured_types and combo_type == "single" and len(hand) >= 9:
            score -= 2.4
        elif primary_type == "pair" and combo_type == "single" and len(hand) >= 7:
            score -= 1.4

    before_turns = before.get("turns", float(len(hand)))
    after_turns = after.get("turns", 0.0)
    projected_turns = after_turns + (0.0 if not remaining else 1.0)
    turn_gain = before_turns - projected_turns
    # The played group plus any residual cover was also a cover of the
    # original hand. A positive difference only means greedy partitioning
    # missed that cover; it is not progress attributable to this play.
    if turn_gain < -0.01:
        score += max(-1.6, turn_gain * 0.8)

    low_single_delta = before.get("low_singles", 0.0) - after.get("low_singles", 0.0)
    if low_single_delta > 0.01:
        score += min(1.6, low_single_delta * 0.75)
    elif low_single_delta < -0.01:
        score -= min(2.0, abs(low_single_delta) * 1.0)

    if combo_type == "single" and before.get("group_turns", 0.0) >= 2 and after.get("group_turns", 0.0) >= before.get("group_turns", 0.0) and len(hand) >= 10:
        score -= 0.8
    if combo_type in BOMB_TYPES and before.get("bomb_turns", 0.0) > after.get("bomb_turns", 0.0) and before_turns >= 6:
        score -= 0.8
    return score


def _lead_probe_deferral_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0

    combo_type = combo.get("type") or ""
    if combo_type not in ("single", "pair"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 12:
        return 0.0

    combo_value = _combo_numeric_value(combo)
    if combo_type == "single" and combo_value >= CONTROL_SINGLE_VALUE_MIN:
        return 0.0
    if combo_type == "pair" and combo_value >= 55:
        return 0.0

    level_rank = state["level_rank"]
    before = _hand_decomposition_summary(hand, level_rank)
    before_metrics = _hand_structure_metrics(hand, level_rank)
    structured_ready = before.get("group_turns", 0.0) >= 3.0
    structured_ready = structured_ready or before_metrics.get("pair_run", 0.0) >= 3.0
    structured_ready = structured_ready or before_metrics.get("triple_ranks", 0.0) >= 2.0
    structured_ready = structured_ready or before_metrics.get("max_run", 0.0) >= 5.0
    if not structured_ready:
        return 0.0

    before_turns = before.get("turns", 0.0)
    if before_turns <= 0.0 or before.get("group_turns", 0.0) <= 0.0:
        before_turns = _estimated_turns_to_finish(hand, level_rank)
    if before_turns > max(8.0, len(hand) * 0.72):
        return 0.0

    remaining = _remove_cards(hand, cards)
    current_after = _hand_decomposition_summary(remaining, level_rank) if remaining else _empty_hand_decomposition_summary()
    current_metrics = _hand_structure_metrics(remaining, level_rank) if remaining else {}
    current_turns = current_after.get("turns", 0.0)
    if current_turns <= 0.0 or current_after.get("group_turns", 0.0) <= 0.0:
        current_turns = _estimated_turns_to_finish(remaining, level_rank) if remaining else 0.0
    current_projected_turns = current_turns + (0.0 if not remaining else 1.0)
    current_shape_potential = current_after.get("group_turns", 0.0)
    current_shape_potential += current_metrics.get("pair_run", 0.0) * 0.65
    current_shape_potential += current_metrics.get("triple_ranks", 0.0) * 0.9
    current_shape_potential += min(2.0, max(0.0, current_metrics.get("max_run", 0.0) - 4.0) * 0.55)
    current_low_singles = current_after.get("low_singles", 0.0)

    hand_map = _map_hand_by_id(hand)
    config = state.get("config", {})
    stronger_alt_count = 0
    builders = (
        (_list_full_house_options, "full_house"),
        (_list_straight_options, "straight"),
        (_list_three_pairs_options, "three_pairs"),
        (_list_steel_plate_options, "steel_plate"),
        (lambda h, lr, _: _list_rank_group_options(h, lr, 0, 3), "three"),
    )
    for builder, expected_type in builders:
        for option in builder(hand, level_rank, 0):
            if tuple(sorted(option)) == tuple(sorted(cards)):
                continue
            play_cards = [hand_map[cid] for cid in option if cid in hand_map]
            alt_combo = _evaluate_combo(play_cards, level_rank, config)
            if not alt_combo or alt_combo.get("type") != expected_type:
                continue
            if _cards_use_special_material(play_cards, level_rank):
                continue
            alt_remaining = _remove_cards(hand, option)
            alt_after = _hand_decomposition_summary(alt_remaining, level_rank) if alt_remaining else _empty_hand_decomposition_summary()
            alt_metrics = _hand_structure_metrics(alt_remaining, level_rank) if alt_remaining else {}
            alt_turns = alt_after.get("turns", 0.0)
            if alt_turns <= 0.0 or alt_after.get("group_turns", 0.0) <= 0.0:
                alt_turns = _estimated_turns_to_finish(alt_remaining, level_rank) if alt_remaining else 0.0
            alt_projected_turns = alt_turns + (0.0 if not alt_remaining else 1.0)
            if alt_projected_turns > current_projected_turns + 0.35:
                continue
            alt_shape_potential = alt_after.get("group_turns", 0.0)
            alt_shape_potential += alt_metrics.get("pair_run", 0.0) * 0.65
            alt_shape_potential += alt_metrics.get("triple_ranks", 0.0) * 0.9
            alt_shape_potential += min(2.0, max(0.0, alt_metrics.get("max_run", 0.0) - 4.0) * 0.55)
            if alt_shape_potential + 0.01 < current_shape_potential:
                continue
            if alt_after.get("low_singles", 0.0) > current_low_singles + 0.01:
                continue
            stronger_alt_count += 1
            if stronger_alt_count >= 2:
                break
        if stronger_alt_count >= 2:
            break

    if stronger_alt_count <= 0:
        return 0.0

    penalty = 3.6 if combo_type == "pair" else 2.6
    penalty += min(2.4, max(0.0, before.get("group_turns", 0.0) - 3.0) * 0.55)
    penalty += min(1.8, max(0, stronger_alt_count - 1) * 0.9)
    return penalty


def _lead_composite_support_tension_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    """Frozen NN feature; ordinary heuristics price control cargo directly."""
    if state.get("current_trick"):
        return 0.0
    if (combo.get("type") or "") != "full_house":
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    level_rank = state["level_rank"]
    if not play_cards or _cards_use_special_material(play_cards, level_rank):
        return 0.0

    rank_counts = _rank_count_map(play_cards, level_rank)
    triple_rank = None
    pair_rank = None
    for rank, count in rank_counts.items():
        if count == 3:
            triple_rank = rank
        elif count == 2:
            pair_rank = rank
    if triple_rank is None or pair_rank is None:
        return 0.0

    triple_value = _point_order_value(triple_rank, level_rank)
    pair_value = _point_order_value(pair_rank, level_rank)
    if pair_value < CONTROL_SINGLE_VALUE_MIN or pair_value <= triple_value + 4:
        return 0.0

    penalty = 2.6 + min(4.2, (pair_value - max(triple_value + 4, CONTROL_SINGLE_VALUE_MIN)) * 0.22)

    remaining = _remove_cards(hand, cards)
    before_control = _control_card_score(hand, level_rank)
    after_control = _control_card_score(remaining, level_rank) if remaining else 0.0
    penalty += min(2.8, max(0.0, before_control - after_control) * 1.3)

    for option in _list_straight_options(hand, level_rank, 0):
        if tuple(sorted(option)) == tuple(sorted(cards)):
            continue
        alt_play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        alt_combo = _evaluate_combo(alt_play_cards, level_rank, state.get("config", {}))
        if not alt_combo or alt_combo.get("type") != "straight":
            continue
        if _cards_use_special_material(alt_play_cards, level_rank):
            continue
        penalty += 1.6
        break
    return penalty


def _lead_lighter_shape_preservation_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0

    combo_type = combo.get("type") or ""
    if combo_type not in ("full_house", "three_pairs", "steel_plate"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 10:
        return 0.0

    level_rank = state["level_rank"]
    grouped_control_rank_min = _point_order_value(13, level_rank)
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards:
        return 0.0

    current_score = _lead_cheap_option_score(state, player_id, cards, combo)
    current_remaining = _remove_cards(hand, cards)
    current_turns = (
        _estimated_turns_to_finish(current_remaining, level_rank) if current_remaining else 0.0
    )

    natural_groups: Dict[int, int] = {}
    for card in play_cards:
        if _is_joker(card) or _is_wild(card, level_rank):
            continue
        rank = card.get("rank")
        if rank is None:
            continue
        natural_groups[rank] = natural_groups.get(rank, 0) + 1

    best_penalty = 0.0
    for rank, count in natural_groups.items():
        if count < 2:
            continue
        rank_value = _point_order_value(rank, level_rank)
        if rank_value < grouped_control_rank_min:
            continue

        candidate_specs: List[Tuple[int, float]] = []
        if count >= 3:
            candidate_specs.append((3, 2.8))
        candidate_specs.append((2, 2.2))

        group_cards = [
            card["id"]
            for card in hand
            if not _is_joker(card)
            and not _is_wild(card, level_rank)
            and card.get("rank") == rank
        ]
        if len(group_cards) < 2:
            continue

        for group_size, base_penalty in candidate_specs:
            if len(group_cards) < group_size:
                continue
            alt_cards = group_cards[:group_size]
            alt_play_cards = [hand_map[cid] for cid in alt_cards if cid in hand_map]
            alt_combo = _evaluate_combo(alt_play_cards, level_rank, state.get("config", {}))
            expected_type = "three" if group_size == 3 else "pair"
            if not alt_combo or alt_combo.get("type") != expected_type:
                continue

            alt_remaining = _remove_cards(hand, alt_cards)
            alt_turns = _estimated_turns_to_finish(alt_remaining, level_rank) if alt_remaining else 0.0
            if alt_turns > current_turns + 1.6:
                continue

            alt_score = _lead_cheap_option_score(state, player_id, alt_cards, alt_combo)
            score_allowance = 2.6 if group_size == 3 else 1.6
            if combo_type == "full_house" and group_size == 3 and rank_value >= grouped_control_rank_min:
                # High natural trips should still contribute lighter-shape pressure even when the
                # local full-house lane looks much cheaper, as long as the lighter lead keeps a
                # comparable turn count. This catches openings like KKKQQ where preserving the
                # trip/pair split matters more than the immediate local combo score.
                if alt_turns <= current_turns + 1.0:
                    score_allowance = max(score_allowance, current_score - alt_score)
            if alt_score + score_allowance < current_score:
                continue

            penalty = base_penalty
            if rank_value >= PREMIUM_SINGLE_VALUE_MIN:
                penalty += 3.0
            elif rank_value >= HIGH_CONTROL_SINGLE_VALUE_MIN:
                penalty += 1.7
            else:
                penalty += 0.9

            score_gap = max(0.0, current_score - alt_score)
            penalty += max(0.0, 2.2 - score_gap) * 0.65

            control_delta = _control_card_score(hand, level_rank) - _control_card_score(alt_remaining, level_rank)
            if control_delta > 0.0:
                penalty += min(2.8, control_delta * 0.7)

            if combo_type == "three_pairs" and group_size == 2 and rank_value >= CONTROL_SINGLE_VALUE_MIN:
                penalty += 2.2
                if rank_value >= PREMIUM_SINGLE_VALUE_MIN:
                    penalty += 1.6

                better_alt_exists = False
                better_alt_score = None
                for option_fn in (_list_full_house_options, _list_three_pairs_options):
                    for option in option_fn(hand, level_rank, 0):
                        if tuple(sorted(option)) == tuple(sorted(cards)):
                            continue
                        alt_struct_cards = [hand_map[cid] for cid in option if cid in hand_map]
                        alt_struct_combo = _evaluate_combo(
                            alt_struct_cards, level_rank, state.get("config", {})
                        )
                        if not alt_struct_combo or _cards_use_special_material(alt_struct_cards, level_rank):
                            continue
                        if tuple(sorted(option)) == tuple(sorted(alt_cards)):
                            continue
                        if any(
                            not _is_joker(card)
                            and not _is_wild(card, level_rank)
                            and card.get("rank") == rank
                            for card in alt_struct_cards
                        ):
                            continue
                        alt_struct_score = _lead_cheap_option_score(
                            state, player_id, option, alt_struct_combo
                        )
                        alt_struct_adjustment = 4.6 if alt_struct_combo.get("type") == "full_house" else 2.8
                        if alt_struct_score + alt_struct_adjustment >= current_score:
                            better_alt_exists = True
                            better_alt_score = alt_struct_score
                            break
                    if better_alt_exists:
                        break
                if better_alt_exists:
                    penalty += 2.4
                    if better_alt_score is not None:
                        penalty += min(2.2, max(0.0, better_alt_score + 4.6 - current_score) * 0.6)

            best_penalty = max(best_penalty, penalty)

    if combo_type == "three_pairs":
        protected_ranks = {
            rank
            for rank, count in natural_groups.items()
            if count >= 2 and _point_order_value(rank, level_rank) >= grouped_control_rank_min
        }
        if protected_ranks:
            for option in _list_full_house_options(hand, level_rank, 0):
                if tuple(sorted(option)) == tuple(sorted(cards)):
                    continue
                alt_play_cards = [hand_map[cid] for cid in option if cid in hand_map]
                alt_combo = _evaluate_combo(alt_play_cards, level_rank, state.get("config", {}))
                if not alt_combo or alt_combo.get("type") != "full_house":
                    continue
                if _cards_use_special_material(alt_play_cards, level_rank):
                    continue
                alt_ranks = {
                    card.get("rank")
                    for card in alt_play_cards
                    if not _is_joker(card) and not _is_wild(card, level_rank)
                }
                if protected_ranks & alt_ranks:
                    continue
                alt_score = _lead_cheap_option_score(state, player_id, option, alt_combo)
                if alt_score + 4.6 < current_score:
                    continue
                # Shedding one extra card is not worth opening with a control
                # pair when a clean full house leaves that pair intact.
                best_penalty = max(
                    best_penalty,
                    10.8 + min(4.2, max(0.0, alt_score + 4.6 - current_score) * 0.8),
                )
                break
    return best_penalty


def _lead_low_pair_probe_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0
    if (combo.get("type") or "") != "pair":
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 18:
        return 0.0

    pair_value = combo.get("rank_value", 0)
    if pair_value > 52:
        return 0.0

    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    current_remaining = _remove_cards(hand, cards)
    current_turns = _estimated_turns_to_finish(current_remaining, level_rank) if current_remaining else 0.0

    best_reentry = 0.0
    for option in _list_full_house_options(hand, level_rank, 0):
        if tuple(sorted(option)) == tuple(sorted(cards)):
            continue
        play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        alt_combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
        if not alt_combo or alt_combo.get("type") != "full_house":
            continue
        if _cards_use_special_material(play_cards, level_rank):
            continue
        alt_value = _combo_numeric_value(alt_combo)
        if alt_value > 54:
            continue

        rank_counts = _rank_count_map(play_cards, level_rank)
        pair_rank = next((rank for rank, count in rank_counts.items() if count == 2), None)
        if pair_rank is None or _point_order_value(pair_rank, level_rank) > 54:
            continue

        alt_remaining = _remove_cards(hand, option)
        alt_turns = _estimated_turns_to_finish(alt_remaining, level_rank) if alt_remaining else 0.0
        if alt_turns > current_turns + 0.45:
            continue

        best_reentry = max(best_reentry, _lead_same_type_reentry_bonus(state, player_id, option, alt_combo))

    if best_reentry < 8.0:
        return 0.0
    return 4.8 + min(2.4, max(0.0, best_reentry - 8.0) * 0.4)


def _lead_low_pair_full_house_carry_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    """Frozen NN feature; ordinary heuristics use residual turns and structure."""
    if state.get("current_trick"):
        return 0.0
    if (combo.get("type") or "") != "three" or combo.get("uses_wild"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 12:
        return 0.0

    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if len(play_cards) != 3 or _cards_use_special_material(play_cards, level_rank):
        return 0.0

    play_ranks = {
        card.get("rank")
        for card in play_cards
        if not _is_joker(card) and not _is_wild(card, level_rank)
    }
    if len(play_ranks) != 1:
        return 0.0

    remaining_after_three = _remove_cards(hand, cards)
    three_score = _lead_cheap_option_score(state, player_id, cards, combo)
    best_penalty = 0.0
    for option in _list_full_house_options(hand, level_rank, 0):
        if not set(cards).issubset(option):
            continue
        option_cards = [hand_map[cid] for cid in option if cid in hand_map]
        alt_combo = _evaluate_combo(option_cards, level_rank, state.get("config", {}))
        if not alt_combo or alt_combo.get("type") != "full_house" or alt_combo.get("uses_wild"):
            continue

        rank_counts = _rank_count_map(option_cards, level_rank)
        pair_rank = next((rank for rank, count in rank_counts.items() if count == 2), None)
        if pair_rank is None:
            continue
        pair_value = _point_order_value(pair_rank, level_rank)
        if pair_value > 54:
            continue

        if sum(1 for card in remaining_after_three if card.get("rank") == pair_rank) != 2:
            continue

        remaining_after_full_house = _remove_cards(hand, option)
        keep_another_full_house = False
        for alt_option in _list_full_house_options(remaining_after_full_house, level_rank, 0):
            alt_cards = [card for card in remaining_after_full_house if card["id"] in set(alt_option)]
            alt_full_house = _evaluate_combo(alt_cards, level_rank, state.get("config", {}))
            if not alt_full_house or alt_full_house.get("type") != "full_house" or alt_full_house.get("uses_wild"):
                continue
            keep_another_full_house = True
            break
        if not keep_another_full_house:
            continue

        full_house_score = _lead_cheap_option_score(state, player_id, option, alt_combo)
        penalty = 4.8 + max(0.0, 54.0 - pair_value) * 0.08
        if full_house_score + 2.4 >= three_score:
            penalty += min(2.6, max(0.0, full_house_score + 2.4 - three_score) * 0.45)
        best_penalty = max(best_penalty, penalty)
    return best_penalty


def _lead_low_single_probe_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    if state.get("current_trick"):
        return 0.0
    if (combo.get("type") or "") != "single" or len(cards) != 1:
        return 0.0

    hand = state["players"][player_id]["hand"]
    if len(hand) < 16:
        return 0.0

    level_rank = state["level_rank"]
    hand_map = _map_hand_by_id(hand)
    card = hand_map.get(cards[0])
    if not card or _is_joker(card) or _is_wild(card, level_rank):
        return 0.0

    single_value = combo.get("rank_value", 0)
    if single_value >= 58:
        return 0.0
    if _lead_control_probe_bonus(state, player_id, cards, combo) > 0.001:
        return 0.0

    before_metrics = _hand_structure_metrics(hand, level_rank)
    if (
        before_metrics.get("pair_ranks", 0.0) < 4.0
        and before_metrics.get("triple_ranks", 0.0) < 2.0
        and before_metrics.get("max_run", 0.0) < 5.0
    ):
        return 0.0

    for option in _list_rank_group_options(hand, level_rank, 0, 2):
        if tuple(sorted(option)) == tuple(sorted(cards)):
            continue
        play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        alt_combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
        if not alt_combo or alt_combo.get("type") != "pair":
            continue
        if _cards_use_special_material(play_cards, level_rank):
            continue
        if alt_combo.get("rank_value", 0) > 55:
            continue
        if _control_group_break_penalty(hand, option, level_rank) > 2.6:
            continue
        return 5.4
    return 0.0


def _has_clean_natural_single_response(
    state: Dict,
    player_id: str,
    exclude_cards: List[int],
) -> bool:
    current_trick = state.get("current_trick")
    if not current_trick:
        return False
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single":
        return False

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    level_rank = state["level_rank"]
    before = _hand_decomposition_summary(hand, level_rank)
    exclude_key = tuple(sorted(exclude_cards))
    for option in _list_hint_options(state, player_id):
        if tuple(sorted(option)) == exclude_key:
            continue
        if len(option) != 1:
            continue
        play_cards = [hand_map[cid] for cid in option if cid in hand_map]
        combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
        if not combo or combo.get("type") != "single":
            continue
        if _cards_use_special_material(play_cards, level_rank):
            continue
        remaining = _remove_cards(hand, option)
        after = _hand_decomposition_summary(remaining, level_rank)
        if after.get("bomb_turns", 0.0) + 0.01 < before.get("bomb_turns", 0.0):
            continue
        if after.get("group_turns", 0.0) + 0.01 < before.get("group_turns", 0.0):
            continue
        if after.get("turns", float(len(remaining))) > before.get("turns", float(len(hand))) + 0.25:
            continue
        return True
    return False


def _small_joker_single_retake_relief(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
    natural_alt: bool,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or len(cards) != 1 or combo.get("type") != "single":
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    level_rank = state["level_rank"]
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if len(play_cards) != 1 or play_cards[0].get("joker") != "small":
        return 0.0

    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single":
        return 0.0

    remaining = _remove_cards(hand, cards)
    if not remaining:
        return 0.0

    before = _hand_decomposition_summary(hand, level_rank)
    after = _hand_decomposition_summary(remaining, level_rank)
    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    current_value = current_combo.get("rank_value", 0)
    clean_natural_alt = _has_clean_natural_single_response(state, player_id, cards)

    relief = 0.0
    if natural_alt and not clean_natural_alt:
        relief += 6.0
    if current_value < 60:
        relief += 2.4
    elif current_value < 70:
        relief += 1.1
    if after.get("group_turns", 0.0) + 0.01 >= before.get("group_turns", 0.0):
        relief += 1.2
    if after.get("turns", float(len(remaining))) <= max(6.0, before.get("turns", float(len(hand))) - 1.0):
        relief += 1.4
    if _find_bomb_candidates(remaining, level_rank):
        relief += 1.6
    if leader_left >= 18:
        relief += 0.9
    return min(10.8, relief)


def _response_special_overuse_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
    *,
    closeout_value: float = 0.0,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or not cards:
        return 0.0
    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards or not _cards_use_special_material(play_cards, state["level_rank"]):
        return 0.0

    combo_type = combo.get("type") or ""
    current_combo = current_trick.get("combo") or {}
    leader = current_trick.get("player_id")
    leader_left = len(state["players"].get(leader, {}).get("hand", [])) if leader else 99
    natural_alt = _has_natural_same_type_response(state, player_id, combo_type, cards)
    wild_count = sum(1 for card in play_cards if _is_wild(card, state["level_rank"]))
    joker_count = sum(1 for card in play_cards if _is_joker(card))
    if (wild_count and combo_type in BOMB_TYPES and not natural_alt
            and closeout_value >= BOMB_CLOSEOUT_MIN_VALUE and not getattr(_CORE_LOCAL, "legacy_heuristics", False)):
        return 0.0

    penalty = wild_count * 1.8 + joker_count * 2.6
    structure_loss = _wild_structure_opportunity_loss(hand, cards, state["level_rank"])
    if structure_loss > 0.0:
        scale = 0.95
        if combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
            scale = 1.25
        elif combo_type in ("pair", "three"):
            scale = 1.05
        penalty += structure_loss * scale
    if natural_alt:
        penalty += {
            "single": 6.5,
            "pair": 5.2,
            "three": 5.8,
            "full_house": 7.6,
            "straight": 8.4,
            "three_pairs": 7.8,
            "steel_plate": 7.8,
        }.get(combo_type, 4.0)

    current_value = current_combo.get("high_value", current_combo.get("rank_value", 0))
    if combo_type == "single":
        if current_value < 60:
            penalty += 3.2
        elif current_value < 70:
            penalty += 1.8
        if joker_count and not wild_count:
            penalty = max(0.0, penalty - _small_joker_single_retake_relief(state, player_id, cards, combo, natural_alt))
    elif combo_type in ("pair", "three"):
        if current_value < 70:
            penalty += 1.6
    elif combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        if leader_left >= 16:
            penalty += 4.2 if natural_alt else 2.8
        elif leader_left >= 12:
            penalty += 2.6 if natural_alt else 1.6
    return penalty


def _non_wild_level_rank_count(hand: List[Dict], level_rank: int) -> int:
    count = 0
    for card in hand:
        if _is_joker(card) or _is_wild(card, level_rank):
            continue
        if card.get("rank") == level_rank:
            count += 1
    return count


def _has_natural_level_straight_bridge(hand: List[Dict], level_rank: int) -> bool:
    if _non_wild_level_rank_count(hand, level_rank) <= 0:
        return False
    hand_map = _map_hand_by_id(hand)
    for cards in _list_straight_options(hand, level_rank, 0):
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        if not play_cards or _cards_use_special_material(play_cards, level_rank):
            continue
        if any(card.get("rank") == level_rank for card in play_cards):
            combo = _evaluate_combo(play_cards, level_rank, {})
            if combo and combo.get("type") == "straight":
                return True
    return False


def _wild_structure_candidate_priority(kind: str) -> int:
    return {
        "bomb": 5,
        "straight_flush": 4,
        "steel_plate": 3,
        "three_pairs": 3,
        "straight": 2,
        "set_upgrade": 1,
    }.get(kind, 0)


def _wild_structure_ranked_candidates(hand: List[Dict], level_rank: int) -> List[Dict]:
    """Marginal structure values with explicit wildcard and support budgets.

    These are heuristic option values, not probabilities. A fresh bomb is
    worth more than enlarging one; ordinary runs chiefly save a future lead.
    """
    info = _hand_info(hand, level_rank)
    wild_count = len(info["wild_cards"])
    if wild_count <= 0:
        return []

    rank_counts = {rank: len(cards) for rank, cards in info["normals_by_rank"].items()}
    strength = _rank_strength(level_rank)
    candidates: List[Dict] = []

    def add_candidate(
        kind: str,
        needed_wilds: int,
        score: float,
        signature: Tuple,
        **extra,
    ) -> None:
        if needed_wilds <= 0 or needed_wilds > wild_count or score <= 0.0:
            return
        entry: Dict = {
            "kind": kind,
            "needed_wilds": float(needed_wilds),
            "score": score,
            "priority": float(_wild_structure_candidate_priority(kind)),
            "signature": signature,
        }
        entry.update(extra)
        if kind in ("bomb", "set_upgrade"):
            rank = int(extra["rank"])
            support = int(extra["target_size"]) - needed_wilds if kind == "bomb" else 2
            entry["requirements"] = ((None, rank, support),)
        elif kind == "straight_flush":
            _, suit, seq = signature
            entry["requirements"] = tuple((suit, rank, 1) for rank in seq
                                          if info["normals_by_suit"].get(suit, {}).get(rank))
        else:
            ranks = signature[1]
            copies = {"straight": 1, "three_pairs": 2, "steel_plate": 3}[kind]
            entry["requirements"] = tuple((None, rank, min(copies, rank_counts.get(rank, 0)))
                                          for rank in ranks)
        candidates.append(entry)

    for rank, count in rank_counts.items():
        for needed in range(1, wild_count + 1):
            size = count + needed
            if not 4 <= size <= 10:
                continue
            size_bonus = max(0, size - 4) * (1.1 if count < 4 else 0.8)
            rank_bonus = max(0.0, strength[rank] - 50) * 0.06
            base = 13.5 if count < 4 else 9.4
            add_candidate(
                "bomb",
                needed,
                base + size_bonus + rank_bonus,
                ("bomb", rank, count, size),
                rank=float(rank),
                target_size=float(size),
            )
        if count == 2:
            rank_bonus = max(0.0, strength[rank] - 50) * 0.025
            add_candidate("set_upgrade", 1, 1.2 + rank_bonus, ("set", rank), rank=float(rank))

    for ranks, high_value in _CORE.THREE_PAIRS_SEQUENCES:
        need = 0
        support = 0
        for rank in ranks:
            count = rank_counts.get(rank, 0)
            support += min(count, 2)
            need += max(0, 2 - count)
        if 0 < need <= wild_count and support >= 4:
            score = 5.4 + max(0.0, support - 4) * 0.45 + max(0, high_value - 6) * 0.045
            add_candidate(
                "three_pairs",
                need,
                score,
                ("three_pairs", tuple(ranks)),
                high_value=float(high_value),
            )

    for ranks, high_value in _CORE.STEEL_PLATE_SEQUENCES:
        need = 0
        support = 0
        for rank in ranks:
            count = rank_counts.get(rank, 0)
            support += min(count, 3)
            need += max(0, 3 - count)
        if 0 < need <= wild_count and support >= 4:
            score = 6.1 + max(0.0, support - 4) * 0.55 + max(0, high_value - 6) * 0.05
            add_candidate(
                "steel_plate",
                need,
                score,
                ("steel_plate", tuple(ranks)),
                high_value=float(high_value),
            )

    for seq, high_value in _CORE.STRAIGHT_SEQUENCES:
        need = 0
        present = 0
        for rank in seq:
            if rank_counts.get(rank, 0) > 0:
                present += 1
            else:
                need += 1
        if 0 < need <= wild_count and present >= 3:
            # The smallest run mainly saves a future lead. Lack of controls
            # must not INCREASE that value; larger runs have more reply value.
            score = 2.5 + (high_value - 5) * 0.32 - (need - 1) * 0.8
            add_candidate(
                "straight",
                need,
                score,
                ("straight", tuple(seq)),
                high_value=float(high_value),
            )

    suit_maps = info["normals_by_suit"]
    for suit in ("spades", "hearts", "clubs", "diamonds"):
        suit_map = suit_maps.get(suit, {})
        for seq, high_value in _CORE.STRAIGHT_SEQUENCES:
            need = 0
            present = 0
            for rank in seq:
                if suit_map.get(rank):
                    present += 1
                else:
                    need += 1
            if 0 < need <= wild_count and present >= 3:
                score = 9.4 + (present - 4) * 0.55 + max(0.0, high_value - 10) * 0.28
                add_candidate(
                    "straight_flush",
                    need,
                    score,
                    ("straight_flush", suit, tuple(seq)),
                    high_value=float(high_value),
                )

    unique: Dict[Tuple, Dict] = {}
    for cand in candidates:
        signature = cand["signature"]
        current = unique.get(signature)
        if current is None or cand["score"] > current["score"]:
            unique[signature] = cand

    ranked = sorted(
        unique.values(),
        key=lambda item: (
            item["priority"],
            item["score"],
            -(item["needed_wilds"]),
        ),
        reverse=True,
    )
    return ranked


def _wild_resource_plan(
    hand: List[Dict], level_rank: int, ranked: List[Dict],
) -> Tuple[float, Tuple[Dict, ...]]:
    """Allocate at most two wildcards and their natural support together.

    Each selected option owns its natural rank/suit requirements. Alternatives
    remain available for replanning, but cannot all count as executable stock.
    The existing discount on a second use is preserved as an explicit policy.
    """
    info = _hand_info(hand, level_rank)
    wild_count = len(info["wild_cards"])
    if wild_count <= 0 or not ranked:
        return 0.0, ()

    strongest = max(ranked, key=lambda candidate: candidate["score"])
    best, selected = strongest["score"], (strongest,)
    # At most two hearts of the level rank exist. Alternatives may share
    # natural cards as well as wildcards; only disjoint uses can be added.
    for index, first in enumerate(ranked):
        if first["needed_wilds"] >= wild_count:
            continue
        for second in ranked[index + 1:]:
            if first["needed_wilds"] + second["needed_wilds"] > wild_count:
                continue
            ranks, suits = {}, {}
            for candidate in (first, second):
                for suit, rank, count in candidate["requirements"]:
                    ranks[rank] = ranks.get(rank, 0) + count
                    if suit is not None:
                        suits[(suit, rank)] = suits.get((suit, rank), 0) + count
            if any(count > len(info["normals_by_rank"].get(rank, [])) for rank, count in ranks.items()):
                continue
            if any(count > len(info["normals_by_suit"].get(suit, {}).get(rank, []))
                   for (suit, rank), count in suits.items()):
                continue
            high, low = sorted((first["score"], second["score"]), reverse=True)
            value = high + low * 0.72
            if value > best:
                best, selected = value, (first, second)
    return best, selected


def _wild_structure_potential(hand: List[Dict], level_rank: int) -> float:
    candidates = _wild_structure_ranked_candidates(hand, level_rank)
    value, _ = _wild_resource_plan(hand, level_rank, candidates)
    return value


def _wild_structure_opportunity_loss(hand: List[Dict], cards: List[int], level_rank: int) -> float:
    before = _wild_structure_potential(hand, level_rank)
    if before <= 0.0:
        return 0.0
    remaining = _remove_cards(hand, cards)
    after = _wild_structure_potential(remaining, level_rank)
    return max(0.0, before - after)


def _stranded_wild_run_pass_penalty(state: Dict, player_id: str) -> float:
    """Discount waiting for a small wildcard run without an independent entry."""
    hand = state["players"][player_id]["hand"]
    leader = _active_enemy_leader(state, player_id)
    if not leader or not 6 <= len(hand) <= 12:
        return 0.0
    level = state["level_rank"]
    if not any(_is_wild(card, level) for card in hand):
        return 0.0
    # A run is relevant only when the actual compact plan uses it. A possible
    # but inferior run must not penalize an unrelated, workable bomb plan.
    if "straight" not in _hand_decomposition_summary(hand, level).get("plan_types", ()):
        return 0.0
    hand_map = _map_hand_by_id(hand)
    best = None
    opponents = [pid for pid in state["turn_order"]
                 if _team_of(state, pid) != _team_of(state, player_id)
                 and not state["players"][pid].get("finished")]
    for cards in _list_straight_options(hand, level, 0):
        combo = _evaluate_combo([hand_map[cid] for cid in cards], level, state.get("config", {}))
        if not combo or combo["type"] != "straight" or not combo.get("uses_wild"):
            continue
        if combo["high_value"] > 8:
            return 0.0
        remaining = _remove_cards(hand, cards)
        controls = [_evaluate_combo([hand_map[cid] for cid in bomb["cards"]], level,
                                    state.get("config", {}))
                    for bomb in _find_bomb_candidates(remaining, level)]
        controls.extend(_evaluate_combo([card], level, {}) for card in remaining
                        if _single_order_value(card, level) >= CONTROL_SINGLE_VALUE_MIN)
        recovery = 0.0
        for control in controls:
            hold = math.prod(1.0 - _public_reply_belief(state, player_id, opp, control)["any"]
                             for opp in opponents)
            recovery = max(recovery, hold)
        penalty = (9.0 - (combo["high_value"] - 5) * 0.75) * (1.0 - recovery)
        best = penalty if best is None else min(best, penalty)
    return best or 0.0


def _level_response_flexibility_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or not cards:
        return 0.0
    if combo.get("type") not in ("single", "pair", "three", "bomb"):
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    level_rank = state["level_rank"]
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards:
        return 0.0

    before_level_count = _non_wild_level_rank_count(hand, level_rank)
    if before_level_count <= 0:
        return 0.0

    used_non_wild_level = [
        card
        for card in play_cards
        if not _is_joker(card) and not _is_wild(card, level_rank) and card.get("rank") == level_rank
    ]
    if not used_non_wild_level:
        return 0.0

    remaining = _remove_cards(hand, cards)
    after_level_count = _non_wild_level_rank_count(remaining, level_rank)
    if after_level_count <= 0:
        return 0.0

    bonus = 0.0
    current_combo = current_trick.get("combo") or {}
    leader = current_trick.get("player_id")
    leader_left = len(state["players"].get(leader, {}).get("hand", [])) if leader else 99

    # Non-heart level cards are still premium control singles after splitting.
    bonus += 1.8 + min(2.2, after_level_count * 0.9)
    if combo.get("type") == "single":
        bonus += 0.8
    elif combo.get("type") == "pair":
        bonus += 1.6
    elif combo.get("type") == "three":
        bonus += 2.0
    elif combo.get("type") == "bomb":
        bonus += 2.8

    if leader_left <= 10:
        bonus += 0.8
    if leader_left <= 6:
        bonus += 0.8

    if before_level_count >= 3 and after_level_count == 1:
        bonus += 3.8
        if combo.get("type") == "pair":
            bonus += 1.8
        elif combo.get("type") == "bomb":
            bonus += 2.6

    before_bridge = _has_natural_level_straight_bridge(hand, level_rank)
    after_bridge = _has_natural_level_straight_bridge(remaining, level_rank)
    if after_bridge:
        bonus += 3.8
        if not before_bridge:
            bonus += 2.2

    before_summary = _hand_decomposition_summary(hand, level_rank)
    after_summary = _hand_decomposition_summary(remaining, level_rank)
    if after_summary.get("low_singles", 0.0) + 1.0 < before_summary.get("low_singles", 0.0):
        bonus += min(3.2, (before_summary.get("low_singles", 0.0) - after_summary.get("low_singles", 0.0)) * 1.1)
    if after_summary.get("group_turns", 0.0) + 0.01 >= before_summary.get("group_turns", 0.0):
        bonus += 1.0
    return bonus


def _single_lock_bonus(state: Dict, player_id: str, cards: List[int], combo: Dict) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or len(cards) != 1:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single" or combo.get("type") != "single":
        return 0.0
    if current_combo.get("rank_value", 0) > 54:
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    card = hand_map.get(cards[0])
    level_rank = state["level_rank"]
    if not card or _is_joker(card) or _is_wild(card, level_rank):
        return 0.0
    if card.get("rank") != level_rank:
        return 0.0

    counts = _rank_count_map(hand, level_rank)
    if counts.get(level_rank, 0) != 1:
        return 0.0

    chosen_value = _single_order_value(card, level_rank)
    threshold = current_combo.get("rank_value", 0)
    for other in hand:
        if other["id"] == card["id"] or _is_joker(other) or _is_wild(other, level_rank):
            continue
        value = _single_order_value(other, level_rank)
        if value <= threshold or value >= chosen_value:
            continue
        if counts.get(other.get("rank"), 0) == 1:
            return 0.0

    active_opponents = [
        pid
        for pid in state["turn_order"]
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    if not active_opponents:
        return 0.0

    bonus = 4.0
    if len(active_opponents) >= 2:
        bonus += 1.0
    if min(len(state["players"][pid]["hand"]) for pid in active_opponents) <= 5:
        bonus += 1.5
    return bonus


def _takeover_opportunity_score(state: Dict, player_id: str, cards: List[int]) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or not cards:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0
    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    combo = _evaluate_play_combo(state, play_cards)
    if not combo:
        return 0.0
    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    current_combo = current_trick.get("combo", {})

    structure_delta = _play_structure_delta(hand, cards, state["level_rank"])
    score = max(0.0, 3.2 - structure_delta)
    score += max(-4.0, _shape_transition_score(hand, cards, state["level_rank"]) * 0.7)
    material_cost = _response_material_cost(state, player_id, cards, combo)
    bomb_break_penalty = _bomb_structure_break_penalty(hand, cards, state["level_rank"], combo)
    score += max(0.0, 6.2 - material_cost) * 0.95
    if material_cost > 7.0:
        score -= (material_cost - 7.0) * 0.45
    if bomb_break_penalty > 0.0:
        score -= bomb_break_penalty * 0.9
    if combo["type"] not in BOMB_TYPES:
        score += 0.8
        if combo.get("type") == current_combo.get("type"):
            pressure_bonus = 0.0
            if leader_left <= 14:
                pressure_bonus += 5.0
            if leader_left <= 10:
                pressure_bonus += 4.0
            if leader_left <= 6:
                pressure_bonus += 5.0
            if combo.get("type") in ("full_house", "straight", "three_pairs", "steel_plate"):
                pressure_bonus += 3.0
            if not _cards_use_special_material(play_cards, state["level_rank"]):
                pressure_bonus += 1.5
            else:
                pressure_bonus *= 0.65
            score += pressure_bonus
        if combo.get("type") in ("full_house", "straight", "three_pairs", "steel_plate"):
            if leader_left >= 16:
                score -= 3.4
            elif leader_left >= 12:
                score -= 1.8
            if _cards_use_special_material(play_cards, state["level_rank"]):
                score -= 2.4
    else:
        score -= 1.8 + _bomb_tier(combo) * 0.6
        critical_bonus = _critical_pair_three_bomb_bonus(state, player_id, cards, combo)
        if critical_bonus > 0:
            score += critical_bonus
        minimal = _minimal_bomb_response(hand, state["level_rank"], current_combo, state.get("config", {}))
        if (
            minimal is not None
            and tuple(sorted(minimal)) == tuple(sorted(cards))
            and current_combo.get("type") == "single"
            and current_combo.get("rank_value", 0) >= 80
            and leader_left <= 10
        ):
            low_bomb_anchor = _point_order_value(3, state["level_rank"])
            rank_pressure = max(0.0, combo.get("rank_value", low_bomb_anchor) - low_bomb_anchor)
            control_pressure = 6.5 + max(0.0, 10 - leader_left) * 0.9
            if leader_left <= 6:
                control_pressure += 2.5
            score += max(0.0, control_pressure - rank_pressure * 0.9)
        if (
            current_combo.get("type") == "single"
            and current_combo.get("rank_value", 0) >= 90
            and minimal is not None
            and tuple(sorted(minimal)) == tuple(sorted(cards))
        ):
            low_bomb_anchor = _point_order_value(3, state["level_rank"])
            rank_pressure = max(0.0, combo.get("rank_value", 0) - low_bomb_anchor)
            score += max(0.0, 7.5 - rank_pressure * 1.3)
        teammate_control = _teammate_future_response_probability(state, player_id)
        if current_combo.get("type") == "single" and current_combo.get("rank_value", 0) >= 70 and teammate_control > 0:
            score -= teammate_control * (7.5 + _bomb_tier(combo) * 1.8)

    opp_ids = [
        pid
        for pid in state["turn_order"]
        if _team_of(state, pid) != _team_of(state, player_id) and not state["players"][pid]["finished"]
    ]
    likely_blocks = 0
    likely_beats = 0
    for opp in opp_ids:
        if _bot_estimate_opponent_can_beat(state, opp, combo):
            likely_beats += 1
        else:
            likely_blocks += 1
    score += _single_lock_bonus(state, player_id, cards, combo)
    score += likely_blocks * 0.7
    score -= likely_beats * 0.4
    if len(cards) == len(hand):
        score += 10.0
    return max(0.0, score)


def _best_takeover_opportunity(state: Dict, player_id: str) -> float:
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0
    options = _list_hint_options(state, player_id)
    options = _filter_overbomb_options(state, player_id, options)
    options = _rank_response_options(state, player_id, options)
    if not options:
        return 0.0
    return max(_takeover_opportunity_score(state, player_id, cards) for cards in options)


def _response_teammate_lane_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or not cards:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0

    # This bonus is for a response that hands the lane to our teammate after
    # the remaining seats get a chance to answer.  When passing now would
    # close the trick, the teammate does not get another turn on this play.
    # Seat order alone is insufficient here: at the last-defender position
    # ``_opponents_before_teammate_this_trick`` still sees an opponent seat
    # before the teammate even though ``pass_count`` will settle the trick.
    if not _teammate_response_window_open(state, player_id):
        return 0.0

    current_combo = current_trick.get("combo") or {}
    combo_type = combo.get("type") or ""
    if combo_type not in ("pair", "three"):
        return 0.0
    if combo_type != current_combo.get("type"):
        return 0.0

    # A teammate's pass is soft evidence, but a recorded pass ceiling is still
    # useful when deciding whether this response really creates a lane.  If the
    # candidate is already above that ceiling and the public pool has no higher
    # teammate reply, do not award a lane bonus for handing over an unusable
    # top play.  Keep the ordinary uncertain cases unchanged.
    teammate_cover = _teammate_backstop_confidence(state, player_id, combo)
    teammate = _teammate_of(state, player_id)
    limit = (
        state.get("pass_limits", {}).get(teammate, {}).get(combo_type)
        if teammate else None
    )
    if teammate_cover <= 0.001 and limit is not None and _combo_numeric_value(combo) > limit:
        return 0.0

    opponents_before_teammate = _opponents_before_teammate_this_trick(state, player_id)
    if opponents_before_teammate <= 0:
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards or _cards_use_special_material(play_cards, state["level_rank"]):
        return 0.0

    control_break = _control_group_break_penalty(hand, cards, state["level_rank"])
    fragment_penalty = _group_fragment_penalty(hand, cards, state["level_rank"], combo)

    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    bonus = 8.0 + opponents_before_teammate * (3.0 if combo_type == "pair" else 4.5)
    if combo_type == "three":
        bonus += 2.5
    if leader_left <= 14:
        bonus += 1.2
    if leader_left <= 10:
        bonus += 1.6
    if leader_left <= 6:
        bonus += 2.0
    bonus -= control_break * 0.6
    bonus -= fragment_penalty * 0.35
    return max(0.0, bonus)


def _teammate_can_retake_current_lane(
    state: Dict,
    player_id: str,
) -> bool:
    if not getattr(_CORE_LOCAL, "legacy_heuristics", False):
        return _teammate_retake_current_lane_probability(state, player_id) >= 0.95
    current_trick = state.get("current_trick")
    teammate = _teammate_of(state, player_id)
    if not current_trick or not teammate:
        return False
    if state["players"].get(teammate, {}).get("finished"):
        return False
    teammate_play = (state.get("trick_plays") or {}).get(teammate)
    if not teammate_play or teammate_play == "pass":
        return False

    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return False

    teammate_cards = [card for card in teammate_play if isinstance(card, dict)]
    if not teammate_cards:
        return False
    teammate_combo = _evaluate_combo(teammate_cards, state["level_rank"], state.get("config", {}))
    current_combo = current_trick.get("combo") or {}
    if not teammate_combo or teammate_combo.get("type") != current_combo.get("type"):
        return False

    teammate_hand = state["players"].get(teammate, {}).get("hand", [])
    if not teammate_hand:
        return False
    if not state.get("_ai_sampled_world"):
        if not _teammate_response_window_open(state, player_id):
            return False
        available, locked = _teammate_public_response_pool(state, player_id, teammate)
        if _hand_has_same_type_beat(locked, state["level_rank"], current_combo, state.get("config", {})):
            return True
        if current_combo.get("type") == "single":
            probability = _teammate_single_response_probability(
                state, player_id, current_combo.get("rank_value", 0),
            )
        elif current_combo.get("type") in ("pair", "three"):
            probability = _history_lane_reply_probability(
                state, teammate, current_combo, available + locked, locked,
            )
        else:
            probability = _public_reply_belief(state, player_id, teammate, current_combo)["same_type"]
        return probability >= 0.8
    return _hand_has_same_type_beat(
        teammate_hand,
        state["level_rank"],
        current_combo,
        state.get("config", {}),
    )


def _teammate_retake_current_lane_probability(state: Dict, player_id: str) -> float:
    if getattr(_CORE_LOCAL, "legacy_heuristics", False):
        return float(_teammate_can_retake_current_lane(state, player_id))
    teammate = _teammate_of(state, player_id)
    previous = (state.get("trick_plays") or {}).get(teammate)
    if not isinstance(previous, list) or not previous:
        return 0.0
    cards = [card for card in previous if isinstance(card, dict)]
    previous_combo = _evaluate_combo(cards, state["level_rank"], state.get("config", {}))
    current_combo = (state.get("current_trick") or {}).get("combo") or {}
    if not previous_combo or previous_combo.get("type") != current_combo.get("type"):
        return 0.0
    return _teammate_response_intent_probability(state, player_id, current_combo)


def _teammate_lane_deference_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or not cards:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0
    probability = _teammate_retake_current_lane_probability(state, player_id)
    if probability <= 0.0:
        return 0.0

    current_combo = current_trick.get("combo") or {}
    combo_type = combo.get("type") or ""
    if combo_type != current_combo.get("type") and combo_type not in BOMB_TYPES:
        return 0.0
    if not _compare_combos(current_combo, combo, state["level_rank"], state.get("config", {})):
        return 0.0

    teammate = _teammate_of(state, player_id)
    teammate_left = len(state["players"].get(teammate, {}).get("hand", [])) if teammate else 99
    opponents_before_teammate = _opponents_before_teammate_this_trick(state, player_id)
    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if not play_cards:
        return 0.0

    uses_special = _cards_use_special_material(play_cards, state["level_rank"])
    material_cost = _response_material_cost(state, player_id, cards, combo)
    control_break = _control_group_break_penalty(hand, cards, state["level_rank"])
    fragment_penalty = _group_fragment_penalty(hand, cards, state["level_rank"], combo)
    combo_gap = max(0.0, _combo_numeric_value(combo) - _combo_numeric_value(current_combo))

    penalty = 9.0
    if combo_type == "pair":
        penalty += 2.0
    elif combo_type == "three":
        penalty += 5.5
    elif combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        penalty += 8.0
    elif combo_type in BOMB_TYPES:
        penalty += 14.0

    if opponents_before_teammate > 0:
        penalty += opponents_before_teammate * (2.5 if combo_type in ("pair", "three") else 1.5)
    if uses_special:
        penalty += 7.0 if combo_type not in BOMB_TYPES else 4.0
    if combo_type not in BOMB_TYPES:
        penalty += min(4.0, combo_gap * 0.18)
    penalty += min(4.5, material_cost * 0.12)
    penalty += min(3.0, control_break * 0.35 + fragment_penalty * 0.18)
    if teammate_left <= 6:
        penalty -= 2.0
    if teammate_left <= 3:
        penalty -= 2.5
    return max(0.0, penalty) * probability


def _bomb_overcall_teammate_lane_penalty(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or combo.get("type") not in BOMB_TYPES:
        return 0.0

    probability = _teammate_retake_current_lane_probability(state, player_id)
    if probability <= 0.0:
        return 0.0

    current_combo = current_trick.get("combo") or {}
    combo_type = current_combo.get("type") or ""
    teammate = _teammate_of(state, player_id)
    teammate_hand = state["players"].get(teammate, {}).get("hand", []) if teammate else []
    teammate_backstop = _teammate_backstop_confidence(state, player_id, current_combo)

    hand = state["players"][player_id]["hand"]
    bomb_rank_pressure = _bomb_rank_pressure(combo, state["level_rank"])
    response_cost = _response_material_cost(state, player_id, cards, combo)
    leader_left = len(state["players"].get(current_trick.get("player_id"), {}).get("hand", []))
    teammate_left = len(teammate_hand)

    penalty = 14.0
    if combo_type == "three":
        penalty += 7.0
    elif combo_type in ("full_house", "three_pairs", "steel_plate", "straight"):
        penalty += 4.5
    penalty += 8.5
    penalty += max(0.0, teammate_backstop - 0.72) * 12.0
    if leader_left >= 10:
        penalty += 2.5
    if leader_left >= 16:
        penalty += 1.5
    if teammate_left <= 6:
        penalty -= 2.5
    if teammate_left <= 3:
        penalty -= 2.0
    penalty += min(4.0, bomb_rank_pressure * 0.75)
    penalty += min(5.0, response_cost * 0.22)
    if _find_bomb_candidates(_remove_cards(hand, cards), state["level_rank"]):
        penalty -= 2.0
    return max(0.0, penalty) * probability


_HAND_DECOMP_CACHE: Dict[Tuple[int, Tuple[str, ...]], Dict[str, float]] = {}
_HAND_DECOMP_CACHE_LIMIT = 4096
_HAND_GLOBAL_DECOMP_CACHE: Dict[Tuple[int, Tuple[str, ...]], Dict[str, float]] = {}
_HAND_GLOBAL_DECOMP_CACHE_LIMIT = 2048


def _hand_decomposition_cache_key(hand: List[Dict], level_rank: int) -> Tuple[int, Tuple[str, ...]]:
    return level_rank, tuple(sorted(_card_label(card) for card in hand))


def _empty_hand_decomposition_summary() -> Dict[str, float]:
    return {
        "score": 0.0,
        "turns": 0.0,
        "singles": 0.0,
        "low_singles": 0.0,
        "control_singles": 0.0,
        "group_turns": 0.0,
        "bomb_turns": 0.0,
        "grouped_cards": 0.0,
        "special_material_turns": 0.0,
        "top_combo_size": 0.0,
        "plan_types": (),
    }


def _copy_hand_decomposition_summary(summary: Dict[str, float]) -> Dict[str, float]:
    copied = dict(summary)
    copied["plan_types"] = tuple(summary.get("plan_types", ()))
    return copied


def _copy_hand_structure_metrics(metrics: Dict[str, float]) -> Dict[str, float]:
    return dict(metrics)


def _public_history_signature(state: Dict) -> Tuple:
    """Identify recent actions and public card evidence used by the policy."""
    memories = state.get("round_memories") or []
    entry = memories[-1] if memories else {}
    public_evidence = (
        state.get("level_rank"),
        tuple(sorted(state.get("seen_cards") or [])),
        tuple(sorted((str(card_id), owner)
                     for card_id, owner in (state.get("known_card_owners") or {}).items())),
        tuple(sorted((pid, tuple(sorted(limits.items())))
                     for pid, limits in (state.get("pass_limits") or {}).items())),
    )
    tricks = []
    for trick in (entry.get("tricks") or [])[-6:]:
        actions = []
        for action in trick.get("actions") or []:
            cards = tuple(
                (
                    card.get("label"), card.get("rank"), card.get("suit"),
                    card.get("joker"), card.get("is_wild"),
                ) if isinstance(card, dict) else (str(card),)
                for card in action.get("cards") or []
            )
            actions.append((
                action.get("player_id"), action.get("type"),
                action.get("combo_type"), action.get("combo_size"),
                action.get("hand_count_after"), action.get("finished_rank"), cards,
            ))
        tricks.append((
            trick.get("leader_id"), trick.get("winner_id"), trick.get("status"),
            tuple(actions),
        ))
    return public_evidence, entry.get("round_number"), entry.get("level_rank"), tuple(tricks)


def _heuristic_position_cache_key(state: Dict, bot_id: str, depth: int) -> Tuple:
    """Identify the public position independently of candidate policy costs."""
    hand = state["players"].get(bot_id, {}).get("hand", [])
    hand_key = tuple(sorted(card["id"] for card in hand))
    current_trick = state.get("current_trick") or {}
    combo = current_trick.get("combo") or {}
    trick_key = (
        current_trick.get("player_id"),
        combo.get("type"),
        combo.get("rank_value"),
        combo.get("high_value"),
        tuple(current_trick.get("cards") or ()),
    )
    return (
        bot_id,
        depth,
        bool(state.get("_ai_sampled_world")),
        state.get("round_number"),
        state.get("phase"),
        state.get("current_turn"),
        int(state.get("pass_count", 0)),
        tuple(
            (
                pid, len(state["players"].get(pid, {}).get("hand", [])),
                bool(state["players"].get(pid, {}).get("finished")),
                state["players"].get(pid, {}).get("finish_rank"),
            )
            for pid in state.get("turn_order", [])
        ),
        _public_history_signature(state),
        hand_key,
        trick_key,
    )


def _heuristic_score_cache_key(state: Dict, bot_id: str, depth: int) -> Tuple:
    position = _heuristic_position_cache_key(state, bot_id, depth)
    policy = (_blacklist_cache_signature(state, bot_id) if _blacklist_separate_value(state)
              else ("legacy", _blacklist_value_mode()))
    mode = bool(getattr(_CORE_LOCAL, "legacy_heuristics", False))
    return position[:2] + (policy, mode) + position[2:]


def _store_heuristic_scored_candidates(
    state: Dict,
    bot_id: str,
    depth: int,
    scored: List[Tuple[Optional[List[int]], float, Dict[str, float]]],
) -> None:
    cache = state.setdefault("_ai_eval_cache", {})
    heuristic_cache = cache.setdefault("heuristic_scored_candidates", {})
    heuristic_cache[_heuristic_score_cache_key(state, bot_id, depth)] = [
        (
            None if cards is None else list(cards),
            float(score),
            dict(components),
        )
        for cards, score, components in scored
    ]


def _get_cached_heuristic_scored_candidates(
    state: Dict,
    bot_id: str,
    depth: int,
) -> Optional[List[Tuple[Optional[List[int]], float, Dict[str, float]]]]:
    cache = state.get("_ai_eval_cache") or {}
    heuristic_cache = cache.get("heuristic_scored_candidates") or {}
    cached = heuristic_cache.get(_heuristic_score_cache_key(state, bot_id, depth))
    if cached is None:
        return None
    return [
        (
            None if cards is None else list(cards),
            float(score),
            dict(components),
        )
        for cards, score, components in cached
    ]


def _actions_from_cached_heuristic_scores(
    cached: List[Tuple[Optional[List[int]], float, Dict[str, float]]],
) -> List[Dict]:
    actions: List[Dict] = []
    seen = set()
    for cards, _score, _components in cached:
        action = (
            {"type": "pass"}
            if cards is None
            else {"type": "play", "card_ids": list(cards)}
        )
        key = _mcts_action_key(action)
        if key in seen:
            continue
        seen.add(key)
        actions.append(action)
    return actions


def _decomposition_single_candidates(hand: List[Dict], level_rank: int) -> List[List[int]]:
    all_singles = _list_single_options(hand, level_rank, 0)
    if len(hand) <= 6:
        return all_singles

    counts = _rank_count_map(hand, level_rank)
    hand_map = _map_hand_by_id(hand)
    selected: List[List[int]] = []
    seen = set()

    def add(cards: List[int]) -> None:
        key = tuple(sorted(cards))
        if key in seen:
            return
        seen.add(key)
        selected.append(cards)

    for cards in all_singles[:2]:
        add(cards)
    for cards in all_singles[-2:]:
        add(cards)
    for card in hand:
        rank = card.get("rank")
        if _is_joker(card) or _is_wild(card, level_rank) or (rank is not None and counts.get(rank, 0) == 1):
            add([card["id"]])

    singles_ranked = []
    for cards in selected:
        card = hand_map.get(cards[0])
        if not card:
            continue
        value = _single_order_value(card, level_rank)
        singles_ranked.append((value, _is_joker(card), _is_wild(card, level_rank), cards))
    singles_ranked.sort(key=lambda item: (item[0], item[1], item[2]))
    return [cards for _, _, _, cards in singles_ranked]


def _decomposition_local_value(
    hand: List[Dict], cards: List[int], combo: Dict, level_rank: int,
    context: Optional[Tuple[Dict[int, Dict], Dict[int, int], Dict[int, int]]] = None,
) -> float:
    if context is None:
        hand_map = _map_hand_by_id(hand)
        counts = (_rank_count_map(hand, level_rank),
                  _rank_count_map(_remove_cards(hand, cards), level_rank))
    else:
        hand_map, before_counts, rank_by_id = context
        after_counts = dict(before_counts)
        for cid in set(cards):
            rank = rank_by_id.get(cid)
            if rank is not None:
                after_counts[rank] -= 1
                if not after_counts[rank]:
                    del after_counts[rank]
        counts = (before_counts, after_counts)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    combo_type = combo.get("type")
    type_base = {
        "straight_flush": 13.0,
        "bomb": 9.6,
        "steel_plate": 11.4,
        "three_pairs": 10.9,
        "straight": 10.2,
        "full_house": 9.8,
        "three": 7.1,
        "pair": 4.8,
        "single": 1.1,
    }
    value = type_base.get(combo_type, 3.0)
    value += len(cards) * 1.08
    value -= 4.25
    value += _shape_transition_score(hand, cards, level_rank, counts) * 0.62
    value -= _group_fragment_penalty(hand, cards, level_rank, combo, counts) * 1.05
    value -= _control_group_break_penalty(hand, cards, level_rank, counts) * 0.92

    if combo_type == "single" and play_cards:
        card = play_cards[0]
        single_value = _single_order_value(card, level_rank)
        if single_value >= 90:
            value += 3.0
        elif single_value >= 80:
            value += 2.2
        elif single_value >= 60:
            value += 0.7
        else:
            value -= 1.6 + (58 - single_value) * 0.24
        if not _is_joker(card) and not _is_wild(card, level_rank):
            rank = card.get("rank")
            rank_count = counts[0].get(rank, 0)
            if rank_count > 1:
                value -= 2.4 + (rank_count - 2) * 1.1
    else:
        value += min(3.2, _combo_numeric_value(combo) * 0.03)
        if combo_type in ("straight", "three_pairs", "steel_plate", "full_house"):
            value += 1.35
        elif combo_type == "three":
            value += 0.6

    if combo.get("uses_wild"):
        value -= 1.6
    if _cards_use_special_material(play_cards, level_rank):
        value -= 0.45
    if combo_type in BOMB_TYPES:
        value += 1.1 + _bomb_tier(combo) * 0.38
        if combo.get("uses_wild"):
            value -= 0.55
    return value


def _decomposition_candidates(hand: List[Dict], level_rank: int) -> List[Tuple[List[int], Dict, float]]:
    cache = getattr(_CORE_LOCAL, "decomposition_candidates", None)
    # IDs distinguish duplicate cards; faces distinguish reconstructed history
    # and determinized hands that reuse an ID for a different physical card.
    key = (level_rank, tuple(
        (card["id"], card.get("rank"), card.get("suit"), card.get("joker"))
        for card in hand
    ))
    if cache is not None and key in cache:
        # Combo descriptors contain only scalar values. Copy the two mutable
        # containers explicitly instead of recursively visiting every scalar.
        return [(list(cards), dict(combo), value) for cards, combo, value in cache[key]]
    result = _compute_decomposition_candidates(hand, level_rank)
    if cache is not None:
        if len(cache) >= 4096:
            cache.clear()
        cache[key] = [(list(cards), dict(combo), value) for cards, combo, value in result]
    return result


def _compute_decomposition_candidates(hand: List[Dict], level_rank: int) -> List[Tuple[List[int], Dict, float]]:
    config = {}
    options: List[List[int]] = []
    if hand and _can_play_all(hand, level_rank, config, None):
        options.append([card["id"] for card in hand])

    info = _hand_info(hand, level_rank)
    options.extend([cand["cards"] for cand in _find_bomb_candidates(hand, level_rank, info=info)])
    options.extend(_list_steel_plate_options(hand, level_rank, 0, info=info))
    options.extend(_list_three_pairs_options(hand, level_rank, 0, info=info))
    options.extend(_list_straight_options(hand, level_rank, 0, info=info))
    options.extend(_list_full_house_options(hand, level_rank, 0, info=info))
    options.extend(_list_rank_group_options(hand, level_rank, 0, 3, info=info))
    options.extend(_list_rank_group_options(hand, level_rank, 0, 2, info=info))
    options.extend(_decomposition_single_candidates(hand, level_rank))

    hand_map = _map_hand_by_id(hand)
    before_counts = _rank_count_map(hand, level_rank)
    is_joker = _CORE._is_joker
    is_wild = _CORE._is_wild
    rank_by_id = {card["id"]: card["rank"] for card in hand
                  if card.get("rank") is not None
                  and not is_joker(card) and not is_wild(card, level_rank)}
    context = (hand_map, before_counts, rank_by_id)
    by_type: Dict[str, List[Tuple[float, int, str, List[int], Dict]]] = {}
    for cards in _CORE._dedupe_card_sets(options):
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_combo(play_cards, level_rank, config)
        if not combo:
            continue
        local_value = _decomposition_local_value(hand, cards, combo, level_rank, context)
        combo_type = combo.get("type") or "unknown"
        by_type.setdefault(combo_type, []).append(
            (
                local_value,
                len(cards),
                _CORE._cards_key(cards),
                cards,
                combo,
            )
        )

    limits = {
        "straight_flush": 2,
        "bomb": 2,
        "steel_plate": 2,
        "three_pairs": 2,
        "straight": 3,
        "full_house": 3,
        "three": 4,
        "pair": 4,
        "single": 5,
    }
    if len(hand) <= 10:
        limits["single"] = 6
        limits["pair"] = 5

    kept: List[Tuple[List[int], Dict, float]] = []
    for combo_type, entries in by_type.items():
        entries.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)
        for local_value, _, _, cards, combo in entries[: limits.get(combo_type, 3)]:
            kept.append((cards, combo, local_value))

    priority = {
        "straight_flush": 8,
        "bomb": 7,
        "steel_plate": 6,
        "three_pairs": 6,
        "straight": 5,
        "full_house": 5,
        "three": 4,
        "pair": 3,
        "single": 1,
    }
    kept.sort(
        key=lambda item: (
            priority.get(item[1].get("type") or "", 0),
            item[2],
            len(item[0]),
            _CORE._cards_key(item[0]),
        ),
        reverse=True,
    )
    return kept[: (8 if len(hand) >= 16 else 10)]


def _fast_hand_decomposition_summary(hand: List[Dict], level_rank: int) -> Dict[str, float]:
    """Linear-time structural tail estimate used by the bounded detailed search."""
    cache = getattr(_CORE_LOCAL, "fast_decomposition_summaries", None)
    if cache is None or not hand:
        return _compute_fast_hand_decomposition_summary(hand, level_rank)
    # The calculation uses faces, not physical IDs. Preserve card order as well
    # so accumulation and tie ordering remain identical, including float bits.
    key = (level_rank, tuple((card.get("rank"), card.get("suit"), card.get("joker"))
                            for card in hand))
    cached = cache.get(key)
    if cached is not None:
        return _copy_hand_decomposition_summary(cached)
    result = _compute_fast_hand_decomposition_summary(hand, level_rank)
    if len(cache) >= 4096:
        cache.clear()
    # This cache is separate from complete decompositions and lasts one call;
    # a cheap leaf estimate can never replace a fully searched hand summary.
    cache[key] = _copy_hand_decomposition_summary(result)
    return result


def _compute_fast_hand_decomposition_summary(hand: List[Dict], level_rank: int) -> Dict[str, float]:
    if not hand:
        return _empty_hand_decomposition_summary()

    info = _hand_info(hand, level_rank)
    counts = {rank: len(cards) for rank, cards in info["normals_by_rank"].items()}
    working = dict(counts)
    summary = _empty_hand_decomposition_summary()
    plan_types: List[str] = []

    def add_group(combo_type: str, size: int, value: float, bomb: bool = False) -> None:
        summary["score"] += value
        summary["turns"] += 1.0
        summary["group_turns"] += 1.0
        summary["grouped_cards"] += float(size)
        summary["top_combo_size"] = max(summary["top_combo_size"], float(size))
        if bomb:
            summary["bomb_turns"] += 1.0
        if len(plan_types) < 6:
            plan_types.append(combo_type)

    # Natural bombs are stable enough to recognize without candidate expansion.
    for rank in _ranks_sorted_by_strength(level_rank, ascending=False):
        count = working.get(rank, 0)
        if count < 4:
            continue
        add_group("bomb", count, 5.35 + count * 1.08 + _bomb_tier_for_size(count) * 0.38, bomb=True)
        working[rank] = 0

    # Greedily extract high-card-saving compound shapes for the cheap tail only.
    for ranks, _high_value in reversed(_CORE.STEEL_PLATE_SEQUENCES):
        while all(working.get(rank, 0) >= 3 for rank in ranks):
            for rank in ranks:
                working[rank] -= 3
            add_group("steel_plate", 6, 13.6)
    for ranks, _high_value in reversed(_CORE.THREE_PAIRS_SEQUENCES):
        while all(working.get(rank, 0) >= 2 for rank in ranks):
            for rank in ranks:
                working[rank] -= 2
            add_group("three_pairs", 6, 13.1)
    for seq, _high_value in reversed(_CORE.STRAIGHT_SEQUENCES):
        while all(working.get(rank, 0) >= 1 for rank in seq):
            for rank in seq:
                working[rank] -= 1
            add_group("straight", 5, 11.35)

    triple_ranks = [rank for rank, count in working.items() if count >= 3]
    for triple_rank in sorted(triple_ranks, key=lambda rank: _point_order_value(rank, level_rank), reverse=True):
        # An earlier full house may have consumed two cards from this triple.
        # Recheck the live count instead of spending the same physical cards
        # twice. Prefer a complete pair to breaking another remaining triple.
        if working.get(triple_rank, 0) < 3:
            continue
        pairs = [rank for rank, count in working.items() if rank != triple_rank and count >= 2]
        if not pairs:
            continue
        pair_rank = min(pairs, key=lambda rank: (working[rank], _point_order_value(rank, level_rank)))
        working[triple_rank] -= 3
        working[pair_rank] -= 2
        add_group("full_house", 5, 10.95)

    for rank in _ranks_sorted_by_strength(level_rank, ascending=False):
        count = working.get(rank, 0)
        while count >= 3:
            add_group("three", 3, 6.1)
            count -= 3
        if count >= 2:
            add_group("pair", 2, 2.7)
            count -= 2
        working[rank] = count

    for rank, count in working.items():
        if count <= 0:
            continue
        value = _point_order_value(rank, level_rank)
        for _ in range(count):
            summary["turns"] += 1.0
            summary["singles"] += 1.0
            summary["top_combo_size"] = max(summary["top_combo_size"], 1.0)
            if value < LOW_SINGLE_VALUE_MAX:
                summary["low_singles"] += 1.0
                summary["score"] -= 2.0 + (LOW_SINGLE_VALUE_MAX - value) * 0.18
            elif value >= CONTROL_SINGLE_VALUE_MIN:
                summary["control_singles"] += 1.0
                summary["score"] += 1.2
            if len(plan_types) < 6:
                plan_types.append("single")

    special_cards = len(info["wild_cards"]) + len(info["jokers_big"]) + len(info["jokers_small"])
    if special_cards:
        summary["turns"] += float(special_cards)
        summary["singles"] += float(special_cards)
        summary["control_singles"] += float(special_cards)
        summary["special_material_turns"] += float(special_cards)
        summary["score"] += float(special_cards) * 1.6
        summary["top_combo_size"] = max(summary["top_combo_size"], 1.0)
        plan_types.extend("single" for _ in range(min(special_cards, max(0, 6 - len(plan_types)))))
    summary["plan_types"] = tuple(plan_types[:6])
    return summary


def _hand_decomposition_summary(hand: List[Dict], level_rank: int) -> Dict[str, float]:
    if not hand:
        return _empty_hand_decomposition_summary()

    if _bounded_finalist_scoring():
        return _fast_hand_decomposition_summary(hand, level_rank)

    if _deadline_expired():
        return _fast_hand_decomposition_summary(hand, level_rank)

    if len(hand) >= 23:
        counts = _rank_count_map(hand, level_rank)
        pair_ranks = sum(1 for count in counts.values() if count >= 2)
        triple_ranks = sum(1 for count in counts.values() if count >= 3)
        quad_ranks = sum(1 for count in counts.values() if count >= 4)
        structured_large_hand = (
            quad_ranks >= 2
            and (
                triple_ranks >= 1
                or pair_ranks >= 4
                or _longest_group_run(counts, 2) >= 3
                or _longest_run(list(counts.keys())) >= 5
            )
        )
        if not structured_large_hand:
            # Keep the large-hand shortcut on the same scale as the detailed
            # decomposition.  Returning an otherwise empty summary here made a
            # 23-card hand look like 23 independent turns, while removing one
            # card could suddenly reveal a five- or six-turn plan.
            return _fast_hand_decomposition_summary(hand, level_rank)

    cache_key = _hand_decomposition_cache_key(hand, level_rank)
    cached = _HAND_DECOMP_CACHE.get(cache_key)
    if cached is not None:
        return _copy_hand_decomposition_summary(cached)

    priority = {
        "straight_flush": 8,
        "bomb": 7,
        "steel_plate": 6,
        "three_pairs": 6,
        "straight": 5,
        "full_house": 5,
        "three": 4,
        "pair": 3,
        "single": 1,
    }

    def apply_step(
        current_hand: List[Dict],
        cards: List[int],
        combo: Dict,
        local_value: float,
        child: Dict[str, float],
    ) -> Dict[str, float]:
        hand_map = _map_hand_by_id(current_hand)
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        summary = _copy_hand_decomposition_summary(child)
        combo_type = combo.get("type") or "unknown"
        summary["score"] = child["score"] + local_value
        summary["turns"] = child["turns"] + 1.0
        if combo_type == "single":
            summary["singles"] = child["singles"] + 1.0
            single_value = combo.get("rank_value", 0)
            if single_value < 58:
                summary["low_singles"] = child["low_singles"] + 1.0
            elif single_value >= 60:
                summary["control_singles"] = child["control_singles"] + 1.0
        else:
            summary["group_turns"] = child["group_turns"] + 1.0
            summary["grouped_cards"] = child["grouped_cards"] + float(len(cards))
        if combo_type in BOMB_TYPES:
            summary["bomb_turns"] = child["bomb_turns"] + 1.0
        if combo.get("uses_wild") or any(_is_joker(card) for card in play_cards):
            summary["special_material_turns"] = child["special_material_turns"] + 1.0
        summary["top_combo_size"] = max(child["top_combo_size"], float(len(cards)))
        summary["plan_types"] = (combo_type,) + tuple(child.get("plan_types", ()))[:5]
        return summary

    timed_out = False

    def search(current_hand: List[Dict], ply: int = 0) -> Dict[str, float]:
        nonlocal timed_out
        if not current_hand:
            return _empty_hand_decomposition_summary()
        if _deadline_expired():
            timed_out = True
            return _fast_hand_decomposition_summary(current_hand, level_rank)
        candidates = _decomposition_candidates(current_hand, level_rank)
        if not candidates:
            fallback = _empty_hand_decomposition_summary()
            fallback["turns"] = float(len(current_hand))
            fallback["singles"] = float(len(current_hand))
            fallback["low_singles"] = float(
                sum(1 for card in current_hand if _single_order_value(card, level_rank) < LOW_SINGLE_VALUE_MAX)
            )
            fallback["control_singles"] = float(
                sum(1 for card in current_hand if _single_order_value(card, level_rank) >= CONTROL_SINGLE_VALUE_MIN)
            )
            fallback["score"] = -4.0 * len(current_hand)
            fallback["top_combo_size"] = 1.0
            fallback["plan_types"] = tuple("single" for _ in current_hand[:6])
            return fallback

        beam = 4 if len(current_hand) >= 12 else 6
        best_choice = None
        best_key = None
        for cards, combo, local_value in candidates[:beam]:
            remaining = _remove_cards(current_hand, cards)
            future = 0.0
            if remaining and ply < 1 and not _deadline_expired():
                next_candidates = _decomposition_candidates(remaining, level_rank)
                if next_candidates:
                    future = next_candidates[0][2] * 0.58
            choice_key = (
                local_value + future,
                priority.get(combo.get("type") or "", 0),
                len(cards),
                _combo_numeric_value(combo),
                -float(combo.get("uses_wild", False)),
            )
            if best_key is None or choice_key > best_key:
                best_key = choice_key
                best_choice = (cards, combo, remaining, local_value)
        if best_choice is None:
            return _empty_hand_decomposition_summary()
        cards, combo, remaining, local_value = best_choice
        child = search(remaining, ply + 1)
        return apply_step(current_hand, cards, combo, local_value, child)

    summary = _copy_hand_decomposition_summary(search(hand, 0))
    if not timed_out and not _deadline_expired():
        if len(_HAND_DECOMP_CACHE) >= _HAND_DECOMP_CACHE_LIMIT:
            _HAND_DECOMP_CACHE.clear()
        _HAND_DECOMP_CACHE[cache_key] = _copy_hand_decomposition_summary(summary)
    return summary


def _global_hand_decomposition_summary(hand: List[Dict], level_rank: int) -> Dict[str, float]:
    """Legacy NN feature search, not part of non-NN finalist scoring."""
    if not hand:
        return _empty_hand_decomposition_summary()
    if _bounded_finalist_scoring():
        return _fast_hand_decomposition_summary(hand, level_rank)
    if _deadline_expired():
        return _fast_hand_decomposition_summary(hand, level_rank)

    cache_key = _hand_decomposition_cache_key(hand, level_rank)
    cached = _HAND_GLOBAL_DECOMP_CACHE.get(cache_key)
    if cached is not None:
        return _copy_hand_decomposition_summary(cached)

    priority = {
        "straight_flush": 8,
        "bomb": 7,
        "steel_plate": 6,
        "three_pairs": 6,
        "straight": 5,
        "full_house": 5,
        "three": 4,
        "pair": 3,
        "single": 1,
    }

    def apply_step(
        current_hand: List[Dict],
        cards: List[int],
        combo: Dict,
        local_value: float,
        child: Dict[str, float],
    ) -> Dict[str, float]:
        hand_map = _map_hand_by_id(current_hand)
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        summary = _copy_hand_decomposition_summary(child)
        combo_type = combo.get("type") or "unknown"
        summary["score"] = child["score"] + local_value
        summary["turns"] = child["turns"] + 1.0
        if combo_type == "single":
            summary["singles"] = child["singles"] + 1.0
            single_value = combo.get("rank_value", 0)
            if single_value < LOW_SINGLE_VALUE_MAX:
                summary["low_singles"] = child["low_singles"] + 1.0
            elif single_value >= CONTROL_SINGLE_VALUE_MIN:
                summary["control_singles"] = child["control_singles"] + 1.0
        else:
            summary["group_turns"] = child["group_turns"] + 1.0
            summary["grouped_cards"] = child["grouped_cards"] + float(len(cards))
        if combo_type in BOMB_TYPES:
            summary["bomb_turns"] = child["bomb_turns"] + 1.0
        if combo.get("uses_wild") or any(_is_joker(card) for card in play_cards):
            summary["special_material_turns"] = child["special_material_turns"] + 1.0
        summary["top_combo_size"] = max(child["top_combo_size"], float(len(cards)))
        summary["plan_types"] = (combo_type,) + tuple(child.get("plan_types", ()))[:5]
        return summary

    local_cache: Dict[Tuple[Tuple[int, Tuple[str, ...]], int], Tuple[Dict[str, float], bool]] = {}

    def diversified_candidates(
        candidates: List[Tuple[List[int], Dict, float]],
        width: int,
    ) -> List[Tuple[List[int], Dict, float]]:
        best_by_type: Dict[str, Tuple[List[int], Dict, float]] = {}
        for entry in candidates:
            combo_type = entry[1].get("type") or "unknown"
            existing = best_by_type.get(combo_type)
            if existing is None or entry[2] > existing[2]:
                best_by_type[combo_type] = entry
        selected = sorted(best_by_type.values(), key=lambda item: item[2], reverse=True)
        seen = {_cards_key(item[0]) for item in selected}
        for entry in sorted(candidates, key=lambda item: item[2], reverse=True):
            if len(selected) >= width:
                break
            key = _cards_key(entry[0])
            if key in seen:
                continue
            seen.add(key)
            selected.append(entry)
        return selected[:width]

    def summary_key(summary: Dict[str, float]) -> Tuple[float, float, float, float, float]:
        return (
            float(summary.get("score", 0.0)),
            -float(summary.get("turns", 0.0)),
            -float(summary.get("low_singles", 0.0)),
            float(summary.get("grouped_cards", 0.0)),
            -float(summary.get("special_material_turns", 0.0)),
        )

    def search(current_hand: List[Dict], budget: int) -> Tuple[Dict[str, float], bool]:
        if not current_hand:
            return _empty_hand_decomposition_summary(), False
        if _deadline_expired():
            return _fast_hand_decomposition_summary(current_hand, level_rank), True
        if budget <= 1:
            return _fast_hand_decomposition_summary(current_hand, level_rank), False

        memo_key = (_hand_decomposition_cache_key(current_hand, level_rank), budget)
        memoized = local_cache.get(memo_key)
        if memoized is not None:
            return _copy_hand_decomposition_summary(memoized[0]), memoized[1]
        candidates = _decomposition_candidates(current_hand, level_rank)
        if not candidates:
            fallback = _empty_hand_decomposition_summary()
            fallback["turns"] = float(len(current_hand))
            fallback["singles"] = float(len(current_hand))
            fallback["low_singles"] = float(
                sum(
                    1
                    for card in current_hand
                    if _single_order_value(card, level_rank) < LOW_SINGLE_VALUE_MAX
                )
            )
            fallback["control_singles"] = float(
                sum(
                    1
                    for card in current_hand
                    if _single_order_value(card, level_rank) >= CONTROL_SINGLE_VALUE_MIN
                )
            )
            fallback["score"] = -4.0 * len(current_hand)
            fallback["top_combo_size"] = 1.0
            fallback["plan_types"] = tuple("single" for _ in current_hand[:6])
            return fallback, False

        beam = 3 if len(current_hand) >= 14 else 4 if len(current_hand) >= 8 else 5
        branches = diversified_candidates(candidates, min(beam, max(1, budget - 1)))
        child_budget = max(1, (budget - 1) // max(1, len(branches)))
        best_summary = None
        best_key = None
        timed_out = False
        for cards, combo, local_value in branches:
            if _deadline_expired():
                timed_out = True
                break
            remaining = _remove_cards(current_hand, cards)
            child, child_timed_out = search(remaining, child_budget)
            timed_out = timed_out or child_timed_out
            summary = apply_step(current_hand, cards, combo, local_value, child)
            choice_key = summary_key(summary) + (
                priority.get(combo.get("type") or "", 0),
                len(cards),
                _combo_numeric_value(combo),
            )
            if best_key is None or choice_key > best_key:
                best_key = choice_key
                best_summary = summary

        if best_summary is None:
            best_summary = _fast_hand_decomposition_summary(current_hand, level_rank)
            timed_out = timed_out or _deadline_expired()
        result = _copy_hand_decomposition_summary(best_summary)
        if not timed_out:
            local_cache[memo_key] = (_copy_hand_decomposition_summary(result), False)
        return result, timed_out

    node_budget = 28 if len(hand) >= 14 else 40 if len(hand) >= 8 else 64
    searched, timed_out = search(hand, node_budget)
    baseline = _hand_decomposition_summary(hand, level_rank)
    use_beam = (
        searched.get("turns", float(len(hand))) + 0.5 < baseline.get("turns", float(len(hand)))
        or (
            abs(searched.get("turns", 0.0) - baseline.get("turns", 0.0)) <= 0.5
            and searched.get("low_singles", 0.0) + 0.5 < baseline.get("low_singles", 0.0)
            and searched.get("score", 0.0) >= baseline.get("score", 0.0) - 1.0
        )
    )
    summary = _copy_hand_decomposition_summary(searched if use_beam else baseline)
    # Baseline comparison runs after the search and can itself hit the deadline.
    # Its fast fallback must not be promoted to a complete global cache entry.
    if not timed_out and not _deadline_expired():
        if len(_HAND_GLOBAL_DECOMP_CACHE) >= _HAND_GLOBAL_DECOMP_CACHE_LIMIT:
            _HAND_GLOBAL_DECOMP_CACHE.clear()
        _HAND_GLOBAL_DECOMP_CACHE[cache_key] = _copy_hand_decomposition_summary(summary)
    return summary


def _longest_run(ranks: List[int]) -> int:
    if not ranks:
        return 0
    ranks_sorted = sorted(set(ranks))
    best = 1
    current = 1
    for idx in range(1, len(ranks_sorted)):
        if ranks_sorted[idx] == ranks_sorted[idx - 1] + 1:
            current += 1
        else:
            best = max(best, current)
            current = 1
    return max(best, current)


def _longest_group_run(rank_counts: Dict[int, int], min_count: int) -> int:
    ranks = [rank for rank, count in rank_counts.items() if count >= min_count]
    return _longest_run(ranks)


def _control_card_score(hand: List[Dict], level_rank: int) -> float:
    score = 0.0
    for card in hand:
        joker = card.get("joker")
        if joker == "big":
            score += 2.0
            continue
        if joker == "small":
            score += 1.5
            continue
        value = _single_order_value(card, level_rank)
        if value >= 80:
            score += 1.0
        elif value >= 60:
            score += 0.4
    return score


def _independent_bomb_reserve(
    hand: List[Dict], level_rank: int, bombs: List[Dict], reserve_factor: float,
) -> float:
    """Estimate executable bomb inventory without sharing physical cards.

    Regenerate on residual hands: candidates use a canonical physical wildcard
    or rank copy, which must be reassigned after the first bomb spends it.
    Thus two triples and two wildcards can supply two independent bombs, and
    eight natural copies can supply two fours. A static candidate conflict
    graph would incorrectly treat these canonical copies as shared resources.

    This is a bounded beam, not an exhaustive partition solver. Each retained
    value belongs to a feasible plan; pruning can underestimate the reserve but
    cannot invent mutually exclusive bombs. Bound the work because this metric
    is also evaluated on many sampled hands inside each root decision.
    """
    if not bombs:
        return 0.0
    bits = {card["id"]: 1 << index for index, card in enumerate(hand)}
    full_mask = (1 << len(hand)) - 1
    low_anchor = _point_order_value(3, level_rank)
    beam_width = 32
    frontier = {full_mask: 0.0}
    best_value = 0.0
    while frontier:
        expanded: Dict[int, float] = {}
        for mask, value in frontier.items():
            remaining = [card for card in hand if mask & bits[card["id"]]]
            options = bombs if mask == full_mask else _find_bomb_candidates(remaining, level_rank)
            for bomb in options:
                spent = sum(bits[card_id] for card_id in bomb["cards"])
                base = 1.2 + 0.8 * bomb.get("tier", 0)
                if bomb["type"] == "bomb":
                    base += max(0.0, bomb.get("rank_value", low_anchor) - low_anchor) * 0.45
                elif bomb["type"] == "straight_flush":
                    base += 1.0
                elif bomb["type"] == "heavenly":
                    base += 2.0
                total = value + base * reserve_factor
                residual = mask ^ spent
                expanded[residual] = max(expanded.get(residual, 0.0), total)
                best_value = max(best_value, total)
        frontier = dict(sorted(expanded.items(), key=lambda item: (-item[1], item[0]))[:beam_width])
    return best_value


def _bounded_hand_value_cache_key(hand: List[Dict], level_rank: int, kind: str) -> Tuple:
    # A single top-level call owns this cache. Preserve physical identity and
    # order so bounded bomb-plan ties and floating accumulation are unchanged.
    return (kind, level_rank, tuple(
        (card["id"], card.get("rank"), card.get("suit"), card.get("joker"))
        for card in hand
    ))


def _hand_structure_metrics(hand: List[Dict], level_rank: int) -> Dict[str, float]:
    if not hand:
        return {
            "pair_ranks": 0.0,
            "pure_pair_ranks": 0.0,
            "triple_ranks": 0.0,
            "quad_ranks": 0.0,
            "singles": 0.0,
            "wild_count": 0.0,
            "joker_big": 0.0,
            "joker_small": 0.0,
            "low_single_burden": 0.0,
            "grouped_control": 0.0,
            "max_run": 0.0,
            "pair_run": 0.0,
            "triple_run": 0.0,
            "turn_savings": 0.0,
            "shape_synergy": 0.0,
            "bomb_reserve": 0.0,
            "wild_structure_potential": 0.0,
            "decomp_score": 0.0,
            "decomp_turns": 0.0,
            "decomp_singles": 0.0,
            "decomp_low_singles": 0.0,
            "decomp_grouped_cards": 0.0,
            "decomp_bomb_turns": 0.0,
            "decomp_special_turns": 0.0,
        }

    bounded = _bounded_finalist_scoring()
    bounded_cache = getattr(_CORE_LOCAL, "bounded_hand_values", None) if bounded else None
    bounded_key = _bounded_hand_value_cache_key(hand, level_rank, "metrics") if bounded_cache is not None else None
    if bounded_cache is not None and bounded_key in bounded_cache:
        return dict(bounded_cache[bounded_key])
    cache_key = _hand_decomposition_cache_key(hand, level_rank)
    if not bounded:
        cached = _HAND_STRUCTURE_CACHE.get(cache_key)
        if cached is not None:
            return _copy_hand_structure_metrics(cached)

    info = _hand_info(hand, level_rank)
    strength = _rank_strength(level_rank)
    rank_counts = {rank: len(cards) for rank, cards in info["normals_by_rank"].items()}
    counts = list(rank_counts.values())
    pair_ranks = sum(1 for count in counts if count >= 2)
    pure_pair_ranks = sum(1 for count in counts if count == 2)
    triple_ranks = sum(1 for count in counts if count >= 3)
    quad_ranks = sum(1 for count in counts if count >= 4)
    singles = sum(1 for count in counts if count == 1)
    wild_count = len(info["wild_cards"])
    joker_big = len(info["jokers_big"])
    joker_small = len(info["jokers_small"])

    low_single_burden = 0.0
    for rank, count in rank_counts.items():
        if count != 1:
            continue
        low_single_burden += max(0.0, 56 - strength[rank]) * 0.18

    grouped_control = 0.0
    for rank, count in rank_counts.items():
        if count < 2:
            continue
        strength_bonus = max(0.0, strength[rank] - 56)
        if strength_bonus <= 0:
            continue
        grouped_control += strength_bonus * min(count, 4) * 0.18
        if count >= 4:
            grouped_control += 0.7 + strength_bonus * 0.35 + (count - 4) * 0.45

    max_run = _longest_run(list(rank_counts.keys()))
    pair_run = _longest_group_run(rank_counts, 2)
    triple_run = _longest_group_run(rank_counts, 3)

    turn_savings = 0.0
    for count in counts:
        if count >= 4:
            turn_savings += 3.0
        elif count == 3:
            turn_savings += 2.0
        elif count == 2:
            turn_savings += 1.0
    if max_run >= 5:
        turn_savings += 2.5
    elif max_run == 4 and wild_count >= 1:
        turn_savings += 1.5
    elif max_run == 3 and wild_count >= 2:
        turn_savings += 1.0

    shape_synergy = 0.0
    if pure_pair_ranks >= 1 and triple_ranks >= 1:
        shape_synergy += 1.0
    if pair_run >= 3:
        shape_synergy += 2.0 + min(1.0, (pair_run - 3) * 0.5)
    if triple_run >= 2:
        shape_synergy += 1.2 + min(0.8, (triple_run - 2) * 0.4)
    if max_run >= 5:
        shape_synergy += 1.5 + min(1.0, (max_run - 5) * 0.3)

    bombs = _find_bomb_candidates(hand, level_rank)
    reserve_factor = 1.0 + min(0.7, max(0.0, (len(hand) - 6) * 0.07))
    bomb_reserve = _independent_bomb_reserve(hand, level_rank, bombs, reserve_factor)

    decomp = _hand_decomposition_summary(hand, level_rank)

    metrics = {
        "pair_ranks": float(pair_ranks),
        "pure_pair_ranks": float(pure_pair_ranks),
        "triple_ranks": float(triple_ranks),
        "quad_ranks": float(quad_ranks),
        "singles": float(singles),
        "wild_count": float(wild_count),
        "joker_big": float(joker_big),
        "joker_small": float(joker_small),
        "low_single_burden": low_single_burden,
        "grouped_control": grouped_control,
        "max_run": float(max_run),
        "pair_run": float(pair_run),
        "triple_run": float(triple_run),
        "turn_savings": turn_savings,
        "shape_synergy": shape_synergy,
        "bomb_reserve": bomb_reserve,
        "wild_structure_potential": _wild_structure_potential(hand, level_rank),
        "decomp_score": float(decomp.get("score", 0.0)),
        "decomp_turns": float(decomp.get("turns", 0.0)),
        "decomp_singles": float(decomp.get("singles", 0.0)),
        "decomp_low_singles": float(decomp.get("low_singles", 0.0)),
        "decomp_grouped_cards": float(decomp.get("grouped_cards", 0.0)),
        "decomp_bomb_turns": float(decomp.get("bomb_turns", 0.0)),
        "decomp_special_turns": float(decomp.get("special_material_turns", 0.0)),
    }
    if not bounded and not _deadline_expired():
        if len(_HAND_STRUCTURE_CACHE) >= _HAND_STRUCTURE_CACHE_LIMIT:
            _HAND_STRUCTURE_CACHE.clear()
        _HAND_STRUCTURE_CACHE[cache_key] = _copy_hand_structure_metrics(metrics)
    if bounded_cache is not None and not _deadline_expired():
        if len(bounded_cache) >= 4096:
            bounded_cache.clear()
        bounded_cache[bounded_key] = dict(metrics)
    return metrics


def _hand_strength_score(hand: List[Dict], level_rank: int) -> float:
    if not hand:
        return 0.0
    bounded = _bounded_finalist_scoring()
    bounded_cache = getattr(_CORE_LOCAL, "bounded_hand_values", None) if bounded else None
    bounded_key = _bounded_hand_value_cache_key(hand, level_rank, "strength") if bounded_cache is not None else None
    if bounded_cache is not None and bounded_key in bounded_cache:
        return bounded_cache[bounded_key]
    cache_key = _hand_decomposition_cache_key(hand, level_rank)
    if not bounded:
        cached = _HAND_STRENGTH_CACHE.get(cache_key)
        if cached is not None:
            return cached
    metrics = _hand_structure_metrics(hand, level_rank)

    score = 0.0
    score += metrics["pair_ranks"] * 0.8
    score += metrics["triple_ranks"] * 1.4
    score += metrics["quad_ranks"] * 1.9
    score -= metrics["singles"] * 0.35
    score -= min(3.0, metrics["low_single_burden"])
    score += metrics["wild_count"] * 0.7
    score += metrics["joker_big"] * 2.2 + metrics["joker_small"] * 1.5
    if metrics["joker_small"] >= 2:
        score += 2.4
    if metrics["joker_big"] >= 2:
        score += 3.2

    if metrics["triple_ranks"] >= 1 and (metrics["pair_ranks"] >= 2 or metrics["triple_ranks"] >= 2):
        score += 1.2
    if metrics["pair_ranks"] >= 3:
        score += 1.0
    if metrics["triple_ranks"] >= 2:
        score += 1.6
    score += min(2.6, metrics["shape_synergy"] * 0.9)
    score += min(5.5, metrics["grouped_control"])

    if metrics["max_run"] >= 5:
        score += 1.4
    elif metrics["max_run"] == 4 and metrics["wild_count"] >= 1:
        score += 0.9
    elif metrics["max_run"] == 3 and metrics["wild_count"] >= 2:
        score += 0.6
    score += min(6.0, metrics["turn_savings"] * 0.55)
    score += min(7.0, metrics["bomb_reserve"])
    score += min(8.5, metrics["wild_structure_potential"] * 0.52)
    score += min(9.0, metrics["decomp_score"] * 0.42)
    score += min(4.0, max(0.0, len(hand) - metrics["decomp_turns"]) * 0.52)
    score -= metrics["decomp_low_singles"] * 0.55
    score -= max(0.0, metrics["decomp_singles"] - 2.0) * 0.18
    score += min(2.6, metrics["decomp_grouped_cards"] * 0.07)
    score += metrics["decomp_bomb_turns"] * 0.32
    score -= metrics["decomp_special_turns"] * 0.18
    if not bounded and not _deadline_expired():
        if len(_HAND_STRENGTH_CACHE) >= _HAND_STRENGTH_CACHE_LIMIT:
            _HAND_STRENGTH_CACHE.clear()
        _HAND_STRENGTH_CACHE[cache_key] = score
    if bounded_cache is not None and not _deadline_expired():
        if len(bounded_cache) >= 4096:
            bounded_cache.clear()
        bounded_cache[bounded_key] = score
    return score


def _estimated_turns_to_finish(hand: List[Dict], level_rank: int) -> float:
    if not hand:
        return 0.0
    bounded = _bounded_finalist_scoring()
    bounded_cache = getattr(_CORE_LOCAL, "bounded_hand_values", None) if bounded else None
    legacy = bool(getattr(_CORE_LOCAL, "legacy_heuristics", False))
    bounded_key = _bounded_hand_value_cache_key(
        hand, level_rank, "legacy_turns" if legacy else "turns",
    ) if bounded_cache is not None else None
    if bounded_cache is not None and bounded_key in bounded_cache:
        return bounded_cache[bounded_key]
    cache_key = (legacy, _hand_decomposition_cache_key(hand, level_rank))
    if not bounded:
        cached = _HAND_TURNS_CACHE.get(cache_key)
        if cached is not None:
            return cached
    complete = True
    if legacy:
        metrics = _hand_structure_metrics(hand, level_rank)
        turns = float(len(hand))
        turns -= metrics["turn_savings"]
        turns -= metrics["shape_synergy"]
        turns -= min(1.0, metrics["wild_count"] * 0.22 + metrics["joker_small"] * 0.18 + metrics["joker_big"] * 0.28)
        turns += min(2.4, metrics["low_single_burden"] * 0.12)
        turns -= min(1.2, metrics["grouped_control"] * 0.08)
        decomp_turns = metrics["decomp_turns"]
        if decomp_turns > 0:
            decomp_turns += metrics["decomp_low_singles"] * 0.18
            decomp_turns += metrics["decomp_special_turns"] * 0.08
            turns = min(turns, decomp_turns)
        result = max(1.0, turns)
    else:
        partition = partition_hand(hand, level_rank, node_limit=96 if bounded else 512,
                                   expired=_deadline_expired)
        result = float(partition.turns)
        for group in partition.groups:
            if any(group[13:]):
                result += 0.08
            if sum(group) == 1:
                rank = next((index + 2 for index, quantity in enumerate(group[:13]) if quantity), None)
                if rank is not None and _point_order_value(rank, level_rank) < LOW_SINGLE_VALUE_MAX:
                    result += 0.18
        complete = partition.complete
    if complete and not bounded and not _deadline_expired():
        if len(_HAND_TURNS_CACHE) >= _HAND_TURNS_CACHE_LIMIT:
            _HAND_TURNS_CACHE.clear()
        _HAND_TURNS_CACHE[cache_key] = result
    if bounded_cache is not None and not _deadline_expired():
        if len(bounded_cache) >= 4096:
            bounded_cache.clear()
        bounded_cache[bounded_key] = result
    return result

def _predict_finish_order(
    state: Dict,
    adjusted_counts: Dict[str, int],
    adjusted_turns: Optional[Dict[str, float]] = None,
) -> List[str]:
    finished = list(state.get("finish_order", []) or [])
    remaining = [pid for pid in state["turn_order"] if pid not in finished]
    order_index = {pid: idx for idx, pid in enumerate(state["turn_order"])}
    level_rank = state.get("level_rank", 2)

    def predicted_turns(pid: str) -> float:
        if adjusted_turns and pid in adjusted_turns:
            return adjusted_turns[pid]
        return _estimated_turns_to_finish(state["players"][pid]["hand"], level_rank)

    remaining.sort(
        key=lambda pid: (
            predicted_turns(pid),
            adjusted_counts.get(pid, len(state["players"][pid]["hand"])),
            order_index[pid],
        )
    )
    return finished + remaining


def _predicted_team_upgrade_value(state: Dict, bot_id: str, order: List[str]) -> float:
    """Score a predicted order with the same zero-sum upgrade objective as play."""
    if len(order) != 4:
        return 0.0
    winning_team = _team_of(state, order[0])
    partner_rank = next(
        (rank for rank, pid in enumerate(order[1:], 2) if _team_of(state, pid) == winning_team),
        None,
    )
    if partner_rank is None:
        return 0.0
    # Preserve roughly the former heuristic scale, but do not reward a losing
    # 2/3 finish or give the two teams different values for the same outcome.
    points = 5 - partner_rank
    return float(3 * points if _team_of(state, bot_id) == winning_team else -3 * points)


def _team_finish_score(
    state: Dict,
    bot_id: str,
    bot_remaining: int,
    bot_hand: Optional[List[Dict]] = None,
) -> float:
    level_rank = state.get("level_rank", 2)
    hand = bot_hand if bot_hand is not None else state["players"][bot_id]["hand"]
    return _team_finish_score_with_turn_override(
        state, bot_id, bot_remaining, _estimated_turns_to_finish(hand, level_rank),
    )


def _public_finish_turn_panels(state: Dict, observer_id: str) -> List[Dict[str, float]]:
    """Use a fixed public-pool prior, never the server's actual hidden hands.

    Reuse the same small panel for every candidate of a decision. Publicly
    known owners are locked; voluntary passes do not rule out a hand. These
    inexpensive shape estimates are an ordering prior, not a rollout result.
    """
    # Policy costs must not redraw the public hand panel or alter its seed.
    # All candidates and raw/net evaluations compare the same sampled worlds.
    key = (_heuristic_position_cache_key(state, observer_id, 0), _bounded_finalist_scoring(),
           bool(getattr(_CORE_LOCAL, "legacy_heuristics", False)))
    cache = state.setdefault("_ai_eval_cache", {}).setdefault("public_finish_turns", {})
    if key in cache:
        return cache[key]
    targets = [pid for pid in state["turn_order"] if pid != observer_id]
    pool = _lead_unknown_pool_cards(state, observer_id)
    owners = {}
    for cid, pid in (state.get("known_card_owners") or {}).items():
        try:
            owners[int(cid)] = pid
        except (TypeError, ValueError):
            continue
    locked = {pid: [card for card in pool if owners.get(card["id"]) == pid] for pid in targets}
    available = [card for card in pool if owners.get(card["id"]) not in targets]
    seed = hashlib.blake2b(repr(key[0]).encode("utf-8"), digest_size=8).digest()
    rng = random.Random(int.from_bytes(seed, "big"))
    panels = []
    for _ in range(8):
        shuffled = list(available)
        rng.shuffle(shuffled)
        offset = 0
        turns = {}
        for pid in targets:
            count = len(state["players"][pid]["hand"])
            known = locked[pid][:count]
            needed = max(0, count - len(known))
            sampled = known + shuffled[offset:offset + needed]
            offset += needed
            turns[pid] = _estimated_turns_to_finish(sampled, state["level_rank"])
        panels.append(turns)
    if not _deadline_expired():
        cache[key] = panels
    return panels


def _team_finish_score_with_turn_override(
    state: Dict,
    bot_id: str,
    bot_remaining: int,
    bot_turns: float,
) -> float:
    counts = {pid: len(state["players"][pid]["hand"]) for pid in state["turn_order"]}
    counts[bot_id] = bot_remaining
    level_rank = state.get("level_rank", 2)
    if state.get("_ai_sampled_world"):
        panels = [{pid: _estimated_turns_to_finish(state["players"][pid]["hand"], level_rank)
                   for pid in state["turn_order"] if pid != bot_id}]
    else:
        panels = _public_finish_turn_panels(state, bot_id)
    values = []
    for panel in panels:
        turns = {**panel, bot_id: bot_turns}
        predicted = _predict_finish_order(state, counts, turns)
        values.append(_predicted_team_upgrade_value(state, bot_id, predicted))
    mean = sum(values) / len(values)
    if len(values) > 1 and min(values) < 0 < max(values):
        # A small public panel disagreeing on the winning team is weak
        # evidence. Shrink one standard error toward neutral so a noisy
        # predicted placing cannot outweigh a clean, concrete takeover.
        variance = sum((value - mean) ** 2 for value in values) / (len(values) - 1)
        mean = math.copysign(max(0.0, abs(mean) - math.sqrt(variance / len(values))), mean)
    return mean


def _team_finish_visibility_weight(state: Dict, bot_id: str) -> float:
    seen_cards = len(state.get("seen_cards", []) or [])
    current_trick = state.get("current_trick") or {}
    seen_cards += len(current_trick.get("cards") or [])

    round_entries = state.get("round_memories") or []
    round_entry = round_entries[-1] if round_entries else None
    public_actions = 0
    if round_entry:
        for trick in round_entry.get("tricks", []) or []:
            for action in trick.get("actions", []) or []:
                if action.get("type") in ("play", "pass"):
                    public_actions += 1

    finished_count = len(state.get("finish_order", []) or [])
    active_opponents = [
        pid
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, bot_id) and not state["players"][pid]["finished"]
    ]

    weight = 0.18
    weight += min(0.42, seen_cards * 0.012)
    weight += min(0.22, public_actions * 0.02)
    weight += min(0.28, finished_count * 0.14)
    if active_opponents:
        shortest_opp = min(len(state["players"][pid]["hand"]) for pid in active_opponents)
        if shortest_opp <= 8:
            weight += 0.08
        if shortest_opp <= 5:
            weight += 0.12
        if shortest_opp <= 3:
            weight += 0.12
    if state.get("current_trick"):
        weight += 0.08
    return max(0.18, min(1.0, weight))


def _bot_estimate_opponent_can_beat(state: Dict, opponent_id: str, combo: Dict) -> bool:
    combo_type = combo.get("type")
    if combo_type in ("bomb", "straight_flush", "heavenly"):
        return True
    limits = state.get("pass_limits", {}).get(opponent_id, {})
    limit = limits.get(combo_type)
    if limit is None:
        return True
    value = _combo_value(combo)
    return value <= limit


def _hand_state_value_components(state: Dict, bot_id: str, hand: List[Dict]) -> Dict[str, float]:
    level_rank = state["level_rank"]
    remaining = len(hand)
    turns = _estimated_turns_to_finish(hand, level_rank)
    strength = _hand_strength_score(hand, level_rank)
    control = _control_card_score(hand, level_rank)
    finish_weight = _team_finish_visibility_weight(state, bot_id)
    components: Dict[str, float] = {
        "team_finish": _team_finish_score(state, bot_id, remaining, bot_hand=hand) * 2.2 * finish_weight,
    }
    if remaining == 0:
        components["finished_hand"] = 42.0
        return components
    components["turn_efficiency"] = -turns * 0.34
    structure_credit = max(0.0, remaining - turns)
    if structure_credit > 0.001:
        components["structure_credit"] = structure_credit * 0.75
    if abs(strength) > 0.001:
        components["hand_strength"] = strength * 0.48
    components["hand_pressure"] = -remaining * 0.06
    if control > 0.001:
        components["control_stock"] = min(3.2, control * 0.22)
    return components


def _settled_round_value(state: Dict, bot_id: str) -> Optional[float]:
    """Return exact team utility once the round's upgrade result is decided.

    Finishing personally has no additional value after the team result is
    known. Two teammates finishing first already settle a three-point win,
    even while the engine is still playing out the remaining places.
    """
    order = state.get("finish_order") or []
    if not order:
        return None
    winning_team = _team_of(state, order[0])
    partner_rank = next(
        (rank for rank, pid in enumerate(order[1:], 2) if _team_of(state, pid) == winning_team),
        None,
    )
    if partner_rank is None:
        if len(order) < 3:
            return None
        partner_rank = 4
    points = {2: 3, 3: 2, 4: 1}[partner_rank]
    magnitude = points * 100
    # Match victory requires winning a round already played as the A dealer.
    # Merely upgrading to A still leaves that final round to be played.
    if state.get("phase") == "playing":
        level = state.get("teams", {}).get(winning_team, {}).get("level", 2)
        partner_requirement_met = (
            not state.get("config", {}).get("require_partner_not_last_for_a")
            or partner_rank != 4
        )
        if (winning_team == state.get("dealer_team")
                and level >= 14 and partner_requirement_met):
            magnitude = 1000
    # Keep decided outcomes outside ordinary nonterminal shape/tempo scores.
    return float(magnitude if _team_of(state, bot_id) == winning_team else -magnitude)


def _possible_round_value_bounds(state: Dict, bot_id: str) -> Optional[Tuple[float, float]]:
    """Bound the remaining team outcome using only already public finish places."""
    order = list(state.get("finish_order") or [])
    if not order:
        return None
    remaining = [pid for pid in state["turn_order"] if pid not in order]
    projected = dict(state)
    values = []
    # A known first place leaves at most six orders. Reuse the exact settlement
    # utility so match victory and the partner-last rule use the same scale.
    for tail in itertools.permutations(remaining):
        projected["finish_order"] = order + list(tail)
        value = _settled_round_value(projected, bot_id)
        if value is not None:
            values.append(value)
    return (min(values), max(values)) if values else None


class _IncompleteStateEvaluation(Exception):
    """A required leaf feature could not finish within the scoring budget."""


def _evaluate_state_for_bot(state: Dict, bot_id: str) -> float:
    if _blacklist_separate_value(state) and not _blacklist_value_mode():
        with _blacklist_value_scoring():
            return _evaluate_state_for_bot(state, bot_id)
    if state.get("game_over"):
        return 1000.0 if state.get("winner_team") == _team_of(state, bot_id) else -1000.0
    settled = _settled_round_value(state, bot_id)
    if settled is not None:
        return settled
    hand = state["players"][bot_id]["hand"]
    score = sum(_hand_state_value_components(state, bot_id, hand).values())
    finish_pressure = _opponent_finish_pressure_penalty(state, bot_id)
    if finish_pressure > 0.0:
        score -= finish_pressure

    teammate = _teammate_of(state, bot_id)
    current_trick = state.get("current_trick")
    if current_trick:
        leader = current_trick.get("player_id")
        if leader is not None:
            if leader == bot_id:
                score += 2.6
            elif _team_of(state, leader) == _team_of(state, bot_id):
                score += max(1.5, _teammate_protect_bonus(state, bot_id) * 0.35)
            else:
                score -= 2.2
                if state.get("current_turn") == bot_id:
                    response_score, response_complete = _best_response_play_score_result(
                        state, bot_id, 3, non_bomb_only=True
                    )
                    if not response_complete:
                        raise _IncompleteStateEvaluation
                    if response_score is not None and response_score > 0:
                        score -= min(6.5, response_score * 0.7)
                    else:
                        bomb_profile = _high_single_bomb_profile(state, bot_id)
                        opportunity = _best_takeover_opportunity(state, bot_id)
                        if opportunity > 0:
                            score -= min(4.5, opportunity * 1.1)
                        if bomb_profile:
                            rank_pressure = bomb_profile["rank_pressure"]
                            if rank_pressure <= 2.5:
                                score -= 4.5 - rank_pressure * 1.2
                            elif rank_pressure >= 4.0:
                                score += (rank_pressure - 3.5) * 2.0
        single_finish_window = _single_lead_finish_window_penalty(state, bot_id)
        if single_finish_window > 0.0:
            score -= single_finish_window
        active_escape_window = _active_lead_escape_window_penalty(state, bot_id)
        if active_escape_window > 0.0:
            score -= active_escape_window

    if teammate and not state["players"][teammate]["finished"]:
        teammate_remaining = len(state["players"][teammate]["hand"])
        control = _control_card_score(hand, state["level_rank"])
        if teammate_remaining <= 5:
            score += min(3.0, control * 0.4)
        if current_trick and current_trick.get("player_id") == teammate:
            score += 1.5
    bounds = _possible_round_value_bounds(state, bot_id)
    if bounds is not None:
        low, high = bounds
        if low == high:
            return low
        # Once first place is known, shape/tempo only distinguish outcomes
        # within that team's attainable upgrade range. In particular, delaying
        # a certain loss cannot look better than securing its best possible loss.
        return (low + high) / 2.0 + (high - low) / 2.0 * math.tanh(score / 100.0)
    return score


def _action_combo(state: Dict, player_id: str, action: Optional[Dict]) -> Optional[Dict]:
    if not action or action.get("type") != "play":
        return None
    features = _candidate_features(state, player_id, action.get("card_ids", []))
    if not features["play_cards"]:
        return None
    return features["combo"]


def _action_identity(action: Optional[Dict]) -> Tuple:
    if not action:
        return ("none",)
    action_type = action.get("type")
    if action_type == "play":
        return ("play", tuple(sorted(action.get("card_ids") or [])))
    if action_type in ("tribute_select", "return_select"):
        return (action_type, action.get("card_id"))
    return (action_type,)


def _is_legal_action(state: Dict, bot_id: str, action: Optional[Dict]) -> bool:
    if not action:
        return False
    trial = copy.deepcopy(state)
    _, err = GuandanGame.apply_action(trial, bot_id, dict(action))
    return err is None


def _legalize_action_choice(
    state: Dict,
    bot_id: str,
    action: Optional[Dict],
    limit: int = 64,
) -> Optional[Dict]:
    if _is_legal_action(state, bot_id, action):
        return dict(action)
    target_key = _action_identity(action)
    for candidate in _candidate_actions(state, bot_id, max(2, limit)):
        if _action_identity(candidate) == target_key:
            continue
        if _is_legal_action(state, bot_id, candidate):
            return dict(candidate)
    return None


def _heuristic_best_action(
    state: Dict,
    bot_id: str,
    depth: int,
    deadline: Optional[float] = None,
) -> Optional[Dict]:
    legal = GuandanGame.get_legal_actions(state, bot_id)
    if "play" not in legal:
        return None
    chosen = _bot_select_play(state, bot_id, depth, deadline=deadline)
    if chosen:
        return _legalize_action_choice(state, bot_id, {"type": "play", "card_ids": chosen})
    if state.get("current_trick") and "pass" in legal:
        return _legalize_action_choice(state, bot_id, {"type": "pass"})
    return None


def _candidate_actions(state: Dict, player_id: str, limit: int) -> List[Dict]:
    legal = GuandanGame.get_legal_actions(state, player_id)
    if not legal:
        return []
    if "tribute_select" in legal:
        hand = state["players"][player_id]["hand"]
        candidates = _max_tribute_cards(hand, state["level_rank"])
        card = min(candidates, key=lambda c: _single_order_value(c, state["level_rank"]))
        return [{"type": "tribute_select", "card_id": card["id"]}]
    if "return_select" in legal:
        hand = state["players"][player_id]["hand"]
        candidates = _eligible_return_cards(hand)
        card = min(candidates, key=lambda c: _single_order_value(c, state["level_rank"]))
        return [{"type": "return_select", "card_id": card["id"]}]
    if "next_round" in legal:
        return [{"type": "next_round"}]
    if "play_again" in legal:
        return [{"type": "play_again"}]

    actions: List[Dict] = []
    if "play" in legal:
        options = _list_hint_options(state, player_id)
        hand = state["players"][player_id]["hand"]
        current_trick = state.get("current_trick")
        current_combo = current_trick["combo"] if current_trick else None
        play_all = None
        if hand and _can_play_all(hand, state["level_rank"], state.get("config", {}), current_combo):
            play_all = [card["id"] for card in hand]
            if getattr(_CORE_LOCAL, "legacy_heuristics", False) and play_all not in options:
                options = [play_all] + options
        if current_trick and current_trick["combo"]["type"] in BOMB_TYPES:
            bomb_frontier = _bomb_response_frontier(state, player_id)
            if bomb_frontier:
                options = bomb_frontier
        elif current_trick:
            options = _rank_response_options(state, player_id, options)
        else:
            options = _rank_lead_options(state, player_id, options)
        if play_all and not getattr(_CORE_LOCAL, "legacy_heuristics", False):
            options = _dedupe_card_sets([play_all] + options)
        for cards in options[:limit]:
            actions.append({"type": "play", "card_ids": cards})
    if "pass" in legal:
        actions.append({"type": "pass"})
    return actions


def _critical_enemy_closeout_lead(state: Dict, player_id: str) -> bool:
    if state.get("current_trick"):
        return False
    finish_order = state.get("finish_order") or []
    if not finish_order or _team_of(state, finish_order[0]) == _team_of(state, player_id):
        return False
    return any(
        _team_of(state, opponent_id) != _team_of(state, player_id)
        and not state["players"][opponent_id].get("finished")
        and opponent_id not in finish_order
        and 0 < len(state["players"][opponent_id].get("hand", [])) <= 8
        for opponent_id in state.get("turn_order", [])
    )


def _mcts_root_candidate_subset(
    state: Dict,
    player_id: str,
    actions: List[Dict],
    play_limit: int,
) -> List[Dict]:
    """Keep action-family coverage before filling the bounded root width."""
    play_limit = max(1, play_limit)
    if _critical_enemy_closeout_lead(state, player_id):
        play_limit = min(play_limit, max(2, int(state.get("config", {}).get("bot_mcts_large_hand_max_actions", 3))))
    play_actions = [action for action in actions if action.get("type") == "play"]
    other_actions = [action for action in actions if action.get("type") != "play"]
    if len(play_actions) <= play_limit:
        return play_actions + other_actions

    teammate = _teammate_of(state, player_id)
    teammate_count = len(state["players"].get(teammate, {}).get("hand", []))
    if (_critical_enemy_closeout_lead(state, player_id) and play_limit >= 2
            and 0 < teammate_count <= 6
            and teammate_count < len(state["players"][player_id]["hand"])):
        # A short partner may need to shed a singleton before its final
        # group. Keep that relay route beside the heuristic favorite instead
        # of filling every root slot with ordinary multi-card families.
        single = next((action for action in play_actions
                       if (_action_combo(state, player_id, action) or {}).get("type") == "single"), None)
        if single is not None:
            play_actions = _merge_action_candidates([play_actions[0], single], play_actions)

    def family(action: Dict) -> Tuple:
        combo = _action_combo(state, player_id, action) or {}
        combo_type = combo.get("type")
        return (
            combo_type,
            _bomb_tier(combo) if combo_type in BOMB_TYPES else None,
            combo.get("size") if combo_type in BOMB_TYPES else None,
        )

    selected: List[Dict] = []
    selected_keys = set()
    seen_families = set()
    for action in play_actions:
        action_family = family(action)
        if action_family in seen_families:
            continue
        seen_families.add(action_family)
        selected.append(action)
        selected_keys.add(_mcts_action_key(action))
        if len(selected) >= play_limit:
            break
    for action in play_actions:
        if len(selected) >= play_limit:
            break
        key = _mcts_action_key(action)
        if key in selected_keys:
            continue
        selected.append(action)
        selected_keys.add(key)

    # The material-cost order can bury a useful tactical response when the
    # detailed heuristic has not scored it. Use a duplicate-family slot for
    # the quick-score leader, retaining the incumbent and every unique family.
    duplicate_slots = []
    seen_families.clear()
    for index, action in enumerate(selected):
        action_family = family(action)
        if action_family in seen_families:
            duplicate_slots.append(index)
        seen_families.add(action_family)
    if duplicate_slots:
        quick_top = max(
            play_actions,
            key=lambda action: _quick_candidate_score(
                state, player_id, action.get("card_ids") or []
            ),
        )
        if _mcts_action_key(quick_top) not in selected_keys:
            selected[duplicate_slots[-1]] = quick_top
    return selected + other_actions


def _merge_action_candidates(*groups: List[Dict]) -> List[Dict]:
    """Merge ordered candidate reservoirs without losing Pass or new families."""
    merged: List[Dict] = []
    seen = set()
    for group in groups:
        for action in group:
            key = _mcts_action_key(action)
            if key in seen:
                continue
            seen.add(key)
            merged.append(action)
    return merged


def _heuristic_search_confidence(
    state: Dict, bot_id: str, depth: int, action: Optional[Dict] = None
) -> Dict:
    """Skip speculative search only after a complete, decisive comparison.

    A score margin is a routing heuristic, not a probability of winning.
    In particular, a pruned pass or an unfinished finalist is not evidence
    that the incumbent is better than every alternative.
    """
    required_gap = max(0.0, float(state.get("config", {}).get("bot_mcts_gate_score_gap", 10.0)))
    result = {"confident": False, "reason": "incomplete_heuristic", "required_gap": required_gap}
    status = state.get("_ai_eval_cache", {}).get("heuristic_anytime") or {}
    if (not status or status.get("bounded_scoring") or status.get("interrupted")
            or status.get("deadline_limited")
            or status.get("stop_reason") != "candidates_exhausted"
            or status.get("evaluated", 0) != status.get("total")
            or status.get("cache_key") != _heuristic_score_cache_key(state, bot_id, depth)):
        return result
    cached = _get_cached_heuristic_scored_candidates(state, bot_id, depth)
    if not cached or len(cached) != status.get("evaluated"):
        return result
    values = {}
    value_estimates = {}
    for cards, score, components in cached:
        if (not math.isfinite(score) or "anytime_quick_score" in components
                or components.get("anytime_partial")):
            return result
        key = ("pass",) if cards is None else ("play", tuple(sorted(cards)))
        if key in values and not math.isclose(values[key], score, abs_tol=1e-9):
            return result
        values[key] = score
        value_estimates[key] = score + (
            _blacklist_component_penalty(components) if _blacklist_separate_value(state) else 0.0
        )
    if "pass" in GuandanGame.get_legal_actions(state, bot_id) and ("pass",) not in values:
        result["reason"] = "pass_not_compared"
        return result
    if len(values) < 2:
        result["reason"] = "insufficient_alternatives"
        return result
    ordered = sorted(values.items(), key=lambda item: item[1], reverse=True)
    if action is not None and _action_identity(action) != ordered[0][0]:
        result["reason"] = "incumbent_changed"
        return result
    decision_gap = ordered[0][1] - ordered[1][1]
    incumbent_key = ordered[0][0]
    value_gap = min(value_estimates[incumbent_key] - value
                    for key, value in value_estimates.items() if key != incumbent_key)
    gap = min(decision_gap, value_gap)
    if _blacklist_separate_value(state):
        result.update(decision_score_gap=decision_gap, value_score_gap=value_gap,
                      blacklist_separated=True)
    confident = gap >= required_gap and gap > 1e-9
    result.update(confident=confident, reason="clear_heuristic_margin" if confident else "ambiguous_heuristic",
                  score_gap=gap, candidates=len(values))
    current = state.get("current_trick")
    if (confident and ordered[0][0] == ("pass",) and current
            and int(state.get("pass_count", 0)) + 1 < _CORE._trick_passes_needed(state)):
        next_pid = _next_active_after(state, bot_id)
        combo = current.get("combo") or {}
        size = int(combo.get("size") or len(current.get("cards") or []))
        if (next_pid and _team_of(state, next_pid) != _team_of(state, bot_id)
                and size == len(state["players"][next_pid].get("hand", []))):
            if combo.get("type") in ("single", "pair") and not getattr(_CORE_LOCAL, "legacy_heuristics", False):
                finish_risk = _public_short_finish_risk(state, bot_id, next_pid, combo)
            elif combo.get("type") == "single":
                finish_risk = sum(probability for value, probability in
                                  _target_single_value_distribution(state, bot_id, next_pid)
                                  if value > combo.get("rank_value", 0))
            else:
                finish_risk = _public_reply_belief(state, bot_id, next_pid, combo)["any"]
            if finish_risk >= 0.5:
                # A large shape/tempo margin cannot settle a contradictory
                # public finish threat, including on our teammate's lead.
                result.update(confident=False, reason="unresolved_enemy_finish", finish_risk=finish_risk)
    return result


def _should_use_mcts(
    state: Dict, bot_id: str, width: int, heuristic_action: Optional[Dict] = None
) -> bool:
    legal = GuandanGame.get_legal_actions(state, bot_id)
    if "play" not in legal:
        return False
    current_trick = state.get("current_trick")
    critical_lead = _critical_enemy_closeout_lead(state, bot_id)
    if not current_trick and not critical_lead:
        return False
    if _teammate_lead_context(state, bot_id):
        return False

    confidence = _heuristic_search_confidence(
        state, bot_id, max(1, int(state.get("config", {}).get("bot_search_depth", 4))),
        heuristic_action,
    )
    if confidence["confident"]:
        state.setdefault("_ai_eval_cache", {})["mcts_gate"] = confidence
        return False

    cached = _get_cached_heuristic_scored_candidates(
        state,
        bot_id,
        max(1, int(state.get("config", {}).get("bot_search_depth", 4))),
    )
    cached_actions = _actions_from_cached_heuristic_scores(cached or [])
    expanded_width = max(width + 4, width * 2)
    expanded_actions = _candidate_actions(state, bot_id, expanded_width)
    expanded_actions = _filter_overbomb_actions(state, bot_id, expanded_actions)
    # Completed heuristic finalists are a strong ordering prior, not an
    # irreversible pruning decision.  Keep a cheap fresh reservoir so MCTS can
    # still recover an action family whose detailed heuristic score timed out.
    actions = _merge_action_candidates(cached_actions, expanded_actions)
    actions = _mcts_root_candidate_subset(state, bot_id, actions, width)
    config = state.get("config", {})
    largest_hand = max(
        (len(state["players"][pid].get("hand", []))
         for pid in state.get("turn_order", [])
         if not state["players"][pid].get("finished")),
        default=0,
    )
    # A small own hand can still hand the lead to an opponent with 27 cards.
    # Until reply generation is cheaper, keep broad searches over such hands
    # on the completed heuristic instead of spending the turn at depth zero.
    if (largest_hand >= max(1, int(config.get("bot_mcts_large_hand_threshold", 18)))
            and len(actions) > max(1, int(config.get("bot_mcts_large_hand_max_actions", 3)))):
        state.setdefault("_ai_eval_cache", {})["mcts_gate"] = {
            "reason": "large_hands_many_actions",
            "largest_hand": largest_hand,
            "candidates": len(actions),
        }
        return False
    play_actions = [action for action in actions if action.get("type") == "play"]
    has_pass = any(action.get("type") == "pass" for action in actions)
    if not play_actions:
        return False

    if critical_lead:
        state.setdefault("_ai_eval_cache", {})["mcts_gate"] = {
            "reason": "enemy_closeout_lead", "candidates": len(actions),
        }
        return len(play_actions) > 1

    current_combo = current_trick.get("combo") or {}
    combo_type = current_combo.get("type")
    immediate_closeout = _next_opponent_closeout_pressure(state, bot_id) > 0.0
    if combo_type in BOMB_TYPES:
        return True

    root_has_bomb_response = any(
        (_action_combo(state, bot_id, action) or {}).get("type") in BOMB_TYPES
        for action in play_actions
    )
    has_bomb_response = root_has_bomb_response
    if cached and not root_has_bomb_response:
        # The bounded heuristic shortlist intentionally drops dominated bombs.
        # Keep the MCTS gate aware that the position still contains a bomb
        # decision without regenerating and rescoring the full root action set.
        has_bomb_response = _hand_has_bomb_beat(
            state["players"][bot_id].get("hand", []),
            state["level_rank"],
            current_combo,
            state.get("config", {}),
        )
    heuristic_gap: Optional[float] = None
    if cached and len(cached) >= 2:
        ordered_scores = sorted((entry[1] for entry in cached), reverse=True)
        heuristic_gap = ordered_scores[0] - ordered_scores[1]

    if immediate_closeout:
        return True

    base_decision = False
    if len(play_actions) >= 5 and not has_bomb_response and combo_type != "single":
        base_decision = False
    elif combo_type == "single":
        base_decision = current_combo.get("rank_value", 0) >= 70 or has_bomb_response
    elif combo_type in ("pair", "three"):
        base_decision = has_bomb_response or (has_pass and len(play_actions) <= 2)
    elif combo_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        base_decision = has_bomb_response or len(play_actions) <= 2
    if base_decision:
        return True

    ambiguity_gap = float(state.get("config", {}).get("bot_mcts_ambiguity_score_gap", 2.0))
    return (
        heuristic_gap is not None
        and heuristic_gap <= ambiguity_gap
        and has_pass
        and len(play_actions) <= 4
    )


def _max_combo_value_for_hand(hand: List[Dict], level_rank: int, combo_type: str, config: Dict) -> Optional[int]:
    if combo_type == "single":
        if not hand:
            return None
        return max(_single_order_value(card, level_rank) for card in hand)

    if combo_type == "pair":
        options = _list_rank_group_options(hand, level_rank, 0, 2)
    elif combo_type == "three":
        options = _list_rank_group_options(hand, level_rank, 0, 3)
    elif combo_type == "full_house":
        options = _list_full_house_options(hand, level_rank, 0)
    elif combo_type == "straight":
        options = _list_straight_options(hand, level_rank, 0)
    elif combo_type == "three_pairs":
        options = _list_three_pairs_options(hand, level_rank, 0)
    elif combo_type == "steel_plate":
        options = _list_steel_plate_options(hand, level_rank, 0)
    else:
        return None

    if not options:
        return None
    hand_map = _map_hand_by_id(hand)
    best = None
    for cards in options:
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _CORE._evaluate_combo_for_type(play_cards, level_rank, config, combo_type)
        if not combo or combo.get("type") != combo_type:
            continue
        value = combo.get("high_value") if combo_type in ("straight", "three_pairs", "steel_plate") else combo.get("rank_value")
        if value is None:
            continue
        if best is None or value > best:
            best = value
    return best


def _pass_limit_penalty_for_hand(state: Dict, player_id: str, hand: List[Dict]) -> float:
    limits = state.get("pass_limits", {}).get(player_id, {})
    level_rank = state["level_rank"]
    config = state.get("config", {})
    penalties_by_type: Dict[str, float] = {}
    for combo_type, limit in limits.items():
        max_value = _max_combo_value_for_hand(hand, level_rank, combo_type, config)
        if max_value is None or max_value <= limit:
            continue
        gap = max_value - limit
        if combo_type in ("single", "pair", "three"):
            penalties_by_type[combo_type] = 1.2 + min(4.0, gap * 0.14)
        else:
            penalties_by_type[combo_type] = 1.8 + min(5.0, gap * 0.22)

    # A scalar maximum pass limit intentionally stays conservative, but it can
    # erase a much stronger recent signal. In particular, an old forced pass on
    # a big joker (100) says nothing about ownership, while a two-card opponent
    # passing on a level single shortly before the decision is highly diagnostic.
    observation = _latest_public_single_pass_observation(state, player_id)
    if observation:
        leader_id = observation.get("leader_id")
        value = observation.get("value")
        max_value = _max_combo_value_for_hand(hand, level_rank, "single", config)
        leader_is_opponent = (
            leader_id
            and _team_of(state, leader_id) != _team_of(state, player_id)
        )
        if max_value is not None and value is not None and max_value > value and leader_is_opponent:
            gap = max_value - value
            recent_penalty = 1.2 + min(4.0, gap * 0.14)
            hand_count = int(observation.get("hand_count") or 99)
            actions_since = int(observation.get("actions_since") or 0)
            if hand_count <= 2 and actions_since <= 4:
                recent_penalty += 8.0
                finish_order = state.get("finish_order") or []
                if finish_order and _team_of(state, finish_order[0]) == _team_of(state, player_id):
                    recent_penalty += 2.0
            elif hand_count <= 4 and actions_since <= 8:
                recent_penalty += 3.0
            penalties_by_type["single"] = max(
                penalties_by_type.get("single", 0.0),
                recent_penalty,
            )
    return sum(penalties_by_type.values())


def _revealed_rank_cap_penalty_for_hand(state: Dict, player_id: str, hand: List[Dict]) -> float:
    caps = _public_revealed_rank_caps_for_target(state, player_id)
    if not caps:
        return 0.0

    level_rank = state["level_rank"]
    counts: Dict[int, int] = {}
    for card in hand:
        if _is_joker(card) or _is_wild(card, level_rank):
            continue
        rank = card.get("rank")
        if rank is None:
            continue
        counts[rank] = counts.get(rank, 0) + 1

    penalty = 0.0
    for rank, cap in caps.items():
        actual = counts.get(rank, 0)
        overflow = actual - max(0, cap)
        if overflow <= 0:
            continue
        base = 4.5 if cap <= 0 else 2.6
        penalty += base * overflow
        if cap <= 0 and actual >= 2:
            penalty += 1.2 * (actual - 1)
    return penalty


def _public_action_line_penalty_for_hand(state: Dict, player_id: str, hand: List[Dict]) -> float:
    round_entries = state.get("round_memories") or []
    round_entry = round_entries[-1] if round_entries else None
    if not round_entry or not hand:
        return 0.0

    actions: List[Dict] = []
    for trick in round_entry.get("tricks", []) or []:
        for action in trick.get("actions", []) or []:
            if action.get("player_id") == player_id and action.get("type") == "play":
                actions.append(action)
    if not actions:
        return 0.0

    level_rank = state["level_rank"]
    low_single_short = 0
    control_single_led = 0
    bomb_played = 0
    for action in actions:
        combo_type = action.get("combo_type") or ""
        cards = action.get("cards") or []
        hand_after = int(action.get("hand_count_after") or 99)
        if combo_type == "single" and hand_after <= 8 and cards:
            value = max((_public_card_single_value(card, level_rank) for card in cards), default=0)
            if value < 60:
                low_single_short += 1
            elif value >= 70:
                control_single_led += 1
        elif combo_type in BOMB_TYPES:
            bomb_played += 1

    if low_single_short <= 0 and bomb_played <= 0:
        return 0.0

    counts = _rank_count_map(hand, level_rank)
    isolated_control = 0
    isolated_premium = 0
    for card in hand:
        if _is_joker(card) or _is_wild(card, level_rank):
            continue
        rank = card.get("rank")
        if rank is None or counts.get(rank, 0) != 1:
            continue
        value = _single_order_value(card, level_rank)
        if value >= 60:
            isolated_control += 1
        if value >= _point_order_value(13, level_rank):
            isolated_premium += 1

    natural_structures = 0
    hand_map = _map_hand_by_id(hand)
    for combo_type, options in (
        ("full_house", _list_full_house_options(hand, level_rank, 0)),
        ("straight", _list_straight_options(hand, level_rank, 0)),
        ("three_pairs", _list_three_pairs_options(hand, level_rank, 0)),
        ("steel_plate", _list_steel_plate_options(hand, level_rank, 0)),
    ):
        found = False
        for cards in options:
            play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
            if not play_cards or _cards_use_special_material(play_cards, level_rank):
                continue
            combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
            if combo and combo.get("type") == combo_type:
                natural_structures += 1
                found = True
                break
        if found and natural_structures >= 2:
            break

    # Public action lines provide only weak evidence about what a player chose not to keep.
    # Keep this as a light tie-breaker; do not strongly penalize preserved control groups such as KKK.
    penalty = 0.0
    if low_single_short > 0 and control_single_led <= 0:
        penalty += min(0.9, isolated_control * 0.08 + natural_structures * 0.12)
    if bomb_played > 0 and low_single_short > 0:
        penalty += min(0.6, isolated_premium * 0.08 + natural_structures * 0.08)
    return penalty


def _public_action_sequence_consistency_bonus(state: Dict, player_id: str, hand: List[Dict]) -> float:
    round_entries = state.get("round_memories") or []
    round_entry = round_entries[-1] if round_entries else None
    if not round_entry or not hand:
        return 0.0

    actions: List[Dict] = []
    for trick in round_entry.get("tricks", []) or []:
        for action in trick.get("actions", []) or []:
            if action.get("player_id") == player_id and action.get("type") == "play":
                actions.append(action)
    if not actions:
        return 0.0

    level_rank = state["level_rank"]
    future_cards: List[Dict] = []
    next_synth_id = -1
    bonus = 0.0
    scored_actions = 0
    score_limit = max(
        1,
        int(state.get("config", {}).get("bot_determinize_sequence_action_limit", 4)),
    )
    # Reconstruct the hand before each public action by adding back all later played cards.
    for action in reversed(actions):
        cards = action.get("cards") or []
        if not cards:
            continue

        # ``hand`` is the candidate hand at the current frontier, so the cards
        # from this action have already left it. Restore the current action
        # before evaluating that historical choice; matching it against the
        # post-action hand made every non-empty action silently miss.
        restored_cards: List[Dict] = []
        for card in cards:
            cloned = dict(card)
            cloned["id"] = next_synth_id
            next_synth_id -= 1
            restored_cards.append(cloned)
        pre_hand = list(hand) + future_cards + restored_cards
        chosen_ids = [card["id"] for card in restored_cards]
        post_hand = _remove_cards(pre_hand, chosen_ids)
        combo_type = action.get("combo_type") or ""
        raw_hand_after = action.get("hand_count_after")
        hand_after = int(raw_hand_after) if raw_hand_after is not None else 99
        single_value = (
            max((_public_card_single_value(card, level_rank) for card in cards), default=0)
            if combo_type == "single" and hand_after <= 8
            else None
        )
        should_score = (
            (single_value is not None and single_value < 60)
            or (combo_type in BOMB_TYPES and hand_after <= 10)
            or combo_type in ("pair", "three", "full_house")
        )
        if not should_score or scored_actions >= score_limit:
            future_cards.extend(restored_cards)
            continue
        if _deadline_expired():
            break

        post_summary = (
            _hand_decomposition_summary(post_hand, level_rank)
            if post_hand
            else _empty_hand_decomposition_summary()
        )
        scored_actions += 1

        if single_value is not None and single_value < 60:
            group_turns = post_summary.get("group_turns", 0.0)
            bonus += min(1.8, group_turns * 0.35)
            if post_summary.get("top_combo_size", 0.0) >= 3.0:
                bonus += 0.45
            if post_summary.get("plan_types", ()) and (post_summary.get("plan_types") or (None,))[0] in (
                "three",
                "full_house",
                "three_pairs",
                "steel_plate",
            ):
                bonus += 0.55
        elif combo_type in BOMB_TYPES and hand_after <= 10:
            group_turns = post_summary.get("group_turns", 0.0)
            if group_turns > 0.0:
                bonus += min(1.2, group_turns * 0.24)
            if post_summary.get("top_combo_size", 0.0) >= 3.0:
                bonus += 0.5
        elif combo_type in ("pair", "three", "full_house"):
            # Mildly reward action lines that still leave coherent grouped follow-up.
            if post_summary.get("group_turns", 0.0) > 0.0:
                bonus += 0.15

        future_cards.extend(restored_cards)
    return min(3.0, bonus)


def _clone_round_memories_for_search(memories: List[Dict]) -> List[Dict]:
    """Copy only the current mutable round/trick; older public history is read-only."""
    if not memories:
        return []
    cloned = list(memories)
    current = dict(memories[-1])
    tricks = list(current.get("tricks") or [])
    if tricks:
        active = dict(tricks[-1])
        active["actions"] = list(active.get("actions") or [])
        tricks[-1] = active
    current["tricks"] = tricks
    if "finish_order" in current:
        current["finish_order"] = list(current.get("finish_order") or [])
    cloned[-1] = current
    return cloned


def _copy_root_eval_cache_for_search(state: Dict) -> Dict:
    source = state.get("_ai_eval_cache")
    if not isinstance(source, dict):
        return {}
    copied: Dict = {}
    # Strategic lead scores depend on hidden hands (detailed) or on the full
    # acting hand (cheap), neither of which is fully represented in their keys.
    # A new particle or played action must recompute them. Reuse only caches
    # whose keys identify every hand on which their values depend.
    for name in ("legal_action_options",):
        values = source.get(name)
        if isinstance(values, dict):
            copied[name] = dict(values)
    features = source.get("candidate_features")
    if isinstance(features, dict):
        copied["candidate_features"] = {
            key: dict(value) if isinstance(value, dict) else value
            for key, value in features.items()
        }
    component_scores = source.get("bot_score_components")
    if isinstance(component_scores, dict):
        copied["bot_score_components"] = {
            key: dict(value) if isinstance(value, dict) else value
            for key, value in component_scores.items()
        }
    return copied


def _clone_search_state(state: Dict, preserve_eval_cache: bool = False) -> Dict:
    """Clone the mutable game frontier without copying immutable metadata/history."""
    cloned = dict(state)
    players = state.get("players")
    if isinstance(players, dict):
        cloned["players"] = {
            pid: {**pdata, "hand": list(pdata.get("hand") or [])}
            for pid, pdata in players.items()
        }
    teams = state.get("teams")
    if isinstance(teams, dict):
        cloned["teams"] = {
            team_id: {
                **team,
                "players": list(team.get("players") or []),
            }
            for team_id, team in teams.items()
        }
    current_trick = state.get("current_trick")
    if isinstance(current_trick, dict):
        cloned["current_trick"] = {
            **current_trick,
            "combo": dict(current_trick.get("combo") or {}),
            "cards": list(current_trick.get("cards") or []),
        }
    trick_plays = state.get("trick_plays")
    if isinstance(trick_plays, dict):
        cloned["trick_plays"] = dict(trick_plays)
    pass_limits = state.get("pass_limits")
    if isinstance(pass_limits, dict):
        cloned["pass_limits"] = {
            pid: dict(limits) if isinstance(limits, dict) else limits
            for pid, limits in pass_limits.items()
        }
    for key in ("finish_order", "seen_cards"):
        value = state.get(key)
        if isinstance(value, list):
            cloned[key] = list(value)
    known_card_owners = state.get("known_card_owners")
    if isinstance(known_card_owners, dict):
        cloned["known_card_owners"] = dict(known_card_owners)
    memories = state.get("round_memories")
    if isinstance(memories, list):
        cloned["round_memories"] = _clone_round_memories_for_search(memories)
    tribute = state.get("tribute")
    if isinstance(tribute, dict):
        cloned["tribute"] = copy.deepcopy(tribute)
    # Search descendants have different hands/tricks, so decision-local caches
    # must never be shared with the root or sibling branches.
    cloned["_ai_eval_cache"] = _copy_root_eval_cache_for_search(state) if preserve_eval_cache else {}
    return cloned


_RETAINED_GROUP_SHAPES: Dict[Tuple, Tuple] = {}
_RETAINED_GROUP_PROFILES: Dict[Tuple, Dict] = {}


def _retained_group_category(card: Dict, level_rank: int) -> int:
    if _is_joker(card):
        return 15 if card["joker"] == "small" else 16
    return 0 if _is_wild(card, level_rank) else card["rank"]


def _retained_group_shapes(size: int, deadline: Optional[float] = None) -> Optional[Tuple]:
    """Disjoint rank/wild/joker count vectors for whole-hand legal groups.

    A five-card straight flush is already a legal straight by ranks. Thus
    complete-hand legality at sizes 2--6 needs no additional suit classes.
    Deduplicating vectors avoids counting ambiguous wildcard groups twice.
    """
    sequences = tuple((tuple(ranks), high) for ranks, high in _CORE.STRAIGHT_SEQUENCES)
    pairs = tuple((tuple(ranks), high) for ranks, high in _CORE.THREE_PAIRS_SEQUENCES)
    triples = tuple((tuple(ranks), high) for ranks, high in _CORE.STEEL_PLATE_SEQUENCES)
    key = (size, sequences, pairs, triples)
    if key in _RETAINED_GROUP_SHAPES:
        return _RETAINED_GROUP_SHAPES[key]
    templates = [{rank: size} for rank in range(2, 15)]
    if size == 2:
        templates.extend(({15: 2}, {16: 2}))
    elif size == 4:
        templates.append({15: 2, 16: 2})
    elif size == 5:
        templates.extend({triple: 3, pair: 2} for triple in range(2, 15)
                         for pair in range(2, 17) if triple != pair)
        templates.extend({rank: 1 for rank in ranks} for ranks, _high in sequences)
    elif size == 6:
        templates.extend({rank: 2 for rank in ranks} for ranks, _high in pairs)
        templates.extend({rank: 3 for rank in ranks} for ranks, _high in triples)
    shapes = set()
    for template in templates:
        if _deadline_expired(deadline):
            return None
        ranks = list(template)
        limits = [min(2, template[rank]) if rank < 15 else 0 for rank in ranks]
        for substitutions in itertools.product(*(range(limit + 1) for limit in limits)):
            wilds = sum(substitutions)
            if wilds > 2:
                continue
            shape = [(rank, template[rank] - wild) for rank, wild in zip(ranks, substitutions)
                     if template[rank] > wild]
            if wilds:
                shape.append((0, wilds))
            shapes.add(tuple(sorted(shape)))
    if _deadline_expired(deadline):
        return None
    result = tuple(sorted(shapes))
    _RETAINED_GROUP_SHAPES[key] = result
    return result


def _retained_group_proposal_profile(
    free: List[Dict], locked: List[Dict], size: int, level_rank: int,
    deadline: Optional[float] = None,
) -> Optional[Dict]:
    """Count legal full-hand groups under owner locks, using physical copies."""
    draws = size - len(locked)
    if not 2 <= size <= 6 or not 0 <= draws <= len(free):
        return None
    shapes = _retained_group_shapes(size, deadline)
    if shapes is None:
        return None
    def identity(card: Dict) -> Tuple:
        return (card["id"], card.get("rank"), card.get("suit"), card.get("joker"),
                _retained_group_category(card, level_rank))

    key = (size, level_rank, shapes, tuple(map(identity, free)), tuple(map(identity, locked)))
    cached = _RETAINED_GROUP_PROFILES.get(key)
    if cached is not None:
        return cached
    free_by: Dict[int, List[Dict]] = {}
    locked_counts: Dict[int, int] = {}
    for card in free:
        free_by.setdefault(_retained_group_category(card, level_rank), []).append(card)
    for card in locked:
        rank = _retained_group_category(card, level_rank)
        locked_counts[rank] = locked_counts.get(rank, 0) + 1
    classes = []
    for shape in shapes:
        if _deadline_expired(deadline):
            return None
        counts = dict(shape)
        if any(count > counts.get(rank, 0) for rank, count in locked_counts.items()):
            continue
        needs = tuple((rank, count - locked_counts.get(rank, 0)) for rank, count in shape)
        if any(need > len(free_by.get(rank, ())) for rank, need in needs):
            continue
        ways = math.prod(math.comb(len(free_by.get(rank, ())), need) for rank, need in needs)
        classes.append((needs, ways))
    if _deadline_expired(deadline):
        return None
    grouped_ways = sum(ways for _needs, ways in classes)
    result = {"classes": tuple(classes), "ways": grouped_ways,
              "probability": grouped_ways / math.comb(len(free), draws),
              "free_by": {rank: tuple(cards) for rank, cards in free_by.items()},
              "locked": tuple(locked)}
    if len(_RETAINED_GROUP_PROFILES) >= 128:
        _RETAINED_GROUP_PROFILES.clear()
    _RETAINED_GROUP_PROFILES[key] = result
    return result


def _draw_retained_group(profile: Dict, rng: random.Random) -> List[Dict]:
    draw = rng.randrange(profile["ways"])
    for needs, ways in profile["classes"]:
        if draw < ways:
            hand = list(profile["locked"])
            for rank, need in needs:
                hand.extend(rng.sample(profile["free_by"].get(rank, ()), need))
            return hand
        draw -= ways
    raise ValueError("empty retained-group proposal")


def _retained_group_proposal_density(
    groups: Dict[str, bool], profiles: Dict[str, Dict], fraction: float,
) -> float:
    """Ratio q/U for the uniform/group-conditioned joint-deal mixture."""
    if not profiles:
        return 1.0
    return (1.0 - fraction) + fraction / len(profiles) * sum(
        1.0 / profile["probability"] for pid, profile in profiles.items() if groups.get(pid)
    )


def _determinize_state(
    state: Dict,
    perspective_id: str,
    rng: random.Random,
    deadline: Optional[float] = None,
) -> Dict:
    det = _clone_search_state(state, preserve_eval_cache=True)
    full = _full_deck()
    id_to_card = {card["id"]: card for card in full}
    known_ids = set(det.get("seen_cards", []) or [])
    if perspective_id in det["players"]:
        known_ids.update(card["id"] for card in det["players"][perspective_id]["hand"])
    if det.get("current_trick"):
        known_ids.update(det["current_trick"].get("cards", []) or [])

    all_ids = set(id_to_card.keys())
    unknown_ids = [cid for cid in all_ids if cid not in known_ids]
    targets = [
        (pid, len(det["players"][pid]["hand"]))
        for pid in det["turn_order"]
        if pid != perspective_id
    ]
    if not targets:
        return det
    if _deadline_expired(deadline):
        return det

    target_counts = dict(targets)
    locked_assignment: Dict[str, List[Dict]] = {pid: [] for pid, _count in targets}
    remaining_unknown = set(unknown_ids)
    for raw_cid, owner_id in (det.get("known_card_owners") or {}).items():
        try:
            cid = int(raw_cid)
        except (TypeError, ValueError):
            continue
        if owner_id not in target_counts or cid not in remaining_unknown:
            continue
        if len(locked_assignment[owner_id]) >= target_counts[owner_id]:
            continue
        card = id_to_card.get(cid)
        if card is None:
            continue
        locked_assignment[owner_id].append(card)
        remaining_unknown.remove(cid)

    config = det.get("config", {})
    sample_count = max(1, int(config.get("bot_determinize_samples", 5)))
    retained_group_odds = max(1.0, min(32.0, float(config.get("bot_determinize_retained_group_odds", 1.0))))
    retained_targets = set()
    if retained_group_odds > 1.0:
        latest_counts = {}
        for trick in ((det.get("round_memories") or [{}])[-1].get("tricks") or []):
            for action in trick.get("actions") or []:
                if action.get("type") == "play":
                    latest_counts[action.get("player_id")] = action.get("hand_count_after")
        retained_targets = {
            player for player, size in targets
            if 2 <= size <= 6 and latest_counts.get(player) == size
        }
    retained_bonus = math.log(retained_group_odds) * max(
        0.05, float(config.get("bot_determinize_temperature", 1.25))
    )
    group_fraction = max(0.0, min(0.9, float(config.get("bot_determinize_group_proposal_fraction", 0.0))))
    remaining_budget = getattr(_CORE_LOCAL, "determinize_sampling_budget", None)
    if remaining_budget is None:
        remaining_budget = _deadline_remaining(deadline)
    short_budget_threshold_ms = max(
        25.0,
        float(config.get("bot_determinize_short_budget_threshold_ms", 350)),
    )
    short_budget = bool(
        remaining_budget is not None
        and remaining_budget * 1000.0 <= short_budget_threshold_ms
    )
    if short_budget:
        sample_count = min(
            sample_count,
            max(1, int(config.get("bot_determinize_short_budget_samples", 2))),
        )
    group_profiles = {}
    if group_fraction > 0.0 and retained_targets:
        free_cards = [id_to_card[cid] for cid in sorted(remaining_unknown)]
        for pid, count in targets:
            if pid not in retained_targets:
                continue
            profile = _retained_group_proposal_profile(
                free_cards, locked_assignment[pid], count, det["level_rank"], deadline
            )
            if profile is None:
                # An incomplete proposal family must not change its peers'
                # mixture probabilities. Fall back to the uniform proposal.
                group_profiles = {}
                break
            if profile["ways"]:
                group_profiles[pid] = profile
    proposals: List[Tuple[Dict[str, List[Dict]], float]] = []
    for _ in range(sample_count):
        if proposals and _deadline_expired(deadline):
            break
        sample_unknown = sorted(remaining_unknown)
        assignment: Dict[str, List[Dict]] = {
            pid: list(cards)
            for pid, cards in locked_assignment.items()
        }
        grouped_target = None
        if group_profiles and rng.random() < group_fraction:
            grouped_target = rng.choice(list(group_profiles))
            assignment[grouped_target] = _draw_retained_group(group_profiles[grouped_target], rng)
            used = {card["id"] for card in assignment[grouped_target]}
            sample_unknown = [cid for cid in sample_unknown if cid not in used]
        rng.shuffle(sample_unknown)
        idx = 0
        failed = False
        for pid, count in targets:
            if pid == grouped_target:
                continue
            need = max(0, count - len(assignment[pid]))
            assigned = sample_unknown[idx : idx + need]
            idx += need
            if len(assigned) < need:
                failed = True
                break
            assignment[pid].extend(id_to_card[cid] for cid in assigned)
        if failed:
            continue
        penalty = 0.0
        grouped = {
            pid: bool(_evaluate_combo(assignment[pid], det["level_rank"], config))
            for pid in retained_targets
        }
        for pid, cards in assignment.items():
            penalty += _pass_limit_penalty_for_hand(det, pid, cards)
            penalty += _revealed_rank_cap_penalty_for_hand(det, pid, cards)
            penalty += _public_action_line_penalty_for_hand(det, pid, cards)
            if grouped.get(pid):
                penalty -= retained_bonus
            if not short_budget:
                # Sequence consistency performs a full decomposition for each
                # player/proposal. Keep it for longer searches, while the short
                # MCTS/minimax path retains the cheaper public pass/rank evidence.
                penalty -= _public_action_sequence_consistency_bonus(det, pid, cards)
        if group_profiles:
            # q/U accounts for every target that could have proposed this
            # world, including overlapping group events. Correcting for it
            # changes coverage without counting the proposal as extra evidence.
            ratio = _retained_group_proposal_density(grouped, group_profiles, group_fraction)
            penalty += max(0.05, float(config.get("bot_determinize_temperature", 1.25))) * math.log(ratio)
        proposals.append((assignment, penalty))

    if not proposals:
        return det

    # Public history is a likelihood, not a hard oracle. Finite importance
    # resampling approximates the history-weighted posterior; exact physical
    # proposal probabilities do not make this small panel an exact posterior.
    # A non-positive temperature remains available for deterministic diagnostics.
    temperature = float(det.get("config", {}).get("bot_determinize_temperature", 1.25))
    if temperature <= 0.0 or len(proposals) == 1:
        chosen_assignment = min(proposals, key=lambda item: item[1])[0]
    else:
        min_penalty = min(penalty for _assignment, penalty in proposals)
        weights = [
            math.exp(-min(40.0, max(0.0, penalty - min_penalty) / max(0.05, temperature)))
            for _assignment, penalty in proposals
        ]
        draw = rng.random() * sum(weights)
        chosen_assignment = proposals[-1][0]
        cumulative = 0.0
        for (assignment, _penalty), weight in zip(proposals, weights):
            cumulative += weight
            if draw <= cumulative:
                chosen_assignment = assignment
                break

    for pid, cards in chosen_assignment.items():
        det["players"][pid]["hand"] = cards
    det["_ai_sampled_world"] = True
    return det


def _hand_can_beat_combo(hand: List[Dict], level_rank: int, combo: Dict, config: Dict) -> bool:
    combo_type = combo.get("type")
    threshold = _combo_numeric_value(combo)
    hand_map = _map_hand_by_id(hand)

    if combo_type == "single":
        options = _list_single_options(hand, level_rank, threshold)
    elif combo_type == "pair":
        options = _list_rank_group_options(hand, level_rank, threshold, 2)
    elif combo_type == "three":
        options = _list_rank_group_options(hand, level_rank, threshold, 3)
    elif combo_type == "full_house":
        options = _list_full_house_options(hand, level_rank, threshold)
    elif combo_type == "straight":
        options = _list_straight_options(hand, level_rank, threshold)
    elif combo_type == "three_pairs":
        options = _list_three_pairs_options(hand, level_rank, threshold)
    elif combo_type == "steel_plate":
        options = _list_steel_plate_options(hand, level_rank, threshold)
    else:
        options = []

    for cards in options:
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        challenger = _CORE._evaluate_combo_for_type(play_cards, level_rank, config, combo_type)
        if challenger and _compare_combos(combo, challenger, level_rank, config):
            return True

    if combo_type not in BOMB_TYPES:
        for cand in _find_bomb_candidates(hand, level_rank):
            challenger = {
                "type": cand["type"],
                "size": len(cand["cards"]),
                "rank_value": cand.get("rank_value", 0),
                "high_value": cand.get("high_value", 0),
                "tier": cand.get("tier", 0),
                "uses_wild": cand.get("uses_wild", False),
            }
            if _compare_combos(combo, challenger, level_rank, config):
                return True
    return False


def _estimate_target_reply_probability_by_determinization(
    state: Dict,
    perspective_id: str,
    target_id: str,
    combo: Dict,
    samples: int = 48,
) -> float:
    if not combo or not target_id or target_id == perspective_id:
        return 0.0
    hand_count = len(state["players"].get(target_id, {}).get("hand", []))
    if hand_count <= 0:
        return 0.0

    rng = random.Random(0)
    hits = 0
    total = 0
    level_rank = state["level_rank"]
    config = state.get("config", {})
    for _ in range(max(1, samples)):
        det = _determinize_state(state, perspective_id, rng)
        hand = det["players"].get(target_id, {}).get("hand", [])
        if not hand:
            continue
        total += 1
        if _hand_can_beat_combo(hand, level_rank, combo, config):
            hits += 1
    if total <= 0:
        return 0.0
    return hits / total


def _retained_bomb_override_is_unsafe(
    state: Dict,
    bot_id: str,
    heuristic_action: Optional[Dict],
    candidate_action: Optional[Dict],
) -> bool:
    """Require public control evidence before search creates a tail-bomb window."""
    if not heuristic_action or not candidate_action:
        return False
    if _mcts_action_key(heuristic_action) == _mcts_action_key(candidate_action):
        return False
    if candidate_action.get("type") != "play":
        return False
    cards = candidate_action.get("card_ids") or []
    hand = state["players"].get(bot_id, {}).get("hand", [])
    if not cards or len(cards) >= len(hand):
        return False
    combo = _action_combo(state, bot_id, candidate_action) or {}
    if combo.get("type") not in BOMB_TYPES and state.get("current_trick"):
        return False
    takeover = _retained_bomb_takeover_profile(state, bot_id, cards, combo)
    # A favorable sampled world does not prove that the likely finishing bomb
    # is covered, either now or after our next ordinary lead. Apply this same
    # public-evidence requirement to both MCTS and determinized minimax.
    return takeover.get("risk", 0.0) > 0.5 and takeover.get("safe_closeout", 0.0) < 0.85


def _should_accept_mcts_override(
    state: Dict,
    bot_id: str,
    heuristic_action: Optional[Dict],
    mcts_action: Optional[Dict],
    depth: int,
    deadline: Optional[float] = None,
    search_scores: Optional[List[Tuple[Dict, float, int, Dict[str, float]]]] = None,
) -> bool:
    if not mcts_action:
        return False
    if not heuristic_action:
        return True
    if _mcts_action_key(heuristic_action) == _mcts_action_key(mcts_action):
        return True
    search_status = state.get("_ai_eval_cache", {}).get("mcts_anytime", {})
    if (search_status.get("fallback_to_reference")
            or search_status.get("completed_depth") == 0):
        # Re-evaluating sampled root hands without a reply is not evidence to
        # overturn the completed public-information tactical decision.
        return False
    if _retained_bomb_override_is_unsafe(state, bot_id, heuristic_action, mcts_action):
        return False
    closeout_risk = _lead_closeout_plan_risk(state, bot_id, heuristic_action, mcts_action)
    control_risk = _same_type_control_plan_risk(state, bot_id, heuristic_action, mcts_action)
    plan_risk = max(closeout_risk, control_risk)
    if plan_risk > 0.001:
        records = {_mcts_action_key(action): stats for action, _score, _count, stats in search_scores or []}
        baseline = records.get(_mcts_action_key(heuristic_action), {})
        challenger = records.get(_mcts_action_key(mcts_action), {})
        required_samples = max(2, int(state.get("config", {}).get("bot_mcts_confidence_min_pairs", 3)))
        required_gain = 5.5 + plan_risk
        lower_gain = challenger.get("paired_lcb")
        accepted = bool(
            baseline.get("paired_reference")
            and challenger.get("paired_count", 0) >= required_samples
            and lower_gain is not None and lower_gain >= required_gain
        )
        state.setdefault("_ai_eval_cache", {})["mcts_closeout_guard"] = {
            "accepted": accepted, "risk_increase": plan_risk,
            "same_type_control": control_risk,
            "reason": ("supported_plan_change" if accepted else
                       "preserve_control_plan" if control_risk > 0.0 else "preserve_closeout_reentry"),
            "paired_gain_lower": lower_gain, "required_gain": required_gain,
            "samples": challenger.get("paired_count", 0),
        }
        if not accepted:
            return False
    if (
        heuristic_action.get("type") == "play"
        and mcts_action.get("type") == "pass"
        and (
            _must_contest_short_enemy_as_last_defender(state, bot_id)
            or _must_contest_structured_enemy_runout(state, bot_id)
            or _next_opponent_closeout_pressure(state, bot_id) > 0.0
        )
    ):
        return False

    cfg = state.get("config", {})
    override_margin = float(cfg.get("bot_mcts_override_margin", 5.5))
    structure_margin = float(cfg.get("bot_mcts_structure_guard_margin", 2.5))
    cached_finalists = _get_cached_heuristic_scored_candidates(state, bot_id, depth) or []
    cached_values = {
        _mcts_action_key(
            {"type": "pass"}
            if cards is None
            else {"type": "play", "card_ids": cards}
        ): score + (_blacklist_component_penalty(components)
                    if _blacklist_separate_value(state) else 0.0)
        for cards, score, components in cached_finalists
        if (not _blacklist_separate_value(state)
            or (not components.get("anytime_partial") and "anytime_quick_score" not in components))
    }
    cached_components = {
        _mcts_action_key(
            {"type": "pass"}
            if cards is None
            else {"type": "play", "card_ids": cards}
        ): components
        for cards, _score, components in cached_finalists
    }

    def guard_score(action: Dict) -> float:
        key = _mcts_action_key(action)
        if key in cached_values:
            return cached_values[key]
        def evaluate() -> float:
            if deadline is not None:
                return _quick_candidate_score(
                    state, bot_id,
                    action.get("card_ids") if action.get("type") == "play" else None,
                )
            return _mcts_root_heuristic_value(state, bot_id, action, depth)
        if _blacklist_separate_value(state):
            with _blacklist_value_scoring():
                return evaluate()
        return evaluate()

    heuristic_score = guard_score(heuristic_action)
    mcts_score = guard_score(mcts_action)
    urgent_natural_block = False
    if heuristic_action.get("type") == "pass" and mcts_action.get("type") == "play":
        mcts_cards = mcts_action.get("card_ids", []) or []
        mcts_combo = _action_combo(state, bot_id, mcts_action) or {}
        current_combo = (state.get("current_trick") or {}).get("combo") or {}
        urgent_natural_block = (
            mcts_combo.get("type") == current_combo.get("type")
            and mcts_combo.get("type") not in BOMB_TYPES
            and "block_next_closeout" in _next_opponent_closeout_response(state, bot_id, mcts_cards, mcts_combo)
        )
    if not urgent_natural_block and heuristic_score >= mcts_score + override_margin:
        return False

    if mcts_action.get("type") == "play":
        mcts_cards = mcts_action.get("card_ids", []) or []
        mcts_features = _candidate_features(state, bot_id, mcts_cards)
        mcts_combo = mcts_features.get("combo") or {}
        mcts_uses_special = _cards_use_special_material(
            mcts_features.get("play_cards") or [],
            state["level_rank"],
        )
        heuristic_uses_special = False
        if heuristic_action.get("type") == "play":
            heuristic_cards = heuristic_action.get("card_ids", []) or []
            heuristic_features = _candidate_features(state, bot_id, heuristic_cards)
            heuristic_uses_special = _cards_use_special_material(
                heuristic_features.get("play_cards") or [],
                state["level_rank"],
            )
        if (
            mcts_uses_special
            and not heuristic_uses_special
            and mcts_combo.get("type") not in BOMB_TYPES
            and heuristic_score >= mcts_score - structure_margin
        ):
            # A very short search tends to overvalue immediate control.
            # Do not spend a wildcard/joker against a structurally safer heuristic
            # pass/play unless its root heuristic advantage is also meaningful.
            return False

    if heuristic_action.get("type") == "play" and mcts_action.get("type") == "pass":
        current_trick = state.get("current_trick")
        leader = current_trick.get("player_id") if current_trick else None
        if leader is not None and _team_of(state, leader) != _team_of(state, bot_id):
            pass_components = cached_components.get(_mcts_action_key(mcts_action), {})
            if pass_components.get("pass_lane_concession", 0.0) <= -4.0:
                # A sampled continuation can make Pass look locally attractive,
                # but it must not erase a public seat-order fact: an opponent
                # acts before our teammate and can seize the lane first.
                return False
            if heuristic_score >= mcts_score + structure_margin:
                return False
        return True

    if heuristic_action.get("type") != "play" or mcts_action.get("type") != "play":
        return True

    heuristic_combo = _action_combo(state, bot_id, heuristic_action)
    mcts_combo = _action_combo(state, bot_id, mcts_action)
    if not heuristic_combo or not mcts_combo:
        return True

    hand = state["players"][bot_id]["hand"]
    heuristic_cards = heuristic_action.get("card_ids", []) or []
    mcts_cards = mcts_action.get("card_ids", []) or []
    heuristic_fragment = _group_fragment_penalty(hand, heuristic_cards, state["level_rank"], heuristic_combo)
    mcts_fragment = _group_fragment_penalty(hand, mcts_cards, state["level_rank"], mcts_combo)
    heuristic_break = _control_group_break_penalty(hand, heuristic_cards, state["level_rank"])
    mcts_break = _control_group_break_penalty(hand, mcts_cards, state["level_rank"])
    heuristic_shape = _shape_transition_score(hand, heuristic_cards, state["level_rank"])
    mcts_shape = _shape_transition_score(hand, mcts_cards, state["level_rank"])

    if (
        heuristic_score >= mcts_score + structure_margin
        and (
            mcts_fragment > heuristic_fragment + 0.9
            or mcts_break > heuristic_break + 0.6
            or mcts_shape + 1.2 < heuristic_shape
        )
    ):
        return False
    return True


def _lead_closeout_plan_risk(
    state: Dict, bot_id: str, reference: Dict, proposal: Dict,
) -> float:
    if state.get("current_trick") or proposal.get("type") != "play" or reference.get("type") != "play":
        return 0.0
    reference_risk = _lead_closeout_reply_penalty(
        state, bot_id, reference.get("card_ids") or [], _action_combo(state, bot_id, reference) or {},
    )
    proposal_risk = _lead_closeout_reply_penalty(
        state, bot_id, proposal.get("card_ids") or [], _action_combo(state, bot_id, proposal) or {},
    )
    return max(0.0, proposal_risk - reference_risk)


def _same_type_control_plan_risk(state: Dict, bot_id: str, reference: Dict, proposal: Dict) -> float:
    if state.get("current_trick") or reference.get("type") != "play" or proposal.get("type") != "play":
        return 0.0
    hand = state["players"][bot_id]["hand"]
    reference_cards = reference.get("card_ids") or []
    cards = proposal.get("card_ids") or []
    if len(cards) == len(hand) or len(cards) != len(reference_cards):
        return 0.0
    reference_combo = _action_combo(state, bot_id, reference) or {}
    proposal_combo = _action_combo(state, bot_id, proposal) or {}
    if (proposal_combo.get("type") not in ("single", "pair", "three")
            or reference_combo.get("type") != proposal_combo.get("type")):
        return 0.0
    level_rank = state["level_rank"]
    strength_spent = _combo_numeric_value(proposal_combo) - _combo_numeric_value(reference_combo)
    if (strength_spent >= 3.0
            and _control_group_break_penalty(hand, reference_cards, level_rank) < 0.4
            and _group_fragment_penalty(hand, reference_cards, level_rank, reference_combo) < 0.4):
        # Equal-size clean leads shed the same number of cards. A tiny
        # sampled gain does not justify spending the stronger group first.
        return min(10.0, strength_spent * 0.6)
    return 0.0


def _minimax_plan_risks(
    state: Dict,
    bot_id: str,
    reference: Optional[Dict],
    proposal: Optional[Dict],
) -> Dict[str, float]:
    if not reference or not proposal or _action_identity(reference) == _action_identity(proposal):
        return {}
    hand = state["players"][bot_id]["hand"]
    level_rank = state["level_rank"]
    cards = proposal.get("card_ids") or []
    if cards and len(cards) == len(hand):
        return {}
    current_trick = state.get("current_trick") or {}
    reference_cards = reference.get("card_ids") or []
    reference_combo = _action_combo(state, bot_id, reference) or {}
    proposal_combo = _action_combo(state, bot_id, proposal) or {}
    risks: Dict[str, float] = {}
    control_risk = _same_type_control_plan_risk(state, bot_id, reference, proposal)
    if control_risk > 0.0:
        risks["same_type_control"] = control_risk
    closeout_risk = _lead_closeout_plan_risk(state, bot_id, reference, proposal)
    if closeout_risk > 0.001:
        risks["closeout_reentry"] = closeout_risk
    if reference.get("type") == "pass" and cards and _teammate_lead_context(state, bot_id):
        remaining = _remove_cards(hand, cards)
        if not _can_play_all(remaining, level_rank, state.get("config", {}), None):
            overtake_cost = _teammate_overtrick_penalty(
                state, bot_id, cards, proposal_combo, len(remaining),
            )
            risks["teammate_control"] = max(5.0, min(18.0, overtake_cost))
    if proposal.get("type") == "pass" and reference_combo.get("type") in BOMB_TYPES:
        leader = current_trick.get("player_id")
        if (leader and _team_of(state, leader) != _team_of(state, bot_id)
                and len(state["players"][leader]["hand"]) <= 5
                and not _retained_bomb_override_is_unsafe(state, bot_id, proposal, reference)):
            risks["keep_takeover"] = 10.0
    if cards and proposal_combo.get("type") not in BOMB_TYPES:
        remaining = _remove_cards(hand, cards)
        wild_ids = {card["id"] for card in hand if _is_wild(card, level_rank)}
        if (wild_ids.intersection(cards) and not wild_ids.intersection(reference_cards)
                and not _can_play_all(remaining, level_rank, state.get("config", {}), None)):
            loss = _wild_structure_opportunity_loss(hand, cards, level_rank)
            if loss > 0.0:
                risks["wild_control_reserve"] = min(24.0, loss)
    if (not current_trick and proposal_combo.get("type") == "single"
            and _minimax_clean_grouped_lead(state, bot_id, reference)):
        opponents = [pid for pid in state["turn_order"]
                     if _team_of(state, pid) != _team_of(state, bot_id)
                     and not state["players"][pid].get("finished")]
        largest_hand = max((len(state["players"][pid]["hand"]) for pid in opponents), default=0)
        unknown = _lead_unknown_pool_cards(state, bot_id)
        if (not _public_pool_supports_same_type_reply(unknown, largest_hand, level_rank, reference_combo)
                and _public_pool_supports_same_type_reply(unknown, largest_hand, level_rank, proposal_combo)):
            risks["cash_unbeaten_group"] = 10.0 + min(8.0, len(reference_cards) * 2.0)
    return risks


def _minimax_incomplete_resource_risk(
    state: Dict,
    bot_id: str,
    reference: Optional[Dict],
    proposal: Optional[Dict],
    status: Dict,
) -> float:
    """Require stronger evidence before a partial endgame search spends controls.

    The sampled terminal solver is deliberately allowed to fall back to a
    shallow minimax panel when it runs out of nodes or when several terminal
    roots tie.  That fallback is useful for ordinary moves, but it should not
    turn a small positive leaf estimate into a wildcard/joker commitment: the
    two known failure modes were a natural four-card bomb becoming a five-card
    wildcard bomb and an uncontested five-card run becoming two jokers.  The
    exact panel metadata is public search state, so this guard does not inspect
    hidden cards or change legality.
    """
    if (not reference or not proposal or proposal.get("type") != "play"
            or status.get("terminal_complete")):
        return 0.0
    terminal = status.get("terminal_attempt") or {}
    incomplete = terminal.get("status") == "incomplete"
    requested = int(terminal.get("requested_worlds") or 0)
    completed = int(terminal.get("completed_worlds") or 0)
    if requested > 0 and completed < requested:
        incomplete = True
    tied_fallback = (
        not status.get("terminal_complete")
        and status.get("stop_reason") == "deadline"
        and int(terminal.get("tie_break_candidates") or 0) > 1
    )
    if not incomplete and not tied_fallback:
        return 0.0

    hand = state["players"].get(bot_id, {}).get("hand", [])
    hand_map = _map_hand_by_id(hand)
    proposal_ids = proposal.get("card_ids") or []
    if hand and len(proposal_ids) == len(hand) and set(proposal_ids) == set(hand_map):
        # A legal finish spends every remaining resource by definition. Let
        # the existing immediate-finish check validate it without this prior.
        return 0.0

    def special_count(action: Dict) -> int:
        if action.get("type") != "play":
            return 0
        return sum(
            1
            for card_id in action.get("card_ids") or []
            if card_id in hand_map
            and (_is_joker(hand_map[card_id]) or _is_wild(hand_map[card_id], state["level_rank"]))
        )

    reference_special = special_count(reference)
    proposal_special = special_count(proposal)
    if proposal_special <= reference_special:
        return 0.0
    # A named risk raises the existing 5.5-point margin and uses the paired
    # lower bound when available.  Keep the value intentionally coarse: the
    # guard is for incomplete evidence, not a new global resource heuristic.
    return 4.0 if incomplete else 3.0


def _should_accept_minimax_override(
    state: Dict,
    bot_id: str,
    reference: Optional[Dict],
    proposal: Optional[Dict],
    status: Dict,
) -> bool:
    decision = {"reference": reference, "proposal": proposal, "accepted": False,
                "reason": "no_proposal", "plan_risks": {}}
    state.setdefault("_ai_eval_cache", {})["minimax_override"] = decision
    if not proposal:
        return False
    if not reference or _action_identity(reference) == _action_identity(proposal):
        decision.update(accepted=True, reason="agreement")
        return True
    if _retained_bomb_override_is_unsafe(state, bot_id, reference, proposal):
        decision["reason"] = "uncovered_retained_bomb"
        return False
    risks = _minimax_plan_risks(state, bot_id, reference, proposal)
    resource_risk = _minimax_incomplete_resource_risk(
        state, bot_id, reference, proposal, status,
    )
    if resource_risk > 0.0:
        risks["incomplete_control_reserve"] = resource_risk
    decision["plan_risks"] = risks
    has_shortcut_penalties = False
    if (_blacklist_separate_value(state)
            and status.get("stop_reason") in
            {"forced_relay", "teammate_control_defer", "public_closeout"}):
        has_shortcut_penalties = any(
            _blacklist_action_components(
                state, bot_id,
                action.get("card_ids") if action.get("type") == "play" else None,
            )
            for action in (reference, proposal)
        )
    if not risks:
        hand = state["players"][bot_id]["hand"]
        cards = proposal.get("card_ids") or []
        if (proposal.get("type") == "play" and hand and len(cards) == len(hand)
                and set(cards) == {card["id"] for card in hand}
                and _can_play_all(hand, state["level_rank"], state.get("config", {}),
                                  (state.get("current_trick") or {}).get("combo"))):
            decision.update(accepted=True, reason="immediate_finish")
            return True
        shortcuts = {"forced_relay": _forced_endgame_control_relay_action,
                     "teammate_control_defer": _deferred_teammate_bomb_pass}
        shortcut = shortcuts.get(status.get("stop_reason"))
        if shortcut is not None and not has_shortcut_penalties:
            checked = shortcut(state, bot_id, [reference, proposal])
            if checked is not None and _action_identity(checked) == _action_identity(proposal):
                decision.update(accepted=True, reason=status["stop_reason"])
                return True
    if (set(risks) <= {"same_type_control"} and status.get("stop_reason") == "public_closeout"
            and not has_shortcut_penalties):
        closeout = _public_endgame_closeout_action(state, bot_id, [reference, proposal])
        if closeout is not None and _action_identity(closeout[0]) == _action_identity(proposal):
            decision.update(accepted=True, reason="public_closeout_control",
                            hold_probability=closeout[1], reference_hold_probability=closeout[2])
            return True
    records = {_action_identity(record["action"]): record for record in status.get("root_values", [])}
    baseline = records.get(_action_identity(reference))
    challenger = records.get(_action_identity(proposal))
    terminal_complete = bool(status.get("terminal_complete"))
    if not baseline or not challenger or not (status.get("completed_depth") or terminal_complete):
        decision["reason"] = "incomplete_plan_comparison" if risks else "incomplete_search_comparison"
        return False
    before_values = baseline.get("world_values") or []
    after_values = challenger.get("world_values") or []
    if len(before_values) < 2 or len(before_values) != len(after_values):
        decision["reason"] = "incomplete_plan_comparison" if risks else "incomplete_search_comparison"
        return False
    penalty_delta = challenger.get("lead_penalty", 0.0) - baseline.get("lead_penalty", 0.0)
    deltas = [after - before - penalty_delta for before, after in zip(before_values, after_values)]
    if not all(math.isfinite(value) for value in deltas):
        decision["reason"] = "invalid_search_values"
        return False
    gain = sum(deltas) / len(deltas)
    variance = sum((delta - gain) ** 2 for delta in deltas) / (len(deltas) - 1)
    lower_gain = gain - 1.64 * math.sqrt(variance / len(deltas))
    margin = 5.5 + max(risks.values()) if risks else 0.0
    blacklist_delta = (challenger.get("blacklist_score_penalty", 0.0)
                       - baseline.get("blacklist_score_penalty", 0.0))
    sampled_dominance = terminal_complete and min(deltas) >= -1e-9 and gain > margin
    accepted = sampled_dominance or (lower_gain >= margin if risks else
                                    lower_gain > 1e-9 if terminal_complete else gain > 1e-9)
    # A cheaper policy cost can prefer an action, but cannot create evidence
    # for overriding a completed incumbent. A dearer one must be paid for.
    if _blacklist_separate_value(state):
        accepted = accepted and gain - blacklist_delta > 1e-9
        if risks or terminal_complete:
            accepted = accepted and (gain if sampled_dominance else lower_gain) - max(0.0, blacklist_delta) >= margin
    reason = ("supported_plan_change" if accepted else "preserve_control_plan") if risks else (
        "search_preference" if accepted else "no_search_gain" if gain <= 1e-9 else "preserve_heuristic")
    decision.update(accepted=accepted, reason=reason,
                    paired_gain=gain, paired_gain_lower=lower_gain, required_gain=margin,
                    terminal_complete=terminal_complete, sampled_dominance=sampled_dominance)
    if _blacklist_separate_value(state):
        decision.update(blacklist_score_delta=blacklist_delta,
                        decision_paired_gain=gain - blacklist_delta,
                        decision_paired_gain_lower=lower_gain - blacklist_delta)
    return accepted


def _next_actor(state: Dict) -> Optional[str]:
    for pid in state["turn_order"]:
        if GuandanGame.get_legal_actions(state, pid):
            return pid
    return None


def _rollout_policy_action(state: Dict, player_id: str) -> Optional[Dict]:
    if _deadline_expired():
        return None
    legal = GuandanGame.get_legal_actions(state, player_id)
    if not legal:
        return None
    if "tribute_select" in legal:
        hand = state["players"][player_id]["hand"]
        candidates = _max_tribute_cards(hand, state["level_rank"])
        card = min(candidates, key=lambda c: _single_order_value(c, state["level_rank"]))
        return {"type": "tribute_select", "card_id": card["id"]}
    if "return_select" in legal:
        hand = state["players"][player_id]["hand"]
        candidates = _eligible_return_cards(hand)
        card = min(candidates, key=lambda c: _single_order_value(c, state["level_rank"]))
        return {"type": "return_select", "card_id": card["id"]}
    if "next_round" in legal:
        return {"type": "next_round"}
    if "play_again" in legal:
        return {"type": "play_again"}
    if "play" in legal:
        hand = state["players"][player_id]["hand"]
        current_trick = state.get("current_trick")
        current_combo = current_trick.get("combo") if current_trick else None
        if hand and _can_play_all(hand, state["level_rank"], state.get("config", {}), current_combo):
            return {"type": "play", "card_ids": [card["id"] for card in hand]}

        # Rollouts need a stable direction, not another full search. Use a small,
        # cheap candidate set and reserve detailed heuristic evaluation for roots.
        options = _list_hint_options(state, player_id)
        options = _filter_overbomb_options(state, player_id, options)
        candidate_limit = max(2, int(state.get("config", {}).get("bot_rollout_candidate_limit", 6)))
        options = _shortlist_scoring_options(state, player_id, options, candidate_limit)
        if options:
            scored_options = [
                (_quick_candidate_score(state, player_id, cards), cards)
                for cards in options
            ]
            best_score, best_cards = max(scored_options, key=lambda item: item[0])
            if current_trick and "pass" in legal:
                pass_score = _quick_candidate_score(state, player_id, None)
                if pass_score >= best_score:
                    return {"type": "pass"}
            return {"type": "play", "card_ids": best_cards}
    if "pass" in legal:
        return {"type": "pass"}
    return None


class _MctsSearchInterrupted(Exception):
    """The current root comparison did not finish within its scoring budget."""


def _mcts_check_deadline() -> None:
    if _deadline_expired():
        raise _MctsSearchInterrupted


def _mcts_leaf_value(state: Dict, bot_id: str) -> float:
    _mcts_check_deadline()
    # MCTS evaluates many sibling frontiers in one turn.  Re-running the
    # complete finalist decomposition at every leaf can consume the whole
    # wall-clock window before the root panel is paired.  Use the same bounded
    # decomposition as the anytime finalist path while the leaf is sampled;
    # the root heuristic remains the detailed public-information estimate.
    had_bounded = hasattr(_CORE_LOCAL, "bounded_finalist_scoring")
    previous_bounded = getattr(_CORE_LOCAL, "bounded_finalist_scoring", False)
    _CORE_LOCAL.bounded_finalist_scoring = True
    try:
        value = _evaluate_state_for_bot(state, bot_id)
    except _IncompleteStateEvaluation as exc:
        # A soft scoring cutoff is incomplete even before the hard deadline.
        raise _MctsSearchInterrupted from exc
    finally:
        if had_bounded:
            _CORE_LOCAL.bounded_finalist_scoring = previous_bounded
        elif hasattr(_CORE_LOCAL, "bounded_finalist_scoring"):
            delattr(_CORE_LOCAL, "bounded_finalist_scoring")
    # Evaluation itself may exhaust the budget and use approximate components.
    # Such a value must not be published as a completed search result.
    _mcts_check_deadline()
    return value


def _rollout_value(state: Dict, bot_id: str, depth: int) -> float:
    steps = 0
    while (
        not state.get("game_over")
        and state.get("phase", "playing") == "playing"
        and _settled_round_value(state, bot_id) is None
    ):
        _mcts_check_deadline()
        actor = _next_actor(state)
        if actor is None:
            break
        # Only a real choice spends the search horizon. Resolve mandatory
        # passes through the rules engine, including after the final choice,
        # so a bomb and an ordinary play see equally many future decisions.
        forced_pass = bool(state.get("current_trick")) and not _list_hint_options(state, actor)
        _mcts_check_deadline()
        if steps >= depth and not forced_pass:
            break
        action = {"type": "pass"} if forced_pass else _rollout_policy_action(state, actor)
        _mcts_check_deadline()
        if not action:
            break
        _, err = GuandanGame.apply_action(state, actor, action)
        if err:
            break
        if not forced_pass:
            steps += 1
    return _mcts_leaf_value(state, bot_id)


def _mcts_reply_tree_value(
    state: Dict,
    bot_id: str,
    ply: int,
    width: int,
    rollout_depth: int,
    alpha: float = -1e9,
    beta: float = 1e9,
) -> float:
    _mcts_check_deadline()
    if (
        state.get("game_over")
        or state.get("phase", "playing") != "playing"
        or _settled_round_value(state, bot_id) is not None
    ):
        return _mcts_leaf_value(state, bot_id)
    actor = _next_actor(state)
    if actor is None:
        return _mcts_leaf_value(state, bot_id)
    # Resolve a chain of mandatory passes in place.  These transitions do not
    # consume search depth, and cloning/recursing once per seat made a forced
    # pass-heavy branch several times slower after that rule was corrected.
    # ``state`` is already a private branch frontier, so mutating it here is
    # safe and preserves the exact rules transition.
    if state.get("current_trick") and not _list_hint_options(state, actor):
        # Callers may use this helper as a pure value query on their frontier;
        # fork once before consuming the forced transitions.
        state = _clone_search_state(state)
        actor = _next_actor(state)
        if actor is None:
            return _mcts_leaf_value(state, bot_id)
    while state.get("current_trick") and not _list_hint_options(state, actor):
        _mcts_check_deadline()
        _, err = GuandanGame.apply_action(state, actor, {"type": "pass"})
        if err is not None:
            break
        if (
            state.get("game_over")
            or state.get("phase", "playing") != "playing"
            or _settled_round_value(state, bot_id) is not None
        ):
            return _mcts_leaf_value(state, bot_id)
        actor = _next_actor(state)
        if actor is None:
            return _mcts_leaf_value(state, bot_id)
    if ply <= 0:
        return _rollout_value(state, bot_id, rollout_depth)

    actions = _CORE._candidate_actions(state, actor, width)
    actions = _CORE._filter_overbomb_actions(state, actor, actions)
    _mcts_check_deadline()
    if not actions:
        return _rollout_value(state, bot_id, rollout_depth)

    maximize = _team_of(state, actor) == _team_of(state, bot_id)
    # A final ply with an open window cannot prune any rollout; a single
    # child likewise has no ordering decision. Preserve ordering for finite
    # windows, where fail-soft cutoff bounds depend on the first child.
    order_children = len(actions) > 1 and (ply > 1 or alpha > -1e9 or beta < 1e9)
    ordered_children: List[Tuple[float, Dict]] = []
    for action in actions:
        _mcts_check_deadline()
        nxt = _clone_search_state(state)
        _, err = GuandanGame.apply_action(nxt, actor, action)
        if err:
            continue
        # Static evaluation may cache response ranking penalties. Those
        # advisory scores must not change the policy used by the continuation.
        order_value = _mcts_leaf_value(_clone_search_state(nxt), bot_id) if order_children else 0.0
        ordered_children.append((order_value, nxt))
    if not ordered_children:
        return _rollout_value(state, bot_id, rollout_depth)

    if order_children:
        ordered_children.sort(key=lambda item: item[0], reverse=maximize)
    if maximize:
        value = -math.inf
        for _, nxt in ordered_children:
            _mcts_check_deadline()
            child_value = _CORE._mcts_reply_tree_value(nxt, bot_id, ply - 1, width, rollout_depth, alpha, beta)
            _mcts_check_deadline()
            value = max(value, child_value)
            alpha = max(alpha, value)
            if beta <= alpha:
                break
        return value

    value = math.inf
    for _, nxt in ordered_children:
        _mcts_check_deadline()
        child_value = _CORE._mcts_reply_tree_value(nxt, bot_id, ply - 1, width, rollout_depth, alpha, beta)
        _mcts_check_deadline()
        value = min(value, child_value)
        beta = min(beta, value)
        if beta <= alpha:
            break
    return value


def _mcts_root_heuristic_value(state: Dict, bot_id: str, action: Dict, depth: int) -> float:
    base_depth = max(2, min(4, depth if depth > 0 else 2))
    if action.get("type") == "pass":
        return _bot_score_play(state, bot_id, None, base_depth)
    if action.get("type") == "play":
        return _bot_score_play(state, bot_id, action.get("card_ids") or [], base_depth)
    return -999.0


def _mcts_action_key(action: Dict) -> Tuple:
    return (
        action.get("type"),
        tuple(action.get("card_ids", []) or []),
        action.get("card_id"),
    )


def _mcts_budget(
    state: Dict,
    base_sims: int,
    base_depth: int,
    tree_ply: int,
    reply_width: int,
    candidate_count: int,
    candidates: Optional[List[Dict]] = None,
    heuristic_values: Optional[Dict[Tuple, float]] = None,
) -> Tuple[int, int, int, int]:
    if candidate_count <= 1:
        return 0, 0, 0, 1

    cfg = state.get("config", {})
    total_left = sum(len(state["players"][pid]["hand"]) for pid in state["turn_order"])
    current_trick = state.get("current_trick") or {}
    current_combo = current_trick.get("combo") or {}
    combo_type = current_combo.get("type")
    leader = current_trick.get("player_id")
    actor_id = state.get("current_turn")
    leader_is_enemy = (
        leader in state.get("player_teams", {})
        and actor_id in state.get("player_teams", {})
        and _team_of(state, leader) != _team_of(state, actor_id)
    )
    leader_left = len(state["players"].get(leader, {}).get("hand", [])) if leader else 99

    ordered_heuristics = sorted((heuristic_values or {}).values(), reverse=True)
    heuristic_gap = (
        ordered_heuristics[0] - ordered_heuristics[1]
        if len(ordered_heuristics) >= 2
        else None
    )
    ambiguous_gap = float(cfg.get("bot_mcts_ambiguity_score_gap", 2.0))
    confident_gap = float(cfg.get("bot_mcts_gate_score_gap", 10.0))
    is_ambiguous = heuristic_gap is not None and heuristic_gap <= ambiguous_gap
    is_confident = heuristic_gap is not None and heuristic_gap >= confident_gap
    has_pass = any(action.get("type") == "pass" for action in candidates or [])
    has_bomb_response = any(
        (_action_combo(state, actor_id, action) or {}).get("type") in BOMB_TYPES
        for action in candidates or []
        if action.get("type") == "play" and actor_id in state.get("players", {})
    )
    critical = (
        combo_type in BOMB_TYPES
        or (combo_type == "single" and current_combo.get("rank_value", 0) >= HIGH_CONTROL_SINGLE_VALUE_MIN)
        or (leader_is_enemy and leader_left <= 2)
        or (actor_id in state.get("players", {}) and _next_opponent_closeout_pressure(state, actor_id) > 0.0)
        or (has_pass and has_bomb_response)
        or (actor_id in state.get("players", {}) and _critical_enemy_closeout_lead(state, actor_id))
    )

    scale = 1.0
    if candidate_count == 2:
        scale *= 0.72
    elif candidate_count <= 4:
        scale *= 0.84
    elif candidate_count >= 7:
        scale *= 0.9

    if not state.get("current_trick"):
        scale *= 0.8
    if total_left >= 70:
        scale *= 0.72
    elif total_left >= 50:
        scale *= 0.82

    if is_ambiguous:
        scale = max(scale, float(cfg.get("bot_mcts_ambiguous_sims_scale", 0.86)))
    if critical:
        scale = max(scale, float(cfg.get("bot_mcts_critical_sims_scale", 0.96)))
    elif is_confident:
        scale *= float(cfg.get("bot_mcts_confident_sims_scale", 0.58))
    scale = max(0.2, min(1.0, scale))

    if base_sims <= 16:
        sims = base_sims
    else:
        visit_floor = max(4, candidate_count * 2)
        sims = min(base_sims, max(visit_floor, int(round(base_sims * scale))))

    phase_depth_cap = 5 if total_left >= 70 else 6 if total_left >= 50 else base_depth
    if critical and base_depth >= 6:
        phase_depth_cap = max(phase_depth_cap, 6)
    depth = max(4, min(base_depth, phase_depth_cap))

    if critical or is_ambiguous:
        tree_cap = 2
    elif candidate_count <= 3 or total_left >= 70:
        tree_cap = 1
    else:
        tree_cap = tree_ply
    tree = min(tree_ply, tree_cap, depth)
    # A trick with both Pass and a bomb response is especially likely to
    # contain a long forced-pass chain. Since those passes are now free in the
    # horizon, a two-ply reply tree can spend the whole deadline on one root
    # world. Keep one tactical branching ply by default; callers can raise
    # this for a deliberately larger search budget.
    if (
        combo_type in (
            "single", "pair", "three", "full_house", "straight",
            "three_pairs", "steel_plate",
        )
        and has_pass and has_bomb_response
    ):
        forced_pass_tree = max(
            0,
            int(cfg.get("bot_mcts_forced_pass_tree_ply", 1)),
        )
        tree = min(tree, forced_pass_tree)

    if critical and is_ambiguous:
        width_cap = reply_width
    elif candidate_count <= 4 or total_left >= 70:
        width_cap = 2
    else:
        width_cap = reply_width
    width = max(1, min(reply_width, width_cap))
    return sims, depth, tree, width


def _is_obvious_low_single_response(state: Dict, player_id: str, cards: List[int]) -> bool:
    current_trick = state.get("current_trick")
    if not current_trick:
        return False
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single" or current_combo.get("rank_value", 0) >= 58:
        return False

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") != "single" or combo["type"] in BOMB_TYPES:
        return False
    if _cards_use_special_material(play_cards, state["level_rank"]):
        return False
    if _response_material_cost(state, player_id, cards, combo) > 1.4:
        return False
    if _control_group_break_penalty(hand, cards, state["level_rank"]) > 0.6:
        return False
    if _group_fragment_penalty(hand, cards, state["level_rank"], combo) > 0.9:
        return False
    return True


def _is_clean_low_single_response(state: Dict, player_id: str, cards: List[int]) -> bool:
    current_trick = state.get("current_trick")
    if not current_trick:
        return False
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single" or current_combo.get("rank_value", 0) >= 58:
        return False

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") != "single" or combo["type"] in BOMB_TYPES:
        return False
    if _cards_use_special_material(play_cards, state["level_rank"]):
        return False
    if _group_fragment_penalty(hand, cards, state["level_rank"], combo) > 0.01:
        return False
    if _control_group_break_penalty(hand, cards, state["level_rank"]) > 0.01:
        return False
    if _shape_transition_score(hand, cards, state["level_rank"]) < -0.1:
        return False
    return True


def _cheap_clean_single_takeover_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or len(cards) != 1:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single" or current_combo.get("rank_value", 0) >= 55:
        return 0.0
    if not _is_clean_low_single_response(state, player_id, cards):
        return 0.0

    hand = state["players"][player_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if len(play_cards) != 1:
        return 0.0
    card = play_cards[0]
    level_rank = state["level_rank"]
    if combo is None:
        combo = _evaluate_combo(play_cards, level_rank, state.get("config", {}))
    if not combo or combo.get("type") != "single":
        return 0.0
    chosen_value = combo.get("rank_value", 0)
    if chosen_value >= 58:
        return 0.0

    margin = chosen_value - current_combo.get("rank_value", 0)
    if margin < 1 or margin > 3:
        return 0.0

    counts = _rank_count_map(hand, level_rank)
    rank = card.get("rank")
    if rank is None or counts.get(rank, 0) != 1:
        return 0.0

    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    bonus = 1.9 + (3 - margin) * 0.55
    if leader_left <= 10:
        bonus += 0.5
    if leader_left <= 6:
        bonus += 0.5
    return bonus


def _can_save_big_joker(state: Dict, player_id: str) -> bool:
    """A smaller joker can win this single without facing an immediate finish."""
    current = state.get("current_trick") or {}
    combo = current.get("combo") or {}
    hand = state["players"].get(player_id, {}).get("hand", [])
    return bool(
        _active_enemy_leader(state, player_id)
        and combo.get("type") == "single"
        and combo.get("rank_value", 0) < TOP_SINGLE_VALUE_MIN
        and len(hand) > 3
        and any(card.get("joker") == "small" for card in hand)
        and all(
            pdata.get("finished") or len(pdata.get("hand", [])) > 5
            for pid, pdata in state["players"].items()
            if _team_of(state, pid) != _team_of(state, player_id)
        )
    )


def _short_enemy_single_pressure(state: Dict, player_id: str) -> float:
    """Price conceding a short runner's single using public response support."""
    leader = _active_enemy_leader(state, player_id)
    combo = (state.get("current_trick") or {}).get("combo") or {}
    if not leader or combo.get("type") != "single":
        return 0.0
    left = len(state["players"][leader]["hand"])
    if left > 7:
        return 0.0
    if 4 <= left <= 6 and _retained_bomb_finish_profile(
        state, player_id, leader
    )["bomb_probability"] >= 0.5:
        # Preserve the existing exception for a genuinely supported bomb tail:
        # taking over cannot prevent it finishing on our next ordinary lead.
        return 0.0
    if not _list_hint_options(state, player_id):
        return 0.0
    pressure = 8.0 + (7 - left) * 2.0
    if left <= 5 and combo.get("rank_value", 0) >= TOP_SINGLE_VALUE_MIN:
        pressure += 10.0
    backstop = (_teammate_single_response_probability(state, player_id, combo.get("rank_value", 0))
                if getattr(_CORE_LOCAL, "legacy_heuristics", False)
                else _teammate_response_intent_probability(state, player_id, combo))
    # Having a possible higher single is weaker than a demonstrated handoff:
    # the partner may need to break a group or may themselves defer. Never let
    # a speculative partner response erase our own responsibility to contest.
    return pressure * (1.0 - 0.65 * backstop)


def _big_joker_single_takeover_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
) -> float:
    """Value a guaranteed high-single takeover once the teammate is out of lane."""
    current_trick = state.get("current_trick")
    if not current_trick or len(cards) != 1:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0

    current_combo = current_trick.get("combo") or {}
    if (
        current_combo.get("type") != "single"
        or current_combo.get("rank_value", 0) < HIGH_CONTROL_SINGLE_VALUE_MIN
    ):
        return 0.0

    hand = state["players"].get(player_id, {}).get("hand", [])
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if len(play_cards) != 1 or play_cards[0].get("joker") != "big":
        return 0.0
    if _can_save_big_joker(state, player_id):
        return 0.0
    if combo is None:
        combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") != "single":
        return 0.0

    teammate = _teammate_of(state, player_id)
    teammate_play = (state.get("trick_plays") or {}).get(teammate) if teammate else None
    teammate_out_of_lane = teammate_play == "pass"
    if isinstance(teammate_play, list) and teammate_play:
        teammate_combo = _evaluate_combo(
            teammate_play,
            state["level_rank"],
            state.get("config", {}),
        )
        teammate_out_of_lane = bool(
            teammate_combo
            and teammate_combo.get("type") == "single"
            and _compare_combos(
                teammate_combo,
                current_combo,
                state["level_rank"],
                state.get("config", {}),
            )
        )
    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if not teammate_out_of_lane and leader_left > 10:
        return 0.0

    bonus = 8.0
    if teammate_out_of_lane:
        bonus += 7.0
    if leader_left <= 10:
        bonus += 4.0
    if current_combo.get("rank_value", 0) >= TOP_SINGLE_VALUE_MIN:
        bonus += 3.0
    return bonus


def _last_defender_level_single_joker_takeover_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
) -> float:
    """Value the cheapest joker takeover before an enemy level single wins the trick."""
    current_trick = state.get("current_trick")
    if not current_trick or len(cards) != 1:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0
    current_combo = current_trick.get("combo") or {}
    if (
        current_combo.get("type") != "single"
        or current_combo.get("rank_value", 0) != HIGH_CONTROL_SINGLE_VALUE_MIN
        or not _is_last_defender_against_enemy(state, player_id)
    ):
        return 0.0

    hand = state["players"].get(player_id, {}).get("hand", [])
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    if len(play_cards) != 1 or play_cards[0].get("joker") not in ("small", "big"):
        return 0.0
    if combo is None:
        combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") != "single":
        return 0.0
    if combo.get("rank_value", 0) <= current_combo.get("rank_value", 0):
        return 0.0

    bonus = 12.0 if play_cards[0].get("joker") == "small" else 10.0
    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if leader_left <= 12:
        bonus += 2.0
    if leader_left <= 6:
        bonus += 2.0
    return bonus


def _last_defender_level_single_joker_pass_penalty(state: Dict, player_id: str) -> float:
    hand = state["players"].get(player_id, {}).get("hand", [])
    for card in hand:
        if card.get("joker") not in ("small", "big"):
            continue
        bonus = _last_defender_level_single_joker_takeover_bonus(
            state,
            player_id,
            [card["id"]],
        )
        if bonus > 0.0:
            return min(12.0, bonus)
    return 0.0


def _enemy_double_down_closeout_pressure(state: Dict, player_id: str) -> float:
    """Return urgency when an enemy winner's teammate is close to finishing."""
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0

    leader_team = _team_of(state, leader)
    has_finished_teammate = any(
        pid != leader
        and _team_of(state, pid) == leader_team
        and state["players"].get(pid, {}).get("finished")
        and (state["players"].get(pid, {}).get("finish_rank") or 99) <= 2
        for pid in state.get("turn_order", [])
    )
    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if not has_finished_teammate or not _active_enemy_leader(state, player_id) or leader_left > 10:
        return 0.0

    pressure = 24.0 + max(0, 10 - leader_left) * 1.2
    current_type = (current_trick.get("combo") or {}).get("type")
    if current_type in ("full_house", "straight", "three_pairs", "steel_plate"):
        pressure += 4.0
    return pressure


def _enemy_overcall_teammate_single_pass_penalty(
    state: Dict,
    player_id: str,
) -> float:
    """Penalize yielding a single lane an enemy just took from our teammate."""
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single":
        return 0.0

    teammate = _teammate_of(state, player_id)
    teammate_play = (state.get("trick_plays") or {}).get(teammate) if teammate else None
    if not isinstance(teammate_play, list) or len(teammate_play) != 1:
        return 0.0
    teammate_combo = _evaluate_combo(
        teammate_play,
        state["level_rank"],
        state.get("config", {}),
    )
    if not teammate_combo or teammate_combo.get("type") != "single":
        return 0.0
    if teammate_combo.get("rank_value", 0) >= current_combo.get("rank_value", 0):
        return 0.0

    hand = state["players"].get(player_id, {}).get("hand", [])
    rank_counts = _rank_count_map(hand, state["level_rank"])
    has_clean_takeover = any(
        not _cards_use_special_material([card], state["level_rank"])
        and rank_counts.get(card.get("rank"), 0) == 1
        and _single_order_value(card, state["level_rank"])
        > current_combo.get("rank_value", 0)
        for card in hand
        if card.get("rank") is not None
    )
    if not has_clean_takeover:
        return 0.0

    penalty = 7.0
    if current_combo.get("rank_value", 0) >= LOW_SINGLE_VALUE_MAX:
        penalty += 0.75
    teammate_left = len(state["players"].get(teammate, {}).get("hand", []))
    if teammate_left <= 12:
        penalty += 0.75
    return penalty


def _natural_structure_takeover_profile(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Optional[Dict] = None,
    features: Optional[Dict] = None,
) -> Dict[str, float]:
    """Recognize an efficient natural multi-card response without hiding real bomb damage."""
    current_trick = state.get("current_trick")
    if not current_trick or not cards:
        return {"qualified": 0.0}
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return {"qualified": 0.0}

    if features is None:
        features = _candidate_features(state, player_id, cards, combo=combo)
    combo = combo or features.get("combo") or {}
    current_combo = current_trick.get("combo") or {}
    combo_type = combo.get("type") or ""
    if (
        combo_type != current_combo.get("type")
        or combo_type not in ("pair", "three", "full_house", "straight", "three_pairs", "steel_plate")
    ):
        return {"qualified": 0.0}

    play_cards = features.get("play_cards") or []
    if _cards_use_special_material(play_cards, state["level_rank"]):
        return {"qualified": 0.0}

    hand = features.get("hand") or state["players"][player_id].get("hand", [])
    if combo_type in ("pair", "three"):
        rank = play_cards[0].get("rank")
        if (rank == state["level_rank"]
                or features.get("before_counts", {}).get(rank) != len(cards)):
            return {"qualified": 0.0}
    if combo_type == "straight":
        hand_map = _map_hand_by_id(hand)
        for candidate in _find_bomb_candidates(hand, state["level_rank"]):
            if candidate.get("type") != "straight_flush":
                continue
            upgrade_cards = candidate.get("cards") or []
            upgrade_play_cards = [
                hand_map[cid] for cid in upgrade_cards if cid in hand_map
            ]
            upgrade_combo = _evaluate_combo(
                upgrade_play_cards,
                state["level_rank"],
                state.get("config", {}),
            )
            if (
                upgrade_combo
                and _straight_flush_structural_upgrade_bonus(
                    state,
                    player_id,
                    upgrade_cards,
                    upgrade_combo,
                )
                > 0.001
            ):
                return {"qualified": 0.0}
    bomb_break = _bomb_structure_break_penalty(
        hand,
        cards,
        state["level_rank"],
        combo,
    )
    fragment_penalty = float(features.get("fragment_penalty", 0.0))
    control_break = float(features.get("control_break", 0.0))
    if bomb_break > 0.001 or fragment_penalty > 8.0 or control_break > 4.0:
        return {"qualified": 0.0}

    return {
        "qualified": 1.0,
        "fragment_penalty": fragment_penalty,
        "control_break": control_break,
    }


def _strategic_enemy_pass_bonus(state: Dict, player_id: str) -> float:
    """Reward conserving material against a non-threatening long enemy hand."""
    current_trick = state.get("current_trick")
    if not current_trick:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0
    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if leader_left <= 5 or _must_contest_short_enemy_as_last_defender(state, player_id):
        return 0.0
    if _short_enemy_single_pressure(state, player_id) > 0.0:
        return 0.0
    if _enemy_lane_control_pressure(state, player_id) > 0.0:
        return 0.0
    if _layered_bomb_intercept_context(state, player_id) and _has_layered_bomb_response(state, player_id):
        return 0.0
    if _last_defender_level_single_joker_pass_penalty(state, player_id) > 0.0:
        return 0.0
    if _structured_enemy_runout_pressure(
        state,
        leader,
        current_trick.get("combo") or {},
    ) > 0.0:
        return 0.0
    if _next_opponent_closeout_pressure(state, player_id) > 0.0:
        return 0.0
    if _enemy_double_down_closeout_pressure(state, player_id) > 0.0:
        return 0.0
    teammate = _teammate_of(state, player_id)
    if teammate and state["players"].get(teammate, {}).get("finished"):
        # Once our teammate is already out, preserving material cannot create
        # a future handoff. The remaining runner needs tempo instead.
        return 0.0

    hand = state["players"].get(player_id, {}).get("hand", [])
    if len(hand) <= 3:
        return 0.0
    hand_map = _map_hand_by_id(hand)
    current_combo = current_trick.get("combo") or {}
    current_type = current_combo.get("type") or ""
    if leader_left <= 8 and current_type in (
        "full_house",
        "straight",
        "three_pairs",
        "steel_plate",
        *BOMB_TYPES,
    ):
        # Five or six cards may be a whole hand, while a bomb can preserve the
        # lead through the next exchange. Treat these as closeout threats even
        # though the opponent technically has more than five cards left.
        return 0.0
    options = _filter_overbomb_options(
        state,
        player_id,
        _rank_response_options(state, player_id, _list_hint_options(state, player_id)),
    )
    if not options:
        return 0.0

    response_costs: List[float] = []
    all_special = True
    all_bombs = True
    for cards in options:
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
        if not combo:
            continue
        if len(cards) == len(hand):
            return 0.0
        combo_type = combo.get("type") or ""
        if (combo_type in BOMB_TYPES
                and _bomb_response_closeout_bonus(
                    state, player_id, cards, combo, _remove_cards(hand, cards)
                ) >= BOMB_CLOSEOUT_MIN_VALUE):
            # A usable bomb plus a final whole hand is already a route out.
            # Enemy hand length alone must not reward waiting with that route.
            return 0.0
        uses_special = _cards_use_special_material(play_cards, state["level_rank"])
        material_cost = _response_material_cost(state, player_id, cards, combo)
        fragment_penalty = _group_fragment_penalty(hand, cards, state["level_rank"], combo)
        control_break = _control_group_break_penalty(hand, cards, state["level_rank"])
        shape_loss = max(0.0, -_shape_transition_score(hand, cards, state["level_rank"]))
        clean_takeover = (
            combo_type == current_type
            and combo_type not in BOMB_TYPES
            and not uses_special
            and material_cost <= 3.2
            and fragment_penalty <= 1.2
            and control_break <= 1.0
            and shape_loss <= 1.2
        )
        if clean_takeover:
            # A cheap natural takeover both sheds cards and wins tempo; a long
            # enemy hand alone is not a reason to decline it.
            return 0.0
        natural_structure_takeover = _natural_structure_takeover_profile(
            state,
            player_id,
            cards,
            combo=combo,
        )
        if natural_structure_takeover.get("qualified"):
            # A natural multi-card response is itself efficient shedding. Do
            # not classify it like breaking a pair for one marginal card.
            return 0.0
        if (
            current_type == "single"
            and combo_type == "single"
            and len(play_cards) == 1
            and play_cards[0].get("joker") == "small"
        ):
            natural_alt = _has_natural_same_type_response(state, player_id, combo_type, cards)
            if _small_joker_single_retake_relief(
                state,
                player_id,
                cards,
                combo,
                natural_alt,
            ) >= 6.0:
                # A loose small joker can be the cheapest way to retake the
                # lead when every natural single damages a control group.
                return 0.0
        if _big_joker_single_takeover_bonus(state, player_id, cards, combo) > 0.0:
            # Once our teammate has passed, a big joker is the only natural
            # guaranteed takeover of a level card or small joker. Do not let
            # the generic material-conservation reward make Pass the incumbent.
            return 0.0
        all_special = all_special and uses_special
        all_bombs = all_bombs and combo_type in BOMB_TYPES
        response_costs.append(
            material_cost
            + fragment_penalty * 0.55
            + control_break * 0.65
            + shape_loss * 0.45
            + (5.0 if uses_special else 0.0)
            + (7.0 + _bomb_tier(combo) * 1.5 if combo_type in BOMB_TYPES else 0.0)
        )

    if not response_costs:
        return 0.0
    cheapest_cost = min(response_costs)
    if cheapest_cost < 4.0 and not all_special and not all_bombs:
        return 0.0

    bonus = 1.0
    if leader_left >= 12:
        bonus += 3.0
    elif leader_left >= 9:
        bonus += 2.0
    elif leader_left >= 7:
        bonus += 1.0
    bonus += min(8.0, max(0.0, cheapest_cost - 3.0) * 0.72)
    if all_special:
        bonus += 3.5
    if all_bombs:
        bonus += 5.0
    bonus += _teammate_backstop_confidence(state, player_id, current_combo) * 5.0

    # Near our own finish, tempo is worth more than preserving medium material.
    if len(hand) <= 5:
        bonus *= 0.35
    elif len(hand) <= 7:
        bonus *= 0.7
    return max(0.0, min(16.0, bonus))


def _shared_pass_tactical_components(state: Dict, player_id: str) -> Dict[str, float]:
    """Cheap pass policy shared by anytime ordering and detailed scoring."""
    current_trick = state.get("current_trick")
    if not current_trick:
        return {}

    cache = state.setdefault("_ai_eval_cache", {}).setdefault(
        "shared_pass_tactical_components",
        {},
    )
    teammate = _teammate_of(state, player_id)
    teammate_play = (state.get("trick_plays") or {}).get(teammate) if teammate else None
    if teammate_play == "pass":
        teammate_play_key = ("pass",)
    elif isinstance(teammate_play, list):
        teammate_play_key = tuple(sorted(card.get("id") for card in teammate_play))
    else:
        teammate_play_key = ()
    cache_key = (
        player_id,
        bool(getattr(_CORE_LOCAL, "legacy_heuristics", False)),
        tuple(
            sorted(
                card["id"]
                for card in state["players"].get(player_id, {}).get("hand", [])
            )
        ),
        current_trick.get("player_id"),
        tuple(current_trick.get("cards") or ()),
        teammate_play_key,
        state.get("current_turn"),
        int(state.get("pass_count", 0)),
        _public_history_signature(state),
        tuple(
            (
                pid,
                len(state["players"].get(pid, {}).get("hand", [])),
                bool(state["players"].get(pid, {}).get("finished")),
                state["players"].get(pid, {}).get("finish_rank"),
            )
            for pid in state.get("turn_order", [])
        ),
    )
    cached = cache.get(cache_key)
    if cached is not None:
        return dict(cached)

    leader = current_trick.get("player_id")
    components: Dict[str, float] = {}
    next_closeout_pressure = _next_opponent_closeout_pressure(state, player_id)
    if next_closeout_pressure > 0.001:
        components["pass_next_enemy_closeout"] = -next_closeout_pressure
    if leader == teammate:
        protect = _teammate_protect_bonus(state, player_id)
        if protect > 0.001:
            components["protect_teammate"] = protect
        cache[cache_key] = dict(components)
        return components
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        cache[cache_key] = dict(components)
        return components

    leader_left = (
        len(state["players"].get(leader, {}).get("hand", []))
        if _active_enemy_leader(state, player_id) else 99
    )
    if leader_left <= 2:
        components["pass_short_enemy_prior"] = -12.0
    elif leader_left <= 5:
        components["pass_short_enemy_prior"] = -5.0

    single_pressure = _short_enemy_single_pressure(state, player_id)
    if single_pressure > 0.001:
        components["pass_short_single_control"] = -single_pressure

    joker_concession = _last_defender_level_single_joker_pass_penalty(state, player_id)
    if joker_concession > 0.001:
        components["pass_last_defender_joker"] = -joker_concession

    double_down_pressure = _enemy_double_down_closeout_pressure(state, player_id)
    if double_down_pressure > 0.001:
        immediate_backstop = _immediate_teammate_backstop_confidence(
            state,
            player_id,
            current_trick.get("combo") or {},
        )
        effective_pressure = double_down_pressure * max(0.18, 1.0 - immediate_backstop)
        components["pass_enemy_double_down_threat"] = -effective_pressure

    overcall_penalty = _enemy_overcall_teammate_single_pass_penalty(state, player_id)
    if overcall_penalty > 0.001:
        components["pass_enemy_overcall"] = -overcall_penalty

    strategic_pass = _strategic_enemy_pass_bonus(state, player_id)
    if strategic_pass > 0.001:
        components["strategic_enemy_pass"] = strategic_pass
    stranded_run = _stranded_wild_run_pass_penalty(state, player_id)
    if stranded_run > 0.001:
        components["pass_stranded_wild_run"] = -stranded_run
    teammate_control = _safe_teammate_control_wait_probability(state, player_id)
    if teammate_control > 0.001:
        components["defer_to_teammate_control"] = teammate_control * 7.0
    lane_pressure = _enemy_lane_control_pressure(state, player_id)
    if lane_pressure > 0.001:
        components["pass_enemy_lane_control"] = -lane_pressure
    multi_bomb = _multi_bomb_takeover_profile(state, player_id)
    if multi_bomb:
        components.pop("strategic_enemy_pass", None)
        components["pass_multi_bomb_tempo"] = -multi_bomb["tempo"]
    cache[cache_key] = dict(components)
    return components


def _mcts_fast_path_scores(
    candidates: List[Dict],
    heuristic_values: Dict[Tuple, float],
    top_action: Dict,
    tag: str,
) -> List[Tuple[Dict, float, int, Dict[str, float]]]:
    top_key = _mcts_action_key(top_action)
    ordered = [top_action]
    seen = {top_key}
    ranked_rest = sorted(candidates, key=lambda item: heuristic_values.get(_mcts_action_key(item), -999.0), reverse=True)
    for action in ranked_rest:
        key = _mcts_action_key(action)
        if key in seen:
            continue
        ordered.append(action)
        seen.add(key)

    scored: List[Tuple[Dict, float, int, Dict[str, float]]] = []
    for action in ordered:
        heuristic = heuristic_values.get(_mcts_action_key(action), -999.0)
        stats = {
            "avg": heuristic,
            "adjusted": heuristic,
            "std": 0.0,
            "win_rate": 1.0 if _mcts_action_key(action) == top_key else 0.0,
            "min": heuristic,
            "max": heuristic,
            "heuristic": heuristic,
            "heuristic_norm": 0.0,
            "depth": 0,
            "tree_ply": 0,
            "reply_width": 1,
            "fast_path": 1.0,
        }
        stats[tag] = 1.0 if _mcts_action_key(action) == top_key else 0.0
        scored.append((action, heuristic, 0, stats))
    return scored


def _mcts_obvious_response_scores(
    state: Dict,
    bot_id: str,
    candidates: List[Dict],
    heuristic_values: Dict[Tuple, float],
) -> Optional[List[Tuple[Dict, float, int, Dict[str, float]]]]:
    current_trick = state.get("current_trick")
    if not current_trick or _teammate_lead_context(state, bot_id):
        return None
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single" or current_combo.get("rank_value", 0) >= 58:
        return None

    play_actions = [action for action in candidates if action.get("type") == "play"]
    if not play_actions:
        return None
    ranked_actions = sorted(candidates, key=lambda item: heuristic_values.get(_mcts_action_key(item), -999.0), reverse=True)
    ranked_plays = [action for action in ranked_actions if action.get("type") == "play"]
    cfg = state.get("config", {})
    pass_action = next((action for action in candidates if action.get("type") == "pass"), None)
    pass_heuristic = heuristic_values.get(_mcts_action_key(pass_action), -999.0) if pass_action else -999.0
    clean_candidates = [
        action
        for action in ranked_plays
        if _is_clean_low_single_response(state, bot_id, action.get("card_ids", []) or [])
    ]
    if clean_candidates:
        top_clean = clean_candidates[0]
        clean_margin = cfg.get(
            "bot_mcts_clean_response_margin",
            max(0.9, cfg.get("bot_mcts_obvious_response_margin", 2.25) * 0.5),
        )
        clean_heuristic = heuristic_values.get(_mcts_action_key(top_clean), -999.0)
        if not pass_action or clean_heuristic >= pass_heuristic + clean_margin:
            return _mcts_fast_path_scores(candidates, heuristic_values, top_clean, "clean_single_fast_path")

    top_action = ranked_plays[0] if ranked_plays else None
    if top_action is None or not _is_obvious_low_single_response(state, bot_id, top_action.get("card_ids", []) or []):
        return None

    top_heuristic = heuristic_values.get(_mcts_action_key(top_action), -999.0)
    if pass_action and top_heuristic < pass_heuristic + cfg.get("bot_mcts_obvious_response_margin", 2.25):
        return None
    return _mcts_fast_path_scores(candidates, heuristic_values, top_action, "obvious_response_fast_path")


def _mcts_high_single_joker_scores(
    state: Dict,
    bot_id: str,
    candidates: List[Dict],
    heuristic_values: Dict[Tuple, float],
) -> Optional[List[Tuple[Dict, float, int, Dict[str, float]]]]:
    """Skip rollouts when the tactical big-joker takeover is already decisive."""
    current_combo = (state.get("current_trick") or {}).get("combo") or {}
    if (
        current_combo.get("type") != "single"
        or current_combo.get("rank_value", 0) < HIGH_CONTROL_SINGLE_VALUE_MIN
    ):
        return None

    last_defender_qualified: List[Dict] = []
    qualified: List[Dict] = []
    for action in candidates:
        if action.get("type") != "play":
            continue
        cards = action.get("card_ids") or []
        action_combo = _action_combo(state, bot_id, action)
        if _last_defender_level_single_joker_takeover_bonus(
            state,
            bot_id,
            cards,
            action_combo,
        ) > 0.0:
            last_defender_qualified.append(action)
        if _big_joker_single_takeover_bonus(state, bot_id, cards, action_combo) > 0.0:
            qualified.append(action)
    if last_defender_qualified:
        top_action = min(
            last_defender_qualified,
            key=lambda action: (
                (_action_combo(state, bot_id, action) or {}).get("rank_value", 999),
                -heuristic_values.get(_mcts_action_key(action), -999.0),
            ),
        )
        return _mcts_fast_path_scores(
            candidates,
            heuristic_values,
            top_action,
            "last_defender_joker_fast_path",
        )
    if not qualified:
        return None

    top_action = max(
        qualified,
        key=lambda action: heuristic_values.get(_mcts_action_key(action), -999.0),
    )
    pass_action = next(
        (action for action in candidates if action.get("type") == "pass"),
        None,
    )
    top_score = heuristic_values.get(_mcts_action_key(top_action), -999.0)
    pass_score = (
        heuristic_values.get(_mcts_action_key(pass_action), -999.0)
        if pass_action
        else -999.0
    )
    margin = float(state.get("config", {}).get("bot_mcts_joker_takeover_margin", 4.0))
    if pass_action and top_score < pass_score + margin:
        return None
    return _mcts_fast_path_scores(
        candidates,
        heuristic_values,
        top_action,
        "high_single_joker_fast_path",
    )


def _mcts_natural_structure_takeover_scores(
    state: Dict,
    bot_id: str,
    candidates: List[Dict],
    heuristic_values: Dict[Tuple, float],
) -> Optional[List[Tuple[Dict, float, int, Dict[str, float]]]]:
    """Keep a clearly superior natural shed from being reversed by a tiny rollout sample."""
    qualified: List[Dict] = []
    for action in candidates:
        if action.get("type") != "play":
            continue
        cards = action.get("card_ids") or []
        combo = _action_combo(state, bot_id, action)
        if _natural_structure_takeover_profile(
            state,
            bot_id,
            cards,
            combo=combo,
        ).get("qualified"):
            qualified.append(action)
    if not qualified:
        return None

    top_action = max(
        qualified,
        key=lambda action: heuristic_values.get(_mcts_action_key(action), -999.0),
    )
    pass_action = next(
        (action for action in candidates if action.get("type") == "pass"),
        None,
    )
    top_score = heuristic_values.get(_mcts_action_key(top_action), -999.0)
    pass_score = (
        heuristic_values.get(_mcts_action_key(pass_action), -999.0)
        if pass_action
        else -999.0
    )
    margin = float(
        state.get("config", {}).get("bot_mcts_natural_structure_margin", 1.5)
    )
    if pass_action and top_score < pass_score + margin:
        return None
    return _mcts_fast_path_scores(
        candidates,
        heuristic_values,
        top_action,
        "natural_structure_fast_path",
    )


def _mcts_structured_runout_bomb_scores(
    state: Dict,
    bot_id: str,
    candidates: List[Dict],
    heuristic_values: Dict[Tuple, float],
) -> Optional[List[Tuple[Dict, float, int, Dict[str, float]]]]:
    """Use the best retained bomb when a repeated structure streak is closing out."""
    if not _must_contest_structured_enemy_runout(state, bot_id):
        return None

    bomb_actions = [
        action
        for action in candidates
        if action.get("type") == "play"
        and (_action_combo(state, bot_id, action) or {}).get("type") in BOMB_TYPES
    ]
    if not bomb_actions:
        return None
    top_action = max(
        bomb_actions,
        key=lambda action: (
            _remaining_bomb_cover_tier(
                state,
                bot_id,
                action.get("card_ids") or [],
            ),
            heuristic_values.get(_mcts_action_key(action), -999.0),
        ),
    )
    return _mcts_fast_path_scores(
        candidates,
        heuristic_values,
        top_action,
        "structured_runout_bomb_fast_path",
    )


def _mcts_high_single_bomb_scores(
    state: Dict,
    bot_id: str,
    candidates: List[Dict],
    heuristic_values: Dict[Tuple, float],
) -> Optional[List[Tuple[Dict, float, int, Dict[str, float]]]]:
    current_trick = state.get("current_trick")
    if not current_trick or _teammate_lead_context(state, bot_id):
        return None
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "single" or current_combo.get("rank_value", 0) < 90:
        return None
    if len(candidates) != 2:
        return None

    pass_action = next((action for action in candidates if action.get("type") == "pass"), None)
    play_action = next((action for action in candidates if action.get("type") == "play"), None)
    if not pass_action or not play_action:
        return None

    hand = state["players"][bot_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in play_action.get("card_ids", []) if cid in hand_map]
    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") not in BOMB_TYPES:
        return None

    pass_heuristic = heuristic_values.get(_mcts_action_key(pass_action), -999.0)
    play_heuristic = heuristic_values.get(_mcts_action_key(play_action), -999.0)
    gap = abs(play_heuristic - pass_heuristic)
    if gap < 6.0:
        return None

    ordered = sorted(candidates, key=lambda action: heuristic_values.get(_mcts_action_key(action), -999.0), reverse=True)
    scored: List[Tuple[Dict, float, int, Dict[str, float]]] = []
    top_action = ordered[0]
    for action in ordered:
        heuristic = heuristic_values.get(_mcts_action_key(action), -999.0)
        scored.append(
            (
                action,
                heuristic,
                0,
                {
                    "avg": heuristic,
                    "adjusted": heuristic,
                    "std": 0.0,
                    "win_rate": 1.0 if action == top_action else 0.0,
                    "min": heuristic,
                    "max": heuristic,
                    "heuristic": heuristic,
                    "heuristic_norm": 0.0,
                    "depth": 0,
                    "tree_ply": 0,
                    "reply_width": 1,
                    "fast_path": 1.0,
                    "high_single_bomb_fast_path": 1.0,
                },
            )
        )
    return scored


def _mcts_finalize_scores(
    candidates: List[Dict],
    samples: Dict[Tuple, Dict[str, float]],
    paired_samples: Dict[Tuple, Dict[str, float]],
    reference_key: Tuple,
    heuristic_values: Dict[Tuple, float],
    heuristic_center: float,
    heuristic_scale: float,
    heuristic_weight: float,
    risk_lambda: float,
    effective_depth: int,
    effective_tree_ply: int,
    effective_reply_width: int,
    confidence_z: float,
    blacklist_penalties: Optional[Dict[Tuple, float]] = None,
) -> List[Tuple[Dict, float, int, Dict[str, float]]]:
    scored: List[Tuple[Dict, float, int, Dict[str, float]]] = []
    for action in candidates:
        key = _mcts_action_key(action)
        sample = samples.get(key, {})
        count = int(sample.get("count", 0))
        heuristic = heuristic_values.get(key, 0.0)
        heuristic_norm = (heuristic - heuristic_center) / heuristic_scale
        blacklist_penalty = max(0.0, (blacklist_penalties or {}).get(key, 0.0))
        paired = paired_samples.get(key, {})
        paired_count = int(paired.get("count", 0))
        if paired_count > 0:
            paired_avg = paired.get("total", 0.0) / paired_count
            paired_variance = 0.0
            if paired_count >= 2:
                paired_variance = (
                    paired.get("total_sq", 0.0)
                    - paired_count * paired_avg * paired_avg
                ) / (paired_count - 1)
            paired_std = math.sqrt(max(0.0, paired_variance))
            paired_stderr = paired_std / math.sqrt(paired_count)
            paired_radius = confidence_z * paired_stderr if paired_count >= 2 else 1e9
        else:
            paired_avg = 0.0
            paired_std = 0.0
            paired_stderr = 0.0
            paired_radius = 0.0 if key == reference_key else 1e9
        if count <= 0:
            avg = heuristic
            std = 0.0
            win_rate = 0.0
            min_val = heuristic
            max_val = heuristic
            adjusted = heuristic
        else:
            total = sample.get("total", 0.0)
            total_sq = sample.get("total_sq", 0.0)
            wins = sample.get("wins", 0.0)
            avg = total / count
            variance = (total_sq / count) - avg * avg
            std = math.sqrt(max(0.0, variance))
            win_rate = wins / count
            min_val = sample.get("min", avg)
            max_val = sample.get("max", avg)
            adjusted = avg - risk_lambda * std + heuristic_norm * heuristic_weight
        value_adjusted = adjusted
        blacklist_score_penalty = (
            blacklist_penalty * heuristic_weight / heuristic_scale
            if count > 0 else blacklist_penalty
        )
        adjusted -= blacklist_score_penalty
        stats = {
            "avg": avg,
            "adjusted": adjusted,
            "std": std,
            "win_rate": win_rate,
            "min": min_val,
            "max": max_val,
            "heuristic": heuristic,
            "heuristic_norm": heuristic_norm,
            "paired_delta": paired_avg,
            "paired_std": paired_std,
            "paired_stderr": paired_stderr,
            "paired_lcb": paired_avg - paired_radius,
            "paired_ucb": paired_avg + paired_radius,
            "paired_count": paired_count,
            "paired_reference": 1.0 if key == reference_key else 0.0,
            "depth": effective_depth if count > 0 else 0,
            "tree_ply": effective_tree_ply if count > 0 else 0,
            "reply_width": max(1, effective_reply_width) if count > 0 else 1,
        }
        if blacklist_penalties is not None:
            stats.update(
                heuristic=heuristic - blacklist_penalty,
                heuristic_value=heuristic,
                blacklist_penalty=blacklist_penalty,
                blacklist_score_penalty=blacklist_score_penalty,
                value_adjusted=value_adjusted,
            )
        scored.append((action, adjusted, count, stats))
    scored.sort(key=lambda item: item[1], reverse=True)
    return scored


def _mcts_score_actions(
    state: Dict,
    bot_id: str,
    sims: int,
    depth: int,
    width: int,
    tree_ply: int,
    reply_width: int,
    risk_lambda: float,
    deadline: Optional[float] = None,
    progress_callback: Optional[Callable[[str, float, Optional[str]], None]] = None,
    progress_start: float = 0.0,
    progress_end: float = 1.0,
) -> List[Tuple[Dict, float, int, Dict[str, float]]]:
    root_candidate_count = 0
    completed_rounds = 0
    cost_estimate: Dict = {}

    def store_status(
        stop_reason: str,
        attempted: int = 0,
        target: int = 0,
        deadline_limited: bool = False,
        fallback_to_reference: bool = False,
    ) -> None:
        state.setdefault("_ai_eval_cache", {})["mcts_anytime"] = {
            "attempted": attempted,
            "target": target,
            "stop_reason": stop_reason,
            "deadline_limited": deadline_limited,
            "fallback_to_reference": fallback_to_reference,
            "candidates": root_candidate_count,
            "completed_rounds": completed_rounds,
            "cost_estimate": dict(cost_estimate),
        }

    legal = GuandanGame.get_legal_actions(state, bot_id)
    if "play" not in legal:
        store_status("unavailable")
        return []
    heuristic_depth = max(
        1,
        int(state.get("config", {}).get("bot_search_depth", depth)),
    )
    cached_finalists = (
        _get_cached_heuristic_scored_candidates(state, bot_id, heuristic_depth) or []
    )
    cached_actions = _actions_from_cached_heuristic_scores(cached_finalists)
    expanded_width = max(width + 4, width * 2)
    expanded_actions = _CORE._candidate_actions(state, bot_id, expanded_width)
    expanded_actions = _CORE._filter_overbomb_actions(state, bot_id, expanded_actions)
    candidates = _merge_action_candidates(cached_actions, expanded_actions)
    candidates = _mcts_root_candidate_subset(state, bot_id, candidates, width)
    root_candidate_count = len(candidates)
    if not candidates:
        store_status("no_candidates")
        return []
    _report_progress_scaled(
        progress_callback,
        "mcts",
        progress_start,
        progress_end,
        0.08,
        f"Preparing MCTS with {len(candidates)} candidates",
    )

    heuristic_weight = 3.8 if state.get("current_trick") and len(candidates) <= 2 else 2.2
    separate_blacklist = _blacklist_separate_value(state)
    cached_heuristic_values = {
        _mcts_action_key(
            {"type": "pass"}
            if cards is None
            else {"type": "play", "card_ids": cards}
        ): score
        for cards, score, _components in cached_finalists
    }
    cached_components = {
        _mcts_action_key(
            {"type": "pass"} if cards is None else {"type": "play", "card_ids": cards}
        ): components
        for cards, _score, components in cached_finalists
    }
    heuristic_values: Dict[Tuple, float] = {}
    value_heuristics: Dict[Tuple, float] = {}
    blacklist_penalties: Dict[Tuple, float] = {}
    for action in candidates:
        key = _mcts_action_key(action)
        cards = action.get("card_ids") or []
        use_quick_score = False
        if key in cached_heuristic_values:
            # The preceding heuristic stage already paid for this finalist.
            # Reuse the value so the small MCTS budget is spent on rollouts.
            heuristic_values[key] = cached_heuristic_values[key]
        elif deadline is not None and cached_finalists:
            # Unscored root alternatives only need an ordering prior. A full
            # decomposition here can consume the entire MCTS window before its
            # first determinization.
            heuristic_values[key] = _quick_candidate_score(
                state,
                bot_id,
                cards if action.get("type") == "play" else None,
            )
            use_quick_score = True
        elif (
            action.get("type") == "play"
            and _overbomb_soft_pruning_penalty(state, bot_id, cards) > 0.0
        ):
            # Deferred bombs stay searchable, but they should not consume the
            # root's detailed-scoring budget before ordinary responses finish.
            heuristic_values[key] = _quick_candidate_score(state, bot_id, cards)
            use_quick_score = True
        else:
            heuristic_values[key] = _CORE._mcts_root_heuristic_value(state, bot_id, action, depth)
        if separate_blacklist:
            components = cached_components.get(key)
            if (components is not None and "anytime_quick_score" not in components
                    and not components.get("anytime_partial")):
                value_heuristics[key] = heuristic_values[key] + _blacklist_component_penalty(components)
                # Expanding the root reservoir can publish additional policy
                # penalties after finalists were read. Their value is reusable,
                # but the local decision snapshot must use the current panel.
                penalty = sum(_candidate_blacklist_penalties(
                    state, bot_id, cards,
                    relay_bonus=components.get("clean_single_relay", 0.0),
                ).values())
                heuristic_values[key] = value_heuristics[key] - penalty
            else:
                # Pass and closeout floors have nested score dependencies, so
                # recompute in value mode instead of removing top-level terms.
                if components is not None and "anytime_quick_score" in components:
                    heuristic_values[key] = _quick_candidate_score(
                        state, bot_id, cards if action.get("type") == "play" else None,
                    )
                with _blacklist_value_scoring():
                    if use_quick_score or (components is not None and "anytime_quick_score" in components):
                        value_heuristics[key] = _quick_candidate_score(
                            state, bot_id, cards if action.get("type") == "play" else None,
                        )
                    else:
                        value_heuristics[key] = _CORE._mcts_root_heuristic_value(
                            state, bot_id, action, depth,
                        )
                penalty = max(0.0, value_heuristics[key] - heuristic_values[key])
            blacklist_penalties[key] = penalty
    scoring_heuristics = value_heuristics if separate_blacklist else heuristic_values
    effective_sims, effective_depth, effective_tree_ply, effective_reply_width = _CORE._mcts_budget(
        state,
        sims,
        depth,
        tree_ply,
        reply_width,
        len(candidates),
        candidates=candidates,
        heuristic_values=scoring_heuristics,
    )
    heuristic_center = sum(scoring_heuristics.values()) / len(scoring_heuristics)
    heuristic_scale = max(1.0, max(abs(value - heuristic_center) for value in scoring_heuristics.values()))
    has_blacklist_penalties = separate_blacklist and any(value > 1e-9 for value in blacklist_penalties.values())

    if len(candidates) == 1:
        only = candidates[0]
        heuristic = heuristic_values[_mcts_action_key(only)]
        _report_progress_scaled(progress_callback, "mcts", progress_start, progress_end, 1.0, "Single forced candidate")
        store_status("single_candidate")
        single_scores = [
            (
                only,
                heuristic,
                0,
                {
                    "avg": heuristic,
                    "adjusted": heuristic,
                    "std": 0.0,
                    "win_rate": 1.0,
                    "min": heuristic,
                    "max": heuristic,
                    "heuristic": heuristic,
                    "heuristic_norm": 0.0,
                    "depth": 0,
                    "tree_ply": 0,
                    "reply_width": 1,
                },
            )
        ]
        if separate_blacklist:
            only_key = _mcts_action_key(only)
            single_scores[0][3].update(
                heuristic_value=value_heuristics[only_key],
                blacklist_penalty=blacklist_penalties[only_key],
                blacklist_score_penalty=blacklist_penalties[only_key],
                value_adjusted=value_heuristics[only_key],
            )
        return single_scores

    structured_runout_scores = None if has_blacklist_penalties else _mcts_structured_runout_bomb_scores(
        state,
        bot_id,
        candidates,
        heuristic_values,
    )
    if structured_runout_scores:
        _report_progress_scaled(
            progress_callback,
            "mcts",
            progress_start,
            progress_end,
            1.0,
            "Fast-path structured runout block",
        )
        store_status("fast_path")
        return structured_runout_scores

    obvious_scores = (None if has_blacklist_penalties else
                      _CORE._mcts_obvious_response_scores(state, bot_id, candidates, heuristic_values))
    if obvious_scores:
        _report_progress_scaled(progress_callback, "mcts", progress_start, progress_end, 1.0, "Fast-path obvious response")
        store_status("fast_path")
        return obvious_scores
    natural_structure_scores = None if has_blacklist_penalties else _mcts_natural_structure_takeover_scores(
        state,
        bot_id,
        candidates,
        heuristic_values,
    )
    if natural_structure_scores:
        _report_progress_scaled(
            progress_callback,
            "mcts",
            progress_start,
            progress_end,
            1.0,
            "Fast-path natural structure takeover",
        )
        store_status("fast_path")
        return natural_structure_scores
    high_single_joker_scores = None if has_blacklist_penalties else _mcts_high_single_joker_scores(
        state,
        bot_id,
        candidates,
        heuristic_values,
    )
    if high_single_joker_scores:
        _report_progress_scaled(
            progress_callback,
            "mcts",
            progress_start,
            progress_end,
            1.0,
            "Fast-path high-single takeover",
        )
        store_status("fast_path")
        return high_single_joker_scores
    high_single_bomb_scores = (None if has_blacklist_penalties else
                              _CORE._mcts_high_single_bomb_scores(state, bot_id, candidates, heuristic_values))
    if high_single_bomb_scores:
        _report_progress_scaled(progress_callback, "mcts", progress_start, progress_end, 1.0, "Fast-path bomb decision")
        store_status("fast_path")
        return high_single_bomb_scores

    if deadline is not None:
        remaining_ms = max(0.0, (deadline - time.perf_counter()) * 1000.0)
        short_budget_threshold_ms = max(
            25.0,
            float(
                state.get("config", {}).get(
                    "bot_mcts_short_budget_threshold_ms",
                    350,
                )
            ),
        )
        if 0.0 < remaining_ms <= short_budget_threshold_ms:
            effective_depth = min(
                effective_depth,
                max(
                    0,
                    int(state.get("config", {}).get("bot_mcts_short_budget_depth", 1)),
                ),
            )
            effective_tree_ply = min(
                effective_tree_ply,
                max(
                    0,
                    int(
                        state.get("config", {}).get(
                            "bot_mcts_short_budget_tree_ply",
                            0,
                        )
                    ),
                ),
            )
            effective_reply_width = min(
                effective_reply_width,
                max(
                    1,
                    int(
                        state.get("config", {}).get(
                            "bot_mcts_short_budget_reply_width",
                            1,
                        )
                    ),
                ),
            )

    current_combo = (state.get("current_trick") or {}).get("combo") or {}
    has_pass = any(action.get("type") == "pass" for action in candidates)
    has_bomb_response = False
    for action in candidates:
        if action.get("type") != "play":
            continue
        hand = state["players"][bot_id]["hand"]
        hand_map = _map_hand_by_id(hand)
        play_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
        combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
        if combo and combo.get("type") in BOMB_TYPES:
            has_bomb_response = True
            break
    if (
        len(candidates) == 2
        and has_pass
        and has_bomb_response
        and current_combo.get("type") == "single"
        and current_combo.get("rank_value", 0) >= 70
    ):
        effective_sims = max(effective_sims, 14)
        heuristic_weight = max(heuristic_weight, 7.0 if current_combo.get("rank_value", 0) >= 90 else 5.0)

    rng = random.Random()
    sims_per = max(1, effective_sims // max(1, len(candidates)))
    effective_depth = max(0, effective_depth)
    effective_tree_ply = max(0, min(effective_tree_ply, effective_depth))
    cfg = state.get("config", {})
    reference_action = max(
        candidates,
        key=lambda action: heuristic_values.get(_mcts_action_key(action), -999.0),
    )
    reference_key = _mcts_action_key(reference_action)
    confidence_z = max(0.0, float(cfg.get("bot_mcts_confidence_z", 1.64)))
    confidence_min_pairs = max(2, int(cfg.get("bot_mcts_confidence_min_pairs", 3)))
    min_rounds = max(1, int(cfg.get("bot_mcts_early_stop_min_rounds", 4)))
    stable_rounds_needed = max(1, int(cfg.get("bot_mcts_early_stop_stable_rounds", 2)))
    early_stop_gap = float(cfg.get("bot_mcts_early_stop_gap", 7.5))
    halving_min_rounds = max(
        2, int(cfg.get("bot_mcts_successive_halving_min_rounds", min_rounds))
    )
    total_visits_target = max(1, sims_per * len(candidates))
    attempted_visits = 0
    report_stride = max(1, total_visits_target // 24)
    # Reuse this small panel at every depth. A deeper result only replaces the
    # checkpoint after ALL root actions have finished on the SAME worlds.
    panel_size = min(sims_per, confidence_min_pairs)
    # With a timed search, reserve the configured visits for the target depth.
    # Previously iterative-deepening checkpoints consumed that entire budget:
    # 96 visits / (6 actions * 3 worlds) stopped at depth four even when several
    # seconds remained and depth eight was requested. Pay for those complete
    # checkpoints separately, retaining a finite visit cap as well as deadline.
    checkpoint_visits = 0
    if deadline is not None and cfg.get("bot_search_use_remaining_budget", True):
        checkpoint_visits = effective_depth * panel_size * len(candidates)
        total_visits_target += checkpoint_visits
        report_stride = max(1, total_visits_target // 24)
    cost_guard = deadline is not None and bool(cfg.get("bot_mcts_cost_guard", True))
    minimum_depth = min(1, effective_depth)
    determinize_seconds = 0.0
    root_seconds: List[float] = []
    particles: List[Dict] = []
    published_scored: List[Tuple[Dict, float, int, Dict[str, float]]] = []
    published_active_keys = {_mcts_action_key(action) for action in candidates}
    completed_depth: Optional[int] = None
    interrupted_depth: Optional[int] = None
    stop_reason = "completed"
    deadline_limited = False

    def empty_samples() -> Tuple[Dict, Dict]:
        samples = {
            _mcts_action_key(action): {
                "count": 0, "total": 0.0, "total_sq": 0.0,
                "wins": 0.0, "min": None, "max": None,
            }
            for action in candidates
        }
        paired = {
            _mcts_action_key(action): {"count": 0, "total": 0.0, "total_sq": 0.0}
            for action in candidates
        }
        return samples, paired

    def paired_bounds(item: Tuple[Dict, float, int, Dict[str, float]]) -> Tuple[float, float, float]:
        stats = item[3]
        prior = stats.get("heuristic_norm", 0.0) * heuristic_weight
        # In separated mode this prior contains value only. A blacklist
        # deduction must not manufacture search confidence or eliminate roots.
        center = stats.get("paired_delta", 0.0) + prior - risk_lambda * stats.get("std", 0.0)
        radius = max(0.0, stats.get("paired_ucb", 0.0) - stats.get("paired_delta", 0.0))
        # Standard deviation is estimated too. Keep an extra empirical risk
        # margin from paired variation; common world noise still cancels. This
        # is a conservative search heuristic, not a calibrated risk-utility CI.
        radius += abs(risk_lambda) * stats.get("paired_std", 0.0)
        return center, center - radius, center + radius

    for search_depth in range(effective_depth + 1):
        # Never mix shallow estimates into a deeper layer's sample statistics.
        samples, paired_samples = empty_samples()
        active_candidates = list(candidates)
        round_idx = 0
        stable_rounds = 0
        previous_top_key = None
        next_halving_round = halving_min_rounds
        round_tree_ply = min(effective_tree_ply, search_depth)
        round_rollout_depth = search_depth - round_tree_ply
        final_depth = search_depth == effective_depth

        # Intermediate layers use the fixed panel. Only at the target depth do
        # we spend spare visits on additional worlds and successive halving.
        while final_depth or round_idx < panel_size:
            if _deadline_expired(deadline):
                stop_reason = "deadline"
                deadline_limited = True
                interrupted_depth = search_depth
                break
            if total_visits_target - attempted_visits < len(active_candidates):
                stop_reason = "visit_budget"
                interrupted_depth = search_depth
                break

            if round_idx < len(particles):
                particle = particles[round_idx]
            else:
                probe_start = time.perf_counter()
                particle_deadline = deadline
                if cost_guard and not particles:
                    # Bound the pilot itself. A single history-weighted world
                    # must not spend the entire search budget before costing it.
                    fraction = max(0.01, min(0.5, float(
                        cfg.get("bot_mcts_cost_probe_fraction", 0.15)
                    )))
                    particle_deadline = probe_start + max(0.0, deadline - probe_start) * fraction
                previous_sampling_budget = getattr(_CORE_LOCAL, "determinize_sampling_budget", None)
                had_probe_deadline = hasattr(_CORE_LOCAL, "deadline")
                previous_probe_deadline = getattr(_CORE_LOCAL, "deadline", None)
                if cost_guard and not particles:
                    # The pilot timeout only limits measurement. Keep the same
                    # posterior proposal count/history model as the real budget.
                    _CORE_LOCAL.determinize_sampling_budget = max(0.0, deadline - probe_start)
                    # The core adapter receives its deadline positionally here;
                    # bind it explicitly so nested history/decomposition work
                    # obeys the pilot limit too, not just the proposal loop.
                    _CORE_LOCAL.deadline = _current_deadline(particle_deadline)
                try:
                    particle = _CORE._determinize_state(state, bot_id, rng, particle_deadline)
                finally:
                    if previous_sampling_budget is None:
                        if hasattr(_CORE_LOCAL, "determinize_sampling_budget"):
                            delattr(_CORE_LOCAL, "determinize_sampling_budget")
                    else:
                        _CORE_LOCAL.determinize_sampling_budget = previous_sampling_budget
                    if had_probe_deadline:
                        _CORE_LOCAL.deadline = previous_probe_deadline
                    elif hasattr(_CORE_LOCAL, "deadline"):
                        delattr(_CORE_LOCAL, "deadline")
                probe_end = time.perf_counter()
                determinize_seconds = max(determinize_seconds, probe_end - probe_start)
                if cost_guard and not particles:
                    remaining_seconds = max(0.0, deadline - probe_end)
                    # Three paired worlds are required before a sampled result
                    # can replace the reference. This is a measured lower bound,
                    # before paying for any reply-tree or leaf evaluations.
                    projected = determinize_seconds * max(0, panel_size - 1)
                    cost_estimate.update(
                        determinize_probe_ms=round(determinize_seconds * 1000.0, 3),
                        probe_budget_ms=round((particle_deadline - probe_start) * 1000.0, 3),
                        probe_complete=probe_end < particle_deadline,
                        minimum_remaining_ms=round(projected * 1000.0, 3),
                        remaining_ms=round(remaining_seconds * 1000.0, 3),
                        minimum_depth=minimum_depth,
                        required_worlds=panel_size,
                    )
                    if probe_end >= particle_deadline or projected > remaining_seconds:
                        # A deadline-truncated pilot is not a completed posterior
                        # sample. Discard it and retain the heuristic decision.
                        stop_reason = "cost_guard"
                        cost_estimate["reason"] = ("probe_deadline" if probe_end >= particle_deadline
                                                   else "insufficient_world_budget")
                        deadline_limited = True
                        interrupted_depth = search_depth
                        break
                if round_idx < panel_size:
                    particles.append(particle)
            round_values: Dict[Tuple, float] = {}
            try:
                for action in active_candidates:
                    # Explicit checks also cover callers/mocks without a bound
                    # thread-local deadline, and work that crosses the deadline.
                    if _deadline_expired(deadline):
                        raise _MctsSearchInterrupted
                    attempted_visits += 1
                    key = _mcts_action_key(action)
                    det = _clone_search_state(particle)
                    _, err = GuandanGame.apply_action(det, bot_id, action)
                    if err:
                        stop_reason = "invalid_candidate"
                        interrupted_depth = search_depth
                        break
                    evaluation_started = time.perf_counter()
                    value = _CORE._mcts_reply_tree_value(
                        det, bot_id, round_tree_ply,
                        max(1, effective_reply_width), round_rollout_depth,
                    )
                    if _deadline_expired(deadline):
                        raise _MctsSearchInterrupted
                    if search_depth == 0:
                        root_seconds.append(time.perf_counter() - evaluation_started)
                    round_values[key] = value
                    if attempted_visits % report_stride == 0:
                        _report_progress_scaled(
                            progress_callback, "mcts", progress_start, progress_end,
                            min(0.96, 0.14 + 0.8 * attempted_visits / total_visits_target),
                            f"MCTS depth {search_depth}: {attempted_visits}/{total_visits_target}",
                        )
            except _MctsSearchInterrupted:
                stop_reason = "deadline"
                deadline_limited = True
                interrupted_depth = search_depth
                break
            if stop_reason == "invalid_candidate":
                break

            # Commit only complete, paired root comparisons (including pass).
            reference_value = round_values[reference_key]
            for key, value in round_values.items():
                sample = samples[key]
                sample["count"] += 1
                sample["total"] += value
                sample["total_sq"] += value * value
                sample["wins"] += float(value > 0)
                sample["min"] = value if sample["min"] is None else min(sample["min"], value)
                sample["max"] = value if sample["max"] is None else max(sample["max"], value)
                delta = value - reference_value
                paired = paired_samples[key]
                paired["count"] += 1
                paired["total"] += delta
                paired["total_sq"] += delta * delta
            round_idx += 1

            # At depth zero a complete world is already a useful fallback.
            # Deeper layers must finish the entire panel before publication.
            if search_depth > 0 and round_idx < panel_size:
                continue
            final_scored = _mcts_finalize_scores(
                candidates, samples, paired_samples, reference_key,
                scoring_heuristics, heuristic_center, heuristic_scale, heuristic_weight,
                risk_lambda, search_depth, round_tree_ply, effective_reply_width, confidence_z,
                blacklist_penalties=blacklist_penalties if separate_blacklist else None,
            )
            active_keys = {_mcts_action_key(action) for action in active_candidates}
            published_scored = final_scored
            published_active_keys = active_keys
            completed_depth = search_depth
            completed_rounds = round_idx

            if cost_guard and search_depth == 0 and root_seconds:
                # Use the slowest measured root leaf, not an assumed simulations
                # per second constant. Even one reply per root needs another
                # complete paired panel; deeper trees can only cost more.
                pending_worlds = max(0, panel_size - len(particles))
                pending_roots = (panel_size - round_idx + minimum_depth * panel_size) * len(candidates)
                projected = (pending_worlds * determinize_seconds
                             + max(0, pending_roots) * max(root_seconds))
                remaining_seconds = max(0.0, deadline - time.perf_counter())
                cost_estimate.update(
                    root_leaf_ms=round(max(root_seconds) * 1000.0, 3),
                    minimum_remaining_ms=round(projected * 1000.0, 3),
                    remaining_ms=round(remaining_seconds * 1000.0, 3),
                )
                if projected > remaining_seconds:
                    stop_reason = "cost_guard"
                    cost_estimate["reason"] = "insufficient_reply_budget"
                    deadline_limited = True
                    interrupted_depth = search_depth
                    break

            # A shallow ranking must not permanently remove an action that
            # could become best after an opponent's reply is examined.
            if not final_depth or round_idx < min_rounds:
                continue
            active_scored = [
                item for item in final_scored if _mcts_action_key(item[0]) in active_keys
            ]
            if len(active_scored) < 2:
                continue
            confidence_ranked = sorted(
                active_scored, key=lambda item: paired_bounds(item)[0], reverse=True
            )
            top_key = _mcts_action_key(confidence_ranked[0][0])
            _center, top_lcb, _ucb = paired_bounds(confidence_ranked[0])
            runner_ucb = max(paired_bounds(item)[2] for item in confidence_ranked[1:])
            if has_blacklist_penalties:
                # Penalties can only make this stopping test more demanding.
                # Value evidence must cover a leader's additional deduction;
                # deductions on rivals never count as evidence for stopping.
                top_penalty = confidence_ranked[0][3]["blacklist_score_penalty"]
                runner_ucb = max(
                    paired_bounds(item)[2] + max(
                        0.0, top_penalty - item[3]["blacklist_score_penalty"],
                    )
                    for item in confidence_ranked[1:]
                )
            enough_pairs = all(
                item[3].get("paired_count", 0) >= confidence_min_pairs
                for item in confidence_ranked
                if _mcts_action_key(item[0]) != reference_key
            )
            if enough_pairs and top_lcb - runner_ucb >= early_stop_gap:
                stable_rounds = stable_rounds + 1 if top_key == previous_top_key else 1
                previous_top_key = top_key
                if stable_rounds >= stable_rounds_needed:
                    stop_reason = "confidence"
                    break
            else:
                previous_top_key = top_key
                stable_rounds = 0

            # Value-only bounds cannot safely prune a lower-value root whose
            # smaller policy deduction could still make it the net winner.
            if (
                len(active_candidates) > 2
                and not has_blacklist_penalties
                and round_idx >= next_halving_round
                and attempted_visits < total_visits_target
            ):
                if enough_pairs:
                    viable = [
                        item for item in confidence_ranked if paired_bounds(item)[2] >= top_lcb
                    ]
                    if len(viable) < len(active_candidates):
                        survivor_keys = {_mcts_action_key(item[0]) for item in viable}
                        survivor_keys.add(reference_key)
                        keep_count = max(2, math.ceil(len(active_candidates) / 2))
                        for item in confidence_ranked:
                            if len(survivor_keys) >= keep_count:
                                break
                            survivor_keys.add(_mcts_action_key(item[0]))
                        active_candidates = [
                            item[0] for item in confidence_ranked
                            if _mcts_action_key(item[0]) in survivor_keys
                        ]
                        published_active_keys = survivor_keys
                next_halving_round += halving_min_rounds

        if stop_reason != "completed":
            break

    if not published_scored:
        samples, paired_samples = empty_samples()
        published_scored = _mcts_finalize_scores(
            candidates, samples, paired_samples, reference_key,
            scoring_heuristics, heuristic_center, heuristic_scale, heuristic_weight,
            risk_lambda, 0, 0, effective_reply_width, confidence_z,
            blacklist_penalties=blacklist_penalties if separate_blacklist else None,
        )
    confidence_ready = stop_reason != "cost_guard" and completed_depth is not None and all(
        item[3].get("paired_count", 0) >= confidence_min_pairs
        for item in published_scored
        if _mcts_action_key(item[0]) in published_active_keys
        and _mcts_action_key(item[0]) != reference_key
    )
    if confidence_ready:
        published_scored.sort(
            key=lambda item: (_mcts_action_key(item[0]) in published_active_keys, item[1]),
            reverse=True,
        )
    else:
        # Completion at one depth is not evidence from multiple hidden worlds.
        # Preserve the existing minimum-pairs guard even for a complete layer.
        published_scored.sort(
            key=lambda item: (
                _mcts_action_key(item[0]) == reference_key,
                _mcts_action_key(item[0]) in published_active_keys,
                item[1],
            ),
            reverse=True,
        )
    store_status(
        stop_reason, attempted_visits, total_visits_target,
        deadline_limited, not confidence_ready,
    )
    state["_ai_eval_cache"]["mcts_anytime"].update({
        "completed_depth": completed_depth,
        "target_depth": effective_depth,
        "interrupted_depth": interrupted_depth,
        "checkpoint_visits": checkpoint_visits,
    })
    _report_progress_scaled(progress_callback, "mcts", progress_start, progress_end, 1.0, "MCTS finalized")
    return published_scored


def _mcts_pick_action(
    state: Dict,
    bot_id: str,
    sims: int,
    depth: int,
    width: int,
    tree_ply: int,
    reply_width: int,
    risk_lambda: float,
    deadline: Optional[float] = None,
    progress_callback: Optional[Callable[[str, float, Optional[str]], None]] = None,
    progress_start: float = 0.0,
    progress_end: float = 1.0,
) -> Tuple[Optional[Dict], List[Tuple[Dict, float, int, Dict[str, float]]]]:
    scored = _CORE._mcts_score_actions(
        state,
        bot_id,
        sims,
        depth,
        width,
        tree_ply,
        reply_width,
        risk_lambda,
        deadline=deadline,
        progress_callback=progress_callback,
        progress_start=progress_start,
        progress_end=progress_end,
    )
    if not scored:
        return None, []
    return scored[0][0], scored


def _minimax_value(
    state: Dict,
    bot_id: str,
    depth: int,
    alpha: float,
    beta: float,
    width: int,
    deadline: Optional[float] = None,
    extension_plies: int = 2,
) -> float:
    if deadline is not None and time.perf_counter() >= deadline:
        return _evaluate_state_for_bot(state, bot_id)
    if (
        state.get("game_over")
        or state.get("phase") != "playing"
        or _settled_round_value(state, bot_id) is not None
    ):
        return _evaluate_state_for_bot(state, bot_id)
    actor = _next_actor(state)
    if actor is None:
        return _evaluate_state_for_bot(state, bot_id)
    if state.get("current_trick") and not _list_hint_options(state, actor):
        if deadline is not None and time.perf_counter() >= deadline:
            return _evaluate_state_for_bot(state, bot_id)
        # Only truly forced passes are free. A voluntary pass still spends a
        # ply. Advancing the real rules handler also handles finished leaders
        # and teammate inheritance without inventing a control transition.
        nxt = _clone_search_state(state)
        _, err = GuandanGame.apply_action(nxt, actor, {"type": "pass"})
        if err is None:
            return _minimax_value(nxt, bot_id, depth, alpha, beta, width,
                                  deadline=deadline, extension_plies=extension_plies)
    if depth <= 0:
        if (extension_plies > 0 and not state.get("current_trick")
                and len(state["players"][actor]["hand"]) <= 6):
            # See the short hand's next lead before assigning a static value
            # to newly won control. Bound this independently of ordinary depth.
            depth = 1
            extension_plies -= 1
        else:
            return _evaluate_state_for_bot(state, bot_id)
    actions = _CORE._candidate_actions(state, actor, width)
    if deadline is not None and time.perf_counter() >= deadline:
        return _evaluate_state_for_bot(state, bot_id)
    if not actions:
        return _evaluate_state_for_bot(state, bot_id)
    maximize = _team_of(state, actor) == _team_of(state, bot_id)
    if maximize:
        value = -1e9
        evaluated_child = False
        for action in actions:
            if deadline is not None and time.perf_counter() >= deadline:
                break
            nxt = _clone_search_state(state)
            _, err = GuandanGame.apply_action(nxt, actor, action)
            if err:
                continue
            evaluated_child = True
            value = max(value, _minimax_value(nxt, bot_id, depth - 1, alpha, beta, width,
                                             deadline=deadline, extension_plies=extension_plies))
            alpha = max(alpha, value)
            if beta <= alpha:
                break
        return value if evaluated_child else _evaluate_state_for_bot(state, bot_id)
    value = 1e9
    evaluated_child = False
    for action in actions:
        if deadline is not None and time.perf_counter() >= deadline:
            break
        nxt = _clone_search_state(state)
        _, err = GuandanGame.apply_action(nxt, actor, action)
        if err:
            continue
        evaluated_child = True
        value = min(value, _minimax_value(nxt, bot_id, depth - 1, alpha, beta, width,
                                         deadline=deadline, extension_plies=extension_plies))
        beta = min(beta, value)
        if beta <= alpha:
            break
    return value if evaluated_child else _evaluate_state_for_bot(state, bot_id)


def _minimax_root_lead_single_penalty(state: Dict, bot_id: str, action: Dict) -> float:
    if state.get("current_trick") or action.get("type") != "play":
        return 0.0

    hand = state["players"].get(bot_id, {}).get("hand", [])
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") != "single":
        return 0.0

    next_pid = _next_active_after(state, bot_id)
    if not next_pid or _team_of(state, next_pid) == _team_of(state, bot_id):
        return 0.0

    next_hand = state["players"].get(next_pid, {}).get("hand", [])
    if len(next_hand) != 1:
        return 0.0

    chosen_value = combo.get("rank_value", 0)
    distribution = _target_single_value_distribution(state, bot_id, next_pid)
    if not distribution:
        return 0.0

    best_single = max((_single_order_value(card, state["level_rank"]) for card in hand), default=chosen_value)
    penalty = 4.0
    for next_value, probability in distribution:
        if next_value > chosen_value:
            penalty += probability * min(14.0, 3.2 + (next_value - chosen_value) * 0.6)
        else:
            penalty -= probability * min(1.2, max(0.0, chosen_value - next_value) * 0.06)
    if chosen_value < PREMIUM_SINGLE_VALUE_MIN:
        penalty += min(6.0, (PREMIUM_SINGLE_VALUE_MIN - chosen_value) * 0.16)
    if best_single > chosen_value:
        penalty += min(8.0, (best_single - chosen_value) * 1.4)
    if len(hand) <= 7 and chosen_value < PREMIUM_SINGLE_VALUE_MIN:
        grouped_options = 0
        for option in _list_hint_options(state, bot_id):
            if len(option) <= 1:
                continue
            play_cards = [hand_map[cid] for cid in option if cid in hand_map]
            alt_combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
            if not alt_combo or alt_combo.get("type") in BOMB_TYPES:
                continue
            grouped_options += 1
        if grouped_options > 0:
            penalty += 10.0 + min(8.0, grouped_options * 2.0)
        remaining = _remove_cards(hand, action.get("card_ids", []))
        rem_summary = _hand_decomposition_summary(remaining, state["level_rank"]) if remaining else _empty_hand_decomposition_summary()
        if rem_summary.get("group_turns", 0.0) > 0.0:
            penalty += min(10.0, 4.0 + rem_summary.get("group_turns", 0.0) * 2.6)
    return max(0.0, penalty)


def _minimax_clean_grouped_lead(state: Dict, bot_id: str, action: Optional[Dict]) -> bool:
    if state.get("current_trick") or not action or action.get("type") != "play":
        return False
    hand = state["players"].get(bot_id, {}).get("hand", [])
    hand_map = _map_hand_by_id(hand)
    card_ids = action.get("card_ids", [])
    play_cards = [hand_map[cid] for cid in card_ids if cid in hand_map]
    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
    if not combo or combo.get("type") == "single" or combo.get("type") in BOMB_TYPES:
        return False
    return (
        _group_fragment_penalty(hand, card_ids, state["level_rank"], combo) <= 0.75
        and _control_group_break_penalty(hand, card_ids, state["level_rank"]) <= 0.75
    )


def _public_endgame_closeout_action(
    state: Dict,
    bot_id: str,
    actions: List[Dict],
) -> Optional[Tuple[Dict, float, float]]:
    """Pick the safest public-information lead that regains a one-combo finish."""
    if state.get("current_trick"):
        return None
    hand = state["players"].get(bot_id, {}).get("hand", [])
    if not 2 <= len(hand) <= 6:
        return None
    if _can_play_all(hand, state["level_rank"], state.get("config", {}), None):
        # A guaranteed finish now dominates every route requiring another lead.
        return None

    opponents = [
        pid
        for pid in state.get("turn_order", [])
        if pid != bot_id
        and not state["players"][pid].get("finished")
        and _team_of(state, pid) != _team_of(state, bot_id)
    ]
    if not opponents:
        return None
    # This override is intentionally narrow: it is for the point where an
    # opponent can go out immediately and winning the current trick lets us
    # shed the entire residual hand on the next lead.
    if min(len(state["players"][pid].get("hand", [])) for pid in opponents) > 3:
        return None

    unknown_total, rank_counts, wild_count, joker_counts = _lead_unknown_pool_profile(
        state,
        bot_id,
    )
    if unknown_total <= 0:
        return None

    level_rank = state["level_rank"]
    config = state.get("config", {})
    hand_map = _map_hand_by_id(hand)
    routes: Dict[Tuple, Tuple[Dict, float, float]] = {}
    for action in actions:
        if action.get("type") != "play":
            continue
        card_ids = action.get("card_ids") or []
        play_cards = [hand_map[cid] for cid in card_ids if cid in hand_map]
        combo = _evaluate_combo(play_cards, level_rank, config)
        if not combo:
            continue
        remaining = _remove_cards(hand, card_ids)
        if not remaining or not _can_play_all(remaining, level_rank, config, None):
            continue
        remaining_combo = _evaluate_combo(remaining, level_rank, config)
        if not remaining_combo:
            continue

        reply_probabilities: List[float] = []
        for opponent_id in opponents:
            if combo.get("type") in BOMB_TYPES:
                reply_probability = _opponent_overbomb_reply_probability(
                    state,
                    opponent_id,
                    combo,
                    unknown_total,
                    rank_counts,
                    joker_counts,
                )
            else:
                same_type_probability = _opponent_same_type_reply_probability(
                    state,
                    opponent_id,
                    combo,
                    unknown_total,
                    rank_counts,
                    wild_count,
                )
                bomb_probability = _opponent_bomb_reply_probability(
                    state,
                    opponent_id,
                    combo,
                    unknown_total,
                    rank_counts,
                    joker_counts,
                )
                reply_probability = 1.0 - (
                    (1.0 - same_type_probability) * (1.0 - bomb_probability)
                )
            reply_probabilities.append(reply_probability)

        hold_probability = 1.0 - _aggregate_event_probability(reply_probabilities)
        recovery_value = _control_card_score(remaining, level_rank)
        route_key = (
            combo.get("type"),
            _combo_numeric_value(combo),
            remaining_combo.get("type"),
            _combo_numeric_value(remaining_combo),
        )
        previous = routes.get(route_key)
        if previous is None or recovery_value > previous[2]:
            routes[route_key] = (action, hold_probability, recovery_value)

    candidates = list(routes.values())
    if len(candidates) < 2:
        return None
    candidates.sort(key=lambda item: (item[1], item[2]), reverse=True)
    best_action, best_hold, _best_recovery = candidates[0]
    runner_hold = candidates[1][1]
    min_hold = max(
        0.0,
        min(1.0, float(config.get("bot_endgame_closeout_min_hold", 0.55))),
    )
    min_gain = max(0.0, float(config.get("bot_endgame_closeout_min_gain", 0.04)))
    if best_hold < min_hold or best_hold - runner_hold < min_gain:
        return None
    return best_action, best_hold, runner_hold


def _forced_endgame_control_relay_action(
    state: Dict,
    bot_id: str,
    actions: List[Dict],
) -> Optional[Dict]:
    """Use a public pass to lock the lead before shedding a one-combo tail."""
    if state.get("current_trick"):
        return None
    hand = state["players"].get(bot_id, {}).get("hand", [])
    if not 2 <= len(hand) <= 6:
        return None
    if _can_play_all(hand, state["level_rank"], state.get("config", {}), None):
        return None

    opponents = [
        pid
        for pid in state.get("turn_order", [])
        if pid != bot_id
        and not state["players"][pid].get("finished")
        and _team_of(state, pid) != _team_of(state, bot_id)
    ]
    if len(opponents) != 1:
        return None
    opponent_id = opponents[0]
    if len(state["players"][opponent_id].get("hand", [])) > 2:
        return None

    finish_order = state.get("finish_order") or []
    if not finish_order or _team_of(state, finish_order[0]) != _team_of(state, opponent_id):
        return None

    observation = _latest_public_single_pass_observation(state, opponent_id)
    if not observation:
        return None
    leader_id = observation.get("leader_id")
    if not leader_id or _team_of(state, leader_id) != _team_of(state, bot_id):
        return None
    if int(observation.get("hand_count") or 99) > 2:
        return None
    if int(observation.get("actions_since") or 0) > 4:
        return None

    hand_map = _map_hand_by_id(hand)
    candidates: List[Tuple[int, Dict]] = []
    for action in actions:
        if action.get("type") != "play":
            continue
        card_ids = action.get("card_ids") or []
        play_cards = [hand_map[cid] for cid in card_ids if cid in hand_map]
        combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
        if not combo or combo.get("type") != "single":
            continue
        value = int(combo.get("rank_value") or 0)
        if value < PREMIUM_SINGLE_VALUE_MIN or value <= int(observation.get("value") or 0):
            continue
        remaining = _remove_cards(hand, card_ids)
        if not remaining or not _can_play_all(
            remaining,
            state["level_rank"],
            state.get("config", {}),
            None,
        ):
            continue
        candidates.append((value, action))
    if not candidates:
        return None
    candidates.sort(key=lambda item: item[0])
    return candidates[0][1]


def _deferred_teammate_bomb_pass(
    state: Dict,
    bot_id: str,
    actions: List[Dict],
) -> Optional[Dict]:
    """Keep a bomb until a teammate's next lead actually needs covering.

    With one opposing player left on one card, a teammate's multi-card lead is
    already safe.  If this bot acts immediately after the teammate on the next
    trick, bombing now is dominated by passing: the teammate may shed another
    safe group or finish, while the bot can still bomb any later single before
    the one-card opponent gets a turn.
    """
    current_trick = state.get("current_trick")
    if not current_trick:
        return None
    pass_action = next(
        (action for action in actions if action.get("type") == "pass"),
        None,
    )
    if pass_action is None:
        return None

    teammate = _teammate_of(state, bot_id)
    if (
        not teammate
        or state["players"].get(teammate, {}).get("finished")
        or current_trick.get("player_id") != teammate
    ):
        return None
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") == "single":
        return None

    finish_order = list(state.get("finish_order") or [])
    if (
        len(finish_order) != 1
        or _team_of(state, finish_order[0]) == _team_of(state, bot_id)
    ):
        return None
    active_opponents = [
        pid
        for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, bot_id)
        and not state["players"][pid].get("finished")
    ]
    if (
        len(active_opponents) != 1
        or len(state["players"][active_opponents[0]].get("hand", [])) != 1
        or _next_active_after(state, teammate) != bot_id
    ):
        return None

    hand = state["players"].get(bot_id, {}).get("hand", [])
    level_rank = state["level_rank"]
    config = state.get("config", {})
    if not hand or _can_play_all(hand, level_rank, config, current_combo):
        return None

    for candidate in _find_bomb_candidates(hand, level_rank, materialization_limit=3):
        remaining = _remove_cards(hand, candidate.get("cards") or [])
        if remaining and _can_play_all(remaining, level_rank, config, None):
            return dict(pass_action)
    return None


def _minimax_terminal_root_values(
    states: List[Dict],
    bot_id: str,
    actions: List[Dict],
    deadline: Optional[float],
) -> Tuple[Optional[List[List[float]]], Dict]:
    from game.guandan_endgame import EndgameSolver, IncompleteEndgame

    result = {"status": "disabled", "nodes": 0, "completed_worlds": 0}
    configured_ms = max(0.0, float(states[0].get("config", {}).get("bot_minimax_exact_time_ms", 0)))
    if configured_ms <= 0 or deadline is None or len(states) < 2:
        return None, result
    if any(not state.get("_ai_sampled_world") for state in states):
        result.update(status="skipped", reason="unsampled_world")
        return None, result
    started = time.perf_counter()
    remaining = deadline - started
    if remaining < 0.05:
        result.update(status="skipped", reason="insufficient_budget")
        return None, result
    stop = started + min(configured_ms / 1000.0, remaining * 0.45)
    node_limit = max(1, int(states[0].get("config", {}).get("bot_exact_endgame_node_limit", 500000)))
    values = [[] for action in actions]
    result.update(status="incomplete", requested_worlds=len(states), candidates=len(actions),
                  solver="exact_sampled_v1")
    try:
        for state in states:
            solver = EndgameSolver(_CORE, state, bot_id, stop, node_limit - result["nodes"])
            try:
                row = solver.root_values(actions)
            finally:
                result["nodes"] += solver.nodes
            for column, value in zip(values, row):
                column.append(value)
            result["completed_worlds"] += 1
        if time.perf_counter() >= stop:
            raise IncompleteEndgame("deadline")
        result["status"] = "complete"
        return values, result
    except IncompleteEndgame as error:
        result["reason"] = str(error)
        return None, result
    finally:
        result["elapsed_ms"] = (time.perf_counter() - started) * 1000.0


def _minimax_pick_action(
    state: Dict,
    bot_id: str,
    depth: int,
    width: int,
    deadline: Optional[float] = None,
    incumbent_action: Optional[Dict] = None,
    progress_callback: Optional[Callable[[str, float, Optional[str]], None]] = None,
    progress_start: float = 0.0,
    progress_end: float = 1.0,
    public_state: Optional[Dict] = None,
) -> Optional[Dict]:
    """Return an action, aggregating paired endgame worlds when public state is supplied."""
    target_depth = max(1, int(depth))
    particle_count_used = 1
    aggregation = "single_world"
    root_values: List[Dict] = []
    terminal_attempt: Dict = {}
    extension_limit = target_depth
    if (public_state is not None and deadline is not None
            and public_state.get("config", {}).get("bot_search_use_remaining_budget", True)):
        extension_limit += 3

    def store_status(
        stop_reason: str,
        evaluated: int = 0,
        total: int = 0,
        deadline_limited: bool = False,
        completed_depth: Optional[int] = None,
        interrupted_depth: Optional[int] = None,
        attempted: int = 0,
    ) -> None:
        status = {
            "evaluated": evaluated,
            "total": total,
            "stop_reason": stop_reason,
            "deadline_limited": deadline_limited,
            "used_initial_incumbent": deadline_limited and completed_depth is None,
            "completed_depth": completed_depth,
            "target_depth": target_depth,
            "interrupted_depth": interrupted_depth,
            "attempted": attempted,
            "particles": particle_count_used,
            "aggregation": aggregation,
            "root_values": list(root_values),
            "extension_limit": extension_limit,
            "forced_passes_free": True,
            "control_extension_plies": 2,
            "terminal_attempt": dict(terminal_attempt),
        }
        closeout_meta = state.get("_ai_eval_cache", {}).get("public_closeout")
        if isinstance(closeout_meta, dict):
            status["closeout_hold_probability"] = closeout_meta.get("hold_probability")
            status["closeout_runner_probability"] = closeout_meta.get("runner_probability")
        state.setdefault("_ai_eval_cache", {})["minimax_anytime"] = status

    legal = GuandanGame.get_legal_actions(state, bot_id)
    if "play" not in legal:
        store_status("unavailable")
        return None
    hand = state["players"].get(bot_id, {}).get("hand", [])
    current_combo = (state.get("current_trick") or {}).get("combo")
    if hand and _can_play_all(hand, state["level_rank"], state.get("config", {}), current_combo):
        store_status("immediate_finish", 1, 1)
        return {"type": "play", "card_ids": [card["id"] for card in hand]}
    if deadline is not None and time.perf_counter() >= deadline:
        store_status("deadline", 0, 0, True)
        if incumbent_action:
            return dict(incumbent_action)
        if state.get("current_trick") and "pass" in legal:
            return {"type": "pass"}
        return None
    actions = _CORE._candidate_actions(state, bot_id, width)
    actions = _CORE._filter_overbomb_actions(state, bot_id, actions)
    if incumbent_action:
        trial = _clone_search_state(state)
        _, error = GuandanGame.apply_action(trial, bot_id, dict(incumbent_action))
        if error is None:
            actions = _merge_action_candidates(actions, [dict(incumbent_action)])
    if not actions:
        store_status("no_candidates")
        return None
    blacklist_costs = _blacklist_search_costs(public_state or state, bot_id, actions)
    has_blacklist_penalties = any(cost["penalty"] > 0.0 for cost in blacklist_costs.values())
    if deadline is not None and time.perf_counter() >= deadline:
        store_status("deadline", 0, len(actions), True)
        if incumbent_action:
            return dict(incumbent_action)
        if state.get("current_trick") and "pass" in legal:
            return {"type": "pass"}
        return dict(actions[0])
    deferred_pass = _deferred_teammate_bomb_pass(
        public_state or state,
        bot_id,
        actions,
    )
    if deferred_pass is not None and not has_blacklist_penalties:
        _report_progress_scaled(
            progress_callback,
            "minimax",
            progress_start,
            progress_end,
            1.0,
            "Keeping the bomb behind a safe teammate lead",
        )
        store_status("teammate_control_defer", 1, len(actions))
        return deferred_pass
    closeout = _public_endgame_closeout_action(public_state or state, bot_id, actions)
    if closeout is not None and not has_blacklist_penalties:
        closeout_action, hold_probability, runner_probability = closeout
        state.setdefault("_ai_eval_cache", {})["public_closeout"] = {
            "hold_probability": hold_probability,
            "runner_probability": runner_probability,
        }
        _report_progress_scaled(
            progress_callback,
            "minimax",
            progress_start,
            progress_end,
            1.0,
            "Minimax found the safest one-combo closeout",
        )
        store_status("public_closeout", 1, len(actions))
        return dict(closeout_action)
    forced_relay = _forced_endgame_control_relay_action(state, bot_id, actions)
    if forced_relay is not None and not has_blacklist_penalties:
        _report_progress_scaled(
            progress_callback,
            "minimax",
            progress_start,
            progress_end,
            1.0,
            "Minimax found a forced control relay",
        )
        store_status("forced_relay", 1, 1)
        return dict(forced_relay)
    actions = sorted(
        actions,
        key=lambda action: (
            _minimax_root_lead_single_penalty(state, bot_id, action),
            -_quick_candidate_score(
                state,
                bot_id,
                action.get("card_ids") if action.get("type") == "play" else None,
            ),
        ),
    )
    search_states = [state]
    if public_state is not None:
        public_config = public_state.get("config", {})
        target_particles = max(1, int(public_config.get("bot_minimax_particles", 3)))
        remaining_budget = _deadline_remaining(deadline)
        short_budget_threshold_ms = max(
            25.0,
            float(public_config.get("bot_determinize_short_budget_threshold_ms", 350)),
        )
        if (
            remaining_budget is not None
            and remaining_budget * 1000.0 <= short_budget_threshold_ms
        ):
            target_particles = min(
                target_particles,
                max(1, int(public_config.get("bot_minimax_short_budget_particles", 1))),
            )
        particle_rng = random.Random()
        while len(search_states) < target_particles and not _deadline_expired(deadline):
            search_states.append(
                _CORE._determinize_state(public_state, bot_id, particle_rng, deadline)
            )
        particle_count_used = len(search_states)
        if particle_count_used > 1:
            aggregation = "paired_mean_minus_std"
    total_actions = max(1, len(actions))
    _report_progress_scaled(
        progress_callback,
        "minimax",
        progress_start,
        progress_end,
        0.05,
        (
            f"Preparing minimax with {total_actions} root candidates "
            f"across {particle_count_used} hidden-card world(s)"
        ),
    )
    best_action = dict(incumbent_action) if incumbent_action else actions[0]
    if not state.get("current_trick") and not _minimax_clean_grouped_lead(
        state,
        bot_id,
        incumbent_action,
    ):
        next_pid = _next_active_after(state, bot_id)
        if next_pid and _team_of(state, next_pid) != _team_of(state, bot_id):
            next_hand = state["players"].get(next_pid, {}).get("hand", [])
            if len(next_hand) == 1:
                hand = state["players"][bot_id]["hand"]
                hand_map = _map_hand_by_id(hand)
                fallback_singles: List[Tuple[int, Dict]] = []
                for action in actions:
                    if action.get("type") != "play":
                        continue
                    play_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
                    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
                    if (
                        combo
                        and combo.get("type") == "single"
                        and not _cards_use_special_material(play_cards, state["level_rank"])
                    ):
                        fallback_singles.append((combo.get("rank_value", 0), action))
                if fallback_singles:
                    fallback_singles.sort(key=lambda item: item[0], reverse=True)
                    best_action = fallback_singles[0][1]
    best_value = -1e9
    root_scored: List[Tuple[Dict, float]] = []
    deadline_limited = False
    completed_depth: Optional[int] = None
    interrupted_depth: Optional[int] = None
    attempted_root_evals = 0
    # Publish only complete root panels. Every root action is evaluated on the
    # same particle set, so hidden-card world noise cannot favor whichever
    # action happened to receive an easier determinization.
    risk_lambda = (
        max(
            0.0,
            float(
                (public_state or state)
                .get("config", {})
                .get("bot_minimax_risk_lambda", 0.12)
            ),
        )
        if particle_count_used > 1
        else 0.0
    )
    if public_state is not None:
        terminal_values, terminal_attempt = _minimax_terminal_root_values(
            search_states, bot_id, actions, deadline,
        )
        if terminal_values is not None:
            reference_index = next((index for index, action in enumerate(actions)
                                    if _action_identity(action) == _action_identity(incumbent_action)), 0)
            for action, values in zip(actions, terminal_values):
                mean = sum(values) / particle_count_used
                deltas = [value - reference for value, reference in
                          zip(values, terminal_values[reference_index])]
                gain = sum(deltas) / particle_count_used
                paired_std = math.sqrt(sum((delta - gain) ** 2 for delta in deltas) / particle_count_used)
                cost = blacklist_costs.get(_action_identity(action), {})
                value = mean - risk_lambda * paired_std
                root_values.append({"action": dict(action), "mean": mean,
                                    "std": math.sqrt(sum((value - mean) ** 2 for value in values) / particle_count_used),
                                    "paired_std": paired_std, "value": value - cost.get("score_penalty", 0.0),
                                    "lead_penalty": 0.0, "world_values": values})
                if _blacklist_separate_value(public_state or state):
                    root_values[-1].update(value_score=value,
                                          blacklist_penalty=cost.get("penalty", 0.0),
                                          blacklist_score_penalty=cost.get("score_penalty", 0.0),
                                          blacklist_scale=cost.get("scale", 0.0))
            best = max(root_values, key=lambda record: (
                record["value"], _action_identity(record["action"]) == _action_identity(incumbent_action)))
            reference = root_values[reference_index]
            tied_actions = [record["action"] for record in root_values
                            if record["world_values"] == reference["world_values"]]
            if best["value"] <= reference["value"] + 1e-9 and len(tied_actions) > 1:
                actions = tied_actions
                total_actions = len(actions)
                terminal_attempt["tie_break_candidates"] = total_actions
                root_values = []
            else:
                store_status("sampled_terminal", len(actions), len(actions),
                             attempted=len(actions) * particle_count_used)
                state["_ai_eval_cache"]["minimax_anytime"]["terminal_complete"] = True
                _report_progress_scaled(progress_callback, "minimax", progress_start, progress_end,
                                        1.0, "Completed terminal comparison on sampled endgames")
                return dict(best["action"])
    for search_depth in range(1, extension_limit + 1):
        layer_values: List[List[float]] = [[] for _action in actions]
        layer_interrupted = False
        for particle_index, particle in enumerate(search_states, start=1):
            for action_index, action in enumerate(actions, start=1):
                if deadline is not None and time.perf_counter() >= deadline:
                    layer_interrupted = True
                    break
                nxt = _clone_search_state(particle, preserve_eval_cache=True)
                _, err = GuandanGame.apply_action(nxt, bot_id, action)
                if err:
                    continue
                attempted_root_evals += 1
                try:
                    value = _minimax_value(
                        nxt,
                        bot_id,
                        search_depth - 1,
                        -1e9,
                        1e9,
                        width,
                        deadline=deadline,
                    )
                except _IncompleteStateEvaluation:
                    layer_interrupted = True
                    break
                if deadline is not None and time.perf_counter() >= deadline:
                    layer_interrupted = True
                    break
                layer_values[action_index - 1].append(value)
                completed_in_layer = (
                    (particle_index - 1) * total_actions + action_index
                )
                layer_progress = (
                    (search_depth - 1)
                    + completed_in_layer / (total_actions * particle_count_used)
                ) / target_depth
                _report_progress_scaled(
                    progress_callback,
                    "minimax",
                    progress_start,
                    progress_end,
                    min(0.98, 0.08 + 0.9 * layer_progress),
                    (
                        f"Evaluating minimax depth {search_depth}/{target_depth}, "
                        f"world {particle_index}/{particle_count_used}, "
                        f"root {action_index}/{total_actions}"
                    ),
                )
            if layer_interrupted:
                break
        if layer_interrupted:
            deadline_limited = True
            interrupted_depth = search_depth
            break
        if any(len(values) != particle_count_used for values in layer_values):
            break

        reference_index = next(
            (index for index, action in enumerate(actions)
             if _action_identity(action) == _action_identity(incumbent_action)),
            0,
        )
        reference_values = layer_values[reference_index]
        layer_scored: List[Tuple[Dict, float]] = []
        layer_records: List[Dict] = []
        for action, values in zip(actions, layer_values):
            mean_value = sum(values) / particle_count_used
            paired_deltas = [
                value - reference
                for value, reference in zip(values, reference_values)
            ]
            mean_delta = sum(paired_deltas) / particle_count_used
            variance = sum(
                (delta - mean_delta) ** 2 for delta in paired_deltas
            ) / particle_count_used
            aggregate_value = mean_value - risk_lambda * math.sqrt(max(0.0, variance))
            lead_penalty = _minimax_root_lead_single_penalty(
                public_state or state,
                bot_id,
                action,
            )
            aggregate_value -= lead_penalty
            value_score = aggregate_value
            cost = blacklist_costs.get(_action_identity(action), {})
            aggregate_value -= cost.get("score_penalty", 0.0)
            layer_scored.append((action, aggregate_value))
            layer_records.append({
                "action": dict(action), "mean": mean_value,
                "std": math.sqrt(sum((value - mean_value) ** 2 for value in values) / particle_count_used),
                "paired_std": math.sqrt(max(0.0, variance)), "value": aggregate_value,
                "lead_penalty": lead_penalty, "world_values": list(values),
            })
            if _blacklist_separate_value(public_state or state):
                layer_records[-1].update(value_score=value_score,
                                        blacklist_penalty=cost.get("penalty", 0.0),
                                        blacklist_score_penalty=cost.get("score_penalty", 0.0),
                                        blacklist_scale=cost.get("scale", 0.0))
        if not layer_scored:
            break
        root_scored = layer_scored
        root_values = layer_records
        # Terminal ties (for example, every world loses three levels) contain
        # no evidence against the completed heuristic. Do not let root move
        # ordering replace its choice with an arbitrary equally valued move.
        best_action, best_value = max(
            layer_scored,
            key=lambda item: (item[1], _action_identity(item[0]) == _action_identity(incumbent_action)),
        )
        completed_depth = search_depth
        if search_depth >= target_depth and not _minimax_plan_risks(
            public_state or state, bot_id, incumbent_action, best_action,
        ):
            break
    # Defensive shortcuts are an emergency fallback. Once a complete root
    # comparison exists, its values already include the cost of a single lead;
    # a rank-only rewrite must not replace a searched win with a searched loss.
    if completed_depth is None and best_action and not state.get("current_trick"):
        next_pid = _next_active_after(state, bot_id)
        if next_pid and _team_of(state, next_pid) != _team_of(state, bot_id):
            next_hand = state["players"].get(next_pid, {}).get("hand", [])
            if len(next_hand) == 1:
                next_max = _max_combo_value_for_hand(next_hand, state["level_rank"], "single", state.get("config", {}))
                if next_max is None:
                    next_max = 0
                hand = state["players"][bot_id]["hand"]
                hand_map = _map_hand_by_id(hand)
                single_choices: List[Tuple[int, float, Dict]] = []
                ordinary_single_choices: List[Tuple[int, float, Dict]] = []
                non_single_choices: List[Tuple[float, Dict]] = []
                clean_non_single_choices: List[Tuple[float, Dict]] = []
                if _minimax_clean_grouped_lead(state, bot_id, incumbent_action):
                    clean_non_single_choices.append((best_value, incumbent_action))
                for action, value in root_scored:
                    if action.get("type") != "play":
                        continue
                    play_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
                    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
                    if not combo:
                        continue
                    if combo.get("type") != "single":
                        non_single_choices.append((value, action))
                        if _minimax_clean_grouped_lead(state, bot_id, action):
                            clean_non_single_choices.append((value, action))
                        continue
                    if _cards_use_special_material(play_cards, state["level_rank"]):
                        continue
                    ordinary_single_choices.append((combo.get("rank_value", 0), value, action))
                    if combo.get("rank_value", 0) < next_max:
                        continue
                    single_choices.append((combo.get("rank_value", 0), value, action))
                evaluated_single_keys = {_mcts_action_key(action) for _, _, action in ordinary_single_choices}
                fallback_single_value = max(
                    (value for _rank, value, _action in ordinary_single_choices),
                    default=best_value,
                )
                for action in actions:
                    if action.get("type") != "play" or _mcts_action_key(action) in evaluated_single_keys:
                        continue
                    play_cards = [hand_map[cid] for cid in action.get("card_ids", []) if cid in hand_map]
                    combo = _evaluate_combo(play_cards, state["level_rank"], state.get("config", {}))
                    if (
                        not combo
                        or combo.get("type") != "single"
                        or _cards_use_special_material(play_cards, state["level_rank"])
                    ):
                        continue
                    rank_value = combo.get("rank_value", 0)
                    fallback_value = (
                        _quick_candidate_score(state, bot_id, action.get("card_ids"))
                        if deadline_limited
                        else fallback_single_value
                    )
                    fallback_entry = (rank_value, fallback_value, action)
                    ordinary_single_choices.append(fallback_entry)
                    if rank_value >= next_max:
                        single_choices.append(fallback_entry)
                if single_choices and not clean_non_single_choices:
                    best_single_value = max(value for _, value, _ in single_choices)
                    safe_margin = 4.0
                    viable = [entry for entry in single_choices if entry[1] >= best_single_value - safe_margin]
                    if viable:
                        viable.sort(key=lambda item: (item[0], item[1]), reverse=True)
                        best_action = viable[0][2]
                if non_single_choices and best_action.get("type") == "play":
                    best_cards = [hand_map[cid] for cid in best_action.get("card_ids", []) if cid in hand_map]
                    best_combo = _evaluate_combo(best_cards, state["level_rank"], state.get("config", {}))
                    if (
                        best_combo
                        and best_combo.get("type") == "single"
                        and best_combo.get("rank_value", 0) < LOW_SINGLE_VALUE_MAX
                    ):
                        stronger_singles = [
                            entry
                            for entry in ordinary_single_choices
                            if entry[0] > best_combo.get("rank_value", 0)
                        ]
                        if stronger_singles:
                            stronger_singles.sort(key=lambda item: (item[0], item[1]), reverse=True)
                            best_action = stronger_singles[0][2]
                        else:
                            non_single_choices.sort(key=lambda item: item[0], reverse=True)
                            best_action = non_single_choices[0][1]
    store_status(
        "deadline" if deadline_limited else "completed",
        len(root_scored),
        total_actions,
        deadline_limited,
        completed_depth,
        interrupted_depth,
        attempted_root_evals,
    )
    _report_progress_scaled(progress_callback, "minimax", progress_start, progress_end, 1.0, "Minimax finalized")
    return dict(best_action) if best_action else None


def _minimal_bomb_response(
    hand: List[Dict], level_rank: int, current_combo: Dict, config: Dict
) -> Optional[List[int]]:
    candidates = _find_bomb_candidates(hand, level_rank)
    for cand in candidates:
        combo = {
            "type": cand["type"],
            "size": len(cand["cards"]),
            "rank_value": cand.get("rank_value", 0),
            "high_value": cand.get("high_value", 0),
            "tier": cand.get("tier", 0),
            "uses_wild": cand.get("uses_wild", False),
        }
        if _compare_combos(current_combo, combo, level_rank, config):
            return cand["cards"]
    return None


def _bomb_response_frontier(
    state: Dict,
    player_id: str,
    limit: int = 3,
) -> List[List[int]]:
    """Keep cheap, resource-preserving and stronger control alternatives."""
    current_trick = state.get("current_trick") or {}
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") not in BOMB_TYPES:
        return []

    hand = state["players"].get(player_id, {}).get("hand", [])
    if not hand:
        return []
    level_rank = state["level_rank"]
    config = state.get("config", {})
    minimal = _minimal_bomb_response(hand, level_rank, current_combo, config)
    if minimal is None:
        return []
    limit = max(1, limit)
    if limit == 1:
        return [minimal]

    leader = current_trick.get("player_id")
    leader_left = len(state["players"].get(leader, {}).get("hand", [])) if leader else 99
    conservative_large_hand = len(hand) > 16 and leader_left > 4

    legal_options = _list_bomb_options(hand, level_rank, current_combo, config)
    if not legal_options:
        return [minimal]

    minimal_key = _cards_key(minimal)
    records: List[Tuple[List[int], Dict, List[Dict], float, bool, bool]] = []
    hand_map = _map_hand_by_id(hand)
    seen = set()
    for cards in legal_options:
        key = _cards_key(cards)
        if key in seen:
            continue
        seen.add(key)
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_combo(play_cards, level_rank, config)
        if not combo or combo.get("type") not in BOMB_TYPES:
            continue
        remaining = _remove_cards(hand, cards)
        finishes_next = bool(remaining) and _can_play_all(remaining, level_rank, config, None)
        remaining_turns = float("inf")
        if not conservative_large_hand:
            remaining_turns = (
                0.0
                if not remaining
                else 1.0
                if finishes_next
                else _hand_decomposition_summary(remaining, level_rank).get(
                    "turns",
                    float(len(remaining)),
                )
            )
        natural = not _cards_use_special_material(play_cards, level_rank)
        records.append((cards, combo, remaining, remaining_turns, finishes_next, natural))

    if not records:
        return [minimal]
    minimal_record = next(
        (record for record in records if _cards_key(record[0]) == minimal_key),
        None,
    )
    if minimal_record is None:
        return [minimal]

    minimal_combo = minimal_record[1]
    minimal_natural = minimal_record[5]
    resource_alternatives = [
        record
        for record in records
        if (
            not minimal_natural
            and record[5]
            and record[1].get("type") == minimal_combo.get("type")
            and _bomb_tier(record[1]) == _bomb_tier(minimal_combo)
            and len(record[0]) == len(minimal)
        )
    ]
    resource_alternatives.sort(
        key=lambda record: (
            record[3],
            _combo_numeric_value(record[1]),
            _cards_key(record[0]),
        )
    )

    control_alternatives = [
        record for record in records
        if _bomb_tier(record[1]) > _bomb_tier(minimal_combo)
    ]
    control_alternatives.sort(
        key=lambda record: (
            -_bomb_tier(record[1]),
            record[3],
            not record[5],
            _combo_numeric_value(record[1]),
            _cards_key(record[0]),
        )
    )
    control_representatives = []
    control_families = set()
    for record in control_alternatives:
        family = (record[1].get("type"), _bomb_tier(record[1]), len(record[0]))
        if family not in control_families:
            control_families.add(family)
            control_representatives.append(record)

    selected = [minimal]
    selected_keys = {minimal_key}
    minimal_turns = minimal_record[3]
    minimal_finishes_next = minimal_record[4]
    upgrades = []
    for record in records:
        if conservative_large_hand:
            break
        cards, combo, remaining, remaining_turns, finishes_next, _natural = record
        key = _cards_key(cards)
        if key in selected_keys:
            continue
        immediate_finish = not remaining
        improves_closeout = finishes_next and not minimal_finishes_next
        improves_turns = remaining_turns <= minimal_turns - 0.75
        if not (immediate_finish or improves_closeout or improves_turns):
            continue
        upgrades.append(
            (
                cards,
                combo,
                remaining,
                remaining_turns,
                finishes_next,
                immediate_finish,
            )
        )

    upgrades.sort(
        key=lambda item: (
            not item[5],
            not item[4],
            item[3],
            _bomb_tier(item[1]),
            _combo_numeric_value(item[1]),
            len(item[0]),
            _cards_key(item[0]),
        )
    )
    upgrade_candidates = (
        resource_alternatives[:1] + control_representatives + upgrades + resource_alternatives[1:]
    )
    for cards, _combo, _remaining, _turns, _finishes_next, _immediate in upgrade_candidates:
        key = _cards_key(cards)
        if key in selected_keys:
            continue
        selected.append(cards)
        selected_keys.add(key)
        if len(selected) >= limit:
            break
    return selected


def _bot_component_cache_key(
    state: Dict,
    bot_id: str,
    cards: Optional[List[int]],
    depth: int,
) -> Tuple:
    table_key = tuple(
        (
            pid,
            (tuple(sorted(card["id"] for card in state["players"][pid].get("hand", [])))
             if pid == bot_id or state.get("_ai_sampled_world")
             else len(state["players"][pid].get("hand", []))),
            bool(state["players"][pid].get("finished")),
            state["players"][pid].get("finish_rank"),
        )
        for pid in state.get("turn_order", [])
    )
    pass_key = tuple(
        (pid, tuple(sorted((limits or {}).items())))
        for pid, limits in sorted((state.get("pass_limits") or {}).items())
    )
    return (
        bot_id,
        depth,
        _bounded_finalist_scoring(),
        state.get("config", {}).get("bot_lead_reentry_mode", "route_only"),
        state.get("round_number"),
        state.get("phase"),
        state.get("current_turn"),
        tuple(state.get("finish_order") or ()),
        table_key,
        pass_key,
        _cards_key(cards or []) if cards else None,
        _heuristic_score_cache_key(state, bot_id, depth),
        tuple(
            (name, tuple(sorted(
                (key[1], value)
                for key, value in state.get("_ai_eval_cache", {}).get(name, {}).items()
                if key[0] == bot_id
            )))
            for name in ("response_soft_penalties", "overbomb_soft_penalties")
        ),
    )


def _compute_bot_score_components(
    state: Dict, bot_id: str, cards: Optional[List[int]], depth: int
) -> Dict[str, float]:
    level_rank = state["level_rank"]
    config = state.get("config", {})
    hand = state["players"][bot_id]["hand"]
    current_trick = state.get("current_trick")
    teammate = _teammate_of(state, bot_id)
    if not cards:
        components: Dict[str, float] = _hand_state_value_components(state, bot_id, hand)
        components.update(_shared_pass_tactical_components(state, bot_id))
        remaining_budget = _deadline_remaining()
        if remaining_budget is not None and remaining_budget <= 0.08:
            components["anytime_partial"] = 1.0
            components["total"] = sum(components.values())
            return components
        if (
            current_trick
            and teammate != current_trick.get("player_id")
            and _team_of(state, current_trick.get("player_id")) != _team_of(state, bot_id)
        ):
            response_score, response_complete = _best_response_play_score_result(
                state, bot_id, max(2, depth), non_bomb_only=True
            )
            if not response_complete:
                components["anytime_partial"] = 1.0
                components["total"] = sum(components.values())
                return components
            combo_type = (current_trick.get("combo") or {}).get("type")
            leader_left = (
                len(state["players"].get(current_trick.get("player_id"), {}).get("hand", []))
                if _active_enemy_leader(state, bot_id) else 99
            )
            if response_score is not None and response_score > 0:
                pass_cap = 8.5
                if leader_left <= 14:
                    pass_cap += 2.5
                if leader_left <= 10:
                    pass_cap += 2.5
                if leader_left <= 6:
                    pass_cap += 2.5
                components["pass_opportunity_cost"] = -min(pass_cap, response_score * 0.72)
                if combo_type in ("three_pairs", "steel_plate"):
                    has_natural_structure = _has_natural_same_type_response(state, bot_id, combo_type, [])
                    if has_natural_structure:
                        structured_cap = 0.0
                        if leader_left <= 14:
                            structured_cap += 3.0
                        if leader_left <= 10:
                            structured_cap += 2.0
                        if leader_left <= 6:
                            structured_cap += 2.5
                        structured_cap += 1.5
                        if structured_cap > 0.001:
                            components["pass_structure_concession"] = -min(structured_cap, response_score * 0.24)
                opponents_before_teammate = _opponents_before_teammate_this_trick(state, bot_id)
                if opponents_before_teammate > 0 and combo_type in ("single", "pair", "three"):
                    lane_cap = 8.0 + opponents_before_teammate * 4.0
                    if combo_type == "pair":
                        lane_cap += 2.5
                    elif combo_type == "three":
                        lane_cap += 6.0
                    if leader_left <= 14:
                        lane_cap += 1.5
                    if leader_left <= 10:
                        lane_cap += 2.0
                    if leader_left <= 6:
                        lane_cap += 2.0
                    lane_factor = 0.24 + opponents_before_teammate * 0.1
                    if combo_type == "single":
                        lane_factor *= 1.2
                    elif combo_type == "pair":
                        lane_factor *= 1.7
                    elif combo_type == "three":
                        lane_factor *= 2.7
                    lane_penalty = min(lane_cap, response_score * lane_factor)
                    if lane_penalty > 0.001:
                        components["pass_lane_concession"] = -lane_penalty
                if leader_left <= 1:
                    components["pass_closeout_threat"] = -max(14.0, min(28.0, response_score * 1.45))
            else:
                bomb_profile = _high_single_bomb_profile(state, bot_id)
                combo_value = (current_trick.get("combo") or {}).get("rank_value", 0)
                if leader_left <= 10 and combo_type in ("pair", "three") and combo_value >= 80:
                    critical_bomb_bonus = 0.0
                    for option in _filter_overbomb_options(state, bot_id, _list_hint_options(state, bot_id)):
                        critical_bomb_bonus = max(
                            critical_bomb_bonus,
                            _critical_pair_three_bomb_bonus(state, bot_id, option),
                        )
                    if critical_bomb_bonus > 0:
                        components["critical_bomb_pass_penalty"] = -min(12.0, critical_bomb_bonus * 0.95)
                opportunity = _best_takeover_opportunity(state, bot_id)
                if opportunity > 0:
                    pass_cap = 6.0
                    if leader_left <= 10 and combo_type in ("single", "pair", "three") and combo_value >= 80:
                        pass_cap += 5.0
                    if leader_left <= 10 and combo_type in ("pair", "three") and combo_value >= 80:
                        pass_cap += 4.0
                    if leader_left <= 6 and combo_type in ("single", "pair", "three") and combo_value >= 80:
                        pass_cap += 3.0
                    components["pass_opportunity_cost"] = -min(pass_cap, opportunity * 1.55)
                short_enemy_defer_risk = _short_enemy_defer_bomb_risk_penalty(state, bot_id)
                if short_enemy_defer_risk > 0.001:
                    components["pass_short_enemy_defer_risk"] = -short_enemy_defer_risk
                best_short_enemy_bomb_score, bomb_complete = _best_short_enemy_pressure_bomb_score_result(
                    state, bot_id, depth
                )
                if not bomb_complete:
                    components["anytime_partial"] = 1.0
                    components["total"] = sum(components.values())
                    return components
                if best_short_enemy_bomb_score is not None:
                    current_total = sum(components.values())
                    if best_short_enemy_bomb_score > current_total + 0.5:
                        components["pass_best_bomb_gap"] = -min(
                            18.0,
                            (best_short_enemy_bomb_score - current_total) * 0.85,
                        )
                defer_upgrade_risk = _defer_bomb_upgrade_risk_penalty(state, bot_id)
                if defer_upgrade_risk > 0.001:
                    components["pass_stall_shape_risk"] = -defer_upgrade_risk
                if bomb_profile:
                    rank_pressure = bomb_profile["rank_pressure"]
                    if rank_pressure <= 2.5:
                        components["cheap_bomb_pass_penalty"] = -(4.5 - rank_pressure * 1.2)
                    elif (rank_pressure >= 4.0 and leader_left > 6
                          and "pass_multi_bomb_tempo" not in components):
                        components["preserve_premium_bomb"] = (rank_pressure - 3.5) * 2.0
            tactical_pass_alarms = (
                "pass_structure_concession",
                "pass_closeout_threat",
                "pass_last_defender_joker",
                "critical_bomb_pass_penalty",
                "pass_short_enemy_defer_risk",
                "pass_best_bomb_gap",
                "pass_stall_shape_risk",
                "cheap_bomb_pass_penalty",
            )
            has_tactical_pass_alarm = any(
                components.get(name, 0.0) < -0.001 for name in tactical_pass_alarms
            )
            has_tactical_pass_alarm = has_tactical_pass_alarm or (
                components.get("pass_lane_concession", 0.0) <= -4.0
            )
            if has_tactical_pass_alarm:
                components.pop("strategic_enemy_pass", None)
        components["total"] = sum(components.values())
        return components

    features = _candidate_features(state, bot_id, cards)
    play_cards = features["play_cards"]
    combo = features["combo"]
    if not combo:
        return {"total": -999.0}

    remaining = features["remaining"]
    components: Dict[str, float] = _hand_state_value_components(state, bot_id, remaining)
    clean_single_relay = 0.0
    remaining_budget = _deadline_remaining()
    if remaining_budget is not None and remaining_budget <= 0.08:
        components["anytime_partial"] = 1.0
        components["total"] = sum(components.values())
        return components
    if (getattr(_CORE_LOCAL, "legacy_heuristics", False)
            and remaining and (remaining_budget is None or remaining_budget > 0.08)):
        baseline_plan = _hand_decomposition_summary(remaining, level_rank)
        global_plan = _global_hand_decomposition_summary(remaining, level_rank)
        turn_gain = max(
            0.0,
            float(baseline_plan.get("turns", len(remaining)))
            - float(global_plan.get("turns", len(remaining))),
        )
        low_single_gain = max(
            0.0,
            float(baseline_plan.get("low_singles", 0.0))
            - float(global_plan.get("low_singles", 0.0)),
        )
        plan_gain = min(2.4, turn_gain * 0.7 + low_single_gain * 0.28)
        if plan_gain > 0.001:
            components["global_plan"] = plan_gain
    remaining_budget = _deadline_remaining()
    if remaining_budget is not None and remaining_budget <= 0.05:
        components["anytime_partial"] = 1.0
        components["total"] = sum(components.values())
        return components
    shape_score = features["shape_score"]
    lead_bomb_profile: Optional[Dict[str, float]] = None
    if abs(shape_score) > 0.001:
        components["shape_value"] = shape_score
    plan_score = _plan_alignment_score(hand, cards, combo, level_rank)
    if current_trick and combo.get("type") == "single" and _is_clean_low_single_response(state, bot_id, cards):
        plan_score = max(0.8, plan_score)
    if abs(plan_score) > 0.001:
        components["plan_alignment"] = plan_score
    play_weight = 0.6 if current_trick else 0.14
    if not current_trick and combo["type"] in BOMB_TYPES:
        play_weight = 0.04
    components["play_cards"] = len(cards) * play_weight
    control_break = features["control_break"]
    if control_break > 0.001 and combo["type"] not in BOMB_TYPES:
        components["control_break_penalty"] = -control_break
    fragment_penalty = features["fragment_penalty"]
    if (
        fragment_penalty > 0.001
        and not current_trick
        and combo["type"] in ("single", "pair", "three")
    ):
        components["fragment_penalty"] = -fragment_penalty * 1.12
    if current_trick:
        response_cost = _response_material_cost(
            state, bot_id, cards, combo,
            include_shape_cost=components.get("shape_value", 0.0) >= 0.0,
            include_control_cost="control_break_penalty" not in components,
        )
        if response_cost > 0.001:
            components["response_material"] = -response_cost * 0.55
        shared_response = _shared_response_tactical_components(state, bot_id, cards, combo, features)
        special_overuse = _response_special_overuse_penalty(
            state, bot_id, cards, combo, closeout_value=shared_response.get("bomb_closeout_ev", 0.0),
        )
        if special_overuse > 0.001:
            components["special_response_overuse"] = -special_overuse
        level_flex_bonus = _level_response_flexibility_bonus(state, bot_id, cards, combo)
        if level_flex_bonus > 0.001:
            components["level_response_flex"] = level_flex_bonus
        lock_bonus = _single_lock_bonus(state, bot_id, cards, combo)
        if lock_bonus > 0.001:
            components["single_lock"] = lock_bonus
        clean_single_bonus = _cheap_clean_single_takeover_bonus(state, bot_id, cards, combo)
        if clean_single_bonus > 0.001:
            components["cheap_clean_single_takeover"] = clean_single_bonus
        components.update(shared_response)
        if shared_response.get("natural_structure_takeover", 0.0) > 0.001:
            # The residual hand value already prices the groups left after this
            # response. Do not charge the same temporary breakup again through
            # every local structure term, or a natural five-card shed can rank
            # far below Pass even when no bomb or special material is spent.
            structure_relief = 0.0
            for component_name in (
                "shape_value",
                "plan_alignment",
                "control_break_penalty",
                "response_material",
            ):
                component_value = components.get(component_name, 0.0)
                if component_value < 0.0:
                    structure_relief -= component_value
            if structure_relief > 0.001:
                components["natural_structure_duplicate_relief"] = structure_relief
        clean_single_relay = shared_response.get("clean_single_relay", 0.0)
        if clean_single_relay > 0.001:
            # The relay guard already checks physical residual quality and only
            # allows a cheap single when our teammate can keep the lane. Avoid
            # charging the same temporary split again through the generic shape
            # and material terms.
            relay_relief = 0.0
            for component_name in ("shape_value", "plan_alignment", "response_material"):
                component_value = components.get(component_name, 0.0)
                if component_value < 0.0:
                    relay_relief -= component_value
            if relay_relief > 0.001:
                components["clean_single_relay_shape_relief"] = relay_relief
    if not remaining:
        components["finish_bonus"] = 100.0
    if combo["type"] in BOMB_TYPES:
        base = -1.5
        if current_trick and current_trick.get("combo", {}).get("type") in BOMB_TYPES:
            base = 1.5
        components["bomb_bonus"] = base + _bomb_tier(combo) * 0.35
        if not current_trick:
            lead_bomb_profile = _lead_bomb_alternative_profile(state, bot_id, cards, combo)
            empty_bomb_penalty = _lead_empty_bomb_penalty(
                state,
                bot_id,
                cards,
                combo,
                alternative_profile=lead_bomb_profile,
            )
            if empty_bomb_penalty > 0.001:
                components["lead_empty_bomb"] = -empty_bomb_penalty * 1.12
        if current_trick and (current_trick.get("combo") or {}).get("type") == "single":
            current_rank = current_trick.get("combo", {}).get("rank_value", 0)
            if current_rank >= 90:
                low_bomb_anchor = _point_order_value(3, level_rank)
                if combo.get("type") == "bomb":
                    rank_pressure = max(0.0, combo.get("rank_value", low_bomb_anchor) - low_bomb_anchor)
                else:
                    rank_pressure = 6.0 + _bomb_tier(combo) * 1.5
                leader = _active_enemy_leader(state, bot_id)
                leader_left = len(state["players"][leader]["hand"]) if leader else 99
                if (rank_pressure >= 4.0 and leader_left > 6
                        and "multi_bomb_tempo" not in shared_response):
                    components["premium_bomb_spend_penalty"] = -(rank_pressure - 3.5) * 2.0
    if combo.get("uses_wild"):
        components["wild_penalty"] = -2.0

    opp_ids = [
        pid
        for pid in state["turn_order"]
        if _team_of(state, pid) != _team_of(state, bot_id) and not state["players"][pid]["finished"]
    ]
    if combo["type"] in BOMB_TYPES:
        unknown_cards = _lead_unknown_pool_cards(state, bot_id)
        unknown_total, rank_counts, _wild_count, joker_counts = _lead_unknown_pool_profile(state, bot_id)
        expected_blocks = 0.0
        expected_beats = 0.0
        for opp in opp_ids:
            beat_prob = _opponent_overbomb_reply_probability(
                state,
                opp,
                combo,
                unknown_total,
                rank_counts,
                joker_counts,
                unknown_cards=unknown_cards,
            )
            expected_beats += beat_prob
            expected_blocks += max(0.0, 1.0 - beat_prob)
        block_scale = 1.0
        if not current_trick:
            if lead_bomb_profile is None:
                lead_bomb_profile = _lead_bomb_alternative_profile(state, bot_id, cards, combo)
            if lead_bomb_profile.get("has_non_bomb"):
                gap = max(0.0, lead_bomb_profile.get("gap", 0.0))
                block_scale = max(0.18, 0.55 - min(0.35, gap * 0.012))
        if expected_blocks > 0.001:
            components["opp_block"] = expected_blocks * 4.0 * block_scale
        if expected_beats > 0.001:
            components["opp_risk"] = -expected_beats * 3.0
    elif not current_trick:
        # Lead retention already values whether the whole opposing team can
        # reply. Keep only the old default offset here, so ordinary leads do
        # not move wholesale relative to bombs when removing duplicate credit.
        components["opp_risk"] = -len(opp_ids) * 3.0
    else:
        expected_beats = 0.0
        expected_bomb_risk = 0.0
        unknown_cards = _lead_unknown_pool_cards(state, bot_id)
        for opp in opp_ids:
            # Remove ordinary-reply risk only when the public pool proves it
            # impossible; a voluntary pass is not such proof. Do not add a
            # second control reward on top of the existing takeover terms.
            # Even proved same-type control can still be broken by a bomb.
            same_type_possible = _public_pool_supports_same_type_reply(
                unknown_cards, len(state["players"][opp]["hand"]), level_rank, combo
            )
            # Avoid sampling a six-card hand when this component would throw
            # away the sampled probability and use the default risk anyway.
            if same_type_possible:
                reply_probability = 1.0
            else:
                belief = _public_reply_belief(state, bot_id, opp, combo)
                reply_probability = belief["bomb"]
                expected_bomb_risk += belief["bomb"]
            expected_beats += reply_probability
        if expected_beats > 0.001:
            components["opp_risk"] = -expected_beats * 3.0

    if current_trick and teammate == current_trick.get("player_id"):
        overtrick_penalty = _teammate_overtrick_penalty(
            state,
            bot_id,
            cards,
            combo,
            len(remaining),
        )
        if clean_single_relay > 0.001:
            overtrick_penalty *= 0.15
        if overtrick_penalty > 0:
            components["avoid_overtrick"] = -overtrick_penalty
    elif current_trick and _team_of(state, current_trick.get("player_id")) != _team_of(state, bot_id):
        teammate_retake = _teammate_retake_current_lane_probability(state, bot_id)
        seize = _takeover_opportunity_score(state, bot_id, cards)
        if seize > 0 and teammate_retake < 1.0:
            components["seize_tempo"] = seize * 1.25 * (1.0 - teammate_retake)
        teammate_lane_bonus = _response_teammate_lane_bonus(state, bot_id, cards, combo)
        if teammate_lane_bonus > 0.001:
            components["protect_teammate_lane"] = teammate_lane_bonus
        leader_left = (
            len(state["players"].get(current_trick.get("player_id"), {}).get("hand", []))
            if _active_enemy_leader(state, bot_id) else 99
        )
        if combo.get("type") == (current_trick.get("combo") or {}).get("type") and combo.get("type") not in BOMB_TYPES:
            natural_takeover = 0.0
            if leader_left <= 14:
                natural_takeover += 3.5
            if leader_left <= 10:
                natural_takeover += 3.0
            if leader_left <= 6:
                natural_takeover += 4.0
            if (
                natural_takeover > 0
                and teammate_retake < 1.0
                and not _cards_use_special_material(play_cards, level_rank)
            ):
                components["deny_short_lead"] = natural_takeover * (1.0 - teammate_retake)
        if combo["type"] in BOMB_TYPES:
            teammate_lane_bomb_penalty = _bomb_overcall_teammate_lane_penalty(state, bot_id, cards, combo)
            if teammate_lane_bomb_penalty > 0.001:
                components["respect_teammate_lane"] = -teammate_lane_bomb_penalty
            short_enemy_bonus = _short_enemy_bomb_takeover_bonus(state, bot_id, cards, combo, remaining)
            if short_enemy_bonus > 0.001:
                components["bomb_short_enemy_block"] = short_enemy_bonus
            elif short_enemy_bonus < -0.001:
                components["bomb_natural_cover_penalty"] = short_enemy_bonus
            current_combo = current_trick.get("combo") or {}
            minimal = _minimal_bomb_response(hand, level_rank, current_combo, config)
            stall_escape = _defer_bomb_upgrade_risk_penalty(state, bot_id)
            bomb_choice_count = len(
                _list_bomb_options(hand, level_rank, current_combo, config)
            )
            if (
                stall_escape > 0.001
                and minimal is not None
                and tuple(sorted(minimal)) == tuple(sorted(cards))
            ):
                if bomb_choice_count > 1:
                    components["bomb_stall_escape"] = stall_escape * 1.45
                else:
                    # With one legal bomb this is a forced takeover, not a
                    # minimal-bomb choice. Keep the contest incentive without
                    # pretending that an upgrade was deferred.
                    components["bomb_forced_takeover"] = stall_escape * 1.45
            upgrade = _bomb_followup_upgrade_metrics(state, bot_id, cards, combo, remaining)
            if upgrade["score"] > 0.001:
                components["bomb_shape_upgrade"] = upgrade["score"]
            straight_flush_upgrade = _straight_flush_structural_upgrade_bonus(state, bot_id, cards, combo)
            if straight_flush_upgrade > 0.001:
                components["straight_flush_upgrade"] = straight_flush_upgrade
            teammate_handoff = _teammate_handoff_bonus_after_bomb(state, bot_id, combo, remaining)
            if teammate_handoff > 0.001:
                components["bomb_teammate_handoff"] = teammate_handoff
        elif (
            expected_bomb_risk > 0.001
            and combo.get("type") in ("pair", "three")
            and _combo_numeric_value(combo) >= PREMIUM_SINGLE_VALUE_MIN
            and len(state["players"].get(current_trick.get("player_id"), {}).get("hand", [])) <= 6
        ):
            # A premium ordinary group is often a one-way takeover: if an
            # opponent bombs it, the group is spent and the teammate cannot
            # continue the lane.  The ordinary ``opp_risk`` term is deliberately
            # small and treats a possible same-type reply as a full risk, so it
            # does not price this distinct overbomb failure.  Charge an
            # expected material/tempo loss here, with a modest risk multiplier
            # for the intentionally conservative public-card estimate.
            teammate_cover = _teammate_backstop_confidence(state, bot_id, combo)
            if teammate_cover <= 0.001:
                leader_left = len(
                    state["players"].get(current_trick.get("player_id"), {}).get("hand", [])
                )
                response_cost = _response_material_cost(state, bot_id, cards, combo)
                takeover_value = components.get("seize_tempo", 0.0)
                loss_if_bombed = 12.0
                loss_if_bombed += min(18.0, response_cost * 0.9)
                loss_if_bombed += min(16.0, takeover_value * 0.7)
                if leader_left <= 6:
                    loss_if_bombed += 8.0
                effective_risk = min(1.0, expected_bomb_risk * 2.0)
                overbomb_penalty = min(20.0, effective_risk * loss_if_bombed)
                if overbomb_penalty > 0.001:
                    components["premium_control_overbomb_risk"] = -overbomb_penalty
        closeout_block = _opponent_one_card_closeout_bonus(state, bot_id, cards, combo)
        if closeout_block > 0.001:
            components["block_closeout"] = closeout_block

    if not current_trick:
        control_pair = _full_house_control_pair_penalty(state, bot_id, cards, combo)
        if control_pair > 0.001:
            components["full_house_control_pair"] = -control_pair
        lead_score = _lead_option_score(state, bot_id, cards)
        ranked_terms, direct_terms = _lead_refinement_components(state, bot_id, cards, combo)
        # Finishing now uses ranking's 1000-point shortcut, with no refinements.
        components.update(_merge_lead_score_components(
            lead_score, ranked_terms if remaining else {}, direct_terms,
        ))
        lane_exposure = _lead_enemy_lane_exposure(state, bot_id, combo)
        if lane_exposure > 0.001:
            components["lead_enemy_lane_feed"] = -lane_exposure
        overreach_penalty = _lead_structure_overreach_penalty(hand, cards, combo, level_rank)
        if overreach_penalty > 0.001:
            components["lead_overreach"] = -overreach_penalty
        full_house_conservation = _lead_full_house_value_conservation_penalty(state, bot_id, cards, combo)
        if full_house_conservation > 0.001:
            components["preserve_high_full_house"] = -full_house_conservation
        trap_penalty = _lead_low_single_trap_penalty(hand, cards, level_rank)
        if trap_penalty > 0.001:
            components["low_single_trap"] = -trap_penalty
        escape_bonus = _lead_low_single_escape_bonus(hand, cards, level_rank)
        escape_bonus *= _lead_low_single_escape_context_scale(state, bot_id, cards, combo)
        if escape_bonus > 0.001:
            components["shed_low_single"] = escape_bonus
        initiative_penalty = _lead_single_initiative_penalty(state, bot_id, cards, combo)
        if initiative_penalty > 0.001:
            components["keep_initiative_shape"] = -initiative_penalty
        if getattr(_CORE_LOCAL, "legacy_heuristics", False):
            overlap_low_single_bonus = _lead_overlap_run_low_single_bonus(state, bot_id, hand, cards, level_rank)
            if abs(overlap_low_single_bonus) > 0.001:
                components["overlap_run_low_single"] = overlap_low_single_bonus

    if depth >= 2 and remaining:
        # The old implementation ranked every possible lead only to learn whether
        # the entire remaining hand is one legal combo. This direct check is
        # equivalent and avoids a nested heuristic search for every candidate.
        if _can_play_all(remaining, level_rank, config, None):
            finish_bonus = 12.0
            if combo["type"] == "single":
                rank_value = combo.get("rank_value", 0)
                if rank_value < 80:
                    finish_bonus = 2.5
                elif rank_value < 90:
                    finish_bonus = 5.5
                else:
                    finish_bonus = 8.0
            elif combo["type"] == "pair":
                finish_bonus = 8.0
            components["lead_finish_bonus"] = finish_bonus

    if combo["type"] in BOMB_TYPES or not current_trick:
        tail = _retained_bomb_takeover_profile(state, bot_id, cards, combo)
        if tail["risk"] > 0.001:
            # These rewards assume that taking this trick buys useful future
            # turns. A retained finishing bomb defeats that assumption even
            # when it is smaller than our current bomb or our reserve bomb.
            tempo_terms = dict(components)
            if not current_trick:
                for name in ("lead_retake_stock", "lead_reentry"):
                    tempo_terms[name] = direct_terms.get(name, 0.0)
            tempo_credit = sum(max(0.0, tempo_terms.get(name, 0.0)) for name in (
                "seize_tempo", "bomb_short_enemy_block", "bomb_stall_escape",
                "bomb_shape_upgrade", "bomb_teammate_handoff", "opp_block",
                "structured_runout_bomb_takeover", "lead_finish_bonus",
                "lead_retake_stock", "lead_reentry",
            ))
            components["retained_bomb_tempo_discount"] = -tempo_credit * tail["risk"]
            if not current_trick:
                components["retained_bomb_finish_risk"] = -tail["penalty"]

    if _bomb_closeout_stress_risk(state, bot_id, combo, remaining):
        # Reserve at most six heuristic points for an uncovered counterexample.
        # This robustness haircut is deliberately separate from expected bomb
        # frequency, MCTS sample counts and win-rate statistics.
        credit = sum(max(0.0, components.get(name, 0.0)) for name in (
            "bomb_closeout_ev", "lead_finish_bonus", "seize_tempo", "opp_block",
        ))
        components["overbomb_closeout_stress"] = -min(6.0, credit * 0.25)
    components["total"] = sum(components.values())
    return components


def _bot_score_components(
    state: Dict, bot_id: str, cards: Optional[List[int]], depth: int
) -> Dict[str, float]:
    eval_cache = state.setdefault("_ai_eval_cache", {})
    component_cache = eval_cache.setdefault("bot_score_components", {})
    cache_key = _bot_component_cache_key(state, bot_id, cards, depth)
    cached = component_cache.get(cache_key)
    if cached is not None and not cached.get("anytime_partial"):
        return dict(cached)
    component_cache.pop(cache_key, None)
    if _blacklist_separate_value(state) and not _blacklist_value_mode():
        with _blacklist_value_scoring():
            components = _bot_score_components(state, bot_id, cards, depth)
        penalties = _blacklist_action_components(state, bot_id, cards, components)
        components.update(penalties)
        components["total"] += sum(penalties.values())
        if _deadline_expired():
            components["anytime_partial"] = 1.0
        if not components.get("anytime_partial") and not _deadline_expired():
            component_cache[_bot_component_cache_key(state, bot_id, cards, depth)] = dict(components)
        return components
    components = _compute_bot_score_components(state, bot_id, cards, depth)
    if cards and not components.get("anytime_partial"):
        for base in _bomb_closeout_bases(state, bot_id, cards):
            base_components = _bot_score_components(state, bot_id, base, depth)
            if base_components.get("anytime_partial"):
                components["anytime_partial"] = 1.0
                break
            # Reconcile only comparable allocations, without globally raising
            # bomb/wildcard weights or changing the value of passing.
            floor = base_components["total"] + 0.5 * (len(cards) - len(base))
            gain = max(0.0, floor - components["total"])
            if gain:
                components["bomb_closeout_upgrade"] = components.get("bomb_closeout_upgrade", 0.0) + gain
                components["total"] += gain
    if _deadline_expired():
        components["anytime_partial"] = 1.0
    if not components.get("anytime_partial"):
        component_cache[cache_key] = dict(components)
    return components


def _bot_finalist_score_components(
    state: Dict,
    bot_id: str,
    cards: Optional[List[int]],
    depth: int,
    bounded: bool,
) -> Dict[str, float]:
    """Score one finalist without letting its decomposition consume the turn."""
    had_mode = hasattr(_CORE_LOCAL, "bounded_finalist_scoring")
    previous_mode = getattr(_CORE_LOCAL, "bounded_finalist_scoring", False)
    if bounded:
        _CORE_LOCAL.bounded_finalist_scoring = True
    try:
        return _bot_score_components(state, bot_id, cards, depth)
    finally:
        if had_mode:
            _CORE_LOCAL.bounded_finalist_scoring = previous_mode
        elif hasattr(_CORE_LOCAL, "bounded_finalist_scoring"):
            delattr(_CORE_LOCAL, "bounded_finalist_scoring")


def _bot_score_play(state: Dict, bot_id: str, cards: Optional[List[int]], depth: int) -> float:
    return _bot_score_components(state, bot_id, cards, depth).get("total", -999.0)


def _should_keep_structural_upgrade_bomb(
    state: Dict,
    player_id: str,
    cards: List[int],
    non_bomb_options: Optional[List[List[int]]] = None,
) -> bool:
    current_trick = state.get("current_trick")
    if not current_trick or not cards:
        return False
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") in BOMB_TYPES:
        return False

    pdata = state["players"].get(player_id)
    if not pdata:
        return False
    hand = pdata.get("hand", [])
    if not hand or len(cards) >= len(hand):
        return False

    level_rank = state["level_rank"]
    config = state.get("config", {})
    hand_map = _map_hand_by_id(hand)
    play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
    combo = _evaluate_combo(play_cards, level_rank, config)
    if not combo:
        return False

    if combo.get("type") == "straight_flush" and current_combo.get("type") == "straight":
        if not non_bomb_options:
            return False
        if not combo.get("uses_wild"):
            # Keep the natural structural realization in the candidate set. The
            # detailed scorer can still reject it, but pruning here would defeat
            # Top-K physical action coverage.
            return True
        remaining = _remove_cards(hand, cards)
        remaining_turns = _hand_decomposition_summary(remaining, level_rank).get("turns", float(len(remaining)))
        remaining_strength = _hand_strength_score(remaining, level_rank)
        card_set = set(cards)
        for option in non_bomb_options:
            option_cards = [hand_map[cid] for cid in option if cid in hand_map]
            option_combo = _evaluate_combo(option_cards, level_rank, config)
            if not option_combo or option_combo.get("type") != "straight":
                continue
            if len(option) != len(cards):
                continue
            if option_combo.get("high_value", 0) > combo.get("high_value", 0):
                continue
            # Treat a straight flush as a structural upgrade when it is effectively
            # the same lane with one off-suit card upgraded into a bomb.
            if len(card_set.intersection(option)) < len(cards) - 1:
                continue
            option_remaining = _remove_cards(hand, option)
            option_turns = _hand_decomposition_summary(option_remaining, level_rank).get(
                "turns", float(len(option_remaining))
            )
            option_strength = _hand_strength_score(option_remaining, level_rank)
            if remaining_turns <= option_turns + 0.35 and remaining_strength + 0.35 >= option_strength:
                return True
        return False

    if combo.get("type") != "bomb" or not combo.get("uses_wild"):
        return False

    # Only keep low-rank promotion bombs. High natural-value bombs should still
    # stay heavily filtered unless no clean non-bomb response exists.
    if combo.get("rank_value", 99) > _point_order_value(7, level_rank):
        return False

    counts_before = _rank_count_map(hand, level_rank)
    promoted_ranks = set()
    for card in play_cards:
        if _is_joker(card) or _is_wild(card, level_rank):
            continue
        rank = card.get("rank")
        if rank is None:
            continue
        promoted_ranks.add(rank)
    if not any(3 <= counts_before.get(rank, 0) < 4 for rank in promoted_ranks):
        return False

    # If the natural same-type answer spends a premium control lane such as a
    # level pair/trips, keep the promoted low-rank bomb available for search.
    if current_combo.get("type") in ("pair", "three") and non_bomb_options:
        premium_same_type_response = False
        for option in non_bomb_options:
            option_cards = [hand_map[cid] for cid in option if cid in hand_map]
            option_combo = _evaluate_combo(option_cards, level_rank, config)
            if not option_combo or option_combo.get("type") != current_combo.get("type"):
                continue
            if not _cards_use_special_material(option_cards, level_rank):
                continue
            if _combo_numeric_value(option_combo) >= 80:
                premium_same_type_response = True
                break
        if premium_same_type_response:
            return True

    remaining = _remove_cards(hand, cards)
    if not remaining:
        return True

    before_summary = _hand_decomposition_summary(hand, level_rank)
    after_summary = _hand_decomposition_summary(remaining, level_rank)
    before_strength = _hand_strength_score(hand, level_rank)
    after_strength = _hand_strength_score(remaining, level_rank)
    before_control = _control_card_score(hand, level_rank)
    after_control = _control_card_score(remaining, level_rank)
    shape_score = _shape_transition_score(hand, cards, level_rank)
    fragment_penalty = _group_fragment_penalty(hand, cards, level_rank, combo)
    control_break = _control_group_break_penalty(hand, cards, level_rank)

    future_turn_gain = before_summary.get("turns", float(len(hand))) - after_summary.get("turns", float(len(remaining)))
    low_single_gain = before_summary.get("low_singles", 0.0) - after_summary.get("low_singles", 0.0)
    grouped_gain = after_summary.get("group_turns", 0.0) - before_summary.get("group_turns", 0.0)
    strength_delta = after_strength - before_strength
    control_delta = after_control - before_control

    upgrade_score = 0.0
    upgrade_score += future_turn_gain * 1.55
    upgrade_score += low_single_gain * 1.1
    upgrade_score += grouped_gain * 1.8
    upgrade_score += strength_delta * 1.15
    upgrade_score += control_delta * 2.2
    upgrade_score += max(-1.5, shape_score) * 0.45
    upgrade_score -= fragment_penalty * 0.35
    upgrade_score -= control_break * 0.7

    return upgrade_score >= 2.4 and control_delta >= -0.2


def _straight_flush_structural_upgrade_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    current_trick = state.get("current_trick")
    if not current_trick or combo.get("type") != "straight_flush":
        return 0.0
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") != "straight":
        return 0.0

    pdata = state["players"].get(player_id)
    if not pdata:
        return 0.0
    hand = pdata.get("hand", [])
    if not hand or len(cards) >= len(hand):
        return 0.0

    level_rank = state["level_rank"]
    config = state.get("config", {})
    hand_map = _map_hand_by_id(hand)
    remaining = _remove_cards(hand, cards)
    remaining_turns = _hand_decomposition_summary(remaining, level_rank).get("turns", float(len(remaining)))
    remaining_strength = _hand_strength_score(remaining, level_rank)
    current_card_set = set(cards)

    best_bonus = 0.0
    for option in _list_straight_options(hand, level_rank, current_combo.get("high_value", 0)):
        option_cards = [hand_map[cid] for cid in option if cid in hand_map]
        option_combo = _evaluate_combo(option_cards, level_rank, config)
        if not option_combo or option_combo.get("type") != "straight":
            continue
        if len(option) != len(cards):
            continue
        if option_combo.get("high_value", 0) > combo.get("high_value", 0):
            continue
        if len(current_card_set.intersection(option)) < len(cards) - 1:
            continue

        option_remaining = _remove_cards(hand, option)
        option_turns = _hand_decomposition_summary(option_remaining, level_rank).get(
            "turns", float(len(option_remaining))
        )
        option_strength = _hand_strength_score(option_remaining, level_rank)
        if remaining_turns > option_turns + 0.35 or remaining_strength + 0.35 < option_strength:
            continue

        bonus = 18.0
        bonus += max(0.0, option_turns - remaining_turns) * 3.5
        bonus += max(0.0, remaining_strength - option_strength) * 1.4
        if combo.get("high_value", 0) == option_combo.get("high_value", 0):
            bonus += 3.0
        best_bonus = max(best_bonus, bonus)
    return best_bonus


def _short_enemy_pressure_bomb_options(state: Dict, player_id: str) -> List[List[int]]:
    current_trick = state.get("current_trick")
    if not current_trick:
        return []
    current_combo = current_trick.get("combo") or {}
    if current_combo.get("type") in BOMB_TYPES:
        return []

    leader = _active_enemy_leader(state, player_id)
    if leader is None:
        return []
    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if current_combo.get("type") not in ("full_house", "straight", "three_pairs", "steel_plate"):
        return []
    runout_pressure = _structured_enemy_runout_pressure(state, leader, current_combo)
    if leader_left > 4 and runout_pressure <= 0.0:
        return []

    hand = state["players"].get(player_id, {}).get("hand", [])
    if not hand:
        return []

    level_rank = state["level_rank"]
    config = state.get("config", {})
    hand_map = _map_hand_by_id(hand)
    options = _list_bomb_options(hand, level_rank, current_combo, config)
    if not options:
        return []

    entries = []
    minimal = _minimal_bomb_response(hand, level_rank, current_combo, config)
    minimal_key = tuple(sorted(minimal)) if minimal else None
    for cards in _dedupe_card_sets(options):
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_combo(play_cards, level_rank, config)
        if not combo or combo.get("type") not in BOMB_TYPES:
            continue
        remaining = _remove_cards(hand, cards)
        natural = 1 if not _cards_use_special_material(play_cards, level_rank) else 0
        finish_push = 0.0
        if not remaining:
            finish_push += 3.0
        elif len(remaining) <= 4:
            finish_push += 1.2
        elif _estimated_turns_to_finish(remaining, level_rank) <= 2.2:
            finish_push += 0.6
        entries.append(
            (
                cards,
                combo,
                tuple(sorted(cards)) == minimal_key,
                natural,
                finish_push,
            )
        )

    if not entries:
        return []

    entries.sort(
        key=lambda item: (
            item[2],
            item[3],
            _bomb_tier(item[1]),
            _combo_numeric_value(item[1]),
            item[4],
            -len(item[0]),
            _cards_key(item[0]),
        ),
        reverse=True,
    )

    chosen: List[List[int]] = []
    seen = set()
    for cards, _combo, is_minimal, natural, _finish_push in entries:
        key = tuple(cards)
        if key in seen:
            continue
        if is_minimal or natural:
            chosen.append(cards)
            seen.add(key)

    if not chosen:
        chosen.append(entries[0][0])
        seen.add(tuple(entries[0][0]))

    for cards, _combo, _is_minimal, _natural, _finish_push in entries:
        key = tuple(cards)
        if key in seen:
            continue
        chosen.append(cards)
        seen.add(key)
        if len(chosen) >= 4:
            break
    return chosen


def _best_short_enemy_pressure_bomb_score_result(
    state: Dict, player_id: str, depth: int
) -> Tuple[Optional[float], bool]:
    options = _short_enemy_pressure_bomb_options(state, player_id)
    if _deadline_expired():
        return None, False
    return _best_complete_option_score(state, player_id, options, max(1, depth))


def _best_short_enemy_pressure_bomb_score(state: Dict, player_id: str, depth: int) -> Optional[float]:
    score, complete = _best_short_enemy_pressure_bomb_score_result(state, player_id, depth)
    return score if complete else None


def _premium_control_overbomb_pressure(
    state: Dict,
    player_id: str,
    ordinary_options: List[List[int]],
) -> float:
    """Estimate when a premium ordinary reply is itself a fragile takeover.

    The overbomb filter normally gives a clean non-bomb reply priority over a
    low bomb.  That prior is too strong when the ordinary reply is a level
    pair/triple, the teammate has no public backstop for the resulting top
    play, and an opponent still has a live bomb chance.  Return the same
    conservative expected loss used by detailed scoring so the low bomb keeps
    enough priority to be compared on its merits.
    """
    current_trick = state.get("current_trick")
    if not current_trick or not ordinary_options:
        return 0.0
    leader = current_trick.get("player_id")
    if leader is None or _team_of(state, leader) == _team_of(state, player_id):
        return 0.0

    hand = state["players"].get(player_id, {}).get("hand", [])
    hand_map = _map_hand_by_id(hand)
    level_rank = state["level_rank"]
    config = state.get("config", {})
    opp_ids = [
        pid for pid in state.get("turn_order", [])
        if _team_of(state, pid) != _team_of(state, player_id)
        and not state["players"].get(pid, {}).get("finished")
    ]
    if not opp_ids:
        return 0.0

    leader_left = len(state["players"].get(leader, {}).get("hand", []))
    if leader_left > 6:
        return 0.0
    best = 0.0
    for cards in ordinary_options:
        play_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_combo(play_cards, level_rank, config)
        if not combo or combo.get("type") not in ("pair", "three"):
            continue
        if _combo_numeric_value(combo) < PREMIUM_SINGLE_VALUE_MIN:
            continue
        if _teammate_backstop_confidence(state, player_id, combo) > 0.001:
            continue

        bomb_risk = 0.0
        for opp in opp_ids:
            belief = _public_reply_belief(state, player_id, opp, combo)
            if not belief.get("same_type_possible"):
                bomb_risk += belief.get("bomb", 0.0)
        if bomb_risk <= 0.001:
            continue

        response_cost = _response_material_cost(state, player_id, cards, combo)
        takeover_value = _takeover_opportunity_score(state, player_id, cards)
        loss_if_bombed = 12.0
        loss_if_bombed += min(18.0, response_cost * 0.9)
        loss_if_bombed += min(16.0, takeover_value * 0.7)
        if leader_left <= 6:
            loss_if_bombed += 8.0
        effective_risk = min(1.0, bomb_risk * 2.0)
        best = max(best, min(20.0, effective_risk * loss_if_bombed))
    return best


def _filter_overbomb_options(state: Dict, player_id: str, options: List[List[int]]) -> List[List[int]]:
    current_trick = state.get("current_trick")
    if not current_trick:
        return options
    if current_trick.get("combo", {}).get("type") in BOMB_TYPES:
        return options
    pdata = state["players"].get(player_id)
    if not pdata:
        return options
    hand = pdata.get("hand", [])
    if not hand:
        return options
    hand_map = _map_hand_by_id(hand)
    level_rank = state["level_rank"]
    config = state.get("config", {})
    leader = current_trick.get("player_id")
    leader_left = len(state["players"].get(leader, {}).get("hand", [])) if leader else 99
    current_combo = current_trick.get("combo") or {}
    pressure_bombs = _short_enemy_pressure_bomb_options(state, player_id)
    ordinary: List[List[int]] = []
    bombs: List[Tuple[List[int], Dict, int, bool]] = []
    has_structurally_clean_non_bomb = False
    pressure_keys = {tuple(sorted(cards)) for cards in pressure_bombs}
    for cards in options:
        combo_cards = [hand_map[cid] for cid in cards if cid in hand_map]
        combo = _evaluate_play_combo(state, combo_cards)
        if combo and combo["type"] in BOMB_TYPES:
            finish_push = len(cards) == len(hand)
            priority = 0 if finish_push or tuple(sorted(cards)) in pressure_keys else 3
            natural = not _cards_use_special_material(combo_cards, level_rank)
            bombs.append((cards, combo, priority, natural))
        else:
            ordinary.append(cards)
            if (combo and not has_structurally_clean_non_bomb
                    and (getattr(_CORE_LOCAL, "legacy_heuristics", False)
                         or not _breaks_bomb_shape(hand, cards, level_rank))):
                fragment_penalty = _group_fragment_penalty(hand, cards, level_rank, combo)
                control_break = _control_group_break_penalty(hand, cards, level_rank)
                shape_score = _shape_transition_score(hand, cards, level_rank)
                if (
                    fragment_penalty < 6.0
                    and control_break < 4.5
                    and shape_score > -4.0
                ) or _natural_structure_takeover_profile(
                    state, player_id, cards, combo,
                ).get("qualified"):
                    # Share the scorer's structural judgment. A natural run
                    # can temporarily split pairs/triples while keeping every
                    # bomb intact; coarse shape deltas must not erase that
                    # alternative and make a spare bomb look necessary.
                    has_structurally_clean_non_bomb = True
    if not bombs:
        return ordinary

    ranked_bombs: List[Tuple[List[int], Dict, int, bool]] = []
    for cards, combo, priority, natural in bombs:
        if priority > 0 and _critical_pair_three_bomb_bonus(state, player_id, cards, combo) > 0.0:
            priority = 0
        if priority > 0 and _should_keep_structural_upgrade_bomb(
            state, player_id, cards, non_bomb_options=ordinary
        ):
            priority = 1
        if (
            priority > 0
            and current_combo.get("type") == "straight"
            and combo.get("type") == "straight_flush"
            and natural
        ):
            priority = 1
        ranked_bombs.append((cards, combo, priority, natural))
    preserve_cover = _must_contest_structured_enemy_runout(state, player_id)
    reserve_tiers = (
        {
            _cards_key(cards): _remaining_bomb_cover_tier(state, player_id, cards)
            for cards, _combo, _priority, _natural in ranked_bombs
        }
        if preserve_cover
        else {}
    )
    ranked_bombs.sort(
        key=lambda item: (
            item[2],
            0 if item[3] else 1,
            -reserve_tiers.get(_cards_key(item[0]), 0),
            _bomb_tier(item[1]),
            _combo_numeric_value(item[1]),
            len(item[0]),
            _cards_key(item[0]),
        )
    )

    # Keep one representative per bomb class/tier ahead of deferred variants.
    # The ordinary response remains the default prior, but bombs are no longer
    # made unreachable before heuristic/MCTS scoring.
    representatives: List[List[int]] = []
    deferred: List[List[int]] = []
    seen_families = set()
    for cards, combo, _priority, _natural in ranked_bombs:
        family = (combo.get("type"), _bomb_tier(combo), combo.get("size"))
        if family in seen_families:
            deferred.append(cards)
            continue
        seen_families.add(family)
        representatives.append(cards)

    if ordinary and has_structurally_clean_non_bomb:
        penalties = state.setdefault("_ai_eval_cache", {}).setdefault("overbomb_soft_penalties", {})
        premium_pressure = _premium_control_overbomb_pressure(state, player_id, ordinary)
        soft_penalty = max(4.0, 18.0 - premium_pressure * 1.2)
        for cards, _combo, priority, _natural in ranked_bombs:
            if priority >= 3:
                penalties[(player_id, _cards_key(cards))] = soft_penalty

    if not ordinary:
        return representatives + deferred
    if (
        pressure_bombs
        and (
            leader_left <= 4
            or _must_contest_structured_enemy_runout(state, player_id)
        )
        and current_combo.get("type") in ("full_house", "straight", "three_pairs", "steel_plate")
        and not has_structurally_clean_non_bomb
    ):
        return representatives + ordinary + deferred
    return ordinary[:1] + representatives + ordinary[1:] + deferred


def _filter_overbomb_actions(state: Dict, player_id: str, actions: List[Dict]) -> List[Dict]:
    if not actions:
        return actions
    play_actions = [action for action in actions if action.get("type") == "play"]
    if not play_actions:
        return actions
    options = [action.get("card_ids", []) for action in play_actions]
    filtered_options = _filter_overbomb_options(state, player_id, options)
    by_cards = {
        tuple(action.get("card_ids", [])): action
        for action in play_actions
    }
    ordered = [
        by_cards[tuple(option)]
        for option in filtered_options
        if tuple(option) in by_cards
    ]
    ordered.extend(action for action in actions if action.get("type") != "play")
    return ordered


def _overbomb_soft_pruning_penalty(state: Dict, player_id: str, cards: List[int]) -> float:
    cache = state.get("_ai_eval_cache") or {}
    penalties = cache.get("overbomb_soft_penalties") or {}
    return float(penalties.get((player_id, _cards_key(cards)), 0.0))


def _shared_clean_single_relay_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
    features: Dict,
    teammate_can_retake: bool,
) -> float:
    """Let partners relay cheap singles without weakening grouped material."""
    current_trick = state.get("current_trick")
    current_combo = (current_trick or {}).get("combo") or {}
    if (
        not current_trick
        or combo.get("type") != "single"
        or current_combo.get("type") != "single"
        or len(cards) != 1
    ):
        return 0.0

    play_cards = features.get("play_cards") or []
    if len(play_cards) != 1 or _cards_use_special_material(play_cards, state["level_rank"]):
        return 0.0
    card = play_cards[0]
    card_value = _single_order_value(card, state["level_rank"])
    current_value = current_combo.get("rank_value", 0)
    margin = card_value - current_value
    if card_value > LOW_SINGLE_VALUE_MAX or margin <= 0 or margin > 6:
        return 0.0

    rank = card.get("rank")
    rank_count = features.get("before_counts", {}).get(rank, 0) if rank is not None else 0
    if rank_count <= 0 or rank_count > 2:
        return 0.0
    if features.get("fragment_penalty", 0.0) > 2.05 or features.get("control_break", 0.0) > 0.5:
        return 0.0

    # Rank counts miss straight and straight-flush material. Keep only physical
    # cards whose removal leaves the cheap residual structure nearly intact.
    hand = features.get("hand") or []
    hand_key = tuple(sorted(item["id"] for item in hand))
    residual_cache = state.setdefault("_ai_eval_cache", {}).setdefault(
        "quick_single_relay_residual",
        {},
    )
    before_key = (player_id, hand_key, ())
    after_key = (player_id, hand_key, tuple(sorted(cards)))
    if before_key not in residual_cache:
        residual_cache[before_key] = _CORE._materialization_residual_score(
            hand,
            [],
            state["level_rank"],
        )
    if after_key not in residual_cache:
        residual_cache[after_key] = _CORE._materialization_residual_score(
            hand,
            cards,
            state["level_rank"],
        )
    residual_loss = residual_cache[before_key] - residual_cache[after_key]
    if residual_loss > 5.5:
        return 0.0

    teammate = _teammate_of(state, player_id)
    leader = current_trick.get("player_id")
    if leader == teammate:
        teammate_left = len(state["players"].get(teammate, {}).get("hand", [])) if teammate else 99
        next_player = _next_active_after(state, player_id)
        next_enemy_left = (
            len(state["players"].get(next_player, {}).get("hand", []))
            if next_player and _team_of(state, next_player) != _team_of(state, player_id)
            else 99
        )
        low_lead_ceiling = _point_order_value(8, state["level_rank"])
        low_reply_ceiling = _point_order_value(9, state["level_rank"])
        if (
            teammate_left <= 1
            or current_value > low_lead_ceiling
            or card_value > low_reply_ceiling
            or margin > 2
            or rank_count != 1
            or residual_loss > 2.5
            or next_enemy_left <= 5
        ):
            return 0.0
        bonus = 7.0 + max(0.0, 3 - margin) * 0.8
        if len(hand) <= 3:
            bonus += 8.0
        elif len(hand) <= 7:
            bonus += 2.0
        return bonus

    if teammate_can_retake and leader and _team_of(state, leader) != _team_of(state, player_id):
        bonus = 4.0 + max(0.0, 6 - margin) * 0.25
        if len(hand) <= 6:
            bonus += 2.5
        return bonus
    return 0.0


def _shared_cheap_bomb_takeover_bonus(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
) -> float:
    """Return the canonical low-bomb takeover value for both score tiers."""
    current_trick = state.get("current_trick")
    current_combo = (current_trick or {}).get("combo") or {}
    if (
        not current_trick
        or combo.get("type") not in BOMB_TYPES
        or current_combo.get("type") != "single"
        or current_combo.get("rank_value", 0) < TOP_SINGLE_VALUE_MIN
    ):
        return 0.0

    hand = state["players"].get(player_id, {}).get("hand", [])
    minimal = _minimal_bomb_response(
        hand,
        state["level_rank"],
        current_combo,
        state.get("config", {}),
    )
    if minimal is None or tuple(sorted(minimal)) != tuple(sorted(cards)):
        return 0.0

    low_bomb_anchor = _point_order_value(3, state["level_rank"])
    if combo.get("type") == "bomb":
        rank_pressure = max(0.0, combo.get("rank_value", low_bomb_anchor) - low_bomb_anchor)
    else:
        rank_pressure = 6.0 + _bomb_tier(combo) * 1.5
    if rank_pressure > 2.5:
        return 0.0
    return 4.5 - rank_pressure * 1.2


def _shared_response_tactical_components(
    state: Dict,
    player_id: str,
    cards: List[int],
    combo: Dict,
    features: Dict,
) -> Dict[str, float]:
    """Tactical response rules used unchanged by quick and detailed scoring."""
    current_trick = state.get("current_trick") or {}
    current_combo = current_trick.get("combo") or {}
    cache = state.setdefault("_ai_eval_cache", {}).setdefault(
        "shared_response_tactical_components",
        {},
    )
    cache_key = (
        player_id,
        _blacklist_value_mode(),
        bool(getattr(_CORE_LOCAL, "legacy_heuristics", False)),
        tuple(sorted(card["id"] for card in features.get("hand", []))),
        state.get("current_turn"),
        int(state.get("pass_count", 0)),
        _public_history_signature(state),
        current_trick.get("player_id"),
        current_combo.get("type"),
        current_combo.get("rank_value"),
        current_combo.get("high_value"),
        tuple(current_trick.get("cards") or ()),
        _cards_key(cards),
        _response_soft_pruning_penalty(state, player_id, cards),
        _overbomb_soft_pruning_penalty(state, player_id, cards),
        tuple(
            (
                pid,
                len(state["players"].get(pid, {}).get("hand", [])),
                bool(state["players"].get(pid, {}).get("finished")),
            )
            for pid in state.get("turn_order", [])
        ),
    )
    cached = cache.get(cache_key)
    if cached is not None:
        return dict(cached)

    components: Dict[str, float] = {}
    control_pair = _full_house_control_pair_penalty(state, player_id, cards, combo)
    if control_pair > 0.001:
        components["full_house_control_pair"] = -control_pair
    closeout = _bomb_response_closeout_bonus(
        state, player_id, cards, combo, features.get("remaining") or [],
    )
    if closeout > 0.001:
        components["bomb_closeout_ev"] = closeout
    teammate = _teammate_of(state, player_id)
    teammate_play = (state.get("trick_plays") or {}).get(teammate) if teammate else None
    teammate_can_retake = False
    if teammate_play and teammate_play != "pass":
        retake_cache = state.setdefault("_ai_eval_cache", {}).setdefault(
            "teammate_retake_lane",
            {},
        )
        retake_key = (
            player_id,
            bool(getattr(_CORE_LOCAL, "legacy_heuristics", False)),
            tuple(current_trick.get("cards") or []),
            (tuple(
                card["id"]
                for card in state["players"].get(teammate, {}).get("hand", [])
            ) if state.get("_ai_sampled_world") and getattr(_CORE_LOCAL, "legacy_heuristics", False)
             else _heuristic_score_cache_key(state, player_id, 0)),
        )
        if retake_key not in retake_cache:
            retake_cache[retake_key] = _teammate_can_retake_current_lane(state, player_id)
        teammate_can_retake = bool(retake_cache[retake_key])

    relay = _shared_clean_single_relay_bonus(
        state,
        player_id,
        cards,
        combo,
        features,
        teammate_can_retake,
    )
    if relay > 0.001:
        components["clean_single_relay"] = relay

    critical_bomb = _critical_pair_three_bomb_bonus(state, player_id, cards, combo)
    if critical_bomb > 0.001:
        components["critical_bomb_takeover"] = critical_bomb

    cheap_bomb = _shared_cheap_bomb_takeover_bonus(state, player_id, cards, combo)
    if cheap_bomb > 0.001:
        components["cheap_bomb_takeover"] = cheap_bomb
    if combo.get("type") in BOMB_TYPES:
        multi_bomb = _multi_bomb_takeover_profile(state, player_id)
        if multi_bomb and tuple(sorted(cards)) == multi_bomb["cards"]:
            components["multi_bomb_tempo"] = multi_bomb["tempo"]
    if combo.get("type") in BOMB_TYPES and len(features.get("remaining") or []) > 2:
        teammate_control = _safe_teammate_control_wait_probability(state, player_id)
        if teammate_control > 0.001:
            components["save_bomb_for_teammate"] = -teammate_control * (7.5 + _bomb_tier(combo) * 1.8)

    lane_pressure = _enemy_lane_control_pressure(state, player_id)
    if lane_pressure > 0.001:
        if combo.get("type") == current_combo.get("type"):
            # Clean same-type control takes precedence over breaking a group.
            damage = features.get("fragment_penalty", 0.0) + features.get("control_break", 0.0)
            components["interrupt_enemy_lane"] = lane_pressure * max(0.2, 1.0 - damage * 0.12)
        elif combo.get("type") in BOMB_TYPES:
            minimal = _minimal_bomb_response(features["hand"], state["level_rank"],
                                            current_combo, state.get("config", {}))
            if minimal and _cards_key(cards) == _cards_key(minimal):
                components["interrupt_enemy_lane"] = lane_pressure * 0.55

    big_joker_takeover = _big_joker_single_takeover_bonus(
        state,
        player_id,
        cards,
        combo,
    )
    if big_joker_takeover > 0.001:
        components["big_joker_takeover"] = big_joker_takeover
    if (combo.get("type") == "single"
            and combo.get("rank_value") == 100
            and _can_save_big_joker(state, player_id)):
        components["save_big_joker_control"] = -8.0

    single_pressure = _short_enemy_single_pressure(state, player_id)
    if single_pressure > 0.001:
        components["short_single_control"] = single_pressure

    last_defender_joker = _last_defender_level_single_joker_takeover_bonus(
        state,
        player_id,
        cards,
        combo,
    )
    if last_defender_joker > 0.001:
        # Both rewards describe the same takeover, not two separate benefits.
        components["last_defender_joker_takeover"] = max(
            0.0, last_defender_joker - big_joker_takeover
        )

    leader = current_trick.get("player_id")
    if (
        combo.get("type") in BOMB_TYPES
        and leader
        and _team_of(state, leader) != _team_of(state, player_id)
    ):
        if _layered_bomb_intercept_context(state, player_id) and _remaining_bomb_cover_tier(
            state, player_id, cards
        ) > 0:
            components["layered_bomb_intercept"] = 12.0
        runout_pressure = _structured_enemy_runout_pressure(
            state,
            leader,
            current_combo,
        )
        if runout_pressure > 0.001:
            components["structured_runout_bomb_takeover"] = runout_pressure

    natural_structure = _natural_structure_takeover_profile(
        state,
        player_id,
        cards,
        combo=combo,
        features=features,
    )
    if natural_structure.get("qualified"):
        components["natural_structure_takeover"] = float(len(cards))

    double_down_pressure = _enemy_double_down_closeout_pressure(state, player_id)
    if double_down_pressure > 0.001:
        immediate_backstop = _immediate_teammate_backstop_confidence(
            state,
            player_id,
            current_combo,
        )
        effective_pressure = double_down_pressure * max(0.18, 1.0 - immediate_backstop)
        components["deny_enemy_double_down"] = effective_pressure * 0.75

    safe_overtake = _teammate_safe_overtake_profile(state, player_id, cards, combo)
    if safe_overtake.get("qualified") and safe_overtake.get("bonus", 0.0) > 0.001:
        components["safe_teammate_overtake"] = safe_overtake["bonus"]

    lane_deference = _teammate_lane_deference_penalty(state, player_id, cards, combo)
    if lane_deference > 0.001 and relay <= 0.001:
        components["defer_teammate_lane"] = -lane_deference

    components.update(_next_opponent_closeout_response(state, player_id, cards, combo))

    if not _blacklist_value_mode():
        components.update({
            BLACKLIST_COMPONENTS[name]: -penalty
            for name, penalty in _candidate_blacklist_penalties(
                state, player_id, cards, relay_bonus=relay,
            ).items()
        })

    tail = _retained_bomb_takeover_profile(state, player_id, cards, combo)
    if tail["risk"] > 0.001:
        components["retained_bomb_finish_risk"] = -tail["penalty"]

    cache[cache_key] = dict(components)
    return components


def _quick_candidate_score(state: Dict, player_id: str, cards: Optional[List[int]]) -> float:
    if _blacklist_separate_value(state) and not _blacklist_value_mode():
        with _blacklist_value_scoring():
            value = _compute_quick_candidate_score(state, player_id, cards)
        return value + sum(_blacklist_action_components(state, player_id, cards).values())
    return _compute_quick_candidate_score(state, player_id, cards)


def _compute_quick_candidate_score(state: Dict, player_id: str, cards: Optional[List[int]]) -> float:
    current_trick = state.get("current_trick")
    if not cards:
        return sum(_shared_pass_tactical_components(state, player_id).values())

    features = _candidate_features(state, player_id, cards)
    hand = features["hand"]
    play_cards = features["play_cards"]
    combo = features["combo"]
    if not combo:
        return -999.0
    if len(cards) == len(hand):
        return 1000.0
    if not current_trick:
        return _lead_cheap_option_score(state, player_id, cards, combo)

    base_by_type = {
        "single": 7.0,
        "pair": 8.0,
        "three": 9.0,
        "full_house": 10.0,
        "straight": 10.0,
        "three_pairs": 10.5,
        "steel_plate": 11.0,
        "bomb": -10.0,
        "straight_flush": -13.0,
        "heavenly": -16.0,
    }
    score = base_by_type.get(combo.get("type"), 0.0)
    special_material = _cards_use_special_material(play_cards, state["level_rank"])
    score += len(cards) * 0.35
    score -= _combo_numeric_value(combo) * 0.02
    score -= features["fragment_penalty"] * 1.4
    score -= features["control_break"] * 1.2
    if special_material:
        score -= 2.5
        wild_count = sum(1 for card in play_cards if _is_wild(card, state["level_rank"]))
        score -= wild_count * 2.0
        if wild_count and any(count >= 3 for count in features["after_counts"].values()):
            # Keep a wildcard attached to a surviving natural triple: together
            # they still form a bomb, which is much more valuable than a routine
            # compound response.
            score -= 10.0
        if len(hand) >= 24:
            score -= 5.0
    shared_response = _shared_response_tactical_components(
        state,
        player_id,
        cards,
        combo,
        features,
    )
    score += sum(shared_response.values())
    for base in _bomb_closeout_bases(state, player_id, cards):
        score = max(score, _quick_candidate_score(state, player_id, base)
                    + 0.5 * (len(cards) - len(base)))
    return score


def _shortlist_scoring_options(
    state: Dict,
    player_id: str,
    options: List[List[int]],
    limit: int,
) -> List[List[int]]:
    """Cheaply retain the strongest option of each type, then fill by pre-score."""
    if len(options) <= limit:
        return list(options)
    scored: List[Tuple[float, str, List[int]]] = []
    for cards in options:
        combo = _candidate_features(state, player_id, cards).get("combo")
        if not combo:
            continue
        scored.append((_quick_candidate_score(state, player_id, cards), combo.get("type", ""), cards))
    if not scored:
        return list(options[:limit])

    best_by_type: Dict[str, Tuple[float, str, List[int]]] = {}
    for entry in scored:
        existing = best_by_type.get(entry[1])
        if existing is None or entry[0] > existing[0]:
            best_by_type[entry[1]] = entry
    selected: List[List[int]] = []
    seen = set()
    for _score, _combo_type, cards in sorted(best_by_type.values(), key=lambda item: item[0], reverse=True):
        if len(selected) >= limit:
            break
        key = _cards_key(cards)
        if key not in seen:
            seen.add(key)
            selected.append(cards)
    for _score, _combo_type, cards in sorted(scored, key=lambda item: item[0], reverse=True):
        if len(selected) >= limit:
            break
        key = _cards_key(cards)
        if key not in seen:
            seen.add(key)
            selected.append(cards)
    return selected


def _bot_select_play(
    state: Dict,
    bot_id: str,
    depth: int,
    deadline: Optional[float] = None,
) -> Optional[List[int]]:
    legal = GuandanGame.get_legal_actions(state, bot_id)
    if "play" not in legal:
        return None
    hand = state["players"][bot_id]["hand"]
    current_trick = state.get("current_trick")
    current_combo = current_trick["combo"] if current_trick else None
    if hand and _can_play_all(hand, state["level_rank"], state.get("config", {}), current_combo):
        return [card["id"] for card in hand]
    options = _list_hint_options(state, bot_id)
    is_lead = not bool(current_trick)
    if is_lead:
        _prepare_hand_route_scores(state, bot_id, options, deadline)
    config = state.get("config", {})
    deep_limit = max(
        4,
        int(config.get("bot_heuristic_deep_candidate_limit", 10)),
    )
    current_type = (current_trick or {}).get("combo", {}).get("type")
    bounded_hand_threshold = max(
        1,
        int(config.get("bot_heuristic_bounded_hand_threshold", 24)),
    )
    single_bounded_hand_threshold = max(
        1,
        int(config.get("bot_heuristic_single_bounded_hand_threshold", 18)),
    )
    compound_bounded_hand_threshold = max(
        1,
        int(config.get("bot_heuristic_compound_bounded_hand_threshold", 23)),
    )
    runner_bounded_hand_threshold = max(
        1,
        int(config.get("bot_heuristic_runner_bounded_hand_threshold", 18)),
    )
    teammate = _teammate_of(state, bot_id)
    teammate_finished = bool(
        teammate and state["players"].get(teammate, {}).get("finished")
    )
    scoring_deadline = _current_deadline(deadline)
    soft_deadline = state.get("_ai_eval_cache", {}).get("heuristic_soft_deadline")
    if soft_deadline is not None:
        scoring_deadline = (min(scoring_deadline, soft_deadline)
                            if scoring_deadline is not None else soft_deadline)
    remaining_budget = _deadline_remaining(scoring_deadline)
    bounded_budget = max(0.0, float(config.get("bot_heuristic_bounded_time_ms", 350))) / 1000.0
    compound_response_types = {
        "pair",
        "three",
        "full_house",
        "straight",
        "three_pairs",
        "steel_plate",
        "bomb",
        "straight_flush",
        "heavenly",
    }
    bounded_response = bool(
        remaining_budget is not None and remaining_budget <= bounded_budget
        and not is_lead
        and (
            len(hand) >= bounded_hand_threshold
            or (
                current_type == "single"
                and len(hand) >= single_bounded_hand_threshold
            )
            or (
                current_type in compound_response_types
                and len(hand) >= compound_bounded_hand_threshold
            )
            or (
                teammate_finished
                and len(hand) >= runner_bounded_hand_threshold
            )
        )
    )
    # Response ranking happens before finalist scoring, so it must share the
    # same bounded-mode decision. Otherwise a full-hand decomposition can spend
    # the entire turn while merely ordering the candidates.
    bounded_response_ranking = bool(
        bounded_response
        and len(hand) >= bounded_hand_threshold
        and current_type in {"full_house", "straight", "three_pairs", "steel_plate"}
    )
    state.setdefault("_ai_eval_cache", {})["bounded_response_ranking"] = bounded_response_ranking
    if current_trick and current_trick["combo"]["type"] in BOMB_TYPES:
        bomb_frontier = _bomb_response_frontier(state, bot_id)
        if bomb_frontier:
            options = bomb_frontier
    elif current_trick:
        options = _rank_response_options(state, bot_id, options)
    else:
        options = _rank_lead_options(state, bot_id, options, deadline=deadline)
    options = _filter_overbomb_options(state, bot_id, options)
    if not options:
        return None
    if bounded_response:
        options = _shortlist_scoring_options(
            state,
            bot_id,
            options,
            deep_limit,
        )
    current_trick = state.get("current_trick")
    candidates: List[Optional[List[int]]] = options[:]
    if (
        current_trick
        and "pass" in legal
        and not _must_contest_short_enemy_as_last_defender(state, bot_id)
        and not _must_contest_structured_enemy_runout(state, bot_id)
    ):
        candidates.append(None)
    # Establish a legal, cheap incumbent before detailed scoring. This makes the
    # selector genuinely anytime: an expired budget still returns a deliberate
    # play/pass choice rather than forcing another expensive minimum batch.
    quick_scores: Dict[Optional[Tuple[int, ...]], float] = {}

    def quick_score(cand: Optional[List[int]]) -> float:
        key = None if cand is None else _cards_key(cand)
        if key not in quick_scores:
            quick_scores[key] = _quick_candidate_score(state, bot_id, cand)
        return quick_scores[key]

    incumbent = max(candidates, key=quick_score)
    if is_lead:
        control_challenger = _hand_route_control_challenger(state, bot_id, incumbent, options)
        if control_challenger is not None:
            # Compare the whole-hand alternative even when only the minimum
            # finalist batch fits. It also supplies the expired-budget fallback.
            incumbent = control_challenger
    ordered_candidates = [incumbent]
    remaining_candidates = [cand for cand in candidates if cand != incumbent]
    if current_trick:
        # A response decision is incomplete unless the detailed stage compares
        # its best play with passing. Schedule pass immediately after the cheap
        # incumbent, then use the quick score to spend the remaining finalist
        # budget on the most plausible alternatives first.
        if None in remaining_candidates:
            remaining_candidates.remove(None)
            ordered_candidates.append(None)
        remaining_candidates.sort(
            key=quick_score,
            reverse=True,
        )
    else:
        remaining_candidates.sort(key=quick_score, reverse=True)
        # In a deep opening the cheap score favors shedding several cards and
        # misses the control available to recover after an isolated low single.
        # Compare that alternative before spending the minimum batch on similar
        # compound plays. Use the same opening window as commitment scoring;
        # shorter hands retain their tactical ordering. Natural straight material
        # does not qualify, and the full scorer still decides which play wins.
        deep_opening = len(hand) >= 18 and all(
            len(state["players"][pid]["hand"]) >= 18
            for pid in state.get("turn_order", [])
            if not state["players"][pid].get("finished")
        )
        if deep_opening and incumbent and len(incumbent) > 1:
            for index, cand in enumerate(remaining_candidates):
                if not cand or len(cand) != 1:
                    continue
                features = _candidate_features(state, bot_id, cand)
                if not features["play_cards"]:
                    continue
                card = features["play_cards"][0]
                rank = card.get("rank")
                counts = features["before_counts"]
                if (
                    _is_joker(card)
                    or _is_wild(card, state["level_rank"])
                    or counts.get(rank, 0) != 1
                    or _single_order_value(card, state["level_rank"]) >= LOW_SINGLE_VALUE_MAX
                ):
                    continue
                if any(
                    rank in sequence and all(counts.get(point, 0) for point in sequence)
                    for sequence, _high_value in _CORE.STRAIGHT_SEQUENCES
                ):
                    continue
                ordered_candidates.append(remaining_candidates.pop(index))
                break
    ordered_candidates.extend(remaining_candidates)
    target_key = (
        "bot_heuristic_min_lead_deep_candidates"
        if is_lead
        else "bot_heuristic_min_deep_candidates"
    )
    target_default = 3
    detailed_minimum = min(
        len(ordered_candidates),
        max(1, int(config.get(target_key, target_default))),
    )
    detailed_target = (
        detailed_minimum if bounded_response else len(ordered_candidates)
    )
    eval_cache = state.setdefault("_ai_eval_cache", {})
    soft_deadline = (None if getattr(_CORE_LOCAL, "complete_heuristic", False)
                     else eval_cache.get("heuristic_soft_deadline", deadline))
    hard_deadline = _current_deadline(deadline)
    scored: List[Tuple[Optional[List[int]], float, Dict[str, float]]] = []
    candidate_durations: List[float] = []
    stop_reason = "candidates_exhausted"
    deadline_limited = False
    for cand in ordered_candidates:
        now = time.perf_counter()
        if hard_deadline is not None and now >= hard_deadline:
            stop_reason = "hard_deadline"
            deadline_limited = True
            break
        if (
            soft_deadline is not None
            and now >= soft_deadline
            and len(scored) >= detailed_minimum
        ):
            stop_reason = "soft_deadline"
            deadline_limited = True
            break
        if hard_deadline is not None and hard_deadline - now <= 0.01:
            stop_reason = "hard_deadline_guard"
            deadline_limited = True
            break
        if (hard_deadline is not None and len(scored) >= detailed_minimum
                and candidate_durations
                and hard_deadline - now < max(candidate_durations) * 1.5 + 0.02):
            # Full decomposition has variable cost. Once the minimum play/pass
            # comparison is complete, do not start another potentially long
            # candidate when recent work cannot fit the remaining hard budget.
            stop_reason = "candidate_time_guard"
            deadline_limited = True
            break

        started_at = now
        components = _bot_finalist_score_components(
            state,
            bot_id,
            cand,
            depth,
            bounded=bounded_response,
        )
        finished_at = time.perf_counter()
        candidate_durations.append(finished_at - started_at)
        hard_deadline_reached = hard_deadline is not None and finished_at >= hard_deadline
        if components.get("anytime_partial") or hard_deadline_reached:
            # A partial component vector is not on the same scale as a completed
            # one. Late sampling can also fall back without marking the vector
            # partial, so publish only candidates finished within the budget.
            if hard_deadline_reached:
                stop_reason = "hard_deadline"
            else:
                stop_reason = "partial_candidate"
            deadline_limited = True
            break
        scored.append((cand, components.get("total", -999.0), components))
        if len(scored) >= detailed_target:
            if detailed_target < len(ordered_candidates):
                stop_reason = "target_reached"
            break
    detailed_evaluated = len(scored)
    if not scored:
        incumbent_quick_score = quick_score(incumbent)
        scored.append(
            (
                incumbent,
                incumbent_quick_score,
                {"anytime_quick_score": incumbent_quick_score, "total": incumbent_quick_score},
            )
        )
    elif is_lead and detailed_evaluated < len(ordered_candidates):
        # A partially evaluated prefix is selection-biased: unexplored actions
        # cannot disprove the cheap incumbent. Require a meaningful detailed
        # margin before replacing that incumbent near the wall-clock boundary.
        for scored_index, (cand, score, components) in enumerate(scored):
            if cand != incumbent:
                continue
            components["anytime_incumbent"] = 3.0
            components["total"] = score + 3.0
            scored[scored_index] = (cand, score + 3.0, components)
            break
    eval_cache["heuristic_anytime"] = {
        "cache_key": _heuristic_score_cache_key(state, bot_id, depth),
        "bounded_scoring": bounded_response,
        "evaluated": detailed_evaluated,
        "total": len(ordered_candidates),
        "interrupted": detailed_evaluated < detailed_target,
        "target": detailed_target,
        "minimum": detailed_minimum,
        "stop_reason": stop_reason,
        "deadline_limited": deadline_limited,
        "soft_deadline_reached": bool(
            soft_deadline is not None and time.perf_counter() >= soft_deadline
        ),
        "hard_deadline_reached": bool(
            hard_deadline is not None and time.perf_counter() >= hard_deadline
        ),
        "candidate_ms": [round(duration * 1000.0, 3) for duration in candidate_durations],
    }
    _apply_hand_route_order(state, bot_id, scored)
    boundary_action = None
    if (not state.get("_ai_sampled_world")
            and config.get("bot_mode") == "heuristic"
            and config.get("bot_trick_boundary_mode") == "replace"):
        from game import guandan_trick

        panel = guandan_trick.compare_leads(state, bot_id, scored, deadline=deadline)
        eval_cache["trick_boundary"] = panel
        if panel.get("applied"):
            # Atomic model replacement: every finalist uses the same world
            # panel and one boundary utility, with no old scoring terms added.
            scored = [
                (record["action"].get("card_ids"), record["value"],
                 {"trick_boundary_team_value": record["value"], "total": record["value"]})
                for record in panel["candidates"]
            ]
            boundary_action = panel["selected"]
    _store_heuristic_scored_candidates(state, bot_id, depth, scored)
    scored.sort(key=lambda item: item[1], reverse=True)
    return boundary_action.get("card_ids") if boundary_action is not None else scored[0][0]


def _record_trick_boundary_shadow(
    state: Dict, bot_id: str, depth: int, chosen_action: Dict,
    deadline: Optional[float] = None,
) -> None:
    """Use spare time after selection so shadow work cannot starve auto search."""
    cache = state.setdefault("_ai_eval_cache", {})
    mode = state.get("config", {}).get("bot_trick_boundary_mode", "shadow")
    if mode not in ("shadow", "replace") or "trick_boundary" in cache:
        return
    scored = _get_cached_heuristic_scored_candidates(state, bot_id, depth)
    if not scored:
        return
    from game import guandan_trick

    shadow = {**state, "config": {**state.get("config", {}), "bot_trick_boundary_mode": "shadow"}}
    panel = guandan_trick.compare_leads(shadow, bot_id, scored, deadline=deadline)
    panel.update(requested_mode=mode, actual_action=dict(chosen_action))
    cache["trick_boundary"] = panel


def _bot_explain_snapshot(state: Dict) -> Dict:
    order = state.get("turn_order") or list(state.get("players", {}).keys())
    players = []
    for pid in order:
        pdata = state["players"].get(pid, {})
        meta = state.get("player_meta", {}).get(pid, {})
        players.append(
            {
                "player_id": pid,
                "name": meta.get("name"),
                "team": _team_of(state, pid),
                "hand_count": len(pdata.get("hand", [])),
                "finished": pdata.get("finished", False),
                "finish_rank": pdata.get("finish_rank"),
            }
        )

    trick_view = None
    current_trick = state.get("current_trick")
    if current_trick:
        combo = current_trick.get("combo") or {}
        trick_view = {
            "player_id": current_trick.get("player_id"),
            "type": combo.get("type"),
            "size": combo.get("size"),
            "rank_value": combo.get("rank_value"),
            "high_value": combo.get("high_value"),
            "cards": list(current_trick.get("cards") or []),
        }

    trick_plays = []
    for pid in order:
        cards = (state.get("trick_plays") or {}).get(pid)
        if not cards:
            continue
        meta = state.get("player_meta", {}).get(pid, {})
        if cards == "pass":
            labels = ["Pass"]
        else:
            labels = [_card_label(card) for card in cards]
        trick_plays.append({"player_id": pid, "name": meta.get("name"), "cards": labels})

    return {
        "phase": state.get("phase"),
        "round_number": state.get("round_number"),
        "dealer_team": state.get("dealer_team"),
        "level_rank": state.get("level_rank"),
        "current_turn": state.get("current_turn"),
        "players": players,
        "current_trick": trick_view,
        "trick_plays": trick_plays,
    }


def _build_bot_explain_details(
    state: Dict,
    bot_id: str,
    chosen_cards: List[int],
    method: str,
    depth: int,
    method_scores: Optional[List[Tuple[Dict, float, int, Dict[str, float]]]] = None,
    method_meta: Optional[Dict] = None,
    chosen_action_type: str = "play",
    timing_meta: Optional[Dict] = None,
) -> Dict:
    hand = state["players"][bot_id]["hand"]
    hand_map = _map_hand_by_id(hand)
    hand_before = sorted(hand, key=lambda c: _single_order_value(c, state["level_rank"]), reverse=True)
    hand_before_labels = [_card_label(card) for card in hand_before]
    decision = _bot_explain_snapshot(state)

    def label_cards(card_ids: List[int]) -> List[str]:
        labels = []
        for cid in card_ids:
            card = hand_map.get(cid)
            labels.append(_card_label(card) if card else str(cid))
        return labels

    routes = _current_hand_routes(state, bot_id)

    def explain_route(card_ids: List[int]) -> Optional[Dict]:
        route = routes.get(_cards_key(card_ids))
        if not route:
            return None
        return {
            "groups": [label_cards(group) for group in route["groups"]],
            "turns": route["turns"],
            "lead_turns": round(route["lead_turns"], 4),
            "entry_risk": round(route["entry_risk"], 4),
            "material_commitment": round(route["material_commitment"], 4),
            "control_commitment": round(route["control_commitment"], 4),
            "cost": round(route["cost"], 4),
            "exact": route["exact"],
        }

    def label_action(action_type: str, card_ids: List[int]) -> List[str]:
        if action_type == "pass":
            return ["Pass"]
        return label_cards(card_ids)

    def hand_labels_for(action_type: str) -> List[str]:
        remaining = hand
        if action_type == "play" and chosen_cards:
            remaining = _remove_cards(hand, chosen_cards)
        sorted_hand = sorted(
            remaining, key=lambda c: _single_order_value(c, state["level_rank"]), reverse=True
        )
        return [_card_label(card) for card in sorted_hand]

    if (method_meta or {}).get("forced_action"):
        return {
            "method": method, "score_model": "none", "method_details": method_meta,
            "timing": timing_meta or {},
            "chosen": {"cards": label_action(chosen_action_type, chosen_cards),
                       "score": None, "components": {}},
            "decision": decision, "hand_before": hand_before_labels,
            "hand": hand_labels_for(chosen_action_type), "top": [],
        }

    route_cache = state.get("_ai_eval_cache", {})
    if route_cache.get("exact_endgame"):
        method_meta = dict(method_meta or {})
        method_meta["exact_endgame"] = copy.deepcopy(route_cache["exact_endgame"])
    if method in ("exact_endgame", "trick_boundary"):
        panel = route_cache[method]
        records = panel["candidates"]
        proven = panel.get("scope") in ("public_determined_endgame", "proven_public_runout")
        component = "proven_terminal_team_value" if proven else "sampled_terminal_team_value"
        score_model = "proven_terminal" if proven else "sampled_terminal"
        if method == "trick_boundary":
            method_meta = dict(method_meta or {})
            method_meta[method] = copy.deepcopy(panel)
            component = "expected_team_value"
            score_model = panel["value_model"]
            if route_cache.get("hand_route_status"):
                method_meta["hand_route_status"] = dict(route_cache["hand_route_status"])
        chosen_key = _action_identity({"type": chosen_action_type, "card_ids": chosen_cards})
        selected = next(row for row in records if _action_identity(row["action"]) == chosen_key)

        def outcome_row(row: Dict) -> Dict:
            action = row["action"]
            return {"cards": label_action(action["type"], action.get("card_ids") or []),
                    "score": row.get("decision_value", row["value"]), "components": {component: row["value"]}}

        return {"method": method, "score_model": score_model, "method_details": method_meta,
                "timing": timing_meta or {}, "chosen": outcome_row(selected), "decision": decision,
                "hand_before": hand_before_labels, "hand": hand_labels_for(chosen_action_type),
                "top": [outcome_row(row) for row in sorted(records, key=lambda row: row.get("decision_value", row["value"]), reverse=True)[:3]]}
    if route_cache.get("trick_boundary"):
        method_meta = dict(method_meta or {})
        method_meta["trick_boundary"] = copy.deepcopy(route_cache["trick_boundary"])
    if route_cache.get("hand_route_status"):
        method_meta = dict(method_meta or {})
        method_meta["hand_route_status"] = dict(route_cache["hand_route_status"])
        route = explain_route(chosen_cards)
        if route:
            method_meta["hand_route"] = route

    if method == "nn" and method_scores:
        all_scores = method_scores[:]
        chosen_score = None
        chosen_stats = None
        chosen_action_type = chosen_action_type or "play"
        for action, score, _, stats in all_scores:
            if action.get("type") != chosen_action_type:
                continue
            if chosen_action_type == "pass":
                chosen_score = score
                chosen_stats = stats
                break
            if action.get("card_ids") == chosen_cards:
                chosen_score = score
                chosen_stats = stats
                break
        if chosen_score is None and all_scores:
            chosen_score = all_scores[0][1]
            chosen_stats = all_scores[0][3]
        top = []
        for action, score, _, stats in all_scores[:3]:
            cards = action.get("card_ids") or []
            action_type = action.get("type", "play")
            comps = {
                "nn_logit": stats.get("logit", score) if stats else score,
                "nn_policy_prob": stats.get("policy_prob", 0.0) if stats else 0.0,
                "nn_state_value": stats.get("state_value", 0.0) if stats else 0.0,
            }
            top.append(
                {
                    "cards": label_action(action_type, cards),
                    "score": score,
                    "components": comps,
                }
            )
        chosen_comps = {
            "nn_logit": chosen_stats.get("logit", chosen_score) if chosen_stats else chosen_score,
            "nn_policy_prob": chosen_stats.get("policy_prob", 0.0) if chosen_stats else 0.0,
            "nn_state_value": chosen_stats.get("state_value", 0.0) if chosen_stats else 0.0,
        }
        return {
            "method": method,
            "score_model": "nn",
            "method_details": method_meta or {},
            "timing": timing_meta or {},
            "chosen": {
                "cards": label_action(chosen_action_type, chosen_cards),
                "score": chosen_score if chosen_score is not None else -999.0,
                "components": chosen_comps,
            },
            "decision": decision,
            "hand_before": hand_before_labels,
            "hand": hand_labels_for(chosen_action_type),
            "top": top,
        }

    if method == "mcts" and method_scores:
        play_scores = [
            (action, score, sims, stats)
            for action, score, sims, stats in method_scores
            if action.get("type") == "play"
        ]
        all_scores = method_scores[:]
        if not play_scores:
            play_scores = all_scores
        chosen_score = None
        chosen_stats = None
        chosen_action_type = chosen_action_type or "play"
        for action, score, _, stats in all_scores:
            if action.get("type") != chosen_action_type:
                continue
            if chosen_action_type == "pass":
                chosen_score = score
                chosen_stats = stats
                break
            if action.get("card_ids") == chosen_cards:
                chosen_score = score
                chosen_stats = stats
                break
        if chosen_score is None and all_scores:
            chosen_score = all_scores[0][1]
            chosen_stats = all_scores[0][3]
        top = []
        for action, score, _, stats in all_scores[:3]:
            cards = action.get("card_ids") or []
            action_type = action.get("type", "play")
            comps = {
                "mcts_avg": stats.get("avg", score) if stats else score,
                "mcts_adjusted": stats.get("adjusted", score) if stats else score,
                "mcts_std": stats.get("std", 0.0) if stats else 0.0,
                "mcts_win_rate": stats.get("win_rate", 0.0) if stats else 0.0,
                "mcts_min": stats.get("min", score) if stats else score,
                "mcts_max": stats.get("max", score) if stats else score,
                "mcts_root_heuristic": stats.get("heuristic", 0.0) if stats else 0.0,
                "mcts_root_heuristic_norm": stats.get("heuristic_norm", 0.0) if stats else 0.0,
            }
            top.append(
                {
                    "cards": label_action(action_type, cards),
                    "score": score,
                    "components": comps,
                }
            )
        chosen_comps = {
            "mcts_avg": chosen_stats.get("avg", chosen_score) if chosen_stats else chosen_score,
            "mcts_adjusted": chosen_stats.get("adjusted", chosen_score) if chosen_stats else chosen_score,
            "mcts_std": chosen_stats.get("std", 0.0) if chosen_stats else 0.0,
            "mcts_win_rate": chosen_stats.get("win_rate", 0.0) if chosen_stats else 0.0,
            "mcts_min": chosen_stats.get("min", chosen_score) if chosen_stats else chosen_score,
            "mcts_max": chosen_stats.get("max", chosen_score) if chosen_stats else chosen_score,
            "mcts_root_heuristic": chosen_stats.get("heuristic", 0.0) if chosen_stats else 0.0,
            "mcts_root_heuristic_norm": chosen_stats.get("heuristic_norm", 0.0) if chosen_stats else 0.0,
        }
        return {
            "method": method,
            "score_model": "mcts",
            "method_details": method_meta or {},
            "timing": timing_meta or {},
            "chosen": {
                "cards": label_action(chosen_action_type, chosen_cards),
                "score": chosen_score if chosen_score is not None else -999.0,
                "components": chosen_comps,
            },
            "decision": decision,
            "hand_before": hand_before_labels,
            "hand": hand_labels_for(chosen_action_type),
            "top": top,
        }

    cached_scored = _get_cached_heuristic_scored_candidates(state, bot_id, depth)
    scored: List[Tuple[Optional[List[int]], float, Dict[str, float]]] = []
    if cached_scored is not None:
        scored = cached_scored
    else:
        options = _list_hint_options(state, bot_id)
        current_trick = state.get("current_trick")
        current_combo = current_trick["combo"] if current_trick else None
        if hand and _can_play_all(hand, state["level_rank"], state.get("config", {}), current_combo):
            play_all = [card["id"] for card in hand]
            if play_all not in options:
                options = [play_all] + options
        if current_trick and current_trick["combo"]["type"] in BOMB_TYPES:
            bomb_frontier = _bomb_response_frontier(state, bot_id)
            if bomb_frontier:
                options = bomb_frontier
        elif current_trick:
            options = _rank_response_options(state, bot_id, options)
        else:
            options = _rank_lead_options(state, bot_id, options)
        options = _filter_overbomb_options(state, bot_id, options)
        for cards in options:
            comps = _bot_score_components(state, bot_id, cards, depth)
            scored.append((cards, comps.get("total", -999.0), comps))
        scored.sort(key=lambda item: item[1], reverse=True)
        _store_heuristic_scored_candidates(state, bot_id, depth, scored)
    scored.sort(key=lambda item: item[1], reverse=True)
    top = []
    comparisons = scored[:3]
    if state.get("current_trick") and not any(cards is None for cards, _, _ in comparisons):
        # Faster complete scoring can place several plays ahead of Pass. Keep
        # the already evaluated alternative visible without rescoring it.
        pass_entry = next((entry for entry in scored if entry[0] is None), None)
        if pass_entry is not None:
            comparisons.append(pass_entry)
    selected_key = _cards_key(chosen_cards) if chosen_action_type == "play" else ()
    if not any(_cards_key(cards or []) == selected_key for cards, _, _ in comparisons):
        selected = next((entry for entry in scored if _cards_key(entry[0] or []) == selected_key), None)
        if selected is not None:
            comparisons.append(selected)
    for cards, score, comps in comparisons:
        comps_clean = {k: v for k, v in comps.items() if k != "total" and abs(v) > 0.001}
        top.append(
            {
                "cards": label_action(
                    "pass" if cards is None else "play",
                    cards or [],
                ),
                "score": score,
                "components": comps_clean,
            }
        )
        route = explain_route(cards or [])
        if route:
            top[-1]["hand_route"] = route
    chosen_comps = None
    chosen_key = () if chosen_action_type == "pass" else tuple(chosen_cards)
    for cards, _score, comps in scored:
        key = () if cards is None else tuple(cards)
        if key == chosen_key:
            chosen_comps = comps
            break
    if chosen_comps is None:
        chosen_comps = _bot_score_components(state, bot_id, chosen_cards, depth)
    chosen_clean = {k: v for k, v in chosen_comps.items() if k != "total" and abs(v) > 0.001}
    method_meta = dict(method_meta or {})
    root_values = method_meta.pop("minimax_root_values", [])
    override = dict(method_meta.pop("minimax_override", {}) or {})
    search_explain = None
    if root_values or override:
        heuristic_values = {_cards_key(cards or []): score for cards, score, _ in scored}
        records = []
        for record in root_values:
            action = record["action"]
            key = _cards_key(action.get("card_ids") or [])
            records.append({
                "cards": label_action(action.get("type", "play"), action.get("card_ids") or []),
                "value": record["value"], "mean": record["mean"], "std": record["std"],
                "paired_std": record["paired_std"], "lead_penalty": record["lead_penalty"],
                "samples": len(record["world_values"]), "world_values": list(record["world_values"]),
                "heuristic_score": heuristic_values.get(key), "selected": key == selected_key,
            })
            if _blacklist_separate_value(state):
                records[-1].update(
                    value_score=record.get("value_score", record["value"]),
                    blacklist_penalty=record.get("blacklist_penalty", 0.0),
                    penalty=record.get("blacklist_score_penalty", 0.0),
                    decision_score=record["value"],
                    penalty_scale=record.get("blacklist_scale", 0.0),
                )
        for key in ("reference", "proposal"):
            action = override.get(key)
            if action:
                override[key] = label_action(action.get("type", "play"), action.get("card_ids") or [])
        search_explain = {"method": "minimax", "candidates": sorted(records, key=lambda item: item["value"], reverse=True),
                          "decision": override, "completed_depth": method_meta.get("minimax_completed_depth"),
                          "terminal_complete": method_meta.get("minimax_terminal_complete", False),
                          "terminal_attempt": method_meta.get("minimax_terminal_attempt", {})}
    return {
        "method": method,
        "score_model": ("trick_boundary" if route_cache.get("trick_boundary", {}).get("applied")
                        else "heuristic"),
        "method_details": method_meta or {},
        "search": search_explain,
        "timing": timing_meta or {},
        "chosen": {
            "cards": label_action(chosen_action_type, chosen_cards),
            "score": chosen_comps.get("total", -999.0),
            "components": chosen_clean,
        },
        "decision": decision,
        "hand_before": hand_before_labels,
        "hand": hand_labels_for(chosen_action_type),
        "top": top,
    }


def _build_bot_explain(
    state: Dict,
    bot_id: str,
    chosen_cards: List[int],
    method: str,
    depth: int,
    method_scores: Optional[List[Tuple[Dict, float, int, Dict[str, float]]]] = None,
    method_meta: Optional[Dict] = None,
    chosen_action_type: str = "play",
    timing_meta: Optional[Dict] = None,
) -> Dict:
    explanation = _build_bot_explain_details(
        state, bot_id, chosen_cards, method, depth, method_scores, method_meta,
        chosen_action_type, timing_meta,
    )
    if not _blacklist_separate_value(state) or method == "nn":
        return explanation

    hand_map = _map_hand_by_id(state["players"][bot_id]["hand"])

    def labels(action: Dict) -> Tuple:
        if action.get("type") == "pass":
            return ("Pass",)
        return tuple(_card_label(hand_map[cid]) if cid in hand_map else str(cid)
                     for cid in action.get("card_ids", []))

    search_rows = {labels(action): (action, stats) for action, _, _, stats in (method_scores or [])}
    panel = state.get("_ai_eval_cache", {}).get(method, {})
    panel_rows = {labels(row["action"]): row for row in panel.get("candidates", [])}
    for row in [explanation["chosen"]] + explanation.get("top", []):
        components = row.get("components", {})
        rule_costs = {rule: max(0.0, -components.get(component, 0.0))
                      for rule, component in BLACKLIST_COMPONENTS.items()}
        raw_penalty = sum(rule_costs.values())
        score_penalty = raw_penalty
        decision_score = row.get("score")
        value_score = decision_score + score_penalty if decision_score is not None else None
        scale = 1.0
        scope = "heuristic_points_uncalibrated"
        exception = None
        if "anytime_quick_score" in components and not any(
            name in components for name in BLACKLIST_COMPONENTS.values()
        ):
            # Older quick checkpoints contain only a net score. Do not invent
            # a value/penalty split or rescore a timed-out turn for its log.
            value_score = None
            raw_penalty = None
            score_penalty = None
            scale = None
            scope = "quick_decision_only"
        if method == "mcts":
            entry = search_rows.get(tuple(row.get("cards", [])))
            if entry is not None:
                action, stats = entry
                raw_penalty = stats.get("blacklist_penalty", 0.0)
                score_penalty = stats.get("blacklist_score_penalty", 0.0)
                value_score = stats.get("value_adjusted", decision_score)
                rule_costs = _candidate_blacklist_penalties(state, bot_id, action.get("card_ids"))
                if sum(rule_costs.values()) > raw_penalty + 1e-9:
                    rule_costs.pop("response_material_prior", None)  # Clean relay exemption.
                scale = score_penalty / raw_penalty if raw_penalty > 0.0 else 0.0
                scope = "mcts_value_plus_normalized_prior"
        elif method in ("exact_endgame", "trick_boundary"):
            outcome = panel_rows.get(tuple(row.get("cards", [])), {})
            value_score = outcome.get("value", decision_score)
            raw_penalty = outcome.get("blacklist_penalty", 0.0)
            score_penalty = outcome.get("blacklist_score_penalty", 0.0)
            decision_score = outcome.get("decision_value", value_score)
            scale = score_penalty / raw_penalty if raw_penalty > 0.0 else 0.0
            scope = explanation.get("score_model")
            exception = panel.get("blacklist_policy", {}).get("reason")
            rule_costs = _candidate_blacklist_penalties(
                state, bot_id, outcome.get("action", {}).get("card_ids"),
            )
            if not exception and sum(rule_costs.values()) > raw_penalty + 1e-9:
                rule_costs.pop("response_material_prior", None)
        if (method_meta or {}).get("forced_action"):
            scope = "forced_action_no_comparison"
        row["blacklist"] = {
            "value_score": value_score, "penalty": score_penalty,
            "decision_score": decision_score, "heuristic_penalty": raw_penalty,
            "penalty_scale": scale, "scope": scope,
            "rules": [{"id": rule, "penalty": 0.0 if exception else cost,
                       "waived_penalty": cost if exception else 0.0, "reason": BLACKLIST_REASONS[rule]}
                      for rule, cost in rule_costs.items() if cost > 0.0],
            "exemption": exception,
        }
    chosen = explanation["chosen"]["blacklist"]
    chosen["selection_reason"] = (
        "Selected with a finite policy penalty; the method/search comparison records the selection evidence."
        if (chosen["penalty"] or 0.0) > 0.0 else
        "Quick fallback; the value/penalty split was not recorded."
        if chosen["penalty"] is None else "No policy penalty was charged."
    )
    alternative_scores = [row["blacklist"]["decision_score"] for row in explanation.get("top", [])
                          if row.get("cards") != explanation["chosen"].get("cards")
                          and row["blacklist"]["decision_score"] is not None]
    if alternative_scores and chosen["decision_score"] is not None:
        chosen["decision_margin_vs_shown_alternatives"] = chosen["decision_score"] - max(alternative_scores)
    explanation["blacklist_policy"] = {
        "version": "candidate_blacklist_v1", "mode": "finite_penalty",
        "confidence_includes_penalty": False,
    }
    return explanation


def _suggest_hint_cards(state: Dict, player_id: str) -> Optional[List[int]]:
    options = _list_hint_options(state, player_id)
    if state.get("current_trick"):
        options = _rank_response_options(state, player_id, options)
    return options[0] if options else None
