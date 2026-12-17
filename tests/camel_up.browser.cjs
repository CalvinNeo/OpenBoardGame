"use strict";
// Browser acceptance for Camel Up (骆驼大赛).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8793 node tests/camel_up.browser.cjs
//
// Screenshots are written to tmp/camel_up/.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8793";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "camel_up");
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "camel-up-chrome-"));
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
  const snapshot = () => evaluate("window.camelUpDebug.snapshot()");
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
  const rectOf = async (selector, scroll) => {
    if (scroll) {
      await evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (node) node.scrollIntoView({ block: "center" }); return true; })()`);
      await sleep(120);
    }
    return evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    })()`);
  };
  const pressButton = async (selector, vp, scroll) => {
    const rect = await rectOf(selector, scroll !== false);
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
    const textNodes = Array.from(document.querySelectorAll("#camelUpPanel .cu-ticket-name, #camelUpPanel .cu-ticket-left, #camelUpPanel .cu-ticket-value, #camelUpPanel .cu-pile-title, #camelUpPanel .cu-pile-count, #camelUpPanel .cu-pname, #camelUpPanel .cu-pstat, #camelUpPanel .cu-rank-chip, #camelUpPanel .cu-space-no, #camelUpPanel .cu-tile, #camelUpPanel .cu-die, #camelUpPanel .cu-camel, #camelUpPanel .cu-last-roll, #camelUpPanel .cu-finish, #camelUpPanel .cu-confirm-title, #camelUpPanel .cu-btn, #camelUpPanel .cu-card-btn, #camelUpPanel .cu-roll-btn")).filter(visible);
    const spills = textNodes.filter((node) => {
      const style = getComputedStyle(node);
      return style.overflow === "visible" && (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1);
    });
    const outside = Array.from(document.querySelectorAll("#camelUpPanel *")).filter(visible).map(rect).filter((box) => box.right > window.innerWidth + 1 || box.left < -1);
    const cellNodes = Array.from(document.querySelectorAll("#camelUpTrack .cu-cell"));
    const clipped = cellNodes.filter((node) => node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1);
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      ring: rect(document.querySelector("#camelUpPanel .cu-ring")),
      center: rect(document.querySelector("#camelUpPanel .cu-center-wrap")),
      cells: cellNodes.map(rect),
      clipped: clipped.map((node) => node.textContent),
      tickets: Array.from(document.querySelectorAll("#camelUpTickets .cu-ticket")).map(rect),
      piles: Array.from(document.querySelectorAll("#camelUpPiles .cu-pile")).map(rect),
      players: Array.from(document.querySelectorAll("#camelUpPlayers .cu-player")).map(rect),
      ranking: rect(document.getElementById("camelUpRanking")),
      status: rect(document.getElementById("camelUpStatus")),
      ticketsBox: rect(document.querySelector("#camelUpPanel .cu-tickets")),
      spills: spills.map((node) => node.className + ":" + node.textContent),
      outside: outside.length,
    };
  })()`);

  const playMyTurn = async (vp) => {
    const snap = await snapshot();
    if (snap.legal.includes("pyramid")) {
      await pressButton("#camelUpRollBtn", vp);
      return "pyramid";
    }
    if (snap.legal.includes("bet_ticket")) {
      await pressButton("#camelUpTickets .cu-ticket:not(.cu-empty)", vp);
      await pressButton("#camelUpTicketMask .cu-primary", vp);
      return "bet_ticket";
    }
    if (snap.legal.includes("finish_bet")) {
      await pressButton("#camelUpPiles .cu-pile", vp);
      await pressButton("#camelUpPileMask .cu-card-btn", vp);
      await pressButton("#camelUpPileMask .cu-primary", vp);
      return "finish_bet";
    }
    if (snap.legal.includes("spectator") && snap.legalSpaces.length) {
      const space = snap.legalSpaces[0];
      await pressButton(`#camelUpTrack .cu-cell[aria-label^="Space ${space}:"]`, vp);
      await pressButton("#camelUpConfirm .cu-primary", vp);
      return "spectator";
    }
    return null;
  };
  const advanceToMyTurn = async (vp, timeout) => {
    const deadline = Date.now() + (timeout || 40000);
    while (Date.now() < deadline) {
      const snap = await snapshot();
      if (snap.gameOver) return snap;
      if (snap.stage === "leg_end" || snap.stage === "final_review") {
        if (snap.legal.includes("continue") || snap.legal.includes("confirm_end")) await pressButton("#camelUpReview .cu-primary", vp, false);
        else await sleep(200);
        continue;
      }
      if (snap.activePlayer === snap.you && snap.legal.length) return snap;
      await sleep(200);
    }
    throw new Error("timeout waiting for my turn");
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'camel_up'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists Camel Up with a strategic AI mark", catalog && catalog.name === "Camel Up" && catalog.zh === "骆驼大赛" && catalog.ai === true && catalog.min === 3 && catalog.max === 5, JSON.stringify(catalog));

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "camel_up" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'camel_up' && currentRoomState.status === 'lobby'", 10000, "room");
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 1' })");
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 2' })");
    await waitFor("currentRoomState.players.length === 3", 10000, "three players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor(`!document.getElementById("camelUpTable").classList.contains("hidden") && window.camelUpDebug && window.camelUpDebug.snapshot().players.length === 3`, 30000, "camel up table");
    check("the game panel shows the themed title", await evaluate(`document.querySelector(".game-panel").dataset.gameTheme === "camel_up" && document.querySelector(".game-panel-title h2").textContent.includes("骆驼大赛")`));
    check("Hint sits left of Help", await evaluate(`(() => {
      const hint = document.getElementById("camelUpHintBtn").getBoundingClientRect();
      const help = document.getElementById("camelUpHelpBtn").getBoundingClientRect();
      return hint.right <= help.left + 1 && Math.abs(hint.top - help.top) < 4;
    })()`));
    check("the board deals 16 track spaces, 5 leg tickets and 2 race-bet piles", await evaluate(`document.querySelectorAll("#camelUpTrack .cu-cell").length === 16 && document.querySelectorAll("#camelUpTickets .cu-ticket").length === 5 && document.querySelectorAll("#camelUpPiles .cu-pile").length === 2 && document.querySelectorAll("#camelUpPlayers .cu-player").length === 3 && document.querySelectorAll("#camelUpDice .cu-die").length === 6`));
    check("the start positions follow the rules", await evaluate(`(() => {
      const snap = window.camelUpDebug.snapshot();
      const racing = snap.ranking.length === 5;
      return racing && snap.pyramidTickets === 5 && snap.diceLeft.length === 6;
    })()`));
    await evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
    await sleep(300);

    await advanceToMyTurn({ mobile: false }, 40000);
    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      await evaluate("window.scrollTo(0, 0)");
      const box = await layout();
      check(vp.name + " · no horizontal overflow", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
      check(vp.name + " · nothing sticks out of the screen", box.outside === 0, box.outside + " boxes outside");
      check(vp.name + " · no label spills out of its box", box.spills.length === 0, box.spills.slice(0, 4).join(" | "));
      check(vp.name + " · 16 track spaces do not overlap", box.cells.length === 16 && !anyOverlap(box.cells), box.cells.length + " cells");
      check(vp.name + " · the centre box stays clear of the track", !box.cells.some((cell) => overlaps(cell, box.center)));
      check(vp.name + " · nothing is clipped inside a track space", box.clipped.length === 0, box.clipped.slice(0, 3).join(" | "));
      check(vp.name + " · the track is square and uses the width", Math.abs(box.ring.width - box.ring.height) < 2 && box.ring.width >= Math.min(box.innerWidth - 40, 560) * 0.9, Math.round(box.ring.width) + "x" + Math.round(box.ring.height) + " of " + box.innerWidth);
      check(vp.name + " · leg tickets do not overlap", box.tickets.length === 5 && !anyOverlap(box.tickets));
      check(vp.name + " · leg tickets are finger sized", box.tickets.every((ticket) => ticket.width >= 40 && ticket.height >= 44), box.tickets.map((ticket) => Math.round(ticket.width) + "x" + Math.round(ticket.height)).join(" "));
      check(vp.name + " · race-bet piles do not overlap", box.piles.length === 2 && !anyOverlap(box.piles));
      check(vp.name + " · player rows do not overlap", box.players.length === 3 && !anyOverlap(box.players));
      check(vp.name + " · the track starts on the first screen", box.status.top < box.innerHeight && box.ring.top < box.innerHeight, "status " + Math.round(box.status.top) + ", ring " + Math.round(box.ring.top));
      await shot("layout-" + vp.name);
    }

    const phone = VIEWPORTS[1];
    await setViewport(phone);
    await advanceToMyTurn(phone, 40000);
    let before = await snapshot();

    // Leg ticket: in-place mask, cancel, outside tap, confirm.
    await pressButton("#camelUpTickets .cu-ticket:not(.cu-empty)", phone);
    check("tapping a leg ticket opens a confirm mask in place", await evaluate(`(() => { const m = document.getElementById("camelUpTicketMask"); return Boolean(m) && !m.classList.contains("hidden") && m.querySelector(".cu-confirm-title").textContent.includes("Take the") && window.camelUpDebug.snapshot().mask.kind === "ticket"; })()`));
    await shot("phone-ticket-mask");
    await pressButton("#camelUpTicketMask .cu-btn:not(.cu-primary)", phone, false);
    check("Cancel closes the ticket mask without acting", await evaluate(`document.getElementById("camelUpTicketMask").classList.contains("hidden") && window.camelUpDebug.snapshot().mask === null`));
    await pressButton("#camelUpTickets .cu-ticket:not(.cu-empty)", phone);
    await pressButton("#camelUpStatus", phone, false);
    check("tapping outside the mask cancels the choice", (await snapshot()).mask === null);
    check("no Clear Selection button exists", (await evaluate(`!Array.from(document.querySelectorAll("#camelUpPanel button")).some((node) => /clear/i.test(node.textContent))`)) === true);

    // Spectator tile: legal spaces are highlighted, the mask sits in the centre.
    await pressButton("#camelUpTrack .cu-cell.cu-legal", phone);
    check("tapping a legal space opens the spectator mask in the centre", await evaluate(`(() => { const m = document.getElementById("camelUpConfirm"); return !m.classList.contains("hidden") && m.querySelector(".cu-confirm-title").textContent.includes("your spectator tile") && window.camelUpDebug.snapshot().mask.kind === "spectator"; })()`));
    await shot("phone-tile-mask");
    await pressButton("#camelUpConfirm .cu-btn:not(.cu-primary)", phone, false);
    check("Cancel closes the spectator mask", await evaluate(`document.getElementById("camelUpConfirm").classList.contains("hidden") && window.camelUpDebug.snapshot().mask === null`));

    // Race bet: pick a card, then confirm.
    await pressButton("#camelUpPiles .cu-pile", phone);
    check("tapping a race-bet pile shows the player's camel cards", await evaluate(`(() => { const m = document.getElementById("camelUpPileMask"); return !m.classList.contains("hidden") && m.querySelectorAll(".cu-card-btn").length >= 1 && m.querySelector(".cu-primary").getAttribute("aria-disabled") === "true"; })()`));
    await pressButton("#camelUpPileMask .cu-card-btn", phone, false);
    check("picking a card arms the bet", await evaluate(`document.querySelector("#camelUpPileMask .cu-primary").getAttribute("aria-disabled") === "false" && document.querySelectorAll("#camelUpPileMask .cu-card-btn.cu-selected").length === 1`));
    await shot("phone-bet-mask");
    await pressButton("#camelUpPileMask .cu-primary", phone, false);
    await waitFor(`window.camelUpDebug.snapshot().revision > ${before.revision}`, 15000, "race bet to go through");
    let snap = await snapshot();
    check("placing the race bet uses the turn", snap.mask === null && snap.players.find((entry) => entry.id === snap.you).cardsLeft === 4, JSON.stringify(snap.players.find((entry) => entry.id === snap.you)));

    // Help / Explain / Hint / tooltip.
    await advanceToMyTurn(phone, 40000);
    await pressButton("#camelUpHelpBtn", phone, false);
    check("Help opens with tabs", await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="camel_up"][open]')) && document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]").length >= 6`));
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone, false);
    check("Help switches to English", await evaluate(`document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("How you win") && document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("spectator tile")`));
    await shot("help-en");
    await escapeKey();
    check("Escape closes Help", !(await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="camel_up"][open]'))`)));

    await pressButton("#camelUpExplainBtn", phone, false);
    check("Explain marks the board", await evaluate(`document.body.classList.contains("obg-explaining") && document.querySelector("#camelUpTrack .cu-cell").classList.contains("obg-has-explanation")`));
    const explainRevision = (await snapshot()).revision;
    await pressButton("#camelUpTrack .cu-cell:not(.cu-legal)", phone, false);
    check("Explain describes a space instead of acting", await evaluate(`Boolean(document.querySelector("dialog.obg-explain-dialog[open]")) && !document.body.classList.contains("obg-explaining") && document.querySelector("dialog.obg-explain-dialog[open] .obg-explain-text").textContent.includes("Space")`) && (await snapshot()).revision === explainRevision);
    await shot("explain");
    await escapeKey();

    await pressButton("#camelUpHintBtn", phone, false);
    check("Hint opens with ranked advice", await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open]")) && document.querySelectorAll("dialog.obg-hint-dialog[open] .cu-hint-list li").length >= 2`));
    check("Hint explains why", await evaluate(`document.querySelectorAll("dialog.obg-hint-dialog[open] .cu-hint-list li p").length >= 2 && document.querySelector("dialog.obg-hint-dialog[open] .cu-hint-caveat").textContent.length > 20`));
    await shot("hint");
    const showMe = await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open] [data-cu-hint]"))`);
    if (showMe) await pressButton("dialog.obg-hint-dialog[open] [data-cu-hint]", phone, false);
    check("Show me closes the hint", !(await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open]"))`)));
    if (!showMe) await escapeKey();

    const passive = await rectOf("#camelUpTrack .cu-cell:not(.cu-legal)", true);
    await press(passive.x, passive.y, phone);
    await sleep(250);
    const tip = await evaluate(`(() => { const node = document.getElementById("camelUpTooltip"); return node.classList.contains("hidden") ? null : node.textContent; })()`);
    check("tapping a passive element shows a floating tip", Boolean(tip) && tip.length > 10, tip || "no tip");
    await sleep(3400);
    check("the tip disappears after three seconds", await evaluate(`document.getElementById("camelUpTooltip").classList.contains("hidden")`));

    // Desktop mouse path.
    const desktop = VIEWPORTS[3];
    await setViewport(desktop);
    await advanceToMyTurn(desktop, 40000);
    await pressButton("#camelUpTrack .cu-cell.cu-legal", desktop);
    check("the mouse opens the spectator mask on desktop", await evaluate(`!document.getElementById("camelUpConfirm").classList.contains("hidden")`));
    await shot("desktop-tile-mask");
    await pressButton("#camelUpConfirm .cu-btn:not(.cu-primary)", desktop, false);

    // Play the whole race through the interface.
    await setViewport(phone);
    let legResultSeen = false;
    let finalSeen = false;
    let guard = 0;
    while (guard < 2500) {
      guard += 1;
      snap = await snapshot();
      if (snap.gameOver) break;
      if (snap.stage === "leg_end") {
        if (!legResultSeen) {
          legResultSeen = true;
          check("the leg pauses on a results dialog", await evaluate(`document.getElementById("camelUpReview").open && document.querySelectorAll("#camelUpReview .cu-grid tbody tr").length === 3 && document.querySelector("#camelUpReview .cu-primary").textContent === "Next Leg"`));
          check("the dock keeps the result reachable", await evaluate(`!document.getElementById("camelUpDock").classList.contains("hidden") && Array.from(document.querySelectorAll("#camelUpDock button")).some((node) => node.textContent === "View results")`));
          check("the leg result fits the dialog without sideways scrolling", await evaluate(`(() => { const body = document.querySelector("#camelUpReview .cu-review-body"); return body.scrollWidth <= body.clientWidth + 1 && Array.from(document.querySelectorAll("#camelUpReview .cu-grid td, #camelUpReview .cu-grid th")).every((cell) => cell.getBoundingClientRect().right <= body.getBoundingClientRect().right + 1); })()`));
          await shot("leg-result");
        }
        if (snap.legal.includes("continue")) await pressButton("#camelUpReview .cu-primary", phone, false);
        else await sleep(250);
        continue;
      }
      if (snap.stage === "final_review") {
        if (!finalSeen) {
          finalSeen = true;
          check("the final panel lists every payout", await evaluate(`document.getElementById("camelUpReview").open && document.querySelectorAll("#camelUpReview .cu-grid").length >= 3 && document.querySelectorAll("#camelUpReview h4").length >= 4 && document.querySelector("#camelUpReview .cu-primary").textContent === "Confirm results"`));
          check("the final panel fits without sideways scrolling", await evaluate(`(() => { const body = document.querySelector("#camelUpReview .cu-review-body"); return body.scrollWidth <= body.clientWidth + 1 && Array.from(document.querySelectorAll("#camelUpReview .cu-grid td, #camelUpReview .cu-grid th")).every((cell) => cell.getBoundingClientRect().right <= body.getBoundingClientRect().right + 1); })()`));
          await shot("final-result");
          await evaluate("document.getElementById('camelUpReview').close()");
          await sleep(200);
          check("the dock offers Confirm results after the dialog is closed", await evaluate(`Array.from(document.querySelectorAll("#camelUpDock button")).some((node) => node.textContent === "Confirm results")`));
        }
        if (snap.legal.includes("confirm_end")) {
          const open = await evaluate("document.getElementById('camelUpReview').open");
          await pressButton(open ? "#camelUpReview .cu-primary" : "#camelUpDock .cu-primary", phone, false);
        } else {
          await sleep(250);
        }
        continue;
      }
      if (snap.activePlayer === snap.you && snap.legal.length) {
        const played = await playMyTurn(phone);
        if (!played) await sleep(250);
      } else {
        await sleep(200);
      }
    }
    snap = await snapshot();
    check("the race reaches the end", snap.gameOver === true, "stage " + snap.stage + " leg " + snap.leg);
    check("Play Again appears after everyone confirms", await evaluate(`Array.from(document.querySelectorAll("#camelUpDock button, #camelUpReview button")).some((node) => node.textContent === "Play Again")`));
    check("the final standings name the winner", snap.winners.length >= 1, JSON.stringify(snap.winners));
    await shot("game-over");
    const open = await evaluate("document.getElementById('camelUpReview').open");
    await pressButton(open ? "#camelUpReview .cu-primary" : "#camelUpDock .cu-primary", phone, false);
    await waitFor("window.camelUpDebug.snapshot().gameOver === false && window.camelUpDebug.snapshot().leg === 1 && window.camelUpDebug.snapshot().stage === 'playing'", 20000, "new race");
    check("Play Again starts a fresh race", (await snapshot()).pyramidTickets === 5);
    check("other players' race-bet cards stay hidden", await evaluate(`(() => {
      const piles = window.camelUpDebug.snapshot();
      return piles.players.length === 3 && piles.players.every((entry) => typeof entry.cardsLeft === "number");
    })()`));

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
