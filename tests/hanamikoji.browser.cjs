"use strict";
// Browser acceptance for Hanamikoji (花见小路).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node tests/hanamikoji.browser.cjs
//
// Screenshots are written to tmp/hanamikoji/.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8791";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "hanamikoji");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
];
const NEED = { secret: 1, tradeoff: 2, gift: 3, competition: 4 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: Boolean(ok), detail: detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "hanamikoji-chrome-"));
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
  const snapshot = () => evaluate("window.hanamikojiDebug.snapshot()");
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
  const press = (x, y, vp) => (vp.mobile ? touchTap(x, y) : mouseClick(x, y));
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
    await sleep(220);
    return rect;
  };
  const escapeKey = async () => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(250);
  };
  const overlaps = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const anyOverlap = (boxes) => boxes.some((box, index) => boxes.some((other, otherIndex) => otherIndex > index && overlaps(box, other)));
  const layout = () => evaluate(`(() => {
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const visible = (node) => node.getClientRects().length > 0;
    const labels = Array.from(document.querySelectorAll("#hanamikojiPanel .hm-card-name, #hanamikojiPanel .hm-tile-name, #hanamikojiPanel .hm-tile-need, #hanamikojiPanel .hm-pmeta, #hanamikojiPanel .hm-pscore, #hanamikojiPanel .hm-ptile, #hanamikojiPanel .hm-geisha-name, #hanamikojiPanel .hm-count")).filter(visible);
    const spills = labels.filter((node) => getComputedStyle(node).overflow === "visible" && (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1));
    const outside = Array.from(document.querySelectorAll("#hanamikojiPanel *")).filter(visible).map(rect).filter((box) => box.right > window.innerWidth + 1 || box.left < -1);
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      table: rect(document.getElementById("hanamikojiTable")),
      board: rect(document.getElementById("hanamikojiBoard")),
      hand: rect(document.getElementById("hanamikojiHand")),
      actions: rect(document.getElementById("hanamikojiActions")),
      opponent: rect(document.getElementById("hanamikojiOpponent")),
      columns: Array.from(document.querySelectorAll("#hanamikojiBoard .hm-col")).map(rect),
      cards: Array.from(document.querySelectorAll("#hanamikojiHand .hm-hand-card")).map(rect),
      tiles: Array.from(document.querySelectorAll("#hanamikojiActions .hm-tile")).map(rect),
      spills: spills.map((node) => node.textContent),
      outside: outside.length,
    };
  })()`);

  const advanceToAct = async (vp, timeout) => {
    const deadline = Date.now() + (timeout || 30000);
    while (Date.now() < deadline) {
      const snap = await snapshot();
      if (snap.legal.includes("act")) return snap;
      if (snap.legal.length) await playMyDecision(vp);
      else await sleep(200);
    }
    throw new Error("timeout waiting for my turn to act");
  };
  const selectCards = async (count, vp) => {
    for (let index = 0; index < count; index++) {
      const rect = await rectOf(`#hanamikojiHand .hm-hand-card:nth-child(${index + 1})`);
      if (!rect) throw new Error("hand card " + index + " is missing");
      await press(rect.x, rect.y, vp);
      await sleep(140);
    }
  };
  const playMyDecision = async (vp) => {
    const snap = await snapshot();
    if (snap.legal.includes("act")) {
      const action = snap.available[0];
      await selectCards(NEED[action], vp);
      await pressButton(`#hanamikojiActions [data-hm-action="${action}"]`, vp);
      if (action === "competition") await selectCards(2, vp);
      await pressButton("#hanamikojiConfirm .hm-primary", vp);
      return action;
    }
    if (snap.legal.includes("choose")) {
      await pressButton("#hanamikojiOffer [data-hm-pick='0']", vp);
      await pressButton("#hanamikojiOffer .hm-confirm .hm-primary", vp);
      return "choose";
    }
    if (snap.legal.includes("continue") || snap.legal.includes("confirm")) {
      await pressButton("#hanamikojiSummary .hm-primary", vp);
      return snap.legal[0];
    }
    return null;
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'hanamikoji'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists Hanamikoji with a strategic AI mark", catalog && catalog.name === "Hanamikoji" && catalog.zh === "花见小路" && catalog.ai === true && catalog.min === 2 && catalog.max === 2, JSON.stringify(catalog));

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "hanamikoji" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'hanamikoji' && currentRoomState.status === 'lobby'", 10000, "room");
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 1' })");
    await waitFor("currentRoomState.players.length === 2", 10000, "two players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor(`!document.getElementById("hanamikojiTable").classList.contains("hidden") && window.hanamikojiDebug && window.hanamikojiDebug.snapshot().players.length === 2`, 30000, "hanamikoji table");
    check("the game panel shows the themed title", await evaluate(`document.querySelector(".game-panel").dataset.gameTheme === "hanamikoji" && document.querySelector(".game-panel-title h2").textContent.includes("花见小路")`));
    check("Hint sits left of Help", await evaluate(`(() => {
      const hint = document.getElementById("hanamikojiHintBtn").getBoundingClientRect();
      const help = document.getElementById("hanamikojiHelpBtn").getBoundingClientRect();
      return hint.right <= help.left + 1 && Math.abs(hint.top - help.top) < 4;
    })()`));
    check("seven geishas are dealt on the board", (await evaluate("document.querySelectorAll('#hanamikojiBoard .hm-col').length")) === 7);
    // Web fonts settle after the first paint and move everything below the header.
    await evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
    await sleep(300);

    // Wait until it is my turn so the layout checks see a full hand.
    await advanceToAct({ mobile: false }, 30000);
    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      await evaluate("window.scrollTo(0, 0)");
      const box = await layout();
      check(vp.name + " · no horizontal overflow", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
      check(vp.name + " · nothing sticks out of the screen", box.outside === 0, box.outside + " boxes outside");
      check(vp.name + " · no label spills out of its box", box.spills.length === 0, box.spills.join(" | "));
      check(vp.name + " · seven geisha columns do not overlap", box.columns.length === 7 && !anyOverlap(box.columns));
      check(vp.name + " · board fills the width", box.board.width >= Math.min(box.innerWidth - 24, 600), Math.round(box.board.width) + "px of " + box.innerWidth);
      check(vp.name + " · hand cards do not overlap", box.cards.length >= 5 && !anyOverlap(box.cards), box.cards.length + " cards");
      check(vp.name + " · action markers do not overlap", box.tiles.length === 4 && !anyOverlap(box.tiles));
      check(vp.name + " · board, markers and hand share one screen", box.hand.top < box.innerHeight && box.board.bottom <= box.actions.top + 1 && box.actions.bottom <= box.hand.top + 1,
        "board " + Math.round(box.board.top) + "–" + Math.round(box.board.bottom) + ", hand to " + Math.round(box.hand.bottom) + " of " + box.innerHeight);
      check(vp.name + " · hand cards are finger sized", box.cards.every((card) => card.width >= 38 && card.height >= 48), box.cards.map((card) => Math.round(card.width) + "×" + Math.round(card.height)).join(" "));
      await shot("layout-" + vp.name);
    }

    const phone = VIEWPORTS[1];
    await setViewport(phone);
    const before = await snapshot();
    await selectCards(1, phone);
    check("tapping a hand card selects it", (await snapshot()).selected.length === 1);
    await selectCards(1, phone);
    check("tapping it again deselects it", (await snapshot()).selected.length === 0);
    await selectCards(3, phone);
    check("three cards light up the matching action", await evaluate(`document.querySelector('#hanamikojiActions [data-hm-action="gift"]').classList.contains("hm-ready") && !document.querySelector('#hanamikojiActions [data-hm-action="secret"]').classList.contains("hm-ready")`));
    await pressButton('#hanamikojiActions [data-hm-action="secret"]', phone);
    check("a wrong card count explains itself instead of playing", await evaluate(`document.getElementById("hanamikojiStatus").textContent.includes("Select exactly 1 card") && window.hanamikojiDebug.snapshot().selected.length === 3 && window.hanamikojiDebug.snapshot().revision === ${before.revision}`));
    await pressButton('#hanamikojiActions [data-hm-action="gift"]', phone);
    check("choosing an action opens the confirm mask on the hand", await evaluate(`!document.getElementById("hanamikojiConfirm").classList.contains("hidden") && document.getElementById("hanamikojiHandWrap").classList.contains("hm-masked") && document.querySelector("#hanamikojiConfirm .hm-confirm-text").textContent.includes("Play Gift")`));
    await shot("phone-confirm");
    await pressButton("#hanamikojiConfirm button:not(.hm-primary)", phone);
    check("Cancel closes the mask and keeps the selection", await evaluate(`document.getElementById("hanamikojiConfirm").classList.contains("hidden") && window.hanamikojiDebug.snapshot().selected.length === 3 && window.hanamikojiDebug.snapshot().pending === null`));
    const empty = await evaluate(`(() => {
      const head = document.querySelector("#hanamikojiMine .hm-mine-head").getBoundingClientRect();
      return { x: head.left + head.width * 0.55, y: head.top + head.height / 2 };
    })()`);
    await press(empty.x, empty.y, phone);
    await sleep(200);
    check("tapping empty space clears the selection", (await snapshot()).selected.length === 0);
    check("no Clear Selection button exists", (await evaluate("document.querySelectorAll('#hanamikojiPanel button').length && !Array.from(document.querySelectorAll('#hanamikojiPanel button')).some((node) => /clear/i.test(node.textContent))")) === true);

    await pressButton("#hanamikojiHelpBtn", phone);
    check("Help opens with tabs", await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="hanamikoji"][open]')) && document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]").length >= 4`));
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone);
    check("Help switches to English", await evaluate(`document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("How you win")`));
    const tabs = await evaluate(`Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]")).map((node) => ({ id: node.dataset.obgHelpTab, text: node.textContent }))`);
    const itemTab = tabs.find((tab) => /Geishas/i.test(tab.text));
    check("Help has a tab for the seven items", Boolean(itemTab), tabs.map((tab) => tab.text).join(" | "));
    if (itemTab) await pressButton(`dialog.obg-help-dialog[open] [data-obg-help-tab="${itemTab.id}"]`, phone);
    check("the item tab lists the seven items with their icons", await evaluate(`document.querySelectorAll("dialog.obg-help-dialog[open] .obg-help-body svg").length >= 7 && document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("Flowers")`));
    await shot("help-en");
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='zh']", phone);
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-tab]", phone);
    check("Chinese Help uses the official action names", await evaluate(`(() => {
      const text = document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent;
      return text.includes("密约") && text.includes("取舍") && text.includes("赠予") && text.includes("竞争")
        && !text.includes("密谈") && !text.includes("交易") && !text.includes("赠礼");
    })()`));
    await shot("help-zh");
    const zhTabs = await evaluate(`Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]")).map((node) => ({ id: node.dataset.obgHelpTab, text: node.textContent }))`);
    const actionTab = zhTabs.find((tab) => /四个行动/.test(tab.text));
    if (actionTab) await pressButton(`dialog.obg-help-dialog[open] [data-obg-help-tab="${actionTab.id}"]`, phone);
    await shot("help-zh-actions");
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone);
    await escapeKey();
    check("Escape closes Help", !(await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="hanamikoji"][open]'))`)));

    await setViewport(VIEWPORTS[0]);
    await pressButton("#hanamikojiHelpBtn", VIEWPORTS[0]);
    const narrowTabs = await evaluate(`Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]")).map((node) => node.dataset.obgHelpTab)`);
    for (const tabId of narrowTabs) {
      await pressButton(`dialog.obg-help-dialog[open] [data-obg-help-tab="${tabId}"]`, VIEWPORTS[0]);
      check("320 · Help tab " + tabId + " has no horizontal overflow", await evaluate(`(() => {
        const body = document.querySelector("dialog.obg-help-dialog[open] .obg-help-body");
        return body.scrollWidth <= body.clientWidth + 1;
      })()`));
    }
    await shot("help-320");
    await escapeKey();
    await setViewport(phone);

    await pressButton("#hanamikojiExplainBtn", phone);
    check("Explain marks the board", await evaluate(`document.body.classList.contains("obg-explaining") && document.querySelector("#hanamikojiBoard .hm-geisha").classList.contains("obg-has-explanation")`));
    const geisha = await rectOf("#hanamikojiBoard .hm-geisha");
    await press(geisha.x, geisha.y, phone);
    await sleep(250);
    check("Explain describes a geisha instead of playing", await evaluate(`Boolean(document.querySelector("dialog.obg-explain-dialog[open]")) && !document.body.classList.contains("obg-explaining") && window.hanamikojiDebug.snapshot().selected.length === 0`));
    check("the explanation names the geisha, her charm and both counts", await evaluate(`/charm 2/.test(document.querySelector("dialog.obg-explain-dialog[open] .obg-explain-text").textContent) && /has played/.test(document.querySelector("dialog.obg-explain-dialog[open] .obg-explain-text").textContent)`));
    await shot("explain");
    await escapeKey();

    await pressButton("#hanamikojiHintBtn", phone);
    check("Hint opens with ranked advice", await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open]")) && document.querySelectorAll("dialog.obg-hint-dialog[open] .hm-hint-list li").length >= 1 && document.querySelectorAll("dialog.obg-hint-dialog[open] .hm-hint-list li").length <= 3`));
    check("Hint explains why", await evaluate(`document.querySelectorAll("dialog.obg-hint-dialog[open] .hm-hint-list li p").length >= 1 && document.querySelector("dialog.obg-hint-dialog[open] .hm-hint-caveat").textContent.length > 20`));
    await pressButton("dialog.obg-hint-dialog[open] [data-obg-help-lang='zh']", phone);
    check("Chinese Hint uses the official action names", await evaluate(`(() => {
      const text = document.querySelector("dialog.obg-hint-dialog[open] .obg-help-body").textContent;
      return /密约|取舍|赠予|竞争/.test(text) && !/密谈|交易|赠礼/.test(text);
    })()`));
    await shot("hint");
    await escapeKey();
    check("Escape closes Hint", !(await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open]"))`)));

    const passive = await rectOf("#hanamikojiBoard .hm-geisha");
    await press(passive.x, passive.y, phone);
    await sleep(200);
    const tip = await evaluate(`(() => {
      const node = document.getElementById("hanamikojiTooltip");
      return node.classList.contains("hidden") ? null : node.textContent;
    })()`);
    check("tapping a passive element shows a floating tip", Boolean(tip) && /(geisha|艺伎)/i.test(tip || ""), tip || "no tip");
    check("a tip on an info element keeps the selection", (await snapshot()).selected.length === 0);
    await sleep(3400);
    check("the tip disappears after three seconds", await evaluate(`document.getElementById("hanamikojiTooltip").classList.contains("hidden")`));

    // Competition pairing flow.
    await advanceToAct(phone, 30000);
    let snap = await snapshot();
    let action = snap.available.includes("competition") ? "competition" : snap.available[0];
    await selectCards(NEED[action], phone);
    await pressButton(`#hanamikojiActions [data-hm-action="${action}"]`, phone);
    if (action === "competition") {
      check("Competition asks for the first pair", await evaluate(`document.querySelector("#hanamikojiConfirm .hm-confirm-text").textContent.includes("Tap 2 cards as the first pair") && document.querySelector("#hanamikojiConfirm .hm-primary").getAttribute("aria-disabled") === "true"`));
      await selectCards(2, phone);
      check("the two pairs are named before confirming", await evaluate(`document.querySelector("#hanamikojiConfirm .hm-confirm-text").textContent.includes("Pair A:") && document.querySelectorAll("#hanamikojiHand .hm-card-pair").length === 2 && document.querySelector("#hanamikojiConfirm .hm-primary").getAttribute("aria-disabled") === "false"`));
      await shot("phone-pairs");
    }
    await pressButton("#hanamikojiConfirm .hm-primary", phone);
    await waitFor(`window.hanamikojiDebug.snapshot().revision > ${snap.revision}`, 15000, "action to go through");
    snap = await snapshot();
    check("confirming plays the action", snap.pending === null && snap.selected.length === 0 && (snap.phase === "choose" || snap.turn !== before.turn || snap.phase !== "action" || snap.players.some((player) => player.id === snap.you && player.used[action])), JSON.stringify({ phase: snap.phase, turn: snap.turn }));
    check("my action marker is marked as used", snap.players.find((player) => player.id === snap.you).used[action] === true);

    // Play the rest of the game through the interface.
    let roundResultSeen = false;
    let offerSeen = false;
    let guard = 0;
    while (guard < 600) {
      guard += 1;
      snap = await snapshot();
      if (snap.gameOver) break;
      if (snap.phase === "choose" && snap.legal.includes("choose")) {
        offerSeen = true;
        if (guard === 1 || !global.__offerShot) {
          global.__offerShot = true;
          check("an offer shows the cards and a Take button", await evaluate(`!document.getElementById("hanamikojiOffer").classList.contains("hidden") && document.querySelectorAll("#hanamikojiOffer .hm-card").length >= 2`));
          await shot("phone-offer");
        }
      }
      if (snap.phase === "round_end" && !roundResultSeen) {
        roundResultSeen = true;
        check("the round pauses on a result table", await evaluate(`!document.getElementById("hanamikojiSummary").classList.contains("hidden") && document.querySelectorAll("#hanamikojiSummary .hm-table tbody tr").length === 7 && document.querySelector("#hanamikojiSummary .hm-primary").textContent === "Next Round"`));
        await shot("round-result");
      }
      const played = await playMyDecision(phone);
      if (!played) await sleep(250);
    }
    snap = await snapshot();
    check("the game reaches the final review", snap.phase === "final_review" || snap.gameOver, snap.phase + " round " + snap.round);
    check("the final result explains the win", await evaluate(`document.querySelector("#hanamikojiSummary h3").textContent.length > 0 && document.querySelector("#hanamikojiSummary p").textContent.length > 5 && document.querySelectorAll("#hanamikojiSummary .hm-table tfoot td").length === 6`));
    await shot("final-result");
    if (snap.phase === "final_review") {
      await pressButton("#hanamikojiSummary .hm-primary", phone);
      await waitFor("window.hanamikojiDebug.snapshot().gameOver === true", 15000, "game over");
    }
    check("Play Again appears after both confirmations", await evaluate(`Array.from(document.querySelectorAll("#hanamikojiSummary button")).some((node) => node.textContent === "Play Again")`));
    await shot("game-over");
    await pressButton("#hanamikojiSummary .hm-primary", phone);
    await waitFor("window.hanamikojiDebug.snapshot().gameOver === false && window.hanamikojiDebug.snapshot().round === 1", 20000, "new game");
    check("Play Again deals a fresh game", ["action", "choose"].includes((await snapshot()).phase), (await snapshot()).phase);
    check("the bot's secret and trade-off cards stay hidden", await evaluate(`(() => {
      const snap = window.hanamikojiDebug.snapshot();
      const rival = snap.players.find((player) => player.id !== snap.you);
      return typeof rival.secret === "boolean" && typeof rival.tradeoff === "number" && typeof rival.handCount === "number" && !("hand" in rival);
    })()`));

    const desktop = VIEWPORTS[3];
    await setViewport(desktop);
    await advanceToAct(desktop, 30000);
    await selectCards(2, desktop);
    check("the mouse selects cards on desktop", (await snapshot()).selected.length === 2);
    await shot("desktop-selected");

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
