"""菇菌奋战 / Mushroom Fight: a 2–4 player party game of poker hands and nerve.

Rules source: the Bilibili tutorial BV1c5Cyz9Ey4. The physical game was shown
at BGM Shanghai in December 2026 and no official rulebook was reachable online,
so every rule below comes from that video plus the inferences listed in
designs/task258.md (time-coded read, confidence table, open questions).

One round in one paragraph: everybody gets eight cards, secretly keeps one as a
personal card, puts one face down into a public pool and lays the other six face
down in ascending order. In seat order everybody then places four mushroom
tokens on cards in front of other players, and only the fourth placement may
go on a pool card. A solid token flips the card it claims, a hollow token
claims it face down. Everybody shows five cards, personal card plus four
claimed, and the best poker-style hand scores the first-place and second-place
points on the reference card. Four rounds, highest total wins.
"""
import copy
import json
import random
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks


CATALOG = json.loads(
    (Path(__file__).parent / "assets/mushroom_fight/cards.json").read_text(encoding="utf-8")
)
COLORS: Dict[str, Dict] = {color["code"]: color for color in CATALOG["colors"]}
COLOR_ORDER: Dict[str, int] = {
    color["code"]: index for index, color in enumerate(CATALOG["colors"])
}
NUMBERS: List[int] = list(CATALOG["numbers"])
RANKS: Dict[str, Dict] = {rank["id"]: rank for rank in CATALOG["hand_ranks"]}
TOTAL_ROUNDS = int(CATALOG["rounds"])
HAND_SIZE = int(CATALOG["hand_size"])
FRONT_SIZE = int(CATALOG["front_size"])
PLACEMENTS = int(CATALOG["placements"])
TOKENS: Dict[str, int] = {key: int(value) for key, value in CATALOG["tokens"].items()}
COPIES_PER_NUMBER = len(COLORS)

TOKEN_NORMAL = "normal"
TOKEN_SPECIAL = "special"

STAGE_SETUP = "setup"
STAGE_PLACING = "placing"
STAGE_ROUND_OVER = "round_over"
STAGE_FINAL_REVIEW = "final_review"
STAGE_GAME_OVER = "game_over"
REVEAL_STAGES = (STAGE_ROUND_OVER, STAGE_FINAL_REVIEW, STAGE_GAME_OVER)

MAX_LOG_ENTRIES = 60

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"seed": {"type": "integer"}},
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["setup", "place", "next_round", "confirm_end"]},
        "turn": {"type": "integer"},
        "personal": {"type": "string"},
        "pool": {"type": "string"},
        "token": {"enum": [TOKEN_NORMAL, TOKEN_SPECIAL]},
        "target": {"type": "string"},
    },
    "required": ["type", "turn"],
    "additionalProperties": False,
}


def _build_cards() -> Dict[str, Dict]:
    cards: Dict[str, Dict] = {}
    for code, color in COLORS.items():
        for number in NUMBERS:
            card_id = f"{code}{number}"
            cards[card_id] = {
                "id": card_id,
                "code": code,
                "color": color["id"],
                "number": number,
            }
    return cards


CARDS: Dict[str, Dict] = _build_cards()
DECK: List[str] = list(CARDS)


# --- Slots ---------------------------------------------------------------
# A card is addressed by where it sits, never by its identity, so a hidden card
# can be sent to the browser without leaking its number.

def front_slot(owner_id: str, index: int) -> str:
    return f"front:{owner_id}:{index}"


def pool_slot(index: int) -> str:
    return f"pool:{index}"


def personal_slot(owner_id: str) -> str:
    return f"personal:{owner_id}"


def _parse_slot(slot: str) -> Tuple[str, Optional[str], Optional[int]]:
    parts = slot.split(":")
    if parts[0] == "pool" and len(parts) == 2 and parts[1].isdigit():
        return "pool", None, int(parts[1])
    if parts[0] == "front" and len(parts) == 3 and parts[2].isdigit():
        return "front", parts[1], int(parts[2])
    if parts[0] == "personal" and len(parts) == 2:
        return "personal", parts[1], None
    raise ValueError(f"unknown slot: {slot}")


def _slot_card(state: Dict, slot: str) -> str:
    kind, owner, index = _parse_slot(slot)
    if kind == "front":
        return state["players"][owner]["front"][index]
    if kind == "pool":
        return state["pool"][index]["card"]
    return state["players"][owner]["personal"]


def _slot_claim(state: Dict, slot: str) -> Optional[Dict]:
    kind, owner, index = _parse_slot(slot)
    if kind == "front":
        return state["players"][owner]["front_claims"][index]
    if kind == "pool":
        return state["pool"][index]["claim"]
    return None


def _slot_owner(state: Dict, slot: str) -> str:
    kind, owner, index = _parse_slot(slot)
    if kind == "pool":
        return state["pool"][index]["owner"]
    return owner


def _slot_visible(state: Dict, viewer_id: str, slot: str) -> bool:
    """Whether `viewer_id` may see the number printed on the card in `slot`.

    You always know the cards you laid down yourself. A solid token flips its
    card for everybody, a hollow token leaves it face down until the showdown,
    and the showdown reveals the whole table.
    """
    if state["stage"] in REVEAL_STAGES:
        return True
    if _slot_owner(state, slot) == viewer_id:
        return True
    claim = _slot_claim(state, slot)
    return bool(claim and claim["token"] == TOKEN_NORMAL)


def _card_view(card_id: str, visible: bool) -> Dict:
    card = CARDS[card_id]
    return {
        "id": card_id if visible else None,
        "code": card["code"],
        "color": card["color"],
        "number": card["number"] if visible else None,
    }


def _slot_view(state: Dict, viewer_id: str, slot: str) -> Dict:
    kind, owner, index = _parse_slot(slot)
    claim = _slot_claim(state, slot)
    return {
        "slot": slot,
        "kind": kind,
        "index": index,
        "owner": _slot_owner(state, slot),
        "card": _card_view(_slot_card(state, slot), _slot_visible(state, viewer_id, slot)),
        "face_up": state["stage"] in REVEAL_STAGES
        or bool(claim and claim["token"] == TOKEN_NORMAL),
        "claimed_by": claim["by"] if claim else None,
        "token": claim["token"] if claim else None,
    }


# --- Small state helpers -------------------------------------------------

def _as_tuple(value):
    return tuple(_as_tuple(item) for item in value) if isinstance(value, (list, tuple)) else value


def _json_random_state(rng: random.Random) -> List:
    version, numbers, gaussian = rng.getstate()
    return [version, list(numbers), gaussian]


def _rng(state: Dict) -> random.Random:
    rng = random.Random()
    rng.setstate(_as_tuple(state["rng_state"]))
    return rng


def _name(state: Dict, player_id: str) -> str:
    return state["player_meta"].get(player_id, {}).get("name", player_id)


def _log(state: Dict, zh: str, en: str) -> None:
    state["log"].append({"zh": zh, "en": en})
    if len(state["log"]) > MAX_LOG_ENTRIES:
        del state["log"][: len(state["log"]) - MAX_LOG_ENTRIES]


def _new_player() -> Dict:
    return {
        "score": 0,
        "hand": [],
        "submitted": False,
        "personal": None,
        "pool_card": None,
        "front": [],
        "front_claims": [],
        "tokens": dict(TOKENS),
        "claimed": [],
        "star": True,
        "star_broken": False,
        "round_points": None,
    }


def _front_sort_key(card_id: str) -> Tuple[int, int]:
    card = CARDS[card_id]
    return card["number"], COLOR_ORDER[card["code"]]


# --- Hand ranking --------------------------------------------------------

def evaluate_hand(numbers: Sequence[int]) -> Tuple[str, int, int]:
    """Rank exactly five card numbers.

    Returns ``(category_id, primary, secondary)``. Categories compare by tier
    first, then by the numbers that build the pattern. Kickers never break a
    tie, which is what keeps the star token meaningful.
    """
    if len(numbers) != 5:
        raise ValueError("a showdown hand is exactly five cards")
    counts = Counter(numbers)
    ordered = sorted(counts.items(), key=lambda item: (-item[1], -item[0]))
    frequency = [count for _, count in ordered]
    distinct = sorted(counts)
    if frequency[0] == 4:
        return "four_kind", ordered[0][0], 0
    if frequency[0] == 3 and frequency[1] == 2:
        return "full_house", ordered[0][0], ordered[1][0]
    if len(distinct) == 5 and distinct[-1] - distinct[0] == 4:
        return "straight", distinct[-1], 0
    if frequency[0] == 3:
        return "three_kind", ordered[0][0], 0
    if frequency[0] == 2 and frequency[1] == 2:
        pairs = sorted((number for number, count in counts.items() if count == 2), reverse=True)
        return "two_pair", pairs[0], pairs[1]
    if len(distinct) == 4 and distinct[-1] - distinct[0] == 3:
        return "four_run", distinct[-1], 0
    if frequency[0] == 2:
        return "one_pair", ordered[0][0], 0
    return "high_card", distinct[-1], 0


def _strength(row: Dict) -> Tuple[int, int, int, int]:
    return (
        RANKS[row["category"]]["tier"],
        row["primary"],
        row["secondary"],
        1 if row["star"] else 0,
    )


def _hand_value(numbers: Sequence[int]) -> float:
    """Scalar worth of a five-card hand, used by the bot."""
    category, primary, secondary = evaluate_hand(numbers)
    rank = RANKS[category]
    return 0.6 * rank["first"] + 0.4 * rank["second"] + 0.02 * primary + 0.005 * secondary


# --- Round flow ----------------------------------------------------------

def _deal_round(state: Dict) -> None:
    rng = _rng(state)
    deck = list(DECK)
    rng.shuffle(deck)
    state["rng_state"] = _json_random_state(rng)
    order = state["turn_order"]
    for index, player_id in enumerate(order):
        score = state["players"][player_id]["score"]
        state["players"][player_id] = _new_player()
        state["players"][player_id]["score"] = score
        state["players"][player_id]["hand"] = deck[index * HAND_SIZE:(index + 1) * HAND_SIZE]
    state["unused"] = deck[len(order) * HAND_SIZE:]
    starter = state["starter"]
    rotation = order.index(starter)
    state["round_order"] = order[rotation:] + order[:rotation]
    state.update(
        pool=[],
        stage=STAGE_SETUP,
        active_player=None,
        turn_index=0,
        placement=0,
        ready=[],
        round_result=None,
        last_action=None,
    )


def _legal_targets(state: Dict, player_id: str) -> List[str]:
    if state["stage"] != STAGE_PLACING or state["active_player"] != player_id:
        return []
    targets: List[str] = []
    for owner_id in state["round_order"]:
        if owner_id == player_id:
            continue
        claims = state["players"][owner_id]["front_claims"]
        for index, claim in enumerate(claims):
            if claim is None:
                targets.append(front_slot(owner_id, index))
    # Only the fourth placement may reach into the public pool.
    if state["placement"] == PLACEMENTS - 1:
        for index, entry in enumerate(state["pool"]):
            if entry["claim"] is None:
                targets.append(pool_slot(index))
    return targets


def _begin_placing(state: Dict) -> None:
    order = state["round_order"]
    state["pool"] = [
        {"card": state["players"][player_id]["pool_card"], "owner": player_id, "claim": None}
        for player_id in order
    ]
    state.update(stage=STAGE_PLACING, turn_index=0, placement=0, active_player=order[0])
    _skip_blocked(state)


def _skip_blocked(state: Dict) -> None:
    """Safety valve: a player with no legal target is stepped over."""
    order = state["round_order"]
    guard = len(order) * PLACEMENTS + 1
    while (
        state["stage"] == STAGE_PLACING
        and not _legal_targets(state, state["active_player"])
        and guard > 0
    ):
        guard -= 1
        state["turn_index"] += 1
        if state["turn_index"] >= len(order):
            state["turn_index"] = 0
            state["placement"] += 1
        if state["placement"] >= PLACEMENTS:
            _resolve_round(state)
            return
        state["active_player"] = order[state["turn_index"]]


def _advance_placing(state: Dict) -> None:
    order = state["round_order"]
    state["turn_index"] += 1
    if state["turn_index"] >= len(order):
        state["turn_index"] = 0
        state["placement"] += 1
    if state["placement"] >= PLACEMENTS:
        _resolve_round(state)
        return
    state["active_player"] = order[state["turn_index"]]
    _skip_blocked(state)


def _resolve_round(state: Dict) -> None:
    rows: List[Dict] = []
    for player_id in state["round_order"]:
        player = state["players"][player_id]
        cards = [player["personal"]] + [_slot_card(state, slot) for slot in player["claimed"]]
        category, primary, secondary = evaluate_hand([CARDS[card]["number"] for card in cards])
        rows.append({
            "player_id": player_id,
            "cards": cards,
            "category": category,
            "primary": primary,
            "secondary": secondary,
            "star": bool(player["star"]),
        })
    rows.sort(key=_strength, reverse=True)
    index = 0
    while index < len(rows):
        key = _strength(rows[index])
        end = index + 1
        while end < len(rows) and _strength(rows[end]) == key:
            end += 1
        place = index + 1
        tied = end - index > 1
        for row in rows[index:end]:
            rank = RANKS[row["category"]]
            row["place"] = place
            row["tied"] = tied
            row["points"] = rank["first"] if place == 1 else rank["second"] if place == 2 else 0
        index = end

    for row in rows:
        player = state["players"][row["player_id"]]
        meta = state["player_meta"][row["player_id"]]
        player["score"] += row["points"]
        player["round_points"] = row["points"]
        rank = RANKS[row["category"]]
        row.update(
            name=meta["name"],
            seat=meta.get("seat", 0),
            is_bot=meta["is_bot"],
            total=player["score"],
            category_zh=rank["zh"],
            category_en=rank["en"],
            star_broken=player["star_broken"],
            personal=player["personal"],
            claimed=[
                {
                    "slot": slot,
                    "card": _slot_card(state, slot),
                    "kind": _parse_slot(slot)[0],
                    "owner": _slot_owner(state, slot),
                    "token": _slot_claim(state, slot)["token"],
                }
                for slot in player["claimed"]
            ],
        )

    leftover = {}
    for player_id in state["round_order"]:
        player = state["players"][player_id]
        leftover[player_id] = [
            card for card, claim in zip(player["front"], player["front_claims"]) if claim is None
        ]
    result = {
        "round": state["round"],
        "rows": rows,
        "pool": [
            {
                "index": index,
                "card": entry["card"],
                "owner": entry["owner"],
                "claimed_by": entry["claim"]["by"] if entry["claim"] else None,
                "token": entry["claim"]["token"] if entry["claim"] else None,
            }
            for index, entry in enumerate(state["pool"])
        ],
        "leftover": leftover,
    }
    state["round_result"] = result
    state["history"].append(copy.deepcopy(result))
    state.update(stage=STAGE_ROUND_OVER, active_player=None, ready=[], last_action=None)
    leader = rows[0]
    _log(
        state,
        f"第 {state['round']} 轮结算：{leader['name']} 以{RANKS[leader['category']]['zh']}拿下 {leader['points']} 分。",
        f"Round {state['round']} scored: {leader['name']} took {leader['points']} with "
        f"{RANKS[leader['category']]['en']}.",
    )


def _enter_final_review(state: Dict) -> None:
    final: Dict[str, Dict] = {}
    for player_id in state["turn_order"]:
        rounds = []
        for result in state["history"]:
            row = next(item for item in result["rows"] if item["player_id"] == player_id)
            rounds.append({
                "round": result["round"],
                "place": row["place"],
                "tied": row["tied"],
                "category": row["category"],
                "category_zh": row["category_zh"],
                "category_en": row["category_en"],
                "points": row["points"],
                "total_after": row["total"],
                "cards": list(row["cards"]),
            })
        final[player_id] = {"total": state["players"][player_id]["score"], "rounds": rounds}
    best = max(entry["total"] for entry in final.values())
    state["final_scores"] = final
    state["winners"] = [
        player_id for player_id in state["turn_order"] if final[player_id]["total"] == best
    ]
    state.update(stage=STAGE_FINAL_REVIEW, ready=[])
    _log(state, "四轮结束，进入终局计分。", "Four rounds are done. Final scoring begins.")


# --- Actions -------------------------------------------------------------

def _apply_setup(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    player = state["players"][player_id]
    personal, pool = action["personal"], action["pool"]
    if personal == pool:
        return [], "Pick two different cards"
    if personal not in player["hand"] or pool not in player["hand"]:
        return [], "Those cards are not in your hand"
    rest = [card for card in player["hand"] if card not in (personal, pool)]
    if len(rest) != FRONT_SIZE:
        return [], "Pick exactly one personal card and one pool card"
    player["personal"] = personal
    player["pool_card"] = pool
    player["front"] = sorted(rest, key=_front_sort_key)
    player["front_claims"] = [None] * FRONT_SIZE
    player["hand"] = []
    player["submitted"] = True
    name = _name(state, player_id)
    _log(state, f"{name} 已选好个人牌和公共牌。", f"{name} locked in a personal card and a pool card.")
    events = [{"type": "mf:setup", "player_id": player_id}]
    if all(member["submitted"] for member in state["players"].values()):
        _begin_placing(state)
        events.append({"type": "mf:placing", "round": state["round"]})
    return events, None


def _apply_place(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
    target = action["target"]
    token = action["token"]
    if target not in _legal_targets(state, player_id):
        return [], "That card cannot be claimed"
    player = state["players"][player_id]
    if player["tokens"].get(token, 0) <= 0:
        return [], "That token is already used"
    kind, owner, index = _parse_slot(target)
    claim = {"by": player_id, "token": token}
    if kind == "front":
        state["players"][owner]["front_claims"][index] = claim
        where_zh = f"{_name(state, owner)} 面前的第 {index + 1} 张牌"
        where_en = f"card {index + 1} in front of {_name(state, owner)}"
    else:
        state["pool"][index]["claim"] = claim
        where_zh = f"公共区第 {index + 1} 张牌"
        where_en = f"pool card {index + 1}"
    player["tokens"][token] -= 1
    player["claimed"].append(target)
    star_lost = kind == "pool" and token == TOKEN_SPECIAL
    if star_lost:
        player["star"] = False
        player["star_broken"] = True
    state["last_action"] = {
        "type": "place",
        "player_id": player_id,
        "target": target,
        "token": token,
        "star_lost": star_lost,
    }
    name = _name(state, player_id)
    token_zh = "普通蘑菇标记" if token == TOKEN_NORMAL else "镂空蘑菇标记"
    token_en = "solid token" if token == TOKEN_NORMAL else "hollow token"
    _log(state, f"{name} 用{token_zh}拿走了{where_zh}。", f"{name} used a {token_en} on {where_en}.")
    if star_lost:
        _log(
            state,
            f"{name} 用镂空标记拿了公共区的牌，星星标记翻到背面。",
            f"{name} took a pool card with the hollow token and flipped their star face down.",
        )
    events = [{
        "type": "mf:place",
        "player_id": player_id,
        "target": target,
        "token": token,
        "star_lost": star_lost,
    }]
    _advance_placing(state)
    if state["stage"] == STAGE_ROUND_OVER:
        events.append({"type": "mf:round_scored", "round": state["round"]})
    return events, None


def _apply_ready(state: Dict, player_id: str, kind: str) -> List[Dict]:
    state["ready"].append(player_id)
    events = [{"type": "mf:ready", "player_id": player_id, "stage": state["stage"]}]
    if len(state["ready"]) < len(state["turn_order"]):
        return events
    if kind == "confirm_end":
        state.update(stage=STAGE_GAME_OVER, game_over=True)
        _log(state, "所有人确认了终局结果，本局结束。", "Everybody confirmed the final result. Game over.")
        events.append({"type": "mf:game_over"})
        return events
    if state["round"] >= TOTAL_ROUNDS:
        _enter_final_review(state)
        events.append({"type": "mf:final_review"})
        return events
    state["round"] += 1
    order = state["turn_order"]
    starter = order[(order.index(state["starter"]) + 1) % len(order)]
    state["starter"] = starter
    _deal_round(state)
    _log(
        state,
        f"第 {state['round']} 轮开始，{_name(state, starter)} 持有起始标记。",
        f"Round {state['round']} begins. {_name(state, starter)} holds the start marker.",
    )
    events.append({"type": "mf:round_start", "round": state["round"]})
    return events


# --- Bot -----------------------------------------------------------------
# A purpose-built inference policy: it tracks which numbers are still unseen,
# uses the ascending order of every front row to bound a face-down card, and
# samples completions of its own five-card hand to price each target. See
# designs/task258.md §8.

def _bot_setup(state: Dict, bot_id: str, turn: int) -> Dict:
    hand = state["players"][bot_id]["hand"]
    counts = Counter(CARDS[card]["number"] for card in hand)

    def keep_value(card_id: str) -> Tuple[int, int, int]:
        number = CARDS[card_id]["number"]
        neighbours = sum(counts.get(number + delta, 0) for delta in (-2, -1, 1, 2))
        return counts[number], neighbours, number

    personal = max(hand, key=keep_value)
    pool = min((card for card in hand if card != personal), key=keep_value)
    return {"type": "setup", "turn": turn, "personal": personal, "pool": pool}


def _bot_known_numbers(state: Dict, bot_id: str) -> List[int]:
    player = state["players"][bot_id]
    known = [CARDS[player["personal"]]["number"]]
    for slot in player["claimed"]:
        if _slot_visible(state, bot_id, slot):
            known.append(CARDS[_slot_card(state, slot)]["number"])
    return known


def _bot_unseen(state: Dict, bot_id: str) -> Dict[int, int]:
    seen: Counter = Counter()
    bot = state["players"][bot_id]
    seen[CARDS[bot["personal"]]["number"]] += 1
    for card in bot["front"]:
        seen[CARDS[card]["number"]] += 1
    for player_id, other in state["players"].items():
        if player_id == bot_id:
            continue
        for card, claim in zip(other["front"], other["front_claims"]):
            if claim and claim["token"] == TOKEN_NORMAL:
                seen[CARDS[card]["number"]] += 1
    for entry in state["pool"]:
        if entry["owner"] == bot_id or (entry["claim"] and entry["claim"]["token"] == TOKEN_NORMAL):
            seen[CARDS[entry["card"]]["number"]] += 1
    return {number: max(0, COPIES_PER_NUMBER - seen[number]) for number in NUMBERS}


def _slot_distribution(state: Dict, bot_id: str, slot: str, unseen: Dict[int, int]) -> List[Tuple[int, float]]:
    if _slot_visible(state, bot_id, slot):
        return [(CARDS[_slot_card(state, slot)]["number"], 1.0)]
    kind, owner, index = _parse_slot(slot)
    low, high = NUMBERS[0], NUMBERS[-1]
    if kind == "front":
        row = state["players"][owner]["front"]
        for left in range(index - 1, -1, -1):
            if _slot_visible(state, bot_id, front_slot(owner, left)):
                low = max(low, CARDS[_slot_card(state, front_slot(owner, left))]["number"])
                break
        for right in range(index + 1, len(row)):
            if _slot_visible(state, bot_id, front_slot(owner, right)):
                high = min(high, CARDS[_slot_card(state, front_slot(owner, right))]["number"])
                break
    options = [(number, float(unseen[number])) for number in NUMBERS
               if low <= number <= high and unseen[number] > 0]
    if not options:
        options = [(number, float(unseen[number])) for number in NUMBERS if unseen[number] > 0]
    return options or [(NUMBERS[-1], 1.0)]


def _expected_hand_value(known: Sequence[int], unseen: Dict[int, int], rng: random.Random,
                         samples: int = 36) -> float:
    need = 5 - len(known)
    if need <= 0:
        return _hand_value(known[:5])
    pool = [number for number, count in unseen.items() for _ in range(count)]
    while len(pool) < need:
        pool.append(NUMBERS[-1])
    total = 0.0
    for _ in range(samples):
        total += _hand_value(list(known) + rng.sample(pool, need))
    return total / samples


def _bot_place(state: Dict, bot_id: str, turn: int) -> Optional[Dict]:
    player = state["players"][bot_id]
    targets = _legal_targets(state, bot_id)
    if not targets:
        return None
    known = _bot_known_numbers(state, bot_id)
    unseen = _bot_unseen(state, bot_id)
    rng = random.Random(f"{state['round']}:{turn}:{bot_id}")
    best: Optional[Tuple[float, str, str]] = None
    for slot in targets:
        options = _slot_distribution(state, bot_id, slot, unseen)
        weight = sum(weight for _, weight in options) or 1.0
        value = sum(
            (option_weight / weight) * _expected_hand_value(known + [number], unseen, rng)
            for number, option_weight in options
        )
        visible = _slot_visible(state, bot_id, slot)
        in_pool = _parse_slot(slot)[0] == "pool"
        for token in (TOKEN_NORMAL, TOKEN_SPECIAL):
            if player["tokens"].get(token, 0) <= 0:
                continue
            score = value
            if token == TOKEN_SPECIAL:
                # A hollow token keeps the card dark for the table, but taking a
                # pool card with it gives up the star tie-break.
                score += 0.30 if not visible else -0.25
                if in_pool:
                    score -= 0.90
            if best is None or score > best[0]:
                best = (score, slot, token)
    if best is None:
        return None
    return {"type": "place", "turn": turn, "target": best[1], "token": best[2]}


def _public_bot_action(action: Dict) -> Dict:
    """Setup picks are secret, placements are public table actions."""
    if action.get("type") == "setup":
        return {"type": "setup", "turn": action.get("turn")}
    return {key: value for key, value in action.items() if key != "delay_ms"}


def _validate_saved_state(state: Dict) -> None:
    required = {"players", "turn_order", "round", "stage", "rng_state", "player_meta"}
    if not isinstance(state, dict) or not required <= set(state):
        raise ValueError("Invalid Mushroom Fight save")


class MushroomFightGame:
    game_id = "mushroom_fight"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility=_public_bot_action,
        bot_delay_ms=600,
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Mushroom Fight needs a valid configuration")
        if not 2 <= len(players) <= 4:
            raise ValueError("Mushroom Fight needs 2–4 players")
        ids = [player["player_id"] for player in players]
        if len(set(ids)) != len(ids):
            raise ValueError("Players must be distinct")
        rng = random.Random(config.get("seed"))
        meta = {}
        for index, player in enumerate(players):
            player_id = player["player_id"]
            meta[player_id] = {
                "player_id": player_id,
                "name": player.get("name") or player_id,
                "seat": player.get("seat", index),
                "is_bot": bool(player.get("is_bot", False)),
            }
        order = sorted(meta, key=lambda player_id: (meta[player_id]["seat"], player_id))
        state = {
            "game_id": MushroomFightGame.game_id,
            "config": copy.deepcopy(config),
            "player_meta": meta,
            "turn_order": order,
            "players": {player_id: _new_player() for player_id in order},
            "pool": [],
            "unused": [],
            "round": 1,
            "stage": STAGE_SETUP,
            "starter": order[0],
            "round_order": list(order),
            "turn_index": 0,
            "placement": 0,
            "active_player": None,
            "turn": 1,
            "ready": [],
            "round_result": None,
            "history": [],
            "final_scores": None,
            "winners": [],
            "game_over": False,
            "last_action": None,
            "log": [],
            "rng_state": _json_random_state(rng),
        }
        _deal_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        stage = state["stage"]
        if stage == STAGE_SETUP:
            return [] if state["players"][player_id]["submitted"] else ["setup"]
        if stage == STAGE_PLACING:
            return ["place"] if _legal_targets(state, player_id) else []
        if stage == STAGE_ROUND_OVER:
            return [] if player_id in state["ready"] else ["next_round"]
        if stage == STAGE_FINAL_REVIEW:
            return [] if player_id in state["ready"] else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if player_id not in state["players"]:
            return [], "Unknown player"
        kind = action["type"]
        if kind not in MushroomFightGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        if kind == "place" and action["turn"] != state["turn"]:
            return [], "This decision is no longer available"
        if kind == "setup":
            events, error = _apply_setup(state, player_id, action)
        elif kind == "place":
            events, error = _apply_place(state, player_id, action)
        else:
            events, error = _apply_ready(state, player_id, kind), None
        if error:
            return [], error
        state["turn"] += 1
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        stage = state["stage"]
        reveal = stage in REVEAL_STAGES
        players_view = []
        for index, player_id in enumerate(state["turn_order"]):
            player = state["players"][player_id]
            meta = state["player_meta"][player_id]
            players_view.append({
                "player_id": player_id,
                "name": meta["name"],
                "seat": meta.get("seat", index),
                "is_bot": meta["is_bot"],
                "is_you": player_id == viewer_id,
                "is_active": stage == STAGE_PLACING and player_id == state["active_player"],
                "is_starter": player_id == state["starter"],
                "score": player["score"],
                "round_points": player["round_points"],
                "star": player["star"],
                "star_broken": player["star_broken"],
                "tokens": dict(player["tokens"]),
                "submitted": player["submitted"],
                "ready": player_id in state["ready"],
                "placements_left": PLACEMENTS - len(player["claimed"]),
                "hand": [_card_view(card, True) for card in player["hand"]]
                if player_id == viewer_id else [],
                "personal": _slot_view(state, viewer_id, personal_slot(player_id))
                if player["personal"] else None,
                "front": [
                    _slot_view(state, viewer_id, front_slot(player_id, slot_index))
                    for slot_index in range(len(player["front"]))
                ],
                "claimed": [_slot_view(state, viewer_id, slot) for slot in player["claimed"]],
            })
        return {
            "game_id": MushroomFightGame.game_id,
            "stage": stage,
            "round": state["round"],
            "total_rounds": TOTAL_ROUNDS,
            "placements": PLACEMENTS,
            "turn": state["turn"],
            "you": viewer_id,
            "active_player": state["active_player"] if stage == STAGE_PLACING else None,
            "active_player_id": state["active_player"] if stage == STAGE_PLACING else None,
            "starter": state["starter"],
            "placement": state["placement"] if stage == STAGE_PLACING else None,
            "turn_order": list(state["turn_order"]),
            "round_order": list(state["round_order"]),
            "players": players_view,
            "pool": [_slot_view(state, viewer_id, pool_slot(index))
                     for index in range(len(state["pool"]))],
            "ready": list(state["ready"]),
            "player_count": len(state["turn_order"]),
            "round_result": copy.deepcopy(state["round_result"]) if reveal else None,
            "history": copy.deepcopy(state["history"]) if reveal else [],
            "final_scores": copy.deepcopy(state["final_scores"])
            if stage in (STAGE_FINAL_REVIEW, STAGE_GAME_OVER) else None,
            "winners": list(state["winners"])
            if stage in (STAGE_FINAL_REVIEW, STAGE_GAME_OVER) else [],
            "game_over": state["game_over"],
            "legal_actions": MushroomFightGame.get_legal_actions(state, viewer_id),
            "legal_targets": _legal_targets(state, viewer_id),
            "last_action": copy.deepcopy(state["last_action"]),
            "ranks": copy.deepcopy(CATALOG["hand_ranks"]),
            "colors": copy.deepcopy(CATALOG["colors"]),
            "log": list(state["log"]),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = MushroomFightGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        turn = state["turn"]
        if "setup" in legal:
            return _bot_setup(state, bot_id, turn)
        if "place" in legal:
            return _bot_place(state, bot_id, turn)
        if "next_round" in legal:
            return {"type": "next_round", "turn": turn}
        return {"type": "confirm_end", "turn": turn}

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        restored = copy.deepcopy(payload)
        _validate_saved_state(restored)
        return restored


__all__ = [
    "ACTION_SCHEMA",
    "CARDS",
    "CATALOG",
    "CONFIG_SCHEMA",
    "DECK",
    "PLACEMENTS",
    "RANKS",
    "STAGE_FINAL_REVIEW",
    "STAGE_GAME_OVER",
    "STAGE_PLACING",
    "STAGE_ROUND_OVER",
    "STAGE_SETUP",
    "TOTAL_ROUNDS",
    "MushroomFightGame",
    "evaluate_hand",
    "front_slot",
    "personal_slot",
    "pool_slot",
]
