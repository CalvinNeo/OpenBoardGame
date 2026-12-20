"""Pergola (闲庭花语, Rebel Studio 2025) — rules engine for OpenBoardGame.

The state is a plain nested dict so rooms can be saved and restored. Hidden
information (tool holder order, leaf pile order) never leaves this module
through ``get_public_view``.
"""
import copy
import json
import random
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


DATA = json.loads((Path(__file__).parent / "assets/pergola/data.json").read_text(encoding="utf-8"))
COMPONENTS = DATA["components"]
TOOLS = {entry["id"]: entry for entry in DATA["tools"]}
LEAVES = {entry["id"]: entry for entry in DATA["leaves"]}
ACTIONS = list(DATA["actions"])
INSECTS = ("bee", "ladybug", "butterfly")
LANTERNS = ("water", "insect", "action", "frog")
HOLLY_COLORS = ("yellow", "red", "blue")
POT_TYPES = tuple(pot["id"] for pot in DATA["honey_pots"]["types"])
POT_THRESHOLDS = list(DATA["honey_pots"]["thresholds"])
POT_LIMIT = DATA["honey_pots"]["max_filled"]
LILIES = {lily["id"]: lily for lily in DATA["pond"]["lilies"]}
REQUIREMENT_MIN = DATA["pond"]["requirement_min"]
CASCADE = {node["id"]: node for node in DATA["cascade"]["nodes"]}
CASCADE["start"] = DATA["cascade"]["start"]
CASCADE["end"] = DATA["cascade"]["end"]
BONUSES = tuple(bonus["id"] for bonus in DATA["cascade"]["bonuses"])
MAX_BONUSES = DATA["cascade"]["max_bonuses"]
MAX_ROUNDS = DATA["game"]["rounds"]
SCORING = DATA["scoring"]
CHALLENGES = {entry["id"]: entry for entry in DATA["challenges"]}

CONFIG_SCHEMA = {"type": "object", "properties": {
    "challenge": {"type": "integer", "minimum": 1, "maximum": 10},
    "seed": {"type": "integer"},
}, "additionalProperties": False}


def _action(kind: str, properties: Optional[Dict] = None, required: Sequence[str] = ()) -> Dict:
    fields = {"type": {"const": kind}, "step": {"type": "integer", "minimum": 0}, **(properties or {})}
    return {"properties": fields, "required": ["type", "step", *required], "additionalProperties": False}


ACTION_SCHEMA = {"type": "object", "oneOf": [
    _action("choose_tool", {"slot": {"type": "integer", "minimum": 0, "maximum": 3},
                            "action": {"enum": ACTIONS}}, ["slot"]),
    _action("place", {"component": {"enum": sorted(COMPONENTS)}, "target": {"type": "string"},
                      "choice": {"enum": ["flower", "dragonfly"]}}, ["component"]),
    _action("flutter_move", {"source": {"type": "string"}, "target": {"type": "string"}}, ["source", "target"]),
    _action("take_leaf", {"pile": {"type": "integer", "minimum": 0, "maximum": 2}}, ["pile"]),
    _action("take_insect", {"insect": {"enum": list(INSECTS)}}, ["insect"]),
    _action("move_drop", {"drop": {"type": "integer", "minimum": 0, "maximum": 1}, "to": {"type": "string"},
                          "insect": {"enum": list(INSECTS)}, "bonus": {"enum": list(BONUSES)}}, ["drop", "to"]),
    _action("jump_frog", {"lily": {"enum": list(LILIES)}}, ["lily"]),
    _action("use_lantern", {"lantern": {"enum": ["water", "frog", "insect"]}}, ["lantern"]),
    _action("fill_pot", {"pot": {"enum": list(POT_TYPES)}}, ["pot"]),
    *[_action(kind) for kind in ("end_action", "end_turn", "next_round", "confirm_end")],
]}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)
CONFIG_VALIDATOR = Draft7Validator(CONFIG_SCHEMA)


def _level_points(table: Sequence[int], level: int) -> int:
    return table[min(max(level, 1), len(table)) - 1]


def _new_player() -> Dict:
    return {
        "garden": {
            "hollyhocks": {color: [] for color in HOLLY_COLORS},
            "magnolia": [],
            "buttercups": {"small": [], "large": []},
            "lavender": {"leaves": 0, "clusters": []},
        },
        "flying": {insect: 0 for insect in INSECTS},
        "dragonflies": {"small": 0, "medium": 0, "large": 0},
        "lanterns": {lantern: 0 for lantern in LANTERNS},
        "lanterns_used": {lantern: 0 for lantern in LANTERNS},
        "leaves": [],
        "cascade": {"drops": ["start", "start"], "bonuses": []},
        "frog": {"lily": None, "requirements_used": []},
        "honey_pots": {pot: False for pot in POT_TYPES},
        "tools": [],
        "turns": 0,
    }


def _new_step(kind: str) -> Dict:
    step = {"type": kind, "done": False}
    if kind == "flutter":
        step["left"] = 2
    if kind == "bird":
        step["taken"] = False
        step["flutter"] = 0
    return step


def _new_turn() -> Dict:
    return {
        "phase": "choose_tool",
        "slot": None,
        "tool": None,
        "action": None,
        "pending": [],
        "queue": [],
        "last_action": None,
        "insect_bonus": [],
    }


# ---------------------------------------------------------------- garden spots


def _parse_location(location: str) -> Optional[Tuple[str, Tuple[str, ...]]]:
    if not isinstance(location, str):
        return None
    parts = location.split(":")
    head = parts[0]
    if head == "flying" and len(parts) == 2 and parts[1] in INSECTS:
        return head, (parts[1],)
    if head == "hollyhock" and len(parts) == 3 and parts[1] in HOLLY_COLORS and parts[2].isdigit():
        return head, (parts[1], parts[2])
    if head == "magnolia" and len(parts) == 2 and parts[1].isdigit():
        return head, (parts[1],)
    if head == "buttercup" and len(parts) == 3 and parts[1] in ("small", "large") and parts[2].isdigit():
        return head, (parts[1], parts[2])
    if head == "lavender" and len(parts) == 2 and parts[1].isdigit():
        return head, (parts[1],)
    return None


def _bee_capacity(kind: str, size: str) -> int:
    return COMPONENTS["bc_small" if size == "small" else "bc_large"]["bee_spots"] if kind == "buttercup" else 0


def _insect_at(player: Dict, location: str) -> Optional[str]:
    parsed = _parse_location(location)
    if parsed is None:
        return None
    head, args = parsed
    garden = player["garden"]
    if head == "flying":
        return args[0] if player["flying"][args[0]] > 0 else None
    if head == "hollyhock":
        column = garden["hollyhocks"][args[0]]
        index = int(args[1])
        return "butterfly" if index < len(column) and column[index]["butterfly"] else None
    if head == "magnolia":
        index = int(args[0])
        return "ladybug" if index < len(garden["magnolia"]) and garden["magnolia"][index]["ladybug"] else None
    if head == "buttercup":
        flowers = garden["buttercups"][args[0]]
        index = int(args[1])
        return "bee" if index < len(flowers) and flowers[index]["bees"] > 0 else None
    clusters = garden["lavender"]["clusters"]
    index = int(args[0])
    if index < len(clusters) and clusters[index]["type"] == "flower" and clusters[index]["bees"] > 0:
        return "bee"
    return None


def _spot_open(player: Dict, location: str, insect: str) -> bool:
    parsed = _parse_location(location)
    if parsed is None or parsed[0] == "flying":
        return False
    head, args = parsed
    garden = player["garden"]
    if head == "hollyhock":
        column = garden["hollyhocks"][args[0]]
        index = int(args[1])
        return insect == "butterfly" and index < len(column) and not column[index]["butterfly"]
    if head == "magnolia":
        index = int(args[0])
        return insect == "ladybug" and index < len(garden["magnolia"]) and not garden["magnolia"][index]["ladybug"]
    if head == "buttercup":
        flowers = garden["buttercups"][args[0]]
        index = int(args[1])
        return (insect == "bee" and index < len(flowers)
                and flowers[index]["bees"] < _bee_capacity("buttercup", args[0]))
    clusters = garden["lavender"]["clusters"]
    index = int(args[0])
    return (insect == "bee" and index < len(clusters) and clusters[index]["type"] == "flower"
            and clusters[index]["bees"] < COMPONENTS["lavender_flower"]["bee_spots"])


def _all_spots(player: Dict, insect: str) -> List[str]:
    garden = player["garden"]
    if insect == "butterfly":
        return [f"hollyhock:{color}:{index}" for color in HOLLY_COLORS
                for index in range(len(garden["hollyhocks"][color]))]
    if insect == "ladybug":
        return [f"magnolia:{index}" for index in range(len(garden["magnolia"]))]
    return ([f"buttercup:{size}:{index}" for size in ("small", "large")
             for index in range(len(garden["buttercups"][size]))]
            + [f"lavender:{index}" for index, cluster in enumerate(garden["lavender"]["clusters"])
               if cluster["type"] == "flower"])


def _free_spots(player: Dict, insect: str) -> List[str]:
    return [spot for spot in _all_spots(player, insect) if _spot_open(player, spot, insect)]


def _insect_sources(player: Dict, insect: str) -> List[str]:
    sources = [spot for spot in _all_spots(player, insect) if _insect_at(player, spot) == insect]
    if player["flying"][insect] > 0:
        sources.append(f"flying:{insect}")
    return sources


def _put_insect(player: Dict, location: str, insect: str) -> None:
    if location == "flying":
        player["flying"][insect] += 1
        return
    head, args = _parse_location(location)
    if head == "hollyhock":
        player["garden"]["hollyhocks"][args[0]][int(args[1])]["butterfly"] = True
    elif head == "magnolia":
        player["garden"]["magnolia"][int(args[0])]["ladybug"] = True
    elif head == "buttercup":
        player["garden"]["buttercups"][args[0]][int(args[1])]["bees"] += 1
    else:
        player["garden"]["lavender"]["clusters"][int(args[0])]["bees"] += 1


def _take_insect(player: Dict, location: str) -> None:
    insect = _insect_at(player, location)
    if insect is None:
        return
    if location.startswith("flying:"):
        player["flying"][insect] -= 1
        return
    head, args = _parse_location(location)
    if head == "hollyhock":
        player["garden"]["hollyhocks"][args[0]][int(args[1])]["butterfly"] = False
    elif head == "magnolia":
        player["garden"]["magnolia"][int(args[0])]["ladybug"] = False
    elif head == "buttercup":
        player["garden"]["buttercups"][args[0]][int(args[1])]["bees"] -= 1
    else:
        player["garden"]["lavender"]["clusters"][int(args[0])]["bees"] -= 1


# --------------------------------------------------------------------- scoring


def insect_counts(player: Dict) -> Dict[str, int]:
    garden = player["garden"]
    bees = (sum(flower["bees"] for size in ("small", "large") for flower in garden["buttercups"][size])
            + sum(cluster["bees"] for cluster in garden["lavender"]["clusters"] if cluster["type"] == "flower")
            + player["flying"]["bee"])
    ladybugs = sum(1 for piece in garden["magnolia"] if piece["ladybug"]) + player["flying"]["ladybug"]
    butterflies = (sum(1 for column in garden["hollyhocks"].values() for flower in column if flower["butterfly"])
                   + player["flying"]["butterfly"])
    return {"bee": bees, "ladybug": ladybugs, "butterfly": butterflies}


def score_player(player: Dict) -> Dict:
    """Full end-of-game score with the per-category breakdown."""
    garden = player["garden"]
    counts = insect_counts(player)
    holly_counts = {color: len(garden["hollyhocks"][color]) for color in HOLLY_COLORS}
    ordered = sorted(holly_counts.values(), reverse=True)
    sets = SCORING["hollyhock_sets"]
    holly_points = (sets["three"] * ordered[2] + sets["two"] * (ordered[1] - ordered[2])
                    + sets["one"] * (ordered[0] - ordered[1]))
    butterfly_points = sum(_level_points(SCORING["butterfly_levels"], index + 1)
                           for column in garden["hollyhocks"].values()
                           for index, flower in enumerate(column) if flower["butterfly"])
    magnolia_points = sum(_level_points(SCORING["magnolia_levels"], piece["level"])
                          for piece in garden["magnolia"])
    per_level: Dict[int, int] = {}
    for piece in garden["magnolia"]:
        if piece["ladybug"]:
            per_level[piece["level"]] = per_level.get(piece["level"], 0) + 1
    ladybug_table = SCORING["ladybug_levels"]
    ladybug_points = sum(n * ladybug_table[min(n, len(ladybug_table)) - 1] for n in per_level.values())
    small, large = garden["buttercups"]["small"], garden["buttercups"]["large"]
    buttercup_points = SCORING["buttercup_pair"] * min(len(small), len(large))
    bee_points, full_flowers = 0, 0
    for flower in small:
        if flower["bees"] >= COMPONENTS["bc_small"]["bee_spots"]:
            bee_points += SCORING["bee_full"]["buttercup_small"]
            full_flowers += 1
    for flower in large:
        if flower["bees"] >= COMPONENTS["bc_large"]["bee_spots"]:
            bee_points += SCORING["bee_full"]["buttercup_large"]
            full_flowers += 1
    for cluster in garden["lavender"]["clusters"]:
        if cluster["type"] == "flower" and cluster["bees"] >= COMPONENTS["lavender_flower"]["bee_spots"]:
            bee_points += SCORING["bee_full"]["lavender_flower"]
            full_flowers += 1
    lavender_points = SCORING["lavender_leaf"] * garden["lavender"]["leaves"]
    dragonfly_count = sum(player["dragonflies"].values())
    dragonfly_points = sum(SCORING["dragonfly"][size] * n for size, n in player["dragonflies"].items())
    lantern_count = sum(player["lanterns"].values()) + sum(player["lanterns_used"].values())
    pots: Dict[str, int] = {}
    for pot, filled in player["honey_pots"].items():
        if not filled:
            pots[pot] = 0
        elif pot == "butterfly":
            pots[pot] = counts["butterfly"]
        elif pot == "ladybug":
            pots[pot] = counts["ladybug"]
        elif pot == "leaves":
            pots[pot] = len(player["leaves"]) // 2
        else:
            pots[pot] = lantern_count
    filled_pots = sum(1 for filled in player["honey_pots"].values() if filled)
    bonuses: Dict[str, int] = {}
    for bonus in player["cascade"]["bonuses"]:
        if bonus == "insect_sets":
            bonuses[bonus] = min(counts.values())
        elif bonus == "dragonflies":
            bonuses[bonus] = dragonfly_count
        else:
            bonuses[bonus] = SCORING["cascade_bonus"]["honey_pots"] * filled_pots
    leaf_colors = sorted({LEAVES[leaf_id]["color"] for leaf_id in player["leaves"]})
    categories = {
        "hollyhocks": holly_points,
        "butterflies": butterfly_points,
        "magnolia": magnolia_points,
        "ladybugs": ladybug_points,
        "buttercups": buttercup_points,
        "bees": bee_points,
        "lavender": lavender_points,
        "dragonflies": dragonfly_points,
        "honey_pots": sum(pots.values()),
        "cascade": sum(bonuses.values()),
        "leaves": SCORING["leaf_color"] * len(leaf_colors),
    }
    return {
        **categories,
        "total": sum(categories.values()),
        "pots": pots,
        "bonuses": bonuses,
        "holly_counts": holly_counts,
        "ladybug_levels": {str(level): n for level, n in sorted(per_level.items())},
        "counts": {
            **counts,
            "dragonflies": dragonfly_count,
            "lanterns": lantern_count,
            "lanterns_used": sum(player["lanterns_used"].values()),
            "leaves": len(player["leaves"]),
            "leaf_colors": len(leaf_colors),
            "full_flowers": full_flowers,
            "filled_pots": filled_pots,
            "magnolia_pieces": len(garden["magnolia"]),
            "magnolia_levels": len(per_level),
            "buttercups": len(small) + len(large),
            "hollyhocks": sum(holly_counts.values()),
            "lavender_leaves": garden["lavender"]["leaves"],
            "three_point_butterflies": sum(
                1 for column in garden["hollyhocks"].values()
                for index, flower in enumerate(column)
                if flower["butterfly"] and _level_points(SCORING["butterfly_levels"], index + 1) >= 3),
        },
    }


def challenge_result(player: Dict, score: Dict, challenge_id: int) -> Dict:
    counts = score["counts"]
    if challenge_id == 1:
        done = counts["magnolia_levels"] >= 3
    elif challenge_id == 2:
        done = counts["lanterns_used"] >= 4
    elif challenge_id == 3:
        done = all(counts[insect] >= 4 for insect in INSECTS)
    elif challenge_id == 4:
        done = ("end" in player["cascade"]["drops"]
                and max([*score["bonuses"].values(), 0]) >= 5)
    elif challenge_id == 5:
        done = max([*score["pots"].values(), 0]) >= 5
    elif challenge_id == 6:
        done = counts["full_flowers"] >= 4
    elif challenge_id == 7:
        done = counts["three_point_butterflies"] >= 2
    elif challenge_id == 8:
        done = counts["leaf_colors"] >= 5
    elif challenge_id == 9:
        done = counts["dragonflies"] >= 4
    else:
        done = True
    entry = CHALLENGES.get(challenge_id, CHALLENGES[10])
    return {"id": entry["id"], "zh": entry["zh"], "en": entry["en"],
            "rule_zh": entry["rule_zh"], "rule_en": entry["rule_en"],
            "przemek": entry["przemek"], "golab": entry["golab"], "done": done}


# -------------------------------------------------------------- legal options


def _requirement_count(player: Dict, requirement: str) -> int:
    garden = player["garden"]
    if requirement == "magnolia":
        return len(garden["magnolia"])
    if requirement == "hollyhock":
        return sum(len(column) for column in garden["hollyhocks"].values())
    if requirement == "buttercup":
        return len(garden["buttercups"]["small"]) + len(garden["buttercups"]["large"])
    return garden["lavender"]["leaves"]


def _lily_allowed(player: Dict, lily_id: str) -> bool:
    info = LILIES[lily_id]
    if info["kind"] == "insect":
        return True
    requirement = info["requirement"]
    return (requirement not in player["frog"]["requirements_used"]
            and _requirement_count(player, requirement) >= REQUIREMENT_MIN)


def _frog_options(state: Dict, player: Dict) -> List[str]:
    current = player["frog"]["lily"]
    candidates = list(LILIES) if current is None else list(LILIES[current]["neighbors"])
    return [lily_id for lily_id in candidates if _lily_allowed(player, lily_id)]


def _bonus_options(player: Dict) -> List[str]:
    taken = player["cascade"]["bonuses"]
    if len(taken) >= MAX_BONUSES:
        return []
    return [bonus for bonus in BONUSES if bonus not in taken]


def _water_options(state: Dict, player: Dict) -> List[Dict]:
    drops = player["cascade"]["drops"]
    options = []
    for index, node_id in enumerate(drops):
        if node_id == "end":
            continue
        other = drops[1 - index]
        for nxt in CASCADE[node_id]["next"]:
            if nxt == other and nxt != "end":
                continue
            options.append({"drop": index, "to": nxt, "bottom": nxt == "end",
                            "insect": CASCADE[nxt].get("insect")})
    return options


def _pot_options(player: Dict) -> List[str]:
    filled = sum(1 for value in player["honey_pots"].values() if value)
    if filled >= POT_LIMIT:
        return []
    bees = sum(flower["bees"] for size in ("small", "large") for flower in player["garden"]["buttercups"][size])
    if bees < POT_THRESHOLDS[filled]:
        return []
    return [pot for pot in POT_TYPES if not player["honey_pots"][pot]]


def _lantern_options(player: Dict, turn: Dict) -> List[str]:
    options = []
    if turn["phase"] == "done" and turn["last_action"] in ("water", "frog"):
        if player["lanterns"][turn["last_action"]] > 0:
            options.append(turn["last_action"])
    if turn["insect_bonus"] and player["lanterns"]["insect"] > 0:
        options.append("insect")
    return options


def _place_options(state: Dict, player: Dict, component: str) -> List[Dict]:
    info = COMPONENTS[component]
    garden = player["garden"]
    if info["kind"] == "plant":
        if info["plant"] == "magnolia" and garden["magnolia"]:
            return [{"target": f"magnolia:{index}"} for index, piece in enumerate(garden["magnolia"])
                    if len(piece["children"]) < (1 if piece["kind"] == "single" else 2)]
        if info["plant"] == "lavender" and garden["lavender"]["leaves"] % 2 == 1:
            options = []
            if state["supply"]["lavender_flower"] > 0:
                options.append({"choice": "flower"})
            if state["supply"]["dragonfly_small"] > 0:
                options.append({"choice": "dragonfly"})
            return options
        return [{}]
    if info["kind"] == "insect":
        return [{"target": spot} for spot in _free_spots(player, info["insect"])] + [{"target": "flying"}]
    return [{}]


def _has_flutter_move(player: Dict) -> bool:
    return any(_insect_sources(player, insect) and _free_spots(player, insect) for insect in INSECTS)


def _flutter_budget(turn: Dict) -> Tuple[int, Optional[Dict], Optional[str]]:
    if not turn["queue"]:
        return 0, None, None
    step = turn["queue"][0]
    if step["type"] == "flutter":
        return step["left"], step, "left"
    if step["type"] == "bird" and step["taken"]:
        return step["flutter"], step, "flutter"
    return 0, step, None


def _legal_actions(state: Dict, player: Dict, turn: Dict) -> List[str]:
    actions: List[str] = []
    if turn["pending"]:
        actions.append("place")
    elif turn["phase"] == "choose_tool":
        if any(state["board"]["slots"]):
            actions.append("choose_tool")
    elif turn["phase"] == "play":
        step = turn["queue"][0]
        kind = step["type"]
        if kind == "flutter":
            if step["left"] > 0 and _has_flutter_move(player):
                actions.append("flutter_move")
            actions.append("end_action")
        elif kind == "bird":
            if not step["taken"]:
                actions.append("take_leaf" if any(state["leaf_piles"]) else "take_insect")
            else:
                if step["flutter"] > 0 and _has_flutter_move(player):
                    actions.append("flutter_move")
                actions.append("end_action")
        elif kind == "water":
            if step["done"]:
                actions.append("end_action")
            elif _water_options(state, player):
                actions.append("move_drop")
            else:
                actions.append("take_insect")
        else:
            if step["done"] or not _frog_options(state, player):
                actions.append("end_action")
            else:
                actions.append("jump_frog")
    elif turn["phase"] == "done":
        actions.append("end_turn")
    if _lantern_options(player, turn):
        actions.append("use_lantern")
    if _pot_options(player):
        actions.append("fill_pot")
    return actions


# ----------------------------------------------------------------- transitions


def _gain_insect(state: Dict, insect: str) -> None:
    if state["supply"].get(insect, 0) <= 0:
        return
    state["supply"][insect] -= 1
    state["turn"]["pending"].append(insect)
    state["turn"]["insect_bonus"].append(insect)


def _apply_choose_tool(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    slot = action["slot"]
    slots = state["board"]["slots"]
    if not 0 <= slot < len(slots) or slots[slot] is None:
        return "That tool is not available."
    tool = TOOLS[slots[slot]]
    action_kind = ACTIONS[slot]
    override = action.get("action")
    if override is not None and override != action_kind:
        if player["lanterns"]["action"] <= 0:
            return "You have no unused action lantern."
        player["lanterns"]["action"] -= 1
        player["lanterns_used"]["action"] += 1
        action_kind = override
    turn = _new_turn()
    turn.update({"phase": "play", "slot": slot, "tool": tool["id"], "action": action_kind,
                 "queue": [_new_step(action_kind)]})
    state["turn"] = turn
    for component in tool["components"]:
        info = COMPONENTS[component]
        if info["kind"] == "insect":
            _gain_insect(state, component)
        elif state["supply"].get(component, 0) > 0:
            state["supply"][component] -= 1
            turn["pending"].append(component)
    return None


def _apply_place(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    component = action["component"]
    pending = state["turn"]["pending"]
    if component not in pending:
        return "That component is not waiting to be placed."
    info = COMPONENTS[component]
    garden = player["garden"]
    if info["kind"] == "plant":
        plant = info["plant"]
        if plant == "hollyhock":
            garden["hollyhocks"][info["color"]].append({"butterfly": False})
        elif plant == "magnolia":
            if not garden["magnolia"]:
                garden["magnolia"].append({"kind": info["size"], "level": 1, "ladybug": False, "children": []})
            else:
                parsed = _parse_location(action.get("target", ""))
                if parsed is None or parsed[0] != "magnolia":
                    return "Choose a free bud for the magnolia."
                index = int(parsed[1][0])
                if not 0 <= index < len(garden["magnolia"]):
                    return "Choose a free bud for the magnolia."
                parent = garden["magnolia"][index]
                if len(parent["children"]) >= (1 if parent["kind"] == "single" else 2):
                    return "That magnolia has no free bud left."
                parent["children"].append(len(garden["magnolia"]))
                garden["magnolia"].append({"kind": info["size"], "level": parent["level"] + 1,
                                          "ladybug": False, "children": []})
        elif plant == "buttercup":
            garden["buttercups"][info["size"]].append({"bees": 0})
        elif plant == "lavender":
            garden["lavender"]["leaves"] += 1
            if garden["lavender"]["leaves"] % 2 == 0:
                choice = action.get("choice")
                if choice not in ("flower", "dragonfly"):
                    return "Choose a lavender flower or a small dragonfly for the new pair."
                if choice == "flower":
                    if state["supply"]["lavender_flower"] <= 0:
                        return "No lavender flowers are left."
                    state["supply"]["lavender_flower"] -= 1
                    garden["lavender"]["clusters"].append({"type": "flower", "bees": 0})
                else:
                    if state["supply"]["dragonfly_small"] <= 0:
                        return "No small dragonflies are left."
                    state["supply"]["dragonfly_small"] -= 1
                    garden["lavender"]["clusters"].append({"type": "dragonfly", "bees": 0})
                    player["dragonflies"]["small"] += 1
        else:
            return "That plant cannot be placed."
    elif info["kind"] == "lantern":
        player["lanterns"][info["effect"]] += 1
    elif info["kind"] == "insect":
        target = action.get("target")
        if target == "flying":
            player["flying"][info["insect"]] += 1
        elif isinstance(target, str) and _spot_open(player, target, info["insect"]):
            _put_insect(player, target, info["insect"])
        else:
            return "Choose a free spot for that insect, or the flying area."
    else:
        return "That component cannot be placed."
    pending.remove(component)
    return None


def _apply_flutter(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    turn = state["turn"]
    budget, step, field = _flutter_budget(turn)
    if budget <= 0 or step is None or field is None:
        return "No insect flutter is available."
    source, target = action["source"], action["target"]
    insect = _insect_at(player, source)
    if insect is None:
        return "There is no insect there."
    if source == target or not _spot_open(player, target, insect):
        return "Choose a free spot for that insect."
    _take_insect(player, source)
    _put_insect(player, target, insect)
    step[field] -= 1
    return None


def _apply_take_leaf(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    step = state["turn"]["queue"][0]
    pile = action["pile"]
    if step["type"] != "bird" or step["taken"]:
        return "The bird action is already done."
    if not 0 <= pile < len(state["leaf_piles"]) or not state["leaf_piles"][pile]:
        return "That leaf pile is empty."
    leaf_id = state["leaf_piles"][pile].pop(0)
    player["leaves"].append(leaf_id)
    leaf = LEAVES[leaf_id]
    step["taken"] = True
    step["leaf"] = leaf_id
    step["flutter"] = 1 if leaf["flutter"] else 0
    _gain_insect(state, leaf["insect"])
    return None


def _apply_take_insect(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    step = state["turn"]["queue"][0]
    if step["type"] == "bird" and not step["taken"] and not any(state["leaf_piles"]):
        step["taken"] = True
    elif step["type"] == "water" and not step["done"] and not _water_options(state, player):
        step["done"] = True
    else:
        return "You cannot take a free insect now."
    _gain_insect(state, action["insect"])
    return None


def _apply_move_drop(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    step = state["turn"]["queue"][0]
    if step["type"] != "water" or step["done"]:
        return "The water action is already done."
    match = next((option for option in _water_options(state, player)
                  if option["drop"] == action["drop"] and option["to"] == action["to"]), None)
    if match is None:
        return "That water drop cannot move there."
    if match["bottom"]:
        insect, bonus = action.get("insect"), action.get("bonus")
        if insect not in INSECTS:
            return "Choose which insect to take at the bottom of the cascade."
        if bonus not in _bonus_options(player):
            return "Choose an available cascade bonus."
        player["cascade"]["bonuses"].append(bonus)
    else:
        insect = match["insect"]
    player["cascade"]["drops"][action["drop"]] = action["to"]
    step["done"] = True
    _gain_insect(state, insect)
    return None


def _apply_jump_frog(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    step = state["turn"]["queue"][0]
    lily_id = action["lily"]
    if step["type"] != "frog" or step["done"]:
        return "The frog action is already done."
    if lily_id not in _frog_options(state, player):
        return "Your frog cannot jump there."
    player["frog"]["lily"] = lily_id
    info = LILIES[lily_id]
    step["done"] = True
    if info["kind"] == "insect":
        _gain_insect(state, info["insect"])
    else:
        player["frog"]["requirements_used"].append(info["requirement"])
        stack = state["pond"].get(lily_id, [])
        if stack:
            player["dragonflies"][stack.pop(0)] += 1
    return None


def _apply_use_lantern(state: Dict, player: Dict, action: Dict) -> Optional[str]:
    lantern = action["lantern"]
    if lantern not in _lantern_options(player, state["turn"]):
        return "That lantern cannot be used now."
    player["lanterns"][lantern] -= 1
    player["lanterns_used"][lantern] += 1
    if lantern == "insect":
        _gain_insect(state, state["turn"]["insect_bonus"].pop(0))
        return None
    turn = state["turn"]
    turn["queue"].append(_new_step(lantern))
    turn["phase"] = "play"
    return None


def _draw_tool(board: Dict) -> Optional[str]:
    for tool_type in board["order"]:
        if board["holder"][tool_type]:
            return board["holder"][tool_type].pop(0)
    return None


def _refill_board(state: Dict, refill: bool = True) -> None:
    board = state["board"]
    remaining = [tool for tool in board["slots"] if tool is not None]
    fresh: List[str] = []
    if refill:
        while len(remaining) + len(fresh) < 4:
            tool_id = _draw_tool(board)
            if tool_id is None:
                break
            fresh.append(tool_id)
    board["slots"] = (fresh + remaining + [None, None, None, None])[:4]


def _neighbor_discard(state: Dict, slot: int) -> Optional[str]:
    slots = state["board"]["slots"]
    other = slot ^ 1
    if slots[other] is None:
        other = next((index for index, tool in enumerate(slots) if tool is not None and index != slot), None)
    if other is None:
        return None
    tool_id = slots[other]
    slots[other] = None
    return tool_id


def _is_last_turn(state: Dict) -> bool:
    if state["round"] < MAX_ROUNDS:
        return False
    if state["solo"]:
        return True
    return state["turn_index"] == len(state["turn_order"]) - 1


def _finish_round(state: Dict) -> None:
    order = state["turn_order"]
    totals = {pid: score_player(state["players"][pid])["total"] for pid in order}
    state["round_summary"] = [
        {"player_id": pid, "total": totals[pid], "delta": totals[pid] - state["round_start"].get(pid, 0)}
        for pid in order
    ]
    state["round_start"] = totals
    state["current_turn"] = None
    state["review_ready"] = []
    state["turn"] = _new_turn()
    if state["round"] >= MAX_ROUNDS:
        state["stage"] = "final_review"
        state["scores"] = {pid: score_player(state["players"][pid]) for pid in order}
        best = max(totals.values())
        state["winner"] = [pid for pid in order if totals[pid] == best]
    else:
        state["stage"] = "round_review"


def _apply_end_turn(state: Dict, player: Dict) -> Optional[str]:
    turn = state["turn"]
    if turn["phase"] != "done" or turn["pending"] or turn["queue"]:
        return "Finish the action first."
    player["tools"].append(turn["tool"])
    player["turns"] += 1
    state["board"]["slots"][turn["slot"]] = None
    last = _is_last_turn(state)
    discard = _neighbor_discard(state, turn["slot"]) if state["solo"] and not last else None
    _refill_board(state, refill=not last)
    state["solo_discard"] = discard
    state["turn_index"] += 1
    if state["turn_index"] < len(state["turn_order"]):
        state["current_turn"] = state["turn_order"][state["turn_index"]]
        state["turn"] = _new_turn()
    else:
        _finish_round(state)
    return None


def _apply_review(state: Dict, player_id: str, kind: str) -> Optional[str]:
    stage = state["stage"]
    if kind == "next_round" and stage != "round_review":
        return "There is no round to continue."
    if kind == "confirm_end" and stage != "final_review":
        return "The game is not over yet."
    if player_id in state["review_ready"]:
        return "You already confirmed."
    state["review_ready"].append(player_id)
    if len(state["review_ready"]) < len(state["turn_order"]):
        return None
    state["review_ready"] = []
    if kind == "next_round":
        state["round"] += 1
        state["turn_index"] = 0
        state["current_turn"] = state["turn_order"][0]
        state["stage"] = "playing"
        state["turn"] = _new_turn()
    else:
        state["stage"] = "game_over"
        state["game_over"] = True
    return None


def _apply(state: Dict, player_id: str, action: Dict) -> Optional[str]:
    kind = action["type"]
    if kind in ("next_round", "confirm_end"):
        return _apply_review(state, player_id, kind)
    if state["stage"] != "playing":
        return "Wait for everyone to review the round."
    if state["current_turn"] != player_id:
        return "It is not your turn."
    player, turn = state["players"][player_id], state["turn"]
    if kind not in _legal_actions(state, player, turn):
        return "That action is not available now."
    if kind == "choose_tool":
        return _apply_choose_tool(state, player, action)
    if kind == "place":
        return _apply_place(state, player, action)
    if kind == "flutter_move":
        return _apply_flutter(state, player, action)
    if kind == "take_leaf":
        return _apply_take_leaf(state, player, action)
    if kind == "take_insect":
        return _apply_take_insect(state, player, action)
    if kind == "move_drop":
        return _apply_move_drop(state, player, action)
    if kind == "jump_frog":
        return _apply_jump_frog(state, player, action)
    if kind == "use_lantern":
        return _apply_use_lantern(state, player, action)
    if kind == "fill_pot":
        if action["pot"] not in _pot_options(player):
            return "That honey pot cannot be filled now."
        player["honey_pots"][action["pot"]] = True
        return None
    if kind == "end_action":
        step = turn["queue"].pop(0)
        turn["last_action"] = step["type"]
        if not turn["queue"]:
            turn["phase"] = "done"
        return None
    if kind == "end_turn":
        return _apply_end_turn(state, player)
    return "Unknown action."


# ------------------------------------------------------------------------- bot


def _bot_value(state: Dict, player_id: str) -> float:
    player = state["players"][player_id]
    score = score_player(player)
    value = float(score["total"])
    value += 0.4 * sum(player["lanterns"].values())
    value += 0.2 * min(score["counts"][insect] for insect in INSECTS)
    for cluster in player["garden"]["lavender"]["clusters"]:
        if cluster["type"] == "flower" and cluster["bees"] < 3:
            value += 2.0 - 0.5 * cluster["bees"]
    for size in ("small", "large"):
        capacity = _bee_capacity("buttercup", size)
        for flower in player["garden"]["buttercups"][size]:
            if 0 < flower["bees"] < capacity:
                value += 0.5
    return value


def _best_target(player: Dict, insect: str) -> Tuple[float, str]:
    base = score_player(player)["total"]
    best_value, best_target = 0.0, "flying"
    for target in _free_spots(player, insect):
        trial = copy.deepcopy(player)
        _put_insect(trial, target, insect)
        value = float(score_player(trial)["total"] - base)
        if value > best_value:
            best_value, best_target = value, target
    return best_value, best_target


def _insect_value(player: Dict, insect: str) -> float:
    gain, _ = _best_target(player, insect)
    return 1.0 + gain


def _best_flutter_move(player: Dict) -> Optional[Tuple[int, str, str]]:
    base = score_player(player)["total"]
    best: Optional[Tuple[int, str, str]] = None
    for insect in INSECTS:
        sources = _insect_sources(player, insect)
        targets = _free_spots(player, insect)
        for source in sources:
            for target in targets:
                if source == target:
                    continue
                trial = copy.deepcopy(player)
                _take_insect(trial, source)
                _put_insect(trial, target, insect)
                gain = score_player(trial)["total"] - base
                if gain > 0 and (best is None or gain > best[0]):
                    best = (gain, source, target)
    return best


def _best_bonus(player: Dict) -> Tuple[str, float]:
    score = score_player(player)
    counts = score["counts"]
    estimates = {
        "insect_sets": float(min(counts[insect] for insect in INSECTS)),
        "dragonflies": float(counts["dragonflies"]),
        "honey_pots": float(SCORING["cascade_bonus"]["honey_pots"] * counts["filled_pots"]),
    }
    options = _bonus_options(player) or list(BONUSES)
    best = max(options, key=lambda bonus: (estimates[bonus], bonus))
    return best, estimates[best]


def _best_free_insect(player: Dict) -> str:
    counts = insect_counts(player)
    return max(INSECTS, key=lambda insect: (_insect_value(player, insect) - 0.3 * counts[insect], insect))


def _bot_place(state: Dict, player_id: str) -> Dict:
    turn = state["turn"]
    player = state["players"][player_id]
    best: Optional[Tuple[Tuple[float, str, str], Dict]] = None
    for component in sorted(set(turn["pending"])):
        for option in _place_options(state, player, component):
            trial = copy.deepcopy(state)
            candidate = {"type": "place", "component": component, **option}
            if _apply_place(trial, trial["players"][player_id], candidate):
                continue
            key = (round(_bot_value(trial, player_id), 4), component, json.dumps(option, sort_keys=True))
            if best is None or key > best[0]:
                best = (key, candidate)
    if best is not None:
        return best[1]
    component = turn["pending"][0]
    options = _place_options(state, player, component)
    return {"type": "place", "component": component, **(options[0] if options else {"target": "flying"})}


def _action_value(state: Dict, player_id: str, kind: str, flutter_gain: float) -> float:
    player = state["players"][player_id]
    if kind == "flutter":
        return 0.5 + min(flutter_gain, 6.0)
    if kind == "bird":
        colors = len({LEAVES[leaf_id]["color"] for leaf_id in player["leaves"]})
        return 3.0 + (0.6 if colors < 5 else 0.0)
    if kind == "water":
        options = _water_options(state, player)
        if not options:
            return 0.5 + _insect_value(player, _best_free_insect(player))
        best = 0.0
        for option in options:
            value = _insect_value(player, option["insect"]) if option["insect"] else 2.0
            if option["bottom"]:
                value += _best_bonus(player)[1]
            best = max(best, value)
        return 0.5 + best
    best = 0.0
    for lily_id in _frog_options(state, player):
        info = LILIES[lily_id]
        if info["kind"] == "insect":
            value = _insect_value(player, info["insect"])
        else:
            stack = state["pond"].get(lily_id, [])
            value = float(SCORING["dragonfly"][stack[0]]) if stack else 0.0
        best = max(best, value)
    return 0.5 + best


def _bot_choose_tool(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    flutter = _best_flutter_move(player)
    flutter_gain = float(flutter[0]) if flutter else 0.0
    best: Optional[Tuple[Tuple[float, int, str], Dict]] = None
    for slot, tool_id in enumerate(state["board"]["slots"]):
        if tool_id is None:
            continue
        trial = copy.deepcopy(state)
        if _apply_choose_tool(trial, trial["players"][player_id], {"type": "choose_tool", "slot": slot}):
            continue
        while trial["turn"]["pending"]:
            move = _bot_place(trial, player_id)
            if _apply_place(trial, trial["players"][player_id], move):
                break
        base = _bot_value(trial, player_id)
        options = [(base + _action_value(trial, player_id, ACTIONS[slot], flutter_gain), None)]
        if player["lanterns"]["action"] > 0:
            for alternative in ACTIONS:
                if alternative != ACTIONS[slot]:
                    options.append((base - 0.4 + _action_value(trial, player_id, alternative, flutter_gain),
                                    alternative))
        for value, override in options:
            key = (round(value, 4), -slot, override or "")
            if best is None or key > best[0]:
                action = {"type": "choose_tool", "slot": slot}
                if override:
                    action["action"] = override
                best = (key, action)
    if best is not None:
        return best[1]
    slot = next(index for index, tool_id in enumerate(state["board"]["slots"]) if tool_id is not None)
    return {"type": "choose_tool", "slot": slot}


def _bot_water(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    options = _water_options(state, player)
    if not options:
        return {"type": "take_insect", "insect": _best_free_insect(player)}
    best: Optional[Tuple[Tuple[float, int, str], Dict]] = None
    for option in options:
        action = {"type": "move_drop", "drop": option["drop"], "to": option["to"]}
        if option["bottom"]:
            bonus, bonus_value = _best_bonus(player)
            insect = _best_free_insect(player)
            action.update({"insect": insect, "bonus": bonus})
            value = 2.0 + bonus_value + _insect_value(player, insect)
        else:
            value = 0.4 + _insect_value(player, option["insect"])
        key = (round(value, 4), -option["drop"], option["to"])
        if best is None or key > best[0]:
            best = (key, action)
    return best[1]


def _bot_frog(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    best: Optional[Tuple[Tuple[float, str], str]] = None
    for lily_id in _frog_options(state, player):
        info = LILIES[lily_id]
        if info["kind"] == "insect":
            value = _insect_value(player, info["insect"])
        else:
            stack = state["pond"].get(lily_id, [])
            value = float(SCORING["dragonfly"][stack[0]]) if stack else 0.0
        key = (round(value, 4), lily_id)
        if best is None or key > best[0]:
            best = (key, lily_id)
    return {"type": "jump_frog", "lily": best[1]}


def _bot_pot(player: Dict) -> Optional[str]:
    options = _pot_options(player)
    if not options:
        return None
    score = score_player(player)
    return max(options, key=lambda pot: (score["pots"][pot], pot))


def _bot_lantern(state: Dict, player_id: str) -> Optional[str]:
    player = state["players"][player_id]
    options = _lantern_options(player, state["turn"])
    if "insect" in options:
        return "insect"
    if "water" in options:
        return "water"
    if "frog" in options and _frog_options(state, player):
        return "frog"
    return options[0] if options else None


def _catalog() -> Dict:
    return {
        "components": copy.deepcopy(COMPONENTS),
        "tools": copy.deepcopy(DATA["tools"]),
        "leaves": copy.deepcopy(DATA["leaves"]),
        "leaf_colors": list(DATA["leaf_colors"]),
        "pond": copy.deepcopy(DATA["pond"]),
        "cascade": copy.deepcopy(DATA["cascade"]),
        "honey_pots": copy.deepcopy(DATA["honey_pots"]),
        "scoring": copy.deepcopy(SCORING),
        "challenges": copy.deepcopy(DATA["challenges"]),
        "actions": list(ACTIONS),
        "action_names": copy.deepcopy(DATA["action_names"]),
        "tool_type_names": copy.deepcopy(DATA["tool_type_names"]),
    }


def _viewer_targets(state: Dict, player_id: str) -> Dict:
    player = state["players"][player_id]
    turn = state["turn"]
    legal = _legal_actions(state, player, turn)
    targets: Dict = {"place": {}, "flutter": {}, "water": [], "frog": [], "leaf_piles": [],
                     "pots": [], "lanterns": [], "slots": []}
    if "place" in legal:
        for component in sorted(set(turn["pending"])):
            targets["place"][component] = _place_options(state, player, component)
    if "flutter_move" in legal:
        for insect in INSECTS:
            targets["flutter"][insect] = {"sources": _insect_sources(player, insect),
                                          "targets": _free_spots(player, insect)}
    if "move_drop" in legal:
        targets["water"] = _water_options(state, player)
    if "jump_frog" in legal:
        targets["frog"] = _frog_options(state, player)
    if "take_leaf" in legal:
        targets["leaf_piles"] = [index for index, pile in enumerate(state["leaf_piles"]) if pile]
    if "fill_pot" in legal:
        targets["pots"] = _pot_options(player)
    if "use_lantern" in legal:
        targets["lanterns"] = _lantern_options(player, turn)
    if "choose_tool" in legal:
        targets["slots"] = [{"slot": index, "tool": tool_id, "action": ACTIONS[index]}
                            for index, tool_id in enumerate(state["board"]["slots"]) if tool_id is not None]
    return targets


def _setup(config: Optional[Dict], players: List[Dict]) -> Dict:
    config = {} if config is None else dict(config)
    if not CONFIG_VALIDATOR.is_valid(config) or ("seed" in config and type(config["seed"]) is not int):
        raise ValueError("Invalid Pergola configuration.")
    ordered = sorted(players, key=lambda player: player.get("seat", 0))
    if not 1 <= len(ordered) <= 4:
        raise ValueError("Pergola supports 1 to 4 players.")
    if len({player["player_id"] for player in ordered}) != len(ordered):
        raise ValueError("Duplicate player ids.")
    count = len(ordered)
    rng = random.Random(config.get("seed", random.SystemRandom().randrange(2 ** 31)))
    order = list(DATA["tool_order"][str(count)])
    holder: Dict[str, List[str]] = {}
    for tool_type in DATA["tool_types"]:
        ids = sorted(tool["id"] for tool in DATA["tools"] if tool["type"] == tool_type)
        if tool_type in order:
            rng.shuffle(ids)
        holder[tool_type] = ids if tool_type in order else []
    slots = [holder[order[0]].pop() for _ in range(4)]
    leaf_ids = [leaf["id"] for leaf in DATA["leaves"]]
    rng.shuffle(leaf_ids)
    piles = [leaf_ids[index::3] for index in range(3)]
    pond = {lily: list(stack) for lily, stack in DATA["pond"]["dragonflies"][str(count)].items()}
    turn_order = [player["player_id"] for player in ordered]
    return {
        "game_id": "pergola",
        "schema_version": 1,
        "config": {"challenge": config.get("challenge", 10)} if count == 1 else {},
        "solo": count == 1,
        "players": {player_id: _new_player() for player_id in turn_order},
        "player_meta": {
            player["player_id"]: {"name": player.get("name", "Player"), "seat": player.get("seat", index),
                                  "is_bot": bool(player.get("is_bot"))}
            for index, player in enumerate(ordered)
        },
        "turn_order": turn_order,
        "turn_index": 0,
        "current_turn": turn_order[0],
        "round": 1,
        "stage": "playing",
        "step": 0,
        "board": {"slots": slots, "holder": holder, "order": order},
        "leaf_piles": piles,
        "pond": pond,
        "supply": dict(DATA["supply"]),
        "turn": _new_turn(),
        "round_start": {player_id: 0 for player_id in turn_order},
        "review_ready": [],
        "round_summary": [],
        "scores": {},
        "winner": [],
        "game_over": False,
        "solo_discard": None,
        "last_move": None,
        "history": [],
    }


class PergolaGame:
    game_id = "pergola"
    SERVER_HOOKS = GameServerHooks(
        hide_config_seed=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 1
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        return _setup(config, players)

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        stage = state["stage"]
        if stage in ("round_review", "final_review"):
            if player_id in state["review_ready"]:
                return []
            return ["next_round"] if stage == "round_review" else ["confirm_end"]
        if stage != "playing" or state["current_turn"] != player_id:
            return []
        return _legal_actions(state, state["players"][player_id], state["turn"])

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict) -> Tuple[List[Dict], Optional[str]]:
        if player_id not in state["players"]:
            return [], "Unknown player."
        if not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action fields."
        for key in ("step", "slot", "pile", "drop"):
            if key in action and type(action[key]) is not int:
                return [], "Invalid action fields."
        if action["step"] != state["step"]:
            return [], "The board changed. Please select again."
        if state["game_over"]:
            return [], "The game is over."
        candidate = copy.deepcopy(state)
        error = _apply(candidate, player_id, action)
        if error:
            return [], error
        entry = {"player_id": player_id, "round": state["round"], **copy.deepcopy(action)}
        if action["type"] == "choose_tool":
            entry["tool"] = candidate["board"]["slots"][action["slot"]]
            entry["action_kind"] = candidate["turn"]["action"]
        if action["type"] == "take_leaf":
            entry["leaf"] = candidate["players"][player_id]["leaves"][-1]
        if candidate.get("solo_discard"):
            entry["discarded"] = candidate["solo_discard"]
        candidate["solo_discard"] = None
        candidate["last_move"] = entry
        candidate["history"] = [*state["history"], entry][-240:]
        if action["type"] not in ("next_round", "confirm_end") or candidate["stage"] != state["stage"]:
            candidate["step"] += 1
        state.clear()
        state.update(candidate)
        return [{"type": "pergola:action", "payload": copy.deepcopy(entry)}], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        legal = PergolaGame.get_legal_actions(state, viewer_id)
        players = []
        for index, player_id in enumerate(state["turn_order"]):
            player = state["players"][player_id]
            meta = state["player_meta"][player_id]
            players.append({
                "player_id": player_id,
                "name": meta["name"],
                "seat": meta["seat"],
                "is_bot": meta["is_bot"],
                "marker": index,
                **copy.deepcopy({key: player[key] for key in (
                    "garden", "flying", "dragonflies", "lanterns", "lanterns_used",
                    "leaves", "cascade", "frog", "honey_pots", "tools", "turns")}),
                "score": score_player(player),
            })
        viewer = state["players"].get(viewer_id)
        view = {
            "game_id": "pergola",
            "you": viewer_id if viewer else None,
            "config": copy.deepcopy(state["config"]),
            "solo": state["solo"],
            "stage": state["stage"],
            "step": state["step"],
            "round": state["round"],
            "max_rounds": MAX_ROUNDS,
            "current_turn": state["current_turn"],
            "turn_order": list(state["turn_order"]),
            "players": players,
            "board": {
                "slots": list(state["board"]["slots"]),
                "order": list(state["board"]["order"]),
                "holder": {tool_type: len(ids) for tool_type, ids in state["board"]["holder"].items()},
            },
            "leaf_piles": [len(pile) for pile in state["leaf_piles"]],
            "pond": copy.deepcopy(state["pond"]),
            "supply": dict(state["supply"]),
            "turn": copy.deepcopy(state["turn"]),
            "legal_actions": legal,
            "targets": _viewer_targets(state, viewer_id) if viewer and legal else {
                "place": {}, "flutter": {}, "water": [], "frog": [], "leaf_piles": [],
                "pots": [], "lanterns": [], "slots": []},
            "bonuses_available": _bonus_options(viewer) if viewer else [],
            "review_ready": list(state["review_ready"]),
            "round_summary": copy.deepcopy(state["round_summary"]),
            "scores": copy.deepcopy(state["scores"]),
            "winner": list(state["winner"]),
            "game_over": state["game_over"],
            "last_move": copy.deepcopy(state["last_move"]),
            "history": copy.deepcopy(state["history"]),
            "data": _catalog(),
        }
        if state["solo"]:
            player_id = state["turn_order"][0]
            view["challenge"] = challenge_result(state["players"][player_id],
                                                 score_player(state["players"][player_id]),
                                                 state["config"].get("challenge", 10))
        return view

    @staticmethod
    def bot_move(state: Dict, player_id: str) -> Optional[Dict]:
        legal = PergolaGame.get_legal_actions(state, player_id)
        if not legal:
            return None
        step = state["step"]
        for review in ("next_round", "confirm_end"):
            if review in legal:
                return {"type": review, "step": step, "delay_ms": 300}
        player = state["players"][player_id]
        delay = 350
        if "fill_pot" in legal:
            pot = _bot_pot(player)
            if pot:
                return {"type": "fill_pot", "pot": pot, "step": step, "delay_ms": delay}
        if "place" in legal:
            return {**_bot_place(state, player_id), "step": step, "delay_ms": delay}
        if "use_lantern" in legal:
            lantern = _bot_lantern(state, player_id)
            if lantern:
                return {"type": "use_lantern", "lantern": lantern, "step": step, "delay_ms": delay}
        if "choose_tool" in legal:
            return {**_bot_choose_tool(state, player_id), "step": step, "delay_ms": delay}
        if "take_leaf" in legal:
            pile = max(range(len(state["leaf_piles"])), key=lambda index: (len(state["leaf_piles"][index]), -index))
            return {"type": "take_leaf", "pile": pile, "step": step, "delay_ms": delay}
        if "take_insect" in legal:
            return {"type": "take_insect", "insect": _best_free_insect(player), "step": step, "delay_ms": delay}
        if "move_drop" in legal:
            return {**_bot_water(state, player_id), "step": step, "delay_ms": delay}
        if "jump_frog" in legal:
            return {**_bot_frog(state, player_id), "step": step, "delay_ms": delay}
        if "flutter_move" in legal:
            move = _best_flutter_move(player)
            if move:
                return {"type": "flutter_move", "source": move[1], "target": move[2], "step": step, "delay_ms": delay}
        if "end_action" in legal:
            return {"type": "end_action", "step": step, "delay_ms": delay}
        if "end_turn" in legal:
            return {"type": "end_turn", "step": step, "delay_ms": delay}
        return None

    @staticmethod
    def serialize(state: Dict) -> Dict:
        return copy.deepcopy(state)

    @staticmethod
    def deserialize(payload: Dict) -> Dict:
        if not isinstance(payload, dict) or payload.get("game_id") != "pergola" or payload.get("schema_version") != 1:
            raise ValueError("Unsupported Pergola save.")
        return copy.deepcopy(payload)
