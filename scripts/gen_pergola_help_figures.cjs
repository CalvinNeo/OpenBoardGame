"use strict";
// Generates the annotated phone screenshots embedded in the Pergola Help.
// Needs Node 22+, a Chrome binary and a running server:
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node scripts/gen_pergola_help_figures.cjs
//
// Writes static/games/pergola_help_turn.png, pergola_help_action.png,
// pergola_help_garden.png and pergola_help_end.png. The images carry numbers
// only, which match the captions in the Help, so both languages share them.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8791";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(ROOT, "static", "games");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PYTHON_VIEWS = `
import copy, json
from game.pergola import PergolaGame as Game

members = [
    {"player_id": "alice", "name": "Alice", "seat": 0},
    {"player_id": "bob", "name": "Bob", "seat": 1},
    {"player_id": "carol", "name": "Carol", "seat": 2},
    {"player_id": "daria", "name": "Daria", "seat": 3},
]

def act(state, pid, action):
    payload = {key: value for key, value in action.items() if key != "delay_ms"}
    payload.setdefault("step", state["step"])
    _, err = Game.apply_action(state, pid, payload)
    if err:
        raise RuntimeError(f"{pid} {payload}: {err}")

def confirm_all(state, kind):
    for pid in state["turn_order"]:
        if pid not in state["review_ready"]:
            act(state, pid, {"type": kind})

def run_until(state, pred, limit=8000):
    for _ in range(limit):
        if pred(state):
            return state
        stage = state["stage"]
        if stage == "round_review":
            confirm_all(state, "next_round")
        elif stage == "final_review":
            confirm_all(state, "confirm_end")
        elif stage == "game_over":
            return state
        else:
            pid = state["current_turn"]
            action = Game.bot_move(state, pid)
            if not action:
                raise RuntimeError(f"no bot move at {stage} step {state['step']}")
            act(state, pid, action)
    raise RuntimeError("simulation limit reached")

def alice_choose(state):
    return (state["stage"] == "playing" and state["current_turn"] == "alice"
            and state["turn"]["phase"] == "choose_tool")

views = {}
state = Game.init_game({"seed": 11}, members)
run_until(state, lambda item: item["round"] >= 9 and alice_choose(item))
base = copy.deepcopy(state)
views["garden"] = Game.get_public_view(state, "alice")

for slot in range(4):
    probe = copy.deepcopy(base)
    if not probe["board"]["slots"][slot]:
        continue
    act(probe, "alice", {"type": "choose_tool", "slot": slot})
    for _ in range(40):
        if probe["stage"] != "playing" or probe["current_turn"] != "alice":
            break
        legal = Game.get_legal_actions(probe, "alice")
        if "place" in legal and "place" not in views:
            candidate = Game.get_public_view(probe, "alice")
            pending = candidate["turn"]["pending"]
            options = (candidate.get("targets", {}).get("place") or {}).get(pending[0], []) if pending else []
            if options and not (len(options) == 1 and not options[0]):
                views["place"] = candidate
        if "flutter_move" in legal and "end_action" in legal and "action" not in views:
            views["action"] = Game.get_public_view(probe, "alice")
        action = Game.bot_move(probe, "alice")
        if not action:
            break
        act(probe, "alice", action)

run_until(state, lambda item: item["stage"] == "final_review")
views["final"] = Game.get_public_view(state, "alice")

two = Game.init_game({"seed": 23}, members[:2])
run_until(two, lambda item: item["stage"] == "final_review")
views["final2"] = Game.get_public_view(two, "alice")
print(json.dumps(views))
`;

const views = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", PYTHON_VIEWS], {
  cwd: ROOT,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
}));

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function launchChrome() {
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await launchChromeOnce();
    } catch (error) {
      lastError = error;
      await sleep(400);
    }
  }
  throw lastError;
}

async function launchChromeOnce() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pergola-figures-"));
  const port = await freePort();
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
  await page.eval("void socket.emit('room:create', { name: 'Pergola Figures', game_type: 'pergola' })");
  await page.waitFor("typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('pergola')", 20000);
  await page.eval("void setRoomControlsCollapsed(true)");
  await sleep(250);
}

async function render(page, key) {
  await page.eval(`(() => {
    socket.emit = () => {};
    currentRoomState = { ...currentRoomState, game_type: "pergola", status: "in_game" };
    renderPergolaGameState({ room_id: currentRoomState.room_id, game_type: "pergola", view: ${JSON.stringify(views[key])} });
    updateReopenButton();
    window.scrollTo(0, 0);
  })()`);
  await sleep(120);
}

// Adds a left annotation column so the badges never cover the UI they point at.
async function gutter(page, px) {
  await page.eval(`(() => {
    let style = document.getElementById("pergolaFigStyle");
    if (!style) {
      style = document.createElement("style");
      style.id = "pergolaFigStyle";
      document.head.appendChild(style);
    }
    style.textContent = "#pergolaPanel { padding-left: " + ${px} + "px !important; }";
  })()`);
  await sleep(60);
}

// specs: { selector, text, from?, gutter?, dx?, dy? }
async function badges(page, specs) {
  await page.eval(`(() => {
    document.querySelectorAll(".pergola-fig-badge").forEach((node) => node.remove());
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
      badge.className = "pergola-fig-badge";
      badge.textContent = spec.text;
      badge.style.cssText = "position:absolute;left:" + Math.round(left) + "px;top:" + Math.round(top) + "px;"
        + "z-index:99999;background:#d92d20;color:#fff;border:2px solid #fff;border-radius:50%;width:24px;height:24px;"
        + "display:flex;align-items:center;justify-content:center;font:800 13px/1 -apple-system,BlinkMacSystemFont,sans-serif;"
        + "box-shadow:0 1px 4px rgba(0,0,0,.45);pointer-events:none;";
      document.body.appendChild(badge);
    });
  })()`);
  await sleep(60);
}

async function rectOf(page, selector) {
  return page.eval(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  })()`);
}

const clip = (left, top, right, bottom) => {
  const x = Math.max(0, Math.round(left));
  const y = Math.max(0, Math.round(top));
  return { x, y, width: Math.round(right - x), height: Math.round(bottom - y), scale: 1 };
};

(async () => {
  const missing = ["place", "action", "garden", "final2"].filter((key) => !views[key]);
  if (missing.length) throw new Error("missing fixture views: " + missing.join(", "));
  const { child, profile, wsUrl } = await launchChrome();
  let client = null;
  try {
    client = await connect(wsUrl);
    const page = pageApi(client);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    // A tall phone viewport keeps each panel inside one capture.
    await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 2400, deviceScaleFactor: 2, mobile: true });
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    await setupRoom(page);
    await gutter(page, 36);

    // 1. Take a tool, then place its two components.
    await render(page, "place");
    await gutter(page, 36);
    await badges(page, [
      { selector: "#pergolaActions .pergola-tool", text: "1", from: "#pergolaActions", gutter: true },
      { selector: "#pergolaActions .pergola-comps", text: "2", from: "#pergolaActions", gutter: true },
      { selector: "#pergolaActions .pergola-card:has(.pergola-comps) .pergola-options", text: "3", from: "#pergolaActions", gutter: true },
    ]);
    const table = await rectOf(page, "#pergolaTable");
    const actions = await rectOf(page, "#pergolaActions");
    await page.screenshot(path.join(OUT, "pergola_help_turn.png"), clip(0, table.top - 8, table.right + 8, actions.bottom + 8));

    // 2. Perform the action, then End Action / End Turn.
    await render(page, "action");
    await gutter(page, 36);
    await badges(page, [
      { selector: "#pergolaActions .pergola-card[data-pergola-explain='flutter']", text: "1", from: "#pergolaActions", gutter: true },
      { selector: "#pergolaPrimary", text: "2", from: "#pergolaTable", gutter: true },
      { selector: "#pergolaActions .pergola-card[data-pergola-explain='lantern']", text: "3", from: "#pergolaActions", gutter: true },
    ]);
    const table2 = await rectOf(page, "#pergolaTable");
    const actions2 = await rectOf(page, "#pergolaActions");
    await page.screenshot(path.join(OUT, "pergola_help_action.png"), clip(0, table2.top - 8, table2.right + 8, actions2.bottom + 8));

    // 3. The garden: four plant zones plus the flying area and cascade.
    await render(page, "garden");
    await gutter(page, 0);
    await badges(page, [
      { selector: ".pergola-zone[data-pergola-explain='hollyhock']", text: "1", dx: -10, dy: -10 },
      { selector: ".pergola-zone[data-pergola-explain='magnolia']", text: "2", dx: -10, dy: -10 },
      { selector: ".pergola-zone[data-pergola-explain='buttercup']", text: "3", dx: -10, dy: -10 },
      { selector: ".pergola-zone[data-pergola-explain='lavender']", text: "4", dx: -10, dy: -10 },
      { selector: ".pergola-widget[data-pergola-explain='flying']", text: "5", dx: -10, dy: -10 },
      { selector: ".pergola-widget[data-pergola-explain='cascade']", text: "6", dx: -10, dy: -10 },
    ]);
    const garden = await rectOf(page, "#pergolaGarden");
    await page.screenshot(path.join(OUT, "pergola_help_garden.png"), clip(0, garden.top - 8, garden.right + 8, garden.bottom + 8));

    // 4. Final scoring: itemized table, per-player detail and Confirm Results.
    await render(page, "final2");
    await gutter(page, 36);
    await gutter(page, 36);
    await badges(page, [
      { selector: "#pergolaReview .pergola-table", text: "1", from: "#pergolaReview", gutter: true },
      { selector: "#pergolaReview .pergola-detail", text: "2", from: "#pergolaReview", gutter: true },
      { selector: "#pergolaReview .pergola-review-actions", text: "3", from: "#pergolaReview", gutter: true },
    ]);
    const review = await rectOf(page, "#pergolaReview");
    await page.screenshot(path.join(OUT, "pergola_help_end.png"), clip(0, review.top - 8, review.right + 8, review.bottom + 8));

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
