"use strict";
// Browser acceptance for Azul: Summer Pavilion (花砖物语：夏日行宫).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node tests/azul_summer_pavilion.browser.cjs
//
// Screenshots are written to tmp/azul_summer_pavilion/.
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
const OUT = path.join(__dirname, "..", "tmp", "azul_summer_pavilion");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "360", width: 360, height: 640, mobile: true },
  { name: "375", width: 375, height: 667, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
];
const NARROW_MOUSE = { name: "390-mouse", width: 390, height: 844, mobile: false };
const COLOR_NAMES = { red: "Red", blue: "Blue", yellow: "Yellow", orange: "Orange", green: "Green", purple: "Purple" };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: Boolean(ok), detail: detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pavilion-chrome-"));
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

const RECT = "const rect = (node) => { if (!node) return null; const r = node.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };";
const STATE = "(() => { const v = window.azulPavilionDebug && window.azulPavilionDebug.getView(); if (!v) return null; const me = v.players.find((p) => p.player_id === v.you); return { phase: v.phase, round: v.round, rounds: v.rounds, turn: v.current_turn, you: v.you, legal: v.legal_actions, hand: me.hand_total, filled: me.filled, supply: v.supply, pending: v.pending, over: v.game_over, winner: v.winner, ready: v.ready, layout: window.azulPavilionDebug.getLayout() }; })()";
const SIGNATURE = "(() => { const v = window.azulPavilionDebug.getView(); if (!v) return ''; const me = v.players.find((p) => p.player_id === v.you); return JSON.stringify([v.round, v.phase, v.current_turn, v.factories, v.center, v.legal_actions, me.hand_total, me.filled, me.score, v.log.length]); })()";
const MY_TURN = "(() => { const v = window.azulPavilionDebug.getView(); return v && v.legal_actions && v.legal_actions.length > 0; })()";
const SELECTED = "document.querySelectorAll('.pav-tile-btn.is-selected, .pav-chip.is-selected, .pav-hand-chip.is-selected, .pav-supply-btn.is-selected').length";
const CONFIRM = q("#azulPavilionAction .pav-btn--primary");
const CANCEL = "Array.from(document.querySelectorAll('#azulPavilionAction .pav-btn')).find((b) => b.textContent.trim() === 'Cancel')";
const PASS_BTN = "Array.from(document.querySelectorAll('#azulPavilionAction .pav-btn')).find((b) => b.textContent.trim() === 'Pass')";
const DOCK_PRIMARY = q("#azulPavilionDock .pav-btn--primary");
const DOCK_TOGGLE = q("#azulPavilionDock .pav-dock-head .pav-btn");
const DOCK_HIDDEN = "document.getElementById('azulPavilionDock').hidden";
const TIP = "(() => { const node = document.getElementById('azulPavilionTip'); return { shown: !node.hidden, text: node.textContent }; })()";

// Mirrors the server rules so that every action the chooser picks is legal.
const PLAN = "(() => {"
  + " const v = window.azulPavilionDebug.getView();"
  + " if (!v) return null;"
  + " const me = v.players.find((p) => p.player_id === v.you);"
  + " const legal = v.legal_actions || [];"
  + " const wild = v.wild_color;"
  + " const centerUsed = [];"
  + " for (let s = 0; s < 6; s += 1) { const c = me.board[s]; if (c && centerUsed.indexOf(c) < 0) centerUsed.push(c); }"
  + " const pay = (color, need) => {"
  + "   const have = me.hand[color] || 0;"
  + "   if (have < 1) return null;"
  + "   const extra = need - 1;"
  + "   const availColor = have - 1;"
  + "   const availWild = wild !== color ? (me.hand[wild] || 0) : 0;"
  + "   if (availColor + availWild < extra) return null;"
  + "   return { min: Math.max(0, extra - availColor), max: Math.min(extra, availWild) };"
  + " };"
  + " const placements = (color) => {"
  + "   const out = [];"
  + "   v.board.stars.forEach((star) => star.cells.forEach((cell) => {"
  + "     if (me.board[cell.space] !== null) return;"
  + "     if (star.color) { if (star.color !== color) return; }"
  + "     else if (centerUsed.indexOf(color) >= 0) return;"
  + "     const p = pay(color, cell.number);"
  + "     if (p) out.push({ space: cell.space, color: color, number: cell.number, min: p.min, max: p.max });"
  + "   }));"
  + "   return out;"
  + " };"
  + " if (legal.indexOf('next_round') >= 0) return { type: 'next_round' };"
  + " if (legal.indexOf('confirm_end') >= 0) return { type: 'confirm_end' };"
  + " if (legal.indexOf('pick_bonus') >= 0) {"
  + "   const count = v.pending ? v.pending.count : 0;"
  + "   const indices = [];"
  + "   v.supply.forEach((color, index) => { if (color && indices.length < count) indices.push(index); });"
  + "   return { type: 'pick_bonus', indices: indices };"
  + " }"
  + " if (legal.indexOf('take_tiles') >= 0) {"
  + "   const sources = [];"
  + "   v.factories.forEach((tiles, index) => { if (tiles.length) sources.push({ type: 'factory', index: index, tiles: tiles }); });"
  + "   if (v.center.length) sources.push({ type: 'center', index: null, tiles: v.center });"
  + "   let best = null;"
  + "   sources.forEach((source) => {"
  + "     const onlyWild = source.tiles.every((tile) => tile === wild);"
  + "     v.colors.forEach((color) => {"
  + "       if (source.tiles.indexOf(color) < 0) return;"
  + "       if (color === wild && !onlyWild) return;"
  + "       const count = color === wild ? 1 : source.tiles.filter((tile) => tile === color).length;"
  + "       const usable = placements(color).length;"
  + "       let score = count * 3 + usable * 2 - source.tiles.length;"
  + "       if (source.type === 'center' && v.center_token) score -= 4;"
  + "       if (color === wild) score -= 2;"
  + "       if (!best || score > best.score) {"
  + "         best = { score: score, action: { type: 'take_tiles', source: source.type, color: color } };"
  + "         if (source.type === 'factory') best.action.source_index = source.index;"
  + "       }"
  + "     });"
  + "   });"
  + "   return best ? best.action : null;"
  + " }"
  + " if (legal.indexOf('place_tile') >= 0) {"
  + "   let best = null;"
  + "   v.colors.forEach((color) => {"
  + "     placements(color).forEach((option) => {"
  + "       const base = Math.floor(option.space / 6) * 6;"
  + "       const cell = option.space - base;"
  + "       const neighbours = [base + ((cell + 1) % 6), base + ((cell + 5) % 6)].filter((s) => me.board[s] !== null).length;"
  + "       const features = v.board.features.filter((f) => f.cells.indexOf(option.space) >= 0 && f.cells.every((s) => s === option.space || me.board[s] !== null));"
  + "       const bonus = features.reduce((sum, f) => sum + f.tiles, 0);"
  + "       const score = 4 + neighbours * 2 + bonus * 3 - option.number * 2;"
  + "       if (!best || score > best.score) best = { score: score, action: { type: 'place_tile', space: option.space, color: color, wild: option.min } };"
  + "     });"
  + "   });"
  + "   if (best) return best.action;"
  + " }"
  + " if (legal.indexOf('pass_turn') >= 0) {"
  + "   const keep = [];"
  + "   const colors = v.colors.slice().sort((a, b) => (me.hand[a] || 0) - (me.hand[b] || 0));"
  + "   colors.forEach((color) => {"
  + "     for (let i = 0; i < (me.hand[color] || 0) && keep.length < 4; i += 1) keep.push(color);"
  + "   });"
  + "   return { type: 'pass_turn', keep: keep };"
  + " }"
  + " return null;"
  + " })()";

const LAYOUT = "(() => { " + RECT + " const overflow = []; document.querySelectorAll('.pav-root .pav-btn, .pav-root .pav-chip, .pav-root .pav-hand-chip, .pav-root .pav-log-btn, .pav-root .pav-num, .pav-root .pav-opp, .pav-root .pav-dock-title, .pav-root .pav-heading, .pav-root .pav-stat:not(.pav-turn)').forEach((node) => { if (node.scrollWidth > node.clientWidth + 1) overflow.push(node.className + ': ' + node.textContent.slice(0, 30)); }); const id = (name) => rect(document.getElementById(name)); return { innerWidth: window.innerWidth, innerHeight: window.innerHeight, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight, fit: document.querySelector('.game-panel').classList.contains('pav-fit'), layout: window.azulPavilionDebug.getLayout(), status: id('azulPavilionStatus'), market: id('azulPavilionMarket'), factories: id('azulPavilionFactories'), center: id('azulPavilionCenter'), supply: id('azulPavilionSupply'), stage: id('azulPavilionStage'), action: id('azulPavilionAction'), hand: id('azulPavilionHand'), body: id('azulPavilionBoardBody'), svg: rect(document.querySelector('#azulPavilionBoardBody .pav-board-svg')), numbers: id('azulPavilionNumbers'), side: id('azulPavilionSide'), opponents: id('azulPavilionOpponents'), logBtn: id('azulPavilionLogBtn'), logBox: id('azulPavilionLogBox'), dock: id('azulPavilionDock'), title: rect(document.querySelector('.game-panel-title h2')), reconnect: rect(document.getElementById('gameReconnectBtn')), hint: rect(document.getElementById('azulPavilionHintBtn')), help: rect(document.getElementById('azulPavilionHelpBtn')), explain: rect(document.getElementById('azulPavilionExplainBtn')), overflow: overflow }; })()";

// Bots move too fast to look at the waiting bar live, so somebody else's turn is rendered on purpose.
const WAITING_VIEW = "(() => { const real = window.azulPavilionDebug.getView(); const v = JSON.parse(JSON.stringify(real)); const other = v.players.find((p) => p.player_id !== v.you); v.phase = 'drafting'; v.current_turn = other.player_id; v.legal_actions = []; v.log = v.log.concat([{ kind: 'take', player_id: other.player_id, source: 'factory', source_index: 0, color: 'blue', count: 2, wild: false, token: false, penalty: 0 }]); window.__pavilionRealView = real; window.renderAzulPavilionGameState({ view: v }); })()";
const WAITING_REPORT = "(() => { const bar = document.getElementById('azulPavilionAction'); const icons = Array.from(bar.querySelectorAll('.pav-mark, .pav-tile')).map((n) => Math.round(n.getBoundingClientRect().width)); return { waiting: bar.classList.contains('is-waiting'), text: bar.textContent, height: Math.round(bar.getBoundingClientRect().height), biggest: icons.length ? Math.max(...icons) : 0 }; })()";

const takeExpr = (action) => (action.source === "factory"
  ? "Array.from(document.querySelectorAll('.pav-tile-btn')).find((b) => b.getAttribute('aria-label') === " + JSON.stringify("Take " + COLOR_NAMES[action.color] + " from Factory " + (action.source_index + 1)) + ")"
  : "Array.from(document.querySelectorAll('#azulPavilionCenter .pav-chip')).find((b) => (b.getAttribute('aria-label') || '').endsWith(" + JSON.stringify(COLOR_NAMES[action.color] + " from the center") + "))");
const handExpr = (color) => "Array.from(document.querySelectorAll('#azulPavilionHand .pav-hand-chip')).find((b) => b.getAttribute('aria-label') === " + JSON.stringify("Place " + COLOR_NAMES[color]) + ")";
const keepExpr = (color) => "Array.from(document.querySelectorAll('#azulPavilionHand .pav-hand-chip')).find((b) => (b.getAttribute('aria-label') || '').indexOf(" + JSON.stringify("Keep " + COLOR_NAMES[color]) + ") === 0)";
const spaceExpr = (space) => "Array.from(document.querySelectorAll('#azulPavilionBoardBody .pav-cell')).find((n) => n.getAttribute('data-space') === '" + space + "')";
const supplyExpr = (index, color) => "Array.from(document.querySelectorAll('#azulPavilionSupply .pav-supply-btn')).find((b) => b.getAttribute('aria-label') === " + JSON.stringify("Bonus tile " + (index + 1) + ": " + COLOR_NAMES[color]) + ")";
const round = (value) => Math.round(value * 10) / 10;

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
  const state = () => evaluate(STATE);
  const layout = () => evaluate(LAYOUT);
  const waitChanged = async (before, timeout, label) => {
    const deadline = Date.now() + (timeout || 8000);
    while (Date.now() < deadline) {
      if ((await evaluate(SIGNATURE)) !== before) return;
      await sleep(120);
    }
    throw new Error("the action did not change the game: " + label);
  };
  // Plays one chosen action with real taps or clicks on the game's own controls.
  const playAction = async (action, vp) => {
    const before = await evaluate(SIGNATURE);
    if (action.type === "take_tiles") {
      await pressExpr(takeExpr(action), vp);
      await pressExpr(CONFIRM, vp);
    } else if (action.type === "place_tile") {
      await pressExpr(handExpr(action.color), vp);
      await pressExpr(spaceExpr(action.space), vp);
      await pressExpr(CONFIRM, vp);
    } else if (action.type === "pass_turn") {
      await pressExpr(PASS_BTN, vp);
      if (action.keep && action.keep.length) await pressExpr(keepExpr(action.keep[0]), vp);
      await pressExpr(CONFIRM, vp);
    } else if (action.type === "pick_bonus") {
      const supply = (await state()).supply;
      for (const index of action.indices) await pressExpr(supplyExpr(index, supply[index]), vp);
      await pressExpr(CONFIRM, vp);
    } else if (action.type === "next_round" || action.type === "confirm_end") {
      await pressExpr(DOCK_PRIMARY, vp);
    }
    await waitChanged(before, 8000, action.type);
  };
  const checkWaitingBar = async (label) => {
    await evaluate(WAITING_VIEW);
    await sleep(250);
    const waiting = await evaluate(WAITING_REPORT);
    check(label + ": on another player's turn the action bar stays one line tall with small icons", waiting.waiting && /took/.test(waiting.text) && waiting.height <= 46 && waiting.biggest > 0 && waiting.biggest <= 20, "bar " + waiting.height + "px, largest icon " + waiting.biggest + "px");
    await evaluate("window.renderAzulPavilionGameState({ view: window.__pavilionRealView })");
    await sleep(150);
  };
  const checkLayout = (label, info, item) => {
    const phone = item.width <= 900;
    check(label + ": no sideways page scrolling", info.scrollWidth <= info.innerWidth + 1, "scrollWidth " + info.scrollWidth + " of " + info.innerWidth);
    const regions = [info.status, info.market, info.stage, info.side, info.action, info.hand, info.svg, info.numbers, info.opponents, info.logBtn].filter((r) => r && r.width > 0);
    const outside = regions.filter((r) => r.left < -1 || r.right > info.innerWidth + 1);
    check(label + ": every region stays inside the viewport width", regions.length >= 9 && outside.length === 0, outside.length ? JSON.stringify(outside[0]) : regions.length + " regions");
    check(label + ": no clipped labels or buttons", info.overflow.length === 0, info.overflow.slice(0, 2).join(" | "));
    const boardOk = Boolean(info.svg && info.body) && info.svg.left >= info.body.left - 1 && info.svg.right <= info.body.right + 1 && info.svg.width >= 200;
    check(label + ": the star board fits its column", boardOk, info.svg ? "board " + round(info.svg.width) + "px in " + round(info.body.width) + "px" : "missing");
    if (phone) {
      if (info.fit) {
        check(label + ": the whole game fits on one screen", info.svg.bottom <= info.innerHeight + 1 && info.side.bottom <= info.innerHeight + 1, "board bottom " + round(info.svg.bottom) + ", opponents bottom " + round(info.side.bottom) + " of " + info.innerHeight);
      }
      check(label + ": a board space stays tappable", Boolean(info.layout) && info.layout.unit >= 24, info.layout ? "unit " + info.layout.unit + "px, fit " + info.layout.fit : "no layout");
      check(label + ": market, board and opponents stack in order", info.market.bottom <= info.stage.top + 2 && info.stage.bottom <= info.side.top + 2, "market " + round(info.market.bottom) + " <= stage " + round(info.stage.top) + ", stage " + round(info.stage.bottom) + " <= side " + round(info.side.top));
    } else {
      check(label + ": market and board sit side by side", info.market.right <= info.stage.left + 2 && info.side.right <= info.stage.left + 2, "market right " + round(info.market.right) + ", board left " + round(info.stage.left));
      check(label + ": the board is fully visible without scrolling", info.svg.top >= 0 && info.svg.bottom <= info.innerHeight + 1, "board " + round(info.svg.top) + "-" + round(info.svg.bottom) + " of " + info.innerHeight);
    }
    const headOk = Boolean(info.hint && info.help) && info.hint.right <= info.help.left + 1 && info.hint.top < info.help.bottom && info.help.top < info.hint.bottom;
    check(label + ": Hint sits to the left of Help", headOk, info.hint ? "hint " + round(info.hint.left) + "-" + round(info.hint.right) + ", help " + round(info.help.left) : "missing");
  };
  const openGame = async (bots) => {
    const oldRoom = await evaluate("currentRoomState ? currentRoomState.room_id : ''");
    await evaluate("void socket.emit('room:create', { name: 'Tester', game_type: 'azul_summer_pavilion' })");
    await waitFor("currentRoomState && currentRoomState.game_type === 'azul_summer_pavilion' && currentRoomState.status === 'lobby' && currentRoomState.room_id !== " + JSON.stringify(oldRoom), 10000, "room");
    for (let index = 1; index <= bots; index++) {
      await evaluate("void socket.emit('room:add_bot', { name: 'Bot " + index + "' })");
      await sleep(250);
    }
    await waitFor("currentRoomState.players.length === " + (bots + 1), 10000, "players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id, config: {} })");
    await waitFor("window.azulPavilionDebug && window.azulPavilionDebug.getView() && window.azulPavilionDebug.getView().legal_actions.length > 0", 30000, "game");
  };

  let vp = VIEWPORTS[3];
  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'azul_summer_pavilion'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists the game with a strategic AI mark", catalog && catalog.zh === "花砖物语：夏日行宫" && catalog.ai === true && catalog.min === 2 && catalog.max === 4, JSON.stringify(catalog));

    await openGame(2);
    const header = await evaluate("(() => { const actions = document.getElementById('azulPavilionHeaderActions'); return { shown: getComputedStyle(actions).display !== 'none', order: Array.from(actions.children).map((b) => b.textContent.trim()), title: (document.querySelector('.game-panel-title h2') || {}).textContent || '' }; })()");
    check("Header shows Hint to the left of Help", header.shown && /Hint$/.test(header.order[0]) && header.order[1] === "Help", JSON.stringify(header));
    check("The panel title names the game", /夏日行宫/.test(header.title), header.title);

    const DRAFT_TURN = "(() => { const v = window.azulPavilionDebug.getView(); return v && v.phase === 'drafting' && v.legal_actions.indexOf('take_tiles') >= 0; })()";
    const PLACE_TURN = "(() => { const v = window.azulPavilionDebug.getView(); return v && v.phase === 'placing' && v.legal_actions.indexOf('place_tile') >= 0; })()";
    const advanceTo = async (doneExpr, maxSteps) => {
      for (let step = 0; step < (maxSteps || 240); step++) {
        if (await evaluate(doneExpr)) return true;
        const action = await evaluate(PLAN);
        if (!action) { await sleep(200); continue; }
        await playAction(action, vp);
      }
      return false;
    };

    // ---------- one move, then the layout at the six sizes ----------
    vp = VIEWPORTS[3];
    await setViewport(vp);
    await waitFor(MY_TURN, 8000, "your turn");
    await playAction(await evaluate(PLAN), vp);
    for (const item of VIEWPORTS) {
      vp = item;
      await setViewport(item);
      await evaluate("window.scrollTo(0, 0)");
      await sleep(250);
      const info = await layout();
      checkLayout(item.name + "px", info, item);
      if (info.reconnect && info.reconnect.width > 0) {
        const reconnectMid = info.reconnect.top + info.reconnect.height / 2;
        const helpMid = info.help.top + info.help.height / 2;
        check(item.name + "px: Help and Reconnect stay on one line", Math.abs(reconnectMid - helpMid) < 16, "reconnect " + round(reconnectMid) + "px, help " + round(helpMid) + "px");
      }
      await shot("layout-" + item.name);
    }

    // ---------- touch at 390 ----------
    vp = VIEWPORTS[3];
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(200);
    await advanceTo(DRAFT_TURN, 120);
    check("390px: reached a drafting turn", await evaluate(DRAFT_TURN));

    const pick = await evaluate(PLAN);
    await pressExpr(takeExpr(pick), vp);
    const takeText = await evaluate("document.getElementById('azulPavilionAction').textContent");
    check("390px: tapping a colour shows the confirmation with counts", (await evaluate(SELECTED)) >= 1 && /Take/.test(takeText) && await evaluate("document.getElementById('azulPavilionAction').classList.contains('is-confirm')"), takeText);
    await shot("select-390");
    await pressExpr(CANCEL, vp);
    check("390px: Cancel clears the selection", (await evaluate(SELECTED)) === 0);
    await pressExpr(takeExpr(pick), vp);
    await pressExpr(q("#azulPavilionCenter .pav-row-label"), vp);
    check("390px: tapping empty space cancels the selection", (await evaluate(SELECTED)) === 0);
    const handBefore = (await state()).hand;
    const takeSig = await evaluate(SIGNATURE);
    await pressExpr(takeExpr(pick), vp);
    await pressExpr(CONFIRM, vp);
    await waitChanged(takeSig, 8000, "take");
    check("390px: Confirm takes the tiles into the hand", (await state()).hand > handBefore, "hand " + handBefore + " -> " + (await state()).hand);

    await advanceTo(PLACE_TURN, 240);
    check("390px: reached a placing turn", await evaluate(PLACE_TURN));
    const place = await evaluate(PLAN);
    await pressExpr(handExpr(place.color), vp);
    const legalCount = await evaluate("document.querySelectorAll('#azulPavilionBoardBody .pav-cell.is-legal').length");
    check("390px: choosing a hand colour lights up the spaces it can take", legalCount >= 1, "spaces " + legalCount);
    await pressExpr(spaceExpr(place.space), vp);
    const placeText = await evaluate("document.getElementById('azulPavilionAction').textContent");
    check("390px: tapping a space shows the cost and the points", /Place/.test(placeText) && /spend/.test(placeText) && await evaluate("document.getElementById('azulPavilionAction').classList.contains('is-confirm')"), placeText);
    check("390px: the chosen space is marked", await evaluate("document.querySelectorAll('#azulPavilionBoardBody .pav-cell.is-target').length === 1"));
    const placeCut = await evaluate("(() => { const m = document.querySelector('#azulPavilionAction .pav-action-main'); return m.scrollHeight - m.clientHeight; })()");
    check("390px: the placement line is not cut off", placeCut <= 1, "hidden " + placeCut + "px");
    await shot("place-390");
    await pressExpr(q("#azulPavilionCenter .pav-row-label"), vp);
    check("390px: tapping empty space cancels the placement", (await evaluate("document.querySelectorAll('#azulPavilionBoardBody .pav-cell.is-legal, #azulPavilionBoardBody .pav-cell.is-target').length")) === 0);
    const placeSig = await evaluate(SIGNATURE);
    await pressExpr(handExpr(place.color), vp);
    await pressExpr(spaceExpr(place.space), vp);
    await pressExpr(CONFIRM, vp);
    await waitChanged(placeSig, 8000, "place");
    const placed = await evaluate("(() => { const v = window.azulPavilionDebug.getView(); const me = v.players.find((p) => p.player_id === v.you); return me.board[" + place.space + "]; })()");
    check("390px: Confirm places the tile on the chosen space", placed === place.color, "space " + place.space + " holds " + placed);

    await pressExpr(q("#azulPavilionStatus .pav-round-track"), vp);
    const tip = await evaluate(TIP);
    check("390px: tapping the wild-colour track shows a tooltip", tip.shown && tip.text.length > 20, tip.text.slice(0, 40));
    await sleep(3300);
    check("390px: the tooltip disappears after three seconds", await evaluate("document.getElementById('azulPavilionTip').hidden"));

    await pressExpr(q(".pav-opp"), vp);
    const oppDock = await evaluate("(() => { const d = document.getElementById('azulPavilionDock'); const box = d.querySelector('.pav-opp-detail'); return { open: !d.hidden, text: d.textContent, mini: d.querySelectorAll('.pav-mini--large').length, overflow: box ? box.scrollWidth - box.clientWidth : 0 }; })()");
    check("390px: tapping an opponent opens their board", oppDock.open && oppDock.mini === 1 && /Score/.test(oppDock.text), oppDock.text.slice(0, 60));
    check("390px: the opponent panel fits without sideways scrolling", oppDock.overflow <= 1, "overflow " + oppDock.overflow + "px");
    await shot("opponent-390");
    await pressExpr(DOCK_TOGGLE, vp);
    check("390px: Close closes the opponent panel", await evaluate(DOCK_HIDDEN));

    await pressExpr(q("#azulPavilionLogBtn"), vp);
    const logDock = await evaluate("(() => { const d = document.getElementById('azulPavilionDock'); const list = d.querySelector('.pav-log-list'); return { open: !d.hidden, items: d.querySelectorAll('.pav-log-list li').length, overflow: list ? list.scrollWidth - list.clientWidth : 0 }; })()");
    check("390px: Log opens the move list", logDock.open && logDock.items >= 3 && logDock.overflow <= 1, "entries " + logDock.items + ", overflow " + logDock.overflow + "px");
    await shot("log-390");
    await pressExpr(q("#azulPavilionCenter .pav-row-label"), vp);
    check("390px: tapping empty space closes the Log", await evaluate(DOCK_HIDDEN));
    await checkWaitingBar("390px");
    await shot("waiting-390");

    await pressExpr(q("#azulPavilionHintBtn"), vp);
    const hint = await evaluate("(() => { const d = document.querySelector('.obg-hint-dialog[open]'); return d ? { text: d.querySelector('.obg-help-body').textContent, items: d.querySelectorAll('.pav-hint-list li').length } : null; })()");
    check("390px: Hint opens the shared dialog with advice", hint && hint.items >= 1 && hint.text.length > 30, hint ? hint.text.slice(0, 50) : "no dialog");
    await pressExpr("document.querySelector('.obg-hint-dialog[open] [data-obg-help-lang=\"en\"]')", vp);
    const hintEn = await evaluate("(() => { const d = document.querySelector('.obg-hint-dialog[open]'); return d ? { text: d.querySelector('.obg-help-body').textContent, lang: d.querySelector('.obg-help-body').lang } : null; })()");
    check("390px: Hint switches to English", hintEn && hintEn.lang === "en" && /take|place|pass|wait/i.test(hintEn.text), hintEn ? hintEn.text.slice(0, 50) : "no dialog");
    await shot("hint-390");
    await pressExpr("document.querySelector('.obg-hint-dialog[open] .obg-help-close')", vp);
    check("390px: Close closes Hint", await evaluate("!document.querySelector('.obg-hint-dialog[open]')"));

    await pressExpr(q("#azulPavilionHelpBtn"), vp);
    const help = await evaluate("(() => { const d = document.querySelector('.obg-help-dialog[open]'); return d ? { tabs: d.querySelectorAll('.obg-help-tab').length, text: d.textContent } : null; })()");
    check("390px: Help opens with tabbed sections", help && help.tabs >= 7 && /wild colour/i.test(help.text), help ? "tabs " + help.tabs : "no dialog");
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
    check("390px: every Help tab has text and no sideways scrolling", tabIds.length >= 7 && helpOverflow <= 1 && !helpShort, tabIds.length + " tabs, overflow " + helpOverflow + "px" + (helpShort ? ", short " + helpShort : ""));
    await pressExpr(tabExpr("flow"), vp);
    const figures = await evaluate("(() => { const imgs = Array.from(document.querySelectorAll('.obg-help-dialog[open] .pav-help-figure img')); return { count: imgs.length, loaded: imgs.filter((img) => img.complete && img.naturalWidth > 0).length, wide: imgs.filter((img) => img.getBoundingClientRect().right > img.parentElement.getBoundingClientRect().right + 1).length, legends: document.querySelectorAll('.obg-help-dialog[open] .pav-help-legend').length }; })()");
    check("390px: the Flow tab shows three numbered screenshots that load and fit", figures.count === 3 && figures.loaded === 3 && figures.wide === 0 && figures.legends === 3, JSON.stringify(figures));
    await shot("help-dialog-390");
    await pressExpr("document.querySelector('.obg-help-dialog[open] .obg-help-close')", vp);
    check("390px: Close closes Help", await evaluate("!document.querySelector('.obg-help-dialog[open]')"));

    await pressExpr(q("#azulPavilionExplainBtn"), vp);
    const explaining = await evaluate("document.body.classList.contains('obg-explaining')");
    await pressExpr(q("#azulPavilionAction"), vp);
    const explained = await evaluate("(() => { const d = document.querySelector('.obg-explain-dialog[open]'); return d ? d.textContent : ''; })()");
    check("390px: Explain mode describes the tapped element", explaining && /Action bar/.test(explained), explained.slice(0, 50));
    await pressExpr("document.querySelector('.obg-explain-dialog[open] .obg-help-close')", vp);
    check("390px: Explain mode ends after reading an element", await evaluate("!document.body.classList.contains('obg-explaining') && !document.querySelector('.obg-explain-dialog[open]')"));

    // Records every state in which the action bar showed somebody else's move.
    await evaluate("(() => { window.__pavilionWait = []; const bar = document.getElementById('azulPavilionAction'); new MutationObserver(() => { if (bar.classList.contains('is-waiting')) window.__pavilionWait.push(bar.textContent); }).observe(bar, { attributes: true, childList: true, subtree: true, characterData: true }); })()");

    // ---------- play a whole game with touch ----------
    let roundChecked = false;
    let finalChecked = false;
    let bonusPicks = 0;
    let passes = 0;
    let actions = 0;
    const gameDeadline = Date.now() + 540000;
    while (Date.now() < gameDeadline) {
      const now = await state();
      if (!now || now.over) break;
      if (now.phase === "round_end" && !roundChecked) {
        roundChecked = true;
        const info = await layout();
        const dockText = await evaluate("document.getElementById('azulPavilionDock').textContent");
        check("Round summary lists every player and the next wild colour", /Placed/.test(dockText) && /Next Round/.test(dockText), dockText.slice(0, 60));
        check("Round summary stays inside the viewport", info.dock && info.dock.left >= -1 && info.dock.right <= info.innerWidth + 1 && info.dock.bottom <= info.innerHeight + 1, info.dock ? round(info.dock.left) + "-" + round(info.dock.right) + ", bottom " + round(info.dock.bottom) : "missing");
        check("Round summary table fits the panel without sideways scrolling", await evaluate("(() => { const box = document.querySelector('#azulPavilionDock .pav-table-scroll'); return box ? box.scrollWidth <= box.clientWidth + 1 : false; })()"));
        await shot("round-end-390");
        await pressExpr(DOCK_TOGGLE, vp);
        check("View board tucks the round summary away", await evaluate("document.getElementById('azulPavilionDock').classList.contains('is-min')"));
        await pressExpr(DOCK_TOGGLE, vp);
        check("Show brings the round summary back", await evaluate("!document.getElementById('azulPavilionDock').classList.contains('is-min')"));
      }
      if (now.phase === "final_review" && !finalChecked) {
        finalChecked = true;
        const dockText = await evaluate("document.getElementById('azulPavilionDock').textContent");
        check("Final scoring table lists every scoring step", /Total/.test(dockText) && /Placed/.test(dockText) && /Stars/.test(dockText) && /Numbers/.test(dockText) && /Confirm/.test(dockText), dockText.slice(0, 60));
        check("Final scoring table fits the panel without sideways scrolling", await evaluate("(() => { const box = document.querySelector('#azulPavilionDock .pav-table-scroll'); return box ? box.scrollWidth <= box.clientWidth + 1 : false; })()"));
        await shot("final-390");
      }
      const action = await evaluate(PLAN);
      if (!action) { await sleep(180); continue; }
      if (action.type === "pick_bonus") bonusPicks += 1;
      if (action.type === "pass_turn") passes += 1;
      await playAction(action, vp);
      actions += 1;
    }
    const end = await state();
    check("A full game on touch reaches the final scores", Boolean(end) && end.over === true, end ? "round " + end.round + ", phase " + end.phase + ", actions " + actions + ", bonus picks " + bonusPicks + ", passes " + passes : "no state");
    check("The game lasted six rounds", Boolean(end) && end.round === 6, end ? "round " + end.round : "");
    await waitFor("currentRoomState.status === 'game_over'", 15000, "room to end");
    check("Every player confirmed before the game ended", (await evaluate("currentRoomState.status")) === "game_over", await evaluate("currentRoomState.status"));
    const finalInfo = await layout();
    check("Final score table stays inside the viewport", finalInfo.dock && finalInfo.dock.left >= -1 && finalInfo.dock.right <= finalInfo.innerWidth + 1, finalInfo.dock ? round(finalInfo.dock.left) + "-" + round(finalInfo.dock.right) : "missing");
    await shot("game-over-390");
    const waiting = await evaluate("window.__pavilionWait || []");
    const botMove = waiting.find((text) => /Bot \d/.test(text) && /(took|placed|passed)/.test(text));
    check("The action bar showed bot moves while it was not your turn", Boolean(botMove), waiting.length + " waiting states, e.g. " + (botMove || "none").slice(0, 70));

    // ---------- touch at 320 in a two-player game ----------
    await openGame(1);
    vp = VIEWPORTS[0];
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(250);
    const info320 = await layout();
    checkLayout("320px two players", info320, VIEWPORTS[0]);
    await waitFor(MY_TURN, 8000, "your turn at 320");
    await playAction(await evaluate(PLAN), vp);
    check("320px: a turn can be played with touch", true);
    await shot("layout-320-played");

    // ---------- mouse at 390 wide ----------
    vp = NARROW_MOUSE;
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(250);
    const infoNarrow = await layout();
    checkLayout("390px wide (mouse)", infoNarrow, { width: 390, height: 844 });
    await shot("layout-390-mouse");
    await pressExpr(q("#azulPavilionLogBtn"), vp);
    check("390px wide: clicking Log opens the move list", !(await evaluate(DOCK_HIDDEN)));
    await escapeKey();
    check("390px wide: Escape closes the Log", await evaluate(DOCK_HIDDEN));

    // ---------- mouse at 1024 ----------
    vp = VIEWPORTS[4];
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(250);
    await waitFor(MY_TURN, 10000, "your turn at 1024");
    const pickB = await evaluate(PLAN);
    await pressExpr(takeExpr(pickB), vp);
    const textB = await evaluate("document.getElementById('azulPavilionAction').textContent");
    check("1024px: clicking a colour selects the group", (await evaluate(SELECTED)) >= 1, "selected " + (await evaluate(SELECTED)));
    check("1024px: clicking a colour shows the confirmation with counts", /Take/.test(textB) && await evaluate("document.getElementById('azulPavilionAction').classList.contains('is-confirm')"), textB);
    await shot("select-1024");
    await pressExpr(CANCEL, vp);
    check("1024px: Cancel clears the selection", (await evaluate(SELECTED)) === 0);
    const point = await centreOf(q("#azulPavilionStatus .pav-round-track"));
    await mouseMove(point.x, point.y);
    await sleep(250);
    const hoverTip = await evaluate(TIP);
    check("1024px: hovering the wild-colour track shows a tooltip", hoverTip.shown && hoverTip.text.length > 20, hoverTip.text.slice(0, 40));
    await mouseMove(2, 2);
    await sleep(200);
    await pressExpr(takeExpr(pickB), vp);
    await escapeKey();
    check("1024px: Escape cancels the selection", (await evaluate(SELECTED)) === 0);
    await pressExpr(takeExpr(pickB), vp);
    await pressExpr(CONFIRM, vp);
    check("1024px: a turn can be played with the mouse", true);
    await pressExpr(q(".pav-opp"), vp);
    const breakdown = await evaluate("(() => { const node = document.querySelector('.pav-opp.is-open .pav-opp-breakdown'); return node ? { shown: getComputedStyle(node).display !== 'none', text: node.textContent } : { shown: false, text: '' }; })()");
    check("1024px: clicking an opponent shows the score breakdown in place", breakdown.shown && /placed/.test(breakdown.text), breakdown.text.slice(0, 60));
    await pressExpr(q("#azulPavilionLogBox summary"), vp);
    check("1024px: the Log folds open with the moves", await evaluate("document.getElementById('azulPavilionLogBox').open && document.querySelectorAll('#azulPavilionLog li').length >= 1"));

    await pressExpr(q("#azulPavilionHintBtn"), vp);
    await pressExpr("document.querySelector('.obg-hint-dialog[open] [data-obg-help-lang=\"en\"]')", vp);
    const hintDesktop = await evaluate("(() => { const d = document.querySelector('.obg-hint-dialog[open]'); return d ? d.querySelector('.obg-help-body').textContent : ''; })()");
    check("1024px: Hint shows English advice", /take|place|pass|wait/i.test(hintDesktop), hintDesktop.slice(0, 50));
    await escapeKey();
    check("1024px: Escape closes Hint", await evaluate("!document.querySelector('.obg-hint-dialog[open]')"));
    await pressExpr(q("#azulPavilionHelpBtn"), vp);
    check("1024px: Help opens", await evaluate("Boolean(document.querySelector('.obg-help-dialog[open] .obg-help-tabs'))"));
    await escapeKey();
    check("1024px: Escape closes Help", await evaluate("!document.querySelector('.obg-help-dialog[open]')"));
    await pressExpr(q("#azulPavilionExplainBtn"), vp);
    const explainingDesktop = await evaluate("document.body.classList.contains('obg-explaining')");
    await pressExpr(q("#azulPavilionStatus"), vp);
    const explainedDesktop = await evaluate("(() => { const d = document.querySelector('.obg-explain-dialog[open]'); return d ? d.textContent : ''; })()");
    check("1024px: Explain describes the clicked element", explainingDesktop && /Status bar/.test(explainedDesktop), explainedDesktop.slice(0, 50));
    await escapeKey();
    check("1024px: Escape closes the explanation", await evaluate("!document.querySelector('.obg-explain-dialog[open]') && !document.body.classList.contains('obg-explaining')"));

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
