"use strict";
// Browser acceptance for Square Bird (方鸟 / fang_niao).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8794 node tests/fang_niao.browser.cjs
//
// Screenshots are written to tmp/fang_niao/.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8794";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "fang_niao");
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
];

const BIRD_CONFIG = [
  { id: "flamingo", name: "火烈鸟", count: 7, small: 2, big: 3, rarity: "极稀有" },
  { id: "owl", name: "猫头鹰", count: 10, small: 3, big: 4, rarity: "稀有" },
  { id: "toucan", name: "大嘴鸟", count: 10, small: 3, big: 4, rarity: "稀有" },
  { id: "duck", name: "鸭子", count: 10, small: 3, big: 4, rarity: "稀有" },
  { id: "pelican", name: "鹈鹕", count: 10, small: 3, big: 4, rarity: "稀有" },
  { id: "parrot", name: "鹦鹉", count: 13, small: 4, big: 6, rarity: "普通" },
  { id: "sparrow", name: "麻雀", count: 16, small: 4, big: 6, rarity: "普通" },
  { id: "magpie", name: "喜鹊", count: 20, small: 5, big: 7, rarity: "常见" },
];

const ROWS = [
  ["magpie", "sparrow", "sparrow", "owl", "parrot"],
  ["duck", "toucan", "flamingo", "magpie", "magpie", "duck"],
  ["parrot", "owl", "owl", "toucan", "sparrow", "magpie", "duck", "parrot", "pelican"],
  ["pelican", "flamingo", "toucan"],
];
// owl 3 (small 3), sparrow 4 (small 4), magpie 5 (small 5): three bankable flocks.
const HAND = ["owl", "owl", "owl", "sparrow", "sparrow", "sparrow", "sparrow", "magpie", "magpie", "magpie", "magpie", "magpie"];

function makeView(overrides) {
  return Object.assign({
    game_id: "fang_niao",
    you: "p1",
    phase: "lay",
    current_turn: "p1",
    rows: ROWS,
    deck_count: 47,
    discard_count: 6,
    players: [
      { player_id: "p1", name: "Calvin", seat: 0, is_bot: false, hand_count: HAND.length, collection: { duck: 1, owl: 2, magpie: 1 } },
      { player_id: "p2", name: "Alexandrina", seat: 1, is_bot: false, hand_count: 7, collection: { flamingo: 3, parrot: 1, sparrow: 1, toucan: 1 } },
      { player_id: "p3", name: "Bot 1", seat: 2, is_bot: true, hand_count: 5, collection: { pelican: 1, duck: 2 } },
    ],
    hand: HAND,
    collection: { duck: 1, owl: 2, magpie: 1 },
    legal_actions: ["play_birds"],
    bird_config: BIRD_CONFIG,
    bankable: ["owl", "sparrow", "magpie"],
    last_action: { type: "play", player_id: "p2", bird_type: "parrot", row_index: 2, side: "left", captured: 2, drew: 0 },
    winner: null,
    game_over: false,
    config: {},
  }, overrides || {});
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: Boolean(ok) });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " · " + detail : ""));
}
function step(name) {
  console.log("--> " + name);
}

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "fang-niao-chrome-"));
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
  const rawSend = cdp.send.bind(cdp);
  cdp.send = (method, params) => Promise.race([
    rawSend(method, params),
    new Promise((resolve, reject) => setTimeout(() => reject(new Error("CDP timeout: " + method)), 20000)),
  ]);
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
  const mouseMove = async (x, y) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x, y: y });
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
  const pressSelector = async (selector, vp, scroll) => {
    const rect = await rectOf(selector, scroll !== false);
    if (!rect) throw new Error("missing element " + selector);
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

  const inject = (view) => evaluate(`(() => {
    window.__fangNiaoSent = [];
    window.renderFangNiaoGameState({ game_type: "fang_niao", room_id: currentRoomState ? currentRoomState.room_id : "test", view: ${JSON.stringify(view)} });
    return true;
  })()`);

  // The shared Room Control may dock the game's Explain button in its own dock,
  // so it is looked up by id while Hint and Help are scoped to the game header.
  const headerBoxes = () => evaluate(`(() => {
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return r.width && r.height ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null;
    };
    const header = document.getElementById("fangNiaoHeaderActions");
    return {
      hint: rect(header.querySelector("#fangNiaoHintBtn")),
      help: rect(header.querySelector("#fangNiaoHelpBtn")),
      explain: rect(document.getElementById("fangNiaoExplainBtn")),
      reconnect: rect(document.getElementById("gameReconnectBtn")),
      title: rect(document.querySelector(".game-panel-title h2")),
    };
  })()`);

  const layout = () => evaluate(`(() => {
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const panel = document.getElementById("fangNiaoPanel");
    const visible = (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden";
    const inside = (parentSel) => Array.from(panel.querySelectorAll(parentSel)).filter(visible).flatMap((parent) => {
      const pr = parent.getBoundingClientRect();
      return Array.from(parent.querySelectorAll("*")).filter(visible).filter((child) => {
        const cr = child.getBoundingClientRect();
        if (!cr.width || !cr.height) return false;
        return cr.left < pr.left - 1.5 || cr.right > pr.right + 1.5 || cr.top < pr.top - 1.5 || cr.bottom > pr.bottom + 1.5;
      }).map((child) => parentSel + " > ." + String(child.className).split(" ")[0] + ":" + child.textContent.slice(0, 20));
    });
    const outside = Array.from(panel.querySelectorAll("*")).filter(visible).map(rect)
      .filter((box) => box.width && box.height && (box.right > window.innerWidth + 1 || box.left < -1));
    const spills = [].concat(
      inside(".fn-row"), inside(".fn-bird"), inside(".fn-player"), inside(".fn-side"),
      inside(".fn-chip"), inside(".fn-status"), inside(".fn-coll"), inside(".fn-meter"), inside(".fn-mask")
    );
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      panel: rect(panel),
      rows: Array.from(panel.querySelectorAll(".fn-row")).map(rect),
      tiles: Array.from(panel.querySelectorAll(".fn-bird")).map(rect),
      players: Array.from(panel.querySelectorAll(".fn-player")).map(rect),
      sides: Array.from(panel.querySelectorAll(".fn-side")).map(rect),
      rowSides: Array.from(panel.querySelectorAll(".fn-row")).map((row) => Array.from(row.querySelectorAll(".fn-side")).map(rect)),
      endBtn: rect(document.getElementById("fangNiaoEndBtn")),
      spills: spills,
      outside: outside.length,
    };
  })()`);

  try {
    step("boot and start a real room");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "fang_niao" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'fang_niao' && currentRoomState.status === 'lobby'", 10000, "room");
    await evaluate(`void socket.emit("room:add_bot", { name: "Bot 1" })`);
    await waitFor("currentRoomState.players.length === 2", 10000, "two players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor(`typeof window.renderFangNiaoGameState === "function" && !document.getElementById("fangNiaoPanel").classList.contains("hidden") && document.querySelectorAll("#fangNiaoRows .fn-row").length === 4`, 30000, "fang niao board");

    check("a real room renders 4 rows, a hand and 2 players",
      await evaluate(`document.querySelectorAll("#fangNiaoRows .fn-row").length === 4 && document.querySelectorAll("#fangNiaoHand .fn-bird").length >= 1 && document.querySelectorAll("#fangNiaoPlayers .fn-player").length === 2`));
    check("the panel shows the game title",
      await evaluate(`document.querySelector(".game-panel-title h2").textContent.trim() === "方鸟"`));
    check("the legacy help script is gone and no game-owned modal is used",
      await evaluate(`!document.querySelector('script[src*="fang_niao_help.js"]') && !document.getElementById("fangNiaoHelpModal") && !document.getElementById("fangNiaoExplainModal")`));

    // Stub the transport so injected fixtures stay deterministic.
    await evaluate(`window.__fangNiaoSent = []; window.sendAction = (action) => { window.__fangNiaoSent.push(action); };`);
    await setViewport(VIEWPORTS[2]);
    await inject(makeView());

    check("the viewer's turn raises the needs-action flag",
      await evaluate(`document.body.classList.contains("fang-niao-needs-action") && document.getElementById("fangNiaoTurn").classList.contains("is-yours")`));

    step("layout at every width");
    for (const vp of VIEWPORTS) {
      await setViewport(vp);
      await evaluate("window.scrollTo(0, 0)");
      await inject(makeView());
      const box = await layout();
      const header = await headerBoxes();
      check(vp.name + " · no horizontal page scroll", box.scrollWidth <= box.innerWidth, box.scrollWidth + " <= " + box.innerWidth);
      check(vp.name + " · nothing sticks out of the screen", box.outside === 0, box.outside + " boxes outside");
      check(vp.name + " · nothing spills out of its container", box.spills.length === 0, box.spills.slice(0, 4).join(" | "));
      check(vp.name + " · four fence rows do not overlap", box.rows.length === 4 && !anyOverlap(box.rows), box.rows.length + " rows");
      check(vp.name + " · row ends and cards stay in their own lane",
        box.rowSides.every((sides) => sides.length === 2) && !box.rowSides.some((sides) => overlaps(sides[0], sides[1])));
      check(vp.name + " · hand tiles do not overlap", box.tiles.length === 3 && !anyOverlap(box.tiles), box.tiles.length + " tiles");
      check(vp.name + " · player cards do not overlap", box.players.length === 3 && !anyOverlap(box.players));
      check(vp.name + " · hand tiles and row ends are finger sized",
        box.tiles.every((tile) => tile.height >= 40) && box.sides.every((side) => side.height >= 28),
        box.tiles.map((tile) => Math.round(tile.width) + "x" + Math.round(tile.height)).join(" ") + " / sides " + box.sides.map((side) => Math.round(side.height)).join(" "));
      check(vp.name + " · Hint sits left of Help on the same line",
        Boolean(header.hint && header.help) && header.hint.right <= header.help.left + 1 && Math.abs((header.hint.top + header.hint.bottom) / 2 - (header.help.top + header.help.bottom) / 2) < 3,
        JSON.stringify(header.hint && header.help ? { hintTop: Math.round(header.hint.top), helpTop: Math.round(header.help.top), hintH: Math.round(header.hint.height), helpH: Math.round(header.help.height) } : null));
      check(vp.name + " · header buttons do not overlap",
        !anyOverlap([header.hint, header.help, header.explain, header.reconnect]));
      check(vp.name + " · Reconnect shares the header row",
        Boolean(header.reconnect && header.hint) && Math.abs(header.reconnect.top - header.hint.top) < 16,
        JSON.stringify([header.reconnect && Math.round(header.reconnect.top), header.hint && Math.round(header.hint.top)]));
      check(vp.name + " · Explain stays reachable", Boolean(header.explain),
        header.explain ? Math.round(header.explain.width) + "x" + Math.round(header.explain.height) : "missing");
      check(vp.name + " · End Turn is hidden during the lay step",
        await evaluate(`document.getElementById("fangNiaoEndBtn").classList.contains("hidden")`));
      await shot("lay-" + vp.name);
    }

    step("phone interactions: lay");
    const phone = VIEWPORTS[1];
    await setViewport(phone);
    await inject(makeView());

    await pressSelector('#fangNiaoHand .fn-bird:nth-child(1)', phone);
    check("tapping a hand bird selects it and previews every row end",
      await evaluate(`document.querySelectorAll("#fangNiaoHand .fn-bird.is-selected").length === 1 && document.querySelectorAll("#fangNiaoRows .fn-side .fn-outcome").length === 8`),
      await evaluate(`Array.from(document.querySelectorAll("#fangNiaoRows .fn-side")).map((b) => b.textContent).join(" ")`));
    check("capturing ends are marked green",
      await evaluate(`document.querySelectorAll("#fangNiaoRows .fn-side.has-capture").length >= 1`));

    await pressSelector('#fangNiaoRows .fn-row:nth-child(1) .fn-side-left', phone);
    check("choosing a row end opens an in-place confirm mask",
      await evaluate(`document.querySelectorAll("#fangNiaoRows .fn-row.is-armed .fn-mask").length === 1 && document.querySelectorAll("#fangNiaoRows .fn-row.is-armed .fn-chip.is-captured").length >= 1`));
    check("the mask stays inside its row",
      await evaluate(`(() => {
        const row = document.querySelector("#fangNiaoRows .fn-row.is-armed").getBoundingClientRect();
        const mask = document.querySelector("#fangNiaoRows .fn-row.is-armed .fn-mask").getBoundingClientRect();
        return mask.left >= row.left - 1 && mask.right <= row.right + 1 && mask.top >= row.top - 1 && mask.bottom <= row.bottom + 1;
      })()`));
    check("the mask buttons fit in the mask",
      await evaluate(`(() => {
        const mask = document.querySelector("#fangNiaoRows .fn-row.is-armed .fn-mask").getBoundingClientRect();
        return Array.from(document.querySelectorAll("#fangNiaoRows .fn-row.is-armed .fn-mask .fn-btn")).every((btn) => {
          const r = btn.getBoundingClientRect();
          return r.left >= mask.left && r.right <= mask.right && r.top >= mask.top && r.bottom <= mask.bottom;
        });
      })()`));
    await shot("mask-play-390");
    await pressSelector('#fangNiaoRows .fn-row.is-armed .fn-btn-primary', phone);
    check("Place sends play_birds with the selected bird, row and side",
      await evaluate(`window.__fangNiaoSent.length === 1 && window.__fangNiaoSent[0].type === "play_birds" && window.__fangNiaoSent[0].bird_type === "owl" && window.__fangNiaoSent[0].row_index === 0 && window.__fangNiaoSent[0].side === "left"`),
      JSON.stringify(await evaluate("window.__fangNiaoSent")));

    await inject(makeView());
    await pressSelector('#fangNiaoHand .fn-bird:nth-child(2)', phone);
    check("selection alone sends nothing", await evaluate("window.__fangNiaoSent.length === 0"));
    await pressSelector('#fangNiaoPrompt', phone);
    check("tapping blank space clears the selection",
      await evaluate(`document.querySelectorAll("#fangNiaoHand .fn-bird.is-selected").length === 0 && document.querySelectorAll("#fangNiaoRows .fn-side .fn-outcome").length === 0`));
    check("there is no Clear button",
      await evaluate(`!document.getElementById("fangNiaoClearSelection") && !Array.from(document.querySelectorAll("#fangNiaoPanel button")).some((b) => b.textContent.trim() === "Clear")`));

    step("phone interactions: tooltips");
    await pressSelector('#fangNiaoRows .fn-row:nth-child(4) .fn-chip:nth-child(2)', phone);
    check("tapping a passive card shows a tooltip",
      await evaluate(`(() => { const tip = document.getElementById("fangNiaoTip"); const r = tip.getBoundingClientRect(); return !tip.classList.contains("hidden") && tip.textContent.includes("火烈鸟") && r.right <= window.innerWidth && r.left >= 0; })()`),
      await evaluate(`document.getElementById("fangNiaoTip").textContent`));
    await pressSelector('#fangNiaoRows .fn-row:nth-child(4) .fn-chip:nth-child(3)', phone);
    check("a second tap shows the latest tooltip",
      await evaluate(`document.getElementById("fangNiaoTip").textContent.includes("大嘴鸟")`),
      await evaluate(`document.getElementById("fangNiaoTip").textContent`));
    await sleep(3300);
    check("the tooltip auto-hides after 3 seconds",
      await evaluate(`document.getElementById("fangNiaoTip").classList.contains("hidden")`));

    step("phone interactions: bank");
    await inject(makeView({ phase: "bank", legal_actions: ["bank_birds", "end_turn"] }));
    check("the bank step shows bankable flocks and End Turn",
      await evaluate(`document.querySelectorAll("#fangNiaoHand .fn-bird.is-bankable").length === 3 && !document.getElementById("fangNiaoEndBtn").classList.contains("hidden")`),
      await evaluate(`String(document.querySelectorAll("#fangNiaoHand .fn-bird.is-bankable").length)`));
    await pressSelector('#fangNiaoHand .fn-bird.is-bankable:nth-child(1)', phone);
    check("tapping a bankable flock opens the in-place bank mask",
      await evaluate(`document.querySelectorAll("#fangNiaoHand .fn-mask-bank").length === 1`));
    await shot("mask-bank-390");
    await pressSelector('#fangNiaoHand .fn-mask-bank .fn-btn-primary', phone);
    check("Bank sends bank_birds",
      await evaluate(`window.__fangNiaoSent.length === 1 && window.__fangNiaoSent[0].type === "bank_birds" && window.__fangNiaoSent[0].bird_type === "owl"`),
      JSON.stringify(await evaluate("window.__fangNiaoSent")));
    await pressSelector('#fangNiaoEndBtn', phone);
    check("End Turn sends end_turn right after banking",
      await evaluate(`window.__fangNiaoSent.length === 2 && window.__fangNiaoSent[1].type === "end_turn"`),
      JSON.stringify(await evaluate("window.__fangNiaoSent")));

    step("Explain");
    await inject(makeView());
    await pressSelector('#fangNiaoExplainBtn', phone, false);
    check("Explain mode outlines explained elements",
      await evaluate(`document.body.classList.contains("obg-explaining") && document.querySelectorAll("#fangNiaoPanel .obg-has-explanation").length >= 20`),
      await evaluate(`String(document.querySelectorAll("#fangNiaoPanel .obg-has-explanation").length)`));
    await pressSelector('#fangNiaoRows .fn-row:nth-child(4) .fn-chip:nth-child(1)', phone);
    check("Explain describes the tapped card and exits explain mode",
      await evaluate(`(() => { const d = document.querySelector("dialog.obg-explain-dialog"); return !document.body.classList.contains("obg-explaining") && d && d.open && d.textContent.includes("鹈鹕") && d.textContent.includes("牌库共"); })()`),
      await evaluate(`(document.querySelector("dialog.obg-explain-dialog") || {}).textContent || ""`));
    await shot("explain-390");
    await escapeKey();
    check("Escape closes the explanation",
      await evaluate(`!document.querySelector("dialog.obg-explain-dialog") || !document.querySelector("dialog.obg-explain-dialog").open`));

    await inject(makeView());
    await pressSelector('#fangNiaoExplainBtn', phone, false);
    await pressSelector('#fangNiaoHand .fn-bird:nth-child(1)', phone);
    check("Explain mode blocks real actions and explains the hand card instead",
      await evaluate(`window.__fangNiaoSent.length === 0 && document.querySelectorAll("#fangNiaoHand .fn-bird.is-selected").length === 0 && document.querySelector("dialog.obg-explain-dialog").textContent.includes("手里 3 张")`));
    await escapeKey();

    step("Help");
    await inject(makeView());
    await evaluate("window.scrollTo(0, 0)");
    await pressSelector('#fangNiaoHeaderActions #fangNiaoHelpBtn', phone, false);
    check("Help opens with tabs and both languages",
      await evaluate(`(() => { const d = document.querySelector("dialog.obg-help-dialog[data-obg-help-game=fang_niao]:not(.obg-hint-dialog):not(.obg-explain-dialog)"); return d && d.open && d.querySelectorAll("[data-obg-help-tab]").length >= 5 && d.querySelectorAll("[data-obg-help-lang]").length === 2; })()`),
      await evaluate(`Array.from(document.querySelectorAll("dialog")).map((d) => d.className + "|" + (d.dataset.obgHelpGame || "") + "|" + d.open).join(" ; ")`));
    await shot("help-390");
    await pressSelector('dialog.obg-help-dialog[data-obg-help-game=fang_niao]:not(.obg-hint-dialog):not(.obg-explain-dialog) [data-obg-help-tab="birds"]', phone, false);
    check("switching Help tabs keeps the dialog open and lists birds with their emoji",
      await evaluate(`(() => { const d = document.querySelector("dialog.obg-help-dialog[data-obg-help-game=fang_niao]:not(.obg-hint-dialog):not(.obg-explain-dialog)"); return d.open && d.querySelector(".obg-help-body").textContent.includes("小群") && d.textContent.includes("火烈鸟(🦩)"); })()`),
      await evaluate(`document.querySelector("dialog.obg-help-dialog[data-obg-help-game=fang_niao]:not(.obg-hint-dialog):not(.obg-explain-dialog) .obg-help-body").textContent.slice(0, 120)`));
    await pressSelector('dialog.obg-help-dialog[data-obg-help-game=fang_niao]:not(.obg-hint-dialog):not(.obg-explain-dialog) [data-obg-help-lang="en"]', phone, false);
    check("Help switches to English",
      await evaluate(`document.querySelector("dialog.obg-help-dialog[data-obg-help-game=fang_niao]:not(.obg-hint-dialog):not(.obg-explain-dialog) .obg-help-body").textContent.includes("Small flock")`));
    await escapeKey();
    check("Escape closes Help",
      await evaluate(`!document.querySelector("dialog.obg-help-dialog[data-obg-help-game=fang_niao]:not(.obg-hint-dialog):not(.obg-explain-dialog)") || !document.querySelector("dialog.obg-help-dialog[data-obg-help-game=fang_niao]:not(.obg-hint-dialog):not(.obg-explain-dialog)").open`));
    await evaluate(`window.obgHelpSetLang && window.obgHelpSetLang("zh")`);

    step("Hint");
    await inject(makeView());
    await evaluate("window.scrollTo(0, 0)");
    await pressSelector('#fangNiaoHeaderActions #fangNiaoHintBtn', phone, false);
    check("Hint lists ranked advice with reasons and a jump button",
      await evaluate(`(() => { const d = document.querySelector("dialog.obg-hint-dialog"); return d && d.open && d.querySelectorAll(".fn-hint-item").length >= 2 && d.querySelectorAll(".fn-hint-pri").length >= 2 && d.querySelectorAll(".fn-hint-reason").length >= 2 && d.querySelectorAll("[data-fn-hint='play']").length >= 1; })()`),
      await evaluate(`(document.querySelector("dialog.obg-hint-dialog") || {}).textContent?.slice(0, 140) || ""`));
    await shot("hint-390");
    await pressSelector("dialog.obg-hint-dialog [data-fn-hint='play']", phone, false);
    check("Show me selects the bird and arms the row end",
      await evaluate(`document.querySelectorAll("#fangNiaoRows .fn-row.is-armed").length === 1 && document.querySelectorAll("#fangNiaoHand .fn-bird.is-selected").length === 1 && !document.querySelector("dialog.obg-hint-dialog").open`));

    step("waiting and game over");
    await inject(makeView({ current_turn: "p2" }));
    check("waiting shows whose turn it is and hides End Turn",
      await evaluate(`document.getElementById("fangNiaoTurn").textContent.includes("Alexandrina") && document.getElementById("fangNiaoEndBtn").classList.contains("hidden") && !document.body.classList.contains("fang-niao-needs-action")`));
    const over = makeView({ phase: "game_over", legal_actions: [], game_over: true, winner: "p2", current_turn: "p2" });
    over.players[1].collection = { flamingo: 3, parrot: 1, sparrow: 1, toucan: 1, owl: 1, duck: 1, magpie: 1 };
    await inject(over);
    check("game over shows the winner and the win condition",
      await evaluate(`(() => { const r = document.getElementById("fangNiaoResult"); return !r.classList.contains("hidden") && r.textContent.includes("Alexandrina") && r.textContent.includes("7 different birds") && document.querySelectorAll("#fangNiaoPlayers .fn-player.is-winner").length === 1 && document.querySelectorAll("#fangNiaoHand .fn-bird.is-selected").length === 0; })()`),
      await evaluate(`document.getElementById("fangNiaoResult").textContent`));
    await shot("gameover-390");

    step("desktop hover");
    const desktop = VIEWPORTS[3];
    await setViewport(desktop);
    await inject(makeView());
    const chip = await rectOf('#fangNiaoRows .fn-row:nth-child(1) .fn-chip:nth-child(1)', true);
    await mouseMove(chip.x, chip.y);
    await sleep(250);
    check("hovering a card on desktop shows its tooltip",
      await evaluate(`!document.getElementById("fangNiaoTip").classList.contains("hidden") && document.getElementById("fangNiaoTip").textContent.includes("喜鹊")`),
      await evaluate(`document.getElementById("fangNiaoTip").textContent`));
    await shot("hover-1440");

    check("no uncaught page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  } finally {
    cdp.close();
    chrome.child.kill();
  }

  const failed = results.filter((result) => !result.ok);
  console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
  process.exit(failed.length ? 1 : 0);
}

const watchdog = setTimeout(() => {
  console.error("watchdog: the browser run did not finish in time");
  process.exit(2);
}, 240000);
watchdog.unref();

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
