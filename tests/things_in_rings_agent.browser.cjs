"use strict";
// Browser acceptance for the Things in Rings Agent judge (judge_mode = "agent").
// Drives three headless Chrome players over CDP (no Playwright needed) against a
// running server and a local mock OpenAI-compatible endpoint. Checks the lobby
// config, the Agent's opening clues and ring verdicts, hidden information, the
// four reference widths, the blocked + Retry path, a two-player Agent table,
// a Finder giving up (two-step confirmation, skipped turns, last Finder wins),
// and that Knower mode still works.
//
// Usage:
//   python -m uvicorn app:app --host 127.0.0.1 --port 8766
//   ROOM_TEST_URL=http://127.0.0.1:8766 node tests/things_in_rings_agent.browser.cjs
//
// Needs Google Chrome (override with CHROME_PATH) and Node 22+ (global WebSocket
// and fetch). Screenshots land in tmp/things_in_rings_agent/shots and the ids of
// the rooms it creates in tmp/things_in_rings_agent/rooms.txt.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TMP = path.join(__dirname, "..", "tmp", "things_in_rings_agent");
const OUT = path.join(TMP, "shots");
const GAME = "things_in_rings";
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const rooms = new Set();

function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok) });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

function startMockAgent() {
  return new Promise((resolve) => {
    const state = { failAll: false, delayMs: 1500, holdSeed: false, holdJudge: false, calls: [] };
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        let payload = {};
        try { payload = JSON.parse(body || "{}"); } catch (error) { /* ignore */ }
        const messages = payload.messages || [];
        const system = messages.filter((message) => message.role === "system").map((message) => message.content).join("\n");
        const user = messages.filter((message) => message.role === "user").map((message) => message.content).join("\n");
        const rolePart = system.split("Your role:")[1] || "";
        const isSeed = rolePart.includes("出题裁判");
        let context = {};
        const marker = user.indexOf("State:\n");
        if (marker >= 0) {
          try { context = JSON.parse(user.slice(marker + 7).split("\n\n")[0]); } catch (error) { context = {}; }
        }
        const needed = (context.rings || []).filter((ring) => ring.needs_judgement).map((ring) => ring.ring_index);
        state.calls.push(isSeed ? "seed_clue_picker" : "ring_judge");
        const respond = () => setTimeout(() => {
          if (state.failAll) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: { message: "mock failure" } }));
            return;
          }
          const reply = isSeed
            ? {
                clues: (context.candidates || []).slice(0, 3).map((card) => ({
                  id: card.id,
                  memberships: needed.map((index) => ({ ring_index: index, inside: true })),
                })),
                reason: "开场线索理由。",
              }
            : {
                memberships: needed.map((index) => ({ ring_index: index, inside: true })),
                reason: "裁决理由。",
              };
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: JSON.stringify(reply) } }] }));
        }, state.delayMs);
        // A flow can hold one role's reply so the waiting UI stays observable.
        const holdKey = isSeed ? "holdSeed" : "holdJudge";
        if (!state[holdKey]) {
          respond();
          return;
        }
        const started = Date.now();
        const timer = setInterval(() => {
          if (!state[holdKey] || Date.now() - started > 30000) {
            clearInterval(timer);
            respond();
          }
        }, 100);
      });
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port, state }));
  });
}

const launched = new Set();

async function launchChrome() {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await launchChromeOnce();
    } catch (error) {
      lastError = error;
      await sleep(600 * attempt);
    }
  }
  throw lastError;
}

async function launchChromeOnce() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "tir-agent-chrome-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const child = spawn(CHROME, [
    "--headless=new",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + profile,
    "--no-first-run",
    "--no-default-browser-check",
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--ignore-gpu-blocklist",
    "--window-size=1280,900",
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  launched.add(child);
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
      const page = list.find((target) => target.type === "page");
      if (page) return { child, wsUrl: page.webSocketDebuggerUrl, profile };
    } catch (error) { /* not up yet */ }
    await sleep(200);
  }
  child.kill();
  launched.delete(child);
  throw new Error("Chrome did not start");
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const listeners = [];
    const client = {
      send(method, params) {
        return new Promise((ok, fail) => {
          const id = pending.size + 1 + Math.floor(Math.random() * 100000);
          pending.set(id, { ok, fail, method });
          ws.send(JSON.stringify({ id, method, params: params || {} }));
        });
      },
      on(listener) { listeners.push(listener); },
      close() { ws.close(); },
    };
    ws.addEventListener("open", () => resolve(client));
    ws.addEventListener("error", () => reject(new Error("DevTools socket failed")));
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) entry.fail(new Error(entry.method + ": " + message.error.message));
        else entry.ok(message.result);
      } else if (message.method) {
        listeners.forEach((listener) => listener(message));
      }
    });
  });
}

async function openPlayer(index, viewport, agentConfig) {
  const chrome = await launchChrome();
  const cdp = await connect(chrome.wsUrl);
  const errors = [];
  cdp.on((message) => {
    if (message.method === "Runtime.exceptionThrown") {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
    if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
      const text = message.params.entry.text + " " + (message.params.entry.url || "");
      if (!/favicon/.test(text)) errors.push(text);
    }
  });
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: viewport.width, height: viewport.height, deviceScaleFactor: viewport.mobile ? 2 : 1, mobile: viewport.mobile,
  });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: viewport.mobile, maxTouchPoints: viewport.mobile ? 5 : 1 });
  if (agentConfig) {
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: "try { localStorage.setItem('openboardgame:agent_config', " + JSON.stringify(JSON.stringify(agentConfig)) + "); } catch (error) {}",
    });
  }
  const evaluate = async (expression) => {
    let result;
    try {
      result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    } catch (error) {
      throw new Error((error && error.message ? error.message : String(error)) + " | expr: " + String(expression).slice(0, 160));
    }
    if (result.exceptionDetails) {
      throw new Error("page error: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    }
    return result.result.value;
  };
  const waitFor = async (expression, label, timeout) => {
    const deadline = Date.now() + (timeout || 20000);
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await sleep(120);
    }
    throw new Error("timeout waiting for " + label);
  };
  const shot = async (name) => {
    const image = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(image.data, "base64"));
  };
  await cdp.send("Page.navigate", { url: BASE });
  await waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList.length > 0", "socket", 60000);
  return { index, chrome, cdp, evaluate, waitFor, shot, errors };
}

async function closePlayer(player) {
  try { player.cdp.close(); } catch (error) { /* ignore */ }
  player.chrome.child.kill();
  launched.delete(player.chrome.child);
  await sleep(150);
  try { fs.rmSync(player.chrome.profile, { recursive: true, force: true }); } catch (error) { /* ignore */ }
}

const layoutProbe = "(() => { const panel = document.getElementById('thingsInRingsPanel'); const pr = panel.getBoundingClientRect(); const bad = []; panel.querySelectorAll('*').forEach((node) => { const r = node.getBoundingClientRect(); if (r.width === 0 && r.height === 0) return; if (r.right > pr.right + 1 || r.left < pr.left - 1) bad.push(String(node.getAttribute('class') || node.tagName)); }); return { docWidth: document.documentElement.scrollWidth, inner: innerWidth, left: pr.left, right: pr.right, bad: bad.slice(0, 8) }; })()";

const lobbyLayoutProbe = "(() => { const box = document.getElementById('thingsInRingsConfigBox'); const br = box.getBoundingClientRect(); const bad = []; box.querySelectorAll('*').forEach((node) => { const r = node.getBoundingClientRect(); if (r.width === 0 && r.height === 0) return; if (r.right > br.right + 1 || r.left < br.left - 1) bad.push(String(node.getAttribute('class') || node.tagName)); }); return { docWidth: document.documentElement.scrollWidth, inner: innerWidth, left: br.left, right: br.right, bad: bad.slice(0, 8) }; })()";

const HELP_PROBE = '(() => { document.getElementById("thingsInRingsHelpBtn").click(); const dialog = document.querySelector("dialog[data-obg-help-game=\'things_in_rings\']"); if (!dialog) return { open: false, zh: "", en: "" }; const readAll = () => { const tabs = Array.from(dialog.querySelectorAll("[data-obg-help-tab]")); if (!tabs.length) return (dialog.querySelector(".obg-help-body") || dialog).textContent; const parts = []; tabs.forEach((tab) => { tab.click(); const body = dialog.querySelector(".obg-help-body"); parts.push(body ? body.textContent : ""); }); return parts.join(" "); }; dialog.querySelector("[data-obg-help-lang=\'zh\']").click(); const zh = readAll(); dialog.querySelector("[data-obg-help-lang=\'en\']").click(); const en = readAll(); return { open: dialog.open, zh, en }; })()';

const HELP_CLOSED_PROBE = "(() => { const d = document.querySelector('dialog[data-obg-help-game=\"things_in_rings\"]'); return !d || !d.open; })()";

async function waitRoomReady(player, ready, label) {
  try {
    await player.waitFor(ready, label, 60000);
  } catch (error) {
    const dump = await player.evaluate("JSON.stringify({ connected: typeof socket !== 'undefined' && socket.connected, sessionReady: typeof roomSessionReady !== 'undefined' && roomSessionReady, room: typeof roomId !== 'undefined' ? roomId : null, game: typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.game_type, status: typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.status, assets: typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('" + GAME + "'), pageErrors: " + player.errors.length + " })");
    throw new Error(error.message + " | " + label + " state: " + dump + " | errors: " + player.errors.slice(0, 2).join(" / "));
  }
}

async function openRoom(viewport, mock, { withAgent, count = 3, requireStartable = true }) {
  const agentConfig = { url: "http://127.0.0.1:" + mock.port + "/v1", api_key: "sk-local-test", model: "mock-model", effort: "" };
  const players = [];
  for (let index = 0; index < count; index += 1) {
    players.push(await openPlayer(index, viewport, index === 0 && withAgent ? agentConfig : null));
  }
  const [host] = players;
  const ready = "typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('" + GAME + "')";
  await host.evaluate("void socket.emit('room:create', { name: 'Ann', game_type: '" + GAME + "' })");
  await waitRoomReady(host, ready, "host room");
  const roomId = await host.evaluate("roomId");
  rooms.add(roomId);
  fs.appendFileSync(path.join(TMP, "rooms.txt"), roomId + "\n");
  for (const [index, guest] of players.slice(1).entries()) {
    await guest.evaluate("void socket.emit('room:join', { room_id: " + JSON.stringify(roomId) + ", name: " + JSON.stringify(["Ben", "Cy", "Dee"][index]) + " })");
    await waitRoomReady(guest, ready, "guest room");
  }
  for (const player of players) {
    await player.waitFor("currentRoomState && currentRoomState.players && currentRoomState.players.length === " + count, "all players", 45000);
  }
  for (const player of players) {
    const isReady = await player.evaluate("Boolean((currentRoomState.players.find((p) => p.player_id === playerId) || {}).ready)");
    if (!isReady) {
      await player.evaluate("void socket.emit('room:ready', { room_id: " + JSON.stringify(roomId) + ", ready: true })");
    }
  }
  if (requireStartable) {
    try {
      await host.waitFor("!document.getElementById('startBtn').disabled", "start enabled", 45000);
    } catch (error) {
      const dump = await host.evaluate("JSON.stringify({ title: document.getElementById('startBtn').title, players: (currentRoomState.players || []).map((p) => [p.name, p.ready]), connected: socket.connected, sessionReady: roomSessionReady, assets: typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('" + GAME + "') })");
      throw new Error(error.message + " | host state: " + dump);
    }
  }
  await host.evaluate("(() => { const panel = document.getElementById('roomControlsPanel'); if (panel.classList.contains('collapsed')) document.getElementById('roomControlsToggleBtn').click(); })()");
  await host.waitFor("document.getElementById('thingsInRingsJudgeSelect') && document.getElementById('thingsInRingsJudgeSelect').getClientRects().length > 0", "judge select visible", 20000);
  return { players, host, roomId };
}

async function enableAgentJudge(room) {
  const { host, players } = room;
  await host.evaluate("(() => { const s = document.getElementById('thingsInRingsJudgeSelect'); s.value = 'agent'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await host.waitFor("typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.agent && currentRoomState.agent.enabled && currentRoomState.agent.configured", "agent configured", 30000);
  for (const guest of players.slice(1)) {
    await guest.waitFor("document.getElementById('thingsInRingsJudgeSelect') && document.getElementById('thingsInRingsJudgeSelect').value === 'agent'", "guest judge sync", 20000);
  }
}

async function startAndCapture(room) {
  await room.host.evaluate("(() => { window.__capturedStart = null; const original = socket.emit.bind(socket); socket.emit = function (event, data) { if (event === 'room:start') window.__capturedStart = data; return original.apply(null, Array.prototype.slice.call(arguments)); }; })()");
  await room.host.evaluate("document.getElementById('startBtn').click()");
}

async function runViewport(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, players } = room;
  try {
    const defaultJudge = await host.evaluate("document.getElementById('thingsInRingsJudgeSelect').value");
    check(vp + " lobby judge defaults to the Knower", defaultJudge === "knower", defaultJudge);
    const defaultHint = await host.evaluate("document.getElementById('thingsInRingsJudgeHint').textContent");
    check(vp + " lobby hint describes the Knower", /Knower/.test(defaultHint), defaultHint);

    await enableAgentJudge(room);
    const hint = await host.evaluate("document.getElementById('thingsInRingsJudgeHint').textContent");
    check(vp + " lobby hint reports the Agent is ready", /Agent ready/.test(hint), hint);
    check(vp + " Agent settings button stays hidden while the Agent is ready",
      (await host.evaluate("document.getElementById('thingsInRingsJudgeSettingsBtn').hidden")) === true);
    check(vp + " shared Bot Agent row stays hidden for this game",
      (await host.evaluate("document.getElementById('roomAgentConfigBox').classList.contains('hidden')")) === true);
    const lobbyLayout = await host.evaluate(lobbyLayoutProbe);
    check(vp + " lobby config card has no horizontal overflow",
      lobbyLayout.docWidth <= lobbyLayout.inner + 1 && lobbyLayout.bad.length === 0, JSON.stringify(lobbyLayout));
    await host.shot(vp + "-1-lobby-config");

    mock.state.holdSeed = true;
    await startAndCapture(room);
    for (const player of players) {
      await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.judge_mode === 'agent'", "agent mode view", 30000);
    }
    const startConfig = await host.evaluate("window.__capturedStart && window.__capturedStart.config");
    check(vp + " start config carries judge_mode agent", startConfig && startConfig.judge_mode === "agent", JSON.stringify(startConfig));

    // The mock Agent answers after a delay, so the waiting state is observable.
    const seedNote = await host.evaluate("document.getElementById('thingsInRingsAgentNote').textContent");
    check(vp + " seed phase shows the Agent note", /🤖/.test(seedNote) && /opening clues/i.test(seedNote), seedNote);
    const seedLabel = await host.evaluate("document.getElementById('thingsInRingsPhase').textContent");
    check(vp + " seed phase is labelled Agent Setup", seedLabel === "Agent Setup", seedLabel);
    check(vp + " no Knower panel while the Agent sets clues",
      (await host.evaluate("document.getElementById('thingsInRingsKnowerArea').classList.contains('hidden')")) === true);
    await host.shot(vp + "-2-agent-seed");
    mock.state.holdSeed = false;

    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.phase === 'play'", "play phase", 40000);
    }
    check(vp + " table runs in agent mode", (await host.evaluate("lastGameStatePayload.view.agent_mode")) === true);
    const judgeCaption = await host.evaluate("document.getElementById('thingsInRingsKnowerCaption').textContent + ' ' + document.getElementById('thingsInRingsKnower').textContent");
    check(vp + " the Knower seat reads as the Agent", /Judge: Agent/.test(judgeCaption), judgeCaption);
    const ringsSection = JSON.parse(await host.evaluate(RINGS_SECTION_PROBE));
    check(vp + " agent mode hides the Rings rule cards while the round is running",
      ringsSection.hidden === true && ringsSection.visible === false && ringsSection.cards.length === 0, JSON.stringify(ringsSection));
    check(vp + " the board still labels every ring type",
      ringsSection.labels.length > 0 && ringsSection.labels.length === ringsSection.ringLabels.length &&
        ringsSection.ringLabels.every((label) => ringsSection.labels.includes(label)), JSON.stringify(ringsSection));
    check(vp + " rules stay hidden from every player",
      ringsSection.ruleTexts.length > 0 && ringsSection.ruleTexts.every((text) => text === "Hidden Rule"), JSON.stringify(ringsSection.ruleTexts));
    const midReport = JSON.parse(await host.evaluate(REPORT_PROBE));
    check(vp + " no Agent report before the round ends",
      midReport.hidden === true && midReport.visible === false && midReport.rowHidden === true && midReport.entryCount === -1,
      JSON.stringify({ hidden: midReport.hidden, rowHidden: midReport.rowHidden, entryCount: midReport.entryCount }));
    const clueCards = await host.evaluate("lastGameStatePayload.view.zones.reduce((sum, zone) => sum + (zone.cards || []).filter((card) => card.source === 'clue').length, 0)");
    check(vp + " the Agent placed three opening clues", clueCards === 3, String(clueCards));
    const clueJudges = await host.evaluate("JSON.stringify(lastGameStatePayload.view.zones.flatMap((zone) => (zone.cards || []).filter((card) => card.source === 'clue').map((card) => [card.judge_source, card.placed_by])))");
    check(vp + " opening clues are credited to the Agent", JSON.parse(clueJudges).every((entry) => entry[0] === "agent" && entry[1] === null), clueJudges);
    const handSizes = [];
    for (const player of players) handSizes.push(await player.evaluate("lastGameStatePayload.view.your_hand.length"));
    check(vp + " every player is dealt a hand", handSizes.every((size) => size === 5), JSON.stringify(handSizes));

    let turn = null;
    for (const player of players) {
      const mine = await player.evaluate("lastGameStatePayload.view.current_turn === lastGameStatePayload.view.you && (lastGameStatePayload.view.legal_actions || []).includes('submit_play')");
      if (mine) turn = player;
    }
    check(vp + " a Finder can place a card", Boolean(turn));
    await turn.evaluate("document.querySelector('#thingsInRingsHand .things-rings-card').click()");
    const pickedZone = await turn.evaluate("(() => { const node = document.querySelector('.things-rings-zone-shape.clickable') || document.querySelector('.things-rings-zone.clickable'); if (!node) return false; node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; })()");
    check(vp + " a board zone can be selected", pickedZone === true);
    await turn.waitFor("!document.getElementById('thingsInRingsConfirmMask').classList.contains('hidden')", "confirm mask", 15000);
    mock.state.holdJudge = true;
    await turn.evaluate("document.getElementById('thingsInRingsConfirmBtn').click()");

    await host.waitFor("lastGameStatePayload.view.phase === 'judge'", "judge phase", 20000);
    const judgeLabel = await host.evaluate("document.getElementById('thingsInRingsPhase').textContent");
    check(vp + " pending judgement is labelled Agent Judge", judgeLabel === "Agent Judge", judgeLabel);
    const judgeNote = await host.evaluate("document.getElementById('thingsInRingsAgentNote').textContent");
    check(vp + " judge phase shows the Agent note", /🤖/.test(judgeNote) && /judging/i.test(judgeNote), judgeNote);
    check(vp + " no Knower judge controls in agent mode",
      (await host.evaluate("document.getElementById('thingsInRingsKnowerArea').classList.contains('hidden')")) === true);
    await host.shot(vp + "-3-agent-judge");
    mock.state.holdJudge = false;

    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.phase === 'play' && lastGameStatePayload.view.last_resolution", "resolution", 40000);
    }
    const resolutionText = await host.evaluate("document.getElementById('thingsInRingsLastResolutionBody').textContent");
    check(vp + " resolution marks the Agent as judge", /Judged by the Agent/.test(resolutionText), resolutionText.slice(0, 140));
    check(vp + " Agent reason is hidden before game over", !/裁决理由/.test(resolutionText));
    const leak = await host.evaluate("JSON.stringify({ resolution: lastGameStatePayload.view.last_resolution, events: lastGameStatePayload.events, seed: lastGameStatePayload.view.agent_seed_reason })");
    check(vp + " views and events carry no Agent reason", !/裁决理由|开场线索理由/.test(leak));
    const noteBox = await host.evaluate("(() => { const n = document.querySelector('.things-rings-resolution-agent'); if (!n) return null; const r = n.getBoundingClientRect(); const p = document.getElementById('thingsInRingsPanel').getBoundingClientRect(); return { left: r.left, right: r.right, panelLeft: p.left, panelRight: p.right, width: r.width }; })()");
    check(vp + " Agent verdict note stays inside the panel",
      Boolean(noteBox) && noteBox.width > 0 && noteBox.left >= noteBox.panelLeft - 1 && noteBox.right <= noteBox.panelRight + 1,
      JSON.stringify(noteBox));
    await host.evaluate("document.getElementById('thingsInRingsLastResolution').scrollIntoView({ block: 'center' })");
    await host.shot(vp + "-4-resolved");

    for (const [index, player] of players.entries()) {
      const layout = await player.evaluate(layoutProbe);
      check(vp + " layout player " + (index + 1) + " has no horizontal overflow",
        layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
        JSON.stringify(layout));
    }

    await host.evaluate("document.getElementById('thingsInRingsExplainBtn').click()");
    await host.evaluate("document.getElementById('thingsInRingsStatus').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))");
    const explainText = await host.evaluate("document.getElementById('thingsInRingsExplainContent').textContent");
    check(vp + " Explain describes the status area", /Your Next Step/.test(explainText), explainText.slice(0, 90));
    await host.evaluate("document.getElementById('thingsInRingsExplainModalCloseBtn').click()");

    const help = await host.evaluate(HELP_PROBE);
    check(vp + " help dialog opens", help.open === true);
    check(vp + " help mentions Agent mode (zh)", /Agent 模式/.test(help.zh) && /Agent 判定/.test(help.zh), help.zh.includes("Agent 模式") ? "" : help.zh.slice(0, 120));
    check(vp + " help mentions Agent mode (en)", /Agent [Mm]ode/.test(help.en), help.en.includes("Agent mode") ? "" : help.en.slice(0, 120));
    await host.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await host.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(150);
    check(vp + " Escape closes help", (await host.evaluate(HELP_CLOSED_PROBE)) === true);
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.holdSeed = false;
    mock.state.holdJudge = false;
    for (const player of players) await closePlayer(player);
  }
}

async function runUnconfiguredFlow(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: false });
  const { host, players } = room;
  try {
    await host.evaluate("(() => { const s = document.getElementById('thingsInRingsJudgeSelect'); s.value = 'agent'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await host.waitFor("/Save Agent settings/.test(document.getElementById('thingsInRingsJudgeHint').textContent)", "settings prompt", 20000);
    check(vp + " unconfigured host is told to save Agent settings", true);
    const visible = await host.evaluate("(() => { const b = document.getElementById('thingsInRingsJudgeSettingsBtn'); return !b.hidden && b.getClientRects().length > 0; })()");
    check(vp + " Agent settings button appears", visible === true);
    await host.shot(vp + "-7-agent-settings-prompt");
    await host.evaluate("document.getElementById('thingsInRingsJudgeSettingsBtn').click()");
    await sleep(150);
    check(vp + " Agent settings button opens the room settings", (await host.evaluate("!document.getElementById('settingsModal').classList.contains('hidden')")) === true);
    await host.evaluate("document.getElementById('settingsCloseBtn').click()");
    await sleep(150);
    check(vp + " room settings close again", (await host.evaluate("document.getElementById('settingsModal').classList.contains('hidden')")) === true);

    // Knower mode still works in the same room without any Agent.
    await host.evaluate("(() => { const s = document.getElementById('thingsInRingsJudgeSelect'); s.value = 'knower'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await startAndCapture(room);
    for (const player of players) {
      await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'seed_clues'", "knower seed phase", 30000);
    }
    const knowerState = await host.evaluate("JSON.stringify({ judge: lastGameStatePayload.view.judge_mode, knower: lastGameStatePayload.view.knower_id, role: lastGameStatePayload.view.your_role, rules: lastGameStatePayload.view.rings.map((r) => r.rule_text) })");
    const parsed = JSON.parse(knowerState);
    check(vp + " Knower mode still starts with a human Knower", parsed.judge === "knower" && Boolean(parsed.knower) && parsed.role === "knower", knowerState);
    check(vp + " Knower mode shows the Knower panel",
      (await host.evaluate("!document.getElementById('thingsInRingsKnowerArea').classList.contains('hidden')")) === true);
    check(vp + " Knower mode keeps the rules visible to the Knower", parsed.rules.every((text) => text !== "Hidden Rule"), knowerState);
    const guestRules = await players[1].evaluate("JSON.stringify(lastGameStatePayload.view.rings.map((r) => r.rule_text))");
    check(vp + " Knower mode hides the rules from Finders", JSON.parse(guestRules).every((text) => text === "Hidden Rule"), guestRules);
    await host.shot(vp + "-8-knower-mode");
  } finally {
    mock.state.holdSeed = false;
    mock.state.holdJudge = false;
    for (const player of players) await closePlayer(player);
  }
}

async function runTwoPlayerFlow(viewport, mock) {
  const vp = viewport.name;
  mock.state.failAll = false;
  mock.state.holdSeed = false;
  mock.state.holdJudge = false;
  const room = await openRoom(viewport, mock, { withAgent: true, count: 2, requireStartable: false });
  const { host, players } = room;
  const gateProbe = "JSON.stringify({ min: currentRoomState.min_players, disabled: document.getElementById('startBtn').disabled, title: document.getElementById('startBtn').title })";
  try {
    const knowerGate = JSON.parse(await host.evaluate(gateProbe));
    check(vp + " two-player lobby still needs three for the Knower",
      knowerGate.min === 3 && knowerGate.disabled === true && /Need at least 3 players/.test(knowerGate.title),
      JSON.stringify(knowerGate));
    await host.shot(vp + "-5-two-player-knower-gate");

    await enableAgentJudge(room);
    await host.waitFor("currentRoomState && currentRoomState.min_players === 2", "min players drops to two", 30000);
    const agentGate = JSON.parse(await host.evaluate(gateProbe));
    check(vp + " two players can start once the Agent is ready",
      agentGate.min === 2 && agentGate.disabled === false, JSON.stringify(agentGate));

    await startAndCapture(room);
    const startConfig = await host.evaluate("window.__capturedStart && window.__capturedStart.config");
    check(vp + " two-player start carries judge_mode agent", startConfig && startConfig.judge_mode === "agent", JSON.stringify(startConfig));
    for (const player of players) {
      await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'play'", "play phase", 60000);
    }
    const table = JSON.parse(await host.evaluate("JSON.stringify({ mode: lastGameStatePayload.view.agent_mode, knower: lastGameStatePayload.view.knower_id, clues: lastGameStatePayload.view.zones.reduce((sum, zone) => sum + (zone.cards || []).filter((card) => card.source === 'clue').length, 0) })"));
    check(vp + " two-player table runs without a Knower",
      table.mode === true && table.knower === null && table.clues === 3, JSON.stringify(table));
    const hands = [];
    for (const player of players) hands.push(await player.evaluate("lastGameStatePayload.view.your_hand.length"));
    check(vp + " both two-player hands are dealt", hands.length === 2 && hands.every((size) => size === 5), JSON.stringify(hands));
    const layouts = [];
    for (const player of players) layouts.push(await player.evaluate(layoutProbe));
    check(vp + " two-player layout has no horizontal overflow",
      layouts.every((layout) => layout.docWidth <= layout.inner + 1 && layout.bad.length === 0), JSON.stringify(layouts));
    await host.shot(vp + "-5-two-player-agent");
  } finally {
    mock.state.holdSeed = false;
    mock.state.holdJudge = false;
    for (const player of players) await closePlayer(player);
  }
}

async function runFailureFlow(viewport, mock) {
  const vp = viewport.name;
  mock.state.failAll = true;
  mock.state.holdSeed = false;
  mock.state.holdJudge = false;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, players } = room;
  try {
    await enableAgentJudge(room);
    await startAndCapture(room);
    await host.waitFor("!document.getElementById('agentMask').classList.contains('hidden')", "agent mask", 60000);
    const maskTitle = await host.evaluate("document.getElementById('agentMaskTitle').textContent");
    const maskMessage = await host.evaluate("document.getElementById('agentMaskMessage').textContent");
    check(vp + " failure shows the Agent mask", maskTitle === "Agent paused" && maskMessage.length > 0, maskTitle + " / " + maskMessage);
    check(vp + " mask offers Retry only", (await host.evaluate("!document.getElementById('agentRetryBtn').classList.contains('hidden') && document.getElementById('agentRemoveBtn').classList.contains('hidden')")) === true);
    await host.shot(vp + "-6-agent-blocked");
    mock.state.failAll = false;
    await host.evaluate("document.getElementById('agentErrorModalCloseBtn').click()");
    await host.evaluate("document.getElementById('agentRetryBtn').click()");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'play'", "retry recovers", 60000);
    }
    check(vp + " retry recovers the game", true);
    check(vp + " mask hides after retry", (await host.evaluate("document.getElementById('agentMask').classList.contains('hidden')")) === true);
  } finally {
    mock.state.holdSeed = false;
    mock.state.holdJudge = false;
    for (const player of players) await closePlayer(player);
  }
}

// --- Give up (drop out of the round) ----------------------------------------
// Captures every game:action a page emits, so a cancelled confirmation can be
// proven not to have sent anything.
const ACTION_CAPTURE_PROBE = "(() => { if (window.__capturedActions) return; window.__capturedActions = []; const original = socket.emit.bind(socket); socket.emit = function (event, data) { if (event === 'game:action') window.__capturedActions.push(data && data.action ? data.action.type : 'unknown'); return original.apply(null, Array.prototype.slice.call(arguments)); }; })()";

const TURN_PROBE = "(() => { const v = lastGameStatePayload && lastGameStatePayload.view; return !!v && v.phase === 'play' && v.current_turn === v.you && (v.legal_actions || []).includes('submit_play'); })()";

const GIVE_UP_BUTTON_PROBE = "(() => { const b = document.getElementById('thingsInRingsGiveUpBtn'); const v = lastGameStatePayload && lastGameStatePayload.view ? lastGameStatePayload.view : {}; return JSON.stringify({ exists: !!b, visible: !!b && b.getClientRects().length > 0, disabled: !!b && b.disabled, text: b ? b.textContent.trim() : '', legal: (v.legal_actions || []).includes('give_up'), role: v.your_role, phase: v.phase }); })()";

// The in-place confirmation that replaced the separate Place Selected Card
// button: a translucent mask over the board with Confirm / Cancel.
const CONFIRM_MASK_PROBE = "(() => { const mask = document.getElementById('thingsInRingsConfirmMask'); const panel = mask ? mask.querySelector('.things-rings-confirm-panel') : null; const r = panel ? panel.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; const m = mask ? mask.getBoundingClientRect() : { left: 0, right: 0, width: 0, height: 0 }; const b = document.getElementById('thingsInRingsBoard'); const br = b ? b.getBoundingClientRect() : { width: 0, height: 0 }; const text = document.getElementById('thingsInRingsConfirmText'); return JSON.stringify({ hidden: mask ? mask.classList.contains('hidden') : null, text: text ? text.textContent : '', left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, maskLeft: m.left, maskRight: m.right, maskWidth: m.width, maskHeight: m.height, boardWidth: br.width, boardHeight: br.height, inner: innerWidth, innerHeight: innerHeight, docWidth: document.documentElement.scrollWidth, focus: document.activeElement ? document.activeElement.id : '', hasConfirm: !!document.getElementById('thingsInRingsConfirmBtn'), hasCancel: !!document.getElementById('thingsInRingsCancelBtn'), placement: mask ? mask.dataset.placement : '', zoneCenterX: (() => { const n = document.querySelector('#thingsInRingsBoard .things-rings-zone-shape.selected, #thingsInRingsBoard .things-rings-zone.outside.selected'); if (!n) return null; const z = n.getBoundingClientRect(); return z.left + z.width / 2 - m.left; })(), zoneCenterY: (() => { const n = document.querySelector('#thingsInRingsBoard .things-rings-zone-shape.selected, #thingsInRingsBoard .things-rings-zone.outside.selected'); if (!n) return null; const z = n.getBoundingClientRect(); return z.top + z.height / 2 - m.top; })(), panelTop: r.top - m.top, panelBottom: r.bottom - m.top }); })()";

const RINGS_SECTION_PROBE = "(() => { const s = document.getElementById('thingsInRingsRingsSection'); const v = lastGameStatePayload && lastGameStatePayload.view; const rings = v && v.rings ? v.rings : []; return JSON.stringify({ hidden: s ? s.classList.contains('hidden') : null, visible: s ? s.getClientRects().length > 0 : false, cards: Array.from(document.querySelectorAll('#thingsInRingsRingSummary .things-rings-rule-body')).map((n) => n.textContent), labels: Array.from(document.querySelectorAll('#thingsInRingsBoard .things-rings-circle-label')).map((n) => n.textContent), ringLabels: rings.map((r) => r.label), ruleTexts: rings.map((r) => r.rule_text) }); })()";
const REPORT_PROBE = "(() => { const m = document.getElementById('thingsInRingsAgentReportModal'); const box = m ? m.querySelector('.things-rings-agent-report-modal') : null; const r = box ? box.getBoundingClientRect() : { left: 0, right: 0, width: 0 }; const body = document.getElementById('thingsInRingsAgentReportBody'); const q = (sel) => Array.from(body ? body.querySelectorAll(sel) : []); const v = lastGameStatePayload && lastGameStatePayload.view; const report = v && v.agent_report ? v.agent_report : null; const entries = report && Array.isArray(report.entries) ? report.entries : []; const row = document.getElementById('thingsInRingsAgentReportRow'); return JSON.stringify({ hidden: m ? m.classList.contains('hidden') : null, visible: m ? m.getClientRects().length > 0 : false, rowHidden: row ? row.classList.contains('hidden') : null, left: r.left, right: r.right, width: r.width, inner: innerWidth, docWidth: document.documentElement.scrollWidth, focus: document.activeElement ? document.activeElement.id : '', words: q('[data-things-rings-report-word]').map((n) => n.dataset.thingsRingsReportWord), reasons: q('.things-rings-report-reason').filter((n) => n.dataset.thingsRingsReportReason === '1').map((n) => n.textContent), sections: q('[data-things-rings-report-section]').map((n) => n.dataset.thingsRingsReportSection), ruleTexts: q('.things-rings-report-rule').map((n) => n.textContent), handChips: q('.things-rings-report-chip').map((n) => n.textContent), entryCount: report ? entries.length : -1, clueCount: entries.filter((e) => e.source === 'clue').length, playCount: entries.filter((e) => e.source !== 'clue').length, handCards: report ? (report.hands || []).reduce((sum, h) => sum + (h.cards || []).length, 0) : -1, ringCount: v && v.rings ? v.rings.length : -1 }); })()";
const GIVE_UP_MODAL_PROBE = "(() => { const modal = document.getElementById('thingsInRingsGiveUpModal'); const box = modal ? modal.querySelector('.things-rings-giveup-modal') : null; const r = box ? box.getBoundingClientRect() : { left: -1, right: -1, width: 0 }; return JSON.stringify({ hidden: modal ? modal.classList.contains('hidden') : true, role: box ? box.getAttribute('role') : '', text: box ? box.textContent : '', left: r.left, right: r.right, width: r.width, docWidth: document.documentElement.scrollWidth, inner: innerWidth, focus: document.activeElement ? document.activeElement.id : '' }); })()";

const resolutionExpr = (before) => "(() => { const v = lastGameStatePayload && lastGameStatePayload.view; if (!v) return false; if (v.phase === 'game_over') return true; return v.phase === 'play' && JSON.stringify(v.last_resolution || null) !== " + JSON.stringify(before) + "; })()";

async function findActor(players) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    for (const player of players) {
      if (await player.evaluate(TURN_PROBE)) return player;
    }
    await sleep(250);
  }
  return null;
}

// A previous placement can leave a card or zone highlighted, and clicking a
// highlighted element toggles it off, so always pick one that is not selected.
async function pickCardAndZone(player, label) {
  await player.waitFor(TURN_PROBE, label + " turn", 40000);
  const pickedCard = await player.evaluate("(() => { const cards = Array.from(document.querySelectorAll('#thingsInRingsHand .things-rings-card:not([disabled])')); if (!cards.length) return false; const target = cards.find((node) => !node.classList.contains('selected')) || cards[0]; target.click(); return true; })()");
  if (!pickedCard) throw new Error(label + ": no hand card could be selected");
  const pickedZone = await player.evaluate("(() => { const zones = Array.from(document.querySelectorAll('.things-rings-zone-shape.clickable, .things-rings-zone.clickable')); if (!zones.length) return false; const target = zones.find((node) => !node.classList.contains('selected')) || zones[0]; target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; })()");
  if (!pickedZone) throw new Error(label + ": no board zone could be selected");
  await player.waitFor("!document.getElementById('thingsInRingsConfirmMask').classList.contains('hidden')", label + " confirm mask", 15000);
  await player.evaluate("document.getElementById('thingsInRingsConfirmBtn').click()");
}

async function playOneCard(player, label) {
  const before = await player.evaluate("JSON.stringify((lastGameStatePayload.view.last_resolution) || null)");
  await pickCardAndZone(player, label);
  await player.waitFor(resolutionExpr(before), label + " resolution", 60000);
}

async function decideKnowerRings(knower) {
  for (let index = 0; index < 8; index += 1) {
    const clicked = await knower.evaluate("(() => { const rows = Array.from(document.querySelectorAll('#thingsInRingsDecisionRings .things-rings-decision-row')); for (const row of rows) { const btns = row.querySelectorAll('.things-rings-decision-btn'); if (btns.length >= 2 && !btns[1].classList.contains('selected')) { btns[1].click(); return true; } } return false; })()");
    if (!clicked) return;
  }
}

async function driveKnowerSeeds(knower) {
  for (let step = 0; step < 8; step += 1) {
    const remaining = await knower.evaluate("(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.seed_clues_remaining) || 0");
    if (remaining <= 0) return;
    await knower.waitFor("document.querySelectorAll('#thingsInRingsKnowerCards .things-rings-card').length > 0", "seed hand", 20000);
    await knower.evaluate("document.querySelector('#thingsInRingsKnowerCards .things-rings-card').click()");
    await knower.waitFor("document.querySelectorAll('#thingsInRingsDecisionRings .things-rings-decision-row').length > 0", "seed decision rows", 15000);
    await decideKnowerRings(knower);
    await knower.waitFor("!document.getElementById('thingsInRingsJudgeConfirmBtn').disabled", "place clue enabled", 15000);
    await knower.evaluate("document.getElementById('thingsInRingsJudgeConfirmBtn').click()");
    await knower.waitFor("((lastGameStatePayload.view.seed_clues_remaining || 0) === " + (remaining - 1) + ") || lastGameStatePayload.view.phase !== 'seed_clues'", "seed clue placed", 30000);
  }
}

async function playOneCardWithKnower(player, knower, label) {
  const before = await knower.evaluate("JSON.stringify((lastGameStatePayload.view.last_resolution) || null)");
  await pickCardAndZone(player, label);
  await knower.waitFor("(() => { const v = lastGameStatePayload && lastGameStatePayload.view; if (!v) return false; if (v.phase === 'judge' || v.phase === 'game_over') return true; return v.phase === 'play' && JSON.stringify(v.last_resolution || null) !== " + JSON.stringify(before) + "; })()", label + " pending judgement", 40000);
  const phase = await knower.evaluate("lastGameStatePayload.view.phase");
  if (phase === "judge") {
    await knower.waitFor("document.querySelectorAll('#thingsInRingsDecisionRings .things-rings-decision-row').length > 0", label + " judge rows", 15000);
    await decideKnowerRings(knower);
    await knower.waitFor("!document.getElementById('thingsInRingsJudgeConfirmBtn').disabled", label + " confirm judgement enabled", 15000);
    await knower.evaluate("document.getElementById('thingsInRingsJudgeConfirmBtn').click()");
  }
  await knower.waitFor(resolutionExpr(before), label + " resolution", 40000);
}

async function openGiveUpConfirm(player) {
  await player.evaluate("(() => { const b = document.getElementById('thingsInRingsGiveUpBtn'); b.focus(); b.click(); })()");
  await player.waitFor("!document.getElementById('thingsInRingsGiveUpModal').classList.contains('hidden')", "give-up confirmation", 10000);
}

async function checkConfirmMaskFlow(players, vp) {
  const actor = await findActor(players);
  check(vp + " a Finder is on turn for the confirm-mask check", Boolean(actor));
  if (!actor) return;
  check(vp + " the separate Place Selected Card button is gone",
    (await actor.evaluate("!!document.getElementById('thingsInRingsPlaceBtn')")) === false);
  const picked = await actor.evaluate("(() => { const card = document.querySelector('#thingsInRingsHand .things-rings-card:not([disabled])'); const zone = document.querySelector('.things-rings-zone-shape.clickable, .things-rings-zone.clickable'); if (!card || !zone) return null; card.click(); zone.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return card.textContent; })()");
  check(vp + " a card and a zone can be picked for the confirm mask", typeof picked === "string" && picked.length > 0, String(picked));
  await actor.waitFor("!document.getElementById('thingsInRingsConfirmMask').classList.contains('hidden')", vp + " confirm mask", 15000);
  const opened = JSON.parse(await actor.evaluate(CONFIRM_MASK_PROBE));
  check(vp + " picking a card and a zone opens the board confirm mask",
    opened.hidden === false && opened.hasConfirm && opened.hasCancel &&
      opened.text.indexOf('Place "') === 0 && /\?$/.test(opened.text) && opened.text.indexOf(picked) >= 0,
    JSON.stringify({ text: opened.text, focus: opened.focus }));
  check(vp + " the confirm mask covers the board",
    Math.abs(opened.maskWidth - opened.boardWidth) <= 2 && Math.abs(opened.maskHeight - opened.boardHeight) <= 2 && opened.maskWidth > 0,
    JSON.stringify({ mask: [opened.maskWidth, opened.maskHeight], board: [opened.boardWidth, opened.boardHeight] }));
  check(vp + " the confirm panel fits inside the mask without page overflow",
    opened.width > 0 && opened.left >= -1 && opened.right <= opened.inner + 1 && opened.docWidth <= opened.inner + 1 &&
      opened.left >= opened.maskLeft - 1 && opened.right <= opened.maskRight + 1,
    JSON.stringify({ left: opened.left, right: opened.right, inner: opened.inner, docWidth: opened.docWidth }));
  const coversZone = opened.zoneCenterY !== null &&
    opened.zoneCenterY >= opened.panelTop && opened.zoneCenterY <= opened.panelBottom &&
    opened.zoneCenterX >= opened.left - opened.maskLeft && opened.zoneCenterX <= opened.right - opened.maskLeft;
  check(vp + " the confirm panel does not sit on the chosen zone",
    coversZone === false,
    JSON.stringify({ placement: opened.placement, zoneCenterY: opened.zoneCenterY, panelTop: opened.panelTop, panelBottom: opened.panelBottom }));
  await actor.shot(vp + "-12-confirm-mask");

  await actor.evaluate("document.getElementById('thingsInRingsCancelBtn').click()");
  await sleep(150);
  const cancelled = JSON.parse(await actor.evaluate(CONFIRM_MASK_PROBE));
  const cancelActions = await actor.evaluate("(window.__capturedActions || []).length");
  const cardKept = await actor.evaluate("!!document.querySelector('#thingsInRingsHand .things-rings-card.selected')");
  check(vp + " Cancel closes the mask, keeps the card selected and sends nothing",
    cancelled.hidden === true && cancelActions === 0 && cardKept === true,
    JSON.stringify({ hidden: cancelled.hidden, actions: cancelActions, cardKept }));

  await actor.evaluate("(() => { const zone = document.querySelector('.things-rings-zone-shape.clickable, .things-rings-zone.clickable'); if (zone) zone.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); })()");
  await actor.waitFor("!document.getElementById('thingsInRingsConfirmMask').classList.contains('hidden')", vp + " confirm mask again", 15000);
  await actor.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await actor.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(200);
  const escaped = JSON.parse(await actor.evaluate(CONFIRM_MASK_PROBE));
  const escapeActions = await actor.evaluate("(window.__capturedActions || []).length");
  check(vp + " Escape closes the confirm mask and sends nothing",
    escaped.hidden === true && escapeActions === 0,
    JSON.stringify({ hidden: escaped.hidden, actions: escapeActions }));

  // A zone in the upper half moves the panel to the bottom of the mask.
  const pickedUpper = await actor.evaluate("(() => { const board = document.getElementById('thingsInRingsBoard'); const br = board.getBoundingClientRect(); const zones = Array.from(document.querySelectorAll('#thingsInRingsBoard .things-rings-zone-shape.clickable')); const node = zones.find((z) => { const r = z.getBoundingClientRect(); return r.top + r.height / 2 - br.top < br.height / 2; }); if (!node) return false; node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; })()");
  check(vp + " an upper-half zone can be picked for the confirm mask", pickedUpper === true);
  if (pickedUpper) {
    await actor.waitFor("!document.getElementById('thingsInRingsConfirmMask').classList.contains('hidden')", vp + " confirm mask for upper zone", 15000);
    const upper = JSON.parse(await actor.evaluate(CONFIRM_MASK_PROBE));
    const coversUpper = upper.zoneCenterY !== null &&
      upper.zoneCenterY >= upper.panelTop && upper.zoneCenterY <= upper.panelBottom &&
      upper.zoneCenterX >= upper.left - upper.maskLeft && upper.zoneCenterX <= upper.right - upper.maskLeft;
    check(vp + " an upper-half zone puts the confirm panel at the bottom of the mask",
      upper.hidden === false && upper.placement === "bottom" && coversUpper === false,
      JSON.stringify({ placement: upper.placement, zoneCenterY: upper.zoneCenterY, panelTop: upper.panelTop, panelBottom: upper.panelBottom }));
    await actor.evaluate("document.getElementById('thingsInRingsCancelBtn').click()");
    await sleep(150);
  }

  // Leave the hand unselected for the rest of the flow.
  await actor.evaluate("(() => { const card = document.querySelector('#thingsInRingsHand .things-rings-card.selected'); if (card) card.click(); })()");
}

async function runGiveUpFlow(viewport, mock) {
  const vp = viewport.name;
  mock.state.failAll = false;
  mock.state.holdSeed = false;
  mock.state.holdJudge = false;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, players } = room;
  try {
    await enableAgentJudge(room);
    await startAndCapture(room);
    for (const player of players) {
      await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'play'", "play phase", 60000);
    }
    const buttons = [];
    for (const player of players) {
      await player.evaluate(ACTION_CAPTURE_PROBE);
      buttons.push(JSON.parse(await player.evaluate(GIVE_UP_BUTTON_PROBE)));
    }
    check(vp + " Give up is shown and enabled for every Finder",
      buttons.every((state) => state.exists && state.visible && !state.disabled && state.text === "Give up" && state.legal && state.role === "finder"),
      JSON.stringify(buttons));

    await checkConfirmMaskFlow(players, vp);

    await host.evaluate("document.getElementById('thingsInRingsExplainBtn').click()");
    await host.evaluate("document.getElementById('thingsInRingsGiveUpBtn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))");
    const explainText = await host.evaluate("document.getElementById('thingsInRingsExplainContent').textContent");
    check(vp + " Explain covers the Give up button", /Give up/.test(explainText) && /lose/i.test(explainText), explainText.slice(0, 140));
    await host.evaluate("document.getElementById('thingsInRingsExplainModalCloseBtn').click()");

    await openGiveUpConfirm(host);
    const modal = JSON.parse(await host.evaluate(GIVE_UP_MODAL_PROBE));
    check(vp + " Give up asks for confirmation first",
      modal.hidden === false && modal.role === "alertdialog" && /lose this round/i.test(modal.text) && /Keep playing/.test(modal.text) && modal.focus === "thingsInRingsGiveUpCloseBtn",
      JSON.stringify({ role: modal.role, focus: modal.focus }));
    check(vp + " confirmation dialog fits the viewport",
      modal.width > 0 && modal.left >= -1 && modal.right <= modal.inner + 1 && modal.docWidth <= modal.inner + 1,
      JSON.stringify({ left: modal.left, right: modal.right, inner: modal.inner, docWidth: modal.docWidth }));
    await host.shot(vp + "-9-giveup-confirm");

    await host.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await host.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(200);
    const afterEscape = JSON.parse(await host.evaluate(GIVE_UP_MODAL_PROBE));
    const escapeState = JSON.parse(await host.evaluate("JSON.stringify({ actions: window.__capturedActions || [], gaveUp: lastGameStatePayload.view.you_gave_up, hand: lastGameStatePayload.view.your_hand.length })"));
    check(vp + " Escape cancels Give up without sending an action",
      afterEscape.hidden === true && escapeState.actions.length === 0 && escapeState.gaveUp === false && escapeState.hand === 5,
      JSON.stringify({ hidden: afterEscape.hidden, actions: escapeState.actions, gaveUp: escapeState.gaveUp, hand: escapeState.hand }));
    check(vp + " cancelling returns focus to the Give up button", afterEscape.focus === "thingsInRingsGiveUpBtn", afterEscape.focus);

    await openGiveUpConfirm(host);
    await host.evaluate("document.getElementById('thingsInRingsGiveUpCloseBtn').click()");
    await sleep(150);
    const afterKeep = JSON.parse(await host.evaluate(GIVE_UP_MODAL_PROBE));
    const keepActions = await host.evaluate("(window.__capturedActions || []).length");
    check(vp + " Keep playing closes the confirmation without sending an action",
      afterKeep.hidden === true && keepActions === 0, JSON.stringify({ hidden: afterKeep.hidden, actions: keepActions }));

    await openGiveUpConfirm(host);
    await host.evaluate("document.getElementById('thingsInRingsGiveUpConfirmBtn').click()");
    await host.waitFor("lastGameStatePayload.view.you_gave_up === true", "host gave up", 30000);
    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.players.some((p) => p.gave_up)", "give-up broadcast", 30000);
    }
    const giverView = JSON.parse(await host.evaluate("JSON.stringify({ youGaveUp: lastGameStatePayload.view.you_gave_up, hand: lastGameStatePayload.view.your_hand.length, handText: document.getElementById('thingsInRingsHand').textContent, status: document.getElementById('thingsInRingsStatusBody').textContent, legal: lastGameStatePayload.view.legal_actions, actions: window.__capturedActions || [] })"));
    const giverButton = JSON.parse(await host.evaluate(GIVE_UP_BUTTON_PROBE));
    const giverModal = JSON.parse(await host.evaluate(GIVE_UP_MODAL_PROBE));
    check(vp + " confirming gives up the Finder and empties their hand",
      giverView.youGaveUp === true && giverView.hand === 0 && giverButton.disabled === true && giverButton.legal === false &&
        !giverView.legal.includes("submit_play") && giverModal.hidden === true && giverView.actions.length === 1 && giverView.actions[0] === "give_up",
      JSON.stringify({ view: giverView, button: giverButton, modalHidden: giverModal.hidden }));
    check(vp + " the Finder who gave up is told they are out",
      /You gave up this round/.test(giverView.status) && /You gave up this round/.test(giverView.handText),
      giverView.status + " | " + giverView.handText.slice(0, 80));

    const others = JSON.parse(await players[1].evaluate("JSON.stringify({ noticeHidden: document.getElementById('thingsInRingsGiveUpNotice').classList.contains('hidden'), notice: document.getElementById('thingsInRingsGiveUpNoticeBody').textContent, last: lastGameStatePayload.view.last_give_up, playersText: document.getElementById('thingsInRingsPlayers').textContent, phase: lastGameStatePayload.view.phase })"));
    check(vp + " the other players see who gave up and keep playing",
      others.noticeHidden === false && /Ann gave up/.test(others.notice) && Boolean(others.last) && others.last.player_name === "Ann" &&
        /gave up/.test(others.playersText) && others.phase === "play",
      JSON.stringify(others));

    const turns = [];
    for (let step = 0; step < 6; step += 1) {
      const actor = await findActor(players);
      if (!actor) break;
      turns.push(actor.index);
      await playOneCard(actor, vp + " give-up turn " + (step + 1));
      const cycle = turns.filter((value, index) => index === 0 || value !== turns[index - 1]);
      if (cycle.length >= 3) break;
    }
    const cycle = turns.filter((value, index) => index === 0 || value !== turns[index - 1]);
    check(vp + " later turns skip the Finder who gave up",
      turns.length >= 3 && !turns.includes(0) && cycle.length >= 3 && cycle.every((value) => value === 1 || value === 2),
      JSON.stringify({ turns, cycle }));

    const second = players[1];
    await openGiveUpConfirm(second);
    await second.evaluate("document.getElementById('thingsInRingsGiveUpConfirmBtn').click()");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.phase === 'game_over'", "game over", 30000);
    }
    const ending = JSON.parse(await players[2].evaluate("JSON.stringify({ reason: lastGameStatePayload.view.winner_reason, winner: lastGameStatePayload.view.winner_name, you: lastGameStatePayload.view.you, winnerId: lastGameStatePayload.view.winner_player_id, status: document.getElementById('thingsInRingsStatusBody').textContent, wins: (lastGameStatePayload.view.players.find((p) => p.name === 'Cy') || {}).wins, legal: lastGameStatePayload.view.legal_actions })"));
    check(vp + " the last Finder standing wins when the others give up",
      ending.reason === "last_finder_standing" && ending.winner === "Cy" && ending.winnerId === ending.you && ending.wins === 1 &&
        /wins: every other Finder gave up/.test(ending.status),
      JSON.stringify(ending));
    // The Agent report opens by itself once the round is over.
    const reportOpen = JSON.parse(await host.evaluate(REPORT_PROBE));
    check(vp + " the Agent report opens at game over",
      reportOpen.hidden === false && reportOpen.visible === true && reportOpen.rowHidden === false &&
        reportOpen.focus === "thingsInRingsAgentReportCloseBtn",
      JSON.stringify({ hidden: reportOpen.hidden, visible: reportOpen.visible, rowHidden: reportOpen.rowHidden, focus: reportOpen.focus }));
    check(vp + " the report lists every judged word with the Agent's reason",
      reportOpen.entryCount > 0 && reportOpen.words.length === reportOpen.entryCount && reportOpen.words.every(Boolean) &&
        reportOpen.playCount > 0 && reportOpen.reasons.length === reportOpen.playCount + (reportOpen.clueCount ? 1 : 0) &&
        reportOpen.reasons.every((text) => /🤖/.test(text) && text.length > 2) &&
        reportOpen.reasons.some((text) => /开场线索理由/.test(text)) && reportOpen.reasons.some((text) => /裁决理由/.test(text)),
      JSON.stringify({ words: reportOpen.words, reasons: reportOpen.reasons, entryCount: reportOpen.entryCount, clueCount: reportOpen.clueCount, playCount: reportOpen.playCount }));
    check(vp + " the report shows the hidden rules and the words still in hand",
      ["rules", "clues", "plays", "hands"].every((key) => reportOpen.sections.includes(key)) &&
        reportOpen.ruleTexts.length === reportOpen.ringCount && reportOpen.ruleTexts.every((text) => !/Hidden Rule/.test(text)) &&
        reportOpen.handChips.length === reportOpen.handCards,
      JSON.stringify({ sections: reportOpen.sections, ruleTexts: reportOpen.ruleTexts, handChips: reportOpen.handChips, handCards: reportOpen.handCards }));
    check(vp + " the report modal stays inside the viewport",
      reportOpen.width > 0 && reportOpen.left >= -1 && reportOpen.right <= reportOpen.inner + 1 && reportOpen.docWidth <= reportOpen.inner + 1,
      JSON.stringify({ left: reportOpen.left, right: reportOpen.right, width: reportOpen.width, inner: reportOpen.inner, docWidth: reportOpen.docWidth }));
    await host.shot(vp + "-10a-agent-report");
    await host.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await host.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(150);
    const reportClosed = JSON.parse(await host.evaluate(REPORT_PROBE));
    check(vp + " Escape closes the report and returns focus to the Agent report button",
      reportClosed.hidden === true && reportClosed.visible === false && reportClosed.focus === "thingsInRingsAgentReportBtn",
      JSON.stringify({ hidden: reportClosed.hidden, focus: reportClosed.focus }));
    const revealed = JSON.parse(await players[2].evaluate(RINGS_SECTION_PROBE));
    check(vp + " the Rings rule cards return at game over and reveal the hidden rules",
      revealed.hidden === false && revealed.visible === true && revealed.cards.length > 0 &&
        revealed.cards.length === revealed.ruleTexts.length &&
        revealed.cards.every((text, index) => text === revealed.ruleTexts[index] && text !== "Hidden Rule"),
      JSON.stringify(revealed));
    await host.evaluate("document.getElementById('thingsInRingsRingsSection').scrollIntoView({ block: 'center' })");
    await host.shot(vp + "-10b-rules-revealed");
    await host.evaluate("document.getElementById('thingsInRingsAgentReportBtn').click()");
    await sleep(150);
    const reportAgain = JSON.parse(await host.evaluate(REPORT_PROBE));
    check(vp + " the Agent report button reopens the report",
      reportAgain.hidden === false && reportAgain.visible === true, JSON.stringify({ hidden: reportAgain.hidden, visible: reportAgain.visible }));
    await host.evaluate("document.getElementById('thingsInRingsAgentReportCloseBtn').click()");
    await sleep(100);
    const overButtons = [];
    for (const player of players) overButtons.push(JSON.parse(await player.evaluate(GIVE_UP_BUTTON_PROBE)));
    check(vp + " Give up is unavailable once the round is over",
      overButtons.every((state) => state.disabled === true && state.legal === false), JSON.stringify(overButtons));
    const layout = await host.evaluate(layoutProbe);
    check(vp + " give-up result layout has no horizontal overflow",
      layout.docWidth <= layout.inner + 1 && layout.bad.length === 0, JSON.stringify(layout));
    await host.evaluate("document.getElementById('thingsInRingsGiveUpNotice').scrollIntoView({ block: 'center' })");
    await host.shot(vp + "-10-giveup-result");

    const help = await host.evaluate(HELP_PROBE);
    check(vp + " help documents Give up in both languages",
      help.open === true && /认输/.test(help.zh) && /Give [Uu]p/.test(help.en), help.open ? "" : "help did not open");
    await host.evaluate("document.getElementById('thingsInRingsHelpModalCloseBtn').click()");
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " give-up flow raises no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.holdSeed = false;
    mock.state.holdJudge = false;
    for (const player of players) await closePlayer(player);
  }
}

async function runKnowerGiveUpFlow(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: false, count: 4 });
  const { host, players } = room;
  try {
    await startAndCapture(room);
    for (const player of players) {
      await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'seed_clues'", "knower seed phase", 30000);
    }
    let knower = null;
    for (const player of players) {
      if ((await player.evaluate("lastGameStatePayload.view.your_role")) === "knower") knower = player;
    }
    check(vp + " Knower-mode table seats a human Knower", Boolean(knower));
    const seedButton = JSON.parse(await players.find((player) => player !== knower).evaluate(GIVE_UP_BUTTON_PROBE));
    check(vp + " Knower mode hides Give up until the play phase",
      seedButton.exists === true && seedButton.disabled === true && seedButton.legal === false, JSON.stringify(seedButton));

    await driveKnowerSeeds(knower);
    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.phase === 'play'", "play phase", 40000);
    }
    const roles = [];
    for (const player of players) roles.push({ index: player.index, state: JSON.parse(await player.evaluate(GIVE_UP_BUTTON_PROBE)) });
    const knowerState = roles.find((entry) => entry.state.role === "knower");
    const finderStates = roles.filter((entry) => entry.state.role === "finder");
    check(vp + " Knower mode shows Give up to Finders only",
      Boolean(knowerState) && knowerState.state.exists && knowerState.state.visible === false && knowerState.state.legal === false &&
        finderStates.length === 3 && finderStates.every((entry) => entry.state.exists && entry.state.visible && !entry.state.disabled && entry.state.legal),
      JSON.stringify(roles));
    const knowerRings = JSON.parse(await knower.evaluate(RINGS_SECTION_PROBE));
    check(vp + " Knower mode keeps the Rings rule cards visible for the Knower",
      knowerRings.hidden === false && knowerRings.visible === true && knowerRings.cards.length > 0 &&
        knowerRings.cards.length === knowerRings.ruleTexts.length &&
        knowerRings.cards.every((text, index) => text === knowerRings.ruleTexts[index] && text !== "Hidden Rule"),
      JSON.stringify(knowerRings));
    const knowerReport = JSON.parse(await host.evaluate(REPORT_PROBE));
    check(vp + " Knower mode never shows an Agent report",
      knowerReport.hidden === true && knowerReport.rowHidden === true && knowerReport.entryCount === -1,
      JSON.stringify({ hidden: knowerReport.hidden, rowHidden: knowerReport.rowHidden, entryCount: knowerReport.entryCount }));

    const giver = players[finderStates[0].index];
    await giver.evaluate(ACTION_CAPTURE_PROBE);
    await openGiveUpConfirm(giver);
    await giver.evaluate("document.getElementById('thingsInRingsGiveUpConfirmBtn').click()");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.players.some((p) => p.gave_up)", "give-up broadcast", 30000);
    }
    const afterGiveUp = JSON.parse(await host.evaluate("JSON.stringify({ phase: lastGameStatePayload.view.phase, noticeHidden: document.getElementById('thingsInRingsGiveUpNotice').classList.contains('hidden'), notice: document.getElementById('thingsInRingsGiveUpNoticeBody').textContent, gaveUp: lastGameStatePayload.view.players.filter((p) => p.gave_up).map((p) => p.name) })"));
    const giverActions = await giver.evaluate("window.__capturedActions || []");
    check(vp + " a Finder can give up in Knower mode and the round continues",
      afterGiveUp.phase === "play" && afterGiveUp.noticeHidden === false && /gave up/.test(afterGiveUp.notice) &&
        afterGiveUp.gaveUp.length === 1 && giverActions.length === 1 && giverActions[0] === "give_up",
      JSON.stringify({ afterGiveUp, giverActions }));

    const actor = await findActor(players);
    check(vp + " another Finder still has a turn after the give-up",
      Boolean(actor) && actor.index !== giver.index, actor ? String(actor.index) : "no actor");
    if (actor) {
      await playOneCardWithKnower(actor, knower, vp + " knower give-up turn");
      const nextActor = await findActor(players);
      const phase = await knower.evaluate("lastGameStatePayload.view.phase");
      check(vp + " the Knower keeps judging and the Finder who gave up is skipped",
        Boolean(nextActor) && nextActor.index !== giver.index && phase === "play",
        JSON.stringify({ next: nextActor ? nextActor.index : null, phase }));
    }
    await host.shot(vp + "-11-knower-giveup");
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " Knower give-up flow raises no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.holdSeed = false;
    mock.state.holdJudge = false;
    for (const player of players) await closePlayer(player);
  }
}

let mockRef = null;
// TIR_AGENT_ONLY=viewport|failure|twoplayer|giveup|knower_giveup|unconfigured runs one flow; empty runs all of them.
const ONLY = process.env.TIR_AGENT_ONLY || "";
// TIR_AGENT_VIEWPORT=390 narrows every flow to one reference width.
const ONLY_VP = process.env.TIR_AGENT_VIEWPORT || "";
const pickViewport = (index) => VIEWPORTS.find((item) => item.name === ONLY_VP) || VIEWPORTS[index];
async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const mock = await startMockAgent();
  mockRef = mock;
  try {
    if (!ONLY || ONLY === "viewport") {
      for (const viewport of VIEWPORTS.filter((item) => !ONLY_VP || item.name === ONLY_VP)) await runViewport(viewport, mock);
    }
    if (!ONLY || ONLY === "failure") await runFailureFlow(pickViewport(1), mock);
    if (!ONLY || ONLY === "twoplayer") await runTwoPlayerFlow(pickViewport(1), mock);
    if (!ONLY || ONLY === "giveup") {
      for (const viewport of VIEWPORTS.filter((item) => !ONLY_VP || item.name === ONLY_VP)) await runGiveUpFlow(viewport, mock);
    }
    if (!ONLY || ONLY === "knower_giveup") {
      for (const viewport of VIEWPORTS.filter((item) => !ONLY_VP || item.name === ONLY_VP)) await runKnowerGiveUpFlow(viewport, mock);
    }
    if (!ONLY || ONLY === "unconfigured") await runUnconfiguredFlow(pickViewport(0), mock);
  } finally {
    mock.server.close();
  }
  const failed = results.filter((result) => !result.ok);
  console.log("SUMMARY " + (results.length - failed.length) + "/" + results.length + " passed");
  console.log("ROOMS " + JSON.stringify(Array.from(rooms)));
  console.log("MOCK_CALLS " + JSON.stringify(mockRef ? mockRef.state.calls : []));
  process.exit(failed.length ? 1 : 0);
}

main().catch((error) => {
  console.error("FATAL", error);
  console.error("ROOMS " + JSON.stringify(Array.from(rooms)));
  console.error("MOCK_CALLS " + JSON.stringify(mockRef ? mockRef.state.calls : []));
  launched.forEach((child) => { try { child.kill(); } catch (error) { /* ignore */ } });
  process.exit(2);
});
