import copy
import json
import random
from collections import Counter
from itertools import combinations
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/castle_combo/catalog.json").read_text(encoding="utf-8"))
CARDS = {card["id"]: card for card in CATALOG["cards"]}
SHIELDS = CATALOG["shields"]
PLACES = ("castle", "village")
DIRECTIONS = ((-1, 0), (1, 0), (0, -1), (0, 1))
CONFIG_SCHEMA = {"type": "object", "properties": {"seed": {"type": "integer"}}, "additionalProperties": False}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["recruit", "move_messenger", "refresh", "choose_effect", "discard", "fill_purses", "next_round", "confirm_end"]},
        "step": {"type": "integer", "minimum": 0},
        "card": {"type": "integer", "enum": list(CARDS)},
        "x": {"type": "integer", "minimum": -2, "maximum": 2},
        "y": {"type": "integer", "minimum": -2, "maximum": 2},
        "face_down": {"type": "boolean"},
        "choice": {"type": "integer", "enum": [0, 1]},
        "cards": {"type": "array", "items": {"type": "integer", "enum": list(CARDS)}, "uniqueItems": True, "minItems": 1, "maxItems": 2},
    },
    "required": ["type", "step"],
    "additionalProperties": False,
}


def legal_placements(board: List[Dict]) -> List[Dict]:
    if not board:
        return [{"x": 0, "y": 0}]
    occupied = {(entry["x"], entry["y"]) for entry in board}
    candidates = {(column + delta_x, row + delta_y) for column, row in occupied for delta_x, delta_y in DIRECTIONS} - occupied
    return [{"x": column, "y": row} for column, row in sorted(candidates, key=lambda point: (point[1], point[0]))
            if max([entry["x"] for entry in board] + [column]) - min([entry["x"] for entry in board] + [column]) < 3
            and max([entry["y"] for entry in board] + [row]) - min([entry["y"] for entry in board] + [row]) < 3]


def discounts(player: Dict) -> Dict[str, int]:
    return {place: sum(effect.get(place, 0) for entry in player["board"] if not entry["face_down"]
                       for effect in CARDS[entry["id"]]["effects"] if effect["type"] == "Discount") for place in PLACES}


def purse_capacity(entry: Dict) -> int:
    if entry["face_down"]:
        return 0
    condition = CARDS[entry["id"]]["scoring"]["condition"]
    return condition["limit"] if condition["type"] == "PerGoldInPurse" else 0


def _count(state: Dict, player_id: str, condition: Dict, entry: Optional[Dict] = None, origin: Optional[Tuple[int, int]] = None) -> int:
    player = state["players"][player_id]
    board = player["board"]
    visible = [item for item in board if not item["face_down"]]
    considered = visible
    if entry and (condition.get("line") or condition.get("column")):
        considered = [item for item in visible if (condition.get("line") and item["y"] == entry["y"])
                      or (condition.get("column") and item["x"] == entry["x"])]
    shields = Counter(shield for item in considered for shield in CARDS[item["id"]]["shields"])
    kind = condition["type"]
    if kind == "PerShield":
        return shields[condition["shield"]]
    if kind == "PerDifferentShieldType":
        return len(shields)
    if kind == "PerMissingShieldType":
        return len(SHIELDS) - len(shields)
    if kind == "IfShieldMissing":
        return int(not shields[condition["shield"]])
    if kind in ("PerShieldsSet", "PerBannersSet"):
        values = shields if kind == "PerShieldsSet" else Counter(CARDS[item["id"]]["place"] for item in visible)
        requirements = Counter(condition["shields"] if kind == "PerShieldsSet" else condition["banners"])
        return min(values[key] // amount for key, amount in requirements.items())
    if kind == "PerIdenticalShieldsSet":
        return sum(amount // condition["count"] for amount in shields.values())
    if kind == "PerKey":
        return player["keys"]
    if kind == "PerBanner":
        return sum(CARDS[item["id"]]["place"] == condition["banner"] for item in visible)
    if kind == "PerCardWithShieldCount":
        return sum(len(CARDS[item["id"]]["shields"]) == condition["count"] for item in visible)
    if kind == "PerCardWithCost":
        return sum(CARDS[item["id"]]["cost"] >= condition["cost"] if condition.get("or_greater")
                   else CARDS[item["id"]]["cost"] == condition["cost"] for item in visible)
    if kind == "PerCardWithDiscount":
        return sum(any(effect["type"] == "Discount" for effect in CARDS[item["id"]]["effects"]) for item in visible)
    if kind == "IfCardFlippedDown":
        return int(any(item["face_down"] for item in board))
    if kind == "PerCardWithPurse":
        return sum(purse_capacity(item) > 0 for item in visible)
    if kind == "PerGoldInPurse":
        return entry["purse"] if entry else 0
    if kind == "PerGoldInAllPurses":
        return sum(item["purse"] for item in visible)
    if kind == "PerFullPosition":
        return len(board)
    if kind == "PerEmptyPosition":
        return 9 - len(board)
    if kind == "IfPosition":
        minimum_x, minimum_y = origin or (min(item["x"] for item in board), min(item["y"] for item in board))
        return int(condition["position"][entry["y"] - minimum_y][entry["x"] - minimum_x])
    if kind == "BestNeighbor":
        order = state["turn_order"]
        seat = order.index(player_id)
        neighbors = {order[(seat - 1) % len(order)], order[(seat + 1) % len(order)]}
        return max(_count(state, neighbor, condition["condition"]) for neighbor in neighbors)
    raise ValueError(f"Unknown Castle Combo condition: {kind}")


def score_player(state: Dict, player_id: str, origin: Optional[Tuple[int, int]] = None) -> Dict:
    player = state["players"][player_id]
    cards = []
    for entry in sorted(player["board"], key=lambda item: (item["y"], item["x"])):
        scoring = CARDS[entry["id"]]["scoring"]
        count = 0 if entry["face_down"] else _count(state, player_id, scoring["condition"], entry, origin)
        cards.append({"id": None if entry["face_down"] else entry["id"], "x": entry["x"], "y": entry["y"],
                      "face_down": entry["face_down"], "purse": entry["purse"], "count": count,
                      "per": 0 if entry["face_down"] else scoring["score"], "points": count * scoring["score"]})
    card_points = sum(item["points"] for item in cards)
    return {"cards": cards, "card_points": card_points, "keys": player["keys"],
            "purse_gold": sum(item["purse"] for item in player["board"]), "gold": player["gold"],
            "total": card_points + player["keys"]}


def _shuffle(state: Dict, values: List[int]) -> None:
    generator = random.Random(state["shuffle_seed"])
    generator.shuffle(values)
    state["shuffle_seed"] = generator.getrandbits(63)


def _refill(state: Dict) -> None:
    for place in PLACES:
        if place in state["closed"]:
            continue
        market = state["markets"][place]
        deck = state["decks"][place]
        while len(market) < 3:
            if not deck:
                deck.extend(state["discards"][place])
                state["discards"][place] = []
                _shuffle(state, deck)
            if not deck:
                state["removed"][place].extend(market)
                market.clear()
                state["closed"].append(place)
                state["messenger"] = next((other for other in PLACES if other not in state["closed"]), place)
                break
            market.append(deck.pop())


def _allocate_final_gold(state: Dict) -> None:
    for player in state["players"].values():
        for entry in sorted(player["board"], key=lambda item: (item["y"], item["x"])):
            amount = min(player["gold"], max(0, purse_capacity(entry) - entry["purse"]))
            entry["purse"] += amount
            player["gold"] -= amount
    state["summary"] = {player_id: score_player(state, player_id) for player_id in state["turn_order"]}
    best = max((score["total"], score["gold"]) for score in state["summary"].values())
    state["winners"] = [player_id for player_id, score in state["summary"].items() if (score["total"], score["gold"]) == best]


def _finish_turn(state: Dict) -> None:
    player_id = state["turn_order"][state["index"]]
    entry = state["players"][player_id]["board"][-1]
    if not entry["face_down"] and CARDS[entry["id"]]["move_messenger"]:
        other = "castle" if CARDS[entry["id"]]["place"] == "village" else "village"
        if other not in state["closed"]:
            state["messenger"] = other
    _refill(state)
    state["round_moves"].append({"player_id": player_id, "card": None if entry["face_down"] else entry["id"],
                                 "face_down": entry["face_down"], "x": entry["x"], "y": entry["y"],
                                 "gold": state["players"][player_id]["gold"], "keys": state["players"][player_id]["keys"]})
    state.update(pending=None, effects=[], key_used=False, index=state["index"] + 1)
    if state["index"] == len(state["turn_order"]):
        state["history"].append({"round": state["round"], "moves": copy.deepcopy(state["round_moves"])})
        state.update(stage="round_over", ready=[])
        if state["round"] == 9:
            _allocate_final_gold(state)
            state["stage"] = "final_review"
    else:
        state["stage"] = "recruit"


def _eligible_purses(player: Dict) -> List[Dict]:
    return [entry for entry in player["board"] if purse_capacity(entry) > entry["purse"]]


def _gain(state: Dict, player_id: str, effect: Dict) -> None:
    resource = "gold" if effect["type"] == "GainGold" else "keys"
    multiplier = _count(state, player_id, effect["condition"]) if "condition" in effect else 1
    state["players"][player_id][resource] += effect["gain"] * multiplier
    for opponent in state["players"]:
        if opponent != player_id:
            state["players"][opponent][resource] += effect.get("opponents_gain", 0)


def _resolve_effects(state: Dict) -> None:
    player_id = state["turn_order"][state["index"]]
    player = state["players"][player_id]
    while state["effects"]:
        effect = state["effects"].pop(0)
        kind = effect["type"]
        if kind == "Discount":
            continue
        if kind in ("GainGold", "GainKeys"):
            _gain(state, player_id, effect)
        elif kind == "PutGoldOnCard":
            eligible = _eligible_purses(player)
            if not eligible:
                continue
            limit = effect.get("cards_limit", len(eligible))
            if len(eligible) > limit:
                state.update(stage="fill_purses", pending={"effect": effect, "cards": [entry["id"] for entry in eligible], "count": limit})
                return
            for entry in eligible:
                entry["purse"] += min(purse_capacity(entry) - entry["purse"], effect.get("gold", purse_capacity(entry)))
        elif kind == "DiscardFromRiver":
            candidates = state["markets"][effect["river"]]
            if candidates:
                state.update(stage="discard", pending={"effect": effect, "cards": list(candidates)})
                return
        elif kind == "ChooseBetween":
            state.update(stage="choose_effect", pending={"effect": effect})
            return
        else:
            raise ValueError(f"Unknown Castle Combo effect: {kind}")
    _finish_turn(state)


def describe_condition(condition: Dict, chinese: bool = False) -> str:
    shield = lambda key: f'{SHIELDS[key]["name_zh" if chinese else "name"]}({SHIELDS[key]["icon"]})'
    place = lambda key: {"castle": "城堡(🏰)" if chinese else "Castle(🏰)", "village": "村庄(🏘️)" if chinese else "Village(🏘️)"}[key]
    kind = condition["type"]
    scope = ("同一行和列" if condition.get("line") and condition.get("column") else "同一行" if condition.get("line") else "同一列") if chinese else (
        "this row or column" if condition.get("line") and condition.get("column") else "this row" if condition.get("line") else "this column")
    suffix = (f"（{scope}，交点只算一次）" if chinese else f" in {scope}, counting the intersection once") if condition.get("line") or condition.get("column") else ""
    if kind == "PerShield":
        return (f'每个{shield(condition["shield"])}盾徽' if chinese else f'each {shield(condition["shield"])} shield') + suffix
    if kind == "PerDifferentShieldType":
        return ("每种不同盾徽" if chinese else "each different shield type") + suffix
    if kind == "PerMissingShieldType":
        return "每种缺少的盾徽" if chinese else "each missing shield type"
    if kind == "IfShieldMissing":
        return (f'没有{shield(condition["shield"])}盾徽时' if chinese else f'if no {shield(condition["shield"])} shield is present')
    if kind == "PerShieldsSet":
        return ("每组" if chinese else "each set of ") + " + ".join(shield(key) for key in condition["shields"])
    if kind == "PerIdenticalShieldsSet":
        return f'每组 {condition["count"]} 个相同盾徽' if chinese else f'each set of {condition["count"]} identical shields'
    if kind == "PerBanner":
        return f'每张{place(condition["banner"])}牌' if chinese else f'each {place(condition["banner"])} card'
    if kind == "PerBannersSet":
        return ("每组" if chinese else "each set of ") + " + ".join(place(key) for key in condition["banners"])
    if kind == "PerCardWithShieldCount":
        return f'每张有 {condition["count"]} 个盾徽的牌' if chinese else f'each card with {condition["count"]} shields'
    if kind == "PerCardWithCost":
        qualifier = "至少" if condition.get("or_greater") else "恰好"
        return f'每张印刷费用{qualifier} {condition["cost"]}💰的牌' if chinese else f'each card with printed cost {">=" if condition.get("or_greater") else "="} {condition["cost"]}💰'
    if kind == "PerCardWithDiscount":
        return "每张有永久折扣(🏷️)的牌" if chinese else "each card with a permanent discount(🏷️)"
    if kind == "IfCardFlippedDown":
        return "有背面牌(🂠)时" if chinese else "if there is a face-down card(🂠)"
    if kind == "PerGoldInPurse":
        return f'本钱袋(👛)内每枚金币，容量 {condition["limit"]}' if chinese else f'each gold in this purse(👛), capacity {condition["limit"]}'
    if kind == "PerGoldInAllPurses":
        return "全部钱袋(👛)内每枚金币" if chinese else "each gold stored across all purses(👛)"
    if kind == "BestNeighbor":
        return ("左右邻座中较多者的" if chinese else "the higher of your two neighbors: ") + describe_condition(condition["condition"], chinese)
    if kind == "IfPosition":
        pattern = condition["position"]
        tags = {"100100100": ("左列", "left column"), "001001001": ("右列", "right column"),
                "111000000": ("顶行", "top row"), "000000111": ("底行", "bottom row"),
                "010010010": ("中列", "middle column"), "000111000": ("中行", "middle row"),
                "101000101": ("角落", "a corner"), "010101010": ("边缘非角落", "a non-corner edge")}
        tag = "".join("1" if value else "0" for row in pattern for value in row)
        label = tags.get(tag, ("指定位置", "the marked position"))[0 if chinese else 1]
        return f'最终位于{label}时' if chinese else f'if finally in {label}'
    return {"PerKey": ("每把钥匙(🔑)", "each key(🔑)"), "PerCardWithPurse": ("每张有钱袋(👛)的牌", "each card with a purse(👛)"),
            "PerFullPosition": ("每个已放置位置", "each occupied position"), "PerEmptyPosition": ("每个空位置", "each empty position")}[kind][0 if chinese else 1]


def describe_effect(effect: Dict, chinese: bool = False) -> str:
    kind = effect["type"]
    if kind == "Discount":
        parts = [("🏰" if place == "castle" else "🏘️") + f' −{effect[place]}💰' for place in PLACES if effect.get(place)]
        return ("🏷️ 永久折扣：" if chinese else "🏷️ Future discount: ") + ", ".join(parts)
    if kind in ("GainGold", "GainKeys"):
        icon = "💰" if kind == "GainGold" else "🔑"
        text = f'+{effect["gain"]}{icon}'
        if "condition" in effect:
            text += (" × " + describe_condition(effect["condition"], chinese))
        if effect.get("opponents_gain"):
            text += (f'，每位对手 +{effect["opponents_gain"]}{icon}' if chinese else f', every opponent +{effect["opponents_gain"]}{icon}')
        return text
    if kind == "ChooseBetween":
        return ("二选一：" if chinese else "Choose: ") + describe_effect(effect["effect1"], chinese) + (" 或 " if chinese else " OR ") + describe_effect(effect["effect2"], chinese)
    if kind == "DiscardFromRiver":
        icon = "🏰" if effect["river"] == "castle" else "🏘️"
        token = "💰" if effect["token"] == "gold" else "🔑"
        return f'🗑️ 弃一张 {icon} 市场牌，获得其印刷费用数量的 {token}' if chinese else f'🗑️ Discard a {icon} market card and gain its printed cost in {token}'
    if kind == "PutGoldOnCard":
        if effect.get("cards_limit"):
            return f'👛 从供应填满至多 {effect["cards_limit"]} 个钱袋' if chinese else f'👛 Fill up to {effect["cards_limit"]} purses from the supply'
        return f'👛 从供应向每个钱袋放 {effect["gold"]}💰，不超过容量' if chinese else f'👛 Add {effect["gold"]}💰 from the supply to every purse, up to capacity'
    raise ValueError(kind)


def public_card(card_id: int) -> Dict:
    card = copy.deepcopy(CARDS[card_id])
    card["ability"] = ". ".join(describe_effect(effect) for effect in card["effects"])
    card["ability_zh"] = "。".join(describe_effect(effect, True) for effect in card["effects"])
    card["scoring_text"] = f'⭐ {card["scoring"]["score"]} points for ' + describe_condition(card["scoring"]["condition"])
    card["scoring_zh"] = f'⭐ {card["scoring"]["score"]} 分 × ' + describe_condition(card["scoring"]["condition"], True)
    return card


def _future_value(state: Dict, player_id: str) -> float:
    player = state["players"][player_id]
    board = player["board"]
    remaining = 9 - len(board)
    score = score_player(state, player_id)["total"]
    if board:
        frames = [(column, row) for column in range(max(item["x"] for item in board) - 2, min(item["x"] for item in board) + 1)
                  for row in range(max(item["y"] for item in board) - 2, min(item["y"] for item in board) + 1)]
        score = max(score_player(state, player_id, frame)["total"] for frame in frames)
    capacities = sum(purse_capacity(item) - item["purse"] for item in board)
    gold_value = min(player["gold"], capacities) * 1.6 + max(0, player["gold"] - capacities) * (.3 + remaining * .035)
    discount_value = sum(discounts(player).values()) * remaining * .32
    return score + gold_value + discount_value + min(player["keys"], 2) * remaining * .08


def _preview_effect(state: Dict, player_id: str, effect: Dict) -> None:
    kind = effect["type"]
    if kind in ("GainGold", "GainKeys"):
        _gain(state, player_id, effect)
    elif kind == "PutGoldOnCard":
        eligible = sorted(_eligible_purses(state["players"][player_id]), key=lambda item: purse_capacity(item) - item["purse"], reverse=True)
        for entry in eligible[:effect.get("cards_limit", len(eligible))]:
            entry["purse"] += min(purse_capacity(entry) - entry["purse"], effect.get("gold", purse_capacity(entry)))
    elif kind == "DiscardFromRiver":
        cards = state["markets"][effect["river"]]
        if cards:
            state["players"][player_id][effect["token"]] += max(CARDS[card_id]["cost"] for card_id in cards)
    elif kind == "ChooseBetween":
        alternatives = []
        for choice in ("effect1", "effect2"):
            trial = {**state, "players": copy.deepcopy(state["players"])}
            _preview_effect(trial, player_id, effect[choice])
            alternatives.append((_future_value(trial, player_id), trial["players"]))
        state["players"] = max(alternatives, key=lambda item: item[0])[1]


def _purchase_candidates(state: Dict, player_id: str, place: str) -> Iterator[Tuple[float, Dict, Dict]]:
    player = state["players"][player_id]
    for card_id in state["markets"][place]:
        card = CARDS[card_id]
        price = max(0, card["cost"] - discounts(player)[place])
        for face_down in (False, True):
            if not face_down and price > player["gold"]:
                continue
            for position in legal_placements(player["board"]):
                trial = {**state, "players": copy.deepcopy(state["players"]), "markets": copy.deepcopy(state["markets"])}
                trial["markets"][place].remove(card_id)
                member = trial["players"][player_id]
                member["board"].append({"id": card_id, **position, "face_down": face_down, "purse": 0})
                if face_down:
                    member["gold"] += 6
                    member["keys"] += 2
                else:
                    member["gold"] -= price
                    for effect in card["effects"]:
                        _preview_effect(trial, player_id, effect)
                value = _future_value(trial, player_id)
                value -= sum(trial["players"][opponent]["keys"] - state["players"][opponent]["keys"] for opponent in state["players"] if opponent != player_id) * .12
                yield value, {"type": "recruit", "card": card_id, **position, "face_down": face_down}, trial


def _best_purchase(state: Dict, player_id: str, place: str) -> Tuple[float, Dict]:
    value, action, unused_state = max(_purchase_candidates(state, player_id, place), key=lambda candidate: candidate[0],
                                       default=(-float("inf"), {}, None))
    return value, action


def _hint_text(chinese: str, english: str) -> Dict[str, str]:
    return {"zh": chinese, "en": english}


def _hint_score(state: Dict, player_id: str) -> Dict:
    trial = {**state, "players": copy.deepcopy(state["players"])}
    player = trial["players"][player_id]
    board = player["board"]
    if len(board) == 9:
        for entry in board:
            amount = min(player["gold"], max(0, purse_capacity(entry) - entry["purse"]))
            player["gold"] -= amount
            entry["purse"] += amount
    if not board:
        return score_player(trial, player_id)
    frames = [(column, row) for column in range(max(entry["x"] for entry in board) - 2, min(entry["x"] for entry in board) + 1)
              for row in range(max(entry["y"] for entry in board) - 2, min(entry["y"] for entry in board) + 1)]
    return max((score_player(trial, player_id, frame) for frame in frames), key=lambda score: score["total"])


def _hint_value(state: Dict, player_id: str, value: float) -> float:
    if len(state["players"][player_id]["board"]) == 9:
        score = _hint_score(state, player_id)
        return score["total"] + score["gold"] * .0001
    return value


def _hint_market(place: str) -> Dict[str, str]:
    return _hint_text('城堡(🏰)', 'the Castle (🏰)') if place == "castle" else _hint_text('村庄(🏘️)', 'the Village (🏘️)')


def _hint_placement(board: List[Dict], action: Dict) -> Dict[str, str]:
    if not board:
        return _hint_text('放在起始格。', 'Place it in the starting space.')
    neighbors = [entry for entry in board if (action["x"] - entry["x"], action["y"] - entry["y"]) in DIRECTIONS]
    neighbor = min(neighbors, key=lambda entry: (entry["face_down"], entry["y"], entry["x"]))
    direction = {
        (-1, 0): ('左边', 'to the left of'), (1, 0): ('右边', 'to the right of'),
        (0, -1): ('上边', 'above'), (0, 1): ('下边', 'below'),
    }[action["x"] - neighbor["x"], action["y"] - neighbor["y"]]
    if not neighbor["face_down"]:
        card = CARDS[neighbor["id"]]
        return _hint_text(f'放在「{card["name_zh"]}」{direction[0]}一格。', f'Place it one space {direction[1]} {card["name"]}.')
    if sum(entry["face_down"] for entry in board) == 1:
        return _hint_text(f'放在背面牌{direction[0]}一格。', f'Place it one space {direction[1]} the face-down card.')
    row = neighbor["y"] - min(entry["y"] for entry in board) + 1
    column = 1 + sum(entry["y"] == neighbor["y"] and entry["x"] < neighbor["x"] for entry in board)
    return _hint_text(f'从已摆的牌开始数，放在第 {row} 排第 {column} 张牌的{direction[0]}一格。',
                      f'Count only placed cards: find card {column} from the left in row {row} from the top, then place one space {direction[1]} it.')


def _hint_final_reason(score: Dict) -> Dict[str, str]:
    return _hint_text(f'算上终局钱袋，预计是 {score["total"]}⭐。若同分，用没存进去的 {score["gold"]} 枚金币比较。',
                      f'With the final purse fill, this projects to {score["total"]}⭐, with {score["gold"]} gold left to break ties.')


def _hint_pattern(before: Dict, after: Dict, card: Dict, action: Dict) -> Optional[Dict[str, str]]:
    difference = after["card_points"] - before["card_points"]
    if difference > 0:
        condition = card["scoring"]["condition"]
        if not action["face_down"] and condition["type"] == "IfPosition":
            entry = next(entry for entry in after["cards"] if entry["id"] == card["id"])
            if entry["points"] == difference:
                position_zh = describe_condition(condition, True).removeprefix('最终位于').removesuffix('时')
                position_en = describe_condition(condition).removeprefix('if finally in ')
                if not position_en.startswith(('a ', 'the ')):
                    position_en = 'the ' + position_en
                return _hint_text(f'最后让这张牌留在{position_zh}，就能拿 {difference} 分。',
                                  f'This card earns {difference} points if it ends up in {position_en}.')
        return _hint_text(f'照这个位置放，按现有牌算能多拿 {difference} 分。', f'In this spot, your current cards can score {difference} more points.')
    if difference < 0:
        return _hint_text(f'代价是现有牌的组合分暂时少了 {-difference} 分。', f'The trade-off is that your current card combinations lose {-difference} points.')
    return None


def _hint_recruit(state: Dict, after: Dict, player_id: str, action: Dict, place: str) -> Dict:
    player = state["players"][player_id]
    next_player = after["players"][player_id]
    card = CARDS[action["card"]]
    market = _hint_market(place)
    moving = place != state["messenger"]
    name_zh, name = card["name_zh"], card["name"]
    price = max(0, card["cost"] - discounts(player)[place])
    cost_zh = f'花 {price}💰' if price else '免费'
    cost_en = f'for {price} gold' if price else 'for free'
    if action["face_down"]:
        title = _hint_text(f'在{market["zh"]}把「{name_zh}」免费背面放下。', f'Take {name} face down from {market["en"]} for free.')
    elif moving:
        title = _hint_text(f'花 1🔑把信使移到{market["zh"]}，再{cost_zh}招募「{name_zh}」。',
                           f'Spend 1 key to move the messenger to {market["en"]}, then recruit {name} {cost_en}.')
    else:
        title = _hint_text(f'在{market["zh"]}{cost_zh}招募「{name_zh}」。', f'Recruit {name} {cost_en} in {market["en"]}.')

    score = _hint_score(after, player_id)
    reasons = []
    if action["face_down"]:
        reasons.append(_hint_text('拿 6💰 和 2🔑补资源，代价是占一格且这张牌本身不计分。',
                                  'Get 6 gold and 2 keys now, but use up a space on a card that scores nothing on its own.'))
    if len(next_player["board"]) == 9:
        reasons.append(_hint_final_reason(score))
    else:
        if not action["face_down"]:
            reduction = discounts(player)
            next_reduction = discounts(next_player)
            savings = [(location, next_reduction[location] - reduction[location]) for location in PLACES if next_reduction[location] > reduction[location]]
            entry = next_player["board"][-1]
            storable = min(next_player["gold"], purse_capacity(entry) - entry["purse"])
            gold_gain = next_player["gold"] - player["gold"] + price
            keys_gain = next_player["keys"] - player["keys"] + int(moving)
            if savings:
                cheaper_zh = '，'.join(f'在{_hint_market(location)["zh"]}少付 {amount} 枚金币' for location, amount in savings)
                cheaper_en = ' and '.join(f'{amount} less gold in {_hint_market(location)["en"]}' for location, amount in savings)
                reasons.append(_hint_text(f'之后每次买牌可以{cheaper_zh}。', f'Future recruits cost {cheaper_en}.'))
            elif storable:
                reasons.append(_hint_text(f'如果终局还有金币，它的钱袋能用 {storable} 枚换 {storable * 2} 分。',
                                          f'If you have gold left at the end, this purse can turn {storable} of it into {storable * 2} points.'))
            elif gold_gain or keys_gain:
                gains_zh = '和'.join(text for amount, text in [(gold_gain, f'{gold_gain} 枚金币'), (keys_gain, f'{keys_gain} 把钥匙')] if amount > 0)
                gains_en = ' and '.join(text for amount, text in [(gold_gain, f'{gold_gain} gold'), (keys_gain, f'{keys_gain} {"key" if keys_gain == 1 else "keys"}')] if amount > 0)
                reasons.append(_hint_text(f'它的能力能给你 {gains_zh}。', f'Its ability gives you {gains_en}.'))
        pattern = _hint_pattern(_hint_score(state, player_id), score, card, action)
        if pattern:
            reasons.append(pattern)
        if not reasons:
            reasons.append(_hint_text(f'目前不会多得角色分，招募后你还剩 {next_player["gold"]} 枚金币。',
                                      f'It adds no character points for now and leaves you with {next_player["gold"]} gold.'))
    return {"title": title, "placement": _hint_placement(player["board"], action), "reasons": reasons,
            "action": {"type": "move_messenger"} if moving else action}


def _hint_choice(before: Dict, after: Dict, player_id: str, effect: Dict, choice: int) -> Dict:
    player = before["players"][player_id]
    next_player = after["players"][player_id]
    if effect["type"] == "GainGold":
        gain = next_player["gold"] - player["gold"]
        title = _hint_text('选拿金币(💰)。', 'Choose gold (💰).')
        reason = _hint_text(f'按邻座现在的盾徽，你能拿 {gain} 枚金币。', f'Your neighbors’ current shields give you {gain} gold.') if gain else _hint_text(
            '邻座现在没有你要数的盾徽，这项拿不到金币。', 'Neither neighbor has the shield you need, so this gives no gold.')
    elif effect["type"] == "GainKeys":
        gain = next_player["keys"] - player["keys"]
        title = _hint_text(f'拿 {gain} 把钥匙(🔑)。', f'Take {gain} keys (🔑).')
        reason = _hint_text('以后可以买牌前花掉，也可留下每把换 1 分。', 'Spend them before a later recruit or keep them for 1 point each.') if len(player["board"]) < 9 else _hint_text(
            f'已经没有招募机会，这 {gain} 把钥匙直接计 {gain} 分。', f'With no recruits left, these {gain} keys are worth {gain} points.')
    else:
        gain = sum(entry["purse"] for entry in next_player["board"]) - sum(entry["purse"] for entry in player["board"])
        title = _hint_text('选给钱袋(👛)加金币。', 'Choose to add gold to purses (👛).')
        reason = _hint_text(f'按现在的空位能放进 {gain} 枚，钱袋本身就多值 {gain * 2} 分。', f'Your purses have room for {gain} gold from this ability, worth {gain * 2} purse points.') if gain else _hint_text(
            '没有能放金币的钱袋，这项没有收益。', 'None of your purses can hold more gold, so this gives nothing.')
    reasons = [reason]
    if len(next_player["board"]) == 9:
        reasons.append(_hint_final_reason(_hint_score(after, player_id)))
    return {"title": title, "action": {"type": "choose_effect", "choice": choice}, "reasons": reasons}


def _build_hint(state: Dict, player_id: str) -> Dict:
    result = {"kind": "hint", "step": state["step"], "stage": state["stage"], "summary": None, "items": [], "notes": []}
    player = state["players"].get(player_id)
    names = {meta["player_id"]: meta["name"] for meta in state["player_meta"]}
    if not player:
        result["summary"] = _hint_text('你正在观战，可以查看市场和玩家的阵列。', 'You are spectating. You can look at the markets and each player’s tableau.')
        return result
    if state["stage"] in ("round_over", "final_review", "game_over"):
        waiting = [names[member] for member in state["turn_order"] if member not in state["ready"]]
        result["summary"] = _hint_text(f'第 {state["round"]} 轮已结算，{len(state["ready"])}/{len(names)} 人已确认。',
                                       f'Round {state["round"]} is settled. {len(state["ready"])}/{len(names)} players confirmed.')
        if state["game_over"]:
            title = _hint_text('查看最终分数，再按 Play Again 开新局。', 'Review final scores, then use Play Again for a new game.')
        elif player_id in state["ready"]:
            title = _hint_text('你已确认，等待其他玩家。', 'You have confirmed. Wait for the other players.')
        else:
            title = _hint_text('查看结算后按 ' + ('Next Round。' if state["stage"] == "round_over" else 'Confirm final scores。'),
                                'Review the results, then press ' + ('Next Round.' if state["stage"] == "round_over" else 'Confirm final scores.'))
        reasons = [_hint_text('还等 ' + '、'.join(waiting) + ' 确认。', 'Waiting for ' + ', '.join(waiting) + '.')] if waiting else []
        if state["summary"]:
            score = state["summary"][player_id]["total"]
            reasons.insert(0, _hint_text(f'这局你拿了 {score}⭐。', f'You scored {score}⭐ this game.'))
        result["items"].append({"title": title, "reasons": reasons})
        return result
    if CastleComboGame.active_player(state) != player_id:
        actor = names[CastleComboGame.active_player(state)]
        result["summary"] = _hint_text(f'现在轮到 {actor}，你还不能招募或花钥匙。', f'It is {actor}\'s turn. You cannot recruit or spend a key yet.')
        result["items"].append({"title": _hint_text('先看看市场和自己的阵列。', 'Look over the markets and your tableau.'),
                                "reasons": [_hint_text('信使和市场牌都可能变，等轮到你再决定要不要花钥匙。',
                                                       'The messenger and market cards can change, so decide whether to spend a key when your turn comes.')]})
        return result
    public = {"players": copy.deepcopy(state["players"]), "turn_order": list(state["turn_order"]),
              "messenger": state["messenger"], "markets": copy.deepcopy(state["markets"])}
    for member in public["players"].values():
        for entry in member["board"]:
            if entry["face_down"]:
                entry["id"] = 1
    ranked = []
    if state["stage"] == "recruit":
        legal = CastleComboGame.get_legal_actions(state, player_id)
        market = _hint_market(state["messenger"])
        keys_label = 'key' if player["keys"] == 1 else 'keys'
        result["summary"] = _hint_text(f'现在可在{market["zh"]}招募。你有 {player["gold"]} 枚金币和 {player["keys"]} 把钥匙。',
                                       f'You can recruit in {market["en"]}. You have {player["gold"]} gold and {player["keys"]} {keys_label}.')
        places = [state["messenger"]]
        if "move_messenger" in legal:
            places.append("castle" if places[0] == "village" else "village")
        for place in places:
            source = {**public, "players": copy.deepcopy(public["players"])}
            moving = place != state["messenger"]
            if moving:
                source["players"][player_id]["keys"] -= 1
            best = {}
            for value, action, after in _purchase_candidates(source, player_id, place):
                if moving and action["face_down"]:
                    continue
                key = "down" if action["face_down"] else action["card"]
                value = _hint_value(after, player_id, value)
                if key not in best or value > best[key][0]:
                    best[key] = (value, action, after, place)
            ranked.extend(best.values())
        ranked.sort(key=lambda candidate: candidate[0], reverse=True)
        result["items"] = [_hint_recruit(public, after, player_id, action, place)
                           for unused_value, action, after, place in ranked[:3]]
        if not any(item["action"].get("face_down") for item in result["items"]):
            result["notes"].append(_hint_text('想省钱也可以背面放一张当前市场的牌，拿 6💰 和 2🔑。',
                                              'If you need resources, you can also take a card from the current market face down for 6 gold and 2 keys.'))
        if "refresh" in legal:
            result["items"].append({"title": _hint_text('如果前面的牌都不想要，再花 1🔑刷新当前市场。', 'If none of these cards work for you, spend 1 key to refresh this market.'),
                                     "action": {"type": "refresh"}, "reasons": [_hint_text(
                                         '三张牌会全部换掉，但新牌不保证更合适。',
                                         'All three cards are replaced, but the new cards might not be any better.')]})
        elif state["key_used"]:
            result["notes"].append(_hint_text('本回合已使用钥匙，不能再移动信使或刷新。', 'You already used a key this turn and cannot move the messenger or refresh again.'))
        elif not player["keys"]:
            result["notes"].append(_hint_text('没有钥匙，当前不能移动信使或刷新。', 'With no keys, you cannot move the messenger or refresh.'))
        if state["closed"] and "refresh" in legal:
            result["notes"].append(_hint_text('一个市场已经关闭，信使不能移动。', 'One market has closed, so the messenger cannot move.'))
        if len(player["board"]) < 8:
            result["notes"].append(_hint_text('角色分按现在的牌估算，之后再放牌可能会变。', 'Character points are estimated from the current cards and can change as you build.'))
    elif state["stage"] == "choose_effect":
        result["summary"] = _hint_text('先从这两个能力里选一个，回合才能继续。', 'Choose one of these two abilities to continue your turn.')
        for choice in (0, 1):
            effect = state["pending"]["effect"][f"effect{choice + 1}"]
            after = {**public, "players": copy.deepcopy(public["players"])}
            _preview_effect(after, player_id, effect)
            value = _hint_value(after, player_id, _future_value(after, player_id))
            ranked.append((value, _hint_choice(public, after, player_id, effect, choice)))
    elif state["stage"] == "discard":
        effect = state["pending"]["effect"]
        market = _hint_market(effect["river"])
        result["summary"] = _hint_text(f'先从{market["zh"]}弃一张牌。收益看原价，不看折后的价格。',
                                       f'Discard a card from {market["en"]}. Its printed cost matters, not its discounted price.')
        highest = max(CARDS[card_id]["cost"] for card_id in state["pending"]["cards"])
        for card_id in state["pending"]["cards"]:
            card = CARDS[card_id]
            token = '💰' if effect["token"] == "gold" else '🔑'
            difference = highest - card["cost"]
            reason = _hint_text(f'比弃掉最贵的牌少拿 {difference}{token}。', f'This gives {difference}{token} less than the highest-priced card.') if difference else _hint_text(
                '这张牌的原价最高，能换到最多资源。', 'This card has the highest printed price, so it gives the most resources.')
            ranked.append((card["cost"], {"title": _hint_text(f'弃掉「{card["name_zh"]}」，拿 {card["cost"]}{token}。', f'Discard {card["name"]} for {card["cost"]}{token}.'),
                                          "action": {"type": "discard", "card": card_id},
                                          "reasons": [reason]}))
    elif state["stage"] == "fill_purses":
        count = state["pending"]["count"]
        result["summary"] = _hint_text(f'先选 {count} 个钱袋(👛)，再按 Fill purses。', f'Pick {count} purses (👛), then press Fill purses.')
        eligible = [entry for entry in _eligible_purses(public["players"][player_id]) if entry["id"] in state["pending"]["cards"]]
        for selected in combinations(eligible, count):
            selected_ids = [entry["id"] for entry in selected]
            gain = sum(purse_capacity(entry) - entry["purse"] for entry in selected)
            names_zh = '和'.join(CARDS[card_id]["name_zh"] for card_id in selected_ids)
            names_en = ' and '.join(CARDS[card_id]["name"] for card_id in selected_ids)
            ranked.append((gain, {"title": _hint_text(f'填满「{names_zh}」的钱袋。', f'Fill the purses on {names_en}.'),
                                  "action": {"type": "fill_purses", "cards": selected_ids},
                                  "reasons": [_hint_text(f'还能从供应装进 {gain} 枚金币，存进去的这些金币值 {gain * 2}⭐，不用花自己的钱。',
                                                         f'These purses can hold {gain} more gold, worth {gain * 2}⭐ without spending any of your own gold.')]}))
    if ranked and state["stage"] != "recruit":
        ranked.sort(key=lambda candidate: candidate[0], reverse=True)
        result["items"] = [candidate[1] for candidate in ranked[:3]]
    return result


class CastleComboGame:
    game_id = "castle_combo"
    SERVER_HOOKS = GameServerHooks(
        bot_action_visibility="type",
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 2
    max_players = 5

    @staticmethod
    def preview_action(state: Dict, player_id: str, action: Dict) -> Optional[Dict]:
        if set(action) != {"type", "step"} or action.get("type") != "hint" or type(action.get("step")) is not int:
            return None
        if action["step"] != state["step"]:
            return {"kind": "hint", "step": state["step"], "stage": state["stage"], "stale": True}
        return _build_hint(state, player_id)

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        config = {} if config is None else config
        if not Draft7Validator(CONFIG_SCHEMA).is_valid(config) or not 2 <= len(players) <= 5:
            raise ValueError("Castle Combo needs 2–5 players and a valid configuration")
        if "seed" in config and type(config["seed"]) is not int:
            raise ValueError("The seed must be an integer")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Players must be distinct")
        generator = random.Random(config.get("seed"))
        order = [player["player_id"] for player in sorted(players, key=lambda player: player.get("seat", 0))]
        first = generator.randrange(len(order))
        order = order[first:] + order[:first]
        state = {"game_id": "castle_combo", "config": copy.deepcopy(config), "player_meta": copy.deepcopy(players),
                 "turn_order": order, "players": {player_id: {"gold": 15, "keys": 2, "board": []} for player_id in order},
                 "decks": {place: [card_id for card_id, card in CARDS.items() if card["place"] == place] for place in PLACES},
                 "markets": {place: [] for place in PLACES}, "discards": {place: [] for place in PLACES},
                 "removed": {place: [] for place in PLACES}, "closed": [], "shuffle_seed": generator.getrandbits(63),
                 "messenger": "village", "round": 1, "index": 0, "step": 0, "stage": "recruit", "key_used": False,
                 "pending": None, "effects": [], "ready": [], "history": [], "round_moves": [], "summary": None,
                 "winners": [], "game_over": False}
        for deck in state["decks"].values():
            _shuffle(state, deck)
        _refill(state)
        return state

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        return state["turn_order"][state["index"]] if state["stage"] in ("recruit", "choose_effect", "discard", "fill_purses") else None

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"]:
            return []
        if state["stage"] in ("round_over", "final_review"):
            return [] if player_id in state["ready"] else ["next_round" if state["stage"] == "round_over" else "confirm_end"]
        if player_id != CastleComboGame.active_player(state):
            return []
        if state["stage"] != "recruit":
            return [state["stage"]]
        legal = ["recruit"]
        if state["players"][player_id]["keys"] and not state["key_used"]:
            legal.append("refresh")
            if len(state["closed"]) == 0:
                legal.append("move_messenger")
        return legal

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not Draft7Validator(ACTION_SCHEMA).is_valid(action):
            return [], "Invalid action"
        if any(field in action and type(action[field]) is not int for field in ("step", "card", "x", "y", "choice")):
            return [], "Action numbers must be integers"
        if "cards" in action and any(type(card_id) is not int for card_id in action["cards"]):
            return [], "Card identifiers must be integers"
        kind = action["type"]
        if action["step"] != state["step"] or kind not in CastleComboGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        fields = {"type", "step"} | {"recruit": {"card", "x", "y", "face_down"}, "discard": {"card"},
                                       "choose_effect": {"choice"}, "fill_purses": {"cards"}}.get(kind, set())
        if set(action) != fields:
            return [], "Invalid action fields"
        player = state["players"][player_id]
        if kind == "recruit":
            place = state["messenger"]
            if action["card"] not in state["markets"][place]:
                return [], "Recruit from the Messenger's location"
            if {"x": action["x"], "y": action["y"]} not in legal_placements(player["board"]):
                return [], "Place next to a card without exceeding 3 × 3"
            price = max(0, CARDS[action["card"]]["cost"] - discounts(player)[place])
            if not action["face_down"] and price > player["gold"]:
                return [], "Not enough gold"
            state["markets"][place].remove(action["card"])
            player["board"].append({"id": action["card"], "x": action["x"], "y": action["y"], "face_down": action["face_down"], "purse": 0})
            if action["face_down"]:
                player["gold"] += 6
                player["keys"] += 2
                _finish_turn(state)
            else:
                player["gold"] -= price
                state["effects"] = copy.deepcopy(CARDS[action["card"]]["effects"])
                _resolve_effects(state)
        elif kind in ("move_messenger", "refresh"):
            player["keys"] -= 1
            state["key_used"] = True
            if kind == "move_messenger":
                state["messenger"] = "castle" if state["messenger"] == "village" else "village"
            else:
                place = state["messenger"]
                state["discards"][place].extend(state["markets"][place])
                state["markets"][place] = []
                _refill(state)
        elif kind == "choose_effect":
            effect = state["pending"]["effect"][f'effect{action["choice"] + 1}']
            state["effects"].insert(0, effect)
            state["pending"] = None
            _resolve_effects(state)
        elif kind == "discard":
            if action["card"] not in state["pending"]["cards"]:
                return [], "Choose a highlighted market card"
            effect = state["pending"]["effect"]
            state["markets"][effect["river"]].remove(action["card"])
            state["discards"][effect["river"]].append(action["card"])
            player[effect["token"]] += CARDS[action["card"]]["cost"]
            state["pending"] = None
            _resolve_effects(state)
        elif kind == "fill_purses":
            if len(action["cards"]) != state["pending"]["count"] or any(card_id not in state["pending"]["cards"] for card_id in action["cards"]):
                return [], "Choose the required number of eligible purses"
            for entry in player["board"]:
                if entry["id"] in action["cards"]:
                    entry["purse"] = purse_capacity(entry)
            state["pending"] = None
            _resolve_effects(state)
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                if kind == "confirm_end":
                    state.update(stage="game_over", game_over=True)
                else:
                    state.update(stage="recruit", index=0, round=state["round"] + 1, ready=[], round_moves=[])
        if kind not in ("next_round", "confirm_end") or state["stage"] not in ("round_over", "final_review"):
            state["step"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        view = {key: copy.deepcopy(state[key]) for key in ("game_id", "stage", "round", "step", "messenger", "closed", "key_used",
                                                           "ready", "history", "round_moves", "summary", "winners", "game_over", "turn_order")}
        view.update(you=viewer_id, active_player=CastleComboGame.active_player(state),
                    legal_actions=CastleComboGame.get_legal_actions(state, viewer_id), shields=copy.deepcopy(SHIELDS), players=[])
        for meta in state["player_meta"]:
            player_id = meta["player_id"]
            player = state["players"][player_id]
            board = [{**{key: entry[key] for key in ("x", "y", "face_down", "purse")},
                      "id": None if entry["face_down"] else entry["id"],
                      "card": None if entry["face_down"] else public_card(entry["id"])} for entry in player["board"]]
            view["players"].append({**meta, "gold": player["gold"], "keys": player["keys"], "board": board,
                                    "discounts": discounts(player), "score": score_player(state, player_id), "ready": player_id in state["ready"]})
        reduction = discounts(state["players"][viewer_id]) if viewer_id in state["players"] else dict.fromkeys(PLACES, 0)
        view["markets"] = {place: [{**public_card(card_id), "price": max(0, CARDS[card_id]["cost"] - reduction[place])}
                                    for card_id in state["markets"][place]] for place in PLACES}
        view["discards"] = {place: [public_card(card_id) for card_id in state["discards"][place]] for place in PLACES}
        view["deck_counts"] = {place: len(state["decks"][place]) for place in PLACES}
        view["placements"] = legal_placements(state["players"][viewer_id]["board"]) if "recruit" in view["legal_actions"] else []
        view["pending"] = copy.deepcopy(state["pending"])
        if state["pending"]:
            effect = state["pending"]["effect"]
            view["pending"].update(text=describe_effect(effect), text_zh=describe_effect(effect, True))
            if effect["type"] == "ChooseBetween":
                view["pending"]["choices"] = [{"text": describe_effect(effect[f"effect{choice}"]), "text_zh": describe_effect(effect[f"effect{choice}"], True)} for choice in (1, 2)]
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = CastleComboGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        kind = legal[0]
        action = {"type": kind, "step": state["step"]}
        if kind == "recruit":
            place = state["messenger"]
            value, purchase = _best_purchase(state, bot_id, place)
            if "move_messenger" in legal:
                other = "castle" if place == "village" else "village"
                other_value, unused_purchase = _best_purchase(state, bot_id, other)
                if other_value > value + 1.25:
                    return {"type": "move_messenger", "step": state["step"]}
            if "refresh" in legal and state["round"] < 8 and purchase.get("face_down") and state["players"][bot_id]["gold"] > 5:
                return {"type": "refresh", "step": state["step"]}
            action.update(purchase)
        elif kind == "choose_effect":
            values = []
            for choice in (0, 1):
                trial = {**state, "players": copy.deepcopy(state["players"])}
                _preview_effect(trial, bot_id, state["pending"]["effect"][f"effect{choice + 1}"])
                values.append(_future_value(trial, bot_id))
            action["choice"] = 0 if values[0] >= values[1] else 1
        elif kind == "discard":
            action["card"] = max(state["pending"]["cards"], key=lambda card_id: (CARDS[card_id]["cost"], card_id))
        elif kind == "fill_purses":
            eligible = [entry for entry in state["players"][bot_id]["board"] if entry["id"] in state["pending"]["cards"]]
            eligible.sort(key=lambda entry: (purse_capacity(entry) - entry["purse"], entry["id"]), reverse=True)
            action["cards"] = [entry["id"] for entry in eligible[:state["pending"]["count"]]]
        return action

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
