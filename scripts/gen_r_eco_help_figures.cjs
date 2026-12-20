"use strict";
// Generates the annotated phone screenshots embedded in the R-Eco Help.
// Needs Node 22+, a Chrome binary and a running server:
//
//   ROOM_TEST_URL=http://127.0.0.1:8766 node scripts/gen_r_eco_help_figures.cjs
//
// Writes static/games/r_eco_help_deliver.png, r_eco_help_board.png and
// r_eco_help_end.png. The images carry numbers only, which match the captions
// in the Help, so both languages share them.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(ROOT, "static", "games");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PYTHON_VIEWS = `
import copy, json
from game import r_eco as G

Game = G.REcoGame
NAMES = ["Olive", "Milo", "Willow", "Jade", "Rex"]

def roster(names):
    return [dict(player_id=name, name=name, seat=index, is_bot=(name != "Olive")) for index, name in enumerate(names)]

def strip(action):
    action = dict(action or {})
    action.pop("delay_ms", None)
    return action

base = Game.init_game({"seed": "ui-start"}, roster(NAMES[:4]))
base["current_turn"] = "Olive"
views = {"start": Game.get_public_view(base, "Olive")}

turn = copy.deepcopy(base)
turn["factories"]["cans"]["recycle"] = [2, 3]
turn["factories"]["cans"]["dump"] = [22, 44]
turn["factories"]["glass"]["recycle"] = [23]
turn["factories"]["paper"]["dump"] = [66, 67, 85]
turn["players"]["Olive"]["hand"] = [19, 0, 24, 45, 68]
views["turn"] = Game.get_public_view(turn, "Olive")

crowded = Game.init_game({"seed": "ui-crowded"}, roster(NAMES))
crowded["current_turn"] = "Olive"
crowded["players"]["Olive"]["rewards"] = {"cans": [0, 1, 2, 3, -2, 4, 5], "glass": [0, 1, 2, 3, -2, 4, 5], "plastic": [0, 1], "paper": []}
for material in G.MATERIAL_IDS:
    ids = [card["id"] for card in G.CARDS if card["material"] == material]
    crowded["factories"][material]["recycle"] = ids[:3]
    crowded["factories"][material]["dump"] = ids[3:9]
views["crowded"] = Game.get_public_view(crowded, "Olive")

over = Game.init_game({"seed": "ui-over"}, roster(NAMES[:4]))
guard = 0
while not over["game_over"] and guard < 4000:
    guard += 1
    pid = over["current_turn"]
    Game.apply_action(over, pid, strip(Game.bot_move(over, pid)))
views["over"] = Game.get_public_view(over, "Olive")

print(json.dumps(views))
`;

const views = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", PYTHON_VIEWS], {
  cwd: ROOT,
  encoding: "utf8",
}));

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "r-eco-figures-"));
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

async function setupRoom(page) {
  await page.goto(BASE);
  await page.waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList", 20000);
  await page.eval("void socket.emit('room:create', { name: 'R-Eco Figures', game_type: 'r_eco' })");
  await page.waitFor("typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('r_eco')", 20000);
  await page.eval(`(() => {
    window.sendAction = () => {};
    playerId = ${JSON.stringify(views.start.you)};
    renderRoomState({ room_id: roomId, game_type: "r_eco", status: "in_game", host_id: playerId,
      players: ${JSON.stringify(views.start.players)}, game_config: {} });
    setGamePanelVisibility("r_eco");
    setRoomControlsCollapsed(true);
  })()`);
  await sleep(250);
}

let version = 0;
async function render(page, key) {
  version += 1;
  await page.eval(`(() => {
    renderREcoGameState({ room_id: roomId, game_type: "r_eco", state_version: ${version}, view: ${JSON.stringify(views[key])} });
    window.scrollTo(0, 0);
  })()`);
  await sleep(80);
}

// Adds a left annotation column so the badges never cover the UI they point at.
async function gutter(page, px) {
  await page.eval(`(() => {
    let style = document.getElementById("rEcoFigStyle");
    if (!style) {
      style = document.createElement("style");
      style.id = "rEcoFigStyle";
      document.head.appendChild(style);
    }
    style.textContent = "#rEcoPanel { padding-left: " + ${px} + "px !important; }";
  })()`);
}

// specs: { selector, text, from?, gutter?, dx?, dy? }
async function badges(page, specs) {
  await page.eval(`(() => {
    document.querySelectorAll(".r-eco-probe-badge").forEach((node) => node.remove());
    const specs = ${JSON.stringify(specs)};
    specs.forEach((spec) => {
      const el = document.querySelector(spec.selector);
      if (!el) throw new Error("missing " + spec.selector);
      const r = el.getBoundingClientRect();
      let left;
      let top;
      if (spec.gutter) {
        const from = document.querySelector(spec.from).getBoundingClientRect();
        left = from.left - 30;
        top = r.top + r.height / 2 - 12;
      } else {
        left = r.left + (spec.dx || 0);
        top = r.top + (spec.dy || 0);
      }
      const badge = document.createElement("span");
      badge.className = "r-eco-probe-badge";
      badge.textContent = spec.text;
      badge.style.cssText = "position:absolute;left:" + Math.round(left) + "px;top:" + Math.round(top) + "px;"
        + "z-index:99999;background:#d92d20;color:#fff;border:2px solid #fff;border-radius:50%;width:24px;height:24px;"
        + "display:flex;align-items:center;justify-content:center;font:800 13px/1 -apple-system,BlinkMacSystemFont,sans-serif;"
        + "box-shadow:0 1px 4px rgba(0,0,0,.45);pointer-events:none;";
      document.body.appendChild(badge);
    });
  })()`);
}

async function rectOf(page, selector) {
  return page.eval(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  })()`);
}

const clip = (left, top, right, bottom) => ({
  x: Math.max(0, Math.round(left)),
  y: Math.max(0, Math.round(top)),
  width: Math.round(right - Math.max(0, left)),
  height: Math.round(bottom - Math.max(0, top)),
  scale: 1,
});

(async () => {
  const { child, profile, wsUrl } = await launchChrome();
  let client = null;
  try {
    client = await connect(wsUrl);
    const page = pageApi(client);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    // A tall phone viewport keeps the whole panel inside one capture.
    await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 1800, deviceScaleFactor: 2, mobile: true });
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    await setupRoom(page);

    // 1. Deliver flow: two cards selected, mask with the outcome preview.
    await render(page, "turn");
    await page.eval(`(() => {
      document.querySelector('[data-r-eco-card="19"]').click();
      document.querySelector('[data-r-eco-card="0"]').click();
    })()`);
    await badges(page, [
      { selector: '[data-r-eco-card="19"]', text: "1", dx: -8, dy: -10 },
      { selector: ".r-eco-confirm", text: "2", dx: -6, dy: -8 },
    ]);
    const hand = await rectOf(page, "#rEcoHand");
    await page.screenshot(path.join(OUT, "r_eco_help_deliver.png"), clip(hand.left - 8, hand.top - 8, hand.right + 8, hand.bottom + 8));

    // 2. Board overview: recycle area, dump site and reward stack.
    await gutter(page, 38);
    await render(page, "crowded");
    await gutter(page, 38);
    await badges(page, [
      { selector: ".r-eco-factory .r-eco-recycle", text: "1", from: ".r-eco-factory", gutter: true },
      { selector: ".r-eco-factory .r-eco-dump", text: "2", from: ".r-eco-factory", gutter: true },
      { selector: ".r-eco-factory .r-eco-rewards", text: "3", from: ".r-eco-factory", gutter: true },
    ]);
    const factories = await rectOf(page, "#rEcoFactories");
    await page.screenshot(path.join(OUT, "r_eco_help_board.png"), clip(0, factories.top - 8, factories.right + 8, factories.bottom + 8));

    // 3. End of game: confirm button plus the per-player breakdown.
    await render(page, "over");
    await gutter(page, 38);
    await badges(page, [
      { selector: ".r-eco-end-card", text: "1", from: "#rEcoEnd", gutter: true },
      { selector: ".r-eco-end-actions", text: "2", from: "#rEcoEnd", gutter: true },
    ]);
    const end = await rectOf(page, "#rEcoEnd");
    const firstCard = await rectOf(page, ".r-eco-end-card");
    await page.screenshot(path.join(OUT, "r_eco_help_end.png"), clip(0, end.top - 8, end.right + 8, firstCard.bottom + 14));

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
