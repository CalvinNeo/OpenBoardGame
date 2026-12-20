import copy
import json
import random
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from jsonschema import Draft7Validator
from game.server_hooks import GameServerHooks


CATALOG = json.loads((Path(__file__).parent / "assets/flower_fields/catalog.json").read_text(encoding="utf-8"))
SIZE = CATALOG["size"]
COLORS = ("red", "yellow", "blue", "white")
DIRECTIONS = ((1, 0), (-1, 0), (0, 1), (0, -1))
TILES = {tile["id"]: tile for tile in CATALOG["tiles"] + CATALOG["small_tiles"]}
CONFIG_SCHEMA = {"type": "object", "properties": {}, "additionalProperties": False}
ACTION_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"enum": ["take_tile", "take_small", "take_bees", "place", "discard", "pollinate", "skip", "next_round", "confirm_end"]},
        "revision": {"type": "integer", "minimum": 0},
        "tile": {"type": "string", "enum": list(TILES)},
        "slot": {"type": "integer", "minimum": 0, "maximum": 3},
        "sources": {"type": "array", "items": {"type": "integer", "minimum": 0, "maximum": 4}, "minItems": 2, "maxItems": 2},
        "x": {"type": "integer", "minimum": 0, "maximum": SIZE - 1},
        "y": {"type": "integer", "minimum": 0, "maximum": SIZE - 1},
        "rotation": {"type": "integer", "minimum": 0, "maximum": 3},
        "zone": {"type": "string", "maxLength": 32},
    },
    "required": ["type", "revision"],
    "additionalProperties": False,
}
ACTION_FIELDS = {
    "take_tile": {"tile"}, "take_small": {"slot"}, "take_bees": {"sources"},
    "place": {"x", "y", "rotation"}, "pollinate": {"zone"},
    "discard": set(), "skip": set(), "next_round": set(), "confirm_end": set(),
}
ACTION_VALIDATOR = Draft7Validator(ACTION_SCHEMA)


@lru_cache(maxsize=256)
def tile_geometry(tile_id: str, rotation: int = 0) -> Dict:
    tile = TILES[tile_id]
    pattern = CATALOG["patterns"][tile["pattern"]]
    width, height = len(pattern[0]), len(pattern)
    pixels = [(column, row, int(zone)) for row, line in enumerate(pattern)
              for column, zone in enumerate(line) if zone != "."]
    for unused in range(rotation):
        pixels = [(height - 1 - row, column, zone) for column, row, zone in pixels]
        width, height = height, width
    cells = sorted({(column // 2, row // 2) for column, row, zone in pixels})
    zones = []
    for index, color in enumerate(tile["colors"]):
        positions = [(column, row) for column, row, zone in pixels if zone == index]
        center_x = sum(column + .5 for column, row in positions) / len(positions)
        center_y = sum(row + .5 for column, row in positions) / len(positions)
        anchor = min(positions, key=lambda position: ((position[0] + .5 - center_x) ** 2 + (position[1] + .5 - center_y) ** 2, position))
        zones.append({"index": index, "color": color, "bee_space": index in tile.get("bee_zones", []),
                      "hive": index in tile.get("hive_zones", []), "anchor": list(anchor),
                      "center": [center_x, center_y], "pixels": [list(position) for position in positions]})
    return {"id": tile_id, "width": width // 2, "height": height // 2,
            "cells": [list(cell) for cell in cells], "pixels": [list(pixel) for pixel in pixels], "zones": zones}


def occupied_cells(player: Dict) -> set:
    return {(placed["x"] + column, placed["y"] + row) for placed in player["placed"]
            for column, row in tile_geometry(placed["tile"], placed["rotation"])["cells"]}


def can_place(player: Dict, tile_id: str, column: int, row: int, rotation: int) -> bool:
    cells = {(column + offset_x, row + offset_y) for offset_x, offset_y in tile_geometry(tile_id, rotation)["cells"]}
    if any(not (0 <= cell_x < SIZE and 0 <= cell_y < SIZE) for cell_x, cell_y in cells):
        return False
    occupied = occupied_cells(player)
    if occupied & cells:
        return False
    if not occupied:
        return any(cell_y == SIZE - 1 for cell_x, cell_y in cells)
    return any((cell_x + delta_x, cell_y + delta_y) in occupied for cell_x, cell_y in cells
               for delta_x, delta_y in DIRECTIONS)


def legal_placements(player: Dict, tile_id: str) -> List[Dict]:
    occupied = occupied_cells(player)
    placements = []
    for rotation in range(4):
        geometry = tile_geometry(tile_id, rotation)
        for row in range(SIZE - geometry["height"] + 1):
            for column in range(SIZE - geometry["width"] + 1):
                cells = {(column + offset_x, row + offset_y) for offset_x, offset_y in geometry["cells"]}
                if occupied & cells:
                    continue
                connected = any((cell_x + delta_x, cell_y + delta_y) in occupied
                                for cell_x, cell_y in cells for delta_x, delta_y in DIRECTIONS) if occupied else any(cell_y == SIZE - 1 for cell_x, cell_y in cells)
                if connected:
                    placements.append({"x": column, "y": row, "rotation": rotation})
    return placements


def garden_view(player: Dict) -> Dict:
    pixels, zones = {}, {}
    for index, flower in enumerate(CATALOG["garden"]["flowers"]):
        zone_id = f"base:{index}"
        width = 2 if flower["pattern"] == "horizontal" else 1
        height = 2 if flower["pattern"] == "vertical" else 1
        positions = [(flower["x"] * 2 + column, flower["y"] * 2 + row)
                     for column in range(width * 2) for row in range(height * 2)]
        zones[zone_id] = {"id": zone_id, "color": flower["color"], "bee_space": False, "hive": False, "base": True}
        for position in positions:
            pixels[position] = zone_id
    occupied = occupied_cells(player)
    symbols = [{"x": column, "y": row, "kind": kind} for kind, key in (("hive", "hives"), ("web", "webs"))
               for column, row in CATALOG["garden"][key] if (column, row) not in occupied]
    for placed in player["placed"]:
        geometry = tile_geometry(placed["tile"], placed["rotation"])
        for column, row in geometry["cells"]:
            for offset_x in range(2):
                for offset_y in range(2):
                    pixels.pop(((placed["x"] + column) * 2 + offset_x, (placed["y"] + row) * 2 + offset_y), None)
        for zone in geometry["zones"]:
            zone_id = f'{placed["tile"]}:{zone["index"]}'
            zones[zone_id] = {"id": zone_id, "color": zone["color"], "bee_space": zone["bee_space"],
                              "hive": zone["hive"], "base": False, "tile": placed["tile"]}
        for column, row, zone in geometry["pixels"]:
            pixels[(placed["x"] * 2 + column, placed["y"] * 2 + row)] = f'{placed["tile"]}:{zone}'
    visible = set(pixels.values())
    zones = {zone_id: zone for zone_id, zone in zones.items() if zone_id in visible}
    for zone_id, zone in zones.items():
        positions = [position for position, owner in pixels.items() if owner == zone_id]
        center_x = sum(column + .5 for column, row in positions) / len(positions)
        center_y = sum(row + .5 for column, row in positions) / len(positions)
        anchor = min(positions, key=lambda position: ((position[0] + .5 - center_x) ** 2 + (position[1] + .5 - center_y) ** 2, position))
        zone["anchor"] = [anchor[0] + .5, anchor[1] + .5]
        zone["bee"] = zone_id in player["bees"]
    return {"pixels": [[column, row, zone_id] for (column, row), zone_id in pixels.items()],
            "zones": list(zones.values()), "symbols": symbols,
            "occupied": [list(cell) for cell in sorted(occupied)]}


def score_garden(player: Dict, garden: Optional[Dict] = None) -> Dict:
    garden = garden or garden_view(player)
    pixels = {(column, row): zone_id for column, row, zone_id in garden["pixels"]}
    zones = {zone["id"]: zone for zone in garden["zones"]}
    remaining = set(pixels)
    areas = []
    while remaining:
        origin = min(remaining)
        color = zones[pixels[origin]]["color"]
        stack, region_zones, region_pixels = [origin], set(), []
        remaining.remove(origin)
        while stack:
            position = stack.pop()
            region_pixels.append(list(position))
            region_zones.add(pixels[position])
            for delta_x, delta_y in DIRECTIONS:
                neighbor = (position[0] + delta_x, position[1] + delta_y)
                if neighbor in remaining and zones[pixels[neighbor]]["color"] == color:
                    remaining.remove(neighbor)
                    stack.append(neighbor)
        bees = sum(zone_id in player["bees"] for zone_id in region_zones)
        areas.append({"color": color, "zones": sorted(region_zones), "count": len(region_zones), "bees": bees,
                      "points": len(region_zones) * (1 if color == "white" else bees), "pixels": region_pixels})
    best = {color: max((area for area in areas if area["color"] == color),
                      key=lambda area: (area["points"], area["count"], area["bees"]),
                      default={"color": color, "zones": [], "count": 0, "bees": 0, "points": 0, "pixels": []}) for color in COLORS}
    filled = {(column // 2, row // 2) for column, row in pixels}
    rows = [row for row in range(SIZE) if all((column, row) in filled for column in range(SIZE))]
    columns = [column for column in range(SIZE) if all((column, row) in filled for row in range(SIZE))]
    hives = sum(symbol["kind"] == "hive" for symbol in garden["symbols"]) + sum(zone["hive"] for zone in garden["zones"])
    webs = sum(symbol["kind"] == "web" for symbol in garden["symbols"])
    line_points = 5 * (len(rows) + len(columns))
    return {"areas": areas, "best": best, "rows": rows, "columns": columns, "line_points": line_points,
            "hives": hives, "webs": webs, "income": max(0, hives - webs),
            "total": sum(area["points"] for area in best.values()) + line_points}


def bee_options(player: Dict, tile_id: Optional[str] = None) -> List[Dict]:
    garden = garden_view(player)
    score = score_garden(player, garden)
    options = []
    for zone in garden["zones"]:
        if not zone["bee_space"] or zone["bee"] or (tile_id and zone.get("tile") != tile_id):
            continue
        area = next(area for area in score["areas"] if zone["id"] in area["zones"])
        options.append({"zone": zone["id"], "color": zone["color"], "cost": area["bees"] + 1,
                        "count": area["count"], "affordable": player["reserve"] >= area["bees"] + 1})
    return options


def _journal(state: Dict, player_id: Optional[str], text: str) -> None:
    state["journal"].append({"player_id": player_id, "season": state["season"], "text": text})


def _new_season(state: Dict) -> None:
    count = {1: 9, 2: 8, 3: 12, 4: 16}[len(state["order"])]
    state["ring"] = [{"tile": state["deck"].pop(), "bees": 0} for unused in range(count)]
    state["small"] = [{"tile": state["small_deck"].pop(), "bees": 0} for unused in range(4)]
    state.update(center=2, stage="turn", ready=[], season_moves=[], pending=None, bonus_tile=None, solo_pointer=0)


def _finish_season(state: Dict) -> None:
    incomes = {}
    scores = {}
    for player_id, player in state["players"].items():
        score = score_garden(player)
        income = score["income"] if state["season"] < 3 else 0
        player["reserve"] += income
        incomes[player_id] = {"hives": score["hives"], "webs": score["webs"], "received": income}
        scores[player_id] = score
    state["history"].append({"season": state["season"], "income": incomes, "scores": scores,
                             "moves": copy.deepcopy(state["season_moves"])})
    state["ready"] = []
    state["stage"] = "season_review" if state["season"] < 3 else "final_review"
    if state["season"] == 3:
        state["summary"] = scores
        winning = max((score["total"], state["players"][player_id]["reserve"]) for player_id, score in scores.items())
        state["winners"] = [player_id for player_id, score in scores.items()
                            if (score["total"], state["players"][player_id]["reserve"]) == winning]
        if len(state["order"]) == 1:
            total = scores[state["order"][0]]["total"]
            state["solo_level"] = next(label for threshold, label in ((50, "City Dweller"), (70, "Flower Lover"), (80, "Home Gardener"),
                                                                         (90, "Plantsman"), (100, "Master Gardener"), (float("inf"), "Horticulturist")) if total <= threshold)


def _solo_action(state: Dict) -> None:
    generator = random.Random(state["random_state"])
    coins = [generator.randrange(2) for unused in range(3)]
    state["random_state"] = generator.getrandbits(64)
    result = sum(coins)
    available = [index for index in range(4) if state["small"][(state["solo_pointer"] + index) % 4]["tile"]]
    if result == 0 and available:
        slot = (state["solo_pointer"] + available[0]) % 4
        tile = state["small"][slot]["tile"]
        state["discarded"].append(tile)
        state["small"][slot] = {"tile": None, "bees": 2}
        state["solo_pointer"] = (slot + 1) % 4
        text = f"Automa {''.join(map(str, coins))}: removed {tile} and left 2 bees."
    else:
        skipped = max(0, result - 1)
        for index in range(skipped):
            state["ring"][index % len(state["ring"])]["bees"] += 1
        target = skipped % len(state["ring"])
        selected = state["ring"][target]
        state["discarded"].append(selected["tile"])
        state["ring"] = state["ring"][target + 1:] + state["ring"][:target]
        text = f"Automa {''.join(map(str, coins))}: skipped {skipped} and removed {selected['tile']}."
    state["last_solo"] = {"coins": coins, "result": result, "text": text}
    _journal(state, None, text)
    if not state["ring"]:
        _finish_season(state)


def _finish_turn(state: Dict) -> None:
    state.update(pending=None, bonus_tile=None)
    state["turn"] = (state["turn"] + 1) % len(state["order"])
    if not state["ring"]:
        _finish_season(state)
    else:
        state["stage"] = "turn"
        if len(state["order"]) == 1:
            _solo_action(state)


def _placement_value(player: Dict, tile_id: str, placement: Dict, before: Dict) -> float:
    candidate = {**player, "placed": player["placed"] + [{"tile": tile_id, **placement}]}
    score = score_garden(candidate)
    shape = tile_geometry(tile_id, placement["rotation"])
    occupied = occupied_cells(candidate)
    filled_rows = sum((sum((column, row) in occupied for column in range(SIZE)) / SIZE) ** 3 for row in range(SIZE))
    filled_columns = sum((sum((column, row) in occupied for row in range(SIZE)) / SIZE) ** 3 for column in range(SIZE))
    potential = sum(max((area["count"] * (.35 + min(3, area["bees"]) * .12) for area in score["areas"] if area["color"] == color), default=0)
                    for color in ("red", "yellow", "blue"))
    perimeter = sum((column + delta_x, row + delta_y) not in occupied for column, row in occupied for delta_x, delta_y in DIRECTIONS)
    return ((score["total"] - before["total"]) * 1.8 + potential + (score["income"] - before["income"]) * 1.8
            + sum(zone["bee_space"] for zone in shape["zones"]) * .7 + (filled_rows + filled_columns) * 1.2 - perimeter * .035)


class FlowerFieldsGame:
    game_id = "flower_fields"
    SERVER_HOOKS = GameServerHooks(
        active_game_guard="unfinished",
        blocks_save_download=True,
        blocks_room_load=True,
        restore_for_reconnect=True,
        run_bots_on_reconnect=True,
        requires_confirmed_end_to_reopen=True,
        notify_confirmed_end=True,
    )
    min_players = 1
    max_players = 4

    @staticmethod
    def init_game(config: Optional[Dict], players: List[Dict]) -> Dict:
        if not isinstance(config, (dict, type(None))) or not Draft7Validator(CONFIG_SCHEMA).is_valid(config or {}):
            raise ValueError("Flower Fields has no setup options")
        if not 1 <= len(players) <= 4 or any(not isinstance(player.get("player_id"), str) or not player["player_id"] for player in players):
            raise ValueError("Flower Fields needs 1–4 named players")
        if len({player["player_id"] for player in players}) != len(players):
            raise ValueError("Duplicate players")
        generator = random.Random(random.getrandbits(64))
        deck = [tile["id"] for tile in CATALOG["tiles"]]
        small_deck = [tile["id"] for tile in CATALOG["small_tiles"]]
        generator.shuffle(deck)
        generator.shuffle(small_deck)
        order = [player["player_id"] for player in sorted(players, key=lambda player: player.get("seat", 0))]
        state = {"game_id": FlowerFieldsGame.game_id, "config": {}, "edition": CATALOG["edition"], "order": order,
                 "player_meta": [{key: player.get(key, index if key == "seat" else False if key == "is_bot" else player["player_id"])
                                  for key in ("player_id", "name", "seat", "is_bot")} for index, player in enumerate(players)],
                 "players": {player_id: {"reserve": 5, "placed": [], "bees": [], "discarded": []} for player_id in order},
                 "deck": deck, "small_deck": small_deck, "random_state": generator.getrandbits(64),
                 "turn": generator.randrange(len(order)), "season": 1, "revision": 0, "version": 0,
                 "history": [], "journal": [], "discarded": [], "summary": {}, "winners": [],
                 "game_over": False, "solo_pointer": 0, "last_solo": None, "solo_level": None}
        _new_season(state)
        if len(order) == 1:
            _solo_action(state)
        return state

    @staticmethod
    def active_player(state: Dict) -> Optional[str]:
        return state["order"][state["turn"]] if state["stage"] in ("turn", "place", "bonus_bee") else None

    @staticmethod
    def get_legal_actions(state: Dict, player_id: str) -> List[str]:
        if player_id not in state["players"] or state["game_over"]:
            return []
        if state["stage"] in ("season_review", "final_review"):
            return [] if player_id in state["ready"] else ["next_round" if state["stage"] == "season_review" else "confirm_end"]
        if player_id != FlowerFieldsGame.active_player(state):
            return []
        player = state["players"][player_id]
        if state["stage"] == "place":
            return ["place"] if legal_placements(player, state["pending"]) else ["discard"]
        if state["stage"] == "bonus_bee":
            return (["pollinate"] if any(option["affordable"] for option in bee_options(player, state["bonus_tile"])) else []) + ["skip"]
        actions = ["take_tile"]
        if player["reserve"] >= 2 and any(entry["tile"] for entry in state["small"]):
            actions.append("take_small")
        if state["center"] + sum(entry["bees"] for entry in state["small"]) >= 2:
            actions.append("take_bees")
        if any(option["affordable"] for option in bee_options(player)):
            actions.append("pollinate")
        return actions

    @staticmethod
    def apply_action(state: Dict, player_id: str, action: Dict, rng: Optional[random.Random] = None) -> Tuple[List[Dict], Optional[str]]:
        if not isinstance(action, dict) or not ACTION_VALIDATOR.is_valid(action):
            return [], "Invalid action"
        if any(type(action[field]) is not int for field in ("revision", "slot", "x", "y", "rotation") if field in action):
            return [], "Invalid action numbers"
        if "sources" in action and any(type(source) is not int for source in action["sources"]):
            return [], "Invalid bee sources"
        kind = action["type"]
        if set(action) != {"type", "revision"} | ACTION_FIELDS[kind]:
            return [], "Invalid action fields"
        if action["revision"] != state["revision"] or kind not in FlowerFieldsGame.get_legal_actions(state, player_id):
            return [], "This decision is no longer available"
        player = state["players"][player_id]
        if kind == "take_tile":
            index = next((index for index, entry in enumerate(state["ring"]) if entry["tile"] == action["tile"]), None)
            if index is None or index > player["reserve"]:
                return [], "Not enough bees to skip these tiles"
            for entry in state["ring"][:index]:
                entry["bees"] += 1
            selected = state["ring"][index]
            player["reserve"] += selected["bees"] - index
            state["ring"] = state["ring"][index + 1:] + state["ring"][:index]
            state.update(pending=selected["tile"], stage="place")
            _journal(state, player_id, f"Took {selected['tile']} for {index} bees and collected {selected['bees']}.")
        elif kind == "take_small":
            slot = action["slot"]
            entry = state["small"][slot]
            if entry["tile"] is None:
                return [], "Choose an available small tile"
            player["reserve"] -= 2
            state.update(pending=entry["tile"], stage="place")
            state["small"][slot] = {"tile": None, "bees": 2}
            _journal(state, player_id, f"Took {state['pending']} for 2 bees.")
        elif kind == "take_bees":
            counts = [action["sources"].count(source) for source in range(5)]
            available = [state["center"]] + [entry["bees"] for entry in state["small"]]
            if any(count > available[index] for index, count in enumerate(counts)):
                return [], "Choose exactly two available field bees"
            state["center"] -= counts[0]
            for index, entry in enumerate(state["small"]):
                entry["bees"] -= counts[index + 1]
            player["reserve"] += 2
            _journal(state, player_id, "Collected 2 bees from the field.")
            _finish_turn(state)
        elif kind == "place":
            if not can_place(player, state["pending"], action["x"], action["y"], action["rotation"]):
                return [], "Place inside the garden, touching the bottom first or an existing tile later"
            tile_id = state["pending"]
            placed = {"tile": tile_id, **{key: action[key] for key in ("x", "y", "rotation")}}
            player["placed"].append(placed)
            state["season_moves"].append({"player_id": player_id, **placed})
            state["pending"] = None
            _journal(state, player_id, f"Planted {tile_id} at {action['x'] + 1}, {action['y'] + 1}.")
            if any(option["affordable"] for option in bee_options(player, tile_id)):
                state.update(stage="bonus_bee", bonus_tile=tile_id)
            else:
                _finish_turn(state)
        elif kind == "discard":
            tile_id = state["pending"]
            player["discarded"].append(tile_id)
            state["discarded"].append(tile_id)
            state["season_moves"].append({"player_id": player_id, "tile": tile_id, "discarded": True})
            _journal(state, player_id, f"Discarded {tile_id}: no legal position.")
            _finish_turn(state)
        elif kind == "pollinate":
            options = bee_options(player, state["bonus_tile"] if state["stage"] == "bonus_bee" else None)
            option = next((option for option in options if option["zone"] == action["zone"] and option["affordable"]), None)
            if option is None:
                return [], "Choose an affordable empty bee space"
            player["reserve"] -= option["cost"]
            player["bees"].append(option["zone"])
            _journal(state, player_id, f"Pollinated {option['color']} for {option['cost']} bees.")
            _finish_turn(state)
        elif kind == "skip":
            _journal(state, player_id, "Skipped the optional bee placement.")
            _finish_turn(state)
        else:
            state["ready"].append(player_id)
            if len(state["ready"]) == len(state["players"]):
                if kind == "confirm_end":
                    state.update(stage="game_over", game_over=True)
                else:
                    state["season"] += 1
                    _new_season(state)
                    if len(state["order"]) == 1:
                        _solo_action(state)
                state["revision"] += 1
            state["version"] += 1
            return [], None
        state["revision"] += 1
        state["version"] += 1
        return [], None

    @staticmethod
    def get_public_view(state: Dict, viewer_id: str) -> Dict:
        view = {key: copy.deepcopy(state[key]) for key in ("game_id", "edition", "stage", "season", "revision", "version", "ready",
                                                           "history", "journal", "winners", "summary", "game_over", "last_solo", "solo_level")}
        view.update(you=viewer_id, size=SIZE, active_player=FlowerFieldsGame.active_player(state),
                    legal_actions=FlowerFieldsGame.get_legal_actions(state, viewer_id),
                    ring=[{**entry, "tile_data": copy.deepcopy(tile_geometry(entry["tile"]))} for entry in state["ring"]],
                    small=[{**entry, "tile_data": copy.deepcopy(tile_geometry(entry["tile"])) if entry["tile"] else None} for entry in state["small"]],
                    center=state["center"], pending=copy.deepcopy(tile_geometry(state["pending"])) if state["pending"] else None,
                    bonus_tile=state["bonus_tile"], players=[], placements=[], bee_options=[])
        for meta in state["player_meta"]:
            player = state["players"][meta["player_id"]]
            garden = garden_view(player)
            view["players"].append({**meta, **copy.deepcopy(player), "garden": garden, "score": score_garden(player, garden),
                                    "ready": meta["player_id"] in state["ready"]})
        if viewer_id == view["active_player"]:
            player = state["players"][viewer_id]
            if state["stage"] == "place":
                view["placements"] = legal_placements(player, state["pending"])
            if state["stage"] in ("turn", "bonus_bee"):
                view["bee_options"] = bee_options(player, state["bonus_tile"] if state["stage"] == "bonus_bee" else None)
        return view

    @staticmethod
    def bot_move(state: Dict, bot_id: str) -> Optional[Dict]:
        legal = FlowerFieldsGame.get_legal_actions(state, bot_id)
        if not legal:
            return None
        action = {"type": legal[0], "revision": state["revision"]}
        player = state["players"][bot_id]
        if state["stage"] in ("season_review", "final_review") or legal == ["discard"]:
            return action
        score = score_garden(player)
        options = [option for option in bee_options(player, state["bonus_tile"] if state["stage"] == "bonus_bee" else None) if option["affordable"]]
        if state["stage"] == "bonus_bee":
            if options:
                return {**action, "type": "pollinate", "zone": max(options, key=lambda option: option["count"] / option["cost"])["zone"]}
            return {**action, "type": "skip"}
        if state["stage"] == "place":
            placements = legal_placements(player, state["pending"])
            sampled = placements[::max(1, len(placements) // 55)][:65]
            best = max(sampled, key=lambda placement: _placement_value(player, state["pending"], placement, score))
            return {**action, **best, "type": "place"}
        if options:
            best = max(options, key=lambda option: option["count"] / option["cost"])
            if best["count"] >= (2 if state["season"] == 3 else 4) and (player["reserve"] >= best["cost"] + 1 or state["season"] == 3):
                return {**action, "type": "pollinate", "zone": best["zone"]}
        if "take_bees" in legal and player["reserve"] < 3:
            supplies = [state["center"]] + [entry["bees"] for entry in state["small"]]
            sources = [index for index, count in enumerate(supplies) for unused in range(count)][:2]
            return {**action, "type": "take_bees", "sources": sources}
        candidates = []
        for cost, entry in enumerate(state["ring"]):
            if cost > player["reserve"]:
                break
            candidates.append(("take_tile", entry["tile"], cost - entry["bees"], None))
        if "take_small" in legal:
            candidates.extend(("take_small", entry["tile"], 2, index) for index, entry in enumerate(state["small"]) if entry["tile"])
        ranked = []
        for kind, tile_id, cost, slot in candidates:
            placements = legal_placements(player, tile_id)
            sampled = placements[::max(1, len(placements) // 7)][:8]
            value = max((_placement_value(player, tile_id, placement, score) for placement in sampled), default=-30) - cost * .9
            ranked.append((value, kind, tile_id, slot))
        value, kind, tile_id, slot = max(ranked)
        return {**action, "type": kind, **({"tile": tile_id} if kind == "take_tile" else {"slot": slot})}

    serialize = staticmethod(copy.deepcopy)
    deserialize = staticmethod(copy.deepcopy)
