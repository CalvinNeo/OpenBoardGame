"use strict";
// Generates the annotated phone screenshots embedded in the Mythical Dice Help.
// Needs Node 22+, a Chrome binary and a running server:
//
//   ROOM_TEST_URL=http://127.0.0.1:8794 node scripts/gen_mythical_dice_help_figures.cjs
//
// Writes static/assets/mythical_dice/help-bidding.png, help-roll.png and
// help-review.png. The images carry numbers only, so both Help languages can
// share them; the legends live in static/games/mythical_dice.js.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(ROOT, "static", "assets", "mythical_dice");
const SEED = process.env.MYTHICAL_DICE_FIGURE_SEED || "help-figure-seed";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PYTHON_VIEWS = [
  "import json",
  "from game import mythical_dice as md",
  "from game.mythical_dice import MythicalDiceGame as G, legal_die_ids",
  "SEED = " + JSON.stringify(SEED),
  "NAMES = ['Ava', 'Noah', 'Mia', 'Leo']",
  "YOU = 'p0'",
  "roster = [dict(player_id=f'p{i}', name=NAMES[i], seat=i, is_bot=i > 0) for i in range(4)]",
  "def act(state, pid, kind, **fields):",
  "    return {'type': kind, 'game_token': state['game_token'],",
  "            'round_number': state['round_number'], 'trick_number': state['trick_number'], **fields}",
  "def apply(state, pid, action):",
  "    _, error = G.apply_action(state, pid, action)",
  "    assert error is None, error",
  "def bot_step(state):",
  "    pid = next(p for p in state['turn_order'] if G.get_legal_actions(state, p))",
  "    move = dict(G.bot_move(state, pid))",
  "    move.pop('delay_ms', None)",
  "    apply(state, pid, move)",
  "def roll_first(state, pid, prefer_kind=None):",
  "    ids = legal_die_ids(state, pid)",
  "    hand = state['players'][pid]['hand']",
  "    chosen = next((d['id'] for d in hand if d['id'] in ids and prefer_kind and d['kind'] == prefer_kind), ids[0])",
  "    apply(state, pid, act(state, pid, 'roll', die_id=chosen))",
  "state = G.init_game({'variant': 'standard', 'seed': SEED}, roster)",
  "guard = 0",
  "while state['round_number'] < 3:",
  "    guard += 1",
  "    assert guard < 4000, 'rounds did not advance'",
  "    bot_step(state)",
  "state['round_start'] = 'p2'",
  "apply(state, 'p1', act(state, 'p1', 'bid', bid=1))",
  "apply(state, 'p2', act(state, 'p2', 'bid', bid=2))",
  "bidding = G.get_public_view(state, YOU)",
  "apply(state, 'p3', act(state, 'p3', 'bid', bid=0))",
  "apply(state, YOU, act(state, YOU, 'bid', bid=1))",
  "assert state['phase'] == 'playing' and state['trick_order'] == ['p2', 'p3', 'p0', 'p1'], state['trick_order']",
  "my_kinds = {d['kind'] for d in state['players'][YOU]['hand']}",
  "shared_kind = next((d['kind'] for d in state['players']['p2']['hand']",
  "                    if d['kind'] in my_kinds and d['kind'] not in md.SPECIAL_KINDS), None)",
  "roll_first(state, 'p2', shared_kind)",
  "roll_first(state, 'p3')",
  "assert state['current_turn'] == YOU",
  "rolling = G.get_public_view(state, YOU)",
  "roll_first(state, YOU)",
  "roll_first(state, 'p1')",
  "assert state['phase'] == 'trick_review', state['phase']",
  "apply(state, 'p1', act(state, 'p1', 'next_trick'))",
  "review = G.get_public_view(state, YOU)",
  "players = [{'player_id': p['player_id'], 'name': p['name'], 'seat': p['seat'], 'is_bot': p['is_bot']}",
  "           for p in review['players']]",
  "print(json.dumps({'bidding': bidding, 'rolling': rolling, 'review': review, 'players': players}))",
].join("\n");

const views = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-W", "ignore", "-c", PYTHON_VIEWS], {
  cwd: ROOT,
  encoding: "utf8",
}));

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mythical-dice-figures-"));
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

function run(page, fn, arg) {
  return page.eval("(" + fn.toString() + ")(" + JSON.stringify(arg === undefined ? null : arg) + ")");
}

const STYLE_FN = (css) => {
  let style = document.getElementById("mdFigStyle");
  if (!style) {
    style = document.createElement("style");
    style.id = "mdFigStyle";
    document.head.appendChild(style);
  }
  style.textContent = css;
  return true;
};

const BADGE_FN = (specs) => {
  document.querySelectorAll(".md-fig-badge").forEach((node) => node.remove());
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
    } else if (spec.place === "bottomRight") {
      left = r.right - size + 8 + (spec.dx || 0);
      top = r.bottom - size + 8 + (spec.dy || 0);
    } else {
      left = r.left + (spec.dx || 0);
      top = r.top + (spec.dy || 0);
    }
    const badge = document.createElement("span");
    badge.className = "md-fig-badge";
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
  await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 2400, deviceScaleFactor: 2, mobile: true });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await page.goto(BASE);
  await page.eval("localStorage.setItem('obgHelpLang', 'en')");
  await page.goto(BASE);
  await page.waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList", 20000);
  await page.eval("void socket.emit('room:create', { name: 'Mythical Dice Figures', game_type: 'mythical_dice' })");
  await page.waitFor("typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('mythical_dice')", 20000);
  await run(page, (payload) => {
    playerId = payload.you;
    renderRoomState({
      room_id: roomId,
      game_type: "mythical_dice",
      status: "in_game",
      host_id: payload.you,
      players: payload.players,
      game_config: { variant: "standard" },
    });
    setGamePanelVisibility("mythical_dice");
    setRoomControlsCollapsed(true);
    if (typeof showMythicalDiceHeaderActions === "function") showMythicalDiceHeaderActions(true);
    return roomId;
  }, { you: views.bidding.you, players: views.players });
  page.roomId = await page.eval("roomId");
  await page.waitFor("typeof renderMythicalDiceGameState === 'function' && !document.getElementById('mythicalDicePanel').classList.contains('hidden')", 10000);
  await sleep(300);
}

let version = 0;
async function render(page, view) {
  version += 1;
  await run(page, (payload) => {
    renderMythicalDiceGameState(payload);
    window.scrollTo(0, 0);
    return true;
  }, { room_id: page.roomId, game_type: "mythical_dice", state_version: version, view });
  await sleep(200);
}

const FIGURE_CSS = "#roomControlsPanel, #mythicalDiceConfigBox, #gameReconnectBtn { display: none !important; }"
  + " #mythicalDicePanel { padding-left: 36px !important; padding-right: 16px !important; }"
  + " #mythicalDiceBids { padding-top: 4px; }"
  + " #mythicalDiceLead { margin-right: 12px; } #mythicalDiceTarget { margin-right: 12px; }"
  + " #mythicalDiceConfirmBid { margin-right: 12px; } #mythicalDiceNext { margin-right: 12px; }";

const BIDDING_BADGES = [
  { selector: "#mythicalDiceHand", text: "1", place: "left" },
  { selector: "#mythicalDiceBids", text: "2", place: "left" },
  { selector: "#mythicalDiceConfirmBid", text: "3", place: "bottomRight" },
  { selector: "#mythicalDiceBidProgress", text: "4", place: "left" },
];
const ROLL_BADGES = [
  { selector: "#mythicalDiceTrickDice", text: "1", place: "left" },
  { selector: "#mythicalDiceLead", text: "2", place: "cornerRight" },
  { selector: "#mythicalDiceTarget", text: "3", place: "cornerRight" },
  { selector: "#mythicalDiceSelection", text: "4", place: "left" },
  { selector: "#mythicalDiceRoll", text: "5", place: "bottomRight" },
];
const REVIEW_BADGES = [
  { selector: "#mythicalDiceTrickResult", text: "1", place: "left" },
  { selector: "#mythicalDiceNext", text: "2", place: "cornerRight" },
  { selector: "#mythicalDiceReview", text: "3", place: "left", dx: 6, middle: true },
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { child, profile, wsUrl } = await launchChrome();
  const manifest = {};
  let client = null;
  try {
    client = await connect(wsUrl);
    const page = pageApi(client);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await setupRoom(page);
    await run(page, STYLE_FN, FIGURE_CSS);

    async function capture(name, view, badges, topSelector, bottomSelector, prepare) {
      await run(page, STYLE_FN, FIGURE_CSS);
      await render(page, view);
      if (prepare) await run(page, prepare);
      await sleep(160);
      await run(page, BADGE_FN, badges);
      const panel = await run(page, RECT_FN, ".game-panel");
      const top = await run(page, RECT_FN, topSelector);
      const bottom = await run(page, RECT_FN, bottomSelector);
      const box = clip(panel.left - 6, top.top - 8, panel.right + 8, bottom.bottom + 10);
      await page.screenshot(path.join(OUT, name), box);
      manifest[name] = { width: box.width, height: box.height };
    }

    await capture("help-bidding.png", views.bidding, BIDDING_BADGES, "#mythicalDiceHandBox", "#mythicalDiceBidBox", () => {
      const button = [...document.querySelectorAll("#mythicalDiceBids button")].find((node) => node.textContent.trim() === "1");
      if (button) button.click();
      return true;
    });

    await capture("help-roll.png", views.rolling, ROLL_BADGES, ".mythical-dice-statusbar", "#mythicalDiceHandHint", () => {
      const die = document.querySelector("#mythicalDiceHand button.mythical-dice-die:not(.is-illegal)");
      if (!die) throw new Error("no legal die to select");
      die.click();
      return true;
    });

    await capture("help-review.png", views.review, REVIEW_BADGES, ".mythical-dice-statusbar", "#mythicalDiceReview");
    const manifestDir = path.join(ROOT, "tmp", "mythical_dice");
    fs.mkdirSync(manifestDir, { recursive: true });
    fs.writeFileSync(path.join(manifestDir, "help-figures.json"), JSON.stringify(manifest, null, 2));
    console.log(JSON.stringify(manifest));
  } finally {
    if (client) client.close();
    child.kill("SIGTERM");
    await sleep(300);
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
