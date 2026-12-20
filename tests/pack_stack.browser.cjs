"use strict";
// Browser acceptance for Pack & Stack (搬家达人).
//
// Drives headless Chrome over the DevTools protocol, so it needs Node 22+, a
// Chrome binary and a running server, but no Playwright.
//
//   ROOM_TEST_URL=http://127.0.0.1:18795 node tests/pack_stack.browser.cjs
//
// Layout screenshots go to tmp/pack_stack/. The numbered Help figures are
// written to static/assets/pack_stack/ unless SKIP_HELP=1 is set.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const BASE = process.env.ROOM_TEST_URL || "http://127.0.0.1:18795";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(__dirname, "..", "tmp", "pack_stack");
const HELP_OUT = path.join(__dirname, "..", "static", "assets", "pack_stack");
const SKIP_HELP = process.env.SKIP_HELP === "1";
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
function note(name, detail) {
  console.log("NOTE " + name + (detail ? " · " + detail : ""));
}

const STATE_EXPR = `(() => {
  const payload = typeof lastGameStatePayload !== "undefined" ? lastGameStatePayload : null;
  const view = payload && payload.view;
  if (!view || payload.game_type !== "pack_stack") return null;
  return {
    room: payload.room_id,
    phase: view.phase,
    step: view.step,
    round: view.round,
    legal: view.legal_actions,
    picker: view.current_picker,
    you: view.you,
    deck: view.deck_count + view.discard_count,
    over: view.game_over,
    winners: view.winners,
    players: view.players.map((p) => ({
      id: p.player_id, name: p.name, seat: p.seat, bot: p.is_bot, truck: p.truck, done: p.done,
      ready: p.ready, points: p.points, offers: p.offers, cargo: p.cargo,
      placements: p.placements.map((piece) => ({ id: piece.id, size: piece.size, row: piece.row, col: piece.col, axis: piece.axis, level: piece.level })),
    })),
  };
})()`;

const LAYOUT_EXPR = `(() => {
  const rect = (node) => {
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, sw: node.scrollWidth, cw: node.clientWidth };
  };
  const visible = (node) => !!node && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden" && !node.closest(".hidden");
  const overlap = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const panel = document.getElementById("packStackPanel");
  const table = document.getElementById("packStackTable");
  const sections = ["packStackStatus", "packStackReview", "packStackCargo", "packStackMain", "packStackPlayers"]
    .map((id) => document.getElementById(id)).filter(visible);
  const sectionRects = sections.map(rect);
  const sectionOverlaps = [];
  for (let i = 0; i < sectionRects.length; i += 1) {
    for (let j = i + 1; j < sectionRects.length; j += 1) {
      if (overlap(sectionRects[i], sectionRects[j])) sectionOverlaps.push(sections[i].id + "/" + sections[j].id);
    }
  }
  const nodes = Array.from(panel.querySelectorAll(".ps-chip, .ps-piece, .ps-offer, .ps-bed, .ps-cell, .ps-player, .ps-review-row, .ps-tools button, .ps-badge, .ps-note")).filter(visible);
  const clipped = nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => (n.className || n.tagName) + " " + n.scrollWidth + ">" + n.clientWidth);
  const offscreen = nodes.map(rect).filter((r) => r.left < -1 || r.right > window.innerWidth + 1).length;
  const offers = Array.from(panel.querySelectorAll(".ps-offer")).filter(visible).map(rect);
  const offerOverlaps = [];
  for (let i = 0; i < offers.length; i += 1) {
    for (let j = i + 1; j < offers.length; j += 1) if (overlap(offers[i], offers[j])) offerOverlaps.push(i + "/" + j);
  }
  const cells = Array.from(panel.querySelectorAll(".ps-bed .ps-cell")).filter(visible).map(rect);
  const buttons = Array.from(panel.querySelectorAll(".ps-tools button, .ps-piece, .ps-review-actions button, .ps-confirm button")).filter(visible).map(rect);
  const headerTitle = rect(document.querySelector(".game-panel-title h2"));
  const headerReconnect = rect(document.getElementById("gameReconnectBtn"));
  const headerHelp = rect(document.getElementById("packStackHelpBtn"));
  const headerOneLine = !!headerTitle && !!headerReconnect && !!headerHelp
    && Math.abs((headerReconnect.top + headerReconnect.height / 2) - (headerHelp.top + headerHelp.height / 2)) <= headerReconnect.height
    && headerTitle.height <= headerReconnect.height + 8;
  const roomControls = document.getElementById("roomControlsPanel");
  const roomControlsRect = roomControls && visible(roomControls) ? rect(roomControls) : null;
  const sharedOverlaps = [];
  if (roomControlsRect) {
    sectionRects.forEach((section, index) => {
      if (overlap(section, roomControlsRect)) sharedOverlaps.push(sections[index].id);
    });
  }
  return {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    pageScrollWidth: document.documentElement.scrollWidth,
    tableOverflow: table ? table.scrollWidth - table.clientWidth : 0,
    sectionOverlaps: sectionOverlaps,
    clipped: clipped,
    offscreen: offscreen,
    offerOverlaps: offerOverlaps,
    offerCount: offers.length,
    cellCount: cells.length,
    minCell: cells.length ? Math.min.apply(null, cells.map((r) => r.width)) : null,
    minButton: buttons.length ? Math.min.apply(null, buttons.map((r) => Math.min(r.height, r.width))) : null,
    headerOneLine: headerOneLine,
    sharedOverlaps: sharedOverlaps,
    roomControls: roomControlsRect,
  };
})()`;

async function launchChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pack-stack-chrome-"));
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
  fs.mkdirSync(HELP_OUT, { recursive: true });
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
    throw new Error("timeout waiting for " + (label || expression));
  };
  const state = () => evaluate(STATE_EXPR);
  const waitState = async (predicate, timeout, label) => {
    const deadline = Date.now() + (timeout || 20000);
    while (Date.now() < deadline) {
      const current = await state();
      if (current && predicate(current)) return current;
      await sleep(200);
    }
    throw new Error("timeout waiting for " + label);
  };
  const meIn = (snapshot) => snapshot.players.find((player) => player.id === snapshot.you);
  const setViewport = async (vp, height) => {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: vp.width, height: height || vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });
    await sleep(350);
  };
  const panelBox = () => evaluate(`(() => {
    const node = document.querySelector(".game-panel");
    const r = node.getBoundingClientRect();
    return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
  })()`);
  const shotPanel = async (name) => {
    const box = await panelBox();
    const image = await cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, 1600), height: Math.min(box.height, 2400), scale: 1 },
    });
    fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(image.data, "base64"));
  };
  const rectOf = (selector) => evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) return null;
    node.scrollIntoView({ block: "center", inline: "nearest" });
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  })()`);
  const touchTap = async (x, y) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x, y: y, id: 1 }] });
    await sleep(40);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const touchDrag = async (x, y, dx, dy) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x, y: y, id: 1 }] });
    for (let step = 1; step <= 6; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx * step / 6, y: y + dy * step / 6, id: 1 }] });
      await sleep(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const mouseClick = async (x, y) => {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x, y: y });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x, y: y, button: "left", clickCount: 1 });
    await sleep(30);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x, y: y, button: "left", clickCount: 1 });
  };
  const tapRect = async (rect, vp) => {
    if (!rect) throw new Error("missing element");
    await sleep(120);
    if (vp.mobile) await touchTap(rect.x, rect.y); else await mouseClick(rect.x, rect.y);
    await sleep(260);
  };
  const tapEl = async (selector, vp) => tapRect(await rectOf(selector), vp);
  const clickEl = (selector) => evaluate(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); if (!n) return false; n.click(); return true; })()`);
  const exists = (selector) => evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
  const escapeKey = async () => {
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(250);
  };

  const layoutChecks = async (label, vp, expectCells) => {
    await setViewport(vp);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(200);
    const box = await evaluate(LAYOUT_EXPR);
    check(label + " · " + vp.name + " · no page-wide horizontal scroll", box.pageScrollWidth <= box.innerWidth, box.pageScrollWidth + " <= " + box.innerWidth);
    check(label + " · " + vp.name + " · table has no horizontal overflow", box.tableOverflow <= 1, "overflow " + box.tableOverflow);
    check(label + " · " + vp.name + " · sections do not overlap", box.sectionOverlaps.length === 0, box.sectionOverlaps.join(", "));
    check(label + " · " + vp.name + " · nothing clipped", box.clipped.length === 0, box.clipped.slice(0, 3).join(" | "));
    check(label + " · " + vp.name + " · nothing outside the screen", box.offscreen === 0, String(box.offscreen));
    check(label + " · " + vp.name + " · offers do not overlap", box.offerOverlaps.length === 0, box.offerOverlaps.join(", "));
    if (expectCells) {
      check(label + " · " + vp.name + " · truck bed cells stay finger sized", box.minCell >= 40, "smallest cell " + Math.round(box.minCell) + "px");
    }
    check(label + " · " + vp.name + " · controls stay finger sized", box.minButton === null || box.minButton >= 28, box.minButton === null ? "none" : Math.round(box.minButton) + "px");
    check(label + " · " + vp.name + " · Reconnect and Help share one line", box.headerOneLine);
    check(label + " · " + vp.name + " · Room Controls strip does not cover the table", box.sharedOverlaps.length === 0,
      box.sharedOverlaps.length ? box.sharedOverlaps.join(", ") : (box.roomControls ? "strip visible, clear of every section" : "no strip"));
    await shotPanel(label + "-" + vp.name);
    return box;
  };

  const badgesExpr = (items) => `(() => {
    document.querySelectorAll(".ps-badge-marker").forEach((node) => node.remove());
    const panel = document.querySelector(".game-panel") || document.body;
    const bounds = panel.getBoundingClientRect();
    const SIZE = 24;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const textRects = [];
    const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) {
      const value = (textNode.nodeValue || "").trim();
      const parent = textNode.parentElement;
      if (!value || !parent || parent.closest(".ps-badge-marker")) continue;
      const range = document.createRange();
      range.selectNodeContents(textNode);
      Array.from(range.getClientRects()).forEach((box) => {
        if (box.width > 0 && box.height > 0) textRects.push({ left: box.left, top: box.top, right: box.right, bottom: box.bottom, text: value.slice(0, 24) });
      });
    }
    const hitsFor = (box) => textRects
      .filter((t) => box.left + 2 < t.right && box.right - 2 > t.left && box.top + 2 < t.bottom && box.bottom - 2 > t.top)
      .map((t) => t.text);
    const modes = {
      above: (r) => ({ left: r.left - 2, top: r.top - 27 }),
      below: (r) => ({ left: r.left - 2, top: r.bottom + 4 }),
      leftOut: (r) => ({ left: r.left - 29, top: r.top + 1 }),
      rightOut: (r) => ({ left: r.right + 6, top: r.top + 1 }),
      insideTL: (r) => ({ left: r.left + 5, top: r.top + 5 }),
      insideTR: (r) => ({ left: r.right - 29, top: r.top + 5 }),
      insideBL: (r) => ({ left: r.left + 5, top: r.bottom - 29 }),
      insideBR: (r) => ({ left: r.right - 29, top: r.bottom - 29 }),
      aboveRight: (r) => ({ left: r.right - 29, top: r.top - 27 }),
      belowRight: (r) => ({ left: r.right - 29, top: r.bottom + 4 }),
      cornerTL: (r) => ({ left: r.left - 12, top: r.top - 12 }),
      cornerTR: (r) => ({ left: r.right - 12, top: r.top - 12 }),
      cornerBL: (r) => ({ left: r.left - 12, top: r.bottom - 12 }),
      cornerBR: (r) => ({ left: r.right - 12, top: r.bottom - 12 }),
      textRight: (r, t) => ({ left: t.right + 8, top: t.top - 3 }),
      textLeft: (r, t) => ({ left: t.left - 32, top: t.top - 3 }),
      textAbove: (r, t) => ({ left: t.left - 2, top: t.top - 27 }),
      textBelow: (r, t) => ({ left: t.left - 2, top: t.bottom + 4 }),
      textCornerTL: (r, t) => ({ left: t.left - 12, top: t.top - 12 }),
      textInsideTL: (r, t) => ({ left: t.left + 5, top: t.top + 5 }),
      textInsideTR: (r, t) => ({ left: t.right - 29, top: t.top + 5 }),
      textInsideBL: (r, t) => ({ left: t.left + 5, top: t.bottom - 29 }),
      textInsideBR: (r, t) => ({ left: t.right - 29, top: t.bottom - 29 }),
    };
    const DEFAULT_ORDER = ["above", "below", "leftOut", "rightOut", "cornerTL", "insideTL", "insideTR", "insideBR", "insideBL", "cornerTR", "cornerBL", "cornerBR", "aboveRight", "belowRight", "textRight", "textLeft", "textAbove", "textBelow", "textCornerTL", "textInsideTL", "textInsideTR", "textInsideBR", "textInsideBL"];
    const out = [];
    const placed = [];
    const overlaps = [];
    ${JSON.stringify(items)}.forEach((item) => {
      let node = document.querySelector(item.selector);
      if (node && item.last) {
        const matches = Array.from(node.querySelectorAll(item.last));
        if (matches.length) {
          if (item.firstRowLast) {
            const tops = matches.map((m) => m.getBoundingClientRect().top);
            const minTop = Math.min.apply(null, tops);
            const row = matches.filter((m) => Math.abs(m.getBoundingClientRect().top - minTop) < 4);
            node = row[row.length - 1];
          } else {
            node = matches[matches.length - 1];
          }
        }
      }
      if (!node) { out.push(item.n + ":missing"); return; }
      const r = node.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(node);
      const content = range.getBoundingClientRect();
      const t = content.width > 0 ? content : r;
      const order = item.order || DEFAULT_ORDER;
      let best = null;
      order.forEach((mode, rank) => {
        if (!modes[mode]) return;
        const raw = modes[mode](r, t);
        const left = clamp(raw.left, bounds.left + 4, Math.max(bounds.left + 4, bounds.right - SIZE - 4));
        const top = clamp(raw.top, bounds.top + 4, Math.max(bounds.top + 4, bounds.bottom - SIZE - 4));
        const moved = Math.abs(left - raw.left) + Math.abs(top - raw.top);
        const box = { left: left, top: top, right: left + SIZE, bottom: top + SIZE };
        const gapX = Math.max(0, Math.max(t.left - box.right, box.left - t.right));
        const gapY = Math.max(0, Math.max(t.top - box.bottom, box.top - t.bottom));
        const far = Math.sqrt(gapX * gapX + gapY * gapY);
        const hits = hitsFor(box);
        const clash = placed.some((p) => box.left < p.right && box.right > p.left && box.top < p.bottom && box.bottom > p.top);
        const score = hits.length * 1000 + (clash ? 500 : 0) + (moved > 20 ? 200 : 0) + (far > 48 ? 300 + Math.min(300, far) : 0) + rank;
        if (!best || score < best.score) best = { mode: mode, box: box, hits: hits, score: score };
      });
      if (!best) { out.push(item.n + ":nomode"); return; }
      const badge = document.createElement("div");
      badge.className = "ps-badge-marker";
      badge.textContent = String(item.n);
      badge.style.cssText = "position:fixed;z-index:99999;width:24px;height:24px;border-radius:50%;background:#dc2626;color:#fff;font:700 13px/24px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff,0 2px 6px rgba(0,0,0,.35);";
      badge.style.left = best.box.left + "px";
      badge.style.top = best.box.top + "px";
      document.body.appendChild(badge);
      placed.push(best.box);
      best.hits.forEach((hit) => overlaps.push(item.n + ":" + hit));
      out.push(item.n + ":" + best.mode);
    });
    return out.join(" ") + " | overlaps=" + (overlaps.length ? Array.from(new Set(overlaps)).join(";") : "none");
  })()`;

  const captureFigure = async (name, vp, items) => {
    if (SKIP_HELP) return;
    await setViewport(vp, 2400);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(250);
    const placed = await evaluate(badgesExpr(items));
    const parts = placed.split(" | overlaps=");
    if (parts[0].includes("missing")) check("figure " + name + " has every numbered target", false, parts[0]);
    check("figure " + name + " markers do not cover any text", parts[1] === "none", parts[1]);
    await sleep(120);
    const box = await panelBox();
    const image = await cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, 1600), height: Math.min(box.height, 2300), scale: 1 },
    });
    fs.writeFileSync(path.join(HELP_OUT, name + ".png"), Buffer.from(image.data, "base64"));
    await evaluate(`document.querySelectorAll(".ps-badge-marker").forEach((node) => node.remove())`);
    console.log("figure " + name + " · " + placed);
  };

  const PICK_BADGES = [
    { n: 1, selector: "#packStackStatus", last: ".ps-chip", order: ["textRight", "textLeft", "textAbove", "textBelow", "textInsideTR", "textInsideTL", "cornerTL"] },
    { n: 2, selector: "#packStackHeaderActions", order: ["textBelow", "textLeft", "textAbove", "textRight", "cornerBL", "cornerTL"] },
    { n: 3, selector: "#packStackCargo", last: ".ps-piece", firstRowLast: true, order: ["textRight", "textLeft", "textAbove", "textBelow", "textInsideTR", "textInsideTL", "insideTR"] },
    { n: 4, selector: ".ps-offer.is-clickable:not(.ps-deck)", order: ["insideBR", "cornerBR", "insideTR", "insideBL", "cornerTR", "cornerTL", "above", "below", "textRight"] },
    { n: 5, selector: ".ps-deck", order: ["insideTL", "insideTR", "cornerTL", "above", "textRight"] },
    { n: 6, selector: "#packStackPlayers h4", order: ["textRight", "rightOut", "above", "below", "insideTR"] },
  ];
  const LOAD_BADGES = [
    { n: 1, selector: "#packStackCargo", last: ".ps-piece", firstRowLast: true, order: ["textRight", "textLeft", "textAbove", "textBelow", "textInsideTR", "textInsideTL", "insideTR"] },
    { n: 2, selector: ".ps-bed", order: ["cornerTL", "above", "leftOut", "insideTL", "cornerTR"] },
    { n: 3, selector: ".ps-level.is-filled", order: ["cornerTL", "leftOut", "insideTL", "above", "cornerBL"] },
    { n: 4, selector: ".ps-bed-side > .ps-tools:first-child", order: ["textRight", "textLeft", "textAbove", "textBelow", "textInsideTR", "textInsideTL"] },
    { n: 5, selector: "[data-ps-explain='adjust']", order: ["textRight", "textLeft", "textAbove", "textBelow", "textInsideTR", "textInsideTL"] },
    { n: 6, selector: ".ps-bed-head", last: ".ps-chip", order: ["textRight", "textLeft", "textAbove", "textBelow", "textInsideTR", "textInsideTL"] },
  ];
  const REVIEW_BADGES = [
    { n: 1, selector: "#packStackReview h4", order: ["textRight", "rightOut", "above", "below", "insideTR"] },
    { n: 2, selector: ".ps-review-row", order: ["leftOut", "cornerTL", "above", "insideTL", "textRight"] },
    { n: 3, selector: ".ps-review-actions", order: ["leftOut", "cornerTL", "below", "above", "insideTL"] },
    { n: 4, selector: "#packStackMain h4", order: ["textRight", "rightOut", "above", "below", "insideTR"] },
  ];

  const playUntil = async (phases, limit) => {
    for (let guard = 0; guard < (limit || 400); guard += 1) {
      const snapshot = await state();
      if (!snapshot) {
        await sleep(300);
        continue;
      }
      if (phases.includes(snapshot.phase)) return snapshot;
      if (snapshot.phase === "pick" && snapshot.legal.includes("pick_truck")) {
        await clickEl(".ps-offer.is-clickable:not(.ps-deck)");
        await sleep(120);
        if (!(await exists("[data-ps-commit-pick]"))) await clickEl(".ps-offer.is-clickable");
        await sleep(120);
        await clickEl("[data-ps-commit-pick]");
      } else if (snapshot.phase === "load" && snapshot.legal.includes("done_loading")) {
        await clickEl("[data-ps-arm-done]");
        await sleep(120);
        await clickEl("[data-ps-action*='done_loading']");
      } else if (snapshot.phase === "round_end" && snapshot.legal.includes("next_round")) {
        await clickEl("[data-ps-action*='next_round']");
      } else if (snapshot.phase === "final_review" && snapshot.legal.includes("confirm_end")) {
        await clickEl("[data-ps-action*='confirm_end']");
      }
      await sleep(350);
    }
    throw new Error("game did not reach " + phases.join("/"));
  };

  try {
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Page.enable");
    await cdp.send("Page.navigate", { url: BASE + "/" });
    await waitFor("typeof socket !== 'undefined' && socket.connected === true", 20000, "socket connection");
    await evaluate(`(() => {
      window.__psRoomLog = [];
      window.__psGameLog = [];
      socket.on("room:state", (s) => window.__psRoomLog.push(s.status));
      socket.on("game:state", (d) => window.__psGameLog.push(d && d.view ? d.view.phase : "?"));
    })()`);

    const catalog = await evaluate(`fetch("/api/games?compact=true").then((r) => r.json()).then((data) => {
      const game = data.games.find((entry) => entry.game_id === "pack_stack");
      return game ? { name: game.name, zh: game.name_zh, ai: game.has_strategic_ai, min: game.min_players, max: game.max_players } : null;
    })`);
    check("Select Game catalog lists Pack & Stack with a strategic AI mark",
      catalog && catalog.name === "Pack & Stack" && catalog.zh === "搬家达人" && catalog.ai === true && catalog.min === 3 && catalog.max === 6,
      JSON.stringify(catalog));

    await evaluate(`void socket.emit("room:create", { name: "Tester", game_type: "pack_stack" })`);
    await waitFor("currentRoomState && currentRoomState.game_type === 'pack_stack' && currentRoomState.status === 'lobby'", 10000, "room");
    await waitFor("isGameAssetsLoaded('pack_stack') && !!document.getElementById('packStackQuickGame') && !!document.getElementById('packStackHintBtn')", 20000, "game assets");
    check("Room Control shows the Pack & Stack options in the lobby",
      await evaluate(`!document.getElementById("packStackConfigBox").classList.contains("hidden")`));
    check("lobby placeholder is shown before the game starts",
      await evaluate(`!document.getElementById("packStackLobby").classList.contains("hidden") && document.getElementById("packStackTable").classList.contains("hidden")`));
    check("the default game starts with 75 points", (await evaluate(`window.getPackStackConfig().starting_points`)) === 75);
    await evaluate(`document.getElementById("packStackQuickGame").click()`);
    check("Quick game sets 40 starting points", (await evaluate(`window.getPackStackConfig().starting_points`)) === 40);
    await evaluate(`document.getElementById("packStackQuickGame").click()`);
    check("switching Quick game off restores 75 points", (await evaluate(`window.getPackStackConfig().starting_points`)) === 75);

    for (let index = 1; index <= 2; index += 1) {
      await evaluate(`void socket.emit("room:add_bot", { name: "Bot ${index}" })`);
      await sleep(300);
    }
    await waitFor("currentRoomState.players.length === 3", 10000, "three players");
    await evaluate(`void socket.emit("room:start", { room_id: currentRoomState.room_id, config: window.getPackStackConfig() })`);
    await waitFor(`!document.getElementById("packStackTable").classList.contains("hidden") && document.getElementById("packStackConfigBox").classList.contains("hidden")`, 30000, "pack stack table");
    check("options leave Room Control once the game starts",
      await evaluate(`document.getElementById("packStackConfigBox").classList.contains("hidden")`));
    check("Hint sits left of Help", await evaluate(`(() => {
      const hint = document.getElementById("packStackHintBtn").getBoundingClientRect();
      const help = document.getElementById("packStackHelpBtn").getBoundingClientRect();
      return hint.right <= help.left + 2 && hint.top < help.bottom;
    })()`));

    let snapshot = await waitState((s) => s.phase === "pick" && s.legal.includes("pick_truck"), 30000, "my truck pick");
    check("pick phase offers trucks from other players and the deck",
      (await evaluate(`document.querySelectorAll("#packStackMain .ps-offer").length`)) >= 3,
      await evaluate(`document.querySelectorAll("#packStackMain .ps-offer").length + " cards"`));
    check("own truck cards cannot be taken",
      (await evaluate(`document.querySelectorAll("#packStackMain .ps-offer.is-off").length`)) >= 1);

    for (const vp of VIEWPORTS) await layoutChecks("pick", vp, false);
    await captureFigure("help_pick_desktop", VIEWPORTS[3], PICK_BADGES);
    await captureFigure("help_pick_mobile", VIEWPORTS[1], PICK_BADGES);

    const phone = VIEWPORTS[1];
    const desktop = VIEWPORTS[2];
    await setViewport(phone);
    await tapEl(".ps-offer.is-clickable:not(.ps-deck)", phone);
    check("tapping a truck card shows Take and Cancel", await exists(".ps-confirm [data-ps-commit-pick]"));
    await tapEl(".ps-confirm [data-ps-cancel-pick]", phone);
    check("Cancel removes the overlay", !(await exists(".ps-confirm [data-ps-commit-pick]")));
    await tapEl(".ps-offer.is-clickable:not(.ps-deck)", phone);
    check("the card can be picked again", await exists(".ps-confirm [data-ps-commit-pick]"));
    await tapEl("#packStackStatus", phone);
    check("tapping empty space cancels the pending pick", !(await exists(".ps-confirm [data-ps-commit-pick]")));
    // Take the roomiest truck on offer so the loading checks have space to work with.
    const bestCapacity = await evaluate(`(() => {
      const cards = Array.from(document.querySelectorAll("#packStackMain .ps-offer.is-clickable:not(.ps-deck)"));
      let best = null;
      let bestCap = -1;
      cards.forEach((card) => {
        const match = /(\\d+)\\s*spaces/i.exec(card.textContent);
        const cap = match ? Number(match[1]) : 0;
        if (cap > bestCap) { bestCap = cap; best = card; }
      });
      if (best) best.setAttribute("data-ps-best-offer", "1");
      return bestCap;
    })()`);
    check("the roomiest truck on offer can be identified", bestCapacity > 0, bestCapacity + " spaces");
    await tapEl(bestCapacity > 0 ? ".ps-offer[data-ps-best-offer='1']" : ".ps-offer.is-clickable:not(.ps-deck)", phone);
    await tapEl(".ps-confirm [data-ps-commit-pick]", phone);
    snapshot = await waitState((s) => meIn(s).truck !== null, 10000, "truck taken");
    check("Take confirms the truck", !!meIn(snapshot).truck, meIn(snapshot).truck);

    snapshot = await waitState((s) => s.phase === "load" && s.legal.includes("place"), 40000, "load phase");
    check("load phase starts for every player", snapshot.players.every((player) => player.truck), snapshot.players.map((player) => player.truck).join(","));
    for (const vp of VIEWPORTS) await layoutChecks("load", vp, true);

    // The step counter moves for every player's action, so wait on my own load.
    const signature = (s) => JSON.stringify(meIn(s).placements);
    let current = await state();
    const emptySignature = signature(current);
    await tapEl(".ps-cell.is-legal", phone);
    snapshot = await waitState((s) => signature(s) !== emptySignature, 8000, "first placement");
    check("tapping a green cell places a bar", meIn(snapshot).placements.length === 1, String(meIn(snapshot).placements.length));

    // Try other legal cells until the bar can be nudged and rotated, so the arrow
    // and Rotate buttons are exercised on every run rather than only by luck.
    const legalCells = await evaluate(`document.querySelectorAll("#packStackMain .ps-cell.is-legal").length`);
    for (let attempt = 1; attempt < Math.min(legalCells, 8); attempt += 1) {
      if ((await exists("[data-ps-nudge]:not([disabled])")) && (await exists("[data-ps-rotate]:not([disabled])"))) break;
      await clickEl("[data-ps-action*='undo']");
      await waitState((s) => meIn(s).placements.length === 0, 8000, "undo before retry");
      const before = signature(await state());
      await evaluate(`(() => { const cells = document.querySelectorAll("#packStackMain .ps-cell.is-legal"); const cell = cells[${attempt}]; if (!cell) return false; cell.click(); return true; })()`);
      snapshot = await waitState((s) => signature(s) !== before, 8000, "placement retry " + attempt);
    }

    const placed = meIn(snapshot).placements[0];
    if (await exists("[data-ps-nudge]:not([disabled])")) {
      const before = signature(snapshot);
      await clickEl("[data-ps-nudge]:not([disabled])");
      snapshot = await waitState((s) => signature(s) !== before, 8000, "nudge");
      const moved = meIn(snapshot).placements.find((piece) => piece.id === placed.id);
      check("an arrow button moves the last bar", moved && (moved.row !== placed.row || moved.col !== placed.col),
        placed.row + "," + placed.col + " -> " + (moved ? moved.row + "," + moved.col : "gone"));
      check("moving keeps the bar count", meIn(snapshot).placements.length === 1);
    } else {
      note("arrow buttons were not exercised", "no legal nudge target for this truck");
    }
    if (await exists("[data-ps-rotate]:not([disabled])")) {
      const before = signature(snapshot);
      const target = meIn(snapshot).placements[0];
      await clickEl("[data-ps-rotate]:not([disabled])");
      snapshot = await waitState((s) => signature(s) !== before, 8000, "rotate");
      const turned = meIn(snapshot).placements.find((piece) => piece.id === target.id);
      check("Rotate changes the orientation of the last bar", turned && turned.axis !== target.axis, target.axis + " -> " + (turned ? turned.axis : "gone"));
    } else {
      note("Rotate was not exercised", "no legal rotation target for this truck");
    }

    await setViewport(phone);
    const dragTarget = await rectOf(".ps-bed");
    current = await state();
    const beforeDrag = signature(current);
    const countBeforeDrag = meIn(current).placements.length;
    if (dragTarget) {
      await touchDrag(dragTarget.x, dragTarget.y, 70, 20);
      await sleep(600);
    }
    snapshot = await state();
    check("a scrolling drag on the bed places nothing", signature(snapshot) === beforeDrag,
      countBeforeDrag + " -> " + meIn(snapshot).placements.length + " bars");

    await clickEl("[data-ps-action*='undo']");
    snapshot = await waitState((s) => meIn(s).placements.length === countBeforeDrag - 1, 8000, "undo");
    check("Undo lifts the last bar", meIn(snapshot).placements.length === countBeforeDrag - 1, String(meIn(snapshot).placements.length));
    await clickEl("[data-ps-action*='clear']");
    snapshot = await waitState((s) => meIn(s).placements.length === 0, 8000, "unload all");
    check("Unload all empties the truck", meIn(snapshot).placements.length === 0);

    for (let index = 0; index < 30; index += 1) {
      if (!(await exists(".ps-cell.is-legal"))) break;
      const before = signature(await state());
      await clickEl(".ps-cell.is-legal");
      const changed = await waitState((s) => signature(s) !== before, 8000, "placement " + (index + 1)).then(() => true, () => false);
      if (!changed) break;
    }
    snapshot = await state();
    const filledBars = meIn(snapshot).placements.length;
    const legalCellsLeft = await evaluate(`document.querySelectorAll("#packStackMain .ps-cell.is-legal").length`);
    check("several bars can be loaded one after another", filledBars >= 2 || (filledBars >= 1 && legalCellsLeft === 0),
      filledBars + " bars, " + legalCellsLeft + " legal cells left");

    for (const vp of VIEWPORTS) await layoutChecks("loaded", vp, true);
    await captureFigure("help_load_desktop", VIEWPORTS[3], LOAD_BADGES);
    await captureFigure("help_load_mobile", VIEWPORTS[1], LOAD_BADGES);

    await setViewport(phone);
    await tapEl("#packStackHelpBtn", phone);
    check("Help opens with tabs", await evaluate(`Boolean(document.querySelector("dialog.obg-help-dialog[data-obg-help-game='pack_stack'][open]")) && document.querySelectorAll("dialog.obg-help-dialog[open] [data-obg-help-tab]").length >= 5`));
    await tapEl("dialog.obg-help-dialog[open] [data-obg-help-tab='flow']", phone);
    await waitFor(`Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] .ps-help-figure img")).length > 0 && Array.from(document.querySelectorAll("dialog.obg-help-dialog[open] .ps-help-figure img")).every((img) => img.complete && img.naturalWidth > 0)`, 10000, "help figures");
    const helpFigures = await evaluate(`(() => {
      const dialog = document.querySelector("dialog.obg-help-dialog[open]");
      const images = Array.from(dialog.querySelectorAll(".ps-help-figure img"));
      return {
        total: images.length,
        loaded: images.filter((img) => img.complete && img.naturalWidth > 0).length,
        visible: images.filter((img) => img.getClientRects().length > 0).length,
        legends: Array.from(dialog.querySelectorAll(".ps-help-legend")).map((list) => list.children.length),
      };
    })()`);
    check("Help flow shows the numbered figures", helpFigures.total === 6 && helpFigures.loaded === 6 && helpFigures.visible === 3, JSON.stringify(helpFigures));
    check("Help legends match the numbered markers", JSON.stringify(helpFigures.legends) === "[6,6,4]", JSON.stringify(helpFigures.legends));
    await tapEl("dialog.obg-help-dialog[open] [data-obg-help-lang='en']", phone);
    check("Help switches to English", await evaluate(`document.querySelector("dialog.obg-help-dialog[open] .obg-help-body").textContent.includes("The picture below shows the truck draft")`));
    await shotPanel("help-en");
    await escapeKey();
    check("Escape closes Help", !(await evaluate(`Boolean(document.querySelector("dialog.obg-help-dialog[data-obg-help-game='pack_stack'][open]"))`)));

    await tapEl("#packStackHintBtn", phone);
    check("Hint opens with advice for the current phase", await evaluate(`Boolean(document.querySelector("dialog.obg-hint-dialog[data-obg-hint-game='pack_stack'][open]")) && document.querySelector("dialog.obg-hint-dialog[open] .obg-help-body").textContent.length > 60`));
    await shotPanel("hint");
    await escapeKey();

    await tapEl("#packStackExplainBtn", phone);
    check("Explain marks the game areas", await evaluate(`document.body.classList.contains("obg-explaining") && document.getElementById("packStackCargo").classList.contains("obg-has-explanation")`));
    const loadBeforeExplain = signature(await state());
    await tapEl("#packStackCargo", phone);
    check("Explain describes the cargo strip instead of playing", await evaluate(`Boolean(document.querySelector("dialog.obg-explain-dialog[open]")) && !document.body.classList.contains("obg-explaining")`));
    check("Explain tap does not change the game", signature(await state()) === loadBeforeExplain);
    await escapeKey();

    await clickEl("[data-ps-arm-done]");
    check("Done loading asks for a second tap", await exists("[data-ps-action*='done_loading']"));
    await clickEl("[data-ps-action*='done_loading']");
    snapshot = await waitState((s) => meIn(s).done, 8000, "done loading");
    check("confirming locks the load", meIn(snapshot).done === true);

    snapshot = await waitState((s) => s.phase === "round_end" || s.phase === "final_review", 60000, "round end");
    const endedInRoundOne = snapshot.phase === "final_review";
    check("the round is scored once everybody finished loading", snapshot.players.every((player) => player.done || player.ready), snapshot.phase);
    check("round end shows one row per player", (await evaluate(`document.querySelectorAll("#packStackReview .ps-review-row").length`)) === 3);
    check("round end shows every loaded truck", (await evaluate(`document.querySelectorAll("#packStackMain .ps-beds .ps-bed").length`)) === 3);
    for (const vp of VIEWPORTS) await layoutChecks("review", vp, true);
    await captureFigure("help_review_desktop", VIEWPORTS[3], REVIEW_BADGES);
    await captureFigure("help_review_mobile", VIEWPORTS[1], REVIEW_BADGES);

    if (endedInRoundOne) {
      note("round-end pause", "the game ended in round 1, so the Next Round pause was not exercised in the browser");
    } else {
      check("Next Round waits for my confirmation",
        (await exists("#packStackReview [data-ps-action*='next_round']:not([disabled])")) && meIn(snapshot).ready === false);
      await clickEl("#packStackReview [data-ps-action*='next_round']");
      snapshot = await waitState((s) => s.round === 2, 30000, "round 2");
      check("every player must confirm before the next round", snapshot.round === 2 && snapshot.phase === "pick");
      snapshot = await playUntil(["final_review"]);
    }
    check("the game reaches the final review", snapshot.phase === "final_review");
    check("final review lists every round", (await evaluate(`document.querySelectorAll("#packStackReview .ps-history-row").length`)) === snapshot.round);
    check("final review marks the winner", (await evaluate(`document.querySelectorAll("#packStackReview .ps-tag").length`)) >= 1);
    for (const vp of VIEWPORTS) await layoutChecks("final", vp, true);

    await setViewport(desktop);
    await clickEl("#packStackReview [data-ps-action*='confirm_end']");
    snapshot = await waitState((s) => s.phase === "game_over", 30000, "game over");
    check("confirming the final scores ends the game", snapshot.over === true);
    let roomOver = false;
    try {
      await waitFor("currentRoomState && currentRoomState.status === 'game_over'", 10000, "room game over");
      roomOver = true;
    } catch (error) {
      roomOver = false;
    }
    check("the room moves to game over", roomOver, await evaluate(`JSON.stringify({
      status: currentRoomState && currentRoomState.status,
      connected: socket.connected,
      room: window.__psRoomLog.slice(-6),
      game: window.__psGameLog.slice(-6),
    })`));
    check("the final panel points to Play Again", await evaluate(`document.getElementById("packStackReview").textContent.includes("Play Again")`));
    await shotPanel("game-over-1024");

    check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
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
