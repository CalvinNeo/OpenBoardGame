"use strict";
// Browser acceptance for Battleship (海战棋).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8766 node tests/battleship.browser.cjs
//
// Screenshots are written to tmp/battleship/.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "battleship");
const ALL_VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
];
const only = (process.env.BS_VIEWPORTS || "").split(",").map((value) => value.trim()).filter(Boolean);
const VIEWPORTS = only.length ? ALL_VIEWPORTS.filter((vp) => only.includes(vp.name)) : ALL_VIEWPORTS;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: Boolean(ok), detail: detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}
const overlap = (a, b) => !!a && !!b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "battleship-chrome-"));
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
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
      if (list.some((target) => target.type === "page")) return { child: child, port: port, profile: profile };
    } catch (error) {
      /* the debugger is not up yet */
    }
    await sleep(200);
  }
  child.kill();
  throw new Error("Chrome did not start");
}

async function launchBrowser() {
  const chrome = await launchChrome();
  const version = await (await fetch("http://127.0.0.1:" + chrome.port + "/json/version")).json();
  chrome.browserWsUrl = version.webSocketDebuggerUrl;
  return chrome;
}

async function shutdownChrome(chrome) {
  chrome.child.kill("SIGTERM");
  await sleep(400);
  try { fs.rmSync(chrome.profile, { recursive: true, force: true }); } catch (error) { /* Chrome may still be writing */ }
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

const METRICS_FN = () => {
  const vw = window.innerWidth;
  const rect = (selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const style = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height,
      visible: r.width > 0 && r.height > 0 && style.display !== "none" && style.visibility !== "hidden",
    };
  };
  const ownCell = document.querySelector("#battleshipOwnBoard .bs-cell");
  const enemyCell = document.querySelector("#battleshipEnemyBoard .bs-cell");
  const cell = ownCell && ownCell.getBoundingClientRect().width ? ownCell : enemyCell;
  const cellRect = cell ? cell.getBoundingClientRect() : null;
  return {
    vw: vw,
    vh: window.innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    cell: cellRect ? { width: cellRect.width, height: cellRect.height } : null,
    own: rect("#battleshipOwnCard"),
    enemy: rect("#battleshipEnemyCard"),
    tabs: rect("#battleshipTabs"),
    header: rect("#battleshipHeaderActions"),
    status: rect("#battleshipStatus"),
    tray: rect("#battleshipOwnFleet"),
    setupActions: rect("#battleshipSetupActions"),
    setupBar: rect("#battleshipSetupBar"),
    tools: rect("#battleshipPlaceTools"),
    end: rect("#battleshipEnd"),
    enemyFleet: rect("#battleshipEnemyFleet"),
  };
};

const PICK_TARGET_FN = () => {
  const cells = Array.from(document.querySelectorAll("#battleshipEnemyBoard button[data-bs-enemy-cell]")).map((el) => {
    const parts = el.dataset.bsEnemyCell.split(",").map(Number);
    return {
      x: parts[0], y: parts[1],
      done: el.classList.contains("bs-hit") || el.classList.contains("bs-miss") || el.classList.contains("bs-sunk"),
      hit: el.classList.contains("bs-hit"),
    };
  });
  const open = cells.filter((item) => !item.done);
  for (const hit of cells.filter((item) => item.hit)) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = open.find((item) => item.x === hit.x + dx && item.y === hit.y + dy);
      if (next) return { x: next.x, y: next.y };
    }
  }
  const checker = open.filter((item) => (item.x + item.y) % 2 === 0);
  const pick = (checker.length ? checker : open)[0];
  return pick ? { x: pick.x, y: pick.y } : null;
};

// The game-panel header must stay on one row: name, Reconnect, Hint and Help.
const HEADER_FN = () => {
  const header = document.querySelector(".game-panel > .panel-header");
  const title = document.querySelector(".game-panel-title h2");
  const reconnect = document.getElementById("gameReconnectBtn");
  const actions = document.getElementById("battleshipHeaderActions");
  const items = [title, reconnect].concat(Array.from(document.querySelectorAll("#battleshipHeaderActions button")))
    .filter((el) => el && el.getBoundingClientRect().width > 0)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.id || el.tagName.toLowerCase(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, h: r.height };
    });
  const hr = header ? header.getBoundingClientRect() : null;
  return {
    vw: window.innerWidth,
    headerTop: hr ? hr.top : 0,
    headerBottom: hr ? hr.bottom : 0,
    headerRight: hr ? hr.right : 0,
    headerHeight: hr ? hr.height : 0,
    items: items,
    titleText: title ? title.textContent.trim() : "",
    actionsVisible: !!actions && getComputedStyle(actions).display !== "none",
  };
};

// Structural containers of the game body must not draw a frame of their own.
const FRAME_FN = () => {
  const ids = ["battleshipPanel", "battleshipTable", "battleshipBoards", "battleshipEnemyCard", "battleshipOwnCard",
    "battleshipOwnFrame", "battleshipStatus", "battleshipEnd", "battleshipSetupBar", "battleshipOwnFleet", "battleshipTabs"];
  const boxed = [];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const s = getComputedStyle(el);
    const border = Math.max(parseFloat(s.borderTopWidth) || 0, parseFloat(s.borderRightWidth) || 0, parseFloat(s.borderLeftWidth) || 0);
    const bg = s.backgroundColor && s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent";
    const shadow = s.boxShadow && s.boxShadow !== "none";
    if (border > 0 || bg || shadow) boxed.push(id);
  });
  return { boxed: boxed };
};

const headerOnOneRow = (h) => {
  const centers = h.items.map((item) => item.top + item.h / 2);
  const spread = centers.length ? Math.max(...centers) - Math.min(...centers) : 99;
  return h.items.length >= 4 && h.headerHeight <= 48 && h.headerRight <= h.vw + 1
    && h.items.every((item) => item.right <= h.vw + 1 && item.top >= h.headerTop - 1 && item.bottom <= h.headerBottom + 1)
    && spread <= 8;
};
const headerDetail = (h) => JSON.stringify({
  h: Math.round(h.headerHeight),
  title: h.titleText,
  items: h.items.map((item) => item.id + "@" + Math.round(item.top) + "-" + Math.round(item.bottom)),
});

async function makePage(chrome, vp) {
  const browser = await connect(chrome.browserWsUrl);
  const { browserContextId } = await browser.send("Target.createBrowserContext");
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId: browserContextId });
  let wsUrl = null;
  for (let attempt = 0; attempt < 50 && !wsUrl; attempt += 1) {
    const list = await (await fetch("http://127.0.0.1:" + chrome.port + "/json/list")).json();
    const target = list.find((item) => item.id === targetId);
    if (target) wsUrl = target.webSocketDebuggerUrl;
    else await sleep(100);
  }
  if (!wsUrl) throw new Error("page target did not appear");
  const cdp = await connect(wsUrl);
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
    width: vp.width, height: vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile,
  });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });

  const evaluate = async (expression) => {
    const result = await cdp.send("Runtime.evaluate", { expression: expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      throw new Error("page error: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    }
    return result.result.value;
  };
  const waitFor = async (expression, timeout, label) => {
    const deadline = Date.now() + (timeout || 20000);
    let last;
    while (Date.now() < deadline) {
      try {
        last = await evaluate(expression);
        if (last) return last;
      } catch (error) {
        last = String(error.message || error);
      }
      await sleep(140);
    }
    throw new Error("timeout waiting for " + (label || expression) + (last ? " (last: " + JSON.stringify(last) + ")" : ""));
  };
  const shot = async (name, fullPage) => {
    const params = { format: "png" };
    if (fullPage) params.captureBeyondViewport = true;
    const image = await cdp.send("Page.captureScreenshot", params);
    fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(image.data, "base64"));
  };
  const tapAt = async (x, y) => {
    if (vp.mobile) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x, y: y, id: 1 }] });
      await sleep(35);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x, y: y });
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x, y: y, button: "left", clickCount: 1 });
      await sleep(20);
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x, y: y, button: "left", clickCount: 1 });
    }
    await sleep(90);
  };
  const pointOf = (selector) => evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "center" });
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return { hidden: true };
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return { x: x, y: y, covered: !(hit && (el === hit || el.contains(hit))) };
  })()`);
  const tap = async (selector) => {
    const point = await pointOf(selector);
    if (!point || point.hidden) throw new Error("cannot tap " + selector + ": not visible");
    if (point.covered) throw new Error("cannot tap " + selector + ": covered by another element");
    await tapAt(point.x, point.y);
  };
  const drag = async (selector, dx, dy) => {
    const point = await pointOf(selector);
    if (!point || point.hidden || point.covered) throw new Error("cannot drag " + selector);
    if (vp.mobile) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: point.x, y: point.y, id: 1 }] });
      for (let step = 1; step <= 4; step += 1) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove", touchPoints: [{ x: point.x + (dx * step) / 4, y: point.y + (dy * step) / 4, id: 1 }],
        });
        await sleep(20);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 });
      for (let step = 1; step <= 4; step += 1) {
        await cdp.send("Input.dispatchMouseEvent", {
          type: "mouseMoved", x: point.x + (dx * step) / 4, y: point.y + (dy * step) / 4, button: "left", buttons: 1,
        });
        await sleep(20);
      }
      await cdp.send("Input.dispatchMouseEvent", {
        type: "mouseReleased", x: point.x + dx, y: point.y + dy, button: "left", clickCount: 1,
      });
    }
    await sleep(140);
  };
  const key = async (name, code, keyCode) => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code: code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
    await sleep(140);
  };
  const goto = async (url) => {
    await cdp.send("Page.navigate", { url: url });
    await waitFor("document.readyState === 'complete'", 20000);
  };
  const close = async () => {
    try { cdp.close(); } catch (error) { /* ignore */ }
    try { await browser.send("Target.disposeBrowserContext", { browserContextId: browserContextId }); } catch (error) { /* ignore */ }
    try { browser.close(); } catch (error) { /* ignore */ }
  };
  return { cdp: cdp, evaluate: evaluate, waitFor: waitFor, shot: shot, tap: tap, tapAt: tapAt, drag: drag, key: key, goto: goto, pointOf: pointOf, errors: errors, close: close };
}

const resultAt = (cell) => `["bs-hit","bs-miss","bs-sunk"].some((c) => document.querySelector('#battleshipEnemyBoard button[data-bs-enemy-cell="${cell}"]').classList.contains(c))`;

async function runViewport(chrome, vp) {
  const label = (name) => vp.name + " " + name;
  const page = await makePage(chrome, vp);
  try {
    await page.goto(BASE);
    await page.waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && !!cachedGameList", 25000, "socket + game list");
    await sleep(500);

    // --- Lobby: pick the game through the shared picker. -------------------
    const createVisible = "!!document.getElementById('createBtn') && document.getElementById('createBtn').getBoundingClientRect().width > 0";
    if (!(await page.evaluate(createVisible))) {
      // Desktop starts with Room Control collapsed; phones start with the drawer open.
      await page.tap("#roomControlsToggleBtn");
      await page.waitFor(createVisible, 8000, "room control open");
    }
    await page.tap("#createBtn");
    await sleep(500);
    if (await page.evaluate("!document.getElementById('playerNameModal').classList.contains('hidden')")) {
      await page.evaluate("document.getElementById('nameInput').focus()");
      await page.cdp.send("Input.insertText", { text: "Tester" });
      await page.tap("#playerNameForm button[type='submit']");
    }
    await page.waitFor("!document.getElementById('createRoomModal').classList.contains('hidden')", 10000, "create room modal");
    const cardText = await page.evaluate("(document.querySelector('button.game-item[data-game-id=\"battleship\"]') || {}).textContent || ''");
    check(label("picker lists Battleship with the strategic-AI marker"), /海战棋/.test(cardText) && /🤖/.test(cardText), cardText.replace(/\s+/g, " ").trim().slice(0, 60));
    await page.tap("button.game-item[data-game-id='battleship']");
    await page.waitFor("typeof currentRoomState !== 'undefined' && !!currentRoomState && currentRoomState.status === 'lobby' && currentGameType === 'battleship'", 15000, "room lobby");
    await sleep(600);

    const lobby = await page.evaluate(`(() => {
      const box = document.getElementById("battleshipConfigBox");
      const lobbyBox = document.getElementById("battleshipLobby");
      const table = document.getElementById("battleshipTable");
      const boxRect = box ? box.getBoundingClientRect() : null;
      return {
        configVisible: !!box && !box.classList.contains("hidden") && !!boxRect && boxRect.height > 0,
        hasSelect: !!document.getElementById("battleshipDifficulty"),
        lobbyVisible: !!lobbyBox && !lobbyBox.classList.contains("hidden"),
        tableHidden: !!table && table.classList.contains("hidden"),
        panelHidden: document.getElementById("battleshipPanel").classList.contains("hidden"),
      };
    })()`);
    check(label("lobby: room config card visible, table hidden"),
      lobby.configVisible && lobby.hasSelect && lobby.lobbyVisible && lobby.tableHidden && !lobby.panelHidden, JSON.stringify(lobby));
    await page.evaluate(`(() => {
      const select = document.getElementById("battleshipDifficulty");
      select.value = "easy";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return select.value;
    })()`);
    const cfg = await page.evaluate("getBattleshipConfig()");
    check(label("lobby: getBattleshipConfig carries the chosen bot level"), !!cfg && cfg.ai_difficulty === "easy", JSON.stringify(cfg));

    await page.tap("#addBotBtn");
    await page.waitFor("currentRoomState.players.length === 2 && currentRoomState.players.some((p) => p.is_bot)", 10000, "bot seat");
    if (!(await page.evaluate("currentRoomState.players.some((p) => p.player_id === playerId && p.ready)"))) {
      await page.tap("#readyBtn");
    }
    await page.waitFor("currentRoomState.players.some((p) => p.player_id === playerId && p.ready)", 10000, "ready");
    await page.shot(vp.name + "_lobby");
    await page.tap("#startBtn");
    await page.waitFor("currentRoomState.status === 'in_game' && !document.getElementById('battleshipTable').classList.contains('hidden')", 15000, "game start");
    await sleep(600);

    const started = await page.evaluate(`(() => ({
      configHidden: document.getElementById("battleshipConfigBox").classList.contains("hidden"),
      headerShown: getComputedStyle(document.getElementById("battleshipHeaderActions")).display !== "none",
      difficulty: lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.config ? lastGameStatePayload.view.config.ai_difficulty : null,
    }))()`);
    check(label("start: config card hidden, header actions shown, bot level applied"),
      started.configHidden && started.headerShown && started.difficulty === "easy", JSON.stringify(started));

    // --- Deployment --------------------------------------------------------
    await page.waitFor("document.getElementById('battleshipTable').classList.contains('bs-phase-setup')", 10000, "setup phase");
    await sleep(400);
    const m1 = await page.evaluate("(" + METRICS_FN.toString() + ")()");
    check(label("setup: no page-wide horizontal scroll"), m1.scrollWidth <= m1.vw + 1, m1.scrollWidth + "/" + m1.vw);
    check(label("setup: own waters visible, enemy waters and tabs hidden"),
      !!m1.own && m1.own.visible && !(m1.enemy && m1.enemy.visible) && !(m1.tabs && m1.tabs.visible));
    check(label("setup: board cells at least 24px"), !!m1.cell && m1.cell.width >= 24, m1.cell ? m1.cell.width.toFixed(1) + "px" : "n/a");
    check(label("setup: fleet tray and actions stay inside the viewport"),
      !!m1.tray && m1.tray.left >= -1 && m1.tray.right <= m1.vw + 1 && !!m1.setupActions && m1.setupActions.right <= m1.vw + 1,
      JSON.stringify({ tray: m1.tray && [Math.round(m1.tray.left), Math.round(m1.tray.right)], actions: m1.setupActions && [Math.round(m1.setupActions.left), Math.round(m1.setupActions.right)], vw: m1.vw }));
    check(label("setup: header actions on one line"),
      !!m1.header && m1.header.visible && m1.header.height <= 44 && m1.header.right <= m1.vw + 1,
      m1.header ? Math.round(m1.header.height) + "px tall" : "n/a");
    const hdr1 = await page.evaluate("(" + HEADER_FN.toString() + ")()");
    check(label("header: name, Reconnect, Hint and Help share one row"), headerOnOneRow(hdr1), headerDetail(hdr1));
    const frames1 = await page.evaluate("(" + FRAME_FN.toString() + ")()");
    check(label("setup: the game body sits in the Game panel with no nested frame"), frames1.boxed.length === 0, frames1.boxed.join(","));

    const plan = [["carrier", 2, 0], ["battleship", 2, 2], ["cruiser", 6, 5], ["submarine", 1, 8], ["destroyer", 8, 8]];
    const placedCells = [5, 9, 12, 15, 17];
    let placementOk = true;
    for (let index = 0; index < plan.length; index += 1) {
      const [ship, x, y] = plan[index];
      const pressed = await page.evaluate(`(document.querySelector('[data-bs-ship="${ship}"]') || { getAttribute: () => null }).getAttribute("aria-pressed")`);
      if (pressed !== "true") await page.tap(`[data-bs-ship="${ship}"]`);
      await page.tap(`#battleshipOwnBoard button[data-bs-own-cell="${x},${y}"]`);
      await page.waitFor(`document.querySelectorAll('#battleshipOwnBoard .bs-ship').length >= ${placedCells[index]}`, 8000, "place " + ship);
    }
    const afterPlace = await page.evaluate(`(() => ({
      ships: document.querySelectorAll("#battleshipOwnBoard .bs-ship").length,
      readyEnabled: !document.getElementById("battleshipReadyBtn").disabled,
      progress: document.getElementById("battleshipSetupProgress").textContent.trim(),
    }))()`);
    check(label("setup: all five ships placed by tapping the tray and the grid"),
      placementOk && afterPlace.ships === 17 && afterPlace.readyEnabled, JSON.stringify(afterPlace));
    await page.shot(vp.name + "_setup");

    // Select a placed ship -> floating rotate / nudge tools.
    await page.tap('#battleshipOwnBoard button[data-bs-own-cell="7,8"]');
    await page.waitFor("!document.getElementById('battleshipPlaceTools').classList.contains('hidden')", 5000, "place tools");
    const tools = await page.evaluate(`(() => ({
      buttons: document.querySelectorAll("#battleshipPlaceTools button").length,
      selected: document.querySelectorAll("#battleshipOwnBoard .bs-ship.is-selected").length,
      rect: (() => { const r = document.getElementById("battleshipPlaceTools").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top), Math.round(r.bottom)]; })(),
      vw: window.innerWidth,
    }))()`);
    check(label("setup: selecting a ship shows rotate + 4 nudge buttons"),
      tools.buttons === 5 && tools.selected === 2 && tools.rect[0] >= 0 && tools.rect[1] <= tools.vw + 1, JSON.stringify(tools));
    await page.shot(vp.name + "_setup_tools");

    await page.tap('#battleshipPlaceTools [data-bs-tool="rotate"]');
    await page.waitFor(`document.querySelector('#battleshipOwnBoard button[data-bs-own-cell="8,7"]').classList.contains('bs-ship') && !document.querySelector('#battleshipOwnBoard button[data-bs-own-cell="7,8"]').classList.contains('bs-ship')`, 8000, "rotate");
    check(label("setup: rotate turns the ship around its middle square"), true);
    await page.tap('#battleshipPlaceTools [data-bs-tool="left"]');
    await page.waitFor(`document.querySelector('#battleshipOwnBoard button[data-bs-own-cell="7,7"]').classList.contains('bs-ship')`, 8000, "nudge left");
    await page.tap('#battleshipPlaceTools [data-bs-tool="up"]');
    await page.waitFor(`document.querySelector('#battleshipOwnBoard button[data-bs-own-cell="7,6"]').classList.contains('bs-ship') && !document.querySelector('#battleshipOwnBoard button[data-bs-own-cell="7,8"]').classList.contains('bs-ship')`, 8000, "nudge up");
    check(label("setup: nudge buttons move the selected ship"), true);

    await page.tap("#battleshipStatus");
    await page.waitFor("document.getElementById('battleshipPlaceTools').classList.contains('hidden')", 5000, "deselect by tapping empty space");
    check(label("setup: tapping empty space clears the selection"), true);
    await page.tap('#battleshipOwnBoard button[data-bs-own-cell="7,6"]');
    await page.waitFor("!document.getElementById('battleshipPlaceTools').classList.contains('hidden')", 5000, "reselect");
    await page.key("Escape", "Escape", 27);
    await page.waitFor("document.getElementById('battleshipPlaceTools').classList.contains('hidden')", 5000, "deselect by Escape");
    check(label("setup: Escape clears the selection"), true);

    // An illegal drop must be refused without changing the fleet.
    const pressedCarrier = await page.evaluate(`(document.querySelector('[data-bs-ship="carrier"]') || { getAttribute: () => null }).getAttribute("aria-pressed")`);
    if (pressedCarrier !== "true") await page.tap('[data-bs-ship="carrier"]');
    const beforeDrop = await page.evaluate(`Array.from(document.querySelectorAll('#battleshipOwnBoard .bs-ship')).map((el) => el.dataset.bsOwnCell).sort().join("|")`);
    await page.tap('#battleshipOwnBoard button[data-bs-own-cell="0,9"]');
    await sleep(250);
    const refused = await page.evaluate(`(() => ({
      fleet: Array.from(document.querySelectorAll('#battleshipOwnBoard .bs-ship')).map((el) => el.dataset.bsOwnCell).sort().join("|"),
      flash: document.getElementById("battleshipStatus").classList.contains("bs-flash"),
      status: document.getElementById("battleshipStatus").textContent.trim(),
    }))()`);
    check(label("setup: an out-of-bounds drop is refused with a message"),
      refused.fleet === beforeDrop && refused.flash && refused.status.length > 0, refused.status.slice(0, 60));

    const beforeRandom = await page.evaluate(`Array.from(document.querySelectorAll('#battleshipOwnBoard .bs-ship')).map((el) => el.dataset.bsOwnCell).sort().join("|")`);
    await page.tap("#battleshipRandomBtn");
    await page.waitFor(`(() => { const now = Array.from(document.querySelectorAll('#battleshipOwnBoard .bs-ship')).map((el) => el.dataset.bsOwnCell).sort().join("|"); return now !== ${JSON.stringify(beforeRandom)} && now.split("|").length === 17; })()`, 8000, "random fleet");
    check(label("setup: Random lays out all five ships"), true);

    await page.tap("#battleshipReadyBtn");
    await page.waitFor("!document.getElementById('battleshipTable').classList.contains('bs-phase-setup')", 15000, "battle phase");
    await sleep(500);

    // --- Battle ------------------------------------------------------------
    const m2 = await page.evaluate("(" + METRICS_FN.toString() + ")()");
    check(label("battle: no page-wide horizontal scroll"), m2.scrollWidth <= m2.vw + 1, m2.scrollWidth + "/" + m2.vw);
    if (vp.width >= 900) {
      check(label("battle: both waters sit side by side"),
        !!m2.enemy && !!m2.own && m2.enemy.visible && m2.own.visible && !overlap(m2.enemy, m2.own) && m2.enemy.left !== m2.own.left,
        m2.enemy && m2.own ? [Math.round(m2.enemy.left), Math.round(m2.enemy.right), Math.round(m2.own.left), Math.round(m2.own.right)].join(",") : "n/a");
      check(label("battle: tabs hidden on desktop"), !(m2.tabs && m2.tabs.visible));
    } else {
      check(label("battle: tabs shown and only the enemy waters visible on a phone"),
        !!m2.tabs && m2.tabs.visible && !!m2.enemy && m2.enemy.visible && !(m2.own && m2.own.visible));
    }
    check(label("battle: board cells at least 24px"), !!m2.cell && m2.cell.width >= 24, m2.cell ? m2.cell.width.toFixed(1) + "px" : "n/a");

    const myTurn = "!!document.querySelector('#battleshipEnemyBoard .bs-cell.is-target')";
    await page.waitFor(myTurn, 25000, "my turn");
    const firstTarget = await page.evaluate("(document.querySelector('#battleshipEnemyBoard .bs-cell.is-target') || {}).dataset?.bsEnemyCell || null");
    await page.tap(`#battleshipEnemyBoard button[data-bs-enemy-cell="${firstTarget}"]`);
    await page.waitFor("!!document.getElementById('battleshipFireBtn') && document.querySelectorAll('#battleshipEnemyBoard .bs-aim').length === 1", 5000, "aim");
    check(label("battle: one tap aims and shows the Fire button"), true);

    const secondTarget = await page.evaluate(`(() => {
      const el = Array.from(document.querySelectorAll('#battleshipEnemyBoard .bs-cell.is-target')).find((node) => node.dataset.bsEnemyCell !== ${JSON.stringify(firstTarget)});
      return el ? el.dataset.bsEnemyCell : null;
    })()`);
    await page.tap(`#battleshipEnemyBoard button[data-bs-enemy-cell="${secondTarget}"]`);
    await page.waitFor(`(document.querySelector('#battleshipEnemyBoard .bs-aim') || {}).dataset?.bsEnemyCell === ${JSON.stringify(secondTarget)}`, 5000, "aim moved");
    check(label("battle: aiming another square moves the aim mark"), true);

    const thirdTarget = await page.evaluate(`(() => {
      const el = Array.from(document.querySelectorAll('#battleshipEnemyBoard .bs-cell.is-target')).find((node) => node.dataset.bsEnemyCell !== ${JSON.stringify(secondTarget)});
      return el ? el.dataset.bsEnemyCell : null;
    })()`);
    await page.drag(`#battleshipEnemyBoard button[data-bs-enemy-cell="${thirdTarget}"]`, vp.mobile ? 0 : 40, vp.mobile ? -36 : 40);
    const afterDrag = await page.evaluate(`(() => ({
      aim: (document.querySelector('#battleshipEnemyBoard .bs-aim') || {}).dataset?.bsEnemyCell || null,
      fired: ["bs-hit","bs-miss","bs-sunk"].some((c) => document.querySelector('#battleshipEnemyBoard button[data-bs-enemy-cell="${thirdTarget}"]').classList.contains(c)),
    }))()`);
    check(label("battle: a drag across the board neither aims nor fires"),
      afterDrag.aim === secondTarget && !afterDrag.fired, JSON.stringify(afterDrag));

    await page.tap("#battleshipFireBtn");
    await page.waitFor(resultAt(secondTarget), 8000, "fire via button");
    check(label("battle: Fire button resolves the shot"), true);
    await page.waitFor(myTurn, 25000, "my turn again");

    const fourthTarget = await page.evaluate("(document.querySelector('#battleshipEnemyBoard .bs-cell.is-target') || {}).dataset?.bsEnemyCell || null");
    await page.tap(`#battleshipEnemyBoard button[data-bs-enemy-cell="${fourthTarget}"]`);
    await page.waitFor(`(document.querySelector('#battleshipEnemyBoard .bs-aim') || {}).dataset?.bsEnemyCell === ${JSON.stringify(fourthTarget)}`, 5000, "aim for second tap");
    await page.tap(`#battleshipEnemyBoard button[data-bs-enemy-cell="${fourthTarget}"]`);
    await page.waitFor(resultAt(fourthTarget), 8000, "fire via second tap");
    check(label("battle: tapping the aimed square again fires"), true);
    await page.waitFor(myTurn, 25000, "my turn after second shot");
    await page.shot(vp.name + "_battle");

    if (vp.width < 900) {
      await page.tap('#battleshipTabs [data-bs-tab="own"]');
      await sleep(300);
      const m3 = await page.evaluate("(" + METRICS_FN.toString() + ")()");
      check(label("battle: the My fleet tab shows the own waters only"), !!m3.own && m3.own.visible && !(m3.enemy && m3.enemy.visible));
      await page.shot(vp.name + "_own_tab");
      await page.tap('#battleshipTabs [data-bs-tab="enemy"]');
      await sleep(300);
      const m4 = await page.evaluate("(" + METRICS_FN.toString() + ")()");
      check(label("battle: the Enemy waters tab shows the enemy waters only"), !!m4.enemy && m4.enemy.visible && !(m4.own && m4.own.visible));
    }

    // Help, Hint and Explain.
    await page.tap("#battleshipHelpBtn");
    await page.waitFor(`!!document.querySelector('dialog.obg-help-dialog[data-obg-help-game="battleship"][open]')`, 5000, "help dialog");
    const helpTabs = await page.evaluate(`Array.from(document.querySelectorAll('dialog.obg-help-dialog[open] [data-obg-help-tab]')).map((el) => el.dataset.obgHelpTab)`);
    check(label("Help opens with a Basics tab plus the four section tabs"),
      ["__basic", "setup", "fire", "fleet", "end"].every((id) => helpTabs.includes(id)), helpTabs.join(","));
    const figures = {};
    for (const id of ["setup", "fire", "end"]) {
      await page.tap(`dialog.obg-help-dialog[open] [data-obg-help-tab="${id}"]`);
      await sleep(250);
      figures[id] = await page.evaluate(`(() => {
        const img = document.querySelector('dialog.obg-help-dialog[open] .bs-help-figure img');
        return img ? { src: img.getAttribute("src"), loaded: img.complete && img.naturalWidth > 0 } : null;
      })()`);
    }
    check(label("Help sections embed their numbered figures"),
      ["setup", "fire", "end"].every((id) => figures[id] && figures[id].loaded), JSON.stringify(figures));
    await page.shot(vp.name + "_help");
    await page.evaluate("(document.querySelector('dialog.obg-help-dialog[open] .obg-help-close') || {}).focus?.()");
    await page.key("Escape", "Escape", 27);
    await page.waitFor(`!document.querySelector('dialog.obg-help-dialog[data-obg-help-game="battleship"][open]')`, 5000, "help closed");
    check(label("Help closes with Escape"), true);

    await page.tap("#battleshipHintBtn");
    await page.waitFor("!!document.querySelector('dialog.obg-hint-dialog[open]')", 5000, "hint dialog");
    const hintText = await page.evaluate("(document.querySelector('dialog.obg-hint-dialog[open]') || {}).textContent || ''");
    check(label("Hint opens with advice for the current position"), hintText.replace(/\s+/g, " ").trim().length > 20, hintText.replace(/\s+/g, " ").trim().slice(0, 70));
    await page.evaluate("(document.querySelector('dialog.obg-hint-dialog[open] .obg-help-close') || {}).focus?.()");
    await page.key("Escape", "Escape", 27);
    await page.waitFor("!document.querySelector('dialog.obg-hint-dialog[open]')", 5000, "hint closed");

    await page.tap("#battleshipExplainBtn");
    await page.waitFor("document.body.classList.contains('obg-explaining') && document.getElementById('battleshipExplainBtn').getAttribute('aria-pressed') === 'true'", 5000, "explain mode");
    const explained = await page.evaluate("(document.querySelector('#battleshipEnemyFleet') || {}).getBoundingClientRect ? (() => { const r = document.getElementById('battleshipEnemyFleet').getBoundingClientRect(); return r.width > 0 && r.height > 0; })() : false");
    if (explained) await page.tap("#battleshipEnemyFleet");
    else await page.tap("#battleshipEnemyCard .bs-card-title");
    await page.waitFor("!!document.querySelector('dialog.obg-explain-dialog[open]')", 5000, "explain dialog");
    const explainText = await page.evaluate("(document.querySelector('dialog.obg-explain-dialog[open] .obg-explain-text') || {}).textContent || ''");
    check(label("Explain mode describes the tapped element and turns itself off"),
      explainText.trim().length > 10 && !(await page.evaluate("document.body.classList.contains('obg-explaining')")), explainText.trim().slice(0, 70));
    await page.shot(vp.name + "_explain");
    await page.evaluate("(document.querySelector('dialog.obg-explain-dialog[open] .obg-help-close') || {}).focus?.()");
    await page.key("Escape", "Escape", 27);
    await page.waitFor("!document.querySelector('dialog.obg-explain-dialog[open]')", 5000, "explain dialog closed");

    // --- Play to the end ----------------------------------------------------
    let guard = 0;
    let gameOver = false;
    while (guard < 220 && !gameOver) {
      guard += 1;
      gameOver = await page.evaluate("!!(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.game_over)");
      if (gameOver) break;
      const canFire = await page.evaluate(myTurn);
      if (!canFire) {
        await sleep(120);
        continue;
      }
      const target = await page.evaluate("(" + PICK_TARGET_FN.toString() + ")()");
      if (!target) break;
      await page.evaluate(`sendAction({ type: "fire", x: ${target.x}, y: ${target.y} })`);
      await sleep(110);
    }
    await page.waitFor("!!(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.game_over)", 20000, "game over");
    await page.waitFor("!document.getElementById('battleshipEnd').classList.contains('hidden')", 5000, "end panel");
    await sleep(500);

    const end = await page.evaluate(`(() => ({
      title: (document.querySelector("#battleshipEnd .bs-end-title") || {}).textContent || "",
      rows: document.querySelectorAll("#battleshipEnd .bs-end-table tbody tr").length,
      confirm: !!document.querySelector('#battleshipEnd [data-bs-action="confirm_end"]'),
      statusHidden: document.getElementById("battleshipStatus").classList.contains("hidden"),
      enemyShipsShown: document.querySelectorAll("#battleshipEnemyBoard .bs-ship").length,
      winner: lastGameStatePayload && lastGameStatePayload.view ? lastGameStatePayload.view.winner : [],
      you: lastGameStatePayload && lastGameStatePayload.view ? lastGameStatePayload.view.you : null,
    }))()`);
    check(label("end: panel shows the result and both players' stats"),
      end.title.trim().length > 0 && end.rows === 2 && end.confirm && end.statusHidden, JSON.stringify({ title: end.title, rows: end.rows }));
    check(label("end: the enemy fleet is revealed"), end.enemyShipsShown === 17, String(end.enemyShipsShown));
    // The reveal must also cover a ship that was still afloat when the opponent won.
    // Pretend one enemy ship was never sunk or fired at and re-render the real view.
    const reveal = await page.evaluate(`(() => {
      const real = lastGameStatePayload;
      const view = JSON.parse(JSON.stringify(real.view));
      let shipId = null;
      for (const row of view.enemy.cells) {
        for (const cell of row) { if (cell.ship) { shipId = cell.ship; break; } }
        if (shipId) break;
      }
      const pretended = [];
      if (shipId) {
        for (let y = 0; y < view.enemy.cells.length; y += 1) {
          for (let x = 0; x < view.enemy.cells[y].length; x += 1) {
            const cell = view.enemy.cells[y][x];
            if (cell.ship === shipId) { cell.sunk = false; cell.shot = null; pretended.push(x + "," + y); }
          }
        }
      }
      window.renderBattleshipGameState({ game_type: "battleship", room_id: real.room_id, state_version: real.state_version, view: view });
      const drawn = pretended.map((key) => {
        const el = document.querySelector('#battleshipEnemyBoard button[data-bs-enemy-cell="' + key + '"]');
        return { key: key, ship: !!el && el.classList.contains("bs-ship"), explain: el ? el.getAttribute("data-bs-explain") : null };
      });
      return {
        shipId: shipId,
        pretended: pretended.length,
        drawn: drawn,
        shipCells: document.querySelectorAll("#battleshipEnemyBoard .bs-ship").length,
      };
    })()`);
    check(label("end: an enemy ship still afloat is revealed too"),
      !!reveal.shipId && reveal.pretended > 0 && reveal.shipCells === 17
        && reveal.drawn.every((item) => item.ship && item.explain === "enemy_revealed"), JSON.stringify(reveal));
    const m5 = await page.evaluate("(" + METRICS_FN.toString() + ")()");
    check(label("end: no page-wide horizontal scroll"), m5.scrollWidth <= m5.vw + 1, m5.scrollWidth + "/" + m5.vw);
    const frames2 = await page.evaluate("(" + FRAME_FN.toString() + ")()");
    check(label("end: the result prints into the Game panel with no nested frame"), frames2.boxed.length === 0, frames2.boxed.join(","));
    const hdr2 = await page.evaluate("(" + HEADER_FN.toString() + ")()");
    check(label("end: name, Reconnect, Hint and Help still share one row"), headerOnOneRow(hdr2), headerDetail(hdr2));
    await page.shot(vp.name + "_end");
    await page.shot(vp.name + "_end_full", true);

    await page.tap('#battleshipEnd [data-bs-action="confirm_end"]');
    await page.waitFor(`!!document.querySelector('#battleshipEnd [data-bs-action="play_again"]')`, 8000, "play again button");
    check(label("end: Play Again appears once the human confirms (bots confirm automatically)"), true);
    await page.tap('#battleshipEnd [data-bs-action="play_again"]');
    await page.waitFor("document.getElementById('battleshipTable').classList.contains('bs-phase-setup') && document.getElementById('battleshipEnd').classList.contains('hidden')", 15000, "replay setup");
    const replay = await page.evaluate(`(() => ({
      ships: document.querySelectorAll("#battleshipOwnBoard .bs-ship").length,
      tray: document.querySelectorAll("#battleshipOwnFleet [data-bs-ship]").length,
      phase: lastGameStatePayload && lastGameStatePayload.view ? lastGameStatePayload.view.phase : null,
    }))()`);
    check(label("end: Play Again starts a fresh deployment"), replay.phase === "setup" && replay.ships === 0 && replay.tray === 5, JSON.stringify(replay));

    check(label("no page errors"), page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
  } finally {
    await page.close();
  }
}

// --- Hit alerts: vibration on my own hits and the red My fleet tab ----------
const VIBE_SPY = `(() => {
  window.__vibes = [];
  Object.defineProperty(navigator, "vibrate", {
    configurable: true,
    writable: true,
    value: (pattern) => { window.__vibes.push(pattern); return true; },
  });
})()`;

const ALERT_FN = () => {
  const tabs = document.getElementById("battleshipTabs");
  const rectOf = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return {
      left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height,
      visible: r.width > 0 && r.height > 0 && style.display !== "none" && style.visibility !== "hidden",
      borderColor: style.borderTopColor,
      background: style.backgroundColor,
      fits: el.scrollWidth <= el.clientWidth + 1,
    };
  };
  const own = document.querySelector('#battleshipTabs [data-bs-tab="own"]');
  const enemy = document.querySelector('#battleshipTabs [data-bs-tab="enemy"]');
  return {
    vw: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    tabsVisible: !!tabs && getComputedStyle(tabs).display !== "none" && tabs.getBoundingClientRect().width > 0,
    alert: !!own && own.getAttribute("data-bs-alert") === "true",
    badge: !!own && !!own.querySelector(".bs-tab-badge"),
    note: own && own.querySelector(".bs-tab-note") ? own.querySelector(".bs-tab-note").textContent : "",
    own: rectOf(own),
    enemy: rectOf(enemy),
    ownBoardVisible: rectOf(document.getElementById("battleshipOwnCard")).visible,
    enemyBoardVisible: rectOf(document.getElementById("battleshipEnemyCard")).visible,
  };
};

const OWN_OPEN_SHIP_CELLS_FN = () => {
  const cells = lastGameStatePayload.view.own.cells;
  const open = [];
  for (let y = 0; y < cells.length; y += 1) {
    for (let x = 0; x < cells[y].length; x += 1) {
      if (cells[y][x].ship && !cells[y][x].shot) open.push({ x: x, y: y });
    }
  }
  return open;
};

const OWN_CELLS_FN = () => {
  const cells = lastGameStatePayload.view.own.cells;
  const ships = {};
  const water = [];
  for (let y = 0; y < cells.length; y += 1) {
    for (let x = 0; x < cells[y].length; x += 1) {
      const cell = cells[y][x];
      if (cell.ship) (ships[cell.ship] = ships[cell.ship] || []).push({ x: x, y: y });
      else water.push({ x: x, y: y });
    }
  }
  return { ships: ships, water: water };
};

// Input and screenshots need the page in front, and must never hang the run
// when the browser stops producing frames.
async function inFront(page, run) {
  const work = (async () => {
    try { await page.cdp.send("Page.bringToFront"); } catch (error) { /* ignore */ }
    return run();
  })();
  let timer = null;
  const guard = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout: page interaction")), 30000); });
  try {
    return await Promise.race([work, guard]);
  } finally {
    clearTimeout(timer);
  }
}

async function fireAndWait(shooter, other, cell) {
  await shooter.evaluate(`sendAction({ type: "fire", x: ${cell.x}, y: ${cell.y} })`);
  await shooter.waitFor(`!!(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.last_shot
    && lastGameStatePayload.view.last_shot.shooter === lastGameStatePayload.view.you
    && lastGameStatePayload.view.last_shot.x === ${cell.x} && lastGameStatePayload.view.last_shot.y === ${cell.y})`, 8000, "own shot resolved");
  await other.waitFor(`!!(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.last_shot
    && lastGameStatePayload.view.last_shot.x === ${cell.x} && lastGameStatePayload.view.last_shot.y === ${cell.y})`, 8000, "opponent shot seen");
}

// Two human players with known fleets, so hits and misses are deterministic.
async function runAlertScenario(vp) {
  const label = (name) => vp.name + " " + name;
  const phone = vp.width < 900;
  // Each player gets its own browser. Two tabs in one window leave one of them
  // in the background, where screenshots and touches can stall.
  const browsers = [await launchBrowser(), await launchBrowser()];
  let a = null;
  let b = null;
  try {
    a = await makePage(browsers[0], vp);
    b = await makePage(browsers[1], vp);
    for (const page of [a, b]) {
      await page.goto(BASE);
      await page.waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && !!cachedGameList", 25000, "socket + game list");
    }
    await a.evaluate("(() => { socket.emit('room:create', { name: 'Alert A', game_type: 'battleship' }); })()");
    await a.waitFor("!!currentRoomState && currentGameType === 'battleship' && currentRoomState.status === 'lobby'", 15000, "room A");
    const rid = await a.evaluate("roomId");
    await b.evaluate(`(() => { socket.emit('room:join', { room_id: ${JSON.stringify(rid)}, name: 'Alert B' }); })()`);
    await b.waitFor("!!currentRoomState && currentGameType === 'battleship' && currentRoomState.players.length === 2", 15000, "room B");
    for (const page of [a, b]) await page.evaluate("(() => { socket.emit('room:ready', { room_id: roomId, ready: true }); })()");
    await a.waitFor("currentRoomState.players.length === 2 && currentRoomState.players.every((p) => p.ready)", 10000, "both ready in the room");
    await a.evaluate("(() => { socket.emit('room:start', { room_id: roomId }); })()");
    for (const page of [a, b]) {
      await page.waitFor("currentRoomState.status === 'in_game' && isGameAssetsLoaded('battleship') && !!(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.game_id === 'battleship')", 20000, "battle loaded");
    }
    for (const page of [a, b]) {
      await page.evaluate("sendAction({ type: 'auto_place' })");
      await page.waitFor("lastGameStatePayload.view.own.ships.length === 5 && lastGameStatePayload.view.own.ships.every((ship) => ship.placed)", 8000, "fleet placed");
    }
    for (const page of [a, b]) await page.evaluate("sendAction({ type: 'ready' })");
    for (const page of [a, b]) await page.waitFor("lastGameStatePayload.view.phase === 'battle'", 10000, "battle phase");
    for (const page of [a, b]) await page.evaluate(VIBE_SPY);

    const youA = await a.evaluate("lastGameStatePayload.view.you");
    const turn = await a.evaluate("lastGameStatePayload.view.current_turn");
    const shooter = turn === youA ? a : b;
    const target = turn === youA ? b : a;
    const fleet = await target.evaluate("(" + OWN_CELLS_FN.toString() + ")()");
    const destroyer = fleet.ships.destroyer || [];
    const others = Object.keys(fleet.ships).filter((id) => id !== "destroyer").map((id) => fleet.ships[id][0]);
    if (destroyer.length !== 2 || !others.length) throw new Error("unexpected fleet view: " + JSON.stringify(Object.keys(fleet.ships)));

    // 1. My hit lands; the opponent is hit while watching enemy waters.
    await fireAndWait(shooter, target, destroyer[0]);
    await sleep(250);
    const vibes1 = await shooter.evaluate("window.__vibes.slice()");
    const shot1 = await shooter.evaluate("lastGameStatePayload.view.last_shot");
    const alert1 = await target.evaluate("(" + ALERT_FN.toString() + ")()");
    check(label("own hit: the shot resolves as a hit that does not sink yet"), shot1.result === "hit" && !shot1.ship, JSON.stringify(shot1));
    if (phone) {
      check(label("own hit: the phone vibrates once"), vibes1.length === 1 && vibes1[0] === 70, JSON.stringify(vibes1));
      check(label("hit taken: My fleet turns red with a badge and a note"),
        alert1.tabsVisible && alert1.alert && alert1.badge && alert1.note.length > 0
          && alert1.own.borderColor === "rgb(197, 48, 48)" && alert1.own.background === "rgb(253, 232, 232)",
        JSON.stringify({ alert: alert1.alert, badge: alert1.badge, note: alert1.note, border: alert1.own && alert1.own.borderColor, bg: alert1.own && alert1.own.background }));
      check(label("hit taken: the red tab fits, stays inside the viewport and does not overlap the other tab"),
        !!alert1.own && !!alert1.enemy && alert1.own.fits && alert1.enemy.fits && !overlap(alert1.own, alert1.enemy)
          && alert1.own.left >= -1 && alert1.own.right <= alert1.vw + 1 && alert1.enemy.right <= alert1.vw + 1 && alert1.scrollWidth <= alert1.vw + 1,
        JSON.stringify({ vw: alert1.vw, own: alert1.own && [Math.round(alert1.own.left), Math.round(alert1.own.right)], enemy: alert1.enemy && [Math.round(alert1.enemy.left), Math.round(alert1.enemy.right)] }));
      check(label("hit taken: enemy waters stay on screen, my waters stay hidden"), alert1.enemyBoardVisible && !alert1.ownBoardVisible);
      await inFront(target, () => target.shot(vp.name + "_alert_tab"));
      await inFront(target, () => target.tap('#battleshipTabs [data-bs-tab="own"]'));
      await sleep(250);
      const cleared = await target.evaluate("(" + ALERT_FN.toString() + ")()");
      check(label("tapping My fleet clears the red alert and shows my waters"), !cleared.alert && cleared.ownBoardVisible && !cleared.enemyBoardVisible,
        JSON.stringify({ alert: cleared.alert, own: cleared.ownBoardVisible, enemy: cleared.enemyBoardVisible }));
    } else {
      check(label("desktop: no vibration and no tab alert"),
        vibes1.length === 0 && !alert1.tabsVisible && alert1.ownBoardVisible && alert1.enemyBoardVisible, JSON.stringify(vibes1));
    }

    // 2. The other player misses: no vibration, no alert.
    const shooterFleet = await shooter.evaluate("(" + OWN_CELLS_FN.toString() + ")()");
    await fireAndWait(target, shooter, shooterFleet.water[0]);
    await sleep(250);
    const vibesT1 = await target.evaluate("window.__vibes.slice()");
    const shot2 = await target.evaluate("lastGameStatePayload.view.last_shot");
    const shooterAlert = await shooter.evaluate("(" + ALERT_FN.toString() + ")()");
    check(label("own miss: no vibration and no alert for the player who was missed"),
      shot2.result === "miss" && vibesT1.length === 0 && !shooterAlert.alert,
      JSON.stringify({ result: shot2.result, vibes: vibesT1, alert: shooterAlert.alert }));

    // 3. Sinking a ship buzzes twice; a player already on My fleet is not alerted.
    await fireAndWait(shooter, target, destroyer[1]);
    await sleep(250);
    const vibes2 = await shooter.evaluate("window.__vibes.slice()");
    const shot3 = await shooter.evaluate("lastGameStatePayload.view.last_shot");
    const alert3 = await target.evaluate("(" + ALERT_FN.toString() + ")()");
    check(label("sinking a ship: the shot reports the sunk ship"), shot3.result === "hit" && shot3.ship === "destroyer", JSON.stringify(shot3));
    if (phone) {
      check(label("sinking a ship: the phone buzzes twice"), vibes2.length === 2 && Array.isArray(vibes2[1]) && vibes2[1].length === 3, JSON.stringify(vibes2));
      check(label("already on My fleet: no red alert and the tab is not pulled away"),
        !alert3.alert && alert3.ownBoardVisible && !alert3.enemyBoardVisible,
        JSON.stringify({ alert: alert3.alert, own: alert3.ownBoardVisible, enemy: alert3.enemyBoardVisible }));
    } else {
      check(label("desktop: sinking a ship does not vibrate"), vibes2.length === 0, JSON.stringify(vibes2));
    }

    // 4. Back on enemy waters, a later hit alerts again.
    await fireAndWait(target, shooter, shooterFleet.water[1]);
    if (phone) {
      await inFront(target, () => target.tap('#battleshipTabs [data-bs-tab="enemy"]'));
      await sleep(200);
    }
    await fireAndWait(shooter, target, others[0]);
    await sleep(250);
    const vibes3 = await shooter.evaluate("window.__vibes.length");
    const alert4 = await target.evaluate("(" + ALERT_FN.toString() + ")()");
    if (phone) {
      check(label("a later hit alerts again once the player is back on enemy waters"), alert4.alert && vibes3 === 3,
        JSON.stringify({ alert: alert4.alert, vibes: vibes3 }));
      await target.cdp.send("Emulation.setDeviceMetricsOverride", { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
      await sleep(350);
      const narrow = await target.evaluate("(" + ALERT_FN.toString() + ")()");
      check(label("320px: the red tab still fits without overlap or page scroll"),
        narrow.alert && narrow.own.fits && narrow.enemy.fits && !overlap(narrow.own, narrow.enemy)
          && narrow.own.left >= -1 && narrow.own.right <= narrow.vw + 1 && narrow.scrollWidth <= narrow.vw + 1,
        JSON.stringify({ vw: narrow.vw, scroll: narrow.scrollWidth, own: [Math.round(narrow.own.left), Math.round(narrow.own.right)], fits: narrow.own.fits }));
      await inFront(target, () => target.shot(vp.name + "_alert_tab_320"));
    } else {
      check(label("desktop: a later hit still does not vibrate"), vibes3 === 0, String(vibes3));
    }

    // 5. Play to the end: the winning hit buzzes too, and the alert clears.
    let lastShooter = null;
    let vibesBeforeFinal = 0;
    for (let guard = 0; guard < 60; guard += 1) {
      const over = await a.evaluate("!!(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.game_over)");
      if (over) break;
      const turn = await a.evaluate("lastGameStatePayload.view.current_turn");
      const page = turn === youA ? a : b;
      const other = turn === youA ? b : a;
      const open = await other.evaluate("(" + OWN_OPEN_SHIP_CELLS_FN.toString() + ")()");
      if (!open.length) throw new Error("no open ship cells left");
      vibesBeforeFinal = await page.evaluate("window.__vibes.length");
      await fireAndWait(page, other, open[0]);
      lastShooter = page;
    }
    await sleep(300);
    const over = await a.evaluate("lastGameStatePayload.view.game_over");
    const finalShot = await shooter.evaluate("lastGameStatePayload.view.last_shot");
    const finalVibes = await shooter.evaluate("window.__vibes.slice()");
    const endAlert = await target.evaluate("(" + ALERT_FN.toString() + ")()");
    check(label("game over: the first player wins by sinking the last ship"),
      over === true && lastShooter === shooter && finalShot.result === "hit" && !!finalShot.ship, JSON.stringify(finalShot));
    if (phone) {
      check(label("game over: the winning hit still buzzes"),
        finalVibes.length === vibesBeforeFinal + 1 && Array.isArray(finalVibes[finalVibes.length - 1])
          && finalVibes[finalVibes.length - 1].length === 3,
        JSON.stringify({ before: vibesBeforeFinal, vibes: finalVibes.slice(-2) }));
      check(label("game over: the red alert is cleared"), !endAlert.alert, JSON.stringify({ alert: endAlert.alert }));
    } else {
      check(label("desktop: the winning hit does not vibrate"), finalVibes.length === 0, JSON.stringify(finalVibes));
    }

    check(label("no page errors"), a.errors.length === 0 && b.errors.length === 0, a.errors.concat(b.errors).slice(0, 3).join(" | "));
  } finally {
    if (a) await a.close();
    if (b) await b.close();
    for (const chrome of browsers) await shutdownChrome(chrome);
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const chrome = await launchBrowser();
  try {
    for (const vp of VIEWPORTS) {
      console.log("=== viewport " + vp.name + " (" + vp.width + "x" + vp.height + (vp.mobile ? ", touch" : "") + ")");
      try {
        await runViewport(chrome, vp);
      } catch (error) {
        check(vp.name + " run completed", false, String(error && error.message ? error.message : error));
      }
    }
    for (const vp of [
      { name: "alerts-390", width: 390, height: 844, mobile: true },
      { name: "alerts-1024", width: 1024, height: 768, mobile: false },
    ]) {
      if (only.length && !only.includes("alerts") && !only.includes(vp.name)) continue;
      console.log("=== " + vp.name + " (" + vp.width + "x" + vp.height + (vp.mobile ? ", touch" : "") + ")");
      try {
        await runAlertScenario(vp);
      } catch (error) {
        check(vp.name + " run completed", false, String(error && error.message ? error.message : error));
      }
    }
  } finally {
    await shutdownChrome(chrome);
  }
  const failed = results.filter((item) => !item.ok);
  console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
  if (failed.length) {
    failed.forEach((item) => console.log("FAILED: " + item.name + (item.detail ? " · " + item.detail : "")));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
