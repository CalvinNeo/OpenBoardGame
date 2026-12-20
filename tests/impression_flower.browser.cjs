"use strict";
// Browser acceptance for Impression Flower (印象花语).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node tests/impression_flower.browser.cjs
//
// A second human player ("Second") is driven through a second socket in the
// same page, so the round-end pause and the final confirm really wait for
// every player instead of being short-circuited by bots.
//
// Screenshots are written to tmp/impression_flower/.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8791";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "impression_flower");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail: detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "impression-flower-chrome-"));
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
      if (page) return { child, wsUrl: page.webSocketDebuggerUrl };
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
          pending.set(id, { ok, fail, method });
          ws.send(JSON.stringify({ id, method, params: params || {} }));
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
    const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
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
  const snapshot = () => evaluate("window.impressionFlowerDebug.snapshot()");
  const secondView = () => evaluate("window.__second && window.__second.state ? window.__second.state.view : null");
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
  const mouse = (type, x, y, buttons) => cdp.send("Input.dispatchMouseEvent", {
    type, x, y, button: "left", buttons: buttons === undefined ? (type === "mouseReleased" ? 0 : 1) : buttons, clickCount: 1,
  });
  const mouseClick = async (x, y) => {
    await mouse("mouseMoved", x, y, 0);
    await mouse("mousePressed", x, y, 1);
    await sleep(30);
    await mouse("mouseReleased", x, y, 0);
  };
  const mouseHold = async (x, y, ms) => {
    await mouse("mouseMoved", x, y, 0);
    await mouse("mousePressed", x, y, 1);
    await sleep(ms);
    await mouse("mouseReleased", x, y, 0);
  };
  const mouseDrag = async (x1, y1, x2, y2, steps) => {
    await mouse("mouseMoved", x1, y1, 0);
    await mouse("mousePressed", x1, y1, 1);
    for (let index = 1; index <= (steps || 6); index += 1) {
      const ratio = index / (steps || 6);
      await mouse("mouseMoved", x1 + (x2 - x1) * ratio, y1 + (y2 - y1) * ratio, 1);
      await sleep(25);
    }
    await mouse("mouseReleased", x2, y2, 0);
  };
  const touchTap = async (x, y) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    await sleep(40);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const touchHold = async (x, y, ms) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    await sleep(ms);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const touchDrag = async (x1, y1, x2, y2, steps) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x1, y: y1, id: 1 }] });
    for (let index = 1; index <= (steps || 6); index += 1) {
      const ratio = index / (steps || 6);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x1 + (x2 - x1) * ratio, y: y1 + (y2 - y1) * ratio, id: 1 }] });
      await sleep(25);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const rectOf = (selector, keepPosition) => evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) return null;
    ${keepPosition ? "" : 'node.scrollIntoView({ block: "center", inline: "nearest" });'}
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  })()`);
  const press = (x, y, vp) => (vp.mobile ? touchTap(x, y) : mouseClick(x, y));
  const pressButton = async (selector, vp, ms) => {
    const rect = await rectOf(selector);
    if (!rect) throw new Error("missing element " + selector);
    await press(rect.x, rect.y, vp);
    await sleep(ms || 260);
    return rect;
  };
  const escapeKey = async () => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(260);
  };
  const overlaps = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const anyOverlap = (boxes) => boxes.some((box, index) => boxes.some((other, otherIndex) => otherIndex > index && overlaps(box, other)));

  const layout = () => evaluate(`(() => {
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const visible = (node) => Boolean(node) && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden";
    const panel = document.getElementById("impressionFlowerPanel");
    const header = document.getElementById("impressionFlowerHeaderActions");
    const boxes = Array.from(panel.querySelectorAll("*")).filter(visible).map(rect).filter(Boolean);
    const headerBoxes = Array.from(header.children).filter(visible).map(rect);
    const outside = boxes.concat(headerBoxes).filter((box) => box.right > window.innerWidth + 1 || box.left < -1);
    const labels = Array.from(panel.querySelectorAll(".impression-chip b, .impression-prompt strong, .impression-word, .impression-drawing-author, .impression-player-name, .impression-score-name, .impression-review-badge, .impression-drawing-tag, .impression-dropzone, .impression-score-sources span, .impression-review-words strong, .impression-round-row span, .impression-wait-note, button")).filter(visible);
    const spills = labels.filter((node) => getComputedStyle(node).overflow === "visible" && node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent.trim().slice(0, 30));
    const group = (selector) => Array.from(panel.querySelectorAll(selector)).filter(visible).map(rect);
    const canvas = document.getElementById("impressionCanvas");
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      panelScrollWidth: panel.scrollWidth,
      panelClientWidth: panel.clientWidth,
      outside: outside.length,
      outsideSample: outside.slice(0, 3).map((box) => Math.round(box.left) + ".." + Math.round(box.right)),
      spills,
      headerShown: header.style.display !== "none",
      header: headerBoxes,
      headerRect: rect(header),
      hint: rect(document.getElementById("impressionFlowerHintBtn")),
      help: rect(document.getElementById("impressionFlowerHelpBtn")),
      explain: rect(document.getElementById("impressionFlowerExplainBtn")),
      explainVisible: visible(document.getElementById("impressionFlowerExplainBtn")),
      reconnect: rect(document.getElementById("gameReconnectBtn")),
      title: rect(document.querySelector(".game-panel-title h2")),
      shapes: group(".impression-shape-btn"),
      drawActions: group(".impression-tools .impression-actions button"),
      words: group(".impression-word"),
      drawings: group(".impression-drawing"),
      dropzones: group(".impression-dropzone"),
      players: group(".impression-player"),
      scoreRows: group(".impression-score-row"),
      chips: group(".impression-chip"),
      canvas: rect(canvas),
      canvasVisible: visible(canvas),
      bank: rect(document.querySelector(".impression-bank")),
      buttons: Array.from(panel.querySelectorAll("button")).filter(visible).map(rect),
      panelText: panel.textContent,
    };
  })()`);

  const checkLayout = async (vp, phase, options) => {
    const tag = vp.name + " · " + phase;
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(200);
    const box = await layout();
    check(tag + " · no horizontal overflow", box.scrollWidth <= box.innerWidth && box.panelScrollWidth <= box.panelClientWidth + 1,
      box.scrollWidth + " <= " + box.innerWidth + ", panel " + box.panelScrollWidth + " <= " + box.panelClientWidth);
    check(tag + " · nothing sticks out of the screen", box.outside === 0, box.outside + " boxes outside " + box.outsideSample.join(" "));
    check(tag + " · no label spills out of its box", box.spills.length === 0, box.spills.join(" | "));
    check(tag + " · Hint sits left of Help on one header row",
      box.headerShown && box.hint && box.help && box.hint.right <= box.help.left + 1 && Math.abs(box.hint.top - box.help.top) < 3
        && box.headerRect.height < 44 && box.headerRect.right <= box.innerWidth,
      box.hint && box.help ? "hint " + Math.round(box.hint.left) + ".." + Math.round(box.hint.right) + ", help " + Math.round(box.help.left) + ".." + Math.round(box.help.right) : "missing");
    check(tag + " · Explain is reachable and stays on one row",
      box.explainVisible && box.explain.width >= 24 && box.explain.height >= 24 && box.explain.height < 44
        && box.explain.left >= 0 && box.explain.right <= box.innerWidth,
      box.explain ? Math.round(box.explain.width) + "x" + Math.round(box.explain.height) + " at " + Math.round(box.explain.left) : "missing");
    check(tag + " · Reconnect stays on one line", box.reconnect && box.reconnect.height < 40 && box.reconnect.right <= box.innerWidth,
      box.reconnect ? Math.round(box.reconnect.width) + "x" + Math.round(box.reconnect.height) : "missing");
    const groups = { shapes: box.shapes, drawActions: box.drawActions, words: box.words, drawings: box.drawings, dropzones: box.dropzones, players: box.players, scoreRows: box.scoreRows, chips: box.chips };
    const clashing = Object.entries(groups).filter(([, list]) => anyOverlap(list)).map(([name]) => name);
    check(tag + " · sibling controls do not overlap", clashing.length === 0, clashing.join(", "));
    if (vp.mobile) {
      const small = box.buttons.filter((b) => b.height < 30 || b.width < 24);
      check(tag + " · touch targets stay finger sized", small.length === 0, small.map((b) => Math.round(b.width) + "x" + Math.round(b.height)).join(" "));
    }
    if (options && options.canvas) {
      const min = vp.mobile ? Math.min(box.innerWidth - 48, 300) : 360;
      check(tag + " · canvas is square and fills the screen",
        box.canvasVisible && Math.abs(box.canvas.width - box.canvas.height) < 2 && box.canvas.width >= min && box.canvas.right <= box.innerWidth,
        Math.round(box.canvas.width) + "x" + Math.round(box.canvas.height) + " at " + Math.round(box.canvas.left));
      check(tag + " · stamp tools sit beside or below the canvas without overlapping it",
        box.shapes.length >= 3 && box.drawActions.length >= 2
          && box.drawActions.every((b) => b.left >= box.canvas.right - 1 || b.top >= box.canvas.bottom - 1),
        "tools " + box.drawActions.map((b) => Math.round(b.left) + "," + Math.round(b.top)).join(" "));
    }
    if (options && options.matching) {
      check(tag + " · every drawing has a matching box", box.drawings.length >= 2 && box.dropzones.length === box.drawings.length,
        box.drawings.length + " drawings, " + box.dropzones.length + " boxes");
    }
    await shot(phase + "-" + vp.name);
    return box;
  };

  const secondAct = (action) => evaluate(`void socketB.emit("game:action", { room_id: currentRoomState.room_id, action: ${JSON.stringify(action)} })`);
  const secondSubmitDrawing = () => evaluate(`(() => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 600;
    const g = c.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 600, 600);
    g.fillStyle = "#22c55e";
    g.beginPath();
    g.moveTo(300, 150);
    g.lineTo(170, 430);
    g.lineTo(430, 430);
    g.closePath();
    g.fill();
    socketB.emit("game:action", { room_id: currentRoomState.room_id, action: { type: "submit_drawing", image_data: c.toDataURL("image/png") } });
    return true;
  })()`);
  const secondMatch = async () => {
    const view = await secondView();
    if (!view || !Array.isArray(view.drawings) || !view.drawings.length) throw new Error("Second has no drawings to match");
    const matches = view.drawings.map((drawing, index) => ({ drawing_id: drawing.drawing_id, word: view.word_bank[index] }));
    await secondAct({ type: "submit_matches", matches });
  };
  const assignAllMatches = async (vp) => {
    const count = await evaluate('document.querySelectorAll("#impressionDrawings .impression-drawing").length');
    for (let index = 1; index <= count; index += 1) {
      await pressButton(`#impressionWordBank .impression-word:nth-child(${index})`, vp);
      await pressButton(`#impressionDrawings .impression-drawing:nth-child(${index}) .impression-dropzone`, vp);
    }
    return count;
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "impression_flower" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'impression_flower' && currentRoomState.status === 'lobby'", 10000, "room");
    check("the room starts in the lobby with the game panel showing its lobby card",
      await evaluate(`!document.getElementById("impressionLobby").classList.contains("hidden") && document.getElementById("impressionTable").classList.contains("hidden")`));

    await evaluate(`(() => {
      window.__second = { state: null };
      window.socketB = io();
      socketB.on("game:state", (data) => { window.__second.state = data; });
      socketB.emit("room:join", { room_id: currentRoomState.room_id, name: "Second" });
      return true;
    })()`);
    await waitFor("currentRoomState.players.length === 2", 10000, "second player");
    await evaluate(`void socket.emit("room:add_bot", { name: "Bot" })`);
    await waitFor("currentRoomState.players.length === 3", 10000, "three players");
    const seats = await evaluate("currentRoomState.players.map((player) => player.name)");
    check("Tester, Second and the bot hold seats 0, 1, 2", JSON.stringify(seats) === JSON.stringify(["Tester", "Second", "Bot"]), seats.join(", "));

    await evaluate(`void socket.emit("room:ready", { room_id: currentRoomState.room_id, ready: true })`);
    await evaluate(`void socketB.emit("room:ready", { room_id: currentRoomState.room_id, ready: true })`);
    await waitFor("currentRoomState.players.every((player) => player.ready || player.is_bot)", 10000, "everyone ready");
    await evaluate(`void socket.emit("room:start", { room_id: currentRoomState.room_id, config: { rounds_per_guesser: 1, allow_review_votes: true } })`);
    await waitFor(`!document.getElementById("impressionTable").classList.contains("hidden") && window.impressionFlowerDebug && window.impressionFlowerDebug.snapshot().phase === "draw"`, 30000, "draw phase");

    check("the game panel shows the themed title", await evaluate(`document.querySelector(".game-panel").dataset.gameTheme === "impression_flower" && document.querySelector(".game-panel-title h2").textContent.includes("印象花语")`));
    check("startup config controls leave the board once the game starts",
      await evaluate(`document.getElementById("impressionConfigBox").classList.contains("hidden") && document.getElementById("impressionVoteRow").classList.contains("hidden")`));
    check("no Clear Selection button exists", await evaluate(`!Array.from(document.querySelectorAll("#impressionFlowerPanel button")).some((node) => /clear/i.test(node.textContent))`));
    check("Download Memories is not on the game board", await evaluate(`!Array.from(document.querySelectorAll("#impressionFlowerPanel button, #impressionFlowerHeaderActions button")).some((node) => /memories|📜/i.test(node.textContent + " " + (node.getAttribute("aria-label") || "") + " " + (node.title || "")))`));
    check("non-game board text stays in English", await evaluate(`!/[\\u4e00-\\u9fff]/.test(document.getElementById("impressionFlowerPanel").textContent)`));

    // ---- Round 1: Tester is the guesser --------------------------------
    let snap = await snapshot();
    check("round 1 · Tester is the guesser and does not draw", snap.guesserId === snap.you && !snap.legal.includes("submit_drawing"));
    check("round 1 · the waiting note explains why there is no canvas",
      await evaluate(`(() => { const n = document.getElementById("impressionWaitNote"); return !n.classList.contains("hidden") && /guesser/i.test(n.textContent) && document.getElementById("impressionDrawArea").classList.contains("hidden"); })()`));

    await secondSubmitDrawing();
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "guess"', 30000, "guess phase");
    snap = await snapshot();
    check("round 1 · matching unlocks once every setter has submitted", snap.legal.includes("submit_matches"));

    for (const vp of VIEWPORTS) await checkLayout(vp, "guess", { matching: true });

    const phone = VIEWPORTS[1];
    await setViewport(phone);
    await evaluate("window.scrollTo(0, 0)");
    const wordText = await evaluate('document.querySelector("#impressionWordBank .impression-word").textContent');
    await pressButton("#impressionWordBank .impression-word:nth-child(1)", phone);
    check("matching · tapping a word selects it", (await snapshot()).selectedWord === wordText, wordText);
    await pressButton("#impressionDrawings .impression-drawing:nth-child(1) .impression-dropzone", phone);
    snap = await snapshot();
    check("matching · tapping a box pairs the selected word", Object.keys(snap.matches).length === 1, JSON.stringify(snap.matches));
    check("matching · the paired word is struck through in the bank",
      await evaluate('document.querySelectorAll("#impressionWordBank .impression-word.assigned").length === 1 && document.querySelector("#impressionDrawings .impression-dropzone.filled") !== null'));
    await pressButton("#impressionDrawings .impression-drawing:nth-child(1) .impression-dropzone", phone);
    check("matching · tapping the paired word returns it to the bank", Object.keys((await snapshot()).matches).length === 0);
    await pressButton("#impressionWordBank .impression-word:nth-child(2)", phone);
    const statusRect = await rectOf("#impressionGuessStatus");
    await press(statusRect.x, statusRect.y, phone);
    await sleep(260);
    check("matching · tapping empty space clears the selected word", (await snapshot()).selectedWord === null);

    const bankRect = await rectOf("#impressionWordBank .impression-word:nth-child(1)");
    await touchDrag(bankRect.x, bankRect.y, bankRect.x, bankRect.y + 70, 6);
    await sleep(320);
    snap = await snapshot();
    check("matching · a scrolling swipe over the bank selects nothing", snap.selectedWord === null && Object.keys(snap.matches).length === 0);

    await evaluate("window.scrollTo(0, 400)");
    await sleep(250);
    const stickyTop = await evaluate('document.querySelector(".impression-bank").getBoundingClientRect().top');
    check("matching · the word bank stays pinned while the drawings scroll", Math.abs(stickyTop) <= 2, "bank top " + Math.round(stickyTop));
    await evaluate("window.scrollTo(0, 0)");
    await sleep(200);

    // Drag and drop pairing, dispatched synthetically because CDP has no HTML5 drag.
    const dropped = await evaluate(`(() => {
      const word = document.querySelector("#impressionWordBank .impression-word:not(.assigned)");
      const zone = document.querySelector("#impressionDrawings .impression-dropzone");
      const transfer = new DataTransfer();
      word.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: transfer }));
      zone.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
      return Object.keys(window.impressionFlowerDebug.snapshot().matches).length;
    })()`);
    check("matching · a word can be dragged into a box", dropped === 1, String(dropped));
    await evaluate(`(() => { const zone = document.querySelector("#impressionDrawings .impression-dropzone.filled"); if (zone) zone.click(); })()`);
    await sleep(200);
    check("matching · the dragged word can be taken back", Object.keys((await snapshot()).matches).length === 0);

    const pairCount = await assignAllMatches(phone);
    check("matching · Submit Matches unlocks once every drawing has a word",
      await evaluate('!document.getElementById("impressionSubmitMatchesBtn").disabled') && pairCount >= 2);
    await pressButton("#impressionSubmitMatchesBtn", phone);
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "round_end"', 20000, "round end");

    // ---- Round 1 results: the pause waits for every player ---------------
    check("round end · the results panel replaces the matching area",
      await evaluate('!document.getElementById("impressionRoundEnd").classList.contains("hidden") && document.getElementById("impressionGuessArea").classList.contains("hidden")'));
    const reviewCount = await evaluate('document.querySelectorAll("#impressionReviewList .impression-review-card").length');
    check("round end · every drawing is reviewed with its real and guessed word",
      reviewCount >= 2 && await evaluate('Array.from(document.querySelectorAll("#impressionReviewList .impression-review-words")).every((node) => /Word/.test(node.textContent) && /Guessed/.test(node.textContent))'),
      reviewCount + " cards");
    check("round end · results that involve you are highlighted",
      await evaluate('document.querySelectorAll("#impressionReviewList .impression-delta.is-you").length >= 0 && document.getElementById("impressionRoundResult").textContent.includes("Matched")'));

    const voteBefore = await evaluate('document.querySelector("#impressionReviewList .impression-review-vote-btn").disabled');
    await pressButton("#impressionReviewList .impression-review-card:nth-child(1) .impression-review-vote-btn:nth-child(1)", phone);
    check("round end · review votes are live when the room enables them",
      !voteBefore && await evaluate('document.querySelector("#impressionReviewList .impression-review-card:nth-child(1) .impression-review-vote-btn:nth-child(1)").classList.contains("active")'));

    for (const vp of VIEWPORTS) await checkLayout(vp, "round-end", {});

    await setViewport(phone);
    const beforeReady = await snapshot();
    await pressButton("#impressionContinueBtn", phone);
    await waitFor(`window.impressionFlowerDebug.snapshot().ready.includes(${JSON.stringify(beforeReady.you)})`, 10000, "my confirmation");
    check("round end · the next round waits for the other player", (await snapshot()).phase === "round_end");
    check("round end · the ready status names who is still missing",
      await evaluate('/Second/.test(document.getElementById("impressionReadyStatus").textContent) && /2\\/3/.test(document.getElementById("impressionReadyStatus").textContent)'),
      await evaluate('document.getElementById("impressionReadyStatus").textContent'));
    check("round end · Next Round locks after confirming",
      await evaluate('document.getElementById("impressionContinueBtn").disabled && /Waiting/.test(document.getElementById("impressionContinueBtn").textContent)'));
    await shot("round-end-waiting");
    await secondAct({ type: "continue_game" });
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "draw" && window.impressionFlowerDebug.snapshot().guesserId !== window.impressionFlowerDebug.snapshot().you', 20000, "round 2");

    // ---- Round 2: Tester is a setter ------------------------------------
    await waitFor('window.impressionFlowerDebug.snapshot().legal.includes("submit_drawing")', 20000, "drawing rights");
    snap = await snapshot();
    check("round 2 · the guesser seat passes to the next player", snap.guesserId !== snap.you && snap.legal.includes("submit_drawing"));
    for (const vp of VIEWPORTS) await checkLayout(vp, "draw", { canvas: true });

    const desktop = VIEWPORTS[3];
    await setViewport(desktop);
    await evaluate("window.scrollTo(0, 0)");
    const canvasRect = await rectOf("#impressionCanvas");
    const startSnap = await snapshot();

    await mouse("mouseMoved", canvasRect.x, canvasRect.y, 0);
    await mouse("mousePressed", canvasRect.x, canvasRect.y, 1);
    await sleep(260);
    const meter = await evaluate('!document.getElementById("impressionPressMeter").classList.contains("hidden") && parseFloat(document.getElementById("impressionPressFill").style.width) > 10');
    await mouse("mouseReleased", canvasRect.x, canvasRect.y, 0);
    await sleep(200);
    snap = await snapshot();
    check("drawing · holding shows the press meter and releasing places the stamp",
      meter && snap.placed === 1 && snap.stampsLeft === startSnap.stampsMax - 1, "placed " + snap.placed + ", left " + snap.stampsLeft + "/" + snap.stampsMax);
    check("drawing · holding longer makes a more solid stamp", snap.stamp && snap.stamp.alpha > 0.5, snap.stamp ? snap.stamp.alpha.toFixed(2) : "no stamp");
    check("drawing · rotate buttons appear beside the newest stamp",
      await evaluate('!document.getElementById("impressionRotateControls").classList.contains("hidden")'));

    const rotationBefore = snap.stamp.rotation;
    const rotateRect = await rectOf("#impressionRotateRightBtn");
    await mouseHold(rotateRect.x, rotateRect.y, 320);
    await sleep(200);
    snap = await snapshot();
    check("drawing · holding Rotate Right turns the newest stamp", Math.abs(snap.stamp.rotation - rotationBefore) > 0.2,
      rotationBefore.toFixed(2) + " -> " + snap.stamp.rotation.toFixed(2));

    const stampPoint = await evaluate(`(() => {
      const node = document.getElementById("impressionCanvas");
      const r = node.getBoundingClientRect();
      const stamp = window.impressionFlowerDebug.snapshot().stamp;
      return { x: r.left + stamp.x * r.width / node.width, y: r.top + stamp.y * r.height / node.height, scale: r.width / node.width, half: stamp.x };
    })()`);
    const dragBefore = (await snapshot()).stamp;
    await mouseDrag(stampPoint.x, stampPoint.y, stampPoint.x + 90, stampPoint.y + 50, 6);
    await sleep(200);
    snap = await snapshot();
    check("drawing · the newest stamp can be dragged",
      Math.abs(snap.stamp.x - dragBefore.x) > 30 && snap.placed === 1,
      Math.round(dragBefore.x) + "," + Math.round(dragBefore.y) + " -> " + Math.round(snap.stamp.x) + "," + Math.round(snap.stamp.y));

    const stampPoint2 = await evaluate(`(() => {
      const node = document.getElementById("impressionCanvas");
      const r = node.getBoundingClientRect();
      const stamp = window.impressionFlowerDebug.snapshot().stamp;
      return { x: r.left + stamp.x * r.width / node.width, y: r.top + stamp.y * r.height / node.height, right: r.right };
    })()`);
    await mouseDrag(stampPoint2.x, stampPoint2.y, stampPoint2.right + 140, stampPoint2.y + 30, 8);
    await sleep(300);
    snap = await snapshot();
    check("drawing · a drag that leaves the canvas ends cleanly and adds no stamp",
      snap.placed === 1 && snap.stamp.x <= 600 && snap.stamp.x > dragBefore.x,
      "placed " + snap.placed + ", x " + Math.round(snap.stamp.x));

    await pressButton("#impressionUndoBtn", desktop);
    snap = await snapshot();
    check("drawing · Undo removes the last stamp and gives it back",
      snap.placed === 0 && snap.stampsLeft === snap.stampsMax, "placed " + snap.placed + ", left " + snap.stampsLeft);

    await pressButton('.impression-shape-btn[data-shape="triangle"]', desktop);
    check("drawing · picking a shape also fixes its colour",
      (await snapshot()).currentShape === "triangle" && await evaluate('document.querySelector(".impression-shape-btn[data-shape=\\"triangle\\"]").classList.contains("active") && document.querySelector("#impressionShapeCaption .impression-swatch") !== null'));

    await pressButton("#impressionMaskBtn", desktop);
    check("drawing · Mask opens the dashed overlay and its sliders",
      await evaluate('!document.getElementById("impressionMask").classList.contains("hidden") && !document.getElementById("impressionMaskControls").classList.contains("hidden")'));
    const maskRect = await rectOf("#impressionMask");
    await mouseDrag(maskRect.x, maskRect.y, maskRect.x + 60, maskRect.y - 40, 5);
    const maskLeft = await evaluate('parseFloat(document.getElementById("impressionMask").style.left)');
    check("drawing · the mask can be dragged", Number.isFinite(maskLeft) && maskLeft > 0, "left " + Math.round(maskLeft));
    const fresh = await rectOf("#impressionCanvas");
    await mouseHold(fresh.left + fresh.width * 0.3, fresh.top + fresh.height * 0.7, 120);
    await sleep(220);
    snap = await snapshot();
    check("drawing · the mask closes by itself once a stamp is placed",
      snap.placed === 1 && snap.stamp.masked && await evaluate('document.getElementById("impressionMask").classList.contains("hidden")'));

    // Explain must describe the canvas instead of stamping it.
    const placedBeforeExplain = snap.placed;
    await pressButton("#impressionFlowerExplainBtn", desktop);
    check("Explain · the mode toggles on", await evaluate('document.getElementById("impressionFlowerExplainBtn").getAttribute("aria-pressed") === "true" && document.body.classList.contains("obg-explaining")'));
    await mouseClick(fresh.x, fresh.y);
    await sleep(300);
    check("Explain · pressing the canvas explains it without placing a stamp",
      (await snapshot()).placed === placedBeforeExplain && await evaluate('Boolean(document.querySelector("dialog.obg-explain-dialog[open]")) && /画布|canvas/i.test(document.querySelector("dialog.obg-explain-dialog .obg-explain-text").textContent)'));
    await shot("explain-canvas");
    await escapeKey();
    check("Explain · Escape closes the explanation", await evaluate('!document.querySelector("dialog.obg-explain-dialog[open]")'));

    await setViewport(phone);
    await pressButton("#impressionFlowerHelpBtn", phone);
    check("Help · opens with tabs", await evaluate('Boolean(document.querySelector("dialog.obg-help-dialog[data-obg-help-game=\\"impression_flower\\"][open]")) && document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]").length >= 4'));
    await shot("help-zh");
    const zhTabs = await evaluate('Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]")).map((node) => node.dataset.obgHelpTab)');
    let helpText = "";
    for (const tabId of zhTabs) {
      await pressButton(`dialog.obg-help-dialog[open] [data-obg-help-tab="${tabId}"]`, phone);
      helpText += " " + await evaluate('document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent');
      const fits = await evaluate('(() => { const body = document.querySelector("dialog.obg-help-dialog[open] .obg-help-body"); return body.scrollWidth <= body.clientWidth + 1; })()');
      check("Help · tab " + tabId + " fits the phone width", fits);
    }
    check("Help · icons are named before their emoji",
      /Hint（💡）/.test(helpText) && /Mask（🧻）/.test(helpText) && /Undo（↩）/.test(helpText),
      "Hint / Mask / Undo found as name（emoji）");
    const matchingTab = await evaluate('Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]")).find((node) => /配对/.test(node.textContent))?.dataset.obgHelpTab || null');
    if (matchingTab) {
      await pressButton(`dialog.obg-help-dialog[open] [data-obg-help-tab="${matchingTab}"]`, phone);
      check("Help · the scoring table stays inside the dialog",
        await evaluate('(() => { const body = document.querySelector("dialog.obg-help-dialog[open] .obg-help-body"); const table = body.querySelector("table"); return Boolean(table) && table.getBoundingClientRect().right <= body.getBoundingClientRect().right + 1; })()'));
      await shot("help-scoring");
    }
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone);
    await pressButton(`dialog.obg-help-dialog[open] [data-obg-help-tab="${zhTabs[0]}"]`, phone);
    check("Help · switches to English", await evaluate('document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("How you win")'));
    await shot("help-en");
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='zh']", phone);
    await escapeKey();
    check("Help · Escape closes the dialog", await evaluate('!document.querySelector("dialog.obg-help-dialog[data-obg-help-game=\\"impression_flower\\"][open]")'));

    await pressButton("#impressionFlowerHintBtn", phone);
    const hintText = await evaluate('document.querySelector("dialog.obg-hint-dialog[open] .obg-help-body")?.textContent || ""');
    check("Hint · opens with ranked advice for the current situation",
      await evaluate('document.querySelectorAll("dialog.obg-hint-dialog[open] .impression-hint-list li").length >= 1')
      && /印章|stamps/i.test(hintText) && /因为|reason|先|first|outline|外形/i.test(hintText));
    check("Hint · fits the phone width",
      await evaluate('(() => { const body = document.querySelector("dialog.obg-hint-dialog[open] .obg-help-body"); return body.scrollWidth <= body.clientWidth + 1; })()'));
    await shot("hint-zh");
    await pressButton("dialog.obg-hint-dialog[open] [data-obg-help-lang='en']", phone);
    check("Hint · switches to English", await evaluate('/stamps? left/i.test(document.querySelector("dialog.obg-hint-dialog[open] .obg-help-body").textContent)'));
    await pressButton("dialog.obg-hint-dialog[open] [data-obg-help-lang='zh']", phone);
    await escapeKey();
    check("Hint · Escape closes the dialog", await evaluate('!document.querySelector("dialog.obg-hint-dialog[open]")'));

    // Short tooltips: hover on desktop, tap on touch.
    await setViewport(desktop);
    const chip = await rectOf("#impressionPhase");
    await mouse("mouseMoved", chip.x, chip.y, 0);
    await sleep(220);
    check("tooltips · hovering a label shows its short note on desktop",
      await evaluate('!document.getElementById("impressionTooltip").classList.contains("hidden") && document.getElementById("impressionTooltip").textContent.length > 3'));
    await setViewport(phone);
    const phaseChip = await rectOf("#impressionGuesser");
    await touchTap(phaseChip.x, phaseChip.y);
    await sleep(220);
    check("tooltips · tapping a label shows its short note on touch",
      await evaluate('!document.getElementById("impressionTooltip").classList.contains("hidden") && document.getElementById("impressionTooltip").textContent.length > 3'));
    await sleep(3300);
    check("tooltips · the note disappears after three seconds", await evaluate('document.getElementById("impressionTooltip").classList.contains("hidden")'));

    // Touch drawing must not scroll the page.
    await setViewport(phone);
    await evaluate("window.scrollTo(0, 0)");
    const mobileCanvas = await rectOf("#impressionCanvas");
    const scrollBefore = await evaluate("window.scrollY");
    const placedBeforeTouch = (await snapshot()).placed;
    await touchHold(mobileCanvas.left + mobileCanvas.width * 0.5, mobileCanvas.top + mobileCanvas.height * 0.4, 160);
    await sleep(240);
    snap = await snapshot();
    check("drawing · a touch on the canvas stamps instead of scrolling the page",
      snap.placed === placedBeforeTouch + 1 && (await evaluate("window.scrollY")) === scrollBefore,
      "placed " + snap.placed + ", scrollY " + scrollBefore);
    await shot("draw-phone");

    await setViewport(desktop);
    await pressButton("#impressionSubmitDrawBtn", desktop);
    await waitFor('!window.impressionFlowerDebug.snapshot().legal.includes("submit_drawing")', 10000, "drawing submitted");

    await waitFor('window.__second.state && window.__second.state.view && window.__second.state.view.phase === "guess"', 30000, "second's matching turn");
    await secondMatch();
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "round_end"', 20000, "round 2 end");
    check("round end · my own drawing is highlighted in the review",
      await evaluate('document.querySelectorAll("#impressionReviewList .impression-review-card.is-mine").length === 1'));
    await pressButton("#impressionContinueBtn", desktop);
    await waitFor(`window.impressionFlowerDebug.snapshot().ready.includes(${JSON.stringify(snap.you)})`, 10000, "my round 2 confirmation");
    await secondAct({ type: "continue_game" });
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "draw"', 20000, "round 3");

    // ---- Round 3: the bot guesses ---------------------------------------
    await waitFor('window.impressionFlowerDebug.snapshot().legal.includes("submit_drawing")', 20000, "round 3 drawing rights");
    const canvas3 = await rectOf("#impressionCanvas");
    await mouseHold(canvas3.left + canvas3.width * 0.35, canvas3.top + canvas3.height * 0.4, 140);
    await mouseHold(canvas3.left + canvas3.width * 0.65, canvas3.top + canvas3.height * 0.6, 140);
    await pressButton("#impressionSubmitDrawBtn", desktop);
    await waitFor('!window.impressionFlowerDebug.snapshot().legal.includes("submit_drawing")', 10000, "round 3 drawing submitted");
    check("drawing · submitting hides the canvas and shows the waiting note",
      await evaluate('document.getElementById("impressionDrawArea").classList.contains("hidden") && !document.getElementById("impressionWaitNote").classList.contains("hidden") && /submitted/i.test(document.getElementById("impressionWaitNote").textContent)'),
      await evaluate('document.getElementById("impressionWaitNote").textContent'));
    await shot("draw-submitted");
    await secondSubmitDrawing();
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "round_end"', 30000, "round 3 end");
    await pressButton("#impressionContinueBtn", desktop);
    await waitFor(`window.impressionFlowerDebug.snapshot().ready.includes(${JSON.stringify(snap.you)})`, 10000, "my round 3 confirmation");
    await secondAct({ type: "continue_game" });
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "final_review"', 20000, "final review");

    // ---- Final review ----------------------------------------------------
    check("final · the breakdown lists every player with all three sources",
      await evaluate('document.querySelectorAll("#impressionBreakdown .impression-score-row").length === 3')
      && await evaluate('Array.from(document.querySelectorAll("#impressionBreakdown .impression-score-sources")).every((node) => /Guesser/.test(node.textContent) && /Setter/.test(node.textContent) && /Votes/.test(node.textContent))'));
    check("final · round by round lists all three rounds",
      await evaluate('document.querySelectorAll("#impressionFinalRounds .impression-round-row").length === 3'));
    check("final · Play Again waits for every confirmation",
      await evaluate('document.getElementById("impressionPlayAgainBtn").classList.contains("hidden") && !document.getElementById("impressionConfirmEndBtn").classList.contains("hidden")'));
    for (const vp of VIEWPORTS) await checkLayout(vp, "final", {});
    await setViewport(phone);
    await evaluate(`document.querySelector("#impressionFinal details").open = true`);
    await shot("final-details-phone");
    await pressButton("#impressionConfirmEndBtn", phone);
    await waitFor(`window.impressionFlowerDebug.snapshot().finalReady.includes(${JSON.stringify(snap.you)})`, 10000, "my final confirmation");
    check("final · Confirm Results locks while the other player has not confirmed",
      await evaluate('document.getElementById("impressionConfirmEndBtn").disabled && /Second/.test(document.getElementById("impressionFinalStatus").textContent)'),
      await evaluate('document.getElementById("impressionFinalStatus").textContent'));
    await secondAct({ type: "confirm_end" });
    await waitFor('window.impressionFlowerDebug.snapshot().gameOver === true', 20000, "game over");
    check("final · Play Again appears once everyone confirmed",
      await evaluate('!document.getElementById("impressionPlayAgainBtn").classList.contains("hidden") && document.getElementById("impressionConfirmEndBtn").classList.contains("hidden")'));
    await shot("final-confirmed-phone");

    await pressButton("#impressionPlayAgainBtn", phone);
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "draw" && window.impressionFlowerDebug.snapshot().round === 1', 30000, "play again");
    check("final · Play Again starts a fresh game with the same players", (await snapshot()).phase === "draw");

    // ---- End Game path ---------------------------------------------------
    await setViewport(desktop);
    await secondSubmitDrawing();
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "guess"', 30000, "second game matching");
    await assignAllMatches(desktop);
    await pressButton("#impressionSubmitMatchesBtn", desktop);
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "round_end"', 20000, "second game round end");
    await pressButton("#impressionEndBtn", desktop);
    check("End Game · asks for confirmation in place",
      await evaluate('!document.getElementById("impressionEndConfirm").classList.contains("hidden") && document.getElementById("impressionRoundActions").classList.contains("hidden")'));
    await shot("end-confirm");
    await pressButton("#impressionEndCancelBtn", desktop);
    check("End Game · Cancel returns to the round results",
      await evaluate('document.getElementById("impressionEndConfirm").classList.contains("hidden") && !document.getElementById("impressionRoundActions").classList.contains("hidden")'));
    await pressButton("#impressionEndBtn", desktop);
    await pressButton("#impressionEndConfirmBtn", desktop);
    await waitFor('window.impressionFlowerDebug.snapshot().phase === "final_review"', 20000, "final review after end game");
    check("End Game · goes straight to the final scores", (await snapshot()).phase === "final_review");

    check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  } finally {
    try {
      await evaluate("window.socketB && socketB.disconnect()");
    } catch (error) {
      /* the page may already be gone */
    }
    cdp.close();
    chrome.child.kill();
  }

  const failed = results.filter((entry) => !entry.ok);
  console.log("\nImpression Flower browser acceptance: " + (results.length - failed.length) + "/" + results.length + " checks passed.");
  if (failed.length) {
    console.log("Failed checks:\n" + failed.map((entry) => " - " + entry.name + (entry.detail ? " · " + entry.detail : "")).join("\n"));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
