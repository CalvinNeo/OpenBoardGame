"""Frontend contract for the Agent framework.

Static checks only: the settings form, the in-room switch, the paused-agent mask
and the error dialog must stay wired to the ids, events and styles they need.
"""

import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
INDEX = (ROOT / "static/index.html").read_text(encoding="utf-8")
ROOM_JS = (ROOT / "static/room.js").read_text(encoding="utf-8")
STYLE = (ROOT / "static/style.css").read_text(encoding="utf-8")


class AgentUiContractTests(unittest.TestCase):
    def test_every_agent_element_id_exists_in_markup(self):
        ids = set(re.findall(r'getElementById\("(agent[A-Za-z]+)"\)', ROOM_JS))
        self.assertGreaterEqual(len(ids), 14)
        for element_id in sorted(ids):
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', INDEX)

    def test_mask_is_inside_the_game_panel_and_error_modal_is_top_level(self):
        game_panel = INDEX.index('<section class="panel game-panel">')
        mask = INDEX.index('id="agentMask"')
        main_end = INDEX.index("</main>")
        self.assertLess(game_panel, mask)
        self.assertLess(mask, main_end)
        # The error dialog must sit outside the container, which turns inert
        # while Settings is open.
        self.assertLess(main_end, INDEX.index('id="agentErrorModal"'))

    def test_client_uses_the_documented_events(self):
        for snippet in (
            '"agent:configure"',
            '"agent:enable"',
            '"agent:retry"',
            '"agent:remove"',
            'socket.on("agent:error"',
            "payload.restore_token = token",
            "rememberAgentRestoreToken(data.room_id, data.agent_restore_token)",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, ROOM_JS)

    def test_credentials_only_leave_through_agent_configure(self):
        sends = re.findall(r'emitAgentEvent\("agent:configure",\s*([A-Za-z]+)\(', ROOM_JS)
        self.assertEqual(len(sends), 2)
        self.assertTrue(all(name == "agentConfigurePayload" for name in sends))

    def test_agent_switch_lives_inside_the_room_panel(self):
        # The Agent is opted into per room, never through a global default.
        for gone in ('id="agentUseToggle"', 'id="agentUseLabel"', "use my Agent"):
            with self.subTest(gone=gone):
                self.assertNotIn(gone, INDEX)
        for gone in ("AGENT_USE_KEY", "agentUseEnabled", "updateAgentUseRow", "payload.agent_enabled"):
            with self.subTest(gone=gone):
                self.assertNotIn(gone, ROOM_JS)

        config_section = INDEX.index('id="gameConfigSection"')
        config_end = INDEX.index('id="roomActionStatus"', config_section)
        for element_id in ("roomAgentConfigBox", "roomAgentToggle", "roomAgentHint"):
            with self.subTest(element_id=element_id):
                position = INDEX.index(f'id="{element_id}"')
                self.assertGreater(position, config_section)
                self.assertLess(position, config_end)
                self.assertIn(f'getElementById("{element_id}")', ROOM_JS)
        for snippet in ("function updateRoomAgentRow(state)", "GAMES_WITH_OWN_AGENT_CONTROL",
                        "await setRoomAgentEnabled(wantsAgent)"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, ROOM_JS)

    def test_shared_row_skips_games_with_their_own_control(self):
        match = re.search(r"GAMES_WITH_OWN_AGENT_CONTROL = new Set\(\[(.*?)\]\)", ROOM_JS, re.S)
        self.assertIsNotNone(match)
        games = set(re.findall(r'"([a-z_]+)"', match.group(1)))
        self.assertEqual(games, {"blood_clocktower", "dare_words", "deception", "decrypto", "just_one"})
        for game_id in sorted(games):
            with self.subTest(game_id=game_id):
                js = (ROOT / f"static/games/{game_id}.js").read_text(encoding="utf-8")
                self.assertIn("window.obgRoomAgent", js)
        # 9UPPER has no Agent control of its own, so the shared row is its switch.
        nine_upper = (ROOT / "static/games/nine_upper.js").read_text(encoding="utf-8")
        self.assertNotIn("window.obgRoomAgent", nine_upper)

    def test_styles_and_asset_versions_are_wired(self):
        self.assertIn(".agent-mask {", STYLE)
        self.assertIn(".settings-agent {", STYLE)
        self.assertRegex(INDEX, r'/static/room\.js\?v=app_v\d+')
        self.assertRegex(INDEX, r'/static/style\.css\?v=app_v\d+')

    def test_agent_settings_autosave_without_buttons(self):
        # The Agent form saves itself; there is no Save or Clear button.
        for gone in ('id="agentSaveBtn"', 'id="agentClearBtn"', "Save Agent"):
            with self.subTest(gone=gone):
                self.assertNotIn(gone, INDEX)
                self.assertNotIn(gone, ROOM_JS)
        for snippet in (
            "function persistAgentForm()",
            "function scheduleAgentAutoSave()",
            "function flushAgentAutoSave()",
            'field.addEventListener("input", scheduleAgentAutoSave)',
            "flushAgentAutoSave();",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, ROOM_JS)
        self.assertIn("Saved automatically in this browser", INDEX)

    def test_allowed_models_field_is_gone(self):
        # The runtime only ever calls the chosen model, so a separate allowlist
        # had no effect beyond blocking a save.
        for gone in ('id="agentAllowedModelsInput"', "agentAllowedModelsInput", "allowed_models"):
            with self.subTest(gone=gone):
                self.assertNotIn(gone, INDEX)
                self.assertNotIn(gone, ROOM_JS)

    def test_dare_words_judge_contract(self):
        html = (ROOT / "static/games/dare_words.html").read_text(encoding="utf-8")
        js = (ROOT / "static/games/dare_words.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dare_words.css").read_text(encoding="utf-8")
        for element_id in ("dareWordsJudgeSelect", "dareWordsJudgeHint", "dareWordsJudgeSettingsBtn",
                           "dareWordsVoteActions", "dareWordsJudgeNote", "dareWordsResultReason"):
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', html)
        self.assertIn("judge_mode: selectedJudgeMode()", js)
        self.assertIn('id="dareWordsJudgeSelect"', html)
        self.assertIn('data-dw-explain="judge"', html)
        self.assertIn("  judge: {", js)
        self.assertIn(".dare-words-vote-actions[hidden]", css)
        self.assertIn("window.obgRoomAgent", js)
        self.assertIn("window.obgRoomAgent", ROOM_JS)
        self.assertIn("window.obgOnAgentSettingsChanged", js)

    def test_decrypto_agent_row_contract(self):
        js = (ROOT / "static/games/decrypto.js").read_text(encoding="utf-8")
        for element_id in ("decryptoAgentRow", "decryptoAgentToggle", "decryptoAgentHint"):
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', INDEX)
                self.assertIn(f'getElementById("{element_id}")', js)
        self.assertIn("function updateDecryptoAgentRow()", js)
        self.assertIn("updateDecryptoAgentRow();", js)
        self.assertIn("window.obgRoomAgent", js)
        self.assertIn("window.obgOnAgentSettingsChanged", js)

    def test_deception_agent_row_contract(self):
        html = (ROOT / "static/games/deception.html").read_text(encoding="utf-8")
        js = (ROOT / "static/games/deception.js").read_text(encoding="utf-8")
        for element_id in ("deceptionAgentRow", "deceptionAgentToggle", "deceptionAgentHint"):
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', html)
        for snippet in ('byId("AgentRow")', 'byId("AgentToggle")', 'byId("AgentHint")',
                        "function updateDeceptionAgentRow()", "updateDeceptionAgentRow();",
                        "window.obgRoomAgent", "window.obgOnAgentSettingsChanged"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)


if __name__ == "__main__":
    unittest.main()
