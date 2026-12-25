"use strict";
// Browser acceptance for the D&D Starter Set Agent DM (dm_mode = "agent").
// Drives two headless Chrome players over CDP (no Playwright needed) against a
// running server and a local mock OpenAI-compatible endpoint. Checks the room
// settings card, a two-adventurer start with no human DM, the Agent's
// narration and rulings, hidden information, the four reference widths, the
// combat layout, and the blocked + Retry path.
//
// DND_WIDTHS=390,1024 limits the reference widths and DND_FLOWS=main,phandelver,
// plans,combat,review,features,ruling,auto,fallback,blocked,unconfigured limits the flows, which keeps a local rerun short.
//
// Usage:
//   python -m uvicorn app:app --host 127.0.0.1 --port 8766
//   ROOM_TEST_URL=http://127.0.0.1:8766 node tests/dnd_starter_set_agent.browser.cjs
//
// Needs Google Chrome (override with CHROME_PATH) and Node 22+ (global WebSocket
// and fetch). Screenshots land in tmp/dnd_starter_set_agent/shots and the ids of
// the rooms it creates in tmp/dnd_starter_set_agent/rooms.txt.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8766";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TMP = path.join(__dirname, "..", "tmp", "dnd_starter_set_agent");
const OUT = path.join(TMP, "shots");
const ONLY = (process.env.DND_WIDTHS || "").split(",").map((s) => s.trim()).filter(Boolean);
const FLOWS = (process.env.DND_FLOWS || "").split(",").map((s) => s.trim()).filter(Boolean);
const wants = (name) => !FLOWS.length || FLOWS.includes(name);
const VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1024", width: 1024, height: 768, mobile: false },
  { name: "1440", width: 1440, height: 900, mobile: false },
].filter((vp) => !ONLY.length || ONLY.includes(vp.name));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const rooms = new Set();

const startedAt = Date.now();
function stamp() {
  return ((Date.now() - startedAt) / 1000).toFixed(1) + "s";
}
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok) });
  console.log((ok ? "PASS " : "FAIL ") + "[" + stamp() + "] " + name + (detail ? " · " + detail : ""));
}

function startMockAgent() {
  return new Promise((resolve) => {
    const state = { failAll: false, delayMs: 250, startEncounter: false, calls: [] };
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        let userText = "";
        try {
          const payload = JSON.parse(body || "{}");
          userText = (payload.messages || []).map((message) => (
            typeof message.content === "string" ? message.content : JSON.stringify(message.content)
          )).join("\n");
        } catch (error) { /* ignore */ }
        let round = {};
        let gameState = {};
        const roundIndex = userText.indexOf("Round: ");
        if (roundIndex >= 0) {
          const end = userText.indexOf("\n", roundIndex);
          try { round = JSON.parse(userText.slice(roundIndex + 7, end > 0 ? end : undefined)); } catch (error) { /* ignore */ }
        }
        const stateIndex = userText.indexOf("State:\n");
        if (stateIndex >= 0) {
          try { gameState = JSON.parse(userText.slice(stateIndex + 7)); } catch (error) { /* ignore */ }
        }
        const scope = round.scope || "ruling";
        state.calls.push({ scope, phase: gameState.phase, scene: gameState.scene && gameState.scene.id, applied: gameState.applied_intent || null });
        setTimeout(() => {
          if (state.failAll) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: { message: "mock failure" } }));
            return;
          }
          const n = state.calls.length;
          let narration = `旁白 ${n}：**晨钟**越过城墙，商队在广场上来往。`;
          let actions = [];
          let items = [];
          let options = [];
          if (scope === "monster_turn") {
            narration = `旁白 ${n}：怪物低吼着退开。`;
            actions = [{ type: "end_turn" }];
            const living = (gameState.party || []).filter((hero) => !hero.dead);
            const victim = living[0];
            if (state.downAll && living.length) {
              // DM rulings that down the whole party, so the review fallback
              // can be checked.
              narration = `旁白 ${n}：全队被击倒。`;
              actions = living.map((hero) => ({ type: "adjust_hp", target: hero.id, delta: -100, reason: "测试：致命一击" })).concat(actions);
            } else if (state.downHero && !state.downed && victim) {
              // One DM ruling that kills a hero, so the review barrier can be
              // checked for a seat with nothing left to do.
              state.downed = true;
              narration = `旁白 ${n}：${victim.name} 被击倒。`;
              actions.unshift({ type: "adjust_hp", target: victim.id, delta: -100, reason: "测试：致命一击" });
            }
          } else if (state.startEncounter && gameState.phase === "exploration" && gameState.scene && gameState.scene.can_start_encounter) {
            narration = `旁白 ${n}：敌人从暗处冲出，战斗开始！`;
            actions = [{ type: "encounter" }];
          } else if (gameState.scene && gameState.scene.id !== "keep" && gameState.party && gameState.party[0]) {
            narration = `旁白 ${n}：你们抵达${gameState.scene.name}，${gameState.party[0].name}被树枝刮伤。`;
            actions = [{ type: "adjust_hp", target: gameState.party[0].id, delta: -1, reason: "赶路时被树枝刮伤" }];
          }
          const lastMessage = (gameState.party_messages || []).slice(-1)[0] || "";
          if (scope === "ruling" && gameState.phase === "exploration" && /酒馆打听消息/.test(lastMessage) && !(gameState.items || []).length) {
            // The DM hands over a plot item, the way the rules ask it to when
            // the narration says something was given to the party.
            narration = `旁白 ${n}：望风者塞给你们一张地窖简图。`;
            items = [{ name: "地窖简图", text: "第三排空酒桶后有一扇包铁暗门，通向地窖；暗门需要一把铜钥匙。" }];
          }
          if (gameState.applied_intent && gameState.applied_intent.type === "travel") {
            // The engine already moved the party, so a duplicate travel must be dropped.
            actions = actions.concat([{ type: "travel", scene: "trail" }]);
          }
          if (scope === "ruling" && gameState.phase === "exploration") {
            // The DM offers next steps, which become chips in the message box.
            options = ["悄悄观察草丛", "与埋伏者交涉", "检查货车上的货物"];
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({
            choices: [{ message: { role: "assistant", content: JSON.stringify({ narration, note: "", options, actions, items }) } }],
          }));
        }, state.delayMs);
      });
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port, state }));
  });
}

const launched = new Set();

async function launchChrome() {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await launchChromeOnce();
    } catch (error) {
      lastError = error;
      await sleep(600 * attempt);
    }
  }
  throw lastError;
}

async function launchChromeOnce() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "dnd-agent-chrome-"));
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
  launched.add(child);
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
      const page = list.find((target) => target.type === "page");
      if (page) return { child, wsUrl: page.webSocketDebuggerUrl, profile };
    } catch (error) { /* not up yet */ }
    await sleep(200);
  }
  child.kill();
  launched.delete(child);
  throw new Error("Chrome did not start");
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const listeners = [];
    const client = {
      // A CDP call that never answers must fail instead of hanging the run.
      send(method, params) {
        return new Promise((ok, fail) => {
          const id = pending.size + 1 + Math.floor(Math.random() * 100000);
          const timer = setTimeout(() => {
            if (!pending.has(id)) return;
            pending.delete(id);
            fail(new Error(method + ": no answer from the page after 30s"));
          }, 30000);
          pending.set(id, { ok: (value) => { clearTimeout(timer); ok(value); }, fail: (error) => { clearTimeout(timer); fail(error); }, method });
          ws.send(JSON.stringify({ id, method, params: params || {} }));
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

async function openPlayer(index, viewport, agentConfig) {
  const chrome = await launchChrome();
  const cdp = await connect(chrome.wsUrl);
  const errors = [];
  cdp.on((message) => {
    if (message.method === "Runtime.exceptionThrown") {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
    if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
      const text = message.params.entry.text + " " + (message.params.entry.url || "");
      // favicon and the shared stylesheet's third-party font import are not
      // app errors, and a blocked Google Fonts host would flake every run.
      if (!/favicon|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(text)) errors.push(text);
    }
  });
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: viewport.width, height: viewport.height, deviceScaleFactor: viewport.mobile ? 2 : 1, mobile: viewport.mobile,
  });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: viewport.mobile, maxTouchPoints: viewport.mobile ? 5 : 1 });
  if (agentConfig) {
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: "try { localStorage.setItem('openboardgame:agent_config', " + JSON.stringify(JSON.stringify(agentConfig)) + "); } catch (error) {}",
    });
  }
  const evaluate = async (expression) => {
    let result;
    try {
      result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    } catch (error) {
      throw new Error((error && error.message ? error.message : String(error)) + " | expr: " + String(expression).slice(0, 160));
    }
    if (result.exceptionDetails) {
      throw new Error("page error: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    }
    return result.result.value;
  };
  const waitFor = async (expression, label, timeout) => {
    const deadline = Date.now() + (timeout || 20000);
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await sleep(120);
    }
    throw new Error("timeout waiting for " + label);
  };
  const shot = async (name) => {
    const image = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(image.data, "base64"));
  };
  // Full-page capture, so panels below the fold can be reviewed as well.
  const shotFull = async (name) => {
    const size = JSON.parse(await evaluate("JSON.stringify({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })"));
    const image = await cdp.send("Page.captureScreenshot", {
      format: "png", captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: size.width, height: Math.min(size.height, 4000), scale: 1 },
    });
    fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(image.data, "base64"));
  };
  await cdp.send("Page.navigate", { url: BASE });
  await waitFor("typeof socket !== 'undefined' && socket.connected && typeof cachedGameList !== 'undefined' && cachedGameList.length > 0", "socket", 60000);
  return { index, chrome, cdp, evaluate, waitFor, shot, shotFull, errors };
}

async function closePlayer(player) {
  try { player.cdp.close(); } catch (error) { /* ignore */ }
  player.chrome.child.kill();
  launched.delete(player.chrome.child);
  await sleep(150);
  try { fs.rmSync(player.chrome.profile, { recursive: true, force: true }); } catch (error) { /* ignore */ }
}

const HEADER_PROBE = `(() => {
  const panel = document.querySelector('.game-panel');
  const row = panel.querySelector(':scope > .panel-header');
  const title = panel.querySelector('.game-panel-title h2');
  const reconnect = document.getElementById('gameReconnectBtn');
  const help = document.getElementById('dndStarterSetHelpBtn');
  const explain = document.getElementById('dndStarterSetExplainBtn');
  const visible = (el) => Boolean(el && el.getClientRects().length);
  const rect = (el) => {
    if (!visible(el)) return { top: -1, bottom: -1, left: -1, right: -1, width: 0, height: 0 };
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) };
  };
  const rr = row.getBoundingClientRect();
  return JSON.stringify({
    theme: panel.dataset.gameTheme || '',
    title: title ? title.textContent : '',
    titleRect: rect(title),
    reconnect: visible(reconnect), reconnectRect: rect(reconnect),
    help: visible(help), helpRect: rect(help),
    explain: visible(explain), explainRect: rect(explain),
    rowTop: Math.round(rr.top), rowBottom: Math.round(rr.bottom), rowHeight: Math.round(rr.height),
  });
})()`;

const FRAME_PROBE = `(() => {
  const surface = document.getElementById('dndSurface');
  const cs = getComputedStyle(surface);
  const box = surface.querySelector('.dnd-box');
  const bs = box ? getComputedStyle(box) : null;
  const body = surface.querySelector('.dnd-content');
  return JSON.stringify({
    border: cs.borderTopWidth, radius: cs.borderTopLeftRadius, bg: cs.backgroundColor,
    boxBorder: bs ? bs.borderTopWidth : '0px', boxRadius: bs ? bs.borderTopLeftRadius : '0px',
    padLeft: body ? getComputedStyle(body).paddingLeft : '0px',
  });
})()`;

const STATUS_PROBE = `(() => {
  const surface = document.getElementById('dndSurface');
  const bar = surface.querySelector(':scope > .dnd-status');
  const sub = bar ? bar.querySelector('.dnd-status-sub') : null;
  const scene = surface.querySelector('.dnd-scene-title');
  const rect = (el) => {
    if (!el || !el.getClientRects().length) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) };
  };
  return JSON.stringify({
    bar: rect(bar),
    sub: rect(sub),
    subText: sub ? sub.textContent : '',
    badge: rect(bar ? bar.querySelector('.dnd-badge') : null),
    tools: bar ? Array.from(bar.querySelectorAll('[data-dnd-panel]')).map((b) => b.dataset.dndPanel) : [],
    toolTextVisible: bar ? Array.from(bar.querySelectorAll('.dnd-tool-text')).filter((n) => n.getClientRects().length > 0).length : 0,
    toolsRect: rect(bar ? bar.querySelector('.dnd-status-tools') : null),
    eyebrows: surface.querySelectorAll('.dnd-eyebrow').length,
    scene: scene ? scene.textContent : '',
    sceneRect: rect(scene),
    sceneSize: scene ? parseFloat(getComputedStyle(scene).fontSize) : 0,
    surface: rect(surface),
  });
})()`;

// The status line must stay one short row: phase, whose move, and the tool
// row (gold, quest, inventory, hero, log).
function checkStatus(vp, label, status, mobile) {
  check(vp + " " + label + " keeps a one-line status with the tool row",
    status.eyebrows === 0 && status.bar.height > 0 && status.bar.height <= 40 && status.sub.height <= 24
    && status.bar.left >= status.surface.left - 1 && status.bar.right <= status.surface.right + 1
    && status.subText.length > 0 && status.sceneSize >= 16
    && status.tools.join(",") === "quest,items,hero,log" && status.badge.width > 0
    && status.toolsRect.right <= status.bar.right + 1 && status.toolsRect.left >= status.bar.left - 1
    && (mobile ? status.toolTextVisible === 0 : status.toolTextVisible === 4),
    JSON.stringify(status));
}

// The hand-drawn plan must be the same board in both phases: exploration
// shows rooms, props and the party, combat adds monsters and movement.
const PLAN_PROBE = `(() => {
  const view = lastGameStatePayload && lastGameStatePayload.view;
  const surface = document.getElementById('dndSurface');
  const rect = (el) => {
    if (!el || !el.getClientRects().length) return { top: -1, bottom: -1, left: -1, right: -1, width: 0, height: 0 };
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) };
  };
  const grid = surface.querySelector('.dnd-grid');
  const cells = grid ? Array.from(grid.querySelectorAll('.dnd-cell')) : [];
  const columns = grid ? getComputedStyle(grid).gridTemplateColumns.trim().split(/\\s+/).length : 0;
  const box = (el) => {
    if (!el || !el.getClientRects().length) return { width: 0, height: 0 };
    const r = el.getBoundingClientRect();
    return { width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 };
  };
  const sample = cells.find((c) => !c.classList.contains('is-wall')) || cells[0];
  const tagNode = surface.querySelector('.dnd-room-tag');
  const tagNodes = Array.from(surface.querySelectorAll('.dnd-room-tag'));
  const tagClipped = tagNodes.filter((n) => {
    const a = n.getBoundingClientRect(), b = n.parentElement.getBoundingClientRect();
    return a.width > b.width + 0.5 || a.height > b.height + 0.5;
  }).length;
  const tagWrapped = tagNodes.filter((n) => n.getBoundingClientRect().height > parseFloat(getComputedStyle(n).fontSize) * 1.8).length;
  const at = (list) => list.map((u) => u.pos.join(',')).sort().join(' ');
  const shown = (cls) => cells.filter((c) => c.classList.contains(cls)).map((c) => c.dataset.dndAt || '').sort().join(' ');
  const chips = Array.from(surface.querySelectorAll('.dnd-room-chip'));
  return JSON.stringify({
    phase: view && view.phase,
    planned: Boolean(view && view.map && view.map.planned),
    artUrl: view && view.map ? (view.map.art || "") : "",
    artAttr: grid ? grid.getAttribute("data-dnd-art") : null,
    artBackground: grid ? getComputedStyle(grid).backgroundImage : "",
    size: view && view.map ? view.map.width + 'x' + view.map.height : '',
    cells: cells.length,
    columns,
    walls: cells.filter((c) => c.classList.contains('is-wall')).length,
    doors: cells.filter((c) => c.classList.contains('is-door')).length,
    rough: cells.filter((c) => c.classList.contains('is-rough')).length,
    blocks: cells.filter((c) => c.classList.contains('is-block')).length,
    props: grid ? grid.querySelectorAll('.dnd-prop').length : 0,
    propsInView: view && view.map && view.map.props ? view.map.props.length : 0,
    propTips: view && view.map && view.map.props ? view.map.props.filter((p) => {
      const cell = surface.querySelector('.dnd-cell[data-dnd-at="' + p.x + ',' + p.y + '"]');
      return Boolean(cell) && (cell.dataset.dndTip || "").includes(p.label);
    }).length : 0,
    reachable: cells.filter((c) => c.classList.contains('is-reachable')).length,
    tags: Array.from(surface.querySelectorAll('.dnd-room-tag')).map((n) => n.textContent.trim()),
    chips: chips.map((n) => n.textContent.trim()),
    chipsVisible: chips.filter((n) => n.getClientRects().length > 0).length,
    buttons: grid ? grid.querySelectorAll('button').length : -1,
    heroCells: cells.filter((c) => c.classList.contains('is-hero')).length,
    heroShown: shown('is-hero'),
    heroExpected: view ? at(view.heroes || []) : '',
    monsterCells: cells.filter((c) => c.classList.contains('is-monster')).length,
    monsterShown: shown('is-monster'),
    monsterExpected: view ? at(view.monsters || []) : '',
    grid: rect(grid),
    overflow: Math.round(document.documentElement.scrollWidth - window.innerWidth),
    spawnsLeaked: Boolean(view && view.map && ('monster_spawns' in view.map || 'hero_spawns' in view.map)),
    cell: box(sample),
    cellFont: sample ? parseFloat(getComputedStyle(sample).fontSize) : 0,
    tagFont: tagNode ? parseFloat(getComputedStyle(tagNode).fontSize) : 0,
    gap: grid ? getComputedStyle(grid).columnGap : '',
    tagClipped, tagWrapped,
  });
})()`;

// Combat must keep the map and the action buttons on the first screen: the grid
// fits the viewport, the buttons sit beside it or right under it, and the
// message box stays folded.
const COMBAT_PROBE = `(() => {
  const surface = document.getElementById('dndSurface');
  const rect = (el) => {
    if (!el || !el.getClientRects().length) return { top: -1, bottom: -1, left: -1, right: -1, width: 0, height: 0 };
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) };
  };
  const map = surface.querySelector('.dnd-map-box');
  const grid = surface.querySelector('.dnd-grid');
  const columns = surface.querySelector('.dnd-columns');
  const aside = columns ? columns.querySelector(':scope > aside') : null;
  const rows = aside ? Array.from(aside.querySelectorAll('.dnd-actions')) : [];
  const firstRow = rows.find((row) => row.querySelector('button'));
  const say = aside ? aside.querySelector('details[data-dnd-detail="combatsay"]') : null;
  const spells = aside ? aside.querySelector('details[data-dnd-detail="spells"]') : null;
  const init = surface.querySelector('.dnd-initiative');
  const initName = init ? init.querySelector('em') : null;
  const endTurn = aside ? Array.from(aside.querySelectorAll('button')).find((b) => /结束回合/.test(b.textContent)) : null;
  return JSON.stringify({
    innerHeight, docHeight: document.documentElement.scrollHeight, scrollY: Math.round(window.scrollY),
    map: rect(map), grid: rect(grid), aside: rect(aside), firstRow: rect(firstRow), endTurn: rect(endTurn),
    labels: firstRow ? Array.from(firstRow.querySelectorAll('button')).map((b) => b.textContent.trim()) : [],
    sideBySide: Boolean(map && aside) && rect(aside).left >= rect(map).right - 1,
    recentInAside: aside ? aside.querySelectorAll('details[data-dnd-detail="recent"]').length : 0,
    recentInMain: surface.querySelectorAll('.dnd-columns > main details[data-dnd-detail="recent"]').length,
    sayOpen: say ? say.open : null,
    spellsOpen: spells ? spells.open : null,
    spellCount: spells ? spells.querySelectorAll('button').length : 0,
    initiativeCount: init ? init.querySelectorAll('span').length : 0,
    initiativeHeight: rect(init).height,
    initiativeNameVisible: initName ? initName.getClientRects().length > 0 : null,
    heroesInSurface: surface.querySelectorAll('.dnd-hero').length,
    combatColumns: columns ? columns.classList.contains('is-combat') : false,
  });
})()`;

// The enemy roster must list every monster with its exact combat numbers, sit
// above the action panel and never overlap or overflow.
// Monster portraits must replace the emoji in the roster and on the map, and
// every one of them must actually load.
const PORTRAIT_PROBE = `(async () => {
  const imgs = Array.from(document.querySelectorAll('.dnd-foe-art'));
  await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((resolve) => { img.addEventListener('load', resolve, { once: true }); img.addEventListener('error', resolve, { once: true }); setTimeout(resolve, 8000); })));
  return JSON.stringify({ count: imgs.length, loaded: imgs.filter((img) => img.complete && img.naturalWidth > 0).length, srcs: imgs.map((img) => img.getAttribute('src')), tokenArt: Array.from(document.querySelectorAll('.dnd-cell .dnd-token-art')).map((n) => n.style.backgroundImage) });
})()`;

const ROSTER_PROBE = `(() => {
  const view = lastGameStatePayload && lastGameStatePayload.view;
  const surface = document.getElementById('dndSurface');
  const roster = surface.querySelector('.dnd-foes');
  const cards = roster ? Array.from(roster.querySelectorAll('.dnd-foe')) : [];
  const rect = (el) => {
    if (!el || !el.getClientRects().length) return { top: -1, bottom: -1, left: -1, right: -1, width: 0, height: 0 };
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) };
  };
  const boxes = cards.map(rect);
  let overlap = false;
  for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
    const a = boxes[i], b = boxes[j];
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap = true;
  }
  const text = (card, selector) => {
    const el = card.querySelector(selector);
    return el ? el.textContent.replace(/\\s+/g, ' ').trim() : '';
  };
  const monsters = view ? (view.monsters || []) : [];
  const aside = surface.querySelector('.dnd-columns > aside');
  const panel = aside ? aside.querySelector(':scope > .dnd-box') : null;
  return JSON.stringify({
    innerHeight,
    present: Boolean(roster), count: cards.length, monsters: monsters.length,
    names: cards.map((card) => text(card, 'strong')),
    hpTexts: cards.map((card) => text(card, '.dnd-foe-hp')),
    statTexts: cards.map((card) => text(card, '.dnd-foe-stats')),
    statVisible: cards.map((card) => Array.from(card.querySelectorAll('.dnd-foe-stats>span')).filter((n) => n.getClientRects().length > 0).length),
    columns: roster && roster.querySelector('.dnd-foes-grid') ? getComputedStyle(roster.querySelector('.dnd-foes-grid')).gridTemplateColumns.trim().split(/\\s+/).length : 0,
    expected: monsters.map((m) => m.hp + '/' + m.max_hp),
    boxes, overlap,
    roster: rect(roster),
    insideAside: Boolean(roster && aside && roster.closest('aside') === aside),
    beforePanel: Boolean(roster && panel && rect(roster).bottom <= rect(panel).top + 1),
    overflow: cards.some((card) => card.scrollWidth > card.clientWidth + 1),
    downCount: cards.filter((card) => card.classList.contains('is-down')).length,
    currentCount: cards.filter((card) => card.classList.contains('is-current')).length,
  });
})()`;

// Class options (features and spells) must stand out with a gold border, and
// every character card must list its skills, features and spells.
const SPECIAL_PROBE = `(() => {
  const view = lastGameStatePayload && lastGameStatePayload.view;
  const surface = document.getElementById('dndSurface');
  const aside = surface.querySelector('.dnd-columns > aside');
  const buttons = aside ? Array.from(aside.querySelectorAll('button')) : [];
  const rows = buttons.map((b) => ({
    text: b.textContent.replace(/\\s+/g, ' ').trim(),
    special: b.classList.contains('dnd-special'),
    tag: Boolean(b.querySelector('.dnd-special-tag')),
    spell: Boolean(b.closest('details[data-dnd-detail="spells"]')),
    pressed: b.getAttribute('aria-pressed') === 'true',
    gold: getComputedStyle(b).borderTopColor,
  }));
  const cards = Array.from(document.querySelectorAll('#dndDialogBody .dnd-hero')).map((card, i) => ({
    cls: view && view.heroes && view.heroes[i] ? view.heroes[i].class_id : null,
    rows: Array.from(card.querySelectorAll('.dnd-skill-row .dnd-skill-label')).map((n) => n.textContent.trim()),
    skills: card.querySelectorAll('.dnd-skill-chip:not(.is-feature)').length,
    features: card.querySelectorAll('.dnd-skill-chip.is-feature').length,
    labels: Array.from(card.querySelectorAll('.dnd-skill-chip')).map((n) => n.textContent.trim()),
    overflow: card.scrollWidth > card.clientWidth + 1,
  }));
  return JSON.stringify({
    phase: view ? view.phase : null,
    actorClass: view && view.actor ? ((view.heroes || []).find((h) => h.id === view.actor) || {}).class_id || null : null,
    buttons: rows, cards,
  });
})()`;

// Reference panels: quest, inventory, character sheets and the block-paged log.
const PANEL_PROBE = `(() => {
  const dialog = document.getElementById('dndStarterSetDialog');
  const body = document.getElementById('dndDialogBody');
  const title = document.getElementById('dndDialogTitle');
  const r = dialog && dialog.getClientRects().length ? dialog.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
  const over = body ? Array.from(body.querySelectorAll('*')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && (b.right > innerWidth + 1 || b.left < -1); }).length : -1;
  return JSON.stringify({
    open: Boolean(dialog && dialog.open),
    title: title ? title.textContent : '',
    text: body ? body.textContent.replace(/\\s+/g, ' ').trim() : '',
    itemNames: body ? Array.from(body.querySelectorAll('.dnd-item-row strong')).map((n) => n.textContent.trim()) : [],
    questRows: body ? Array.from(body.querySelectorAll('.dnd-quest-row')).map((n) => n.textContent.replace(/\\s+/g, ' ').trim()) : [],
    heroes: body ? body.querySelectorAll('.dnd-hero').length : 0,
    heroCompact: body && body.querySelector('.dnd-heroes') ? body.querySelector('.dnd-heroes').classList.contains('is-compact') : null,
    over,
    dialog: { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) },
    inner: innerWidth, innerHeight,
  });
})()`;

const LOG_PROBE = `(() => {
  const view = lastGameStatePayload && lastGameStatePayload.view;
  const dialog = document.getElementById('dndStarterSetDialog');
  const body = document.getElementById('dndDialogBody');
  const nav = body ? body.querySelector('.dnd-log-nav') : null;
  const rows = body ? Array.from(body.querySelectorAll('.dnd-log-row')) : [];
  const scroller = body ? body.querySelector('[data-dnd-scroll="log"]') : null;
  const rect = (el) => {
    if (!el || !el.getClientRects().length) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) };
  };
  const over = body ? Array.from(body.querySelectorAll('*')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && (b.right > innerWidth + 1 || b.left < -1); }).length : -1;
  return JSON.stringify({
    open: Boolean(dialog && dialog.open),
    title: document.getElementById('dndDialogTitle') ? document.getElementById('dndDialogTitle').textContent : '',
    navText: nav ? nav.textContent.replace(/\\s+/g, ' ').trim() : '',
    navRect: rect(nav),
    rows: rows.length,
    total: view ? view.history_total : -1,
    dropped: view ? (view.history_dropped || 0) : -1,
    page: scroller ? scroller.dataset.dndPage : null,
    buttons: nav ? Array.from(nav.querySelectorAll('button')).map((b) => ({ nav: b.dataset.dndLogNav, disabled: b.disabled })) : [],
    over,
    dialogRect: rect(dialog),
  });
})()`;

const layoutProbe = `(() => {
  const surface = document.getElementById('dndSurface');
  const sr = surface.getBoundingClientRect();
  const bad = [];
  surface.querySelectorAll('*').forEach((node) => {
    const r = node.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    if (r.right > innerWidth + 1 || r.left < -1) bad.push(String(node.className || node.tagName));
  });
  return { docWidth: document.documentElement.scrollWidth, inner: innerWidth, left: sr.left, right: sr.right, bad: bad.slice(0, 8) };
})()`;

async function waitRoomReady(player, ready, label) {
  try {
    await player.waitFor(ready, label, 60000);
  } catch (error) {
    const dump = await player.evaluate("JSON.stringify({ connected: typeof socket !== 'undefined' && socket.connected, sessionReady: typeof roomSessionReady !== 'undefined' && roomSessionReady, room: typeof roomId !== 'undefined' ? roomId : null, game: typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.game_type, status: typeof currentRoomState !== 'undefined' && currentRoomState && currentRoomState.status, assets: typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('dnd_starter_set'), pageErrors: " + player.errors.length + " })");
    throw new Error(error.message + " | " + label + " state: " + dump + " | errors: " + player.errors.slice(0, 2).join(" / "));
  }
}

async function openRoom(viewport, mock, { withAgent }, attempt = 1) {
  const agentConfig = { url: "http://127.0.0.1:" + mock.port + "/v1", api_key: "sk-local-test", model: "mock-model", effort: "" };
  const players = [
    await openPlayer(0, viewport, withAgent ? agentConfig : null),
    await openPlayer(1, viewport, null),
  ];
  const [host, guest] = players;
  const ready = "typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('dnd_starter_set')";
  let roomId = null;
  try {
    await host.evaluate("void socket.emit('room:create', { name: 'Ann', game_type: 'dnd_starter_set' })");
    await waitRoomReady(host, ready, "host room");
    roomId = await host.evaluate("roomId");
    rooms.add(roomId);
    fs.appendFileSync(path.join(TMP, "rooms.txt"), roomId + "\n");
    await guest.evaluate("void socket.emit('room:join', { room_id: " + JSON.stringify(roomId) + ", name: 'Ben' })");
    await waitRoomReady(guest, ready, "guest room");
    for (const player of players) {
      await player.waitFor("currentRoomState && currentRoomState.players && currentRoomState.players.length === 2", "two players", 45000);
    }
  } catch (error) {
    // A headless socket can drop while joining. Report what both pages saw and
    // start the room again instead of failing the whole run.
    const dump = await Promise.all(players.map((player) => player.evaluate("JSON.stringify({ connected: socket.connected, roomId: typeof roomId !== 'undefined' ? roomId : null, players: ((currentRoomState && currentRoomState.players) || []).map((x) => x.name), errors: " + JSON.stringify(player.errors) + " })").catch((e) => "dump failed: " + e.message)));
    console.log("WARN [" + stamp() + "] openRoom attempt " + attempt + " failed: " + error.message + " | " + dump.join(" || "));
    for (const player of players) await closePlayer(player);
    if (attempt >= 3) throw error;
    return openRoom(viewport, mock, { withAgent }, attempt + 1);
  }
  for (const player of players) {
    const isReady = await player.evaluate("Boolean((currentRoomState.players.find((p) => p.player_id === playerId) || {}).ready)");
    if (!isReady) {
      await player.evaluate("void socket.emit('room:ready', { room_id: " + JSON.stringify(roomId) + ", ready: true })");
    }
  }
  await host.waitFor("!document.getElementById('startBtn').disabled", "start enabled", 45000);
  await host.evaluate("(() => { const panel = document.getElementById('roomControlsPanel'); if (panel.classList.contains('collapsed')) document.getElementById('roomControlsToggleBtn').click(); })()");
  return { players, host, guest, roomId };
}

async function enableAgentDm(room) {
  const { host } = room;
  await host.evaluate("(() => { const s = document.getElementById('dndStarterSetDmSelect'); s.value = 'agent'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await host.waitFor("currentRoomState && currentRoomState.agent && currentRoomState.agent.enabled && currentRoomState.agent.configured", "agent configured", 25000);
}

async function chooseHero(player, classId, species) {
  await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'setup'", "setup", 25000);
  await player.evaluate("document.querySelector('[data-dnd-class=\"" + classId + "\"]').click()");
  await sleep(120);
  await player.evaluate("(() => { const s = document.getElementById('dndSpecies'); if (s) { s.value = " + JSON.stringify(species) + "; s.dispatchEvent(new Event('change', { bubbles: true })); } })()");
  await player.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((n) => n.dataset.dndCommand.includes('choose_form')); if (!b) throw new Error('choose button missing'); b.click(); })()");
  await player.waitFor("lastGameStatePayload.view.heroes.some((h) => h.id === lastGameStatePayload.view.you)", "hero chosen", 15000);
  await sleep(250);
  await player.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((n) => n.dataset.dndCommand.includes('\"ready\"')); if (!b) throw new Error('ready button missing'); b.click(); })()");
  try {
    // Once the last adventurer readies up the phase moves on and the ready
    // list is cleared, so either condition means the click landed.
    await player.waitFor("lastGameStatePayload.view.phase !== 'setup' || lastGameStatePayload.view.ready.includes(lastGameStatePayload.view.you)", "ready", 15000);
  } catch (error) {
    const dump = await player.evaluate("JSON.stringify({ ready: lastGameStatePayload.view.ready, you: lastGameStatePayload.view.you, legal: lastGameStatePayload.view.legal_actions, heroes: lastGameStatePayload.view.heroes.map((h) => h.id), buttons: Array.from(document.querySelectorAll('[data-dnd-command]')).map((b) => [b.dataset.dndCommand, b.disabled]) })");
    throw new Error(error.message + " | " + dump);
  }
}

async function say(player, text) {
  await player.evaluate("(() => { const n = document.getElementById('dndSayText'); n.value = " + JSON.stringify(text) + "; n.dispatchEvent(new Event('input', { bubbles: true })); const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((x) => x.dataset.dndCommand.includes('say_form')); if (!b) throw new Error('say button missing'); b.click(); })()");
}

async function openPanel(player, kind) {
  await player.evaluate(`(() => { const b = document.querySelector('.dnd-status [data-dnd-panel="${kind}"]'); if (!b) throw new Error('panel button missing: ${kind}'); b.click(); })()`);
  await player.waitFor(`document.getElementById('dndStarterSetDialog').open && document.getElementById('dndDialogTitle').textContent.length > 0`, "panel " + kind, 8000);
}

async function closePanel(player) {
  await player.evaluate("document.getElementById('dndDialogClose').click()");
  await player.waitFor("!document.getElementById('dndStarterSetDialog').open", "panel closed", 8000);
}

async function pressEscape(player) {
  await player.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await player.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(150);
}

async function runViewport(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, guest, players } = room;
  try {
    const boxVisible = await host.evaluate("!document.getElementById('dndStarterSetConfigBox').classList.contains('hidden')");
    check(vp + " lobby shows the D&D settings card", boxVisible === true);
    const defaultMode = await host.evaluate("document.getElementById('dndStarterSetDmSelect').value");
    check(vp + " DM defaults to a human DM", defaultMode === "human", defaultMode);
    const adventureLobby = await host.evaluate("JSON.stringify({ value: document.getElementById('dndStarterSetAdventureSelect').value, options: Array.from(document.getElementById('dndStarterSetAdventureSelect').options).map((o) => o.value), hint: document.getElementById('dndStarterSetAdventureHint').textContent, disabled: document.getElementById('dndStarterSetAdventureSelect').disabled })");
    check(vp + " lobby offers both adventures and defaults to borderlands",
      /"value":"borderlands"/.test(adventureLobby) && /"phandelver"/.test(adventureLobby) && /"disabled":false/.test(adventureLobby) && /要塞据点/.test(adventureLobby),
      adventureLobby);
    const sharedRowHidden = await host.evaluate("document.getElementById('roomAgentConfigBox').classList.contains('hidden')");
    check(vp + " shared Bot Agent row is hidden for D&D", sharedRowHidden === true);
    await host.shot(vp + "-1-lobby-human-dm");

    await enableAgentDm(room);
    const hint = await host.evaluate("document.getElementById('dndStarterSetDmHint').textContent");
    check(vp + " lobby hint reports the Agent DM is ready", /已就绪/.test(hint), hint);
    const config = await host.evaluate("window.getDndStarterSetConfig()");
    check(vp + " start config carries dm_mode agent and the borderlands adventure",
      config && config.dm_mode === "agent" && config.adventure === "borderlands", JSON.stringify(config));
    await guest.waitFor("currentRoomState && currentRoomState.agent && currentRoomState.agent.enabled", "guest sees the room agent", 20000);
    await host.shot(vp + "-2-lobby-agent-dm");
    const startGate = JSON.parse(await host.evaluate("JSON.stringify({ disabled: document.getElementById('startBtn').disabled, reason: typeof getRoomStartReason === 'function' ? getRoomStartReason() : null, hint: document.getElementById('dndStarterSetDmHint').textContent })"));
    check(vp + " Start opens again once the Agent DM is ready",
      startGate.disabled === false && startGate.reason === "" && /已就绪/.test(startGate.hint), JSON.stringify(startGate));

    await host.evaluate("document.getElementById('startBtn').click()");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'setup'", "setup", 25000);
    }
    const setupView = await host.evaluate("JSON.stringify({ agent: lastGameStatePayload.view.agent_dm, dm: lastGameStatePayload.view.is_dm, players: lastGameStatePayload.view.players.length, dmName: lastGameStatePayload.view.dm_name })");
    check(vp + " two adventurers start with an Agent DM", /\"agent\":true/.test(setupView) && /\"dm\":false/.test(setupView) && /\"players\":2/.test(setupView), setupView);
    const adventureInGame = await host.evaluate("JSON.stringify({ value: document.getElementById('dndStarterSetAdventureSelect').value, disabled: document.getElementById('dndStarterSetAdventureSelect').disabled })");
    check(vp + " adventure select locks to the running module",
      /"value":"borderlands"/.test(adventureInGame) && /"disabled":true/.test(adventureInGame), adventureInGame);
    await chooseHero(host, "fighter", "human");
    await chooseHero(guest, "wizard", "elf");
    await host.shot(vp + "-3-setup");

    await host.waitFor("lastGameStatePayload.view.phase === 'exploration' && lastGameStatePayload.view.history.some((r) => r.kind === 'narration')", "first narration", 30000);
    const firstNarration = await host.evaluate("lastGameStatePayload.view.history.find((r) => r.kind === 'narration').text");
    check(vp + " Agent DM narrates the opening scene", /旁白 \d+：\*\*晨钟\*\*越过城墙/.test(firstNarration), firstNarration);
    const bold = JSON.parse(await host.evaluate("(() => { const row = document.querySelector('.dnd-recent .dnd-log-row.is-narration'); const scene = document.querySelector('.dnd-scene-copy'); return JSON.stringify({ row: row ? row.innerHTML : '', scene: scene ? scene.innerHTML : '' }); })()"));
    check(vp + " narration and scene text render bold key facts and leave no raw markers",
      bold.row.includes("<strong>晨钟</strong>") && !bold.row.includes("**") && bold.scene.includes("<strong>") && !bold.scene.includes("**"), JSON.stringify(bold));
    for (const [index, player] of players.entries()) {
      const controls = await player.evaluate("JSON.stringify({ say: lastGameStatePayload.view.legal_actions.includes('say'), box: document.getElementById('dndSayText').getClientRects().length > 0, quick: document.querySelectorAll('[data-dnd-quick]').length, scenePicks: document.querySelectorAll('.dnd-columns > main [data-dnd-pick]').length, regionButtons: document.querySelectorAll('.dnd-regions button').length, hints: document.querySelectorAll('.dnd-columns > main .dnd-box > p.dnd-muted').length, title: (document.querySelector('.dnd-columns > aside h3') || {}).textContent || '' })");
      check(vp + " player " + (index + 1) + " has one message entry with quick buttons",
        /\"say\":true/.test(controls) && /\"box\":true/.test(controls) && /\"quick\":[1-9]/.test(controls) && /\"scenePicks\":0/.test(controls) && /\"regionButtons\":0/.test(controls) && /\"hints\":0/.test(controls) && /给 DM 发消息/.test(controls), controls);
    }

    await say(host, "我们去酒馆打听消息");
    await host.waitFor("lastGameStatePayload.view.history.some((r) => r.kind === 'chat')", "chat row", 15000);
    await host.waitFor("lastGameStatePayload.view.history.filter((r) => r.kind === 'narration').length >= 2", "second narration", 30000);
    check(vp + " saying something gets an Agent answer", true);

    // The Agent DM's next-step suggestions are plain chips with no group
    // heading, and the plot item it handed over lands in the shared inventory.
    const itemState = JSON.parse(await host.evaluate("JSON.stringify({ options: Array.from(document.querySelectorAll('[data-dnd-option]')).map((n) => n.textContent), groups: document.querySelectorAll('.dnd-options, .dnd-quick-label').length, heading: /DM 建议的下一步/.test((document.querySelector('.dnd-say') || {}).textContent || ''), inView: (lastGameStatePayload.view.dm_options || []).length, items: lastGameStatePayload.view.items })"));
    check(vp + " DM suggestions are chips with no heading and the handed-over item is in the inventory",
      itemState.options.length === 3 && itemState.options[0] === "悄悄观察草丛" && itemState.groups === 0 && itemState.heading === false
      && itemState.inView === 3 && Array.isArray(itemState.items) && itemState.items.length === 1
      && itemState.items[0].name === "地窖简图" && /暗门/.test(itemState.items[0].text) && itemState.items[0].scene_name.length > 0,
      JSON.stringify(itemState));
    const optionFill = JSON.parse(await host.evaluate("(() => { const b = document.querySelector('[data-dnd-option]'); if (!b) throw new Error('option chip missing'); b.click(); const box = document.getElementById('dndSayText'); const after = document.querySelector('[data-dnd-option]'); const focused = document.activeElement === box; const text = box.value; const pressed = after ? after.getAttribute('aria-pressed') : null; box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); return JSON.stringify({ text, pressed, focused, scene: lastGameStatePayload.view.scene }); })()"));
    check(vp + " a suggestion chip only fills the message box and never focuses it",
      optionFill.text === "悄悄观察草丛" && optionFill.pressed === "true" && optionFill.focused === false && optionFill.scene === "keep", JSON.stringify(optionFill));
    const chipStyles = JSON.parse(await host.evaluate("(() => { const style = (n) => n ? { text: n.textContent, bg: getComputedStyle(n).backgroundColor, size: getComputedStyle(n).fontSize, border: getComputedStyle(n).borderStyle, pressed: n.getAttribute('aria-pressed') } : null; const options = Array.from(document.querySelectorAll('.dnd-chip.dnd-option')); const idle = options.find((n) => n.getAttribute('aria-pressed') !== 'true') || options[0]; return JSON.stringify({ place: style(document.querySelector('.dnd-chip.dnd-place')), option: style(idle) }); })()"));
    check(vp + " route chips use an arrow label, smaller text and a tint apart from the DM suggestions",
      Boolean(chipStyles.place) && Boolean(chipStyles.option) && /^→ /.test(chipStyles.place.text)
      && chipStyles.place.pressed !== "true" && chipStyles.option.pressed !== "true"
      && parseFloat(chipStyles.place.size) < parseFloat(chipStyles.option.size)
      && chipStyles.place.bg !== chipStyles.option.bg,
      JSON.stringify(chipStyles));
    const guestItem = JSON.parse(await guest.evaluate("JSON.stringify(lastGameStatePayload.view.items.map((row) => row.name))"));
    check(vp + " the same item is published to the other adventurer", guestItem.length === 1 && guestItem[0] === "地窖简图", JSON.stringify(guestItem));
    await say(guest, "与埋伏者交涉");
    await host.waitFor("lastGameStatePayload.view.history.some((r) => r.kind === 'chat' && /与埋伏者交涉/.test(r.text))", "own message sent", 15000);
    check(vp + " a player message is sent as the player's own words", true);
    await host.waitFor("lastGameStatePayload.view.history.filter((r) => r.kind === 'narration').length >= 3", "third narration", 30000);

    // A quick button only fills the message. Sending it moves the party,
    // and the Agent describes the arrival and rules on it.
    const chip = JSON.parse(await guest.evaluate("(() => { const find = () => Array.from(document.querySelectorAll('[data-dnd-quick]')).find((x) => x.dataset.dndQuick.includes('tavern')); const b = find(); if (!b) throw new Error('travel chip missing'); b.click(); const box = document.getElementById('dndSayText'); const after = find(); return JSON.stringify({ text: box.value, pressed: after ? after.getAttribute('aria-pressed') : null, scene: lastGameStatePayload.view.scene, focused: document.activeElement === box }); })()"));
    check(vp + " quick button fills the message instead of acting and never focuses the box",
      /我们前往【酒馆里的委托】。/.test(chip.text) && chip.pressed === "true" && chip.scene === "keep" && chip.focused === false, JSON.stringify(chip));
    await sleep(150);
    await guest.shot(vp + "-4a-quick-fill");
    await guest.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((x) => x.dataset.dndCommand.includes('say_form')); if (!b) throw new Error('say button missing'); b.click(); })()");
    await host.waitFor("lastGameStatePayload.view.scene === 'tavern'", "arrived at the tavern", 15000);
    await host.waitFor("lastGameStatePayload.view.history.some((r) => /被树枝刮伤/.test(r.text))", "agent ruling applied", 30000);
    const ruling = await host.evaluate("JSON.stringify({ hp: lastGameStatePayload.view.heroes.map((h) => [h.hp, h.max_hp]), ruling: lastGameStatePayload.view.history.some((r) => r.kind === 'ruling'), narration: lastGameStatePayload.view.history.filter((r) => r.kind === 'narration').length, dmActing: lastGameStatePayload.view.dm_acting })");
    const rulingState = JSON.parse(ruling);
    check(vp + " Agent ruling went through the rules engine",
      rulingState.hp.some(([hp, max]) => hp === max - 1) && rulingState.ruling === true && rulingState.dmActing === false, ruling);
    const appliedCalls = mock.state.calls.filter((c) => c.applied && c.applied.type === "travel");
    const stays = await host.evaluate("JSON.stringify({ scene: lastGameStatePayload.view.scene, arrivals: lastGameStatePayload.view.history.filter((r) => /队伍抵达/.test(r.text)).length })");
    check(vp + " the engine ran the travel intent and the Agent did not move the party again",
      appliedCalls.length >= 1 && appliedCalls[0].applied.scene === "tavern" && /\"scene\":\"tavern\"/.test(stays) && /\"arrivals\":1/.test(stays),
      JSON.stringify({ appliedCalls, stays }));

    const hidden = await host.evaluate("JSON.stringify({ hasNote: 'dm_note' in lastGameStatePayload.view, hasScene: 'dm_scene' in lastGameStatePayload.view, hasSeed: 'seed' in lastGameStatePayload.view, dc: lastGameStatePayload.view.pending_check ? lastGameStatePayload.view.pending_check.dc : null })");
    const hiddenState = JSON.parse(hidden);
    check(vp + " adventurer view keeps DM-only fields out",
      hiddenState.hasNote === false && hiddenState.hasScene === false && hiddenState.hasSeed === false && hiddenState.dc === null, hidden);

    await host.shot(vp + "-4-exploration-agent-dm");

    // Reference panels live behind the status tools; the page itself keeps
    // neither the long log nor the character cards.
    const toolRow = JSON.parse(await host.evaluate(`JSON.stringify({ tools: Array.from(document.querySelectorAll('.dnd-status [data-dnd-panel]')).map((b) => b.dataset.dndPanel), pageHeroes: document.querySelectorAll('#dndSurface .dnd-hero').length, pageLog: document.querySelectorAll('#dndSurface [data-dnd-detail="history"]').length, link: Boolean(document.querySelector('.dnd-recent-foot [data-dnd-panel="log"]')) })`));
    check(vp + " status bar groups quest, inventory, hero and log tools",
      toolRow.tools.join(",") === "quest,items,hero,log" && toolRow.pageHeroes === 0 && toolRow.pageLog === 0 && toolRow.link, JSON.stringify(toolRow));
    await openPanel(host, "items");
    const itemPanel = JSON.parse(await host.evaluate(PANEL_PROBE));
    check(vp + " the inventory panel lists the item the Agent DM handed over",
      itemPanel.open && /物品/.test(itemPanel.title) && itemPanel.itemNames.length === 1 && /地窖简图/.test(itemPanel.itemNames[0])
      && /暗门/.test(itemPanel.text) && itemPanel.over === 0, JSON.stringify(itemPanel));
    await host.shot(vp + "-4b-inventory");
    // Item words in the text are links: tapping one says whether the bag has
    // it, and where to get it when it does not.
    await host.waitFor("(() => { const img = document.querySelector('#dndDialogBody .dnd-item-art'); return img && img.complete && img.naturalWidth > 0; })()", "inventory map art", 10000);
    const itemLinks = JSON.parse(await host.evaluate(`JSON.stringify({ keys: Array.from(document.querySelectorAll('#dndDialogBody .dnd-item-link')).map((b) => b.dataset.dndItem), art: document.querySelectorAll('#dndDialogBody .dnd-item-art').length, missing: document.querySelectorAll('#dndDialogBody .dnd-item-missing').length })`));
    check(vp + " the inventory panel links item words, shows the drawn map and no acquisition list",
      itemLinks.keys.includes("noun:铜钥匙") && itemLinks.art === 1 && itemLinks.missing === 0, JSON.stringify(itemLinks));
    await host.evaluate(`(() => { const b = document.querySelector('#dndDialogBody .dnd-item-link[data-dnd-item="noun:铜钥匙"]'); if (!b) throw new Error('key link missing'); b.click(); })()`);
    await host.waitFor("document.getElementById('dndDialogTitle').textContent.includes('物品线索') && /还没有/.test(document.getElementById('dndDialogBody').textContent)", "missing item hint", 8000);
    const missingHint = JSON.parse(await host.evaluate("JSON.stringify({ title: document.getElementById('dndDialogTitle').textContent, text: document.getElementById('dndDialogBody').textContent })"));
    check(vp + " tapping a word for something the bag lacks says how to get it",
      /还没有「铜钥匙」/.test(missingHint.text) && /钥匙/.test(missingHint.text), JSON.stringify(missingHint));
    await host.shot(vp + "-4e-item-hint");
    await closePanel(host);
    // The narration that handed the map over has scrolled out of the recent
    // box, so the owned link is taken from the full log.
    await openPanel(host, "log");
    const ownedLink = JSON.parse(await host.evaluate(`(() => { const b = document.querySelector('#dndDialogBody .dnd-log-row .dnd-item-link[data-dnd-item="cellar_map"]'); if (!b) return JSON.stringify({ found: false }); b.click(); return JSON.stringify({ found: true, text: b.textContent }); })()`));
    await host.waitFor("document.getElementById('dndDialogTitle').textContent.includes('物品线索')", "owned item panel", 8000);
    await host.waitFor("(() => { const img = document.querySelector('#dndDialogBody .dnd-item-art'); return img && img.complete && img.naturalWidth > 0; })()", "map art loaded", 10000);
    const ownedPanel = JSON.parse(await host.evaluate("JSON.stringify({ title: document.getElementById('dndDialogTitle').textContent, text: document.getElementById('dndDialogBody').textContent, art: (() => { const img = document.querySelector('#dndDialogBody .dnd-item-art'); return img ? { src: img.getAttribute('src'), loaded: img.complete && img.naturalWidth > 0 } : null; })() })"));
    check(vp + " tapping a word for something in the bag shows the item and its drawn map",
      ownedLink.found && /物品栏里有「地窖简图」/.test(ownedPanel.text) && /暗门/.test(ownedPanel.text)
      && Boolean(ownedPanel.art) && /dnd_map_cellar_map\.jpg/.test(ownedPanel.art.src) && ownedPanel.art.loaded === true,
      JSON.stringify({ ownedLink, ownedPanel }));
    await host.shot(vp + "-4f-item-owned");
    await closePanel(host);
    await openPanel(host, "hero");
    const heroPanel = JSON.parse(await host.evaluate(PANEL_PROBE));
    check(vp + " the hero panel holds the character cards",
      heroPanel.open && /角色/.test(heroPanel.title) && heroPanel.heroes === 2 && heroPanel.over === 0, JSON.stringify(heroPanel));
    await host.shot(vp + "-4c-hero-panel");
    await closePanel(host);

    // The log is long: fill it past three blocks and page through it. Only the
    // pager row is needed to move around, so it must stay one short line.
    await host.evaluate(`(() => { const v = lastGameStatePayload.view; for (let i = v.history.length; i < 95; i += 1) v.history.push({ seq: i, text: '填充日志 ' + i, actors: [], kind: 'action' }); v.history_total = v.history.length; window.renderDndStarterSetGameState(lastGameStatePayload); })()`);
    await openPanel(host, "log");
    const logLast = JSON.parse(await host.evaluate(LOG_PROBE));
    check(vp + " the log opens on the newest block with a one-line pager",
      logLast.open && /共 95 条/.test(logLast.navText) && /第 3\/3 块/.test(logLast.navText) && logLast.page === "2" && logLast.rows === 15
      && logLast.navRect.height <= 40 && logLast.over === 0 && logLast.buttons.length === 3
      && logLast.buttons.find((b) => b.nav === "prev").disabled === false && logLast.buttons.find((b) => b.nav === "next").disabled === true,
      JSON.stringify(logLast));
    await host.shot(vp + "-4d-log-panel");
    await host.evaluate(`document.querySelector('[data-dnd-log-nav="prev"]').click()`);
    const logMid = JSON.parse(await host.evaluate(LOG_PROBE));
    await host.evaluate(`document.querySelector('[data-dnd-log-nav="prev"]').click()`);
    const logFirst = JSON.parse(await host.evaluate(LOG_PROBE));
    check(vp + " the log pages back through full blocks",
      logMid.page === "1" && logMid.rows === 40 && /第 2\/3 块/.test(logMid.navText)
      && logFirst.page === "0" && logFirst.rows === 40 && /第 1\/3 块/.test(logFirst.navText)
      && logFirst.buttons.find((b) => b.nav === "prev").disabled === true,
      JSON.stringify({ logMid, logFirst }));
    await host.evaluate(`document.querySelector('[data-dnd-log-nav="next"]').click()`);
    const logNext = JSON.parse(await host.evaluate(LOG_PROBE));
    await host.evaluate(`document.querySelector('[data-dnd-log-nav="last"]').click()`);
    const logLatest = JSON.parse(await host.evaluate(LOG_PROBE));
    check(vp + " the log pages forward and jumps back to the newest block",
      logNext.page === "1" && logNext.rows === 40 && logLatest.page === "2" && logLatest.rows === 15,
      JSON.stringify({ logNext, logLatest }));
    await pressEscape(host);
    check(vp + " Escape closes the log panel", (await host.evaluate("!document.getElementById('dndStarterSetDialog').open")) === true);

    for (const [index, player] of players.entries()) {
      const layout = await player.evaluate(layoutProbe);
      check(vp + " layout player " + (index + 1) + " has no horizontal overflow",
        layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
        JSON.stringify(layout));
      const header = JSON.parse(await player.evaluate(HEADER_PROBE));
      // The shared header carries the game name, Reconnect and the Help icon.
      // Explain is docked into Room Controls while they are collapsed, so it is
      // only required to be visible somewhere, not in this row.
      const rects = [header.titleRect, header.reconnectRect, header.helpRect];
      const oneLine = rects.every((r) => r.top >= header.rowTop - 1 && r.bottom <= header.rowBottom + 1 && r.height <= 44)
        && header.titleRect.right <= header.reconnectRect.left + 1
        && header.reconnectRect.right <= header.helpRect.left + 1
        && header.rowHeight <= 52;
      check(vp + " player " + (index + 1) + " header keeps name, Reconnect and Help on one line",
        header.theme === "dnd_starter_set" && /边陲英雄/.test(header.title) && header.reconnect && header.help && header.explain
        && oneLine,
        JSON.stringify(header));
      const frame = JSON.parse(await player.evaluate(FRAME_PROBE));
      check(vp + " player " + (index + 1) + " game body has no nested frame",
        frame.border === "0px" && frame.radius === "0px" && frame.bg === "rgba(0, 0, 0, 0)"
        && frame.boxBorder === "0px" && frame.boxRadius === "0px" && frame.padLeft === "0px",
        JSON.stringify(frame));
      checkStatus(vp, "player " + (index + 1), JSON.parse(await player.evaluate(STATUS_PROBE)), viewport.mobile);
    }

    const help = await host.evaluate(`(() => {
      document.getElementById('dndStarterSetHelpBtn').click();
      const dialog = document.querySelector('dialog[data-obg-help-game="dnd_starter_set"]');
      if (!dialog) return { open: false, zh: "", en: "" };
      const readAll = () => {
        const tabs = Array.from(dialog.querySelectorAll('[data-obg-help-tab]'));
        if (!tabs.length) return (dialog.querySelector('.obg-help-body') || dialog).textContent;
        const parts = [];
        tabs.forEach((tab) => {
          tab.click();
          const body = dialog.querySelector('.obg-help-body');
          parts.push(body ? body.textContent : '');
        });
        return parts.join(' ');
      };
      dialog.querySelector('[data-obg-help-lang="zh"]').click();
      const zh = readAll();
      dialog.querySelector('[data-obg-help-lang="en"]').click();
      const en = readAll();
      return { open: dialog.open, zh, en, tab: Boolean(dialog.querySelector('[data-obg-help-tab="agent_dm"]')) };
    })()`);
    check(vp + " help opens with an Agent DM tab", help.open === true && help.tab === true);
    check(vp + " help covers the Agent DM (zh)", /Agent DM|Agent 地下城主/.test(help.zh), help.zh.slice(0, 120));
    check(vp + " help covers the Agent DM (en)", /Agent DM|Agent Dungeon Master/.test(help.en), help.en.slice(0, 120));
    await host.shot(vp + "-5-help");
    await pressEscape(host);
    check(vp + " Escape closes help", (await host.evaluate("(() => { const d = document.querySelector('dialog[data-obg-help-game=\"dnd_starter_set\"]'); return !d || !d.open; })()")) === true);

    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    for (const player of players) await closePlayer(player);
  }
}

async function runPhandelver(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, guest, players } = room;
  try {
    await host.evaluate("(() => { const s = document.getElementById('dndStarterSetAdventureSelect'); s.value = 'phandelver'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    const hint = await host.evaluate("document.getElementById('dndStarterSetAdventureHint').textContent");
    check(vp + " adventure hint follows the phandelver selection", /四幕故事/.test(hint), hint);
    await enableAgentDm(room);
    const config = await host.evaluate("window.getDndStarterSetConfig()");
    check(vp + " start config carries the phandelver adventure",
      config && config.adventure === "phandelver" && config.dm_mode === "agent", JSON.stringify(config));
    await guest.waitFor("currentRoomState && currentRoomState.agent && currentRoomState.agent.enabled", "guest sees the room agent", 20000);
    await host.shot(vp + "-8-lobby-phandelver");

    await host.evaluate("document.getElementById('startBtn').click()");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'setup'", "setup", 25000);
    }
    const setup = await host.evaluate("JSON.stringify({ adventure: lastGameStatePayload.view.adventure, name: lastGameStatePayload.view.adventure_name, scene: lastGameStatePayload.view.scene, shop: lastGameStatePayload.view.shop, haven: lastGameStatePayload.view.haven })");
    check(vp + " phandelver game starts at the ambush",
      /"adventure":"phandelver"/.test(setup) && /"scene":"ambush"/.test(setup) && /"haven":"phandalin"/.test(setup), setup);
    await chooseHero(host, "fighter", "human");
    await chooseHero(guest, "cleric", "dwarf");
    await host.waitFor("lastGameStatePayload.view.phase === 'exploration' && lastGameStatePayload.view.history.some((r) => r.kind === 'narration')", "first narration", 30000);

    const board = await host.evaluate("JSON.stringify({ title: (document.querySelector('.game-panel-title h2') || {}).textContent || '', regions: Array.from(document.querySelectorAll('.dnd-region')).map((n) => n.textContent.trim()), scene: (document.querySelector('.dnd-columns > main h3') || {}).textContent || '', select: document.getElementById('dndStarterSetAdventureSelect').value, selectDisabled: document.getElementById('dndStarterSetAdventureSelect').disabled })");
    check(vp + " phandelver board shows the module name and regions",
      /范戴尔的失落矿坑/.test(board) && /崔博尔小径/.test(board) && /回声矿洞/.test(board) && /伏击现场/.test(board) && /"select":"phandelver"/.test(board) && /"selectDisabled":true/.test(board),
      board);
    const plan = JSON.parse(await host.evaluate(PLAN_PROBE));
    check(vp + " exploration draws the scene floor plan with rooms and the party",
      plan.phase === "exploration" && plan.planned && plan.cells === 80 && plan.columns === 10 && plan.walls > 0 && plan.propsInView > 0 && plan.propTips === plan.propsInView
      && plan.tags.length >= 2 && plan.chips.length >= 2 && plan.chipsVisible === plan.chips.length
      && plan.heroCells === 2 && plan.heroShown === plan.heroExpected && plan.monsterCells === 0 && plan.buttons === 0
      && plan.artAttr === "1" && /dnd_ambush\.png/.test(plan.artBackground)
      && !plan.spawnsLeaked && plan.overflow <= 1 && plan.grid.width > 0,
      JSON.stringify(plan));
    const art = await fetch(BASE + "/static/assets/dnd_starter_set/maps/dnd_ambush.png?v=6").then(async (r) => ({ status: r.status, type: r.headers.get("content-type"), head: Buffer.from(await r.arrayBuffer()).subarray(0, 8).toString("hex") })).catch((e) => ({ error: String(e) }));
    check(vp + " the rendered map art is served as a PNG", art.status === 200 && /image\/png/.test(art.type || "") && art.head === "89504e470d0a1a0a", JSON.stringify(art));
    await host.shot(vp + "-9-phandelver-exploration");
    const phandelverOptions = JSON.parse(await host.evaluate("JSON.stringify({ options: document.querySelectorAll('[data-dnd-option]').length, groups: document.querySelectorAll('.dnd-options, .dnd-quick-label').length, heading: /DM 建议的下一步/.test((document.querySelector('.dnd-say') || {}).textContent || '') })"));
    check(vp + " phandelver shows the DM suggestion chips without a group heading",
      phandelverOptions.options === 3 && phandelverOptions.groups === 0 && phandelverOptions.heading === false, JSON.stringify(phandelverOptions));
    await openPanel(host, "quest");
    const questPanel = JSON.parse(await host.evaluate(PANEL_PROBE));
    check(vp + " the quest panel shows the module goal and the visited places",
      questPanel.open && /主线任务/.test(questPanel.title) && /范戴尔的失落矿坑/.test(questPanel.text)
      && /伏击/.test(questPanel.text) && questPanel.questRows.length >= 1 && questPanel.over === 0,
      JSON.stringify(questPanel));
    await host.shot(vp + "-9b-quest-panel");
    await closePanel(host);

    const chip = JSON.parse(await guest.evaluate("(() => { const find = () => Array.from(document.querySelectorAll('[data-dnd-quick]')).find((x) => x.dataset.dndQuick.includes('hideout')); const b = find(); if (!b) throw new Error('travel chip missing'); b.click(); const box = document.getElementById('dndSayText'); const after = find(); return JSON.stringify({ text: box.value, pressed: after ? after.getAttribute('aria-pressed') : null, scene: lastGameStatePayload.view.scene }); })()"));
    check(vp + " phandelver quick button fills the next stop",
      /我们前往【克拉格茅巢穴】。/.test(chip.text) && chip.pressed === "true" && chip.scene === "ambush", JSON.stringify(chip));
    await guest.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((x) => x.dataset.dndCommand.includes('say_form')); if (!b) throw new Error('say button missing'); b.click(); })()");
    await host.waitFor("lastGameStatePayload.view.scene === 'hideout'", "arrived at the hideout", 15000);
    await host.waitFor("lastGameStatePayload.view.history.some((r) => r.kind === 'ruling')", "agent ruling applied", 30000);
    const travel = await host.evaluate("JSON.stringify({ scene: lastGameStatePayload.view.scene, arrivals: lastGameStatePayload.view.history.filter((r) => /队伍抵达/.test(r.text)).length })");
    check(vp + " phandelver travel intent moves the party once", /"scene":"hideout"/.test(travel) && /"arrivals":1/.test(travel), travel);
    const hideoutPlan = JSON.parse(await host.evaluate(PLAN_PROBE));
    check(vp + " travelling swaps to the destination's own floor plan",
      hideoutPlan.planned && hideoutPlan.cells === 130 && hideoutPlan.columns === 13 && hideoutPlan.blocks === 4
      && hideoutPlan.doors >= 3 && hideoutPlan.chips.some((t) => /洞口/.test(t))
      && hideoutPlan.chips.some((t) => /克拉格的洞穴/.test(t)) && hideoutPlan.chips.some((t) => /双子池/.test(t)) && hideoutPlan.heroCells === 2
      && hideoutPlan.heroShown === hideoutPlan.heroExpected && hideoutPlan.monsterCells === 0 && hideoutPlan.overflow <= 1
      && hideoutPlan.artAttr === "1" && /dnd_hideout\.png/.test(hideoutPlan.artBackground),
      JSON.stringify(hideoutPlan));
    await guest.shotFull(vp + "-17-scene-plan-full");
    await guest.shot(vp + "-10-phandelver-hideout");

    for (const [index, player] of players.entries()) {
      const layout = await player.evaluate(layoutProbe);
      check(vp + " phandelver player " + (index + 1) + " has no horizontal overflow",
        layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
        JSON.stringify(layout));
      const header = JSON.parse(await player.evaluate(HEADER_PROBE));
      const rects = [header.titleRect, header.reconnectRect, header.helpRect];
      const oneLine = rects.every((r) => r.top >= header.rowTop - 1 && r.bottom <= header.rowBottom + 1 && r.height <= 44)
        && header.titleRect.right <= header.reconnectRect.left + 1
        && header.reconnectRect.right <= header.helpRect.left + 1
        && header.rowHeight <= 52;
      check(vp + " phandelver player " + (index + 1) + " header keeps the longer module name on one line",
        header.theme === "dnd_starter_set" && /范戴尔的失落矿坑/.test(header.title) && header.reconnect && header.help && oneLine,
        JSON.stringify(header));
      checkStatus(vp, "phandelver player " + (index + 1), JSON.parse(await player.evaluate(STATUS_PROBE)), viewport.mobile);
    }
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " phandelver flow has no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    for (const player of players) await closePlayer(player);
  }
}

// Travel through the quick button, then wait until the engine has moved the
// party and the Agent DM has described the new scene.
async function travelTo(room, sceneId) {
  const { host, guest } = room;
  const before = await host.evaluate("lastGameStatePayload.view.history.filter((r) => r.kind === 'narration').length");
  const pick = JSON.parse(await guest.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-quick]')).find((x) => x.dataset.dndQuick.includes(" + JSON.stringify(sceneId) + ")); if (!b) return JSON.stringify({ missing: true, chips: Array.from(document.querySelectorAll('[data-dnd-quick]')).map((n) => n.dataset.dndQuick) }); b.click(); return JSON.stringify({ text: document.getElementById('dndSayText').value }); })()"));
  if (pick.missing) throw new Error("no travel chip for " + sceneId + ": " + JSON.stringify(pick.chips));
  await guest.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((x) => x.dataset.dndCommand.includes('say_form')); if (!b) throw new Error('say button missing'); b.click(); })()");
  await host.waitFor("lastGameStatePayload.view.scene === " + JSON.stringify(sceneId), "arrival at " + sceneId, 20000);
  await host.waitFor("lastGameStatePayload.view.history.filter((r) => r.kind === 'narration').length > " + before + " && !lastGameStatePayload.view.dm_acting", "Agent DM describes " + sceneId, 30000);
  await sleep(200);
  return pick.text;
}

// The widest plans (14 x 11) must stay readable and clickable on a phone:
// travel into Phandalin and Cragmaw Castle, check the exploration board, then
// fight on the castle plan.
async function runPlans(viewport, mock) {
  const vp = viewport.name;
  const mobile = viewport.mobile;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, guest, players } = room;
  try {
    await host.evaluate("(() => { const s = document.getElementById('dndStarterSetAdventureSelect'); s.value = 'phandelver'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await enableAgentDm(room);
    await host.evaluate("document.getElementById('startBtn').click()");
    await chooseHero(host, "fighter", "human");
    await chooseHero(guest, "cleric", "dwarf");
    await host.waitFor("lastGameStatePayload.view.phase === 'exploration' && lastGameStatePayload.view.history.some((r) => r.kind === 'narration')", "first narration", 30000);

    await travelTo(room, "phandalin");
    const town = JSON.parse(await host.evaluate(PLAN_PROBE));
    check(vp + " the 12 x 10 town plan renders with its own art, rooms and props",
      town.phase === "exploration" && town.planned && town.cells === 120 && town.columns === 12 && town.buttons === 0
      && town.walls === 40 && town.doors === 7 && town.chips.length === 10 && town.chipsVisible === 10 && town.tags.length === 10
      && town.propsInView === 11 && town.propTips === 11
      && town.heroCells === 2 && town.heroShown === town.heroExpected && town.monsterCells === 0
      && town.artAttr === "1" && town.artBackground.indexOf("dnd_phandalin.png") >= 0
      && !town.spawnsLeaked && town.overflow <= 1 && town.grid.width > 0,
      JSON.stringify(town));

    await travelTo(room, "cragmaw_castle");
    const castle = JSON.parse(await host.evaluate(PLAN_PROBE));
    check(vp + " the 14 x 11 castle plan renders with its own art, rooms and props",
      castle.phase === "exploration" && castle.planned && castle.cells === 154 && castle.columns === 14 && castle.buttons === 0
      && castle.walls === 72 && castle.doors === 13 && castle.chips.length === 15 && castle.chipsVisible === 15 && castle.tags.length === 15
      && castle.propsInView === 13 && castle.propTips === 13
      && castle.heroCells === 2 && castle.heroShown === castle.heroExpected && castle.monsterCells === 0
      && castle.artAttr === "1" && castle.artBackground.indexOf("dnd_cragmaw_castle.png") >= 0
      && !castle.spawnsLeaked && castle.overflow <= 1 && castle.grid.width > 0
      && castle.tagClipped === 0 && castle.tagWrapped === 0,
      JSON.stringify(castle));
    check(vp + " the 14-column cells stay square and large enough to read",
      castle.cell.width >= 12 && Math.abs(castle.cell.width - castle.cell.height) <= 1
      && castle.cellFont >= 9 && castle.tagFont >= 7 && castle.gap === "1px",
      JSON.stringify({ cell: castle.cell, cellFont: castle.cellFont, tagFont: castle.tagFont, gap: castle.gap }));
    // Marks the board names are links too: tapping one shows its illustration.
    const markLink = JSON.parse(await host.evaluate("(() => { const b = document.querySelector('#dndSurface .dnd-scene-copy .dnd-item-link[data-dnd-item=\"goblin_banner\"]'); if (!b) return JSON.stringify({ found: false }); b.click(); return JSON.stringify({ found: true, text: b.textContent }); })()"));
    await host.waitFor("document.getElementById('dndDialogTitle').textContent.includes('物品线索') && document.querySelector('#dndDialogBody .dnd-item-art')", "mark panel", 8000);
    await host.waitFor("(() => { const img = document.querySelector('#dndDialogBody .dnd-item-art'); return img && img.complete && img.naturalWidth > 0; })()", "mark art loaded", 10000);
    const markPanel = JSON.parse(await host.evaluate("JSON.stringify({ title: document.getElementById('dndDialogTitle').textContent, text: document.getElementById('dndDialogBody').textContent, art: (() => { const img = document.querySelector('#dndDialogBody .dnd-item-art'); return img ? { src: img.getAttribute('src'), loaded: img.complete && img.naturalWidth > 0 } : null; })() })"));
    check(vp + " tapping a mark named on the board shows its illustration",
      markLink.found && /地精旗/.test(markPanel.text) && Boolean(markPanel.art) && /dnd_item_goblin_banner\.jpg/.test(markPanel.art.src) && markPanel.art.loaded === true,
      JSON.stringify({ markLink, markPanel }));
    await host.shot(vp + "-18b-mark-illustration");
    await closePanel(host);
    for (const [index, player] of players.entries()) {
      const layout = await player.evaluate(layoutProbe);
      check(vp + " castle plan player " + (index + 1) + " has no horizontal overflow",
        layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
        JSON.stringify(layout));
    }
    await guest.shotFull(vp + "-18-castle-plan-full");

    mock.state.startEncounter = true;
    await say(host, "我们拔剑迎战");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.phase === 'combat' && lastGameStatePayload.view.initiative.length > 0", "combat started", 30000);
    }
    const acting = await waitHeroTurn(players);
    await sleep(250);
    for (const [index, player] of players.entries()) {
      const probe = JSON.parse(await player.evaluate(COMBAT_PROBE));
      check(vp + " castle combat player " + (index + 1) + " keeps the 14-column map on the first screen",
        probe.combatColumns && probe.heroesInSurface === 0
        && probe.grid.top >= 0 && probe.grid.bottom <= probe.innerHeight + 1
        && probe.recentInAside === 1 && probe.recentInMain === 0
        && (mobile || probe.sideBySide),
        JSON.stringify(probe));
      const layout = await player.evaluate(layoutProbe);
      check(vp + " castle combat player " + (index + 1) + " has no horizontal overflow",
        layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
        JSON.stringify(layout));
    }
    const combatPlan = JSON.parse(await acting.evaluate(PLAN_PROBE));
    check(vp + " castle combat runs on the 14 x 11 plan with placed units",
      combatPlan.phase === "combat" && combatPlan.planned && combatPlan.cells === 154 && combatPlan.columns === 14 && combatPlan.buttons === 154
      && combatPlan.monsterCells >= 2 && combatPlan.heroShown === combatPlan.heroExpected && combatPlan.monsterShown === combatPlan.monsterExpected
      && combatPlan.reachable > 0 && !combatPlan.spawnsLeaked
      && combatPlan.artAttr === "1" && combatPlan.artBackground.indexOf("dnd_cragmaw_castle.png") >= 0
      && combatPlan.cell.width >= 12 && Math.abs(combatPlan.cell.width - combatPlan.cell.height) <= 1
      && combatPlan.tagClipped === 0 && combatPlan.tagWrapped === 0
      && (mobile ? combatPlan.chipsVisible === 0 : combatPlan.chipsVisible === combatPlan.chips.length),
      JSON.stringify(combatPlan));
    for (const [index, player] of players.entries()) {
      const roster = JSON.parse(await player.evaluate(ROSTER_PROBE));
      const shown = roster.hpTexts.map((t) => t.replace(/^❤️\s*/, "")).sort().join(",");
      const wanted = [...roster.expected].sort().join(",");
      const statsOk = roster.statTexts.every((t) => /🛡️/.test(t) && /⚔️/.test(t) && /💥/.test(t) && /📍/.test(t));
      // A short phone shows two compact columns (name and hit points); the
      // full numbers stay on taller screens and in the map tap tip.
      const shortPhone = mobile && viewport.height <= 620;
      check(vp + " castle combat player " + (index + 1) + " lists all four monsters with hit points and combat numbers",
        roster.present && roster.insideAside && roster.beforePanel && roster.monsters === 4
        && roster.count === roster.monsters && shown === wanted
        && !roster.overlap && !roster.overflow
        && (shortPhone ? roster.columns === 2 && roster.statVisible.every((n) => n === 0) && roster.roster.height <= 70
          : roster.columns >= 1 && roster.statVisible.every((n) => n >= 2) && statsOk),
        JSON.stringify(roster));
      const portraits = JSON.parse(await player.evaluate(PORTRAIT_PROBE));
      check(vp + " castle combat player " + (index + 1) + " shows loaded monster portraits in the roster and on the map",
        portraits.count === roster.monsters && portraits.loaded === portraits.count
        && portraits.srcs.every((src) => /dnd_monster_[a-z_]+\.jpg/.test(src))
        && portraits.tokenArt.length === portraits.count && portraits.tokenArt.every((bg) => /dnd_monster_/.test(bg)),
        JSON.stringify(portraits));
    }
    await openPanel(acting, "hero");
    const castleHeroPanel = JSON.parse(await acting.evaluate(PANEL_PROBE));
    check(vp + " castle combat keeps the character cards in the hero panel",
      castleHeroPanel.open && castleHeroPanel.heroes === 2 && castleHeroPanel.heroCompact === true && castleHeroPanel.over === 0,
      JSON.stringify(castleHeroPanel));
    await closePanel(acting);
    const actingProbe = JSON.parse(await acting.evaluate(COMBAT_PROBE));
    // The 14-column plan plus four roster rows is the tightest first screen:
    // the map and the first row of buttons must still fit at 320 x 568.
    const tall = actingProbe.innerHeight >= 700;
    check(vp + " castle combat keeps the acting hero's buttons on the first screen",
      actingProbe.firstRow.top >= 0 && actingProbe.firstRow.bottom <= actingProbe.innerHeight + 1
      && actingProbe.endTurn.top >= 0
      && (tall ? actingProbe.endTurn.bottom <= actingProbe.innerHeight + 1 : actingProbe.endTurn.bottom <= actingProbe.innerHeight * 1.6),
      JSON.stringify(actingProbe));
    const foeTip = JSON.parse(await acting.evaluate("(() => { const cell = Array.from(document.querySelectorAll('.dnd-grid .dnd-cell.is-monster')).find((c) => !c.classList.contains('is-reachable')); if (!cell) return JSON.stringify({ missing: true }); cell.click(); const tip = document.querySelector('.dnd-tooltip'); return JSON.stringify({ at: cell.dataset.dndAt, hidden: tip ? tip.hidden : null, text: tip ? tip.textContent : '' }); })()"));
    check(vp + " tapping a monster square on the 14-column plan shows its name and hit points",
      !foeTip.missing && foeTip.hidden === false && foeTip.text.indexOf("❤️") >= 0 && foeTip.text.indexOf("🛡️") >= 0,
      JSON.stringify(foeTip));
    const move = JSON.parse(await acting.evaluate("(() => { const me = (lastGameStatePayload.view.heroes || []).find((h) => h.id === playerId); const cell = Array.from(document.querySelectorAll('.dnd-grid .dnd-cell.is-reachable')).find((c) => !c.classList.contains('is-hero') && !c.classList.contains('is-monster')); if (!me || !cell) return JSON.stringify({ missing: true }); const at = cell.dataset.dndAt; cell.click(); const selected = document.querySelector('.dnd-grid .dnd-cell.is-selected'); const confirm = Array.from(document.querySelectorAll('.dnd-selection [data-dnd-command]')).find((b) => b.dataset.dndCommand.includes('confirm')); if (!confirm || confirm.disabled) return JSON.stringify({ at, from: me.pos, selected: selected ? selected.dataset.dndAt : null, confirm: false }); confirm.click(); return JSON.stringify({ at, from: me.pos, selected: selected ? selected.dataset.dndAt : null, confirm: true }); })()"));
    if (move.missing) throw new Error("no reachable square on the castle plan");
    // An opportunity attack can drop the hero mid-move, which is a legitimate
    // engine outcome; anything else must end on the picked square.
    try {
      await acting.waitFor("(() => { const v = lastGameStatePayload && lastGameStatePayload.view; const me = v && (v.heroes || []).find((h) => h.id === playerId); if (!me) return false; return me.pos.join(',') === " + JSON.stringify(move.at) + " || v.history.some((r) => r.text.indexOf('移动被中断') >= 0); })()", "hero moved to " + move.at, 15000);
    } catch (error) {
      const diag = await acting.evaluate("(() => { const v = lastGameStatePayload && lastGameStatePayload.view; const sub = document.querySelector('.dnd-status-sub'); return JSON.stringify({ status: sub ? sub.textContent : '', turn: v && v.current_turn, you: v && v.you, legal: v && v.legal_actions, moves: v && v.moves ? v.moves.length : -1, hero: v && (v.heroes || []).find((h) => h.id === playerId), selected: Boolean(document.querySelector('.dnd-cell.is-selected')), confirm: Boolean(document.querySelector('.dnd-selection [data-dnd-command]')), tail: v && v.history ? v.history.slice(-5).map((r) => r.text) : [] }); })()");
      throw new Error(error.message + " | move=" + JSON.stringify(move) + " | " + diag);
    }
    await sleep(200);
    const result = JSON.parse(await acting.evaluate("(() => { const v = lastGameStatePayload.view; const me = (v.heroes || []).find((h) => h.id === playerId); return JSON.stringify({ pos: me ? me.pos : null, interrupted: v.history.some((r) => r.text.indexOf('移动被中断') >= 0) }); })()"));
    const after = JSON.parse(await acting.evaluate(PLAN_PROBE));
    check(vp + " the 14-column plan moves the acting hero to the picked square",
      move.selected === move.at && move.confirm === true
      && (result.interrupted || (result.pos && result.pos.join(",") === move.at))
      && (after.cells === 0 || after.heroShown === after.heroExpected),
      JSON.stringify({ move, result, heroShown: after.heroShown, heroExpected: after.heroExpected }));
    await pressEscape(acting);
    await acting.shot(vp + "-18-castle-combat");
    await acting.shotFull(vp + "-18-castle-combat-full");
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " plans flow has no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.startEncounter = false;
    for (const player of players) await closePlayer(player);
  }
}

async function waitHeroTurn(players, timeout) {
  const deadline = Date.now() + (timeout || 60000);
  while (Date.now() < deadline) {
    for (const player of players) {
      const mine = await player.evaluate("Boolean(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'combat' && lastGameStatePayload.view.current_turn === playerId && lastGameStatePayload.view.legal_actions.includes('end_turn'))");
      if (mine) return player;
    }
    await sleep(200);
  }
  throw new Error("timeout waiting for a hero turn in combat");
}

// Combat layout: the map and the action buttons share the first screen at
// every reference width. Runs in the Phandelver ambush with an Agent DM.
async function runCombat(viewport, mock) {
  const vp = viewport.name;
  const mobile = viewport.mobile;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, guest, players } = room;
  try {
    await host.evaluate("(() => { const s = document.getElementById('dndStarterSetAdventureSelect'); s.value = 'phandelver'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await enableAgentDm(room);
    await host.evaluate("document.getElementById('startBtn').click()");
    // Both heroes cast, so whichever one acts first shows spell cards.
    await chooseHero(host, "cleric", "dwarf");
    await chooseHero(guest, "wizard", "elf");
    await host.waitFor("lastGameStatePayload.view.phase === 'exploration' && lastGameStatePayload.view.history.some((r) => r.kind === 'narration')", "first narration", 30000);

    mock.state.startEncounter = true;
    await say(host, "我们拔剑迎战");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.phase === 'combat' && lastGameStatePayload.view.initiative.length > 0", "combat started", 30000);
    }
    check(vp + " the Agent DM starts the encounter when asked", true);
    const acting = await waitHeroTurn(players);
    await sleep(250);

    for (const [index, player] of players.entries()) {
      const probe = JSON.parse(await player.evaluate(COMBAT_PROBE));
      check(vp + " combat player " + (index + 1) + " keeps the map on the first screen",
        probe.combatColumns && probe.heroesInSurface === 0
        && probe.grid.top >= 0 && probe.grid.bottom <= probe.innerHeight + 1
        && probe.recentInAside === 1 && probe.recentInMain === 0
        && (mobile || probe.sideBySide),
        JSON.stringify(probe));
      check(vp + " combat player " + (index + 1) + " folds the message box and trims the chrome",
        probe.sayOpen !== true && probe.initiativeCount >= 3
        && (mobile ? probe.spellsOpen !== true && probe.initiativeNameVisible === false : probe.initiativeNameVisible === true),
        JSON.stringify(probe));
      const layout = await player.evaluate(layoutProbe);
      check(vp + " combat player " + (index + 1) + " has no horizontal overflow",
        layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
        JSON.stringify(layout));
    }
    for (const [index, player] of players.entries()) {
      const roster = JSON.parse(await player.evaluate(ROSTER_PROBE));
      const shown = roster.hpTexts.map((t) => t.replace(/^❤️\s*/, "")).sort().join(",");
      const wanted = [...roster.expected].sort().join(",");
      const statsOk = roster.statTexts.every((t) => /🛡️/.test(t) && /⚔️/.test(t) && /💥/.test(t) && /📍/.test(t));
      check(vp + " combat player " + (index + 1) + " lists every monster with hit points and combat numbers",
        roster.present && roster.insideAside && roster.beforePanel && roster.monsters >= 2
        && roster.count === roster.monsters && shown === wanted && statsOk
        && !roster.overlap && !roster.overflow,
        JSON.stringify(roster));
      const portraits = JSON.parse(await player.evaluate(PORTRAIT_PROBE));
      check(vp + " combat player " + (index + 1) + " shows loaded monster portraits in the roster and on the map",
        portraits.count === roster.monsters && portraits.loaded === portraits.count
        && portraits.srcs.every((src) => /dnd_monster_[a-z_]+\.jpg/.test(src))
        && portraits.tokenArt.length === portraits.count && portraits.tokenArt.every((bg) => /dnd_monster_/.test(bg)),
        JSON.stringify(portraits));
    }
    await openPanel(acting, "hero");
    const combatHeroPanel = JSON.parse(await acting.evaluate(PANEL_PROBE));
    check(vp + " combat keeps the character cards in the hero panel",
      combatHeroPanel.open && combatHeroPanel.heroes === 2 && combatHeroPanel.heroCompact === true && combatHeroPanel.over === 0,
      JSON.stringify(combatHeroPanel));
    await closePanel(acting);
    const actingProbe = JSON.parse(await acting.evaluate(COMBAT_PROBE));
    // A tall screen shows the whole action panel including End turn; the short
    // 320x568 phone shows the map and the first row, with End turn one short
    // scroll away.
    const tall = actingProbe.innerHeight >= 700;
    check(vp + " the acting hero's buttons sit on the first screen beside or under the map",
      actingProbe.firstRow.top >= 0 && actingProbe.firstRow.bottom <= actingProbe.innerHeight + 1
      && actingProbe.endTurn.top >= 0
      && (tall ? actingProbe.endTurn.bottom <= actingProbe.innerHeight + 1 : actingProbe.endTurn.bottom <= actingProbe.innerHeight * 1.6)
      && actingProbe.labels.includes("↗️ 脱离") && !actingProbe.labels.some((label) => /撤离|撤退/.test(label)),
      JSON.stringify(actingProbe));
    check(vp + " the acting hero's spell cards start " + (mobile ? "closed on a phone" : "open on a wide screen"),
      actingProbe.spellCount > 0 && actingProbe.spellsOpen === !mobile,
      JSON.stringify({ spellCount: actingProbe.spellCount, spellsOpen: actingProbe.spellsOpen }));
    // The rules have no retreat action, so combat must not offer one.
    const noRetreat = await acting.evaluate("JSON.stringify({ legal: lastGameStatePayload.view.legal_actions.filter((a) => /flee|retreat/.test(a)), buttons: Array.from(document.querySelectorAll('.dnd-columns.is-combat > aside button')).map((b) => b.textContent.trim()).filter((t) => /撤退|撤离|retreat/i.test(t)), notes: document.querySelectorAll('.dnd-flee-note').length })");
    check(vp + " combat offers no retreat action or button", /\"legal\":\[\]/.test(noRetreat) && /\"buttons\":\[\]/.test(noRetreat) && /\"notes\":0/.test(noRetreat), noRetreat);
    const combatPlan = JSON.parse(await acting.evaluate(PLAN_PROBE));
    check(vp + " combat runs on the same scene plan with walls, rooms and placed units",
      combatPlan.phase === "combat" && combatPlan.planned && combatPlan.cells === 80 && combatPlan.columns === 10 && combatPlan.buttons === 80
      && combatPlan.walls > 0 && combatPlan.tags.length >= 2 && combatPlan.monsterCells >= 2
      && combatPlan.heroShown === combatPlan.heroExpected && combatPlan.monsterShown === combatPlan.monsterExpected
      && combatPlan.reachable > 0 && !combatPlan.spawnsLeaked
      && combatPlan.artAttr === "1" && /dnd_ambush\.png/.test(combatPlan.artBackground)
      && (mobile ? combatPlan.chipsVisible === 0 : combatPlan.chipsVisible === combatPlan.chips.length),
      JSON.stringify(combatPlan));
    const pick = JSON.parse(await acting.evaluate("(() => { const cell = document.querySelector('.dnd-grid .dnd-cell.is-reachable'); if (!cell) return JSON.stringify({ missing: true }); const at = cell.dataset.dndAt; cell.click(); const selected = document.querySelector('.dnd-grid .dnd-cell.is-selected'); const confirm = Array.from(document.querySelectorAll('.dnd-selection [data-dnd-command]')).find((b) => b.dataset.dndCommand.includes('confirm')); return JSON.stringify({ at, selected: selected ? selected.dataset.dndAt : null, confirm: Boolean(confirm && !confirm.disabled) }); })()"));
    check(vp + " a reachable square on the plan can be picked for movement", pick.selected === pick.at && pick.confirm === true, JSON.stringify(pick));
    await pressEscape(acting);
    await acting.shot(vp + "-11-combat-layout");
    await acting.shotFull(vp + "-15-enemy-roster-full");
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " combat flow has no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.startEncounter = false;
    for (const player of players) await closePlayer(player);
  }
}

// Review barrier: a seat whose hero is down must not be asked to confirm.
const REVIEW_PROBE = `(() => {
  const view = lastGameStatePayload && lastGameStatePayload.view;
  if (!view) return JSON.stringify({ missing: true });
  const mine = (view.heroes || []).find((h) => h.id === playerId) || null;
  const surface = document.getElementById('dndSurface');
  const nextButtons = Array.from(document.querySelectorAll('[data-dnd-command]')).filter((n) => n.dataset.dndCommand.includes('"next_round"'));
  const people = surface.querySelector('.dnd-review .dnd-people');
  return JSON.stringify({
    you: playerId,
    phase: view.phase,
    heroDown: Boolean(mine && (mine.dead || mine.hp === 0)),
    hp: mine ? mine.hp : null,
    ready: view.ready || [],
    autoReady: view.auto_ready || [],
    fallback: view.confirm_fallback || null,
    panelText: (surface.querySelector('.dnd-review') || {}).textContent || '',
    legal: view.legal_actions || [],
    needsAction: document.body.classList.contains('dnd-needs-action'),
    nextRoundButtons: nextButtons.filter((n) => !n.disabled).length,
    subtitle: (surface.querySelector('.dnd-status-sub') || {}).textContent || '',
    autoNote: /已自动确认/.test(surface.textContent || ''),
    people: people ? people.textContent : '',
  });
})()`;

// Review: the Agent DM kills one hero, the round ends, and the downed seat
// must already be confirmed while the living seat still presses Next Round.
async function runReview(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, guest, players } = room;
  try {
    await host.evaluate("(() => { const s = document.getElementById('dndStarterSetAdventureSelect'); s.value = 'phandelver'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await enableAgentDm(room);
    await host.evaluate("document.getElementById('startBtn').click()");
    await chooseHero(host, "cleric", "dwarf");
    await chooseHero(guest, "wizard", "elf");
    await host.waitFor("lastGameStatePayload.view.phase === 'exploration' && lastGameStatePayload.view.history.some((r) => r.kind === 'narration')", "first narration", 30000);
    mock.state.startEncounter = true;
    mock.state.downHero = true;
    mock.state.downed = false;
    await say(host, "我们拔剑迎战");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.phase === 'combat' && lastGameStatePayload.view.initiative.length > 0", "combat started", 30000);
    }
    const deadline = Date.now() + 90000;
    let phase = "";
    while (Date.now() < deadline) {
      phase = await host.evaluate("lastGameStatePayload && lastGameStatePayload.view ? lastGameStatePayload.view.phase : ''");
      if (phase === "round_review" || phase === "encounter_review") break;
      for (const player of players) {
        const canEnd = await player.evaluate("Boolean(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'combat' && lastGameStatePayload.view.current_turn === playerId && lastGameStatePayload.view.legal_actions.includes('end_turn'))");
        if (canEnd) {
          await player.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((n) => n.dataset.dndCommand.includes('\"end_turn\"') && !n.disabled); if (!b) throw new Error('end turn button missing'); b.click(); })()");
          await sleep(250);
        }
      }
      await sleep(250);
    }
    check(vp + " review: the round pauses on a review", phase === "round_review", phase);
    await sleep(400);
    const seats = [];
    for (const player of players) seats.push({ player, ...JSON.parse(await player.evaluate(REVIEW_PROBE)) });
    const downSeat = seats.find((seat) => seat.heroDown);
    const liveSeat = seats.find((seat) => !seat.heroDown);
    check(vp + " review: one hero is down and the other is alive", Boolean(downSeat) && Boolean(liveSeat),
      JSON.stringify(seats.map((seat) => ({ you: seat.you, hp: seat.hp, phase: seat.phase }))));
    if (downSeat && liveSeat) {
      const brief = (seat) => JSON.stringify({ you: seat.you, phase: seat.phase, hp: seat.hp, ready: seat.ready, autoReady: seat.autoReady,
        legal: seat.legal, needsAction: seat.needsAction, nextRoundButtons: seat.nextRoundButtons, subtitle: seat.subtitle,
        autoNote: seat.autoNote, people: seat.people });
      check(vp + " review: the downed hero's seat is confirmed without being asked",
        downSeat.autoReady.includes(downSeat.you) && !downSeat.legal.includes("next_round")
        && downSeat.nextRoundButtons === 0 && downSeat.needsAction === false
        && /无需确认/.test(downSeat.subtitle) && downSeat.autoNote && /自动/.test(downSeat.people),
        brief(downSeat));
      check(vp + " review: the living seat still presses Next Round",
        liveSeat.legal.includes("next_round") && liveSeat.nextRoundButtons === 1 && liveSeat.needsAction === true
        && /请确认后继续/.test(liveSeat.subtitle),
        brief(liveSeat));
      for (const [index, seat] of seats.entries()) {
        const layout = await seat.player.evaluate(layoutProbe);
        check(vp + " review: seat " + (index + 1) + " has no horizontal overflow",
          layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
          JSON.stringify(layout));
      }
      await downSeat.player.shotFull(vp + "-12-review-auto-ready-full");
      await liveSeat.player.shotFull(vp + "-13-review-live-seat-full");
      await liveSeat.player.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((n) => n.dataset.dndCommand.includes('\"next_round\"') && !n.disabled); if (!b) throw new Error('next round button missing'); b.click(); })()");
      await liveSeat.player.waitFor("lastGameStatePayload.view.phase === 'combat' && lastGameStatePayload.view.round >= 2", "next round started", 20000);
      check(vp + " review: the round moves on without the downed seat confirming", true);
    }
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " review flow has no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.startEncounter = false;
    mock.state.downHero = false;
    for (const player of players) await closePlayer(player);
  }
}

// Review fallback: when every hero is down and the Agent DM holds no seat, one
// seat stays unconfirmed so the table can move on, and it is told why.
async function runReviewFallback(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, guest, players } = room;
  const brief = (seat) => JSON.stringify({ you: seat.you, phase: seat.phase, hp: seat.hp, ready: seat.ready, autoReady: seat.autoReady,
    fallback: seat.fallback, legal: seat.legal, needsAction: seat.needsAction, nextRoundButtons: seat.nextRoundButtons,
    subtitle: seat.subtitle, autoNote: seat.autoNote });
  try {
    await host.evaluate("(() => { const s = document.getElementById('dndStarterSetAdventureSelect'); s.value = 'phandelver'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await enableAgentDm(room);
    await host.evaluate("document.getElementById('startBtn').click()");
    await chooseHero(host, "cleric", "dwarf");
    await chooseHero(guest, "wizard", "elf");
    await host.waitFor("lastGameStatePayload.view.phase === 'exploration' && lastGameStatePayload.view.history.some((r) => r.kind === 'narration')", "first narration", 30000);
    mock.state.startEncounter = true;
    mock.state.downAll = true;
    await say(host, "我们拔剑迎战");
    try {
      // The first monster turn can wipe the party before a slow page renders
      // the fight, so "started" also covers the review phases it lands in.
      for (const player of players) {
        await player.waitFor("(() => { const v = lastGameStatePayload && lastGameStatePayload.view; if (!v) return false; if (v.phase === 'combat') return (v.initiative || []).length > 0; return v.phase === 'round_review' || v.phase === 'encounter_review'; })()", "combat started", 30000);
      }
    } catch (error) {
      const dump = await Promise.all(players.map((player) => player.evaluate("JSON.stringify({ connected: socket.connected, phase: lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase, init: lastGameStatePayload && lastGameStatePayload.view && (lastGameStatePayload.view.initiative || []).length, round: lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.round, monsters: lastGameStatePayload && lastGameStatePayload.view && (lastGameStatePayload.view.monsters || []).length, hp: lastGameStatePayload && lastGameStatePayload.view && (lastGameStatePayload.view.heroes || []).map((h) => h.hp), lastLog: lastGameStatePayload && lastGameStatePayload.view && (lastGameStatePayload.view.history || []).slice(-3).map((r) => r.text) })").catch((e) => "dump failed: " + e.message)));
      throw new Error(error.message + " | " + dump.join(" || ") + " | mock calls: " + mock.state.calls.length + " | errors: " + JSON.stringify(players.map((p) => p.errors)));
    }
    const deadline = Date.now() + 90000;
    let phase = "";
    while (Date.now() < deadline) {
      phase = await host.evaluate("lastGameStatePayload && lastGameStatePayload.view ? lastGameStatePayload.view.phase : ''");
      if (phase === "round_review" || phase === "encounter_review") break;
      for (const player of players) {
        const canEnd = await player.evaluate("Boolean(lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'combat' && lastGameStatePayload.view.current_turn === playerId && lastGameStatePayload.view.legal_actions.includes('end_turn'))");
        if (canEnd) {
          await player.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((n) => n.dataset.dndCommand.includes('end_turn') && !n.disabled); if (!b) throw new Error('end turn button missing'); b.click(); })()");
          await sleep(250);
        }
      }
      await sleep(250);
    }
    check(vp + " fallback: the whole party is down and the table reviews the defeat", phase === "encounter_review", phase);
    await sleep(400);
    const seats = [];
    for (const player of players) seats.push({ player, ...JSON.parse(await player.evaluate(REVIEW_PROBE)) });
    const kept = seats.find((seat) => seat.legal.includes("next_round"));
    const autoSeat = seats.find((seat) => !seat.legal.includes("next_round"));
    check(vp + " fallback: exactly one seat stays unconfirmed", Boolean(kept) && Boolean(autoSeat),
      JSON.stringify(seats.map((seat) => ({ you: seat.you, hp: seat.hp, phase: seat.phase, legal: seat.legal }))));
    if (kept && autoSeat) {
      check(vp + " fallback: the kept seat is told why it still confirms",
        kept.fallback === kept.you && kept.heroDown && kept.nextRoundButtons === 1
        && /其他席位都无法行动/.test(kept.subtitle) && /其他席位都无法行动，需要你确认后继续/.test(kept.panelText),
        brief(kept));
      check(vp + " fallback: the other seat is confirmed automatically",
        autoSeat.autoReady.includes(autoSeat.you) && autoSeat.nextRoundButtons === 0 && autoSeat.needsAction === false
        && /无需确认/.test(autoSeat.subtitle) && autoSeat.autoNote,
        brief(autoSeat));
      const layout = await kept.player.evaluate(layoutProbe);
      check(vp + " fallback: the kept seat has no horizontal overflow",
        layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
        JSON.stringify(layout));
      await kept.player.shotFull(vp + "-14-review-fallback-full");
      await kept.player.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((n) => n.dataset.dndCommand.includes('next_round') && !n.disabled); if (!b) throw new Error('next round button missing'); b.click(); })()");
      await kept.player.waitFor("lastGameStatePayload.view.game_over === true", "game over", 20000);
      check(vp + " fallback: confirming ends the adventure", true);
    }
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " fallback flow has no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.startEncounter = false;
    mock.state.downAll = false;
    for (const player of players) await closePlayer(player);
  }
}

async function runBlockedFlow(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, guest, players } = room;
  try {
    await enableAgentDm(room);
    await host.evaluate("document.getElementById('startBtn').click()");
    await chooseHero(host, "fighter", "human");
    await chooseHero(guest, "cleric", "dwarf");
    await host.waitFor("lastGameStatePayload.view.phase === 'exploration' && lastGameStatePayload.view.history.some((r) => r.kind === 'narration')", "first narration", 30000);

    mock.state.failAll = true;
    await say(host, "我们出发吧");
    await host.waitFor("!document.getElementById('agentMask').classList.contains('hidden')", "agent mask", 60000);
    const mask = await host.evaluate("JSON.stringify({ title: document.getElementById('agentMaskTitle').textContent, message: document.getElementById('agentMaskMessage').textContent, removeHidden: document.getElementById('agentRemoveBtn').classList.contains('hidden') })");
    check(vp + " a failed Agent call pauses the table with a mask", /paused/i.test(mask) && /\"removeHidden\":true/.test(mask), mask);
    await host.shot(vp + "-6-agent-paused");

    mock.state.failAll = false;
    await host.evaluate("document.getElementById('agentRetryBtn').click()");
    await host.waitFor("document.getElementById('agentMask').classList.contains('hidden') && lastGameStatePayload.view.history.filter((r) => r.kind === 'narration').length >= 2", "retry recovered", 60000);
    check(vp + " Retry resumes the Agent DM", true);
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " no page errors in the blocked flow", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.failAll = false;
    for (const player of players) await closePlayer(player);
  }
}

async function runUnconfiguredFlow(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: false });
  const { host, players } = room;
  try {
    await host.evaluate("(() => { const s = document.getElementById('dndStarterSetDmSelect'); s.value = 'agent'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await host.waitFor("/Settings/.test(document.getElementById('dndStarterSetDmHint').textContent)", "settings prompt", 15000);
    const visible = await host.evaluate("(() => { const b = document.getElementById('dndStarterSetAgentSettingsBtn'); return !b.hidden && b.getClientRects().length > 0; })()");
    check(vp + " unconfigured host is told to save Agent settings", visible === true);
    const blocked = JSON.parse(await host.evaluate("JSON.stringify({ disabled: document.getElementById('startBtn').disabled, reason: typeof getRoomStartReason === 'function' ? getRoomStartReason() : null, status: (document.getElementById('roomActionStatus') || {}).textContent || '' })"));
    check(vp + " Start is held back with a clear reason until Agent settings exist",
      blocked.disabled === true && /Agent settings/i.test(blocked.reason || "") && /Agent settings/i.test(blocked.status),
      JSON.stringify(blocked));
    await host.shot(vp + "-7-agent-settings-prompt");
  } finally {
    for (const player of players) await closePlayer(player);
  }
}

// Special options: gold-bordered class features and spells, plus the skill,
// feature and spell rows on every character card.
async function runFeatures(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, guest, players } = room;
  try {
    await host.evaluate("(() => { const s = document.getElementById('dndStarterSetAdventureSelect'); s.value = 'phandelver'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await enableAgentDm(room);
    await host.evaluate("document.getElementById('startBtn').click()");
    await host.waitFor("document.querySelectorAll('.dnd-class .dnd-class-kit').length >= 8", "class cards with kits", 20000);
    const kits = JSON.parse(await host.evaluate("JSON.stringify(Array.from(document.querySelectorAll('.dnd-class')).map((c) => ({ name: (c.querySelector('strong') || {}).textContent || '', kits: Array.from(c.querySelectorAll('.dnd-class-kit')).map((k) => k.textContent.trim()) })))"));
    check(vp + " class cards list skills, features and spells",
      kits.length === 4 && kits.every((k) => k.kits.length >= 2 && k.kits.every((t) => t.length > 4)) && kits.some((k) => k.kits.length === 3),
      JSON.stringify(kits));
    await chooseHero(host, "fighter", "human");
    await chooseHero(guest, "cleric", "dwarf");
    await host.waitFor("lastGameStatePayload.view.phase === 'exploration' && lastGameStatePayload.view.history.some((r) => r.kind === 'narration')", "first narration", 30000);
    const chips = JSON.parse(await host.evaluate("JSON.stringify(Array.from(document.querySelectorAll('.dnd-chip')).map((b) => ({ text: b.textContent.trim(), special: b.classList.contains('dnd-special'), gold: getComputedStyle(b).borderTopColor })))"));
    check(vp + " exploration marks the fighter's Second Wind with a gold border",
      chips.some((c) => /回气/.test(c.text) && c.special && c.gold === "rgb(184, 137, 47)")
      && chips.some((c) => /短休|药水/.test(c.text) && !c.special),
      JSON.stringify(chips));

    mock.state.startEncounter = true;
    await say(host, "我们拔剑迎战");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.phase === 'combat' && lastGameStatePayload.view.initiative.length > 0", "combat started", 30000);
    }
    const acting = await waitHeroTurn(players);
    await sleep(250);
    await openPanel(acting, "hero");
    const probe = JSON.parse(await acting.evaluate(SPECIAL_PROBE));
    const gold = "rgb(184, 137, 47)";
    const specials = probe.buttons.filter((b) => b.special);
    const plain = probe.buttons.filter((b) => !b.special && !b.pressed);
    check(vp + " class options carry a gold border and universal actions do not",
      specials.length >= 1 && specials.every((b) => b.gold === gold) && plain.every((b) => b.gold !== gold)
      && plain.some((b) => /闪避|疾走|脱离/.test(b.text)) && !plain.some((b) => /回气|动作如潮|狡猾/.test(b.text))
      && probe.buttons.filter((b) => b.spell).every((b) => b.special)
      && probe.buttons.every((b) => !b.tag || (b.special && /回气|动作如潮|狡猾/.test(b.text)))
      && (probe.actorClass !== "fighter" || specials.some((b) => /回气/.test(b.text) && b.tag)),
      JSON.stringify({ actorClass: probe.actorClass, buttons: probe.buttons }));
    const fighterCard = probe.cards.find((c) => c.cls === "fighter");
    const casterCard = probe.cards.find((c) => c.cls === "cleric");
    check(vp + " every character card lists skills, features and spells",
      probe.cards.length === 2 && probe.cards.every((c) => c.rows.includes("技能") && c.skills >= 2 && !c.overflow)
      && fighterCard && fighterCard.rows.includes("特性") && fighterCard.features >= 1 && fighterCard.labels.some((t) => /回气/.test(t))
      && casterCard && casterCard.rows.includes("法术") && casterCard.labels.some((t) => /治疗伤势/.test(t)),
      JSON.stringify(probe.cards));
    await closePanel(acting);
    const layout = await acting.evaluate(layoutProbe);
    check(vp + " special options flow has no horizontal overflow",
      layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
      JSON.stringify(layout));
    await acting.shotFull(vp + "-16-special-options-full");
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " special options flow has no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.startEncounter = false;
    for (const player of players) await closePlayer(player);
  }
}

// A human-DM table needs 3-5 seats, so this joins a second adventurer to
// the two-player room opened by openRoom.
async function joinExtraPlayer(room, viewport, name) {
  const player = await openPlayer(room.players.length, viewport, null);
  const ready = "typeof roomSessionReady !== 'undefined' && roomSessionReady && typeof isGameAssetsLoaded === 'function' && isGameAssetsLoaded('dnd_starter_set')";
  await player.evaluate("void socket.emit('room:join', { room_id: " + JSON.stringify(room.roomId) + ", name: " + JSON.stringify(name) + " })");
  await waitRoomReady(player, ready, "extra player room");
  const count = room.players.length + 1;
  for (const seat of room.players.concat([player])) {
    await seat.waitFor("currentRoomState && currentRoomState.players && currentRoomState.players.length === " + count, "full table", 45000);
  }
  const isReady = await player.evaluate("Boolean((currentRoomState.players.find((p) => p.player_id === playerId) || {}).ready)");
  if (!isReady) {
    await player.evaluate("void socket.emit('room:ready', { room_id: " + JSON.stringify(room.roomId) + ", ready: true })");
  }
  return player;
}

// Human DM panel: a scene is resolved by peace or victory only, so the
// ruling panel must not offer a retreat ruling and must stay inside the
// viewport at every reference width.
const RULING_PROBE = `(() => {
  const panel = document.querySelector('details[data-dnd-detail="ruling"]');
  if (!panel) return JSON.stringify({ present: false });
  panel.open = true;
  const buttons = Array.from(panel.querySelectorAll('button'));
  const labels = buttons.map((b) => b.textContent.trim());
  const inner = window.innerWidth;
  const over = Array.from(panel.querySelectorAll('button, input, textarea, select')).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && (r.right > inner + 1 || r.left < -1);
  }).length;
  const right = Math.round(panel.getBoundingClientRect().right);
  return JSON.stringify({
    present: true,
    peace: labels.includes("和平解决"),
    victory: labels.includes("判定胜利"),
    resolve: Array.from(panel.querySelectorAll("button[data-dnd-pick]")).filter((b) => /"type":"resolve"/.test(b.dataset.dndPick || "")).length,
    retreat: labels.filter((t) => /撤回据点|撤退|retreat/i.test(t)),
    over,
    right,
    inner,
  });
})()`;

async function runRuling(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: false });
  const { host, guest } = room;
  let players = room.players;
  try {
    const third = await joinExtraPlayer(room, viewport, "Cy");
    players = room.players.concat([third]);
    await host.waitFor("!document.getElementById('startBtn').disabled", "start enabled", 45000);
    await host.evaluate("document.getElementById('startBtn').click()");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload && lastGameStatePayload.view && lastGameStatePayload.view.phase === 'setup'", "setup", 25000);
    }
    const dmView = await host.evaluate("JSON.stringify({ dm: lastGameStatePayload.view.is_dm, players: lastGameStatePayload.view.players.length })");
    check(vp + " a human DM table starts with one DM and two adventurers",
      /\"dm\":true/.test(dmView) && /\"players\":3/.test(dmView), dmView);
    await chooseHero(guest, "fighter", "human");
    await chooseHero(third, "cleric", "dwarf");
    await host.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((n) => /Ready/.test(n.textContent)); if (!b) throw new Error('dm ready button missing'); b.click(); })()");
    await host.waitFor("lastGameStatePayload.view.phase === 'exploration'", "exploration", 30000);
    const probe = JSON.parse(await host.evaluate(RULING_PROBE));
    check(vp + " the DM ruling panel resolves a scene by peace or victory and offers no retreat ruling",
      probe.present && probe.peace && probe.victory && probe.resolve === 2 && probe.retreat.length === 0
      && probe.over === 0 && probe.right <= probe.inner + 1,
      JSON.stringify(probe));
    const guestPanels = await guest.evaluate("JSON.stringify(Array.from(document.querySelectorAll('details[data-dnd-detail]')).map((d) => d.dataset.dndDetail))");
    check(vp + " adventurers never see the DM ruling or item panels", !/ruling|items/.test(guestPanels), guestPanels);
    // The DM registers a plot item; every adventurer finds it in the inventory.
    const itemForm = JSON.parse(await host.evaluate(`(() => {
      const box = document.querySelector('details[data-dnd-detail="items"]');
      if (!box) return JSON.stringify({ present: false });
      box.open = true;
      const name = document.getElementById('dndItemName'), text = document.getElementById('dndItemText');
      name.value = '铜钥匙'; name.dispatchEvent(new Event('input', { bubbles: true }));
      text.value = '酒窖铁门的钥匙，柄上刻着一只乌鸦。'; text.dispatchEvent(new Event('input', { bubbles: true }));
      const submit = Array.from(box.querySelectorAll('button')).find((n) => /登记物品/.test(n.textContent));
      if (!submit || submit.disabled) return JSON.stringify({ present: true, submit: false });
      submit.click();
      return JSON.stringify({ present: true, submit: true });
    })()`));
    await guest.waitFor("lastGameStatePayload.view.items.some((row) => row.name === '铜钥匙')", "guest sees the item", 15000);
    await openPanel(guest, "items");
    const guestItems = JSON.parse(await guest.evaluate(PANEL_PROBE));
    check(vp + " a human DM registers an item and adventurers see it in the inventory panel",
      itemForm.present && itemForm.submit && guestItems.open && guestItems.itemNames.some((n) => /铜钥匙/.test(n))
      && /乌鸦/.test(guestItems.text) && guestItems.over === 0,
      JSON.stringify({ itemForm, guestItems }));
    await guest.shot(vp + "-19b-dm-item");
    await closePanel(guest);
    const layout = await host.evaluate(layoutProbe);
    check(vp + " the open DM ruling panel has no horizontal overflow",
      layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
      JSON.stringify(layout));
    await host.shot(vp + "-19-dm-ruling");
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " ruling flow has no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    for (const player of players) await closePlayer(player);
  }
}

// Auto-battle: one tap hands this seat's hero to the rules engine for the
// encounter, and a second tap gives control back.
const AUTO_PROBE = `(() => {
  const view = lastGameStatePayload && lastGameStatePayload.view;
  const surface = document.getElementById('dndSurface');
  const aside = surface.querySelector('.dnd-columns > aside');
  const toggle = aside ? aside.querySelector('.dnd-auto-row .dnd-auto') : null;
  const you = view && view.you;
  return JSON.stringify({
    phase: view && view.phase, you, turn: view && view.current_turn, windowId: view && view.window_id,
    on: Boolean(view && (view.auto_battle || []).includes(you)),
    legal: view ? view.legal_actions.includes('auto_battle') : false,
    present: Boolean(toggle), enabled: Boolean(toggle && !toggle.disabled),
    label: toggle ? toggle.textContent.trim() : null,
    pressed: toggle ? toggle.getAttribute('aria-pressed') : null,
    command: toggle ? toggle.dataset.dndCommand : null,
    heroTagged: Array.from(document.querySelectorAll('#dndDialogBody .dnd-hero')).some((el) => /自动战斗中/.test(el.textContent)),
    log: view ? view.history.filter((row) => row.actors.includes(you)).slice(-6).map((row) => row.text) : [],
  });
})()`;

async function runAuto(viewport, mock) {
  const vp = viewport.name;
  const room = await openRoom(viewport, mock, { withAgent: true });
  const { host, guest, players } = room;
  const confirmReview = async () => {
    for (const player of players) {
      const phase = await player.evaluate("lastGameStatePayload && lastGameStatePayload.view.phase");
      if (phase !== "round_review") continue;
      await player.evaluate("(() => { const b = Array.from(document.querySelectorAll('[data-dnd-command]')).find((n) => n.dataset.dndCommand.includes('next_round')); if (b && !b.disabled) b.click(); })()");
    }
  };
  try {
    await host.evaluate("(() => { const s = document.getElementById('dndStarterSetAdventureSelect'); s.value = 'phandelver'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await enableAgentDm(room);
    await host.evaluate("document.getElementById('startBtn').click()");
    await chooseHero(host, "fighter", "human");
    await chooseHero(guest, "cleric", "dwarf");
    await host.waitFor("lastGameStatePayload.view.phase === 'exploration' && lastGameStatePayload.view.history.some((r) => r.kind === 'narration')", "first narration", 30000);
    mock.state.startEncounter = true;
    await say(host, "我们拔剑迎战");
    for (const player of players) {
      await player.waitFor("lastGameStatePayload.view.phase === 'combat' && lastGameStatePayload.view.initiative.length > 0", "combat started", 30000);
    }
    const acting = await waitHeroTurn(players);
    await sleep(250);
    const before = JSON.parse(await acting.evaluate(AUTO_PROBE));
    check(vp + " auto-battle toggle sits in the hero action panel before the fight is handed over",
      before.present && before.enabled && before.legal && !before.on && before.label === "🤖 自动战斗"
      && before.pressed === "false" && /auto_battle/.test(before.command || ""),
      JSON.stringify(before));
    await acting.evaluate("document.querySelector('.dnd-columns > aside .dnd-auto-row .dnd-auto').click()");
    await acting.waitFor("lastGameStatePayload.view.auto_battle.includes(lastGameStatePayload.view.you)", "auto-battle on", 20000);
    await openPanel(acting, "hero");
    const on = JSON.parse(await acting.evaluate(AUTO_PROBE));
    check(vp + " one tap plays the hero's turn and marks the seat as automatic",
      on.on && on.turn !== on.you && on.windowId > before.windowId && on.heroTagged
      && on.log.some((text) => /结束回合/.test(text)),
      JSON.stringify(on));
    await closePanel(acting);
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await confirmReview();
      const ready = await acting.evaluate("Boolean(lastGameStatePayload && lastGameStatePayload.view.phase === 'combat' && document.querySelector('.dnd-columns > aside .dnd-auto-row .dnd-auto'))");
      if (ready) break;
      await sleep(400);
    }
    await acting.waitFor("lastGameStatePayload.view.phase === 'combat' && document.querySelector('.dnd-columns > aside .dnd-auto-row .dnd-auto') && !document.querySelector('.dnd-columns > aside .dnd-auto-row .dnd-auto').disabled", "toggle back in combat", 25000);
    await acting.evaluate("document.querySelector('.dnd-columns > aside .dnd-auto-row .dnd-auto').click()");
    await acting.waitFor("!lastGameStatePayload.view.auto_battle.includes(lastGameStatePayload.view.you)", "auto-battle off", 20000);
    const off = JSON.parse(await acting.evaluate(AUTO_PROBE));
    check(vp + " tapping again hands control back to the player",
      !off.on && off.enabled && off.label === "🤖 自动战斗" && off.pressed === "false",
      JSON.stringify(off));
    const layout = await acting.evaluate(layoutProbe);
    check(vp + " auto-battle flow has no horizontal overflow",
      layout.docWidth <= layout.inner + 1 && layout.left >= -1 && layout.right <= layout.inner + 1 && layout.bad.length === 0,
      JSON.stringify(layout));
    await acting.shot(vp + "-20-auto-battle");
    const errorCount = players.reduce((sum, player) => sum + player.errors.length, 0);
    check(vp + " auto-battle flow has no page errors", errorCount === 0, players.flatMap((player) => player.errors).slice(0, 3).join(" | "));
  } finally {
    mock.state.startEncounter = false;
    for (const player of players) await closePlayer(player);
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const mock = await startMockAgent();
  console.log("mock agent on http://127.0.0.1:" + mock.port + "/v1");
  let failure = null;
  try {
    for (const viewport of VIEWPORTS) {
      if (wants("main")) await runViewport(viewport, mock);
      if (wants("phandelver")) await runPhandelver(viewport, mock);
      if (wants("plans")) await runPlans(viewport, mock);
      if (wants("combat")) await runCombat(viewport, mock);
      if (wants("review")) await runReview(viewport, mock);
      if (wants("features")) await runFeatures(viewport, mock);
      if (wants("ruling")) await runRuling(viewport, mock);
      if (wants("auto")) await runAuto(viewport, mock);
    }
    const blockedViewport = VIEWPORTS.find((vp) => vp.name === "1024") || VIEWPORTS[0];
    if (blockedViewport && wants("blocked")) await runBlockedFlow(blockedViewport, mock);
    const unconfiguredViewport = VIEWPORTS.find((vp) => vp.name === "390") || VIEWPORTS[0];
    if (unconfiguredViewport && wants("unconfigured")) await runUnconfiguredFlow(unconfiguredViewport, mock);
    const fallbackViewport = VIEWPORTS.find((vp) => vp.name === "390") || VIEWPORTS[0];
    if (fallbackViewport && wants("fallback")) await runReviewFallback(fallbackViewport, mock);
  } catch (error) {
    failure = error;
    console.error("ERROR", error && error.stack ? error.stack : error);
  } finally {
    mock.server.close();
    for (const child of launched) child.kill();
  }
  const failed = results.filter((entry) => !entry.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log("failed:", failed.map((entry) => entry.name).join(" ; "));
    process.exitCode = 1;
  }
  if (failure) process.exitCode = 1;
  // Leave even when a keep-alive socket to the mock agent is still open.
  process.exit(process.exitCode || 0);
}

main();
