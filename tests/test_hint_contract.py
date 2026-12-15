"""Static contract checks for the shared Hint dialog (designs/task226.md).

Every game that offers a Hint button must render it through window.obgCreateHint,
must not ship its own hint dialog markup or language buttons, and the shared
widget must stay loaded and styled.

Run: python -m unittest tests.test_hint_contract
"""
import json
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAMES_DIR = os.path.join(ROOT, "static", "games")
ASSETS = os.path.join(ROOT, "static", "game_assets.js")
INDEX = os.path.join(ROOT, "static", "index.html")

HINT_BUTTON = re.compile(r'id="(\w+)HintBtn"')
HINT_DIALOG = re.compile(r'<dialog[^>]*id="\w*[Hh]int\w*"')
HINT_LANG_BUTTONS = re.compile(r"data-[\w-]*hint-lang|data-[\w-]*hint-language")


def _read(path):
    if not os.path.exists(path):
        return ""
    with open(path, encoding="utf-8", errors="ignore") as handle:
        return handle.read()


def game_assets():
    source = _read(ASSETS).split("const GAME_ASSETS = ", 1)[1]
    return json.JSONDecoder().raw_decode(source)[0]


def script(game_id):
    return _read(os.path.join(GAMES_DIR, game_id + ".js"))


def markup(game_id):
    return _read(os.path.join(GAMES_DIR, game_id + ".html"))


def hint_games():
    """Games with a Hint button, whether the button lives in the game markup or in index.html."""
    assets = game_assets()
    found = set()
    for game_id in assets:
        if HINT_BUTTON.search(markup(game_id)) or HINT_BUTTON.search(script(game_id)):
            found.add(game_id)
    panels = {game.get("panel"): game_id for game_id, game in assets.items() if game.get("panel")}
    for prefix in HINT_BUTTON.findall(_read(INDEX)):
        game_id = panels.get(prefix + "Panel")
        if game_id:
            found.add(game_id)
    return sorted(found)


def hint_config(source):
    """Return the object literal passed to obgCreateHint, if it is inline."""
    call = source.find("obgCreateHint(")
    if call < 0:
        return ""
    start = source.find("{", call)
    depth = 0
    for cursor in range(start, len(source)):
        char = source[cursor]
        if char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                return source[start:cursor + 1]
    return ""


class HintContractTest(unittest.TestCase):
    def test_shared_widget_is_loaded_and_styled(self):
        shared = _read(os.path.join(GAMES_DIR, "shared_help.js"))
        self.assertIn("window.obgCreateHint = obgCreateHint", shared)
        self.assertIn("shared_help.js", _read(INDEX))
        self.assertIn(".obg-hint-dialog", _read(os.path.join(ROOT, "static", "style.css")))

    def test_some_game_offers_hint(self):
        self.assertTrue(hint_games(), "no game has a Hint button")

    def test_hint_buttons_use_the_shared_widget(self):
        for game_id in hint_games():
            with self.subTest(game=game_id):
                self.assertIn("obgCreateHint(", script(game_id), "Hint is not rendered by the shared widget")

    def test_hint_config_declares_game_and_render(self):
        for game_id in hint_games():
            with self.subTest(game=game_id):
                config = hint_config(script(game_id))
                self.assertIn("gameId", config)
                self.assertIn("render", config)

    def test_no_bespoke_hint_dialog_or_language_buttons_left(self):
        for game_id in hint_games():
            with self.subTest(game=game_id):
                html = markup(game_id)
                self.assertIsNone(HINT_DIALOG.search(html), "game still ships its own hint dialog markup")
                self.assertIsNone(HINT_LANG_BUTTONS.search(html), "game still ships its own hint language buttons")


if __name__ == "__main__":
    unittest.main()
