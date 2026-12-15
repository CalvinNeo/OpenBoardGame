"""Generate the Pandemic map layout from hand-authored board data and Natural Earth land.

Usage: python scripts/gen_pandemic_map.py [--source tmp/pandemic/ne_110m_land.geojson]

Reads  game/assets/pandemic/board.json   (hand-authored rules data: cities, links, roles, events)
Writes game/assets/pandemic/layout.json  (projected city positions, link geometry, land polygons)
       static/games/pandemic_world.js    (land polygons for the browser, loaded before pandemic.js)

Natural Earth 1:110m land is public domain (naturalearthdata.com). The raw GeoJSON is a build
input only and is kept under the ignored tmp/ directory.
"""
import json
import math
import sys
import urllib.request
from pathlib import Path
from typing import Dict, List, Tuple

ROOT = Path(__file__).resolve().parent.parent
BOARD_PATH = ROOT / "game" / "assets" / "pandemic" / "board.json"
LAYOUT_PATH = ROOT / "game" / "assets" / "pandemic" / "layout.json"
WORLD_JS_PATH = ROOT / "static" / "games" / "pandemic_world.js"
DEFAULT_SOURCE = ROOT / "tmp" / "pandemic" / "ne_110m_land.geojson"
SOURCE_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson"

# Equirectangular crop. The board keeps the populated latitudes and drops Antarctica.
LON_MIN, LON_MAX = -140.0, 170.0
LAT_MAX, LAT_MIN = 72.0, -48.0
WIDTH = 1000.0
SCALE = WIDTH / (LON_MAX - LON_MIN)
HEIGHT = round((LAT_MAX - LAT_MIN) * SCALE)

# Stylised nudges (map units) so that crowded regions stay readable on a phone. The real
# board is not geographically exact either; these keep every pair of cities apart.
NUDGES: Dict[str, Tuple[float, float]] = {
    "montreal": (-14, -16), "new_york": (8, 0), "washington": (-18, 14), "atlanta": (-30, 22),
    "miami": (6, 6), "los_angeles": (6, 16), "chicago": (-10, -4), "mexico_city": (-6, 8), "london": (-10, -14), "paris": (-12, 10),
    "essen": (16, -10), "milan": (14, 12), "madrid": (-16, 10), "algiers": (-4, 16),
    "moscow": (6, 6), "tehran": (8, -6), "riyadh": (6, 10), "mumbai": (-12, 12),
    "shanghai": (-10, 6), "taipei": (6, 16), "hong_kong": (-8, 12), "manila": (8, 16),
    "osaka": (-13, 22), "ho_chi_minh_city": (14, 12),
}

# Links that cross the Pacific wrap around the map edge instead of cutting across the board.
WRAP_LINKS = {frozenset(pair) for pair in (("san_francisco", "tokyo"), ("san_francisco", "manila"), ("los_angeles", "sydney"))}

MIN_CITY_DISTANCE = 30.0
SIMPLIFY_TOLERANCE = 0.7
MIN_LAND_AREA = 10.0


def project(lon: float, lat: float) -> Tuple[float, float]:
    return ((lon - LON_MIN) * SCALE, (LAT_MAX - lat) * SCALE)


def _perpendicular_distance(point: Tuple[float, float], start: Tuple[float, float], end: Tuple[float, float]) -> float:
    if start == end:
        return math.hypot(point[0] - start[0], point[1] - start[1])
    dx, dy = end[0] - start[0], end[1] - start[1]
    length = math.hypot(dx, dy)
    return abs(dx * (start[1] - point[1]) - (start[0] - point[0]) * dy) / length


def simplify(points: List[Tuple[float, float]], tolerance: float) -> List[Tuple[float, float]]:
    """Douglas-Peucker simplification for an open polyline."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        worst, index = 0.0, -1
        for cursor in range(first + 1, last):
            distance = _perpendicular_distance(points[cursor], points[first], points[last])
            if distance > worst:
                worst, index = distance, cursor
        if worst > tolerance and index > 0:
            keep[index] = True
            stack.append((first, index))
            stack.append((index, last))
    return [point for point, flag in zip(points, keep) if flag]


def polygon_area(points: List[Tuple[float, float]]) -> float:
    total = 0.0
    for index in range(len(points)):
        x1, y1 = points[index]
        x2, y2 = points[(index + 1) % len(points)]
        total += x1 * y2 - x2 * y1
    return abs(total) / 2


def load_land(source: Path) -> List[List[Tuple[float, float]]]:
    if not source.exists():
        source.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(SOURCE_URL, timeout=60) as response:
            source.write_bytes(response.read())
    data = json.loads(source.read_text(encoding="utf-8"))
    polygons: List[List[Tuple[float, float]]] = []
    for feature in data["features"]:
        geometry = feature["geometry"]
        rings = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
        for ring in rings:
            outer = ring[0]
            if max(point[1] for point in outer) < LAT_MIN:
                continue  # Antarctica and sub-Antarctic islands
            projected = []
            for lon, lat in outer:
                x, y = project(lon, lat)
                projected.append((min(max(x, 0.0), WIDTH), min(max(y, 0.0), HEIGHT)))
            simplified = simplify(projected, SIMPLIFY_TOLERANCE)
            if len(simplified) >= 4 and polygon_area(simplified) >= MIN_LAND_AREA:
                polygons.append(simplified)
    return polygons


def build_layout(board: Dict, land: List[List[Tuple[float, float]]]) -> Dict:
    cities = {}
    for city in board["cities"]:
        x, y = project(city["lon"], city["lat"])
        dx, dy = NUDGES.get(city["id"], (0, 0))
        cities[city["id"]] = {"x": round(x + dx, 1), "y": round(y + dy, 1)}
    ids = list(cities)
    closest = min(
        (math.hypot(cities[a]["x"] - cities[b]["x"], cities[a]["y"] - cities[b]["y"]), a, b)
        for index, a in enumerate(ids) for b in ids[index + 1:]
    )
    if closest[0] < MIN_CITY_DISTANCE:
        raise SystemExit(f"cities too close: {closest[1]} and {closest[2]} are {closest[0]:.1f} apart")
    links = []
    for first, second in board["links"]:
        a, b = cities[first], cities[second]
        if frozenset((first, second)) in WRAP_LINKS:
            west, east = (a, b) if a["x"] < b["x"] else (b, a)
            links.append({"a": first, "b": second, "wrap": True,
                          "west": {"x": west["x"], "y": west["y"], "exit": [0.0, round(west["y"] - 6, 1)]},
                          "east": {"x": east["x"], "y": east["y"], "exit": [WIDTH, round(east["y"] - 6, 1)]}})
        else:
            links.append({"a": first, "b": second, "wrap": False})
    return {
        "width": WIDTH, "height": HEIGHT, "cities": cities, "links": links,
        "land": [[[round(x, 1), round(y, 1)] for x, y in polygon] for polygon in land],
        "source": "Natural Earth 1:110m land (public domain), simplified and cropped",
    }


def main() -> None:
    source = Path(sys.argv[sys.argv.index("--source") + 1]) if "--source" in sys.argv else DEFAULT_SOURCE
    board = json.loads(BOARD_PATH.read_text(encoding="utf-8"))
    land = load_land(source)
    layout = build_layout(board, land)
    LAYOUT_PATH.write_text(json.dumps(layout, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    browser_data = {
        "width": layout["width"], "height": layout["height"], "land": layout["land"],
        "cities": [{"id": city["id"], "name": city["name"], "name_zh": city["name_zh"], "color": city["color"],
                    **layout["cities"][city["id"]]} for city in board["cities"]],
        "links": layout["links"], "colors": board["colors"], "roles": board["roles"], "events": board["events"],
    }
    WORLD_JS_PATH.write_text(
        "// Generated by scripts/gen_pandemic_map.py: map geometry (Natural Earth 1:110m land, public domain)\n"
        "// plus the static board data from game/assets/pandemic/board.json. Do not edit by hand.\n"
        "window.PANDEMIC_WORLD = " + json.dumps(browser_data, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    points = sum(len(polygon) for polygon in layout["land"])
    print(f"layout: {len(layout['cities'])} cities, {len(layout['links'])} links, "
          f"{len(layout['land'])} land polygons, {points} points, {LAYOUT_PATH.stat().st_size} bytes")


if __name__ == "__main__":
    main()
