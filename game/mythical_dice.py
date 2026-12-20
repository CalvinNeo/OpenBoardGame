"""Mythical Dice (神骰鬼脸): trick-taking played with dice.

Rules follow the official IELLO English rulebook (Mythical Dice, Manfred Reindl,
2024 edition; first published by Schmidt Spiele as Skull King: Das Würfelspiel).
"""

import copy
import json
import random
import secrets
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from game.server_hooks import GameServerHooks


ASSET_PATH = Path(__file__).resolve().parent / "assets" / "mythical_dice" / "dice.json"
DEFAULT_CONFIG = {"variant": "standard"}
CONFIG_SCHEMA = {
    "type": "object",
    "properties": {
        "variant": {"enum": ["standard", "simple"], "default": "standard"},
        "seed": {"oneOf": [{"type": "integer"}, {"type": "string", "minLength": 1, "maxLength": 80}]},
    },
    "additionalProperties": False,
}
_CONTEXT = {
    "game_token": {"type": "string"},
    "round_number": {"type": "integer", "minimum": 1},
    "trick_number": {"type": "integer", "minimum": 1},
}
ACTION_SCHEMA = {"oneOf": [
    {"type": "object", "properties": {**_CONTEXT, "type": {"const": kind}, **fields},
     "required": ["type", *_CONTEXT, *required], "additionalProperties": False}
    for kind, fields, required in [
        ("bid", {"bid": {"type": "integer", "minimum": 0, "maximum": 8}}, ["bid"]),
        ("roll", {"die_id": {"type": "string"}}, ["die_id"]),
        ("next_trick", {}, []), ("next_round", {}, []), ("confirm_results", {}, []),
    ]
]}

FLAG = "flag"
SYMBOL_FACES = frozenset(("minotaur", "griffin", "mermaid"))


def _load_spec() -> Dict:
    return json.loads(ASSET_PATH.read_text(encoding="utf-8"))


_SPEC = _load_spec()
DICE_CATALOG: List[Dict] = [dict(spec) for spec in _SPEC["dice"]]
SPECIAL_KINDS: Tuple[str, ...] = tuple(spec["kind"] for spec in DICE_CATALOG if spec.get("special"))
NUMBER_KINDS: Tuple[str, ...] = tuple(spec["kind"] for spec in DICE_CATALOG if not spec.get("special"))
KIND_ORDER = {kind: index for index, kind in enumerate(SPECIAL_KINDS + NUMBER_KINDS)}
DIE_COLORS = {spec["kind"]: spec["color"] for spec in DICE_CATALOG}
ROUNDS_BY_PLAYERS = {3: 8, 4: 8, 5: 7, 6: 6}


def build_dice() -> List[Dict]:
    """All 36 dice of the bag, each with its own id and its six faces."""
    dice = []
    for spec in DICE_CATALOG:
        for index in range(1, spec["count"] + 1):
            dice.append({"id": f"{spec['kind']}_{index}", "kind": spec["kind"],
                         "color": spec["color"], "faces": list(spec["faces"])})
    return dice


def total_rounds_for(player_count: int) -> int:
    return ROUNDS_BY_PLAYERS[player_count]


def face_value(face) -> int:
    """Numeric value of a face; symbols and the white flag count as zero here."""
    return face if type(face) is int else 0


def is_symbol(face) -> bool:
    return isinstance(face, str) and face in SYMBOL_FACES


def lead_kind(trick: List[Dict]) -> Optional[str]:
    """Colour that must be followed: the first number die rolled in this trick.

    A special die never imposes a colour. When a special die is led, the first
    number die rolled by a later player sets the colour for everyone after it.
    """
    for play in trick:
        kind = play["die"]["kind"]
        if kind in NUMBER_KINDS:
            return kind
    return None


def resolve_trick(trick: List[Dict]) -> Dict:
    """Decide who wins a completed trick and which bonus points it carries."""
    if not trick:
        raise ValueError("cannot resolve an empty trick")
    symbols = {play["face"] for play in trick if is_symbol(play["face"])}
    if symbols:
        if len(symbols) == 3:
            winner_face, reason = "mermaid", "all_three_symbols"
        elif "minotaur" in symbols and "griffin" in symbols:
            winner_face, reason = "minotaur", "minotaur_beats_griffin"
        elif "griffin" in symbols and "mermaid" in symbols:
            winner_face, reason = "griffin", "griffin_beats_mermaid"
        elif "mermaid" in symbols and "minotaur" in symbols:
            winner_face, reason = "mermaid", "mermaid_beats_minotaur"
        else:
            winner_face, reason = next(iter(symbols)), "only_symbol"
        # Identical symbols: the last one rolled wins.
        index = max(i for i, play in enumerate(trick) if play["face"] == winner_face)
    else:
        best = max(face_value(play["face"]) for play in trick)
        if best == 0:
            index, reason = 0, "all_flags"
        else:
            index = max(i for i, play in enumerate(trick) if face_value(play["face"]) == best)
            reason = "highest_number"
    winner = trick[index]
    bonuses = []
    if winner["face"] == "minotaur":
        for i, play in enumerate(trick):
            if i != index and play["face"] == "griffin":
                bonuses.append({"kind": "griffin_defeated", "points": 30,
                                "die_id": play["die"]["id"], "player_id": play["player_id"]})
    elif winner["face"] == "mermaid":
        for i, play in enumerate(trick):
            if i != index and play["face"] == "minotaur":
                bonuses.append({"kind": "minotaur_defeated", "points": 50,
                                "die_id": play["die"]["id"], "player_id": play["player_id"]})
    return {"winner_id": winner["player_id"], "winning_index": index,
            "winning_die_id": winner["die"]["id"], "winning_face": winner["face"],
            "reason": reason, "bonus": sum(item["points"] for item in bonuses), "bonuses": bonuses}


def score_round(bid: int, won: int, round_number: int, bonus: int, variant: str = "standard") -> Dict:
    """Points for one player at the end of a round.

    Standard rules: an exact positive bid pays 20 per trick won, a missed
    positive bid loses 10 per trick of difference, and a zero bid pays or costs
    10 per round played. Bonus points are paid only on an exact bid.
    Simplified variant: a missed bid never loses points and no bonus is paid.
    """
    exact = bid == won
    if bid == 0:
        base = round_number * 10 if exact else -round_number * 10
    else:
        base = 20 * bid if exact else -10 * abs(bid - won)
    earned = bonus if exact and variant != "simple" else 0
    if variant == "simple" and base < 0:
        base = 0
    return {"bid": bid, "won": won, "exact": exact, "base": base,
            "bonus_available": bonus, "bonus": earned, "round_score": base + earned}


def _config(config: Optional[Dict]) -> Dict:
    config = {} if config is None else config
    if not isinstance(config, dict) or set(config) - {"variant", "seed"}:
        raise ValueError("invalid Mythical Dice configuration")
    if config.get("variant", "standard") not in ("standard", "simple"):
        raise ValueError("variant must be standard or simple")
    if "seed" in config and not (type(config["seed"]) is int or
                                (isinstance(config["seed"], str) and 1 <= len(config["seed"]) <= 80)):
        raise ValueError("invalid seed")
    return {**DEFAULT_CONFIG, **config}


def _sort_hand(dice: List[Dict]) -> List[Dict]:
    return sorted(dice, key=lambda die: (KIND_ORDER[die["kind"]], die["id"]))


def _start_round(state: Dict) -> None:
    bag = build_dice()
    random.Random(f"{state['base_seed']}:round:{state['round_number']}").shuffle(bag)
    count = state["round_number"]
    for pid in state["turn_order"]:
        hand = [bag.pop() for _ in range(count)]
        state["players"][pid].update(hand=_sort_hand(hand), bid=None, won=0, bonus=0,
                                    captured=[], round_score=None)
    state.update(
        dice_per_player=count, bag=bag, phase="bidding", current_turn=None,
        trick_number=1, trick_order=[], trick=[], trick_result=None, trick_history=[],
        ready=[], round_summary=None, last_trick_winner=None, roll_count=0,
    )


def _begin_trick(state: Dict, leader: str) -> None:
    order = state["turn_order"]
    index = order.index(leader)
    state.update(phase="playing", trick_order=order[index:] + order[:index],
                 current_turn=leader, trick=[], trick_result=None, ready=[])


def _finish_round(state: Dict) -> None:
    rows = []
    for pid in state["turn_order"]:
        player = state["players"][pid]
        row = score_round(player["bid"], player["won"], state["round_number"],
                          player["bonus"], state["config"]["variant"])
        player["round_score"] = row["round_score"]
        player["total_score"] += row["round_score"]
        rows.append({"player_id": pid, **row, "total_score": player["total_score"]})
    state["round_summary"] = {"round_number": state["round_number"],
                              "dice_per_player": state["dice_per_player"], "players": rows}
    state["score_history"].append(copy.deepcopy(state["round_summary"]))
    final_round = state["round_number"] == state["total_rounds"]
    state["phase"] = "final_review" if final_round else "round_review"
    if final_round:
        high = max(player["total_score"] for player in state["players"].values())
        state["winner_ids"] = [pid for pid in state["turn_order"]
                               if state["players"][pid]["total_score"] == high]


def _finish_trick(state: Dict) -> None:
    result = resolve_trick(state["trick"])
    result.update(trick_number=state["trick_number"], plays=copy.deepcopy(state["trick"]),
                  lead_kind=lead_kind(state["trick"]))
    state["trick_result"] = result
    state["trick_history"].append(copy.deepcopy(result))
    winner = result["winner_id"]
    player = state["players"][winner]
    player["won"] += 1
    player["bonus"] += result["bonus"]
    player["captured"].append([{"kind": play["die"]["kind"], "color": play["die"]["color"],
                                "face": play["face"], "player_id": play["player_id"]}
                               for play in state["trick"]])
    state.update(current_turn=None, ready=[], phase="trick_review", last_trick_winner=winner)
    if state["trick_number"] == state["dice_per_player"]:
        _finish_round(state)


def legal_die_ids(state: Dict, player_id: str) -> List[str]:
    """Dice this player may roll now.

    The leader may roll anything. Later players must follow the led colour when
    they hold it, but a special die may always be rolled instead.
    """
    if state["phase"] != "playing" or state["current_turn"] != player_id or player_id not in state["players"]:
        return []
    hand = state["players"][player_id]["hand"]
    lead = lead_kind(state["trick"])
    if lead and any(die["kind"] == lead for die in hand):
        return [die["id"] for die in hand if die["kind"] == lead or die["kind"] in SPECIAL_KINDS]
    return [die["id"] for die in hand]


def _roll_face(state: Dict, player_id: str, die: Dict):
    seed = (f"{state['base_seed']}:roll:{state['round_number']}:{state['trick_number']}:"
            f"{player_id}:{die['id']}:{state.get('roll_count', 0)}")
    state["roll_count"] = state.get("roll_count", 0) + 1
    return random.Random(seed).choice(die["faces"])


class MythicalDiceGame:
    game_id = "mythical_dice"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Mythical Dice game is still active. Reconnect to the existing room.",
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
    )
    min_players = 3
    max_players = 6

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not 3 <= len(players) <= 6:
            raise ValueError("Mythical Dice requires 3 to 6 players")
        meta = {player["player_id"]: dict(player) for player in players}
        if len(meta) != len(players):
            raise ValueError("invalid or duplicate player IDs")
        order = sorted(meta, key=lambda pid: (meta[pid].get("seat", 0), pid))
        cfg = _config(config)
        seed = cfg.get("seed", secrets.token_hex(16))
        state = {
            "version": 1, "config": cfg, "base_seed": seed, "game_token": secrets.token_hex(16),
            "player_meta": meta, "turn_order": order,
            "players": {pid: {"total_score": 0} for pid in order},
            "round_number": 1, "total_rounds": total_rounds_for(len(order)),
            "round_start": random.Random(f"{seed}:start").choice(order),
            "score_history": [], "winner_ids": [], "game_over": False, "revision": 0,
        }
        _start_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        if state["phase"] == "bidding":
            return ["bid"] if state["players"][player_id]["bid"] is None else []
        if state["phase"] in ("trick_review", "round_review"):
            if player_id in state["ready"]:
                return []
            return ["next_trick" if state["phase"] == "trick_review" else "next_round"]
        if state["phase"] == "final_review":
            return [] if player_id in state["ready"] else ["confirm_results"]
        return ["roll"] if state["current_turn"] == player_id else []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(player_id, str) or player_id not in state["players"]:
            return [], "unknown player"
        if not isinstance(action, dict) or not isinstance(action.get("type"), str):
            return [], "invalid action"
        kind = action["type"]
        required = {"type", *_CONTEXT}
        allowed = required.copy()
        if kind == "bid":
            required.add("bid")
            allowed.add("bid")
        elif kind == "roll":
            required.add("die_id")
            allowed.add("die_id")
        elif kind not in ("next_trick", "next_round", "confirm_results"):
            return [], "unknown action"
        if not required <= set(action) <= allowed:
            return [], "invalid action fields"
        if (action["game_token"] != state["game_token"] or
                any(type(action[key]) is not int or action[key] != state[key]
                    for key in ("round_number", "trick_number"))):
            return [], "stale action; refresh the game state"
        review = {"next_trick": "trick_review", "next_round": "round_review", "confirm_results": "final_review"}
        if kind in review and state["phase"] == review[kind] and player_id in state["ready"]:
            return [], None
        if kind not in MythicalDiceGame.get_legal_actions(state, player_id):
            return [], "action not available"
        player = state["players"][player_id]
        events = []
        if kind == "bid":
            if type(action["bid"]) is not int or not 0 <= action["bid"] <= state["dice_per_player"]:
                return [], "bid must be between zero and the number of dice drawn"
            player["bid"] = action["bid"]
            events.append({"type": "mythical_dice:bid_locked", "payload": {"player_id": player_id}})
            if all(entry["bid"] is not None for entry in state["players"].values()):
                events.append({"type": "mythical_dice:bids_revealed", "payload": {
                    "bids": {pid: entry["bid"] for pid, entry in state["players"].items()}}})
                _begin_trick(state, state["round_start"])
        elif kind == "roll":
            die_id = action["die_id"]
            if not isinstance(die_id, str) or die_id not in legal_die_ids(state, player_id):
                return [], "choose a legal die; number dice must follow the led colour"
            die = next(entry for entry in player["hand"] if entry["id"] == die_id)
            face = _roll_face(state, player_id, die)
            player["hand"].remove(die)
            play = {"player_id": player_id, "die": die, "face": face}
            state["trick"].append(play)
            events.append({"type": "mythical_dice:die_rolled", "payload": copy.deepcopy(play)})
            if len(state["trick"]) == len(state["trick_order"]):
                _finish_trick(state)
                events.append({"type": "mythical_dice:trick_resolved", "payload": copy.deepcopy(state["trick_result"])})
            else:
                state["current_turn"] = state["trick_order"][len(state["trick"])]
        else:
            state["ready"].append(player_id)
            events.append({"type": "mythical_dice:ready", "payload": {"player_id": player_id}})
            if len(state["ready"]) == len(state["turn_order"]):
                if kind == "next_trick":
                    state["trick_number"] += 1
                    _begin_trick(state, state["trick_result"]["winner_id"])
                elif kind == "confirm_results":
                    state.update(game_over=True, phase="game_over")
                else:
                    state["round_start"] = state["last_trick_winner"]
                    state["round_number"] += 1
                    _start_round(state)
        state["revision"] += 1
        return events, None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        players = []
        for pid in state["turn_order"]:
            player, meta = state["players"][pid], state["player_meta"][pid]
            players.append({
                "player_id": pid, "name": meta.get("name", pid), "seat": meta.get("seat", 0),
                "is_bot": bool(meta.get("is_bot")), "hand_count": len(player["hand"]),
                "bid": player["bid"] if state["phase"] != "bidding" or pid == viewer_id else None,
                "bid_locked": player["bid"] is not None,
                "won": player["won"], "bonus": player["bonus"],
                "round_score": player["round_score"], "total_score": player["total_score"],
                "captured": copy.deepcopy(player["captured"]),
            })
        own = state["players"].get(viewer_id)
        bag_counts = {kind: 0 for kind in KIND_ORDER}
        for die in state.get("bag", []):
            bag_counts[die["kind"]] += 1
        return copy.deepcopy({
            "game_id": MythicalDiceGame.game_id, "you": viewer_id,
            "game_token": state["game_token"], "revision": state["revision"],
            "config": {"variant": state["config"]["variant"]},
            **{key: state.get(key) for key in (
                "phase", "round_number", "total_rounds", "dice_per_player", "trick_number",
                "current_turn", "round_start", "trick_order", "trick", "trick_result",
                "trick_history", "round_summary", "score_history", "ready", "winner_ids",
                "game_over", "last_trick_winner",
            )},
            "players": players, "hand": own["hand"] if own else [],
            "lead_kind": lead_kind(state.get("trick", [])),
            "legal_actions": MythicalDiceGame.get_legal_actions(state, viewer_id),
            "legal_die_ids": legal_die_ids(state, viewer_id),
            "dice_catalog": DICE_CATALOG, "bag_counts": bag_counts,
        })

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        from game.mythical_dice_ai import choose_action

        action = choose_action(MythicalDiceGame.get_public_view(state, bot_id))
        return {**action, "delay_ms": 550} if action else None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        return copy.deepcopy(payload)
