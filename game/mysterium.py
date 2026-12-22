"""Mysterium (诡秘豪宅, also published as 诡秘庄园): a silent ghost guides psychics.

Rules implemented (see designs/task262.md):
- Phase 1 (seven hours): the ghost gives every psychic one to four vision cards
  per round. Each psychic must find, in order, their own suspect, location and
  weapon among the cards on the table. A correct guess advances them to the next
  category; a wrong guess keeps their vision cards and adds more next round.
- Clairvoyancy: a psychic may put one agree/disagree token on another psychic's
  guess. A correct prediction moves them one step on the clairvoyancy track; a
  psychic who finishes all three cards gains one step per hour still on the clock.
- Crows: the ghost may discard vision cards and redraw, within the limit set by
  the difficulty.
- Phase 2: once every psychic has solved their combination, the ghost secretly
  names one group as the culprit and projects three vision cards for it. Psychics
  vote in three waves by clairvoyancy level, seeing one, two or three cards.
  The group with the most votes is accused; a tie is broken by the most
  clairvoyant voter.
- Everyone wins together or loses together.

Online adaptations (documented in the design notes):
- One seat is one psychic. The official two- and three-player rule where a
  player controls two psychics is not used; small games instead add decoy groups
  in phase 2, as the official low-player variant does.
- There is no sand timer. A round resolves once every pending psychic has locked
  their guess and, when clairvoyancy tokens are in play, every psychic has
  finished placing tokens.
- The ghost's hand refills to seven at the start of each round instead of after
  every single projection, so one Agent decision can cover the whole round.
  A hand that runs empty mid-round is topped up at once; if the deck is empty
  too, the round moves straight to the psychics' guesses.

Hidden information is enforced in :meth:'MysteriumGame.get_public_view': a
psychic never receives an assignment, the ghost's hand, the culprit group
before the reveal, or anyone's vote before the tally.
"""
import copy
import json
import random
import secrets
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator

from game.agent_runtime import AgentImage, AgentRequest, AgentRole, encode_image_file
from game.server_hooks import GameServerHooks

GAME_ID = "mysterum"
AGENT_GHOST_ID = "agent:ghost"
AGENT_GHOST_NAME = "Agent 鬼魂"

GHOST_MODES = ("human", "agent")
DIFFICULTIES = ("easy", "normal", "hard")
CATEGORIES = ("suspect", "location", "weapon")
CATEGORY_INDEX = {name: index for index, name in enumerate(CATEGORIES)}

MAX_ROUNDS = 7
HAND_SIZE = 7
MAX_VISION_CARDS = 4
FINISHED = len(CATEGORIES)

# Official setup table: cards per category by difficulty and number of
# psychics (4 on Easy with one psychic, up to 9 on Hard with five or six).
CARD_COUNTS: Dict[str, Dict[int, int]] = {
    "easy": {1: 4, 2: 5, 3: 5, 4: 6, 5: 6, 6: 7},
    "normal": {1: 5, 2: 6, 3: 6, 4: 7, 5: 8, 6: 8},
    "hard": {1: 6, 2: 7, 3: 7, 4: 8, 5: 9, 6: 9},
}
# Crows: "round" = one discard action every round, "game" = a fixed budget.
CROWS: Dict[str, Tuple[str, int]] = {
    "easy": ("round", 1),
    "normal": ("game", 3),
    "hard": ("game", 1),
}
# Clairvoyancy tokens per psychic, by number of psychics (1-2: none, 3-4: four, 5-6: six).
TOKENS_BY_PSYCHICS = {1: 0, 2: 0, 3: 4, 4: 4, 5: 6, 6: 6}
# Clairvoyancy track bands for the phase 2 vote: cards seen before voting.
BAND_ONE_MAX_LEVEL = 4
BAND_TWO_MAX_LEVEL = 6
TOKEN_REFRESH_ROUND = 4

MIN_PLAYERS = 2
MAX_PLAYERS = 7
AGENT_MAX_PLAYERS = 6

_ASSET_DIR = Path(__file__).resolve().parent / "assets" / "mysterum"
_ROOT = Path(__file__).resolve().parents[1]
VISION_DIR = _ROOT / "static" / "assets" / "mysterum" / "visions"
VISION_BASE_URL = "/static/assets/mysterum/visions"

_CLUE_DATA = json.loads((_ASSET_DIR / "clues.json").read_text(encoding="utf-8"))
_VISION_DATA = json.loads((_ASSET_DIR / "visions.json").read_text(encoding="utf-8"))

CLUES: Dict[str, Dict[str, Any]] = {card["id"]: card for card in _CLUE_DATA["cards"]}
CLUES_BY_CATEGORY: Dict[str, List[str]] = {
    category: [card["id"] for card in _CLUE_DATA["cards"] if card["category"] == category]
    for category in CATEGORIES
}
CATEGORY_NAMES: Dict[str, Dict[str, str]] = {
    entry["id"]: entry["name"] for entry in _CLUE_DATA["categories"]
}
VISIONS: Dict[str, Dict[str, Any]] = {card["id"]: card for card in _VISION_DATA["cards"]}
VISION_IDS: List[str] = [card["id"] for card in _VISION_DATA["cards"]]

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"type": "integer"},
        "ghost_mode": {"enum": list(GHOST_MODES)},
        "difficulty": {"enum": list(DIFFICULTIES)},
    },
}

ACTION_TYPES = (
    "project", "discard", "culprit", "guess", "lock", "token", "untoken",
    "lock_tokens", "vote", "next_round", "confirm_end",
)
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "game_instance_id": {"type": "string"},
        "psychic": {"type": "string"},
        "cards": {"type": "array", "items": {"type": "string"}, "minItems": 1, "maxItems": HAND_SIZE},
        "card": {"type": "string"},
        "target": {"type": "string"},
        "agree": {"type": "boolean"},
        "group": {"type": "integer", "minimum": 1},
    },
    "required": ["type"],
}
_CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)
_ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)


# --------------------------------------------------------------------------- helpers


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def _rng(state: Dict) -> random.Random:
    state["rng_step"] = int(state.get("rng_step", 0)) + 1
    return random.Random(f"{state.get('seed')}:{state['rng_step']}")


def _psychics(state: Dict) -> Dict[str, Dict]:
    return state["psychics"]


def _current_category(psychic: Dict) -> Optional[str]:
    index = int(psychic.get("stage_index", 0))
    return CATEGORIES[index] if index < FINISHED else None


def _pending(state: Dict) -> List[str]:
    return [pid for pid in state["psychic_order"]
            if _psychics(state)[pid]["stage_index"] < FINISHED]


def _all_seats(state: Dict) -> List[str]:
    return list(state["turn_order"])


def _draw(state: Dict, count: int) -> List[str]:
    drawn: List[str] = []
    for _ in range(count):
        if not state["deck"]:
            if not state["discard"]:
                break
            pool = list(state["discard"])
            state["discard"] = []
            _rng(state).shuffle(pool)
            state["deck"] = pool
        drawn.append(state["deck"].pop(0))
    return drawn


def _refill_hand(state: Dict) -> None:
    missing = HAND_SIZE - len(state["hand"])
    if missing > 0:
        state["hand"].extend(_draw(state, missing))


def _tokens_total(state: Dict) -> int:
    return int(state.get("tokens_per_psychic", 0))


def _tokens_available(state: Dict, psychic: Dict) -> int:
    placed = len(psychic.get("tokens") or {})
    return max(0, int(psychic["tokens_total"]) - int(psychic["tokens_used"]) - placed)


def _crows_available(state: Dict) -> int:
    if state["crow_mode"] == "round":
        return 0 if state.get("crow_used_this_round") else 1
    return int(state.get("crows_left", 0))


def _clue_brief(card_id: str) -> Dict[str, Any]:
    card = CLUES[card_id]
    return {
        "id": card_id,
        "category": card["category"],
        "name": dict(card["name"]),
        "emoji": card["emoji"],
        "keywords": list(card["keywords"]),
    }


def _clue_public(card_id: str) -> Dict[str, Any]:
    """What players may see: the card face. Keywords are for bots and the Agent only."""
    card = CLUES[card_id]
    return {"id": card_id, "category": card["category"], "name": dict(card["name"]), "emoji": card["emoji"]}


def _vision_brief(vision_id: str, include_tags: bool = True) -> Dict[str, Any]:
    card = VISIONS[vision_id]
    brief: Dict[str, Any] = {"id": vision_id, "caption": dict(card["caption"])}
    if include_tags:
        brief["tags"] = list(card["tags"])
    return brief


def _clue_tokens(card_id: str) -> set:
    card = CLUES[card_id]
    tokens = {token.lower() for token in card["keywords"]}
    tokens.add(card["id"].replace("_", " "))
    for value in card["name"].values():
        tokens.add(str(value).lower())
    return tokens


def _vision_tokens(vision_id: str) -> set:
    card = VISIONS[vision_id]
    tokens = {str(tag).lower() for tag in card["tags"]}
    tokens.add(vision_id)
    return tokens


def _match_score(vision_ids: Sequence[str], clue_id: str) -> int:
    wanted = _clue_tokens(clue_id)
    score = 0
    for vision_id in vision_ids:
        score += len(_vision_tokens(vision_id) & wanted)
    return score


def _band_for_level(level: int, tokens_total: int) -> int:
    if tokens_total <= 0:
        return 3
    if level <= BAND_ONE_MAX_LEVEL:
        return 1
    if level <= BAND_TWO_MAX_LEVEL:
        return 2
    return 3


def _log(state: Dict, kind: str, **fields: Any) -> None:
    entry = {"round": state.get("round"), "phase": state.get("phase"), "kind": kind, **fields}
    history = state.setdefault("history", [])
    history.append(entry)
    del history[:-40]


# --------------------------------------------------------------------------- round flow


def _start_round(state: Dict) -> None:
    pending = _pending(state)
    state["pending"] = pending
    state["projected"] = []
    state["ready"] = []
    state["crow_used_this_round"] = False
    for psychic in _psychics(state).values():
        psychic["guess"] = None
        psychic["locked"] = False
        psychic["tokens_locked"] = False
        psychic["tokens"] = {}
        if state["round"] == TOKEN_REFRESH_ROUND:
            # Discarded clairvoyancy tokens come back at the start of hour IV.
            psychic["tokens_used"] = 0
    if not pending:
        _start_phase2(state)
        return
    _refill_hand(state)
    state["stage"] = "ghost"
    if not state["hand"]:
        # Every vision card already sits in front of a psychic. Rather than
        # stranding the round on an empty ghost hand, let the psychics guess
        # with the cards they hold.
        _force_guessing(state)


def _project(state: Dict, psychic_id: str, cards: Sequence[str]) -> None:
    _require(state["stage"] == "ghost", "Visions can only be sent during the ghost's step")
    _require(psychic_id in state["pending"], "That psychic does not need a vision this round")
    _require(psychic_id not in state["projected"], "That psychic already received a vision this round")
    unique = list(dict.fromkeys(cards))
    _require(1 <= len(unique) <= MAX_VISION_CARDS,
             f"Send between 1 and {MAX_VISION_CARDS} vision cards")
    _require(all(card in state["hand"] for card in unique), "Those vision cards are not in your hand")
    for card in unique:
        state["hand"].remove(card)
    _psychics(state)[psychic_id]["visions"].extend(unique)
    state["projected"].append(psychic_id)
    _log(state, "project", psychic=psychic_id, cards=list(unique))
    if all(pid in state["projected"] for pid in state["pending"]):
        _refill_hand(state)
        state["stage"] = "guessing"
    elif not state["hand"]:
        # The ghost cannot split an empty hand between the remaining
        # psychics, so top it up. If the deck is exhausted too, the psychics
        # guess with the vision cards they already hold.
        _refill_hand(state)
        if not state["hand"]:
            _force_guessing(state)


def _discard(state: Dict, cards: Sequence[str]) -> None:
    _require(state["stage"] in ("ghost", "culprit"), "You cannot redraw vision cards now")
    _require(_crows_available(state) > 0, "No crow tokens left")
    unique = list(dict.fromkeys(cards))
    _require(1 <= len(unique) <= HAND_SIZE, "Choose at least one vision card to discard")
    _require(all(card in state["hand"] for card in unique), "Those vision cards are not in your hand")
    for card in unique:
        state["hand"].remove(card)
        state["discard"].append(card)
    if state["crow_mode"] == "round":
        state["crow_used_this_round"] = True
    else:
        state["crows_left"] = int(state.get("crows_left", 0)) - 1
    _refill_hand(state)
    _log(state, "discard", count=len(unique))


def _force_guessing(state: Dict) -> None:
    """The ghost ran out of vision cards: let the psychics guess with what they have."""
    if state["stage"] != "ghost":
        return
    state["projected"] = list(state["pending"])
    state["stage"] = "guessing"


def _after_guesses(state: Dict) -> None:
    pending = state["pending"]
    if all(_psychics(state)[pid]["locked"] for pid in pending):
        if _tokens_total(state) > 0 and len(pending) >= 2:
            state["stage"] = "tokens"
        else:
            _resolve_round(state)


def _resolve_round(state: Dict) -> None:
    pending = list(state["pending"])
    assignments = state["assignments"]
    correct: Dict[str, bool] = {}
    for pid in pending:
        psychic = _psychics(state)[pid]
        category = _current_category(psychic)
        correct[pid] = bool(psychic.get("guess")) and psychic["guess"] == assignments[pid][category]

    token_rows: List[Dict[str, Any]] = []
    for pid, psychic in _psychics(state).items():
        for target, agree in list((psychic.get("tokens") or {}).items()):
            if target not in correct:
                continue
            scored = bool(agree) == correct[target]
            if scored:
                psychic["level"] += 1
            token_rows.append({"from": pid, "target": target, "agree": bool(agree), "scored": scored})
            psychic["tokens_used"] += 1
        psychic["tokens"] = {}
        psychic["tokens_locked"] = True

    entries: List[Dict[str, Any]] = []
    hours_left = MAX_ROUNDS - state["round"]
    for pid in pending:
        psychic = _psychics(state)[pid]
        category = _current_category(psychic)
        guess = psychic.get("guess")
        gained = 0
        advanced = False
        finished = False
        if correct[pid]:
            psychic["solved"][category] = guess
            psychic["stage_index"] += 1
            advanced = True
            state["discard"].extend(psychic["visions"])
            psychic["visions"] = []
            if psychic["stage_index"] >= FINISHED:
                finished = True
                gained = hours_left
                psychic["level"] += gained
                psychic["finished_round"] = state["round"]
        entries.append({
            "id": pid,
            "category": category,
            "guess": guess,
            "correct": correct[pid],
            "advanced": advanced,
            "finished": finished,
            "level_gain": gained,
            "level": psychic["level"],
        })
        psychic["guess"] = None
        psychic["locked"] = False

    everyone_done = all(_psychics(state)[pid]["stage_index"] >= FINISHED for pid in state["psychic_order"])
    if everyone_done:
        outcome = "phase2"
    elif state["round"] >= MAX_ROUNDS:
        outcome = "lost"
    else:
        outcome = "continue"
    state["round_result"] = {
        "round": state["round"],
        "entries": entries,
        "tokens": token_rows,
        "outcome": outcome,
    }
    _log(state, "reveal", outcome=outcome, entries=entries)
    state["ready"] = []
    if outcome == "lost":
        state["result"] = {
            "win": False,
            "reason": "time_up",
            "round": state["round"],
            "levels": {pid: p["level"] for pid, p in _psychics(state).items()},
        }
        state["stage"] = "final_review"
    else:
        state["stage"] = "round_end"


def _confirm(state: Dict, player_id: str, kind: str) -> None:
    if kind == "next_round":
        _require(state["stage"] == "round_end", "There is no round to confirm")
        if player_id not in state["ready"]:
            state["ready"].append(player_id)
        if set(state["ready"]) >= set(_all_seats(state)):
            if state["round_result"]["outcome"] == "phase2":
                _start_phase2(state)
            else:
                state["round"] += 1
                _start_round(state)
    else:
        _require(state["stage"] == "final_review", "There is nothing to confirm yet")
        if player_id not in state["ready"]:
            state["ready"].append(player_id)
        if set(state["ready"]) >= set(_all_seats(state)):
            state["stage"] = "game_over"
            state["game_over"] = True


# --------------------------------------------------------------------------- phase 2


def _start_phase2(state: Dict) -> None:
    state["phase"] = 2
    psychics = _psychics(state)
    groups: List[Dict[str, Any]] = []
    for pid in state["psychic_order"]:
        solved = psychics[pid]["solved"]
        groups.append({
            "owner": pid,
            "suspect": solved.get("suspect"),
            "location": solved.get("location"),
            "weapon": solved.get("weapon"),
        })
    # Low-player variant: pad the line-up with decoy groups built from the
    # clue cards nobody was assigned, so the vote is not a coin flip.
    if _tokens_total(state) <= 0:
        rng = _rng(state)
        used = {category: {group[category] for group in groups if group.get(category)}
                for category in CATEGORIES}
        while len(groups) < 4:
            decoy: Dict[str, Any] = {"owner": None}
            for category in CATEGORIES:
                pool = [card for card in state["table"][category] if card not in used[category]]
                if not pool:
                    pool = list(state["table"][category])
                choice = rng.choice(pool)
                used[category].add(choice)
                decoy[category] = choice
            groups.append(decoy)
    _rng(state).shuffle(groups)
    for number, group in enumerate(groups, start=1):
        group["number"] = number
    state["phase2"] = {
        "groups": groups,
        "culprit": None,
        "cards": [],
        "revealed": 0,
        "band": 0,
        "bands": {},
        "votes": {},
        "tallied": None,
    }
    state["pending"] = []
    state["ready"] = []
    _refill_hand(state)
    state["stage"] = "culprit"
    _log(state, "phase2")


def _choose_culprit(state: Dict, group_number: int, cards: Sequence[str]) -> None:
    _require(state["stage"] == "culprit", "The culprit is chosen later")
    phase2 = state["phase2"]
    valid = {group["number"] for group in phase2["groups"]}
    _require(group_number in valid, "Choose one of the numbered groups")
    unique = list(dict.fromkeys(cards))
    _require(len(unique) == 3, "Pick exactly three vision cards")
    _require(all(card in state["hand"] for card in unique), "Those vision cards are not in your hand")
    for card in unique:
        state["hand"].remove(card)
    order = list(unique)
    _rng(state).shuffle(order)
    phase2["culprit"] = group_number
    phase2["cards"] = order
    tokens_total = _tokens_total(state)
    phase2["bands"] = {pid: _band_for_level(psychic["level"], tokens_total)
                       for pid, psychic in _psychics(state).items()}
    state["stage"] = "vote"
    _log(state, "culprit_chosen")
    _advance_band(state)


def _advance_band(state: Dict) -> None:
    phase2 = state["phase2"]
    votes = phase2["votes"]
    bands = sorted(set(phase2["bands"].values()))
    for band in bands:
        members = [pid for pid in state["psychic_order"] if phase2["bands"][pid] == band]
        if any(pid not in votes for pid in members):
            phase2["band"] = band
            phase2["revealed"] = 3 if _tokens_total(state) <= 0 else band
            return
    _tally(state)


def _tally(state: Dict) -> None:
    phase2 = state["phase2"]
    votes = dict(phase2["votes"])
    counts: Dict[int, int] = {}
    for group in votes.values():
        counts[group] = counts.get(group, 0) + 1
    top = max(counts.values()) if counts else 0
    tied = sorted(group for group, count in counts.items() if count == top)
    tie_break = None
    if len(tied) == 1:
        accused = tied[0]
    else:
        psychics = _psychics(state)
        voters = [pid for pid in votes if votes[pid] in tied]
        best = max(voters, key=lambda pid: (psychics[pid]["level"], -int(psychics[pid]["seat"])))
        accused = votes[best]
        tie_break = best
    culprit = phase2["culprit"]
    phase2["revealed"] = 3
    phase2["tallied"] = {
        "counts": counts,
        "accused": accused,
        "tie_break": tie_break,
    }
    state["result"] = {
        "win": accused == culprit,
        "reason": "culprit" if accused == culprit else "wrong_culprit",
        "round": state["round"],
        "culprit": culprit,
        "accused": accused,
        "tie_break": tie_break,
        "votes": votes,
        "levels": {pid: p["level"] for pid, p in _psychics(state).items()},
    }
    state["ready"] = []
    state["stage"] = "final_review"
    _log(state, "tally", accused=accused, win=state["result"]["win"])


# --------------------------------------------------------------------------- bots


def _bot_guess(state: Dict, pid: str) -> Optional[str]:
    psychic = _psychics(state)[pid]
    category = _current_category(psychic)
    if category is None:
        return None
    visions = psychic.get("visions") or []
    candidates = list(state["table"][category])
    rng = _rng(state)
    scored = [(card, _match_score(visions, card) + rng.random()) for card in candidates]
    scored.sort(key=lambda item: (-item[1], item[0]))
    return scored[0][0] if scored else None


def _bot_token_plan(state: Dict, pid: str) -> List[Tuple[str, bool]]:
    """Rule-based clairvoyancy: judge another psychic's guess against their visions."""
    psychics = _psychics(state)
    psychic = psychics[pid]
    plan: List[Tuple[str, bool]] = []
    for target_id in state["pending"]:
        if target_id == pid or target_id in (psychic.get("tokens") or {}):
            continue
        target = psychics[target_id]
        guess = target.get("guess")
        category = _current_category(target)
        if not guess or category is None:
            continue
        visions = target.get("visions") or []
        ranked = sorted(state["table"][category], key=lambda card: -_match_score(visions, card))
        agree = bool(ranked) and ranked[0] == guess
        plan.append((target_id, agree))
    return plan[:2]


def _bot_vote(state: Dict, pid: str) -> int:
    phase2 = state["phase2"]
    revealed = phase2["cards"][:phase2["revealed"]]
    rng = _rng(state)
    scored = []
    for group in phase2["groups"]:
        score = (_match_score(revealed, group["suspect"])
                 + _match_score(revealed, group["location"])
                 + _match_score(revealed, group["weapon"])
                 + rng.random())
        scored.append((group["number"], score))
    scored.sort(key=lambda item: -item[1])
    return scored[0][0] if scored else phase2["groups"][0]["number"]


def _auto_crow_cards(state: Dict) -> List[str]:
    """Hand cards to discard when nothing in hand speaks to a target still open.

    Used by the rule-based ghost (Agent fallback and bot playtests). A human
    ghost decides for themselves in the UI.
    """
    if _crows_available(state) <= 0:
        return []
    stage = state.get("stage")
    if stage == "ghost":
        targets = [state["assignments"][pid][_current_category(_psychics(state)[pid])]
                   for pid in state["pending"] if pid not in state["projected"]]
    elif stage == "culprit":
        targets = [group[category]
                   for group in state["phase2"]["groups"] for category in CATEGORIES]
    else:
        return []
    wanted: set = set()
    for target in targets:
        wanted |= _clue_tokens(target)
    if any(_vision_tokens(vision) & wanted for vision in state["hand"]):
        return []
    return list(state["hand"])


def _auto_ghost_plan(state: Dict) -> Dict[str, List[str]]:
    """Rule-based vision plan: pick the hand cards that fit each target best."""
    hand = list(state["hand"])
    plan: Dict[str, List[str]] = {}
    for pid in state["pending"]:
        if pid in state["projected"]:
            continue
        psychic = _psychics(state)[pid]
        category = _current_category(psychic)
        target = state["assignments"][pid][category]
        others = [card for card in state["table"][category] if card != target]
        ranked = []
        for vision in hand:
            tags = _vision_tokens(vision)
            score = len(tags & _clue_tokens(target)) * 2
            score -= sum(len(tags & _clue_tokens(card)) for card in others) * 0.25
            ranked.append((vision, score))
        ranked.sort(key=lambda item: (-item[1], item[0]))
        chosen: List[str] = []
        for vision, score in ranked:
            if len(chosen) >= 2:
                break
            if score <= 0 and chosen:
                break
            chosen.append(vision)
        chosen = chosen[:max(1, len(hand) // max(1, len(state["pending"])))] or ranked[:1]
        for vision in chosen:
            if vision in hand:
                hand.remove(vision)
                plan.setdefault(pid, []).append(vision)
    return plan


def _auto_culprit_plan(state: Dict) -> Dict[str, Any]:
    """Rule-based phase 2 plan: pick the group and cards the hand can express."""
    phase2 = state["phase2"]
    hand = list(state["hand"])
    best_group = phase2["groups"][0]["number"]
    best_score = -1
    best_cards: List[str] = []
    for group in phase2["groups"]:
        picks: List[str] = []
        score = 0
        available = list(hand)
        for category in CATEGORIES:
            ranked = sorted(available, key=lambda vision: -_match_score([vision], group[category]))
            if not ranked:
                break
            choice = ranked[0]
            score += _match_score([choice], group[category])
            available.remove(choice)
            picks.append(choice)
        if len(picks) == 3 and score > best_score:
            best_group, best_score, best_cards = group["number"], score, picks
    if len(best_cards) != 3:
        best_cards = hand[:3]
    return {"group": best_group, "cards": best_cards}


# --------------------------------------------------------------------------- agent ghost


AGENT_RULES = (
    "《诡秘豪宅》（Mysterium）是一款合作推理游戏。你扮演鬼魂，不能说话，只能把幻象卡发给灵媒。\n"
    "1. 第一阶段共七个回合（小时）。每位灵媒要按顺序找出自己的嫌疑人、地点、凶器。\n"
    "2. 每回合你给每位还没完成的灵媒 1 到 4 张幻象卡。卡牌画面是超现实的，你要挑与该灵媒当前类别的"
    "「目标卡」最贴合、同时尽量不像同类其他候选卡的幻象卡，这样灵媒才容易排除干扰。\n"
    "3. 灵媒猜对后会进入下一个类别并丢掉旧幻象卡；猜错则保留幻象卡，下回合你会追加新卡。\n"
    "4. 一张手牌只能给一位灵媒。你只能引用手牌编号，不能编造不存在的卡。\n"
    "5. 第二阶段所有灵媒都完成后，你秘密选一组作为真凶，再从手牌里选三张幻象卡分别指向真凶组的"
    "嫌疑人、地点和凶器。三张卡会被洗混，灵媒看不到对应关系。\n"
    "6. 你不能向玩家输出任何文字提示，只返回结构化结果；note 是你自己的备忘，不会给玩家看。"
)

def _slot_numbers(hand: Sequence[str], card_ids: Sequence[str]) -> List[int]:
    """1-based hand slots for the given vision ids, in the order requested."""
    return [hand.index(card) + 1 for card in card_ids if card in hand]


def _ghost_fallback(state: Dict, request: AgentRequest) -> Dict[str, Any]:
    """Rule-based substitute used when the Agent is removed from a restored room."""
    if request.role != GHOST_ROLE.name:
        return {}
    task = _agent_task(state)
    hand = list(state["hand"])
    crow = _slot_numbers(hand, _auto_crow_cards(state))
    if crow:
        # Redraw first; the next request cycle plans visions from the new hand.
        return {"discard": crow}
    if task == "visions":
        return {"visions": [{"psychic": pid, "cards": _slot_numbers(hand, cards)}
                           for pid, cards in _auto_ghost_plan(state).items()]}
    if task == "culprit":
        plan = _auto_culprit_plan(state)
        return {"culprit": plan["group"], "shared": _slot_numbers(hand, plan["cards"])}
    return {}


GHOST_ROLE = AgentRole(
    name="ghost",
    responsibility=(
        "你是《诡秘豪宅》的鬼魂（DM）。你根据每位灵媒当前要猜的目标卡，从手牌里挑出最合适的幻象卡发给"
        "他们；第二阶段选出真凶组并给出三张共享幻象卡。你只能返回结构化数据，不得给灵媒文字提示。"
    ),
    output="structured",
    schema={
        "type": "object",
        "properties": {
            "visions": {
                "type": "array",
                "maxItems": 7,
                "items": {
                    "type": "object",
                    "properties": {
                        "psychic": {"type": "string", "maxLength": 80},
                        "cards": {"type": "array", "items": {"type": "integer"}, "minItems": 1, "maxItems": MAX_VISION_CARDS},
                    },
                    "required": ["psychic", "cards"],
                    "additionalProperties": False,
                },
            },
            "discard": {"type": "array", "maxItems": HAND_SIZE, "items": {"type": "integer"}},
            "culprit": {"type": "integer", "minimum": 1},
            "shared": {"type": "array", "items": {"type": "integer"}, "minItems": 3, "maxItems": 3},
            "note": {"type": "string", "maxLength": 1200},
        },
        "required": [],
        "additionalProperties": False,
    },
    required=False,
    fallback=_ghost_fallback,
    max_retries=2,
)


def _agent_ghost_active(state: Dict) -> bool:
    return state.get("ghost_mode") == "agent" and state.get("ghost") == AGENT_GHOST_ID


def _agent_task(state: Dict) -> Optional[str]:
    if not _agent_ghost_active(state) or state.get("game_over"):
        return None
    if state.get("stage") == "ghost":
        return "visions"
    if state.get("stage") == "culprit":
        return "culprit"
    return None


def _agent_key(state: Dict, task: str) -> str:
    return f"ghost:{state['game_instance_id']}:{task}:{state['round']}:{state.get('agent_seq', 0)}"


def _agent_hand(state: Dict) -> List[Dict[str, Any]]:
    return [{"slot": index, **_vision_brief(vision_id)} for index, vision_id in enumerate(state["hand"], start=1)]


def _agent_images(state: Dict) -> Tuple[AgentImage, ...]:
    images: List[AgentImage] = []
    for index, vision_id in enumerate(state["hand"], start=1):
        path = VISION_DIR / VISIONS[vision_id]["file"]
        data_url = encode_image_file(path, max_edge=512)
        if data_url:
            images.append(AgentImage(label=f"hand card {index} ({vision_id})", data_url=data_url))
    return tuple(images)


def _agent_context(state: Dict, task: str) -> Dict[str, Any]:
    context: Dict[str, Any] = {
        "task": task,
        "phase": state["phase"],
        "round": state["round"],
        "hours_left": MAX_ROUNDS - state["round"],
        "hand": _agent_hand(state),
        "crows_left": _crows_available(state),
        "note": state.get("agent_note") or "",
    }
    if task == "visions":
        psychics = []
        for index, pid in enumerate(state["pending"], start=1):
            psychic = _psychics(state)[pid]
            category = _current_category(psychic)
            psychics.append({
                "index": index,
                "id": pid,
                "name": psychic["name"],
                "category": category,
                "target": _clue_brief(state["assignments"][pid][category]),
                "candidates": [_clue_brief(card) for card in state["table"][category]],
                "previous_visions": [_vision_brief(card, include_tags=False) for card in psychic["visions"]],
                "already_sent_this_round": pid in state["projected"],
            })
        context["psychics"] = psychics
    else:
        context["groups"] = [
            {
                "number": group["number"],
                "owner": _psychics(state)[group["owner"]]["name"] if group.get("owner") else "decoy",
                "suspect": _clue_brief(group["suspect"]),
                "location": _clue_brief(group["location"]),
                "weapon": _clue_brief(group["weapon"]),
            }
            for group in state["phase2"]["groups"]
        ]
    return context


def _agent_prompt(task: str) -> str:
    if task == "visions":
        return (
            "现在是第一阶段的发牌步骤。请为 State.psychics 中每一位 already_sent_this_round=false 的灵媒"
            "从 State.hand 里挑 1 到 4 张幻象卡，psychic 填灵媒的 id，cards 填手牌编号（从 1 开始）。"
            "同一张手牌只能给一位灵媒。如果手牌完全不合适，可以先在 discard 里填要弃掉的手牌编号换一批"
            "（需要 crows_left > 0）。"
        )
    return (
        "第二阶段：所有灵媒都完成了自己的组合。请在 culprit 里填入 State.groups 中你要指认为真凶的组号，"
        "并在 shared 里填三张手牌编号，分别指向真凶组的嫌疑人、地点和凶器。"
    )


def _agent_request(state: Dict, players) -> Optional[AgentRequest]:
    task = _agent_task(state)
    if task is None:
        return None
    images = _agent_images(state)
    return AgentRequest(
        role=GHOST_ROLE.name,
        key=_agent_key(state, task),
        round={"task": task, "phase": state["phase"], "round": state["round"]},
        prompt=_agent_prompt(task),
        context={**_agent_context(state, task), "images_shown": len(images)},
        images=images,
    )


def _slot_cards(hand: Sequence[str], slots: Any) -> List[str]:
    """Map 1-based hand slots to vision ids, dropping anything out of range."""
    if not isinstance(slots, list):
        return []
    cards: List[str] = []
    for slot in slots:
        if isinstance(slot, bool) or not isinstance(slot, int):
            continue
        if 1 <= slot <= len(hand):
            card = hand[slot - 1]
            if card not in cards:
                cards.append(card)
    return cards


def _resolve_psychic_id(state: Dict, raw: Any) -> Optional[str]:
    if isinstance(raw, str) and raw in state["psychics"]:
        return raw
    text = str(raw).strip()
    if text.isdigit():
        index = int(text)
        pending = state["pending"]
        if 1 <= index <= len(pending):
            return pending[index - 1]
    for pid in state["pending"]:
        if _psychics(state)[pid]["name"] == text:
            return pid
    return None


def _apply_ghost_action(state: Dict, action: Dict[str, Any]) -> Optional[str]:
    _, error = MysteriumGame.apply_action(state, state["ghost"], action)
    return error


def _agent_apply(state: Dict, request: AgentRequest, output: Any) -> List[Dict]:
    """Apply one Agent ghost decision. Invalid parts fall back to the rule-based ghost."""
    task = _agent_task(state)
    if request.role != GHOST_ROLE.name or task is None or _agent_key(state, task) != request.key:
        return []
    payload = output if isinstance(output, dict) else {}
    note = str(payload.get("note") or "").strip()[:1200]
    if note:
        state["agent_note"] = note
    events: List[Dict] = []
    state["agent_seq"] = int(state.get("agent_seq", 0)) + 1
    # Slot numbers in the reply refer to the hand the Agent was shown, so map
    # them to card ids before a discard redraw changes the hand.
    shown_hand = list(state["hand"])

    if task == "visions":
        discarded: set = set()
        if _crows_available(state) > 0:
            discard = _slot_cards(shown_hand, payload.get("discard"))
            if discard:
                error = _apply_ghost_action(state, {"type": "discard", "cards": discard})
                if error is None:
                    discarded.update(discard)
                    events.append({"type": "mysterum:discard", "payload": {"ghost": state["ghost"]}})
        plan: Dict[str, List[str]] = {}
        used: set = set(discarded)
        raw_items = payload.get("visions") if isinstance(payload.get("visions"), list) else []
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            pid = _resolve_psychic_id(state, item.get("psychic"))
            if pid is None or pid in plan or pid in state["projected"]:
                continue
            cards = [card for card in _slot_cards(shown_hand, item.get("cards")) if card not in used]
            if cards:
                plan[pid] = cards[:MAX_VISION_CARDS]
                used.update(cards)
        for pid, cards in plan.items():
            error = _apply_ghost_action(state, {"type": "project", "psychic": pid, "cards": cards})
            if error is None:
                events.append({"type": "mysterum:project", "payload": {"psychic": pid, "cards": cards}})
        # Safety net: if the live hand says nothing about the psychics still
        # waiting, spend a crow before filling the gap.
        crow = _auto_crow_cards(state)
        if crow:
            error = _apply_ghost_action(state, {"type": "discard", "cards": crow})
            if error is None:
                events.append({"type": "mysterum:discard", "payload": {"ghost": state["ghost"]}})
        # Fill any gap from the live hand, one psychic at a time, so cards the
        # model already handed out are never reused.
        for pid in list(state["pending"]):
            if state["stage"] != "ghost" or pid in state["projected"]:
                continue
            cards = _auto_ghost_plan(state).get(pid) or state["hand"][:1]
            if not cards:
                break
            error = _apply_ghost_action(state, {"type": "project", "psychic": pid, "cards": cards})
            if error is None:
                events.append({"type": "mysterum:project", "payload": {"psychic": pid, "cards": cards}})
        if state["stage"] == "ghost":
            _force_guessing(state)
        return events

    culprit = payload.get("culprit")
    valid = {group["number"] for group in state["phase2"]["groups"]}
    shared = _slot_cards(shown_hand, payload.get("shared"))
    if isinstance(culprit, int) and not isinstance(culprit, bool) and culprit in valid and len(shared) == 3:
        action = {"type": "culprit", "group": culprit, "cards": shared}
    else:
        action = {"type": "culprit", **_auto_culprit_plan(state)}
    error = _apply_ghost_action(state, action)
    if error is None:
        events.append({"type": "mysterum:culprit", "payload": {"ghost": state["ghost"]}})
    return events


# --------------------------------------------------------------------------- server hooks


def _sync_room_config(room_config: Dict, state_config: Dict) -> Dict:
    return dict(state_config)


def _start_guard(room, player_id: str, data: Dict, context) -> Optional[str]:
    """An Agent ghost may only take the chair once the room's Agent is ready."""
    mode = None
    for source in (data.get("config") if isinstance(data, dict) else None, getattr(room, "game_config", None)):
        if isinstance(source, dict) and source.get("ghost_mode") in GHOST_MODES:
            mode = source["ghost_mode"]
            break
    if mode != "agent":
        return None
    players = list(getattr(room, "players", []) or [])
    humans = [player for player in players if not getattr(player, "is_bot", False)]
    if not 2 <= len(players) <= AGENT_MAX_PLAYERS or not humans:
        return f"Agent 鬼魂模式需要 2–{AGENT_MAX_PLAYERS} 名灵媒，且至少一名真人。"
    if getattr(room, "agent_enabled", False) and getattr(room, "agent_config", None) is not None:
        return None
    return ("The Agent ghost needs the room's Agent turned on and configured. "
            "Choose Agent 鬼魂 in the room settings first.")


def _room_ghost_mode(room) -> str:
    config = getattr(room, "game_config", None)
    mode = config.get("ghost_mode") if isinstance(config, dict) else None
    if mode != "agent":
        return "human"
    ready = bool(getattr(room, "agent_enabled", False)) and getattr(room, "agent_config", None) is not None
    return "agent" if ready else "human"


def _room_agent_ready(room) -> bool:
    return bool(getattr(room, "agent_enabled", False)) and getattr(room, "agent_config", None) is not None


def _room_min_players(room, context) -> Optional[int]:
    # The ghost choice reaches the server only with room:start, but the room
    # settings card keeps the room Agent switch in step with it. A ready room
    # Agent therefore means the Agent ghost is taking the chair, so the lobby
    # gate must allow the smaller table before the mode is recorded.
    if _room_ghost_mode(room) == "agent" or _room_agent_ready(room):
        return MIN_PLAYERS
    return 3


def _start_min_players(room, config: Dict, context) -> Optional[int]:
    mode = config.get("ghost_mode") if isinstance(config, dict) else None
    return MIN_PLAYERS if mode == "agent" else 3


class MysteriumGame:
    game_id = GAME_ID
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        # A bot's phase 2 vote must stay secret until the tally.
        bot_action_visibility=frozenset({"vote"}),
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        deserialize_on_load=True,
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        notify_confirmed_end=True,
        start_guard=_start_guard,
        room_min_players=_room_min_players,
        start_min_players=_start_min_players,
        sync_room_config_after_start=_sync_room_config,
        agent_roles=(GHOST_ROLE,),
        agent_rules=AGENT_RULES,
        agent_request=_agent_request,
        agent_apply=_agent_apply,
    )
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS
    supported_player_counts = (2, 3, 4, 5, 6, 7)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = {} if config is None else dict(config)
        _require(_CONFIG_VALIDATOR.is_valid(config), "Invalid Mysterium configuration")
        mode = config.get("ghost_mode", "human")
        difficulty = config.get("difficulty", "normal")
        _require(mode in GHOST_MODES, "The ghost mode must be human or agent")
        _require(difficulty in DIFFICULTIES, "The difficulty must be easy, normal or hard")
        ordered = sorted(players, key=lambda player: player.get("seat", 0))
        ids = [player.get("player_id") for player in ordered]
        _require(all(isinstance(pid, str) and pid for pid in ids) and len(set(ids)) == len(ids),
                 "Invalid player IDs")
        _require(AGENT_GHOST_ID not in ids, "Invalid player ID")
        total = len(ordered)
        if mode == "agent":
            _require(MIN_PLAYERS <= total <= AGENT_MAX_PLAYERS,
                     f"Agent 鬼魂模式需要 2–{AGENT_MAX_PLAYERS} 名灵媒")
            _require(any(not player.get("is_bot") for player in ordered),
                     "Agent 鬼魂模式至少需要一名真人灵媒")
            ghost = AGENT_GHOST_ID
            psychic_ids = ids
        else:
            _require(3 <= total <= MAX_PLAYERS,
                     "真人鬼魂局需要 1 名鬼魂和 2–6 名灵媒；两人游玩请在房间设置里选择 Agent 鬼魂")
            _require(not ordered[0].get("is_bot"), "第一席鬼魂必须是真人")
            ghost = ids[0]
            psychic_ids = ids[1:]

        seed = config.get("seed", secrets.token_hex(16))
        state: Dict[str, Any] = {
            "game_id": GAME_ID,
            "version": 1,
            "game_instance_id": secrets.token_hex(12),
            "config": {"ghost_mode": mode, "difficulty": difficulty},
            "seed": seed,
            "rng_step": 0,
            "players": {
                player["player_id"]: {
                    "name": str(player.get("name") or player["player_id"]),
                    "seat": index,
                    "is_bot": bool(player.get("is_bot")),
                }
                for index, player in enumerate(ordered)
            },
            "turn_order": ids,
            "ghost": ghost,
            "ghost_mode": mode,
            "ghost_name": AGENT_GHOST_NAME if mode == "agent" else str(ordered[0].get("name") or ghost),
            "phase": 1,
            "stage": "ghost",
            "round": 1,
            "step": 0,
            "tokens_per_psychic": TOKENS_BY_PSYCHICS.get(len(psychic_ids), 0),
            "table": {},
            "assignments": {},
            "psychics": {},
            "psychic_order": psychic_ids,
            "hand": [],
            "deck": [],
            "discard": [],
            "pending": [],
            "projected": [],
            "ready": [],
            "crow_mode": CROWS[difficulty][0],
            "crows_left": CROWS[difficulty][1] if CROWS[difficulty][0] == "game" else 0,
            "crow_used_this_round": False,
            "round_result": None,
            "phase2": None,
            "result": None,
            "history": [],
            "agent_seq": 0,
            "agent_note": "",
            "game_over": False,
        }
        rng = random.Random(seed)
        per_category = CARD_COUNTS[difficulty][len(psychic_ids)]
        for category in CATEGORIES:
            pool = list(CLUES_BY_CATEGORY[category])
            rng.shuffle(pool)
            state["table"][category] = pool[:per_category]
        for category in CATEGORIES:
            dealt = list(state["table"][category])
            rng.shuffle(dealt)
            for index, pid in enumerate(psychic_ids):
                state["assignments"].setdefault(pid, {})[category] = dealt[index]
        deck = list(VISION_IDS)
        rng.shuffle(deck)
        state["hand"] = deck[:HAND_SIZE]
        state["deck"] = deck[HAND_SIZE:]
        for pid in psychic_ids:
            meta = state["players"][pid]
            state["psychics"][pid] = {
                "id": pid,
                "name": meta["name"],
                "seat": meta["seat"],
                "is_bot": meta["is_bot"],
                "stage_index": 0,
                "solved": {},
                "visions": [],
                "guess": None,
                "locked": False,
                "tokens_locked": False,
                "tokens": {},
                "level": 0,
                "tokens_total": state["tokens_per_psychic"],
                "tokens_used": 0,
                "finished_round": None,
            }
        _log(state, "start", ghost=ghost, difficulty=difficulty)
        _start_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if state.get("game_over"):
            return []
        if player_id != state.get("ghost") and player_id not in state.get("players", {}):
            return []
        stage = state.get("stage")
        if player_id == state["ghost"]:
            if stage == "ghost":
                actions = ["project"] if any(pid not in state["projected"] for pid in state["pending"]) else []
                if _crows_available(state) > 0:
                    actions.append("discard")
                return actions
            if stage == "culprit":
                actions = ["culprit"]
                if _crows_available(state) > 0:
                    actions.append("discard")
                return actions
            if stage == "round_end":
                return [] if player_id in state["ready"] else ["next_round"]
            if stage == "final_review":
                return [] if player_id in state["ready"] else ["confirm_end"]
            return []
        psychic = state.get("psychics", {}).get(player_id)
        if psychic is None:
            return []
        if stage == "guessing":
            actions = []
            if player_id in state["pending"] and not psychic["locked"]:
                actions.append("guess")
                if psychic.get("guess"):
                    actions.append("lock")
            if _tokens_total(state) > 0 and not psychic["tokens_locked"] and _can_token(state, player_id):
                actions.extend(["token", "untoken"])
            return actions
        if stage == "tokens":
            actions = []
            if not psychic["tokens_locked"]:
                if _can_token(state, player_id):
                    actions.extend(["token", "untoken"])
                actions.append("lock_tokens")
            return actions
        if stage == "vote":
            phase2 = state["phase2"]
            if (phase2["bands"].get(player_id) == phase2["band"]
                    and player_id not in phase2["votes"]):
                return ["vote"]
            return []
        if stage == "round_end":
            return [] if player_id in state["ready"] else ["next_round"]
        if stage == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict,
                     rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not _ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action"
        instance = action.get("game_instance_id")
        if instance and instance != state.get("game_instance_id"):
            return [], "This decision belongs to an earlier game"
        kind = action["type"]
        if kind not in MysteriumGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        try:
            if kind == "project":
                _project(state, action.get("psychic", ""), action.get("cards") or [])
                events = [{"type": "mysterum:project",
                           "payload": {"psychic": action["psychic"], "cards": list(action["cards"])}}]
            elif kind == "discard":
                _discard(state, action.get("cards") or [])
                events = [{"type": "mysterum:discard", "payload": {"ghost": player_id}}]
            elif kind == "culprit":
                _choose_culprit(state, action.get("group"), action.get("cards") or [])
                events = [{"type": "mysterum:culprit", "payload": {"ghost": player_id}}]
            elif kind == "guess":
                psychic = _psychics(state)[player_id]
                category = _current_category(psychic)
                card = action.get("card")
                if card not in state["table"][category]:
                    return [], "Choose a card from the current category"
                psychic["guess"] = card
                events = [{"type": "mysterum:guess", "payload": {"psychic": player_id, "card": card}}]
            elif kind == "lock":
                _psychics(state)[player_id]["locked"] = True
                _after_guesses(state)
                events = [{"type": "mysterum:lock", "payload": {"psychic": player_id}}]
            elif kind == "token":
                error = _place_token(state, player_id, action.get("target", ""), action.get("agree"))
                if error:
                    return [], error
                events = [{"type": "mysterum:token",
                           "payload": {"from": player_id, "target": action["target"], "agree": bool(action["agree"])}}]
            elif kind == "untoken":
                _psychics(state)[player_id]["tokens"].pop(action.get("target", ""), None)
                events = [{"type": "mysterum:untoken",
                           "payload": {"from": player_id, "target": action.get("target")}}]
            elif kind == "lock_tokens":
                _psychics(state)[player_id]["tokens_locked"] = True
                if all(p["tokens_locked"] for p in _psychics(state).values()):
                    _resolve_round(state)
                events = [{"type": "mysterum:lock_tokens", "payload": {"psychic": player_id}}]
            elif kind == "vote":
                group = action.get("group")
                valid = {entry["number"] for entry in state["phase2"]["groups"]}
                if group not in valid:
                    return [], "Choose one of the numbered groups"
                state["phase2"]["votes"][player_id] = group
                _advance_band(state)
                events = [{"type": "mysterum:vote", "payload": {"psychic": player_id}}]
            elif kind in ("next_round", "confirm_end"):
                _confirm(state, player_id, kind)
                events = [{"type": f"mysterum:{kind}", "payload": {"player": player_id}}]
            else:  # pragma: no cover - guarded by the schema
                return [], "Invalid action"
        except ValueError as error:
            return [], str(error)
        state["step"] = int(state.get("step", 0)) + 1
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        stage = state.get("stage")
        is_ghost = viewer_id == state.get("ghost")
        revealed_all = stage in ("final_review", "game_over")
        tokens_total = _tokens_total(state)
        phase2 = state.get("phase2") or {}
        tallied = phase2.get("tallied")

        psychics_view = []
        for pid in state["psychic_order"]:
            psychic = _psychics(state)[pid]
            psychics_view.append({
                "id": pid,
                "name": psychic["name"],
                "seat": psychic["seat"],
                "is_bot": psychic["is_bot"],
                "stage_index": psychic["stage_index"],
                "category": _current_category(psychic),
                "solved": dict(psychic["solved"]),
                "visions": list(psychic["visions"]),
                "guess": psychic.get("guess"),
                "locked": bool(psychic.get("locked")),
                "tokens_locked": bool(psychic.get("tokens_locked")),
                "level": psychic["level"],
                "tokens_total": psychic["tokens_total"],
                "tokens_left": _tokens_available(state, psychic),
                "finished": psychic["stage_index"] >= FINISHED,
                "finished_round": psychic.get("finished_round"),
                "ready": pid in state["ready"],
            })
        token_rows = [
            {"from": pid, "target": target, "agree": bool(agree)}
            for pid in state["psychic_order"]
            for target, agree in (_psychics(state)[pid].get("tokens") or {}).items()
        ]

        view: Dict[str, Any] = {
            "game_id": GAME_ID,
            "game_instance_id": state["game_instance_id"],
            "you": viewer_id,
            "is_ghost": is_ghost,
            "ghost": state["ghost"],
            "ghost_mode": state["ghost_mode"],
            "ghost_name": state["ghost_name"],
            "agent_ghost": _agent_ghost_active(state),
            "config": dict(state["config"]),
            "phase": state["phase"],
            "stage": stage,
            "round": state["round"],
            "max_rounds": MAX_ROUNDS,
            "hours_left": MAX_ROUNDS - state["round"],
            "step": state.get("step", 0),
            "tokens_per_psychic": tokens_total,
            "crows_left": _crows_available(state),
            "categories": [{"id": category, "name": CATEGORY_NAMES[category]} for category in CATEGORIES],
            "table": {category: list(cards) for category, cards in state["table"].items()},
            "clues": {card: _clue_public(card) for category in CATEGORIES for card in state["table"][category]},
            "vision_base_url": VISION_BASE_URL,
            "vision_files": {vision_id: VISIONS[vision_id]["file"] for vision_id in VISION_IDS},
            "psychics": psychics_view,
            "tokens": token_rows,
            "my_tokens": dict((_psychics(state).get(viewer_id) or {}).get("tokens") or {}),
            "pending": list(state["pending"]),
            "projected": list(state["projected"]),
            "ready": list(state["ready"]),
            "round_result": copy.deepcopy(state.get("round_result")),
            "result": copy.deepcopy(state.get("result")),
            "history": copy.deepcopy(state.get("history", [])),
            "players": [
                {"player_id": pid, **copy.deepcopy(state["players"][pid]),
                 "is_ghost": pid == state["ghost"], "ready": pid in state["ready"]}
                for pid in state["turn_order"]
            ],
            "legal_actions": MysteriumGame.get_legal_actions(state, viewer_id),
            "game_over": bool(state.get("game_over")),
        }

        if phase2:
            view["phase2"] = {
                "groups": [dict(group) for group in phase2.get("groups", [])],
                "revealed": phase2.get("revealed", 0),
                "cards": list(phase2.get("cards", [])[:phase2.get("revealed", 0)]),
                "band": phase2.get("band", 0),
                "my_band": (phase2.get("bands") or {}).get(viewer_id),
                "voted": sorted(phase2.get("votes", {})),
                "votes": dict(phase2.get("votes", {})) if tallied else {},
                "culprit": phase2.get("culprit") if (is_ghost or tallied) else None,
                "tallied": copy.deepcopy(tallied),
            }
        else:
            view["phase2"] = None

        if is_ghost:
            view["ghost_view"] = {
                "hand": list(state["hand"]),
                "assignments": copy.deepcopy(state["assignments"]),
                "crows_left": _crows_available(state),
                "crow_mode": state["crow_mode"],
            }
        else:
            view["ghost_view"] = None

        if revealed_all:
            # The final panel shows every combination so players can read the story.
            view["assignments"] = copy.deepcopy(state["assignments"])
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = MysteriumGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        instance = state["game_instance_id"]
        psychic = _psychics(state).get(bot_id)
        if "guess" in legal and psychic is not None and not psychic.get("guess"):
            card = _bot_guess(state, bot_id)
            if card is None:
                return None
            return {"type": "guess", "card": card, "game_instance_id": instance}
        if "lock" in legal:
            return {"type": "lock", "game_instance_id": instance}
        if "token" in legal and psychic is not None:
            available = _tokens_available(state, psychic)
            for target, agree in _bot_token_plan(state, bot_id):
                if available <= 0:
                    break
                return {"type": "token", "target": target, "agree": agree, "game_instance_id": instance}
        if "lock_tokens" in legal:
            return {"type": "lock_tokens", "game_instance_id": instance}
        if "vote" in legal:
            return {"type": "vote", "group": _bot_vote(state, bot_id), "game_instance_id": instance}
        if "next_round" in legal:
            return {"type": "next_round", "game_instance_id": instance}
        if "confirm_end" in legal:
            return {"type": "confirm_end", "game_instance_id": instance}
        return None

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)


def _can_token(state: Dict, player_id: str) -> bool:
    psychic = _psychics(state).get(player_id)
    if psychic is None or _tokens_total(state) <= 0 or psychic.get("tokens_locked"):
        return False
    targets = [pid for pid in state["pending"]
               if pid != player_id and _psychics(state)[pid].get("guess")]
    if not targets:
        return False
    if _tokens_available(state, psychic) > 0:
        return True
    return bool(psychic.get("tokens"))


def _place_token(state: Dict, player_id: str, target: str, agree: Any) -> Optional[str]:
    if not isinstance(agree, bool):
        return "Choose agree or disagree"
    if target == player_id:
        return "You cannot place a token on your own guess"
    if target not in state["pending"] or not _psychics(state)[target].get("guess"):
        return "That psychic has not placed a guess yet"
    psychic = _psychics(state)[player_id]
    tokens = psychic.setdefault("tokens", {})
    if target not in tokens and _tokens_available(state, psychic) <= 0:
        return "No clairvoyancy tokens left"
    tokens[target] = agree
    return None
