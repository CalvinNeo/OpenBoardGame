"use strict";
// Live-room browser check for the Fake Artist Agent failure flow.
// Drives one headless Chrome player over CDP against a running server and a
// local mock OpenAI-compatible endpoint. Verifies:
//   - a failed model call parks the room: one popup, mask over the game panel
//   - the masked panel is inert and offers Retry only (no Remove, no Leave)
//   - one Retry really re-calls the model and the game resumes
//   - an unusable reply parks the room too, without a second popup per episode
//   - a seat the sponsor may not fund parks the room before any model call
//
// Usage (needs a running server; pick a free port if 8766 is taken):
//   python3 -m uvicorn app:app --host 127.0.0.1 --port 8766
//   ROOM_TEST_URL=http://127.0.0.1:8766 node tests/fake_artist_agent_room.browser.cjs
//
// Environment: ROOM_TEST_URL, CHROME_PATH, WIDTHS (default "320,390,1024,1440").
// Screenshots land in tmp/fake_artist_agent_room.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "fake_artist_agent_room");
const GAME = "fake_artist";
const VIEWPORTS = (process.env.WIDTHS || "320,390,1024,1440").split(",").map((value) => {
  const width = Number(value);
  return { name: String(width), width, height: width < 600 ? 740 : 900, mobile: width < 600 };
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok) });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

function startMockAgent() {
  return new Promise((resolve) => {
    const state = { mode: "ok", delayMs: 60, calls: [] };
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        let payload = {};
        try { payload = JSON.parse(body || "{}"); } catch (error) { /* ignore */ }
        const flat = JSON.stringify((payload.messages || []).filter((m) => m.role === "user").map((m) => m.content));
        const isVoter = flat.includes('"suspects"');
        const isGuesser = flat.includes('"candidates"');
        state.calls.push({ hasImage: flat.includes("data:image/"), isVoter, isGuesser, at: Date.now() });
        setTimeout(() => {
          if (state.mode === "fail500") {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: { message: "mock failure" } }));
            return;
          }
          let reply;
          if (state.mode === "bad_reply") {
            // Schema-valid, but every point is the same: the game cannot use it.
            reply = { points: [[100, 100], [100, 100]], reason: "一个点" };
          } else if (isVoter) {
            reply = { suspect: 1, reason: "那笔像在乱画" };
          } else if (isGuesser) {
            reply = { guess: "mock", reason: "和轮廓最接近" };
          } else {
            reply = { points: [[120, 80], [300, 260], [360, 320]], reason: "补一条外轮廓线" };
          }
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
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      return await launchChromeOnce();
    } catch (error) {
      lastError = error;
      await sleep(500 * attempt);
    }
  }
  throw lastError;
}

async function launchChromeOnce() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "fa-live-chrome-"));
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

async function openPlayer(viewport, agentConfig) {
  const chrome = await launchChrome();
  const cdp = await connect(chrome.wsUrl);
  const errors = [];
  cdp.on((message) => {
    if (message.method === "Runtime.exceptionThrown") {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
  });
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.mobile,
  });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: viewport.mobile, maxTouchPoints: viewport.mobile ? 5 : 1 });
  if (agentConfig) {
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: "try { localStorage.setItem('openboardgame:agent_config', " + JSON.stringify(JSON.stringify(agentConfig)) + "); } catch (error) {}",
    });
  }
  const evaluate = async (expression) => {
    const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      throw new Error("page error: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text)
        + " | expr: " + String(expression).slice(0, 160));
    }
    return result.result.value;
  };
  const waitFor = async (expression, label, timeout) => {
    const deadline = Date.now() + (timeout || 20000);
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await sleep(120);
    }
    const dump = await evaluate("JSON.stringify({ connected: typeof socket !== 'undefined' && socket.connected, room: typeof roomId !== 'undefined' ? roomId : null, status: typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.status, phase: typeof lastGameStatePayload !== 'undefined' && lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase, agent: typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.agent, toggle: (() => { const box = document.getElementById('roomAgentConfigBox'); const toggle = document.getElementById('roomAgentToggle'); return { boxClass: box ? box.className : null, disabled: toggle ? toggle.disabled : null, hint: (document.getElementById('roomAgentHint') || {}).textContent, ls: localStorage.getItem('openboardgame:agent_config'), hasLocal: typeof hasAgentConfig === 'function' ? hasAgentConfig() : 'n/a', panelClass: (document.getElementById('roomControlsPanel') || {}).className }; })(), errors: " + JSON.stringify(errors.slice(0, 2)) + " })");
    throw new Error("timeout waiting for " + label + " | " + dump);
  };
  const shot = async (name) => {
    const image = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(image.data, "base64"));
  };
  const click = async (x, y) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  };
  await cdp.send("Page.navigate", { url: BASE });
  await waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList && cachedGameList.length > 0", "socket", 60000);
  await evaluate(`(() => {
    window.__agentErrors = [];
    window.__gameActions = [];
    window.__systemErrors = [];
    socket.on('agent:error', (data) => { window.__agentErrors.push(data && data.kind ? data.kind : 'unknown'); });
    socket.on('system:error', (data) => { window.__systemErrors.push(data && data.message ? data.message : 'unknown'); });
    const original = socket.emit.bind(socket);
    socket.emit = function (event, data) {
      if (event === 'game:action') window.__gameActions.push(data && data.action ? data.action.type : 'unknown');
      return original.apply(null, Array.prototype.slice.call(arguments));
    };
  })()`);
  return { chrome, cdp, evaluate, waitFor, shot, click, errors };
}

async function closePlayer(player) {
  try { player.cdp.close(); } catch (error) { /* ignore */ }
  player.chrome.child.kill();
  launched.delete(player.chrome.child);
  await sleep(150);
  try { fs.rmSync(player.chrome.profile, { recursive: true, force: true }); } catch (error) { /* ignore */ }
}

async function openRoom(viewport, mock) {
  const agentConfig = { url: "http://127.0.0.1:" + mock.port + "/v1", api_key: "sk-local-test", model: "mock-model", effort: "" };
  const host = await openPlayer(viewport, agentConfig);
  const ready = "typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('" + GAME + "')";
  await host.evaluate("void socket.emit('room:create', { name: 'Ann', game_type: '" + GAME + "' })");
  await host.waitFor(ready, "host room", 60000);
  const roomId = await host.evaluate("roomId");
  for (let index = 0; index < 3; index += 1) {
    await host.evaluate("void socket.emit('room:add_bot', { room_id: " + JSON.stringify(roomId) + " })");
    await host.waitFor("currentRoomState.players.length === " + (index + 2), "bot " + (index + 1), 30000);
  }
  await host.evaluate("(() => { const panel = document.getElementById('roomControlsPanel'); if (panel.classList.contains('collapsed')) document.getElementById('roomControlsToggleBtn').click(); })()");
  await host.waitFor("!document.getElementById('roomAgentConfigBox').classList.contains('hidden') && !document.getElementById('roomAgentToggle').disabled", "shared agent toggle", 20000);
  await host.evaluate("document.getElementById('roomAgentToggle').click()");
  await host.waitFor("currentRoomState.agent && currentRoomState.agent.enabled && currentRoomState.agent.configured", "agent configured", 30000);
  const isReady = await host.evaluate("Boolean((currentRoomState.players.find((p) => p.player_id === playerId) || {}).ready)");
  if (!isReady) {
    await host.evaluate("void socket.emit('room:ready', { room_id: " + JSON.stringify(roomId) + ", ready: true })");
  }
  await host.waitFor("!document.getElementById('startBtn').disabled", "start enabled", 30000);
  return { host, roomId };
}

// Opens a room, starts the game, and leaves the table waiting on the first
// bot seat with the mock in `mode`. The sponsor must be a real artist, or the
// real-artist bot seats stay with the built-in bot and never reach the Agent.
async function prepareRoom(viewport, mock, mode, wantRole = "real") {
  const maxAttempts = wantRole === "fake" ? 24 : 8;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const room = await openRoom(viewport, mock);
    const { host, roomId } = room;
    try {
      await host.evaluate("document.getElementById('startBtn').click()");
      await host.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.your_role", "role", 30000);
      const role = await host.evaluate("lastGameStatePayload.view.your_role");
      if (role !== wantRole) {
        console.log("  (host is a " + role + " artist, wanted " + wantRole + "; opening another room)");
        await closePlayer(host);
        continue;
      }
      const phase = await host.evaluate("lastGameStatePayload.view.phase");
      if (phase === "color_select") {
        const color = await host.evaluate(`(() => {
          const v = lastGameStatePayload.view;
          const used = new Set((v.players || []).map((p) => p.color).filter(Boolean));
          return (v.colors || []).find((entry) => !used.has(entry)) || null;
        })()`);
        if (!color) throw new Error("no free color");
        await host.evaluate("void socket.emit('game:action', { room_id: " + JSON.stringify(roomId) + ", action: { type: 'choose_color', color: " + JSON.stringify(color) + " } })");
      }
      await host.waitFor("lastGameStatePayload.view.phase === 'draw' && lastGameStatePayload.view.current_turn && lastGameStatePayload.view.current_turn.player_id === playerId", "human turn", 30000);
      mock.state.mode = mode;
      mock.state.calls.length = 0;
      await host.evaluate("void socket.emit('game:action', { room_id: " + JSON.stringify(roomId) + ", action: { type: 'submit_stroke', points: [[60, 60], [140, 120], [200, 180]] } })");
      await host.waitFor("lastGameStatePayload.view.strokes.some((stroke) => stroke.player_id === playerId)", "human stroke", 30000);
      return room;
    } catch (error) {
      await closePlayer(host);
      throw error;
    }
  }
  throw new Error("could not get a sponsor with the wanted role: " + wantRole);
}

const MASK_PROBE = `JSON.stringify((() => {
  const maskEl = document.getElementById('agentMask');
  const panel = document.querySelector('.game-panel');
  const body = document.querySelector('.game-panel > .panel-body');
  const mr = maskEl.getBoundingClientRect();
  const pr = panel.getBoundingClientRect();
  const buttons = Array.from(maskEl.querySelectorAll('button')).map((button) => ({
    id: button.id,
    text: button.textContent.trim(),
    hidden: button.classList.contains('hidden'),
  }));
  const view = lastGameStatePayload && lastGameStatePayload.view ? lastGameStatePayload.view : {};
  return {
    visible: !maskEl.classList.contains('hidden'),
    title: document.getElementById('agentMaskTitle').textContent,
    message: document.getElementById('agentMaskMessage').textContent,
    hint: document.getElementById('agentMaskHint').textContent,
    buttons,
    visibleButtons: buttons.filter((button) => !button.hidden).map((button) => button.text),
    panelMasked: panel.classList.contains('agent-masked'),
    bodyInert: body ? body.inert : null,
    coversPanel: mr.left <= pr.left + 1 && mr.right >= pr.right - 1 && mr.top <= pr.top + 1 && mr.bottom >= pr.bottom - 1,
    popupVisible: !document.getElementById('agentErrorModal').classList.contains('hidden'),
    blocked: currentRoomState && currentRoomState.agent ? currentRoomState.agent.blocked : null,
    removable: currentRoomState && currentRoomState.agent ? currentRoomState.agent.removable : null,
    agentErrors: window.__agentErrors || [],
    systemErrors: window.__systemErrors || [],
    gameActions: window.__gameActions || [],
    docWidth: document.documentElement.scrollWidth,
    innerWidth,
    hasLeaveButton: /leave/i.test(maskEl.textContent || ''),
    pending: view.agent_pending || null,
    turn: view.current_turn || null,
    strokes: (view.strokes || []).length,
  };
})())`;

async function probe(host) {
  return JSON.parse(await host.evaluate(MASK_PROBE));
}

// The room state carries the blocked decision; the last game state broadcast
// keeps the bot seat as the current turn, and no built-in bot stroke landed.
function parkedOnAgentMove(mask) {
  const seat = mask.blocked && typeof mask.blocked.key === "string" ? mask.blocked.key.split(":").pop() : null;
  return Boolean(mask.blocked && mask.blocked.role === "artist" && mask.turn
    && seat === mask.turn.player_id && mask.strokes === 1);
}

async function waitMask(host, label) {
  await host.waitFor("!document.getElementById('agentMask').classList.contains('hidden')", label, 90000);
  return probe(host);
}

async function scenarioCallFailure(viewport, mock) {
  const vp = viewport.name;
  const room = await prepareRoom(viewport, mock, "fail500");
  const { host, roomId } = room;
  try {
    let mask = await waitMask(host, "agent mask after a failed call");
    check(vp + " A failed call shows the Agent mask over the game panel",
      mask.visible && mask.panelMasked && mask.coversPanel && mask.title === "Agent paused" && mask.message.length > 0,
      mask.title + " / " + mask.message);
    check(vp + " A failed call pops exactly one error dialog",
      mask.popupVisible && mask.agentErrors.length === 1, JSON.stringify(mask.agentErrors));
    check(vp + " A mask offers Retry only (no Remove, no Leave)",
      JSON.stringify(mask.visibleButtons) === JSON.stringify(["Retry"]) && !mask.hasLeaveButton && mask.removable === false,
      JSON.stringify(mask.buttons));
    check(vp + " A masked game panel is inert", mask.bodyInert === true);
    check(vp + " A masked page has no horizontal overflow", mask.docWidth <= mask.innerWidth + 1,
      mask.docWidth + " <= " + mask.innerWidth);
    check(vp + " A room state carries the blocked reason", Boolean(mask.blocked && mask.blocked.kind), JSON.stringify(mask.blocked));
    check(vp + " A room stays parked on the Agent move (no built-in bot stroke)",
      parkedOnAgentMove(mask),
      JSON.stringify({ blocked: mask.blocked, turn: mask.turn, strokes: mask.strokes }));

    // The server refuses game actions while the room is parked.
    await host.evaluate("void socket.emit('game:action', { room_id: " + JSON.stringify(roomId) + ", action: { type: 'submit_stroke', points: [[10, 10], [20, 20]] } })");
    await sleep(400);
    mask = await probe(host);
    check(vp + " A game actions are refused while parked",
      mask.systemErrors.some((message) => /agent/i.test(message)) && mask.strokes === 1,
      JSON.stringify(mask.systemErrors));

    // Closing the one-time popup leaves the mask in place.
    await host.evaluate("document.getElementById('agentErrorModalCloseBtn').click()");
    mask = await probe(host);
    check(vp + " A closing the popup keeps the mask", !mask.popupVisible && mask.visible);

    // A real click on the canvas lands on the mask, not the game.
    const target = JSON.parse(await host.evaluate(`(() => {
      const canvas = document.getElementById('fakeArtistCanvas');
      canvas.scrollIntoView({ block: 'center' });
      const rect = canvas.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);
      const hit = document.elementFromPoint(x, y);
      return JSON.stringify({ x, y, inMask: Boolean(hit && hit.closest('#agentMask')), before: window.__gameActions.length });
    })()`));
    await host.click(target.x, target.y);
    await sleep(250);
    const afterClick = await host.evaluate("window.__gameActions.length");
    check(vp + " A a real click on the canvas is swallowed by the mask",
      target.inMask && afterClick === target.before, JSON.stringify(target) + " after=" + afterClick);
    await host.shot(vp + "-A-blocked");

    // One Retry re-calls the model and the game resumes.
    mock.state.mode = "ok";
    const callsBefore = mock.state.calls.length;
    await host.evaluate("document.getElementById('agentRetryBtn').click()");
    await host.waitFor("document.getElementById('agentMask').classList.contains('hidden')", "mask hidden", 90000);
    await host.waitFor("lastGameStatePayload.view.strokes.filter((stroke) => stroke.player_id !== playerId).length >= 1", "agent stroke", 30000);
    mask = await probe(host);
    check(vp + " A one Retry re-calls the model and the stroke lands",
      mock.state.calls.length > callsBefore && mask.agentErrors.length === 1 && !mask.visible,
      "calls " + callsBefore + " -> " + mock.state.calls.length);
    await host.shot(vp + "-A-resumed");
  } finally {
    mock.state.mode = "ok";
    await closePlayer(host);
  }
}

async function scenarioUnusableReply(viewport, mock) {
  const vp = viewport.name;
  const room = await prepareRoom(viewport, mock, "bad_reply");
  const { host } = room;
  try {
    let mask = await waitMask(host, "agent mask after an unusable reply");
    check(vp + " B an unusable reply parks the room",
      mask.visible && Boolean(mask.blocked) && mask.blocked.kind === "invalid_output", JSON.stringify(mask.blocked));
    check(vp + " B the unusable reply is parked without runtime retries",
      mock.state.calls.length === 1, "calls=" + mock.state.calls.length);
    check(vp + " B the episode pops exactly one dialog",
      mask.popupVisible && mask.agentErrors.length === 1, JSON.stringify(mask.agentErrors));
    check(vp + " B the room stays parked on the Agent move",
      parkedOnAgentMove(mask),
      JSON.stringify({ blocked: mask.blocked, turn: mask.turn, strokes: mask.strokes }));
    await host.evaluate("document.getElementById('agentErrorModalCloseBtn').click()");

    // Retry while the reply is still unusable: the model is asked again, the
    // room parks again, and no second dialog appears for this episode.
    await host.evaluate("document.getElementById('agentRetryBtn').click()");
    await host.waitFor("window.__lastMaskAt !== undefined || true", "noop", 1000);
    await sleep(1200);
    await host.waitFor("!document.getElementById('agentMask').classList.contains('hidden')", "second park", 90000);
    mask = await probe(host);
    check(vp + " B one Retry re-calls the model after a refused reply",
      mock.state.calls.length === 2, "calls=" + mock.state.calls.length);
    check(vp + " B a repeated refusal in the same episode pops no extra dialog",
      mask.agentErrors.length === 1 && mask.visible, JSON.stringify(mask.agentErrors));

    // Third refusal: the mask asks the player to check the Agent setup.
    await host.evaluate("document.getElementById('agentRetryBtn').click()");
    await sleep(1200);
    await host.waitFor("!document.getElementById('agentMask').classList.contains('hidden') && /Check your Agent setup/.test(document.getElementById('agentMaskMessage').textContent)", "setup hint", 90000);
    mask = await probe(host);
    check(vp + " B three refusals switch the mask to the setup hint",
      mock.state.calls.length === 3 && /Check your Agent setup/.test(mask.message) && mask.agentErrors.length === 1,
      "calls=" + mock.state.calls.length + " / " + mask.message);
    await host.shot(vp + "-B-setup-hint");

    // External fix, then Retry: the game resumes.
    mock.state.mode = "ok";
    await host.evaluate("document.getElementById('agentRetryBtn').click()");
    await host.waitFor("document.getElementById('agentMask').classList.contains('hidden')", "mask hidden after fix", 90000);
    await host.waitFor("lastGameStatePayload.view.strokes.filter((stroke) => stroke.player_id !== playerId).length >= 1", "agent stroke", 30000);
    mask = await probe(host);
    check(vp + " B Retry after an external fix resumes the game",
      !mask.visible && !mask.panelMasked && mask.agentErrors.length === 1 && mock.state.calls.length >= 4,
      JSON.stringify(mask.agentErrors) + " calls=" + mock.state.calls.length);
    await host.shot(vp + "-B-resumed");
  } finally {
    mock.state.mode = "ok";
    await closePlayer(host);
  }
}

// Scenario C: the sponsor is the fake artist, so the real artist bot seat on
// turn must not put the word into a prompt. The room parks on the sponsor
// gate before any model call, the built-in bot does not step in, and Retry
// cannot clear it.
async function scenarioSponsorGate(viewport, mock) {
  const vp = viewport.name;
  const room = await prepareRoom(viewport, mock, "ok", "fake");
  const { host, roomId } = room;
  try {
    let mask = await waitMask(host, "agent mask after the sponsor gate");
    check(vp + " C a seat the sponsor may not fund parks the room",
      mask.visible && Boolean(mask.blocked) && mask.blocked.kind === "sponsor_gate" && /secret word/.test(mask.message),
      JSON.stringify(mask.blocked));
    check(vp + " C the gate parks before any model call",
      mock.state.calls.length === 0, "calls=" + mock.state.calls.length);
    check(vp + " C the gate pops exactly one dialog",
      mask.popupVisible && mask.agentErrors.length === 1, JSON.stringify(mask.agentErrors));
    check(vp + " C the built-in bot does not step in for a gated seat",
      parkedOnAgentMove(mask), JSON.stringify({ blocked: mask.blocked, turn: mask.turn, strokes: mask.strokes }));
    check(vp + " C the gate mask offers Retry only and the panel is inert",
      JSON.stringify(mask.visibleButtons) === JSON.stringify(["Retry"]) && mask.bodyInert === true,
      JSON.stringify(mask.buttons));
    await host.shot(vp + "-C-sponsor-gate");
    await host.evaluate("document.getElementById('agentErrorModalCloseBtn').click()");

    // Retry cannot clear a sponsor gate: no model call, no second dialog.
    await host.evaluate("document.getElementById('agentRetryBtn').click()");
    await sleep(1200);
    mask = await waitMask(host, "still parked after Retry");
    check(vp + " C Retry keeps a gated room parked without asking the model",
      mask.visible && Boolean(mask.blocked) && mask.blocked.kind === "sponsor_gate"
      && mock.state.calls.length === 0 && mask.agentErrors.length === 1,
      JSON.stringify(mask.agentErrors) + " calls=" + mock.state.calls.length);
    await host.evaluate("void socket.emit('game:action', { room_id: " + JSON.stringify(roomId) + ", action: { type: 'submit_stroke', points: [[10, 10], [20, 20]] } })");
    await sleep(400);
    mask = await probe(host);
    check(vp + " C game actions stay refused behind a sponsor gate",
      mask.systemErrors.some((message) => /agent/i.test(message)) && mask.strokes === 1,
      JSON.stringify(mask.systemErrors));
  } finally {
    mock.state.mode = "ok";
    await closePlayer(host);
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const mock = await startMockAgent();
  try {
    for (const viewport of VIEWPORTS) {
      await scenarioCallFailure(viewport, mock);
      await scenarioUnusableReply(viewport, mock);
      await scenarioSponsorGate(viewport, mock);
    }
  } finally {
    mock.server.close();
    for (const child of Array.from(launched)) child.kill();
  }
  const failed = results.filter((item) => !item.ok);
  console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  for (const child of Array.from(launched)) child.kill();
  process.exit(2);
});
