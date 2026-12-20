// Browser acceptance for Cat's Sunday (喵星人的星期天).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node tests/cat_sunday.browser.cjs
//
// Screenshots are written to tmp/cat_sunday/.
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8791";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "cat_sunday");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: Boolean(ok), detail: detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "cat-sunday-chrome-"));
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
  const snapshot = () => evaluate("window.catSundayDebug ? window.catSundayDebug.snapshot() : null");
  const setViewport = async (vp) => {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: vp.width, height: vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });
    await sleep(350);
  };
  const shot = async (name, clip) => {
    const params = { format: "png" };
    if (clip) {
      params.clip = Object.assign({ scale: 1 }, clip);
      params.captureBeyondViewport = true;
    }
    const image = await cdp.send("Page.captureScreenshot", params);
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
  const rectOf = (selector, scroll) => evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) return null;
    ${scroll ? 'node.scrollIntoView({ block: "center", inline: "nearest" });' : ""}
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  })()`);
  const pressButton = async (selector, vp) => {
    let rect = await rectOf(selector, true);
    if (!rect) return null;
    await sleep(60);
    rect = await rectOf(selector, false);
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
    const visible = (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden";
    const panel = document.getElementById("catSundayPanel");
    const all = Array.from(panel.querySelectorAll("*")).filter(visible);
    const labels = Array.from(panel.querySelectorAll(".cs-zone-title, .cs-fac-name, .cs-fac-score, .cs-can-sum, .cs-tray-label, .cs-chip span, .cs-status, .cs-car-tag, .cs-zone-sign, .cs-zone-score, .cs-review h3, .cs-review-actions button")).filter(visible);
    const spills = labels.filter((node) => getComputedStyle(node).overflow === "visible" && (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1));
    const outside = all.map(rect).filter((box) => box.right > window.innerWidth + 1 || box.left < -1);
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      sheet: rect(document.getElementById("catSundaySheet")),
      side: rect(document.getElementById("catSundaySide")),
      tray: rect(document.getElementById("catSundayTray")),
      zones: Array.from(panel.querySelectorAll("#catSundaySheet .cs-zone")).map(rect),
      cells: Array.from(panel.querySelectorAll("#catSundaySheet .cs-cell")).map(rect),
      dice: Array.from(panel.querySelectorAll("#catSundayTray .cs-die")).map(rect),
      header: {
        hint: rect(document.getElementById("catSundayHintBtn")),
        help: rect(document.getElementById("catSundayHelpBtn")),
        explain: rect(document.getElementById("catSundayExplainBtn")),
        reconnect: rect(document.getElementById("gameReconnectBtn")),
      },
      spills: spills.map((node) => node.textContent.trim().slice(0, 30)),
      outside: outside.length,
      cellCount: panel.querySelectorAll("#catSundaySheet .cs-cell").length,
    };
  })()`);

  const commit = async (vp) => { await pressButton("#catSundayConfirm [data-cs-commit]", vp); await sleep(180); };
  const playMyDecision = async (vp) => {
    const snap = await snapshot();
    if (!snap) return null;
    const legal = snap.legal;
    if (legal.includes("erase")) {
      if (snap.eraseTargets.length) {
        await pressButton(`#catSundaySheet button[data-cs-cell="${snap.eraseTargets[0]}"]`, vp);
        await commit(vp);
        return "erase";
      }
      await pressButton('#catSundayTray [data-cs-action*="decline_treat"]', vp);
      return "decline_treat";
    }
    if (legal.includes("decline_treat")) {
      await pressButton('#catSundayTray [data-cs-action*="decline_treat"]', vp);
      return "decline_treat";
    }
    if (legal.includes("choose_naughty")) {
      await pressButton('#catSundayTray button[data-cs-die="0"]', vp);
      await commit(vp);
      return "choose_naughty";
    }
    if (legal.includes("place") && snap.stage === "public") {
      for (const slot of [0, 1]) {
        if (snap.me.publicDone[slot] !== null) continue;
        const targets = snap.targets[slot] || [];
        if (!targets.length) continue;
        await pressButton(`#catSundayTray button[data-cs-slot="${slot}"]`, vp);
        await pressButton(`#catSundaySheet button[data-cs-cell="${targets[0]}"]`, vp);
        await commit(vp);
        return "place";
      }
      if (snap.giveUps.length) {
        await pressButton('#catSundayTray [data-cs-action*="give_up"]', vp);
        return "give_up";
      }
      return null;
    }
    if (legal.includes("choose_zone")) {
      await pressButton(`#catSundayTray button[data-cs-zone="${snap.zoneOptions[0]}"]`, vp);
      await commit(vp);
      return "choose_zone";
    }
    if (legal.includes("place") && snap.stage === "naughty") {
      const targets = snap.targets[2] || [];
      if (!targets.length) return null;
      await pressButton(`#catSundaySheet button[data-cs-cell="${targets[0]}"]`, vp);
      await commit(vp);
      return "place-naughty";
    }
    if (legal.includes("next_round")) {
      await pressButton('#catSundayReview [data-cs-action*="next_round"]', vp);
      return "next_round";
    }
    if (legal.includes("confirm_end")) {
      await pressButton('#catSundayReview [data-cs-action*="confirm_end"]', vp);
      return "confirm_end";
    }
    return null;
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'cat_sunday'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists Cat's Sunday with a strategic AI mark", catalog && catalog.zh === "喵星人的星期天" && catalog.ai === true && catalog.min === 2 && catalog.max === 8, JSON.stringify(catalog));

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "cat_sunday" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'cat_sunday' && currentRoomState.status === 'lobby'", 10000, "room");
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 1' })");
    await waitFor("currentRoomState.players.length === 2", 10000, "two players");
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 2' })");
    await waitFor("currentRoomState.players.length === 3", 10000, "three players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor(`!document.getElementById("catSundayTable").classList.contains("hidden") && window.catSundayDebug && window.catSundayDebug.snapshot() && window.catSundayDebug.snapshot().players.length === 3`, 30000, "cat sunday table");
    check("the game panel shows the themed title", await evaluate(`document.querySelector(".game-panel").dataset.gameTheme === "cat_sunday" && document.querySelector(".game-panel-title h2").textContent.includes("喵星人的星期天")`));
    const standardSigns = await evaluate(`(() => {
      const snap = window.catSundayDebug.snapshot();
      const want = { pink: "1·2", green: "3·4", yellow: "5·6", blue: "5·6" };
      const shown = Object.keys(want).every((zone) => {
        const node = document.querySelector("#catSundaySheet .cs-zone.is-" + zone + " .cs-zone-sign");
        return node && node.textContent.trim() === want[zone];
      });
      const variantMark = Array.from(document.querySelectorAll("#catSundayTray .cs-tray-label")).some((node) => node.textContent.trim() === "Signs");
      return { ok: snap.naughtySigns === false && shown && !variantMark, boards: snap.signboards };
    })()`);
    check("the standard game keeps the printed signboards", standardSigns.ok, JSON.stringify(standardSigns.boards));

    check("Hint sits left of Help", await evaluate(`(() => {
      const hint = document.getElementById("catSundayHintBtn").getBoundingClientRect();
      const help = document.getElementById("catSundayHelpBtn").getBoundingClientRect();
      return hint.right <= help.left + 1 && Math.abs(hint.top - help.top) < 4;
    })()`));
    check("the sheet has 52 cells", (await evaluate("document.querySelectorAll('#catSundaySheet .cs-cell').length")) === 52, String(await evaluate("document.querySelectorAll('#catSundaySheet .cs-cell').length")));
    check("four zones are rendered", (await evaluate("document.querySelectorAll('#catSundaySheet .cs-zone').length")) === 4);
    await evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
    await sleep(300);

    // Play until it is my turn to write a public die.
    const advanceToPlace = async (vp, timeout) => {
      const deadline = Date.now() + (timeout || 40000);
      while (Date.now() < deadline) {
        const snap = await snapshot();
        if (snap && snap.stage === "public" && snap.legal.includes("place") && snap.targets.some((list) => list.length > 0)) return snap;
        const played = await playMyDecision(vp);
        if (!played) await sleep(220);
      }
      throw new Error("timeout waiting for my turn to write");
    };
    await advanceToPlace({ mobile: false }, 40000);

    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      await evaluate("window.scrollTo(0, 0)");
      const box = await layout();
      check(vp.name + " · no horizontal overflow", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
      check(vp.name + " · nothing sticks out of the screen", box.outside === 0, box.outside + " boxes outside");
      check(vp.name + " · no label spills out of its box", box.spills.length === 0, box.spills.join(" | "));
      check(vp.name + " · four zones do not overlap", box.zones.length === 4 && !anyOverlap(box.zones), box.zones.length + " zones");
      check(vp.name + " · sheet cells do not overlap", box.cellCount === 52 && !anyOverlap(box.cells), box.cellCount + " cells");
      check(vp.name + " · dice do not overlap", box.dice.length >= 3 && !anyOverlap(box.dice), box.dice.length + " dice");
      check(vp.name + " · sheet fills the width", box.sheet.width >= Math.min(box.innerWidth - 24, 560), Math.round(box.sheet.width) + "px of " + box.innerWidth);
      check(vp.name + " · header buttons share one row", box.header.hint && box.header.reconnect && Math.abs(box.header.hint.top - box.header.help.top) < 4 && Math.abs(box.header.hint.top - box.header.reconnect.top) < 14,
        box.header.hint ? [box.header.hint.top, box.header.help.top, box.header.reconnect.top].map(Math.round).join(" / ") : "missing");
      check(vp.name + " · cells are finger sized", box.cells.every((cell) => cell.width >= 22 && cell.height >= 22), "min " + Math.round(Math.min(...box.cells.map((c) => Math.min(c.width, c.height)))) + "px");
      await shot("layout-" + vp.name);
    }

    const phone = VIEWPORTS[1];
    await setViewport(phone);
    const snap0 = await snapshot();
    const slot0 = snap0.me.publicDone[0] === null && (snap0.targets[0] || []).length ? 0 : 1;
    const target0 = snap0.targets[slot0][0];
    await pressButton(`#catSundayTray button[data-cs-slot="${slot0}"]`, phone);
    await pressButton(`#catSundaySheet button[data-cs-cell="${target0}"]`, phone);
    check("tapping a target cell opens the in-place confirm mask", await evaluate(`(() => {
      const overlay = document.getElementById("catSundayConfirm");
      const sel = window.catSundayDebug.snapshot().selected;
      return !overlay.classList.contains("hidden") && /Write/.test(overlay.textContent) && /Cancel/.test(overlay.textContent) && sel && sel.key === ${JSON.stringify(target0)};
    })()`));
    check("the mask sits on the selected cell", await evaluate(`(() => {
      const cell = document.querySelector('#catSundaySheet button[data-cs-cell="${target0}"]').getBoundingClientRect();
      const mask = document.getElementById("catSundayConfirm").getBoundingClientRect();
      const cx = cell.left + cell.width / 2;
      const cy = cell.top + cell.height / 2;
      return Math.abs(cx - (mask.left + mask.width / 2)) < 4 && Math.abs(cy - (mask.top + mask.height / 2)) < 4 && mask.width >= cell.width - 1 && mask.height >= cell.height - 1;
    })()`));
    await shot("phone-confirm");
    await pressButton("#catSundayConfirm [data-cs-cancel]", phone);
    check("Cancel closes the mask and clears the choice", await evaluate(`document.getElementById("catSundayConfirm").classList.contains("hidden") && window.catSundayDebug.snapshot().selected === null`));
    await pressButton(`#catSundaySheet button[data-cs-cell="${target0}"]`, phone);
    const blank = await rectOf("#catSundaySheet .cs-sheet-head", true);
    await press(blank.x, blank.y, phone);
    await sleep(200);
    check("tapping empty space clears the selection", (await evaluate(`document.getElementById("catSundayConfirm").classList.contains("hidden") && window.catSundayDebug.snapshot().selected === null`)) === true);
    check("no Clear Selection button exists", (await evaluate("!Array.from(document.querySelectorAll('#catSundayPanel button')).some((node) => /clear/i.test(node.textContent))")) === true);
    check("other players' sheets can be switched", await evaluate(`document.querySelectorAll("#catSundaySide .cs-chip").length === 2`));
    const chipNames = await evaluate(`Array.from(document.querySelectorAll("#catSundaySide .cs-chip span:not(.cs-dot)")).map((node) => node.textContent)`);
    await pressButton("#catSundaySide .cs-chip:nth-child(2)", phone);
    check("tapping another player shows their sheet", await evaluate(`document.querySelector("#catSundaySide .cs-focus-head span").textContent === ${JSON.stringify(chipNames[1])} && document.querySelectorAll("#catSundaySide .cs-cell").length === 52`));
    await pressButton("#catSundaySide .cs-chip:nth-child(1)", phone);

    // Header widgets on the phone.
    await pressButton("#catSundayHelpBtn", phone);
    check("Help opens with tabs", await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="cat_sunday"][open]')) && document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]").length >= 7`));
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone);
    check("Help switches to English", await evaluate(`document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("How you win")`));
    await shot("help-en");
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='zh']", phone);
    const helpTabs = await evaluate(`Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]")).map((node) => node.dataset.obgHelpTab)`);
    let helpText = "";
    for (const tabId of helpTabs) {
      await pressButton(`dialog.obg-help-dialog[open] [data-obg-help-tab="${tabId}"]`, phone);
      helpText += " " + await evaluate(`document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent`);
    }
    check("Chinese Help names the four zones", ["叠叠区", "车车区", "罐罐区", "鲤鱼旗", "点心", "调皮骰子"].every((word) => helpText.includes(word)));
    check("Help explains the naughty rule", helpText.includes("Naughty rule"));
    await shot("help-zh");
    await escapeKey();
    check("Escape closes Help", !(await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="cat_sunday"][open]'))`)));

    await setViewport(VIEWPORTS[0]);
    await pressButton("#catSundayHelpBtn", VIEWPORTS[0]);
    const narrowTabs = await evaluate(`Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]")).map((node) => node.dataset.obgHelpTab)`);
    for (const tabId of narrowTabs) {
      await pressButton(`dialog.obg-help-dialog[open] [data-obg-help-tab="${tabId}"]`, VIEWPORTS[0]);
      check("320 · Help tab " + tabId + " has no horizontal overflow", await evaluate(`(() => {
        const body = document.querySelector("dialog.obg-help-dialog[open] .obg-help-body");
        return body.scrollWidth <= body.clientWidth + 1;
      })()`));
    }
    await pressButton('dialog.obg-help-dialog[open] [data-obg-help-tab="flow"]', VIEWPORTS[0]);
    await sleep(500);
    const phoneFigures = await evaluate(`(() => {
      const body = document.querySelector("dialog.obg-help-dialog[open] .obg-help-body");
      const images = Array.from(body.querySelectorAll("figure.cs-help-figure img"));
      const visible = images.filter((img) => img.getBoundingClientRect().width > 0);
      return {
        visible: visible.length,
        loaded: visible.filter((img) => img.complete && img.naturalWidth > 0).length,
        widest: Math.round(Math.max(...visible.map((img) => img.getBoundingClientRect().width))),
        bodyWidth: body.clientWidth,
        desktopShown: images.filter((img) => img.classList.contains("cs-help-desktop") && img.getBoundingClientRect().width > 0).length,
      };
    })()`);
    check("320 · Help shows the phone figures and hides the desktop one", phoneFigures.visible === 4 && phoneFigures.loaded === 4 && phoneFigures.desktopShown === 0 && phoneFigures.widest <= phoneFigures.bodyWidth + 1, JSON.stringify(phoneFigures));
    await shot("help-320");
    await escapeKey();
    await setViewport(phone);

    await pressButton("#catSundayExplainBtn", phone);
    check("Explain marks the table", await evaluate(`document.body.classList.contains("obg-explaining") && document.querySelector("#catSundaySheet .cs-zone").classList.contains("obg-has-explanation")`));
    const beforeExplain = await snapshot();
    const zoneRect = await rectOf("#catSundaySheet .cs-zone.is-pink", true);
    await press(zoneRect.x, zoneRect.y, phone);
    await sleep(250);
    check("Explain describes a zone instead of writing", await evaluate(`Boolean(document.querySelector("dialog.obg-explain-dialog[open]")) && !document.body.classList.contains("obg-explaining") && document.querySelector("dialog.obg-explain-dialog[open] .obg-explain-text").textContent.length > 20`));
    check("Explain did not change the game", (await snapshot()).step === beforeExplain.step);
    await shot("explain");
    await escapeKey();

    await pressButton("#catSundayHintBtn", phone);
    check("Hint opens with ranked advice", await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open]")) && document.querySelectorAll("dialog.obg-hint-dialog[open] ol li").length >= 1`));
    await pressButton("dialog.obg-hint-dialog[open] [data-obg-help-lang='en']", phone);
    const hintEn = await evaluate(`document.querySelector("dialog.obg-hint-dialog[open] .obg-help-body").textContent`);
    check("Hint has an English version", hintEn.length > 10 && /[a-z]/i.test(hintEn), hintEn.slice(0, 60));
    await pressButton("dialog.obg-hint-dialog[open] [data-obg-help-lang='zh']", phone);
    const hintZh = await evaluate(`document.querySelector("dialog.obg-hint-dialog[open] .obg-help-body").textContent`);
    check("Hint has a Chinese version", hintZh.length > 6 && hintZh !== hintEn, hintZh.slice(0, 40));
    await shot("hint");
    await escapeKey();
    check("Escape closes Hint", !(await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open]"))`)));

    const tipTarget = await rectOf("#catSundaySheet .cs-zone-sign", true);
    await press(tipTarget.x, tipTarget.y, phone);
    await sleep(200);
    const tip = await evaluate(`(() => {
      const node = document.getElementById("catSundayTip");
      return node.classList.contains("hidden") ? null : node.textContent;
    })()`);
    check("tapping a passive icon shows a floating tip", Boolean(tip) && tip.length > 8, tip || "no tip");
    check("a tip does not select or play anything", (await snapshot()).selected === null);
    await sleep(3300);
    check("the tip disappears after three seconds", await evaluate(`document.getElementById("catSundayTip").classList.contains("hidden")`));

    // Numbered figures embedded in the Help flow section.
    await setViewport(VIEWPORTS[3]);
    await evaluate("window.scrollTo(0, 0)");
    await shot("desktop-table");
    await pressButton("#catSundayHelpBtn", VIEWPORTS[3]);
    await pressButton('dialog.obg-help-dialog[open] [data-obg-help-tab="flow"]', VIEWPORTS[3]);
    await sleep(500);
    const desktopFigures = await evaluate(`(() => {
      const body = document.querySelector("dialog.obg-help-dialog[open] .obg-help-body");
      const figures = Array.from(body.querySelectorAll("figure.cs-help-figure"));
      const images = Array.from(body.querySelectorAll("figure.cs-help-figure img"));
      const visible = images.filter((img) => img.getBoundingClientRect().width > 0);
      return {
        figures: figures.length,
        legends: figures.map((figure) => figure.querySelectorAll("ol.cs-help-legend li").length),
        visible: visible.length,
        loaded: visible.filter((img) => img.complete && img.naturalWidth > 0).length,
        widest: Math.round(Math.max(...visible.map((img) => img.getBoundingClientRect().right)) - body.getBoundingClientRect().left),
        bodyWidth: body.clientWidth,
        mobileShown: images.filter((img) => img.classList.contains("cs-help-mobile") && img.getBoundingClientRect().width > 0).length,
      };
    })()`);
    check("desktop Help flow embeds the numbered figures", desktopFigures.figures === 3 && desktopFigures.legends.every((count) => count >= 3) && desktopFigures.visible >= 3 && desktopFigures.loaded === desktopFigures.visible && desktopFigures.mobileShown === 0, JSON.stringify(desktopFigures));
    check("desktop Help figures fit the dialog", desktopFigures.widest <= desktopFigures.bodyWidth + 1, desktopFigures.widest + " <= " + desktopFigures.bodyWidth);
    await shot("help-flow-desktop");
    await escapeKey();

    // Play the whole game through the interface.
    await setViewport(phone);
    let roundReviewSeen = false;
    let holderRollSeen = false;
    let otherRollSeen = false;
    let roundPaused = false;
    let guard = 0;
    const started = Date.now();
    while (guard < 5000 && Date.now() - started < 420000) {
      guard += 1;
      const snap = await snapshot();
      if (!snap) { await sleep(200); continue; }
      if (snap.stage === "roll") {
        if (snap.holder === snap.you) {
          if (!holderRollSeen) {
            holderRollSeen = true;
            check("the dice holder sees the three rolled dice", snap.rolled && snap.rolled.length === 3, JSON.stringify(snap.rolled));
            check("only the dice holder sees the roll", await evaluate(`document.querySelectorAll('#catSundayTray button[data-cs-die]').length === 3`));
          }
        } else if (!otherRollSeen) {
          otherRollSeen = true;
          check("other players do not see the roll", snap.rolled === null && await evaluate(`document.querySelectorAll('#catSundayTray button[data-cs-die]').length === 0 && document.querySelectorAll('#catSundayTray .cs-die.is-hidden').length >= 3`));
        }
      }
      if (snap.stage === "round_review" && !roundReviewSeen) {
        roundReviewSeen = true;
        check("the round pauses on a summary panel", await evaluate(`!document.getElementById("catSundayReview").classList.contains("hidden") && document.querySelector("#catSundayReview h3").textContent.includes("Round") && document.querySelectorAll("#catSundayReview .cs-log-player").length === 3`));
        check("Next Round is offered and enabled", await evaluate(`(() => { const b = document.querySelector('#catSundayReview [data-cs-action*="next_round"]'); return Boolean(b) && !b.disabled; })()`));
        await shot("round-review");
        await sleep(1200);
        const still = await snapshot();
        check("the game waits for my confirmation", still.stage === "round_review" && still.round === snap.round);
        roundPaused = true;
      }
      if (snap.stage === "final_review" || snap.gameOver) break;
      const played = await playMyDecision(phone);
      if (!played) await sleep(200);
    }
    let snap = await snapshot();
    check("the game reaches the final review", snap.stage === "final_review" || snap.gameOver, snap.stage + " round " + snap.round);
    check("a round summary was shown along the way", roundReviewSeen && roundPaused);
    check("final scoring lists every item for every player", await evaluate(`document.querySelectorAll("#catSundayReview .cs-final-card").length === 3 && Array.from(document.querySelectorAll("#catSundayReview .cs-final-card")).every((card) => card.querySelectorAll("tbody tr").length === 16)`),
      String(await evaluate(`document.querySelectorAll("#catSundayReview .cs-final-card").length`)));
    check("final scoring shows zone subtotals and a total", await evaluate(`document.querySelectorAll("#catSundayReview .cs-final-card .cs-final-zones span").length === 12 && document.querySelectorAll("#catSundayReview .cs-final-total").length === 3`));
    check("the end reason is explained", await evaluate(`/could not write a public/.test(document.getElementById("catSundayReview").textContent)`));
    await shot("final-review");
    if (snap.stage === "final_review") {
      check("Play Again is hidden until everyone confirms", (await evaluate(`document.querySelectorAll("#catSundayReview [data-cs-play-again]").length`)) === 0);
      await pressButton('#catSundayReview [data-cs-action*="confirm_end"]', phone);
      await waitFor("window.catSundayDebug.snapshot() && window.catSundayDebug.snapshot().gameOver === true", 20000, "game over");
    }
    snap = await snapshot();
    check("the winner is named", await evaluate(`document.querySelector("#catSundayReview h3").textContent.length > 3`));
    check("Play Again appears after every player confirms", await evaluate(`document.querySelectorAll("#catSundayReview [data-cs-play-again]").length === 1`));
    await shot("game-over");
    await pressButton("#catSundayReview [data-cs-play-again]", phone);
    await waitFor("window.catSundayDebug.snapshot() && window.catSundayDebug.snapshot().gameOver === false && window.catSundayDebug.snapshot().round === 1", 30000, "new game");
    snap = await snapshot();
    check("Play Again starts a fresh game", snap.round === 1 && snap.stage === "roll" && snap.players.every((player) => player.score === 0), snap.stage + " round " + snap.round);
    check("bots keep their rolls hidden from me", snap.holder !== snap.you ? snap.rolled === null : Array.isArray(snap.rolled));

    const desktop = VIEWPORTS[3];
    await setViewport(desktop);
    await evaluate("window.scrollTo(0, 0)");
    const deskBox = await layout();
    check("1440 · no horizontal overflow after a full game", deskBox.scrollWidth <= deskBox.innerWidth, deskBox.scrollWidth + " <= " + deskBox.innerWidth);
    check("1440 · nothing sticks out after a full game", deskBox.outside === 0, deskBox.outside + " boxes outside");
    check("1440 · sheet and other sheets sit side by side", deskBox.sheet && deskBox.side && deskBox.sheet.right <= deskBox.side.left + 1 && Math.abs(deskBox.sheet.top - deskBox.side.top) < 40,
      deskBox.sheet && deskBox.side ? Math.round(deskBox.sheet.right) + " <= " + Math.round(deskBox.side.left) : "missing");
    await shot("desktop-final");

    // Naughty rule: Room Control toggle, start payload and re-rolled signboards.
    await setViewport(VIEWPORTS[1]);
    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "cat_sunday" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'cat_sunday' && currentRoomState.status === 'lobby'", 10000, "naughty rule room");
    // A finished game leaves Room Control collapsed (mobile drawer / desktop popover), so open it before measuring.
    const openRoomControls = async () => {
      await evaluate(`(() => {
        const panel = document.getElementById("roomControlsPanel");
        const toggle = document.getElementById("roomControlsToggleBtn");
        if (panel && panel.classList.contains("collapsed") && toggle) toggle.click();
      })()`);
      await waitFor(`(() => {
        const box = document.getElementById("catSundayConfigBox");
        return box && !box.classList.contains("hidden") && box.getClientRects().length > 0 && !!document.getElementById("catSundayNaughtySigns");
      })()`, 10000, "config box");
    };
    await openRoomControls();
    check("Room Control shows the naughty rule toggle in the lobby", await evaluate(`(() => {
      const box = document.getElementById("catSundayConfigBox");
      return box.getClientRects().length > 0 && !box.classList.contains("hidden") && /Naughty rule/.test(box.textContent);
    })()`));
    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      await openRoomControls();
      const card = await evaluate(`(() => {
        const node = document.getElementById("catSundayConfigBox");
        if (!node || node.getClientRects().length === 0) return null;
        const r = node.getBoundingClientRect();
        const label = node.querySelector("label");
        const lr = label ? label.getBoundingClientRect() : null;
        return {
          left: Math.round(r.left), right: Math.round(r.right), innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          labelFits: !lr || (lr.left >= r.left - 1 && lr.right <= r.right + 1 && lr.right <= window.innerWidth + 1),
        };
      })()`);
      check(vp.name + " · the naughty rule card fits the Room Control width", card && card.right <= card.innerWidth + 1 && card.left >= -1 && card.scrollWidth <= card.innerWidth && card.labelFits, JSON.stringify(card));
    }
    await shot("room-naughty-rule");
    await setViewport(VIEWPORTS[1]);
    await openRoomControls();
    await evaluate(`(() => { const box = document.getElementById("catSundayNaughtySigns"); if (!box.checked) box.click(); })()`);
    const configPayload = await evaluate(`typeof getCatSundayConfig === "function" ? getCatSundayConfig() : null`);
    check("the toggle feeds the start payload", configPayload && configPayload.naughty_signs === true, JSON.stringify(configPayload));
    await evaluate(`void socket.emit("room:add_bot", { name: "Bot 1" })`);
    await waitFor("currentRoomState.players.length === 2", 10000, "naughty rule two players");
    await evaluate(`void socket.emit("room:start", { room_id: currentRoomState.room_id, config: getCatSundayConfig() })`);
    await waitFor(`!document.getElementById("catSundayTable").classList.contains("hidden") && window.catSundayDebug && window.catSundayDebug.snapshot() && window.catSundayDebug.snapshot().players.length === 2`, 30000, "naughty rule table");
    const variant = await snapshot();
    const flat = variant.signboards.reduce((all, board) => all.concat(board.numbers), []);
    const counts = [1, 2, 3, 4, 5, 6].map((die) => flat.filter((number) => number === die).length);
    check("the naughty rule re-rolls the signboards", variant.naughtySigns === true && variant.signboards.length === 4 && flat.length === 8, JSON.stringify(variant.signboards));
    check("every re-rolled signboard stays playable", variant.signboards.every((board) => board.numbers.length === 2 && board.numbers[0] !== board.numbers[1]) && counts.every((count) => count >= 1 && count <= 2), JSON.stringify(counts));
    check("the sheet shows the re-rolled signboards", await evaluate(`(() => {
      const boards = window.catSundayDebug.snapshot().signboards;
      return boards.every((board) => {
        const node = document.querySelector("#catSundaySheet .cs-zone.is-" + board.zone + " .cs-zone-sign");
        return node && node.textContent.trim() === board.numbers.join("·");
      });
    })()`), JSON.stringify(variant.signboards));
    check("the tray marks the variant", await evaluate(`Array.from(document.querySelectorAll("#catSundayTray .cs-tray-label")).some((node) => node.textContent.trim() === "Signs")`));
    check("Room Control reports the chosen variant", await evaluate(`currentRoomState.game_config && currentRoomState.game_config.naughty_signs === true`));
    check("the configuration card hides once the game starts", await evaluate(`document.getElementById("catSundayConfigBox").classList.contains("hidden")`));
    await shot("naughty-rule-table");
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
