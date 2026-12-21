"""Frontend contract for the Agent framework.

Static checks only: the settings form, the room toggle, the paused-agent mask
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
        self.assertGreaterEqual(len(ids), 15)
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
            "payload.agent_enabled = true",
            "payload.restore_token = token",
            "rememberAgentRestoreToken(data.room_id, data.agent_restore_token)",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, ROOM_JS)

    def test_credentials_only_leave_through_agent_configure(self):
        sends = re.findall(r'emitAgentEvent\("agent:configure",\s*([A-Za-z]+)\(', ROOM_JS)
        self.assertEqual(len(sends), 2)
        self.assertTrue(all(name == "agentConfigurePayload" for name in sends))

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
