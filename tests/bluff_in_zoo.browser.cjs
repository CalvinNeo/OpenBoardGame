"use strict";
// Browser acceptance for Bluff in Zoo (动物园吹牛).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8793 node tests/bluff_in_zoo.browser.cjs
//
// Screenshots and annotation boxes are written to tmp/bluff_in_zoo/.
//
// Input note: in headless Chrome a real Escape key press while no dialog is
// open leaves the touch pipeline unresponsive (mouse input keeps working), so
// the "Escape cancels a selection" check uses a synthetic keydown here. The
// real key is exercised with dialogs and at the very end on the mouse path.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8793";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "bluff_in_zoo");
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "bluff-in-zoo-chrome-"));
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
          const timer = setTimeout(() => {
            pending.delete(id);
            fail(new Error("CDP timeout: " + method));
          }, 20000);
          pending.set(id, {
            ok: (value) => { clearTimeout(timer); ok(value); },
            fail: (error) => { clearTimeout(timer); fail(error); },
            method: method,
          });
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
  const snapshot = () => evaluate("lastGameStatePayload ? lastGameStatePayload.view : null");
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
    let rect = await rectOf(selector, scroll !== false);
    if (!rect) return null;
    const height = await evaluate("window.innerHeight");
    const width = await evaluate("window.innerWidth");
    if (rect.y < 0 || rect.y > height || rect.x < 0 || rect.x > width) {
      rect = await rectOf(selector, true);
      if (!rect || rect.y < 0 || rect.y > height || rect.x < 0 || rect.x > width) {
        throw new Error("target is off screen: " + selector + " at " + Math.round(rect.x) + "," + Math.round(rect.y));
      }
    }
    await press(rect.x, rect.y, vp);
    await sleep(220);
    return rect;
  };
  const pressText = async (selector, text, vp) => {
    const found = await evaluate(`(() => {
      document.querySelectorAll("[data-biz-test-press]").forEach((node) => node.removeAttribute("data-biz-test-press"));
      const node = Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find((entry) => entry.textContent.trim().includes(${JSON.stringify(text)}) && !entry.disabled);
      if (!node) return false;
      node.setAttribute("data-biz-test-press", "1");
      return true;
    })()`);
    if (!found) return null;
    const rect = await pressButton('[data-biz-test-press="1"]', vp);
    await evaluate(`document.querySelectorAll("[data-biz-test-press]").forEach((node) => node.removeAttribute("data-biz-test-press"))`);
    return rect;
  };
  const escapeKey = async () => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(250);
  };
  const syntheticEscape = async () => {
    await evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }))`);
    await sleep(200);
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
    const panel = document.getElementById("bluffInZooPanel");
    const textNodes = Array.from(panel.querySelectorAll(".biz-player-name, .biz-player-meta, .biz-card-name, .biz-card-qty, .biz-card-owner, .biz-chip, .biz-claim-main, .biz-status span, .biz-caption, .biz-result-head, .biz-reveal-note, .biz-reveal-count, .biz-final-name, .biz-final-count, .biz-final-tag, .biz-range, .biz-preview, .biz-composer-head, #bluffInZooPanel button")).filter(visible);
    const spills = textNodes.filter((node) => {
      const style = getComputedStyle(node);
      return style.overflow === "visible" && (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1);
    });
    const outside = Array.from(panel.querySelectorAll("*")).filter(visible).map(rect).filter((box) => box.width > 0 && (box.right > window.innerWidth + 1 || box.left < -1));
    const sections = Array.from(panel.querySelectorAll(":scope > #bluffInZooTable > .biz-status, :scope > #bluffInZooTable > section")).filter(visible).map(rect);
    const clipped = Array.from(panel.querySelectorAll(".biz-card, .biz-player, .biz-chip, .biz-reveal-item, .biz-final-row")).filter(visible).filter((node) => node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1);
    const truncated = Array.from(panel.querySelectorAll(".biz-player-name, .biz-card-name, .biz-player-meta, .biz-tag")).filter(visible).filter((node) => node.scrollWidth > node.clientWidth + 1);
    const table = document.getElementById("bluffInZooTable");
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      panel: rect(panel),
      table: rect(table),
      status: rect(document.querySelector("#bluffInZooTable .biz-status")),
      hand: rect(document.getElementById("bluffInZooHandSection")),
      claim: rect(document.getElementById("bluffInZooClaim")),
      pile: rect(document.getElementById("bluffInZooPile")),
      players: Array.from(document.querySelectorAll("#bluffInZooPlayers .biz-player")).map(rect),
      cards: Array.from(document.querySelectorAll("#bluffInZooHand .biz-card")).map(rect),
      pileCards: Array.from(document.querySelectorAll("#bluffInZooPile .biz-card")).map(rect),
      sections: sections,
      clipped: clipped.map((node) => node.className + ":" + node.textContent.slice(0, 30)),
      truncated: truncated.map((node) => node.className + ":" + node.textContent.slice(0, 30)),
      spills: spills.map((node) => node.className + ":" + node.textContent.slice(0, 30)),
      outside: outside.length,
      frameCount: panel.querySelectorAll(":scope > #bluffInZooTable > .biz-frame, :scope > .biz-frame").length,
    };
  })()`);

  const advance = async (vp, timeout) => {
    const deadline = Date.now() + (timeout || 60000);
    while (Date.now() < deadline) {
      const view = await snapshot();
      if (!view) {
        await sleep(150);
        continue;
      }
      if (view.game_over) return view;
      if (view.phase === "review") {
        if (view.legal_actions.includes("continue")) await pressText("#bluffInZooResult button", "Next Round", vp);
        else await sleep(200);
        continue;
      }
      if (view.phase === "final_review") {
        if (view.legal_actions.includes("confirm")) await pressText("#bluffInZooFinal button", "Confirm results", vp);
        else await sleep(200);
        continue;
      }
      if (view.legal_actions.length) return view;
      await sleep(200);
    }
    throw new Error("timeout waiting for my decision");
  };
  const composerOpen = () => evaluate(`!document.getElementById("bluffInZooComposer").classList.contains("hidden")`);
  const captureBoxes = async (name, selectors) => {
    const boxes = {};
    for (const [key, selector] of Object.entries(selectors)) {
      boxes[key] = await evaluate(`(() => {
        const node = document.querySelector(${JSON.stringify(selector)});
        if (!node) return null;
        const r = node.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      })()`);
    }
    fs.writeFileSync(path.join(OUT, name + ".json"), JSON.stringify({ viewport: { width: 390, height: 844, scale: 2 }, boxes: boxes }, null, 2));
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate("fetch('/api/games?compact=true').then((r) => r.json()).then((data) => { const g = data.games.find((x) => x.game_id === 'bluff_in_zoo'); return g ? { name: g.name, zh: g.name_zh, ai: g.has_strategic_ai, min: g.min_players, max: g.max_players } : null; })");
    check("Select Game catalog lists Bluff in Zoo with a strategic AI mark", catalog && catalog.name === "Bluff in Zoo" && catalog.zh === "动物园吹牛" && catalog.ai === true && catalog.min === 2 && catalog.max === 6, JSON.stringify(catalog));

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "bluff_in_zoo", config: { mode: "full", penalty_limit: 20 } })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'bluff_in_zoo' && currentRoomState.status === 'lobby'", 10000, "room");
    check("the deck and penalty limit live in Room Control before the start", await evaluate(`(() => {
      const box = document.getElementById("bluffInZooConfigBox");
      const panel = document.getElementById("bluffInZooPanel");
      const room = document.getElementById("roomPanel");
      return !box.classList.contains("hidden") && room.contains(box) && !panel.contains(box) && box.querySelectorAll("select, input").length === 3;
    })()`));
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 1' })");
    await evaluate("void socket.emit('room:add_bot', { name: 'Bot 2' })");
    await waitFor("currentRoomState.players.length === 3", 10000, "three players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor(`!document.getElementById("bluffInZooTable").classList.contains("hidden") && lastGameStatePayload && lastGameStatePayload.view.players.length === 3`, 30000, "bluff in zoo table");
    check("the game panel shows the themed title", await evaluate(`document.querySelector(".game-panel").dataset.gameTheme === "bluff_in_zoo" && document.querySelector(".game-panel-title h2").textContent.includes("动物园吹牛")`));
    check("Hint sits left of Help", await evaluate(`(() => {
      const hint = document.getElementById("bluffInZooHintBtn").getBoundingClientRect();
      const help = document.getElementById("bluffInZooHelpBtn").getBoundingClientRect();
      return hint.right <= help.left + 1 && Math.abs(hint.top - help.top) < 4;
    })()`));
    check("the setup controls are hidden once the game starts", await evaluate(`document.getElementById("bluffInZooConfigBox").classList.contains("hidden")`));
    check("the table shows three players and a private five-card hand", await evaluate(`document.querySelectorAll("#bluffInZooPlayers .biz-player").length === 3 && document.querySelectorAll("#bluffInZooHand .biz-hand-card").length === 5`));
    check("players are told apart by shape, colour and full name", await evaluate(`(() => {
      const rows = Array.from(document.querySelectorAll("#bluffInZooPlayers .biz-player"));
      const marks = rows.map((row) => row.querySelector(".biz-marker").textContent + "|" + row.querySelector(".biz-marker").style.color);
      const names = rows.map((row) => row.querySelector(".biz-player-name").textContent.trim());
      return new Set(marks).size === 3 && names.every((name) => name.length > 0) && new Set(names).size === 3;
    })()`));
    check("the board is laid out directly in the game panel", await evaluate(`(() => {
      const panel = document.getElementById("bluffInZooPanel");
      return document.getElementById("bluffInZooTable").parentElement === panel && panel.children.length === 3;
    })()`));
    await evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
    await sleep(300);

    await advance({ mobile: false }, 40000);
    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      await advance(vp, 40000);
      await evaluate("window.scrollTo(0, 0)");
      const box = await layout();
      check(vp.name + " · no horizontal overflow", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
      check(vp.name + " · nothing sticks out of the screen", box.outside === 0, box.outside + " boxes outside");
      check(vp.name + " · no label spills out of its box", box.spills.length === 0, box.spills.slice(0, 4).join(" | "));
      check(vp.name + " · no card or chip is clipped", box.clipped.length === 0, box.clipped.slice(0, 3).join(" | "));
      check(vp.name + " · names and counts are not cut off", box.truncated.length === 0, box.truncated.slice(0, 4).join(" | "));
      check(vp.name + " · board sections do not overlap", box.sections.length >= 4 && !anyOverlap(box.sections), box.sections.length + " sections");
      check(vp.name + " · player rows do not overlap", box.players.length === 3 && !anyOverlap(box.players));
      check(vp.name + " · hand cards do not overlap and are finger sized", box.cards.length >= 4 && !anyOverlap(box.cards) && box.cards.every((card) => card.width >= 44 && card.height >= 56), box.cards.map((card) => Math.round(card.width) + "x" + Math.round(card.height)).join(" "));
      check(vp.name + " · the board starts on the first screen", box.status.top < box.innerHeight && box.players[0].top < box.innerHeight, "status " + Math.round(box.status.top) + ", players " + Math.round(box.players[0].top));
      check(vp.name + " · the hand fits on the first screen", box.hand.bottom <= box.innerHeight, "hand bottom " + Math.round(box.hand.bottom) + " of " + box.innerHeight);
      check(vp.name + " · the table uses the available width", box.table.width >= Math.min(box.innerWidth - 32, 1100) * 0.85, Math.round(box.table.width) + " of " + box.innerWidth);
      console.log("INFO " + vp.name + " · table height " + Math.round(box.table.height) + " vs viewport " + box.innerHeight + ", hand bottom " + Math.round(box.hand.bottom));
      await shot("layout-" + vp.name);
    }

    const phone = VIEWPORTS[1];
    await setViewport(phone);
    await advance(phone, 40000);
    let before = await snapshot();

    // Selecting a hand card opens the claim builder in place.
    await pressButton("#bluffInZooHand .biz-hand-card", phone);
    check("tapping a hand card opens the claim builder", (await composerOpen()) && (await evaluate(`document.querySelectorAll("#bluffInZooHand .biz-hand-card[aria-pressed='true']").length === 1`)));
    check("the claim builder starts at the smallest legal claim", await evaluate(`document.querySelector("#bluffInZooComposer output").textContent === String(${before.claim_limits.play.min})`));
    check("only legal animals can be named", await evaluate(`(() => {
      const enabled = Array.from(document.querySelectorAll("#bluffInZooComposer [data-biz-animal]:not([disabled])")).length;
      return enabled >= 1 && enabled <= 5;
    })()`));
    await shot("phone-composer");
    await captureBoxes("help_turn", {
      selected: "#bluffInZooHand .biz-hand-card[aria-pressed='true']",
      stepper: "#bluffInZooComposer .biz-stepper",
      animals: "#bluffInZooComposer .biz-animals",
      submit: "#bluffInZooComposer [data-biz-submit]",
      cancel: "#bluffInZooComposer [data-biz-cancel]",
    });
    await pressButton("#bluffInZooStatus", phone);
    check("tapping empty table space cancels the choice", !(await composerOpen()));
    await pressButton("#bluffInZooHand .biz-hand-card", phone);
    await syntheticEscape();
    check("Escape cancels the choice", !(await composerOpen()));
    await pressButton("#bluffInZooHand .biz-hand-card", phone);
    await pressButton("#bluffInZooComposer [data-biz-cancel]", phone);
    check("Cancel closes the claim builder without acting", !(await composerOpen()) && (await snapshot()).revision === before.revision);
    check("no Clear Selection button exists", (await evaluate(`!Array.from(document.querySelectorAll("#bluffInZooPanel button")).some((node) => /clear selection/i.test(node.textContent))`)) === true);

    // A drag that ends on the same card must not select it.
    const card = await rectOf("#bluffInZooHand .biz-hand-card", true);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: card.x, y: card.y, id: 1 }] });
    await sleep(40);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: card.x + 14, y: card.y + 14, id: 1 }] });
    await sleep(40);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(250);
    check("a moving touch does not select a card", !(await composerOpen()) && (await snapshot()).revision === before.revision);

    // Play a card face down.
    await pressButton("#bluffInZooHand .biz-hand-card", phone);
    await pressButton("#bluffInZooComposer [data-biz-animal]:not([disabled])", phone);
    await pressButton("#bluffInZooComposer [data-biz-submit]", phone);
    await waitFor(`lastGameStatePayload.view.revision > ${before.revision}`, 15000, "play to go through");
    let snap = await snapshot();
    // A bot may act, or call the claim, before the next read, so compare only my own cards and claims.
    const pileEntries = (view) => (view.phase === "playing" ? (view.pile || []) : (view.last_result?.cards || []));
    const claimEntries = (view) => (view.phase === "playing" ? view.claims : (view.last_result?.claims || []));
    const myPileCards = (view) => pileEntries(view).filter((entry) => entry.player_id === view.you).length;
    const myDeckCards = (view) => pileEntries(view).filter((entry) => entry.player_id === view.you && entry.source === "deck").length;
    const myClaims = (view, source) => claimEntries(view).filter((claim) => claim.player_id === view.you && claim.source === source).length;
    check("playing a card adds it to the sightings pile", myPileCards(snap) === myPileCards(before) + 1 && snap.hand.length === before.hand.length - 1,
      "phase " + snap.phase + " my pile cards " + myPileCards(snap) + ", hand " + snap.hand.length);
    if (snap.phase === "playing") {
      const myCount = snap.pile.filter((entry) => entry.player_id === snap.you).length;
      check("my own pile card shows its face while others stay face down", await evaluate(`(() => {
        const mine = document.querySelectorAll("#bluffInZooPile .biz-card.is-face").length;
        const backs = document.querySelectorAll("#bluffInZooPile .biz-card.is-back").length;
        return mine === ${myCount} && mine + backs === ${snap.pile_count};
      })()`));
    } else {
      check("a call reveals every pile card face up", await evaluate(`document.querySelectorAll("#bluffInZooResult .biz-reveal-item .biz-card.is-face").length === ${snap.last_result.cards.length}`));
    }

    // Raise with no card.
    snap = await advance(phone, 40000);
    before = snap;
    await pressText("#bluffInZooClaim button", "Raise with no card", phone);
    check("Raise with no card opens the builder without a card", (await composerOpen()) && (await evaluate(`document.querySelector("#bluffInZooComposer .biz-composer-head").textContent.includes("Raise with no card")`)));
    await pressButton("#bluffInZooComposer [data-biz-submit]", phone);
    await waitFor(`lastGameStatePayload.view.revision > ${before.revision}`, 15000, "raise to go through");
    snap = await snapshot();
    check("raising adds no card to the pile", myPileCards(snap) === myPileCards(before) && myClaims(snap, "none") === myClaims(before, "none") + 1,
      "phase " + snap.phase + " my pile cards " + myPileCards(snap) + " raise claims " + myClaims(snap, "none"));

    // Draw a card and play it.
    snap = await advance(phone, 40000);
    before = snap;
    if (before.legal_actions.includes("draw")) {
      await pressText("#bluffInZooClaim button", "Draw a card", phone);
      await waitFor(`lastGameStatePayload.view.drawn !== null`, 15000, "drawn card");
      check("the drawn card is private and must be played at once", await evaluate(`document.querySelectorAll("#bluffInZooHand .biz-card.is-drawn").length === 1 && !document.querySelector("#bluffInZooComposer [data-biz-cancel]") && document.querySelector("#bluffInZooComposer [data-biz-submit]") !== null`));
      await shot("phone-drawn");
      await pressButton("#bluffInZooComposer [data-biz-submit]", phone);
      await waitFor(`lastGameStatePayload.view.revision > ${before.revision}`, 15000, "drawn card to go through");
      snap = await snapshot();
      check("the drawn card joins the pile", snap.drawn === null && myPileCards(snap) === myPileCards(before) + 1 && myDeckCards(snap) === myDeckCards(before) + 1,
        "phase " + snap.phase + " my pile cards " + myPileCards(snap) + " deck cards " + myDeckCards(snap));
    }

    // Help / Explain / Hint / tooltip.
    await advance(phone, 40000);
    snap = await snapshot();
    if (snap.pile_count >= 2 && snap.last_claim) {
      await evaluate("window.scrollTo(0, 0)");
      await shot("help-table");
      await captureBoxes("help_table", {
        status: "#bluffInZooTable .biz-status",
        players: "#bluffInZooPlayers",
        pile: "#bluffInZooPile",
        claim: "#bluffInZooClaim .biz-claim-main",
        actions: "#bluffInZooClaim .biz-claim-actions",
        hand: "#bluffInZooHand",
      });
    }
    await pressButton("#bluffInZooHelpBtn", phone);
    check("Help opens with tabs", await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="bluff_in_zoo"][open]')) && document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]").length >= 5`));
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-tab='online']", phone);
    check("the online section shows numbered screenshots that loaded", await evaluate(`(() => {
      const images = Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] .biz-help-figure img"));
      return images.length === 3 && images.every((img) => img.complete && img.naturalWidth > 0) && document.querySelectorAll("dialog.obg-help-dialog[open] .biz-help-legend").length === 3;
    })()`));
    await shot("help-zh");
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone);
    check("Help switches to English", await evaluate(`document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("Where things are")`));
    await shot("help-en");
    await escapeKey();
    check("Escape closes Help", !(await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="bluff_in_zoo"][open]'))`)));

    await pressButton("#bluffInZooExplainBtn", phone);
    check("Explain marks the board", await evaluate(`document.body.classList.contains("obg-explaining") && document.querySelector("#bluffInZooPlayers .biz-player").classList.contains("obg-has-explanation")`));
    const explainRevision = (await snapshot()).revision;
    await pressButton("#bluffInZooPlayers .biz-player", phone);
    check("Explain describes a player instead of acting", await evaluate(`Boolean(document.querySelector("dialog.obg-explain-dialog[open]")) && !document.body.classList.contains("obg-explaining") && document.querySelector("dialog.obg-explain-dialog[open] .obg-explain-text").textContent.length > 10`) && (await snapshot()).revision === explainRevision);
    await shot("explain");
    await escapeKey();
    check("Escape closes the explanation", !(await evaluate(`Boolean(document.querySelector("dialog.obg-explain-dialog[open]"))`)));

    await pressButton("#bluffInZooHintBtn", phone);
    check("Hint opens with ranked advice", await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open]")) && document.querySelectorAll("dialog.obg-hint-dialog[open] .biz-hint-list li").length >= 1`));
    check("Hint explains why and adds a caveat", await evaluate(`document.querySelectorAll("dialog.obg-hint-dialog[open] .biz-hint-list li p").length >= 1 && document.querySelector("dialog.obg-hint-dialog[open] .biz-hint-caveat").textContent.length > 20`));
    await shot("hint");
    await escapeKey();
    check("Escape closes Hint", !(await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open]"))`)));

    await evaluate(`document.getElementById("bluffInZooPlayers").scrollIntoView({ block: "center" })`);
    await pressButton("#bluffInZooPlayers .biz-player", phone);
    await sleep(250);
    const tip = await evaluate(`(() => { const node = document.getElementById("bluffInZooTooltip"); return node.classList.contains("hidden") ? null : node.textContent; })()`);
    check("tapping a passive element shows a floating tip", Boolean(tip) && tip.length > 10, tip || "no tip");
    await sleep(3400);
    check("the tip disappears after three seconds", await evaluate(`document.getElementById("bluffInZooTooltip").classList.contains("hidden")`));

    // Desktop mouse path.
    const desktop = VIEWPORTS[3];
    await setViewport(desktop);
    snap = await advance(desktop, 40000);
    if (snap.legal_actions.includes("play")) {
      await pressButton("#bluffInZooHand .biz-hand-card", desktop);
      check("the mouse opens the claim builder on desktop", await composerOpen());
      await shot("desktop-composer");
      await pressButton("#bluffInZooComposer [data-biz-cancel]", desktop);
    }
    await pressButton("#bluffInZooLimit", desktop);
    check("hovering a passive label shows its tip on desktop", await evaluate(`(() => { const node = document.getElementById("bluffInZooTooltip"); return !node.classList.contains("hidden") && node.textContent.length > 10; })()`));

    // Play the whole game through the interface.
    await setViewport(phone);
    let reviewSeen = false;
    let finalSeen = false;
    let guard = 0;
    let lastRevision = -1;
    let lastChangeAt = Date.now();
    let lastLogAt = 0;
    while (guard < 4000) {
      guard += 1;
      snap = await snapshot();
      if (snap && snap.revision !== lastRevision) {
        lastChangeAt = Date.now();
        lastRevision = snap.revision;
      }
      if (Date.now() - lastLogAt > 10000) {
        lastLogAt = Date.now();
        console.log("PROGRESS round " + (snap && snap.round) + " phase " + (snap && snap.phase) + " revision " + (snap && snap.revision) + " legal " + JSON.stringify(snap && snap.legal_actions) + " pile " + (snap && snap.pile_count));
      }
      if (Date.now() - lastChangeAt > 60000) {
        throw new Error("no state change for 60s at revision " + lastRevision + " phase " + (snap && snap.phase) + " legal " + JSON.stringify(snap && snap.legal_actions));
      }
      if (!snap) {
        await sleep(200);
        continue;
      }
      if (snap.game_over) break;
      if (snap.phase === "review") {
        if (!reviewSeen) {
          reviewSeen = true;
          check("a call pauses on the reveal panel", await evaluate(`!document.getElementById("bluffInZooResult").classList.contains("hidden") && document.querySelectorAll("#bluffInZooResult .biz-reveal-item").length >= 1 && document.querySelector("#bluffInZooResult .biz-verdict") !== null`));
          check("the reveal counts every card and names who takes the pile", await evaluate(`document.querySelectorAll("#bluffInZooResult .biz-reveal-count").length === document.querySelectorAll("#bluffInZooResult .biz-reveal-item").length && document.querySelector("#bluffInZooResult .biz-result-foot").textContent.includes("penalty")`));
          check("the round waits for every player before moving on", await evaluate(`document.querySelector("#bluffInZooResult .biz-muted").textContent.includes("/ 3")`));
          await evaluate("window.scrollTo(0, 0)");
          await shot("review");
          await captureBoxes("help_result", {
            cards: "#bluffInZooResult .biz-reveal",
            head: "#bluffInZooResult .biz-result-head",
            next: "#bluffInZooResult .biz-primary",
          });
        }
        if (snap.legal_actions.includes("continue")) await pressText("#bluffInZooResult button", "Next Round", phone);
        else await sleep(250);
        continue;
      }
      if (snap.phase === "final_review") {
        if (!finalSeen) {
          finalSeen = true;
          check("the final panel ranks every player", await evaluate(`!document.getElementById("bluffInZooFinal").classList.contains("hidden") && document.querySelectorAll("#bluffInZooFinal .biz-final-row").length === 3`));
          check("Play Again stays hidden until everyone confirms", await evaluate(`!Array.from(document.querySelectorAll("#bluffInZooFinal button")).some((node) => node.textContent === "Play Again")`));
          await shot("final-review");
        }
        if (snap.legal_actions.includes("confirm")) await pressText("#bluffInZooFinal button", "Confirm results", phone);
        else await sleep(250);
        continue;
      }
      if (snap.legal_actions.length) {
        const limits = snap.claim_limits.play;
        const shouldCall = snap.legal_actions.includes("catch") && (snap.pile_count >= 3 || !limits.can_raise);
        if (shouldCall) {
          await pressText("#bluffInZooClaim button", "Call it", phone);
        } else if (snap.legal_actions.includes("play")) {
          await pressButton("#bluffInZooHand .biz-hand-card:not(.is-drawn)", phone);
          await pressButton("#bluffInZooComposer [data-biz-submit]", phone);
        } else if (snap.legal_actions.includes("play_drawn")) {
          await pressButton("#bluffInZooComposer [data-biz-submit]", phone);
        } else if (snap.legal_actions.includes("bluff")) {
          await pressText("#bluffInZooClaim button", "Raise with no card", phone);
          await pressButton("#bluffInZooComposer [data-biz-submit]", phone);
        } else if (snap.legal_actions.includes("catch")) {
          await pressText("#bluffInZooClaim button", "Call it", phone);
        } else if (snap.legal_actions.includes("draw")) {
          await pressText("#bluffInZooClaim button", "Draw a card", phone);
        }
        await sleep(250);
      } else {
        await sleep(200);
      }
    }
    snap = await snapshot();
    check("the game reaches the end", snap.game_over === true, "phase " + snap.phase + " round " + snap.round);
    check("Play Again appears after everyone confirms", await evaluate(`Array.from(document.querySelectorAll("#bluffInZooFinal button")).some((node) => node.textContent === "Play Again")`));
    check("the final standings name the winner", snap.winners.length >= 1, JSON.stringify(snap.winners));
    await shot("game-over");
    await pressText("#bluffInZooFinal button", "Play Again", phone);
    await waitFor(`lastGameStatePayload && lastGameStatePayload.view.game_over === false && lastGameStatePayload.view.round === 1 && lastGameStatePayload.view.phase === "playing"`, 20000, "new game");
    check("Play Again deals a fresh game", (await snapshot()).hand.length === 5);

    // A real Escape key press, last because it disables touch input afterwards.
    await setViewport(desktop);
    snap = await advance(desktop, 40000);
    if (snap.legal_actions.includes("play")) {
      await pressButton("#bluffInZooHand .biz-hand-card", desktop);
      const opened = await composerOpen();
      await escapeKey();
      check("a real Escape key press cancels the choice", opened && !(await composerOpen()));
      await pressButton("#bluffInZooHand .biz-hand-card", desktop);
      check("the mouse still selects after Escape", await composerOpen());
      await pressButton("#bluffInZooComposer [data-biz-cancel]", desktop);
    }
    check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  } finally {
    const failed = results.filter((entry) => !entry.ok);
    console.log("SUMMARY " + (results.length - failed.length) + "/" + results.length + " checks passed");
    cdp.close();
    chrome.child.kill();
    if (failed.length) process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
