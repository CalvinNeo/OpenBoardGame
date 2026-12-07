"""Ace of Spades (黑桃大牌客): solo or co-op poker duels against twelve enemies.

Rules verified against the official rulebook (Devir, 2025) and the Chinese
introduction video by 姬脑壳. Enemy card data lives in
``game/assets/ace_of_spades/enemies.json``.
"""

import copy
import itertools
import json
import random
import secrets
from pathlib import Path
from typing import Dict, List, Optional, Tuple


_DATA = json.loads(
    (Path(__file__).parent / "assets/ace_of_spades/enemies.json").read_text(encoding="utf-8")
)
ENEMY_CARDS: List[Dict] = _DATA["cards"]
BOSS_CARDS: List[Dict] = _DATA["bosses"]
ENEMIES: Dict[str, Dict] = {card["id"]: card for card in ENEMY_CARDS}
BOSSES: Dict[str, Dict] = {card["difficulty"]: card for card in BOSS_CARDS}

SUITS = ("S", "H", "D", "C")
FACE_RANKS = (11, 12, 13)
ACE = 14
JOKER_ID = 52
HAND_SIZE = 8
COOP_HAND_SIZE = 5
SHARED_SIZE = 3
ENEMY_COUNT = 12
SCENE_DIALS = ((2, 2), (3, 2), (3, 3), (4, 4))
DIFFICULTIES = ("easy", "normal", "hard", "nightmare")
VILLAIN_NUMBERS = (2, 5, 8)

COMBO_ORDER = (
    "high_card", "pair", "two_pair", "three_kind", "straight",
    "flush", "full_house", "four_kind", "straight_flush", "five_kind",
)
HAND_DAMAGE = {
    "high_card": 0, "pair": 1, "two_pair": 2, "three_kind": 3, "straight": 4,
    "flush": 5, "full_house": 6, "four_kind": 8, "straight_flush": 10, "five_kind": 12,
}

DEFAULT_CONFIG = {"difficulty": "normal"}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["play_hand", "discard_draw", "renew_deck", "use_bonus", "next_duel"]},
        "cards": {"type": "array", "items": {"type": "integer"}, "maxItems": 16},
        "bonuses": {"type": "array", "items": {"type": "string"}, "maxItems": 8},
        "bonus": {"type": "string", "maxLength": 40},
        "discard_bonus": {"type": "string", "maxLength": 40},
    },
    "required": ["type"],
    "additionalProperties": False,
}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "difficulty": {"enum": list(DIFFICULTIES), "default": "normal"},
        "seed": {"oneOf": [
            {"type": "integer"},
            {"type": "string", "minLength": 1, "maxLength": 80},
        ]},
    },
    "additionalProperties": False,
}


# --------------------------------------------------------------------------- #
# Cards
# --------------------------------------------------------------------------- #

def make_card(card_id: int) -> Dict:
    """Build a poker card. Ranks run 2..14 with 11=J, 12=Q, 13=K, 14=A."""
    if card_id == JOKER_ID:
        return {"id": JOKER_ID, "joker": True, "suit": None, "rank": None}
    return {
        "id": card_id,
        "joker": False,
        "suit": SUITS[card_id // 13],
        "rank": 2 + card_id % 13,
    }


def card_label(card: Dict) -> str:
    if card.get("joker"):
        return "Joker"
    rank = {11: "J", 12: "Q", 13: "K", 14: "A"}.get(card["rank"], str(card["rank"]))
    return f"{card['suit']}{rank}"


# --------------------------------------------------------------------------- #
# Hand evaluation
# --------------------------------------------------------------------------- #

class _Ctx:
    """Modifiers that apply to one played hand."""

    def __init__(self) -> None:
        self.suit_wild: set = set()
        self.suit_fixed: Dict[str, str] = {}
        self.suit_change_ranks: set = set()
        self.suit_change_any = False
        self.value_shift = 0
        self.value_set: List[int] = []
        self.straight_gap = False
        self.straight_wrap = False
        self.no_suit: Optional[str] = None
        self.no_rank: Optional[int] = None
        self.immune: set = set()
        self.face_bonus = 1
        self.rank_bonus: Dict[int, int] = {}
        self.no_face = False
        self.ace_bonus = 3
        self.no_ace = False
        self.suit_bonus: Dict[str, int] = {}
        self.combo_bonus: Dict[str, int] = {}
        self.combo_set: Dict[str, int] = {}
        self.flat_plus = 0
        self.hand_size_rank: Optional[int] = None


def _apply_effect(ctx: _Ctx, effect: str, params: Dict) -> None:
    if effect == "value_shift":
        ctx.value_shift = max(ctx.value_shift, int(params.get("n", 2)))
    elif effect == "suit_wild":
        ctx.suit_wild.add(params["suit"])
    elif effect == "suit_fixed":
        ctx.suit_fixed[params["suit"]] = params["to"]
    elif effect == "suit_change_rank":
        ctx.suit_change_ranks.add(int(params["rank"]))
    elif effect == "suit_change_any":
        ctx.suit_change_any = True
    elif effect == "value_set":
        ctx.value_set = [int(value) for value in params.get("values", [2, 3])]
    elif effect == "combo_set":
        ctx.combo_set[params["combo"]] = int(params.get("n", 1))
    elif effect == "j_hand_size":
        ctx.hand_size_rank = int(params.get("rank", 11))
    elif effect == "straight_gap":
        ctx.straight_gap = True
    elif effect == "straight_wrap":
        ctx.straight_wrap = True
    elif effect == "damage_plus":
        ctx.flat_plus += int(params.get("n", 1))
    elif effect == "face_plus":
        ctx.face_bonus = max(ctx.face_bonus, int(params.get("n", 2)))
    elif effect == "ace_plus":
        ctx.ace_bonus = max(ctx.ace_bonus, int(params.get("n", 5)))
    elif effect == "combo_plus":
        combo = params["combo"]
        ctx.combo_bonus[combo] = ctx.combo_bonus.get(combo, 0) + int(params.get("n", 1))
    elif effect == "suit_bonus":
        suit = params["suit"]
        ctx.suit_bonus[suit] = ctx.suit_bonus.get(suit, 0) + int(params.get("n", 1))
    elif effect == "rank_bonus":
        ctx.rank_bonus[int(params["rank"])] = int(params.get("n", 3))
    elif effect == "face_bonus":
        ctx.face_bonus = max(ctx.face_bonus, int(params.get("n", 2)))
    elif effect == "ace_bonus":
        ctx.ace_bonus = max(ctx.ace_bonus, int(params.get("n", 5)))
    elif effect == "no_suit":
        ctx.no_suit = params["suit"]
    elif effect == "no_rank":
        ctx.no_rank = int(params["rank"])
    elif effect == "combo_immune":
        ctx.immune.add(params["combo"])
    elif effect == "no_face_bonus":
        ctx.no_face = True
    elif effect == "no_ace_bonus":
        ctx.no_ace = True
    elif effect in ("recharge_plus", "hands_plus", "draw", "recover", "free_discard_draw",
                    "joker_to_deck", "joker_to_hand", "hand_size_plus", "hand_size_minus",
                    "recharge_minus", "hands_minus"):
        # Instant / dial effects are resolved by the game flow, not here.
        pass
    else:
        raise ValueError(f"unknown effect: {effect}")


def build_context(permanent: List[Dict], penalty: Optional[Dict], used: List[Dict]) -> _Ctx:
    ctx = _Ctx()
    for card in permanent:
        bonus = card.get("bonus") or {}
        _apply_effect(ctx, bonus.get("effect", ""), bonus.get("params", {}))
    if penalty:
        _apply_effect(ctx, penalty.get("effect", ""), penalty.get("params", {}))
    for card in used:
        bonus = card.get("bonus") or {}
        _apply_effect(ctx, bonus.get("effect", ""), bonus.get("params", {}))
    return ctx


def _suit_options(card: Dict, ctx: _Ctx) -> Tuple[str, ...]:
    if card.get("joker"):
        return SUITS
    suit = card["suit"]
    if suit in ctx.suit_fixed:
        return (ctx.suit_fixed[suit],)
    if suit in ctx.suit_wild or card["rank"] in ctx.suit_change_ranks:
        return SUITS
    return (suit,)


def _eligible(card: Dict, ctx: _Ctx) -> bool:
    if card.get("joker"):
        return True
    if ctx.no_suit and card["suit"] == ctx.no_suit:
        return False
    if ctx.no_rank and card["rank"] == ctx.no_rank:
        return False
    return True


def _straight_sequences(ctx: _Ctx) -> List[List[int]]:
    sequences = [[start + step for step in range(5)] for start in range(2, 11)]
    sequences.append([ACE, 2, 3, 4, 5])
    if ctx.straight_wrap:
        sequences.append([13, ACE, 2, 3, 4])
    if ctx.straight_gap:
        for start in range(2, 10):
            window = [start + step for step in range(6)]
            for skip in range(6):
                sequences.append(window[:skip] + window[skip + 1:])
    return sequences


def _candidates(values: List[int], suit_opts: List[Tuple[str, ...]],
                 eligible: List[bool], ctx: _Ctx):
    """Yield (combo, scoring indices) for every combination the cards can form."""
    by_value: Dict[int, List[int]] = {}
    for index, value in enumerate(values):
        by_value.setdefault(value, []).append(index)
    eligible_set = {index for index, flag in enumerate(eligible) if flag}

    def usable(indices: List[int]) -> bool:
        return all(index in eligible_set for index in indices)
    groups = sorted(by_value.items(), key=lambda item: (-len(item[1]), -item[0]))
    for value, indices in groups:
        if len(indices) >= 5 and usable(indices):
            yield "five_kind", list(indices)
        if len(indices) >= 4:
            for pick in itertools.combinations(indices, 4):
                if usable(list(pick)):
                    yield "four_kind", list(pick)
        if len(indices) >= 3:
            for pick in itertools.combinations(indices, 3):
                if usable(list(pick)):
                    yield "three_kind", list(pick)
        if len(indices) >= 2:
            for pick in itertools.combinations(indices, 2):
                if usable(list(pick)):
                    yield "pair", list(pick)
    triples = [(value, indices) for value, indices in groups if len(indices) >= 3]
    pairs = [(value, indices) for value, indices in groups if len(indices) >= 2]
    for triple_value, triple in triples:
        for pair_value, pair in pairs:
            if pair_value == triple_value:
                continue
            for three in itertools.combinations(triple, 3):
                for two in itertools.combinations(pair, 2):
                    if usable(list(three) + list(two)):
                        yield "full_house", list(three) + list(two)
    if len(pairs) >= 2:
        for first in range(len(pairs)):
            for second in range(first + 1, len(pairs)):
                for one in itertools.combinations(pairs[first][1], 2):
                    for two in itertools.combinations(pairs[second][1], 2):
                        if usable(list(one) + list(two)):
                            yield "two_pair", list(one) + list(two)
    if len(values) == 5 and usable(list(range(5))):
        ordered = sorted(values)
        is_straight = any(ordered == sorted(sequence) for sequence in _straight_sequences(ctx))
        flush_suit = next(
            (suit for suit in SUITS if all(suit in options for options in suit_opts)), None
        )
        if is_straight and flush_suit is not None:
            yield "straight_flush", list(range(5))
        if is_straight:
            yield "straight", list(range(5))
        if flush_suit is not None:
            yield "flush", list(range(5))


def _damage(combo: str, indices: List[int], cards: List[Dict], ctx: _Ctx) -> Tuple[int, Dict]:
    if combo == "high_card":
        return 0, {"base": 0, "combo_bonus": 0, "face": 0, "ace": 0, "rank": 0, "suit": 0, "flat": 0}
    parts = {
        "base": ctx.combo_set.get(combo, HAND_DAMAGE[combo]),
        "combo_bonus": ctx.combo_bonus.get(combo, 0),
        "face": 0,
        "ace": 0,
        "rank": 0,
        "suit": 0,
        "flat": ctx.flat_plus,
    }
    for index in indices:
        card = cards[index]
        if card.get("joker"):
            continue
        rank = card["rank"]
        if rank in ctx.rank_bonus:
            if rank not in FACE_RANKS or not ctx.no_face:
                parts["rank"] += ctx.rank_bonus[rank]
        elif rank in FACE_RANKS and not ctx.no_face:
            parts["face"] += ctx.face_bonus
        elif rank == ACE and not ctx.no_ace:
            parts["ace"] += ctx.ace_bonus
        parts["suit"] += ctx.suit_bonus.get(card["suit"], 0)
    return sum(parts.values()), parts


def evaluate_hand(cards: List[Dict], ctx: _Ctx) -> Dict:
    """Best declarable combination for the played cards under ``ctx``."""
    eligible = [_eligible(card, ctx) for card in cards]
    base_suits = [_suit_options(card, ctx) for card in cards]
    suit_variants: List[List[Tuple[str, ...]]] = [base_suits]
    if ctx.suit_change_any:
        for index, card in enumerate(cards):
            if card.get("joker"):
                continue
            options = list(base_suits)
            options[index] = SUITS
            suit_variants.append(options)
    shifts: List[Tuple[Optional[int], int]] = [(None, 0)]
    if ctx.value_shift:
        shifts += [
            (index, delta)
            for index in range(len(cards))
            for delta in (ctx.value_shift, -ctx.value_shift)
        ]
    overrides: List[Tuple[Optional[int], Optional[int]]] = [(None, None)]
    if ctx.value_set:
        overrides += [(index, value) for index in range(len(cards)) for value in ctx.value_set]
    best: Optional[Dict] = None
    for suit_opts in suit_variants:
        for shift_index, delta in shifts:
            for set_index, set_value in overrides:
                value_options: List[List[int]] = []
                for index, card in enumerate(cards):
                    if card.get("joker"):
                        value_options.append(list(range(2, 15)))
                        continue
                    value = card["rank"] + (delta if index == shift_index else 0)
                    value = min(ACE, max(2, value))
                    if index == set_index and set_value is not None:
                        value = set_value
                    value_options.append([value])
                for values in itertools.product(*value_options):
                    for combo, indices in _candidates(list(values), suit_opts, eligible, ctx):
                        if combo in ctx.immune:
                            continue
                        damage, parts = _damage(combo, indices, cards, ctx)
                        key = (damage, COMBO_ORDER.index(combo))
                        if best is None or key > (best["damage"], COMBO_ORDER.index(best["combo"])):
                            best = {
                                "combo": combo,
                                "damage": damage,
                                "scoring": sorted(cards[index]["id"] for index in indices),
                                "values": list(values),
                                "breakdown": parts,
                            }
    if best is None:
        best = {
            "combo": "high_card",
            "damage": 0,
            "scoring": [],
            "values": [card["rank"] for card in cards],
            "breakdown": {"base": 0, "combo_bonus": 0, "face": 0, "ace": 0, "rank": 0, "suit": 0, "flat": 0},
        }
    return best


# --------------------------------------------------------------------------- #
# Game flow helpers
# --------------------------------------------------------------------------- #

def _config(config: Optional[Dict]) -> Dict:
    config = {} if config is None else config
    if not isinstance(config, dict) or set(config) - {"difficulty", "seed"}:
        raise ValueError("invalid Ace of Spades configuration")
    difficulty = config.get("difficulty", "normal")
    if difficulty not in DIFFICULTIES:
        raise ValueError("difficulty must be easy, normal, hard or nightmare")
    result = {"difficulty": difficulty}
    if "seed" in config:
        seed = config["seed"]
        if type(seed) is not int and not (isinstance(seed, str) and 1 <= len(seed) <= 80):
            raise ValueError("invalid seed")
        result["seed"] = seed
    return result


def _build_enemy_deck(rng: random.Random, difficulty: str) -> List[Dict]:
    deck: List[Dict] = []
    for number in range(0, 11):
        variants = [card for card in ENEMY_CARDS if card["number"] == number]
        deck.append(copy.deepcopy(rng.choice(variants)))
    boss = copy.deepcopy(BOSSES[difficulty])
    boss["number"] = 11
    deck.append(boss)
    return deck


def _scene_of(round_index: int) -> int:
    return min(3, (round_index - 1) // 3)


def _draw(state: Dict, count: int) -> List[Dict]:
    drawn = []
    for _ in range(count):
        if not state["deck"]:
            break
        drawn.append(state["deck"].pop())
    return drawn


def _hand_size(state: Dict) -> int:
    base = HAND_SIZE if state["mode"] == "solo" else COOP_HAND_SIZE
    return max(1, base + state["hand_size_mod"])


def _refill(state: Dict) -> None:
    for pid in state["turn_order"]:
        player = state["players"][pid]
        need = _hand_size(state) - len(player["hand"])
        if need > 0:
            player["hand"].extend(_draw(state, need))
    if state["mode"] == "coop":
        need = SHARED_SIZE - len(state["shared"])
        if need > 0:
            state["shared"].extend(_draw(state, need))


def _permanent_cards(state: Dict) -> List[Dict]:
    return [ENEMIES[card_id] for card_id in state["permanent"] if card_id in ENEMIES]


def _penalty(state: Dict) -> Optional[Dict]:
    enemy = state["enemy"]
    if not enemy:
        return None
    return ENEMIES.get(enemy["id"], {}).get("penalty") or enemy.get("penalty")


def _start_duel(state: Dict, new_scene: bool) -> None:
    enemy = copy.deepcopy(state["enemy_deck"][0])
    enemy["max_life"] = enemy["life"]
    state["enemy"] = enemy
    state["round_index"] = state["defeated"] + 1
    state["scene"] = _scene_of(state["round_index"]) + 1
    hands, discards = SCENE_DIALS[_scene_of(state["round_index"])]
    state["hands_left"] = hands
    state["discards_left"] = discards
    if state["config"]["difficulty"] == "nightmare":
        state["discards_left"] = max(0, state["discards_left"] - 1)
    penalty = _penalty(state)
    state["hand_size_mod"] = 0
    state["boss_ace_seen"] = False
    if penalty:
        params = penalty.get("params", {})
        effect = penalty.get("effect")
        if effect == "hands_minus":
            state["hands_left"] = max(1, state["hands_left"] - int(params.get("n", 1)))
        elif effect == "recharge_minus":
            state["discards_left"] = max(0, state["discards_left"] - int(params.get("n", 1)))
        elif effect == "hand_size_minus":
            state["hand_size_mod"] = -int(params.get("n", 1))
    for card in _permanent_cards(state):
        bonus = card.get("bonus") or {}
        effect, params = bonus.get("effect"), bonus.get("params", {})
        if effect == "recharge_plus":
            state["discards_left"] += int(params.get("n", 1))
        elif effect == "hands_plus":
            state["hands_left"] += int(params.get("n", 1))
        elif effect == "hand_size_plus":
            state["hand_size_mod"] += int(params.get("n", 1))
    if new_scene:
        cards = [card for pid in state["turn_order"] for card in state["players"][pid]["hand"]]
        cards += state["shared"] + state["deck"] + state["discard"]
        state["deck"] = cards
        state["discard"] = []
        state["shared"] = []
        for pid in state["turn_order"]:
            state["players"][pid]["hand"] = []
        random.Random(f"{state['base_seed']}:scene:{state['round_index']}").shuffle(state["deck"])
    _refill(state)
    state["phase"] = "playing"
    state["duel_stats"] = {"damage": 0, "hands": 0, "discards": 0}


def _log(state: Dict, entry: Dict) -> None:
    state["history"].append(entry)
    state["history"] = state["history"][-80:]


def _available_cards(state: Dict, player_id: str) -> List[Dict]:
    cards = list(state["players"][player_id]["hand"])
    if state["mode"] == "coop":
        cards += state["shared"]
    return cards


def _ace_of_spades(cards: List[Dict], scoring: Optional[List[int]] = None) -> Optional[Dict]:
    allowed = None if scoring is None else set(scoring)
    for card in cards:
        if card.get("joker") or card["suit"] != "S" or card["rank"] != ACE:
            continue
        if allowed is None or card["id"] in allowed:
            return card
    return None


def _boss_condition_met(state: Dict, result: Dict, cards: List[Dict]) -> bool:
    condition = state["enemy"].get("condition")
    if not condition:
        return True
    if condition == "ace_of_spades_once":
        return bool(state.get("boss_ace_seen"))
    if condition == "ace_of_spades_final":
        scoring = set(result["scoring"])
        return bool(_ace_of_spades(cards, result["scoring"])) or any(
            card.get("joker") and card["id"] in scoring for card in cards
        )
    if condition == "ace_of_spades_final_natural":
        return bool(_ace_of_spades(cards, result["scoring"]))
    return True


def _defeat_enemy(state: Dict, result: Dict, cards: List[Dict]) -> None:
    enemy = state["enemy"]
    state["defeated"] += 1
    enemy_id = enemy["id"]
    bonus = enemy.get("bonus")
    gained = None
    if bonus:
        gained = {"id": enemy_id, "timing": bonus.get("timing")}
        if bonus.get("timing") == "permanent":
            state["permanent"].append(enemy_id)
        else:
            state["one_time"].append(enemy_id)
    state["records"].append({
        "enemy_id": enemy_id,
        "name": enemy.get("name"),
        "life": enemy.get("life"),
        "damage": state["duel_stats"]["damage"],
        "hands": state["duel_stats"]["hands"],
        "discards": state["duel_stats"]["discards"],
    })
    state["enemy_deck"].pop(0)
    state["enemy"] = None
    if enemy_id.startswith("lord_overkill"):
        state["phase"] = "game_over"
        state["game_over"] = True
        state["won"] = True
        state["winner_ids"] = list(state["turn_order"])
        state["summary"] = {
            "defeated": enemy_id,
            "name": enemy.get("name"),
            "bonus": gained,
            "next": None,
            "new_scene": False,
            "result": "won",
        }
        return
    new_scene = enemy.get("number") in VILLAIN_NUMBERS
    next_enemy = state["enemy_deck"][0]
    state["summary"] = {
        "defeated": enemy_id,
        "name": enemy.get("name"),
        "bonus": gained,
        "next": {"id": next_enemy["id"], "name": next_enemy.get("name"), "life": next_enemy.get("life")},
        "new_scene": new_scene,
        "result": "defeated",
    }
    state["next_duel_ready"] = []
    state["phase"] = "summary"
    state["pending_scene"] = new_scene


def _check_loss(state: Dict) -> None:
    if state["phase"] != "playing":
        return
    if state["hands_left"] <= 0 and state["enemy"] and state["enemy"]["life"] > 0:
        state["phase"] = "game_over"
        state["game_over"] = True
        state["won"] = False
        state["winner_ids"] = []
        state["summary"] = {
            "defeated": None,
            "name": state["enemy"].get("name"),
            "bonus": None,
            "next": None,
            "new_scene": False,
            "result": "lost",
        }


def _one_time_cards(state: Dict) -> List[Dict]:
    return [ENEMIES[card_id] for card_id in state["one_time"] if card_id in ENEMIES]


def _bonus_usable(state: Dict, card: Dict) -> Tuple[bool, str]:
    bonus = card.get("bonus") or {}
    effect = bonus.get("effect")
    if bonus.get("timing") != "instant":
        return False, "hand_only"
    if effect == "joker_to_deck":
        if state["joker_in_play"]:
            return False, "joker_already"
        if len(state["one_time"]) < 2:
            return False, "needs_bonus"
    if effect == "joker_to_hand":
        if state["joker_in_play"]:
            return False, "joker_already"
    if effect == "recover":
        if not state["discard"]:
            return False, "empty_discard"
    if effect == "free_discard_draw":
        if not any(state["players"][pid]["hand"] for pid in state["turn_order"]):
            return False, "empty_hand"
    return True, ""


# --------------------------------------------------------------------------- #
# Module interface
# --------------------------------------------------------------------------- #

class AceOfSpadesGame:
    game_id = "ace_of_spades"
    min_players = 1
    max_players = 2

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not 1 <= len(players) <= 2:
            raise ValueError("Ace of Spades requires 1 or 2 players")
        meta = {player["player_id"]: dict(player) for player in players}
        if len(meta) != len(players):
            raise ValueError("player IDs must be unique")
        order = sorted(meta, key=lambda pid: (meta[pid].get("seat", 0), pid))
        cfg = _config(config)
        base_seed = cfg.get("seed", secrets.token_hex(16))
        rng = random.Random(f"{base_seed}:setup")
        enemy_deck = _build_enemy_deck(rng, cfg["difficulty"])
        deck = [make_card(card_id) for card_id in range(52)]
        rng.shuffle(deck)
        state = {
            "version": 1,
            "config": cfg,
            "base_seed": base_seed,
            "mode": "solo" if len(order) == 1 else "coop",
            "player_meta": meta,
            "turn_order": order,
            "players": {pid: {"hand": []} for pid in order},
            "shared": [],
            "deck": deck,
            "discard": [],
            "joker_in_play": False,
            "trapped": [],
            "boss_ace_seen": False,
            "enemy_deck": enemy_deck,
            "enemy": None,
            "round_index": 1,
            "scene": 1,
            "defeated": 0,
            "hands_left": 0,
            "discards_left": 0,
            "hand_size_mod": 0,
            "one_time": [],
            "permanent": [],
            "phase": "playing",
            "current_turn": order[0],
            "next_duel_ready": [],
            "pending_scene": False,
            "summary": None,
            "history": [],
            "records": [],
            "duel_stats": {"damage": 0, "hands": 0, "discards": 0},
            "game_over": False,
            "won": False,
            "winner_ids": [],
        }
        _start_duel(state, new_scene=False)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        if state["phase"] == "summary":
            return [] if player_id in state["next_duel_ready"] else ["next_duel"]
        if state["phase"] != "playing" or state["current_turn"] != player_id:
            return []
        actions = ["play_hand"]
        if state["discards_left"] > 0:
            actions += ["discard_draw", "renew_deck"]
        if any(_bonus_usable(state, card)[0] for card in _one_time_cards(state)):
            actions.append("use_bonus")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "unknown player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        if kind == "next_duel" and state["phase"] == "summary" and player_id in state["next_duel_ready"]:
            return [], None
        if kind not in AceOfSpadesGame.get_legal_actions(state, player_id):
            return [], "action not available"
        events: List[Dict] = []
        if kind == "next_duel":
            state["next_duel_ready"].append(player_id)
            events.append({"type": "ace_of_spades:ready", "payload": {"player_id": player_id}})
            if set(state["next_duel_ready"]) == set(state["turn_order"]):
                new_scene = bool(state.pop("pending_scene", False))
                state["summary"] = None
                _start_duel(state, new_scene=new_scene)
                events.append({"type": "ace_of_spades:duel_started",
                               "payload": {"round_index": state["round_index"]}})
            return events, None
        if kind == "play_hand":
            return _apply_play_hand(state, player_id, action)
        if kind == "discard_draw":
            return _apply_discard_draw(state, player_id, action)
        if kind == "renew_deck":
            return _apply_renew_deck(state, player_id)
        return _apply_use_bonus(state, player_id, action)

    @staticmethod
    def preview_action(state: Dict, player_id: str, action: Dict) -> Optional[Dict]:
        """Non mutating preview used by the client to show the damage of a selection."""
        if player_id not in state["players"] or state["phase"] != "playing":
            return None
        if state["current_turn"] != player_id or not isinstance(action, dict):
            return None
        if action.get("type") == "hint":
            return _hint(state, player_id)
        cards, error = _selected_cards(state, player_id, action.get("cards"))
        if error:
            return {"ok": False, "error": error}
        used, error = _hand_bonuses(state, action.get("bonuses"))
        if error:
            return {"ok": False, "error": error}
        ctx = build_context(_permanent_cards(state), _penalty(state), used)
        result = evaluate_hand(cards, ctx)
        enemy = state["enemy"] or {}
        result["ok"] = True
        result["lethal"] = result["damage"] >= enemy.get("life", 0) > 0
        result["cards"] = [{"id": card["id"], "label": card_label(card)} for card in cards]
        result["bonus_ids"] = [card["id"] for card in used]
        return result

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        own = state["players"].get(viewer_id)
        enemy = state["enemy"]
        can_view_discard = state["config"]["difficulty"] in ("easy", "normal") or state["phase"] == "game_over"
        players = []
        for pid in state["turn_order"]:
            meta = state["player_meta"][pid]
            hand = state["players"][pid]["hand"]
            players.append({
                "player_id": pid,
                "name": meta.get("name", pid),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "hand": copy.deepcopy(hand) if pid == viewer_id else [],
                "hand_count": len(hand),
            })
        one_time = []
        for card in _one_time_cards(state):
            usable, reason = _bonus_usable(state, card)
            bonus = card.get("bonus") or {}
            one_time.append({
                "id": card["id"],
                "name": card.get("name"),
                "text": bonus.get("text"),
                "timing": bonus.get("timing"),
                "effect": bonus.get("effect"),
                "params": bonus.get("params", {}),
                "usable": usable,
                "reason": reason,
            })
        permanent = [{
            "id": card["id"],
            "name": card.get("name"),
            "text": (card.get("bonus") or {}).get("text"),
        } for card in _permanent_cards(state)]
        enemy_view = None
        if enemy:
            enemy_view = {
                "id": enemy["id"],
                "name": enemy.get("name"),
                "number": enemy.get("number"),
                "life": enemy.get("life"),
                "max_life": enemy.get("max_life", enemy.get("life")),
                "villain": enemy.get("number") in VILLAIN_NUMBERS,
                "boss": str(enemy["id"]).startswith("lord_overkill"),
                "penalty": enemy.get("penalty_text") or (enemy.get("penalty") or {}).get("text"),
                "bonus": (enemy.get("bonus") or {}).get("text"),
                "bonus_timing": (enemy.get("bonus") or {}).get("timing"),
                "condition": enemy.get("condition_text"),
            }
        return {
            "game_id": AceOfSpadesGame.game_id,
            "you": viewer_id,
            "config": {"difficulty": state["config"]["difficulty"]},
            "mode": state["mode"],
            "phase": state["phase"],
            "round_index": state["round_index"],
            "total_rounds": ENEMY_COUNT,
            "scene": state["scene"],
            "current_turn": state["current_turn"],
            "hands_left": state["hands_left"],
            "discards_left": state["discards_left"],
            "hand_size": _hand_size(state),
            "enemy": enemy_view,
            "enemies_left": len(state["enemy_deck"]),
            "enemy_queue": [{
                "id": card["id"], "name": card.get("name"), "life": card.get("life"),
                "villain": card.get("number") in VILLAIN_NUMBERS,
            } for card in state["enemy_deck"][1:]],
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "discard": copy.deepcopy(state["discard"]) if can_view_discard else None,
            "can_view_discard": can_view_discard,
            "joker_in_play": state["joker_in_play"],
            "players": players,
            "shared": copy.deepcopy(state["shared"]),
            "one_time": one_time,
            "permanent": permanent,
            "legal_actions": AceOfSpadesGame.get_legal_actions(state, viewer_id),
            "next_duel_ready": list(state["next_duel_ready"]),
            "summary": copy.deepcopy(state["summary"]),
            "history": copy.deepcopy(state["history"]),
            "records": copy.deepcopy(state["records"]),
            "game_over": state["game_over"],
            "won": state["won"],
            "winner_ids": list(state["winner_ids"]),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        return None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)


# --------------------------------------------------------------------------- #
# Hint
# --------------------------------------------------------------------------- #

HINT_BUDGET = 4000
HINT_TOP = 3


def _hint_key(option: Dict) -> Tuple:
    """Finishing blows first, then damage, then the stronger combination."""
    return (
        option["finisher"],
        option["damage"],
        COMBO_ORDER.index(option["combo"]),
        -len(option["bonus_ids"]),
        -len(option["cards"]),
    )


def _hint_option(state: Dict, cards: List[Dict], used: List[Dict], enemy: Dict) -> Dict:
    """Evaluate one candidate hand without touching the state."""
    ctx = build_context(_permanent_cards(state), _penalty(state), used)
    result = evaluate_hand(cards, ctx)
    scoring = set(result["scoring"])
    ace = _ace_of_spades(cards, scoring) is not None
    joker = any(card.get("joker") and card["id"] in scoring for card in cards)
    condition = enemy.get("condition")
    if condition == "ace_of_spades_once":
        condition_ok = bool(state.get("boss_ace_seen")) or ace
    elif condition == "ace_of_spades_final":
        condition_ok = ace or joker
    elif condition == "ace_of_spades_final_natural":
        condition_ok = ace
    else:
        condition_ok = True
    life = enemy.get("life", 0)
    lethal = result["damage"] >= life > 0
    return {
        "cards": [card["id"] for card in cards],
        "labels": [card_label(card) for card in cards],
        "combo": result["combo"],
        "damage": result["damage"],
        "scoring": sorted(scoring),
        "bonus_ids": [card["id"] for card in used],
        "ace_scoring": ace,
        "joker_scoring": joker,
        "condition_ok": condition_ok,
        "lethal": lethal,
        "blocked": lethal and not condition_ok,
        "finisher": lethal and condition_ok,
    }


def _hint_hands(cards: List[Dict], need: int) -> List[List[Dict]]:
    hands = []
    for size in range(min(need, len(cards)), min(5, len(cards)) + 1):
        hands.extend(list(pick) for pick in itertools.combinations(cards, size))
    return hands


def _hint_best(state: Dict, pool: List[Dict], need: int, enemy: Dict) -> Optional[Dict]:
    options = [_hint_option(state, hand, [], enemy) for hand in _hint_hands(pool, need)]
    return max(options, key=_hint_key) if options else None


def _hint(state: Dict, player_id: str) -> Dict:
    """Ranked options for the current position, using only what the player sees.

    Nothing here mutates the state, and the discard pile is only inspected on
    the difficulties where the player may look at it anyway.
    """
    enemy = state["enemy"] or {}
    cards = _available_cards(state, player_id)
    need = 1 if state["config"]["difficulty"] == "easy" else 5
    hands = _hint_hands(cards, need)
    can_view_discard = state["config"]["difficulty"] in ("easy", "normal")
    base = {
        "ok": True,
        "kind": "hint",
        "need": need,
        "hand_count": len(cards),
        "enemy_life": enemy.get("life", 0),
        "hands_left": state["hands_left"],
        "discards_left": state["discards_left"],
        "deck_count": len(state["deck"]),
        "discard_count": len(state["discard"]),
        "can_view_discard": can_view_discard,
        "best": None,
        "best_plain": None,
        "top": [],
        "gains": [],
        "condition": None,
        "keep": [],
        "drop": [],
        "extras": {},
    }
    if not hands:
        return base

    hand_bonuses = [
        card for card in _one_time_cards(state)
        if (card.get("bonus") or {}).get("timing") == "hand"
    ]
    plain_pairs = [(hand, _hint_option(state, hand, [], enemy)) for hand in hands]
    options = [option for _, option in plain_pairs]
    if hand_bonuses:
        if len(hand_bonuses) <= 4:
            subsets = [
                list(pick)
                for size in range(1, len(hand_bonuses) + 1)
                for pick in itertools.combinations(hand_bonuses, size)
            ]
        else:
            subsets = [[card] for card in hand_bonuses] + [list(hand_bonuses)]
        if len(hands) * len(subsets) <= HINT_BUDGET:
            pool = hands
        else:
            ranked_plain = sorted(plain_pairs, key=lambda pair: _hint_key(pair[1]), reverse=True)
            pool = [hand for hand, _ in ranked_plain[:max(8, HINT_BUDGET // len(subsets))]]
        for used in subsets:
            options.extend(_hint_option(state, hand, used, enemy) for hand in pool)

    ranked = sorted(options, key=_hint_key, reverse=True)
    best = ranked[0]
    best_plain = max((option for _, option in plain_pairs), key=_hint_key)
    top: List[Dict] = []
    seen = set()
    for option in ranked:
        signature = (tuple(option["cards"]), tuple(option["bonus_ids"]))
        if signature in seen:
            continue
        seen.add(signature)
        top.append(option)
        if len(top) >= HINT_TOP:
            break

    gains = []
    for card in hand_bonuses:
        candidates = [option for option in options if option["bonus_ids"] == [card["id"]]]
        if not candidates:
            continue
        best_with = max(candidates, key=_hint_key)
        gains.append({
            "id": card["id"],
            "name": card.get("name"),
            "damage": best_with["damage"],
            "gain": best_with["damage"] - best_plain["damage"],
            "finisher": best_with["finisher"],
            "option": best_with,
        })
    gains.sort(key=lambda entry: (entry["finisher"], entry["gain"]), reverse=True)

    condition = enemy.get("condition")
    condition_info = None
    if condition:
        ace_options = [option for option in options if option["ace_scoring"]]
        required = ace_options if condition == "ace_of_spades_once" else [
            option for option in options if option["finisher"]
        ]
        condition_info = {
            "kind": condition,
            "seen": bool(state.get("boss_ace_seen")),
            "ace_in_hand": any(
                not card.get("joker") and card["suit"] == "S" and card["rank"] == ACE
                for card in cards
            ),
            "joker_in_hand": any(card.get("joker") for card in cards),
            "ace_option": max(ace_options, key=_hint_key) if ace_options else None,
            "best": max(required, key=_hint_key) if required else None,
            "finishers": len([option for option in options if option["finisher"]]),
            "blocked": len([option for option in options if option["blocked"]]),
        }

    useful = set()
    for option in top:
        useful.update(option["cards"])
    if condition_info:
        for option in (condition_info["ace_option"], condition_info["best"]):
            if option:
                useful.update(option["cards"])
    counts: Dict[int, int] = {}
    for option in top:
        for card_id in option["cards"]:
            counts[card_id] = counts.get(card_id, 0) + 1
    keep = [card["id"] for card in cards if card["id"] in useful]
    drop = sorted(
        (
            {"id": card["id"], "label": card_label(card), "rank": card.get("rank") or 0}
            for card in cards if card["id"] not in useful
        ),
        key=lambda entry: (counts.get(entry["id"], 0), entry["rank"]),
    )

    extras: Dict[str, Dict] = {}
    one_time = _one_time_cards(state)
    effects = {(card.get("bonus") or {}).get("effect") for card in one_time}
    if "joker_to_hand" in effects and not state["joker_in_play"]:
        option = _hint_best(state, cards + [make_card(JOKER_ID)], need, enemy)
        if option:
            extras["joker_to_hand"] = {
                "damage": option["damage"],
                "gain": option["damage"] - best_plain["damage"],
                "finisher": option["finisher"],
                "option": option,
            }
    recover_cards = [
        card for card in one_time if (card.get("bonus") or {}).get("effect") == "recover"
    ]
    if recover_cards and state["discard"] and can_view_discard:
        if len(state["discard"]) * len(hands) <= HINT_BUDGET:
            picks = []
            for card in state["discard"]:
                option = _hint_best(state, cards + [card], need, enemy)
                if option:
                    picks.append({
                        "id": card["id"],
                        "label": card_label(card),
                        "damage": option["damage"],
                        "gain": option["damage"] - best_plain["damage"],
                        "finisher": option["finisher"],
                        "option": option,
                    })
            picks.sort(key=lambda entry: (entry["finisher"], entry["gain"]), reverse=True)
            extras["recover"] = {
                "limit": max(
                    int((card.get("bonus") or {}).get("params", {}).get("n", 1))
                    for card in recover_cards
                ),
                "picks": picks[:3],
            }

    base.update({
        "best": best,
        "best_plain": best_plain,
        "top": top,
        "gains": gains,
        "condition": condition_info,
        "keep": keep,
        "drop": drop,
        "extras": extras,
    })
    return base


# --------------------------------------------------------------------------- #
# Action handlers
# --------------------------------------------------------------------------- #

def _selected_cards(state: Dict, player_id: str, card_ids,
                      source: str = "available") -> Tuple[List[Dict], Optional[str]]:
    if not isinstance(card_ids, list) or not card_ids:
        return [], "choose at least one card"
    if len(set(card_ids)) != len(card_ids):
        return [], "duplicate cards"
    if source == "discard":
        pool = {card["id"]: card for card in state["discard"]}
        missing = "choose cards from the discard pile"
    elif source == "hand":
        pool = {card["id"]: card for card in state["players"][player_id]["hand"]}
        missing = "choose cards from your own hand"
    else:
        pool = {card["id"]: card for card in _available_cards(state, player_id)}
        missing = "card not in hand"
    cards = []
    for card_id in card_ids:
        if type(card_id) is not int or card_id not in pool:
            return [], missing
        cards.append(pool[card_id])
    return cards, None


def _hand_bonuses(state: Dict, bonus_ids) -> Tuple[List[Dict], Optional[str]]:
    if bonus_ids in (None, []):
        return [], None
    if not isinstance(bonus_ids, list) or len(set(bonus_ids)) != len(bonus_ids):
        return [], "invalid bonuses"
    pool = {card_id: card for card_id, card in zip(state["one_time"], _one_time_cards(state))}
    used = []
    for bonus_id in bonus_ids:
        card = pool.get(bonus_id)
        if card is None:
            return [], "bonus not available"
        if (card.get("bonus") or {}).get("timing") != "hand":
            return [], "bonus cannot modify a hand"
        used.append(card)
    return used, None


def _apply_play_hand(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    cards, error = _selected_cards(state, player_id, action.get("cards"))
    if error:
        return [], error
    if len(cards) > 5:
        return [], "a hand uses at most five cards"
    minimum = 1 if state["config"]["difficulty"] == "easy" else 5
    if len(cards) < min(minimum, len(_available_cards(state, player_id))):
        return [], "a hand needs five cards"
    used, error = _hand_bonuses(state, action.get("bonuses"))
    if error:
        return [], error
    ctx = build_context(_permanent_cards(state), _penalty(state), used)
    result = evaluate_hand(cards, ctx)
    enemy = state["enemy"]
    damage = result["damage"]
    for card in used:
        state["one_time"].remove(card["id"])
    for card in cards:
        _remove_card(state, player_id, card["id"])
        state["discard"].append(card)
    state["hands_left"] = max(0, state["hands_left"] - 1)
    state["duel_stats"]["hands"] += 1
    state["duel_stats"]["damage"] += damage
    if enemy.get("condition") == "ace_of_spades_once":
        trapped = _ace_of_spades(cards, result["scoring"])
        if trapped is not None:
            state["boss_ace_seen"] = True
            state["trapped"].append(trapped)
            state["discard"] = [card for card in state["discard"] if card["id"] != trapped["id"]]
    if ctx.hand_size_rank is not None:
        state["hand_size_mod"] += sum(
            1 for card in cards if not card.get("joker") and card["rank"] == ctx.hand_size_rank
        )
    lethal = damage >= enemy["life"] > 0
    boss_blocked = False
    if lethal and not _boss_condition_met(state, result, cards):
        boss_blocked = True
        damage = max(0, enemy["life"] - 1)
    enemy["life"] = max(0, enemy["life"] - damage)
    entry = {
        "type": "hand",
        "player_id": player_id,
        "cards": [card_label(card) for card in cards],
        "combo": result["combo"],
        "damage": damage,
        "enemy_life": enemy["life"],
        "bonuses": [card["id"] for card in used],
        "breakdown": result["breakdown"],
        "boss_blocked": boss_blocked,
    }
    _log(state, entry)
    events = [{"type": "ace_of_spades:hand", "payload": copy.deepcopy(entry)}]
    _refill(state)
    defeated_id = enemy["id"]
    if state["mode"] == "coop":
        order = state["turn_order"]
        state["current_turn"] = order[(order.index(player_id) + 1) % len(order)]
    if enemy["life"] <= 0:
        _defeat_enemy(state, result, cards)
        events.append({"type": "ace_of_spades:enemy_defeated", "payload": {"enemy_id": defeated_id}})
    else:
        _check_loss(state)
    if state["phase"] == "game_over":
        events.append({"type": "ace_of_spades:game_over",
                       "payload": {"won": state["won"], "winner_ids": list(state["winner_ids"])}})
    return events, None


def _remove_card(state: Dict, player_id: str, card_id: int) -> None:
    hand = state["players"][player_id]["hand"]
    for index, card in enumerate(hand):
        if card["id"] == card_id:
            hand.pop(index)
            return
    for index, card in enumerate(state["shared"]):
        if card["id"] == card_id:
            state["shared"].pop(index)
            return


def _apply_discard_draw(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    cards, error = _selected_cards(state, player_id, action.get("cards"))
    if error:
        return [], error
    for card in cards:
        _remove_card(state, player_id, card["id"])
        state["discard"].append(card)
    state["discards_left"] = max(0, state["discards_left"] - 1)
    state["duel_stats"]["discards"] += 1
    _refill(state)
    entry = {"type": "discard", "player_id": player_id, "cards": [card_label(card) for card in cards]}
    _log(state, entry)
    return [{"type": "ace_of_spades:discard", "payload": copy.deepcopy(entry)}], None


def _apply_renew_deck(state: Dict, player_id: str) -> Tuple[List[Dict], Optional[str]]:
    state["deck"] = state["deck"] + state["discard"]
    state["discard"] = []
    random.Random(f"{state['base_seed']}:renew:{len(state['history'])}").shuffle(state["deck"])
    state["discards_left"] = max(0, state["discards_left"] - 1)
    state["duel_stats"]["discards"] += 1
    _refill(state)
    entry = {"type": "renew", "player_id": player_id, "deck_count": len(state["deck"])}
    _log(state, entry)
    return [{"type": "ace_of_spades:renew", "payload": copy.deepcopy(entry)}], None


def _apply_use_bonus(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    bonus_id = action.get("bonus")
    card = ENEMIES.get(bonus_id) if isinstance(bonus_id, str) else None
    if card is None or bonus_id not in state["one_time"]:
        return [], "bonus not available"
    usable, reason = _bonus_usable(state, card)
    if not usable:
        return [], reason or "bonus not usable"
    bonus = card.get("bonus") or {}
    effect, params = bonus.get("effect"), bonus.get("params", {})
    hand = state["players"][player_id]["hand"]
    if effect == "recharge_plus":
        state["discards_left"] += int(params.get("n", 1))
    elif effect == "hands_plus":
        state["hands_left"] += int(params.get("n", 1))
    elif effect == "draw":
        hand.extend(_draw(state, int(params.get("n", 1))))
    elif effect == "joker_to_deck":
        discard_id = action.get("discard_bonus")
        if discard_id == bonus_id or discard_id not in state["one_time"]:
            return [], "choose another one-time bonus to discard"
        state["one_time"].remove(discard_id)
        joker = make_card(JOKER_ID)
        state["deck"].append(joker)
        random.Random(f"{state['base_seed']}:joker").shuffle(state["deck"])
        state["joker_in_play"] = True
    elif effect == "joker_to_hand":
        hand.append(make_card(JOKER_ID))
        state["joker_in_play"] = True
    elif effect == "recover":
        picks, error = _selected_cards(state, player_id, action.get("cards"), source="discard")
        if error:
            return [], error
        if len(picks) > int(params.get("n", 1)):
            return [], "too many cards"
        for card in picks:
            state["discard"] = [item for item in state["discard"] if item["id"] != card["id"]]
            hand.append(card)
    elif effect == "free_discard_draw":
        picks, error = _selected_cards(state, player_id, action.get("cards"), source="hand")
        if error:
            return [], error
        if len(picks) > int(params.get("n", 1)):
            return [], "too many cards"
        for card in picks:
            _remove_card(state, player_id, card["id"])
            state["discard"].append(card)
        _refill(state)
    else:
        return [], "bonus cannot be used right now"
    state["one_time"].remove(bonus_id)
    entry = {"type": "bonus", "player_id": player_id, "bonus": bonus_id}
    _log(state, entry)
    return [{"type": "ace_of_spades:bonus", "payload": copy.deepcopy(entry)}], None
