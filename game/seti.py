"""SETI: Search for Extraterrestrial Intelligence — base game for 2-4 players.

Rules follow the Czech Games Edition base-game rulebook. Scope decisions,
interpretive defaults and the bot design are documented in designs/task239.md.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


ASSET_DIR = Path(__file__).parent / "assets/seti"
DATA = json.loads((ASSET_DIR / "board.json").read_text(encoding="utf-8"))
CARD_LIST = json.loads((ASSET_DIR / "cards.json").read_text(encoding="utf-8"))["cards"]
CARDS: Dict[str, Dict] = {card["id"]: card for card in CARD_LIST}
MAIN_DECK_IDS = [card["id"] for card in CARD_LIST if not card["species"]]
SPECIES_CARD_IDS: Dict[str, List[str]] = {}
for _card in CARD_LIST:
    if _card["species"]:
        SPECIES_CARD_IDS.setdefault(_card["species"], []).append(_card["id"])

START = DATA["starting"]
RINGS = DATA["rings"]
PLANETS = DATA["planets"]
SECTOR_DEFS = {entry["id"]: entry for entry in DATA["sectors"]}
TECH_DEFS = {entry["id"]: entry for entry in DATA["techs"]}
GOLD_DEFS = {entry["id"]: entry for entry in DATA["gold_tiles"]}
ALIEN_DEFS = {entry["id"]: entry for entry in DATA["aliens"]}
TRACE_TYPES = ("signal", "planet", "data")
LOG_LIMIT = 80

PLANET_CELL: Dict[str, Tuple[int, int]] = {}
EARTH_CELL = (0, 0)
for _ring_index, _cells in enumerate(RINGS):
    for _cell_index, _cell in enumerate(_cells):
        if _cell["kind"] == "earth":
            EARTH_CELL = (_ring_index, _cell_index)
        elif _cell.get("planet"):
            PLANET_CELL[_cell["planet"]] = (_ring_index, _cell_index)

CONFIG_SCHEMA = {
    "type": "object",
    "properties": {"seed": {"type": ["integer", "null"]}},
    "additionalProperties": False,
}
ACTION_SCHEMA = {
    "type": "object",
    "required": ["type", "revision"],
    "properties": {
        "type": {
            "enum": [
                "launch", "orbit", "land", "scan", "analyze", "play_card", "research", "pass",
                "buy_move", "move_probe", "place_data", "discard_card", "exchange", "buy_card",
                "complete_mission", "end_turn", "choose", "continue", "confirm_end",
            ]
        },
        "revision": {"type": "integer", "minimum": 0},
        "uid": {"type": "integer", "minimum": 1},
        "planet": {"type": "string", "enum": list(PLANETS)},
        "moon": {"type": "string"},
        "probe": {"type": "integer", "minimum": 0},
        "ring": {"type": "integer", "minimum": 0, "maximum": 2},
        "sector": {"type": "integer", "minimum": 0, "maximum": 7},
        "tech": {"type": "string", "enum": list(TECH_DEFS)},
        "give": {"enum": ["credits", "energy", "cards"]},
        "get": {"enum": ["credits", "energy", "cards"]},
        "from": {"enum": ["row", "deck"]},
        "option": {"type": "string"},
    },
    "additionalProperties": False,
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)

TECH_BOTTOM_REWARDS = {
    "comp_credits": {"credits": 2},
    "comp_energy": {"energy": 2},
    "comp_publicity": {"publicity": 1, "cards": 1},
    "comp_data": {"data": 2, "score": 1},
}


# ------------------------------------------------------------------ basics --
def _log(state: Dict, player_id: Optional[str], en: str, zh: str) -> None:
    state["log"].append({"round": state["round"], "player_id": player_id, "en": en, "zh": zh})
    if len(state["log"]) > LOG_LIMIT:
        del state["log"][:-LOG_LIMIT]


def _player(state: Dict, player_id: str) -> Dict:
    return state["players"][player_id]


def _card_name(card_id: str, lang: str = "en") -> str:
    return CARDS[card_id]["name"].get(lang) or CARDS[card_id]["name"]["en"]


def _body_name(body_id: str, lang: str = "en") -> str:
    if body_id == "earth":
        return "Earth" if lang == "en" else "地球"
    return PLANETS[body_id]["name"].get(lang) or PLANETS[body_id]["name"]["en"]


def _star_name(sector_id: int, lang: str = "en") -> str:
    star = SECTOR_DEFS[sector_id]["star"]
    return star.get(lang) or star["en"]


def _can_pay(player: Dict, cost: Dict) -> bool:
    return all(player.get(res, 0) >= amount for res, amount in (cost or {}).items())


def _pay(player: Dict, cost: Dict) -> None:
    for res, amount in (cost or {}).items():
        player[res] -= amount


def _add_score(state: Dict, player_id: str, points: int, en: str, zh: str) -> None:
    if not points:
        return
    player = _player(state, player_id)
    player["score"] += points
    player["score_log"].append({"round": state["round"], "points": points, "en": en, "zh": zh})
    if len(player["score_log"]) > 80:
        del player["score_log"][:-80]


def _gain(state: Dict, player_id: str, res: str, amount: int) -> None:
    if amount <= 0:
        return
    player = _player(state, player_id)
    if res == "score":
        _add_score(state, player_id, amount, "Points", "得分")
    elif res == "cards":
        for _ in range(amount):
            _draw_to_hand(state, player_id)
    elif res == "moves":
        player["moves"] += amount
    elif res == "publicity":
        player["publicity"] = min(START["publicity_max"], player["publicity"] + amount)
    elif res == "data":
        room = START["data_pool_max"] - player["data_pool"]
        player["data_pool"] += max(0, min(amount, room))
    else:
        player[res] += amount


def _reward_summary(reward: Dict, lang: str) -> str:
    labels_en = {"credits": "credits", "energy": "energy", "publicity": "publicity",
                 "data": "data", "score": "points", "cards": "cards", "moves": "movement",
                 "tuck": "income tuck"}
    labels_zh = {"credits": "信用点", "energy": "能量", "publicity": "声望",
                 "data": "数据", "score": "分", "cards": "张牌", "moves": "移动力",
                 "tuck": "次收入 tuck"}
    parts = []
    for res, amount in reward.items():
        if not amount:
            continue
        if res == "trace":
            parts.append("life trace" if lang == "en" else "生命痕迹")
            continue
        label = (labels_en if lang == "en" else labels_zh).get(res, res)
        parts.append(f"{amount} {label}")
    return ", ".join(parts)


# ------------------------------------------------------------- cards/deck ----
def _new_instance(state: Dict, card_id: str) -> Dict:
    uid = state["next_uid"]
    state["next_uid"] += 1
    return {"uid": uid, "id": card_id}


def _draw_instance(state: Dict) -> Optional[Dict]:
    if not state["deck"]:
        if not state["discard"]:
            return None
        state["deck"] = state["discard"]
        state["discard"] = []
        _rng(state).shuffle(state["deck"])
    return state["deck"].pop() if state["deck"] else None


def _draw_to_hand(state: Dict, player_id: str, instance: Optional[Dict] = None) -> bool:
    inst = instance or _draw_instance(state)
    if not inst:
        return False
    _player(state, player_id)["hand"].append(inst)
    return True


def _take_from_hand(state: Dict, player_id: str, uid: int) -> Optional[Dict]:
    hand = _player(state, player_id)["hand"]
    for index, inst in enumerate(hand):
        if inst["uid"] == uid:
            return hand.pop(index)
    return None


def _refill_row(state: Dict) -> None:
    while len(state["card_row"]) < START["card_row_size"]:
        inst = _draw_instance(state)
        if not inst:
            break
        state["card_row"].append(inst)


def _hand_count(state: Dict, player_id: str) -> int:
    """Cards that count toward the pass hand limit (Exertian species cards do not)."""
    exempt = _alien_revealed(state, "exertians")
    return sum(1 for inst in _player(state, player_id)["hand"]
               if not (exempt and CARDS[inst["id"]]["species"]))


# ------------------------------------------------------------------ board ---
def _cell_at(state: Dict, ring: int, sector: int) -> Tuple[Dict, int]:
    cell_index = (sector - state["rings"]["offsets"][ring]) % 8
    return RINGS[ring][cell_index], cell_index


def _body_ring(body_id: str) -> int:
    return EARTH_CELL[0] if body_id == "earth" else PLANET_CELL[body_id][0]


def _body_sector(state: Dict, body_id: str) -> int:
    if body_id == "earth":
        ring, cell = EARTH_CELL
    else:
        ring, cell = PLANET_CELL[body_id]
    return (cell + state["rings"]["offsets"][ring]) % 8


def _refresh_attached(state: Dict, probe: Dict) -> None:
    cell, _ = _cell_at(state, probe["ring"], probe["sector"])
    probe["attached"] = probe["ring"] + 1 if cell.get("gap") else probe["ring"]


def _probes_in_space(state: Dict, player_id: str) -> List[int]:
    return [index for index, probe in enumerate(state["probes"]) if probe["owner"] == player_id]


def _probe_on_body(state: Dict, player_id: str, body_id: str) -> Optional[int]:
    ring = _body_ring(body_id)
    sector = _body_sector(state, body_id)
    for index, probe in enumerate(state["probes"]):
        if probe["owner"] == player_id and probe["ring"] == ring and probe["sector"] == sector:
            return index
    return None


def _sector(state: Dict, sector_id: int) -> Dict:
    return state["sectors"][str(sector_id)]


def _sector_at_position(state: Dict, position: int) -> int:
    return state["sector_positions"][position % 8]


def _sector_free(state: Dict, sector_id: int) -> int:
    return max(0, SECTOR_DEFS[sector_id]["capacity"] - len(_sector(state, sector_id)["markers"]))


def _earth_sector(state: Dict) -> int:
    return _sector_at_position(state, _body_sector(state, "earth"))


def _probe_limit(state: Dict, player_id: str) -> int:
    techs = {entry["id"] for entry in _player(state, player_id)["techs"]}
    return START["probe_limit"] + (1 if "probe_2" in techs else 0)


def _has_tech(state: Dict, player_id: str, tech_id: str) -> bool:
    return any(entry["id"] == tech_id for entry in _player(state, player_id)["techs"])


def _alien_revealed(state: Dict, species_id: str) -> bool:
    return any(alien["id"] == species_id and alien["revealed"] for alien in state["aliens"])


def _has_moon_access(state: Dict, player_id: str) -> bool:
    return _has_tech(state, player_id, "probe_moon") or _alien_revealed(state, "oumuamua")


def _land_cost(state: Dict, player_id: str, planet_id: str) -> int:
    if state["planets"][planet_id]["orbiters"]:
        base = START["land_cost_with_orbiter"]["energy"]
    else:
        base = START["land_cost"]["energy"]
    if _has_tech(state, player_id, "probe_land"):
        base -= 1
    return max(1, base)


def _visit(state: Dict, player_id: str, ring: int, sector: int) -> None:
    cell, _ = _cell_at(state, ring, sector)
    if cell["kind"] == "earth" or not cell.get("publicity"):
        return
    extra = 1 if (_has_tech(state, player_id, "probe_asteroid")
                  and cell["kind"] in ("asteroid", "comet")) else 0
    _gain(state, player_id, "publicity", 1 + extra)


def _adjacent(ring_a: int, sector_a: int, ring_b: int, sector_b: int) -> bool:
    if ring_a == ring_b:
        return (sector_b - sector_a) % 8 in (1, 7)
    return sector_a == sector_b and abs(ring_a - ring_b) == 1


def _move_cost(state: Dict, player_id: str, probe: Dict) -> int:
    cell, _ = _cell_at(state, probe["ring"], probe["sector"])
    if cell["kind"] == "asteroid" and not _has_tech(state, player_id, "probe_asteroid"):
        return 2
    return 1


def _rotate(state: Dict) -> None:
    step = state["rotation_step"]
    discs = step + 1
    for ring in range(discs):
        state["rings"]["offsets"][ring] = (state["rings"]["offsets"][ring] + 1) % 8
    for probe in state["probes"]:
        if probe["attached"] <= step:
            probe["sector"] = (probe["sector"] + 1) % 8
    for probe in state["probes"]:
        if probe["ring"] < discs and probe["attached"] > step:
            cell, _ = _cell_at(state, probe["ring"], probe["sector"])
            if not cell.get("gap"):
                probe["sector"] = (probe["sector"] + 1) % 8
                _visit(state, probe["owner"], probe["ring"], probe["sector"])
    state["rotation_step"] = (step + 1) % 3
    _log(state, None, f"Solar system rotated (disc {discs}).", f"太阳系旋转（转动第 {discs} 层圆盘）。")


# ------------------------------------------------------------- signals -------
def _mark_signal(state: Dict, player_id: str, sector_id: int) -> None:
    sector = _sector(state, sector_id)
    free = _sector_free(state, sector_id)
    before = _player(state, player_id)["data_pool"]
    if free > 0:
        _gain(state, player_id, "data", 1)
    got_data = _player(state, player_id)["data_pool"] - before
    sector["markers"].append(player_id)
    placed = len(sector["markers"])
    points = 0
    if free > 0 and placed == 2:
        points = START["second_signal_points"]
        _add_score(state, player_id, points, "Second signal in a sector", "扇区第二个信号")
    _log(state, player_id,
         f"Marked a signal in {SECTOR_DEFS[sector_id]['star']['en']}"
         + (f" (+1 data, +{points} points)." if free > 0 else " (no data left)."),
         f"在{_star_name(sector_id, 'zh')}标记了信号"
         + (f"（+1 数据，+{points} 分）。" if free > 0 else "（该扇区数据已取完）。"))
    _trigger(state, player_id, "signal")
    if free <= 1:
        _resolve_sector(state, sector_id)


def _resolve_sector(state: Dict, sector_id: int) -> None:
    sector = _sector(state, sector_id)
    placed_at: Dict[str, List[int]] = {}
    for index, owner in enumerate(sector["markers"]):
        placed_at.setdefault(owner, []).append(index)
    if not placed_at:
        return
    ranking = sorted(placed_at, key=lambda owner: (len(placed_at[owner]), max(placed_at[owner])), reverse=True)
    winner = ranking[0]
    second = ranking[1] if len(ranking) > 1 else None
    reward = SECTOR_DEFS[sector_id]["reward"]
    _player(state, winner)["sector_wins"] += 1
    sector["wins"].append(winner)
    _apply_reward(state, winner, reward, f"Won sector {SECTOR_DEFS[sector_id]['star']['en']}",
                  f"赢得{_star_name(sector_id, 'zh')}扇区")
    for owner in placed_at:
        _gain(state, owner, "publicity", 1)
    sector["markers"] = [second] if second else []
    _log(state, winner,
         f"Completed sector {SECTOR_DEFS[sector_id]['star']['en']}: {_reward_summary(reward, 'en')}.",
         f"完成{_star_name(sector_id, 'zh')}扇区：{_reward_summary(reward, 'zh')}。")
    _trigger(state, winner, "sector_win")


# ---------------------------------------------------------- life traces ------
def _trace_options(state: Dict, kind: str) -> List[Dict]:
    options = []
    for index, alien in enumerate(state["aliens"]):
        if not alien["revealed"]:
            for trace_type in TRACE_TYPES:
                if alien["discovery"][trace_type] is not None:
                    continue
                if kind != "any" and kind != trace_type:
                    continue
                board = "A" if index == 0 else "B"
                options.append({
                    "id": f"discovery:{index}:{trace_type}",
                    "en": f"Discovery space on species board {board} ({trace_type} trace): "
                          f"+{START['trace_points']} points, +{START['trace_publicity']} publicity",
                    "zh": f"物种板 {board} 的发现格（{_trace_label(trace_type, 'zh')}痕迹）："
                          f"+{START['trace_points']} 分，+{START['trace_publicity']} 声望",
                })
        else:
            species = ALIEN_DEFS[alien["id"]]
            for r_index, space in enumerate(alien["research"]):
                if space["owner"] is not None:
                    continue
                if kind != "any" and kind != space["trace"]:
                    continue
                options.append({
                    "id": f"research:{index}:{r_index}",
                    "en": f"{species['name']['en']} research space {r_index + 1} "
                          f"({space['trace']} trace): {_reward_summary(space['reward'], 'en')}",
                    "zh": f"{species['name']['zh']}研究格 {r_index + 1}"
                          f"（{_trace_label(space['trace'], 'zh')}痕迹）：{_reward_summary(space['reward'], 'zh')}",
                })
    for index in range(len(state["aliens"])):
        board = "A" if index == 0 else "B"
        options.append({
            "id": f"overflow:{index}",
            "en": f"Overflow space on species board {board}: +{START['overflow_points']} points",
            "zh": f"物种板 {board} 的溢出格：+{START['overflow_points']} 分",
        })
    return options


def _trace_label(trace_type: str, lang: str) -> str:
    labels = {
        "signal": ("signal", "信号"), "planet": ("planet", "行星"),
        "data": ("data", "数据"), "any": ("any", "任意"),
    }
    return labels[trace_type][0 if lang == "en" else 1]


def _gain_trace(state: Dict, player_id: str, kind: str) -> None:
    options = _trace_options(state, kind)
    if not options:
        return
    _queue(state, {"kind": "trace", "player_id": player_id, "trace": kind, "optional": False})


def _resolve_trace(state: Dict, player_id: str, option_id: str) -> None:
    player = _player(state, player_id)
    parts = option_id.split(":")
    target = parts[0]
    index = int(parts[1])
    alien = state["aliens"][index]
    if target == "discovery":
        trace_type = parts[2]
        alien["discovery"][trace_type] = player_id
        player["traces"][trace_type] += 1
        _add_score(state, player_id, START["trace_points"], "Life trace discovery space", "生命痕迹发现格")
        _gain(state, player_id, "publicity", START["trace_publicity"])
    elif target == "research":
        r_index = int(parts[2])
        space = alien["research"][r_index]
        space["owner"] = player_id
        player["traces"][space["trace"]] += 1
        species = ALIEN_DEFS[alien["id"]]
        _apply_reward(state, player_id, space["reward"],
                      f"{species['name']['en']} research", f"{species['name']['zh']}研究格")
        if species["perk"]["key"] == "research_bonus":
            _add_score(state, player_id, 2, f"{species['name']['en']} perk", f"{species['name']['zh']}特性")
    else:
        player["traces"]["overflow"] += 1
        _add_score(state, player_id, START["overflow_points"], "Overflow life trace", "溢出生命痕迹")
    _log(state, player_id, "Marked a life trace.", "标记了一个生命痕迹。")
    _trigger(state, player_id, "trace")


def _check_discoveries(state: Dict) -> None:
    for alien in state["aliens"]:
        if alien["revealed"]:
            continue
        if not all(alien["discovery"][trace_type] is not None for trace_type in TRACE_TYPES):
            continue
        alien["revealed"] = True
        species = ALIEN_DEFS[alien["id"]]
        if not alien["deck"]:
            alien["deck"] = [_new_instance(state, card_id) for card_id in SPECIES_CARD_IDS[alien["id"]]]
            _rng(state).shuffle(alien["deck"])
        contributors: Dict[str, int] = {}
        for trace_type in TRACE_TYPES:
            owner = alien["discovery"][trace_type]
            if owner in state["players"]:
                contributors[owner] = contributors.get(owner, 0) + 1
        for owner, count in contributors.items():
            for _ in range(count):
                _draw_species_card(state, owner, alien)
        _log(state, None,
             f"Alien species discovered: {species['name']['en']}!",
             f"发现外星物种：{species['name']['zh']}！")


def _draw_species_card(state: Dict, player_id: str, alien: Dict) -> None:
    if not alien["deck"]:
        return
    inst = alien["deck"].pop()
    _player(state, player_id)["hand"].append(inst)
    _player(state, player_id)["species_cards"] += 1


# --------------------------------------------------------------- computer ---
def _computer_top_full(player: Dict) -> bool:
    return all(column["top"] for column in player["computer"])


def _next_slot(player: Dict) -> Optional[Tuple[int, str]]:
    for index, column in enumerate(player["computer"]):
        if not column["top"]:
            return index, "top"
    for index, column in enumerate(player["computer"]):
        if column["bottom_reward"] and not column["bottom"]:
            return index, "bottom"
    return None


def _place_data(state: Dict, player_id: str) -> bool:
    player = _player(state, player_id)
    if player["data_pool"] <= 0:
        return False
    slot = _next_slot(player)
    if not slot:
        return False
    index, row = slot
    player["data_pool"] -= 1
    column = player["computer"][index]
    column[row] = True
    reward = column[f"{row}_reward"]
    if reward:
        _apply_reward(state, player_id, reward, "Computer slot", "计算机格")
    _trigger(state, player_id, "data_placed")
    return True


# -------------------------------------------------------------- rewards ------
def _apply_reward(state: Dict, player_id: str, reward, en: str, zh: str) -> None:
    if not reward:
        return
    if isinstance(reward, list):
        _run_ops(state, player_id, reward)
        return
    for res in ("credits", "energy", "publicity", "data", "cards", "moves"):
        if reward.get(res):
            _gain(state, player_id, res, reward[res])
    if reward.get("score"):
        _add_score(state, player_id, reward["score"], en, zh)
    if reward.get("tuck"):
        for _ in range(reward["tuck"]):
            _queue(state, {"kind": "tuck", "player_id": player_id, "optional": False})
    if reward.get("trace"):
        _gain_trace(state, player_id, reward["trace"])


def _run_ops(state: Dict, player_id: str, ops: List[Dict]) -> None:
    for op in ops:
        kind = op["op"]
        if kind == "gain":
            _gain(state, player_id, op["res"], op["n"])
        elif kind == "signal":
            where = op.get("where", "any")
            sectors = list(range(8)) if where == "any" else [_earth_sector(state)]
            for _ in range(op["n"]):
                _queue(state, {"kind": "sector", "player_id": player_id, "sectors": sectors,
                               "optional": False, "reason": "card"})
        elif kind == "launch":
            _launch_probe(state, player_id, force=bool(op.get("force")))
        elif kind == "tuck":
            for _ in range(op["n"]):
                _queue(state, {"kind": "tuck", "player_id": player_id, "optional": False})
        elif kind == "research":
            _queue(state, {"kind": "tech", "player_id": player_id, "tech_type": op["type"], "optional": True})
        elif kind == "place":
            for _ in range(op["n"]):
                _place_data(state, player_id)
        elif kind == "row":
            _queue(state, {"kind": "take_row", "player_id": player_id, "optional": True})
        elif kind == "per":
            count = _count_what(state, player_id, op["what"])
            _add_score(state, player_id, count * op["n"],
                       f"{op['n']} per {op['what']} ({count})", f"每个{op['what']} {op['n']} 分（{count} 个）")
        elif kind == "trace":
            _gain_trace(state, player_id, op["type"])


def _count_what(state: Dict, player_id: str, what: str) -> int:
    player = _player(state, player_id)
    if what == "orbiters":
        return player["orbiters"]
    if what == "landers":
        return player["landers"]
    if what == "figures_on_board":
        return player["orbiters"] + player["landers"]
    if what == "techs":
        return len(player["techs"])
    if what == "tech_types":
        return len({TECH_DEFS[entry["id"]]["type"] for entry in player["techs"]})
    if what == "sector_wins":
        return player["sector_wins"]
    if what == "traces":
        return sum(player["traces"].values())
    if what == "income_cards":
        return len(player["income"])
    if what == "missions":
        return sum(1 for mission in player["missions"] if mission["done"])
    if what == "species_cards":
        return sum(1 for inst in player["hand"] if CARDS[inst["id"]]["species"])
    if what == "probes_in_space":
        return len(_probes_in_space(state, player_id))
    return 0


def _trigger(state: Dict, player_id: str, event: str) -> None:
    for mission in _player(state, player_id)["missions"]:
        if mission["done"] or mission["type"] != "trigger" or mission["on"] != event:
            continue
        if mission["marks"] >= mission["times"]:
            mission["done"] = True
            continue
        mission["marks"] += 1
        _apply_reward(state, player_id, mission["reward"], "Mission bonus", "任务奖励")
        if mission["marks"] >= mission["times"]:
            mission["done"] = True


def _mission_ready(state: Dict, player_id: str, mission: Dict) -> bool:
    if mission["done"] or mission["type"] != "conditional":
        return False
    return _count_what(state, player_id, mission["what"]) >= mission["min"]


def _tuck_card(state: Dict, player_id: str, inst: Dict) -> None:
    card = CARDS[inst["id"]]
    _player(state, player_id)["income"].append({"id": inst["id"], "type": card["income"]})
    _gain(state, player_id, card["income"], 1)
    _log(state, player_id, f"Tucked {card['name']['en']} for income.",
         f"将{card['name']['zh']} tuck 成收入。")
    _trigger(state, player_id, "tuck")


# ------------------------------------------------------------- technology ----
def _tech_available(state: Dict, player_id: str, tech_id: str) -> bool:
    if _has_tech(state, player_id, tech_id):
        return False
    return bool(state["techs"][tech_id]["tiles"])


def _techs_of_type(state: Dict, player_id: str, tech_type: str) -> List[str]:
    return [tech_id for tech_id, defn in TECH_DEFS.items()
            if defn["type"] == tech_type and _tech_available(state, player_id, tech_id)]


def _take_tech(state: Dict, player_id: str, tech_id: str) -> None:
    stack = state["techs"][tech_id]
    tile_index = stack["tiles"].pop(0)
    if stack["first"] is None:
        stack["first"] = player_id
        _add_score(state, player_id, START["first_tech_points"],
                   f"First to research {TECH_DEFS[tech_id]['name']['en']}",
                   f"首个研究{TECH_DEFS[tech_id]['name']['zh']}")
    _player(state, player_id)["techs"].append({"id": tech_id, "tile": tile_index})
    bonus = TECH_DEFS[tech_id]["bonuses"][tile_index]
    _apply_reward(state, player_id, bonus, "Technology bonus", "科技奖励")
    if TECH_DEFS[tech_id]["type"] == "computer":
        _player(state, player_id)["computer"].append({
            "tech": tech_id, "top": False, "bottom": False,
            "top_reward": {"score": 2},
            "bottom_reward": copy.deepcopy(TECH_BOTTOM_REWARDS[tech_id]),
        })
    _log(state, player_id, f"Researched {TECH_DEFS[tech_id]['name']['en']}.",
         f"研究了{TECH_DEFS[tech_id]['name']['zh']}。")
    _trigger(state, player_id, "tech")


# ------------------------------------------------------------------ probes --
def _launch_probe(state: Dict, player_id: str, force: bool = False) -> bool:
    player = _player(state, player_id)
    if player["figures_left"] <= 0:
        return False
    if not force and len(_probes_in_space(state, player_id)) >= _probe_limit(state, player_id):
        return False
    probe = {"owner": player_id, "ring": EARTH_CELL[0], "sector": _body_sector(state, "earth"),
             "attached": EARTH_CELL[0]}
    state["probes"].append(probe)
    player["figures_left"] -= 1
    _refresh_attached(state, probe)
    _log(state, player_id, "Launched a probe from Earth.", "从地球发射了一个探测器。")
    _trigger(state, player_id, "launch")
    return True


def _orbit_targets(state: Dict, player_id: str) -> List[str]:
    return [planet_id for planet_id in PLANETS if _probe_on_body(state, player_id, planet_id) is not None]


def _land_targets(state: Dict, player_id: str) -> List[Dict]:
    targets = []
    for planet_id in PLANETS:
        if _probe_on_body(state, player_id, planet_id) is None:
            continue
        planet = state["planets"][planet_id]
        if player_id not in planet["landers"] and len(planet["landers"]) < PLANETS[planet_id]["land_spaces"]:
            targets.append({"planet": planet_id, "moon": None})
        if _has_moon_access(state, player_id):
            for moon in PLANETS[planet_id]["moons"]:
                if planet["moons"].get(moon["id"]) is None:
                    targets.append({"planet": planet_id, "moon": moon["id"]})
    return targets


# ---------------------------------------------------------------- pending ---
def _queue(state: Dict, item: Dict) -> None:
    state["pending"].append(item)


def _pending_label(item: Dict) -> Dict:
    kind = item["kind"]
    labels = {
        "tuck": ("Tuck a card for income", "选择一张手牌 tuck 成收入"),
        "discard": ("Discard down to the hand limit", "弃牌至手牌上限"),
        "eor_card": ("Choose an end-of-round card", "选择一张轮末牌"),
        "sector": ("Choose a sector for a signal", "选择标记信号的扇区"),
        "row_card": ("Discard a card from the card row to scan its sector", "弃掉牌列中的一张牌来扫描对应扇区"),
        "hand_for_signal": ("Discard a hand card to mark an extra signal", "弃一张手牌，多标一个信号"),
        "tech": ("Choose a technology to research", "选择要研究的科技"),
        "take_row": ("Take a card from the card row", "从牌列拿一张牌"),
        "trace": ("Choose where to mark a life trace", "选择生命痕迹标记位置"),
        "gold_tile": ("Choose a gold scoring tile", "选择一块金色计分板"),
        "exchange_pick": ("Choose a card to discard", "选择要弃掉的手牌"),
    }
    en, zh = labels.get(kind, (kind, kind))
    return {"en": en, "zh": zh}


def _pending_options(state: Dict, item: Dict) -> List[Dict]:
    kind = item["kind"]
    player_id = item["player_id"]
    player = _player(state, player_id)
    if kind == "tuck":
        return [{"id": str(inst["uid"]), "uid": inst["uid"], "card": inst["id"], "card_data": _card_view(inst),
                 "en": f"Tuck {_card_name(inst['id'])} ({CARDS[inst['id']]['income']} income)",
                 "zh": f"tuck {_card_name(inst['id'], 'zh')}（收入：{CARDS[inst['id']]['income']}）"}
                for inst in player["hand"]]
    if kind == "discard":
        return [{"id": str(inst["uid"]), "uid": inst["uid"], "card": inst["id"], "card_data": _card_view(inst),
                 "en": f"Discard {_card_name(inst['id'])}", "zh": f"弃掉 {_card_name(inst['id'], 'zh')}"}
                for inst in player["hand"]]
    if kind == "exchange_pick":
        return [{"id": str(inst["uid"]), "uid": inst["uid"], "card": inst["id"], "card_data": _card_view(inst),
                 "en": f"Discard {_card_name(inst['id'])}", "zh": f"弃掉 {_card_name(inst['id'], 'zh')}"}
                for inst in player["hand"]]
    if kind == "eor_card":
        stack = state["eor"].get(str(state["round"]), [])
        return [{"id": str(inst["uid"]), "uid": inst["uid"], "card": inst["id"], "card_data": _card_view(inst),
                 "en": f"Take {_card_name(inst['id'])}", "zh": f"拿取 {_card_name(inst['id'], 'zh')}"}
                for inst in stack]
    if kind == "sector":
        cost = item.get("cost")
        if cost and not _can_pay(player, cost):
            return [{"id": "skip", "skip": True, "en": "Skip", "zh": "跳过"}] if item.get("optional") else []
        cost_en = f" (costs {_reward_summary(cost, 'en')})" if cost else ""
        cost_zh = f"（花费 {_reward_summary(cost, 'zh')}）" if cost else ""
        options = []
        for sector_id in item["sectors"]:
            free = _sector_free(state, sector_id)
            mine = _sector(state, sector_id)["markers"].count(player_id)
            options.append({
                "id": str(sector_id), "sector": sector_id, "free": free,
                "en": f"{SECTOR_DEFS[sector_id]['star']['en']} — {free} data left, you have {mine}{cost_en}",
                "zh": f"{_star_name(sector_id, 'zh')} — 剩余 {free} 个数据，你有 {mine} 个标记{cost_zh}",
            })
        if item.get("optional"):
            options.append({"id": "skip", "skip": True, "en": "Skip", "zh": "跳过"})
        return options
    if kind == "row_card":
        options = [{"id": str(inst["uid"]), "uid": inst["uid"], "card": inst["id"], "card_data": _card_view(inst),
                    "en": f"Discard {_card_name(inst['id'])} from the row",
                    "zh": f"弃掉牌列的 {_card_name(inst['id'], 'zh')}"}
                   for inst in state["card_row"]]
        if item.get("optional") or not options:
            options.append({"id": "skip", "skip": True, "en": "Skip", "zh": "跳过"})
        return options
    if kind == "hand_for_signal":
        options = [{"id": str(inst["uid"]), "uid": inst["uid"], "card": inst["id"], "card_data": _card_view(inst),
                    "en": f"Discard {_card_name(inst['id'])}", "zh": f"弃掉 {_card_name(inst['id'], 'zh')}"}
                   for inst in player["hand"]]
        options.append({"id": "skip", "skip": True, "en": "Skip", "zh": "跳过"})
        return options
    if kind == "take_row":
        options = [{"id": str(inst["uid"]), "uid": inst["uid"], "card": inst["id"], "card_data": _card_view(inst),
                    "en": f"Take {_card_name(inst['id'])}", "zh": f"拿取 {_card_name(inst['id'], 'zh')}"}
                   for inst in state["card_row"]]
        options.append({"id": "skip", "skip": True, "en": "Skip", "zh": "跳过"})
        return options
    if kind == "tech":
        options = []
        for tech_id in _techs_of_type(state, player_id, item["tech_type"]):
            defn = TECH_DEFS[tech_id]
            options.append({"id": tech_id, "tech": tech_id,
                            "en": f"{defn['name']['en']} — {defn['desc']['en']}",
                            "zh": f"{defn['name']['zh']} — {defn['desc']['zh']}"})
        options.append({"id": "skip", "skip": True, "en": "Skip", "zh": "跳过"})
        return options
    if kind == "trace":
        return _trace_options(state, item["trace"])
    if kind == "gold_tile":
        options = []
        for tile in state["gold"]:
            if any(mark["owner"] == player_id for mark in tile["marks"]):
                continue
            side = GOLD_DEFS[tile["id"]]["sides"][tile["side"]]
            if len(tile["marks"]) >= len(side["values"]):
                continue
            value = side["values"][len(tile["marks"])]
            options.append({"id": tile["id"], "tile": tile["id"], "value": value,
                            "en": f"{side['name']['en']} ({value} points per set) — {side['desc']['en']}",
                            "zh": f"{side['name']['zh']}（每套 {value} 分）— {side['desc']['zh']}"})
        return options
    return []


def _resolve_pending(state: Dict, item: Dict, option: Optional[Dict]) -> None:
    kind = item["kind"]
    player_id = item["player_id"]
    player = _player(state, player_id)
    skipped = option is None or option.get("skip")
    if kind == "tuck":
        if skipped:
            return
        inst = _take_from_hand(state, player_id, option["uid"])
        if inst:
            _tuck_card(state, player_id, inst)
        return
    if kind in ("discard", "exchange_pick"):
        if skipped:
            return
        inst = _take_from_hand(state, player_id, option["uid"])
        if inst:
            state["discard"].append(inst)
        if kind == "discard":
            if _hand_count(state, player_id) > item["limit"]:
                state["pending"].insert(0, item)
        else:
            item["remaining"] = item.get("remaining", 2) - 1
            if item["remaining"] > 0:
                state["pending"].insert(0, item)
            else:
                _gain(state, player_id, item["get"], 1)
        return
    if kind == "eor_card":
        if skipped:
            return
        stack = state["eor"].get(str(state["round"]), [])
        for index, inst in enumerate(stack):
            if inst["uid"] == option["uid"]:
                stack.pop(index)
                player["hand"].append(inst)
                _log(state, player_id, "Took an end-of-round card.", "拿取了一张轮末牌。")
                break
        return
    if kind == "sector":
        if skipped:
            return
        cost = item.get("cost")
        if cost and not _can_pay(player, cost):
            return
        if cost:
            _pay(player, cost)
        _mark_signal(state, player_id, option["sector"])
        return
    if kind == "row_card":
        if skipped:
            return
        inst = _take_from_row(state, option["uid"])
        if inst:
            state["discard"].append(inst)
            _refill_row(state)
            _queue(state, {"kind": "sector", "player_id": player_id,
                           "sectors": list(CARDS[inst["id"]]["sectors"]), "optional": False})
        return
    if kind == "hand_for_signal":
        if skipped:
            return
        inst = _take_from_hand(state, player_id, option["uid"])
        if inst:
            state["discard"].append(inst)
            _queue(state, {"kind": "sector", "player_id": player_id,
                           "sectors": list(CARDS[inst["id"]]["sectors"]), "optional": False})
        return
    if kind == "take_row":
        if skipped:
            return
        inst = _take_from_row(state, option["uid"])
        if inst:
            player["hand"].append(inst)
            _refill_row(state)
        return
    if kind == "tech":
        if skipped:
            return
        tech_id = option["tech"]
        if _tech_available(state, player_id, tech_id):
            _take_tech(state, player_id, tech_id)
        return
    if kind == "trace":
        if skipped:
            return
        _resolve_trace(state, player_id, option["id"])
        _check_discoveries(state)
        return
    if kind == "gold_tile":
        if skipped:
            return
        for tile in state["gold"]:
            if tile["id"] == option["tile"]:
                side = GOLD_DEFS[tile["id"]]["sides"][tile["side"]]
                value = side["values"][len(tile["marks"])]
                tile["marks"].append({"owner": player_id, "value": value})
                player["gold_marks"].append({"tile": tile["id"], "value": value})
                _log(state, player_id,
                     f"Marked gold tile {side['name']['en']} ({value} per set).",
                     f"标记了金色计分板「{side['name']['zh']}」（每套 {value} 分）。")
                break
        return
    if kind == "advance":
        _advance_turn(state)


def _take_from_row(state: Dict, uid: int) -> Optional[Dict]:
    for index, inst in enumerate(state["card_row"]):
        if inst["uid"] == uid:
            return state["card_row"].pop(index)
    return None


def _pump(state: Dict) -> None:
    guard = 0
    while state["pending"] and guard < 200:
        guard += 1
        head = state["pending"][0]
        options = _pending_options(state, head)
        if options and not all(option.get("skip") for option in options):
            break
        state["pending"].pop(0)
        _resolve_pending(state, head, None)
    if not state["pending"] and state["stage"] == "setup":
        _begin_round(state)


# ------------------------------------------------------------ main actions --
def _do_launch(state: Dict, pid: str) -> Optional[str]:
    player = _player(state, pid)
    cost = START["launch_cost"]
    if not _can_pay(player, cost):
        return "You cannot afford to launch a probe."
    if player["figures_left"] <= 0:
        return "You have no probe figures left."
    if len(_probes_in_space(state, pid)) >= _probe_limit(state, pid):
        return "You already have a probe in space."
    _pay(player, cost)
    _launch_probe(state, pid)
    return None


def _do_orbit(state: Dict, pid: str, planet_id: str) -> Optional[str]:
    if planet_id not in PLANETS:
        return "Unknown planet."
    probe_index = _probe_on_body(state, pid, planet_id)
    if probe_index is None:
        return "You have no probe at that planet."
    player = _player(state, pid)
    cost = START["orbit_cost"]
    if not _can_pay(player, cost):
        return "You cannot afford to enter orbit."
    _pay(player, cost)
    state["probes"].pop(probe_index)
    planet = state["planets"][planet_id]
    planet["orbiters"].append(pid)
    player["orbiters"] += 1
    name = PLANETS[planet_id]["name"]
    if planet["first_orbit"] is None:
        planet["first_orbit"] = pid
        _add_score(state, pid, START["first_orbit_points"],
                   f"First orbiter at {name['en']}", f"首个进入{name['zh']}轨道")
    _apply_reward(state, pid, PLANETS[planet_id]["orbit"], f"Orbit at {name['en']}", f"进入{name['zh']}轨道")
    _log(state, pid, f"Entered orbit around {name['en']}.", f"进入了{name['zh']}轨道。")
    _trigger(state, pid, "orbit")
    return None


def _do_land(state: Dict, pid: str, planet_id: str, moon_id: Optional[str]) -> Optional[str]:
    targets = _land_targets(state, pid)
    if not any(target["planet"] == planet_id and target["moon"] == moon_id for target in targets):
        return "That landing is not available."
    player = _player(state, pid)
    cost = {"energy": _land_cost(state, pid, planet_id)}
    if not _can_pay(player, cost):
        return "You cannot afford to land."
    _pay(player, cost)
    probe_index = _probe_on_body(state, pid, planet_id)
    state["probes"].pop(probe_index)
    planet = state["planets"][planet_id]
    player["landers"] += 1
    if moon_id:
        planet["moons"][moon_id] = pid
        moon = next(item for item in PLANETS[planet_id]["moons"] if item["id"] == moon_id)
        reward = moon["reward"]
        name = moon["name"]
    else:
        planet["landers"].append(pid)
        if planet["first_land"] is None:
            planet["first_land"] = pid
            _gain(state, pid, "data", START["first_land_data"])
        reward = PLANETS[planet_id]["land"]
        name = PLANETS[planet_id]["name"]
    _apply_reward(state, pid, reward, f"Landed on {name['en']}", f"在{name['zh']}着陆")
    _log(state, pid, f"Landed on {name['en']}.", f"在{name['zh']}着陆。")
    _trigger(state, pid, "land")
    return None


def _do_scan(state: Dict, pid: str) -> Optional[str]:
    player = _player(state, pid)
    cost = START["scan_cost"]
    if not _can_pay(player, cost):
        return "You cannot afford to scan."
    _pay(player, cost)
    earth_position = _body_sector(state, "earth")
    sectors = [_sector_at_position(state, earth_position)]
    if _has_tech(state, pid, "tele_adjacent"):
        for delta in (-1, 1):
            candidate = _sector_at_position(state, earth_position + delta)
            if candidate not in sectors:
                sectors.append(candidate)
    _queue(state, {"kind": "sector", "player_id": pid, "sectors": sectors,
                   "optional": False, "reason": "scan"})
    _queue(state, {"kind": "row_card", "player_id": pid, "optional": False})
    if _has_tech(state, pid, "tele_discard") and player["hand"]:
        _queue(state, {"kind": "hand_for_signal", "player_id": pid, "optional": True})
    if _has_tech(state, pid, "tele_mercury") and player["credits"] >= 1:
        mercury = _sector_at_position(state, _body_sector(state, "mercury"))
        _queue(state, {"kind": "sector", "player_id": pid, "sectors": [mercury],
                       "optional": True, "cost": {"credits": 1}, "reason": "telescope"})
    if _has_tech(state, pid, "tele_any") and player["energy"] >= 2:
        _queue(state, {"kind": "sector", "player_id": pid, "sectors": list(range(8)),
                       "optional": True, "cost": {"energy": 2}, "reason": "telescope"})
    _log(state, pid, "Started scanning nearby stars.", "开始扫描邻近恒星。")
    return None


def _do_analyze(state: Dict, pid: str) -> Optional[str]:
    player = _player(state, pid)
    if not _computer_top_full(player):
        return "The top row of your computer must be full."
    cost = START["analyze_cost"]
    if not _can_pay(player, cost):
        return "You cannot afford to analyze data."
    _pay(player, cost)
    for column in player["computer"]:
        column["top"] = False
        column["bottom"] = False
    _log(state, pid, "Analyzed the data in the computer.", "分析了计算机中的数据。")
    _gain_trace(state, pid, "data")
    return None


def _do_play_card(state: Dict, pid: str, uid: int) -> Optional[str]:
    player = _player(state, pid)
    inst = next((item for item in player["hand"] if item["uid"] == uid), None)
    if inst is None:
        return "That card is not in your hand."
    card = CARDS[inst["id"]]
    if not _can_pay(player, card["cost"]):
        return "You cannot afford that card."
    _pay(player, card["cost"])
    _take_from_hand(state, pid, uid)
    if card["mission"]:
        mission = card["mission"]
        player["missions"].append({
            "uid": inst["uid"], "id": inst["id"], "done": False, "marks": 0,
            "type": mission["type"], "what": mission.get("what"), "min": mission.get("min"),
            "on": mission.get("on"), "times": mission.get("times", 1),
            "reward": copy.deepcopy(mission["reward"]),
        })
    elif card["endgame"]:
        player["endgame"].append({"uid": inst["uid"], "id": inst["id"]})
    else:
        state["discard"].append(inst)
    _log(state, pid, f"Played {card['name']['en']}.", f"打出了{card['name']['zh']}。")
    _run_ops(state, pid, card["effect"])
    return None


def _do_research(state: Dict, pid: str, tech_id: str) -> Optional[str]:
    player = _player(state, pid)
    cost = START["research_cost"]
    if not _can_pay(player, cost):
        return "You cannot afford to research a technology."
    if tech_id not in TECH_DEFS or not _tech_available(state, pid, tech_id):
        return "That technology is not available."
    _pay(player, cost)
    _rotate(state)
    _take_tech(state, pid, tech_id)
    return None


def _do_pass(state: Dict, pid: str) -> Optional[str]:
    state["passed"].append(pid)
    limit = START["pass_hand_limit"]
    if _hand_count(state, pid) > limit:
        _queue(state, {"kind": "discard", "player_id": pid, "limit": limit, "optional": False})
    if len(state["passed"]) == 1:
        _rotate(state)
    if state["round"] < START["rounds"]:
        stack = state["eor"].get(str(state["round"]), [])
        if stack:
            _queue(state, {"kind": "eor_card", "player_id": pid, "optional": False})
    _log(state, pid, "Passed for the round.", "本轮 pass。")
    return None


# ------------------------------------------------------------ free actions --
def _do_buy_move(state: Dict, pid: str) -> Optional[str]:
    player = _player(state, pid)
    if player["energy"] < 1:
        return "Not enough energy."
    player["energy"] -= 1
    player["moves"] += 1
    return None


def _neighbors(ring: int, sector: int) -> List[Tuple[int, int]]:
    out = [(ring, (sector + 1) % 8), (ring, (sector - 1) % 8)]
    if ring > 0:
        out.append((ring - 1, sector))
    if ring < len(RINGS) - 1:
        out.append((ring + 1, sector))
    return out


def _do_move_probe(state: Dict, pid: str, probe_index: int, ring: int, sector: int) -> Optional[str]:
    if (isinstance(probe_index, bool) or not isinstance(probe_index, int)
            or not 0 <= probe_index < len(state["probes"])):
        return "No such probe."
    if (isinstance(ring, bool) or isinstance(sector, bool)
            or not isinstance(ring, int) or not isinstance(sector, int)
            or not 0 <= ring < len(RINGS)):
        return "Unknown space."
    probe = state["probes"][probe_index]
    if probe["owner"] != pid:
        return "That is not your probe."
    if not _adjacent(probe["ring"], probe["sector"], ring, sector):
        return "That space is not adjacent."
    player = _player(state, pid)
    cost = _move_cost(state, pid, probe)
    if player["moves"] < cost:
        return "Not enough movement points."
    player["moves"] -= cost
    probe["ring"] = ring
    probe["sector"] = sector % 8
    _refresh_attached(state, probe)
    _visit(state, pid, ring, sector % 8)
    _log(state, pid, f"Moved a probe to ring {ring + 1}, sector {sector % 8}.",
         f"将探测器移动到第 {ring + 1} 层、第 {sector % 8} 扇区。")
    return None


def _do_discard_card(state: Dict, pid: str, uid: int) -> Optional[str]:
    player = _player(state, pid)
    inst = next((item for item in player["hand"] if item["uid"] == uid), None)
    if inst is None:
        return "That card is not in your hand."
    card = CARDS[inst["id"]]
    if not card["free"]:
        return "That card has no free action."
    _take_from_hand(state, pid, uid)
    state["discard"].append(inst)
    _gain(state, pid, card["free"]["res"], card["free"]["n"])
    _log(state, pid, f"Discarded {card['name']['en']} for its free action.",
         f"弃掉{card['name']['zh']}并使用其自由行动。")
    return None


def _do_exchange(state: Dict, pid: str, give: str, get: str) -> Optional[str]:
    if give == get or give not in ("credits", "energy", "cards") or get not in ("credits", "energy", "cards"):
        return "Choose two different resources."
    player = _player(state, pid)
    if give == "cards":
        if _hand_count(state, pid) < 2:
            return "You need two cards to exchange."
        _queue(state, {"kind": "exchange_pick", "player_id": pid, "remaining": 2,
                       "get": get, "optional": False})
        return None
    if player[give] < 2:
        return "Not enough to exchange."
    player[give] -= 2
    _gain(state, pid, get, 1)
    return None


def _do_buy_card(state: Dict, pid: str, source: str, uid: Optional[int]) -> Optional[str]:
    player = _player(state, pid)
    cost = START["buy_card_cost"]
    if not _can_pay(player, cost):
        return "You cannot afford to buy a card."
    if source == "row":
        inst = _take_from_row(state, uid) if uid is not None else None
        if inst is None:
            return "That card is not in the card row."
    else:
        inst = _draw_instance(state)
        if inst is None:
            return "No cards left to draw."
    _pay(player, cost)
    player["hand"].append(inst)
    _refill_row(state)
    _log(state, pid, "Bought a card.", "购买了一张牌。")
    return None


def _do_complete_mission(state: Dict, pid: str, uid: int) -> Optional[str]:
    player = _player(state, pid)
    mission = next((item for item in player["missions"] if item["uid"] == uid), None)
    if mission is None or not _mission_ready(state, pid, mission):
        return "That mission cannot be completed yet."
    mission["done"] = True
    _log(state, pid, f"Completed the mission on {CARDS[mission['id']]['name']['en']}.",
         f"完成了{CARDS[mission['id']]['name']['zh']}上的任务。")
    _apply_reward(state, pid, mission["reward"], "Mission completed", "任务完成")
    return None


# ----------------------------------------------------------- turn / round ---
def _start_turn(state: Dict, pid: str) -> None:
    state["turn_main_done"] = False
    state["turn_count"] = state.get("turn_count", 0) + 1
    if _alien_revealed(state, "centaurians"):
        _gain(state, pid, "moves", 1)


def _begin_round(state: Dict) -> None:
    state["stage"] = "playing"
    state["current_index"] = state["start_index"]
    state["passed"] = []
    state["turn_main_done"] = False
    state["turn_count"] = 0
    _start_turn(state, state["order"][state["current_index"]])
    _log(state, None, f"Round {state['round']} begins.", f"第 {state['round']} 轮开始。")


def _handle_neutral(state: Dict, pid: str) -> None:
    player = _player(state, pid)
    for threshold in START["neutral_milestones"]:
        key = str(threshold)
        if state["neutral"].get(key, 0) <= 0 or player["score"] < threshold:
            continue
        best = None
        for index, alien in enumerate(state["aliens"]):
            if alien["revealed"]:
                continue
            filled = sum(1 for item in TRACE_TYPES if alien["discovery"][item] is not None)
            for trace_type in TRACE_TYPES:
                if alien["discovery"][trace_type] is None and (best is None or filled > best[0]):
                    best = (filled, index, trace_type)
        if best is None:
            continue
        state["neutral"][key] -= 1
        state["aliens"][best[1]]["discovery"][best[2]] = "neutral"
        _log(state, None, "A rival research group marked a life trace.", "竞争研究机构标记了一个生命痕迹。")
    _check_discoveries(state)


def _end_turn(state: Dict, pid: str) -> None:
    player = _player(state, pid)
    for threshold in START["gold_milestones"]:
        if player["score"] >= threshold and threshold not in player["gold_done"]:
            player["gold_done"].append(threshold)
            _queue(state, {"kind": "gold_tile", "player_id": pid, "threshold": threshold, "optional": False})
    _handle_neutral(state, pid)
    _queue(state, {"kind": "advance", "player_id": pid, "optional": False})


def _advance_turn(state: Dict) -> None:
    order = state["order"]
    count = len(order)
    index = state["current_index"]
    for _ in range(count):
        index = (index + 1) % count
        if order[index] not in state["passed"]:
            state["current_index"] = index
            _start_turn(state, order[index])
            return
    _end_round(state)


def _collect_income(state: Dict, pid: str) -> Dict:
    player = _player(state, pid)
    gains: Dict[str, int] = {}
    for res, amount in START["base_income"].items():
        gains[res] = gains.get(res, 0) + amount
    for entry in player["income"]:
        gains[entry["type"]] = gains.get(entry["type"], 0) + 1
    if _alien_revealed(state, "anomalies"):
        gains["data"] = gains.get("data", 0) + 1
    for res, amount in gains.items():
        _gain(state, pid, res, amount)
    return gains


def _enter_review(state: Dict, stage: str) -> None:
    state["stage"] = stage
    state["ready"] = []
    state["review_revision"] = state["revision"] + 1


def _end_round(state: Dict) -> None:
    income = {}
    if state["round"] < START["rounds"]:
        for pid in state["order"]:
            income[pid] = _collect_income(state, pid)
    state["round_summary"] = {"round": state["round"], "income": income}
    if state["round"] >= START["rounds"]:
        _final_scoring(state)
        _enter_review(state, "final_review")
    else:
        _log(state, None, f"Round {state['round']} ends.", f"第 {state['round']} 轮结束。")
        _enter_review(state, "round_end")


def _start_next_round(state: Dict) -> None:
    state["round"] += 1
    state["stage"] = "playing"
    state["ready"] = []
    state["review_revision"] = None
    state["round_summary"] = None
    state["start_index"] = (state["start_index"] + 1) % len(state["order"])
    state["current_index"] = state["start_index"]
    state["passed"] = []
    state["turn_main_done"] = False
    state["turn_count"] = 0
    _start_turn(state, state["order"][state["current_index"]])
    _log(state, None, f"Round {state['round']} begins.", f"第 {state['round']} 轮开始。")


# ---------------------------------------------------------------- scoring ---
def _income_sets(player: Dict) -> int:
    counts: Dict[str, int] = {}
    for entry in player["income"]:
        counts[entry["type"]] = counts.get(entry["type"], 0) + 1
    values = sorted(counts.values(), reverse=True)
    sets = 0
    while sum(1 for value in values if value > 0) >= 3:
        for index in sorted(range(len(values)), key=lambda i: -values[i])[:3]:
            values[index] -= 1
        sets += 1
    return sets


def _trace_sets(player: Dict) -> int:
    counts = [player["traces"].get(trace_type, 0) for trace_type in TRACE_TYPES]
    for _ in range(player["traces"].get("overflow", 0)):
        counts[counts.index(min(counts))] += 1
    return min(counts)


def _gold_sets(state: Dict, pid: str, key: str) -> int:
    player = _player(state, pid)
    if key == "tech_sets":
        counts = {"probe": 0, "telescope": 0, "computer": 0}
        for entry in player["techs"]:
            counts[TECH_DEFS[entry["id"]]["type"]] += 1
        return min(counts.values())
    if key == "tech_pairs":
        return len(player["techs"]) // 2
    if key == "missions":
        return sum(1 for mission in player["missions"] if mission["done"])
    if key == "mission_pairs":
        return (sum(1 for mission in player["missions"] if mission["done"]) + len(player["endgame"])) // 2
    if key == "income_sets":
        return _income_sets(player)
    if key == "income_top":
        counts = {}
        for entry in player["income"]:
            counts[entry["type"]] = counts.get(entry["type"], 0) + 1
        return max(counts.values(), default=0)
    if key == "trace_sets":
        return _trace_sets(player)
    if key == "sector_probe":
        return min(player["sector_wins"], player["orbiters"] + player["landers"])
    return 0


def _final_scoring(state: Dict) -> None:
    rows = []
    for pid in state["order"]:
        player = _player(state, pid)
        items = []
        for entry in player["endgame"]:
            card = CARDS[entry["id"]]
            endgame = card["endgame"]
            count = _count_what(state, pid, endgame["what"])
            if endgame.get("cap"):
                count = min(count, endgame["cap"])
            items.append({"en": f"Card: {card['name']['en']}", "zh": f"卡牌：{card['name']['zh']}",
                          "detail": f"{count} x {endgame['points']}", "points": count * endgame["points"]})
        for mark in player["gold_marks"]:
            tile = next(item for item in state["gold"] if item["id"] == mark["tile"])
            side = GOLD_DEFS[tile["id"]]["sides"][tile["side"]]
            sets = _gold_sets(state, pid, side["key"])
            items.append({"en": f"Gold tile: {side['name']['en']}", "zh": f"金色计分板：{side['name']['zh']}",
                          "detail": f"{sets} x {mark['value']}", "points": sets * mark["value"]})
        total = player["score"] + sum(item["points"] for item in items)
        player["final_score"] = total
        rows.append({"player_id": pid, "play_points": player["score"], "items": items,
                     "total": total, "score_log": copy.deepcopy(player["score_log"])})
    best = max(row["total"] for row in rows)
    winners = [row["player_id"] for row in rows if row["total"] == best]
    state["final_result"] = {"rows": rows, "winners": winners}
    state["winners"] = winners
    _log(state, None, "Final scoring complete.", "终局计分完成。")

# ============================================================== options ======
MAIN_ACTIONS = ("launch", "orbit", "land", "scan", "analyze", "play_card", "research", "pass")
RES_WEIGHT = {"credits": 0.5, "energy": 0.7, "publicity": 0.8, "data": 0.8, "score": 1.0,
              "cards": 0.6, "moves": 0.4}
TECH_VALUE = {
    "probe_2": 3.0, "probe_land": 2.5, "probe_asteroid": 2.0, "probe_moon": 2.5,
    "tele_adjacent": 2.0, "tele_discard": 1.5, "tele_mercury": 1.5, "tele_any": 2.0,
    "comp_credits": 2.5, "comp_energy": 2.5, "comp_publicity": 2.5, "comp_data": 2.5,
}


def _rng(state: Dict) -> random.Random:
    state["shuffle_count"] = state.get("shuffle_count", 0) + 1
    seed = state.get("seed")
    if seed is None:
        return random.Random()
    return random.Random(int(seed) * 1000003 + state["shuffle_count"])


def _as_int(value) -> Optional[int]:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value


def _turn_options(state: Dict, pid: str) -> Dict:
    """Everything the player may legally do right now, with its parameters."""
    player = _player(state, pid)
    main_done = bool(state["turn_main_done"])
    options = {
        "launch": False,
        "orbit": [],
        "land": [],
        "scan": False,
        "analyze": False,
        "research": [],
        "play_cards": [],
        "pass": not main_done,
        "buy_move": False,
        "moves": [],
        "place_data": False,
        "free_discards": [],
        "exchange": [],
        "buy_cards": [],
        "buy_deck": False,
        "missions": [],
        "end_turn": main_done,
    }
    my_turn = (state["stage"] == "playing" and not state["pending"]
               and state["order"][state["current_index"]] == pid)
    if not my_turn:
        return options
    if not main_done:
        options["launch"] = (_can_pay(player, START["launch_cost"])
                             and player["figures_left"] > 0
                             and len(_probes_in_space(state, pid)) < _probe_limit(state, pid))
        if _can_pay(player, START["orbit_cost"]):
            options["orbit"] = list(_orbit_targets(state, pid))
        for target in _land_targets(state, pid):
            cost = _land_cost(state, pid, target["planet"])
            options["land"].append({
                "planet": target["planet"], "moon": target["moon"], "cost": cost,
                "ok": player["energy"] >= cost,
            })
        options["scan"] = _can_pay(player, START["scan_cost"])
        options["analyze"] = _computer_top_full(player) and _can_pay(player, START["analyze_cost"])
        if _can_pay(player, START["research_cost"]):
            options["research"] = [tech_id for tech_id in TECH_DEFS if _tech_available(state, pid, tech_id)]
        options["play_cards"] = [inst["uid"] for inst in player["hand"]
                                 if _can_pay(player, CARDS[inst["id"]]["cost"])]
    options["buy_move"] = player["energy"] >= 1
    for index in _probes_in_space(state, pid):
        probe = state["probes"][index]
        cost = _move_cost(state, pid, probe)
        if player["moves"] < cost:
            continue
        for ring, sector in _neighbors(probe["ring"], probe["sector"]):
            options["moves"].append({"probe": index, "ring": ring, "sector": sector, "cost": cost})
    options["place_data"] = player["data_pool"] > 0 and _next_slot(player) is not None
    options["free_discards"] = [inst["uid"] for inst in player["hand"] if CARDS[inst["id"]]["free"]]
    for give in ("credits", "energy", "cards"):
        for get in ("credits", "energy", "cards"):
            if give == get:
                continue
            if give == "cards":
                if _hand_count(state, pid) >= 2:
                    options["exchange"].append({"give": give, "get": get})
            elif player[give] >= 2:
                options["exchange"].append({"give": give, "get": get})
    if _can_pay(player, START["buy_card_cost"]):
        options["buy_cards"] = [inst["uid"] for inst in state["card_row"]]
        options["buy_deck"] = bool(state["deck"] or state["discard"])
    options["missions"] = [mission["uid"] for mission in player["missions"]
                           if _mission_ready(state, pid, mission)]
    return options


def _legal_types(state: Dict, pid: str) -> List[str]:
    if state.get("game_over") or pid not in state["players"]:
        return []
    stage = state["stage"]
    if stage == "round_end":
        return [] if pid in state["ready"] else ["continue"]
    if stage == "final_review":
        return [] if pid in state["ready"] else ["confirm_end"]
    if stage == "finished":
        return []
    if state["pending"]:
        return ["choose"] if state["pending"][0]["player_id"] == pid else []
    if stage != "playing":
        return []
    if state["order"][state["current_index"]] != pid:
        return []
    options = _turn_options(state, pid)
    legal = []
    if options["launch"]:
        legal.append("launch")
    if options["orbit"]:
        legal.append("orbit")
    if any(target["ok"] for target in options["land"]):
        legal.append("land")
    if options["scan"]:
        legal.append("scan")
    if options["analyze"]:
        legal.append("analyze")
    if options["play_cards"]:
        legal.append("play_card")
    if options["research"]:
        legal.append("research")
    if options["pass"]:
        legal.append("pass")
    if options["buy_move"]:
        legal.append("buy_move")
    if options["moves"]:
        legal.append("move_probe")
    if options["place_data"]:
        legal.append("place_data")
    if options["free_discards"]:
        legal.append("discard_card")
    if options["exchange"]:
        legal.append("exchange")
    if options["buy_cards"] or options["buy_deck"]:
        legal.append("buy_card")
    if options["missions"]:
        legal.append("complete_mission")
    if options["end_turn"]:
        legal.append("end_turn")
    return legal


def _dispatch(state: Dict, pid: str, action: Dict) -> Optional[str]:
    kind = action["type"]
    if kind == "launch":
        return _do_launch(state, pid)
    if kind == "orbit":
        return _do_orbit(state, pid, action.get("planet"))
    if kind == "land":
        moon = action.get("moon")
        if moon is not None and not isinstance(moon, str):
            return "Invalid moon."
        return _do_land(state, pid, action.get("planet"), moon)
    if kind == "scan":
        return _do_scan(state, pid)
    if kind == "analyze":
        return _do_analyze(state, pid)
    if kind == "play_card":
        uid = _as_int(action.get("uid"))
        return "Choose a card." if uid is None else _do_play_card(state, pid, uid)
    if kind == "research":
        return _do_research(state, pid, action.get("tech"))
    if kind == "pass":
        return _do_pass(state, pid)
    if kind == "buy_move":
        return _do_buy_move(state, pid)
    if kind == "move_probe":
        probe = _as_int(action.get("probe"))
        ring = _as_int(action.get("ring"))
        sector = _as_int(action.get("sector"))
        if probe is None or ring is None or sector is None:
            return "Choose a destination space."
        return _do_move_probe(state, pid, probe, ring, sector)
    if kind == "place_data":
        return None if _place_data(state, pid) else "No free computer slot or no data."
    if kind == "discard_card":
        uid = _as_int(action.get("uid"))
        return "Choose a card." if uid is None else _do_discard_card(state, pid, uid)
    if kind == "exchange":
        return _do_exchange(state, pid, action.get("give"), action.get("get"))
    if kind == "buy_card":
        source = action.get("from", "deck")
        uid = _as_int(action.get("uid"))
        if source == "row" and uid is None:
            return "Choose a card from the row."
        return _do_buy_card(state, pid, source, uid)
    if kind == "complete_mission":
        uid = _as_int(action.get("uid"))
        return "Choose a mission." if uid is None else _do_complete_mission(state, pid, uid)
    if kind == "end_turn":
        _end_turn(state, pid)
        return None
    return "Unknown action."


def _apply_action(state: Dict, pid: str, action: Dict) -> Optional[str]:
    kind = action["type"]
    stage = state["stage"]
    if kind in ("continue", "confirm_end"):
        expected = "round_end" if kind == "continue" else "final_review"
        if stage != expected:
            return "That confirmation is not open right now."
        if pid in state["ready"]:
            return "You have already confirmed."
        state["ready"].append(pid)
        if len(state["ready"]) >= len(state["order"]):
            if kind == "continue":
                _start_next_round(state)
            else:
                state["stage"] = "finished"
                state["game_over"] = True
                state["review_revision"] = None
        return None
    if kind == "choose":
        if not state["pending"]:
            return "There is nothing to choose."
        head = state["pending"][0]
        if head["player_id"] != pid:
            return "That choice belongs to another player."
        chosen = next((option for option in _pending_options(state, head)
                       if option["id"] == action.get("option")), None)
        if chosen is None:
            return "That option is not available."
        state["pending"].pop(0)
        _resolve_pending(state, head, chosen)
        _pump(state)
        return None
    if kind not in _legal_types(state, pid):
        return "That action is not available."
    error = _dispatch(state, pid, action)
    if error:
        return error
    if kind in MAIN_ACTIONS:
        state["turn_main_done"] = True
        if kind == "pass":
            _end_turn(state, pid)
    _pump(state)
    return None


# ================================================================ views ======
def _card_view(inst: Dict) -> Dict:
    card = CARDS[inst["id"]]
    return {
        "uid": inst["uid"], "id": inst["id"], "name": card["name"], "cost": card["cost"],
        "income": card["income"], "sectors": list(card["sectors"]), "species": card["species"],
        "free": card["free"], "mission": card["mission"], "endgame": card["endgame"],
        "effect": card["effect"], "text": card["text"],
    }


def _board_view(state: Dict) -> Dict:
    rings = []
    for ring_index, cells in enumerate(RINGS):
        row = []
        for cell_index, cell in enumerate(cells):
            row.append({
                "ring": ring_index, "cell": cell_index,
                "position": (cell_index + state["rings"]["offsets"][ring_index]) % 8,
                "kind": cell["kind"], "planet": cell.get("planet"),
                "publicity": cell.get("publicity", 0), "gap": bool(cell.get("gap")),
            })
        rings.append(row)
    probes = [{"index": index, "owner": probe["owner"], "ring": probe["ring"],
               "sector": probe["sector"], "attached": probe["attached"]}
              for index, probe in enumerate(state["probes"])]
    return {"rings": rings, "probes": probes, "rotation_step": state["rotation_step"]}


def _sectors_view(state: Dict) -> List[Dict]:
    out = []
    for position, sector_id in enumerate(state["sector_positions"]):
        defn = SECTOR_DEFS[sector_id]
        sector = _sector(state, sector_id)
        out.append({
            "id": sector_id, "position": position, "star": defn["star"], "color": defn["color"],
            "capacity": defn["capacity"], "markers": list(sector["markers"]),
            "wins": list(sector["wins"]), "free": _sector_free(state, sector_id),
            "reward": copy.deepcopy(defn["reward"]),
            "reward_text": {"en": _reward_summary(defn["reward"], "en"),
                            "zh": _reward_summary(defn["reward"], "zh")},
        })
    return out


def _planets_view(state: Dict) -> List[Dict]:
    out = []
    for planet_id, defn in PLANETS.items():
        planet = state["planets"][planet_id]
        ring, cell = PLANET_CELL[planet_id]
        out.append({
            "id": planet_id, "name": defn["name"], "ring": ring, "cell": cell,
            "position": (cell + state["rings"]["offsets"][ring]) % 8,
            "orbiters": list(planet["orbiters"]), "landers": list(planet["landers"]),
            "moons": dict(planet["moons"]), "first_orbit": planet["first_orbit"],
            "first_land": planet["first_land"], "orbit": copy.deepcopy(defn["orbit"]),
            "land": copy.deepcopy(defn["land"]), "land_spaces": defn["land_spaces"],
            "moon_defs": copy.deepcopy(defn["moons"]),
        })
    return out


def _techs_view(state: Dict) -> List[Dict]:
    out = []
    for tech_id, defn in TECH_DEFS.items():
        stack = state["techs"][tech_id]
        taken = {}
        for pid, player in state["players"].items():
            for entry in player["techs"]:
                if entry["id"] == tech_id:
                    taken[pid] = entry["tile"]
        out.append({
            "id": tech_id, "type": defn["type"], "name": defn["name"], "desc": defn["desc"],
            "tiles_left": len(stack["tiles"]), "first": stack["first"],
            "bonuses": copy.deepcopy(defn["bonuses"]),
            "next_bonus": copy.deepcopy(defn["bonuses"][stack["tiles"][0]]) if stack["tiles"] else None,
            "taken": taken,
        })
    return out


def _gold_view(state: Dict) -> List[Dict]:
    out = []
    for tile in state["gold"]:
        side = GOLD_DEFS[tile["id"]]["sides"][tile["side"]]
        marks = tile["marks"]
        out.append({
            "id": tile["id"], "side": tile["side"], "key": side["key"],
            "name": side["name"], "desc": side["desc"], "values": list(side["values"]),
            "marks": copy.deepcopy(marks),
            "next_value": side["values"][len(marks)] if len(marks) < len(side["values"]) else None,
        })
    return out


def _aliens_view(state: Dict) -> List[Dict]:
    out = []
    for index, alien in enumerate(state["aliens"]):
        board = "A" if index == 0 else "B"
        if alien["revealed"]:
            defn = ALIEN_DEFS[alien["id"]]
            out.append({
                "index": index, "board": board, "revealed": True, "id": alien["id"],
                "name": defn["name"], "blurb": defn["blurb"], "perk": defn["perk"]["desc"],
                "perk_key": defn["perk"]["key"], "discovery": dict(alien["discovery"]),
                "research": copy.deepcopy(alien["research"]), "deck_left": len(alien["deck"]),
            })
        else:
            out.append({
                "index": index, "board": board, "revealed": False, "id": None,
                "name": {"en": f"Unknown species {board}", "zh": f"未知物种 {board}"},
                "blurb": {"en": "Mark all three life traces here to reveal this species.",
                          "zh": "在这块板上集齐三种生命痕迹即可揭示该物种。"},
                "perk": {"en": "", "zh": ""}, "perk_key": None,
                "discovery": dict(alien["discovery"]), "research": [], "deck_left": 0,
            })
    return out


def _brief_income(entry: Dict) -> Dict:
    card = CARDS[entry["id"]]
    return {"id": entry["id"], "type": entry["type"], "name": card["name"],
            "text": {"en": card["text"]["en"]["income"], "zh": card["text"]["zh"]["income"]}}


def _brief_mission(entry: Dict) -> Dict:
    card = CARDS[entry["id"]]
    return dict(entry, name=card["name"],
                text={"en": card["text"]["en"]["mission"], "zh": card["text"]["zh"]["mission"]})


def _brief_endgame(entry: Dict) -> Dict:
    card = CARDS[entry["id"]]
    return dict(entry, name=card["name"],
                text={"en": card["text"]["en"]["endgame"], "zh": card["text"]["zh"]["endgame"]})


def _players_view(state: Dict, viewer_id: str) -> List[Dict]:
    active = SetiGame.active_player(state)
    rows = []
    for meta in state["player_meta"]:
        pid = meta["player_id"]
        player = state["players"][pid]
        rows.append({
            "player_id": pid, "name": meta.get("name") or "Guest", "seat": meta.get("seat"),
            "is_bot": bool(meta.get("is_bot")), "is_you": pid == viewer_id,
            "active": pid == active, "passed": pid in state["passed"],
            "ready": pid in state["ready"],
            "score": player["score"], "final_score": player["final_score"],
            "credits": player["credits"], "energy": player["energy"],
            "publicity": player["publicity"], "data_pool": player["data_pool"],
            "moves": player["moves"], "hand_count": len(player["hand"]),
            "income": [_brief_income(entry) for entry in player["income"]],
            "missions": [_brief_mission(entry) for entry in player["missions"]],
            "endgame": [_brief_endgame(entry) for entry in player["endgame"]],
            "techs": copy.deepcopy(player["techs"]),
            "computer": copy.deepcopy(player["computer"]),
            "figures_left": player["figures_left"], "orbiters": player["orbiters"],
            "landers": player["landers"], "sector_wins": player["sector_wins"],
            "traces": dict(player["traces"]), "species_cards": player["species_cards"],
            "gold_marks": copy.deepcopy(player["gold_marks"]),
            "gold_done": list(player["gold_done"]),
            "probe_indexes": _probes_in_space(state, pid),
        })
    return rows


def _pending_view(state: Dict, viewer_id: str) -> Optional[Dict]:
    if not state["pending"]:
        return None
    head = state["pending"][0]
    mine = head["player_id"] == viewer_id
    view = {"kind": head["kind"], "player_id": head["player_id"], "mine": mine,
            "label": _pending_label(head), "count": len(state["pending"])}
    if mine:
        view["options"] = _pending_options(state, head)
    return view


def _name_of(state: Dict, pid: str) -> str:
    for meta in state["player_meta"]:
        if meta["player_id"] == pid:
            return meta.get("name") or "Player"
    return "Player"


# ================================================================== bot ======
def _op_value(op: Dict) -> float:
    kind = op["op"]
    if kind == "gain":
        return RES_WEIGHT.get(op["res"], 0.5) * op["n"]
    if kind == "signal":
        return 1.2 * op["n"]
    if kind == "launch":
        return 2.0
    if kind == "tuck":
        return 1.5 * op["n"]
    if kind == "research":
        return 2.0
    if kind == "place":
        return 1.0 * op["n"]
    if kind == "row":
        return 0.8
    if kind == "per":
        return 1.1 * op["n"]
    if kind == "trace":
        return 4.0
    return 0.0


def _reward_value(reward) -> float:
    if not reward:
        return 0.0
    if isinstance(reward, list):
        return sum(_op_value(op) for op in reward)
    total = 0.0
    for res, amount in reward.items():
        if res == "trace":
            total += 4.0
        elif res == "tuck":
            total += 1.5 * amount
        else:
            total += RES_WEIGHT.get(res, 0.5) * amount
    return total


def _cost_value(cost: Optional[Dict]) -> float:
    return sum(RES_WEIGHT.get(res, 0.5) * amount for res, amount in (cost or {}).items())


def _card_value(card: Dict) -> float:
    value = _reward_value(card["effect"])
    if card["free"]:
        value += 0.5 * card["free"]["n"]
    if card["mission"]:
        value += 2.5
    if card["endgame"]:
        value += 2.0
    if card["species"]:
        value += 0.5
    return value


def _tech_value(state: Dict, pid: str, tech_id: str) -> float:
    stack = state["techs"][tech_id]
    value = TECH_VALUE.get(tech_id, 2.0)
    if stack["first"] is None:
        value += 2.0
    if stack["tiles"]:
        value += _reward_value(TECH_DEFS[tech_id]["bonuses"][stack["tiles"][0]])
    return value


def _sector_score(state: Dict, pid: str, sector_id: int) -> float:
    markers = _sector(state, sector_id)["markers"]
    mine = markers.count(pid)
    others = max([markers.count(owner) for owner in set(markers) if owner != pid], default=0)
    value = _reward_value(SECTOR_DEFS[sector_id]["reward"]) + 0.6 * _sector_free(state, sector_id)
    if mine > others:
        value += 2.5 + mine
    elif mine == others and mine > 0:
        value += 1.0
    if others >= 2 and others >= mine:
        value -= 2.5
    return value


def _distance(ring_a: int, sector_a: int, ring_b: int, sector_b: int) -> int:
    step = abs(sector_a - sector_b) % 8
    return abs(ring_a - ring_b) + min(step, 8 - step)


def _best_target_distance(state: Dict, pid: str, ring: int, sector: int) -> Tuple[float, Optional[str]]:
    best: Tuple[float, Optional[str]] = (99.0, None)
    for planet_id, (planet_ring, planet_cell) in PLANET_CELL.items():
        planet = state["planets"][planet_id]
        if pid in planet["orbiters"] and pid in planet["landers"]:
            continue
        planet_sector = (planet_cell + state["rings"]["offsets"][planet_ring]) % 8
        score = _distance(ring, sector, planet_ring, planet_sector)
        if planet["first_orbit"] is None:
            score -= 0.5
        if score < best[0]:
            best = (score, planet_id)
    return best


def _bot_pick_move(state: Dict, pid: str, moves: List[Dict]) -> Optional[Tuple[float, Dict]]:
    best = None
    for move in moves:
        probe = state["probes"][move["probe"]]
        here = _best_target_distance(state, pid, probe["ring"], probe["sector"])[0]
        there = _best_target_distance(state, pid, move["ring"], move["sector"])[0]
        cell, _ = _cell_at(state, move["ring"], move["sector"])
        score = 2.0 * (here - there) + 0.4 * cell.get("publicity", 0)
        if there <= 0:
            score += 1.5
        if best is None or score > best[0]:
            best = (score, move)
    return best


def _hand_card(state: Dict, pid: str, uid: int) -> Optional[Dict]:
    for inst in _player(state, pid)["hand"]:
        if inst["uid"] == uid:
            return CARDS[inst["id"]]
    return None


def _bot_decide(state: Dict, pid: str) -> Dict:
    options = _turn_options(state, pid)
    player = _player(state, pid)
    best: Tuple[float, Dict] = (-1.0, {})

    def offer(score: float, action: Dict) -> None:
        nonlocal best
        if score > best[0]:
            best = (score, action)

    for uid in options["missions"]:
        offer(9.5, {"type": "complete_mission", "uid": uid})
    if options["place_data"]:
        offer(8.0, {"type": "place_data"})
    if options["moves"]:
        picked = _bot_pick_move(state, pid, options["moves"])
        if picked and picked[0] > 0.5:
            move = picked[1]
            offer(3.5 + picked[0], {"type": "move_probe", "probe": move["probe"],
                                    "ring": move["ring"], "sector": move["sector"]})
    my_probes = _probes_in_space(state, pid)
    if options["buy_move"] and my_probes and player["moves"] == 0 and player["energy"] >= 3:
        probe = state["probes"][my_probes[0]]
        if _best_target_distance(state, pid, probe["ring"], probe["sector"])[0] > 0:
            offer(3.2, {"type": "buy_move"})
    for uid in options["free_discards"]:
        card = _hand_card(state, pid, uid)
        if not card or card["species"]:
            continue
        keep = _card_value(card)
        free_gain = RES_WEIGHT.get(card["free"]["res"], 0.5) * card["free"]["n"]
        if keep < 2.5 and free_gain >= 0.4:
            offer(2.0 + free_gain - 0.3 * keep, {"type": "discard_card", "uid": uid})
    for pair in options["exchange"]:
        give, get = pair["give"], pair["get"]
        if give == "credits" and get == "energy" and player["credits"] >= 4 and player["energy"] < 3:
            offer(1.8, {"type": "exchange", "give": give, "get": get})
        elif give == "energy" and get == "credits" and player["energy"] >= 5 and player["credits"] < 2:
            offer(1.8, {"type": "exchange", "give": give, "get": get})
    if options["buy_cards"] and player["publicity"] >= 7 and _hand_count(state, pid) < 5:
        row = {inst["uid"]: inst for inst in state["card_row"]}
        best_uid = max(options["buy_cards"], key=lambda uid: _card_value(CARDS[row[uid]["id"]]))
        offer(2.6, {"type": "buy_card", "from": "row", "uid": best_uid})
    elif options["buy_deck"] and player["publicity"] >= 8 and _hand_count(state, pid) < 4:
        offer(2.0, {"type": "buy_card", "from": "deck"})

    if options["launch"]:
        offer(7.0 + (2.0 if state["round"] <= 2 else 0.0), {"type": "launch"})
    for planet_id in options["orbit"]:
        planet = state["planets"][planet_id]
        value = _reward_value(PLANETS[planet_id]["orbit"])
        if planet["first_orbit"] is None:
            value += 3.0
        offer(6.0 + value, {"type": "orbit", "planet": planet_id})
    for target in options["land"]:
        if not target["ok"]:
            continue
        planet_id = target["planet"]
        planet = state["planets"][planet_id]
        if target["moon"]:
            moon = next(item for item in PLANETS[planet_id]["moons"] if item["id"] == target["moon"])
            value = _reward_value(moon["reward"])
        else:
            value = _reward_value(PLANETS[planet_id]["land"])
            if planet["first_land"] is None:
                value += 1.5
        action = {"type": "land", "planet": planet_id}
        if target["moon"]:
            action["moon"] = target["moon"]
        offer(6.5 + value - 0.3 * target["cost"], action)
    if options["scan"]:
        offer(4.5 + _sector_score(state, pid, _earth_sector(state)), {"type": "scan"})
    if options["analyze"]:
        offer(8.5, {"type": "analyze"})
    for tech_id in options["research"]:
        offer(4.0 + _tech_value(state, pid, tech_id), {"type": "research", "tech": tech_id})
    for uid in options["play_cards"]:
        card = _hand_card(state, pid, uid)
        if not card:
            continue
        offer(4.2 + _card_value(card) - _cost_value(card["cost"]),
              {"type": "play_card", "uid": uid})
    if options["pass"]:
        offer(1.0, {"type": "pass"})
    if options["end_turn"]:
        offer(0.2, {"type": "end_turn"})
    if not best[1]:
        return {"type": "end_turn"} if options["end_turn"] else {"type": "pass"}
    return best[1]


def _bot_pending(state: Dict, pid: str, head: Dict) -> Dict:
    kind = head["kind"]
    options = _pending_options(state, head)
    real = [option for option in options if not option.get("skip")]
    skip = next((option for option in options if option.get("skip")), None)
    if not real:
        return {"type": "choose", "option": skip["id"] if skip else (options[0]["id"] if options else "skip")}
    player = _player(state, pid)
    chosen = real[0]
    if kind == "tuck":
        owned = {entry["type"] for entry in player["income"]}

        def tuck_score(option: Dict) -> float:
            card = CARDS[option["card"]]
            score = -_card_value(card) + 2 * RES_WEIGHT.get(card["income"], 0.5)
            if card["income"] not in owned:
                score += 1.5
            return score

        chosen = max(real, key=tuck_score)
    elif kind in ("discard", "exchange_pick"):
        chosen = min(real, key=lambda option: _card_value(CARDS[option["card"]]))
    elif kind == "eor_card":
        chosen = max(real, key=lambda option: _card_value(CARDS[option["card"]]))
    elif kind == "sector":
        chosen = max(real, key=lambda option: _sector_score(state, pid, option["sector"]))
    elif kind in ("row_card", "hand_for_signal"):
        weight = 0.25 if kind == "row_card" else 0.6

        def signal_score(option: Dict) -> float:
            card = CARDS[option["card"]]
            best_sector = max((_sector_score(state, pid, sector_id)
                               for sector_id in card["sectors"]), default=0.0)
            return best_sector - weight * _card_value(card)

        chosen = max(real, key=signal_score)
        if kind == "hand_for_signal" and skip and signal_score(chosen) < 0.5:
            chosen = skip
    elif kind == "take_row":
        chosen = max(real, key=lambda option: _card_value(CARDS[option["card"]]))
        if skip and _hand_count(state, pid) >= 6:
            chosen = skip
    elif kind == "tech":
        chosen = max(real, key=lambda option: _tech_value(state, pid, option["tech"]))
    elif kind == "trace":
        def trace_score(option: Dict) -> float:
            parts = option["id"].split(":")
            if parts[0] == "discovery":
                alien = state["aliens"][int(parts[1])]
                filled = sum(1 for item in TRACE_TYPES if alien["discovery"][item] is not None)
                return 6.0 + 2.0 * filled
            if parts[0] == "research":
                alien = state["aliens"][int(parts[1])]
                space = alien["research"][int(parts[2])]
                return _reward_value(space["reward"]) + 2.0
            return 3.0

        chosen = max(real, key=trace_score)
    elif kind == "gold_tile":
        def gold_score(option: Dict) -> float:
            tile = next(item for item in state["gold"] if item["id"] == option["tile"])
            side = GOLD_DEFS[tile["id"]]["sides"][tile["side"]]
            return option["value"] * max(1, _gold_sets(state, pid, side["key"]))

        chosen = max(real, key=gold_score)
    return {"type": "choose", "option": chosen["id"]}


# ================================================================= hint ======
def _describe_action(state: Dict, pid: str, action: Dict) -> Dict:
    kind = action.get("type")
    if kind == "launch":
        return {"en": "Launch a probe from Earth — you need one in space before you can orbit or land.",
                "zh": "从地球发射探测器——先有探测器在太空，才能入轨或着陆。"}
    if kind == "orbit":
        name = PLANETS[action["planet"]]["name"]
        first = state["planets"][action["planet"]]["first_orbit"] is None
        return {"en": f"Enter orbit at {name['en']}" + (" — the first orbiter scores 3 extra points."
                                                         if first else " — you have a probe there already."),
                "zh": f"进入{name['zh']}轨道" + ("——首个轨道器多得 3 分。" if first else "——你的探测器已经在那儿了。")}
    if kind == "land":
        name = PLANETS[action["planet"]]["name"]
        return {"en": f"Land on {name['en']} — landing pays its printed reward and usually a data cube.",
                "zh": f"在{name['zh']}着陆——着陆能得到版图上的奖励，通常还有数据。"}
    if kind == "scan":
        return {"en": "Scan — mark a signal in Earth's sector for data, then discard a row card for a second signal.",
                "zh": "扫描——在地球所在扇区标信号拿数据，再弃一张牌列的牌标第二个信号。"}
    if kind == "analyze":
        return {"en": "Analyze — your computer's top row is full, so this empties it and marks a data life trace.",
                "zh": "分析——计算机上排已满，清空后标一个数据生命痕迹。"}
    if kind == "research":
        name = TECH_DEFS[action["tech"]]["name"]
        return {"en": f"Research {name['en']} — it costs 6 publicity and rotates the solar system first.",
                "zh": f"研究{name['zh']}——花费 6 声望，并先旋转太阳系。"}
    if kind == "play_card":
        card = _hand_card(state, pid, action.get("uid"))
        if card:
            return {"en": f"Play {card['name']['en']} — {card['text']['en']['effect']}.",
                    "zh": f"打出{card['name']['zh']}——{card['text']['zh']['effect']}。"}
    if kind == "pass":
        return {"en": "Pass — nothing affordable is worth more right now, and you still take an end-of-round card.",
                "zh": "Pass——现在没有更划算的主行动，而且 pass 后仍能拿一张轮末牌。"}
    if kind == "end_turn":
        return {"en": "Finish your turn — your main action is done and no free action is worth taking.",
                "zh": "结束回合——主行动已完成，也没有值得做的自由行动了。"}
    if kind == "complete_mission":
        return {"en": "Complete a mission — its condition is met, so claim the reward now.",
                "zh": "完成任务——条件已满足，马上领取奖励。"}
    if kind == "place_data":
        return {"en": "Place data on your computer — each slot pays its printed reward.",
                "zh": "把数据放进计算机——每个格子都会给对应的奖励。"}
    if kind == "move_probe":
        return {"en": "Move a probe one step closer to a planet you have not visited yet.",
                "zh": "把探测器向还没去过的行星移近一步。"}
    if kind == "buy_move":
        return {"en": "Buy 1 movement point with 1 energy so your probe can keep travelling.",
                "zh": "用 1 点能量换 1 点移动力，让探测器继续赶路。"}
    if kind == "buy_card":
        return {"en": "Buy a card — you have spare publicity and room in hand.",
                "zh": "买一张牌——声望有富余，手牌也不多。"}
    if kind == "discard_card":
        card = _hand_card(state, pid, action.get("uid"))
        if card:
            return {"en": f"Discard {card['name']['en']} for its free action — {card['text']['en']['free']}.",
                    "zh": f"弃掉{card['name']['zh']}换自由行动——{card['text']['zh']['free']}。"}
    if kind == "exchange":
        return {"en": "Exchange 2 for 1 — it fixes a resource you are short of.",
                "zh": "用 2 换 1——补上你正缺的那种资源。"}
    return {"en": "Wait for the board to update.", "zh": "等待局势更新。"}


def _hint(state: Dict, viewer_id: str) -> Optional[Dict]:
    if viewer_id not in state["players"] or state.get("game_over"):
        return None
    stage = state["stage"]
    if stage in ("round_end", "final_review"):
        if viewer_id in state["ready"]:
            return {"action": None, "priority": "low",
                    "en": "You already confirmed — waiting for the other players.",
                    "zh": "你已经确认了——等其他人就好。"}
        if stage == "round_end":
            return {"action": {"type": "continue"}, "priority": "high",
                    "en": "Check the round summary, then confirm to start the next round.",
                    "zh": "先看本轮结算，再点确认进入下一轮。"}
        return {"action": {"type": "confirm_end"}, "priority": "high",
                "en": "Check the final scoring, then confirm to finish the game.",
                "zh": "先看终局计分，再点确认结束游戏。"}
    if state["pending"]:
        head = state["pending"][0]
        if head["player_id"] != viewer_id:
            name = _name_of(state, head["player_id"])
            return {"action": None, "priority": "low",
                    "en": f"{name} is choosing — nothing for you to do yet.",
                    "zh": f"正在等 {name} 做选择——你暂时不用操作。"}
        label = _pending_label(head)
        pick = _bot_pending(state, viewer_id, head)
        chosen = next((option for option in _pending_options(state, head)
                       if option["id"] == pick.get("option")), None)
        if chosen:
            return {"action": pick, "priority": "high",
                    "en": f"{label['en']}: {chosen['en']}.",
                    "zh": f"{label['zh']}：{chosen['zh']}。"}
        return {"action": pick, "priority": "high", "en": label["en"], "zh": label["zh"]}
    if stage != "playing" or state["order"][state["current_index"]] != viewer_id:
        name = _name_of(state, state["order"][state["current_index"]])
        return {"action": None, "priority": "low",
                "en": f"Waiting for {name}. Plan your next card while they play.",
                "zh": f"正在等 {name}。趁这时候想想下一张牌怎么打。"}
    action = _bot_decide(state, viewer_id)
    text = _describe_action(state, viewer_id, action)
    return {"action": action, "priority": "high", "en": text["en"], "zh": text["zh"]}


# ============================================================ game class =====
def _base_computer() -> List[Dict]:
    columns = []
    for column in DATA["computer"]["base"]:
        columns.append({
            "tech": None, "top": False, "bottom": False,
            "top_reward": copy.deepcopy(column["top"]),
            "bottom_reward": copy.deepcopy(column["bottom"]),
        })
    return columns


def _new_player() -> Dict:
    return {
        "score": 0,
        "score_log": [],
        "credits": START["credits"],
        "energy": START["energy"],
        "publicity": START["publicity"],
        "data_pool": 0,
        "moves": 0,
        "hand": [],
        "income": [],
        "missions": [],
        "endgame": [],
        "techs": [],
        "computer": _base_computer(),
        "figures_left": START["figures"],
        "orbiters": 0,
        "landers": 0,
        "sector_wins": 0,
        "traces": {"signal": 0, "planet": 0, "data": 0, "overflow": 0},
        "species_cards": 0,
        "gold_marks": [],
        "gold_done": [],
        "final_score": None,
    }


class SetiGame:
    game_id = "seti"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 4
    supported_player_counts = [2, 3, 4]

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = dict(config or {})
        if not CONFIG_VALIDATOR.is_valid(config):
            raise ValueError("Invalid SETI configuration")
        if not 2 <= len(players) <= 4:
            raise ValueError("SETI needs 2-4 players")
        order = [player["player_id"] for player in players]
        if len(set(order)) != len(order):
            raise ValueError("Players must be distinct")
        seed = config.get("seed")
        rng = random.Random(seed) if seed is not None else random.Random()
        state: Dict = {
            "game_id": SetiGame.game_id,
            "config": {"seed": seed},
            "seed": seed,
            "shuffle_count": 0,
            "player_meta": copy.deepcopy(players),
            "order": order,
            "start_index": 0,
            "current_index": 0,
            "round": 1,
            "stage": "setup",
            "revision": 0,
            "review_revision": None,
            "turn_main_done": False,
            "turn_count": 0,
            "passed": [],
            "ready": [],
            "next_uid": 1,
            "deck": [],
            "discard": [],
            "card_row": [],
            "eor": {},
            "players": {},
            "rings": {"offsets": [0, 0, 0]},
            "rotation_step": 0,
            "probes": [],
            "sector_positions": [],
            "sectors": {},
            "planets": {},
            "techs": {},
            "gold": [],
            "aliens": [],
            "neutral": {},
            "pending": [],
            "round_summary": None,
            "final_result": None,
            "winners": [],
            "game_over": False,
            "log": [],
        }
        state["start_index"] = rng.randrange(len(order))
        state["current_index"] = state["start_index"]
        deck = [_new_instance(state, card_id) for card_id in MAIN_DECK_IDS]
        rng.shuffle(deck)
        state["deck"] = deck
        for round_no in range(1, START["rounds"]):
            state["eor"][str(round_no)] = [state["deck"].pop() for _ in order]
        state["players"] = {pid: _new_player() for pid in order}
        for pid in order:
            for _ in range(START["cards"]):
                state["players"][pid]["hand"].append(state["deck"].pop())
        state["sector_positions"] = list(range(8))
        rng.shuffle(state["sector_positions"])
        state["sectors"] = {str(sector_id): {"markers": [], "wins": []} for sector_id in range(8)}
        state["planets"] = {
            planet_id: {
                "orbiters": [], "landers": [],
                "moons": {moon["id"]: None for moon in defn["moons"]},
                "first_orbit": None, "first_land": None,
            }
            for planet_id, defn in PLANETS.items()
        }
        state["techs"] = {tech_id: {"tiles": [0, 1, 2, 3], "first": None} for tech_id in TECH_DEFS}
        state["gold"] = [{"id": tile["id"], "side": rng.choice(["a", "b"]), "marks": []}
                         for tile in DATA["gold_tiles"]]
        aliens = []
        for species_id in rng.sample(list(ALIEN_DEFS), 2):
            defn = ALIEN_DEFS[species_id]
            aliens.append({
                "id": species_id,
                "revealed": False,
                "discovery": {trace_type: None for trace_type in TRACE_TYPES},
                "research": [{"trace": space["trace"], "reward": copy.deepcopy(space["reward"]),
                              "owner": None} for space in defn["research"]],
                "deck": [],
            })
        state["aliens"] = aliens
        neutral_count = {2: 2, 3: 1, 4: 0}[len(order)]
        state["neutral"] = {str(threshold): neutral_count for threshold in START["neutral_milestones"]}
        _refill_row(state)
        for pid in order:
            _queue(state, {"kind": "tuck", "player_id": pid, "optional": False})
        _log(state, None, "SETI begins. Each player tucks one card for income.",
             "SETI 开始。每名玩家先 tuck 一张牌作为收入。")
        return state

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        if state["pending"]:
            return state["pending"][0]["player_id"]
        if state["stage"] != "playing":
            return None
        return state["order"][state["current_index"]]

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        return _legal_types(state, player_id)

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng=None):
        if not isinstance(action, dict) or not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action."
        if player_id not in state["players"]:
            return [], "Unknown player."
        kind = action["type"]
        in_review = (state["stage"] in ("round_end", "final_review")
                     and kind in ("continue", "confirm_end"))
        review_ok = (in_review and state.get("review_revision") is not None
                     and state["review_revision"] <= action["revision"] <= state["revision"])
        if action["revision"] != state["revision"] and not review_ok:
            return [], "This decision has already changed."
        error = _apply_action(state, player_id, action)
        if error:
            return [], error
        state["revision"] += 1
        return [{"type": "seti:action",
                 "payload": {"player_id": player_id, "action": kind}}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        own = state["players"].get(viewer_id)
        return {
            "game_id": SetiGame.game_id,
            "you": viewer_id,
            "revision": state["revision"],
            "review_revision": state.get("review_revision"),
            "stage": state["stage"],
            "round": state["round"],
            "rounds": START["rounds"],
            "active_player": SetiGame.active_player(state),
            "start_player": state["order"][state["start_index"]],
            "order": list(state["order"]),
            "turn_main_done": bool(state["turn_main_done"]),
            "passed": list(state["passed"]),
            "ready": list(state["ready"]),
            "legal_actions": _legal_types(state, viewer_id),
            "options": _turn_options(state, viewer_id) if own else None,
            "pending": _pending_view(state, viewer_id),
            "board": _board_view(state),
            "sectors": _sectors_view(state),
            "planets": _planets_view(state),
            "card_row": [_card_view(inst) for inst in state["card_row"]],
            "deck_count": len(state["deck"]),
            "discard_count": len(state["discard"]),
            "eor_count": len(state["eor"].get(str(state["round"]), [])),
            "techs": _techs_view(state),
            "gold": _gold_view(state),
            "aliens": _aliens_view(state),
            "neutral": dict(state["neutral"]),
            "players": _players_view(state, viewer_id),
            "hand": [_card_view(inst) for inst in own["hand"]] if own else [],
            "round_summary": copy.deepcopy(state.get("round_summary")),
            "final_result": copy.deepcopy(state.get("final_result")),
            "winners": list(state.get("winners", [])),
            "game_over": bool(state.get("game_over")),
            "log": copy.deepcopy(state["log"]),
            "hint": _hint(state, viewer_id),
            "static": {
                "planets": copy.deepcopy(PLANETS),
                "starting": copy.deepcopy(START),
                "gold_tiles": copy.deepcopy(GOLD_DEFS),
                "trace_types": list(TRACE_TYPES),
            },
        }

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = _legal_types(state, bot_id)
        if not legal:
            return None
        revision = state["revision"]
        if "continue" in legal:
            return {"type": "continue", "revision": revision}
        if "confirm_end" in legal:
            return {"type": "confirm_end", "revision": revision}
        if "choose" in legal:
            return {**_bot_pending(state, bot_id, state["pending"][0]), "revision": revision}
        return {**_bot_decide(state, bot_id), "revision": revision}

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
