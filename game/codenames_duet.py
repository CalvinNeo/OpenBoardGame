"""Codenames: Duet — cooperative two-sided word game.

Design notes: designs/task248.md. The word deck is shared with Codenames
(game/assets/codenames/words.json): both games use this project's original
bilingual vocabulary, never the commercial word cards.
"""
import copy
import json
import secrets
import unicodedata
from collections import Counter
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CONFIG_SCHEMA = {"type": "object", "properties": {}, "additionalProperties": False}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["choose_side", "language", "edition", "timer_tokens", "first_side", "begin", "clue", "pass",
                          "guess", "end_turn", "next_round", "confirm_result"]},
        "game_token": {"type": "string"},
        "revision": {"type": "integer", "minimum": 0},
        "side": {"enum": ["dawn", "dusk"]},
        "language": {"enum": ["zh", "en"]},
        "edition": {"enum": ["words", "pictures"]},
        "timer_tokens": {"enum": [9, 10, 11]},
        "first_side": {"enum": ["dawn", "dusk", "random"]},
        "word": {"type": "string", "maxLength": 32},
        "number": {"type": "integer", "minimum": 0, "maximum": 9},
        "index": {"type": "integer", "minimum": 0, "maximum": 24},
    },
    "required": ["type", "game_token", "revision"],
    "additionalProperties": False,
}
_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
SIDES = ("dawn", "dusk")
IDENTITIES = ("agent", "bystander", "assassin")
PHASES = ("setup", "clue", "guess", "turn_end", "sudden_death", "result", "game_over")
TIMER_TOKEN_CHOICES = (9, 10, 11)
EDITIONS = ("words", "pictures")
PICTURE_URL = "/static/codenames/pictures/{picture_id}.svg?v=2"
# Official key-card diagram ("Secrets of the Key Card"): 3 agents are green on
# both sides, and of each side's 3 assassins one is black, one green and one
# tan on the other side. That fixes the full 25-cell pattern below.
KEY_PATTERN = (
    [("agent", "agent")] * 3
    + [("agent", "bystander")] * 5
    + [("bystander", "agent")] * 5
    + [("assassin", "assassin"), ("assassin", "agent"), ("assassin", "bystander"),
       ("agent", "assassin"), ("bystander", "assassin")]
    + [("bystander", "bystander")] * 7
)
_ACTION_FIELDS = {
    "choose_side": {"side"}, "language": {"language"}, "edition": {"edition"}, "timer_tokens": {"timer_tokens"},
    "first_side": {"first_side"}, "clue": {"word", "number"}, "guess": {"index"},
}


@lru_cache(maxsize=1)
def _vocabulary() -> List[Dict]:
    return json.loads((Path(__file__).parent / "assets" / "codenames" / "words.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _pictures() -> List[Dict]:
    return json.loads((Path(__file__).parent / "assets" / "codenames" / "pictures.json").read_text(encoding="utf-8"))


def _is_pictures(state: Dict) -> bool:
    return state.get("edition", "words") == "pictures"


def _picture_label(index: int) -> str:
    return f"Image {index + 1:02d}"


def _register_picture_routes(app) -> None:
    """Serve the shared original picture deck (game/assets/codenames/pictures)."""
    if any(getattr(route, "path", "") == "/static/codenames/pictures" for route in app.routes):
        return
    from fastapi.staticfiles import StaticFiles

    app.mount(
        "/static/codenames/pictures",
        StaticFiles(directory=str(Path(__file__).parent / "assets" / "codenames" / "pictures"), check_dir=False),
        name="codenames_duet_pictures",
    )


def _other(side: str) -> str:
    return "dusk" if side == "dawn" else "dawn"


def _agent_total(state: Dict) -> int:
    return sum("agent" in card["key"].values() for card in state["board"])


def _agents_found(state: Dict) -> int:
    return sum(card["agent_found"] for card in state["board"])


def _side_done(state: Dict, side: str) -> bool:
    return not any(card["key"][side] == "agent" and not card["agent_found"] for card in state["board"])


def _can_clue(state: Dict, side: str) -> bool:
    return side not in state["passed"] and not _side_done(state, side)


def _resolve_clue_side(state: Dict, preferred: str) -> Optional[str]:
    for side in (preferred, _other(preferred)):
        if _can_clue(state, side):
            return side
    return None


def _can_guess_sudden_death(state: Dict, side: str) -> bool:
    return not _side_done(state, _other(side))


def _guessable(state: Dict, guesser_side: str, index: int) -> bool:
    if not 0 <= index < len(state["board"]):
        return False
    card = state["board"][index]
    return not card["agent_found"] and _other(guesser_side) not in card["bystander_marks"]


def _sides_valid(state: Dict) -> bool:
    return all(any(member["side"] == side for member in state["players"].values()) for side in SIDES)


def _score(state: Dict) -> int:
    return state["tokens_end_turn"] + 3 * state["timer_tokens_left"] - int(state["sudden_death_used"])


def _record(state: Dict, kind: str, **fields) -> None:
    state["history"].append({"turn": state["turn"], "type": kind, **fields})


def _spend_token(state: Dict, reason: str) -> None:
    state["timer_tokens_left"] -= 1
    state["tokens_" + reason] += 1


def _finish(state: Dict, outcome: str, reason: str) -> None:
    state.update(phase="result", outcome=outcome, end_reason=reason, confirmations=[], score=_score(state))
    state["winner"] = list(state["players"]) if outcome == "win" else []


def _enter_sudden_death(state: Dict) -> None:
    state.update(phase="sudden_death", clue=None, guesses=0, confirmations=[], sudden_death_used=True)


def _advance_turn(state: Dict) -> None:
    state.update(turn=state["turn"] + 1, clue=None, guesses=0, confirmations=[])
    next_side = None if state["timer_tokens_left"] <= 0 else _resolve_clue_side(state, _other(state["active_side"]))
    if next_side is None:
        _enter_sudden_death(state)
    else:
        state.update(active_side=next_side, phase="clue")


def _clue_error(board: List[Dict], value: str, pictures: bool = False) -> Optional[str]:
    normalized = unicodedata.normalize("NFKC", value).strip()
    if not normalized or len(normalized) > 32 or not all(character.isalpha() for character in normalized):
        return "Give one word using letters or Chinese characters, without spaces or punctuation."
    if pictures:
        return None
    folded = normalized.casefold()
    for card in board:
        if card["agent_found"]:
            continue
        word = card["word"].casefold()
        if folded in word or word in folded:
            return "A clue cannot contain, or be part of, a word that is still visible on the table."
    return None


def _apply_guess(state: Dict, player_id: str, guesser_side: str, index: int) -> None:
    card = state["board"][index]
    target = _other(guesser_side)
    identity = card["key"][target]
    state["guesses"] += 1
    _record(state, "guess", side=guesser_side, key_side=target, word=card["word"], result=identity, player_id=player_id,
            **({"picture_id": card["picture_id"]} if "picture_id" in card else {}))
    if identity == "agent":
        card["agent_found"] = True
        if _agents_found(state) == _agent_total(state):
            _finish(state, "win", "all_agents")
        return
    if identity == "bystander":
        if target not in card["bystander_marks"]:
            card["bystander_marks"].append(target)
        if state["phase"] == "sudden_death":
            _finish(state, "loss", "sudden_death")
        else:
            _spend_token(state, "bystander")
            state.update(phase="turn_end", confirmations=[])
        return
    _finish(state, "loss", "assassin")


class CodenamesDuetGame:
    game_id = "codenames_duet"
    SERVER_HOOKS = GameServerHooks(
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Codenames: Duet mission is still active. Reconnect to the existing room.",
        deserialize_on_load=True,
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        notify_confirmed_end=True,
        register_routes=_register_picture_routes,
    )
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not Draft7Validator(CONFIG_SCHEMA).is_valid({} if config is None else config):
            raise ValueError("Invalid Codenames: Duet configuration.")
        if not 2 <= len(players) <= 4 or len({member["player_id"] for member in players}) != len(players):
            raise ValueError("Codenames: Duet requires 2–4 distinct players.")
        ordered = sorted(players, key=lambda member: member.get("seat", 0))
        return {
            "version": 1, "game_id": "codenames_duet", "config": {}, "game_token": secrets.token_hex(16), "revision": 0,
            "players": {member["player_id"]: {"name": member.get("name", "Player"),
                                             "side": SIDES[index % 2], "is_bot": bool(member.get("is_bot", False))}
                        for index, member in enumerate(ordered)},
            "host": ordered[0]["player_id"], "phase": "setup", "language": "zh", "edition": "words",
            "timer_tokens_total": 9, "timer_tokens_left": 9, "tokens_bystander": 0, "tokens_end_turn": 0,
            "sudden_death_used": False, "first_side": "random", "active_side": None, "turn": 0,
            "board": [], "clue": None, "guesses": 0, "passed": [], "confirmations": [], "history": [],
            "outcome": None, "end_reason": None, "winner": [], "score": None, "game_over": False,
        }

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        member = state["players"].get(player_id)
        if not member or state["game_over"]:
            return []
        phase = state["phase"]
        if phase == "setup":
            return ["choose_side"] + (["language", "edition", "timer_tokens", "first_side", "begin"]
                                      if player_id == state["host"] else [])
        if phase in ("turn_end", "result"):
            return [] if player_id in state["confirmations"] else ["next_round" if phase == "turn_end" else "confirm_result"]
        if phase == "sudden_death":
            return ["guess"] if _can_guess_sudden_death(state, member["side"]) else []
        if phase == "clue":
            return ["clue", "pass"] if member["side"] == state["active_side"] else []
        if phase == "guess" and member["side"] != state["active_side"]:
            return ["guess"] + (["end_turn"] if state["guesses"] else [])
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not _VALIDATOR.is_valid(action):
            return [], "Invalid action schema."
        if any(type(action[key]) is not int for key in ("revision", "index", "number", "timer_tokens") if key in action):
            return [], "Action numbers must be integers."
        if action["game_token"] != state["game_token"] or action["revision"] != state["revision"]:
            return [], "The game changed. Please use the latest board."
        kind = action["type"]
        if kind not in CodenamesDuetGame.get_legal_actions(state, player_id):
            return [], "That action is not available to you."
        if set(action) != {"type", "game_token", "revision"} | _ACTION_FIELDS.get(kind, set()):
            return [], "Unexpected or missing action fields."
        if kind == "choose_side":
            state["players"][player_id]["side"] = action["side"]
        elif kind == "language":
            state["language"] = action["language"]
        elif kind == "edition":
            state["edition"] = action["edition"]
        elif kind == "timer_tokens":
            state.update(timer_tokens_total=action["timer_tokens"], timer_tokens_left=action["timer_tokens"])
        elif kind == "first_side":
            state["first_side"] = action["first_side"]
        elif kind == "begin":
            if not _sides_valid(state):
                return [], "Each side of the key card needs at least one player."
            randomizer = secrets.SystemRandom()
            pattern = list(KEY_PATTERN)
            randomizer.shuffle(pattern)
            pictures = _is_pictures(state)
            entries = randomizer.sample(_pictures() if pictures else _vocabulary(), 25)
            state["board"] = [{"word": _picture_label(index) if pictures else entry[state["language"]],
                               **({"picture_id": entry["id"]} if pictures else {}),
                               "key": {"dawn": dawn, "dusk": dusk}, "agent_found": False, "bystander_marks": []}
                              for index, (entry, (dawn, dusk)) in enumerate(zip(entries, pattern))]
            first = state["first_side"] if state["first_side"] in SIDES else randomizer.choice(SIDES)
            state.update(active_side=first, phase="clue", turn=1, timer_tokens_left=state["timer_tokens_total"])
        elif kind == "clue":
            error = _clue_error(state["board"], action["word"], _is_pictures(state))
            if error:
                return [], error
            state.update(clue={"word": unicodedata.normalize("NFKC", action["word"]).strip(), "number": action["number"]},
                         guesses=0, phase="guess")
            _record(state, "clue", side=state["active_side"], **state["clue"])
        elif kind == "pass":
            side = state["active_side"]
            if side not in state["passed"]:
                state["passed"].append(side)
            _record(state, "pass", side=side)
            next_side = _resolve_clue_side(state, _other(side))
            if next_side is None:
                _enter_sudden_death(state)
            else:
                state.update(active_side=next_side, clue=None, guesses=0)
        elif kind == "guess":
            guesser_side = state["players"][player_id]["side"]
            if not _guessable(state, guesser_side, action["index"]):
                return [], "That card cannot be guessed right now."
            _apply_guess(state, player_id, guesser_side, action["index"])
        elif kind == "end_turn":
            _record(state, "end_turn", side=state["players"][player_id]["side"])
            _spend_token(state, "end_turn")
            state.update(phase="turn_end", confirmations=[])
        elif kind in ("next_round", "confirm_result"):
            state["confirmations"].append(player_id)
            if len(state["confirmations"]) == len(state["players"]):
                if kind == "confirm_result":
                    state.update(phase="game_over", game_over=True)
                else:
                    _advance_turn(state)
        state["revision"] += 1
        return [{"type": "codenames_duet:action", "payload": {"player_id": player_id, "type": kind}}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        member = state["players"].get(viewer_id)
        side = member["side"] if member else None
        phase = state["phase"]
        finished = phase in ("result", "game_over")
        view = copy.deepcopy({key: value for key, value in state.items() if key not in ("version", "players", "board", "config")})
        board = []
        for card in state["board"]:
            entry = {"word": card["word"], "agent_found": card["agent_found"],
                     "bystander_marks": list(card["bystander_marks"]), "key": card["key"][side] if side else None}
            if "picture_id" in card:
                entry.update(picture_id=card["picture_id"], image_url=PICTURE_URL.format(picture_id=card["picture_id"]))
            if finished:
                entry["keys"] = dict(card["key"])
            board.append(entry)
        if phase == "guess" and side and side != state["active_side"]:
            checked = state["active_side"]
        elif phase == "sudden_death" and side and _can_guess_sudden_death(state, side):
            checked = _other(side)
        else:
            checked = None
        view.update(
            you=viewer_id,
            players=[{"player_id": player_id, **copy.deepcopy(player)} for player_id, player in state["players"].items()],
            board=board, sides_valid=_sides_valid(state),
            side_done={current: bool(state["board"]) and _side_done(state, current) for current in SIDES},
            agents_found=_agents_found(state), agents_total=_agent_total(state),
            checked_key_side=checked,
            eligible_guess_sides=[current for current in SIDES if _can_guess_sudden_death(state, current)]
            if phase == "sudden_death" else [],
            legal_actions=CodenamesDuetGame.get_legal_actions(state, viewer_id),
        )
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        view = CodenamesDuetGame.get_public_view(state, bot_id)
        legal = view["legal_actions"]
        if not legal:
            return None
        base = {"game_token": view["game_token"], "revision": view["revision"]}
        for kind in ("next_round", "confirm_result"):
            if kind in legal:
                return {**base, "type": kind}
        if view["phase"] == "setup":
            return {**base, "type": "begin"} if "begin" in legal and view["sides_valid"] else None
        side = next(player["side"] for player in view["players"] if player["player_id"] == bot_id)
        pictures = _is_pictures(view)
        if pictures:
            vocabulary = {entry["id"]: entry["tags"][view["language"]] for entry in _pictures()}
            tags_of = lambda card: vocabulary.get(card.get("picture_id"), [])
        else:
            vocabulary = {entry[view["language"]]: entry["tags"][view["language"]] for entry in _vocabulary()}
            tags_of = lambda card: vocabulary.get(card["word"], [])

        def matches(card: Dict, clue_word: str) -> bool:
            folded = clue_word.casefold()
            return any(folded == tag.casefold() or folded in tag.casefold() or tag.casefold() in folded for tag in tags_of(card))

        open_cards = [card for card in view["board"] if not card["agent_found"]]
        if "clue" in legal:
            choices = []
            for tag in {tag for card in open_cards if card["key"] == "agent" for tag in tags_of(card)}:
                if _clue_error(view["board"], tag, pictures):
                    continue
                matching = [card for card in open_cards if tag in tags_of(card)]
                own = sum(card["key"] == "agent" for card in matching)
                risk = sum(20 if card["key"] == "assassin" else 5 for card in matching if card["key"] != "agent")
                choices.append((own - risk, own, tag))
            if choices:
                _, count, tag = max(choices)
                return {**base, "type": "clue", "word": tag, "number": min(9, count)}
            fallback = "联想" if view["language"] == "zh" else "Association"
            return {**base, "type": "clue", "word": fallback, "number": 0}
        if "guess" not in legal:
            return None
        target = view["checked_key_side"]
        guessable = [index for index, card in enumerate(view["board"])
                     if not card["agent_found"] and target not in card["bystander_marks"]]
        if not guessable:
            return None
        if view["phase"] == "sudden_death":
            clues = [entry["word"] for entry in view["history"] if entry["type"] == "clue" and entry["side"] == target]
            ranked = sorted(((sum(matches(view["board"][index], clue) for clue in clues), index) for index in guessable), reverse=True)
            support, index = ranked[0]
            return {**base, "type": "guess", "index": index if support else secrets.choice(guessable)}
        number = view["clue"]["number"]
        if number > 0 and view["guesses"] >= number and "end_turn" in legal:
            return {**base, "type": "end_turn"}
        current = [index for index in guessable if number > 0 and matches(view["board"][index], view["clue"]["word"])]
        if current:
            return {**base, "type": "guess", "index": secrets.choice(current)}
        earlier = [entry["word"] for entry in view["history"] if entry["type"] == "clue" and entry["side"] == target][:-1]
        ranked = sorted(((sum(matches(view["board"][index], clue) for clue in earlier), index) for index in guessable), reverse=True)
        support, index = ranked[0] if ranked else (0, guessable[0])
        if support >= 2 or (support and not view["guesses"]):
            return {**base, "type": "guess", "index": index}
        if "end_turn" in legal:
            return {**base, "type": "end_turn"}
        return {**base, "type": "guess", "index": secrets.choice(guessable)}

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        state = copy.deepcopy(payload)
        try:
            if not isinstance(state, dict) or state["version"] != 1 or state["game_id"] != "codenames_duet":
                raise ValueError("Invalid Codenames: Duet save.")
            players = state["players"]
            if not isinstance(players, dict) or not 2 <= len(players) <= 4 or state["host"] not in players:
                raise ValueError("Invalid saved players.")
            if any(not isinstance(player_id, str) or not isinstance(member["name"], str)
                   or member["side"] not in SIDES or type(member["is_bot"]) is not bool
                   for player_id, member in players.items()):
                raise ValueError("Invalid saved players.")
            state.setdefault("edition", "words")
            if (state["language"] not in ("zh", "en") or state["edition"] not in EDITIONS
                    or state["phase"] not in PHASES or state["config"] != {}):
                raise ValueError("Invalid saved phase.")
            pictures = state["edition"] == "pictures"
            if not isinstance(state["game_token"], str) or not state["game_token"] or any(
                    type(state[key]) is not int or state[key] < 0
                    for key in ("revision", "turn", "guesses", "timer_tokens_left", "tokens_bystander", "tokens_end_turn")):
                raise ValueError("Invalid saved action version.")
            total = state["timer_tokens_total"]
            if type(total) is not int or total not in TIMER_TOKEN_CHOICES:
                raise ValueError("Invalid saved time bank.")
            if state["timer_tokens_left"] + state["tokens_bystander"] + state["tokens_end_turn"] != total:
                raise ValueError("Invalid saved time bank.")
            if type(state["sudden_death_used"]) is not bool or state["first_side"] not in (*SIDES, "random"):
                raise ValueError("Invalid saved setup.")
            passed = state["passed"]
            if not isinstance(passed, list) or len(set(passed)) != len(passed) or not set(passed).issubset(SIDES):
                raise ValueError("Invalid saved passes.")
            confirmations = state["confirmations"]
            if not isinstance(confirmations, list) or len(set(confirmations)) != len(confirmations) or not set(confirmations).issubset(players):
                raise ValueError("Invalid saved confirmations.")
            if not isinstance(state["history"], list) or type(state["game_over"]) is not bool or state["game_over"] != (state["phase"] == "game_over"):
                raise ValueError("Invalid saved result.")
            for entry in state["history"]:
                if not isinstance(entry, dict) or entry["type"] not in ("clue", "guess", "end_turn", "pass") \
                        or entry["side"] not in SIDES or type(entry["turn"]) is not int or not 1 <= entry["turn"] <= state["turn"]:
                    raise ValueError("Invalid saved history.")
                fields = {"clue": {"word", "number"},
                          "guess": {"key_side", "word", "result", "player_id"} | ({"picture_id"} if pictures else set()),
                          "end_turn": set(), "pass": set()}[entry["type"]]
                if set(entry) != {"turn", "type", "side"} | fields:
                    raise ValueError("Invalid saved history fields.")
                if entry["type"] == "clue" and (not isinstance(entry["word"], str) or not entry["word"].isalpha()
                                                or len(entry["word"]) > 32 or type(entry["number"]) is not int
                                                or not 0 <= entry["number"] <= 9):
                    raise ValueError("Invalid saved clue history.")
                if entry["type"] == "guess" and (not isinstance(entry["word"], str) or entry["key_side"] not in SIDES
                                                 or entry["result"] not in IDENTITIES or entry["player_id"] not in players):
                    raise ValueError("Invalid saved guess history.")
            clue = state["clue"]
            valid_clue = (isinstance(clue, dict) and set(clue) == {"word", "number"} and isinstance(clue["word"], str)
                          and clue["word"].isalpha() and 1 <= len(clue["word"]) <= 32
                          and type(clue["number"]) is int and 0 <= clue["number"] <= 9)
            if state["phase"] == "setup":
                if (state["board"] or state["turn"] or state["history"] or confirmations or clue is not None
                        or state["winner"] or state["active_side"] is not None or state["outcome"] is not None
                        or state["end_reason"] is not None or state["score"] is not None or passed
                        or state["sudden_death_used"] or state["timer_tokens_left"] != total):
                    raise ValueError("Invalid saved setup.")
            else:
                if state["active_side"] not in SIDES or state["turn"] < 1 or not _sides_valid(state):
                    raise ValueError("Invalid saved sides.")
                board = state["board"]
                pool = {entry["id"] for entry in _pictures()} if pictures else {entry[state["language"]] for entry in _vocabulary()}
                card_fields = {"word", "key", "agent_found", "bystander_marks"} | ({"picture_id"} if pictures else set())
                face = "picture_id" if pictures else "word"
                if (not isinstance(board, list) or len(board) != 25
                        or any(not isinstance(card, dict) or set(card) != card_fields for card in board)
                        or len({card[face] for card in board}) != 25):
                    raise ValueError("Invalid saved board.")
                for index, card in enumerate(board):
                    marks = card["bystander_marks"]
                    if (card[face] not in pool or (pictures and card["word"] != _picture_label(index))
                            or set(card["key"]) != set(SIDES)
                            or any(color not in IDENTITIES for color in card["key"].values())
                            or type(card["agent_found"]) is not bool or not isinstance(marks, list)
                            or len(set(marks)) != len(marks) or not set(marks).issubset(SIDES)):
                        raise ValueError("Invalid saved card.")
                    if card["agent_found"] and "agent" not in card["key"].values():
                        raise ValueError("Invalid saved agent card.")
                    if any(card["key"][marked] != "bystander" for marked in marks):
                        raise ValueError("Invalid saved bystander mark.")
                if Counter((card["key"]["dawn"], card["key"]["dusk"]) for card in board) != Counter(KEY_PATTERN):
                    raise ValueError("Invalid saved key card.")
                if pictures and any(entry["type"] == "guess" and not any(
                        card["picture_id"] == entry["picture_id"] and card["word"] == entry["word"] for card in board)
                        for entry in state["history"]):
                    raise ValueError("Invalid saved picture history.")
                phase = state["phase"]
                if phase == "clue" and (clue is not None or state["guesses"] or confirmations):
                    raise ValueError("Invalid saved clue phase.")
                if phase == "guess" and (not valid_clue or confirmations):
                    raise ValueError("Invalid saved guess phase.")
                if phase == "turn_end" and not valid_clue:
                    raise ValueError("Invalid saved turn end.")
                if phase == "sudden_death" and (clue is not None or confirmations or (state["timer_tokens_left"] > 0 and any(_can_clue(state, side) for side in SIDES))):
                    raise ValueError("Invalid saved sudden death.")
                if phase in ("result", "game_over"):
                    outcome, reason = state["outcome"], state["end_reason"]
                    if (outcome not in ("win", "loss") or reason not in ("all_agents", "assassin", "sudden_death")
                            or type(state["score"]) is not int
                            or state["winner"] != (list(players) if outcome == "win" else [])):
                        raise ValueError("Invalid saved result.")
                    if (outcome == "win") != (_agents_found(state) == _agent_total(state)):
                        raise ValueError("Invalid saved outcome.")
                    if reason == "assassin" and not any(entry["type"] == "guess" and entry["result"] == "assassin" for entry in state["history"]):
                        raise ValueError("Invalid saved assassin result.")
                    if reason == "sudden_death" and (not state["sudden_death_used"] or outcome != "loss"):
                        raise ValueError("Invalid saved sudden death result.")
                elif (state["outcome"] is not None or state["end_reason"] is not None or state["winner"]
                      or state["score"] is not None or _agents_found(state) == _agent_total(state)):
                    raise ValueError("Invalid unfinished result.")
            if (state["phase"] == "game_over") != (len(confirmations) == len(players)):
                raise ValueError("Invalid confirmation phase.")
        except (KeyError, TypeError, AttributeError, IndexError) as error:
            raise ValueError("Invalid Codenames: Duet save.") from error
        return state
