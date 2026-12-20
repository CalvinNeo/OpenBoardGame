"use strict";
// Generates the annotated phone screenshots that the Help of Azul: Summer Pavilion
// points at. Needs Node 22+, a Chrome binary and a running server:
//
//   ROOM_TEST_URL=http://127.0.0.1:8791 node scripts/gen_azul_summer_pavilion_help_figures.cjs
//
// Writes static/games/azul_summer_pavilion_help_market.png, azul_summer_pavilion_help_board.png
// and azul_summer_pavilion_help_players.png. The images carry numbers only, which match the
// ordered lists in the Help, so both languages share them.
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pavilion-chrome-"));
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
const SIGNATURE = "(() => { const v = window.azulPavilionDebug.getView(); if (!v) return ''; const me = v.players.find((p) => p.player_id === v.you); return JSON.stringify([v.round, v.phase, v.current_turn, v.factories, v.center, v.legal_actions, me.hand_total, me.filled, v.log.length]); })()";
// Mirrors the server rules so that every action this picks is legal.
const PLAN = "(() => {"
  + " const v = window.azulPavilionDebug.getView();"
  + " if (!v) return null;"
  + " const me = v.players.find((p) => p.player_id === v.you);"
  + " const legal = v.legal_actions || [];"
  + " const wild = v.wild_color;"
  + " const centerUsed = [];"
  + " for (let s = 0; s < 6; s += 1) { const c = me.board[s]; if (c && centerUsed.indexOf(c) < 0) centerUsed.push(c); }"
  + " const pay = (color, need) => {"
  + "   const have = me.hand[color] || 0;"
  + "   if (have < 1) return null;"
  + "   const extra = need - 1;"
  + "   const availColor = have - 1;"
  + "   const availWild = wild !== color ? (me.hand[wild] || 0) : 0;"
  + "   if (availColor + availWild < extra) return null;"
  + "   return { min: Math.max(0, extra - availColor), max: Math.min(extra, availWild) };"
  + " };"
  + " const placements = (color) => {"
  + "   const out = [];"
  + "   v.board.stars.forEach((star) => star.cells.forEach((cell) => {"
  + "     if (me.board[cell.space] !== null) return;"
  + "     if (star.color) { if (star.color !== color) return; }"
  + "     else if (centerUsed.indexOf(color) >= 0) return;"
  + "     const p = pay(color, cell.number);"
  + "     if (p) out.push({ space: cell.space, color: color, number: cell.number, min: p.min, max: p.max });"
  + "   }));"
  + "   return out;"
  + " };"
  + " if (legal.indexOf('next_round') >= 0) return { type: 'next_round' };"
  + " if (legal.indexOf('confirm_end') >= 0) return { type: 'confirm_end' };"
  + " if (legal.indexOf('pick_bonus') >= 0) {"
  + "   const count = v.pending ? v.pending.count : 0;"
  + "   const indices = [];"
  + "   v.supply.forEach((color, index) => { if (color && indices.length < count) indices.push(index); });"
  + "   return { type: 'pick_bonus', indices: indices };"
  + " }"
  + " if (legal.indexOf('take_tiles') >= 0) {"
  + "   const sources = [];"
  + "   v.factories.forEach((tiles, index) => { if (tiles.length) sources.push({ type: 'factory', index: index, tiles: tiles }); });"
  + "   if (v.center.length) sources.push({ type: 'center', index: null, tiles: v.center });"
  + "   let best = null;"
  + "   sources.forEach((source) => {"
  + "     const onlyWild = source.tiles.every((tile) => tile === wild);"
  + "     v.colors.forEach((color) => {"
  + "       if (source.tiles.indexOf(color) < 0) return;"
  + "       if (color === wild && !onlyWild) return;"
  + "       const count = color === wild ? 1 : source.tiles.filter((tile) => tile === color).length;"
  + "       const usable = placements(color).length;"
  + "       let score = count * 3 + usable * 2 - source.tiles.length;"
  + "       if (source.type === 'center' && v.center_token) score -= 4;"
  + "       if (color === wild) score -= 2;"
  + "       if (!best || score > best.score) {"
  + "         best = { score: score, action: { type: 'take_tiles', source: source.type, color: color } };"
  + "         if (source.type === 'factory') best.action.source_index = source.index;"
  + "       }"
  + "     });"
  + "   });"
  + "   return best ? best.action : null;"
  + " }"
  + " if (legal.indexOf('place_tile') >= 0) {"
  + "   let best = null;"
  + "   v.colors.forEach((color) => {"
  + "     placements(color).forEach((option) => {"
  + "       const base = Math.floor(option.space / 6) * 6;"
  + "       const cell = option.space - base;"
  + "       const neighbours = [base + ((cell + 1) % 6), base + ((cell + 5) % 6)].filter((s) => me.board[s] !== null).length;"
  + "       const features = v.board.features.filter((f) => f.cells.indexOf(option.space) >= 0 && f.cells.every((s) => s === option.space || me.board[s] !== null));"
  + "       const bonus = features.reduce((sum, f) => sum + f.tiles, 0);"
  + "       const score = 4 + neighbours * 2 + bonus * 3 - option.number * 2;"
  + "       if (!best || score > best.score) best = { score: score, action: { type: 'place_tile', space: option.space, color: color, wild: option.min } };"
  + "     });"
  + "   });"
  + "   if (best) return best.action;"
  + " }"
  + " if (legal.indexOf('pass_turn') >= 0) {"
  + "   const keep = [];"
  + "   const colors = v.colors.slice().sort((a, b) => (me.hand[a] || 0) - (me.hand[b] || 0));"
  + "   colors.forEach((color) => {"
  + "     for (let i = 0; i < (me.hand[color] || 0) && keep.length < 4; i += 1) keep.push(color);"
  + "   });"
  + "   return { type: 'pass_turn', keep: keep };"
  + " }"
  + " return null;"
  + " })()";
const MARKET_READY = "(() => { const v = window.azulPavilionDebug.getView(); if (!v) return false; return v.phase === 'drafting' && v.current_turn === v.you && v.legal_actions.indexOf('take_tiles') >= 0 && v.center.length >= 1 && v.factories.filter((f) => f.length).length >= 4; })()";
const BOARD_READY = "(() => { const v = window.azulPavilionDebug.getView(); if (!v) return false; const me = v.players.find((p) => p.player_id === v.you); return v.phase === 'placing' && v.current_turn === v.you && v.legal_actions.indexOf('place_tile') >= 0 && me.hand_total >= 1 && me.filled >= 3; })()";
const MARKET_RECTS = "(() => { " + RECT + " const r = (id) => rect(document.getElementById(id)); return { status: r('azulPavilionStatus'), factories: r('azulPavilionFactories'), center: r('azulPavilionCenter'), supply: r('azulPavilionSupply'), action: r('azulPavilionAction') }; })()";
const PLAYER_RECTS = "(() => { " + RECT + " return { side: rect(document.getElementById('azulPavilionSide')), opp: rect(document.querySelector('#azulPavilionOpponents .pav-opp')), log: rect(document.getElementById('azulPavilionLogBtn')) }; })()";
const BOARD_RECTS = "(() => { " + RECT
  + " const body = rect(document.getElementById('azulPavilionBoardBody'));"
  + " const mid = { x: body.l + body.w / 2, y: body.t + body.h / 2 };"
  + " const centre = (r) => ({ x: r.l + r.w / 2, y: r.t + r.h / 2 });"
  + " const describe = (node) => { const r = rect(node); if (!r) return null; return { l: r.l, t: r.t, r: r.r, b: r.b, w: r.w, h: r.h, cls: node.getAttribute('class'), key: node.getAttribute('data-space') !== null ? node.getAttribute('data-space') : node.getAttribute('data-feature') }; };"
  + " const picked = [];"
  + " const minDist = (r) => { const c = centre(r); return picked.length ? Math.min(...picked.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) : Infinity; };"
  + " const pick = (nodes, gaps, bySpace) => {"
  + "   for (const gap of gaps) {"
  + "     const list = nodes.filter((node) => { const r = rect(node); return r && r.w >= 1 && minDist(r) >= gap; });"
  + "     if (!list.length) continue;"
  + "     if (bySpace) list.sort((a, b) => Number(a.getAttribute('data-space')) - Number(b.getAttribute('data-space')));"
  + "     else list.sort((a, b) => minDist(rect(b)) - minDist(rect(a)));"
  + "     const r = describe(list[0]);"
  + "     picked.push(centre(r));"
  + "     return r;"
  + "   }"
  + "   return null;"
  + " };"
  + " const cells = Array.from(document.querySelectorAll('#azulPavilionBoardBody .pav-cell[data-space]'));"
  + " const emptyNodes = cells.filter((n) => !n.classList.contains('is-filled') && !n.classList.contains('is-legal'))"
  + "   .sort((a, b) => Number(a.getAttribute('data-space')) - Number(b.getAttribute('data-space')));"
  + " const filledNodes = cells.filter((n) => n.classList.contains('is-filled'));"
  + " const featureNodes = Array.from(document.querySelectorAll('#azulPavilionBoardBody .pav-feature:not(.is-done)'));"
  + " const bonusNodes = Array.from(document.querySelectorAll('#azulPavilionBoardBody .pav-star-bonus'));"
  + " const cornerNodes = Array.from(document.querySelectorAll('#azulPavilionBoardBody .pav-corner'));"
  + " const overlaps = (r, pad, nodes) => nodes.map(rect).filter(Boolean).filter((a) => !(a.r < r.l - pad || a.l > r.r + pad || a.b < r.t - pad || a.t > r.b + pad)).length;"
  + " const windows = featureNodes.filter((n) => (n.getAttribute('aria-label') || '').indexOf('Window') === 0);"
  + " const pickClean = (nodes) => {"
  + "   let best = null;"
  + "   nodes.forEach((node) => {"
  + "     const r = rect(node); if (!r || r.w < 1) return;"
  + "     const c = centre(r);"
  + "     const bad = overlaps(r, 8, bonusNodes) + overlaps(r, 8, windows);"
  + "     const mild = overlaps(r, 8, featureNodes);"
  + "     const far = picked.length ? Math.min(...picked.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) : 200;"
  + "     const score = far - 1000 * bad - 30 * mild;"
  + "     if (!best || score > best.score) best = { score: score, node: node };"
  + "   });"
  + "   if (!best) return null;"
  + "   const chosen = describe(best.node);"
  + "   picked.push(centre(chosen));"
  + "   return chosen;"
  + " };"
  + " const empty = pickClean(emptyNodes);"
  + " const filled = pick(filledNodes, [70, 48, 26], false);"
  + " const feature = pick(featureNodes, [70, 48, 26], false);"
  + " const bonus = pick(bonusNodes, [70, 48, 26], false);"
  + " const corner = pick(cornerNodes, [70, 48, 26], false);"
  + " return {"
  + "   texts: Array.from(document.querySelectorAll('#azulPavilionBoardBody text, #azulPavilionBoardBody .pav-cell.is-filled path')).map((n) => { const b = rect(n); return b && b.w >= 1 ? { x: b.l + b.w / 2, y: b.t + b.h / 2 } : null; }).filter(Boolean),"
  + "   stage: rect(document.getElementById('azulPavilionStage')),"
  + "   hand: rect(document.getElementById('azulPavilionHand')),"
  + "   svg: rect(document.querySelector('#azulPavilionBoardBody .pav-board-svg')),"
  + "   numbers: rect(document.getElementById('azulPavilionNumbers')),"
  + "   body: body, mid: mid, empty: empty, filled: filled, feature: feature, bonus: bonus, corner: corner,"
  + "   counts: { empty: emptyNodes.length, filled: filledNodes.length, features: featureNodes.length },"
  + " };"
  + " })()";

const STYLE = "<style>html,body{margin:0;background:#fff}img{position:absolute}.badge{position:absolute;width:22px;height:22px;border-radius:50%;background:" + INK + ";color:#fff;font:700 13px/22px Arial,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff}</style>";

function box(r, dx, dy, radius) {
  const x = r.l + dx;
  const y = r.t + dy;
  return "<rect x='" + x + "' y='" + y + "' width='" + r.w + "' height='" + r.h + "' rx='" + radius + "' fill='none' stroke='#fff' stroke-width='4'/>"
    + "<rect x='" + x + "' y='" + y + "' width='" + r.w + "' height='" + r.h + "' rx='" + radius + "' fill='none' stroke='" + INK + "' stroke-width='2'/>";
}

// images: [{ data, left, top, width, height }] inside a figure of the given size.
function figure(images, width, height, shapes, badges) {
  const html = "<!doctype html><meta charset='utf-8'>" + STYLE
    + "<div style='position:relative;width:" + width + "px;height:" + height + "px;overflow:hidden;background:#fff'>"
    + images.map((img, index) => "<img class='shot' src='data:image/png;base64," + img.data + "' style='left:" + img.left + "px;top:" + img.top + "px;width:" + img.width + "px;height:" + img.height + "px'>").join("")
    + "<svg width='" + width + "' height='" + height + "' style='position:absolute;left:0;top:0'>" + shapes + "</svg>"
    + badges.map((b) => "<span class='badge' style='left:" + (b.x - 11) + "px;top:" + (b.y - 11) + "px'>" + b.n + "</span>").join("")
    + "</div>";
  return { width: width, height: height, html: html };
}

// Numbers sit in a gutter on the left, one per region. A region flagged "own" carries
// its number just outside its left edge instead, for regions that share a row.
function gutterFigure(shot, clip, regions) {
  const dx = GUTTER - clip.x;
  const dy = -clip.y;
  let shapes = "";
  const badges = [];
  regions.forEach((entry, index) => {
    const region = entry.own ? entry.rect : entry;
    shapes += box(region, dx, dy, 8);
    badges.push(entry.own
      ? { n: index + 1, x: region.l + dx - 17, y: region.t + dy + region.h / 2 }
      : { n: index + 1, x: 15, y: region.t + dy + region.h / 2 });
  });
  return figure([{ data: shot, left: GUTTER, top: 0, width: clip.width, height: clip.height }], clip.width + GUTTER, clip.height, shapes, badges);
}

// The board figure stacks the hand, the board and the number row without the slack a
// phone leaves around a square board. Two regions carry gutter numbers (hand, number
// bonus); the five small board elements get a ring and a number just outside it.
function boardFigure(shots, layout, r) {
  const width = layout.width + GUTTER;
  const height = layout.height;
  const dx = GUTTER - layout.x;
  const handDy = -layout.handY;
  const svgDy = layout.svgTop - layout.svgY;
  const numbersDy = layout.numbersTop - layout.numbersY;
  let shapes = box(r.hand, dx, handDy, 8) + box(r.numbers, dx, numbersDy, 8);
  const badges = [
    { n: 1, x: 15, y: r.hand.t + handDy + r.hand.h / 2 },
    { n: 7, x: 15, y: r.numbers.t + numbersDy + r.numbers.h / 2 },
  ];
  const mx = r.mid.x + dx;
  const my = r.mid.y + svgDy;
  const frames = [[2, r.empty], [3, r.filled], [4, r.feature], [5, r.bonus], [6, r.corner]]
    .filter((entry) => entry[1])
    .map((entry) => ({ n: entry[0], q: entry[1] }));
  frames.forEach((frame) => { shapes += box(frame.q, dx, svgDy, 6); });
  const used = [];
  const obstacles = [
    { l: r.hand.l + dx, r: r.hand.r + dx, t: r.hand.t + handDy, b: r.hand.b + handDy },
    { l: r.numbers.l + dx, r: r.numbers.r + dx, t: r.numbers.t + numbersDy, b: r.numbers.b + numbersDy },
  ];
  const texts = (r.texts || []).map((t) => ({ x: t.x + dx, y: t.y + svgDy }));
  const turns = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180];
  const reaches = [1, 1.3, 1.6, 2, 2.5];
  frames.forEach((frame) => {
    const q = frame.q;
    const cx = q.l + dx + q.w / 2;
    const cy = q.t + svgDy + q.h / 2;
    const base = Math.atan2(cy - my, cx - mx);
    const reach = Math.hypot(q.w, q.h) / 2 + 13;
    const clear = (x, y) => used.every((p) => Math.hypot(p.x - x, p.y - y) >= 26)
      && texts.every((t) => Math.hypot(t.x - x, t.y - y) >= 24)
      && obstacles.every((o) => x < o.l - 13 || x > o.r + 13 || y < o.t - 13 || y > o.b + 13)
      && frames.every((other) => other === frame
        || x < other.q.l + dx - 13 || x > other.q.r + dx + 13 || y < other.q.t + svgDy - 13 || y > other.q.b + svgDy + 13);
    const candidates = [];
    for (const turn of turns) {
      const angle = base + (turn * Math.PI) / 180;
      for (const scale of reaches) {
        const bx = cx + Math.cos(angle) * reach * scale;
        const by = cy + Math.sin(angle) * reach * scale;
        if (bx < 13 || bx > width - 13 || by < 13 || by > height - 13) continue;
        candidates.push({ x: bx, y: by });
      }
    }
    // Prefer a spot that touches nothing; failing that, take the one farthest from any
    // number or earlier badge so the mark never lands on top of a figure.
    let spot = candidates.find((c) => clear(c.x, c.y)) || null;
    if (!spot) {
      let best = null;
      candidates.forEach((c) => {
        const gap = Math.min(
          texts.reduce((m, t) => Math.min(m, Math.hypot(t.x - c.x, t.y - c.y)), Infinity),
          used.reduce((m, p) => Math.min(m, Math.hypot(p.x - c.x, p.y - c.y)), Infinity),
        );
        if (!best || gap > best.gap) best = { gap: gap, x: c.x, y: c.y };
      });
      spot = best || {
        x: Math.max(13, Math.min(width - 13, cx + Math.cos(base) * reach)),
        y: Math.max(13, Math.min(height - 13, cy + Math.sin(base) * reach)),
      };
    }
    used.push(spot);
    badges.push({ n: frame.n, x: spot.x, y: spot.y });
  });
  const images = [
    { data: shots.hand, left: GUTTER, top: 0, width: layout.width, height: layout.handH },
    { data: shots.svg, left: GUTTER, top: layout.svgTop, width: layout.width, height: layout.svgH },
    { data: shots.numbers, left: GUTTER, top: layout.numbersTop, width: layout.width, height: layout.numbersH },
  ];
  return figure(images, width, height, shapes, badges);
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
    await waitFor("(() => { const imgs = Array.from(document.querySelectorAll('.shot')); return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0); })()", 8000, "figure image");
    await sleep(200);
    const image = await cdp.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: fig.width, height: fig.height, scale: 1 } });
    return Buffer.from(image.data, "base64");
  };
  const step = async () => {
    const action = await evaluate(PLAN);
    if (!action) { await sleep(250); return; }
    const before = await evaluate(SIGNATURE);
    await evaluate("sendAction(" + JSON.stringify(action) + ")");
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      if ((await evaluate(SIGNATURE)) !== before) return;
      await sleep(120);
    }
    throw new Error("the action was not applied: " + JSON.stringify(action));
  };
  const advanceUntil = async (doneExpr, label, maxSteps) => {
    for (let count = 0; count < (maxSteps || 400); count += 1) {
      if (await evaluate(doneExpr)) return true;
      await step();
    }
    throw new Error("never reached: " + label);
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");
    await evaluate("void socket.emit('room:create', { name: 'Tester', game_type: 'azul_summer_pavilion' })");
    await waitFor("currentRoomState && currentRoomState.game_type === 'azul_summer_pavilion' && currentRoomState.status === 'lobby'", 10000, "room");
    for (let index = 1; index <= 2; index++) {
      await evaluate("void socket.emit('room:add_bot', { name: 'Bot " + index + "' })");
      await sleep(250);
    }
    await waitFor("currentRoomState.players.length === 3", 10000, "three players");
    await evaluate("void socket.emit('room:start', { room_id: currentRoomState.room_id, config: {} })");
    await waitFor("window.azulPavilionDebug && window.azulPavilionDebug.getView() && window.azulPavilionDebug.getView().legal_actions.length > 0", 30000, "game");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 2, mobile: true });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await sleep(500);

    // Market: the tester's turn in the middle of a draft, with tiles in the center.
    await advanceUntil(MARKET_READY, "a draft with tiles in the center", 40);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(300);
    const market = await evaluate(MARKET_RECTS);
    const marketClip = { x: market.status.l - 4, y: market.status.t - 6, width: market.status.w + 8, height: market.action.b + 4 - (market.status.t - 6) };
    const marketShot = await clipShot(marketClip);
    const marketFig = gutterFigure(marketShot, marketClip, [market.status, market.factories, market.center, market.supply, market.action]);

    // Board and players: keep playing until the tester is placing with tiles on the board.
    await advanceUntil(BOARD_READY, "a placing turn with tiles on the board", 300);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(300);
    const board = await evaluate(BOARD_RECTS);
    const baseX = board.stage.l - 4;
    const baseW = board.stage.w + 8;
    const handClip = { x: baseX, y: board.hand.t - 6, width: baseW, height: board.hand.h + 12 };
    const svgClip = { x: baseX, y: board.svg.t, width: baseW, height: board.svg.h };
    const numbersClip = { x: baseX, y: board.numbers.t - 6, width: baseW, height: board.numbers.h + 12 };
    const boardFig = boardFigure(
      { hand: await clipShot(handClip), svg: await clipShot(svgClip), numbers: await clipShot(numbersClip) },
      {
        x: baseX, width: baseW,
        handY: handClip.y, handH: handClip.height,
        svgY: svgClip.y, svgH: svgClip.height, svgTop: handClip.height,
        numbersY: numbersClip.y, numbersH: numbersClip.height, numbersTop: handClip.height + svgClip.height,
        height: handClip.height + svgClip.height + numbersClip.height,
      },
      board,
    );
    const players = await evaluate(PLAYER_RECTS);
    const playersClip = { x: players.side.l - 4, y: players.side.t - 3, width: players.side.w + 8, height: players.side.h + 6 };
    const playersShot = await clipShot(playersClip);
    const playersFig = gutterFigure(playersShot, playersClip, [players.opp, { own: true, rect: players.log }]);

    for (const [file, fig] of [["azul_summer_pavilion_help_market.png", marketFig], ["azul_summer_pavilion_help_board.png", boardFig], ["azul_summer_pavilion_help_players.png", playersFig]]) {
      fs.writeFileSync(path.join(OUT, file), await compose(fig));
      console.log("wrote " + file + " (" + Math.round(fig.width) + "x" + Math.round(fig.height) + " css px)");
    }
    console.log("board targets: " + JSON.stringify(board.counts) + ", marked " + [board.empty, board.filled, board.feature, board.bonus, board.corner].filter(Boolean).length + "/5");
  } finally {
    cdp.close();
    chrome.child.kill();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
