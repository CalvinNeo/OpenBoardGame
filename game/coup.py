import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/coup/catalog.json").read_text())
ROLES = [role["id"] for role in CATALOG["roles"]]
CARDS = {index + 1: role for index, role in enumerate(ROLES * 3)}
CLAIMS = {"tax": "duke", "steal": "captain", "exchange": "ambassador", "assassinate": "assassin"}
BLOCKS = {"aid": ["duke"], "steal": ["captain", "ambassador"], "assassinate": ["contessa"]}
CONFIG_SCHEMA = {"type": "object", "properties": {"seed": {"type": "integer"}}, "additionalProperties": False}
ACTION_SCHEMA = {"type": "object", "properties": {
    "type": {"enum": ["income", "aid", "tax", "steal", "exchange", "assassinate", "coup", "accept", "challenge", "block", "lose", "keep", "confirm_end"]},
    "step": {"type": "integer"}, "target": {"type": "string"}, "role": {"enum": ROLES},
    "card": {"type": "integer"}, "cards": {"type": "array", "items": {"type": "integer"}, "uniqueItems": True}},
    "required": ["type", "step"], "additionalProperties": False}


def _alive(state: Dict) -> List[str]:
    return [player_id for player_id in state["turn_order"] if state["players"][player_id]["hand"]]


def _others(state: Dict, actor: str) -> List[str]:
    order = state["turn_order"]
    index = order.index(actor)
    return [player_id for player_id in order[index + 1:] + order[:index] if state["players"][player_id]["hand"]]


def _finish(state: Dict) -> None:
    state["pending"] = None
    state["exchange"] = []
    alive = _alive(state)
    if len(alive) == 1:
        state.update(stage="final_review", winners=alive, ready=[])
    else:
        state["active_player"] = _others(state, state["active_player"])[0]
        state["stage"] = "turn"
        state["turn"] += 1


def _lose(state: Dict, player_id: str, continuation: str) -> None:
    if not state["players"][player_id]["hand"]:
        _resume(state, continuation)
        return
    state.update(stage="lose", loss_player=player_id, continuation=continuation)


def _block_window(state: Dict) -> None:
    pending = state["pending"]
    actor = pending["actor"]
    if pending["kind"] == "aid":
        responders = _others(state, actor)
    elif pending["kind"] in BLOCKS and state["players"][pending["target"]]["hand"]:
        responders = [pending["target"]]
    else:
        responders = []
    pending["responders"] = responders
    if responders:
        state["stage"] = "block_window"
    else:
        _execute(state)


def _resume(state: Dict, continuation: str) -> None:
    if len(_alive(state)) == 1:
        _finish(state)
    elif continuation == "block":
        _block_window(state)
    elif continuation == "execute":
        _execute(state)
    else:
        _finish(state)


def _execute(state: Dict) -> None:
    pending = state["pending"]
    actor, kind = pending["actor"], pending["kind"]
    player = state["players"][actor]
    if kind in ("income", "aid", "tax"):
        player["coins"] += {"income": 1, "aid": 2, "tax": 3}[kind]
    elif kind == "steal":
        target = state["players"][pending["target"]]
        amount = min(2, target["coins"]) if target["hand"] else 0
        target["coins"] -= amount
        player["coins"] += amount
        state["history"].append(f'{state["names"][actor]} steals {amount} coins.')
    elif kind in ("coup", "assassinate"):
        _lose(state, pending["target"], "finish")
        return
    elif kind == "exchange":
        state["exchange"] = player["hand"] + [state["deck"].pop() for unused in range(2)]
        state["stage"] = "exchange"
        return
    _finish(state)


def _challenge(state: Dict, challenger: str, blocking: bool) -> None:
    pending = state["pending"]
    claimant = pending["blocker"] if blocking else pending["actor"]
    role = pending["block_role"] if blocking else CLAIMS[pending["kind"]]
    proof = next((card for card in state["players"][claimant]["hand"] if CARDS[card] == role), None)
    state["history"].append(f'{state["names"][challenger]} challenges {state["names"][claimant]}: {role}.')
    if proof is None:
        state["history"].append("The claim was false.")
        _lose(state, claimant, "execute" if blocking else "finish")
    else:
        player = state["players"][claimant]
        player["hand"].remove(proof)
        state["deck"].append(proof)
        generator = random.Random()
        saved = state["random_state"]
        generator.setstate((saved[0], tuple(saved[1]), saved[2]))
        generator.shuffle(state["deck"])
        state["random_state"] = generator.getstate()
        player["hand"].append(state["deck"].pop())
        state["history"].append(f'The {role} was proved, returned and replaced secretly.')
        _lose(state, challenger, "finish" if blocking else "block")


class CoupGame:
    game_id = "coup"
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
    max_players = 6

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 6:
            raise ValueError("Coup needs 2–6 players and a valid configuration")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        deck = list(CARDS)
        generator.shuffle(deck)
        members = {}
        for index, player in enumerate(players):
            members[player["player_id"]] = {"hand": [deck.pop(), deck.pop()], "revealed": [],
                "coins": 1 if len(players) == 2 and index == 0 else 2}
        return {"game_id": "coup", "config": copy.deepcopy(config), "players": members,
                "player_meta": copy.deepcopy(players), "names": {player["player_id"]: player["name"] for player in players},
                "turn_order": [player["player_id"] for player in players], "active_player": players[0]["player_id"],
                "deck": deck, "random_state": generator.getstate(), "stage": "turn", "turn": 1, "step": 0,
                "pending": None, "exchange": [], "ready": [], "winners": [], "history": [], "game_over": False}

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["stage"] == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if state["stage"] == "lose":
            return ["lose"] if player_id == state["loss_player"] else []
        if not state["players"][player_id]["hand"]:
            return []
        if state["stage"] == "turn" and player_id == state["active_player"]:
            coins = state["players"][player_id]["coins"]
            if coins >= 10:
                return ["coup"]
            return ["income", "aid", "tax", "steal", "exchange"] + (["assassinate"] if coins >= 3 else []) + (["coup"] if coins >= 7 else [])
        if state["stage"] == "exchange" and player_id == state["active_player"]:
            return ["keep"]
        if state["stage"] in ("challenge_action", "challenge_block", "block_window"):
            if state["pending"]["responders"] and state["pending"]["responders"][0] == player_id:
                return ["accept", "block"] if state["stage"] == "block_window" else ["accept", "challenge"]
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in CoupGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        player = state["players"][player_id]
        allowed_fields = {"type", "step"} | ({"target"} if kind in ("steal", "assassinate", "coup") else {"role"} if kind == "block" else {"card"} if kind == "lose" else {"cards"} if kind == "keep" else set())
        if set(action) - allowed_fields:
            return [], "Unexpected action fields"
        if kind in ("steal", "assassinate", "coup") and action.get("target") not in _others(state, player_id):
            return [], "Choose a living opponent"
        if kind == "block" and action.get("role") not in BLOCKS[state["pending"]["kind"]]:
            return [], "Choose a valid blocking role"
        if kind == "lose" and action.get("card") not in player["hand"]:
            return [], "Choose your own influence"
        if kind == "keep" and (len(action.get("cards", [])) != len(player["hand"]) or any(card not in state["exchange"] for card in action["cards"])):
            return [], "Keep exactly your remaining influence count"
        if state["stage"] == "turn":
            cost = {"assassinate": 3, "coup": 7}.get(kind, 0)
            player["coins"] -= cost
            state["pending"] = {"actor": player_id, "kind": kind, "target": action.get("target"), "responders": _others(state, player_id)}
            target_name = f' → {state["names"][action["target"]]}' if action.get("target") else ""
            state["history"].append(f'{state["names"][player_id]}: {kind}{target_name}.')
            if kind in CLAIMS:
                state["stage"] = "challenge_action"
            elif kind == "aid":
                _block_window(state)
            else:
                _execute(state)
        elif kind == "accept":
            state["pending"]["responders"].pop(0)
            if not state["pending"]["responders"]:
                if state["stage"] == "challenge_action":
                    _block_window(state)
                elif state["stage"] == "challenge_block":
                    _finish(state)
                else:
                    _execute(state)
        elif kind == "challenge":
            _challenge(state, player_id, state["stage"] == "challenge_block")
        elif kind == "block":
            state["pending"].update(blocker=player_id, block_role=action["role"], responders=_others(state, player_id))
            state["stage"] = "challenge_block"
            state["history"].append(f'{state["names"][player_id]} blocks as {action["role"]}.')
        elif kind == "lose":
            card = action["card"]
            player["hand"].remove(card)
            player["revealed"].append(card)
            state["history"].append(f'{state["names"][player_id]} loses {CARDS[card]}.')
            _resume(state, state["continuation"])
        elif kind == "keep":
            state["deck"].extend(card for card in state["exchange"] if card not in action["cards"])
            generator = random.Random()
            saved = state["random_state"]
            generator.setstate((saved[0], tuple(saved[1]), saved[2]))
            generator.shuffle(state["deck"])
            state["random_state"] = generator.getstate()
            player["hand"] = list(action["cards"])
            _finish(state)
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                state.update(stage="game_over", game_over=True)
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        view = {key: copy.deepcopy(state[key]) for key in ("game_id", "stage", "turn", "step", "active_player", "ready", "winners", "history", "game_over", "pending")}
        def card_view(card: int) -> Dict:
            return {"id": card, "role": CARDS[card]}
        view.update(you=viewer_id, legal_actions=CoupGame.get_legal_actions(state, viewer_id),
                    roles=copy.deepcopy(CATALOG["roles"]), deck_count=len(state["deck"]), players=[])
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            view["players"].append({**meta, "coins": player["coins"], "influence": len(player["hand"]),
                "hand": [card_view(card) for card in player["hand"]] if player_id == viewer_id or state["stage"] in ("final_review", "game_over") else [],
                "revealed": [card_view(card) for card in player["revealed"]], "ready": player_id in state["ready"]})
        view["exchange"] = [card_view(card) for card in state["exchange"]] if state["stage"] == "exchange" and viewer_id == state["active_player"] else []
        view["decision_player"] = state.get("loss_player") if state["stage"] == "lose" else state["pending"]["responders"][0] if state["stage"] in ("challenge_action", "challenge_block", "block_window") else state["active_player"]
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = CoupGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        player = state["players"][bot_id]
        roles = [CARDS[card] for card in player["hand"]]
        kind = legal[0]
        target = None
        if state["stage"] == "turn":
            enemies = _others(state, bot_id)
            target = max(enemies, key=lambda enemy: (state["players"][enemy]["coins"], -len(state["players"][enemy]["hand"])))
            kind = "coup" if "coup" in legal else "assassinate" if "assassin" in roles and "assassinate" in legal else "tax" if "duke" in roles else "steal" if "captain" in roles and state["players"][target]["coins"] else "exchange" if "ambassador" in roles and "contessa" in roles else "income"
        elif "block" in legal:
            role = next((role for role in BLOCKS[state["pending"]["kind"]] if role in roles), None)
            if role:
                return {"type": "block", "role": role, "step": state["step"]}
        elif "challenge" in legal:
            pending = state["pending"]
            role = pending["block_role"] if state["stage"] == "challenge_block" else CLAIMS[pending["kind"]]
            known = roles + [CARDS[card] for member in state["players"].values() for card in member["revealed"]]
            if known.count(role) == 3:
                kind = "challenge"
        action = {"type": kind, "step": state["step"]}
        if kind in ("steal", "assassinate", "coup"):
            action["target"] = target
        if kind == "lose":
            priorities = {"duke": 5, "assassin": 4, "captain": 3, "contessa": 2, "ambassador": 1}
            action["card"] = min(player["hand"], key=lambda card: priorities[CARDS[card]] - roles.count(CARDS[card]) * 2)
        if kind == "keep":
            priorities = {"duke": 5, "assassin": 4, "captain": 3, "contessa": 2, "ambassador": 1}
            action["cards"] = sorted(state["exchange"], key=lambda card: priorities[CARDS[card]], reverse=True)[:len(player["hand"])]
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
