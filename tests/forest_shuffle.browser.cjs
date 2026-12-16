"use strict";
// Browser acceptance for Forest Shuffle (森森不息).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright. Fixtures are real
// get_public_view payloads produced by tests/forest_shuffle_fixtures.py.
//
//   ROOM_TEST_URL=http://127.0.0.1:8766 node tests/forest_shuffle.browser.cjs
//
// Screenshots are written to tmp/forest-shuffle/.
const { spawn, execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "forest-shuffle");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false }
];
const EVENTS = [
  { type: "forest_shuffle:play_tree", payload: { player_id: "player-1", species: "beech" } },
  { type: "forest_shuffle:play_card", payload: { player_id: "player-0", species: "european_hare", tree_id: "tree-1", side: "left" } },
  { type: "forest_shuffle:winter", payload: { count: 1 } }
];

function measurePage() {
  const panel = document.getElementById("forestShufflePanel");
  const problems = [];
  const describe = (node) => node.tagName.toLowerCase() + (node.id ? "#" + node.id : "") +
    (typeof node.className === "string" && node.className.trim() ? "." + node.className.trim().split(/\s+/).join(".") : "");
  const panelRect = panel.getBoundingClientRect();
  if (panelRect.right > window.innerWidth + 1 || panelRect.left < -1) {
    problems.push("panel outside viewport " + Math.round(panelRect.left) + ".." + Math.round(panelRect.right));
  }
  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    problems.push("page scrolls horizontally " + document.documentElement.scrollWidth + ">" + window.innerWidth);
  }
  const skip = "#forestShuffleResults, .fs-tooltip";
  const visible = (node) => {
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = node.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  };
  const nodes = Array.from(panel.querySelectorAll("*"));
  nodes.forEach((node) => {
    if (!visible(node) || node.closest(skip)) return;
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    if (rect.right > panelRect.right + 1 || rect.left < panelRect.left - 1) problems.push("outside panel: " + describe(node));
    if (node.scrollWidth > node.clientWidth + 1 && style.overflowX !== "auto" && style.overflowX !== "scroll") {
      problems.push("clipped: " + describe(node) + " " + node.scrollWidth + ">" + node.clientWidth);
    }
    const parent = node.parentElement;
    if (parent && parent !== panel && visible(parent)) {
      const parentStyle = getComputedStyle(parent);
      const parentRect = parent.getBoundingClientRect();
      const positioned = style.position === "absolute" || style.position === "fixed";
      const clips = /(hidden|clip|auto|scroll)/.test(parentStyle.overflowX + " " + parentStyle.overflowY);
      if (!positioned && clips && (rect.right > parentRect.right + 1 || rect.left < parentRect.left - 1)) {
        problems.push("clipped by parent: " + describe(node) + " in " + describe(parent));
      }
    }
  });
  const overlaps = (left, right) => {
    const x = Math.min(left.right, right.right) - Math.max(left.left, right.left);
    const y = Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top);
    return x > 1 && y > 1;
  };
  nodes.forEach((parent) => {
    if (!visible(parent) || parent.closest(skip)) return;
    const children = Array.from(parent.children).filter((child) => {
      if (!visible(child)) return false;
      const style = getComputedStyle(child);
      return style.position !== "absolute" && style.position !== "fixed" && style.display !== "inline";
    });
    for (let first = 0; first < children.length; first += 1) {
      for (let second = first + 1; second < children.length; second += 1) {
        if (overlaps(children[first].getBoundingClientRect(), children[second].getBoundingClientRect())) {
          problems.push("overlap: " + describe(children[first]) + " / " + describe(children[second]));
        }
      }
    }
  });
  return problems;
}

function dialogMeasurePage() {
  const dialog = document.querySelector("dialog[open]");
  if (!dialog) return ["no dialog open"];
  const problems = [];
  const rect = dialog.getBoundingClientRect();
  if (rect.right > window.innerWidth + 1 || rect.left < -1) problems.push("dialog outside viewport");
  Array.from(dialog.querySelectorAll("*")).forEach((node) => {
    const style = getComputedStyle(node);
    if (style.display === "none") return;
    if (node.closest(".room-controls-layer")) return;
    if (node.scrollWidth > node.clientWidth + 1 && style.overflowX !== "auto" && style.overflowX !== "scroll") {
      problems.push("clipped in dialog: " + node.tagName.toLowerCase() + "." + node.className);
    }
  });
  return problems;
}

function headerCheckPage() {
  // The shared app docks a game's Explain button into Room Control, so only
  // Hint and Help must stay together in the game header.
  const ids = ["forestShuffleHintBtn", "forestShuffleHelpBtn", "forestShuffleExplainBtn"];
  const nodes = ids.map((id) => document.getElementById(id));
  if (nodes.some((node) => !node)) return { ok: false, detail: "missing header button" };
  const rects = nodes.map((node) => node.getBoundingClientRect());
  const sameRow = Math.abs(rects[0].top - rects[1].top) < 3;
  const ordered = rects[0].left < rects[1].left;
  const inside = rects.every((rect) => rect.left >= -1 && rect.right <= window.innerWidth + 1 && rect.width >= 24 && rect.height >= 24);
  return {
    ok: sameRow && ordered && inside,
    detail: JSON.stringify(rects.map((rect) => [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width)]))
  };
}

function installStubsPage() {
  window.ensureRoomConnection = function () { return true; };
  window.__fsCalls = [];
  const original = socket.emit.bind(socket);
  socket.emit = function (name, payload) {
    window.__fsCalls.push({ name: name, payload: payload });
    try { return original(name, payload); } catch (error) { return undefined; }
  };
  return true;
}

function clickPage(selector, index) {
  const node = document.querySelectorAll(selector)[index || 0];
  if (!node) return false;
  node.click();
  return true;
}

function snapshotPage() {
  const tray = document.getElementById("forestShuffleTray");
  const drawBtn = document.querySelector("#forestShuffleClearingActions button");
  const primary = document.querySelector("#forestShuffleTray .fs-primary");
  const shown = (id) => getComputedStyle(document.getElementById(id)).display !== "none";
  return {
    masks: document.querySelectorAll("#forestShufflePanel .fs-mask").length,
    trayVisible: !!tray && !tray.hidden,
    trayText: tray ? tray.textContent : "",
    playDisabled: !(primary && !primary.disabled),
    handCards: document.querySelectorAll("#forestShuffleHand .fs-card").length,
    handCardBottom: (() => {
      const card = document.querySelector("#forestShuffleHand .fs-card");
      return card ? Math.round(card.getBoundingClientRect().bottom) : null;
    })(),
    handRows: new Set(Array.from(document.querySelectorAll("#forestShuffleHand .fs-card"))
      .map((card) => Math.round(card.getBoundingClientRect().top))).size,
    viewportHeight: window.innerHeight,
    dimCards: document.querySelectorAll("#forestShuffleHand .fs-card.is-dim").length,
    clearingCards: document.querySelectorAll("#forestShuffleClearing .fs-card").length,
    drawDisabled: drawBtn ? drawBtn.disabled : null,
    forestVisible: shown("forestShuffleForestZone"),
    clearingVisible: shown("forestShuffleClearingZone"),
    tabsVisible: shown("forestShuffleTabs"),
    resultsOpen: !!document.getElementById("forestShuffleResults").open,
    calls: (window.__fsCalls || []).map((call) => call.payload && call.payload.action).filter(Boolean)
  };
}

function explainProbePage() {
  const face = document.querySelector("#forestShuffleHand .fs-face");
  const rect = face.getBoundingClientRect();
  const init = {
    bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
    pointerId: 1, isPrimary: true, button: 0, pointerType: "mouse"
  };
  face.dispatchEvent(new PointerEvent("pointerdown", init));
  face.dispatchEvent(new PointerEvent("pointerup", init));
  face.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: init.clientX, clientY: init.clientY }));
  const dialog = document.querySelector("dialog.obg-explain-dialog[open]");
  return { open: !!dialog, text: dialog ? dialog.textContent : "" };
}

// Explain mode must describe every hand card, not just the first one.
function handExplainPage(lang) {
  const button = document.getElementById("forestShuffleExplainBtn");
  if (typeof window.obgHelpSetLang === "function") window.obgHelpSetLang(lang);
  const total = document.querySelectorAll("#forestShuffleHand .fs-card").length;
  const failures = [];
  let ok = 0;
  const closeDialog = () => {
    const open = document.querySelector("dialog.obg-explain-dialog[open]");
    if (open) open.close();
  };
  const tap = (node) => {
    const rect = node.getBoundingClientRect();
    const init = {
      bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
      pointerId: 1, isPrimary: true, button: 0, pointerType: "mouse"
    };
    node.dispatchEvent(new PointerEvent("pointerdown", init));
    node.dispatchEvent(new PointerEvent("pointerup", init));
    // A real tap ends with a click; the explain widget swallows exactly that one.
    node.dispatchEvent(new MouseEvent("click", {
      bubbles: true, cancelable: true, clientX: init.clientX, clientY: init.clientY, button: 0
    }));
  };
  for (let index = 0; index < total; index += 1) {
    closeDialog();
    // Re-query: an earlier tap can re-render the hand and replace the nodes.
    const card = document.querySelectorAll("#forestShuffleHand .fs-card")[index];
    if (!card) break;
    card.scrollIntoView({ block: "center" });
    if (button.getAttribute("aria-pressed") !== "true") button.click();
    if (button.getAttribute("aria-pressed") !== "true") button.click();
    tap(card);
    const open = document.querySelector("dialog.obg-explain-dialog[open]");
    const text = open ? open.textContent : "";
    const names = Array.from(card.querySelectorAll(".fs-face .fs-name")).map((node) => node.textContent.trim());
    const missing = names.filter((name) => name && !text.includes(name));
    const hasCost = /cost \d|费用 \d/.test(text);
    if (open && text.length > 40 && hasCost && !missing.length) ok += 1;
    else failures.push({ card: card.getAttribute("data-fs-card"), missing: missing, text: text.slice(0, 90) });
  }
  closeDialog();
  return { ok: ok, total: total, failures: failures };
}

function hoverTipPage(selector) {
  const node = document.querySelector(selector);
  if (!node) return { shown: false, text: "" };
  node.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse", pointerId: 1 }));
  const tip = document.getElementById("forestShuffleTooltip");
  return { shown: !!tip && !tip.hidden, text: tip ? tip.textContent : "" };
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail: detail || "" });
  if (!ok) console.log("FAIL " + name + (detail ? " -> " + detail : ""));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "fs-chrome-"));
  const port = 9400 + Math.floor(Math.random() * 400);
  const child = spawn(CHROME, [
    "--headless=new",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + profile,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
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
    const socket = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    socket.addEventListener("open", () => resolve({
      send(method, params) {
        const id = nextId += 1;
        socket.send(JSON.stringify({ id, method, params: params || {} }));
        return new Promise((res, rej) => pending.set(id, { res, rej }));
      },
      close() { socket.close(); }
    }));
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !pending.has(message.id)) return;
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.rej(new Error(message.error.message));
      else entry.res(message.result);
    });
    socket.addEventListener("error", reject);
  });
}

async function evaluate(client, expression, awaitPromise) {
  const result = await client.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: !!awaitPromise });
  if (result.exceptionDetails) {
    throw new Error((result.exceptionDetails.exception && result.exceptionDetails.exception.description) || result.exceptionDetails.text);
  }
  return result.result.value;
}

async function waitFor(client, expression) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (await evaluate(client, expression)) return;
    await sleep(200);
  }
  throw new Error("timed out waiting for " + expression);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const fixtures = JSON.parse(execFileSync("python3", [path.join(__dirname, "forest_shuffle_fixtures.py")], {
    cwd: path.join(__dirname, ".."), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]
  }));
  const chrome = await launchChrome();
  const client = await connect(chrome.wsUrl);
  const page = (fn, ...args) => evaluate(client, "(" + fn.toString() + ")(" + args.map((arg) => JSON.stringify(arg)).join(", ") + ")");
  const click = (selector, index) => page(clickPage, selector, index || 0);
  const snapshot = () => page(snapshotPage);
  const measure = () => page(measurePage);
  const dialogMeasure = () => page(dialogMeasurePage);
  const renderFixture = (view) => evaluate(client,
    "setGamePanelVisibility('forest_shuffle'); window.renderForestShuffleGameState(" +
    JSON.stringify({ game_type: "forest_shuffle", room_id: "fs-acceptance", view, events: EVENTS }) + ");");
  const setViewport = (viewport) => client.send("Emulation.setDeviceMetricsOverride", {
    width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.mobile
  });
  const screenshot = async (name) => {
    const shot = await client.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(shot.data, "base64"));
  };
  const escape = async () => {
    await client.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await client.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  };

  try {
    await client.send("Page.enable");
    await client.send("Runtime.enable");
    await client.send("Page.navigate", { url: BASE });
    await waitFor(client, "typeof ensureGameAssets === 'function' && typeof setGamePanelVisibility === 'function'");
    await evaluate(client, "ensureGameAssets('forest_shuffle')", true);
    await evaluate(client, "window.showForestShuffleHeaderActions(true)");
    await page(installStubsPage);

    for (const viewport of VIEWPORTS) {
      await setViewport(viewport);
      for (const [name, view] of Object.entries(fixtures)) {
        await renderFixture(view);
        const problems = await measure();
        check("layout " + name + " @" + viewport.name, problems.length === 0, problems.slice(0, 6).join(" | "));
        const hand = await snapshot();
        const me = (view.players || []).find((player) => player.player_id === view.you);
        const expected = me && me.hand ? me.hand.length : 0;
        check("hand renders every card once " + name + " @" + viewport.name,
          hand.handCards === expected, hand.handCards + "!=" + expected);
        if (!viewport.mobile && expected > 0) {
          check("hand stays in the first screen " + name + " @" + viewport.name,
            hand.handCardBottom !== null && hand.handCardBottom <= hand.viewportHeight,
            "bottom=" + hand.handCardBottom + " vh=" + hand.viewportHeight);
        }
        if (!viewport.mobile && expected > 0 && expected <= 6) {
          check("hand fits one row " + name + " @" + viewport.name, hand.handRows === 1, "rows=" + hand.handRows);
        }
        await screenshot(name + "-" + viewport.name);
      }

      await renderFixture(fixtures.turn_en);
      const header = await page(headerCheckPage);
      check("header buttons on one line, Hint first @" + viewport.name, header.ok, header.detail);

      await click("#forestShuffleHelpBtn");
      const helpProblems = await dialogMeasure();
      const helpTabs = await evaluate(client, "document.querySelectorAll('dialog[open] [role=tab]').length");
      check("help dialog @" + viewport.name, helpProblems.length === 0 && helpTabs >= 3,
        helpProblems.join(" | ") + " tabs=" + helpTabs);
      await evaluate(client, "document.querySelector('dialog[open]').close()");

      await click("#forestShuffleHintBtn");
      const hintProblems = await dialogMeasure();
      const hintItems = await evaluate(client, "document.querySelectorAll('dialog.obg-hint-dialog[open] .fs-hint-list li').length");
      check("hint dialog @" + viewport.name, hintProblems.length === 0 && hintItems >= 1,
        hintProblems.join(" | ") + " items=" + hintItems);
      await evaluate(client, "document.querySelector('dialog[open]').close()");
    }

    // Desktop keeps both board zones visible without tabs.
    await setViewport({ name: "1024", width: 1024, height: 768, mobile: false });
    await renderFixture(fixtures.turn_en);
    let snap = await snapshot();
    check("desktop shows forest and clearing without tabs",
      snap.forestVisible && snap.clearingVisible && !snap.tabsVisible,
      JSON.stringify([snap.forestVisible, snap.clearingVisible, snap.tabsVisible]));

    const hover = await page(hoverTipPage, "#forestShuffleStatus [data-fs-tip='winter']");
    check("hover shows an icon tooltip", hover.shown && /winter|冬季/i.test(hover.text), hover.text);

    // Phone interaction: in-place play with payment.
    await setViewport({ name: "390", width: 390, height: 844, mobile: true });
    await renderFixture(fixtures.turn_en);
    await click("#forestShuffleHand .fs-card[data-fs-kind='tree']");
    snap = await snapshot();
    check("selecting a hand card opens its tray in place", snap.trayVisible && snap.masks === 1,
      JSON.stringify([snap.trayVisible, snap.masks]));
    await click("#forestShuffleHand .fs-card[data-fs-kind='split']");
    snap = await snapshot();
    check("tapping another card adds it as payment", snap.masks === 2 && !snap.playDisabled,
      JSON.stringify([snap.masks, snap.playDisabled, snap.trayText]));
    await click("#forestShuffleTray .fs-primary");
    snap = await snapshot();
    const playCall = snap.calls.find((action) => action.type === "play_card");
    check("play sends play_card with the payment card",
      !!playCall && Array.isArray(playCall.pay_card_ids) && playCall.pay_card_ids.length === 1,
      JSON.stringify(snap.calls));
    check("playing clears the selection", snap.masks === 0 && !snap.trayVisible,
      JSON.stringify([snap.masks, snap.trayVisible]));

    await click("#forestShuffleHand .fs-card[data-fs-kind='tree']");
    await click("#forestShuffleStatus .fs-prompt");
    snap = await snapshot();
    check("clicking empty space clears the selection", snap.masks === 0 && !snap.trayVisible,
      JSON.stringify([snap.masks, snap.trayVisible]));

    await click("#forestShuffleHand .fs-card[data-fs-kind='tree']");
    await escape();
    snap = await snapshot();
    check("escape clears the selection", snap.masks === 0 && !snap.trayVisible,
      JSON.stringify([snap.masks, snap.trayVisible]));

    // Phone tabs and the draw action.
    await click("#forestShuffleTabClearing");
    snap = await snapshot();
    check("clearing tab hides the forest zone", snap.clearingVisible && !snap.forestVisible,
      JSON.stringify([snap.clearingVisible, snap.forestVisible]));
    await click("#forestShuffleClearing .fs-card");
    snap = await snapshot();
    check("taking a clearing card marks it and keeps Draw disabled", snap.masks === 1 && snap.drawDisabled === true,
      JSON.stringify([snap.masks, snap.drawDisabled]));
    await click("#forestShuffleClearing .fs-deck");
    snap = await snapshot();
    check("adding a deck draw enables Draw", snap.masks === 2 && snap.drawDisabled === false,
      JSON.stringify([snap.masks, snap.drawDisabled]));
    await click("#forestShuffleClearingActions button");
    snap = await snapshot();
    const drawCall = snap.calls.find((action) => action.type === "draw_cards");
    check("draw sends one clearing source and one deck source",
      !!drawCall && drawCall.sources.length === 2 &&
      drawCall.sources.some((source) => source.zone === "deck") &&
      drawCall.sources.some((source) => source.zone === "clearing"),
      JSON.stringify(snap.calls));

    // Free play and Raccoon pending effects.
    await renderFixture(fixtures.free_play);
    snap = await snapshot();
    check("free play dims cards that do not match", snap.dimCards >= 1 && snap.handCards > snap.dimCards,
      JSON.stringify([snap.dimCards, snap.handCards]));
    await click("#forestShuffleHand .fs-card:not(.is-dim)");
    snap = await snapshot();
    check("free play opens a tray without payment", snap.trayVisible && !/paid|已付/.test(snap.trayText),
      snap.trayText);
    await click("#forestShuffleHandActions button");
    snap = await snapshot();
    check("finish sends finish_pending", snap.calls.some((action) => action.type === "finish_pending"),
      JSON.stringify(snap.calls));

    await renderFixture(fixtures.raccoon);
    await click("#forestShuffleHand .fs-card");
    snap = await snapshot();
    check("raccoon marks a hand card for the cave", snap.masks === 1, JSON.stringify([snap.masks]));
    await click("#forestShuffleHandActions button");
    snap = await snapshot();
    const raccoonCall = snap.calls.find((action) => action.type === "resolve_raccoon");
    check("confirm cave sends resolve_raccoon with the marked card",
      !!raccoonCall && raccoonCall.card_ids.length === 1, JSON.stringify(snap.calls));

    // Explain mode.
    await renderFixture(fixtures.turn_en);
    await click("#forestShuffleExplainBtn");
    const pressed = await evaluate(client, "document.getElementById('forestShuffleExplainBtn').getAttribute('aria-pressed')");
    const explained = await page(explainProbePage);
    check("explain mode describes the tapped card", pressed === "true" && explained.open && explained.text.length > 30,
      pressed + " " + explained.text.slice(0, 80));
    await evaluate(client, "document.querySelector('dialog[open]').close()");

    await renderFixture(fixtures.hand_full);
    const explainEn = await page(handExplainPage, "en");
    check("explain describes every hand card (en)",
      explainEn.total >= 10 && explainEn.ok === explainEn.total,
      explainEn.ok + "/" + explainEn.total + " " + JSON.stringify(explainEn.failures).slice(0, 240));
    await renderFixture(fixtures.turn_zh);
    const explainZh = await page(handExplainPage, "zh");
    check("explain describes every hand card (zh)",
      explainZh.total >= 6 && explainZh.ok === explainZh.total,
      explainZh.ok + "/" + explainZh.total + " " + JSON.stringify(explainZh.failures).slice(0, 240));
    await renderFixture(fixtures.turn_en);

    // Tap tooltip on a non-interactive chip.
    await click("#forestShufflePlayers .fs-slot .fs-chip[data-fs-tip]");
    let tip = await evaluate(client, "document.getElementById('forestShuffleTooltip').hidden");
    check("tapping a placed card shows a floating tip", tip === false, String(tip));
    await sleep(3300);
    tip = await evaluate(client, "document.getElementById('forestShuffleTooltip').hidden");
    check("the floating tip disappears after three seconds", tip === true, String(tip));

    // Results dialog and confirmation flow.
    await renderFixture(fixtures.over);
    snap = await snapshot();
    check("results dialog opens at game over", snap.resultsOpen, JSON.stringify([snap.resultsOpen]));
    const resultProblems = await dialogMeasure();
    check("results dialog layout @390", resultProblems.length === 0, resultProblems.join(" | "));
    const hasConfirm = await evaluate(client, "!!document.getElementById('forestShuffleConfirmEndBtn')");
    const hasAgain = await evaluate(client, "!!document.getElementById('forestShufflePlayAgainBtn')");
    check("confirm is offered and Play Again is hidden until everyone confirms", hasConfirm && !hasAgain,
      JSON.stringify([hasConfirm, hasAgain]));
    await click("#forestShuffleConfirmEndBtn");
    snap = await snapshot();
    check("confirm sends confirm_end", snap.calls.some((action) => action.type === "confirm_end"), JSON.stringify(snap.calls));
    await escape();
    await sleep(150);
    snap = await snapshot();
    check("escape closes the results dialog", !snap.resultsOpen, JSON.stringify([snap.resultsOpen]));
    await click("#forestShuffleStatus button");
    snap = await snapshot();
    check("the status button reopens the results dialog", snap.resultsOpen, JSON.stringify([snap.resultsOpen]));
    await evaluate(client, "document.getElementById('forestShuffleResults').close()");

    await renderFixture(fixtures.over_ready);
    const againReady = await evaluate(client, "!!document.getElementById('forestShufflePlayAgainBtn')");
    check("Play Again appears once every human confirmed", againReady, String(againReady));
    await click("#forestShufflePlayAgainBtn");
    snap = await snapshot();
    check("Play Again sends play_again", snap.calls.some((action) => action.type === "play_again"), JSON.stringify(snap.calls));

    // A partial view (as used by shared room/turn helpers) must not break rendering.
    const minimal = await evaluate(client,
      "(() => { try { window.renderForestShuffleGameState(" +
      JSON.stringify({ game_type: "forest_shuffle", room_id: "fs-minimal", view: { you: "self", current_turn: "self" }, events: [] }) +
      "); return { ok: true, status: document.getElementById('forestShuffleStatus').textContent, " +
      "cards: document.querySelectorAll('#forestShuffleHand .fs-card').length }; } " +
      "catch (error) { return { ok: false, error: String(error) }; } })()");
    check("renders a minimal view without errors",
      minimal.ok && minimal.status.length > 0 && minimal.cards === 0, JSON.stringify(minimal));
  } finally {
    client.close();
    chrome.child.kill("SIGKILL");
  }

  const failed = results.filter((entry) => !entry.ok);
  console.log("Forest Shuffle browser checks: " + (results.length - failed.length) + "/" + results.length + " passed.");
  // The DevTools socket can keep the event loop alive, so exit explicitly.
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
