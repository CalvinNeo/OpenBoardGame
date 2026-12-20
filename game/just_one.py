"""Just One (独家暗语): a cooperative word game for 3-7 players.

Rules implemented (see designs/task31.md):
- 13 word cards are used per game (7 in a short game); each card lists 5 words.
- One guesser per round picks a number 1-5 without seeing the card. Every other
  player writes one clue (two clues each with 3-4 players).
- Identical clues cancel each other, rule-breaking clues are cancelled, and the
  group may vote to cancel clues they judge to be the same word.
- The guesser gets one guess or passes. A correct guess keeps the card, a wrong
  guess also burns the next card (or a kept card when the deck is empty), a pass
  and an all-cancelled round only lose the current card.

Hidden information is enforced in :meth:`JustOneGame.get_public_view`: the
guesser never receives the card words before the round ends, clue writers never
receive each other's clues before the reveal, and the guesser never receives
cancelled clues.
"""
import copy
import functools
import json
import random
import re
import unicodedata
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator
from pypinyin import lazy_pinyin

from game.server_hooks import GameServerHooks

MIN_PLAYERS = 3
MAX_PLAYERS = 7
WORDS_PER_CARD = 5
DEFAULT_CARD_COUNT = 13
SHORT_CARD_COUNT = 7
MAX_CLUE_LENGTH = 12
MAX_GUESS_LENGTH = 24

_ASSET_DIR = Path(__file__).parent / "assets" / "just_one"
_CARDS_DATA = json.loads((_ASSET_DIR / "cards.json").read_text(encoding="utf-8"))
CARDS: List[List[str]] = [[str(word) for word in card] for card in _CARDS_DATA["cards"]]

_ASSOC_DATA = json.loads((_ASSET_DIR / "associations.json").read_text(encoding="utf-8"))
# target word -> [(clue word, cosine score)], best first.
ASSOCIATIONS: Dict[str, List[Tuple[str, float]]] = {
    word: [(str(clue), float(score)) for clue, score in rows]
    for word, rows in _ASSOC_DATA["associations"].items()
}
VETTED_CLUES = frozenset(str(word) for word in _ASSOC_DATA.get("vetted", []))


def _build_reverse_associations() -> Dict[str, List[Tuple[str, float, int]]]:
    """clue word -> [(target word, score, rank)], used by the bot guesser."""
    reverse: Dict[str, List[Tuple[str, float, int]]] = {}
    for target, rows in ASSOCIATIONS.items():
        for rank, (clue, score) in enumerate(rows):
            reverse.setdefault(clue, []).append((target, score, rank))
    return reverse


REVERSE_ASSOCIATIONS = _build_reverse_associations()
ALL_WORDS: Tuple[str, ...] = tuple(sorted({word for card in CARDS for word in card}))

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"type": "integer"},
        "short_game": {"type": "boolean"},
    },
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["pick", "clue", "vote", "guess", "pass", "judge", "next_round", "confirm_end"]},
        "step": {"type": "integer"},
        "number": {"type": "integer"},
        "clue": {"type": "string"},
        "cancels": {"type": "array", "items": {"type": "integer"}},
        "text": {"type": "string"},
        "accept": {"type": "boolean"},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}

_NON_WORD_RE = re.compile(r"[\W_]+", re.UNICODE)
_HAS_WORD_CHAR_RE = re.compile(r"[\u4e00-\u9fffA-Za-z0-9]")

# Thresholds reproduce the printed 13-card table and scale to a short game.
_RATING_LEVELS = (
    ("excellent", 11 / 13),
    ("good", 9 / 13),
    ("average", 7 / 13),
    ("progress", 4 / 13),
)


def normalize_word(text: object) -> str:
    """Fold width, case, spaces and punctuation so equal clues compare equal."""
    if not isinstance(text, str):
        return ""
    folded = unicodedata.normalize("NFKC", text).casefold()
    return _NON_WORD_RE.sub("", folded)


def clean_text(text: object) -> str:
    if not isinstance(text, str):
        return ""
    return " ".join(unicodedata.normalize("NFKC", text).strip().split())


@functools.lru_cache(maxsize=8192)
def pinyin_key(text: str) -> str:
    """Toneless pinyin of an already normalized word (for homophones)."""
    if not text:
        return ""
    return "".join(lazy_pinyin(text))


def validate_clue(text: object) -> Optional[str]:
    cleaned = clean_text(text)
    if not cleaned:
        return "Write a clue first"
    if len(cleaned) > MAX_CLUE_LENGTH:
        return f"A clue is at most {MAX_CLUE_LENGTH} characters"
    if len(cleaned.split(" ")) > 1:
        return "A clue must be a single word"
    if not _HAS_WORD_CHAR_RE.search(cleaned):
        return "A clue must contain letters or numbers"
    return None


def clue_rule_problem(text: object, target: Optional[str]) -> Optional[str]:
    """Return a rule problem when a clue is the target, a variant, or contains it."""
    clue_norm = normalize_word(text)
    target_norm = normalize_word(target)
    if not clue_norm or not target_norm:
        return None
    if clue_norm == target_norm or pinyin_key(clue_norm) == pinyin_key(target_norm):
        return "The clue cannot be the secret word itself"
    if clue_norm in target_norm or target_norm in clue_norm:
        return "The clue cannot contain the secret word"
    return None


def same_word_family(first: object, second: object) -> bool:
    """Loose duplicate check used by bots when they vote on clues."""
    left, right = normalize_word(first), normalize_word(second)
    if not left or not right:
        return False
    if left == right or pinyin_key(left) == pinyin_key(right):
        return True
    if len(left) >= 2 and len(right) >= 2 and (left in right or right in left):
        return True
    return len(left) >= 2 and len(right) >= 2 and left[:2] == right[:2]


def clues_per_player(player_count: int) -> int:
    """Two clues each with 3-4 players, one clue each with 5-7 players."""
    return 2 if player_count <= 4 else 1


def card_count_for(config: Dict) -> int:
    return SHORT_CARD_COUNT if config.get("short_game") else DEFAULT_CARD_COUNT


def rating_for(score: int, total: int) -> str:
    if total <= 0:
        return "low"
    if score >= total:
        return "perfect"
    ratio = score / total
    for level, threshold in _RATING_LEVELS:
        if ratio >= threshold:
            return level
    return "low"


def _turn_order(state: Dict) -> List[str]:
    return list(state["turn_order"])


def _clue_givers(state: Dict) -> List[str]:
    guesser = state["current"]["guesser"] if state.get("current") else None
    return [player_id for player_id in state["turn_order"] if player_id != guesser]


def _target_word(state: Dict) -> Optional[str]:
    current = state.get("current")
    if not current or current.get("number") is None:
        return None
    return CARDS[current["card"]][current["number"] - 1]


def _clues_needed(state: Dict, player_id: str) -> int:
    if state["stage"] not in ("pick", "clues") or player_id not in _clue_givers(state):
        return 0
    written = sum(1 for clue in state["clues"] if clue["player_id"] == player_id)
    return max(0, state["clues_per_player"] - written)


def _begin_round(state: Dict) -> None:
    order = state["turn_order"]
    state["guesser_index"] = (state["guesser_index"] + 1) % len(order)
    state["round"] += 1
    state["current"] = {
        "card": state["deck"].pop(0),
        "number": None,
        "guesser": order[state["guesser_index"]],
    }
    state["clues"] = []
    state["votes"] = {}
    state["guess"] = None
    state["judge_votes"] = {}
    state["round_result"] = None
    state["stage"] = "pick"


def _begin_compare(state: Dict) -> None:
    """Reveal clues to the clue writers and mark the automatic cancellations."""
    counts = Counter(clue["norm"] for clue in state["clues"])
    target = _target_word(state)
    for clue in state["clues"]:
        reason = None
        if counts[clue["norm"]] > 1:
            reason = "duplicate"
        elif clue_rule_problem(clue["text"], target):
            reason = "invalid"
        clue["cancelled"] = reason is not None
        clue["reason"] = reason
        clue["votes"] = 0
    state["votes"] = {}
    state["stage"] = "compare"


def _resolve_compare(state: Dict) -> None:
    givers = _clue_givers(state)
    tally: Counter = Counter()
    for voter, clue_ids in state["votes"].items():
        if voter in givers:
            tally.update(set(clue_ids))
    for clue in state["clues"]:
        clue["votes"] = tally.get(clue["id"], 0)
        if not clue["cancelled"] and clue["votes"] * 2 > len(givers):
            clue["cancelled"] = True
            clue["reason"] = "vote"
    if all(clue["cancelled"] for clue in state["clues"]):
        _resolve_round(state, "no_clues")
    else:
        state["stage"] = "guess"


def _resolve_round(state: Dict, outcome: str) -> None:
    card = state["current"]["card"]
    target = _target_word(state)
    state["discarded"].append(card)
    burned = None
    lost = None
    if outcome == "correct":
        state["discarded"].pop()
        state["success"].append(card)
    elif outcome == "wrong":
        if state["deck"]:
            burned = state["deck"].pop(0)
            state["discarded"].append(burned)
        elif state["success"]:
            lost = state["success"].pop()
            state["discarded"].append(lost)
    result = {
        "round": state["round"],
        "guesser": state["current"]["guesser"],
        "card": card,
        "number": state["current"]["number"],
        "target": target,
        "outcome": outcome,
        "guess": state["guess"]["text"] if state["guess"] else None,
        "burned": burned,
        "lost": lost,
        "score": len(state["success"]),
        "clues": [copy.deepcopy(clue) for clue in state["clues"]],
    }
    state["round_result"] = result
    state["history"].append(copy.deepcopy(result))
    state["ready"] = []
    state["stage"] = "round_end"


def _bot_rng(state: Dict, bot_id: str) -> random.Random:
    seed = state["config"].get("seed")
    if seed is None:
        return random.Random()
    return random.Random(f"{seed}:{state['round']}:{state['step']}:{bot_id}")


def _bot_clue(state: Dict, bot_id: str, rng: random.Random) -> str:
    """Pick a related word, spread across writers so bots rarely collide."""
    target = _target_word(state) or ""
    rows = ASSOCIATIONS.get(target, [])
    preferred = [word for word, _ in rows if word in VETTED_CLUES]
    givers = _clue_givers(state)
    written = sum(1 for clue in state["clues"] if clue["player_id"] == bot_id)
    slots_total = len(givers) * state["clues_per_player"]
    slot_index = givers.index(bot_id) * state["clues_per_player"] + written
    pool = preferred if len(preferred) >= slots_total else [word for word, _ in rows]
    pool = [word for word in pool if not clue_rule_problem(word, target)]
    if not pool:
        return "相关"
    stride = max(1, len(pool) // max(1, slots_total))
    return pool[(slot_index * stride + rng.randrange(stride)) % len(pool)]


def _bot_cancels(state: Dict, bot_id: str) -> List[int]:
    """Clue ids this bot wants cancelled: same family or a rule problem."""
    target = _target_word(state)
    active = [clue for clue in state["clues"] if not clue["cancelled"]]
    cancels = []
    for clue in active:
        if clue_rule_problem(clue["text"], target):
            cancels.append(clue["id"])
            continue
        if any(other["id"] != clue["id"] and same_word_family(other["text"], clue["text"]) for other in active):
            cancels.append(clue["id"])
    return sorted(cancels)


def _bot_guess(state: Dict, rng: random.Random) -> Optional[str]:
    """Infer the target from the surviving clues, or pass with no evidence."""
    surviving = [clue for clue in state["clues"] if not clue["cancelled"]]
    if len(surviving) < 2:
        # One clue alone is not enough to risk burning an extra card.
        return None
    used = {entry["target"] for entry in state["history"]}
    scores: Counter = Counter()
    support: Counter = Counter()
    for clue in surviving:
        norm = clue["norm"]
        hits = [(target, score, rank) for target, score, rank in REVERSE_ASSOCIATIONS.get(norm, ()) if target not in used]
        for target, score, rank in hits:
            scores[target] += score * (1.0 - rank / 40.0)
            support[target] += 1
        for word in ALL_WORDS:
            if word in used:
                continue
            shared = len(set(norm) & set(normalize_word(word)))
            if shared:
                scores[word] += 0.12 * shared
    if not scores:
        return None
    ranked = sorted(scores.items(), key=lambda item: (-item[1], item[0]))
    best, best_score = ranked[0]
    if best_score < 0.2 or support[best] < 2:
        return None
    if len(ranked) > 1 and ranked[1][1] >= best_score * 0.75 and rng.random() < 0.3:
        # A close second idea sometimes wins the bot over, like a human second-guessing.
        return ranked[1][0]
    return best


def _bot_accepts(state: Dict) -> bool:
    """Only the secret word or a homophone counts, and the game already accepts those."""
    guess = state.get("guess") or {}
    target = normalize_word(_target_word(state))
    text = normalize_word(guess.get("text"))
    if not text or not target:
        return False
    return text == target or pinyin_key(text) == pinyin_key(target)


def _easel_views(state: Dict, viewer_id: str) -> List[Dict]:
    """Per-viewer easel list; hidden text is never sent to the browser."""
    stage = state["stage"]
    guesser = state["current"]["guesser"] if state.get("current") else None
    is_guesser = viewer_id == guesser
    is_player = viewer_id in state["turn_order"]
    everything_public = stage in ("round_end", "final_review", "game_over")
    by_slot = {(clue["player_id"], clue["slot"]): clue for clue in state["clues"]}
    tally: Counter = Counter()
    for clue_ids in state["votes"].values():
        tally.update(set(clue_ids))
    easels = []
    for player_id in _clue_givers(state):
        for slot in range(state["clues_per_player"]):
            clue = by_slot.get((player_id, slot))
            entry = {
                "player_id": player_id,
                "slot": slot,
                "clue_id": clue["id"] if clue else None,
                "text": None,
                "state": "empty",
                "cancelled": False,
                "reason": None,
                "votes": 0,
                "mine": player_id == viewer_id,
            }
            if clue is None:
                easels.append(entry)
                continue
            cancelled = bool(clue.get("cancelled"))
            if everything_public:
                entry.update(state="cancelled" if cancelled else "shown", cancelled=cancelled,
                             text=clue["text"], reason=clue.get("reason"), votes=clue.get("votes", 0))
            elif stage in ("guess", "judge"):
                if is_guesser:
                    # The guesser learns that an easel was cancelled, never what it said.
                    entry.update(state="cancelled" if cancelled else "shown", cancelled=cancelled,
                                 text=None if cancelled else clue["text"])
                elif is_player:
                    entry.update(state="cancelled" if cancelled else "shown", cancelled=cancelled,
                                 text=clue["text"], reason=clue.get("reason"), votes=clue.get("votes", 0))
                else:
                    entry.update(state="hidden")
            elif stage == "compare":
                if is_player and not is_guesser:
                    entry.update(state="cancelled" if cancelled else "shown", cancelled=cancelled,
                                 text=clue["text"], reason=clue.get("reason"), votes=tally.get(clue["id"], 0))
                else:
                    entry.update(state="hidden")
            else:
                entry.update(state="written" if not (is_player and not is_guesser and entry["mine"]) else "shown",
                             text=clue["text"] if (is_player and entry["mine"]) else None)
            easels.append(entry)
    return easels


class JustOneGame:
    game_id = "just_one"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS
    supported_player_counts = (3, 4, 5, 6, 7)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Invalid Just One configuration")
        if not MIN_PLAYERS <= len(players) <= MAX_PLAYERS:
            raise ValueError("Just One needs 3-7 players")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        rng = random.Random(config.get("seed"))
        deck = list(range(len(CARDS)))
        rng.shuffle(deck)
        card_count = card_count_for(config)
        order = [player["player_id"] for player in players]
        state = {
            "game_id": "just_one",
            "config": copy.deepcopy(config),
            "player_meta": copy.deepcopy(players),
            "turn_order": order,
            "clues_per_player": clues_per_player(len(players)),
            "card_count": card_count,
            "deck": deck[:card_count],
            "success": [],
            "discarded": [],
            "round": 0,
            "guesser_index": rng.randrange(len(order)) - 1,
            "current": None,
            "clues": [],
            "votes": {},
            "guess": None,
            "judge_votes": {},
            "ready": [],
            "round_result": None,
            "history": [],
            "stage": "pick",
            "step": 0,
            "game_over": False,
        }
        _begin_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["turn_order"] or state.get("game_over"):
            return []
        stage = state["stage"]
        guesser = state["current"]["guesser"] if state.get("current") else None
        if stage == "pick":
            return ["pick"] if player_id == guesser else []
        if stage == "clues":
            if player_id == guesser:
                # The guesser may change the number until someone writes a clue.
                return ["pick"] if not state["clues"] else []
            return ["clue"] if _clues_needed(state, player_id) > 0 else []
        if stage == "compare":
            if player_id == guesser or player_id in state["votes"]:
                return []
            return ["vote"]
        if stage == "guess":
            return ["guess", "pass"] if player_id == guesser else []
        if stage == "judge":
            if player_id == guesser or player_id in state["judge_votes"]:
                return []
            return ["judge"]
        if stage == "round_end":
            return [] if player_id in state["ready"] else ["next_round"]
        if stage == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in JustOneGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        if kind == "pick":
            number = action.get("number")
            if isinstance(number, bool) or number not in range(1, WORDS_PER_CARD + 1):
                return [], "Choose a number from 1 to 5"
            state["current"]["number"] = number
            state["stage"] = "clues"
        elif kind == "clue":
            problem = validate_clue(action.get("clue"))
            if problem:
                return [], problem
            text = clean_text(action.get("clue"))
            problem = clue_rule_problem(text, _target_word(state))
            if problem:
                return [], problem
            written = sum(1 for clue in state["clues"] if clue["player_id"] == player_id)
            state["clues"].append({
                "id": len(state["clues"]),
                "player_id": player_id,
                "slot": written,
                "text": text,
                "norm": normalize_word(text),
                "cancelled": False,
                "reason": None,
                "votes": 0,
            })
            if all(_clues_needed(state, giver) == 0 for giver in _clue_givers(state)):
                _begin_compare(state)
        elif kind == "vote":
            valid_ids = {clue["id"] for clue in state["clues"]}
            cancels = action.get("cancels") or []
            if not isinstance(cancels, list) or any(clue_id not in valid_ids for clue_id in cancels):
                return [], "Unknown clue"
            state["votes"][player_id] = sorted(set(cancels))
            if all(giver in state["votes"] for giver in _clue_givers(state)):
                _resolve_compare(state)
        elif kind == "guess":
            text = clean_text(action.get("text"))
            if not text or len(text) > MAX_GUESS_LENGTH:
                return [], "Type your one guess"
            state["guess"] = {"text": text, "norm": normalize_word(text)}
            target_norm = normalize_word(_target_word(state))
            correct = state["guess"]["norm"] == target_norm or pinyin_key(state["guess"]["norm"]) == pinyin_key(target_norm)
            if correct:
                _resolve_round(state, "correct")
            else:
                state["judge_votes"] = {}
                state["stage"] = "judge"
        elif kind == "pass":
            _resolve_round(state, "pass")
        elif kind == "judge":
            if not isinstance(action.get("accept"), bool):
                return [], "Vote accept or reject"
            state["judge_votes"][player_id] = action["accept"]
            givers = _clue_givers(state)
            if all(giver in state["judge_votes"] for giver in givers):
                accepted = sum(1 for giver in givers if state["judge_votes"][giver]) * 2 > len(givers)
                _resolve_round(state, "correct" if accepted else "wrong")
        elif kind in ("next_round", "confirm_end"):
            state["ready"].append(player_id)
            if len(set(state["ready"])) == len(state["turn_order"]):
                if kind == "confirm_end":
                    state["stage"] = "game_over"
                    state["game_over"] = True
                elif not state["deck"]:
                    state["stage"] = "final_review"
                    state["ready"] = []
                else:
                    _begin_round(state)
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        stage = state["stage"]
        current = state.get("current")
        guesser = current["guesser"] if current else None
        number = current["number"] if current else None
        is_guesser = viewer_id == guesser
        is_player = viewer_id in state["turn_order"]
        everything_public = stage in ("round_end", "final_review", "game_over")
        target = _target_word(state)
        show_card = bool(current) and number is not None and (everything_public or (is_player and not is_guesser))
        score = len(state["success"])
        total = state["card_count"]
        view = {
            "game_id": "just_one",
            "config": {"short_game": bool(state["config"].get("short_game"))},
            "stage": stage,
            "step": state["step"],
            "round": state["round"],
            "card_count": total,
            "deck_left": len(state["deck"]),
            "score": score,
            "rating": rating_for(score, total),
            "clues_per_player": state["clues_per_player"],
            "guesser": guesser,
            "number": number,
            "card_words": list(CARDS[current["card"]]) if show_card else None,
            "target": target if show_card else None,
            "can_repick": stage == "clues" and is_guesser and not state["clues"],
            "easels": _easel_views(state, viewer_id),
            "my_votes": list(state["votes"].get(viewer_id, [])) if is_player else [],
            "voted": sorted(state["votes"]),
            "judge_voted": sorted(state["judge_votes"]),
            "judge_accepts": sum(1 for value in state["judge_votes"].values() if value),
            "guess": copy.deepcopy(state["guess"]),
            "round_result": copy.deepcopy(state["round_result"]),
            "history": copy.deepcopy(state["history"]),
            "ready": list(state["ready"]),
            "legal_actions": JustOneGame.get_legal_actions(state, viewer_id),
            "players": [],
            "you": viewer_id,
            "game_over": state["game_over"],
        }
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            view["players"].append({
                **copy.deepcopy(meta),
                "is_guesser": player_id == guesser,
                "clues_written": sum(1 for clue in state["clues"] if clue["player_id"] == player_id),
                "clues_needed": state["clues_per_player"] if player_id != guesser else 0,
                "voted": player_id in state["votes"],
                "judged": player_id in state["judge_votes"],
                "ready": player_id in state["ready"],
            })
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = JustOneGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]
        if kind == "pick" and state["stage"] == "clues":
            # Bots pick a number once; re-picking is a human-only courtesy.
            return None
        rng = _bot_rng(state, bot_id)
        action: Dict = {"type": kind, "step": state["step"]}
        if kind == "pick":
            action["number"] = rng.randint(1, WORDS_PER_CARD)
        elif kind == "clue":
            action["clue"] = _bot_clue(state, bot_id, rng)
        elif kind == "vote":
            action["cancels"] = _bot_cancels(state, bot_id)
        elif kind == "guess":
            guess = _bot_guess(state, rng)
            if guess is None:
                action = {"type": "pass", "step": state["step"]}
            else:
                action["text"] = guess
        elif kind == "judge":
            action["accept"] = _bot_accepts(state)
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
