"""Camel Up (骆驼大赛) — second-edition base rules for 3–5 players.

Rules follow the official eggertspiele rulebook (Camel Up, 2nd edition, 2018).
Interpretive decisions, the bot design and the omitted 6–8 player partnership
rule are documented in designs/task234.md.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


DATA = json.loads((Path(__file__).parent / "assets/camel_up/data.json").read_text(encoding="utf-8"))
TRACK_LENGTH = int(DATA["track_length"])
RACING_CAMELS = [entry["id"] for entry in DATA["racing_camels"]]
CRAZY_CAMELS = [entry["id"] for entry in DATA["crazy_camels"]]
CAMELS = RACING_CAMELS + CRAZY_CAMELS
CAMEL_INFO = {entry["id"]: entry for entry in DATA["racing_camels"] + DATA["crazy_camels"]}
RACING_SET = frozenset(RACING_CAMELS)
CRAZY_SET = frozenset(CRAZY_CAMELS)
TICKET_VALUES = [int(value) for value in DATA["ticket_values"]]
FINISH_PAYOUTS = [int(value) for value in DATA["finish_payouts"]]
PYRAMID_TICKETS = int(DATA["pyramid_tickets"])
STARTING_COINS = int(DATA["starting_coins"])
DICE_FACES = [int(value) for value in DATA["dice_faces"]]
GREY_FACES = [(entry["camel"], int(entry["value"])) for entry in DATA["grey_faces"]]
DICE_IDS = RACING_CAMELS + ["grey"]
LOG_LIMIT = 60

# Bot simulation budget. Small enough to stay well under a second per move.
BOT_LEG_SIMS = 90
BOT_RACE_SIMS = 60
BOT_LAST_ROLL_SIMS = 24
BOT_TILE_SIMS = 16
BOT_TILE_SPACES = 10

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"seed": {"type": ["integer", "null"]}},
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "required": ["type", "revision"],
    "properties": {
        "type": {"enum": ["bet_ticket", "spectator", "pyramid", "finish_bet", "continue", "confirm_end"]},
        "revision": {"type": "integer", "minimum": 0},
        "camel": {"enum": RACING_CAMELS},
        "space": {"type": "integer", "minimum": 2, "maximum": TRACK_LENGTH},
        "side": {"enum": ["cheer", "boo"]},
        "pile": {"enum": ["winner", "loser"]},
    },
    "additionalProperties": False,
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


def _key(space: int) -> str:
    return str(space)


def _locate(stacks: Dict[str, List[str]]) -> Dict[str, Tuple[int, int]]:
    """Map every camel to (space, height in the stack, 0 = bottom)."""
    found: Dict[str, Tuple[int, int]] = {}
    for key, camels in stacks.items():
        space = int(key)
        for height, camel in enumerate(camels):
            found[camel] = (space, height)
    return found


def _ranking(stacks: Dict[str, List[str]]) -> List[str]:
    """Racing camels from first to last. Crazy camels never count."""
    found = _locate(stacks)
    return sorted(RACING_CAMELS, key=lambda camel: found[camel], reverse=True)


def _move_unit(stacks: Dict[str, List[str]], camel: str, steps: int, direction: int,
               underneath: bool = False) -> int:
    """Move a camel with everything above it. Landing goes on top unless told otherwise."""
    found = _locate(stacks)
    space, height = found[camel]
    key = _key(space)
    unit = stacks[key][height:]
    del stacks[key][height:]
    if not stacks[key]:
        del stacks[key]
    dest = space + direction * steps
    target = stacks.setdefault(_key(dest), [])
    if underneath:
        target[:0] = unit
    else:
        target.extend(unit)
    return dest


def _crazy_to_move(stacks: Dict[str, List[str]], die_camel: str) -> str:
    """Which crazy camel the grey die moves, including the two rulebook exceptions."""
    found = _locate(stacks)
    carriers = []
    for crazy in CRAZY_CAMELS:
        space, height = found[crazy]
        if any(above in RACING_SET for above in stacks[_key(space)][height + 1:]):
            carriers.append(crazy)
    if len(carriers) == 1:
        return carriers[0]
    for crazy in CRAZY_CAMELS:
        space, height = found[crazy]
        above = stacks[_key(space)]
        if height + 1 < len(above) and above[height + 1] in CRAZY_SET:
            return above[height + 1]
    return die_camel


def _advance(stacks: Dict[str, List[str]], tiles: Dict[str, Dict], camel: str, steps: int,
             direction: int) -> Tuple[int, Optional[Dict], int]:
    """Move a camel unit, then apply the spectator tile it stops on.

    Returns (final space, tile that triggered or None, space where the move ended).
    """
    landing = _move_unit(stacks, camel, steps, direction)
    tile = tiles.get(_key(landing)) if tiles else None
    if not tile:
        return landing, None, landing
    extra = direction if tile["side"] == "cheer" else -direction
    final = _move_unit(stacks, camel, 1, extra, underneath=tile["side"] == "boo")
    return final, tile, landing


def _crossed(stacks: Dict[str, List[str]]) -> bool:
    """True once any camel unit has crossed the finish line in either direction."""
    for key, camels in stacks.items():
        space = int(key)
        if space > TRACK_LENGTH and any(camel in RACING_SET for camel in camels):
            return True
        if space < 1 and any(camel in CRAZY_SET for camel in camels):
            return True
    return False


def _draw_die(stacks: Dict[str, List[str]], dice_left: List[str], rng):
    die = rng.choice(dice_left)
    dice_left.remove(die)
    if die == "grey":
        die_camel, steps = rng.choice(GREY_FACES)
        return "grey", _crazy_to_move(stacks, die_camel), steps, -1
    return die, die, rng.choice(DICE_FACES), 1


def _roll(state: Dict, rng, player_id: Optional[str] = None) -> Dict:
    die, camel, steps, direction = _draw_die(state["stacks"], state["dice_left"], rng)
    origin = _locate(state["stacks"])[camel][0]
    final, tile, landing = _advance(state["stacks"], state["tiles"], camel, steps, direction)
    roll = {
        "player_id": player_id,
        "die": die,
        "camel": camel,
        "value": steps,
        "direction": direction,
        "from": origin,
        "to": final,
        "tile": {"owner": tile["owner"], "side": tile["side"], "space": landing} if tile else None,
    }
    state["dice_out"].append({"die": die, "value": steps})
    state["last_roll"] = roll
    return roll


def _log(state: Dict, entry: Dict) -> None:
    state["log"].append({"leg": state["leg"], **entry})
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


def _legal_tile_spaces(state: Dict, player_id: str) -> List[int]:
    """Spaces where this player may place or move their spectator tile."""
    player = state["players"][player_id]
    current = player["tile"]["space"] if player["tile"] else None
    occupied = {int(key) for key, camels in state["stacks"].items() if camels}
    others = {int(key) for key, tile in state["tiles"].items() if tile["owner"] != player_id}
    spaces = []
    for space in range(2, TRACK_LENGTH + 1):
        if space in occupied or space in others or space == current:
            continue
        if space - 1 in others or space + 1 in others:
            continue
        spaces.append(space)
    return spaces


def _ticket_gain(camel: str, value: int, ranking: List[str]) -> int:
    if camel == ranking[0]:
        return value
    if camel == ranking[1]:
        return 1
    return -1


def _payout_for(coins: int, tickets: List[Dict], pyramid_tickets: int, ranking: List[str]) -> int:
    """Coins actually gained in a leg scoring round (money never drops below zero)."""
    total = sum(_ticket_gain(ticket["camel"], ticket["value"], ranking) for ticket in tickets)
    total += pyramid_tickets
    return max(0, coins + total) - coins


def _score_leg(state: Dict) -> Dict:
    ranking = _ranking(state["stacks"])
    payouts = []
    for player_id in state["order"]:
        player = state["players"][player_id]
        items = []
        total = 0
        for ticket in player["tickets"]:
            gain = _ticket_gain(ticket["camel"], ticket["value"], ranking)
            items.append({"kind": "ticket", "camel": ticket["camel"], "value": ticket["value"], "gain": gain})
            total += gain
        if player["pyramid_tickets"]:
            items.append({"kind": "pyramid", "count": player["pyramid_tickets"],
                          "gain": player["pyramid_tickets"]})
            total += player["pyramid_tickets"]
        before = player["coins"]
        after = max(0, before + total)
        player["coins"] = after
        payouts.append({
            "player_id": player_id,
            "items": items,
            "total": total,
            "coins_before": before,
            "coins_after": after,
        })
    return {"leg": state["leg"], "ranking": ranking, "payouts": payouts}


def _score_finish(state: Dict) -> Dict:
    ranking = _ranking(state["stacks"])
    winner, loser = ranking[0], ranking[-1]
    gains = {player_id: 0 for player_id in state["order"]}
    piles = {}
    for pile, target in (("winner", winner), ("loser", loser)):
        cards = []
        correct_index = 0
        for card in state["finish_piles"][pile]:
            if card["camel"] == target:
                gain = FINISH_PAYOUTS[min(correct_index, len(FINISH_PAYOUTS) - 1)]
                correct_index += 1
                correct = True
            else:
                gain = -1
                correct = False
            gains[card["owner"]] += gain
            cards.append({"owner": card["owner"], "camel": card["camel"], "gain": gain, "correct": correct})
        piles[pile] = cards
    standings = []
    for player_id in state["order"]:
        player = state["players"][player_id]
        before = player["coins"]
        after = max(0, before + gains[player_id])
        player["coins"] = after
        standings.append({
            "player_id": player_id,
            "finish_gain": gains[player_id],
            "coins_before": before,
            "coins_after": after,
        })
    best = max(row["coins_after"] for row in standings)
    winners = [row["player_id"] for row in standings if row["coins_after"] == best]
    return {"winner": winner, "loser": loser, "ranking": ranking, "piles": piles,
            "standings": standings, "winners": winners}


def _enter_review(state: Dict, stage: str) -> None:
    state["stage"] = stage
    state["ready"] = []
    state["review_revision"] = state["revision"] + 1


def _log_leg_end(state: Dict) -> None:
    """Log the leg result, including each player's net gain for the final review panel."""
    result = state["leg_result"]
    ranking = result["ranking"]
    _log(state, {
        "kind": "leg_end",
        "first": ranking[0],
        "second": ranking[1],
        "payouts": [{"player_id": row["player_id"], "total": row["total"],
                     "coins_after": row["coins_after"]} for row in result["payouts"]],
    })


def _end_leg(state: Dict, last_player: str) -> None:
    state["leg_result"] = _score_leg(state)
    _log_leg_end(state)
    _enter_review(state, "leg_end")
    count = len(state["order"])
    state["start_index"] = (state["order"].index(last_player) + 1) % count


def _start_next_leg(state: Dict) -> None:
    state["leg"] += 1
    state["stage"] = "playing"
    state["ready"] = []
    state["review_revision"] = None
    state["current_index"] = state["start_index"]
    state["tickets"] = {camel: list(TICKET_VALUES) for camel in RACING_CAMELS}
    state["pyramid_tickets"] = PYRAMID_TICKETS
    state["dice_left"] = list(DICE_IDS)
    state["dice_out"] = []
    state["tiles"] = {}
    for player_id in state["order"]:
        player = state["players"][player_id]
        player["tickets"] = []
        player["pyramid_tickets"] = 0
        player["tile"] = None


def _finish_game(state: Dict) -> None:
    state["leg_result"] = _score_leg(state)
    _log_leg_end(state)
    state["final_result"] = _score_finish(state)
    state["winners"] = list(state["final_result"]["winners"])
    _log(state, {"kind": "race_end", "winner": state["final_result"]["winner"],
                 "loser": state["final_result"]["loser"]})
    _enter_review(state, "final_review")


def _advance_turn(state: Dict) -> None:
    state["current_index"] = (state["current_index"] + 1) % len(state["order"])


# --------------------------------------------------------------------- bot ----

def _clone_stacks(stacks: Dict[str, List[str]]) -> Dict[str, List[str]]:
    return {key: list(camels) for key, camels in stacks.items() if camels}


def _sim_roll(stacks: Dict[str, List[str]], dice_left: List[str], tiles: Dict[str, Dict], rng):
    _die, camel, steps, direction = _draw_die(stacks, dice_left, rng)
    _final, tile, _landing = _advance(stacks, tiles, camel, steps, direction)
    return tile


def _sim_leg(stacks: Dict[str, List[str]], dice_left: List[str], tiles: Dict[str, Dict], rng):
    """Play out the rest of the leg. Returns (ranking, coins earned per tile owner)."""
    stacks = _clone_stacks(stacks)
    dice_left = list(dice_left)
    coins: Dict[str, int] = {}
    while len(dice_left) > 1:
        tile = _sim_roll(stacks, dice_left, tiles, rng)
        if tile:
            coins[tile["owner"]] = coins.get(tile["owner"], 0) + 1
        if _crossed(stacks):
            break
    return _ranking(stacks), coins


def _sim_race(stacks: Dict[str, List[str]], rng) -> List[str]:
    """Play whole legs with random dice until a camel crosses the line."""
    stacks = _clone_stacks(stacks)
    guard = 0
    while not _crossed(stacks) and guard < 400:
        guard += 1
        _sim_roll(stacks, list(DICE_IDS), {}, rng)
    return _ranking(stacks)


def _interp_payout(index: float) -> float:
    table = FINISH_PAYOUTS + [FINISH_PAYOUTS[-1]] * 20
    if index <= 0:
        return float(table[0])
    low = int(index)
    high = min(low + 1, len(table) - 1)
    weight = index - low
    return table[low] * (1 - weight) + table[high] * weight


def _bot_decide(state: Dict, bot_id: str) -> Dict:
    rng = random.Random()
    me = state["players"][bot_id]
    stacks = state["stacks"]
    tiles = state["tiles"]
    dice_left = state["dice_left"]
    ranking_now = _ranking(stacks)

    # What the rest of the leg is likely to do, and what our current tickets are worth.
    first = {camel: 0 for camel in RACING_CAMELS}
    second = {camel: 0 for camel in RACING_CAMELS}
    holdings_total = 0.0
    for _ in range(BOT_LEG_SIMS):
        ranking, _coins = _sim_leg(stacks, dice_left, tiles, rng)
        first[ranking[0]] += 1
        second[ranking[1]] += 1
        holdings_total += _payout_for(me["coins"], me["tickets"], me["pyramid_tickets"], ranking)
    p_first = {camel: first[camel] / BOT_LEG_SIMS for camel in RACING_CAMELS}
    p_second = {camel: second[camel] / BOT_LEG_SIMS for camel in RACING_CAMELS}
    holdings_ev = holdings_total / BOT_LEG_SIMS

    # Whole-race odds for the finish cards.
    wins = {camel: 0 for camel in RACING_CAMELS}
    loses = {camel: 0 for camel in RACING_CAMELS}
    for _ in range(BOT_RACE_SIMS):
        ranking = _sim_race(stacks, rng)
        wins[ranking[0]] += 1
        loses[ranking[-1]] += 1
    p_win = {camel: wins[camel] / BOT_RACE_SIMS for camel in RACING_CAMELS}
    p_lose = {camel: loses[camel] / BOT_RACE_SIMS for camel in RACING_CAMELS}

    candidates: List[Tuple[float, Dict]] = []

    for camel in RACING_CAMELS:
        stack = state["tickets"][camel]
        if not stack:
            continue
        value = stack[0]
        ev = value * p_first[camel] + p_second[camel] - (1 - p_first[camel] - p_second[camel])
        if value == max(TICKET_VALUES) and p_first[camel] >= 0.45:
            ev += 0.15
        candidates.append((ev, {"type": "bet_ticket", "camel": camel}))

    if state["pyramid_tickets"] == 1:
        # This roll ends the leg, so its result is scored straight away.
        total = 0.0
        for _ in range(BOT_LAST_ROLL_SIMS):
            sim_stacks = _clone_stacks(stacks)
            tile = _sim_roll(sim_stacks, list(dice_left), tiles, rng)
            coin = 1 if tile and tile["owner"] == bot_id else 0
            total += coin + _payout_for(me["coins"], me["tickets"], me["pyramid_tickets"] + 1,
                                        _ranking(sim_stacks))
        candidates.append((total / BOT_LAST_ROLL_SIMS, {"type": "pyramid"}))
    else:
        candidates.append((1 + holdings_ev + 0.1, {"type": "pyramid"}))

    for pile, odds in (("winner", p_win), ("loser", p_lose)):
        cards = state["finish_piles"][pile]
        for camel in me["cards"]:
            chance = odds[camel]
            own_correct = sum(1 for card in cards if card["owner"] == bot_id and card["camel"] == camel)
            hidden = sum(1 for card in cards if card["owner"] != bot_id)
            payout = _interp_payout(own_correct + 0.2 * hidden)
            ev = payout * chance - (1 - chance) - 0.4
            if ev > 0:
                candidates.append((ev, {"type": "finish_bet", "pile": pile, "camel": camel}))

    legal_spaces = set(_legal_tile_spaces(state, bot_id))
    found = _locate(stacks)
    shortlist = []
    for camel in RACING_CAMELS:
        space = found[camel][0]
        if camel in dice_left or camel == ranking_now[0]:
            shortlist.extend(space + step for step in (1, 2, 3))
    shortlist.extend(found[ranking_now[0]][0] + step for step in (1, 2, 3))
    shortlist = sorted({space for space in shortlist if space in legal_spaces})
    shortlist.sort(key=lambda space: abs(space - (found[ranking_now[0]][0] + 1)))
    for space in shortlist[:BOT_TILE_SPACES]:
        for side in ("cheer", "boo"):
            sim_tiles = {key: dict(tile) for key, tile in tiles.items() if tile["owner"] != bot_id}
            sim_tiles[_key(space)] = {"owner": bot_id, "side": side}
            total = 0.0
            for _ in range(BOT_TILE_SIMS):
                ranking, coins = _sim_leg(stacks, dice_left, sim_tiles, rng)
                total += coins.get(bot_id, 0) + _payout_for(me["coins"], me["tickets"],
                                                            me["pyramid_tickets"], ranking)
            ev = total / BOT_TILE_SIMS - holdings_ev + 0.05
            candidates.append((ev, {"type": "spectator", "space": space, "side": side}))

    best = max(candidates, key=lambda item: item[0] + rng.random() * 0.12)
    return best[1]


class CamelUpGame:
    game_id = "camel_up"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 3
    max_players = 5
    supported_player_counts = [3, 4, 5]

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not CONFIG_VALIDATOR.is_valid(config):
            raise ValueError("Invalid Camel Up configuration")
        if not 3 <= len(players) <= 5:
            raise ValueError("Camel Up needs 3-5 players")
        player_ids = [player["player_id"] for player in players]
        if len(set(player_ids)) != len(player_ids):
            raise ValueError("Players must be distinct")
        seed = config.get("seed")
        rng = random.Random(seed) if seed is not None else random.Random()

        stacks: Dict[str, List[str]] = {}
        for camel in rng.sample(RACING_CAMELS, len(RACING_CAMELS)):
            stacks.setdefault(_key(rng.choice(DICE_FACES)), []).append(camel)
        for camel in rng.sample(CRAZY_CAMELS, len(CRAZY_CAMELS)):
            # A grey-die roll of 1, 2 or 3 sends a crazy camel to space 16, 15 or 14.
            stacks.setdefault(_key(TRACK_LENGTH + 1 - rng.choice(DICE_FACES)), []).append(camel)

        order = [player["player_id"] for player in players]
        start_index = rng.randrange(len(order))
        return {
            "game_id": CamelUpGame.game_id,
            "config": {"seed": seed},
            "seed": seed,
            "player_meta": copy.deepcopy(players),
            "order": order,
            "start_index": start_index,
            "current_index": start_index,
            "leg": 1,
            "stage": "playing",
            "revision": 0,
            "review_revision": None,
            "stacks": stacks,
            "tiles": {},
            "tickets": {camel: list(TICKET_VALUES) for camel in RACING_CAMELS},
            "pyramid_tickets": PYRAMID_TICKETS,
            "dice_left": list(DICE_IDS),
            "dice_out": [],
            "last_roll": None,
            "players": {
                player_id: {
                    "coins": STARTING_COINS,
                    "tickets": [],
                    "pyramid_tickets": 0,
                    "cards": list(RACING_CAMELS),
                    "tile": None,
                }
                for player_id in player_ids
            },
            "finish_piles": {"winner": [], "loser": []},
            "finish_seq": 0,
            "leg_result": None,
            "final_result": None,
            "ready": [],
            "log": [],
            "game_over": False,
            "winners": [],
        }

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        if state["stage"] != "playing":
            return None
        return state["order"][state["current_index"]]

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        if state["stage"] == "leg_end":
            return [] if player_id in state["ready"] else ["continue"]
        if state["stage"] == "final_review":
            return [] if player_id in state["ready"] else ["confirm_end"]
        if state["stage"] != "playing" or CamelUpGame.active_player(state) != player_id:
            return []
        actions = []
        if any(state["tickets"][camel] for camel in RACING_CAMELS):
            actions.append("bet_ticket")
        if _legal_tile_spaces(state, player_id):
            actions.append("spectator")
        if state["pyramid_tickets"] > 0:
            actions.append("pyramid")
        if state["players"][player_id]["cards"]:
            actions.append("finish_bet")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng=None):
        rng = rng or random
        if not isinstance(action, dict) or not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action."
        kind = action["type"]
        in_review = state["stage"] in ("leg_end", "final_review") and kind in ("continue", "confirm_end")
        review_ok = (in_review and state.get("review_revision") is not None
                     and state["review_revision"] <= action["revision"] <= state["revision"])
        if action["revision"] != state["revision"] and not review_ok:
            return [], "This decision has already changed."
        if kind not in CamelUpGame.get_legal_actions(state, player_id):
            return [], "That action is not available."

        fields = set(action) - {"type", "revision"}
        player = state["players"][player_id]
        if kind == "bet_ticket":
            if fields != {"camel"} or not state["tickets"][action["camel"]]:
                return [], "Choose a camel that still has tickets."
            value = state["tickets"][action["camel"]].pop(0)
            player["tickets"].append({"camel": action["camel"], "value": value})
            _log(state, {"kind": "ticket", "player_id": player_id, "camel": action["camel"], "value": value})
            _advance_turn(state)
        elif kind == "spectator":
            if fields != {"space", "side"} or action["space"] not in _legal_tile_spaces(state, player_id):
                return [], "That space cannot take your spectator tile."
            if player["tile"]:
                state["tiles"].pop(_key(player["tile"]["space"]), None)
            player["tile"] = {"space": action["space"], "side": action["side"]}
            state["tiles"][_key(action["space"])] = {"owner": player_id, "side": action["side"]}
            _log(state, {"kind": "tile", "player_id": player_id, "space": action["space"],
                         "side": action["side"]})
            _advance_turn(state)
        elif kind == "pyramid":
            if fields:
                return [], "Invalid action fields."
            player["pyramid_tickets"] += 1
            state["pyramid_tickets"] -= 1
            roll = _roll(state, rng, player_id)
            if roll["tile"]:
                state["players"][roll["tile"]["owner"]]["coins"] += 1
            _log(state, {"kind": "roll", "player_id": player_id, **roll})
            if _crossed(state["stacks"]):
                _finish_game(state)
            elif state["pyramid_tickets"] == 0:
                _end_leg(state, player_id)
            else:
                _advance_turn(state)
        elif kind == "finish_bet":
            if fields != {"pile", "camel"} or action["camel"] not in player["cards"]:
                return [], "Choose one of your remaining finish cards."
            player["cards"].remove(action["camel"])
            state["finish_seq"] += 1
            state["finish_piles"][action["pile"]].append({
                "owner": player_id, "camel": action["camel"], "seq": state["finish_seq"],
            })
            # The camel on a face-down card is secret, so it never enters the shared log.
            _log(state, {"kind": "finish_bet", "player_id": player_id, "pile": action["pile"]})
            _advance_turn(state)
        else:
            if fields:
                return [], "Invalid action fields."
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["order"]):
                if state["stage"] == "final_review":
                    state["stage"] = "game_over"
                    state["game_over"] = True
                else:
                    _start_next_leg(state)
        state["revision"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        found = _locate(state["stacks"])
        ranking = _ranking(state["stacks"])
        active = CamelUpGame.active_player(state)
        legal = CamelUpGame.get_legal_actions(state, viewer_id)
        reveal = state["stage"] in ("final_review", "game_over")
        players = []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            players.append({
                "player_id": player_id,
                "name": meta.get("name", "Guest"),
                "seat": meta.get("seat"),
                "is_bot": bool(meta.get("is_bot")),
                "is_you": player_id == viewer_id,
                "coins": player["coins"],
                "tickets": copy.deepcopy(player["tickets"]),
                "pyramid_tickets": player["pyramid_tickets"],
                "cards_left": len(player["cards"]),
                "tile": copy.deepcopy(player["tile"]),
                "ready": player_id in state["ready"],
                "active": player_id == active,
            })
        piles = {}
        for pile, cards in state["finish_piles"].items():
            piles[pile] = [{
                "owner": card["owner"],
                "seq": card["seq"],
                "camel": card["camel"] if reveal or card["owner"] == viewer_id else None,
            } for card in cards]
        own = state["players"].get(viewer_id)
        return {
            "game_id": CamelUpGame.game_id,
            "you": viewer_id,
            "revision": state["revision"],
            "review_revision": state["review_revision"],
            "stage": state["stage"],
            "leg": state["leg"],
            "active_player": active,
            "start_player": state["order"][state["start_index"]],
            "legal_actions": legal,
            "legal_spaces": _legal_tile_spaces(state, viewer_id) if "spectator" in legal else [],
            "track_length": TRACK_LENGTH,
            "stacks": [{"space": int(key), "camels": list(camels)}
                       for key, camels in sorted(state["stacks"].items(), key=lambda item: int(item[0]))],
            "positions": {camel: {"space": found[camel][0], "height": found[camel][1]} for camel in CAMELS},
            "ranking": ranking,
            "tiles": [{"space": int(key), "owner": tile["owner"], "side": tile["side"]}
                      for key, tile in sorted(state["tiles"].items(), key=lambda item: int(item[0]))],
            "ticket_stacks": {camel: list(values) for camel, values in state["tickets"].items()},
            "pyramid_tickets": state["pyramid_tickets"],
            "dice_left": list(state["dice_left"]),
            "dice_out": copy.deepcopy(state["dice_out"]),
            "last_roll": copy.deepcopy(state["last_roll"]),
            "players": players,
            "my_cards": list(own["cards"]) if own else [],
            "finish_piles": piles,
            "leg_result": copy.deepcopy(state["leg_result"]),
            "final_result": copy.deepcopy(state["final_result"]),
            "ready": list(state["ready"]),
            "log": copy.deepcopy(state["log"]),
            "game_over": state["game_over"],
            "winners": list(state["winners"]),
            "static": {
                "racing_camels": copy.deepcopy(DATA["racing_camels"]),
                "crazy_camels": copy.deepcopy(DATA["crazy_camels"]),
                "ticket_values": list(TICKET_VALUES),
                "finish_payouts": list(FINISH_PAYOUTS),
                "pyramid_tickets": PYRAMID_TICKETS,
                "starting_coins": STARTING_COINS,
            },
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = CamelUpGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        if "continue" in legal:
            return {"type": "continue", "revision": state["revision"]}
        if "confirm_end" in legal:
            return {"type": "confirm_end", "revision": state["revision"]}
        return {**_bot_decide(state, bot_id), "revision": state["revision"]}

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
