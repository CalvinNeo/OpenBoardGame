"use strict";
// Browser acceptance for Top Ten (脑洞量表).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8841 node tests/top_ten.browser.cjs
//
// Screenshots are written to tmp/top_ten/.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8841";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "top_ten");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false }
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: Boolean(ok), detail: detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "top-ten-chrome-"));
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
    "about:blank"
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
      }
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

const LAYOUT = "(() => {"
  + " const rect = (node) => { if (!node) return null; const r = node.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };"
  + " const visible = (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';"
  + " const panel = document.getElementById('topTenPanel');"
  + " const all = Array.from(panel.querySelectorAll('*')).filter(visible);"
  + " const outside = all.map(rect).filter((box) => box.right > window.innerWidth + 1 || box.left < -1);"
  + " const group = (selector) => Array.from(panel.querySelectorAll(selector)).filter(visible).map(rect);"
  + " const header = ['topTenHintBtn', 'topTenHelpBtn', 'topTenExplainBtn', 'gameReconnectBtn'].map((id) => rect(document.getElementById(id)));"
  + " const clipped = all.filter((node) => { const style = getComputedStyle(node); if (!/hidden|clip/.test(style.overflowX) && style.textOverflow !== 'ellipsis') return false; return node.scrollWidth > node.clientWidth + 1 && node.clientWidth > 0 && style.textOverflow !== 'ellipsis'; });"
  + " return {"
  + "   innerWidth: window.innerWidth, innerHeight: window.innerHeight,"
  + "   scrollWidth: document.documentElement.scrollWidth,"
  + "   outside: outside.length,"
  + "   clipped: clipped.map((node) => node.textContent.slice(0, 30)),"
  + "   header: header,"
  + "   chips: group('.tt-status > span'),"
  + "   players: group('.tt-player'),"
  + "   cards: group('.tt-card'),"
  + "   slots: group('.tt-slot'),"
  + "   rows: group('.tt-reveal-row'),"
  + "   choices: group('.tt-topic-choice'),"
  + "   buttons: group('.tt-btn'),"
  + "   table: rect(document.getElementById('topTenTable')),"
  + "   panel: rect(panel)"
  + " };"
  + "})()";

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
  const snapshot = () => evaluate("window.topTenDebug.snapshot()");
  const setViewport = async (vp) => {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: vp.width, height: vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile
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
  const rectOf = (selector) => evaluate("(function () {"
    + " const node = document.querySelector(" + JSON.stringify(selector) + ");"
    + " if (!node) return null;"
    + " node.scrollIntoView({ block: 'center', inline: 'nearest' });"
    + " const r = node.getBoundingClientRect();"
    + " return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };"
    + "})()");
  const pressButton = async (selector, vp) => {
    const rect = await rectOf(selector);
    if (!rect) return null;
    await press(rect.x, rect.y, vp);
    await sleep(240);
    return rect;
  };
  const escapeKey = async () => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(250);
  };
  const overlaps = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const anyOverlap = (boxes) => boxes.some((box, index) => boxes.some((other, otherIndex) => otherIndex > index && overlaps(box, other)));

  const audit = async (stage, vp, name) => {
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(200);
    const box = await evaluate(LAYOUT);
    check(vp.name + " · " + stage + " · no horizontal overflow", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
    check(vp.name + " · " + stage + " · nothing sticks out of the screen", box.outside === 0, box.outside + " boxes outside");
    check(vp.name + " · " + stage + " · no clipped text", box.clipped.length === 0, box.clipped.join(" | "));
    check(vp.name + " · " + stage + " · cards and chips do not overlap",
      !anyOverlap(box.cards) && !anyOverlap(box.players) && !anyOverlap(box.slots) && !anyOverlap(box.rows) && !anyOverlap(box.choices) && !anyOverlap(box.chips));
    check(vp.name + " · " + stage + " · the table fills the screen width",
      box.table && box.table.width >= Math.min(box.innerWidth - 100, 960), box.table ? Math.round(box.table.width) + "px of " + box.innerWidth : "no table");
    const row = [box.header[3], box.header[0], box.header[1]].filter(Boolean);
    check(vp.name + " · " + stage + " · Reconnect, Hint and Help share one header line",
      row.length === 3 && row.every((head) => Math.abs(head.top - row[0].top) < 8)
        && box.header[3].right <= box.header[0].left + 1 && box.header[0].right <= box.header[1].left + 1,
      row.map((head) => Math.round(head.top)).join(","));
    check(vp.name + " · " + stage + " · Explain is reachable from the header or the Room Control dock",
      Boolean(box.header[2]) && box.header[2].width >= 20 && box.header[2].height >= 20,
      box.header[2] ? Math.round(box.header[2].width) + "x" + Math.round(box.header[2].height) : "missing");
    if (name) await shot(name + "-" + vp.name);
    return box;
  };

  const pickQuestion = async (vp, wantSitsOut) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const choices = await evaluate("Array.from(document.querySelectorAll('#topTenTopic .tt-topic-choice')).map((node, index) => ({ index: index, sits: /captain sits out/.test(node.textContent) }))");
      const found = choices.find((entry) => entry.sits === wantSitsOut);
      if (found) {
        await pressButton("#topTenTopic .tt-topic-choice:nth-child(" + (found.index + 1) + ") .tt-choice-btn", vp);
        await pressButton("#topTenTopic [data-tt-pick]", vp);
        return true;
      }
      await pressButton("#topTenTopic [data-tt-card-nav='1']", vp);
    }
    return false;
  };
  const submitAnswer = async (vp, text) => {
    await evaluate("(function () { const input = document.getElementById('topTenAnswerInput'); input.value = " + JSON.stringify(text) + "; input.dispatchEvent(new Event('input', { bubbles: true })); })()");
    await pressButton("#topTenAnswerSubmit", vp);
  };
  const rankAll = async (vp) => {
    const ids = await evaluate("Array.from(document.querySelectorAll('#topTenBoard .tt-card[data-tt-target]')).map((node) => node.dataset.ttTarget)");
    for (const id of ids) {
      await pressButton("#topTenBoard .tt-card[data-tt-target=\"" + id + "\"]", vp);
    }
    return ids;
  };
  const actFor = async (vp) => {
    const snap = await snapshot();
    if (snap.legal.includes("pick_topic")) {
      const picked = await pickQuestion(vp, false);
      return picked ? "pick_topic" : "no_topic";
    }
    if (snap.legal.includes("submit_answer")) {
      await submitAnswer(vp, "A bowl of plain noodles");
      return "submit_answer";
    }
    if (snap.legal.includes("submit_order")) {
      await rankAll(vp);
      await pressButton("#topTenBoard [data-tt-reveal]", vp);
      return "submit_order";
    }
    if (snap.legal.includes("next_round") || snap.legal.includes("confirm_end")) {
      await pressButton("#topTenResults .tt-btn.tt-primary", vp);
      return "confirm";
    }
    return null;
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'top_ten'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists Top Ten without a strategic AI mark",
      catalog && catalog.name === "Top Ten" && catalog.zh === "脑洞量表" && catalog.ai === false && catalog.min === 4 && catalog.max === 9, JSON.stringify(catalog));

    await evaluate("void socket.emit('room:create', { name: 'Tester', game_type: 'top_ten' })");
    await waitFor("currentRoomState && currentRoomState.game_type === 'top_ten' && currentRoomState.status === 'lobby'", 15000, "room");
    await waitFor("!document.getElementById('topTenConfigBox').classList.contains('hidden')", 15000, "config card");
    check("the lobby shows a Top Ten config card with rounds and topic language",
      await evaluate("Boolean(document.getElementById('topTenRounds')) && Boolean(document.getElementById('topTenLanguage')) && window.getTopTenConfig().rounds === 5 && window.getTopTenConfig().language === 'zh'"));
    await evaluate("(function () { const select = document.getElementById('topTenRounds'); select.value = '3'; select.dispatchEvent(new Event('change', { bubbles: true })); })()");
    check("changing Rounds feeds getTopTenConfig", (await evaluate("window.getTopTenConfig().rounds")) === 3);
    await shot("lobby-390-pre");

    for (let index = 1; index <= 3; index += 1) {
      await evaluate("void socket.emit('room:add_bot', { name: 'Bot " + index + "' })");
      await waitFor("currentRoomState.players.length === " + (index + 1), 10000, "bot " + index);
    }
    await evaluate("void socket.emit('room:ready', { ready: true })");
    await sleep(200);
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id, config: window.getTopTenConfig() })");
    await waitFor("!document.getElementById('topTenTable').classList.contains('hidden') && window.topTenDebug && window.topTenDebug.snapshot().players.length === 4", 30000, "top ten table");
    check("the game panel shows the themed title",
      await evaluate("document.querySelector('.game-panel').dataset.gameTheme === 'top_ten' && document.querySelector('.game-panel-title h2').textContent.includes('脑洞量表')"));
    check("the config card is hidden once the game starts", await evaluate("document.getElementById('topTenConfigBox').classList.contains('hidden')"));
    check("Hint sits left of Help", await evaluate("(function () { const hint = document.getElementById('topTenHintBtn').getBoundingClientRect(); const help = document.getElementById('topTenHelpBtn').getBoundingClientRect(); return hint.right <= help.left + 1 && Math.abs(hint.top - help.top) < 4; })()"));
    await evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
    await sleep(300);

    let snap = await snapshot();
    check("round 1 starts with the tester as captain and three topic cards",
      snap.stage === "topic_pick" && snap.captainId === snap.you && snap.remainingCards === 3 && snap.tokensTotal === 4, JSON.stringify({ stage: snap.stage, cards: snap.remainingCards, tokens: snap.tokensTotal }));
    check("every player has a color and shape marker plus a full name",
      await evaluate("document.querySelectorAll('#topTenPlayers .tt-player .tt-marker svg').length === 4 && document.querySelectorAll('#topTenPlayers .tt-player .tt-name').length === 4 && !/\\bP[1-9]\\b/.test(document.getElementById('topTenPanel').textContent)"));
    check("the captain sees two questions per topic card",
      await evaluate("document.querySelectorAll('#topTenTopic .tt-topic-choice').length === 2 && document.querySelector('#topTenTopic .tt-picker-count').textContent.includes('1 / 3')"));

    for (const vp of VIEWPORTS) await audit("topic pick", vp, "topic-pick");

    const phone = VIEWPORTS[1];
    await setViewport(phone);
    await pressButton("#topTenTopic [data-tt-card-nav='1']", phone);
    check("the captain can flip to the next topic card",
      await evaluate("document.querySelector('#topTenTopic .tt-picker-count').textContent.includes('2 / 3')"));
    await pressButton("#topTenTopic .tt-topic-choice .tt-choice-btn", phone);
    check("choosing a question shows an in-place Pick and Cancel mask",
      await evaluate("Boolean(document.querySelector('#topTenTopic [data-tt-pick]')) && Boolean(document.querySelector('#topTenTopic [data-tt-cancel]'))"));
    await shot("topic-confirm-390");
    await pressButton("#topTenTopic [data-tt-cancel]", phone);
    check("Cancel closes the mask", await evaluate("!document.querySelector('#topTenTopic [data-tt-pick]')"));
    const pickedAnswerable = await pickQuestion(phone, false);
    check("the captain can pick a question that everyone answers", pickedAnswerable);
    await waitFor("window.topTenDebug.snapshot().stage === 'answering'", 15000, "answering");
    snap = await snapshot();
    check("the answer stage shows a secret number and hides everyone else's",
      snap.yourNumber >= 1 && snap.yourNumber <= 10 && snap.players.filter((entry) => entry.id !== snap.you).every((entry) => entry.number === null));
    check("the answer form is on screen with the scale ends",
      await evaluate("!document.getElementById('topTenAnswer').classList.contains('hidden') && !document.getElementById('topTenAnswerForm').classList.contains('hidden') && document.getElementById('topTenNumber').textContent.includes('Your secret number') && document.querySelector('#topTenTopic .tt-scale').textContent.includes('10')"));
    for (const vp of VIEWPORTS) await audit("answering", vp, "answering");

    await setViewport(phone);
    await pressButton("#topTenHelpBtn", phone);
    check("Help opens with tabs",
      await evaluate("Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game=\"top_ten\"][open]')) && document.querySelectorAll('dialog.obg-help-dialog[open] [data-obg-help-tab]').length >= 5"));
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone);
    check("Help switches to English",
      await evaluate("document.querySelector('dialog.obg-help-dialog[open] .obg-help-body').textContent.includes('How you win')"));
    await shot("help-en-390");
    await escapeKey();
    check("Escape closes Help", !(await evaluate("Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game=\"top_ten\"][open]'))")));

    await pressButton("#topTenExplainBtn", phone);
    check("Explain marks explained elements",
      await evaluate("document.body.classList.contains('obg-explaining') && document.getElementById('topTenTokens').classList.contains('obg-has-explanation')"));
    const tokens = await rectOf("#topTenTokens");
    await press(tokens.x, tokens.y, phone);
    await sleep(250);
    check("Explain describes the unicorn row instead of acting",
      await evaluate("Boolean(document.querySelector('dialog.obg-explain-dialog[open]')) && !document.body.classList.contains('obg-explaining') && /unicorn/i.test(document.querySelector('dialog.obg-explain-dialog[open] .obg-explain-text').textContent)"));
    await shot("explain-390");
    await escapeKey();

    await pressButton("#topTenHintBtn", phone);
    check("Hint opens with ranked advice and reasons",
      await evaluate("Boolean(document.querySelector('dialog.obg-hint-dialog[open]')) && document.querySelectorAll('dialog.obg-hint-dialog[open] .tt-hint-list li').length >= 1 && document.querySelectorAll('dialog.obg-hint-dialog[open] .tt-hint-item p').length >= 1 && document.querySelector('dialog.obg-hint-dialog[open] .tt-hint-situation').textContent.length > 10"));
    await shot("hint-390");
    await escapeKey();
    check("Escape closes Hint", !(await evaluate("Boolean(document.querySelector('dialog.obg-hint-dialog[open]'))")));

    await press(tokens.x, tokens.y, phone);
    await sleep(200);
    const tip = await evaluate("document.getElementById('topTenTooltip').classList.contains('hidden') ? null : document.getElementById('topTenTooltip').textContent");
    check("tapping a passive element shows a floating tip", Boolean(tip), tip || "no tip");
    await sleep(3400);
    check("the tip disappears after three seconds", await evaluate("document.getElementById('topTenTooltip').classList.contains('hidden')"));

    await submitAnswer(phone, "7");
    check("a digits-only answer is refused with a reason",
      await evaluate("document.getElementById('topTenState').textContent.includes('not your number') && window.topTenDebug.snapshot().players.find((entry) => entry.id === window.topTenDebug.snapshot().you).submitted === false"));
    await submitAnswer(phone, "A bowl of plain noodles");
    await waitFor("window.topTenDebug.snapshot().stage === 'ordering'", 30000, "ordering");
    snap = await snapshot();
    check("answers appear together once everyone is in", snap.players.every((entry) => typeof entry.answer === "string" && entry.answer.length > 0));
    for (const vp of VIEWPORTS) await audit("ordering", vp, "ordering");

    await setViewport(phone);
    const ids = await rankAll(phone);
    await sleep(600);
    snap = await snapshot();
    check("tapping answer cards fills the order row and echoes a preview",
      ids.length === 3 && snap.orderDraft.length === 3 && snap.orderPreview.length === 3, JSON.stringify({ draft: snap.orderDraft.length, preview: snap.orderPreview.length }));
    check("the reveal button turns active when every card is ranked",
      await evaluate("document.querySelector('#topTenBoard [data-tt-reveal]').getAttribute('aria-disabled') === 'false'"));
    await shot("ordering-ranked-390");
    await pressButton("#topTenBoard [data-tt-reveal]", phone);
    await waitFor("['round_summary', 'final_review'].includes(window.topTenDebug.snapshot().stage)", 20000, "reveal");
    check("revealing shows every card with its real number",
      await evaluate("document.querySelectorAll('#topTenResults .tt-reveal-row').length >= 3 && document.querySelectorAll('#topTenResults .tt-reveal-num').length >= 3 && document.querySelector('#topTenResults h3').textContent.includes('Round 1')"));
    for (const vp of VIEWPORTS) await audit("round summary", vp, "round-summary");

    await setViewport(phone);
    check("the round pauses for Next Round with a confirmation count",
      await evaluate("!document.getElementById('topTenResults').classList.contains('hidden') && Array.from(document.querySelectorAll('#topTenResults .tt-btn')).some((node) => node.textContent === 'Next Round') && /confirmed/.test(document.querySelector('#topTenResults .tt-ready').textContent)"));
    await pressButton("#topTenResults [data-tt-next]", phone);
    await waitFor("window.topTenDebug.snapshot().stage === 'topic_pick' && window.topTenDebug.snapshot().round === 2", 20000, "round 2");
    check("the captain role moves to the next player", (await snapshot()).captainId !== (await snapshot()).you);

    let guard = 0;
    let summarySeen = false;
    while (guard < 400) {
      guard += 1;
      snap = await snapshot();
      if (snap.gameOver) break;
      if (snap.stage === "round_summary" && !summarySeen) {
        summarySeen = true;
        check("later rounds also pause on a summary", await evaluate("document.querySelector('#topTenResults h3').textContent.includes('Round 2')"));
      }
      const acted = await actFor(phone);
      if (!acted) await sleep(250);
    }
    await waitFor("window.topTenDebug.snapshot().gameOver === true", 30000, "game over");
    snap = await snapshot();
    check("the game ends with a final review and a detailed table",
      snap.stage === "game_over" && await evaluate("document.querySelectorAll('#topTenResults .tt-rounds tbody tr').length >= 1 && Boolean(document.querySelector('#topTenResults .tt-banner')) && Array.from(document.querySelectorAll('#topTenResults .tt-btn')).some((node) => node.textContent === 'Play Again')"));
    for (const vp of VIEWPORTS) await audit("final result", vp, "final");
    await setViewport(phone);
    await pressButton("#topTenResults [data-tt-play-again]", phone);
    await waitFor("window.topTenDebug.snapshot().gameOver === false && window.topTenDebug.snapshot().round === 1", 25000, "new game");
    check("Play Again deals a fresh game", (await snapshot()).remainingCards === 3);
    // A seeded deck makes the captain-sits-out path deterministic. Walk seeds until the
    // first dealt card offers a captain-sits-out question, so editing the deck cannot break this.
    let staleRoomId = await evaluate("currentRoomState ? currentRoomState.room_id : ''");
    let seededSitsOut = false;
    for (let seed = 1; seed <= 40 && !seededSitsOut; seed += 1) {
      await evaluate("void socket.emit('room:create', { name: 'Tester', game_type: 'top_ten', config: { rounds: 3, language: 'zh', seed: " + seed + " } })");
      await waitFor("currentRoomState && currentRoomState.game_type === 'top_ten' && currentRoomState.status === 'lobby' && currentRoomState.room_id !== " + JSON.stringify(staleRoomId), 15000, "seeded room " + seed);
      staleRoomId = await evaluate("currentRoomState.room_id");
      for (let index = 1; index <= 3; index += 1) {
        await evaluate("void socket.emit('room:add_bot', { name: 'Bot " + index + "' })");
        await waitFor("currentRoomState.players.length === " + (index + 1), 10000, "seeded bot " + index);
      }
      await evaluate("void socket.emit('room:ready', { ready: true })");
      await sleep(200);
      await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id, config: { rounds: 3, language: 'zh', seed: " + seed + " } })");
      await waitFor("currentRoomState.status !== 'lobby' && window.topTenDebug && window.topTenDebug.snapshot().stage === 'topic_pick' && window.topTenDebug.snapshot().remainingCards === 3", 30000, "seeded game " + seed);
      seededSitsOut = await evaluate("/captain sits out/.test(document.getElementById('topTenTopic').textContent)");
    }
    check("a captain-sits-out question is marked on the topic card",
      await evaluate("/captain sits out/.test(document.getElementById('topTenTopic').textContent)"));
    const pickedSitsOut = await pickQuestion(phone, true);
    check("the captain can pick a captain-sits-out question", pickedSitsOut);
    if (pickedSitsOut) {
      await waitFor("window.topTenDebug.snapshot().stage === 'answering'", 15000, "answering (sits out)");
      snap = await snapshot();
      check("the captain sits out a captain-sits-out topic",
        snap.yourNumber === null && await evaluate("document.getElementById('topTenAnswerForm').classList.contains('hidden') && document.getElementById('topTenState').textContent.includes('sit out')"));
      await shot("sits-out-390");
      await waitFor("window.topTenDebug.snapshot().stage === 'ordering'", 30000, "ordering (sits out)");
      check("the captain ranks every other answer with no reference card",
        await evaluate("document.querySelectorAll('#topTenBoard .tt-card[data-tt-target]').length === 3 && document.querySelectorAll('#topTenBoard .tt-card.is-reference').length === 0"));
    }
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
