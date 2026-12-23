"use strict";
// Browser acceptance for the Just One Agent judge (judge_mode = "agent").
// Drives three headless Chrome players over CDP (no Playwright needed) against a
// running server and a local mock OpenAI-compatible endpoint. Checks the lobby
// config, the Agent's clue and answer verdicts, hidden information, the four
// reference widths, and the blocked + Retry path.
//
// Usage:
//   python -m uvicorn app:app --host 127.0.0.1 --port 8766
//   ROOM_TEST_URL=http://127.0.0.1:8766 node tests/just_one_agent.browser.cjs
//
// Needs Google Chrome (override with CHROME_PATH) and Node 22+ (global WebSocket
// and fetch). Screenshots land in tmp/just_one_agent/shots and the ids of the
// rooms it creates in tmp/just_one_agent/rooms.txt.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TMP = path.join(__dirname, "..", "tmp", "just_one_agent");
const OUT = path.join(TMP, "shots");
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
    const state = { failAll: false, delayMs: 1200, calls: [] };
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        let system = "";
        try {
          const payload = JSON.parse(body || "{}");
          system = (payload.messages || []).map((message) => message.content).join("\n");
        } catch (error) { /* ignore */ }
        const rolePart = system.split("Your role:")[1] || "";
        const isClue = rolePart.includes("线索裁判");
        state.calls.push(isClue ? "clue_judge" : "answer_judge");
        setTimeout(() => {
          if (state.failAll) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: { message: "mock failure" } }));
            return;
          }
          const reply = isClue
            ? { cancel: [0], reason: "两条线索是同一个词。" }
            : { accept: true, reason: "只是错别字，算对。" };
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: JSON.stringify(reply) } }] }));
        }, state.delayMs);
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "jo-agent-chrome-"));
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

const layoutProbe = `(() => {
  const panel = document.getElementById('justOnePanel');
  const pr = panel.getBoundingClientRect();
  const bad = [];
  panel.querySelectorAll('*').forEach((node) => {
    const r = node.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    if (r.right > pr.right + 1 || r.left < pr.left - 1) bad.push(String(node.className || node.tagName));
  });
  return { docWidth: document.documentElement.scrollWidth, inner: innerWidth, left: pr.left, right: pr.right, bad: bad.slice(0, 8) };
})()`;

const HELP_PROBE = `(() => {
  document.getElementById('justOneHelpBtn').click();
  const dialog = document.querySelector('dialog[data-obg-help-game="just_one"]');
  if (!dialog) return { open: false, zh: "", en: "" };
  const readAll = () => {
    const tabs = Array.from(dialog.querySelectorAll('[data-obg-help-tab]'));
    if (!tabs.length) return (dialog.querySelector('.obg-help-body') || dialog).textContent;
    const parts = [];
    tabs.forEach((tab) => {
      tab.click();
      const body = dialog.querySelector('.obg-help-body');
      parts.push(body ? body.textContent : '');
    });
    return parts.join(' ');
  };
  dialog.querySelector('[data-obg-help-lang="zh"]').click();
  const zh = readAll();
  dialog.querySelector('[data-obg-help-lang="en"]').click();
  const en = readAll();
  return { open: dialog.open, zh, en };
})()`;

async function waitRoomReady(player, ready, label) {
  try {
    await player.waitFor(ready, label, 60000);
  } catch (error) {
    const dump = await player.evaluate("JSON.stringify({ connected: typeof socket !== 'undefined' && socket.connected, sessionReady: typeof roomSessionReady !== 'undefined' && roomSessionReady, room: typeof roomId !== 'undefined' ? roomId : null, game: typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.game_type, status: typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.status, assets: typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('just_one'), pageErrors: " + player.errors.length + " })");
    throw new Error(error.message + " | " + label + " state: " + dump + " | errors: " + player.errors.slice(0, 2).join(" / "));
  }
}

async function openRoom(viewport, mock, { withAgent }) {
  const agentConfig = { url: "http://127.0.0.1:" + mock.port + "/v1", api_key: "sk-local-test", model: "mock-model", effort: "" };
  const players = [
    await openPlayer(0, viewport, withAgent ? agentConfig : null),
    await openPlayer(1, viewport, null),
    await openPlayer(2, viewport, null),
  ];
  const [host] = players;
  const ready = "typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('just_one')";
  await host.evaluate("void socket.emit('room:create', { name: 'Ann', game_type: 'just_one' })");
  await waitRoomReady(host, ready, "host room");
  const roomId = await host.evaluate("roomId");
  rooms.add(roomId);
  fs.appendFileSync(path.join(TMP, "rooms.txt"), roomId + "\n");
  for (const [index, guest] of players.slice(1).entries()) {
    await guest.evaluate("void socket.emit('room:join', { room_id: " + JSON.stringify(roomId) + ", name: " + JSON.stringify(["Ben", "Cy"][index]) + " })");
    await waitRoomReady(guest, ready, "guest room");
  }
  for (const player of players) {
    await player.waitFor("currentRoomState && currentRoomState.players && currentRoomState.players.length === 3", "three players", 45000);
  }
  // Auto-ready normally covers everyone; only send room:ready for players who are not ready yet.
  for (const player of players) {
    const isReady = await player.evaluate("Boolean((currentRoomState.players.find((p) => p.player_id === playerId) || {}).ready)");
    if (!isReady) {
      await player.evaluate("void socket.emit('room:ready', { room_id: " + JSON.stringify(roomId) + ", ready: true })");
    }
  }
  try {
    await host.waitFor("!document.getElementById('startBtn').disabled", "start enabled", 45000);
  } catch (error) {
    const dump = await host.evaluate("JSON.stringify({ title: document.getElementById('startBtn').title, players: (currentRoomState.players || []).map((p) => [p.name, p.ready]), connected: socket.connected, sessionReady: roomSessionReady, assets: typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('just_one') })");
    throw new Error(error.message + " | host state: " + dump);
  }
  await host.evaluate("(() => { const panel = document.getElementById('roomControlsPanel'); if (panel.classList.contains('collapsed')) document.getElementById('roomControlsToggleBtn').click(); })()");
  return { players, host, roomId };
}

async function enableAgentJudge(room) {
  const { host, players } = room;
  await host.evaluate("(() => { const s = document.getElementById('justOneJudgeSelect'); s.value = 'agent'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await host.waitFor("typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.agent && currentRoomState.agent.enabled && currentRoomState.agent.configured", "agent configured", 20000);
  for (const guest of players.slice(1)) {
    await guest.waitFor("document.getElementById('justOneJudgeSelect') && document.getElementById('justOneJudgeSelect').value === 'agent'", "guest judge sync", 15000);
  }
}

async function startGame(room) {
  await room.host.evaluate("document.getElementById('startBtn').click()");
  for (const player of room.players) {
    await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.stage === 'pick'", "pick stage", 20000);
  }
  const ids = [];
  for (const player of room.players) ids.push(await player.evaluate("lastGameStatePayload.view.you"));
  const guesserId = await room.host.evaluate("lastGameStatePayload.view.guesser");
  const guesser = room.players[ids.indexOf(guesserId)];
  const writers = room.players.filter((player, index) => ids[index] !== guesserId);
  return { guesser, writers };
}

async function writeAllClues(room, writers) {
  const perWriter = await room.host.evaluate("lastGameStatePayload.view.clues_per_player");
  for (let slot = 0; slot < perWriter; slot += 1) {
    for (let w = 0; w < writers.length; w += 1) {
      const player = writers[w];
      const clue = "w" + w + slot + "x";
      await player.evaluate("(() => { const n = document.getElementById('justOneClue" + slot + "'); n.value = " + JSON.stringify(clue) + "; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-jo-write=\"" + slot + "\"]').click(); })()");
      await player.waitFor("lastGameStatePayload.view.players.find(m => m.player_id === lastGameStatePayload.view.you).clues_written >= " + (slot + 1), "clue written", 15000);
    }
  }
}

async function runViewport(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, players } = room;
  try {
    const defaultJudge = await host.evaluate("document.getElementById('justOneJudgeSelect').value");
    check(vp + " lobby judge defaults to player vote", defaultJudge === "vote", defaultJudge);
    const defaultHint = await host.evaluate("document.getElementById('justOneJudgeHint').textContent");
    check(vp + " lobby hint describes the vote", /vote/i.test(defaultHint), defaultHint);

    await enableAgentJudge(room);
    const hint = await host.evaluate("document.getElementById('justOneJudgeHint').textContent");
    check(vp + " lobby hint reports the Agent is ready", /Agent ready/.test(hint), hint);
    const config = await host.evaluate("window.getJustOneConfig()");
    check(vp + " start config carries judge_mode agent", config && config.judge_mode === "agent", JSON.stringify(config));
    await host.shot(vp + "-1-lobby-config");

    check(vp + " Agent settings button stays hidden while the Agent is ready",
      (await host.evaluate("document.getElementById('justOneJudgeSettingsBtn').hidden")) === true);

    const { guesser, writers } = await startGame(room);
    check(vp + " table runs in agent mode", (await host.evaluate("lastGameStatePayload.view.judge_mode")) === "agent");
    await guesser.evaluate("document.querySelector('[data-jo-pick=\"1\"]').click()");
    for (const player of players) await player.waitFor("lastGameStatePayload.view.stage === 'clues'", "clues stage", 15000);
    await writers[0].shot(vp + "-2-clues");

    await writeAllClues(room, writers);
    await writers[0].waitFor("['compare','guess','round_end'].includes(lastGameStatePayload.view.stage)", "compare", 15000);
    const writerAction = await writers[0].evaluate("document.getElementById('justOneAction').textContent");
    check(vp + " compare stage shows the Agent waiting note", /🤖/.test(writerAction), writerAction.trim().slice(0, 90));
    const voteControls = await writers[0].evaluate("document.querySelectorAll('[data-jo-confirm-votes],[data-jo-vote]').length");
    check(vp + " no vote controls in agent mode", voteControls === 0, String(voteControls));
    const guesserAction = await guesser.evaluate("document.getElementById('justOneAction').textContent");
    check(vp + " guesser is told to keep eyes closed", /eyes closed/i.test(guesserAction), guesserAction.trim().slice(0, 90));
    await writers[0].shot(vp + "-3-compare-waiting");

    for (const player of players) await player.waitFor("lastGameStatePayload.view.stage === 'guess'", "guess stage", 20000);
    const easelText = await writers[0].evaluate("document.getElementById('justOneEasels').textContent");
    check(vp + " easel shows the Agent cancellation", /Cancelled by the Agent/.test(easelText));
    check(vp + " no vote tally in agent mode", !/\d+\/\d+/.test(easelText), easelText.trim().slice(0, 90));
    const guesserLeak = await guesser.evaluate("lastGameStatePayload.view.easels.some(e => e.cancelled && e.text)");
    check(vp + " guesser cannot read cancelled clues", guesserLeak === false);
    check(vp + " Agent reason is hidden from the guesser", (await guesser.evaluate("lastGameStatePayload.view.agent_compare")) === null);
    const writerNote = await writers[0].evaluate("lastGameStatePayload.view.agent_compare");
    check(vp + " Agent reason is visible to writers", Boolean(writerNote && /同一个词/.test(writerNote.reason)), JSON.stringify(writerNote));

    await guesser.evaluate("(() => { const n = document.getElementById('justOneGuess'); n.value = 'zzz'; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-jo-guess=\"1\"]').click(); })()");
    await host.waitFor("['judge','round_end'].includes(lastGameStatePayload.view.stage)", "judge stage", 15000);
    const judgeNote = await host.evaluate("document.getElementById('justOneAction').textContent");
    check(vp + " judge stage shows the Agent waiting note", /🤖/.test(judgeNote), judgeNote.trim().slice(0, 90));
    check(vp + " no Accept/Reject buttons in agent mode", (await host.evaluate("document.querySelectorAll('[data-jo-judge]').length")) === 0);
    await host.shot(vp + "-4-judge-waiting");

    for (const player of players) await player.waitFor("lastGameStatePayload.view.stage === 'round_end'", "round end", 20000);
    const resultText = await host.evaluate("document.getElementById('justOneResult').textContent");
    check(vp + " round result shows the Agent reasons", /Answer accepted/.test(resultText) && /错别字/.test(resultText), resultText.trim().slice(0, 140));
    await host.shot(vp + "-5-round-result");

    for (const [index, player] of players.entries()) {
      const layout = await player.evaluate(layoutProbe);
      check(vp + " layout player " + (index + 1) + " has no horizontal overflow",
        layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
        JSON.stringify(layout));
    }
    const help = await host.evaluate(HELP_PROBE);
    check(vp + " help dialog opens", help.open === true);
    check(vp + " help mentions Agent judging (zh)", /Agent 判定/.test(help.zh), help.zh.includes("Agent 判定") ? "" : help.zh.slice(0, 120));
    check(vp + " help mentions Agent judging (en)", /Agent judging/.test(help.en), help.en.includes("Agent judging") ? "" : help.en.slice(0, 120));
    await host.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await host.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(150);
    check(vp + " Escape closes help", (await host.evaluate("(() => { const d = document.querySelector('dialog[data-obg-help-game=\"just_one\"]'); return !d || !d.open; })()")) === true);
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    for (const player of players) await closePlayer(player);
  }
}

async function runUnconfiguredFlow(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: false });
  const { host, players } = room;
  try {
    await host.evaluate("(() => { const s = document.getElementById('justOneJudgeSelect'); s.value = 'agent'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await host.waitFor("/Save Agent settings/.test(document.getElementById('justOneJudgeHint').textContent)", "settings prompt", 15000);
    check(vp + " unconfigured host is told to save Agent settings", true);
    const visible = await host.evaluate("(() => { const b = document.getElementById('justOneJudgeSettingsBtn'); return !b.hidden && b.getClientRects().length > 0; })()");
    check(vp + " Agent settings button appears", visible === true);
    await host.shot(vp + "-7-agent-settings-prompt");
    await host.evaluate("document.getElementById('justOneJudgeSettingsBtn').click()");
    await sleep(150);
    check(vp + " Agent settings button opens the room settings", (await host.evaluate("!document.getElementById('settingsModal').classList.contains('hidden')")) === true);
    await host.evaluate("document.getElementById('settingsCloseBtn').click()");
    await sleep(150);
    check(vp + " room settings close again", (await host.evaluate("document.getElementById('settingsModal').classList.contains('hidden')")) === true);
  } finally {
    for (const player of players) await closePlayer(player);
  }
}

async function runFailureFlow(viewport, mock) {
  const vp = viewport.name;
  mock.state.failAll = true;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, players } = room;
  try {
    await enableAgentJudge(room);
    const { guesser, writers } = await startGame(room);
    await guesser.evaluate("document.querySelector('[data-jo-pick=\"1\"]').click()");
    for (const player of players) await player.waitFor("lastGameStatePayload.view.stage === 'clues'", "clues stage", 15000);
    await writeAllClues(room, writers);
    await host.waitFor("!document.getElementById('agentMask').classList.contains('hidden')", "agent mask", 30000);
    const maskTitle = await host.evaluate("document.getElementById('agentMaskTitle').textContent");
    const maskMessage = await host.evaluate("document.getElementById('agentMaskMessage').textContent");
    check(vp + " failure shows the Agent mask", maskTitle === "Agent paused" && maskMessage.length > 0, maskTitle + " / " + maskMessage);
    check(vp + " mask offers Retry only", (await host.evaluate("!document.getElementById('agentRetryBtn').classList.contains('hidden') && document.getElementById('agentRemoveBtn').classList.contains('hidden')")));
    await host.shot(vp + "-6-agent-blocked");
    mock.state.failAll = false;
    await host.evaluate("document.getElementById('agentErrorModalCloseBtn').click()");
    await host.evaluate("document.getElementById('agentRetryBtn').click()");
    for (const player of players) await player.waitFor("lastGameStatePayload.view.stage === 'guess'", "retry recovers", 30000);
    check(vp + " retry recovers the game", true);
    check(vp + " mask hides after retry", await host.evaluate("document.getElementById('agentMask').classList.contains('hidden')"));
  } finally {
    for (const player of players) await closePlayer(player);
  }
}

let mockRef = null;
// JO_AGENT_ONLY=viewport|failure|unconfigured runs one flow; empty runs all of them.
const ONLY = process.env.JO_AGENT_ONLY || "";
async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const mock = await startMockAgent();
  mockRef = mock;
  try {
    if (!ONLY || ONLY === "viewport") for (const viewport of VIEWPORTS) await runViewport(viewport, mock);
    if (!ONLY || ONLY === "failure") await runFailureFlow(VIEWPORTS[1], mock);
    if (!ONLY || ONLY === "unconfigured") await runUnconfiguredFlow(VIEWPORTS[0], mock);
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
