"""Static data for The Isle of Cats (2019, standard game).

Everything in this module is fixed game data: the 22x9 ship board with its seven
rooms, 19 rats and five treasure maps, every polyomino shape, and the 150
discovery cards.  Rules live in :mod:`game.isle_of_cats`.

Sources: the official English rulebook (via ultraboardgames.com), the official
Chinese rulebook translation, the Board Game Arena help page, and the official
card clarifications page on thecityofkings.com.  Where a physical component
could not be transcribed from a photograph the value is marked as
reconstructed; see designs/task221.md for the full list.
"""
from typing import Dict, List, Tuple

BOARD_COLS = 22
BOARD_ROWS = 9

# Inclusive column range of the hull for every row (142 squares in total).
ROW_RANGES: Dict[int, Tuple[int, int]] = {
    0: (7, 14),
    1: (4, 16),
    2: (1, 18),
    3: (0, 20),
    4: (0, 21),
    5: (0, 20),
    6: (1, 18),
    7: (4, 16),
    8: (7, 14),
}

COLOURS = ["blue", "green", "orange", "red", "purple"]
COLOUR_INFO = {
    "blue": {"name": "Blue", "name_zh": "蓝色", "icon": "🐈", "css": "#3f7fd0"},
    "green": {"name": "Green", "name_zh": "绿色", "icon": "🐈", "css": "#3fa35c"},
    "orange": {"name": "Orange", "name_zh": "橙色", "icon": "🐈", "css": "#e08a2f"},
    "red": {"name": "Red", "name_zh": "红色", "icon": "🐈", "css": "#d2504a"},
    "purple": {"name": "Purple", "name_zh": "紫色", "icon": "🐈", "css": "#9a5fd0"},
}


def _span(row: int, first: int, last: int) -> List[Tuple[int, int]]:
    return [(col, row) for col in range(first, last + 1)]


ROOM_CELLS: Dict[str, List[Tuple[int, int]]] = {
    "captain_stern": _span(2, 1, 3) + _span(3, 0, 3) + _span(4, 0, 3) + _span(5, 0, 3) + _span(6, 1, 3),
    "bedroom_port": _span(0, 7, 10) + _span(1, 4, 10),
    "dining": _span(3, 5, 10) + _span(4, 5, 10) + _span(5, 5, 10),
    "bedroom_starboard": _span(7, 4, 10) + _span(8, 7, 10),
    "deck": (
        _span(0, 11, 14) + _span(1, 11, 15) + _span(2, 4, 15)
        + _span(3, 4, 4) + _span(3, 11, 15)
        + _span(4, 4, 4) + _span(4, 11, 15)
        + _span(5, 4, 4) + _span(5, 11, 15)
        + _span(6, 4, 15) + _span(7, 11, 15) + _span(8, 11, 14)
    ),
    "storage": (
        _span(1, 16, 16) + _span(2, 16, 18) + _span(3, 16, 19)
        + _span(4, 16, 19) + _span(5, 16, 19) + _span(6, 16, 18) + _span(7, 16, 16)
    ),
    "captain_bow": _span(3, 20, 20) + _span(4, 20, 21) + _span(5, 20, 20),
}

ROOMS: Dict[str, Dict[str, str]] = {
    "captain_stern": {
        "name": "Captain's Room", "name_zh": "船长室", "icon": "🦜",
        "location": "Stern", "location_zh": "船尾", "css": "#f2e39a",
    },
    "bedroom_port": {
        "name": "Bedroom", "name_zh": "卧室", "icon": "🌙",
        "location": "Port", "location_zh": "左舷", "css": "#c9dff4",
    },
    "dining": {
        "name": "Dining Room", "name_zh": "餐厅", "icon": "🍎",
        "location": "Amidships", "location_zh": "船中", "css": "#efe7d2",
    },
    "bedroom_starboard": {
        "name": "Bedroom", "name_zh": "卧室", "icon": "🌙",
        "location": "Starboard", "location_zh": "右舷", "css": "#cfe8c8",
    },
    "deck": {
        "name": "Deck", "name_zh": "甲板", "icon": "",
        "location": "Amidships", "location_zh": "船中", "css": "#f5cfc6",
    },
    "storage": {
        "name": "Storage Room", "name_zh": "储藏室", "icon": "🌾",
        "location": "Fore", "location_zh": "船首", "css": "#f7dcb4",
    },
    "captain_bow": {
        "name": "Captain's Room", "name_zh": "船长室", "icon": "🦜",
        "location": "Bow", "location_zh": "船头", "css": "#ecc9ea",
    },
}

ROOM_ORDER = ["captain_stern", "bedroom_port", "dining", "bedroom_starboard", "deck", "storage", "captain_bow"]

# 19 rats printed on the boat (col, row).
RATS: List[Tuple[int, int]] = [
    (11, 0), (12, 0), (13, 0), (14, 0), (4, 1), (17, 2), (18, 2), (7, 3), (8, 3), (19, 3),
    (0, 5), (1, 5), (1, 6), (15, 6), (14, 7), (15, 7), (10, 8), (13, 8), (14, 8),
]

# Five coloured treasure maps printed on the boat.
MAPS: Dict[Tuple[int, int], str] = {
    (7, 0): "green",
    (14, 1): "blue",
    (1, 3): "red",
    (9, 7): "purple",
    (19, 5): "orange",
}

# ---------------------------------------------------------------------------
# Polyomino shapes
# ---------------------------------------------------------------------------

CAT_SHAPES: Dict[str, List[Tuple[int, int]]] = {
    "L4": [(1, 0), (1, 1), (0, 2), (1, 2)],
    "O4": [(0, 0), (1, 0), (0, 1), (1, 1)],
    "T5": [(2, 0), (0, 1), (1, 1), (2, 1), (2, 2)],
    "stair5": [(1, 0), (2, 0), (0, 1), (1, 1), (0, 2)],
    "plus5": [(1, 0), (0, 1), (1, 1), (2, 1), (1, 2)],
    "Y5": [(0, 0), (1, 0), (2, 0), (3, 0), (2, 1)],
    "I5": [(0, 0), (1, 0), (2, 0), (3, 0), (4, 0)],
    "P5": [(0, 0), (1, 0), (0, 1), (1, 1), (0, 2)],
    "F5": [(1, 0), (2, 0), (0, 1), (1, 1), (1, 2)],
    "S6": [(0, 0), (0, 1), (1, 1), (0, 2), (1, 2), (1, 3)],
    "longplus6": [(1, 0), (1, 1), (0, 2), (1, 2), (2, 2), (1, 3)],
    "T6": [(2, 0), (2, 1), (0, 2), (1, 2), (2, 2), (3, 2)],
    "U6": [(0, 0), (1, 0), (2, 0), (3, 0), (0, 1), (3, 1)],
    "L6": [(0, 0), (1, 0), (2, 0), (3, 0), (3, 1), (3, 2)],
    "stair6": [(0, 0), (0, 1), (1, 1), (2, 1), (1, 2), (2, 2)],
    "zig6": [(1, 0), (2, 0), (2, 1), (0, 2), (1, 2), (0, 3)],
    "Z6": [(0, 0), (1, 0), (1, 1), (2, 1), (2, 2), (3, 2)],
}

OSHAX_SHAPES: Dict[str, List[Tuple[int, int]]] = {
    "oshax1": [(2, 0), (3, 0), (1, 1), (2, 1), (0, 2), (1, 2)],
    "oshax2": [(2, 0), (2, 1), (0, 2), (1, 2), (2, 2), (2, 3)],
    "oshax3": [(1, 0), (0, 1), (1, 1), (1, 2), (2, 2), (1, 3)],
    "oshax4": [(1, 0), (2, 0), (0, 1), (1, 1), (0, 2), (0, 3)],
    "oshax5": [(2, 0), (1, 1), (2, 1), (3, 1), (0, 2), (1, 2)],
    "oshax6": [(1, 0), (0, 1), (1, 1), (2, 1), (3, 1), (3, 2)],
}

RARE_SHAPES: Dict[str, List[Tuple[int, int]]] = {
    "rare_I": [(0, 0), (1, 0), (2, 0), (3, 0)],
    "rare_O": [(0, 0), (1, 0), (0, 1), (1, 1)],
    "rare_T": [(0, 0), (1, 0), (2, 0), (1, 1)],
    "rare_L": [(0, 0), (0, 1), (0, 2), (1, 2)],
    "rare_S": [(1, 0), (2, 0), (0, 1), (1, 1)],
}

COMMON_SHAPES: Dict[str, List[Tuple[int, int]]] = {
    "common_1": [(0, 0)],
    "common_2": [(0, 0), (1, 0)],
    "common_3": [(0, 0), (1, 0), (2, 0)],
    "common_L": [(0, 0), (0, 1), (1, 1)],
}

# Common treasure tiles available per shape for each player count.
COMMON_TREASURE_STOCK = {2: 5, 3: 8, 4: 11}

# Number of cat tiles per colour and of rare treasures in the bag.
CATS_PER_COLOUR = 17
RARE_TREASURE_COUNT = 25
RARE_COPIES_PER_SHAPE = 5

FAMILY_SCORES = {3: 8, 4: 11, 5: 15, 6: 20, 7: 25, 8: 30, 9: 35, 10: 40}
RARE_TREASURE_POINTS = 3
RAT_PENALTY = 1
ROOM_PENALTY = 5
DAYS = 5
FISH_PER_DAY = 20
LEFT_FIELD_COST = 3
RIGHT_FIELD_COST = 5


# ---------------------------------------------------------------------------
# Discovery cards (150)
# ---------------------------------------------------------------------------

def _card(cid: int, kind: str, cost: int, name: str, name_zh: str, en: str, zh: str, **extra) -> Dict:
    card = {
        "id": cid,
        "kind": kind,
        "cost": cost,
        "name": name,
        "name_zh": name_zh,
        "text": {"en": en, "zh": zh},
    }
    card.update(extra)
    return card


CARDS: Dict[int, Dict] = {}

# --- 001-006 Oshax cards -----------------------------------------------------
_OSHAX_NAMES = {4: "SINGING OSHAX", 5: "MYSTIC OSHAX", 6: "NIGHT'S OSHAX"}
for _cid in range(1, 7):
    _name = _OSHAX_NAMES.get(_cid, "OSHAX %03d" % _cid)
    CARDS[_cid] = _card(
        _cid, "oshax", 5, _name, _name,
        "Take any Oshax.", "获得任意 1 只奥沙克斯。",
        effect="take_oshax",
    )

# --- 007-066 Rescue cards -----------------------------------------------------
# (cost, basket type, basket count, speed).  Reconstructed distribution: the
# cards photographed for this implementation are pinned to their real numbers
# and values, the remaining slots follow the observed cost/basket/speed pattern.
_RESCUE_PLAN = (
    [(0, "broken", 1, 0)] * 4
    + [(1, "broken", 1, 1)] * 10
    + [(2, "broken", 1, 1)] * 4
    + [(1, "broken", 2, 1)] * 2
    + [(2, "regular", 1, 1)] * 12
    + [(2, "regular", 1, 3)] * 5
    + [(3, "regular", 1, 1)] * 5
    + [(3, "regular", 1, 3)] * 10
    + [(3, "regular", 2, 1)] * 2
    + [(0, None, 0, 1)] * 1
    + [(0, None, 0, 2)] * 1
    + [(1, None, 0, 2)] * 1
    + [(1, None, 0, 3)] * 2
    + [(1, None, 0, 4)] * 1
)

_RESCUE_KNOWN = {
    7: ("CRABPOT CARRY", (0, "broken", 1, 0)),
    24: ("VERY OLD FAITHFUL", (1, "broken", 1, 1)),
    26: ("CRANE-WITH-THE-SHIP", (2, "broken", 1, 1)),
    32: ("ELF-WEAVE", (1, "broken", 1, 1)),
    42: ("OLD VAORAN", (2, "regular", 1, 3)),
    45: ("ZIMPER'S CLASP", (2, "regular", 1, 1)),
    50: ("EEL TRADE CO 'MAUVE'", (2, "regular", 1, 1)),
    55: ("STERNCASTLE DELUXE", (3, "regular", 1, 3)),
    56: ("OLD FAITHFUL", (3, "regular", 1, 3)),
}
_RESCUE_NAMED = [
    ("THE GOURD", (2, "regular", 1, 1)),
    ("MENASHI REGULAR", (2, "regular", 1, 1)),
    ("TWARK WEAVE", (3, "regular", 1, 3)),
    ("INVINCIBLE 4TH GEN", (1, None, 0, 4)),
]


def _build_rescue_cards() -> None:
    plan = list(_RESCUE_PLAN)
    slots: Dict[int, tuple] = {}
    for cid, (_name, entry) in _RESCUE_KNOWN.items():
        plan.remove(entry)
        slots[cid] = entry
    free_ids = [cid for cid in range(7, 67) if cid not in slots]
    for index, cid in enumerate(free_ids):
        slots[cid] = plan[index]
    names = {cid: value[0] for cid, value in _RESCUE_KNOWN.items()}
    for name, entry in _RESCUE_NAMED:
        for cid in free_ids:
            if slots[cid] == entry and cid not in names:
                names[cid] = name
                break
    for cid in range(7, 67):
        cost, basket, count, speed = slots[cid]
        name = names.get(cid, "RESCUE %03d" % cid)
        baskets = [] if basket is None else [{"type": basket, "count": count}]
        parts_en, parts_zh = [], []
        if basket == "regular":
            parts_en.append("%d regular basket%s" % (count, "s" if count > 1 else ""))
            parts_zh.append("%d 个普通篮子" % count)
        elif basket == "broken":
            parts_en.append("%d broken basket%s" % (count, "s" if count > 1 else ""))
            parts_zh.append("%d 个损坏篮子" % count)
        if speed:
            parts_en.append("speed %d" % speed)
            parts_zh.append("速度 %d" % speed)
        if not parts_en:
            parts_en.append("No basket")
            parts_zh.append("没有篮子")
        CARDS[cid] = _card(
            cid, "rescue", cost, name, name,
            " · ".join(parts_en), " · ".join(parts_zh),
            baskets=baskets, speed=speed,
        )


_build_rescue_cards()

# --- 067-097 Anytime cards ----------------------------------------------------
_ANYTIME = [
    (67, 2, "Gain 2 fish for each Oshax on your boat.", "船上每有 1 只奥沙克斯，获得 2 条鱼。", "fish_per_oshax", {}),
    (68, 2, "Gain 2 fish for each Oshax on your boat.", "船上每有 1 只奥沙克斯，获得 2 条鱼。", "fish_per_oshax", {}),
    (69, 1, "Place your next cat or treasure anywhere on your boat.", "你的下一块猫咪或宝藏可以放在船上的任意位置。", "free_placement", {}),
    (70, 1, "Place your next cat or treasure anywhere on your boat.", "你的下一块猫咪或宝藏可以放在船上的任意位置。", "free_placement", {}),
    (71, 0, "Draw 2 cards.", "抽 2 张牌。", "draw_cards", {"count": 2}),
    (72, 0, "Draw 2 cards.", "抽 2 张牌。", "draw_cards", {"count": 2}),
    (73, 1, "Draw 3 cards.", "抽 3 张牌。", "draw_cards", {"count": 3}),
    (74, 1, "Draw 3 cards.", "抽 3 张牌。", "draw_cards", {"count": 3}),
    (75, 3, "Take 1 tile from the bag at random and immediately place it on your boat.", "从布袋中随机抽 1 块板块，并立即放到你的船上。", "bag_tile_place", {}),
    (76, 2, "Discard 1 permanent basket, gain 5 fish.", "弃掉 1 个永久篮子，获得 5 条鱼。", "sell_basket", {}),
    (77, 1, "Move up to 3 cats to different fields.", "将最多 3 只猫咪移动到另一侧区域。", "move_cats", {}),
    (78, 2, "Gain 1 fish for each lesson card in front of you.", "你面前每有 1 张课程卡，获得 1 条鱼。", "fish_per_lesson", {}),
    (79, 2, "Gain 1 fish for each lesson card in front of you.", "你面前每有 1 张课程卡，获得 1 条鱼。", "fish_per_lesson", {}),
    (80, 2, "When you next rescue 1 cat, you may rescue 2 cats instead.", "你下一次营救 1 只猫咪时，可以改为营救 2 只。", "double_rescue", {}),
    (81, 2, "When you next rescue 1 cat, you may rescue 2 cats instead.", "你下一次营救 1 只猫咪时，可以改为营救 2 只。", "double_rescue", {}),
    (82, 2, "When you next rescue 1 cat, you may rescue 2 cats instead.", "你下一次营救 1 只猫咪时，可以改为营救 2 只。", "double_rescue", {}),
    (83, 1, "Take 4 tiles from the bag at random and immediately place them in the fields.", "从布袋中随机抽 4 块板块，并立即放到岛屿区域。", "bag_fill_fields", {}),
    (84, 6, "Gain 1 permanent basket.", "获得 1 个永久篮子。", "gain_basket", {}),
    (85, 6, "Gain 1 permanent basket.", "获得 1 个永久篮子。", "gain_basket", {}),
    (86, 2, "Discard any 2 played lesson cards, gain 1 permanent basket.", "弃掉任意 2 张已打出的课程卡，获得 1 个永久篮子。", "lessons_for_basket", {}),
    (87, 2, "Discard any 2 played lesson cards, gain 1 permanent basket.", "弃掉任意 2 张已打出的课程卡，获得 1 个永久篮子。", "lessons_for_basket", {}),
    (88, 3, "Discard any 2 treasures, gain 1 permanent basket.", "弃掉任意 2 块宝藏，获得 1 个永久篮子。", "treasures_for_basket", {}),
    (89, 3, "Discard any 2 treasures, gain 1 permanent basket.", "弃掉任意 2 块宝藏，获得 1 个永久篮子。", "treasures_for_basket", {}),
    (90, 2, "Gain 1 fish for each unique coloured cat on your boat.", "船上每有 1 种颜色的猫咪，获得 1 条鱼。", "fish_per_colour", {}),
    (91, 2, "Gain 1 fish for each unique coloured cat on your boat.", "船上每有 1 种颜色的猫咪，获得 1 条鱼。", "fish_per_colour", {}),
    (92, 2, "Gain 2 fish for each rare treasure on your boat.", "船上每有 1 块稀有宝藏，获得 2 条鱼。", "fish_per_rare", {}),
    (93, 2, "Gain 2 fish for each rare treasure on your boat.", "船上每有 1 块稀有宝藏，获得 2 条鱼。", "fish_per_rare", {}),
    (94, 2, "Gain 1 fish for each common treasure on your boat.", "船上每有 1 块普通宝藏，获得 1 条鱼。", "fish_per_common", {}),
    (95, 2, "Gain 1 fish for each common treasure on your boat.", "船上每有 1 块普通宝藏，获得 1 条鱼。", "fish_per_common", {}),
    (96, 2, "Pick a colour, gain 1 fish for each cat of the chosen colour on your boat.", "指定 1 种颜色，船上每有 1 只该颜色的猫咪，获得 1 条鱼。", "fish_per_cat_colour", {}),
    (97, 2, "Pick a colour, gain 1 fish for each cat of the chosen colour on your boat.", "指定 1 种颜色，船上每有 1 只该颜色的猫咪，获得 1 条鱼。", "fish_per_cat_colour", {}),
]
for _cid, _cost, _en, _zh, _effect, _extra in _ANYTIME:
    CARDS[_cid] = _card(
        _cid, "anytime", _cost, "ANYTIME %03d" % _cid, "即时卡 %03d" % _cid,
        _en, _zh, effect=_effect, **_extra,
    )

# --- 098-112 Treasure cards ---------------------------------------------------
_TREASURE_NAMES = {101: "SMUGGLER'S HIDEOUT", 104: "RUSTED LOCK-BOX", 108: "ANCIENT COINS"}
_TREASURE_PLAN = [
    (3, "Take any rare treasure.", "获得任意 1 块稀有宝藏。", "take_rare"),
    (3, "Take any rare treasure.", "获得任意 1 块稀有宝藏。", "take_rare"),
    (3, "Take any rare treasure.", "获得任意 1 块稀有宝藏。", "take_rare"),
    (2, "Take any rare treasure or take any 2 common treasures.", "获得任意 1 块稀有宝藏，或获得任意 2 块普通宝藏。", "take_rare_or_2common"),
    (2, "Take any rare treasure or take any 2 common treasures.", "获得任意 1 块稀有宝藏，或获得任意 2 块普通宝藏。", "take_rare_or_2common"),
    (1, "Take any 2 common treasures.", "获得任意 2 块普通宝藏。", "take_2_common"),
    (2, "Take any rare treasure or take any 2 common treasures.", "获得任意 1 块稀有宝藏，或获得任意 2 块普通宝藏。", "take_rare_or_2common"),
    (2, "Take any rare treasure or take any 2 common treasures.", "获得任意 1 块稀有宝藏，或获得任意 2 块普通宝藏。", "take_rare_or_2common"),
    (1, "Take any 2 common treasures.", "获得任意 2 块普通宝藏。", "take_2_common"),
    (1, "Take any 2 common treasures.", "获得任意 2 块普通宝藏。", "take_2_common"),
    (1, "Take any 2 small treasures or pay 1 fish to take any 2 common treasures.", "获得任意 2 块小型宝藏，或支付 1 条鱼获得任意 2 块普通宝藏。", "take_2_small_or_pay_2common"),
    (1, "Take any 2 small treasures or pay 1 fish to take any 2 common treasures.", "获得任意 2 块小型宝藏，或支付 1 条鱼获得任意 2 块普通宝藏。", "take_2_small_or_pay_2common"),
    (2, "Take any 3 common treasures.", "获得任意 3 块普通宝藏。", "take_3_common"),
    (2, "Take any 3 common treasures.", "获得任意 3 块普通宝藏。", "take_3_common"),
    (0, "Take any small treasure.", "获得任意 1 块小型宝藏。", "take_small"),
]
for _index, (_cost, _en, _zh, _effect) in enumerate(_TREASURE_PLAN):
    _cid = 98 + _index
    _name = _TREASURE_NAMES.get(_cid, "TREASURE %03d" % _cid)
    CARDS[_cid] = _card(
        _cid, "treasure", _cost, _name, _name, _en, _zh, effect=_effect,
    )

# --- 113-150 Lesson cards -----------------------------------------------------
_LESSONS = [
    (113, "12 points if there are no empty spaces at the edge of your boat.", "如果船边缘没有空格，获得 12 分。", "edge_full", {"points": 12}),
    (114, "10 points if you have exactly 15 cats on your boat.", "如果船上恰好有 15 只猫咪，获得 10 分。", "exactly_cats", {"count": 15, "points": 10}),
    (115, "15 points if you have 3 or more cats of each colour on your boat.", "如果船上每种颜色都有至少 3 只猫咪，获得 15 分。", "three_each_colour", {"points": 15}),
    (116, "7 points if you have 1 or more of each colour cat touching the edge of your boat.", "如果每种颜色都有至少 1 只猫咪接触船边缘，获得 7 分。", "each_colour_on_edge", {"points": 7}),
    (117, "Pick a colour, 1 point per cat of the chosen colour touching the edge of your boat.", "指定 1 种颜色，每有 1 只该颜色猫咪接触船边缘，获得 1 分。", "colour_on_edge", {"points": 1}),
    (118, "7 points if you have exactly 3 permanent baskets.", "如果你恰好有 3 个永久篮子，获得 7 分。", "exactly_baskets", {"count": 3, "points": 7}),
    (119, "7 points if you are first in turn order at the end of the game.", "如果终局时你位于顺位最前，获得 7 分。", "first_in_order", {"points": 7}),
    (120, "1 point per lonely cat on your boat.", "船上每有 1 只单独的猫咪，获得 1 分。", "lonely_cats", {"points": 1}),
    (121, "10 points if you have the largest family of cats.", "如果你拥有最大的猫咪家族，获得 10 分。", "largest_family", {"points": 10}),
    (122, "2 points per rare treasure on your boat.", "船上每有 1 块稀有宝藏，获得 2 分。", "per_rare", {"points": 2}),
    (123, "1 point per common treasure on your boat.", "船上每有 1 块普通宝藏，获得 1 分。", "per_common", {"points": 1}),
    (124, "10 points if you have no visible rats on your boat.", "如果船上没有可见的老鼠，获得 10 分。", "no_rats", {"points": 10}),
    (125, "2 points per visible rat on your boat.", "船上每有 1 只可见的老鼠，获得 2 分。", "per_rat", {"points": 2}),
    (126, "1 point per lesson card in front of you.", "你面前每有 1 张课程卡，获得 1 分。", "per_lesson", {"points": 1}),
    (127, "9 points if you have exactly 5 blue cats on your boat.", "如果船上恰好有 5 只蓝色猫咪，获得 9 分。", "exactly_colour", {"colour": "blue", "count": 5, "points": 9}),
    (128, "9 points if you have exactly 5 green cats on your boat.", "如果船上恰好有 5 只绿色猫咪，获得 9 分。", "exactly_colour", {"colour": "green", "count": 5, "points": 9}),
    (129, "9 points if you have exactly 5 red cats on your boat.", "如果船上恰好有 5 只红色猫咪，获得 9 分。", "exactly_colour", {"colour": "red", "count": 5, "points": 9}),
    (130, "9 points if you have exactly 5 orange cats on your boat.", "如果船上恰好有 5 只橙色猫咪，获得 9 分。", "exactly_colour", {"colour": "orange", "count": 5, "points": 9}),
    (131, "9 points if you have exactly 5 purple cats on your boat.", "如果船上恰好有 5 只紫色猫咪，获得 9 分。", "exactly_colour", {"colour": "purple", "count": 5, "points": 9}),
    (132, "10 points if you have exactly 5 visible rats on your boat.", "如果船上恰好有 5 只可见的老鼠，获得 10 分。", "exactly_rats", {"count": 5, "points": 10}),
    (133, "7 points if you have exactly 6 lesson cards.", "如果你恰好有 6 张课程卡，获得 7 分。", "exactly_lessons", {"count": 6, "points": 7}),
    (134, "9 points if you have exactly 5 treasures on your boat.", "如果船上恰好有 5 块宝藏，获得 9 分。", "exactly_treasures", {"count": 5, "points": 9}),
    (135, "1 point per 2 cats touching the edge of your boat.", "每有 2 只接触船边缘的猫咪，获得 1 分。", "per_two_edge_cats", {"points": 1}),
    (136, "12 points if both captain's rooms are full.", "如果两个船长室都被填满，获得 12 分。", "both_captains_full", {"points": 12}),
    (137, "18 points if both bedrooms are empty.", "如果两个卧室都是空的，获得 18 分。", "both_bedrooms_empty", {"points": 18}),
    (138, "4 points per family of 4 or more cats on your boat.", "船上每有 1 个 4 只以上的猫咪家族，获得 4 分。", "per_family_4plus", {"points": 4}),
    (139, "3 points per Oshax cat on your boat.", "船上每有 1 只奥沙克斯，获得 3 分。", "per_oshax", {"points": 3}),
    (140, "15 points if the dining room is empty.", "如果餐厅是空的，获得 15 分。", "dining_empty", {"points": 15}),
    (141, "Score your third largest family twice.", "将你第三大的猫咪家族再计分一次。", "third_family_twice", {}),
    (142, "7 points if you have at least 5 fish.", "如果你至少有 5 条鱼，获得 7 分。", "at_least_fish", {"count": 5, "points": 7}),
]
for _cid, _en, _zh, _effect, _extra in _LESSONS:
    CARDS[_cid] = _card(
        _cid, "lesson", 2, "LESSON %03d" % _cid, "课程卡 %03d" % _cid,
        _en, _zh, effect=_effect, **_extra,
    )

_PUBLIC_LESSONS = [
    (143, "Pick a colour, all players get 2 points per cat of the chosen colour touching the edge of their boat.", "指定 1 种颜色，所有玩家每有 1 只该颜色猫咪接触船边缘，获得 2 分。", "pub_colour_on_edge", {"points": 2}),
    (144, "Pick a colour, all players get 1 point per cat of the chosen colour on their boat.", "指定 1 种颜色，所有玩家船上每有 1 只该颜色猫咪，获得 1 分。", "pub_colour_cats", {"points": 1}),
    (145, "Pick a colour, all players get 5 points if they have 3 or more cats of the chosen colour on their boat.", "指定 1 种颜色，所有玩家船上该颜色猫咪达到 3 只或以上，获得 5 分。", "pub_colour_3plus", {"points": 5}),
    (146, "Pick a colour, all players get 3 points per lonely cat of the chosen colour on their boat.", "指定 1 种颜色，所有玩家船上每有 1 只该颜色的单独猫咪，获得 3 分。", "pub_colour_lonely", {"points": 3}),
    (147, "All players get 2 points per lesson card in front of them.", "所有玩家面前每有 1 张课程卡，获得 2 分。", "pub_per_lesson", {"points": 2}),
    (148, "All players get 2 points per common treasure on their boat.", "所有玩家船上每有 1 块普通宝藏，获得 2 分。", "pub_per_common", {"points": 2}),
    (149, "Pick a colour, all players get 1 point per treasure touching the chosen colour cat on their boat.", "指定 1 种颜色，所有玩家每有 1 块与该颜色猫咪相邻的宝藏，获得 1 分。", "pub_colour_treasure", {"points": 1}),
    (150, "All players get 5 points per treasure map they have not covered.", "所有玩家每有 1 张未被覆盖的藏宝地图，获得 5 分。", "pub_per_visible_map", {"points": 5}),
]
for _cid, _en, _zh, _effect, _extra in _PUBLIC_LESSONS:
    CARDS[_cid] = _card(
        _cid, "public_lesson", 1, "PUBLIC LESSON %03d" % _cid, "公共课程卡 %03d" % _cid,
        _en, _zh, effect=_effect, **_extra,
    )

CARD_IDS = sorted(CARDS)
DECK_IDS = list(CARD_IDS)
