// Browser acceptance for the Fake Artist Agent hints and result notes.
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+
// (global WebSocket) and a Chrome binary, but no Playwright.
//
// Usage:
//   python -m uvicorn app:app --host 127.0.0.1 --port 8766
//   "$CHROME" --headless=new --remote-debugging-port=9333 \
//       --user-data-dir=<scratch dir> --no-first-run --disable-gpu about:blank
//   node tests/fake_artist_agent.browser.cjs
//
// Environment: BASE_URL (default http://127.0.0.1:8766/), CDP_URL (default
// http://127.0.0.1:9333), OUT_DIR (default tmp), WIDTHS (default
// "320,390,1024,1440"). Screenshots and a JSON report go to OUT_DIR.

// Real-browser acceptance for the Fake Artist Agent hints and result notes.
// Drives headless Chrome over the DevTools protocol (no Playwright needed).
const fs = require("fs");

const BASE = process.env.BASE_URL || "http://127.0.0.1:8766/";
const CDP = process.env.CDP_URL || "http://127.0.0.1:9333";
const OUT = process.env.OUT_DIR || "tmp";
const WIDTHS = (process.env.WIDTHS || "320,390,1024,1440").split(",").map(Number);
const HEIGHT = 1100;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pageTarget() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const list = await (await fetch(CDP + "/json/list")).json();
      const page = list.find((target) => target.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch (_error) {
      // Chrome is still starting.
    }
    await sleep(250);
  }
  throw new Error("no CDP page target");
}

class Client {
  constructor(url) {
    this.nextId = 0;
    this.pending = new Map();
    this.ws = new WebSocket(url);
    this.ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !this.pending.has(message.id)) return;
      const { resolve, reject } = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    });
  }
  open() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
  }
  send(method, params = {}) {
    const id = ++this.nextId;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

function view(overrides) {
  return Object.assign({
    phase: "draw",
    round: 2,
    total_rounds: 2,
    category: "动物",
    word: "长颈鹿",
    mask_word: "[ X ]",
    your_role: "real",
    your_color: "#3b82f6",
    your_vote: null,
    players: [
      { player_id: "p1", name: "Bot One", seat: 0, color: "#ef4444", score: 1, voted: false, is_fake: false },
      { player_id: "p2", name: "Bot Two", seat: 1, color: "#22c55e", score: 0, voted: false, is_fake: false },
      { player_id: "p3", name: "Human", seat: 2, color: "#3b82f6", score: 1, voted: false, is_fake: false },
      { player_id: "p4", name: "Bot Four", seat: 3, color: "#eab308", score: 1, voted: false, is_fake: false },
      { player_id: "p5", name: "Bot Five", seat: 4, color: "#8b5cf6", score: 1, voted: false, is_fake: false },
    ],
    colors: ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#6366f1", "#8b5cf6", "#ec4899", "#a16207"],
    strokes: [
      { player_id: "p1", color: "#ef4444", points: [[320, 60], [300, 180], [250, 260]] },
      { player_id: "p2", color: "#22c55e", points: [[300, 180], [360, 260], [420, 300]] },
      { player_id: "p4", color: "#eab308", points: [[250, 260], [240, 360], [230, 430]] },
    ],
    votes_submitted: 0,
    vote_round: 1,
    vote_counts: null,
    winner_side: null,
    fake_player_id: null,
    last_guess: null,
    last_guess_correct: null,
    game_over: false,
    current_turn: { player_id: "p2", name: "Bot Two", seat: 1, color: "#22c55e" },
    turn_deadline_ms: null,
    actions: [],
    canvas: { width: 640, height: 480 },
    agent_pending: null,
    agent_notes: null,
  }, overrides);
}

const CASES = [
  {
    name: "draw",
    hintId: "fakeArtistDrawHint",
    expect: "thinking",
    view: view({ agent_pending: { player_id: "p2", name: "Bot Two", role: "artist" } }),
  },
  {
    name: "vote",
    hintId: "fakeArtistVoteHint",
    expect: "thinking",
    view: view({
      phase: "vote",
      current_turn: null,
      votes_submitted: 2,
      actions: ["submit_vote"],
      agent_pending: { player_id: "p4", name: "Bot Four", role: "voter" },
    }),
  },
  {
    name: "guess",
    hintId: "fakeArtistLastGuessHint",
    expect: "thinking",
    view: view({
      phase: "last_guess",
      current_turn: null,
      fake_player_id: "p2",
      agent_pending: { player_id: "p2", name: "Bot Two", role: "guesser" },
    }),
  },
  {
    name: "result",
    hintId: "fakeArtistVoteResult",
    expect: "<small>",
    view: view({
      phase: "result",
      current_turn: null,
      game_over: true,
      winner_side: "real",
      fake_player_id: "p2",
      last_guess: "斑马",
      last_guess_correct: false,
      vote_counts: { p1: 0, p2: 4, p3: 0, p4: 0, p5: 0 },
      // Public vote reasons are one short Chinese line (the server cuts
      // anything longer before it reaches the view).
      agent_notes: {
        p1: "绿线没接上脖子",
        p4: "那一笔不像动物",
        p5: "这根线脱离轮廓",
      },
    }),
  },
];

(async () => {
  const client = new Client(await pageTarget());
  await client.open();
  await client.send("Page.enable");
  await client.send("Runtime.enable");
  await client.send("Page.navigate", { url: BASE });

  const evaluate = async (expression) => {
    const result = await client.send("Runtime.evaluate", {
      expression, awaitPromise: true, returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(JSON.stringify(result.exceptionDetails.exception || result.exceptionDetails));
    }
    return result.result.value;
  };

  for (let i = 0; i < 100; i += 1) {
    const ready = await evaluate(
      "document.readyState === 'complete' && typeof ensureGameAssets === 'function' && typeof setGamePanelVisibility === 'function'"
    );
    if (ready) break;
    await sleep(150);
  }
  const loaded = await evaluate(`(async () => {
    await ensureGameAssets("fake_artist");
    return typeof window.renderFakeArtistGameState;
  })()`);
  if (loaded !== "function") throw new Error("fake_artist.js did not load: " + loaded);

  const report = [];
  for (const item of CASES) {
    for (const width of WIDTHS) {
      await client.send("Emulation.setDeviceMetricsOverride", {
        width, height: HEIGHT, deviceScaleFactor: 1, mobile: width < 600,
      });
      await evaluate(`(() => {
        const panel = document.querySelector(".game-panel");
        panel.classList.remove("hidden");
        // Hide the shared Room Control overlay so the screenshots show the
        // game panel alone.
        const main = document.querySelector("main");
        let overlay = document.getElementById("roomControlsPanel");
        // Stop below the first ancestor that also holds the game area.
        while (overlay && overlay.parentElement && overlay.parentElement !== document.body
               && !overlay.parentElement.contains(main)) {
          overlay = overlay.parentElement;
        }
        if (overlay) overlay.style.display = "none";
        document.querySelectorAll("main > section").forEach((section) => {
          if (section !== panel) section.classList.add("hidden");
        });
        window.renderFakeArtistGameState({ view: ${JSON.stringify(item.view)}, events: [] });
      })()`);
      await sleep(200);
      const metrics = await evaluate(`(() => {
        const el = document.getElementById(${JSON.stringify(item.hintId)});
        const rect = el.getBoundingClientRect();
        const panel = document.getElementById("fakeArtistPanel").getBoundingClientRect();
        const hit = document.elementFromPoint(
          Math.round(rect.left + Math.min(8, rect.width / 2)),
          Math.round(rect.top + rect.height / 2)
        );
        return {
          innerWidth: window.innerWidth,
          pageScrollWidth: document.documentElement.scrollWidth,
          painted: rect.width > 0 && rect.height > 0 && panel.width > 0 && panel.height > 0
            && hit !== null && panel.width >= rect.width,
          text: el.textContent,
          html: el.innerHTML,
          rectRight: Math.round(rect.right),
          rectLeft: Math.round(rect.left),
          overflowsSelf: el.scrollWidth > el.clientWidth + 1,
          noteLengths: Array.from(el.querySelectorAll("small")).map((node) => node.textContent.length),
          panelRight: Math.round(panel.right),
          panelLeft: Math.round(panel.left),
        };
      })()`);
      const checks = {
        text: item.name === "result"
          ? metrics.html.includes(item.expect)
          : metrics.text.includes(item.expect),
        noPageScroll: metrics.pageScrollWidth <= metrics.innerWidth,
        insideViewport: metrics.rectLeft >= 0 && metrics.rectRight <= metrics.innerWidth + 1,
        noSelfOverflow: !metrics.overflowsSelf,
        // Every vote reason stays on one short line.
        shortNotes: item.name !== "result"
          || (metrics.noteLengths.length === 3 && metrics.noteLengths.every((length) => length > 0 && length <= 16)),
        panelInside: metrics.panelLeft >= 0 && metrics.panelRight <= metrics.innerWidth + 1,
        painted: metrics.painted,
      };
      const shot = await client.send("Page.captureScreenshot", { format: "png" });
      const file = `${OUT}/fa_ui_${item.name}_${width}.png`;
      fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
      report.push({ case: item.name, width, ok: Object.values(checks).every(Boolean), checks, text: metrics.text.slice(0, 160), file });
      console.log(`${Object.values(checks).every(Boolean) ? "PASS" : "FAIL"} ${item.name}@${width} :: ${metrics.text.slice(0, 90)}`);
      if (!Object.values(checks).every(Boolean)) console.log("   " + JSON.stringify(checks));
    }
  }
  fs.writeFileSync(`${OUT}/fa_ui_report.json`, JSON.stringify(report, null, 2));
  const failed = report.filter((entry) => !entry.ok);
  console.log(failed.length === 0 ? "ALL_PASS" : `FAILED ${failed.length}`);
  client.ws.close();
  process.exitCode = failed.length === 0 ? 0 : 1;
})().catch((error) => {
  console.log("CHECK_ERROR " + error.message);
  process.exitCode = 2;
});
