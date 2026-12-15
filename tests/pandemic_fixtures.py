"""Fixture views for tests/pandemic.browser.cjs. Run directly to print JSON."""
import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from game.pandemic import CITIES, CITY_IDS, COLORS, CUBE_SUPPLY, PandemicGame as Game

NAMES = ["Alexandria", "Benedict", "Cassandra", "Demetrius"]


def players(count):
    return [{"player_id": f"p{index}", "name": NAMES[index], "seat": index} for index in range(count)]


def base(count=2, seed=7, epidemics=4):
    return Game.init_game({"seed": seed, "epidemics": epidemics}, players(count))


def act(state, player_id, **action):
    _, error = Game.apply_action(state, player_id, {**action, "step": state["step"]})
    assert error is None, (action, error)


def initial():
    state = base(2)
    return Game.get_public_view(state, "p0")


def midgame():
    state = base(4, seed=21, epidemics=5)
    state["turn_number"] = 7
    state["epidemics"] = 3
    state["outbreaks"] = 3
    for city_id, amount in {"chicago": 3, "tokyo": 2, "delhi": 3, "sao_paulo": 1, "london": 2, "sydney": 3}.items():
        color = CITIES[city_id]["color"]
        state["supply"][color] -= amount - state["cubes"][city_id].get(color, 0)
        state["cubes"][city_id][color] = amount
    state["cubes"]["chicago"]["yellow"] = 2
    state["supply"]["yellow"] -= 2
    state["stations"] = ["atlanta", "chicago", "london", "tokyo"]
    state["cures"]["blue"] = True
    state["cures"]["yellow"] = True
    state["quiet_night"] = True
    state["players"]["p0"]["role"] = "dispatcher"
    state["players"]["p0"]["location"] = "chicago"
    state["players"]["p0"]["hand"] = ["chicago", "tokyo", "london", "airlift", "madrid"]
    state["players"]["p1"]["role"] = "medic"
    state["players"]["p1"]["location"] = "chicago"
    state["players"]["p1"]["hand"] = ["chicago", "paris", "essen", "milan", "st_petersburg", "one_quiet_night"]
    state["players"]["p2"]["role"] = "contingency_planner"
    state["players"]["p2"]["location"] = "tokyo"
    state["players"]["p2"]["hand"] = ["tokyo", "osaka", "seoul", "beijing"]
    state["players"]["p2"]["stored"] = "resilient_population"
    state["players"]["p3"]["role"] = "scientist"
    state["players"]["p3"]["location"] = "london"
    state["players"]["p3"]["hand"] = ["london", "madrid", "paris", "essen", "government_grant", "forecast"]
    return Game.get_public_view(state, "p0")


def tour():
    """A tidy mid-game position used for the annotated Help screenshots."""
    state = base(2, seed=5, epidemics=4)
    state["cubes"] = {city_id: {} for city_id in CITY_IDS}
    state["supply"] = {color: CUBE_SUPPLY for color in COLORS}
    state["infection_discard"] = ["washington", "tokyo"]
    for city_id, amount in {"chicago": 2, "atlanta": 1, "washington": 3, "tokyo": 2}.items():
        color = CITIES[city_id]["color"]
        state["cubes"][city_id][color] = amount
        state["supply"][color] -= amount
    state["stations"] = ["atlanta", "chicago"]
    yellow = [city_id for city_id in CITY_IDS if CITIES[city_id]["color"] == "yellow"]
    state["players"]["p0"].update(role="dispatcher", location="chicago", hand=yellow[:5] + ["airlift"])
    state["players"]["p1"].update(role="medic", location="atlanta", hand=["paris", "madrid", "one_quiet_night"])
    return Game.get_public_view(state, "p0")


def tour_build():
    """A position where the active player can build a research station in the current city."""
    state = base(2, seed=5, epidemics=4)
    state["cubes"] = {city_id: {} for city_id in CITY_IDS}
    state["supply"] = {color: CUBE_SUPPLY for color in COLORS}
    state["stations"] = ["atlanta", "chicago"]
    state["players"]["p0"].update(role="researcher", location="montreal", hand=["montreal", "tokyo", "resilient_population"])
    return Game.get_public_view(state, "p0")


def review():
    state = base(2)
    state["cubes"]["chicago"] = {"blue": 3}
    state["supply"]["blue"] -= 3
    act(state, "p0", type="end_turn")
    return Game.get_public_view(state, "p0")


def discard():
    state = base(2)
    state["players"]["p0"]["hand"] = list(CITY_IDS[:9])
    state["phase"] = "discard"
    state["pending"] = {"type": "discard", "player": "p0", "resume": "infect"}
    return Game.get_public_view(state, "p0")


def forecast():
    state = base(2)
    state["players"]["p0"]["hand"] = ["forecast", "chicago", "tokyo"]
    act(state, "p0", type="event", card="forecast")
    return Game.get_public_view(state, "p0")


def victory():
    state = base(2)
    for color in ("blue", "yellow", "black"):
        state["cures"][color] = True
    red = [city_id for city_id in CITY_IDS if CITIES[city_id]["color"] == "red"]
    state["players"]["p0"]["hand"] = red[:5]
    act(state, "p0", type="cure", cards=red[:5])
    return Game.get_public_view(state, "p0")


def defeat():
    state = base(2)
    state["outbreaks"] = 7
    state["cubes"]["tokyo"] = {"red": 3}
    state["supply"]["red"] -= 3
    state["quiet_night"] = False
    state["player_deck"] = ["lima", "santiago"]
    state["infection_deck"] = ["lima", "santiago", "tokyo"]
    act(state, "p0", type="end_turn")
    return Game.get_public_view(state, "p0")


print(json.dumps({
    "initial": initial(), "midgame": midgame(), "tour": tour(), "tour_build": tour_build(), "review": review(), "discard": discard(),
    "forecast": forecast(), "victory": victory(), "defeat": defeat(),
}))
