"use strict";
// Generates the numbered Help figures for 红楼梦：海棠诗社.
// Drives headless Chrome over the DevTools protocol (no Playwright needed) and plays a real
// game to round 3 before capturing. Start the server first, then run:
//   ROOM_TEST_URL=http://127.0.0.1:8791 node scripts/gen_haitang_poetry_society_help_figures.cjs
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8791";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = process.env.HPS_FIGURE_OUT
  ? path.resolve(process.env.HPS_FIGURE_OUT)
  : path.join(__dirname, "..", "static", "assets", "haitang_poetry_society");
const TARGET_ROUND = Number(process.env.HPS_FIGURE_ROUND || 3);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// page coordinates of the game panel with a small margin so badges on its edge stay visible
const PANEL_CLIP = "(() => { const p = document.getElementById('haitangPoetrySocietyPanel'); const r = p.getBoundingClientRect(); return { x: Math.max(0, Math.floor(r.left + window.scrollX) - 4), y: Math.max(0, Math.floor(r.top + window.scrollY) - 4), width: Math.min(document.documentElement.clientWidth, Math.ceil(r.width) + 8), height: Math.ceil(r.height) + 8 }; })()";

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "hps-fig-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const child = spawn(CHROME, [
    "--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + profile,
    "--no-first-run", "--no-default-browser-check", "--window-size=1280,900", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
      const page = list.find((target) => target.type === "page");
      if (page) return { child, wsUrl: page.webSocketDebuggerUrl };
    } catch (error) { /* not up yet */ }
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
      } else if (message.method) listeners.forEach((listener) => listener(message));
    });
  });
}

function clearFigureMarks() {
  document.querySelectorAll(".hps-fig-badge").forEach((node) => node.remove());
  document.querySelectorAll("[data-hps-fig-ph]").forEach((node) => { node.style.cssText = node.dataset.hpsFigPh; delete node.dataset.hpsFigPh; });
  const old = document.getElementById("hpsFigureMarkers");
  if (old) old.remove();
}
function injectMarkers(spec) {
  document.querySelectorAll(".hps-fig-badge").forEach((node) => node.remove());
  document.querySelectorAll("[data-hps-fig-ph]").forEach((node) => { node.style.cssText = node.dataset.hpsFigPh; delete node.dataset.hpsFigPh; });
  const old = document.getElementById("hpsFigureMarkers");
  if (old) old.remove();
  const host = document.createElement("div");
  host.id = "hpsFigureMarkers";
  host.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;z-index:9999;";
  document.body.appendChild(host);
  const sx = window.scrollX;
  const sy = window.scrollY;
  const report = [];
  const panelEl = document.getElementById("haitangPoetrySocietyPanel");
  const panelRect = panelEl ? panelEl.getBoundingClientRect() : { left: 0, top: 0 };
  const minLeft = Math.max(0, panelRect.left + sx + 4);
  const minTop = Math.max(0, panelRect.top + sy + 4);
  const inlineStyle = "display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;margin-left:6px;border-radius:50%;background:#a8324a;color:#fff;font:800 12px/20px Arial,sans-serif;vertical-align:middle;box-sizing:border-box;flex:0 0 auto;";
  const absStyle = (left, top) => "position:absolute;left:" + Math.max(0, left) + "px;top:" + Math.max(0, top) + "px;width:24px;height:24px;border-radius:50%;background:#a8324a;color:#fff;font:800 14px/24px Arial,sans-serif;text-align:center;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);box-sizing:border-box;";
  for (const item of spec) {
    const el = document.querySelector(item.sel);
    if (!el) { report.push(item.n + ":missing"); continue; }
    let r = el.getBoundingClientRect();
    if (!r.width) { report.push(item.n + ":hidden"); continue; }
    if (r.height < 4) {
      if (!item.placeholder) { report.push(item.n + ":empty"); continue; }
      // keep the placeholder in the normal flow so it never overlaps the next section
      el.dataset.hpsFigPh = el.style.cssText;
      el.style.minHeight = item.placeholder + "px";
      el.style.border = "2px dashed #a8324a";
      el.style.borderRadius = "8px";
      el.style.background = "rgba(168,50,74,.06)";
      el.style.boxSizing = "border-box";
      r = el.getBoundingClientRect();
    }
    const badge = document.createElement("span");
    badge.className = "hps-fig-badge";
    badge.textContent = String(item.n);
    const inlineTarget = item.inline ? el.querySelector(item.inline) : null;
    if (inlineTarget) {
      badge.style.cssText = inlineStyle;
      inlineTarget.appendChild(badge);
      report.push(item.n + ":inline");
    } else {
      const offsetY = item.offsetY === undefined ? -12 : item.offsetY;
      badge.style.cssText = absStyle(Math.max(minLeft, r.left + sx - 12), Math.max(minTop, r.top + sy + offsetY));
      host.appendChild(badge);
      report.push(item.n + ":abs@" + Math.round(r.top));
    }
  }
  return report.join(" ");
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const chrome = await launchChrome();
  const cdp = await connect(chrome.wsUrl);
  const evaluate = async (expression) => {
    const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error("page error: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    return result.result.value;
  };
  const waitFor = async (expression, timeout, label) => {
    const deadline = Date.now() + (timeout || 20000);
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return true;
      await sleep(150);
    }
    throw new Error("timeout waiting for " + (label || expression));
  };
  const setViewport = async (width, height, mobile) => {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1.5, mobile });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
    await sleep(400);
  };
  const mouseClick = async (x, y) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await sleep(40);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  };
  const pressSelector = async (selector, index) => {
    const rect = await evaluate("(() => { const list = [...document.querySelectorAll(" + JSON.stringify(selector) + ")]; const el = list[" + (index || 0) + "]; if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
    if (!rect) throw new Error("missing " + selector);
    await mouseClick(rect.x, rect.y);
    await sleep(220);
  };
  const capture = async (file, clip) => {
    const image = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip });
    fs.writeFileSync(path.join(OUT, file), Buffer.from(image.data, "base64"));
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    await setViewport(1280, 900, false);
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket");
    await evaluate("window.__hpsView = () => (typeof lastGameStatePayload !== 'undefined' && lastGameStatePayload && lastGameStatePayload.view) ? lastGameStatePayload.view : null; window.__hpsStep = () => (window.__hpsView() ? window.__hpsView().step : -1);");
    await evaluate("void socket.emit('room:create', { name: 'Tester', game_type: 'haitang_poetry_society' })");
    await waitFor("currentRoomState && currentRoomState.game_type === 'haitang_poetry_society' && currentRoomState.status === 'lobby'", 15000, "room");
    for (const name of ["Alice", "Bob", "Carol"]) {
      await evaluate("void socket.emit('room:add_bot', { name: " + JSON.stringify(name) + " })");
      await sleep(300);
    }
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor("!document.getElementById('hpsTable').classList.contains('hidden') && window.__hpsView()", 30000, "table");

    const summary = () => evaluate("(() => { const v = window.__hpsView(); if (!v) return null; const me = v.players.find((p) => p.player_id === v.you) || {}; return { step: v.step, stage: v.stage, current: v.current, you: v.you, ready: v.ready, round: v.round, dispatch: Boolean(v.dispatch), anyAction: v.dispatch ? v.dispatch.any_action : false, turn: me.turn || {}, poems: me.poems || [], compose: v.quick ? v.quick.compose.filter((e) => e.enabled).map((e) => e.id) : [], freeBooks: v.quick ? v.quick.books.filter((e) => e.enabled).map((e) => e.id) : [], gather: (me.album || []).filter((e) => !e.submitted).map((e) => e.id) }; })()");
    const actAndWait = async (selector, prevStep, label, index) => {
      await pressSelector(selector, index);
      await waitFor("window.__hpsStep() > " + prevStep, 9000, label);
    };

    // auto-play to the target round's dispatch turn
    const deadline = Date.now() + 480000;
    let s = null;
    while (Date.now() < deadline) {
      s = await summary();
      if (!s) { await sleep(150); continue; }
      const ready = s.round >= TARGET_ROUND && s.stage === "dispatch" && s.current === s.you && s.dispatch && !s.turn.dispatched;
      if (ready && (s.poems.length > 0 || s.round > TARGET_ROUND)) break;
      if (s.stage === "final_review" || s.stage === "game_over") throw new Error("reached the end of the game before the figure state");
      if (s.stage === "round_over") {
        if (!s.ready.includes(s.you)) await actAndWait("[data-hps-action*='next_round']", s.step, "next round");
        else await sleep(250);
        continue;
      }
      if (s.current !== s.you) { await sleep(150); continue; }
      if (s.stage === "setup") {
        await pressSelector("[data-hps-pick-hero]:not([disabled])", 0);
        await pressSelector("[data-hps-pick-neutral]", 0);
        await pressSelector("[data-hps-pick-neutral]", 1);
        await actAndWait("[data-hps-setup]", s.step, "setup");
      } else if (s.stage === "visit") {
        await pressSelector("[data-hps-select^='visit:']", 0);
        await actAndWait("[data-hps-commit='visit']", s.step, "visit");
      } else if (s.stage === "gather") {
        if (s.gather.length) {
          await pressSelector("[data-hps-select^='gather:']", 0);
          await actAndWait("[data-hps-commit='gather']", s.step, "submit");
        } else {
          await actAndWait("[data-hps-action*='pass_poem']", s.step, "pass");
        }
      } else if (s.stage === "dispatch") {
        if (s.round < TARGET_ROUND && s.compose.length && s.poems.length > 1) {
          await pressSelector("[data-hps-select='hand:" + s.compose[0] + "']", 0);
          await actAndWait("[data-hps-commit='compose']:not([disabled])", s.step, "compose");
          continue;
        }
        if (s.round < TARGET_ROUND && s.freeBooks.length) {
          await pressSelector("[data-hps-select='book:" + s.freeBooks[0] + "']", 0);
          if (await evaluate("document.querySelectorAll(\"[data-hps-commit='play_book']:not([disabled])\").length")) {
            await actAndWait("[data-hps-commit='play_book']:not([disabled])", s.step, "play book");
            continue;
          }
          await pressSelector("[data-hps-commit='cancel']", 0);
        }
        if (s.dispatch && s.anyAction) {
          await pressSelector("[data-hps-meeple]:not([disabled])", 0);
          const picked = await evaluate("(() => { const free = (b) => b.closest('.hps-loc').querySelector('.hps-slot:not(.is-filled)'); let opts = [...document.querySelectorAll('.hps-loc[data-hps-explain=\"location_poetry\"] .hps-opt:not([disabled])')].filter(free); if (!opts.length) opts = [...document.querySelectorAll('.hps-opt:not([disabled])')].filter(free); if (!opts.length) return false; opts[opts.length - 1].setAttribute('data-hps-test-pick', '1'); return true; })()");
          if (picked) { await actAndWait("[data-hps-test-pick]", s.step, "dispatch"); continue; }
        }
        if (await evaluate("document.querySelector('.hps-end') && !document.querySelector('.hps-end').disabled")) {
          await actAndWait(".hps-end", s.step, "end turn");
          continue;
        }
        await sleep(400);
      } else {
        await sleep(200);
      }
    }
    s = await summary();
    console.log("state", JSON.stringify({ round: s.round, stage: s.stage, poems: s.poems.length, dispatch: s.dispatch }));
    if (!(s.round >= TARGET_ROUND && s.stage === "dispatch" && s.current === s.you)) throw new Error("did not reach the figure state");

    const desktopSpec = [
      { n: 1, sel: "#hpsTop", inline: ".hps-round" },
      { n: 2, sel: "#hpsPhase", placeholder: 34 },
      { n: 3, sel: ".hps-me", inline: ".hps-caption h3" },
      { n: 4, sel: "[data-hps-explain='locations']", inline: ".hps-caption h3" },
      { n: 5, sel: "[data-hps-explain='display']", inline: ".hps-caption h3" },
      { n: 6, sel: "[data-hps-explain='hand']", inline: ".hps-caption h3" },
      { n: 7, sel: "[data-hps-explain='players']", inline: ".hps-caption h3" },
      { n: 8, sel: ".hps-log", inline: "summary" },
    ];

    // desktop, full page
    await setViewport(1440, 1000, false);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(400);
    console.log("desktop markers", await evaluate("(" + injectMarkers.toString() + ")(" + JSON.stringify(desktopSpec) + ")"));
    const size = await evaluate(PANEL_CLIP);
    console.log("desktop panel", JSON.stringify(size));
    await capture("help_desktop.png", { x: size.x, y: size.y, width: size.width, height: Math.min(size.height, 3000), scale: 1 });
    await evaluate("(" + clearFigureMarks.toString() + ")()");

    // mobile, three tabs
    const tabs = [
      { tab: "board", file: "help_mobile.png", spec: [
        { n: 1, sel: "#hpsTop", inline: ".hps-round" },
        { n: 2, sel: "#hpsPhase", placeholder: 34 },
        { n: 9, sel: "#hpsTabs", inline: ".hps-tab.is-on" },
        { n: 3, sel: ".hps-me", inline: ".hps-caption h3" },
        { n: 4, sel: "[data-hps-explain='locations']", inline: ".hps-caption h3" },
      ] },
      { tab: "cards", file: "help_mobile_cards.png", spec: [
        { n: 9, sel: "#hpsTabs", inline: ".hps-tab.is-on" },
        { n: 5, sel: "[data-hps-explain='display']", inline: ".hps-caption h3" },
        { n: 6, sel: "[data-hps-explain='hand']", inline: ".hps-caption h3" },
      ] },
      { tab: "table", file: "help_mobile_players.png", spec: [
        { n: 9, sel: "#hpsTabs", inline: ".hps-tab.is-on" },
        { n: 7, sel: "[data-hps-explain='players']", inline: ".hps-caption h3" },
        { n: 8, sel: ".hps-log", inline: "summary" },
      ] },
    ];
    for (const entry of tabs) {
      await setViewport(390, 1100, true);
      await evaluate("window.scrollTo(0, 0)");
      await pressSelector("[data-hps-tab='" + entry.tab + "']", 0);
      await evaluate("window.scrollTo(0, 0)");
      await sleep(400);
      console.log(entry.file, await evaluate("(" + injectMarkers.toString() + ")(" + JSON.stringify(entry.spec) + ")"));
      const box = await evaluate(PANEL_CLIP);
      console.log(entry.file, "panel", JSON.stringify(box));
      await capture(entry.file, { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, 3000), scale: 1 });
      await evaluate("(" + clearFigureMarks.toString() + ")()");
    }
    console.log("figures written to", OUT);
  } finally {
    chrome.child.kill();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
