"""World Championship Russian Roulette (赌命大赛): a simultaneous push-your-luck
bluffing game for 2-6 players.

Every round all living players move through the same phases at the same time:
pocket one gun card, spin the rest, bid 0-5 trigger pulls, optionally challenge
a suspected cheater, pull the trigger shot by shot, then score.  A player who
survives scores ``bid + 1``; a player who draws a BANG! loses a team member and
scores nothing for the round.  First to 15 points (strictly highest) or the last
captain standing wins.

Design notes, rule sources and the verified action-card subset live in
designs/task264.md.
"""

import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads(
    (Path(__file__).parent / "assets/russian_roulette/action_cards.json").read_text(encoding="utf-8")
)
ACTION_CARDS: Dict[str, Dict] = {card["id"]: card for card in CATALOG["cards"]}

BLANK = "blank"
BANG = "bang"
WIN_POINTS = 15
TEAM_SIZE = 4
CAPTAIN_INDEX = TEAM_SIZE - 1
MAX_BID = 5
BASE_BLANKS = 6
BASE_BANGS = 1
CHALLENGE_REWARD = 3
LOG_LIMIT = 120

PHASES = (
    "pocket", "spin", "bid", "challenge", "challenge_result", "trigger",
    "round_end", "final_review", "game_over",
)
ACTION_TYPES = (
    "pocket", "ready", "demand_spin", "bid", "challenge", "pass", "continue",
    "pull", "choose_aim", "next_round", "confirm_end", "play_action",
)

CONFIG_SCHEMA = {"type": "object", "properties": {"seed": {"type": "integer"}}, "additionalProperties": False}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": list(ACTION_TYPES)},
        "step": {"type": "integer"},
        "card": {"enum": [BLANK, BANG]},
        "amount": {"type": "integer", "minimum": 0, "maximum": MAX_BID},
        "target": {"type": "string"},
        "action_card": {"type": "string"},
    },
    "required": ["type"],
    "additionalProperties": False,
}


# --- small helpers -------------------------------------------------------


def _generator(state: Dict) -> random.Random:
    generator = random.Random()
    saved = state["random_state"]
    generator.setstate((saved[0], tuple(saved[1]), saved[2]))
    return generator


def _save_generator(state: Dict, generator: random.Random) -> None:
    state["random_state"] = generator.getstate()


def _shuffled(state: Dict, items: List) -> List:
    generator = _generator(state)
    result = list(items)
    generator.shuffle(result)
    _save_generator(state, generator)
    return result


def _log(state: Dict, entry: Dict) -> None:
    state["log"].append({"round": state["round"], **entry})
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


def _fresh_deck(extra_bangs: int) -> List[str]:
    return [BANG] * (BASE_BANGS + extra_bangs) + [BLANK] * BASE_BLANKS


def _alive_ids(state: Dict) -> List[str]:
    """Players that are still in the game (captain alive)."""
    return [pid for pid in state["turn_order"] if not state["players"][pid]["eliminated"]]


def _everyone_in(state: Dict, player_ids: List[str]) -> bool:
    ready = set(state["ready"])
    return all(pid in ready for pid in player_ids)


def _next_victim(player: Dict) -> int:
    """Teammates take the bullet first; the captain goes last."""
    for index in range(CAPTAIN_INDEX):
        if player["characters"][index]:
            return index
    return CAPTAIN_INDEX


def _characters_left(player: Dict) -> int:
    return sum(1 for alive in player["characters"] if alive)


def _draw_action_cards(state: Dict, player_id: str, count: int) -> List[str]:
    player = state["players"][player_id]
    drawn: List[str] = []
    for _ in range(count):
        if not state["action_deck"]:
            if not state["action_discard"]:
                break
            state["action_deck"] = _shuffled(state, state["action_discard"])
            state["action_discard"] = []
        card_id = state["action_deck"].pop()
        player["action_cards"].append(card_id)
        drawn.append(card_id)
    return drawn


def _rebuild_chamber(state: Dict, player: Dict) -> None:
    if player["pocket"] is None:
        return
    remaining = list(player["deck"])
    remaining.remove(player["pocket"])
    player["chamber"] = _shuffled(state, remaining)


def _reset_deck(state: Dict, player_id: str) -> None:
    """A dead teammate restores the gun deck to 6 CLICK + 1 BULLET."""
    player = state["players"][player_id]
    player["extra_bangs"] = 0
    player["deck"] = _fresh_deck(0)
    if player["chamber"] is not None:
        _rebuild_chamber(state, player)


def _add_extra_bang(state: Dict, player_id: str) -> None:
    """A failed challenge puts one more live round into the challenger's gun."""
    player = state["players"][player_id]
    player["extra_bangs"] += 1
    player["deck"].append(BANG)
    if player["chamber"] is not None:
        player["chamber"].append(BANG)
        player["chamber"] = _shuffled(state, player["chamber"])


def _kill_character(state: Dict, player_id: str, cause: str) -> Optional[Dict]:
    """Flip one character tile.  A player that already lost a character this
    round cannot lose another one before the next Pocket Phase."""
    player = state["players"][player_id]
    if player["lost_this_round"] or player["eliminated"]:
        return None
    index = _next_victim(player)
    player["characters"][index] = False
    player["lost_this_round"] = True
    player["stats"]["deaths"] += 1
    is_captain = index == CAPTAIN_INDEX
    info = {"player": player_id, "index": index, "captain": is_captain, "cause": cause}
    if is_captain:
        player["eliminated"] = True
        player["out"] = True
    else:
        info["compensation"] = _draw_action_cards(state, player_id, 1)
        _reset_deck(state, player_id)
    _log(state, {"kind": "death", "player": player_id, "index": index, "captain": is_captain, "cause": cause})
    return info


def _chamber_counts(player: Dict) -> Dict[str, int]:
    if player["chamber"] is None:
        return {BLANK: 0, BANG: 0}
    return {BLANK: player["chamber"].count(BLANK), BANG: player["chamber"].count(BANG)}


def _survival_odds(player: Dict, pulls: int) -> float:
    """Probability of surviving ``pulls`` more trigger pulls from the current chamber."""
    counts = _chamber_counts(player)
    blanks, total = counts[BLANK], counts[BLANK] + counts[BANG]
    odds = 1.0
    for _ in range(pulls):
        if total <= 0:
            return 0.0
        odds *= blanks / total
        blanks -= 1
        total -= 1
    return max(0.0, min(1.0, odds))


# --- round flow ----------------------------------------------------------


def _begin_round(state: Dict) -> None:
    state["round"] += 1
    for pid in state["turn_order"]:
        player = state["players"][pid]
        if player["eliminated"]:
            continue
        player["deck"] = _fresh_deck(player["extra_bangs"])
        player["pocket"] = None
        player["pocket_revealed"] = None
        player["chamber"] = None
        player["bid"] = None
        player["shots"] = []
        player["out"] = False
        player["lost_this_round"] = False
        player["challenge_target"] = None
        player["aim"] = None
        player["air_gun"] = False
        player["stats"]["rounds"] += 1
    state["phase"] = "pocket"
    state["shot"] = 0
    state["ready"] = []
    state["challenge_results"] = []
    state["shot_log"] = None
    state["round_summary"] = None
    state["aim_prompt"] = None
    state["peeks"] = {}
    _log(state, {"kind": "round_start"})


def _spin_chambers(state: Dict) -> None:
    for pid in _alive_ids(state):
        player = state["players"][pid]
        _rebuild_chamber(state, player)
        player["stats"]["cheats"] += 1 if player["pocket"] == BANG else 0
    state["phase"] = "spin"
    state["ready"] = []
    _log(state, {"kind": "spin"})


def _shooters(state: Dict, shot: Optional[int] = None) -> List[str]:
    shot = state["shot"] if shot is None else shot
    return [
        pid for pid in _alive_ids(state)
        if not state["players"][pid]["out"]
        and (state["players"][pid]["bid"] or 0) >= shot
        and state["players"][pid]["chamber"]
    ]


def _resolve_challenges(state: Dict) -> None:
    by_target: Dict[str, List[str]] = {}
    for pid in _alive_ids(state):
        target = state["players"][pid]["challenge_target"]
        if target:
            by_target.setdefault(target, []).append(pid)
    results: List[Dict] = []
    for target, challengers in by_target.items():
        target_player = state["players"][target]
        card = target_player["pocket"]
        target_player["pocket_revealed"] = card
        success = card == BANG
        for challenger in challengers:
            state["players"][challenger]["stats"]["challenges"] += 1
        if success:
            target_player["stats"]["caught"] += 1
            for challenger in challengers:
                reward = _draw_action_cards(state, challenger, CHALLENGE_REWARD)
                state["players"][challenger]["stats"]["challenges_won"] += 1
                _log(state, {"kind": "challenge_won", "player": challenger, "target": target,
                             "reward": len(reward)})
            death = _kill_character(state, target, "challenge")
            target_player["out"] = True
            results.append({"target": target, "challengers": challengers, "card": card,
                            "success": True, "death": death})
        else:
            compensation = _draw_action_cards(state, target, len(challengers))
            for challenger in challengers:
                _add_extra_bang(state, challenger)
                _log(state, {"kind": "challenge_failed", "player": challenger, "target": target})
            results.append({"target": target, "challengers": challengers, "card": card,
                            "success": False, "compensation": len(compensation), "death": None})
    state["challenge_results"] = results
    state["phase"] = "challenge_result"
    state["ready"] = []
    _check_elimination(state)


def _resolve_shot(state: Dict) -> None:
    shot = state["shot"]
    shooters = _shooters(state, shot)
    entries = []
    for pid in shooters:
        player = state["players"][pid]
        if player["air_gun"]:
            player["air_gun"] = False
            player["aim"] = None
            entries.append({"player": pid, "card": None, "air": True, "target": None, "death": None})
            continue
        aim = player["aim"]
        player["aim"] = None
        aimed_at = None
        if aim and aim != pid and state["players"].get(aim, {}).get("chamber"):
            aimed_at = aim
        source_id = aimed_at or pid
        source = state["players"][source_id]
        card = source["chamber"].pop()
        player["shots"].append(card)
        death = None
        if card == BANG:
            source["out"] = True
            death = _kill_character(state, source_id, "trigger" if source_id == pid else "aim")
        elif source_id == pid:
            player["stats"]["pulls_survived"] += 1
        entries.append({"player": pid, "card": card, "air": False, "target": aimed_at, "death": death})
    state["shot_log"] = {"shot": shot, "entries": entries}
    _log(state, {"kind": "shot", "shot": shot,
                 "entries": [{"player": e["player"], "card": e["card"], "target": e["target"]} for e in entries]})
    state["ready"] = []
    state["aim_prompt"] = None
    if _check_elimination(state):
        return
    if _shooters(state, shot + 1):
        state["shot"] = shot + 1
    else:
        _score_round(state)


def _score_round(state: Dict) -> None:
    rows = []
    for pid in state["turn_order"]:
        player = state["players"][pid]
        if player["eliminated"]:
            continue
        survived = not player["lost_this_round"]
        gain = (player["bid"] + 1) if survived and player["bid"] is not None else 0
        player["score"] += gain
        if player["bid"]:
            player["stats"]["points_from_bids"] += gain
        else:
            player["stats"]["points_from_survival"] += gain
        rows.append({
            "player_id": pid,
            "bid": player["bid"],
            "survived": survived,
            "gain": gain,
            "score": player["score"],
            "shots": list(player["shots"]),
            "pocket": player["pocket"],
            "challenged": next((r for r in state["challenge_results"] if r["target"] == pid), None),
        })
    state["round_summary"] = {"round": state["round"], "rows": rows}
    state["history"].append(state["round_summary"])
    state["phase"] = "round_end"
    state["ready"] = []
    _log(state, {"kind": "score", "rows": [{"player": r["player_id"], "gain": r["gain"]} for r in rows]})
    _check_points(state)


def _check_points(state: Dict) -> bool:
    alive = _alive_ids(state)
    if not alive:
        return False
    best = max(state["players"][pid]["score"] for pid in alive)
    if best < WIN_POINTS:
        return False
    leaders = [pid for pid in alive if state["players"][pid]["score"] == best]
    if len(leaders) != 1:
        return False
    _finish(state, leaders, "points")
    return True


def _check_elimination(state: Dict) -> bool:
    alive = _alive_ids(state)
    if len(alive) == 1:
        _finish(state, alive, "last_captain")
        return True
    if len(alive) == 0:
        _finish(state, [], "all_eliminated")
        return True
    return False


def _finish(state: Dict, winners: List[str], reason: str) -> None:
    state["winners"] = list(winners)
    state["end_reason"] = reason
    state["summary"] = {
        "reason": reason,
        "winners": list(winners),
        "rounds": state["round"],
        "rows": [
            {
                "player_id": pid,
                "score": state["players"][pid]["score"],
                "eliminated": state["players"][pid]["eliminated"],
                "characters_left": _characters_left(state["players"][pid]),
                "stats": copy.deepcopy(state["players"][pid]["stats"]),
            }
            for pid in state["turn_order"]
        ],
        "history": copy.deepcopy(state["history"]),
    }
    state["phase"] = "final_review"
    state["ready"] = []
    state["aim_prompt"] = None
    state["game_over"] = False
    _log(state, {"kind": "finish", "winners": list(winners), "reason": reason})


# --- action cards --------------------------------------------------------


def _card_targets(state: Dict, player_id: str, card: Dict) -> List[str]:
    """Legal targets for an action card right now (empty list = no target)."""
    effect = card["effect"]
    kind = effect["kind"]
    alive = _alive_ids(state)
    if kind in ("air_gun", "aim_all"):
        return []
    if kind == "aim_self":
        if player_id not in _shooters(state):
            return []
        return [pid for pid in alive if pid != player_id]
    if kind == "peek_deck":
        scope = card.get("target", "self")
        candidates = [player_id] if scope == "self" else [pid for pid in alive if pid != player_id]
        return [pid for pid in candidates if state["players"][pid]["chamber"]]
    if kind == "raise_bid":
        return [
            pid for pid in alive
            if pid != player_id and not state["players"][pid]["out"]
            and state["players"][pid]["bid"] is not None
            and state["players"][pid]["bid"] < MAX_BID
        ]
    return []


def playable_action_cards(state: Dict, player_id: str) -> List[str]:
    """Action cards in hand that may be played in the current phase."""
    player = state["players"][player_id]
    if player["eliminated"] or player["out"] or state["game_over"]:
        return []
    phase = state["phase"]
    prompt = state["aim_prompt"]
    if prompt and player_id in prompt["pending"]:
        return []
    playable = []
    for card_id in player["action_cards"]:
        card = ACTION_CARDS.get(card_id)
        if card is None or phase not in card["phases"]:
            continue
        kind = card["effect"]["kind"]
        if kind in ("air_gun", "aim_self") and player_id not in _shooters(state):
            continue
        if kind in ("aim_self", "peek_deck", "raise_bid") and not _card_targets(state, player_id, card):
            continue
        playable.append(card_id)
    return playable


def _apply_action_card(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    card_id = action.get("action_card")
    card = ACTION_CARDS.get(card_id)
    player = state["players"][player_id]
    if card is None or card_id not in player["action_cards"]:
        return "That action card is not in your hand"
    if state["phase"] not in card["phases"]:
        return "That action card cannot be used in this phase"
    effect = card["effect"]
    kind = effect["kind"]
    targets = _card_targets(state, player_id, card)
    target = action.get("target")
    if kind in ("aim_self", "peek_deck", "raise_bid"):
        if not targets:
            return "That action card has no valid target right now"
        if target not in targets:
            return "Choose a valid target"
    player["action_cards"].remove(card_id)
    state["action_discard"].append(card_id)
    detail: Dict = {"card": card_id, "player": player_id, "target": target}
    if kind == "air_gun":
        player["air_gun"] = True
        player["aim"] = None
    elif kind == "aim_self":
        player["aim"] = target
        player["air_gun"] = False
    elif kind == "aim_all":
        shooters = _shooters(state)
        for pid in shooters:
            state["players"][pid]["air_gun"] = False
        state["aim_prompt"] = {"owner": player_id, "shot": state["shot"], "pending": shooters, "choices": {}}
    elif kind == "peek_deck":
        # The chamber is a stack: the last card is the next one to be flipped.
        top_first = list(reversed(state["players"][target]["chamber"] or []))
        count = int(effect.get("count", 0))
        seen = top_first[:count] if count else top_first
        state["peeks"].setdefault(player_id, []).append(
            {"card": card_id, "target": target, "cards": seen, "round": state["round"]}
        )
        detail["seen"] = len(seen)
    elif kind == "raise_bid":
        state["players"][target]["bid"] += int(effect.get("amount", 1))
        detail["bid"] = state["players"][target]["bid"]
    else:
        return "Unknown action card effect"
    state["last_card"] = detail
    _log(state, {"kind": "action_card", **detail})
    return None


def _public_aim_prompt(state: Dict, viewer_id: str) -> Optional[Dict]:
    """Simultaneous aim choices stay hidden until every shooter has chosen."""
    prompt = state["aim_prompt"]
    if not prompt:
        return None
    return {
        "owner": prompt["owner"],
        "shot": prompt["shot"],
        "pending": list(prompt["pending"]),
        "mine": prompt["choices"].get(viewer_id),
    }


def _resolve_aim_prompt(state: Dict) -> None:
    prompt = state["aim_prompt"]
    if not prompt:
        return
    for pid, target in prompt["choices"].items():
        state["players"][pid]["aim"] = target
    state["aim_prompt"] = None
    _log(state, {"kind": "aims", "owner": prompt["owner"],
                 "choices": {pid: prompt["choices"][pid] for pid in prompt["pending"]}})


# --- action handling -----------------------------------------------------


def _apply(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    kind = action["type"]
    if kind == "play_action":
        return _apply_action_card(state, player_id, action)
    if kind == "pocket":
        card = action.get("card")
        if card not in (BLANK, BANG) or card not in player["deck"]:
            return "Choose one of your own gun cards"
        player["pocket"] = card
        state["ready"].append(player_id)
        if _everyone_in(state, _alive_ids(state)):
            _spin_chambers(state)
        return None
    if kind == "ready":
        state["ready"].append(player_id)
        if _everyone_in(state, _alive_ids(state)):
            state["phase"] = "bid"
            state["ready"] = []
        return None
    if kind == "demand_spin":
        target = action.get("target")
        if target not in _alive_ids(state) or target == player_id:
            return "Choose another living player"
        target_player = state["players"][target]
        target_player["chamber"] = _shuffled(state, target_player["chamber"] or [])
        _log(state, {"kind": "demand_spin", "player": player_id, "target": target})
        return None
    if kind == "bid":
        amount = action.get("amount")
        if not isinstance(amount, int) or not 0 <= amount <= MAX_BID:
            return f"Bid between 0 and {MAX_BID}"
        player["bid"] = amount
        state["ready"].append(player_id)
        if _everyone_in(state, _alive_ids(state)):
            state["phase"] = "challenge"
            state["ready"] = []
            _log(state, {"kind": "bids", "bids": {pid: state["players"][pid]["bid"] for pid in _alive_ids(state)}})
        return None
    if kind in ("challenge", "pass"):
        target = action.get("target") if kind == "challenge" else None
        if kind == "challenge":
            if target not in _alive_ids(state) or target == player_id:
                return "Challenge another living player"
        player["challenge_target"] = target
        state["ready"].append(player_id)
        if _everyone_in(state, _alive_ids(state)):
            _resolve_challenges(state)
        return None
    if kind == "continue":
        state["ready"].append(player_id)
        if _everyone_in(state, _alive_ids(state)):
            state["ready"] = []
            state["shot"] = 1
            if not _shooters(state):
                _score_round(state)
            else:
                state["phase"] = "trigger"
                _log(state, {"kind": "trigger_start"})
        return None
    if kind == "choose_aim":
        prompt = state["aim_prompt"]
        target = action.get("target")
        if target not in state["players"] or state["players"][target]["eliminated"]:
            return "Choose a living player to aim at"
        prompt["choices"][player_id] = target
        if all(pid in prompt["choices"] for pid in prompt["pending"]):
            _resolve_aim_prompt(state)
        return None
    if kind == "pull":
        state["ready"].append(player_id)
        if _everyone_in(state, _shooters(state)):
            _resolve_shot(state)
        return None
    if kind == "next_round":
        state["ready"].append(player_id)
        if _everyone_in(state, _alive_ids(state)):
            _begin_round(state)
        return None
    if kind == "confirm_end":
        if player_id not in state["ready"]:
            state["ready"].append(player_id)
        if _everyone_in(state, list(state["turn_order"])):
            state["phase"] = "game_over"
            state["game_over"] = True
        return None
    return "Unknown action"


class RussianRouletteGame:
    game_id = "russian_roulette"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility=frozenset({"pocket", "bid", "play_action"}),
        run_bots_on_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 6

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = config or {}
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config):
            raise ValueError("World Championship Russian Roulette received an invalid configuration")
        if not RussianRouletteGame.min_players <= len(players) <= RussianRouletteGame.max_players:
            raise ValueError("World Championship Russian Roulette needs 2-6 players")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        action_deck: List[str] = []
        for card in CATALOG["cards"]:
            action_deck.extend([card["id"]] * int(card.get("copies", 1)))
        generator.shuffle(action_deck)
        state = {
            "game_id": RussianRouletteGame.game_id,
            "config": copy.deepcopy(config),
            "player_meta": copy.deepcopy(players),
            "turn_order": [player["player_id"] for player in players],
            "players": {},
            "round": 0,
            "phase": "pocket",
            "shot": 0,
            "ready": [],
            "challenge_results": [],
            "shot_log": None,
            "round_summary": None,
            "history": [],
            "summary": None,
            "winners": [],
            "end_reason": None,
            "peeks": {},
            "aim_prompt": None,
            "last_card": None,
            "action_deck": action_deck,
            "action_discard": [],
            "log": [],
            "step": 0,
            "game_over": False,
            "random_state": generator.getstate(),
        }
        for meta in players:
            state["players"][meta["player_id"]] = {
                "score": 0,
                "characters": [True] * TEAM_SIZE,
                "eliminated": False,
                "deck": _fresh_deck(0),
                "extra_bangs": 0,
                "pocket": None,
                "pocket_revealed": None,
                "chamber": None,
                "bid": None,
                "shots": [],
                "out": False,
                "lost_this_round": False,
                "challenge_target": None,
                "aim": None,
                "air_gun": False,
                "action_cards": [],
                "stats": {
                    "rounds": 0, "deaths": 0, "cheats": 0, "caught": 0, "challenges": 0,
                    "challenges_won": 0, "pulls_survived": 0, "points_from_bids": 0,
                    "points_from_survival": 0,
                },
            }
        for meta in players:
            _draw_action_cards(state, meta["player_id"], 1)
        _begin_round(state)
        return state

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state.get("game_over"):
            return []
        player = state["players"][player_id]
        phase = state["phase"]
        if phase == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if player["eliminated"]:
            return []
        prompt = state["aim_prompt"]
        if prompt and player_id in prompt["pending"]:
            return ["choose_aim"]
        actions: List[str] = []
        if player_id not in state["ready"]:
            if phase == "pocket":
                actions = ["pocket"]
            elif phase == "spin":
                actions = ["ready", "demand_spin"]
            elif phase == "bid":
                actions = ["bid"]
            elif phase == "challenge":
                actions = ["challenge", "pass"]
            elif phase == "challenge_result":
                actions = ["continue"]
            elif phase == "trigger":
                actions = ["pull"] if player_id in _shooters(state) else []
            elif phase == "round_end":
                actions = ["next_round"]
        if phase in PHASES[:7] and playable_action_cards(state, player_id):
            actions.append("play_action")
        return actions

    @staticmethod
    def get_options(state: Dict, player_id: str) -> Dict:
        """Structured choices for the browser, mirroring get_legal_actions."""
        if player_id not in state["players"]:
            return {}
        player = state["players"][player_id]
        phase = state["phase"]
        prompt = state["aim_prompt"]
        options: Dict = {
            "pocket": {
                "cards": sorted(set(player["deck"]), key=lambda card: card != BANG),
                "deck": {BLANK: player["deck"].count(BLANK), BANG: player["deck"].count(BANG)},
            },
            "bids": list(range(0, MAX_BID + 1)),
            "targets": [pid for pid in _alive_ids(state) if pid != player_id],
            "spin_targets": [
                pid for pid in _alive_ids(state)
                if pid != player_id and state["players"][pid]["chamber"] is not None
            ],
            "aim_targets": [pid for pid in _alive_ids(state)] if prompt else [],
            "aim_prompt": _public_aim_prompt(state, player_id),
            "action_cards": [
                {
                    "id": card_id,
                    "playable": card_id in playable_action_cards(state, player_id),
                    "targets": _card_targets(state, player_id, ACTION_CARDS[card_id])
                    if card_id in ACTION_CARDS else [],
                }
                for card_id in player["action_cards"]
            ],
        }
        if phase == "trigger":
            options["shot"] = state["shot"]
            options["shooters"] = _shooters(state)
        return options

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict,
                     rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        kind = action["type"]
        if kind not in RussianRouletteGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        if kind == "pocket" and action.get("card") is None:
            return [], "Choose a gun card to pocket"
        if kind == "bid" and action.get("amount") is None:
            return [], "Choose a bid"
        if kind in ("challenge", "demand_spin", "choose_aim") and not action.get("target"):
            return [], "Choose a player"
        if kind == "play_action" and not action.get("action_card"):
            return [], "Choose an action card"
        extra_fields = {
            "pocket": {"card"}, "bid": {"amount"}, "challenge": {"target"},
            "demand_spin": {"target"}, "choose_aim": {"target"},
            "play_action": {"action_card", "target"},
        }.get(kind, set())
        if set(action) - ({"type", "step"} | extra_fields):
            return [], "Unexpected action fields"
        snapshot = copy.deepcopy(state)
        error = _apply(state, player_id, action)
        if error:
            # Action cards leave the hand before their effect resolves; undo a
            # rejected play so the card is not silently lost.
            state.clear()
            state.update(snapshot)
            return [], error
        state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        reveal_pockets = state["phase"] in ("final_review", "game_over")
        reveal_bids = state["phase"] in PHASES[3:]
        prompt = state["aim_prompt"]
        players = []
        for meta in state["player_meta"]:
            pid = meta["player_id"]
            player = state["players"][pid]
            own = pid == viewer_id
            entry = {
                **copy.deepcopy(meta),
                "score": player["score"],
                "characters": list(player["characters"]),
                "characters_left": _characters_left(player),
                "eliminated": player["eliminated"],
                "out": player["out"],
                "extra_bangs": player["extra_bangs"],
                "deck_size": len(player["deck"]),
                "pocketed": player["pocket"] is not None,
                "pocket": player["pocket"] if own or reveal_pockets else player["pocket_revealed"],
                "pocket_revealed": player["pocket_revealed"],
                "chamber": _chamber_counts(player) if own else None,
                "bid": player["bid"] if reveal_bids or own else None,
                "shots": list(player["shots"]),
                "challenge_target": player["challenge_target"] if state["phase"] != "challenge" else None,
                "aim": player["aim"],
                "air_gun": player["air_gun"],
                "aim_pending": bool(prompt and pid in prompt["pending"]),
                "aim_chosen": bool(prompt and pid in prompt["choices"]),
                "action_cards": list(player["action_cards"]) if own else [],
                "action_card_count": len(player["action_cards"]),
                "ready": pid in state["ready"],
                "survival": {str(n): round(_survival_odds(player, n), 4) for n in range(0, MAX_BID + 1)}
                if own and player["chamber"] is not None else None,
                "stats": copy.deepcopy(player["stats"]),
            }
            players.append(entry)
        history = copy.deepcopy(state["history"])
        if not reveal_pockets:
            for row in history:
                for entry in row["rows"]:
                    entry.pop("pocket", None)
        summary = copy.deepcopy(state["summary"])
        if summary and not reveal_pockets:
            for row in summary.get("history", []):
                for entry in row["rows"]:
                    entry.pop("pocket", None)
        return {
            "game_id": state["game_id"],
            "phase": state["phase"],
            "round": state["round"],
            "shot": state["shot"],
            "step": state["step"],
            "you": viewer_id,
            "legal_actions": RussianRouletteGame.get_legal_actions(state, viewer_id),
            "options": RussianRouletteGame.get_options(state, viewer_id),
            "win_points": WIN_POINTS,
            "captain_index": CAPTAIN_INDEX,
            "ready": list(state["ready"]),
            "shooters": _shooters(state) if state["phase"] == "trigger" else [],
            "aim_prompt": _public_aim_prompt(state, viewer_id),
            "action_deck_count": len(state["action_deck"]),
            "last_card": copy.deepcopy(state["last_card"]),
            "peeks": copy.deepcopy(state["peeks"].get(viewer_id, [])),
            "players": players,
            "challenge_results": copy.deepcopy(state["challenge_results"]),
            "shot_log": copy.deepcopy(state["shot_log"]),
            "round_summary": copy.deepcopy(state["round_summary"]) if state["phase"] == "round_end" else None,
            "history": history,
            "summary": summary,
            "winners": list(state["winners"]),
            "end_reason": state["end_reason"],
            "game_over": state["game_over"],
            "catalog": {"action_cards": copy.deepcopy(CATALOG["cards"])},
            "log": copy.deepcopy(state["log"]),
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        from game.russian_roulette_ai import choose_action

        return choose_action(state, bot_id)

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
