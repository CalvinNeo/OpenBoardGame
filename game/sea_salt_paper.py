import copy
import itertools
import json
import random
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/sea_salt_paper/catalog.json").read_text())
CARDS = {card["id"]: card for card in CATALOG["cards"]}
COLLECTIONS = {"shell": [0, 0, 2, 4, 6, 8, 10], "octopus": [0, 0, 3, 6, 9, 12],
               "penguin": [0, 1, 3, 5], "sailor": [0, 0, 5]}
MULTIPLIERS = {"lighthouse": ("boat", 1), "shoal": ("fish", 1), "colony": ("penguin", 2), "captain": ("sailor", 3)}
CONFIG_SCHEMA = {"type": "object", "properties": {"seed": {"type": "integer"}}, "additionalProperties": False}
ACTION_SCHEMA = {"type": "object", "properties": {
    "type": {"enum": ["draw", "take", "keep", "duo", "recover", "steal", "end_turn", "stop", "last_chance", "next_round", "confirm_end"]},
    "step": {"type": "integer"}, "card": {"type": "integer"},
    "pile": {"type": "integer", "minimum": 0, "maximum": 1}, "target": {"type": "string"},
    "cards": {"type": "array", "items": {"type": "integer"}, "minItems": 2, "maxItems": 2, "uniqueItems": True}},
    "required": ["type", "step"], "additionalProperties": False}


def score_cards(hand: List[int], played: List[List[int]]) -> Dict:
    all_cards = hand + [card for pair in played for card in pair]
    kinds = Counter(CARDS[card]["kind"] for card in all_cards)
    colors = Counter(CARDS[card]["color"] for card in all_cards)
    remaining = Counter(CARDS[card]["kind"] for card in hand)
    pairs = len(played) + sum(remaining[kind] // 2 for kind in ("crab", "boat", "fish"))
    pairs += min(remaining["swimmer"], remaining["shark"])
    collection = {kind: table[min(kinds[kind], len(table) - 1)] for kind, table in COLLECTIONS.items()}
    multipliers = {kind: kinds[target] * value if kinds[kind] else 0 for kind, (target, value) in MULTIPLIERS.items()}
    mermaids = sum(sorted(colors.values(), reverse=True)[:kinds["mermaid"]])
    return {"pairs": pairs, "collections": collection, "multipliers": multipliers, "mermaids": mermaids,
            "total": pairs + sum(collection.values()) + sum(multipliers.values()) + mermaids,
            "color_bonus": max(colors.values(), default=0), "four_mermaids": kinds["mermaid"] == 4}


def _generator(state: Dict) -> random.Random:
    generator = random.Random()
    saved = state["random_state"]
    generator.setstate((saved[0], tuple(saved[1]), saved[2]))
    return generator


def _start_round(state: Dict) -> None:
    generator = _generator(state)
    deck = list(CARDS)
    generator.shuffle(deck)
    state.update(deck=deck, piles=[[deck.pop()], [deck.pop()]], stage="draw", offered=[], ready=[],
                 caller=None, last_turns=[], revealed=[], summary=None, active_player=state["starter"])
    for player in state["players"].values():
        player.update(hand=[], played=[])
    state["random_state"] = generator.getstate()


def _settle(state: Dict, reason: str, instant: Optional[str] = None) -> None:
    scores = {player_id: score_cards(player["hand"], player["played"]) for player_id, player in state["players"].items()}
    caller = state["caller"]
    success = bool(caller and all(scores[caller]["total"] >= value["total"] for value in scores.values()))
    rows = []
    for player_id, player in state["players"].items():
        value = scores[player_id]
        awarded = value["total"]
        if reason == "empty_deck":
            awarded = 0
        elif caller:
            awarded = value["total"] + value["color_bonus"] if player_id == caller and success else value["color_bonus"] if success or player_id == caller else value["total"]
        player["score"] += awarded
        rows.append({"player_id": player_id, "breakdown": value, "awarded": awarded, "total": player["score"]})
    state["summary"] = {"reason": reason, "caller": caller, "success": success, "rows": rows}
    state["history"].append(copy.deepcopy(state["summary"]))
    state["winners"] = [instant] if instant else []
    if not instant and max(player["score"] for player in state["players"].values()) >= state["target"]:
        best = max((row["total"], row["awarded"]) for row in rows)
        state["winners"] = [row["player_id"] for row in rows if (row["total"], row["awarded"]) == best]
    state.update(stage="final_review" if state["winners"] else "round_over", ready=[])


def _mermaids(state: Dict) -> bool:
    for player_id, player in state["players"].items():
        if score_cards(player["hand"], player["played"])["four_mermaids"]:
            _settle(state, "four_mermaids", player_id)
            return True
    return False


def _end_turn(state: Dict) -> None:
    actor = state["active_player"]
    if state["caller"]:
        if actor != state["caller"] and actor not in state["revealed"]:
            state["revealed"].append(actor)
        if not state["last_turns"]:
            _settle(state, "last_chance")
            return
        state["active_player"] = state["last_turns"].pop(0)
    elif not state["deck"]:
        _settle(state, "empty_deck")
        return
    else:
        order = state["turn_order"]
        state["active_player"] = order[(order.index(actor) + 1) % len(order)]
    state["stage"] = "draw"


def _pairs(hand: List[int]) -> List[List[int]]:
    return [list(pair) for pair in itertools.combinations(hand, 2)
            if CARDS[pair[0]]["kind"] == CARDS[pair[1]]["kind"] in ("crab", "boat", "fish")
            or {CARDS[card]["kind"] for card in pair} == {"shark", "swimmer"}]


class SeaSaltPaperGame:
    game_id = "sea_salt_paper"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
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
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 4:
            raise ValueError("Sea Salt & Paper needs 2–4 players and a valid configuration")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        state = {"game_id": "sea_salt_paper", "config": copy.deepcopy(config), "player_meta": copy.deepcopy(players),
                 "players": {player["player_id"]: {"score": 0} for player in players},
                 "turn_order": [player["player_id"] for player in players], "starter": players[0]["player_id"],
                 "round": 1, "step": 0, "target": {2: 40, 3: 35, 4: 30}[len(players)],
                 "random_state": generator.getstate(), "winners": [], "game_over": False, "history": []}
        _start_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["stage"] in ("round_over", "final_review"):
            return [] if player_id in state["ready"] else ["next_round" if state["stage"] == "round_over" else "confirm_end"]
        if player_id != state["active_player"]:
            return []
        stage = state["stage"]
        if stage == "draw":
            return (["draw"] if state["deck"] else []) + (["take"] if any(state["piles"]) else [])
        if stage in ("keep", "recover", "steal"):
            return [stage]
        if stage == "play":
            player = state["players"][player_id]
            return ["end_turn"] + (["duo"] if _pairs(player["hand"]) else []) + (["stop", "last_chance"] if not state["caller"] and score_cards(player["hand"], player["played"])["total"] >= 7 else [])
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in SeaSaltPaperGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        allowed = {"type", "step"} | {"take": {"pile"}, "keep": {"card", "pile"}, "duo": {"cards"}, "recover": {"card", "pile"}, "steal": {"target"}}.get(kind, set())
        if set(action) - allowed:
            return [], "Unexpected action fields"
        player = state["players"][player_id]
        pile, card = action.get("pile"), action.get("card")
        if kind in ("take", "keep", "recover") and pile not in (0, 1):
            return [], "Choose a discard pile"
        if kind == "take" and not state["piles"][pile]:
            return [], "This pile is empty"
        if kind == "keep" and (card not in state["offered"] or any(not entries for entries in state["piles"]) and state["piles"][pile]):
            return [], "Choose an offered card and discard into an empty pile first"
        if kind == "recover" and card not in state["piles"][pile]:
            return [], "Choose a card from this pile"
        if kind == "steal" and (action.get("target") == player_id or action.get("target") not in state["players"] or not state["players"][action["target"]]["hand"]):
            return [], "Choose an opponent with cards"
        if kind == "duo" and sorted(action.get("cards", [])) not in [sorted(pair) for pair in _pairs(player["hand"])]:
            return [], "Choose a valid pair from your hand"
        if kind == "draw":
            state["offered"] = [state["deck"].pop() for unused in range(min(2, len(state["deck"])))]
            if len(state["offered"]) == 1:
                player["hand"].extend(state["offered"])
                state.update(offered=[], stage="play")
            else:
                state["stage"] = "keep"
        elif kind == "take":
            player["hand"].append(state["piles"][pile].pop())
            state["stage"] = "play"
        elif kind == "keep":
            player["hand"].append(card)
            state["piles"][pile].extend(entry for entry in state["offered"] if entry != card)
            state.update(offered=[], stage="play")
        elif kind == "duo":
            pair = list(action["cards"])
            player["hand"] = [entry for entry in player["hand"] if entry not in pair]
            player["played"].append(pair)
            family = CARDS[pair[0]]["kind"]
            if family == "fish":
                if state["deck"]:
                    player["hand"].append(state["deck"].pop())
            elif family == "boat":
                state["stage"] = "draw"
                if not state["deck"] and not any(state["piles"]):
                    state["stage"] = "play"
            elif family == "crab":
                if any(state["piles"]):
                    state["stage"] = "recover"
            elif any(member["hand"] for target_id, member in state["players"].items() if target_id != player_id):
                state["stage"] = "steal"
        elif kind == "recover":
            player["hand"].append(card)
            state["piles"][pile].remove(card)
            state["stage"] = "play"
        elif kind == "steal":
            target = state["players"][action["target"]]
            generator = _generator(state)
            stolen = generator.choice(target["hand"])
            target["hand"].remove(stolen)
            player["hand"].append(stolen)
            state["random_state"] = generator.getstate()
            state["stage"] = "play"
        elif kind == "end_turn":
            _end_turn(state)
        elif kind == "stop":
            _settle(state, "stop")
        elif kind == "last_chance":
            state["caller"] = player_id
            state["revealed"] = [player_id]
            order = state["turn_order"]
            index = order.index(player_id)
            state["last_turns"] = order[index + 1:] + order[:index]
            _end_turn(state)
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                if kind == "confirm_end":
                    state.update(stage="game_over", game_over=True)
                else:
                    state["round"] += 1
                    order = state["turn_order"]
                    state["starter"] = order[(order.index(state["starter"]) + 1) % len(order)]
                    _start_round(state)
        if state["stage"] not in ("round_over", "final_review", "game_over"):
            _mermaids(state)
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        view = {key: copy.deepcopy(state[key]) for key in ("game_id", "stage", "step", "round", "target", "active_player", "ready", "caller", "summary", "history", "winners", "game_over")}
        review = state["stage"] in ("round_over", "final_review", "game_over")
        view.update(you=viewer_id, legal_actions=SeaSaltPaperGame.get_legal_actions(state, viewer_id), deck_count=len(state["deck"]), players=[])
        view["piles"] = [[copy.deepcopy(CARDS[card]) for card in pile] for pile in state["piles"]]
        view["offered"] = [copy.deepcopy(CARDS[card]) for card in state["offered"]] if viewer_id == state["active_player"] else []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            visible = player_id == viewer_id or review or player_id in state["revealed"]
            view["players"].append({**meta, "score": player["score"], "hand_count": len(player["hand"]),
                "hand": [copy.deepcopy(CARDS[card]) for card in player["hand"]] if visible else [],
                "played": [[copy.deepcopy(CARDS[card]) for card in pair] for pair in player["played"]],
                "breakdown": score_cards(player["hand"], player["played"]) if visible else None,
                "ready": player_id in state["ready"]})
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = SeaSaltPaperGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        player = state["players"][bot_id]
        def value(card: int) -> float:
            before = score_cards(player["hand"], player["played"])["total"]
            trial = score_cards(player["hand"] + [card], player["played"])["total"]
            kinds = Counter(CARDS[entry]["kind"] for entry in player["hand"])
            return trial - before + kinds[CARDS[card]["kind"]] * .35 + (1 if CARDS[card]["kind"] in ("boat", "fish", "crab") else 0)
        kind = legal[0]
        action = {"type": kind, "step": state["step"]}
        if "draw" in legal or "take" in legal:
            choices = [(value(pile[-1]), index) for index, pile in enumerate(state["piles"]) if pile]
            if choices and (max(choices)[0] >= 1.5 or "draw" not in legal):
                action.update(type="take", pile=max(choices)[1])
        elif kind == "keep":
            action.update(card=max(state["offered"], key=value), pile=next((index for index, pile in enumerate(state["piles"]) if not pile), 0))
        elif kind == "recover":
            choices = [(value(card), index, card) for index, pile in enumerate(state["piles"]) for card in pile]
            unused, pile, card = max(choices)
            action.update(pile=pile, card=card)
        elif kind == "steal":
            action["target"] = max((player_id for player_id in state["players"] if player_id != bot_id and state["players"][player_id]["hand"]), key=lambda player_id: len(state["players"][player_id]["hand"]))
        elif kind == "end_turn":
            if "duo" in legal:
                pairs = _pairs(player["hand"])
                priorities = {"boat": 4, "fish": 3, "crab": 2, "shark": 1, "swimmer": 1}
                action.update(type="duo", cards=max(pairs, key=lambda pair: priorities[CARDS[pair[0]]["kind"]]))
            elif "stop" in legal:
                own = score_cards(player["hand"], player["played"])["total"]
                estimate = max(len(member["played"]) + len(member["hand"]) * .8 for player_id, member in state["players"].items() if player_id != bot_id)
                action["type"] = "last_chance" if own >= estimate + 3 else "stop" if own >= estimate or len(state["deck"]) < 8 else "end_turn"
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
