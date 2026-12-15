"use strict";
// Browser acceptance for Ctrl (卡卡立方).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node tests/ctrl.browser.cjs
//
// Screenshots are written to tmp/ctrl/.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8791";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "ctrl");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sameCell = (first, second) => first[0] === second[0] && first[1] === second[1] && first[2] === second[2];
const results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: Boolean(ok), detail: detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-chrome-"));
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
  const snapshot = () => evaluate("window.ctrlDebug.snapshot()");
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
  const touchDrag = async (x, y, dx, dy) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x, y: y, id: 1 }] });
    for (let step = 1; step <= 6; step++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx * step / 6, y: y + dy * step / 6, id: 1 }] });
      await sleep(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const pinch = async (cx, cy, from, to) => {
    const points = (gap) => [{ x: cx - gap / 2, y: cy, id: 1 }, { x: cx + gap / 2, y: cy, id: 2 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(from) });
    for (let step = 1; step <= 6; step++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(from + (to - from) * step / 6) });
      await sleep(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const mouseClick = async (x, y) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x, y: y });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x, y: y, button: "left", clickCount: 1 });
    await sleep(30);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x, y: y, button: "left", clickCount: 1 });
  };
  const mouseDrag = async (x, y, dx, dy) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x, y: y });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x, y: y, button: "left", clickCount: 1 });
    for (let step = 1; step <= 6; step++) {
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + dx * step / 6, y: y + dy * step / 6, button: "left", buttons: 1 });
      await sleep(16);
    }
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x + dx, y: y + dy, button: "left", clickCount: 1 });
  };
  const press = (x, y, vp) => (vp.mobile ? touchTap(x, y) : mouseClick(x, y));
  const drag = (x, y, dx, dy, vp) => (vp.mobile ? touchDrag(x, y, dx, dy) : mouseDrag(x, y, dx, dy));
  const rectOf = (selector) => evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  })()`);
  const pressButton = async (selector, vp) => {
    const rect = await rectOf(selector);
    if (!rect) return null;
    await press(rect.x, rect.y, vp);
    await sleep(200);
    return rect;
  };
  const escapeKey = async () => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(200);
  };
  const inside = (point, stage) => point.x > stage.left + 6 && point.x < stage.left + stage.width - 6
    && point.y > stage.top + 54 && point.y < stage.top + stage.height - 6;
  const rotate = async (snap, vp) => {
    await drag(snap.stage.left + snap.stage.width / 2, snap.stage.top + snap.stage.height * 0.62, 110, 0, vp);
    await sleep(250);
  };
  const selectPath = async (vp) => {
    let last = -1;
    for (let attempt = 0; attempt < 18; attempt++) {
      const snap = await snapshot();
      if (snap.selected.length === 3) return true;
      const ghost = snap.ghosts.find((candidate) => candidate.visible && inside(candidate, snap.stage));
      if (ghost && snap.selected.length !== last) {
        last = snap.selected.length;
        await press(ghost.x, ghost.y, vp);
        await sleep(180);
        continue;
      }
      await rotate(snap, vp);
      last = -1;
    }
    return false;
  };
  const selectFlag = async (vp) => {
    for (let attempt = 0; attempt < 18; attempt++) {
      const snap = await snapshot();
      if (snap.flagSelected) return true;
      const option = snap.flagOptions.find((candidate) => inside(candidate, snap.stage));
      if (option) {
        await press(option.x, option.y, vp);
        await sleep(180);
        if ((await snapshot()).flagSelected) return true;
        continue;
      }
      await rotate(snap, vp);
    }
    return false;
  };
  const act = async (selector, vp, previousStep) => {
    const rect = await pressButton(selector, vp);
    if (!rect) throw new Error("missing control " + selector);
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const snap = await snapshot();
      if (snap.step !== previousStep) return snap;
      await sleep(100);
    }
    throw new Error("action did not go through: " + selector);
  };
  const playToEnd = async (vp, limit) => {
    for (let guard = 0; guard < (limit || 400); guard++) {
      const snap = await snapshot();
      if (snap.phase === "final_review" || snap.phase === "game_over") return true;
      if (snap.legal.includes("place")) {
        if (!(await selectPath(vp))) throw new Error("could not build a path");
        await act("[data-ctrl-commit]", vp, snap.step);
      } else if (snap.legal.includes("pass")) {
        await act("[data-ctrl-skip]", vp, snap.step);
      } else if (snap.legal.includes("flag")) {
        if (!(await selectFlag(vp))) throw new Error("could not pick a flag face");
        await act("[data-ctrl-commit]", vp, snap.step);
      } else {
        await sleep(200);
      }
    }
    return false;
  };
  const layout = () => evaluate(`(() => {
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth };
    };
    const shown = (node) => Boolean(node) && !node.classList.contains("hidden") && node.getClientRects().length > 0;
    const canvas = document.getElementById("ctrlCanvas");
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollY: window.scrollY,
      table: rect(document.getElementById("ctrlTable")),
      stage: rect(document.getElementById("ctrlStage")),
      hint: shown(document.getElementById("ctrlHint")) ? rect(document.getElementById("ctrlHint")) : null,
      view: shown(document.getElementById("ctrlView")) ? rect(document.getElementById("ctrlView")) : null,
      chips: Array.from(document.querySelectorAll("#ctrlPlayers .ctrl-chip")).map(rect),
      canvas: { width: canvas.width, height: canvas.height, webgl: Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl")) },
      fallback: shown(document.getElementById("ctrlFallback")),
    };
  })()`);
  const overlaps = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'ctrl'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists Ctrl with a strategic AI mark", catalog && catalog.name === "Ctrl" && catalog.zh === "卡卡立方" && catalog.ai === true && catalog.min === 2 && catalog.max === 4, JSON.stringify(catalog));

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "ctrl" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'ctrl' && currentRoomState.status === 'lobby'", 10000, "room");
    for (let index = 1; index <= 3; index++) {
      await evaluate(`void socket.emit("room:add_bot", { name: "Bot ${index}" })`);
      await sleep(250);
    }
    await waitFor("currentRoomState.players.length === 4", 10000, "four players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor(`!document.getElementById("ctrlTable").classList.contains("hidden") && window.ctrlDebug && window.ctrlDebug.snapshot() && window.ctrlDebug.snapshot().legal.length > 0`, 30000, "ctrl table");
    check("three.js r149 is loaded", await evaluate("typeof THREE !== 'undefined' && THREE.REVISION === '149'"));

    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      await evaluate("window.scrollTo(0, 0)");
      const box = await layout();
      check(vp.name + " · no horizontal overflow", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
      check(vp.name + " · table fits one screen", box.table.bottom <= box.innerHeight + 1 && box.table.top >= 0, "table " + Math.round(box.table.top) + "–" + Math.round(box.table.bottom) + " of " + box.innerHeight);
      check(vp.name + " · stage fills the width", box.stage.width >= Math.min(box.innerWidth - 48, 600) && box.stage.height >= 240, Math.round(box.stage.width) + "×" + Math.round(box.stage.height));
      check(vp.name + " · WebGL canvas is live", box.canvas.webgl && box.canvas.width > 0 && box.canvas.height > 0 && !box.fallback, box.canvas.width + "×" + box.canvas.height);
      check(vp.name + " · hint and view buttons do not overlap", !overlaps(box.hint, box.view));
      check(vp.name + " · player chips stay inside the screen", box.chips.length === 4 && box.chips.every((chip) => chip.left >= 0 && chip.right <= box.innerWidth && chip.scrollWidth <= chip.clientWidth + 1));
      check(vp.name + " · player chips do not overlap each other", box.chips.every((chip, index) => !box.chips.some((other, otherIndex) => otherIndex > index && overlaps(chip, other))));
      await shot("layout-" + vp.name);
    }

    const phone = VIEWPORTS[1];
    await setViewport(phone);
    const start = await snapshot();
    const centre = { x: start.stage.left + start.stage.width / 2, y: start.stage.top + start.stage.height * 0.62 };
    await drag(centre.x, centre.y, 90, 0, phone);
    await sleep(250);
    const rotated = await snapshot();
    check("touch drag rotates the battlefield", Math.abs(rotated.camera.yaw - start.camera.yaw) > 0.3, start.camera.yaw.toFixed(2) + " -> " + rotated.camera.yaw.toFixed(2));
    check("touch drag does not select anything", rotated.selected.length === 0);
    check("touch drag on the board does not scroll the page", (await evaluate("window.scrollY")) === 0);
    await pinch(centre.x, centre.y, 60, 170);
    await sleep(250);
    const zoomed = await snapshot();
    check("pinch zooms the battlefield", zoomed.camera.zoom < rotated.camera.zoom - 0.05, rotated.camera.zoom.toFixed(2) + " -> " + zoomed.camera.zoom.toFixed(2));
    await evaluate("document.querySelector('[data-ctrl-view=reset]').click()");
    await sleep(600);

    const first = await snapshot();
    const firstGhost = first.ghosts.find((candidate) => candidate.visible && inside(candidate, first.stage));
    await touchTap(firstGhost.x, firstGhost.y);
    await sleep(250);
    const picked = await snapshot();
    check("tap on a glowing space selects it", picked.selected.length >= 1 && first.ghosts.some((candidate) => candidate.visible && sameCell(candidate.cell, picked.selected[0])), JSON.stringify(picked.selected));
    await touchTap(first.stage.left + first.stage.width / 2, first.stage.top + first.stage.height / 2);
    await sleep(250);
    check("tap on a solid block keeps the selection", (await snapshot()).selected.length === picked.selected.length);
    check("path of three is built step by step", await selectPath(phone));
    const ready = await snapshot();
    const bar = await rectOf("#ctrlConfirm");
    check("confirm bar appears next to the path", bar && bar.left >= ready.stage.left && bar.right <= ready.stage.left + ready.stage.width && bar.bottom <= ready.stage.top + ready.stage.height, JSON.stringify(bar));
    check("path shows three numbered labels", (await evaluate("document.querySelectorAll('#ctrlLabels .ctrl-label').length")) === 3);
    check("confirm buttons are finger sized", bar && bar.height >= 44, bar ? Math.round(bar.height) + "px" : "");
    await shot("phone-path");
    const empty = [[0.12, 0.9], [0.88, 0.9], [0.5, 0.95], [0.1, 0.6], [0.9, 0.6]].map((spot) => ({ x: ready.stage.left + ready.stage.width * spot[0], y: ready.stage.top + ready.stage.height * spot[1] }))
      .filter((point) => ready.ghosts.every((candidate) => Math.hypot(candidate.x - point.x, candidate.y - point.y) > 60))[0];
    await touchTap(empty.x, empty.y);
    await sleep(250);
    check("tap on empty space cancels the selection", (await snapshot()).selected.length === 0);

    await pressButton("#ctrlHelpBtn", phone);
    check("Help opens with tabs", await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="ctrl"][open]')) && document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]").length >= 4`));
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone);
    check("Help switches to English", await evaluate(`document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("How you win")`));
    await shot("help-en");
    await escapeKey();
    check("Escape closes Help", !(await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="ctrl"][open]'))`)));
    await pressButton("#ctrlExplainBtn", phone);
    check("Explain marks the board", await evaluate(`document.body.classList.contains("obg-explaining") && document.getElementById("ctrlStage").classList.contains("obg-has-explanation")`));
    await touchTap(ready.stage.left + ready.stage.width / 2, ready.stage.top + ready.stage.height / 2);
    await sleep(250);
    check("Explain describes the board instead of playing", await evaluate(`Boolean(document.querySelector("dialog.obg-explain-dialog[open]")) && !document.body.classList.contains("obg-explaining")`));
    check("Explain tap leaves the selection alone", (await snapshot()).selected.length === 0);
    await escapeKey();

    check("path can be rebuilt after cancelling", await selectPath(phone));
    let snap = await act("[data-ctrl-commit]", phone, (await snapshot()).step);
    check("placing three blocks moves to the flag step", snap.phase === "flag" && snap.legal.includes("flag"), snap.phase);
    check("flag faces are offered", snap.flagOptions.length > 0);
    check("tap on a block face picks the flag", await selectFlag(phone));
    await shot("phone-flag");
    snap = await act("[data-ctrl-commit]", phone, (await snapshot()).step);
    check("planting the flag hands the turn to the next colour", snap.current !== "yellow" || snap.phase === "final_review", snap.current);

    await waitFor(`window.ctrlDebug.snapshot().legal.includes("place")`, 20000, "next turn");
    const desktop = VIEWPORTS[2];
    await setViewport(desktop);
    const before = await snapshot();
    await mouseDrag(before.stage.left + before.stage.width / 2, before.stage.top + before.stage.height * 0.62, -120, 0);
    await sleep(250);
    check("mouse drag rotates the battlefield", Math.abs((await snapshot()).camera.yaw - before.camera.yaw) > 0.3);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: before.stage.left + before.stage.width / 2, y: before.stage.top + before.stage.height / 2, deltaX: 0, deltaY: -240 });
    await sleep(300);
    check("mouse wheel zooms the battlefield", (await snapshot()).camera.zoom < before.camera.zoom - 0.05);
    await evaluate("document.querySelector('[data-ctrl-view=reset]').click()");
    await sleep(600);
    check("desktop path can be built with the mouse", await selectPath(desktop));
    await shot("desktop-path");
    await act("[data-ctrl-commit]", desktop, (await snapshot()).step);
    check("desktop flag can be picked with the mouse", await selectFlag(desktop));
    await act("[data-ctrl-commit]", desktop, (await snapshot()).step);

    await setViewport(phone);
    check("bots and player finish the game", await playToEnd(phone));
    snap = await snapshot();
    check("game ends in the final review", snap.phase === "final_review", snap.phase);
    check("score sheet opens with five sides and totals", await evaluate(`document.getElementById("ctrlReview").open && document.querySelectorAll("#ctrlReviewBody .ctrl-score-table tbody tr").length === 6 && document.querySelectorAll("#ctrlReviewBody .ctrl-score-players li").length === 4`));
    await shot("review-sheet");
    await pressButton("[data-ctrl-review-close]", phone);
    check("View board docks the sheet", !(await evaluate("document.getElementById('ctrlReview').open")));
    check("dock lists the five sides", (await evaluate("document.querySelectorAll('#ctrlDock [data-ctrl-side]').length")) === 5);
    for (const side of ["top", "right", "back", "left", "front"]) {
      await pressButton("#ctrlDock [data-ctrl-side='" + side + "']", phone);
      check("side " + side + " becomes the scored view", (await snapshot()).reviewSide === side);
      await sleep(700);
      await shot("review-" + side);
    }
    await pressButton("[data-ctrl-review-open]", phone);
    check("Scores reopens the sheet", await evaluate("document.getElementById('ctrlReview').open"));
    await pressButton("#ctrlReview [data-ctrl-action='confirm_end']", phone);
    await waitFor(`window.ctrlDebug.snapshot().phase === "game_over"`, 8000, "game over");
    check("confirming ends the game", true);
    await shot("game-over");

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "ctrl" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'ctrl' && currentRoomState.status === 'lobby' && currentRoomState.players.length === 1", 10000, "second room");
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 1' })");
    await waitFor("currentRoomState.players.length === 2", 10000, "two players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor(`document.getElementById("ctrlChoose").open && window.ctrlDebug.snapshot().phase === "choose_color"`, 30000, "colour choice");
    check("two-player game asks for a secret scoring colour", (await evaluate("document.querySelectorAll('#ctrlChooseBody [data-ctrl-choose]').length")) === 2);
    await shot("choose-colour");
    await pressButton("#ctrlChooseBody [data-ctrl-choose]:nth-child(2)", phone);
    check("tapping a colour card selects it", await evaluate(`document.querySelector("#ctrlChooseBody [data-ctrl-choose]:nth-child(2)").getAttribute("aria-pressed") === "true"`));
    await pressButton("#ctrlChoose [data-ctrl-choose-confirm]", phone);
    await waitFor(`window.ctrlDebug.snapshot().phase === "place" && window.ctrlDebug.snapshot().legal.includes("place")`, 10000, "two-player start");
    check("only my own star shows the secret choice", await evaluate(`document.querySelectorAll("#ctrlPlayers .ctrl-stat-star").length === 1`));
    check("two-player game plays to the end", await playToEnd(phone));
    check("two-player review reveals both scoring colours", await evaluate(`document.querySelectorAll("#ctrlReviewBody .ctrl-score-players li").length === 2 && document.querySelectorAll("#ctrlPlayers .ctrl-stat-star").length === 2`));
    await shot("two-player-review");

    check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  } finally {
    cdp.close();
    chrome.child.kill();
  }
  const failed = results.filter((entry) => !entry.ok);
  console.log("\n" + (results.length - failed.length) + " passed, " + failed.length + " failed");
  process.exit(failed.length ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
