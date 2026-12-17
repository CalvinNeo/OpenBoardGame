"use strict";
// Browser acceptance for SETI (搜寻地外文明).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8793 node tests/seti.browser.cjs
//
// Screenshots are written to tmp/seti/.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8793";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "seti");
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "seti-chrome-"));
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
  const snapshot = () => evaluate("window.setiDebug.snapshot()");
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
    await sleep(260);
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
    const all = (selector) => Array.from(document.querySelectorAll(selector)).filter(visible);
    const clipped = all("#setiPanel .seti-cell, #setiPanel .seti-slot-cell, #setiPanel .seti-sec-head")
      .filter((node) => node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1);
    const outside = Array.from(document.querySelectorAll("#setiPanel *")).filter(visible).map(rect)
      .filter((box) => box.right > window.innerWidth + 1 || box.left < -1);
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      cells: all("#setiBoard .seti-cell").map(rect),
      sectors: all("#setiSectors .seti-sector").map(rect),
      planets: all("#setiPlanets .seti-planet").map(rect),
      cards: all("#setiRow .seti-card, #setiHand .seti-card, #setiEor .seti-card").map(rect),
      techs: all("#setiTechs .seti-tech").map(rect),
      gold: all("#setiGold .seti-gold-tile").map(rect),
      aliens: all("#setiAliens .seti-alien").map(rect),
      players: all("#setiPlayers .seti-player").map(rect),
      board: rect(document.getElementById("setiBoard")),
      status: rect(document.getElementById("setiStatus")),
      areas: all("#setiPanel .seti-area").length,
      tabs: all("#setiTabs .seti-tab").length,
      clipped: clipped.map((node) => node.className + ":" + node.textContent.trim().slice(0, 20)),
      outside: outside.length
    };
  })()`);

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'seti'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists SETI with a strategic AI mark", catalog && catalog.zh && catalog.ai === true && catalog.min === 2 && catalog.max === 4, JSON.stringify(catalog));

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "seti" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'seti' && currentRoomState.status === 'lobby'", 10000, "room");
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 1' })");
    await waitFor("currentRoomState.players.length === 2", 10000, "two players");
    check("game files stay unloaded while the room is still in the lobby", await evaluate(`document.getElementById("setiPanel").children.length === 0 && !isGameAssetsLoaded("seti")`));
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor(`(() => { const t = document.getElementById("setiTable"); return Boolean(t) && !t.classList.contains("hidden") && window.setiDebug && window.setiDebug.snapshot().players.length === 2; })()`, 30000, "seti table");
    check("the game panel shows the themed title", await evaluate(`document.querySelector(".game-panel").dataset.gameTheme === "seti" && document.querySelector(".game-panel-title h2").textContent.includes("SETI")`));
    check("Hint sits left of Help", await evaluate(`(() => {
      const hint = document.getElementById("setiHintBtn").getBoundingClientRect();
      const help = document.getElementById("setiHelpBtn").getBoundingClientRect();
      return hint.right <= help.left + 1 && Math.abs(hint.top - help.top) < 4;
    })()`));
    check("the board renders 24 spaces, 8 sectors, 8 planets, 12 techs, 2 alien boards, 4 gold tiles, 3 row cards and 2 players", await evaluate(`document.querySelectorAll("#setiBoard .seti-cell").length === 24 && document.querySelectorAll("#setiSectors .seti-sector").length === 8 && document.querySelectorAll("#setiPlanets .seti-planet").length === 8 && document.querySelectorAll("#setiTechs .seti-tech").length === 12 && document.querySelectorAll("#setiAliens .seti-alien").length === 2 && document.querySelectorAll("#setiGold .seti-gold-tile").length === 4 && document.querySelectorAll("#setiRow .seti-card").length === 3 && document.querySelectorAll("#setiPlayers .seti-player").length === 2`));
    check("every player is shown with a colour and shape marker plus the full name", await evaluate(`Array.from(document.querySelectorAll("#setiPlayers .seti-player")).every((node) => node.querySelector(".seti-mark") && node.querySelector(".seti-player-name").textContent.trim().length > 3 && !/\\bP[1-4]\\b/.test(node.textContent))`));
    check("no room-configuration controls sit on the game board", await evaluate(`document.querySelectorAll("#setiPanel input, #setiPanel select, #setiPanel textarea").length === 0`));
    const setup0 = await snapshot();
    check("setup asks me to tuck one card and moves me to the Cards tab", setup0.pending && setup0.pending.mine && setup0.pending.kind === "tuck" && setup0.tab === "cards", JSON.stringify({ kind: setup0.pending && setup0.pending.kind, mine: setup0.pending && setup0.pending.mine, tab: setup0.tab }));
    await evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
    await sleep(300);

    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      await evaluate("window.scrollTo(0, 0)");
      const tabs = vp.mobile ? ["board", "cards", "lab", "players"] : [null];
      for (const tab of tabs) {
        if (tab) await pressButton(`#setiTabs [data-seti-tab-id="${tab}"]`, vp, false);
        const box = await layout();
        const label = vp.name + (tab ? " · " + tab : "");
        check(label + " · no horizontal overflow", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
        check(label + " · nothing sticks out of the screen", box.outside === 0, box.outside + " boxes outside");
        check(label + " · no space is clipped", box.clipped.length === 0, box.clipped.slice(0, 4).join(" | "));
        const wantCards = !tab || tab === "cards";
        check(label + " · cards do not overlap" + (wantCards ? " and are present" : ""), !anyOverlap(box.cards) && (!wantCards || box.cards.length > 0), box.cards.length + " cards");
        if (!tab || tab === "board") check(label + " · sectors and planets do not overlap", box.sectors.length === 8 && box.planets.length === 8 && !anyOverlap(box.sectors) && !anyOverlap(box.planets), box.sectors.length + " sectors, " + box.planets.length + " planets");
        if (!tab || tab === "lab") check(label + " · tech, gold and alien tiles do not overlap", box.techs.length === 12 && box.gold.length === 4 && box.aliens.length === 2 && !anyOverlap(box.techs) && !anyOverlap(box.gold) && !anyOverlap(box.aliens), box.techs.length + " techs, " + box.gold.length + " gold, " + box.aliens.length + " aliens");
        if (!tab || tab === "players") check(label + " · player panels do not overlap", box.players.length >= 2 && !anyOverlap(box.players), box.players.length + " players");
        if (tab === "board" || !tab) {
          check(label + " · 24 board spaces do not overlap and stay finger sized", box.cells.length === 24 && !anyOverlap(box.cells) && box.cells.every((cell) => cell.width >= 26 && cell.height >= 34), box.cells.length + " cells, min " + Math.round(Math.min(...box.cells.map((c) => c.width))) + "x" + Math.round(Math.min(...box.cells.map((c) => c.height))));
          check(label + " · the solar system starts on the first screen", Boolean(box.status && box.board && box.status.top < box.innerHeight && box.board.top < box.innerHeight), box.board ? "board top " + Math.round(box.board.top) : "no board");
        }
        if (!tab) check(label + " · desktop shows all four areas without tabs", box.areas === 4 && box.tabs === 0, box.areas + " areas, " + box.tabs + " tabs");
        await shot("layout-" + vp.name + "-" + (tab || "all"));
      }
    }

    const phone = VIEWPORTS[1];
    await setViewport(phone);
    await waitFor("window.setiDebug.snapshot().pending && window.setiDebug.snapshot().pending.mine", 30000, "my tuck");
    await pressButton(`#setiTabs [data-seti-tab-id="cards"]`, phone, false);
    const setup = await snapshot();
    check("setup asks me to tuck one card for income and switches to the Cards tab", setup.pending && setup.pending.kind === "tuck" && setup.tab === "cards" && await evaluate(`document.querySelectorAll("#setiHand [data-seti-act='choose']").length === 5`));

    await pressButton("#setiHand [data-seti-act='choose']", phone);
    check("tapping a hand card opens a confirm mask in place", await evaluate(`(() => { const m = document.querySelector("#setiHand .seti-card .seti-mask"); return Boolean(m) && m.querySelector(".seti-mask-title").textContent.trim().length > 0 && Boolean(m.querySelector(".seti-primary")) && window.setiDebug.snapshot().mask !== null; })()`));
    await shot("phone-tuck-mask");
    await pressButton("#setiHand .seti-card .seti-mask .seti-btn:not(.seti-primary)", phone, false);
    check("Cancel closes the mask without acting", (await snapshot()).mask === null && await evaluate(`document.querySelectorAll("#setiHand .seti-mask").length === 0`));
    await pressButton("#setiHand [data-seti-act='choose']", phone);
    await pressButton("#setiStatus", phone);
    check("tapping outside the mask cancels the choice", (await snapshot()).mask === null);
    check("no Clear Selection button exists", await evaluate(`!Array.from(document.querySelectorAll("#setiPanel button")).some((node) => /clear selection/i.test(node.textContent))`));
    const beforeTuck = await snapshot();
    await pressButton("#setiHand [data-seti-act='choose']", phone);
    await pressButton("#setiHand .seti-card .seti-mask .seti-primary", phone, false);
    await waitFor(`window.setiDebug.snapshot().revision > ${beforeTuck.revision}`, 15000, "tuck to go through");
    check("confirming the tuck sends the choice", (await snapshot()).revision > beforeTuck.revision);

    // Help / Explain / Hint / floating tip.
    await pressButton("#setiHelpBtn", phone);
    check("Help opens with tabs", await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="seti"][open]')) && document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]").length >= 7`));
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone, false);
    check("Help switches to English", await evaluate(`document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("How you win") && document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("main action")`));
    await shot("help-en");
    await escapeKey();
    check("Escape closes Help", !(await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="seti"][open]'))`)));

    await pressButton(`#setiTabs [data-seti-tab-id="cards"]`, phone, false);
    await pressButton("#setiExplainBtn", phone);
    check("Explain mode turns on with a question-mark cursor on explained elements", await evaluate(`document.body.classList.contains("obg-explaining") && getComputedStyle(document.querySelector("#setiHand .seti-card-cost")).cursor === "help"`));
    // "Runs nothing" is judged on my own state only (card names and resource amounts):
    // a bot acting in the background can bump the shared revision and make action buttons
    // appear or disappear, but it can never change my hand, my resources or open a mask.
    const myState = () => evaluate(`(() => { const snap = window.setiDebug.snapshot(); return JSON.stringify({ hand: Array.from(document.querySelectorAll("#setiHand .seti-card-name")).map((n) => n.textContent), resources: Array.from(document.querySelectorAll("#setiResources [data-seti-res]")).map((n) => n.textContent), mask: snap.mask, inFlight: snap.inFlight }); })()`);
    // Prefer a real action button so the tap would have acted if Explain mode did not swallow it.
    // The point is captured once and pressed by coordinates, because a bot move may re-render the hand.
    const explainTarget = await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll("#setiHand [data-seti-act='play_card']")).find((n) => n.getClientRects().length > 0);
      const node = btn || document.querySelector("#setiHand .seti-card");
      if (!node) return null;
      node.scrollIntoView({ block: "center" });
      const r = node.getBoundingClientRect();
      return { kind: btn ? "action-button" : "card", x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, key: node.closest("[data-seti-explain]")?.getAttribute("data-seti-explain") || "", explaining: document.body.classList.contains("obg-explaining") };
    })()`);
    const beforeExplainTap = await myState();
    if (explainTarget) {
      await sleep(150);
      if (!explainTarget.explaining) await evaluate(`document.getElementById("setiExplainBtn").click()`);
      await press(explainTarget.x, explainTarget.y, phone);
      await sleep(350);
    }
    const afterExplainTap = await myState();
    const explainTapState = await evaluate(`(() => { const d = document.querySelector("dialog.obg-explain-dialog[open]"); return { dialog: Boolean(d), len: d ? d.querySelector(".obg-explain-text").textContent.length : 0, explaining: document.body.classList.contains("obg-explaining") }; })()`);
    check("tapping an element in Explain mode opens its explanation and runs nothing", Boolean(explainTarget) && explainTapState.dialog && explainTapState.len > 10 && beforeExplainTap === afterExplainTap, JSON.stringify({ target: explainTarget, ...explainTapState, before: beforeExplainTap, after: afterExplainTap }));
    await shot("explain");
    await escapeKey();
    check("Escape closes the explanation", !(await evaluate(`Boolean(document.querySelector("dialog.obg-explain-dialog[open]"))`)));

    // Explain must cover both what the element does and what its content means.
    // Explain mode swallows presses (by design), and the tab bar must be on screen
    // for the tap to land, so leave Explain mode and scroll to the top first.
    const gotoTab = async (tab) => {
      await evaluate(`(() => { if (document.body.classList.contains("obg-explaining")) document.getElementById("setiExplainBtn").click(); window.scrollTo(0, 0); return true; })()`);
      await sleep(150);
      await pressButton(`#setiTabs [data-seti-tab-id="${tab}"]`, phone, true);
      await evaluate("window.scrollTo(0, 0)");
    };
    const domText = (selector) => evaluate(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); return n ? n.textContent.trim() : ""; })()`);
    const explainTextOf = async (selector) => {
      await evaluate(`(() => { if (!document.body.classList.contains("obg-explaining")) document.getElementById("setiExplainBtn").click(); return true; })()`);
      await sleep(150);
      const rect = await rectOf(selector, true);
      if (!rect) { await escapeKey(); return null; }
      await press(rect.x, rect.y, phone);
      await sleep(350);
      const text = await evaluate(`(() => { const d = document.querySelector("dialog.obg-explain-dialog[open]"); return d ? d.querySelector(".obg-explain-text").textContent : ""; })()`);
      await escapeKey();
      await sleep(150);
      return text;
    };

    await gotoTab("cards");
    const rowEffect = await domText("#setiRow .seti-card .seti-card-effect");
    const rowExplain = await explainTextOf("#setiRow .seti-card .seti-card-effect");
    check("Explain on a row card explains the row's purpose and this card's cost, effect and sectors", Boolean(rowExplain) && rowExplain.includes("row") && rowExplain.includes("Cost:") && rowExplain.includes("Effect:") && rowExplain.includes("Sectors on the card") && rowExplain.includes(rowEffect), JSON.stringify({ len: rowExplain && rowExplain.length, head: rowExplain && rowExplain.slice(0, 90) }));
    const handEffect = await domText("#setiHand .seti-card .seti-card-effect");
    const handExplain = await explainTextOf("#setiHand .seti-card .seti-card-effect");
    check("Explain on a hand card explains Play vs Free and this card's content", Boolean(handExplain) && handExplain.includes("main action") && handExplain.includes("free action") && handExplain.includes(handEffect), JSON.stringify({ len: handExplain && handExplain.length }));
    const creditExplain = await explainTextOf('#setiResources [data-seti-res="credits"]');
    check("Explain on a resource chip gives the meaning and your current amount", Boolean(creditExplain) && creditExplain.includes("Credits") && creditExplain.includes("You have"), JSON.stringify({ text: creditExplain && creditExplain.slice(0, 80) }));

    await gotoTab("board");
    const starName = await domText("#setiSectors .seti-sector .seti-sector-name");
    const sectorExplainText = await explainTextOf("#setiSectors .seti-sector .seti-sector-name");
    check("Explain on a sector covers how sectors score and this sector's state", Boolean(sectorExplainText) && sectorExplainText.includes(starName) && sectorExplainText.includes("signals") && sectorExplainText.includes("Reward when full"), JSON.stringify({ len: sectorExplainText && sectorExplainText.length, head: sectorExplainText && sectorExplainText.slice(0, 90) }));
    const planetName = await domText("#setiPlanets .seti-planet .seti-planet-head");
    const planetExplainText = await explainTextOf("#setiPlanets .seti-planet .seti-planet-head");
    check("Explain on a planet covers orbit and landing rewards plus the current state", Boolean(planetExplainText) && planetExplainText.includes("Orbit reward") && planetExplainText.includes("Land reward") && planetExplainText.includes("probe"), JSON.stringify({ len: planetExplainText && planetExplainText.length, planet: planetName }));
    const cellExplainText = await explainTextOf("#setiBoard .seti-cell");
    check("Explain on a board space covers movement and what sits on the space", Boolean(cellExplainText) && cellExplainText.includes("disc") && cellExplainText.includes("rotate"), JSON.stringify({ len: cellExplainText && cellExplainText.length }));

    await gotoTab("lab");
    const techName = await domText("#setiTechs .seti-tech .seti-tech-head span");
    const techExplainText = await explainTextOf("#setiTechs .seti-tech .seti-tech-desc");
    check("Explain on a technology covers Research and this tile's effect and owners", Boolean(techExplainText) && techExplainText.includes("Research") && techExplainText.includes(techName), JSON.stringify({ len: techExplainText && techExplainText.length, tech: techName }));
    const alienExplainText = await explainTextOf("#setiAliens .seti-alien .seti-tech-desc");
    check("Explain on an alien board covers discovery spaces and the reveal", Boolean(alienExplainText) && alienExplainText.includes("discovery") && alienExplainText.includes("life trace"), JSON.stringify({ len: alienExplainText && alienExplainText.length }));
    const goldName = await domText("#setiGold .seti-gold-tile .seti-tech-head span");
    const goldExplainText = await explainTextOf("#setiGold .seti-gold-tile .seti-tech-desc");
    check("Explain on a gold tile covers the milestone rule and this tile's condition", Boolean(goldExplainText) && goldExplainText.includes("Gold scoring tile") && goldExplainText.includes(goldName), JSON.stringify({ len: goldExplainText && goldExplainText.length, gold: goldName }));
    const compExplainText = await explainTextOf('#setiComputer [data-seti-comp="0:top"]');
    check("Explain on a computer slot covers Place data, the slot reward and Analyze", Boolean(compExplainText) && compExplainText.includes("Place data") && compExplainText.includes("Analyze"), JSON.stringify({ len: compExplainText && compExplainText.length }));

    await gotoTab("players");
    const playerExplainText = await explainTextOf("#setiPlayers .seti-player .seti-player-head");
    check("Explain on a player panel covers every listed number", Boolean(playerExplainText) && playerExplainText.includes("Points") && playerExplainText.includes("Publicity") && /life traces?/i.test(playerExplainText), JSON.stringify({ len: playerExplainText && playerExplainText.length }));

    const tabExplainText = await explainTextOf('#setiTabs [data-seti-tab-id="lab"]');
    check("Explain on a tab says what can be done there", Boolean(tabExplainText) && tabExplainText.includes("Lab tab") && tabExplainText.includes("technologies"), JSON.stringify({ text: tabExplainText && tabExplainText.slice(0, 80) }));

    let actionExplainText = null;
    for (const tab of ["cards", "board", "lab"]) {
      await gotoTab(tab);
      const selector = await evaluate(`(() => { const n = Array.from(document.querySelectorAll("#setiPanel [data-seti-act]")).find((node) => node.getClientRects().length > 0 && (node.getAttribute("data-seti-explain") || "").includes("@")); return n ? "#" + n.id + (n.id ? "" : "") : null; })()`);
      const anyKey = await evaluate(`(() => { const n = Array.from(document.querySelectorAll("#setiPanel [data-seti-act]")).find((node) => node.getClientRects().length > 0 && (node.getAttribute("data-seti-explain") || "").includes("@")); if (!n) return null; n.setAttribute("data-seti-probe", "1"); return n.getAttribute("data-seti-explain"); })()`);
      if (anyKey) {
        actionExplainText = await explainTextOf("#setiPanel [data-seti-probe='1']");
        break;
      }
    }
    check("Explain on an action button covers the action and the element it applies to", Boolean(actionExplainText) && actionExplainText.includes("Applies to:") && actionExplainText.length > 120, JSON.stringify({ len: actionExplainText && actionExplainText.length, head: actionExplainText && actionExplainText.slice(0, 120) }));

    await pressButton("#setiHintBtn", phone);
    check("Hint opens with a priority and a reason", await evaluate(`(() => { const d = document.querySelector('dialog.obg-hint-dialog[data-obg-hint-game="seti"][open]'); return Boolean(d) && d.querySelector(".seti-hint-priority") && d.querySelector(".seti-hint-text").textContent.length > 10; })()`));
    const hintEn = await evaluate(`(() => { const d = document.querySelector('dialog.obg-hint-dialog[open]'); d.querySelector('[data-obg-help-lang="en"]').click(); return d.querySelector(".seti-hint-text").textContent; })()`);
    const hintZh = await evaluate(`(() => { const d = document.querySelector('dialog.obg-hint-dialog[open]'); d.querySelector('[data-obg-help-lang="zh"]').click(); return d.querySelector(".seti-hint-text").textContent; })()`);
    check("Hint is bilingual", hintEn.length > 10 && hintZh.length > 6 && hintEn !== hintZh && /\p{Script=Han}/u.test(hintZh), JSON.stringify({ en: hintEn.slice(0, 60), zh: hintZh.slice(0, 40) }));
    await evaluate(`document.querySelector('dialog.obg-hint-dialog[open] [data-obg-help-lang="en"]').click()`);
    await shot("hint");
    await escapeKey();

    await pressButton("#setiHand .seti-card-cost", phone);
    check("tapping a passive icon shows a floating tip", await evaluate(`(() => { const t = document.getElementById("setiTooltip"); return Boolean(t) && !t.classList.contains("hidden") && t.textContent.length > 4; })()`));
    await sleep(3400);
    check("the floating tip disappears after 3 seconds", await evaluate(`document.getElementById("setiTooltip").classList.contains("hidden")`));

    // A scroll gesture must never act, and desktop hover shows the same tip.
    await pressButton(`#setiTabs [data-seti-tab-id="cards"]`, phone, false);
    const dragTarget = await rectOf("#setiHand .seti-card-cost", true);
    const revBeforeDrag = (await snapshot()).revision;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: dragTarget.x, y: dragTarget.y, id: 2 }] });
    for (let step = 1; step <= 6; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: dragTarget.x, y: dragTarget.y + step * 12, id: 2 }] });
      await sleep(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(350);
    const afterDrag = await snapshot();
    check("a scroll gesture over the hand acts on nothing and shows no tip", afterDrag.mask === null && (afterDrag.revision === revBeforeDrag || afterDrag.activePlayer !== afterDrag.you) && await evaluate(`document.getElementById("setiTooltip").classList.contains("hidden")`));
    await setViewport(VIEWPORTS[2]);
    const hoverTarget = await rectOf("#setiHand .seti-card-cost", true);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: hoverTarget.x, y: hoverTarget.y });
    await sleep(300);
    check("hovering a passive icon on desktop shows a floating tip", await evaluate(`(() => { const t = document.getElementById("setiTooltip"); return !t.classList.contains("hidden") && t.textContent.length > 4; })()`));
    await shot("desktop-hover-tip");
    await setViewport(phone);

    // In-place confirm for a main action.
    const waitMyTurn = async (timeout) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const snap = await snapshot();
        if (snap.activePlayer === snap.you && !snap.pending && snap.legal.length) return snap;
        await sleep(250);
      }
      throw new Error("timeout waiting for my turn");
    };
    await waitMyTurn(60000);
    let actionSel = null;
    for (const tab of ["board", "cards", "lab"]) {
      await pressButton(`#setiTabs [data-seti-tab-id="${tab}"]`, phone, false);
      actionSel = await evaluate(`(() => {
        const candidates = ["#setiProbes [data-seti-act='launch']", "#setiPlanets [data-seti-act='orbit']", "#setiPlanets [data-seti-act='land']", "#setiScanBtn", "#setiHand [data-seti-act='play_card']", "#setiTechs [data-seti-act='research']", "#setiComputer [data-seti-act='analyze']"];
        return candidates.find((s) => { const n = document.querySelector(s); return n && n.getClientRects().length > 0 && n.getAttribute("aria-disabled") !== "true"; }) || null;
      })()`);
      if (actionSel) break;
    }
    check("a main action is available on its own board section", Boolean(actionSel), String(actionSel));
    if (actionSel) {
      const before = await snapshot();
      await pressButton(actionSel, phone);
      const maskInfo = await evaluate(`(() => { const m = document.querySelector("#setiPanel .seti-mask"); if (!m) return null; const host = m.parentElement; return { title: m.querySelector(".seti-mask-title").textContent, host: host.id || host.className, buttons: Array.from(m.querySelectorAll("button")).map((b) => b.textContent) }; })()`);
      check("tapping the action opens an in-place confirm mask with Confirm and Cancel", Boolean(maskInfo) && maskInfo.buttons.length === 2 && maskInfo.buttons.includes("Cancel"), JSON.stringify(maskInfo));
      check("tapping an interactive control shows no floating tip", await evaluate(`document.getElementById("setiTooltip").classList.contains("hidden")`));
      await shot("phone-action-mask");
      await pressButton("#setiPanel .seti-mask .seti-btn:not(.seti-primary)", phone, false);
      check("Cancel closes the action mask without acting", (await snapshot()).mask === null && (await snapshot()).revision === before.revision);
    }

    // Play through the round: the results panel pauses until everyone confirms.
    const autoPlay = async (until, timeout, autoConfirm) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const snap = await snapshot();
        if (until(snap)) return snap;
        if (snap.stage === "round_end" || snap.stage === "final_review") {
          if (autoConfirm) {
            await evaluate(`(() => { window.setiDebug.openReview(); const b = document.querySelector("#setiReview .seti-review-foot .seti-primary"); if (b) b.click(); return true; })()`);
          }
          await sleep(400);
          continue;
        }
        if (snap.pending && snap.pending.mine) {
          await evaluate(`(() => {
            const pick = document.querySelector("#setiPanel [data-seti-act='choose']:not([data-seti-skip])") || document.querySelector("#setiPanel [data-seti-act='skip']") || document.querySelector("#setiPanel [data-seti-act='choose']");
            if (!pick) return false;
            pick.click();
            const confirm = document.querySelector("#setiPanel .seti-mask .seti-primary");
            if (!confirm) return false;
            confirm.click();
            return true;
          })()`);
          await sleep(500);
          continue;
        }
        if (snap.activePlayer === snap.you && snap.legal.length) {
          await evaluate(`(() => {
            const pass = document.querySelector("#setiTurnActions .seti-warn");
            const end = document.querySelector("#setiTurnActions .seti-primary");
            if (pass) pass.click(); else if (end) end.click();
            return true;
          })()`);
          await sleep(500);
          continue;
        }
        await sleep(250);
      }
      throw new Error("timeout in autoPlay");
    };

    const roundEnd = await autoPlay((snap) => snap.stage === "round_end", 240000, false);
    await evaluate("window.setiDebug.openReview()");
    check("the round ends with a results panel and a Next Round button", roundEnd.stage === "round_end" && await evaluate(`Boolean(document.getElementById("setiReview").open) && document.querySelector("#setiReview .seti-review-foot").textContent.includes("Next Round")`));
    check("the round stays paused until every player confirms", await evaluate(`new Promise((resolve) => setTimeout(() => resolve(window.setiDebug.snapshot().stage === "round_end"), 900))`));
    check("Play Again is not offered between rounds", await evaluate(`!document.querySelector("#setiReview .seti-review-foot").textContent.includes("Play Again")`));
    const roundFit = await evaluate(`(() => {
      const d = document.getElementById("setiReview");
      const clipped = Array.from(d.querySelectorAll("th, td")).filter((n) => n.scrollWidth > n.clientWidth + 1);
      return { overflow: d.scrollWidth > d.clientWidth + 1, clipped: clipped.map((n) => n.textContent.trim().slice(0, 20)), headers: d.querySelectorAll(".seti-grid thead th").length };
    })()`);
    check("the round summary table fits the dialog at 390px", roundFit.headers === 3 && !roundFit.overflow && roundFit.clipped.length === 0, JSON.stringify(roundFit));
    await shot("phone-round-end");
    const nextRound = await autoPlay((snap) => snap.round === 2 && snap.stage === "playing" && !snap.pending, 120000, true);
    check("the next round starts after everyone confirms", nextRound.round === 2);

    const finalReview = await autoPlay((snap) => snap.stage === "final_review", 480000, true);
    await evaluate("window.setiDebug.openReview()");
    check("final scoring lists every player's point sources", finalReview.stage === "final_review" && await evaluate(`document.querySelectorAll("#setiReview .seti-grid tbody tr").length === 2 && document.querySelectorAll("#setiReview details").length === 2 && document.querySelector("#setiReview .seti-review-body").textContent.includes("End-game cards and gold tiles")`));
    check("Play Again stays hidden until everyone confirms the final results", await evaluate(`document.querySelector("#setiReview .seti-review-foot").textContent.includes("Confirm results") && !document.querySelector("#setiReview .seti-review-foot").textContent.includes("Play Again")`));
    for (const vp of [VIEWPORTS[0], VIEWPORTS[1]]) {
      await setViewport(vp);
      const finalFit = await evaluate(`(() => {
        const d = document.getElementById("setiReview");
        const clipped = Array.from(d.querySelectorAll("th, td")).filter((n) => n.scrollWidth > n.clientWidth + 1);
        return { overflow: d.scrollWidth > d.clientWidth + 1, clipped: clipped.map((n) => n.textContent.trim().slice(0, 20)), headers: d.querySelectorAll(".seti-grid thead th").length };
      })()`);
      check(vp.name + " · final scoring table fits the dialog without clipped columns", finalFit.headers === 4 && !finalFit.overflow && finalFit.clipped.length === 0, JSON.stringify(finalFit));
      await shot("final-review-" + vp.name);
    }
    await setViewport(phone);
    await shot("phone-final-review");
    const finished = await autoPlay((snap) => snap.gameOver, 120000, true);
    await evaluate("window.setiDebug.openReview()");
    check("Play Again appears once everyone has confirmed", finished.gameOver && await evaluate(`document.querySelector("#setiReview .seti-review-foot").textContent.includes("Play Again")`));
    await shot("phone-game-over");
    await pressButton("#setiReview .seti-review-foot .seti-primary", phone, false);
    await waitFor(`window.setiDebug.snapshot().stage === "setup" && window.setiDebug.snapshot().round === 1 && !window.setiDebug.snapshot().gameOver`, 30000, "play again");
    check("Play Again starts a fresh game and closes the results panel", await evaluate(`window.setiDebug.snapshot().stage === "setup" && window.setiDebug.snapshot().players.length === 2 && currentRoomState.status === "in_game" && !document.getElementById("setiReview").open`));

    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      const box = await layout();
      check(vp.name + " · final state has no horizontal overflow", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
      await shot("final-" + vp.name);
    }
    check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  } finally {
    cdp.close();
    chrome.child.kill();
  }
  const failed = results.filter((entry) => !entry.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    failed.forEach((entry) => console.log("FAILED: " + entry.name + (entry.detail ? " · " + entry.detail : "")));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
