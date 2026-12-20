"use strict";
// Generates the annotated screenshots embedded in the Cat's Sunday Help.
// Needs Node 22+, a Chrome binary and a running server:
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node scripts/gen_cat_sunday_help_figures.cjs
//
// Writes static/assets/cat_sunday/help_board_desktop.png, help_board_mobile_top.png,
// help_board_mobile_bottom.png, help_confirm_mobile.png and help_end_mobile.png.
// The images carry numbers only, so both Help languages can share them; the
// legends live in static/games/cat_sunday.js.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(ROOT, "static", "assets", "cat_sunday");
const SEED = Number(process.env.CAT_SUNDAY_FIGURE_SEED || 11);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PYTHON_VIEWS = [
  "import json",
  "from game import cat_sunday as G",
  "Game = G.CatSundayGame",
  "NAMES = ['Olive', 'Milo', 'Willow']",
  "YOU = 'Olive'",
  "def roster():",
  "    return [dict(player_id=n, name=n, seat=i, is_bot=True) for i, n in enumerate(NAMES)]",
  "state = Game.init_game({'seed': " + SEED + "}, roster())",
  "board = None",
  "guard = 0",
  "while guard < 50000:",
  "    guard += 1",
  "    if state['stage'] == 'public' and board is None and 3 <= state['round'] <= 8:",
  "        done = state['public_done'].get(YOU, [None, None])",
  "        if not state['players'][YOU]['pending_treats']:",
  "            view = Game.get_public_view(state, YOU)",
  "            picks = [view['targets'][i] for i in (0, 1) if done[i] is None]",
  "            if any(len(refs) >= 2 and any(ref['zone'] == 'pink' for ref in refs) for refs in picks):",
  "                board = view",
  "    if state['stage'] == 'final_review':",
  "        break",
  "    acted = False",
  "    for pid in state['turn_order']:",
  "        move = Game.bot_move(state, pid)",
  "        if move:",
  "            move = dict(move)",
  "            move.pop('delay_ms', None)",
  "            move['step'] = state['step']",
  "            Game.apply_action(state, pid, move)",
  "            acted = True",
  "            break",
  "    if not acted:",
  "        break",
  "if board is None or state['stage'] != 'final_review':",
  "    raise SystemExit('could not build the figure states')",
  "print(json.dumps({'board': board, 'end': Game.get_public_view(state, YOU)}))",
].join("\n");

const views = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-W", "ignore", "-c", PYTHON_VIEWS], {
  cwd: ROOT,
  encoding: "utf8",
}));

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "cat-sunday-figures-"));
  const port = 9400 + Math.floor(Math.random() * 400);
  const child = spawn(CHROME, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + profile,
    "about:blank",
  ], { stdio: "ignore" });
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
      const target = list.find((item) => item.type === "page");
      if (target) return { child, profile, wsUrl: target.webSocketDebuggerUrl };
    } catch (error) {
      /* the debugger is not up yet */
    }
    await sleep(200);
  }
  child.kill("SIGTERM");
  throw new Error("Chrome did not start");
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let nextId = 1;
    const client = {
      send(method, params) {
        return new Promise((ok, fail) => {
          const id = nextId++;
          pending.set(id, { ok, fail, method });
          ws.send(JSON.stringify({ id, method, params: params || {} }));
        });
      },
      close() {
        ws.close();
      },
    };
    ws.addEventListener("open", () => resolve(client));
    ws.addEventListener("error", () => reject(new Error("DevTools socket failed")));
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.error) entry.fail(new Error(entry.method + ": " + msg.error.message));
      else entry.ok(msg.result);
    });
  });
}

function pageApi(client) {
  const page = {
    send: (method, params) => client.send(method, params),
    async eval(expression) {
      const res = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) {
        const detail = (res.exceptionDetails.exception && res.exceptionDetails.exception.description) || res.exceptionDetails.text;
        throw new Error("eval failed: " + detail);
      }
      return res.result.value;
    },
    async waitFor(expression, timeout) {
      const deadline = Date.now() + (timeout || 20000);
      while (Date.now() < deadline) {
        if (await page.eval(expression)) return true;
        await sleep(120);
      }
      throw new Error("timeout waiting for " + expression);
    },
    async goto(url) {
      await page.send("Page.navigate", { url });
      await page.waitFor("document.readyState === 'complete'", 20000);
    },
    async screenshot(file, clip) {
      const params = { format: "png", captureBeyondViewport: true };
      if (clip) params.clip = Object.assign({ scale: 1 }, clip);
      const { data } = await page.send("Page.captureScreenshot", params);
      fs.writeFileSync(file, Buffer.from(data, "base64"));
    },
  };
  return page;
}

// Runs a plain function inside the page.
function run(page, fn, arg) {
  return page.eval("(" + fn.toString() + ")(" + JSON.stringify(arg === undefined ? null : arg) + ")");
}

const STYLE_FN = (css) => {
  let style = document.getElementById("csFigStyle");
  if (!style) {
    style = document.createElement("style");
    style.id = "csFigStyle";
    document.head.appendChild(style);
  }
  style.textContent = css;
  return true;
};

const BADGE_FN = (specs) => {
  document.querySelectorAll(".cs-fig-badge").forEach((node) => node.remove());
  const size = 22;
  specs.forEach((spec) => {
    const el = document.querySelector(spec.selector);
    if (!el) throw new Error("missing " + spec.selector);
    const r = el.getBoundingClientRect();
    let left;
    let top;
    if (spec.place === "above") {
      left = r.left + (spec.dx || 0);
      top = r.top - size - 5 + (spec.dy || 0);
    } else if (spec.place === "left") {
      left = r.left - size - 5 + (spec.dx || 0);
      top = r.top + (spec.middle ? (r.height - size) / 2 : 0) + (spec.dy || 0);
    } else if (spec.place === "corner") {
      left = r.left - 10 + (spec.dx || 0);
      top = r.top - 10 + (spec.dy || 0);
    } else if (spec.place === "cornerRight") {
      left = r.right - size + 10 + (spec.dx || 0);
      top = r.top - 10 + (spec.dy || 0);
    } else {
      left = r.left + (spec.dx || 0);
      top = r.top + (spec.dy || 0);
    }
    const badge = document.createElement("span");
    badge.className = "cs-fig-badge";
    badge.textContent = String(spec.text);
    badge.style.cssText = "position:absolute;z-index:99999;background:#d92d20;color:#fff;border:2px solid #fff;border-radius:50%;"
      + "width:" + size + "px;height:" + size + "px;display:flex;align-items:center;justify-content:center;"
      + "font:800 12px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.45);"
      + "pointer-events:none;left:" + Math.round(left) + "px;top:" + Math.round(top) + "px;";
    document.body.appendChild(badge);
  });
  return true;
};

const RECT_FN = (selector) => {
  const el = document.querySelector(selector);
  if (!el) throw new Error("missing " + selector);
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
};

const clip = (left, top, right, bottom) => ({
  x: Math.max(0, Math.round(left)),
  y: Math.max(0, Math.round(top)),
  width: Math.round(right - Math.max(0, left)),
  height: Math.round(bottom - Math.max(0, top)),
  scale: 1,
});

async function setupRoom(page) {
  await page.goto(BASE);
  await page.waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList", 20000);
  await page.eval("void socket.emit('room:create', { name: 'Cat Sunday Figures', game_type: 'cat_sunday' })");
  await page.waitFor("typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('cat_sunday')", 20000);
  const players = views.board.players.map((player) => ({ player_id: player.player_id, name: player.name, seat: player.seat, is_bot: player.is_bot }));
  await run(page, (payload) => {
    playerId = payload.you;
    renderRoomState({
      room_id: roomId,
      game_type: "cat_sunday",
      status: "in_game",
      host_id: payload.you,
      players: payload.players,
      game_config: {},
    });
    setGamePanelVisibility("cat_sunday");
    setRoomControlsCollapsed(true);
    if (typeof showCatSundayHeaderActions === "function") showCatSundayHeaderActions(true);
    return roomId;
  }, { you: views.board.you, players });
  page.roomId = await page.eval("roomId");
  await page.waitFor("typeof renderCatSundayGameState === 'function' && !document.getElementById('catSundayPanel').classList.contains('hidden')", 10000);
  await sleep(300);
}

let version = 0;
async function render(page, view) {
  version += 1;
  await run(page, (payload) => {
    renderCatSundayGameState(payload);
    window.scrollTo(0, 0);
    return true;
  }, { room_id: page.roomId, game_type: "cat_sunday", state_version: version, view });
  await sleep(160);
}

const BOARD_BADGES = [
  { selector: "#catSundayRound", text: "1", place: "left" },
  { selector: '#catSundayTray .cs-tray-group[data-cs-explain="dice_public"]', text: "2", place: "above" },
  { selector: '#catSundayTray .cs-tray-group[data-cs-explain="dice_naughty"]', text: "3", place: "above" },
  { selector: "#catSundaySheet .cs-sheet-head", text: "4", place: "left" },
  { selector: "#catSundaySide .cs-side-head", text: "5", place: "above" },
  { selector: "#catSundayHelpBtn", text: "6", place: "cornerRight" },
];
const BOARD_BADGES_TOP = BOARD_BADGES.filter((spec) => spec.text !== "5");
const BOARD_BADGES_BOTTOM = BOARD_BADGES.filter((spec) => spec.text === "5");
const HIDE_DOCK = "#roomControlsPanel { display: none !important; }";
const BOARD_CSS = HIDE_DOCK + " #catSundayPanel { padding-left: 46px !important; } #catSundayTray { padding-top: 30px !important; } #catSundaySide { padding-top: 30px !important; }";
const PHONE_CSS = HIDE_DOCK + " #catSundayPanel { padding-left: 34px !important; } #catSundayTray { padding-top: 30px !important; } #catSundaySide { padding-top: 30px !important; }";

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { child, profile, wsUrl } = await launchChrome();
  let client = null;
  try {
    client = await connect(wsUrl);
    const page = pageApi(client);
    await page.send("Page.enable");
    await page.send("Runtime.enable");

    // 1. Desktop board overview.
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await setupRoom(page);
    await run(page, STYLE_FN, BOARD_CSS);
    await render(page, views.board);
    await run(page, BADGE_FN, BOARD_BADGES);
    const desktopPanel = await run(page, RECT_FN, ".game-panel");
    await page.screenshot(path.join(OUT, "help_board_desktop.png"), clip(desktopPanel.left - 6, desktopPanel.top - 6, desktopPanel.right + 6, desktopPanel.bottom + 6));

    // 2. Phone board overview, split into the top and the bottom of the screen.
    await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 2600, deviceScaleFactor: 2, mobile: true });
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    await run(page, STYLE_FN, PHONE_CSS);
    await render(page, views.board);
    await run(page, BADGE_FN, BOARD_BADGES_TOP);
    const phonePanel = await run(page, RECT_FN, ".game-panel");
    const green = await run(page, RECT_FN, "#catSundaySheet .cs-zone.is-green");
    await page.screenshot(path.join(OUT, "help_board_mobile_top.png"), clip(phonePanel.left - 4, phonePanel.top - 4, phonePanel.right + 4, green.bottom + 8));
    await run(page, BADGE_FN, BOARD_BADGES_BOTTOM);
    const yellow = await run(page, RECT_FN, "#catSundaySheet .cs-zone.is-yellow");
    const side = await run(page, RECT_FN, "#catSundaySide");
    await page.screenshot(path.join(OUT, "help_board_mobile_bottom.png"), clip(phonePanel.left - 4, yellow.top - 12, phonePanel.right + 4, side.bottom + 10));

    // 3. Writing a die: the in-place confirm mask on a legal cell.
    await run(page, STYLE_FN, PHONE_CSS);
    await render(page, views.board);
    const picked = await run(page, () => {
      const cells = Array.from(document.querySelectorAll("#catSundaySheet button.cs-cell.is-target"));
      const el = cells.find((node) => node.dataset.csCell.indexOf("pink:") === 0) || cells[0];
      if (!el) return null;
      const key = el.dataset.csCell;
      const rowTop = el.getBoundingClientRect().top;
      el.click();
      const fresh = Array.from(document.querySelectorAll("#catSundaySheet button.cs-cell.is-target"));
      const other = fresh.find((node) => node.dataset.csCell !== key && Math.abs(node.getBoundingClientRect().top - rowTop) > 40)
        || fresh.find((node) => node.dataset.csCell !== key);
      if (other) other.setAttribute("data-cs-fig", "legal");
      const selectedCell = document.querySelector('#catSundaySheet [data-cs-cell="' + key + '"]');
      const zone = selectedCell ? selectedCell.closest(".cs-zone") : null;
      return { key, hasOther: !!other, zone: zone ? zone.className : "" };
    });
    if (!picked) throw new Error("no legal cell to select");
    await sleep(120);
    const confirmBadges = [
      { selector: "#catSundayConfirm [data-cs-commit]", text: "2", place: "corner" },
      { selector: "#catSundayConfirm [data-cs-cancel]", text: "3", place: "corner" },
    ];
    if (picked.hasOther) confirmBadges.unshift({ selector: '#catSundaySheet [data-cs-fig="legal"]', text: "1", place: "corner" });
    await run(page, BADGE_FN, confirmBadges);
    const confirmPanel = await run(page, RECT_FN, ".game-panel");
    const top = await run(page, RECT_FN, "#catSundayTable .cs-top");
    const zoneSelector = picked.zone.indexOf("is-green") >= 0 ? "#catSundaySheet .cs-zone.is-green"
      : picked.zone.indexOf("is-yellow") >= 0 ? "#catSundaySheet .cs-zone.is-yellow"
        : picked.zone.indexOf("is-blue") >= 0 ? "#catSundaySheet .cs-zone.is-blue" : "#catSundaySheet .cs-zone.is-pink";
    const zoneBox = await run(page, RECT_FN, zoneSelector);
    await page.screenshot(path.join(OUT, "help_confirm_mobile.png"), clip(confirmPanel.left - 4, top.top - 8, confirmPanel.right + 4, zoneBox.bottom + 10));

    // 4. Final scoring panel.
    await run(page, STYLE_FN, HIDE_DOCK);
    await render(page, views.end);
    await run(page, BADGE_FN, [
      { selector: "#catSundayReview .cs-final-card summary", text: "1", place: "left", middle: true },
      { selector: "#catSundayReview .cs-final-table", text: "2", place: "left", dy: 8 },
      { selector: "#catSundayReview [data-cs-action]", text: "3", place: "left", middle: true },
    ]);
    const endPanel = await run(page, RECT_FN, ".game-panel");
    const review = await run(page, RECT_FN, "#catSundayReview .cs-review");
    await page.screenshot(path.join(OUT, "help_end_mobile.png"), clip(endPanel.left - 22, review.top - 10, endPanel.right + 4, review.bottom + 10));

    console.log("figures written to " + OUT);
  } finally {
    try { client && client.close(); } catch (error) { /* ignore */ }
    child.kill("SIGTERM");
    await sleep(400);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (error) { /* Chrome may still be writing */ }
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});