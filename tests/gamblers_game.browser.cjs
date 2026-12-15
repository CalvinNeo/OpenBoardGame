"use strict";
// Browser acceptance for 赌狗的游戏 (A Gambler's Game).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node tests/gamblers_game.browser.cjs
//
// Screenshots are written to tmp/gamblers_game/.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8791";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "gamblers_game");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false }
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gg-chrome-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const child = spawn(CHROME, [
    "--headless=new",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + profile,
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1280,900",
    "about:blank"
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
      const page = list.find((target) => target.type === "page");
      if (page) return { child, wsUrl: page.webSocketDebuggerUrl };
    } catch (error) { /* the debugger is not up yet */ }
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
          pending.set(id, { ok, fail, method });
          ws.send(JSON.stringify({ id, method, params: params || {} }));
        });
      },
      on(listener) { listeners.push(listener); }
    };
    ws.addEventListener("open", () => resolve(client));
    ws.addEventListener("error", () => reject(new Error("DevTools socket failed")));
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const entry = pending.get(message.id);
        if (message.error) entry.fail(new Error(entry.method + ": " + message.error.message));
        else entry.ok(message.result);
      } else if (message.method) listeners.forEach((listener) => listener(message));
    });
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const chrome = await launchChrome();
  const cdp = await connect(chrome.wsUrl);
  const pageErrors = [];
  cdp.on((message) => {
    if (message.method === "Runtime.exceptionThrown") pageErrors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
      const text = message.params.entry.text + " " + (message.params.entry.url || "");
      if (!/favicon/.test(text)) pageErrors.push(text);
    }
  });

  const evaluate = async (expression) => {
    const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error("page error: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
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
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });
    await sleep(350);
  };
  const shot = async (name) => {
    const image = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(image.data, "base64"));
  };
  const touchTap = async (x, y) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    await sleep(40);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const mouseClick = async (x, y) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await sleep(30);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  };
  const press = (x, y, vp) => (vp.mobile ? touchTap(x, y) : mouseClick(x, y));
  const rectOf = (selector) => evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  })()`);
  const pressButton = async (selector, vp) => {
    const rect = await rectOf(selector);
    if (!rect) return false;
    await press(rect.x, rect.y, vp);
    await sleep(220);
    return true;
  };
  const escapeKey = async () => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(250);
  };
  const view = () => evaluate("window.getGamblersGameView()");
  const layout = () => evaluate(`(() => {
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth };
    };
    const shown = (node) => Boolean(node) && !node.classList.contains("hidden") && node.getClientRects().length > 0;
    const panel = document.getElementById("gamblersGamePanel");
    const overflowing = Array.from(panel.querySelectorAll(".gg-vol, .gg-card, .gg-player, .gg-btn, .gg-status span, .gg-final-table"))
      .filter((node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)
      .map((node) => node.className + " " + node.textContent.slice(0, 20));
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      table: rect(document.getElementById("gamblersGameTable")),
      status: rect(document.getElementById("gamblersGameRound")),
      volatility: rect(document.getElementById("gamblersGameVolatility")),
      market: rect(document.getElementById("gamblersGameMarket")),
      actions: shown(document.getElementById("gamblersGameActions")) ? rect(document.getElementById("gamblersGameActions")) : null,
      players: rect(document.getElementById("gamblersGamePlayers")),
      summary: shown(document.getElementById("gamblersGameSummary")) ? rect(document.getElementById("gamblersGameSummary")) : null,
      final: shown(document.getElementById("gamblersGameFinal")) ? rect(document.getElementById("gamblersGameFinal")) : null,
      vols: Array.from(document.querySelectorAll("#gamblersGameVolatility .gg-vol")).map(rect),
      cards: Array.from(document.querySelectorAll("#gamblersGameMarket .gg-card")).map(rect),
      playerRows: Array.from(document.querySelectorAll("#gamblersGamePlayers .gg-player")).map(rect),
      overflowing
    };
  })()`);
  const overlaps = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'gamblers_game'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists A Gambler's Game with a strategic AI mark", catalog && catalog.zh === "赌狗的游戏" && catalog.ai === true && catalog.min === 2 && catalog.max === 5, JSON.stringify(catalog));

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "gamblers_game" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'gamblers_game' && currentRoomState.status === 'lobby'", 10000, "room");
    for (let index = 1; index <= 2; index++) {
      await evaluate(`void socket.emit("room:add_bot", { name: "Bot ${index}" })`);
      await sleep(300);
    }
    await waitFor("currentRoomState.players.length === 3", 10000, "three players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor("!document.getElementById('gamblersGameTable').classList.contains('hidden') && window.getGamblersGameView && window.getGamblersGameView()", 30000, "table");
    const started = await view();
    check("three players use the low volatility side", started.volatility.red.value === 5 && started.volatility.yellow.value === 8, JSON.stringify(started.volatility.red));
    check("market starts empty with three black swans", started.market.length === 0 && started.black_swan_count === 3, started.black_swan_count + " swans");

    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      await evaluate("window.scrollTo(0, 0)");
      const box = await layout();
      check(vp.name + " · no horizontal overflow", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
      check(vp.name + " · no element overflows its box", box.overflowing.length === 0, box.overflowing.join(" | "));
      check(vp.name + " · volatility tiles stay inside the panel", box.vols.every((tile) => tile.left >= box.table.left - 1 && tile.right <= box.table.right + 1), box.vols.map((tile) => Math.round(tile.width)).join(","));
      check(vp.name + " · volatility tiles do not overlap", box.vols.every((tile, index) => !box.vols.slice(index + 1).some((other) => overlaps(tile, other))));
      check(vp.name + " · player rows do not overlap", box.playerRows.every((row, index) => !box.playerRows.slice(index + 1).some((other) => overlaps(row, other))));
      check(vp.name + " · players block sits below the market block", box.players.top >= box.market.bottom - 1 || box.players.left >= box.market.right - 1, Math.round(box.players.top) + " vs " + Math.round(box.market.bottom));
      await shot("start-" + vp.name);
    }

    // Help, Explain and Hint dialogs.
    await setViewport(VIEWPORTS[1]);
    await pressButton("#gamblersGameHelpBtn", VIEWPORTS[1]);
    await sleep(400);
    check("Help opens", await evaluate("Boolean(document.querySelector('.obg-help-dialog[open]'))"));
    await shot("help-390");
    await escapeKey();
    await sleep(300);
    check("Escape closes Help", await evaluate("!document.querySelector('.obg-help-dialog[open]')"));
    await pressButton("#gamblersGameHintBtn", VIEWPORTS[1]);
    await sleep(400);
    const hintOpen = await evaluate("!!document.querySelector('dialog.obg-hint-dialog[open]')");
    const hintItems = await evaluate("document.querySelectorAll('dialog.obg-hint-dialog[open] .obg-help-body ol li').length");
    check("Hint opens with ranked advice", hintOpen && hintItems >= 1, hintItems + " items");
    await shot("hint-390");
    await escapeKey();
    await sleep(300);
    check("Escape closes Hint", await evaluate("!document.querySelector('dialog.obg-hint-dialog[open]')"));
    await pressButton("#gamblersGameExplainBtn", VIEWPORTS[1]);
    await sleep(300);
    const explainOn = await evaluate("document.body.classList.contains('obg-explaining') || document.getElementById('gamblersGamePanel').classList.contains('obg-explaining')");
    check("Explain mode turns on", explainOn);
    await escapeKey();
    await sleep(300);

    // Tap tooltip on a volatility tile (mobile).
    await setViewport(VIEWPORTS[1]);
    const tile = await rectOf("#gamblersGameVolatility .gg-vol");
    await press(tile.x, tile.y, VIEWPORTS[1]);
    await sleep(300);
    const tipShown = await evaluate("!document.getElementById('gamblersGameTooltip').classList.contains('hidden') && document.getElementById('gamblersGameTooltip').textContent.length > 10");
    check("tapping a volatility tile shows its explanation", tipShown);
    await shot("tooltip-390");

    // Play a full game through the UI.
    const vp = VIEWPORTS[1];
    await setViewport(vp);
    let sawRemove = false;
    let sawSummary = false;
    let sawFinal = false;
    let sawDouble = false;
    for (let guard = 0; guard < Number(process.env.GG_GUARD || 6000); guard++) {
      const state = await view();
      if (!state) break;
      if (guard % 40 === 0) console.log("progress", guard, state.round, state.phase, state.step, state.current_turn, state.legal_actions.join("/"), "market", state.market.length, "pot", state.pot);
      if (state.game_over) break;
      if (state.phase === "final_review") {
        if (!sawFinal) { sawFinal = true; await shot("final-390"); }
        if (state.legal_actions.includes("confirm_end")) await pressButton('[data-gg-action="confirm_end"]', vp);
        else await sleep(100);
        continue;
      }
      if (state.phase === "round_end") {
        if (!sawSummary) { sawSummary = true; await shot("round-end-390"); }
        if (state.legal_actions.includes("next_round")) await pressButton('[data-gg-action="next_round"]', vp);
        else await sleep(100);
        continue;
      }
      if (state.phase === "remove" && state.pending && state.pending.player_id === state.you) {
        sawRemove = true;
        const cards = await evaluate("Array.from(document.querySelectorAll('#gamblersGameMarket .gg-card')).map((node) => ({ id: node.dataset.cardId, selected: node.classList.contains('is-selected') }))");
        const wanted = cards.slice(0, state.pending.count).map((card) => card.id);
        for (const card of cards) {
          if (wanted.includes(card.id) === card.selected) continue;
          await pressButton(`#gamblersGameMarket .gg-card[data-card-id="${card.id}"]`, vp);
        }
        await shot("remove-390");
        await pressButton('[data-gg-action="remove"]', vp);
        continue;
      }
      if (state.phase === "action" && state.current_turn === state.you) {
        if (state.legal_actions.includes("double") && !sawDouble) {
          sawDouble = true;
          await pressButton('[data-gg-action="double"]', vp);
          await sleep(250);
          await shot("double-390");
          await pressButton('[data-gg-action="double-cancel"]', vp);
          await sleep(200);
        }
        const choice = state.legal_actions.includes("sell") && state.market.length >= 12 ? "sell" : "buy";
        await pressButton(`[data-gg-action="${choice}"]`, vp);
        continue;
      }
      await sleep(100);
    }
    const finished = await view();
    check("a full game finishes through the UI", finished && finished.game_over === true, finished ? finished.phase : "no view");
    check("the removal step appeared", sawRemove);
    check("the round-end pause appeared", sawSummary);
    check("the final scoring panel appeared", sawFinal);
    await shot("game-over-390");

    for (const wide of [VIEWPORTS[2], VIEWPORTS[3]]) {
      await setViewport(wide);
      await evaluate("window.scrollTo(0, 0)");
      const box = await layout();
      check(wide.name + " · final panel fits without overflow", box.scrollWidth <= box.innerWidth && box.overflowing.length === 0, box.overflowing.join(" | "));
      await shot("game-over-" + wide.name);
    }

    check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  } catch (error) {
    check("browser run completed", false, error.message);
  } finally {
    chrome.child.kill();
  }
  const failed = results.filter((entry) => !entry.ok);
  console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
  process.exit(failed.length ? 1 : 0);
}

main();
