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
        self.assertEqual(len(sends), 3)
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
        self.assertEqual(
            games,
            {"black_stories", "blood_clocktower", "dare_words", "deception", "decrypto", "dnd_starter_set", "gloomhaven", "guandan", "just_one", "mysterum", "things_in_rings"},
        )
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

    def test_dnd_starter_set_agent_dm_contract(self):
        html = (ROOT / "static/games/dnd_starter_set.html").read_text(encoding="utf-8")
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        self.assertIn('data-game-target="dndStarterSetConfigBox"', html)
        for element_id in ("dndStarterSetAdventureSelect", "dndStarterSetAdventureHint",
                             "dndStarterSetDmSelect", "dndStarterSetDmHint", "dndStarterSetAgentSettingsBtn"):
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', html)
        self.assertIn('id="dndStarterSetConfigBox"', INDEX)
        self.assertIn('<option value="phandelver"', html)
        self.assertIn('id="dndStarterSetAdventureSelect"', html)
        for snippet in ('getElementById("dndStarterSetConfigBox")',
                        'getElementById("dndStarterSetDmSelect")',
                        'getElementById("dndStarterSetAdventureSelect")',
                        "window.getDndStarterSetConfig = () => ({ dm_mode: selectedDmMode(), adventure: selectedAdventure() })",
                        "view.scene===view.shop",
                        "window.updateDndStarterSetConfigUI = updateDndStarterSetConfigUI",
                        "window.obgRoomAgent", "window.obgOnAgentSettingsChanged",
                        "say_form"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        # DM suggestions become buttons that fill the message box without ever
        # taking focus, so a tap never opens the on-screen keyboard. They sit
        # in the chip row with no group heading of their own.
        self.assertIn("data-dnd-option", js)
        self.assertIn("view.dm_options", js)
        self.assertIn('getElementById("dndSayText")?.blur()', js)
        self.assertNotIn("box?.focus", js)
        self.assertIn(".dnd-chip.dnd-option", css)
        for gone in ("DM 建议的下一步", "OPTION_GROUP", "dnd-options", "dnd-quick-label"):
            with self.subTest(gone=gone):
                self.assertNotIn(gone, js)
        # Plot items the DM hands over are registered and shown in the inventory.
        for snippet in ('send({type:"item_add",name,text})', '{type:"item_remove",id:row.id}',
                        "view.items", 'toolButton("🎒","物品","items","inventory")', "dndItemName"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        # Start waits for the room's Agent while Agent DM is chosen, and the
        # room can report why the settings were not accepted.
        self.assertIn("window.obgRoomStartBlocker", js)
        self.assertIn("window.obgRoomStartBlocker", ROOM_JS)
        self.assertIn("configure: configureRoomAgent", ROOM_JS)
        self.assertIn("localConfigIssue", ROOM_JS)
        for snippet in (".dnd-say", ".dnd-log-row.is-chat", ".dnd-log-row.is-narration"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)
        shared = (ROOT / "static/games/shared.js").read_text(encoding="utf-8")
        self.assertIn("window.getDndStarterSetConfig", shared)
        self.assertIn("window.updateDndStarterSetConfigUI", shared)

    def test_dnd_starter_set_body_has_no_nested_frame_and_header_stays_on_one_line(self):
        assets = (ROOT / "static/game_assets.js").read_text(encoding="utf-8")
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        # The shared Game panel carries the game name and the theme.
        self.assertIn('"panelTitle": "🐉 边陲英雄"', assets)
        self.assertIn('.game-panel[data-game-theme="dnd_starter_set"]', css)
        # The game body sits directly in the panel: no frame, no second banner.
        self.assertNotIn('class="dnd-banner"', js)
        self.assertIn(".dnd-surface { overflow-wrap:anywhere; }", css)
        # Name, Reconnect and Help never wrap; the name truncates first.
        self.assertIn(
            '.game-panel[data-game-theme="dnd_starter_set"] > .panel-header { flex-wrap:nowrap;',
            css,
        )
        self.assertIn(
            '.game-panel[data-game-theme="dnd_starter_set"] .game-panel-title h2 { min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;',
            css,
        )
        self.assertIn("#dndStarterSetHeaderActions { flex:0 0 auto; flex-wrap:nowrap;", css)

    def test_dnd_starter_set_exploration_has_one_message_entry(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        # Quick buttons only fill the message box and ride along as an intent.
        for snippet in ("data-dnd-quick", "const quickChip", "pendingQuick=q;drafts.dndSayText=q.text",
                        "action.intent=quick.intent",
                        'intent:"travel",scene:r.id,text:`我们前往【${r.name}】。`',
                        'label:`→ ${r.name}${r.complete?" ✓":""}`',
                        'key:"travel",cls:"dnd-place"',
                        "给 DM 发消息"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        # Route buttons in the scene column exist only for a human DM.
        self.assertIn('${view.is_dm ? `<div class="dnd-routes">', js)
        # The region indicator is no longer a row of look-alike buttons.
        self.assertNotIn('class="dnd-region ${view.scene_info.region===id ? "is-here" : ""}" data-dnd-explain="travel"', js)
        for snippet in (".dnd-chip", ".dnd-quick {", ".dnd-region-label", ".dnd-chip.dnd-place"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)
        # The rules engine runs the intent; the Agent is told not to repeat it.
        for snippet in ("def _say_intent", "_SAY_INTENTS", '"applied_intent"', "already moved the party"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, py)

    def test_dnd_starter_set_status_tools_and_panels_contract(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        # Gold, the main quest, the inventory, the character sheets and the
        # full log share one row in the status bar and open dialog panels.
        for snippet in ("const statusTools =", 'data-dnd-panel="${kind}"', "function questPanel()",
                        "function itemsPanel()", "const heroPanel =", "function logPanel()",
                        "function openPanel(kind, trigger)", "dialog.showModal()", "const LOG_BLOCK = 40;",
                        'data-dnd-log-nav="prev"', 'data-dnd-log-nav="next"', 'data-dnd-log-nav="last"',
                        "${statusTools()}", 'data-dnd-panel="log"', "view.visited_scenes"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        # The page itself no longer carries the long log or the character cards.
        for gone in ('data-dnd-detail="history"', "${heroCards()}<details", "dnd-quick-group", 'class="dnd-goal"'):
            with self.subTest(gone=gone):
                self.assertNotIn(gone, js)
        # The engine keeps the whole log (within its cap) and says what is not kept.
        for snippet in ("_HISTORY_LIMIT = 1000", 'history_total=int(state["log_seq"])',
                        'history_dropped=max(0, int(state["log_seq"]) - len(state["history"]))',
                        "visited_scenes=[{"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, py)
        self.assertIn('dm_options=list(state.get("dm_options", []))', py)
        for snippet in (".dnd-status-tools", ".dnd-panel .dnd-status .dnd-tool", ".dnd-tool-text { display:none; }",
                        ".dnd-log-nav {", ".dnd-item-list", ".dnd-quest-list", ".dnd-say-row"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)
        for gone in (".dnd-quick-label", ".dnd-goal {", ".dnd-quick-group"):
            with self.subTest(gone=gone):
                self.assertNotIn(gone, css)

    def test_dnd_starter_set_combat_layout_contract(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        # Combat puts the action buttons first, folds the message box away and
        # starts the spell cards closed on phones, so the map and the buttons
        # stay on the first screen.
        for snippet in ('const wide=!!window.matchMedia?.("(min-width:641px)").matches;',
                        "${spells(h,combat,wide)}",
                        '<details class="dnd-combat-say" data-dnd-detail="combatsay"><summary>💬 给 DM 发消息</summary>',
                        'class="dnd-columns${combatNow?" is-combat":""}"',
                        '<div class="dnd-content${view.phase==="combat"?" is-combat":""}">',
                        'class="dnd-heroes${view.phase==="combat"?" is-compact":""}"',
                        'const recent=reviewing?"":recentBox();',
                        '${combatNow?"":recent}', '${combatNow?recent:""}',
                        '!(phaseChanged&&key==="spells")'):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        for snippet in (".dnd-combat-say", ".dnd-heroes.is-compact", ".dnd-content.is-combat",
                        ".dnd-initiative em { display:none; }",
                        "max-width:min(100%, 640px, calc((100dvh - 300px) * var(--dnd-aspect,1.25)))",
                        "max-width:min(100%, max(200px, calc((100dvh - 420px) * var(--dnd-aspect,1.25)))",
                        ".dnd-content.is-combat .dnd-map-box .dnd-legend, .dnd-content.is-combat .dnd-map-box .dnd-rooms { display:none; }"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)
        # Disengage keeps its real name: it only avoids opportunity attacks and
        # never ends the fight.
        for snippet in ('disengage:"脱离（↗️，Disengage）',
                        '["🛡️ 闪避","👣 疾走","↗️ 脱离"]',
                        "不会结束战斗"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        # The rules have no retreat action, so the game must not invent one,
        # and the DM panel no longer offers a retreat ruling either.
        self.assertNotIn("撤离", js)
        self.assertNotIn("flee", js)
        self.assertNotIn("撤离", py)
        self.assertNotIn("flee", py)
        self.assertNotIn("retreat", js)
        self.assertNotIn("撤回据点", js)
        self.assertNotIn("retreat", py)

    def test_dnd_starter_set_review_skips_inert_seats_contract(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        # A seat whose hero is dead or unable to act is confirmed for a review
        # by the engine, so the table never waits on a player with nothing to do.
        for snippet in ('const auto=view.auto_ready||[], mineAuto=auto.includes(view.you), fallback=view.confirm_fallback===view.you;',
                        '${auto.includes(p.player_id)?" · 自动":""}',
                        '角色无法行动，已自动确认。',
                        '(view.auto_ready||[]).includes(view.you)?"角色无法行动，无需确认"',
                        '其他席位都无法行动，需要你确认后继续。',
                        'view.confirm_fallback===view.you?"其他席位都无法行动，请确认以继续"'):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        for snippet in ("def _hero_inert(", "def _auto_ready(", 'state["auto_ready"] = _auto_ready(state)',
                        'and set(auto_ready) <= set(state["ready"])',
                        'state["confirm_fallback"] = inert[0] if len(inert) >= len(state["players"]) else None'):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, py)

    def test_dnd_starter_set_enemy_roster_contract(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        # Every viewer reads exact combat numbers for the monsters, and the
        # roster sits above the action panel in combat and during reviews.
        for snippet in ("function foeCard(m, ref) {", "function foes() {",
                        "<aside>${foes()}${reviewing?reviewPanel():commands()}",
                        'aria-label="敌人名册"', 'class="dnd-foe-stats"',
                        'foes:"敌人名册（⚔️）', 'threat:"怪物攻击（⚔️ 加值／💥 伤害）',
                        "foes: { zh: details.foes, en:", "threat: { zh: details.threat, en:"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        for snippet in (".dnd-foes-grid", ".dnd-foe-head", ".dnd-foe.is-current", ".dnd-foe-tag.is-low",
                        "@media(max-width:640px) and (max-height:620px)",
                        ".dnd-content.is-combat .dnd-map-box .dnd-initiative { display:none; }"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)
        for snippet in ("_PUBLIC_MONSTER_FIELDS", 'public["dodging"]', 'public["marked"]'):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, py)

    def test_dnd_starter_set_special_options_contract(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        # Every character card lists its trained skills, class features and
        # spells, and the options that belong to a class carry a gold border.
        for snippet in ("const CLASS_FEATURES = {",
                        "const featuresOf = (classId, level = 1) =>",
                        'const skillChips = h => h.skills.map(id => info(view.skills[id].name, "skills", "dnd-skill-chip"))',
                        'data-dnd-explain="special"><div class="dnd-skill-row"><span class="dnd-skill-label">技能</span>',
                        '<span class="dnd-skill-label">特性</span>',
                        '<span class="dnd-skill-label">法术</span>',
                        'const featureTag = cls => cls.includes("dnd-feature")',
                        '<i class="dnd-special-tag">特性</i>',
                        '"dnd-special dnd-feature"',
                        ',"dnd-special"))',
                        'key:"second_wind",cls:"dnd-special"',
                        'class="dnd-class-kit"',
                        'special:"金边选项（职业特性与法术）'):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        for snippet in (".dnd-panel .dnd-special", ".dnd-special-tag", ".dnd-hero-skills",
                        ".dnd-skill-chip.is-feature",
                        ".dnd-heroes, .dnd-heroes.is-compact { grid-template-columns:minmax(0,1fr); }"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)

    def test_dnd_starter_set_scene_plan_contract(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        data = (ROOT / "game/dnd_starter_set_data.py").read_text(encoding="utf-8")
        # One hand-drawn plan per Lost Mine scene drives exploration and combat.
        self.assertIn("PHANDELVER_PLANS", data)
        for snippet in ("function gridCells(combat)", "function plan()", "${plan()}<div class=\"dnd-box\">",
                        "m.rooms", "m.props", "m.doors", "dnd-room-tag", "dnd-rooms",
                        "--dnd-cols", "data-dnd-terrain", 'wall ? "is-wall" : ""', 'door ? "is-door" : ""',
                        'data-dnd-art="1"', "background-image:url(", "m.blocks", 'block ? "is-block" : ""'):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        # The grid follows the map size instead of a baked-in 10x8 loop.
        self.assertNotIn("y<8", js)
        self.assertNotIn("x<10", js)
        for snippet in ("repeat(var(--dnd-cols,10),minmax(0,1fr))", ".dnd-cell.is-door", ".dnd-room-tag",
                        "var(--dnd-aspect,1.25)", ".dnd-grid[data-dnd-terrain=\"cave\"]",
                        ".dnd-grid[data-dnd-art] .dnd-cell.is-wall", ".dnd-cell.is-block"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)
        # Monster entry squares never reach any seat.
        self.assertIn("def _public_map", py)
        self.assertIn('data.pop("monster_spawns", None)', py)
        self.assertIn("def _plan_map", py)
        self.assertIn("blocks.append([x, y])", py)

    def test_dnd_starter_set_auto_battle_contract(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        # One toggle hands this seat's hero to the rules engine for the
        # encounter; the engine reuses the hero bot policy and resumes after a
        # reconnect.
        for snippet in ('"auto_battle": {"enabled": {"type": "boolean"}}',
                        "def _auto_seat(", "def _run_auto_battle(", "def _hero_policy(",
                        'GameTimer("auto_battle", _auto_deadline, _auto_resume)',
                        "_run_auto_battle(candidate)",
                        'state["auto_battle"] = []'):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, py)
        for snippet in ("const autoToggle =", 'data-dnd-explain="auto_battle"',
                        "🤖 自动战斗", "✋ 接管战斗", "自动战斗中，已自动确认",
                        'auto_battle:"自动战斗（🤖）',
                        # End turn and the toggle share one row on every screen.
                        '<div class="dnd-actions${autoBtn?" dnd-auto-row":""}">'):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        self.assertIn(".dnd-panel .dnd-auto", css)

    def test_dnd_starter_set_narration_markup_contract(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        data = (ROOT / "game/dnd_starter_set_data.py").read_text(encoding="utf-8")
        # Text is escaped first, then **bold** pairs become <strong>.
        for snippet in ("const rich = value => esc(value)", "const story = value => linkItems(rich(value))",
                        "story(row.text)", "story(view.scene_info.text)"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        self.assertIn(".dnd-log-row strong", css)
        # The Agent DM is told to write atmospheric narration and mark key facts.
        self.assertIn("10. 关键信息", py)
        self.assertIn("先写一两句能看到、听到或闻到的环境细节", py)
        # Every scene description carries at least one bold key fact.
        texts = re.findall(r'_scene\("[^"]+", "[^"]+", "[^"]*",\s*"([^"]+)"', data)
        self.assertGreaterEqual(len(texts), 30)
        for text in texts:
            with self.subTest(text=text[:20]):
                self.assertIn("**", text)

    def test_dnd_starter_set_monster_portraits_contract(self):
        from game.dnd_starter_set_data import MONSTERS
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        # Portraits replace the plain emoji in the roster, the initiative strip,
        # the target buttons and on the map, with the emoji as fallback.
        for snippet in ("dnd-foe-art", "dnd-init-art", "dnd-target-art", "dnd-token-art",
                        "m.art ?", "u?.art ?", "const face=t.art?"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        for snippet in (".dnd-foe-art", ".dnd-init-art", ".dnd-target-art", ".dnd-cell .dnd-token-art"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)
        # The engine tags each monster with its kind and publishes the portrait.
        for snippet in ("def _monster_art(", "kind=key", '"kind", "pos"', 'public["art"] = _monster_art(monster)'):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, py)
        # Every monster profile has its generated portrait on disk.
        self.assertGreaterEqual(len(MONSTERS), 23)
        for kind in MONSTERS:
            path = ROOT / "static/assets/dnd_starter_set/monsters" / f"dnd_monster_{kind}.jpg"
            with self.subTest(kind=kind):
                self.assertTrue(path.is_file(), path)
                self.assertGreater(path.stat().st_size, 20000, path)

    def test_dnd_starter_set_item_links_contract(self):
        js = (ROOT / "static/games/dnd_starter_set.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/dnd_starter_set.css").read_text(encoding="utf-8")
        py = (ROOT / "game/dnd_starter_set.py").read_text(encoding="utf-8")
        data = (ROOT / "game/dnd_starter_set_data.py").read_text(encoding="utf-8")
        # Item words in narration, scene text and item text become links, and
        # tapping one answers whether the bag has it and where to get it.
        # The bag lists what the party holds; where to get something else is
        # answered only when the player taps the word in the story.
        for snippet in ("const story = value => linkItems(rich(value))", "function linkItems(html)",
                        "data-dnd-item", "function itemPanel()", "const itemArt = row =>", "itemArt(row)",
                        "story(row.text)", "story(view.scene_info.text)"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
            self.assertNotIn("dnd-item-missing", js)
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        for snippet in (".dnd-item-link", ".dnd-item-card", ".dnd-item-art"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)
        # The engine backfills what an item says it carries and publishes the
        # catalog with its hints.
        for snippet in ("def _derive_items(", "def _item_links(", "def _item_art(", "item_links=_item_links(state)",
                        "item_nouns=_item_nouns()", "_derive_items(state, log=False)"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, py)
        self.assertIn("ITEM_CATALOG = [", data)
        self.assertIn("GENERIC_ITEM_NOUNS = [", data)
        self.assertIn("ITEM_ART_KEYWORDS = [", data)
        # Marks and emblems are shown as illustrations, and a narration that
        # hands a drawing to the party puts it in the bag.
        self.assertIn("is-showcase", js)
        self.assertIn('"showcase"', data)
        self.assertIn('"derive_when"', data)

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
        # The Agent now writes the sponsor team's clues too.
        self.assertNotIn("加密仍用内置策略", js)
        self.assertIn("出题", js)
        self.assertIn("formatDecryptoClueSourceNote", js)
        self.assertIn("clues_source", js)

    def test_word_sync_uses_the_shared_agent_switch(self):
        js = (ROOT / "static/games/word_sync.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/word_sync.css").read_text(encoding="utf-8")
        assets = (ROOT / "static/game_assets.js").read_text(encoding="utf-8")
        # word_sync has no Agent control of its own, so the shared room row is its switch.
        self.assertNotIn("window.obgRoomAgent", js)
        for snippet in ("view.agent_words", "ws-agent-badge", "ws-agent-mark", "🤖", "Bot Agent"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        for snippet in (".ws-agent-badge {", ".ws-agent-mark {"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, css)
        self.assertRegex(assets, r'"/static/games/word_sync\.js\?v=[^"]+"')
        self.assertRegex(assets, r'"/static/games/word_sync\.css\?v=[^"]+"')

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


    def test_mysterum_agent_ghost_contract(self):
        html = (ROOT / "static/games/mysterum.html").read_text(encoding="utf-8")
        js = (ROOT / "static/games/mysterum.js").read_text(encoding="utf-8")
        css = (ROOT / "static/games/mysterum.css").read_text(encoding="utf-8")
        self.assertIn('data-game-target="mysterumConfigBox"', html)
        for element_id in ("mysterumGhostSelect", "mysterumGhostHint", "mysterumDifficultySelect",
                           "mysterumAgentSettingsBtn", "mysterumHintBtn", "mysterumHelpBtn", "mysterumExplainBtn"):
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', html)
        for element_id in ("mysterumConfigBox", "mysterumHeaderActions", "mysterumPanel"):
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', INDEX)
        for snippet in ('getElementById("mysterumConfigBox")',
                        'getElementById("mysterumGhostSelect")',
                        "window.getMysterumConfig = () => ({ ghost_mode: selectedGhostMode(), difficulty: selectedDifficulty() })",
                        "window.updateMysterumConfigUI = updateMysterumConfigUI",
                        "window.renderMysterumGameState", "window.showMysterumHeaderActions",
                        "window.obgRoomAgent", "window.obgOnAgentSettingsChanged",
                        "window.obgCreateHint", "window.obgCreateHelp", "window.obgCreateExplain",
                        # obgCreateHint does not bind the button, so the game must open it.
                        "hintWidget?.open()"):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, js)
        # Explain targets must use the attribute the shared widget derives from
        # game_id, otherwise Explain mode finds nothing to describe.
        self.assertIn("data-mysterum-explain", js)
        self.assertNotIn("data-mysterium-explain", js)
        self.assertIn(".mysterium-surface", css)
        self.assertIn(".mysterium-clue-overlay", css)
        shared = (ROOT / "static/games/shared.js").read_text(encoding="utf-8")
        self.assertIn("window.getMysterumConfig", shared)
        self.assertIn("window.updateMysterumConfigUI", shared)
        app_js = (ROOT / "static/app.js").read_text(encoding="utf-8")
        self.assertIn('gameType === "mysterum"', app_js)

    def test_mysterum_element_ids_exist_in_markup(self):
        js = (ROOT / "static/games/mysterum.js").read_text(encoding="utf-8")
        html = (ROOT / "static/games/mysterum.html").read_text(encoding="utf-8")
        referenced = {value for _quote, value in re.findall(r"getElementById\((['\"])([^'\"]+)\1\)", js)}
        available = set(re.findall(r'id="([^"]+)"', html + INDEX))
        self.assertEqual(sorted(referenced - available), [])
        template_ids = set(re.findall(r'id="([^"]+)"', html))
        self.assertEqual(sorted(template_ids - referenced), [])


if __name__ == "__main__":
    unittest.main()
