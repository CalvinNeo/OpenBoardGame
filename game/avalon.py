"""The Resistance: Avalon - dealing and flow progression for a human table.

The server only deals secret roles, hands out the night information each role is
allowed to know, and advances the table through team proposals, team votes,
quests, the optional Lady of the Lake and the final assassination. It never
produces speech, reasoning or strategy; players talk in person or elsewhere.
"""
import copy
import random
import secrets
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks


GAME_ID = "avalon"

ROLE_INFO = {
    "merlin": {"name": "梅林", "name_en": "Merlin", "icon": "🔮", "team": "good"},
    "percival": {"name": "派西维尔", "name_en": "Percival", "icon": "⚜️", "team": "good"},
    "servant": {"name": "亚瑟的忠诚侍从", "name_en": "Loyal Servant of Arthur", "icon": "⚔️", "team": "good"},
    "assassin": {"name": "刺客", "name_en": "Assassin", "icon": "🔪", "team": "evil"},
    "morgana": {"name": "莫甘娜", "name_en": "Morgana", "icon": "🐍", "team": "evil"},
    "mordred": {"name": "莫德雷德", "name_en": "Mordred", "icon": "👑", "team": "evil"},
    "oberon": {"name": "奥伯伦", "name_en": "Oberon", "icon": "👻", "team": "evil"},
    "minion": {"name": "莫德雷德的爪牙", "name_en": "Minion of Mordred", "icon": "😈", "team": "evil"},
}
OPTIONAL_ROLES = ("percival", "morgana", "mordred", "oberon")
PHASES = (
    "setup", "night", "propose", "team_vote", "team_vote_review", "quest",
    "quest_review", "lady", "assassination", "final_review", "game_over",
)
REVEALED_PHASES = ("final_review", "game_over")

# Official quest team sizes from the rulebook (quest 1..5).
QUEST_SIZES = {
    5: (2, 3, 2, 3, 3),
    6: (2, 3, 4, 3, 4),
    7: (2, 3, 3, 4, 4),
    8: (3, 4, 4, 5, 5),
    9: (3, 4, 4, 5, 5),
    10: (3, 4, 4, 5, 5),
}
EVIL_COUNTS = {5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4}
MIN_PLAYERS = 5
MAX_PLAYERS = 10
supported_player_counts = (5, 6, 7, 8, 9, 10)

ACTION_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["type", "game_token", "window_id"],
    "properties": {
        "type": {"enum": ["deal", "ready", "propose", "vote", "quest", "lady", "assassinate",
                          "next_round", "confirm_end"]},
        "game_token": {"type": "string"},
        "window_id": {"type": "integer", "minimum": 0},
        "team": {"type": "array", "items": {"type": "string"}, "uniqueItems": True,
                 "minItems": 1, "maxItems": MAX_PLAYERS},
        "choice": {"enum": ["approve", "reject", "success", "fail"]},
        "target": {"type": ["string", "null"]},
        "roles": {"type": "object", "additionalProperties": False,
                  "properties": {role: {"type": "boolean"} for role in OPTIONAL_ROLES}},
        "lady": {"type": "boolean"},
    },
}
CONFIG_SCHEMA = {"type": "object", "additionalProperties": False, "properties": {}}
_ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)

_PUBLIC_KEYS = (
    "game_id", "game_token", "window_id", "revision", "phase", "dealer", "quest_index",
    "leader", "vote_track", "lady_enabled", "lady_holder", "lady_history", "ready",
    "proposal", "last_vote", "last_quest", "history", "vote_history", "successes", "fails",
    "role_counts", "assassin_target", "log", "game_over",
    "winning_team", "win_reason", "winner",
)


def team_size(player_count: int, quest_index: int) -> int:
    """Players required on the team for the zero-based quest index."""
    return QUEST_SIZES[player_count][quest_index]


def fails_required(player_count: int, quest_index: int) -> int:
    """Fail cards needed to fail a quest. Only quest 4 of a 7+ player game needs two."""
    return 2 if player_count >= 7 and quest_index == 3 else 1


def recommended_options(player_count: int) -> Dict:
    """Default optional roles and Lady of the Lake for a player count."""
    evil = EVIL_COUNTS[player_count]
    return {
        "percival": True,
        "morgana": True,
        "mordred": evil >= 3,
        "oberon": evil >= 4,
        "lady": player_count >= 7,
    }


def role_deck(player_count: int, options: Dict) -> List[str]:
    """Expand the chosen optional roles into a full deck. Raises ValueError when illegal."""
    if player_count not in QUEST_SIZES:
        raise ValueError("Avalon needs 5-10 players.")
    evil_total = EVIL_COUNTS[player_count]
    good_total = player_count - evil_total
    good = ["merlin"] + (["percival"] if options.get("percival") else [])
    evil = ["assassin"] + [role for role in ("morgana", "mordred", "oberon") if options.get(role)]
    if len(evil) > evil_total:
        raise ValueError("Too many evil characters for this player count.")
    if player_count == 5 and options.get("percival") and not (options.get("morgana") or options.get("mordred")):
        raise ValueError("With five players, add Morgana or Mordred when using Percival.")
    good += ["servant"] * (good_total - len(good))
    evil += ["minion"] * (evil_total - len(evil))
    if len(good) != good_total or len(evil) != evil_total:
        raise ValueError("Role counts do not match the player count.")
    return good + evil


def _team(state: Dict, player_id: str) -> Optional[str]:
    role = state["players"][player_id]["role"]
    return ROLE_INFO[role]["team"] if role else None


def _name(state: Dict, player_id: str) -> str:
    return state["players"][player_id]["name"]


def _names(state: Dict, player_ids: List[str]) -> str:
    return "、".join(_name(state, player_id) for player_id in player_ids)


def _log(state: Dict, zh: str, en: str) -> None:
    state["log"].append({"zh": zh, "en": en})


def _phase(state: Dict, phase: str, current_turn: Optional[str] = None) -> None:
    state.update(phase=phase, current_turn=current_turn, window_id=state["window_id"] + 1)


def _all_ready(state: Dict) -> bool:
    return len(state["ready"]) == len(state["turn_order"])


def _advance_leader(state: Dict) -> None:
    state["leader_index"] = (state["leader_index"] + 1) % len(state["turn_order"])
    state["leader"] = state["turn_order"][state["leader_index"]]


def _finish(state: Dict, team: str, reason: str) -> None:
    state.update(winning_team=team, win_reason=reason, ready=[],
                 winner=[player_id for player_id in state["turn_order"] if _team(state, player_id) == team])
    _phase(state, "final_review")
    label_zh = "好人阵营获胜。" if team == "good" else "邪恶阵营获胜。"
    label_en = "Good wins." if team == "good" else "Evil wins."
    _log(state, label_zh + "请所有人确认终局结果。", label_en + " Everyone must confirm the final result.")


def _night_info(state: Dict, player_id: str) -> List[Dict]:
    """What this player's role is allowed to learn during the night."""
    own_role = state["players"][player_id]["role"]
    if not own_role:
        return []
    order = state["turn_order"]
    if own_role == "merlin":
        return [{"player_id": other, "kind": "evil"} for other in order
                if _team(state, other) == "evil" and state["players"][other]["role"] != "mordred"]
    if own_role == "percival":
        return [{"player_id": other, "kind": "merlin_candidate"} for other in state["percival_candidates"]]
    if ROLE_INFO[own_role]["team"] == "evil" and own_role != "oberon":
        return [{"player_id": other, "kind": "teammate"} for other in order
                if other != player_id and _team(state, other) == "evil"
                and state["players"][other]["role"] != "oberon"]
    return []


def _resolve_team_vote(state: Dict) -> None:
    total = len(state["turn_order"])
    approve = sum(1 for choice in state["ballots"].values() if choice == "approve")
    approved = approve * 2 > total
    record = {
        "quest": state["quest_index"] + 1,
        "attempt": state["vote_track"] + 1,
        "leader": state["leader"],
        "team": list(state["proposal"]),
        "ballots": {player_id: state["ballots"][player_id] for player_id in state["turn_order"]},
        "approve": approve,
        "reject": total - approve,
        "approved": approved,
    }
    state["vote_history"].append(record)
    state["last_vote"] = record
    if not approved:
        state["vote_track"] += 1
    state["ready"] = []
    _phase(state, "team_vote_review")
    team = _names(state, record["team"])
    outcome_zh = "通过" if approved else "被否决"
    outcome_en = "approved" if approved else "rejected"
    _log(state, f"第 {record['quest']} 次任务第 {record['attempt']} 次组队（{team}）："
                f"{approve} 票同意、{record['reject']} 票反对，队伍{outcome_zh}。",
         f"Quest {record['quest']} proposal {record['attempt']} ({team}): "
         f"{approve} approve, {record['reject']} reject, team {outcome_en}.")


def _resolve_quest(state: Dict) -> None:
    fails = sum(1 for choice in state["quest_votes"].values() if choice == "fail")
    size = len(state["proposal"])
    needed = fails_required(len(state["turn_order"]), state["quest_index"])
    result = "fail" if fails >= needed else "success"
    record = {
        "quest": state["quest_index"] + 1,
        "leader": state["leader"],
        "team": list(state["proposal"]),
        "fails": fails,
        "successes": size - fails,
        "fails_required": needed,
        "result": result,
    }
    state["history"].append(record)
    state["last_quest"] = record
    if result == "success":
        state["successes"] += 1
    else:
        state["fails"] += 1
    state["quest_votes"] = {}
    state["ready"] = []
    _phase(state, "quest_review")
    outcome_zh = "成功" if result == "success" else "失败"
    outcome_en = "succeeded" if result == "success" else "failed"
    _log(state, f"第 {record['quest']} 次任务{outcome_zh}：{fails} 张失败牌、{size - fails} 张成功牌。",
         f"Quest {record['quest']} {outcome_en}: {fails} fail card(s), {size - fails} success card(s).")


class AvalonGame:
    game_id = GAME_ID
    SERVER_HOOKS = GameServerHooks(
        hide_bot_activity=True,
        bot_action_visibility="type",
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Avalon game is still active. Reconnect to the existing room.",
        deserialize_on_load=True,
        restore_for_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not Draft7Validator(CONFIG_SCHEMA).is_valid({} if config is None else config):
            raise ValueError("Invalid Avalon configuration.")
        if not MIN_PLAYERS <= len(players) <= MAX_PLAYERS:
            raise ValueError("Avalon needs 5-10 players.")
        players = sorted(players, key=lambda player: player.get("seat", 0))
        ids = [player["player_id"] for player in players]
        if any(not isinstance(player_id, str) or not player_id for player_id in ids) or len(set(ids)) != len(ids):
            raise ValueError("Player IDs must be unique nonempty strings.")
        return {
            "game_id": GAME_ID, "version": 1, "game_token": secrets.token_hex(16),
            "window_id": 0, "revision": 0, "config": {},
            "turn_order": ids, "dealer": ids[0],
            "players": {player["player_id"]: {
                "name": player.get("name") or player["player_id"], "role": None, "lady_results": []
            } for player in players},
            "phase": "setup", "current_turn": None,
            "quest_index": 0, "leader": None, "leader_index": 0, "vote_track": 0,
            "lady_enabled": False, "lady_holder": None, "lady_history": [],
            "role_counts": {role: 0 for role in ROLE_INFO}, "percival_candidates": [],
            "ready": [], "proposal": [], "ballots": {}, "quest_votes": {},
            "last_vote": None, "last_quest": None, "history": [], "vote_history": [],
            "successes": 0, "fails": 0, "assassin_target": None, "log": [],
            "winning_team": None, "win_reason": None, "winner": [], "game_over": False,
        }

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if state["game_over"] or player_id not in state["players"]:
            return []
        phase = state["phase"]
        if phase == "setup":
            return ["deal"] if player_id == state["dealer"] else []
        if phase == "night":
            return ["ready"] if player_id not in state["ready"] else []
        if phase == "propose":
            return ["propose"] if player_id == state["leader"] else []
        if phase == "team_vote":
            return ["vote"] if player_id not in state["ballots"] else []
        if phase in ("team_vote_review", "quest_review"):
            return ["next_round"] if player_id not in state["ready"] else []
        if phase == "quest":
            return ["quest"] if player_id in state["proposal"] and player_id not in state["quest_votes"] else []
        if phase == "lady":
            return ["lady"] if player_id == state["lady_holder"] else []
        if phase == "assassination":
            return ["assassinate"] if state["players"][player_id]["role"] == "assassin" else []
        if phase == "final_review":
            return ["confirm_end"] if player_id not in state["ready"] else []
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not _ACTION_VALIDATOR.is_valid(action) or type(action.get("window_id")) is not int:
            return [], "Invalid action schema."
        if action["game_token"] != state["game_token"] or action["window_id"] != state["window_id"]:
            return [], "This action belongs to an old game or phase."
        kind = action["type"]
        if kind not in AvalonGame.get_legal_actions(state, player_id):
            return [], "It is not your turn, or this action is already submitted."
        count = len(state["turn_order"])
        if kind == "deal":
            roles = action.get("roles") or {}
            options = {role: bool(roles.get(role)) for role in OPTIONAL_ROLES}
            try:
                deck = role_deck(count, options)
            except ValueError as error:
                return [], str(error)
            lady = action.get("lady")
            if lady is None:
                lady = recommended_options(count)["lady"]
            random.shuffle(deck)
            for member_id, role in zip(state["turn_order"], deck):
                state["players"][member_id]["role"] = role
            state["role_counts"] = {role: deck.count(role) for role in ROLE_INFO}
            candidates = [member_id for member_id, role in zip(state["turn_order"], deck)
                          if role in ("merlin", "morgana")]
            random.shuffle(candidates)
            state["percival_candidates"] = candidates
            state["leader_index"] = random.randrange(count)
            state["leader"] = state["turn_order"][state["leader_index"]]
            state["lady_enabled"] = bool(lady)
            if lady:
                holder = state["turn_order"][(state["leader_index"] - 1) % count]
                state["lady_holder"] = holder
                state["lady_history"] = [holder]
            state["ready"] = []
            _phase(state, "night")
            _log(state, "身份已私密发放，请各自查看并确认。",
                 "Roles have been dealt in secret. Check your own role and confirm.")
        elif kind == "ready":
            state["ready"].append(player_id)
            if _all_ready(state):
                state["ready"] = []
                _phase(state, "propose", state["leader"])
                _log(state, f"首任领袖：{_name(state, state['leader'])}。", f"First leader: {_name(state, state['leader'])}.")
        elif kind == "propose":
            team = action.get("team")
            size = team_size(count, state["quest_index"])
            if (not isinstance(team, list) or len(team) != size or len(set(team)) != size
                    or any(member_id not in state["players"] for member_id in team)):
                return [], f"Choose exactly {size} different players."
            chosen = set(team)
            state["proposal"] = [member_id for member_id in state["turn_order"] if member_id in chosen]
            state["ballots"] = {}
            _phase(state, "team_vote")
            _log(state, f"{_name(state, player_id)} 提名任务队伍：{_names(state, state['proposal'])}。",
                 f"{_name(state, player_id)} proposed the team: {_names(state, state['proposal'])}.")
        elif kind == "vote":
            choice = action.get("choice")
            if choice not in ("approve", "reject"):
                return [], "Vote approve or reject."
            state["ballots"][player_id] = choice
            if len(state["ballots"]) == count:
                _resolve_team_vote(state)
        elif kind == "quest":
            choice = action.get("choice")
            if choice not in ("success", "fail"):
                return [], "Play success or fail."
            if _team(state, player_id) == "good" and choice == "fail":
                return [], "Good players must play success."
            state["quest_votes"][player_id] = choice
            if len(state["quest_votes"]) == len(state["proposal"]):
                _resolve_quest(state)
        elif kind == "lady":
            target = action.get("target")
            if (target not in state["players"] or target == player_id or target in state["lady_history"]):
                return [], "Choose a player who has never held the Lady of the Lake."
            state["players"][player_id]["lady_results"].append({
                "quest": state["quest_index"], "target": target, "team": _team(state, target),
            })
            state["lady_history"].append(target)
            state["lady_holder"] = target
            _log(state, f"湖中女神 {_name(state, player_id)} 查验了 {_name(state, target)} 的阵营，结果仅本人可见。",
                 f"The Lady of the Lake {_name(state, player_id)} inspected {_name(state, target)}. Only the holder sees the loyalty.")
            _phase(state, "propose", state["leader"])
        elif kind == "assassinate":
            target = action.get("target")
            if target not in state["players"] or _team(state, target) != "good":
                return [], "The Assassin must name a good player."
            state["assassin_target"] = target
            hit = state["players"][target]["role"] == "merlin"
            _log(state, f"刺客指认 {_name(state, target)} 为梅林，" + ("指认正确。" if hit else "指认错误。"),
                 f"The Assassin named {_name(state, target)} as Merlin: " + ("correct." if hit else "wrong."))
            _finish(state, "evil" if hit else "good", "assassination" if hit else "three_successes")
        elif kind == "next_round":
            state["ready"].append(player_id)
            if _all_ready(state):
                state["ready"] = []
                if state["phase"] == "team_vote_review":
                    if state["last_vote"]["approved"]:
                        state["quest_votes"] = {}
                        _phase(state, "quest")
                    elif state["vote_track"] >= 5:
                        _log(state, "同一轮连续 5 次组队被否决，邪恶阵营获胜。",
                             "Five team proposals were rejected in one quest. Evil wins.")
                        _finish(state, "evil", "rejections")
                    else:
                        state["proposal"] = []
                        state["ballots"] = {}
                        _advance_leader(state)
                        _phase(state, "propose", state["leader"])
                else:
                    if state["fails"] >= 3:
                        _log(state, "三次任务失败，邪恶阵营获胜。", "Three quests failed. Evil wins.")
                        _finish(state, "evil", "three_fails")
                    elif state["successes"] >= 3:
                        assassin = next(member_id for member_id in state["turn_order"]
                                        if state["players"][member_id]["role"] == "assassin")
                        _phase(state, "assassination", assassin)
                        _log(state, "好人完成三次任务，邪恶阵营获得一次刺杀梅林的机会。",
                             "Good completed three quests. Evil gets one chance to assassinate Merlin.")
                    else:
                        completed = state["quest_index"] + 1
                        state["quest_index"] += 1
                        state["vote_track"] = 0
                        state["proposal"] = []
                        state["ballots"] = {}
                        _advance_leader(state)
                        if state["lady_enabled"] and completed in (2, 3, 4):
                            _phase(state, "lady", state["lady_holder"])
                        else:
                            _phase(state, "propose", state["leader"])
        elif kind == "confirm_end":
            state["ready"].append(player_id)
            if _all_ready(state):
                state["ready"] = []
                state["game_over"] = True
                _phase(state, "game_over")
        state["revision"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        count = len(state["turn_order"])
        legal = AvalonGame.get_legal_actions(state, viewer_id)
        reveal = state["phase"] in REVEALED_PHASES
        view = {key: copy.deepcopy(state[key]) for key in _PUBLIC_KEYS}
        view.update(
            you=viewer_id, legal_actions=legal, own=None, submitted=[], current_turn=state["current_turn"],
            player_count=count, evil_count=EVIL_COUNTS[count], recommended=recommended_options(count),
            quest_sizes=list(QUEST_SIZES[count]),
            fails_required=fails_required(count, min(state["quest_index"], 4)),
            quest_plan=[{"quest": index + 1, "size": size,
                         "fails_required": fails_required(count, index)}
                        for index, size in enumerate(QUEST_SIZES[count])],
            role_info=copy.deepcopy(ROLE_INFO),
            players=[{
                "player_id": player_id, "name": state["players"][player_id]["name"], "seat": index + 1,
                "leader": player_id == state["leader"],
                "on_team": player_id in state["proposal"],
                "lady": player_id == state["lady_holder"],
                "ready": player_id in state["ready"],
                "voted": player_id in state["ballots"],
                "submitted": player_id in state["quest_votes"],
                "role": state["players"][player_id]["role"] if reveal else None,
                "team": _team(state, player_id) if reveal else None,
            } for index, player_id in enumerate(state["turn_order"])],
        )
        if state["phase"] == "team_vote":
            view["submitted"] = [player_id for player_id in state["turn_order"] if player_id in state["ballots"]]
        elif state["phase"] == "quest":
            view["submitted"] = [player_id for player_id in state["turn_order"] if player_id in state["quest_votes"]]
        # The Assassin acts for Evil; naming them publicly would reveal a role.
        if state["phase"] == "assassination":
            view["current_turn"] = None
        own = state["players"].get(viewer_id)
        if own:
            view["own"] = {
                "role": own["role"],
                "team": ROLE_INFO[own["role"]]["team"] if own["role"] else None,
                "night_info": _night_info(state, viewer_id),
                "lady_results": copy.deepcopy(own["lady_results"]),
            }
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = AvalonGame.get_legal_actions(state, bot_id)
        kind = legal[0] if legal else None
        if kind is None:
            return None
        action = {"type": kind, "game_token": state["game_token"], "window_id": state["window_id"]}
        order = state["turn_order"]
        if kind == "deal":
            options = recommended_options(len(order))
            action["roles"] = {role: options[role] for role in OPTIONAL_ROLES}
            action["lady"] = options["lady"]
        elif kind == "propose":
            start = state["leader_index"]
            action["team"] = [order[(start + offset) % len(order)]
                              for offset in range(team_size(len(order), state["quest_index"]))]
        elif kind == "vote":
            action["choice"] = "approve"
        elif kind == "quest":
            action["choice"] = "fail" if _team(state, bot_id) == "evil" else "success"
        elif kind == "lady":
            candidates = [player_id for player_id in order
                          if player_id != bot_id and player_id not in state["lady_history"]]
            if not candidates:
                return None
            action["target"] = candidates[0]
        elif kind == "assassinate":
            action["target"] = next(player_id for player_id in order if _team(state, player_id) == "good")
        return action

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        state = copy.deepcopy(payload)
        try:
            if state["game_id"] != GAME_ID or state["version"] != 1:
                raise ValueError("Invalid Avalon save version.")
            order = state["turn_order"]
            if (not isinstance(order, list) or not MIN_PLAYERS <= len(order) <= MAX_PLAYERS
                    or len(set(order)) != len(order) or set(state["players"]) != set(order)):
                raise ValueError("Invalid saved players.")
            if state["phase"] not in PHASES:
                raise ValueError("Invalid saved phase.")
            ids = set(order)
            if any(player["role"] not in (None, *ROLE_INFO) for player in state["players"].values()):
                raise ValueError("Invalid saved roles.")
            if state["phase"] != "setup" and any(player["role"] is None for player in state["players"].values()):
                raise ValueError("Missing saved roles.")
            if state["phase"] == "setup" and any(player["role"] is not None for player in state["players"].values()):
                raise ValueError("Roles dealt before setup finished.")
            for key, minimum, maximum in (("window_id", 0, None), ("revision", 0, None),
                                          ("quest_index", 0, 4), ("vote_track", 0, 5),
                                          ("successes", 0, 3), ("fails", 0, 3)):
                value = state[key]
                if type(value) is not int or value < minimum or (maximum is not None and value > maximum):
                    raise ValueError("Invalid saved counters.")
            if (not isinstance(state["game_token"], str) or not state["game_token"]
                    or state["dealer"] not in ids
                    or type(state["leader_index"]) is not int
                    or not 0 <= state["leader_index"] < len(order)):
                raise ValueError("Invalid saved game identity.")
            if state["leader"] is not None and state["leader"] not in ids:
                raise ValueError("Invalid saved leader.")
            if state["lady_holder"] is not None and state["lady_holder"] not in ids:
                raise ValueError("Invalid saved Lady of the Lake holder.")
            if state["assassin_target"] is not None and state["assassin_target"] not in ids:
                raise ValueError("Invalid saved assassination target.")
            if type(state["lady_enabled"]) is not bool:
                raise ValueError("Invalid saved Lady of the Lake option.")
            for key in ("ready", "proposal", "lady_history", "percival_candidates", "winner"):
                value = state[key]
                if (not isinstance(value, list) or len(value) != len(set(value))
                        or not set(value) <= ids):
                    raise ValueError("Invalid saved player list.")
            for key, choices in (("ballots", ("approve", "reject")), ("quest_votes", ("success", "fail"))):
                votes = state[key]
                if (not isinstance(votes, dict) or not set(votes) <= ids
                        or any(choice not in choices for choice in votes.values())):
                    raise ValueError("Invalid saved votes.")
            for key in ("history", "vote_history", "log"):
                if not isinstance(state[key], list):
                    raise ValueError("Invalid saved history.")
            if type(state["game_over"]) is not bool or state["game_over"] != (state["phase"] == "game_over"):
                raise ValueError("Invalid saved game status.")
            if state["winning_team"] not in (None, "good", "evil") or state["win_reason"] not in (
                    None, "three_fails", "rejections", "assassination", "three_successes"):
                raise ValueError("Invalid saved winner.")
            if (state["winning_team"] is None) != (state["phase"] not in REVEALED_PHASES):
                raise ValueError("Invalid saved result phase.")
            if not isinstance(state["role_counts"], dict) or set(state["role_counts"]) != set(ROLE_INFO):
                raise ValueError("Invalid saved role counts.")
            for player in state["players"].values():
                if not isinstance(player["lady_results"], list) or any(
                    record["target"] not in ids or record["team"] not in ("good", "evil")
                    for record in player["lady_results"]
                ):
                    raise ValueError("Invalid saved loyalty results.")
            AvalonGame.get_public_view(state, order[0])
        except (KeyError, TypeError, IndexError, AttributeError) as exc:
            raise ValueError("Invalid Avalon save.") from exc
        return state
