"use strict";
// Generates the annotated phone screenshots that the Help of Azul: Stained Glass of Sintra
// points at. Needs Node 22+, a Chrome binary and a running server:
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node scripts/gen_azul_sintra_help_figures.cjs
//
// Writes static/games/azul_sintra_help_market.png, azul_sintra_help_palace.png and
// azul_sintra_help_players.png. The images carry numbers only, which match the ordered
// lists in the Help, so both languages share them.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:8791";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "static", "games");
const WIDTH = 390;
const HEIGHT = 844;
const GUTTER = 30;
const INK = "#0f172a";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "sintra-chrome-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const child = spawn(CHROME, [
    "--headless=new",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + profile,
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1280,900",
    "about:blank",
  ], { stdio: ["ignore", "ignore", "ignore"] });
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
    let nextId = 1;
    const client = {
      send(method, params) {
        return new Promise((ok, fail) => {
          const id = nextId++;
          pending.set(id, { ok: ok, fail: fail, method: method });
          ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
        });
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
      }
    });
  });
}

const RECT = "const rect = (n) => { if (!n) return null; const b = n.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };";
const VIEW = "(() => { const v = window.azulSintraDebug.getView(); const me = v.players.find((p) => p.player_id === v.you); return { phase: v.phase, turn: v.current_turn, you: v.you, legal: v.legal_actions, glazier: me.glazier, placed: me.strips.some((s) => s.panes.some((p) => p !== null)), window: me.windows.some((w) => w[0] !== null) }; })()";
const MY_TURN = "(() => { const v = window.azulSintraDebug.getView(); return v.current_turn === v.you && v.legal_actions.indexOf('take_panes') >= 0; })()";
const TURN_DONE = "(() => { const v = window.azulSintraDebug.getView(); return v.current_turn !== v.you || v.phase !== 'drafting'; })()";
const CHOOSE = "(() => { const v = window.azulSintraDebug.getView(); const me = v.players.find((p) => p.player_id === v.you); const free = (slot, color) => slot.pattern.filter((space, k) => slot.panes[k] === null && (space === color || space === 'joker')).length; const sources = []; v.factories.forEach((factory, index) => { if (factory.length) sources.push({ type: 'factory', index: index, tiles: factory }); }); sources.push({ type: 'center', index: null, tiles: v.center }); let best = null; sources.forEach((source) => { v.colors.forEach((color) => { const count = source.tiles.filter((tile) => tile === color).length; if (!count) return; me.strips.forEach((slot, index) => { if (slot.removed || index < me.glazier) return; const f = free(slot, color); if (!f) return; const placed = Math.min(f, count); const broken = count - placed; const filled = slot.panes.filter((pane) => pane !== null).length; const completes = filled + placed === slot.pattern.length; const score = placed * 10 - broken * 6 + (completes ? 5 : 0) + filled - (source.type === 'center' && v.center_token ? 2 : 0); if (!best || score > best.score) best = { type: source.type, index: source.index, color: color, slot: index, score: score }; }); }); }); if (!best) { const source = sources[0]; best = { type: source.type, index: source.index, color: source.tiles[0], slot: -1, score: 0 }; } return best; })()";
const MARKET_RECTS = "(() => { " + RECT + " return { status: rect(document.getElementById('azulSintraStatus')), factories: rect(document.getElementById('azulSintraFactories')), center: rect(document.getElementById('azulSintraCenter')), action: rect(document.getElementById('azulSintraAction')) }; })()";
const PLAYER_RECTS = "(() => { " + RECT + " return { status: rect(document.getElementById('azulSintraStatus')), broken: rect(document.querySelector('#azulSintraBroken .sintra-broken-mini')), opponent: rect(document.querySelector('#azulSintraSide .sintra-opp')), log: rect(document.getElementById('azulSintraLogBtn')), side: rect(document.getElementById('azulSintraSide')) }; })()";
const palaceRects = (glazier) => "(() => { " + RECT + " const cols = Array.from(document.querySelectorAll('#azulSintraGrid .sintra-col[data-slot]')); const pawn = document.querySelector('#azulSintraGrid .sintra-pawn'); const pawnCol = pawn ? pawn.closest('.sintra-col') : null; const winCol = cols[5]; let stripIndex = Math.max(2, " + glazier + "); if (stripIndex === 5) stripIndex = 4; const stripCol = cols[stripIndex]; const iconCol = cols.find((c) => c !== pawnCol && c !== stripCol && c.querySelector('.sintra-mini-icon')) || cols[0]; const empty = winCol.querySelector('.sintra-space.is-empty') || document.querySelector('#azulSintraGrid .sintra-space.is-empty'); const filledCol = cols.find((c) => c !== stripCol && c !== winCol && c.querySelector('.sintra-space.is-filled')); const filled = (filledCol || document).querySelector('.sintra-space.is-filled'); return { status: rect(document.getElementById('azulSintraStatus')), body: rect(document.getElementById('azulSintraPalaceBody')), grid: rect(document.getElementById('azulSintraGrid')), pawn: rect(pawn), icon: rect(iconCol.querySelector('.sintra-mini-icon')), strip: rect(stripCol.querySelector('.sintra-strip')), empty: rect(empty), filled: rect(filled), window: rect(winCol.querySelector('.sintra-window')), value: rect(winCol.querySelector('.sintra-value')), ornament: rect(document.querySelector('#azulSintraGrid .sintra-ornament-mark')) }; })()";

const STYLE = "<style>html,body{margin:0;background:#fff}img{position:absolute;left:0;top:0}.badge{position:absolute;width:22px;height:22px;border-radius:50%;background:" + INK + ";color:#fff;font:700 13px/22px Arial,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff}</style>";

function box(r, dx, dy, radius) {
  const x = r.l + dx;
  const y = r.t + dy;
  return "<rect x='" + x + "' y='" + y + "' width='" + r.w + "' height='" + r.h + "' rx='" + radius + "' fill='none' stroke='#fff' stroke-width='4'/>"
    + "<rect x='" + x + "' y='" + y + "' width='" + r.w + "' height='" + r.h + "' rx='" + radius + "' fill='none' stroke='" + INK + "' stroke-width='2'/>";
}

function leader(x1, y1, x2, y2) {
  return "<line x1='" + x1 + "' y1='" + y1 + "' x2='" + x2 + "' y2='" + y2 + "' stroke='#fff' stroke-width='4'/>"
    + "<line x1='" + x1 + "' y1='" + y1 + "' x2='" + x2 + "' y2='" + y2 + "' stroke='" + INK + "' stroke-width='2'/>"
    + "<circle cx='" + x2 + "' cy='" + y2 + "' r='3' fill='" + INK + "' stroke='#fff' stroke-width='1'/>";
}

function figure(shot, width, height, shapes, badges, imgLeft, imgWidth) {
  const html = "<!doctype html><meta charset='utf-8'>" + STYLE
    + "<div style='position:relative;width:" + width + "px;height:" + height + "px;overflow:hidden;background:#fff'>"
    + "<img id='shot' src='data:image/png;base64," + shot + "' style='left:" + imgLeft + "px;width:" + imgWidth + "px;height:" + height + "px'>"
    + "<svg width='" + width + "' height='" + height + "' style='position:absolute;left:0;top:0'>" + shapes + "</svg>"
    + badges.map((b) => "<span class='badge' style='left:" + (b.x - 11) + "px;top:" + (b.y - 11) + "px'>" + b.n + "</span>").join("")
    + "</div>";
  return { width: width, height: height, html: html };
}

// Numbers sit in a gutter on the left, one per region.
function gutterFigure(shot, clip, regions, extra) {
  const dx = GUTTER - clip.x;
  const dy = -clip.y;
  let shapes = "";
  const badges = [];
  regions.forEach((region, index) => {
    shapes += box(region, dx, dy, 8);
    badges.push({ n: index + 1, x: 15, y: region.t + dy + region.h / 2 });
  });
  if (extra) {
    shapes += box(extra, dx, dy, 8);
    badges.push({ n: regions.length + 1, x: extra.l + dx - 17, y: extra.t + dy + extra.h / 2 });
  }
  return figure(shot, clip.width + GUTTER, clip.height, shapes, badges, GUTTER, clip.width);
}

function palaceFigure(shot, clip, r) {
  const dx = -clip.x;
  const dy = -clip.y;
  const cx = (q) => q.l + dx + q.w / 2;
  const cy = (q) => q.t + dy + q.h / 2;
  const topY = r.grid.t + dy - 25;
  const bottomY = r.grid.b + dy + 25;
  let shapes = "";
  const badges = [];
  if (r.pawn) {
    shapes += leader(cx(r.pawn), topY + 11, cx(r.pawn), cy(r.pawn));
    badges.push({ n: 1, x: cx(r.pawn), y: topY });
  }
  if (r.icon) {
    shapes += leader(cx(r.icon), topY + 11, cx(r.icon), cy(r.icon));
    badges.push({ n: 2, x: cx(r.icon), y: topY });
  }
  shapes += box(r.strip, dx, dy, 6);
  badges.push({ n: 3, x: r.strip.l + dx, y: r.strip.t + dy });
  if (r.empty) badges.push({ n: 4, x: r.empty.l + dx, y: r.empty.t + dy });
  if (r.filled) badges.push({ n: 5, x: r.filled.r + dx, y: r.filled.b + dy });
  shapes += box(r.window, dx, dy, 6);
  badges.push({ n: 6, x: r.window.l + dx, y: r.window.t + dy });
  shapes += leader(cx(r.value), bottomY - 11, cx(r.value), cy(r.value));
  badges.push({ n: 7, x: cx(r.value), y: bottomY });
  if (r.ornament) {
    shapes += leader(cx(r.ornament), bottomY - 11, cx(r.ornament), cy(r.ornament));
    badges.push({ n: 8, x: cx(r.ornament), y: bottomY });
  }
  return figure(shot, clip.width, clip.height, shapes, badges, 0, clip.width);
}

async function main() {
  const chrome = await launchChrome();
  const cdp = await connect(chrome.wsUrl);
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
    throw new Error("timeout waiting for " + label);
  };
  const clipShot = async (clip) => {
    const image = await cdp.send("Page.captureScreenshot", { format: "png", clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 } });
    return image.data;
  };
  const compose = async (fig) => {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: Math.ceil(fig.width), height: Math.ceil(fig.height), deviceScaleFactor: 2, mobile: false });
    await cdp.send("Page.navigate", { url: "about:blank" });
    await sleep(250);
    await evaluate("document.open(); document.write(" + JSON.stringify(fig.html) + "); document.close(); true");
    await waitFor("(() => { const img = document.getElementById('shot'); return Boolean(img && img.complete && img.naturalWidth > 0); })()", 8000, "figure image");
    await sleep(200);
    const image = await cdp.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: fig.width, height: fig.height, scale: 1 } });
    return Buffer.from(image.data, "base64");
  };
  const takeTurn = async () => {
    await waitFor(MY_TURN, 10000, "your turn");
    const pick = await evaluate(CHOOSE);
    const action = { type: "take_panes", source: pick.type, color: pick.color, strip: pick.slot };
    if (pick.type === "factory") action.source_index = pick.index;
    await evaluate("sendAction(" + JSON.stringify(action) + ")");
    await waitFor(TURN_DONE, 10000, "turn to finish");
  };
  // Plays until the tester is to move again, stepping over round ends.
  const settle = async () => {
    for (let guard = 0; guard < 200; guard++) {
      const now = await evaluate(VIEW);
      if (now.phase === "round_end") {
        if (now.legal.indexOf("next_round") >= 0) await evaluate("sendAction({ type: 'next_round' })");
        await sleep(250);
        continue;
      }
      if (now.phase !== "drafting" && now.phase !== "keep_choice") return now;
      if (now.turn === now.you && now.legal.indexOf("take_panes") >= 0) return now;
      await sleep(200);
    }
    throw new Error("the game never came back to the tester");
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");
    await evaluate("void socket.emit('room:create', { name: 'Tester', game_type: 'azul_sintra' })");
    await waitFor("currentRoomState && currentRoomState.game_type === 'azul_sintra' && currentRoomState.status === 'lobby'", 10000, "room");
    for (let index = 1; index <= 2; index++) {
      await evaluate("void socket.emit('room:add_bot', { name: 'Bot " + index + "' })");
      await sleep(250);
    }
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id, config: { board_side: 'A' } })");
    await waitFor("window.azulSintraDebug.getView() && window.azulSintraDebug.getView().legal_actions.length > 0", 30000, "game");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 2, mobile: true });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await sleep(500);

    // Market: a table that is in play, with most factories still holding panes.
    await takeTurn();
    await settle();
    await evaluate("window.scrollTo(0, 0)");
    await sleep(300);
    const market = await evaluate(MARKET_RECTS);
    const marketClip = { x: market.status.l - 4, y: market.status.t - 8, width: market.status.w + 8, height: market.action.b + 8 - (market.status.t - 8) };
    const marketShot = await clipShot(marketClip);
    const marketFig = gutterFigure(marketShot, marketClip, [market.status, market.factories, market.center, market.action]);

    // Palace and players: play on until a window holds a pane, so both kinds of frame show.
    let now = await evaluate(VIEW);
    for (let turn = 0; turn < 18 && !now.window && (now.phase === "drafting" || now.phase === "keep_choice"); turn++) {
      await takeTurn();
      now = await settle();
    }
    await evaluate("window.scrollTo(0, 0)");
    await sleep(300);
    now = await evaluate(VIEW);
    const palace = await evaluate(palaceRects(now.glazier));
    const palaceClip = { x: palace.status.l - 4, y: palace.body.t, width: palace.status.w + 8, height: palace.body.h };
    const palaceShot = await clipShot(palaceClip);
    const palaceFig = palaceFigure(palaceShot, palaceClip, palace);
    const players = await evaluate(PLAYER_RECTS);
    const playersClip = { x: players.status.l - 4, y: players.broken.t - 8, width: players.status.w + 8, height: players.side.b + 8 - (players.broken.t - 8) };
    const playersShot = await clipShot(playersClip);
    const playersFig = gutterFigure(playersShot, playersClip, [players.broken, players.opponent], players.log);

    for (const [file, fig] of [["azul_sintra_help_market.png", marketFig], ["azul_sintra_help_palace.png", palaceFig], ["azul_sintra_help_players.png", playersFig]]) {
      fs.writeFileSync(path.join(OUT, file), await compose(fig));
      console.log("wrote " + file + " (" + Math.round(fig.width) + "x" + Math.round(fig.height) + " css px, glazier " + now.glazier + ", window " + now.window + ")");
    }
  } finally {
    cdp.close();
    chrome.child.kill();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
