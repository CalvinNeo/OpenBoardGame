"""Static contract for the CABO panel layout.

The game body must live directly inside the shared Game panel (no second frame
or private toolbar), the panel title must carry the game name, and Help /
Explain must be owned by the shared panel header.
"""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


class CaboUiContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = read("static/games/cabo.html")
        cls.script = read("static/games/cabo.js")
        cls.index = read("static/index.html")
        assets = json.JSONDecoder().raw_decode(
            read("static/game_assets.js").split("const GAME_ASSETS = ", 1)[1]
        )[0]
        cls.assets = assets["cabo"]

    def panel_markup(self):
        match = re.search(
            r'<template data-game-target="caboPanel"[^>]*>(.*?)</template>',
            self.html,
            re.S,
        )
        self.assertIsNotNone(match, "caboPanel template is missing")
        return match.group(1)

    def test_shared_header_owns_help_and_explain(self):
        self.assertIn('<template data-game-target="caboHeaderActions"', self.html)
        self.assertIn('id="caboHelpBtn"', self.html)
        self.assertIn('id="caboExplainBtn"', self.html)
        self.assertIn('id="caboHeaderActions"', self.index)
        self.assertEqual(self.assets.get("header"), "showCaboHeaderActions")
        self.assertIn("window.showCaboHeaderActions", self.script)

    def test_game_name_replaces_the_default_title(self):
        title = self.assets.get("panelTitle") or ""
        self.assertTrue(title.strip(), "cabo must set panelTitle")
        self.assertIn("cabo", title.lower())

    def test_panel_has_no_private_toolbar_or_duplicate_title(self):
        panel = self.panel_markup()
        self.assertNotIn("cabo-toolbar", panel)
        self.assertNotIn("cabo-tools", panel)
        self.assertIsNone(
            re.search(r"<h[1-3][^>]*>\s*(?:\U0001f0cf\s*)?Cabo\s*</h[1-3]>", panel, re.I),
            "the panel must not repeat the game name as its own heading",
        )
        for button_id in ("caboHelpBtn", "caboExplainBtn"):
            self.assertNotIn(f'id="{button_id}"', panel)

    def test_panel_keeps_the_ids_the_script_binds(self):
        panel = self.panel_markup()
        for element_id in (
            "phaseLabel",
            "roundLabel",
            "turnLabel",
            "deckCount",
            "caboBy",
            "caboLeft",
            "pendingChoice",
            "caboChoiceHint",
            "clearSelection",
            "handSlots",
            "lastDrawn",
            "discardDrawnBtn",
            "discardTop",
            "peekBtn",
            "drawDeckBtn",
            "replaceBtn",
            "callCaboBtn",
            "choiceBtn",
            "skipChoiceBtn",
            "nextRoundBtn",
            "gamePlayers",
        ):
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', panel)


if __name__ == "__main__":
    unittest.main()
