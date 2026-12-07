"""Pandemic (base game, 2nd edition rules) as a cooperative game module.

Rules data lives in game/assets/pandemic/board.json, projected map positions in
game/assets/pandemic/layout.json (see scripts/gen_pandemic_map.py).
"""
import copy
import json
import math
import random
from collections import Counter, deque
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator


_ASSETS = Path(__file__).parent / "assets" / "pandemic"
BOARD = json.loads((_ASSETS / "board.json").read_text(encoding="utf-8"))
LAYOUT = json.loads((_ASSETS / "layout.json").read_text(encoding="utf-8"))
CITY_IDS = tuple(city["id"] for city in BOARD["cities"])
CITIES = {city["id"]: city for city in BOARD["cities"]}
COLORS = ("blue", "yellow", "black", "red")
COLOR_CITIES = {color: tuple(city for city in CITY_IDS if CITIES[city]["color"] == color) for color in COLORS}
_NEIGHBOR_SETS: Dict[str, set] = {city_id: set() for city_id in CITY_IDS}
for _first, _second in BOARD["links"]:
    _NEIGHBOR_SETS[_first].add(_second)
    _NEIGHBOR_SETS[_second].add(_first)
NEIGHBORS = {city_id: tuple(sorted(values)) for city_id, values in _NEIGHBOR_SETS.items()}
ROLES = {role["id"]: role for role in BOARD["roles"]}
EVENTS = {event["id"]: event for event in BOARD["events"]}
EVENT_IDS = tuple(EVENTS)
CARD_IDS = CITY_IDS + EVENT_IDS
EPIDEMIC_CARD = "epidemic"
INFECTION_RATE = (2, 2, 2, 3, 3, 4, 4)
MAX_OUTBREAKS = 8
HAND_LIMIT = 7
MAX_STATIONS = 6
CUBE_SUPPLY = 24
START_CITY = "atlanta"
START_CARDS = {2: 4, 3: 3, 4: 2}
START_STATIONS = {2: 3, 3: 2, 4: 1}
MOVE_MODES = ("drive", "direct", "charter", "shuttle", "join", "ops")

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"epidemics": {"type": "integer", "enum": [4, 5, 6]}, "seed": {"type": "integer"}},
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["move", "build", "treat", "share", "cure", "contingency", "event", "discard",
                          "end_turn", "next_round", "confirm_end", "cancel_forecast"]},
        "step": {"type": "integer", "minimum": 0},
        "pawn": {"type": "string", "minLength": 1},
        "mode": {"enum": list(MOVE_MODES)},
        "city": {"type": "string", "enum": list(CITY_IDS)},
        "from": {"type": "string", "minLength": 1},
        "to": {"type": "string", "minLength": 1},
        "source": {"type": "string", "enum": list(CITY_IDS)},
        "card": {"type": "string", "enum": list(CARD_IDS)},
        "color": {"enum": list(COLORS)},
        "cards": {"type": "array", "items": {"type": "string", "enum": list(CARD_IDS)},
                  "uniqueItems": True, "minItems": 1, "maxItems": 7},
        "order": {"type": "array", "items": {"type": "string", "enum": list(CITY_IDS)},
                  "uniqueItems": True, "minItems": 1, "maxItems": 6},
        "infection_card": {"type": "string", "enum": list(CITY_IDS)},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


def _name(city_id: str, chinese: bool = False) -> str:
    city = CITIES[city_id]
    return city["name_zh"] if chinese else city["name"]


def _color_name(color: str, chinese: bool = False) -> str:
    return BOARD["colors"][color]["name_zh" if chinese else "name"]


def _distances() -> Dict[str, Dict[str, int]]:
    result = {}
    for origin in CITY_IDS:
        seen = {origin: 0}
        queue = deque([origin])
        while queue:
            current = queue.popleft()
            for neighbor in NEIGHBORS[current]:
                if neighbor not in seen:
                    seen[neighbor] = seen[current] + 1
                    queue.append(neighbor)
        result[origin] = seen
    return result


DISTANCE = _distances()


def _shuffle(state: Dict, values: List) -> None:
    generator = random.Random(state["shuffle_seed"])
    generator.shuffle(values)
    state["shuffle_seed"] = generator.getrandbits(63)


def _log(state: Dict, player_id: Optional[str], text: str, text_zh: str) -> None:
    state["log"].append({"step": state["step"], "player": player_id, "text": text, "text_zh": text_zh})
    del state["log"][:-80]


def _over(state: Dict) -> bool:
    return state["phase"] in ("final", "game_over")


def _turn_player(state: Dict) -> str:
    return state["turn_order"][state["turn"]]


def _infection_rate(state: Dict) -> int:
    return INFECTION_RATE[min(state["epidemics"], len(INFECTION_RATE) - 1)]


def _finish(state: Dict, won: bool, reason: str) -> None:
    state["phase"] = "final"
    state["result"] = {"won": won, "reason": reason}
    state["ready"] = []
    state["pending"] = None
    state["review"] = None


def _check_eradication(state: Dict, color: str) -> None:
    if not state["cures"][color] or state["eradicated"][color]:
        return
    if any(state["cubes"][city] for city in COLOR_CITIES[color]):
        return
    state["eradicated"][color] = True
    _log(state, None, f"{_color_name(color)} disease is eradicated",
         f"{_color_name(color, True)}疾病已被根除")


def _protected(state: Dict, city_id: str) -> bool:
    color = CITIES[city_id]["color"]
    for player in state["players"].values():
        if player["role"] == "quarantine_specialist" and (
                city_id == player["location"] or city_id in NEIGHBORS[player["location"]]):
            return True
        if player["role"] == "medic" and player["location"] == city_id and state["cures"][color]:
            return True
    return False


def _place_cube(state: Dict, city_id: str, chain: set) -> None:
    color = CITIES[city_id]["color"]
    if state["eradicated"][color] or _protected(state, city_id):
        return
    if state["cubes"][city_id] >= 3:
        if city_id in chain:
            return
        chain.add(city_id)
        state["outbreaks"] += 1
        _log(state, None, f"Outbreak in {_name(city_id)} ({state['outbreaks']}/{MAX_OUTBREAKS})",
             f"{_name(city_id, True)}爆发（{state['outbreaks']}/{MAX_OUTBREAKS}）")
        if state["outbreaks"] >= MAX_OUTBREAKS:
            _finish(state, False, "outbreaks")
            return
        for neighbor in NEIGHBORS[city_id]:
            _place_cube(state, neighbor, chain)
            if _over(state):
                return
        return
    if state["supply"][color] <= 0:
        _log(state, None, f"No {_color_name(color)} cubes left in the supply",
             f"{_color_name(color, True)}方块供应耗尽")
        _finish(state, False, "cubes")
        return
    state["supply"][color] -= 1
    state["cubes"][city_id] += 1


def _epidemic_infect(state: Dict, city_id: str) -> None:
    color = CITIES[city_id]["color"]
    if state["eradicated"][color] or _protected(state, city_id):
        return
    existing = state["cubes"][city_id]
    for _ in range(3 - existing):
        if state["supply"][color] <= 0:
            _log(state, None, f"No {_color_name(color)} cubes left in the supply",
                 f"{_color_name(color, True)}方块供应耗尽")
            _finish(state, False, "cubes")
            return
        state["supply"][color] -= 1
        state["cubes"][city_id] += 1
    if existing > 0:
        _place_cube(state, city_id, set())


def _take_infection_card(state: Dict, bottom: bool) -> Optional[str]:
    if not state["infection_deck"]:
        if not state["infection_discard"]:
            return None
        _shuffle(state, state["infection_discard"])
        state["infection_deck"] = state["infection_discard"]
        state["infection_discard"] = []
        _log(state, None, "The infection discard pile is reshuffled into a new deck",
             "感染弃牌堆被洗成新的感染牌堆")
    return state["infection_deck"].pop(0) if bottom else state["infection_deck"].pop()


def _medic_passive(state: Dict) -> None:
    for player_id, player in state["players"].items():
        if player["role"] != "medic":
            continue
        city_id = player["location"]
        color = CITIES[city_id]["color"]
        if not state["cures"][color] or not state["cubes"][city_id]:
            continue
        amount = state["cubes"][city_id]
        state["cubes"][city_id] = 0
        state["supply"][color] += amount
        player["stats"]["treated"] += amount
        _log(state, player_id, f"Medic clears {amount} {_color_name(color)} cube(s) in {_name(city_id)}",
             f"医务兵在{_name(city_id, True)}清除了 {amount} 个{_color_name(color, True)}方块")
        _check_eradication(state, color)


def _resolve_epidemic(state: Dict) -> None:
    state["epidemics"] += 1
    _log(state, None, f"Epidemic {state['epidemics']}: infection rate rises to {_infection_rate(state)}",
         f"第 {state['epidemics']} 次瘟疫：感染率升到 {_infection_rate(state)}")
    city_id = _take_infection_card(state, bottom=True)
    if city_id:
        before = state["outbreaks"]
        _epidemic_infect(state, city_id)
        if _over(state):
            return
        state["infection_discard"].append(city_id)
        _log(state, None, f"Epidemic infects {_name(city_id)} with 3 cubes", f"瘟疫使{_name(city_id, True)}感染 3 个方块")
        state["turn_log"].append({"type": "epidemic", "city": city_id, "outbreaks": state["outbreaks"] - before})
    _shuffle(state, state["infection_discard"])
    state["infection_deck"].extend(state["infection_discard"])
    state["infection_discard"] = []
    extra = _take_infection_card(state, bottom=True)
    if extra:
        before = state["outbreaks"]
        state["infection_discard"].append(extra)
        _place_cube(state, extra, set())
        if _over(state):
            return
        _log(state, None, f"Intensify infects {_name(extra)}", f"加剧阶段感染{_name(extra, True)}")
        state["turn_log"].append({"type": "infect", "city": extra, "outbreaks": state["outbreaks"] - before})


def _infect_step(state: Dict) -> None:
    active_id = _turn_player(state)
    if state["quiet_night"]:
        state["quiet_night"] = False
        _log(state, None, "One Quiet Night: the infection step is skipped", "宁静一夜：跳过感染阶段")
        state["turn_log"].append({"type": "quiet_night"})
    else:
        for _ in range(_infection_rate(state)):
            city_id = _take_infection_card(state, bottom=False)
            if not city_id:
                break
            before = state["outbreaks"]
            state["infection_discard"].append(city_id)
            _place_cube(state, city_id, set())
            if _over(state):
                return
            _log(state, None, f"Infection: {_name(city_id)}", f"感染：{_name(city_id, True)}")
            state["turn_log"].append({"type": "infect", "city": city_id, "outbreaks": state["outbreaks"] - before})
    state["phase"] = "review"
    state["ready"] = []
    state["review"] = {"turn": state["turn_number"], "player": active_id, "events": state["turn_log"]}


def _draw_cards(state: Dict) -> None:
    active_id = _turn_player(state)
    player = state["players"][active_id]
    if len(state["player_deck"]) < 2:
        _log(state, active_id, "The player deck is empty: the team ran out of time",
             "玩家牌堆已空：小队时间耗尽")
        _finish(state, False, "time")
        return
    drawn = []
    for _ in range(2):
        card = state["player_deck"].pop()
        if card == EPIDEMIC_CARD:
            _log(state, active_id, "Draws an Epidemic card", "抽到一张瘟疫牌")
            _resolve_epidemic(state)
            if _over(state):
                return
        else:
            player["hand"].append(card)
            drawn.append(card)
    if drawn:
        names = ", ".join(_name(card) if card in CITIES else EVENTS[card]["name"] for card in drawn)
        names_zh = "、".join(_name(card, True) if card in CITIES else EVENTS[card]["name_zh"] for card in drawn)
        _log(state, active_id, f"Draws {names}", f"抽到 {names_zh}")
        state["turn_log"].append({"type": "draw", "cards": drawn})
    if len(player["hand"]) > HAND_LIMIT:
        state["phase"] = "discard"
        state["pending"] = {"type": "discard", "player": active_id, "resume": "infect"}
        return
    _infect_step(state)


def _spend_action(state: Dict) -> None:
    state["actions_left"] -= 1
    if state["actions_left"] <= 0:
        _draw_cards(state)


def _resume_discard(state: Dict) -> None:
    resume = state["pending"]["resume"]
    state["pending"] = None
    state["phase"] = "actions"
    if resume == "actions":
        _spend_action(state)
    else:
        _infect_step(state)


def _discard_count(state: Dict) -> int:
    pending = state["pending"]
    if not pending or pending["type"] != "discard":
        return 0
    return max(0, len(state["players"][pending["player"]]["hand"]) - HAND_LIMIT)


def _cure_need(player: Dict) -> int:
    return 4 if player["role"] == "scientist" else 5


def _city_cards(player: Dict) -> List[str]:
    return [card for card in player["hand"] if card in CITIES]


def _treat_options(state: Dict, player: Dict) -> Dict[str, int]:
    city_id = player["location"]
    color = CITIES[city_id]["color"]
    if not state["cubes"][city_id]:
        return {}
    amount = state["cubes"][city_id] if state["cures"][color] or player["role"] == "medic" else 1
    return {color: amount}


def _build_options(state: Dict, player: Dict) -> Optional[Dict]:
    city_id = player["location"]
    if city_id in state["stations"]:
        return None
    free = player["role"] == "operations_expert"
    if not free and city_id not in player["hand"]:
        return None
    others = [station for station in state["stations"] if station != city_id]
    if len(state["stations"]) < MAX_STATIONS:
        return {"city": city_id, "free": free, "card": None if free else city_id, "needs_from": False, "sources": []}
    if not others:
        return None
    return {"city": city_id, "free": free, "card": None if free else city_id, "needs_from": True, "sources": others}


def _share_options(state: Dict, active_id: str) -> List[Dict]:
    active = state["players"][active_id]
    location = active["location"]
    options = []
    for other_id, other in state["players"].items():
        if other_id == active_id or other["location"] != location:
            continue
        for card in _city_cards(active):
            if card == location or active["role"] == "researcher":
                options.append({"from": active_id, "to": other_id, "card": card})
        for card in _city_cards(other):
            if card == location or other["role"] == "researcher":
                options.append({"from": other_id, "to": active_id, "card": card})
    return options


def _cure_options(state: Dict, player: Dict) -> Dict[str, int]:
    if player["location"] not in state["stations"]:
        return {}
    need = _cure_need(player)
    counts = Counter(CITIES[card]["color"] for card in _city_cards(player))
    return {color: need for color, amount in counts.items() if amount >= need and not state["cures"][color]}


def _contingency_options(state: Dict, player: Dict) -> List[str]:
    if player["role"] != "contingency_planner" or player["stored"]:
        return []
    return [card for card in state["player_discard"] if card in EVENTS]


def _move_options(state: Dict, active_id: str) -> Dict[str, Dict[str, List[str]]]:
    active = state["players"][active_id]
    hand_cities = _city_cards(active)
    pawns = [active_id]
    if active["role"] == "dispatcher":
        pawns += [player_id for player_id in state["turn_order"] if player_id != active_id]
    result = {}
    for pawn_id in pawns:
        location = state["players"][pawn_id]["location"]
        destinations: Dict[str, List[str]] = {}

        def add(city_id: str, mode: str) -> None:
            if city_id == location:
                return
            modes = destinations.setdefault(city_id, [])
            if mode not in modes:
                modes.append(mode)

        for city_id in NEIGHBORS[location]:
            add(city_id, "drive")
        if location in state["stations"]:
            for station in state["stations"]:
                add(station, "shuttle")
        for card in hand_cities:
            add(card, "direct")
        if location in hand_cities:
            for city_id in CITY_IDS:
                add(city_id, "charter")
        if (pawn_id == active_id and active["role"] == "operations_expert" and not state["ops_flight_used"]
                and location in state["stations"] and hand_cities):
            for city_id in CITY_IDS:
                add(city_id, "ops")
        if active["role"] == "dispatcher":
            for other_id, other in state["players"].items():
                if other_id != pawn_id:
                    add(other["location"], "join")
        result[pawn_id] = destinations
    return result


def _playable_events(state: Dict, player_id: str) -> Dict[str, str]:
    if state["phase"] not in ("actions", "discard") or _over(state):
        return {}
    if state["pending"] and state["pending"]["type"] == "forecast":
        return {}
    player = state["players"][player_id]
    result = {}
    for card in player["hand"]:
        if card in EVENTS and (card != "forecast" or state["infection_deck"]):
            result[card] = "hand"
    if player["role"] == "contingency_planner" and player["stored"]:
        result[player["stored"]] = "stored"
    return result


def _station_target(state: Dict, city_id: str, source: Optional[str]) -> Optional[str]:
    """Return the error for placing a station, or None when it is legal."""
    if city_id in state["stations"]:
        return "That city already has a research station"
    if len(state["stations"]) < MAX_STATIONS:
        if source is not None:
            return "No station needs to be moved"
        return None
    if source is None:
        return "All research stations are placed: choose one to move"
    if source not in state["stations"] or source == city_id:
        return "Choose a city that already has a research station"
    return None


def _place_station(state: Dict, city_id: str, source: Optional[str]) -> None:
    if source is not None:
        state["stations"].remove(source)
    state["stations"].append(city_id)


class PandemicGame:
    game_id = "pandemic"
    min_players = 2
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = {} if config is None else config
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 4:
            raise ValueError("Pandemic needs 2–4 players and a valid configuration")
        if "seed" in config and type(config["seed"]) is not int:
            raise ValueError("The seed must be an integer")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        order = [player["player_id"] for player in sorted(players, key=lambda player: player.get("seat", 0))]
        count = len(order)
        roles = list(ROLES)
        generator.shuffle(roles)
        state = {
            "game_id": "pandemic", "config": copy.deepcopy(config), "player_meta": copy.deepcopy(players),
            "turn_order": order, "players": {}, "cubes": {city_id: 0 for city_id in CITY_IDS},
            "stations": [START_CITY], "cures": {color: False for color in COLORS},
            "eradicated": {color: False for color in COLORS}, "supply": {color: CUBE_SUPPLY for color in COLORS},
            "outbreaks": 0, "epidemics": 0, "player_deck": [], "player_discard": [],
            "infection_deck": [], "infection_discard": [], "removed_infection": [],
            "quiet_night": False, "ops_flight_used": False, "turn": 0, "turn_number": 1, "actions_left": 4,
            "phase": "actions", "pending": None, "review": None, "ready": [], "result": None,
            "turn_log": [], "log": [], "step": 0, "shuffle_seed": generator.getrandbits(63), "game_over": False,
        }
        for player_id, role in zip(order, roles):
            state["players"][player_id] = {
                "role": role, "location": START_CITY, "hand": [], "stored": None,
                "stats": {"treated": 0, "cures": 0, "stations": 0, "flights": 0, "shared": 0, "events": 0},
            }
        infection = list(CITY_IDS)
        generator.shuffle(infection)
        for index in range(9):
            city_id = infection.pop()
            amount = 3 - index // 3
            state["cubes"][city_id] = amount
            state["supply"][CITIES[city_id]["color"]] -= amount
            state["infection_discard"].append(city_id)
        state["infection_deck"] = infection
        deck = list(CARD_IDS)
        generator.shuffle(deck)
        dealt = []
        for player_id in order:
            hand: List[str] = []
            city_cards = 0
            while city_cards < START_CARDS[count]:
                if not deck:
                    raise ValueError("The player deck ran out during setup")
                card = deck.pop()
                hand.append(card)
                if card in CITIES:
                    city_cards += 1
                    dealt.append(card)
            state["players"][player_id]["hand"] = hand
        for city_id in dealt[:START_STATIONS[count]]:
            if city_id not in state["stations"]:
                state["stations"].append(city_id)
        epidemics = config.get("epidemics", 5)
        piles: List[List[str]] = [[] for _ in range(epidemics)]
        for index, card in enumerate(deck):
            piles[index % epidemics].append(card)
        for pile in piles:
            pile.append(EPIDEMIC_CARD)
            generator.shuffle(pile)
        piles.sort(key=len)
        state["player_deck"] = [card for pile in reversed(piles) for card in pile]
        return state

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        if state["game_over"] or state["phase"] in ("review", "final"):
            return None
        if state["pending"]:
            return state["pending"]["player"]
        return _turn_player(state)

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        phase = state["phase"]
        if phase == "review":
            return [] if player_id in state["ready"] else ["next_round"]
        if phase == "final":
            return [] if player_id in state["ready"] else ["confirm_end"]
        pending = state["pending"]
        if pending and pending["type"] == "forecast":
            return ["event", "cancel_forecast"] if pending["player"] == player_id else []
        if phase == "discard":
            actions = ["discard"] if pending["player"] == player_id else []
            if _playable_events(state, player_id):
                actions.append("event")
            return actions
        actions = []
        if player_id == _turn_player(state):
            player = state["players"][player_id]
            actions = ["move", "end_turn"]
            if _treat_options(state, player):
                actions.append("treat")
            if _build_options(state, player):
                actions.append("build")
            if _share_options(state, player_id):
                actions.append("share")
            if _cure_options(state, player):
                actions.append("cure")
            if _contingency_options(state, player):
                actions.append("contingency")
        if _playable_events(state, player_id):
            actions.append("event")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if player_id not in state["players"]:
            return [], "Unknown player"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in PandemicGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        player = state["players"][player_id]
        active_id = PandemicGame.active_player(state)
        phase_before = state["phase"]
        if kind == "next_round" or kind == "confirm_end":
            if set(action) != {"type", "step"}:
                return [], "Invalid action fields"
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                if kind == "confirm_end":
                    state.update(phase="game_over", game_over=True)
                else:
                    state.update(turn=(state["turn"] + 1) % len(state["turn_order"]), turn_number=state["turn_number"] + 1,
                                 actions_left=4, phase="actions", review=None, ready=[], turn_log=[],
                                 ops_flight_used=False)
                    _log(state, state["turn_order"][state["turn"]], "starts a turn", "开始回合")
            else:
                return [], None
        elif kind == "cancel_forecast":
            if set(action) != {"type", "step"}:
                return [], "Invalid action fields"
            state["pending"] = None
        elif kind == "discard":
            if set(action) != {"type", "step", "cards"}:
                return [], "Invalid action fields"
            count = _discard_count(state)
            cards = action["cards"]
            if count <= 0 or len(cards) != count or any(card not in player["hand"] for card in cards):
                return [], "Discard exactly the required number of cards from your hand"
            for card in cards:
                player["hand"].remove(card)
                state["player_discard"].append(card)
            names = ", ".join(_name(card) if card in CITIES else EVENTS[card]["name"] for card in cards)
            names_zh = "、".join(_name(card, True) if card in CITIES else EVENTS[card]["name_zh"] for card in cards)
            _log(state, player_id, f"Discards {names}", f"弃掉 {names_zh}")
            _resume_discard(state)
        elif kind == "event":
            error = _apply_event(state, player_id, action)
            if error:
                return [], error
        elif kind == "end_turn":
            if set(action) != {"type", "step"}:
                return [], "Invalid action fields"
            _log(state, player_id, f"Ends the turn with {state['actions_left']} action(s) unused",
                 f"结束回合，放弃 {state['actions_left']} 个行动")
            state["actions_left"] = 0
            _draw_cards(state)
        else:
            if active_id != player_id or state["phase"] != "actions":
                return [], "This decision is no longer available"
            error = _apply_turn_action(state, player_id, action)
            if error:
                return [], error
        if not (kind in ("next_round", "confirm_end") and state["phase"] == phase_before):
            state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        active_id = PandemicGame.active_player(state)
        view = {
            "game_id": "pandemic", "config": copy.deepcopy(state["config"]), "step": state["step"],
            "phase": state["phase"], "turn_number": state["turn_number"], "active_player": active_id,
            "actions_left": state["actions_left"], "outbreaks": state["outbreaks"], "epidemics": state["epidemics"],
            "infection_rate": _infection_rate(state), "infection_rate_track": list(INFECTION_RATE),
            "max_outbreaks": MAX_OUTBREAKS, "hand_limit": HAND_LIMIT, "quiet_night": state["quiet_night"],
            "ops_flight_used": state["ops_flight_used"], "cubes": dict(state["cubes"]),
            "stations": list(state["stations"]), "station_supply": MAX_STATIONS - len(state["stations"]),
            "cures": dict(state["cures"]), "eradicated": dict(state["eradicated"]), "supply": dict(state["supply"]),
            "player_deck_count": len(state["player_deck"]), "infection_deck_count": len(state["infection_deck"]),
            "player_discard": list(state["player_discard"]), "infection_discard": list(state["infection_discard"]),
            "removed_infection": list(state["removed_infection"]), "ready": list(state["ready"]),
            "review": copy.deepcopy(state["review"]), "result": copy.deepcopy(state["result"]),
            "log": copy.deepcopy(state["log"]), "you": viewer_id,
            "legal_actions": PandemicGame.get_legal_actions(state, viewer_id),
        }
        view["players"] = []
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            view["players"].append({
                **meta, "role": player["role"], "location": player["location"], "hand": list(player["hand"]),
                "stored": player["stored"], "stats": dict(player["stats"]), "ready": player_id in state["ready"],
            })
        view["legal"] = _legal_details(state, viewer_id)
        view["hint"] = _hint(state, viewer_id)
        return view

    @staticmethod
    def get_hint(state: Dict, player_id: str) -> Dict:
        """Prioritised suggestions with reasons for a player, based on public information only."""
        return _hint(state, player_id)

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = PandemicGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        step = state["step"]
        if "next_round" in legal:
            return {"type": "next_round", "step": step}
        if "confirm_end" in legal:
            return {"type": "confirm_end", "step": step}
        pending = state["pending"]
        if pending and pending["type"] == "forecast":
            if pending["player"] != bot_id:
                return None
            cards = sorted(pending["cards"], key=lambda city: (state["cubes"][city], city))
            return {"type": "event", "card": "forecast", "order": cards, "step": step}
        if "discard" in legal:
            return {"type": "discard", "cards": _bot_discards(state, bot_id), "step": step}
        if bot_id != _turn_player(state):
            return None
        if "event" in legal:
            event = _bot_event(state, bot_id)
            if event:
                return {**event, "step": step}
        return {**_bot_turn_action(state, bot_id), "step": step}

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)


def _apply_turn_action(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    kind = action["type"]
    player = state["players"][player_id]
    if kind == "move":
        expected = {"type", "step", "pawn", "mode", "city"}
        if action["mode"] in ("direct", "charter", "ops"):
            expected = expected | {"card"}
        if set(action) != expected:
            return "Invalid action fields"
        pawn_id, mode, city_id = action["pawn"], action["mode"], action["city"]
        if pawn_id not in state["players"]:
            return "Unknown pawn"
        options = _move_options(state, player_id).get(pawn_id, {})
        if mode not in options.get(city_id, []):
            return "That move is not available"
        card = action.get("card")
        origin = state["players"][pawn_id]["location"]
        if mode == "direct" and card != city_id:
            return "A Direct Flight discards the card of the destination"
        if mode == "charter" and card != origin:
            return "A Charter Flight discards the card of the city you leave"
        if mode == "ops" and card not in _city_cards(player):
            return "Discard any City card for the Operations Expert flight"
        if card is not None:
            player["hand"].remove(card)
            state["player_discard"].append(card)
        if mode == "ops":
            state["ops_flight_used"] = True
        if mode in ("direct", "charter", "ops"):
            player["stats"]["flights"] += 1
        state["players"][pawn_id]["location"] = city_id
        verb = {"drive": "drives to", "direct": "flies directly to", "charter": "charters a flight to",
                "shuttle": "takes a shuttle flight to", "join": "moves to join the team in", "ops": "uses the station to fly to"}[mode]
        verb_zh = {"drive": "乘车前往", "direct": "直飞", "charter": "包机飞往", "shuttle": "乘穿梭航班前往",
                   "join": "前往与队友会合于", "ops": "利用研究站飞往"}[mode]
        if pawn_id == player_id:
            _log(state, player_id, f"{verb} {_name(city_id)}", f"{verb_zh}{_name(city_id, True)}")
        else:
            _log(state, player_id, f"moves a teammate: {verb} {_name(city_id)}",
                 f"调度队友：{verb_zh}{_name(city_id, True)}")
        _medic_passive(state)
        _spend_action(state)
        return None
    if kind == "build":
        expected = {"type", "step", "city"} | ({"source"} if "source" in action else set())
        if set(action) != expected:
            return "Invalid action fields"
        options = _build_options(state, player)
        if not options or action["city"] != options["city"]:
            return "You cannot build a research station here"
        error = _station_target(state, action["city"], action.get("source"))
        if error:
            return error
        if options["card"]:
            player["hand"].remove(options["card"])
            state["player_discard"].append(options["card"])
        _place_station(state, action["city"], action.get("source"))
        player["stats"]["stations"] += 1
        _log(state, player_id, f"Builds a research station in {_name(action['city'])}",
             f"在{_name(action['city'], True)}建造研究站")
        _spend_action(state)
        return None
    if kind == "treat":
        if set(action) != {"type", "step", "color"}:
            return "Invalid action fields"
        options = _treat_options(state, player)
        color = action["color"]
        if color not in options:
            return "There is no such disease in this city"
        amount = options[color]
        city_id = player["location"]
        state["cubes"][city_id] -= amount
        state["supply"][color] += amount
        player["stats"]["treated"] += amount
        _log(state, player_id, f"Treats {amount} {_color_name(color)} cube(s) in {_name(city_id)}",
             f"在{_name(city_id, True)}治疗 {amount} 个{_color_name(color, True)}方块")
        _check_eradication(state, color)
        _spend_action(state)
        return None
    if kind == "share":
        if set(action) != {"type", "step", "from", "to", "card"}:
            return "Invalid action fields"
        option = next((entry for entry in _share_options(state, player_id)
                       if entry["from"] == action["from"] and entry["to"] == action["to"] and entry["card"] == action["card"]), None)
        if not option:
            return "That card cannot be shared here"
        giver, receiver = state["players"][option["from"]], state["players"][option["to"]]
        giver["hand"].remove(option["card"])
        receiver["hand"].append(option["card"])
        player["stats"]["shared"] += 1
        _log(state, player_id, f"Shares {_name(option['card'])}", f"分享 {_name(option['card'], True)}")
        if len(receiver["hand"]) > HAND_LIMIT:
            state["pending"] = {"type": "discard", "player": option["to"], "resume": "actions"}
            state["phase"] = "discard"
        else:
            _spend_action(state)
        return None
    if kind == "cure":
        if set(action) != {"type", "step", "cards"}:
            return "Invalid action fields"
        options = _cure_options(state, player)
        cards = action["cards"]
        if len(cards) != _cure_need(player) or any(card not in player["hand"] for card in cards):
            return "Choose the required number of City cards from your hand"
        color = CITIES[cards[0]]["color"]
        if color not in options or any(CITIES[card]["color"] != color for card in cards):
            return "All cards must be City cards of the same uncured color"
        for card in cards:
            player["hand"].remove(card)
            state["player_discard"].append(card)
        state["cures"][color] = True
        player["stats"]["cures"] += 1
        _log(state, player_id, f"Discovers the {_color_name(color)} cure", f"研发出{_color_name(color, True)}解药")
        if all(state["cures"].values()):
            _log(state, None, "All four cures are discovered: the team wins", "四种解药全部研发成功：小队获胜")
            _finish(state, True, "cures")
            return None
        _medic_passive(state)
        _check_eradication(state, color)
        _spend_action(state)
        return None
    if kind == "contingency":
        if set(action) != {"type", "step", "card"}:
            return "Invalid action fields"
        if action["card"] not in _contingency_options(state, player):
            return "Choose an Event card from the Player Discard Pile"
        state["player_discard"].remove(action["card"])
        player["stored"] = action["card"]
        _log(state, player_id, f"Stores {EVENTS[action['card']]['name']} on the role card",
             f"把{EVENTS[action['card']]['name_zh']}存到角色卡上")
        _spend_action(state)
        return None
    return "Invalid action"


def _apply_event(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    player = state["players"][player_id]
    card = action["card"]
    pending = state["pending"]
    if pending and pending["type"] == "forecast":
        if card != "forecast" or set(action) != {"type", "step", "card", "order"}:
            return "Finish arranging the Forecast cards first"
        order = action["order"]
        if sorted(order) != sorted(pending["cards"]):
            return "Arrange exactly the revealed infection cards"
        state["infection_deck"][-len(order):] = list(reversed(order))
        state["pending"] = None
        if player["role"] == "contingency_planner" and player["stored"] == "forecast":
            player["stored"] = None
        else:
            player["hand"].remove("forecast")
            state["player_discard"].append("forecast")
        player["stats"]["events"] += 1
        _log(state, player_id, "Forecast is arranged and placed back on the deck", "预测已重新排列并放回牌堆顶")
        return None
    else:
        available = _playable_events(state, player_id)
        if card not in available:
            return "You cannot play that Event card now"
        fields = {"type", "step", "card"}
        if card == "airlift":
            fields |= {"pawn", "city"}
        elif card == "government_grant":
            fields |= {"city"} | ({"source"} if "source" in action else set())
        elif card == "resilient_population":
            fields |= {"infection_card"}
        elif card == "forecast":
            fields = {"type", "step", "card"}
        if set(action) != fields:
            return "Invalid action fields"
        if card == "airlift":
            if action["pawn"] not in state["players"]:
                return "Unknown pawn"
            state["players"][action["pawn"]]["location"] = action["city"]
            _log(state, player_id, f"Airlift moves a pawn to {_name(action['city'])}",
                 f"空运把棋子送到{_name(action['city'], True)}")
            _medic_passive(state)
        elif card == "forecast":
            top = state["infection_deck"][-6:]
            state["pending"] = {"type": "forecast", "player": player_id, "cards": list(top)}
            _log(state, player_id, "plays Forecast and examines the top infection cards",
                 "打出预测，查看感染牌堆顶的牌")
            return None
        elif card == "government_grant":
            error = _station_target(state, action["city"], action.get("source"))
            if error:
                return error
            _place_station(state, action["city"], action.get("source"))
            _log(state, player_id, f"Government Grant builds a station in {_name(action['city'])}",
                 f"政府拨款在{_name(action['city'], True)}建造研究站")
        elif card == "one_quiet_night":
            state["quiet_night"] = True
            _log(state, player_id, "plays One Quiet Night", "打出宁静一夜")
        elif card == "resilient_population":
            if action["infection_card"] not in state["infection_discard"]:
                return "Choose a card from the Infection Discard Pile"
            state["infection_discard"].remove(action["infection_card"])
            state["removed_infection"].append(action["infection_card"])
            _log(state, player_id, f"Resilient Population removes {_name(action['infection_card'])} from the game",
                 f"韧性人群把{_name(action['infection_card'], True)}移出游戏")
        if available[card] == "stored":
            player["stored"] = None
        else:
            player["hand"].remove(card)
            state["player_discard"].append(card)
        player["stats"]["events"] += 1
        if state["pending"] and state["pending"]["type"] == "discard" and _discard_count(state) <= 0:
            _resume_discard(state)
    return None


def _legal_details(state: Dict, viewer_id: str) -> Dict:
    details: Dict = {"moves": {}, "treat": {}, "build": None, "share": [], "cure": {}, "contingency": [],
                     "events": {}, "discard": 0, "forecast": None}
    if viewer_id not in state["players"] or state["game_over"]:
        return details
    pending = state["pending"]
    if pending and pending["type"] == "forecast":
        details["forecast"] = {"player": pending["player"], "cards": list(pending["cards"])}
        return details
    if state["phase"] == "discard" and pending["player"] == viewer_id:
        details["discard"] = _discard_count(state)
    details["events"] = _playable_events(state, viewer_id)
    if state["phase"] == "actions" and viewer_id == _turn_player(state):
        player = state["players"][viewer_id]
        details["moves"] = _move_options(state, viewer_id)
        details["treat"] = _treat_options(state, player)
        details["build"] = _build_options(state, player)
        details["share"] = _share_options(state, viewer_id)
        details["cure"] = _cure_options(state, player)
        details["contingency"] = _contingency_options(state, player)
    return details


# ------------------------------------------------------------------ bot helpers
def _threats(state: Dict) -> Dict[str, float]:
    discard = set(state["infection_discard"])
    threats = {}
    for city_id, cubes in state["cubes"].items():
        if not cubes:
            continue
        value = {1: 0.3, 2: 4.0, 3: 40.0}[cubes]
        if city_id in discard:
            value = {1: 1.0, 2: 14.0, 3: 46.0}[cubes]
        if state["cures"][CITIES[city_id]["color"]]:
            value *= 0.35
        threats[city_id] = value
    return threats


def _focus_color(state: Dict) -> Optional[str]:
    """The uncured color the team currently holds the most cards of."""
    totals: Counter = Counter()
    for player in state["players"].values():
        totals.update(CITIES[card]["color"] for card in _city_cards(player))
    best: Counter = Counter()
    for player in state["players"].values():
        counts = Counter(CITIES[card]["color"] for card in _city_cards(player))
        for color, amount in counts.items():
            best[color] = max(best[color], min(amount, _cure_need(player)))
    open_colors = [color for color in COLORS if not state["cures"][color]]
    return max(open_colors, key=lambda color: (best[color], totals[color], color)) if open_colors else None


def _team_plans(state: Dict) -> List[Dict]:
    """Rendezvous plans: a player who is one or two cards short of a cure meets the card holder."""
    plans = []
    for color in COLORS:
        if state["cures"][color]:
            continue
        holders = {player_id: [card for card in _city_cards(player) if CITIES[card]["color"] == color]
                   for player_id, player in state["players"].items()}
        for receiver, cards in holders.items():
            missing = _cure_need(state["players"][receiver]) - len(cards)
            if missing < 1 or missing > 2:
                continue
            for giver, other_cards in holders.items():
                if giver == receiver or not other_cards:
                    continue
                card = min(other_cards, key=lambda entry: (
                    max(DISTANCE[state["players"][giver]["location"]][entry],
                        DISTANCE[state["players"][receiver]["location"]][entry]), entry))
                plans.append({"city": card, "giver": giver, "receiver": receiver, "card": card, "color": color})
    return plans


def _bot_discards(state: Dict, bot_id: str) -> List[str]:
    player = state["players"][bot_id]
    count = _discard_count(state)
    counts = Counter(CITIES[card]["color"] for card in _city_cards(player))
    planned = {plan["card"] for plan in _team_plans(state)}
    focus = _focus_color(state)
    team = Counter()
    for other in state["players"].values():
        if other is not player:
            team.update(CITIES[card]["color"] for card in _city_cards(other))
    keep_value = {"forecast": 1.0, "government_grant": 2.0, "resilient_population": 4.0, "airlift": 4.0, "one_quiet_night": 5.0}

    def value(card: str) -> Tuple[float, str]:
        if card in EVENTS:
            return (keep_value[card], card)
        color = CITIES[card]["color"]
        worth = counts[color] * 2.0 + min(team[color], 4) * 0.75 + (20.0 if card in planned else 0.0)
        if color == focus:
            worth += 3.0
        if state["cures"][color]:
            worth = 0.5
        return (worth, card)

    ranked = sorted(player["hand"], key=value)
    return ranked[:count]


def _bot_event(state: Dict, bot_id: str) -> Optional[Dict]:
    events = _playable_events(state, bot_id)
    if not events:
        return None
    player = state["players"][bot_id]
    threats = _threats(state)
    hot = sorted(threats, key=lambda city: (-threats[city], city))
    if "one_quiet_night" in events and not state["quiet_night"] and (state["outbreaks"] >= 4 or state["epidemics"] >= 4):
        return {"type": "event", "card": "one_quiet_night"}
    if "resilient_population" in events and state["infection_discard"]:
        worst = max(state["infection_discard"], key=lambda city: (state["cubes"][city], city))
        if state["cubes"][worst] >= 2:
            return {"type": "event", "card": "resilient_population", "infection_card": worst}
    if "airlift" in events and hot and state["cubes"][hot[0]] >= 3:
        target = hot[0]
        medics = [pid for pid, other in state["players"].items() if other["role"] == "medic"]
        pawn = medics[0] if medics else bot_id
        if DISTANCE[state["players"][pawn]["location"]][target] >= 3:
            return {"type": "event", "card": "airlift", "pawn": pawn, "city": target}
    if "government_grant" in events and player["location"] not in state["stations"]:
        counts = Counter(CITIES[card]["color"] for card in _city_cards(player))
        ready = any(amount >= _cure_need(player) and not state["cures"][color] for color, amount in counts.items())
        stations = state["stations"] or [player["location"]]
        if ready and min(DISTANCE[player["location"]][station] for station in stations) >= 2:
            action = {"type": "event", "card": "government_grant", "city": player["location"]}
            return _with_station_source(state, action)
    if "forecast" in events and state["outbreaks"] >= 3:
        return {"type": "event", "card": "forecast"}
    return None


def _with_station_source(state: Dict, action: Dict) -> Dict:
    if len(state["stations"]) < MAX_STATIONS:
        return action
    source = min(state["stations"], key=lambda city: (state["cubes"][city], city))
    return {**action, "source": source}


def _bot_turn_action(state: Dict, bot_id: str) -> Dict:
    player = state["players"][bot_id]
    location = player["location"]
    need = _cure_need(player)
    counts = Counter(CITIES[card]["color"] for card in _city_cards(player))
    options = _move_options(state, bot_id).get(bot_id, {})
    cures = _cure_options(state, player)
    if cures:
        color = max(cures, key=lambda entry: (counts[entry], entry))
        cards = [card for card in _city_cards(player) if CITIES[card]["color"] == color][:cures[color]]
        return {"type": "cure", "cards": cards}
    plans = _team_plans(state)
    for option in _share_options(state, bot_id):
        if any(plan["card"] == option["card"] and plan["giver"] == option["from"]
               and plan["receiver"] == option["to"] for plan in plans):
            return {"type": "share", **option}
    for option in _share_options(state, bot_id):
        color = CITIES[option["card"]]["color"]
        if state["cures"][color]:
            continue
        giver, receiver = state["players"][option["from"]], state["players"][option["to"]]
        have = sum(1 for card in _city_cards(receiver) if CITIES[card]["color"] == color)
        give = sum(1 for card in _city_cards(giver) if CITIES[card]["color"] == color)
        if option["from"] == bot_id and have + 1 >= _cure_need(receiver) and give < _cure_need(giver):
            return {"type": "share", **option}
        if option["to"] == bot_id and give + 1 >= need:
            return {"type": "share", **option}
    stored = _contingency_options(state, player)
    if stored:
        priority = {"one_quiet_night": 0, "resilient_population": 1, "airlift": 2, "government_grant": 3, "forecast": 4}
        return {"type": "contingency", "card": min(stored, key=lambda card: (priority[card], card))}
    ready_colors = [color for color, amount in counts.items() if amount >= need and not state["cures"][color]]
    if ready_colors:
        stations = [station for station in state["stations"] if station != location]
        build = _build_options(state, player)
        reachable = [station for station in stations if station in options]
        if reachable:
            target = min(reachable, key=lambda station: (DISTANCE[location][station], station))
            if DISTANCE[location][target] <= 1 or not build:
                return _bot_travel(state, bot_id, options, target, urgent=True)
        if build:
            action = {"type": "build", "city": location}
            return _with_station_source(state, action) if build["needs_from"] else action
        if stations:
            target = min(stations, key=lambda station: (DISTANCE[location][station], station))
            if DISTANCE[location][target] < DISTANCE[location][location] + 99 and any(
                    DISTANCE[city][target] < DISTANCE[location][target] for city in options):
                return _bot_travel(state, bot_id, options, target, urgent=True)
    treat = _treat_options(state, player)
    threats = _threats(state)
    if treat and (threats.get(location, 0) >= 8.0 or next(iter(treat)) in state["cures"]):
        return {"type": "treat", "color": next(iter(treat))}
    weights = _bot_weights(state, bot_id)
    meeting = {plan["city"] for plan in plans if bot_id in (plan["giver"], plan["receiver"])}
    ranked = sorted(weights, key=lambda city: (-weights[city] / (DISTANCE[location][city] + 1), city))
    for target in ranked:
        if target == location:
            if treat:
                return {"type": "treat", "color": next(iter(treat))}
            continue
        return _bot_travel(state, bot_id, options, target, urgent=target in meeting)
    return {"type": "end_turn"}


def _bot_weights(state: Dict, bot_id: str) -> Dict[str, float]:
    """How attractive each city is as a destination for this bot right now."""
    weights = dict(_threats(state))
    location = state["players"][bot_id]["location"]
    focus = _focus_color(state)
    for plan in _team_plans(state):
        if bot_id in (plan["giver"], plan["receiver"]):
            partner = plan["receiver"] if plan["giver"] == bot_id else plan["giver"]
            reach = max(DISTANCE[location][plan["city"]],
                        DISTANCE[state["players"][partner]["location"]][plan["city"]])
            weight = (30.0 if plan["color"] == focus else 12.0) if reach <= 5 else (12.0 if plan["color"] == focus else 4.0)
            weights[plan["city"]] = max(weights.get(plan["city"], 0.0), weight)
    return weights


def _bot_travel(state: Dict, bot_id: str, options: Dict[str, List[str]], target: str, urgent: bool = False) -> Dict:
    """Pick the single move that brings the bot closest to the target city.

    Flights are used for urgent goals (reaching a station or a meeting) even when they
    spend cards of a set, as long as the card is not part of the set being completed.
    """
    player = state["players"][bot_id]
    location = player["location"]
    hand = _city_cards(player)
    counts = Counter(CITIES[card]["color"] for card in hand)
    need = _cure_need(player)
    protected = {color for color, amount in counts.items() if amount >= need - 1 and not state["cures"][color]}
    cheapest = min(hand, key=lambda card: (counts[CITIES[card]["color"]], card)) if hand else None
    best = None
    for city_id, modes in options.items():
        gain = DISTANCE[location][target] - DISTANCE[city_id][target]
        if gain <= 0:
            continue
        for mode in modes:
            flight = mode in ("direct", "charter", "ops")
            if flight:
                card = city_id if mode == "direct" else location if mode == "charter" else cheapest
                if card is None or gain < (2 if urgent else 3):
                    continue
                color = CITIES[card]["color"]
                if not state["cures"][color] and (color in protected if urgent else counts[color] >= 2):
                    continue
            score = (gain, -1 if flight else 0, city_id, mode)
            if best is None or score > best[0]:
                best = (score, city_id, mode)
    if not best:
        return {"type": "end_turn"}
    _, city_id, mode = best
    action = {"type": "move", "pawn": bot_id, "mode": mode, "city": city_id}
    if mode == "direct":
        action["card"] = city_id
    elif mode == "charter":
        action["card"] = location
    elif mode == "ops":
        action["card"] = cheapest
    return action


# ------------------------------------------------------------------ hints
def _t(zh: str, en: str) -> Dict[str, str]:
    return {"zh": zh, "en": en}


def _player_name(state: Dict, player_id: str) -> str:
    for meta in state["player_meta"]:
        if meta["player_id"] == player_id:
            return meta.get("name") or player_id
    return player_id


def _epidemic_eta(state: Dict) -> Optional[int]:
    """Upper bound, in turns, until the next Epidemic card shows up (public information only)."""
    left = state["config"].get("epidemics", 5) - state["epidemics"]
    deck = len(state["player_deck"])
    if left <= 0 or deck <= 0:
        return None
    pile = math.ceil((deck - left) / left) + 1
    return max(1, math.ceil(pile / 2))


def _hint_notes(state: Dict) -> List[Dict[str, str]]:
    cures = sum(state["cures"].values())
    notes = [_t(f"爆发 {state['outbreaks']}/{MAX_OUTBREAKS}，感染率 {_infection_rate(state)}，已研发解药 {cures}/4。",
                f"Outbreaks {state['outbreaks']}/{MAX_OUTBREAKS}, infection rate {_infection_rate(state)}, cures {cures}/4.")]
    eta = _epidemic_eta(state)
    if eta is not None:
        notes.append(_t(f"玩家牌堆还有 {len(state['player_deck'])} 张，下一张瘟疫牌最迟约 {eta} 个回合后出现。",
                        f"The player deck holds {len(state['player_deck'])} cards, so the next Epidemic card is due within about {eta} turn(s)."))
    hot = [city for city in state["infection_discard"] if state["cubes"][city] >= 2]
    if hot:
        notes.append(_t("感染弃牌堆里有高危城市：" + "、".join(_name(city, True) for city in hot[:4]) + "。下次瘟疫后它们会重新被翻出。",
                        "Dangerous cities in the infection discard pile: " + ", ".join(_name(city) for city in hot[:4]) + ". They return after the next epidemic."))
    return notes


def _hint_item(score: float, title: Dict[str, str], reason: Dict[str, str], city: Optional[str] = None,
               target: str = "none", action: Optional[Dict] = None) -> Dict:
    return {"score": score, "title": title, "reason": reason, "city": city, "target": target, "action": action}


def _rank(items: List[Dict]) -> List[Dict]:
    ranked = []
    for rank, item in enumerate(sorted(items, key=lambda entry: -entry["score"])[:5], start=1):
        level = "high" if item["score"] >= 30 else "medium" if item["score"] >= 10 else "low"
        ranked.append({**item, "rank": rank, "level": level})
    return ranked


def _threat_reason(state: Dict, city_id: str) -> Dict[str, str]:
    cubes = state["cubes"][city_id]
    color = CITIES[city_id]["color"]
    in_discard = city_id in state["infection_discard"]
    if cubes >= 3:
        zh = f"{_name(city_id, True)}已有 3 个{_color_name(color, True)}方块，再感染一次就会爆发，并向 {len(NEIGHBORS[city_id])} 座相连城市扩散。"
        en = f"{_name(city_id)} already holds 3 {_color_name(color)} cubes. One more infection causes an outbreak that spreads to {len(NEIGHBORS[city_id])} connected cities."
        if in_discard:
            zh += "它也在感染弃牌堆里，下次瘟疫后很可能被翻出。"
            en += " It is also in the infection discard pile, so it is likely to be drawn after the next epidemic."
    elif in_discard and cubes >= 2:
        zh = f"{_name(city_id, True)}有 {cubes} 个方块且在感染弃牌堆里，下次瘟疫后会被重新翻出。"
        en = f"{_name(city_id)} has {cubes} cubes and sits in the infection discard pile, so it returns after the next epidemic."
    elif state["cures"][color]:
        zh = f"{_color_name(color, True)}已治愈，治疗会一次清空{_name(city_id, True)}的 {cubes} 个方块。"
        en = f"{_color_name(color)} is cured, so treating clears all {cubes} cubes in {_name(city_id)}."
    else:
        zh = f"{_name(city_id, True)}有 {cubes} 个方块，暂时不会爆发。"
        en = f"{_name(city_id)} has {cubes} cubes and cannot outbreak yet."
    return _t(zh, en)


def _move_label(action: Dict) -> Optional[Dict[str, str]]:
    if action.get("type") != "move":
        return None
    city = action["city"]
    zh = {"drive": "乘车到", "shuttle": "乘穿梭航班到", "direct": "直飞到", "charter": "包机飞到", "join": "会合到", "ops": "从研究站飞到"}[action["mode"]] + _name(city, True)
    en = {"drive": "drive to", "shuttle": "shuttle to", "direct": "fly directly to", "charter": "charter a flight to", "join": "move to", "ops": "fly from the station to"}[action["mode"]] + " " + _name(city)
    return _t(zh, en)


def _hint_event_items(state: Dict, player_id: str) -> List[Dict]:
    events = _playable_events(state, player_id)
    if not events:
        return []
    player = state["players"][player_id]
    location = player["location"]
    threats = _threats(state)
    hot = sorted(threats, key=lambda city: (-threats[city], city))
    items = []
    if "one_quiet_night" in events and not state["quiet_night"]:
        urgent = state["outbreaks"] >= 4 or state["epidemics"] >= 4
        rate = _infection_rate(state)
        zh = f"跳过下一次感染阶段，也就是少翻 {rate} 张感染牌。"
        en = f"It skips the next infection step, which would flip {rate} cards."
        if state["outbreaks"] >= 4:
            zh += f"爆发计数已到 {state['outbreaks']}/{MAX_OUTBREAKS}。"
            en += f" The outbreak count is already {state['outbreaks']}/{MAX_OUTBREAKS}."
        items.append(_hint_item(22.0 if urgent else 9.0, _t("打出宁静一夜", "Play One Quiet Night"), _t(zh, en),
                                target="event", action={"type": "event", "card": "one_quiet_night"}))
    if "resilient_population" in events:
        if state["infection_discard"]:
            worst = max(state["infection_discard"], key=lambda city: (state["cubes"][city], city))
            cubes = state["cubes"][worst]
            if cubes >= 2:
                items.append(_hint_item(18.0 + 6.0 * cubes,
                                        _t(f"打出韧性人群，把{_name(worst, True)}移出游戏", f"Play Resilient Population and remove {_name(worst)} from the game"),
                                        _t(f"{_name(worst, True)}有 {cubes} 个方块。移出后它不会再被翻出。", f"{_name(worst)} has {cubes} cubes. Once removed it can never be drawn again."),
                                        city=worst, target="event", action={"type": "event", "card": "resilient_population", "infection_card": worst}))
            else:
                items.append(_hint_item(4.0, _t("韧性人群可以先留着", "Hold Resilient Population for now"),
                                        _t("感染弃牌堆里没有 2 个方块以上的城市。", "No city in the infection discard pile has 2 or more cubes."),
                                        target="event", action={"type": "event", "card": "resilient_population"}))
    if "airlift" in events:
        medics = [pid for pid, other in state["players"].items() if other["role"] == "medic"]
        pawn = medics[0] if medics else player_id
        target_city = next((city for city in hot if state["cubes"][city] >= 3), None)
        steps = DISTANCE[state["players"][pawn]["location"]][target_city] if target_city else 0
        if target_city and steps >= 3:
            items.append(_hint_item(24.0, _t(f"打出空运，把{_player_name(state, pawn)}送到{_name(target_city, True)}", f"Play Airlift to send {_player_name(state, pawn)} to {_name(target_city)}"),
                                    _t(f"{_name(target_city, True)}有 3 个方块，而{_player_name(state, pawn)}离它 {steps} 步。", f"{_name(target_city)} has 3 cubes and {_player_name(state, pawn)} is {steps} moves away."),
                                    city=target_city, target="event", action={"type": "event", "card": "airlift", "pawn": pawn, "city": target_city}))
        else:
            items.append(_hint_item(4.0, _t("空运可以先留着", "Hold Airlift for now"),
                                    _t("现在没有需要紧急空运的 3 方块城市。", "No city with 3 cubes needs an emergency flight right now."),
                                    target="event", action={"type": "event", "card": "airlift"}))
    if "government_grant" in events:
        counts = Counter(CITIES[card]["color"] for card in _city_cards(player))
        ready = [color for color, amount in counts.items() if amount >= _cure_need(player) and not state["cures"][color]]
        stations = state["stations"] or [location]
        near = min(DISTANCE[location][station] for station in stations)
        if ready and near >= 2 and location not in state["stations"]:
            color = ready[0]
            items.append(_hint_item(45.0, _t(f"打出政府拨款，在{_name(location, True)}建研究站", f"Play Government Grant to build a station in {_name(location)}"),
                                    _t(f"你已集齐 {counts[color]} 张{_color_name(color, True)}城市牌，建站后可以立刻研发解药。", f"You hold {counts[color]} {_color_name(color)} City cards, so a station here lets you discover the cure at once."),
                                    city=location, target="event", action=_with_station_source(state, {"type": "event", "card": "government_grant", "city": location})))
        else:
            items.append(_hint_item(5.0, _t("政府拨款可以先留着", "Hold Government Grant for now"),
                                    _t("等有人集齐解药牌却附近没有研究站时再用。", "Save it for when someone holds a full cure set far from a station."),
                                    target="event", action={"type": "event", "card": "government_grant"}))
    if "forecast" in events:
        items.append(_hint_item(10.0, _t("打出预测，查看感染牌堆顶 6 张", "Play Forecast to see the top 6 infection cards"),
                                _t("把方块多的城市排到后面，可以避开即将发生的爆发。", "Move cities with many cubes to the bottom to dodge an upcoming outbreak."),
                                target="event", action={"type": "event", "card": "forecast"}))
    return items


def _hint_actions(state: Dict, player_id: str) -> List[Dict]:
    """Ranked suggestions for the player whose turn it is."""
    player = state["players"][player_id]
    location = player["location"]
    need = _cure_need(player)
    counts = Counter(CITIES[card]["color"] for card in _city_cards(player))
    threats = _threats(state)
    plans = _team_plans(state)
    focus = _focus_color(state)
    options = _move_options(state, player_id).get(player_id, {})
    items: List[Dict] = []
    cures = _cure_options(state, player)
    for color, amount in cures.items():
        cards = [card for card in _city_cards(player) if CITIES[card]["color"] == color][:amount]
        items.append(_hint_item(100.0, _t(f"立刻研发{_color_name(color, True)}解药", f"Discover the {_color_name(color)} cure now"),
                                _t(f"你手里有 {len(cards)} 张{_color_name(color, True)}城市牌，又正站在{_name(location, True)}的研究站上。解药是获胜的唯一途径，治愈后治疗该颜色一次就能清空。",
                                   f"You hold {len(cards)} {_color_name(color)} City cards and stand on the research station in {_name(location)}. Cures are the only way to win, and a cured color is cleared in one Treat."),
                                city=location, target="hand", action={"type": "cure", "cards": cards}))
    ready = [color for color, amount in counts.items() if amount >= need and not state["cures"][color] and color not in cures]
    if ready:
        color = max(ready, key=lambda entry: (counts[entry], entry))
        stations = [station for station in state["stations"] if station != location]
        build = _build_options(state, player)
        nearest = min(stations, key=lambda station: (DISTANCE[location][station], station)) if stations else None
        steps = DISTANCE[location][nearest] if nearest else None
        if build and (steps is None or steps > 1):
            items.append(_hint_item(85.0, _t(f"在{_name(location, True)}建造研究站，然后研发{_color_name(color, True)}解药", f"Build a research station in {_name(location)} and discover the {_color_name(color)} cure"),
                                    _t(f"你已集齐 {counts[color]} 张{_color_name(color, True)}城市牌，足够研发解药。手里有{_name(location, True)}的城市牌，建站只要 1 个行动。",
                                       f"You already hold {counts[color]} {_color_name(color)} City cards, enough for the cure. You hold the {_name(location)} card, so building costs 1 action."),
                                    city=location, target="city", action=_with_station_source(state, {"type": "build", "city": location})))
        elif nearest:
            next_step = _move_label(_bot_travel(state, player_id, options, nearest, urgent=True))
            items.append(_hint_item(90.0 - 10.0 * steps,
                                    _t(f"带着 {counts[color]} 张{_color_name(color, True)}牌去{_name(nearest, True)}的研究站", f"Take your {counts[color]} {_color_name(color)} cards to the research station in {_name(nearest)}"),
                                    _t(f"你已集齐 {counts[color]} 张{_color_name(color, True)}城市牌。最近的研究站在{_name(nearest, True)}，{steps} 步之外，到站后即可研发解药。" + (f"下一步：{next_step['zh']}。" if next_step else ""),
                                       f"You already hold {counts[color]} {_color_name(color)} City cards. The nearest station is in {_name(nearest)}, {steps} move(s) away." + (f" Next: {next_step['en']}." if next_step else "")),
                                    city=nearest, target="city"))
    for color, amount in _treat_options(state, player).items():
        cubes = state["cubes"][location]
        score = {1: 0.6, 2: 8.0, 3: 80.0}[cubes]
        if location in state["infection_discard"]:
            score = {1: 1.0, 2: 28.0, 3: 92.0}[cubes]
        if state["cures"][color]:
            score = max(score, 14.0)
        reason = _threat_reason(state, location)
        if player["role"] == "medic" and cubes > 1:
            reason = _t(reason["zh"] + "医务兵一次就能清空。", reason["en"] + " As the Medic you clear them all at once.")
        items.append(_hint_item(score, _t(f"在{_name(location, True)}治疗{_color_name(color, True)}（移除 {amount} 个方块）", f"Treat {_color_name(color)} in {_name(location)} (removes {amount} cube(s))"),
                                reason, city=location, target="city", action={"type": "treat", "color": color}))
    for option in _share_options(state, player_id):
        color = CITIES[option["card"]]["color"]
        if state["cures"][color]:
            continue
        receiver = state["players"][option["to"]]
        have = sum(1 for card in _city_cards(receiver) if CITIES[card]["color"] == color)
        receiver_need = _cure_need(receiver)
        if have + 1 < receiver_need:
            continue
        give = option["from"] == player_id
        other = option["to"] if give else option["from"]
        matched = any(plan["card"] == option["card"] and plan["giver"] == option["from"] and plan["receiver"] == option["to"] for plan in plans)
        title = _t((f"把{_name(option['card'], True)}交给" if give else f"从队友手里拿到{_name(option['card'], True)}，对方是") + _player_name(state, other),
                   (f"Give {_name(option['card'])} to " if give else f"Take {_name(option['card'])} from ") + _player_name(state, other))
        items.append(_hint_item((32.0 if matched else 26.0) + (6.0 if color == focus else 0.0), title,
                                _t(f"{_player_name(state, other)}已有 {have}/{receiver_need} 张{_color_name(color, True)}城市牌，这张牌让它更接近解药。",
                                   f"{_player_name(state, other)} already holds {have} of {receiver_need} {_color_name(color)} City cards, so this brings a cure closer."),
                                city=location, target="city", action={"type": "share", **option}))
    for plan in plans:
        if player_id not in (plan["giver"], plan["receiver"]) or plan["city"] == location:
            continue
        partner = plan["receiver"] if plan["giver"] == player_id else plan["giver"]
        steps = DISTANCE[location][plan["city"]]
        partner_steps = DISTANCE[state["players"][partner]["location"]][plan["city"]]
        receiver = state["players"][plan["receiver"]]
        have = sum(1 for card in _city_cards(receiver) if CITIES[card]["color"] == plan["color"])
        receiver_need = _cure_need(receiver)
        holder = _player_name(state, plan["giver"])
        next_step = _move_label(_bot_travel(state, player_id, options, plan["city"], urgent=True))
        items.append(_hint_item((36.0 if plan["color"] == focus else 24.0) / (steps + 1),
                                _t(f"去{_name(plan['city'], True)}与{_player_name(state, partner)}会合，交换{_color_name(plan['color'], True)}牌", f"Meet {_player_name(state, partner)} in {_name(plan['city'])} to exchange {_color_name(plan['color'])} cards"),
                                _t(f"{_player_name(state, plan['receiver'])}已有 {have}/{receiver_need} 张{_color_name(plan['color'], True)}牌，缺的在{holder}手里。在{_name(plan['city'], True)}会合就能分享，你离那里 {steps} 步，{_player_name(state, partner)} {partner_steps} 步。" + (f"下一步：{next_step['zh']}。" if next_step else ""),
                                   f"{_player_name(state, plan['receiver'])} already holds {have} of {receiver_need} {_color_name(plan['color'])} cards and {holder} has the missing one. Sharing needs both of you in {_name(plan['city'])}: you are {steps} move(s) away and {_player_name(state, partner)} {partner_steps}." + (f" Next: {next_step['en']}." if next_step else "")),
                                city=plan["city"], target="city"))
    for color, amount in counts.items():
        if state["cures"][color] or amount >= need or amount < need - 2:
            continue
        if any(plan["receiver"] == player_id and plan["color"] == color for plan in plans):
            continue
        items.append(_hint_item(14.0 if color == focus else 10.0,
                                _t(f"继续收集{_color_name(color, True)}城市牌（已有 {amount}/{need}）", f"Keep collecting {_color_name(color)} City cards ({amount} of {need} so far)"),
                                _t(f"还差 {need - amount} 张。抽牌时留下这个颜色，也可以让队友在同城交给你。", f"You need {need - amount} more. Keep this color when you draw, or ask a teammate to hand one over in the same city."),
                                target="hand"))
    far = sorted((city for city in threats if city != location and threats[city] >= 4.0),
                 key=lambda city: (-threats[city] / (DISTANCE[location][city] + 1), city))[:3]
    for city_id in far:
        steps = DISTANCE[location][city_id]
        next_step = _move_label(_bot_travel(state, player_id, options, city_id))
        reason = _threat_reason(state, city_id)
        items.append(_hint_item(threats[city_id] / (steps + 1),
                                _t(f"前往{_name(city_id, True)}，处理那里的 {state['cubes'][city_id]} 个方块", f"Go to {_name(city_id)} and deal with its {state['cubes'][city_id]} cube(s)"),
                                _t(reason["zh"] + f"从{_name(location, True)}过去要 {steps} 步。" + (f"下一步：{next_step['zh']}。" if next_step else ""),
                                   reason["en"] + f" It is {steps} move(s) from {_name(location)}." + (f" Next: {next_step['en']}." if next_step else "")),
                                city=city_id, target="city"))
    build = _build_options(state, player)
    if build and not ready:
        items.append(_hint_item(6.0, _t(f"在{_name(location, True)}建造研究站", f"Build a research station in {_name(location)}"),
                                _t("研究站用来研发解药和乘穿梭航班。手里有这座城市的牌。", "Stations are needed for cures and Shuttle Flights. You hold this city's card."),
                                city=location, target="city", action={"type": "build", "city": location}))
    for card in _contingency_options(state, player):
        items.append(_hint_item(12.0, _t(f"把{EVENTS[card]['name_zh']}存到角色卡上", f"Store {EVENTS[card]['name']} on your role card"),
                                _t("存起来的事件牌不计入手牌上限，之后可以当作手牌打出。", "A stored Event card does not count against your hand limit and can be played later."),
                                target="hand", action={"type": "contingency", "card": card}))
    items.extend(_hint_event_items(state, player_id))
    items.append(_hint_item(0.0, _t("结束回合", "End the turn"),
                            _t("以上都不值得做时，结束回合可以抽 2 张牌。牌是研发解药的原料。", "If none of the above is worth an action, ending the turn draws 2 cards, which is how cures are built."),
                            target="end_turn", action={"type": "end_turn"}))
    return _rank(items)


def _hint(state: Dict, viewer_id: str) -> Dict:
    """What the viewer can do now, ranked by priority, with the reason for each suggestion."""
    notes = _hint_notes(state)
    if viewer_id not in state["players"]:
        return {"kind": "spectator", "headline": _t("观战中。", "Spectating."), "items": [], "team": [], "notes": notes}
    phase = state["phase"]
    if phase in ("final", "game_over"):
        result = state["result"] or {"won": False, "reason": "cures"}
        if phase == "game_over":
            headline = _t("对局已结束。", "The game is over.")
        else:
            headline = _t("小队获胜！请确认结果。" if result["won"] else "小队失败。请确认结果。", "The team wins! Confirm the result." if result["won"] else "The team loses. Confirm the result.")
        items = [] if phase == "game_over" else [_hint_item(10.0, _t("确认结果", "Confirm the result"), _t("所有玩家确认后才能重新开始。", "Play Again becomes available after every player confirms."), target="review")]
        return {"kind": "over", "headline": headline, "items": _rank(items), "team": [], "notes": notes}
    if phase == "review":
        confirmed = viewer_id in state["ready"]
        items = [_hint_item(10.0, _t("已确认，等待其他玩家" if confirmed else "点击 Next Round 继续", "Already confirmed" if confirmed else "Click Next Round to continue"),
                            _t("所有玩家确认后才进入下一回合。趁现在查看版图。", "The next turn starts after every player confirms. Use the pause to study the board."), target="review")]
        return {"kind": "review", "headline": _t(f"第 {state['review']['turn']} 回合结束。", f"Turn {state['review']['turn']} is complete."), "items": _rank(items), "team": [], "notes": notes}
    pending = state["pending"]
    if pending and pending["type"] == "forecast":
        if pending["player"] != viewer_id:
            return {"kind": "waiting", "headline": _t(f"{_player_name(state, pending['player'])}正在排列预测。", f"{_player_name(state, pending['player'])} is arranging Forecast."), "items": [], "team": [], "notes": notes}
        ordered = sorted(pending["cards"], key=lambda city: (state["cubes"][city], city))
        items = [_hint_item(10.0, _t(f"把{_name(city, True)}排在前面", f"Put {_name(city)} near the top"),
                            _t(f"它只有 {state['cubes'][city]} 个方块，先被翻出也安全。", f"It has only {state['cubes'][city]} cube(s), so drawing it early is safe."), city=city, target="city")
                 for city in ordered[:2]]
        items += [_hint_item(20.0, _t(f"把{_name(city, True)}排到后面", f"Move {_name(city)} to the bottom"),
                             _t(f"它有 {state['cubes'][city]} 个方块，越晚翻出越好。", f"It has {state['cubes'][city]} cubes, so the later it comes up the better."), city=city, target="city")
                  for city in reversed(ordered[-2:]) if state["cubes"][city] >= 2]
        return {"kind": "pending", "headline": _t("请排列预测揭示的感染牌，方块多的排后面。", "Arrange the revealed infection cards and put the dangerous ones last."), "items": _rank(items), "team": [], "notes": notes}
    if phase == "discard":
        if pending["player"] != viewer_id:
            return {"kind": "waiting", "headline": _t(f"{_player_name(state, pending['player'])}正在弃牌。", f"{_player_name(state, pending['player'])} is discarding."), "items": [], "team": [], "notes": notes}
        player = state["players"][viewer_id]
        counts = Counter(CITIES[card]["color"] for card in _city_cards(player))
        cards = _bot_discards(state, viewer_id)
        items = []
        for card in cards:
            if card in EVENTS:
                reason = _t("事件牌灵活，通常留到需要时再打。", "Event cards are flexible, so keep them until needed.")
                title = _t(f"弃掉{EVENTS[card]['name_zh']}", f"Discard {EVENTS[card]['name']}")
            else:
                color = CITIES[card]["color"]
                reason = _t(f"你手里有 {counts[color]} 张{_color_name(color, True)}牌，这一张对解药的贡献最小。", f"You hold {counts[color]} {_color_name(color)} cards, and this one contributes least to a cure.")
                if state["cures"][color]:
                    reason = _t(f"{_color_name(color, True)}已治愈，这张牌不再有用。", f"{_color_name(color)} is already cured, so this card is no longer useful.")
                title = _t(f"弃掉{_name(card, True)}", f"Discard {_name(card)}")
            items.append(_hint_item(10.0, title, reason, city=card if card in CITIES else None, target="hand", action={"type": "discard", "cards": [card]}))
        return {"kind": "pending", "headline": _t(f"手牌超过 {HAND_LIMIT} 张，需要弃掉 {len(cards)} 张。", f"Your hand exceeds {HAND_LIMIT} cards, so discard {len(cards)}."), "items": _rank(items), "team": [], "notes": notes}
    active_id = _turn_player(state)
    if viewer_id == active_id:
        items = _hint_actions(state, viewer_id)
        top = items[0]["title"] if items else _t("结束回合", "End the turn")
        headline = _t(f"轮到你，还剩 {state['actions_left']} 个行动。最优先：{top['zh']}。", f"It is your turn with {state['actions_left']} action(s) left. Top priority: {top['en']}.")
        return {"kind": "actions", "headline": headline, "items": items, "team": [], "notes": notes}
    team = _hint_actions(state, active_id)[:2]
    return {"kind": "waiting",
            "headline": _t(f"现在是{_player_name(state, active_id)}的回合，还剩 {state['actions_left']} 个行动。", f"It is {_player_name(state, active_id)}'s turn with {state['actions_left']} action(s) left."),
            "items": _rank(_hint_event_items(state, viewer_id)), "team": team, "notes": notes}
