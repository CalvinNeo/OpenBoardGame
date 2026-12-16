"use strict";
// Browser acceptance for Azul: Stained Glass of Sintra (花砖物语：琉璃之光).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node tests/azul_sintra.browser.cjs
//
// Screenshots are written to tmp/azul_sintra/.
//
// Headless Chrome stops acknowledging touch events after an Escape key event
// is dispatched over the protocol, even on a page that does not load the game.
// The touch passes therefore run first and close dialogs with their Close
// buttons. Escape is checked afterwards with the mouse.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8791";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "azul_sintra");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "360", width: 360, height: 640, mobile: true },
  { name: "375", width: 375, height: 667, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
];
const NARROW_MOUSE = { name: "390-mouse", width: 390, height: 844, mobile: false };
const COLOR_NAMES = { blue: "Blue", yellow: "Yellow", red: "Red", orange: "Orange", white: "White" };
const SELECTED = "document.querySelectorAll('.sintra-pane-btn.is-selected, .sintra-chip.is-selected').length";
const CONFIRM = q("#azulSintraAction .sintra-btn--primary");
const DOCK_HIDDEN = "document.getElementById('azulSintraDock').hidden";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: Boolean(ok), detail: detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "sintra-chrome-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const child = spawn(CHROME, [
    "--headless=new",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + profile,
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1280,900",
    "about:blank",
  ], { stdio: ["ignore", "ignore", "ignore"] });
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
      const page = list.find((target) => target.type === "page");
      if (page) return { child: child, wsUrl: page.webSocketDebuggerUrl };
    } catch (error) {
      /* the debugger is not up yet */
    }
    await sleep(200);
  }
  child.kill();
  throw new Error("Chrome did not start");
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const listeners = [];
    let nextId = 1;
    const client = {
      send(method, params) {
        return new Promise((ok, fail) => {
          const id = nextId++;
          pending.set(id, { ok: ok, fail: fail, method: method });
          ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
        });
      },
      on(listener) {
        listeners.push(listener);
      },
      close() {
        ws.close();
      },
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

function q(selector) {
  return "document.querySelector(" + JSON.stringify(selector) + ")";
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const chrome = await launchChrome();
  const cdp = await connect(chrome.wsUrl);
  const pageErrors = [];
  cdp.on((message) => {
    if (message.method === "Runtime.exceptionThrown") {
      pageErrors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
    if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
      const text = message.params.entry.text + " " + (message.params.entry.url || "");
      if (!/favicon/.test(text)) pageErrors.push(text);
    }
  });

  const evaluate = async (expression) => {
    const result = await cdp.send("Runtime.evaluate", { expression: expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      throw new Error("page error: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    }
    return result.result.value;
  };
  const waitFor = async (expression, timeout, label) => {
    const deadline = Date.now() + (timeout || 20000);
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await sleep(150);
    }
    throw new Error("timeout waiting for " + (label || expression));
  };
  const setViewport = async (vp) => {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: vp.width, height: vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });
    await sleep(350);
  };
  const shot = async (name) => {
    const image = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(image.data, "base64"));
  };
  const touchTap = async (x, y) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x, y: y, id: 1 }] });
    await sleep(40);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const mouseClick = async (x, y) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x, y: y });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x, y: y, button: "left", clickCount: 1 });
    await sleep(30);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x, y: y, button: "left", clickCount: 1 });
  };
  const mouseMove = async (x, y) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x, y: y });
  };
  const press = (x, y, vp) => (vp.mobile ? touchTap(x, y) : mouseClick(x, y));
  const escapeKey = async () => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(250);
  };
  // Scrolls the element found by the expression into view and returns its centre.
  // The game re-renders on every state update, so the node is looked up again after
  // the scroll settles and only measured while it is still the node that was scrolled.
  const centreOf = async (expression) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const point = await evaluate("(async () => { const node = " + expression + "; if (!node) return null; node.scrollIntoView({ block: 'center', inline: 'nearest' }); await new Promise((r) => setTimeout(r, 140)); const again = " + expression + "; if (!again || again !== node || !node.isConnected) return null; const rect = node.getBoundingClientRect(); if (!rect.width || !rect.height) return null; return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height }; })()");
      if (point) return point;
    }
    return null;
  };
  const pressExpr = async (expression, vp) => {
    const point = await centreOf(expression);
    if (!point) throw new Error("control not found: " + expression);
    await press(point.x, point.y, vp);
    await sleep(220);
    return point;
  };

  const state = () => evaluate("(() => { const v = window.azulSintraDebug.getView(); if (!v) return null; const me = v.players.find((p) => p.player_id === v.you); return { phase: v.phase, round: v.round, turn: v.current_turn, you: v.you, legal: v.legal_actions, pending: v.pending, ready: v.ready, over: v.game_over, winner: v.winner, glazier: me.glazier, side: v.board_side }; })()");
  const choose = () => evaluate("(() => { const v = window.azulSintraDebug.getView(); const me = v.players.find((p) => p.player_id === v.you); const free = (slot, color) => slot.pattern.filter((space, k) => slot.panes[k] === null && (space === color || space === 'joker')).length; const sources = []; v.factories.forEach((factory, index) => { if (factory.length) sources.push({ type: 'factory', index: index, tiles: factory }); }); sources.push({ type: 'center', index: null, tiles: v.center }); let best = null; sources.forEach((source) => { v.colors.forEach((color) => { const count = source.tiles.filter((tile) => tile === color).length; if (!count) return; me.strips.forEach((slot, index) => { if (slot.removed || index < me.glazier) return; const f = free(slot, color); if (!f) return; const placed = Math.min(f, count); const broken = count - placed; const filled = slot.panes.filter((pane) => pane !== null).length; const completes = filled + placed === slot.pattern.length; const score = placed * 10 - broken * 6 + (completes ? 5 : 0) + filled - (source.type === 'center' && v.center_token ? 2 : 0); if (!best || score > best.score) best = { type: source.type, index: source.index, color: color, slot: index, score: score }; }); }); }); if (!best) { const source = sources[0]; best = { type: source.type, index: source.index, color: source.tiles[0], slot: -1, score: 0 }; } return best; })()");
  const startSideB = async () => {
    const oldRoom = await evaluate("currentRoomState ? currentRoomState.room_id : ''");
    await evaluate("void socket.emit('room:create', { name: 'Tester', game_type: 'azul_sintra' })");
    await waitFor("currentRoomState && currentRoomState.game_type === 'azul_sintra' && currentRoomState.status === 'lobby' && currentRoomState.room_id !== " + JSON.stringify(oldRoom), 10000, "side B room");
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 1' })");
    await sleep(300);
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id, config: { board_side: 'B' } })");
    await waitFor("window.azulSintraDebug.getView() && window.azulSintraDebug.getView().board_side === 'B' && window.azulSintraDebug.getView().legal_actions.length > 0", 30000, "side B game");
  };
  // Side B only asks which pane to keep when a completed strip holds two colours or more.
  // This chooser prefers building such strips and avoids finishing single-colour ones.
  const chooseMixed = () => evaluate("(() => { const v = window.azulSintraDebug.getView(); const me = v.players.find((p) => p.player_id === v.you); const free = (slot, color) => slot.pattern.filter((space, k) => slot.panes[k] === null && (space === color || space === 'joker')).length; const sources = []; v.factories.forEach((factory, index) => { if (factory.length) sources.push({ type: 'factory', index: index, tiles: factory }); }); sources.push({ type: 'center', index: null, tiles: v.center }); let best = null; sources.forEach((source) => { v.colors.forEach((color) => { const count = source.tiles.filter((tile) => tile === color).length; if (!count) return; me.strips.forEach((slot, index) => { if (slot.removed || index < me.glazier) return; const f = free(slot, color); if (!f) return; const placed = Math.min(f, count); const broken = count - placed; const filled = slot.panes.filter((pane) => pane !== null).length; const completes = filled + placed === slot.pattern.length; const colours = new Set(slot.panes.filter((pane) => pane !== null).concat(new Array(placed).fill(color))).size; let score = placed * 10 - broken * 6 + filled; if (completes) score += colours >= 2 ? 60 : -30; else if (colours >= 2) score += 8; if (!best || score > best.score) best = { type: source.type, index: source.index, color: color, slot: index, score: score }; }); }); }); if (!best) { const source = sources[0]; best = { type: source.type, index: source.index, color: source.tiles[0], slot: -1, score: 0 }; } return best; })()");
  const paneExpr = (pick) => (pick.type === "factory"
    ? "Array.from(document.querySelectorAll('.sintra-pane-btn')).find((b) => b.getAttribute('aria-label') === " + JSON.stringify("Take " + COLOR_NAMES[pick.color] + " from Factory " + (pick.index + 1)) + ")"
    : "Array.from(document.querySelectorAll('.sintra-chip')).find((b) => (b.getAttribute('aria-label') || '').endsWith(" + JSON.stringify(COLOR_NAMES[pick.color] + " from the center") + "))");
  // Bots act at once and can take several moves in a row, so a turn is only chosen
  // once the view says it is the tester's move, and it ends once the turn has left.
  const myTurn = "(() => { const v = window.azulSintraDebug.getView(); return v.current_turn === v.you && v.legal_actions.indexOf('take_panes') >= 0; })()";
  const marketKey = "(() => { const v = window.azulSintraDebug.getView(); return JSON.stringify([v.round, v.phase, v.factories, v.center, v.center_token]); })()";
  const turnDone = (before) => "(() => { const v = window.azulSintraDebug.getView(); return v.current_turn !== v.you || v.phase !== 'drafting' || JSON.stringify([v.round, v.phase, v.factories, v.center, v.center_token]) !== " + JSON.stringify(before) + "; })()";
  const takeTurn = async (vp, pickWith) => {
    await waitFor(myTurn, 8000, "your turn");
    const before = await evaluate(marketKey);
    const pick = await (pickWith || choose)();
    await pressExpr(paneExpr(pick), vp);
    if (pick.slot >= 0) await pressExpr(q('.sintra-col[data-slot="' + pick.slot + '"] .sintra-strip'), vp);
    await pressExpr(CONFIRM, vp);
    await waitFor(turnDone(before), 8000, "turn to finish");
  };

  const layout = () => evaluate("(() => { const rect = (node) => { if (!node) return null; const r = node.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; }; const overflow = []; document.querySelectorAll('.sintra-root button, .sintra-root h3, .sintra-root summary, .sintra-root .sintra-stat, .sintra-root .sintra-opp-line, .sintra-root .sintra-dock-title').forEach((node) => { if (node.scrollWidth > node.clientWidth + 1) overflow.push(node.className + ': ' + node.textContent.slice(0, 30)); }); const columns = document.querySelectorAll('#azulSintraGrid .sintra-col'); const space = document.querySelector('#azulSintraGrid .sintra-space'); const factoryPane = document.querySelector('.sintra-pane-btn .sintra-pane, .sintra-chip .sintra-pane'); return { innerWidth: window.innerWidth, innerHeight: window.innerHeight, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight, fit: document.querySelector('.game-panel').classList.contains('sintra-fit'), room: document.getElementById('azulSintraOpponents').classList.contains('has-room'), status: rect(document.getElementById('azulSintraStatus')), market: rect(document.getElementById('azulSintraMarket')), palace: rect(document.getElementById('azulSintraPalace')), action: rect(document.getElementById('azulSintraAction')), side: rect(document.getElementById('azulSintraSide')), body: rect(document.getElementById('azulSintraPalaceBody')), grid: rect(document.getElementById('azulSintraGrid')), strip: rect(columns.length ? columns[columns.length - 1].querySelector('.sintra-strip') : null), dock: rect(document.getElementById('azulSintraDock')), space: rect(space), factoryPane: rect(factoryPane), title: rect(document.querySelector('.game-panel-title h2')), reconnect: rect(document.getElementById('gameReconnectBtn')), hint: rect(document.getElementById('azulSintraHintBtn')), help: rect(document.getElementById('azulSintraHelpBtn')), explain: rect(document.getElementById('azulSintraExplainBtn')), turnCut: (() => { const b = document.querySelector('.sintra-turn b'); return b ? b.scrollWidth > b.clientWidth + 1 : false; })(), overflow: overflow }; })()");
  const overlaps = (a, b) => Boolean(a) && Boolean(b) && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const sameRow = (a, b) => Boolean(a) && Boolean(b) && a.width > 0 && b.width > 0 && a.top < b.bottom - 8 && b.top < a.bottom - 8;
  const round = (value) => Math.round(value * 10) / 10;
  const WAITING_VIEW = "(() => { const real = window.azulSintraDebug.getView(); const v = JSON.parse(JSON.stringify(real)); const other = v.players.find((p) => p.player_id !== v.you); v.current_turn = other.player_id; v.legal_actions = []; v.log = v.log.concat([{ kind: 'take', player_id: other.player_id, source: 'factory', source_index: 0, color: 'blue', count: 2, slot: 1, placed: 2, broken: 0, token: false, lost: 0, round: v.round }]); window.__sintraRealView = real; window.renderAzulSintraGameState({ view: v }); })()";
  const WAITING_REPORT = "(() => { const bar = document.getElementById('azulSintraAction'); const icons = Array.from(bar.querySelectorAll('.sintra-mark, .sintra-pane')).map((n) => Math.round(n.getBoundingClientRect().width)); return { waiting: bar.classList.contains('is-waiting'), text: bar.textContent, height: Math.round(bar.getBoundingClientRect().height), biggest: icons.length ? Math.max(...icons) : 0 }; })()";
  // Bots move too fast to look at the waiting bar live, so somebody else's turn is rendered on purpose.
  const checkWaitingBar = async (label) => {
    await evaluate(WAITING_VIEW);
    await sleep(250);
    const waiting = await evaluate(WAITING_REPORT);
    check(label + ": on another player's turn the action bar stays one line tall with small icons", waiting.waiting && /took/.test(waiting.text) && waiting.height <= 44 && waiting.biggest > 0 && waiting.biggest <= 20, "bar " + waiting.height + "px, largest icon " + waiting.biggest + "px");
    await evaluate("window.renderAzulSintraGameState({ view: window.__sintraRealView })");
    await sleep(150);
  };

  let vp = VIEWPORTS[4];
  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'azul_sintra'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists the game with a strategic AI mark", catalog && catalog.zh === "花砖物语：琉璃之光" && catalog.ai === true && catalog.min === 2 && catalog.max === 4, JSON.stringify(catalog));

    await evaluate("void socket.emit('room:create', { name: 'Tester', game_type: 'azul_sintra' })");
    await waitFor("currentRoomState && currentRoomState.game_type === 'azul_sintra' && currentRoomState.status === 'lobby'", 10000, "room");
    await waitFor("!document.getElementById('azulSintraConfigBox').classList.contains('hidden')", 5000, "palace side option");
    check("Room Control shows the palace side option in the lobby", true);
    for (let index = 1; index <= 2; index++) {
      await evaluate("void socket.emit('room:add_bot', { name: 'Bot " + index + "' })");
      await sleep(250);
    }
    await waitFor("currentRoomState.players.length === 3", 10000, "three players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id, config: { board_side: 'A' } })");
    await waitFor("document.querySelectorAll('#azulSintraGrid .sintra-col').length === 12 && window.azulSintraDebug.getView() && window.azulSintraDebug.getView().legal_actions.length > 0", 30000, "palace grid");
    check("Room config is hidden once the game starts", await evaluate("document.getElementById('azulSintraConfigBox').classList.contains('hidden')"));
    const header = await evaluate("(() => { const actions = document.getElementById('azulSintraHeaderActions'); return { shown: getComputedStyle(actions).display !== 'none', order: Array.from(actions.children).map((b) => b.textContent), title: document.querySelector('.game-panel-title h2').textContent }; })()");
    check("Header shows Hint to the left of Help", header.shown && header.order[0] === "Hint" && header.order[1] === "Help", JSON.stringify(header));

    // One move first, so the layout is measured on a table that is in play and
    // most factories still hold panes.
    await setViewport(vp);
    await takeTurn(vp);

    // ---------- layout at the six sizes ----------
    for (const item of VIEWPORTS) {
      vp = item;
      await setViewport(item);
      await evaluate("window.scrollTo(0, 0)");
      await sleep(250);
      const info = await layout();
      const phone = item.width <= 900;
      const label = item.name + "px";
      const pane = info.space ? round(info.space.width) : "?";
      const where = (info.fit ? "one screen" : "scrolling") + ", pane " + pane + "px, grid bottom " + (info.grid ? round(info.grid.bottom) : "?") + " of " + info.innerHeight;
      check(label + ": no page-wide horizontal scroll", info.scrollWidth <= info.innerWidth, "scrollWidth " + info.scrollWidth + " / innerWidth " + info.innerWidth);
      check(label + ": palace grid fits the viewport width", info.grid && info.grid.left >= 0 && info.grid.right <= info.innerWidth, info.grid ? "grid " + round(info.grid.left) + "-" + round(info.grid.right) : "missing");
      check(label + ": market, palace and players do not overlap", !overlaps(info.market, info.palace) && !overlaps(info.palace, info.side) && !overlaps(info.market, info.side));
      check(label + ": palace panes are at least 24px", info.space && info.space.width >= 23.9 && info.factoryPane && info.factoryPane.width >= 23.9, "palace pane " + pane + "px, market pane " + (info.factoryPane ? round(info.factoryPane.width) : "?") + "px");
      check(label + ": the game title stays on one line", info.title && info.title.height > 0 && info.title.height <= 30, info.title ? round(info.title.height) + "px high" : "missing");
      check(label + ": Reconnect, Hint and Help stay on one line", sameRow(info.reconnect, info.help) && sameRow(info.hint, info.help) && info.hint.left < info.help.left && info.help.right <= info.innerWidth,
        info.hint && info.help ? "hint " + round(info.hint.top) + "-" + round(info.hint.bottom) + " help " + round(info.help.top) + "-" + round(info.help.bottom) + " reconnect " + round(info.reconnect.top) + "-" + round(info.reconnect.bottom) : "missing");
      check(label + ": the Explain entry docked in Room Control is visible", info.explain && info.explain.width >= (phone ? 40 : 20) && info.explain.right <= item.width,
        info.explain ? round(info.explain.width) + "px wide" : "missing");
      check(label + ": no text overflows its control", info.overflow.length === 0, info.overflow.join(" | "));
      check(label + ": the turn name is not cut off", !info.turnCut, "cut " + info.turnCut);
      if (phone && info.fit) {
        check(label + ": the whole game fits one screen", info.scrollHeight <= info.innerHeight + 1 && info.side.bottom <= info.innerHeight + 0.5, where + ", page " + info.scrollHeight);
        check(label + ": the palace is not clipped", info.grid.bottom <= info.body.bottom + 0.5 && info.grid.right <= info.body.right + 0.5 && info.grid.top >= info.body.top - 0.5, where);
      } else if (phone) {
        check(label + ": market, action bar and strips share the first screen", info.strip && info.strip.bottom <= info.innerHeight + 0.5, where + ", last strip bottom " + (info.strip ? round(info.strip.bottom) : "?"));
      } else {
        check(label + ": the market sits beside the palace", info.market.right <= info.palace.left + 1, "market right " + round(info.market.right) + ", palace left " + round(info.palace.left));
      }
      await shot("layout-" + item.name);
    }

    // ---------- touch interactions at 390 ----------
    vp = VIEWPORTS[3];
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    const gridBefore = (await layout()).grid;
    const pick = await choose();
    await pressExpr(paneExpr(pick), vp);
    check("390px: tapping a colour selects the group", (await evaluate(SELECTED)) >= 1, "selected " + (await evaluate(SELECTED)));
    const gridAfter = (await layout()).grid;
    check("390px: selecting a colour does not resize the palace", Math.abs(gridAfter.height - gridBefore.height) < 0.6 && Math.abs(gridAfter.width - gridBefore.width) < 0.6, round(gridBefore.height) + " -> " + round(gridAfter.height));
    if (pick.slot >= 0) {
      await pressExpr(q('.sintra-col[data-slot="' + pick.slot + '"] .sintra-strip'), vp);
      const text = await evaluate("document.getElementById('azulSintraAction').textContent");
      const cut = await evaluate("(() => { const m = document.querySelector('#azulSintraAction .sintra-action-main'); return m.scrollHeight - m.clientHeight; })()");
      check("390px: tapping a strip shows the confirmation with counts", /place \d+/.test(text) && await evaluate("document.getElementById('azulSintraAction').classList.contains('is-confirm')"), text);
      check("390px: the confirmation line is not cut off", cut <= 1, "hidden " + cut + "px");
      await shot("select-390");
    } else {
      const text = await evaluate("document.getElementById('azulSintraAction').textContent");
      check("390px: with no space in reach the confirmation offers to break all", /break all/i.test(text), text);
    }
    await pressExpr(q("#azulSintraStatus .sintra-round-label"), vp);
    check("390px: tapping empty space cancels the selection", (await evaluate(SELECTED)) === 0);
    await pressExpr(q(".sintra-round-track"), vp);
    const tip = await evaluate("(() => { const node = document.getElementById('azulSintraTip'); return { shown: !node.hidden, text: node.textContent }; })()");
    check("390px: tapping the round indicator shows a tooltip", tip.shown && tip.text.length > 20, tip.text.slice(0, 40));
    await sleep(3300);
    check("390px: the tooltip disappears after three seconds", await evaluate("document.getElementById('azulSintraTip').hidden"));

    await pressExpr(q(".sintra-opp"), vp);
    const oppDock = await evaluate("(() => { const d = document.getElementById('azulSintraDock'); const box = d.querySelector('.sintra-opp-detail'); return { open: !d.hidden, text: d.textContent, mini: d.querySelectorAll('.sintra-mini-col').length, overflow: box ? box.scrollWidth - box.clientWidth : 0 }; })()");
    check("390px: tapping an opponent opens their palace", oppDock.open && oppDock.mini === 8 && /Score/.test(oppDock.text), oppDock.text.slice(0, 60));
    check("390px: the opponent panel fits without sideways scrolling", oppDock.overflow <= 1, "overflow " + oppDock.overflow + "px");
    await shot("opponent-390");
    await pressExpr(q("#azulSintraDock .sintra-btn"), vp);
    check("390px: Close closes the opponent panel", await evaluate(DOCK_HIDDEN));
    await pressExpr(q("#azulSintraLogBtn"), vp);
    const logDock = await evaluate("(() => { const d = document.getElementById('azulSintraDock'); const list = d.querySelector('.sintra-log-list'); return { open: !d.hidden, items: d.querySelectorAll('.sintra-log-list li').length, overflow: list ? list.scrollWidth - list.clientWidth : 0 }; })()");
    check("390px: Log opens the move list", logDock.open && logDock.items >= 3 && logDock.overflow <= 1, "entries " + logDock.items + ", overflow " + logDock.overflow + "px");
    await shot("log-390");
    await pressExpr(q("#azulSintraStatus .sintra-round-label"), vp);
    check("390px: tapping empty space closes the Log", await evaluate(DOCK_HIDDEN));
    await checkWaitingBar("390px");
    await shot("waiting-390");

    await pressExpr(q("#azulSintraHintBtn"), vp);
    const hint = await evaluate("(() => { const d = document.querySelector('.obg-hint-dialog[open]'); return d ? { text: d.querySelector('.obg-help-body').textContent, items: d.querySelectorAll('.sintra-hint-list li').length } : null; })()");
    check("390px: Hint opens the shared dialog with advice", hint && hint.items >= 1 && hint.text.length > 30, hint ? hint.text.slice(0, 50) : "no dialog");
    await pressExpr("document.querySelector('.obg-hint-dialog[open] [data-obg-help-lang=\"en\"]')", vp);
    const hintEn = await evaluate("(() => { const d = document.querySelector('.obg-hint-dialog[open]'); return d ? { text: d.querySelector('.obg-help-body').textContent, lang: d.querySelector('.obg-help-body').lang } : null; })()");
    check("390px: Hint switches to English", hintEn && hintEn.lang === "en" && /Your turn|Take/.test(hintEn.text), hintEn ? hintEn.text.slice(0, 50) : "no dialog");
    await shot("hint-390");
    await pressExpr("document.querySelector('.obg-hint-dialog[open] .obg-help-close')", vp);
    check("390px: Close closes Hint", await evaluate("!document.querySelector('.obg-hint-dialog[open]')"));

    await pressExpr(q("#azulSintraHelpBtn"), vp);
    const help = await evaluate("(() => { const d = document.querySelector('.obg-help-dialog[open]'); return d ? { tabs: d.querySelectorAll('.obg-help-tab').length, text: d.textContent } : null; })()");
    check("390px: Help opens with tabbed sections", help && help.tabs >= 4 && /Glazier/.test(help.text), help ? "tabs " + help.tabs : "no dialog");
    const tabIds = await evaluate("Array.from(document.querySelectorAll('.obg-help-dialog[open] .obg-help-tab')).map((b) => b.dataset.obgHelpTab)");
    const tabExpr = (id) => "document.querySelector('.obg-help-dialog[open] .obg-help-tab[data-obg-help-tab=" + JSON.stringify(id) + "]')";
    let helpOverflow = 0;
    let helpShort = "";
    for (const id of tabIds) {
      await pressExpr(tabExpr(id), vp);
      const tab = await evaluate("(() => { const b = document.querySelector('.obg-help-dialog[open] .obg-help-body'); return { over: b.scrollWidth - b.clientWidth, len: b.textContent.trim().length }; })()");
      if (tab.over > helpOverflow) helpOverflow = tab.over;
      if (tab.len < 40) helpShort = id;
    }
    check("390px: every Help tab has text and no sideways scrolling", tabIds.length >= 8 && helpOverflow <= 1 && !helpShort, tabIds.length + " tabs, overflow " + helpOverflow + "px" + (helpShort ? ", short " + helpShort : ""));
    await pressExpr(tabExpr("flow"), vp);
    const figures = await evaluate("(() => { const imgs = Array.from(document.querySelectorAll('.obg-help-dialog[open] .sintra-help-figure img')); return { count: imgs.length, loaded: imgs.filter((img) => img.complete && img.naturalWidth > 0).length, wide: imgs.filter((img) => img.getBoundingClientRect().right > img.parentElement.getBoundingClientRect().right + 1).length, legends: document.querySelectorAll('.obg-help-dialog[open] .sintra-help-legend').length }; })()");
    check("390px: the Flow tab shows three numbered screenshots that load and fit", figures.count === 3 && figures.loaded === 3 && figures.wide === 0 && figures.legends === 3, JSON.stringify(figures));
    await shot("help-dialog-390");
    await pressExpr("document.querySelector('.obg-help-dialog[open] .obg-help-close')", vp);
    check("390px: Close closes Help", await evaluate("!document.querySelector('.obg-help-dialog[open]')"));

    await pressExpr(q("#azulSintraExplainBtn"), vp);
    const explaining = await evaluate("document.body.classList.contains('obg-explaining')");
    await pressExpr(q("#azulSintraAction"), vp);
    const explained = await evaluate("(() => { const d = document.querySelector('.obg-explain-dialog[open]'); return d ? d.textContent : ''; })()");
    check("390px: Explain mode describes the tapped element", explaining && /Action bar/.test(explained), explained.slice(0, 50));
    await pressExpr("document.querySelector('.obg-explain-dialog[open] .obg-help-close')", vp);
    check("390px: Explain mode ends after reading an element", await evaluate("!document.body.classList.contains('obg-explaining') && !document.querySelector('.obg-explain-dialog[open]')"));

    // Records every state in which the action bar showed somebody else's move.
    await evaluate("(() => { window.__sintraWait = []; const bar = document.getElementById('azulSintraAction'); new MutationObserver(() => { if (bar.classList.contains('is-waiting')) window.__sintraWait.push(bar.textContent); }).observe(bar, { attributes: true, childList: true, subtree: true, characterData: true }); })()");

    // ---------- play a whole game on side A with touch ----------
    let resetTested = false;
    let roundShot = false;
    let finalShot = false;
    let turns = 0;
    const deadline = Date.now() + 420000;
    while (Date.now() < deadline) {
      const now = await state();
      if (!now || now.over) break;
      if (now.phase === "round_end") {
        if (!roundShot) {
          roundShot = true;
          const info = await layout();
          const dockText = await evaluate("document.getElementById('azulSintraDock').textContent");
          check("Round summary lists every player and the next bonus colour", /Placed/.test(dockText) && /Next Round/.test(dockText), dockText.slice(0, 60));
          check("Round summary stays inside the viewport", info.dock && info.dock.left >= 0 && info.dock.right <= info.innerWidth && info.dock.bottom <= info.innerHeight, info.dock ? round(info.dock.left) + "-" + round(info.dock.right) : "missing");
          check("Round summary table fits the panel without sideways scrolling", await evaluate("(() => { const box = document.querySelector('#azulSintraDock .sintra-table-scroll'); return box.scrollWidth <= box.clientWidth + 1; })()"));
          await shot("round-end-390");
          await pressExpr(q("#azulSintraDock .sintra-btn"), vp);
          check("View board tucks the round summary away", await evaluate("document.getElementById('azulSintraDock').classList.contains('is-min')"));
          await pressExpr(q("#azulSintraDock .sintra-btn"), vp);
        }
        if (now.legal.indexOf("next_round") >= 0) {
          await pressExpr(q("#azulSintraDock .sintra-btn--primary"), vp);
          await waitFor("window.azulSintraDebug.getView().phase !== 'round_end' || window.azulSintraDebug.getView().ready.indexOf(window.azulSintraDebug.getView().you) >= 0", 8000, "next round");
        } else {
          await sleep(250);
        }
        continue;
      }
      if (now.phase === "final_review") {
        if (!finalShot) {
          finalShot = true;
          const dockText = await evaluate("document.getElementById('azulSintraDock').textContent");
          check("Final scoring table lists every scoring step", /Total/.test(dockText) && /Palace/.test(dockText) && /Glass/.test(dockText) && /Confirm/.test(dockText), dockText.slice(0, 60));
          check("Final scoring table fits the panel without sideways scrolling", await evaluate("(() => { const box = document.querySelector('#azulSintraDock .sintra-table-scroll'); return box.scrollWidth <= box.clientWidth + 1; })()"));
          await shot("final-390");
        }
        if (now.legal.indexOf("confirm_end") >= 0) {
          await pressExpr(q("#azulSintraDock .sintra-btn--primary"), vp);
          await waitFor("window.azulSintraDebug.getView().game_over || window.azulSintraDebug.getView().ready.indexOf(window.azulSintraDebug.getView().you) >= 0", 8000, "confirm end");
        } else {
          await sleep(250);
        }
        continue;
      }
      if (now.turn !== now.you) {
        await sleep(200);
        continue;
      }
      if (!resetTested && now.glazier > 0 && now.legal.indexOf("reset_glazier") >= 0) {
        resetTested = true;
        await pressExpr(q("#azulSintraAction .sintra-btn"), vp);
        const armed = await evaluate("document.getElementById('azulSintraAction').textContent");
        check("Reset glazier asks for confirmation in place", /Confirm reset/.test(armed), armed);
        const beforeReset = await evaluate(marketKey);
        await pressExpr(CONFIRM, vp);
        await waitFor(turnDone(beforeReset), 8000, "reset");
        const after = await state();
        check("Reset glazier moves the glazier back to the leftmost strip", after.glazier === 0, "glazier " + after.glazier);
        continue;
      }
      await takeTurn(vp);
      turns += 1;
    }
    const end = await state();
    check("A full game on side A reaches the final scores", Boolean(end) && end.over === true, end ? "round " + end.round + ", phase " + end.phase + ", turns " + turns : "no state");
    check("The game lasted six rounds", Boolean(end) && end.round === 6, end ? "round " + end.round : "");
    check("Every player confirmed before the game ended", (await evaluate("currentRoomState.status")) === "game_over", await evaluate("currentRoomState.status"));
    const finalInfo = await layout();
    check("Final score table stays inside the viewport", finalInfo.dock && finalInfo.dock.left >= 0 && finalInfo.dock.right <= finalInfo.innerWidth, finalInfo.dock ? round(finalInfo.dock.left) + "-" + round(finalInfo.dock.right) : "missing");
    await shot("game-over-390");
    const waiting = await evaluate("window.__sintraWait || []");
    const botMove = waiting.find((text) => /Bot \d/.test(text) && /(took|completed|moved)/.test(text));
    check("The action bar showed each bot move while it was not your turn", Boolean(botMove), waiting.length + " waiting states, e.g. " + (botMove || "none").slice(0, 70));

    // ---------- side B: touch at 320, then the mouse ----------
    await startSideB();

    vp = VIEWPORTS[0];
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(200);
    const info320 = await layout();
    check("320px: the whole palace ends inside the first screen", info320.grid && info320.grid.bottom <= info320.innerHeight + 0.5, (info320.fit ? "one screen" : "scrolling") + ", pane " + (info320.space ? round(info320.space.width) : "?") + "px, grid bottom " + (info320.grid ? round(info320.grid.bottom) : "?") + " of " + info320.innerHeight);
    const pick320 = await choose();
    await pressExpr(paneExpr(pick320), vp);
    if (pick320.slot >= 0) await pressExpr(q('.sintra-col[data-slot="' + pick320.slot + '"] .sintra-strip'), vp);
    await shot("select-320");
    const before320 = await evaluate(marketKey);
    await pressExpr(CONFIRM, vp);
    await waitFor(turnDone(before320), 8000, "turn at 320");
    check("320px: a turn can be played with touch", true);

    vp = NARROW_MOUSE;
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(200);
    const infoNarrow = await layout();
    const miniShown = await evaluate("(() => { const mini = document.querySelector('.sintra-opp .sintra-mini'); return mini ? getComputedStyle(mini).display !== 'none' : false; })()");
    check("390px wide: a two-player game shows the opponent's mini palace when there is room", infoNarrow.room && miniShown && infoNarrow.fit && infoNarrow.side.bottom <= infoNarrow.innerHeight + 0.5, "room " + infoNarrow.room + ", mini " + miniShown + ", side bottom " + round(infoNarrow.side.bottom) + " of " + infoNarrow.innerHeight);
    await shot("layout-390-two-players");
    await pressExpr(q("#azulSintraLogBtn"), vp);
    check("390px wide: clicking Log opens the move list", !(await evaluate(DOCK_HIDDEN)));
    await escapeKey();
    check("390px wide: Escape closes the Log", await evaluate(DOCK_HIDDEN));

    vp = VIEWPORTS[4];
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    const pickB = await choose();
    await pressExpr(paneExpr(pickB), vp);
    check("1024px: clicking a colour selects the group", (await evaluate(SELECTED)) >= 1, "selected " + (await evaluate(SELECTED)));
    if (pickB.slot >= 0) {
      await pressExpr(q('.sintra-col[data-slot="' + pickB.slot + '"] .sintra-strip'), vp);
      const text = await evaluate("document.getElementById('azulSintraAction').textContent");
      check("1024px: clicking a strip shows the confirmation with counts", /place \d+/.test(text), text);
    }
    await shot("select-1024");
    await pressExpr(q("#azulSintraAction .sintra-btn:not(.sintra-btn--primary)"), vp);
    check("1024px: Cancel clears the selection", (await evaluate(SELECTED)) === 0);
    const point = await centreOf(q(".sintra-round-track"));
    await mouseMove(point.x, point.y);
    await sleep(250);
    const hoverTip = await evaluate("(() => { const node = document.getElementById('azulSintraTip'); return { shown: !node.hidden, text: node.textContent }; })()");
    check("1024px: hovering the round indicator shows a tooltip", hoverTip.shown && hoverTip.text.length > 20, hoverTip.text.slice(0, 40));
    await mouseMove(2, 2);
    await sleep(200);
    await pressExpr(paneExpr(pickB), vp);
    await escapeKey();
    check("1024px: Escape cancels the selection", (await evaluate(SELECTED)) === 0);
    check("1024px: the full broken glass track is shown", await evaluate("(() => { const cells = document.querySelectorAll('#azulSintraBroken .sintra-track-cell'); return cells.length === 10 && getComputedStyle(cells[0]).display !== 'none'; })()"));
    await checkWaitingBar("1024px");
    await pressExpr(q(".sintra-opp"), vp);
    const breakdown = await evaluate("(() => { const node = document.querySelector('.sintra-opp.is-open .sintra-opp-breakdown'); return node ? { shown: getComputedStyle(node).display !== 'none', text: node.textContent } : { shown: false, text: '' }; })()");
    check("1024px: clicking an opponent shows the score breakdown in place", breakdown.shown && /windows/.test(breakdown.text), breakdown.text.slice(0, 60));
    await pressExpr(q("#azulSintraLogBox summary"), vp);
    check("1024px: the Log folds open with the moves", await evaluate("document.getElementById('azulSintraLogBox').open && document.querySelectorAll('#azulSintraLog li').length >= 1"));

    await pressExpr(q("#azulSintraHintBtn"), vp);
    await pressExpr("document.querySelector('.obg-hint-dialog[open] [data-obg-help-lang=\"en\"]')", vp);
    const hintDesktop = await evaluate("(() => { const d = document.querySelector('.obg-hint-dialog[open]'); return d ? d.querySelector('.obg-help-body').textContent : ''; })()");
    check("1024px: Hint shows English advice", /Your turn|Take/.test(hintDesktop), hintDesktop.slice(0, 50));
    await escapeKey();
    check("1024px: Escape closes Hint", await evaluate("!document.querySelector('.obg-hint-dialog[open]')"));
    await pressExpr(q("#azulSintraHelpBtn"), vp);
    check("1024px: Help opens", await evaluate("Boolean(document.querySelector('.obg-help-dialog[open] .obg-help-tabs'))"));
    await escapeKey();
    check("1024px: Escape closes Help", await evaluate("!document.querySelector('.obg-help-dialog[open]')"));
    await pressExpr(q("#azulSintraExplainBtn"), vp);
    const explainingDesktop = await evaluate("document.body.classList.contains('obg-explaining')");
    await pressExpr(q("#azulSintraStatus"), vp);
    const explainedDesktop = await evaluate("(() => { const d = document.querySelector('.obg-explain-dialog[open]'); return d ? d.textContent : ''; })()");
    check("1024px: the docked Explain button describes the clicked element", explainingDesktop && /Status bar/.test(explainedDesktop), explainedDesktop.slice(0, 50));
    await escapeKey();
    check("1024px: Escape closes the explanation", await evaluate("!document.querySelector('.obg-explain-dialog[open]') && !document.body.classList.contains('obg-explaining')"));

    const playUntilKeep = async () => {
      let turns = 0;
      const keepDeadline = Date.now() + 300000;
      while (Date.now() < keepDeadline) {
        const now = await state();
        if (!now || now.over) break;
        if (now.phase === "round_end") {
          if (now.legal.indexOf("next_round") >= 0) {
            await pressExpr(q("#azulSintraDock .sintra-btn--primary"), vp);
            await waitFor("window.azulSintraDebug.getView().phase !== 'round_end' || window.azulSintraDebug.getView().ready.indexOf(window.azulSintraDebug.getView().you) >= 0", 8000, "next round");
          } else {
            await sleep(250);
          }
          continue;
        }
        if (now.phase === "final_review") break;
        if (now.turn !== now.you) {
          await sleep(200);
          continue;
        }
        if (now.phase === "keep_choice") {
          const dockText = await evaluate("document.getElementById('azulSintraDock').textContent");
          check("Side B asks which pane to keep", /Choose the pane/.test(dockText), dockText.slice(0, 50));
          await shot("keep-1024");
          await pressExpr(q(".sintra-keep-option"), vp);
          const picked = await evaluate("document.querySelectorAll('.sintra-keep-option.is-picked').length");
          await pressExpr(q("#azulSintraDock .sintra-btn--primary"), vp);
          await waitFor("window.azulSintraDebug.getView().phase !== 'keep_choice'", 8000, "keep pane");
          check("Side B keeps the chosen pane and scores the window", picked === 1 && (await state()).phase !== "keep_choice");
          return { keep: true, turns: turns };
        }
        await takeTurn(vp, chooseMixed);
        turns += 1;
      }
      return { keep: false, turns: turns };
    };
    let keepTested = false;
    let keepTurns = 0;
    let keepGames = 0;
    for (let attempt = 0; attempt < 4 && !keepTested; attempt++) {
      if (attempt > 0) await startSideB();
      keepGames += 1;
      const result = await playUntilKeep();
      keepTested = result.keep;
      keepTurns += result.turns;
    }
    check("Side B keep choice was reached in play", keepTested, "games " + keepGames + ", turns played " + keepTurns);

    check("No page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  } catch (error) {
    check("Browser run completed", false, error.message);
    try { await shot("failure"); } catch (ignored) { /* screenshot is best effort */ }
  } finally {
    cdp.close();
    chrome.child.kill();
  }
  const failed = results.filter((entry) => !entry.ok);
  console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
  process.exit(failed.length ? 1 : 0);
}

main();
