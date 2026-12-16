"use strict";
// Browser acceptance for Catan (卡坦岛).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:8793 node tests/catan.browser.cjs
//
// Screenshots are written to tmp/catan/. Set CATAN_FAST=1 to stop after the
// layout and interaction checks instead of playing a whole game.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8793";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "catan");
const FAST = process.env.CATAN_FAST === "1";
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "catan-chrome-"));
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

  // Navigation / context loss wipes injected helpers; record it for diagnostics.
  const navigations = [];
  cdp.on((message) => {
    if (message.method === "Page.frameNavigated") navigations.push("navigated:" + message.params.frame.url);
    if (message.method === "Runtime.executionContextsCleared") navigations.push("contexts-cleared");
  });
  const evaluate = async (expression) => {
    const result = await cdp.send("Runtime.evaluate", { expression: expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      throw new Error("page error: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    }
    // An expression that evaluates to a function was defined but never called.
    if (result.result && result.result.type === "function") {
      throw new Error("expression produced a function instead of running it: " + expression.slice(0, 120));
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
  const snapshot = () => evaluate("window.catanDebug.snapshot()");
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
    if (!node || !node.getClientRects().length) return null;
    node.scrollIntoView({ block: "nearest", inline: "nearest" });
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
  const pressText = async (text, vp) => {
    const rect = await evaluate(`(() => {
      const wanted = ${JSON.stringify(text)};
      const buttons = Array.from(document.querySelectorAll("#catanPanel button")).filter((node) => node.getClientRects().length > 0);
      const node = buttons.find((item) => item.textContent.trim() === wanted);
      if (!node) return null;
      node.scrollIntoView({ block: "nearest", inline: "nearest" });
      const r = node.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: Boolean(node.disabled) };
    })()`);
    if (!rect) {
      console.log("  (no button labelled " + text + ")");
      return false;
    }
    await press(rect.x, rect.y, vp);
    await sleep(220);
    return true;
  };
  const escapeKey = async () => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(250);
  };
  // Empty space: the status line at the top of the panel carries no tip and no action.
  const emptySpot = async () => {
    await evaluate("window.scrollTo(0, 0)");
    await sleep(200);
    return evaluate(`(() => { const node = document.getElementById("catanStatus"); const r = node.getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; })()`);
  };
  const setLanguage = async (lang, vp) => {
    await pressButton("#catanHelpBtn", vp);
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='" + lang + "']", vp);
    await escapeKey();
  };
  const overlaps = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const anyOverlap = (boxes) => boxes.some((box, index) => boxes.some((other, otherIndex) => otherIndex > index && overlaps(box, other)));

  const layout = () => evaluate(`(() => {
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const visible = (node) => node && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden";
    const panel = document.getElementById("catanPanel");
    const ids = ["catanStatus", "catanPrompt", "catanBoard", "catanReview", "catanPlayers", "catanMine", "catanTrade", "catanLogWrap"];
    const sections = {};
    ids.forEach((id) => { sections[id] = visible(document.getElementById(id)) ? rect(document.getElementById(id)) : null; });
    const all = Array.from(panel.querySelectorAll("*")).filter(visible);
    const outside = all.map((node) => ({ node: node, box: rect(node) }))
      .filter((entry) => entry.box.width > 0 && entry.box.height > 0 && (entry.box.right > window.innerWidth + 1 || entry.box.left < -1));
    const spills = all.filter((node) => {
      if (node.closest("svg") || node.closest("details.ct-log")) return false;
      const style = getComputedStyle(node);
      if (style.textOverflow === "ellipsis" || /auto|scroll|hidden/.test(style.overflowY + " " + style.overflowX)) return false;
      if (node.clientWidth === 0 || node.clientHeight === 0) return false;
      return node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2;
    });
    const boxes = (selector) => Array.from(panel.querySelectorAll(selector)).filter(visible).map(rect);
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      panel: rect(panel),
      panelScrollWidth: panel.scrollWidth,
      panelClientWidth: panel.clientWidth,
      sections: sections,
      outside: outside.length,
      outsideDetail: outside.slice(0, 6).map((entry) => {
        const name = entry.node.className && entry.node.className.baseVal !== undefined ? entry.node.className.baseVal : String(entry.node.className || "");
        return entry.node.tagName + (entry.node.id ? "#" + entry.node.id : "") + "." + name.slice(0, 40) + " [" + Math.round(entry.box.left) + ".." + Math.round(entry.box.right) + "] " + entry.node.textContent.trim().slice(0, 30);
      }),
      spills: spills.map((node) => node.tagName + "." + String(node.className).slice(0, 40) + ":" + node.textContent.trim().slice(0, 30) + " (+" + (node.scrollWidth - node.clientWidth) + "x" + (node.scrollHeight - node.clientHeight) + ")"),
      chips: boxes("#catanHand .ct-chip"),
      builds: boxes("#catanBuilds .ct-build"),
      players: boxes("#catanPlayers .ct-player"),
      hexes: panel.querySelectorAll("#catanBoard .ct-hex").length,
      ports: panel.querySelectorAll("#catanBoard .ct-port").length,
      header: {
        hint: rect(document.getElementById("catanHintBtn")),
        help: rect(document.getElementById("catanHelpBtn")),
        explain: rect(document.getElementById("catanExplainBtn")),
        reconnect: rect(document.getElementById("gameReconnectBtn")),
      },
      dock: (() => {
        const node = document.getElementById("roomControlsPanel");
        return { needs: document.body.classList.contains("ct-needs-action"), collapsed: node.classList.contains("collapsed"), drawerClosed: document.body.classList.contains("room-controls-drawer-closed"), border: getComputedStyle(node).borderTopColor };
      })(),
    };
  })()`);

  const checkLayout = async (vp, label) => {
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(250);
    const box = await layout();
    const tag = vp.name + " · " + label;
    check(tag + " · no horizontal overflow", box.scrollWidth <= box.innerWidth && box.panelScrollWidth <= box.panelClientWidth + 1, box.scrollWidth + " <= " + box.innerWidth + ", panel " + box.panelScrollWidth + "/" + box.panelClientWidth);
    check(tag + " · nothing sticks out of the screen", box.outside === 0, box.outside + " boxes outside" + (box.outsideDetail.length ? ": " + box.outsideDetail.join(" | ") : ""));
    check(tag + " · no text spills out of its box", box.spills.length === 0, box.spills.slice(0, 4).join(" | "));
    check(tag + " · panels do not overlap", !anyOverlap(Object.values(box.sections).filter(Boolean)), Object.entries(box.sections).filter(([, value]) => value).map(([key, value]) => key + " " + Math.round(value.top) + "-" + Math.round(value.bottom)).join(", "));
    check(tag + " · board fills the width", box.sections.catanBoard && box.sections.catanBoard.width >= Math.min(box.innerWidth - 28, 560), Math.round(box.sections.catanBoard?.width || 0) + "px of " + box.innerWidth);
    check(tag + " · hand chips do not overlap", box.chips.length === 5 && !anyOverlap(box.chips), box.chips.length + " chips");
    check(tag + " · build buttons do not overlap", box.builds.length === 4 && !anyOverlap(box.builds), box.builds.length + " buttons");
    check(tag + " · player rows do not overlap", box.players.length >= 3 && !anyOverlap(box.players), box.players.length + " rows");
    check(tag + " · Hint sits left of Help on one line", box.header.hint && box.header.help && box.header.hint.right <= box.header.help.left + 1 && Math.abs(box.header.hint.top - box.header.help.top) < 4 && box.header.help.height < 44 && (!box.header.reconnect || box.header.reconnect.height < 44),
      "hint top " + Math.round(box.header.hint?.top || 0) + " h " + Math.round(box.header.hint?.height || 0) + " | help top " + Math.round(box.header.help?.top || 0) + " h " + Math.round(box.header.help?.height || 0) + " | explain top " + Math.round(box.header.explain?.top || 0) + " | reconnect h " + Math.round(box.header.reconnect?.height || 0));
    if (vp.mobile && vp.width >= 390) {
      if (label === "main") {
        check(tag + " · board and my controls share the first screen", box.sections.catanBoard.bottom <= box.innerHeight && box.sections.catanMine.bottom <= box.innerHeight,
          "board to " + Math.round(box.sections.catanBoard.bottom) + ", my panel " + Math.round(box.sections.catanMine.top) + "-" + Math.round(box.sections.catanMine.bottom) + " of " + box.innerHeight);
      } else {
        check(tag + " · board and the review panel share the first screen", box.sections.catanBoard.bottom <= box.innerHeight && box.sections.catanReview.top < box.innerHeight && box.sections.catanReview.bottom <= box.innerHeight,
          "board to " + Math.round(box.sections.catanBoard.bottom) + ", review " + Math.round(box.sections.catanReview.top) + "-" + Math.round(box.sections.catanReview.bottom) + " of " + box.innerHeight);
      }
    }
    if (vp.mobile && label !== "main" && box.sections.catanReview) {
      const reviewButton = await evaluate(`(() => {
        const node = document.querySelector("#catanReview .ct-review-actions button");
        if (!node) return null;
        const r = node.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      })()`);
      check(tag + " · the review button stays on the first screen", Boolean(reviewButton) && reviewButton.bottom <= box.innerHeight,
        reviewButton ? Math.round(reviewButton.top) + "-" + Math.round(reviewButton.bottom) + " of " + box.innerHeight : "no button");
    }
    if (!vp.mobile && box.sections.catanReview) {
      check(tag + " · the review panel and its button stay on the first screen", box.sections.catanReview.bottom <= box.innerHeight,
        "review " + Math.round(box.sections.catanReview.top) + "-" + Math.round(box.sections.catanReview.bottom) + " of " + box.innerHeight);
    }
    if (box.dock.needs && (box.dock.collapsed || box.dock.drawerClosed)) {
      check(tag + " · the hidden Room Control dock turns red while I must act", box.dock.border === "rgb(200, 85, 61)", box.dock.border);
    }
    console.log("  info " + tag + " · page " + box.scrollWidth + "x" + box.scrollHeight + " panel " + Math.round(box.panel.width) + "px, hexes " + box.hexes + ", ports " + box.ports);
    await shot(vp.name + "-" + label);
    return box;
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");

    const catalog = await evaluate(`fetch("/api/games?compact=true").then((r) => r.json()).then((data) => {
      const game = data.games.find((item) => item.game_id === "catan");
      return game ? { name: game.name, zh: game.name_zh, ai: game.has_strategic_ai, min: game.min_players, max: game.max_players } : null;
    })`);
    check("Select Game catalog lists Catan with a strategic AI mark", catalog && catalog.name === "Catan" && catalog.zh === "卡坦岛" && catalog.ai === true && catalog.min === 3 && catalog.max === 4, JSON.stringify(catalog));

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "catan" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'catan' && currentRoomState.status === 'lobby'", 10000, "room");
    for (const name of ["Ada", "Grace", "Linus"]) {
      await evaluate(`void socket.emit("room:add_bot", { name: ${JSON.stringify(name)} })`);
      await sleep(200);
    }
    await waitFor("currentRoomState.players.length === 4", 10000, "four players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id })");
    await waitFor("window.catanDebug && document.querySelectorAll('#catanBoard .ct-hex').length === 19 && document.querySelectorAll('#catanBoard .ct-port').length === 9", 30000, "catan board");

    await evaluate(`(() => {
      const pips = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
      const current = () => window.catanDebug.view();
      const vertexScore = (id) => {
        const v = current();
        const hexById = {};
        v.board.hexes.forEach((hex) => { hexById[hex.id] = hex; });
        const vertex = v.board.vertices.find((item) => item.id === id);
        return (vertex ? vertex.hexes : []).reduce((sum, hexId) => sum + (pips[hexById[hexId]?.number] || 0), 0);
      };
      window.__ctTest = {
        bestVertex(ids) {
          return ids.slice().sort((a, b) => vertexScore(b) - vertexScore(a) || (a < b ? -1 : 1))[0] || null;
        },
        bestEdge(ids) {
          const v = current();
          const edgeById = {};
          v.board.edges.forEach((edge) => { edgeById[edge.id] = edge; });
          const score = (id) => {
            const edge = edgeById[id];
            return edge ? Math.max(vertexScore(edge.a), vertexScore(edge.b)) : 0;
          };
          return ids.slice().sort((a, b) => score(b) - score(a) || (a < b ? -1 : 1))[0] || null;
        },
        robberHex(ids) {
          const v = current();
          const hexById = {};
          v.board.hexes.forEach((hex) => { hexById[hex.id] = hex; });
          const vById = {};
          v.board.vertices.forEach((vertex) => { vById[vertex.id] = vertex; });
          const owners = (hexId) => (hexById[hexId]?.vertices || []).map((id) => vById[id]?.building?.owner).filter(Boolean);
          const rank = (hexId) => {
            const list = owners(hexId);
            return (list.some((owner) => owner !== v.you) ? 6 : 0) - (list.includes(v.you) ? 12 : 0) + (pips[hexById[hexId]?.number] || 0);
          };
          return ids.slice().sort((a, b) => rank(b) - rank(a) || (a < b ? -1 : 1))[0] || null;
        },
        choosePiece() {
          const v = current();
          const t = v.targets || {};
          if (v.afford.city && (t.city || []).length) return "city";
          if (v.afford.settlement && (t.settlement || []).length) return "settlement";
          if (v.afford.road && (t.road || []).length) return "road";
          return null;
        },
        chooseBuild() {
          const v = current();
          const t = v.targets || {};
          if (v.afford.city && (t.city || []).length) return "city";
          if (v.afford.settlement && (t.settlement || []).length) return "settlement";
          if (v.afford.road && (t.road || []).length) return "road";
          if (v.afford.dev_card && v.dev_deck_count > 0) return "dev_card";
          return null;
        },
        playableDev() {
          const card = (current().your_dev_cards || []).find((item) => item.playable);
          return card ? card.kind : null;
        },
      };
      return true;
    })()`);

    // In-page autoplayer for the long stretch of a full game. It sends my
    // moves through the same game:action channel as the buttons; the checks
    // below still use real clicks at every milestone.
    await evaluate(`(() => {
      const RES = ["brick", "lumber", "wool", "grain", "ore"];
      const test = window.__ctTest;
      const auto = {
        enabled: false,
        holdBuild: true,
        holdDev: true,
        holdReview: true,
        lastRevision: -1,
        sent: 0,
        errors: [],
        decide() {
          const v = window.catanDebug.view();
          if (!v || !v.legal_actions || !v.legal_actions.length) return null;
          const me = v.you;
          const legal = v.legal_actions;
          const targets = v.targets || {};
          const phase = v.phase;
          if (phase === "setup_settlement") {
            const id = test.bestVertex(targets.setup_settlement || []);
            return id ? { type: "place_setup_settlement", vertex_id: id } : null;
          }
          if (phase === "setup_road") {
            const id = test.bestEdge(targets.setup_road || []);
            return id ? { type: "place_setup_road", edge_id: id } : null;
          }
          if (phase === "roll") return { type: "roll_dice" };
          if (phase === "discard") {
            const need = v.pending_discards[me] || 0;
            if (!need) return null;
            const bundle = {};
            let left = need;
            RES.slice().sort((a, b) => (v.your_hand[b] || 0) - (v.your_hand[a] || 0)).forEach((res) => {
              const take = Math.min(left, v.your_hand[res] || 0);
              if (take > 0) { bundle[res] = take; left -= take; }
            });
            return { type: "discard", bundle: bundle };
          }
          if (phase === "robber_move") {
            const id = test.robberHex(targets.robber_hexes || []);
            return id ? { type: "move_robber", hex_id: id } : null;
          }
          if (phase === "robber_steal") {
            const target = (targets.steal_targets || [])[0];
            return target ? { type: "choose_steal_target", target_player_id: target } : null;
          }
          if (phase === "road_building") {
            const id = test.bestEdge(targets.free_road || []);
            return id ? { type: "place_free_road", edge_id: id } : { type: "skip_free_road" };
          }
          if (phase === "year_of_plenty") {
            const available = RES.filter((res) => (v.bank[res] || 0) > 0);
            return available.length >= 2 ? { type: "choose_year_of_plenty", resources: [available[0], available[1]] } : null;
          }
          if (phase === "monopoly") return { type: "choose_monopoly", resource: "ore" };
          if (phase === "round_review") return this.holdReview ? null : { type: "confirm_review" };
          if (phase === "main" && v.active_player_id === me) {
            const piece = test.choosePiece();
            if (piece && legal.includes("build_" + piece)) {
              // Hold the turn here so the node side can run its real-click
              // build checks before the autoplayer spends the resources.
              if (this.holdBuild) return null;
              const id = piece === "road" ? test.bestEdge(targets.road || []) : test.bestVertex(targets[piece] || []);
              if (id) return piece === "road" ? { type: "build_road", edge_id: id } : { type: "build_" + piece, vertex_id: id };
            }
            if (v.afford.dev_card && v.dev_deck_count > 0 && legal.includes("buy_dev_card")) {
              if (this.holdDev) return null;
              return { type: "buy_dev_card" };
            }
            const dev = test.playableDev();
            if (dev && legal.includes("play_dev_card")) return { type: "play_dev_card", kind: dev };
            if (legal.includes("end_turn")) return { type: "end_turn" };
          }
          if (legal.includes("respond_trade")) return { type: "respond_trade", response: "decline" };
          return null;
        },
        tick() {
          if (!this.enabled) return;
          const v = window.catanDebug.view();
          if (!v || v.revision === this.lastRevision) return;
          const action = this.decide();
          if (!action) return;
          this.lastRevision = v.revision;
          this.sent += 1;
          socket.emit("game:action", { action: action });
        },
      };
      socket.on("system:error", (payload) => { if (auto.enabled) auto.errors.push(String(payload?.message || payload)); });
      window.__ctAuto = auto;
      setInterval(() => auto.tick(), 120);
      return true;
    })()`);

    const injected = await evaluate("[typeof window.__ctTest.bestVertex, typeof window.__ctTest.bestEdge, typeof window.__ctTest.robberHex, typeof window.__ctTest.choosePiece, typeof window.__ctTest.chooseBuild, typeof window.__ctTest.playableDev, typeof window.__ctAuto.decide].join(',')");
    if (injected !== "function,function,function,function,function,function,function") throw new Error("helper injection failed: " + injected + " · " + JSON.stringify(navigations));

    check("the game panel shows the themed title", await evaluate(`document.querySelector(".game-panel").dataset.gameTheme === "catan" && document.querySelector(".game-panel-title h2").textContent.includes("卡坦岛")`));
    check("the island has 19 hexes, 9 ports and number tokens", await evaluate(`document.querySelectorAll("#catanBoard .ct-hex").length === 19 && document.querySelectorAll("#catanBoard .ct-port").length === 9 && document.querySelectorAll("#catanBoard text").length >= 18`));
    check("the robber starts on the desert", await evaluate(`(() => { const v = window.catanDebug.view(); return v.board.hexes.filter((hex) => hex.robber).length === 1 && v.board.hexes.find((hex) => hex.robber).terrain === "desert"; })()`));
    await evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
    await sleep(300);

    // One real click per phase drives my decisions for the whole session.
    const uiStep = async (vp) => {
      const snap = await snapshot();
      if (!(await evaluate("typeof window.__ctTest === 'object'"))) {
        throw new Error("test helpers vanished before uiStep; phase " + snap.phase + " · " + JSON.stringify(navigations));
      }
      if (!snap.legal.length) return false;
      const phase = snap.phase;
      if (phase === "setup_settlement") {
        const id = await evaluate("window.__ctTest.bestVertex(window.catanDebug.view().targets.setup_settlement || [])");
        if (!id) return false;
        await pressButton('#catanBoard [data-ct-vertex="' + id + '"]', vp);
      } else if (phase === "setup_road") {
        const id = await evaluate("window.__ctTest.bestEdge(window.catanDebug.view().targets.setup_road || [])");
        if (!id) return false;
        await pressButton('#catanBoard [data-ct-edge="' + id + '"]', vp);
      } else if (phase === "roll") {
        await pressText("Roll Dice", vp);
      } else if (phase === "discard") {
        const plan = await evaluate(`(() => { const v = window.catanDebug.view(); return { need: v.pending_discards[v.you] || 0, hand: v.your_hand }; })()`);
        if (!plan.need) return false;
        let left = plan.need;
        for (const res of ["brick", "lumber", "wool", "grain", "ore"]) {
          for (let index = 0; index < (plan.hand[res] || 0) && left > 0; index += 1) {
            await pressButton('#catanHand [data-ct-res="' + res + '"]', vp);
            left -= 1;
          }
        }
        await pressText("Discard " + plan.need, vp);
      } else if (phase === "robber_move") {
        const id = await evaluate("window.__ctTest.robberHex(window.catanDebug.view().targets.robber_hexes || [])");
        if (!id) return false;
        await pressButton('#catanBoard [data-ct-hex="' + id + '"]', vp);
      } else if (phase === "robber_steal") {
        await pressButton("#catanPrompt .ct-btn", vp);
      } else if (phase === "road_building") {
        const id = await evaluate("window.__ctTest.bestEdge(window.catanDebug.view().targets.free_road || [])");
        if (id) await pressButton('#catanBoard [data-ct-edge="' + id + '"]', vp);
        else await pressText("Skip", vp);
      } else if (phase === "year_of_plenty") {
        await pressButton('#catanHand [data-ct-res="ore"]', vp);
        await pressButton('#catanHand [data-ct-res="grain"]', vp);
        await pressText("Take 2", vp);
      } else if (phase === "monopoly") {
        await pressButton('#catanHand [data-ct-res="ore"]', vp);
        await pressText("Name it", vp);
      } else if (phase === "main") {
        const kind = await evaluate("window.__ctTest.chooseBuild()");
        if (kind === "dev_card") {
          await pressButton('#catanBuilds [data-ct-build="dev_card"]', vp);
          await pressText("Buy", vp);
        } else if (kind) {
          await pressButton('#catanBuilds [data-ct-build="' + kind + '"]', vp);
          const id = kind === "road"
            ? await evaluate("window.__ctTest.bestEdge(window.catanDebug.view().targets.road || [])")
            : await evaluate("window.__ctTest.bestVertex(window.catanDebug.view().targets." + kind + " || [])");
          if (id) await pressButton(kind === "road" ? '#catanBoard [data-ct-edge="' + id + '"]' : '#catanBoard [data-ct-vertex="' + id + '"]', vp);
          else await pressText("Cancel", vp);
        } else {
          const dev = await evaluate("window.__ctTest.playableDev()");
          if (dev) await pressButton('#catanDevs button[data-ct-dev="' + dev + '"]', vp);
          else await pressText("End Turn", vp);
        }
      } else if (phase === "round_review") {
        await pressText("Next Round", vp);
      } else {
        return false;
      }
      await sleep(80);
      return true;
    };

    // Build mode, empty-space cancel, Escape cancel and touch-drag safety. This
    // runs the first time a piece is affordable, inside the full game.
    let buildChecksDone = false;
    const runBuildChecks = async (vp) => {
      const current = await snapshot();
      const buildable = ["road", "settlement", "city"].find((kind) => current.legal.includes("build_" + kind));
      if (!buildable) return false;
      await setViewport(vp);
      await pressButton('#catanBuilds [data-ct-build="' + buildable + '"]', vp);
      check("choosing a piece highlights every legal spot", await evaluate(`window.catanDebug.snapshot().mode === ${JSON.stringify(buildable)} && document.querySelectorAll("#catanBoard .ct-target").length > 0 && document.querySelectorAll("#catanBuilds .ct-build.ct-selected").length === 1`));
      const empty = await emptySpot();
      await press(empty.x, empty.y, vp);
      await sleep(200);
      check("tapping empty space clears the build mode", (await snapshot()).mode === null);
      check("no Clear Selection button exists", !(await evaluate(`Array.from(document.querySelectorAll("#catanPanel button")).some((node) => /clear selection/i.test(node.textContent))`)));

      await pressButton('#catanBuilds [data-ct-build="' + buildable + '"]', vp);
      await escapeKey();
      check("Escape clears the build mode", (await snapshot()).mode === null);

      await pressButton('#catanBuilds [data-ct-build="' + buildable + '"]', vp);
      const beforeDrag = await snapshot();
      const dragTarget = await rectOf("#catanBoard .ct-target");
      if (dragTarget) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: dragTarget.x, y: dragTarget.y, id: 1 }] });
        for (let offset = 20; offset <= 80; offset += 20) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: dragTarget.x, y: dragTarget.y + offset, id: 1 }] });
          await sleep(20);
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await sleep(350);
        const afterDrag = await snapshot();
        check("a scroll drag over a build target does not build", afterDrag.revision === beforeDrag.revision && afterDrag.mode === beforeDrag.mode, "rev " + beforeDrag.revision + " -> " + afterDrag.revision);
      }
      const id = buildable === "road"
        ? await evaluate("window.__ctTest.bestEdge(window.catanDebug.view().targets.road || [])")
        : await evaluate("window.__ctTest.bestVertex(window.catanDebug.view().targets." + buildable + " || [])");
      const beforeBuild = (await snapshot()).revision;
      if (id) {
        await pressButton(buildable === "road" ? '#catanBoard [data-ct-edge="' + id + '"]' : '#catanBoard [data-ct-vertex="' + id + '"]', vp);
        await waitFor(`window.catanDebug.snapshot().revision > ${beforeBuild}`, 8000, "build " + buildable);
        check("tapping a highlighted spot builds the piece", await evaluate(`window.catanDebug.snapshot().mode === null && window.catanDebug.snapshot().revision > ${beforeBuild}`));
      }
      await shot("phone-build");
      buildChecksDone = true;
      return true;
    };

    // Development card purchase mask, the first time one is affordable.
    let devChecksDone = false;
    const runDevChecks = async (vp) => {
      const before = await snapshot();
      await setViewport(vp);
      await pressButton('#catanBuilds [data-ct-build="dev_card"]', vp);
      check("buying a development card asks in place", await evaluate(`document.querySelectorAll("#catanBuilds .ct-buy-mask").length === 1 && Array.from(document.querySelectorAll("#catanBuilds .ct-buy-mask button")).some((node) => node.textContent.trim() === "Buy")`));
      await pressText("Cancel", vp);
      check("Cancel closes the mask without buying", await evaluate(`document.querySelectorAll("#catanBuilds .ct-buy-mask").length === 0 && window.catanDebug.snapshot().revision === ${before.revision}`));
      await pressButton('#catanBuilds [data-ct-build="dev_card"]', vp);
      await pressText("Buy", vp);
      await waitFor(`window.catanDebug.snapshot().revision > ${before.revision}`, 8000, "dev card");
      check("Buy adds the card to my development cards", await evaluate(`window.catanDebug.view().your_dev_cards.length >= 1 && document.querySelectorAll("#catanDevs .ct-dev").length >= 1`));
      devChecksDone = true;
      return true;
    };

    // Setup: two settlements and two roads, clicked on the board.
    const desktop = VIEWPORTS[3];
    const phone = VIEWPORTS[1];
    await setViewport(desktop);
    const setupDeadline = Date.now() + 90000;
    let placed = 0;
    while (Date.now() < setupDeadline && placed < 2) {
      const snap = await snapshot();
      if (snap.phase !== "setup_settlement" && snap.phase !== "setup_road") break;
      if (snap.active !== snap.you) { await sleep(150); continue; }
      if (snap.phase === "setup_road") placed += 1;
      if (!(await uiStep(desktop))) await sleep(150);
      await sleep(120);
    }
    await waitFor("(() => { const s = window.catanDebug.snapshot(); return s.phase !== 'setup_settlement' && s.phase !== 'setup_road'; })()", 60000, "setup to finish");
    check("setup places my two settlements and two roads on the board", await evaluate(`(() => {
      const v = window.catanDebug.view();
      const me = v.players.find((player) => player.player_id === v.you);
      const roads = v.board.edges.filter((edge) => edge.owner === v.you).length;
      return me.settlements === 2 && roads === 2 && document.querySelectorAll("#catanBoard .ct-road").length >= 8;
    })()`));
    check("the second settlement pays one card per adjacent hex", await evaluate(`Object.values(window.catanDebug.view().your_hand).reduce((sum, value) => sum + value, 0) >= 1`));
    await shot("desktop-setup");

    // My first real turn: roll, then stop in the main phase for the UI checks.
    await waitFor("(() => { const s = window.catanDebug.snapshot(); return s.phase === 'roll' && s.active === s.you; })()", 60000, "my roll");
    await setViewport(phone);
    await pressText("Roll Dice", phone);
    await waitFor("window.catanDebug.snapshot().dice !== null", 10000, "dice");
    check("Roll Dice rolls two dice and shows the total", await evaluate(`(() => { const v = window.catanDebug.view(); return Array.isArray(v.dice.values) && v.dice.values.length === 2 && v.dice.total === v.dice.values[0] + v.dice.values[1] && document.querySelectorAll("#catanDice .ct-die").length === 2 && document.querySelector("#catanDice .ct-total").textContent === String(v.dice.total); })()`));
    for (let guard = 0; guard < 40; guard += 1) {
      const snap = await snapshot();
      if (snap.phase === "main") break;
      if (!(await uiStep(phone))) await sleep(150);
    }
    await waitFor("window.catanDebug.snapshot().phase === 'main' && window.catanDebug.snapshot().active === window.catanDebug.snapshot().you", 15000, "my main phase");

    // Layout acceptance at all four widths while the full UI is on screen.
    for (const vp of VIEWPORTS) await checkLayout(vp, "main");

    // Phone interactions.
    await setViewport(phone);
    await pressButton("#catanHelpBtn", phone);
    check("Help opens with tabs", await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="catan"][open]')) && document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]").length >= 5`));
    await pressButton("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone);
    check("Help switches to English", await evaluate(`document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("The first player to reach 10 points")`));
    const tabs = await evaluate(`Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]")).map((node) => ({ id: node.dataset.obgHelpTab, text: node.textContent }))`);
    check("Help has a tab for the island, the turn, building, trading and scoring", ["board", "turn", "build", "trade", "score"].every((id) => tabs.some((tab) => tab.id === id)), tabs.map((tab) => tab.id).join(" | "));
    if (tabs.some((tab) => tab.id === "build")) await pressButton("dialog.obg-help-dialog[open] [data-obg-help-tab='build']", phone);
    check("the building tab shows the cost table", await evaluate(`document.querySelectorAll("dialog.obg-help-dialog[open] .obg-help-body table tbody tr").length >= 4`));
    await shot("phone-help-en");
    await escapeKey();
    check("Escape closes Help", !(await evaluate(`Boolean(document.querySelector('dialog.obg-help-dialog[data-obg-help-game="catan"][open]'))`)));

    await pressButton("#catanExplainBtn", phone);
    check("Explain marks the board", await evaluate(`document.body.classList.contains("obg-explaining") && document.querySelector("#catanBoard .ct-hex").classList.contains("obg-has-explanation")`));
    const hexRect = await rectOf("#catanBoard .ct-hex");
    await press(hexRect.x, hexRect.y, phone);
    await sleep(250);
    check("Explain describes a hex instead of playing", await evaluate(`(() => { const dialog = document.querySelector("dialog.obg-explain-dialog[open]"); if (!dialog) return false; const text = dialog.querySelector(".obg-explain-text").textContent; return text.length > 20 && /produces|Desert|产出|沙漠/.test(text) && !document.body.classList.contains("obg-explaining"); })()`));
    await shot("phone-explain");
    await escapeKey();
    check("Escape closes Explain", !(await evaluate(`Boolean(document.querySelector("dialog.obg-explain-dialog[open]"))`)));

    await pressButton("#catanHintBtn", phone);
    check("Hint opens with ranked advice and reasons", await evaluate(`(() => {
      const dialog = document.querySelector("dialog.obg-hint-dialog[open]");
      if (!dialog) return false;
      const items = dialog.querySelectorAll(".ct-hint-list li");
      return items.length >= 1 && items.length <= 3 && Array.from(items).every((item) => item.querySelector("p")?.textContent.length > 8);
    })()`));
    await pressButton("dialog.obg-hint-dialog[open] [data-obg-help-lang='zh']", phone);
    const hintZh = await evaluate(`document.querySelector("dialog.obg-hint-dialog[open] .obg-help-body").textContent`);
    await pressButton("dialog.obg-hint-dialog[open] [data-obg-help-lang='en']", phone);
    const hintEn = await evaluate(`document.querySelector("dialog.obg-hint-dialog[open] .obg-help-body").textContent`);
    check("Hint is bilingual", hintEn !== hintZh && /[一-鿿]/.test(hintZh) && /\b(road|settlement|city|trade|roll|round|robber|card|resource|turn|confirm|result)\b/i.test(hintEn), hintZh.slice(0, 40) + " -> " + hintEn.slice(0, 60));
    await shot("phone-hint");
    await escapeKey();
    check("Escape closes Hint", !(await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[open]"))`)));

    const passive = await rectOf("#catanBoard .ct-hex");
    await press(passive.x, passive.y, phone);
    await sleep(200);
    const tip = await evaluate(`(() => { const node = document.getElementById("catanTooltip"); return node.classList.contains("hidden") ? null : node.textContent; })()`);
    check("tapping an info element shows a floating tip", Boolean(tip) && tip.length > 10, (tip || "no tip").slice(0, 60));
    await sleep(3400);
    check("the tip disappears after three seconds", await evaluate(`document.getElementById("catanTooltip").classList.contains("hidden")`));

    // Trade panel.
    await pressButton("#catanTurn .ct-secondary", phone);
    check("Trade opens the trade panel", await evaluate(`!document.getElementById("catanTrade").classList.contains("hidden") && document.querySelectorAll('#catanTrade [data-ct-trade="bank-give"]').length === 5`));
    check("Trade with bank stays disabled until both sides are picked", await evaluate(`(() => { const button = Array.from(document.querySelectorAll("#catanTrade button")).find((node) => node.textContent.trim() === "Trade with bank"); return Boolean(button) && button.disabled; })()`));
    const give = await evaluate(`(() => { const v = window.catanDebug.view(); return ["brick", "lumber", "wool", "grain", "ore"].find((res) => (v.your_hand[res] || 0) > 0) || null; })()`);
    if (give) {
      const want = give === "ore" ? "brick" : "ore";
      await pressButton('#catanTrade [data-ct-trade="offer-give"][data-ct-res="' + give + '"]', phone);
      await pressButton('#catanTrade [data-ct-trade="offer-want"][data-ct-res="' + want + '"]', phone);
      check("picked trade chips light up", await evaluate(`document.querySelectorAll("#catanTrade .ct-chip.ct-picked").length >= 2`));
      const empty = await emptySpot();
      await press(empty.x, empty.y, phone);
      await sleep(200);
      check("tapping empty space clears the trade picks", await evaluate(`document.querySelectorAll("#catanTrade .ct-chip.ct-picked").length === 0`));
      await pressButton('#catanTrade [data-ct-trade="offer-give"][data-ct-res="' + give + '"]', phone);
      await pressButton('#catanTrade [data-ct-trade="offer-want"][data-ct-res="' + want + '"]', phone);
      check("the re-picked trade chips light up again", await evaluate(`document.querySelectorAll("#catanTrade .ct-chip.ct-picked").length >= 2`));
      await pressText("Propose trade", phone);
      await waitFor("Boolean(window.catanDebug.view().trade && window.catanDebug.view().trade.offer)", 8000, "trade offer");
      await waitFor(`(() => { const v = window.catanDebug.view(); const offer = v.trade.offer; return Object.keys(v.trade.responses || {}).filter((id) => id !== offer.from).length >= v.players.length - 1; })()`, 15000, "bot answers");
      check("the offer shows every rival's answer", await evaluate(`(() => { const v = window.catanDebug.view(); const offer = v.trade.offer; const answers = v.players.filter((player) => player.player_id !== offer.from).map((player) => v.trade.responses[player.player_id]); return answers.every((answer) => answer === "accept" || answer === "decline") && document.querySelectorAll("#catanTrade .ct-offer-line").length >= v.players.length; })()`));
      await shot("phone-trade-offer");
      await pressText("Withdraw", phone);
      await waitFor("!(window.catanDebug.view().trade && window.catanDebug.view().trade.offer)", 8000, "withdraw");
      check("Withdraw pulls the offer back", await evaluate(`!window.catanDebug.view().trade.offer`));
    }
    await pressButton("#catanTurn .ct-secondary", phone);
    check("other players' hands stay hidden in my view", await evaluate(`(() => { const v = window.catanDebug.view(); return v.players.every((player) => !("hand" in player) && !("dev_cards" in player) && typeof player.hand_count === "number") && v.final_scores === null; })()`));

    // Desktop hover tip.
    await setViewport(desktop);
    const hoverHex = await rectOf("#catanBoard .ct-hex");
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: hoverHex.x, y: hoverHex.y });
    await sleep(200);
    check("hovering an info element shows the tip on desktop", await evaluate(`!document.getElementById("catanTooltip").classList.contains("hidden")`));
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 4, y: 4 });
    await shot("desktop-main");
    check("the activity log records what the bots did", await evaluate(`document.querySelectorAll("#catanLog li").length >= 5`));

    if (FAST) {
      check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
    } else {
      // Play the rest of the game. The in-page autoplayer sends my moves
      // through game:action; the milestones below still use real clicks.
      await setViewport(desktop);
      await evaluate("window.__ctAuto.enabled = true");
      const started = Date.now();
      let reviewChecked = false;
      let snap = await snapshot();
      let lastRevision = snap.revision;
      let loggedRevision = snap.revision;
      let lastChange = Date.now();
      while (Date.now() - started < 20 * 60 * 1000) {
        snap = await snapshot();
        if (snap.gameOver || snap.phase === "final_review") break;
        if (snap.revision !== lastRevision) {
          lastRevision = snap.revision;
          lastChange = Date.now();
          if (snap.revision - loggedRevision >= 25) {
            loggedRevision = snap.revision;
            console.log("  progress · round " + snap.round + " turn " + snap.turn + " phase " + snap.phase + " rev " + snap.revision);
          }
        } else if (Date.now() - lastChange > 45000) {
          throw new Error("the game stopped making progress: " + JSON.stringify({ phase: snap.phase, round: snap.round, turn: snap.turn, legal: snap.legal, revision: snap.revision }));
        }
        if (!buildChecksDone && snap.phase === "main" && snap.active === snap.you
            && ["road", "settlement", "city"].some((kind) => snap.legal.includes("build_" + kind))) {
          await evaluate("window.__ctAuto.enabled = false");
          await sleep(350);
          if (await runBuildChecks(phone)) await evaluate("window.__ctAuto.holdBuild = false");
          await setViewport(desktop);
          await evaluate("window.__ctAuto.enabled = true");
          continue;
        }
        if (!devChecksDone && snap.phase === "main" && snap.active === snap.you && snap.legal.includes("buy_dev_card")) {
          await evaluate("window.__ctAuto.enabled = false");
          await sleep(350);
          if (await runDevChecks(phone)) await evaluate("window.__ctAuto.holdDev = false");
          await setViewport(desktop);
          await evaluate("window.__ctAuto.enabled = true");
          continue;
        }
        if (snap.phase === "round_review" && !reviewChecked) {
          reviewChecked = true;
          await evaluate("window.__ctAuto.enabled = false");
          await sleep(350);
          await waitFor(`window.catanDebug.view().review_ready.length >= window.catanDebug.view().players.length - 1`, 15000, "bot confirmations");
          check("the round pauses on a summary with Next Round", await evaluate(`(() => { const box = document.getElementById("catanReview"); return !box.classList.contains("hidden") && box.querySelectorAll("li").length > 0 && Array.from(box.querySelectorAll("button")).some((node) => node.textContent.trim() === "Next Round") && !Array.from(box.querySelectorAll("button")).some((node) => node.textContent.trim() === "Play Again"); })()`));
          check("the round cannot start until I confirm too", await evaluate(`window.catanDebug.snapshot().phase === "round_review" && window.catanDebug.view().review_ready.length < window.catanDebug.view().players.length`));
          await checkLayout(phone, "round-review");
          await checkLayout(desktop, "round-review");
          await shot("round-review");
          const roundBefore = (await snapshot()).round;
          await pressText("Next Round", desktop);
          await waitFor(`window.catanDebug.snapshot().phase !== "round_review" && window.catanDebug.snapshot().round === ${roundBefore + 1}`, 15000, "next round");
          check("Next Round starts the next round after everyone confirms", await evaluate(`window.catanDebug.snapshot().round === ${roundBefore + 1}`));
          await evaluate("window.__ctAuto.holdReview = false; window.__ctAuto.enabled = true");
          continue;
        }
        await sleep(150);
      }
      await evaluate("window.__ctAuto.enabled = false");
      const autoErrors = await evaluate("window.__ctAuto.errors");
      check("the autoplayer never sent an illegal action", autoErrors.length === 0, autoErrors.slice(0, 3).join(" | "));
      check("the build-mode and development-card checks ran during the game", buildChecksDone && devChecksDone, "build " + buildChecksDone + ", dev " + devChecksDone);
      snap = await snapshot();
      check("the game reaches the final review", snap.phase === "final_review" || snap.gameOver, snap.phase + " round " + snap.round);
      await waitFor("(() => { const v = window.catanDebug.view(); return v.phase === 'final_review' || v.game_over; })()", 20000, "final review");
      await setLanguage("en", desktop);
      check("the final review explains where every point came from", await evaluate(`(() => {
        const v = window.catanDebug.view();
        const cards = document.querySelectorAll("#catanReview .ct-score");
        const parts = Array.from(document.querySelectorAll("#catanReview .ct-score-parts span")).map((node) => node.textContent).join(" | ");
        return cards.length === v.players.length && parts.includes("Settlements") && parts.includes("Cities") && parts.includes("Longest Road") && parts.includes("Largest Army") && Array.from(document.querySelectorAll("#catanReview button")).some((node) => node.textContent.trim() === "Confirm result") && !Array.from(document.querySelectorAll("#catanReview button")).some((node) => node.textContent.trim() === "Play Again");
      })()`));
      check("the winner's score is at least 10 and the sheet reveals hidden points", await evaluate(`(() => { const v = window.catanDebug.view(); const winner = v.winner_ids[0]; return v.final_scores[winner].total >= 10 && v.players.every((player) => typeof player.vp === "number" && typeof player.vp_cards === "number"); })()`));
      await checkLayout(phone, "final-review");
      await checkLayout(desktop, "final-review");
      await shot("final-review");
      await pressText("Confirm result", desktop);
      await waitFor("window.catanDebug.snapshot().gameOver === true", 20000, "game over");
      check("Play Again appears after every player confirms", await evaluate(`Array.from(document.querySelectorAll("#catanReview button")).some((node) => node.textContent.trim() === "Play Again") && window.catanDebug.view().end_ready.length === window.catanDebug.view().players.length`));
      await shot("game-over");
      await pressText("Play Again", desktop);
      await waitFor("window.catanDebug.snapshot().gameOver === false && window.catanDebug.snapshot().phase === 'setup_settlement'", 20000, "new game");
      snap = await snapshot();
      check("Play Again deals a fresh game with the same players", snap.round === 0 && snap.players.length === 4 && snap.players.every((player) => player.vp === 0 && player.cards === 0), JSON.stringify({ round: snap.round, players: snap.players.length }));
      const freshVertex = await evaluate("window.__ctTest.bestVertex(window.catanDebug.view().targets.setup_settlement || [])");
      const freshBefore = (await snapshot()).revision;
      if (freshVertex) {
        await pressButton('#catanBoard [data-ct-vertex="' + freshVertex + '"]', desktop);
        await waitFor(`window.catanDebug.snapshot().revision > ${freshBefore}`, 8000, "fresh settlement");
        check("the mouse places a settlement in the new game", await evaluate(`window.catanDebug.view().board.vertices.some((vertex) => vertex.building && vertex.building.owner === window.catanDebug.view().you)`));
      }
      check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
    }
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
