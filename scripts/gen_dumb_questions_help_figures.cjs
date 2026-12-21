"use strict";
// Generates the annotated screenshots embedded in the Dumb Questions Help.
// Needs Node 22+, a Chrome binary and a running server:
//
//   ROOM_TEST_URL=http://127.0.0.1:8841 node scripts/gen_dumb_questions_help_figures.cjs
//
// Writes static/assets/dumb_questions/help_board_mobile.png and
// help_board_desktop.png. The images carry numbers only, which match the
// captions in the Help, so both languages share them.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8841";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(ROOT, "static", "assets", "dumb_questions");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One guessing-phase view from the guesser's seat: a revealed card waiting to
// be placed, two cards already on the board and three empty slots.
const PYTHON_VIEW = `
import json
from game.dumb_questions import DumbQuestionsGame as Game, QUESTION_POOL

members = [
    {"player_id": "alice", "name": "Alice", "seat": 0},
    {"player_id": "bob", "name": "Bob", "seat": 1},
    {"player_id": "carol", "name": "Carol", "seat": 2},
    {"player_id": "daria", "name": "Daria", "seat": 3},
]
state = Game.init_game({}, members)
guesser = state["guesser_id"]

def act(pid, action):
    _, err = Game.apply_action(state, pid, action)
    if err:
        raise RuntimeError(f"{pid} {action}: {err}")

act(guesser, {"type": "select_category", "category": "player"})
answers = [
    "当然是我，我昨晚还梦到飞碟",
    "派 Daria，她砍价连外星人都怕",
    "Bob 吧，他手机壳背面就是外星人",
]
for pid, text in zip([pid for pid in state["turn_order"] if pid != guesser], answers):
    act(pid, {"type": "submit_answer", "answer_text": text})

# Pin the five candidate cards so the figure always shows the same questions.
texts = {f"player_{index}": text for index, text in enumerate(QUESTION_POOL["player"], start=1)}
order = ["player_3", "player_5", "player_1", "player_2", "player_4"]
state["round_cards"] = [{"card_id": cid, "category": "player", "question_text": texts[cid]} for cid in order]
state["shuffled_card_order"] = order
state["target_card_id"] = "player_1"
state["target_question"] = texts["player_1"]

for slot in (4, 2):
    act(guesser, {"type": "reveal_next_card"})
    act(guesser, {"type": "place_card", "slot": slot, "card_id": state["pending_card_id"]})
act(guesser, {"type": "reveal_next_card"})

view = Game.get_public_view(state, guesser)
assert view["phase"] == "guessing" and view["pending_card"], "fixture must show a pending card"
print(json.dumps(view))
`;

const view = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", PYTHON_VIEW], {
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "dumb-questions-figures-"));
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
  await page.eval("void socket.emit('room:create', { name: 'Dumb Questions Figures', game_type: 'dumb_questions' })");
  await page.waitFor("typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('dumb_questions')", 20000);
  await page.eval("void setRoomControlsCollapsed(true)");
  await sleep(250);
}

async function render(page) {
  await page.eval(`(() => {
    socket.emit = () => {};
    currentRoomState = { ...currentRoomState, game_type: "dumb_questions", status: "in_game" };
    renderDumbQuestionsGameState({ room_id: currentRoomState.room_id, game_type: "dumb_questions", view: ${JSON.stringify(view)} });
    if (typeof updateReopenButton === "function") updateReopenButton();
    window.scrollTo(0, 0);
  })()`);
  await sleep(150);
}

// Adds a left annotation column so the badges never cover the UI they point at.
async function gutter(page, px) {
  await page.eval(`(() => {
    let style = document.getElementById("dqFigStyle");
    if (!style) {
      style = document.createElement("style");
      style.id = "dqFigStyle";
      document.head.appendChild(style);
    }
    style.textContent = "#dumbQuestionsPanel { padding-left: " + ${px} + "px !important; }";
  })()`);
  await sleep(80);
}

// specs: { selector, text, align?, corner? } - align "center" places the badge
// beside the middle of the target, corner places it on the target's top-left
// corner (used for blocks that sit in the right-hand column).
async function badges(page, specs) {
  await page.eval(`(() => {
    document.querySelectorAll(".dq-fig-badge").forEach((node) => node.remove());
    const panel = document.getElementById("dumbQuestionsPanel").getBoundingClientRect();
    const specs = ${JSON.stringify(specs)};
    specs.forEach((spec) => {
      const el = document.querySelector(spec.selector);
      if (!el) throw new Error("missing " + spec.selector);
      const r = el.getBoundingClientRect();
      const left = spec.corner ? r.left - 12 : panel.left + 3;
      const top = spec.corner ? r.top - 12 : spec.align === "center" ? r.top + r.height / 2 - 12 : r.top + 3;
      const badge = document.createElement("span");
      badge.className = "dq-fig-badge";
      badge.textContent = spec.text;
      badge.style.cssText = "position:absolute;left:" + Math.round(left) + "px;top:" + Math.round(top) + "px;"
        + "z-index:99999;background:#d92d20;color:#fff;border:2px solid #fff;border-radius:50%;width:24px;height:24px;"
        + "display:flex;align-items:center;justify-content:center;font:800 13px/1 -apple-system,BlinkMacSystemFont,sans-serif;"
        + "box-shadow:0 1px 4px rgba(0,0,0,.45);pointer-events:none;";
      document.body.appendChild(badge);
    });
  })()`);
  await sleep(80);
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
  fs.mkdirSync(OUT, { recursive: true });
  const { child, profile, wsUrl } = await launchChrome();
  let client = null;
  try {
    client = await connect(wsUrl);
    const page = pageApi(client);
    await page.send("Page.enable");
    await page.send("Runtime.enable");

    // 1. Phone: current card, answers, then the score board.
    await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 2400, deviceScaleFactor: 2, mobile: true });
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    await setupRoom(page);
    await render(page);
    await gutter(page, 34);
    await badges(page, [
      { selector: "#dqCurrentCard .dq-current-card", text: "1" },
      { selector: "#dqAnswersPanel", text: "2" },
      { selector: "#dqBoard .dq-slot.is-filled", text: "3" },
      { selector: "#dqBoard .dq-slot.is-placeable", text: "4" },
    ]);
    const mobile = await rectOf(page, "#dumbQuestionsPanel");
    await page.screenshot(path.join(OUT, "help_board_mobile.png"), clip(mobile.left - 4, mobile.top - 4, mobile.right + 4, mobile.bottom + 4));

    // 2. Desktop: card and score board on the left, answers on the right.
    // The two-column board layout starts above 900px.
    await page.send("Emulation.setDeviceMetricsOverride", { width: 960, height: 1600, deviceScaleFactor: 2, mobile: false });
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await sleep(300);
    await render(page);
    await gutter(page, 34);
    await badges(page, [
      { selector: "#dqCurrentCard .dq-current-card", text: "1" },
      { selector: "#dqBoardWrap", text: "2" },
      { selector: "#dqBoard .dq-slot.is-filled", text: "3" },
      { selector: "#dqBoard .dq-slot.is-placeable", text: "4" },
      { selector: "#dqAnswersPanel", text: "5", corner: true },
    ]);
    const desktop = await rectOf(page, "#dumbQuestionsPanel");
    await page.screenshot(path.join(OUT, "help_board_desktop.png"), clip(desktop.left - 4, desktop.top - 4, desktop.right + 4, desktop.bottom + 4));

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
