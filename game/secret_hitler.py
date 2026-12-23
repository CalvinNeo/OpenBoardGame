"""Secret Hitler - hidden-role election game for a human table.

The server deals secret roles, runs the round structure (nomination, election,
legislative session, presidential powers), keeps every private detail inside
per-player views, and provides a rule-based bot for filling seats. It never
produces speech and does not judge table talk.
"""
import copy
import random
import secrets
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator

from game.server_hooks import GameServerHooks


GAME_ID = "secret_hitler"

ROLE_INFO = {
    "liberal": {"name": "自由派", "name_en": "Liberal", "icon": "🕊️", "party": "liberal"},
    "fascist": {"name": "法西斯", "name_en": "Fascist", "icon": "🐍", "party": "fascist"},
    "hitler": {"name": "希特勒", "name_en": "Hitler", "icon": "🎩", "party": "fascist"},
}
PARTY_INFO = {
    "liberal": {"name": "自由派", "name_en": "Liberal", "icon": "🕊️"},
    "fascist": {"name": "法西斯", "name_en": "Fascist", "icon": "🐍"},
}
POWER_INFO = {
    "investigate": {"name": "调查忠诚", "name_en": "Investigate Loyalty", "icon": "🔍"},
    "special_election": {"name": "特别选举", "name_en": "Call Special Election", "icon": "🗳️"},
    "peek": {"name": "政策预览", "name_en": "Policy Peek", "icon": "👀"},
    "execute": {"name": "处决", "name_en": "Execution", "icon": "💀"},
}

# (liberals, ordinary fascists) for each player count. One Fascist is Hitler.
ROLE_DISTRIBUTION = {5: (3, 1), 6: (4, 1), 7: (4, 2), 8: (5, 2), 9: (5, 3), 10: (6, 3)}
LIBERAL_TILES = 6
FASCIST_TILES = 11
LIBERAL_TARGET = 5
FASCIST_TARGET = 6
HITLER_ZONE = 3
VETO_UNLOCK = 5
CHAOS_LIMIT = 3
TERM_LIMIT_RELAXED_AT = 5

MIN_PLAYERS = 5
MAX_PLAYERS = 10
supported_player_counts = (5, 6, 7, 8, 9, 10)

PHASES = (
    "night", "nomination", "election", "review", "legislative_president",
    "legislative_chancellor", "veto_response", "power_investigate",
    "power_special_election", "power_execute", "power_peek", "final_review", "game_over",
)
REVEALED_PHASES = ("final_review", "game_over")
POWER_PHASES = {
    "investigate": "power_investigate",
    "special_election": "power_special_election",
    "execute": "power_execute",
    "peek": "power_peek",
}
WIN_REASONS = ("liberal_policies", "hitler_executed", "fascist_policies", "hitler_elected")

ACTION_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["type", "game_token", "window_id"],
    "properties": {
        "type": {"enum": [
            "ready", "nominate", "vote", "next_round", "discard", "enact", "veto",
            "veto_response", "investigate", "special_election", "execute",
            "acknowledge", "confirm_end",
        ]},
        "game_token": {"type": "string"},
        "window_id": {"type": "integer", "minimum": 0},
        "target": {"type": ["string", "null"]},
        "choice": {"enum": ["ja", "nein"]},
        "index": {"type": "integer", "minimum": 0, "maximum": 2},
        "accept": {"type": "boolean"},
    },
}
CONFIG_SCHEMA = {"type": "object", "additionalProperties": False, "properties": {}}
_ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)

_PUBLIC_KEYS = (
    "game_id", "game_token", "window_id", "revision", "phase", "current_turn", "round",
    "president", "chancellor", "last_elected", "liberal_policies", "fascist_policies",
    "election_tracker", "review", "last_vote", "last_policy", "vote_history",
    "policy_history", "power_history", "investigated", "not_hitler", "log",
    "winning_team", "win_reason", "winner", "game_over",
)


def fascist_powers(player_count: int) -> Tuple[Optional[str], ...]:
    """Presidential power printed on each of the first five Fascist Policy slots."""
    if player_count <= 6:
        return (None, None, "peek", "execute", "execute")
    if player_count <= 8:
        return (None, "investigate", "special_election", "execute", "execute")
    return ("investigate", "investigate", "special_election", "execute", "execute")


def _party(role: Optional[str]) -> Optional[str]:
    return ROLE_INFO[role]["party"] if role else None


def _name(state: Dict, player_id: Optional[str]) -> str:
    if player_id is None:
        return "—"
    return state["players"][player_id]["name"]


def _log(state: Dict, zh: str, en: str) -> None:
    state["log"].append({"zh": zh, "en": en})


def _phase(state: Dict, phase: str, current_turn: Optional[str] = None) -> None:
    state["phase"] = phase
    state["current_turn"] = current_turn
    state["window_id"] += 1


def _alive(state: Dict) -> List[str]:
    return [player_id for player_id in state["turn_order"] if state["players"][player_id]["alive"]]


def _all_ready(state: Dict, player_ids: List[str]) -> bool:
    ready = set(state["ready"])
    return all(player_id in ready for player_id in player_ids)


def _next_alive(state: Dict, after_id: str) -> str:
    order = state["turn_order"]
    start = order.index(after_id)
    for offset in range(1, len(order) + 1):
        candidate = order[(start + offset) % len(order)]
        if state["players"][candidate]["alive"]:
            return candidate
    return after_id


def term_limited(state: Dict) -> List[str]:
    """Players who may not be nominated Chancellor this round (public information)."""
    elected = state["last_elected"]
    if not elected:
        return []
    limited = [elected["chancellor"]]
    if len(_alive(state)) > TERM_LIMIT_RELAXED_AT:
        limited.append(elected["president"])
    return limited


def eligible_chancellors(state: Dict) -> List[str]:
    """Living players the sitting President may nominate for Chancellor."""
    blocked = set(term_limited(state)) | {state["president"]}
    eligible = [player_id for player_id in _alive(state) if player_id not in blocked]
    if eligible:
        return eligible
    return [player_id for player_id in _alive(state) if player_id != state["president"]]


def _teammates(state: Dict, viewer_id: str) -> List[Dict]:
    """Role knowledge a player is entitled to from the night phase."""
    role = state["players"][viewer_id]["role"]
    order = state["turn_order"]
    if role == "fascist":
        return [{"player_id": other, "role": state["players"][other]["role"]}
                for other in order if other != viewer_id
                and state["players"][other]["role"] in ("fascist", "hitler")]
    if role == "hitler" and len(order) <= 6:
        return [{"player_id": other, "role": "fascist"}
                for other in order if state["players"][other]["role"] == "fascist"]
    return []


def _reshuffle(state: Dict) -> None:
    if state["discard_pile"]:
        state["draw_pile"] = state["draw_pile"] + state["discard_pile"]
        state["discard_pile"] = []
        random.shuffle(state["draw_pile"])
        _log(state, "牌堆不足 3 张，弃牌堆已洗回牌堆。",
             "Fewer than three tiles were left, so the discard pile was shuffled back in.")


def _ensure_draw(state: Dict, needed: int) -> None:
    if len(state["draw_pile"]) < needed:
        _reshuffle(state)


def _finish(state: Dict, team: str, reason: str) -> None:
    state.update(
        winning_team=team, win_reason=reason, ready=[], power=None, review=None,
        hand=[], veto_requested=False,
        winner=[player_id for player_id in state["turn_order"]
                if _party(state["players"][player_id]["role"]) == team],
    )
    _phase(state, "final_review")
    label_zh = "自由派阵营获胜。" if team == "liberal" else "法西斯阵营获胜。"
    label_en = "The Liberal team wins." if team == "liberal" else "The Fascist team wins."
    _log(state, label_zh + "身份已全部公开，请所有人确认终局结果。",
         label_en + " All roles are revealed. Everyone must confirm the final result.")


def _enter_review(state: Dict, kind: str, data: Optional[Dict] = None) -> None:
    record = {"kind": kind, "round": state["round"]}
    if data:
        record.update(data)
    state["review"] = record
    state["ready"] = []
    _phase(state, "review")


def _begin_nomination(state: Dict) -> None:
    state.update(chancellor=None, ballots={}, hand=[], veto_requested=False,
                 power=None, review=None, ready=[])
    _phase(state, "nomination", state["president"])


def _start_next_round(state: Dict) -> None:
    state["round"] += 1
    if state["special_election"]:
        special = state["special_election"]
        state["special_election"] = None
        state["rotation_anchor"] = special["caller"]
        state["president"] = special["next"]
    else:
        anchor = state["rotation_anchor"] or state["president"]
        state["rotation_anchor"] = None
        state["president"] = _next_alive(state, anchor)
    _begin_nomination(state)


def _start_legislative(state: Dict) -> None:
    _ensure_draw(state, 3)
    state["hand"] = [state["draw_pile"].pop(0) for _ in range(3)]
    state["veto_requested"] = False
    _phase(state, "legislative_president", state["president"])


def _enact_policy(state: Dict, policy: str, source: str) -> None:
    """Play a Policy tile face up and move to the review pause."""
    if policy == "liberal":
        state["liberal_policies"] += 1
    else:
        state["fascist_policies"] += 1
    state["election_tracker"] = 0
    record = {
        "round": state["round"], "policy": policy, "source": source,
        "president": state["president"] if source == "government" else None,
        "chancellor": state["chancellor"] if source == "government" else None,
        "liberal_policies": state["liberal_policies"],
        "fascist_policies": state["fascist_policies"],
    }
    state["policy_history"].append(record)
    state["last_policy"] = record
    label_zh = "自由派政策" if policy == "liberal" else "法西斯政策"
    label_en = "Liberal Policy" if policy == "liberal" else "Fascist Policy"
    if source == "government":
        _log(state, f"第 {record['round']} 轮：总理 {_name(state, record['chancellor'])} 颁布了{label_zh}"
                    f"（自由派 {record['liberal_policies']}/5，法西斯 {record['fascist_policies']}/6）。",
             f"Round {record['round']}: Chancellor {_name(state, record['chancellor'])} enacted a {label_en} "
             f"(Liberal {record['liberal_policies']}/5, Fascist {record['fascist_policies']}/6).")
    else:
        _log(state, f"第 {record['round']} 轮：选举混乱，牌堆顶的{label_zh}被直接颁布"
                    f"（自由派 {record['liberal_policies']}/5，法西斯 {record['fascist_policies']}/6）。",
             f"Round {record['round']}: election chaos enacted the top {label_en} "
             f"(Liberal {record['liberal_policies']}/5, Fascist {record['fascist_policies']}/6).")
    if state["liberal_policies"] >= LIBERAL_TARGET:
        _finish(state, "liberal", "liberal_policies")
        return
    if state["fascist_policies"] >= FASCIST_TARGET:
        _finish(state, "fascist", "fascist_policies")
        return
    _ensure_draw(state, 3)
    power = None
    if policy == "fascist" and source == "government":
        power = fascist_powers(len(state["turn_order"]))[state["fascist_policies"] - 1]
    state["power"] = power
    if source == "government":
        _enter_review(state, "policy", {"policy": policy, "president": record["president"],
                                        "chancellor": record["chancellor"], "power": power})
    else:
        _enter_review(state, "chaos", {"policy": policy})


def _chaos(state: Dict) -> None:
    """Three failed governments in a row: enact the top Policy, no power, no term limits."""
    _ensure_draw(state, 1)
    policy = state["draw_pile"].pop(0)
    state["election_tracker"] = 0
    state["last_elected"] = None
    state["chancellor"] = None
    _enact_policy(state, policy, source="chaos")


def _enter_power(state: Dict, power: str) -> None:
    state["power"] = power
    if power == "peek":
        _ensure_draw(state, 3)
        state["peeks"].setdefault(state["president"], []).append(
            {"round": state["round"], "cards": list(state["draw_pile"][:3])})
    _phase(state, POWER_PHASES[power], state["president"])


def _advance_review(state: Dict) -> None:
    review = state["review"]
    kind = review["kind"]
    state["review"] = None
    state["ready"] = []
    if kind == "election":
        _start_legislative(state)
    elif kind in ("election_failed", "veto"):
        if state["election_tracker"] >= CHAOS_LIMIT:
            _chaos(state)
        else:
            _start_next_round(state)
    elif kind == "policy":
        if state["power"]:
            _enter_power(state, state["power"])
        else:
            _start_next_round(state)
    else:
        _start_next_round(state)


def _resolve_election(state: Dict) -> None:
    voters = _alive(state)
    ballots = {player_id: state["ballots"][player_id] for player_id in voters}
    ja = sum(1 for choice in ballots.values() if choice == "ja")
    nein = len(voters) - ja
    approved = ja * 2 > len(voters)
    record = {
        "round": state["round"], "president": state["president"],
        "chancellor": state["chancellor"], "ballots": ballots,
        "ja": ja, "nein": nein, "voters": len(voters), "approved": approved,
        "hitler_check": None,
    }
    state["vote_history"].append(record)
    state["last_vote"] = record
    pair_zh = f"总统 {_name(state, record['president'])} / 总理 {_name(state, record['chancellor'])}"
    pair_en = f"President {_name(state, record['president'])} / Chancellor {_name(state, record['chancellor'])}"
    if not approved:
        state["election_tracker"] += 1
        _log(state, f"第 {record['round']} 轮选举：{pair_zh}，{ja} 票赞成、{nein} 票反对，政府未通过"
                    f"（选举计轨 {state['election_tracker']}/3）。",
             f"Round {record['round']} election: {pair_en}, {ja} Ja, {nein} Nein. The government failed "
             f"(election tracker {state['election_tracker']}/3).")
        _enter_review(state, "election_failed", {"approved": False})
        return
    state["last_elected"] = {"president": record["president"], "chancellor": record["chancellor"]}
    _log(state, f"第 {record['round']} 轮选举：{pair_zh}，{ja} 票赞成、{nein} 票反对，政府当选。",
         f"Round {record['round']} election: {pair_en}, {ja} Ja, {nein} Nein. The government was elected.")
    if state["fascist_policies"] >= HITLER_ZONE:
        if state["players"][record["chancellor"]]["role"] == "hitler":
            record["hitler_check"] = "hitler"
            _log(state, f"总理 {_name(state, record['chancellor'])} 是希特勒，法西斯阵营获胜。",
                 f"Chancellor {_name(state, record['chancellor'])} is Hitler. The Fascist team wins.")
            _finish(state, "fascist", "hitler_elected")
            return
        record["hitler_check"] = "clear"
        if record["chancellor"] not in state["not_hitler"]:
            state["not_hitler"].append(record["chancellor"])
        _log(state, f"总理 {_name(state, record['chancellor'])} 公开确认自己不是希特勒。",
             f"Chancellor {_name(state, record['chancellor'])} publicly confirmed they are not Hitler.")
    _enter_review(state, "election", {"approved": True})


def _public_bot_action(action: Dict) -> Dict:
    """Strip secret choices from a bot action before it reaches other players."""
    kind = action.get("type")
    if kind in ("vote", "discard", "enact"):
        return {"type": kind}
    if kind == "veto_response":
        return {"type": kind, "accept": action.get("accept")}
    public = {"type": kind}
    if "target" in action:
        public["target"] = action["target"]
    return public


# ---------------------------------------------------------------------------
# Rule-based bot
# ---------------------------------------------------------------------------

def _suspicion(state: Dict, viewer_id: str) -> Dict[str, float]:
    """Public-track suspicion plus whatever the viewer legitimately knows."""
    scores = {player_id: 0.25 for player_id in state["turn_order"]}
    by_round = {record["round"]: record for record in state["policy_history"]}
    for record in state["policy_history"]:
        if record["source"] != "government":
            continue
        weight = 1.0 if record["policy"] == "fascist" else -0.5
        scores[record["chancellor"]] += weight
        scores[record["president"]] += weight * 0.7
    for vote in state["vote_history"]:
        enacted = by_round.get(vote["round"])
        if not vote["approved"] or not enacted or enacted["policy"] != "fascist":
            continue
        for player_id, choice in vote["ballots"].items():
            if choice == "ja":
                scores[player_id] += 0.15
    for player_id in state["not_hitler"]:
        scores[player_id] -= 0.3
    for record in state["investigations"].get(viewer_id, []):
        scores[record["target"]] += 4.0 if record["party"] == "fascist" else -2.0
    if state["players"][viewer_id]["role"] in ("fascist", "hitler"):
        for mate in _teammates(state, viewer_id):
            scores[mate["player_id"]] = -10.0
        if state["players"][viewer_id]["role"] == "hitler":
            scores[viewer_id] = -10.0
    return scores


def _known_allies(state: Dict, bot_id: str) -> List[str]:
    role = state["players"][bot_id]["role"]
    if role not in ("fascist", "hitler"):
        return []
    allies = [mate["player_id"] for mate in _teammates(state, bot_id)]
    if role == "hitler":
        allies.append(bot_id)
    return allies


def _bot_vote(state: Dict, bot_id: str) -> str:
    scores = _suspicion(state, bot_id)
    president, chancellor = state["president"], state["chancellor"]
    zone = state["fascist_policies"] >= HITLER_ZONE
    allies = _known_allies(state, bot_id)
    if allies:
        if president in allies or chancellor in allies:
            return "ja"
        threshold = 1.6
    else:
        threshold = 1.0 if zone else 1.3
    if zone and chancellor not in state["not_hitler"]:
        return "nein"
    return "ja" if scores[president] * 0.6 + scores[chancellor] <= threshold else "nein"


def _bot_nominate(state: Dict, bot_id: str) -> Optional[str]:
    eligible = eligible_chancellors(state)
    if not eligible:
        return None
    scores = _suspicion(state, bot_id)
    zone = state["fascist_policies"] >= HITLER_ZONE
    allies = _known_allies(state, bot_id)
    if allies:
        if zone:
            hitler = next((player_id for player_id in eligible
                           if state["players"][player_id]["role"] == "hitler"), None)
            if hitler:
                return hitler
        mates = [player_id for player_id in eligible if player_id in allies]
        if mates and (zone or random.random() < 0.7):
            return random.choice(mates)
    if zone:
        safe = [player_id for player_id in eligible if player_id in state["not_hitler"]]
        if safe:
            return min(safe, key=lambda player_id: scores[player_id])
    return min(eligible, key=lambda player_id: (scores[player_id], state["turn_order"].index(player_id)))


def _pick_card(hand: List[str], preferred: str) -> int:
    return hand.index(preferred) if preferred in hand else 0


def _bot_discard(state: Dict, bot_id: str) -> int:
    role = state["players"][bot_id]["role"]
    hand = state["hand"]
    if role == "fascist" and state["fascist_policies"] >= 2:
        return _pick_card(hand, "liberal")
    return _pick_card(hand, "fascist")


def _bot_enact(state: Dict, bot_id: str) -> int:
    role = state["players"][bot_id]["role"]
    hand = state["hand"]
    if role == "fascist" and (state["fascist_policies"] >= 3 or "liberal" not in hand):
        return _pick_card(hand, "fascist")
    return _pick_card(hand, "liberal")


def _bot_wants_veto(state: Dict, bot_id: str) -> bool:
    role = state["players"][bot_id]["role"]
    hand = state["hand"]
    if role == "fascist":
        return "fascist" not in hand
    return "liberal" not in hand


def _bot_accepts_veto(state: Dict, bot_id: str) -> bool:
    role = state["players"][bot_id]["role"]
    hand = state["hand"]
    if role == "fascist":
        return "fascist" not in hand
    return "liberal" not in hand


def _bot_target(state: Dict, bot_id: str, action_type: str) -> Optional[str]:
    alive = _alive(state)
    scores = _suspicion(state, bot_id)
    role = state["players"][bot_id]["role"]
    allies = set(_known_allies(state, bot_id))
    if action_type == "investigate":
        candidates = [player_id for player_id in alive
                      if player_id not in state["investigated"] and player_id != bot_id]
        if not candidates:
            candidates = [player_id for player_id in alive if player_id not in state["investigated"]]
    elif action_type == "special_election":
        candidates = [player_id for player_id in alive if player_id != bot_id]
    else:
        candidates = list(alive)
    if not candidates:
        return None
    if role == "fascist":
        hitler = next((player_id for player_id in candidates
                       if state["players"][player_id]["role"] == "hitler"), None)
        if action_type == "special_election" and hitler:
            return hitler
        others = [player_id for player_id in candidates if player_id not in allies and player_id != bot_id]
        pool = others or candidates
        return min(pool, key=lambda player_id: scores[player_id])
    confirmed = next((record["target"] for record in state["investigations"].get(bot_id, [])
                      if record["party"] == "fascist" and record["target"] in candidates), None)
    if action_type == "execute" and confirmed:
        return confirmed
    pool = [player_id for player_id in candidates if player_id != bot_id] or candidates
    if action_type == "special_election":
        return min(pool, key=lambda player_id: scores[player_id])
    return max(pool, key=lambda player_id: scores[player_id])


class SecretHitlerGame:
    game_id = GAME_ID
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS
    SERVER_HOOKS = GameServerHooks(
        hide_bot_activity=True,
        bot_action_visibility=_public_bot_action,
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        save_download_message="This Secret Hitler game is still active. Reconnect to the existing room.",
        deserialize_on_load=True,
        restore_for_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not Draft7Validator(CONFIG_SCHEMA).is_valid({} if config is None else config):
            raise ValueError("Invalid Secret Hitler configuration.")
        if not MIN_PLAYERS <= len(players) <= MAX_PLAYERS:
            raise ValueError("Secret Hitler needs 5-10 players.")
        players = sorted(players, key=lambda player: player.get("seat", 0))
        ids = [player["player_id"] for player in players]
        if any(not isinstance(player_id, str) or not player_id for player_id in ids) or len(set(ids)) != len(ids):
            raise ValueError("Player IDs must be unique nonempty strings.")
        liberal, fascist = ROLE_DISTRIBUTION[len(ids)]
        roles = ["liberal"] * liberal + ["fascist"] * fascist + ["hitler"]
        random.shuffle(roles)
        deck = ["liberal"] * LIBERAL_TILES + ["fascist"] * FASCIST_TILES
        random.shuffle(deck)
        return {
            "game_id": GAME_ID, "version": 1, "game_token": secrets.token_hex(16),
            "window_id": 0, "revision": 0, "config": {},
            "turn_order": ids,
            "players": {player["player_id"]: {
                "name": player.get("name") or player["player_id"],
                "role": role, "alive": True,
            } for player, role in zip(players, roles)},
            "phase": "night", "current_turn": None, "round": 0,
            "president": random.choice(ids), "chancellor": None,
            "last_elected": None, "ballots": {}, "hand": [],
            "liberal_policies": 0, "fascist_policies": 0, "election_tracker": 0,
            "draw_pile": deck, "discard_pile": [],
            "veto_requested": False, "power": None, "review": None,
            "special_election": None, "rotation_anchor": None,
            "investigated": [], "investigations": {}, "peeks": {},
            "not_hitler": [], "ready": [],
            "last_vote": None, "last_policy": None,
            "vote_history": [], "policy_history": [], "power_history": [], "log": [],
            "winning_team": None, "win_reason": None, "winner": [], "game_over": False,
        }

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        player = state["players"].get(player_id)
        if state["game_over"] or not player:
            return []
        phase = state["phase"]
        if phase == "night":
            return ["ready"] if player_id not in state["ready"] else []
        if phase == "nomination":
            return ["nominate"] if player_id == state["president"] else []
        if phase == "election":
            return ["vote"] if player["alive"] and player_id not in state["ballots"] else []
        if phase == "review":
            return ["next_round"] if player["alive"] and player_id not in state["ready"] else []
        if phase == "legislative_president":
            return ["discard"] if player_id == state["president"] else []
        if phase == "legislative_chancellor":
            if player_id != state["chancellor"]:
                return []
            return ["enact", "veto"] if state["fascist_policies"] >= VETO_UNLOCK else ["enact"]
        if phase == "veto_response":
            return ["veto_response"] if player_id == state["president"] else []
        if phase in ("power_investigate", "power_special_election", "power_execute", "power_peek"):
            if player_id != state["president"]:
                return []
            return {"power_investigate": ["investigate"], "power_special_election": ["special_election"],
                    "power_execute": ["execute"], "power_peek": ["acknowledge"]}[phase]
        if phase == "final_review":
            return ["confirm_end"] if player_id not in state["ready"] else []
        return []

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if state["game_over"]:
            return [], "The game is already over."
        if not isinstance(action, dict) or not _ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action payload."
        if action["game_token"] != state["game_token"]:
            return [], "This game token is out of date. Refresh and try again."
        if action["window_id"] != state["window_id"]:
            return [], "This step has already moved on. Refresh and try again."
        if player_id not in state["players"]:
            return [], "Unknown player."
        kind = action["type"]
        if kind not in SecretHitlerGame.get_legal_actions(state, player_id):
            return [], "That action is not available right now."

        if kind == "ready":
            state["ready"].append(player_id)
            if _all_ready(state, _alive(state)):
                state["ready"] = []
                state["round"] = 1
                _log(state, "所有玩家已确认身份。总统候选人 "
                            f"{_name(state, state['president'])} 提名总理候选人。",
                     f"Everyone confirmed their role. Presidential Candidate "
                     f"{_name(state, state['president'])} nominates a Chancellor Candidate.")
                _begin_nomination(state)
        elif kind == "nominate":
            target = action.get("target")
            if target not in eligible_chancellors(state):
                return [], "Choose an eligible Chancellor candidate."
            state["chancellor"] = target
            state["ballots"] = {}
            _log(state, f"总统候选人 {_name(state, player_id)} 提名 {_name(state, target)} 为总理候选人。",
                 f"Presidential Candidate {_name(state, player_id)} nominated {_name(state, target)} "
                 f"for Chancellor.")
            _phase(state, "election")
        elif kind == "vote":
            choice = action.get("choice")
            if choice not in ("ja", "nein"):
                return [], "Vote Ja or Nein."
            state["ballots"][player_id] = choice
            if all(voter in state["ballots"] for voter in _alive(state)):
                _resolve_election(state)
        elif kind == "next_round":
            state["ready"].append(player_id)
            if _all_ready(state, _alive(state)):
                _advance_review(state)
        elif kind == "discard":
            index = action.get("index")
            if type(index) is not int or not 0 <= index < 3:
                return [], "Choose one of the three Policy tiles."
            state["discard_pile"].append(state["hand"].pop(index))
            _phase(state, "legislative_chancellor", state["chancellor"])
        elif kind == "enact":
            index = action.get("index")
            if type(index) is not int or not 0 <= index < 2:
                return [], "Choose one of the two Policy tiles."
            policy = state["hand"][index]
            state["discard_pile"].append(state["hand"][1 - index])
            state["hand"] = []
            _enact_policy(state, policy, source="government")
        elif kind == "veto":
            state["veto_requested"] = True
            _log(state, f"总理 {_name(state, player_id)} 请求否决本届议程。",
                 f"Chancellor {_name(state, player_id)} asked to veto the agenda.")
            _phase(state, "veto_response", state["president"])
        elif kind == "veto_response":
            accept = action.get("accept")
            if not isinstance(accept, bool):
                return [], "Accept or refuse the veto."
            if not accept:
                state["veto_requested"] = False
                _log(state, f"总统 {_name(state, player_id)} 拒绝否决，总理必须颁布一张政策。",
                     f"President {_name(state, player_id)} refused the veto. The Chancellor must enact a Policy.")
                _phase(state, "legislative_chancellor", state["chancellor"])
            else:
                state["discard_pile"].extend(state["hand"])
                state["hand"] = []
                state["veto_requested"] = False
                state["election_tracker"] += 1
                _log(state, f"总统 {_name(state, player_id)} 同意否决，两张政策被弃掉"
                            f"（选举计轨 {state['election_tracker']}/3）。",
                     f"President {_name(state, player_id)} agreed to the veto. Both Policies were discarded "
                     f"(election tracker {state['election_tracker']}/3).")
                _enter_review(state, "veto", {"accepted": True})
        elif kind == "investigate":
            target = action.get("target")
            if target not in _alive(state) or target in state["investigated"]:
                return [], "Choose a living player who has not been investigated."
            state["investigated"].append(target)
            state["investigations"].setdefault(player_id, []).append({
                "round": state["round"], "target": target,
                "party": _party(state["players"][target]["role"]),
            })
            state["power_history"].append({"round": state["round"], "power": "investigate",
                                           "president": player_id, "target": target})
            _log(state, f"总统 {_name(state, player_id)} 调查了 {_name(state, target)} 的党籍（结果仅总统可见）。",
                 f"President {_name(state, player_id)} investigated {_name(state, target)}'s party "
                 f"(only the President sees the result).")
            state["power"] = None
            _enter_review(state, "power", {"power": "investigate", "president": player_id, "target": target})
        elif kind == "special_election":
            target = action.get("target")
            if target not in _alive(state) or target == player_id:
                return [], "Choose another living player for the Special Election."
            state["special_election"] = {"next": target, "caller": player_id}
            state["power_history"].append({"round": state["round"], "power": "special_election",
                                           "president": player_id, "target": target})
            _log(state, f"总统 {_name(state, player_id)} 召集特别选举，指定 {_name(state, target)} 为下一任总统候选人。",
                 f"President {_name(state, player_id)} called a Special Election and named "
                 f"{_name(state, target)} as the next Presidential Candidate.")
            state["power"] = None
            _enter_review(state, "power", {"power": "special_election", "president": player_id, "target": target})
        elif kind == "execute":
            target = action.get("target")
            if target not in _alive(state):
                return [], "Choose a living player to execute."
            state["players"][target]["alive"] = False
            state["ready"] = [ready_id for ready_id in state["ready"] if ready_id != target]
            state["ballots"].pop(target, None)
            state["power_history"].append({"round": state["round"], "power": "execute",
                                           "president": player_id, "target": target})
            state["power"] = None
            if state["players"][target]["role"] == "hitler":
                _log(state, f"总统 {_name(state, player_id)} 处决了 {_name(state, target)}，"
                            "被处决者正是希特勒。",
                     f"President {_name(state, player_id)} executed {_name(state, target)}, who was Hitler.")
                _finish(state, "liberal", "hitler_executed")
            else:
                _log(state, f"总统 {_name(state, player_id)} 处决了 {_name(state, target)}。"
                            "被处决者的身份不公开。",
                     f"President {_name(state, player_id)} executed {_name(state, target)}. "
                     f"Their role stays hidden.")
                _enter_review(state, "power", {"power": "execute", "president": player_id, "target": target})
        elif kind == "acknowledge":
            _log(state, f"总统 {_name(state, player_id)} 预览了牌堆顶的三张政策。",
                 f"President {_name(state, player_id)} peeked at the top three Policies.")
            state["power"] = None
            _enter_review(state, "power", {"power": "peek", "president": player_id})
        elif kind == "confirm_end":
            state["ready"].append(player_id)
            if _all_ready(state, state["turn_order"]):
                state["ready"] = []
                state["game_over"] = True
                _phase(state, "game_over")
        state["revision"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        legal = SecretHitlerGame.get_legal_actions(state, viewer_id)
        reveal = state["phase"] in REVEALED_PHASES
        count = len(state["turn_order"])
        alive = _alive(state)
        eligible = eligible_chancellors(state)
        limited = term_limited(state)
        liberal_count, fascist_count = ROLE_DISTRIBUTION[count]
        view = {key: copy.deepcopy(state[key]) for key in _PUBLIC_KEYS}
        view.update(
            you=viewer_id, legal_actions=legal, current_turn=state["current_turn"],
            player_count=count,
            role_counts={"liberal": liberal_count, "fascist": fascist_count, "hitler": 1},
            powers_layout=list(fascist_powers(count)),
            veto_unlocked=state["fascist_policies"] >= VETO_UNLOCK,
            hitler_zone=state["fascist_policies"] >= HITLER_ZONE,
            liberal_target=LIBERAL_TARGET, fascist_target=FASCIST_TARGET,
            draw_count=len(state["draw_pile"]), discard_count=len(state["discard_pile"]),
            hand_count=len(state["hand"]),
            eligible_chancellors=eligible, term_limited=limited,
            submitted=[player_id for player_id in state["turn_order"] if player_id in state["ballots"]],
            ready_count=len(state["ready"]), alive_count=len(alive),
            targets={
                "nominate": eligible,
                "investigate": [player_id for player_id in alive if player_id not in state["investigated"]],
                "special_election": [player_id for player_id in alive if player_id != state["president"]],
                "execute": list(alive),
            },
            role_info=copy.deepcopy(ROLE_INFO), party_info=copy.deepcopy(PARTY_INFO),
            power_info=copy.deepcopy(POWER_INFO),
            players=[{
                "player_id": player_id, "name": state["players"][player_id]["name"], "seat": index + 1,
                "alive": state["players"][player_id]["alive"],
                "is_president": player_id == state["president"],
                "is_chancellor": player_id == state["chancellor"],
                "term_limited": player_id in limited,
                "eligible": player_id in eligible,
                "voted": player_id in state["ballots"],
                "ready": player_id in state["ready"],
                "not_hitler": player_id in state["not_hitler"],
                "investigated": player_id in state["investigated"],
                "role": state["players"][player_id]["role"] if reveal else None,
                "party": _party(state["players"][player_id]["role"]) if reveal else None,
            } for index, player_id in enumerate(state["turn_order"])],
            own=None,
        )
        own = state["players"].get(viewer_id)
        if own:
            phase = state["phase"]
            hand: List[str] = []
            if phase == "legislative_president" and viewer_id == state["president"]:
                hand = list(state["hand"])
            elif phase == "legislative_chancellor" and viewer_id == state["chancellor"]:
                hand = list(state["hand"])
            elif phase == "veto_response" and viewer_id in (state["president"], state["chancellor"]):
                hand = list(state["hand"])
            view["own"] = {
                "role": own["role"], "party": _party(own["role"]), "alive": own["alive"],
                "teammates": _teammates(state, viewer_id),
                "hand": hand,
                "investigations": copy.deepcopy(state["investigations"].get(viewer_id, [])),
                "peeks": copy.deepcopy(state["peeks"].get(viewer_id, [])),
            }
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = SecretHitlerGame.get_legal_actions(state, bot_id)
        kind = legal[0] if legal else None
        if kind is None:
            return None
        if state["phase"] == "legislative_chancellor" and "veto" in legal and _bot_wants_veto(state, bot_id):
            kind = "veto"
        action = {"type": kind, "game_token": state["game_token"], "window_id": state["window_id"]}
        if kind == "nominate":
            target = _bot_nominate(state, bot_id)
            if target is None:
                return None
            action["target"] = target
        elif kind == "vote":
            action["choice"] = _bot_vote(state, bot_id)
        elif kind == "discard":
            action["index"] = _bot_discard(state, bot_id)
        elif kind == "enact":
            action["index"] = _bot_enact(state, bot_id)
        elif kind == "veto_response":
            action["accept"] = _bot_accepts_veto(state, bot_id)
        elif kind in ("investigate", "special_election", "execute"):
            target = _bot_target(state, bot_id, kind)
            if target is None:
                return None
            action["target"] = target
        return action

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        state = copy.deepcopy(payload)
        try:
            if state["game_id"] != GAME_ID or state["version"] != 1:
                raise ValueError("Invalid Secret Hitler save version.")
            order = state["turn_order"]
            if (not isinstance(order, list) or not MIN_PLAYERS <= len(order) <= MAX_PLAYERS
                    or len(set(order)) != len(order) or set(state["players"]) != set(order)):
                raise ValueError("Invalid saved players.")
            ids = set(order)
            if state["phase"] not in PHASES:
                raise ValueError("Invalid saved phase.")
            for player in state["players"].values():
                if (not isinstance(player["name"], str) or player["role"] not in ROLE_INFO
                        or type(player["alive"]) is not bool):
                    raise ValueError("Invalid saved player record.")
            if state["president"] not in ids:
                raise ValueError("Invalid saved President.")
            if state["chancellor"] is not None and state["chancellor"] not in ids:
                raise ValueError("Invalid saved Chancellor.")
            for key, minimum, maximum in (("window_id", 0, None), ("revision", 0, None), ("round", 0, None),
                                          ("liberal_policies", 0, LIBERAL_TARGET),
                                          ("fascist_policies", 0, FASCIST_TARGET),
                                          ("election_tracker", 0, CHAOS_LIMIT)):
                value = state[key]
                if type(value) is not int or value < minimum or (maximum is not None and value > maximum):
                    raise ValueError("Invalid saved counters.")
            for key in ("draw_pile", "discard_pile", "hand"):
                tiles = state[key]
                if not isinstance(tiles, list) or any(tile not in ("liberal", "fascist") for tile in tiles):
                    raise ValueError("Invalid saved Policy tiles.")
            if len(state["draw_pile"]) + len(state["discard_pile"]) + len(state["hand"]) + (
                state["liberal_policies"] + state["fascist_policies"]) != LIBERAL_TILES + FASCIST_TILES:
                raise ValueError("Saved Policy tiles do not add up to the deck.")
            elected = state["last_elected"]
            if elected is not None and (not isinstance(elected, dict)
                                        or elected.get("president") not in ids
                                        or elected.get("chancellor") not in ids):
                raise ValueError("Invalid saved government.")
            special = state["special_election"]
            if special is not None and (not isinstance(special, dict)
                                        or special.get("next") not in ids or special.get("caller") not in ids):
                raise ValueError("Invalid saved Special Election.")
            if state["rotation_anchor"] is not None and state["rotation_anchor"] not in ids:
                raise ValueError("Invalid saved rotation anchor.")
            ballots = state["ballots"]
            if (not isinstance(ballots, dict) or not set(ballots) <= ids
                    or any(choice not in ("ja", "nein") for choice in ballots.values())):
                raise ValueError("Invalid saved ballots.")
            for key in ("ready", "investigated", "not_hitler", "winner"):
                value = state[key]
                if not isinstance(value, list) or len(value) != len(set(value)) or not set(value) <= ids:
                    raise ValueError("Invalid saved player list.")
            for key in ("vote_history", "policy_history", "power_history", "log"):
                if not isinstance(state[key], list):
                    raise ValueError("Invalid saved history.")
            for key in ("investigations", "peeks"):
                if not isinstance(state[key], dict) or not set(state[key]) <= ids:
                    raise ValueError("Invalid saved private records.")
            for records in state["investigations"].values():
                if not isinstance(records, list) or any(
                    record["target"] not in ids or record["party"] not in ("liberal", "fascist")
                    for record in records
                ):
                    raise ValueError("Invalid saved investigation records.")
            if type(state["game_over"]) is not bool or state["game_over"] != (state["phase"] == "game_over"):
                raise ValueError("Invalid saved game status.")
            if state["winning_team"] not in (None, "liberal", "fascist") or state["win_reason"] not in (
                    None, *WIN_REASONS):
                raise ValueError("Invalid saved winner.")
            if (state["winning_team"] is None) != (state["phase"] not in REVEALED_PHASES):
                raise ValueError("Invalid saved result phase.")
            if not isinstance(state["game_token"], str) or not state["game_token"]:
                raise ValueError("Invalid saved game token.")
            SecretHitlerGame.get_public_view(state, order[0])
        except (KeyError, TypeError, IndexError, AttributeError) as exc:
            raise ValueError("Invalid Secret Hitler save.") from exc
        return state
