"""Top Ten (脑洞量表): a cooperative party game about sharing one scale.

Every round one captain picks a topic, everyone answers on a hidden 1-10 scale,
and the captain orders the other players from low to high. Each revealed card
that is lower than the previous one flips a unicorn token to its poop side.
The team wins when at least one unicorn is left after the last round.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


DATA = json.loads((Path(__file__).parent / "assets" / "top_ten" / "topics.json").read_text(encoding="utf-8"))
TOPIC_CARDS: List[Dict] = DATA["cards"]
BOT_ANSWERS: List[Dict] = DATA["bot_answers"]

NUMBERS = tuple(range(1, 11))
ROUND_CHOICES = (3, 5, 7)
LANGUAGES = ("zh", "en")
DEFAULT_ROUNDS = 5
MAX_TOKENS = 8
ANSWER_LIMIT = 120
REVEALED_STAGES = ("round_summary", "final_review", "game_over")
VISIBLE_ANSWER_STAGES = ("ordering", "round_summary", "final_review", "game_over")

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "rounds": {"type": "integer", "enum": list(ROUND_CHOICES)},
        "language": {"type": "string", "enum": list(LANGUAGES)},
        "seed": {"type": "integer"},
    },
    "additionalProperties": False,
}

ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {
            "enum": [
                "pick_topic",
                "submit_answer",
                "preview_order",
                "submit_order",
                "next_round",
                "confirm_end",
            ]
        },
        "step": {"type": "integer"},
        "card_id": {"type": "string"},
        "topic_id": {"type": "string"},
        "answer": {"type": "string"},
        "order": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


def card_by_id(card_id: str) -> Optional[Dict]:
    for card in TOPIC_CARDS:
        if card["id"] == card_id:
            return card
    return None


def topic_by_id(card: Optional[Dict], topic_id: str) -> Optional[Dict]:
    for topic in (card or {}).get("topics", []):
        if topic["id"] == topic_id:
            return topic
    return None


def _rng(state: Dict, salt: str) -> random.Random:
    seed = state.get("config", {}).get("seed")
    if seed is None:
        return random.Random()
    return random.Random(f"{seed}:{salt}")


def _clean_answer(text: object) -> Optional[str]:
    """Return the collapsed answer text, or None when it is not a string."""
    if not isinstance(text, str):
        return None
    return " ".join(text.strip().split())


def _begin_round(state: Dict) -> None:
    order = state["turn_order"]
    captain = order[state["captain_index"] % len(order)]
    state["round"] += 1
    state["stage"] = "topic_pick"
    state["ready"] = []
    state["current_round"] = {
        "captain_id": captain,
        "card_id": None,
        "topic_id": None,
        "captain_sits_out": False,
        "answerers": [],
        "numbers": {},
        "answers": {},
        "submitted": [],
        "targets": [],
        "order_preview": [],
        "order": None,
        "reveal": [],
        "result": None,
    }


def _deal_numbers(state: Dict, sits_out: bool, rng: random.Random) -> None:
    rnd = state["current_round"]
    captain = rnd["captain_id"]
    answerers = [pid for pid in state["turn_order"] if not (sits_out and pid == captain)]
    pool = list(NUMBERS)
    rng.shuffle(pool)
    rnd["answerers"] = answerers
    rnd["numbers"] = {pid: pool[index] for index, pid in enumerate(answerers)}
    rnd["targets"] = [pid for pid in answerers if pid != captain]
    rnd["captain_sits_out"] = sits_out


def _reveal(state: Dict) -> Dict:
    """Flip the captain's order from low to high and flip a token per mistake."""
    rnd = state["current_round"]
    numbers = rnd["numbers"]
    order = rnd["order"]
    reveal: List[Dict] = []
    previous: Optional[int] = None
    mistakes = 0
    truncated = False
    for index, pid in enumerate(order):
        number = numbers[pid]
        mistake = previous is not None and number < previous
        if mistake:
            mistakes += 1
        reveal.append({
            "player_id": pid,
            "number": number,
            "answer": rnd["answers"].get(pid, ""),
            "mistake": mistake,
        })
        previous = number
        if state["tokens_left"] - mistakes <= 0:
            truncated = index < len(order) - 1
            break
    tokens_lost = min(mistakes, state["tokens_left"])
    state["tokens_left"] -= tokens_lost
    rnd["reveal"] = reveal
    topic = topic_by_id(card_by_id(rnd["card_id"]), rnd["topic_id"])
    result = {
        "round": state["round"],
        "captain_id": rnd["captain_id"],
        "card_id": rnd["card_id"],
        "topic_id": rnd["topic_id"],
        "topic": copy.deepcopy(topic) if topic else None,
        "order": list(order),
        "correct_order": sorted(order, key=lambda pid: numbers[pid]),
        "reveal": reveal,
        "unrevealed": [pid for pid in order if pid not in {entry["player_id"] for entry in reveal}],
        "mistakes": mistakes,
        "tokens_lost": tokens_lost,
        "tokens_left": state["tokens_left"],
        "tokens_total": state["tokens_total"],
        "truncated": truncated,
        "captain_sits_out": rnd["captain_sits_out"],
        "captain_number": numbers.get(rnd["captain_id"]),
        "captain_answer": rnd["answers"].get(rnd["captain_id"]),
    }
    rnd["result"] = result
    state["round_results"].append(result)
    state["captain_index"] += 1
    state["ready"] = []
    if state["tokens_left"] <= 0:
        state["team_won"] = False
        state["stage"] = "final_review"
    elif state["round"] >= state["rounds_total"]:
        state["team_won"] = True
        state["stage"] = "final_review"
    else:
        state["stage"] = "round_summary"
    return result


class TopTenGame:
    game_id = "top_ten"
    SERVER_HOOKS = GameServerHooks(notify_confirmed_end=True)
    min_players = 4
    max_players = 9
    supported_player_counts = (4, 5, 6, 7, 8, 9)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("Top Ten needs a valid configuration")
        if not TopTenGame.min_players <= len(players) <= TopTenGame.max_players:
            raise ValueError("Top Ten needs 4 to 9 players")
        player_ids = [player["player_id"] for player in players]
        if len(set(player_ids)) != len(player_ids):
            raise ValueError("Players must be distinct")
        normalized = {
            "rounds": config.get("rounds", DEFAULT_ROUNDS),
            "language": config.get("language", "zh"),
        }
        if "seed" in config:
            normalized["seed"] = config["seed"]
        rng = random.Random(config["seed"]) if config.get("seed") is not None else random.Random()
        deck = [card["id"] for card in TOPIC_CARDS]
        rng.shuffle(deck)
        tokens = min(len(players), MAX_TOKENS)
        state = {
            "game_id": "top_ten",
            "config": normalized,
            "player_meta": copy.deepcopy(list(players)),
            "turn_order": player_ids,
            "captain_index": 0,
            "round": 0,
            "rounds_total": normalized["rounds"],
            "tokens_total": tokens,
            "tokens_left": tokens,
            "cards": deck[:normalized["rounds"]],
            "used_cards": [],
            "stage": "topic_pick",
            "step": 0,
            "current_round": {},
            "round_results": [],
            "ready": [],
            "team_won": None,
            "game_over": False,
        }
        _begin_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state.get("turn_order", []) or state.get("game_over"):
            return []
        stage = state["stage"]
        rnd = state["current_round"]
        if stage == "topic_pick":
            return ["pick_topic"] if player_id == rnd["captain_id"] else []
        if stage == "answering":
            if player_id in rnd["answerers"] and player_id not in rnd["submitted"]:
                return ["submit_answer"]
            return []
        if stage == "ordering":
            return ["preview_order", "submit_order"] if player_id == rnd["captain_id"] else []
        if stage in ("round_summary", "final_review"):
            if player_id in state["ready"]:
                return []
            return ["next_round" if stage == "round_summary" else "confirm_end"]
        return []

    @staticmethod
    def apply_action(
        state: Dict,
        player_id: str,
        action: Dict,
        rng: Optional[random.Random] = None,
    ) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict):
            return [], "Invalid action"
        action = {key: value for key, value in action.items() if key != "delay_ms"}
        if not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if action["step"] != state["step"]:
            return [], "This decision is no longer available"
        kind = action["type"]
        if kind not in TopTenGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        rnd = state["current_round"]
        events: List[Dict] = []

        if kind == "pick_topic":
            card_id = action.get("card_id")
            if not isinstance(card_id, str) or card_id not in state["cards"] or card_id in state["used_cards"]:
                return [], "Choose one of this game's topic cards"
            topic = topic_by_id(card_by_id(card_id), action.get("topic_id") or "")
            if not topic:
                return [], "Choose a topic from that card"
            rnd["card_id"] = card_id
            rnd["topic_id"] = topic["id"]
            state["used_cards"].append(card_id)
            # Nine-player games and topics written about the captain keep the captain out of the scale.
            sits_out = bool(topic.get("captain_sits_out")) or len(state["turn_order"]) >= 9
            _deal_numbers(state, sits_out, rng or _rng(state, f"numbers:{state['round']}"))
            state["stage"] = "answering"
            events.append({
                "type": "top_ten:topic_picked",
                "payload": {"round": state["round"], "card_id": card_id, "topic_id": topic["id"], "captain_id": rnd["captain_id"]},
            })
        elif kind == "submit_answer":
            raw_answer = action.get("answer")
            # A missing or blank answer is allowed so tables playing in person can
            # say their idea aloud and only use the app to mark themselves ready.
            answer = "" if raw_answer is None else _clean_answer(raw_answer)
            if answer is None:
                return [], "Answer must be text"
            if answer:
                if answer.isdigit():
                    return [], "Answer with an idea, not your number"
                if len(answer) > ANSWER_LIMIT:
                    return [], f"Keep the answer under {ANSWER_LIMIT} characters"
            rnd["answers"][player_id] = answer
            rnd["submitted"].append(player_id)
            events.append({"type": "top_ten:answer_submitted", "payload": {"player_id": player_id, "round": state["round"]}})
            if len(rnd["submitted"]) >= len(rnd["answerers"]):
                state["stage"] = "ordering"
                events.append({"type": "top_ten:answers_revealed", "payload": {"round": state["round"]}})
        elif kind == "preview_order":
            order = action.get("order")
            if (
                not isinstance(order, list)
                or len(set(order)) != len(order)
                or any(pid not in rnd["targets"] for pid in order)
            ):
                return [], "Order must list players you can order"
            rnd["order_preview"] = list(order)
            # A preview keeps the step so the captain can keep editing the same order.
            return events, None
        elif kind == "submit_order":
            order = action.get("order")
            if not isinstance(order, list) or sorted(order) != sorted(rnd["targets"]):
                return [], "Order every answer from low to high"
            rnd["order"] = list(order)
            rnd["order_preview"] = []
            result = _reveal(state)
            events.append({
                "type": "top_ten:round_revealed",
                "payload": {"round": state["round"], "mistakes": result["mistakes"], "tokens_left": state["tokens_left"]},
            })
        elif kind in ("next_round", "confirm_end"):
            state["ready"].append(player_id)
            events.append({"type": "top_ten:ready", "payload": {"player_id": player_id, "stage": state["stage"]}})
            if len(state["ready"]) >= len(state["turn_order"]):
                if kind == "confirm_end":
                    state["stage"] = "game_over"
                    state["game_over"] = True
                else:
                    _begin_round(state)

        state["step"] += 1
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        rnd = state.get("current_round", {})
        stage = state["stage"]
        answers_visible = stage in VISIBLE_ANSWER_STAGES
        numbers_visible = stage in REVEALED_STAGES
        reveal = rnd.get("reveal", [])
        revealed = {entry["player_id"] for entry in reveal}
        players = []
        for meta in sorted(state["player_meta"], key=lambda item: item.get("seat", 0)):
            pid = meta["player_id"]
            mine = pid == viewer_id
            number = rnd.get("numbers", {}).get(pid)
            players.append({
                "player_id": pid,
                "name": meta.get("name"),
                "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")),
                "is_captain": pid == rnd.get("captain_id"),
                "is_answerer": pid in rnd.get("answerers", []),
                "submitted": pid in rnd.get("submitted", []),
                "has_number": number is not None,
                "number": number if number is not None and (mine or numbers_visible or pid in revealed) else None,
                "answer": rnd.get("answers", {}).get(pid) if (mine or answers_visible) else None,
            })
        topic = topic_by_id(card_by_id(rnd.get("card_id") or ""), rnd.get("topic_id") or "")
        remaining = [
            {"id": card_id, "topics": copy.deepcopy(card_by_id(card_id)["topics"])}
            for card_id in state["cards"]
            if card_id not in state["used_cards"]
        ]
        return {
            "game_id": "top_ten",
            "config": dict(state["config"]),
            "round": state["round"],
            "rounds_total": state["rounds_total"],
            "stage": stage,
            "step": state["step"],
            "tokens_total": state["tokens_total"],
            "tokens_left": state["tokens_left"],
            "captain_id": rnd.get("captain_id"),
            "captain_sits_out": rnd.get("captain_sits_out", False),
            "topic": copy.deepcopy(topic) if topic else None,
            "remaining_cards": remaining,
            "remaining_card_count": len(remaining),
            "targets": list(rnd.get("targets", [])),
            "order_preview": list(rnd.get("order_preview", [])),
            "order": rnd.get("order"),
            "reveal": copy.deepcopy(reveal),
            "round_result": copy.deepcopy(rnd.get("result")) if numbers_visible else None,
            "round_results": copy.deepcopy(state["round_results"]),
            "ready": list(state["ready"]),
            "ready_total": len(state["turn_order"]),
            "team_won": state["team_won"],
            "game_over": bool(state["game_over"]),
            "answer_limit": ANSWER_LIMIT,
            "you": viewer_id,
            "your_number": rnd.get("numbers", {}).get(viewer_id),
            "your_answer": rnd.get("answers", {}).get(viewer_id),
            "players": players,
            "legal_actions": TopTenGame.get_legal_actions(state, viewer_id),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        """Seat-filler bot: random topic, a stock answer, a random order."""
        legal = TopTenGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        rnd = state["current_round"]
        rng = _rng(state, f"bot:{bot_id}:{state['step']}")
        step = state["step"]
        if "pick_topic" in legal:
            card = rng.choice([card_by_id(card_id) for card_id in state["cards"] if card_id not in state["used_cards"]])
            topic = rng.choice(card["topics"])
            return {"type": "pick_topic", "step": step, "card_id": card["id"], "topic_id": topic["id"], "delay_ms": 700}
        if "submit_answer" in legal:
            language = state["config"].get("language", "zh")
            used = set(rnd["answers"].values())
            pool = [entry for entry in BOT_ANSWERS if entry[language] not in used] or BOT_ANSWERS
            return {"type": "submit_answer", "step": step, "answer": rng.choice(pool)[language], "delay_ms": 700}
        if "submit_order" in legal:
            # legal[0] is preview_order here, but only a locked order reveals the cards.
            order = list(rnd["targets"])
            rng.shuffle(order)
            return {"type": "submit_order", "step": step, "order": order, "delay_ms": 900}
        return {"type": legal[0], "step": step, "delay_ms": 500}

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
