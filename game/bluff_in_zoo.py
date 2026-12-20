"""Bluff in Zoo (动物园吹牛).

Implements the published rules of 陳柏光 (Bono Light)'s 2013 card game: 2-6
players, 5-card hands, face-down "sightings" in the middle, and one escalating
claim per turn until somebody calls the last bluffer. Whoever is caught (or
catches wrongly) collects the pile as penalty cards, and the player with the
fewest penalties wins.
"""
import copy
import json
import math
import random
import secrets
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


DATA = json.loads((Path(__file__).parent / "assets/bluff_in_zoo/cards.json").read_text(encoding="utf-8"))
ANIMALS = DATA["animals"]
ANIMAL_IDS = [entry["id"] for entry in ANIMALS]
ANIMAL_BY_ID = {entry["id"]: entry for entry in ANIMALS}
RANK = {entry["id"]: int(entry["rank"]) for entry in ANIMALS}
CARD_KINDS = DATA["card_kinds"]
DECK = DATA["deck"]
RULES = DATA["rules"]
HAND_SIZE = int(RULES["hand_size"])
MAX_PER_CARD = int(RULES["max_per_card"])
PENALTY_LIMITS = [20, 30, 40]
MODES = ["basic", "full"]
DEFAULT_CONFIG = {"mode": "full", "penalty_limit": int(RULES["penalty_limit"])}

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "mode": {"enum": MODES},
        "penalty_limit": {"enum": PENALTY_LIMITS},
        "seed": {"type": ["integer", "null"]},
    },
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "required": ["type", "revision"],
    "properties": {
        "type": {"enum": ["play", "draw", "play_drawn", "bluff", "catch", "continue", "confirm"]},
        "revision": {"type": "integer", "minimum": 0},
        "card": {"type": "string"},
        "quantity": {"type": "integer", "minimum": 1},
        "animal": {"enum": ANIMAL_IDS},
    },
    "additionalProperties": False,
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)

ACTION_FIELDS = {
    "play": {"type", "revision", "card", "quantity", "animal"},
    "play_drawn": {"type", "revision", "quantity", "animal"},
    "bluff": {"type", "revision", "quantity", "animal"},
    "draw": {"type", "revision"},
    "catch": {"type", "revision"},
    "continue": {"type", "revision"},
    "confirm": {"type", "revision"},
}


def _recipe(mode: str) -> List[Tuple[str, Optional[str], int]]:
    """(kind, animal, quantity) triples for the full deck in a given mode."""
    out: List[Tuple[str, Optional[str], int]] = []
    for animal in ANIMAL_IDS:
        for quantity in DECK["animal_quantities"]:
            for _ in range(int(DECK["animal_copies"])):
                out.append(("animal", animal, int(quantity)))
    for quantity in DECK["wild_quantities"]:
        for _ in range(int(DECK["wild_copies"])):
            out.append(("wild", None, int(quantity)))
    if mode == "full":
        for kind in ("all_one", "all_kind"):
            for _ in range(int(DECK[kind])):
                out.append((kind, None, 0))
        for _ in range(int(DECK["ban"])):
            out.append(("ban", None, 0))
    return out


def _make_card(kind: str, animal: Optional[str] = None, quantity: int = 0) -> Dict:
    # The id is an opaque token: it must never reveal the card's kind.
    return {"id": secrets.token_hex(8), "kind": kind, "animal": animal, "quantity": int(quantity)}


def _build_deck(mode: str, rng) -> List[Dict]:
    deck = [_make_card(kind, animal, quantity) for kind, animal, quantity in _recipe(mode)]
    rng.shuffle(deck)
    return deck


def score_pile(cards: List[Dict], animal: str) -> Dict:
    """Count ``animal`` in a revealed pile, applying function and ban cards."""
    bans = sum(1 for card in cards if card["kind"] == "ban")
    blocked = bans % 2 == 1
    active = set()
    breakdown = []
    for card in cards:
        kind = card["kind"]
        entry = {
            "id": card["id"],
            "kind": kind,
            "animal": card.get("animal"),
            "quantity": int(card.get("quantity") or 0),
            "counted": 0,
            "note": "",
        }
        if kind == "ban":
            entry["note"] = "ban_effective" if blocked else "ban_cancelled"
        elif kind in ("all_one", "all_kind"):
            if blocked:
                entry["note"] = "function_blocked"
            elif kind in active:
                entry["note"] = "function_duplicate"
            else:
                active.add(kind)
                entry["note"] = "function_active"
        breakdown.append(entry)
    all_one = "all_one" in active
    all_kind = "all_kind" in active
    total = 0
    for card, entry in zip(cards, breakdown):
        kind = card["kind"]
        if kind not in ("animal", "wild"):
            continue
        quantity = 1 if all_one else int(card.get("quantity") or 0)
        if kind == "wild":
            entry.update(counted=quantity, note="wild")
        elif card.get("animal") == animal:
            entry.update(counted=quantity, note="match")
        elif all_kind:
            entry.update(counted=quantity, note="converted")
        else:
            entry["note"] = "other"
        total += entry["counted"]
    return {
        "count": total,
        "bans": bans,
        "functions_blocked": blocked,
        "all_one": all_one,
        "all_kind": all_kind,
        "breakdown": breakdown,
    }


def claim_limits(state: Dict, added: int = 0) -> Dict:
    """Legal claim window for the active player.

    ``added`` is the number of cards about to enter the pile with this action.
    The cap only uses the public pile size, so it never leaks face-down cards.
    """
    last = state.get("last_claim")
    if last is None:
        return {
            "first": True,
            "min": 1,
            "max": 1,
            "can_raise": True,
            "previous_quantity": 0,
            "same_quantity_animals": list(ANIMAL_IDS),
        }
    pile_size = len(state["pile"]) + added
    cap = max(int(last["quantity"]), MAX_PER_CARD * pile_size)
    bigger = [animal for animal in ANIMAL_IDS if RANK[animal] > RANK[last["animal"]]]
    minimum = int(last["quantity"]) if bigger else int(last["quantity"]) + 1
    return {
        "first": False,
        "min": minimum,
        "max": cap,
        "can_raise": minimum <= cap,
        "previous_quantity": int(last["quantity"]),
        "same_quantity_animals": bigger,
    }


def _claim_error(state: Dict, quantity, animal, added: int) -> Optional[str]:
    if animal not in RANK:
        return "Choose an animal."
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 1:
        return "Choose a quantity."
    limits = claim_limits(state, added)
    if not limits["can_raise"]:
        return "This claim cannot be raised. Call it instead."
    if quantity < limits["min"] or quantity > limits["max"]:
        return "Quantity is out of range."
    if (
        not limits["first"]
        and quantity == limits["previous_quantity"]
        and animal not in limits["same_quantity_animals"]
    ):
        return "Keep the quantity and name a bigger animal, or raise the quantity."
    return None


def _next_player(state: Dict, player_id: str) -> str:
    order = state["turn_order"]
    index = order.index(player_id)
    return order[(index + 1) % len(order)]


def _record_claim(state: Dict, player_id: str, quantity: int, animal: str, source: str) -> None:
    state["claims"].append({
        "player_id": player_id,
        "quantity": int(quantity),
        "animal": animal,
        "source": source,
    })
    state["last_claim"] = {"player_id": player_id, "quantity": int(quantity), "animal": animal}
    state["first_turn"] = False
    state["active_player"] = _next_player(state, player_id)


def _end_reason(state: Dict) -> Optional[str]:
    limit = int(state["config"]["penalty_limit"])
    if any(len(player["penalties"]) >= limit for player in state["players"].values()):
        return "penalty_limit"
    needed = sum(max(0, HAND_SIZE - len(player["hand"])) for player in state["players"].values())
    if needed > len(state["deck"]):
        return "deck_exhausted"
    return None


def _refill(state: Dict) -> None:
    order = state["turn_order"]
    start = order.index(state["start_player"])
    for offset in range(len(order)):
        hand = state["players"][order[(start + offset) % len(order)]]["hand"]
        while len(hand) < HAND_SIZE and state["deck"]:
            hand.append(state["deck"].pop())


def _finish(state: Dict) -> None:
    order = state["turn_order"]
    counts = {pid: len(state["players"][pid]["penalties"]) for pid in order}
    low, high = min(counts.values()), max(counts.values())
    state["winners"] = [pid for pid in order if counts[pid] == low]
    state["most_honest"] = [pid for pid in order if counts[pid] == high]
    state["phase"] = "final_review"
    state["ready"] = []
    state["review_revision"] = state["revision"] + 1


def _after_review(state: Dict) -> None:
    if state["end_reason"]:
        _finish(state)
        return
    _refill(state)
    state["round"] += 1
    state["start_player"] = _next_player(state, state["start_player"])
    state["active_player"] = state["start_player"]
    state["first_turn"] = True
    state["phase"] = "playing"
    state["ready"] = []


def _resolve(state: Dict, catcher: str) -> None:
    claim = state["last_claim"]
    bluffer = claim["player_id"]
    cards = [entry["card"] for entry in state["pile"]]
    scored = score_pile(cards, claim["animal"])
    broken = scored["count"] < int(claim["quantity"])
    loser = bluffer if broken else catcher
    state["players"][loser]["penalties"].extend(cards)
    revealed = []
    for entry, detail in zip(state["pile"], scored["breakdown"]):
        revealed.append({
            "card": copy.deepcopy(entry["card"]),
            "player_id": entry["player_id"],
            "source": entry["source"],
            "counted": detail["counted"],
            "note": detail["note"],
        })
    result = {
        "round": state["round"],
        "catcher": catcher,
        "bluffer": bluffer,
        "claim": {"quantity": int(claim["quantity"]), "animal": claim["animal"]},
        "cards": revealed,
        "count": scored["count"],
        "bans": scored["bans"],
        "functions_blocked": scored["functions_blocked"],
        "all_one": scored["all_one"],
        "all_kind": scored["all_kind"],
        "bluff_broken": broken,
        "loser": loser,
        "taken": len(cards),
        "claims": copy.deepcopy(state["claims"]),
    }
    state["last_result"] = result
    state["log"].append({
        "round": state["round"],
        "catcher": catcher,
        "bluffer": bluffer,
        "claim": result["claim"],
        "count": result["count"],
        "bluff_broken": broken,
        "loser": loser,
        "taken": result["taken"],
    })
    state["log"] = state["log"][-64:]
    state["pile"] = []
    state["claims"] = []
    state["last_claim"] = None
    state["drawn"] = None
    state["first_turn"] = True
    state["ready"] = []
    state["phase"] = "review"
    state["review_revision"] = state["revision"] + 1
    state["end_reason"] = _end_reason(state)


# --------------------------------------------------------------------------- #
# Bot policy: reads only the same authorised view a human player receives.
# --------------------------------------------------------------------------- #

# Prior that a face-down card was played to support the animal its player
# claimed. Claims are public, so conditioning on them is fair inference.
CONSISTENCY = 0.84
BOT_CATCH_BASE = 0.36        # call a claim that has at most this chance of holding up
BOT_PILE_PRESSURE = 0.006    # the bigger the pile, the less a bot wants to inherit it
BOT_CATCH_MAX = 0.52
BOT_RISK_WEIGHT = 0.10       # players near the penalty limit call sooner
BOT_MIN_RAISE = 0.34         # never raise a claim that is less plausible than this
BOT_RAISE_MARGIN = 0.06
BOT_BLUFF_RATE = 0.12        # chance of deliberately pushing a risky claim
BOT_BLUFF_PRESSURE = 0.03    # risky claims get likelier as the pile grows
BOT_RAISE_PUSH = 0.08        # how strongly a pushed claim prefers bigger numbers
BOT_CLAIM_SPAN = 3           # how many steps above the minimum a claim may reach
BOT_BLUFF_BIAS = 0.02        # mild dislike of raising without adding a card


def _card_contribution(card: Dict, animal: str) -> int:
    kind = card["kind"]
    if kind == "wild":
        return int(card.get("quantity") or 0)
    if kind == "animal" and card.get("animal") == animal:
        return int(card.get("quantity") or 0)
    return 0


def _remaining_pool(view: Dict, extra_cards: List[Dict]) -> Counter:
    counts = Counter((kind, animal, quantity) for kind, animal, quantity in _recipe(view["mode"]))
    own = list(view["hand"]) + [entry["card"] for entry in view["pile_known"]] + list(extra_cards)
    for card in own:
        key = (card["kind"], card.get("animal"), int(card.get("quantity") or 0))
        if counts[key] > 0:
            counts[key] -= 1
    return counts


def _slot_distribution(pool: Counter, claim_animal: Optional[str]) -> Dict[Tuple, float]:
    """Card distribution for one face-down pile slot, conditioned on its claim."""
    total = sum(pool.values())
    if total <= 0:
        return {}
    consistent = {
        key for key, count in pool.items() if count > 0
        and ((key[0] == "animal" and key[1] == claim_animal) or key[0] == "wild")
    }
    mass = sum(pool[key] for key in consistent)
    dist = {}
    for key, count in pool.items():
        base = count / total
        if key in consistent and mass > 0:
            dist[key] = CONSISTENCY * (count / mass) + (1.0 - CONSISTENCY) * base
        else:
            dist[key] = (1.0 - CONSISTENCY) * base
    return dist


class _Estimate:
    """How many of ``animal`` the current pile is likely to hold.

    Function cards change the counting rule for the whole pile, so the estimate
    mixes the scenarios in which 变成1种 and 变成1只 are live, discounted by the
    chance that an odd number of ban cards cancels them. Only the caller's own
    hand, own pile cards and the card it is about to play are treated as known;
    every other slot is weighted towards the animal its player claimed.
    """

    def __init__(self, view: Dict):
        self.view = view
        self._tables = {}

    def table(self, animal: str, played: List[Dict], drawn: List[Dict]) -> List[Tuple[float, float, float]]:
        key = (animal, tuple(card["id"] for card in played), tuple(card["id"] for card in drawn))
        if key not in self._tables:
            self._tables[key] = self._build(animal, played, drawn)
        return self._tables[key]

    def p(self, animal: str, quantity: int, played: List[Dict], drawn: List[Dict]) -> float:
        total = 0.0
        for weight, mean, deviation in self.table(animal, played, drawn):
            z = (quantity - 0.5 - mean) / deviation
            total += weight * 0.5 * math.erfc(z / math.sqrt(2))
        return total

    def _build(self, animal: str, played: List[Dict], drawn: List[Dict]) -> List[Tuple[float, float, float]]:
        view = self.view
        pool = _remaining_pool(view, drawn)
        known = [entry["card"] for entry in view["pile_known"]] + list(played)
        slot_claims = view.get("slot_claims") or []
        unknown_slots = []
        for index, entry in enumerate(view["pile"]):
            if entry["card"] is not None:
                continue
            claim_animal = slot_claims[index] if index < len(slot_claims) else None
            dist = _slot_distribution(pool, claim_animal)
            unknown_slots.append(dist)
            # Sampling without replacement: each slot removes its expected card,
            # so an animal cannot be claimed truthfully forever.
            for key, probability in dist.items():
                pool[key] = max(0.0, pool[key] - probability)

        def moments(rule: str) -> Tuple[float, float]:
            mean = variance = 0.0
            for dist in unknown_slots:
                first = second = 0.0
                for (kind, card_animal, quantity), probability in dist.items():
                    if kind not in ("animal", "wild"):
                        continue
                    if rule == "plain":
                        value = quantity if (kind == "wild" or card_animal == animal) else 0
                    elif rule == "kind":
                        value = quantity
                    else:
                        value = 1
                    first += probability * value
                    second += probability * value * value
                mean += first
                variance += max(0.0, second - first * first)
            return mean, variance

        def known_support(rule: str) -> int:
            support = 0
            for card in known:
                kind = card["kind"]
                if kind not in ("animal", "wild"):
                    continue
                quantity = int(card.get("quantity") or 0)
                if rule == "plain":
                    support += quantity if (kind == "wild" or card.get("animal") == animal) else 0
                elif rule == "kind":
                    support += quantity
                else:
                    support += 1
            return support

        def presence(kind: str) -> float:
            if any(card["kind"] == kind for card in known):
                return 1.0
            miss = 1.0
            for dist in unknown_slots:
                miss *= 1.0 - sum(prob for (card_kind, _, _), prob in dist.items() if card_kind == kind)
            return 1.0 - miss

        known_bans = sum(1 for card in known if card["kind"] == "ban")
        if known_bans % 2 == 1:
            blocked = 1.0
        elif not unknown_slots:
            blocked = 0.0
        else:
            even = 1.0
            for dist in unknown_slots:
                even *= 1.0 - 2.0 * sum(prob for (card_kind, _, _), prob in dist.items() if card_kind == "ban")
            blocked = min(1.0, max(0.0, (1.0 - even) / 2.0))
        kind_active = presence("all_kind") * (1.0 - blocked)
        one_active = presence("all_one") * (1.0 - blocked)
        weights = {
            "plain": (1.0 - kind_active) * (1.0 - one_active),
            "kind": kind_active * (1.0 - one_active),
            "one": one_active * (1.0 - kind_active),
            "both": kind_active * one_active,
        }
        table = []
        for rule, weight in weights.items():
            if weight <= 0.0001:
                continue
            effective = "one" if rule == "both" else rule
            mean, variance = moments(effective)
            table.append((
                weight,
                known_support(effective) + mean,
                math.sqrt(max(0.04, variance)),
            ))
        return table or [(1.0, 0.0, 0.2)]


def _best_claim(
    estimate: _Estimate,
    view: Dict,
    limits: Dict,
    played: List[Dict],
    drawn: List[Dict],
    push: bool = False,
):
    if not limits["can_raise"]:
        return None
    last = view["last_claim"]
    upper = min(limits["max"], limits["min"] + BOT_CLAIM_SPAN)
    floor = BOT_MIN_RAISE if push else 0.0
    best = None
    for quantity in range(limits["min"], upper + 1):
        if limits["first"] or last is None or quantity > last["quantity"]:
            animals = ANIMAL_IDS
        else:
            animals = limits["same_quantity_animals"]
        for animal in animals:
            probability = estimate.p(animal, quantity, played, drawn)
            fit = 0.06 if any(_card_contribution(card, animal) > 0 for card in played) else 0.0
            step = quantity - limits["min"]
            if push:
                if probability < floor:
                    continue
                score = BOT_RAISE_PUSH * step + min(probability, 0.6) + fit + random.uniform(-0.02, 0.02)
            else:
                score = probability + fit - 0.01 * step + random.uniform(-0.02, 0.02)
            if best is None or score > best[0]:
                best = (score, {"quantity": quantity, "animal": animal}, probability)
    return best

def _bot_policy(view: Dict) -> Optional[Dict]:
    legal = view["legal_actions"]
    if not legal:
        return None
    base = {"revision": view["revision"]}
    if "confirm" in legal:
        return {**base, "type": "confirm"}
    if "continue" in legal:
        return {**base, "type": "continue"}
    estimate = _Estimate(view)
    limit = int(view["penalty_limit"])
    me = next((player for player in view["players"] if player["is_you"]), None)
    risk = min(1.0, (me["penalty_count"] / limit) if me else 0.0)
    last = view["last_claim"]
    pile_size = int(view["pile_count"])
    limits_play = view["claim_limits"]["play"]
    limits_bluff = view["claim_limits"]["bluff"]
    threshold = min(BOT_CATCH_MAX, BOT_CATCH_BASE + BOT_PILE_PRESSURE * pile_size) - BOT_RISK_WEIGHT * risk
    # A big table reaches a big pile faster, so its bluff pressure scales with the seats.
    table = max(1.0, len(view["players"]) / 3.0)
    push = random.random() < min(0.9, BOT_BLUFF_RATE + BOT_BLUFF_PRESSURE * table * pile_size)

    if "play_drawn" in legal:
        drawn = [view["drawn"]] if view["drawn"] else []
        best = _best_claim(estimate, view, limits_play, drawn, drawn, push)
        if best:
            return {**base, "type": "play_drawn", **best[1]}

    if "catch" in legal and last is not None:
        p_last = estimate.p(last["animal"], int(last["quantity"]), [], [])
        if not limits_bluff["can_raise"] or p_last < threshold:
            return {**base, "type": "catch"}

    def choose(limits: Dict, played: List[Dict], drawn: List[Dict]):
        return (
            _best_claim(estimate, view, limits, played, drawn, push)
            or _best_claim(estimate, view, limits, played, drawn)
        )

    options = []
    if "play" in legal:
        for card in view["hand"]:
            best = choose(limits_play, [card], [])
            if best:
                # Function and ban cards change the count in ways the bot cannot predict.
                penalty = 0.05 if card["kind"] in ("all_one", "all_kind", "ban") else 0.0
                options.append((best[0] - penalty, {"type": "play", "card": card["id"], **best[1]}, best[2]))
    if "bluff" in legal:
        best = choose(limits_bluff, [], [])
        if best:
            options.append((best[0] - BOT_BLUFF_BIAS, {"type": "bluff", **best[1]}, best[2]))
    if options:
        options.sort(key=lambda item: item[0], reverse=True)
        _, action, probability = options[0]
        if "catch" in legal and probability < max(BOT_MIN_RAISE, threshold - BOT_RAISE_MARGIN):
            return {**base, "type": "catch"}
        if "draw" in legal and probability < 0.50 and random.random() < 0.55:
            return {**base, "type": "draw"}
        return {**base, **action}
    if "draw" in legal:
        return {**base, "type": "draw"}
    if "catch" in legal:
        return {**base, "type": "catch"}
    return {**base, "type": legal[0]}

def _fallback_action(view: Dict) -> Optional[Dict]:
    legal = view["legal_actions"]
    base = {"revision": view["revision"]}
    for kind in ("continue", "confirm", "catch", "draw"):
        if kind in legal:
            return {**base, "type": kind}
    limits = view["claim_limits"]["play"]
    if "play" in legal and view["hand"]:
        animals = limits["same_quantity_animals"] or ANIMAL_IDS
        return {**base, "type": "play", "card": view["hand"][0]["id"],
                "quantity": limits["min"], "animal": animals[0]}
    if "play_drawn" in legal:
        animals = limits["same_quantity_animals"] or ANIMAL_IDS
        return {**base, "type": "play_drawn", "quantity": limits["min"], "animal": animals[0]}
    return None


class BluffInZooGame:
    game_id = "bluff_in_zoo"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 6
    supported_player_counts = [2, 3, 4, 5, 6]

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = {} if config is None else config
        if not isinstance(config, dict) or not CONFIG_VALIDATOR.is_valid(config):
            raise ValueError("Bluff in Zoo accepts mode (basic/full) and penalty_limit (20/30/40).")
        order = [player["player_id"] for player in players]
        if not 2 <= len(order) <= 6 or len(set(order)) != len(order):
            raise ValueError("Bluff in Zoo needs 2–6 distinct players.")
        mode = config.get("mode", DEFAULT_CONFIG["mode"])
        penalty_limit = int(config.get("penalty_limit", DEFAULT_CONFIG["penalty_limit"]))
        seed = config.get("seed")
        rng = random.Random(seed) if seed is not None else random
        deck = _build_deck(mode, rng)
        state = {
            "game_id": BluffInZooGame.game_id,
            "config": {"mode": mode, "penalty_limit": penalty_limit},
            "seed": seed,
            "player_meta": copy.deepcopy(players),
            "turn_order": order,
            "players": {pid: {"hand": [], "penalties": []} for pid in order},
            "deck": deck,
            "pile": [],
            "drawn": None,
            "round": 1,
            "start_player": order[0],
            "active_player": order[0],
            "first_turn": True,
            "last_claim": None,
            "claims": [],
            "phase": "playing",
            "revision": 0,
            "review_revision": None,
            "ready": [],
            "last_result": None,
            "log": [],
            "end_reason": None,
            "winners": [],
            "most_honest": [],
            "game_over": False,
        }
        for _ in range(HAND_SIZE):
            for pid in order:
                state["players"][pid]["hand"].append(deck.pop())
        state["start_player"] = rng.choice(order)
        state["active_player"] = state["start_player"]
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state.get("game_over"):
            return []
        phase = state["phase"]
        if phase in ("review", "final_review"):
            if player_id in state["ready"]:
                return []
            return ["confirm"] if phase == "final_review" else ["continue"]
        if phase != "playing" or player_id != state["active_player"]:
            return []
        if state["drawn"]:
            return ["play_drawn"]
        player = state["players"][player_id]
        actions = []
        if player["hand"]:
            actions.append("play")
        if state["deck"]:
            actions.append("draw")
        if state["last_claim"] is None:
            return actions
        if claim_limits(state, 0)["can_raise"]:
            actions.append("bluff")
        actions.append("catch")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action."
        kind = action["type"]
        phase = state["phase"]
        independent_confirmation = (
            kind in ("continue", "confirm")
            and phase in ("review", "final_review")
            and state["review_revision"] is not None
            and state["review_revision"] <= action["revision"] <= state["revision"]
        )
        if action["revision"] != state["revision"] and not independent_confirmation:
            return [], "This decision has already changed."
        if player_id not in state["players"]:
            return [], "Unknown player."
        if kind not in BluffInZooGame.get_legal_actions(state, player_id):
            return [], "It is not your decision."
        if set(action) != ACTION_FIELDS[kind]:
            return [], "Invalid action fields."

        if kind == "play":
            player = state["players"][player_id]
            card = next((entry for entry in player["hand"] if entry["id"] == action["card"]), None)
            if card is None:
                return [], "Choose a card from your hand."
            error = _claim_error(state, action["quantity"], action["animal"], 1)
            if error:
                return [], error
            player["hand"].remove(card)
            state["pile"].append({"card": card, "player_id": player_id, "source": "hand"})
            _record_claim(state, player_id, action["quantity"], action["animal"], "hand")
        elif kind == "draw":
            if not state["deck"]:
                return [], "The deck is empty."
            state["drawn"] = {"player_id": player_id, "card": state["deck"].pop()}
        elif kind == "play_drawn":
            drawn = state["drawn"]
            if not drawn or drawn["player_id"] != player_id:
                return [], "You have no drawn card to play."
            error = _claim_error(state, action["quantity"], action["animal"], 1)
            if error:
                return [], error
            state["pile"].append({"card": drawn["card"], "player_id": player_id, "source": "deck"})
            state["drawn"] = None
            _record_claim(state, player_id, action["quantity"], action["animal"], "deck")
        elif kind == "bluff":
            error = _claim_error(state, action["quantity"], action["animal"], 0)
            if error:
                return [], error
            _record_claim(state, player_id, action["quantity"], action["animal"], "none")
        elif kind == "catch":
            _resolve(state, player_id)
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["turn_order"]):
                if phase == "final_review":
                    state["phase"] = "game_over"
                    state["game_over"] = True
                else:
                    _after_review(state)
        state["revision"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        players = []
        for meta in state["player_meta"]:
            pid = meta["player_id"]
            player = state["players"][pid]
            players.append({
                "player_id": pid,
                "name": meta.get("name", "Guest"),
                "seat": meta.get("seat"),
                "is_bot": bool(meta.get("is_bot")),
                "is_you": pid == viewer_id,
                "hand_count": len(player["hand"]),
                "penalty_count": len(player["penalties"]),
                "is_start": pid == state["start_player"],
                "active": pid == state["active_player"] and state["phase"] == "playing",
                "ready": pid in state["ready"],
            })
        known = [copy.deepcopy(entry) for entry in state["pile"] if entry["player_id"] == viewer_id]
        slots = [
            {
                "player_id": entry["player_id"],
                "source": entry["source"],
                "card": copy.deepcopy(entry["card"]) if entry["player_id"] == viewer_id else None,
            }
            for entry in state["pile"]
        ]
        drawn = None
        if state["drawn"] and state["drawn"]["player_id"] == viewer_id:
            drawn = copy.deepcopy(state["drawn"]["card"])
        return {
            "game_id": BluffInZooGame.game_id,
            "you": viewer_id,
            "phase": state["phase"],
            "round": state["round"],
            "revision": state["revision"],
            "review_revision": state["review_revision"],
            "mode": state["config"]["mode"],
            "penalty_limit": int(state["config"]["penalty_limit"]),
            "players": players,
            "turn_order": list(state["turn_order"]),
            "start_player": state["start_player"],
            "active_player": state["active_player"],
            "first_turn": state["first_turn"],
            "last_claim": copy.deepcopy(state["last_claim"]),
            "claims": copy.deepcopy(state["claims"]),
            "pile_count": len(state["pile"]),
            "pile": slots,
            "pile_known": known,
            "slot_claims": [claim["animal"] for claim in state["claims"] if claim["source"] != "none"],
            "deck_count": len(state["deck"]),
            "drawn": drawn,
            "drawn_player": state["drawn"]["player_id"] if state["drawn"] else None,
            "hand": copy.deepcopy(state["players"].get(viewer_id, {}).get("hand", [])),
            "legal_actions": BluffInZooGame.get_legal_actions(state, viewer_id),
            "claim_limits": {"play": claim_limits(state, 1), "bluff": claim_limits(state, 0)},
            "last_result": copy.deepcopy(state["last_result"]),
            "log": copy.deepcopy(state["log"]),
            "ready": list(state["ready"]),
            "end_reason": state["end_reason"],
            "winners": list(state["winners"]),
            "most_honest": list(state["most_honest"]),
            "game_over": state["game_over"],
            "animals": copy.deepcopy(ANIMALS),
            "card_kinds": copy.deepcopy(CARD_KINDS),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        view = BluffInZooGame.get_public_view(state, bot_id)
        action = _bot_policy(view)
        if action is None:
            return None
        # Never let a heuristic slip stall the room: rehearse on a copy first.
        _, error = BluffInZooGame.apply_action(copy.deepcopy(state), bot_id, action)
        if error:
            return _fallback_action(view)
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
