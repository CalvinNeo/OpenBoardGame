"""Real public views for the Royale browser regression checks."""
import copy
import json
import random
from unittest.mock import patch

from game.las_vegas import LasVegasGame as Game
from game import las_vegas_royale as royale


def views():
    random.seed(71)
    players = [{"player_id": f"p{i}", "seat": i, "name": name} for i, name in enumerate(
        ["Calvin", "Mira", "Kai", "Jun", "LongPlayerName<&>" * 5])]
    state = Game.init_game({"edition": "royale"}, players)
    state.update(current_turn="p0", start_player="p0")
    result = {"initial": Game.get_public_view(state, "p0")}
    for i, die in enumerate(royale._pieces(state, "p0")):
        die["face"] = 1 if i == 7 else i % 6 + 1
    state.update(phase="place", roll_ids=[d["id"] for d in royale._pieces(state, "p0")])
    state["closed_casino"] = 6
    state["casinos"][1]["gray_dice"] = 3
    result["playing"] = Game.get_public_view(state, "p0")
    result["spectator"] = Game.get_public_view(state, "visitor")
    ids = list(royale.TILE_NAMES)
    for i in range(0, len(ids), 3):
        sample = copy.deepcopy(state)
        sample["tiles"] = [royale._new_tile(tile_id, face) for face, tile_id in enumerate(ids[i:i + 3], 1)]
        result[f"tiles{i}"] = Game.get_public_view(sample, "p0")
    for tile_id in ids:
        sample = copy.deepcopy(state)
        sample.update(tiles=[royale._new_tile(tile_id, 1), royale._new_tile("pay_day", 2),
                             royale._new_tile("high_five", 3)], pending=None, queue=[], closed_casino=None)
        sample["casinos"][3]["gray_dice"] = 2
        placed = royale._pieces(sample, "p0")[0]
        royale._move(sample, placed, "casino:1", 1)
        if tile_id == "my_choice":
            royale._ask(sample, "my_choice", "p0", 1,
                        [royale._option(str(n), f"选择 {n}", number=n) for n in range(1, 7)],
                        rolled=sample["roll_ids"], placed=[placed["id"]])
        else:
            royale._activate(sample, 1, "p0", sample["roll_ids"], [placed["id"]])
            royale._drain(sample)
        if sample["pending"]:
            actor = sample["pending"]["actor"]
            result[tile_id] = Game.get_public_view(sample, actor)
            if tile_id == "lucky_punch":
                Game.apply_action(sample, actor, {"type": "royale_choose", "round": 1, "turn": 1,
                                                 "decision": sample["pending"]["id"], "option": "3"})
                result["lucky_guess"] = Game.get_public_view(sample, "p1")
                result["lucky_waiting"] = Game.get_public_view(sample, "p0")
    sample = copy.deepcopy(state)
    sample.update(tiles=[royale._new_tile("black_box", 1)], closed_casino=None, pending=None, queue=[])
    die = royale._pieces(sample, "p0")[0]
    royale._move(sample, die, "casino:1", 1)
    royale._begin_settlement(sample)
    royale._drain(sample)
    result["black_split"] = Game.get_public_view(sample, "p1")
    result["black_waiting"] = Game.get_public_view(sample, "p0")
    Game.apply_action(sample, "p1", {"type": "royale_choose", "round": 1, "turn": 1,
                                    "decision": sample["pending"]["id"], "option": "7"})
    result["black_pick"] = Game.get_public_view(sample, "p0")
    Game.apply_action(sample, "p0", {"type": "royale_choose", "round": 1, "turn": 1,
                                    "decision": sample["pending"]["id"], "option": "0"})
    result["settled"] = Game.get_public_view(sample, "p0")
    sample["round"] = 3
    for pid in sample["turn_order"]:
        Game.apply_action(sample, pid, {"type": "next_round", "round": 3})
    result["final"] = Game.get_public_view(sample, "p0")
    crowded = Game.init_game({"edition": "royale"}, players)
    crowded.update(current_turn="p0", start_player="p0", tiles=[
        royale._new_tile("nice_dice", 1), royale._new_tile("handicap", 2),
        royale._new_tile("double_down", 3),
    ])
    for index, participant in enumerate(players):
        for offset, die in enumerate(royale._pieces(crowded, participant["player_id"])[:6]):
            face = (index + offset) % 6 + 1
            royale._move(crowded, die, f"casino:{face}", face)
    royale._move(crowded, royale._pieces(crowded, "p4", "supply")[0], "nice:6", 6)
    crowded["players"]["p0"]["banknotes"] = [40000] * 8 + [60000] * 4
    result["crowded"] = Game.get_public_view(crowded, "p0")
    sample = Game.init_game({"edition": "royale"}, players)
    sample.update(current_turn="p0", start_player="p0", tiles=[royale._new_tile("power_play", 1)])
    royale._move(sample, royale._pieces(sample, "p0")[0], "casino:1", 1)
    sample["tiles"][0]["owner"] = "p0"
    result["power_ready"] = Game.get_public_view(sample, "p0")
    Game.apply_action(sample, "p0", {"type": "royale_power", "round": 1, "turn": 1})
    result["power"] = Game.get_public_view(sample, "p0")
    sample["pending"] = None
    royale._ask(sample, "manipulate", "p0", 1, royale._manipulate_options(sample, "p0"))
    result["manipulate"] = Game.get_public_view(sample, "p0")
    sample = Game.init_game({"edition": "royale"}, players)
    sample.update(current_turn="p0", start_player="p0", tiles=[royale._new_tile("prime_time", 1)])
    royale._move(sample, royale._pieces(sample, "p0")[0], "casino:1", 1)
    for die in royale._pieces(sample, "p1")[:2]:
        royale._move(sample, die, "casino:2", 2)
    with patch.object(royale.random, "randint", return_value=2):
        royale._begin_settlement(sample)
        royale._drain(sample)
    result["prime_time"] = Game.get_public_view(sample, "p0")
    sample = Game.init_game({"edition": "royale"}, players)
    sample.update(current_turn="p0", start_player="p0", tiles=[royale._new_tile("my_choice", 1),
                  royale._new_tile("pay_day", 2), royale._new_tile("high_five", 3)])
    royale._move(sample, royale._pieces(sample, "p0")[0], "casino:1", 1)
    with patch.object(royale.random, "randint", side_effect=[4, 6]):
        royale._activate(sample, 1, "p0", [], [])
    for number, key in ((4, "activate_other"), (6, "golden")):
        choice = copy.deepcopy(sample)
        Game.apply_action(choice, "p0", {"type": "royale_choose", "round": 1, "turn": 1,
                                        "decision": choice["pending"]["id"], "option": str(number)})
        result[key] = Game.get_public_view(choice, "p0")
    sample = copy.deepcopy(state)
    for die in royale._pieces(sample, "p0"):
        die["face"] = 6
    result["free_pass"] = Game.get_public_view(sample, "p0")
    income = Game.init_game({"edition": "royale"}, players)
    income.update(current_turn="p0", start_player="p0", tiles=[
        royale._new_tile("pay_day", 1), royale._new_tile("bad_luck", 2),
        royale._new_tile("high_five", 3),
    ])
    for _ in range(2):
        income.update(current_turn="p0", phase="roll")
        Game.apply_action(income, "p0", {"type": "roll", "round": 1, "turn": income["turn"]})
        Game.apply_action(income, "p0", {"type": "royale_pass", "round": 1, "turn": income["turn"]})
    for index, die in enumerate(royale._pieces(income, "p0")):
        face = 1 if index < 3 else 3
        royale._move(income, die, f"casino:{face}", face)
    for _ in range(2):
        royale._activate(income, 1, "p0", [], [])
    royale._activate(income, 3, "p0", [], [])
    for pid, count in (("p1", 2), ("p2", 1)):
        for die in royale._pieces(income, pid)[:count]:
            royale._move(income, die, "casino:6", 6)
    for pid in ("p3", "p4"):
        royale._move(income, royale._pieces(income, pid)[0], "casino:2", 2)
    royale._begin_settlement(income)
    royale._drain(income)
    result["income_breakdown"] = Game.get_public_view(income, "p0")
    result["income_spectator"] = Game.get_public_view(income, "visitor")
    result["legacy_income"] = copy.deepcopy(result["income_breakdown"])
    for row in result["legacy_income"]["round_summary"]["earnings"]:
        row.pop("adjustments")
    Game.apply_action(income, "p0", {"type": "next_round", "round": 1})
    result["income_waiting"] = Game.get_public_view(income, "p0")
    for edition, config in (("classic", {}), ("neutral", {"neutral_dice": True})):
        sample = Game.init_game(config, players[:3])
        sample["current_turn"] = "p0"
        result[f"{edition}_initial"] = Game.get_public_view(sample, "p0")
        Game.apply_action(sample, "p0", {"type": "roll", "round": 1, "turn": 1})
        result[f"{edition}_playing"] = Game.get_public_view(sample, "p0")
        for _ in range(300):
            if sample["phase"] == "round_end":
                break
            actor = sample["current_turn"]
            Game.apply_action(sample, actor, Game.bot_move(sample, actor))
        result[f"{edition}_settled"] = Game.get_public_view(sample, "p0")
    return result


if __name__ == "__main__":
    print(json.dumps(views()))
